//
//  SharedCoreRuntime.swift
//  EasyRead macOS client
//
//  A generic, business-agnostic host for the shared kernel (packages/core)
//  running on the system JavaScriptCore framework.
//
//  What this file is
//  -----------------
//  * one serial background queue owns one `JSContext`; every `evaluateScript`
//    and every `JSValue` call happens on that queue, so the main thread never
//    blocks on parsing work and the JS context is never touched concurrently;
//  * the bundled JavaScript resources (polyfills, the esbuild bundle of
//    packages/core, and the generic bridge) are located, loaded and checked
//    for exceptions at start-up;
//  * a JSON-in / JSON-out native operation protocol (`__nativeBridge`) gives
//    JavaScript access to files, SHA-256 and HTTP, all implemented natively so
//    that book payloads never have to travel as base64;
//  * `callJS` and `evaluateJSON` drive JavaScript promises: JavaScriptCore
//    drains its microtask queue whenever the host leaves the JS engine, so an
//    asynchronous kernel call is settled by repeatedly re-entering JavaScript
//    while the host pumps timers and delivers finished HTTP requests.
//
//  What this file is NOT
//  ---------------------
//  It knows nothing about books, shelves or sync sessions. Everything the
//  kernel needs from the platform is reached through the two interfaces the
//  kernel itself defines: `SyncHost` and `WebDavTransport`. The next stage
//  supplies those on the JavaScript side (see tools/SHARED_CORE_BRIDGE.md).
//

import Foundation
import JavaScriptCore
import CryptoKit

// MARK: - Errors

/// Every failure the runtime reports, with a message meant to be read in a log.
public enum SharedCoreError: Error, CustomStringConvertible, LocalizedError {
    /// No directory with the JavaScript resources could be located.
    case resourceDirectoryNotFound([String])
    /// One of polyfills.js / core.js / bridge.js is missing.
    case scriptMissing(name: String, directory: String)
    /// A resource was found but JavaScript raised while it was evaluated.
    case scriptFailed(name: String, message: String)
    /// JavaScript raised while a call was running.
    case javaScriptException(String)
    /// A promise did not settle within the requested timeout.
    case timeout(String)
    /// The JavaScript side answered with something that is not a valid envelope.
    case invalidEnvelope(String)
    /// A native operation failed.
    case nativeOperationFailed(op: String, message: String)
    /// A runtime method was called from inside the JavaScript thread.
    case reentrantCall(String)
    /// The runtime is not usable (context missing or the resources failed to load).
    case unavailable(String)

    public var description: String {
        switch self {
        case .resourceDirectoryNotFound(let candidates):
            return "shared-core resources not found. Looked in:\n  " + candidates.joined(separator: "\n  ")
        case .scriptMissing(let name, let directory):
            return "shared-core resource '\(name)' is missing in \(directory)"
        case .scriptFailed(let name, let message):
            return "shared-core resource '\(name)' failed to evaluate:\n\(message)"
        case .javaScriptException(let message):
            return "JavaScript error: \(message)"
        case .timeout(let message):
            return "shared-core call timed out: \(message)"
        case .invalidEnvelope(let text):
            return "shared-core returned an invalid envelope: \(text)"
        case .nativeOperationFailed(let op, let message):
            return "native operation '\(op)' failed: \(message)"
        case .reentrantCall(let name):
            return "re-entrant call to \(name) from the JavaScript thread is not supported"
        case .unavailable(let message):
            return "shared-core runtime unavailable: \(message)"
        }
    }

    public var errorDescription: String? { return description }
}

// MARK: - Runtime

/// Hosts the shared kernel inside JavaScriptCore.
///
/// Threading: one serial `DispatchQueue` owns the `JSContext`. Public methods
/// are safe to call from any thread; they block the caller until the call is
/// done (that is the point of the synchronous API) while the JavaScript work
/// happens off the main thread.
public final class SharedCoreRuntime: @unchecked Sendable {

    // MARK: Shared instance

    /// The process-wide runtime. It loads the resources from the app bundle.
    ///
    /// When the resources cannot be loaded the instance stays alive and every
    /// call reports the original failure, so a broken bundle produces a
    /// readable error instead of a crash at start-up.
    public static let shared: SharedCoreRuntime = {
        do {
            return try SharedCoreRuntime()
        } catch {
            return SharedCoreRuntime(failure: error)
        }
    }()

    /// Environment variable that overrides the directory holding the JS resources.
    /// Used by the test harness and by development builds that run outside the
    /// app bundle.
    public static let resourceDirectoryEnvironmentKey = "EASYREAD_SHARED_CORE_PATH"

    /// A native operation handler. It receives the decoded request object and
    /// returns the response object; both are plain JSON values.
    public typealias NativeHandler = ([String: Any]) throws -> [String: Any]

    /// The directory the JavaScript resources were loaded from.
    public let scriptDirectory: URL

    /// The gate that decides which paths and hosts the kernel may reach.
    ///
    /// The roots cover the app's own support directory and the temporary
    /// directory; every other path has to be declared by the caller for the
    /// call that needs it.
    public let pathPolicy: SharedCorePathPolicy

    /// The names of the resources that are loaded, in load order.
    public static let resourceFileNames = ["polyfills.js", "core.js", "bridge.js"]

    /// The operations the runtime implements itself.
    public static let builtInOperations = [
        "log",
        "readFileBase64", "writeFileBase64",
        "readFileText", "writeFileText",
        "fileExists", "fileSize", "mkdir", "deleteFile",
        "sha256File",
        "decodeText",
        "httpRequest",
    ]

    /// Operations that read a file and therefore need a readable path.
    ///
    /// The list covers the built-in operations and the file facts the
    /// application registers itself (`macFileInfo`, `macPageCount`), so the
    /// gate applies to custom handlers as well.
    public static let readOperations: Set<String> = [
        "readFileBase64", "readFileText",
        "fileExists", "fileSize", "sha256File",
        "macFileInfo", "macPageCount",
    ]

    /// Operations that change the file system and therefore need a writable
    /// path.
    public static let writeOperations: Set<String> = [
        "writeFileBase64", "writeFileText", "mkdir", "deleteFile",
    ]

    // MARK: Private state

    private let queue = DispatchQueue(label: "com.easyread.mac.shared-core", qos: .userInitiated)
    private let queueKey = DispatchSpecificKey<UInt8>()
    private let virtualMachine = JSVirtualMachine()
    private var context: JSContext?

    private let handlerLock = NSLock()
    private var nativeHandlers: [String: NativeHandler] = [:]

    private let httpLock = NSLock()
    private var httpResults: [String: String] = [:]
    private var httpSequence = 0

    private let exceptionLock = NSLock()
    private var lastException: String?

    private let session: URLSession
    private var initializationError: Error?

    // MARK: Init

    /// Creates a runtime and loads the JavaScript resources.
    ///
    /// - Parameter scriptDirectory: directory holding polyfills.js, core.js and
    ///   bridge.js. When nil the directory is resolved from the environment
    ///   variable `EASYREAD_SHARED_CORE_PATH`, then from the app bundle, then
    ///   from the source tree next to this file (development builds).
    public init(scriptDirectory: URL? = nil, pathPolicy: SharedCorePathPolicy = SharedCorePathPolicy()) throws {
        let resolved = try SharedCoreRuntime.resolveScriptDirectory(explicit: scriptDirectory)
        self.scriptDirectory = resolved
        self.pathPolicy = pathPolicy

        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 120
        configuration.timeoutIntervalForResource = 300
        configuration.httpAdditionalHeaders = ["User-Agent": "EasyRead-macOS-JSC/1.0"]
        self.session = URLSession(configuration: configuration)

        queue.setSpecific(key: queueKey, value: 1)
        try queue.sync {
            try loadResources()
        }
    }

    /// A runtime that reports the given failure on every call.
    private init(failure: Error) {
        self.scriptDirectory = URL(fileURLWithPath: NSTemporaryDirectory())
        self.pathPolicy = SharedCorePathPolicy()
        self.session = URLSession(configuration: .default)
        self.initializationError = failure
        queue.setSpecific(key: queueKey, value: 1)
    }

    /// Finds the directory that holds the JavaScript resources.
    ///
    /// The first candidate that contains `core.js` wins. The candidates are:
    /// the explicit directory, `$EASYREAD_SHARED_CORE_PATH`,
    /// `Bundle.main.resourceURL/shared-core`,
    /// `Bundle.main/Contents/Resources/shared-core` and finally
    /// `Contents/Resources/shared-core` next to this source file (which is what
    /// a locally built test binary uses).
    public static func resolveScriptDirectory(explicit: URL? = nil) throws -> URL {
        var candidates: [URL] = []
        if let explicit = explicit {
            candidates.append(explicit.standardizedFileURL)
        }
        if let environment = ProcessInfo.processInfo.environment[resourceDirectoryEnvironmentKey],
           !environment.isEmpty {
            candidates.append(URL(fileURLWithPath: environment).standardizedFileURL)
        }
        let bundle = Bundle.main
        if let resources = bundle.resourceURL {
            candidates.append(resources.appendingPathComponent("shared-core"))
            candidates.append(resources.appendingPathComponent("Resources/shared-core"))
        }
        candidates.append(bundle.bundleURL.appendingPathComponent("Contents/Resources/shared-core"))
        candidates.append(developmentScriptDirectory())

        for candidate in candidates {
            let core = candidate.appendingPathComponent("core.js")
            if FileManager.default.fileExists(atPath: core.path) {
                return candidate
            }
        }
        throw SharedCoreError.resourceDirectoryNotFound(candidates.map { $0.path })
    }

    /// `apps/mac/Contents/Resources/shared-core` relative to this source file.
    private static func developmentScriptDirectory() -> URL {
        let thisFile = URL(fileURLWithPath: #filePath)      // .../apps/mac/Sources/EasyRead/SharedCoreRuntime.swift
        let macRoot = thisFile.deletingLastPathComponent()  // .../apps/mac/Sources/EasyRead
            .deletingLastPathComponent()                    // .../apps/mac/Sources
            .deletingLastPathComponent()                    // .../apps/mac
        return macRoot.appendingPathComponent("Contents/Resources/shared-core")
    }

    // MARK: Loading

    private func loadResources() throws {
        guard let context = JSContext(virtualMachine: virtualMachine) else {
            throw SharedCoreError.unavailable("could not create a JSContext")
        }
        self.context = context
        context.exceptionHandler = { [weak self] (context: JSContext?, exception: JSValue?) in
            self?.record(exception)
        }
        installNativeBridge(context)
        for name in SharedCoreRuntime.resourceFileNames {
            let url = scriptDirectory.appendingPathComponent(name)
            guard let text = try? String(contentsOf: url, encoding: .utf8) else {
                throw SharedCoreError.scriptMissing(name: name, directory: scriptDirectory.path)
            }
            try evaluate(text, name: name)
        }
    }

    private func installNativeBridge(_ context: JSContext) {
        let block: @convention(block) (String, String) -> String = { [weak self] op, payload in
            guard let self = self else { return "{\"error\":\"the shared-core runtime was released\"}" }
            // JavaScriptCore hands out autoreleased objects; the pool keeps
            // them from outliving the call that produced them.
            return autoreleasepool {
                self.handleNativeOperation(op: op, payload: payload)
            }
        }
        context.setObject(block, forKeyedSubscript: "__nativeBridge" as NSString)
        context.setObject(block, forKeyedSubscript: "__nativeInvoke" as NSString)
    }

    // MARK: Public API — calling into JavaScript

    /// Calls a global JavaScript function and returns its result.
    ///
    /// - Parameters:
    ///   - functionName: the name of the function. A dotted path is allowed
    ///     (`"engine.sync"`); the receiver is then resolved from `globalThis`.
    ///   - arguments: JSON-encodable arguments. `Data` is sent as
    ///     `{"$bytes": "<base64>"}`, `Date` as an ISO-8601 string.
    ///   - timeout: how long a returned promise may take to settle.
    ///   - scope: the paths and hosts this call may use. It stays in force for
    ///     the whole call, including everything the kernel does while the
    ///     promise settles.
    /// - Returns: the result, encoded JSON-safely. A `Uint8Array` comes back
    ///   as `{"$bytes": "<base64>", "$length": <n>}`; use
    ///   `SharedCoreRuntime.bytes(from:)` to turn it back into `Data`.
    ///   Numbers are returned as `Double`, `true`/`false` as `Bool`,
    ///   `null` as `NSNull`, arrays as `[Any]` and objects as `[String: Any]`.
    /// - Throws: `SharedCoreError.javaScriptException` when the function threw
    ///   or the promise rejected, `SharedCoreError.timeout` when the promise
    ///   did not settle in time.
    ///
    /// The call blocks the calling thread. Call it from a background queue when
    /// the result is needed on the main thread later.
    public func callJS(_ functionName: String,
                       arguments: [Any] = [],
                       timeout: TimeInterval = 60,
                       scope: SharedCorePathScope? = nil) throws -> Any? {
        let payload = try encodeArguments(arguments)
        let envelope = try run(scope: scope) { context in
            let expression = "globalThis.__easyReadInvoke(\(self.jsStringLiteral(functionName)), "
                + "\(self.jsStringLiteral(payload)))"
            return try self.settleEnvelope(self.evaluateSlot(expression), timeout: timeout)
        }
        return try SharedCoreRuntime.value(fromEnvelope: envelope)
    }

    /// Evaluates JavaScript and returns the value, JSON-encoded.
    ///
    /// The script may be an expression (`"EasyReadCore.CORE_PARSER_VERSION"`)
    /// or a sequence of statements; the value of the last statement is
    /// returned. When the script produces a promise, the runtime drives it
    /// until it settles and returns the resolved value.
    public func evaluateJSON(_ script: String, timeout: TimeInterval = 60) throws -> Any? {
        let envelope = try run { context in
            let expression = "globalThis.__easyReadEval(\(self.jsStringLiteral(script)))"
            return try self.settleEnvelope(self.evaluateSlot(expression), timeout: timeout)
        }
        return try SharedCoreRuntime.value(fromEnvelope: envelope)
    }

    /// Alias of `evaluateJSON` for call sites that read better without the name.
    public func evaluate(_ script: String, timeout: TimeInterval = 60) throws -> Any? {
        return try evaluateJSON(script, timeout: timeout)
    }

    /// Runs an asynchronous JavaScript function and delivers the result to a
    /// completion handler instead of blocking the caller.
    ///
    /// The completion handler is called on `callbackQueue` (the main queue by
    /// default).
    public func callJSAsync(_ functionName: String,
                            arguments: [Any] = [],
                            timeout: TimeInterval = 60,
                            scope: SharedCorePathScope? = nil,
                            callbackQueue: DispatchQueue = .main,
                            completion: @escaping (Result<Any?, Error>) -> Void) {
        let payload: String
        do {
            payload = try encodeArguments(arguments)
        } catch {
            callbackQueue.async { completion(.failure(error)) }
            return
        }
        queue.async { [weak self] in
            guard let self = self else { return }
            let outcome: Result<Any?, Error>
            do {
                // Only the JSON envelope crosses the queue boundary; it is
                // decoded on the callback queue so that no Foundation object
                // outlives an autorelease pool.
                let token = self.pathPolicy.begin(scope)
                defer { self.pathPolicy.end(token) }
                let envelope = try self.perform { context in
                    let expression = "globalThis.__easyReadInvoke(\(self.jsStringLiteral(functionName)), "
                        + "\(self.jsStringLiteral(payload)))"
                    return try self.settleEnvelope(self.evaluateSlot(expression), timeout: timeout)
                }
                callbackQueue.async {
                    do {
                        completion(.success(try SharedCoreRuntime.value(fromEnvelope: envelope)))
                    } catch {
                        completion(.failure(error))
                    }
                }
                return
            } catch {
                outcome = .failure(error)
            }
            callbackQueue.async { completion(outcome) }
        }
    }

    /// Decodes the `{"$bytes": "<base64>"}` form used for binary values.
    public static func bytes(from value: Any?) -> Data? {
        guard let dictionary = value as? [String: Any],
              let base64 = dictionary["$bytes"] as? String else { return nil }
        return Data(base64Encoded: base64)
    }

    // MARK: - Internals: JSON decoding

    /// Extracts the value of a settled envelope.
    ///
    /// The result only contains plain Swift values, so it stays valid no matter
    /// which autorelease pool the caller runs in.
    public static func value(fromEnvelope envelope: String) throws -> Any? {
        guard let data = envelope.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? NSDictionary else {
            throw SharedCoreError.invalidEnvelope(envelope)
        }
        guard (object["__er"] as? String) == "ok" else {
            throw SharedCoreError.invalidEnvelope(envelope)
        }
        return nativeValue(object["value"])
    }

    /// Converts a Foundation JSON value into plain Swift values.
    ///
    /// `NSDictionary` becomes `[String: Any]`, `NSArray` becomes `[Any]`,
    /// `NSString` becomes `String`, `NSNumber` becomes `Double` (or `Bool`),
    /// `NSNull` stays `NSNull`.
    private static func nativeValue(_ value: Any?) -> Any {
        guard let value = value else { return NSNull() }
        if value is NSNull { return NSNull() }
        // The Foundation collections are read through their Objective-C API and
        // copied into Swift containers by hand. A bridged `as? [String: Any]`
        // would hand out a dictionary that shares its storage with an
        // autoreleased NSDictionary, which is exactly the kind of object that
        // must not survive the call it was created in.
        if let dictionary = value as? NSDictionary {
            var result: [String: Any] = [:]
            result.reserveCapacity(dictionary.count)
            for (key, item) in dictionary {
                result["\(key)"] = nativeValue(item)
            }
            return result
        }
        if let array = value as? NSArray {
            var result: [Any] = []
            result.reserveCapacity(array.count)
            for item in array {
                result.append(nativeValue(item))
            }
            return result
        }
        if let string = value as? String { return string }
        if let number = value as? NSNumber {
            if CFGetTypeID(number) == CFBooleanGetTypeID() { return number.boolValue }
            return number.doubleValue
        }
        return NSNull()
    }

    // MARK: Public API — native operations

    /// Registers a native operation that JavaScript can call.
    ///
    /// The handler runs on the JavaScript thread, inside the JavaScript call
    /// that triggered it, so it must not call back into the runtime.
    /// A handler registered for an operation name takes precedence over the
    /// built-in one.
    public func registerNativeHandler(op: String, handler: @escaping NativeHandler) {
        handlerLock.lock()
        nativeHandlers[op] = handler
        handlerLock.unlock()
    }

    /// Removes a previously registered native operation.
    public func unregisterNativeHandler(op: String) {
        handlerLock.lock()
        nativeHandlers.removeValue(forKey: op)
        handlerLock.unlock()
    }

    /// The names of the operations JavaScript can call.
    public func nativeOperationNames() -> [String] {
        var names = Set(SharedCoreRuntime.builtInOperations)
        handlerLock.lock()
        names.formUnion(nativeHandlers.keys)
        handlerLock.unlock()
        return names.sorted()
    }

    // MARK: - Internals: queue helpers

    /// Runs `body` on the JavaScript queue and waits for the result.
    ///
    /// The scope, when given, is in force for the whole call. Because the
    /// queue is serial, the scope always belongs to the call that is running
    /// right now, even when several threads call in at the same time.
    private func run<T>(scope: SharedCorePathScope? = nil, _ body: (JSContext) throws -> T) throws -> T {
        if DispatchQueue.getSpecific(key: queueKey) != nil {
            throw SharedCoreError.reentrantCall("SharedCoreRuntime")
        }
        return try queue.sync {
            // A pool per call: the JavaScript thread must not hand
            // autoreleased objects to the next caller.
            try autoreleasepool {
                let token = self.pathPolicy.begin(scope)
                defer { self.pathPolicy.end(token) }
                return try self.perform(body)
            }
        }
    }

    /// Runs `body` on the JavaScript thread; the caller must already be there.
    private func perform<T>(_ body: (JSContext) throws -> T) throws -> T {
        if let initializationError = initializationError {
            throw initializationError
        }
        guard let context = context else {
            throw SharedCoreError.unavailable("the JavaScript context is gone")
        }
        return try body(context)
    }

    private func encodeArguments(_ arguments: [Any]) throws -> String {
        let normalized = arguments.map { normalize($0) }
        guard JSONSerialization.isValidJSONObject(normalized),
              let data = try? JSONSerialization.data(withJSONObject: normalized, options: []),
              let text = String(data: data, encoding: .utf8) else {
            throw SharedCoreError.invalidEnvelope("arguments are not JSON-encodable")
        }
        return text
    }

    /// Converts a Swift value into something JSONSerialization accepts.
    private func normalize(_ value: Any) -> Any {
        if let data = value as? Data {
            return ["$bytes": data.base64EncodedString(), "$length": data.count] as [String: Any]
        }
        if let date = value as? Date {
            return ISO8601DateFormatter().string(from: date)
        }
        if let url = value as? URL {
            return url.absoluteString
        }
        return value
    }

    /// A JSON string literal (with quotes) that is safe to paste into a script.
    private func jsStringLiteral(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
              var text = String(data: data, encoding: .utf8), text.count >= 2 else {
            return "\"\""
        }
        text.removeFirst()
        text.removeLast()
        return text
            .replacingOccurrences(of: "\u{2028}", with: "\\u2028")
            .replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    }

    // MARK: - Internals: JavaScript entry points

    /// Evaluates an expression, stores the result in a well-known slot and
    /// returns it as a string.
    ///
    /// Every call goes through `evaluateScript` on purpose: JavaScriptCore
    /// drains its microtask queue when the host leaves the engine, and that is
    /// what makes promises settle.
    private func evaluateSlot(_ expression: String) throws -> String {
        guard let context = context else { throw SharedCoreError.unavailable("the JavaScript context is gone") }
        // Every value that leaves JavaScriptCore is autoreleased, so the whole
        // exchange happens inside one pool and only a plain Swift String
        // leaves it.
        return try autoreleasepool {
            _ = takeException()
            _ = context.evaluateScript("globalThis.__easyReadSlot = (\(expression));")
            if let exception = takeException() {
                throw SharedCoreError.javaScriptException(exception)
            }
            guard let slot = context.objectForKeyedSubscript("__easyReadSlot") else { return "" }
            if slot.isUndefined || slot.isNull { return "" }
            return slot.toString()
        }
    }

    // MARK: - Internals: envelopes and promise driving

    /// Settles an envelope produced by the JavaScript bridge.
    ///
    /// Returns the envelope of the finished call. A pending promise is driven
    /// here: the JavaScript thread keeps re-entering JavaScript (which is what
    /// drains the JavaScriptCore microtask queue) while the host pumps the
    /// JavaScript timers and hands finished HTTP requests back to JavaScript.
    private func settleEnvelope(_ text: String, timeout: TimeInterval) throws -> String {
        guard let data = text.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? NSDictionary else {
            throw SharedCoreError.invalidEnvelope(text)
        }
        switch object["__er"] as? String ?? "" {
        case "ok":
            return text
        case "pending":
            let identifier = object["id"] as? String ?? ""
            return try drive(pending: identifier, timeout: timeout)
        case "error":
            throw SharedCoreError.javaScriptException(object["message"] as? String ?? "unknown JavaScript error")
        default:
            throw SharedCoreError.invalidEnvelope(text)
        }
    }

    /// Waits for a pending promise, pumping timers and HTTP results meanwhile.
    private func drive(pending identifier: String, timeout: TimeInterval) throws -> String {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            try deliverHTTPResults()
            try pumpTimers()
            switch try pollPending(identifier) {
            case .pending:
                Thread.sleep(forTimeInterval: 0.002)
            case .resolved(let envelope):
                return envelope
            case .failed(let message):
                throw SharedCoreError.javaScriptException(message)
            }
        }
        throw SharedCoreError.timeout("promise \(identifier) did not settle within \(timeout)s")
    }

    private enum PollOutcome {
        case pending
        case resolved(String)
        case failed(String)
    }

    private func pollPending(_ identifier: String) throws -> PollOutcome {
        let text = try evaluateSlot("globalThis.__easyReadPoll(\(self.jsStringLiteral(identifier)))")
        guard let data = text.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? NSDictionary else {
            throw SharedCoreError.invalidEnvelope(text)
        }
        switch object["__er"] as? String ?? "" {
        case "ok":
            return .resolved(text)
        case "pending":
            return .pending
        case "error":
            return .failed(object["message"] as? String ?? "unknown JavaScript error")
        default:
            throw SharedCoreError.invalidEnvelope(text)
        }
    }

    /// Runs the JavaScript timer queue.
    private func pumpTimers() throws {
        _ = try evaluateSlot("globalThis.__easyReadPumpTimers()")
    }

    /// Hands finished HTTP requests back to JavaScript.
    private func deliverHTTPResults() throws {
        httpLock.lock()
        let finished = httpResults
        httpResults.removeAll()
        httpLock.unlock()
        guard !finished.isEmpty else { return }
        for (identifier, payload) in finished {
            _ = try evaluateSlot("globalThis.__easyReadHttpSettled(\(self.jsStringLiteral(identifier)), "
                + "\(self.jsStringLiteral(payload)))")
        }
    }

    // MARK: - Internals: exceptions

    private func record(_ exception: JSValue?) {
        let message: String = autoreleasepool {
            var text = exception?.toString() ?? "unknown JavaScript exception"
            if let stack = exception?.objectForKeyedSubscript("stack"), !stack.isUndefined, !stack.isNull {
                text += "\n" + stack.toString()
            }
            return text
        }
        exceptionLock.lock()
        lastException = message
        exceptionLock.unlock()
    }

    private func takeException() -> String? {
        exceptionLock.lock()
        defer { exceptionLock.unlock() }
        let message = lastException
        lastException = nil
        return message
    }

    private func evaluate(_ script: String, name: String) throws {
        guard let context = context else { throw SharedCoreError.unavailable("the JavaScript context is gone") }
        try autoreleasepool {
            _ = takeException()
            _ = context.evaluateScript(script)
            if let exception = takeException() {
                throw SharedCoreError.scriptFailed(name: name, message: exception)
            }
        }
    }

    // MARK: - Internals: native operations

    private func handleNativeOperation(op: String, payload: String) -> String {
        var arguments: [String: Any] = [:]
        if let data = payload.data(using: .utf8),
           let parsed = try? JSONSerialization.jsonObject(with: data) as? NSDictionary {
            // Plain Swift values only: the payload is consumed right away, but
            // it must not depend on the caller's autorelease pool.
            if let native = SharedCoreRuntime.nativeValue(parsed) as? [String: Any] {
                arguments = native
            }
        }

        handlerLock.lock()
        let handler = nativeHandlers[op]
        handlerLock.unlock()

        // The gate: a kernel call may only touch the paths and the hosts the
        // caller declared for this call. A refused operation answers with a
        // structured error instead of touching the file system.
        if let refusal = refusal(for: op, arguments: arguments) {
            return errorJSON(op: op, message: refusal)
        }

        if let handler = handler {
            do {
                return encodeJSON(try handler(arguments))
            } catch {
                return errorJSON(op: op, message: "\(error)")
            }
        }

        switch op {
        case "log":
            let level = arguments["level"] as? String ?? "log"
            let text = arguments["text"] as? String ?? ""
            print("[js:\(level)] \(text)")
            return encodeJSON(["ok": true])

        case "readFileBase64":
            guard let path = arguments["path"] as? String else {
                return errorJSON(op: op, message: "missing 'path'")
            }
            guard let data = FileManager.default.contents(atPath: path) else {
                return errorJSON(op: op, message: "cannot read \(path)")
            }
            return encodeJSON(["base64": data.base64EncodedString(), "length": data.count])

        case "writeFileBase64":
            guard let path = arguments["path"] as? String else {
                return errorJSON(op: op, message: "missing 'path'")
            }
            guard let base64 = arguments["base64"] as? String else {
                return errorJSON(op: op, message: "missing 'base64'")
            }
            guard let data = Data(base64Encoded: base64) else {
                return errorJSON(op: op, message: "invalid base64 payload")
            }
            do {
                try write(data, to: path)
                return encodeJSON(["ok": true, "length": data.count])
            } catch {
                return errorJSON(op: op, message: "\(error)")
            }

        case "readFileText":
            guard let path = arguments["path"] as? String else {
                return errorJSON(op: op, message: "missing 'path'")
            }
            guard let text = try? String(contentsOf: URL(fileURLWithPath: path), encoding: .utf8) else {
                return errorJSON(op: op, message: "cannot read \(path) as UTF-8")
            }
            return encodeJSON(["text": text, "length": text.utf8.count])

        case "writeFileText":
            guard let path = arguments["path"] as? String else {
                return errorJSON(op: op, message: "missing 'path'")
            }
            guard let text = arguments["text"] as? String else {
                return errorJSON(op: op, message: "missing 'text'")
            }
            do {
                try write(Data(text.utf8), to: path)
                return encodeJSON(["ok": true, "length": text.utf8.count])
            } catch {
                return errorJSON(op: op, message: "\(error)")
            }

        case "fileExists":
            guard let path = arguments["path"] as? String else {
                return errorJSON(op: op, message: "missing 'path'")
            }
            return encodeJSON(["exists": FileManager.default.fileExists(atPath: path)])

        case "fileSize":
            guard let path = arguments["path"] as? String else {
                return errorJSON(op: op, message: "missing 'path'")
            }
            let attributes = try? FileManager.default.attributesOfItem(atPath: path)
            let size = (attributes?[.size] as? NSNumber)?.intValue ?? 0
            return encodeJSON(["size": size])

        case "mkdir":
            guard let path = arguments["path"] as? String else {
                return errorJSON(op: op, message: "missing 'path'")
            }
            do {
                try FileManager.default.createDirectory(atPath: path,
                                                        withIntermediateDirectories: true)
                return encodeJSON(["ok": true])
            } catch {
                return errorJSON(op: op, message: "\(error)")
            }

        case "deleteFile":
            guard let path = arguments["path"] as? String else {
                return errorJSON(op: op, message: "missing 'path'")
            }
            try? FileManager.default.removeItem(atPath: path)
            return encodeJSON(["ok": true])

        case "sha256File":
            guard let path = arguments["path"] as? String else {
                return errorJSON(op: op, message: "missing 'path'")
            }
            guard let data = FileManager.default.contents(atPath: path) else {
                return errorJSON(op: op, message: "cannot read \(path)")
            }
            let digest = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
            return encodeJSON(["sha256": digest])

        case "decodeText":
            guard let base64 = arguments["base64"] as? String,
                  let data = Data(base64Encoded: base64) else {
                return errorJSON(op: op, message: "the decode payload is invalid")
            }
            let encoding = arguments["encoding"] as? String ?? ""
            // Unsupported encodings and strict decode failures return "" so
            // core's TextCodec/RTFRenderer run their own fallback and warning.
            let text = SharedCoreRuntime.decodeLegacyText(data, encoding: encoding) ?? ""
            return encodeJSON(["text": text])

        case "httpRequest":
            return startHTTP(arguments)

        default:
            return errorJSON(op: op, message: "unknown operation '\(op)'")
        }
    }

    /// The reason an operation may not run, or nil when it is allowed.
    ///
    /// Reads are limited to the app's own directories plus the paths the
    /// caller declared; writes and directory creation are limited to the app's
    /// own directories; HTTP is limited to `http`/`https` and to the declared
    /// hosts.
    private func refusal(for op: String, arguments: [String: Any]) -> String? {
        if SharedCoreRuntime.readOperations.contains(op) {
            guard let path = arguments["path"] as? String, !path.isEmpty else { return nil }
            guard pathPolicy.allowsRead(path) else {
                return "the path '\(path)' is outside the directories this operation may read"
            }
            return nil
        }
        if SharedCoreRuntime.writeOperations.contains(op) {
            guard let path = arguments["path"] as? String, !path.isEmpty else { return nil }
            guard pathPolicy.allowsWrite(path) else {
                return "the path '\(path)' is outside the directories this operation may write"
            }
            return nil
        }
        if op == "httpRequest" {
            if let urlString = arguments["url"] as? String, !urlString.isEmpty,
               let url = URL(string: urlString) {
                guard pathPolicy.allowsHTTP(url) else {
                    return "the host '\(url.host ?? urlString)' is not allowed for this operation"
                }
            }
            for key in ["destFilePath", "destPath"] {
                guard let destination = arguments[key] as? String, !destination.isEmpty else { continue }
                guard pathPolicy.allowsWrite(destination) else {
                    return "the path '\(destination)' is outside the directories this operation may write"
                }
            }
            for key in ["bodyFilePath", "bodyPath"] {
                guard let body = arguments[key] as? String, !body.isEmpty else { continue }
                guard pathPolicy.allowsRead(body) else {
                    return "the path '\(body)' is outside the directories this operation may read"
                }
            }
        }
        return nil
    }

    /// Decodes bytes in one of the legacy encodings a book may use via
    /// CoreFoundation (GB18030/Big5/Shift-JIS/EUC-KR/Windows codepages etc.).
    /// Returns nil for unknown encodings or strict-decode failures so the caller
    /// (the `decodeText` op -> core `externalDecoder`) can fall back.
    public static func decodeLegacyText(_ data: Data, encoding: String) -> String? {
        let normalized = encoding
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        switch normalized {
        case "gb18030", "gbk", "gb2312", "cp936", "windows-936", "ms936":
            return String(data: data, encoding: legacyGB18030)
        case "big5", "big5-hkscs", "cp950", "windows-950":
            return String(data: data, encoding: legacyBig5)
        case "shift_jis", "shift-jis", "sjis", "cp932", "windows-31j", "ms932":
            return String(data: data, encoding: legacyShiftJIS)
        case "euc-jp", "eucjp":
            return String(data: data, encoding: String.Encoding.japaneseEUC)
        case "euc-kr", "euckr":
            return decodeLegacy(data, with: legacyEUCKR)
        case "iso-8859-1", "latin1", "windows-1252", "cp1252":
            return String(data: data, encoding: .isoLatin1)
        case "windows-1250", "cp1250":
            return decodeLegacy(data, with: legacyWindows1250)
        case "windows-1251", "cp1251":
            return decodeLegacy(data, with: legacyWindows1251)
        case "windows-1253", "cp1253":
            return decodeLegacy(data, with: legacyWindows1253)
        case "windows-1254", "cp1254":
            return decodeLegacy(data, with: legacyWindows1254)
        case "windows-1255", "cp1255":
            return decodeLegacy(data, with: legacyWindows1255)
        case "windows-1256", "cp1256":
            return decodeLegacy(data, with: legacyWindows1256)
        case "windows-1257", "cp1257":
            return decodeLegacy(data, with: legacyWindows1257)
        case "windows-1258", "cp1258":
            return decodeLegacy(data, with: legacyWindows1258)
        case "windows-874", "cp874":
            return decodeLegacy(data, with: legacyWindows874)
        case "utf-8", "utf8":
            return String(data: data, encoding: .utf8)
        case "utf-16le", "utf16le":
            return String(data: data, encoding: .utf16LittleEndian)
        case "utf-16be", "utf16be":
            return String(data: data, encoding: .utf16BigEndian)
        default:
            return nil
        }
    }

    private static let legacyGB18030 = String.Encoding(
        rawValue: CFStringConvertEncodingToNSStringEncoding(
            CFStringEncoding(CFStringEncodings.GB_18030_2000.rawValue)
        )
    )
    private static let legacyBig5 = String.Encoding(
        rawValue: CFStringConvertEncodingToNSStringEncoding(
            CFStringEncoding(CFStringEncodings.big5.rawValue)
        )
    )
    private static let legacyShiftJIS = String.Encoding(
        rawValue: CFStringConvertEncodingToNSStringEncoding(
            CFStringEncoding(CFStringEncodings.shiftJIS.rawValue)
        )
    )
    private static let legacyEUCKR = legacyCoreFoundationEncoding(
        CFStringEncoding(CFStringEncodings.EUC_KR.rawValue)
    )
    private static let legacyWindows874 = legacyWindowsCodepageEncoding(874)
    private static let legacyWindows1250 = legacyWindowsCodepageEncoding(1250)
    private static let legacyWindows1251 = legacyWindowsCodepageEncoding(1251)
    private static let legacyWindows1253 = legacyWindowsCodepageEncoding(1253)
    private static let legacyWindows1254 = legacyWindowsCodepageEncoding(1254)
    private static let legacyWindows1255 = legacyWindowsCodepageEncoding(1255)
    private static let legacyWindows1256 = legacyWindowsCodepageEncoding(1256)
    private static let legacyWindows1257 = legacyWindowsCodepageEncoding(1257)
    private static let legacyWindows1258 = legacyWindowsCodepageEncoding(1258)

    private static func decodeLegacy(_ data: Data, with encoding: String.Encoding?) -> String? {
        guard let encoding else { return nil }
        return String(data: data, encoding: encoding)
    }

    private static func legacyCoreFoundationEncoding(_ encoding: CFStringEncoding) -> String.Encoding? {
        let rawValue = CFStringConvertEncodingToNSStringEncoding(encoding)
        guard rawValue != UInt(kCFStringEncodingInvalidId) else { return nil }
        return String.Encoding(rawValue: rawValue)
    }

    private static func legacyWindowsCodepageEncoding(_ codepage: UInt32) -> String.Encoding? {
        legacyCoreFoundationEncoding(CFStringConvertWindowsCodepageToEncoding(codepage))
    }

    private func write(_ data: Data, to path: String) throws {
        let url = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(),
                                                withIntermediateDirectories: true)
        try data.write(to: url, options: .atomic)
    }

    private func encodeJSON(_ object: [String: Any]) -> String {
        guard JSONSerialization.isValidJSONObject(object),
              let data = try? JSONSerialization.data(withJSONObject: object, options: []),
              let text = String(data: data, encoding: .utf8) else {
            return "{\"error\":\"the native result is not JSON-encodable\"}"
        }
        return text
    }

    private func errorJSON(op: String, message: String) -> String {
        return encodeJSON(["error": message, "op": op])
    }

    // MARK: - Internals: HTTP

    /// Starts an asynchronous HTTP request and returns its identifier.
    ///
    /// The result is parked until the JavaScript thread picks it up and hands
    /// it to `__easyReadHttpSettled`, which resolves the promise in
    /// JavaScript. That hand-over is also what drains the JavaScriptCore
    /// microtask queue, so the kernel keeps running.
    private func startHTTP(_ arguments: [String: Any]) -> String {
        let method = (arguments["method"] as? String ?? "GET").uppercased()
        guard let urlString = arguments["url"] as? String,
              let url = URL(string: urlString), !urlString.isEmpty else {
            return errorJSON(op: "httpRequest", message: "missing or invalid 'url'")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        if let headers = arguments["headers"] as? [String: Any] {
            for (name, value) in headers {
                request.setValue(String(describing: value), forHTTPHeaderField: name)
            }
        }
        let timeoutMs = (arguments["timeoutMs"] as? NSNumber)?.doubleValue ?? 0
        if timeoutMs > 0 {
            request.timeoutInterval = timeoutMs / 1000.0
        }

        let bodyFilePath = (arguments["bodyFilePath"] as? String)
            ?? (arguments["bodyPath"] as? String)
            ?? ""
        let bodyBase64 = arguments["bodyBase64"] as? String ?? ""
        let bodyText = arguments["bodyText"] as? String ?? ""
        var uploadsFromFile = false
        if !bodyFilePath.isEmpty {
            // Upload: the bytes stay on the native side and are streamed from
            // disk, so a big book never has to fit in memory.
            guard FileManager.default.fileExists(atPath: bodyFilePath) else {
                return errorJSON(op: "httpRequest", message: "cannot read body file \(bodyFilePath)")
            }
            uploadsFromFile = true
        } else if !bodyBase64.isEmpty {
            guard let data = Data(base64Encoded: bodyBase64) else {
                return errorJSON(op: "httpRequest", message: "invalid base64 body")
            }
            request.httpBody = data
        } else if !bodyText.isEmpty {
            request.httpBody = Data(bodyText.utf8)
        }

        let destination = (arguments["destFilePath"] as? String)
            ?? (arguments["destPath"] as? String)
            ?? ""

        httpLock.lock()
        httpSequence += 1
        let identifier = String(httpSequence)
        httpLock.unlock()

        if destination.isEmpty {
            if uploadsFromFile {
                session.uploadTask(with: request, fromFile: URL(fileURLWithPath: bodyFilePath)) { data, response, error in
                    self.finishHTTP(identifier: identifier, data: data, response: response,
                                    error: error, destination: "")
                }.resume()
            } else {
                session.dataTask(with: request) { data, response, error in
                    self.finishHTTP(identifier: identifier, data: data, response: response,
                                    error: error, destination: "")
                }.resume()
            }
        } else {
            // Download: the payload is streamed to a temporary file and moved
            // into place, so a big book never travels through base64.
            session.downloadTask(with: request) { temporaryURL, response, error in
                var failure = error
                var length = 0
                if let temporaryURL = temporaryURL {
                    do {
                        let manager = FileManager.default
                        let target = URL(fileURLWithPath: destination)
                        try manager.createDirectory(at: target.deletingLastPathComponent(),
                                                    withIntermediateDirectories: true)
                        if manager.fileExists(atPath: destination) {
                            try manager.removeItem(atPath: destination)
                        }
                        try manager.moveItem(at: temporaryURL, to: target)
                        let attributes = try? manager.attributesOfItem(atPath: destination)
                        length = (attributes?[.size] as? NSNumber)?.intValue ?? 0
                    } catch {
                        failure = error
                    }
                }
                self.finishHTTP(identifier: identifier, data: nil, response: response,
                                error: failure, destination: destination, length: length)
            }.resume()
        }
        return encodeJSON(["requestId": identifier])
    }

    private func finishHTTP(identifier: String,
                            data: Data?,
                            response: URLResponse?,
                            error: Error?,
                            destination: String,
                            length: Int = 0) {
        var payload: [String: Any] = [:]
        if let error = error {
            payload["error"] = error.localizedDescription
        } else {
            let httpResponse = response as? HTTPURLResponse
            payload["status"] = httpResponse?.statusCode ?? 0
            var headers: [String: String] = [:]
            if let fields = httpResponse?.allHeaderFields {
                for (key, value) in fields {
                    headers["\(key)".lowercased()] = "\(value)"
                }
            }
            payload["headers"] = headers
            if !destination.isEmpty {
                payload["destFilePath"] = destination
                payload["length"] = length
            } else if let data = data, !data.isEmpty {
                payload["bodyBase64"] = data.base64EncodedString()
                payload["length"] = data.count
                if data.count <= 64 * 1024 {
                    payload["bodyText"] = String(data: data, encoding: .utf8) ?? ""
                }
            } else {
                payload["length"] = 0
            }
        }
        let text = encodeJSON(payload)
        httpLock.lock()
        httpResults[identifier] = text
        httpLock.unlock()
    }
}

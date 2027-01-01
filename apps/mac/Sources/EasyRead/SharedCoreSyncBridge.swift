//
//  SharedCoreSyncBridge.swift
//  EasyRead macOS client
//
//  Runs the shared kernel's sync engine (`packages/core`) inside the
//  JavaScriptCore runtime that `SharedCoreRuntime` owns.
//
//  Layering
//  --------
//  * `SharedCoreSyncBridge` knows nothing about the Keychain, the shelf UI or
//    `LibraryStore`. It takes the account settings, the working shelf and the
//    transfer switches as plain values and returns plain values.
//  * `ZenReaderSync` is the thin layer that reads the password from the
//    Keychain, turns `LibraryBook`s into shelf records and turns the kernel's
//    answer back into `ZenSyncResult` / `ZenProgressUpdate`.
//
//  Threading
//  ---------
//  Every JavaScript call happens on the runtime's own serial queue, so the
//  bridge must be called from a background thread. The native operations the
//  kernel calls back into (progress, cancellation, file facts) only read
//  immutable state or dispatch to the caller; they never call the runtime
//  again, because the runtime forbids re-entering itself from the JavaScript
//  thread.
//

import Foundation
import PDFKit

// MARK: - Progress

/// The phase of a shared-kernel sync pass.
///
/// The kernel reports free-form Chinese progress strings; this maps them onto
/// the small set of stages the macOS user interface knows.
enum SharedCoreSyncStage {
    case checking
    case downloading(done: Int, total: Int)
    case preparing
    case uploading(done: Int, total: Int)
    case writingSnapshot

    init(kernelStage: String, done: Int, total: Int) {
        if kernelStage.contains("重试") {
            self = .checking
        } else if kernelStage.contains("下载") {
            self = .downloading(done: done, total: total)
        } else if kernelStage.contains("上传") {
            self = .uploading(done: done, total: total)
        } else if kernelStage.contains("检查") {
            self = .checking
        } else if kernelStage.contains("进度") {
            self = .preparing
        } else if kernelStage.contains("书架") {
            self = .preparing
        } else if kernelStage.contains("快照") {
            self = .writingSnapshot
        } else {
            self = .preparing
        }
    }
}

// MARK: - Configuration

/// Everything the kernel needs to talk to the WebDAV account.
///
/// The password only ever lives in this struct and in the JavaScript heap; it
/// is never written to disk and never logged.
struct SharedCoreSyncConfiguration {
    /// The account root, e.g. `https://dav.example.com/dav/`.
    var server: String
    var username: String
    var password: String
    /// `easyread` or `zenreader`.
    var namespace: String
    var userAgent: String
    /// Directory the kernel may download cloud books into.
    var cloudBooksDir: String
    /// Stable device identity, persisted by the caller.
    var deviceId: String
    /// Upper bound for a single HTTP request, in milliseconds. 0 keeps the
    /// kernel's own timeouts (30 s for small requests, 120 s for book files).
    var httpTimeoutCapMs: Int = 0
}

// MARK: - Shelf

/// One shelf record, in the shape the kernel's `SyncBook` expects.
///
/// The kernel adds two fields the macOS shelf model keeps elsewhere:
/// `objectID` (the phone's `objectID`) and `shownPercent` (the phone's own
/// percentage, shown on the shelf label).
struct SharedCoreShelfBook: Codable, Equatable {
    var id: String
    var title: String
    var author: String
    var format: String
    var path: String
    var size: Int
    var source: String
    /// Milliseconds since the epoch.
    var addedAt: Double
    var progress: Double
    var textProgress: Double
    /// Milliseconds since the epoch; 0 when the book was never read here.
    var progressUpdatedAt: Double
    var locatorText: String
    var locatorProgress: Double
    var pageCount: Int
    var objectID: String
    /// The phone's own percentage, or -1 when unknown.
    var shownPercent: Double

    var jsonObject: [String: Any] {
        [
            "id": id,
            "title": title,
            "author": author,
            "format": format,
            "path": path,
            "size": size,
            "source": source,
            "addedAt": addedAt,
            "progress": progress,
            "textProgress": textProgress,
            "progressUpdatedAt": progressUpdatedAt,
            "locatorText": locatorText,
            "locatorProgress": locatorProgress,
            "pageCount": pageCount,
            "objectID": objectID,
            "shownPercent": shownPercent
        ]
    }
}

// MARK: - Answers

/// A cloud position the kernel applied to a shelf record.
struct SharedCoreProgressUpdate: Decodable, Equatable {
    var id: String
    var progress: Double
    var textProgress: Double
    /// Milliseconds since the epoch.
    var updatedAt: Double
    var locatorText: String
    var fromCloud: Bool
}

/// The kernel's `SyncResult` plus everything the host side observed.
struct SharedCoreSyncResponse: Decodable {
    struct KernelResult: Decodable {
        var remoteSnapshot: String
        var totalRemoteBooks: Int
        var matched: Int
        var pulled: Int
        var pushed: Int
        var downloadedBooks: Int
        var uploadedBooks: Int
        var transferSkipped: Int
        var failures: [String]
        var removedBookIds: [String]
        var uploadedSnapshot: String
        var manifestWarning: String
        var orphanBlobsRemoved: Int?
    }

    var ok: Bool
    var result: KernelResult
    /// Books the kernel created and put on the shelf.
    var imported: [SharedCoreShelfBook]
    /// Shelf records the kernel removed.
    var removed: [String]
    /// Cloud positions the kernel applied.
    var updates: [SharedCoreProgressUpdate]
    /// `objectID` the kernel learned or assigned, keyed by shelf id.
    var objectIDs: [String: String]
    /// The phone's percentage, keyed by shelf id.
    var shownPercents: [String: Double]
    /// The shelf after the pass.
    var shelf: [SharedCoreShelfBook]
}

/// What the kernel expects to transfer, computed without changing anything.
struct SharedCoreSyncPlan: Decodable, Equatable {
    var downloadCount: Int
    var downloadTitles: [String]
    var uploadCount: Int
    var uploadBytes: Double
    var uploadTitles: [String]
    var matched: Int
    var transferSkipped: Int
}

// MARK: - Bridge

/// One kernel call.
///
/// A round owns the cancel flag of the call it belongs to, so a cancel can
/// only ever reach the pass it was issued for.
final class SharedCoreSyncRound {
    private let lock = NSLock()
    private var cancelled = false

    var isCancelled: Bool {
        lock.lock()
        defer { lock.unlock() }
        return cancelled
    }

    func cancel() {
        lock.lock()
        cancelled = true
        lock.unlock()
    }
}

/// Drives the shared kernel's sync engine over a WebDAV account.
final class SharedCoreSyncBridge {

    /// The bridge used by the app. Tests build their own instance with their
    /// own runtime.
    static let shared = SharedCoreSyncBridge()

    /// How long one sync pass may take. A large library with a slow link
    /// needs room; the kernel's own HTTP timeouts are shorter.
    static let syncTimeout: TimeInterval = 900

    /// The message the kernel reports when a book file was deliberately not
    /// hashed because this pass does not upload book files. The Swift side
    /// removes these entries from the failure list again.
    static let skippedUploadMarker = "本轮不传输书籍文件"

    private let runtime: SharedCoreRuntime
    private let lock = NSLock()
    private let installLock = NSLock()
    private var progressSink: ((SharedCoreSyncStage) -> Void)?
    /// The round that owns the progress sink, so it can be released again.
    private var progressOwner: String?
    /// The rounds that are running, keyed by their token.
    private var rounds: [String: SharedCoreSyncRound] = [:]
    /// The round of the running sync pass. Only this round can be cancelled,
    /// so an auxiliary call is never affected by a cancel.
    private var syncRound: String?
    /// The largest number of cached text models that was seen during the
    /// last pass. The text model holds a whole book, so this shows whether a
    /// pass really used the cache and whether it was cleared afterwards.
    private var peakTextModelCount = 0
    private var installedRuntimes: Set<ObjectIdentifier> = []

    init(runtime: SharedCoreRuntime = .shared) {
        self.runtime = runtime
    }

    // MARK: Public API

    /// Runs one sync pass.
    ///
    /// - Parameters:
    ///   - mode: the kernel's mode string: `upload`, `download` or `sync`.
    ///   - denyDownloads / denyUploads: switch the book transfer off while the
    ///     kernel still reconciles reading positions. The kernel couples the
    ///     two, the Mac does not, so the switch is enforced in the transport.
    func sync(
        configuration: SharedCoreSyncConfiguration,
        shelf: [SharedCoreShelfBook],
        mode: String,
        denyDownloads: Bool,
        denyUploads: Bool,
        progress: ((SharedCoreSyncStage) -> Void)? = nil
    ) throws -> SharedCoreSyncResponse {
        let round = try beginRound(progress: progress)
        markCancellable(round: round)
        defer { endRound(round, cancellable: true) }
        let payload = try configurationJSON(
            configuration,
            shelf: shelf,
            denyDownloads: denyDownloads,
            denyUploads: denyUploads,
            round: round
        )
        let raw = try runtime.callJS(
            "__macSync.run",
            arguments: [payload, mode],
            timeout: SharedCoreSyncBridge.syncTimeout,
            scope: scope(for: configuration, shelf: shelf)
        )
        return try decode(SharedCoreSyncResponse.self, from: raw)
    }

    /// Writes a deletion snapshot for one book and removes its cloud file.
    ///
    /// - Returns: the name of the published snapshot, or nil when the cloud
    ///   has no snapshot at all.
    func deleteCloudBook(
        configuration: SharedCoreSyncConfiguration,
        shelf: [SharedCoreShelfBook],
        bookID: String
    ) throws -> String? {
        let round = try beginRound(progress: nil)
        defer { endRound(round, cancellable: false) }
        let payload = try configurationJSON(
            configuration,
            shelf: shelf,
            denyDownloads: false,
            denyUploads: false,
            round: round
        )
        let raw = try runtime.callJS(
            "__macSync.delete",
            arguments: [payload, bookID],
            timeout: SharedCoreSyncBridge.syncTimeout,
            scope: scope(for: configuration, shelf: shelf)
        )
        struct Answer: Decodable {
            var ok: Bool
            var snapshot: String
        }
        let answer = try decode(Answer.self, from: raw)
        return answer.snapshot.isEmpty ? nil : answer.snapshot
    }

    /// Counts the cloud files no live snapshot entry references any more.
    func cleanupOrphanBlobs(
        configuration: SharedCoreSyncConfiguration
    ) throws -> Int {
        let round = try beginRound(progress: nil)
        defer { endRound(round, cancellable: false) }
        let payload = try configurationJSON(
            configuration,
            shelf: [],
            denyDownloads: false,
            denyUploads: false,
            round: round
        )
        let raw = try runtime.callJS(
            "__macSync.cleanup",
            arguments: [payload],
            timeout: SharedCoreSyncBridge.syncTimeout,
            scope: scope(for: configuration, shelf: [])
        )
        struct Answer: Decodable {
            var ok: Bool
            var count: Int
        }
        return try decode(Answer.self, from: raw).count
    }

    /// Reads the cloud's snapshot count; used by the "test connection" button.
    func testConnection(configuration: SharedCoreSyncConfiguration) throws -> Int {
        let round = try beginRound(progress: nil)
        defer { endRound(round, cancellable: false) }
        let payload = try configurationJSON(
            configuration,
            shelf: [],
            denyDownloads: false,
            denyUploads: false,
            round: round
        )
        let raw = try runtime.callJS(
            "__macSync.testConnection",
            arguments: [payload],
            timeout: 120,
            scope: scope(for: configuration, shelf: [])
        )
        struct Answer: Decodable {
            var ok: Bool
            var count: Int
        }
        return try decode(Answer.self, from: raw).count
    }

    /// Computes the transfer plan without touching the cloud's data.
    func plan(
        configuration: SharedCoreSyncConfiguration,
        shelf: [SharedCoreShelfBook]
    ) throws -> SharedCoreSyncPlan {
        let round = try beginRound(progress: nil)
        defer { endRound(round, cancellable: false) }
        let payload = try configurationJSON(
            configuration,
            shelf: shelf,
            denyDownloads: false,
            denyUploads: false,
            round: round
        )
        let raw = try runtime.callJS(
            "__macSync.plan",
            arguments: [payload],
            timeout: 120,
            scope: scope(for: configuration, shelf: shelf)
        )
        return try decode(SharedCoreSyncPlan.self, from: raw)
    }

    /// Asks the running sync pass to stop.
    ///
    /// The kernel checks the flag between batches; an in-flight HTTP request
    /// finishes first. Only the running sync pass is affected: the auxiliary
    /// calls (plan, cleanup, test connection) run in their own round and stay
    /// unaffected by a cancel.
    func cancel() {
        lock.lock()
        let token = syncRound
        lock.unlock()
        guard let token else { return }
        cancel(round: token)
    }

    /// The largest number of cached text models the last pass used.
    var observedTextModelPeak: Int {
        lock.lock()
        defer { lock.unlock() }
        return peakTextModelCount
    }

    // MARK: Internals

    /// Starts a new round.
    ///
    /// Every kernel call runs in its own round, identified by a token. The
    /// token travels to the kernel, which reports it back when it asks
    /// whether the pass was cancelled, so a cancel can only ever reach the
    /// round it was issued for.
    private func beginRound(progress: ((SharedCoreSyncStage) -> Void)?) throws -> String {
        try install()
        let token = UUID().uuidString
        lock.lock()
        if let progress = progress {
            progressSink = progress
            progressOwner = token
        }
        rounds[token] = SharedCoreSyncRound()
        peakTextModelCount = 0
        lock.unlock()
        return token
    }

    /// Marks the round as the cancellable sync pass.
    private func markCancellable(round token: String) {
        lock.lock()
        syncRound = token
        lock.unlock()
    }

    /// Ends a round and releases everything it owned.
    private func endRound(_ token: String, cancellable: Bool) {
        lock.lock()
        rounds.removeValue(forKey: token)
        if cancellable, syncRound == token { syncRound = nil }
        if progressOwner == token {
            progressSink = nil
            progressOwner = nil
        }
        lock.unlock()
        clearModelCaches()
    }

    private func cancel(round token: String) {
        lock.lock()
        rounds[token]?.cancel()
        lock.unlock()
    }

    /// Whether the given round was cancelled.
    private func isCancelled(round token: String) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return rounds[token]?.isCancelled ?? false
    }

    /// The paths and hosts one kernel call may use.
    ///
    /// The book paths of the current shelf are the files the kernel reads and
    /// hashes; the cloud book directory is where downloads land; the server
    /// host is the only host the kernel may talk to.
    private func scope(
        for configuration: SharedCoreSyncConfiguration,
        shelf: [SharedCoreShelfBook]
    ) -> SharedCorePathScope {
        var readPaths = shelf.map(\.path)
        if !configuration.cloudBooksDir.isEmpty {
            readPaths.append(configuration.cloudBooksDir)
        }
        var writePaths: [String] = []
        if !configuration.cloudBooksDir.isEmpty {
            writePaths.append(configuration.cloudBooksDir)
        }
        var hosts: [String] = []
        if let host = SharedCorePathPolicy.host(of: configuration.server) {
            hosts.append(host)
        }
        return SharedCorePathScope(
            readPaths: readPaths,
            writePaths: writePaths,
            httpHosts: hosts
        )
    }

    /// Drops the kernel's per-pass caches.
    ///
    /// The text model holds a whole book, so it must not survive the pass
    /// that built it. The JavaScript side clears the caches as well; this
    /// call is the second line of defence for the paths that never reach the
    /// JavaScript `finally` (a timeout, for example).
    private func clearModelCaches() {
        _ = try? runtime.callJS("__macSync.clearCaches", arguments: [], timeout: 15)
    }

    private func install() throws {
        installLock.lock()
        defer { installLock.unlock() }
        let key = ObjectIdentifier(runtime)
        lock.lock()
        let alreadyInstalled = installedRuntimes.contains(key)
        lock.unlock()
        guard !alreadyInstalled else { return }

        runtime.registerNativeHandler(op: "macSyncProgress") { [weak self] arguments in
            guard let self else { return ["ok": false] }
            let stage = arguments["stage"] as? String ?? ""
            let done = (arguments["done"] as? NSNumber)?.intValue ?? 0
            let total = (arguments["total"] as? NSNumber)?.intValue ?? 0
            let textModels = (arguments["textModels"] as? NSNumber)?.intValue ?? 0
            self.lock.lock()
            let sink = self.progressSink
            if textModels > self.peakTextModelCount {
                self.peakTextModelCount = textModels
            }
            self.lock.unlock()
            sink?(SharedCoreSyncStage(kernelStage: stage, done: done, total: total))
            return ["ok": true]
        }

        runtime.registerNativeHandler(op: "macSyncCancelled") { [weak self] arguments in
            guard let self else { return ["cancelled": false] }
            let token = arguments["round"] as? String ?? ""
            return ["cancelled": self.isCancelled(round: token)]
        }

        runtime.registerNativeHandler(op: "macFileInfo") { arguments in
            let path = arguments["path"] as? String ?? ""
            return SharedCoreSyncBridge.fileInfo(at: path)
        }

        runtime.registerNativeHandler(op: "macPageCount") { arguments in
            let path = arguments["path"] as? String ?? ""
            let format = arguments["format"] as? String ?? ""
            return ["pages": SharedCoreSyncBridge.pageCount(at: path, format: format)]
        }

        _ = try runtime.evaluateJSON(SharedCoreSyncBridge.javaScriptSource)
        lock.lock()
        installedRuntimes.insert(key)
        lock.unlock()
    }

    private func configurationJSON(
        _ configuration: SharedCoreSyncConfiguration,
        shelf: [SharedCoreShelfBook],
        denyDownloads: Bool,
        denyUploads: Bool,
        round: String
    ) throws -> String {
        let object: [String: Any] = [
            "server": configuration.server,
            "username": configuration.username,
            "password": configuration.password,
            "namespace": configuration.namespace,
            "userAgent": configuration.userAgent,
            "cloudBooksDir": configuration.cloudBooksDir,
            "deviceId": configuration.deviceId,
            "denyDownloads": denyDownloads,
            "denyUploads": denyUploads,
            "httpTimeoutCapMs": configuration.httpTimeoutCapMs,
            "skippedUploadMarker": SharedCoreSyncBridge.skippedUploadMarker,
            "round": round,
            "shelf": shelf.map { $0.jsonObject }
        ]
        let data = try JSONSerialization.data(withJSONObject: object, options: [])
        guard let text = String(data: data, encoding: .utf8) else {
            throw SharedCoreError.invalidEnvelope("the sync configuration is not UTF-8")
        }
        return text
    }

    /// Decodes a JSON string the kernel produced.
    ///
    /// The kernel always answers with a JSON *string*, never with a nested
    /// object: the Swift 5.8 optimizer cannot be trusted with dictionaries
    /// that outlive the runtime call that produced them.
    private func decode<T: Decodable>(_ type: T.Type, from raw: Any?) throws -> T {
        guard let text = raw as? String,
              let data = text.data(using: .utf8) else {
            throw SharedCoreError.invalidEnvelope("the kernel did not answer with JSON")
        }
        return try JSONDecoder().decode(type, from: data)
    }

    // MARK: Native file facts

    private static func fileInfo(at path: String) -> [String: Any] {
        let attributes = try? FileManager.default.attributesOfItem(atPath: path)
        let size = (attributes?[.size] as? NSNumber)?.intValue ?? 0
        let modified = (attributes?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
        return ["size": size, "mtime": Int((modified * 1000).rounded())]
    }

    /// Page count of a paged book file.
    ///
    /// PDFs are read with PDFKit; a comic is a zip file, so its pages are the
    /// image entries it holds.
    private static func pageCount(at path: String, format: String) -> Int {
        switch format.uppercased() {
        case "PDF":
            guard let document = PDFDocument(url: URL(fileURLWithPath: path)) else { return 0 }
            return document.pageCount
        case "CBZ":
            return comicPageCount(at: path)
        default:
            return 0
        }
    }

    private static let comicImageExtensions: Set<String> = [
        "jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff", "avif", "heic"
    ]

    private static func comicPageCount(at path: String) -> Int {
        guard let archive = try? ZipArchive(url: URL(fileURLWithPath: path)) else { return 0 }
        var count = 0
        for name in archive.names {
            guard ZipArchive.isSafePath(name), !name.hasSuffix("/") else { continue }
            let ext = (name as NSString).pathExtension.lowercased()
            if comicImageExtensions.contains(ext) { count += 1 }
        }
        return count
    }

    // MARK: - JavaScript

    /// The kernel-side adapter: a `SyncHost` and a `WebDavTransport` that talk
    /// to the native bridge.
    ///
    /// It is injected into the JavaScript context once per runtime; every
    /// entry point answers with a JSON *string* so that nothing but plain
    /// Swift values has to cross the bridge.
    static let javaScriptSource = """
    (function () {
      'use strict';

      var g = globalThis;
      var Core = g.EasyReadCore;
      if (!Core) { throw new Error('the shared kernel is not loaded'); }

      // Status used when the book transfer is switched off for this pass.
      // The kernel turns it into a failure message that contains "HTTP 599";
      // the Swift side removes those entries again.
      var DENIED = 599;

      // Text the kernel reports when a book file is deliberately not hashed.
      // The Swift side passes the same text in and removes those failures.

      function native(op, args) {
        var raw = g.__nativeBridge(op, JSON.stringify(args || {}));
        var parsed;
        try { parsed = JSON.parse(raw); }
        catch (error) { throw new Error('native bridge returned invalid JSON for op ' + op); }
        if (parsed && parsed.error) { throw new Error(parsed.error); }
        return parsed || {};
      }

      function uuid() {
        var hex = '0123456789abcdef';
        var out = '';
        for (var i = 0; i < 36; i++) {
          if (i === 8 || i === 13 || i === 18 || i === 23) { out += '-'; continue; }
          if (i === 14) { out += '4'; continue; }
          if (i === 19) { out += hex.charAt(8 + Math.floor(Math.random() * 4)); continue; }
          out += hex.charAt(Math.floor(Math.random() * 16));
        }
        return out;
      }

      var textModelCache = {};
      var pageCountCache = {};

      function hasKey(map, key) {
        return Object.prototype.hasOwnProperty.call(map, key);
      }

      function fileInfo(path) {
        try { return native('macFileInfo', { path: path }); }
        catch (error) { return { size: 0, mtime: 0 }; }
      }

      function fileSize(path) {
        try { return native('fileSize', { path: path }).size || 0; }
        catch (error) { return 0; }
      }

      function fileExists(path) {
        try { return native('fileExists', { path: path }).exists === true; }
        catch (error) { return false; }
      }

      function pageCountOf(path, format) {
        if (!path) { return 0; }
        var key = path + '|' + String(format || '').toUpperCase();
        if (hasKey(pageCountCache, key)) { return pageCountCache[key]; }
        var pages = 0;
        try {
          pages = native('macPageCount', { path: path, format: String(format || '').toUpperCase() }).pages || 0;
        } catch (error) { pages = 0; }
        pageCountCache[key] = pages;
        return pages;
      }

      function readBytes(path) {
        var raw = native('readFileBase64', { path: path });
        return g.__easyReadB64Decode(raw.base64);
      }

      /**
       * The extracted-text model of a book, built with the shared kernel so
       * that the position conversion is the same everywhere.
       *
       * The result is cached by path, size and modification time: a book is
       * parsed at most once per sync pass.
       */
      function textModelOf(book) {
        if (!book || !book.path) { return null; }
        var format = String(book.format || '').toUpperCase();
        if (format === 'PDF' || format === 'CBZ') { return null; }
        var info = fileInfo(book.path);
        var key = book.path + '|' + info.size + '|' + info.mtime;
        if (hasKey(textModelCache, key)) { return textModelCache[key]; }
        var model = null;
        try {
          var rendered = Core.renderForBridge(format, readBytes(book.path), false, null, true);
          if (rendered && !rendered.error && rendered.textModel) { model = rendered.textModel; }
        } catch (error) {
          model = null;
        }
        textModelCache[key] = model;
        return model;
      }

      /** A request for one book file below the object folder. */
      function isBookBlob(method, url) {
        if (method !== 'GET' && method !== 'PUT' && method !== 'DELETE') { return false; }
        return String(url || '').indexOf('/objects/books/') >= 0;
      }

      /** A request for the object folder itself (listing or creating it). */
      function isBookFolder(method, url) {
        if (method !== 'PROPFIND' && method !== 'MKCOL') { return false; }
        return String(url || '').indexOf('/objects/books') >= 0;
      }

      function denied() {
        return Promise.resolve({ status: DENIED, headers: {}, bytes: new Uint8Array(0) });
      }

      function makeTransport(state) {
        return {
          send: function (spec) {
            var method = String(spec.method || 'GET').toUpperCase();
            var url = String(spec.url || '');
            if (state.cancelled) {
              throw new Error('同步已取消');
            }
            // The Mac keeps "which books travel" and "who wins a position
            // conflict" apart; the kernel couples them. A pass that must not
            // move book files refuses them here, before any network traffic.
            if (state.denyDownloads && method === 'GET' && isBookBlob(method, url)) {
              return denied();
            }
            if (state.denyUploads && method === 'PUT' && isBookBlob(method, url)) {
              return denied();
            }
            if (state.denyUploads && isBookFolder(method, url)) {
              return denied();
            }
            if (state.nativeCancelled()) {
              state.cancel();
              throw new Error('同步已取消');
            }
            var timeout = spec.timeoutMs || 0;
            if (state.httpTimeoutCapMs > 0
                && (timeout === 0 || timeout > state.httpTimeoutCapMs)) {
              timeout = state.httpTimeoutCapMs;
            }
            return g.__easyReadHttp({
              method: method,
              url: url,
              headers: spec.headers || {},
              bodyText: spec.bodyText || '',
              bodyBase64: spec.body ? g.__easyReadB64Encode(spec.body) : '',
              bodyFilePath: spec.bodyPath || '',
              destFilePath: spec.destPath || '',
              timeoutMs: timeout
            }).then(function (response) {
              return { status: response.status, bytes: response.bytes, headers: response.headers };
            });
          },
          cancel: function () { state.cancelled = true; }
        };
      }

      function makeBook(raw) {
        return {
          id: String(raw.id || ''),
          title: String(raw.title || ''),
          author: String(raw.author || ''),
          format: String(raw.format || ''),
          path: String(raw.path || ''),
          size: Number(raw.size || 0),
          source: String(raw.source || 'jianguoyun'),
          addedAt: Number(raw.addedAt || 0),
          progress: Number(raw.progress || 0),
          textProgress: Number(raw.textProgress || 0),
          progressUpdatedAt: Number(raw.progressUpdatedAt || 0),
          locatorText: String(raw.locatorText || ''),
          locatorProgress: raw.locatorProgress === undefined ? -1 : Number(raw.locatorProgress),
          pageCount: Number(raw.pageCount || 0),
          objectID: String(raw.objectID || ''),
          shownPercent: typeof raw.shownPercent === 'number' ? raw.shownPercent : -1,
          removed: false
        };
      }

      function makeState(config) {
        var state = {
          shelf: [],
          imported: [],
          removed: [],
          updates: [],
          objectIDs: {},
          shownPercents: {},
          cancelled: false,
          round: String(config.round || ''),
          denyDownloads: config.denyDownloads === true,
          denyUploads: config.denyUploads === true,
          httpTimeoutCapMs: Number(config.httpTimeoutCapMs || 0),
          engine: null,
          transport: null
        };
        var books = config.shelf || [];
        for (var i = 0; i < books.length; i++) { state.shelf.push(makeBook(books[i])); }
        state.nativeCancelled = function () {
          // The round token makes the answer about this pass only: a cancel
          // that was issued for another pass never reaches this one.
          try { return native('macSyncCancelled', { round: state.round }).cancelled === true; }
          catch (error) { return false; }
        };
        state.cancel = function () {
          state.cancelled = true;
          if (state.engine) { state.engine.cancel(); }
        };
        state.transport = makeTransport(state);
        return state;
      }

      /**
       * The kernel's SyncHost.
       *
       * The shelf is the working copy of this sync pass. `cloudShelf` hands
       * out a filtered copy, because the kernel removes books while it walks
       * the list it was given.
       */
      function makeHost(state, config) {
        var shelf = state.shelf;

        function findByPath(path) {
          for (var i = 0; i < shelf.length; i++) {
            if (!shelf[i].removed && shelf[i].path === path) { return shelf[i]; }
          }
          return null;
        }

        function newBook() {
          return {
            id: '', title: '', author: '', format: '', path: '', size: 0,
            source: 'jianguoyun', addedAt: 0, progress: 0, textProgress: 0,
            progressUpdatedAt: 0, locatorText: '', locatorProgress: -1, pageCount: 0,
            objectID: '', shownPercent: -1, removed: false
          };
        }

        return {
          transport: function () { return state.transport; },
          namespace: function () { return config.namespace; },
          userAgent: function () { return config.userAgent; },
          server: function () { return config.server; },
          username: function () { return config.username; },
          password: function () { return config.password; },
          deviceId: function () { return config.deviceId; },
          setDeviceId: function (value) { config.deviceId = value; },
          // The password never reaches the disk: the Mac keeps it in the
          // Keychain and passes it in for every pass.
          saveSyncSettings: function () { },
          markSyncDone: function () { },
          cloudShelf: function () {
            var live = [];
            for (var i = 0; i < shelf.length; i++) {
              if (!shelf[i].removed) { live.push(shelf[i]); }
            }
            return live;
          },
          findByPath: findByPath,
          createBook: newBook,
          addBook: function (book) {
            book.removed = false;
            shelf.push(book);
            state.imported.push(book);
          },
          removeFromShelf: function (book) {
            for (var i = 0; i < shelf.length; i++) {
              if (shelf[i].id === book.id) { shelf[i].removed = true; break; }
            }
            state.removed.push(book.id);
          },
          applyCloudPosition: function (book, progress, textProgress, locatorText,
                                        updatedAt, shownPercent) {
            book.progress = progress;
            book.textProgress = textProgress;
            book.locatorText = locatorText;
            book.progressUpdatedAt = updatedAt;
            if (shownPercent >= 0) { book.shownPercent = shownPercent; }
            if (shownPercent >= 0) { state.shownPercents[book.id] = shownPercent; }
            state.updates.push({
              id: book.id,
              progress: progress,
              textProgress: textProgress,
              updatedAt: updatedAt,
              locatorText: locatorText,
              fromCloud: true
            });
          },
          flushLibrary: function () { },
          makeBookId: uuid,
          objectIdOf: function (book) { return book.objectID || ''; },
          setObjectIdOf: function (book, value) {
            book.objectID = value || '';
            state.objectIDs[book.id] = book.objectID;
          },
          shownPercentOf: function (book) {
            return typeof book.shownPercent === 'number' ? book.shownPercent : -1;
          },
          setShownPercentOf: function (book, value) {
            book.shownPercent = value;
            state.shownPercents[book.id] = value;
          },
          pdfPageCountOf: function (book) { return pageCountOf(book.path, book.format); },
          pageCountOfFile: function (path, format) {
            return new Promise(function (resolve) { resolve(pageCountOf(path, format)); });
          },
          textModelOf: function (book) { return textModelOf(book); },
          fileExists: fileExists,
          fileSize: fileSize,
          cloudBooksDir: function () { return config.cloudBooksDir; },
          sha256File: function (path) {
            return new Promise(function (resolve, reject) {
              if (state.denyUploads) {
                reject(new Error(config.skippedUploadMarker || 'skipped'));
                return;
              }
              try { resolve(native('sha256File', { path: path }).sha256); }
              catch (error) { reject(error); }
            });
          },
          yieldUi: function () {
            return new Promise(function (resolve) {
              g.setTimeout(function () {
                if (state.nativeCancelled()) { state.cancel(); }
                resolve();
              }, 0);
            });
          }
        };
      }

      function reportProgress(stage, done, total) {
        try {
          native('macSyncProgress', {
            stage: stage,
            done: done,
            total: total,
            textModels: Object.keys(textModelCache).length
          });
        }
        catch (error) { /* progress is best effort */ }
      }

      function clearModelCaches() {
        textModelCache = {};
        pageCountCache = {};
      }

      /**
       * Clears the per-pass caches whether the promise resolved or rejected.
       *
       * The text model holds a whole book, so it must not outlive the pass
       * that built it — not even when the pass failed.
       */
      function settleWithClearedCaches(promise) {
        return promise.then(function (value) {
          clearModelCaches();
          return value;
        }, function (error) {
          clearModelCaches();
          throw error;
        });
      }

      function answerOf(state, result) {
        var live = [];
        var imported = [];
        for (var i = 0; i < state.shelf.length; i++) {
          if (!state.shelf[i].removed) { live.push(state.shelf[i]); }
        }
        for (var j = 0; j < state.imported.length; j++) {
          if (!state.imported[j].removed) { imported.push(state.imported[j]); }
        }
        return JSON.stringify({
          ok: true,
          result: {
            remoteSnapshot: result.remoteSnapshot,
            totalRemoteBooks: result.totalRemoteBooks,
            matched: result.matched,
            pulled: result.pulled,
            pushed: result.pushed,
            downloadedBooks: result.downloadedBooks,
            uploadedBooks: result.uploadedBooks,
            transferSkipped: result.transferSkipped,
            failures: result.failures || [],
            removedBookIds: result.removedBookIds || [],
            uploadedSnapshot: result.uploadedSnapshot,
            manifestWarning: result.manifestWarning,
            orphanBlobsRemoved: result.orphanBlobsRemoved || 0
          },
          imported: imported,
          removed: state.removed,
          updates: state.updates,
          objectIDs: state.objectIDs,
          shownPercents: state.shownPercents,
          shelf: live
        });
      }

      function filesOf(root) {
        if (!root) { return []; }
        var node = root.get('files');
        if (!node || node.kind !== Core.JsonKind.ARRAY) { return []; }
        return node.arrayValue;
      }

      g.__macSync = {
        run: function (configJson, mode) {
          var config = JSON.parse(configJson);
          var state = makeState(config);
          var host = makeHost(state, config);
          var engine = new Core.ZenSyncEngine(host);
          state.engine = engine;
          return settleWithClearedCaches(
            engine.sync(mode, reportProgress).then(function (result) {
              return answerOf(state, result);
            })
          );
        },

        delete: function (configJson, bookId) {
          var config = JSON.parse(configJson);
          var state = makeState(config);
          var host = makeHost(state, config);
          var engine = new Core.ZenSyncEngine(host);
          state.engine = engine;
          var book = null;
          for (var i = 0; i < state.shelf.length; i++) {
            if (state.shelf[i].id === bookId) { book = state.shelf[i]; break; }
          }
          if (!book) {
            return Promise.resolve(JSON.stringify({ ok: false, snapshot: '' }));
          }
          var client = new Core.WebDavClient(state.transport, config.server,
            config.username, config.password, config.namespace, config.userAgent);
          return settleWithClearedCaches(client.latestSnapshotOrNull().then(function (latest) {
            if (latest === null) {
              return JSON.stringify({ ok: true, snapshot: '' });
            }
            return engine.deleteCloudBook(book).then(function (name) {
              return JSON.stringify({ ok: true, snapshot: name || '' });
            });
          }));
        },

        cleanup: function (configJson) {
          var config = JSON.parse(configJson);
          var state = makeState(config);
          var host = makeHost(state, config);
          var engine = new Core.ZenSyncEngine(host);
          state.engine = engine;
          return settleWithClearedCaches(engine.cleanupOrphanBlobs().then(function (count) {
            return JSON.stringify({ ok: true, count: count });
          }));
        },

        testConnection: function (configJson) {
          var config = JSON.parse(configJson);
          var state = makeState(config);
          var client = new Core.WebDavClient(state.transport, config.server,
            config.username, config.password, config.namespace, config.userAgent);
          return settleWithClearedCaches(client.testConnection().then(function (count) {
            return JSON.stringify({ ok: true, count: count });
          }));
        },

        /**
         * Drops the per-pass caches.
         *
         * The JavaScript side clears them as well; this entry point is the
         * second line of defence for a pass that never settled (a timeout).
         */
        clearCaches: function () {
          clearModelCaches();
          return 'ok';
        },

        /**
         * How many entries the per-pass caches hold.
         *
         * The text model holds a whole book, so the cache must be empty
         * again once a pass is over.
         */
        cacheState: function () {
          return JSON.stringify({
            textModels: Object.keys(textModelCache).length,
            pageCounts: Object.keys(pageCountCache).length
          });
        },

        plan: function (configJson) {
          var config = JSON.parse(configJson);
          var state = makeState(config);
          var client = new Core.WebDavClient(state.transport, config.server,
            config.username, config.password, config.namespace, config.userAgent);
          return settleWithClearedCaches(client.latestSnapshotOrNull().then(function (latest) {
            var files = latest === null ? [] : filesOf(latest.node);
            var matchedIndices = [];
            var matched = 0;
            var i;
            for (i = 0; i < state.shelf.length; i++) {
              var book = state.shelf[i];
              var index = Core.SyncRules.matchIndex(
                new Core.ZenMatchBook(book.title, book.author, book.format, book.objectID),
                files, fileSize(book.path));
              if (index >= 0) { matchedIndices.push(index); matched += 1; }
            }
            var downloadTitles = [];
            var transferSkipped = 0;
            var seen = {};
            for (i = 0; i < files.length; i++) {
              var entry = files[i];
              if (Core.SyncRules.int(entry, 'isRemove', 0) !== 0) { continue; }
              var objectID = Core.SyncRules.str(entry, 'objectID', '').trim();
              if (objectID.length === 0) { continue; }
              if (matchedIndices.indexOf(i) >= 0) { continue; }
              if (seen[objectID]) { continue; }
              seen[objectID] = true;
              var fileType = Core.SyncRules.str(entry, 'fileType', '').trim().toLowerCase();
              if (!Core.BookFormats.isSyncExtension(fileType)) {
                transferSkipped += 1;
                continue;
              }
              downloadTitles.push(Core.SyncRules.str(entry, 'displayName', objectID));
            }
            var uploadTitles = [];
            var uploadBytes = 0;
            for (i = 0; i < state.shelf.length; i++) {
              var local = state.shelf[i];
              var localIndex = Core.SyncRules.matchIndex(
                new Core.ZenMatchBook(local.title, local.author, local.format, local.objectID),
                files, fileSize(local.path));
              if (localIndex >= 0) { continue; }
              if (!Core.BookFormats.isPhoneSyncable(local.format)) { continue; }
              if (!fileExists(local.path)) { continue; }
              var size = fileSize(local.path);
              if (size <= 0) { continue; }
              uploadTitles.push(local.title);
              uploadBytes += size;
            }
            return JSON.stringify({
              downloadCount: downloadTitles.length,
              downloadTitles: downloadTitles,
              uploadCount: uploadTitles.length,
              uploadBytes: uploadBytes,
              uploadTitles: uploadTitles,
              matched: matched,
              transferSkipped: transferSkipped
            });
          }));
        }
      };
    })();
    """
}

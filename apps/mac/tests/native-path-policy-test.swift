//
//  native-path-policy-test.swift
//  EasyRead macOS client — native operation path gate
//
//  The shared kernel reaches the file system and the network through the
//  native operations of `SharedCoreRuntime`. Those operations may only touch
//  the directories the app owns and the paths the caller declared for the
//  call that is running.
//
//  The test proves that:
//
//    1. a write to /etc/passwd is refused and the file is untouched;
//    2. a read below ~/Library/Keychains is refused;
//    3. a delete below ~/Documents is refused and the file survives;
//    4. reading and writing inside the allowed directory still works;
//    5. a path that the caller declares for the call is readable, and the
//       same path is refused without that declaration;
//    6. an HTTP request to a host that was not declared is refused, while a
//       request to the declared host is accepted.
//
//  Everything happens inside a temporary directory; no user file, no keychain
//  and no network outside 127.0.0.1 is touched.
//
//  Usage:
//    native-path-policy-test --workspace <dir>
//

import Foundation

// MARK: - Test harness

final class TestLog {
    private let lock = NSLock()
    private var failures: [String] = []
    private var passed = 0

    func check(_ condition: Bool, _ message: String) {
        lock.lock()
        defer { lock.unlock() }
        if condition {
            passed += 1
            print("  ok   \(message)")
        } else {
            failures.append(message)
            print("  FAIL \(message)")
        }
    }

    var summary: String {
        lock.lock()
        defer { lock.unlock() }
        if failures.isEmpty {
            return "PASS: \(passed) checks"
        }
        return "FAIL: \(passed) checks passed, \(failures.count) failed:\n  - "
            + failures.joined(separator: "\n  - ")
    }

    var failed: Bool {
        lock.lock()
        defer { lock.unlock() }
        return !failures.isEmpty
    }
}

// MARK: - Helpers

/// The answer of a native operation.
struct NativeAnswer {
    let error: String?
    let body: [String: Any]

    init(_ text: String) {
        guard let data = text.data(using: .utf8),
              let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            self.error = "the answer was not JSON: \(text)"
            self.body = [:]
            return
        }
        self.error = object["error"] as? String
        self.body = object
    }
}

func jsQuote(_ value: String) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
          var text = String(data: data, encoding: .utf8), text.count >= 2 else {
        return "\"\""
    }
    text.removeFirst()
    text.removeLast()
    return text
}

func fileSize(_ path: String) -> Int {
    let attributes = try? FileManager.default.attributesOfItem(atPath: path)
    return (attributes?[.size] as? NSNumber)?.intValue ?? 0
}

func modifiedAt(_ path: String) -> Date? {
    let attributes = try? FileManager.default.attributesOfItem(atPath: path)
    return attributes?[.modificationDate] as? Date
}

// MARK: - Test entry point

@main
struct NativePathPolicyTest {

    static func main() {
        let log = TestLog()
        var workspace = ""
        var resources = ""
        let list = Array(CommandLine.arguments.dropFirst())
        var index = 0
        while index < list.count {
            let key = list[index]
            guard key.hasPrefix("--"), index + 1 < list.count else {
                index += 1
                continue
            }
            let value = list[index + 1]
            if key == "--workspace" { workspace = value }
            if key == "--resources" { resources = value }
            index += 2
        }
        guard !workspace.isEmpty, !resources.isEmpty else {
            print("usage: native-path-policy-test --workspace <dir> --resources <dir>")
            exit(2)
        }

        print("\n=== native path gate ===")

        let allowed = URL(fileURLWithPath: workspace, isDirectory: true)
            .appendingPathComponent("allowed", isDirectory: true)
        let outside = URL(fileURLWithPath: workspace, isDirectory: true)
            .appendingPathComponent("outside", isDirectory: true)
        let fileManager = FileManager.default
        try? fileManager.createDirectory(at: allowed, withIntermediateDirectories: true)
        try? fileManager.createDirectory(at: outside, withIntermediateDirectories: true)

        // The policy knows only the "allowed" directory; everything else needs
        // an explicit declaration for the call that needs it.
        let policy = SharedCorePathPolicy(readRoots: [allowed], writeRoots: [allowed])
        let runtime: SharedCoreRuntime
        do {
            runtime = try SharedCoreRuntime(
                scriptDirectory: URL(fileURLWithPath: resources, isDirectory: true),
                pathPolicy: policy
            )
        } catch {
            log.check(false, "the runtime loaded: \(error)")
            print("\n" + log.summary)
            exit(1)
        }
        log.check(true, "the runtime loaded")

        // A helper that calls a native operation directly.
        do {
            _ = try runtime.evaluateJSON(
                "globalThis.__testNative = function (op, args) {"
                + " var payload = typeof args === 'string' ? args : JSON.stringify(args || {});"
                + " return __nativeBridge(op, payload); };"
                + " 'ok';"
            )
        } catch {
            log.check(false, "the native helper was installed: \(error)")
            print("\n" + log.summary)
            exit(1)
        }

        func native(_ op: String, _ args: [String: Any], scope: SharedCorePathScope? = nil) -> NativeAnswer {
            let payload = (try? JSONSerialization.data(withJSONObject: args, options: []))
                .flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
            do {
                let result = try runtime.callJS(
                    "__testNative",
                    arguments: [op, payload],
                    timeout: 30,
                    scope: scope
                )
                return NativeAnswer(result as? String ?? "")
            } catch {
                return NativeAnswer("{\"error\":\"\(error)\"}")
            }
        }

        // MARK: 1. a write outside the allowed directories is refused

        let passwd = "/etc/passwd"
        let passwdSize = fileSize(passwd)
        let passwdModified = modifiedAt(passwd)
        let writePasswd = native("writeFileText", [
            "path": passwd,
            "text": "easyread was here\n"
        ])
        log.check(writePasswd.error != nil, "a write to /etc/passwd is refused")
        log.check(fileSize(passwd) == passwdSize, "/etc/passwd did not change size")
        log.check(modifiedAt(passwd) == passwdModified, "/etc/passwd did not change")

        let writeBase64 = native("writeFileBase64", [
            "path": "/etc/hosts",
            "base64": "MTI3LjAuMC4x"
        ])
        log.check(writeBase64.error != nil, "a base64 write to /etc/hosts is refused")

        // MARK: 2. a read below the keychain folder is refused

        let keychain = (NSHomeDirectory() as NSString)
            .appendingPathComponent("Library/Keychains/EasyRead.ZenReaderWebDAV.v4")
        let readKeychain = native("readFileText", ["path": keychain])
        log.check(readKeychain.error != nil, "a read below ~/Library/Keychains is refused")
        log.check(
            (readKeychain.error ?? "").contains("outside the directories"),
            "the refusal explains itself: \(readKeychain.error ?? "")"
        )
        let readKeychainBase64 = native("readFileBase64", ["path": keychain])
        log.check(readKeychainBase64.error != nil, "a base64 read below ~/Library/Keychains is refused")
        let hashKeychain = native("sha256File", ["path": keychain])
        log.check(hashKeychain.error != nil, "a digest below ~/Library/Keychains is refused")
        let sizeKeychain = native("fileSize", ["path": keychain])
        log.check(sizeKeychain.error != nil, "a size query below ~/Library/Keychains is refused")

        // MARK: 3. a delete outside the allowed directories is refused

        let documents = (NSHomeDirectory() as NSString).appendingPathComponent("Documents")
        let deleteDocuments = native("deleteFile", ["path": documents + "/easyread-should-not-exist.txt"])
        log.check(deleteDocuments.error != nil, "a delete below ~/Documents is refused")

        // A file that really exists outside the allowed directories must
        // survive the delete.
        let survivor = outside.appendingPathComponent("keep.txt")
        try? "keep".write(to: survivor, atomically: true, encoding: .utf8)
        let deleteSurvivor = native("deleteFile", ["path": survivor.path])
        log.check(deleteSurvivor.error != nil, "a delete outside the allowed directory is refused")
        log.check(
            FileManager.default.fileExists(atPath: survivor.path),
            "the file outside the allowed directory survived"
        )

        // MARK: 4. the allowed directory still works

        let allowedFile = allowed.appendingPathComponent("book.txt")
        let writeAllowed = native("writeFileText", [
            "path": allowedFile.path,
            "text": "hello"
        ])
        log.check(writeAllowed.error == nil, "a write inside the allowed directory works")
        log.check(
            FileManager.default.fileExists(atPath: allowedFile.path),
            "the file inside the allowed directory was written"
        )

        let readAllowed = native("readFileText", ["path": allowedFile.path])
        log.check(readAllowed.error == nil, "a read inside the allowed directory works")
        log.check(
            (readAllowed.body["text"] as? String) == "hello",
            "the read returned the written text"
        )

        let existsAllowed = native("fileExists", ["path": allowedFile.path])
        log.check(
            existsAllowed.body["exists"] as? Bool == true,
            "a file query inside the allowed directory works"
        )

        let sizeAllowed = native("fileSize", ["path": allowedFile.path])
        log.check(
            (sizeAllowed.body["size"] as? NSNumber)?.intValue == 5,
            "a size query inside the allowed directory works"
        )

        let hashAllowed = native("sha256File", ["path": allowedFile.path])
        log.check(
            (hashAllowed.body["sha256"] as? String) == "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
            "the digest of the allowed file is correct"
        )

        let mkdirAllowed = native("mkdir", ["path": allowed.appendingPathComponent("sub").path])
        log.check(mkdirAllowed.error == nil, "a directory inside the allowed directory is created")
        log.check(
            FileManager.default.fileExists(
                atPath: allowed.appendingPathComponent("sub").path
            ),
            "the directory was created"
        )

        // MARK: 5. a declared path is readable, without it it is not

        let declared = outside.appendingPathComponent("declared.txt")
        try? "declared".write(to: declared, atomically: true, encoding: .utf8)

        let withoutScope = native("readFileText", ["path": declared.path])
        log.check(withoutScope.error != nil, "the path is refused without a declaration")

        let withScope = native(
            "readFileText",
            ["path": declared.path],
            scope: SharedCorePathScope(readPaths: [declared.path])
        )
        log.check(withScope.error == nil, "the declared path is readable")
        log.check(
            (withScope.body["text"] as? String) == "declared",
            "the declared path returned its text"
        )

        // MARK: 6. HTTP is limited to the declared hosts

        let foreign = native("httpRequest", [
            "method": "GET",
            "url": "http://example.com/"
        ])
        log.check(foreign.error != nil, "a request to an undeclared host is refused")

        let insecure = native("httpRequest", [
            "method": "GET",
            "url": "ftp://127.0.0.1/"
        ])
        log.check(insecure.error != nil, "a request with a foreign scheme is refused")

        let allowedHost = native(
            "httpRequest",
            ["method": "GET", "url": "http://127.0.0.1:9/"],
            scope: SharedCorePathScope(httpHosts: ["127.0.0.1"])
        )
        log.check(allowedHost.error == nil, "a request to the declared host is accepted")
        log.check(
            allowedHost.body["requestId"] != nil,
            "the accepted request got an id: \(allowedHost.body["requestId"] ?? "none")"
        )

        // MARK: Summary

        print("\n=== Summary ===")
        print("  " + log.summary)
        exit(log.failed ? 1 : 0)
    }
}

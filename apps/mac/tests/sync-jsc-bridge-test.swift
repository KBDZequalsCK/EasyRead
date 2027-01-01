//
//  sync-jsc-bridge-test.swift
//  EasyRead macOS shared-kernel sync tests
//
//  Exercises the real shared kernel (packages/core) through the JavaScriptCore
//  runtime against a local fake WebDAV server:
//
//    1. download: two cloud books are downloaded, imported and reported
//    2. a second download pass imports nothing again
//    3. a shelf record whose local file is gone is repaired, not duplicated
//    4. upload: a local book is uploaded and a new snapshot is published
//    5. delete: the tombstone snapshot is written before the blob is removed
//    6. errors: a wrong password and a hanging server both fail instead of
//       hanging, and the runtime stays usable afterwards
//
//  The test never touches the Keychain or the user's library: it talks to the
//  bridge directly and passes the password in.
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

    func equal<T: Equatable>(_ actual: T, _ expected: T, _ message: String) {
        check(actual == expected, "\(message) (expected \(expected), got \(actual))")
    }

    func close(_ actual: Double, _ expected: Double, _ tolerance: Double, _ message: String) {
        check(abs(actual - expected) <= tolerance,
              "\(message) (expected \(expected) +/- \(tolerance), got \(actual))")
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

// MARK: - Arguments

struct Arguments {
    var resources = ""
    var workspace = ""
    var davRoot = ""
    var server = ""
    var user = "tester"
    var password = "s3cret"

    init() {
        var values: [String: String] = [:]
        let list = Array(CommandLine.arguments.dropFirst())
        var index = 0
        while index < list.count {
            let key = list[index]
            guard key.hasPrefix("--"), index + 1 < list.count else {
                index += 1
                continue
            }
            values[String(key.dropFirst(2))] = list[index + 1]
            index += 2
        }
        resources = values["resources"] ?? ""
        workspace = values["workspace"] ?? ""
        davRoot = values["dav-root"] ?? ""
        server = values["server"] ?? ""
        user = values["user"] ?? "tester"
        password = values["password"] ?? "s3cret"
    }
}

// MARK: - Cloud fixtures

/// The cloud folder the kernel uses for the "easyread" namespace.
struct Cloud {
    let root: URL

    var namespaceFolder: URL { root.appendingPathComponent("EasyRead", isDirectory: true) }
    var objectsFolder: URL { namespaceFolder.appendingPathComponent("objects/books", isDirectory: true) }
    var manifestURL: URL { namespaceFolder.appendingPathComponent("manifest.json") }

    func snapshotFolder(_ name: String) -> URL {
        namespaceFolder.appendingPathComponent("snapshots/\(name)", isDirectory: true)
    }

    /// The snapshot body the root manifest points at.
    func committedSnapshot() -> (name: String, files: [[String: Any]])? {
        guard let data = try? Data(contentsOf: manifestURL),
              let manifest = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let dataPath = manifest["dataPath"] as? String else { return nil }
        let bodyURL = namespaceFolder.appendingPathComponent(dataPath)
        guard let bodyData = try? Data(contentsOf: bodyURL),
              let body = try? JSONSerialization.jsonObject(with: bodyData) as? [String: Any],
              let files = body["files"] as? [[String: Any]] else { return nil }
        let name = (dataPath as NSString).deletingLastPathComponent
            .components(separatedBy: "/").last ?? ""
        return (name, files)
    }
}

// MARK: - Helpers

func write(_ text: String, to url: URL) throws {
    try FileManager.default.createDirectory(
        at: url.deletingLastPathComponent(),
        withIntermediateDirectories: true
    )
    try Data(text.utf8).write(to: url, options: .atomic)
}

func write(_ data: Data, to url: URL) throws {
    try FileManager.default.createDirectory(
        at: url.deletingLastPathComponent(),
        withIntermediateDirectories: true
    )
    try data.write(to: url, options: .atomic)
}

/// A stable content address for the fake object store. The kernel only uses
/// the name, so a cheap hash is enough.
func contentAddress(_ data: Data) -> String {
    var hash: UInt64 = 1469598103934665603
    for byte in data {
        hash ^= UInt64(byte)
        hash = hash &* 1099511628211
    }
    return String(format: "%016lx", hash)
}

/// A small plain-text book with three chapters.
func makeBookText(title: String) -> String {
    var text = ""
    for index in 1...3 {
        text += "第\(index)章 \(title)\n\n"
        text += String(repeating: "这是第\(index)章的正文内容，用来验证阅读进度的换算。\n", count: 8)
        text += "\n"
    }
    return text
}

/// Writes a snapshot with the given books into the fake cloud.
func seedSnapshot(
    cloud: Cloud,
    books: [(objectID: String, title: String, text: String, percent: String)]
) throws -> String {
    let now = Int64(Date().timeIntervalSince1970 * 1000)
    let name = "20240101-120000-000"
    var files: [[String: Any]] = []
    for book in books {
        let data = Data(book.text.utf8)
        let digest = contentAddress(data)
        let relative = "objects/books/\(digest).txt"
        try write(data, to: cloud.root.appendingPathComponent("EasyRead/\(relative)"))
        let extra: [String: Any] = [
            "schemaVersion": 1,
            "webdav": ["accountKey": "seed", "path": relative, "sha256": digest,
                       "syncedAt": now] as [String: Any]
        ]
        let extraData = try JSONSerialization.data(withJSONObject: extra)
        files.append([
            "author": "作者",
            "createDate": now,
            "displayName": book.title,
            "extraJSON": String(data: extraData, encoding: .utf8) ?? "",
            "fileSize": String(data.count),
            "fileType": "txt",
            "fromType": "",
            "isLock": 0,
            "isReadOver": 0,
            "isRemove": 0,
            "isTop": 0,
            "lastOpenDate": now,
            "objectID": book.objectID,
            "parentId": "",
            "picModel": 0,
            "pinYinName": book.title,
            "progress": book.percent,
            "readChapter": 0,
            "readPage": 0,
            "updatedAt": now
        ])
    }
    let snapshot: [String: Any] = [
        "app": "readerZen",
        "createdAt": now,
        "deviceId": "seed-device",
        "formatVersion": 1,
        "files": files
    ]
    let snapshotData = try JSONSerialization.data(withJSONObject: snapshot, options: [.prettyPrinted])
    try write(snapshotData, to: cloud.snapshotFolder(name).appendingPathComponent("readerzen.json"))
    try write(Data("{}".utf8), to: cloud.snapshotFolder(name).appendingPathComponent("manifest.json"))

    let manifest: [String: Any] = [
        "app": "readerZen",
        "books": [[String: Any]](),
        "createdAt": now,
        "createdAtText": "2024-01-01 12:00:00",
        "dataPath": "snapshots/\(name)/readerzen.json",
        "dataSize": 0,
        "dataSha256": "",
        "formatVersion": 3,
        "snapshotRoot": "snapshots/\(name)",
        "snapshots": [[String: Any]]()
    ]
    let manifestData = try JSONSerialization.data(withJSONObject: manifest, options: [.prettyPrinted])
    try write(manifestData, to: cloud.manifestURL)
    return name
}

// MARK: - The test

@main
struct SyncJSCBridgeTest {

    static func main() {
        let arguments = Arguments()
        guard !arguments.resources.isEmpty,
              !arguments.workspace.isEmpty,
              !arguments.davRoot.isEmpty,
              !arguments.server.isEmpty else {
            print("usage: sync-jsc-bridge-test --resources <dir> --workspace <dir> "
                + "--dav-root <dir> --server <url> [--user u] [--password p]")
            exit(2)
        }
        let log = TestLog()
        let workspace = URL(fileURLWithPath: arguments.workspace)
        let cloudBooksDir = workspace.appendingPathComponent("cloud-books", isDirectory: true)
        let localDir = workspace.appendingPathComponent("local", isDirectory: true)
        try? FileManager.default.createDirectory(at: cloudBooksDir, withIntermediateDirectories: true)
        try? FileManager.default.createDirectory(at: localDir, withIntermediateDirectories: true)
        let cloud = Cloud(root: URL(fileURLWithPath: arguments.davRoot))

        let runtime: SharedCoreRuntime
        do {
            runtime = try SharedCoreRuntime(scriptDirectory: URL(fileURLWithPath: arguments.resources))
        } catch {
            print("FAIL: the shared core could not be loaded: \(error)")
            exit(1)
        }
        let bridge = SharedCoreSyncBridge(runtime: runtime)

        func configuration(password: String, timeoutCapMs: Int = 0) -> SharedCoreSyncConfiguration {
            SharedCoreSyncConfiguration(
                server: arguments.server,
                username: arguments.user,
                password: password,
                namespace: "easyread",
                userAgent: "EasyRead-macOS-Test",
                cloudBooksDir: cloudBooksDir.path,
                deviceId: "test-device",
                httpTimeoutCapMs: timeoutCapMs
            )
        }

        let progressLock = NSLock()
        var progressEvents: [String] = []
        func collectProgress(_ stage: SharedCoreSyncStage) {
            progressLock.lock()
            progressEvents.append("\(stage)")
            progressLock.unlock()
        }

        // -------------------------------------------------------------------
        // 1. download
        // -------------------------------------------------------------------
        print("\n### 1. download")
        do {
            let titleA = "云端甲"
            let titleB = "云端乙"
            _ = try seedSnapshot(cloud: cloud, books: [
                ("obj-a", titleA, makeBookText(title: titleA), "25"),
                ("obj-b", titleB, makeBookText(title: titleB), "60")
            ])
            let response = try bridge.sync(
                configuration: configuration(password: arguments.password),
                shelf: [],
                mode: "download",
                denyDownloads: false,
                denyUploads: false,
                progress: collectProgress
            )
            log.equal(response.result.downloadedBooks, 2, "two books were downloaded")
            log.equal(response.imported.count, 2, "two books were imported")
            log.check(response.result.failures.isEmpty,
                      "the download reported no failures (\(response.result.failures))")
            log.equal(response.result.totalRemoteBooks, 2, "the snapshot lists two books")
            log.check(!response.result.remoteSnapshot.isEmpty, "the remote snapshot name is known")

            let downloaded = response.imported.sorted { $0.title < $1.title }
            for book in downloaded {
                let url = URL(fileURLWithPath: book.path)
                log.check(FileManager.default.fileExists(atPath: url.path),
                          "\(book.title) was written to the cloud cache")
                log.check(book.path.hasPrefix(cloudBooksDir.path),
                          "\(book.title) landed in the cloud cache directory")
                log.check(book.objectID == "obj-a" || book.objectID == "obj-b",
                          "\(book.title) carries the cloud object id")
            }
            if let bookA = downloaded.first(where: { $0.objectID == "obj-a" }) {
                log.close(bookA.progress, 0.25, 0.05, "the cloud position became the local position")
                log.close(bookA.shownPercent, 0.25, 0.01, "the shelf shows the phone's own percentage")
            } else {
                log.check(false, "the first cloud book was imported")
            }
            progressLock.lock()
            log.check(!progressEvents.isEmpty, "the kernel reported progress")
            progressLock.unlock()

            // --- 2. the second pass must not import the same books again ---
            print("\n### 2. a second download pass imports nothing again")
            let shelf = response.shelf
            let second = try bridge.sync(
                configuration: configuration(password: arguments.password),
                shelf: shelf,
                mode: "download",
                denyDownloads: false,
                denyUploads: false
            )
            log.equal(second.result.downloadedBooks, 0, "nothing was downloaded again")
            log.equal(second.imported.count, 0, "nothing was imported again")
            log.equal(second.result.matched, 2, "both books are matched")
            log.check(second.result.failures.isEmpty,
                      "the second pass reported no failures (\(second.result.failures))")

            // --- 3. a shelf record whose file is gone is repaired ---
            print("\n### 3. a missing local copy is downloaded again, not duplicated")
            if let broken = shelf.first(where: { $0.objectID == "obj-b" }) {
                try? FileManager.default.removeItem(atPath: broken.path)
                log.check(!FileManager.default.fileExists(atPath: broken.path),
                          "the local copy was removed for the test")
                let repair = try bridge.sync(
                    configuration: configuration(password: arguments.password),
                    shelf: shelf,
                    mode: "download",
                    denyDownloads: false,
                    denyUploads: false
                )
                log.check(FileManager.default.fileExists(atPath: broken.path),
                          "the missing local copy was downloaded again")
                log.equal(repair.imported.count, 0, "the repaired book was not imported twice")
                log.equal(repair.result.downloadedBooks, 0, "the repair is not counted as a new book")
            } else {
                log.check(false, "the shelf holds the second cloud book")
            }

            // --- 3b. a pass without book transfer only moves positions ---
            print("\n### 3b. a pass without book transfer only moves reading positions")
            var movedShelf = shelf
            if let index = movedShelf.firstIndex(where: { $0.objectID == "obj-a" }) {
                movedShelf[index].progress = 0.05
                movedShelf[index].textProgress = 0.05
                movedShelf[index].progressUpdatedAt = 0
                let noTransfer = try bridge.sync(
                    configuration: configuration(password: arguments.password),
                    shelf: movedShelf,
                    mode: "sync",
                    denyDownloads: true,
                    denyUploads: true
                )
                log.check(noTransfer.result.failures.isEmpty,
                          "the refused transfers are not reported as failures "
                              + "(\(noTransfer.result.failures))")
                log.equal(noTransfer.result.downloadedBooks, 0, "no book was downloaded")
                log.equal(noTransfer.result.uploadedBooks, 0, "no book was uploaded")
                log.equal(noTransfer.result.matched, 2, "both cloud books are still matched")
                log.equal(noTransfer.updates.count, 1, "the cloud position was applied")
                log.close(noTransfer.updates.first?.progress ?? 0, 0.25, 0.05,
                          "the applied position is the cloud's")
                log.check(noTransfer.imported.isEmpty, "nothing was imported")
            } else {
                log.check(false, "the shelf holds the first cloud book")
            }
        } catch {
            log.check(false, "the download pass threw: \(error)")
        }

        // -------------------------------------------------------------------
        // 4. upload
        // -------------------------------------------------------------------
        print("\n### 4. upload")
        do {
            let title = "本机新书"
            let text = makeBookText(title: title)
            let localPath = localDir.appendingPathComponent("\(title).txt")
            try write(text, to: localPath)
            let shelfBook = SharedCoreShelfBook(
                id: UUID().uuidString,
                title: title,
                author: "作者",
                format: "TXT",
                path: localPath.path,
                size: Int(text.utf8.count),
                source: "jianguoyun",
                addedAt: Date().timeIntervalSince1970 * 1000,
                progress: 0.4,
                textProgress: 0.4,
                progressUpdatedAt: Date().timeIntervalSince1970 * 1000,
                locatorText: "",
                locatorProgress: -1,
                pageCount: 0,
                objectID: "",
                shownPercent: -1
            )
            let objectsBefore = Set((try? FileManager.default.contentsOfDirectory(
                atPath: cloud.objectsFolder.path
            )) ?? [])
            let upload = try bridge.sync(
                configuration: configuration(password: arguments.password),
                shelf: [shelfBook],
                mode: "upload",
                denyDownloads: false,
                denyUploads: false
            )
            log.equal(upload.result.uploadedBooks, 1, "one book was uploaded")
            log.check(!upload.result.uploadedSnapshot.isEmpty, "a new snapshot was published")
            log.check(upload.result.failures.isEmpty,
                      "the upload reported no failures (\(upload.result.failures))")

            let objects = Set((try? FileManager.default.contentsOfDirectory(
                atPath: cloud.objectsFolder.path
            )) ?? [])
            let newObjects = objects.subtracting(objectsBefore)
            log.equal(newObjects.count, 1,
                      "exactly one book file was added to the cloud object folder")
            log.check(!upload.objectIDs.isEmpty, "the kernel reported the new object id")

            if let committed = cloud.committedSnapshot() {
                let objectIDs = upload.objectIDs
                let uploaded = committed.files.filter {
                    ($0["objectID"] as? String ?? "") == objectIDs.values.first
                }
                log.equal(uploaded.count, 1, "the snapshot lists the uploaded book")
                if let entry = uploaded.first {
                    log.equal(entry["isRemove"] as? Int, 0, "the uploaded entry is not a tombstone")
                    log.check(!(entry["objectID"] as? String ?? "").isEmpty,
                              "the uploaded entry carries an object id")
                    log.check(!(entry["fileSize"] as? String ?? "").isEmpty,
                              "the uploaded entry carries the file size")
                    log.check((entry["displayName"] as? String ?? "").hasPrefix(title),
                              "the uploaded entry is named after the book")
                }
            } else {
                log.check(false, "the root manifest points at a snapshot")
            }

            // --- 5. delete the uploaded book from the cloud ---
            print("\n### 5. delete writes a tombstone before the blob is removed")
            let objectID = upload.objectIDs.values.first ?? ""
            let deleted = try bridge.deleteCloudBook(
                configuration: configuration(password: arguments.password),
                shelf: upload.shelf,
                bookID: upload.shelf.first { $0.objectID == objectID }?.id ?? ""
            )
            log.check(deleted != nil, "a deletion snapshot was published")
            if let afterDelete = cloud.committedSnapshot() {
                let tombstoned = afterDelete.files.filter {
                    ($0["objectID"] as? String) == objectID && ($0["isRemove"] as? Int) == 1
                }
                log.equal(tombstoned.count, 1, "the snapshot carries the tombstone")
            } else {
                log.check(false, "the root manifest still points at a snapshot")
            }
            let remaining = Set((try? FileManager.default.contentsOfDirectory(
                atPath: cloud.objectsFolder.path
            )) ?? [])
            log.check(newObjects.isEmpty || remaining.isDisjoint(with: newObjects),
                      "the deleted book's file is gone from the cloud (\(remaining))")
        } catch {
            log.check(false, "the upload pass threw: \(error)")
        }

        // -------------------------------------------------------------------
        // 5b. a normal sync cleans orphaned blobs and reports how many
        // -------------------------------------------------------------------
        print("\n### 5b. sync cleans isRemove leftover blobs and reports the count")
        do {
            let liveText = makeBookText(title: "孤儿测试存活书")
            let deadText = makeBookText(title: "孤儿测试已删书")
            let seedName = try seedSnapshot(cloud: cloud, books: [
                (objectID: "live-orphan-keep", title: "存活书", text: liveText, percent: "0%"),
                (objectID: "dead-orphan-drop", title: "已删书", text: deadText, percent: "0%")
            ])
            let bodyURL = cloud.snapshotFolder(seedName).appendingPathComponent("readerzen.json")
            if var body = try JSONSerialization.jsonObject(with: Data(contentsOf: bodyURL)) as? [String: Any],
               var files = body["files"] as? [[String: Any]] {
                for index in files.indices where (files[index]["objectID"] as? String) == "dead-orphan-drop" {
                    files[index]["isRemove"] = 1
                }
                body["files"] = files
                let updated = try JSONSerialization.data(withJSONObject: body, options: [.prettyPrinted])
                try write(updated, to: bodyURL)
            }
            let liveDigest = contentAddress(Data(liveText.utf8)) + ".txt"
            let deadDigest = contentAddress(Data(deadText.utf8)) + ".txt"
            let fm = FileManager.default
            log.check(fm.fileExists(atPath: cloud.objectsFolder.appendingPathComponent(deadDigest).path),
                      "the leftover blob exists on the server before sync")

            let cleanupSync = try bridge.sync(
                configuration: configuration(password: arguments.password),
                shelf: [],
                mode: "sync",
                denyDownloads: false,
                denyUploads: false
            )
            log.equal(cleanupSync.result.orphanBlobsRemoved, 1,
                      "sync reports exactly one leftover blob removed")
            log.check(!fm.fileExists(atPath: cloud.objectsFolder.appendingPathComponent(deadDigest).path),
                      "the isRemove leftover blob was deleted from objects/books")
            log.check(fm.fileExists(atPath: cloud.objectsFolder.appendingPathComponent(liveDigest).path),
                      "the live book's blob was not touched")
        } catch {
            log.check(false, "the orphan cleanup pass threw: \(error)")
        }

        // -------------------------------------------------------------------
        // 6. the plan
        // -------------------------------------------------------------------
        print("\n### 6. the plan reports what a sync would move")
        do {
            let planTitle = "计划书"
            let planText = makeBookText(title: planTitle)
            let planPath = localDir.appendingPathComponent("\(planTitle).txt")
            try write(planText, to: planPath)
            let planBook = SharedCoreShelfBook(
                id: UUID().uuidString,
                title: planTitle,
                author: "",
                format: "TXT",
                path: planPath.path,
                size: Int(planText.utf8.count),
                source: "jianguoyun",
                addedAt: Date().timeIntervalSince1970 * 1000,
                progress: 0,
                textProgress: 0,
                progressUpdatedAt: 0,
                locatorText: "",
                locatorProgress: -1,
                pageCount: 0,
                objectID: "",
                shownPercent: -1
            )
            let plan = try bridge.plan(
                configuration: configuration(password: arguments.password),
                shelf: [planBook]
            )
            log.equal(plan.uploadCount, 1, "the plan sees one book to upload")
            log.close(plan.uploadBytes, Double(planText.utf8.count), 1, "the plan knows the size")
            log.equal(plan.uploadTitles.count, 1, "the plan names the book to upload")
            log.check(plan.downloadCount >= 1, "the plan sees the cloud books")
        } catch {
            log.check(false, "the plan threw: \(error)")
        }

        // -------------------------------------------------------------------
        // 7. errors
        // -------------------------------------------------------------------
        print("\n### 7. errors fail instead of hanging")
        do {
            var threw = false
            do {
                _ = try bridge.sync(
                    configuration: configuration(password: "wrong-password"),
                    shelf: [],
                    mode: "download",
                    denyDownloads: false,
                    denyUploads: false
                )
            } catch {
                threw = true
                print("  (the wrong password was rejected: \(error))")
            }
            log.check(threw, "a wrong password makes the sync fail")
        }

        do {
            // The server hangs on every request; the bridge must time out
            // instead of waiting forever.
            let flag = URL(fileURLWithPath: arguments.davRoot)
                .deletingLastPathComponent()
                .appendingPathComponent("slow.flag")
            try write("slow", to: flag)
            defer { try? FileManager.default.removeItem(at: flag) }
            var threw = false
            let started = Date()
            do {
                _ = try bridge.sync(
                    configuration: configuration(password: arguments.password, timeoutCapMs: 1200),
                    shelf: [],
                    mode: "download",
                    denyDownloads: false,
                    denyUploads: false
                )
            } catch {
                threw = true
                print("  (the hanging server was reported: \(error))")
            }
            let elapsed = Date().timeIntervalSince(started)
            log.check(threw, "a hanging server makes the sync fail")
            log.check(elapsed < 60, "the failing sync gave up after \(Int(elapsed))s")
        } catch {
            log.check(false, "the timeout case threw the wrong error: \(error)")
        }

        do {
            let recovered = try bridge.sync(
                configuration: configuration(password: arguments.password),
                shelf: [],
                mode: "download",
                denyDownloads: false,
                denyUploads: false
            )
            log.check(recovered.ok, "the runtime still works after the failures")
            log.check(recovered.result.failures.isEmpty,
                      "the recovered pass reported no failures (\(recovered.result.failures))")
        } catch {
            log.check(false, "the runtime did not recover after the failures: \(error)")
        }

        // -------------------------------------------------------------------
        // 8. the model cache is empty again, and a cancel belongs to its round
        // -------------------------------------------------------------------
        print("\n### 8. the model cache and the cancel rounds")
        do {
            func cacheState() throws -> (textModels: Int, pageCounts: Int) {
                let raw = try runtime.callJS("__macSync.cacheState", arguments: [], timeout: 30)
                guard let text = raw as? String,
                      let data = text.data(using: String.Encoding.utf8),
                      let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                    return (-1, -1)
                }
                return ((object["textModels"] as? NSNumber)?.intValue ?? -1,
                        (object["pageCounts"] as? NSNumber)?.intValue ?? -1)
            }

            let before = try cacheState()
            log.check(before.textModels == 0, "the model cache starts empty")
            log.check(before.pageCounts == 0, "the page count cache starts empty")

            // A pass that reads the books fills the cache and must empty it
            // again when it is over.
            let response = try bridge.sync(
                configuration: configuration(password: arguments.password),
                shelf: [],
                mode: "download",
                denyDownloads: false,
                denyUploads: false,
                progress: collectProgress
            )
            log.check(response.ok, "the pass for the cache check ran")
            let peak = bridge.observedTextModelPeak
            log.check(peak > 0, "the pass used the text model cache (\(peak) entries)")
            let after = try cacheState()
            log.check(after.textModels == 0, "the model cache is empty again")
            log.check(after.pageCounts == 0, "the page count cache is empty again")
        } catch {
            log.check(false, "the cache check threw: \(error)")
        }

        do {
            // The next request of the pass waits, so the cancel lands while
            // the pass is running.
            let flag = URL(fileURLWithPath: arguments.davRoot)
                .deletingLastPathComponent()
                .appendingPathComponent("delay.flag")
            try write("2", to: flag)

            let finished = DispatchSemaphore(value: 0)
            var failure: Error?
            let cancelConfiguration = configuration(password: arguments.password)
            let cancelBridge = bridge
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    _ = try cancelBridge.sync(
                        configuration: cancelConfiguration,
                        shelf: [],
                        mode: "sync",
                        denyDownloads: false,
                        denyUploads: false
                    )
                } catch {
                    failure = error
                }
                finished.signal()
            }
            Thread.sleep(forTimeInterval: 0.8)
            bridge.cancel()
            log.check(finished.wait(timeout: .now() + 60) == .success,
                      "the cancelled pass ended")
            log.check(failure != nil, "the cancelled pass failed")
            if let failure {
                log.check("\(failure)".contains("取消"),
                          "the cancelled pass says it was cancelled: \(failure)")
            }
            // The cache is cleared even when the pass failed.
            let raw = try? runtime.callJS("__macSync.cacheState", arguments: [], timeout: 30)
            if let text = raw as? String,
               let data = text.data(using: String.Encoding.utf8),
               let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                log.check((object["textModels"] as? NSNumber)?.intValue == 0,
                          "the model cache is empty after the cancelled pass")
            } else {
                log.check(false, "the cache state could not be read after the cancel")
            }

            // The auxiliary calls run in their own round: a cancel that was
            // issued for the sync must not reach them.
            do {
                let plan = try bridge.plan(
                    configuration: configuration(password: arguments.password),
                    shelf: []
                )
                log.check(plan.downloadCount >= 0, "the plan still works after a cancel")
            } catch {
                log.check(false, "the plan failed after a cancel: \(error)")
            }
            do {
                let count = try bridge.testConnection(
                    configuration: configuration(password: arguments.password)
                )
                log.check(count >= 0, "the connection test still works after a cancel")
            } catch {
                log.check(false, "the connection test failed after a cancel: \(error)")
            }
            do {
                let removed = try bridge.cleanupOrphanBlobs(
                    configuration: configuration(password: arguments.password)
                )
                log.check(removed >= 0, "the cleanup still works after a cancel")
            } catch {
                log.check(false, "the cleanup failed after a cancel: \(error)")
            }
        } catch {
            log.check(false, "the cancel case threw the wrong error: \(error)")
        }

        print("\n\(log.summary)")
        exit(log.failed ? 1 : 0)
    }
}

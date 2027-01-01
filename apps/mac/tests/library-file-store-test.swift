import Foundation

@main
struct LibraryFileStoreTest {
    static func main() {
        var checks = 0
        var failures = 0

        func check(_ name: String, _ ok: Bool, _ detail: String = "") {
            checks += 1
            if ok { return }
            failures += 1
            print("FAIL: \(name)\(detail.isEmpty ? "" : "  -> \(detail)")")
        }

        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("EasyReadLibFileTest-\(UUID().uuidString)", isDirectory: true)
        try? fm.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }

        func makeBook(_ suffix: String, zenObjectID: String? = nil) -> LibraryBook {
            LibraryBook(
                id: UUID(),
                path: root.appendingPathComponent("book-\(suffix).epub").path,
                title: "书 \(suffix)",
                format: "EPUB",
                author: "作者",
                progress: 0.3,
                textProgress: 0.35,
                addedAt: Date(timeIntervalSince1970: 1_700_000_000),
                source: .jianguoyun,
                zenObjectID: zenObjectID
            )
        }

        // 1. Top-level array format + backup rotation.
        let fileURL = root.appendingPathComponent("library.json")
        let bakURL = URL(fileURLWithPath: fileURL.path + ".bak")
        let store = LibraryFileStore(fileURL: fileURL)
        let first = [makeBook("1"), makeBook("2")]
        do { try store.save(first, isUserChange: true) } catch { check("first save succeeds", false, "\(error)") }
        let rawMain = (try? Data(contentsOf: fileURL)).flatMap { try? JSONSerialization.jsonObject(with: $0) }
        check("library.json stays a top-level JSON array", rawMain is [Any], "\(type(of: rawMain))")
        check("first save has no .bak yet when main did not exist", !fm.fileExists(atPath: bakURL.path))

        let second = [makeBook("3", zenObjectID: "zen-obj-3")]
        try? store.save(second, isUserChange: true)
        if let bakData = try? Data(contentsOf: bakURL),
           let bakBooks = try? JSONDecoder().decode([LibraryBook].self, from: bakData) {
            check(".bak contains previous library books after overwrite", bakBooks.map(\.title) == first.map(\.title))
        } else {
            check(".bak contains previous library books after overwrite", false)
        }

        // 2. zenObjectID Codable round-trip & backward compatibility with legacy JSON.
        let decodedSecond = (try? JSONDecoder().decode([LibraryBook].self, from: Data(contentsOf: fileURL))) ?? []
        check("zenObjectID persists through JSONEncoder/JSONDecoder", decodedSecond.first?.zenObjectID == "zen-obj-3")
        let legacyJSON = """
        [{"id":"\(UUID().uuidString)","path":"/tmp/old.epub","title":"旧书","format":"EPUB","progress":0.2,"addedAt":700000000}]
        """.data(using: .utf8)!
        let legacyDecoded = try? JSONDecoder().decode([LibraryBook].self, from: legacyJSON)
        check("legacy library.json without zenObjectID decodes with nil zenObjectID",
              legacyDecoded?.count == 1 && legacyDecoded?.first?.zenObjectID == nil &&
              legacyDecoded?.first?.source == .local)

        // 3. Main corrupt, backup healthy: recover from backup, preserve corrupt bytes, suppress auto-save.
        let corruptBytes = Data("{ this is not valid json !!! \u{0000}\u{0001}".utf8)
        try? corruptBytes.write(to: fileURL)
        let recoveryStore = LibraryFileStore(fileURL: fileURL)
        let outcome = recoveryStore.load()
        check("corrupt main recovers books from .bak",
              outcome.recoveredFromBackup && !outcome.loadedFromMain &&
              outcome.books.map(\.title) == first.map(\.title) && outcome.books.count == 2 && outcome.warningMessage != nil)
        if let corruptURL = outcome.corruptCopyURL {
            let preserved = try? Data(contentsOf: corruptURL)
            check(".corrupt-<timestamp> copy preserves exact original corrupt bytes",
                  fm.fileExists(atPath: corruptURL.path) && preserved == corruptBytes)
        } else {
            check("corrupt copy URL returned", false)
        }
        let originalMainStillThere = (try? Data(contentsOf: fileURL)) == corruptBytes
        check("corrupt main file itself left intact on disk (never silently deleted)", originalMainStillThere)

        // Non-user-change auto-save must NOT overwrite corrupt main while suppressed.
        try? recoveryStore.save([makeBook("background")], isUserChange: false)
        check("background save suppressed after failed main load (does not overwrite original)",
              recoveryStore.suppressAutoSaveUntilUserChange &&
              (try? Data(contentsOf: fileURL)) == corruptBytes)

        // Real user change clears suppression and persists.
        let userBooks = [makeBook("user-edit", zenObjectID: "u1")]
        try? recoveryStore.save(userBooks, isUserChange: true)
        let afterUserLoad = LibraryFileStore(fileURL: fileURL).load()
        check("explicit user change clears suppression and writes atomically",
              !recoveryStore.suppressAutoSaveUntilUserChange &&
              afterUserLoad.loadedFromMain && afterUserLoad.books.map(\.title) == userBooks.map(\.title))

        // 4. Both main and .bak corrupt: no silent data loss, clear warning, auto-save blocked.
        try? corruptBytes.write(to: fileURL)
        try? Data("also broken".utf8).write(to: bakURL)
        let brokenStore = LibraryFileStore(fileURL: fileURL)
        let brokenOutcome = brokenStore.load()
        check("both main and backup corrupt returns empty shelf with warning",
              brokenOutcome.books.isEmpty && !brokenOutcome.recoveredFromBackup &&
              brokenOutcome.warningMessage != nil && brokenOutcome.corruptCopyURL != nil)
        try? brokenStore.save([], isUserChange: false)
        check("both corrupt + non-user-change save still preserves original corrupt file",
              (try? Data(contentsOf: fileURL)) == corruptBytes)

        // 5. LibraryStore integration (calls backup-aware LibraryFileStore and persists).
        let libStoreURL = root.appendingPathComponent("shelf", isDirectory: true).appendingPathComponent("library.json")
        let shelfStore = LibraryStore(fileURL: libStoreURL)
        let b1 = makeBook("s1", zenObjectID: "zz1")
        let b2 = makeBook("s2")
        shelfStore.add(b1)
        shelfStore.add(b2)
        let reloadedShelf = LibraryStore(fileURL: libStoreURL)
        check("LibraryStore persists added books and zenObjectID",
              reloadedShelf.books.count == 2 && reloadedShelf.books.contains { $0.zenObjectID == "zz1" })

        // Corrupt LibraryStore main -> store exposes loadErrorMessage and recovers .bak.
        try? Data("corrupt main for LibraryStore".utf8).write(to: libStoreURL)
        let warningShelf = LibraryStore(fileURL: libStoreURL)
        check("LibraryStore surfaces loadErrorMessage on corruption and recovers backup",
              warningShelf.loadErrorMessage != nil && !warningShelf.books.isEmpty)

        // 6. Orphan cache cleanup: never touch referenced files or subdirectories.
        let cacheDir = root.appendingPathComponent("cache", isDirectory: true)
        try? fm.createDirectory(at: cacheDir.appendingPathComponent("subfolder", isDirectory: true), withIntermediateDirectories: true)
        let keepURL = cacheDir.appendingPathComponent("keep.epub")
        let orphanURL = cacheDir.appendingPathComponent("orphan.epub")
        let keepData = Data(repeating: 0xAB, count: 4321)
        try? keepData.write(to: keepURL)
        try? Data("orphan".utf8).write(to: orphanURL)

        // Pure selection function test with non-standardized referenced path.
        let weirdRef = cacheDir.appendingPathComponent("./keep.epub").path
        let pureOrphans = ZenBookCache.orphanFilePaths(
            files: [
                .init(path: keepURL.path, size: 4321, modifiedAt: Date()),
                .init(path: orphanURL.path, size: 6, modifiedAt: Date())
            ],
            referencedPaths: Set([weirdRef])
        )
        check("pure orphanFilePaths only selects unreferenced files", pureOrphans == [orphanURL.path])

        let cleanupResult = ZenBookCache.cleanupOrphanedFiles(
            referencedPaths: [keepURL.path, URL(fileURLWithPath: keepURL.path).standardizedFileURL.path],
            in: cacheDir
        )
        check("cleanupOrphanedFiles deletes orphan file only",
              cleanupResult.removedCount == 1 && !fm.fileExists(atPath: orphanURL.path))
        check("cleanupOrphanedFiles keeps referenced mirror file for offline reading",
              (try? Data(contentsOf: keepURL)) == keepData)
        check("cleanupOrphanedFiles never deletes subdirectories",
              fm.fileExists(atPath: cacheDir.appendingPathComponent("subfolder").path))
        check("remainingBytes reports still-referenced cache size", cleanupResult.remainingBytes == Int64(keepData.count))


        // 7. Regression: a store backed by its own `library.json` cleans the
        // cache folder next to that file and never another folder (this used
        // to clean the real ZenReaderBooks folder and wipe the user's books).
        let isolatedDir = root.appendingPathComponent("isolated", isDirectory: true)
        let ownCache = isolatedDir.appendingPathComponent("ZenReaderBooks", isDirectory: true)
        try? fm.createDirectory(at: ownCache, withIntermediateDirectories: true)
        let ownOrphan = ownCache.appendingPathComponent("own-orphan.epub")
        try? Data("own".utf8).write(to: ownOrphan)
        let foreignCache = root.appendingPathComponent("foreign-cache", isDirectory: true)
        try? fm.createDirectory(at: foreignCache, withIntermediateDirectories: true)
        let foreignBook = foreignCache.appendingPathComponent("user-book.mobi")
        try? Data("user book".utf8).write(to: foreignBook)

        let isolatedStore = LibraryStore(fileURL: isolatedDir.appendingPathComponent("library.json"))
        let keepInOwn = LibraryBook(
            id: UUID(), path: ownCache.appendingPathComponent("kept.epub").path,
            title: "保留", format: "EPUB", author: "", progress: 0,
            textProgress: 0, addedAt: Date(), source: .jianguoyun, zenObjectID: nil
        )
        let dropInOwn = LibraryBook(
            id: UUID(), path: ownCache.appendingPathComponent("dropped.epub").path,
            title: "移除", format: "EPUB", author: "", progress: 0,
            textProgress: 0, addedAt: Date(), source: .jianguoyun, zenObjectID: nil
        )
        isolatedStore.add(keepInOwn)
        isolatedStore.add(dropInOwn)
        isolatedStore.remove(dropInOwn)
        // The orphan created above is also removed once cleanup runs.
        isolatedStore.remove(keepInOwn)
        check("cleanup runs in the cache folder belonging to this store",
              !fm.fileExists(atPath: ownOrphan.path))
        check("a store with a custom library.json never cleans foreign cache folders",
              fm.fileExists(atPath: foreignBook.path))

        // 8. Regression: importing before removing keeps the freshly downloaded
        // files. The old order (remove -> import) ran orphan cleanup over a
        // shelf that did not contain the new records yet and deleted them.
        let orderCache = root.appendingPathComponent("order-cache", isDirectory: true)
        try? fm.createDirectory(at: orderCache, withIntermediateDirectories: true)
        let oldPath = orderCache.appendingPathComponent("old.epub")
        let newPath = orderCache.appendingPathComponent("new.epub")
        try? Data("old".utf8).write(to: oldPath)
        try? Data("new".utf8).write(to: newPath)
        func cacheBook(_ name: String, path: String) -> LibraryBook {
            LibraryBook(
                id: UUID(), path: path, title: name, format: "EPUB", author: "",
                progress: 0, textProgress: 0, addedAt: Date(), source: .jianguoyun, zenObjectID: nil
            )
        }
        let oldBook = cacheBook("old", path: oldPath.path)
        let newBook = cacheBook("new", path: newPath.path)
        let orderStore = LibraryStore(fileURL: root.appendingPathComponent("order/library.json"), cacheDirectory: orderCache)
        orderStore.add(oldBook)
        // Same sequence as the sync completion handler in main.swift.
        orderStore.add(newBook)
        orderStore.remove(oldBook)
        check("a file imported before removals survives orphan cleanup",
              fm.fileExists(atPath: newPath.path))
        check("removing a book still drops its unreferenced cache file",
              !fm.fileExists(atPath: oldPath.path))
        check("the shelf keeps the imported book and drops the removed one",
              orderStore.books.count == 1 && orderStore.books[0].id == newBook.id)

        // 9. A batch writes library.json once, with the same content.
        let batchURL = root.appendingPathComponent("batch", isDirectory: true)
            .appendingPathComponent("library.json")
        let batchStore = LibraryStore(fileURL: batchURL)
        var batchBooks: [LibraryBook] = []
        for index in 0..<5 {
            batchBooks.append(makeBook("b\(index)"))
        }
        batchStore.beginBatch()
        for book in batchBooks {
            batchStore.add(book)
        }
        // Inside the batch the file was not written yet.
        check("a batch does not write library.json before it ends",
              !fm.fileExists(atPath: batchURL.path))
        batchStore.endBatch()
        check("the batch wrote library.json", fm.fileExists(atPath: batchURL.path))
        let batchReloaded = LibraryStore(fileURL: batchURL)
        check("the batch wrote every book",
              batchReloaded.books.count == batchBooks.count)
        check("the batch wrote the books in the same order",
              batchReloaded.books.map(\.title) == batchBooks.reversed().map(\.title))

        // The batch must write exactly what the same changes write one by
        // one.
        let oneByOneURL = root.appendingPathComponent("onebyone", isDirectory: true)
            .appendingPathComponent("library.json")
        let oneByOneStore = LibraryStore(fileURL: oneByOneURL)
        for book in batchBooks {
            oneByOneStore.add(book)
        }
        check("the batch writes the same library.json as the changes one by one",
              (try? Data(contentsOf: batchURL)) == (try? Data(contentsOf: oneByOneURL)))

        // A batch that ends without a change writes nothing new.
        let batchStamp = (try? fm.attributesOfItem(atPath: batchURL.path)[.modificationDate]) as? Date
        batchStore.beginBatch()
        batchStore.endBatch()
        let batchStampAfter = (try? fm.attributesOfItem(atPath: batchURL.path)[.modificationDate]) as? Date
        check("an empty batch does not touch library.json", batchStamp == batchStampAfter)

        // Without a batch every change is written at once, as before.
        let plainURL = root.appendingPathComponent("plain", isDirectory: true)
            .appendingPathComponent("library.json")
        let plainStore = LibraryStore(fileURL: plainURL)
        plainStore.add(makeBook("p0"))
        check("a change outside a batch is written at once", fm.fileExists(atPath: plainURL.path))

        print("library file store & cache orphan tests: \(checks) checks, \(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}

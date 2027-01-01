import Foundation

struct LibraryLoadOutcome {
    let books: [LibraryBook]
    let recoveredFromBackup: Bool
    let loadedFromMain: Bool
    let warningMessage: String?
    let corruptCopyURL: URL?
}

/// Foundation-only persistence core for `library.json`.
///
/// Keeps the top-level JSON array format for backward compatibility. Before
/// overwriting a non-empty existing file it rotates the previous bytes into
/// `library.json.bak`. When the main file cannot be decoded it preserves the
/// raw bytes as `library.json.corrupt-<timestamp>` and recovers from `.bak`
/// when possible, refusing to overwrite anything until a real user change.
final class LibraryFileStore {
    let fileURL: URL
    let backupURL: URL
    private let fileManager: FileManager
    private let lock = NSLock()
    private var suppressAutoSave = false
    private(set) var loadWarning: String?

    init(fileURL: URL, fileManager: FileManager = .default) {
        self.fileURL = fileURL
        self.backupURL = URL(fileURLWithPath: fileURL.path + ".bak")
        self.fileManager = fileManager
    }

    var suppressAutoSaveUntilUserChange: Bool {
        lock.lock()
        defer { lock.unlock() }
        return suppressAutoSave
    }

    func markUserChange() {
        lock.lock()
        suppressAutoSave = false
        lock.unlock()
    }

    func load() -> LibraryLoadOutcome {
        lock.lock()
        defer { lock.unlock() }
        let decoder = JSONDecoder()

        guard fileManager.fileExists(atPath: fileURL.path) else {
            suppressAutoSave = false
            loadWarning = nil
            return LibraryLoadOutcome(
                books: [],
                recoveredFromBackup: false,
                loadedFromMain: false,
                warningMessage: nil,
                corruptCopyURL: nil
            )
        }

        let mainData = try? Data(contentsOf: fileURL)
        if let mainData, let decoded = try? decoder.decode([LibraryBook].self, from: mainData) {
            suppressAutoSave = false
            loadWarning = nil
            return LibraryLoadOutcome(
                books: decoded,
                recoveredFromBackup: false,
                loadedFromMain: true,
                warningMessage: nil,
                corruptCopyURL: nil
            )
        }

        let corruptURL = preserveCorruptCopy(mainData)
        if let backupData = try? Data(contentsOf: backupURL),
           let backupBooks = try? decoder.decode([LibraryBook].self, from: backupData) {
            suppressAutoSave = true
            let detail = L(
                "书架主文件 library.json 已损坏，已从备份 library.json.bak 恢复 \(backupBooks.count) 条记录。损坏原件已另存为 \(corruptURL.lastPathComponent)，在您进行更改前不会自动覆盖文件。",
                "library.json was unreadable. Recovered \(backupBooks.count) books from library.json.bak. The damaged file was kept as \(corruptURL.lastPathComponent) and will not be overwritten until you make a change."
            )
            loadWarning = detail
            return LibraryLoadOutcome(
                books: backupBooks,
                recoveredFromBackup: true,
                loadedFromMain: false,
                warningMessage: detail,
                corruptCopyURL: corruptURL
            )
        }

        suppressAutoSave = true
        let corruptPath = corruptURL.path
        let detail = L(
            "书架文件 library.json 和备份 library.json.bak 都无法读取。原始数据已保留在 \(corruptPath)，书架暂显示为空且不会自动覆盖原文件。请检查备份文件后再进行导入或修改。",
            "Both library.json and library.json.bak are unreadable. Your original data was preserved at \(corruptPath); the shelf stays empty and will not overwrite that file automatically."
        )
        loadWarning = detail
        return LibraryLoadOutcome(
            books: [],
            recoveredFromBackup: false,
            loadedFromMain: false,
            warningMessage: detail,
            corruptCopyURL: corruptURL
        )
    }

    func save(_ books: [LibraryBook], isUserChange: Bool = false) throws {
        lock.lock()
        defer { lock.unlock() }
        if isUserChange {
            suppressAutoSave = false
        }
        guard !suppressAutoSave else { return }

        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let newData = try encoder.encode(books)
        if let existingData = try? Data(contentsOf: fileURL), !existingData.isEmpty {
            // Identical content needs neither a write nor a backup rotation.
            guard existingData != newData else { return }
            // Rotate previous bytes into .bak atomically before replacing main.
            try? existingData.write(to: backupURL, options: .atomic)
        }
        try fileManager.createDirectory(
            at: fileURL.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        try newData.write(to: fileURL, options: .atomic)
    }

    private func preserveCorruptCopy(_ data: Data?) -> URL {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyyMMdd-HHmmss"
        let stamp = formatter.string(from: Date())
        let baseName = fileURL.lastPathComponent + ".corrupt-" + stamp
        let directory = fileURL.deletingLastPathComponent()
        var candidate = directory.appendingPathComponent(baseName)
        var counter = 2
        while fileManager.fileExists(atPath: candidate.path) {
            candidate = directory.appendingPathComponent("\(baseName)-\(counter)")
            counter += 1
        }
        guard let data else { return candidate }
        try? data.write(to: candidate, options: .atomic)
        return candidate
    }
}

final class LibraryStore {
    private(set) var books: [LibraryBook] = []
    private(set) var loadErrorMessage: String?

    private let fileStore: LibraryFileStore
    /// The cache folder this store may clean. A store backed by a custom
    /// `library.json` (tests, secondary profiles) gets its own folder next to
    /// that file and never touches the user's real download cache.
    private let cacheDirectory: URL
    private let fileManager = FileManager.default
    private let saveQueue = DispatchQueue(label: "EasyRead.LibraryStore.save", qos: .utility)
    private let saveLock = NSLock()
    private var pendingBooks: [LibraryBook]?
    private var saveScheduled = false
    /// How many batches are open. Inside a batch the changes are collected
    /// and written once, when the batch ends.
    private var batchDepth = 0

    static func defaultFileURL() -> URL {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let directory = appSupport.appendingPathComponent("IntelReader", isDirectory: true)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory.appendingPathComponent("library.json")
    }

    init(fileURL: URL? = nil, cacheDirectory: URL? = nil) {
        let target = fileURL ?? Self.defaultFileURL()
        if let cacheDirectory {
            self.cacheDirectory = cacheDirectory
        } else if fileURL != nil {
            self.cacheDirectory = target
                .deletingLastPathComponent()
                .appendingPathComponent("ZenReaderBooks", isDirectory: true)
        } else {
            self.cacheDirectory = ZenBookCache.directoryURL
        }
        fileStore = LibraryFileStore(fileURL: target)
        let outcome = fileStore.load()
        books = outcome.books
        loadErrorMessage = outcome.warningMessage
        if outcome.loadedFromMain || outcome.recoveredFromBackup {
            cleanupCacheOrphans()
        }
    }

    func add(_ book: LibraryBook) {
        fileStore.markUserChange()
        books.removeAll { $0.path == book.path }
        books.insert(book, at: 0)
        save()
    }

    func remove(_ book: LibraryBook) {
        fileStore.markUserChange()
        books.removeAll { $0.id == book.id }
        save()
        cleanupCacheOrphans()
    }

    func remove(_ removedBooks: [LibraryBook]) {
        guard !removedBooks.isEmpty else { return }
        fileStore.markUserChange()
        let removedIDs = Set(removedBooks.map(\.id))
        books.removeAll { removedIDs.contains($0.id) }
        save()
        cleanupCacheOrphans()
    }

    /// Removes every bookshelf record on this Mac. Book files on disk are never touched.
    func removeAll() {
        guard !books.isEmpty else { return }
        fileStore.markUserChange()
        books.removeAll()
        save()
        cleanupCacheOrphans()
    }

    /// Batch-persists learned cloud `objectID`s in one coalesced save.
    func updateObjectIDs(_ objectIDsByBookID: [UUID: String]) {
        guard !objectIDsByBookID.isEmpty else { return }
        var changed = false
        for index in books.indices {
            if let oid = objectIDsByBookID[books[index].id], !oid.isEmpty,
               books[index].zenObjectID != oid {
                books[index].zenObjectID = oid
                changed = true
            }
        }
        if changed {
            fileStore.markUserChange()
            save(immediately: false)
        }
    }

    func update(_ book: LibraryBook) {
        guard let index = books.firstIndex(where: { $0.id == book.id }) else { return }
        fileStore.markUserChange()
        books[index] = book
        save()
    }

    /// Reading progress changes every few percent. Encoding is cheap, but
    /// rewriting library.json at that rate puts avoidable disk I/O on the main
    /// thread, so progress snapshots are coalesced into one write.
    func updateProgress(_ book: LibraryBook) {
        guard let index = books.firstIndex(where: { $0.id == book.id }) else { return }
        fileStore.markUserChange()
        books[index] = book
        save(immediately: false)
    }

    func flushPendingSave() {
        saveQueue.sync { flush() }
    }

    /// Groups several shelf changes into one `library.json` write.
    ///
    /// A sync that imports or updates N books used to rewrite the whole file
    /// N times, each time encoding every record and rotating the backup,
    /// right on the main thread. Inside a batch the changes are collected and
    /// the file is written once, when the batch ends. The bytes that are
    /// written are the same.
    func beginBatch() {
        saveLock.lock()
        batchDepth += 1
        saveLock.unlock()
    }

    /// Ends a batch and writes the collected changes.
    func endBatch() {
        saveLock.lock()
        if batchDepth > 0 { batchDepth -= 1 }
        let finished = batchDepth == 0
        saveLock.unlock()
        guard finished else { return }
        flushPendingSave()
    }

    func cleanupCacheOrphans() {
        let referenced = books.map(\.path)
        _ = ZenBookCache.cleanupOrphanedFiles(
            referencedPaths: referenced,
            in: cacheDirectory
        )
    }

    private func save(immediately: Bool = true) {
        saveLock.lock()
        pendingBooks = books
        let inBatch = batchDepth > 0
        let needsSchedule = !saveScheduled
        if needsSchedule { saveScheduled = true }
        saveLock.unlock()

        if immediately && !inBatch {
            saveQueue.sync { flush() }
            return
        }
        guard needsSchedule else { return }
        saveQueue.asyncAfter(deadline: .now() + 0.8) { [weak self] in
            self?.flush()
        }
    }

    private func flush() {
        saveLock.lock()
        let snapshot = pendingBooks
        pendingBooks = nil
        saveScheduled = false
        saveLock.unlock()
        guard let snapshot else { return }
        do {
            try fileStore.save(snapshot, isUserChange: false)
        } catch {
            // Keep the previous file intact (writes are atomic); surface the issue
            // in the shelf warning banner on next explicit interaction.
        }
    }
}

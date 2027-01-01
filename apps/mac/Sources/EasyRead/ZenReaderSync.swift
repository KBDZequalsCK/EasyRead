import Foundation
import PDFKit

struct ZenProgressUpdate {
    let progress: Double
    let updatedAt: Date
    /// The phone's text anchor for this position, when the snapshot has one.
    var locatorText: String? = nil
    /// False for positions this Mac just uploaded. Those keep the local
    /// reading position untouched; only cloud positions move the reader.
    var fromCloud: Bool = true
}

/// The shared kernel's progress stages, in the app's own vocabulary.
extension SharedCoreSyncStage {
    var zenSyncStage: ZenSyncStage {
        switch self {
        case .checking:
            return .checking
        case .downloading(let done, let total):
            return .downloading(done: done, total: total)
        case .preparing:
            return .preparing
        case .uploading(let done, let total):
            return .uploading(done: done, total: total)
        case .writingSnapshot:
            return .writingSnapshot
        }
    }
}

struct ZenSyncResult {
    var remoteSnapshot = ""
    var totalRemoteBooks = 0
    var matched = 0
    var pulled = 0
    var pushed = 0
    var positionWarnings = 0
    var uploadedSnapshot: String?
    var downloadedBooks = 0
    var uploadedBooks = 0
    var transferSkipped = 0
    var transferFailures: [String] = []
    var importedBooks: [LibraryBook] = []
    /// ZenReader's raw `progress` percent for matched books. This keeps the
    /// shelf label in the same metric as the phone instead of the Mac's local
    /// character ratio.
    var zenProgressByBookID: [UUID: Double] = [:]
    /// Persisted ZenReader `objectID` learned from matched entries or assigned
    /// on upload, keyed by local `LibraryBook.id` so the UI saves `zenObjectID`.
    var zenObjectIDByBookID: [UUID: String] = [:]
    /// Local shelf books that the latest cloud snapshot marks as removed.
    var removedBookIDs: [UUID] = []
    /// Non-fatal problem while refreshing `manifest.json` after a snapshot.
    var manifestWarning: String?
    /// Leftover cloud files belonging only to deleted entries that were cleaned up.
    var orphanBlobsRemoved = 0
}

/// Book files always travel together with their reading position.
/// `.both` is the normal user-facing action: download missing cloud books,
/// exchange matched positions, and upload missing local books in one pass
/// that produces one new snapshot.
enum ZenBookTransfer {
    case none
    case download
    case upload
    case both

    var downloadsBooks: Bool {
        self == .download || self == .both
    }

    var uploadsBooks: Bool {
        self == .upload || self == .both
    }
}

/// Shell/UI sync direction, translated to the core `mode` string in `sync`.
enum ZenSyncMode {
    /// Exchange positions in both directions, newest timestamp wins.
    case bidirectional
    /// Upload every matched local position, even when the cloud copy looks newer.
    case uploadLocal
    /// Apply every matched cloud position locally, even when the local copy looks newer.
    case downloadRemote
}

struct ZenSyncPlan {
    var downloadCount = 0
    var downloadTitles: [String] = []
    var uploadCount = 0
    var uploadBytes: Int64 = 0
    var uploadTitles: [String] = []
    var matched = 0
    var transferSkipped = 0
}

final class ZenReaderSync {
    static let shared = ZenReaderSync()
    static let defaultServer = "https://dav.jianguoyun.com/dav/"

    private let defaults = UserDefaults.standard
    private let serverKey = "ZenReaderSyncServer"
    private let usernameKey = "ZenReaderSyncUsername"
    private let providerKey = "ZenReaderSyncProvider"
    private let remoteLayoutKey = "ZenReaderSyncRemoteLayout"
    private let deviceKey = "ZenReaderSyncDeviceID"
    private let autoSyncKey = "ZenReaderSyncAutoEnabled"
    private let lastCompletedKey = "ZenReaderSyncLastCompletedAt"
    // The app is built unsigned on purpose (see build.sh). macOS gives
    // unsigned code the stable keychain partition "unsigned:", while every
    // ad-hoc-signed build gets its own "cdhash:<hash>" partition. The old
    // cdhash entry is why the password became unreadable after each rebuild
    // and had to be typed again. 0.4.15 stores the password under a new v4
    // service created by the unsigned build, so its partition stays valid for
    // all later rebuilds. v3/v2 are still read as a fallback for older items.
    private let keychainService = "EasyRead.ZenReaderWebDAV.v4"
    private let legacyKeychainServices = [
        "EasyRead.ZenReaderWebDAV.v3",
        "EasyRead.ZenReaderWebDAV.v2"
    ]
    private let keychainAccount = "webdav"
    private let passwordLock = NSLock()
    private var cachedPassword: String?


    /// Page counts are shared between the sync (background) and the shelf
    /// label (main thread) so the PDF percentage can use the same
    /// `(page + 1) / pageCount` formula as the phone.
    private static let pdfPageCacheLock = NSLock()
    private static var pdfPageCache: [String: Int] = [:]

    private init() {}

    var serverURL: String {
        get { Self.normalizedServerRoot(defaults.string(forKey: serverKey) ?? Self.defaultServer) }
        set { defaults.set(Self.normalizedServerRoot(newValue), forKey: serverKey) }
    }

    var username: String {
        get { defaults.string(forKey: usernameKey) ?? "" }
        set { defaults.set(newValue, forKey: usernameKey) }
    }

    var provider: ZenWebDAVProvider {
        get {
            if let raw = defaults.string(forKey: providerKey),
               let stored = ZenWebDAVProvider(rawValue: raw) {
                return stored
            }
            // Versions before the provider picker only talked to Jianguoyun.
            return ZenWebDAVProvider.inferred(from: serverURL)
        }
        set { defaults.set(newValue.rawValue, forKey: providerKey) }
    }

    /// Existing installs had their data hardcoded under `ZenReader/v1`; keep
    /// them there so an update never points at an empty folder. New installs
    /// start with EasyRead's own folder.
    var remoteLayout: ZenRemoteLayout {
        get {
            if let raw = defaults.string(forKey: remoteLayoutKey),
               let stored = ZenRemoteLayout(rawValue: raw) {
                return stored
            }
            return hasServerAndAccount ? .zenreader : .easyread
        }
        set { defaults.set(newValue.rawValue, forKey: remoteLayoutKey) }
    }

    /// Strips a previously entered EasyRead / ZenReader suffix so the server
    /// field always means the account root. The chosen folder is appended by
    /// the WebDAV client.
    static func normalizedServerRoot(_ raw: String) -> String {
        var server = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !server.isEmpty else { return server }
        while server.hasSuffix("/") { server.removeLast() }
        guard var components = URLComponents(string: server) else {
            return server + "/"
        }
        var path = components.path
        while path.hasSuffix("/") { path.removeLast() }
        let lowerPath = path.lowercased()
        for suffix in ["/zenreader/v1", "/zenreader", "/easyread"] {
            if lowerPath.hasSuffix(suffix) {
                path = String(path.dropLast(suffix.count))
                break
            }
        }
        while path.hasSuffix("/") { path.removeLast() }
        components.path = path
        components.query = nil
        components.fragment = nil
        guard let url = components.url else { return server + "/" }
        var result = url.absoluteString
        while result.hasSuffix("/") { result.removeLast() }
        return result + "/"
    }

    var hasServerAndAccount: Bool {
        !serverURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
            !username.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// Password from this launch's cache or a silent Keychain lookup. This
    /// property never causes the macOS "wants to use your confidential
    /// information" dialog.
    var password: String? {
        passwordIfAvailable
    }

    var isConfigured: Bool {
        hasServerAndAccount && passwordIfAvailable != nil
    }

    private var passwordIfAvailable: String? {
        passwordLock.lock()
        defer { passwordLock.unlock() }
        if let cachedPassword { return cachedPassword }
        var stored: String?
        for service in [keychainService] + legacyKeychainServices {
            if let value = KeychainStore.readSilently(service: service, account: keychainAccount) {
                stored = value
                break
            }
        }
        cachedPassword = stored
        return stored
    }

    private func cachePassword(_ value: String) {
        passwordLock.lock()
        cachedPassword = value
        passwordLock.unlock()
    }

    private func requirePassword() throws -> String {
        guard hasServerAndAccount else { throw ZenReaderSyncError.missingCredentials }
        guard let value = passwordIfAvailable, !value.isEmpty else {
            throw ZenReaderSyncError.keychainReentryRequired
        }
        return value
    }

    var autoSyncEnabled: Bool {
        get {
            guard defaults.object(forKey: autoSyncKey) != nil else { return true }
            return defaults.bool(forKey: autoSyncKey)
        }
        set { defaults.set(newValue, forKey: autoSyncKey) }
    }

    var lastCompletedAt: Date? {
        get { defaults.object(forKey: lastCompletedKey) as? Date }
        set {
            if let newValue {
                defaults.set(newValue, forKey: lastCompletedKey)
            } else {
                defaults.removeObject(forKey: lastCompletedKey)
            }
        }
    }

    var deviceID: String {
        if let existing = defaults.string(forKey: deviceKey), !existing.isEmpty {
            return existing
        }
        let value = UUID().uuidString.lowercased()
        defaults.set(value, forKey: deviceKey)
        return value
    }

    func saveSettings(
        server: String,
        username: String,
        password newPassword: String?,
        provider: ZenWebDAVProvider,
        remoteLayout: ZenRemoteLayout
    ) throws {
        let trimmedServer = Self.normalizedServerRoot(server)
        let trimmedUser = username.trimmingCharacters(in: .whitespacesAndNewlines)
        let typedPassword = newPassword ?? ""
        guard !trimmedUser.isEmpty else { throw ZenReaderSyncError.missingCredentials }
        let currentAccount = self.username.trimmingCharacters(in: .whitespacesAndNewlines)
        let effectivePassword: String
        if !typedPassword.isEmpty {
            effectivePassword = typedPassword
        } else if let stored = passwordIfAvailable, currentAccount == trimmedUser {
            effectivePassword = stored
        } else {
            throw ZenReaderSyncError.keychainReentryRequired
        }
        _ = try ZenReaderWebDAVClient(
            serverURL: trimmedServer,
            username: trimmedUser,
            password: effectivePassword,
            remoteFolder: remoteLayout.folderPath
        )
        // Always persist under the current service. The app is unsigned, so the
        // new v4 item gets the stable "unsigned:" partition and keeps working
        // for every later rebuild instead of asking for the password again.
        guard KeychainStore.save(effectivePassword, service: keychainService, account: keychainAccount) else {
            throw ZenReaderSyncError.keychain
        }
        serverURL = trimmedServer
        self.username = trimmedUser
        self.provider = provider
        self.remoteLayout = remoteLayout
        cachePassword(effectivePassword)
    }

    func testConnection(
        server: String,
        username: String,
        password newPassword: String,
        remoteLayout: ZenRemoteLayout
    ) throws -> Int {
        let trimmedServer = Self.normalizedServerRoot(server)
        let trimmedUser = username.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedUser.isEmpty else { throw ZenReaderSyncError.missingCredentials }
        let effectivePassword: String
        if !newPassword.isEmpty {
            effectivePassword = newPassword
        } else if let stored = passwordIfAvailable,
                  self.username.trimmingCharacters(in: .whitespacesAndNewlines) == trimmedUser {
            effectivePassword = stored
        } else {
            throw ZenReaderSyncError.keychainReentryRequired
        }
        // The address is validated by the old client first: it rejects
        // malformed server names before anything is sent over the network.
        _ = try ZenReaderWebDAVClient(
            serverURL: trimmedServer,
            username: trimmedUser,
            password: effectivePassword,
            remoteFolder: remoteLayout.folderPath
        )
        let configuration = SharedCoreSyncConfiguration(
            server: trimmedServer,
            username: trimmedUser,
            password: effectivePassword,
            namespace: Self.namespace(for: remoteLayout),
            userAgent: Self.userAgent,
            cloudBooksDir: ZenBookCache.directoryURL.path,
            deviceId: deviceID
        )
        return try SharedCoreSyncBridge.shared.testConnection(configuration: configuration)
    }

    func clearSettings() {
        defaults.removeObject(forKey: serverKey)
        defaults.removeObject(forKey: usernameKey)
        defaults.removeObject(forKey: providerKey)
        defaults.removeObject(forKey: remoteLayoutKey)
        for service in [keychainService] + legacyKeychainServices {
            KeychainStore.delete(service: service, account: keychainAccount)
        }
        passwordLock.lock()
        cachedPassword = nil
        passwordLock.unlock()
    }

    /// Runs one sync pass through the shared kernel.
    ///
    /// The kernel owns the whole reconciliation policy: tombstones, progress
    /// conflicts, download and upload order and snapshot publication. This
    /// method only hands it the shelf and translates its answer back into the
    /// app's own types, so the rest of the app does not change.
    func sync(
        books: [LibraryBook],
        mode: ZenSyncMode = .bidirectional,
        transfer: ZenBookTransfer = .none,
        progress: ((ZenSyncStage) -> Void)? = nil
    ) throws -> (ZenSyncResult, [UUID: ZenProgressUpdate]) {
        let password = try requirePassword()
        let configuration = syncConfiguration(password: password)
        let shelf = books.map(ZenReaderSync.shelfBook(for:))
        // The kernel couples "which books travel" with "who wins a position
        // conflict"; the Mac keeps the two apart. The mode therefore only
        // picks the conflict policy, and the transfer switch is enforced in
        // the transport.
        let kernelMode: String
        switch mode {
        case .bidirectional: kernelMode = "sync"
        case .uploadLocal: kernelMode = "upload"
        case .downloadRemote: kernelMode = "download"
        }
        let response = try SharedCoreSyncBridge.shared.sync(
            configuration: configuration,
            shelf: shelf,
            mode: kernelMode,
            denyDownloads: !transfer.downloadsBooks,
            denyUploads: !transfer.uploadsBooks,
            progress: { stage in progress?(stage.zenSyncStage) }
        )
        return makeSyncResult(response: response, shelf: shelf, denyUploads: !transfer.uploadsBooks)
    }

    /// Asks the running sync pass to stop.
    ///
    /// The kernel checks the flag between batches, so an in-flight HTTP
    /// request finishes first. Only the pass that is running right now is
    /// affected: the auxiliary calls (plan, cleanup, test connection) run in
    /// their own round and are never cancelled by this.
    func cancelSync() {
        SharedCoreSyncBridge.shared.cancel()
    }

    /// The account settings the shared kernel needs.
    private func syncConfiguration(password: String) -> SharedCoreSyncConfiguration {
        SharedCoreSyncConfiguration(
            server: serverURL,
            username: username,
            password: password,
            namespace: Self.namespace(for: remoteLayout),
            userAgent: Self.userAgent,
            cloudBooksDir: ZenBookCache.directoryURL.path,
            deviceId: deviceID
        )
    }

    /// The kernel's name for the cloud folder the user picked.
    private static func namespace(for layout: ZenRemoteLayout) -> String {
        layout.folderPath == "ZenReader/v1" ? "zenreader" : "easyread"
    }

    private static let userAgent = "EasyRead-macOS"

    /// A shelf record in the shape the kernel expects.
    static func shelfBook(for book: LibraryBook) -> SharedCoreShelfBook {
        let anchorText = book.localTextAnchor ?? book.zenLocatorText ?? ""
        let anchorProgress: Double
        if book.localTextAnchor != nil {
            anchorProgress = book.localTextAnchorProgress ?? -1
        } else {
            anchorProgress = book.zenLocatorAnchor ?? -1
        }
        return SharedCoreShelfBook(
            id: book.id.uuidString,
            title: book.title,
            author: book.author,
            format: book.format,
            path: book.path,
            size: Int(Self.fileSize(at: book.path)),
            source: book.source.rawValue,
            addedAt: (book.addedAt.timeIntervalSince1970 * 1000).rounded(),
            progress: book.progress,
            textProgress: book.textProgress ?? 0,
            progressUpdatedAt: book.progressUpdatedAt.map {
                ($0.timeIntervalSince1970 * 1000).rounded()
            } ?? 0,
            locatorText: anchorText,
            locatorProgress: anchorProgress,
            pageCount: 0,
            objectID: book.zenObjectID ?? "",
            shownPercent: book.zenProgress ?? -1
        )
    }

    /// Turns the kernel's answer into the app's own result types.
    private func makeSyncResult(
        response: SharedCoreSyncResponse,
        shelf: [SharedCoreShelfBook],
        denyUploads: Bool
    ) -> (ZenSyncResult, [UUID: ZenProgressUpdate]) {
        var result = ZenSyncResult()
        result.remoteSnapshot = response.result.remoteSnapshot
        result.totalRemoteBooks = response.result.totalRemoteBooks
        result.matched = response.result.matched
        result.pulled = response.result.pulled
        result.pushed = response.result.pushed
        result.downloadedBooks = response.result.downloadedBooks
        result.uploadedBooks = response.result.uploadedBooks
        result.transferSkipped = response.result.transferSkipped
        result.orphanBlobsRemoved = response.result.orphanBlobsRemoved ?? 0
        result.transferFailures = Self.filteredFailures(
            response.result.failures,
            denyUploads: denyUploads
        )
        if !response.result.uploadedSnapshot.isEmpty {
            result.uploadedSnapshot = response.result.uploadedSnapshot
        }
        if !response.result.manifestWarning.isEmpty {
            result.manifestWarning = response.result.manifestWarning
        }

        var removedIDs: [String] = []
        for id in response.removed where !removedIDs.contains(id) { removedIDs.append(id) }
        for id in response.result.removedBookIds where !removedIDs.contains(id) {
            removedIDs.append(id)
        }
        result.removedBookIDs = removedIDs.compactMap { UUID(uuidString: $0) }
        result.importedBooks = response.imported.compactMap(ZenReaderSync.libraryBook(for:))

        for (id, objectID) in response.objectIDs {
            if let uuid = UUID(uuidString: id) { result.zenObjectIDByBookID[uuid] = objectID }
        }
        for (id, value) in response.shownPercents {
            if let uuid = UUID(uuidString: id) { result.zenProgressByBookID[uuid] = value }
        }

        var updates: [UUID: ZenProgressUpdate] = [:]
        var cloudUpdated: Set<UUID> = []
        for update in response.updates {
            guard let uuid = UUID(uuidString: update.id) else { continue }
            cloudUpdated.insert(uuid)
            let locator = update.locatorText.trimmingCharacters(in: .whitespacesAndNewlines)
            updates[uuid] = ZenProgressUpdate(
                progress: update.progress,
                updatedAt: update.updatedAt > 0
                    ? Date(timeIntervalSince1970: update.updatedAt / 1000)
                    : .distantPast,
                locatorText: locator.isEmpty ? nil : locator
            )
        }
        // Books the kernel pushed keep their local reading position; only the
        // "the cloud already knows this" timestamp moves forward.
        var finalByID: [String: SharedCoreShelfBook] = [:]
        for book in response.shelf { finalByID[book.id] = book }
        for book in shelf {
            guard let uuid = UUID(uuidString: book.id), !cloudUpdated.contains(uuid) else { continue }
            guard let final = finalByID[book.id] else { continue }
            guard final.progressUpdatedAt > book.progressUpdatedAt else { continue }
            updates[uuid] = ZenProgressUpdate(
                progress: min(max(book.progress, 0), 1),
                updatedAt: Date(timeIntervalSince1970: final.progressUpdatedAt / 1000),
                fromCloud: false
            )
        }
        return (result, updates)
    }

    /// Drops the failures the kernel reports for a transfer that was switched
    /// off on purpose: they are not real problems.
    private static func filteredFailures(_ failures: [String], denyUploads: Bool) -> [String] {
        failures.filter { failure in
            if failure.contains("HTTP 599") { return false }
            if denyUploads, failure.contains(SharedCoreSyncBridge.skippedUploadMarker) {
                return false
            }
            return true
        }
    }

    /// A book the kernel put on the shelf becomes a shelf record.
    private static func libraryBook(for book: SharedCoreShelfBook) -> LibraryBook? {
        guard let id = UUID(uuidString: book.id) else { return nil }
        let isPDF = book.format.uppercased() == "PDF"
        let locator = book.locatorText.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasLocator = !isPDF && !locator.isEmpty
        return LibraryBook(
            id: id,
            path: book.path,
            title: book.title,
            format: book.format,
            author: book.author,
            progress: book.progress,
            textProgress: isPDF ? nil : book.textProgress,
            addedAt: Date(timeIntervalSince1970: book.addedAt / 1000),
            progressUpdatedAt: book.progressUpdatedAt > 0
                ? Date(timeIntervalSince1970: book.progressUpdatedAt / 1000)
                : nil,
            source: .jianguoyun,
            zenProgress: book.shownPercent >= 0 ? book.shownPercent : nil,
            zenLocatorText: hasLocator ? locator : nil,
            zenLocatorAnchor: hasLocator ? book.progress : nil,
            localTextAnchor: hasLocator ? locator : nil,
            localTextAnchorProgress: hasLocator ? book.progress : nil,
            zenObjectID: book.objectID.isEmpty ? nil : book.objectID
        )
    }

    /// Manual cleanup for files that belong to entries already marked deleted
    /// (`isRemove = 1`) but are still sitting on the server. Reads the server's
    /// latest snapshot and only deletes files no live entry references.
    func cleanupOrphanCloudFiles() throws -> Int {
        let password = try requirePassword()
        return try SharedCoreSyncBridge.shared.cleanupOrphanBlobs(
            configuration: syncConfiguration(password: password)
        )
    }

    /// Deletes one book from the cloud library by writing a tombstone snapshot
    /// and committing root `manifest.json` via conditional PUT (with 412 rebase).
    ///
    /// Only after the tombstone snapshot is durable AND referenced by the root
    /// manifest do we delete unreferenced blobs under `objects/` (PROTOCOL.md
    /// §4.4). If publishing fails after retries this throws and deletes no
    /// `objects/` files.
    /// Deletes one book from the cloud library.
    ///
    /// The shared kernel writes the tombstone snapshot first and only then
    /// removes the cloud file, so an interrupted deletion never leaves a
    /// half-deleted book behind (PROTOCOL.md §4.4).
    func deleteBook(_ book: LibraryBook) throws -> String? {
        let password = try requirePassword()
        let configuration = syncConfiguration(password: password)
        let shelf = [ZenReaderSync.shelfBook(for: book)]
        return try SharedCoreSyncBridge.shared.deleteCloudBook(
            configuration: configuration,
            shelf: shelf,
            bookID: book.id.uuidString
        )
    }

    private static let booksFolder = "objects/books"
    /// Three connections hide WebDAV round-trip latency without flooding
    /// Jianguoyun; more parallel books tend to make its server slower.
    private static let maxConcurrentBookTransfers = 3

    /// Preflight for the single “sync books and positions” confirmation.
    /// The operation itself always re-reads the latest snapshot, so a phone
    /// that synced meanwhile is never overwritten.
    /// What one "sync books and positions" pass would move.
    ///
    /// The plan is computed by the shared kernel, so the confirmation dialog
    /// shows exactly what the sync is going to do.
    func syncPlan(books: [LibraryBook]) throws -> ZenSyncPlan {
        let password = try requirePassword()
        let configuration = syncConfiguration(password: password)
        let shelf = books.map(ZenReaderSync.shelfBook(for:))
        let plan = try SharedCoreSyncBridge.shared.plan(
            configuration: configuration,
            shelf: shelf
        )
        var result = ZenSyncPlan()
        result.downloadCount = plan.downloadCount
        result.downloadTitles = plan.downloadTitles
        result.uploadCount = plan.uploadCount
        result.uploadBytes = Int64(plan.uploadBytes)
        result.uploadTitles = plan.uploadTitles
        result.matched = plan.matched
        result.transferSkipped = plan.transferSkipped
        return result
    }

    /// The phone records both the local database object ID and the real
    /// content-addressed path inside `extraJSON`; the path is what the object
    /// store can be downloaded by.


    private static func fileSize(at path: String) -> Int64 {
        let attributes = try? FileManager.default.attributesOfItem(atPath: path)
        return (attributes?[.size] as? NSNumber)?.int64Value ?? 0
    }

    private static func pdfPageCount(for book: LibraryBook, cache: inout [String: Int]) -> Int? {
        if let cached = cache[book.path] { return cached }
        pdfPageCacheLock.lock()
        let shared = pdfPageCache[book.path]
        pdfPageCacheLock.unlock()
        if let shared {
            cache[book.path] = shared
            return shared
        }
        guard let document = PDFDocument(url: URL(fileURLWithPath: book.path)) else { return nil }
        cache[book.path] = document.pageCount
        pdfPageCacheLock.lock()
        pdfPageCache[book.path] = document.pageCount
        pdfPageCacheLock.unlock()
        return document.pageCount
    }

    private static func cachedPDFPageCount(for book: LibraryBook) -> Int? {
        pdfPageCacheLock.lock()
        defer { pdfPageCacheLock.unlock() }
        return pdfPageCache[book.path]
    }

    /// Builds the table of contents for the reader.
    ///
    /// Non-PDF/CBZ books use core's `chapters` (matching the anchors in the
    /// core-rendered reader HTML): first from the persisted `chapters.json`
    /// beside the cached reader page, then from a core bridge render. PDF
    /// keeps PDFKit outlines and CBZ keeps native `ComicRenderer` pages.
    func chapters(for book: LibraryBook) -> [ReaderChapter] {
        let url = URL(fileURLWithPath: book.path)
        switch book.format.uppercased() {
        case "PDF":
            return Self.pdfChapters(for: book)
        case "CBZ":
            return (try? ComicRenderer.chapters(for: url)) ?? []
        default:
            break
        }
        if let cached = BookImporter.coreChapters(for: url), !cached.isEmpty {
            return cached
        }
        guard let coreChapters = try? SharedCoreParserBridge.coreChapters(
            for: url,
            format: book.format
        ) else {
            return []
        }
        return BookImporter.readerChapters(from: coreChapters)
    }

    private static func pdfChapters(for book: LibraryBook) -> [ReaderChapter] {
        guard let document = PDFDocument(url: URL(fileURLWithPath: book.path)),
              let root = document.outlineRoot else {
            return []
        }
        var chapters: [ReaderChapter] = []

        func walk(_ outline: PDFOutline, level: Int) {
            for index in 0..<outline.numberOfChildren {
                guard let child = outline.child(at: index) else { continue }
                var page: PDFPage?
                if let destination = child.destination {
                    page = destination.page
                }
                if page == nil, let action = child.action as? PDFActionGoTo {
                    page = action.destination.page
                }
                if let page {
                    let pageIndex = document.index(for: page)
                    if pageIndex >= 0, pageIndex < document.pageCount {
                        let title = (child.label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                        let progress = document.pageCount > 1
                            ? Double(pageIndex) / Double(document.pageCount - 1)
                            : 0
                        chapters.append(ReaderChapter(
                            title: title.isEmpty
                                ? L("第 \(pageIndex + 1) 页", "Page \(pageIndex + 1)")
                                : title,
                            progress: progress,
                            anchorID: nil,
                            pageIndex: pageIndex,
                            level: level
                        ))
                    }
                }
                walk(child, level: level + 1)
            }
        }

        walk(root, level: 0)
        return chapters
    }

    // MARK: - Cached Zen percent (off-main-thread compute + bounded LRU cache)

    private let zenPercentQueue = DispatchQueue(label: "EasyRead.ZenPercent", qos: .userInitiated)
    private let zenPercentLock = NSLock()
    private var zenPercentResultCache: [String: Double] = [:]
    private var zenPercentCacheOrder: [String] = []
    private var zenPercentInFlight: Set<String> = []
    private var zenPercentPendingCallbacks: [String: [(Double?) -> Void]] = [:]
    private static let zenPercentCacheLimit = 256

    private func zenPercentKey(for book: LibraryBook, progress: Double) -> String {
        let attributes = try? FileManager.default.attributesOfItem(atPath: book.path)
        let size = (attributes?[.size] as? NSNumber)?.int64Value ?? 0
        let modifiedMs = Int64(((attributes?[.modificationDate] as? Date) ?? .distantPast).timeIntervalSince1970 * 1000)
        let bucket = Int((min(max(progress, 0), 1) * 100_000).rounded())
        let anchorA = book.localTextAnchor ?? ""
        let anchorAP = book.localTextAnchorProgress.map { String(format: "%.5f", $0) } ?? "-1"
        let anchorB = book.zenLocatorText ?? ""
        let anchorBP = book.zenLocatorAnchor.map { String(format: "%.5f", $0) } ?? "-1"
        return "\(book.id.uuidString)|\(size)|\(modifiedMs)|\(bucket)|\(anchorA)|\(anchorAP)|\(anchorB)|\(anchorBP)"
    }

    /// Non-blocking lookup for main-thread callers: PDF cached page math or an
    /// existing LRU cache entry only. Never runs text search on the calling thread.
    func cachedZenPercentIfReady(for book: LibraryBook, progress: Double) -> Double? {
        let clamped = min(max(progress, 0), 1)
        let key = zenPercentKey(for: book, progress: clamped)
        zenPercentLock.lock()
        if let cached = zenPercentResultCache[key] {
            zenPercentCacheOrder.removeAll { $0 == key }
            zenPercentCacheOrder.append(key)
            zenPercentLock.unlock()
            return cached
        }
        zenPercentLock.unlock()

        if book.format == "PDF" {
            guard let count = Self.cachedPDFPageCount(for: book), count > 1 else { return nil }
            let index = min(max(Int((clamped * Double(count - 1)).rounded()), 0), count - 1)
            let value = min(max(Double(index + 1) / Double(count), 0), 1)
            storeZenPercentInCache(value, forKey: key)
            return value
        }
        return nil
    }

    /// Synchronous entry point kept for background callers; on the main thread
    /// it is non-blocking (cache/PDF fast path only).
    func cachedZenPercent(for book: LibraryBook, progress: Double) -> Double? {
        if let ready = cachedZenPercentIfReady(for: book, progress: progress) {
            return ready
        }
        if Thread.isMainThread { return nil }
        let key = zenPercentKey(for: book, progress: progress)
        let value = computeZenPercentBlocking(for: book, progress: progress)
        if let value { storeZenPercentInCache(value, forKey: key) }
        return value
    }

    /// Computes the precise Zen percent on a serial background queue (building
    /// or loading the chapter model off main thread if needed) with a 256-entry
    /// LRU cache and in-flight coalescing. `completion` always fires on main.
    func computeZenPercentAsync(
        for book: LibraryBook,
        progress: Double,
        completion: @escaping (Double?) -> Void
    ) {
        if let ready = cachedZenPercentIfReady(for: book, progress: progress) {
            DispatchQueue.main.async { completion(ready) }
            return
        }
        let key = zenPercentKey(for: book, progress: progress)
        zenPercentLock.lock()
        if zenPercentInFlight.contains(key) {
            zenPercentPendingCallbacks[key, default: []].append(completion)
            zenPercentLock.unlock()
            return
        }
        zenPercentInFlight.insert(key)
        zenPercentPendingCallbacks[key] = [completion]
        zenPercentLock.unlock()

        zenPercentQueue.async { [weak self] in
            guard let self else { return }
            let value = self.computeZenPercentBlocking(for: book, progress: progress)
            if let value {
                self.storeZenPercentInCache(value, forKey: key)
            }
            self.zenPercentLock.lock()
            let callbacks = self.zenPercentPendingCallbacks.removeValue(forKey: key) ?? []
            self.zenPercentInFlight.remove(key)
            self.zenPercentLock.unlock()
            DispatchQueue.main.async {
                for callback in callbacks {
                    callback(value)
                }
            }
        }
    }

    private func storeZenPercentInCache(_ value: Double, forKey key: String) {
        zenPercentLock.lock()
        if zenPercentResultCache[key] == nil {
            zenPercentCacheOrder.append(key)
        } else {
            zenPercentCacheOrder.removeAll { $0 == key }
            zenPercentCacheOrder.append(key)
        }
        zenPercentResultCache[key] = value
        while zenPercentCacheOrder.count > Self.zenPercentCacheLimit {
            let oldest = zenPercentCacheOrder.removeFirst()
            zenPercentResultCache.removeValue(forKey: oldest)
        }
        zenPercentLock.unlock()
    }

    private func computeZenPercentBlocking(for book: LibraryBook, progress: Double) -> Double? {
        let clamped = min(max(progress, 0), 1)
        if book.format == "PDF" {
            var pageCache: [String: Int] = [:]
            guard let count = Self.pdfPageCount(for: book, cache: &pageCache), count > 1 else { return nil }
            let index = min(max(Int((clamped * Double(count - 1)).rounded()), 0), count - 1)
            return min(max(Double(index + 1) / Double(count), 0), 1)
        }
        let url = URL(fileURLWithPath: book.path)
        let readable: (path: String, cleanup: () -> Void)
        do {
            readable = try SharedCoreParserBridge.readableModelSource(for: url)
        } catch {
            return nil
        }
        defer { readable.cleanup() }
        guard let percent = try? CorePositionBridge.positionPercent(
            forFileAt: url,
            sourcePath: readable.path,
            format: book.format,
            localFraction: clamped,
            locatorText: book.zenLocatorText ?? "",
            locatorProgress: book.zenLocatorAnchor ?? -1,
            localTextAnchor: book.localTextAnchor,
            localTextAnchorProgress: book.localTextAnchorProgress,
            cacheKey: SharedCoreParserBridge.bookCacheKey(for: url)
        ) else {
            return nil
        }
        return min(max(percent / 100, 0), 1)
    }
}

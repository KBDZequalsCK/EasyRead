import CryptoKit
import Foundation
import PDFKit

struct ZenTextChapter {
    let text: NSString
    let start: Int
    let length: Int
}

struct ZenReaderTextModel {
    let chapters: [ZenTextChapter]
    let totalLength: Int
}

/// Building a text book's chapter table is expensive: EPUBs are unzipped and
/// parsed, and MOBI/AZW/AZW3 files are decoded by the built-in parser, which
/// can take a second for a long book. Sync needs the table on every launch to
/// translate the phone's chapter-weighted percentage, so the finished table is
/// kept on disk and reused until the source file changes. Without this cache
/// every sync paid the extraction cost again before touching the network,
/// which made uploads and downloads look slower than they were.
enum ZenTextModelStore {
    private static let version = "2"
    private static let limit = 24
    private static let lock = NSLock()

    private static var rootURL: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("IntelReader/TextModelCache", isDirectory: true)
    }

    /// Stable identity for the source file. The key changes when the book is
    /// replaced or edited, so a stale chapter table is never served.
    private static func identity(for url: URL) -> (key: String, size: Int64, modified: Int64)? {
        let source = url.standardizedFileURL
        let values = try? source.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
        guard let size = values?.fileSize else { return nil }
        let modified = Int64(values?.contentModificationDate?.timeIntervalSince1970 ?? 0)
        let identity = "\(version)|\(source.path)|\(size)|\(modified)"
        let digest = SHA256.hash(data: Data(identity.utf8))
            .map { String(format: "%02x", $0) }
            .joined()
        return (String(digest.prefix(40)), Int64(size), modified)
    }

    static func load(for url: URL) -> ZenReaderTextModel? {
        lock.lock()
        defer { lock.unlock() }
        guard let identity = identity(for: url) else { return nil }
        let directory = rootURL.appendingPathComponent(identity.key, isDirectory: true)
        let metaURL = directory.appendingPathComponent("chapters.json")
        let textURL = directory.appendingPathComponent("text.txt")
        guard let metaData = try? Data(contentsOf: metaURL, options: .mappedIfSafe),
              let meta = (try? JSONSerialization.jsonObject(with: metaData)) as? [String: Any],
              (meta["version"] as? String) == version,
              let totalLength = (meta["totalLength"] as? NSNumber)?.intValue,
              let chapterValues = meta["chapters"] as? [[String: Any]],
              let textData = try? Data(contentsOf: textURL, options: .mappedIfSafe),
              let text = String(data: textData, encoding: .utf8) else {
            return nil
        }
        let nsText = text as NSString
        guard nsText.length == totalLength, !chapterValues.isEmpty else { return nil }
        var chapters: [ZenTextChapter] = []
        chapters.reserveCapacity(chapterValues.count)
        for value in chapterValues {
            guard let start = (value["start"] as? NSNumber)?.intValue,
                  let length = (value["length"] as? NSNumber)?.intValue,
                  start >= 0, length >= 0,
                  start + length <= nsText.length else {
                return nil
            }
            let slice = nsText.substring(with: NSRange(location: start, length: length)) as NSString
            chapters.append(ZenTextChapter(text: slice, start: start, length: length))
        }
        return ZenReaderTextModel(chapters: chapters, totalLength: totalLength)
    }

    static func store(_ model: ZenReaderTextModel, for url: URL) {
        guard model.totalLength > 0, !model.chapters.isEmpty,
              let identity = identity(for: url) else { return }
        lock.lock()
        defer { lock.unlock() }
        let fileManager = FileManager.default
        let directory = rootURL.appendingPathComponent(identity.key, isDirectory: true)
        do {
            try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
            let textURL = directory.appendingPathComponent("text.txt")
            try? fileManager.removeItem(at: textURL)
            guard fileManager.createFile(atPath: textURL.path, contents: nil) else { return }
            let handle = try FileHandle(forWritingTo: textURL)
            do {
                for chapter in model.chapters {
                    let data = (chapter.text as String).data(using: .utf8) ?? Data()
                    try handle.write(contentsOf: data)
                }
                try handle.close()
            } catch {
                try? handle.close()
                try? fileManager.removeItem(at: directory)
                return
            }
            // Write the metadata last: a half-written entry then simply looks
            // like a cache miss instead of serving truncated chapter data.
            let meta: [String: Any] = [
                "version": version,
                "totalLength": model.totalLength,
                "chapters": model.chapters.map { ["start": $0.start, "length": $0.length] }
            ]
            let metaData = try JSONSerialization.data(withJSONObject: meta, options: [])
            try metaData.write(
                to: directory.appendingPathComponent("chapters.json"),
                options: .atomic
            )
            prune(keeping: directory)
        } catch {
            try? fileManager.removeItem(at: directory)
        }
    }

    /// Cached tables hold a whole book's text, so keep the cache bounded by
    /// entry count and drop the oldest tables first.
    private static func prune(keeping directory: URL) {
        let fileManager = FileManager.default
        guard let entries = try? fileManager.contentsOfDirectory(
            at: rootURL,
            includingPropertiesForKeys: [.contentModificationDateKey],
            options: [.skipsHiddenFiles]
        ) else { return }
        var ordered: [(url: URL, modified: Date)] = []
        for entry in entries {
            let values = try? entry.resourceValues(forKeys: [.contentModificationDateKey])
            ordered.append((entry, values?.contentModificationDate ?? .distantPast))
        }
        guard ordered.count > limit else { return }
        ordered.sort { $0.modified < $1.modified }
        for entry in ordered.prefix(ordered.count - limit) {
            if entry.url.standardizedFileURL != directory.standardizedFileURL {
                try? fileManager.removeItem(at: entry.url)
            }
        }
    }
}

struct ZenPositionPayload {
    let percent: Double
    let readPage: Int
    let readChapter: Int?
    let readText: String?
}

struct ZenProgressUpdate {
    let progress: Double
    let updatedAt: Date
    /// The phone's text anchor for this position, when the snapshot has one.
    var locatorText: String? = nil
    /// False for positions this Mac just uploaded. Those keep the local
    /// reading position untouched; only cloud positions move the reader.
    var fromCloud: Bool = true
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

struct ZenSyncPlan {
    var downloadCount = 0
    var downloadTitles: [String] = []
    var uploadCount = 0
    var uploadBytes: Int64 = 0
    var uploadTitles: [String] = []
    var matched = 0
    var transferSkipped = 0
}

enum ZenTextLocator {
    static func model(for book: LibraryBook) -> ZenReaderTextModel? {
        let url = URL(fileURLWithPath: book.path)
        switch book.format {
        case "TXT":
            return try? model(forTXTAt: url)
        case "EPUB":
            return try? model(forEPUBAt: url)
        case "MOBI", "AZW", "AZW3":
            return try? model(forMobiAt: url)
        default:
            return nil
        }
    }

    static func locate(progress: Double, model: ZenReaderTextModel) -> ZenPositionPayload? {
        guard let result = ZenPositionRules.locate(progress: progress, model: positionModel(model)) else { return nil }
        return payload(from: result)
    }

    /// Finds a text anchor in the chapter table and returns the
    /// chapter-weighted position ZenReader understands. When a short sentence
    /// occurs more than once, the occurrence closest to the expected local
    /// fraction wins, so uploads keep the phone on the same passage.
    static func locate(readText: String, near progress: Double, model: ZenReaderTextModel) -> ZenPositionPayload? {
        guard let result = ZenPositionRules.locateByText(readText, near: progress, model: positionModel(model)) else { return nil }
        return payload(from: result)
    }

    static func progress(
        fromZenPercent percent: Double,
        readText: String?,
        searchNeighborChapters: Bool = false,
        model: ZenReaderTextModel
    ) -> Double? {
        return ZenPositionRules.progressFromPercent(
            percent,
            readText: readText ?? "",
            searchNeighborChapters: searchNeighborChapters,
            model: positionModel(model)
        )
    }

    static func positionModel(_ model: ZenReaderTextModel) -> ZenPositionModel {
        let chapters = model.chapters.map {
            ZenPositionChapter(text: $0.text as String, start: $0.start, length: $0.length)
        }
        return ZenPositionModel(chapters: chapters, totalLength: model.totalLength)
    }

    private static func payload(from result: ZenPositionResult) -> ZenPositionPayload {
        return ZenPositionPayload(
            percent: result.percent,
            readPage: result.readPage,
            readChapter: result.readChapter,
            readText: result.readText
        )
    }

    private static func model(forTXTAt url: URL) throws -> ZenReaderTextModel {
        let text = try BookImporter.plainText(from: url)
        let nsText = text as NSString
        let fullRange = NSRange(location: 0, length: nsText.length)
        let pattern = #"(?m)^[\t \x{3000}]*(?:第[0-9０-９零〇一二三四五六七八九十百千万两]+[章节回卷]|Chapter\s+\d+)[^\n]{0,60}$"#
        let regex = try NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
        let matches = regex.matches(in: text, options: [], range: fullRange)

        var starts: [Int] = []
        if let first = matches.first {
            let prefix = nsText.substring(to: first.range.location)
            if !prefix.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                starts.append(0)
            }
        }
        starts.append(contentsOf: matches.map { $0.range.location })
        if starts.isEmpty { starts = [0] }

        var chapters: [ZenTextChapter] = []
        for (index, start) in starts.enumerated() {
            let end = index + 1 < starts.count ? starts[index + 1] : nsText.length
            let length = max(0, end - start)
            let slice = nsText.substring(with: NSRange(location: start, length: length)) as NSString
            chapters.append(ZenTextChapter(text: slice, start: start, length: length))
        }
        return ZenReaderTextModel(chapters: chapters, totalLength: nsText.length)
    }

    private static func model(forEPUBAt url: URL) throws -> ZenReaderTextModel {
        let extraction = try spineTexts(fromEPUBAt: url)
        defer {
            if let cleanup = extraction.cleanupURL {
                try? FileManager.default.removeItem(at: cleanup)
            }
        }
        var chapters: [ZenTextChapter] = []
        var cursor = 0
        for text in extraction.texts {
            let nsText = text as NSString
            chapters.append(ZenTextChapter(text: nsText, start: cursor, length: nsText.length))
            cursor += nsText.length
        }
        if chapters.isEmpty {
            return ZenReaderTextModel(chapters: [], totalLength: 0)
        }
        return ZenReaderTextModel(chapters: chapters, totalLength: cursor)
    }

    /// Chapter table for MOBI/AZW/AZW3, built by the built-in parser. The
    /// parts are the same documents the reader shows, so character positions
    /// and synced anchors stay aligned with what is on screen.
    private static func model(forMobiAt url: URL) throws -> ZenReaderTextModel {
        let book = try MOBIParser.parseTextOnly(url: url)
        var chapters: [ZenTextChapter] = []
        var cursor = 0
        for part in book.parts {
            let body = MOBIParser.bodyContents(of: part)
            let text = plainText(fromHTML: body)
            let nsText = text as NSString
            guard nsText.length > 0 else { continue }
            chapters.append(ZenTextChapter(text: nsText, start: cursor, length: nsText.length))
            cursor += nsText.length
        }
        return ZenReaderTextModel(chapters: chapters, totalLength: cursor)
    }

    /// Character offset of every decoded MOBI part in the text model.
    /// `nil` marks an image-only part that contributed no text. Used by the
    /// table of contents to place a `filepos` anchor on the same character
    /// scale as `textProgress`.
    static func mobiPartStarts(at url: URL) -> (starts: [Int?], totalLength: Int)? {
        guard let book = try? MOBIParser.parseTextOnly(url: url) else { return nil }
        var starts: [Int?] = []
        starts.reserveCapacity(book.parts.count)
        var cursor = 0
        for part in book.parts {
            let text = plainText(fromHTML: MOBIParser.bodyContents(of: part))
            let length = (text as NSString).length
            if length > 0 {
                starts.append(cursor)
                cursor += length
            } else {
                starts.append(nil)
            }
        }
        return (starts, cursor)
    }

    private static func spineTexts(fromEPUBAt url: URL) throws -> (texts: [String], cleanupURL: URL?) {
        if BookImporter.isEPUBPackage(at: url) {
            guard let containerData = try? Data(
                    contentsOf: url.appendingPathComponent("META-INF/container.xml")
                  ),
                  let rootFilePath = BookImporter.epubContainerRootFilePath(from: containerData),
                  let opfData = try? Data(contentsOf: url.appendingPathComponent(rootFilePath)),
                  let package = BookImporter.epubPackage(from: opfData) else {
                throw ReaderError.invalidEPUB
            }
            let baseURL = url.appendingPathComponent(
                (rootFilePath as NSString).deletingLastPathComponent
            )
            var texts: [String] = []
            for idref in package.spine {
                guard let href = package.manifest[idref] else { continue }
                let chapterURL = baseURL.appendingPathComponent(href)
                let source = (try? String(contentsOf: chapterURL, encoding: .utf8))
                    ?? (try? String(contentsOf: chapterURL, encoding: .isoLatin1))
                guard let source else {
                    texts.append("")
                    continue
                }
                texts.append(plainText(fromHTML: source))
            }
            return (texts, nil)
        }

        let archive: ZipArchive
        do {
            archive = try ZipArchive(url: url)
        } catch {
            throw ReaderError.invalidEPUB
        }
        guard let containerData = try? archive.contents(of: "META-INF/container.xml"),
              let rootFilePath = BookImporter.epubContainerRootFilePath(from: containerData),
              let opfData = try? archive.contents(of: rootFilePath),
              let package = BookImporter.epubPackage(from: opfData) else {
            throw ReaderError.invalidEPUB
        }
        let opfDirectory = (rootFilePath as NSString).deletingLastPathComponent
        var texts: [String] = []
        for idref in package.spine {
            guard let href = package.manifest[idref] else { continue }
            let chapterPath = BookImporter.normalizedEPUBPath(
                opfDirectory.isEmpty ? href : "\(opfDirectory)/\(href)"
            )
            guard let chapterData = try? archive.contents(of: chapterPath),
                  let source = BookImporter.decodeEPUBText(chapterData) else {
                texts.append("")
                continue
            }
            texts.append(plainText(fromHTML: source))
        }
        return (texts, nil)
    }

    static func plainText(fromHTML source: String) -> String {
        var text = source
        // The reader renders only <body>; leaving <head> text and indentation
        // in the sync model would inflate every character position and make
        // the phone's percent land a few paragraphs past the real sentence.
        text = text.replacingOccurrences(
            of: #"(?is)<head[^>]*>.*?</head>"#,
            with: "",
            options: .regularExpression
        )
        text = text.replacingOccurrences(
            of: #"(?is)<(script|style)[^>]*>.*?</\1>"#,
            with: "",
            options: .regularExpression
        )
        text = text.replacingOccurrences(
            of: #"(?is)<br\s*/?>"#,
            with: "\n",
            options: .regularExpression
        )
        text = text.replacingOccurrences(
            of: #"(?is)</(p|div|h[1-6]|li|tr)\s*>"#,
            with: "\n",
            options: .regularExpression
        )
        text = text.replacingOccurrences(
            of: #"(?is)<[^>]+>"#,
            with: "",
            options: .regularExpression
        )
        return decodeHTMLEntities(text)
    }

    static func decodeHTMLEntities(_ input: String) -> String {
        var text = input
        text = text.replacingOccurrences(of: "&nbsp;", with: " ")
        text = text.replacingOccurrences(of: "&lt;", with: "<")
        text = text.replacingOccurrences(of: "&gt;", with: ">")
        text = text.replacingOccurrences(of: "&quot;", with: "\"")
        text = text.replacingOccurrences(of: "&apos;", with: "'")
        text = text.replacingOccurrences(of: "&amp;", with: "&")

        guard text.contains("&#") else { return text }
        let regex = try? NSRegularExpression(pattern: #"&#(x?[0-9A-Fa-f]+);"#)
        guard let regex else { return text }
        let nsText = text as NSString
        let matches = regex.matches(in: text, options: [], range: NSRange(location: 0, length: nsText.length))
        for match in matches.reversed() {
            let raw = nsText.substring(with: match.range(at: 1))
            let scalarValue: UInt32?
            if raw.lowercased().hasPrefix("x") {
                scalarValue = UInt32(raw.dropFirst(), radix: 16)
            } else {
                scalarValue = UInt32(raw, radix: 10)
            }
            guard let value = scalarValue,
                  let scalar = Unicode.Scalar(value) else { continue }
            text = (text as NSString).replacingCharacters(in: match.range, with: String(Character(scalar)))
        }
        return text
    }

}

/// Caches content digests by path, size and modification date. Syncs used to
/// re-read and re-hash every upload candidate on each run; a large PDF made
/// that visible even when nothing had changed.
final class FileDigestCache {
    static let shared = FileDigestCache()

    private struct Entry: Codable {
        let size: Int64
        let modified: Int64
        let digest: String
        let usedAt: TimeInterval
    }

    private let lock = NSLock()
    private let queue = DispatchQueue(label: "EasyRead.FileDigestCache", qos: .utility)
    private let fileURL: URL
    private var entries: [String: Entry] = [:]

    private init() {
        let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("IntelReader", isDirectory: true)
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        fileURL = root.appendingPathComponent("file-digests.json")
        if let data = try? Data(contentsOf: fileURL),
           let decoded = try? JSONDecoder().decode([String: Entry].self, from: data) {
            entries = decoded
        }
    }

    func digest(for url: URL) throws -> String {
        let source = url.standardizedFileURL
        let values = try source.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
        let size = Int64(values.fileSize ?? 0)
        let modified = Int64(values.contentModificationDate?.timeIntervalSince1970 ?? 0)
        let key = source.path

        lock.lock()
        if let entry = entries[key], entry.size == size, entry.modified == modified {
            let digest = entry.digest
            lock.unlock()
            return digest
        }
        lock.unlock()

        let digest = try ZenReaderSync.sha256Hex(fileURL: source)
        lock.lock()
        entries[key] = Entry(
            size: size,
            modified: modified,
            digest: digest,
            usedAt: Date().timeIntervalSince1970
        )
        if entries.count > 400 {
            let excess = entries.count - 400
            for item in entries.sorted(by: { $0.value.usedAt < $1.value.usedAt }).prefix(excess) {
                entries.removeValue(forKey: item.key)
            }
        }
        lock.unlock()
        scheduleSave()
        return digest
    }

    private func scheduleSave() {
        queue.async { [weak self] in
            guard let self else { return }
            self.lock.lock()
            let snapshot = self.entries
            self.lock.unlock()
            guard let data = try? JSONEncoder().encode(snapshot) else { return }
            try? data.write(to: self.fileURL, options: .atomic)
        }
    }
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

    private struct CachedTextModel {
        let size: Int64
        let modified: Date
        let model: ZenReaderTextModel
    }

    private var textModelCache: [String: CachedTextModel] = [:]
    private let textModelLock = NSLock()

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
        let client = try ZenReaderWebDAVClient(
            serverURL: trimmedServer,
            username: trimmedUser,
            password: effectivePassword,
            remoteFolder: remoteLayout.folderPath
        )
        do {
            return try client.snapshotNames().count
        } catch ZenReaderSyncError.notFound {
            // Credentials are valid; the progress folder simply has not been created yet.
            return 0
        }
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

    func sync(
        books: [LibraryBook],
        mode: ZenSyncMode = .bidirectional,
        transfer: ZenBookTransfer = .none,
        progress: ((ZenSyncStage) -> Void)? = nil
    ) throws -> (ZenSyncResult, [UUID: ZenProgressUpdate]) {
        let password = try requirePassword()
        let client = try ZenReaderWebDAVClient(
            serverURL: serverURL,
            username: username,
            password: password,
            remoteFolder: remoteLayout.folderPath
        )
        progress?(.checking)
        let latest = try client.latestSnapshotIfExists()
        let isFirstSync = latest == nil
        let latestDate: Date
        var object: [String: Any]
        var files: [[String: Any]]
        if let latest {
            guard var parsed = try JSONSerialization.jsonObject(with: latest.data) as? [String: Any],
                  let parsedFiles = parsed["files"] as? [[String: Any]] else {
                throw ZenReaderSyncError.invalidSnapshot
            }
            parsed["files"] = parsedFiles
            object = parsed
            files = parsedFiles
            latestDate = ZenSnapshotRules.date(fromSnapshotName: latest.name) ?? .distantPast
        } else {
            // A fresh EasyRead folder has no snapshot yet. Build an empty
            // ZenReader-compatible payload so the first download/upload can
            // create one without requiring the phone to sync first.
            object = [
                "app": "readerZen",
                "formatVersion": 1,
                "files": [[String: Any]]()
            ]
            files = []
            latestDate = .distantPast
        }

        let baseObject = object
        let baseFiles = files
        let baseTombstones = object["tombstones"] as? [[String: Any]] ?? []
        // Collect top-level tombstones BEFORE download so download, shelf
        // cleanup and upload candidate selection all share the same rules.
        let tombstones = baseTombstones
        let tombstonedIDs = TombstoneRule.collectTombstones(tombstones)

        var result = ZenSyncResult()
        if let latest {
            result.remoteSnapshot = latest.name
        }
        result.totalRemoteBooks = files.count
        var pulledUpdates: [UUID: ZenProgressUpdate] = [:]
        var pushedUpdates: [UUID: ZenProgressUpdate] = [:]
        var dirty = false
        var pdfPageCounts: [String: Int] = [:]
        // The download phase may already list objects/books; hand that
        // listing to the upload phase instead of asking the server twice.
        var objectNames: [String]?
        let now = Date()
        let pushDate = max(now, latestDate.addingTimeInterval(0.002))

        if transfer.downloadsBooks {
            downloadMissingBooks(
                books: books,
                files: files,
                tombstonedIDs: tombstonedIDs,
                client: client,
                result: &result,
                pdfPageCounts: &pdfPageCounts,
                objectNames: &objectNames,
                progress: progress
            )
        }

        progress?(.preparing)

        var localBooks = books
        var matchIndexByBookID: [UUID: Int] = [:]
        for book in localBooks {
            let localBytes = Self.fileSize(at: book.path)
            if let index = matchIndex(for: book, in: files, localBytes: localBytes) {
                matchIndexByBookID[book.id] = index
            }
        }

        // Legacy records without a persisted objectID can only be matched to a
        // purged entry by looking back at older snapshots where that objectID
        // still had a files entry.
        var purged: [[String: Any]] = []
        let needsPurgedHistory = !tombstonedIDs.isEmpty && localBooks.contains { book in
            book.source == .jianguoyun &&
            ((book.zenObjectID ?? "").trimmingCharacters(in: .whitespacesAndNewlines)).isEmpty &&
            matchIndexByBookID[book.id] == nil
        }
        if needsPurgedHistory, let latestName = latest?.name {
            purged = Self.purgedEntries(
                client: client,
                latestName: latestName,
                latestDate: latestDate,
                tombstonedIDs: tombstonedIDs
            )
        }

        let shelfItems: [ZenShelfCandidate] = localBooks.map { book in
            let objectID = (book.zenObjectID ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let matchIdx = matchIndexByBookID[book.id]
            var legacyPurgedIdx: Int? = nil
            if objectID.isEmpty, book.source == .jianguoyun, matchIdx == nil, !purged.isEmpty {
                var legacyBook = book
                legacyBook.zenObjectID = nil
                legacyPurgedIdx = matchIndex(
                    for: legacyBook,
                    in: purged,
                    localBytes: Self.fileSize(at: book.path)
                )
            }
            let addedMs = Int64((book.addedAt.timeIntervalSince1970 * 1000).rounded())
            return ZenShelfCandidate(
                id: book.id,
                objectID: objectID,
                isCloudShelfBook: book.source == .jianguoyun,
                isCloudCacheMirror: ZenBookCache.contains(book.path),
                matchIndex: matchIdx,
                addedAtMs: addedMs,
                purgedMatchIndex: legacyPurgedIdx
            )
        }

        let removalPlan = ZenSyncPolicy.shelfRemovalPlan(
            items: shelfItems,
            files: files,
            tombstones: tombstones,
            purgedEntries: purged,
            hasSnapshot: latest != nil,
            latestSnapshotDateMs: latestDate > .distantPast
                ? Int64((latestDate.timeIntervalSince1970 * 1000).rounded())
                : 0
        )
        let removedIDSet = Set(removalPlan.removeBookIDs)
        result.removedBookIDs = removalPlan.removeBookIDs
        for (bookID, objectID) in removalPlan.zenObjectIDUpdates {
            result.zenObjectIDByBookID[bookID] = objectID
            if let idx = localBooks.firstIndex(where: { $0.id == bookID }) {
                localBooks[idx].zenObjectID = objectID
            }
        }

        for book in localBooks {
            guard !removedIDSet.contains(book.id),
                  let index = matchIndexByBookID[book.id] else { continue }
            result.matched += 1

            var entry = files[index]
            let remoteDate = Self.dateFromMilliseconds(entry["updatedAt"])
            let remoteUpdatedDate: Date? = {
                guard let ms = Self.parseNumber(entry["updatedAt"]), ms > 0 else { return nil }
                return Date(timeIntervalSince1970: ms / 1000)
            }()
            if result.zenObjectIDByBookID[book.id] == nil,
               let rawOID = entry["objectID"] as? String {
                let trimmedOID = rawOID.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmedOID.isEmpty {
                    result.zenObjectIDByBookID[book.id] = trimmedOID
                }
            }
            // Compare and push the text fraction, never the rendered scroll
            // fraction: the phone measures characters, the WebView measures
            // pixels, and the two drift apart in a long book.
            let localProgress = book.syncedPosition
            let remotePosition = remoteProgress(for: book, entry: entry, pdfPageCounts: &pdfPageCounts)
            let remoteReadText = ((entry["readText"] as? String) ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            // `progress` is the exact percentage the phone shows. Keep it for
            // the shelf label even though `remotePosition` is converted into
            // this Mac's own character/page ratio for opening the book.
            if let zenPercent = Self.parseNumber(entry["progress"]) {
                result.zenProgressByBookID[book.id] = min(max(zenPercent / 100, 0), 1)
            }

            // Shared pure conflict policy: explicit local 0% rewinds with newer
            // timestamps push; never-read untimestamped books stay monotonic.
            let decision = ZenSyncPolicy.progressDecision(
                mode: mode,
                localProgress: localProgress,
                remoteProgress: remotePosition,
                localUpdatedAt: book.progressUpdatedAt,
                remoteUpdatedAt: remoteUpdatedDate
            )

            switch decision {
            case .none:
                continue
            case .pull:
                guard let remotePosition else { continue }
                pulledUpdates[book.id] = ZenProgressUpdate(
                    progress: remotePosition,
                    updatedAt: remoteDate,
                    locatorText: remoteReadText.isEmpty ? nil : remoteReadText
                )
                if abs(remotePosition - localProgress) > 0.0001 {
                    result.pulled += 1
                }
            case .push:
                let payload = positionPayload(for: book, progress: localProgress, pdfPageCounts: &pdfPageCounts)
                if let payload {
                    entry["progress"] = Self.formatPercent(payload.percent)
                    if book.format == "PDF" || book.format == "CBZ" {
                        entry["readPage"] = payload.readPage
                    } else {
                        entry["readChapter"] = payload.readChapter ?? 0
                        entry["readPage"] = payload.readPage
                        if let text = payload.readText, !text.isEmpty {
                            entry["readText"] = text
                        }
                    }
                } else {
                    entry["progress"] = Self.formatPercent(localProgress * 100)
                    if book.format != "PDF" && book.format != "CBZ" {
                        result.positionWarnings += 1
                    }
                }
                entry["updatedAt"] = Self.milliseconds(from: pushDate)
                entry["lastOpenDate"] = Self.milliseconds(from: pushDate)
                entry["isReadOver"] = localProgress >= 0.995 ? 1 : 0
                files[index] = entry
                dirty = true
                result.pushed += 1
                let pushedPercent = min(
                    max((Self.parseNumber(entry["progress"]) ?? (localProgress * 100)) / 100, 0),
                    1
                )
                result.zenProgressByBookID[book.id] = pushedPercent
                // Keep the local position untouched: it is the real place this
                // Mac is reading, and the next open must return to it.
                pushedUpdates[book.id] = ZenProgressUpdate(
                    progress: localProgress,
                    updatedAt: pushDate,
                    fromCloud: false
                )
            }
        }

        if transfer.uploadsBooks {
            uploadMissingBooks(
                books: localBooks.filter { !removedIDSet.contains($0.id) },
                files: &files,
                client: client,
                result: &result,
                now: pushDate,
                pdfPageCounts: &pdfPageCounts,
                knownObjectNames: objectNames,
                tombstonedIDs: tombstonedIDs,
                progress: progress
            )
            if result.uploadedBooks > 0 {
                dirty = true
            }
        }

        // A folder that has never been synced gets its first snapshot even
        // when there is nothing to transfer yet. This creates the selected
        // EasyRead / ZenReader root on the server so a later device can see
        // it without waiting for the first book.
        guard dirty || isFirstSync else {
            return (result, pulledUpdates)
        }

        progress?(.writingSnapshot)
        let mergedLocalTombstones = TombstoneRule.mergeTombstones([
            baseTombstones,
            object["tombstones"] as? [[String: Any]] ?? []
        ])
        object["files"] = files
        object["tombstones"] = mergedLocalTombstones
        object["deviceId"] = deviceID
        if object["app"] == nil { object["app"] = "readerZen" }
        if object["formatVersion"] == nil { object["formatVersion"] = 1 }

        var echoDate = pushDate
        do {
            let published = try publishSnapshotSafely(
                client: client,
                    baseObject: baseObject,
                baseFiles: baseFiles,
                baseTombstones: baseTombstones,
                desiredFiles: files,
                desiredTombstones: mergedLocalTombstones,
                previousSnapshotName: latest?.name
            )
            result.uploadedSnapshot = published.name
            echoDate = published.createdAt
        } catch {
            // Local shelf/position changes still apply; report the publish
            // failure explicitly instead of claiming a snapshot was committed.
            result.manifestWarning = error.localizedDescription
        }

        var updates = pulledUpdates
        for book in localBooks {
            guard pushedUpdates[book.id] != nil else { continue }
            // This echo only advances the local "already known by the cloud"
            // timestamp. It must stay a local update: pretending it came from
            // the cloud would overwrite `textProgress` with the scroll
            // fraction and clear anchors, wiping positions of books that were
            // pushed but never scrolled on this Mac.
            updates[book.id] = ZenProgressUpdate(
                progress: min(max(book.progress, 0), 1),
                updatedAt: echoDate,
                fromCloud: false
            )
        }
        return (result, updates)
    }

    /// Deletes one book from the cloud library by writing a tombstone snapshot
    /// and committing root `manifest.json` via conditional PUT (with 412 rebase).
    ///
    /// Only after the tombstone snapshot is durable AND referenced by the root
    /// manifest do we delete unreferenced blobs under `objects/` (PROTOCOL.md
    /// §4.4). If publishing fails after retries this throws and deletes no
    /// `objects/` files.
    func deleteBook(_ book: LibraryBook) throws -> String? {
        let password = try requirePassword()
        let client = try ZenReaderWebDAVClient(
            serverURL: serverURL,
            username: username,
            password: password,
            remoteFolder: remoteLayout.folderPath
        )
        guard let latest = try client.latestSnapshotIfExists() else { return nil }
        guard let parsedObject = try JSONSerialization.jsonObject(with: latest.data) as? [String: Any],
              let baseFiles = parsedObject["files"] as? [[String: Any]] else {
            throw ZenReaderSyncError.invalidSnapshot
        }
        var object = parsedObject
        var files = baseFiles

        let localBytes = Self.fileSize(at: book.path)
        guard let index = matchIndex(for: book, in: files, localBytes: localBytes) else {
            return nil
        }

        let now = Date()
        let nowMilliseconds = Self.milliseconds(from: now)
        var entry = files[index]
        let objectID = ((entry["objectID"] as? String) ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        entry["isRemove"] = 1
        entry["deleteDate"] = nowMilliseconds
        entry["updatedAt"] = nowMilliseconds
        files[index] = entry
        object["files"] = files

        var tombstones = object["tombstones"] as? [[String: Any]] ?? []
        if !objectID.isEmpty {
            tombstones = TombstoneRule.appendTombstone(
                to: tombstones,
                objectID: objectID,
                deletedAt: Int(nowMilliseconds)
            )
            object["tombstones"] = tombstones
        }

        object["deviceId"] = deviceID
        if object["app"] == nil { object["app"] = "readerZen" }
        if object["formatVersion"] == nil { object["formatVersion"] = 1 }

        let published = try publishSnapshotSafely(
            client: client,
            baseObject: parsedObject,
            baseFiles: baseFiles,
            baseTombstones: parsedObject["tombstones"] as? [[String: Any]] ?? [],
            desiredFiles: files,
            desiredTombstones: tombstones,
            previousSnapshotName: latest.name
        )

        // Tombstone snapshot is committed in root manifest; now clean blobs
        // that no live entry in the committed files array references any more.
        let plan = DeletionRule.resolveDeletions(in: published.files, deleteObjectID: objectID)
        for path in plan.deletedPaths {
            _ = try? client.deleteObject(relativePath: path)
        }
        lastCompletedAt = Date()
        return published.name
    }

    private struct PublishedSnapshot {
        let name: String
        let createdAt: Date
        let files: [[String: Any]]
        let manifest: [String: Any]
    }

    /// Publishes a new immutable snapshot and commits root `manifest.json` with
    /// ETag `If-Match` (or `If-None-Match: *` when root manifest is 404).
    ///
    /// - Each attempt writes a brand-new `snapshots/<UTC yyyyMMdd-HHmmss-SSS-6hex>/`
    ///   directory (never overwriting another device's directory), including
    ///   both `readerzen.json` and `manifest.json`.
    /// - Every `readerzen.json` written gets `dataSha256`/`dataSize` computed from
    ///   `CanonicalJSON` on the final merged payload of that attempt (never raw
    ///   uploaded file bytes).
    /// - HTTP 412 triggers up to 4 attempts: re-GET root manifest, fetch the
    ///   newer snapshot at `dataPath` (checksum-verified), 3-way `rebaseFiles`
    ///   plus `mergeTombstones`, then conditional PUT with backoff 0.3/0.8/1.5 s.
    /// - If a server answers GET 200 with no ETag header, we cannot send
    ///   `If-Match`: we fall back to merging against a fresh read of the root
    ///   manifest and PUTting immediately (degraded protection window is kept
    ///   minimal by merging right before PUT) rather than blocking users.
    private func publishSnapshotSafely(
        client: ZenReaderWebDAVClient,
        baseObject: [String: Any],
        baseFiles: [[String: Any]],
        baseTombstones: [[String: Any]],
        desiredFiles: [[String: Any]],
        desiredTombstones: [[String: Any]],
        previousSnapshotName: String?
    ) throws -> PublishedSnapshot {
        var currentBaseFiles = baseFiles
        var currentBaseObject = baseObject
        var mergedFiles = desiredFiles
        var mergedTombstones = TombstoneRule.mergeTombstones([baseTombstones, desiredTombstones])
        let maxAttempts = 4
        let backoffs: [TimeInterval] = [0.3, 0.8, 1.5]

        for attempt in 0..<maxAttempts {
            if Thread.current.isCancelled { throw CancellationError() }

            let rootResource = try client.getJSONResource(relativePath: "manifest.json")
            let root = rootResource.object ?? [:]
            let latestDataPath = ((root["dataPath"] as? String) ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)

            var latestFiles = currentBaseFiles
            var latestObject = currentBaseObject
            if !latestDataPath.isEmpty,
               let latestName = ZenSnapshotRules.snapshotName(fromDataPath: latestDataPath) {
                let latestData: Data
                do {
                    latestData = try client.verifiedSnapshotData(named: latestName, manifest: root)
                } catch ZenReaderSyncError.notFound {
                    throw ZenReaderSyncError.snapshotMissing
                }
                guard let parsedLatest = (try? JSONSerialization.jsonObject(with: latestData)) as? [String: Any],
                      let parsedFiles = parsedLatest["files"] as? [[String: Any]] else {
                    throw ZenReaderSyncError.invalidSnapshot
                }
                latestObject = parsedLatest
                latestFiles = parsedFiles
            }

            mergedTombstones = TombstoneRule.mergeTombstones([
                mergedTombstones,
                (latestObject["tombstones"] as? [[String: Any]]) ?? []
            ])
            mergedFiles = ZenSyncPolicy.rebaseFiles(
                base: currentBaseFiles,
                desired: mergedFiles,
                latest: latestFiles,
                tombstonesMerged: mergedTombstones
            )
            currentBaseFiles = latestFiles
            currentBaseObject = latestObject

            let stampDate = Date()
            let newName = ZenSnapshotRules.snapshotName(from: stampDate)
            let snapshotRoot = "snapshots/\(newName)"
            let createdMs = Self.milliseconds(from: stampDate)

            var snapshotObject = currentBaseObject
            snapshotObject["files"] = mergedFiles
            snapshotObject["tombstones"] = mergedTombstones
            snapshotObject["deviceId"] = deviceID
            if snapshotObject["app"] == nil { snapshotObject["app"] = "readerZen" }
            if snapshotObject["formatVersion"] == nil { snapshotObject["formatVersion"] = 1 }
            snapshotObject["createdAt"] = createdMs

            guard JSONSerialization.isValidJSONObject(snapshotObject) else {
                throw ZenReaderSyncError.invalidSnapshot
            }
            let readerzenData = try JSONSerialization.data(
                withJSONObject: snapshotObject,
                options: [.prettyPrinted, .sortedKeys]
            )
            let digest = try CanonicalJSON.snapshotDigest(of: snapshotObject)
            let manifest = ZenSnapshotRules.makeManifest(
                files: mergedFiles,
                previousManifest: root,
                snapshotName: newName,
                createdAtMs: createdMs,
                createdAtText: ZenSnapshotRules.manifestDateText(from: stampDate),
                sha256: digest.sha256,
                dataSize: digest.size,
                previousSnapshotName: previousSnapshotName
            )
            let manifestData = try JSONSerialization.data(
                withJSONObject: manifest,
                options: [.prettyPrinted, .sortedKeys]
            )

            // Immutable snapshot files first, then conditional root manifest PUT.
            try client.ensureCollection("snapshots/\(newName)")
            try client.putObject(
                relativePath: "\(snapshotRoot)/readerzen.json",
                data: readerzenData,
                contentType: "application/json; charset=utf-8"
            )
            try client.putObject(
                relativePath: "\(snapshotRoot)/manifest.json",
                data: manifestData,
                contentType: "application/json; charset=utf-8"
            )

            var ifMatch: String?
            var ifNoneMatch: String?
            if let etag = rootResource.etag, !etag.isEmpty {
                ifMatch = etag
            } else if rootResource.status == 404 {
                ifNoneMatch = "*"
            }
            // No ETag on a 200 GET -> degraded path (see method doc): merge just
            // above, PUT immediately without conditional header.

            do {
                try client.putObject(
                    relativePath: "manifest.json",
                    data: manifestData,
                    contentType: "application/json; charset=utf-8",
                    ifMatch: ifMatch,
                    ifNoneMatch: ifNoneMatch
                )
            } catch ZenReaderSyncError.preconditionFailed {
                if attempt == maxAttempts - 1 {
                    throw ZenReaderSyncError.preconditionFailed
                }
                let delay = backoffs[min(attempt, backoffs.count - 1)]
                Thread.sleep(forTimeInterval: delay)
                if Thread.current.isCancelled { throw CancellationError() }
                continue
            }

            // Root manifest committed: historical snapshot GC is best-effort only.
            pruneHistoricalSnapshotsBestEffort(
                client: client,
                committedManifest: manifest,
                justCommittedName: newName,
                previousSnapshotName: previousSnapshotName,
                previousRootSnapshot: root["snapshotRoot"] as? String
            )
            return PublishedSnapshot(
                name: newName,
                createdAt: stampDate,
                files: mergedFiles,
                manifest: manifest
            )
        }
        throw ZenReaderSyncError.conflict
    }

    /// Best-effort cleanup of old unreferenced snapshot folders after root
    /// `manifest.json` commits. Protected folders: everything referenced by the
    /// committed manifest `snapshots` history plus the committed/previous ones.
    /// Only folders older than 7 days with valid snapshot names are removed;
    /// single-folder delete failures are ignored and never fail sync.
    private func pruneHistoricalSnapshotsBestEffort(
        client: ZenReaderWebDAVClient,
        committedManifest: [String: Any],
        justCommittedName: String,
        previousSnapshotName: String?,
        previousRootSnapshot: String?
    ) {
        var protectedNames = Set<String>([justCommittedName])
        if let previousSnapshotName, !previousSnapshotName.isEmpty {
            protectedNames.insert(previousSnapshotName)
        }
        if let previousRootSnapshot, !previousRootSnapshot.isEmpty {
            protectedNames.insert(previousRootSnapshot)
        }
        for item in (committedManifest["snapshots"] as? [[String: Any]]) ?? [] {
            if let root = item["snapshotRoot"] as? String, !root.isEmpty {
                protectedNames.insert(root)
            }
        }
        guard let listed = try? client.snapshotNames() else { return }
        let toPrune = ZenSnapshotRules.snapshotFoldersToPrune(
            listed: listed,
            protected: protectedNames,
            now: Date(),
            maxAge: 7 * 24 * 3600
        )
        for name in toPrune {
            do {
                try client.deleteSnapshotFolder(named: name)
            } catch {
                // Best effort: leaving an old snapshot behind is harmless.
            }
        }
    }

    /// Finds entries in recent older snapshots for objectIDs present in
    /// `tombstonedIDs`, used only to resolve legacy shelf records that predate
    /// persisted `zenObjectID`. Read-only lookup; failures yield empty history.
    private static func purgedEntries(
        client: ZenReaderWebDAVClient,
        latestName: String,
        latestDate: Date,
        tombstonedIDs: [String: Int]
    ) -> [[String: Any]] {
        guard !tombstonedIDs.isEmpty, let names = try? client.snapshotNames() else { return [] }
        var result: [[String: Any]] = []
        var found = Set<String>()
        let latestTime = latestDate > .distantPast ? latestDate.timeIntervalSince1970 : 0
        var examined = 0
        for name in names where examined < 8 {
            if name == latestName { continue }
            let nameDate = ZenSnapshotRules.date(fromSnapshotName: name)
            if latestTime > 0, let nameDate, nameDate.timeIntervalSince1970 > latestTime {
                continue
            }
            examined += 1
            guard let data = try? client.snapshotData(named: name),
                  let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  let entries = object["files"] as? [[String: Any]] else {
                continue
            }
            for entry in entries {
                let oid = ((entry["objectID"] as? String) ?? "")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                guard !oid.isEmpty, tombstonedIDs[oid] != nil, !found.contains(oid) else { continue }
                found.insert(oid)
                result.append(entry)
            }
            if found.count >= tombstonedIDs.count { break }
        }
        return result
    }

    private func remoteProgress(
        for book: LibraryBook,
        entry: [String: Any],
        pdfPageCounts: inout [String: Int]
    ) -> Double? {
        let remotePercent = Self.parseNumber(entry["progress"])
        if book.format == "PDF" || book.format == "CBZ" {
            if let page = Self.parseInteger(entry["readPage"]),
               let count = Self.pageCountForPosition(for: book, cache: &pdfPageCounts), count > 1 {
                return min(max(Double(page) / Double(count - 1), 0), 1)
            }
            if let percent = remotePercent {
                return min(max(percent / 100, 0), 1)
            }
            return nil
        }
        guard let percent = remotePercent else { return nil }
        if percent <= 0 { return 0 }
        if percent >= 100 { return 1 }
        if let model = textModel(for: book),
           let converted = ZenTextLocator.progress(
               fromZenPercent: percent,
               readText: entry["readText"] as? String,
               searchNeighborChapters: ["MOBI", "AZW", "AZW3"].contains(book.format),
               model: model
           ) {
            return converted
        }
        return min(max(percent / 100, 0), 1)
    }

    private static let booksFolder = "objects/books"
    /// Three connections hide WebDAV round-trip latency without flooding
    /// Jianguoyun; more parallel books tend to make its server slower.
    private static let maxConcurrentBookTransfers = 3

    /// Downloads every remote book that is not on this Mac's shelf yet.
    /// The remote progress is imported into the same shelf record at the same time,
    /// so a downloaded book opens exactly where the phone left off.
    private struct PendingBookDownload {
        let entry: [String: Any]
        let objectID: String
        let displayName: String
        let fileType: String
        let webdavPath: String?
        let url: URL
        let needsDownload: Bool
    }

    /// Downloads every remote book that is not on this Mac's shelf yet.
    /// Transfers run a few at a time: WebDAV round-trip latency is the real
    /// cost for normal book sizes, and a serial loop paid it once per book.
    private func downloadMissingBooks(
        books: [LibraryBook],
        files: [[String: Any]],
        tombstonedIDs: [String: Int],
        client: ZenReaderWebDAVClient,
        result: inout ZenSyncResult,
        pdfPageCounts: inout [String: Int],
        objectNames: inout [String]?,
        progress: ((ZenSyncStage) -> Void)? = nil
    ) {
        var matchedIndices: Set<Int> = []
        let shelfPaths = Set(books.map {
            URL(fileURLWithPath: $0.path).standardizedFileURL.path
        })
        for book in books {
            let localBytes = Self.fileSize(at: book.path)
            if let index = matchIndex(for: book, in: files, localBytes: localBytes) {
                matchedIndices.insert(index)
            }
        }

        let supportedFormats = BookImporter.syncExtensions
        var seenObjects: Set<String> = []
        var reservedPaths: Set<String> = []
        var prepared: [PendingBookDownload] = []

        for (index, entry) in files.enumerated() {
            guard !matchedIndices.contains(index) else { continue }
            let objectID = ((entry["objectID"] as? String) ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            let isRemove = Self.parseInteger(entry["isRemove"]) ?? 0
            let updatedAt = Self.parseInteger(entry["updatedAt"]) ?? 0
            guard !ZenSyncPolicy.shouldSkipDownload(
                objectID: objectID,
                updatedAt: updatedAt,
                isRemove: isRemove,
                tombstonedIDs: tombstonedIDs
            ) else { continue }
            guard !objectID.isEmpty, seenObjects.insert(objectID).inserted else { continue }
            let fileType = ((entry["fileType"] as? String) ?? "").lowercased()
            guard supportedFormats.contains(fileType) else {
                result.transferSkipped += 1
                continue
            }
            let displayName = (entry["displayName"] as? String) ?? objectID
            let expectedSize = (entry["fileSize"] as? String) ?? ""

            do {
                let cached = try Self.cachedBookFile(
                    displayName: displayName,
                    fileType: fileType,
                    objectID: objectID,
                    expectedSize: expectedSize,
                    reservedPaths: reservedPaths
                )
                if !cached.exists {
                    reservedPaths.insert(cached.url.standardizedFileURL.path)
                }
                prepared.append(PendingBookDownload(
                    entry: entry,
                    objectID: objectID,
                    displayName: displayName,
                    fileType: fileType,
                    webdavPath: Self.webdavObjectPath(from: entry),
                    url: cached.url,
                    needsDownload: !cached.exists
                ))
            } catch {
                result.transferFailures.append("\(displayName)：\(error.localizedDescription)")
            }
        }

        let downloads = prepared.filter(\.needsDownload)
        if !downloads.isEmpty, objectNames == nil {
            // Only needed by older snapshots that have no extraJSON.webdav.path.
            // A failed listing must not block direct path downloads.
            objectNames = try? client.fileNames(folder: Self.booksFolder)
        }

        var failures: [String: Error] = [:]
        if !downloads.isEmpty {
            let names = objectNames ?? []
            let total = downloads.count
            let failureLock = NSLock()
            let progressLock = NSLock()
            var finished = 0
            let gate = DispatchSemaphore(value: Self.maxConcurrentBookTransfers)
            let group = DispatchGroup()
            let queue = DispatchQueue(
                label: "EasyRead.ZenBookDownloads",
                attributes: .concurrent
            )
            progress?(.downloading(done: 0, total: total))
            for item in downloads {
                gate.wait()
                group.enter()
                let destination = item.url
                queue.async {
                    defer {
                        gate.signal()
                        group.leave()
                    }
                    do {
                        try Self.downloadedObjectFile(
                            client: client,
                            webdavPath: item.webdavPath,
                            objectID: item.objectID,
                            fileType: item.fileType,
                            displayName: item.displayName,
                            names: names,
                            destination: destination
                        )
                    } catch {
                        failureLock.lock()
                        failures[destination.standardizedFileURL.path] = error
                        failureLock.unlock()
                    }
                    progressLock.lock()
                    finished += 1
                    let completed = finished
                    progressLock.unlock()
                    progress?(.downloading(done: completed, total: total))
                }
            }
            group.wait()
        }

        for item in prepared {
            if item.needsDownload,
               let failure = failures[item.url.standardizedFileURL.path] {
                result.transferFailures.append("\(item.displayName)：\(failure.localizedDescription)")
                continue
            }
            // Never import a cloud entry whose file already belongs to a shelf
            // record. Importing would replace that record by path and could
            // reset a newer local position to the cloud's older one.
            guard !shelfPaths.contains(item.url.standardizedFileURL.path) else { continue }
            let entry = item.entry
            let createdDate = Self.dateFromMilliseconds(entry["createDate"])
            var book = LibraryBook(
                id: UUID(),
                path: item.url.path,
                title: item.displayName,
                format: BookImporter.formatName(forExtension: item.fileType),
                author: (entry["author"] as? String) ?? "",
                progress: 0,
                addedAt: createdDate > .distantPast ? createdDate : Date(),
                source: .jianguoyun,
                zenProgress: Self.parseNumber(entry["progress"]).map {
                    min(max($0 / 100, 0), 1)
                },
                zenObjectID: item.objectID
            )
            if let position = remoteProgress(for: book, entry: entry, pdfPageCounts: &pdfPageCounts) {
                book.progress = position
                if book.format != "PDF" {
                    book.textProgress = position
                }
                let updatedAt = Self.dateFromMilliseconds(entry["updatedAt"])
                book.progressUpdatedAt = updatedAt > .distantPast ? updatedAt : nil
                let readText = ((entry["readText"] as? String) ?? "")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                if book.format != "PDF", !readText.isEmpty {
                    // The snapshot carries the sentence at the phone's
                    // position. Remember it so opening this fresh download
                    // lands on that sentence, not on a percentage of the
                    // scroll height.
                    book.zenLocatorText = readText
                    book.zenLocatorAnchor = position
                    book.localTextAnchor = readText
                    book.localTextAnchorProgress = position
                }
            }
            result.downloadedBooks += 1
            result.importedBooks.append(book)
        }
    }

    private static func downloadedObjectFile(
        client: ZenReaderWebDAVClient,
        webdavPath: String?,
        objectID: String,
        fileType: String,
        displayName: String,
        names: [String],
        destination: URL
    ) throws {
        // The phone stores the real content-addressed path in extraJSON.
        // Snapshots written by older EasyRead builds only carry an objectID,
        // so keep those naming candidates as a fallback.
        if let webdavPath {
            do {
                try client.downloadObject(relativePath: webdavPath, to: destination)
                return
            } catch ZenReaderSyncError.notFound {
                // Fall through to the legacy objectID lookup.
            }
        }
        var candidates = [objectID, "\(objectID).\(fileType)", "\(objectID).\(fileType.uppercased())"]
        if displayName.lowercased().hasSuffix(".\(fileType)") {
            candidates.append(displayName)
        } else {
            candidates.append("\(displayName).\(fileType)")
        }
        if let name = candidates.first(where: { names.contains($0) }) {
            try client.downloadObject(folder: Self.booksFolder, name: name, to: destination)
            return
        }
        for name in candidates {
            do {
                try client.downloadObject(folder: Self.booksFolder, name: name, to: destination)
                return
            } catch ZenReaderSyncError.notFound {
                continue
            }
        }
        throw ZenReaderSyncError.notFound
    }

    private static func cachedBookFile(
        displayName: String,
        fileType: String,
        objectID: String,
        expectedSize: String,
        reservedPaths: Set<String> = []
    ) throws -> (url: URL, exists: Bool) {
        try ZenBookCache.ensureDirectory()
        let ext = fileType.lowercased()
        var base = displayName
            .replacingOccurrences(of: "/", with: "-")
            .replacingOccurrences(of: ":", with: "-")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if base.isEmpty { base = objectID }
        if base.count > 120 { base = String(base.prefix(120)) }
        if !base.lowercased().hasSuffix(".\(ext)") {
            base += ".\(ext)"
        }

        let fileManager = FileManager.default
        let directory = ZenBookCache.directoryURL
        let primary = directory.appendingPathComponent(base)
        if fileManager.fileExists(atPath: primary.path) {
            if expectedSize.isEmpty || remoteSizeMatches(expectedSize, localBytes: fileSize(at: primary.path)) {
                return (primary, true)
            }
        } else if !reservedPaths.contains(primary.standardizedFileURL.path) {
            return (primary, false)
        }

        let stem = (base as NSString).deletingPathExtension
        let extensionPart = (base as NSString).pathExtension
        var counter = 2
        while counter < 1000 {
            let numbered = extensionPart.isEmpty ? "\(stem) (\(counter))" : "\(stem) (\(counter)).\(extensionPart)"
            let candidate = directory.appendingPathComponent(numbered)
            if !fileManager.fileExists(atPath: candidate.path) {
                if reservedPaths.contains(candidate.standardizedFileURL.path) {
                    counter += 1
                    continue
                }
                return (candidate, false)
            }
            if expectedSize.isEmpty || remoteSizeMatches(expectedSize, localBytes: fileSize(at: candidate.path)) {
                return (candidate, true)
            }
            counter += 1
        }
        throw ZenReaderSyncError.conflict
    }

    private func uploadCandidates(
        books: [LibraryBook],
        files: [[String: Any]],
        tombstonedIDs: [String: Int]
    ) -> [LibraryBook] {
        books.filter { book in
            guard book.source == .jianguoyun else { return false }
            // Never re-upload a book whose persisted objectID is tombstoned.
            guard !ZenSyncPolicy.shouldExcludeFromUpload(
                objectID: book.zenObjectID,
                tombstonedIDs: tombstonedIDs
            ) else { return false }
            // Only formats shared with the other clients are published.
            guard BookImporter.isPhoneSyncable(format: book.format) else { return false }
            guard !ZenBookCache.contains(book.path) else { return false }
            guard FileManager.default.fileExists(atPath: book.path) else { return false }
            let size = Self.fileSize(at: book.path)
            guard size > 0 else { return false }
            return matchIndex(for: book, in: files, localBytes: size) == nil
        }
    }

    /// Preflight for the single “sync books and positions” confirmation.
    /// The operation itself always re-reads the latest snapshot, so a phone
    /// that synced meanwhile is never overwritten.
    func syncPlan(books: [LibraryBook]) throws -> ZenSyncPlan {
        let password = try requirePassword()
        let client = try ZenReaderWebDAVClient(
            serverURL: serverURL,
            username: username,
            password: password,
            remoteFolder: remoteLayout.folderPath
        )
        let latest = try client.latestSnapshotIfExists()
        let files: [[String: Any]]
        let tombstonedIDs: [String: Int]
        if let latest {
            guard let object = try JSONSerialization.jsonObject(with: latest.data) as? [String: Any],
                  let parsedFiles = object["files"] as? [[String: Any]] else {
                throw ZenReaderSyncError.invalidSnapshot
            }
            files = parsedFiles
            tombstonedIDs = TombstoneRule.collectTombstones(object["tombstones"] as? [[String: Any]] ?? [])
        } else {
            files = []
            tombstonedIDs = [:]
        }

        var plan = ZenSyncPlan()
        var matchedIndices: Set<Int> = []
        for book in books {
            let localBytes = Self.fileSize(at: book.path)
            if let index = matchIndex(for: book, in: files, localBytes: localBytes) {
                matchedIndices.insert(index)
                plan.matched += 1
            }
        }

        let supportedFormats = BookImporter.syncExtensions
        var seenObjects: Set<String> = []
        for (index, entry) in files.enumerated() {
            guard !matchedIndices.contains(index) else { continue }
            let objectID = ((entry["objectID"] as? String) ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            guard !ZenSyncPolicy.shouldSkipDownload(
                objectID: objectID,
                updatedAt: Self.parseInteger(entry["updatedAt"]) ?? 0,
                isRemove: Self.parseInteger(entry["isRemove"]) ?? 0,
                tombstonedIDs: tombstonedIDs
            ) else { continue }
            guard !objectID.isEmpty, seenObjects.insert(objectID).inserted else { continue }
            let fileType = ((entry["fileType"] as? String) ?? "").lowercased()
            guard supportedFormats.contains(fileType) else {
                plan.transferSkipped += 1
                continue
            }
            plan.downloadCount += 1
            plan.downloadTitles.append((entry["displayName"] as? String) ?? objectID)
        }

        let candidates = uploadCandidates(books: books, files: files, tombstonedIDs: tombstonedIDs)
        plan.uploadCount = candidates.count
        plan.uploadBytes = candidates.reduce(Int64(0)) { $0 + Self.fileSize(at: $1.path) }
        plan.uploadTitles = candidates.map(\.title)
        return plan
    }

    /// Uploads books that exist only on this Mac, adding their current reading
    /// position to the new snapshot entry in the same operation.
    private struct PendingBookUpload {
        let book: LibraryBook
        let size: Int64
        let digest: String
        let remoteName: String
        let objectID: String
    }

    private func uploadMissingBooks(
        books: [LibraryBook],
        files: inout [[String: Any]],
        client: ZenReaderWebDAVClient,
        result: inout ZenSyncResult,
        now: Date,
        pdfPageCounts: inout [String: Int],
        knownObjectNames: [String]?,
        tombstonedIDs: [String: Int],
        progress: ((ZenSyncStage) -> Void)? = nil
    ) {
        let candidates = uploadCandidates(books: books, files: files, tombstonedIDs: tombstonedIDs)
        guard !candidates.isEmpty else { return }
        var existingNames: Set<String>
        do {
            if let knownObjectNames {
                // Reuse the listing from the download phase of this sync.
                existingNames = Set(knownObjectNames)
            } else if let names = try client.fileNamesIfExists(folder: Self.booksFolder) {
                existingNames = Set(names)
            } else {
                try client.ensureCollection(Self.booksFolder)
                existingNames = []
            }
        } catch {
            result.transferFailures.append(error.localizedDescription)
            return
        }
        let accountKey = webdavAccountKey()

        var prepared: [PendingBookUpload] = []
        for book in candidates {
            let size = Self.fileSize(at: book.path)
            guard size > 0 else { continue }
            do {
                // Hash by streaming the file so a large PDF never has to be
                // held in memory just to name its content-addressed object.
                let digest = try FileDigestCache.shared.digest(
                    for: URL(fileURLWithPath: book.path)
                )
                prepared.append(PendingBookUpload(
                    book: book,
                    size: size,
                    digest: digest,
                    remoteName: "\(digest).\(book.format.lowercased())",
                    objectID: UUID().uuidString.lowercased()
                ))
            } catch {
                result.transferFailures.append("\(book.title)：\(error.localizedDescription)")
            }
        }
        guard !prepared.isEmpty else { return }

        var failures: [String: Error] = [:]
        let failureLock = NSLock()
        let progressLock = NSLock()
        var finished = 0
        let gate = DispatchSemaphore(value: Self.maxConcurrentBookTransfers)
        let group = DispatchGroup()
        let queue = DispatchQueue(
            label: "EasyRead.ZenBookUploads",
            attributes: .concurrent
        )
        var queuedNames: Set<String> = []
        var queued: [(name: String, fileURL: URL)] = []
        for item in prepared {
            guard !existingNames.contains(item.remoteName),
                  queuedNames.insert(item.remoteName).inserted else { continue }
            queued.append((item.remoteName, URL(fileURLWithPath: item.book.path)))
        }
        let total = queued.count
        if total > 0 {
            progress?(.uploading(done: 0, total: total))
        }
        for item in queued {
            gate.wait()
            group.enter()
            queue.async {
                defer {
                    gate.signal()
                    group.leave()
                }
                do {
                    try client.putObject(
                        folder: Self.booksFolder,
                        name: item.name,
                        fileURL: item.fileURL
                    )
                } catch {
                    failureLock.lock()
                    failures[item.name] = error
                    failureLock.unlock()
                }
                progressLock.lock()
                finished += 1
                let completed = finished
                progressLock.unlock()
                progress?(.uploading(done: completed, total: total))
            }
        }
        group.wait()

        var reportedFailures: Set<String> = []
        for item in prepared {
            let available = existingNames.contains(item.remoteName)
                || (queuedNames.contains(item.remoteName) && failures[item.remoteName] == nil)
            guard available else {
                if let failure = failures[item.remoteName],
                   reportedFailures.insert(item.remoteName).inserted {
                    result.transferFailures.append(
                        "\(item.book.title)：\(failure.localizedDescription)"
                    )
                }
                continue
            }
            files.append(uploadedEntry(
                for: item.book,
                objectID: item.objectID,
                fileSize: item.size,
                sha256: item.digest,
                remoteName: item.remoteName,
                accountKey: accountKey,
                now: now,
                pdfPageCounts: &pdfPageCounts
            ))
            result.uploadedBooks += 1
            result.zenObjectIDByBookID[item.book.id] = item.objectID
        }
    }

    private func uploadedEntry(
        for book: LibraryBook,
        objectID: String,
        fileSize size: Int64,
        sha256: String,
        remoteName: String,
        accountKey: String,
        now: Date,
        pdfPageCounts: inout [String: Int]
    ) -> [String: Any] {
        let progress = book.syncedPosition
        let payload = positionPayload(for: book, progress: progress, pdfPageCounts: &pdfPageCounts)
        let percent = payload?.percent ?? progress * 100
        var displayName = book.title
        if !book.author.isEmpty,
           !Self.normalizeName(book.title).contains(Self.normalizeName(book.author)) {
            displayName += " (\(book.author))"
        }
        let created = Self.milliseconds(from: book.addedAt)
        let syncedAt = Self.milliseconds(from: now)
        let extra: [String: Any] = [
            "schemaVersion": 1,
            "webdav": [
                "accountKey": accountKey,
                "path": "objects/books/\(remoteName)",
                "sha256": sha256,
                "syncedAt": syncedAt
            ]
        ]
        let extraData = (try? JSONSerialization.data(withJSONObject: extra)) ?? Data()
        let extraJSON = String(data: extraData, encoding: .utf8) ?? ""
        var entry: [String: Any] = [
            "author": book.author,
            "createDate": created,
            "displayName": displayName,
            "extraJSON": extraJSON,
            "fileSize": "\(size)",
            "fileType": book.format.lowercased(),
            "fromType": "",
            "isLock": 0,
            "isReadOver": progress >= 0.995 ? 1 : 0,
            "isRemove": 0,
            "isTop": 0,
            "lastOpenDate": syncedAt,
            "objectID": objectID,
            "parentId": "",
            "picModel": 0,
            "pinYinName": Self.normalizeName(displayName),
            "progress": Self.formatPercent(percent),
            "readChapter": payload?.readChapter ?? 0,
            "readPage": payload?.readPage ?? 0,
            "score": 0,
            "updatedAt": Self.milliseconds(from: now)
        ]
        if let text = payload?.readText, !text.isEmpty {
            entry["readText"] = text
        }
        return entry
    }

    private func matchIndex(for book: LibraryBook, in files: [[String: Any]], localBytes: Int64) -> Int? {
        let format = BookImporter.formatName(forExtension: book.format).lowercased()
        let bookObjectID = (book.zenObjectID ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        var candidates: [(index: Int, score: Int, removed: Bool, updatedAt: Int)] = []
        for (index, entry) in files.enumerated() {
            let rawFormat = (entry["fileType"] as? String) ?? ""
            let entryFormat = BookImporter.formatName(forExtension: rawFormat).lowercased()
            guard entryFormat == format else { continue }
            let displayName = (entry["displayName"] as? String) ?? ""
            let nameScore = Self.nameScore(local: book.title, remote: displayName)
            // The phone stores raw byte counts ("266656"); older snapshots and
            // mock fixtures may use a formatted size ("260.41 KB").
            let sizeMatches = Self.remoteSizeMatches(entry["fileSize"], localBytes: localBytes)
            let idMatches = !bookObjectID.isEmpty &&
                ((entry["objectID"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines) == bookObjectID)
            guard nameScore > 0 || sizeMatches || idMatches else { continue }
            var score = 10 + nameScore
            if sizeMatches { score += 25 }
            if idMatches { score += 100 }
            if Self.authorMatches(local: book.author, remote: (entry["author"] as? String) ?? "") {
                score += 8
            }
            candidates.append((
                index,
                score,
                (Self.parseInteger(entry["isRemove"]) ?? 0) != 0,
                Self.parseInteger(entry["updatedAt"]) ?? 0
            ))
        }
        guard let bestScore = candidates.map(\.score).max(), bestScore >= 30 else {
            return nil
        }
        let top = candidates.filter { $0.score == bestScore }
        // ZenReader keeps a removed duplicate behind for some books (the same
        // name/size as the live entry, only `isRemove = 1`). A strict
        // "exactly one best candidate" rule made such books unmatchable: their
        // positions were never uploaded, and the download phase re-imported
        // them as "missing", replacing the shelf record with the older cloud
        // position. Prefer the live entry, then the most recently updated one.
        if let live = top.filter({ !$0.removed }).max(by: { $0.updatedAt < $1.updatedAt }) {
            return live.index
        }
        return top.max(by: { $0.updatedAt < $1.updatedAt })?.index
    }

    private static func remoteSizeMatches(_ remoteValue: Any?, localBytes: Int64) -> Bool {
        guard localBytes > 0 else { return false }
        if let number = remoteValue as? NSNumber {
            return number.int64Value == localBytes
        }
        guard let string = remoteValue as? String else { return false }
        let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }
        if let bytes = Int64(trimmed) {
            return bytes == localBytes
        }
        return trimmed == formatFileSize(localBytes)
    }

    /// The phone records both the local database object ID and the real
    /// content-addressed path inside `extraJSON`; the path is what the object
    /// store can be downloaded by.


    private static func webdavInfo(from entry: [String: Any]) -> (path: String, sha256: String?)? {
        let payload: [String: Any]?
        if let raw = entry["extraJSON"] as? String {
            payload = (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any]
        } else {
            payload = entry["extraJSON"] as? [String: Any]
        }
        guard let webdav = payload?["webdav"] as? [String: Any],
              let path = webdav["path"] as? String else { return nil }
        let trimmed = path.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.hasPrefix("objects/"), !trimmed.contains("..") else { return nil }
        return (trimmed, (webdav["sha256"] as? String))
    }

    private static func webdavObjectPath(from entry: [String: Any]) -> String? {
        webdavInfo(from: entry)?.path
    }

    private static func rawByteSize(_ value: Any?) -> Int64? {
        if let number = value as? NSNumber { return number.int64Value }
        guard let string = value as? String else { return nil }
        return Int64(string.trimmingCharacters(in: .whitespacesAndNewlines))
    }

    private static func sha256Hex(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    static func sha256Hex(fileURL: URL) throws -> String {
        let handle = try FileHandle(forReadingFrom: fileURL)
        defer { try? handle.close() }
        var hasher = SHA256()
        while true {
            let chunk = handle.readData(ofLength: 1 << 20)
            if chunk.isEmpty { break }
            hasher.update(data: chunk)
        }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    /// The iPhone app hashes "<server with trailing slash>|<account>" and
    /// stores the result in `extraJSON.webdav.accountKey`.
    private func webdavAccountKey() -> String {
        var server = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
        while server.hasSuffix("/") { server.removeLast() }
        server += "/"
        let user = username.trimmingCharacters(in: .whitespacesAndNewlines)
        return Self.sha256Hex(Data("\(server)|\(user)".utf8))
    }

    private static func nameScore(local: String, remote: String) -> Int {
        let a = normalizeName(local)
        let b = normalizeName(remote)
        guard !b.isEmpty else { return 0 }
        if a == b { return 60 }
        if b.count >= 4, a.hasPrefix(b) || b.hasPrefix(a) { return 45 }
        if b.count >= 4, a.contains(b) || b.contains(a) { return 35 }
        return 0
    }

    private static func authorMatches(local: String, remote: String) -> Bool {
        let a = normalizeName(local)
        let b = normalizeName(remote)
        guard !a.isEmpty, !b.isEmpty else { return false }
        return a.contains(b) || b.contains(a)
    }

    private static func normalizeName(_ value: String) -> String {
        value
            .replacingOccurrences(of: "\u{3000}", with: "")
            .replacingOccurrences(of: " ", with: "")
            .replacingOccurrences(of: "（", with: "(")
            .replacingOccurrences(of: "）", with: ")")
            .replacingOccurrences(of: "：", with: ":")
            .replacingOccurrences(of: "　", with: "")
            .lowercased()
    }

    private static func fileSize(at path: String) -> Int64 {
        let attributes = try? FileManager.default.attributesOfItem(atPath: path)
        return (attributes?[.size] as? NSNumber)?.int64Value ?? 0
    }

    private static func formatFileSize(_ bytes: Int64) -> String {
        guard bytes > 0 else { return "" }
        let value = Double(bytes)
        if value >= 1024 * 1024 * 1024 {
            return String(format: "%.2f GB", locale: Locale(identifier: "en_US_POSIX"), value / (1024 * 1024 * 1024))
        }
        if value >= 1024 * 1024 {
            return String(format: "%.2f MB", locale: Locale(identifier: "en_US_POSIX"), value / (1024 * 1024))
        }
        if value >= 1024 {
            return String(format: "%.2f KB", locale: Locale(identifier: "en_US_POSIX"), value / 1024)
        }
        return "\(bytes) B"
    }

    private static func parseNumber(_ value: Any?) -> Double? {
        if let number = value as? NSNumber { return number.doubleValue }
        if let string = value as? String {
            let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { return nil }
            return Double(trimmed)
        }
        return nil
    }

    private static func parseInteger(_ value: Any?) -> Int? {
        if let number = value as? NSNumber { return number.intValue }
        if let string = value as? String { return Int(string) }
        return nil
    }

    private static func dateFromMilliseconds(_ value: Any?) -> Date {
        let milliseconds = parseNumber(value) ?? 0
        guard milliseconds > 0 else { return .distantPast }
        return Date(timeIntervalSince1970: milliseconds / 1000)
    }

    private static func milliseconds(from date: Date) -> Int64 {
        Int64((date.timeIntervalSince1970 * 1000).rounded())
    }

    private static func formatPercent(_ value: Double) -> String {
        let clamped = min(max(value, 0), 100)
        return "\(clamped)"
    }

    /// Single production progress payload path, backed by
    /// `ZenPositionRules.positionPayload` (shared with vector tests) with Mac's
    /// `localTextAnchor` priority ahead of `zenLocatorText` / `locatorText`.
    private func positionPayload(
        for book: LibraryBook,
        progress: Double,
        pdfPageCounts: inout [String: Int]
    ) -> ZenPositionPayload? {
        var input: [String: Any] = [
            "format": book.format,
            "progress": progress,
            "locatorText": book.zenLocatorText ?? "",
            "locatorProgress": book.zenLocatorAnchor ?? -1
        ]
        let positionModel: ZenPositionModel?
        if book.format == "PDF" || book.format == "CBZ" {
            input["pageCount"] = Self.pageCountForPosition(for: book, cache: &pdfPageCounts) ?? 0
            positionModel = nil
        } else {
            guard let model = textModel(for: book) else { return nil }
            positionModel = ZenTextLocator.positionModel(model)
        }
        guard let result = ZenPositionRules.positionPayload(
            input: input,
            model: positionModel,
            localTextAnchor: book.localTextAnchor,
            localTextAnchorProgress: book.localTextAnchorProgress
        ) else {
            return nil
        }
        return ZenPositionPayload(
            percent: result.percent,
            readPage: result.readPage,
            readChapter: (book.format == "PDF" || book.format == "CBZ") ? nil : result.readChapter,
            readText: result.readText
        )
    }

    private static func pageCountForPosition(for book: LibraryBook, cache: inout [String: Int]) -> Int? {
        if book.format == "CBZ" {
            if let cached = cache[book.path] { return cached }
            let url = URL(fileURLWithPath: book.path)
            guard let names = try? ComicRenderer.pageNames(from: url) else { return nil }
            cache[book.path] = names.count
            return names.count
        }
        return pdfPageCount(for: book, cache: &cache)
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

    private func textModel(for book: LibraryBook) -> ZenReaderTextModel? {
        let attributes = try? FileManager.default.attributesOfItem(atPath: book.path)
        let size = (attributes?[.size] as? NSNumber)?.int64Value ?? 0
        let modified = (attributes?[.modificationDate] as? Date) ?? .distantPast
        textModelLock.lock()
        if let cached = textModelCache[book.path],
           cached.size == size,
           cached.modified == modified {
            let model = cached.model
            textModelLock.unlock()
            return model
        }
        textModelLock.unlock()

        let sourceURL = URL(fileURLWithPath: book.path)
        if let stored = ZenTextModelStore.load(for: sourceURL) {
            storeTextModel(stored, path: book.path, size: size, modified: modified)
            return stored
        }
        guard let model = ZenTextLocator.model(for: book) else { return nil }
        ZenTextModelStore.store(model, for: sourceURL)
        storeTextModel(model, path: book.path, size: size, modified: modified)
        return model
    }

    /// Builds the table of contents for the reader. Text books reuse the same
    /// cached chapter table as sync, so repeated opens are cheap.
    func chapters(for book: LibraryBook) -> [ReaderChapter] {
        switch book.format {
        case "PDF":
            return Self.pdfChapters(for: book)
        case "MD":
            return Self.markdownChapters(for: book)
        case "FB2":
            return (try? FB2Renderer.chapters(for: URL(fileURLWithPath: book.path))) ?? []
        case "CBZ":
            return (try? ComicRenderer.chapters(for: URL(fileURLWithPath: book.path))) ?? []
        case "RTF":
            return (try? RTFRenderer.chapters(for: URL(fileURLWithPath: book.path))) ?? []
        case "DOCX":
            return (try? DOCXRenderer.chapters(for: URL(fileURLWithPath: book.path))) ?? []
        case "EPUB", "MOBI", "AZW", "AZW3":
            let model = textModel(for: book)
            // Prefer the book's own navigation tree. Collections expose one
            // top-level group per included book there, which is what lets the
            // contents popover fold the volumes that are not being read.
            let nav: [ReaderChapter]
            if book.format == "EPUB" {
                nav = Self.epubNavChapters(for: book, model: model)
            } else {
                nav = Self.mobiNavChapters(for: book, model: model)
            }
            if !nav.isEmpty { return nav }
            guard let model else { return [] }
            return Self.textChapters(from: model)
        default:
            guard let model = textModel(for: book) else { return [] }
            return Self.textChapters(from: model)
        }
    }

    /// Builds the nested table of contents from an EPUB NCX file or EPUB 3
    /// navigation document. Href fragments become anchors in the merged
    /// reader page; entries without a fragment fall back to the character
    /// progress of their spine document.
    private static func epubNavChapters(
        for book: LibraryBook,
        model: ZenReaderTextModel?
    ) -> [ReaderChapter] {
        let url = URL(fileURLWithPath: book.path)
        let parsedPackage: (
            manifest: [String: String],
            spine: [String],
            properties: [String: String],
            mediaTypes: [String: String],
            spineTOC: String?
        )
        let opfDirectory: String
        let readData: (String) -> Data?
        if BookImporter.isEPUBPackage(at: url) {
            guard let containerData = try? Data(
                    contentsOf: url.appendingPathComponent("META-INF/container.xml")
                  ),
                  let rootFilePath = BookImporter.epubContainerRootFilePath(from: containerData),
                  let opfData = try? Data(contentsOf: url.appendingPathComponent(rootFilePath)),
                  let package = BookImporter.epubPackage(from: opfData) else {
                return []
            }
            parsedPackage = package
            opfDirectory = (rootFilePath as NSString).deletingLastPathComponent
            readData = { path in try? Data(contentsOf: url.appendingPathComponent(path)) }
        } else {
            guard let archive = try? ZipArchive(url: url),
                  let containerData = try? archive.contents(of: "META-INF/container.xml"),
                  let rootFilePath = BookImporter.epubContainerRootFilePath(from: containerData),
                  let opfData = try? archive.contents(of: rootFilePath),
                  let package = BookImporter.epubPackage(from: opfData) else {
                return []
            }
            parsedPackage = package
            opfDirectory = (rootFilePath as NSString).deletingLastPathComponent
            readData = { path in try? archive.contents(of: path) }
        }

        // Prefer the EPUB 3 navigation document, then the NCX declared by the
        // spine, then any NCX in the manifest.
        var navHref: String?
        var prefersHTMLNav = false
        if let id = parsedPackage.manifest.keys.first(where: { id in
            (parsedPackage.properties[id] ?? "")
                .split(whereSeparator: { $0 == " " || $0 == "\t" })
                .contains("nav")
        }) {
            navHref = parsedPackage.manifest[id]
            prefersHTMLNav = true
        }
        if navHref == nil, let tocID = parsedPackage.spineTOC {
            navHref = parsedPackage.manifest[tocID]
        }
        if navHref == nil,
           let ncxID = parsedPackage.mediaTypes.first(where: {
               $0.value.lowercased() == "application/x-dtbncx+xml"
           })?.key {
            navHref = parsedPackage.manifest[ncxID]
        }
        guard let navHref, !navHref.isEmpty else { return [] }

        func archivePath(for href: String, relativeTo baseDirectory: String) -> String {
            var value = href.removingPercentEncoding ?? href
            if let hash = value.firstIndex(of: "#") {
                value = String(value[..<hash])
            }
            if let query = value.firstIndex(of: "?") {
                value = String(value[..<query])
            }
            if value.hasPrefix("/") {
                value.removeFirst()
            } else if !baseDirectory.isEmpty {
                value = baseDirectory + "/" + value
            }
            return BookImporter.normalizedEPUBPath(value)
        }

        let navPath = archivePath(for: navHref, relativeTo: opfDirectory)
        guard let navData = readData(navPath) else { return [] }
        let navDirectory = (navPath as NSString).deletingLastPathComponent
        let isHTMLNav = prefersHTMLNav || ["html", "xhtml", "htm"].contains(
            (navPath as NSString).pathExtension.lowercased()
        )

        var roots: [EPUBNavNode] = []
        if isHTMLNav {
            let parser = EPUBHTMLNavParser()
            let xml = XMLParser(data: navData)
            xml.delegate = parser
            _ = xml.parse()
            roots = parser.roots
        }
        if roots.isEmpty {
            let parser = EPUBNCXParser()
            let xml = XMLParser(data: navData)
            xml.delegate = parser
            _ = xml.parse()
            roots = parser.roots
        }
        guard !roots.isEmpty else { return [] }

        var spineIndexByPath: [String: Int] = [:]
        for (index, idref) in parsedPackage.spine.enumerated() {
            guard let href = parsedPackage.manifest[idref] else { continue }
            let path = archivePath(for: href, relativeTo: opfDirectory)
            if spineIndexByPath[path] == nil {
                spineIndexByPath[path] = index
            }
        }
        let totalLength = model?.totalLength ?? 0

        func progress(forSpineIndex index: Int) -> Double? {
            guard let model, totalLength > 0,
                  index >= 0, index < model.chapters.count else { return nil }
            return min(
                max(Double(model.chapters[index].start) / Double(totalLength), 0),
                1
            )
        }

        func convert(_ nodes: [EPUBNavNode]) -> [ReaderChapter] {
            nodes.compactMap { node in
                let title = node.title.trimmingCharacters(in: .whitespacesAndNewlines)
                let children = convert(node.children)
                guard !title.isEmpty || !children.isEmpty else { return nil }
                var anchorID: String?
                var progressValue: Double?
                if let href = node.href, !href.isEmpty {
                    var target = href
                    if let hash = href.firstIndex(of: "#") {
                        let fragment = String(href[href.index(after: hash)...])
                        target = String(href[..<hash])
                        if !fragment.isEmpty {
                            anchorID = fragment.removingPercentEncoding ?? fragment
                        }
                    }
                    if !target.isEmpty {
                        let path = archivePath(for: target, relativeTo: navDirectory)
                        if let index = spineIndexByPath[path] {
                            progressValue = progress(forSpineIndex: index)
                        }
                    }
                }
                let resolvedTitle = title.isEmpty
                    ? (children.first?.title ?? L("未命名章节", "Untitled chapter"))
                    : title
                return ReaderChapter(
                    title: resolvedTitle,
                    progress: progressValue,
                    anchorID: anchorID,
                    pageIndex: nil,
                    level: 0,
                    locatorText: nil,
                    children: children
                )
            }
        }
        return convert(roots)
    }

    /// Builds a nested table of contents from the HTML table-of-contents page
    /// of a MOBI/AZW book. Mobipocket collections put one book per top-level
    /// paragraph and their chapters in nested `<blockquote>` blocks, all
    /// linked to exact `filepos` anchors.
    private static func mobiNavChapters(
        for book: LibraryBook,
        model: ZenReaderTextModel?
    ) -> [ReaderChapter] {
        let url = URL(fileURLWithPath: book.path)
        guard let mobi = try? MOBIParser.parseTextOnly(url: url), !mobi.parts.isEmpty,
              let tocIndex = mobiTOCPartIndex(in: mobi.parts) else {
            return []
        }
        let tocHTML = mobi.parts[tocIndex]
        guard let regex = try? NSRegularExpression(
            pattern: #"(?is)<(/?)(blockquote)\b[^>]*>|<a\b[^>]*?href\s*=\s*["']#(filepos\d+)["'][^>]*>(.*?)</a>"#
        ) else { return [] }

        let nsTOC = tocHTML as NSString
        let matches = regex.matches(in: tocHTML, range: NSRange(location: 0, length: nsTOC.length))
        var roots: [EPUBNavNode] = []
        var stack: [EPUBNavNode?] = []
        var depth = 0
        var linkedAnchors = Set<String>()
        for match in matches {
            if match.range(at: 2).location != NSNotFound {
                let closing = nsTOC.substring(with: match.range(at: 1)) == "/"
                depth = closing ? max(0, depth - 1) : depth + 1
                continue
            }
            guard match.range(at: 3).location != NSNotFound,
                  match.range(at: 4).location != NSNotFound else { continue }
            let anchor = nsTOC.substring(with: match.range(at: 3))
            let title = mobiNavTitle(nsTOC.substring(with: match.range(at: 4)))
            guard !title.isEmpty else { continue }
            linkedAnchors.insert(anchor)
            let node = EPUBNavNode(title: title, href: "#\(anchor)")
            var parent: EPUBNavNode?
            var parentDepth = depth - 1
            while parentDepth >= 0 {
                if parentDepth < stack.count, let candidate = stack[parentDepth] {
                    parent = candidate
                    break
                }
                parentDepth -= 1
            }
            if let parent {
                parent.children.append(node)
            } else {
                roots.append(node)
            }
            while stack.count <= depth { stack.append(nil) }
            stack[depth] = node
            if stack.count > depth + 1 {
                stack.removeSubrange((depth + 1)...)
            }
        }
        guard !roots.isEmpty else { return [] }

        var anchorProgress: [String: Double] = [:]
        if !linkedAnchors.isEmpty,
           let partStarts = ZenTextLocator.mobiPartStarts(at: url),
           partStarts.totalLength > 0,
           let anchorRegex = try? NSRegularExpression(
               pattern: #"(?i)<a\b[^>]*\bid\s*=\s*["'](filepos\d+)["'][^>]*>"#
           ) {
            for (index, part) in mobi.parts.enumerated() {
                guard partStarts.starts.indices.contains(index),
                      let partStart = partStarts.starts[index] else { continue }
                let nsPart = part as NSString
                let anchorMatches = anchorRegex.matches(
                    in: part,
                    range: NSRange(location: 0, length: nsPart.length)
                )
                for match in anchorMatches {
                    let name = nsPart.substring(with: match.range(at: 1))
                    guard linkedAnchors.contains(name), anchorProgress[name] == nil else { continue }
                    let prefix = nsPart.substring(to: match.range.location)
                    let offset = (ZenTextLocator.plainText(fromHTML: prefix) as NSString).length
                    let value = Double(partStart + offset) / Double(partStarts.totalLength)
                    anchorProgress[name] = min(max(value, 0), 1)
                }
            }
        }

        func convert(_ nodes: [EPUBNavNode]) -> [ReaderChapter] {
            nodes.map { node in
                let anchor = node.href.flatMap { href -> String? in
                    href.hasPrefix("#") ? String(href.dropFirst()) : nil
                }
                return ReaderChapter(
                    title: node.title,
                    progress: anchor.flatMap { anchorProgress[$0] },
                    anchorID: anchor,
                    pageIndex: nil,
                    level: 0,
                    locatorText: nil,
                    children: convert(node.children)
                )
            }
        }
        return convert(roots)
    }

    /// Locates the table-of-contents document in a decoded MOBI. The guide's
    /// `type="toc"` reference is authoritative; without one, the part with
    /// the most `filepos` links is used so a chapter's previous/next links
    /// are not mistaken for contents.
    private static func mobiTOCPartIndex(in parts: [String]) -> Int? {
        let linkRegex = try? NSRegularExpression(
            pattern: #"(?i)href\s*=\s*["']#filepos\d+["']"#
        )
        func linkCount(_ text: String) -> Int {
            guard let linkRegex else { return 0 }
            let ns = text as NSString
            return linkRegex.matches(in: text, range: NSRange(location: 0, length: ns.length)).count
        }
        func partContaining(anchor: String) -> Int? {
            let doubleQuoted = "id=\"\(anchor)\""
            let singleQuoted = "id='\(anchor)'"
            for (index, part) in parts.enumerated() {
                if part.contains(doubleQuoted) || part.contains(singleQuoted) {
                    return index
                }
            }
            return nil
        }

        let referenceRegex = try? NSRegularExpression(
            pattern: #"(?is)<reference\b[^>]*\btype\s*=\s*["']toc["'][^>]*>"#
        )
        let hrefRegex = try? NSRegularExpression(
            pattern: #"(?i)\bhref\s*=\s*["']#(filepos\d+)["']"#
        )
        if let referenceRegex, let hrefRegex {
            for part in parts {
                let nsPart = part as NSString
                let references = referenceRegex.matches(
                    in: part,
                    range: NSRange(location: 0, length: nsPart.length)
                )
                for reference in references {
                    let tag = nsPart.substring(with: reference.range)
                    let nsTag = tag as NSString
                    guard let href = hrefRegex.firstMatch(
                            in: tag,
                            range: NSRange(location: 0, length: nsTag.length)
                          ) else { continue }
                    let anchor = nsTag.substring(with: href.range(at: 1))
                    if let index = partContaining(anchor: anchor), linkCount(parts[index]) >= 4 {
                        return index
                    }
                }
            }
        }

        var best: (index: Int, count: Int)?
        for (index, part) in parts.enumerated() {
            let count = linkCount(part)
            guard count >= 8 else { continue }
            if best == nil || count > best!.count {
                best = (index, count)
            }
        }
        return best?.index
    }

    private static func mobiNavTitle(_ html: String) -> String {
        var text = html.replacingOccurrences(
            of: #"(?is)<[^>]+>"#,
            with: "",
            options: .regularExpression
        )
        text = ZenTextLocator.decodeHTMLEntities(text)
        text = text.replacingOccurrences(
            of: #"[\t\r\n ]+"#,
            with: " ",
            options: .regularExpression
        )
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func textChapters(from model: ZenReaderTextModel) -> [ReaderChapter] {
        guard model.totalLength > 0, !model.chapters.isEmpty else { return [] }
        return model.chapters.enumerated().map { index, chapter in
            let progress = min(
                max(Double(chapter.start) / Double(model.totalLength), 0),
                1
            )
            let fullText = (chapter.text as String)
                .replacingOccurrences(of: "\r\n", with: "\n")
                .replacingOccurrences(of: "\r", with: "\n")
            let firstLine = fullText
                .split(separator: "\n", omittingEmptySubsequences: false)
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .first { !$0.isEmpty } ?? ""
            return ReaderChapter(
                title: chapterTitle(from: fullText, index: index),
                progress: progress,
                anchorID: nil,
                pageIndex: nil,
                level: 0,
                locatorText: firstLine.count > 0 && firstLine.count <= 60 ? firstLine : nil
            )
        }
    }

    private static func chapterTitle(from text: String, index: Int) -> String {
        let normalized = text
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        for line in normalized.split(separator: "\n", omittingEmptySubsequences: false) {
            let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { continue }
            if trimmed.count > 64 {
                return String(trimmed.prefix(64)) + "…"
            }
            return trimmed
        }
        return L("第 \(index + 1) 节", "Section \(index + 1)")
    }

    private static func markdownChapters(for book: LibraryBook) -> [ReaderChapter] {
        guard let text = try? BookImporter.plainText(from: URL(fileURLWithPath: book.path)) else {
            return []
        }
        return MarkdownRenderer.outline(from: text).map { heading in
            ReaderChapter(
                title: heading.title.isEmpty ? L("未命名标题", "Untitled") : heading.title,
                progress: nil,
                anchorID: heading.identifier,
                pageIndex: nil,
                level: max(heading.level - 1, 0)
            )
        }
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

    private func storeTextModel(
        _ model: ZenReaderTextModel,
        path: String,
        size: Int64,
        modified: Date
    ) {
        textModelLock.lock()
        if textModelCache.count >= 8 {
            textModelCache.removeAll()
        }
        textModelCache[path] = CachedTextModel(size: size, modified: modified, model: model)
        textModelLock.unlock()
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
        guard let model = textModel(for: book) else { return nil }
        let input: [String: Any] = [
            "format": book.format,
            "progress": clamped,
            "locatorText": book.zenLocatorText ?? "",
            "locatorProgress": book.zenLocatorAnchor ?? -1
        ]
        guard let result = ZenPositionRules.positionPayload(
            input: input,
            model: ZenTextLocator.positionModel(model),
            localTextAnchor: book.localTextAnchor,
            localTextAnchorProgress: book.localTextAnchorProgress
        ) else {
            return nil
        }
        return min(max(result.percent / 100, 0), 1)
    }
}

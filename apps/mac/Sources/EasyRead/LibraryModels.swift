import Foundation

/// Injectable pure-Foundation lookup for the iCloud folder path so `LibraryBook`
/// and `ZenBookCache` stay free of UI classes in tests.
enum LibraryEnvironment {
    static var cloudFolderPathProvider: () -> String? = {
        if let saved = UserDefaults.standard.string(forKey: "CloudFolderURL"), !saved.isEmpty {
            return (saved as NSString).expandingTildeInPath
        }
        return FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Mobile Documents/com~apple~CloudDocs/极简阅读", isDirectory: true)
            .path
    }
}

enum AppLanguage: String {
    case chinese = "zh"
    case english = "en"

    var displayName: String {
        switch self {
        case .chinese:
            return "中文"
        case .english:
            return "English"
        }
    }
}

enum AppLocalization {
    private static let languageKey = "AppLanguage"

    static var language: AppLanguage {
        guard let raw = UserDefaults.standard.string(forKey: languageKey),
              let language = AppLanguage(rawValue: raw) else {
            return .chinese
        }
        return language
    }

    static func setLanguage(_ language: AppLanguage) {
        guard language != self.language else { return }
        UserDefaults.standard.set(language.rawValue, forKey: languageKey)
        // Let AppKit-provided labels (open panels, standard dialogs) follow the choice too.
        UserDefaults.standard.set([language.rawValue], forKey: "AppleLanguages")
        NotificationCenter.default.post(name: .appLanguageDidChange, object: nil)
    }
}

extension Notification.Name {
    static let appLanguageDidChange = Notification.Name("AppLanguageDidChange")
}

func L(_ chinese: String, _ english: String) -> String {
    AppLocalization.language == .english ? english : chinese
}

enum BookSource: String, Codable, CaseIterable {
    case iCloud
    case jianguoyun
    case local

    var title: String {
        switch self {
        case .iCloud:
            return "iCloud"
        case .jianguoyun:
            return L("WebDAV", "WebDAV")
        case .local:
            return L("本地", "Local")
        }
    }

    var libraryTitle: String {
        switch self {
        case .iCloud:
            return L("iCloud 书库", "iCloud Library")
        case .jianguoyun:
            return L("WebDAV 书库", "WebDAV Library")
        case .local:
            return L("本地书库", "Local Library")
        }
    }

    var symbolName: String {
        switch self {
        case .iCloud:
            return "icloud"
        case .jianguoyun:
            return "arrow.triangle.2.circlepath"
        case .local:
            return "folder"
        }
    }

    var summary: String {
        switch self {
        case .iCloud:
            return L("读取 iCloud“极简阅读”文件夹中的书籍",
                     "Reads the books in your iCloud “极简阅读” folder")
        case .jianguoyun:
            return L("书籍文件与阅读进度都和 iPhone、iPad 同步",
                     "Syncs book files and reading positions with iPhone and iPad")
        case .local:
            return L("只使用这台 Mac 上的书籍文件",
                     "Uses only book files on this Mac")
        }
    }
}

/// The library picker shows two shelves. iCloud and a plain folder are both
/// just "scan this folder", so they share one shelf and one folder choice;
/// WebDAV keeps its own cached shelf because it uploads and downloads books.
enum LibraryShelf: String, CaseIterable {
    case folder
    case webdav

    var title: String {
        switch self {
        case .folder:
            return L("书库", "Library")
        case .webdav:
            return L("WebDAV 书库", "WebDAV Library")
        }
    }

    var symbolName: String {
        switch self {
        case .folder:
            return "folder"
        case .webdav:
            return "arrow.triangle.2.circlepath"
        }
    }

    var summary: String {
        switch self {
        case .folder:
            return L("扫描所选文件夹中的书籍；默认使用 iCloud“极简阅读”",
                     "Reads one folder of books; the iCloud “极简阅读” folder by default")
        case .webdav:
            return L("书籍文件与阅读进度都通过 WebDAV 同步",
                     "Syncs books and reading positions through WebDAV")
        }
    }

    func contains(_ source: BookSource) -> Bool {
        switch self {
        case .folder:
            return source != .jianguoyun
        case .webdav:
            return source == .jianguoyun
        }
    }
}

enum ZenBookCache {
    static var directoryURL: URL {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return support
            .appendingPathComponent("IntelReader", isDirectory: true)
            .appendingPathComponent("ZenReaderBooks", isDirectory: true)
    }

    static func contains(_ path: String) -> Bool {
        let folder = directoryURL.standardizedFileURL.path
        let item = URL(fileURLWithPath: path).standardizedFileURL.path
        return item == folder || item.hasPrefix(folder + "/")
    }

    struct CacheFileInfo: Equatable {
        let path: String
        let size: Int64
        let modifiedAt: Date
    }

    static func ensureDirectory() throws {
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
    }

    /// Pure selection of orphan cache files: only files in the cache directory
    /// that no current `LibraryBook.path` points at. Referenced mirror files are
    /// never selected so offline books keep opening.
    static func orphanFilePaths(
        files: [CacheFileInfo],
        referencedPaths: Set<String>
    ) -> [String] {
        let referenced = Set(referencedPaths.map { URL(fileURLWithPath: $0).standardizedFileURL.path })
        return files
            .map { $0.path }
            .filter { path in
                let normalized = URL(fileURLWithPath: path).standardizedFileURL.path
                return !referenced.contains(normalized)
            }
            .sorted()
    }

    /// Removes unreferenced cache files and reports remaining (still referenced)
    /// cache bytes. Never deletes files referenced by `books`.
    ///
    /// The directory is required on purpose: a default would point at the real
    /// user's download cache, and a test or a store with its own `library.json`
    /// would wipe books it does not know about.
    @discardableResult
    static func cleanupOrphanedFiles(
        referencedPaths: [String],
        in directory: URL
    ) -> (removedCount: Int, remainingBytes: Int64) {
        let fm = FileManager.default
        guard let urls = try? fm.contentsOfDirectory(
            at: directory,
            includingPropertiesForKeys: [.fileSizeKey, .contentModificationDateKey, .isDirectoryKey],
            options: [.skipsHiddenFiles]
        ) else {
            return (0, 0)
        }
        let referencedStandardized = Set(referencedPaths.map {
            URL(fileURLWithPath: $0).standardizedFileURL.path
        })
        var files: [CacheFileInfo] = []
        for url in urls {
            guard let values = try? url.resourceValues(
                forKeys: [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
            ), values.isDirectory == false else { continue }
            files.append(CacheFileInfo(
                path: url.path,
                size: Int64(values.fileSize ?? 0),
                modifiedAt: values.contentModificationDate ?? .distantPast
            ))
        }
        let orphans = Set(orphanFilePaths(files: files, referencedPaths: referencedStandardized))
        var removed = 0
        for file in files where orphans.contains(file.path) {
            if (try? fm.removeItem(atPath: file.path)) != nil {
                removed += 1
            }
        }
        let remaining = files
            .filter { !orphans.contains($0.path) }
            .reduce(Int64(0)) { $0 + $1.size }
        return (removed, remaining)
    }
}

struct LibraryBook: Codable, Equatable {
    let id: UUID
    let path: String
    var title: String
    let format: String
    var author: String
    /// Local reading anchor used to reopen the rendered page: for PDFs this is
    /// the page fraction, for HTML books it is the scroll fraction of the
    /// rendered page (which is not proportional to the amount of text).
    var progress: Double
    /// Character fraction of the book's extracted text — the same metric the
    /// ZenReader sync converts to and from the phone's chapter-weighted
    /// percent. Web pages scroll by rendered height, so this is kept apart
    /// from `progress`; nil for PDFs and books last read by an older build.
    var textProgress: Double?
    let addedAt: Date
    var progressUpdatedAt: Date?
    /// When this Mac last opened the book. The shelf keeps recently read books
    /// at the top, so opening one is an activity even before progress moves.
    var lastOpenedAt: Date?
    /// The one library this book belongs to. A book is never shown in two libraries.
    var source: BookSource
    /// ZenReader's own percent for Jianguoyun books (0...1). Phone positions are
    /// chapter-weighted, so this number can differ from `progress`, which is the
    /// local character/page ratio. The shelf shows this value after a sync so
    /// the Mac and the phone report the same percentage.
    var zenProgress: Double?
    /// The phone's `readText` anchor (the sentence at its current position).
    /// It is only valid while `progress` still equals `zenLocatorAnchor`; once
    /// this Mac reads further the percentage no longer matches and the stale
    /// anchor is ignored.
    var zenLocatorText: String?
    var zenLocatorAnchor: Double?
    /// A short text anchor at the top of this Mac's reader while scrolling.
    /// Uploads use it to find the same sentence in the chapter table so the
    /// phone lands on the exact passage instead of a re-interpreted percent.
    var localTextAnchor: String?
    var localTextAnchorProgress: Double?
    /// Persisted ZenReader `objectID` matched or assigned for this shelf book.
    /// Survives entry retention purges so tombstones can still find this book.
    var zenObjectID: String?

    private enum CodingKeys: String, CodingKey {
        case id, path, title, format, author, progress, textProgress, addedAt, progressUpdatedAt, lastOpenedAt,
             source, zenProgress, zenLocatorText, zenLocatorAnchor, localTextAnchor, localTextAnchorProgress,
             zenObjectID
    }

    init(
        id: UUID,
        path: String,
        title: String,
        format: String,
        author: String = "",
        progress: Double,
        textProgress: Double? = nil,
        addedAt: Date,
        progressUpdatedAt: Date? = nil,
        lastOpenedAt: Date? = nil,
        source: BookSource? = nil,
        zenProgress: Double? = nil,
        zenLocatorText: String? = nil,
        zenLocatorAnchor: Double? = nil,
        localTextAnchor: String? = nil,
        localTextAnchorProgress: Double? = nil,
        zenObjectID: String? = nil
    ) {
        self.id = id
        self.path = path
        self.title = title
        self.format = format
        self.author = author
        self.progress = progress
        self.textProgress = textProgress
        self.addedAt = addedAt
        self.progressUpdatedAt = progressUpdatedAt
        self.lastOpenedAt = lastOpenedAt
        self.source = source ?? Self.inferredSource(for: path)
        self.zenProgress = zenProgress
        self.zenLocatorText = zenLocatorText
        self.zenLocatorAnchor = zenLocatorAnchor
        self.localTextAnchor = localTextAnchor
        self.localTextAnchorProgress = localTextAnchorProgress
        self.zenObjectID = zenObjectID
    }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        id = try values.decode(UUID.self, forKey: .id)
        path = try values.decode(String.self, forKey: .path)
        title = try values.decode(String.self, forKey: .title)
        format = try values.decode(String.self, forKey: .format)
        author = try values.decodeIfPresent(String.self, forKey: .author) ?? ""
        progress = try values.decode(Double.self, forKey: .progress)
        textProgress = try values.decodeIfPresent(Double.self, forKey: .textProgress)
        addedAt = try values.decode(Date.self, forKey: .addedAt)
        progressUpdatedAt = try values.decodeIfPresent(Date.self, forKey: .progressUpdatedAt)
        lastOpenedAt = try values.decodeIfPresent(Date.self, forKey: .lastOpenedAt)
        // Shelf records created before libraries were separated have no source;
        // derive it once from where the file lives.
        source = try values.decodeIfPresent(BookSource.self, forKey: .source)
            ?? Self.inferredSource(for: path)
        zenProgress = try values.decodeIfPresent(Double.self, forKey: .zenProgress)
        zenLocatorText = try values.decodeIfPresent(String.self, forKey: .zenLocatorText)
        zenLocatorAnchor = try values.decodeIfPresent(Double.self, forKey: .zenLocatorAnchor)
        localTextAnchor = try values.decodeIfPresent(String.self, forKey: .localTextAnchor)
        localTextAnchorProgress = try values.decodeIfPresent(Double.self, forKey: .localTextAnchorProgress)
        zenObjectID = try values.decodeIfPresent(String.self, forKey: .zenObjectID)
    }

    static func inferredSource(for path: String) -> BookSource {
        if ZenBookCache.contains(path) {
            return .jianguoyun
        }
        guard let rawCloudPath = LibraryEnvironment.cloudFolderPathProvider(), !rawCloudPath.isEmpty else {
            return .local
        }
        let cloudPath = URL(fileURLWithPath: rawCloudPath).standardizedFileURL.path
        let itemPath = URL(fileURLWithPath: path).standardizedFileURL.path
        if itemPath == cloudPath || itemPath.hasPrefix(cloudPath + "/") {
            return .iCloud
        }
        return .local
    }

    /// The position ZenReader should receive: the extracted-text fraction for
    /// web books, or the page fraction for PDFs. Falls back to the legacy
    /// scroll fraction for books read before `textProgress` existed.
    var syncedPosition: Double {
        min(max(textProgress ?? progress, 0), 1)
    }

    /// When the book last entered the reading flow on any device. The shelf
    /// sorts by this date so recently read books stay on top; a freshly
    /// imported book starts there too, then drifts down once others are read.
    var lastActivityAt: Date {
        max(addedAt, max(lastOpenedAt ?? .distantPast, progressUpdatedAt ?? .distantPast))
    }
}

/// One row in the reader's table of contents.
struct ReaderChapter {
    let title: String
    /// Character/page fraction used by the existing reader jump path.
    let progress: Double?
    /// HTML anchor for formats without a text model (Markdown, comics, FB2).
    let anchorID: String?
    let pageIndex: Int?
    let level: Int
    /// First line of a text-model chapter. Chapter progress is a character
    /// ratio of the plain text, which drifts from the rendered paragraph
    /// index; jumping by this exact line keeps the TOC on the heading.
    var locatorText: String? = nil
    /// Nested entries from the book's own navigation (an EPUB NCX/nav file
    /// or a MOBI guide TOC). Collections use the top level for each included
    /// book, so the contents list can fold the books that are not being read.
    var children: [ReaderChapter] = []

    var isGroup: Bool { !children.isEmpty }
}

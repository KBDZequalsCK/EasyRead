import CryptoKit
import Foundation
import PDFKit

final class ContainerParser: NSObject, XMLParserDelegate {
    var rootFilePath: String?

    func parser(_ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?, attributes attributeDict: [String: String] = [:]) {
        if elementName.lowercased() == "rootfile" {
            rootFilePath = attributeDict["full-path"]
        }
    }
}

final class EPUBMetadataParser: NSObject, XMLParserDelegate {
    private var isReadingCreator = false
    private var creatorText = ""
    private(set) var author: String?

    func parser(_ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?, attributes attributeDict: [String: String] = [:]) {
        let localName = (qName ?? elementName).split(separator: ":").last.map(String.init) ?? elementName
        if localName.lowercased() == "creator" {
            isReadingCreator = true
            creatorText = ""
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if isReadingCreator {
            creatorText += string
        }
    }

    func parser(_ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?) {
        let localName = (qName ?? elementName).split(separator: ":").last.map(String.init) ?? elementName
        guard localName.lowercased() == "creator", isReadingCreator else { return }
        let value = creatorText.trimmingCharacters(in: .whitespacesAndNewlines)
        if !value.isEmpty {
            author = value
        }
        isReadingCreator = false
    }
}

enum ReaderError: LocalizedError {
    case unsupportedFormat
    case missingFile(isCloudCopy: Bool)
    case invalidEPUB
    case extractionFailed
    case mobiInvalid
    case mobiDRMProtected
    case mobiUnsupportedCompression(Int)
    case fb2Invalid
    case comicInvalid
    case rtfInvalid
    case docxInvalid
    /// The shared kernel could not read the book.
    case parseFailed(String)

    var errorDescription: String? {
        switch self {
        case .unsupportedFormat:
            return L("这个文件格式暂时只能加入书架，尚未提供本地解码器。",
                     "This format can be added to the library, but no local decoder is available yet.")
        case .missingFile(let isCloudCopy):
            if isCloudCopy {
                return L("本地还没有下载这本书的文件（云端记录还在）。\n请在书架点「同步」下载后再打开。",
                         "The file for this book has not been downloaded to this Mac yet (the cloud entry is still there).\nPress Sync in the shelf bar to download it, then open it again.")
            }
            return L("找不到这本书的本地文件，可能已被移动或删除。\n请重新导入这本书。",
                     "The local file for this book cannot be found — it may have been moved or deleted.\nPlease import the book again.")
        case .invalidEPUB:
            return L("EPUB 文件结构无法识别。", "The EPUB file structure could not be recognized.")
        case .extractionFailed:
            return L("无法解压这个 EPUB 文件。", "This EPUB file could not be extracted.")
        case .mobiInvalid:
            return L("MOBI/AZW 文件结构无法识别，可能已损坏。",
                     "The MOBI/AZW file could not be recognized; it may be damaged.")
        case .mobiDRMProtected:
            return L("这本书带有 Kindle DRM 加密，EasyRead 无法直接解码。\n请在已授权的设备上阅读，或先移除 DRM 再导入。",
                     "This book is protected by Kindle DRM and cannot be decoded directly.\nRead it on an authorized device, or remove the DRM first.")
        case .mobiUnsupportedCompression(let type):
            return L("不支持这种 MOBI 压缩方式（\(type)）。",
                     "This MOBI compression type is not supported (\(type)).")
        case .fb2Invalid:
            return L("FB2 文件结构无法识别，可能已损坏。",
                     "The FB2 file could not be recognized; it may be damaged.")
        case .comicInvalid:
            return L("没有在压缩包中找到漫画图片。",
                     "No comic page images were found in the archive.")
        case .rtfInvalid:
            return L("RTF 文件结构无法识别，可能已损坏。",
                     "The RTF file could not be recognized; it may be damaged.")
        case .docxInvalid:
            return L("DOCX 文件结构无法识别，可能已损坏。",
                     "The DOCX file could not be recognized; it may be damaged.")
        case .parseFailed(let detail):
            return L("这本书的内容无法解析：\(detail)",
                     "This book's content could not be parsed: \(detail)")
        }
    }
}

enum BookImporter {
    static let markdownExtensions: Set<String> = ["md", "markdown"]
    /// Format set for the post-import cross-device notice; core `BookFormats`
    /// enforces the actual upload whitelist inside the sync kernel.
    static let syncExtensions: Set<String> = [
        "txt", "epub", "pdf", "mobi", "azw", "azw3", "fb2", "cbz", "rtf", "docx", "md", "markdown"
    ]
    /// Formats synced over WebDAV across all four clients (Markdown included).
    static let phoneSyncExtensions: Set<String> = syncExtensions

    static func formatName(forExtension ext: String) -> String {
        let lower = ext.lowercased()
        if markdownExtensions.contains(lower) {
            return "MD"
        }
        return lower.isEmpty ? "FILE" : lower.uppercased()
    }

    static func isPhoneSyncable(format: String) -> Bool {
        phoneSyncExtensions.contains(format.lowercased())
    }

    static func book(from url: URL, source: BookSource? = nil) -> LibraryBook {
        let ext = url.pathExtension.lowercased()
        return LibraryBook(
            id: UUID(),
            path: url.path,
            title: url.deletingPathExtension().lastPathComponent,
            format: formatName(forExtension: ext),
            author: inferredAuthor(from: url),
            progress: 0,
            addedAt: Date(),
            source: source
        )
    }

    static func inferredAuthor(from url: URL) -> String {
        let ext = url.pathExtension.lowercased()
        if ext == "epub", let author = epubAuthor(from: url), !author.isEmpty {
            return author
        }
        if ext == "pdf", let author = PDFDocument(url: url)?.documentAttributes?[PDFDocumentAttribute.authorAttribute] as? String {
            let value = author.trimmingCharacters(in: .whitespacesAndNewlines)
            if !value.isEmpty { return value }
        }

        let filename = url.deletingPathExtension().lastPathComponent
        for marker in ["作者：", "作者:"] {
            if let range = filename.range(of: marker) {
                let value = filename[range.upperBound...].trimmingCharacters(in: .whitespacesAndNewlines)
                if !value.isEmpty { return value }
            }
        }
        return ""
    }

    private static func epubAuthor(from url: URL) -> String? {
        if isEPUBPackage(at: url) {
            guard let containerData = try? Data(
                    contentsOf: url.appendingPathComponent("META-INF/container.xml")
                  ),
                  let rootFilePath = epubContainerRootFilePath(from: containerData),
                  let opfData = try? Data(contentsOf: url.appendingPathComponent(rootFilePath)) else {
                return nil
            }
            return epubAuthor(fromOPF: opfData)
        }

        guard let archive = try? ZipArchive(url: url),
              let containerData = try? archive.contents(of: "META-INF/container.xml"),
              let rootFilePath = epubContainerRootFilePath(from: containerData),
              let opfData = try? archive.contents(of: rootFilePath) else {
            return nil
        }
        return epubAuthor(fromOPF: opfData)
    }

    static func epubContainerRootFilePath(from data: Data) -> String? {
        let parser = ContainerParser()
        let xml = XMLParser(data: data)
        xml.delegate = parser
        guard xml.parse(), let rootFilePath = parser.rootFilePath else { return nil }
        return rootFilePath.removingPercentEncoding ?? rootFilePath
    }

    private static func epubAuthor(fromOPF data: Data) -> String? {
        let parser = EPUBMetadataParser()
        let xml = XMLParser(data: data)
        xml.delegate = parser
        guard xml.parse() else { return nil }
        return parser.author
    }

    /// Collapses `.` and `..` components so archive paths can be compared and
    /// used as extraction destinations safely.
    static func normalizedEPUBPath(_ path: String) -> String {
        var parts: [String] = []
        for component in path.replacingOccurrences(of: "\\", with: "/").split(separator: "/") {
            if component == "." { continue }
            if component == ".." {
                if !parts.isEmpty { parts.removeLast() }
                continue
            }
            parts.append(String(component))
        }
        return parts.joined(separator: "/")
    }

    static func isEPUBPackage(at url: URL) -> Bool {
        let fileManager = FileManager.default
        guard url.pathExtension.lowercased() == "epub",
              let values = try? url.resourceValues(forKeys: [.isDirectoryKey]),
              values.isDirectory == true else {
            return false
        }

        return fileManager.fileExists(atPath: url.appendingPathComponent("mimetype").path) &&
            fileManager.fileExists(atPath: url.appendingPathComponent("META-INF/container.xml").path)
    }

    /// Renders an EPUB with the shared kernel.
    ///
    /// The kernel parses the book, writes its images next to the reader page
    /// and the body is wrapped in the reader's CSP document.
    static func epubHTML(
        from url: URL,
        fontSize: CGFloat = 19,
        theme: String = ReaderTheme.defaultTheme,
        publisherStyles: Bool = false
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        try coreReaderHTML(
            from: url,
            kind: .epub,
            style: .book,
            fontSize: fontSize,
            theme: theme,
            publisherStyles: publisherStyles
        )
    }

    // MARK: - Shared-core rendering

    /// Parses a book with the shared kernel and writes the reader page.
    ///
    /// Every format the kernel understands comes through here: the kernel
    /// renders the book, its assets are written into the reader workspace and
    /// core `HtmlSanitizer` + `wrapReaderHtml` produce the CSP reader page.
    private static func coreReaderHTML(
        from url: URL,
        kind: CoreBookKind,
        style: CoreReaderStyle,
        fontSize: CGFloat,
        theme: String,
        publisherStyles: Bool = false,
        title: String? = nil
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        guard FileManager.default.fileExists(atPath: url.path) else {
            throw ReaderError.missingFile(isCloudCopy: ZenBookCache.contains(url.path))
        }
        let workspace = FileManager.default.temporaryDirectory
            .appendingPathComponent("IntelReader-Core-\(UUID().uuidString)", isDirectory: true)
        let documentTitle = title?.isEmpty == false
            ? title!
            : url.deletingPathExtension().lastPathComponent
        do {
            let document = try SharedCoreParserBridge.renderDocument(
                fileURL: url,
                kind: kind,
                style: style,
                fontSize: fontSize,
                theme: theme,
                publisherStyles: publisherStyles,
                title: documentTitle,
                workspace: workspace
            )
            let htmlURL = workspace.appendingPathComponent("intel-reader.html")
            try document.documentHTML.write(to: htmlURL, atomically: true, encoding: .utf8)
            storeCoreChapters(document.chapters, in: workspace)
            return (htmlURL, workspace)
        } catch let error as CoreParserError {
            throw readerError(for: error, kind: kind, url: url)
        } catch {
            throw ReaderError.parseFailed("\(error)")
        }
    }

    /// Turns a kernel failure into the reader's own error, so a broken book
    /// never looks like a missing one.
    private static func readerError(
        for error: CoreParserError,
        kind: CoreBookKind,
        url: URL
    ) -> ReaderError {
        switch error {
        case .fileMissing:
            return .missingFile(isCloudCopy: ZenBookCache.contains(url.path))
        case .parseFailed(let message):
            switch kind {
            case .epub:
                return .invalidEPUB
            case .mobi:
                if message.contains("DRM") { return .mobiDRMProtected }
                if let type = mobiCompressionType(in: message) {
                    return .mobiUnsupportedCompression(type)
                }
                return .mobiInvalid
            case .fb2:
                return .fb2Invalid
            case .rtf:
                return .rtfInvalid
            case .docx:
                return .docxInvalid
            case .cbz:
                return .comicInvalid
            case .txt, .md:
                return .parseFailed(message)
            }
        case .runtimeUnavailable(let message):
            return .parseFailed(message)
        }
    }

    /// The compression type the kernel reports for an unsupported MOBI.
    private static func mobiCompressionType(in message: String) -> Int? {
        guard let range = message.range(of: #"\d+"#, options: .regularExpression) else {
            return nil
        }
        return Int(message[range])
    }

    /// Shared wrapper for native HTML readers (CBZ scroll view). The body is
    /// sanitized by core `HtmlSanitizer` inside JSC and wrapped with the macOS
    /// strict nonce-based CSP document.
    static func readerDocument(
        body: String,
        fontSize: CGFloat,
        theme: String,
        extraCSS: String = "",
        preserveComicPages: Bool = false
    ) throws -> String {
        let background = DesignTokens.hex("bg", theme)
        let foreground = DesignTokens.hex("fg", theme)
        let linkColor = DesignTokens.hex("accent", theme)
        let ruleColor = DesignTokens.hex("line", theme)
        let scheme = ReaderTheme.isDark(theme) ? "dark" : "light"
        let baseCSS = """
            :root { color-scheme: \(scheme); }
            body {
              margin: 0 auto;
              max-width: 760px;
              padding: 60px 44px 120px;
              color: \(foreground);
              background: \(background);
              font-family: Georgia, "Times New Roman", serif;
              font-size: \(Int(fontSize))px;
              line-height: 1.82;
            }
            img { max-width: 100%; height: auto; }
            a { color: \(linkColor); }
            .chapter-break { border: 0; border-top: 1px solid \(ruleColor); margin: 64px 0; }
        """
        return try ReaderDocumentBuilder.wrapDocument(
            bodyHtml: body,
            styleCss: baseCSS,
            extraHeadHtml: extraCSS,
            style: "raw",
            preserveComicPages: preserveComicPages
        )
    }

    /// Renders a MOBI, AZW or AZW3 book with the shared kernel's MOBI parser.
    /// No external converter is involved, so the app works on a Mac without Calibre.
    static func mobiHTML(from url: URL, fontSize: CGFloat, theme: String) throws -> (htmlURL: URL, accessRoot: URL) {
        try coreReaderHTML(
            from: url,
            kind: .mobi,
            style: .book,
            fontSize: fontSize,
            theme: theme
        )
    }

    /// Renders an FB2 book with the shared kernel.
    static func fb2HTML(
        from url: URL,
        fontSize: CGFloat,
        theme: String
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        try coreReaderHTML(
            from: url,
            kind: .fb2,
            style: .book,
            fontSize: fontSize,
            theme: theme
        )
    }

    static func cbzHTML(
        from url: URL,
        fontSize: CGFloat,
        theme: String
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        do {
            return try ComicRenderer.html(from: url, fontSize: fontSize, theme: theme)
        } catch {
            throw ReaderError.comicInvalid
        }
    }

    /// Renders an RTF document with the shared kernel.
    static func rtfHTML(
        from url: URL,
        fontSize: CGFloat,
        theme: String
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        try coreReaderHTML(
            from: url,
            kind: .rtf,
            style: .book,
            fontSize: fontSize,
            theme: theme
        )
    }

    /// Renders a DOCX document with the shared kernel.
    static func docxHTML(
        from url: URL,
        fontSize: CGFloat,
        theme: String
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        try coreReaderHTML(
            from: url,
            kind: .docx,
            style: .book,
            fontSize: fontSize,
            theme: theme
        )
    }

    // MARK: - Rendered-book cache

    /// Opening a book used to unzip its EPUB or convert a MOBI/AZW/AZW3 file
    /// for every open. The finished reader HTML is kept in Application Support
    /// and reused until the source file changes, so only the first open is
    /// slow. The entry is keyed by path, size and modification date, which is
    /// enough to notice updated or replaced book files without hashing the
    /// whole book on every click.
    /// Version 9 rebuilds cached reader HTML for core's `2027.01.01.1` markup
    /// (multi-level EPUB fragment anchors, TXT `<h2 class="ch-heading">`, DOCX
    /// tables, Markdown task checkboxes) and the `img-src ... https:` CSP.
    private static let contentCacheVersion = "9"
    private static let contentCacheLock = NSLock()
    private static let contentCacheLimit = 40

    private static var contentCacheRoot: URL {
        let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("IntelReader/BookCache", isDirectory: true)
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        return root
    }

    /// Returns the previously rendered reader page for this exact file
    /// version, or nil when the book was never opened or has changed since.
    static func cachedReaderHTML(for url: URL) -> (htmlURL: URL, accessRoot: URL)? {
        let directory = readerCacheDirectory(for: url)
        let fileManager = FileManager.default
        for name in ["intel-reader.html", "intel-reader-text.html"] {
            let candidate = directory.appendingPathComponent(name)
            if fileManager.fileExists(atPath: candidate.path) {
                return (candidate, directory)
            }
        }
        return nil
    }

    /// Moves a freshly rendered page into the persistent cache and returns
    /// its new location. When the move fails the caller still gets the
    /// temporary result, so the book opens either way.
    @discardableResult
    static func storeReaderHTML(
        _ result: (htmlURL: URL, accessRoot: URL),
        for url: URL
    ) -> (htmlURL: URL, accessRoot: URL) {
        contentCacheLock.lock()
        defer { contentCacheLock.unlock() }

        let fileManager = FileManager.default
        let source = url.standardizedFileURL
        let directory = readerCacheDirectory(for: source)
        let htmlName = result.htmlURL.lastPathComponent
        let cachedHTML = directory.appendingPathComponent(htmlName)

        if fileManager.fileExists(atPath: cachedHTML.path) {
            // Another open won the race; reuse its entry.
            try? fileManager.removeItem(at: result.accessRoot)
            return (cachedHTML, directory)
        }

        do {
            try fileManager.createDirectory(at: contentCacheRoot, withIntermediateDirectories: true)
            try? fileManager.removeItem(at: directory)
            try fileManager.moveItem(at: result.accessRoot, to: directory)
            try? source.path.write(
                to: directory.appendingPathComponent("source-path.txt"),
                atomically: true,
                encoding: .utf8
            )
            pruneReaderCaches(keeping: directory, sourcePath: source.path)
            return (directory.appendingPathComponent(htmlName), directory)
        } catch {
            return result
        }
    }

    private static func readerCacheDirectory(for url: URL) -> URL {
        let source = url.standardizedFileURL
        let values = try? source.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
        let size = values?.fileSize ?? -1
        let modified = Int64(values?.contentModificationDate?.timeIntervalSince1970 ?? 0)
        // Publisher styles produce different HTML, so keep a separate cache
        // entry. Plain mode deliberately keeps the old identity so existing
        // caches from 0.6.0 remain valid.
        let styleMode = UserDefaults.standard.bool(forKey: "ReaderPublisherStyles") ? "|pub" : ""
        let identity = "\(contentCacheVersion)|\(source.path)|\(size)|\(modified)\(styleMode)"
        let digest = SHA256.hash(data: Data(identity.utf8))
            .map { String(format: "%02x", $0) }
            .joined()
        return contentCacheRoot.appendingPathComponent(String(digest.prefix(40)), isDirectory: true)
    }

    /// The table of contents produced by the shared kernel alongside the cached
    /// reader HTML, so anchor IDs and offsets always belong to the same HTML
    /// the reader displays.
    static func coreChapters(for url: URL) -> [ReaderChapter]? {
        let file = readerCacheDirectory(for: url).appendingPathComponent("chapters.json")
        guard let data = try? Data(contentsOf: file),
              let records = try? JSONDecoder().decode([CoreChapterRecord].self, from: data),
              !records.isEmpty else {
            return nil
        }
        return makeChapterTree(records)
    }

    private struct CoreChapterRecord: Codable {
        let title: String
        let progress: Double
        let anchorID: String?
        let locatorText: String?
        let level: Int
        let pageIndex: Int?
    }

    /// Builds the nested `ReaderChapter` tree from core chapters (same shape
    /// and ordering as `chapters.json` loaded by `coreChapters(for:)`).
    static func readerChapters(from chapters: [CoreRenderedChapter]) -> [ReaderChapter] {
        let records = chapters.map {
            CoreChapterRecord(
                title: $0.title,
                progress: $0.progress,
                anchorID: $0.anchorID,
                locatorText: $0.locatorText,
                level: $0.level,
                pageIndex: $0.pageIndex
            )
        }
        return makeChapterTree(records)
    }

    private static func storeCoreChapters(_ chapters: [CoreRenderedChapter], in workspace: URL) {
        let records = chapters.map {
            CoreChapterRecord(
                title: $0.title,
                progress: $0.progress,
                anchorID: $0.anchorID,
                locatorText: $0.locatorText,
                level: $0.level,
                pageIndex: $0.pageIndex
            )
        }
        guard !records.isEmpty,
              let data = try? JSONEncoder().encode(records) else { return }
        try? data.write(to: workspace.appendingPathComponent("chapters.json"), options: .atomic)
    }

    private static func makeChapterTree(_ records: [CoreChapterRecord]) -> [ReaderChapter] {
        var root: [ReaderChapter] = []
        var stack: [(level: Int, ref: ChapterRef)] = []
        for record in records {
            let node = ReaderChapter(
                title: record.title,
                progress: record.progress,
                anchorID: record.anchorID?.isEmpty == true ? nil : record.anchorID,
                pageIndex: record.pageIndex,
                level: max(0, record.level),
                locatorText: record.locatorText?.isEmpty == true ? nil : record.locatorText
            )
            while let top = stack.last, top.level >= record.level {
                stack.removeLast()
            }
            if let top = stack.last {
                appendChapter(node, under: top.ref, into: &root)
                if let childRef = lastChildRef(under: top.ref, in: root) {
                    stack.append((record.level, childRef))
                }
            } else {
                root.append(node)
                stack.append((record.level, ChapterRef(path: [root.count - 1])))
            }
        }
        return root
    }

    private struct ChapterRef {
        let path: [Int]
    }

    private static func appendChapter(
        _ child: ReaderChapter,
        under ref: ChapterRef,
        into nodes: inout [ReaderChapter]
    ) {
        guard let first = ref.path.first, nodes.indices.contains(first) else { return }
        if ref.path.count == 1 {
            nodes[first].children.append(child)
            return
        }
        appendChapter(
            child,
            under: ChapterRef(path: Array(ref.path.dropFirst())),
            into: &nodes[first].children
        )
    }

    private static func lastChildRef(under ref: ChapterRef, in nodes: [ReaderChapter]) -> ChapterRef? {
        guard let node = node(at: ref, in: nodes), !node.children.isEmpty else { return nil }
        var path = ref.path
        path.append(node.children.count - 1)
        return ChapterRef(path: path)
    }

    private static func node(at ref: ChapterRef, in nodes: [ReaderChapter]) -> ReaderChapter? {
        guard let first = ref.path.first, nodes.indices.contains(first) else { return nil }
        if ref.path.count == 1 { return nodes[first] }
        return node(
            at: ChapterRef(path: Array(ref.path.dropFirst())),
            in: nodes[first].children
        )
    }

    /// Drops older renderings of the same book and trims the whole cache to a
    /// sensible number of entries. Must be called with the lock held.
    private static func pruneReaderCaches(keeping directory: URL, sourcePath: String) {
        let fileManager = FileManager.default
        guard let entries = try? fileManager.contentsOfDirectory(
            at: contentCacheRoot,
            includingPropertiesForKeys: [.contentModificationDateKey],
            options: [.skipsHiddenFiles]
        ) else { return }

        var kept: [(url: URL, modified: Date)] = []
        for entry in entries {
            if entry.standardizedFileURL == directory.standardizedFileURL {
                kept.append((entry, Date()))
                continue
            }
            let marker = entry.appendingPathComponent("source-path.txt")
            if let existing = try? String(contentsOf: marker, encoding: .utf8),
               existing.trimmingCharacters(in: .whitespacesAndNewlines) == sourcePath {
                try? fileManager.removeItem(at: entry)
                continue
            }
            let modified = (try? entry.resourceValues(forKeys: [.contentModificationDateKey]))?
                .contentModificationDate ?? .distantPast
            kept.append((entry, modified))
        }

        guard kept.count > contentCacheLimit else { return }
        for entry in kept.sorted(by: { $0.modified < $1.modified }).prefix(kept.count - contentCacheLimit) {
            if entry.url.standardizedFileURL != directory.standardizedFileURL {
                try? fileManager.removeItem(at: entry.url)
            }
        }
    }

    /// Renders a plain-text book with the shared kernel.
    ///
    /// The kernel detects the encoding (UTF-8, UTF-16, GB18030) and splits
    /// the text into chapters, so a book in a Chinese legacy encoding opens
    /// without garbled characters.
    static func txtHTML(
        from url: URL,
        fontSize: CGFloat = 19,
        theme: String = ReaderTheme.defaultTheme,
        title: String? = nil
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        try coreReaderHTML(
            from: url,
            kind: .txt,
            style: .plainText,
            fontSize: fontSize,
            theme: theme,
            title: title
        )
    }

    /// Renders a Markdown book with the shared kernel.
    ///
    /// Images next to the book are resolved by the kernel and written next
    /// to the reader page.
    static func markdownHTML(
        from url: URL,
        fontSize: CGFloat = 19,
        theme: String = ReaderTheme.defaultTheme,
        title: String? = nil
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        try coreReaderHTML(
            from: url,
            kind: .md,
            style: .markdown,
            fontSize: fontSize,
            theme: theme,
            title: title
        )
    }
}

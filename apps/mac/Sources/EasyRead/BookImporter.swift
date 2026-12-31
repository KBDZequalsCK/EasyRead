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

final class EPUBParser: NSObject, XMLParserDelegate {
    var manifest: [String: String] = [:]
    var properties: [String: String] = [:]
    var mediaTypes: [String: String] = [:]
    var spine: [String] = []
    var spineTOC: String?

    func parser(_ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?, attributes attributeDict: [String: String] = [:]) {
        switch elementName.lowercased() {
        case "item":
            if let id = attributeDict["id"], let href = attributeDict["href"] {
                manifest[id] = href.removingPercentEncoding ?? href
                properties[id] = attributeDict["properties"] ?? ""
                mediaTypes[id] = attributeDict["media-type"] ?? ""
            }
        case "itemref":
            if let idref = attributeDict["idref"] {
                spine.append(idref)
            }
        case "spine":
            spineTOC = attributeDict["toc"]
        default:
            break
        }
    }
}

/// A node in an EPUB NCX or EPUB 3 navigation document.
final class EPUBNavNode {
    var title: String
    var href: String?
    var children: [EPUBNavNode] = []

    init(title: String, href: String?) {
        self.title = title
        self.href = href
    }
}

/// Reads the nested `navMap` of an EPUB 2 `toc.ncx`.
final class EPUBNCXParser: NSObject, XMLParserDelegate {
    private(set) var roots: [EPUBNavNode] = []
    private var stack: [EPUBNavNode] = []
    private var inLabel = false
    private var readingText = false
    private var labelText = ""

    private func localName(_ elementName: String, _ qName: String?) -> String {
        ((qName ?? elementName).split(separator: ":").last.map(String.init) ?? elementName)
            .lowercased()
    }

    func parser(_ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?, attributes attributeDict: [String: String] = [:]) {
        switch localName(elementName, qName) {
        case "navpoint":
            stack.append(EPUBNavNode(title: "", href: nil))
        case "navlabel":
            inLabel = true
        case "text":
            if inLabel {
                readingText = true
                labelText = ""
            }
        case "content":
            if let src = attributeDict["src"], !stack.isEmpty {
                stack[stack.count - 1].href = src
            }
        default:
            break
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if readingText {
            labelText += string
        }
    }

    func parser(_ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?) {
        switch localName(elementName, qName) {
        case "text":
            if readingText, !stack.isEmpty {
                let value = labelText
                    .components(separatedBy: .whitespacesAndNewlines)
                    .filter { !$0.isEmpty }
                    .joined(separator: " ")
                if !value.isEmpty {
                    stack[stack.count - 1].title = value
                }
            }
            readingText = false
        case "navlabel":
            inLabel = false
        case "navpoint":
            guard let node = stack.popLast() else { break }
            if let parent = stack.last {
                parent.children.append(node)
            } else {
                roots.append(node)
            }
        default:
            break
        }
    }
}

/// Reads the nested `<ol>` list of an EPUB 3 navigation document.
final class EPUBHTMLNavParser: NSObject, XMLParserDelegate {
    private(set) var roots: [EPUBNavNode] = []
    private var navDepth = 0
    private var tocNavDepth = 0
    private var listDepth = 0
    private var readingLink = false
    private var linkText = ""
    private var linkHref: String?
    private var insertionStack: [(depth: Int, node: EPUBNavNode)] = []

    private func localName(_ elementName: String, _ qName: String?) -> String {
        ((qName ?? elementName).split(separator: ":").last.map(String.init) ?? elementName)
            .lowercased()
    }

    private func isTableOfContents(_ attributes: [String: String]) -> Bool {
        for (key, value) in attributes {
            let name = key.lowercased()
            guard name == "epub:type" || name == "type" || name == "role" else { continue }
            let type = value.lowercased()
            if type.contains("toc") || type.contains("doc-toc") {
                return true
            }
        }
        return false
    }

    func parser(_ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?, attributes attributeDict: [String: String] = [:]) {
        switch localName(elementName, qName) {
        case "nav":
            navDepth += 1
            if tocNavDepth == 0, isTableOfContents(attributeDict) {
                tocNavDepth = navDepth
            }
        case "ol":
            if tocNavDepth > 0 { listDepth += 1 }
        case "a":
            if tocNavDepth > 0 {
                readingLink = true
                linkText = ""
                linkHref = attributeDict["href"]
            }
        default:
            break
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if readingLink {
            linkText += string
        }
    }

    func parser(_ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?) {
        switch localName(elementName, qName) {
        case "a":
            if readingLink {
                let title = linkText
                    .components(separatedBy: .whitespacesAndNewlines)
                    .filter { !$0.isEmpty }
                    .joined(separator: " ")
                if !title.isEmpty {
                    let depth = max(listDepth, 1)
                    while let last = insertionStack.last, last.depth >= depth {
                        insertionStack.removeLast()
                    }
                    let node = EPUBNavNode(title: title, href: linkHref)
                    if let parent = insertionStack.last?.node {
                        parent.children.append(node)
                    } else {
                        roots.append(node)
                    }
                    insertionStack.append((depth, node))
                }
            }
            readingLink = false
        case "ol":
            if tocNavDepth > 0 {
                listDepth = max(0, listDepth - 1)
            }
        case "nav":
            if tocNavDepth == navDepth {
                tocNavDepth = 0
            }
            navDepth = max(0, navDepth - 1)
        default:
            break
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
    case invalidEPUB
    case extractionFailed
    case mobiInvalid
    case mobiDRMProtected
    case mobiUnsupportedCompression(Int)
    case fb2Invalid
    case comicInvalid
    case rtfInvalid
    case docxInvalid

    var errorDescription: String? {
        switch self {
        case .unsupportedFormat:
            return L("这个文件格式暂时只能加入书架，尚未提供本地解码器。",
                     "This format can be added to the library, but no local decoder is available yet.")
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
        }
    }
}

enum BookImporter {
    static let markdownExtensions: Set<String> = ["md", "markdown"]
    static let syncExtensions: Set<String> = ZenSyncPolicy.syncExtensions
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

    static func epubPackage(from data: Data) -> (
        manifest: [String: String],
        spine: [String],
        properties: [String: String],
        mediaTypes: [String: String],
        spineTOC: String?
    )? {
        let parser = EPUBParser()
        let xml = XMLParser(data: data)
        xml.delegate = parser
        guard xml.parse(), !parser.spine.isEmpty else { return nil }
        return (
            parser.manifest,
            parser.spine,
            parser.properties,
            parser.mediaTypes,
            parser.spineTOC
        )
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

    static func decodeEPUBText(_ data: Data) -> String? {
        if data.starts(with: [0xEF, 0xBB, 0xBF]) {
            return String(decoding: data.dropFirst(3), as: UTF8.self)
        }
        return String(data: data, encoding: .utf8)
            ?? String(data: data, encoding: .utf16)
            ?? String(data: data, encoding: .isoLatin1)
    }

    /// Chapters are merged into one reader page, so a relative image such as
    /// `../images/00001.jpeg` would otherwise resolve outside the reader
    /// folder. Rewrite `src` / `xlink:href` to the extracted workspace path.
    static func rewriteEPUBResourceURLs(
        in html: String,
        chapterPath: String,
        resolve: (String) -> String?
    ) -> String {
        let pattern = #"(?i)\b(src|xlink:href)\s*=\s*("([^"]*)"|'([^']*)')"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return html }
        let nsHTML = html as NSString
        let matches = regex.matches(in: html, options: [], range: NSRange(location: 0, length: nsHTML.length))
        guard !matches.isEmpty else { return html }
        let chapterDirectory = (chapterPath as NSString).deletingLastPathComponent
        var result = html
        for match in matches.reversed() {
            let doubleQuoted = match.range(at: 3)
            let singleQuoted = match.range(at: 4)
            let valueRange = doubleQuoted.location != NSNotFound ? doubleQuoted
                : singleQuoted.location != NSNotFound ? singleQuoted : NSRange(location: NSNotFound, length: 0)
            guard valueRange.location != NSNotFound else { continue }
            let raw = nsHTML.substring(with: valueRange).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !raw.isEmpty,
                  !raw.hasPrefix("#"),
                  !raw.hasPrefix("data:"),
                  !raw.contains("://") else { continue }
            let withoutFragment = raw.split(separator: "#", maxSplits: 1).first.map(String.init) ?? raw
            let decoded = withoutFragment.removingPercentEncoding ?? withoutFragment
            let combined = chapterDirectory.isEmpty ? decoded : "\(chapterDirectory)/\(decoded)"
            let normalized = normalizedEPUBPath(combined)
            guard let replacement = resolve(normalized) else { continue }
            result = (result as NSString).replacingCharacters(in: valueRange, with: replacement)
        }
        return result
    }

    static func plainText(from url: URL) throws -> String {
        let data = try Data(contentsOf: url)
        let gb18030 = String.Encoding(
            rawValue: CFStringConvertEncodingToNSStringEncoding(
                CFStringEncoding(CFStringEncodings.GB_18030_2000.rawValue)
            )
        )
        let gb2312 = String.Encoding(
            rawValue: CFStringConvertEncodingToNSStringEncoding(
                CFStringEncoding(CFStringEncodings.GB_2312_80.rawValue)
            )
        )
        let big5 = String.Encoding(
            rawValue: CFStringConvertEncodingToNSStringEncoding(
                CFStringEncoding(CFStringEncodings.big5.rawValue)
            )
        )

        if data.starts(with: [0xEF, 0xBB, 0xBF]),
           let text = String(data: data.dropFirst(3), encoding: .utf8) {
            return text
        }
        if data.starts(with: [0xFF, 0xFE]),
           let text = String(data: data, encoding: .utf16LittleEndian) {
            return text
        }
        if data.starts(with: [0xFE, 0xFF]),
           let text = String(data: data, encoding: .utf16BigEndian) {
            return text
        }
        if let text = String(data: data, encoding: .utf8) {
            return text
        }

        let zeroCount = data.reduce(into: 0) { count, byte in
            if byte == 0 { count += 1 }
        }
        let looksLikeUTF16 = data.count > 1 && zeroCount > data.count / 20
        if looksLikeUTF16 {
            let utf16Encodings: [String.Encoding] = [.utf16, .utf16BigEndian, .utf16LittleEndian, .unicode]
            for encoding in utf16Encodings {
                if let text = String(data: data, encoding: encoding) {
                    return text
                }
            }
        }

        for encoding in [gb18030, gb2312, big5, .isoLatin1] {
            if let text = String(data: data, encoding: encoding) {
                return text
            }
        }
        throw ReaderError.unsupportedFormat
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

    static func epubHTML(
        from url: URL,
        fontSize: CGFloat = 19,
        isDark: Bool = false,
        publisherStyles: Bool = false
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        let fileManager = FileManager.default
        let workspace = fileManager.temporaryDirectory
            .appendingPathComponent("IntelReader-\(UUID().uuidString)", isDirectory: true)
        try fileManager.createDirectory(at: workspace, withIntermediateDirectories: true)

        let bodies: [String]
        if isEPUBPackage(at: url) {
            // iCloud and Apple Books may expose EPUBs as directory packages.
            // Work on a temporary copy so generated HTML never enters iCloud.
            let copiedRoot = workspace.appendingPathComponent(url.lastPathComponent, isDirectory: true)
            try fileManager.copyItem(at: url, to: copiedRoot)
            guard let containerData = try? Data(
                    contentsOf: copiedRoot.appendingPathComponent("META-INF/container.xml")
                  ),
                  let rootFilePath = epubContainerRootFilePath(from: containerData),
                  let opfData = try? Data(contentsOf: copiedRoot.appendingPathComponent(rootFilePath)),
                  let package = epubPackage(from: opfData) else {
                throw ReaderError.invalidEPUB
            }
            let opfDirectory = (rootFilePath as NSString).deletingLastPathComponent
            let rootName = copiedRoot.lastPathComponent
            bodies = package.spine.compactMap { idref -> String? in
                guard let href = package.manifest[idref] else { return nil }
                let chapterPath = normalizedEPUBPath(
                    opfDirectory.isEmpty ? href : "\(opfDirectory)/\(href)"
                )
                guard let source = try? String(
                        contentsOf: copiedRoot.appendingPathComponent(chapterPath),
                        encoding: .utf8
                      ) else { return nil }
                return rewriteEPUBResourceURLs(
                    in: bodyContents(from: source),
                    chapterPath: chapterPath
                ) { candidate in
                    let resourceURL = copiedRoot.appendingPathComponent(candidate)
                    return fileManager.fileExists(atPath: resourceURL.path)
                        ? "\(rootName)/\(candidate)"
                        : nil
                }
            }
        } else {
            let archive: ZipArchive
            do {
                archive = try ZipArchive(url: url)
            } catch {
                throw ReaderError.invalidEPUB
            }
            guard let containerData = try? archive.contents(of: "META-INF/container.xml"),
                  let rootFilePath = epubContainerRootFilePath(from: containerData),
                  let opfData = try? archive.contents(of: rootFilePath),
                  let package = epubPackage(from: opfData) else {
                throw ReaderError.invalidEPUB
            }
            let opfDirectory = (rootFilePath as NSString).deletingLastPathComponent
            bodies = package.spine.compactMap { idref -> String? in
                guard let href = package.manifest[idref] else { return nil }
                let chapterPath = normalizedEPUBPath(
                    opfDirectory.isEmpty ? href : "\(opfDirectory)/\(href)"
                )
                guard let chapterData = try? archive.contents(of: chapterPath),
                      let source = decodeEPUBText(chapterData) else { return nil }
                return rewriteEPUBResourceURLs(
                    in: bodyContents(from: source),
                    chapterPath: chapterPath
                ) { candidate in
                    archive.contains(candidate) ? candidate : nil
                }
            }
            // Only images, fonts and other non-document entries need to reach
            // the reader folder; chapters are already read from memory.
            try? archive.extract(to: workspace) { name in
                guard ZipArchive.isSafePath(name), !name.hasSuffix("/") else { return false }
                let ext = (name as NSString).pathExtension.lowercased()
                return !["html", "xhtml", "htm", "opf", "ncx", "xml", "css", "js"].contains(ext)
            }
        }

        guard !bodies.isEmpty else {
            throw ReaderError.invalidEPUB
        }
        var extraCSS = ""
        if publisherStyles {
            if isEPUBPackage(at: url) {
                let copiedRoot = workspace.appendingPathComponent(url.lastPathComponent, isDirectory: true)
                extraCSS = epubStyleBlocks(
                    from: copiedRoot,
                    workspacePrefix: copiedRoot.lastPathComponent,
                    fontSize: fontSize
                )
            } else if let archive = try? ZipArchive(url: url) {
                extraCSS = epubStyleBlocks(from: archive, fontSize: fontSize)
            }
        }
        let body = bodies.joined(separator: "\n<hr class=\"chapter-break\">\n")
        let html = readerDocument(
            body: body,
            fontSize: fontSize,
            isDark: isDark,
            extraCSS: extraCSS
        )
        let htmlURL = workspace.appendingPathComponent("intel-reader.html")
        try html.write(to: htmlURL, atomically: true, encoding: .utf8)
        return (htmlURL, workspace)
    }

    private static func epubStyleBlocks(
        from archive: ZipArchive,
        fontSize: CGFloat
    ) -> String {
        let cssNames = archive.names
            .filter { $0.lowercased().hasSuffix(".css") && ZipArchive.isSafePath($0) }
            .sorted()
        guard !cssNames.isEmpty else { return "" }
        var combined = ""
        for name in cssNames {
            guard let data = try? archive.contents(of: name),
                  let css = decodeEPUBText(data) else { continue }
            let rewritten = rewriteCSSURLs(in: css, cssPath: name) { candidate in
                archive.contains(candidate) ? candidate : nil
            }
            combined += "\n/* \(name) */\n\(rewritten)\n"
        }
        return publisherStyleTag(combined, fontSize: fontSize)
    }

    private static func epubStyleBlocks(
        from root: URL,
        workspacePrefix: String,
        fontSize: CGFloat
    ) -> String {
        let fileManager = FileManager.default
        guard let enumerator = fileManager.enumerator(
            at: root,
            includingPropertiesForKeys: nil,
            options: [.skipsHiddenFiles]
        ) else {
            return ""
        }
        var cssFiles: [URL] = []
        while let file = enumerator.nextObject() as? URL {
            if file.pathExtension.lowercased() == "css" {
                cssFiles.append(file)
            }
        }
        guard !cssFiles.isEmpty else { return "" }
        var combined = ""
        for file in cssFiles.sorted(by: { $0.path < $1.path }) {
            guard let css = try? String(contentsOf: file, encoding: .utf8) else { continue }
            let relative = file.path
                .replacingOccurrences(of: root.path + "/", with: "")
            let chapterPath = relative
            let rewritten = rewriteCSSURLs(in: css, cssPath: chapterPath) { candidate in
                let resource = root.appendingPathComponent(candidate)
                return fileManager.fileExists(atPath: resource.path)
                    ? "\(workspacePrefix)/\(candidate)"
                    : nil
            }
            combined += "\n/* \(relative) */\n\(rewritten)\n"
        }
        return publisherStyleTag(combined, fontSize: fontSize)
    }

    private static func publisherStyleTag(_ css: String, fontSize: CGFloat) -> String {
        let trimmed = css.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }
        return """
        <style>
        \(trimmed)
        html body { font-size: \(Int(fontSize))px !important; }
        </style>
        """
    }

    static func rewriteCSSURLs(
        in css: String,
        cssPath: String,
        resolve: (String) -> String?
    ) -> String {
        var working = css
        // Imported sheets are all inlined too, so drop @import statements.
        working = working.replacingOccurrences(
            of: #"(?i)@import\s+(?:url\()?['"]?[^'")\s]+['"]?\)?\s*;"#,
            with: "",
            options: .regularExpression
        )
        let pattern = #"(?i)url\(\s*['"]?([^'")]+)['"]?\s*\)"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return working }
        let nsCSS = working as NSString
        let matches = regex.matches(
            in: working,
            options: [],
            range: NSRange(location: 0, length: nsCSS.length)
        )
        guard !matches.isEmpty else { return working }
        let cssDirectory = (cssPath as NSString).deletingLastPathComponent
        var result = working
        for match in matches.reversed() {
            let raw = nsCSS.substring(with: match.range(at: 1))
                .trimmingCharacters(in: .whitespacesAndNewlines)
            guard !raw.isEmpty,
                  !raw.hasPrefix("#"),
                  !raw.hasPrefix("data:"),
                  !raw.contains("://") else { continue }
            let withoutFragment = raw.split(separator: "#", maxSplits: 1).first.map(String.init) ?? raw
            let decoded = withoutFragment.removingPercentEncoding ?? withoutFragment
            let combined = cssDirectory.isEmpty ? decoded : "\(cssDirectory)/\(decoded)"
            let normalized = normalizedEPUBPath(combined)
            guard let replacement = resolve(normalized) else { continue }
            result = (result as NSString).replacingCharacters(
                in: match.range,
                with: "url(\"\(replacement)\")"
            )
        }
        return result
    }

    /// Shared wrapper for every WebKit-rendered book. MOBI/AZW/AZW3 and EPUB
    /// share it so all text formats keep the same margins, font size, theme
    /// and chapter separators.
    static func readerDocument(
        body: String,
        fontSize: CGFloat,
        isDark: Bool,
        extraCSS: String = ""
    ) -> String {
        let background = isDark ? "#1b1c1a" : "#f6f5f0"
        let foreground = isDark ? "#e7e4dc" : "#2c302d"
        let linkColor = isDark ? "#8db6a0" : "#3f7560"
        let ruleColor = isDark ? "#3a3b36" : "#d9d8d0"
        let scheme = isDark ? "dark" : "light"
        let lazyBody = addingLazyImageAttributes(to: body)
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
        // Every book body (EPUB, MOBI, FB2, RTF, DOCX, CBZ) passes through the
        // whitelist sanitizer and loads with a strict nonce-based CSP.
        return ReaderHtmlSanitizer.wrapDocument(
            bodyHtml: lazyBody,
            styleCss: baseCSS,
            extraHeadHtml: extraCSS
        )
    }

    /// Images in long illustrated books and comics should not decode until
    /// they approach the viewport. `loading="lazy"` is a no-op on engines that
    /// do not understand it.
    static func addingLazyImageAttributes(to html: String) -> String {
        let pattern = #"<img\b[^>]*>"#
        guard let regex = try? NSRegularExpression(
            pattern: pattern,
            options: [.caseInsensitive]
        ) else {
            return html
        }
        let nsHTML = html as NSString
        let matches = regex.matches(
            in: html,
            options: [],
            range: NSRange(location: 0, length: nsHTML.length)
        )
        guard !matches.isEmpty else { return html }
        var result = html
        for match in matches.reversed() {
            var tag = nsHTML.substring(with: match.range)
            let lower = tag.lowercased()
            var additions = ""
            if !lower.contains("loading=") {
                additions += " loading=\"lazy\""
            }
            if !lower.contains("decoding=") {
                additions += " decoding=\"async\""
            }
            guard !additions.isEmpty, tag.hasSuffix(">") else { continue }
            if tag.hasSuffix("/>") {
                tag = String(tag.dropLast(2)) + additions + "/>"
            } else {
                tag = String(tag.dropLast()) + additions + ">"
            }
            result = (result as NSString).replacingCharacters(
                in: match.range,
                with: tag
            )
        }
        return result
    }

    /// Renders a MOBI, AZW or AZW3 book with the built-in parser. No external
    /// converter is involved, so the app works on a Mac without Calibre.
    static func mobiHTML(from url: URL, fontSize: CGFloat, isDark: Bool) throws -> (htmlURL: URL, accessRoot: URL) {
        let book: MOBIBook
        do {
            book = try MOBIParser.parse(url: url)
        } catch MOBIParseError.encrypted {
            throw ReaderError.mobiDRMProtected
        } catch MOBIParseError.notMOBI {
            throw ReaderError.mobiInvalid
        } catch MOBIParseError.unsupportedCompression(let type) {
            throw ReaderError.mobiUnsupportedCompression(type)
        } catch {
            throw ReaderError.mobiInvalid
        }

        let fileManager = FileManager.default
        let workspace = fileManager.temporaryDirectory
            .appendingPathComponent("IntelReader-MOBI-\(UUID().uuidString)", isDirectory: true)
        try fileManager.createDirectory(at: workspace, withIntermediateDirectories: true)
        if !book.images.isEmpty {
            let imagesDirectory = workspace.appendingPathComponent("Images", isDirectory: true)
            try fileManager.createDirectory(at: imagesDirectory, withIntermediateDirectories: true)
            for (name, data) in book.images {
                try? data.write(to: imagesDirectory.appendingPathComponent(name))
            }
        }

        let body = book.parts
            .map { MOBIParser.bodyContents(of: $0) }
            .joined(separator: "\n<hr class=\"chapter-break\">\n")
        let html = readerDocument(body: body, fontSize: fontSize, isDark: isDark)
        let htmlURL = workspace.appendingPathComponent("intel-reader.html")
        try html.write(to: htmlURL, atomically: true, encoding: .utf8)
        return (htmlURL, workspace)
    }

    static func fb2HTML(
        from url: URL,
        fontSize: CGFloat,
        isDark: Bool
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        do {
            return try FB2Renderer.html(from: url, fontSize: fontSize, isDark: isDark)
        } catch {
            throw ReaderError.fb2Invalid
        }
    }

    static func cbzHTML(
        from url: URL,
        fontSize: CGFloat,
        isDark: Bool
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        do {
            return try ComicRenderer.html(from: url, fontSize: fontSize, isDark: isDark)
        } catch {
            throw ReaderError.comicInvalid
        }
    }

    static func rtfHTML(
        from url: URL,
        fontSize: CGFloat,
        isDark: Bool
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        do {
            return try RTFRenderer.html(from: url, fontSize: fontSize, isDark: isDark)
        } catch {
            throw ReaderError.rtfInvalid
        }
    }

    static func docxHTML(
        from url: URL,
        fontSize: CGFloat,
        isDark: Bool
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        do {
            return try DOCXRenderer.html(from: url, fontSize: fontSize, isDark: isDark)
        } catch {
            throw ReaderError.docxInvalid
        }
    }

    // MARK: - Rendered-book cache

    /// Opening a book used to unzip its EPUB or convert a MOBI/AZW/AZW3 file
    /// for every open. The finished reader HTML is kept in Application Support
    /// and reused until the source file changes, so only the first open is
    /// slow. The entry is keyed by path, size and modification date, which is
    /// enough to notice updated or replaced book files without hashing the
    /// whole book on every click.
    /// Version 6 rebuilds cached reader HTML so every cached page carries the
    /// whitelist-sanitized body and CSP (never pre-sanitizer cached markup).
    private static let contentCacheVersion = "6"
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

    static func plainTextHTML(title: String, text: String, fontSize: CGFloat, isDark: Bool) throws -> (htmlURL: URL, accessRoot: URL) {
        let root = FileManager.default.temporaryDirectory
            .appendingPathComponent("IntelReader-TXT-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)

        let escapedTitle = escapeHTML(title)
        let normalized = text
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        // A whole novel in one text node makes WebKit's multi-column layout
        // pathological (12 s for a 1 MB TXT). Split at blank lines so the
        // pager lays out many ordinary paragraphs instead.
        var blocks: [String] = []
        var currentLines: [String] = []
        let flushBlock = {
            guard !currentLines.isEmpty else { return }
            blocks.append("<p>" + currentLines.joined(separator: "<br>") + "</p>")
            currentLines.removeAll()
        }
        for line in normalized.components(separatedBy: "\n") {
            if line.trimmingCharacters(in: .whitespaces).isEmpty {
                flushBlock()
            } else {
                currentLines.append(escapeHTML(line))
            }
        }
        flushBlock()
        let bodyHTML = blocks.joined(separator: "\n")
        let background = isDark ? "#1b1c1a" : "#f6f5f0"
        let foreground = isDark ? "#e7e4dc" : "#2c302d"
        let plainCSS = """
            :root { color-scheme: light; }
            body {
              margin: 0;
              background: \(background);
              color: \(foreground);
              font-family: Georgia, "Times New Roman", serif;
              font-size: \(Int(fontSize))px;
              line-height: 1.82;
            }
            .page {
              max-width: 760px;
              margin: 0 auto;
              padding: 48px 44px 96px;
              white-space: normal;
              overflow-wrap: break-word;
              word-break: break-word;
            }
            .title {
              font-size: 15px;
              opacity: 0.7;
              margin-bottom: 24px;
            }
            p {
              margin: 0 0 1.1em;
              white-space: pre-wrap;
            }

        """
        let html = ReaderHtmlSanitizer.wrapDocument(
            bodyHtml: """
            <main class="page txt">
              <div class="title">\(escapedTitle)</div>
              <article>\(bodyHTML)</article>
            </main>
            """,
            styleCss: plainCSS
        )

        let htmlURL = root.appendingPathComponent("intel-reader-text.html")
        try html.write(to: htmlURL, atomically: true, encoding: .utf8)
        return (htmlURL, root)
    }

    static func markdownHTML(
        title: String,
        text: String,
        fontSize: CGFloat,
        isDark: Bool,
        sourceURL: URL
    ) throws -> (htmlURL: URL, accessRoot: URL) {
        let root = FileManager.default.temporaryDirectory
            .appendingPathComponent("IntelReader-MD-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)

        let body = MarkdownRenderer.bodyHTML(from: text, sourceURL: sourceURL)
        let escapedTitle = escapeHTML(title)
        let background = isDark ? "#1b1c1a" : "#f6f5f0"
        let foreground = isDark ? "#e7e4dc" : "#2c302d"
        let muted = isDark ? "#9b9b92" : "#70756f"
        let link = isDark ? "#9cc7b0" : "#3f7560"
        let rule = isDark ? "#3a3b36" : "#d9d8d0"
        let codeBackground = isDark ? "rgba(255,255,255,0.075)" : "rgba(35,40,35,0.055)"
        let quoteBackground = isDark ? "rgba(255,255,255,0.035)" : "rgba(35,40,35,0.03)"
        let scheme = isDark ? "dark" : "light"
        let markdownCSS = """
            :root {
              color-scheme: \(scheme);
              --reader-link: \(link);
              --reader-muted: \(muted);
              --reader-rule: \(rule);
              --reader-code-bg: \(codeBackground);
              --reader-quote-bg: \(quoteBackground);
            }
            * { box-sizing: border-box; }
            html, body { margin: 0; padding: 0; }
            body {
              background: \(background);
              color: \(foreground);
              font-family: Georgia, "Songti SC", "STSong", "Times New Roman", serif;
              font-size: \(Int(fontSize))px;
              line-height: 1.85;
            }
            .page {
              max-width: 760px;
              margin: 0 auto;
              padding: 44px 44px 96px;
              overflow-wrap: break-word;
              word-break: break-word;
            }
            .page > :first-child { margin-top: 0; }
            p { margin: 0 0 1.05em; }
            h1, h2, h3, h4, h5, h6 {
              font-weight: 700;
              line-height: 1.35;
              margin: 1.7em 0 0.65em;
            }
            h1 {
              font-size: 1.9em;
              padding-bottom: 0.25em;
              border-bottom: 1px solid var(--reader-rule);
            }
            h2 { font-size: 1.5em; }
            h3 { font-size: 1.25em; }
            h4 { font-size: 1.1em; }
            h5, h6 { font-size: 1em; color: var(--reader-muted); }
            a { color: var(--reader-link); text-decoration: none; }
            a:hover { text-decoration: underline; }
            del { color: var(--reader-muted); }
            code {
              font-family: "SF Mono", Menlo, "PingFang SC", monospace;
              font-size: 0.88em;
              background: var(--reader-code-bg);
              border-radius: 4px;
              padding: 0.12em 0.32em;
            }
            pre {
              background: var(--reader-code-bg);
              border: 1px solid var(--reader-rule);
              border-radius: 6px;
              padding: 14px 16px;
              margin: 0 0 1.2em;
              overflow-x: auto;
              line-height: 1.6;
            }
            pre code {
              background: none;
              padding: 0;
              border-radius: 0;
              font-size: 0.86em;
              white-space: pre;
            }
            blockquote {
              margin: 0 0 1.2em;
              padding: 0.2em 1em;
              border-left: 3px solid var(--reader-rule);
              background: var(--reader-quote-bg);
              color: var(--reader-muted);
            }
            blockquote > :last-child { margin-bottom: 0; }
            ul, ol { margin: 0 0 1.05em; padding-left: 1.7em; }
            li { margin: 0.25em 0; }
            li > ul, li > ol { margin-top: 0.3em; margin-bottom: 0.3em; }
            li p { margin-bottom: 0.5em; }
            .task-list { list-style: none; padding-left: 1.2em; }
            .task-list-item { list-style: none; }
            .task-list-item input { margin-right: 0.45em; vertical-align: -0.05em; }
            hr { border: 0; border-top: 1px solid var(--reader-rule); margin: 2em 0; }
            .table-wrap { overflow-x: auto; margin: 0 0 1.2em; }
            table { border-collapse: collapse; width: 100%; font-size: 0.94em; }
            th, td { border: 1px solid var(--reader-rule); padding: 7px 10px; vertical-align: top; }
            th { text-align: left; font-weight: 700; background: var(--reader-code-bg); }
            img {
              display: block;
              max-width: 100%;
              height: auto;
              margin: 1.1em auto;
              border-radius: 4px;
            }
            .missing-image { color: var(--reader-muted); font-style: italic; }

        """
        let html = ReaderHtmlSanitizer.wrapDocument(
            bodyHtml: "<main class=\"page\">\(body)</main>",
            styleCss: markdownCSS,
            extraHeadHtml: "<title>\(escapedTitle)</title>"
        )

        let htmlURL = root.appendingPathComponent("intel-reader.html")
        try html.write(to: htmlURL, atomically: true, encoding: .utf8)
        return (htmlURL, root)
    }

    private static func escapeHTML(_ string: String) -> String {
        string
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }

    private static func bodyContents(from source: String) -> String {
        let lowercased = source.lowercased()
        guard let startTag = lowercased.range(of: "<body"),
              let startEnd = lowercased.range(of: ">", range: startTag.upperBound..<lowercased.endIndex),
              let endTag = lowercased.range(of: "</body>", range: startEnd.upperBound..<lowercased.endIndex) else {
            return source
        }
        let contents = String(source[startEnd.upperBound..<endTag.lowerBound])
        // EPUB NCX/nav files often point at `file.html#body-id` instead of an
        // element inside the body (Calibre writes body ids this way). The
        // reader only keeps the body's inner HTML, so preserve that id as an
        // empty anchor or those table-of-contents entries cannot jump.
        let startTagText = String(source[startTag.lowerBound..<startEnd.upperBound])
        if let idRange = startTagText.range(
            of: #"(?i)\bid\s*=\s*("([^"]*)"|'([^']*)')"#,
            options: .regularExpression
        ) {
            var value = String(startTagText[idRange])
            if let equals = value.firstIndex(of: "=") {
                value = String(value[value.index(after: equals)...])
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                    .trimmingCharacters(in: CharacterSet(charactersIn: "\"'"))
                    .trimmingCharacters(in: .whitespacesAndNewlines)
            }
            if !value.isEmpty {
                let escaped = value
                    .replacingOccurrences(of: "&", with: "&amp;")
                    .replacingOccurrences(of: "\"", with: "&quot;")
                    .replacingOccurrences(of: "<", with: "&lt;")
                    .replacingOccurrences(of: ">", with: "&gt;")
                return "<a id=\"\(escaped)\"></a>" + contents
            }
        }
        return contents
    }
}

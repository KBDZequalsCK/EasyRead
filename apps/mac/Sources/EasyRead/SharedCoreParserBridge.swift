import Foundation

/// The book formats the shared kernel can render.
enum CoreBookKind: String {
    case epub
    case docx
    case cbz
    case txt
    case mobi
    case rtf
    case fb2
    case md

    /// The kernel renderer for a file extension, or nil when the kernel does
    /// not know the format.
    static func kind(forExtension ext: String) -> CoreBookKind? {
        switch ext.lowercased() {
        case "epub": return .epub
        case "docx": return .docx
        case "cbz": return .cbz
        case "txt": return .txt
        case "mobi", "azw", "azw3": return .mobi
        case "rtf": return .rtf
        case "fb2": return .fb2
        case "md", "markdown": return .md
        default: return nil
        }
    }
}

/// How the kernel's HTML is placed into the reader document.
///
/// The reader's pager script (built by core `buildMacPagerScript`) treats the
/// first `.page` element as the column root, so every kernel document keeps
/// the same wrapper the native renderers used.
enum CoreReaderStyle: String {
    /// A structured book (EPUB, MOBI, FB2, RTF, DOCX).
    case book
    /// A plain-text book (TXT): the reader's fast line-grid path.
    case plainText
    /// A Markdown book.
    case markdown
}

/// One chapter of a kernel-rendered book.
struct CoreRenderedChapter {
    let title: String
    /// Character fraction of the whole book, as the kernel computes it.
    let progress: Double
    /// The HTML anchor of the chapter, when the kernel emitted one.
    let anchorID: String?
    /// The first line of the chapter, used to restore a reading position.
    let locatorText: String?
    let level: Int
    let pageIndex: Int?
}

/// An asset the kernel wrote next to the reader page.
struct CoreRenderedAsset {
    /// The absolute path of the written file.
    let path: String
    /// The path relative to the reader workspace (`assets/...`).
    let relative: String
    let mime: String
    let size: Int
}

/// The result of parsing a book with the shared kernel.
struct CoreRenderedDocument {
    let title: String
    let author: String
    /// The sanitized body fragment the kernel produced.
    let bodyHTML: String
    /// The publisher stylesheet (only filled when publisher styles are on).
    let publisherCSS: String
    /// The complete reader document (CSP wrapper included).
    let documentHTML: String
    let chapters: [CoreRenderedChapter]
    /// The folder the assets were written to; the reader page lives in it.
    let assetDirectory: URL
    let assets: [CoreRenderedAsset]
    /// The asset path of the cover, relative to `assetDirectory`.
    let coverPath: String?
    /// A note about a guessed text encoding.
    let encodingWarning: String
}

/// Why a book could not be parsed.
enum CoreParserError: Error, LocalizedError {
    /// The book file is not on this Mac.
    case fileMissing
    /// The kernel could not read the book.
    case parseFailed(String)
    /// The shared runtime is not available.
    case runtimeUnavailable(String)

    var errorDescription: String? {
        switch self {
        case .fileMissing:
            return "the book file does not exist"
        case .parseFailed(let message):
            return message
        case .runtimeUnavailable(let message):
            return message
        }
    }
}

/// Runs the shared kernel's parsers on the Mac and turns their output into a
/// reader document.
///
/// The bridge owns three steps the platforms used to repeat on their own:
/// running the kernel renderer, writing the kernel's assets next to the
/// reader page and wrapping the body in the reader's CSP document.
enum SharedCoreParserBridge {

    // MARK: - The JavaScript wrapper

    /// Installed into the runtime once per runtime instance.
    ///
    /// The kernel entry point returns the whole `RenderedBook`, including the
    /// asset bytes. This wrapper keeps only the fields the reader needs and
    /// returns them as one JSON string, so the Swift side decodes a plain
    /// value instead of walking a dictionary that crossed the bridge.
    private static let wrapperScript = """
    (function () {
      if (globalThis.__macParseForReader) { return true; }
      globalThis.__macParseForReader = function (path, options) {
        var book = globalThis.__easyReadRenderBook(path, options || {});
        if (options && options.cacheKey && globalThis.__macCacheRenderedBook) {
          globalThis.__macCacheRenderedBook(String(options.cacheKey), book);
        }
        var chapters = [];
        var list = book.chapters || [];
        for (var i = 0; i < list.length; i++) {
          var c = list[i];
          chapters.push({
            title: c.title || '',
            progress: typeof c.progress === 'number' ? c.progress : 0,
            anchorId: c.anchorId || '',
            locatorText: c.locatorText || '',
            level: typeof c.level === 'number' ? c.level : 0,
            pageIndex: typeof c.pageIndex === 'number' ? c.pageIndex : -1
          });
        }
        var assets = [];
        var written = book.assetFiles || [];
        for (var k = 0; k < written.length; k++) {
          assets.push({
            path: written[k].path || '',
            relative: written[k].relative || '',
            mime: written[k].mime || '',
            size: typeof written[k].size === 'number' ? written[k].size : 0
          });
        }
        return JSON.stringify({
          title: book.title || '',
          author: book.author || '',
          html: book.html || '',
          css: book.css || '',
          chapters: chapters,
          assets: assets,
          coverPath: book.coverPath || '',
          error: book.error || '',
          encodingWarning: book.encodingWarning || ''
        });
      };
      return true;
    })()
    """

    private static let installLock = NSLock()
    private static var installedRuntimes: Set<ObjectIdentifier> = []

    private static func installWrapper(on runtime: SharedCoreRuntime) throws {
        let key = ObjectIdentifier(runtime)
        installLock.lock()
        let installed = installedRuntimes.contains(key)
        installLock.unlock()
        if installed { return }
        _ = try runtime.evaluateJSON(wrapperScript, timeout: 60)
        installLock.lock()
        installedRuntimes.insert(key)
        installLock.unlock()
    }

    // MARK: - Parsing

    /// Parses a book with the shared kernel and builds the reader document.
    ///
    /// - Parameters:
    ///   - fileURL: the book on this Mac.
    ///   - kind: the kernel renderer to use.
    ///   - style: how the body is placed into the reader document.
    ///   - workspace: the folder the reader page and the assets go into.
    /// - Throws: `CoreParserError.fileMissing` when the book is gone and
    ///   `CoreParserError.parseFailed` when the kernel cannot read it.
    static func renderDocument(
        fileURL: URL,
        kind: CoreBookKind,
        style: CoreReaderStyle,
        fontSize: CGFloat,
        theme: String,
        publisherStyles: Bool = false,
        title: String = "",
        workspace: URL,
        runtime: SharedCoreRuntime = .shared
    ) throws -> CoreRenderedDocument {
        var isDirectory = false
        if let values = try? fileURL.resourceValues(forKeys: [.isDirectoryKey]) {
            isDirectory = values.isDirectory == true
        }
        guard isDirectory || FileManager.default.fileExists(atPath: fileURL.path) else {
            throw CoreParserError.fileMissing
        }

        let fileManager = FileManager.default
        try fileManager.createDirectory(at: workspace, withIntermediateDirectories: true)

        // iCloud and Apple Books can hand out an EPUB as a folder of files.
        // The kernel reads a ZIP, so the folder is packed into one first.
        var sourceURL = fileURL
        if isDirectory {
            sourceURL = workspace.appendingPathComponent("source.epub")
            guard try packDirectoryEPUB(at: fileURL, into: sourceURL) else {
                throw CoreParserError.parseFailed("EPUB 文件结构无法识别。")
            }
        }

        do {
            try installWrapper(on: runtime)
        } catch {
            throw CoreParserError.runtimeUnavailable("\(error)")
        }

        var options: [String: Any] = [
            "kind": kind.rawValue,
            "assetDirectory": workspace.path,
            "publisherStyles": publisherStyles,
            "cacheKey": bookCacheKey(for: fileURL)
        ]
        if !title.isEmpty { options["title"] = title }

        let raw: String
        do {
            // The kernel may read the book file and write the reader page and
            // its assets into the workspace; nothing else is in scope.
            let scope = SharedCorePathScope(
                readPaths: [sourceURL.path],
                writePaths: [workspace.path]
            )
            let result = try runtime.callJS(
                "__macParseForReader",
                arguments: [sourceURL.path, options],
                timeout: 180,
                scope: scope
            )
            guard let text = result as? String else {
                throw CoreParserError.parseFailed("共享内核没有返回解析结果。")
            }
            raw = text
        } catch let error as CoreParserError {
            throw error
        } catch {
            throw CoreParserError.parseFailed(readableJSError(error))
        }

        let payload = try decodePayload(raw)
        if !payload.error.isEmpty {
            throw CoreParserError.parseFailed(payload.error)
        }
        if payload.html.isEmpty {
            throw CoreParserError.parseFailed("这本书没有可显示的正文。")
        }

        let chapters = payload.chapters.map { chapter in
            CoreRenderedChapter(
                title: chapter.title,
                progress: chapter.progress,
                anchorID: chapter.anchorId.isEmpty ? nil : chapter.anchorId,
                locatorText: chapter.locatorText.isEmpty ? nil : chapter.locatorText,
                level: chapter.level,
                pageIndex: chapter.pageIndex >= 0 ? chapter.pageIndex : nil
            )
        }
        let assets = payload.assets.map { asset in
            CoreRenderedAsset(
                path: asset.path,
                relative: asset.relative,
                mime: asset.mime,
                size: asset.size
            )
        }

        let documentHTML = try makeDocument(
            body: payload.html,
            style: style,
            fontSize: fontSize,
            theme: theme,
            title: title.isEmpty ? payload.title : title,
            publisherCSS: payload.css,
            runtime: runtime
        )

        return CoreRenderedDocument(
            title: payload.title,
            author: payload.author,
            bodyHTML: payload.html,
            publisherCSS: payload.css,
            documentHTML: documentHTML,
            chapters: chapters,
            assetDirectory: workspace,
            assets: assets,
            coverPath: payload.coverPath.isEmpty ? nil : payload.coverPath,
            encodingWarning: payload.encodingWarning
        )
    }

    // MARK: - The reader document

    /// Wraps the kernel's body in the reader's CSP document.
    ///
    /// Core `HtmlSanitizer.sanitizeBody` (single-pass entity rules) sanitizes
    /// the inner body inside JSC and `wrapReaderHtml` assembles the `.page`
    /// shell with the macOS nonce CSP template.
    static func makeDocument(
        body: String,
        style: CoreReaderStyle,
        fontSize: CGFloat,
        theme: String,
        title: String,
        publisherCSS: String,
        runtime: SharedCoreRuntime = .shared
    ) throws -> String {
        let styleCSS: String
        switch style {
        case .book:
            styleCSS = bookCSS(fontSize: fontSize, theme: theme)
        case .plainText:
            styleCSS = plainTextCSS(fontSize: fontSize, theme: theme)
        case .markdown:
            styleCSS = markdownCSS(fontSize: fontSize, theme: theme)
        }
        return try ReaderDocumentBuilder.wrapDocument(
            bodyHtml: body,
            styleCss: styleCSS,
            publisherCSS: publisherCSS,
            title: title,
            style: style.rawValue,
            runtime: runtime
        )
    }

    private static func baseVariables(theme: String) -> String {
        let scheme = ReaderTheme.isDark(theme) ? "dark" : "light"
        return """
        :root {
          color-scheme: \(scheme);
          --reader-link: \(DesignTokens.hex("accent", theme));
          --reader-muted: \(DesignTokens.hex("muted", theme));
          --reader-rule: \(DesignTokens.hex("line", theme));
          --reader-code-bg: \(DesignTokens.hex("surfaceStrong", theme));
          --reader-quote-bg: \(DesignTokens.hex("surface", theme));
        }
        """
    }

    private static func bookCSS(fontSize: CGFloat, theme: String) -> String {
        let background = DesignTokens.hex("bg", theme)
        let foreground = DesignTokens.hex("fg", theme)
        return """
        \(baseVariables(theme: theme))
        html, body { margin: 0; padding: 0; }
        body {
          background: \(background);
          color: \(foreground);
          font-family: Georgia, "Songti SC", "STSong", "Times New Roman", serif;
          font-size: \(Int(fontSize))px;
          line-height: 1.82;
        }
        .page {
          max-width: 760px;
          margin: 0 auto;
          padding: 60px 44px 120px;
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
        img {
          display: block;
          max-width: 100%;
          height: auto;
          margin: 1.1em auto;
        }
        a { color: var(--reader-link); text-decoration: none; }
        a:hover { text-decoration: underline; }
        hr {
          border: 0;
          border-top: 1px solid var(--reader-rule);
          margin: 2em 0;
        }
        .chapter-break { border: 0; border-top: 1px solid var(--reader-rule); margin: 64px 0; }
        .page > section + section {
          margin-top: 2.4em;
          padding-top: 1.6em;
          border-top: 1px solid var(--reader-rule);
        }
        blockquote {
          margin: 0 0 1.2em;
          padding: 0.2em 1em;
          border-left: 3px solid var(--reader-rule);
          background: var(--reader-quote-bg);
          color: var(--reader-muted);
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
        code {
          font-family: "SF Mono", Menlo, "PingFang SC", monospace;
          font-size: 0.88em;
          background: var(--reader-code-bg);
          border-radius: 4px;
          padding: 0.12em 0.32em;
        }
        pre code { background: none; padding: 0; font-size: 0.86em; }
        table { border-collapse: collapse; width: 100%; font-size: 0.94em; }
        th, td { border: 1px solid var(--reader-rule); padding: 7px 10px; vertical-align: top; }
        th { text-align: left; font-weight: 700; background: var(--reader-code-bg); }
        .table-wrap { overflow-x: auto; margin: 0 0 1.2em; }
        """
    }

    private static func plainTextCSS(fontSize: CGFloat, theme: String) -> String {
        let background = DesignTokens.hex("bg", theme)
        let foreground = DesignTokens.hex("fg", theme)
        return """
        :root { color-scheme: \(ReaderTheme.isDark(theme) ? "dark" : "light"); }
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
    }

    private static func markdownCSS(fontSize: CGFloat, theme: String) -> String {
        let background = DesignTokens.hex("bg", theme)
        let foreground = DesignTokens.hex("fg", theme)
        return """
        \(baseVariables(theme: theme))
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
          font-size: 0.86em;
          white-space: pre-wrap;
          overflow: visible;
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
    }

    // MARK: - Pager script, chapters, covers and shared model cache

    private static let pagerScriptLock = NSLock()
    private static var pagerScriptCache: [String: String] = [:]
    private static var pagerScriptCacheOrder: [String] = []

    /// Builds the WKWebView pager script from core `buildMacPagerScript`.
    ///
    /// `needleLiteral` is a ready-made JavaScript string literal (for example
    /// `JSON.stringify(needle)` / `javaScriptStringLiteral`). Returns "" only
    /// when the shared runtime itself is unavailable, so the page falls back
    /// to plain scrolling rather than running a stale Swift script copy.
    static func macPagerScript(
        styleScript: String,
        fallbackProgress: Double,
        textFraction: Double?,
        needleLiteral: String,
        hasAnchor: Bool,
        pageMode: String,
        runtime: SharedCoreRuntime = .shared
    ) -> String {
        let options: [String: Any] = [
            "styleScript": styleScript,
            "fallbackProgress": fallbackProgress,
            "textFraction": textFraction ?? 0,
            "hasTextFraction": textFraction != nil,
            "needleLiteral": needleLiteral,
            "hasAnchor": hasAnchor,
            "pageMode": pageMode,
        ]
        guard JSONSerialization.isValidJSONObject(options),
              let data = try? JSONSerialization.data(withJSONObject: options, options: []),
              let json = String(data: data, encoding: .utf8) else { return "" }

        pagerScriptLock.lock()
        if let cached = pagerScriptCache[json] {
            pagerScriptLock.unlock()
            return cached
        }
        pagerScriptLock.unlock()

        let script: String
        do {
            guard let result = try runtime.callJS("__macBuildPagerScript",
                                                  arguments: [json], timeout: 30) as? String else {
                return ""
            }
            script = result
        } catch {
            NSLog("EasyRead: core pager script unavailable: \(error)")
            return ""
        }

        pagerScriptLock.lock()
        if pagerScriptCache[json] == nil { pagerScriptCacheOrder.append(json) }
        pagerScriptCache[json] = script
        while pagerScriptCacheOrder.count > 8 {
            let oldest = pagerScriptCacheOrder.removeFirst()
            pagerScriptCache.removeValue(forKey: oldest)
        }
        pagerScriptLock.unlock()
        return script
    }

    /// Stable cache identity for one version of a book file (path + size +
    /// modification time). Shared with `bridge.js`'s bounded model cache.
    static func bookCacheKey(for url: URL) -> String {
        let source = url.standardizedFileURL
        let values = try? source.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
        let size = values?.fileSize ?? -1
        let modifiedMs = Int64(((values?.contentModificationDate?.timeIntervalSince1970) ?? 0) * 1000)
        return "\(source.path)|\(size)|\(modifiedMs)"
    }

    /// Table of contents from core's chapter list (rendered with core, never
    /// the deleted Swift format renderers).
    static func coreChapters(
        for url: URL,
        format: String,
        runtime: SharedCoreRuntime = .shared
    ) throws -> [CoreRenderedChapter] {
        let fileManager = FileManager.default
        guard fileManager.fileExists(atPath: url.path) else {
            throw CoreParserError.fileMissing
        }
        let readable = try readableModelSource(for: url)
        defer { readable.cleanup() }

        let options: [String: Any] = [
            "path": url.path,
            "sourcePath": readable.path,
            "format": format,
            "cacheKey": bookCacheKey(for: url),
            "publisherStyles": UserDefaults.standard.bool(forKey: "ReaderPublisherStyles"),
        ]
        let json = try encodeBridgeOptions(options)
        let scope = SharedCorePathScope(readPaths: [readable.path], writePaths: [])
        let raw = try runtime.callJS("__macBookChapters", arguments: [json],
                                     timeout: 120, scope: scope)
        guard let text = raw as? String, let data = text.data(using: .utf8) else {
            throw CoreParserError.parseFailed("共享内核没有返回目录结果。")
        }
        let payload: ChaptersBridgePayload
        do {
            payload = try JSONDecoder().decode(ChaptersBridgePayload.self, from: data)
        } catch {
            throw CoreParserError.parseFailed("共享内核返回了无法读取的目录。")
        }
        if !payload.error.isEmpty {
            throw CoreParserError.parseFailed(payload.error)
        }
        return payload.chapters.map { chapter in
            CoreRenderedChapter(
                title: chapter.title,
                progress: chapter.progress,
                anchorID: chapter.anchorId.isEmpty ? nil : chapter.anchorId,
                locatorText: chapter.locatorText.isEmpty ? nil : chapter.locatorText,
                level: chapter.level,
                pageIndex: chapter.pageIndex >= 0 ? chapter.pageIndex : nil
            )
        }
    }

    /// Cover image bytes extracted by core (`renderForBridge` `coverBase64`).
    static func coreCoverData(
        for url: URL,
        format: String,
        runtime: SharedCoreRuntime = .shared
    ) throws -> Data? {
        guard FileManager.default.fileExists(atPath: url.path) else {
            throw CoreParserError.fileMissing
        }
        let readable = try readableModelSource(for: url)
        defer { readable.cleanup() }

        let options: [String: Any] = [
            "path": url.path,
            "sourcePath": readable.path,
            "format": format,
            "cacheKey": bookCacheKey(for: url),
        ]
        let json = try encodeBridgeOptions(options)
        let scope = SharedCorePathScope(readPaths: [readable.path], writePaths: [])
        let raw = try runtime.callJS("__macExtractCover", arguments: [json],
                                     timeout: 120, scope: scope)
        guard let text = raw as? String, let data = text.data(using: .utf8) else {
            throw CoreParserError.parseFailed("共享内核没有返回封面结果。")
        }
        let payload = try JSONDecoder().decode(CoverBridgePayload.self, from: data)
        if payload.coverBase64.isEmpty { return nil }
        return Data(base64Encoded: payload.coverBase64)
    }

    private struct ChaptersBridgePayload: Decodable {
        struct Chapter: Decodable {
            let title: String
            let level: Int
            let progress: Double
            let anchorId: String
            let locatorText: String
            let pageIndex: Int
        }
        let chapters: [Chapter]
        let error: String
    }

    private struct CoverBridgePayload: Decodable {
        let coverBase64: String
        let coverMime: String
        let error: String
    }

    private static func encodeBridgeOptions(_ object: [String: Any]) throws -> String {
        guard JSONSerialization.isValidJSONObject(object),
              let data = try? JSONSerialization.data(withJSONObject: object, options: []),
              let text = String(data: data, encoding: .utf8) else {
            throw CoreParserError.parseFailed("无法编码共享内核调用参数。")
        }
        return text
    }

    /// Gives JS a readable file path for a book: regular files are used as-is,
    /// EPUB folder packages are packed into a temporary ZIP cleaned up after.
    static func readableModelSource(
        for url: URL
    ) throws -> (path: String, cleanup: () -> Void) {
        var isDirectory = false
        if let values = try? url.resourceValues(forKeys: [.isDirectoryKey]) {
            isDirectory = values.isDirectory == true
        }
        guard isDirectory else { return (url.path, {}) }
        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("EasyRead-Core-Epub-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
        let zipURL = tempDir.appendingPathComponent("source.epub")
        guard try packDirectoryEPUB(at: url, into: zipURL) else {
            try? FileManager.default.removeItem(at: tempDir)
            throw CoreParserError.parseFailed("EPUB 文件结构无法识别。")
        }
        return (zipURL.path, { try? FileManager.default.removeItem(at: tempDir) })
    }

    // MARK: - Helpers

    private static func readableJSError(_ error: Error) -> String {
        var text = String(describing: error)
        let prefix = "JavaScript error: "
        if text.hasPrefix(prefix) { text = String(text.dropFirst(prefix.count)) }
        for line in text.split(separator: "\n", omittingEmptySubsequences: true) {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if !trimmed.isEmpty && !trimmed.contains("@") {
                return String(trimmed.prefix(200))
            }
        }
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    // MARK: - The payload

    private struct Payload: Decodable {
        struct Chapter: Decodable {
            let title: String
            let progress: Double
            let anchorId: String
            let locatorText: String
            let level: Int
            let pageIndex: Int
        }
        struct Asset: Decodable {
            let path: String
            let relative: String
            let mime: String
            let size: Int
        }
        let title: String
        let author: String
        let html: String
        let css: String
        let chapters: [Chapter]
        let assets: [Asset]
        let coverPath: String
        let error: String
        let encodingWarning: String
    }

    private static func decodePayload(_ json: String) throws -> Payload {
        guard let data = json.data(using: .utf8) else {
            throw CoreParserError.parseFailed("共享内核返回了无法读取的结果。")
        }
        do {
            return try JSONDecoder().decode(Payload.self, from: data)
        } catch {
            throw CoreParserError.parseFailed("共享内核返回了无法解析的结果：\(error)")
        }
    }

    // MARK: - Packing an EPUB folder

    /// Packs an EPUB folder into a stored (uncompressed) ZIP file.
    ///
    /// iCloud and Apple Books hand out some EPUBs as a folder of files; the
    /// kernel reads a ZIP, so the folder is packed first. Stored entries keep
    /// the writer simple and need no compressor.
    private static func packDirectoryEPUB(at root: URL, into destination: URL) throws -> Bool {
        let fileManager = FileManager.default
        let mimetype = root.appendingPathComponent("mimetype")
        guard fileManager.fileExists(atPath: mimetype.path),
              fileManager.fileExists(atPath: root.appendingPathComponent("META-INF/container.xml").path) else {
            return false
        }
        guard let enumerator = fileManager.enumerator(
            at: root,
            includingPropertiesForKeys: [.isRegularFileKey],
            options: [.skipsHiddenFiles]
        ) else {
            return false
        }
        var entries: [StoredZipWriter.Entry] = []
        // macOS resolves /var and /tmp to their private counterparts, so the
        // relative path is taken from the resolved roots.
        let resolvedRoot = root.resolvingSymlinksInPath().standardizedFileURL.path
        for case let fileURL as URL in enumerator {
            let values = try? fileURL.resourceValues(forKeys: [.isRegularFileKey])
            guard values?.isRegularFile == true else { continue }
            let resolvedFile = fileURL.resolvingSymlinksInPath().standardizedFileURL.path
            guard resolvedFile.hasPrefix(resolvedRoot + "/") else { continue }
            let name = String(resolvedFile.dropFirst(resolvedRoot.count + 1))
            guard !name.isEmpty, let data = try? Data(contentsOf: fileURL) else { continue }
            entries.append(StoredZipWriter.Entry(name: name, data: data))
        }
        guard !entries.isEmpty else { return false }
        let archive = StoredZipWriter.archive(entries: entries)
        try archive.write(to: destination, options: .atomic)
        return true
    }
}

/// Writes a ZIP file with stored (uncompressed) entries.
enum StoredZipWriter {
    struct Entry {
        let name: String
        let data: Data
    }

    static func archive(entries: [Entry]) -> Data {
        var output = Data()
        var directory = Data()
        var offsets: [Int] = []
        for entry in entries {
            let nameBytes = Array(entry.name.utf8)
            let crc = CRC32.checksum(entry.data)
            offsets.append(output.count)
            // Local file header.
            output.appendUInt32(0x04034B50)
            output.appendUInt16(20)          // version needed
            output.appendUInt16(0x0800)      // UTF-8 names
            output.appendUInt16(0)           // stored
            output.appendUInt16(0)           // time
            output.appendUInt16(0)           // date
            output.appendUInt32(crc)
            output.appendUInt32(UInt32(entry.data.count))
            output.appendUInt32(UInt32(entry.data.count))
            output.appendUInt16(UInt16(nameBytes.count))
            output.appendUInt16(0)           // extra length
            output.append(contentsOf: nameBytes)
            output.append(entry.data)
        }
        for (index, entry) in entries.enumerated() {
            let nameBytes = Array(entry.name.utf8)
            let crc = CRC32.checksum(entry.data)
            // Central directory header.
            directory.appendUInt32(0x02014B50)
            directory.appendUInt16(20)      // version made by
            directory.appendUInt16(20)      // version needed
            directory.appendUInt16(0x0800)
            directory.appendUInt16(0)
            directory.appendUInt16(0)
            directory.appendUInt16(0)
            directory.appendUInt32(crc)
            directory.appendUInt32(UInt32(entry.data.count))
            directory.appendUInt32(UInt32(entry.data.count))
            directory.appendUInt16(UInt16(nameBytes.count))
            directory.appendUInt16(0)       // extra length
            directory.appendUInt16(0)       // comment length
            directory.appendUInt16(0)       // disk number
            directory.appendUInt16(0)       // internal attributes
            directory.appendUInt32(0)       // external attributes
            directory.appendUInt32(UInt32(offsets[index]))
            directory.append(contentsOf: nameBytes)
        }
        let directoryOffset = output.count
        output.append(directory)
        // End of central directory.
        output.appendUInt32(0x06054B50)
        output.appendUInt16(0)
        output.appendUInt16(0)
        output.appendUInt16(UInt16(entries.count))
        output.appendUInt16(UInt16(entries.count))
        output.appendUInt32(UInt32(directory.count))
        output.appendUInt32(UInt32(directoryOffset))
        output.appendUInt16(0)
        return output
    }
}

/// The CRC-32 checksum a ZIP entry needs.
enum CRC32 {
    static func checksum(_ data: Data) -> UInt32 {
        var crc: UInt32 = 0xFFFF_FFFF
        for byte in data {
            crc ^= UInt32(byte)
            for _ in 0..<8 {
                let mask = UInt32(bitPattern: -Int32(crc & 1))
                crc = (crc >> 1) ^ (0xEDB8_8320 & mask)
            }
        }
        return crc ^ 0xFFFF_FFFF
    }
}

private extension Data {
    mutating func appendUInt16(_ value: UInt16) {
        append(contentsOf: [UInt8(value & 0xFF), UInt8((value >> 8) & 0xFF)])
    }

    mutating func appendUInt32(_ value: UInt32) {
        append(contentsOf: [
            UInt8(value & 0xFF),
            UInt8((value >> 8) & 0xFF),
            UInt8((value >> 16) & 0xFF),
            UInt8((value >> 24) & 0xFF)
        ])
    }
}

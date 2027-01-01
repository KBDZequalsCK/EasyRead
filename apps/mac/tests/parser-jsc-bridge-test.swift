//
//  parser-jsc-bridge-test.swift
//  EasyRead macOS client — shared-core parser bridge tests
//
//  Exercises the production parser bridge
//  (Sources/EasyRead/SharedCoreParserBridge.swift) against the real shared
//  kernel (packages/core) running on JavaScriptCore:
//
//    1. a real EPUB (container.xml + OPF + NCX + 3 chapters + an embedded
//       PNG) is parsed: title, author, chapters, text and the written image
//       asset are checked;
//    2. the reader document carries the pager's `.page` root, a strict
//       nonce CSP and the shared theme colours;
//    3. TXT is parsed in UTF-8 and in GBK (the kernel detects the encoding);
//    4. Markdown, FB2, RTF and DOCX are parsed and their text shows up;
//    5. an EPUB folder (iCloud style) is packed and parsed;
//    6. a missing file raises the "missing file" error, a broken book raises
//       a readable error and the runtime stays usable;
//    7. a malicious book (script tag, event handler) comes out sanitized.
//
//  Everything happens inside a temporary directory; no user library, no
//  keychain and no network are touched.
//
//  Usage:
//    parser-jsc-bridge-test --resources <dir> --fixtures <dir> --workspace <dir>
//

import Foundation

// MARK: - Assertions

enum TestLog {
    static var checkCount = 0
    static var failureNames: [String] = []

    static func check(_ condition: Bool, _ name: String, _ detail: String = "") {
        checkCount += 1
        if condition {
            print("  ok    \(name)")
        } else {
            failureNames.append(detail.isEmpty ? name : "\(name) — \(detail)")
            print("  FAIL  \(name) \(detail)")
        }
    }

    static func equal<T: Equatable>(_ actual: T, _ expected: T, _ name: String) {
        check(actual == expected, name, "expected \(expected), got \(actual)")
    }

    static func report() {
        print("\n=== Summary ===")
        print("  checks: \(checkCount), failures: \(failureNames.count)")
        for name in failureNames {
            print("  FAILED: \(name)")
        }
    }
}

// MARK: - Helpers

/// A file inside the fixtures folder.
func fixture(_ name: String, _ root: URL) -> URL {
    root.appendingPathComponent(name)
}

/// A fresh workspace folder for one rendered book.
func makeWorkspace(_ root: URL, _ name: String) throws -> URL {
    let directory = root.appendingPathComponent("workspaces/\(name)", isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory
}

/// Renders a book through the bridge.
func render(
    _ runtime: SharedCoreRuntime,
    _ url: URL,
    kind: CoreBookKind,
    style: CoreReaderStyle,
    workspace: URL,
    theme: String = "paper",
    fontSize: CGFloat = 19,
    publisherStyles: Bool = false,
    title: String = ""
) throws -> CoreRenderedDocument {
    try SharedCoreParserBridge.renderDocument(
        fileURL: url,
        kind: kind,
        style: style,
        fontSize: fontSize,
        theme: theme,
        publisherStyles: publisherStyles,
        title: title,
        workspace: workspace,
        runtime: runtime
    )
}

/// The nonce of the reader document's CSP.
func nonce(in document: String) -> String? {
    guard let range = document.range(of: "script-src 'nonce-") else { return nil }
    let rest = document[range.upperBound...]
    let end = rest.firstIndex(where: { $0 == "'" }) ?? rest.endIndex
    return String(rest[rest.startIndex..<end])
}

// MARK: - The tests

@main
struct ParserJSCBridgeTests {
    static func main() {
        var resources: String?
        var fixtures: String?
        var workspace: String?
        var arguments = Array(CommandLine.arguments.dropFirst())
        var index = 0
        while index < arguments.count {
            switch arguments[index] {
            case "--resources": resources = index + 1 < arguments.count ? arguments[index + 1] : nil; index += 2
            case "--fixtures": fixtures = index + 1 < arguments.count ? arguments[index + 1] : nil; index += 2
            case "--workspace": workspace = index + 1 < arguments.count ? arguments[index + 1] : nil; index += 2
            default: index += 1
            }
        }
        guard let resourcesPath = resources,
              let fixturesPath = fixtures,
              let workspacePath = workspace else {
            print("usage: parser-jsc-bridge-test --resources <dir> --fixtures <dir> --workspace <dir>")
            exit(2)
        }
        let resourcesURL = URL(fileURLWithPath: resourcesPath)
        let fixturesURL = URL(fileURLWithPath: fixturesPath)
        let workspaceURL = URL(fileURLWithPath: workspacePath)

        do {
            let runtime = try SharedCoreRuntime(scriptDirectory: resourcesURL)
            try runTests(runtime: runtime, fixtures: fixturesURL, workspace: workspaceURL)
        } catch {
            TestLog.check(false, "测试运行没有崩溃", "\(error)")
        }

        TestLog.report()
        exit(TestLog.failureNames.isEmpty ? 0 : 1)
    }

    static func runTests(runtime: SharedCoreRuntime, fixtures: URL, workspace: URL) throws {
        try FileManager.default.createDirectory(at: workspace, withIntermediateDirectories: true)

        // -----------------------------------------------------------
        print("\n### 1. EPUB")
        // -----------------------------------------------------------
        let epubURL = fixture("book.epub", fixtures)
        let epub = try render(
            runtime, epubURL,
            kind: .epub, style: .book,
            workspace: try makeWorkspace(workspace, "epub")
        )
        TestLog.equal(epub.title, "原型测试书", "EPUB 标题")
        TestLog.equal(epub.author, "EasyRead", "EPUB 作者")
        TestLog.equal(epub.chapters.count, 3, "EPUB 章节数")
        TestLog.check(epub.chapters.first?.title.contains("第一章") == true,
                      "EPUB 章节标题来自 NCX",
                      epub.chapters.first?.title ?? "")
        TestLog.check(epub.bodyHTML.contains("清晨的雾气"), "EPUB 正文包含第一章")
        TestLog.check(epub.bodyHTML.contains("灯塔在夜里亮起来"), "EPUB 正文包含第三章")
        TestLog.check(epub.bodyHTML.contains("<section"), "EPUB 正文按章节分段")
        // The kernel's text model is not transferred any more: it holds a
        // whole book and nothing in the app reads it.
        TestLog.check(!epub.chapters.isEmpty, "EPUB 章节表非空")

        // The embedded PNG must be on disk, inside the reader workspace.
        TestLog.check(!epub.assets.isEmpty, "EPUB 内嵌图片已落盘",
                      "\(epub.assets.count) 个资源")
        if let asset = epub.assets.first {
            TestLog.check(FileManager.default.fileExists(atPath: asset.path),
                          "EPUB 图片文件存在", asset.path)
            TestLog.check(asset.path.hasPrefix(epub.assetDirectory.path),
                          "EPUB 图片在 accessRoot 之内", asset.path)
            TestLog.check(asset.relative.hasPrefix("assets/"),
                          "EPUB 图片使用 assets 相对路径", asset.relative)
            TestLog.check(epub.bodyHTML.contains(asset.relative),
                          "EPUB 正文引用了落盘的图片", asset.relative)
            let size = (try? FileManager.default.attributesOfItem(atPath: asset.path)[.size] as? Int) ?? 0
            TestLog.check((size ?? 0) > 0, "EPUB 图片不是空文件", "\(size ?? 0) 字节")
        }

        // The reader document.
        let document = epub.documentHTML
        TestLog.check(document.lowercased().contains("<!doctype html>"), "阅读文档是完整 HTML")
        TestLog.check(document.contains("Content-Security-Policy"), "阅读文档带 CSP")
        TestLog.check(document.contains("script-src 'nonce-"), "CSP 只允许带 nonce 的脚本")
        TestLog.check(document.contains("default-src 'none'"), "CSP 默认拒绝所有来源")
        TestLog.check(document.contains("img-src 'self' file: data: blob: easyread-comic: https:;"),
                      "CSP img-src 允许本地、漫画协议与 https: 图片")
        TestLog.check(document.contains("connect-src 'none'"), "CSP connect-src 仍为 'none'")
        let nonceValue = nonce(in: document)
        TestLog.check(nonceValue != nil && nonceValue!.count >= 16,
                      "CSP 里有随机 nonce", nonceValue ?? "无")
        // The core pager script (buildMacPagerScript) reads the first `.page`
        // element as its column root.
        TestLog.check(document.contains("class=\"page core-book\""),
                      "阅读文档带翻页脚本需要的 .page 根节点")
        TestLog.check(document.contains("#fcfbf7"), "阅读文档使用共享色板的背景色")
        TestLog.check(document.contains("font-size: 19px"), "阅读文档使用请求的字号")
        TestLog.check(!document.lowercased().contains("<script"), "阅读文档没有脚本标签")

        // Multi-level NCX with a #fragment target: anchorId points at the real
        // prefixed element id (c0-sec1), while the section keeps id="epub-h-0".
        let anchoredEpub = try render(
            runtime, fixture("book-anchors.epub", fixtures),
            kind: .epub, style: .book,
            workspace: try makeWorkspace(workspace, "epub-anchors")
        )
        TestLog.equal(anchoredEpub.chapters.count, 2, "EPUB 多级 NCX 目录项数可多于 spine 文件数（1 个 spine，2 条目录）")
        TestLog.check(anchoredEpub.chapters.map(\.level) == [0, 1],
                      "EPUB 多级 NCX 保留 level 层级", "\(anchoredEpub.chapters.map(\.level))")
        TestLog.equal(anchoredEpub.chapters.first?.anchorID, "epub-h-0",
                      "EPUB 无 fragment 目录项回退到外层 section id")
        let fragmentAnchor = anchoredEpub.chapters.dropFirst().first?.anchorID ?? ""
        TestLog.check(!fragmentAnchor.isEmpty && fragmentAnchor != "epub-h-0" && fragmentAnchor.hasPrefix("c0-"),
                      "EPUB fragment 目录项 anchorId 指向带前缀的真实元素 id", fragmentAnchor)
        TestLog.check(anchoredEpub.bodyHTML.contains("id=\"epub-h-0\"") &&
                      anchoredEpub.bodyHTML.contains("id=\"\(fragmentAnchor)\"") &&
                      anchoredEpub.documentHTML.contains("id=\"\(fragmentAnchor)\""),
                      "EPUB 锚点 id 在外层 section 与包装后 HTML 中均存在")
        TestLog.check(anchoredEpub.bodyHTML.contains("href=\"#\(fragmentAnchor)\"") &&
                      anchoredEpub.documentHTML.contains("href=\"#\(fragmentAnchor)\""),
                      "EPUB 页内 href 重写为 #cK-... 并在包装后保留")

        // -----------------------------------------------------------
        print("\n### 2. TXT（UTF-8 与 GBK）")
        // -----------------------------------------------------------
        let txt = try render(
            runtime, fixture("book.txt", fixtures),
            kind: .txt, style: .plainText,
            workspace: try makeWorkspace(workspace, "txt")
        )
        TestLog.check(txt.bodyHTML.contains("第一章"), "TXT 正文包含章节标题")
        TestLog.check(txt.bodyHTML.contains("这是一段用于验证编码的中文正文"),
                      "TXT 正文包含中文段落")
        TestLog.check(txt.bodyHTML.contains("<h2 class=\"ch-heading\">第一章 出发</h2>") &&
                      !txt.bodyHTML.contains("<p>第一章 出发</p>"),
                      "TXT 章标题输出独立 <h2 class=\"ch-heading\"> 而非正文 <p>")
        TestLog.check(txt.bodyHTML.contains("<section class=\"txt-chapter\" id=\"txt-h-0\">"),
                      "TXT 章节包裹在 txt-chapter section 内")
        TestLog.check(txt.documentHTML.contains("<h2 class=\"ch-heading\">第一章 出发</h2>"),
                      "TXT <h2 class=\"ch-heading\"> 经桥接二次 sanitize 与 CSP 包装后保留")
        TestLog.check(txt.documentHTML.contains("class=\"page txt\""),
                      "TXT 使用纯文本阅读版式")
        TestLog.check(txt.documentHTML.contains("<main class=\"page txt\">"),
                      "TXT 文档外层可信 <main class=\"page txt\"> 保留")
        TestLog.check(txt.documentHTML.contains("<div class=\"title\">"), "TXT 文档带标题")

        let gbk = try render(
            runtime, fixture("book-gbk.txt", fixtures),
            kind: .txt, style: .plainText,
            workspace: try makeWorkspace(workspace, "txt-gbk")
        )
        TestLog.check(gbk.bodyHTML.contains("这是一段用于验证编码的中文正文"),
                      "GBK 文本被正确解码")
        TestLog.check(!gbk.bodyHTML.contains("\u{FFFD}"), "GBK 文本没有乱码替换符")

        // -----------------------------------------------------------
        print("\n### 3. Markdown / FB2 / RTF / DOCX")
        // -----------------------------------------------------------
        let markdown = try render(
            runtime, fixture("book.md", fixtures),
            kind: .md, style: .markdown,
            workspace: try makeWorkspace(workspace, "md")
        )
        TestLog.check(markdown.bodyHTML.contains("<h1"), "Markdown 渲染出标题")
        TestLog.check(markdown.bodyHTML.contains("共享内核"), "Markdown 正文正确")
        TestLog.check(markdown.bodyHTML.contains("<strong>"), "Markdown 渲染出强调")
        TestLog.check(markdown.documentHTML.contains("class=\"page\""),
                      "Markdown 文档带 .page 根节点")
        TestLog.check(markdown.documentHTML.contains("<main class=\"page\">") &&
                      markdown.documentHTML.contains("<span class=\"task-checkbox\"") &&
                      markdown.documentHTML.contains("☐") && markdown.documentHTML.contains("☑"),
                      "Markdown 任务列表 <span class=\"task-checkbox\"> 在 CSP 文档中保留")
        TestLog.check(markdown.documentHTML.contains("src=\"https://cdn.example.com/pic.png\"") &&
                      markdown.documentHTML.contains("img-src 'self' file: data: blob: easyread-comic: https:;"),
                      "Markdown https: 图片 src 与 img-src https: 在文档中保留")
        TestLog.check(!markdown.documentHTML.contains("http://evil.example/pic.png"),
                      "Markdown 非回环 http: 图片仍被剥除")
        TestLog.check(markdown.documentHTML.contains("<u>下划线文字</u>") &&
                      markdown.documentHTML.contains("<br>") &&
                      !markdown.documentHTML.contains("__mdBad"),
                      "Markdown <u>/<br> 保留且 <script> 连内容剥除")

        let fb2 = try render(
            runtime, fixture("book.fb2", fixtures),
            kind: .fb2, style: .book,
            workspace: try makeWorkspace(workspace, "fb2")
        )
        TestLog.check(fb2.bodyHTML.contains("这是 FB2 的第一段正文"), "FB2 正文正确")
        TestLog.check(fb2.title.contains("测试 FB2"), "FB2 标题正确", fb2.title)
        TestLog.check(fb2.chapters.count > 0, "FB2 有章节", "\(fb2.chapters.count)")

        let rtf = try render(
            runtime, fixture("book.rtf", fixtures),
            kind: .rtf, style: .book,
            workspace: try makeWorkspace(workspace, "rtf")
        )
        TestLog.check(rtf.bodyHTML.contains("RTF 正文第一段"), "RTF 正文正确")
        TestLog.check(rtf.bodyHTML.contains("中文"), "RTF 的 Unicode 转义正确")

        let docx = try render(
            runtime, fixture("book.docx", fixtures),
            kind: .docx, style: .book,
            workspace: try makeWorkspace(workspace, "docx")
        )
        TestLog.check(docx.bodyHTML.contains("DOCX 正文第一段"), "DOCX 正文正确")
        TestLog.check(docx.bodyHTML.contains("DOCX 第二段"), "DOCX 多个段落正确")
        TestLog.check(docx.bodyHTML.contains("<table") && docx.bodyHTML.contains("<td") &&
                      docx.bodyHTML.contains("colspan=\"2\"") && docx.bodyHTML.contains("rowspan=\"2\""),
                      "DOCX 输出真实 <table>/<td> 与 colspan/rowspan")
        TestLog.check(docx.documentHTML.contains("<main class=\"page core-book\">") &&
                      docx.documentHTML.contains("<table style=\"border-collapse:collapse\">") &&
                      docx.documentHTML.contains("colspan=\"2\"") &&
                      docx.documentHTML.contains("rowspan=\"2\"") &&
                      docx.documentHTML.contains("style=\"border:1px solid currentColor;padding:4px\""),
                      "DOCX <table> 样式与 colspan/rowspan 经二次 sanitize 和 CSP 包装后完整保留")

        // -----------------------------------------------------------
        print("\n### 4. EPUB 文件夹（iCloud 形式）")
        // -----------------------------------------------------------
        let folderBook = fixture("book.epub", fixtures).deletingLastPathComponent()
            .appendingPathComponent("book-folder", isDirectory: true)
        if FileManager.default.fileExists(atPath: folderBook.path) {
            let packaged = try render(
                runtime, folderBook,
                kind: .epub, style: .book,
                workspace: try makeWorkspace(workspace, "epub-folder")
            )
            TestLog.equal(packaged.title, "原型测试书", "EPUB 文件夹标题")
            TestLog.equal(packaged.chapters.count, 3, "EPUB 文件夹章节数")
            TestLog.check(packaged.bodyHTML.contains("清晨的雾气"), "EPUB 文件夹正文正确")
        } else {
            TestLog.check(false, "EPUB 文件夹夹具存在", folderBook.path)
        }

        // -----------------------------------------------------------
        print("\n### 5. 错误处理")
        // -----------------------------------------------------------
        let missing = try makeWorkspace(workspace, "missing")
        do {
            _ = try render(
                runtime, fixture("does-not-exist.epub", fixtures),
                kind: .epub, style: .book, workspace: missing
            )
            TestLog.check(false, "文件不存在时抛出错误")
        } catch let error as CoreParserError {
            if case .fileMissing = error {
                TestLog.check(true, "文件不存在时抛出 fileMissing")
            } else {
                TestLog.check(false, "文件不存在时抛出 fileMissing", "\(error)")
            }
        }

        do {
            _ = try render(
                runtime, fixture("broken.epub", fixtures),
                kind: .epub, style: .book,
                workspace: try makeWorkspace(workspace, "broken")
            )
            TestLog.check(false, "损坏的文件抛出可读错误")
        } catch let error as CoreParserError {
            switch error {
            case .parseFailed(let message):
                TestLog.check(!message.isEmpty, "损坏的文件抛出可读错误", message)
            default:
                TestLog.check(false, "损坏的文件抛出可读错误", "\(error)")
            }
        }

        // -----------------------------------------------------------
        print("\n### 6. 恶意内容")
        // -----------------------------------------------------------
        let malicious = try render(
            runtime, fixture("malicious.epub", fixtures),
            kind: .epub, style: .book,
            workspace: try makeWorkspace(workspace, "malicious")
        )
        let lowered = malicious.documentHTML.lowercased()
        TestLog.check(!lowered.contains("<script"), "恶意书里的脚本标签被删除")
        TestLog.check(!lowered.contains("onerror="), "恶意书里的事件属性被删除")
        TestLog.check(!lowered.contains("javascript:"), "恶意书里的 javascript 链接被删除")
        TestLog.check(!lowered.contains("onclick="), "恶意书里的 onclick 属性被删除")
        TestLog.check(
            malicious.documentHTML.contains("清晨的雾气还没有散尽"),
            "恶意书的正常正文保留"
        )
        TestLog.check(
            malicious.documentHTML.contains("恶意属性"),
            "恶意标签里的文字内容保留"
        )

        // -----------------------------------------------------------
        print("\n### 7. 运行时仍然可用")
        // -----------------------------------------------------------
        let again = try render(
            runtime, epubURL,
            kind: .epub, style: .book,
            workspace: try makeWorkspace(workspace, "epub-again")
        )
        TestLog.equal(again.chapters.count, 3, "出错之后运行时依然可用")

        // -----------------------------------------------------------
        print("\n### 8. 第二波收敛桥接入口（脚本 / 目录 / 封面 / 位置）")
        // -----------------------------------------------------------
        let pagerOpts: [String: Any] = [
            "styleScript": "body { color: red; }",
            "fallbackProgress": 0.3,
            "textFraction": 0.25,
            "hasTextFraction": true,
            "needleLiteral": "\"起点\"",
            "hasAnchor": true,
            "pageMode": "horizontal",
        ]
        let bridgePager = SharedCoreParserBridge.macPagerScript(
            styleScript: "body { color: red; }",
            fallbackProgress: 0.3,
            textFraction: 0.25,
            needleLiteral: "\"起点\"",
            hasAnchor: true,
            pageMode: "horizontal",
            runtime: runtime
        )
        let directPager = (try? runtime.callJS("EasyReadCore.buildMacPagerScript",
                                               arguments: [pagerOpts], timeout: 30)) as? String
        TestLog.check(!bridgePager.isEmpty && bridgePager == directPager,
                      "macPagerScript 与 core buildMacPagerScript 逐字节一致")
        TestLog.check(bridgePager.contains("var initialTextFraction = 0.25;") &&
                      bridgePager.contains("var initialPageMode = \"horizontal\";"),
                      "macPagerScript 参数插值正确")

        let nilFractionPager = SharedCoreParserBridge.macPagerScript(
            styleScript: "",
            fallbackProgress: 0,
            textFraction: nil,
            needleLiteral: "\"\"",
            hasAnchor: false,
            pageMode: "scroll",
            runtime: runtime
        )
        TestLog.check(nilFractionPager.contains("var initialTextFraction = null;"),
                      "textFraction 为 nil 时生成 null 字面量")

        let epubCoreChapters = try SharedCoreParserBridge.coreChapters(
            for: epubURL, format: "EPUB", runtime: runtime
        )
        TestLog.equal(epubCoreChapters.count, 3, "coreChapters 返回 3 章目录")
        TestLog.check(epubCoreChapters.map(\.anchorID) == epub.chapters.map(\.anchorID) &&
                      epubCoreChapters.allSatisfy { chapter in
                          guard let anchor = chapter.anchorID, !anchor.isEmpty else { return false }
                          return epub.documentHTML.contains("id=\"\(anchor)\"")
                      },
                      "coreChapters 锚点与渲染章节一致且每个锚点 id 都在 HTML 里存在")

        let anchoredCoreChapters = try SharedCoreParserBridge.coreChapters(
            for: fixture("book-anchors.epub", fixtures), format: "EPUB", runtime: runtime
        )
        TestLog.check(anchoredCoreChapters.map(\.anchorID) == anchoredEpub.chapters.map(\.anchorID) &&
                      anchoredCoreChapters.contains { ($0.anchorID ?? "") == fragmentAnchor } &&
                      anchoredCoreChapters.allSatisfy { chapter in
                          guard let anchor = chapter.anchorID, !anchor.isEmpty else { return false }
                          return anchoredEpub.documentHTML.contains("id=\"\(anchor)\"")
                      },
                      "带 fragment 的 EPUB coreChapters 锚点（含 \(fragmentAnchor)）与 HTML id 一致")

        let txtCoreChapters = try SharedCoreParserBridge.coreChapters(
            for: fixture("book.txt", fixtures), format: "TXT", runtime: runtime
        )
        TestLog.check(!txtCoreChapters.isEmpty && (txtCoreChapters[0].anchorID ?? "").hasPrefix("txt-h-"),
                      "TXT coreChapters 返回带 txt-h- 锚点的目录")

        // Synthetic FB2 with a coverpage binary verifies coverBase64 bytes.
        let coverPngBytes = Data([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 11, 22, 33, 44])
        let coverFB2 = """
        <?xml version="1.0" encoding="utf-8"?>
        <FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
          <description><title-info><book-title>封面桥测试</book-title></title-info></description>
          <coverpage><image l:href="#cov"/></coverpage>
          <body><section><title><p>第一节</p></title><p>正文内容。</p></section></body>
          <binary id="cov" content-type="image/png">\(coverPngBytes.base64EncodedString())</binary>
        </FictionBook>
        """
        let coverDir = try makeWorkspace(workspace, "cover-fixtures")
        let coverURL = coverDir.appendingPathComponent("cover.fb2")
        try coverFB2.write(to: coverURL, atomically: true, encoding: .utf8)
        let extractedCover = try SharedCoreParserBridge.coreCoverData(for: coverURL, format: "FB2", runtime: runtime)
        TestLog.check(extractedCover == coverPngBytes, "coreCoverData 返回 core 提取的 FB2 封面原始字节")

        let gbkPct = try CorePositionBridge.positionPercent(
            forFileAt: fixture("book-gbk.txt", fixtures), format: "TXT", localFraction: 0.5, runtime: runtime
        )
        TestLog.check(gbkPct != nil && gbkPct! > 0 && gbkPct! < 100,
                      "GBK TXT 位置百分比在 JSC 内通过 core textModel 计算", "\(String(describing: gbkPct))")
        let gbkCloudFraction = try CorePositionBridge.localFractionFromCloud(
            forFileAt: fixture("book-gbk.txt", fixtures), format: "TXT",
            entry: ["readText": "清晨的雾气", "progress": "20"], percent: 20, runtime: runtime
        )
        TestLog.check(gbkCloudFraction >= 0 && gbkCloudFraction <= 1,
                      "云端百分比到本地比例换算走 core SyncRules.remotePosition")

        // -----------------------------------------------------------
        print("\n### 9. RTF 代码页（euc-kr / windows-1251）经 native decodeText 端到端解码")
        // -----------------------------------------------------------
        let rtfDir = try makeWorkspace(workspace, "rtf-codepages")
        let eucKrEncoding = String.Encoding(
            rawValue: CFStringConvertEncodingToNSStringEncoding(
                CFStringEncoding(CFStringEncodings.EUC_KR.rawValue)
            )
        )
        if let krBytes = "한국어 본문".data(using: eucKrEncoding) {
            let hex = krBytes.map { String(format: "\\'%02x", $0) }.joined()
            let rtf = "{\\rtf1\\ansi\\ansicpg949\\deff0\r\n\\f0\\fs24 " + hex + "\\par\r\n}"
            let krURL = rtfDir.appendingPathComponent("korean.rtf")
            try Data(rtf.utf8).write(to: krURL)
            let krBook = try render(
                runtime, krURL, kind: .rtf, style: .book,
                workspace: try makeWorkspace(workspace, "rtf-kr")
            )
            TestLog.check(krBook.bodyHTML.contains("한국어 본문") &&
                          !krBook.bodyHTML.contains("\u{FFFD}") &&
                          krBook.encodingWarning.isEmpty &&
                          krBook.documentHTML.contains("한국어 본문"),
                          "RTF ansicpg949 韩文经 native decodeText(euc-kr) 正确解码且无 encodingWarning",
                          "warning=\(krBook.encodingWarning)")
        } else {
            TestLog.check(false, "韩文测试字节可从 UTF-16 编码为 EUC-KR")
        }

        if let cyrBytes = "Привет мир".data(using: .windowsCP1251) {
            let hex = cyrBytes.map { String(format: "\\'%02x", $0) }.joined()
            let rtf = "{\\rtf1\\ansi\\ansicpg1251\\deff0\r\n\\f0\\fs24 " + hex + "\\par\r\n}"
            let cyrURL = rtfDir.appendingPathComponent("cyrillic.rtf")
            try Data(rtf.utf8).write(to: cyrURL)
            let cyrBook = try render(
                runtime, cyrURL, kind: .rtf, style: .book,
                workspace: try makeWorkspace(workspace, "rtf-cp1251")
            )
            TestLog.check(cyrBook.bodyHTML.contains("Привет мир") &&
                          !cyrBook.bodyHTML.contains("\u{FFFD}") &&
                          cyrBook.encodingWarning.isEmpty &&
                          cyrBook.documentHTML.contains("Привет мир"),
                          "RTF ansicpg1251 西里尔经 native decodeText(windows-1251) 正确解码且无 encodingWarning",
                          "warning=\(cyrBook.encodingWarning)")
        } else {
            TestLog.check(false, "西里尔测试字节可编码为 windows-1251")
        }
    }
}

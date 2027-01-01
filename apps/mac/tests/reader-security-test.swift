import Foundation

@main
struct ReaderSecurityTest {
    static func main() {
        var checks = 0
        var failures = 0

        func check(_ name: String, _ ok: Bool, _ detail: String = "") {
            checks += 1
            if ok { return }
            failures += 1
            print("FAIL: \(name)\(detail.isEmpty ? "" : "  -> \(detail)")")
        }

        func lower(_ s: String) -> String { s.lowercased() }

        var resourcesURL: URL? = nil
        let args = Array(CommandLine.arguments.dropFirst())
        var argIndex = 0
        while argIndex < args.count {
            if args[argIndex] == "--resources", argIndex + 1 < args.count {
                resourcesURL = URL(fileURLWithPath: args[argIndex + 1])
                argIndex += 2
            } else {
                argIndex += 1
            }
        }

        let runtime: SharedCoreRuntime
        do {
            if let resourcesURL {
                runtime = try SharedCoreRuntime(scriptDirectory: resourcesURL)
            } else {
                runtime = try SharedCoreRuntime()
            }
        } catch {
            print("FAIL: could not start SharedCoreRuntime for reader security test: \(error)")
            exit(1)
        }

        func sanitize(_ html: String) -> String {
            do {
                return try ReaderDocumentBuilder.sanitizeBody(html, runtime: runtime)
            } catch {
                failures += 1
                print("FAIL: bridge sanitizeBody threw: \(error)")
                return ""
            }
        }

        // 1. Script removal and dangerous containers through the JSC bridge + core HtmlSanitizer.
        let payload = """
        <p id="intro" class="lead" onclick="alert(1)" onmouseover=evil()>Hello <b>world</b></p>
        <script>alert('book')</script>
        <script src="https://evil.example/x.js"></script>
        <iframe src="https://evil.example" srcdoc="<script>alert(1)</script>">fallback</iframe>
        <object data="x"><param name="movie" value="x"></object>
        <embed src="evil.swf"><form action="https://evil.example"><input name="q" value="v"><button>go</button></form>
        <link rel="stylesheet" href="https://evil.example/a.css">
        <meta http-equiv="refresh" content="0;url=https://evil.example">
        <base href="https://evil.example/">
        <style>body { background: url('https://evil.example/track'); }</style>
        <svg onload=alert(1)><script>alert(2)</script><circle/></svg>
        <math href="javascript:alert(1)"><mtext>math</mtext></math>
        <template><img src=x onerror=alert(1)></template>
        <noscript><p>noscript content</p></noscript>
        <applet code="X"></applet><select><option>opt</option></select><textarea>txt</textarea>
        """
        let cleaned = sanitize(payload)
        let lowerCleaned = lower(cleaned)
        check("no <script tag survives", !lowerCleaned.contains("<script"))
        check("no script body text survives", !cleaned.contains("alert('book')") && !cleaned.contains("alert(2)"))
        check("no iframe/object/embed/form survives",
              !lowerCleaned.contains("<iframe") && !lowerCleaned.contains("<object") &&
              !lowerCleaned.contains("<embed") && !lowerCleaned.contains("<form"))
        check("iframe fallback text inside iframe is dropped too", !cleaned.contains("fallback"))
        check("input/button/select/textarea and their contents dropped",
              !lowerCleaned.contains("<input") && !lowerCleaned.contains("<button") &&
              !cleaned.contains("opt") && !cleaned.contains("txt") && !cleaned.contains(">go<"))
        check("link/meta/base/style tags and style body removed",
              !lowerCleaned.contains("<link") && !lowerCleaned.contains("<meta") &&
              !lowerCleaned.contains("<base") && !lowerCleaned.contains("<style") &&
              !cleaned.contains("track"))
        check("svg and math with nested scripts removed entirely", !lowerCleaned.contains("<svg") &&
              !lowerCleaned.contains("<math") && !cleaned.contains("circle"))
        check("template and noscript contents removed", !lowerCleaned.contains("<template") && !cleaned.contains("noscript content"))
        check("unquoted onmouseover attribute removed", !lowerCleaned.contains("onmouseover") && !lowerCleaned.contains("onclick"))
        check("paragraph keeps id and class with double quotes", cleaned.contains("<p id=\"intro\" class=\"lead\">Hello <b>world</b></p>") ||
              cleaned.contains("<p class=\"lead\" id=\"intro\">Hello <b>world</b></p>"), cleaned)

        // The bridge output is byte-identical to calling core HtmlSanitizer.sanitizeBody directly.
        let directClean = (try? runtime.callJS("EasyReadCore.HtmlSanitizer.sanitizeBody",
                                               arguments: [payload], timeout: 60)) as? String
        check("bridge sanitizeBody matches core HtmlSanitizer.sanitizeBody byte-for-byte",
              directClean == cleaned)

        // 2. Dangerous URL schemes with obfuscation.
        let badHrefs = [
            "javascript:alert(1)",
            "JaVaScRiPt:alert(1)",
            "  javascript:alert(1)",
            "java\tscript:alert(1)",
            "java\nscript:alert(1)",
            "\u{01}javascript:alert(1)",
            "&#106;avascript:alert(1)",
            "&#x6A;avascript:alert(1)",
            "javascript&colon;alert(1)",
            "javascript&#58;alert(1)",
            "&Tab;javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "data:text/html;base64,PHNjcmlwdD4=",
            "vbscript:msgbox(1)",
            "file:///etc/passwd",
            "//evil.example/phish"
        ]
        for bad in badHrefs {
            let out = sanitize("<a href=\"\(bad)\">link</a>")
            check("unsafe href rejected: \(bad)", !lower(out).contains("href="), out)
            check("link text kept for unsafe href: \(bad)", out.contains(">link</a>"), out)
        }
        // HTML5 numeric character reference without semicolon consumes all hex
        // digits: &#x6aa is U+06AA ('ڪ'), leaving 'vascript:alert(1)'. The DOM
        // attribute value is "ڪvascript:alert(1)", which cannot be a javascript:
        // scheme (URL schemes must start with ASCII alpha) — identical to what a
        // real browser parser produces. Pin the exact core output so any drift
        // into a javascript: URL fails immediately.
        let greedyHex = sanitize("<a href=\"&#x6aavascript:alert(1)\">link</a>")
        check("greedy hex entity produces non-ASCII relative reference, never javascript:",
              greedyHex == "<a href=\"ڪvascript:alert(1)\">link</a>" &&
              !lower(greedyHex).contains("javascript:"), greedyHex)
        let semiHex = sanitize("<a href=\"&#x6a;avascript:alert(1)\">x</a>")
        check("semicolon-terminated hex javascript entity blocked", !lower(semiHex).contains("href="), semiHex)

        let entityNoSemi = sanitize("<a href=\"&#106avascript:alert(1)\">x</a>")
        check("decimal entity without semicolon javascript blocked", !lower(entityNoSemi).contains("href="), entityNoSemi)

        let goodHrefs = [
            "#chapter-3",
            "chapter2.html#sec1",
            "../Text/page.xhtml",
            "https://example.com/book?a=1&b=2",
            "http://example.com",
            "mailto:reader@example.com",
            "tel:+123456789"
        ]
        for input in goodHrefs {
            let out = sanitize("<a href=\"\(input)\" title=\"go\">t</a>")
            check("safe href kept: \(input)", lower(out).contains("href=\"") && !lower(out).contains("javascript"),
                  out)
        }
        let ampHref = sanitize("<a href=\"https://example.com/?a=1&b=2\">x</a>")
        check("href ampersand escaped in output", ampHref.contains("href=\"https://example.com/?a=1&amp;b=2\""), ampHref)
        let quoteBreakout = sanitize("<a title='x\" onmouseover=\"alert(1)' href=\"#ok\">x</a>")
        check("attribute quote breakout stays double-quoted & escaped",
              !quoteBreakout.contains(" onmouseover=\"") && quoteBreakout.contains("&quot;") && quoteBreakout.contains("href=\"#ok\""),
              quoteBreakout)

        // Single-pass entity semantics (no multi-pass decode of attribute values).
        let doubleEncodedTitle = sanitize("<p title=\"&amp;quot; onmouseover=&quot;alert(1)\">x</p>")
        check("attribute entities decoded exactly once (no multi-pass quote breakout)",
              doubleEncodedTitle.contains("&amp;quot;") && !doubleEncodedTitle.contains(" onmouseover=\"") &&
              doubleEncodedTitle.hasPrefix("<p title=\"") && doubleEncodedTitle.hasSuffix("\">x</p>"),
              doubleEncodedTitle)
        let doubleEncodedHref = sanitize("<a href=\"&amp;#106;avascript:alert(1)\">x</a>")
        check("double-encoded javascript href rejected", !lower(doubleEncodedHref).contains("href="), doubleEncodedHref)
        let doubleText = sanitize("<p>&amp;lt;img src=x onerror=alert(1)&amp;gt;</p>")
        check("double-encoded markup stays literal escaped text",
              !lower(doubleText).contains("<img") && doubleText.contains("&amp;lt;"), doubleText)

        // 3. Image src rules under core policy (relative workspace assets,
        // safe raster data, and https: remote images; plain http: only loopback).
        let goodSrcs = [
            "Images/pic1.jpg",
            "OEBPS/images/fig2.jpeg",
            "EPUB/cover.png",
            "assets/epub-0.png",
            "./img/ok.webp",
            "https://cdn.example.com/cover.png",
            "https://evil.example/track.gif",
            "http://127.0.0.1/local-cover.png",
            "data:image/png;base64,iVBORw0KGgo=",
            "data:image/jpeg;base64,/9j/4AAQ",
            "data:image/gif;base64,R0lGODdhAQABAIAAAP///////ywAAAAAAQABAAACAkQBADs=",
            "data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA="
        ]
        for src in goodSrcs {
            let out = sanitize("<img src=\"\(src)\" alt=\"图\" loading=\"lazy\">")
            check("good image src preserved: \(src)", out.contains("src=\""), out)
        }
        check("core sanitizer adds loading=lazy and decoding=async to images",
              sanitize("<img src=\"Images/a.png\">").contains("loading=\"lazy\"") &&
              sanitize("<img src=\"Images/a.png\">").contains("decoding=\"async\""))

        let badSrcs = [
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "data:image/svg+xml,<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"alert(1)\"/>",
            "http://evil.example/track.gif",
            "//evil.example/track.gif",
            "vbscript:x",
            "file:///etc/passwd"
        ]
        for src in badSrcs {
            let out = sanitize("<img src=\"\(src)\" alt=\"keep\">")
            check("bad image src stripped: \(src)", !lower(out).contains("src="), out)
            check("alt kept when bad src stripped: \(src)", out.contains("alt=\"keep\""), out)
        }
        let onerrorImg = sanitize("<img src=Images/a.png onerror=alert(1)>")
        check("unquoted relative img src and onerror", onerrorImg.contains("src=\"Images/a.png\"") && !lower(onerrorImg).contains("onerror"), onerrorImg)

        // Native CBZ easyread-comic: URLs survive ONLY via explicit native wrapper flag,
        // never in ordinary untrusted HTML.
        do {
            let comicBody = "<div class=\"comic-page\" id=\"cbz-page-0\"><img src=\"easyread-comic://page/0\" alt=\"1\"></div>"
            let untrustedComic = sanitize(comicBody)
            check("untrusted sanitizeBody drops easyread-comic src by default",
                  !untrustedComic.contains("easyread-comic:"), untrustedComic)

            let nativeComicDoc = try ReaderDocumentBuilder.wrapDocument(
                bodyHtml: comicBody,
                styleCss: "body { margin: 0; }",
                style: "raw",
                preserveComicPages: true,
                runtime: runtime
            )
            check("native CBZ wrapper preserves easyread-comic page src and page anchor",
                  nativeComicDoc.contains("src=\"easyread-comic://page/0\"") &&
                  nativeComicDoc.contains("id=\"cbz-page-0\"") &&
                  nativeComicDoc.contains("img-src 'self' file: data: blob: easyread-comic: https:;"),
                  nativeComicDoc)
        } catch {
            check("native CBZ wrapper runs without error", false, "\(error)")
        }

        // 4. Inline style filtering.
        let safeStyle = sanitize("<p style=\"color: red; font-weight: bold; background-image: url('Images/bg.png')\">x</p>")
        check("safe inline style preserved", safeStyle.contains("style=\""), safeStyle)
        let badStyles = [
            "width: expression(alert(1))",
            "width: expr/**/ession(alert(1))",
            "background: url(javascript:alert(1))",
            "background: url('https://evil.example/x.png')",
            "background: url(//evil.example/x.png)",
            "@import 'https://evil.example/x.css';",
            "background-image: url('data:text/html;base64,xxx')"
        ]
        for style in badStyles {
            let out = sanitize("<p style=\"\(style.replacingOccurrences(of: "\"", with: "'"))\">x</p>")
            check("unsafe style stripped: \(style)", !lower(out).contains("style="), out)
        }

        // 5. Unknown tags unwrap keeping text; comments, raw text and <main> handling.
        let unknown = sanitize("<custom-tag data-x=\"1\"><span>保留文字</span></custom-tag><marquee>滚动</marquee>")
        check("unknown tags unwrapped with text preserved",
              unknown.contains("<span>保留文字</span>") && unknown.contains("滚动") &&
              !lower(unknown).contains("<custom-tag") && !lower(unknown).contains("<marquee"), unknown)

        let attrGT = sanitize("<div title=\"1 > 0 and <script>alert(1)</script>\"><p>正文</p></div>")
        check("greater-than inside quoted attribute does not end tag early",
              attrGT.contains("正文") && !lower(attrGT).contains("<script") && attrGT.contains("<p>正文</p>"), attrGT)

        let unclosedScript = sanitize("<p>前</p><script>var x = 1; if (x > 0) { alert(1); }")
        check("unclosed script drops rest without leaking content",
              unclosedScript.contains("<p>前</p>") && !unclosedScript.contains("alert(1)") && !lower(unclosedScript).contains("<script"), unclosedScript)

        let commentXSS = sanitize("<p>前<!-- <script>alert(1)</script> --><p>后")
        check("HTML comments stripped", commentXSS.contains("<p>前") && commentXSS.contains("<p>后") &&
              !commentXSS.contains("<script") && !commentXSS.contains("<!--"), commentXSS)

        let nestedSVG = sanitize("<p>A</p><svg><svg><desc>inner</desc></svg></svg><p>B</p>")
        check("nested svg balanced removal keeps following paragraph", nestedSVG.contains("<p>A</p>") &&
              nestedSVG.contains("<p>B</p>") && !nestedSVG.contains("inner"), nestedSVG)

        let moBiSrc = sanitize("<div><a id=\"filepos123\"></a><img src=\"Images/00012.jpeg\" width=\"300\"/></div>")
        check("MOBI filepos anchor id and Images relative src survive",
              moBiSrc.contains("id=\"filepos123\"") && moBiSrc.contains("src=\"Images/00012.jpeg\""), moBiSrc)

        let table = sanitize("<table><thead><tr><th colspan=\"2\" scope=\"col\">H</th></tr></thead><tbody><tr><td rowspan=\"3\">C</td></tr></tbody></table>")
        check("table colspan/rowspan/scope preserved",
              table.contains("colspan=\"2\"") && table.contains("rowspan=\"3\"") && table.contains("scope=\"col\""), table)

        let twice = sanitize(cleaned)
        check("sanitizer is idempotent", twice == cleaned)
        let escaped = "<p>5 &lt; 6 &amp; 7 &gt; 4</p>"
        check("already-escaped text round-trips unchanged", sanitize(escaped) == escaped)

        // Untrusted <main> is unwrapped by core sanitizer, while the bridge's
        // own book/plainText/markdown shells add the trusted .page root outside
        // the sanitizer.
        check("untrusted <main class=page> inside body is unwrapped",
              !sanitize("<main class=\"page core-book\"><p>hi</p></main>").contains("<main"),
              sanitize("<main class=\"page core-book\"><p>hi</p></main>"))
        do {
            let bookDoc = try ReaderDocumentBuilder.wrapDocument(
                bodyHtml: "<p onclick=\"x()\">段落</p><script>bad()</script>",
                styleCss: "body { font-size: 19px; }",
                title: "标题",
                style: "book",
                runtime: runtime
            )
            check("wrapDocument book style emits trusted <main class=\"page core-book\">",
                  bookDoc.contains("<main class=\"page core-book\">") &&
                  bookDoc.contains("<p>段落</p>") &&
                  !bookDoc.lowercased().contains("<script") &&
                  !bookDoc.contains("onclick"), bookDoc)
            let txtDoc = try ReaderDocumentBuilder.wrapDocument(
                bodyHtml: "<section id=\"txt-h-0\"><p>正文</p></section>",
                styleCss: "",
                title: "测试书",
                style: "plainText",
                runtime: runtime
            )
            check("wrapDocument plainText style keeps .page txt, title div and article",
                  txtDoc.contains("class=\"page txt\"") &&
                  txtDoc.contains("<div class=\"title\">测试书</div>") &&
                  txtDoc.contains("<article>") && txtDoc.contains("id=\"txt-h-0\""), txtDoc)

            let richBody = "<table style=\"border-collapse:collapse\"><tr><td style=\"border:1px solid currentColor;padding:4px\" colspan=\"2\" rowspan=\"2\">格</td></tr></table>" +
                "<h2 class=\"ch-heading\">章标题</h2><span class=\"task-checkbox\" aria-hidden=\"true\">☐</span>" +
                "<img src=\"https://cdn.example.com/pic.png\"><img src=\"http://evil.example/pic.png\">"
            let richDoc = try ReaderDocumentBuilder.wrapDocument(
                bodyHtml: richBody,
                styleCss: "",
                title: "富格式",
                style: "book",
                nonce: "richnonce123456",
                runtime: runtime
            )
            check("wrapDocument double sanitize keeps table style/colspan/rowspan and new tags outside sanitized <main>",
                  richDoc.contains("<main class=\"page core-book\">") &&
                  richDoc.contains("<table style=\"border-collapse:collapse\">") &&
                  richDoc.contains("style=\"border:1px solid currentColor;padding:4px\"") &&
                  richDoc.contains("colspan=\"2\"") && richDoc.contains("rowspan=\"2\"") &&
                  richDoc.contains("<h2 class=\"ch-heading\">章标题</h2>") &&
                  richDoc.contains("<span class=\"task-checkbox\""), richDoc)
            check("wrapDocument keeps https image and drops non-loopback http image under https-capable CSP",
                  richDoc.contains("src=\"https://cdn.example.com/pic.png\"") &&
                  !richDoc.contains("http://evil.example/pic.png") &&
                  richDoc.contains("img-src 'self' file: data: blob: easyread-comic: https:;") &&
                  richDoc.contains("connect-src 'none'"), richDoc)
        } catch {
            check("style wrapper documents build without error", false, "\(error)")
        }

        // 6. CSP and wrapDocument production bridge function.
        func cspMetaContent(in document: String) -> String? {
            guard let keyRange = document.range(of: "<meta http-equiv=\"Content-Security-Policy\" content=\"") else {
                return nil
            }
            let rest = document[keyRange.upperBound...]
            guard let end = rest.range(of: "\"/>") else { return nil }
            return String(rest[..<end.lowerBound])
        }

        let nonce = "abc123def456"
        do {
            let wrappedCspDoc = try ReaderDocumentBuilder.wrapDocument(
                bodyHtml: "<p>x</p>",
                styleCss: "",
                nonce: nonce,
                runtime: runtime
            )
            guard let csp = cspMetaContent(in: wrappedCspDoc) else {
                check("CSP meta tag present in wrapped document", false, wrappedCspDoc)
                return
            }
            check("CSP default-src 'none'", csp.contains("default-src 'none'"))
            let scriptDirective = csp.components(separatedBy: "; ").first { $0.hasPrefix("script-src") } ?? ""
            check("CSP script-src only nonce (no unsafe-inline)", scriptDirective == "script-src 'nonce-abc123def456'" &&
                  !scriptDirective.contains("'unsafe-inline'"))
            check("CSP connect/object/frame/base/form directives locked down",
                  csp.contains("connect-src 'none'") && csp.contains("object-src 'none'") &&
                  csp.contains("frame-src 'none'") && csp.contains("child-src 'none'") &&
                  csp.contains("base-uri 'none'") && csp.contains("form-action 'none'"))
            let imgDirective = csp.components(separatedBy: "; ").first { $0.hasPrefix("img-src") } ?? ""
            check("CSP img-src is exactly local + comic + https (no broad http: or wildcard)",
                  imgDirective == "img-src 'self' file: data: blob: easyread-comic: https:", imgDirective)
            let fontDirective = csp.components(separatedBy: "; ").first { $0.hasPrefix("font-src") } ?? ""
            check("CSP font-src and style-src unchanged",
                  fontDirective == "font-src 'self' file: data:" &&
                  csp.contains("style-src 'unsafe-inline' file:;"), csp)

            let wrapped = try ReaderDocumentBuilder.wrapDocument(
                bodyHtml: "<p onclick=\"steal()\">正文</p><script>evil()</script><img src=\"Images/a.png\">",
                styleCss: "body { margin: 0; }",
                nonce: nonce,
                readerScript: "window.__readerReady = true;",
                extraScript: "window.__extra = 1;",
                runtime: runtime
            )
            check("wrapDocument includes CSP meta with matching nonce",
                  wrapped.contains("http-equiv=\"Content-Security-Policy\"") && wrapped.contains("nonce-\(nonce)"), wrapped)
            check("wrapDocument contains only the reader's own nonced scripts",
                  wrapped.components(separatedBy: "<script").count - 1 == 2 &&
                  wrapped.components(separatedBy: "<script nonce=\"\(nonce)\">").count - 1 == 2, wrapped)
            check("wrapDocument strips book script and event handlers",
                  !wrapped.contains("evil()") && !wrapped.contains("onclick") && !wrapped.contains("steal()"))
            check("wrapDocument preserves sanitized body image and text",
                  wrapped.contains("src=\"Images/a.png\"") && wrapped.contains("正文"), wrapped)

            // Nonce injection attempt via malicious nonce string cannot escape.
            let evilNonceDoc = try ReaderDocumentBuilder.wrapDocument(
                bodyHtml: "<p>x</p>",
                styleCss: "",
                nonce: "\"><script>alert(1)</script>",
                readerScript: "window.__ok = 1;",
                runtime: runtime
            )
            let noncesMatch = evilNonceDoc.contains("nonce-") && !evilNonceDoc.contains("<script>alert(1)")
            check("malicious nonce sanitized to alphanumeric characters",
                  noncesMatch && !evilNonceDoc.contains("\"'><script") &&
                  evilNonceDoc.components(separatedBy: "<script").count - 1 == 1 &&
                  evilNonceDoc.contains("window.__ok = 1;"),
                  evilNonceDoc)

            // Script/style/title/publisher-CSS breakout attempts.
            let scriptBreakout = try ReaderDocumentBuilder.wrapDocument(
                bodyHtml: "<p>x</p>",
                styleCss: "body{}</style><script>cssBreak()</script>",
                publisherCSS: "body { color: blue; } @import url('https://evil.example/a.css');",
                title: "</title><script>titleBreak()</script>",
                nonce: nonce,
                extraScript: "var s = '</script><script>extraBreak()</script>';",
                runtime: runtime
            )
            // Structural check that respects HTML raw-text elements: after
            // removing the single nonced script element (its inner "</script"
            // sequences are escaped to "<\\/script"), <body> must contain no
            // other <script substring; <style> must contain no unescaped
            // "</style"; <title> must have its "<" escaped.
            var structuralOK = false
            if let styleStart = scriptBreakout.range(of: "<style>\n"),
               let styleEnd = scriptBreakout.range(of: "\n</style>"),
               let bodyRange = scriptBreakout.range(of: "<body>\n") {
                let styleBlock = String(scriptBreakout[styleStart.upperBound..<styleEnd.lowerBound])
                let titleBlock = String(scriptBreakout[scriptBreakout.range(of: "<title>")!.upperBound..<scriptBreakout.range(of: "</title>")!.lowerBound])
                let bodyText = String(scriptBreakout[bodyRange.upperBound...])
                let openTag = "<script nonce=\"\(nonce)\">"
                if let openRange = bodyText.range(of: openTag),
                   let closeRange = bodyText.range(of: "</script>", range: openRange.upperBound..<bodyText.endIndex) {
                    let strippedBody = String(bodyText[..<openRange.lowerBound]) +
                        String(bodyText[closeRange.upperBound...])
                    structuralOK = !styleBlock.contains("</style>") &&
                        styleBlock.contains("<\\/style>") &&
                        !titleBlock.contains("<") &&
                        bodyText.components(separatedBy: openTag).count - 1 == 1 &&
                        !lower(strippedBody).contains("<script")
                }
            }
            check("style/title/publisherCSS/extraScript breakouts neutralized",
                  structuralOK &&
                  scriptBreakout.components(separatedBy: "</style>").count - 1 == 1 &&
                  !scriptBreakout.contains("@import") &&
                  !scriptBreakout.contains("evil.example"),
                  scriptBreakout)
        } catch {
            check("CSP and wrapDocument checks run without error", false, "\(error)")
        }

        // 7. Linear-time behavior on adversarial inputs (no catastrophic backtracking).
        let bigStart = Date()
        let manyDivs = String(repeating: "<div class='x' style='color:red' onclick='x'>text</div><script>bad()</script>", count: 10_000)
        let bigClean = sanitize(manyDivs)
        let divsTime = Date().timeIntervalSince(bigStart)
        check("10,000 divs + scripts sanitized cleanly in linear time (< 3s)",
              divsTime < 3.0 && !bigClean.contains("<script") && !bigClean.contains("onclick") && bigClean.contains("text"),
              "elapsed=\(divsTime)")

        let quoteBomb = "<div title=\"" + String(repeating: "a > b <c", count: 20_000) + "\">ok</div>"
        let qStart = Date()
        let qClean = sanitize(quoteBomb)
        let qTime = Date().timeIntervalSince(qStart)
        check("unclosed quote attribute scan terminates quickly and safely",
              qTime < 2.0 && qClean.contains("ok</div>"), "elapsed=\(qTime)")

        print("reader html sanitizer & CSP tests (core via JSC bridge): \(checks) checks, \(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}

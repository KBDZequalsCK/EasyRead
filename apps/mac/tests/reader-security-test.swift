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

        // 1. Script removal and dangerous containers.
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
        let cleaned = ReaderHtmlSanitizer.sanitize(payload)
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
            "&#x6aavascript:alert(1)", // hex run stops at non-hex? 'a' is hex — test &colon; below too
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
            let out = ReaderHtmlSanitizer.sanitize("<a href=\"\(bad)\">link</a>")
            check("unsafe href rejected: \(bad)", !lower(out).contains("href="), out)
            check("link text kept for unsafe href: \(bad)", out.contains(">link</a>"), out)
        }
        // Specifically test hex entity without semicolon followed by non-hex 'j'.
        let entityNoSemi = ReaderHtmlSanitizer.sanitize("<a href=\"&#106avascript:alert(1)\">x</a>")
        check("hex entity without semicolon javascript blocked", !lower(entityNoSemi).contains("href="), entityNoSemi)

        let goodHrefs = [
            ("#chapter-3", "#chapter-3"),
            ("chapter2.html#sec1", "chapter2.html#sec1"),
            ("../Text/page.xhtml", "../Text/page.xhtml"),
            ("https://example.com/book?a=1&b=2", "https://example.com/book?a=1"),
            ("http://example.com", "http://example.com"),
            ("mailto:reader@example.com", "mailto:reader@example.com"),
            ("tel:+123456789", "tel:+123456789")
        ]
        for (input, _) in goodHrefs {
            let out = ReaderHtmlSanitizer.sanitize("<a href=\"\(input)\" title=\"go\">t</a>")
            check("safe href kept: \(input)", lower(out).contains("href=\"") && !lower(out).contains("javascript"),
                  out)
        }
        let ampHref = ReaderHtmlSanitizer.sanitize("<a href=\"https://example.com/?a=1&b=2\">x</a>")
        check("href ampersand escaped in output", ampHref.contains("href=\"https://example.com/?a=1&amp;b=2\""), ampHref)
        let quoteBreakout = ReaderHtmlSanitizer.sanitize("<a title='x\" onmouseover=\"alert(1)' href=\"#ok\">x</a>")
        check("attribute quote breakout stays double-quoted & escaped",
              !quoteBreakout.contains(" onmouseover=\"") && quoteBreakout.contains("&quot;") && quoteBreakout.contains("href=\"#ok\""),
              quoteBreakout)

        // 3. Image src rules — must keep mac EPUB / MOBI / FB2 / DOCX / CBZ images working.
        let goodSrcs = [
            "Images/pic1.jpg",
            "OEBPS/images/fig2.jpeg",
            "EPUB/cover.png",
            "./img/ok.webp",
            "file:///tmp/EasyRead/book/Images/1.png",
            "easyread-comic://page/3",
            "data:image/png;base64,iVBORw0KGgo=",
            "data:image/jpeg;base64,/9j/4AAQ",
            "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=",
            "data:image/heic;base64,AAAAIGZ0eXBoZWlj"
        ]
        for src in goodSrcs {
            let out = ReaderHtmlSanitizer.sanitize("<img src=\"\(src)\" alt=\"图\" loading=\"lazy\">")
            check("good image src preserved: \(src)", out.contains("src=\""), out)
        }
        let badSrcs = [
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "data:image/svg+xml,<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"alert(1)\"/>",
            "https://evil.example/track.gif",
            "http://evil.example/track.gif",
            "//evil.example/track.gif",
            "vbscript:x"
        ]
        for src in badSrcs {
            let out = ReaderHtmlSanitizer.sanitize("<img src=\"\(src)\" alt=\"keep\">")
            check("bad image src stripped: \(src)", !lower(out).contains("src="), out)
            check("alt kept when bad src stripped: \(src)", out.contains("alt=\"keep\""), out)
        }
        let onerrorImg = ReaderHtmlSanitizer.sanitize("<img src=Images/a.png onerror=alert(1)>")
        check("unquoted relative img src and onerror", onerrorImg.contains("src=\"Images/a.png\"") && !lower(onerrorImg).contains("onerror"), onerrorImg)

        // 4. Inline style filtering.
        let safeStyle = ReaderHtmlSanitizer.sanitize("<p style=\"color: red; font-weight: bold; background-image: url('Images/bg.png')\">x</p>")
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
            let out = ReaderHtmlSanitizer.sanitize("<p style=\"\(style.replacingOccurrences(of: "\"", with: "'"))\">x</p>")
            check("unsafe style stripped: \(style)", !lower(out).contains("style="), out)
        }

        // 5. Unknown tags unwrap keeping text; comment and raw text edge cases.
        let unknown = ReaderHtmlSanitizer.sanitize("<custom-tag data-x=\"1\"><span>保留文字</span></custom-tag><marquee>滚动</marquee>")
        check("unknown tags unwrapped with text preserved",
              unknown.contains("<span>保留文字</span>") && unknown.contains("滚动") &&
              !lower(unknown).contains("custom-tag") && !lower(unknown).contains("marquee"), unknown)

        let attrGT = ReaderHtmlSanitizer.sanitize("<div title=\"1 > 0 and <script>alert(1)</script>\"><p>正文</p></div>")
        check("greater-than inside quoted attribute does not end tag early",
              attrGT.contains("正文") && !lower(attrGT).contains("<script") && attrGT.contains("<p>正文</p>"), attrGT)

        let unclosedScript = ReaderHtmlSanitizer.sanitize("<p>前</p><script>var x = 1; if (x > 0) { alert(1); }")
        check("unclosed script drops rest without leaking content",
              unclosedScript.contains("<p>前</p>") && !unclosedScript.contains("alert(1)") && !lower(unclosedScript).contains("<script"), unclosedScript)

        let commentXSS = ReaderHtmlSanitizer.sanitize("<p>前<!-- <script>alert(1)</script> --><p>后")
        check("HTML comments stripped", commentXSS.contains("<p>前") && commentXSS.contains("<p>后") &&
              !commentXSS.contains("<script") && !commentXSS.contains("<!--"), commentXSS)

        let nestedSVG = ReaderHtmlSanitizer.sanitize("<p>A</p><svg><svg><desc>inner</desc></svg></svg><p>B</p>")
        check("nested svg balanced removal keeps following paragraph", nestedSVG.contains("<p>A</p>") &&
              nestedSVG.contains("<p>B</p>") && !nestedSVG.contains("inner"), nestedSVG)

        let moBiSrc = ReaderHtmlSanitizer.sanitize("<div><a id=\"filepos123\"></a><img src=\"Images/00012.jpeg\" width=\"300\"/></div>")
        check("MOBI filepos anchor id and Images relative src survive",
              moBiSrc.contains("id=\"filepos123\"") && moBiSrc.contains("src=\"Images/00012.jpeg\""), moBiSrc)

        // Table attributes kept.
        let table = ReaderHtmlSanitizer.sanitize("<table><thead><tr><th colspan=\"2\" scope=\"col\">H</th></tr></thead><tbody><tr><td rowspan=\"3\">C</td></tr></tbody></table>")
        check("table colspan/rowspan/scope preserved",
              table.contains("colspan=\"2\"") && table.contains("rowspan=\"3\"") && table.contains("scope=\"col\""), table)

        // Idempotency on sanitized output and escaped text.
        let twice = ReaderHtmlSanitizer.sanitize(cleaned)
        check("sanitizer is idempotent", twice == cleaned)
        let escaped = "<p>5 &lt; 6 &amp; 7 &gt; 4</p>"
        check("already-escaped text round-trips unchanged", ReaderHtmlSanitizer.sanitize(escaped) == escaped)

        // 6. CSP and wrapDocument production function.
        let nonce = "abc123def456"
        let csp = ReaderHtmlSanitizer.contentSecurityPolicy(nonce: nonce)
        check("CSP default-src 'none'", csp.contains("default-src 'none'"))
        let scriptDirective = csp.components(separatedBy: "; ").first { $0.hasPrefix("script-src") } ?? ""
        check("CSP script-src only nonce (no unsafe-inline)", scriptDirective == "script-src 'nonce-abc123def456'" &&
              !scriptDirective.contains("'unsafe-inline'"))
        check("CSP connect/object/frame/base/form directives locked down",
              csp.contains("connect-src 'none'") && csp.contains("object-src 'none'") &&
              csp.contains("frame-src 'none'") && csp.contains("child-src 'none'") &&
              csp.contains("base-uri 'none'") && csp.contains("form-action 'none'"))
        check("CSP img-src allows local and comic scheme", csp.contains("img-src") && csp.contains("file:") &&
              csp.contains("data:") && csp.contains("blob:") && csp.contains("easyread-comic:"))

        let wrapped = ReaderHtmlSanitizer.wrapDocument(
            bodyHtml: "<p onclick=\"steal()\">正文</p><script>evil()</script><img src=\"Images/a.png\">",
            styleCss: "body { margin: 0; }",
            nonce: nonce,
            readerScript: "window.__readerReady = true;",
            extraScript: "window.__extra = 1;"
        )
        check("wrapDocument includes CSP meta with matching nonce",
              wrapped.contains("http-equiv=\"Content-Security-Policy\"") && wrapped.contains("nonce-\(nonce)"), wrapped)
        check("wrapDocument contains only the reader's own nonced scripts",
              wrapped.components(separatedBy: "<script").count - 1 == 2 &&
              wrapped.components(separatedBy: "<script nonce=\"\(nonce)\">").count - 1 == 2, wrapped)
        check("wrapDocument strips book script and event handlers",
              !wrapped.contains("evil()") && !wrapped.contains("onclick") && !wrapped.contains("steal()"))
        check("wrapDocument preserves sanitized body image", wrapped.contains("<img src=\"Images/a.png\">"))
        // Nonce injection attempt via malicious nonce string cannot escape.
        let evilNonceDoc = ReaderHtmlSanitizer.wrapDocument(
            bodyHtml: "<p>x</p>",
            styleCss: "",
            nonce: "\"><script>alert(1)</script>"
        )
        check("malicious nonce sanitized to alphanumeric characters",
              !evilNonceDoc.contains("<script>alert(1)") && !evilNonceDoc.contains("\"'><script"),
              evilNonceDoc)

        // 7. Linear-time behavior on adversarial inputs (no catastrophic regex backtracking).
        let bigStart = Date()
        let manyDivs = String(repeating: "<div class='x' style='color:red' onclick='x'>text</div><script>bad()</script>", count: 10_000)
        let bigClean = ReaderHtmlSanitizer.sanitize(manyDivs)
        let divsTime = Date().timeIntervalSince(bigStart)
        check("10,000 divs + scripts sanitized cleanly in linear time (< 3s)",
              divsTime < 3.0 && !bigClean.contains("<script") && !bigClean.contains("onclick") && bigClean.contains("text"),
              "elapsed=\(divsTime)")

        let quoteBomb = "<div title=\"" + String(repeating: "a > b <c", count: 20_000) + "\">ok</div>"
        let qStart = Date()
        let qClean = ReaderHtmlSanitizer.sanitize(quoteBomb)
        let qTime = Date().timeIntervalSince(qStart)
        check("unclosed quote attribute scan terminates quickly and safely",
              qTime < 2.0 && qClean.contains("ok</div>"), "elapsed=\(qTime)")

        print("reader html sanitizer & CSP tests: \(checks) checks, \(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}

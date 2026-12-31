import Foundation

/// Foundation-only whitelist HTML sanitizer and reader document wrapper.
///
/// Uses a linear scanner over UTF-16 units (never backtracking regexes on book
/// HTML). Dangerous elements are removed together with their contents, unknown
/// elements are unwrapped (their text stays), event handlers / `srcdoc` and
/// unsafe URLs / CSS are dropped, and every emitted attribute value is
/// double-quoted and entity-escaped.
enum ReaderHtmlSanitizer {
    private static let globalAttributes: Set<String> = [
        "id", "class", "style", "title", "lang", "dir"
    ]

    private static let allowedTags: Set<String> = [
        "article", "section", "div", "span", "p", "br", "hr",
        "h1", "h2", "h3", "h4", "h5", "h6",
        "em", "strong", "b", "i", "u", "s", "sub", "sup", "small", "mark",
        "del", "ins", "code", "pre", "blockquote", "q", "cite", "abbr",
        "ul", "ol", "li", "dl", "dt", "dd",
        "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
        "colgroup", "col",
        "figure", "figcaption", "img", "a",
        "nav", "aside", "header", "footer", "main", "address",
        "ruby", "rt", "rp", "bdi", "bdo", "wbr", "kbd", "samp", "var", "time", "dfn"
    ]

    private static let voidTags: Set<String> = [
        "br", "hr", "img", "col", "wbr"
    ]

    /// Raw-text elements per HTML5: end at the first matching close tag.
    private static let rawTextForbiddenTags: Set<String> = [
        "script", "style", "title", "textarea", "xmp"
    ]

    /// Non-void containers whose whole content must be discarded.
    private static let containerForbiddenTags: Set<String> = [
        "iframe", "object", "form", "applet", "frameset", "template", "noscript",
        "svg", "math", "button", "select", "head"
    ]

    /// Void elements dropped alone (their following text stays in the document).
    private static let voidForbiddenTags: Set<String> = [
        "link", "meta", "base", "embed", "input", "param", "source", "track",
        "area", "keygen", "frame"
    ]

    private static let tagExtraAttributes: [String: Set<String>] = [
        "a": ["href", "name"],
        "img": ["src", "alt", "width", "height", "loading", "decoding"],
        "td": ["colspan", "rowspan"],
        "th": ["colspan", "rowspan", "scope"],
        "col": ["span", "width"],
        "colgroup": ["span", "width"],
        "ol": ["start", "type", "reversed"],
        "li": ["value"],
        "ul": ["type"],
        "blockquote": ["cite"],
        "q": ["cite"],
        "del": ["cite", "datetime"],
        "ins": ["cite", "datetime"],
        "time": ["datetime"]
    ]

    private static let safeImageDataPrefixes: [String] = [
        "data:image/png;", "data:image/png,",
        "data:image/jpeg;", "data:image/jpeg,",
        "data:image/jpg;", "data:image/jpg,",
        "data:image/gif;", "data:image/gif,",
        "data:image/webp;", "data:image/webp,",
        "data:image/bmp;", "data:image/bmp,",
        "data:image/x-icon;", "data:image/x-icon,",
        "data:image/vnd.microsoft.icon;", "data:image/vnd.microsoft.icon,",
        "data:image/avif;", "data:image/avif,",
        "data:image/svg+xml;base64,", "data:image/heic;base64,", "data:image/heif;base64,"
    ]

    static func makeNonce() -> String {
        UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
    }

    static func contentSecurityPolicy(nonce: String) -> String {
        let cleanNonce = nonce.filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
        let safeNonce = cleanNonce.isEmpty ? makeNonce() : cleanNonce
        return [
            "default-src 'none'",
            "script-src 'nonce-\(safeNonce)'",
            "style-src 'unsafe-inline' file:",
            "img-src 'self' file: data: blob: easyread-comic:",
            "font-src 'self' file: data:",
            "connect-src 'none'",
            "frame-src 'none'",
            "child-src 'none'",
            "object-src 'none'",
            "base-uri 'none'",
            "form-action 'none'"
        ].joined(separator: "; ")
    }

    /// Wraps reader body HTML in a full document with CSP and optional nonced scripts.
    /// `bodyHtml` is always sanitized unless `sanitizeBody` is explicitly disabled.
    static func wrapDocument(
        bodyHtml: String,
        styleCss: String,
        extraHeadHtml: String = "",
        nonce: String = makeNonce(),
        sanitizeBody: Bool = true,
        readerScript: String = "",
        extraScript: String = ""
    ) -> String {
        let cleanBody = sanitizeBody ? sanitize(bodyHtml) : bodyHtml
        var cleanNonce = nonce.filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
        if cleanNonce.isEmpty { cleanNonce = makeNonce() }
        let csp = contentSecurityPolicy(nonce: cleanNonce)

        var scriptHTML = ""
        for script in [readerScript, extraScript] where !script.isEmpty {
            let safeScript = script.replacingOccurrences(
                of: "</script",
                with: "<\\/script",
                options: [.caseInsensitive]
            )
            scriptHTML += "\n  <script nonce=\"\(cleanNonce)\">\(safeScript)</script>"
        }

        return """
        <!doctype html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <meta http-equiv="Content-Security-Policy" content="\(escapeAttribute(csp))">
          <style>
        \(styleCss)
          </style>
          \(extraHeadHtml)
        </head>
        <body>\(cleanBody)\(scriptHTML)
        </body>
        </html>
        """
    }

    // MARK: - Linear HTML scanner

    static func sanitize(_ html: String) -> String {
        guard html.contains("<") else { return html }
        let units = Array(html.utf16)
        let count = units.count
        var out: [UInt16] = []
        out.reserveCapacity(units.count)
        var i = 0

        func emitASCII(_ string: String) {
            out.append(contentsOf: string.utf16)
        }

        while i < count {
            if units[i] != 60 { // '<'
                var next = i + 1
                while next < count && units[next] != 60 { next += 1 }
                out.append(contentsOf: units[i..<next])
                i = next
                continue
            }

            // units[i] == '<'
            guard i + 1 < count else {
                emitASCII("&lt;")
                i += 1
                continue
            }
            let after = units[i + 1]

            // Comment or declaration
            if after == 33 { // '!'
                if i + 3 < count && units[i + 2] == 45 && units[i + 3] == 45 { // <!--
                    var k = i + 4
                    while k + 2 < count {
                        if units[k] == 45 && units[k + 1] == 45 && units[k + 2] == 62 { // -->
                            break
                        }
                        k += 1
                    }
                    i = min(count, k + 3)
                    continue
                }
                // CDATA: emit inner text escaped so text survives without tags.
                if i + 8 < count, asciiAt(units, i + 2, matches: "[CDATA[") {
                    var k = i + 9
                    while k + 2 < count {
                        if units[k] == 93 && units[k + 1] == 93 && units[k + 2] == 62 { // ]]>
                            break
                        }
                        k += 1
                    }
                    if k + 2 <= count {
                        appendEscapedText(Array(units[(i + 9)..<min(k, count)]), into: &out)
                        i = min(count, k + 3)
                        continue
                    }
                }
                i = skipToTagEnd(units, from: i + 2)
                continue
            }

            // Closing tag
            if after == 47 { // '/'
                var j = i + 2
                while j < count && isHTMLSpace(units[j]) { j += 1 }
                guard j < count, isASCIILetter(units[j]) else {
                    emitASCII("&lt;")
                    i += 1
                    continue
                }
                let nameStart = j
                while j < count && isTagNameChar(units[j]) { j += 1 }
                let name = lowerString(Array(units[nameStart..<j]))
                let tagEnd = skipToTagEnd(units, from: j)
                i = tagEnd
                if allowedTags.contains(name), !voidTags.contains(name) {
                    emitASCII("</\(name)>")
                }
                continue
            }

            // Open tag: must start with ASCII letter
            guard isASCIILetter(after) else {
                emitASCII("&lt;")
                i += 1
                continue
            }

            var j = i + 1
            let nameStart = j
            while j < count && isTagNameChar(units[j]) { j += 1 }
            let name = lowerString(Array(units[nameStart..<j]))

            var attrs: [(name: String, value: String)] = []
            var seenAttrs = Set<String>()
            var tagEnd = j

            attrLoop: while j < count {
                while j < count && isHTMLSpace(units[j]) { j += 1 }
                if j >= count { tagEnd = j; break attrLoop }
                let c = units[j]
                if c == 62 { // '>'
                    tagEnd = j + 1
                    break attrLoop
                }
                if c == 47 { // '/'
                    if j + 1 < count && units[j + 1] == 62 {
                        tagEnd = j + 2
                        break attrLoop
                    }
                    j += 1
                    continue
                }

                let attrStart = j
                while j < count && !isHTMLSpace(units[j]) && units[j] != 61 && units[j] != 62 && units[j] != 47 {
                    j += 1
                }
                let attrEnd = j
                if attrEnd == attrStart {
                    j += 1
                    continue
                }
                let attrName = lowerString(Array(units[attrStart..<attrEnd]))
                while j < count && isHTMLSpace(units[j]) { j += 1 }

                var value = ""
                if j < count && units[j] == 61 { // '='
                    j += 1
                    while j < count && isHTMLSpace(units[j]) { j += 1 }
                    if j < count && (units[j] == 34 || units[j] == 39) {
                        let quote = units[j]
                        j += 1
                        let valStart = j
                        while j < count && units[j] != quote { j += 1 }
                        value = String(decoding: units[valStart..<min(j, count)], as: UTF16.self)
                        if j < count { j += 1 }
                    } else {
                        let valStart = j
                        while j < count && !isHTMLSpace(units[j]) && units[j] != 62 { j += 1 }
                        value = String(decoding: units[valStart..<j], as: UTF16.self)
                    }
                }
                if !attrName.isEmpty, seenAttrs.insert(attrName).inserted {
                    attrs.append((attrName, value))
                }
            }
            i = tagEnd

            if rawTextForbiddenTags.contains(name) {
                i = skipRawTextContent(units, from: i, tagName: name)
                continue
            }
            if containerForbiddenTags.contains(name) {
                i = skipBalancedContainer(units, from: i, tagName: name)
                continue
            }
            if voidForbiddenTags.contains(name) {
                continue
            }
            guard allowedTags.contains(name) else {
                // Unknown tag: unwrap (keep inner text, drop only the tag).
                continue
            }

            let cleanAttrs = sanitizeAttributes(attrs, tagName: name)
            emitASCII("<\(name)")
            for (key, value) in cleanAttrs {
                emitASCII(" \(key)=\"\(escapeAttribute(value))\"")
            }
            emitASCII(">")
        }

        return String(decoding: out, as: UTF16.self)
    }

    // MARK: - Tag scanning helpers

    private static func skipToTagEnd(_ units: [UInt16], from start: Int) -> Int {
        let n = units.count
        var j = start
        var quote: UInt16 = 0
        while j < n {
            let c = units[j]
            if quote != 0 {
                if c == quote { quote = 0 }
            } else if c == 34 || c == 39 {
                quote = c
            } else if c == 62 { // '>'
                return j + 1
            }
            j += 1
        }
        return n
    }

    private static func skipRawTextContent(_ units: [UInt16], from start: Int, tagName: String) -> Int {
        let n = units.count
        let closeUnits: [UInt16] = Array("</\(tagName)".utf16)
        var i = start
        while i < n {
            guard units[i] == 60 else { i += 1; continue }
            if matchesAt(units, i, closeUnits) {
                let afterName = i + closeUnits.count
                if afterName >= n || isHTMLSpace(units[afterName]) || units[afterName] == 62 {
                    return skipToTagEnd(units, from: afterName)
                }
            }
            i += 1
        }
        return n
    }

    private static func skipBalancedContainer(_ units: [UInt16], from start: Int, tagName: String) -> Int {
        let n = units.count
        let nameUnits: [UInt16] = Array(tagName.utf16)
        var depth = 1
        var i = start
        while i < n && depth > 0 {
            guard units[i] == 60 else { i += 1; continue }
            // Closing tag
            if i + 1 < n && units[i + 1] == 47 {
                let nameStart = i + 2
                if matchesASCII(units, nameStart, nameUnits) {
                    let afterName = nameStart + nameUnits.count
                    if afterName >= n || isHTMLSpace(units[afterName]) || units[afterName] == 62 || units[afterName] == 47 {
                        depth -= 1
                        let end = skipToTagEnd(units, from: afterName)
                        i = end
                        continue
                    }
                }
                i += 1
                continue
            }
            // Opening nested tag with same name
            if matchesASCII(units, i + 1, nameUnits) {
                let afterName = i + 1 + nameUnits.count
                if afterName < n && (isHTMLSpace(units[afterName]) || units[afterName] == 62 || units[afterName] == 47) {
                    let tagTextEnd = skipToTagEnd(units, from: afterName)
                    let isSelfClosing: Bool = tagTextEnd >= 2 && units[tagTextEnd - 2] == 47
                    if !isSelfClosing { depth += 1 }
                    i = tagTextEnd
                    continue
                }
            }
            i += 1
        }
        return i
    }

    private static func matchesAt(_ units: [UInt16], _ index: Int, _ pattern: [UInt16]) -> Bool {
        guard index >= 0, index + pattern.count <= units.count else { return false }
        for offset in 0..<pattern.count {
            if units[index + offset] != pattern[offset] { return false }
        }
        return true
    }

    private static func matchesASCII(_ units: [UInt16], _ index: Int, _ lowercasePattern: [UInt16]) -> Bool {
        guard index >= 0, index + lowercasePattern.count <= units.count else { return false }
        for offset in 0..<lowercasePattern.count {
            if lowerASCII(units[index + offset]) != lowercasePattern[offset] { return false }
        }
        return true
    }

    private static func asciiAt(_ units: [UInt16], _ index: Int, matches literal: String) -> Bool {
        matchesASCII(units, index, Array(literal.lowercased().utf16))
    }

    // MARK: - Attribute policy

    private static func sanitizeAttributes(
        _ attrs: [(name: String, value: String)],
        tagName: String
    ) -> [(name: String, value: String)] {
        var result: [(name: String, value: String)] = []
        let extras = tagExtraAttributes[tagName] ?? []
        for (key, value) in attrs {
            if key.hasPrefix("on") || key == "srcdoc" { continue }
            let allowed = globalAttributes.contains(key) || extras.contains(key)
            guard allowed else { continue }

            switch key {
            case "style":
                if isSafeInlineStyle(value) { result.append((key, value)) }
            case "href":
                if isSafeHref(value) { result.append((key, value)) }
            case "src":
                if isSafeImageSrc(value) { result.append((key, value)) }
            default:
                result.append((key, value))
            }
        }
        return result
    }

    static func isSafeHref(_ raw: String) -> Bool {
        let decoded = decodeEntitiesRepeated(raw)
        let probe = stripControlAndSpace(decoded).lowercased()
        if probe.isEmpty { return true }
        if probe.hasPrefix("//") || probe.hasPrefix("\\\\") || probe.hasPrefix("/\\") {
            return false
        }
        guard let colonIndex = probe.firstIndex(of: ":") else {
            // No scheme: relative path, #fragment, or ?query.
            return true
        }
        // A ':' after '/', '?', or '#' belongs to path/query, not a scheme.
        for ch in probe[..<colonIndex] {
            if ch == "/" || ch == "?" || ch == "#" { return true }
            guard ch.isASCII, ch.isLetter || ch.isNumber || ch == "+" || ch == "-" || ch == "." else {
                return false
            }
        }
        let scheme = String(probe[..<colonIndex])
        return ["http", "https", "mailto", "tel"].contains(scheme)
    }

    static func isSafeImageSrc(_ raw: String) -> Bool {
        let decoded = decodeEntitiesRepeated(raw)
        let probe = stripControlAndSpace(decoded)
        let lower = probe.lowercased()
        guard !lower.isEmpty else { return false }

        if lower.hasPrefix("data:") {
            return safeImageDataPrefixes.contains { lower.hasPrefix($0) }
        }
        if lower.hasPrefix("//") || lower.hasPrefix("\\\\") || lower.hasPrefix("/\\") {
            return false
        }
        guard let colonIndex = lower.firstIndex(of: ":") else {
            // Relative workspace path such as Images/a.png or EPUB/img/1.jpeg.
            return !lower.hasPrefix("/") || lower.hasPrefix("./")
        }
        for ch in lower[..<colonIndex] {
            if ch == "/" || ch == "?" || ch == "#" { return true }
            guard ch.isASCII, ch.isLetter || ch.isNumber || ch == "+" || ch == "-" || ch == "." else {
                return false
            }
        }
        let scheme = String(lower[..<colonIndex])
        return scheme == "file" || scheme == "easyread-comic"
    }

    static func isSafeInlineStyle(_ raw: String) -> Bool {
        let decoded = decodeEntitiesRepeated(raw)
        var check = stripCSSComments(decoded).lowercased()
        check = String(check.unicodeScalars.filter { $0.value >= 0x20 && $0.value != 0x7F })
        let compact = String(check.filter { !$0.isWhitespace })
        let forbiddenTokens = [
            "expression(", "javascript:", "vbscript:", "@import", "-moz-binding", "behavior:"
        ]
        for token in forbiddenTokens where compact.contains(token) {
            return false
        }

        // Check every url(...) target for remote / non-image data loads.
        let units = Array(compact.utf16)
        var i = 0
        while i + 4 <= units.count {
            if units[i] == 117 && units[i + 1] == 114 && units[i + 2] == 108 && units[i + 3] == 40 { // url(
                var j = i + 4
                while j < units.count && units[j] != 41 { j += 1 }
                let inside = String(decoding: units[(i + 4)..<min(j, units.count)], as: UTF16.self)
                    .trimmingCharacters(in: CharacterSet(charactersIn: " \t\r\n'\""))
                let lowerInside = inside.lowercased()
                if lowerInside.hasPrefix("http:") || lowerInside.hasPrefix("https:") ||
                    lowerInside.hasPrefix("//") || lowerInside.hasPrefix("javascript:") ||
                    lowerInside.hasPrefix("vbscript:") {
                    return false
                }
                if lowerInside.hasPrefix("data:"),
                   !safeImageDataPrefixes.contains(where: { lowerInside.hasPrefix($0) }) {
                    return false
                }
                i = j + 1
            } else {
                i += 1
            }
        }
        return true
    }

    private static func stripCSSComments(_ text: String) -> String {
        let units = Array(text.utf16)
        var out: [UInt16] = []
        var i = 0
        while i < units.count {
            if i + 1 < units.count, units[i] == 47, units[i + 1] == 42 { // /*
                var j = i + 2
                while j + 1 < units.count && !(units[j] == 42 && units[j + 1] == 47) { j += 1 }
                i = min(units.count, j + 2)
            } else {
                out.append(units[i])
                i += 1
            }
        }
        return String(decoding: out, as: UTF16.self)
    }

    // MARK: - Entity decoding & escaping

    private static func decodeEntitiesRepeated(_ text: String) -> String {
        var current = text
        for _ in 0..<3 {
            let next = decodeEntities(current)
            if next == current { return next }
            current = next
        }
        return current
    }

    /// Linear entity decoder for numeric entities and common named entities
    /// (including `colon`, `Tab`, `NewLine` used in URL-scheme obfuscation).
    static func decodeEntities(_ input: String) -> String {
        let units = Array(input.utf16)
        let n = units.count
        var out: [UInt16] = []
        out.reserveCapacity(units.count)
        var i = 0
        let named: [String: String] = [
            "amp": "&", "lt": "<", "gt": ">", "quot": "\"", "apos": "'", "nbsp": " ",
            "colon": ":", "tab": "\t", "newline": "\n"
        ]

        while i < n {
            guard units[i] == 38 else { // '&'
                out.append(units[i])
                i += 1
                continue
            }
            if i + 1 < n && units[i + 1] == 35 { // "&#"
                var j = i + 2
                var isHex = false
                if j < n && (units[j] == 120 || units[j] == 88) { // x / X
                    isHex = true
                    j += 1
                }
                let digitStart = j
                while j < n && (isHex ? isHexDigit(units[j]) : isASCIIDigit(units[j])) {
                    j += 1
                }
                if j > digitStart, let scalarValue = UInt32(String(decoding: units[digitStart..<j], as: UTF16.self), radix: isHex ? 16 : 10),
                   let scalar = Unicode.Scalar(scalarValue) {
                    out.append(contentsOf: String(Character(scalar)).utf16)
                    if j < n && units[j] == 59 { j += 1 }
                    i = j
                    continue
                }
            } else {
                var j = i + 1
                while j < n && j - (i + 1) < 16 && isASCIIAlphanumeric(units[j]) { j += 1 }
                if j > i + 1 {
                    let name = lowerString(Array(units[(i + 1)..<j]))
                    let hasSemicolon = j < n && units[j] == 59
                    if let replacement = named[name], hasSemicolon || ["amp", "lt", "gt", "quot"].contains(name) {
                        out.append(contentsOf: replacement.utf16)
                        i = hasSemicolon ? j + 1 : j
                        continue
                    }
                }
            }
            out.append(38)
            i += 1
        }
        return String(decoding: out, as: UTF16.self)
    }

    private static func escapeAttribute(_ value: String) -> String {
        var out: [UInt16] = []
        out.reserveCapacity(value.utf16.count)
        for unit in value.utf16 {
            switch unit {
            case 38: out.append(contentsOf: [38, 97, 109, 112, 59]) // &amp;
            case 34: out.append(contentsOf: [38, 113, 117, 111, 116, 59]) // &quot;
            case 60: out.append(contentsOf: [38, 108, 116, 59]) // &lt;
            case 62: out.append(contentsOf: [38, 103, 116, 59]) // &gt;
            default: out.append(unit)
            }
        }
        return String(decoding: out, as: UTF16.self)
    }

    private static func appendEscapedText(_ units: [UInt16], into out: inout [UInt16]) {
        for unit in units {
            switch unit {
            case 38: out.append(contentsOf: [38, 97, 109, 112, 59])
            case 60: out.append(contentsOf: [38, 108, 116, 59])
            case 62: out.append(contentsOf: [38, 103, 116, 59])
            default: out.append(unit)
            }
        }
    }

    private static func stripControlAndSpace(_ text: String) -> String {
        String(text.unicodeScalars.filter { $0.value > 0x20 && $0.value != 0x7F })
    }

    private static func lowerString(_ units: [UInt16]) -> String {
        String(decoding: units.map { lowerASCII($0) }, as: UTF16.self)
    }

    private static func lowerASCII(_ unit: UInt16) -> UInt16 {
        unit >= 65 && unit <= 90 ? unit + 32 : unit
    }

    private static func isHTMLSpace(_ unit: UInt16) -> Bool {
        unit == 0x20 || unit == 0x09 || unit == 0x0A || unit == 0x0C || unit == 0x0D
    }

    private static func isASCIILetter(_ unit: UInt16) -> Bool {
        (unit >= 65 && unit <= 90) || (unit >= 97 && unit <= 122)
    }

    private static func isASCIIDigit(_ unit: UInt16) -> Bool {
        unit >= 48 && unit <= 57
    }

    private static func isASCIIAlphanumeric(_ unit: UInt16) -> Bool {
        isASCIILetter(unit) || isASCIIDigit(unit)
    }

    private static func isHexDigit(_ unit: UInt16) -> Bool {
        isASCIIDigit(unit) || (unit >= 65 && unit <= 70) || (unit >= 97 && unit <= 102)
    }

    private static func isTagNameChar(_ unit: UInt16) -> Bool {
        isASCIIAlphanumeric(unit) || unit == 45 || unit == 58 || unit == 95
    }
}

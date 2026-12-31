import Foundation

/// Converts the policy Markdown into clean plain text for an NSTextView.
/// Pure Foundation so it is unit-testable without AppKit.
enum PrivacyPolicyFormatter {
    static func plainText(markdown: String, version: String, effectiveDate: String) -> String {
        var out: [String] = ["EasyRead 隐私政策", "生效日期：\(effectiveDate) · 版本 \(version)", ""]
        for raw in markdown.split(separator: "\n", omittingEmptySubsequences: false).map(String.init) {
            let line = raw.trimmingCharacters(in: .whitespaces)
            if line.isEmpty || line.hasPrefix("---") {
                continue
            }
            if line.hasPrefix("# ") {
                continue
            }
            var text = line
            if text.hasPrefix("## ") {
                text = String(text.dropFirst(3))
                out.append("")
            } else if text.hasPrefix("### ") {
                text = String(text.dropFirst(4))
            } else if text.hasPrefix("- ") {
                text = "· " + String(text.dropFirst(2))
            }
            text = text.replacingOccurrences(of: "**", with: "")
                .replacingOccurrences(of: "`", with: "")
            out.append(text)
        }
        return out.joined(separator: "\n")
    }
}

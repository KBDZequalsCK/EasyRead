import Foundation

@main
struct PrivacyPolicyTest {
    static func main() {
        guard CommandLine.arguments.count > 1 else { exit(2) }
        let root = URL(fileURLWithPath: CommandLine.arguments[1])
        let sourceUrl = root.appendingPathComponent("docs/privacy-policy.md")
        let source = (try? String(contentsOf: sourceUrl, encoding: .utf8)) ?? ""
        var checks = 0
        var failures = 0
        func check(_ name: String, _ ok: Bool) {
            checks += 1
            if !ok {
                failures += 1
                print("FAIL: \(name)")
            }
        }
        check("macOS generated privacy markdown matches docs/privacy-policy.md verbatim",
              PrivacyPolicyText.markdown == source)
        check("macOS generated version appears in markdown",
              PrivacyPolicyText.markdown.contains(PrivacyPolicyText.version))
        check("macOS generated effective date appears in markdown",
              PrivacyPolicyText.markdown.contains(PrivacyPolicyText.effectiveDate))
        let plain = PrivacyPolicyFormatter.plainText(
            markdown: PrivacyPolicyText.markdown,
            version: PrivacyPolicyText.version,
            effectiveDate: PrivacyPolicyText.effectiveDate
        )
        check("plain text includes all top-level sections",
              source.components(separatedBy: "\n").filter { $0.hasPrefix("## ") }.allSatisfy {
                  plain.contains(String($0.dropFirst(3)))
              })
        print("macOS privacy policy tests: \(checks) checks, \(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}

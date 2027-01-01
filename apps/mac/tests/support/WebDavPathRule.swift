// Test-only reference for vector executors.
// Production relative-path checks run in core (`WebDavClient` path guards)
// via JavaScriptCore.
import Foundation

/// Pure rules for the paths this client may send to the WebDAV server.
///
/// Foundation-only so tests compile it directly with `swiftc`.
enum WebDavPathRule {
    /// Whether a relative path may be sent to the server.
    ///
    /// A snapshot comes from another device, so a path it records is untrusted
    /// input. Foundation keeps a ".." segment in the path instead of resolving
    /// it, and the server resolves it, so a path like `objects/../../x` would
    /// leave the library folder. Every path is checked here, whatever it came
    /// from.
    static func isSafeRelativePath(_ path: String) -> Bool {
        if path.isEmpty || path.hasPrefix("/") { return false }
        for segment in path.split(separator: "/", omittingEmptySubsequences: false) {
            if segment == "." || segment == ".." { return false }
            if segment.contains("\\") || segment.contains("?") || segment.contains("#") {
                return false
            }
            for scalar in segment.unicodeScalars where scalar.value < 0x20 || scalar.value == 0x7f {
                return false
            }
        }
        return true
    }
}

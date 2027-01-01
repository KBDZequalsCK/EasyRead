// The paths the macOS client is willing to send to the WebDAV server.
//
// A snapshot comes from another device, so the paths it records are untrusted
// input. Foundation keeps a ".." segment in the path instead of resolving it,
// and the server resolves it, so a path that walks out of the library folder
// has to be refused before the request is built.
//
// Build and run:
//   swiftc -O tests/webdav-path-test.swift tests/support/WebDavPathRule.swift \
//     -o /tmp/webdav-path-test
//   /tmp/webdav-path-test

import Foundation

@main
struct WebDavPathTest {
  static func main() {
    var failures = 0
    var checks = 0

    func check(_ name: String, _ ok: Bool) {
      checks += 1
      if ok { return }
      failures += 1
      print("FAIL: \(name)")
    }

    let refused = [
      "objects/books/../../escape.epub",
      "../escape.epub",
      "objects/../escape.epub",
      "objects/./books/aaa.epub",
      "/objects/books/aaa.epub",
      "objects\\books\\aaa.epub",
      "objects/books/aaa.epub?token=x",
      "objects/books/aaa.epub#frag",
      "objects/books/aa\na.epub",
      "",
    ]
    for path in refused {
      check("refused: \(path.isEmpty ? "<empty>" : path)",
            !WebDavPathRule.isSafeRelativePath(path))
    }

    let accepted = [
      "manifest.json",
      "snapshots/",
      "snapshots/20260101-000000-000-abcdef/readerzen.json",
      "objects/books/0123456789abcdef0123456789abcdef.epub",
      "EasyRead/v1/",
    ]
    for path in accepted {
      check("accepted: \(path)", WebDavPathRule.isSafeRelativePath(path))
    }

    print("webdav path rule: \(checks) checks, \(failures) failed")
    exit(failures == 0 ? 0 : 1)
  }
}

// The macOS client against the shared deletion vectors.
//
// The rule for which cloud files may be deleted when a book is removed is
// defined once, in packages/spec/fixtures/deletion-semantics.json, and every
// platform implements it. This suite checks the test-only Swift reference
// (tests/support/DeletionRule.swift) against those vectors; production
// deletion runs in core via JSC.
//
// Build and run:
//   swiftc -O tests/deletion-vectors-test.swift tests/support/DeletionRule.swift \
//     -o /tmp/deletion-vectors-test
//   /tmp/deletion-vectors-test <fixtures-dir>

import Foundation

@main
struct DeletionVectorsTest {
  static func main() {
    let arguments = CommandLine.arguments
    guard arguments.count > 1 else {
        FileHandle.standardError.write("usage: deletion-vectors-test <fixtures-dir>\n".data(using: .utf8)!)
        exit(2)
    }

    
    let fixtures = URL(fileURLWithPath: arguments[1])
    let data = try! Data(contentsOf: fixtures.appendingPathComponent("deletion-semantics.json"))

    // The files hold plain values, so decode them through JSONSerialization
    // rather than Decodable.
    let parsed = try! JSONSerialization.jsonObject(with: data) as! [String: Any]
    let cases = parsed["cases"] as! [[String: Any]]

    var failures = 0
    var checks = 0

    func check(_ name: String, _ actual: [String], _ expected: [String]) {
        checks += 1
        if actual == expected { return }
        failures += 1
        print("FAIL: \(name)")
        print("  expected: \(expected)")
        print("  actual:   \(actual)")
    }

    for vector in cases {
        let description = vector["description"] as! String
        let files = vector["files"] as! [[String: Any]]
        let objectID = vector["deleteObjectID"] as! String
        let expect = vector["expect"] as! [String: Any]

        let plan = DeletionRule.resolveDeletions(in: files, deleteObjectID: objectID)
        check("\(description) (deleted)", plan.deletedPaths, expect["deletedPaths"] as! [String])
        check("\(description) (kept)", plan.keptPaths, expect["keptPaths"] as! [String])
    }

    for vector in parsed["orphanCases"] as? [[String: Any]] ?? [] {
      let description = vector["description"] as! String
      let files = vector["files"] as! [[String: Any]]
      let expect = vector["expect"] as! [String]
      check(description, DeletionRule.orphanBlobPaths(in: files), expect)
    }

    for vector in parsed["agedOrphanCases"] as? [[String: Any]] ?? [] {
      let description = vector["description"] as! String
      let entries = vector["entries"] as? [[String: Any]] ?? []
      let files = vector["files"] as! [[String: Any]]
      let expect = vector["expect"] as! [String]
      let nowMs = (vector["nowMs"] as? NSNumber)?.doubleValue ?? 0
      let minAgeMs = (vector["minAgeMs"] as? NSNumber)?.doubleValue ?? 0
      check(description, DeletionRule.staleUnreferencedObjectPaths(
        entries: entries, files: files, nowMs: nowMs, minAgeMs: minAgeMs
      ), expect)
    }

    // The root manifest's book index protects the blobs it still lists.
    for vector in parsed["agedOrphanManifestCases"] as? [[String: Any]] ?? [] {
      let description = vector["description"] as! String
      let entries = vector["entries"] as? [[String: Any]] ?? []
      let files = vector["files"] as? [[String: Any]] ?? []
      let remotePaths = vector["manifestRemotePaths"] as? [String] ?? []
      let expect = vector["expect"] as! [String]
      let nowMs = (vector["nowMs"] as? NSNumber)?.doubleValue ?? 0
      let minAgeMs = (vector["minAgeMs"] as? NSNumber)?.doubleValue ?? 0
      check(description, DeletionRule.staleUnreferencedObjectPaths(
        entries: entries, files: files, nowMs: nowMs, minAgeMs: minAgeMs,
        manifestRemotePaths: remotePaths
      ), expect)
    }

    print("deletion vectors: \(checks) checks, \(failures) failed")
    exit(failures == 0 ? 0 : 1)

  }
}

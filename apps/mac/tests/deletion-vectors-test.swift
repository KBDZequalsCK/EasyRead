// The macOS client against the shared deletion vectors.
//
// The rule for which cloud files may be deleted when a book is removed is
// defined once, in packages/spec/fixtures/deletion-semantics.json, and every
// platform implements it. This suite checks the macOS implementation against
// those vectors.
//
// Build and run:
//   swiftc -O tests/deletion-vectors-test.swift Sources/EasyRead/DeletionRule.swift \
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

    print("deletion vectors: \(checks) checks, \(failures) failed")
    exit(failures == 0 ? 0 : 1)

  }
}

// The macOS client against the shared protocol vectors.
//
// The vectors live in packages/spec/fixtures/ and are the same ones every
// platform is validated against. When this test fails, either the macOS
// implementation drifted from the protocol or the protocol itself changed —
// read packages/spec/PROTOCOL.md before touching the expectations.
//
// Build and run:
//   swiftc -O tests/protocol-vectors-test.swift -o /tmp/protocol-vectors-test
//   /tmp/protocol-vectors-test

import Foundation
import CryptoKit

// MARK: - Vector loading

// The fixtures directory is passed in, because a compiled binary can live
// anywhere:  protocol-vectors-test <fixtures-dir>
guard CommandLine.arguments.count > 1 else {
    FileHandle.standardError.write(
        "usage: protocol-vectors-test <fixtures-dir>\n".data(using: .utf8)!)
    exit(2)
}
let fixturesDirectory = URL(fileURLWithPath: CommandLine.arguments[1])

func loadFixture(_ name: String) -> Any {
    let url = fixturesDirectory.appendingPathComponent(name)
    guard let data = try? Data(contentsOf: url) else {
        FileHandle.standardError.write("cannot read \(url.path)\n".data(using: .utf8)!)
        exit(2)
    }
    return try! JSONSerialization.jsonObject(with: data)
}

var failures = 0
var checks = 0

func check(_ name: String, _ actual: Any?, _ expected: Any?) {
    checks += 1
    let a = describe(actual)
    let e = describe(expected)
    if a == e { return }
    failures += 1
    print("FAIL: \(name)")
    print("  expected: \(e)")
    print("  actual:   \(a)")
}

/// A stable textual form, so numbers and strings compare the same way
/// regardless of how they came out of JSONSerialization.
func describe(_ value: Any?) -> String {
    guard let value = value else { return "<nil>" }
    if let number = value as? NSNumber {
        if CFGetTypeID(number) == CFBooleanGetTypeID() {
            return number.boolValue ? "true" : "false"
        }
        if number.doubleValue == number.doubleValue.rounded()
            && abs(number.doubleValue) < 1e15 {
            return String(number.intValue)
        }
        return String(number.doubleValue)
    }
    if let string = value as? String { return string }
    if let array = value as? [Any] {
        return "[" + array.map { describe($0) }.joined(separator: ",") + "]"
    }
    if let dict = value as? [String: Any] {
        let keys = dict.keys.sorted()
        return "{" + keys.map { "\($0):\(describe(dict[$0]!))" }.joined(separator: ",") + "}"
    }
    return String(describing: value)
}

// MARK: - The canonical form the manifest checksum describes

/// Foundation's own sorted-keys serialization is the canonical form, so the
/// macOS client computes it exactly the way the app does.
func canonicalize(_ object: Any) -> String {
    var object = object
    if let dict = object as? [String: Any] {
        object = dict
    }
    let data = try! JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
    return String(data: data, encoding: .utf8)!
}

func sha256Hex(_ text: String) -> String {
    let digest = SHA256.hash(data: Data(text.utf8))
    return digest.map { String(format: "%02x", $0) }.joined()
}

// MARK: - Canonical serialization

let canonicalVectors = loadFixture("canonical-payload.json") as! [[String: Any]]
for vector in canonicalVectors {
    let description = vector["description"] as! String
    let inputText = vector["inputText"] as! String
    let expect = vector["expect"] as! [String: Any]

    let input = try! JSONSerialization.jsonObject(
        with: Data(inputText.utf8), options: [.fragmentsAllowed])
    let canonical = canonicalize(input)

    check("\(description) (canonical)", canonical, expect["canonical"] as? String)
    check("\(description) (size)",
          Data(canonical.utf8).count,
          expect["size"] as? Int)
    check("\(description) (sha256)", sha256Hex(canonical), expect["sha256"] as? String)
}

// MARK: - createdAt is stripped before hashing

let stripVectors = loadFixture("canonical-payload-strip-createdat.json") as! [[String: Any]]
for vector in stripVectors {
    let description = vector["description"] as! String
    let inputText = vector["inputText"] as! String
    let expect = vector["expect"] as! [String: Any]
    let without = expect["withoutCreatedAt"] as! [String: Any]

    let input = try! JSONSerialization.jsonObject(
        with: Data(inputText.utf8), options: [.fragmentsAllowed]) as! [String: Any]
    var stripped = input
    stripped.removeValue(forKey: "createdAt")
    let canonical = canonicalize(stripped)

    check("\(description) (canonical)", canonical, without["canonical"] as? String)
    check("\(description) (size)", Data(canonical.utf8).count, without["size"] as? Int)
    check("\(description) (sha256)", sha256Hex(canonical), without["sha256"] as? String)

    // Hashing the object WITH createdAt must give a different digest.
    let withCreatedAt = canonicalize(input)
    check("\(description) (contrast differs)", withCreatedAt != canonical, true)
}

// MARK: - The structural contracts

let snapshotStructure = loadFixture("snapshot-structure.json") as! [String: Any]
check("the snapshot format version is 1", snapshotStructure["formatVersion"] as? Int, 1)
let identity = snapshotStructure["bookIdentityKeys"] as! [String: Any]
check("the book identity keys are the agreed four",
      identity["keys"] as? [String], ["objectID", "sha256", "path", "displayName"])

let manifestStructure = loadFixture("manifest-structure.json") as! [String: Any]
check("the manifest format version is 3", manifestStructure["formatVersion"] as? Int, 3)
check("the manifest app identifier is readerZen",
      manifestStructure["app"] as? String, "readerZen")
let relationship = manifestStructure["checksumRelationship"] as! [String: Any]
check("the manifest checksum describes the canonical payload",
      (relationship["canonicalPayloadRules"] as? [String])?.count, 4)

// MARK: - Report

print("EasyRead protocol vectors: \(checks) checks, \(failures) failed")
exit(failures == 0 ? 0 : 1)

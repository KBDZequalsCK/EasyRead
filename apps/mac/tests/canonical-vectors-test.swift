import Foundation

@main
struct CanonicalVectorsTest {
    static func main() {
        guard CommandLine.arguments.count > 1 else {
            FileHandle.standardError.write("usage: canonical-vectors-test <fixtures-dir>\n".data(using: .utf8)!)
            exit(2)
        }
        let fixtures = URL(fileURLWithPath: CommandLine.arguments[1])
        var checks = 0
        var failures = 0

        func check(_ name: String, _ ok: Bool, _ detail: String = "") {
            checks += 1
            if ok { return }
            failures += 1
            print("FAIL: \(name)\(detail.isEmpty ? "" : "  -> \(detail)")")
        }

        // 1. canonical-payload.json
        let d1 = (try? Data(contentsOf: fixtures.appendingPathComponent("canonical-payload.json"))) ?? Data()
        let arr1 = (try? JSONSerialization.jsonObject(with: d1)) as? [[String: Any]] ?? []
        check("canonical-payload.json loaded", arr1.count == 20, "count=\(arr1.count)")
        for item in arr1 {
            let desc = item["description"] as? String ?? ""
            let inputText = item["inputText"] as? String ?? ""
            let expect = item["expect"] as? [String: Any] ?? [:]
            guard let obj = try? JSONSerialization.jsonObject(with: Data(inputText.utf8)),
                  let data = try? CanonicalJSON.serialize(obj),
                  let text = String(data: data, encoding: .utf8) else {
                check("\(desc) serializes", false)
                continue
            }
            check("\(desc) canonical string", text == expect["canonical"] as? String,
                  "\(text) != \(expect["canonical"] ?? "nil")")
            check("\(desc) size", data.count == (expect["size"] as? Int ?? -1))
            check("\(desc) sha256", CanonicalJSON.sha256Hex(data) == expect["sha256"] as? String)
        }

        // Negative zero in memory (Foundation emits -0 unless normalized).
        let negZeroData = try? CanonicalJSON.serialize(["n": NSNumber(value: -0.0), "m": -0])
        check("in-memory negative zero normalizes to 0",
              negZeroData.flatMap { String(data: $0, encoding: .utf8) } == "{\"m\":0,\"n\":0}")

        // UTF-8 byte-order key sorting across ASCII / Latin-1 / CJK / astral keys.
        let orderObj: [String: Any] = ["z": 1, "ä": 2, "中": 3, "\u{10000}": 4, "a": 5]
        let ordered = try? CanonicalJSON.serialize(orderObj)
        check("keys sorted by UTF-8 bytes",
              ordered.flatMap { String(data: $0, encoding: .utf8) } == "{\"a\":5,\"z\":1,\"ä\":2,\"中\":3,\"𐀀\":4}")

        // 2. canonical-payload-strip-createdat.json
        let d2 = (try? Data(contentsOf: fixtures.appendingPathComponent("canonical-payload-strip-createdat.json"))) ?? Data()
        let arr2 = (try? JSONSerialization.jsonObject(with: d2)) as? [[String: Any]] ?? []
        check("canonical-payload-strip-createdat.json loaded", arr2.count >= 2, "count=\(arr2.count)")
        for item in arr2 {
            let desc = item["description"] as? String ?? ""
            let inputText = item["inputText"] as? String ?? ""
            guard let obj = try? JSONSerialization.jsonObject(with: Data(inputText.utf8)) as? [String: Any] else {
                check("\(desc) parses", false)
                continue
            }
            let expect = item["expect"] as? [String: Any] ?? [:]
            let without = expect["withoutCreatedAt"] as? [String: Any] ?? [:]
            if let digest = try? CanonicalJSON.snapshotDigest(of: obj) {
                check("\(desc) stripped canonical", String(decoding: digest.data, as: UTF8.self) == without["canonical"] as? String)
                check("\(desc) stripped size", digest.size == without["size"] as? Int)
                check("\(desc) stripped sha256", digest.sha256 == without["sha256"] as? String)
            } else {
                check("\(desc) stripped digest", false)
            }
            let contrast = item["contrast"] as? [String: Any] ?? [:]
            let withCreated = contrast["withCreatedAt"] as? [String: Any] ?? [:]
            if let fullData = try? CanonicalJSON.serialize(obj) {
                check("\(desc) contrast canonical", String(decoding: fullData, as: UTF8.self) == withCreated["canonical"] as? String)
                check("\(desc) contrast sha256", CanonicalJSON.sha256Hex(fullData) == withCreated["sha256"] as? String)
            } else {
                check("\(desc) contrast digest", false)
            }
        }

        // 3. verifySnapshotData behavior: manifest match, tamper, legacy structural-only.
        let snapshot: [String: Any] = [
            "version": 3,
            "createdAt": 1_764_000_000_000,
            "files": [["objectID": "abc", "progress": "12.5"]]
        ]
        guard let goodData = try? JSONSerialization.data(withJSONObject: snapshot, options: [.prettyPrinted, .sortedKeys]),
              let digest = try? CanonicalJSON.snapshotDigest(of: snapshot) else {
            check("fixture snapshot builds", false)
            print("canonical vectors: \(checks) checks, \(failures) failed")
            exit(1)
        }
        let manifest: [String: Any] = [
            "dataSha256": digest.sha256,
            "dataSize": digest.size,
            "dataPath": "snapshots/x/readerzen.json"
        ]
        let verified = try? CanonicalJSON.verifySnapshotData(goodData, manifest: manifest)
        check("matching manifest digest verifies and returns snapshot", verified?["files"] != nil)

        // Legacy manifest without digest fields: passes valid files array, rejects missing/bad files.
        let legacyOK = try? CanonicalJSON.verifySnapshotData(goodData, manifest: ["dataPath": "snapshots/x/readerzen.json"])
        check("legacy manifest without hash fields accepts valid files array", legacyOK != nil)
        let badStructureData = try? JSONSerialization.data(withJSONObject: ["version": 3, "books": [Any]()] as [String: Any])
        var threwStructure = false
        do {
            _ = try CanonicalJSON.verifySnapshotData(badStructureData ?? Data(), manifest: ["dataPath": "a"])
        } catch CanonicalJSONError.invalidSnapshotStructure {
            threwStructure = true
        } catch {}
        check("missing files array throws even in legacy mode", threwStructure)

        let notObjectData = Data("[1,2,3]".utf8)
        var threwNonObject = false
        do {
            _ = try CanonicalJSON.verifySnapshotData(notObjectData, manifest: manifest)
        } catch {
            threwNonObject = true
        }
        check("non-object JSON throws", threwNonObject)

        // Tamper payload without updating manifest -> must throw checksum/size error.
        let tampered: [String: Any] = [
            "version": 3,
            "createdAt": 1_764_000_000_000,
            "files": [["objectID": "abc", "progress": "99.9"]]
        ]
        let tamperedData = try? JSONSerialization.data(withJSONObject: tampered)
        var threwOnTamper = false
        do {
            _ = try CanonicalJSON.verifySnapshotData(tamperedData ?? Data(), manifest: manifest)
        } catch CanonicalJSONError.sizeMismatch(_, _) , CanonicalJSONError.checksumMismatch(_, _) {
            threwOnTamper = true
        } catch {}
        check("tampered payload with mismatched manifest throws verification error (never treated as empty)", threwOnTamper)

        // Same-byte-count tamper isolates SHA-256 comparison.
        let snapshotB: [String: Any] = [
            "version": 3,
            "createdAt": 1_764_000_000_000,
            "files": [["objectID": "abc", "progress": "12.6"]]
        ]
        let dataB = try? JSONSerialization.data(withJSONObject: snapshotB)
        var threwChecksumOnly = false
        do {
            _ = try CanonicalJSON.verifySnapshotData(dataB ?? Data(), manifest: manifest)
        } catch CanonicalJSONError.checksumMismatch {
            threwChecksumOnly = true
        } catch {}
        check("same-length content tamper throws dataSha256 mismatch", threwChecksumOnly)

        print("canonical vectors & snapshot verification: \(checks) checks, \(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}

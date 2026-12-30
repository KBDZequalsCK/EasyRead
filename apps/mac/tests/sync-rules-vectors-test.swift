import Foundation

// The macOS client against the shared position and tombstone vectors.
// Compiled together with ZenPositionRules.swift and DeletionRule.swift by
// run-protocol-vectors.sh.

func canonicalString(_ value: Any) -> String {
    let data = try! JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
    return String(data: data, encoding: .utf8)!
}

func num(_ value: Any?) -> Double? {
    if let n = value as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() { return n.doubleValue }
    if let s = value as? String, !s.isEmpty { return Double(s) }
    return nil
}

func intVal(_ value: Any?) -> Int {
    guard let n = num(value) else { return 0 }
    return Int(n.rounded(.towardZero))
}

func buildModel(_ raw: [String: Any]) -> ZenPositionModel {
    let rawChapters = raw["chapters"] as? [[String: Any]] ?? []
    let chapters = rawChapters.map {
        ZenPositionChapter(
            text: $0["text"] as? String ?? "",
            start: intVal($0["start"]),
            length: intVal($0["length"])
        )
    }
    return ZenPositionModel(chapters: chapters, totalLength: intVal(raw["totalLength"]))
}

func loadFixture(_ name: String, from directory: URL) -> [String: Any] {
    let url = directory.appendingPathComponent(name)
    let data = try! Data(contentsOf: url)
    return try! JSONSerialization.jsonObject(with: data) as! [String: Any]
}

func dictList(_ value: Any?) -> [[String: Any]] {
    return (value as? [Any] ?? []).compactMap { $0 as? [String: Any] }
}

func listOfDictLists(_ value: Any?) -> [[[String: Any]]] {
    return (value as? [Any] ?? []).compactMap { $0 as? [Any] }.map { $0.compactMap { $0 as? [String: Any] } }
}

@main
struct SyncRulesVectorsTest {
    static var checks = 0
    static var failures = 0

    static func report(_ name: String, _ ok: Bool, _ detail: String = "") {
        checks += 1
        if ok { return }
        failures += 1
        print("FAIL: \(name)\(detail.isEmpty ? "" : "  -> \(detail)")")
    }

    static func main() {
        guard CommandLine.arguments.count > 1 else {
            FileHandle.standardError.write("usage: sync-rules-vectors-test <fixtures-dir>\n".data(using: .utf8)!)
            exit(2)
        }
        let fixturesDirectory = URL(fileURLWithPath: CommandLine.arguments[1])

    // 1. Position vectors.
    let positionFixture = loadFixture("position-semantics.json", from: fixturesDirectory)
    let models = positionFixture["models"] as? [String: [String: Any]] ?? [:]
    let positionCases = positionFixture["cases"] as? [[String: Any]] ?? []

    for testCase in positionCases {
        let description = testCase["description"] as? String ?? ""
        let input = testCase["input"] as? [String: Any] ?? [:]
        let expect = testCase["expect"] as? [String: Any] ?? [:]
        let format = input["format"] as? String ?? "EPUB"
        let pageCount = intVal(input["pageCount"])

        var model: ZenPositionModel? = nil
        if let ref = input["model"] {
            if !(ref is NSNull) {
                if let key = ref as? String {
                    model = buildModel(models[key]!)
                } else if let inline = ref as? [String: Any] {
                    model = buildModel(inline)
                }
            }
        }

        if testCase["op"] as? String == "payload" {
            let payload = ZenPositionRules.positionPayload(input: input, model: model)
            let expected = expect["payload"] as? [String: Any]
            if expected == nil {
                SyncRulesVectorsTest.report(description, payload == nil)
            } else {
                let e = expected!
                guard let p = payload else {
                    SyncRulesVectorsTest.report(description, false, "payload was nil")
                    continue
                }
                SyncRulesVectorsTest.report("\(description) (percent)", abs(p.percent - num(e["percent"])!) <= 1e-9, "\(p.percent)")
                SyncRulesVectorsTest.report("\(description) (readPage)", p.readPage == intVal(e["readPage"]))
                SyncRulesVectorsTest.report("\(description) (readChapter)", p.readChapter == intVal(e["readChapter"]))
                SyncRulesVectorsTest.report("\(description) (readText)", p.readText == (e["readText"] as? String ?? ""))
            }
        } else {
            var entry: [String: Any] = ["readText": input["readText"] as? String ?? ""]
            if let ep = input["entryProgress"] {
                if !(ep is NSNull) { entry["progress"] = ep }
            } else {
                let percent = num(input["percent"]) ?? 0
                entry["progress"] = String(percent)
            }
            if let rp = input["readPage"], !(rp is NSNull) {
                entry["readPage"] = rp
            }
            let percent = ZenPositionRules.zenPercent(entry)
            let fraction = ZenPositionRules.remotePosition(
                format: format,
                pageCount: pageCount,
                entry: entry,
                percent: percent,
                model: model
            )
            let expectedFraction = num(expect["fraction"]) ?? .nan
            SyncRulesVectorsTest.report(description, abs(fraction - expectedFraction) <= 1e-9, "\(fraction) != \(expectedFraction)")
        }
    }

    // 2. Tombstone vectors.
    let tombstoneFixture = loadFixture("tombstone-semantics.json", from: fixturesDirectory)
    let tombstoneCases = tombstoneFixture["cases"] as? [[String: Any]] ?? []

    for testCase in tombstoneCases {
        let description = testCase["description"] as? String ?? ""
        let input = testCase["input"] as? [String: Any] ?? [:]
        let expect = testCase["expect"] as? [String: Any] ?? [:]
        let op = testCase["op"] as? String ?? ""

        switch op {
        case "map":
            let tombstones = dictList(input["tombstones"])
            let map = TombstoneRule.collectTombstones(tombstones)
            let expectedMap = (expect["map"] as? [String: Any] ?? [:]).mapValues { intVal($0) }
            SyncRulesVectorsTest.report(description, map == expectedMap, "\(map) != \(expectedMap)")
        case "isTombstoned":
            let tombstones = dictList(input["tombstones"])
            let ids = TombstoneRule.collectTombstones(tombstones)
            let actual = TombstoneRule.isTombstoned(
                ids,
                objectID: input["objectID"] as? String ?? "",
                entryUpdatedAt: intVal(input["entryUpdatedAt"])
            )
            SyncRulesVectorsTest.report(description, actual == (expect["value"] as? Bool ?? false))
        case "merge":
            let lists = listOfDictLists(input["lists"])
            let merged = TombstoneRule.mergeTombstones(lists)
            let expected = expect["tombstones"] as? [[String: Any]] ?? []
            SyncRulesVectorsTest.report(description, canonicalString(merged) == canonicalString(expected))
        case "append":
            let tombstones = dictList(input["tombstones"])
            let appended = TombstoneRule.appendTombstone(
                to: tombstones,
                objectID: input["objectID"] as? String ?? "",
                deletedAt: intVal(input["deletedAt"])
            )
            let expected = expect["tombstones"] as? [[String: Any]] ?? []
            SyncRulesVectorsTest.report(description, canonicalString(appended) == canonicalString(expected))
        default:
            SyncRulesVectorsTest.report("unexpected op \(op)", false)
        }
    }

        print("macOS sync rule vectors: \(checks) checks, \(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}

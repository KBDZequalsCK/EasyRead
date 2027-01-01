import Foundation

@main
struct SyncPolicyTest {
    static func main() {
        guard CommandLine.arguments.count > 1 else {
            FileHandle.standardError.write("usage: sync-policy-test <fixtures-dir>\n".data(using: .utf8)!)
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

        let t0 = Date(timeIntervalSince1970: 1_700_000_000)

        // MARK: 1. Progress conflict decisions.
        func pd(
            _ mode: ZenSyncMode,
            local: Double,
            remote: Double?,
            localDate: Date? = nil,
            remoteDate: Date? = nil
        ) -> ZenProgressConflictDecision {
            ZenSyncPolicy.progressDecision(
                mode: mode,
                localProgress: local,
                remoteProgress: remote,
                localUpdatedAt: localDate,
                remoteUpdatedAt: remoteDate
            )
        }

        check("uploadLocal pushes explicit 0% when local timestamp exists",
              pd(.uploadLocal, local: 0, remote: 0.6, localDate: t0) == .push)
        check("uploadLocal pushes explicit 0% when localProgressUpdatedAt present over cloud 80%",
              pd(.uploadLocal, local: 0, remote: 0.8, localDate: t0.addingTimeInterval(-100)) == .push)
        check("uploadLocal leaves never-read local book alone",
              pd(.uploadLocal, local: 0, remote: 0.6, localDate: nil) == .none)
        check("uploadLocal pushes nonzero local position even without timestamp",
              pd(.uploadLocal, local: 0.25, remote: 0.6) == .push)
        check("downloadRemote pulls cloud position including cloud 0%",
              pd(.downloadRemote, local: 0.7, remote: 0, localDate: t0, remoteDate: t0.addingTimeInterval(-100)) == .pull)
        check("downloadRemote does not pull when cloud has no position",
              pd(.downloadRemote, local: 0.7, remote: nil) == .none)
        check("bidirectional newer local rewinds to 0% over newer cloud progress (bug fix)",
              pd(.bidirectional, local: 0, remote: 0.6, localDate: t0, remoteDate: t0.addingTimeInterval(-10)) == .push)
        check("bidirectional newer cloud timestamp pulls",
              pd(.bidirectional, local: 0.5, remote: 0.3, localDate: t0, remoteDate: t0.addingTimeInterval(5)) == .pull)
        check("bidirectional newer local timestamp pushes",
              pd(.bidirectional, local: 0.3, remote: 0.5, localDate: t0.addingTimeInterval(5), remoteDate: t0) == .push)
        check("bidirectional within ±1s compares numeric values pull",
              pd(.bidirectional, local: 0.3, remote: 0.5, localDate: t0, remoteDate: t0.addingTimeInterval(0.5)) == .pull)
        check("bidirectional within ±1s compares numeric values push",
              pd(.bidirectional, local: 0.5, remote: 0.3, localDate: t0.addingTimeInterval(0.5), remoteDate: t0) == .push)
        check("bidirectional within ±1s equal values returns none",
              pd(.bidirectional, local: 0.5, remote: 0.5, localDate: t0, remoteDate: t0.addingTimeInterval(0.2)) == .none)
        check("bidirectional no local timestamp pulls larger remote",
              pd(.bidirectional, local: 0.0, remote: 0.4, localDate: nil, remoteDate: t0) == .pull)
        check("bidirectional no local timestamp keeps monotonic value compare",
              pd(.bidirectional, local: 0.5, remote: 0.4, localDate: nil, remoteDate: t0) == .push)
        check("bidirectional no local timestamp equal values none",
              pd(.bidirectional, local: 0.4, remote: 0.4, localDate: nil, remoteDate: t0) == .none)
        check("bidirectional missing remote progress pushes nonzero local",
              pd(.bidirectional, local: 0.2, remote: nil, localDate: nil) == .push)
        check("bidirectional missing remote progress never-read none",
              pd(.bidirectional, local: 0.0, remote: nil) == .none)

        // MARK: 2. Download & upload tombstone filters + mergeTombstones.
        let tombstones: [[String: Any]] = [
            ["entity": "file", "objectID": "dead1", "deletedAt": 1000],
            ["entity": "file", "objectID": "dead0", "deletedAt": 0],
            ["entity": "bookmark", "objectID": "bm1", "deletedAt": 500]
        ]
        let ids = TombstoneRule.collectTombstones(tombstones)
        check("shouldSkipDownload skips isRemove != 0 entry even without tombstone",
              ZenSyncPolicy.shouldSkipDownload(objectID: "live", updatedAt: 5000, isRemove: 1, tombstonedIDs: ids))
        check("shouldSkipDownload skips entry with updatedAt <= deletedAt via isTombstoned",
              ZenSyncPolicy.shouldSkipDownload(objectID: "dead1", updatedAt: 1000, isRemove: 0, tombstonedIDs: ids) &&
              ZenSyncPolicy.shouldSkipDownload(objectID: "dead1", updatedAt: 900, isRemove: 0, tombstonedIDs: ids))
        check("shouldSkipDownload keeps rebuilt entry with updatedAt > deletedAt",
              !ZenSyncPolicy.shouldSkipDownload(objectID: "dead1", updatedAt: 1001, isRemove: 0, tombstonedIDs: ids))
        check("shouldSkipDownload skips non-positive deletedAt tombstone",
              ZenSyncPolicy.shouldSkipDownload(objectID: "dead0", updatedAt: 999_999, isRemove: 0, tombstonedIDs: ids))
        check("shouldExcludeFromUpload excludes persisted zenObjectID hit by tombstone",
              ZenSyncPolicy.shouldExcludeFromUpload(objectID: "dead1", tombstonedIDs: ids) &&
              ZenSyncPolicy.shouldExcludeFromUpload(objectID: " dead0 ", tombstonedIDs: ids))
        check("shouldExcludeFromUpload allows clean / nil zenObjectID",
              !ZenSyncPolicy.shouldExcludeFromUpload(objectID: "fresh", tombstonedIDs: ids) &&
              !ZenSyncPolicy.shouldExcludeFromUpload(objectID: nil, tombstonedIDs: ids))

        let mergedTS = TombstoneRule.mergeTombstones([
            tombstones,
            [
                ["entity": "file", "objectID": "dead1", "deletedAt": 800], // earlier positive wins
                ["entity": "file", "objectID": "other", "deletedAt": 0],
                ["entity": "file", "objectID": "other", "deletedAt": 300], // positive beats 0
                ["entity": "custom", "k": "v"]
            ]
        ])
        let mergedIDs = TombstoneRule.collectTombstones(mergedTS)
        check("mergeTombstones dedupes keeping earliest positive deletedAt",
              mergedIDs["dead1"] == 800 && mergedIDs["other"] == 300)
        check("mergeTombstones preserves non-file records verbatim",
              mergedTS.contains { ($0["entity"] as? String) == "bookmark" } &&
              mergedTS.contains { ($0["entity"] as? String) == "custom" && ($0["k"] as? String) == "v" })
        check("mergeTombstones output still satisfies collect/isTombstoned contract",
              TombstoneRule.isTombstoned(mergedIDs, objectID: "dead1", entryUpdatedAt: 799) &&
              !TombstoneRule.isTombstoned(mergedIDs, objectID: "dead1", entryUpdatedAt: 801))

        // A publish attempt merges the baseline with the desired list and the
        // next attempt feeds the already merged list back in. Non-file records
        // have to stay at one copy each, otherwise every publish multiplies
        // them.
        let nonFileBase: [[String: Any]] = [
            ["entity": "file", "objectID": "live1", "deletedAt": 100],
            ["entity": "bookmark", "objectID": "bm1", "deletedAt": 77],
        ]
        var roundMerged = TombstoneRule.mergeTombstones([nonFileBase, nonFileBase])
        check("mergeTombstones does not duplicate identical records", roundMerged.count == 2)
        for _ in 0..<8 {
            roundMerged = TombstoneRule.mergeTombstones([nonFileBase, roundMerged])
        }
        check("repeated tombstone merges do not multiply non-file records",
              roundMerged.count == 2)
        let distinctMerged = TombstoneRule.mergeTombstones([
            [["entity": "bookmark", "objectID": "bm1", "deletedAt": 1]],
            [["entity": "bookmark", "objectID": "bm2", "deletedAt": 2]],
        ])
        check("mergeTombstones keeps non-file records with different content",
              distinctMerged.count == 2)

        // MARK: 2b. Repairing cloud shelf records whose local file is missing.
        let repairFiles: [[String: Any]] = [
            ["objectID": "m1", "fileType": "mobi", "isRemove": 0, "updatedAt": 100],
            ["objectID": "m2", "fileType": "mobi", "isRemove": 0, "updatedAt": 100],
            ["objectID": "m3", "fileType": "mobi", "isRemove": 0, "updatedAt": 100],
            ["objectID": "m4", "fileType": "mobi", "isRemove": 0, "updatedAt": 100],
            ["objectID": "m5", "fileType": "mobi", "isRemove": 1, "updatedAt": 100],
            ["objectID": "m6", "fileType": "mobi", "isRemove": 0, "updatedAt": 50],
        ]
        let repairPlan = ZenSyncPolicy.mirrorRepairPlan(
            books: [
                (path: "/c/m1.mobi", isCloudShelf: true, localBytes: 0, matchedEntryIndex: 0),
                (path: "/c/m2.mobi", isCloudShelf: true, localBytes: 5000, matchedEntryIndex: 1),
                (path: "/local/m3.mobi", isCloudShelf: false, localBytes: 0, matchedEntryIndex: 2),
                (path: "/c/m4.mobi", isCloudShelf: true, localBytes: 0, matchedEntryIndex: 3),
                (path: "/c/m5.mobi", isCloudShelf: true, localBytes: 0, matchedEntryIndex: 4),
                (path: "/c/m6.mobi", isCloudShelf: true, localBytes: 0, matchedEntryIndex: 5),
                (path: "/c/nil.mobi", isCloudShelf: true, localBytes: 0, matchedEntryIndex: nil),
            ],
            files: repairFiles,
            tombstonedIDs: ["m6": 500],
            supportedFormats: ["mobi"]
        )
        check("missing cloud mirror files are scheduled to be downloaded again",
              repairPlan.map { $0.objectID } == ["m1", "m4"])
        check("repair downloads go back to the path the shelf record already uses",
              repairPlan.first.map { $0.destinationPath } == "/c/m1.mobi")
        check("tombstoned, removed and unmatched entries are never repaired",
              !repairPlan.contains { $0.objectID == "m5" || $0.objectID == "m6" })

        let dupPlan = ZenSyncPolicy.mirrorRepairPlan(
            books: [
                (path: "/c/a.mobi", isCloudShelf: true, localBytes: 0, matchedEntryIndex: 0),
                (path: "/c/b.mobi", isCloudShelf: true, localBytes: 0, matchedEntryIndex: 0),
            ],
            files: repairFiles,
            tombstonedIDs: [:],
            supportedFormats: ["mobi"]
        )
        check("two records matching the same entry repair it only once",
              dupPlan.count == 1 && dupPlan[0].destinationPath == "/c/a.mobi")

        // MARK: 3. Shelf removal + anchor guard.
        func shelfBook(
            _ label: String,
            objectID: String = "",
            cloudShelf: Bool = true,
            mirror: Bool = true,
            matchIndex: Int? = nil,
            addedAtMs: Int64 = 1000,
            purgedMatchIndex: Int? = nil
        ) -> (UUID, ZenShelfCandidate) {
            let uuid = UUID()
            _ = label
            return (uuid, ZenShelfCandidate(
                id: uuid,
                objectID: objectID,
                isCloudShelfBook: cloudShelf,
                isCloudCacheMirror: mirror,
                matchIndex: matchIndex,
                addedAtMs: addedAtMs,
                purgedMatchIndex: purgedMatchIndex
            ))
        }

        // 3a. isRemove explicit deletion works even without anchor.
        let removedEntryBook = shelfBook("removed", objectID: "oid-r", matchIndex: 0)
        let nonCloudBook = shelfBook("local", objectID: "", cloudShelf: false, mirror: false, matchIndex: 1)
        let filesIsRemove: [[String: Any]] = [
            ["objectID": "oid-r", "isRemove": 1, "updatedAt": 2000],
            ["objectID": "oid-l", "isRemove": 0, "updatedAt": 2000]
        ]
        let planIsRemove = ZenSyncPolicy.shelfRemovalPlan(
            items: [removedEntryBook.1, nonCloudBook.1],
            files: filesIsRemove,
            tombstones: [],
            hasSnapshot: true,
            latestSnapshotDateMs: 3000
        )
        check("isRemove=1 removes matched .jianguoyun shelf record without anchor",
              planIsRemove.removeBookIDs == [removedEntryBook.0])
        check("isRemove=1 never removes non-cloud folder book even if matched",
              !planIsRemove.removeBookIDs.contains(nonCloudBook.0))

        // 3b. Foreign non-empty snapshot with 0 anchors never sweeps cloud mirrors.
        let mirrorA = shelfBook("mA", objectID: "mA")
        let mirrorB = shelfBook("mB", objectID: "mB")
        let foreignFiles: [[String: Any]] = [
            ["objectID": "foreign1", "isRemove": 0, "updatedAt": 100],
            ["objectID": "foreign2", "isRemove": 0, "updatedAt": 100]
        ]
        let foreignPlan = ZenSyncPolicy.shelfRemovalPlan(
            items: [mirrorA.1, mirrorB.1],
            files: foreignFiles,
            tombstones: [],
            hasSnapshot: true
        )
        check("foreign snapshot with 0 anchors never vanishes cloud cache mirrors",
              foreignPlan.removeBookIDs.isEmpty && !foreignPlan.anchored && !foreignPlan.canSweepVanished,
              "\(foreignPlan.removeBookIDs.count) removed")

        // 3c. Anchored snapshot sweeps only vanished cache mirrors, not local imported files on webdav shelf.
        let anchorBook = shelfBook("anchor", objectID: "foreign1", matchIndex: 0)
        let vanishedMirror = shelfBook("vanishedMirror", objectID: "gone-mirror", mirror: true, matchIndex: nil)
        let vanishedNonMirror = shelfBook("importedOnWebDAV", objectID: "gone-local", mirror: false, matchIndex: nil)
        let anchoredPlan = ZenSyncPolicy.shelfRemovalPlan(
            items: [anchorBook.1, vanishedMirror.1, vanishedNonMirror.1],
            files: foreignFiles,
            tombstones: [],
            hasSnapshot: true
        )
        check("anchored non-empty snapshot sweeps vanished cache mirror",
              anchoredPlan.removeBookIDs.contains(vanishedMirror.0) && anchoredPlan.canSweepVanished,
              "\(anchoredPlan.removeBookIDs)")
        check("anchored vanished sweep does not remove non-cache-mirror shelf file",
              !anchoredPlan.removeBookIDs.contains(vanishedNonMirror.0))
        check("anchored book itself kept and zenObjectID learned/confirmed",
              !anchoredPlan.removeBookIDs.contains(anchorBook.0))

        // 3d. Empty snapshot: never vanishes mirrors, still honors top-level tombstones without anchor.
        let tombMirror = shelfBook("tombMirror", objectID: "dead1", mirror: true)
        let plainMirror = shelfBook("plainMirror", objectID: "plain", mirror: true)
        let emptyPlan = ZenSyncPolicy.shelfRemovalPlan(
            items: [tombMirror.1, plainMirror.1],
            files: [],
            tombstones: tombstones,
            hasSnapshot: true
        )
        check("empty snapshot never vanishes unmatched cache mirror",
              !emptyPlan.removeBookIDs.contains(plainMirror.0))
        check("tombstones still remove matching cloud book even with empty files and 0 anchors",
              emptyPlan.removeBookIDs.contains(tombMirror.0))

        // 3e. Matched entry with tombstone timestamp rule + zenObjectID write-back.
        let entryTomb = shelfBook("entryTomb", objectID: "", matchIndex: 0)
        let entryRebuilt = shelfBook("entryRebuilt", objectID: "old-id", matchIndex: 1)
        let tsFiles: [[String: Any]] = [
            ["objectID": "killed-in-files", "isRemove": 0, "updatedAt": 900],
            ["objectID": "rebuilt-id", "isRemove": 0, "updatedAt": 1500]
        ]
        let tsPlan = ZenSyncPolicy.shelfRemovalPlan(
            items: [entryTomb.1, entryRebuilt.1],
            files: tsFiles,
            tombstones: [
                ["entity": "file", "objectID": "killed-in-files", "deletedAt": 1000],
                ["entity": "file", "objectID": "rebuilt-id", "deletedAt": 1000]
            ],
            hasSnapshot: true
        )
        check("matched live-looking entry killed by isTombstoned timestamp rule",
              tsPlan.removeBookIDs.contains(entryTomb.0))
        check("entry with updatedAt > deletedAt survives tombstone",
              !tsPlan.removeBookIDs.contains(entryRebuilt.0))
        check("matched entry objectID written back to book zenObjectID map",
              tsPlan.zenObjectIDUpdates[entryRebuilt.0] == "rebuilt-id")

        // 3f. Legacy no-objectID purgedEntries + deletion time / addedAt.
        let purged = [["objectID": "leg1", "displayName": "Legacy", "fileType": "epub"]]
        let legacyOld = shelfBook("legacyOld", addedAtMs: 500, purgedMatchIndex: 0)
        let legacyReAdd = shelfBook("legacyReAdd", addedAtMs: 2000, purgedMatchIndex: 0)
        let legacyPlan = ZenSyncPolicy.shelfRemovalPlan(
            items: [legacyOld.1, legacyReAdd.1],
            files: foreignFiles,
            tombstones: [["entity": "file", "objectID": "leg1", "deletedAt": 1000]],
            purgedEntries: purged,
            hasSnapshot: true
        )
        check("legacy book added before tombstone removed via purgedEntries",
              legacyPlan.removeBookIDs.contains(legacyOld.0))
        check("legacy book re-added after tombstone (addedAt > deletedAt) survives",
              !legacyPlan.removeBookIDs.contains(legacyReAdd.0))

        // MARK: 4. Three-way rebase.
        func fileEntry(_ id: String, progress: String, updatedAt: Int, isRemove: Int = 0, extra: [String: Any] = [:]) -> [String: Any] {
            var d: [String: Any] = [
                "objectID": id, "progress": progress, "updatedAt": updatedAt, "isRemove": isRemove
            ]
            for (k, v) in extra { d[k] = v }
            return d
        }

        // Remote added entry survives; local unchanged takes remote latest; local changed takes local version.
        let baseR: [[String: Any]] = [
            fileEntry("A", progress: "10", updatedAt: 100),
            fileEntry("B", progress: "20", updatedAt: 100)
        ]
        let desiredR: [[String: Any]] = [
            fileEntry("A", progress: "10", updatedAt: 100), // unchanged locally
            fileEntry("B", progress: "45", updatedAt: 150)  // changed locally
        ]
        let latestR: [[String: Any]] = [
            fileEntry("A", progress: "33", updatedAt: 200, extra: ["remoteOnlyField": "keepMe"]), // changed remotely
            fileEntry("B", progress: "21", updatedAt: 130),
            fileEntry("C", progress: "5", updatedAt: 190) // remote new addition
        ]
        let rebased = ZenSyncPolicy.rebaseFiles(base: baseR, desired: desiredR, latest: latestR, tombstonesMerged: [])
        let rebasedByID = Dictionary(uniqueKeysWithValues: rebased.compactMap { e -> (String, [String: Any])? in
            guard let id = e["objectID"] as? String else { return nil }
            return (id, e)
        })
        check("rebase keeps remote-added entry", rebasedByID["C"] != nil)
        check("rebase adopts remote latest when local unchanged",
              (rebasedByID["A"]?["progress"] as? String) == "33" &&
              (rebasedByID["A"]?["remoteOnlyField"] as? String) == "keepMe")
        check("rebase uses local version when local changed",
              (rebasedByID["B"]?["progress"] as? String) == "45")

        // Remote isRemove tombstone cannot be revived by local progress edit.
        let baseT = [fileEntry("D", progress: "10", updatedAt: 100)]
        let desiredT = [fileEntry("D", progress: "60", updatedAt: 200)]
        let latestT = [fileEntry("D", progress: "10", updatedAt: 500, isRemove: 1, extra: ["deleteDate": 500])]
        let rebasedT = ZenSyncPolicy.rebaseFiles(base: baseT, desired: desiredT, latest: latestT, tombstonesMerged: [])
        check("remote isRemove=1 tombstone not revived by local progress edit",
              rebasedT.first?["isRemove"] as? Int == 1 && rebasedT.first?["updatedAt"] as? Int == 500)

        // Top-level tombstonesMerged kills stale local entry even when latest entry isRemove==0.
        let baseTS = [fileEntry("E", progress: "10", updatedAt: 100)]
        let desiredTS = [fileEntry("E", progress: "80", updatedAt: 900)] // <= deletedAt 1000 -> tombstoned
        let latestTS = [fileEntry("E", progress: "20", updatedAt: 1200)] // remote survived tombstone
        let mergedTSList = TombstoneRule.mergeTombstones([[["entity": "file", "objectID": "E", "deletedAt": 1000]]])
        let rebasedTS = ZenSyncPolicy.rebaseFiles(base: baseTS, desired: desiredTS, latest: latestTS, tombstonesMerged: mergedTSList)
        check("local entry killed by top-level tombstone does not overwrite remote survivor",
              (rebasedTS.first?["progress"] as? String) == "20" && (rebasedTS.first?["updatedAt"] as? Int) == 1200)

        // Explicit local new re-add with updatedAt > deletedAt survives per timestamp rule.
        let desiredReAdd = [fileEntry("F", progress: "0", updatedAt: 2000)]
        let latestReAdd = [fileEntry("F", progress: "50", updatedAt: 1000, isRemove: 1)]
        let tombF: [[String: Any]] = [["entity": "file", "objectID": "F", "deletedAt": 1000]]
        let rebasedReAdd = ZenSyncPolicy.rebaseFiles(base: [], desired: desiredReAdd, latest: latestReAdd, tombstonesMerged: tombF)
        check("explicit local re-add with updatedAt > deletedAt allowed to survive",
              rebasedReAdd.first?["isRemove"] as? Int == 0)
        let desiredOldAdd = [fileEntry("F", progress: "0", updatedAt: 800)]
        let rebasedOldAdd = ZenSyncPolicy.rebaseFiles(base: [], desired: desiredOldAdd, latest: latestReAdd, tombstonesMerged: tombF)
        check("stale add with updatedAt <= deletedAt stays tombstoned",
              rebasedOldAdd.first?["isRemove"] as? Int == 1)

        // Never drop base isRemove tombstone absent from latest/desired; preserve unkeyed latest entries.
        let tombOnlyBase = [fileEntry("G", progress: "0", updatedAt: 100, isRemove: 1)]
        let rebasedKeepTomb = ZenSyncPolicy.rebaseFiles(base: tombOnlyBase, desired: [], latest: [], tombstonesMerged: tombF)
        check("known isRemove tombstone from base never dropped by rebase", rebasedKeepTomb.count == 1)
        let unkeyed: [[String: Any]] = [["displayName": "", "note": "no-key"]]
        let rebasedUnkeyed = ZenSyncPolicy.rebaseFiles(base: [], desired: [], latest: unkeyed, tombstonesMerged: [])
        check("unkeyed legacy latest entries preserved verbatim", rebasedUnkeyed.count == 1 && rebasedUnkeyed[0]["note"] as? String == "no-key")

        // Fallback key when objectID is empty: webdav path and name+type.
        let extraA = "{\"webdav\":{\"path\":\"objects/books/same.epub\"}}"
        let pBase = [["displayName": "OldTitle", "fileType": "epub", "extraJSON": extraA, "progress": "10"]]
        let pDesired = [["displayName": "OldTitle", "fileType": "epub", "extraJSON": extraA, "progress": "10"]]
        let pLatest = [["displayName": "NewTitle", "fileType": "epub", "extraJSON": extraA, "progress": "77"]]
        let pMerged = ZenSyncPolicy.rebaseFiles(base: pBase, desired: pDesired, latest: pLatest, tombstonesMerged: [])
        check("rebase falls back to webdav path key when objectID empty (remote rename survives)",
              pMerged.count == 1 && pMerged[0]["progress"] as? String == "77" && pMerged[0]["displayName"] as? String == "NewTitle")

        // MARK: 5. Snapshot names, UTC date parsing, GC rules.
        let epochUTC = 1_795_664_561.123 // 2026-11-26 03:42:41.123 UTC
        let fixedDate = Date(timeIntervalSince1970: epochUTC)
        let generatedName = ZenSnapshotRules.snapshotName(from: fixedDate, hexSuffix: "A1B2C3")
        check("snapshotName is UTC yyyyMMdd-HHmmss-SSS-<6 lowercase hex>",
              generatedName == "20261126-034241-123-a1b2c3", generatedName)
        check("snapshotName valid by isValidSnapshotName",
              ZenSnapshotRules.isValidSnapshotName(generatedName))
        let randomName1 = ZenSnapshotRules.snapshotName(from: fixedDate)
        let randomName2 = ZenSnapshotRules.snapshotName(from: fixedDate)
        check("random snapshot names match strict format and differ on same millisecond",
              ZenSnapshotRules.isValidSnapshotName(randomName1) &&
              ZenSnapshotRules.isValidSnapshotName(randomName2) && randomName1 != randomName2)

        if let parsedNew = ZenSnapshotRules.date(fromSnapshotName: "20261126-034241-123-a1b2c3") {
            check("date(fromSnapshotName:) parses new format in UTC ignoring hex",
                  abs(parsedNew.timeIntervalSince1970 - epochUTC) < 0.0005, "\(parsedNew.timeIntervalSince1970)")
        } else {
            check("date(fromSnapshotName:) parses new format in UTC ignoring hex", false)
        }
        if let parsedLegacy = ZenSnapshotRules.date(fromSnapshotName: "20261126-034241-123") {
            check("date(fromSnapshotName:) parses legacy format in UTC",
                  abs(parsedLegacy.timeIntervalSince1970 - epochUTC) < 0.0005)
        } else {
            check("date(fromSnapshotName:) parses legacy format in UTC", false)
        }
        check("date(fromSnapshotName:) accepts uppercase hex suffix",
              ZenSnapshotRules.date(fromSnapshotName: "20261126-034241-123-ABCDEF") != nil)
        check("date(fromSnapshotName:) rejects invalid calendar date and garbage",
              ZenSnapshotRules.date(fromSnapshotName: "20261399-999999-999-abc") == nil &&
              ZenSnapshotRules.date(fromSnapshotName: "20261126-034241") == nil &&
              ZenSnapshotRules.date(fromSnapshotName: "not-a-date") == nil)
        check("isValidSnapshotName rejects path traversal, non-hex suffix, missing milliseconds",
              !ZenSnapshotRules.isValidSnapshotName("../20261126-034241-123-a1b2c3") &&
              !ZenSnapshotRules.isValidSnapshotName("20261126-034241-123-zzzzzz") &&
              !ZenSnapshotRules.isValidSnapshotName("20261126-034241-123/") &&
              !ZenSnapshotRules.isValidSnapshotName("20261126-034241-a1b2c3") &&
              !ZenSnapshotRules.isValidSnapshotName("objects"))
        check("snapshotName(fromDataPath:) extracts valid name and rejects traversal",
              ZenSnapshotRules.snapshotName(fromDataPath: "snapshots/\(generatedName)/readerzen.json") == generatedName &&
              ZenSnapshotRules.snapshotName(fromDataPath: "snapshots/../../etc/readerzen.json") == nil &&
              ZenSnapshotRules.snapshotName(fromDataPath: "other/\(generatedName)/readerzen.json") == nil)

        let now = Date(timeIntervalSince1970: 1_800_000_000)
        func nameDaysAgo(_ days: Double) -> String {
            ZenSnapshotRules.snapshotName(from: now.addingTimeInterval(-days * 86_400), hexSuffix: "abcdef")
        }
        let oldUnprotected = nameDaysAgo(10)
        let oldProtected = nameDaysAgo(12)
        let recentUnprotected = nameDaysAgo(1)
        let boundaryExact = nameDaysAgo(7)
        let listed = [
            oldUnprotected, oldProtected, recentUnprotected, boundaryExact,
            "objects", "20261126-034241", "../../escape", "random-dir"
        ]
        let prune = ZenSnapshotRules.snapshotFoldersToPrune(
            listed: listed,
            protected: Set(["snapshots/\(oldProtected)", "snapshots"]),
            now: now,
            maxAge: 7 * 86_400
        )
        check("GC prunes only unprotected snapshot dirs older than maxAge (>= 7 days)",
              prune == [oldUnprotected, boundaryExact].sorted(), "\(prune)")

        // MARK: 6. Generated manifest & snapshot structure against shared fixtures.
        func loadFixture(_ name: String) -> [String: Any]? {
            guard let data = try? Data(contentsOf: fixtures.appendingPathComponent(name)) else { return nil }
            return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        }

        let manifestFixture = loadFixture("manifest-structure.json")
        let oldHistory: [[String: Any]] = (1...25).map { idx in
            [
                "snapshotRoot": "snapshots/old-root-\(idx)",
                "createdAt": 1_000 + idx,
                "createdAtText": "text",
                "manifestPath": "snapshots/old-root-\(idx)/manifest.json"
            ]
        }
        let sampleFiles: [[String: Any]] = [
            [
                "objectID": "obj1",
                "displayName": "测试书",
                "fileType": "epub",
                "fileSize": "123456",
                "createDate": 1_700_000_000_000,
                "updatedAt": 1_700_000_000_000,
                "extraJSON": "{\"webdav\":{\"path\":\"objects/books/abc.epub\",\"sha256\":\"abc\"}}"
            ]
        ]
        var snapshotBody: [String: Any] = [
            "app": "readerZen",
            "formatVersion": 1,
            "files": sampleFiles,
            "tombstones": [["entity": "file", "objectID": "gone", "deletedAt": 123_456] as [String: Any]],
            "deviceId": "device-test",
            "createdAt": 1_700_000_100_000
        ]
        let digest = try? CanonicalJSON.snapshotDigest(of: snapshotBody)
        let manifest = ZenSnapshotRules.makeManifest(
            files: sampleFiles,
            previousManifest: ["snapshots": oldHistory, "covers": [["objectID": "c1"]]],
            snapshotName: generatedName,
            createdAtMs: 1_795_664_561_123,
            createdAtText: "2026.11.26 11:42:41",
            sha256: digest?.sha256 ?? "",
            dataSize: digest?.size ?? 0,
            previousSnapshotName: "20261126-034240-000-ffffff"
        )
        snapshotBody["tombstones"] = (snapshotBody["tombstones"] as? [[String: Any]]) ?? []

        if let fields = manifestFixture?["fields"] as? [String: Any] {
            var requiredCount = 0
            var allPresent = true
            for (key, specAny) in fields {
                guard let spec = specAny as? [String: Any], (spec["required"] as? Bool) == true else { continue }
                requiredCount += 1
                if manifest[key] == nil { allPresent = false }
            }
            check("manifest contains every required field in manifest-structure.json fixture",
                  allPresent && requiredCount >= 11, "requiredCount=\(requiredCount)")
            check("manifest formatVersion value matches fixture",
                  (manifest["formatVersion"] as? Int) == (manifestFixture?["formatVersion"] as? Int ?? 3))
        } else {
            check("manifest fixture loaded", false)
        }
        check("manifest dataPath / snapshotRoot / dataSha256 / dataSize consistent",
              manifest["dataPath"] as? String == "snapshots/\(generatedName)/readerzen.json" &&
              manifest["snapshotRoot"] as? String == "snapshots/\(generatedName)" &&
              manifest["dataSha256"] as? String == digest?.sha256 &&
              manifest["dataSize"] as? Int == digest?.size)
        let hist = manifest["snapshots"] as? [[String: Any]] ?? []
        check("manifest snapshots history capped at 20 and includes current snapshotRoot",
              hist.count == 20 && hist.last?["snapshotRoot"] as? String == "snapshots/\(generatedName)" &&
              Set(hist.compactMap { $0["snapshotRoot"] as? String }).count == hist.count,
              "count=\(hist.count)")
        let manifestBooks = manifest["books"] as? [[String: Any]] ?? []
        check("manifest books index mirrors files with remotePath/size/sha256",
              manifestBooks.count == 1 && manifestBooks[0]["remotePath"] as? String == "objects/books/abc.epub" &&
              (manifestBooks[0]["size"] as? Int) == 123456)

        if let snapFields = loadFixture("snapshot-structure.json")?["topLevelFields"] as? [String: Any] {
            var snapOK = true
            for (key, specAny) in snapFields {
                guard let spec = specAny as? [String: Any], (spec["required"] as? Bool) == true else { continue }
                guard let value = snapshotBody[key] else { snapOK = false; break }
                let type = spec["type"] as? String ?? ""
                if type == "string" && !(value is String) { snapOK = false }
                if type == "array" && !(value is [Any]) { snapOK = false }
                if type == "number" && !(value is NSNumber) { snapOK = false }
            }
            check("snapshot body satisfies snapshot-structure.json required top-level fields", snapOK)
        } else {
            check("snapshot fixture loaded", false)
        }

        // Round-trip canonical checksum on JSONSerialization-parsed snapshot (what readers actually do).
        if let wireData = try? JSONSerialization.data(withJSONObject: snapshotBody, options: [.prettyPrinted, .sortedKeys]),
           let parsed = try? CanonicalJSON.verifySnapshotData(wireData, manifest: manifest) {
            check("self-generated snapshot passes verifySnapshotData round-trip after JSON wire serialization",
                  (parsed["files"] as? [Any])?.count == 1)
        } else {
            check("self-generated snapshot passes verifySnapshotData round-trip after JSON wire serialization", false)
        }


        // MARK: 7. Test-only reference ZenPositionRules.positionPayload with localTextAnchor priority (production uses CorePositionBridge).
        let ch1 = "Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu"
        let ch2 = "TargetAnchorSentence appears here in chapter two for exact match."
        let posModel = ZenPositionModel(
            chapters: [
                ZenPositionChapter(text: ch1, start: 0, length: ch1.utf16.count),
                ZenPositionChapter(text: ch2, start: ch1.utf16.count, length: ch2.utf16.count)
            ],
            totalLength: ch1.utf16.count + ch2.utf16.count
        )
        let ch2StartFraction = Double(ch1.utf16.count) / Double(posModel.totalLength)
        // localTextAnchor should win over locatorText (which points elsewhere).
        let localWins = ZenPositionRules.positionPayload(
            input: [
                "format": "EPUB", "progress": ch2StartFraction,
                "locatorText": "Alpha beta", "locatorProgress": 0.02
            ],
            model: posModel,
            localTextAnchor: "TargetAnchorSentence",
            localTextAnchorProgress: ch2StartFraction
        )
        check("positionPayload prefers localTextAnchor over zen locatorText when within tolerance",
              localWins?.readText == "TargetAnchorSentence" &&
              (localWins?.percent ?? 0) > 49.0, "\(String(describing: localWins))")

        // When localTextAnchorProgress too far from progress (>0.01), falls back to locatorText.
        let fallbackZen = ZenPositionRules.positionPayload(
            input: [
                "format": "EPUB", "progress": ch2StartFraction,
                "locatorText": "TargetAnchorSentence", "locatorProgress": ch2StartFraction
            ],
            model: posModel,
            localTextAnchor: "Alpha beta",
            localTextAnchorProgress: 0.0
        )
        check("stale localTextAnchor beyond 0.01 tolerance ignored in favor of locatorText",
              fallbackZen?.readText == "TargetAnchorSentence" && (fallbackZen?.percent ?? 0) > 49.0)

        // Default parameters (no localTextAnchor) preserve original vector behavior and shownPercent override.
        let defaultPayload = ZenPositionRules.positionPayload(
            input: [
                "format": "EPUB", "progress": ch2StartFraction, "shownPercent": 0.25,
                "locatorText": "TargetAnchorSentence", "locatorProgress": ch2StartFraction
            ],
            model: posModel
        )
        check("positionPayload default params keep shownPercent override and locator behavior",
              abs((defaultPayload?.percent ?? 0) - 25.0) < 1e-9 &&
              defaultPayload?.readText == "TargetAnchorSentence")

        check("progressDecision bidirectional local timestamp with nil remote timestamp pushes (even 0%)",
              pd(.bidirectional, local: 0.0, remote: 0.5, localDate: t0, remoteDate: nil) == .push)

        let snapshotNameFixture = loadFixture("snapshot-names.json") ?? [:]
        if let cases = snapshotNameFixture["cases"] as? [[String: Any]] {
            for item in cases {
                let name = item["name"] as? String ?? ""
                let valid = item["valid"] as? Bool ?? false
                check("snapshot name valid flag \(name)", ZenSnapshotRules.isValidSnapshotName(name) == valid)
                if valid, let expectedMs = item["epochMs"] as? NSNumber {
                    let parsed = ZenSnapshotRules.date(fromSnapshotName: name)
                    let actualMs = Int64(((parsed?.timeIntervalSince1970 ?? 0) * 1000).rounded())
                    check("snapshot UTC epoch ms \(name)", actualMs == expectedMs.int64Value)
                } else if !valid {
                    check("invalid snapshot has no date \(name)", ZenSnapshotRules.date(fromSnapshotName: name) == nil)
                }
            }
        }
        if let formatExamples = snapshotNameFixture["formatExamples"] as? [[String: Any]] {
            for example in formatExamples {
                if let name = example["name"] as? String {
                    check("format example valid \(name)", ZenSnapshotRules.isValidSnapshotName(name))
                }
            }
        }
        let formatFixture = loadFixture("sync-formats.json") ?? [:]
        if let extensions = formatFixture["extensions"] as? [String] {
            check("mac sync extension set matches shared fixture",
                  ZenSyncPolicy.syncExtensions == Set(extensions))
        }
        if let unsupported = formatFixture["unsupportedExamples"] as? [String] {
            check("unsupported extensions excluded on mac",
                  unsupported.allSatisfy { !ZenSyncPolicy.syncExtensions.contains($0) })
        }

        print("sync policy & snapshot rules tests: \(checks) checks, \(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}

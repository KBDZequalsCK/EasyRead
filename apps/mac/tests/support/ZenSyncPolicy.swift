// Test-only reference for vector executors.
// Production sync reconciliation runs in core `ZenSyncEngine` via JavaScriptCore.
// (`ZenSyncMode` is duplicated here because `sync-policy-test` compiles this file
// without `Sources/EasyRead/ZenReaderSync.swift`.)
import Foundation

enum ZenSyncMode {
    /// Exchange positions in both directions, newest timestamp wins.
    case bidirectional
    /// Upload every matched local position, even when the cloud copy looks newer.
    case uploadLocal
    /// Apply every matched cloud position locally, even when the local copy looks newer.
    case downloadRemote
}

enum ZenProgressConflictDecision: String, Equatable {
    case none
    case pull
    case push
}

struct ZenShelfCandidate {
    let id: UUID
    /// Persisted `LibraryBook.zenObjectID` (trimmed; empty when unknown).
    let objectID: String
    /// `book.source == .jianguoyun` (the WebDAV shelf). Folder-imported books are never removed by cloud rules.
    let isCloudShelfBook: Bool
    /// `ZenBookCache.contains(book.path)` — a downloaded mirror of a cloud book.
    let isCloudCacheMirror: Bool
    /// Result of matching this book against `files` (`nil` when unmatched).
    let matchIndex: Int?
    let addedAtMs: Int64
    /// Index into `purgedEntries` for legacy records without `zenObjectID`.
    let purgedMatchIndex: Int?

    init(
        id: UUID,
        objectID: String,
        isCloudShelfBook: Bool,
        isCloudCacheMirror: Bool,
        matchIndex: Int?,
        addedAtMs: Int64,
        purgedMatchIndex: Int? = nil
    ) {
        self.id = id
        self.objectID = objectID
        self.isCloudShelfBook = isCloudShelfBook
        self.isCloudCacheMirror = isCloudCacheMirror
        self.matchIndex = matchIndex
        self.addedAtMs = addedAtMs
        self.purgedMatchIndex = purgedMatchIndex
    }
}

struct ZenShelfRemovalPlan {
    let removeBookIDs: [UUID]
    /// Persisted `objectID` learned from matched snapshot entries, keyed by book `id`.
    let zenObjectIDUpdates: [UUID: String]
    let anchored: Bool
    let anchorCount: Int
    let cloudMirrorCount: Int
    let canSweepVanished: Bool
}

/// Swift reference copy of the sync reconciliation policy, kept under
/// `tests/support/` for `sync-policy-test.swift` only. Foundation-only;
/// relies only on `TombstoneRule`.
enum ZenSyncPolicy {
    /// Single cross-platform sync format extension set (matches packages/spec/fixtures/sync-formats.json).
    static let syncExtensions: Set<String> = [
        "txt", "epub", "pdf", "mobi", "azw", "azw3", "fb2", "cbz", "rtf", "docx", "md", "markdown"
    ]

    // MARK: - Progress conflict (PROTOCOL.md §4.3, core ZenSyncEngine)

    static func progressDecision(
        mode: ZenSyncMode,
        localProgress: Double,
        remoteProgress: Double?,
        localUpdatedAt: Date?,
        remoteUpdatedAt: Date?
    ) -> ZenProgressConflictDecision {
        switch mode {
        case .uploadLocal:
            // A local progress record wins even at 0%; untouched books never
            // reset a real cloud position.
            return (localProgress > 0.0001 || localUpdatedAt != nil) ? .push : .none
        case .downloadRemote:
            return remoteProgress != nil ? .pull : .none
        case .bidirectional:
            guard let remote = remoteProgress else {
                return localProgress > 0.0001 ? .push : .none
            }
            guard let localDate = localUpdatedAt else {
                // Never-read-on-this-Mac records (no timestamp) stay monotonic.
                if remote > localProgress + 0.0001 { return .pull }
                if localProgress > remote + 0.0001 { return .push }
                return .none
            }
            guard let remoteDate = remoteUpdatedAt else {
                // Local has a real timestamp, remote has none: local is newer,
                // including an explicit rewind to 0% (first page).
                return .push
            }
            let localSeconds = localDate.timeIntervalSince1970
            let remoteSeconds = remoteDate.timeIntervalSince1970
            if remoteSeconds > localSeconds + 1.0 {
                return .pull
            }
            if localSeconds > remoteSeconds + 1.0 {
                // Newer local reading wins even when it moved back to 0%.
                return .push
            }
            // Within the ±1s window compare numeric positions.
            if remote > localProgress + 0.0001 { return .pull }
            if localProgress > remote + 0.0001 { return .push }
            return .none
        }
    }

    // MARK: - Tombstones for download / upload

    static func shouldSkipDownload(
        objectID: String,
        updatedAt: Int,
        isRemove: Int,
        tombstonedIDs: [String: Int]
    ) -> Bool {
        if isRemove != 0 { return true }
        return TombstoneRule.isTombstoned(
            tombstonedIDs,
            objectID: objectID,
            entryUpdatedAt: updatedAt
        )
    }

    static func shouldExcludeFromUpload(
        objectID: String?,
        tombstonedIDs: [String: Int]
    ) -> Bool {
        let id = (objectID ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !id.isEmpty else { return false }
        return TombstoneRule.isTombstoned(tombstonedIDs, objectID: id, entryUpdatedAt: 0)
    }

    // MARK: - Shelf removal (isRemove + tombstones + anchored vanished sweep)

    static func shelfRemovalPlan(
        items: [ZenShelfCandidate],
        files: [[String: Any]],
        tombstones: [[String: Any]],
        purgedEntries: [[String: Any]] = [],
        hasSnapshot: Bool,
        latestSnapshotDateMs: Int64 = 0
    ) -> ZenShelfRemovalPlan {
        let tombstonedIDs = TombstoneRule.collectTombstones(tombstones)

        func resolveIndex(for item: ZenShelfCandidate) -> Int? {
            if let index = item.matchIndex, files.indices.contains(index) {
                return index
            }
            if !item.objectID.isEmpty {
                for (index, entry) in files.enumerated()
                where trimmedString(entry["objectID"]) == item.objectID {
                    return index
                }
            }
            return nil
        }

        let resolvedIndices = items.map { resolveIndex(for: $0) }
        var anchorCount = 0
        var cloudMirrorCount = 0
        for (item, index) in zip(items, resolvedIndices) where item.isCloudShelfBook {
            if item.isCloudCacheMirror { cloudMirrorCount += 1 }
            let idInFiles = !item.objectID.isEmpty && files.contains {
                trimmedString($0["objectID"]) == item.objectID
            }
            if index != nil || idInFiles {
                anchorCount += 1
            }
        }
        let anchored = anchorCount > 0
        // Vanished purge requires a non-empty snapshot AND at least one local
        // cloud identity still present in it. An empty or foreign snapshot
        // (e.g. after switching layouts) must never wipe the shelf.
        let canSweepVanished = hasSnapshot && !files.isEmpty && anchored

        var removeIDs: [UUID] = []
        var objectIDUpdates: [UUID: String] = [:]

        for (offset, item) in items.enumerated() {
            guard item.isCloudShelfBook else { continue }
            if let index = resolvedIndices[offset] {
                let entry = files[index]
                let entryObjectID = trimmedString(entry["objectID"])
                let effectiveID = entryObjectID.isEmpty ? item.objectID : entryObjectID
                if !entryObjectID.isEmpty, entryObjectID != item.objectID {
                    objectIDUpdates[item.id] = entryObjectID
                }
                if isRemoved(entry) {
                    removeIDs.append(item.id)
                    continue
                }
                if TombstoneRule.isTombstoned(
                    tombstonedIDs,
                    objectID: effectiveID,
                    entryUpdatedAt: intField(entry["updatedAt"])
                ) {
                    removeIDs.append(item.id)
                    continue
                }
                continue
            }

            if !item.objectID.isEmpty {
                // Entry was purged from `files`: top-level tombstones still apply,
                // without requiring a non-empty `files` array or anchor.
                if tombstonedIDs[item.objectID] != nil,
                   TombstoneRule.isTombstoned(
                       tombstonedIDs,
                       objectID: item.objectID,
                       entryUpdatedAt: 0
                   ) {
                    removeIDs.append(item.id)
                    continue
                }
                if canSweepVanished, item.isCloudCacheMirror {
                    removeIDs.append(item.id)
                }
                continue
            }

            // Legacy shelf record without a persisted objectID.
            if let purgedIndex = item.purgedMatchIndex,
               purgedEntries.indices.contains(purgedIndex) {
                let purged = purgedEntries[purgedIndex]
                let purgedID = trimmedString(purged["objectID"])
                if !purgedID.isEmpty, let recordedDeletedAt = tombstonedIDs[purgedID] {
                    let deletionTime: Int64 = recordedDeletedAt > 0
                        ? Int64(recordedDeletedAt)
                        : latestSnapshotDateMs
                    if deletionTime <= 0 || item.addedAtMs <= deletionTime {
                        removeIDs.append(item.id)
                        continue
                    }
                }
            }
            if canSweepVanished, item.isCloudCacheMirror {
                removeIDs.append(item.id)
            }
        }

        return ZenShelfRemovalPlan(
            removeBookIDs: removeIDs,
            zenObjectIDUpdates: objectIDUpdates,
            anchored: anchored,
            anchorCount: anchorCount,
            cloudMirrorCount: cloudMirrorCount,
            canSweepVanished: canSweepVanished
        )
    }

    // MARK: - Three-way merge for ETag 412 rebase

    static func rebaseTombstones(_ lists: [[[String: Any]]]) -> [[String: Any]] {
        TombstoneRule.mergeTombstones(lists)
    }

    static func rebaseFiles(
        base: [[String: Any]],
        desired: [[String: Any]],
        latest: [[String: Any]],
        tombstonesMerged: [[String: Any]]
    ) -> [[String: Any]] {
        let tombstonedIDs = TombstoneRule.collectTombstones(tombstonesMerged)
        var baseMap: [String: [String: Any]] = [:]
        var desiredMap: [String: [String: Any]] = [:]
        var latestMap: [String: [String: Any]] = [:]
        var orderedKeys: [String] = []
        var seenKeys = Set<String>()

        func index(_ list: [[String: Any]], into map: inout [String: [String: Any]]) {
            for entry in list {
                guard let key = entryKey(entry) else { continue }
                map[key] = entry
                if seenKeys.insert(key).inserted {
                    orderedKeys.append(key)
                }
            }
        }
        index(latest, into: &latestMap)
        index(desired, into: &desiredMap)
        index(base, into: &baseMap)

        var merged: [[String: Any]] = []
        var mergedKeys = Set<String>()
        for key in orderedKeys {
            let b = baseMap[key]
            let w = desiredMap[key]
            let c = latestMap[key]
            let tombID: String = {
                if let w, !trimmedString(w["objectID"]).isEmpty {
                    return trimmedString(w["objectID"])
                }
                if let c, !trimmedString(c["objectID"]).isEmpty {
                    return trimmedString(c["objectID"])
                }
                if key.hasPrefix("id:") { return String(key.dropFirst(3)) }
                return ""
            }()

            let candidate: [String: Any]?
            if let w {
                let wRemoved = isRemoved(w)
                let wUpdated = updatedAtOf(w)
                let wTombstoned = TombstoneRule.isTombstoned(
                    tombstonedIDs,
                    objectID: tombID,
                    entryUpdatedAt: wUpdated
                )
                if let c {
                    let cRemoved = isRemoved(c)
                    let cUpdated = updatedAtOf(c)
                    let cTombstoned = cRemoved || TombstoneRule.isTombstoned(
                        tombstonedIDs,
                        objectID: tombID,
                        entryUpdatedAt: cUpdated
                    )
                    if cTombstoned {
                        // A deletion tombstone is not a progress edit. Only a
                        // genuine explicit local re-add (absent from base) that is
                        // strictly newer than the deletion may survive.
                        let explicitReAdd = b == nil
                            && !wRemoved
                            && !wTombstoned
                            && wUpdated > cUpdated
                        candidate = explicitReAdd
                            ? merging(base: c, override: w)
                            : c
                    } else if wTombstoned {
                        // Local entry predates a tombstone while remote survived it.
                        candidate = c
                    } else if let b, NSDictionary(dictionary: b).isEqual(to: w) {
                        // Local did not change this entry -> keep remote's latest.
                        candidate = c
                    } else {
                        // Local changed it (progress edit or local removal wins over
                        // a concurrent progress edit, never over a tombstone above).
                        candidate = merging(base: c, override: w)
                    }
                } else {
                    // Absent from latest: local additions survive, but never
                    // resurrect an objectID killed by a tombstone.
                    candidate = wTombstoned ? nil : w
                }
            } else {
                // Not in desired: never drop remote entries implicitly.
                candidate = c
            }

            if let candidate {
                merged.append(candidate)
                mergedKeys.insert(key)
            }
        }

        // Preserve legacy entries in `latest` that have no stable key.
        for entry in latest where entryKey(entry) == nil {
            merged.append(entry)
        }
        // Never drop an `isRemove` tombstone from base that fell out of merged.
        for entry in base where isRemoved(entry) {
            guard let key = entryKey(entry), !mergedKeys.contains(key) else { continue }
            mergedKeys.insert(key)
            merged.append(entry)
        }
        return merged
    }

    private static func merging(
        base: [String: Any],
        override: [String: Any]
    ) -> [String: Any] {
        base.merging(override) { _, new in new }
    }

    private static func entryKey(_ entry: [String: Any]) -> String? {
        let objectID = trimmedString(entry["objectID"])
        if !objectID.isEmpty { return "id:\(objectID)" }
        if let path = rawWebdavPath(entry), !path.isEmpty {
            return "path:\(path)"
        }
        let display = trimmedString(entry["displayName"])
        if !display.isEmpty {
            let type = (entry["fileType"] as? String ?? "").lowercased()
            return "name:\(type)|\(display)"
        }
        return nil
    }

    struct MirrorRepairPlanItem {
        let entryIndex: Int
        let objectID: String
        let fileType: String
        let destinationPath: String
    }

    /// The cloud entries to download again because a cloud-shelf record points
    /// at a file this Mac does not have.
    ///
    /// A record whose local file is missing still matches its cloud entry, so
    /// the ordinary "not on the shelf yet" pass skips it. It has to be
    /// downloaded back to the path the record already points at, otherwise the
    /// shelf keeps a book that can never be opened. Tombstones, `isRemove`
    /// entries and unsupported formats are never downloaded.
    static func mirrorRepairPlan(
        books: [(path: String, isCloudShelf: Bool, localBytes: Int64, matchedEntryIndex: Int?)],
        files: [[String: Any]],
        tombstonedIDs: [String: Int],
        supportedFormats: Set<String>
    ) -> [MirrorRepairPlanItem] {
        var destinationByIndex: [Int: String] = [:]
        for book in books {
            guard book.isCloudShelf, book.localBytes <= 0,
                  let index = book.matchedEntryIndex, files.indices.contains(index) else { continue }
            if destinationByIndex[index] == nil {
                destinationByIndex[index] = book.path
            }
        }
        var result: [MirrorRepairPlanItem] = []
        var seenObjects: Set<String> = []
        for index in destinationByIndex.keys.sorted() {
            let entry = files[index]
            let objectID = trimmedString(entry["objectID"])
            let fileType = (entry["fileType"] as? String ?? "").lowercased()
            guard !objectID.isEmpty, !seenObjects.contains(objectID),
                  !shouldSkipDownload(
                      objectID: objectID,
                      updatedAt: updatedAtOf(entry),
                      isRemove: isRemoved(entry) ? 1 : 0,
                      tombstonedIDs: tombstonedIDs
                  ),
                  supportedFormats.contains(fileType),
                  let destination = destinationByIndex[index] else { continue }
            seenObjects.insert(objectID)
            result.append(MirrorRepairPlanItem(
                entryIndex: index,
                objectID: objectID,
                fileType: fileType,
                destinationPath: destination
            ))
        }
        return result
    }

    private static func rawWebdavPath(_ entry: [String: Any]) -> String? {
        let payload: [String: Any]?
        if let raw = entry["extraJSON"] as? String {
            payload = (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any]
        } else {
            payload = entry["extraJSON"] as? [String: Any]
        }
        return (payload?["webdav"] as? [String: Any])?["path"] as? String
    }

    private static func trimmedString(_ value: Any?) -> String {
        (value as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func isRemoved(_ entry: [String: Any]) -> Bool {
        intField(entry["isRemove"]) != 0
    }

    private static func updatedAtOf(_ entry: [String: Any]) -> Int {
        intField(entry["updatedAt"])
    }

    private static func intField(_ value: Any?) -> Int {
        if let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() {
            return number.intValue
        }
        if let text = value as? String {
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty { return 0 }
            return Int(Double(trimmed) ?? 0)
        }
        return 0
    }
}

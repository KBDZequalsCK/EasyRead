import Foundation

/// The rule for which cloud files may be deleted when a book is removed.
///
/// The blob is content-addressed, so two entries can point at the same file.
/// The file may only go once no live entry needs it any more.
///
/// The rule is defined by packages/spec/fixtures/deletion-semantics.json;
/// every platform implements the same one and is checked against the same
/// vectors.
enum DeletionRule {
    /// The paths that may be deleted, and the ones that have to stay.
    static func resolveDeletions(
        in files: [[String: Any]],
        deleteObjectID: String
    ) -> (deletedPaths: [String], keptPaths: [String]) {
        var deletedPaths: [String] = []
        var keptPaths: [String] = []
        guard !deleteObjectID.isEmpty else { return (deletedPaths, keptPaths) }
        var seen: Set<String> = []
        for entry in files {
            guard objectID(of: entry) == deleteObjectID else { continue }
            guard let path = deletionPath(of: entry), !path.isEmpty,
                  !seen.contains(path) else { continue }
            seen.insert(path)
            let stillReferenced = files.contains { other in
                guard objectID(of: other) != deleteObjectID else { return false }
                guard !isRemoved(other) else { return false }
                return deletionPath(of: other) == path
            }
            if stillReferenced {
                keptPaths.append(path)
            } else {
                deletedPaths.append(path)
            }
        }
        return (deletedPaths, keptPaths)
    }

    /// The path of the file a snapshot entry points at, but only when it is
    /// one this client may touch: below objects/, and without a ".." segment.
    ///
    /// Unlike the general path reader, this returns nil when the entry
    /// records no path. A deletion must never guess where a file is.
    static func deletionPath(of entry: [String: Any]) -> String? {
        let payload: [String: Any]?
        if let raw = entry["extraJSON"] as? String {
            payload = (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any]
        } else {
            payload = entry["extraJSON"] as? [String: Any]
        }
        guard let webdav = payload?["webdav"] as? [String: Any],
              let raw = webdav["path"] as? String else { return nil }
        let path = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard path.hasPrefix("objects/"), !path.contains("..") else { return nil }
        return path
    }

    private static func objectID(of entry: [String: Any]) -> String {
        ((entry["objectID"] as? String) ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func isRemoved(_ entry: [String: Any]) -> Bool {
        if let number = entry["isRemove"] as? NSNumber { return number.intValue != 0 }
        if let text = entry["isRemove"] as? String { return Int(text) ?? 0 != 0 }
        return false
    }
}

/// Rules for the `tombstones` array of a snapshot (PROTOCOL.md §2.3 and §4.3).
/// Pinned by fixtures/tombstone-semantics.json on every platform.
enum TombstoneRule {
    static func collectTombstones(_ tombstones: [[String: Any]]) -> [String: Int] {
        var result: [String: Int] = [:]
        for entry in tombstones {
            guard entityName(entry) == "file" else { continue }
            let objectID = stringField(entry, "objectID", "").trimmingCharacters(in: .whitespacesAndNewlines)
            if objectID.isEmpty { continue }
            let deletedAt = intField(entry, "deletedAt", 0)
            if preferDeletedAt(result[objectID], deletedAt) {
                result[objectID] = deletedAt
            }
        }
        return result
    }

    static func isTombstoned(
        _ ids: [String: Int],
        objectID: String,
        entryUpdatedAt: Int
    ) -> Bool {
        let key = objectID.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !key.isEmpty, let deletedAt = ids[key] else { return false }
        return deletedAt <= 0 || entryUpdatedAt <= deletedAt
    }

    static func mergeTombstones(_ lists: [[[String: Any]]]) -> [[String: Any]] {
        var order: [String] = []
        var chosen: [String: Int] = [:]
        var passthrough: [[String: Any]] = []
        for list in lists {
            for entry in list {
                let dict = entry
                if entityName(dict) != "file" {
                    passthrough.append(dict)
                    continue
                }
                let objectID = stringField(dict, "objectID", "").trimmingCharacters(in: .whitespacesAndNewlines)
                if objectID.isEmpty { continue }
                let deletedAt = intField(dict, "deletedAt", 0)
                if chosen[objectID] == nil {
                    chosen[objectID] = deletedAt
                    order.append(objectID)
                } else if preferDeletedAt(chosen[objectID], deletedAt) {
                    chosen[objectID] = deletedAt
                }
            }
        }
        var merged: [[String: Any]] = order.map { objectID in
            [
                "entity": "file",
                "objectID": objectID,
                "deletedAt": chosen[objectID] ?? 0,
            ]
        }
        merged.append(contentsOf: passthrough)
        return merged
    }

    static func appendTombstone(
        to list: [[String: Any]],
        objectID: String,
        deletedAt: Int
    ) -> [[String: Any]] {
        var result = list
        let id = objectID.trimmingCharacters(in: .whitespacesAndNewlines)
        if id.isEmpty { return result }
        for entry in result {
            if entityName(entry) == "file",
               stringField(entry, "objectID", "").trimmingCharacters(in: .whitespacesAndNewlines) == id {
                return result
            }
        }
        result.append([
            "entity": "file",
            "objectID": id,
            "deletedAt": deletedAt,
        ])
        return result
    }

    private static func preferDeletedAt(_ previous: Int?, _ candidate: Int) -> Bool {
        guard let previous else { return true }
        return candidate > 0 && (previous <= 0 || candidate < previous)
    }

    private static func entityName(_ entry: [String: Any]) -> String {
        return stringField(entry, "entity", "file")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
    }

    private static func stringField(_ entry: [String: Any], _ key: String, _ fallback: String) -> String {
        return entry[key] as? String ?? fallback
    }

    private static func numField(_ entry: [String: Any], _ key: String, _ fallback: Double) -> Double {
        guard let raw = entry[key] else { return fallback }
        if let number = raw as? NSNumber {
            if CFGetTypeID(number) == CFBooleanGetTypeID() { return fallback }
            return number.doubleValue
        }
        if let text = raw as? String {
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty { return 0 }
            if let value = Double(trimmed), !value.isNaN { return value }
        }
        return fallback
    }

    private static func intField(_ entry: [String: Any], _ key: String, _ fallback: Int) -> Int {
        let value = numField(entry, key, Double(fallback))
        if !value.isFinite { return fallback }
        return Int(value.rounded(.towardZero))
    }
}

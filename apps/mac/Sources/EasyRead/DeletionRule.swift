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

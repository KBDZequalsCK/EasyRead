// Test-only reference for vector executors.
// Production deletion, orphan cleanup and tombstone rules run in core
// (`DeletionRule` / `TombstoneRule` / `ZenSyncEngine`) via JavaScriptCore.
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

    /// The object files that belong only to entries already marked deleted.
    ///
    /// Deleting a book writes its tombstone snapshot first and the blob DELETE
    /// after. When that second step fails or is ignored, the file stays on the
    /// server, and once the entry is purged no reference to it remains.
    ///
    /// Returns only paths named by at least one `isRemove != 0` entry and by no
    /// live entry, and only paths that pass the deletable-path whitelist. A
    /// live entry protects a file either by recording its path or by recording
    /// the content hash the file name is built from; the comparison ignores
    /// letter case.
    static func orphanBlobPaths(in files: [[String: Any]]) -> [String] {
        let live = collectLiveReferences(files: files, manifestRemotePaths: nil)
        var result: [String] = []
        var seen: Set<String> = []
        for entry in files where isRemoved(entry) {
            guard let path = deletionPath(of: entry), !path.isEmpty else { continue }
            let key = path.lowercased()
            if isLivePath(live, path: path) || seen.contains(key) { continue }
            seen.insert(key)
            result.append(path)
        }
        return result
    }

    /// Old files in `objects/books/` that no live entry references, gated by
    /// an age check against the server's modification time so books another
    /// device is still uploading are never touched. Only whitelisted leaf
    /// file paths are returned.
    ///
    /// A file counts as referenced when any live entry names it, when a live
    /// entry records the content hash the file name is built from, or when the
    /// root manifest's book index still lists it under `books[].remotePath`.
    /// The comparison ignores letter case.
    ///
    /// When a live entry records neither a path nor a hash there is no way to
    /// tell which file it owns, so nothing is deleted at all: a directory scan
    /// may only remove files whose owner is known to be gone.
    static func staleUnreferencedObjectPaths(
        entries: [[String: Any]],
        files: [[String: Any]],
        nowMs: Double,
        minAgeMs: Double,
        manifestRemotePaths: [String]? = nil
    ) -> [String] {
        guard nowMs.isFinite, minAgeMs.isFinite, minAgeMs >= 0 else { return [] }
        let live = collectLiveReferences(files: files, manifestRemotePaths: manifestRemotePaths)
        if live.unattributable { return [] }
        var result: [String] = []
        var seen: Set<String> = []
        for item in entries {
            if let folderNum = item["isFolder"] as? NSNumber, folderNum.boolValue { continue }
            let name = (item["name"] as? String ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            guard !name.isEmpty, !name.contains("/"), !name.contains("\\") else { continue }
            let path = "objects/books/" + name
            guard isDeletableObjectPath(path) else { continue }
            let key = path.lowercased()
            if isLivePath(live, path: path) || seen.contains(key) { continue }
            let modifiedAt = numberValue(item["modifiedAtMs"])
            guard modifiedAt.isFinite, modifiedAt > 0, nowMs - modifiedAt >= minAgeMs else { continue }
            seen.insert(key)
            result.append(path)
        }
        return result
    }

    // MARK: - Live references

    /// The files that the live entries still point at.
    private struct LiveBlobReferences {
        /// The paths a live entry names, lower cased.
        var paths: Set<String> = []
        /// The content hash a live entry records, lower cased, with the format
        /// the entry claims for it.
        var shas: [String: String] = [:]
        /// True when a live entry names neither a path nor a hash.
        var unattributable = false
    }

    /// Collects the files the live entries still point at.
    ///
    /// Three sources contribute, and a file is protected when any of them
    /// names it: the path an entry records, the blob path implied by the
    /// entry's content hash and file type, and the `remotePath` of the root
    /// manifest's book index.
    private static func collectLiveReferences(
        files: [[String: Any]],
        manifestRemotePaths: [String]?
    ) -> LiveBlobReferences {
        var live = LiveBlobReferences()
        for entry in files where !isRemoved(entry) {
            let path = deletionPath(of: entry) ?? ""
            let sha = deletionSha(of: entry)
            if path.isEmpty && sha.isEmpty {
                // The entry cannot be tied to any file, so a directory scan
                // must not delete anything it might own.
                live.unattributable = true
                continue
            }
            if !path.isEmpty {
                live.paths.insert(path.lowercased())
            }
            if !sha.isEmpty {
                let fileType = fileType(of: entry)
                if let known = live.shas[sha] {
                    if known != fileType {
                        // Two live entries share the hash but disagree about
                        // the format, so the extension of the file they own is
                        // unknown.
                        live.shas[sha] = ""
                    }
                } else {
                    live.shas[sha] = fileType
                }
                let derived = deletionShaPath(of: entry)
                if !derived.isEmpty {
                    live.paths.insert(derived.lowercased())
                }
            }
        }
        if let manifestRemotePaths {
            for remote in manifestRemotePaths {
                let path = remote.trimmingCharacters(in: .whitespacesAndNewlines)
                if !path.isEmpty {
                    live.paths.insert(path.lowercased())
                }
            }
        }
        return live
    }

    /// Whether a live reference still points at the blob a path names.
    private static func isLivePath(_ live: LiveBlobReferences, path: String) -> Bool {
        if live.paths.contains(path.lowercased()) { return true }
        guard let fileType = live.shas[blobStem(path).lowercased()] else { return false }
        if fileType.isEmpty { return true }
        return fileType == blobExtension(path)
    }

    /// The content hash an entry records, lower cased, or "" when it records
    /// none.
    ///
    /// A hash is only usable as a blob name when it is a single path segment
    /// without a dot, so a malformed hash never turns into a path.
    static func deletionSha(of entry: [String: Any]) -> String {
        guard let webdav = extraJSON(of: entry)?["webdav"] as? [String: Any],
              let raw = webdav["sha256"] as? String else { return "" }
        let sha = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !sha.isEmpty else { return "" }
        if sha.contains("/") || sha.contains("\\") || sha.contains(".") { return "" }
        for scalar in sha.unicodeScalars where scalar.value < 0x20 || scalar.value == 0x7f {
            return ""
        }
        return sha
    }

    /// The blob path an entry's content hash implies:
    /// `objects/books/<sha256>.<ext>`.
    ///
    /// A snapshot entry may record the hash without recording the path (the
    /// phone app writes the hash only), and the file name on the server is
    /// derived from exactly that pair.
    static func deletionShaPath(of entry: [String: Any]) -> String {
        let sha = deletionSha(of: entry)
        guard !sha.isEmpty else { return "" }
        let fileType = fileType(of: entry)
        guard !fileType.isEmpty else { return "" }
        let path = "objects/books/" + sha + "." + fileType
        return isDeletableObjectPath(path) ? path : ""
    }

    /// The lower cased file type of an entry, without a leading dot.
    static func fileType(of entry: [String: Any]) -> String {
        guard let raw = entry["fileType"] as? String else { return "" }
        var value = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if value.hasPrefix(".") { value.removeFirst() }
        return value
    }

    /// The name of a blob path without its extension:
    /// `objects/books/abc.epub` -> `abc`.
    private static func blobStem(_ path: String) -> String {
        let name = (path as NSString).lastPathComponent
        let dot = (name as NSString).deletingPathExtension
        return dot == name ? name : dot
    }

    /// The extension of a blob path, lower cased:
    /// `objects/books/abc.epub` -> `epub`.
    private static func blobExtension(_ path: String) -> String {
        let name = (path as NSString).pathExtension
        return name.isEmpty ? "" : name.lowercased()
    }

    /// The `extraJSON` object of an entry, or nil when it records none.
    private static func extraJSON(of entry: [String: Any]) -> [String: Any]? {
        if let raw = entry["extraJSON"] as? String {
            return (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any]
        }
        return entry["extraJSON"] as? [String: Any]
    }

    private static func numberValue(_ value: Any?) -> Double {
        if let number = value as? NSNumber {
            if CFGetTypeID(number) == CFBooleanGetTypeID() { return 0 }
            return number.doubleValue
        }
        if let text = value as? String, let parsed = Double(text) { return parsed }
        return 0
    }

    /// The path of the file a snapshot entry points at, but only when it is
    /// one this client may touch: a named blob file below objects/.
    ///
    /// Unlike the general path reader, this returns nil when the entry
    /// records no path. A deletion must never guess where a file is.
    static func deletionPath(of entry: [String: Any]) -> String? {
        guard let webdav = extraJSON(of: entry)?["webdav"] as? [String: Any],
              let raw = webdav["path"] as? String else { return nil }
        let path = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard isDeletableObjectPath(path) else { return nil }
        return path
    }

    /// Whether a path names exactly one blob file that this client may delete.
    ///
    /// A snapshot comes from another device, so its paths are untrusted input.
    /// The layout is `objects/<collection>/<file>`, and a DELETE on a
    /// collection removes everything below it, so the whitelist only accepts a
    /// full path down to a named file. Percent signs are rejected outright:
    /// every blob name is a content hash plus a format extension, so an
    /// encoded character can only be an attempt to smuggle a traversal past
    /// the segment checks.
    static func isDeletableObjectPath(_ path: String) -> Bool {
        guard !path.isEmpty, path == path.trimmingCharacters(in: .whitespacesAndNewlines) else {
            return false
        }
        for scalar in path.unicodeScalars {
            if scalar.value < 0x20 || scalar.value == 0x7f { return false }
        }
        if path.contains("\\") || path.contains("?") || path.contains("#") || path.contains("%") {
            return false
        }
        if path.hasSuffix("/") { return false }
        let segments = path.components(separatedBy: "/")
        guard segments.count == 3, segments[0] == "objects" else { return false }
        guard isPlainName(segments[1], allowed: collectionNameCharacters) else { return false }
        // Chinese and other non-ASCII names are allowed; a dot segment is not,
        // because the name cannot start with a dot.
        let name = segments[2]
        guard !name.isEmpty, !name.hasPrefix(".") else { return false }
        guard let dot = name.lastIndex(of: "."), dot != name.startIndex else { return false }
        return name.distance(from: name.index(after: dot), to: name.endIndex) > 0
    }

    /// A collection name: plain letters, digits, dash and underscore.
    private static let collectionNameCharacters: Set<Character> = Set(
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-"
    )

    private static func isPlainName(_ value: String, allowed: Set<Character>) -> Bool {
        guard !value.isEmpty else { return false }
        return value.allSatisfy { allowed.contains($0) }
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
        var passthroughSeen: Set<String> = []
        for list in lists {
            for entry in list {
                let dict = entry
                if entityName(dict) != "file" {
                    // Non-file records are preserved verbatim, but deduplicated
                    // by content so that merging the same list again on every
                    // publish attempt does not multiply them.
                    if let key = canonicalKey(dict) {
                        if !passthroughSeen.contains(key) {
                            passthroughSeen.insert(key)
                            passthrough.append(dict)
                        }
                    } else {
                        passthrough.append(dict)
                    }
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

    /// A stable key for a record, with object keys sorted, so that two records
    /// that carry the same content produce the same key.
    private static func canonicalKey(_ entry: [String: Any]) -> String? {
        guard let data = try? JSONSerialization.data(
            withJSONObject: entry,
            options: [.sortedKeys]
        ) else { return nil }
        return String(data: data, encoding: .utf8)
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

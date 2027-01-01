// Test-only reference for vector executors.
// Production snapshot naming, manifest building and history GC run in core
// (`SyncRules` / `ZenSyncEngine`) via JavaScriptCore.
import Foundation

/// Pure rules for snapshot folder names, UTC timestamps, manifest shape and
/// historical snapshot garbage collection. Foundation-only so tests compile it
/// directly with `swiftc`.
enum ZenSnapshotRules {
    static let validNamePattern = #"^\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?$"#
    private static let fullNameRegex = try? NSRegularExpression(pattern: validNamePattern)

    private static func matchesFullName(_ name: String) -> Bool {
        guard let regex = fullNameRegex else { return false }
        let range = NSRange(location: 0, length: (name as NSString).length)
        guard let match = regex.firstMatch(in: name, options: [], range: range) else { return false }
        return match.range == range
    }

    static func isValidSnapshotName(_ name: String) -> Bool {
        return date(fromSnapshotName: name) != nil
    }

    /// UTC `yyyyMMdd-HHmmss-SSS-<6 lowercase hex>` so two devices never collide on
    /// the same millisecond and name order matches UTC chronology.
    static func snapshotName(from date: Date, hexSuffix: String? = nil) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyyMMdd-HHmmss-SSS"
        formatter.isLenient = false
        let base = formatter.string(from: date)
        let suffix: String
        if let hexSuffix {
            let cleaned = String(hexSuffix.lowercased().filter { $0.isHexDigit }.prefix(6))
            suffix = cleaned.count == 6 ? cleaned : String((cleaned + "000000").prefix(6))
        } else {
            let uuidHex = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
            suffix = String(uuidHex.prefix(6))
        }
        return "\(base)-\(suffix)"
    }

    /// Parses the leading `yyyyMMdd-HHmmss-SSS` as UTC, ignoring an optional `-hex`
    /// suffix (both legacy `yyyyMMdd-HHmmss-SSS` and Windows `...-mmm-hex` work).
    static func date(fromSnapshotName name: String) -> Date? {
        guard matchesFullName(name) else { return nil }
        let prefix = String(name.prefix(19))
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyyMMdd-HHmmss-SSS"
        formatter.isLenient = false
        guard let date = formatter.date(from: prefix) else { return nil }
        // DateFormatter can roll invalid days unless round-trip matches the prefix.
        guard formatter.string(from: date) == prefix, date.timeIntervalSince1970 * 1000 > 0 else { return nil }
        return date
    }

    static func snapshotCreatedAtMs(in object: [String: Any], fallbackName: String) -> Double {
        if let number = object["createdAt"] as? NSNumber,
           CFGetTypeID(number) != CFBooleanGetTypeID(),
           number.doubleValue > 0 {
            return number.doubleValue
        }
        if let text = object["createdAt"] as? String, let value = Double(text), value > 0 {
            return value
        }
        if let date = date(fromSnapshotName: fallbackName) {
            return (date.timeIntervalSince1970 * 1000).rounded()
        }
        return 0
    }

    /// Validates a `dataPath` from root `manifest.json` and extracts its snapshot
    /// directory name when it points at `snapshots/<valid-name>/readerzen.json`.
    static func snapshotName(fromDataPath dataPath: String) -> String? {
        let trimmed = dataPath.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.hasPrefix("snapshots/"), trimmed.hasSuffix("/readerzen.json"),
              !trimmed.contains(".."), !trimmed.contains("\\") else {
            return nil
        }
        let middle = String(trimmed.dropFirst("snapshots/".count).dropLast("/readerzen.json".count))
        guard isValidSnapshotName(middle) else { return nil }
        return middle
    }

    /// Historical snapshot directories safe to delete:
    /// - valid snapshot folder names only (never `objects/`, never `..` or paths);
    /// - not in `protected` (accepts both `<name>` and `snapshots/<name>` forms);
    /// - timestamp parses and is at least `maxAge` old relative to `now`.
    static func snapshotFoldersToPrune(
        listed: [String],
        protected: Set<String>,
        now: Date,
        maxAge: TimeInterval
    ) -> [String] {
        var protectedNames = Set<String>()
        for item in protected {
            let trimmed = item.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.hasPrefix("snapshots/") {
                protectedNames.insert(String(trimmed.dropFirst("snapshots/".count)))
            } else {
                protectedNames.insert(trimmed)
            }
        }
        var result: [String] = []
        var seen = Set<String>()
        for name in listed {
            guard isValidSnapshotName(name),
                  !protectedNames.contains(name),
                  seen.insert(name).inserted,
                  let date = date(fromSnapshotName: name),
                  now.timeIntervalSince(date) >= maxAge else {
                continue
            }
            result.append(name)
        }
        return result.sorted()
    }

    static func manifestDateText(from date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyy.MM.dd HH:mm:ss"
        return formatter.string(from: date)
    }

    /// Builds a `manifest.json` dictionary (PROTOCOL.md §3.2) with at most 20
    /// deduplicated history entries, preserving `previousManifest` metadata.
    static func makeManifest(
        files: [[String: Any]],
        previousManifest: [String: Any]?,
        snapshotName: String,
        createdAtMs: Int64,
        createdAtText: String,
        sha256: String,
        dataSize: Int,
        previousSnapshotName: String? = nil
    ) -> [String: Any] {
        let snapshotRoot = "snapshots/\(snapshotName)"
        var previousBooks: [String: [String: Any]] = [:]
        for case let entry as [String: Any] in (previousManifest?["books"] as? [Any]) ?? [] {
            if let objectID = entry["objectID"] as? String {
                previousBooks[objectID] = entry
            }
        }

        var books: [[String: Any]] = []
        for entry in files {
            guard let info = webdavInfo(from: entry),
                  let objectID = (entry["objectID"] as? String)?
                      .trimmingCharacters(in: .whitespacesAndNewlines),
                  !objectID.isEmpty,
                  let size = rawByteSize(entry["fileSize"]) else { continue }
            let remoteName = (info.path as NSString).lastPathComponent
            guard !remoteName.isEmpty else { continue }
            let sha256Hex = (info.sha256?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap {
                $0.isEmpty ? nil : $0.lowercased()
            } ?? (remoteName as NSString).deletingPathExtension.lowercased()
            let previous = previousBooks[objectID]
            let originalName = ((previous?["originalName"] as? String) ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            let contentUpdatedAt = intValue(previous?["contentUpdatedAt"])
                ?? intValue(entry["contentUpdatedAt"])
                ?? intValue(entry["createDate"])
                ?? intValue(entry["updatedAt"])
                ?? Int(createdAtMs)
            books.append([
                "available": true,
                "contentUpdatedAt": contentUpdatedAt,
                "objectID": objectID,
                "originalName": originalName.isEmpty
                    ? manifestOriginalName(for: entry, remoteName: remoteName)
                    : originalName,
                "remoteName": remoteName,
                "remotePath": info.path,
                "sha256": sha256Hex,
                "size": Int(size)
            ])
        }

        var history = (previousManifest?["snapshots"] as? [[String: Any]] ?? []).filter {
            (($0["snapshotRoot"] as? String) ?? "") != snapshotRoot
        }
        if let previousSnapshotName,
           !previousSnapshotName.isEmpty,
           previousSnapshotName != snapshotName,
           !history.contains(where: {
               (($0["snapshotRoot"] as? String) ?? "") == "snapshots/\(previousSnapshotName)"
           }) {
            let previousDate = date(fromSnapshotName: previousSnapshotName)
            let previousMs: Int64 = previousDate.map {
                Int64(($0.timeIntervalSince1970 * 1000).rounded())
            } ?? (createdAtMs - 1)
            let dateObj = previousDate ?? Date(timeIntervalSince1970: Double(previousMs) / 1000)
            history.append([
                "createdAt": previousMs,
                "createdAtText": manifestDateText(from: dateObj),
                "manifestPath": "snapshots/\(previousSnapshotName)/manifest.json",
                "snapshotRoot": "snapshots/\(previousSnapshotName)"
            ])
        }
        history.append([
            "createdAt": createdAtMs,
            "createdAtText": createdAtText,
            "manifestPath": "\(snapshotRoot)/manifest.json",
            "snapshotRoot": snapshotRoot
        ])
        history.sort {
            (intValue($0["createdAt"]) ?? 0) < (intValue($1["createdAt"]) ?? 0)
        }
        var dedupedHistory: [[String: Any]] = []
        for entry in history {
            let root = (entry["snapshotRoot"] as? String) ?? ""
            dedupedHistory.removeAll { (($0["snapshotRoot"] as? String) ?? "") == root }
            dedupedHistory.append(entry)
        }
        history = Array(dedupedHistory.suffix(20))

        var manifest = previousManifest ?? [:]
        manifest["app"] = (manifest["app"] as? String) ?? "readerZen"
        manifest["books"] = books
        if manifest["covers"] == nil { manifest["covers"] = [Any]() }
        manifest["createdAt"] = createdAtMs
        manifest["createdAtText"] = createdAtText
        manifest["dataPath"] = "\(snapshotRoot)/readerzen.json"
        manifest["dataSha256"] = sha256
        manifest["dataSize"] = dataSize
        manifest["formatVersion"] = 3
        manifest["snapshotRoot"] = snapshotRoot
        manifest["snapshots"] = history
        return manifest
    }

    static func webdavInfo(from entry: [String: Any]) -> (path: String, sha256: String?)? {
        let payload: [String: Any]?
        if let raw = entry["extraJSON"] as? String {
            payload = (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any]
        } else {
            payload = entry["extraJSON"] as? [String: Any]
        }
        guard let webdav = payload?["webdav"] as? [String: Any],
              let path = webdav["path"] as? String else { return nil }
        let trimmed = path.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.hasPrefix("objects/"), !trimmed.contains("..") else { return nil }
        return (trimmed, (webdav["sha256"] as? String))
    }

    private static func manifestOriginalName(for entry: [String: Any], remoteName: String) -> String {
        if let name = entry["originalName"] as? String,
           !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return name
        }
        let display = ((entry["displayName"] as? String) ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let type = ((entry["fileType"] as? String) ?? "").lowercased()
        guard !display.isEmpty else { return remoteName }
        if !type.isEmpty, !display.lowercased().hasSuffix(".\(type)") {
            return "\(display).\(type)"
        }
        return display
    }

    private static func intValue(_ value: Any?) -> Int? {
        if let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() {
            return number.intValue
        }
        if let string = value as? String {
            return Int(string.trimmingCharacters(in: .whitespacesAndNewlines))
        }
        return nil
    }

    private static func rawByteSize(_ value: Any?) -> Int64? {
        if let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() {
            return number.int64Value
        }
        guard let string = value as? String else { return nil }
        return Int64(string.trimmingCharacters(in: .whitespacesAndNewlines))
    }
}

//
//  ZenTextModelStore.swift
//  EasyRead macOS client — TEST SUPPORT ONLY (not compiled into the app)
//
//  Production sync and shelf position conversions now use core `TextModel`
//  objects built and cached in JavaScriptCore (`bridge.js` / `SharedCoreSyncBridge`)
//  rather than persisting whole-book chapter strings from Swift. This type is
//  kept under `tests/support/` solely for `text-model-cache-test.swift`'s cache
//  eviction regression test.
//

import CryptoKit
import Foundation

struct ZenTextChapter {
    let text: NSString
    let start: Int
    let length: Int
}

struct ZenReaderTextModel {
    let chapters: [ZenTextChapter]
    let totalLength: Int
}

/// Building a text book's chapter table is expensive: EPUBs are unzipped and
/// parsed, and MOBI/AZW/AZW3 files are decoded by the built-in parser, which
/// can take a second for a long book. Sync needs the table on every launch to
/// translate the phone's chapter-weighted percentage, so the finished table is
/// kept on disk and reused until the source file changes. Without this cache
/// every sync paid the extraction cost again before touching the network,
/// which made uploads and downloads look slower than they were.
enum ZenTextModelStore {
    private static let version = "2"
    /// How many cached chapter tables are kept.
    private static let limit = 24
    /// How much disk the cached chapter tables may use in total. Every table
    /// holds a whole book, so the entry count alone is not a bound.
    static let byteLimit = 128 * 1024 * 1024
    private static let lock = NSLock()

    private static var rootURL: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("IntelReader/TextModelCache", isDirectory: true)
    }

    /// Stable identity for the source file. The key changes when the book is
    /// replaced or edited, so a stale chapter table is never served.
    private static func identity(for url: URL) -> (key: String, size: Int64, modified: Int64)? {
        let source = url.standardizedFileURL
        let values = try? source.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
        guard let size = values?.fileSize else { return nil }
        let modified = Int64(values?.contentModificationDate?.timeIntervalSince1970 ?? 0)
        let identity = "\(version)|\(source.path)|\(size)|\(modified)"
        let digest = SHA256.hash(data: Data(identity.utf8))
            .map { String(format: "%02x", $0) }
            .joined()
        return (String(digest.prefix(40)), Int64(size), modified)
    }

    static func load(for url: URL) -> ZenReaderTextModel? {
        lock.lock()
        defer { lock.unlock() }
        guard let identity = identity(for: url) else { return nil }
        let directory = rootURL.appendingPathComponent(identity.key, isDirectory: true)
        let metaURL = directory.appendingPathComponent("chapters.json")
        let textURL = directory.appendingPathComponent("text.txt")
        guard let metaData = try? Data(contentsOf: metaURL, options: .mappedIfSafe),
              let meta = (try? JSONSerialization.jsonObject(with: metaData)) as? [String: Any],
              (meta["version"] as? String) == version,
              let totalLength = (meta["totalLength"] as? NSNumber)?.intValue,
              let chapterValues = meta["chapters"] as? [[String: Any]],
              let textData = try? Data(contentsOf: textURL, options: .mappedIfSafe),
              let text = String(data: textData, encoding: .utf8) else {
            return nil
        }
        let nsText = text as NSString
        guard nsText.length == totalLength, !chapterValues.isEmpty else { return nil }
        var chapters: [ZenTextChapter] = []
        chapters.reserveCapacity(chapterValues.count)
        for value in chapterValues {
            guard let start = (value["start"] as? NSNumber)?.intValue,
                  let length = (value["length"] as? NSNumber)?.intValue,
                  start >= 0, length >= 0,
                  start + length <= nsText.length else {
                return nil
            }
            let slice = nsText.substring(with: NSRange(location: start, length: length)) as NSString
            chapters.append(ZenTextChapter(text: slice, start: start, length: length))
        }
        return ZenReaderTextModel(chapters: chapters, totalLength: totalLength)
    }

    static func store(_ model: ZenReaderTextModel, for url: URL) {
        guard model.totalLength > 0, !model.chapters.isEmpty,
              let identity = identity(for: url) else { return }
        lock.lock()
        defer { lock.unlock() }
        let fileManager = FileManager.default
        let directory = rootURL.appendingPathComponent(identity.key, isDirectory: true)
        do {
            try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
            let textURL = directory.appendingPathComponent("text.txt")
            try? fileManager.removeItem(at: textURL)
            guard fileManager.createFile(atPath: textURL.path, contents: nil) else { return }
            let handle = try FileHandle(forWritingTo: textURL)
            do {
                for chapter in model.chapters {
                    let data = (chapter.text as String).data(using: .utf8) ?? Data()
                    try handle.write(contentsOf: data)
                }
                try handle.close()
            } catch {
                try? handle.close()
                try? fileManager.removeItem(at: directory)
                return
            }
            // Write the metadata last: a half-written entry then simply looks
            // like a cache miss instead of serving truncated chapter data.
            let meta: [String: Any] = [
                "version": version,
                "totalLength": model.totalLength,
                "chapters": model.chapters.map { ["start": $0.start, "length": $0.length] }
            ]
            let metaData = try JSONSerialization.data(withJSONObject: meta, options: [])
            try metaData.write(
                to: directory.appendingPathComponent("chapters.json"),
                options: .atomic
            )
            prune(keeping: directory)
        } catch {
            try? fileManager.removeItem(at: directory)
        }
    }

    /// Cached tables hold a whole book's text, so keep the cache bounded by
    /// entry count and by total size, and drop the oldest tables first.
    private static func prune(keeping directory: URL) {
        _ = pruneCache(at: rootURL,
                       keeping: directory,
                       maxEntries: limit,
                       maxBytes: byteLimit)
    }

    /// Removes the oldest cached tables until the cache fits into `maxEntries`
    /// tables and `maxBytes` bytes.
    ///
    /// The table that was just written is kept even when it is the oldest
    /// one, so a store never deletes its own result.
    ///
    /// - Returns: how many entries were removed.
    @discardableResult
    static func pruneCache(at root: URL,
                           keeping directory: URL,
                           maxEntries: Int,
                           maxBytes: Int) -> Int {
        let fileManager = FileManager.default
        guard let entries = try? fileManager.contentsOfDirectory(
            at: root,
            includingPropertiesForKeys: [.contentModificationDateKey],
            options: [.skipsHiddenFiles]
        ) else { return 0 }

        var ordered: [(url: URL, modified: Date, bytes: Int)] = []
        var totalBytes = 0
        for entry in entries {
            let values = try? entry.resourceValues(forKeys: [.contentModificationDateKey])
            let bytes = directorySize(of: entry)
            totalBytes += bytes
            ordered.append((entry, values?.contentModificationDate ?? .distantPast, bytes))
        }
        ordered.sort { $0.modified < $1.modified }

        var removed = 0
        var index = 0
        while index < ordered.count {
            let entry = ordered[index]
            let overCount = ordered.count - removed > maxEntries
            let overBytes = totalBytes > maxBytes
            if !overCount && !overBytes { break }
            if entry.url.standardizedFileURL == directory.standardizedFileURL {
                index += 1
                continue
            }
            try? fileManager.removeItem(at: entry.url)
            totalBytes -= entry.bytes
            removed += 1
            index += 1
        }
        return removed
    }

    /// The size of the files inside a cache entry.
    private static func directorySize(of directory: URL) -> Int {
        let fileManager = FileManager.default
        guard let enumerator = fileManager.enumerator(
            at: directory,
            includingPropertiesForKeys: [.fileSizeKey],
            options: [.skipsHiddenFiles]
        ) else { return 0 }
        var total = 0
        while let item = enumerator.nextObject() as? URL {
            let values = try? item.resourceValues(forKeys: [.fileSizeKey])
            total += values?.fileSize ?? 0
        }
        return total
    }
}

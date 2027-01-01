//
//  text-model-cache-test.swift
//  EasyRead macOS client — the text model cache
//
//  Every cached chapter table holds a whole book, so the cache is bounded by
//  the number of entries and by the total number of bytes. The oldest
//  entries are dropped first.
//
//  The test builds a cache directory in a temporary folder, fills it with
//  entries of a known size and checks that:
//
//    1. the entry count is bounded;
//    2. the total size is bounded;
//    3. the oldest entries are the ones that go;
//    4. the entry that was just written is never dropped.
//
//  Usage:
//    text-model-cache-test --workspace <dir>
//

import Foundation

// MARK: - Test harness

final class TestLog {
    private let lock = NSLock()
    private var failures: [String] = []
    private var passed = 0

    func check(_ condition: Bool, _ message: String) {
        lock.lock()
        defer { lock.unlock() }
        if condition {
            passed += 1
            print("  ok   \(message)")
        } else {
            failures.append(message)
            print("  FAIL \(message)")
        }
    }

    var summary: String {
        lock.lock()
        defer { lock.unlock() }
        if failures.isEmpty {
            return "PASS: \(passed) checks"
        }
        return "FAIL: \(passed) checks passed, \(failures.count) failed:\n  - "
            + failures.joined(separator: "\n  - ")
    }

    var failed: Bool {
        lock.lock()
        defer { lock.unlock() }
        return !failures.isEmpty
    }
}

// MARK: - Test entry point

@main
struct TextModelCacheTest {

    /// One cached entry: a directory with a text file and a metadata file.
    static func makeEntry(at root: URL, name: String, bytes: Int, age: TimeInterval) -> URL {
        let directory = root.appendingPathComponent(name, isDirectory: true)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let text = directory.appendingPathComponent("text.txt")
        try? Data(repeating: 0x41, count: bytes).write(to: text)
        let meta = directory.appendingPathComponent("chapters.json")
        try? Data("{\"version\":\"2\"}".utf8).write(to: meta)
        // The age decides which entry is the oldest one.
        let stamp = Date().addingTimeInterval(-age)
        try? FileManager.default.setAttributes([.modificationDate: stamp], ofItemAtPath: directory.path)
        return directory
    }

    static func size(of directory: URL) -> Int {
        let enumerator = FileManager.default.enumerator(
            at: directory,
            includingPropertiesForKeys: [.fileSizeKey],
            options: [.skipsHiddenFiles]
        )
        var total = 0
        while let item = enumerator?.nextObject() as? URL {
            let values = try? item.resourceValues(forKeys: [.fileSizeKey])
            total += values?.fileSize ?? 0
        }
        return total
    }

    static func main() {
        var workspace = ""
        let list = Array(CommandLine.arguments.dropFirst())
        var index = 0
        while index < list.count {
            if list[index] == "--workspace", index + 1 < list.count {
                workspace = list[index + 1]
            }
            index += 2
        }
        guard !workspace.isEmpty else {
            print("usage: text-model-cache-test --workspace <dir>")
            exit(2)
        }

        let log = TestLog()
        print("\n=== text model cache ===")

        let root = URL(fileURLWithPath: workspace, isDirectory: true)
            .appendingPathComponent("TextModelCache", isDirectory: true)
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)

        // Six entries of 40 kB each; the oldest one is the first.
        let names = ["a", "b", "c", "d", "e", "f"]
        var entries: [String: URL] = [:]
        for (index, name) in names.enumerated() {
            let directory = TextModelCacheTest.makeEntry(
                at: root,
                name: name,
                bytes: 40 * 1024,
                age: TimeInterval(names.count - index) * 60
            )
            entries[name] = directory
        }
        let totalBytes = names.reduce(0) { sum, name in
            sum + TextModelCacheTest.size(of: entries[name]!)
        }
        log.check(totalBytes > 100 * 1024, "the cache holds \(totalBytes) bytes")

        // 1. and 2. the cache is bounded by the number of entries and by the
        // number of bytes.
        let removed = ZenTextModelStore.pruneCache(
            at: root,
            keeping: entries["f"]!,
            maxEntries: 3,
            maxBytes: 100 * 1024
        )
        log.check(removed > 0, "the prune removed \(removed) entries")

        let survivors = (try? FileManager.default.contentsOfDirectory(atPath: root.path)) ?? []
        log.check(survivors.count <= 3, "at most three entries are left (\(survivors.count))")
        log.check(!survivors.contains("a"), "the oldest entry was dropped")
        log.check(!survivors.contains("b"), "the second oldest entry was dropped")

        var leftBytes = 0
        for name in survivors {
            leftBytes += TextModelCacheTest.size(of: root.appendingPathComponent(name))
        }
        log.check(leftBytes <= 100 * 1024 + 4096,
                  "the cache is under the byte limit (\(leftBytes) bytes)")

        // 4. the entry that was just written is never dropped.
        log.check(survivors.contains("f"), "the entry that was just written survived")

        // 3. the oldest entries go first: the newest ones stay.
        log.check(survivors.contains("e"), "the newest entries stayed")

        // A cache that fits is left alone.
        let removedAgain = ZenTextModelStore.pruneCache(
            at: root,
            keeping: entries["f"]!,
            maxEntries: 10,
            maxBytes: 10 * 1024 * 1024
        )
        log.check(removedAgain == 0, "a cache that fits is left alone")
        let survivorsAgain = (try? FileManager.default.contentsOfDirectory(atPath: root.path)) ?? []
        log.check(survivorsAgain.count == survivors.count, "nothing else was removed")

        print("\n=== Summary ===")
        print("  " + log.summary)
        exit(log.failed ? 1 : 0)
    }
}

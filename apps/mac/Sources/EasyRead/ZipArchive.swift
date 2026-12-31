import Foundation
import zlib

/// In-process ZIP reader used for EPUB books.
///
/// EasyRead previously ran `/usr/bin/unzip` in a subprocess for every EPUB.
/// The system tool is always present on macOS, but spawning it makes opening a
/// book slower and leaves the app with an external dependency. This reader
/// walks the central directory itself and inflates entries with the system
/// zlib that ships with macOS, so EPUB text can be parsed straight from the
/// archive and only real resources (images, fonts) are written to disk.
enum ZipArchiveError: Error {
    case invalidArchive
    case encryptedEntry
    case unsupportedCompression(UInt16)
    case entryNotFound
    case decompressionFailed
    case sizeLimitExceeded
}

private final class ZipSessionBudget {
    private let lock = NSLock()
    private var used: Int64 = 0

    func reserve(bytes: Int, limit: Int) throws {
        lock.lock()
        defer { lock.unlock() }
        let safeLimit = max(0, Int64(limit))
        let amount = Int64(max(0, bytes))
        guard amount <= safeLimit, used <= safeLimit - amount else {
            throw ZipArchiveError.sizeLimitExceeded
        }
        used += amount
    }

    func release(bytes: Int) {
        lock.lock()
        used = max(0, used - Int64(max(0, bytes)))
        lock.unlock()
    }

    func reset() {
        lock.lock()
        used = 0
        lock.unlock()
    }

    var currentBytes: Int64 {
        lock.lock()
        defer { lock.unlock() }
        return used
    }
}

struct ZipArchive {
    struct Entry {
        let name: String
        let flags: UInt16
        let method: UInt16
        let compressedSize: Int
        let uncompressedSize: Int
        let localHeaderOffset: Int
    }

    /// Default single-entry decompressed ceiling: 256 MB.
    static let defaultMaxEntrySize = 256 * 1024 * 1024
    /// Default cumulative decompression budget per session: 1.5 GB.
    static let defaultMaxSessionSize = 1536 * 1024 * 1024

    let data: Data
    private(set) var entries: [String: Entry] = [:]

    var maxEntrySize: Int = ZipArchive.defaultMaxEntrySize
    var maxSessionSize: Int = ZipArchive.defaultMaxSessionSize
    /// Compression-ratio guard: entries larger than 32 MB and compressed more
    /// than 200x are rejected before allocating output memory.
    var maxCompressionRatio: Double = 200

    private let sessionBudget = ZipSessionBudget()

    var names: [String] { Array(entries.keys) }

    var sessionUncompressedBytes: Int64 {
        sessionBudget.currentBytes
    }

    func resetSessionBudget() {
        sessionBudget.reset()
    }

    init(url: URL) throws {
        try self.init(data: try Data(contentsOf: url, options: [.mappedIfSafe]))
    }

    init(data: Data) throws {
        self.data = data
        entries = try Self.readCentralDirectory(data)
        guard !entries.isEmpty else { throw ZipArchiveError.invalidArchive }
    }

    func contains(_ name: String) -> Bool {
        entries[name] != nil
    }

    /// Returns the decompressed bytes of one entry.
    func contents(of name: String) throws -> Data {
        guard let entry = entries[name] else { throw ZipArchiveError.entryNotFound }
        guard entry.flags & 0x0001 == 0 else { throw ZipArchiveError.encryptedEntry }

        let effectiveEntryLimit = max(1, maxEntrySize)
        guard entry.uncompressedSize >= 0,
              entry.uncompressedSize <= effectiveEntryLimit else {
            throw ZipArchiveError.sizeLimitExceeded
        }
        guard entry.compressedSize >= 0 else {
            throw ZipArchiveError.invalidArchive
        }
        if entry.method == 8, entry.uncompressedSize > 32 * 1024 * 1024,
           Double(entry.uncompressedSize) > Double(max(entry.compressedSize, 1)) * maxCompressionRatio {
            throw ZipArchiveError.sizeLimitExceeded
        }
        if entry.method == 0 {
            guard entry.compressedSize == entry.uncompressedSize else {
                throw ZipArchiveError.invalidArchive
            }
        }

        let offset = entry.localHeaderOffset
        guard offset >= 0, offset <= data.count - 30,
              Self.u32(data, offset) == 0x0403_4B50 else {
            throw ZipArchiveError.invalidArchive
        }
        let nameLength = Self.u16(data, offset + 26)
        let extraLength = Self.u16(data, offset + 28)
        let start = offset + 30 + nameLength + extraLength
        guard start >= offset, start <= data.count,
              entry.compressedSize <= data.count - start else {
            throw ZipArchiveError.invalidArchive
        }
        let end = start + entry.compressedSize
        let payload = data.subdata(in: start..<end)

        try sessionBudget.reserve(bytes: entry.uncompressedSize, limit: maxSessionSize)
        do {
            switch entry.method {
            case 0:
                guard payload.count == entry.uncompressedSize else {
                    throw ZipArchiveError.decompressionFailed
                }
                return payload
            case 8:
                return try inflateRaw(payload, expectedSize: entry.uncompressedSize)
            default:
                throw ZipArchiveError.unsupportedCompression(entry.method)
            }
        } catch {
            sessionBudget.release(bytes: entry.uncompressedSize)
            throw error
        }
    }

    /// Writes matching entries below `directory`, preserving archive paths.
    func extract(to directory: URL, including filter: (String) -> Bool = { _ in true }) throws {
        resetSessionBudget()
        let fileManager = FileManager.default
        for name in entries.keys.sorted() where filter(name) {
            guard Self.isSafePath(name), !name.hasSuffix("/") else { continue }
            let payload = try contents(of: name)
            let destination = directory.appendingPathComponent(name)
            try fileManager.createDirectory(
                at: destination.deletingLastPathComponent(),
                withIntermediateDirectories: true
            )
            try payload.write(to: destination, options: .atomic)
        }
    }

    /// Rejects absolute paths and `..` components so a malicious archive
    /// cannot write outside the extraction directory.
    static func isSafePath(_ name: String) -> Bool {
        guard !name.hasPrefix("/"), !name.hasPrefix("\\"), !name.contains("\\") else {
            return false
        }
        return !name.split(separator: "/").contains("..")
    }

    // MARK: - Central directory

    private static func readCentralDirectory(_ data: Data) throws -> [String: Entry] {
        guard let eocd = endOfCentralDirectory(data) else {
            throw ZipArchiveError.invalidArchive
        }
        var entryCount = u16(data, eocd + 10)
        var directorySize = u32(data, eocd + 12)
        var directoryOffset = u32(data, eocd + 16)

        // Zip64 archives move the real values into a separate end record.
        if entryCount == 0xFFFF || directorySize == 0xFFFF_FFFF || directoryOffset == 0xFFFF_FFFF {
            if let values = zip64DirectoryValues(data, eocd: eocd) {
                entryCount = values.count
                directorySize = values.size
                directoryOffset = values.offset
            }
        }
        guard directoryOffset >= 0, directorySize >= 0,
              directoryOffset <= data.count,
              directorySize <= data.count - directoryOffset else {
            throw ZipArchiveError.invalidArchive
        }

        var entries: [String: Entry] = [:]
        entries.reserveCapacity(min(entryCount, 4096))
        var offset = directoryOffset
        for _ in 0..<entryCount {
            guard offset >= 0, offset <= data.count - 46, u32(data, offset) == 0x0201_4B50 else { break }
            let flags = UInt16(u16(data, offset + 8))
            let method = UInt16(u16(data, offset + 10))
            var compressedSize = u32(data, offset + 20)
            var uncompressedSize = u32(data, offset + 24)
            let nameLength = u16(data, offset + 28)
            let extraLength = u16(data, offset + 30)
            let commentLength = u16(data, offset + 32)
            var localOffset = u32(data, offset + 42)

            guard offset + 46 + nameLength + extraLength + commentLength <= data.count else {
                break
            }
            let nameData = data.subdata(in: (offset + 46)..<(offset + 46 + nameLength))

            if compressedSize == 0xFFFF_FFFF || uncompressedSize == 0xFFFF_FFFF ||
                localOffset == 0xFFFF_FFFF {
                var extra = offset + 46 + nameLength
                let extraEnd = extra + extraLength
                while extra + 4 <= extraEnd {
                    let identifier = u16(data, extra)
                    let size = u16(data, extra + 2)
                    if identifier == 0x0001 {
                        var cursor = extra + 4
                        if uncompressedSize == 0xFFFF_FFFF, cursor + 8 <= extra + 4 + size {
                            uncompressedSize = u64(data, cursor)
                            cursor += 8
                        }
                        if compressedSize == 0xFFFF_FFFF, cursor + 8 <= extra + 4 + size {
                            compressedSize = u64(data, cursor)
                            cursor += 8
                        }
                        if localOffset == 0xFFFF_FFFF, cursor + 8 <= extra + 4 + size {
                            localOffset = u64(data, cursor)
                        }
                        break
                    }
                    extra += 4 + size
                }
            }

            let name = decodeName(nameData, utf8: flags & 0x0800 != 0)
            entries[name] = Entry(
                name: name,
                flags: flags,
                method: method,
                compressedSize: compressedSize,
                uncompressedSize: uncompressedSize,
                localHeaderOffset: localOffset
            )
            offset += 46 + nameLength + extraLength + commentLength
        }
        return entries
    }

    private static func endOfCentralDirectory(_ data: Data) -> Int? {
        guard data.count >= 22 else { return nil }
        let earliest = max(0, data.count - 65_535 - 22)
        var offset = data.count - 22
        while offset >= earliest {
            if u32(data, offset) == 0x0605_4B50 {
                let commentLength = u16(data, offset + 20)
                if offset + 22 + commentLength <= data.count {
                    return offset
                }
            }
            offset -= 1
        }
        return nil
    }

    private static func zip64DirectoryValues(
        _ data: Data,
        eocd: Int
    ) -> (count: Int, size: Int, offset: Int)? {
        let locator = eocd - 20
        guard locator >= 0, u32(data, locator) == 0x0706_4B50 else { return nil }
        let zip64Offset = u64(data, locator + 8)
        guard zip64Offset >= 0, zip64Offset + 56 <= data.count,
              u32(data, zip64Offset) == 0x0606_4B50 else { return nil }
        return (
            count: u64(data, zip64Offset + 32),
            size: u64(data, zip64Offset + 40),
            offset: u64(data, zip64Offset + 48)
        )
    }

    private static func decodeName(_ data: Data, utf8: Bool) -> String {
        if utf8, let name = String(data: data, encoding: .utf8) {
            return name
        }
        if let name = String(data: data, encoding: .utf8) {
            return name
        }
        return String(data: data, encoding: .isoLatin1) ?? ""
    }

    // MARK: - Deflate

    private func inflateRaw(_ input: Data, expectedSize: Int) throws -> Data {
        let effectiveLimit = max(1, maxEntrySize)
        guard expectedSize >= 0, expectedSize <= effectiveLimit else {
            throw ZipArchiveError.sizeLimitExceeded
        }
        guard !input.isEmpty, input.count < Int(UInt32.max) else {
            throw ZipArchiveError.decompressionFailed
        }

        // Preallocation is bounded by `effectiveLimit` (<= 256 MB default), never
        // by an untrusted multi-GB declaration.
        var output = [UInt8](repeating: 0, count: max(expectedSize, 1))
        var stream = z_stream()
        let initResult = inflateInit2_(
            &stream,
            -MAX_WBITS,
            zlibVersion(),
            Int32(MemoryLayout<z_stream>.size)
        )
        guard initResult == Z_OK else { throw ZipArchiveError.decompressionFailed }
        defer { inflateEnd(&stream) }

        let outputCapacity = expectedSize > 0 ? expectedSize : 1
        let status: Int32 = input.withUnsafeBytes { inputBuffer in
            guard let inputPointer = inputBuffer.bindMemory(to: Bytef.self).baseAddress else {
                return Z_DATA_ERROR
            }
            stream.next_in = UnsafeMutablePointer(mutating: inputPointer)
            stream.avail_in = uInt(input.count)
            return output.withUnsafeMutableBytes { outputBuffer in
                stream.next_out = outputBuffer.bindMemory(to: Bytef.self).baseAddress
                stream.avail_out = uInt(outputCapacity)
                return inflate(&stream, Z_FINISH)
            }
        }
        let produced = outputCapacity - Int(stream.avail_out)
        guard status == Z_STREAM_END, produced == expectedSize else {
            throw ZipArchiveError.decompressionFailed
        }
        if expectedSize == 0 { return Data() }
        return Data(output)
    }

    // MARK: - Little-endian helpers

    private static func u16(_ data: Data, _ offset: Int) -> Int {
        guard offset >= 0, offset + 2 <= data.count else { return 0 }
        return Int(data[offset]) | Int(data[offset + 1]) << 8
    }

    private static func u32(_ data: Data, _ offset: Int) -> Int {
        guard offset >= 0, offset + 4 <= data.count else { return 0 }
        return Int(data[offset]) |
            Int(data[offset + 1]) << 8 |
            Int(data[offset + 2]) << 16 |
            Int(data[offset + 3]) << 24
    }

    private static func u64(_ data: Data, _ offset: Int) -> Int {
        guard offset >= 0, offset + 8 <= data.count else { return 0 }
        var value: UInt64 = 0
        for index in (0..<8).reversed() {
            value = value << 8 | UInt64(data[offset + index])
        }
        return Int(truncatingIfNeeded: value)
    }
}

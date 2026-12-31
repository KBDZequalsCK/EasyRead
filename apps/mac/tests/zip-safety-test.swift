import Foundation
import zlib

@main
struct ZipSafetyTest {
    static var checks = 0
    static var failures = 0

    static func check(_ name: String, _ ok: Bool, _ detail: String = "") {
        checks += 1
        if ok { return }
        failures += 1
        print("FAIL: \(name)\(detail.isEmpty ? "" : "  -> \(detail)")")
    }

    static func le16(_ value: Int) -> [UInt8] {
        [UInt8(value & 0xFF), UInt8((value >> 8) & 0xFF)]
    }

    static func le32(_ value: Int) -> [UInt8] {
        [
            UInt8(value & 0xFF), UInt8((value >> 8) & 0xFF),
            UInt8((value >> 16) & 0xFF), UInt8((value >> 24) & 0xFF)
        ]
    }

    static func crc32(of data: Data) -> UInt32 {
        var crc: uLong = 0
        let buf = Array(data)
        return buf.withUnsafeBufferPointer { ptr -> UInt32 in
            crc = zlib.crc32(crc, ptr.baseAddress, uInt(buf.count))
            return UInt32(crc)
        }
    }

    static func deflateRaw(_ data: Data) throws -> Data {
        var stream = z_stream()
        guard deflateInit2_(
            &stream,
            Z_DEFAULT_COMPRESSION,
            Z_DEFLATED,
            -MAX_WBITS,
            8,
            Z_DEFAULT_STRATEGY,
            zlibVersion(),
            Int32(MemoryLayout<z_stream>.size)
        ) == Z_OK else {
            throw NSError(domain: "ZipSafetyTest", code: 1)
        }
        defer { deflateEnd(&stream) }

        var output = [UInt8](repeating: 0, count: max(64, data.count + data.count / 2 + 64))
        let outCapacity = output.count
        let status: Int32 = data.withUnsafeBytes { inputPtr in
            stream.next_in = UnsafeMutablePointer(mutating: inputPtr.bindMemory(to: Bytef.self).baseAddress)
            stream.avail_in = uInt(data.count)
            return output.withUnsafeMutableBytes { outPtr in
                stream.next_out = outPtr.bindMemory(to: Bytef.self).baseAddress
                stream.avail_out = uInt(outCapacity)
                return deflate(&stream, Z_FINISH)
            }
        }
        guard status == Z_STREAM_END else { throw NSError(domain: "ZipSafetyTest", code: 2) }
        let produced = output.count - Int(stream.avail_out)
        output.removeSubrange(produced..<output.count)
        return Data(output)
    }

    struct TestEntry {
        let name: String
        let method: UInt16
        let compressedData: Data
        let declaredCompressedSize: Int
        let declaredUncompressedSize: Int
        let localOffsetOverride: Int?
    }

    static func buildZip(entries: [TestEntry]) -> Data {
        var out: [UInt8] = []
        var offsets: [Int] = []
        for entry in entries {
            offsets.append(out.count)
            let nameBytes = Array(entry.name.utf8)
            out.append(contentsOf: le32(0x04034B50))
            out.append(contentsOf: le16(20)) // version needed
            out.append(contentsOf: le16(0)) // flags
            out.append(contentsOf: le16(Int(entry.method)))
            out.append(contentsOf: le16(0)) // time
            out.append(contentsOf: le16(0)) // date
            out.append(contentsOf: le32(Int(crc32(of: entry.compressedData))))
            out.append(contentsOf: le32(entry.declaredCompressedSize))
            out.append(contentsOf: le32(entry.declaredUncompressedSize))
            out.append(contentsOf: le16(nameBytes.count))
            out.append(contentsOf: le16(0)) // extra length
            out.append(contentsOf: nameBytes)
            out.append(contentsOf: Array(entry.compressedData))
        }
        let centralStart = out.count
        for (idx, entry) in entries.enumerated() {
            let nameBytes = Array(entry.name.utf8)
            out.append(contentsOf: le32(0x02014B50))
            out.append(contentsOf: le16(20)) // version made by
            out.append(contentsOf: le16(20)) // version needed
            out.append(contentsOf: le16(0)) // flags
            out.append(contentsOf: le16(Int(entry.method)))
            out.append(contentsOf: le16(0)) // time
            out.append(contentsOf: le16(0)) // date
            out.append(contentsOf: le32(Int(crc32(of: entry.compressedData))))
            out.append(contentsOf: le32(entry.declaredCompressedSize))
            out.append(contentsOf: le32(entry.declaredUncompressedSize))
            out.append(contentsOf: le16(nameBytes.count))
            out.append(contentsOf: le16(0)) // extra
            out.append(contentsOf: le16(0)) // comment
            out.append(contentsOf: le16(0)) // disk start
            out.append(contentsOf: le16(0)) // internal attrs
            out.append(contentsOf: le32(0)) // external attrs
            out.append(contentsOf: le32(entry.localOffsetOverride ?? offsets[idx]))
            out.append(contentsOf: nameBytes)
        }
        let centralSize = out.count - centralStart
        out.append(contentsOf: le32(0x06054B50))
        out.append(contentsOf: le16(0))
        out.append(contentsOf: le16(0))
        out.append(contentsOf: le16(entries.count))
        out.append(contentsOf: le16(entries.count))
        out.append(contentsOf: le32(centralSize))
        out.append(contentsOf: le32(centralStart))
        out.append(contentsOf: le16(0))
        return Data(out)
    }

    static func storedEntry(name: String, data: Data) -> TestEntry {
        TestEntry(
            name: name,
            method: 0,
            compressedData: data,
            declaredCompressedSize: data.count,
            declaredUncompressedSize: data.count,
            localOffsetOverride: nil
        )
    }

    static func deflateEntry(name: String, data: Data) throws -> TestEntry {
        let compressed = try deflateRaw(data)
        return TestEntry(
            name: name,
            method: 8,
            compressedData: compressed,
            declaredCompressedSize: compressed.count,
            declaredUncompressedSize: data.count,
            localOffsetOverride: nil
        )
    }

    static func main() {
        do {
            // Normal round-trips.
            let text = "Hello EasyRead! 中文正文与排版。\n".data(using: .utf8)! + Data(repeating: 0x41, count: 5000)
            let normalZip = buildZip(entries: [
                try deflateEntry(name: "chapter1.txt", data: text),
                storedEntry(name: "mimetype", data: Data("application/epub+zip".utf8)),
                try deflateEntry(name: "empty.txt", data: Data())
            ])
            let archive = try ZipArchive(data: normalZip)
            check("normal deflate round-trip matches exact bytes", (try? archive.contents(of: "chapter1.txt")) == text)
            check("normal stored round-trip matches exact bytes",
                  (try? archive.contents(of: "mimetype")) == Data("application/epub+zip".utf8))
            check("empty deflate entry round-trips to zero bytes", (try? archive.contents(of: "empty.txt"))?.count == 0)
            check("session counter tracks decompressed bytes", archive.sessionUncompressedBytes == Int64(text.count + "application/epub+zip".count),
                  "got \(archive.sessionUncompressedBytes)")

            let tmpDir = FileManager.default.temporaryDirectory
                .appendingPathComponent("EasyReadZipSafety-\(UUID().uuidString)", isDirectory: true)
            try FileManager.default.createDirectory(at: tmpDir, withIntermediateDirectories: true)
            defer { try? FileManager.default.removeItem(at: tmpDir) }

            // 0xFFFFFFFF declared uncompressed size in central directory (4GB bomb declaration).
            var fakeBomb4GB = try deflateEntry(name: "bomb.bin", data: Data("tiny".utf8))
            fakeBomb4GB = TestEntry(
                name: fakeBomb4GB.name,
                method: 8,
                compressedData: fakeBomb4GB.compressedData,
                declaredCompressedSize: fakeBomb4GB.compressedData.count,
                declaredUncompressedSize: 0xFFFFFFFF,
                localOffsetOverride: nil
            )
            let bomb4GBArchive = try ZipArchive(data: buildZip(entries: [fakeBomb4GB]))
            let t0 = Date()
            var threw4GB = false
            do {
                _ = try bomb4GBArchive.contents(of: "bomb.bin")
            } catch ZipArchiveError.sizeLimitExceeded {
                threw4GB = true
            } catch {}
            check("central directory 0xFFFFFFFF size throws sizeLimitExceeded without allocating 4GB", threw4GB)
            check("0xFFFFFFFF check rejects before allocation quickly", Date().timeIntervalSince(t0) < 0.2)

            // 500MB declared size (below u32 max, still above 256MB default).
            let bigDecl = TestEntry(
                name: "big.bin",
                method: 8,
                compressedData: Data([0x03, 0x00]),
                declaredCompressedSize: 2,
                declaredUncompressedSize: 500 * 1024 * 1024,
                localOffsetOverride: nil
            )
            let bigArchive = try ZipArchive(data: buildZip(entries: [bigDecl]))
            var threw500MB = false
            do { _ = try bigArchive.contents(of: "big.bin") } catch ZipArchiveError.sizeLimitExceeded { threw500MB = true } catch {}
            check("500MB declared size exceeds 256MB default entry cap", threw500MB)

            // Custom maxEntrySize config property.
            var smallLimitArchive = try ZipArchive(data: buildZip(entries: [
                try deflateEntry(name: "a.txt", data: Data(repeating: 1, count: 4096))
            ]))
            smallLimitArchive.maxEntrySize = 1024
            var threwCustomLimit = false
            do { _ = try smallLimitArchive.contents(of: "a.txt") } catch ZipArchiveError.sizeLimitExceeded { threwCustomLimit = true } catch {}
            check("public maxEntrySize override enforced", threwCustomLimit)

            // Real deflate bomb: 48MB of zeros compresses to ~50KB (>32MB & >200x ratio).
            let zeros = Data(repeating: 0, count: 48 * 1024 * 1024)
            let bombEntry = try deflateEntry(name: "zeros.bin", data: zeros)
            check("test bomb compressed < 200KB", bombEntry.compressedData.count < 200_000,
                  "compressed=\(bombEntry.compressedData.count)")
            let ratioArchive = try ZipArchive(data: buildZip(entries: [bombEntry]))
            var threwRatio = false
            do { _ = try ratioArchive.contents(of: "zeros.bin") } catch ZipArchiveError.sizeLimitExceeded { threwRatio = true } catch {}
            check("48MB zero bomb at >200x compression ratio rejected before allocation", threwRatio)

            // Legitimate 4MB zeros compress >200x too, but is <32MB ratio floor -> must succeed!
            let smallZeros = Data(repeating: 0, count: 4 * 1024 * 1024)
            let smallBombArchive = try ZipArchive(data: buildZip(entries: [try deflateEntry(name: "s.bin", data: smallZeros)]))
            check("small high-ratio entry (<32MB) below ratio floor still decompresses",
                  (try? smallBombArchive.contents(of: "s.bin")) == smallZeros)

            // Session cumulative budget: custom 10KB session budget across multiple small entries.
            let chunks = (0..<10).map { idx in
                Data((0..<2000).map { UInt8(($0 + idx) & 0xFF) })
            }
            let multiZip = buildZip(entries: try chunks.enumerated().map { idx, data in
                try deflateEntry(name: "f\(idx).bin", data: data)
            })
            var sessionArchive = try ZipArchive(data: multiZip)
            sessionArchive.maxSessionSize = 10_000
            var readOK = 0
            var hitBudget = false
            for idx in 0..<10 {
                do {
                    let data = try sessionArchive.contents(of: "f\(idx).bin")
                    if data.count == 2000 { readOK += 1 }
                } catch ZipArchiveError.sizeLimitExceeded {
                    hitBudget = true
                    break
                }
            }
            check("session budget allows entries until cumulative cap then throws", readOK == 5 && hitBudget,
                  "readOK=\(readOK) hitBudget=\(hitBudget)")
            sessionArchive.resetSessionBudget()
            check("resetSessionBudget restores capacity",
                  (try? sessionArchive.contents(of: "f0.bin"))?.count == 2000)

            // extract(to:) enforces session budget too and never extracts over budget.
            var extractArchive = try ZipArchive(data: multiZip)
            extractArchive.maxSessionSize = 5_000
            let extractDir = tmpDir.appendingPathComponent("extracted", isDirectory: true)
            var extractThrew = false
            do { try extractArchive.extract(to: extractDir) } catch ZipArchiveError.sizeLimitExceeded { extractThrew = true } catch {}
            check("extract(to:) session budget throws instead of inflating past budget", extractThrew)
            let extractedCount = (try? FileManager.default.contentsOfDirectory(atPath: extractDir.path).count) ?? 0
            check("extracted files on disk stay within session budget", extractedCount <= 2, "count=\(extractedCount)")

            // Stored entry declared size mismatch.
            let badStored = TestEntry(
                name: "bad-stored.bin",
                method: 0,
                compressedData: Data([1, 2, 3]),
                declaredCompressedSize: 3,
                declaredUncompressedSize: 2,
                localOffsetOverride: nil
            )
            let badStoredArchive = try ZipArchive(data: buildZip(entries: [badStored]))
            var badStoredThrew = false
            do { _ = try badStoredArchive.contents(of: "bad-stored.bin") } catch { badStoredThrew = true }
            check("stored entry compressed/uncompressed size mismatch rejected", badStoredThrew)

            // Inflate produced != expectedSize: declared 80 for a 100-byte payload.
            let payload100 = Data(repeating: 7, count: 100)
            let comp100 = try deflateRaw(payload100)
            for wrongSize in [80, 120] {
                let wrongEntry = TestEntry(
                    name: "wrong\(wrongSize).bin",
                    method: 8,
                    compressedData: comp100,
                    declaredCompressedSize: comp100.count,
                    declaredUncompressedSize: wrongSize,
                    localOffsetOverride: nil
                )
                let wrongArchive = try ZipArchive(data: buildZip(entries: [wrongEntry]))
                var mismatchThrew = false
                do { _ = try wrongArchive.contents(of: "wrong\(wrongSize).bin") } catch ZipArchiveError.decompressionFailed { mismatchThrew = true } catch {}
                check("inflated bytes != declared expectedSize (\(wrongSize)) rejected strictly", mismatchThrew)
            }

            // Malformed local offset beyond data.
            let badOffsetEntry = TestEntry(
                name: "bad-offset.bin",
                method: 0,
                compressedData: Data([1, 2, 3]),
                declaredCompressedSize: 3,
                declaredUncompressedSize: 3,
                localOffsetOverride: 999_999
            )
            let badOffsetArchive = try ZipArchive(data: buildZip(entries: [badOffsetEntry]))
            var badOffsetThrew = false
            do { _ = try badOffsetArchive.contents(of: "bad-offset.bin") } catch ZipArchiveError.invalidArchive { badOffsetThrew = true } catch {}
            check("out-of-range local header offset rejected", badOffsetThrew)

            check("isSafePath rejects traversal and absolute paths",
                  !ZipArchive.isSafePath("../evil") && !ZipArchive.isSafePath("a/../b") &&
                  !ZipArchive.isSafePath("/abs") && !ZipArchive.isSafePath("a\\b") &&
                  ZipArchive.isSafePath("Images/ok.png"))
        } catch {
            check("unexpected top-level test error", false, "\(error)")
        }

        print("zip safety tests: \(checks) checks, \(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}

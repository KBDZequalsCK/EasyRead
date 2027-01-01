// Test-only reference for vector executors.
// Production canonical JSON and snapshot verification run in core (`ZenJson`
// / `JsonCodec` and `WebDavClient` snapshot digest checks) via JavaScriptCore.
import CryptoKit
import Foundation

enum CanonicalJSONError: LocalizedError, Equatable {
    case unsupportedType(String)
    case invalidNumber
    case invalidSnapshotStructure
    case sizeMismatch(expected: Int, actual: Int)
    case checksumMismatch(expected: String, actual: String)

    var errorDescription: String? {
        switch self {
        case .unsupportedType(let type):
            return "Canonical JSON does not support value of type \(type)."
        case .invalidNumber:
            return "Snapshot contains a non-finite number."
        case .invalidSnapshotStructure:
            return "云端快照格式不正确（缺少 files 数组或不是有效 JSON 对象），已停止同步以保护书架。(Malformed snapshot: missing files array; sync stopped.)"
        case .sizeMismatch(let expected, let actual):
            return "云端快照校验失败：规范载荷大小不符（期望 \(expected) 字节，实际 \(actual) 字节）。已停止同步。(dataSize mismatch; sync stopped.)"
        case .checksumMismatch(let expected, let actual):
            return "云端快照校验失败：dataSha256 不匹配（期望 \(expected)，实际 \(actual)）。已停止同步。(dataSha256 mismatch; sync stopped.)"
        }
    }
}

/// Canonical JSON serializer matching Apple Foundation's `.sortedKeys` compact
/// output byte for byte, with `-0` normalized to `0` per PROTOCOL.md §3.1.
///
/// - Keys sorted by UTF-8 byte order, compact separators.
/// - `/` escaped as `\/`, `"` and `\` escaped, `\b \f \n \r \t` and `\u00xx` for `< 0x20`.
/// - Numbers formatted with C `vsnprintf("%.17g")` for doubles and exact decimal for integers.
enum CanonicalJSON {
    static func serialize(_ value: Any) throws -> Data {
        var output: [UInt8] = []
        output.reserveCapacity(256)
        try write(value, into: &output)
        return Data(output)
    }

    static func serializeString(_ value: Any) throws -> String {
        let data = try serialize(value)
        return String(decoding: data, as: UTF8.self)
    }

    static func sha256Hex(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    /// Digest of `readerzen.json` after removing its top-level `createdAt` (PROTOCOL.md §3).
    static func snapshotDigest(of snapshot: [String: Any]) throws -> (size: Int, sha256: String, data: Data) {
        var payload = snapshot
        payload.removeValue(forKey: "createdAt")
        let data = try serialize(payload)
        return (data.count, sha256Hex(data), data)
    }

    /// Parses and structurally validates a `readerzen.json` payload, then verifies
    /// `dataSha256` / `dataSize` from `manifest` whenever the manifest supplies them.
    ///
    /// Throws on any mismatch — callers must never catch this and treat it as an
    /// empty or missing snapshot.
    static func verifySnapshotData(_ data: Data, manifest: [String: Any]?) throws -> [String: Any] {
        guard let snapshot = try? JSONSerialization.jsonObject(with: data, options: []) as? [String: Any],
              snapshot["files"] is [Any] else {
            throw CanonicalJSONError.invalidSnapshotStructure
        }
        let rawSHA = (manifest?["dataSha256"] as? String)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        let expectedSHA = (rawSHA?.isEmpty == false) ? rawSHA : nil
        let expectedSize: Int? = {
            guard let raw = manifest?["dataSize"] else { return nil }
            if let number = raw as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() {
                return number.intValue
            }
            if let text = raw as? String {
                return Int(text.trimmingCharacters(in: .whitespacesAndNewlines))
            }
            return nil
        }()

        if expectedSHA != nil || expectedSize != nil {
            let digest = try snapshotDigest(of: snapshot)
            if let expectedSize, digest.size != expectedSize {
                throw CanonicalJSONError.sizeMismatch(expected: expectedSize, actual: digest.size)
            }
            if let expectedSHA, digest.sha256 != expectedSHA {
                throw CanonicalJSONError.checksumMismatch(expected: expectedSHA, actual: digest.sha256)
            }
        }
        return snapshot
    }

    private static let hexDigits: [UInt8] = Array("0123456789abcdef".utf8)

    private static func write(_ value: Any, into output: inout [UInt8]) throws {
        if value is NSNull {
            appendASCII("null", to: &output)
            return
        }
        if let number = value as? NSNumber {
            if CFGetTypeID(number) == CFBooleanGetTypeID() {
                appendASCII(number.boolValue ? "true" : "false", to: &output)
                return
            }
            try writeNumber(number, into: &output)
            return
        }
        if let string = value as? String {
            writeString(string, into: &output)
            return
        }
        if let array = value as? [Any] {
            output.append(UInt8(ascii: "["))
            for (index, element) in array.enumerated() {
                if index > 0 { output.append(UInt8(ascii: ",")) }
                try write(element, into: &output)
            }
            output.append(UInt8(ascii: "]"))
            return
        }
        if let dict = value as? [String: Any] {
            let keys = dict.keys.sorted { lhs, rhs in
                lhs.utf8.lexicographicallyPrecedes(rhs.utf8)
            }
            output.append(UInt8(ascii: "{"))
            for (index, key) in keys.enumerated() {
                if index > 0 { output.append(UInt8(ascii: ",")) }
                writeString(key, into: &output)
                output.append(UInt8(ascii: ":"))
                if let element = dict[key] {
                    try write(element, into: &output)
                } else {
                    appendASCII("null", to: &output)
                }
            }
            output.append(UInt8(ascii: "}"))
            return
        }
        throw CanonicalJSONError.unsupportedType(String(describing: type(of: value)))
    }

    private static func writeNumber(_ number: NSNumber, into output: inout [UInt8]) throws {
        let typeEncoding = String(cString: number.objCType)
        switch typeEncoding {
        case "Q":
            appendASCII(String(number.uint64Value), to: &output)
            return
        case "i", "s", "l", "q", "I", "S", "L":
            appendASCII(String(number.int64Value), to: &output)
            return
        default:
            let value = number.doubleValue
            guard value.isFinite else { throw CanonicalJSONError.invalidNumber }
            if value == 0 {
                // Normalizes negative zero (-0.0) to positive zero.
                output.append(UInt8(ascii: "0"))
                return
            }
            var buffer = [CChar](repeating: 0, count: 64)
            let written = withVaList([value]) { args -> Int32 in
                vsnprintf(&buffer, buffer.count, "%.17g", args)
            }
            guard written > 0, Int(written) < buffer.count else {
                throw CanonicalJSONError.invalidNumber
            }
            for index in 0..<Int(written) {
                output.append(UInt8(bitPattern: buffer[index]))
            }
        }
    }

    private static func writeString(_ string: String, into output: inout [UInt8]) {
        output.append(UInt8(ascii: "\""))
        for byte in string.utf8 {
            switch byte {
            case UInt8(ascii: "\""):
                output.append(UInt8(ascii: "\\"))
                output.append(UInt8(ascii: "\""))
            case UInt8(ascii: "\\"):
                output.append(UInt8(ascii: "\\"))
                output.append(UInt8(ascii: "\\"))
            case UInt8(ascii: "/"):
                output.append(UInt8(ascii: "\\"))
                output.append(UInt8(ascii: "/"))
            case 0x08:
                output.append(UInt8(ascii: "\\"))
                output.append(UInt8(ascii: "b"))
            case 0x0C:
                output.append(UInt8(ascii: "\\"))
                output.append(UInt8(ascii: "f"))
            case 0x0A:
                output.append(UInt8(ascii: "\\"))
                output.append(UInt8(ascii: "n"))
            case 0x0D:
                output.append(UInt8(ascii: "\\"))
                output.append(UInt8(ascii: "r"))
            case 0x09:
                output.append(UInt8(ascii: "\\"))
                output.append(UInt8(ascii: "t"))
            case 0x00..<0x20:
                output.append(UInt8(ascii: "\\"))
                output.append(UInt8(ascii: "u"))
                output.append(UInt8(ascii: "0"))
                output.append(UInt8(ascii: "0"))
                output.append(hexDigits[Int(byte >> 4)])
                output.append(hexDigits[Int(byte & 0x0F)])
            default:
                output.append(byte)
            }
        }
        output.append(UInt8(ascii: "\""))
    }

    private static func appendASCII(_ string: String, to output: inout [UInt8]) {
        output.append(contentsOf: string.utf8)
    }
}

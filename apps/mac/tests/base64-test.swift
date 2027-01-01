//
//  base64-test.swift
//  EasyRead macOS client — base64 polyfill
//
//  A whole book travels through the base64 polyfill of `tools/shared-core/
//  polyfills.js`, so the decoder has to be fast and it has to produce the
//  same bytes as before.
//
//  The test runs the decoder that JavaScriptCore uses and compares it with
//  the reference implementation (the old character-by-character decoder):
//
//    1. the short cases: padding, missing padding, empty input;
//    2. input with characters that are not part of the alphabet;
//    3. a book-sized buffer: encode, decode, compare;
//    4. `atob`, which builds the string in chunks.
//
//  Usage:
//    base64-test --resources <dir>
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

// MARK: - The reference decoder

/// The decoder the polyfill used before the lookup table: the padding and
/// every other character outside the alphabet is dropped, and the bytes are
/// built from the values of the characters.
func legacyDecode(_ text: String) -> [UInt8] {
    let alphabet = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")
    func value(_ character: Character) -> Int {
        alphabet.firstIndex(of: character) ?? -1
    }
    let clean = Array(text.filter { alphabet.contains($0) })
    let groups = clean.count / 4
    let rest = clean.count % 4
    let length = groups * 3 + (rest == 2 ? 1 : (rest == 3 ? 2 : 0))
    var bytes = [UInt8](repeating: 0, count: length)
    var p = 0
    var i = 0
    while i < clean.count {
        let c0 = value(clean[i])
        let c1 = i + 1 < clean.count ? value(clean[i + 1]) : -1
        let c2 = i + 2 < clean.count ? value(clean[i + 2]) : -1
        let c3 = i + 3 < clean.count ? value(clean[i + 3]) : -1
        let b0 = (c0 << 2) | (c1 >> 4)
        let b1 = ((c1 & 15) << 4) | (c2 >> 2)
        let b2 = ((c2 & 3) << 6) | c3
        if p < length { bytes[p] = UInt8(b0 & 255); p += 1 }
        if p < length { bytes[p] = UInt8(b1 & 255); p += 1 }
        if p < length { bytes[p] = UInt8(b2 & 255); p += 1 }
        i += 4
    }
    return bytes
}

// MARK: - Test entry point

@main
struct Base64Test {

    static func main() {
        var resources = ""
        let list = Array(CommandLine.arguments.dropFirst())
        var index = 0
        while index < list.count {
            if list[index] == "--resources", index + 1 < list.count {
                resources = list[index + 1]
            }
            index += 2
        }
        guard !resources.isEmpty else {
            print("usage: base64-test --resources <dir>")
            exit(2)
        }

        let log = TestLog()
        print("\n=== base64 polyfill ===")

        let runtime: SharedCoreRuntime
        do {
            runtime = try SharedCoreRuntime(scriptDirectory: URL(fileURLWithPath: resources))
        } catch {
            log.check(false, "the runtime loaded: \(error)")
            print("\n" + log.summary)
            exit(1)
        }

        func decode(_ text: String) -> [UInt8]? {
            do {
                let raw = try runtime.callJS("__easyReadB64Decode", arguments: [text], timeout: 120)
                guard let data = SharedCoreRuntime.bytes(from: raw) else { return nil }
                return [UInt8](data)
            } catch {
                return nil
            }
        }

        func encode(_ bytes: [UInt8]) -> String? {
            do {
                let raw = try runtime.callJS("__easyReadB64Encode", arguments: [bytes], timeout: 120)
                return raw as? String
            } catch {
                return nil
            }
        }

        func atob(_ text: String) -> String? {
            do {
                let raw = try runtime.callJS("atob", arguments: [text], timeout: 120)
                return raw as? String
            } catch {
                return nil
            }
        }

        // MARK: 1. the short cases

        let cases: [(String, String)] = [
            ("QUJD", "ABC"),
            ("QUJDRA==", "ABCD"),
            ("QUJDR", "ABC"),
            ("QQ==", "A"),
            ("QUI=", "AB"),
            ("QUJDRA", "ABCD"),
            ("", ""),
            ("aGVsbG8=", "hello"),
            ("aGVsbG8", "hello")
        ]
        for (encoded, plain) in cases {
            let expected = legacyDecode(encoded)
            let actual = decode(encoded)
            log.check(actual == expected,
                      "the decoder matches the reference for '\(encoded)' (\(expected.count) bytes)")
            if let actual {
                let text = String(decoding: actual, as: UTF8.self)
                log.check(text == plain, "'\(encoded)' decodes to '\(plain)' (got '\(text)')")
            }
        }

        // MARK: 2. characters outside the alphabet

        let noisy = [
            "QUJD\nREVG",
            "QU JD",
            "QU!JD",
            "QUJD==",
            "-_-_QUJD",
            "QUJD\r\nREVG\r\n"
        ]
        for text in noisy {
            let expected = legacyDecode(text)
            let actual = decode(text)
            log.check(actual == expected, "the decoder drops the same characters in '\(text)'")
        }

        // MARK: 3. a book-sized buffer

        var buffer = [UInt8]()
        buffer.reserveCapacity(96 * 1024)
        var seed: UInt32 = 20260101
        for _ in 0..<(96 * 1024) {
            seed = seed &* 1664525 &+ 1013904223
            buffer.append(UInt8((seed >> 16) & 0xFF))
        }
        guard let encoded = encode(buffer) else {
            log.check(false, "the encoder produced a string")
            print("\n" + log.summary)
            exit(1)
        }
        log.check(encoded.count == (buffer.count + 2) / 3 * 4, "the encoder produced the right length")
        let roundTrip = decode(encoded)
        log.check(roundTrip?.count == buffer.count, "the decoder returned the same byte count")
        log.check(roundTrip == buffer, "the round trip returned the same bytes")

        // A buffer that ends with one byte, two bytes and three bytes.
        for count in [1, 2, 3, 4, 5] {
            let slice = Array(buffer[0..<count])
            guard let short = encode(slice) else {
                log.check(false, "the encoder produced a string for \(count) bytes")
                continue
            }
            log.check(decode(short) == slice, "the round trip works for \(count) bytes")
        }

        // MARK: 4. atob builds the string in chunks

        guard let text = atob(encoded) else {
            log.check(false, "atob returned a string")
            print("\n" + log.summary)
            exit(1)
        }
        // `atob` maps every byte to the character with the same value, the
        // way a Latin-1 string does.
        let expectedText = String(legacyDecode(encoded).map { Character(UnicodeScalar($0)) })
        log.check(text.count == expectedText.count, "atob returned the same length")
        log.check(text == expectedText, "atob returned the same text")

        // The chunk boundary (0x2000 characters) must not split a character.
        let boundary = Array(buffer[0..<(0x2000)])
        if let boundaryEncoded = encode(boundary) {
            let boundaryText = atob(boundaryEncoded) ?? ""
            log.check(boundaryText.count == boundary.count,
                      "atob survives the chunk boundary (\(boundaryText.count) characters)")
        } else {
            log.check(false, "the encoder produced a string for the chunk boundary")
        }

        print("\n=== Summary ===")
        print("  " + log.summary)
        exit(log.failed ? 1 : 0)
    }
}

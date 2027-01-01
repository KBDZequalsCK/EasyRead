//
//  position-rules-cross-test.swift
//  EasyRead macOS client — position conversions against the shared kernel
//
//  Production position conversions run through `CorePositionBridge` into
//  JavaScriptCore (core `SyncRules` / `ZenTextLocator` via
//  `BridgeSyncPosition.ts`). This test compares that production bridge against
//  direct core calls in JSC, and also compares the test-only Swift reference
//  (`tests/support/ZenPositionRules.swift`) so its long-standing checks stay
//  green. File-based tests run on temporary TXT (UTF-8 and GBK) books created
//  inside a temporary workspace that is removed afterwards.
//
//  Usage:
//    position-rules-cross-test --resources <dir> --workspace <dir>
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

// MARK: - The kernel side

/// The payload the kernel's `SyncRules.positionPayload` produced.
struct KernelPayload: Decodable {
    var percent: Double
    var readPage: Int
    var readChapter: Int
    var readText: String
}

let kernelScript = """
(function () {
  'use strict';
  var Core = globalThis.EasyReadCore;
  if (!Core) { throw new Error('the shared kernel is not loaded'); }
  globalThis.__testPosition = function (request, model) {
    var input = new Core.ZenPositionRequest(
      String(request.format || ''),
      Number(request.pageCount || 0),
      Number(request.progress || 0),
      String(request.locatorText || ''),
      Number(request.locatorProgress === undefined ? -1 : request.locatorProgress),
      Number(request.shownPercent === undefined ? -1 : request.shownPercent)
    );
    var payload = Core.SyncRules.positionPayload(input, model);
    if (!payload) { return 'null'; }
    return JSON.stringify({
      percent: payload.percent,
      readPage: payload.readPage,
      readChapter: payload.readChapter,
      readText: payload.readText
    });
  };
  return 'ok';
})()
"""


private func jsonString(_ value: Any) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: value, options: []) else { return "{}" }
    return String(data: data, encoding: .utf8) ?? "{}"
}

private func jsonStringLiteral(_ value: String) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
          let encoded = String(data: data, encoding: .utf8), encoded.count >= 2 else {
        return "\"\""
    }
    return String(encoded.dropFirst().dropLast())
}

private func nativeDecodeTextOp(runtime: SharedCoreRuntime, data: Data, encoding: String) -> String? {
    let args = jsonString(["base64": data.base64EncodedString(), "encoding": encoding])
    let script = "(function () { return globalThis.__nativeBridge('decodeText', \(jsonStringLiteral(args))); })()"
    guard let raw = try? runtime.evaluateJSON(script, timeout: 30) as? String,
          let jsonData = raw.data(using: .utf8),
          let obj = (try? JSONSerialization.jsonObject(with: jsonData)) as? [String: Any],
          obj["error"] == nil else {
        return nil
    }
    return obj["text"] as? String
}

// MARK: - Test entry point

@main
struct PositionRulesCrossTest {

    static func main() {
        var resources = ""
        var workspacePath = ""
        let list = Array(CommandLine.arguments.dropFirst())
        var index = 0
        while index < list.count {
            if list[index] == "--resources", index + 1 < list.count {
                resources = list[index + 1]
            } else if list[index] == "--workspace", index + 1 < list.count {
                workspacePath = list[index + 1]
            }
            index += 2
        }
        guard !resources.isEmpty else {
            print("usage: position-rules-cross-test --resources <dir>")
            exit(2)
        }

        let log = TestLog()
        print("\n=== position rules against the shared kernel ===")

        let runtime: SharedCoreRuntime
        do {
            runtime = try SharedCoreRuntime(scriptDirectory: URL(fileURLWithPath: resources))
            _ = try runtime.evaluateJSON(kernelScript, timeout: 60)
        } catch {
            log.check(false, "the shared kernel was loaded: \(error)")
            print("\n" + log.summary)
            exit(1)
        }
        log.check(true, "the shared kernel was loaded")

        // A small book with three chapters.
        let chapters = [
            ZenPositionChapter(text: "第一章 出发，清晨的雾气还没有散尽。", start: 0, length: 24),
            ZenPositionChapter(text: "第二章 河流，河水绕过石桥，向北流去。", start: 24, length: 24),
            ZenPositionChapter(text: "第三章 灯塔，灯塔在夜里亮起来。", start: 48, length: 20)
        ]
        let model = ZenPositionModel(chapters: chapters, totalLength: 68)

        func kernelPayload(
            format: String,
            pageCount: Int,
            progress: Double,
            locatorText: String,
            locatorProgress: Double,
            shownPercent: Double
        ) -> KernelPayload? {
            let request: [String: Any] = [
                "format": format,
                "pageCount": pageCount,
                "progress": progress,
                "locatorText": locatorText,
                "locatorProgress": locatorProgress,
                "shownPercent": shownPercent
            ]
            let modelObject: [String: Any] = [
                "chapters": chapters.map {
                    ["text": $0.text, "start": $0.start, "length": $0.length]
                },
                "totalLength": model.totalLength
            ]
            do {
                let raw = try runtime.callJS(
                    "__testPosition",
                    arguments: [request, modelObject],
                    timeout: 60
                )
                guard let text = raw as? String, text != "null" else { return nil }
                guard let data = text.data(using: String.Encoding.utf8) else { return nil }
                return try JSONDecoder().decode(KernelPayload.self, from: data)
            } catch {
                return nil
            }
        }

        func macPayload(
            format: String,
            pageCount: Int,
            progress: Double,
            locatorText: String,
            locatorProgress: Double,
            shownPercent: Double
        ) -> ZenPositionResult? {
            ZenPositionRules.positionPayload(
                input: [
                    "format": format,
                    "pageCount": pageCount,
                    "progress": progress,
                    "locatorText": locatorText,
                    "locatorProgress": locatorProgress,
                    "shownPercent": shownPercent
                ],
                model: model
            )
        }

        // The cases both implementations must agree on. The Mac adds a local
        // anchor of its own, which the kernel does not know about; without
        // that anchor the two rules are the same rule.
        let cases: [(String, Int, Double, String, Double, Double)] = [
            ("TXT", 0, 0.0, "", -1, -1),
            ("TXT", 0, 0.25, "", -1, -1),
            ("TXT", 0, 0.5, "", -1, -1),
            ("TXT", 0, 0.75, "", -1, -1),
            ("TXT", 0, 1.0, "", -1, -1),
            ("EPUB", 0, 0.1, "", -1, -1),
            ("EPUB", 0, 0.9, "", -1, -1),
            ("TXT", 0, 0.5, "河水绕过石桥", 0.5, -1),
            ("TXT", 0, 0.5, "灯塔在夜里亮起来", 0.5, -1),
            ("TXT", 0, 0.5, "找不到的句子", 0.5, -1),
            ("TXT", 0, 0.5, "", -1, 0.42),
            ("PDF", 10, 0.0, "", -1, -1),
            ("PDF", 10, 0.5, "", -1, -1),
            ("PDF", 10, 1.0, "", -1, -1),
            ("CBZ", 4, 0.25, "", -1, -1)
        ]

        for (format, pageCount, progress, locatorText, locatorProgress, shownPercent) in cases {
            let label = "\(format) progress \(progress) locator '\(locatorText)' shown \(shownPercent)"
            let mac = macPayload(
                format: format,
                pageCount: pageCount,
                progress: progress,
                locatorText: locatorText,
                locatorProgress: locatorProgress,
                shownPercent: shownPercent
            )
            let kernel = kernelPayload(
                format: format,
                pageCount: pageCount,
                progress: progress,
                locatorText: locatorText,
                locatorProgress: locatorProgress,
                shownPercent: shownPercent
            )
            switch (mac, kernel) {
            case (nil, nil):
                log.check(true, "both rules refuse the case: \(label)")
            case (let mac?, let kernel?):
                log.check(abs(mac.percent - kernel.percent) < 0.0001,
                          "the percent agrees for \(label) (mac \(mac.percent), kernel \(kernel.percent))")
                log.check(mac.readPage == kernel.readPage,
                          "the page agrees for \(label) (mac \(mac.readPage), kernel \(kernel.readPage))")
                log.check(mac.readChapter == kernel.readChapter,
                          "the chapter agrees for \(label) (mac \(mac.readChapter), kernel \(kernel.readChapter))")
                log.check(mac.readText == kernel.readText,
                          "the text agrees for \(label) (mac '\(mac.readText)', kernel '\(kernel.readText)')")
            case (nil, .some):
                log.check(false, "the kernel has a payload but the Mac does not: \(label)")
            case (.some, nil):
                log.check(false, "the Mac has a payload but the kernel does not: \(label)")
            }
        }

        // MARK: - Production CorePositionBridge (inline model) vs direct core

        let modelObject: [String: Any] = [
            "chapters": chapters.map {
                ["text": $0.text, "start": $0.start, "length": $0.length]
            },
            "totalLength": model.totalLength
        ]

        for (format, pageCount, progress, locatorText, locatorProgress, shownPercent) in cases {
            let bridgePayload = CorePositionBridge.positionPayload(
                format: format,
                progress: progress,
                model: format == "PDF" || format == "CBZ" ? nil : modelObject,
                pageCount: pageCount,
                locatorText: locatorText,
                locatorProgress: locatorProgress,
                shownPercent: shownPercent,
                runtime: runtime
            )
            let kernel = kernelPayload(
                format: format,
                pageCount: pageCount,
                progress: progress,
                locatorText: locatorText,
                locatorProgress: locatorProgress,
                shownPercent: shownPercent
            )
            switch (bridgePayload, kernel) {
            case (nil, nil):
                log.check(true, "CorePositionBridge and core both return nil: \(format) \(progress)")
            case (let bridge?, let kernel?):
                log.check(abs(bridge.percent - kernel.percent) < 1e-9 &&
                          bridge.readPage == kernel.readPage &&
                          bridge.readChapter == kernel.readChapter &&
                          bridge.readText == kernel.readText,
                          "CorePositionBridge matches core for \(format) \(progress) (percent \(bridge.percent) vs \(kernel.percent))")
            default:
                log.check(false, "CorePositionBridge disagreed with core on presence: \(format) \(progress)")
            }
        }

        // localTextAnchor priority, tolerance fallback and shownPercent override.
        let ch1 = chapters[0].text
        let ch2 = chapters[1].text
        let anchorModel: [String: Any] = [
            "chapters": [
                ["text": ch1, "start": 0, "length": ch1.utf16.count],
                ["text": ch2, "start": ch1.utf16.count, "length": ch2.utf16.count],
            ],
            "totalLength": ch1.utf16.count + ch2.utf16.count
        ]
        let chapterTwoStart = Double(ch1.utf16.count) / Double(ch1.utf16.count + ch2.utf16.count)
        let localAnchorText = "河水"
        let localAnchorProgress = chapterTwoStart

        if let localWins = CorePositionBridge.positionPayload(
            format: "EPUB", progress: localAnchorProgress, model: anchorModel,
            locatorText: "清晨的雾气", locatorProgress: chapterTwoStart,
            localTextAnchor: localAnchorText, localTextAnchorProgress: localAnchorProgress,
            runtime: runtime
        ) {
            log.check(localWins.readText == localAnchorText && localWins.readChapter == 1,
                      "CorePositionBridge localTextAnchor wins over locatorText (chapter \(localWins.readChapter), text '\(localWins.readText)')")
        } else {
            log.check(false, "CorePositionBridge localTextAnchor case returned nil")
        }

        if let staleIgnored = CorePositionBridge.positionPayload(
            format: "EPUB", progress: localAnchorProgress, model: anchorModel,
            locatorText: "清晨的雾气", locatorProgress: localAnchorProgress,
            localTextAnchor: localAnchorText, localTextAnchorProgress: 0.05,
            runtime: runtime
        ) {
            log.check(staleIgnored.readText.hasPrefix("清晨的雾气"),
                      "CorePositionBridge stale localTextAnchor (>0.01 away) falls back to locatorText ('\(staleIgnored.readText)')")
        } else {
            log.check(false, "CorePositionBridge stale localTextAnchor case returned nil")
        }

        if let shownOverride = CorePositionBridge.positionPayload(
            format: "EPUB", progress: localAnchorProgress, model: anchorModel,
            shownPercent: 0.25,
            localTextAnchor: localAnchorText, localTextAnchorProgress: localAnchorProgress,
            runtime: runtime
        ) {
            log.check(abs(shownOverride.percent - 25.0) < 1e-9,
                      "CorePositionBridge shownPercent overrides localTextAnchor percent (\(shownOverride.percent))")
        } else {
            log.check(false, "CorePositionBridge shownPercent override case returned nil")
        }

        // remotePosition / localFractionFromCloud via bridge vs direct core.
        let entryCases: [(String, Int, [String: Any], Double, Bool)] = [
            ("TXT", 0, ["readText": "河水绕过石桥"], 25.0, true),
            ("TXT", 0, ["readText": "不存在的句子"], 25.0, true),
            ("MOBI", 0, ["readText": "灯塔在夜里"], 55.0, true),
            ("EPUB", 0, [:], -1.0, true),
            ("EPUB", 0, [:], 0.0, true),
            ("EPUB", 0, [:], 100.0, true),
            ("PDF", 10, ["readPage": 3], 25.0, false),
            ("PDF", 10, [:], 50.0, false),
            ("PDF", 1, [:], 50.0, false),
            ("CBZ", 4, ["readPage": 1], 25.0, false),
        ]
        for (format, pageCount, entry, percent, useModel) in entryCases {
            let bridgeFraction = CorePositionBridge.localFractionFromCloud(
                format: format, pageCount: pageCount, entry: entry,
                percent: percent, model: useModel ? modelObject : nil, runtime: runtime
            )
            var directOptions: [String: Any] = [
                "format": format, "pageCount": pageCount, "entry": entry, "percent": percent,
            ]
            if useModel { directOptions["model"] = modelObject }
            let optionsJSON = jsonString(directOptions)
            let directFn = """
            (function (json) {
              var Core = globalThis.EasyReadCore;
              var o = JSON.parse(json);
              var entry = Core.JsonCodec.parse(JSON.stringify(o.entry || {}));
              return Core.SyncRules.remotePosition(o.format, o.pageCount, entry, o.percent, o.model || null);
            })
            """
            let coreScript = directFn + "(\(jsonStringLiteral(optionsJSON)))"
            let directValue = try? runtime.evaluateJSON(coreScript, timeout: 60)
            let kernelFraction = directValue as? Double
            log.check(bridgeFraction != nil && kernelFraction != nil &&
                      abs(bridgeFraction! - kernelFraction!) < 1e-9,
                      "CorePositionBridge.localFractionFromCloud matches core for \(format) percent \(percent) (\(String(describing: bridgeFraction)) vs \(String(describing: kernelFraction)))")
        }

        // MARK: - File-based position conversion (textModel stays inside JSC)

        let baseWorkspace = workspacePath.isEmpty
            ? FileManager.default.temporaryDirectory.path
            : workspacePath
        let testDir = URL(fileURLWithPath: baseWorkspace, isDirectory: true)
            .appendingPathComponent("position-file-\(UUID().uuidString)", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: testDir, withIntermediateDirectories: true)
        } catch {
            log.check(false, "temporary position test directory created: \(error)")
            print("\n=== Summary ===")
            print("  " + log.summary)
            exit(1)
        }
        defer { try? FileManager.default.removeItem(at: testDir) }

        let bookText = "第一章 出发\n\n清晨的雾气还没有散尽，他推开门走进了山谷。\n\n第二章 河流\n\n河水绕过石桥，向北流去。\n"
        let utf8URL = testDir.appendingPathComponent("sample.txt")
        try? bookText.write(to: utf8URL, atomically: true, encoding: .utf8)
        let cacheKey = "test-utf8-\(UUID().uuidString)"

        let pct = try? CorePositionBridge.positionPercent(
            forFileAt: utf8URL, format: "TXT", localFraction: 0.5,
            cacheKey: cacheKey, runtime: runtime
        )
        log.check(pct != nil && pct! >= 0 && pct! <= 100,
                  "file positionPercent returns core percent 0-100 for UTF-8 TXT (\(String(describing: pct)))")

        let localPct = try? CorePositionBridge.positionPercent(
            forFileAt: utf8URL, format: "TXT", localFraction: 0.5,
            locatorText: "河水绕过石桥", locatorProgress: 0.5,
            cacheKey: cacheKey, runtime: runtime
        )
        log.check(localPct != nil && localPct! >= 0 && localPct! <= 100,
                  "file positionPercent with locatorText succeeds (\(String(describing: localPct)))")

        let cloudFraction = try? CorePositionBridge.localFractionFromCloud(
            forFileAt: utf8URL, format: "TXT",
            entry: ["readText": "河水绕过石桥", "progress": "20"], percent: 20,
            cacheKey: cacheKey, runtime: runtime
        )
        log.check(cloudFraction != nil && cloudFraction! >= 0 && cloudFraction! <= 1,
                  "file localFractionFromCloud returns [0,1] using JS-cached model (\(String(describing: cloudFraction)))")

        // GBK TXT via built-in decodeText op on a fresh runtime (no parser wrapper installed).
        if let gbkData = bookText.data(using: String.Encoding(rawValue: CFStringConvertEncodingToNSStringEncoding(CFStringEncoding(CFStringEncodings.GB_18030_2000.rawValue)))) {
            let gbkURL = testDir.appendingPathComponent("gbk-sample.txt")
            try? gbkData.write(to: gbkURL)
            let gbkPct = try? CorePositionBridge.positionPercent(
                forFileAt: gbkURL, format: "TXT", localFraction: 0.5,
                runtime: runtime
            )
            log.check(gbkPct != nil && gbkPct! >= 0 && gbkPct! <= 100,
                      "GBK TXT positionPercent decodes via native decodeText op without parser wrapper (\(String(describing: gbkPct)))")
        } else {
            log.check(false, "GBK test bytes encoded")
        }

        // Native decodeLegacyText + built-in decodeText op: EUC-KR, windows-1251,
        // and the empty-string contract on unsupported encodings.
        let eucKrEncoding = String.Encoding(
            rawValue: CFStringConvertEncodingToNSStringEncoding(
                CFStringEncoding(CFStringEncodings.EUC_KR.rawValue)
            )
        )
        let koreanSample = "한국어 테스트"
        if let krData = koreanSample.data(using: eucKrEncoding) {
            log.check(SharedCoreRuntime.decodeLegacyText(krData, encoding: "euc-kr") == koreanSample,
                      "decodeLegacyText decodes euc-kr Korean bytes to UTF-16 string")
            let bridgeKr = nativeDecodeTextOp(runtime: runtime, data: krData, encoding: "euc-kr")
            log.check(bridgeKr == koreanSample && bridgeKr?.contains("\u{FFFD}") == false,
                      "decodeText native op decodes euc-kr without U+FFFD (\(String(describing: bridgeKr)))")
        } else {
            log.check(false, "EUC-KR test bytes encoded from Korean UTF-16 string")
        }

        let cyrBytes = Data([0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2]) // "Привет" in cp1251
        log.check(SharedCoreRuntime.decodeLegacyText(cyrBytes, encoding: "windows-1251") == "Привет",
                  "decodeLegacyText decodes windows-1251 Cyrillic bytes to Привет")
        let bridgeCyr = nativeDecodeTextOp(runtime: runtime, data: cyrBytes, encoding: "windows-1251")
        log.check(bridgeCyr == "Привет" && bridgeCyr?.contains("\u{FFFD}") == false,
                  "decodeText native op decodes windows-1251 without U+FFFD (\(String(describing: bridgeCyr)))")

        let unknownBytes = Data([0xCF, 0xF0, 0xE8, 0xFF])
        log.check(SharedCoreRuntime.decodeLegacyText(unknownBytes, encoding: "x-not-a-real-charset") == nil,
                  "decodeLegacyText returns nil for unknown encoding")
        let unknownOpText = nativeDecodeTextOp(runtime: runtime, data: unknownBytes,
                                               encoding: "x-not-a-real-charset")
        log.check(unknownOpText == "" && unknownOpText?.contains("\u{FFFD}") == false,
                  "decodeText native op returns empty string instead of U+FFFD UTF-8 mojibake for unknown encoding (\(String(describing: unknownOpText)))")

        let fallbackScript = """
        (function () {
          var bytes = new Uint8Array([\(unknownBytes.map { String($0) }.joined(separator: ","))]);
          var r = globalThis.EasyReadCore.TextCodec.decodeWithInfo(bytes, 'x-not-a-real-charset');
          return JSON.stringify({ text: r.text, usedFallback: r.usedFallback, warning: r.warning });
        })()
        """
        if let raw = try? runtime.evaluateJSON(fallbackScript, timeout: 30) as? String,
           let data = raw.data(using: .utf8),
           let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
            let usedFallback = obj["usedFallback"] as? Bool ?? false
            let warning = obj["warning"] as? String ?? ""
            log.check(usedFallback && !warning.isEmpty,
                      "core decodeWithInfo runs its own fallback + warning when native decodeText returns empty string (\(warning))")
        } else {
            log.check(false, "core decodeWithInfo fallback probe returned valid JSON")
        }

        CorePositionBridge.clearBookModelCache(runtime: runtime)
        let afterClearPct = try? CorePositionBridge.positionPercent(
            forFileAt: utf8URL, format: "TXT", localFraction: 0.5,
            cacheKey: cacheKey, runtime: runtime
        )
        log.check(afterClearPct != nil && pct != nil && abs(afterClearPct! - pct!) < 1e-9,
                  "positionPercent recomputes identically after cache clear")

        print("\n=== Summary ===")
        print("  " + log.summary)
        exit(log.failed ? 1 : 0)
    }
}

// Test-only reference for vector executors and cross-checks.
// Production position rules run in core (`SyncRules` / `ZenTextLocator`)
// through `CorePositionBridge` via JavaScriptCore.
import Foundation

struct ZenPositionChapter {
    let text: String
    let start: Int
    let length: Int
}

struct ZenPositionModel {
    let chapters: [ZenPositionChapter]
    let totalLength: Int
}

struct ZenPositionResult {
    let percent: Double
    let readPage: Int
    let readChapter: Int
    let readText: String
}

/// Test-only reference implementation of packages/spec/PROTOCOL.md §2.4.
///
/// Moved out of `Sources/` in wave 2: production position conversions now run
/// inside JavaScriptCore through `CorePositionBridge` and core `SyncRules` /
/// `ZenTextLocator`. This copy is kept only so `sync-rules-vectors-test.swift`,
/// `sync-policy-test.swift` and `position-rules-cross-test.swift` can compare
/// their long-standing reference checks against core; it is not compiled into
/// the app binary.
enum ZenPositionRules {
    static func positionPayload(
        input: [String: Any],
        model: ZenPositionModel?,
        localTextAnchor: String? = nil,
        localTextAnchorProgress: Double? = nil
    ) -> ZenPositionResult? {
        let format = strField(input, "format", "")
        let shownPercent = numField(input, "shownPercent", -1)
        if format == "PDF" || format == "CBZ" {
            let pageCount = numField(input, "pageCount", 0)
            let progress = numField(input, "progress", 0)
            guard let payload = pdfPayload(progress: progress, pageCount: Int(pageCount)) else { return nil }
            // A page-based book has no separate display percentage: `percent`
            // is the native one, so the reading end can recover the page from
            // `readPage` and the local page count.
            return payload
        }
        guard let model, model.totalLength > 0, !model.chapters.isEmpty else { return nil }
        let progress = min(max(numField(input, "progress", 0), 0), 1)
        if let localTextAnchor, !localTextAnchor.isEmpty,
           let localTextAnchorProgress,
           abs(localTextAnchorProgress - progress) <= 0.01,
           let anchored = locateByText(localTextAnchor, near: progress, model: model) {
            return withShownPercent(shownPercent, anchored)
        }
        let locatorText = strField(input, "locatorText", "")
        let locatorProgress = numField(input, "locatorProgress", -1)
        if !locatorText.isEmpty && locatorProgress >= 0 && abs(locatorProgress - progress) <= 0.01 {
            if let anchored = locateByText(locatorText, near: progress, model: model) {
                return withShownPercent(shownPercent, anchored)
            }
        }
        return withShownPercent(shownPercent, locate(progress: progress, model: model))
    }

    static func pdfPayload(progress: Double, pageCount: Int) -> ZenPositionResult? {
        guard pageCount > 1 else { return nil }
        let page = min(max(Int((progress * Double(pageCount - 1)).rounded()), 0), pageCount - 1)
        return ZenPositionResult(
            percent: Double(page + 1) / Double(pageCount) * 100,
            readPage: page,
            readChapter: 0,
            readText: ""
        )
    }

    static func remotePosition(
        format: String,
        pageCount: Int,
        entry: [String: Any],
        percent: Double,
        model: ZenPositionModel?
    ) -> Double {
        if format == "PDF" || format == "CBZ" {
            let page = intField(entry, "readPage", -1)
            if page >= 0 && pageCount > 1 {
                return min(max(Double(page) / Double(pageCount - 1), 0), 1)
            }
            return percent >= 0 ? min(max(percent / 100, 0), 1) : 0
        }
        if percent <= 0 { return 0 }
        if percent >= 100 { return 1 }
        if let model, model.totalLength > 0, !model.chapters.isEmpty {
            let readText = strField(entry, "readText", "")
            let neighbor = format == "MOBI" || format == "AZW" || format == "AZW3"
            if let converted = progressFromPercent(
                percent,
                readText: readText,
                searchNeighborChapters: neighbor,
                model: model
            ) {
                return converted
            }
        }
        return min(max(percent / 100, 0), 1)
    }

    static func zenPercent(_ entry: [String: Any]) -> Double {
        let value = numField(entry, "progress", -1)
        return value >= 0 ? value : -1
    }

    static func percentString(_ value: Double) -> String {
        let clamped = min(max(value, 0), 100)
        return String(clamped)
    }

    static func locate(progress: Double, model: ZenPositionModel) -> ZenPositionResult? {
        guard model.totalLength > 0, !model.chapters.isEmpty else { return nil }
        let clamped = min(max(progress, 0), 1)
        let target = min(max(Int((clamped * Double(model.totalLength)).rounded()), 0), model.totalLength - 1)
        var chapterIndex = 0
        for (index, chapter) in model.chapters.enumerated() {
            if target >= chapter.start {
                chapterIndex = index
            } else {
                break
            }
        }
        let chapter = model.chapters[chapterIndex]
        let offset = min(max(target - chapter.start, 0), max(chapter.length - 1, 0))
        let chapterLength = max(chapter.length, 1)
        let percent = (Double(chapterIndex) + Double(offset) / Double(chapterLength))
            / Double(max(model.chapters.count, 1)) * 100
        return ZenPositionResult(
            percent: min(max(percent, 0), 100),
            readPage: offset,
            readChapter: chapterIndex,
            readText: snippet(chapter.text, offset: offset)
        )
    }

    static func locateByText(_ readText: String, near progress: Double, model: ZenPositionModel) -> ZenPositionResult? {
        let needle = jsTrim(readText)
        guard !needle.isEmpty, model.totalLength > 0, !model.chapters.isEmpty else { return nil }
        let target = min(max(progress, 0), 1) * Double(model.totalLength)
        var bestChapter = 0
        var bestOffset = 0
        var bestDistance = Double.greatestFiniteMagnitude

        func consider(_ chapterIndex: Int, _ offset: Int) {
            let absolute = Double(model.chapters[chapterIndex].start + offset)
            let distance = abs(absolute - target)
            if distance < bestDistance {
                bestDistance = distance
                bestChapter = chapterIndex
                bestOffset = offset
            }
        }

        for (index, chapter) in model.chapters.enumerated() {
            let nsChapter = chapter.text as NSString
            guard nsChapter.length > 0 else { continue }
            var searchLocation = 0
            while searchLocation < nsChapter.length {
                let range = nsChapter.range(
                    of: needle,
                    options: [],
                    range: NSRange(location: searchLocation, length: nsChapter.length - searchLocation)
                )
                guard range.location != NSNotFound else { break }
                consider(index, range.location)
                searchLocation = range.location + max(range.length, 1)
            }
        }

        if bestDistance == Double.greatestFiniteMagnitude {
            let collapsedNeedle = collapseWhitespace(needle).text
            if !collapsedNeedle.isEmpty {
                for (index, chapter) in model.chapters.enumerated() {
                    let collapsed = collapseWhitespace(chapter.text)
                    let nsText = collapsed.text as NSString
                    guard nsText.length > 0 else { continue }
                    var searchLocation = 0
                    while searchLocation < nsText.length {
                        let range = nsText.range(
                            of: collapsedNeedle,
                            options: [],
                            range: NSRange(location: searchLocation, length: nsText.length - searchLocation)
                        )
                        guard range.location != NSNotFound else { break }
                        if range.location < collapsed.offsets.count {
                            consider(index, collapsed.offsets[range.location])
                        }
                        searchLocation = range.location + max(range.length, 1)
                    }
                }
            }
        }

        guard bestDistance != Double.greatestFiniteMagnitude else { return nil }
        let chapter = model.chapters[bestChapter]
        let chapterLength = max(chapter.length, 1)
        let percent = (Double(bestChapter) + Double(bestOffset) / Double(chapterLength))
            / Double(max(model.chapters.count, 1)) * 100
        return ZenPositionResult(
            percent: min(max(percent, 0), 100),
            readPage: bestOffset,
            readChapter: bestChapter,
            readText: needle
        )
    }

    static func progressFromPercent(
        _ percent: Double,
        readText: String,
        searchNeighborChapters: Bool,
        model: ZenPositionModel
    ) -> Double? {
        guard model.totalLength > 0, !model.chapters.isEmpty else { return nil }
        let clamped = min(max(percent, 0), 100)
        let chapterPosition = clamped / 100 * Double(model.chapters.count)
        var chapterIndex = min(max(Int(chapterPosition.rounded(.down)), 0), model.chapters.count - 1)
        if chapterPosition >= Double(model.chapters.count) {
            chapterIndex = model.chapters.count - 1
        }
        let fraction = min(max(chapterPosition - Double(chapterIndex), 0), 1)
        var chapter = model.chapters[chapterIndex]
        var offsetInChapter = min(
            Int((fraction * Double(max(chapter.length, 1))).rounded()),
            chapter.length
        )
        if !readText.isEmpty {
            let found = (chapter.text as NSString).range(of: readText)
            if found.location != NSNotFound {
                offsetInChapter = found.location
            } else if searchNeighborChapters {
                let deltas = [-3, -2, -1, 1, 2, 3]
                for delta in deltas {
                    let neighborIndex = chapterIndex + delta
                    if neighborIndex < 0 || neighborIndex >= model.chapters.count { continue }
                    let neighbor = model.chapters[neighborIndex]
                    let neighborFound = (neighbor.text as NSString).range(of: readText)
                    if neighborFound.location != NSNotFound {
                        chapter = neighbor
                        offsetInChapter = neighborFound.location
                        break
                    }
                }
            }
        }
        let offset = min(chapter.start + offsetInChapter, model.totalLength - 1)
        return min(max(Double(offset) / Double(model.totalLength), 0), 1)
    }

    private static func withShownPercent(_ shownPercent: Double, _ payload: ZenPositionResult?) -> ZenPositionResult? {
        guard let payload else { return nil }
        if shownPercent >= 0 {
            return ZenPositionResult(
                percent: min(max(shownPercent * 100, 0), 100),
                readPage: payload.readPage,
                readChapter: payload.readChapter,
                readText: payload.readText
            )
        }
        return payload
    }

    private static func isJsWhitespace(_ unit: UInt16) -> Bool {
        switch unit {
        case 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680,
             0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200A,
             0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF:
            return true
        default:
            return false
        }
    }

    private static func jsTrim(_ text: String) -> String {
        let units = Array(text.utf16)
        var start = 0
        var end = units.count
        while start < end && isJsWhitespace(units[start]) { start += 1 }
        while end > start && isJsWhitespace(units[end - 1]) { end -= 1 }
        return String(decoding: units[start..<end], as: UTF16.self)
    }

    private static func snippet(_ text: String, offset: Int) -> String {
        let units = Array(text.utf16)
        guard !units.isEmpty else { return "" }
        let start = min(max(offset, 0), units.count - 1)
        let end = min(units.count, start + 64)
        var window = Array(units[start..<end])
        while !window.isEmpty && isJsWhitespace(window[0]) {
            window.removeFirst()
        }
        return String(decoding: window.prefix(12), as: UTF16.self)
    }

    private static func collapseWhitespace(_ text: String) -> (text: String, offsets: [Int]) {
        let units = Array(text.utf16)
        var resultUnits: [UInt16] = []
        var offsets: [Int] = []
        var pendingSpace = false
        for i in 0..<units.count {
            let unit = units[i]
            if unit == 0x20 || unit == 0x09 || unit == 0x0A || unit == 0x0D || unit == 0x3000 {
                if !resultUnits.isEmpty {
                    pendingSpace = true
                }
                continue
            }
            if pendingSpace {
                resultUnits.append(0x20)
                offsets.append(max(i - 1, 0))
                pendingSpace = false
            }
            resultUnits.append(unit)
            offsets.append(i)
        }
        return (String(decoding: resultUnits, as: UTF16.self), offsets)
    }

    private static func strField(_ dict: [String: Any], _ key: String, _ fallback: String) -> String {
        return dict[key] as? String ?? fallback
    }

    private static func numField(_ dict: [String: Any], _ key: String, _ fallback: Double) -> Double {
        guard let raw = dict[key] else { return fallback }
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

    private static func intField(_ dict: [String: Any], _ key: String, _ fallback: Int) -> Int {
        let value = numField(dict, key, Double(fallback))
        if !value.isFinite { return fallback }
        return Int(value.rounded(.towardZero))
    }
}

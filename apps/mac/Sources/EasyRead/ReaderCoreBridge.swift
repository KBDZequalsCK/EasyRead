import Foundation

/// A reading-position payload returned by core `SyncRules` / `ZenTextLocator`.
struct CorePositionPayload {
    let percent: Double
    let readPage: Int
    let readChapter: Int
    let readText: String
}

enum CoreBridgeError: Error, LocalizedError {
    case invalidArguments
    case invalidResponse(String)
    case positionUnavailable(String)

    var errorDescription: String? {
        switch self {
        case .invalidArguments:
            return "Could not encode bridge arguments as JSON."
        case .invalidResponse(let detail):
            return "The shared core bridge returned an invalid response: \(detail)"
        case .positionUnavailable(let detail):
            return detail
        }
    }
}

private func encodeBridgeJSON(_ object: Any) throws -> String {
    guard JSONSerialization.isValidJSONObject(object),
          let data = try? JSONSerialization.data(withJSONObject: object, options: []),
          let text = String(data: data, encoding: .utf8) else {
        throw CoreBridgeError.invalidArguments
    }
    return text
}

/// Position conversions backed by core `SyncRules` and `ZenTextLocator` in JSC.
///
/// Full-book text models are built by core in JavaScript and cached there by a
/// small bounded LRU; Swift only ever receives the resulting numbers/payloads.
enum CorePositionBridge {
    private struct PayloadEnvelope: Decodable {
        let percent: Double?
    }

    private struct FractionEnvelope: Decodable {
        let fraction: Double
    }

    private struct PayloadDTO: Decodable {
        let percent: Double
        let readPage: Int
        let readChapter: Int
        let readText: String
    }

    /// Computes a Zen position payload from an explicit core-shaped text model
    /// (`{"chapters": [{"text","start","length"}], "totalLength": Int}`), or nil
    /// model for PDF/CBZ page math. Used by vector and cross-implementation tests.
    static func positionPayload(
        format: String,
        progress: Double,
        model: [String: Any]?,
        pageCount: Int = 0,
        locatorText: String = "",
        locatorProgress: Double = -1,
        shownPercent: Double = -1,
        localTextAnchor: String? = nil,
        localTextAnchorProgress: Double? = nil,
        runtime: SharedCoreRuntime = .shared
    ) -> CorePositionPayload? {
        var options: [String: Any] = [
            "format": format,
            "progress": progress,
            "pageCount": pageCount,
            "locatorText": locatorText,
            "locatorProgress": locatorProgress,
            "shownPercent": shownPercent,
            "localTextAnchor": localTextAnchor ?? "",
            "localTextAnchorProgress": localTextAnchorProgress ?? -1,
        ]
        if let model { options["model"] = model }
        guard let json = try? encodeBridgeJSON(options),
              let raw = try? runtime.callJS("__macPositionPayloadFromModel",
                                            arguments: [json], timeout: 60) as? String,
              raw != "null",
              let data = raw.data(using: .utf8),
              let dto = try? JSONDecoder().decode(PayloadDTO.self, from: data) else {
            return nil
        }
        return CorePositionPayload(
            percent: dto.percent,
            readPage: dto.readPage,
            readChapter: dto.readChapter,
            readText: dto.readText
        )
    }

    /// Converts a cloud entry position into a local fraction in [0, 1] via
    /// `localFractionFromCloud` (`SyncRules.remotePosition`) in core.
    static func localFractionFromCloud(
        format: String,
        pageCount: Int,
        entry: [String: Any],
        percent: Double? = nil,
        model: [String: Any]?,
        runtime: SharedCoreRuntime = .shared
    ) -> Double? {
        var options: [String: Any] = [
            "format": format,
            "pageCount": pageCount,
            "entry": entry,
        ]
        if let percent { options["percent"] = percent }
        if let model { options["model"] = model }
        guard let json = try? encodeBridgeJSON(options),
              let raw = try? runtime.callJS("__macLocalFractionFromModel",
                                            arguments: [json], timeout: 60) as? String,
              let data = raw.data(using: .utf8),
              let decoded = try? JSONDecoder().decode(FractionEnvelope.self, from: data) else {
            return nil
        }
        return decoded.fraction
    }

    /// Local reading fraction -> Zen `percent` (0–100) computed inside JSC with
    /// core's cached `TextModel` for the book file. Returns nil when core has no
    /// text model or (for PDF/CBZ) `pageCount <= 1`.
    static func positionPercent(
        forFileAt fileURL: URL,
        sourcePath: String? = nil,
        format: String,
        localFraction: Double,
        pageCount: Int = 0,
        shownPercent: Double = -1,
        locatorText: String = "",
        locatorProgress: Double = -1,
        localTextAnchor: String? = nil,
        localTextAnchorProgress: Double? = nil,
        cacheKey: String? = nil,
        timeout: TimeInterval = 120,
        runtime: SharedCoreRuntime = .shared
    ) throws -> Double? {
        let readPath = sourcePath ?? fileURL.path
        var options: [String: Any] = [
            "path": fileURL.path,
            "sourcePath": readPath,
            "format": format,
            "progress": localFraction,
            "pageCount": pageCount,
            "shownPercent": shownPercent,
            "locatorText": locatorText,
            "locatorProgress": locatorProgress,
            "localTextAnchor": localTextAnchor ?? "",
            "localTextAnchorProgress": localTextAnchorProgress ?? -1,
        ]
        if let cacheKey { options["cacheKey"] = cacheKey }
        let json = try encodeBridgeJSON(options)
        let scope = SharedCorePathScope(readPaths: [readPath], writePaths: [])
        let result = try runtime.callJS("__macPositionPercentForFile",
                                        arguments: [json], timeout: timeout, scope: scope)
        guard let raw = result as? String,
              let data = raw.data(using: .utf8),
              let envelope = try? JSONDecoder().decode(PayloadEnvelope.self, from: data) else {
            throw CoreBridgeError.invalidResponse("positionPercent")
        }
        return envelope.percent
    }

    /// Cloud percent (`progress` in `entry` or `percent`) -> local reading
    /// fraction in [0, 1] computed inside JSC via core `SyncRules.remotePosition`.
    static func localFractionFromCloud(
        forFileAt fileURL: URL,
        sourcePath: String? = nil,
        format: String,
        entry: [String: Any],
        percent: Double? = nil,
        pageCount: Int = 0,
        cacheKey: String? = nil,
        timeout: TimeInterval = 120,
        runtime: SharedCoreRuntime = .shared
    ) throws -> Double {
        let readPath = sourcePath ?? fileURL.path
        var options: [String: Any] = [
            "path": fileURL.path,
            "sourcePath": readPath,
            "format": format,
            "entry": entry,
            "pageCount": pageCount,
        ]
        if let percent { options["percent"] = percent }
        if let cacheKey { options["cacheKey"] = cacheKey }
        let json = try encodeBridgeJSON(options)
        let scope = SharedCorePathScope(readPaths: [readPath], writePaths: [])
        let result = try runtime.callJS("__macLocalFractionForFile",
                                        arguments: [json], timeout: timeout, scope: scope)
        guard let raw = result as? String,
              let data = raw.data(using: .utf8),
              let envelope = try? JSONDecoder().decode(FractionEnvelope.self, from: data) else {
            throw CoreBridgeError.invalidResponse("localFractionFromCloud")
        }
        return envelope.fraction
    }

    static func clearBookModelCache(runtime: SharedCoreRuntime = .shared) {
        _ = try? runtime.callJS("__macClearBookModelCache", arguments: [], timeout: 30)
    }
}

/// Thin Swift caller for core `HtmlSanitizer.sanitizeBody` + `wrapReaderHtml`
/// with the macOS reader CSP template. All sanitization and HTML wrapping runs
/// inside JSC; Swift only passes strings and receives the finished document.
enum ReaderDocumentBuilder {
    static func sanitizeBody(_ html: String, runtime: SharedCoreRuntime = .shared) throws -> String {
        let result = try runtime.callJS("__macSanitizeReaderBody", arguments: [html], timeout: 60)
        guard let clean = result as? String else {
            throw CoreBridgeError.invalidResponse("sanitizeBody")
        }
        return clean
    }

    static func wrapDocument(
        bodyHtml: String,
        styleCss: String,
        extraHeadHtml: String = "",
        publisherCSS: String = "",
        title: String = "",
        style: String = "raw",
        preserveComicPages: Bool = false,
        sanitizeBody: Bool = true,
        nonce: String? = nil,
        readerScript: String = "",
        extraScript: String = "",
        runtime: SharedCoreRuntime = .shared
    ) throws -> String {
        var options: [String: Any] = [
            "bodyHtml": bodyHtml,
            "styleCss": styleCss,
            "extraHeadHtml": extraHeadHtml,
            "publisherCSS": publisherCSS,
            "title": title,
            "style": style,
            "preserveComicPages": preserveComicPages,
            "sanitizeBody": sanitizeBody,
            "readerScript": readerScript,
            "extraScript": extraScript,
        ]
        if let nonce { options["nonce"] = nonce }
        let json = try encodeBridgeJSON(options)
        let result = try runtime.callJS("__macWrapReaderDocument",
                                        arguments: [json], timeout: 60)
        guard let document = result as? String else {
            throw CoreBridgeError.invalidResponse("wrapDocument")
        }
        return document
    }
}

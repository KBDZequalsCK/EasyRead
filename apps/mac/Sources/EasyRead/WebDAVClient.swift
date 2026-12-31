import Foundation

enum ZenReaderSyncError: LocalizedError {
    case invalidServer
    case insecureServer
    case missingCredentials
    case keychainReentryRequired
    case unauthorized
    case forbidden
    case notFound
    case conflict
    case preconditionFailed
    case http(Int)
    case network(String)
    case invalidSnapshot
    case snapshotMissing
    case keychain

    var errorDescription: String? {
        switch self {
        case .invalidServer:
            return L("WebDAV 服务器地址无效。请填写账号根目录，例如 https://dav.jianguoyun.com/dav/。",
                     "The WebDAV server address is invalid. Enter the account root, such as https://dav.jianguoyun.com/dav/.")
        case .insecureServer:
            return L("为了保护密码，只允许使用 https:// 地址（本机测试可用 localhost）。",
                     "For password safety, only https:// addresses are allowed (localhost is allowed for testing).")
        case .missingCredentials:
            return L("请先填写 WebDAV 账号和密码。", "Enter your WebDAV account and password first.")
        case .keychainReentryRequired:
            return L("这个版本需要再输入一次 WebDAV 密码（最后一次）。保存后会使用稳定的钥匙串标识，以后修改或重建 EasyRead 都不再需要重新输入。",
                     "This build needs your WebDAV password one last time. After saving, the keychain identity stays stable and later EasyRead rebuilds no longer ask for it.")
        case .unauthorized:
            return L("服务器拒绝登录。请确认账号和密码正确；部分服务商需要使用单独生成的「应用密码」而不是网页登录密码。",
                     "The server rejected the sign-in. Check the account and password; some providers require a generated app password instead of your website password.")
        case .forbidden:
            return L("这个账号没有访问该同步目录的权限。", "This account cannot access the sync folder.")
        case .notFound:
            return L("服务器上没有找到 WebDAV 同步文件夹，或当前账号无权访问。",
                     "The WebDAV sync folder was not found, or this account cannot access it.")
        case .conflict:
            return L("创建同步快照时发生冲突，请稍后重试。", "A conflict occurred while creating the snapshot. Try again shortly.")
        case .preconditionFailed:
            return L("云端清单已被其他设备更新（HTTP 412 条件请求未满足）。", "The cloud manifest changed on another device (HTTP 412 precondition failed).")
        case .http(let code):
            return L("WebDAV 服务器返回了 HTTP \(code)。", "The WebDAV server returned HTTP \(code).")
        case .network(let detail):
            return L("无法连接 WebDAV 服务器：\(detail)", "Could not reach the WebDAV server: \(detail)")
        case .invalidSnapshot:
            return L("服务器上的进度快照格式无法识别。为避免覆盖数据，本次同步已停止。",
                     "The progress snapshot on the server has an unknown format. Sync stopped to avoid overwriting data.")
        case .snapshotMissing:
            return L("服务器上没有找到可读的 readerzen.json 快照。",
                     "No readable readerzen.json snapshot was found on the server.")
        case .keychain:
            return L("无法把应用密码保存到系统钥匙串。", "The app password could not be saved to the macOS Keychain.")
        }
    }
}

final class WebDAVHrefParser: NSObject, XMLParserDelegate {
    private(set) var hrefs: [String] = []
    private var currentText = ""
    private var isInsideHref = false

    func parser(_ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?, attributes attributeDict: [String: String] = [:]) {
        let local = elementName.split(separator: ":").last.map(String.init) ?? elementName
        if local.lowercased() == "href" {
            isInsideHref = true
            currentText = ""
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if isInsideHref { currentText += string }
    }

    func parser(_ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?,
                qualifiedName qName: String?) {
        let local = elementName.split(separator: ":").last.map(String.init) ?? elementName
        guard local.lowercased() == "href" else { return }
        isInsideHref = false
        let value = currentText.trimmingCharacters(in: .whitespacesAndNewlines)
        if !value.isEmpty { hrefs.append(value) }
    }
}

/// Where inside the WebDAV account the sync data lives. EasyRead keeps its own
/// folder so it never assumes a ZenReader installation; the compatibility
/// folder is only used when the user explicitly wants to share data with
/// ZenReader on the phone.
enum ZenRemoteLayout: String, CaseIterable {
    case easyread
    case zenreader

    var folderPath: String {
        switch self {
        case .easyread: return "EasyRead"
        case .zenreader: return "ZenReader/v1"
        }
    }

    var shortTitle: String {
        switch self {
        case .easyread: return L("EasyRead（默认）", "EasyRead (Default)")
        case .zenreader: return L("ZenReader（兼容）", "ZenReader (Compatible)")
        }
    }

    var hint: String {
        switch self {
        case .easyread:
            return L(
                "在云端使用独立的 EasyRead 文件夹，不存在时首次同步会自动创建。切换只影响之后的同步，不会移动或删除另一个文件夹里的文件。",
                "Uses a separate EasyRead folder in the cloud and creates it automatically on the first sync. Switching only affects later syncs; files in the other folder are never moved or deleted."
            )
        case .zenreader:
            return L(
                "使用 ZenReader/v1 文件夹，与 iPhone 上的极简阅读同步书籍和进度。切换只影响之后的同步，不会移动或删除 EasyRead 文件夹里的文件。",
                "Uses the ZenReader/v1 folder to share books and positions with ZenReader on iPhone. Switching only affects later syncs; files in the EasyRead folder are never moved or deleted."
            )
        }
    }
}

/// The provider choice only supplies a server template, help text and password
/// guidance. Any standards-compliant WebDAV server can be used through the
/// custom option; sync itself always talks plain WebDAV.
enum ZenWebDAVProvider: String, CaseIterable {
    case jianguoyun
    case nextcloud
    case infinicloud
    case synology
    case custom

    var title: String {
        switch self {
        case .jianguoyun: return L("坚果云", "Jianguoyun")
        case .nextcloud: return "Nextcloud"
        case .infinicloud: return "InfiniCLOUD"
        case .synology: return L("群晖 Synology", "Synology")
        case .custom: return L("自定义 WebDAV", "Custom WebDAV")
        }
    }

    var serverPlaceholder: String {
        switch self {
        case .jianguoyun: return "https://dav.jianguoyun.com/dav/"
        case .nextcloud: return "https://cloud.example.com/remote.php/dav/files/yourname/"
        case .infinicloud: return "https://yourname.teracloud.jp/dav/"
        case .synology: return "https://nas.example.com:5006/"
        case .custom: return "https://dav.example.com/"
        }
    }

    var serverHint: String {
        switch self {
        case .jianguoyun:
            return L(
                "只填账号根目录 https://dav.jianguoyun.com/dav/；EasyRead 或 ZenReader/v1 会自动加在末尾。",
                "Enter only the account root https://dav.jianguoyun.com/dav/; EasyRead or ZenReader/v1 is appended automatically."
            )
        case .nextcloud:
            return L(
                "填 Nextcloud 的 WebDAV 根地址，通常包含 /remote.php/dav/files/用户名/；不要手动追加 EasyRead 或 ZenReader/v1。",
                "Enter the Nextcloud WebDAV root, usually /remote.php/dav/files/yourname/; do not append EasyRead or ZenReader/v1 yourself."
            )
        case .infinicloud:
            return L(
                "填 InfiniCLOUD 的 WebDAV 根地址 https://用户名.teracloud.jp/dav/；不要手动追加 EasyRead 或 ZenReader/v1。",
                "Enter the InfiniCLOUD WebDAV root https://yourname.teracloud.jp/dav/; do not append EasyRead or ZenReader/v1 yourself."
            )
        case .synology:
            return L(
                "填群晖 WebDAV 的根地址（例如 https://主机:5006/）；EasyRead 或 ZenReader/v1 会自动加在末尾。",
                "Enter the Synology WebDAV root (for example https://host:5006/); EasyRead or ZenReader/v1 is appended automatically."
            )
        case .custom:
            return L(
                "填服务商提供的 WebDAV 账号根地址；EasyRead 或 ZenReader/v1 会自动加在末尾，不要手动追加。",
                "Enter the WebDAV account root from your provider; EasyRead or ZenReader/v1 is appended automatically."
            )
        }
    }

    var passwordHint: String {
        switch self {
        case .jianguoyun:
            return L(
                "请在坚果云「账户信息 → 安全选项」中生成「第三方应用密码」，不要使用登录密码。",
                "Create an app password under Jianguoyun → Account Info → Security; do not use your login password."
            )
        case .nextcloud:
            return L(
                "请在 Nextcloud「设置 → 安全 → 应用密码」中生成应用密码，不要使用登录密码。",
                "Create an app password under Nextcloud → Settings → Security; do not use your login password."
            )
        case .infinicloud:
            return L(
                "请使用 InfiniCLOUD 账户设置里显示的 WebDAV 连接密码。",
                "Use the WebDAV connection password shown in your InfiniCLOUD account settings."
            )
        case .synology:
            return L(
                "请使用群晖账号密码；若开启了双重验证，请先在 DSM 中创建应用专用密码。",
                "Use your Synology account password; if two-factor authentication is enabled, create an app-specific password in DSM first."
            )
        case .custom:
            return L(
                "请填写服务商提供的 WebDAV 密码或应用密码。",
                "Enter the WebDAV or app password provided by your service."
            )
        }
    }

    static func inferred(from server: String) -> ZenWebDAVProvider {
        let lower = server.lowercased()
        if lower.contains("jianguoyun.com") { return .jianguoyun }
        if lower.contains("teracloud.jp") || lower.contains("infini.cloud") { return .infinicloud }
        if lower.contains("/remote.php/dav") || lower.contains("nextcloud") { return .nextcloud }
        if lower.contains("synology") || lower.contains(":5005") || lower.contains(":5006") {
            return .synology
        }
        if lower.contains("dav.jianguoyun") { return .jianguoyun }
        return .custom
    }
}

final class ZenReaderWebDAVClient {
    private let serverRootURL: URL
    private let rootURL: URL
    private let rootPath: String
    private let remoteFolderComponents: [String]
    private let username: String
    private let password: String
    private let session: URLSession

    init(serverURL: String, username: String, password: String, remoteFolder: String) throws {
        let trimmedUser = username.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedUser.isEmpty, !password.isEmpty else {
            throw ZenReaderSyncError.missingCredentials
        }

        var server = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !server.isEmpty else { throw ZenReaderSyncError.invalidServer }
        while server.hasSuffix("/") { server.removeLast() }
        guard var components = URLComponents(string: server),
              let scheme = components.scheme?.lowercased(),
              scheme == "https" || scheme == "http",
              let host = components.host, !host.isEmpty else {
            throw ZenReaderSyncError.invalidServer
        }
        let localHost = host.lowercased()
        if scheme == "http", localHost != "127.0.0.1", localHost != "localhost", localHost != "::1" {
            throw ZenReaderSyncError.insecureServer
        }

        var folder = remoteFolder.trimmingCharacters(in: .whitespacesAndNewlines)
        while folder.hasPrefix("/") { folder.removeFirst() }
        while folder.hasSuffix("/") { folder.removeLast() }
        let folderComponents = folder.split(separator: "/", omittingEmptySubsequences: false)
        guard !folderComponents.isEmpty,
              folderComponents.allSatisfy({ component in
                  !component.isEmpty && component != "." && component != ".."
              }) else {
            throw ZenReaderSyncError.invalidServer
        }

        let serverComponents = components
        guard let serverRoot = serverComponents.url else { throw ZenReaderSyncError.invalidServer }

        var path = components.path
        while path.hasSuffix("/") { path.removeLast() }
        path += "/" + folder
        path += "/"
        components.path = path
        components.query = nil
        components.fragment = nil
        guard let root = components.url else { throw ZenReaderSyncError.invalidServer }

        self.serverRootURL = serverRoot
        self.rootURL = root
        self.rootPath = path
        self.remoteFolderComponents = folderComponents.map(String.init)
        self.username = trimmedUser
        self.password = password

        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 30
        configuration.timeoutIntervalForResource = 900
        let appVersion = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "1.0"
        configuration.httpAdditionalHeaders = ["User-Agent": "EasyRead/\(appVersion)"]
        self.session = URLSession(configuration: configuration)
    }

    private func url(relativePath: String) -> URL {
        url(base: rootURL, relativePath: relativePath)
    }

    private func url(base: URL, relativePath: String) -> URL {
        var baseString = base.absoluteString
        if !baseString.hasSuffix("/") { baseString += "/" }
        return URL(string: baseString + relativePath) ?? base
    }

    private func request(relativePath: String, method: String) -> URLRequest {
        request(base: rootURL, relativePath: relativePath, method: method)
    }

    private func request(base: URL, relativePath: String, method: String) -> URLRequest {
        var request = URLRequest(url: url(base: base, relativePath: relativePath))
        request.httpMethod = method
        let token = Data("\(username):\(password)".utf8).base64EncodedString()
        request.setValue("Basic \(token)", forHTTPHeaderField: "Authorization")
        return request
    }

    private func perform(_ request: URLRequest, timeout: TimeInterval = 45) throws -> (Data, HTTPURLResponse) {
        do {
            return try performOnce(request, timeout: timeout)
        } catch {
            guard Self.isConnectionLoss(error) else { throw Self.networkError(error) }
            // Pooled keep-alive sockets are sometimes closed by the server
            // without a notice. One retry opens a fresh connection.
            do {
                return try performOnce(request, timeout: timeout)
            } catch {
                throw Self.networkError(error)
            }
        }
    }

    private func performOnce(_ request: URLRequest, timeout: TimeInterval) throws -> (Data, HTTPURLResponse) {
        let semaphore = DispatchSemaphore(value: 0)
        var resultData = Data()
        var resultResponse: HTTPURLResponse?
        var resultError: Error?
        let task = session.dataTask(with: request) { data, response, error in
            resultData = data ?? Data()
            resultResponse = response as? HTTPURLResponse
            resultError = error
            semaphore.signal()
        }
        task.resume()
        if semaphore.wait(timeout: .now() + timeout) == .timedOut {
            task.cancel()
            throw ZenReaderSyncError.network(L("请求超时", "The request timed out"))
        }
        if let resultError { throw resultError }
        guard let resultResponse else {
            throw ZenReaderSyncError.network(L("服务器没有返回有效响应", "The server returned no usable response"))
        }
        return (resultData, resultResponse)
    }

    private static func isConnectionLoss(_ error: Error) -> Bool {
        let nsError = error as NSError
        if nsError.domain == NSURLErrorDomain, nsError.code == NSURLErrorNetworkConnectionLost {
            return true
        }
        if let underlying = nsError.userInfo[NSUnderlyingErrorKey] as? NSError {
            return underlying.domain == NSURLErrorDomain
                && underlying.code == NSURLErrorNetworkConnectionLost
        }
        return false
    }

    private static func networkError(_ error: Error) -> Error {
        if error is ZenReaderSyncError { return error }
        return ZenReaderSyncError.network(error.localizedDescription)
    }

    private func validate(_ response: HTTPURLResponse, allowed: Set<Int>) throws {
        if allowed.contains(response.statusCode) { return }
        switch response.statusCode {
        case 401: throw ZenReaderSyncError.unauthorized
        case 403: throw ZenReaderSyncError.forbidden
        case 404: throw ZenReaderSyncError.notFound
        case 409: throw ZenReaderSyncError.conflict
        case 412: throw ZenReaderSyncError.preconditionFailed
        default: throw ZenReaderSyncError.http(response.statusCode)
        }
    }

    func snapshotNames() throws -> [String] {
        var request = request(relativePath: "snapshots/", method: "PROPFIND")
        request.setValue("1", forHTTPHeaderField: "Depth")
        request.setValue("application/xml; charset=utf-8", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data("""
        <?xml version="1.0" encoding="utf-8"?>
        <D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>
        """.utf8)
        let (data, response) = try perform(request)
        if response.statusCode == 404 { return [] }
        try validate(response, allowed: [200, 207])

        let hrefParser = WebDAVHrefParser()
        let parser = XMLParser(data: data)
        parser.delegate = hrefParser
        guard parser.parse() else { throw ZenReaderSyncError.invalidSnapshot }

        let parent = rootPath
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            + "/snapshots"
        var names: Set<String> = []
        for href in hrefParser.hrefs {
            let decoded = href.removingPercentEncoding ?? href
            let path: String
            if let url = URL(string: decoded) {
                path = url.path
            } else {
                path = decoded
            }
            let trimmed = path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            let components = trimmed.split(separator: "/").map(String.init)
            guard components.count >= 2 else { continue }
            let name = components[components.count - 1]
            let parentPath = components.dropLast().joined(separator: "/")
            guard parentPath == parent else { continue }
            guard ZenSnapshotRules.isValidSnapshotName(name) else { continue }
            names.insert(name)
        }
        return Array(names).sorted(by: >)
    }

    func snapshotData(named name: String) throws -> Data {
        let request = request(relativePath: "snapshots/\(name)/readerzen.json", method: "GET")
        let (data, response) = try perform(request)
        try validate(response, allowed: [200])
        return data
    }

    /// Fetches raw bytes for a GET below the layout root, returning HTTP status too.
    func getResource(relativePath: String, timeout: TimeInterval = 120) throws -> (data: Data, etag: String?, status: Int) {
        let request = request(relativePath: relativePath, method: "GET")
        let (data, response) = try perform(request, timeout: timeout)
        return (data, response.value(forHTTPHeaderField: "ETag"), response.statusCode)
    }

    /// Reads a JSON object plus its ETag and HTTP status. A 404 returns
    /// `(nil, etag, 404)`; other non-200 statuses throw via `validate`.
    func getJSONResource(relativePath: String) throws -> (object: [String: Any]?, etag: String?, status: Int) {
        let (data, etag, status) = try getResource(relativePath: relativePath, timeout: 60)
        if status == 404 { return (nil, etag, 404) }
        try validateStatus(status, allowed: [200])
        guard let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            throw ZenReaderSyncError.invalidSnapshot
        }
        return (object, etag, status)
    }

    private func validateStatus(_ status: Int, allowed: Set<Int>) throws {
        if allowed.contains(status) { return }
        switch status {
        case 401: throw ZenReaderSyncError.unauthorized
        case 403: throw ZenReaderSyncError.forbidden
        case 404: throw ZenReaderSyncError.notFound
        case 409: throw ZenReaderSyncError.conflict
        case 412: throw ZenReaderSyncError.preconditionFailed
        default: throw ZenReaderSyncError.http(status)
        }
    }

    /// Reads and verifies a snapshot body. Checksum mismatches and malformed
    /// structure always throw — they are never swallowed as "not found" or
    /// treated as an empty snapshot.
    func verifiedSnapshotData(named name: String, manifest: [String: Any]?) throws -> Data {
        let (data, _, status) = try getResource(relativePath: "snapshots/\(name)/readerzen.json", timeout: 120)
        try validateStatus(status, allowed: [200])
        _ = try CanonicalJSON.verifySnapshotData(data, manifest: manifest)
        return data
    }

    /// The newest readable snapshot, or nil when this remote folder has never
    /// been synced. Root `manifest.json` `dataPath` is preferred (and checked
    /// against `dataSha256`/`dataSize` when the manifest carries them); only a
    /// missing manifest/dataPath or a 404 body falls back to listing snapshot
    /// folders and picking the candidate with the newest body `createdAt`.
    func latestSnapshotIfExists() throws -> (name: String, data: Data)? {
        let rootResource = try getJSONResource(relativePath: "manifest.json")

        if let manifest = rootResource.object,
           let dataPath = (manifest["dataPath"] as? String)?
               .trimmingCharacters(in: .whitespacesAndNewlines),
           let pointedName = ZenSnapshotRules.snapshotName(fromDataPath: dataPath) {
            let (data, _, status) = try getResource(
                relativePath: "snapshots/\(pointedName)/readerzen.json",
                timeout: 120
            )
            if status != 404 {
                try validateStatus(status, allowed: [200])
                _ = try CanonicalJSON.verifySnapshotData(data, manifest: manifest)
                return (pointedName, data)
            }
            // Pointed body is missing (404): fall back to directory listing,
            // with each fallback candidate still checksum-verified below.
        }

        let names = try snapshotNames()
        guard !names.isEmpty else { return nil }

        // Candidates ordered by name descending; examine up to 12 newest names
        // and choose by body createdAt (fallback name timestamp, then name).
        let candidates = Array(names.prefix(12))
        var best: (name: String, data: Data, createdAt: Double)?
        for name in candidates {
            let (data, _, status) = try getResource(
                relativePath: "snapshots/\(name)/readerzen.json",
                timeout: 120
            )
            if status == 404 { continue }
            try validateStatus(status, allowed: [200])

            // Fetch this snapshot's own manifest.json if present so candidates
            // carrying dataSha256/dataSize are verified before use.
            let snapManifest: [String: Any]? = try {
                let (mData, _, mStatus) = try getResource(
                    relativePath: "snapshots/\(name)/manifest.json",
                    timeout: 60
                )
                if mStatus == 404 { return nil }
                try validateStatus(mStatus, allowed: [200])
                guard let parsed = (try? JSONSerialization.jsonObject(with: mData)) as? [String: Any] else {
                    return nil
                }
                return parsed
            }()

            // Throws on hash/size mismatch — never silently skipped.
            let parsed = try CanonicalJSON.verifySnapshotData(data, manifest: snapManifest)
            let createdAt = ZenSnapshotRules.snapshotCreatedAtMs(in: parsed, fallbackName: name)
            if let currentBest = best {
                if createdAt > currentBest.createdAt ||
                    (createdAt == currentBest.createdAt && name > currentBest.name) {
                    best = (name, data, createdAt)
                }
            } else {
                best = (name, data, createdAt)
            }
        }

        if let best { return (best.name, best.data) }
        throw ZenReaderSyncError.snapshotMissing
    }

    /// Lists file names inside a WebDAV folder such as `objects/books`.
    /// A missing folder is treated as empty so the first sync can create it.
    func fileNames(folder: String) throws -> [String] {
        try fileNamesIfExists(folder: folder) ?? []
    }

    /// Same listing, but nil means the collection itself does not exist yet.
    /// Callers use that to create it once instead of sending MKCOL on every
    /// sync just to be told it already exists.
    func fileNamesIfExists(folder: String) throws -> [String]? {
        var request = request(relativePath: "\(folder)/", method: "PROPFIND")
        request.setValue("1", forHTTPHeaderField: "Depth")
        request.setValue("application/xml; charset=utf-8", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data("""
        <?xml version="1.0" encoding="utf-8"?>
        <D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>
        """.utf8)
        let (data, response) = try perform(request)
        if response.statusCode == 404 { return nil }
        try validate(response, allowed: [200, 207])

        let hrefParser = WebDAVHrefParser()
        let parser = XMLParser(data: data)
        parser.delegate = hrefParser
        guard parser.parse() else { throw ZenReaderSyncError.invalidSnapshot }

        let parent = rootPath
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            + "/" + folder
        var names: Set<String> = []
        for href in hrefParser.hrefs {
            let decoded = href.removingPercentEncoding ?? href
            let path: String
            if let url = URL(string: decoded) {
                path = url.path
            } else {
                path = decoded
            }
            let trimmed = path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            let components = trimmed.split(separator: "/").map(String.init)
            guard components.count >= 2 else { continue }
            let name = components[components.count - 1]
            let parentPath = components.dropLast().joined(separator: "/")
            guard parentPath == parent else { continue }
            names.insert(name)
        }
        return Array(names)
    }

    func objectData(folder: String, name: String) throws -> Data {
        try objectData(relativePath: "\(folder)/\(name)")
    }

    func downloadObject(folder: String, name: String, to destination: URL) throws {
        try downloadObject(relativePath: "\(folder)/\(name)", to: destination)
    }

    /// Downloads an object through a path recorded in the snapshot, e.g.
    /// `objects/books/<sha256>.txt`. The iPhone app stores book files under
    /// content-addressed names, so this path is the reliable lookup.
    func objectData(relativePath: String) throws -> Data {
        let request = request(relativePath: relativePath, method: "GET")
        let (data, response) = try perform(request, timeout: 600)
        try validate(response, allowed: [200])
        return data
    }

    /// Downloads a book straight into a file. `dataTask` keeps the whole
    /// response in memory, which is wasteful for large PDFs and makes the
    /// network wait on copying. `downloadTask` streams to a temporary file and
    /// this method moves the finished bytes into the book cache.
    func downloadObject(relativePath: String, to destination: URL) throws {
        do {
            try downloadObjectOnce(relativePath: relativePath, to: destination)
        } catch {
            guard Self.isConnectionLoss(error) else { throw Self.networkError(error) }
            do {
                try downloadObjectOnce(relativePath: relativePath, to: destination)
            } catch {
                throw Self.networkError(error)
            }
        }
    }

    private func downloadObjectOnce(relativePath: String, to destination: URL) throws {
        let request = request(relativePath: relativePath, method: "GET")
        let semaphore = DispatchSemaphore(value: 0)
        var resultError: Error?
        let task = session.downloadTask(with: request) { location, response, error in
            defer { semaphore.signal() }
            if let error {
                resultError = error
                return
            }
            guard let response = response as? HTTPURLResponse else {
                resultError = ZenReaderSyncError.network(
                    L("服务器没有返回有效响应", "The server returned no usable response")
                )
                return
            }
            do {
                try self.validate(response, allowed: [200])
                guard let location else {
                    throw ZenReaderSyncError.network(
                        L("服务器没有返回文件内容", "The server returned no file content")
                    )
                }
                let fileManager = FileManager.default
                try fileManager.createDirectory(
                    at: destination.deletingLastPathComponent(),
                    withIntermediateDirectories: true
                )
                if fileManager.fileExists(atPath: destination.path) {
                    try fileManager.removeItem(at: destination)
                }
                try fileManager.moveItem(at: location, to: destination)
            } catch {
                resultError = error
            }
        }
        task.resume()
        if semaphore.wait(timeout: .now() + 600) == .timedOut {
            task.cancel()
            throw ZenReaderSyncError.network(L("请求超时", "The request timed out"))
        }
        if let resultError { throw resultError }
    }

    /// Creates a collection and every missing parent. WebDAV MKCOL refuses to
    /// create a child when its parent does not exist (409), so a fresh
    /// `EasyRead` folder needs `EasyRead`, `EasyRead/objects`,
    /// `EasyRead/objects/books`, and so on to be created in order.
    func ensureCollection(_ relativePath: String) throws {
        let components = relativePath
            .split(separator: "/", omittingEmptySubsequences: true)
            .map(String.init)
        guard !components.isEmpty else { return }
        var current = ""
        for component in remoteFolderComponents + components {
            if !current.isEmpty { current += "/" }
            current += component
            let request = request(base: serverRootURL, relativePath: "\(current)/", method: "MKCOL")
            let (_, response) = try perform(request)
            if response.statusCode == 405 { continue }
            try validate(response, allowed: [200, 201, 204])
        }
    }

    func putObject(folder: String, name: String, data: Data) throws {
        var request = request(relativePath: "\(folder)/\(name)", method: "PUT")
        request.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        request.httpBody = data
        let (_, response) = try perform(request, timeout: 600)
        try validate(response, allowed: [200, 201, 204])
    }

    /// Uploads a book from its file on disk. `httpBody` would copy the whole
    /// book into memory first; an upload task reads it in chunks instead.
    func putObject(folder: String, name: String, fileURL: URL) throws {
        do {
            try putObjectOnce(folder: folder, name: name, fileURL: fileURL)
        } catch {
            guard Self.isConnectionLoss(error) else { throw Self.networkError(error) }
            // The object name is content-addressed, so resending the same
            // bytes after a dropped response is safe.
            do {
                try putObjectOnce(folder: folder, name: name, fileURL: fileURL)
            } catch {
                throw Self.networkError(error)
            }
        }
    }

    private func putObjectOnce(folder: String, name: String, fileURL: URL) throws {
        var request = request(relativePath: "\(folder)/\(name)", method: "PUT")
        request.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        let semaphore = DispatchSemaphore(value: 0)
        var resultError: Error?
        let task = session.uploadTask(with: request, fromFile: fileURL) { _, response, error in
            defer { semaphore.signal() }
            if let error {
                resultError = error
                return
            }
            guard let response = response as? HTTPURLResponse else {
                resultError = ZenReaderSyncError.network(
                    L("服务器没有返回有效响应", "The server returned no usable response")
                )
                return
            }
            do {
                try self.validate(response, allowed: [200, 201, 204])
            } catch {
                resultError = error
            }
        }
        task.resume()
        if semaphore.wait(timeout: .now() + 600) == .timedOut {
            task.cancel()
            throw ZenReaderSyncError.network(L("请求超时", "The request timed out"))
        }
        if let resultError { throw resultError }
    }

    func putObject(
        relativePath: String,
        data: Data,
        contentType: String,
        ifMatch: String? = nil,
        ifNoneMatch: String? = nil
    ) throws {
        var request = request(relativePath: relativePath, method: "PUT")
        request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        if let ifMatch, !ifMatch.isEmpty {
            request.setValue(ifMatch, forHTTPHeaderField: "If-Match")
        }
        if let ifNoneMatch, !ifNoneMatch.isEmpty {
            request.setValue(ifNoneMatch, forHTTPHeaderField: "If-None-Match")
        }
        request.httpBody = data
        let (_, response) = try perform(request, timeout: 600)
        try validate(response, allowed: [200, 201, 204])
    }

    /// Deletes one object below the layout root.
    ///
    /// Returns false when the object was already gone, so a caller that only
    /// wants the file to disappear does not have to treat "not found" as an
    /// error.
    func deleteObject(relativePath: String) throws -> Bool {
        // Only blobs below objects/ may be deleted. A snapshot comes from
        // another device and could name any path; a ".." segment would let it
        // reach outside the library folder.
        let clean = relativePath.trimmingCharacters(in: .whitespacesAndNewlines)
        guard clean.hasPrefix("objects/"), !clean.contains("..") else {
            throw ZenReaderSyncError.invalidSnapshot
        }
        let request = request(relativePath: clean, method: "DELETE")
        let (_, response) = try perform(request)
        if response.statusCode == 404 { return false }
        try validate(response, allowed: [200, 202, 204])
        return true
    }

    /// Root manifest at `ZenReader/v1/manifest.json`. The phone writes it on
    /// every sync and points it at the newest snapshot.
    func rootManifest() throws -> [String: Any]? {
        try getJSONResource(relativePath: "manifest.json").object
    }

    /// Dedicated deletion of a historical snapshot collection only.
    /// Strictly validates `<snapshotName>` against the snapshot naming format
    /// (no slashes, no "..") and DELETEs `snapshots/<name>/` with a trailing
    /// slash. Never relaxes `deleteObject`'s `objects/` whitelist.
    func deleteSnapshotFolder(named name: String) throws {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard clean == name, ZenSnapshotRules.isValidSnapshotName(clean),
              !clean.contains("/"), !clean.contains("..") else {
            throw ZenReaderSyncError.invalidSnapshot
        }
        let request = request(relativePath: "snapshots/\(clean)/", method: "DELETE")
        let (_, response) = try perform(request)
        if response.statusCode == 404 { return }
        try validate(response, allowed: [200, 202, 204])
    }

    /// Creates a brand-new snapshot folder. Returns false when the folder already exists
    /// so the caller can pick another name instead of overwriting another device's snapshot.
    func createSnapshot(named name: String, data: Data) throws -> Bool {
        // A brand-new remote folder has neither the chosen root nor
        // `snapshots/`, so make both before asking for the snapshot folder.
        try ensureCollection("snapshots")
        let folderPath = "snapshots/\(name)/"
        let makeRequest = request(relativePath: folderPath, method: "MKCOL")
        let (_, makeResponse) = try perform(makeRequest)
        if makeResponse.statusCode == 405 {
            return false
        }
        try validate(makeResponse, allowed: [200, 201, 204])
        var putRequest = request(relativePath: "\(folderPath)readerzen.json", method: "PUT")
        putRequest.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        putRequest.httpBody = data
        let (_, putResponse) = try perform(putRequest)
        try validate(putResponse, allowed: [200, 201, 204])
        return true
    }
}

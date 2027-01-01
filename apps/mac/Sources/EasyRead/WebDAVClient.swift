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
    case invalidPath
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
        case .invalidPath:
            return L("云端路径无效，已拒绝该请求。",
                     "The cloud path is invalid, so the request was refused.")
        case .snapshotMissing:
            return L("服务器上没有找到可读的 readerzen.json 快照。",
                     "No readable readerzen.json snapshot was found on the server.")
        case .keychain:
            return L("无法把应用密码保存到系统钥匙串。", "The app password could not be saved to the macOS Keychain.")
        }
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
    /// Checks the account settings before they are stored.
    ///
    /// The sync itself runs through the shared kernel (`SharedCoreSyncBridge`),
    /// so this client keeps no session and no state: it only rejects an
    /// address or a credential that could never work.
    init(serverURL: String, username: String, password: String, remoteFolder: String) throws {
        let trimmedUser = username.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedUser.isEmpty, !password.isEmpty else {
            throw ZenReaderSyncError.missingCredentials
        }

        var server = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !server.isEmpty else { throw ZenReaderSyncError.invalidServer }
        while server.hasSuffix("/") { server.removeLast() }
        guard let components = URLComponents(string: server),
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
    }
}

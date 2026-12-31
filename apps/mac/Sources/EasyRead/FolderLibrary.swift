import Foundation

final class CloudFolderSync {
    static let shared = CloudFolderSync()

    private(set) var folderURL: URL
    private let fileManager = FileManager.default

    private init() {
        let defaultURL = fileManager.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Mobile Documents/com~apple~CloudDocs/极简阅读", isDirectory: true)
        if let savedURL = UserDefaults.standard.url(forKey: "CloudFolderURL") {
            folderURL = savedURL
        } else if let savedPath = UserDefaults.standard.string(forKey: "CloudFolderURL"), !savedPath.isEmpty {
            let expanded = (savedPath as NSString).expandingTildeInPath
            folderURL = URL(fileURLWithPath: expanded, isDirectory: true)
        } else {
            folderURL = Self.discoverFolder(fallback: defaultURL)
        }
    }

    var isAvailable: Bool {
        var isDirectory: ObjCBool = false
        return fileManager.fileExists(atPath: folderURL.path, isDirectory: &isDirectory) && isDirectory.boolValue
    }

    var displayPath: String {
        folderURL.path.replacingOccurrences(of: fileManager.homeDirectoryForCurrentUser.path, with: "~")
    }

    func contains(_ url: URL) -> Bool {
        guard isAvailable else { return false }
        let folderPath = folderURL.standardizedFileURL.path
        let itemPath = url.standardizedFileURL.path
        return itemPath == folderPath || itemPath.hasPrefix(folderPath + "/")
    }

    func setFolder(_ url: URL) {
        let standardized = url.standardizedFileURL
        folderURL = standardized
        // 保存为普通路径字符串，重启后仍能准确回到上次选择的文件夹。
        UserDefaults.standard.set(standardized.path, forKey: "CloudFolderURL")
    }

    private static func discoverFolder(fallback: URL) -> URL {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let candidates = [
            fallback,
            // “极简阅读”原 App 使用自己的 iCloud 容器，Finder 中对应为该 App 的 Documents 目录。
            home.appendingPathComponent("Library/Mobile Documents/iCloud~com~photon~reader/Documents", isDirectory: true),
            home.appendingPathComponent("Library/CloudStorage/iCloud Drive/极简阅读", isDirectory: true),
            home.appendingPathComponent("Library/CloudStorage/iCloud 云盘/极简阅读", isDirectory: true)
        ]
        if let match = candidates.first(where: { FileManager.default.fileExists(atPath: $0.path) }) {
            return match
        }

        let cloudStorage = home.appendingPathComponent("Library/CloudStorage", isDirectory: true)
        guard let roots = try? FileManager.default.contentsOfDirectory(
            at: cloudStorage,
            includingPropertiesForKeys: [.isDirectoryKey],
            options: [.skipsHiddenFiles]
        ) else {
            return fallback
        }
        for root in roots {
            let candidate = root.appendingPathComponent("极简阅读", isDirectory: true)
            if FileManager.default.fileExists(atPath: candidate.path) {
                return candidate
            }
        }
        return fallback
    }

    func ensureFolder() throws {
        try fileManager.createDirectory(at: folderURL, withIntermediateDirectories: true)
    }

    func bookURLs() -> [URL] {
        guard isAvailable else { return [] }
        return FolderBookScanner.bookURLs(in: folderURL)
    }

    func prepareForReading(_ url: URL) {
        guard let values = try? url.resourceValues(forKeys: [.isUbiquitousItemKey]),
              values.isUbiquitousItem == true else {
            return
        }
        try? fileManager.startDownloadingUbiquitousItem(at: url)
    }

    func copyIntoFolder(_ url: URL) throws -> URL {
        try ensureFolder()
        let destination = folderURL.appendingPathComponent(url.lastPathComponent)
        if destination.standardizedFileURL != url.standardizedFileURL {
            if fileManager.fileExists(atPath: destination.path) {
                return destination
            } else {
                try fileManager.copyItem(at: url, to: destination)
            }
        }
        return destination
    }

    /// Copies an imported book into the selected library folder. This keeps
    /// the folder self-contained so a later Scan can find the book again.
    func copy(_ url: URL, into folder: URL) throws -> URL {
        try fileManager.createDirectory(at: folder, withIntermediateDirectories: true)
        let destination = folder.appendingPathComponent(url.lastPathComponent)
        if destination.standardizedFileURL != url.standardizedFileURL {
            if fileManager.fileExists(atPath: destination.path) {
                return destination
            }
            try fileManager.copyItem(at: url, to: destination)
        }
        return destination
    }

    /// True for folders inside iCloud Drive, regardless of which subfolder was
    /// chosen. Used to decide whether an imported book should be copied into
    /// the library folder so the phone can see it too.
    static func isICloudDriveFolder(_ url: URL) -> Bool {
        let path = url.standardizedFileURL.path
        return path.contains("/Library/Mobile Documents/")
            || path.contains("/Library/CloudStorage/iCloud Drive/")
            || path.contains("/Library/CloudStorage/iCloud 云盘/")
    }
}

enum FolderBookScanner {
    static let supportedExtensions = Set([
        "txt", "epub", "pdf", "mobi", "azw", "azw3", "md", "markdown",
        "fb2", "cbz", "rtf", "docx"
    ])

    static func bookURLs(in folderURL: URL) -> [URL] {
        let fileManager = FileManager.default
        var isDirectory: ObjCBool = false
        guard fileManager.fileExists(atPath: folderURL.path, isDirectory: &isDirectory),
              isDirectory.boolValue,
              let enumerator = fileManager.enumerator(
                at: folderURL,
                includingPropertiesForKeys: [.isRegularFileKey, .isDirectoryKey, .isHiddenKey],
                options: [.skipsHiddenFiles]
              ) else {
            return []
        }

        var results: [URL] = []
        while let item = enumerator.nextObject() as? URL {
            if item.pathComponents.contains(".Trash") {
                if (try? item.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true {
                    enumerator.skipDescendants()
                }
                continue
            }

            let values = try? item.resourceValues(forKeys: [.isRegularFileKey, .isDirectoryKey])
            let extensionName = item.pathExtension.lowercased()
            if extensionName == "epub", values?.isDirectory == true {
                if BookImporter.isEPUBPackage(at: item) {
                    results.append(item)
                }
                enumerator.skipDescendants()
                continue
            }

            if supportedExtensions.contains(extensionName), values?.isRegularFile == true {
                results.append(item)
            }
        }

        return results.sorted { $0.path.localizedStandardCompare($1.path) == .orderedAscending }
    }
}

/// The folder shelf reads one plain folder on this Mac. iCloud Drive folders
/// (including the original “极简阅读” folder) are just folders too, so the
/// app no longer keeps a second folder library for them.
final class FolderLibraryStore {
    static let shared = FolderLibraryStore()

    private let defaults = UserDefaults.standard
    private let folderKey = "LibraryFolderPath"
    private let legacyLocalFolderKey = "LocalLibraryFolderPath"
    private let legacyActiveLibraryKey = "ActiveLibrarySource"
    private let fileManager = FileManager.default

    private init() {
        guard defaults.string(forKey: folderKey)?.isEmpty != false else { return }
        // One-time migration: keep the folder the user was actually reading
        // from in the old three-library layout.
        let legacyActive = defaults.string(forKey: legacyActiveLibraryKey) ?? ""
        let legacyLocal = defaults.string(forKey: legacyLocalFolderKey) ?? ""
        if legacyActive == BookSource.local.rawValue, !legacyLocal.isEmpty {
            defaults.set(legacyLocal, forKey: folderKey)
        } else {
            defaults.set(CloudFolderSync.shared.folderURL.path, forKey: folderKey)
        }
    }

    var folderURL: URL {
        let path = defaults.string(forKey: folderKey) ?? CloudFolderSync.shared.folderURL.path
        return URL(fileURLWithPath: path, isDirectory: true)
    }

    var folderName: String {
        folderURL.lastPathComponent
    }

    var displayPath: String {
        folderURL.path.replacingOccurrences(
            of: fileManager.homeDirectoryForCurrentUser.path,
            with: "~"
        )
    }

    var isAvailable: Bool {
        var isDirectory: ObjCBool = false
        return fileManager.fileExists(atPath: folderURL.path, isDirectory: &isDirectory)
            && isDirectory.boolValue
    }

    func setFolder(_ url: URL) {
        defaults.set(url.standardizedFileURL.path, forKey: folderKey)
    }

    func contains(_ url: URL) -> Bool {
        let folderPath = folderURL.standardizedFileURL.path
        let itemPath = url.standardizedFileURL.path
        return itemPath == folderPath || itemPath.hasPrefix(folderPath + "/")
    }

    func bookURLs() -> [URL] {
        guard isAvailable else { return [] }
        return FolderBookScanner.bookURLs(in: folderURL)
    }
}

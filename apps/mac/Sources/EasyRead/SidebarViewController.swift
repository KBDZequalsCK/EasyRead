import AppKit
import Foundation

enum FolderLibraryStatus {
    case ready
    case scanning
    case scanned(count: Int, folderName: String, path: String)
    case folderMissing(path: String?)
    case folderChosen(name: String, path: String)
    case booksAdded(count: Int)

    var text: String {
        switch self {
        case .ready:
            return L("书库：准备扫描", "Library: Ready to scan")
        case .scanning:
            return L("书库：正在扫描文件夹…", "Library: Scanning folder…")
        case .scanned(let count, let folderName, _):
            if count == 0 {
                return L("书库：\(folderName) 里没有找到书",
                         "Library: No books found in \(folderName)")
            }
            return count == 1
                ? L("书库：\(folderName) · 1 本", "Library: \(folderName) · 1 book")
                : L("书库：\(folderName) · \(count) 本", "Library: \(folderName) · \(count) books")
        case .folderMissing(let path):
            if let path {
                return L("书库：文件夹不存在（\(path)），请重新选择",
                         "Library: Folder not found (\(path)). Choose it again.")
            }
            return L("书库：文件夹不存在，请重新选择",
                     "Library: Folder not found. Choose it again.")
        case .folderChosen(let name, _):
            return L("书库：已选择 \(name)", "Library: Selected \(name)")
        case .booksAdded(let count):
            return count == 1
                ? L("书库：已加入 1 本书", "Library: Added 1 book")
                : L("书库：已加入 \(count) 本书", "Library: Added \(count) books")
        }
    }

    var shortText: String {
        switch self {
        case .ready:
            return L("准备扫描", "Ready to scan")
        case .scanning:
            return L("正在扫描…", "Scanning…")
        case .scanned(let count, let folderName, _):
            if count == 0 {
                return L("\(folderName)：没有书", "\(folderName): No books")
            }
            return count == 1
                ? L("\(folderName) · 1 本", "\(folderName) · 1 book")
                : L("\(folderName) · \(count) 本", "\(folderName) · \(count) books")
        case .folderMissing:
            return L("文件夹不存在", "Folder not found")
        case .folderChosen(let name, _):
            return L("已选择 \(name)", "Selected \(name)")
        case .booksAdded(let count):
            return count == 1
                ? L("已加入 1 本", "1 book added")
                : L("已加入 \(count) 本", "\(count) books added")
        }
    }

    var detail: String? {
        switch self {
        case .scanned(_, _, let path), .folderChosen(_, let path):
            return path
        case .folderMissing(let path):
            return path
        case .ready, .scanning, .booksAdded:
            return nil
        }
    }
}

/// Fine-grained phase of a Jianguoyun sync. The sidebar and settings window
/// show this while work is running, so “syncing” is distinguishable from a
/// finished sync at a glance.
enum ZenSyncStage {
    case checking
    case downloading(done: Int, total: Int)
    case preparing
    case uploading(done: Int, total: Int)
    case writingSnapshot

    var shortText: String {
        switch self {
        case .checking:
            return L("正在检查云端…", "Checking the cloud…")
        case .downloading(let done, let total):
            if total <= 0 { return L("正在下载…", "Downloading…") }
            if done <= 0 { return L("正在下载 \(total) 本书…", "Downloading \(total) books…") }
            return L("正在下载 \(done)/\(total)…", "Downloading \(done)/\(total)…")
        case .preparing:
            return L("正在整理阅读进度…", "Preparing reading positions…")
        case .uploading(let done, let total):
            if total <= 0 { return L("正在上传…", "Uploading…") }
            if done <= 0 { return L("正在上传 \(total) 本书…", "Uploading \(total) books…") }
            return L("正在上传 \(done)/\(total)…", "Uploading \(done)/\(total)…")
        case .writingSnapshot:
            return L("正在写入云端快照…", "Writing cloud snapshot…")
        }
    }

    var text: String {
        L("书籍与进度：\(shortText)", "Books & progress: \(shortText)")
    }
}

enum ZenSyncStatus {
    case notConfigured
    case needsPassword
    case ready(lastSync: Date?)
    case syncing(stage: ZenSyncStage)
    case upToDate(matched: Int)
    case completed(pulled: Int, pushed: Int, matched: Int)
    case notice(String)
    case warning(summary: String, detail: String)
    case failed(String)

    private static func lastSyncText(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale.current
        let calendar = Calendar.current
        if calendar.isDateInToday(date) {
            formatter.dateStyle = .none
            formatter.timeStyle = .short
        } else {
            formatter.dateStyle = .short
            formatter.timeStyle = .short
        }
        return formatter.string(from: date)
    }

    var text: String {
        switch self {
        case .notConfigured:
            return L("书籍与进度：未设置", "Books & progress: Not set")
        case .needsPassword:
            return L("书籍与进度：需要在设置里填写应用密码",
                     "Books & progress: Enter the app password in settings")
        case .ready(let lastSync):
            if let lastSync {
                return L("书籍与进度：上次同步 \(Self.lastSyncText(lastSync))",
                         "Books & progress: Last synced \(Self.lastSyncText(lastSync))")
            }
            return L("书籍与进度：准备同步", "Books & progress: Ready")
        case .syncing(let stage):
            return stage.text
        case .upToDate(let matched):
            if matched == 0 {
                return L("书籍与进度：没有匹配到书", "Books & progress: No matching books")
            }
            return L("书籍与进度：已是最新（\(matched) 本）", "Books & progress: Up to date (\(matched) books)")
        case .completed(let pulled, let pushed, let matched):
            if pulled == 0 && pushed == 0 {
                return L("书籍与进度：已是最新（\(matched) 本）", "Books & progress: Up to date (\(matched) books)")
            }
            if matched == 0 {
                return L("书籍与进度：没有匹配到书", "Books & progress: No matching books")
            }
            var parts: [String] = []
            if pulled > 0 {
                parts.append(L("更新 \(pulled) 本", "\(pulled) updated"))
            }
            if pushed > 0 {
                parts.append(L("上传 \(pushed) 本", "\(pushed) uploaded"))
            }
            return L("书籍与进度：\(parts.joined(separator: "，"))", "Books & progress: \(parts.joined(separator: ", "))")
        case .notice(let message):
            return message
        case .warning(let summary, _):
            return summary
        case .failed:
            return L("书籍与进度：同步失败", "Books & progress: Sync failed")
        }
    }

    var shortText: String {
        switch self {
        case .notConfigured:
            return L("未设置", "Not set")
        case .needsPassword:
            return L("需要应用密码", "Password needed")
        case .ready(let lastSync):
            if let lastSync {
                return L("上次同步 \(Self.lastSyncText(lastSync))",
                         "Last sync \(Self.lastSyncText(lastSync))")
            }
            return L("准备同步", "Ready to sync")
        case .syncing(let stage):
            return stage.shortText
        case .upToDate(let matched):
            if matched == 0 {
                return L("同步完成 · 没有匹配到书", "Sync complete · No matching books")
            }
            return L("同步完成 · 已是最新（\(matched) 本）",
                     "Sync complete · Up to date (\(matched) books)")
        case .completed(let pulled, let pushed, let matched):
            if matched == 0 {
                return L("同步完成 · 没有匹配到书", "Sync complete · No matching books")
            }
            var parts: [String] = []
            if pulled > 0 {
                parts.append(L("更新 \(pulled) 本", "\(pulled) updated"))
            }
            if pushed > 0 {
                parts.append(L("上传 \(pushed) 本", "\(pushed) uploaded"))
            }
            if parts.isEmpty {
                return L("同步完成 · 已是最新（\(matched) 本）",
                         "Sync complete · Up to date (\(matched) books)")
            }
            return L("同步完成 · \(parts.joined(separator: "，"))",
                     "Sync complete · \(parts.joined(separator: ", "))")
        case .notice(let message):
            return message
        case .warning(let summary, _):
            return summary
        case .failed:
            return L("同步失败", "Sync failed")
        }
    }

    var detail: String? {
        switch self {
        case .failed(let message):
            return message
        case .warning(_, let detail):
            return detail
        case .needsPassword:
            return L("在同步设置里输入一次 WebDAV 密码并保存即可；EasyRead 只做静默读取，不会再弹出系统钥匙串授权窗口。",
                     "Enter the WebDAV password once in sync settings and save. EasyRead reads it silently and will not show the macOS keychain authorization dialog again.")
        default:
            return nil
        }
    }
}

final class SidebarViewController: NSViewController {
    var books: [LibraryBook] = []
    var onImport: (() -> Void)?
    var onSync: (() -> Void)?
    var onUpload: (() -> Void)?
    var onDownload: (() -> Void)?
    var onBidirectionalSync: (() -> Void)?
    var onChooseFolder: (() -> Void)?
    var onToggleSidebar: (() -> Void)?
    var onSelect: ((LibraryBook) -> Void)?
    var onDelete: ((LibraryBook) -> Void)?
    var onEditMetadata: ((LibraryBook) -> Void)?
    var onDeleteFromCloud: ((LibraryBook) -> Void)?
    var onZenSettings: (() -> Void)?
    var onClearLibrary: (() -> Void)?
    var onSwitchLibrary: ((LibraryShelf) -> Void)?

    private(set) var activeShelf: LibraryShelf = .folder

    private let scrollView = NSScrollView()
    private let listContainer = NSView()
    private let titleLabel = NSTextField(labelWithString: "EasyRead")
    private let clearLibraryButton = NSButton()
    private let hideSidebarButton = NSButton()
    private let libraryBar = NSView()
    private let libraryIcon = NSImageView()
    private let libraryTitleLabel = NSTextField(labelWithString: "")
    private let libraryStatusLabel = NSTextField(labelWithString: "")
    private let syncSpinner = NSProgressIndicator()
    private let libraryChevron = NSImageView()
    private let libraryClickButton = NSButton()
    private let syncButton = NSButton()
    private let uploadButton = NSButton()
    private let downloadButton = NSButton()
    private let bidirectionalButton = NSButton()
    private let accessoryButton = NSButton()
    private var libraryBarHeightConstraint: NSLayoutConstraint!
    private var bidirectionalBottomPin: NSLayoutConstraint!
    private var syncButtonWidthConstraint: NSLayoutConstraint!
    private var uploadButtonWidthConstraint: NSLayoutConstraint!
    private var downloadButtonWidthConstraint: NSLayoutConstraint!
    private let toolbarDivider = NSView()
    private let libraryCountLabel = NSTextField(labelWithString: "")
    private let importButton = NSButton()
    private let layoutButton = NSButton()
    private let emptyLabel = NSTextField(labelWithString: "")
    private let footerLabel = NSTextField(labelWithString: "TXT · MD · EPUB · PDF · MOBI · AZW3")
    private let languageButton = NSButton()
    private var rowsByBookID: [UUID: ShelfBookButton] = [:]
    /// The display mode the current rows were built for.
    private var rowsDisplayMode: ShelfDisplayMode?
    private var hoveredRow: ShelfBookButton?
    private var pendingScrollToTop = false
    private var displayMode: ShelfDisplayMode = {
        let stored = UserDefaults.standard.string(forKey: "ShelfDisplayMode") ?? ""
        return ShelfDisplayMode(rawValue: stored) ?? .list
    }()
    private var scrollObserver: NSObjectProtocol?
    private var resignKeyObserver: NSObjectProtocol?
    private var becomeKeyObserver: NSObjectProtocol?
    private var theme: String = ReaderTheme.defaultTheme
    private var hasAppliedTheme = false
    private var folderStatus: FolderLibraryStatus = .ready
    private var zenStatus: ZenSyncStatus = .notConfigured

    deinit {
        if let scrollObserver {
            NotificationCenter.default.removeObserver(scrollObserver)
        }
        if let resignKeyObserver {
            NotificationCenter.default.removeObserver(resignKeyObserver)
        }
        if let becomeKeyObserver {
            NotificationCenter.default.removeObserver(becomeKeyObserver)
        }
    }

    override func loadView() {
        let root = NSView()
        root.wantsLayer = true
        root.layer?.backgroundColor = NSColor(calibratedWhite: 0.965, alpha: 1).cgColor

        titleLabel.font = NSFont.systemFont(ofSize: 25, weight: .semibold)
        titleLabel.textColor = NSColor(calibratedWhite: 0.14, alpha: 1)
        titleLabel.setContentCompressionResistancePriority(.required, for: .horizontal)

        clearLibraryButton.title = L("清理书架", "Clear Shelf")
        clearLibraryButton.target = self
        clearLibraryButton.action = #selector(clearLibraryClicked)
        clearLibraryButton.bezelStyle = .rounded
        clearLibraryButton.controlSize = .small
        clearLibraryButton.font = NSFont.systemFont(ofSize: 11)
        clearLibraryButton.image = NSImage(systemSymbolName: "trash", accessibilityDescription: nil)
        clearLibraryButton.imagePosition = .imageLeading
        clearLibraryButton.toolTip = L("只清理当前书库的书架记录，不删除任何书籍文件",
                                       "Clears only the current library's shelf records; book files are never deleted")

        hideSidebarButton.image = NSImage(
            systemSymbolName: "sidebar.left",
            accessibilityDescription: L("隐藏书架", "Hide Library")
        )
        hideSidebarButton.imagePosition = .imageOnly
        hideSidebarButton.isBordered = false
        hideSidebarButton.contentTintColor = NSColor(calibratedWhite: 0.42, alpha: 1)
        hideSidebarButton.target = self
        hideSidebarButton.action = #selector(hideSidebarClicked)
        hideSidebarButton.toolTip = L("隐藏左侧书架（⌘⇧S）", "Hide sidebar (⌘⇧S)")

        libraryBar.wantsLayer = true
        libraryBar.layer?.cornerRadius = 9
        libraryBar.layer?.borderWidth = 1
        libraryBar.layer?.backgroundColor = NSColor(calibratedWhite: 0.995, alpha: 1).cgColor
        libraryBar.layer?.borderColor = NSColor(calibratedWhite: 0.87, alpha: 1).cgColor

        libraryIcon.imageScaling = .scaleProportionallyDown
        libraryIcon.contentTintColor = NSColor(calibratedWhite: 0.42, alpha: 1)

        libraryTitleLabel.font = NSFont.systemFont(ofSize: 12.5, weight: .semibold)
        libraryTitleLabel.textColor = NSColor(calibratedWhite: 0.16, alpha: 1)
        libraryTitleLabel.lineBreakMode = .byTruncatingTail
        libraryTitleLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)

        libraryStatusLabel.font = NSFont.systemFont(ofSize: 10)
        libraryStatusLabel.textColor = NSColor(calibratedWhite: 0.48, alpha: 1)
        libraryStatusLabel.lineBreakMode = .byWordWrapping
        libraryStatusLabel.maximumNumberOfLines = 2
        libraryStatusLabel.cell?.wraps = true
        libraryStatusLabel.cell?.isScrollable = false
        libraryStatusLabel.usesSingleLineMode = false
        libraryStatusLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        libraryStatusLabel.setContentCompressionResistancePriority(.defaultHigh, for: .vertical)

        syncSpinner.style = .spinning
        syncSpinner.controlSize = .small
        syncSpinner.isDisplayedWhenStopped = false
        syncSpinner.isHidden = true

        libraryChevron.image = NSImage(systemSymbolName: "chevron.down", accessibilityDescription: nil)
        libraryChevron.imageScaling = .scaleProportionallyDown
        libraryChevron.contentTintColor = NSColor(calibratedWhite: 0.48, alpha: 1)

        libraryClickButton.title = ""
        libraryClickButton.isBordered = false
        libraryClickButton.focusRingType = .none
        libraryClickButton.setButtonType(.momentaryChange)
        libraryClickButton.target = self
        libraryClickButton.action = #selector(libraryClicked)

        syncButton.target = self
        syncButton.action = #selector(syncClicked)
        syncButton.bezelStyle = .rounded
        syncButton.controlSize = .small
        syncButton.font = NSFont.systemFont(ofSize: 11)

        uploadButton.title = L("上传", "Upload")
        uploadButton.target = self
        uploadButton.action = #selector(uploadClicked)
        uploadButton.bezelStyle = .rounded
        uploadButton.controlSize = .small
        uploadButton.font = NSFont.systemFont(ofSize: 11)
        uploadButton.toolTip = L("上传本机书籍与阅读进度到 WebDAV",
                                 "Upload local books and reading positions to WebDAV")
        uploadButton.isHidden = true

        downloadButton.title = L("下载", "Download")
        downloadButton.target = self
        downloadButton.action = #selector(downloadClicked)
        downloadButton.bezelStyle = .rounded
        downloadButton.controlSize = .small
        downloadButton.font = NSFont.systemFont(ofSize: 11)
        downloadButton.toolTip = L("下载云端书籍与阅读进度到本机",
                                   "Download cloud books and reading positions to this Mac")
        downloadButton.isHidden = true

        bidirectionalButton.controlSize = .small
        bidirectionalButton.target = self
        bidirectionalButton.action = #selector(bidirectionalClicked)
        bidirectionalButton.isHidden = true

        accessoryButton.title = ""
        accessoryButton.isBordered = false
        accessoryButton.imagePosition = .imageOnly
        accessoryButton.target = self
        accessoryButton.action = #selector(accessoryClicked)
        accessoryButton.contentTintColor = NSColor(calibratedWhite: 0.42, alpha: 1)

        toolbarDivider.wantsLayer = true
        toolbarDivider.layer?.backgroundColor = NSColor(calibratedWhite: 0.87, alpha: 1).cgColor

        libraryCountLabel.font = NSFont.systemFont(ofSize: 11)
        libraryCountLabel.textColor = NSColor(calibratedWhite: 0.46, alpha: 1)
        libraryCountLabel.lineBreakMode = .byTruncatingTail

        importButton.title = L("导入", "Import")
        importButton.target = self
        importButton.action = #selector(importClicked)
        importButton.bezelStyle = .rounded
        importButton.controlSize = .small
        importButton.font = NSFont.systemFont(ofSize: 11)
        importButton.image = NSImage(systemSymbolName: "plus", accessibilityDescription: nil)
        importButton.imagePosition = .imageLeading

        layoutButton.title = ""
        layoutButton.target = self
        layoutButton.action = #selector(toggleDisplayMode)
        layoutButton.bezelStyle = .rounded
        layoutButton.controlSize = .small
        layoutButton.imagePosition = .imageOnly
        updateLayoutButton()

        listContainer.wantsLayer = true
        listContainer.layer?.backgroundColor = NSColor.clear.cgColor
        scrollView.documentView = listContainer
        scrollView.hasVerticalScroller = true
        scrollView.drawsBackground = false
        scrollView.borderType = .noBorder

        emptyLabel.alignment = .center
        emptyLabel.textColor = NSColor(calibratedWhite: 0.42, alpha: 1)
        emptyLabel.font = NSFont.systemFont(ofSize: 13)
        emptyLabel.maximumNumberOfLines = 4
        emptyLabel.lineBreakMode = .byWordWrapping
        emptyLabel.usesSingleLineMode = false
        emptyLabel.isHidden = true

        footerLabel.font = NSFont.systemFont(ofSize: 10)
        footerLabel.textColor = NSColor(calibratedWhite: 0.48, alpha: 1)
        footerLabel.lineBreakMode = .byTruncatingTail

        languageButton.isBordered = false
        languageButton.focusRingType = .none
        languageButton.setButtonType(.momentaryChange)
        languageButton.target = self
        languageButton.action = #selector(toggleLanguage)

        root.addSubview(titleLabel)
        root.addSubview(clearLibraryButton)
        root.addSubview(hideSidebarButton)
        root.addSubview(libraryBar)
        [libraryIcon, libraryTitleLabel, libraryStatusLabel, syncSpinner, libraryChevron,
         libraryClickButton, syncButton, uploadButton, downloadButton, accessoryButton,
         bidirectionalButton].forEach { libraryBar.addSubview($0) }
        root.addSubview(toolbarDivider)
        root.addSubview(libraryCountLabel)
        root.addSubview(layoutButton)
        root.addSubview(importButton)
        root.addSubview(scrollView)
        root.addSubview(emptyLabel)
        root.addSubview(footerLabel)
        root.addSubview(languageButton)

        let allViews: [NSView] = [
            titleLabel, clearLibraryButton, hideSidebarButton, libraryBar,
            libraryIcon, libraryTitleLabel, libraryStatusLabel, syncSpinner, libraryChevron,
            libraryClickButton, syncButton, uploadButton, downloadButton, accessoryButton, bidirectionalButton,
            toolbarDivider, libraryCountLabel, layoutButton, importButton, scrollView, emptyLabel,
            footerLabel, languageButton
        ]
        allViews.forEach { $0.translatesAutoresizingMaskIntoConstraints = false }
        syncButtonWidthConstraint = syncButton.widthAnchor.constraint(equalToConstant: 46)
        uploadButtonWidthConstraint = uploadButton.widthAnchor.constraint(equalToConstant: 0)
        downloadButtonWidthConstraint = downloadButton.widthAnchor.constraint(equalToConstant: 0)
        libraryBarHeightConstraint = libraryBar.heightAnchor.constraint(equalToConstant: 62)
        bidirectionalBottomPin = bidirectionalButton.bottomAnchor.constraint(equalTo: libraryBar.bottomAnchor, constant: -10)

        NSLayoutConstraint.activate([
            titleLabel.topAnchor.constraint(equalTo: root.topAnchor, constant: 26),
            titleLabel.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 22),
            clearLibraryButton.leadingAnchor.constraint(equalTo: titleLabel.trailingAnchor, constant: 10),
            clearLibraryButton.centerYAnchor.constraint(equalTo: titleLabel.centerYAnchor),
            clearLibraryButton.heightAnchor.constraint(equalTo: layoutButton.heightAnchor),
            clearLibraryButton.trailingAnchor.constraint(lessThanOrEqualTo: hideSidebarButton.leadingAnchor, constant: -8),
            hideSidebarButton.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -18),
            hideSidebarButton.centerYAnchor.constraint(equalTo: titleLabel.centerYAnchor),
            hideSidebarButton.widthAnchor.constraint(equalToConstant: 26),
            hideSidebarButton.heightAnchor.constraint(equalToConstant: 26),

            libraryBar.topAnchor.constraint(equalTo: titleLabel.bottomAnchor, constant: 16),
            libraryBar.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 14),
            libraryBar.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -14),
            libraryBarHeightConstraint,

            libraryIcon.leadingAnchor.constraint(equalTo: libraryBar.leadingAnchor, constant: 12),
            libraryIcon.centerYAnchor.constraint(equalTo: libraryTitleLabel.centerYAnchor),
            libraryIcon.widthAnchor.constraint(equalToConstant: 18),
            libraryIcon.heightAnchor.constraint(equalToConstant: 18),

            libraryTitleLabel.topAnchor.constraint(equalTo: libraryBar.topAnchor, constant: 11),
            libraryTitleLabel.leadingAnchor.constraint(equalTo: libraryIcon.trailingAnchor, constant: 6),
            libraryTitleLabel.trailingAnchor.constraint(lessThanOrEqualTo: libraryChevron.leadingAnchor, constant: -2),

            libraryChevron.centerYAnchor.constraint(equalTo: libraryTitleLabel.centerYAnchor),
            libraryChevron.trailingAnchor.constraint(equalTo: syncButton.leadingAnchor, constant: -6),
            libraryChevron.widthAnchor.constraint(equalToConstant: 10),
            libraryChevron.heightAnchor.constraint(equalToConstant: 10),

            syncSpinner.leadingAnchor.constraint(equalTo: libraryBar.leadingAnchor, constant: 12),
            syncSpinner.centerYAnchor.constraint(equalTo: libraryStatusLabel.centerYAnchor),
            syncSpinner.widthAnchor.constraint(equalToConstant: 12),
            syncSpinner.heightAnchor.constraint(equalToConstant: 12),
            libraryStatusLabel.leadingAnchor.constraint(equalTo: syncSpinner.trailingAnchor, constant: 6),
            libraryStatusLabel.trailingAnchor.constraint(lessThanOrEqualTo: bidirectionalButton.leadingAnchor, constant: -8),
            libraryStatusLabel.centerYAnchor.constraint(equalTo: bidirectionalButton.centerYAnchor),
            libraryStatusLabel.topAnchor.constraint(greaterThanOrEqualTo: libraryTitleLabel.bottomAnchor, constant: 2),

            libraryClickButton.leadingAnchor.constraint(equalTo: libraryBar.leadingAnchor),
            libraryClickButton.topAnchor.constraint(equalTo: libraryBar.topAnchor),
            libraryClickButton.bottomAnchor.constraint(equalTo: libraryBar.bottomAnchor),
            libraryClickButton.trailingAnchor.constraint(equalTo: libraryBar.trailingAnchor),

            syncButton.trailingAnchor.constraint(equalTo: uploadButton.leadingAnchor, constant: -4),
            syncButton.centerYAnchor.constraint(equalTo: libraryTitleLabel.centerYAnchor),
            syncButtonWidthConstraint,
            syncButton.heightAnchor.constraint(equalTo: layoutButton.heightAnchor),
            uploadButton.centerYAnchor.constraint(equalTo: libraryTitleLabel.centerYAnchor),
            uploadButton.trailingAnchor.constraint(equalTo: downloadButton.leadingAnchor, constant: -4),
            uploadButton.heightAnchor.constraint(equalTo: layoutButton.heightAnchor),
            uploadButtonWidthConstraint,
            downloadButton.centerYAnchor.constraint(equalTo: libraryTitleLabel.centerYAnchor),
            downloadButton.trailingAnchor.constraint(equalTo: accessoryButton.leadingAnchor, constant: -4),
            downloadButton.heightAnchor.constraint(equalTo: layoutButton.heightAnchor),
            downloadButtonWidthConstraint,
            accessoryButton.trailingAnchor.constraint(equalTo: libraryBar.trailingAnchor, constant: -8),
            accessoryButton.centerYAnchor.constraint(equalTo: libraryTitleLabel.centerYAnchor),
            accessoryButton.widthAnchor.constraint(equalToConstant: 22),
            accessoryButton.heightAnchor.constraint(equalToConstant: 22),

            bidirectionalButton.topAnchor.constraint(equalTo: uploadButton.bottomAnchor, constant: 8),
            bidirectionalButton.leadingAnchor.constraint(equalTo: uploadButton.leadingAnchor),
            bidirectionalButton.trailingAnchor.constraint(equalTo: downloadButton.trailingAnchor),
            bidirectionalButton.heightAnchor.constraint(equalTo: layoutButton.heightAnchor),

            toolbarDivider.topAnchor.constraint(equalTo: libraryBar.bottomAnchor, constant: 12),
            toolbarDivider.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 18),
            toolbarDivider.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -18),
            toolbarDivider.heightAnchor.constraint(equalToConstant: 1),

            libraryCountLabel.topAnchor.constraint(equalTo: toolbarDivider.bottomAnchor, constant: 9),
            libraryCountLabel.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 18),
            libraryCountLabel.centerYAnchor.constraint(equalTo: importButton.centerYAnchor),
            libraryCountLabel.trailingAnchor.constraint(lessThanOrEqualTo: layoutButton.leadingAnchor, constant: -8),

            importButton.topAnchor.constraint(equalTo: toolbarDivider.bottomAnchor, constant: 7),
            importButton.heightAnchor.constraint(equalTo: layoutButton.heightAnchor),
            importButton.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -16),

            layoutButton.centerYAnchor.constraint(equalTo: importButton.centerYAnchor),
            layoutButton.trailingAnchor.constraint(equalTo: importButton.leadingAnchor, constant: -6),

            scrollView.topAnchor.constraint(equalTo: importButton.bottomAnchor, constant: 7),
            scrollView.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 10),
            scrollView.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -10),
            scrollView.bottomAnchor.constraint(equalTo: footerLabel.topAnchor, constant: -10),

            emptyLabel.centerXAnchor.constraint(equalTo: scrollView.centerXAnchor),
            emptyLabel.centerYAnchor.constraint(equalTo: scrollView.centerYAnchor),
            emptyLabel.widthAnchor.constraint(equalTo: scrollView.widthAnchor, constant: -28),

            footerLabel.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 22),
            footerLabel.trailingAnchor.constraint(lessThanOrEqualTo: languageButton.leadingAnchor, constant: -8),
            footerLabel.centerYAnchor.constraint(equalTo: languageButton.centerYAnchor),
            footerLabel.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -16),
            languageButton.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -20),
            languageButton.centerYAnchor.constraint(equalTo: footerLabel.centerYAnchor)
        ])

        view = root
        setActiveShelf(.folder)
        applyLanguageButtonStyle()

        scrollObserver = NotificationCenter.default.addObserver(
            forName: NSView.boundsDidChangeNotification,
            object: scrollView.contentView,
            queue: .main
        ) { [weak self] _ in
            self?.refreshHoverFromMouse()
            self?.loadVisibleCovers()
        }
        resignKeyObserver = NotificationCenter.default.addObserver(
            forName: NSWindow.didResignKeyNotification,
            object: nil,
            queue: .main
        ) { [weak self] note in
            guard let self, note.object as? NSWindow === self.view.window else { return }
            self.setHoveredRow(nil)
        }
        becomeKeyObserver = NotificationCenter.default.addObserver(
            forName: NSWindow.didBecomeKeyNotification,
            object: nil,
            queue: .main
        ) { [weak self] note in
            guard let self, note.object as? NSWindow === self.view.window else { return }
            self.refreshHoverFromMouse()
        }
    }

    override func viewDidLayout() {
        super.viewDidLayout()
        updateListFrame()
        loadVisibleCovers()
        if pendingScrollToTop {
            pendingScrollToTop = false
            scrollToTop()
        }
    }

    // MARK: - Active library

    /// Sidebar action buttons share the layout-toggle button's native
    /// metrics and per-theme card colour so every button matches its look.
    private func styleLikeLayoutButton(
        _ button: NSButton,
        title: String,
        symbolName: String? = nil,
        toolTip: String
    ) {
        button.isBordered = true
        button.bezelStyle = layoutButton.bezelStyle
        button.controlSize = layoutButton.controlSize
        // Keep NSButton's default buttonType and nil bezelColor: setting bezelColor
        // on a .rounded button renders a grey bezel on screen.
        button.bezelColor = nil
        button.title = title
        button.image = symbolName.flatMap { NSImage(systemSymbolName: $0, accessibilityDescription: title) }
        button.imagePosition = symbolName == nil ? .noImage : .imageLeading
        button.contentTintColor = nil
        button.toolTip = toolTip
    }

    private func refreshActionButtons() {
        styleLikeLayoutButton(
            clearLibraryButton,
            title: L("清理书架", "Clear Shelf"),
            symbolName: "trash",
            toolTip: L(
                "只清理当前书库的书架记录，不删除任何书籍文件",
                "Clears only the current library's shelf records; book files are never deleted"
            )
        )
        styleLikeLayoutButton(
            uploadButton,
            title: L("上传", "Upload"),
            toolTip: L("上传本机书籍与阅读进度到 WebDAV", "Upload local books and positions to WebDAV")
        )
        styleLikeLayoutButton(
            downloadButton,
            title: L("下载", "Download"),
            toolTip: L("下载云端书籍与阅读进度到本机", "Download cloud books and positions to this Mac")
        )
        styleLikeLayoutButton(
            importButton,
            title: L("导入", "Import"),
            symbolName: "plus",
            toolTip: ""
        )
        applyImportButtonStyle()
        styleLikeLayoutButton(
            syncButton,
            title: L("扫描", "Scan"),
            toolTip: L("扫描当前书库文件夹", "Scan the current library folder")
        )
        styleLikeLayoutButton(
            bidirectionalButton,
            title: L("双向同步", "Bidirectional Sync"),
            toolTip: L(
                "双向合并本机与云端的书籍和阅读进度，每本书以较新的阅读进度为准",
                "Merge books and reading positions between this Mac and WebDAV; newer progress wins per book"
            )
        )
    }

    func setActiveShelf(_ shelf: LibraryShelf) {
        activeShelf = shelf
        libraryIcon.image = NSImage(systemSymbolName: shelf.symbolName, accessibilityDescription: nil)
        libraryTitleLabel.stringValue = shelf.title
        syncButton.isHidden = false
        syncButtonWidthConstraint?.constant = 46
        accessoryButton.isHidden = false
        uploadButton.isHidden = true
        uploadButtonWidthConstraint?.constant = 0
        downloadButton.isHidden = true
        downloadButtonWidthConstraint?.constant = 0
        switch shelf {
        case .folder:
            bidirectionalButton.isHidden = true
            bidirectionalBottomPin.isActive = false
            libraryBarHeightConstraint.isActive = true
            syncButton.toolTip = L("扫描当前书库文件夹", "Scan the current library folder")
            accessoryButton.image = NSImage(systemSymbolName: "folder", accessibilityDescription: L("选择文件夹", "Choose folder"))
            accessoryButton.toolTip = L("选择书库文件夹", "Choose the library folder")
            libraryClickButton.toolTip = L("切换书库；当前为文件夹书库", "Switch library; currently the folder library")
        case .webdav:
            bidirectionalButton.isHidden = false
            libraryBarHeightConstraint.isActive = false
            bidirectionalBottomPin.isActive = true
            syncButton.isHidden = true
            syncButtonWidthConstraint?.constant = 0
            uploadButton.isHidden = false
            uploadButtonWidthConstraint?.constant = 44
            downloadButton.isHidden = false
            downloadButtonWidthConstraint?.constant = 44
            accessoryButton.image = NSImage(systemSymbolName: "gearshape", accessibilityDescription: L("同步设置", "Sync settings"))
            accessoryButton.toolTip = L("WebDAV 同步设置…", "WebDAV sync settings…")
            libraryClickButton.toolTip = L("切换书库；当前为 WebDAV 书库", "Switch library; currently WebDAV Library")
        }
        emptyLabel.stringValue = emptyText(for: shelf)
        refreshActionButtons()
        updateLibraryCount()
        renderStatus()
    }

    private func emptyText(for shelf: LibraryShelf) -> String {
        switch shelf {
        case .folder:
            return L("书库还是空的\n点文件夹图标选择书库文件夹，或点“导入”加入书籍",
                     "Your library is empty\nChoose a library folder with the folder icon, or press Import")
        case .webdav:
            return L("WebDAV 书库还是空的\n点“下载”获取云端书籍，或点“上传”推送本机书籍",
                     "Your WebDAV library is empty\nPress Download for cloud books, or Upload to push local books")
        }
    }

    @objc private func libraryClicked() {
        let menu = NSMenu()
        for shelf in LibraryShelf.allCases {
            let item = NSMenuItem(
                title: shelf.title,
                action: #selector(chooseLibrary(_:)),
                keyEquivalent: ""
            )
            item.target = self
            item.representedObject = shelf.rawValue
            item.state = shelf == activeShelf ? .on : .off
            item.image = NSImage(
                systemSymbolName: shelf.symbolName,
                accessibilityDescription: nil
            )
            menu.addItem(item)
        }
        menu.addItem(.separator())
        let note = NSMenuItem(
            title: L("书库扫描一个文件夹；WebDAV 书库单独同步",
                    "The Library shelf scans one folder; WebDAV Library syncs separately"),
            action: nil,
            keyEquivalent: ""
        )
        note.isEnabled = false
        menu.addItem(note)
        menu.popUp(positioning: nil, at: NSPoint(x: 0, y: libraryBar.bounds.minY - 6), in: libraryBar)
    }

    @objc private func chooseLibrary(_ sender: NSMenuItem) {
        guard let raw = sender.representedObject as? String,
              let shelf = LibraryShelf(rawValue: raw) else { return }
        guard shelf != activeShelf else { return }
        onSwitchLibrary?(shelf)
    }

    // MARK: - Book list

    func reload(books: [LibraryBook], scrollToTop: Bool = false) {
        self.books = books
        updateLibraryCount()
        hoveredRow = nil

        // The rows are reused: a book that stays on the shelf keeps its
        // button, so a refresh no longer rebuilds the whole table. Only a
        // change of the display mode replaces every row, because the two
        // modes use different button classes.
        let previous = rowsByBookID
        let modeChanged = rowsDisplayMode != displayMode
        var rows: [UUID: ShelfBookButton] = [:]
        for book in books {
            if !modeChanged, let row = previous[book.id] {
                row.update(book: book)
                rows[book.id] = row
            } else {
                rows[book.id] = makeRow(for: book)
            }
        }
        for (id, row) in previous where rows[id] == nil {
            row.removeFromSuperview()
        }
        rowsByBookID = rows
        rowsDisplayMode = displayMode
        for book in books {
            guard let row = rows[book.id] else { continue }
            if row.superview !== listContainer {
                listContainer.addSubview(row)
            }
        }

        updateListFrame()
        loadVisibleCovers()
        emptyLabel.isHidden = !books.isEmpty
        DispatchQueue.main.async { [weak self] in
            self?.refreshHoverFromMouse()
            self?.loadVisibleCovers()
            if scrollToTop {
                self?.pendingScrollToTop = true
                self?.scrollToTop()
            }
        }
    }

    /// Builds the button for one book and wires its actions.
    private func makeRow(for book: LibraryBook) -> ShelfBookButton {
        let row: ShelfBookButton
        switch displayMode {
        case .list:
            row = BookRowButton(book: book)
        case .covers:
            row = BookCoverButton(book: book)
        }
        row.applyTheme(theme: theme)
        row.onSelect = { [weak self] book in
            self?.onSelect?(book)
        }
        row.onEditMetadata = { [weak self] book in
            self?.onEditMetadata?(book)
        }
        row.onRemove = { [weak self] book in
            self?.onDelete?(book)
        }
        row.onRemoveFromCloud = { [weak self] book in
            self?.onDeleteFromCloud?(book)
        }
        row.onHoverChanged = { [weak self, weak row] isHovered in
            guard let self, let row else { return }
            if isHovered {
                self.setHoveredRow(row)
            } else if self.hoveredRow === row {
                self.refreshHoverFromMouse()
            }
        }
        if displayMode == .list {
            row.autoresizingMask = [.width]
        }
        return row
    }

    func refresh(book: LibraryBook) {
        guard let index = books.firstIndex(where: { $0.id == book.id }) else { return }
        books[index] = book
        rowsByBookID[book.id]?.update(book: book)
    }

    private func updateLibraryCount() {
        if books.isEmpty {
            libraryCountLabel.stringValue = L("还没有书籍", "No books yet")
        } else {
            libraryCountLabel.stringValue = L("共 \(books.count) 本", "\(books.count) books")
        }
        clearLibraryButton.isEnabled = !books.isEmpty
    }

    // MARK: - Status

    func setFolderStatus(_ status: FolderLibraryStatus) {
        folderStatus = status
        if activeShelf == .folder {
            renderStatus()
        }
    }

    func setZenStatus(_ status: ZenSyncStatus) {
        zenStatus = status
        if activeShelf == .webdav {
            renderStatus()
        }
    }

    /// Prevents a second upload/download while one is already running. The
    /// status line and spinner show the live phase.
    func setZenBusy(_ busy: Bool) {
        uploadButton.isEnabled = !busy
        downloadButton.isEnabled = !busy
        bidirectionalButton.isEnabled = !busy
    }

    private var defaultStatusColor: NSColor {
        DesignTokens.muted(theme)
    }

    private func renderStatus() {
        switch activeShelf {
        case .folder:
            libraryStatusLabel.stringValue = folderStatus.shortText
            libraryStatusLabel.toolTip = folderStatus.detail ?? folderStatus.text
            if case .folderMissing = folderStatus {
                libraryStatusLabel.textColor = .systemOrange
            } else {
                libraryStatusLabel.textColor = defaultStatusColor
            }
        case .webdav:
            libraryStatusLabel.stringValue = zenStatus.shortText
            libraryStatusLabel.toolTip = zenStatus.detail ?? zenStatus.text
            if case .failed = zenStatus {
                libraryStatusLabel.textColor = .systemOrange
            } else if case .warning = zenStatus {
                libraryStatusLabel.textColor = .systemOrange
            } else {
                libraryStatusLabel.textColor = defaultStatusColor
            }
        }
        if activeShelf == .webdav, let detail = zenStatus.detail {
            libraryClickButton.toolTip = detail
        }
        updateSyncSpinner()
    }

    private var isStatusBusy: Bool {
        switch activeShelf {
        case .folder:
            if case .scanning = folderStatus { return true }
        case .webdav:
            if case .syncing = zenStatus { return true }
        }
        return false
    }

    private func updateSyncSpinner() {
        if isStatusBusy {
            if syncSpinner.isHidden {
                syncSpinner.isHidden = false
                syncSpinner.startAnimation(nil)
            }
        } else {
            syncSpinner.stopAnimation(nil)
            syncSpinner.isHidden = true
        }
    }

    // MARK: - Theme & language

    func applyTheme(theme: String) {
        self.theme = theme
        let isDark = ReaderTheme.isDark(theme)
        let shouldRestoreScroll = hasAppliedTheme
        hasAppliedTheme = true
        let scrollOrigin = scrollView.contentView.bounds.origin
        view.appearance = NSAppearance(named: isDark ? .darkAqua : .aqua)
        view.layer?.backgroundColor = DesignTokens.surface(theme).cgColor
        titleLabel.textColor = DesignTokens.fg(theme)
        hideSidebarButton.contentTintColor = DesignTokens.muted(theme)
        libraryCountLabel.textColor = DesignTokens.muted(theme)
        libraryTitleLabel.textColor = DesignTokens.fg(theme)
        let iconColor = DesignTokens.muted(theme)
        libraryIcon.contentTintColor = iconColor
        libraryChevron.contentTintColor = iconColor
        accessoryButton.contentTintColor = iconColor
        libraryBar.layer?.backgroundColor = DesignTokens.card(theme).cgColor
        // Buttons take the card tone instead of stark white, so chrome reads as
        // one material on the warm themes.
        layoutButton.bezelColor = nil
        refreshActionButtons()
        libraryBar.layer?.borderColor = DesignTokens.line(theme).cgColor
        toolbarDivider.layer?.backgroundColor = DesignTokens.line(theme).cgColor
        emptyLabel.textColor = DesignTokens.muted(theme)
        footerLabel.textColor = DesignTokens.muted(theme)
        applyLanguageButtonStyle()
        renderStatus()
        listContainer.subviews
            .compactMap { $0 as? ShelfBookButton }
            .forEach { $0.applyTheme(theme: theme) }
        guard shouldRestoreScroll else { return }
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            let maximumY = max(0, self.listContainer.bounds.height - self.scrollView.contentView.bounds.height)
            let origin = NSPoint(x: 0, y: min(max(scrollOrigin.y, 0), maximumY))
            self.scrollView.contentView.scroll(to: origin)
            self.scrollView.reflectScrolledClipView(self.scrollView.contentView)
        }
    }

    func applyLanguage() {
        titleLabel.stringValue = "EasyRead"
        clearLibraryButton.toolTip = L("只清理当前书库的书架记录，不删除任何书籍文件",
                                       "Clears only the current library's shelf records; book files are never deleted")
        hideSidebarButton.image = NSImage(
            systemSymbolName: "sidebar.left",
            accessibilityDescription: L("隐藏书架", "Hide Library")
        )
        hideSidebarButton.toolTip = L("隐藏左侧书架（⌘⇧S）", "Hide sidebar (⌘⇧S)")
        refreshActionButtons()
        updateLayoutButton()
        emptyLabel.stringValue = emptyText(for: activeShelf)
        footerLabel.stringValue = "TXT · MD · EPUB · PDF · MOBI · AZW3"
        setActiveShelf(activeShelf)
        applyLanguageButtonStyle()
        reload(books: books)
    }

    private func applyImportButtonStyle() {
        switch activeShelf {
        case .folder:
            if CloudFolderSync.isICloudDriveFolder(FolderLibraryStore.shared.folderURL) {
                importButton.toolTip = L("导入书籍并复制到 iCloud 书库文件夹",
                                         "Import books and copy them into the iCloud library folder")
            } else {
                importButton.toolTip = L("导入本机书籍，不上传", "Import local books; nothing is uploaded")
            }
        case .webdav:
            importButton.toolTip = L("加入 WebDAV 书库；下次同步时确认上传",
                                     "Add to the WebDAV library; upload is confirmed on the next sync")
        }
    }

    private func updateLayoutButton() {
        switch displayMode {
        case .list:
            layoutButton.image = NSImage(
                systemSymbolName: "square.grid.2x2",
                accessibilityDescription: L("封面书架", "Cover shelf")
            )
            layoutButton.toolTip = L("切换到封面书架", "Switch to cover shelf")
        case .covers:
            layoutButton.image = NSImage(
                systemSymbolName: "list.bullet",
                accessibilityDescription: L("列表书架", "List shelf")
            )
            layoutButton.toolTip = L("切换到列表书架", "Switch to list shelf")
        }
    }

    @objc private func toggleDisplayMode() {
        displayMode = displayMode == .list ? .covers : .list
        UserDefaults.standard.set(displayMode.rawValue, forKey: "ShelfDisplayMode")
        updateLayoutButton()
        reload(books: books, scrollToTop: true)
    }

    private func applyLanguageButtonStyle() {
        let color = DesignTokens.muted(theme)
        let title = AppLocalization.language == .chinese ? "English" : "中文"
        languageButton.attributedTitle = NSAttributedString(
            string: title,
            attributes: [
                .font: NSFont.systemFont(ofSize: 11, weight: .medium),
                .foregroundColor: color,
                .underlineStyle: NSUnderlineStyle.single.rawValue
            ]
        )
        languageButton.toolTip = AppLocalization.language == .chinese
            ? "Switch to English"
            : "切换到中文"
    }

    @objc private func toggleLanguage() {
        AppLocalization.setLanguage(AppLocalization.language == .chinese ? .english : .chinese)
    }

    // MARK: - Layout helpers

    private func updateListFrame() {
        let width = max(scrollView.contentView.bounds.width, 1)
        let viewportHeight = max(scrollView.contentView.bounds.height, 1)
        // The rows are placed by their position on the shelf, not by the order
        // of the subviews: a refresh reuses the buttons, so the subview order
        // no longer follows the shelf.
        switch displayMode {
        case .list:
            let rowHeight = BookRowButton.rowHeight
            let rowSpacing: CGFloat = 3
            let rowsHeight = max(books.isEmpty ? 1 : CGFloat(books.count) * (rowHeight + rowSpacing) + 4, viewportHeight)
            listContainer.frame = NSRect(x: 0, y: 0, width: width, height: rowsHeight)
            for (index, book) in books.enumerated() {
                guard let row = rowsByBookID[book.id] else { continue }
                let y = rowsHeight - 2 - rowHeight - CGFloat(index) * (rowHeight + rowSpacing)
                row.frame = NSRect(x: 0, y: y, width: width, height: rowHeight)
            }
        case .covers:
            let inset: CGFloat = 8
            let columnSpacing: CGFloat = 12
            let rowSpacing: CGFloat = 16
            let columns = max(Int((width - inset * 2 + columnSpacing) / 150), 2)
            let cellWidth = max(
                (width - inset * 2 - columnSpacing * CGFloat(columns - 1)) / CGFloat(columns),
                1
            )
            let cellHeight = BookCoverButton.height(forWidth: cellWidth)
            let rowCount = max(Int(ceil(Double(books.count) / Double(columns))), 1)
            let contentHeight = inset * 2
                + CGFloat(rowCount) * cellHeight
                + CGFloat(max(rowCount - 1, 0)) * rowSpacing
            let containerHeight = max(books.isEmpty ? 1 : contentHeight, viewportHeight)
            listContainer.frame = NSRect(x: 0, y: 0, width: width, height: containerHeight)
            for (index, book) in books.enumerated() {
                guard let row = rowsByBookID[book.id] else { continue }
                let column = index % columns
                let rowIndex = index / columns
                let x = inset + CGFloat(column) * (cellWidth + columnSpacing)
                let y = containerHeight - inset - cellHeight
                    - CGFloat(rowIndex) * (cellHeight + rowSpacing)
                row.frame = NSRect(x: x, y: y, width: cellWidth, height: cellHeight)
            }
        }
    }

    /// Cover extraction is comparatively expensive, so only cells that are
    /// actually on screen ask for their image. The scroll observer calls this
    /// again as the shelf moves.
    private func loadVisibleCovers() {
        guard displayMode == .covers else { return }
        let visible = scrollView.contentView.bounds
        for case let cell as BookCoverButton in listContainer.subviews {
            if cell.frame.intersects(visible) {
                cell.loadCoverIfNeeded()
            }
        }
    }

    private func scrollToTop() {
        view.layoutSubtreeIfNeeded()
        updateListFrame()
        let maximumY = max(0, listContainer.bounds.height - scrollView.contentView.bounds.height)
        scrollView.contentView.scroll(to: NSPoint(x: 0, y: maximumY))
        scrollView.reflectScrolledClipView(scrollView.contentView)
        loadVisibleCovers()
    }

    private func setHoveredRow(_ row: ShelfBookButton?) {
        guard hoveredRow !== row else { return }
        hoveredRow?.setHovered(false)
        hoveredRow = row
        row?.setHovered(true)
    }

    private func refreshHoverFromMouse() {
        guard let window = view.window, window.isKeyWindow else {
            setHoveredRow(nil)
            return
        }
        let pointInWindow = window.mouseLocationOutsideOfEventStream
        let point = listContainer.convert(pointInWindow, from: nil)
        guard listContainer.bounds.contains(point) else {
            setHoveredRow(nil)
            return
        }
        let row = listContainer.subviews
            .compactMap { $0 as? ShelfBookButton }
            .first { $0.frame.contains(point) }
        setHoveredRow(row)
    }

    // MARK: - Actions

    @objc private func hideSidebarClicked() {
        onToggleSidebar?()
    }

    @objc private func importClicked() {
        onImport?()
    }

    @objc private func syncClicked() {
        onSync?()
    }

    @objc private func uploadClicked() {
        onUpload?()
    }

    @objc private func downloadClicked() {
        onDownload?()
    }

    @objc private func bidirectionalClicked() {
        onBidirectionalSync?()
    }

    @objc private func accessoryClicked() {
        switch activeShelf {
        case .webdav:
            onZenSettings?()
        case .folder:
            onChooseFolder?()
        }
    }

    @objc private func clearLibraryClicked() {
        onClearLibrary?()
    }
}

import AppKit
import Foundation

final class ZenSyncSettingsWindowController: NSWindowController {
    var onSaved: (() -> Void)?
    var onCleared: (() -> Void)?
    var onRequestUpload: (() -> Void)?
    var onRequestDownload: (() -> Void)?
    var onRequestBidirectional: (() -> Void)?

    private let sync = ZenReaderSync.shared
    private let serverField = NSTextField()
    private let accountField = NSTextField()
    private let passwordField = NSSecureTextField()
    private let providerPopup = NSPopUpButton()
    private let layoutControl = NSSegmentedControl()
    private let serverHintLabel = NSTextField(wrappingLabelWithString: "")
    private let layoutHintLabel = NSTextField(wrappingLabelWithString: "")
    private let passwordHintLabel = NSTextField(wrappingLabelWithString: "")
    private let autoSyncCheckbox = NSButton(checkboxWithTitle: "", target: nil, action: nil)
    private let statusLabel = NSTextField(labelWithString: "")
    private let syncSpinner = NSProgressIndicator()
    private let lastSyncLabel = NSTextField(labelWithString: "")
    private let testButton = NSButton()
    private let saveButton = NSButton()
    private let clearButton = NSButton()
    private let bidirectionalNowButton = NSButton()
    private let uploadNowButton = NSButton()
    private let downloadNowButton = NSButton()
    private let cleanupButton = NSButton()
    private let cancelButton = NSButton()
    private let closeButton = NSButton()
    private var isTesting = false
    private var isCleaning = false
    private var isManualSyncing = false
    private var lastSelectedProvider: ZenWebDAVProvider?
    private weak var settingsRootView: NSView?
    private weak var settingsCardView: NSView?
    private weak var settingsDividerView: NSView?
    private weak var settingsActionDividerView: NSView?

    init(appearance: NSAppearance?) {
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 600, height: 620),
            styleMask: [.titled, .closable],
            backing: .buffered,
            defer: false
        )
        window.title = L("WebDAV 同步", "WebDAV Sync")
        window.isReleasedWhenClosed = false
        // The settings window is a separate NSWindow, so it must follow the
        // reader's day/night appearance explicitly instead of the system theme.
        window.appearance = appearance
        super.init(window: window)
        buildContent()
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    private func buildContent() {
        guard let window, let root = window.contentView else { return }
        root.wantsLayer = true
        settingsRootView = root

        let titleLabel = NSTextField(labelWithString: L("WebDAV 同步", "WebDAV Sync"))
        titleLabel.font = NSFont.systemFont(ofSize: 20, weight: .semibold)
        let subtitleLabel = NSTextField(wrappingLabelWithString: L(
            "通过 WebDAV 同步书籍与阅读进度。默认使用 EasyRead 自己的云端文件夹；需要和 iPhone 上的极简阅读互通时，可选择 ZenReader 兼容目录。",
            "Sync books and reading positions over WebDAV. EasyRead uses its own cloud folder by default; choose the ZenReader compatible folder to share data with ZenReader on iPhone."
        ))
        subtitleLabel.font = NSFont.systemFont(ofSize: 11.5)
        subtitleLabel.textColor = .secondaryLabelColor

        let card = NSView()
        card.wantsLayer = true
        card.layer?.cornerRadius = 10
        card.layer?.borderWidth = 1
        settingsCardView = card

        let methodLabel = makeFormLabel(L("同步方式", "Mode"))
        let providerLabel = makeFormLabel(L("服务商", "Provider"))
        let serverLabel = makeFormLabel(L("服务器地址", "Server"))
        let accountLabel = makeFormLabel(L("账号", "Account"))
        let passwordLabel = makeFormLabel(L("密码", "Password"))
        let layoutLabel = makeFormLabel(L("云端目录", "Cloud Folder"))
        let labelWidth: CGFloat = 96

        let methodValue = makeReadOnlyValue("WebDAV")

        providerPopup.removeAllItems()
        providerPopup.addItems(withTitles: ZenWebDAVProvider.allCases.map(\.title))
        if let index = ZenWebDAVProvider.allCases.firstIndex(of: sync.provider) {
            providerPopup.selectItem(at: index)
        }
        providerPopup.font = NSFont.systemFont(ofSize: 12)
        providerPopup.target = self
        providerPopup.action = #selector(providerChanged)
        providerPopup.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)

        for field in [serverField, accountField, passwordField] {
            field.font = NSFont.systemFont(ofSize: 12)
            field.lineBreakMode = .byTruncatingTail
            field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        }
        serverField.stringValue = sync.serverURL
        accountField.stringValue = sync.username
        accountField.placeholderString = L("WebDAV 账号或邮箱", "WebDAV account or email")
        if !sync.isConfigured && sync.hasServerAndAccount {
            passwordField.placeholderString = L("请重新输入密码（只需一次）",
                                               "Re-enter the password (once)")
        } else {
            passwordField.placeholderString = sync.password == nil
                ? L("WebDAV 密码或应用密码", "WebDAV or app password")
                : L("已保存，留空表示不修改", "Saved; leave blank to keep it")
        }

        layoutControl.segmentCount = ZenRemoteLayout.allCases.count
        for (index, layout) in ZenRemoteLayout.allCases.enumerated() {
            layoutControl.setLabel(layout.shortTitle, forSegment: index)
        }
        layoutControl.trackingMode = .selectOne
        layoutControl.selectedSegment = ZenRemoteLayout.allCases.firstIndex(of: sync.remoteLayout) ?? 0
        layoutControl.font = NSFont.systemFont(ofSize: 11.5)
        layoutControl.target = self
        layoutControl.action = #selector(layoutChanged)

        for hint in [serverHintLabel, layoutHintLabel, passwordHintLabel] {
            hint.font = NSFont.systemFont(ofSize: 10)
            hint.textColor = .secondaryLabelColor
        }
        let initialProvider = ZenWebDAVProvider.allCases[
            max(0, min(providerPopup.indexOfSelectedItem, ZenWebDAVProvider.allCases.count - 1))
        ]
        serverField.placeholderString = initialProvider.serverPlaceholder
        serverHintLabel.stringValue = initialProvider.serverHint
        passwordHintLabel.stringValue = passwordHintText(for: initialProvider)
        lastSelectedProvider = initialProvider
        let initialLayout = ZenRemoteLayout.allCases[
            max(0, min(layoutControl.selectedSegment, ZenRemoteLayout.allCases.count - 1))
        ]
        layoutHintLabel.stringValue = initialLayout.hint

        let divider = NSView()
        divider.wantsLayer = true
        settingsDividerView = divider

        autoSyncCheckbox.title = L("自动同步", "Automatic sync")
        autoSyncCheckbox.font = NSFont.systemFont(ofSize: 12)
        autoSyncCheckbox.state = sync.autoSyncEnabled ? .on : .off
        let autoHint = NSTextField(wrappingLabelWithString: L(
            "打开 App 或切回前台时会自动下载云端新书、上传本机缺少的书籍并交换阅读进度（至少间隔 5 分钟）。\n下方按钮用于立即手动同步。",
            "On launch or when returning to the app, new cloud books are downloaded, missing local books are uploaded, and reading positions are exchanged (at least 5 minutes apart).\nUse the buttons below for an immediate manual sync."
        ))
        autoHint.font = NSFont.systemFont(ofSize: 10)
        autoHint.textColor = .secondaryLabelColor

        lastSyncLabel.font = NSFont.systemFont(ofSize: 11)
        lastSyncLabel.textColor = .secondaryLabelColor
        updateLastSyncLabel()

        statusLabel.font = NSFont.systemFont(ofSize: 11)
        statusLabel.textColor = .secondaryLabelColor
        statusLabel.lineBreakMode = .byTruncatingTail
        statusLabel.maximumNumberOfLines = 1

        syncSpinner.style = .spinning
        syncSpinner.controlSize = .small
        syncSpinner.isDisplayedWhenStopped = false
        syncSpinner.isHidden = true

        let actionDivider = NSView()
        actionDivider.wantsLayer = true
        settingsActionDividerView = actionDivider

        clearButton.title = L("清除配置", "Clear Settings")
        clearButton.image = NSImage(systemSymbolName: "trash", accessibilityDescription: nil)
        testButton.title = L("测试连接", "Test Connection")
        testButton.image = NSImage(systemSymbolName: "network", accessibilityDescription: nil)
        saveButton.title = L("保存配置", "Save Settings")
        saveButton.image = NSImage(systemSymbolName: "checkmark.circle", accessibilityDescription: nil)
        saveButton.keyEquivalent = "\r"

        bidirectionalNowButton.title = L("双向同步", "Sync Both Ways")
        bidirectionalNowButton.image = NSImage(systemSymbolName: "arrow.triangle.2.circlepath", accessibilityDescription: nil)
        bidirectionalNowButton.keyEquivalent = ""
        uploadNowButton.title = L("上传到云端", "Upload to Cloud")
        uploadNowButton.image = NSImage(systemSymbolName: "icloud.and.arrow.up", accessibilityDescription: nil)
        uploadNowButton.keyEquivalent = ""
        downloadNowButton.title = L("从云端下载", "Download from Cloud")
        downloadNowButton.image = NSImage(systemSymbolName: "icloud.and.arrow.down", accessibilityDescription: nil)

        for button in [clearButton, testButton, saveButton, bidirectionalNowButton, uploadNowButton, downloadNowButton] {
            button.bezelStyle = .rounded
            button.imagePosition = .imageLeading
            button.target = self
        }
        cleanupButton.title = L("清理残留文件", "Clean Leftovers")
        cleanupButton.bezelStyle = .rounded
        cleanupButton.font = NSFont.systemFont(ofSize: 12)
        cleanupButton.image = NSImage(systemSymbolName: "trash", accessibilityDescription: nil)
        cleanupButton.imagePosition = .imageLeading
        cleanupButton.target = self
        cleanupButton.action = #selector(cleanupClicked)
        cleanupButton.toolTip = L(
            "清理已标记删除且无人引用的孤儿文件，以及满 7 天且无活记录引用的残留；不会删除仍在书架上的书。",
            "Removes orphan files of deleted entries and unreferenced leftovers older than 7 days; never removes books on your shelf."
        )

        cancelButton.title = L("取消同步", "Cancel Sync")
        cancelButton.image = NSImage(systemSymbolName: "stop.circle", accessibilityDescription: nil)
        cancelButton.bezelStyle = .rounded
        cancelButton.font = NSFont.systemFont(ofSize: 12)
        cancelButton.imagePosition = .imageLeading
        cancelButton.target = self
        cancelButton.action = #selector(cancelClicked)
        cancelButton.toolTip = L(
            "停止正在进行的同步。已经开始的请求会先结束。",
            "Stops the running sync. A request that already started finishes first."
        )
        cancelButton.isHidden = true

        for button in [clearButton, testButton, saveButton, cleanupButton] {
            button.font = NSFont.systemFont(ofSize: 12)
        }
        for button in [bidirectionalNowButton, uploadNowButton, downloadNowButton] {
            button.font = NSFont.systemFont(ofSize: 12.5, weight: .medium)
        }
        clearButton.action = #selector(clearClicked)
        testButton.action = #selector(testClicked)
        saveButton.action = #selector(saveClicked)
        bidirectionalNowButton.action = #selector(bidirectionalNowClicked)
        uploadNowButton.action = #selector(uploadNowClicked)
        downloadNowButton.action = #selector(downloadNowClicked)
        clearButton.contentTintColor = .systemRed

        let footerLabel = NSTextField(wrappingLabelWithString: L(
            "双向同步按最后阅读时间合并两端进度，较新的一方优先；上传 / 下载是单向覆盖对应一侧的进度，适合明确以某一端为准时手动对齐。密码仅保存在 macOS 钥匙串；删除书籍请在书库中右键操作。",
            "Sync Both Ways merges positions by last-read time (newer wins). Upload and Download overwrite one side's positions for manual one-way alignment. Password stays in macOS Keychain; right-click a book in the shelf to delete it."
        ))
        footerLabel.font = NSFont.systemFont(ofSize: 10)
        footerLabel.textColor = .secondaryLabelColor

        closeButton.title = ""
        closeButton.isBordered = false
        closeButton.imagePosition = .imageOnly
        closeButton.image = NSImage(
            systemSymbolName: "xmark.circle.fill",
            accessibilityDescription: L("关闭", "Close")
        )
        closeButton.contentTintColor = NSColor(calibratedWhite: 0.55, alpha: 1)
        closeButton.toolTip = L("关闭（Esc）", "Close (Esc)")
        closeButton.keyEquivalent = "\u{1b}"
        closeButton.target = self
        closeButton.action = #selector(closeClicked)

        func add(_ view: NSView, to parent: NSView) {
            view.translatesAutoresizingMaskIntoConstraints = false
            parent.addSubview(view)
        }

        add(titleLabel, to: root)
        add(subtitleLabel, to: root)
        add(closeButton, to: root)
        add(card, to: root)
        [methodLabel, methodValue, providerLabel, providerPopup,
         serverLabel, serverField, serverHintLabel,
         accountLabel, accountField, passwordLabel, passwordField,
         passwordHintLabel, divider, layoutLabel, layoutControl, layoutHintLabel,
         autoSyncCheckbox, autoHint, lastSyncLabel].forEach { add($0, to: card) }
        add(statusLabel, to: root)
        add(syncSpinner, to: root)
        add(cancelButton, to: root)
        add(testButton, to: root)
        add(saveButton, to: root)
        add(clearButton, to: root)
        add(actionDivider, to: root)
        add(bidirectionalNowButton, to: root)
        add(uploadNowButton, to: root)
        add(downloadNowButton, to: root)
        add(cleanupButton, to: root)
        add(footerLabel, to: root)

        NSLayoutConstraint.activate([
            titleLabel.topAnchor.constraint(equalTo: root.topAnchor, constant: 24),
            titleLabel.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 26),
            titleLabel.trailingAnchor.constraint(lessThanOrEqualTo: root.trailingAnchor, constant: -26),
            closeButton.topAnchor.constraint(equalTo: root.topAnchor, constant: 18),
            closeButton.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -20),
            closeButton.widthAnchor.constraint(equalToConstant: 24),
            closeButton.heightAnchor.constraint(equalToConstant: 24),
            subtitleLabel.topAnchor.constraint(equalTo: titleLabel.bottomAnchor, constant: 6),
            subtitleLabel.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 26),
            subtitleLabel.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -26),

            card.topAnchor.constraint(equalTo: subtitleLabel.bottomAnchor, constant: 18),
            card.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 26),
            card.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -26),

            methodLabel.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            methodLabel.widthAnchor.constraint(equalToConstant: labelWidth),
            methodLabel.centerYAnchor.constraint(equalTo: methodValue.centerYAnchor),
            methodValue.topAnchor.constraint(equalTo: card.topAnchor, constant: 16),
            methodValue.leadingAnchor.constraint(equalTo: methodLabel.trailingAnchor, constant: 12),
            methodValue.trailingAnchor.constraint(lessThanOrEqualTo: card.trailingAnchor, constant: -18),

            providerLabel.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            providerLabel.widthAnchor.constraint(equalToConstant: labelWidth),
            providerLabel.centerYAnchor.constraint(equalTo: providerPopup.centerYAnchor),
            providerPopup.topAnchor.constraint(equalTo: methodValue.bottomAnchor, constant: 10),
            providerPopup.leadingAnchor.constraint(equalTo: providerLabel.trailingAnchor, constant: 12),
            providerPopup.trailingAnchor.constraint(lessThanOrEqualTo: card.trailingAnchor, constant: -18),
            providerPopup.heightAnchor.constraint(equalToConstant: 26),
            providerPopup.widthAnchor.constraint(greaterThanOrEqualToConstant: 220),

            serverLabel.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            serverLabel.widthAnchor.constraint(equalToConstant: labelWidth),
            serverLabel.centerYAnchor.constraint(equalTo: serverField.centerYAnchor),
            serverField.topAnchor.constraint(equalTo: providerPopup.bottomAnchor, constant: 12),
            serverField.leadingAnchor.constraint(equalTo: serverLabel.trailingAnchor, constant: 12),
            serverField.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),
            serverField.heightAnchor.constraint(equalToConstant: 26),

            serverHintLabel.topAnchor.constraint(equalTo: serverField.bottomAnchor, constant: 4),
            serverHintLabel.leadingAnchor.constraint(equalTo: serverField.leadingAnchor),
            serverHintLabel.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),

            accountLabel.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            accountLabel.widthAnchor.constraint(equalToConstant: labelWidth),
            accountLabel.centerYAnchor.constraint(equalTo: accountField.centerYAnchor),
            accountField.topAnchor.constraint(equalTo: serverHintLabel.bottomAnchor, constant: 10),
            accountField.leadingAnchor.constraint(equalTo: accountLabel.trailingAnchor, constant: 12),
            accountField.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),
            accountField.heightAnchor.constraint(equalToConstant: 26),

            passwordLabel.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            passwordLabel.widthAnchor.constraint(equalToConstant: labelWidth),
            passwordLabel.centerYAnchor.constraint(equalTo: passwordField.centerYAnchor),
            passwordField.topAnchor.constraint(equalTo: accountField.bottomAnchor, constant: 10),
            passwordField.leadingAnchor.constraint(equalTo: passwordLabel.trailingAnchor, constant: 12),
            passwordField.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),
            passwordField.heightAnchor.constraint(equalToConstant: 26),

            passwordHintLabel.topAnchor.constraint(equalTo: passwordField.bottomAnchor, constant: 5),
            passwordHintLabel.leadingAnchor.constraint(equalTo: passwordField.leadingAnchor),
            passwordHintLabel.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),

            divider.topAnchor.constraint(equalTo: passwordHintLabel.bottomAnchor, constant: 14),
            divider.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            divider.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),
            divider.heightAnchor.constraint(equalToConstant: 1),

            layoutLabel.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            layoutLabel.widthAnchor.constraint(equalToConstant: labelWidth),
            layoutLabel.centerYAnchor.constraint(equalTo: layoutControl.centerYAnchor),
            layoutControl.topAnchor.constraint(equalTo: divider.bottomAnchor, constant: 14),
            layoutControl.leadingAnchor.constraint(equalTo: layoutLabel.trailingAnchor, constant: 12),
            layoutControl.trailingAnchor.constraint(lessThanOrEqualTo: card.trailingAnchor, constant: -18),
            layoutControl.widthAnchor.constraint(greaterThanOrEqualToConstant: 300),

            layoutHintLabel.topAnchor.constraint(equalTo: layoutControl.bottomAnchor, constant: 4),
            layoutHintLabel.leadingAnchor.constraint(equalTo: layoutControl.leadingAnchor),
            layoutHintLabel.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),

            autoSyncCheckbox.topAnchor.constraint(equalTo: layoutHintLabel.bottomAnchor, constant: 12),
            autoSyncCheckbox.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            autoHint.topAnchor.constraint(equalTo: autoSyncCheckbox.bottomAnchor, constant: 3),
            autoHint.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            autoHint.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),

            lastSyncLabel.topAnchor.constraint(equalTo: autoHint.bottomAnchor, constant: 10),
            lastSyncLabel.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            lastSyncLabel.trailingAnchor.constraint(lessThanOrEqualTo: card.trailingAnchor, constant: -18),
            lastSyncLabel.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -16),

            statusLabel.topAnchor.constraint(equalTo: card.bottomAnchor, constant: 10),
            statusLabel.leadingAnchor.constraint(equalTo: syncSpinner.trailingAnchor, constant: 6),
            statusLabel.trailingAnchor.constraint(lessThanOrEqualTo: cancelButton.leadingAnchor, constant: -8),
            statusLabel.heightAnchor.constraint(equalToConstant: 16),
            syncSpinner.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 26),
            syncSpinner.centerYAnchor.constraint(equalTo: statusLabel.centerYAnchor),
            syncSpinner.widthAnchor.constraint(equalToConstant: 12),
            syncSpinner.heightAnchor.constraint(equalToConstant: 12),
            cancelButton.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -26),
            cancelButton.centerYAnchor.constraint(equalTo: statusLabel.centerYAnchor),
            cancelButton.heightAnchor.constraint(equalToConstant: 22),

            testButton.topAnchor.constraint(equalTo: statusLabel.bottomAnchor, constant: 10),
            testButton.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 26),
            testButton.heightAnchor.constraint(equalToConstant: 26),
            saveButton.centerYAnchor.constraint(equalTo: testButton.centerYAnchor),
            saveButton.leadingAnchor.constraint(equalTo: testButton.trailingAnchor, constant: 10),
            saveButton.heightAnchor.constraint(equalToConstant: 26),
            clearButton.centerYAnchor.constraint(equalTo: testButton.centerYAnchor),
            clearButton.leadingAnchor.constraint(equalTo: saveButton.trailingAnchor, constant: 10),
            clearButton.heightAnchor.constraint(equalToConstant: 26),
            cleanupButton.centerYAnchor.constraint(equalTo: testButton.centerYAnchor),
            cleanupButton.leadingAnchor.constraint(equalTo: clearButton.trailingAnchor, constant: 10),
            cleanupButton.heightAnchor.constraint(equalToConstant: 26),
            cleanupButton.trailingAnchor.constraint(lessThanOrEqualTo: root.trailingAnchor, constant: -26),

            actionDivider.topAnchor.constraint(equalTo: testButton.bottomAnchor, constant: 14),
            actionDivider.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 26),
            actionDivider.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -26),
            actionDivider.heightAnchor.constraint(equalToConstant: 1),

            bidirectionalNowButton.topAnchor.constraint(equalTo: actionDivider.bottomAnchor, constant: 12),
            bidirectionalNowButton.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 26),
            bidirectionalNowButton.heightAnchor.constraint(equalToConstant: 30),
            bidirectionalNowButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 136),
            uploadNowButton.centerYAnchor.constraint(equalTo: bidirectionalNowButton.centerYAnchor),
            uploadNowButton.leadingAnchor.constraint(equalTo: bidirectionalNowButton.trailingAnchor, constant: 10),
            uploadNowButton.heightAnchor.constraint(equalToConstant: 30),
            uploadNowButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 136),
            downloadNowButton.centerYAnchor.constraint(equalTo: uploadNowButton.centerYAnchor),
            downloadNowButton.leadingAnchor.constraint(equalTo: uploadNowButton.trailingAnchor, constant: 10),
            downloadNowButton.heightAnchor.constraint(equalToConstant: 30),
            downloadNowButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 136),
            downloadNowButton.trailingAnchor.constraint(lessThanOrEqualTo: root.trailingAnchor, constant: -26),

            footerLabel.topAnchor.constraint(equalTo: uploadNowButton.bottomAnchor, constant: 12),
            footerLabel.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 26),
            footerLabel.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -26),
            footerLabel.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -16)
        ])

        refreshLayerColors()
        root.layoutSubtreeIfNeeded()
        let fittingHeight = root.fittingSize.height
        if fittingHeight > 300 {
            window.setContentSize(NSSize(width: 600, height: fittingHeight))
        }
    }

    private var theme: String = ReaderTheme.defaultTheme

    func applyAppearance(_ appearance: NSAppearance?) {
        window?.appearance = appearance
        window?.backgroundColor = DesignTokens.bg(theme)
        refreshLayerColors()
    }

    func applyTheme(_ theme: String) {
        self.theme = theme
        applyAppearance(NSAppearance(named: ReaderTheme.isDark(theme) ? .darkAqua : .aqua))
    }

    private func refreshLayerColors() {
        self.settingsRootView?.layer?.backgroundColor = DesignTokens.bg(theme).cgColor
        self.settingsCardView?.layer?.backgroundColor = DesignTokens.card(theme).cgColor
        self.settingsCardView?.layer?.borderColor = DesignTokens.line(theme).cgColor
        self.settingsDividerView?.layer?.backgroundColor = DesignTokens.line(theme).cgColor
        self.settingsActionDividerView?.layer?.backgroundColor = DesignTokens.line(theme).cgColor
    }

    func focusInitialField() {
        guard let window else { return }
        // Focus a non-secure field first; macOS otherwise pops up the saved
        // password panel as soon as the settings sheet appears.
        let target: NSView = sync.username.isEmpty ? accountField : serverField
        window.initialFirstResponder = target
        window.makeFirstResponder(target)
    }

    private func makeFormLabel(_ text: String) -> NSTextField {
        let label = NSTextField(labelWithString: text)
        label.font = NSFont.systemFont(ofSize: 12, weight: .medium)
        label.textColor = .secondaryLabelColor
        label.alignment = .right
        return label
    }

    private func makeReadOnlyValue(_ text: String) -> NSTextField {
        let label = NSTextField(labelWithString: text)
        label.font = NSFont.systemFont(ofSize: 12)
        label.textColor = .labelColor
        return label
    }

    private func updateLastSyncLabel() {
        if let date = sync.lastCompletedAt {
            let formatted = DateFormatter.localizedString(from: date, dateStyle: .medium, timeStyle: .short)
            lastSyncLabel.stringValue = L("上次同步：\(formatted)", "Last sync: \(formatted)")
        } else {
            lastSyncLabel.stringValue = L("上次同步：尚未同步", "Last sync: never")
        }
    }

    private func setStatus(_ text: String, color: NSColor) {
        statusLabel.stringValue = text
        statusLabel.textColor = color
        statusLabel.toolTip = text
    }

    private var selectedProvider: ZenWebDAVProvider {
        let providers = ZenWebDAVProvider.allCases
        let index = providerPopup.indexOfSelectedItem
        guard providers.indices.contains(index) else { return .jianguoyun }
        return providers[index]
    }

    private var selectedLayout: ZenRemoteLayout {
        let layouts = ZenRemoteLayout.allCases
        let index = layoutControl.selectedSegment
        guard layouts.indices.contains(index) else { return .easyread }
        return layouts[index]
    }

    private func passwordHintText(for provider: ZenWebDAVProvider) -> String {
        if !sync.isConfigured && sync.hasServerAndAccount {
            return L(
                "这个版本请再输入一次密码（最后一次）。保存后会改用稳定的钥匙串标识，以后修改或重建 EasyRead 都不再需要重新输入，也不会弹出系统授权窗口。",
                "Enter the password one last time. Saving migrates it to a stable keychain identity, so later EasyRead rebuilds never ask for it again or show the macOS authorization dialog."
            )
        }
        return provider.passwordHint
            + L(" 密码只保存在 macOS 钥匙串，读取时不会弹出系统授权窗口。",
                " The password is stored only in the macOS Keychain and read without a system authorization dialog.")
    }

    @objc private func providerChanged() {
        let provider = selectedProvider
        let previous = lastSelectedProvider
        lastSelectedProvider = provider
        if previous != provider {
            // Do not leave another provider's well-known URL in the field:
            // new installs start with the Jianguoyun root, and switching to
            // Nextcloud or a custom server without editing it would look
            // correct while pointing at the wrong host.
            let current = serverField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            let templateValues = Set(
                ZenWebDAVProvider.allCases.map(\.serverPlaceholder)
                    + [ZenReaderSync.defaultServer]
            )
            if current.isEmpty || templateValues.contains(current) {
                serverField.stringValue = provider == .jianguoyun ? ZenReaderSync.defaultServer : ""
            }
        }
        serverField.placeholderString = provider.serverPlaceholder
        serverHintLabel.stringValue = provider.serverHint
        passwordHintLabel.stringValue = passwordHintText(for: provider)
        setStatus(
            L("已切换到 \(provider.title)；保存配置后生效", "Switched to \(provider.title); save to apply"),
            color: .secondaryLabelColor
        )
    }

    @objc private func layoutChanged() {
        layoutHintLabel.stringValue = selectedLayout.hint
        setStatus(
            L("云端目录：\(selectedLayout.folderPath)；保存配置后生效",
              "Cloud folder: \(selectedLayout.folderPath); save to apply"),
            color: .secondaryLabelColor
        )
    }

    private func persistSettings() -> Bool {
        do {
            try sync.saveSettings(
                server: serverField.stringValue,
                username: accountField.stringValue,
                password: passwordField.stringValue.isEmpty ? nil : passwordField.stringValue,
                provider: selectedProvider,
                remoteLayout: selectedLayout
            )
            sync.autoSyncEnabled = autoSyncCheckbox.state == .on
            return true
        } catch {
            setStatus(error.localizedDescription, color: .systemOrange)
            return false
        }
    }

    @objc private func closeClicked() {
        closeSheet()
    }

    @objc private func saveClicked() {
        guard persistSettings() else { return }
        closeSheet()
        onSaved?()
    }

    @objc private func bidirectionalNowClicked() {
        startManualAction(
            unavailable: L("双向同步入口不可用，请关闭窗口后重试。", "Bidirectional sync handler is unavailable. Close this window and try again."),
            checking: L("正在双向合并书籍与阅读进度…", "Merging books and reading positions…"),
            request: onRequestBidirectional
        )
    }

    @objc private func uploadNowClicked() {
        startManualAction(
            unavailable: L("上传入口不可用，请关闭窗口后重试。", "The upload handler is unavailable. Close this window and try again."),
            checking: L("正在检查云端与本机的书籍…", "Checking books in the cloud and on this Mac…"),
            request: onRequestUpload
        )
    }

    @objc private func downloadNowClicked() {
        startManualAction(
            unavailable: L("下载入口不可用，请关闭窗口后重试。", "The download handler is unavailable. Close this window and try again."),
            checking: L("正在下载云端书籍与阅读进度…", "Downloading cloud books and positions…"),
            request: onRequestDownload
        )
    }

    private func startManualAction(unavailable: String, checking: String, request: (() -> Void)?) {
        guard !isTesting, !isManualSyncing, !isCleaning else { return }
        guard persistSettings() else { return }
        guard let request else {
            setStatus(unavailable, color: .systemOrange)
            return
        }
        isManualSyncing = true
        setManualBusy(true)
        setStatus(checking, color: .secondaryLabelColor)
        request()
    }

    /// Live phase from the background sync. Automatic syncs stay silent here;
    /// only a manual upload/download drives this window's status line.
    func showSyncProgress(_ stage: ZenSyncStage) {
        guard isManualSyncing else { return }
        setStatus(stage.shortText, color: .secondaryLabelColor)
    }

    func finishManualSync(message: String, success: Bool) {
        guard isManualSyncing else { return }
        isManualSyncing = false
        setManualBusy(false)
        if success {
            updateLastSyncLabel()
        }
        let text = success
            ? L("同步完成 · \(message)", "Sync complete · \(message)")
            : message
        setStatus(text, color: success ? .systemGreen : .systemOrange)
    }

    private func setManualBusy(_ busy: Bool) {
        bidirectionalNowButton.isEnabled = !busy
        uploadNowButton.isEnabled = !busy
        downloadNowButton.isEnabled = !busy
        testButton.isEnabled = !busy
        saveButton.isEnabled = !busy
        clearButton.isEnabled = !busy
        cleanupButton.isEnabled = !busy
        if busy {
            syncSpinner.isHidden = false
            syncSpinner.startAnimation(nil)
            cancelButton.isHidden = false
            cancelButton.isEnabled = true
        } else {
            syncSpinner.stopAnimation(nil)
            syncSpinner.isHidden = true
            cancelButton.isHidden = true
        }
    }

    /// Stops the running sync pass.
    ///
    /// The kernel checks the flag between batches, so the pass ends after the
    /// request that is already on the wire.
    @objc private func cancelClicked() {
        sync.cancelSync()
        cancelButton.isEnabled = false
        setStatus(L("正在取消同步…", "Cancelling the sync…"), color: .secondaryLabelColor)
    }

    @objc private func cleanupClicked() {
        guard !isCleaning, !isTesting, !isManualSyncing else { return }
        guard persistSettings() else { return }
        guard sync.hasServerAndAccount, sync.isConfigured else {
            setStatus(L("请先保存 WebDAV 账号和应用密码，再清理残留文件。",
                        "Save the WebDAV account and app password first, then clean leftovers."),
                      color: .systemOrange)
            return
        }
        isCleaning = true
        setManualBusy(true)
        setStatus(L("正在清理云端残留文件…", "Cleaning leftover cloud files…"), color: .secondaryLabelColor)
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            do {
                let removed = try ZenReaderSync.shared.cleanupOrphanCloudFiles()
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.isCleaning = false
                    self.setManualBusy(false)
                    self.setStatus(
                        removed > 0
                            ? L("已清理 \(removed) 个云端残留文件", "Removed \(removed) leftover cloud files")
                            : L("没有需要清理的云端残留文件", "No leftover cloud files to clean"),
                        color: removed > 0 ? .systemGreen : .secondaryLabelColor
                    )
                }
            } catch {
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.isCleaning = false
                    self.setManualBusy(false)
                    self.setStatus(error.localizedDescription, color: .systemOrange)
                }
            }
        }
    }

    @objc private func testClicked() {
        guard !isTesting, !isManualSyncing, !isCleaning else { return }
        isTesting = true
        testButton.isEnabled = false
        saveButton.isEnabled = false
        setStatus(L("正在测试连接…", "Testing connection…"), color: .secondaryLabelColor)

        let server = serverField.stringValue
        let account = accountField.stringValue
        let password = passwordField.stringValue
        let layout = selectedLayout
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self else { return }
            do {
                let count = try ZenReaderSync.shared.testConnection(
                    server: server,
                    username: account,
                    password: password,
                    remoteLayout: layout
                )
                DispatchQueue.main.async {
                    self.finishTest(
                        status: count == 0
                            ? L("连接成功；云端还没有进度快照，首次同步会自动创建目录",
                                "Connected; no progress snapshots yet. The folder is created on the first sync.")
                            : L("连接成功，发现 \(count) 个进度快照", "Connected; \(count) progress snapshots found"),
                        color: .systemGreen
                    )
                }
            } catch {
                DispatchQueue.main.async {
                    self.finishTest(status: error.localizedDescription, color: .systemOrange)
                }
            }
        }
    }

    private func finishTest(status: String, color: NSColor) {
        isTesting = false
        testButton.isEnabled = true
        saveButton.isEnabled = true
        setStatus(status, color: color)
    }

    @objc private func clearClicked() {
        guard !isManualSyncing, let window else { return }
        let alert = NSAlert()
        alert.messageText = L("清除 WebDAV 同步配置？", "Clear WebDAV sync settings?")
        alert.informativeText = L(
            "会移除本机保存的服务器地址、账号、服务商选择和钥匙串中的密码。不会清空书架，也不会删除书籍文件或云端上的快照。",
            "This removes the saved server, account, provider choice, and password from this Mac. It does not clear the bookshelf or delete book files or cloud snapshots."
        )
        alert.alertStyle = .warning
        alert.addButton(withTitle: L("清除配置", "Clear"))
        alert.addButton(withTitle: L("取消", "Cancel"))
        alert.beginSheetModal(for: window) { [weak self] response in
            guard let self, response == .alertFirstButtonReturn else { return }
            self.sync.clearSettings()
            self.serverField.stringValue = ZenReaderSync.defaultServer
            self.accountField.stringValue = ""
            self.passwordField.stringValue = ""
            self.passwordField.placeholderString = L("WebDAV 密码或应用密码", "WebDAV or app password")
            self.providerPopup.selectItem(at: 0)
            self.lastSelectedProvider = .jianguoyun
            self.layoutControl.selectedSegment = 0
            self.serverField.placeholderString = ZenWebDAVProvider.jianguoyun.serverPlaceholder
            self.serverHintLabel.stringValue = ZenWebDAVProvider.jianguoyun.serverHint
            self.passwordHintLabel.stringValue = self.passwordHintText(for: .jianguoyun)
            self.layoutHintLabel.stringValue = ZenRemoteLayout.easyread.hint
            self.setStatus(L("已清除本机保存的同步配置", "Saved sync settings were cleared"), color: .secondaryLabelColor)
            self.onCleared?()
        }
    }

    private func closeSheet() {
        guard let window else { return }
        if let parent = window.sheetParent {
            parent.endSheet(window)
        } else {
            window.close()
        }
    }
}

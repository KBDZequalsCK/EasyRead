import AppKit
import CoreFoundation
import CryptoKit
import Foundation
import PDFKit
import Security
import UniformTypeIdentifiers
import WebKit

final class MainViewController: NSViewController, NSMenuItemValidation {
    private let store = LibraryStore()
    private let sidebar = SidebarViewController()
    private let reader = ReaderViewController()
    private let rootView = NSView()
    private let divider = NSView()
    private var sidebarWidthConstraint: NSLayoutConstraint!
    private var dividerWidthConstraint: NSLayoutConstraint!
    private var sidebarVisible = true
    private let minimumContentSize = NSSize(width: 860, height: 560)
    private let autoSyncMinimumInterval: TimeInterval = 180
    private let zenAutoSyncMinimumInterval: TimeInterval = 300
    private static let activeShelfKey = "ActiveLibraryShelf"
    private static let legacyActiveLibraryKey = "ActiveLibrarySource"
    private var isSyncing = false
    private var isScanningFolder = false
    private var lastSyncDate: Date?
    private var isZenSyncing = false
    private var lastZenSyncDate: Date?
    private var zenSettingsController: ZenSyncSettingsWindowController?
    private var activationObserver: NSObjectProtocol?
    private var resignActiveObserver: NSObjectProtocol?
    private var languageObserver: NSObjectProtocol?
    private var isDark: Bool { reader.isDarkMode }
    private var activeShelf: LibraryShelf = {
        let defaults = UserDefaults.standard
        if let raw = defaults.string(forKey: MainViewController.activeShelfKey),
           let saved = LibraryShelf(rawValue: raw) {
            return saved
        }
        // Migrate the old three-way choice: anything that was not WebDAV is
        // now simply the folder shelf.
        if let raw = defaults.string(forKey: MainViewController.legacyActiveLibraryKey),
           let saved = BookSource(rawValue: raw) {
            let shelf: LibraryShelf = saved == .jianguoyun ? .webdav : .folder
            defaults.set(shelf.rawValue, forKey: MainViewController.activeShelfKey)
            return shelf
        }
        if ZenReaderSync.shared.isConfigured {
            return .webdav
        }
        return .folder
    }()

    private var activeBooks: [LibraryBook] {
        store.books
            .filter { activeShelf.contains($0.source) }
            .enumerated()
            .sorted { lhs, rhs in
                if lhs.element.lastActivityAt != rhs.element.lastActivityAt {
                    return lhs.element.lastActivityAt > rhs.element.lastActivityAt
                }
                // Same activity date (for example books imported together):
                // keep their existing shelf order instead of shuffling them.
                return lhs.offset < rhs.offset
            }
            .map(\.element)
    }

    deinit {
        if let activationObserver {
            NotificationCenter.default.removeObserver(activationObserver)
        }
        if let resignActiveObserver {
            NotificationCenter.default.removeObserver(resignActiveObserver)
        }
        if let languageObserver {
            NotificationCenter.default.removeObserver(languageObserver)
        }
    }

    override func loadView() {
        rootView.wantsLayer = true
        rootView.layer?.backgroundColor = NSColor.white.cgColor

        addChild(sidebar)
        addChild(reader)

        divider.wantsLayer = true
        divider.layer?.backgroundColor = NSColor(calibratedWhite: 0.83, alpha: 1).cgColor

        rootView.addSubview(sidebar.view)
        rootView.addSubview(divider)
        rootView.addSubview(reader.view)

        sidebar.view.translatesAutoresizingMaskIntoConstraints = false
        divider.translatesAutoresizingMaskIntoConstraints = false
        reader.view.translatesAutoresizingMaskIntoConstraints = false
        sidebarWidthConstraint = sidebar.view.widthAnchor.constraint(equalToConstant: 300)
        dividerWidthConstraint = divider.widthAnchor.constraint(equalToConstant: 1)
        NSLayoutConstraint.activate([
            sidebar.view.leadingAnchor.constraint(equalTo: rootView.leadingAnchor),
            sidebar.view.topAnchor.constraint(equalTo: rootView.topAnchor),
            sidebar.view.bottomAnchor.constraint(equalTo: rootView.bottomAnchor),
            sidebarWidthConstraint,
            divider.leadingAnchor.constraint(equalTo: sidebar.view.trailingAnchor),
            divider.topAnchor.constraint(equalTo: rootView.topAnchor),
            divider.bottomAnchor.constraint(equalTo: rootView.bottomAnchor),
            dividerWidthConstraint,
            reader.view.leadingAnchor.constraint(equalTo: divider.trailingAnchor),
            reader.view.trailingAnchor.constraint(equalTo: rootView.trailingAnchor),
            reader.view.topAnchor.constraint(equalTo: rootView.topAnchor),
            reader.view.bottomAnchor.constraint(equalTo: rootView.bottomAnchor)
        ])

        view = rootView
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        sidebar.onImport = { [weak self] in self?.importBooks() }
        sidebar.onSync = { [weak self] in self?.syncCurrentLibrary() }
        sidebar.onUpload = { [weak self] in self?.performZenUpload() }
        sidebar.onDownload = { [weak self] in self?.performZenDownload() }
        sidebar.onBidirectionalSync = { [weak self] in
            self?.performZenSync(automatic: false, mode: .bidirectional, transfer: .both)
        }
        sidebar.onChooseFolder = { [weak self] in self?.chooseLibraryFolder() }
        sidebar.onClearLibrary = { [weak self] in self?.clearLibraryRecords() }
        sidebar.onToggleSidebar = { [weak self] in self?.toggleSidebar() }
        sidebar.onSelect = { [weak self] book in self?.openBook(book) }
        sidebar.onSwitchLibrary = { [weak self] library in self?.switchLibrary(to: library) }
        reader.onToggleSidebar = { [weak self] in self?.toggleSidebar() }
        reader.onThemeChanged = { [weak self] _ in self?.applyTheme() }
        reader.onChaptersRequested = { [weak self] book, completion in
            self?.loadChapters(for: book, completion: completion)
        }
        reader.onProgress = { [weak self] bookID, progress, textProgress, snippet, anchored, settled in
            self?.recordProgress(
                bookID: bookID,
                progress: progress,
                textProgress: textProgress,
                snippet: snippet,
                anchored: anchored,
                settled: settled
            )
        }
        sidebar.onDelete = { [weak self] book in
            self?.removeBook(book)
        }
        sidebar.onEditMetadata = { [weak self] book in
            self?.editBookMetadata(book)
        }
        sidebar.onDeleteFromCloud = { [weak self] book in
            self?.removeBookFromCloud(book)
        }
        sidebar.onZenSettings = { [weak self] in
            self?.showZenSyncSettings(startSync: false)
        }
        sidebar.setActiveShelf(activeShelf)
        refreshSidebar(scrollToTop: true)
        sidebar.setFolderStatus(.ready)
        // The Jianguoyun password is only read silently from this launch's
        // cache or the Keychain; launch never shows a keychain dialog.
        refreshZenStatusForCurrentConfiguration()
        refreshFolderStatus()
        sidebarVisible = !UserDefaults.standard.bool(forKey: "SidebarHidden")
        reader.setSidebarVisible(sidebarVisible)
        applySidebarVisibility(animated: false)
        applyTheme()

        DispatchQueue.main.async { [weak self] in
            self?.activateCurrentLibraryOnLaunch()
        }
        activationObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.syncOnActivation()
        }
        resignActiveObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didResignActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.store.flushPendingSave()
            self?.syncZenOnResignActive()
        }
        languageObserver = NotificationCenter.default.addObserver(
            forName: .appLanguageDidChange,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.applyLanguage()
        }
    }

    private func applyLanguage() {
        view.window?.title = "EasyRead"
        sidebar.applyLanguage()
        reader.applyLanguage()
    }

    private func refreshSidebar(scrollToTop: Bool = false) {
        sidebar.reload(books: activeBooks, scrollToTop: scrollToTop)
        reader.closeBookIfNotInLibrary(Set(activeBooks.map(\.id)))
    }

    /// Opening a book counts as reading activity, so the shelf re-sorts and
    /// the book the user just picked moves to the top immediately.
    private func openBook(_ book: LibraryBook) {
        var updated = store.books.first(where: { $0.id == book.id }) ?? book
        updated.lastOpenedAt = Date()
        store.update(updated)
        // Start parsing before the shelf rebuilds, so the book is already on
        // its way to the saved page when the sidebar finishes.
        reader.show(book: updated)
        refreshSidebar()
    }

    private func loadChapters(for book: LibraryBook, completion: @escaping ([ReaderChapter]) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async {
            let url = URL(fileURLWithPath: book.path)
            let chapters: [ReaderChapter]
            if book.format != "PDF", book.format != "CBZ",
               let coreChapters = BookImporter.coreChapters(for: url), !coreChapters.isEmpty {
                chapters = coreChapters
            } else {
                chapters = ZenReaderSync.shared.chapters(for: book)
            }
            DispatchQueue.main.async {
                completion(chapters)
            }
        }
    }

    @objc func showFindFromMenu(_ sender: Any?) {
        reader.showFind(nil)
    }

    /// Current reading theme name, for building menu checkmarks outside this class.
    var currentReadingThemeName: String { reader.currentThemeName }

    @objc func selectThemeFromMenu(_ sender: NSMenuItem) {
        guard let theme = sender.representedObject as? String else { return }
        reader.setTheme(theme)
    }

    @objc func cycleThemeFromMenu(_ sender: NSMenuItem) {
        reader.toggleTheme()
    }

    @objc func togglePublisherStyles(_ sender: NSMenuItem) {
        let enabled = !UserDefaults.standard.bool(forKey: "ReaderPublisherStyles")
        UserDefaults.standard.set(enabled, forKey: "ReaderPublisherStyles")
        sender.state = enabled ? .on : .off
        reader.setPublisherStyles(enabled)
    }

    @objc func addBookmarkFromMenu(_ sender: Any?) {
        reader.addBookmark()
    }

    @objc func addNoteFromMenu(_ sender: Any?) {
        reader.addNote()
    }

    @objc func showBookmarksFromMenu(_ sender: Any?) {
        reader.showBookmarks()
    }

    private func activateCurrentLibraryOnLaunch() {
        switch activeShelf {
        case .folder:
            scanFolderLibrary(showStatus: false)
        case .webdav:
            maybeAutoSyncZen()
        }
    }

    private func switchLibrary(to shelf: LibraryShelf) {
        guard shelf != activeShelf else { return }
        activeShelf = shelf
        UserDefaults.standard.set(shelf.rawValue, forKey: Self.activeShelfKey)
        sidebar.setActiveShelf(shelf)
        refreshSidebar(scrollToTop: true)

        switch shelf {
        case .folder:
            sidebar.setFolderStatus(.ready)
            scanFolderLibrary(showStatus: true)
        case .webdav:
            refreshZenStatusForCurrentConfiguration()
            maybeAutoSyncZen()
        }
    }

    override func viewDidAppear() {
        super.viewDidAppear()
        applyTheme()
        stabilizeWindow()
        presentLibraryLoadWarningIfNeeded()
    }

    private var didPresentLibraryLoadWarning = false

    private func presentLibraryLoadWarningIfNeeded() {
        guard !didPresentLibraryLoadWarning, let warning = store.loadErrorMessage else { return }
        didPresentLibraryLoadWarning = true
        let alert = NSAlert()
        alert.messageText = L("书架文件读取异常", "Bookshelf file could not be read")
        alert.informativeText = warning
        alert.alertStyle = .warning
        alert.addButton(withTitle: L("知道了", "OK"))
        alert.runModal()
    }

    private func applyTheme() {
        applyTheme(theme: reader.currentThemeName)
    }

    /// Applies the active reading theme to the whole window, not only the page:
    /// the sidebar, the toolbar band, the window background and titlebar, and
    /// any open settings window all come from the same palette.
    private func applyTheme(theme: String) {
        let appearance = NSAppearance(named: ReaderTheme.isDark(theme) ? .darkAqua : .aqua)
        NSApp.appearance = appearance
        if let window = view.window {
            window.appearance = appearance
            window.titlebarAppearsTransparent = true
            window.backgroundColor = DesignTokens.surface(theme)
        }
        zenSettingsController?.applyTheme(theme)
        rootView.layer?.backgroundColor = DesignTokens.surface(theme).cgColor
        divider.layer?.backgroundColor = DesignTokens.line(theme).cgColor
        sidebar.applyTheme(theme: theme)
        onThemeApplied?(theme)
    }

    /// Extra chrome (the privacy window) that also follows the theme.
    var onThemeApplied: ((String) -> Void)?

    private func syncOnActivation() {
        switch activeShelf {
        case .folder:
            guard !isSyncing else { return }
            if let lastSyncDate, Date().timeIntervalSince(lastSyncDate) < autoSyncMinimumInterval {
                return
            }
            scanFolderLibrary(showStatus: false)
        case .webdav:
            maybeAutoSyncZen()
        }
    }

    private func refreshZenStatusForCurrentConfiguration() {
        // `sidebar.setActiveLibrary` already rendered the stored live stage.
        // Replacing it with “ready” here would hide a running sync.
        guard !isZenSyncing else { return }
        let sync = ZenReaderSync.shared
        if sync.isConfigured {
            sidebar.setZenStatus(.ready(lastSync: sync.lastCompletedAt))
        } else if sync.hasServerAndAccount {
            sidebar.setZenStatus(.needsPassword)
        } else {
            sidebar.setZenStatus(.notConfigured)
        }
    }

    private func syncZenOnResignActive() {
        guard activeShelf == .webdav else { return }
        guard ZenReaderSync.shared.autoSyncEnabled else { return }
        guard ZenReaderSync.shared.isConfigured, !isZenSyncing else { return }
        if let lastZenSyncDate, Date().timeIntervalSince(lastZenSyncDate) < 60 {
            return
        }
        performZenSync(automatic: true, transfer: .both)
    }

    private func maybeAutoSyncZen() {
        guard activeShelf == .webdav else { return }
        guard ZenReaderSync.shared.hasServerAndAccount else {
            sidebar.setZenStatus(.notConfigured)
            return
        }
        guard ZenReaderSync.shared.isConfigured else {
            sidebar.setZenStatus(.needsPassword)
            return
        }
        guard ZenReaderSync.shared.autoSyncEnabled else { return }
        guard !isZenSyncing else { return }
        if let lastZenSyncDate, Date().timeIntervalSince(lastZenSyncDate) < zenAutoSyncMinimumInterval {
            return
        }
        performZenSync(automatic: true, transfer: .both)
    }

    private func syncCurrentLibrary() {
        switch activeShelf {
        case .folder:
            scanFolderLibrary(showStatus: true)
        case .webdav:
            performZenSync(automatic: false, mode: .bidirectional, transfer: .both)
        }
    }

    @objc func syncCurrentLibraryFromMenu() {
        syncCurrentLibrary()
    }

    @objc func chooseLibraryFolderFromMenu() {
        chooseLibraryFolder()
    }

    @objc func switchLibraryFromMenu(_ sender: NSMenuItem) {
        guard let raw = sender.representedObject as? String,
              let shelf = LibraryShelf(rawValue: raw) else { return }
        switchLibrary(to: shelf)
    }

    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
        switch menuItem.action {
        case #selector(syncCurrentLibraryFromMenu):
            menuItem.title = activeShelf == .folder
                ? L("扫描书库文件夹", "Scan Library Folder")
                : L("双向同步", "Sync Both Ways")
            return true
        case #selector(chooseLibraryFolderFromMenu):
            menuItem.isHidden = activeShelf == .webdav
            return activeShelf != .webdav
        case #selector(clearLibraryFromMenu):
            return !activeBooks.isEmpty
        case #selector(zenSettingsFromMenu), #selector(cleanupCloudOrphansFromMenu(_:)):
            return activeShelf == .webdav
        case #selector(selectThemeFromMenu(_:)):
            if let theme = menuItem.representedObject as? String {
                menuItem.state = theme == reader.currentThemeName ? .on : .off
            }
            return true
        case #selector(switchLibraryFromMenu(_:)):
            if let raw = menuItem.representedObject as? String,
               let shelf = LibraryShelf(rawValue: raw) {
                menuItem.title = shelf.title
                menuItem.image = NSImage(
                    systemSymbolName: shelf.symbolName,
                    accessibilityDescription: nil
                )
                menuItem.state = shelf == activeShelf ? .on : .off
            }
            return true
        default:
            return true
        }
    }

    /// Deletes files that belong only to entries already marked `isRemove = 1`.
    @objc func cleanupCloudOrphansFromMenu(_ sender: Any?) {
        guard activeShelf == .webdav, !isZenSyncing else { return }
        isZenSyncing = true
        sidebar.setZenBusy(true)
        sidebar.setZenStatus(.syncing(stage: .checking))
        DispatchQueue.global(qos: .utility).async { [weak self] in
            do {
                let removed = try ZenReaderSync.shared.cleanupOrphanCloudFiles()
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.isZenSyncing = false
                    self.sidebar.setZenBusy(false)
                    self.sidebar.setZenStatus(.notice(
                        removed > 0
                            ? L("已清理 \(removed) 个云端残留文件", "Removed \(removed) leftover cloud files")
                            : L("没有需要清理的云端残留文件", "No leftover cloud files to clean")
                    ))
                }
            } catch {
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.isZenSyncing = false
                    self.sidebar.setZenBusy(false)
                    self.sidebar.setZenStatus(.failed(error.localizedDescription))
                }
            }
        }
    }

    @objc func zenSettingsFromMenu() {
        guard activeShelf == .webdav else { return }
        showZenSyncSettings(startSync: false)
    }

    private func performZenSync(
        automatic: Bool,
        mode: ZenSyncMode = .bidirectional,
        transfer: ZenBookTransfer = .none,
        completion: ((String, Bool) -> Void)? = nil
    ) {
        guard activeShelf == .webdav else {
            completion?(L("请先切换到 WebDAV 书库。", "Switch to the WebDAV library first."), false)
            return
        }
        guard !isZenSyncing else {
            completion?(L("正在同步，请稍后再试。", "A sync is already running. Try again shortly."), false)
            return
        }
        guard ZenReaderSync.shared.hasServerAndAccount else {
            sidebar.setZenStatus(.notConfigured)
            if !automatic {
                showZenSyncSettings(startSync: true)
            }
            completion?(L("请先在同步设置里填写 WebDAV 账号和密码。",
                          "Enter your WebDAV account and password in sync settings first."), false)
            return
        }
        guard ZenReaderSync.shared.isConfigured else {
            sidebar.setZenStatus(.needsPassword)
            if !automatic {
                showZenSyncSettings(startSync: true)
            }
            completion?(ZenReaderSyncError.keychainReentryRequired.localizedDescription, false)
            return
        }

        isZenSyncing = true
        lastZenSyncDate = Date()
        sidebar.setZenStatus(.syncing(stage: .checking))
        sidebar.setZenBusy(true)
        let books = activeBooks

        DispatchQueue.global(qos: .utility).async { [weak self] in
            do {
                let (result, updates) = try ZenReaderSync.shared.sync(
                    books: books,
                    mode: mode,
                    transfer: transfer,
                    progress: { [weak self] stage in
                        DispatchQueue.main.async {
                            guard let self else { return }
                            self.sidebar.setZenStatus(.syncing(stage: stage))
                            self.zenSettingsController?.showSyncProgress(stage)
                        }
                    }
                )
                DispatchQueue.main.async {
                    guard let self else { return }
                    // Import first: removals run orphan cache cleanup over
                    // `store.books`, and a record that is not in the shelf yet
                    // would have its freshly downloaded file deleted.
                    // The whole pass is one batch, so `library.json` is
                    // written once instead of once per book.
                    self.store.beginBatch()
                    self.importZenBooks(result.importedBooks)
                    self.applyZenUpdates(updates)
                    self.applyZenRemovals(result.removedBookIDs)
                    self.store.updateObjectIDs(result.zenObjectIDByBookID)
                    self.applyZenProgressDisplay(result.zenProgressByBookID)
                    self.store.endBatch()
                    self.isZenSyncing = false
                    self.sidebar.setZenBusy(false)
                    ZenReaderSync.shared.lastCompletedAt = Date()
                    var message = self.transferMessage(transfer: transfer, result: result)
                        ?? self.syncMessage(for: mode, result: result)
                    if let warning = result.manifestWarning {
                        message += L("（云端清单未更新：\(warning)）",
                                     " (cloud manifest not updated: \(warning))")
                    }
                    if transfer == .none {
                        if let warning = result.manifestWarning {
                            self.sidebar.setZenStatus(.warning(summary: message, detail: warning))
                        } else {
                            self.sidebar.setZenStatus(self.syncStatus(for: mode, result: result))
                        }
                    } else if result.transferFailures.isEmpty && result.manifestWarning == nil {
                        self.sidebar.setZenStatus(.notice(
                            L("同步完成 · \(message)", "Sync complete · \(message)")
                        ))
                    } else {
                        self.sidebar.setZenStatus(.warning(
                            summary: self.transferSummary(transfer: transfer, result: result),
                            detail: message
                        ))
                    }
                    completion?(message, result.transferFailures.isEmpty)
                }
            } catch {
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.isZenSyncing = false
                    self.sidebar.setZenBusy(false)
                    self.sidebar.setZenStatus(.failed(error.localizedDescription))
                    if !automatic {
                        self.presentZenSyncError(error)
                    }
                    completion?(error.localizedDescription, false)
                }
            }
        }
    }

    /// Upload action for the Jianguoyun library: adds the local books that the
    /// cloud does not have and pushes this Mac's real reading positions.
    private func performZenUpload(completion: ((String, Bool) -> Void)? = nil) {
        guard activeShelf == .webdav else {
            let message = L("请先切换到 WebDAV 书库。", "Switch to the WebDAV library first.")
            sidebar.setZenStatus(.notice(message))
            completion?(message, false)
            return
        }
        guard !isZenSyncing else {
            let message = L("正在同步，请稍后再试。", "A sync is already running. Try again shortly.")
            sidebar.setZenStatus(.notice(message))
            completion?(message, false)
            return
        }
        guard ZenReaderSync.shared.hasServerAndAccount else {
            sidebar.setZenStatus(.notConfigured)
            showZenSyncSettings(startSync: false)
            completion?(L("请先在设置里填写 WebDAV 账号和密码。",
                          "Enter your WebDAV account and password in settings first."), false)
            return
        }
        guard ZenReaderSync.shared.isConfigured else {
            sidebar.setZenStatus(.needsPassword)
            showZenSyncSettings(startSync: false)
            completion?(ZenReaderSyncError.keychainReentryRequired.localizedDescription, false)
            return
        }

        isZenSyncing = true
        lastZenSyncDate = Date()
        sidebar.setZenStatus(.syncing(stage: .checking))
        sidebar.setZenBusy(true)
        let books = activeBooks

        DispatchQueue.global(qos: .utility).async { [weak self] in
            do {
                let plan = try ZenReaderSync.shared.syncPlan(books: books)
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.isZenSyncing = false
                    guard self.confirmZenUpload(plan) else {
                        self.sidebar.setZenBusy(false)
                        self.sidebar.setZenStatus(.ready(
                            lastSync: ZenReaderSync.shared.lastCompletedAt
                        ))
                        completion?(L("已取消上传", "Upload canceled"), false)
                        return
                    }
                    self.performZenSync(
                        automatic: false,
                        mode: .uploadLocal,
                        transfer: .upload,
                        completion: completion
                    )
                }
            } catch {
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.isZenSyncing = false
                    self.sidebar.setZenBusy(false)
                    self.sidebar.setZenStatus(.failed(error.localizedDescription))
                    self.presentZenSyncError(error)
                    completion?(error.localizedDescription, false)
                }
            }
        }
    }

    /// Download action: pulls cloud books missing on this Mac and applies newer
    /// cloud reading positions. It never uploads or modifies cloud data.
    private func performZenDownload(completion: ((String, Bool) -> Void)? = nil) {
        guard activeShelf == .webdav else {
            let message = L("请先切换到 WebDAV 书库。", "Switch to the WebDAV library first.")
            sidebar.setZenStatus(.notice(message))
            completion?(message, false)
            return
        }
        guard !isZenSyncing else {
            let message = L("正在同步，请稍后再试。", "A sync is already running. Try again shortly.")
            sidebar.setZenStatus(.notice(message))
            completion?(message, false)
            return
        }
        guard ZenReaderSync.shared.hasServerAndAccount else {
            sidebar.setZenStatus(.notConfigured)
            showZenSyncSettings(startSync: false)
            completion?(L("请先在设置里填写 WebDAV 账号和密码。",
                          "Enter your WebDAV account and password in settings first."), false)
            return
        }
        guard ZenReaderSync.shared.isConfigured else {
            sidebar.setZenStatus(.needsPassword)
            showZenSyncSettings(startSync: false)
            completion?(ZenReaderSyncError.keychainReentryRequired.localizedDescription, false)
            return
        }
        performZenSync(
            automatic: false,
            mode: .downloadRemote,
            transfer: .download,
            completion: completion
        )
    }

    private func confirmZenUpload(_ plan: ZenSyncPlan) -> Bool {
        if plan.uploadCount == 0 && plan.matched == 0 {
            sidebar.setZenStatus(.notice(L("本机书库是空的，没有可上传的内容。",
                                           "The local library is empty; nothing to upload.")))
            return false
        }

        let formatter = ByteCountFormatter()
        formatter.countStyle = .file
        let sizeText = formatter.string(fromByteCount: plan.uploadBytes)
        let preview = plan.uploadTitles.prefix(5).joined(separator: "、")
        let more = plan.uploadTitles.count > 5 ? "…" : ""

        var summary: [String] = []
        if plan.uploadCount > 0 {
            summary.append(L("上传 \(plan.uploadCount) 本云端还没有的本机书籍（共 \(sizeText)）：\(preview)\(more)",
                             "Upload \(plan.uploadCount) local book(s) not yet in the cloud (\(sizeText)): \(preview)\(more)"))
        }
        if plan.matched > 0 {
            summary.append(L("检查 \(plan.matched) 本两边都有的书，上传其中这台 Mac 读过的进度",
                             "Check \(plan.matched) matched book(s) and upload positions read on this Mac"))
        }

        let alert = NSAlert()
        alert.messageText = L("上传本机书籍与进度到 WebDAV？",
                              "Upload local books and positions to WebDAV?")
        alert.informativeText = summary.joined(separator: "\n") + "\n\n" + L(
            "会写入一个新快照；不会删除云端书籍。旧快照目录会在新快照提交后被回收，云端只保留当前这一份。只会上传这台 Mac 真正读过的书，其他书的云端进度保持原样。",
            "A new snapshot is written; cloud books and older snapshots are never deleted. Only books read on this Mac are pushed; other cloud positions stay unchanged."
        )
        alert.alertStyle = .informational
        alert.addButton(withTitle: L("上传到云端", "Upload to Cloud"))
        alert.addButton(withTitle: L("取消", "Cancel"))
        return alert.runModal() == .alertFirstButtonReturn
    }

    private func importZenBooks(_ books: [LibraryBook]) {
        guard !books.isEmpty else { return }
        var shelfPaths = Set(store.books.map {
            URL(fileURLWithPath: $0.path).standardizedFileURL.path
        })
        var added = false
        for book in books {
            let path = URL(fileURLWithPath: book.path).standardizedFileURL.path
            // Re-importing a file that already has a shelf record must not
            // replace that record: `store.add` removes by path, which used to
            // reset a newer local position to the cloud's older one.
            guard !shelfPaths.contains(path) else { continue }
            store.add(book)
            shelfPaths.insert(path)
            added = true
        }
        guard added else { return }
        if activeShelf == .webdav {
            refreshSidebar(scrollToTop: true)
        }
    }

    /// A one-line summary for the sidebar. Failure details stay in the tooltip
    /// and in the sync settings window so the library bar never gets cut off.
    private func transferSummary(transfer: ZenBookTransfer, result: ZenSyncResult) -> String {
        var parts: [String] = []
        if result.downloadedBooks > 0 {
            parts.append(L("下载 \(result.downloadedBooks) 本", "\(result.downloadedBooks) downloaded"))
        }
        if result.uploadedBooks > 0 {
            parts.append(L("上传 \(result.uploadedBooks) 本", "\(result.uploadedBooks) uploaded"))
        }
        if result.pulled > 0 {
            parts.append(L("更新 \(result.pulled) 本进度", "\(result.pulled) positions updated"))
        }
        if result.pushed > 0 {
            parts.append(L("上传 \(result.pushed) 本进度", "\(result.pushed) positions uploaded"))
        }
        if !result.removedBookIDs.isEmpty {
            parts.append(L("移除云端已删除 \(result.removedBookIDs.count) 本",
                           "\(result.removedBookIDs.count) cloud-deleted books removed locally"))
        }
        if result.orphanBlobsRemoved > 0 {
            parts.append(L("清理 \(result.orphanBlobsRemoved) 个云端残留文件",
                           "cleaned \(result.orphanBlobsRemoved) leftover cloud files"))
        }
        if !result.transferFailures.isEmpty {
            parts.append(L("\(result.transferFailures.count) 本失败", "\(result.transferFailures.count) failed"))
        }
        if parts.isEmpty {
            switch transfer {
            case .download:
                return L("云端没有需要下载的书籍", "No new books in the cloud")
            case .upload:
                return L("没有需要上传的本机书籍", "No new books on this Mac to upload")
            case .both:
                return L("书籍与进度已是最新", "Books and positions are up to date")
            case .none:
                return ""
            }
        }
        return parts.joined(separator: L("，", ", "))
    }

    private func transferMessage(transfer: ZenBookTransfer, result: ZenSyncResult) -> String? {
        guard transfer != .none else { return nil }
        var parts: [String] = []
        if result.downloadedBooks > 0 {
            parts.append(L("下载 \(result.downloadedBooks) 本书及阅读进度",
                           "\(result.downloadedBooks) books and positions downloaded"))
        }
        if result.uploadedBooks > 0 {
            parts.append(L("上传 \(result.uploadedBooks) 本书及阅读进度",
                           "\(result.uploadedBooks) books and positions uploaded"))
        }
        if result.pulled > 0 {
            parts.append(L("更新 \(result.pulled) 本进度", "\(result.pulled) positions updated"))
        }
        if result.pushed > 0 {
            parts.append(L("上传 \(result.pushed) 本进度", "\(result.pushed) positions uploaded"))
        }
        if !result.removedBookIDs.isEmpty {
            parts.append(L("移除云端已删除 \(result.removedBookIDs.count) 本",
                           "\(result.removedBookIDs.count) cloud-deleted books removed locally"))
        }
        if result.orphanBlobsRemoved > 0 {
            parts.append(L("清理 \(result.orphanBlobsRemoved) 个云端残留文件",
                           "cleaned \(result.orphanBlobsRemoved) leftover cloud files"))
        }
        if parts.isEmpty {
            switch transfer {
            case .download:
                parts.append(L("云端没有需要下载的书籍", "No new books in the cloud"))
            case .upload:
                parts.append(L("没有需要上传的本机书籍", "No new books on this Mac to upload"))
            case .both:
                parts.append(L("书籍与进度已是最新", "Books and positions are up to date"))
            case .none:
                break
            }
        }
        if !result.transferFailures.isEmpty {
            parts.append(L("\(result.transferFailures.count) 本失败",
                           "\(result.transferFailures.count) failed"))
        }
        let message = parts.joined(separator: L("，", ", "))
        if let firstFailure = result.transferFailures.first {
            return message + L("（\(firstFailure)）", " (\(firstFailure))")
        }
        return message
    }

    private func syncStatus(for mode: ZenSyncMode, result: ZenSyncResult) -> ZenSyncStatus {
        switch mode {
        case .bidirectional:
            if result.pulled == 0 && result.pushed == 0 {
                return .upToDate(matched: result.matched)
            }
            return .completed(pulled: result.pulled, pushed: result.pushed, matched: result.matched)
        case .uploadLocal:
            if result.pushed == 0 {
                return .notice(L("没有可上传的本机进度", "No local positions to upload"))
            }
            return .completed(pulled: 0, pushed: result.pushed, matched: result.matched)
        case .downloadRemote:
            if result.pulled == 0 {
                return .notice(L("云端没有新的阅读进度", "No newer positions in the cloud"))
            }
            return .completed(pulled: result.pulled, pushed: 0, matched: result.matched)
        }
    }

    private func syncMessage(for mode: ZenSyncMode, result: ZenSyncResult) -> String {
        switch mode {
        case .bidirectional:
            if result.pulled == 0 && result.pushed == 0 {
                return L("阅读进度已是最新（匹配 \(result.matched) 本）",
                         "Reading positions are up to date (\(result.matched) matched)")
            }
            return L("已更新 \(result.pulled) 本，上传 \(result.pushed) 本",
                     "Updated \(result.pulled), uploaded \(result.pushed)")
        case .uploadLocal:
            if result.pushed == 0 {
                if result.matched == 0 {
                    return L("没有匹配到可上传的书", "No matching books to upload")
                }
                return L("没有可上传的本机进度（已匹配 \(result.matched) 本）",
                         "No local positions to upload (\(result.matched) matched)")
            }
            return L("已上传 \(result.pushed) 本书的阅读进度",
                     "Uploaded reading positions for \(result.pushed) books")
        case .downloadRemote:
            if result.pulled == 0 {
                if result.matched == 0 {
                    return L("没有匹配到可下载的书", "No matching books to download")
                }
                return L("云端没有新的阅读进度（已匹配 \(result.matched) 本）",
                         "No newer positions in the cloud (\(result.matched) matched)")
            }
            return L("已从云端更新 \(result.pulled) 本书的阅读进度",
                     "Applied cloud positions for \(result.pulled) books")
        }
    }

    private func applyZenUpdates(_ updates: [UUID: ZenProgressUpdate]) {
        guard !updates.isEmpty else { return }
        for (id, update) in updates {
            guard var book = store.books.first(where: { $0.id == id }) else { continue }
            let clamped = min(max(update.progress, 0), 1)
            book.progress = clamped
            if update.fromCloud && book.format != "PDF" {
                // Cloud positions are converted to the extracted-text metric;
                // opening the book must use that, not the pixel fraction.
                book.textProgress = clamped
            }
            book.progressUpdatedAt = update.updatedAt
            if update.fromCloud {
                // The new position comes with the sentence the phone shows.
                // Keep it so opening the book scrolls to that sentence instead
                // of reinterpreting a percentage of the scroll height.
                let locator = update.locatorText?
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                if book.format != "PDF", let locator, !locator.isEmpty {
                    book.zenLocatorText = locator
                    book.zenLocatorAnchor = clamped
                    book.localTextAnchor = locator
                    book.localTextAnchorProgress = clamped
                } else {
                    book.zenLocatorText = nil
                    book.zenLocatorAnchor = nil
                    book.localTextAnchor = nil
                    book.localTextAnchorProgress = nil
                }
            }
            store.update(book)
            sidebar.refresh(book: book)
            // Uploads keep the reader where the user already is; only cloud
            // positions should move an open book.
            if update.fromCloud {
                reader.applyExternalProgress(
                    bookID: id,
                    progress: book.progress,
                    textProgress: book.format == "PDF" ? nil : book.textProgress,
                    locatorText: book.zenLocatorText
                )
            }
        }
    }

    /// Stores the phone-style percentage exactly as the latest snapshot reports
    /// it. `applyZenUpdates` has already put the converted local anchor into
    /// `progress`; this only changes the number shown on the shelf.
    private func applyZenProgressDisplay(_ values: [UUID: Double]) {
        guard !values.isEmpty else { return }
        for (id, value) in values {
            guard var book = store.books.first(where: { $0.id == id }),
                  book.source == .jianguoyun else { continue }
            let clamped = min(max(value, 0), 1)
            guard book.zenProgress != clamped else { continue }
            book.zenProgress = clamped
            store.update(book)
            sidebar.refresh(book: book)
        }
    }

    private func applyZenRemovals(_ ids: [UUID]) {
        guard !ids.isEmpty else { return }
        let idSet = Set(ids)
        let removed = store.books.filter { idSet.contains($0.id) && $0.source == .jianguoyun }
        guard !removed.isEmpty else { return }
        store.remove(removed)
        reader.closeBookIfNotInLibrary(Set(store.books.map(\.id)))
        for book in removed where ZenBookCache.contains(book.path) {
            try? FileManager.default.removeItem(atPath: book.path)
        }
        refreshSidebar(scrollToTop: false)
    }

    private func showZenSyncSettings(startSync: Bool) {
        let theme = reader.currentThemeName
        let appearance = NSAppearance(named: ReaderTheme.isDark(theme) ? .darkAqua : .aqua)
        if let existing = zenSettingsController {
            existing.applyTheme(theme)
            existing.window?.makeKeyAndOrderFront(nil)
            return
        }
        let controller = ZenSyncSettingsWindowController(appearance: appearance)
        controller.onSaved = { [weak self] in
            guard let self, !self.isZenSyncing else { return }
            self.sidebar.setZenStatus(.ready(
                lastSync: ZenReaderSync.shared.lastCompletedAt
            ))
        }
        controller.onCleared = { [weak self] in
            guard let self, !self.isZenSyncing else { return }
            self.sidebar.setZenStatus(.notConfigured)
        }
        controller.onRequestUpload = { [weak self, weak controller] in
            guard let self else {
                controller?.finishManualSync(
                    message: L("上传入口不可用。", "The upload handler is unavailable."),
                    success: false
                )
                return
            }
            self.performZenUpload { message, success in
                controller?.finishManualSync(message: message, success: success)
            }
        }
        controller.onRequestBidirectional = { [weak self, weak controller] in
            guard let self else {
                controller?.finishManualSync(
                    message: L("双向同步入口不可用。", "Bidirectional sync handler is unavailable."),
                    success: false
                )
                return
            }
            self.performZenSync(automatic: false, mode: .bidirectional, transfer: .both) { message, success in
                controller?.finishManualSync(message: message, success: success)
            }
        }
        controller.onRequestDownload = { [weak self, weak controller] in
            guard let self else {
                controller?.finishManualSync(
                    message: L("下载入口不可用。", "The download handler is unavailable."),
                    success: false
                )
                return
            }
            self.performZenDownload { message, success in
                controller?.finishManualSync(message: message, success: success)
            }
        }
        zenSettingsController = controller
        guard let parent = view.window, let settingsWindow = controller.window else {
            controller.showWindow(nil)
            return
        }
        parent.beginSheet(settingsWindow) { [weak self] _ in
            if self?.zenSettingsController === controller {
                self?.zenSettingsController = nil
            }
        }
        controller.focusInitialField()
    }

    private func presentZenSyncError(_ error: Error) {
        let alert = NSAlert()
        alert.messageText = L("WebDAV 同步失败", "WebDAV sync failed")
        alert.informativeText = error.localizedDescription
        alert.alertStyle = .warning
        alert.addButton(withTitle: L("好", "OK"))
        alert.runModal()
    }

    @objc func importBooksFromMenu() {
        importBooks()
    }

    @objc func toggleSidebarFromMenu() {
        toggleSidebar()
    }

    private func recordProgress(
        bookID: UUID,
        progress: Double,
        textProgress: Double?,
        snippet: String?,
        anchored: Bool,
        settled: Bool
    ) {
        guard let book = store.books.first(where: { $0.id == bookID }) else { return }
        var updated = book
        let clamped = min(max(progress, 0), 1)
        updated.progress = clamped
        let clampedText: Double? = updated.format == "PDF"
            ? nil
            : textProgress.map { min(max($0, 0), 1) }
        if let clampedText {
            // Always keep the extracted-text fraction; it is the position the
            // phone understands and the one uploads are converted from.
            updated.textProgress = clampedText
        }
        // Anchors live in text coordinates, not in rendered scroll height.
        let position = clampedText ?? clamped
        if anchored {
            // Opening at the phone's sentence is not reading further. Keep the
            // phone timestamp so the next automatic sync does not bounce the
            // position back and forth.
            if updated.progressUpdatedAt == nil {
                updated.progressUpdatedAt = Date()
            }
            if updated.zenLocatorText != nil {
                updated.zenLocatorAnchor = position
            }
            if let snippet, snippet.count >= 4 {
                updated.localTextAnchor = snippet
                updated.localTextAnchorProgress = position
            }
        } else {
            updated.progressUpdatedAt = Date()
            if let anchor = updated.zenLocatorAnchor, abs(position - anchor) > 0.01 {
                // The user read away from the phone's passage, so its sentence
                // no longer describes the top of this viewport.
                updated.zenLocatorText = nil
                updated.zenLocatorAnchor = nil
            }
            if let snippet, snippet.count >= 4 {
                updated.localTextAnchor = snippet
                updated.localTextAnchorProgress = position
            } else if let anchorProgress = updated.localTextAnchorProgress,
                      abs(anchorProgress - position) > 0.01 {
                updated.localTextAnchor = nil
                updated.localTextAnchorProgress = nil
            }
        }
        let shouldRefreshZenPercent = !anchored &&
            updated.source == .jianguoyun &&
            (settled || updated.zenProgress == nil)
        if shouldRefreshZenPercent,
           let ready = ZenReaderSync.shared.cachedZenPercentIfReady(
               for: updated,
               progress: position
           ) {
            updated.zenProgress = ready
        }
        store.updateProgress(updated)
        sidebar.refresh(book: updated)

        if shouldRefreshZenPercent {
            // Full chapter-table anchor lookup runs on a background serial
            // queue with an LRU cache; never scan chapters on the main thread.
            let requestedProgress = position
            let requestedAnchor = updated.localTextAnchor
            ZenReaderSync.shared.computeZenPercentAsync(
                for: updated,
                progress: requestedProgress
            ) { [weak self] value in
                guard let self, let value else { return }
                // Apply only if this book is still open and its anchor has not
                // moved on (guards against out-of-order background completions).
                guard self.reader.currentBookID == bookID,
                      var current = self.store.books.first(where: { $0.id == bookID }),
                      current.localTextAnchor == requestedAnchor,
                      abs(current.syncedPosition - requestedProgress) <= 0.02,
                      current.zenProgress != value else {
                    return
                }
                current.zenProgress = value
                self.store.updateProgress(current)
                self.sidebar.refresh(book: current)
            }
        }
    }

    private func toggleSidebar() {
        sidebarVisible.toggle()
        UserDefaults.standard.set(!sidebarVisible, forKey: "SidebarHidden")
        reader.setSidebarVisible(sidebarVisible)
        applySidebarVisibility(animated: true)
    }

    private func applySidebarVisibility(animated: Bool) {
        guard sidebarWidthConstraint != nil, dividerWidthConstraint != nil else { return }
        let update = {
            self.sidebarWidthConstraint.constant = self.sidebarVisible ? 300 : 0
            self.dividerWidthConstraint.constant = self.sidebarVisible ? 1 : 0
            self.sidebar.view.alphaValue = self.sidebarVisible ? 1 : 0
            self.divider.alphaValue = self.sidebarVisible ? 1 : 0
            self.view.layoutSubtreeIfNeeded()
        }

        if animated {
            NSAnimationContext.runAnimationGroup { context in
                context.duration = 0.22
                context.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
                update()
            }
        } else {
            update()
        }
    }

    @objc func clearLibraryFromMenu() {
        clearLibraryRecords()
    }

    private func clearLibraryRecords() {
        let removedBooks = activeBooks
        let count = removedBooks.count
        guard count > 0 else { return }
        let detail: String
        switch activeShelf {
        case .folder:
            let folderName = FolderLibraryStore.shared.folderName
            detail = L(
                "会移除书库中的 \(count) 条书架记录。不会删除“\(folderName)”文件夹里的原书；之后点“扫描”可以重新加入。",
                "This removes \(count) shelf records. Originals in “\(folderName)” are kept; press Scan to add them back."
            )
        case .webdav:
            detail = L(
                "会移除 WebDAV 书库中的 \(count) 条书架记录，并删除本机下载缓存。不会删除云端上的原书或其他设备的数据；之后点“同步”可以重新下载。",
                "This removes \(count) shelf records from the WebDAV library and deletes this Mac's downloaded copies. Cloud books, older snapshots, and other devices' data are kept; press Sync to download them again."
            )
        }
        let alert = NSAlert()
        alert.messageText = L("清理\(activeShelf.title)的书架？",
                              "Clear the \(activeShelf.title) shelf?")
        alert.informativeText = detail + L("\n\n只会影响当前书库，其他书库保持原样。",
                                            "\n\nOnly the current library is affected; other libraries stay as they are.")
        alert.alertStyle = .warning
        alert.addButton(withTitle: L("清理书架", "Clear Shelf"))
        alert.addButton(withTitle: L("取消", "Cancel"))
        guard alert.runModal() == .alertFirstButtonReturn else { return }

        reader.handleLibraryCleared()
        store.remove(removedBooks)
        if activeShelf == .webdav {
            for book in removedBooks where ZenBookCache.contains(book.path) {
                try? FileManager.default.removeItem(atPath: book.path)
            }
        }
        refreshSidebar(scrollToTop: true)
    }

    private func removeBook(_ book: LibraryBook) {
        let alert = NSAlert()
        alert.messageText = L("从书架移除这本书？", "Remove this book from the library?")
        let detail: String
        switch book.source {
        case .jianguoyun:
            detail = L(
                "只会从这台 Mac 的 WebDAV 书库移除，云端上的原书仍在。以后同步时它可能重新出现；要同时从云端删除，请右键选择“从云端删除并移出书架”。",
                "This only removes the book from this Mac's WebDAV library; the original in the cloud remains. Syncing later may bring it back. To delete it from the cloud too, choose “Delete from Cloud & Remove”."
            )
        case .iCloud, .local:
            detail = L(
                "只会从这台 Mac 的书库移除，不会删除书库文件夹里的原书；下次扫描时它可能重新出现。",
                "This only removes the book from this Mac's library; the original in the library folder remains. Scanning again may bring it back."
            )
        }
        alert.informativeText = detail
        alert.addButton(withTitle: L("从书架移除", "Remove"))
        alert.addButton(withTitle: L("取消", "Cancel"))
        guard alert.runModal() == .alertFirstButtonReturn else { return }

        store.remove(book)
        refreshSidebar(scrollToTop: true)
    }

    private func editBookMetadata(_ book: LibraryBook) {
        let alert = NSAlert()
        alert.messageText = L("编辑书名和作者", "Edit Title & Author")
        alert.informativeText = L(
            "只修改书架显示信息，不修改原书文件。",
            "This only changes how the book appears in your library. The original book file is untouched."
        )

        let editorView = NSView(frame: NSRect(x: 0, y: 0, width: 360, height: 104))
        let titleCaption = NSTextField(labelWithString: L("书名", "Title"))
        titleCaption.font = NSFont.systemFont(ofSize: 12, weight: .medium)
        titleCaption.textColor = NSColor.secondaryLabelColor
        titleCaption.frame = NSRect(x: 0, y: 74, width: 360, height: 18)

        let titleField = NSTextField(string: book.title)
        titleField.placeholderString = L("书名", "Title")
        titleField.frame = NSRect(x: 0, y: 48, width: 360, height: 26)

        let authorCaption = NSTextField(labelWithString: L("作者", "Author"))
        authorCaption.font = NSFont.systemFont(ofSize: 12, weight: .medium)
        authorCaption.textColor = NSColor.secondaryLabelColor
        authorCaption.frame = NSRect(x: 0, y: 26, width: 360, height: 18)

        let authorField = NSTextField(string: book.author)
        authorField.placeholderString = L("作者（可留空）", "Author (optional)")
        authorField.frame = NSRect(x: 0, y: 0, width: 360, height: 26)

        editorView.addSubview(titleCaption)
        editorView.addSubview(titleField)
        editorView.addSubview(authorCaption)
        editorView.addSubview(authorField)
        alert.accessoryView = editorView
        alert.addButton(withTitle: L("保存", "Save"))
        alert.addButton(withTitle: L("取消", "Cancel"))
        alert.window.initialFirstResponder = titleField

        guard alert.runModal() == .alertFirstButtonReturn else { return }
        let title = titleField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        let author = authorField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty else { return }

        var updated = book
        updated.title = title
        updated.author = author
        store.update(updated)
        sidebar.refresh(book: updated)
    }

    private func promptForText(
        title: String,
        message: String,
        initialValue: String,
        allowsEmpty: Bool,
        completion: @escaping (String) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        let field = NSTextField(string: initialValue)
        field.frame = NSRect(x: 0, y: 0, width: 360, height: 26)
        field.placeholderString = allowsEmpty ? L("可留空", "Optional") : L("请输入名称", "Enter a name")
        alert.accessoryView = field
        alert.addButton(withTitle: L("保存", "Save"))
        alert.addButton(withTitle: L("取消", "Cancel"))
        alert.window.initialFirstResponder = field

        guard alert.runModal() == .alertFirstButtonReturn else { return }
        let value = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard allowsEmpty || !value.isEmpty else { return }
        completion(value)
    }

    private func removeBookFromCloud(_ book: LibraryBook) {
        switch book.source {
        case .iCloud, .local:
            removeFolderBookFromDisk(book)
        case .jianguoyun:
            removeJianguoyunBookFromCloud(book)
        }
    }

    private func removeFolderBookFromDisk(_ book: LibraryBook) {
        let folderStore = FolderLibraryStore.shared
        guard folderStore.contains(URL(fileURLWithPath: book.path)) else {
            let alert = NSAlert()
            alert.messageText = L("这本书不在当前书库文件夹中", "This book is not in the current library folder")
            alert.informativeText = L(
                "它只能从 Mac 书架移除，无法通过此选项删除。",
                "It can only be removed from the Mac library; this option cannot delete it."
            )
            alert.addButton(withTitle: L("好", "OK"))
            alert.runModal()
            return
        }

        let isICloud = CloudFolderSync.isICloudDriveFolder(folderStore.folderURL)
        let alert = NSAlert()
        alert.messageText = L("从书库文件夹删除这本书？", "Delete this book from the library folder?")
        alert.informativeText = isICloud
            ? L(
                "这会从 iCloud 书库文件夹中删除原文件，并可能同步删除其他设备上的对应文件。此操作无法通过本 App 撤销。",
                "This deletes the original file from the iCloud library folder and may also delete the matching file on your other devices. This cannot be undone from this app."
            )
            : L(
                "这会从书库文件夹中删除原文件。此操作无法通过本 App 撤销。",
                "This deletes the original file from the library folder. This cannot be undone from this app."
            )
        alert.alertStyle = .warning
        alert.addButton(withTitle: L("删除", "Delete"))
        alert.addButton(withTitle: L("取消", "Cancel"))
        guard alert.runModal() == .alertFirstButtonReturn else { return }

        do {
            try FileManager.default.removeItem(atPath: book.path)
            store.remove(book)
            refreshSidebar(scrollToTop: true)
            sidebar.setFolderStatus(.scanned(
                count: activeBooks.count,
                folderName: folderStore.folderName,
                path: folderStore.displayPath
            ))
        } catch {
            let errorAlert = NSAlert(error: error)
            errorAlert.messageText = L("无法删除这本书", "Could not delete this book")
            errorAlert.runModal()
        }
    }

    private func removeJianguoyunBookFromCloud(_ book: LibraryBook) {
        guard ZenReaderSync.shared.hasServerAndAccount else {
            sidebar.setZenStatus(.notConfigured)
            showZenSyncSettings(startSync: false)
            return
        }
        guard ZenReaderSync.shared.isConfigured else {
            sidebar.setZenStatus(.needsPassword)
            showZenSyncSettings(startSync: false)
            return
        }
        guard !isZenSyncing else {
            sidebar.setZenStatus(.notice(L("正在同步，请稍后再试。",
                                           "A sync is already running. Try again shortly.")))
            return
        }

        let alert = NSAlert()
        alert.messageText = L("从 WebDAV 删除这本书？", "Delete this book from WebDAV?")
        let cacheNote = ZenBookCache.contains(book.path)
            ? L("这台 Mac 上下载的缓存副本也会一并删除。",
                "The downloaded cache copy on this Mac is removed as well.")
            : L("这本书的本机文件会保留。", "The local book file on this Mac is kept.")
        alert.informativeText = L(
            "会向 WebDAV 写入一次新的删除快照；使用同一同步目录的其他设备下次同步后，书架里也不再显示这本书。\n\n"
                + cacheNote
                + "\n云端上的书籍文件也会一并删除；云端只保留当前快照，旧快照会被回收，已无法再从历史快照取回这本书的内容。",
            "A new deletion snapshot is written to WebDAV; after the next sync the book also disappears from shelves on other devices using the same sync folder.\n\n"
                + cacheNote
                + "\nThe book file is deleted from WebDAV as well. Only the current snapshot is kept; older ones are pruned and can no longer restore this book's content."
        )
        alert.alertStyle = .warning
        alert.addButton(withTitle: L("从 WebDAV 删除", "Delete from WebDAV"))
        alert.addButton(withTitle: L("取消", "Cancel"))
        guard alert.runModal() == .alertFirstButtonReturn else { return }

        isZenSyncing = true
        sidebar.setZenStatus(.syncing(stage: .writingSnapshot))
        sidebar.setZenBusy(true)
        DispatchQueue.global(qos: .utility).async { [weak self] in
            do {
                let snapshot = try ZenReaderSync.shared.deleteBook(book)
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.isZenSyncing = false
                    self.sidebar.setZenBusy(false)
                    self.store.remove(book)
                    if ZenBookCache.contains(book.path) {
                        try? FileManager.default.removeItem(atPath: book.path)
                    }
                    self.refreshSidebar(scrollToTop: true)
                    if snapshot != nil {
                        self.sidebar.setZenStatus(.notice(L("已写入删除快照，手机会在下次同步后移除这本书。",
                                                            "A deletion snapshot was written; the phone removes the book after its next sync.")))
                    } else {
                        self.sidebar.setZenStatus(.notice(L("云端没有这本书，只移除了本机书架记录。",
                                                            "The cloud did not contain this book; only the local shelf record was removed.")))
                    }
                }
            } catch {
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.isZenSyncing = false
                    self.sidebar.setZenBusy(false)
                    self.sidebar.setZenStatus(.failed(error.localizedDescription))
                    self.presentZenSyncError(error)
                }
            }
        }
    }

    private func stabilizeWindow() {
        guard let window = view.window else { return }

        let minimumFrameSize = window.frameRect(
            forContentRect: NSRect(origin: .zero, size: minimumContentSize)
        ).size
        window.contentMinSize = minimumContentSize
        window.minSize = minimumFrameSize

        let currentContentSize = window.contentRect(forFrameRect: window.frame).size
        let targetContentSize = NSSize(
            width: max(currentContentSize.width, minimumContentSize.width),
            height: max(currentContentSize.height, minimumContentSize.height)
        )
        if targetContentSize != currentContentSize {
            window.setContentSize(targetContentSize)
        }

        DispatchQueue.main.async { [weak self] in
            guard let window = self?.view.window else { return }
            let contentSize = window.contentRect(forFrameRect: window.frame).size
            guard contentSize.width < self?.minimumContentSize.width ?? 0 ||
                  contentSize.height < self?.minimumContentSize.height ?? 0 else {
                return
            }
            window.setContentSize(self?.minimumContentSize ?? NSSize(width: 860, height: 560))
        }
    }

    func flushLibraryStore() {
        store.flushPendingSave()
    }

    func importURLs(_ urls: [URL]) {
        // The same Finder open can arrive through both `open urls` and
        // `openFiles`; importing it twice leaves the shelf record and the
        // opened book with different IDs, so the next shelf refresh closes it.
        var seenPaths = Set<String>()
        let validURLs = urls.filter { url in
            FileManager.default.fileExists(atPath: url.path) &&
            seenPaths.insert(url.standardizedFileURL.path).inserted
        }
        guard !validURLs.isEmpty else { return }
        let targetShelf = activeShelf
        let targetFolder = FolderLibraryStore.shared.folderURL
        let folderIsICloud = CloudFolderSync.isICloudDriveFolder(targetFolder)

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            var importedBooks: [LibraryBook] = []
            for url in validURLs {
                var finalURL = url
                var source: BookSource
                switch targetShelf {
                case .folder:
                    CloudFolderSync.shared.prepareForReading(url)
                    if folderIsICloud,
                       !FolderLibraryStore.shared.contains(url) {
                        guard let copied = try? CloudFolderSync.shared.copy(url, into: targetFolder) else {
                            continue
                        }
                        finalURL = copied
                    }
                    source = CloudFolderSync.isICloudDriveFolder(finalURL.deletingLastPathComponent())
                        ? .iCloud
                        : .local
                case .webdav:
                    CloudFolderSync.shared.prepareForReading(url)
                    source = .jianguoyun
                }
                importedBooks.append(BookImporter.book(from: finalURL, source: source))
            }

            DispatchQueue.main.async {
                guard let self else { return }
                importedBooks.forEach { self.store.add($0) }
                self.refreshSidebar(scrollToTop: true)
                switch targetShelf {
                case .folder:
                    self.sidebar.setFolderStatus(.booksAdded(count: importedBooks.count))
                case .webdav:
                    if !importedBooks.isEmpty {
                        let localOnlyCount = importedBooks.filter {
                            !BookImporter.isPhoneSyncable(format: $0.format)
                        }.count
                        if localOnlyCount == importedBooks.count {
                            self.sidebar.setZenStatus(.notice(L(
                                "已加入本机书架；手机端暂不支持这种格式，不会上传到云端",
                                "Added to this Mac's shelf; the phone cannot read this format, so it will not be uploaded"
                            )))
                        } else if localOnlyCount > 0 {
                            self.sidebar.setZenStatus(.notice(L(
                                "已加入 WebDAV 书库；其中 \(localOnlyCount) 本的格式暂不支持跨端同步，仅在本机阅读，同步时会跳过",
                                "Added to the WebDAV library; \(localOnlyCount) of them use a format that is not synced across devices and stay on this Mac"
                            )))
                        } else {
                            self.sidebar.setZenStatus(.notice(L(
                                "已加入 WebDAV 书库；点“同步”确认上传",
                                "Added to the WebDAV library; press Sync to confirm upload"
                            )))
                        }
                    }
                }
                if self.activeShelf == targetShelf, let first = importedBooks.first {
                    self.reader.show(book: first)
                }
            }
        }
    }

    private func scanFolderLibrary(showStatus: Bool) {
        guard activeShelf == .folder else { return }
        guard !isScanningFolder else { return }
        let folderStore = FolderLibraryStore.shared
        guard folderStore.isAvailable else {
            sidebar.setFolderStatus(.folderMissing(path: folderStore.displayPath))
            if showStatus {
                chooseLibraryFolder()
            }
            return
        }

        isScanningFolder = true
        lastSyncDate = Date()
        if showStatus {
            sidebar.setFolderStatus(.scanning)
        }

        let folder = folderStore.folderURL
        let folderSource: BookSource = CloudFolderSync.isICloudDriveFolder(folder) ? .iCloud : .local
        let existingPaths = Set(store.books.map { URL(fileURLWithPath: $0.path).standardizedFileURL.path })
        let authorCandidatePaths = Set(
            store.books
                .filter { $0.source != .jianguoyun && $0.author.isEmpty }
                .map { URL(fileURLWithPath: $0.path).standardizedFileURL.path }
        )

        DispatchQueue.global(qos: .utility).async { [weak self] in
            guard let self else { return }
            let urls = folderStore.bookURLs()
            urls.forEach { CloudFolderSync.shared.prepareForReading($0) }
            let urlsByPath = Dictionary(
                urls.map { ($0.standardizedFileURL.path, $0) },
                uniquingKeysWith: { first, _ in first }
            )
            let newBooks = urls
                .filter { !existingPaths.contains($0.standardizedFileURL.path) }
                .map { BookImporter.book(from: $0, source: folderSource) }
            let inferredAuthors: [(path: String, author: String)] = authorCandidatePaths.compactMap { path in
                guard let url = urlsByPath[path] else { return nil }
                let author = BookImporter.inferredAuthor(from: url)
                return author.isEmpty ? nil : (path, author)
            }

            DispatchQueue.main.async {
                let folderPaths = Set(urlsByPath.keys)
                let staleBooks = self.store.books.filter { book in
                    book.source != .jianguoyun &&
                    folderStore.contains(URL(fileURLWithPath: book.path)) &&
                    !folderPaths.contains(URL(fileURLWithPath: book.path).standardizedFileURL.path)
                }
                if !staleBooks.isEmpty {
                    self.store.remove(staleBooks)
                    staleBooks.forEach { self.reader.handleBookRemoved(path: $0.path) }
                }

                var currentPaths = Set(
                    self.store.books.map { URL(fileURLWithPath: $0.path).standardizedFileURL.path }
                )
                var addedCount = 0
                newBooks.forEach { book in
                    let path = URL(fileURLWithPath: book.path).standardizedFileURL.path
                    guard !currentPaths.contains(path) else { return }
                    self.store.add(book)
                    currentPaths.insert(path)
                    addedCount += 1
                }

                inferredAuthors.forEach { entry in
                    guard let existing = self.store.books.first(where: {
                        URL(fileURLWithPath: $0.path).standardizedFileURL.path == entry.path
                    }), existing.author.isEmpty else {
                        return
                    }
                    var updated = existing
                    updated.author = entry.author
                    self.store.update(updated)
                }

                self.refreshSidebar(scrollToTop: addedCount > 0)
                self.sidebar.setFolderStatus(.scanned(
                    count: urls.count,
                    folderName: folderStore.folderName,
                    path: folderStore.displayPath
                ))
                self.isScanningFolder = false
            }
        }
    }

    private func refreshFolderStatus() {
        let folderStore = FolderLibraryStore.shared
        guard folderStore.isAvailable else {
            sidebar.setFolderStatus(.folderMissing(path: folderStore.displayPath))
            return
        }
        sidebar.setFolderStatus(
            .folderChosen(name: folderStore.folderName, path: folderStore.displayPath)
        )
    }

    private func chooseLibraryFolder() {
        guard activeShelf == .folder else { return }
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.canCreateDirectories = true
        panel.allowsMultipleSelection = false
        let currentFolder = FolderLibraryStore.shared.folderURL
        if FileManager.default.fileExists(atPath: currentFolder.path) {
            panel.directoryURL = currentFolder
        }
        panel.prompt = L("使用此文件夹", "Use Folder")
        panel.message = L(
            "选择用作书库的文件夹，默认是 iCloud Drive 中的“极简阅读”；点“扫描”可随时更新其中的书籍",
            "Choose a folder as the library; the “极简阅读” folder in iCloud Drive by default. Press Scan to refresh its books at any time"
        )
        panel.begin { [weak self] response in
            guard response == .OK, let folder = panel.url else { return }
            FolderLibraryStore.shared.setFolder(folder)
            self?.sidebar.setActiveShelf(.folder)
            self?.sidebar.setFolderStatus(.folderChosen(
                name: FolderLibraryStore.shared.folderName,
                path: FolderLibraryStore.shared.displayPath
            ))
            self?.scanFolderLibrary(showStatus: true)
        }
    }

    private func importBooks() {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = true
        panel.canChooseDirectories = false
        panel.allowedContentTypes = FolderBookScanner.supportedExtensions.sorted().compactMap {
            UTType(filenameExtension: $0)
        }
        switch activeShelf {
        case .folder:
            if CloudFolderSync.isICloudDriveFolder(FolderLibraryStore.shared.folderURL) {
                panel.message = L("选择要复制到 iCloud 书库文件夹的书籍",
                                  "Choose books to copy into the iCloud library folder")
            } else {
                panel.message = L("选择要加入书库的本机文件；不会上传",
                                  "Choose files to add to the library; nothing is uploaded")
            }
        case .webdav:
            panel.message = L("选择要加入 WebDAV 书库的本机书籍；上传前会再次确认",
                              "Choose books to add to the WebDAV library; uploading is confirmed first")
        }
        panel.begin { [weak self] response in
            guard response == .OK else { return }
            self?.importURLs(panel.urls)
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private static let windowFrameKey = "MainWindowFrame"
    private var window: NSWindow!
    private var mainViewController: MainViewController!
    private var pendingOpenURLs: [URL] = []
    private var privacyWindow: NSWindow?
    private var isWindowReady = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let initialTheme = ReaderTheme.storedTheme(themeKey: "ReaderTheme", darkKey: "ReaderDarkMode")
        let initialDark = ReaderTheme.isDark(initialTheme)
        NSApp.setActivationPolicy(.regular)
        NSApp.appearance = NSAppearance(named: initialDark ? .darkAqua : .aqua)
        mainViewController = MainViewController()
        mainViewController.onThemeApplied = { [weak self] theme in
            guard let self else { return }
            if let privacyWindow = self.privacyWindow {
                self.applyWindowTheme(privacyWindow, theme: theme)
            }
        }
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1180, height: 760),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "EasyRead"
        window.titleVisibility = .hidden
        window.appearance = NSAppearance(named: initialDark ? .darkAqua : .aqua)
        window.titlebarAppearsTransparent = true
        window.backgroundColor = DesignTokens.surface(initialTheme)
        window.isReleasedWhenClosed = false
        window.isRestorable = false
        window.delegate = self
        window.contentViewController = mainViewController
        window.contentMinSize = NSSize(width: 860, height: 560)
        window.minSize = window.frameRect(
            forContentRect: NSRect(x: 0, y: 0, width: 860, height: 560)
        ).size
        restoreWindowFrame()
        isWindowReady = true
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(languageDidChange),
            name: .appLanguageDidChange,
            object: nil
        )
        buildMainMenu()
        window.orderFrontRegardless()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        processPendingOpenURLs()
    }

    private func restoreWindowFrame() {
        let minimumFrame = window.frameRect(
            forContentRect: NSRect(x: 0, y: 0, width: 860, height: 560)
        ).size
        if let raw = UserDefaults.standard.array(forKey: Self.windowFrameKey),
           let stored = Self.frame(from: raw) {
            var frame = NSRect(
                x: stored.origin.x,
                y: stored.origin.y,
                width: max(stored.width, minimumFrame.width),
                height: max(stored.height, minimumFrame.height)
            )
            if let screen = NSScreen.screens.first(where: { $0.visibleFrame.intersects(frame) }) ?? NSScreen.main {
                let visible = screen.visibleFrame
                frame.size.width = min(frame.width, visible.width)
                frame.size.height = min(frame.height, visible.height)
                frame.origin.x = min(max(frame.minX, visible.minX), visible.maxX - frame.width)
                frame.origin.y = min(max(frame.minY, visible.minY), visible.maxY - frame.height)
                window.setFrame(frame, display: false)
                saveWindowFrame()
                return
            }
        }
        window.setContentSize(NSSize(width: 1180, height: 760))
        window.center()
        saveWindowFrame()
    }

    private static func frame(from raw: [Any]) -> NSRect? {
        guard raw.count == 4 else { return nil }
        let values: [Double] = raw.compactMap { item in
            if let number = item as? NSNumber {
                return number.doubleValue
            }
            if let string = item as? String {
                return Double(string)
            }
            return nil
        }
        guard values.count == 4, values[2] > 0, values[3] > 0 else { return nil }
        return NSRect(x: values[0], y: values[1], width: values[2], height: values[3])
    }

    private func saveWindowFrame() {
        guard let window else { return }
        let frame = window.frame
        guard frame.width > 0, frame.height > 0 else { return }
        UserDefaults.standard.set(
            [Double(frame.origin.x), Double(frame.origin.y), Double(frame.width), Double(frame.height)],
            forKey: Self.windowFrameKey
        )
    }

    func windowDidMove(_ notification: Notification) {
        guard isWindowReady else { return }
        saveWindowFrame()
    }

    func windowDidResize(_ notification: Notification) {
        guard isWindowReady else { return }
        saveWindowFrame()
    }

    func windowWillClose(_ notification: Notification) {
        saveWindowFrame()
    }

    func applicationWillTerminate(_ notification: Notification) {
        saveWindowFrame()
        mainViewController?.flushLibraryStore()
    }

    func application(_ application: NSApplication, shouldSaveApplicationState coder: NSCoder) -> Bool {
        false
    }

    func application(_ application: NSApplication, shouldRestoreApplicationState coder: NSCoder) -> Bool {
        false
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        enqueueOpenURLs(urls)
    }

    func application(_ sender: NSApplication, openFile filename: String) -> Bool {
        enqueueOpenURLs([URL(fileURLWithPath: filename)])
        return true
    }

    func application(_ application: NSApplication, openFiles filenames: [String]) {
        enqueueOpenURLs(filenames.map(URL.init(fileURLWithPath:)))
        application.reply(toOpenOrPrint: .success)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    private func applyWindowTheme(_ window: NSWindow, theme: String) {
        window.titlebarAppearsTransparent = true
        window.appearance = NSAppearance(named: ReaderTheme.isDark(theme) ? .darkAqua : .aqua)
        window.backgroundColor = DesignTokens.bg(theme)
    }

    @objc func showPrivacyPolicyFromMenu() {
        if privacyWindow == nil {
            let textView = NSTextView(frame: NSRect(x: 0, y: 0, width: 660, height: 680))
            textView.isEditable = false
            textView.isSelectable = true
            textView.drawsBackground = true
            textView.font = NSFont.systemFont(ofSize: 13)
            textView.textContainerInset = NSSize(width: 18, height: 16)
            textView.string = PrivacyPolicyFormatter.plainText(
                markdown: PrivacyPolicyText.markdown,
                version: PrivacyPolicyText.version,
                effectiveDate: PrivacyPolicyText.effectiveDate
            )
            let scrollView = NSScrollView(frame: NSRect(x: 0, y: 0, width: 680, height: 720))
            scrollView.hasVerticalScroller = true
            scrollView.autohidesScrollers = true
            scrollView.documentView = textView
            let controller = NSViewController()
            controller.view = scrollView
            let window = NSWindow(
                contentRect: NSRect(x: 0, y: 0, width: 680, height: 720),
                styleMask: [.titled, .closable, .miniaturizable, .resizable],
                backing: .buffered,
                defer: false
            )
            window.title = "EasyRead 隐私政策"
            applyWindowTheme(window, theme: mainViewController.currentReadingThemeName)
            window.contentViewController = controller
            window.isReleasedWhenClosed = false
            window.center()
            privacyWindow = window
        }
        privacyWindow?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func buildMainMenu() {
        let mainMenu = NSMenu()
        let appName = "EasyRead"

        let appMenuItem = NSMenuItem(title: appName, action: nil, keyEquivalent: "")
        let appMenu = NSMenu(title: appName)
        let aboutItem = NSMenuItem(
            title: L("关于 EasyRead", "About EasyRead"),
            action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)),
            keyEquivalent: ""
        )
        aboutItem.target = NSApp
        appMenu.addItem(aboutItem)
        let privacyItem = NSMenuItem(
            title: L("隐私政策…", "Privacy Policy…"),
            action: #selector(showPrivacyPolicyFromMenu),
            keyEquivalent: ""
        )
        privacyItem.target = self
        appMenu.addItem(privacyItem)
        appMenu.addItem(.separator())

        let languageMenuItem = NSMenuItem(title: L("语言 / Language", "Language / 语言"), action: nil, keyEquivalent: "")
        let languageMenu = NSMenu(title: L("语言 / Language", "Language / 语言"))
        for language in [AppLanguage.chinese, .english] {
            let item = NSMenuItem(
                title: language.displayName,
                action: #selector(changeLanguage(_:)),
                keyEquivalent: ""
            )
            item.target = self
            item.representedObject = language.rawValue
            item.state = AppLocalization.language == language ? .on : .off
            languageMenu.addItem(item)
        }
        languageMenuItem.submenu = languageMenu
        appMenu.addItem(languageMenuItem)
        appMenu.addItem(.separator())

        let hideItem = NSMenuItem(title: L("隐藏 EasyRead", "Hide EasyRead"), action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        hideItem.target = NSApp
        appMenu.addItem(hideItem)

        let hideOthersItem = NSMenuItem(
            title: L("隐藏其他", "Hide Others"),
            action: #selector(NSApplication.hideOtherApplications(_:)),
            keyEquivalent: "h"
        )
        hideOthersItem.keyEquivalentModifierMask = [.command, .option]
        hideOthersItem.target = NSApp
        appMenu.addItem(hideOthersItem)

        let showAllItem = NSMenuItem(
            title: L("显示全部", "Show All"),
            action: #selector(NSApplication.unhideAllApplications(_:)),
            keyEquivalent: ""
        )
        showAllItem.target = NSApp
        appMenu.addItem(showAllItem)
        appMenu.addItem(.separator())

        let quitItem = NSMenuItem(title: L("退出 EasyRead", "Quit EasyRead"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        quitItem.target = NSApp
        appMenu.addItem(quitItem)
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        let fileMenuItem = NSMenuItem(title: L("文件", "File"), action: nil, keyEquivalent: "")
        let fileMenu = NSMenu(title: L("文件", "File"))
        let importItem = NSMenuItem(
            title: L("导入书籍…", "Import Books…"),
            action: #selector(MainViewController.importBooksFromMenu),
            keyEquivalent: "o"
        )
        importItem.target = mainViewController
        fileMenu.addItem(importItem)
        fileMenu.addItem(.separator())
        let closeItem = NSMenuItem(
            title: L("关闭窗口", "Close Window"),
            action: #selector(NSWindow.performClose(_:)),
            keyEquivalent: "w"
        )
        closeItem.target = nil
        fileMenu.addItem(closeItem)
        fileMenuItem.submenu = fileMenu
        mainMenu.addItem(fileMenuItem)

        let libraryMenuItem = NSMenuItem(title: L("书库", "Library"), action: nil, keyEquivalent: "")
        let libraryMenu = NSMenu(title: L("书库", "Library"))
        for (index, shelf) in LibraryShelf.allCases.enumerated() {
            let item = NSMenuItem(
                title: shelf.title,
                action: #selector(MainViewController.switchLibraryFromMenu(_:)),
                keyEquivalent: "\(index + 1)"
            )
            item.target = mainViewController
            item.representedObject = shelf.rawValue
            libraryMenu.addItem(item)
        }
        libraryMenu.addItem(.separator())

        let syncItem = NSMenuItem(
            title: L("双向同步", "Sync Both Ways"),
            action: #selector(MainViewController.syncCurrentLibraryFromMenu),
            keyEquivalent: "r"
        )
        syncItem.target = mainViewController
        libraryMenu.addItem(syncItem)

        let cleanupItem = NSMenuItem(
            title: L("清理云端残留文件…", "Clean Leftover Cloud Files…"),
            action: #selector(MainViewController.cleanupCloudOrphansFromMenu(_:)),
            keyEquivalent: ""
        )
        cleanupItem.target = mainViewController
        libraryMenu.addItem(cleanupItem)

        let folderItem = NSMenuItem(
            title: L("选择当前书库文件夹…", "Choose Current Library Folder…"),
            action: #selector(MainViewController.chooseLibraryFolderFromMenu),
            keyEquivalent: ""
        )
        folderItem.target = mainViewController
        libraryMenu.addItem(folderItem)

        let clearLibraryItem = NSMenuItem(
            title: L("清理当前书库记录…", "Clear Current Library…"),
            action: #selector(MainViewController.clearLibraryFromMenu),
            keyEquivalent: ""
        )
        clearLibraryItem.target = mainViewController
        libraryMenu.addItem(clearLibraryItem)

        libraryMenu.addItem(.separator())
        let zenSettingsItem = NSMenuItem(
            title: L("WebDAV 同步设置…", "WebDAV Sync Settings…"),
            action: #selector(MainViewController.zenSettingsFromMenu),
            keyEquivalent: ""
        )
        zenSettingsItem.target = mainViewController
        libraryMenu.addItem(zenSettingsItem)
        libraryMenuItem.submenu = libraryMenu
        mainMenu.addItem(libraryMenuItem)

        let editMenuItem = NSMenuItem(title: L("编辑", "Edit"), action: nil, keyEquivalent: "")
        let editMenu = NSMenu(title: L("编辑", "Edit"))
        editMenu.addItem(withTitle: L("撤销", "Undo"), action: Selector(("undo:")), keyEquivalent: "z")
        let redoItem = NSMenuItem(title: L("重做", "Redo"), action: Selector(("redo:")), keyEquivalent: "z")
        redoItem.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(redoItem)
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: L("剪切", "Cut"), action: Selector(("cut:")), keyEquivalent: "x")
        editMenu.addItem(withTitle: L("拷贝", "Copy"), action: Selector(("copy:")), keyEquivalent: "c")
        editMenu.addItem(withTitle: L("粘贴", "Paste"), action: Selector(("paste:")), keyEquivalent: "v")
        editMenu.addItem(withTitle: L("全选", "Select All"), action: Selector(("selectAll:")), keyEquivalent: "a")
        editMenu.addItem(.separator())
        let findItem = NSMenuItem(
            title: L("在书中查找…", "Find in Book…"),
            action: #selector(MainViewController.showFindFromMenu(_:)),
            keyEquivalent: "f"
        )
        findItem.target = mainViewController
        editMenu.addItem(findItem)
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        let viewMenuItem = NSMenuItem(title: L("显示", "View"), action: nil, keyEquivalent: "")
        let viewMenu = NSMenu(title: L("显示", "View"))
        let toggleSidebarItem = NSMenuItem(
            title: L("显示/隐藏书架", "Show/Hide Library"),
            action: #selector(MainViewController.toggleSidebarFromMenu),
            keyEquivalent: "s"
        )
        toggleSidebarItem.keyEquivalentModifierMask = [.command, .shift]
        toggleSidebarItem.target = mainViewController
        viewMenu.addItem(toggleSidebarItem)
        viewMenu.addItem(.separator())
        let publisherItem = NSMenuItem(
            title: L("使用出版方排版（EPUB）", "Use Publisher Layout (EPUB)"),
            action: #selector(MainViewController.togglePublisherStyles(_:)),
            keyEquivalent: ""
        )
        publisherItem.target = mainViewController
        publisherItem.state = UserDefaults.standard.bool(forKey: "ReaderPublisherStyles")
            ? .on
            : .off
        viewMenu.addItem(publisherItem)
        viewMenu.addItem(.separator())
        let themeItem = NSMenuItem(title: L("阅读主题", "Reading Theme"), action: nil, keyEquivalent: "")
        let themeSubmenu = NSMenu(title: L("阅读主题", "Reading Theme"))
        for theme in ReaderTheme.order {
            let item = NSMenuItem(
                title: ReaderTheme.label(theme),
                action: #selector(MainViewController.selectThemeFromMenu(_:)),
                keyEquivalent: ""
            )
            item.target = mainViewController
            item.representedObject = theme
            item.state = theme == mainViewController.currentReadingThemeName ? .on : .off
            item.toolTip = ReaderTheme.hint(theme)
            themeSubmenu.addItem(item)
        }
        themeItem.submenu = themeSubmenu
        viewMenu.addItem(themeItem)
        let cycleThemeItem = NSMenuItem(
            title: L("下一个主题", "Next Theme"),
            action: #selector(MainViewController.cycleThemeFromMenu(_:)),
            keyEquivalent: "t"
        )
        cycleThemeItem.keyEquivalentModifierMask = [.command, .option]
        cycleThemeItem.target = mainViewController
        viewMenu.addItem(cycleThemeItem)
        viewMenu.addItem(.separator())

        let addBookmarkItem = NSMenuItem(
            title: L("添加书签", "Add Bookmark"),
            action: #selector(MainViewController.addBookmarkFromMenu(_:)),
            keyEquivalent: "d"
        )
        addBookmarkItem.target = mainViewController
        viewMenu.addItem(addBookmarkItem)

        let addNoteItem = NSMenuItem(
            title: L("添加笔记…", "Add Note…"),
            action: #selector(MainViewController.addNoteFromMenu(_:)),
            keyEquivalent: "n"
        )
        addNoteItem.keyEquivalentModifierMask = [.command, .shift]
        addNoteItem.target = mainViewController
        viewMenu.addItem(addNoteItem)

        let showBookmarksItem = NSMenuItem(
            title: L("书签与笔记", "Bookmarks & Notes"),
            action: #selector(MainViewController.showBookmarksFromMenu(_:)),
            keyEquivalent: "b"
        )
        showBookmarksItem.keyEquivalentModifierMask = [.command, .shift]
        showBookmarksItem.target = mainViewController
        viewMenu.addItem(showBookmarksItem)

        viewMenuItem.submenu = viewMenu
        mainMenu.addItem(viewMenuItem)

        NSApp.mainMenu = mainMenu
    }

    @objc private func changeLanguage(_ sender: NSMenuItem) {
        guard let raw = sender.representedObject as? String,
              let language = AppLanguage(rawValue: raw),
              language != AppLocalization.language else { return }
        AppLocalization.setLanguage(language)
    }

    @objc private func languageDidChange() {
        buildMainMenu()
    }

    private func enqueueOpenURLs(_ urls: [URL]) {
        let fileURLs = urls
            .filter { $0.isFileURL }
            .map { $0.standardizedFileURL }
        guard !fileURLs.isEmpty else { return }

        if mainViewController == nil {
            pendingOpenURLs.append(contentsOf: fileURLs)
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            self.mainViewController.importURLs(fileURLs)
        }
    }

    private func processPendingOpenURLs() {
        guard !pendingOpenURLs.isEmpty else { return }
        let urls = pendingOpenURLs
        pendingOpenURLs.removeAll()
        enqueueOpenURLs(urls)
    }
}

let application = NSApplication.shared
let appDelegate = AppDelegate()
application.delegate = appDelegate
application.setActivationPolicy(.regular)
application.finishLaunching()
application.run()

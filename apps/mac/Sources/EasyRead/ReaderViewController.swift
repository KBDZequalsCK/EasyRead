import AppKit
import Foundation
import PDFKit
import WebKit

private final class ReaderChaptersViewController: NSViewController, NSTableViewDataSource, NSTableViewDelegate {
    /// One entry of the hierarchical table of contents. `key` is the path of
    /// indices through the tree, so expansion state survives a rebuild.
    private final class TreeItem {
        let chapter: ReaderChapter
        let key: String
        var children: [TreeItem] = []
        var progressMin: Double?
        var progressMax: Double?

        init(chapter: ReaderChapter, key: String) {
            self.chapter = chapter
            self.key = key
        }

        var isGroup: Bool { !children.isEmpty }
    }

    private struct Row {
        let item: TreeItem
        let depth: Int
    }

    private let tableView = NSTableView()
    private let scrollView = NSScrollView()
    private let emptyLabel = NSTextField(labelWithString: "")
    private let spinner = NSProgressIndicator()
    private var chapters: [ReaderChapter] = []
    private var roots: [TreeItem] = []
    private var rows: [Row] = []
    private var expandedKeys: Set<String> = []
    var onSelect: ((ReaderChapter) -> Void)?
    /// Fraction of the book on screen when the popover opens. The list
    /// starts at that chapter instead of the first row, so a long novel
    /// does not need to be scrolled down from chapter 1 on every open.
    var currentProgress: Double?

    override func loadView() {
        let root = NSView()
        root.frame = NSRect(x: 0, y: 0, width: 340, height: 440)
        root.wantsLayer = true

        let column = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("chapter"))
        column.resizingMask = .autoresizingMask
        tableView.addTableColumn(column)
        tableView.headerView = nil
        tableView.rowHeight = 32
        tableView.intercellSpacing = NSSize(width: 0, height: 2)
        tableView.backgroundColor = .clear
        tableView.selectionHighlightStyle = .regular
        tableView.columnAutoresizingStyle = .uniformColumnAutoresizingStyle
        tableView.frame = NSRect(x: 0, y: 0, width: 324, height: 0)
        tableView.autoresizingMask = [.width]
        tableView.dataSource = self
        tableView.delegate = self
        tableView.target = self
        tableView.action = #selector(handleClick)

        scrollView.documentView = tableView
        scrollView.hasVerticalScroller = true
        scrollView.autohidesScrollers = true
        scrollView.drawsBackground = false
        scrollView.translatesAutoresizingMaskIntoConstraints = false

        emptyLabel.alignment = .center
        emptyLabel.textColor = .secondaryLabelColor
        emptyLabel.font = NSFont.systemFont(ofSize: 12)
        emptyLabel.maximumNumberOfLines = 2
        emptyLabel.preferredMaxLayoutWidth = 280
        emptyLabel.translatesAutoresizingMaskIntoConstraints = false
        emptyLabel.isHidden = true

        spinner.style = .spinning
        spinner.controlSize = .small
        spinner.isDisplayedWhenStopped = false
        spinner.translatesAutoresizingMaskIntoConstraints = false
        spinner.isHidden = true

        root.addSubview(scrollView)
        root.addSubview(emptyLabel)
        root.addSubview(spinner)
        NSLayoutConstraint.activate([
            scrollView.topAnchor.constraint(equalTo: root.topAnchor, constant: 8),
            scrollView.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 8),
            scrollView.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -8),
            scrollView.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -8),
            emptyLabel.centerXAnchor.constraint(equalTo: root.centerXAnchor),
            emptyLabel.centerYAnchor.constraint(equalTo: root.centerYAnchor),
            emptyLabel.leadingAnchor.constraint(greaterThanOrEqualTo: root.leadingAnchor, constant: 18),
            emptyLabel.trailingAnchor.constraint(lessThanOrEqualTo: root.trailingAnchor, constant: -18),
            spinner.centerXAnchor.constraint(equalTo: root.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: root.centerYAnchor)
        ])
        view = root
    }

    func showLoading() {
        chapters = []
        roots = []
        rows = []
        expandedKeys = []
        tableView.reloadData()
        emptyLabel.isHidden = true
        spinner.isHidden = false
        spinner.startAnimation(nil)
    }

    func setChapters(_ chapters: [ReaderChapter], emptyMessage: String) {
        self.chapters = chapters
        spinner.stopAnimation(nil)
        spinner.isHidden = true
        roots = makeItems(from: chapters, prefix: "")
        expandedKeys = []
        applyDefaultExpansion()
        rebuildVisibleRows()
        tableView.reloadData()
        emptyLabel.stringValue = emptyMessage
        emptyLabel.isHidden = !chapters.isEmpty
        if !rows.isEmpty {
            scrollToActiveRow(select: true)
        }
    }

    private func makeItems(from chapters: [ReaderChapter], prefix: String) -> [TreeItem] {
        chapters.enumerated().map { index, chapter in
            let key = prefix.isEmpty ? "\(index)" : "\(prefix).\(index)"
            let item = TreeItem(chapter: chapter, key: key)
            item.children = makeItems(from: chapter.children, prefix: key)
            var minimum = chapter.progress
            var maximum = chapter.progress
            for child in item.children {
                if let childMin = child.progressMin {
                    minimum = minimum.map { min($0, childMin) } ?? childMin
                }
                if let childMax = child.progressMax {
                    maximum = maximum.map { max($0, childMax) } ?? childMax
                }
            }
            item.progressMin = minimum
            item.progressMax = maximum
            return item
        }
    }

    /// Collections show one top-level group per included book. Open with the
    /// group that contains the reading position expanded (including its
    /// nested sections) and the other books folded away.
    private func applyDefaultExpansion() {
        let groups = roots.filter { $0.isGroup }
        guard !groups.isEmpty else { return }
        var active: TreeItem?
        if let progress = currentProgress {
            // A group's progress range ends at its last chapter's *start*, so
            // a position inside that chapter falls past `progressMax` and a
            // nearest-range search would pick the next book. Pick the last
            // group that starts at or before the reading position instead.
            for group in groups {
                if let low = group.progressMin, low <= progress + 0.000001 {
                    active = group
                }
            }
            if active == nil {
                active = groups.min { lhs, rhs in
                    abs((lhs.progressMin ?? 0) - progress) <
                        abs((rhs.progressMin ?? 0) - progress)
                }
            }
        }
        expandSubtree(active ?? groups[0])
    }

    private func expandSubtree(_ item: TreeItem) {
        guard item.isGroup else { return }
        expandedKeys.insert(item.key)
        for child in item.children {
            expandSubtree(child)
        }
    }

    private func rebuildVisibleRows() {
        var result: [Row] = []
        func append(_ items: [TreeItem], depth: Int) {
            for item in items {
                result.append(Row(item: item, depth: depth))
                if item.isGroup, expandedKeys.contains(item.key) {
                    append(item.children, depth: depth + 1)
                }
            }
        }
        append(roots, depth: 0)
        rows = result
    }

    /// Row of the chapter that contains the reading position. Text and PDF
    /// chapters carry a book fraction; comic chapters are one row per page,
    /// so their position follows from the row index. Group headers are only
    /// used when no leaf row fits.
    private func activeRowIndex() -> Int? {
        guard !rows.isEmpty else { return nil }
        guard let progress = currentProgress else {
            return rows.firstIndex(where: { !$0.item.isGroup }) ?? 0
        }
        var best: Int?
        for (index, row) in rows.enumerated() {
            let chapter = row.item.chapter
            let chapterProgress: Double?
            if let stored = chapter.progress {
                chapterProgress = stored
            } else if row.item.isGroup, let minimum = row.item.progressMin {
                // A container without its own link still starts where its
                // first child starts.
                chapterProgress = minimum
            } else if chapter.anchorID?.hasPrefix("cbz-page-") == true, chapters.count > 1 {
                chapterProgress = Double(index) / Double(chapters.count - 1)
            } else {
                chapterProgress = nil
            }
            guard let chapterProgress, chapterProgress <= progress + 0.000001 else { continue }
            // The last visible row at or before the reading position is the
            // current chapter. When its book group is folded, this is the
            // group header; when expanded, it is the chapter inside it.
            best = index
        }
        return best ?? 0
    }

    /// Both states use the same glyph rotated a quarter turn, because the
    /// separate `chevron.down` symbol is optically smaller than
    /// `chevron.right` at the same point size.
    private func rotatedChevron(_ image: NSImage, angle: CGFloat) -> NSImage {
        let side = max(image.size.width, image.size.height)
        let rotated = NSImage(size: NSSize(width: side, height: side), flipped: false) { _ in
            guard let context = NSGraphicsContext.current?.cgContext else { return false }
            context.translateBy(x: side / 2, y: side / 2)
            context.rotate(by: angle)
            image.draw(
                in: NSRect(
                    x: -image.size.width / 2,
                    y: -image.size.height / 2,
                    width: image.size.width,
                    height: image.size.height
                )
            )
            return true
        }
        rotated.isTemplate = true
        return rotated
    }

    private func scrollToActiveRow(select: Bool) {
        guard let row = activeRowIndex(), row >= 0, row < rows.count else { return }
        tableView.scrollRowToVisible(row)
        // Leave some upcoming chapters visible below the current one.
        let rowRect = tableView.rect(ofRow: row)
        let offset = max(0, rowRect.minY - tableView.visibleRect.height * 0.35)
        tableView.scroll(NSPoint(x: 0, y: offset))
        if select {
            tableView.selectRowIndexes(IndexSet(integer: row), byExtendingSelection: false)
        }
    }

    func numberOfRows(in tableView: NSTableView) -> Int {
        rows.count
    }

    func tableView(_ tableView: NSTableView, viewFor tableColumn: NSTableColumn?, row: Int) -> NSView? {
        guard row >= 0, row < rows.count else { return nil }
        let entry = rows[row]
        let chapter = entry.item.chapter
        let isGroup = entry.item.isGroup
        let depth = max(entry.depth + chapter.level, 0)
        let cell = NSTableCellView()

        let chevron = NSImageView()
        chevron.contentTintColor = .tertiaryLabelColor
        chevron.translatesAutoresizingMaskIntoConstraints = false
        if isGroup {
            let expanded = expandedKeys.contains(entry.item.key)
            let configuration = NSImage.SymbolConfiguration(pointSize: 9, weight: .regular)
            let baseImage = NSImage(
                systemSymbolName: "chevron.right",
                accessibilityDescription: expanded
                    ? L("收起目录", "Collapse contents")
                    : L("展开目录", "Expand contents")
            )?.withSymbolConfiguration(configuration)
            chevron.image = expanded
                ? baseImage.map { rotatedChevron($0, angle: -.pi / 2) }
                : baseImage
            chevron.imageScaling = .scaleProportionallyUpOrDown
        }

        let label = NSTextField(labelWithString: chapter.title)
        if isGroup {
            label.font = NSFont.systemFont(ofSize: depth == 0 ? 13 : 12, weight: .medium)
            label.textColor = .labelColor
        } else {
            label.font = NSFont.systemFont(ofSize: depth > 0 ? 12 : 13)
            label.textColor = depth > 0 ? .secondaryLabelColor : .labelColor
        }
        label.lineBreakMode = .byTruncatingTail
        label.translatesAutoresizingMaskIntoConstraints = false

        cell.addSubview(chevron)
        cell.addSubview(label)
        cell.textField = label
        let indent = 10 + CGFloat(depth) * 18
        NSLayoutConstraint.activate([
            chevron.leadingAnchor.constraint(equalTo: cell.leadingAnchor, constant: indent),
            chevron.widthAnchor.constraint(equalToConstant: 14),
            chevron.heightAnchor.constraint(equalToConstant: 14),
            chevron.centerYAnchor.constraint(equalTo: cell.centerYAnchor),
            label.leadingAnchor.constraint(equalTo: cell.leadingAnchor, constant: indent + 19),
            label.trailingAnchor.constraint(equalTo: cell.trailingAnchor, constant: -8),
            label.centerYAnchor.constraint(equalTo: cell.centerYAnchor)
        ])
        return cell
    }

    @objc private func handleClick() {
        let clicked = tableView.clickedRow
        guard clicked >= 0, clicked < rows.count else { return }
        let entry = rows[clicked]
        guard entry.item.isGroup else {
            onSelect?(entry.item.chapter)
            return
        }
        if expandedKeys.contains(entry.item.key) {
            expandedKeys.remove(entry.item.key)
        } else {
            expandedKeys.insert(entry.item.key)
        }
        let origin = scrollView.contentView.bounds.origin
        rebuildVisibleRows()
        tableView.reloadData()
        scrollView.contentView.scroll(to: origin)
        if let active = activeRowIndex() {
            tableView.selectRowIndexes(IndexSet(integer: active), byExtendingSelection: false)
        } else {
            tableView.deselectAll(nil)
        }
    }
}

private final class ReaderBookmarksViewController: NSViewController, NSTableViewDataSource, NSTableViewDelegate {
    private let tableView = NSTableView()
    private let scrollView = NSScrollView()
    private let emptyLabel = NSTextField(labelWithString: "")
    private let openButton = NSButton()
    private let deleteButton = NSButton()
    private let addBookmarkButton = NSButton()
    private let addNoteButton = NSButton()
    private let editButton = NSButton()
    private let closeButton = NSButton()
    private var bookmarks: [ReaderBookmark] = []

    var onOpen: ((ReaderBookmark) -> Void)?
    var onDelete: ((ReaderBookmark) -> Void)?
    var onEdit: ((ReaderBookmark) -> Void)?
    var onAddBookmark: (() -> Void)?
    var onAddNote: (() -> Void)?
    var onClose: (() -> Void)?

    override func loadView() {
        let root = NSView()
        root.frame = NSRect(x: 0, y: 0, width: 390, height: 470)
        root.wantsLayer = true

        let column = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("bookmark"))
        column.resizingMask = .autoresizingMask
        tableView.addTableColumn(column)
        tableView.headerView = nil
        tableView.rowHeight = 56
        tableView.intercellSpacing = NSSize(width: 0, height: 2)
        tableView.backgroundColor = .clear
        tableView.columnAutoresizingStyle = .uniformColumnAutoresizingStyle
        tableView.frame = NSRect(x: 0, y: 0, width: 374, height: 0)
        tableView.autoresizingMask = [.width]
        tableView.dataSource = self
        tableView.delegate = self
        tableView.target = self
        tableView.doubleAction = #selector(openSelected)

        scrollView.documentView = tableView
        scrollView.hasVerticalScroller = true
        scrollView.autohidesScrollers = true
        scrollView.drawsBackground = false
        scrollView.translatesAutoresizingMaskIntoConstraints = false

        emptyLabel.stringValue = L("还没有书签或笔记", "No bookmarks or notes yet")
        emptyLabel.alignment = .center
        emptyLabel.textColor = .secondaryLabelColor
        emptyLabel.font = NSFont.systemFont(ofSize: 12)
        emptyLabel.translatesAutoresizingMaskIntoConstraints = false

        configure(addBookmarkButton, title: L("加书签", "Bookmark"), action: #selector(addBookmark))
        configure(addNoteButton, title: L("加笔记", "Note"), action: #selector(addNote))
        configure(editButton, title: L("编辑", "Edit"), action: #selector(editSelected))
        editButton.toolTip = L("编辑所选笔记", "Edit the selected note")
        configure(openButton, title: L("打开", "Open"), action: #selector(openSelected))
        configure(deleteButton, title: L("删除", "Delete"), action: #selector(deleteSelected))
        configure(closeButton, title: L("关闭", "Close"), action: #selector(closePanel))
        editButton.isEnabled = false
        openButton.isEnabled = false
        deleteButton.isEnabled = false

        let buttons = NSStackView(views: [
            addBookmarkButton,
            addNoteButton,
            editButton,
            NSView(),
            openButton,
            deleteButton,
            closeButton
        ])
        buttons.orientation = .horizontal
        buttons.alignment = .centerY
        buttons.spacing = 8
        buttons.translatesAutoresizingMaskIntoConstraints = false

        root.addSubview(scrollView)
        root.addSubview(emptyLabel)
        root.addSubview(buttons)
        NSLayoutConstraint.activate([
            scrollView.topAnchor.constraint(equalTo: root.topAnchor, constant: 8),
            scrollView.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 8),
            scrollView.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -8),
            scrollView.bottomAnchor.constraint(equalTo: buttons.topAnchor, constant: -8),
            emptyLabel.centerXAnchor.constraint(equalTo: scrollView.centerXAnchor),
            emptyLabel.centerYAnchor.constraint(equalTo: scrollView.centerYAnchor),
            emptyLabel.leadingAnchor.constraint(greaterThanOrEqualTo: root.leadingAnchor, constant: 18),
            emptyLabel.trailingAnchor.constraint(lessThanOrEqualTo: root.trailingAnchor, constant: -18),
            buttons.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 10),
            buttons.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -10),
            buttons.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -10),
            buttons.heightAnchor.constraint(equalToConstant: 26)
        ])
        view = root
    }

    func setBookmarks(_ bookmarks: [ReaderBookmark]) {
        self.bookmarks = bookmarks
        tableView.deselectAll(nil)
        tableView.reloadData()
        emptyLabel.isHidden = !bookmarks.isEmpty
        editButton.isEnabled = false
        openButton.isEnabled = false
        deleteButton.isEnabled = false
    }

    private func configure(_ button: NSButton, title: String, action: Selector) {
        button.title = title
        button.bezelStyle = .rounded
        button.controlSize = .small
        button.font = NSFont.systemFont(ofSize: 11)
        button.target = self
        button.action = action
    }

    func numberOfRows(in tableView: NSTableView) -> Int {
        bookmarks.count
    }

    func tableView(_ tableView: NSTableView, viewFor tableColumn: NSTableColumn?, row: Int) -> NSView? {
        guard row >= 0, row < bookmarks.count else { return nil }
        let bookmark = bookmarks[row]
        let cell = NSTableCellView()
        let primary = NSTextField(labelWithString: "")
        let secondary = NSTextField(labelWithString: "")

        let note = bookmark.note.trimmingCharacters(in: .whitespacesAndNewlines)
        let snippet = bookmark.snippet.trimmingCharacters(in: .whitespacesAndNewlines)
        if !note.isEmpty {
            primary.stringValue = note.split(separator: "\n").first.map(String.init) ?? note
            primary.font = NSFont.systemFont(ofSize: 12, weight: .medium)
            primary.textColor = .labelColor
            var detail = snippet
            if detail.isEmpty {
                detail = L("位置 \(Int(bookmark.progress * 100))%", "Position \(Int(bookmark.progress * 100))%")
            }
            secondary.stringValue = detail + " · " + Self.dateText(bookmark.createdAt)
            secondary.textColor = .secondaryLabelColor
        } else {
            primary.stringValue = snippet.isEmpty
                ? L("位置 \(Int(bookmark.progress * 100))%", "Position \(Int(bookmark.progress * 100))%")
                : snippet
            primary.font = NSFont.systemFont(ofSize: 12, weight: .medium)
            primary.textColor = .labelColor
            secondary.stringValue = Self.dateText(bookmark.createdAt)
            secondary.textColor = .secondaryLabelColor
        }
        primary.lineBreakMode = .byTruncatingTail
        secondary.lineBreakMode = .byTruncatingTail
        secondary.font = NSFont.systemFont(ofSize: 10)

        primary.translatesAutoresizingMaskIntoConstraints = false
        secondary.translatesAutoresizingMaskIntoConstraints = false
        cell.addSubview(primary)
        cell.addSubview(secondary)
        cell.textField = primary
        NSLayoutConstraint.activate([
            primary.leadingAnchor.constraint(equalTo: cell.leadingAnchor, constant: 10),
            primary.trailingAnchor.constraint(equalTo: cell.trailingAnchor, constant: -8),
            primary.topAnchor.constraint(equalTo: cell.topAnchor, constant: 8),
            secondary.leadingAnchor.constraint(equalTo: primary.leadingAnchor),
            secondary.trailingAnchor.constraint(equalTo: primary.trailingAnchor),
            secondary.topAnchor.constraint(equalTo: primary.bottomAnchor, constant: 3)
        ])
        return cell
    }

    func tableViewSelectionDidChange(_ notification: Notification) {
        let hasSelection = tableView.selectedRow >= 0
        editButton.isEnabled = hasSelection
        openButton.isEnabled = hasSelection
        deleteButton.isEnabled = hasSelection
    }

    private func selectedBookmark() -> ReaderBookmark? {
        let row = tableView.selectedRow
        guard row >= 0, row < bookmarks.count else { return nil }
        return bookmarks[row]
    }

    @objc private func openSelected() {
        guard let bookmark = selectedBookmark() else { return }
        onOpen?(bookmark)
    }

    @objc private func deleteSelected() {
        guard let bookmark = selectedBookmark() else { return }
        onDelete?(bookmark)
    }

    @objc private func editSelected() {
        guard let bookmark = selectedBookmark() else { return }
        onEdit?(bookmark)
    }

    @objc private func addBookmark() {
        onAddBookmark?()
    }

    @objc private func addNote() {
        onAddNote?()
    }

    @objc private func closePanel() {
        onClose?()
    }

    private static func dateText(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "MM-dd HH:mm"
        return formatter.string(from: date)
    }
}

final class ReaderViewController: NSViewController, WKNavigationDelegate, WKScriptMessageHandler, NSSearchFieldDelegate {
    private enum PlaceholderState {
        case empty
        case book
        case removed
    }

    /// How the reading area moves. Scroll keeps the original continuous
    /// layout; the two page modes show one screen at a time. Horizontal uses
    /// CSS columns inside the WebView, vertical steps the normal layout by
    /// one viewport, and PDFs switch PDFKit to single-page display.
    private enum PageMode: String, CaseIterable {
        case scroll
        case horizontal
        case vertical
        case spread

        var buttonTitle: String {
            switch self {
            case .scroll:
                return L("滚动", "Scroll")
            case .horizontal:
                return L("左右", "Pages ↔")
            case .vertical:
                return L("上下", "Pages ↕")
            case .spread:
                return L("双页", "Spread")
            }
        }

        var menuTitle: String {
            switch self {
            case .scroll:
                return L("滚动阅读", "Continuous scroll")
            case .horizontal:
                return L("左右翻页", "Flip pages left/right")
            case .vertical:
                return L("上下翻页", "Flip pages up/down")
            case .spread:
                return L("双页漫画", "Two-page comic spread")
            }
        }

        var menuDetail: String {
            switch self {
            case .scroll:
                return L("像网页一样连续读下去", "Keep reading continuously like a web page")
            case .horizontal:
                return L("一页一页左右翻，正文按栏分页", "One page at a time, text flows into columns")
            case .vertical:
                return L("一页一页上下翻，按屏幕高度移动", "One page at a time, moving by one screen")
            case .spread:
                return L("左右两页并排，适合漫画", "Two pages side by side, ideal for comics")
            }
        }
    }

    private let titleLabel = NSTextField(labelWithString: L("选择一本书开始阅读", "Select a book to start reading"))
    private let subtitleLabel = NSTextField(labelWithString: L("支持拖入本地文件，内容保存在你的 Mac 上", "Drag in local files; content stays on your Mac"))
    private let contentView = NSView()
    private let emptyState = NSView()
    private let fontSizeLabel = NSTextField(labelWithString: "")
    private let showSidebarButton = NSButton()
    private let themeButton = NSButton()
    private let toolbarBar = NSView()
    private let toolbarBottomLine = NSView()
    private let modeButton = NSButton()
    private let tocButton = NSButton()
    private let searchButton = NSButton()
    private let bookmarkButton = NSButton()
    private let findBar = NSVisualEffectView()
    private let findField = NSSearchField()
    private let findPrevButton = NSButton()
    private let findNextButton = NSButton()
    private let findCloseButton = NSButton()
    private let findResultLabel = NSTextField(labelWithString: "")
    private var findDebounce: DispatchWorkItem?
    private var lastFindQuery = ""
    private var pdfFindMatches: [PDFSelection] = []
    private var pdfFindIndex = -1
    private var tocPopover: NSPopover?
    private var bookmarkPopover: NSPopover?
    private weak var bookmarksController: ReaderBookmarksViewController?
    private var noticeRestoreWorkItem: DispatchWorkItem?
    private var chapterCache: [UUID: [ReaderChapter]] = [:]
    private let pageIndicator = NSView()
    private let pageIndicatorLabel = NSTextField(labelWithString: "")
    /// Opaque cover placed above the reading area while a book is being
    /// parsed and moved to its saved position, so the first page never
    /// flashes before the reader lands on the stored place.
    private let loadingOverlay = NSView()
    private let loadingSpinner = NSProgressIndicator()
    private let loadingLabel = NSTextField(wrappingLabelWithString: "")
    private var overlayTimeout: DispatchWorkItem?
    private var overlayGeneration = 0
    private let emptyMark = NSTextField(labelWithString: "◌")
    private let emptyTitleLabel = NSTextField(labelWithString: L("安静地读一本书", "Read in peace"))
    private let emptySubtitleLabel = NSTextField(labelWithString: L("从左侧导入书籍，或直接把文件拖进窗口", "Import books from the sidebar, or drag files into the window"))
    private var placeholderState: PlaceholderState = .empty
    private var currentBook: LibraryBook?
    var currentBookID: UUID? { currentBook?.id }
    private var textView: NSTextView?
    private var pdfView: PDFView?
    private var webView: WKWebView?
    private var comicView: ComicReaderView?
    private var pageMode: PageMode = {
        guard let raw = UserDefaults.standard.string(forKey: "ReaderPageMode"),
              let mode = PageMode(rawValue: raw),
              mode != .spread else {
            return .scroll
        }
        return mode
    }()
    private var comicPageMode: PageMode = {
        guard let raw = UserDefaults.standard.string(forKey: "ReaderComicPageMode"),
              let mode = PageMode(rawValue: raw) else {
            return .spread
        }
        return mode
    }()
    private var activePageMode: PageMode {
        currentBook?.format == "CBZ" ? comicPageMode : pageMode
    }
    private var lastPageInfo: (page: Int, pages: Int)?
    private var readerKeyMonitor: Any?
    private var readerWheelMonitor: Any?
    private var pdfWheelAccumulator: CGFloat = 0
    private var pdfLastWheelTurn: TimeInterval = 0
    private var comicWheelAccumulator: CGFloat = 0
    private var comicLastWheelTurn: TimeInterval = 0
    private var webUserContentController: WKUserContentController?
    private var epubRoot: URL?
    private var comicSchemeHandler: ComicPageSchemeHandler?
    private var fontSize: CGFloat = {
        let stored = UserDefaults.standard.double(forKey: "ReaderFontSize")
        guard stored >= 12, stored <= 32 else { return 18 }
        return CGFloat(stored)
    }()
    /// The reading theme: paper, sepia, green or night. Older builds stored
    /// a `ReaderDarkMode` boolean, which is read once as a fallback.
    private var themeName: String = ReaderTheme.storedTheme(
        themeKey: "ReaderTheme", darkKey: "ReaderDarkMode")
    private var publisherStyles = UserDefaults.standard.bool(forKey: "ReaderPublisherStyles")
    private var loadGeneration = 0
    private var currentProgress = 0.0
    private var pdfProgressObserver: NSObjectProtocol?
    /// Page the PDF view is being moved to. Page-change notifications that do
    /// not match it are layout artifacts and must not replace the saved
    /// position.
    private var pdfRestoreTargetPage: Int?
    /// The phone's sentence for the position this WebView should open at.
    private var anchorText: String?
    /// `(bookID, rendered scroll fraction, extracted-text fraction, top-of-viewport snippet, isAnchorApplied, isSettled)`.
    /// The text fraction is the metric the phone understands; the scroll
    /// fraction is only how far down the rendered page the WebView is.
    var onProgress: ((UUID, Double, Double?, String?, Bool, Bool) -> Void)?
    var onToggleSidebar: (() -> Void)?
    var onThemeChanged: ((Bool) -> Void)?
    var onChaptersRequested: ((LibraryBook, @escaping ([ReaderChapter]) -> Void) -> Void)?
    var isDarkMode: Bool { ReaderTheme.isDark(themeName) }
    /// The current reading theme name, for menu checkmarks.
    var currentThemeName: String { themeName }
    /// The current reading theme name.
    var themeNameValue: String { themeName }

    override func loadView() {
        let root = NSView()
        root.wantsLayer = true
        root.layer?.backgroundColor = NSColor(calibratedWhite: 0.99, alpha: 1).cgColor

        titleLabel.font = NSFont.systemFont(ofSize: 15, weight: .semibold)
        titleLabel.textColor = NSColor(calibratedWhite: 0.16, alpha: 1)
        titleLabel.lineBreakMode = .byTruncatingTail
        titleLabel.maximumNumberOfLines = 1
        titleLabel.setContentCompressionResistancePriority(.defaultHigh, for: .horizontal)
        titleLabel.widthAnchor.constraint(lessThanOrEqualToConstant: 360).isActive = true
        subtitleLabel.font = NSFont.systemFont(ofSize: 11)
        subtitleLabel.textColor = NSColor.secondaryLabelColor
        subtitleLabel.lineBreakMode = .byTruncatingTail
        subtitleLabel.maximumNumberOfLines = 1
        subtitleLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        subtitleLabel.widthAnchor.constraint(lessThanOrEqualToConstant: 260).isActive = true

        let decrease = NSButton(title: "A−", target: self, action: #selector(decreaseFont))
        let increase = NSButton(title: "A+", target: self, action: #selector(increaseFont))
        decrease.bezelStyle = .texturedRounded
        increase.bezelStyle = .texturedRounded
        fontSizeLabel.font = NSFont.monospacedDigitSystemFont(ofSize: 11, weight: .medium)
        fontSizeLabel.alignment = .center
        fontSizeLabel.stringValue = "\(Int(fontSize))"
        fontSizeLabel.widthAnchor.constraint(equalToConstant: 28).isActive = true

        themeButton.title = L("夜间", "Night")
        themeButton.bezelStyle = .texturedRounded
        themeButton.image = NSImage(systemSymbolName: "moon", accessibilityDescription: nil)
        themeButton.imagePosition = .imageLeading
        themeButton.target = self
        themeButton.action = #selector(showThemeMenu)

        modeButton.bezelStyle = .texturedRounded
        modeButton.imagePosition = .imageLeading
        modeButton.target = self
        modeButton.action = #selector(showPageModeMenu)
        modeButton.setContentHuggingPriority(.required, for: .horizontal)
        modeButton.setContentCompressionResistancePriority(.required, for: .horizontal)
        updateModeButton()

        tocButton.bezelStyle = .texturedRounded
        tocButton.image = NSImage(systemSymbolName: "list.bullet", accessibilityDescription: nil)
        tocButton.imagePosition = .imageOnly
        tocButton.toolTip = L("目录", "Contents")
        tocButton.target = self
        tocButton.action = #selector(showTableOfContents)
        tocButton.setContentHuggingPriority(.required, for: .horizontal)

        searchButton.bezelStyle = .texturedRounded
        searchButton.image = NSImage(systemSymbolName: "magnifyingglass", accessibilityDescription: nil)
        searchButton.imagePosition = .imageOnly
        searchButton.toolTip = L("在书中查找（⌘F）", "Find in book (⌘F)")
        searchButton.target = self
        searchButton.action = #selector(showFind(_:))
        searchButton.setContentHuggingPriority(.required, for: .horizontal)

        bookmarkButton.bezelStyle = .texturedRounded
        bookmarkButton.image = NSImage(systemSymbolName: "bookmark", accessibilityDescription: nil)
        bookmarkButton.imagePosition = .imageOnly
        bookmarkButton.toolTip = L("书签与笔记", "Bookmarks & notes")
        bookmarkButton.target = self
        bookmarkButton.action = #selector(showBookmarksTapped)
        bookmarkButton.setContentHuggingPriority(.required, for: .horizontal)

        showSidebarButton.title = L("显示书架", "Show Library")
        showSidebarButton.bezelStyle = .texturedRounded
        showSidebarButton.image = NSImage(systemSymbolName: "sidebar.right", accessibilityDescription: nil)
        showSidebarButton.imagePosition = .imageLeading
        showSidebarButton.toolTip = L("显示左侧书架（⌘⇧S）", "Show sidebar (⌘⇧S)")
        showSidebarButton.isHidden = true
        showSidebarButton.target = self
        showSidebarButton.action = #selector(toggleSidebarRequested)

        let toolbar = NSStackView(views: [
            showSidebarButton,
            titleLabel,
            subtitleLabel,
            NSView(),
            tocButton,
            searchButton,
            bookmarkButton,
            modeButton,
            decrease,
            fontSizeLabel,
            increase,
            themeButton
        ])
        toolbar.alignment = .centerY
        toolbar.spacing = 8
        toolbar.edgeInsets = NSEdgeInsets(top: 0, left: 22, bottom: 0, right: 18)

        emptyState.wantsLayer = true
        emptyMark.font = NSFont.systemFont(ofSize: 54, weight: .ultraLight)
        emptyMark.textColor = NSColor(calibratedRed: 0.25, green: 0.46, blue: 0.37, alpha: 0.42)
        emptyTitleLabel.font = NSFont.systemFont(ofSize: 26, weight: .medium)
        emptyTitleLabel.textColor = NSColor(calibratedWhite: 0.2, alpha: 1)
        emptySubtitleLabel.font = NSFont.systemFont(ofSize: 13)
        emptySubtitleLabel.textColor = NSColor.secondaryLabelColor
        let emptyStack = NSStackView(views: [emptyMark, emptyTitleLabel, emptySubtitleLabel])
        emptyStack.orientation = .vertical
        emptyStack.alignment = .centerX
        emptyStack.spacing = 9
        emptyState.addSubview(emptyStack)
        emptyStack.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            emptyStack.centerXAnchor.constraint(equalTo: emptyState.centerXAnchor),
            emptyStack.centerYAnchor.constraint(equalTo: emptyState.centerYAnchor)
        ])

        toolbarBar.wantsLayer = true
        toolbarBottomLine.wantsLayer = true
        root.addSubview(toolbarBar)
        root.addSubview(toolbar)
        root.addSubview(toolbarBottomLine)
        root.addSubview(contentView)
        root.addSubview(emptyState)

        // Floating page counter for the two page modes. It is only shown
        // while a paged book is open and the pager has reported a position.
        pageIndicator.wantsLayer = true
        pageIndicator.layer?.cornerRadius = 11
        pageIndicator.layer?.borderWidth = 1
        pageIndicator.isHidden = true
        pageIndicatorLabel.font = NSFont.monospacedDigitSystemFont(ofSize: 11, weight: .medium)
        pageIndicatorLabel.alignment = .center
        pageIndicator.addSubview(pageIndicatorLabel)
        root.addSubview(pageIndicator)
        pageIndicatorLabel.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            pageIndicatorLabel.leadingAnchor.constraint(equalTo: pageIndicator.leadingAnchor, constant: 10),
            pageIndicatorLabel.trailingAnchor.constraint(equalTo: pageIndicator.trailingAnchor, constant: -10),
            pageIndicatorLabel.topAnchor.constraint(equalTo: pageIndicator.topAnchor, constant: 3),
            pageIndicatorLabel.bottomAnchor.constraint(equalTo: pageIndicator.bottomAnchor, constant: -3)
        ])

        findBar.material = .popover
        findBar.blendingMode = .withinWindow
        findBar.state = .active
        findBar.wantsLayer = true
        findBar.layer?.cornerRadius = 9
        findBar.layer?.masksToBounds = true
        findBar.isHidden = true

        findField.placeholderString = L("在书中查找", "Find in book")
        findField.font = NSFont.systemFont(ofSize: 12)
        findField.controlSize = .small
        findField.target = self
        findField.action = #selector(findNext)
        findField.delegate = self
        findField.translatesAutoresizingMaskIntoConstraints = false

        findResultLabel.font = NSFont.monospacedDigitSystemFont(ofSize: 10, weight: .regular)
        findResultLabel.textColor = .secondaryLabelColor
        findResultLabel.alignment = .right
        findResultLabel.lineBreakMode = .byTruncatingTail

        configureFindButton(
            findPrevButton,
            symbol: "chevron.up",
            action: #selector(findPrevious),
            tooltip: L("上一处", "Previous match")
        )
        configureFindButton(
            findNextButton,
            symbol: "chevron.down",
            action: #selector(findNext),
            tooltip: L("下一处", "Next match")
        )
        configureFindButton(
            findCloseButton,
            symbol: "xmark",
            action: #selector(closeFind),
            tooltip: L("关闭查找", "Close find")
        )

        let findStack = NSStackView(views: [
            findField,
            findResultLabel,
            findPrevButton,
            findNextButton,
            findCloseButton
        ])
        findStack.orientation = .horizontal
        findStack.alignment = .centerY
        findStack.spacing = 6
        findStack.translatesAutoresizingMaskIntoConstraints = false
        findBar.addSubview(findStack)
        NSLayoutConstraint.activate([
            findStack.leadingAnchor.constraint(equalTo: findBar.leadingAnchor, constant: 10),
            findStack.trailingAnchor.constraint(equalTo: findBar.trailingAnchor, constant: -10),
            findStack.centerYAnchor.constraint(equalTo: findBar.centerYAnchor),
            findField.widthAnchor.constraint(equalToConstant: 210),
            findResultLabel.widthAnchor.constraint(equalToConstant: 74)
        ])
        root.addSubview(findBar)

        // The overlay is the last root subview so it covers the reading
        // area while the book loads and positions itself.
        loadingOverlay.wantsLayer = true
        loadingOverlay.isHidden = true
        loadingSpinner.style = .spinning
        loadingSpinner.controlSize = .small
        loadingLabel.font = NSFont.systemFont(ofSize: 12)
        loadingLabel.alignment = .center
        loadingLabel.maximumNumberOfLines = 4
        loadingLabel.lineBreakMode = .byWordWrapping
        let overlayStack = NSStackView(views: [loadingSpinner, loadingLabel])
        overlayStack.orientation = .vertical
        overlayStack.alignment = .centerX
        overlayStack.spacing = 10
        loadingOverlay.addSubview(overlayStack)
        root.addSubview(loadingOverlay)
        overlayStack.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            overlayStack.centerXAnchor.constraint(equalTo: loadingOverlay.centerXAnchor),
            overlayStack.centerYAnchor.constraint(equalTo: loadingOverlay.centerYAnchor),
            loadingLabel.widthAnchor.constraint(lessThanOrEqualToConstant: 420)
        ])

        toolbar.translatesAutoresizingMaskIntoConstraints = false
        toolbarBar.translatesAutoresizingMaskIntoConstraints = false
        toolbarBottomLine.translatesAutoresizingMaskIntoConstraints = false
        contentView.translatesAutoresizingMaskIntoConstraints = false
        emptyState.translatesAutoresizingMaskIntoConstraints = false
        pageIndicator.translatesAutoresizingMaskIntoConstraints = false
        findBar.translatesAutoresizingMaskIntoConstraints = false
        loadingOverlay.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            toolbarBar.topAnchor.constraint(equalTo: root.topAnchor),
            toolbarBar.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            toolbarBar.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            toolbarBar.heightAnchor.constraint(equalToConstant: 56),
            toolbar.topAnchor.constraint(equalTo: toolbarBar.topAnchor),
            toolbar.leadingAnchor.constraint(equalTo: toolbarBar.leadingAnchor),
            toolbar.trailingAnchor.constraint(equalTo: toolbarBar.trailingAnchor),
            toolbar.bottomAnchor.constraint(equalTo: toolbarBar.bottomAnchor),
            toolbarBottomLine.topAnchor.constraint(equalTo: toolbarBar.bottomAnchor),
            toolbarBottomLine.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            toolbarBottomLine.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            toolbarBottomLine.heightAnchor.constraint(equalToConstant: 1),
            contentView.topAnchor.constraint(equalTo: toolbarBottomLine.bottomAnchor),
            contentView.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            contentView.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            contentView.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            emptyState.topAnchor.constraint(equalTo: toolbarBottomLine.bottomAnchor),
            emptyState.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            emptyState.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            emptyState.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            pageIndicator.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -20),
            pageIndicator.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -16),
            findBar.topAnchor.constraint(equalTo: toolbarBottomLine.bottomAnchor, constant: 10),
            findBar.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -18),
            findBar.widthAnchor.constraint(equalToConstant: 430),
            findBar.heightAnchor.constraint(equalToConstant: 40),
            loadingOverlay.topAnchor.constraint(equalTo: toolbarBottomLine.bottomAnchor),
            loadingOverlay.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            loadingOverlay.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            loadingOverlay.bottomAnchor.constraint(equalTo: root.bottomAnchor)
        ])

        view = root
        applyThemeAppearance()
        showEmptyState()
    }

    private func configureFindButton(
        _ button: NSButton,
        symbol: String,
        action: Selector,
        tooltip: String
    ) {
        button.bezelStyle = .inline
        button.isBordered = false
        button.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)
        button.imagePosition = .imageOnly
        button.toolTip = tooltip
        button.target = self
        button.action = action
        button.setContentHuggingPriority(.required, for: .horizontal)
    }

    // MARK: - Contents

    @objc private func showTableOfContents() {
        guard let book = currentBook else { return }
        if let popover = tocPopover, popover.isShown {
            popover.close()
            return
        }

        let controller = ReaderChaptersViewController()
        controller.currentProgress = {
            if let pdfView,
               let document = pdfView.document,
               document.pageCount > 1,
               let page = pdfView.currentPage {
                let index = document.index(for: page)
                if index >= 0 {
                    return Double(index) / Double(document.pageCount - 1)
                }
            }
            if let textProgress = currentBook?.textProgress {
                return textProgress
            }
            return currentProgress
        }()
        controller.onSelect = { [weak self] chapter in
            self?.tocPopover?.close()
            self?.jump(to: chapter)
        }
        let popover = NSPopover()
        popover.behavior = .transient
        popover.animates = true
        popover.contentSize = NSSize(width: 340, height: 440)
        popover.contentViewController = controller
        tocPopover = popover
        popover.show(relativeTo: tocButton.bounds, of: tocButton, preferredEdge: .minY)

        let emptyMessage = L("这本书没有可用目录", "No contents available")
        if let cached = chapterCache[book.id] {
            controller.setChapters(cached, emptyMessage: emptyMessage)
            return
        }
        guard let provider = onChaptersRequested else {
            controller.setChapters([], emptyMessage: emptyMessage)
            return
        }
        controller.showLoading()
        provider(book) { [weak self, weak controller] chapters in
            DispatchQueue.main.async {
                guard let self, let controller, self.currentBook?.id == book.id else { return }
                self.chapterCache[book.id] = chapters
                controller.setChapters(chapters, emptyMessage: emptyMessage)
            }
        }
    }

    private func jump(to chapter: ReaderChapter) {
        guard let book = currentBook else { return }
        if let comicView,
           let anchorID = chapter.anchorID,
           anchorID.hasPrefix("cbz-page-"),
           let index = Int(anchorID.dropFirst("cbz-page-".count)) {
            comicView.goToPage(index)
            return
        }
        if let pageIndex = chapter.pageIndex,
           let pdfView,
           let document = pdfView.document,
           pageIndex >= 0,
           pageIndex < document.pageCount,
           let page = document.page(at: pageIndex) {
            contentView.layoutSubtreeIfNeeded()
            pdfRestoreTargetPage = pageIndex
            pdfView.go(to: page)
            if pageMode != .scroll {
                // The page-change notification is ignored while
                // `pdfRestoreTargetPage` is set, so refresh the label here.
                updatePageIndicator(page: pageIndex + 1, pages: document.pageCount)
            }
            let progress = document.pageCount > 1
                ? Double(pageIndex) / Double(document.pageCount - 1)
                : 0
            currentProgress = progress
            onProgress?(book.id, progress, nil, nil, false, true)
            DispatchQueue.main.async { [weak self] in
                self?.pdfRestoreTargetPage = nil
            }
            return
        }
        if let anchorID = chapter.anchorID, let webView {
            let literal = Self.javaScriptStringLiteral(anchorID)
            webView.evaluateJavaScript("""
            (function(){
              var el=document.getElementById(\(literal));
              if(!el){return false;}
              var pager=window.__intelReaderPager;
              var rect=el.getBoundingClientRect();
              // A paged layout only shows whole columns/screens, so an
              // element jump must land on the page that holds it instead
              // of scrolling the element merely into view.
              if(pager && pager.isColumnPaged()){pager.goToRect(rect);}
              else if(pager && pager.isPaged()){
                window.scrollTo(0,pager.snapVertical(rect.top+window.scrollY));
              }
              else{el.scrollIntoView({block:'start'});}
              if(window.__intelReaderPostPosition){window.__intelReaderPostPosition(true);}
              return true;
            })();
            """) { [weak self] value, _ in
                guard (value as? Bool) == true else {
                    guard let self, let progress = chapter.progress else { return }
                    self.applyExternalProgress(
                        bookID: book.id,
                        progress: progress,
                        textProgress: progress
                    )
                    return
                }
            }
            return
        }
        if let needle = chapter.locatorText, !needle.isEmpty, let webView {
            let configuration = WKFindConfiguration()
            configuration.backwards = false
            configuration.wraps = true
            configuration.caseSensitive = false
            webView.find(needle, configuration: configuration) { [weak self] result in
                guard result.matchFound else {
                    webView.evaluateJavaScript("window.getSelection().removeAllRanges();")
                    guard let self, let progress = chapter.progress else { return }
                    self.applyExternalProgress(
                        bookID: book.id,
                        progress: progress,
                        textProgress: progress
                    )
                    return
                }
                // Find-in-page stops as soon as the match is visible, which
                // parks a paged reader between two columns. Use the found
                // range's rect to snap to the page that holds the line.
                webView.evaluateJavaScript("""
                (function(){
                  var pager=window.__intelReaderPager;
                  var selection=window.getSelection();
                  var rect=(selection && selection.rangeCount)
                    ? selection.getRangeAt(0).getBoundingClientRect()
                    : null;
                  if(selection){selection.removeAllRanges();}
                  if(pager && rect){
                    if(pager.isColumnPaged()){pager.goToRect(rect);}
                    else if(pager.isPaged()){
                      window.scrollTo(0,pager.snapVertical(rect.top+window.scrollY));
                    }
                  }
                  if(window.__intelReaderPostPosition){window.__intelReaderPostPosition(true);}
                })();
                """)
            }
            return
        }
        if let progress = chapter.progress {
            applyExternalProgress(
                bookID: book.id,
                progress: progress,
                textProgress: progress,
                locatorText: chapter.locatorText
            )
        }
    }

    // MARK: - Find

    func setPublisherStyles(_ enabled: Bool) {
        publisherStyles = enabled
        guard let book = currentBook, book.format == "EPUB" else { return }
        // Re-rendering with the publisher's CSS changes the page grid, so
        // remember the live text position first; the saved `textProgress`
        // may be stale after a TOC jump or page turn that only updated the
        // page indicator.
        guard let webView else {
            show(book: book)
            return
        }
        webView.evaluateJavaScript(
            "(window.__intelReaderPager && window.__intelReaderPager.capturePosition)"
                + " ? window.__intelReaderPager.capturePosition() : null"
        ) { [weak self] result, _ in
            guard let self else { return }
            var target = self.currentBook ?? book
            if let position = result as? [String: Any] {
                if let progress = position["progress"] as? NSNumber {
                    target.progress = min(max(progress.doubleValue, 0), 1)
                }
                // `capturePosition` falls back to the last known text
                // fraction, which can still be the stale zero from opening.
                // Trust it only when it actually moved.
                if let textProgress = position["textFraction"] as? NSNumber,
                   textProgress.doubleValue > 0 {
                    target.textProgress = min(max(textProgress.doubleValue, 0), 1)
                } else {
                    target.textProgress = nil
                }
            } else {
                target.progress = min(max(self.currentProgress, 0), 1)
                target.textProgress = nil
            }
            self.currentBook = target
            self.show(book: target)
        }
    }

    // MARK: - Bookmarks and notes

    @objc private func showBookmarksTapped() {
        showBookmarks()
    }

    func showBookmarks() {
        guard let book = currentBook else { return }
        if let popover = bookmarkPopover, popover.isShown {
            popover.close()
            return
        }

        let controller = ReaderBookmarksViewController()
        controller.onOpen = { [weak self] bookmark in
            self?.bookmarkPopover?.close()
            self?.jump(to: bookmark)
        }
        controller.onDelete = { [weak self] bookmark in
            BookmarkStore.shared.remove(id: bookmark.id)
            self?.refreshBookmarkList()
        }
        controller.onEdit = { [weak self] bookmark in
            self?.editNote(bookmark)
        }
        controller.onAddBookmark = { [weak self] in
            self?.addBookmark()
        }
        controller.onAddNote = { [weak self] in
            self?.addNote()
        }
        controller.onClose = { [weak self] in
            self?.bookmarkPopover?.close()
        }

        let popover = NSPopover()
        popover.behavior = .transient
        popover.contentSize = NSSize(width: 390, height: 470)
        popover.contentViewController = controller
        bookmarkPopover = popover
        bookmarksController = controller
        controller.setBookmarks(BookmarkStore.shared.bookmarks(for: book.path))
        popover.show(
            relativeTo: bookmarkButton.bounds,
            of: bookmarkButton,
            preferredEdge: .minY
        )
    }

    func addBookmark() {
        addBookmark(note: "", snippetOverride: nil)
    }

    private func addBookmark(note: String, snippetOverride: String?) {
        guard let book = currentBook, let location = bookmarkLocation() else { return }
        BookmarkStore.shared.add(
            bookPath: book.path,
            progress: location.progress,
            textProgress: location.textProgress,
            pageIndex: location.pageIndex,
            snippet: snippetOverride ?? location.snippet,
            note: note
        )
        refreshBookmarkList()
        showReaderNotice(
            note.isEmpty
                ? L("已添加书签", "Bookmark added")
                : L("已保存笔记", "Note saved")
        )
    }

    func addNote() {
        guard let book = currentBook else { return }
        bookmarkPopover?.close()
        let bookPath = book.path
        if let pdfView,
           let rawSelection = pdfView.currentSelection?.string {
            let selection = rawSelection.trimmingCharacters(in: .whitespacesAndNewlines)
            if !selection.isEmpty {
                presentNoteEditor(quote: selection, bookPath: bookPath)
                return
            }
        }
        if let webView {
            webView.evaluateJavaScript(
                "window.getSelection ? window.getSelection().toString() : ''"
            ) { [weak self] result, _ in
                guard let self, self.currentBook?.path == bookPath else { return }
                let quote = (result as? String)?
                    .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                DispatchQueue.main.async {
                    self.presentNoteEditor(quote: quote, bookPath: bookPath)
                }
            }
            return
        }
        presentNoteEditor(quote: "", bookPath: bookPath)
    }

    private func bookmarkLocation() -> (
        progress: Double,
        textProgress: Double?,
        pageIndex: Int?,
        snippet: String
    )? {
        guard let book = currentBook else { return nil }
        if let comicView, book.format == "CBZ" {
            let pageIndex = comicView.currentPage
            return (
                comicView.pageFraction,
                nil,
                pageIndex,
                L("第 \(pageIndex + 1) 页", "Page \(pageIndex + 1)")
            )
        }
        if let pdfView, let document = pdfView.document, document.pageCount > 0 {
            // Read the visible page directly: a 265-page document moves only
            // ~0.4% per page, below the progress-report throttle, so
            // `currentProgress` can still describe an older page.
            let fallbackIndex = min(
                max(
                    Int((min(max(currentProgress, 0), 0.999)
                        * Double(max(document.pageCount - 1, 1))).rounded()),
                    0
                ),
                document.pageCount - 1
            )
            let pageIndex = pdfView.currentPage.map { document.index(for: $0) }
                .flatMap { $0 >= 0 ? $0 : nil } ?? fallbackIndex
            let progress = document.pageCount > 1
                ? Double(pageIndex) / Double(document.pageCount - 1)
                : 0
            let selection = (pdfView.currentSelection?.string ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            let snippet = selection.isEmpty
                ? L("第 \(pageIndex + 1) 页", "Page \(pageIndex + 1)")
                : selection
            return (progress, nil, pageIndex, snippet)
        }
        let snippet = (book.localTextAnchor ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let percent = Int(min(max(currentProgress, 0), 1) * 100)
        let fallback = L("位置 \(percent)%", "Position \(percent)%")
        return (
            min(max(currentProgress, 0), 1),
            book.textProgress,
            nil,
            snippet.isEmpty ? fallback : snippet
        )
    }

    private func editNote(_ bookmark: ReaderBookmark) {
        guard let book = currentBook, bookmark.bookPath == book.path else { return }
        let updated = presentNoteEditor(
            quote: bookmark.snippet,
            bookPath: book.path,
            existing: bookmark
        )
        if updated, bookmarkPopover?.isShown != true {
            showBookmarks()
        }
    }

    @discardableResult
    private func presentNoteEditor(
        quote: String,
        bookPath: String,
        existing: ReaderBookmark? = nil
    ) -> Bool {
        let displayQuote = quote.count > 180
            ? String(quote.prefix(180)) + "…"
            : quote
        let alert = NSAlert()
        alert.messageText = existing == nil
            ? L("添加笔记", "Add note")
            : L("编辑笔记", "Edit note")
        alert.informativeText = displayQuote.isEmpty
            ? L("笔记会保存在当前阅读位置。", "The note is saved at the current reading position.")
            : L("“\(displayQuote)”", "“\(displayQuote)”")
        alert.alertStyle = .informational

        let scroll = NSScrollView(frame: NSRect(x: 0, y: 0, width: 380, height: 140))
        scroll.hasVerticalScroller = true
        scroll.borderType = .bezelBorder
        let textView = NSTextView(frame: scroll.bounds)
        textView.font = NSFont.systemFont(ofSize: 13)
        textView.isRichText = false
        textView.allowsUndo = true
        textView.textContainerInset = NSSize(width: 6, height: 6)
        textView.string = existing?.note ?? ""
        scroll.documentView = textView
        alert.accessoryView = scroll
        alert.addButton(withTitle: L("保存", "Save"))
        alert.addButton(withTitle: L("取消", "Cancel"))
        alert.window.initialFirstResponder = textView

        guard alert.runModal() == .alertFirstButtonReturn else { return false }
        let note = textView.string.trimmingCharacters(in: .whitespacesAndNewlines)
        if let existing {
            guard note != existing.note else { return false }
            guard !note.isEmpty else {
                showReaderNotice(L("笔记内容不能为空", "A note cannot be empty"))
                return false
            }
            BookmarkStore.shared.updateNote(id: existing.id, note: note)
            refreshBookmarkList()
            showReaderNotice(L("笔记已更新", "Note updated"))
            return true
        }
        guard !note.isEmpty, currentBook?.path == bookPath else { return false }
        addBookmark(note: note, snippetOverride: quote.isEmpty ? nil : quote)
        return true
    }

    private func refreshBookmarkList() {
        guard let book = currentBook else { return }
        bookmarksController?.setBookmarks(
            BookmarkStore.shared.bookmarks(for: book.path)
        )
    }

    private func jump(to bookmark: ReaderBookmark) {
        guard let book = currentBook, bookmark.bookPath == book.path else { return }
        if let comicView, book.format == "CBZ" {
            if let pageIndex = bookmark.pageIndex {
                comicView.goToPage(pageIndex)
            } else {
                let pageIndex = comicView.pageCount > 1
                    ? Int((min(max(bookmark.progress, 0), 0.999)
                        * Double(comicView.pageCount - 1)).rounded())
                    : 0
                comicView.goToPage(pageIndex)
            }
            return
        }
        if let pageIndex = bookmark.pageIndex,
           let pdfView,
           let document = pdfView.document,
           pageIndex >= 0,
           pageIndex < document.pageCount,
           let page = document.page(at: pageIndex) {
            contentView.layoutSubtreeIfNeeded()
            pdfRestoreTargetPage = pageIndex
            pdfView.go(to: page)
            if pageMode != .scroll {
                // The page-change notification is ignored while
                // `pdfRestoreTargetPage` is set, so refresh the label here.
                updatePageIndicator(page: pageIndex + 1, pages: document.pageCount)
            }
            let progress = document.pageCount > 1
                ? Double(pageIndex) / Double(document.pageCount - 1)
                : 0
            currentProgress = progress
            onProgress?(book.id, progress, nil, nil, false, true)
            DispatchQueue.main.async { [weak self] in
                self?.pdfRestoreTargetPage = nil
            }
            return
        }
        applyExternalProgress(
            bookID: book.id,
            progress: bookmark.progress,
            textProgress: bookmark.textProgress
        )
    }

    private func showReaderNotice(_ message: String) {
        noticeRestoreWorkItem?.cancel()
        let original = subtitleLabel.stringValue
        subtitleLabel.stringValue = message
        let work = DispatchWorkItem { [weak self] in
            guard let self, self.subtitleLabel.stringValue == message else { return }
            self.subtitleLabel.stringValue = original
        }
        noticeRestoreWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.4, execute: work)
    }

    @objc func showFind(_ sender: Any?) {
        guard currentBook != nil else { return }
        if comicView != nil {
            showReaderNotice(L("漫画模式不支持文字查找", "Text search is not available for comics"))
            return
        }
        findBar.isHidden = false
        view.window?.makeFirstResponder(findField)
        if let editor = findField.currentEditor() {
            editor.selectedRange = NSRange(location: 0, length: findField.stringValue.utf16.count)
        }
    }

    @objc private func closeFind() {
        findBar.isHidden = true
        findDebounce?.cancel()
        findResultLabel.stringValue = ""
        pdfFindMatches = []
        pdfFindIndex = -1
        lastFindQuery = ""
        pdfView?.highlightedSelections = nil
        findField.stringValue = ""
        if let webView {
            view.window?.makeFirstResponder(webView)
        } else if let pdfView {
            view.window?.makeFirstResponder(pdfView)
        }
    }

    @objc private func findNext() {
        performFind(forward: true)
    }

    @objc private func findPrevious() {
        performFind(forward: false)
    }

    private func performFind(forward: Bool) {
        let query = findField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else {
            findResultLabel.stringValue = ""
            pdfView?.highlightedSelections = nil
            return
        }

        if let pdfView, let document = pdfView.document {
            if query != lastFindQuery || pdfFindMatches.isEmpty {
                pdfFindMatches = document.findString(query, withOptions: [.caseInsensitive])
                pdfFindIndex = -1
                lastFindQuery = query
                pdfView.highlightedSelections = pdfFindMatches.isEmpty ? nil : pdfFindMatches
            }
            guard !pdfFindMatches.isEmpty else {
                findResultLabel.stringValue = L("无结果", "No match")
                return
            }
            if pdfFindIndex < 0 {
                pdfFindIndex = forward ? 0 : pdfFindMatches.count - 1
            } else {
                pdfFindIndex = (pdfFindIndex + (forward ? 1 : -1) + pdfFindMatches.count)
                    % pdfFindMatches.count
            }
            pdfView.go(to: pdfFindMatches[pdfFindIndex])
            findResultLabel.stringValue = "\(pdfFindIndex + 1) / \(pdfFindMatches.count)"
            return
        }

        guard let webView else { return }
        let configuration = WKFindConfiguration()
        configuration.backwards = !forward
        configuration.wraps = true
        configuration.caseSensitive = false
        webView.find(query, configuration: configuration) { [weak self] result in
            DispatchQueue.main.async {
                self?.findResultLabel.stringValue = result.matchFound
                    ? L("已找到", "Found")
                    : L("无结果", "No match")
            }
        }
    }

    func controlTextDidChange(_ notification: Notification) {
        guard (notification.object as? NSSearchField) === findField else { return }
        findDebounce?.cancel()
        lastFindQuery = ""
        pdfFindMatches = []
        pdfFindIndex = -1
        let work = DispatchWorkItem { [weak self] in
            self?.performFind(forward: true)
        }
        findDebounce = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3, execute: work)
    }

    private func sourceLabel(for book: LibraryBook) -> String {
        switch book.source {
        case .iCloud:
            return "iCloud"
        case .jianguoyun:
            return L("WebDAV", "WebDAV")
        case .local:
            return L("本地文件", "Local file")
        }
    }

    /// The phone's sentence is only trusted while this Mac's saved position is
    /// still the one it belongs to. As soon as the user reads further the sync
    /// layer clears it.
    private static func anchorText(for book: LibraryBook) -> String? {
        guard book.format != "PDF" else { return nil }
        guard let text = book.zenLocatorText?.trimmingCharacters(in: .whitespacesAndNewlines),
              !text.isEmpty,
              let anchor = book.zenLocatorAnchor,
              abs(anchor - (book.textProgress ?? book.progress)) <= 0.02 else {
            return nil
        }
        return text
    }

    func show(book: LibraryBook) {
        loadGeneration += 1
        let generation = loadGeneration
        currentBook = book
        comicSchemeHandler = nil
        updateModeButton()
        tocPopover?.close()
        bookmarkPopover?.close()
        findDebounce?.cancel()
        findBar.isHidden = true
        findField.stringValue = ""
        findResultLabel.stringValue = ""
        lastFindQuery = ""
        pdfFindMatches = []
        pdfFindIndex = -1
        placeholderState = .book
        // Web books open at the extracted-text fraction when a sync has stored
        // one; it is the metric the phone's position was converted into.
        // Books read by older builds fall back to the rendered scroll fraction.
        let webProgress = book.textProgress ?? book.progress
        currentProgress = min(max(webProgress, 0), 0.999)
        anchorText = Self.anchorText(for: book)
        titleLabel.stringValue = book.title
        subtitleLabel.stringValue = "\(book.format) · \(sourceLabel(for: book))"
        clearContent()
        emptyState.isHidden = true
        contentView.isHidden = false

        guard FileManager.default.fileExists(atPath: book.path) else {
            let isCloudCopy = book.source == .jianguoyun || ZenBookCache.contains(book.path)
            showUnsupported(message: ReaderError.missingFile(isCloudCopy: isCloudCopy).localizedDescription)
            return
        }

        switch book.format {
        case "TXT":
            showLoading(message: L("正在打开 TXT…", "Opening TXT…"))
            let url = URL(fileURLWithPath: book.path)
            let fontSize = self.fontSize
            let theme = self.themeName
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                do {
                    let result: (htmlURL: URL, accessRoot: URL)
                    if let cached = BookImporter.cachedReaderHTML(for: url) {
                        result = cached
                    } else {
                        let html = try BookImporter.txtHTML(
                            from: url,
                            fontSize: fontSize,
                            theme: theme,
                            title: book.title
                        )
                        result = BookImporter.storeReaderHTML(html, for: url)
                    }
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showTextHTML(result: result, progress: webProgress)
                    }
                } catch {
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showUnsupported(message: error.localizedDescription)
                    }
                }
            }
        case "MD":
            showLoading(message: L("正在打开 Markdown…", "Opening Markdown…"))
            let url = URL(fileURLWithPath: book.path)
            let fontSize = self.fontSize
            let theme = self.themeName
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                do {
                    let result: (htmlURL: URL, accessRoot: URL)
                    if let cached = BookImporter.cachedReaderHTML(for: url) {
                        result = cached
                    } else {
                        let html = try BookImporter.markdownHTML(
                            from: url,
                            fontSize: fontSize,
                            theme: theme,
                            title: book.title
                        )
                        result = BookImporter.storeReaderHTML(html, for: url)
                    }
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showTextHTML(result: result, progress: webProgress)
                    }
                } catch {
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showUnsupported(message: error.localizedDescription)
                    }
                }
            }
        case "PDF":
            showLoading(message: L("正在打开 PDF…", "Opening PDF…"))
            let url = URL(fileURLWithPath: book.path)
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                let document = PDFDocument(url: url)
                DispatchQueue.main.async {
                    guard let self, self.loadGeneration == generation else { return }
                    guard let document else {
                        self.showUnsupported(message: ReaderError.unsupportedFormat.localizedDescription)
                        return
                    }
                    self.showPDF(document: document, progress: book.progress)
                }
            }
        case "EPUB":
            showLoading(message: L("正在打开 EPUB…", "Opening EPUB…"))
            let url = URL(fileURLWithPath: book.path)
            let fontSize = self.fontSize
            let theme = self.themeName
            let publisherStyles = self.publisherStyles
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                do {
                    let result: (htmlURL: URL, accessRoot: URL)
                    if let cached = BookImporter.cachedReaderHTML(for: url) {
                        result = cached
                    } else {
                        let html = try BookImporter.epubHTML(
                            from: url,
                            fontSize: fontSize,
                            theme: theme,
                            publisherStyles: publisherStyles
                        )
                        result = BookImporter.storeReaderHTML(html, for: url)
                    }
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showEPUB(result: result, progress: webProgress)
                    }
                } catch {
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showUnsupported(message: error.localizedDescription)
                    }
                }
            }
        case "MOBI", "AZW", "AZW3":
            showLoading(message: L(
                "正在打开 \(book.format)…\n首次打开需要解析，之后会直接打开",
                "Opening \(book.format)…\nThe first open parses the book; later opens are immediate"
            ))
            let url = URL(fileURLWithPath: book.path)
            let fontSize = self.fontSize
            let theme = self.themeName
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                do {
                    let result: (htmlURL: URL, accessRoot: URL)
                    if let cached = BookImporter.cachedReaderHTML(for: url) {
                        result = cached
                    } else {
                        let html = try BookImporter.mobiHTML(
                            from: url,
                            fontSize: fontSize,
                            theme: theme
                        )
                        result = BookImporter.storeReaderHTML(html, for: url)
                    }
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showEPUB(result: result, progress: webProgress)
                    }
                } catch {
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showUnsupported(message: error.localizedDescription)
                    }
                }
            }
        case "FB2":
            showLoading(message: L("正在打开 FB2…", "Opening FB2…"))
            let url = URL(fileURLWithPath: book.path)
            let fontSize = self.fontSize
            let theme = self.themeName
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                do {
                    let result: (htmlURL: URL, accessRoot: URL)
                    if let cached = BookImporter.cachedReaderHTML(for: url) {
                        result = cached
                    } else {
                        let html = try BookImporter.fb2HTML(
                            from: url,
                            fontSize: fontSize,
                            theme: theme
                        )
                        result = BookImporter.storeReaderHTML(html, for: url)
                    }
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showTextHTML(result: result, progress: webProgress)
                    }
                } catch {
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showUnsupported(message: error.localizedDescription)
                    }
                }
            }
        case "CBZ":
            if comicPageMode == .scroll {
                showLoading(message: L("正在打开漫画…", "Opening comic…"))
                let url = URL(fileURLWithPath: book.path)
                let fontSize = self.fontSize
                let theme = self.themeName
                guard let handler = try? ComicPageSchemeHandler(url: url) else {
                    showUnsupported(message: ReaderError.comicInvalid.localizedDescription)
                    return
                }
                DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                    do {
                        let result: (htmlURL: URL, accessRoot: URL)
                        if let cached = BookImporter.cachedReaderHTML(for: url) {
                            result = cached
                        } else {
                            let html = try BookImporter.cbzHTML(
                                from: url,
                                fontSize: fontSize,
                                theme: theme
                            )
                            result = BookImporter.storeReaderHTML(html, for: url)
                        }
                        DispatchQueue.main.async {
                            guard let self, self.loadGeneration == generation else { return }
                            self.comicSchemeHandler = handler
                            self.showTextHTML(result: result, progress: webProgress)
                        }
                    } catch {
                        DispatchQueue.main.async {
                            guard let self, self.loadGeneration == generation else { return }
                            self.showUnsupported(message: error.localizedDescription)
                        }
                    }
                }
            } else {
                showNativeComic(book: book, url: URL(fileURLWithPath: book.path))
            }
        case "RTF":
            showLoading(message: L("正在打开 RTF…", "Opening RTF…"))
            let url = URL(fileURLWithPath: book.path)
            let fontSize = self.fontSize
            let theme = self.themeName
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                do {
                    let result: (htmlURL: URL, accessRoot: URL)
                    if let cached = BookImporter.cachedReaderHTML(for: url) {
                        result = cached
                    } else {
                        let html = try BookImporter.rtfHTML(
                            from: url,
                            fontSize: fontSize,
                            theme: theme
                        )
                        result = BookImporter.storeReaderHTML(html, for: url)
                    }
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showTextHTML(result: result, progress: webProgress)
                    }
                } catch {
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showUnsupported(message: error.localizedDescription)
                    }
                }
            }
        case "DOCX":
            showLoading(message: L("正在打开 DOCX…", "Opening DOCX…"))
            let url = URL(fileURLWithPath: book.path)
            let fontSize = self.fontSize
            let theme = self.themeName
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                do {
                    let result: (htmlURL: URL, accessRoot: URL)
                    if let cached = BookImporter.cachedReaderHTML(for: url) {
                        result = cached
                    } else {
                        let html = try BookImporter.docxHTML(
                            from: url,
                            fontSize: fontSize,
                            theme: theme
                        )
                        result = BookImporter.storeReaderHTML(html, for: url)
                    }
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showTextHTML(result: result, progress: webProgress)
                    }
                } catch {
                    DispatchQueue.main.async {
                        guard let self, self.loadGeneration == generation else { return }
                        self.showUnsupported(message: error.localizedDescription)
                    }
                }
            }
        default:
            showUnsupported(message: L("暂不支持 \(book.format) 格式", "\(book.format) format is not supported yet"))
        }
    }

    private func showTextHTML(result: (htmlURL: URL, accessRoot: URL), progress: Double) {
        clearContent()
        epubRoot = result.accessRoot
        addWebReader(result: result, progress: progress)
    }

    private func showNativeComic(book: LibraryBook, url: URL) {
        do {
            let view = try ComicReaderView(url: url, spread: comicPageMode == .spread)
            view.theme = themeName
            let saved = min(max(book.progress, 0), 0.999)
            let start = view.pageCount > 1
                ? Int((saved * Double(view.pageCount - 1)).rounded())
                : 0
            view.onPageChanged = { [weak self] first, last, total in
                self?.comicPageDidChange(
                    book: book,
                    first: first,
                    last: last,
                    total: total
                )
            }
            clearContent()
            emptyState.isHidden = true
            contentView.isHidden = false
            addContent(view)
            comicView = view
            showPositioningOverlay(hasSavedPosition: start > 0)
            view.goToPage(start)
            // Let the first page render before the cover is lifted, so the
            // comic never flashes an earlier page on the way to the saved one.
            DispatchQueue.main.async { [weak self] in
                guard let self, self.comicView === view else { return }
                self.hideLoadingOverlay()
            }
        } catch {
            showUnsupported(message: ReaderError.comicInvalid.localizedDescription)
        }
    }

    private func comicPageDidChange(
        book: LibraryBook,
        first: Int,
        last: Int,
        total: Int
    ) {
        guard currentBook?.id == book.id else { return }
        let fraction = total > 1
            ? Double(first) / Double(total - 1)
            : 0
        currentProgress = fraction
        if var updated = currentBook {
            updated.progress = fraction
            currentBook = updated
        }
        updateComicPageIndicator(first: first, last: last, total: total)
        onProgress?(
            book.id,
            fraction,
            nil,
            L("第 \(first + 1) 页", "Page \(first + 1)"),
            false,
            true
        )
    }

    private func updateComicPageIndicator(first: Int, last: Int, total: Int) {
        guard total > 0 else {
            hidePageIndicator()
            return
        }
        let start = min(max(first + 1, 1), total)
        let end = min(max(last + 1, start), total)
        lastPageInfo = (start, total)
        pageIndicatorLabel.stringValue = end > start
            ? "\(start)–\(end) / \(total)"
            : "\(start) / \(total)"
        pageIndicator.toolTip = end > start
            ? L("第 \(start)–\(end) 页，共 \(total) 页", "Pages \(start)–\(end) of \(total)")
            : L("第 \(start) 页，共 \(total) 页", "Page \(start) of \(total)")
        pageIndicator.isHidden = false
    }

    private func showPDF(document: PDFDocument, progress: Double) {
        clearContent()
        let viewer = PDFView()
        viewer.autoScales = true
        viewer.displayMode = pageMode == .scroll ? .singlePageContinuous : .singlePage
        viewer.backgroundColor = DesignTokens.surfaceStrong(themeName)
        viewer.document = document
        let click = NSClickGestureRecognizer(target: self, action: #selector(handlePDFClick(_:)))
        click.delaysPrimaryMouseButtonEvents = false
        viewer.addGestureRecognizer(click)
        addContent(viewer)
        pdfView = viewer
        showPositioningOverlay(hasSavedPosition: progress > 0.0005)
        guard document.pageCount > 0 else {
            hideLoadingOverlay()
            return
        }
        // `progress` is the zero-based page fraction (page / (count - 1)),
        // the same metric the sync uses, so round rather than floor to
        // avoid opening one page early.
        let pageIndex = min(
            document.pageCount - 1,
            max(0, Int((min(max(progress, 0), 0.999) * Double(document.pageCount - 1)).rounded()))
        )
        // PDFView silently clips `go(to:)` while its scroll view still has a
        // zero size: the jump lands near the top of the document instead, and
        // that page change would then overwrite the saved position (the
        // "46% shelf, 4% after clicking" bug). Lay out first, then jump.
        contentView.layoutSubtreeIfNeeded()
        pdfRestoreTargetPage = pageIndex
        viewer.go(to: document.page(at: pageIndex) ?? document.page(at: 0)!)
        if pageMode != .scroll {
            updatePageIndicator(page: pageIndex + 1, pages: document.pageCount)
        }
        pdfProgressObserver = NotificationCenter.default.addObserver(
            forName: Notification.Name.PDFViewPageChanged,
            object: viewer,
            queue: .main
        ) { [weak self, weak viewer] _ in
            guard let self, let viewer, let document = viewer.document,
                  let page = viewer.currentPage,
                  document.pageCount > 1 else { return }
            let pageIndex = document.index(for: page)
            if let target = self.pdfRestoreTargetPage {
                // The first layout pass can report an intermediate page before
                // the requested page is reached; never save that transient one.
                if pageIndex == target {
                    self.pdfRestoreTargetPage = nil
                    self.hideLoadingOverlay()
                }
                return
            }
            self.updatePageIndicator(page: pageIndex + 1, pages: document.pageCount)
            self.reportProgress(Double(pageIndex) / Double(document.pageCount - 1))
        }
        // If the window was not laid out yet, retry once on the next turn.
        DispatchQueue.main.async { [weak self, weak viewer] in
            guard let self, let viewer, self.pdfView === viewer,
                  let document = viewer.document,
                  let target = self.pdfRestoreTargetPage else {
                self?.hideLoadingOverlay()
                return
            }
            if let current = viewer.currentPage, document.index(for: current) == target {
                self.pdfRestoreTargetPage = nil
                self.hideLoadingOverlay()
                return
            }
            self.contentView.layoutSubtreeIfNeeded()
            if let page = document.page(at: target) {
                viewer.go(to: page)
            }
            self.pdfRestoreTargetPage = nil
            self.hideLoadingOverlay()
        }
    }

    private func showEPUB(result: (htmlURL: URL, accessRoot: URL), progress: Double) {
        clearContent()
        epubRoot = result.accessRoot
        addWebReader(result: result, progress: progress)
    }

    private func addWebReader(result: (htmlURL: URL, accessRoot: URL), progress: Double) {
        let controller = WKUserContentController()
        controller.add(self, name: "readerProgress")
        controller.add(self, name: "readerPageInfo")
        controller.add(self, name: "readerReady")
        let configuration = WKWebViewConfiguration()
        configuration.preferences.javaScriptEnabled = true
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.userContentController = controller
        if let comicSchemeHandler {
            configuration.setURLSchemeHandler(
                comicSchemeHandler,
                forURLScheme: ComicPageSchemeHandler.scheme
            )
        }
        let browser = WKWebView(frame: .zero, configuration: configuration)
        // Keep the WebView on a fixed appearance. When it inherited the
        // app's light/dark appearance, WebKit deferred its next paint for
        // seconds on a long book, so the reading page trailed the shelf
        // during a theme switch. The page is themed entirely through CSS.
        browser.appearance = NSAppearance(named: .aqua)
        browser.navigationDelegate = self
        // Public API replacement for private KVC drawsBackground: match the
        // page background so under-page areas stay opaque in the active theme.
        browser.underPageBackgroundColor = DesignTokens.bg(themeName)
        browser.loadFileURL(result.htmlURL, allowingReadAccessTo: result.accessRoot)
        addContent(browser)
        webView = browser
        webUserContentController = controller
        currentProgress = min(max(progress, 0), 0.999)
        showPositioningOverlay(hasSavedPosition: progress > 0.0005)
    }

    private var secondaryTextColor: NSColor {
        DesignTokens.muted(themeName)
    }

    private func showLoading(message: String) {
        showMessage(message, color: secondaryTextColor)
        showLoadingOverlay(message)
    }

    /// Shows the opaque loading cover. Parsing stages call it with their own
    /// message; once a viewer exists it switches to the positioning message
    /// and waits for the page to report that the saved place is on screen.
    private func showLoadingOverlay(_ message: String) {
        overlayGeneration += 1
        overlayTimeout?.cancel()
        loadingLabel.stringValue = message
        loadingOverlay.layer?.removeAllAnimations()
        loadingOverlay.alphaValue = 1
        loadingOverlay.isHidden = false
        loadingSpinner.startAnimation(nil)
        let work = DispatchWorkItem { [weak self] in
            // Safety net: a broken book must not leave the reader covered.
            self?.hideLoadingOverlay(animated: false)
        }
        overlayTimeout = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 5.0, execute: work)
    }

    private func showPositioningOverlay(hasSavedPosition: Bool) {
        showLoadingOverlay(
            hasSavedPosition
                ? L("正在回到上次阅读的位置…", "Returning to where you left off…")
                : L("正在排版…", "Laying out pages…")
        )
    }

    private func hideLoadingOverlay(animated: Bool = true) {
        overlayTimeout?.cancel()
        overlayTimeout = nil
        guard !loadingOverlay.isHidden else { return }
        overlayGeneration += 1
        let generation = overlayGeneration
        guard animated else {
            loadingOverlay.isHidden = true
            loadingOverlay.alphaValue = 1
            loadingSpinner.stopAnimation(nil)
            return
        }
        // A short fade hides the switch from the overlay to the positioned
        // page without letting the first page flash through.
        NSAnimationContext.runAnimationGroup({ context in
            context.duration = 0.16
            self.loadingOverlay.animator().alphaValue = 0
        }, completionHandler: { [weak self] in
            guard let self, self.overlayGeneration == generation else { return }
            self.loadingOverlay.isHidden = true
            self.loadingOverlay.alphaValue = 1
            self.loadingSpinner.stopAnimation(nil)
        })
    }

    private func showUnsupported(message: String) {
        showMessage(message, color: secondaryTextColor)
    }

    private func showMessage(_ message: String, color: NSColor) {
        hideLoadingOverlay(animated: false)
        clearContent()
        let unsupportedView = NSView()
        unsupportedView.wantsLayer = true
        unsupportedView.layer?.backgroundColor = NSColor.clear.cgColor

        let label = NSTextField(labelWithString: message)
        label.alignment = .center
        label.maximumNumberOfLines = 6
        label.font = NSFont.systemFont(ofSize: 15)
        label.textColor = color
        label.translatesAutoresizingMaskIntoConstraints = false
        unsupportedView.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: unsupportedView.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: unsupportedView.centerYAnchor),
            label.leadingAnchor.constraint(greaterThanOrEqualTo: unsupportedView.leadingAnchor, constant: 32),
            label.trailingAnchor.constraint(lessThanOrEqualTo: unsupportedView.trailingAnchor, constant: -32)
        ])
        addContent(unsupportedView)
    }

    private func addContent(_ content: NSView) {
        contentView.addSubview(content)
        content.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            content.topAnchor.constraint(equalTo: contentView.topAnchor),
            content.leadingAnchor.constraint(equalTo: contentView.leadingAnchor),
            content.trailingAnchor.constraint(equalTo: contentView.trailingAnchor),
            content.bottomAnchor.constraint(equalTo: contentView.bottomAnchor)
        ])
    }

    private func clearContent() {
        if let pdfProgressObserver {
            NotificationCenter.default.removeObserver(pdfProgressObserver)
            self.pdfProgressObserver = nil
        }
        pdfRestoreTargetPage = nil
        webUserContentController?.removeScriptMessageHandler(forName: "readerProgress")
        webUserContentController?.removeScriptMessageHandler(forName: "readerPageInfo")
        webUserContentController?.removeScriptMessageHandler(forName: "readerReady")
        webUserContentController = nil
        contentView.subviews.forEach { $0.removeFromSuperview() }
        textView = nil
        pdfView = nil
        webView = nil
        comicView = nil
        epubRoot = nil
        findBar.isHidden = true
        tocPopover?.close()
        bookmarkPopover?.close()
        hidePageIndicator()
    }

    private func showEmptyState() {
        comicSchemeHandler = nil
        placeholderState = .empty
        titleLabel.stringValue = L("选择一本书开始阅读", "Select a book to start reading")
        subtitleLabel.stringValue = L("支持拖入本地文件，内容保存在你的 Mac 上", "Drag in local files; content stays on your Mac")
        clearContent()
        hideLoadingOverlay(animated: false)
        contentView.isHidden = true
        emptyState.isHidden = false
    }

    func handleBookRemoved(path: String) {
        guard currentBook?.path == path else { return }
        currentBook = nil
        currentProgress = 0
        placeholderState = .removed
        titleLabel.stringValue = L("这本书已从 iCloud 文件夹移除", "This book was removed from the iCloud folder")
        subtitleLabel.stringValue = L("请重新导入文件，或从左侧选择其他书籍", "Import it again or choose another book")
        showMessage(
            L("当前书籍文件已不存在\n同步已将它从书架移除", "The book file no longer exists\nSync removed it from the library"),
            color: secondaryTextColor
        )
    }

    func handleLibraryCleared() {
        currentBook = nil
        currentProgress = 0
        placeholderState = .removed
        titleLabel.stringValue = L("书架已清空", "Library cleared")
        subtitleLabel.stringValue = L("书籍文件仍然保留在原来的文件夹中", "Book files remain in their original folders")
        emptyState.isHidden = true
        contentView.isHidden = false
        showMessage(
            L("只清除了 EasyRead 的书架记录\n没有删除任何书籍文件或云端进度",
              "Only EasyRead's bookshelf records were cleared\nNo book files or cloud positions were deleted"),
            color: secondaryTextColor
        )
    }

    /// When the user switches to another library, a book from the previous
    /// library must not stay open behind the new shelf.
    func closeBookIfNotInLibrary(_ bookIDs: Set<UUID>) {
        guard let currentBook, !bookIDs.contains(currentBook.id) else { return }
        self.currentBook = nil
        currentProgress = 0
        loadGeneration += 1
        showEmptyState()
    }

    func applyLanguage() {
        showSidebarButton.title = L("显示书架", "Show Library")
        showSidebarButton.toolTip = L("显示左侧书架（⌘⇧S）", "Show sidebar (⌘⇧S)")
        themeButton.title = ReaderTheme.label(themeName)
        themeButton.toolTip = L("选择阅读主题", "Choose a reading theme")
        updateModeButton()
        if let lastPageInfo {
            updatePageIndicator(page: lastPageInfo.page, pages: lastPageInfo.pages)
        }
        emptyTitleLabel.stringValue = L("安静地读一本书", "Read in peace")
        emptySubtitleLabel.stringValue = L(
            "从左侧导入书籍，或直接把文件拖进窗口",
            "Import books from the sidebar, or drag files into the window"
        )

        switch placeholderState {
        case .book:
            if let currentBook {
                subtitleLabel.stringValue = "\(currentBook.format) · \(sourceLabel(for: currentBook))"
            }
        case .removed:
            titleLabel.stringValue = L("这本书已从 iCloud 文件夹移除", "This book was removed from the iCloud folder")
            subtitleLabel.stringValue = L("请重新导入文件，或从左侧选择其他书籍", "Import it again or choose another book")
            showMessage(
                L("当前书籍文件已不存在\n同步已将它从书架移除", "The book file no longer exists\nSync removed it from the library"),
                color: secondaryTextColor
            )
        case .empty:
            showEmptyState()
        }
    }

    @objc private func decreaseFont() {
        fontSize = max(12, fontSize - 1)
        UserDefaults.standard.set(Double(fontSize), forKey: "ReaderFontSize")
        fontSizeLabel.stringValue = "\(Int(fontSize))"
        textView?.font = NSFont(name: "Georgia", size: fontSize) ?? NSFont.systemFont(ofSize: fontSize)
        applyWebViewReaderStyle()
    }

    @objc private func increaseFont() {
        fontSize = min(32, fontSize + 1)
        UserDefaults.standard.set(Double(fontSize), forKey: "ReaderFontSize")
        fontSizeLabel.stringValue = "\(Int(fontSize))"
        textView?.font = NSFont(name: "Georgia", size: fontSize) ?? NSFont.systemFont(ofSize: fontSize)
        applyWebViewReaderStyle()
    }

    func setTheme(_ theme: String) {
        let normalized = ReaderTheme.order.contains(theme) ? theme : ReaderTheme.defaultTheme
        themeName = normalized
        ReaderTheme.store(themeName, themeKey: "ReaderTheme", darkKey: "ReaderDarkMode")
        applyThemeAppearance()
        onThemeChanged?(isDarkMode)
    }

    @objc func toggleTheme() {
        setTheme(ReaderTheme.next(themeName))
    }

    /// Lets the user pick a theme directly instead of cycling through them.
    @objc private func showThemeMenu() {
        let menu = NSMenu()
        for theme in ReaderTheme.order {
            let item = NSMenuItem(
                title: ReaderTheme.label(theme),
                action: #selector(chooseTheme(_:)),
                keyEquivalent: ""
            )
            item.target = self
            item.representedObject = theme
            item.state = theme == themeName ? .on : .off
            item.toolTip = ReaderTheme.hint(theme)
            menu.addItem(item)
        }
        menu.addItem(.separator())
        let cycle = NSMenuItem(
            title: L("下一个主题", "Next Theme"),
            action: #selector(toggleTheme),
            keyEquivalent: ""
        )
        cycle.target = self
        menu.addItem(cycle)
        menu.popUp(
            positioning: nil,
            at: NSPoint(x: 0, y: themeButton.bounds.height + 4),
            in: themeButton
        )
    }

    @objc private func chooseTheme(_ sender: NSMenuItem) {
        guard let theme = sender.representedObject as? String else { return }
        setTheme(theme)
    }

    private func applyThemeAppearance() {
        let dark = ReaderTheme.isDark(themeName)
        view.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        let background = DesignTokens.bg(themeName)
        view.layer?.backgroundColor = background.cgColor
        toolbarBar.layer?.backgroundColor = DesignTokens.surface(themeName).cgColor
        toolbarBottomLine.layer?.backgroundColor = DesignTokens.line(themeName).cgColor
        loadingOverlay.layer?.backgroundColor = background.cgColor
        loadingLabel.textColor = DesignTokens.muted(themeName)
        titleLabel.textColor = DesignTokens.fg(themeName)
        subtitleLabel.textColor = DesignTokens.muted(themeName)
        fontSizeLabel.textColor = DesignTokens.fg(themeName)
        emptyMark.textColor = DesignTokens.accent(themeName).withAlphaComponent(0.42)
        emptyTitleLabel.textColor = DesignTokens.fg(themeName)
        emptySubtitleLabel.textColor = DesignTokens.muted(themeName)
        textView?.textColor = DesignTokens.fg(themeName)
        pdfView?.backgroundColor = DesignTokens.surfaceStrong(themeName)
        comicView?.theme = themeName
        pageIndicator.layer?.backgroundColor = DesignTokens.surfaceStrong(themeName).cgColor
        pageIndicator.layer?.borderColor = DesignTokens.line(themeName).cgColor
        pageIndicatorLabel.textColor = DesignTokens.fg(themeName)
        themeButton.title = ReaderTheme.label(themeName)
        let symbol = themeName == DesignTokens.night ? "moon"
            : (themeName == DesignTokens.sepia ? "sun.min" : "sun.max")
        themeButton.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)
        themeButton.toolTip = L("选择阅读主题", "Choose a reading theme")
        applyWebViewReaderStyle(reflow: false)
    }

    @objc private func toggleSidebarRequested() {
        onToggleSidebar?()
    }

    func setSidebarVisible(_ visible: Bool) {
        showSidebarButton.isHidden = visible
    }

    private var webReaderStyleScript: String {
        let background = DesignTokens.hex("bg", themeName)
        let foreground = DesignTokens.hex("fg", themeName)
        let muted = DesignTokens.hex("muted", themeName)
        let link = DesignTokens.hex("accent", themeName)
        let rule = DesignTokens.hex("line", themeName)
        let codeBackground = DesignTokens.hex("surfaceStrong", themeName)
        let quoteBackground = DesignTokens.hex("surface", themeName)
        return """
        document.body.style.background='\(background)';
        document.body.style.color='\(foreground)';
        document.body.style.fontSize='\(Int(fontSize))px';
        var readerRoot = document.documentElement;
        readerRoot.style.setProperty('color-scheme', '\(ReaderTheme.isDark(themeName) ? "dark" : "light")');
        readerRoot.style.setProperty('--reader-link', '\(link)');
        readerRoot.style.setProperty('--reader-muted', '\(muted)');
        readerRoot.style.setProperty('--reader-rule', '\(rule)');
        readerRoot.style.setProperty('--reader-code-bg', '\(codeBackground)');
        readerRoot.style.setProperty('--reader-quote-bg', '\(quoteBackground)');
        var page = document.querySelector('.page');
        if (page) { page.style.fontSize='\(Int(fontSize))px'; }
        """
    }

    private func applyWebViewReaderStyle(reflow: Bool = true) {
        guard let webView else { return }
        // A font-size change must re-paginate, so capture the text position
        // and let `afterStyleChange` lay the book out again. A theme change
        // only swaps colors: re-paginating a long book here kept the reader
        // seconds behind the shelf.
        let script = reflow
            ? """
            (function() {
              var pager = window.__intelReaderPager;
              if (pager && pager.applyFontSize) {
                // The pager resizes immediately and coalesces the expensive
                // re-pagination, so rapid A+/A- clicks stay responsive.
                pager.applyFontSize(\(Int(fontSize)));
                return;
              }
              var position = (pager && pager.capturePosition)
                ? pager.capturePosition()
                : null;
              \(webReaderStyleScript)
              if (pager && pager.afterStyleChange) {
                pager.afterStyleChange(position);
              }
            })();
            """
            : """
            (function() {
              \(webReaderStyleScript)
              if (window.__intelReaderPager && window.__intelReaderPager.refreshTheme) {
                window.__intelReaderPager.refreshTheme();
              }
            })();
            """
        webView.evaluateJavaScript(script)
    }

    private func updateModeButton() {
        let mode = activePageMode
        modeButton.title = mode.buttonTitle
        let symbol = mode == .scroll ? "book" : "book.pages"
        modeButton.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)
            ?? NSImage(systemSymbolName: "book", accessibilityDescription: nil)
        modeButton.toolTip = "\(mode.menuTitle) · \(mode.menuDetail)"
    }

    @objc private func showPageModeMenu() {
        let menu = NSMenu()
        let modes: [PageMode] = currentBook?.format == "CBZ"
            ? [.scroll, .spread, .horizontal, .vertical]
            : [.scroll, .horizontal, .vertical]
        for mode in modes {
            let item = NSMenuItem(
                title: mode.menuTitle,
                action: #selector(choosePageMode(_:)),
                keyEquivalent: ""
            )
            item.target = self
            item.representedObject = mode.rawValue
            item.state = mode == activePageMode ? .on : .off
            item.toolTip = mode.menuDetail
            menu.addItem(item)
        }
        menu.addItem(.separator())
        let hint = NSMenuItem(
            title: L("翻页键：← → ↑ ↓ · PageUp/PageDown · 空格",
                     "Page keys: ← → ↑ ↓ · PageUp/PageDown · Space"),
            action: nil,
            keyEquivalent: ""
        )
        hint.isEnabled = false
        menu.addItem(hint)
        menu.popUp(
            positioning: nil,
            at: NSPoint(x: 0, y: modeButton.bounds.height + 4),
            in: modeButton
        )
    }

    @objc private func choosePageMode(_ sender: NSMenuItem) {
        guard let raw = sender.representedObject as? String,
              let mode = PageMode(rawValue: raw) else { return }
        setPageMode(mode)
    }

    private func setPageMode(_ mode: PageMode) {
        if currentBook?.format == "CBZ" {
            guard mode != comicPageMode else { return }
            comicPageMode = mode
            UserDefaults.standard.set(mode.rawValue, forKey: "ReaderComicPageMode")
        } else {
            guard mode != pageMode, mode != .spread else { return }
            pageMode = mode
            UserDefaults.standard.set(mode.rawValue, forKey: "ReaderPageMode")
        }
        updateModeButton()
        applyPageModeToContent()
        if activePageMode == .scroll {
            hidePageIndicator()
        } else if let pdfView, let document = pdfView.document, document.pageCount > 0 {
            let index = pdfView.currentPage.map { document.index(for: $0) } ?? 0
            updatePageIndicator(page: index + 1, pages: document.pageCount)
        }
    }

    /// Applies the current mode to the content already on screen. New web
    /// books receive the mode with their `didFinish` script and new PDFs when
    /// `showPDF` picks the display mode.
    private func applyPageModeToContent() {
        if currentBook?.format == "CBZ" {
            guard let book = currentBook else { return }
            var updated = book
            if let comicView {
                updated.progress = comicView.pageFraction
            }
            currentBook = updated
            show(book: updated)
            return
        }
        if let webView {
            webView.evaluateJavaScript(
                "window.__intelReaderSetMode && window.__intelReaderSetMode('\(pageMode.rawValue)');"
            )
        }
        guard let pdfView, let document = pdfView.document, document.pageCount > 0 else { return }
        let current = pdfView.currentPage.map { document.index(for: $0) } ?? 0
        pdfView.displayMode = pageMode == .scroll ? .singlePageContinuous : .singlePage
        contentView.layoutSubtreeIfNeeded()
        if let page = document.page(at: current) {
            // Same page in a different display mode: the page-change
            // notification that follows reports nothing new.
            pdfView.go(to: page)
        }
    }

    private func updatePageIndicator(page: Int, pages: Int) {
        guard pageMode != .scroll, pages > 0, currentBook != nil else {
            hidePageIndicator()
            return
        }
        let clampedPage = min(max(page, 1), pages)
        lastPageInfo = (clampedPage, pages)
        pageIndicatorLabel.stringValue = "\(clampedPage) / \(pages)"
        pageIndicator.toolTip = L(
            "第 \(clampedPage) 页，共 \(pages) 页",
            "Page \(clampedPage) of \(pages)"
        )
        pageIndicator.isHidden = false
    }

    private func hidePageIndicator() {
        lastPageInfo = nil
        pageIndicator.isHidden = true
    }

    // MARK: Paged navigation

    @objc private func handlePDFClick(_ gesture: NSClickGestureRecognizer) {
        guard gesture.state == .ended, pageMode != .scroll,
              let viewer = pdfView, viewer.bounds.width > 0 else { return }
        let x = gesture.location(in: viewer).x
        if x < viewer.bounds.width * 0.15 {
            turnPDFPage(-1)
        } else if x > viewer.bounds.width * 0.85 {
            turnPDFPage(1)
        }
    }

    private func turnPDFPage(_ delta: Int) {
        guard pageMode != .scroll,
              let viewer = pdfView,
              let document = viewer.document,
              document.pageCount > 1 else { return }
        let current = viewer.currentPage.map { document.index(for: $0) } ?? 0
        let target = min(document.pageCount - 1, max(0, current + delta))
        guard target != current, let page = document.page(at: target) else { return }
        viewer.go(to: page)
        updatePageIndicator(page: target + 1, pages: document.pageCount)
    }

    private func turnPage(_ delta: Int) {
        if let comicView {
            if delta < 0 {
                comicView.previousPage()
            } else {
                comicView.nextPage()
            }
            return
        }
        if currentBook?.format == "PDF" {
            turnPDFPage(delta)
            return
        }
        webView?.evaluateJavaScript(
            "window.__intelReaderTurnPage && window.__intelReaderTurnPage(\(delta));"
        )
    }

    override func viewDidAppear() {
        super.viewDidAppear()
        if readerKeyMonitor == nil {
            readerKeyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
                guard let self else { return event }
                return self.handleReaderKey(event) ? nil : event
            }
        }
        if readerWheelMonitor == nil {
            readerWheelMonitor = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { [weak self] event in
                guard let self else { return event }
                return self.handleReaderWheel(event) ? nil : event
            }
        }
    }

    private func handleReaderKey(_ event: NSEvent) -> Bool {
        guard currentBook != nil, event.window === view.window,
              activePageMode != .scroll else { return false }
        let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
        if flags.contains(.command) || flags.contains(.control) || flags.contains(.option) {
            return false
        }
        // Never steal keystrokes from a text field, such as the sidebar
        // search box while the shelf is visible.
        if let editor = view.window?.firstResponder as? NSTextView, editor.isEditable {
            return false
        }
        let delta: Int
        switch event.keyCode {
        case 123, 126, 116:
            delta = -1
        case 124, 125, 121:
            delta = 1
        case 49:
            delta = flags.contains(.shift) ? -1 : 1
        default:
            return false
        }
        turnPage(delta)
        return true
    }

    private func handleReaderWheel(_ event: NSEvent) -> Bool {
        if let comicView {
            return handleComicWheel(event, comic: comicView)
        }
        return handlePDFWheel(event)
    }

    private func handleComicWheel(_ event: NSEvent, comic: ComicReaderView) -> Bool {
        guard activePageMode != .scroll, event.window === view.window else { return false }
        let point = comic.convert(event.locationInWindow, from: nil)
        guard comic.bounds.contains(point) else { return false }
        if event.phase == .began { comicWheelAccumulator = 0 }
        let travel = event.scrollingDeltaY != 0 ? event.scrollingDeltaY : event.scrollingDeltaX
        comicWheelAccumulator += travel
        guard abs(comicWheelAccumulator) >= 40 else { return false }
        let now = ProcessInfo.processInfo.systemUptime
        guard now - comicLastWheelTurn > 0.35 else { return false }
        if comicWheelAccumulator > 0 {
            comic.previousPage()
        } else {
            comic.nextPage()
        }
        comicWheelAccumulator = 0
        comicLastWheelTurn = now
        return true
    }

    private func handlePDFWheel(_ event: NSEvent) -> Bool {
        guard pageMode != .scroll,
              let viewer = pdfView,
              event.window === view.window else { return false }
        let point = viewer.convert(event.locationInWindow, from: nil)
        guard viewer.bounds.contains(point) else { return false }
        if event.phase == .began { pdfWheelAccumulator = 0 }
        let travel = event.scrollingDeltaY != 0 ? event.scrollingDeltaY : event.scrollingDeltaX
        pdfWheelAccumulator += travel
        guard abs(pdfWheelAccumulator) >= 40 else { return false }
        let now = ProcessInfo.processInfo.systemUptime
        guard now - pdfLastWheelTurn > 0.55 else { return false }
        // Scrolling up shows the previous page, like any paged reader.
        let delta = pdfWheelAccumulator > 0 ? -1 : 1
        pdfWheelAccumulator = 0
        pdfLastWheelTurn = now
        turnPDFPage(delta)
        return true
    }

    deinit {
        if let readerKeyMonitor { NSEvent.removeMonitor(readerKeyMonitor) }
        if let readerWheelMonitor { NSEvent.removeMonitor(readerWheelMonitor) }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "readerReady" {
            // The page applies the stored position before posting this; only
            // a message from the live WebView may lift the loading cover.
            if message.webView === webView {
                hideLoadingOverlay()
            }
            return
        }
        if message.name == "readerPageInfo" {
            if let payload = message.body as? [String: Any],
               let page = payload["page"] as? NSNumber,
               let pages = payload["pages"] as? NSNumber {
                updatePageIndicator(page: page.intValue, pages: pages.intValue)
            }
            return
        }
        guard message.name == "readerProgress" else { return }
        if let value = message.body as? NSNumber {
            reportProgress(value.doubleValue)
            return
        }
        guard let payload = message.body as? [String: Any],
              let value = payload["progress"] as? NSNumber else { return }
        if let page = payload["page"] as? NSNumber,
           let pages = payload["pages"] as? NSNumber {
            updatePageIndicator(page: page.intValue, pages: pages.intValue)
        }
        let snippet = (payload["text"] as? String)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let textProgress = (payload["textProgress"] as? NSNumber)?.doubleValue
        let anchored = (payload["anchored"] as? Bool) ?? false
        let settled = (payload["settled"] as? Bool) ?? false
        reportProgress(
            value.doubleValue,
            textProgress: textProgress,
            snippet: (snippet?.isEmpty ?? true) ? nil : snippet,
            anchored: anchored,
            settled: settled
        )
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        // Never allow subframe navigations (iframes/frames) inside the reader.
        if let targetFrame = navigationAction.targetFrame, !targetFrame.isMainFrame {
            decisionHandler(.cancel)
            return
        }
        if let url = navigationAction.request.url, let scheme = url.scheme?.lowercased() {
            // Local workspace document, local resources and same-file #anchors.
            if scheme == "file" || scheme == ComicPageSchemeHandler.scheme {
                decisionHandler(.allow)
                return
            }
            // Explicit user clicks on web/mail/tel links open externally in the
            // system app; non-user navigations (JS/redirects) to http(s) or
            // javascript:/data: URLs are cancelled outright.
            if navigationAction.navigationType == .linkActivated,
               ["http", "https", "mailto", "tel"].contains(scheme) {
                NSWorkspace.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.cancel)
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        // window.open / target="_blank" never create reader pop-up webviews.
        if navigationAction.navigationType == .linkActivated,
           let url = navigationAction.request.url,
           let scheme = url.scheme?.lowercased(),
           ["http", "https", "mailto"].contains(scheme) {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let progress = min(max(currentProgress, 0), 0.999)
        let currentTextFraction: Double? = {
            guard let book = currentBook, book.format != "PDF" else { return nil }
            return book.textProgress.map { min(max($0, 0), 1) }
        }()
        let needle = anchorText?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let script = SharedCoreParserBridge.macPagerScript(
            styleScript: webReaderStyleScript,
            fallbackProgress: progress,
            textFraction: currentTextFraction,
            needleLiteral: Self.javaScriptStringLiteral(needle),
            hasAnchor: !needle.isEmpty,
            pageMode: pageMode.rawValue
        )
        if !script.isEmpty {
            webView.evaluateJavaScript(script)
        }
    }

    private static func javaScriptStringLiteral(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
              let encoded = String(data: data, encoding: .utf8),
              encoded.count >= 2 else {
            return "\"\""
        }
        return String(encoded.dropFirst().dropLast())
    }

    func applyExternalProgress(
        bookID: UUID,
        progress: Double,
        textProgress: Double? = nil,
        locatorText: String? = nil
    ) {
        guard currentBook?.id == bookID else { return }
        let value = min(max(progress, 0), 1)
        currentProgress = value
        currentBook?.progress = value
        if let textProgress, var book = currentBook, book.format != "PDF" {
            book.textProgress = min(max(textProgress, 0), 1)
            currentBook = book
        }
        let needle = (locatorText ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        anchorText = needle.isEmpty ? nil : needle
        if let pdfView, let document = pdfView.document, document.pageCount > 1 {
            let index = min(
                document.pageCount - 1,
                max(0, Int((value * Double(document.pageCount - 1)).rounded()))
            )
            if let page = document.page(at: index) {
                // This jump carries the cloud timestamp; the page-change
                // notification it causes must not rewrite the position with a
                // fresh local timestamp.
                pdfRestoreTargetPage = index
                pdfView.go(to: page)
                DispatchQueue.main.async { [weak self] in
                    self?.pdfRestoreTargetPage = nil
                }
            }
            return
        }
        if let webView {
            let needleLiteral = Self.javaScriptStringLiteral(needle)
            let textFractionLiteral = currentBook?.textProgress.map {
                "\(min(max($0, 0), 1))"
            } ?? "null"
            let script = """
            if (window.__intelReaderGoTo) {
              window.__intelReaderGoTo(\(needleLiteral), \(value), \(textFractionLiteral));
            } else {
              var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
              window.scrollTo(0, max * \(value));
            }
            """
            webView.evaluateJavaScript(script)
        }
    }

    private func reportProgress(
        _ progress: Double,
        textProgress: Double? = nil,
        snippet: String? = nil,
        anchored: Bool = false,
        settled: Bool = false
    ) {
        let value = min(max(progress, 0), 1)
        let textValue = textProgress.map { min(max($0, 0), 1) }
        if anchored {
            currentProgress = value
            if var book = currentBook {
                book.progress = value
                if let textValue, book.format != "PDF" {
                    book.textProgress = textValue
                }
                currentBook = book
                onProgress?(book.id, value, textValue, snippet, true, true)
            }
            return
        }
        // Regular scroll reports are throttled to one percent so the library
        // file is not written on every frame. A settled report always lands,
        // which keeps the upload anchor on the exact line the user stopped at.
        // PDFs are page-driven: one page of a long document is well under one
        // percent, so throttle them by the page instead.
        let threshold = (settled || currentBook?.format == "PDF") ? 0.0005 : 0.01
        let textMoved = textValue.map {
            abs($0 - (currentBook?.textProgress ?? -1)) >= threshold
        } ?? false
        guard abs(value - currentProgress) >= threshold || textMoved else { return }
        currentProgress = value
        if var book = currentBook {
            book.progress = value
            if let textValue, book.format != "PDF" {
                book.textProgress = textValue
            }
            currentBook = book
        }
        if let id = currentBook?.id {
            onProgress?(id, value, textValue, snippet, false, settled)
        }
    }
}

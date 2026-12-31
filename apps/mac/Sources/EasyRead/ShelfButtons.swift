import AppKit
import Foundation

enum ShelfDisplayMode: String {
    case list
    case covers
}

/// Shared behavior for both shelf presentations: selection, hover, context
/// menu and theming. The list row and the cover cell only contribute their
/// own content views.
class ShelfBookButton: NSButton {
    private(set) var book: LibraryBook
    var onSelect: ((LibraryBook) -> Void)?
    var onEditMetadata: ((LibraryBook) -> Void)?
    var onRemove: ((LibraryBook) -> Void)?
    var onRemoveFromCloud: ((LibraryBook) -> Void)?
    var onHoverChanged: ((Bool) -> Void)?

    private var isHovered = false
    var isDark = false

    var hoverBackgroundColor: NSColor {
        isDark ? NSColor(calibratedWhite: 0.22, alpha: 1) : NSColor(calibratedWhite: 0.89, alpha: 1)
    }

    init(book: LibraryBook) {
        self.book = book
        super.init(frame: .zero)

        title = ""
        isBordered = false
        focusRingType = .none
        setButtonType(.momentaryChange)
        target = self
        action = #selector(clicked)

        wantsLayer = true
        layer?.cornerRadius = 7
        layer?.backgroundColor = NSColor.clear.cgColor
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool {
        true
    }

    @objc private func clicked() {
        onSelect?(book)
    }

    override func rightMouseDown(with event: NSEvent) {
        let menu = NSMenu()
        menu.addItem(withTitle: L("编辑书名和作者", "Edit Title & Author"), action: #selector(editMetadataRequested), keyEquivalent: "")
        menu.addItem(withTitle: L("在访达中显示", "Show in Finder"), action: #selector(revealInFinderRequested), keyEquivalent: "")
        menu.addItem(.separator())
        menu.addItem(withTitle: L("从书架移除", "Remove from Library"), action: #selector(removeRequested), keyEquivalent: "")
        if book.source == .jianguoyun {
            menu.addItem(withTitle: L("从 WebDAV 删除并移出书架", "Delete from WebDAV & Remove"), action: #selector(removeFromCloudRequested), keyEquivalent: "")
        } else if FolderLibraryStore.shared.contains(URL(fileURLWithPath: book.path)) {
            if book.source == .iCloud {
                menu.addItem(withTitle: L("从 iCloud 删除并移出书架", "Delete from iCloud & Remove"), action: #selector(removeFromCloudRequested), keyEquivalent: "")
            } else {
                menu.addItem(withTitle: L("从书库文件夹删除并移出书架", "Delete from Library Folder & Remove"), action: #selector(removeFromCloudRequested), keyEquivalent: "")
            }
        }
        menu.items.forEach { $0.target = self }
        NSMenu.popUpContextMenu(menu, with: event, for: self)
    }

    @objc private func editMetadataRequested() {
        onEditMetadata?(book)
    }

    @objc private func revealInFinderRequested() {
        let url = URL(fileURLWithPath: book.path)
        guard FileManager.default.fileExists(atPath: book.path) else {
            let alert = NSAlert()
            alert.messageText = L("找不到书籍文件", "Book file not found")
            alert.informativeText = L(
                "文件可能已被移动或删除：\n\(book.path)",
                "The file may have been moved or deleted:\n\(book.path)"
            )
            alert.alertStyle = .warning
            alert.addButton(withTitle: L("好", "OK"))
            if let window {
                alert.beginSheetModal(for: window)
            } else {
                alert.runModal()
            }
            return
        }
        NSWorkspace.shared.activateFileViewerSelecting([url])
    }

    @objc private func removeRequested() {
        onRemove?(book)
    }

    @objc private func removeFromCloudRequested() {
        onRemoveFromCloud?(book)
    }

    func setHovered(_ hovered: Bool) {
        guard hovered != isHovered else { return }
        isHovered = hovered
        layer?.backgroundColor = hovered
            ? hoverBackgroundColor.cgColor
            : NSColor.clear.cgColor
    }

    func applyTheme(isDark: Bool) {
        self.isDark = isDark
        updateAppearance()
        layer?.backgroundColor = isHovered
            ? hoverBackgroundColor.cgColor
            : NSColor.clear.cgColor
    }

    /// Subclasses recolor their own content.
    func updateAppearance() {}

    override func mouseEntered(with event: NSEvent) {
        onHoverChanged?(true)
    }

    override func mouseExited(with event: NSEvent) {
        onHoverChanged?(false)
    }

    override func updateTrackingAreas() {
        trackingAreas.forEach(removeTrackingArea)
        let area = NSTrackingArea(
            rect: bounds,
            options: [.mouseEnteredAndExited, .activeInKeyWindow],
            owner: self
        )
        addTrackingArea(area)
    }

    override var intrinsicContentSize: NSSize {
        NSSize(width: NSView.noIntrinsicMetric, height: 72)
    }

    func update(book: LibraryBook) {
        self.book = book
        updateContent()
    }

    func updateContent() {}

    static func progressText(_ progress: Double) -> String {
        progress <= 0 ? L("未开始", "Not started") : "\(Int(progress * 100))%"
    }

    static func authorText(for book: LibraryBook) -> String {
        book.author.isEmpty ? L("作者未设置", "Author not set") : book.author
    }
}

final class BookRowButton: ShelfBookButton {
    static let rowHeight: CGFloat = 72

    private let titleLabel: NSTextField
    private let detailLabel: NSTextField

    override init(book: LibraryBook) {
        titleLabel = NSTextField(labelWithString: book.title)
        detailLabel = NSTextField(labelWithString: Self.detailText(for: book))
        super.init(book: book)

        titleLabel.font = NSFont.systemFont(ofSize: 13, weight: .medium)
        titleLabel.textColor = NSColor(calibratedWhite: 0.18, alpha: 1)
        titleLabel.lineBreakMode = .byTruncatingTail
        titleLabel.maximumNumberOfLines = 1
        titleLabel.isSelectable = false
        titleLabel.isEditable = false
        titleLabel.isBezeled = false
        titleLabel.isBordered = false
        titleLabel.drawsBackground = false

        detailLabel.font = NSFont.systemFont(ofSize: 10)
        detailLabel.textColor = NSColor(calibratedWhite: 0.44, alpha: 1)
        detailLabel.isSelectable = false
        detailLabel.isEditable = false
        detailLabel.isBezeled = false
        detailLabel.isBordered = false
        detailLabel.drawsBackground = false
        detailLabel.lineBreakMode = .byTruncatingTail
        detailLabel.maximumNumberOfLines = 2

        let labels = NSStackView(views: [titleLabel, detailLabel])
        labels.orientation = .vertical
        labels.alignment = .leading
        labels.spacing = 4
        addSubview(labels)
        labels.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            heightAnchor.constraint(equalToConstant: Self.rowHeight),
            labels.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 10),
            labels.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -8),
            labels.centerYAnchor.constraint(equalTo: centerYAnchor)
        ])
        updateContent()
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func updateAppearance() {
        titleLabel.textColor = isDark
            ? NSColor(calibratedWhite: 0.9, alpha: 1)
            : NSColor(calibratedWhite: 0.18, alpha: 1)
        detailLabel.textColor = isDark
            ? NSColor(calibratedWhite: 0.58, alpha: 1)
            : NSColor(calibratedWhite: 0.44, alpha: 1)
    }

    override var intrinsicContentSize: NSSize {
        NSSize(width: NSView.noIntrinsicMetric, height: Self.rowHeight)
    }

    override func updateContent() {
        titleLabel.stringValue = book.title
        detailLabel.stringValue = Self.detailText(for: book)
    }

    private static func detailText(for book: LibraryBook) -> String {
        let author = book.author.isEmpty
            ? L("作者未设置", "Author not set")
            : L("作者：\(book.author)", "By \(book.author)")
        // Jianguoyun books show ZenReader's own percentage after a sync so the
        // Mac and the phone report the same number. The local anchor stays in
        // `progress` and is still used to open the book at the right place.
        let shown = book.source == .jianguoyun ? (book.zenProgress ?? book.progress) : book.progress
        return "\(author)\n\(book.source.title)  ·  \(book.format)  ·  \(progressText(shown))"
    }
}

/// Grid cell of the cover shelf. Each cell reads top to bottom as cover,
/// title with author, then reading progress. Covers are requested only after
/// the cell scrolls into view, so a large library does not extract every
/// cover at once.
final class BookCoverButton: ShelfBookButton {
    private let coverBackground = NSView()
    private let formatBadge = NSView()
    private let formatLabel = NSTextField(labelWithString: "")
    private let coverImageView = NSImageView()
    private let titleLabel: NSTextField
    private let authorLabel: NSTextField
    private let progressLabel: NSTextField
    private var isLoadingCover = false
    private var hasLoadedCover = false

    private static let titleHeight: CGFloat = 30
    private static let authorHeight: CGFloat = 13
    private static let progressHeight: CGFloat = 13
    private static let textSpacing: CGFloat = 5
    private static let coverAspect: CGFloat = 1.5
    private static let badgeHeight: CGFloat = 19
    private static let badgeInset: CGFloat = 8

    override init(book: LibraryBook) {
        titleLabel = NSTextField(wrappingLabelWithString: book.title)
        authorLabel = NSTextField(labelWithString: Self.authorText(for: book))
        progressLabel = NSTextField(labelWithString: Self.progressLine(for: book))
        super.init(book: book)
        layer?.cornerRadius = 8

        coverBackground.wantsLayer = true
        coverBackground.layer?.cornerRadius = 5
        coverBackground.layer?.masksToBounds = true
        addSubview(coverBackground)

        coverImageView.imageScaling = .scaleProportionallyUpOrDown
        coverImageView.imageAlignment = .alignCenter
        coverImageView.wantsLayer = true
        coverImageView.layer?.cornerRadius = 5
        coverImageView.layer?.masksToBounds = true
        coverImageView.layer?.borderWidth = 1
        coverImageView.alphaValue = 1
        addSubview(coverImageView)

        // Every cover carries the same format badge in its bottom-left
        // corner, so plain title cards and real artwork read alike.
        formatBadge.wantsLayer = true
        formatBadge.layer?.cornerRadius = 4
        formatBadge.layer?.backgroundColor = NSColor(calibratedWhite: 0.09, alpha: 0.66).cgColor
        formatLabel.font = NSFont.monospacedSystemFont(ofSize: 11, weight: .semibold)
        formatLabel.textColor = NSColor.white.withAlphaComponent(0.95)
        formatLabel.alignment = .center
        formatLabel.isSelectable = false
        formatLabel.isEditable = false
        formatLabel.isBezeled = false
        formatLabel.isBordered = false
        formatLabel.drawsBackground = false
        formatBadge.addSubview(formatLabel)
        addSubview(formatBadge)

        titleLabel.font = NSFont.systemFont(ofSize: 11.5, weight: .medium)
        titleLabel.alignment = .center
        titleLabel.usesSingleLineMode = false
        titleLabel.lineBreakMode = .byWordWrapping
        titleLabel.maximumNumberOfLines = 2
        titleLabel.cell?.truncatesLastVisibleLine = true
        titleLabel.isSelectable = false
        titleLabel.isEditable = false
        titleLabel.isBezeled = false
        titleLabel.isBordered = false
        titleLabel.drawsBackground = false
        addSubview(titleLabel)

        authorLabel.font = NSFont.systemFont(ofSize: 9.5)
        authorLabel.alignment = .center
        authorLabel.lineBreakMode = .byTruncatingTail
        authorLabel.maximumNumberOfLines = 1
        authorLabel.isSelectable = false
        authorLabel.isEditable = false
        authorLabel.isBezeled = false
        authorLabel.isBordered = false
        authorLabel.drawsBackground = false
        addSubview(authorLabel)

        progressLabel.font = NSFont.systemFont(ofSize: 9.5, weight: .medium)
        progressLabel.alignment = .center
        progressLabel.lineBreakMode = .byTruncatingTail
        progressLabel.maximumNumberOfLines = 1
        progressLabel.isSelectable = false
        progressLabel.isEditable = false
        progressLabel.isBezeled = false
        progressLabel.isBordered = false
        progressLabel.drawsBackground = false
        addSubview(progressLabel)

        updateContent()
        updateAppearance()
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    static func height(forWidth width: CGFloat) -> CGFloat {
        let cover = max(width * coverAspect, 1)
        return cover + textSpacing + titleHeight + 1 + authorHeight + 1 + progressHeight + 4
    }

    override func layout() {
        super.layout()
        // NSButton is flipped, so y grows downward from the top edge.
        let coverHeight = max(bounds.width * Self.coverAspect, 1)
        let coverRect = NSRect(x: 0, y: 0, width: bounds.width, height: coverHeight)
        coverBackground.frame = coverRect
        coverImageView.frame = coverRect
        let badgeWidth = max(ceil(formatLabel.intrinsicContentSize.width) + 12, 26)
        formatBadge.frame = NSRect(
            x: Self.badgeInset,
            y: coverRect.maxY - Self.badgeInset - Self.badgeHeight,
            width: badgeWidth,
            height: Self.badgeHeight
        )
        formatLabel.frame = NSRect(
            x: 6,
            y: (Self.badgeHeight - 14) / 2,
            width: max(badgeWidth - 12, 1),
            height: 14
        )
        let titleY = coverRect.maxY + Self.textSpacing
        titleLabel.frame = NSRect(
            x: 2,
            y: titleY,
            width: max(bounds.width - 4, 1),
            height: Self.titleHeight
        )
        let authorY = titleY + Self.titleHeight + 1
        authorLabel.frame = NSRect(
            x: 2,
            y: authorY,
            width: max(bounds.width - 4, 1),
            height: Self.authorHeight
        )
        progressLabel.frame = NSRect(
            x: 2,
            y: authorY + Self.authorHeight + 1,
            width: max(bounds.width - 4, 1),
            height: Self.progressHeight
        )
    }

    override func updateAppearance() {
        coverBackground.layer?.backgroundColor = (isDark
            ? NSColor(calibratedWhite: 0.22, alpha: 1)
            : NSColor(calibratedWhite: 0.9, alpha: 1)).cgColor
        coverImageView.layer?.borderColor = (isDark
            ? NSColor(calibratedWhite: 0.31, alpha: 1)
            : NSColor(calibratedWhite: 0.83, alpha: 1)).cgColor
        titleLabel.textColor = isDark
            ? NSColor(calibratedWhite: 0.9, alpha: 1)
            : NSColor(calibratedWhite: 0.18, alpha: 1)
        authorLabel.textColor = isDark
            ? NSColor(calibratedWhite: 0.58, alpha: 1)
            : NSColor(calibratedWhite: 0.44, alpha: 1)
        progressLabel.textColor = shownProgress > 0
            ? (isDark
                ? NSColor(calibratedRed: 0.56, green: 0.78, blue: 0.66, alpha: 1)
                : NSColor(calibratedRed: 0.22, green: 0.46, blue: 0.36, alpha: 1))
            : (isDark
                ? NSColor(calibratedWhite: 0.5, alpha: 1)
                : NSColor(calibratedWhite: 0.52, alpha: 1))
    }

    override func updateContent() {
        titleLabel.stringValue = book.title
        authorLabel.stringValue = Self.authorText(for: book)
        progressLabel.stringValue = Self.progressLine(for: book)
        formatLabel.stringValue = book.format.uppercased()
        toolTip = "\(book.title)\n\(Self.authorText(for: book))\n\(book.source.title) · \(book.format) · \(Self.progressLine(for: book))"
        updateAppearance()
    }

    override func update(book newBook: LibraryBook) {
        let needsNewCover = book.title != newBook.title
            || book.path != newBook.path
            || book.format != newBook.format
        super.update(book: newBook)
        if needsNewCover {
            hasLoadedCover = false
            isLoadingCover = false
            coverImageView.image = nil
            loadCoverIfNeeded()
        }
    }

    /// Called by the sidebar once the cell is inside the visible scroll area.
    func loadCoverIfNeeded() {
        guard !hasLoadedCover, !isLoadingCover else { return }
        isLoadingCover = true
        let requestedBook = book
        BookCoverLoader.cover(for: requestedBook) { [weak self] image in
            guard let self, self.book.id == requestedBook.id else { return }
            self.isLoadingCover = false
            self.hasLoadedCover = image != nil
            guard let image else { return }
            self.coverImageView.image = image
            self.coverImageView.alphaValue = 0
            NSAnimationContext.runAnimationGroup { context in
                context.duration = 0.16
                self.coverImageView.animator().alphaValue = 1
            }
        }
    }

    private var shownProgress: Double {
        book.source == .jianguoyun ? (book.zenProgress ?? book.progress) : book.progress
    }

    private static func progressLine(for book: LibraryBook) -> String {
        let shown = book.source == .jianguoyun ? (book.zenProgress ?? book.progress) : book.progress
        let percent = Int((shown * 100).rounded())
        if percent <= 0 {
            return L("未开始", "Not started")
        }
        return L("已读 \(percent)%", "\(percent)% read")
    }
}

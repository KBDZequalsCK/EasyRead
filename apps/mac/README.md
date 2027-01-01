# EasyRead for Mac

A minimal native reading app for macOS, on Apple silicon (M-series) and Intel Macs alike. EasyRead is an independent AppKit reimplementation of a local reading workflow; it does not copy code or assets from the original app.

## Repository

The macOS sources live in the merged [EasyRead](https://github.com/KBDZequalsCK/EasyRead) repository, under `apps/mac/`. They were previously published as the standalone `EasyRead-Mac` repository, which has since been folded in here.

## Requirements

- macOS 12.0 or later, on Apple silicon or Intel.
- Apple silicon: use the `arm64` or universal build to run natively. The plain `x86_64` build also works there through Rosetta 2.
- Building from source needs the Xcode command line tools (Swift 5.8 or later). Nothing else — every book format is decoded inside the app.

```sh
./build.sh                  # ARCH defaults to universal
ARCH=universal ./build.sh   # explicit universal build
```

Application data (shelf, bookmarks, caches, downloaded WebDAV books) lives in `~/Library/Application Support/IntelReader/`. That folder name and the bundle identifier `local.codex.intelreader` are the app's original internal names and are deliberately left alone: renaming them would orphan every existing library, reading position, and preference. They say nothing about which CPUs are supported.

## Features

- Import and manage TXT, Markdown, EPUB, PDF, MOBI, AZW, AZW3, FB2, CBZ, RTF, and DOCX books
- Two peer libraries, one active at a time: the **folder library** and the **WebDAV library**; each has its own full bookshelf
- Both libraries are completely free: the folder library and the WebDAV library, with no license, purchase, account, or activation code
- The folder library reads one folder on this Mac or in iCloud Drive. The old separate iCloud and local shelves are merged into it automatically, and the chooser remembers the last folder
- Switch libraries from the bar above the book list; switching never mixes the two shelves
- **清理书架** next to the EasyRead title clears only the active library's shelf records; book files and cloud snapshots stay untouched
- Store the bookshelf at `~/Library/Application Support/IntelReader/library.json`
- Automatically discover and scan the `极简阅读` folder in iCloud Drive as the default folder library
- WebDAV is a full cloud library that works with Jianguoyun, Nextcloud, InfiniCLOUD, Synology, and any custom WebDAV server. **上传** pushes Mac books and this Mac's reading positions; **下载** pulls cloud books and their positions. Each action writes one new snapshot and never overwrites older ones
- The WebDAV settings window offers a provider picker, the account-root server address, account, password, a cloud-folder choice (**EasyRead (Default)** or **ZenReader (Compatible)**), auto-sync, and last-sync status. EasyRead creates its own `EasyRead` folder automatically; choosing ZenReader/v1 is only for sharing data with the iPhone app
- Switching the cloud folder affects later syncs only: it never moves or deletes files in the other folder
- Right-click a WebDAV book and choose **Delete from WebDAV & Remove** to write a deletion snapshot (`isRemove` plus a file tombstone) and remove this Mac's shelf record and cache copy, while older snapshots stay intact
- Since 0.4.9 the Jianguoyun app password is read silently: launch, status checks, and automatic sync never show the macOS keychain authorization dialog. The password is still stored only in the login keychain, but its ACL is written like Keychain Access' “Allow all applications to access this item”, so ad-hoc rebuilt versions can keep reading it. After upgrading, enter the app password once in settings; the old 0.4.8 keychain item is neither read nor deleted
- Since 0.4.10 the Jianguoyun shelf shows ZenReader's own percentage from the latest snapshot, so it matches the phone (for example 16.93% becomes 16% on the shelf); the local character/page anchor used to open the book is still converted separately. PDFs now use the phone's `(page + 1) / pageCount` formula instead of losing one page
- Since 0.4.10 the keychain item is `EasyRead.ZenReaderWebDAV.v3`, created through the legacy Keychain API because macOS 13 ignored the access object passed to `SecItemAdd` in 0.4.9. Saving now verifies the stored ACL immediately; a reachable 0.4.9 item is migrated, otherwise re-enter the app password once. Reads stay silent and never show a dialog
- Since 0.4.11 the rendered page of every opened book is cached under `~/Library/Application Support/IntelReader/BookCache`. EPUBs are unzipped and MOBI/AZW/AZW3 files are decoded only on the first open; later opens reuse the cache and start in about a second. The cache key covers the source path, size, and modification date, so replaced books are rebuilt automatically, and old entries are pruned
- Since 0.4.13 the **actual reading position** matches the phone, not just the shelf percentage. Each book stores two separate metrics: `progress` (how far the WebView has scrolled) and `textProgress` (character fraction of the extracted book text, the metric ZenReader converts to and from the phone's chapter-weighted percent). Opening a book seeks by the phone's sentence anchor when one is synced, then by `textProgress`; scrolling reports both values. The text model no longer counts `<head>` text, removing a ~1% offset in EPUBs, and PDF pages use rounded `(page + 1) / pageCount`
- Since 0.4.14 Markdown files (`.md` / `.markdown`) open as formatted pages through `MarkdownRenderer.swift`: headings, nested lists, task lists, quotes, code blocks, tables, links, strikethrough, and images relative to the file (embedded as data URLs up to 10 MB each). Raw HTML is shown as text, and rendered pages reuse the same BookCache, font-size, and light/dark controls. The same Finder open arriving twice is now de-duplicated, so a book opened from Finder stays open instead of being closed by the first shelf refresh
- Since 0.4.15 (historical; superseded by ad-hoc local builds and optional Developer ID signing — see **Build**) EasyRead was built unsigned. macOS gives every ad-hoc-signed build a new `cdhash:<hash>` keychain partition, so the saved password became unreadable after each rebuild and had to be typed again. Unsigned code gets the stable `unsigned:` partition instead. The password now lives in a new `EasyRead.ZenReaderWebDAV.v4` item created by the unsigned build; enter it one last time after upgrading, and later rebuilds read it silently without a dialog
- Since 0.4.16 Jianguoyun transfers are faster: up to three books upload/download in parallel, book files stream between disk and network with `uploadTask`/`downloadTask` instead of being held whole in memory, and each sync lists `objects/books` once instead of probing every object. Extracted chapter models are cached on disk in `~/Library/Application Support/IntelReader/TextModelCache` (keyed by path, size, and modification date, up to 24 books), so launches and syncs no longer re-parse every TXT/EPUB or re-decode MOBI books. A silently dropped keep-alive connection is retried once. On a localhost mock (0.2 s latency, nine ~630 KB books) the first download took 3.1 s instead of the serial 8.2 s, and a warm-cache launch took 0.1 s instead of 3.1 s. The real-network floor is still Jianguoyun's own per-account throughput and latency
- Since 0.4.17 the Jianguoyun library bar and sync settings show the live sync state instead of a generic “syncing” label: an animated spinner plus phase text such as “Downloading 2/5…”, “Preparing reading positions…”, and “Writing cloud snapshot…”. Upload/download buttons are disabled while a sync runs, a finished sync stays visible as “Sync complete · …”, and an idle but previously synced library shows “Last sync 14:32” rather than only “Ready”. Both the light and dark themes use the same status row
- Since 0.4.18 snapshots uploaded by the Mac are accepted by ZenReader again. ZenReader validates a snapshot's `dataSize`/`dataSha256` over a canonical payload, not the raw `readerzen.json` bytes: the object with its top-level `createdAt` removed, re-serialized compact with sorted keys and Foundation's default escaping. Earlier builds hashed the file they uploaded, which made every Mac snapshot fail the phone's check with “WebDAV数据校验失败”. The publisher now writes the canonical digest; the scheme was verified by recomputing size and SHA-256 for five existing phone-created snapshots with exact matches. The post-upload echo also no longer pretends the push came from the cloud (it used to overwrite `textProgress` with the scroll fraction and clear sentence anchors), and a book with no real local position can no longer overwrite a real position from the phone. Older Mac snapshots keep their raw-byte manifests and stay rejected; one new upload from 0.4.18 repairs the root manifest
- Since 0.5.0 MOBI, AZW, and AZW3 books open without Calibre. `MOBIParser.swift` reads the Palm database, PalmDOC and HUFF/CDIC compression, KF8 skeleton/fragment tables, FDST flows, and resource images directly, so a fresh Mac with nothing but EasyRead installed can read every supported format. On the four real test books the extracted text matches Calibre's EPUB output character for character, and parsing takes 0.15–0.95 s instead of minutes. DRM-protected Kindle books are still refused with a clear message. The rendered-page and chapter-model cache versions were bumped so old Calibre-based caches are not reused
- Since 0.5.1 EPUB books are fully in-process as well. `ZipArchive.swift` reads the ZIP central directory and inflates entries with the system zlib that ships with macOS, replacing the `/usr/bin/unzip` subprocess. Chapters are parsed straight from memory and only images/fonts are written to the reader folder. Merged chapters now rewrite relative resource URLs (`../images/…`) so EPUB illustrations actually display; tested on a real 77-entry EPUB with all image references resolving. Reading progress is coalesced into at most one `library.json` write per 0.8 s (flushed on quit), and the Jianguoyun shelf percentage is recomputed only after scrolling settles instead of on every percent change
- Since 0.6.0 the reader has a real table of contents and in-book search. The contents button builds chapters from the same cached model that sync uses (TXT/EPUB/MOBI/AZW), Markdown heading anchors, PDF outlines, FB2 section titles, or CBZ page names; selecting a row jumps to that position. The search button (or ⌘F) shows a find bar that uses `WKWebView.find` for web books and `PDFDocument.findString` with highlighted selections for PDFs. The last opened book is restored on launch, FB2 and CBZ are now built-in formats, sync caches SHA-256 digests by path/size/modification date, MOBI parts are kept in memory between the first open and the first sync, and progress is also flushed when the app loses focus
- Since 0.7.0 RTF and DOCX are built in. `RTFRenderer.swift` parses groups, control words, Chinese code pages and basic emphasis; `DOCXRenderer.swift` reads WordprocessingML, heading styles, relationships and `word/media` images. Both feed the same table of contents and reader wrapper. EPUB also has an optional publisher-layout switch (View → 使用出版方排版), which inlines the book's CSS with rewritten `url(...)` paths and keeps a separate cache entry; it can be turned off again if a publisher's CSS fights the paged reader
- Since 0.8.0 reading annotations and large-book performance: bookmarks and notes share one `bookmarks.json` store (`⌘D` adds a bookmark, `⌘⇧N` adds a note with optional selected text, `⌘⇧B` opens the bookmarks/notes panel with open/delete). Images in every web format now use `loading="lazy" decoding="async"`. CBZ pages are no longer inflated to disk: `ComicPageSchemeHandler` serves each page from the ZIP on demand through a custom `easyread-comic://` scheme with a small LRU cache, so opening a multi-hundred-MB comic only reads the central directory and the pages near the viewport
- Since 0.9.0 comics have a native two-page spread mode. `ComicReaderView` loads pages directly from the CBZ, pairs portrait pages side by side, shows landscape pages alone, and supports arrow keys, PageUp/PageDown, space, mouse wheel, and click zones (left half = previous, right half = next). The page indicator shows ranges such as `1–2 / 5` or `3 / 5`, bookmarks store the exact page, and the table of contents jumps to `cbz-page-*` anchors. Spread is the default comic mode; the mode menu also offers continuous scroll and native single-page modes. Comics no longer use WKWebView in paged modes, so pairing and paging are not affected by CSS measurement
- Since 0.9.1 saved notes can be edited. Select a note in the bookmarks panel and press Edit: the editor opens with the existing text, saving updates the same record in `bookmarks.json`, and the list refreshes in place. The same button also turns a plain bookmark into a note
- Since 0.9.2 TXT books are split into ordinary paragraphs instead of one giant text node, which cuts WebKit's multi-column layout for a 1 MB novel from about 11.8 s to about 0.75 s. TXT hands the current page directly to the new paged layout, so the first painted frame is already that page. Other formats restore the sentence at the top of the old page instead, because their vertical and horizontal paginations can differ; the reading position is kept even when the page number moves by one (for example an EPUB cover). The paged wrapper is reused when entering vertical mode, avoiding a ~650 ms DOM move
- Since 0.9.3 text-book tables of contents normalize CR/CRLF line endings before taking the chapter title, so Windows-style TXT files no longer show a whole preview as the title. Chapter jumps use the same native find as search with the first line as locator, and the page indicator refreshes immediately after the jump
- Since 0.9.4 paged PDFs save the page the reader is actually looking at: progress reporting is throttled by page instead of one percent, so a 265-page document no longer keeps an old `currentProgress` under one percent per page. Bookmarks read `PDFView.currentPage` directly, and TOC/bookmark jumps refresh the page indicator immediately instead of being suppressed by the restore guard. Toggling “use publisher layout” on an EPUB now captures the live pager position first, so a 612-page book stays at the same passage instead of returning to page 1; TOC anchor jumps also report their new position right away. Verified with a 265-page PDF (TOC jump to `24 / 265`, bookmark `pageIndex 23`, restart restores `24 / 265`) and a 612-page EPUB (`5 / 486 → 6 / 612` across the layout switch). The same release removes the pause when showing or hiding the bookshelf: the frozen column grid and page count stay unchanged while only the visible frame moves, so the transition no longer reflows the book or leaks half of the previous page
- Since 0.9.5 the iCloud shelf and the local-folder shelf are one **folder library**: one chosen folder, one shelf, with the old records migrated automatically. WebDAV settings no longer assume a `ZenReader/v1` directory: **EasyRead (Default)** is used for new setups, the folder is created on the first sync, and **ZenReader (Compatible)** remains available for phone interoperability. The server field now takes only the account root, and the provider picker covers Jianguoyun, Nextcloud, InfiniCLOUD, Synology, and custom WebDAV servers. Switching the cloud folder affects later syncs only; the other folder is left untouched
- Since 0.9.6 every feature is free. The WebDAV library no longer needs a Pro license or purchase: the license checks, activation window, and purchase entry were removed, and the WebDAV shelf, sync settings, upload/download, and automatic sync are available to everyone
- Remember the folder library location and reopen the chooser there
- Copy books imported from Finder into the folder library when it lives in iCloud Drive; a plain Mac folder is referenced in place
- TXT reading with font-size controls, dark mode, and long-text scrolling
- Markdown (`.md` / `.markdown`) reading with rendered headings, lists, task lists, quotes, code blocks, tables, links, and local images
- Continuous PDF reading with automatic zoom
- EPUB rendering through WebKit after merging the spine chapters
- MOBI, AZW, and AZW3 support through the shared `packages/core` MOBI parser (running in JavaScriptCore), with no external tools
- FB2 support through core `renderFB2` (sections, titles, poems, quotes, tables, and embedded images)
- CBZ comic support through `ComicRenderer.swift` (natural page order, page list in the contents popover)
- RTF support through core `renderRTF`
- DOCX support through core `renderDOCX`
- Optional EPUB publisher layout from the View menu; book CSS is inlined and resource URLs are rewritten
- Bookmarks and notes per book (`⌘D`, `⌘⇧N`, `⌘⇧B`), stored in `~/Library/Application Support/IntelReader/bookmarks.json`
- Lazy image loading for EPUB, MOBI, FB2, DOCX, and CBZ
- Large CBZ pages are decompressed on demand from the archive instead of being pre-extracted
- Native two-page comic spread: portrait pages paired, landscape pages shown alone, page ranges in the indicator, click zones/keys/wheel navigation
- Table of contents for TXT, Markdown, EPUB, MOBI/AZW/AZW3, PDF, FB2, CBZ, RTF, and DOCX
- In-book search with ⌘F: WebKit find for HTML books, PDFKit highlighted matches for PDFs
- Immersive reading mode with a bookshelf visibility toggle and the `⌘⇧S` shortcut
- Open books by dragging them onto the app icon or choosing EasyRead from Finder's Open With menu
- Switch the interface between Chinese and English from the app menu or the sidebar footer; the choice is remembered
- Remove stale iCloud bookshelf records without deleting local-file records when iCloud is temporarily unavailable

## Project Layout

`build.sh` compiles every `Sources/EasyRead/*.swift` file automatically (sorted glob), so new files never need manual list edits.

- `Sources/EasyRead/main.swift`: application bootstrap, `MainViewController`, and `AppDelegate`
- `Sources/EasyRead/LibraryModels.swift`: localization helper, `BookSource`, `LibraryShelf`, `LibraryBook` (with persisted `zenObjectID`), `ReaderChapter`, `ZenBookCache` and orphan-cache cleanup
- `Sources/EasyRead/LibraryFileStore.swift`: Foundation-only `LibraryFileStore` (atomic writes, `.bak` rotation, `.corrupt-<timestamp>` preservation, recovery and auto-save suppression) plus `LibraryStore`
- `Sources/EasyRead/ZenReaderSync.swift`: production sync facade over `SharedCoreSyncBridge` (keychain read, parameter/result mapping, main-thread `LibraryStore` application) plus `ZenSyncMode`, the UI/shell direction enum mapped to core `sync`/`upload`/`download`
- `tests/support/` (test-only Swift rule references, **not** compiled into the app by `build.sh`): `DeletionRule.swift` (`DeletionRule` and `TombstoneRule`), `CanonicalJSON.swift`, `ZenSnapshotRules.swift`, `ZenSyncPolicy.swift`, `WebDavPathRule.swift`, `ZenPositionRules.swift`, and the legacy `ZenTextModelStore.swift` cache test fixture. Production sync, deletion/tombstone, canonical JSON and WebDAV path rules all execute in `packages/core` inside JavaScriptCore.
- `Sources/EasyRead/SharedCoreRuntime.swift` / `SharedCoreSyncBridge.swift` / `SharedCoreParserBridge.swift`: JavaScriptCore runtime and bridges executing the shared `packages/core` (sync engine, WebDAV client, non-PDF parsers, reader pager script, chapters and covers); PDF uses native PDFKit and CBZ uses the native comic reader
- `Sources/EasyRead/ReaderCoreBridge.swift`: `CorePositionBridge` (position conversions via core `SyncRules`/`ZenTextLocator` with JS-side bounded text-model cache) and `ReaderDocumentBuilder` (core `HtmlSanitizer.sanitizeBody` + `wrapReaderHtml` with the macOS nonce CSP template)
- `Sources/EasyRead/SharedCorePathPolicy.swift`: the gate that limits the native operations of the shared kernel to the app's own directories, the paths a call declares and the hosts the account names
- `Sources/EasyRead/WebDAVClient.swift`: `ZenReaderWebDAVClient` (account settings check), server/layout/provider settings and `ZenReaderSyncError`; the WebDAV traffic itself runs through the shared kernel
- `Sources/EasyRead/KeychainStore.swift`: silent Keychain read/write; restricted self-only ACL on Developer ID / non-ad-hoc builds, open ACL only on ad-hoc/unsigned dev builds
- `Sources/EasyRead/BookImporter.swift`: book import and HTML document builders delegating non-PDF formats to `SharedCoreParserBridge` and wrapping them in the core-sanitized nonce-CSP document (persisted under `BookCache` with `contentCacheVersion` = `"9"`, plus `chapters.json`)
- `Sources/EasyRead/FolderLibrary.swift`: `CloudFolderSync`, `FolderBookScanner`, `FolderLibraryStore`
- `Sources/EasyRead/ReaderViewController.swift`, `SidebarViewController.swift`, `ZenSyncSettingsWindowController.swift`, `ShelfButtons.swift`: AppKit reader, sidebar, sync settings window and shelf controls
- `Sources/EasyRead/ZipArchive.swift`: in-process ZIP reader used by native CBZ/comic flows and metadata lookup, using the macOS system zlib
- `Sources/EasyRead/ComicRenderer.swift`: CBZ page-image comic renderer
- `Sources/EasyRead/ComicReaderView.swift`: native single/two-page comic reader with on-demand page loading
- `Sources/EasyRead/BookmarkStore.swift`: bookmark/note persistence (`bookmarks.json`)
- `Info.plist`: app metadata, all 12 supported filename extensions and matching UTIs (`CFBundleDocumentTypes` plus `UTImportedTypeDeclarations`)
- `build.sh`: builds `universal` (default), `arm64`, or `x86_64`; local builds ad-hoc sign the whole bundle for all architectures, `CODESIGN_IDENTITY` enables Developer ID + hardened runtime
- `package-dmg.sh`: creates a distributable DMG named for the app architecture, with optional version suffix, Developer ID DMG signing and optional `notarytool` notarization + stapling
- `DMG_README.txt`: bilingual guide included in the DMG
- `outputs/EasyRead.app`: latest built app bundle
- `NEXT_CHAT_PROMPT.md`: context for continuing development in a new conversation
- `work/`: optional debugging and acceptance artifacts; not required at runtime

## Build

Requires macOS 12 or later and the Xcode command line tools (`swiftc`, `lipo`, `codesign`). No other software is required: MOBI/AZW reading is built in.

```sh
./build.sh                  # defaults to ARCH=universal, ad-hoc signed
open "outputs/EasyRead.app"
```

`ARCH` accepts `universal` (default), `arm64`, or `x86_64`:

```sh
ARCH=arm64 ./build.sh
ARCH=x86_64 ./build.sh
```

Local development builds ad-hoc sign the whole bundle (`codesign --force --sign - --timestamp=none`) for every architecture, including `x86_64` so Intel slices run under Rosetta 2 on Apple Silicon (an unsigned `x86_64` executable is not produced anymore). Because ad-hoc cdhash changes on each rebuild, local dev builds use the open Keychain ACL for the saved WebDAV password and a rebuild can prompt once if the Keychain partition changed. Local dev builds are not signed by an Apple Developer ID certificate: on first launch use Finder's right-click **Open** or System Settings → Privacy & Security → Open Anyway.

For formal signing with a **Developer ID Application** identity (hardened runtime + secure timestamp, verified with `codesign --verify --strict`):

```sh
CODESIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" ./build.sh
codesign --verify --strict --verbose=2 outputs/EasyRead.app
```

Keychain ACLs follow signature stability (`KeychainStore` checks `SecCodeCopySelf` + `SecCodeCopySigningInformation` for `kSecCodeSignatureAdhoc` / missing CodeDirectory flags): non-ad-hoc (Developer ID) builds write a **restricted self-only ACL** (other apps need user authorization, never "any app can read") with `requirePassphase` cleared so reads stay silent; ad-hoc/unsigned local dev builds use the open ACL so cdhash partition changes don't lock users out. Both modes verify the stored ACL and read the value back after saving.

To create the distributable DMG (after building the app):

```sh
./package-dmg.sh                  # outputs/EasyRead-Mac-Universal.dmg for universal build
./package-dmg.sh 0.9.6            # optional version: EasyRead-Mac-0.9.6-Universal.dmg
```

The DMG contains the app, an Applications shortcut, and a bilingual installation guide. Set `CODESIGN_IDENTITY` when running `package-dmg.sh` to sign both the app (if not already signed) and the DMG with that identity. Notarization runs automatically when `CODESIGN_IDENTITY` is set and either `NOTARYTOOL_KEYCHAIN_PROFILE` or all three of `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_SPECIFIC_PASSWORD` are set: it runs `xcrun notarytool submit --wait` and `xcrun stapler staple` on the DMG. Without those credentials it skips notarization and still produces the DMG without failing. Ordinary users should download signed releases from the repository's [Releases](https://github.com/KBDZequalsCK/EasyRead/releases/tag/macos-v0.9.6) page.

MOBI, AZW, and AZW3 books are decoded by the built-in parser in a background thread; images are written only to a temporary directory. No external converter is launched. DRM-protected Kindle books cannot be decoded and show an explicit message instead.

## Free for Everyone

All features are free, including the WebDAV library. There is no Pro license, purchase, activation code, or account. The WebDAV shelf, sync settings, upload/download, and automatic sync work without any unlock.

## iCloud

This version uses the iCloud directories already mounted by macOS and does not use a third-party server. The default path for the iPhone app's library is:

```text
~/Library/Mobile Documents/iCloud~com~photon~reader/Documents
```

The standard iCloud Drive folder is also supported:

```text
~/Library/Mobile Documents/com~apple~CloudDocs/极简阅读
```

On first launch, EasyRead checks both paths. You can also choose a location from the library bar; the chooser reopens at the folder you used last time. Book metadata edits only affect the Mac bookshelf; removing a book from the bookshelf does not delete the original, while the explicit “Delete from iCloud” or “Delete from Library Folder” action does after confirmation.

The library bar above the book list switches between two shelves: **书库** (the folder library) and **WebDAV 书库**. The folder library is one chosen folder; it replaces the old separate iCloud and local libraries, and existing records from either are migrated on first launch. Each shelf keeps its own records, and switching never mixes the lists. **清理书架** next to the EasyRead title removes only the active shelf's records, and is handy when changing folders; book files and WebDAV snapshots are left untouched. The folder button at the right of the bar opens the chooser at the folder you used last time.

## WebDAV Library

WebDAV is a full peer library, not just a progress channel. It works with **Jianguoyun**, **Nextcloud**, **InfiniCLOUD**, **Synology**, and any standards-compliant **custom WebDAV** server. The server field takes the account root only; EasyRead appends the selected cloud folder itself.

The WebDAV library is available at no cost. Choose **WebDAV 书库** from the library bar or **Library → WebDAV Sync Settings…**; no license code, purchase, or account is involved.

Choose where the data lives:

- **EasyRead (Default)** stores everything under `EasyRead/`. It is used for new setups and is created automatically on the first sync, so no phone or existing ZenReader installation is required.
- **ZenReader (Compatible)** stores everything under `ZenReader/v1/`, the folder used by 极简阅读 on the iPhone/iPad. Choose it only when you want both apps to share one library. The first sync also creates it if it is missing.

The choice is remembered and applies to later syncs only. EasyRead never moves or deletes the other folder, so switching back and forth cannot lose data.

EasyRead reads the newest `readerzen.json` snapshot and stores books downloaded from the cloud in `~/Library/Application Support/IntelReader/ZenReaderBooks`; the downloaded cache is separate from the folder library. Book files live under `objects/books/` with the SHA-256 of the content as the file name (plus extension); each snapshot entry points to its object through `extraJSON.webdav.path`, and `fileSize` is stored as a raw byte count. Every new snapshot gets a `manifest.json` (books index, canonical payload `dataSha256`/`dataSize` per PROTOCOL.md §3, snapshot history capped at 20), and root `manifest.json` is committed with conditional WebDAV `PUT` (`If-Match` on ETag, `If-None-Match: *` when root manifest is 404). On HTTP 412 conflict the client re-reads root manifest, 3-way rebases `files` with `rebaseFiles` and merges `tombstones` with `mergeTombstones`, writes a fresh snapshot directory, and retries up to 4 times (backoff 0.3/0.8/1.5 s). Servers that omit ETag on GET fall back to merge-then-immediate PUT. New snapshot folders are named in UTC `yyyyMMdd-HHmmss-SSS-<6 lowercase hex>`, and `latestSnapshotIfExists` prefers root `manifest.json` `dataPath`, verifying `dataSha256`/`dataSize` when present (a mismatch aborts sync rather than treating it as empty), falling back to `createdAt`-newest snapshot body when root `dataPath` is absent. After root `manifest.json` commits, snapshot folders not protected by history and older than 7 days are pruned best-effort.

Setup:

1. In EasyRead, switch the library bar to **WebDAV 书库** and click the gear, or choose **Library → WebDAV Sync Settings…**.
2. Pick the provider. Jianguoyun, Nextcloud, InfiniCLOUD, and Synology fill in provider-specific hints; use **Custom WebDAV** for any other server.
3. Enter the account-root server address, account, and password. Jianguoyun, Nextcloud, and some other providers require a generated **app password**, not the website login password. Use **Test Connection** before saving.
4. Leave the cloud folder on **EasyRead (Default)**, or choose **ZenReader (Compatible)** to share with the phone app. Click **Save Settings**, then use **上传到云端 / 从云端下载** in the settings window or **上传 / 下载** in the library bar. Close the window with the upper-right X or Esc.

What the two direction actions do:

- **上传 (Upload)** pushes Mac books missing from the cloud and this Mac's real reading positions to the selected WebDAV folder. A confirmation lists the books, total size, and how many matched books will receive positions.
- **下载 (Download)** reads the newest snapshot, downloads missing cloud books, and restores their reading positions in the same pass. It is additive and asks for no confirmation.
- Both actions write a **new** UTC + random-suffix snapshot folder and never overwrite another device's snapshot directory. After the root manifest is committed the snapshot GC removes every other snapshot folder, so the cloud keeps **one** snapshot collection (folders younger than two minutes are left alone so a concurrent publish is not interrupted).
- Automatic sync (enabled in settings) downloads new cloud books, uploads local books missing from the server, and exchanges reading positions, at most every five minutes; the two buttons below provide an immediate manual sync.

Deleting a book:

- Right-click a WebDAV shelf book and choose **Delete from WebDAV & Remove**. EasyRead writes a new snapshot with `isRemove = 1`, `deleteDate`, and a matching `file` tombstone, then removes this Mac's shelf record and downloaded cache copy.
- When a book is deleted on the phone or another device, the next sync on this Mac removes its WebDAV shelf record and downloaded cache copy via `isRemove` or top-level `tombstones`. Unexplained "vanished" cleanup only removes `ZenBookCache` mirror files and only when the non-empty snapshot still anchors at least one local cloud book; foreign/empty snapshots never wipe the shelf. Folder-imported books (`.local` / `.iCloud`) are never removed by cloud tombstones.
- Cloud deletion follows PROTOCOL.md §4.4: first write a tombstone snapshot and commit root `manifest.json` (`If-Match`/`If-None-Match`), then `DELETE` only `objects/` paths that no other live entry in the committed snapshot references (core `DeletionRule.resolveDeletions`). Old snapshot folders are not edited, but a deleted `objects/` blob can no longer be fetched from them.

Limits:

- An empty EasyRead folder is initialized on the first sync. With the ZenReader compatibility folder, the phone's existing data is read if present; the first Mac sync creates an empty compatible snapshot when no snapshot exists yet.
- Books are matched by `objectID` (`zenObjectID` persisted on `LibraryBook`, learned from matched entries or after upload) or by format, title/author, and file size. Books with an `objectID` hit by top-level `tombstones` are never re-uploaded or re-downloaded. Progress conflicts: explicit upload pushes local progress (including 0% when a local progress timestamp exists); bidirectional mode compares timestamps with a ±1 s tolerance window (newer local pushes even a rewind to 0%; within ±1 s numeric comparison decides); untimestamped local records stay monotonic.
- Another device must run its own sync to pick up a snapshot created on this Mac.
- The WebDAV password is stored only in the macOS Keychain; HTTPS is required except for localhost testing. All reads are silent (`SecKeychainSetUserInteractionAllowed(false)`). On Developer ID / non-ad-hoc signed builds the keychain item has a restricted ACL trusting this app only; on ad-hoc/unsigned local dev builds it has an open ACL so rebuilds with changing cdhashes can still read it silently.
- PDF positions are synced by page. TXT and EPUB positions are synced by chapter plus character offset. MOBI/AZW/AZW3 positions are approximate because the built-in parser may split chapters differently from the phone app.
- The cross-client WebDAV format whitelist follows `packages/spec/fixtures/sync-formats.json` (all 12 extensions, including Markdown, FB2, CBZ, RTF, and DOCX); the upload filter runs in the sync kernel via core `BookFormats.isPhoneSyncable`.

## Reader Security, Storage and Performance Safety

- **HTML whitelist + CSP**: body fragments are sanitized inside JavaScriptCore by core `HtmlSanitizer.sanitizeBody` (linear-time tokenizer, single-pass entity decoding for attribute checks), then assembled into a full document by core `wrapReaderHtml` with the macOS CSP template (`ReaderDocumentBuilder`). `script`, `iframe`, `object`, `embed`, `form`, `link`, `meta`, `base`, `style`, `svg`, `math`, `template`, `noscript`, `input` and related elements are removed; unknown tags are unwrapped keeping text. All `on*` and `srcdoc` attributes are stripped; `href` allows relative/`#`/`http`/`https`/`mailto`/`tel`; `img src` allows relative workspace paths, safe raster base64 `data:image/...`, `https:` URLs and loopback-only `http:` URLs (and `easyread-comic:` only for the native CBZ wrapper's trusted page tags); inline `style` rejects `expression(`, `javascript:`, `@import` and remote `url(...)`. The document loads with `default-src 'none'`, nonce-only `script-src`, locked-down `connect-src`/`object-src`/`frame-src`/`base-uri`/`form-action`, `img-src 'self' file: data: blob: easyread-comic: https:` and local `font-src 'self' file: data:`. Render cache version `contentCacheVersion` is `"9"` so older cached markup is never reused. `WKWebView` uses public `underPageBackgroundColor`, disables automatic `javaScriptCanOpenWindowsAutomatically`, blocks subframe/remote navigation in the reader and opens clicked external links in `NSWorkspace`.
- **ZIP decompression budgets**: `ZipArchive` enforces a 256 MB single-entry uncompressed limit (before allocation), a 1.5 GB cumulative session budget (`maxEntrySize`/`maxSessionSize` configurable, `resetSessionBudget()`), a 200x compression-ratio guard above 32 MB, and strict `produced == expectedSize` verification.
- **Shelf file safety**: `library.json` remains a top-level array. Saves rotate existing non-empty main file to `library.json.bak` before atomic replacement. If main decoding fails, original bytes are preserved as `library.json.corrupt-<timestamp>` and the library recovers from `.bak`; if backup also fails the shelf stays empty, shows a startup alert with `loadErrorMessage`, and suppresses background overwrites until a real user change. `ZenBookCache` removes only orphan files not referenced by any `books` path, leaving referenced mirror files for offline reading.
- **Reader performance**: core `buildMacPagerScript`'s `anchorRect` locates needles through the shared text index (`indexOf` on cached strings plus `O(log N)` binary search on text nodes) with no `innerText` layout scans; shelf `zenProgress` conversions run on a background serial queue through `CorePositionBridge` (core `TextModel` cached in JS, bounded LRU) with a 256-entry Swift result cache, applied only if the book is still open and its anchor has not moved.

## Hardening of the shared-kernel bridge

- **Native operations are gated**: the shared kernel reaches the file system through the native operations of `SharedCoreRuntime`. `SharedCorePathPolicy` decides what a call may touch: writes, directory creation and deletes are limited to `~/Library/Application Support/IntelReader` and the temporary directory; reads are limited to the same two roots plus the book paths the caller declared for that call; HTTP is limited to `http`/`https` and to the hosts the WebDAV account names. A refused operation answers with a structured error and never crashes the app. The parser bridge declares the book it opens and its workspace, the sync bridge declares the shelf, the cloud book directory and the server host.
- **Every pass ends with empty caches**: the kernel's text model holds a whole book. The JavaScript side clears the per-pass caches on success *and* on failure, and the Swift side clears them again when the call returns, so a pass that timed out cannot leave a book in the JavaScriptCore heap.
- **A cancel belongs to its pass**: every kernel call runs in its own round with its own token, and the kernel reports the token back when it asks whether the pass was cancelled. A cancel therefore only ever reaches the pass it was issued for; the plan, the cleanup and the connection test keep working after a sync was cancelled. The WebDAV sync window has a "Cancel Sync" button that calls `ZenReaderSync.cancelSync()`.
- **The build cannot ship a stale kernel**: `manifest.json` records `coreSourceSha256`, the fingerprint of the whole `packages/core` source tree (sorted relative paths plus the SHA-256 of every file). `tools/build-core-bundle.mjs --check` compares it with the current tree and also reports files in the committed bundle that a fresh build does not know about. When `build.sh` has to fall back to the committed bundle because esbuild is missing, it verifies the fingerprint first and stops the build when the bundle is older than the kernel.
- **A sync writes the shelf once**: applying a sync result used to rewrite `library.json` once per book, each time encoding every record and rotating the backup, on the main thread. The whole pass is now one batch and the file is written once, with the same bytes. The sidebar reuses the buttons of the books that stay on the shelf instead of rebuilding the whole table, and the on-disk text model cache is bounded by a total number of bytes as well as by the number of entries.
- **Base64 without a scan per character**: the polyfill decodes with a lookup table and builds strings in chunks of 0x2000 characters, and the uploads stream from disk instead of reading the whole book into memory.

### Checking a reader page

`tools/reader-snapshot/main.swift` renders an HTML document in a `WKWebView` and writes a PNG of what WebKit really drew (`WKWebView.takeSnapshot`, not `cacheDisplay`, which cannot see the remote rendering layer):

```sh
swiftc -O -framework WebKit -framework AppKit \
  apps/mac/tools/reader-snapshot/main.swift -o /tmp/reader-snapshot
/tmp/reader-snapshot page.html /tmp/page.png --width 900 --height 1200
```

It reads the file it is given and writes the PNG it is asked for; it touches neither the user's library nor the network.

## Scope of the reader script

The macOS reader script lives in `packages/core/src/main/ets/reader/MacPagerScript.ts` (`buildMacPagerScript(options)`), separate from the phone windowed reader script `ReaderScriptBundle.ts`: the Mac paginates a continuous scroll over the full document, while phones use a window of the document. Swift calls it through `SharedCoreParserBridge.macPagerScript` (JSC `bridge.js` `__macBuildPagerScript`), and `ReaderPagerScript.swift` has been deleted. Non-PDF/CBZ parsers, chapter tables, text models, MOBI/FB2 covers, position conversions (`SyncRules`/`ZenTextLocator`), HTML body sanitization (`HtmlSanitizer`) and document shell assembly (`wrapReaderHtml`) are also single-sourced in core. What stays native on macOS is PDFKit (PDF), the comic view and page streaming (CBZ), EPUB author metadata/cover XML lookups, and AppKit/WebKit UI.

## Tests and CI

`./tests/run-protocol-vectors.sh` compiles and runs the shared spec vectors plus standalone suites for canonical serialization/verification (`canonical-payload*.json`), deletion/tombstones, WebDAV relative paths, sync policy/anchor guard/rebase/UTC snapshot naming/GC/manifest fixture shape, and position vectors (position vectors run against both the test-only reference in `tests/support/ZenPositionRules.swift` and production `CorePositionBridge` in JSC; the other pure-rule suites compile the test-only Swift reference copies under `tests/support/` listed above). Production sync and position execution themselves run in core via JSC, covered end-to-end by the JSC bridge suites below. The script also covers `LibraryFileStore` backup/corruption recovery & cache orphans, ZIP bomb limits, bridge + core HTML sanitizer + CSP (`tests/reader-security-test.swift`), and a Node (`node:vm`) test of core `buildMacPagerScript` output (`tests/reader-script-test.mjs`) asserting zero `innerText` reads and O(log N) anchor lookup. It also runs the suites for the native-operation path gate (`tests/run-native-path-policy-test.sh`), the base64 polyfill (`tests/run-base64-test.sh`), the legacy text-model cache pruning helper kept under `tests/support/` (`tests/run-text-model-cache-test.sh`), the position bridge cross-check (`tests/run-position-rules-cross-test.sh`) and the fingerprint of the kernel (`tests/core-source-hash-test.sh`).

GitHub Actions `macos.yml` has top-level `contents: read` permissions, runs the full vector script on `macos-latest`, builds `ARCH=universal` and packages a DMG uploaded as a 30-day build artifact, and on `macos-v*` tags runs a `release` job (`contents: write`) that uploads the DMG with `gh release`.

---

# EasyRead Mac 版

一个面向 macOS 的本地极简阅读器，Apple 芯片（M 系列）与 Intel 芯片的 Mac 都能用。它不是对原 App 的代码或素材复制，而是用原生 AppKit 重实现类似的本地阅读体验。

GitHub 公开仓库：<https://github.com/KBDZequalsCK/EasyRead>（macOS 版源码在 `apps/mac/`；此前是独立的 `EasyRead-Mac` 仓库，现已合并到这里）

## 系统要求

- macOS 12.0 或更高版本，Apple 芯片或 Intel 芯片均可。
- Apple 芯片建议用 `arm64` 或 Universal 构建以原生运行；纯 `x86_64` 构建也能通过 Rosetta 2 使用。
- 从源码构建只需要 Xcode 命令行工具（Swift 5.8 或更新），不需要安装其他软件，所有书籍格式都由 App 自己解码。

```sh
./build.sh                  # 默认就是 universal 双架构构建
ARCH=universal ./build.sh   # 显式指定 universal，两种芯片都原生运行
```

书架、书签、缓存和 WebDAV 下载的书籍都放在 `~/Library/Application Support/IntelReader/`。这个目录名和 Bundle Identifier `local.codex.intelreader` 是项目最早期的内部命名，**故意保留不改**：改了会让老用户的书架、阅读进度和偏好全部变成孤儿数据。它们与支持的 CPU 架构没有任何关系。

## 当前功能

- 新对话协作说明见 `NEXT_CHAT_PROMPT.md`
- 导入并管理本地 TXT、Markdown、EPUB、PDF、MOBI、AZW、AZW3、FB2、CBZ、RTF、DOCX 文件
- 书架记录保存在 `~/Library/Application Support/IntelReader/library.json`
- 自动读取 iCloud Drive 中的 `极简阅读` 文件夹，在启动、手动同步或回到前台（距上次同步超过 3 分钟）时扫描
- 书库栏只保留两个同级入口：**书库**（一个文件夹）与 **WebDAV 书库**，各自拥有独立书架；旧的 iCloud 书库和本地书库记录会在首次启动时自动合并进“书库”
- “书库”（本地文件夹或 iCloud Drive）和 **WebDAV 书库**全部免费，包含 WebDAV 书架、同步设置、上传 / 下载和自动同步；不需要购买、授权码、账号或激活服务器
- 坚果云、Nextcloud、InfiniCLOUD、群晖以及任意自定义 WebDAV 都可作为完整云端书库，书库栏提供“上传 / 下载”两个方向按钮：上传把本机书籍和这台 Mac 的阅读进度推到云端，下载把云端书籍和进度取回本机；每次只新建一份快照，绝不覆盖旧快照
- WebDAV 设置提供“服务商”选择和“EasyRead（默认）/ ZenReader（兼容）”云端目录选择；服务器地址只填账号根目录，EasyRead 目录不存在时首次同步自动创建，只有需要和 iPhone 上的极简阅读互通时才选 ZenReader/v1。切换目录只影响之后的同步，不会移动或删除另一个目录里的文件
- 书籍文件按极简阅读的原生布局存放：`objects/books/<内容 SHA-256>.<扩展名>`，快照条目通过 `extraJSON.webdav.path` 指向真实对象，`fileSize` 为原始字节数字符串；EasyRead 按此格式读取，并以同样格式上传
- 每次新建快照同时写入 `snapshots/<时间戳>/manifest.json`（书籍索引、`readerzen.json` 的精确 SHA-256 与字节数、快照历史），并刷新根目录 `ZenReader/v1/manifest.json` 指向最新快照，便于手机发现 Mac 新建的快照与书籍；只覆盖这个共享指针，旧快照目录不会被改写
- 0.4.9 起坚果云应用密码改为静默读取：启动、状态检查和自动同步都不会再弹出 macOS 钥匙串授权窗口。密码仍只保存在登录钥匙串，但按钥匙串访问里的“允许所有应用程序访问此项目”写入 ACL，因此重新构建的版本也能直接读取；升级后需要在设置窗口重新输入一次应用密码，旧的 0.4.8 钥匙串条目不会被读取或删除
- 0.4.10 起坚果云书架直接显示快照里的 `progress`，也就是手机上的同一数值（例如手机 16.93% 在书架显示 16%）；打开书时仍使用换算后的本机字符/页锚点。PDF 改用手机的 `(页 + 1) / 总页数` 计算，不再少算一页。因此《心理罪》会从 24% 变为 30%，《玫瑰的名字》从 5% 变为 16%，与手机一致
- 0.4.10 起应用密码改用 `EasyRead.ZenReaderWebDAV.v3`，并通过旧版 Keychain API 创建：实测 macOS 13 会忽略 0.4.9 传给 `SecItemAdd` 的 access 对象，导致换一次构建就失效。保存时会立即读回并校验 ACL；能静默读取的 0.4.9 条目会自动迁移，否则需要再输入一次应用密码。所有读取仍不弹系统窗口
- 0.4.11 起每本书渲染好的阅读页会缓存在 `~/Library/Application Support/IntelReader/BookCache`：EPUB 只在首次打开时解压，MOBI/AZW/AZW3 只在首次打开时解码，之后重复打开直接读取缓存，约 1 秒内显示。缓存按“文件路径 + 大小 + 修改时间”失效，换了新文件会自动重建，旧缓存自动清理
- 0.4.13 起**真实阅读位置**与手机对齐，而不只是书架上的百分比。每本书分别保存两个指标：`progress` 是 WebView 的滚动比例，`textProgress` 是全书提取文本的字符比例（极简阅读换算手机章节百分比所用的同一指标）。打开书时优先跳到同步来的手机句子锚点，没有锚点则按 `textProgress` 定位；滚动时同时回报两个值。文本模型不再把 `<head>` 计入正文，消除了 EPUB 约 1% 的偏移；PDF 页码改为四舍五入的 `(页 + 1) / 总页数`。这样《心理罪》在手机上 30% 的位置，Mac 会从同一段开始，而不是按滚动高度提前很多
- 0.4.14 起支持 Markdown（`.md` / `.markdown`）阅读：由 `MarkdownRenderer.swift` 渲染标题、嵌套列表、任务列表、引用、代码块、表格、链接、删除线，以及相对文件路径的本地图片（以 data URL 内嵌，单张最多 10 MB）；原始 HTML 按文本显示。渲染结果沿用 BookCache、字号和日夜主题，重复打开直接读缓存。同时修复访达打开同一文件会收到两次打开事件、导致书被首次书架刷新关掉的问题，现在会按路径去重并保持打开
- 0.4.15（历史记录；当前已被本地 ad-hoc 构建与可选 Developer ID 签名取代，见下方“构建”说明）起 EasyRead 曾按未签名构建。macOS 会把 ad-hoc 签名的钥匙串条目锁定到当次构建的 `cdhash:<哈希>` 分区，而哈希每次重建都会变，所以以前每改一次代码就要重输一次坚果云应用密码。未签名代码得到的是稳定的 `unsigned:` 分区。应用密码改存到新的 `EasyRead.ZenReaderWebDAV.v4` 条目，由未签名构建创建；升级后在设置里最后输入一次，之后重建都能静默读取，不再弹窗
- 0.4.16 起坚果云传输明显加快：书籍上传/下载最多 3 本并发，用 `uploadTask`/`downloadTask` 在磁盘与网络之间流式传输，不再把整本书读进内存；每次同步只列一次 `objects/books`，不再逐个对象探测。提取出的章节模型新增磁盘缓存 `~/Library/Application Support/IntelReader/TextModelCache`（按路径、大小、修改时间失效，最多 24 本），启动和同步不再重复解析每本 TXT/EPUB，也不会重复解码 MOBI。连接被服务器悄悄关闭时会自动重试一次。localhost mock（0.2 秒延迟、9 本约 630 KB）实测首次下载 3.1 秒，串行基线 8.2 秒；热缓存启动 0.1 秒。真实网络的下限仍取决于坚果云账号自身的带宽与延迟
- 0.4.17 起坚果云书库栏和同步设置窗口都会显示实时同步状态，而不再只有笼统的“正在同步”：转动的进度指示器，加上“正在下载 2/5…”“正在整理阅读进度…”“正在写入云端快照…”等阶段文字。同步期间“上传 / 下载”按钮会禁用；完成后状态保留为“同步完成 · …”；空闲时若以前同步过，会显示“上次同步 14:32”，而不是只显示“准备同步”。日间和夜间主题使用同一套状态行
- 0.4.18 起 Mac 上传的快照终于能被极简阅读校验通过。极简阅读并不是对 `readerzen.json` 的原始字节算 `dataSize`/`dataSha256`，而是先去掉顶层 `createdAt`，再用 Foundation 默认转义、排序键、紧凑 JSON 重新序列化后计算；旧版对上传字节做哈希，于是 Mac 新建的每个快照都被手机判为“WebDAV数据校验失败”。新版本按该规范写入摘要，并用五份手机已有快照重算大小与 SHA-256 逐一精确命中验证。同时修复上传后回写：推送结果不再伪装成云端更新（旧逻辑会把 `textProgress` 覆盖成滚动比例并清掉句子锚点），本机没有真实位置的书也不再覆盖手机已有的位置。旧的 Mac 快照仍是原始字节摘要，无法通过校验；需要从 0.4.18 再上传一次来更新根清单
- WebDAV 设置窗口提供服务商、服务器账号根目录、账号、密码、云端目录（EasyRead（默认）/ ZenReader（兼容））、自动同步、上次同步，并在底部提供“双向同步 / 上传到云端 / 从云端下载”三个方向按钮（以及维护按钮“清理残留文件”）；自动同步会自动下载云端新书、上传本机缺少的书籍并交换阅读进度，三个方向按钮用于立即手动同步（双向同步按更新时间合并进度，上传/下载单向覆盖对应一侧进度）；WebDAV 书库卡片在「上传 / 下载」正下方也提供「双向同步」按钮（与「上传 + 下载」等宽对齐），菜单“书库 → 双向同步”（`⌘R`）直接执行双向同步
- WebDAV 书库右键“从 WebDAV 删除并移出书架”会写入删除快照（`isRemove` 与文件墓碑），同时移除本机书架与下载缓存，旧快照仍保留
- 标题“EasyRead”旁的“清理书架”只清除当前书架记录，不删除所选文件夹中的书籍文件，也不删除 WebDAV 云端快照；更换文件夹后可借此避免重复书籍
- 0.5.0 起 MOBI、AZW、AZW3 不再依赖 Calibre。`MOBIParser.swift` 直接读取 Palm 数据库、PalmDOC 与 HUFF/CDIC 压缩、KF8 的骨架/片段表、FDST 文本流和图片资源，因此一台什么都没安装的 Mac 只要装上 EasyRead 就能读全部支持的格式。四本真实书籍的提取文本与 Calibre 生成的 EPUB 逐字符一致，解析耗时 0.15–0.95 秒，而不是原来的分钟级。带 DRM 的 Kindle 书仍会明确提示无法解码。渲染页缓存与章节模型缓存的版本号已提升，旧的 Calibre 结果不会被复用
- 0.5.1 起 EPUB 也完全进程内解析：`ZipArchive.swift` 直接读取 ZIP 中央目录，并用 macOS 自带的系统 zlib 解压，不再启动 `/usr/bin/unzip`；章节直接从内存读取，只把图片和字体写入阅读目录。合并章节时会重写 `../images/…` 这类相对资源路径，修复了 EPUB 插图此前在单页阅读器中不显示的问题（用真实 77 条目 EPUB 验证，全部图片引用均可解析）。阅读进度最多每 0.8 秒合并写入一次 `library.json`（退出前强制 flush），坚果云书架百分比只在滚动停止后重算，不再每 1% 触发一次全表搜索
- 0.6.0 起阅读器有真正的目录与全书搜索：目录按钮用同步同一份缓存章节表生成 TXT/EPUB/MOBI/AZW 目录，Markdown 用标题锚点，PDF 用大纲，FB2 用章节标题，CBZ 用页码；点击任意一行即可跳转。搜索按钮（或 ⌘F）会显示查找条，HTML 书籍用 `WKWebView.find`，PDF 用 `PDFDocument.findString` 并高亮匹配。新增内置 FB2 与 CBZ 格式；同步会按“路径 + 大小 + 修改时间”缓存 SHA-256；MOBI 首次打开与首次同步共用同一份解析结果；窗口失焦时也会落盘阅读进度
- 0.7.0 起内置 RTF 与 DOCX：`RTFRenderer.swift` 解析 RTF 分组、控制字、中文字符集和基本强调；`DOCXRenderer.swift` 读取 WordprocessingML、标题样式、关系表和 `word/media` 图片。两者都接入同一套目录与阅读外壳。EPUB 新增“显示 → 使用出版方排版”开关：会把书内 CSS 内联进阅读页，并重写其中 `url(...)` 的相对路径，同时使用独立缓存；如果出版方 CSS 与分页阅读冲突，可以随时关闭
- 0.8.0 起支持书签、笔记和超大漫画：书签与笔记共用 `bookmarks.json`（⌘D 加书签，⌘⇧N 加笔记并可附带选中文字，⌘⇧B 打开书签/笔记面板，可打开或删除）。所有网页格式的图片改为 `loading="lazy" decoding="async"` 懒加载。CBZ 不再把每页解压到磁盘：`ComicPageSchemeHandler` 通过自定义 `easyread-comic://` 协议按需从 ZIP 读取当前视口附近的页面，并带一个小型缓存，因此几百 MB 的漫画打开时只读中央目录和附近几页
- 0.9.0 起漫画有原生双页模式：`ComicReaderView` 直接从 CBZ 读取页面，竖页左右并排、横页单独显示；支持方向键、PageUp/PageDown、空格、鼠标滚轮和点击左右半屏翻页。页码显示为 `1–2 / 5` 或 `3 / 5`，书签保存精确页码，目录按 `cbz-page-*` 锚点跳转。漫画默认使用双页，模式菜单仍可切换连续滚动和原生单页；分页漫画不再经过 WKWebView，因此不受 CSS 测量影响
- 0.9.1 起已保存的笔记可以编辑：在书签/笔记面板中选中条目点“编辑”，对话框会用原笔记内容预填，保存后更新同一条 `bookmarks.json` 记录，并自动回到刷新后的笔记列表；普通书签也可以用同一按钮补写笔记
- 0.9.2 起修复 TXT 分页模式切换卡顿和跳页：TXT 不再整本塞进一个巨大文本节点，而是按自然段拆成普通段落，1 MB 小说从上下翻页切到左右翻页的 WebKit 分栏耗时从约 11.8 秒降到约 0.75 秒；TXT 切换时直接把当前页交给新布局，第一帧就是同一页。其他格式按旧页顶部的正文锚点恢复，因为它们的上下/左右分页网格可能不同，页码偶尔会差 1 页（例如 EPUB 封面），但阅读位置不丢；进入上下翻页时复用分页外壳，省掉约 650 毫秒的 DOM 迁移
- 0.9.3 起修复 TXT 目录：章标题统一 CR/CRLF/CR 换行后再取首行，Windows 换行的书不再把整段预览当标题；目录跳转复用系统查找来定位章节首行，并在跳转后立即刷新页码指示器
- 0.9.4 起修复分页 PDF 与 EPUB 排版切换：PDF 进度改为按页节流，265 页文档翻一页不再被 1% 阈值吞掉；书签直接读当前可见页，目录/书签跳转后页码立即刷新（验证：目录跳到 `24 / 265`，⌘D 保存 `pageIndex 23`，重启仍回到第 24 页）。EPUB 开关“使用出版方排版”前先读取当前阅读位置，612 页的大书在 `5 / 486 ↔ 6 / 612` 之间切换仍停在原段落，不再回到空白第 1 页；目录锚点跳转也会立即写入阅读进度。同一版本还修复了书架显示/隐藏时的卡顿与“一页半”残影：冻结分栏网格和总页数不变，只移动可见窗口，切换不再整书重排，也不会露出上一页的半页内容
- 0.9.5 起把 iCloud 书库与本地书库合并为一个“书库”：只选择一个文件夹、维护一份书架，旧记录自动迁移；WebDAV 设置不再假定存在 `ZenReader/v1`，新用户默认使用自动创建的 `EasyRead` 目录，需要与手机互通时仍可选 `ZenReader/v1`。服务器地址只填账号根目录，服务商可选坚果云、Nextcloud、InfiniCLOUD、群晖或自定义 WebDAV；切换云端目录只影响之后的同步，另一个目录里的文件不会被移动或删除
- 0.9.5 起目录、启动与字号体验改进：合集类书籍的目录按其中的每本书分组，默认只展开正在阅读的那一本并展开其章节，同时滚动到并高亮当前章节；展开和收起按钮使用同一个 `chevron.right` 字形旋转而成，两种状态视觉大小一致。字号 A+/A− 会立即改变正文显示，只在停止点击 170 ms 后重新分页一次，连续点击不会排队等待。启动 App 后不再自动打开上次的书，而是停留在空阅读页，直到在书架手动选择一本
- 0.9.6 起全部功能免费：WebDAV 书库不再需要 Pro 授权或购买，授权校验、激活窗口和购买入口已移除；WebDAV 书架、同步设置、上传 / 下载和自动同步对所有人开放
- 无论书库使用 iCloud Drive 文件夹还是这台 Mac 的普通文件夹，都会记住上一次选择，下次打开选择器直接回到该位置；点“扫描”刷新书籍
- 从 Mac 导入的书籍在书库位于 iCloud Drive 时会复制进该文件夹；普通 Mac 文件夹则直接引用原文件，不复制
- TXT 阅读：字号调整、夜间模式（覆盖书架、标题栏与阅读区）、长文本滚动；按自然段渲染，长篇小说分栏和翻页更快
- Markdown 阅读：支持 `.md` / `.markdown`，渲染标题、列表、任务列表、引用、代码块、表格、链接和本地图片
- PDF 阅读：连续页面、自动缩放
- EPUB 阅读：解压并按 spine 合并章节后使用 WebKit 渲染
- MOBI、AZW、AZW3：由共享内核 `packages/core` 的 MOBI 解析器在 JavaScriptCore 中解码（PalmDOC、HUFF/CDIC、KF8），不依赖任何外部工具，也不修改 iCloud 原文件
- FB2：由共享内核 `renderFB2` 渲染章节、标题、诗歌、引用、表格和内嵌 base64 图片
- CBZ 漫画：由 `ComicRenderer.swift` 按自然文件名顺序显示页面，目录中可直接选页
- RTF：由共享内核 `renderRTF` 渲染段落、强调和中文编码
- DOCX：由共享内核 `renderDOCX` 渲染标题、加粗斜体、内嵌图片；表格按段落顺次显示
- EPUB 可选出版方排版：菜单“显示 → 使用出版方排版”，内联书内 CSS 并重写资源路径
- 书签与笔记：⌘D 加书签、⌘⇧N 加笔记、⌘⇧B 打开面板；面板中选中条目后可用“编辑”修改笔记（也可为书签补写笔记），保存在 `~/Library/Application Support/IntelReader/bookmarks.json`
- 图片懒加载：EPUB、MOBI、FB2、DOCX、CBZ 的图片接近视口时才解码
- 超大 CBZ：页面按需从压缩包解压，不再一次性写入全部图片
- 漫画双页：竖页并排、横页单独显示，页码显示范围，支持键盘/滚轮/点击翻页
- 目录：TXT、Markdown、EPUB、MOBI/AZW/AZW3、PDF、FB2、CBZ、RTF、DOCX 均可从工具栏目录按钮打开并跳转
- 全书查找：⌘F 或工具栏放大镜；HTML 书籍使用 WebKit 查找，PDF 使用 PDFKit 高亮匹配
- 阅读时可点击书架标题右侧的按钮进入沉浸式阅读，再点击工具栏“显示书架”或按 `⌘⇧S` 恢复
- 支持快捷键 `⌘⇧S` 切换左侧书架显示状态，并记住上次选择
- 自动记住窗口大小与位置（包括强制退出后的布局），下次启动时恢复
- 支持把文件直接拖入 App 图标打开
- 支持在访达中对书籍文件使用“打开方式 → EasyRead”，会自动加入当前书库并打开（iCloud Drive 文件夹会复制进书库，普通 Mac 文件夹则引用原文件）
- 界面支持中文 / English 切换，可在应用菜单或侧栏底部切换，并会记住选择
- 扫描时会清理当前书库中已经不存在于所选文件夹的记录；其他书库的记录不会受影响
- 书库的文件夹按钮在书库栏右侧，选好文件夹后会立即扫描；顶部状态文字完整显示，不再被截断

## 项目目录说明

`build.sh` 会自动按字典序编译 `Sources/EasyRead/*.swift` 全部文件，新增或拆分文件无需手改源文件数组。

- `Sources/EasyRead/main.swift`：程序入口、`MainViewController` 与 `AppDelegate`（约 2,000 行，其余模块拆到下列独立文件）
- `Sources/EasyRead/LibraryModels.swift`：本地化 `L`、`BookSource`、`LibraryShelf`、`LibraryBook`（新增持久化 `zenObjectID`）、`ReaderChapter`、`ZenBookCache` 与孤儿缓存清理
- `Sources/EasyRead/LibraryFileStore.swift`：纯 Foundation 的 `LibraryFileStore`（原子写、`.bak` 备份轮换、`.corrupt-<时间戳>` 保留损坏原件、失败恢复与禁止自动覆盖保护）与 `LibraryStore`
- `Sources/EasyRead/ZenReaderSync.swift`：薄封装 `SharedCoreSyncBridge` 与 `CorePositionBridge`，负责钥匙串读取、参数转换与结果映射回主线程 `LibraryStore`（先导入再更新后移除），并定义 UI/壳层同步方向枚举 `ZenSyncMode`（映射为 core 的 `sync`/`upload`/`download`）；目录表优先读缓存 `chapters.json` 再回退 core 桥接目录，PDF 走 PDFKit、CBZ 走原生漫画页表
- `tests/support/`（**仅供测试编译**的 Swift 规则参考副本，不进 App 二进制，`build.sh` 不会编译）：`DeletionRule.swift`（含 `DeletionRule` 与 `TombstoneRule`）、`CanonicalJSON.swift`、`ZenSnapshotRules.swift`、`ZenSyncPolicy.swift`、`WebDavPathRule.swift`、`ZenPositionRules.swift` 与仅供缓存测试的旧 `ZenTextModelStore.swift`。生产同步、删除/墓碑、规范 JSON 与路径校验规则全部在 JavaScriptCore 中运行 `packages/core`。
- `Sources/EasyRead/SharedCoreRuntime.swift` / `SharedCoreSyncBridge.swift` / `SharedCoreParserBridge.swift`：通过系统 JavaScriptCore 运行共享内核 `packages/core` 的桥接层（同步引擎、WebDAV 客户端与非 PDF 解析器）；`SharedCoreSyncBridge` 只维护同步会话内工作书架，密码只驻留内存不落盘
- `Sources/EasyRead/SharedCorePathPolicy.swift`：原生操作闸门，把共享内核限制在本 App 自己的目录、调用方声明的路径与账号服务器主机内
- `Sources/EasyRead/ReaderCoreBridge.swift`：`CorePositionBridge`（在 JSC 内用 core `SyncRules`/`ZenTextLocator` 与 JS 侧有界 `TextModel` 缓存做位置换算）与 `ReaderDocumentBuilder`（core `HtmlSanitizer.sanitizeBody` + `wrapReaderHtml` 加 macOS 严格 nonce CSP 模板）
- `Sources/EasyRead/WebDAVClient.swift`：`ZenReaderWebDAVClient`（只做账号地址与凭据格式校验）、远端目录/服务商配置与错误类型；实际 WebDAV 流量由共享内核发起
- `Sources/EasyRead/KeychainStore.swift`：静默钥匙串读写；正式非 ad-hoc 签名用仅信任自身的受限 ACL，仅 ad-hoc/未签名本地开发构建用开放 ACL
- `Sources/EasyRead/BookImporter.swift`：书籍导入与阅读页构建（非 PDF 文本格式走共享内核解析并写入持久缓存与 `chapters.json` 目录侧车文件，`contentCacheVersion` 为 `"9"`，PDF 原生 PDFKit、CBZ 原生漫画视图）
- `Sources/EasyRead/FolderLibrary.swift`：`CloudFolderSync`、`FolderBookScanner`、`FolderLibraryStore`
- `Sources/EasyRead/ReaderViewController.swift`、`SidebarViewController.swift`、`ZenSyncSettingsWindowController.swift`、`ShelfButtons.swift`：阅读器、侧栏、同步设置窗口与书架控件
- `Sources/EasyRead/ZipArchive.swift`：内置的 ZIP 读取器（供原生 CBZ 漫画流式读取与封面元数据查询使用），使用 macOS 系统 zlib，不依赖第三方库
- `Sources/EasyRead/ComicRenderer.swift`：CBZ 漫画页面渲染器
- `Sources/EasyRead/ComicReaderView.swift`：原生单页/双页漫画阅读视图，页面按需加载
- `Sources/EasyRead/BookmarkStore.swift`：书签/笔记持久化（`bookmarks.json`）
- `Info.plist`：App 元数据与全部 12 种扩展名的文档类型及 UTI 声明（`CFBundleDocumentTypes` + `UTImportedTypeDeclarations`）
- `build.sh`：构建 `universal`（默认）、`arm64` 或 `x86_64` 的脚本；本地默认整包 ad-hoc 签名，设置 `CODESIGN_IDENTITY` 时使用 Developer ID + hardened runtime 签名
- `package-dmg.sh`：生成带安装说明的 DMG，支持版本号后缀、Developer ID 签名 DMG 及可选 `notarytool` 公证与 stapler 票据
- `DMG_README.txt`：会放入 DMG 的中英双语安装说明
- `outputs/EasyRead.app`：当前最新构建产物
- `NEXT_CHAT_PROMPT.md`：给新对话继续协作用的开场提示
- `work/`：调试和验收过程中留下的截图、过程记录等临时材料，不参与 App 运行，可按需清理

## 构建

需要 macOS 12 或更新版本，以及 Swift 5.8 或更新版本。MOBI/AZW 阅读已内置解码器，不需要安装其他软件。

```sh
./build.sh
open "outputs/EasyRead.app"
```

默认 `./build.sh` 生成 **Universal（`x86_64` + `arm64`）** 并对整个 App bundle 做 **ad-hoc 签名**（`codesign --force --sign - --timestamp=none`），Intel 和 Apple Silicon 都能原生运行；单独 `ARCH=x86_64` 构建同样做 ad-hoc 签名，因此可在 Apple Silicon 上通过 Rosetta 2 运行（不再生成未签名可执行文件）。ad-hoc `cdhash` 每次重建都会变化，本地开发构建因此使用开放钥匙串 ACL，重建后个别情况下可能弹一次钥匙串确认。本地开发包没有 Apple 证书签名，首次打开可在 Finder 右键选“打开”或在“系统设置 → 隐私与安全性”点“仍要打开”。

正式发布用 Developer ID 签名（hardened runtime + 安全时间戳，自动执行 `codesign --verify --strict`）：

```sh
ARCH=arm64 ./build.sh
CODESIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" ./build.sh
```

钥匙串 ACL 按签名稳定性自动选择（检测 `kSecCodeSignatureAdhoc` 标志位）：正式非 ad-hoc 签名（Developer ID）写入**仅信任本应用的受限 ACL**，其他应用读取需用户授权，不再“任何应用可读”；仅本地 ad-hoc/未签名开发构建使用开放 ACL 以避免每次重建分区变化导致无法读取。两种模式写入后都会校验 ACL 类型并实际静默读回密码。

生成可直接分发的 DMG：

```sh
./package-dmg.sh                  # 生成 outputs/EasyRead-Mac-Universal.dmg
./package-dmg.sh 0.9.6            # 可传版本号，生成带版本号的文件名
```

DMG 内含 App、“应用程序”文件夹快捷方式和双语安装说明。打包时若设置 `CODESIGN_IDENTITY` 会同时用该证书给 App 和 DMG 签名；若还配置了 `NOTARYTOOL_KEYCHAIN_PROFILE` 或齐全的 `APPLE_ID` / `APPLE_TEAM_ID` / `APPLE_APP_SPECIFIC_PASSWORD`，会自动执行 `xcrun notarytool submit --wait` 与 `xcrun stapler staple` 完成公证和票据附加；无这些凭据时自动跳过公证，正常产出 ad-hoc DMG 不报错。普通用户应从仓库的 [Releases](https://github.com/KBDZequalsCK/EasyRead/releases/tag/macos-v0.9.6) 页面下载正式 DMG，不必下载源码 ZIP。

### 同步协议、安全与数据保护要点（当前版本）

- **快照命名与选最新**：新快照目录名为 UTC `yyyyMMdd-HHmmss-SSS-<6位小写hex>`（避免两台设备同毫秒撞目录），解析兼容旧 `yyyyMMdd-HHmmss-SSS` 与 `-<hex>` 后缀；`latestSnapshotIfExists` 优先按根 `manifest.json` 的 `dataPath` 读取，并在 manifest 带 `dataSha256`/`dataSize` 时按规范载荷（去掉顶层 `createdAt`）重算校验——校验不符直接报错停止同步，绝不当成“空快照”回退覆盖；仅根 manifest/`dataPath` 缺失（404）或所指正文 404 时回退列目录，按正文 `createdAt` 最大选最新且同样校验候选 manifest 摘要。
- **ETag 条件发布与并发合并**：写新快照目录与目录内 `manifest.json` 后，用 `If-Match`（有 ETag）或 `If-None-Match: *`（根 manifest 404）条件 PUT 根 `manifest.json`；收到 HTTP 412 最多重试 4 次，每轮重新 GET 根 manifest 与最新快照正文（先校验摘要）后用 `rebaseFiles` + `mergeTombstones` 三方合并（远端删除墓碑不被本机进度编辑顶活）并退避 0.3/0.8/1.5 秒。服务器 GET 200 不返回 ETag 时退化为重读后立即合并 PUT。云端删书同样走这条安全发布路径，且**先提交墓碑快照与根 manifest 成功，再删除 `objects/` 中无其他存活条目引用的文件**（`deleteObject` 仍严格限制 `objects/` 路径）。
- **墓碑与防清架护栏**：同步在下载前先收集 `tombstones`，下载候选、书架移除、上传候选过滤与上传预览使用同一套 `isRemove`/`isTombstoned` 规则（本机 `LibraryBook.zenObjectID` 持久化保存，匹配到 entry 或上传成功后自动回写）。无理由“消失清理”（vanished sweep）只清 `ZenBookCache` 镜像，且要求快照非空并满足锚定护栏（至少一个本机云端书架身份仍在快照中出现）；空快照或外来布局快照绝不清空书架。显式 `isRemove` 与 `tombstones` 精确删除不受锚定限制。进度冲突统一由 JSC 中 core `ZenSyncEngine` 处理（本机较新的时间戳即使回退到 0% 也允许 push）；旧 Swift `ZenSyncPolicy` 仅作为测试参考副本保留在 `tests/support/`。
- **历史快照与本地书架安全**：根 manifest 提交成功后仅 best-effort 清理其余合法快照目录（复用 `deleteSnapshotFolder` 严格校验名称，单个失败忽略）——**云端只保留当前这一份快照**，新建 2 分钟内的快照目录除外（避免打断另一台设备正在进行的发布）。`library.json` 保持顶层数组格式，覆盖前把旧文件轮换成 `library.json.bak`；主文件损坏时保留 `library.json.corrupt-<时间戳>` 原件并从 `.bak` 恢复，双坏时保留原件、弹窗提示用户，并在用户做出真实更改前禁止后台用空书架覆盖。`ZenBookCache` 只清理没有任何书架 `path` 引用的孤儿文件，不动离线仍需阅读的被引用缓存。
- **渲染与解压安全**：所有 HTML 阅读文档的正文统一在 JSC 内过 core `HtmlSanitizer.sanitizeBody` 白名单清洗并由 `wrapReaderHtml` 组装带每次文档随机 nonce 的严格 CSP（书内 `<script>` 无执行机会，阅读器脚本由 `evaluateJavaScript` 注入可在此 CSP 下正常执行）；本地相对路径图片、`https:` 图片与安全的位图 `data:image/...` 正常显示（原生 CBZ 滚动页通过专用包装参数保留 `easyread-comic:` 页地址），非回环 `http:` 图片仍被 sanitizer 剥除且 CSP `img-src` 不放行 `http:`；阅读器已改用公开 `underPageBackgroundColor` 替代私有 KVC。`ZipArchive` 限制单条目解压上限默认 256MB、单次解压会话累计预算默认 1.5GB 和超大压缩比炸弹，解压前检查不盲目预分配。
- **性能**：翻页脚本 `anchorRect` 改为在共享文本索引上用原生 `indexOf` + 二分查找文本节点定位（O(log N)，不再遍历全部块元素读 `innerText` 触发强制 reflow）；书架 `zenProgress` 文本定位放到后台串行队列并加 256 条 LRU 缓存，回主线程写回前校验该书仍在打开且锚点未过期。

### 共享内核桥接的加固（当前版本）

- **原生操作有闸门**：共享内核通过 `SharedCoreRuntime` 的原生操作访问文件系统，`SharedCorePathPolicy` 决定这一轮调用能碰什么——写、mkdir 与删除只允许 `~/Library/Application Support/IntelReader` 与临时目录；读允许这两个根目录加上调用方为本轮声明的书路径；HTTP 只允许 `http`/`https` 且主机必须在 WebDAV 账号声明的主机集合内。被拒绝的操作返回结构化错误，不会崩溃。解析桥声明要打开的书与工作目录，同步桥声明书架、云端书目录与服务器主机。
- **每轮同步结束缓存必清**：内核的文本模型含全书文本。JavaScript 侧在成功与失败两条路径上都清空本轮缓存，Swift 侧在调用返回时再清一次（`defer` 双保险），因此超时的同步也不会把整本书留在 JavaScriptCore 堆里。
- **取消按轮次隔离**：每次内核调用都是一个独立轮次（带 token），内核询问“本轮是否被取消”时会把 token 带回来，所以取消只会命中发起它的那一轮；同步被取消后，计划、清理残留与测试连接照常工作。WebDAV 同步窗口新增“取消同步”按钮，调用 `ZenReaderSync.cancelSync()`。
- **构建不会用旧内核**：`manifest.json` 记录 `coreSourceSha256`——`packages/core` 整棵源码树的指纹（排序后的相对路径 + 每个文件的 SHA-256 聚合哈希）。`tools/build-core-bundle.mjs --check` 会校验该哈希与当前源码树一致，并发现预构建目录里多余的陈旧文件；`build.sh` 在无 esbuild 回退到预构建副本之前先校验指纹，不一致直接报错退出（提示先跑 `node tools/build-core-bundle.mjs`）。
- **一次同步只写一次书架**：过去一次同步导入/更新 N 本书会在主线程做 N 次全量 `library.json` 编码 + `.bak` 轮换 + 原子写；现在整轮同步是一个批次，文件只写一次且字节一致。侧栏刷新复用仍在书架上的书按钮，不再整表重建；磁盘文本模型缓存同时受条目数与总字节数限制，按 LRU 淘汰。
- **base64 不再逐字符扫描**：polyfill 改用查表解码，按 0x2000 字符分块拼字符串；上传改为从磁盘流式发送，整本书不再一次性读进内存。

### 检查阅读页渲染

`tools/reader-snapshot/main.swift` 用 `WKWebView` 渲染 HTML 文档并把 WebKit 真正画出的内容写成 PNG（用 `takeSnapshot`，不用 `cacheDisplay`——后者看不到 WKWebView 的远程渲染层，只会截出白页）：

```sh
swiftc -O -framework WebKit -framework AppKit \
  apps/mac/tools/reader-snapshot/main.swift -o /tmp/reader-snapshot
/tmp/reader-snapshot page.html /tmp/page.png --width 900 --height 1200
```

它只读取传入的文件并写出指定路径的 PNG，不碰用户书库，也不访问网络。

### 阅读器脚本与解析器的单源范围

macOS 阅读器分页脚本单源在 `packages/core/src/main/ets/reader/MacPagerScript.ts`（`buildMacPagerScript(options)`），与手机端窗口化脚本 `ReaderScriptBundle.ts` 各自对应不同分页模型；Swift 侧通过 `SharedCoreParserBridge.macPagerScript` 调 JSC 桥生成并注入，原来的 `ReaderPagerScript.swift` 已删除。非 PDF/CBZ 解析、目录章节表、`textModel` 与位置换算、MOBI/FB2 封面提取、HTML 白名单消毒（`HtmlSanitizer`）与文档外壳包装（`wrapReaderHtml`）也全部单源在 core；原生保留 PDFKit（PDF）、CBZ 漫画视图与页流式读取、`ZipArchive`（原生漫画/元数据用）以及 AppKit/WebKit UI。

自共享内核桥接接入后，同步主流程（含墓碑先发布再删 blob、ETag 条件发布 + 412 rebase、只保留当前快照的历史快照 GC、`isRemove` 孤儿文件清理与 7 天安全期深度清理、缺本地副本自愈补下载）由 JavaScriptCore 中的共享 `packages/core` `ZenSyncEngine` 执行，并通过 `SharedCoreSyncBridge` 的工作书架映射回主线程 `LibraryStore`；MOBI/AZW/AZW3、EPUB、TXT、Markdown、FB2、RTF、DOCX 的解析同样由共享内核在后台线程解码，图片写入阅读缓存目录，不启动任何外部转换程序（目录模式下 iCloud EPUB 文件夹先打包成临时 ZIP）。PDF 与 CBZ 保持原生阅读器。带 DRM 的 Kindle 电子书无法解码，会显示明确提示。源码说明详见 `tools/SHARED_CORE_BRIDGE.md`；测试新增 `tests/run-jsc-bridge-test.sh`、`tests/run-parser-jsc-bridge-test.sh`、`tests/run-sync-jsc-bridge-test.sh`，以及本轮加固的 `tests/run-native-path-policy-test.sh`（原生操作闸门）、`tests/run-base64-test.sh`（base64 polyfill）、`tests/run-text-model-cache-test.sh`（文本模型缓存上限）与 `tests/core-source-hash-test.sh`（内核指纹，全部已接入 `tests/run-protocol-vectors.sh`）。

## 免费使用

全部功能免费，包括 WebDAV 书库：没有 Pro 授权、购买、激活码或账号。WebDAV 书架、同步设置、上传 / 下载和自动同步都不需要解锁。

## iCloud 说明

这个版本直接使用 macOS 已经挂载的 iCloud 本地目录，不使用第三方服务器。对于你在 iPhone 上安装的“极简阅读”，默认目录是：

```text
~/Library/Mobile Documents/iCloud~com~photon~reader/Documents
```

如果系统使用普通 iCloud Drive 文件夹，也支持以下路径：

```text
~/Library/Mobile Documents/com~apple~CloudDocs/极简阅读
```

首次启动会自动查找这两个位置，也可以点击书库栏右侧的文件夹按钮手动选择；App 会记住这次选择，下次打开选择器时直接回到该文件夹。书库栏只有“书库”和“WebDAV 书库”两个入口：前者就是所选文件夹（iCloud Drive 或本机文件夹都行），旧的 iCloud / 本地书库记录会自动合并进来。

更换文件夹前，可先点标题旁的“清理书架”清空当前书库记录，再重新扫描，避免同一本书因路径不同而重复出现。清理只影响当前书架，不会删除文件夹中的书籍文件，也不会删除 WebDAV 快照。

右键书籍后：

- “编辑书名和作者”会在同一个窗口中保存两项信息，只修改 Mac 版书架显示。
- “从书架移除”只移除本地书架记录，不删除任何原文件。
- 当书库位于 iCloud Drive 时，还有“从 iCloud 删除并移出书架”：会删除原文件并同步从书架移除；EPUB 目录包也会整体删除。
- 当书库是普通 Mac 文件夹时，对应选项为“从书库文件夹删除并移出书架”：确认后会删除该文件夹中的原文件，并移除书架记录。
- WebDAV 书库的“从 WebDAV 删除并移出书架”会写入新的删除快照（`isRemove = 1`、`deleteDate` 和文件墓碑），并移除本机书架与下载缓存；服务器上已有的书籍对象不会被删除，但旧快照目录会随下一次同步被回收（云端只保留当前快照），被删书籍的内容无法再从历史快照取回。

## WebDAV 书库

WebDAV 不只是进度通道，而是与“书库”同级的完整云端书库，支持**坚果云、Nextcloud、InfiniCLOUD、群晖**以及任意标准 **自定义 WebDAV** 服务。服务器地址只填**账号根目录**，EasyRead 会自己追加所选云端目录。

WebDAV 书库完全免费，不需要授权码、购买或账号。直接从书库栏切换到“WebDAV 书库”，或选择 **书库 → WebDAV 同步设置…** 开始配置。

云端目录有两种：

- **EasyRead（默认）**：数据放在 `EasyRead/` 下，新用户默认使用；目录不存在时首次同步自动创建，不要求手机或已有的极简阅读数据。
- **ZenReader（兼容）**：数据放在 `ZenReader/v1/` 下，这是 iPhone/iPad 上极简阅读使用的目录；只有需要两个 App 共用同一份书架时才选它。目录不存在时首次同步也会创建。

选择会记住，只影响之后的同步。EasyRead 不会移动或删除另一个目录里的文件，来回切换不会丢数据。

EasyRead 读取最新的 `readerzen.json` 快照，下载的书籍保存在 `~/Library/Application Support/IntelReader/ZenReaderBooks`（与“书库”文件夹互相独立）。书籍对象存放在 `objects/books/`，文件名是内容的 SHA-256 加扩展名；快照条目通过 `extraJSON.webdav.path` 指向对象，`fileSize` 保存原始字节数。每次新建快照还会写 `snapshots/<时间戳>/manifest.json`（书籍索引、`readerzen.json` 的精确 SHA-256 与字节数、快照历史），并刷新所选目录根部的 `manifest.json` 指向最新快照；只覆盖这个共享指针，旧快照目录不会被改写（但会在本次提交后被删除，云端只留当前快照）。

设置步骤：

1. 在 EasyRead 书库栏切到“WebDAV 书库”，点右侧齿轮，或选择 **书库 → WebDAV 同步设置…**。
2. 选择服务商。坚果云、Nextcloud、InfiniCLOUD、群晖会显示各自提示；其他服务选“自定义 WebDAV”。
3. 填写**账号根目录**、账号和密码。坚果云、Nextcloud 等服务商要求在网页端生成**应用密码**，不要使用登录密码。保存前可先点“测试连接”。
4. 云端目录保持“EasyRead（默认）”；需要和手机共用时选“ZenReader（兼容）”。点击 **保存配置**，然后使用窗口底部的 **上传到云端 / 从云端下载**，或书库栏的 **上传 / 下载**。设置窗口可用右上角 X 或 Esc 关闭。

“上传 / 下载”分别做什么：

- **上传**：把所选云端目录缺少的本机书籍，以及这台 Mac 上真正读过的阅读进度推送上去；写入新快照前会列出书名、总大小和会更新进度的匹配书籍数量，供你确认。
- **下载**：读取最新快照，下载本机缺少的云端书籍，并在同一次操作里恢复它们的阅读进度；只做增量补充，不需要确认。
- 两者都会新建一份带时间戳和随机后缀的快照目录，绝不覆盖其他设备的快照目录；根 `manifest.json` 用条件 PUT 提交，提交后云端只保留当前这一份快照目录（新建 2 分钟内的除外）。
- 设置里的“自动同步”会在打开 App 或切回前台时自动下载云端新书、上传本机缺少的书籍并交换阅读进度（至少间隔 5 分钟）；下方的“上传到云端 / 从云端下载”用于立即手动同步。

删除 WebDAV 书籍：

- 在 WebDAV 书库右键书籍，选择 **从 WebDAV 删除并移出书架**。App 会写入新快照，将条目设为 `isRemove = 1`、写入 `deleteDate`，并追加一条 `file` 墓碑，然后移除本机书架记录和下载缓存。
- 在手机或其他设备上删除一本书后，这台 Mac 下次同步时会按 `isRemove` 或 `tombstones` 自动移除对应的 WebDAV 书架记录和下载缓存；满足非空与锚定护栏时才清理已消失的缓存镜像。从本机文件夹导入的书（`.local` / `.iCloud`）不会被云端墓碑删掉。
- 云端删书遵守 PROTOCOL.md §4.4：先写入墓碑快照并用条件 PUT 提交根 `manifest.json`，成功后再删除 `objects/` 下没有其他存活条目引用的文件；墓碑提交失败不会删云端文件。其他设备下一次同步后书架里也不再显示这本书。

前提与限制：

- EasyRead 目录为空时会在第一次同步自动初始化；ZenReader 兼容目录若已有手机快照会直接读取，没有快照时 Mac 首次同步会创建一份空的兼容快照。
- 书籍按格式、书名/作者和文件大小匹配；匹配不上的书不会被改动。
- 其他设备需要自行执行一次同步，才能读到 Mac 新建的快照。
- WebDAV 密码只保存在 macOS 钥匙串；除本机测试用的 localhost 外只接受 HTTPS。读取全程静默，不弹系统钥匙串授权窗口。
- PDF 按页码同步；TXT、EPUB 按章节号加章内字符位置同步；MOBI、AZW、AZW3 因内置解析器的章节划分可能与手机不同，位置为近似值。
- 跨端 WebDAV 同步的格式白名单以 `packages/spec/fixtures/sync-formats.json` 为准（共 12 种扩展名，含 Markdown、FB2、CBZ、RTF、DOCX），上传过滤由同步内核中的 core `BookFormats.isPhoneSyncable` 执行。

“书库”就是所选的一个文件夹：可以是 iCloud Drive 中的“极简阅读”，也可以是这台 Mac 上的任意文件夹。点文件夹按钮选择，点“扫描”刷新书籍列表；iCloud Drive 中的文件夹会被扫描并读取，普通 Mac 文件夹则直接引用原文件，不会上传到任何地方。

# EasyRead for Windows

[![Build](https://github.com/KBDZequalsCK/EasyRead/actions/workflows/windows.yml/badge.svg)](https://github.com/KBDZequalsCK/EasyRead/actions/workflows/windows.yml)

A minimal native reading app for Windows, ported from
[EasyRead for Intel Mac](https://github.com/KBDZequalsCK/EasyRead). Same
bookshelf, same reading surface, same format coverage — rebuilt on Electron so
the pagination engine, themes and controls behave the way the Mac build does.

Support this project on 爱发电: <https://ifdian.net/a/easyread>

## Download

Prebuilt binaries live on the
[releases page](https://github.com/KBDZequalsCK/EasyRead/releases/tag/windows-v1.0.1):

- **`EasyRead-1.0.1-Setup.exe`** — NSIS installer, with Start Menu and desktop
  shortcuts and an uninstall entry in 应用和功能
- **`EasyRead-1.0.1-win64-portable.zip`** — portable folder; unzip anywhere,
  run `EasyRead\EasyRead.exe`, and deleting the folder uninstalls it

The installer is **not code-signed**, so the first launch shows a SmartScreen
"unknown publisher" prompt — choose 更多信息 → 仍要运行. Neither build phones
home, and nothing is downloaded at first run.

> 中文使用说明：[docs/使用说明.md](docs/使用说明.md) —— 安装、导入书籍、阅读操作、
> 快捷键、WebDAV 配置、数据备份与常见问题。

## Features

- Import and manage **TXT, Markdown, EPUB, PDF, MOBI, AZW, AZW3, FB2, CBZ, RTF
  and DOCX** — every format is decoded in-process, with no Calibre, no external
  converter and no cloud round-trip
- **Folder library**: scan one folder (anywhere on this PC), remember it, and
  re-scan on demand. Removing a shelf record never touches the file unless you
  explicitly choose "delete file & remove"
- **WebDAV library**: a full peer shelf that talks the same `readerzen.json`
  snapshot format as 极简阅读 (ZenReader) on iPhone/iPad, so books and reading
  positions travel between phone and PC. Works with 坚果云, Nextcloud,
  InfiniCLOUD, Synology and any standards-compliant WebDAV server. The address
  is only asked for when it is actually the user's own (坚果云's is fixed by the
  service and shown read-only)
- Two shelf presentations: **list rows** and a **cover grid** with lazily
  extracted covers. EPUB/MOBI/AZW3/FB2/CBZ/DOCX use the artwork inside the
  file, a **PDF draws its first page** as the cover, and books without artwork
  get a **typographic text cover** built from the opening line of prose
- Reading modes for text books: **continuous scroll**, **left/right paging**
  (real CSS multi-column pagination) and **up/down paging** snapped to block
  boundaries so a line is never cut in half
- Comics (CBZ) get a native **two-page spread** that pairs portrait pages and
  shows landscape pages alone, plus single-page and continuous modes; pages are
  read straight out of the archive on demand
- PDFs open in a **pdf.js** viewer with lazy canvas rendering, an outline-based
  table of contents, and in-document search
- **Table of contents** for every format: real headings for Markdown/EPUB/DOCX,
  chapter-line detection for TXT/RTF, `<title>` sections for FB2, page names for
  CBZ, PDF outlines for PDFs
- **In-book search** with highlighted matches (`Ctrl+F`)
- **Bookmarks and notes** (`Ctrl+D`, `Ctrl+Shift+N`, `Ctrl+Shift+B`), stored per
  book in `%APPDATA%\EasyRead\bookmarks.json`; notes can be edited later and a
  plain bookmark can grow a note
- Typography controls: **A− / A+** (12–32 px) and three themes (日间 / 夜间 /
  护眼). Line height comes from `preferences.json` (`readerLineHeight`, default
  1.82); there is no slider for it yet
- **Immersive reading**: hide the shelf with `Ctrl+Shift+S`; the reading column
  re-flows without losing your place
- **Publisher layout** for EPUB (View → 使用出版方排版) inlines the book's own CSS
  when a publisher's design is worth keeping
- Reading position is stored twice — a rendered-page fraction and a
  **character fraction of the book text** — so changing font size, window size
  or paging mode never loses your place
- Chinese / English interface, switchable from the sidebar footer or the menu
- Drag a book onto the window, or launch EasyRead with a file argument /
  "Open with", and it is imported and opened
- Window size, position and maximised state are remembered

## Behaviour worth knowing

- **Scanning is scoped to the chosen folder.** A book whose file disappeared
  from that folder loses its shelf row, but a book imported from somewhere else
  (Downloads, a USB stick, "Open with") is not part of the scan and stays put.
  Use 清理书架 when you actually want to empty the shelf.
- **Opening a book never rewrites its position.** The reader holds progress
  reporting while it restores the saved spot, because the layout pass that
  precedes the restore briefly reports page 1 — saving that snapshot was what
  used to reset positions to 0 %.
- **The shelf row updates as you read** (no restart needed); the row is patched
  in place instead of re-rendering the shelf, so covers and scroll position stay.
- **Covers are generated once and cached** in `%APPDATA%\EasyRead\Covers`. A PDF
  cover is rasterised by pdf.js at 420 px wide the first time the card scrolls
  into view, then reused — opening the shelf never re-renders it.
- **Text covers skip the heading.** For a novel whose first line is
  `第一章 …`, the cover shows the first line of prose instead, clipped to one
  sentence. The line comes from the rendered page when it is already cached, and
  otherwise from the head of the file.
- **The server address is only editable when it belongs to you.** Providers
  whose endpoint is part of the service (坚果云) lock the field and fill it in;
  Nextcloud / InfiniCLOUD / 群晖 / 自定义 keep it editable, with the expected
  shape shown as a placeholder. Switching providers never wipes a URL you typed.
- **ZenReader compatibility uses the phone app's own folder.** With 坚果云 the
  remote root is `https://dav.jianguoyun.com/dav/ZenReader/v1`; the app's own
  layout is `<server>/EasyRead`. Both are resolved from the *account root*, so a
  pasted `.../ZenReader/v1` is stripped instead of being appended twice. A fresh
  account has no `ZenReader/v1` yet and 坚果云 answers 401 for a PROPFIND on a
  missing path — 测试连接 probes the account root first (a 401 there really is a
  wrong password) and then creates each missing level. The status line shows the
  path that was reached.

## Requirements

Windows 10 or later, 64-bit. No other software is required.

## Build the binaries yourself

The build scripts produce ready-to-use binaries in `outputs/` (not tracked in
Git). `.github/workflows/build.yml` runs the same two scripts on every push and
publishes both as workflow artifacts, so a green run is always downloadable
without building locally:

- `npm run dist` creates `EasyRead-<version>-Setup.exe` — an NSIS installer with
  Start Menu and desktop shortcuts, and an uninstaller in 应用和功能
- `npm run pack` creates `EasyRead/` — a portable folder that can be copied
  anywhere (including a USB stick); double-click `EasyRead.exe`, and deleting
  the folder uninstalls it

Pushing a `v*` tag additionally attaches both files to that GitHub release. The
workflow uses no third-party actions and the release step uploads with the
runner's own `gh` CLI.

Both carry the same app. On first launch, click the folder button at the right
of the library bar and pick the folder that holds your books.

## Build and run

```sh
npm install
npm start
```

Other scripts:

```sh
npm test        # artefact drift checks, then every format/pager/comic/dialog/WebDAV/security suite, UI screenshots, Electron smoke
npm run test:ui # screenshot suite only (writes work/ui-*.png)
npm run icon    # regenerate assets/icon.png and assets/icon.ico from the source art
npm run pack    # portable build in outputs/EasyRead
npm run dist    # NSIS installer in outputs/
```

`assets/icon-source.png` is the macOS app icon (`Resources/AppIcon.png` from the
GitHub repo). `npm run icon` trims its transparent margin, downsamples to every
Windows size and packs the ICO, so both builds carry exactly the same mark as
the Mac release. The fine line-art cannot resolve below ~24 px, so 16 and 20 px
use an ink-only silhouette of the same drawing (white rounded square plus the
book's dark strokes, thresholded) — same mark, still legible in a taskbar.
`node tools/icon-sheet.js` renders a contact sheet of every size on light and
dark backgrounds if you want to check a change.

**The icon is written into `EasyRead.exe`**, so Explorer, the taskbar and the
Start-menu shortcut show the book mark instead of Electron's default atom. That
is done by `tools/stamp-exe.js` (a standalone rcedit) from two places:

- `npm run pack` → `tools/package-app.js` stamps the portable copy
- `npm run dist` → the `afterPack` hook (`tools/after-pack.js`) stamps the
  packaged exe before the installer is produced

`build.win.signAndEditExecutable` stays `false` only because electron-builder's
own resource editor pulls down the winCodeSign bundle, which needs symlink
privileges a normal Windows account does not have. Stamping ourselves keeps the
build working and the icon correct.

`npm run dist` builds in a fresh `%TEMP%\easyread-build-<timestamp>` directory
and copies the installer to `outputs/`. electron-builder has to empty its output
directory before unpacking Electron, and a directory whose `app.asar` was left
behind by an interrupted build can stay locked by Windows; a new path every time
avoids that. If `outputs/win-unpacked` or `outputs/.stage` exist and refuse to
delete, they are such leftovers — remove them after a restart.

The pdf.js build is vendored in `src/reader/vendor` (`pdf.min.mjs`,
`pdf.worker.min.mjs`, `cmaps`, `standard_fonts`); `pdfjs-dist` is deliberately
not an npm runtime dependency so neither the portable build nor NSIS bundles a
second copy. When upgrading pdf.js, replace those vendored files from a matching
upstream pdf.js release.

`npm test` runs `electron . --smoke-test` (via `tools/smoke-test.js`). `--smoke-test`
uses a fresh `mkdtemp` `userData`/`APPDATA`, never touches real user data, skips
the single-instance lock, keeps its window hidden, verifies the sandboxed preload
bridge and IPC bootstrap after `did-finish-load`, prints `EASYREAD_SMOKE_OK` and
exits 0 (or exits 2 on error/30s timeout). Packaged builds never honour
`EASYREAD_DEV` or `--capture`/`--dump-progress`.

## Project layout

- `electron/main.js` — window, native menu, sandboxed window options, IPC
- `electron/protocols.js` — `easyread:` app shell scheme and isolated `easyread-book:` book scheme handlers (path-sandboxed, whitelist CORS, never `*`)
- `electron/security-guards.js` / `electron/nav-rules.js` — permission deny handlers, navigation and sender trust rules
- `electron/preload.js` — sandboxed contextBridge exposing `window.easyread` only in the `easyread:` main frame (never on `easyread-book:`)
- `electron/core-sync-host.js` / `electron/core-transport.js` — the Windows side of the
  shared sync kernel: the shelf bindings, the text models, the page counts and the
  network transport the kernel drives
- `electron/shared-core.cjs` — the shared kernel (`packages/core`) bundled for the main
  process (`node tools/build-shared-core.mjs` regenerates; `--check` runs first in
  `npm test`)
- `electron/store.js` — `library.json`, `preferences.json`, `bookmarks.json`,
  `webdav.json` persistence with atomic writes
- `electron/books.js` — book cache builder (calls `shared-core.cjs` `renderBookBytes` /
  `renderForBridge` for TXT, MD, EPUB, MOBI/AZW/AZW3, FB2, RTF and DOCX, keeping only
  PDF and CBZ page shells local), cover extraction, folder scanning
- `electron/library-scan.js` — the shelf merge rules applied by 扫描
- `electron/zip.js` — random-access ZIP reader used by CBZ pages and cover fallbacks
- `electron/webdav-client.js` — stand-alone WebDAV client (PROPFIND / MKCOL /
  PUT / GET, layouts, account-root probing); no Electron imports, so it can be
  tested against a fake server
- `electron/webdav.js` — encrypted settings, ZenReader snapshot read/write, sync
- `electron/formats/` — platform-only helpers left beside the shared kernel
  - `pdf-pages.js` counts PDF pages for sync without opening the reader
  - `dom.js` loads linkedom through a cached dynamic `import()` so the ESM
    dependency works consistently in Electron's Node runtime (used by
    `electron/text-model-core.js` to build `model.json` from `index.html`)
- `src/index.html` — application shell
- `src/styles/app.css` — shelf and reader chrome
- `src/js/` — shelf, reader, dialogs, icons, i18n
- the paging engine (columns, vertical snap, progress, search highlights) is
  `core.WINDOWS_PAGER_SCRIPT` from `packages/core`, served at `/reader/pager.js`
  by `electron/protocols.js` (no `src/reader/pager.js` copy on disk)
- `src/reader/pdf-viewer.js` — pdf.js viewer
- `src/js/pdf-cover.js` — draws a PDF's first page for the shelf (pdf.js in the
  renderer, result persisted through IPC)
- `src/reader/comic-viewer.js` — CBZ spread/single/scroll viewer
- `src/reader/shell.css` — the reading surface typography
- `src/reader/vendor/` — pdf.js runtime (worker, cmaps, standard fonts)
- `tools/shared-rules/` — generated CJS copies of the `packages/spec` position,
  tombstone and deletion rules. They are test fixtures only and are not part of the
  shipped app (`node tools/sync-shared-rules.mjs` regenerates; `--check` runs first in
  `npm test`)
- `tools/run-tests.mjs` — the `npm test` entry point: it checks the generated
  artefacts, then runs every `tools/*-test.js` suite
- `tools/selftest.js` — builds synthetic books in every format and checks the
  rendered output; run with `node tools/selftest.js`
- `tools/core-formats-test.js` — positive checks for unified core rendering on
  Windows: DOCX `colspan`/`rowspan` tables and text models, TXT `txt-h-N`/`ch-heading`
  markup and cache-version rebuilds, Markdown `task-checkbox` spans and https image
  policy, RTF multi-codepage decoding and `<strong>` bold spans
- `tools/scan-test.js` — the shelf merge rules (what a scan may and may not drop)
- `tools/pager-test.js` — drives the paging engine in a headless window and
  asserts mode switching, position restore, font-size changes and search
- `tools/dialog-test.js` — opens the WebDAV sheet and asserts every control is
  wired, including the close button, Escape and fixed-provider locking
- `tools/webdav-test.js` — fake 坚果云 (401 for missing folders) covering the
  `ZenReader/v1` layout, folder creation, idempotence and password errors
- `tools/chromium.js`, `tools/dom-shim.js` — one entry point for headless DOM
  reads and screenshots. A hidden Electron window is used by default (same
  Chromium as the app, waits for the results node); `EASYREAD_BROWSER=edge`
  switches to headless Edge. `EASYREAD_DEBUG=1` surfaces page script errors.
- `tools/ui-test.js`, `tools/style-probe.js` — render the chrome headlessly for
  layout and theme checks
- `tools/make-icon.js` — renders `assets/icon.png` and `assets/icon.ico`
- `tools/icon-sheet.js` — contact sheet of every icon size on light/dark surfaces
- `tools/stamp-exe.js` — writes the icon and version info into a Windows exe
- `tools/after-pack.js` — electron-builder hook that calls the above
- `tools/build-installer.js` — the `npm run dist` entry point
- `tools/extract-exe-icon.js` — pulls the embedded icon back out of a built exe
- `tools/package-app.js` — portable build in `outputs/EasyRead`
- `tools/unzip.js` — small ZIP extractor (used to install the Electron runtime
  from a mirror when the default download is unavailable)
- `docs/使用说明.md` — the end-user manual (Chinese): install, import, reading,
  shortcuts, WebDAV setup, backups, troubleshooting

## Data locations

| What | Where |
| --- | --- |
| Shelf records | `%APPDATA%\EasyRead\library.json` |
| Preferences | `%APPDATA%\EasyRead\preferences.json` |
| Bookmarks and notes | `%APPDATA%\EasyRead\bookmarks.json` |
| WebDAV settings (password encrypted with the OS keystore) | `%APPDATA%\EasyRead\webdav.json` |
| Rendered book cache | `%APPDATA%\EasyRead\BookCache` |
| Extracted covers | `%APPDATA%\EasyRead\Covers` |
| Books pulled from WebDAV | `%APPDATA%\EasyRead\CloudBooks` |

## Format notes

- **TXT** is decoded by core (UTF-8, UTF-8 BOM, UTF-16, GB18030/GBK via the injected
  `TextDecoder`) and rendered as `<section class="txt-chapter" id="txt-h-N">` with a
  standalone `<h2 class="ch-heading">` heading and `<p>` body blocks, so multi-column
  layout stays fast on 1 MB+ files. Preface sections omit `<h2>`.
- **EPUB** is parsed by core from the ZIP: OPF spine, multi-level nav/NCX TOC
  (`level` starting at 0, `anchorId` pointing at chapter-prefixed `cK-...` element ids
  or `epub-h-N` section ids), chapter-prefixed globally unique inner ids, spine
  links rewritten to `href="#..."` (non-spine links lose `href`), and an optional
  publisher-layout switch that inlines sanitized CSS. Render cache version is 11.
- **Images and links in book pages**: the reader shell CSP allows `img-src 'self'
  easyread: data: blob: https:` while keeping `script-src 'self'` (plus the fixed
  PDF/CBZ boot-script hash). Core keeps `https:` images (and loopback `http://`
  images on `127.0.0.1`/`localhost`/`[::1]`) and strips plain external `http://`
  images; CSS `@import` and remote `url(...)` stay stripped. External links get
  `target="_blank"` and open through the host bridge.
- **MOBI/AZW/AZW3** use a port of the Mac build's decoder: Palm database
  records, PalmDOC and HUFF/CDIC decompression, KF8 skeleton/fragment
  reconstruction, FDST flows and resource images. DRM-protected books are
  refused with a clear message.
- **PDF** is rendered with pdf.js; large documents are paged lazily and released
  from memory when they leave the viewport.
- **CBZ** keeps pages inside the archive; only the central directory is read
  when the book opens.
- **Markdown** renders task lists with `<span class="task-checkbox">` markers
  (no `<input>`), keeps local relative images via the Windows `imageLoader` into
  `assets/`, keeps `https:` images direct, keeps sanitized inline HTML such as
  `<u>`/`<br>`/`<sub>`, and strips `<script>` tags together with their contents
  (code-span `` `<script>` `` stays escaped text).
- **DOCX** renders real `<table>`/`<tr>`/`<td>` tables (`gridSpan` → `colspan`,
  `vMerge` → `rowspan`, `<p>` inside cells) and inline images instead of flattening them.
- **RTF** preserves `\b` + `\'xx` bold runs in `<strong>` and decodes code pages
  including 936/950/932/949/1251 via core `TextCodec.externalDecoder` backed by
  Node's `TextDecoder`.
- **FB2** is parsed as real XML so self-closing `<image/>` elements do not
  swallow the rest of the document.

## EasyRead Pro

The macOS build sells the WebDAV shelf as a one-time ¥8 unlock whose license
codes bind to a Mac host UUID. That binding cannot be reused here, so this
Windows build ships with the WebDAV shelf enabled. If you want to gate it the
same way, the hook is `webdav.publicSettings()` in `electron/webdav.js`.

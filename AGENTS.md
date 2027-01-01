# AGENTS.md

本文件写给在本仓库工作的编码代理（AI agent / 协作者），说明项目架构、协议红线、构建测试入口以及容易踩坑的工程约束。修改本项目前请先读完本文相关章节。

## 1. 项目概览与命名

EasyRead 是一个四端阅读器：支持 TXT / MD / EPUB / PDF / MOBI / AZW / AZW3 / FB2 / RTF / DOCX / CBZ，带 WebDAV 书库与跨端阅读进度同步（兼容「极简阅读 / ZenReader」协议）。

- **品牌统一叫 `EasyRead`**（界面标题、按钮、文档）。但**为了兼容已有用户数据，以下旧标识绝不能直接改名**（改动等于丢用户书库或钥匙串密码）：
  - macOS Bundle ID：`local.codex.intelreader`（`apps/mac/Info.plist`，`CFBundleName` 是 `EasyRead`）；
  - macOS 应用支持目录：`~/Library/Application Support/IntelReader/`（内有 `library.json`、`ZenReaderBooks/`、`BookCache/`、`TextModelCache/`）；
  - macOS 钥匙串 service：`EasyRead.ZenReaderWebDAV.v4`（account `webdav`），另有 `legacyKeychainServices` 兼容旧条目；只走 `KeychainStore` 读写；
  - 本地缓存内部目录名 `ZenBookCache` / `ZenReaderBooks` 保留。
- 云端目录有两个命名空间（namespace）：`easyread`（默认，对应远端 `EasyRead/`）与 `zenreader`（兼容 iPhone 极简阅读的 `ZenReader/v1/`）。切换只影响之后的同步，不搬迁另一目录的数据。
- 各端标识：
  - macOS：`local.codex.intelreader`，版本号在 `apps/mac/Info.plist`；
  - Windows：`appId` 为 `com.easyread.windows`，便携产物 `outputs/EasyRead/EasyRead.exe`；
  - HarmonyOS：`bundleName` 为 `com.kbdz.easyread`（`apps/harmony/AppScope/app.json5`）；
  - Android：`applicationId` / `namespace` 为 `com.kbdz.easyread`，`compileSdk 34`、`targetSdk 34`、`minSdk 24`（**所有 API 26/28+ 调用都必须做 `SDK_INT` 守卫并捕获 `LinkageError`**，例如 `setNavigationBarDividerColor`）。

## 2. 核心原则：四端共享一份内核，不允许四端各写一份业务逻辑

跨端同步、WebDAV 协议、删除/墓碑/进度规则、非 PDF/CBZ 解析与 HTML 消毒、四端阅读器脚本与阅读器 HTML 外壳**都在 `packages/` 单源维护**。修一个跨端行为时，默认改 `packages/core` 或 `packages/spec`，再核对四端桥接层与测试执行器，**不要只在某一端修完就收尾**。

> 前提是这件事**真的**在 `packages/` 里单源维护。现在解析（非 PDF/CBZ 主渲染）、消毒、四端阅读器脚本与文档外壳都已单源；
> **不在单源范围内**的是 PDF 渲染、CBZ 原生按页解码、原生能力适配器（`SyncHost`/`WebDavTransport`/安全存储）与 UI——改之前先看下方两张表与 §2.1。

| 包 | 职责 | 谁在用 |
|---|---|---|
| `packages/core`（`easyread_core`，入口 `Index.ts`） | 解析器（EPUB/TXT/MOBI/AZW/AZW3/FB2/RTF/DOCX/MD，CBZ 元信息/页数）、`HtmlSanitizer`、`wrapReaderHtml`、`DomTextModel`、`LibraryRecovery`、解压安全、`WebDavClient` 与 `WebDavTransport`、`ZenSyncEngine` 与 `SyncHost`、`DeletionRule`、`TombstoneRule`、`SyncRules`、`ReaderScriptBundle.ts`、`MacPagerScript.ts`、`WindowsPagerScript.ts` | 四端全部在运行这份代码（接入方式见下表）；`ReaderScriptBundle.ts` 供 HarmonyOS 与 Android，`MacPagerScript.ts` 供 macOS，`WindowsPagerScript.ts` 供 Windows，源码都在 core 内 |
| `packages/spec` | 唯一协议权威 `PROTOCOL.md` + 黄金测试向量 `fixtures/*.json` + 参考执行器 `run-vectors.mjs` 与参考规则 `*-rule.mjs` | 四端向量执行器与 CI 漂移检查 |
| `packages/design-tokens` | 四套主题色板 `tokens.json` 与生成器 `build.mjs` | 四端主题色 |

四端接入 `packages/core` 的方式（**现状是四端都已接入**，旧文档中「macOS/Windows 各自实现原生内核」的说法已过时）：

| 平台 | 如何执行 `packages/core` | 平台适配点（各端只需维护这层壳） |
|---|---|---|
| HarmonyOS | ArkTS 直接依赖本地 HAR `easyread_core` 源码（`Index.ts`） | `entry/src/main/ets/service/SyncHost.ets`、网络用 NetworkKit 实现 `WebDavTransport`（`WebDavClient.ets`）；`reader/ReaderScript.ts` 只是传平台开关的薄转发 |
| Android | WebView TypeScript 直接 import `easyread_core` | `apps/android/web/src/services/SyncHost.ts`；`ReaderScript.ts` 是薄转发；原生桥 `Native.pdfInfo` / `comicInfo` 提供页数 |
| Windows | `tools/build-shared-core.mjs` 用 esbuild 把 `Index.ts` 打成 CommonJS `electron/shared-core.cjs`（已提交进仓库并打包进 Electron `files`），在 Electron 主进程 `require` | `electron/core-sync-host.js`（`SyncHost`）、`electron/core-transport.js`（`WebDavTransport`）；`electron/webdav.js` 调用 core 引擎 |
| macOS | 系统自带 **JavaScriptCore** 运行 `Index.ts` 的 esbuild IIFE 包（`Contents/Resources/shared-core/core.js`），底座 `Sources/EasyRead/SharedCoreRuntime.swift` | `SharedCoreSyncBridge.swift`（JS 侧 `SyncHost` + transport）由 `ZenReaderSync.swift` 薄封装；`SharedCoreParserBridge.swift` 由 `BookImporter.swift` 薄封装 |

阅读器脚本单源：Harmony 和 Android 的阅读器 JS 统一来自 `packages/core/src/main/ets/reader/ReaderScriptBundle.ts`（`buildReaderScript(options)` 用平台开关参数化差异）。**不要把两端的 `ReaderScript.ts` 再改回两份独立脚本。** 修改阅读器行为后记得检查两端的缓存版本号（Harmony `CACHE_VERSION`、Android `READER_DOCUMENT_VERSION`）是否需要递增。

**四端的阅读器脚本、解析器（非 PDF）、消毒器与阅读器 HTML 外壳现在都单源在 `packages/core`**：

| 端 | 阅读器脚本来源（均在 core 内定义） | 解析器与消毒来源 | 阅读器文档外壳来源 |
|---|---|---|---|
| HarmonyOS / Android | core `reader/ReaderScriptBundle.ts`（`buildReaderScript` 按平台开关参数化） | core 解析器 + core `HtmlSanitizer` | 两端 `ReaderDocument` 薄封装，内部调 core `wrapReaderHtml`（`ReaderDocumentShell.ts`） |
| macOS | core `reader/MacPagerScript.ts`（`buildMacPagerScript`），经 JSC `bridge.js` 的 `__macBuildPagerScript` → `SharedCoreParserBridge.macPagerScript(...)` 返回 Swift 注入 WKWebView | 非 PDF/CBZ 走 core（`SharedCoreParserBridge` / `renderForBridge`）；消毒与包装由 JSC `bridge.js` 的 `__macWrapReaderDocument`（core `HtmlSanitizer` + `wrapReaderHtml` + macOS CSP 模板）完成 | `ReaderDocumentBuilder`（薄桥封装，`ReaderCoreBridge.swift`） |
| Windows | core `reader/WindowsPagerScript.ts`（`WINDOWS_PAGER_SCRIPT`），由 `electron/protocols.js` 在 `/reader/pager.js` 直接返回，磁盘上已无 `src/reader/pager.js` | TXT/MD/EPUB/MOBI/FB2/RTF/DOCX 走 `books.js` 调 core `renderBookBytes`；core 内部已消毒；文本模型用 core `DomTextModel.ts`（`modelFromDomRoot`） | `books.js` 的 `readerShell`（Windows 自有排版 CSS 外壳，非业务规则） |

### 2.1 共用一份代码：收敛现状与保留边界

目标形态与 YepMusicPlayer 一致：**一份业务逻辑核心（`packages/core`）+ 四个平台薄壳**。到目前这一轮收敛完成，四端的生产同步、解析（非 PDF/CBZ）、消毒、阅读器脚本与阅读器文档外壳/模板已统一在 `packages/core`。

**仍然保留各端自有实现的部分（属于平台壳能力，不是业务规则副本）**：
- **PDF 渲染与页数**（mac PDFKit、Windows pdf.js、Android PdfService / PDFium）与 **CBZ 漫画按页流式读取**（mac 原生 `ZipArchive.swift`/`ComicRenderer`、Android `ComicService`）——这些依赖原生解码/渲染器，通过 `pageCountOfFile`/`pdfPageCountOf` 提供页数给 core 做进度换算；
- **原生能力适配器**：`SyncHost`（书库落盘、页数/文本模型接口）与 `WebDavTransport`（各端网络栈）；macOS JSC 桥（`SharedCoreRuntime`/`SharedCoreParserBridge`/`SharedCoreSyncBridge`/`ReaderCoreBridge` 与 `bridge.js`）及 `SharedCorePathPolicy` 路径闸门；Windows 的 `core-sync-host.js`/`core-transport.js` 与 IPC/协议层；
- **系统安全存储**（Keychain / Keystore / Asset Store / `safeStorage`）与**各端 UI 框架**（AppKit/SwiftUI、Electron DOM、ArkUI）；
- **本地书库/书签/设置的 JSON 文件读写壳**（`LibraryFileStore.swift` 等）——其中损坏恢复的纯决策规则已下沉到 core `storage/LibraryRecovery.ts`（Harmony/Android 直接共用）。

**macOS 的测试参考副本（不进 App）**：`apps/mac/tests/support/*.swift`（`DeletionRule.swift` 含 `TombstoneRule`、`CanonicalJSON.swift`、`ZenSnapshotRules.swift`、`WebDavPathRule.swift`、`ZenSyncPolicy.swift`、`ZenPositionRules.swift`、`ZenTextModelStore.swift`）是**仅供 Swift 向量/策略测试编译的参考副本**，放在 `tests/support/` 是因为 `build.sh` 只 glob `Sources/EasyRead/*.swift`（因此绝不会打进 App 二进制）。生产路径的删除/墓碑/进度/规范序列化/路径白名单**全部走 JSC 里的 core 实现**。

**阅读器脚本模型的说明**：core `reader/` 下现在有三个导出脚本：`ReaderScriptBundle.ts`（Harmony/Android 的窗口化/手势阅读器）、`MacPagerScript.ts`（macOS 的分页滚动阅读器）、`WindowsPagerScript.ts`（Windows 的分页阅读器）。三者的**源码都集中在 `packages/core`**（不再散落在 Swift 字符串或 `apps/*/src/reader/` 下），但三者内部的分页算法仍按各自交互模型实现，尚未合并成同一套分页引擎。若以后想进一步合成「一个脚本 + `model` 开关」，属于阅读器交互层的重构，需要先补各端翻页/进度一致性的自动化对比测试再做。

**新代码铁律**：任何跨端业务规则（删除、墓碑、进度换算、文本索引模型、消毒、编码、书库恢复、格式白名单）一律进 `packages/core`（或 `packages/spec` 参考实现 + core 同步），平台目录下**禁止再新增协议/解析/消毒规则的独立实现**。

## 3. 仓库目录速查

```
packages/
  core/                  # TS 共享内核（Index.ts、tests/*.test.mjs、run-tests.mjs）
  spec/                  # PROTOCOL.md、fixtures/、run-vectors.mjs、build-*.mjs、*-rule.mjs
  design-tokens/         # tokens.json、build.mjs
apps/
  mac/                   # AppKit + WKWebView + PDFKit + JavaScriptCore（Swift，无 Xcode 工程，纯 swiftc 构建）
    Sources/EasyRead/*.swift   # build.sh 按字典序自动 glob 编译，新增文件无需改 build.sh 源列表
    tests/                     # 向量/策略/安全测试 + JSC 底座/解析桥/同步桥测试
    tools/                     # build-core-bundle.mjs、shared-core/{bridge.js,polyfills.js}、SHARED_CORE_BRIDGE.md
    Contents/Resources/shared-core/  # 提交进仓库的预构建 bundle（CI/离线 build.sh 兜底与 --check 对比对象）
  windows/               # Electron（主进程 electron/、渲染端 src/、测试脚本 tools/*-test.js）
  harmony/               # ArkTS 工程（entry/src/main/ets/、tests/*.test.mjs）
  android/               # Kotlin 壳（app/src/main/）+ Web 前端（web/，tsc + esbuild）
scripts/
  verify-all.mjs         # 本地跨端全量验收总入口（封装了 DevEco / JDK17 / Android SDK 路径）
  harmony-signing.mjs    # Harmony 签名配置纯函数与测试
  privacy-tools.test.mjs # 隐私政策生成脚本的 node --test 自测
docs/
  privacy-policy.md      # 隐私政策源文件；build-privacy-page.mjs / build-privacy-resources.mjs 生成网页与四端内置文件
```

**由脚本生成、禁止手改的文件**（手改会被 CI `--check` 或 diff 检查拦下）：

- `packages/core` 产物：`apps/windows/electron/shared-core.cjs`、`apps/mac/Contents/Resources/shared-core/{core.js,manifest.json,bridge.js,polyfills.js}`（分别用 `node apps/windows/tools/build-shared-core.mjs` 和 `node apps/mac/tools/build-core-bundle.mjs` 重打）；
- 设计令牌生成物：`packages/design-tokens/build.mjs` 生成的 `ThemeTokens.generated.ts`（Android）、`ThemeTokens.generated.ets`（Harmony）、`DesignTokens.generated.swift`（mac）与各端 `tokens.css`；
- Windows 测试对照用共享规则 `apps/windows/tools/shared-rules/`（其中 `position-rules.cjs` / `tombstone-rules.cjs` / `deletion-rules.cjs` 由 `node apps/windows/tools/sync-shared-rules.mjs` 从 `packages/spec/{position,tombstone,deletion}-rule.mjs` 生成，`--check` 检查漂移；同名 `.js` 是引用对应 `.cjs` 的小入口，`zen-json.js` 是测试用手写参考序列化器）。**它们仅供 `apps/windows/tools/*-test.js` 做参考对照**：不被 `electron/` 生产代码引用，也不在 `package.json` `build.files` 打包范围内；旧 `electron/position-rules.js` / `tombstone-rules.js` / `deletion-rules.js` 转发壳已删除，生产全部走 core `shared-core.cjs`；
- 隐私政策生成物（源 `docs/privacy-policy.md`，跑 `node docs/build-privacy-page.mjs && node docs/build-privacy-resources.mjs`）；只做只读漂移检查用 `node docs/build-privacy-page.mjs --check`（只查网页）与 `node docs/build-privacy-resources.mjs --check`（查网页 + 四端应用内文件），两者都**不写文件**，不一致时打印逐行差异并以非 0 退出；
- 向量生成物：`packages/spec/fixtures/position-semantics.json` 与 `tombstone-semantics.json` 由 `build-vectors.mjs` 生成，`snapshot-names.json` 与 `sync-formats.json` 由 `build-contract-vectors.mjs` 生成（`packages/spec` 下 `npm run build` 一次全跑）。`deletion-semantics.json` 等是手写的规范用例文件，由参考执行器与各端执行器对照参考实现执行校验。`sync-formats.json` 对应 core `BookFormats.SYNCABLE_EXTENSIONS`（12 个扩展名、11 种格式，`md`/`markdown` 都映射 `MD`），四端同步上传与下载都用它过滤；`BookFormats.isPhoneSyncable` 是历史命名，实现已等同 `isSyncable`（同样按 `SYNCABLE_EXTENSIONS`），不要再按名字理解成「手机端只同步部分格式」。

## 4. 协议与安全红线（不可为了「通过测试」而放宽）

细节以 [`packages/spec/PROTOCOL.md`](packages/spec/PROTOCOL.md) 为准。改动协议必须：改规范 → 改 `packages/spec` 参考实现与向量 → 让 `packages/core`、mac Swift 向量执行器、Windows vendored 规则执行器、Harmony/Android 测试**全部变绿**。

必须遵守的不变量：

1. **删云端书顺序**：先写 `isRemove=1` 墓碑条目到快照、`mergeTombstones` 合入 `tombstones`、通过 `If-Match`（根 404 用 `If-None-Match: *`）条件 PUT 提交根 `manifest.json`（收到 412 走 `rebaseFiles` + `mergeTombstones` 三方合并，最多 4 次，先 rebase 再上传快照正文保证 `dataSha256` 一致）；**只有快照已落盘并被根清单引用后，才 DELETE `objects/` 下的 blob**。发布失败绝不删文件。详见 PROTOCOL.md §4.4。
2. **删除与匹配只用硬标识**：本地书架移除与云端删条目只按 `objectID` 精确匹配（`SyncRules.matchByObjectID`），**严禁用标题/大小模糊匹配删书或删云端 blob**。无 `objectID` 时 `deleteCloudBook` 只匹配同样无 `objectID` 的条目；有 `objectID` 但 `files` 里已没有该条目时，仍写墓碑并发布快照。无锚定保护时，空快照或外来布局快照绝不能清空本机书架（`tombstones` / 显式 `isRemove=1` 精确删除与 vanished sweep 锚定护栏区分开）。
3. **DELETE 路径白名单**：只允许 `objects/<集合>/<叶子文件>` 形状（叶子文件不能是空、`.`、`..`、不能带 `/` 子路径或尾部 `/`、不能含 `\`、`%`、控制字符）；**中文/Unicode 文件名是合法文件名，允许删**。绝不 DELETE 集合目录。快照目录删除走独立的严格快照名正则 `deleteSnapshotCollection`。
   **云端只保留当前快照目录**：根 `manifest.json` 条件提交成功后，core `ZenSyncEngine.runSnapshotGc` best-effort 删除除当前快照外的全部合法快照目录（`WebDavClient.pruneSnapshots`）；保护集合 = 本轮刚提交的快照 + **重新读一次根清单后它所指向的快照**（另一台设备可能抢先提交），读不到根清单就不删任何东西；**新建 2 分钟内的快照目录不删**（另一台设备可能正在发布它）。根清单的 `snapshots` 数组因此只保留当前快照一条引用。**快照目录的年龄以服务器 `getlastmodified` 为准，不看目录名里的时间戳**——别的客户端（极简阅读手机端）用本地时区命名快照目录，名字解析出来比真实时钟快几小时甚至落在未来，拿它当年龄会让快照永远删不掉。
4. **云端残留清理分两层**（core `DeletionRule` + `ZenSyncEngine`）：
   - 第 1 层 `orphanBlobPaths`（**无年龄门槛**）：针对服务器已提交的快照 `files`，清理只被 `isRemove != 0` 引用、无活引用的文件（立即清理）；
   - 第 2 层 `staleUnreferencedObjectPaths`（**目录级深度清理 + 7 天门槛**）：清理 `objects/books/` 下只删非目录、过白名单、无任何活记录引用、服务器 `getlastmodified` 距今 **满 7 天（`>=` 边界）** 且修改时间存在可解析的叶子文件；无修改时间或修改时间 `<=0` 一律不删（保护正在上传中的新文件）；
   - **触发时机**：普通 `sync()` 末尾**只自动跑第 1 层**（第 2 层要全量列出 `objects/books/` 且是目录级删除，不放进每轮同步）；第 2 层只在**手动入口 `ZenSyncEngine.cleanupOrphanBlobs()`** 运行。`SyncResult.orphanBlobsRemoved` 在自动同步里=第 1 层删除数，在手动入口=两层之和（只有 HTTP 204/200 才算删成功，404 不算）。
   - **活引用保护（第 2 层不会删活书的关键）**：`staleUnreferencedObjectPaths` 的活引用集来自**三源并集**——记录里的 `extraJSON.webdav.path`、由 `webdav.sha256`+`fileType` 推导出的 `objects/books/<sha>.<ext>`、以及顶层 `manifest.json` 的 `books[].remotePath`；比较统一**忽略大小写**（兼容大小写不敏感的 WebDAV）。**既无 path 又无 sha 的活条目无法判定归属 → 第 2 层一个都不删**。第 1 层因候选只来自删除条目显式点名的文件，不适用该全局保留规则，已在 PROTOCOL 写明差异。
   - 四端的「清理残留文件」手动入口调的是 `ZenSyncEngine.cleanupOrphanBlobs()`（第一层从最新快照算，第二层从目录列表算 + 读根清单 remotePath）。手动入口：macOS「WebDAV 同步」弹窗「清理残留文件」按钮与菜单「书库 → 清理云端残留文件…」；Windows WebDAV 弹窗 `#wdCleanup`「清理残留文件」；Harmony 同步面板与 Android 同步弹窗「维护云端空间」下的「清理残留文件」。
5. **快照读侧严格校验**：优先读根 `manifest.json.dataPath`；manifest 带非空 `dataSha256`/`dataSize` 时按去掉顶层 `createdAt` 后的规范载荷重算校验，不符或 JSON 非法/缺 `files` 数组**直接报错停止同步**，绝不回退成「空快照」覆盖云端。
   **规范序列化以文档写下的数字为准**（core `JsonCodec.canonical`，PROTOCOL.md §3.1 单源）：解析十进制字符串时**必须保留数字的原始文本**——个别运行时（HarmonyOS 的 ArkTS）把字符串转 double 会差一个 ulp，同一份正文会在两端算出不同摘要；规范化时以原文为准（V8/JSC 上是 no-op，规范形式逐字节不变）。改这一层等于改协议，四端与 `packages/spec` 参考实现要一起变。根清单存在但缺 `dataPath` 时**报错**；仅根清单 404 或 `dataPath` 404 才回退列目录——候选是**全部合法快照名**按名字时间戳排序（不截断为前 12 个），按正文 `createdAt` 最大选最新且仍须通过哈希校验。`mergeTombstones` 对非 `file` 记录按内容去重，禁止每次发布重复追加造成膨胀。
6. **进度语义与量纲**：文本 `progress`/`textProgress` 是 **0–1 小数**，线上 `entry.progress` 字符串是 **0–100 百分比字符串**（`shownPercent` 0–1 ↔ `percent` 0–100），`locatorText` 是定位句原文（`readText`）。冲突决策：双向（`mode='sync'`）按 `updatedAt` 谁新听谁（允许回退到 0%）；`mode='upload'` 本机读过的书强制 push 覆盖云端；`mode='download'` 强制 pull 云端进度覆盖本机。PDF/CBZ 用页码（`readPage`），页数取本机 `pageCountOfFile` / `pdfPageCountOf`，PDF/CBZ 的 `percent` 是原生页码百分比、**不能被书架 `shownPercent` 覆盖**。**页数未知时宁可不写进度**：`SyncRules.positionPayload` 在 PDF/CBZ 的 `pageCount <= 1` 时直接返回 `null`，该书这一轮**不产生任何进度 payload**（不写 `progress`/`readPage`），避免用假页码污染云端；文本书在 `model === null`（拿不到文本模型）时同样返回 `null`。
7. **网络与凭据安全**：
   - WebDAV 请求相对路径生产上统一走 core `WebDavUrl.ts` 的 `isSafeRelativePath`（由 core `WebDavClient.ts` 调用；`tests/support/` 里的 Swift `WebDavPathRule` 仅为测试参考副本）（拒绝 `..`、反斜杠、控制字符）；禁止把 Basic Auth 头发往非 WebDAV 服务器根下的外部绝对 URL（`webdav-client` / `core-transport` 都有同源与降级守卫）。
   - 401 必须带 HTTP status（不要靠匹配中文错误文案判断）。
   - **阅读器图片与内联 HTML 的安全边界（core 统一规则，不要回退）**：`HtmlSanitizer.safeUrl` 的 `image` 分支允许 `https:` 与**仅本机回环**的 `http://127.0.0.1`/`localhost`/`[::1]` 图片，普通外部 `http:`、`file:`、`data:image/svg+xml`、协议相对 `//` 与 CSS 远程 `url(...)` 继续拒绝；对应四端阅读器 CSP 的 `img-src` 都含 `https:`，但 `connect-src` 保持 `'none'`、`script-src` 保持 nonce/hash 白名单、`frame-src/object-src/base-uri` 保持 `'none'`（图片可加载不代表脚本能执行或外发数据）。Markdown 原始内联标签交给最终 `HtmlSanitizer.sanitizeBody` 统一消毒，不要改回纯文本转义（否则 `<u>`/`<br>` 又会变成字面文本）或放开 `<input>`（任务列表用 `<span class="task-checkbox">` 标记）。
   - **密码只存系统安全存储**（mac Keychain、Android Keystore 加密、Harmony 安全存储、Windows 本机存储），日志里禁止打印密码/Authorization 头。macOS 的 JSC 同步中密码只驻留在内存配置对象里，JS `SyncHost.saveSyncSettings` 是 **no-op**，绝不把密码写进 JS 侧 settings 文件。
8. **同步引擎的轮次、模式与严格模式**：
   - **mode 取值白名单（强制校验）**：`sync` / `both` / `auto`（三者等价，都是双向）、`upload`、`download`。`ZenSyncEngine` 在入口校验，**未知值直接抛 `WebDavError('未知的同步模式…')`**（不再静默退化成双向同步）。要新增模式必须同时改 core 校验与四端调用点。
   - **取消按操作类型隔离**：同步用 `cancelled`（sync 轮次），手动清理用独立的 `cleanupCancelled`（`ZenSyncEngine` 内部按 `operation` 区分），清理不再读取 sync 的取消标志；`cancel()` 取消**当前活跃操作**（清理也会设置自己的 `activeClient`，因此手动清理现在**可以被取消**）。取消一轮清理后，下一次清理会重置 `cleanupCancelled`，不受影响。Android 侧另有一层 `syncRunToken` 轮次号防过期回调写回。
   - **ETag 严格模式 `requireEtag`**：`ZenSyncEngine.requireEtag` 与 `WebDavClient.requireEtag` 默认 `false`；置 `true` 后，根 `manifest.json` 返回 200 却没有 ETag 时**在写任何快照文件之前就抛错中止**。目前四端都未开启（保持默认降级 + `manifestWarning`），若要开启需评估不支持 ETag 的服务端兼容性。
9. **锚定护栏只认 objectID 硬锚定（无 objectID 不清扫）**：云端条目从快照里消失（vanished sweep）时，本机这本书必须能在快照里找到**精确 `objectID` 匹配**（`SyncRules.matchByObjectID`）才算锚定；**`objectID` 为空的老记录直接不参与 vanished 清扫**（宁可保留也不冒险清架），绝不用标题/大小模糊匹配当锚定或删除依据。
10. **Android 原生桥的 token 覆盖**：`apps/android/app/src/main/java/com/kbdz/easyread/Bridge.java` 里**每一个** `@JavascriptInterface` 方法的首参都必须是桥 token，由 `apps/android/app/src/test/java/com/kbdz/easyread/BridgeSecurityTest.java` 用反射强制检查（`everyJavascriptInterfaceMethodTakesTokenFirstAndNamesAreUnique`）。**新增或改名任何 `@JavascriptInterface` 方法都要同步改这个测试**，否则 JVM 单测会红；非 `@JavascriptInterface` 的辅助方法（`tokenValue`、`isValidToken`、`shutdown` 等）不允许暴露给 WebView。

## 5. macOS 专项架构与陷阱（改动 mac 前必读）

### 5.1 同步与解析桥接分层

- `SharedCoreRuntime.swift`：内部一条串行 `DispatchQueue` 独占 `JSContext`，`callJS` 同步阻塞调用线程直到 Promise settle；主线程调用需走后台队列或 `callJSAsync`（完成回调默认派回主线程）。JS 资源查找顺序见 `tools/SHARED_CORE_BRIDGE.md`：测试用环境变量 `EASYREAD_SHARED_CORE_PATH` 或显式 `scriptDirectory`；App 内为 `Bundle.main.resourceURL/shared-core`。
- `SharedCoreSyncBridge.swift`：每次同步在 JS 内建一个独立工作书架 `state.shelf`（`SyncBook` 数组）与 `engine` 实例，`main.swift` 把结果取回后在**主线程**按 **先 `importZenBooks` → 再 `applyZenUpdates` → 后 `applyZenRemovals`** 应用到 `LibraryStore`（顺序不能换，先移除会把刚下载未入库的文件当孤儿清掉）。`applyZenRemovals` 只删 `ZenBookCache` 里的镜像文件。上传/下载书籍走原生 HTTP op 的 `bodyFilePath` / `destFilePath`，传输层用 `HTTP 599` 与 `skippedUploadMarker` 拦截被单向开关禁用的书籍文件传输（引擎把拦截当单本失败记入 `failures` 但不中止位置快照发布，`filteredFailures` 再把这些预期条目滤掉；`sha256File` 在 `denyUploads` 时拒绝，它只被 `uploadMissingBooks` 调用）。
- `SharedCoreParserBridge.swift` + `BookImporter.swift`：
  - 非 PDF 文本/书籍格式（EPUB / MOBI / AZW / AZW3 / TXT / MD / FB2 / RTF / DOCX）走 core 解析器；**PDF 保持原生 PDFKit、CBZ 保持原生漫画阅读器**（`ComicReaderView` / `cbzHTML`）。iCloud 目录形式的 EPUB 文件夹先打包成临时 ZIP 再交给 core。GB18030/Big5/Shift-JIS 解码通过 native op `decodeText`（CoreFoundation 编码转换）做 `TextCodec.externalDecoder`。
  - 渲染出的 HTML 外层 `<main class="page ...">` 在 sanitizer 之外拼接（core `ALLOWED_TAGS` 不含 `<main>`，不能对外层整段消毒），内层正文与整篇文档经 JSC `bridge.js` 的 `__macWrapReaderDocument`（`ReaderDocumentBuilder` 桥接：core `HtmlSanitizer` + `wrapReaderHtml` + macOS 严格 nonce CSP）包装。主题与字号切换通过 `webReaderStyleScript` 在 WKWebView 里实时改 CSS，因此 `cachedReaderHTML` 缓存键按 `contentCacheVersion("9")|路径|大小|mtime(|pub)`，不按主题/字号区分；`storeReaderHTML` 把工作目录 move 进 `~/Library/Application Support/IntelReader/BookCache/<hash>`（上限 40 项）并清理旧缓存。阅读器脚本本身来自 core `MacPagerScript.ts`（`SharedCoreParserBridge.macPagerScript(...)`），Swift 源码中不再有脚本字面量。
  - 目录用 `BookImporter.coreChapters(for:)` 读取随缓存持久化的 `chapters.json`（core 的 `chapters` 的 `anchorId` 对应 core HTML 里的 `id="epub-h-*"`，按 `level` 组树），缺失时才回退旧 `ZenReaderSync.chapters(for:)`（PDF/CBZ 直接走旧逻辑）。
  - 文件不存在时在入口抛 `ReaderError.missingFile(isCloudCopy:)`（提示「点同步下载」），JS 解析抛错映射为 `CoreParserError.parseFailed`（首行可读中文错误）再映射为各格式原有错误，**不要把解析失败误报成文件缺失或运行时不可用**。
- **native op 路径闸门**（`SharedCorePathPolicy.swift`）：JS 侧所有 native op 的文件读写与 HTTP 请求都要过闸门——
  `readFileBase64` / `readFileText` / `fileExists` / `fileSize` / `sha256File` 走 `pathPolicy.allowsRead(path)`，
  `writeFileBase64` / `writeFileText` / `mkdir` / `deleteFile` 走 `allowsWrite(path)`，
  `httpRequest` 的 URL 走 `allowsHTTP(url)`（只允许 http/https，且主机必须在本次调用的 `httpHosts` 里）。
  闸门有两条放行路径：**常驻根目录**（`readRoots` / `writeRoots`，默认是 `~/Library/Application Support/IntelReader`
  与临时目录）与**本次调用的临时 scope**（`SharedCorePathScope(readPaths:writePaths:httpHosts:)`，解析时只允许读源文件、
  写 reader workspace；同步时只允许访问账号配置的 WebDAV 主机）。**调用 core 时必须传 `scope:`**，否则该操作会被闸门拒绝；
  新增 native op 时**必须**补上对应的 `allowsRead` / `allowsWrite` / `allowsHTTP` 判定，不要直接放行。

### 5.2 Swift 5.8 + JavaScriptCore 的硬坑（本项目实测踩过）

1. **跨调用字典失效**：在本机 Swift 5.8 优化器下，`callJS` 返回的 `[String: Any]` **绝不能跨过下一次 `callJS` / `evaluate` 再读字段**（会崩溃或读出空值）。**统一约定：JS 入口函数一律 `return JSON.stringify(...)` 返回 `String`**，Swift 拿到 `String` 后立刻 `JSONDecoder` 解码成 `Codable` 结构体（或 `JSONSerialization` 当场取成 `let` 常量）。传配置给 JS 也是传 JSON 字符串。
2. **禁止在 native handler 里重入运行时**：`registerNativeHandler` 闭包跑在 JS 线程上，里面**绝不能再调 `runtime.callJS` / `evaluate` / `evaluateJSON`**（运行时会抛 `reentrantCall`）。native handler 只做纯本地操作（读写文件、CryptoKit SHA-256、PDFKit 页数、`DispatchQueue.main.async` 派发 UI 进度）。`textModelOf` 必须在 JS 侧调 core 解析器实现并按 `path|size|mtime` 在**单次同步内**缓存，**同步结束（无论成功失败）必须清空 `textModelCache`**（`TextModel` 含全书文本字符串，长期缓存会吃掉大量 JSC 堆内存）。
3. **辅助操作不要抢占同步状态**：`cleanupOrphanBlobs` / `testConnection` / `plan` 调用 `prepare(progress: nil)` 时**不能**重置 `cancelled` 或清空 `progressSink`（只有 `sync` 拥有进度回调与取消标志）。`state` 是每次调用局部创建的，只有 bridge 单例上的原生取消标志/进度 sink 是共享的。
4. **构建资源同步**：改了 `packages/core` 或 `apps/mac/tools/shared-core/*.js` 后，必须运行 `node apps/mac/tools/build-core-bundle.mjs` 更新已提交的 `apps/mac/Contents/Resources/shared-core`（默认输出目录就是它），并确保 `node apps/mac/tools/build-core-bundle.mjs --check` 与 Windows `node apps/windows/tools/build-shared-core.mjs --check` 都通过。
5. **两个打包脚本都固定了 `absWorkingDir: repoRoot`**：不要删掉这一行！否则在仓库根目录和子目录运行生成的 bundle 内模块注释相对路径不同、字节不同，`--check` 会在不同 cwd 下误报漂移。
6. **App 内嵌的预提交 `Contents/Resources/shared-core` 目录就在源码树 `apps/mac/Contents/` 下**：这是有意的路径（`SharedCoreRuntime` 的 fallback 查找项与 CI 检查都指向它），不要当成 App 构建产物删掉。

### 5.3 macOS 构建、签名与「替身」

- `./build.sh`（`apps/mac` 下）：`ARCH=universal`（默认，`x86_64` + `arm64` 后 `lipo`）、`ARCH=x86_64`、`ARCH=arm64`。自动 glob `Sources/EasyRead/*.swift` 全部编译，链接 `-framework AppKit -framework PDFKit -framework WebKit -framework JavaScriptCore`（目标 macOS 12.0+，`-O`）。链接的 framework 顺序/依赖别漏掉 `JavaScriptCore`。
- 构建先跑 `node tools/build-core-bundle.mjs --out <App>/Contents/Resources/shared-core`；CI 或离线机器没有 esbuild 时退回源码树里 `Contents/Resources/shared-core/*.js` 的预构建副本（所以预构建副本必须随 `packages/core` 一起更新并提交）。
- 签名：默认 ad-hoc（`codesign --sign - --timestamp=none`）全架构签名；设 `CODESIGN_IDENTITY="Developer ID Application: ..."` 时用 hardened runtime + timestamp。`KeychainStore` 对 ad-hoc 开发构建用开放 ACL（ad-hoc cdhash 每次构建都变），正式 Developer ID 用受限 ACL。
- `./package-dmg.sh` 产出 `outputs/EasyRead-Mac-Universal.dmg`；跑完 `codesign --verify --strict outputs/EasyRead.app`。
- **构建半成品零容忍（用户明确要求）**：任何构建或打包中途被终止、被 kill、超时或失败的，一律**立即直接清理**产生的所有半成品——`apps/mac/build/` 暂存目录、`outputs/` 里未完成签名或校验的 `.app`、半截 `.dmg`、临时 `easyread-dmg.*` / `.tmp` 包等——**绝不留存半成品，更不允许拿半路生成的 staging 目录手动补几步包装充当正式构建交付**。发现残留直接删掉，然后从头完整重跑 `./build.sh` 与 `./package-dmg.sh`。`build.sh` 与 `package-dmg.sh` 已内置 `EXIT`/`INT`/`TERM` trap：正常成功标志未置位时退出会自动删除 `build/` 暂存目录、半生成的 `outputs/EasyRead.app` 和未完成的 DMG。
- **用户的替身指向**：`/Applications/EasyRead.app` 是一个 macOS 替身文件（约 1KB，不是 App 目录），解析后指向 `/Users/kbdz/Documents/EasyRead/apps/mac/outputs/EasyRead.app`。`./build.sh` 原地替换该目录后，**正在运行的 EasyRead 进程仍运行内存里的旧二进制，必须 `⌘Q` 退出重开才生效**。不要擅自去 kill 用户正在运行的 App 进程，告知用户重开即可。

## 6. 主题与设计令牌

- 唯一色板来源：`packages/design-tokens/tokens.json`。四套主题 key 固定为 `paper` / `sepia` / `green` / `night`（当前定稿：纸白=暖白纸面方案 B、米黄=淡奶黄、浅绿与夜间为用户认可版本；修改配色先征得用户同意）。
- 改色板后运行 `node packages/design-tokens/build.mjs` 生成四端令牌文件（`--check` 做漂移检查）。`ReaderTheme.swift` 里的 `applyAccentPill` 用 `accent` 做背景、`accentFg` 做文字/对比色（各主题的 `accentFg` 已按对比度配好）。
- macOS 整窗跟随主题（侧栏、书库卡片、工具栏、分割线、设置窗口、阅读区），工具栏主题按钮弹下拉菜单选择（另有「下一个主题」，菜单「显示 → 阅读主题」与 `⌥⌘T`）。Windows 主题按钮也是下拉菜单（`Ctrl+Shift+D` 轮换）。
- 兼容迁移：Windows 旧 `light`/`dark` 映射到 `paper`/`night`；macOS 旧 `ReaderDarkMode` 布尔值只在未存 `ReaderTheme` 时读一次迁移。
- 侧栏按钮与同步弹窗按钮规则（实测屏幕合成陷阱）：侧栏「上传 / 下载 / 双向同步 / 清理 / 导入 / 扫描」与 `layoutButton` 一样用原生 `.rounded` + `controlSize = .small`，`heightAnchor` 绑定 `layoutButton.heightAnchor`。**在 macOS 13 上，给 `.rounded` 原生 `NSButton` 显式设置 `bezelColor`（如 `bezelColor = card(theme)`）会在屏幕真实 CoreLayer 合成时画成灰底浅字按钮，但在离线 `cacheDisplay` 截图里却是白底（极容易误判）**，所以这些按钮一律保持 `bezelColor = nil`（不设置/设回 nil）并且不要调 `setButtonType`。设置弹窗「双向 / 上传到云端 / 从云端下载」三个按钮统一用 `.rounded` + `font 12.5 medium` + 左图标 `imageLeading` + `height 30` / `width >= 136`，不要加自绘 `layer.backgroundColor` / `attributedTitle` 填充样式。**验证按钮真实颜色/样式必须用屏幕截屏（`screencapture` 或屏幕合成截图），不能只用 `cacheDisplay`**。改这类按钮宽度时先跑截图确认文字不贴边、不截断。

## 7. 本机测试安全红线（极其重要，之前出过真实事故）

1. **绝不在自动化测试里启动 `apps/mac/outputs/EasyRead.app`（或 `open` 它）**：启动会读用户真实 `~/Library/Application Support/IntelReader/library.json`、访问钥匙串并按设置触发真实 WebDAV 同步。
2. **绝不让测试中的 `LibraryStore` 使用默认路径或默认缓存目录**：默认 `fileURL` 指向真实 `library.json`；`LibraryStore(fileURL: cacheDir...)` 若缓存目录指向真实 `ZenReaderBooks`，`cleanupOrphanedFiles` 曾把用户真实云端缓存书删光（表现为书「打不开/已损坏」）。测试一律：
   - 用 `mktemp -d` 建临时目录，`LibraryStore(fileURL: tmpDir.appendingPathComponent("library.json"))`（这样默认 `cacheDirectory` 会自动落在该临时目录旁的 `ZenReaderBooks`）；或显式传测试专用 `cacheDirectory`；
   - 测试脚本开头 `trap` 清理临时目录（包含后台假服务器 PID）。
3. **不要在测试里调钥匙串写接口或 `requirePassword()`**：测同步用 `SharedCoreSyncBridge` 显式传 `server / username / password / cloudBooksDir` 连本地假 WebDAV。需要给 `ZenReaderSync` 层做只读 UI 截图时，`KeychainStore.readSilently` 本身禁用了钥匙串 UI 弹窗，但也不要触发保存/同步。
4. **假 WebDAV 服务器**：用 Python `http.server` 绑 `127.0.0.1` 端口 `0`（随机空闲端口），支持 `PROPFIND`(Depth 0/1)、`GET`、`HEAD`、`PUT`、`MKCOL`、`DELETE`，写本地请求日志断言请求顺序（例如先 PUT 快照与 manifest，后 DELETE blob）。**绝不请求外网真实服务**。
5. **测试防挂死**：JS Promise 或 HTTP 等待必须有超时（core 支持 `spec.timeoutMs` 或桥的 `httpTimeoutCapMs`），shell 脚本给测试二进制加后台看门狗（如 `( sleep 90; kill -9 "$TEST_PID" ) &` 并在结束后 `kill` + `wait` 回收看门狗子进程）。**本机 macOS 默认没有 `timeout` 命令**。
6. **不要并发跑多个 mac 构建**：`./build.sh` 和 `./package-dmg.sh` 都会清空/写入 `apps/mac/outputs` 与 `apps/mac/build`，两个进程同时跑会互相覆盖或打包出半成品牌。同一时间只跑一个；派并行子智能体时必须分工到不同文件并禁止它们跑 `build.sh`（让它们用 `mktemp -d` 下自己的测试二进制验证）。
7. **Windows 测试不能并发**：`npm test` 会起多个 Electron 子进程并用固定本地端口（如 45231/45232/45240/45244 等），同一时间只跑一个 `npm test`。
8. **测试留下的临时目录**：部分历史测试脚本（尤其 Windows、Harmony Node 测试）结束后不会删自己在 `$TMPDIR` 创建的 `easyread-*` 目录。收尾清理时可删除 `$TMPDIR` 下 `easyread-*` 临时目录，以及本轮测试在 `~/Library/Application Support/IntelReader/BookCache/` 里 `source-path.txt` 指向 `/tmp/...` 测试书的缓存项；**清理前核对 `source-path.txt` 路径，绝不批量删整个 `BookCache` 或 `TextModelCache`**（里面有用户真实书籍的缓存）。清理也不要动测试程序写到 `defaults` 的域之外的用户配置（测试二进制的 `defaults` 域名是二进制名，如 `shots`、`diag` 等，绝不用模糊匹配去 `defaults delete`）。
9. **验证 WKWebView 真实渲染用 `takeSnapshot`**：普通 AppKit `cacheDisplay(in:to:)` 截不到 WKWebView 的远程渲染图层（会截出纯白页），确认阅读区是否渲染要用 `WKWebView.takeSnapshot(with:)` 或用 `evaluateJavaScript` 查 DOM。跑 GUI 截图小工具时，二进制源码入口文件必须命名为 `main.swift`（多文件编译时只有 `main.swift` 允许顶层语句）。

## 8. 构建与测试命令速查

### 一键总入口（推荐）

```sh
# 在本机（已装 DevEco Studio、JDK 17、Android SDK）跑全部测试 + 原生构建
node scripts/verify-all.mjs

# 只跑测试/类型检查（不跑 HAP / APK / mac app 构建）
node scripts/verify-all.mjs --quick

# 指定子集：spec,core,harmony,android,mac,windows
node scripts/verify-all.mjs --only=spec,core,harmony,android,windows
```

`verify-all.mjs` 已封装好本机环境路径（DevEco Studio `/Applications/DevEco-Studio.app/Contents` 的 node / hvigor / jbr / `DEVECO_SDK_HOME`，JDK `/usr/local/share/android-tools-download/jdk-17.0.21+9/Contents/Home`，`ANDROID_HOME` 默认 `$HOME/Library/Android/sdk`）。直接手调 Gradle / hvigor 时参考脚本里的 `harmonyEnv()` 与 JDK 选择逻辑。

### 共享规格与内核

```sh
node packages/spec/run-vectors.mjs                 # 参考向量执行器（纯 Node，无需 npm ci）
(cd packages/spec && npm run build)                # 重新生成 position/tombstone/快照名/格式向量
(cd packages/core && npm ci && npm test)            # 自动发现 packages/core/tests/*.test.mjs，esbuild 打包后 node --test
node packages/design-tokens/build.mjs --check       # 四端令牌生成物漂移检查
node docs/build-privacy-page.mjs --check           # 只比对隐私网页 docs/privacy/index.html（不写文件）
node docs/build-privacy-resources.mjs --check       # 比对隐私网页 + 四端应用内生成文件（不写文件）
node --test scripts/privacy-tools.test.mjs          # 隐私政策生成脚本自测
node scripts/verify-all.mjs --quick --only=spec     # 上面的向量/规则/隐私/令牌/两个 bundle 漂移检查一次跑完
```

> `verify-all.mjs` 的 `spec` 组里有一项**向量重生成漂移检查**：它把 `packages/spec` 整棵树复制到临时目录、
> 在副本里跑 `npm run build`，再逐个文件比对 sha256——**不会改写仓库里的 fixtures**，所以不会毁掉你未提交的
> 生成物。发现不一致说明「向量被手改」或「参考实现与向量不一致」，应改参考实现/生成器后重新生成。

### macOS

```sh
cd apps/mac

# 全套向量/规则/安全/隐私 + JSC 底座/解析桥/同步桥测试（约 3–4 分钟，CI macos.yml 跑的就是它）
./tests/run-protocol-vectors.sh

# 单独跑 JSC 测试（需要 node 且某个候选 workspace 装有 esbuild；产物与数据全在临时目录）
./tests/run-jsc-bridge-test.sh
./tests/run-parser-jsc-bridge-test.sh
./tests/run-sync-jsc-bridge-test.sh

# 构建 App（含共享内核打包，无 esbuild 时退回源码树预提交副本）
ARCH=universal ./build.sh        # 本机 Intel + 双架构 -O 约 5–7 分钟
./package-dmg.sh
codesign --verify --strict outputs/EasyRead.app

# 共享内核 bundle 打包与漂移检查
node tools/build-core-bundle.mjs                 # 默认写 apps/mac/Contents/Resources/shared-core
node tools/build-core-bundle.mjs --check
```

本机工具链注意：CommandLineTools 的 **Swift 5.8**，`swiftc -O` 编译较慢（全量 `-typecheck -O Sources/EasyRead/*.swift` 约 30 秒，单测可执行文件每条约 15–30 秒，别为几个小测试反复全量 `-O`）。`KeychainStore` 里 `SecKeychain*` deprecated warning 是已知正常警告。JSC 桥 ASan 检查：`EXTRA_SWIFTC_FLAGS="-sanitize=address" ./tests/run-jsc-bridge-test.sh`。

### Windows（Electron）

```sh
cd apps/windows
npm ci
npm run check:core     # node tools/build-shared-core.mjs --check，确认 shared-core.cjs 与 packages/core 同步
npm run build:core     # 修改 packages/core 后重打 electron/shared-core.cjs（必须提交最新产物）
npm test               # 约 37–60 秒；包含重建 core、规则检查、扫描、UI/对话框/主题菜单 Electron 测试、向量、WebDAV、安全、隐私、book-scheme、UI 与冒烟测试
npm run pack           # 便携版（打前也会自动重打 shared-core.cjs）
npm run dist           # NSIS 安装包
```

打包冒烟验证：便携 `EasyRead.exe --smoke-test` 退出码为 0 且 stdout 含 `EASYREAD_SMOKE_OK`（冒烟测试判定细节见 `tools/smoke-test.js` 与 `windows.yml`）。Windows CI 在 `windows-latest` 上跑，本机 macOS 无法实测 Windows 安装包与 Windows 专属窗口行为，改动 Windows 后至少保证 `npm test` 全绿并如实说明未在 Windows 系统实测。

### HarmonyOS

```sh
cd apps/harmony/tests && npm ci && npm test        # 本地规则测试 + 自动并入的 core 全部共享测试（无需 Harmony SDK）

# 完整 ArkTS 严格编译 + HAP（本机装有 DevEco Studio 时，直接用 verify-all 最省事）：
node scripts/verify-all.mjs --only=harmony
```

**本地签名配置注意**：`apps/harmony/build-profile.json5` 在本机被设了 `git update-index --skip-worktree`（里面含本机加密签名材料，HEAD 里是干净模板）。**不要 `git checkout --`、覆盖或强行提交它**，也不要把密码字段写进版本库（CI `harmony.yml` 有敏感字段扫描和 `scripts/harmony-signing.test.mjs`）。GitHub runner 没有 Harmony SDK，`harmony.yml` 只跑 Node 测试、core 共享测试与签名配置检查；真 ArkTS 编译靠本地 hvigor 与 `verify-all`。

### Android

```sh
# Web 前端与 Node 测试（esbuild 打包成 app/src/main/assets/app/）
cd apps/android/web && npm ci && npm run typecheck && npm test && npm run build

# 原生单测与 APK（用 verify-all 或显式设 JDK17 + ANDROID_HOME；assets/app 是 gitignore 的构建产物，干净 checkout 必须先 npm run build）
cd apps/android
JAVA_HOME=/usr/local/share/android-tools-download/jdk-17.0.21+9/Contents/Home \
ANDROID_HOME=$HOME/Library/Android/sdk \
./gradlew :app:testDebugUnitTest :app:assembleDebug :app:assembleRelease --no-daemon
```

`app/src/main/assets/app/` 被 `apps/android/.gitignore` 忽略、不提交；CI `android.yml` 与 `verify-all.mjs` 都会先跑 `web` 的 `npm run build` 再跑 Gradle。改了 `apps/android/web/src/**` 或 `packages/core/**` 后，如需在本机直接跑 Gradle，务必先重跑 `web` 的 `npm run build`。也可单独用 `node apps/android/web/run-tests.mjs` 跑测试（自动包含 core 共享测试）。

## 9. Git、CI 与发布约定

- **未经用户明确要求，绝不执行 `git add` / `git commit` / `git push` / `git tag`**，也不动 `git reset`、`git rebase`、`skip-worktree` 位。仓库历史里 `main` 远端可能落后于本地未提交改动——回答用户「GitHub 上是不是最新」前先跑 `git rev-parse HEAD origin/main` 并用 `gh run list --limit 10` 看真实 CI 结论，不要凭印象。
- 提交前至少跑：
  ```sh
  node scripts/verify-all.mjs --quick
  node apps/windows/tools/build-shared-core.mjs --check
  node apps/mac/tools/build-core-bundle.mjs --check
  node packages/design-tokens/build.mjs --check
  git status --short
  ```
  检查 `git status` 未跟踪列表里只有该提交的源码/测试/生成资源（`outputs/`、`build/`、`node_modules/`、Android `assets/app/` 都已被 gitignore）。
- 模拟 CI `protocol.yml` 的「防手改生成物」检查时，注意 `git diff` 比的是工作区与 HEAD；如果本来就有合法的未提交生成物更新，`git diff` 非空是正常的。**判断生成物是否新鲜应该用「运行生成器前后对文件做 sha256 快照对比，字节完全一致」**，而不是和旧 commit 比。

各 workflow 职责（`.github/workflows/`）：

| 文件 | 内容要点 |
|---|---|
| `protocol.yml` | `ubuntu-latest`；先在 `packages/core` 跑 `npm ci` 装 esbuild；参考向量 + 重生成向量后 `git diff --exit-code packages/spec/fixtures`、Windows 测试对照共享规则 `--check`、隐私生成文件重生成后 `git diff --exit-code`、签名脚本单测 + 隐私生成脚本单测、设计令牌 `--check`、Windows `shared-core.cjs` 与 macOS `shared-core` bundle `--check`；push/pull_request 的 paths 覆盖 `packages/spec/**`、`packages/core/**`、`docs/**`、`packages/design-tokens/**`、`scripts/**`、Windows `tools/shared-rules/**` 与 `tools/sync-shared-rules.mjs`、Windows/macOS 共享内核打包脚本与产物 |
| `core.yml` | `packages/core` `npm ci && npm test` + 协议向量 |
| `macos.yml` | `macos-latest`；`vectors` job 与 `build` job 都在 `packages/core` 跑 `npm ci` 装 esbuild；`vectors` 跑 `./apps/mac/tests/run-protocol-vectors.sh`（已串入三个 JSC 测试脚本）；`build` 跑 `ARCH=universal ./build.sh` + `./package-dmg.sh` + `codesign --verify --strict` 并上传 DMG；`macos-v*` tag 触发 GitHub Release 上传 |
| `windows.yml` | `windows-latest`；`npm ci` → `npm run check:core` → `npm test`；`package` job 跑 `npm run dist`（NSIS）和 `npm run pack`（便携）+ `EasyRead.exe --smoke-test`；`windows-v*` tag Release |
| `harmony.yml` | Node 测试 + core 共享测试 + 签名配置敏感字段检查（无 Harmony SDK） |
| `android.yml` | web `npm ci` / typecheck / 测试 / `build` + JVM 单测 + `assembleDebug` 与 `assembleRelease`（R8） |
| `privacy-page.yml` | 隐私网页与四端文件重生成后 diff 检查并部署 Pages |

发布 tag 命名带平台前缀（各端版本号独立）：例如 `macos-v0.9.7`、`windows-v1.0.2`、`harmony-v1.1.1`、`android-v1.0.1`。其中**只有 `macos-v*` 与 `windows-v*` 在对应 workflow 里配置了 tag 触发 GitHub Release**；`harmony.yml` 与 `android.yml` 只监听 `main` 分支 push/PR，`harmony-v*` / `android-v*` 前缀仅作版本标记约定，不会自动发 Release。

**tag 必须一个一个单独推**（`git push origin macos-v0.9.7` 逐个来）：一次 `git push` 带多个 tag 时，GitHub 不会为这些 tag 触发对应 workflow（实测 2027-01-01 一次推四个 tag，macOS/Windows workflow 都没有跑）。万一没触发，用手动派发顶上（ref 用 tag，release job 靠 `startsWith(github.ref, 'refs/tags/...')` 判定）：

```bash
gh workflow run macos.yml --ref macos-v0.9.7
gh workflow run windows.yml --ref windows-v1.0.2
```

**删过 tag 又推回来会把 Release 变成 Draft**（GitHub 会把失去 tag 的 release 降级为草稿），推回 tag 后要 `gh release edit <tag> --draft=false` 转正，否则它不会出现在 Releases 列表里。

## 10. 代码风格与协作习惯

- **先读懂现有代码再改，贴合所在文件的命名和结构风格**。不要顺手引入新第三方依赖（core 测试与脚本只用 Node 内置能力；macOS 纯系统 framework；Android/前端 esbuild+typescript；Windows electron / electron-builder）。如果确缺库能力，先说明而不是悄悄加依赖。
- macOS 代码注释/变量命名用英文，UI 文案一律用 `L("中文", "English")` 走本地化。Windows 文案键走 `data-i18n` / `i18n.js`。四端同步按钮文案统一为「双向同步」「上传到云端」「从云端下载」（mac 侧栏空间紧凑处用「上传」「下载」，主按钮为「双向同步」），同步弹窗统一叫「WebDAV 同步」，书架页签叫「书库」「WebDAV 书库」。
- 少写解释性的废话注释；代码改动后同步更新附近已过时的注释和 docstring（以及本文件与 README 中描述对应行为的部分）。
- 新增了跨端规则或纯逻辑模块：优先放进 `packages/core`（协议参考规则放 `packages/spec`；若改了 `position/tombstone/deletion` 三个参考规则，跑 `node apps/windows/tools/sync-shared-rules.mjs` 刷新 Windows 测试对照副本），让四端通过桥接共用；为规则补黄金向量或 `packages/core/tests/*.test.mjs`（core 测试自动发现 `tests/*.test.mjs`，不用改 `package.json`）。
- 给 macOS 加新测试脚本时，把脚本接进 `apps/mac/tests/run-protocol-vectors.sh`（`macos.yml` 只跑这一个入口）；脚本内部自包含临时目录、本地假服务器和超时看门狗。
- 向用户汇报要诚实：区分「我亲自重跑验证过的」「子智能体报告但我已独立核对的」「只做了静态检查未实测的」；真机、真实 WebDAV 账号、Windows 系统安装包等没实测过的要明确说没实测，不要包装成已验证。

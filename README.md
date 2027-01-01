# EasyRead

一个应用，四个平台实现。

EasyRead 是一款本地电子书阅读器，支持 macOS、Windows、HarmonyOS 和 Android。
四个客户端共享同一套云端书库与阅读进度协议（ZenReader / 坚果云 WebDAV），
因此在任意设备上读过的书，换到另一台设备能接着读。

| 平台 | 技术栈 | 目录 |
|---|---|---|
| macOS | Swift / AppKit 原生 | [`apps/mac`](apps/mac) |
| Windows | Electron | [`apps/windows`](apps/windows) |
| HarmonyOS | ArkTS / ArkUI 原生 | [`apps/harmony`](apps/harmony) |
| Android | WebView 壳（Java/Kotlin）+ Web 前端（TypeScript） | [`apps/android`](apps/android) |

共享的有三样东西：

1. **客户端内核** [`packages/core`](packages/core) —— 非 PDF/CBZ 书籍解析器（EPUB / TXT / MOBI / AZW / AZW3 /
   FB2 / RTF / DOCX / MD，另有 CBZ 元信息与页数解析）、HTML 白名单消毒 `HtmlSanitizer` 与文档外壳 `wrapReaderHtml`、
   四端阅读器脚本源码（`ReaderScriptBundle` / `MacPagerScript` / `WindowsPagerScript`）、`ZenJson` 编解码器、
   **WebDAV 协议客户端**与**同步引擎**（墓碑与删除传播、进度冲突规则、下载/上传与快照/manifest 发布）。HarmonyOS 与 Android
   直接以包名 `easyread_core` 导入**同一份 TS 源码**；Windows 用 esbuild 把同一份源码打成 CommonJS
   （`electron/shared-core.cjs`）在 Electron 主进程运行；macOS 打成 IIFE 包由系统 JavaScriptCore 运行。
   各端只保留网络传输适配器（`WebDavTransport`）、本地能力适配器（`SyncHost`：书库、页数/文本模型、文件）与原生 UI 壳。
2. **协议规范** [`packages/spec/PROTOCOL.md`](packages/spec/PROTOCOL.md) ——
   云端 WebDAV 目录结构、快照格式、校验和算法与删除语义的唯一权威定义。
3. **黄金测试向量** [`packages/spec/fixtures/`](packages/spec/fixtures) ——
   每个客户端都必须跑通的同一组断言。

## 哪些共用代码，哪些不共用

能共用的部分已经共用：**解析与消毒层（非 PDF/CBZ 主渲染）**、**WebDAV 协议客户端**、**同步引擎**、**四端阅读器脚本与阅读文档外壳源码**、以及**协议规范与测试向量**。
这部分逻辑与 UI 无关，是各端最容易写歪的地方（解析结果、进度换算、JSON 序列化、
快照结构、云端目录规则）。

`packages/core` 里不放任何平台的网络或文件 API。以 WebDAV 为例：协议逻辑在
core，网络请求通过 `WebDavTransport` 接口交给各端——HarmonyOS 用自己的
`@kit.NetworkKit` 实现它，Android 用自己的 Java OkHttp 桥实现它（大文件直接读写
本机路径），Windows 用 `apps/windows/electron/core-transport.js` 在 Electron 主进程里
发请求。接口之上怎么发 HTTP，接口之下怎么解析 XML、组装快照，各管各的。

不共用的是**界面与各平台的壳**——四端用的是四套 UI 工具链：

- macOS 是原生 AppKit / Swift，窗口、书架、设置都是 Swift 写的；
- HarmonyOS 用 ArkUI / ArkTS；
- Android 的界面是 WebView 里的一套网页；
- Windows 的界面是 Electron 里的网页。

这与 YepMusicPlayer 那种「一套 Electron 代码跑四个系统」不同：那里界面本身
就是同一份代码。这里四端的界面各自独立，硬要把界面统一成一套 Electron 就意味
着重写 macOS 与 HarmonyOS 客户端。能共用的是界面**下面**的内核——这正是
`packages/core` 的边界。

界面本身不共用，但**界面长什么样**是共用的：

- **设计令牌** [`packages/design-tokens/tokens.json`](packages/design-tokens/tokens.json) ——
  四套主题 `paper` / `sepia` / `green` / `night`（纸白、米黄、浅绿、夜间）的色板、圆角、间距、
  字号阶梯的唯一来源。`node packages/design-tokens/build.mjs` 生成各端的令牌文件
  （Windows 与 Android 的 CSS、Android 阅读器的 TS 常量、HarmonyOS 的 `ThemeTokens.generated.ets`、
  macOS 的 `DesignTokens.generated.swift`），四端的样式表与阅读页配色都从这里取值，不再各写一套色值。
  `--check` 做漂移检查，已接入 `scripts/verify-all.mjs` 与 CI `protocol.yml`。
  旧版主题键名会自动迁移：Windows 的 `light`/`dark` 读作 `paper`/`night`，macOS 的 `ReaderDarkMode` 布尔开关读作 `paper`/`night`。
- **书架与同步文案**：书架页签统一叫「本地书库」「WebDAV 书库」，同步面板统一叫「WebDAV 同步」，
  三个方向按钮统一叫「双向同步」「上传到云端」「从云端下载」。HarmonyOS/Android 的 `ZenSyncService` 只是薄外壳，
  把本端 `SyncHost` 交给共享引擎；Windows 对应 `electron/core-sync-host.js`，macOS 对应 `ZenReaderSync` + `SharedCoreSyncBridge.swift`。
  macOS 的 WebDAV 书库卡片内置「双向同步」主按钮（在「上传 / 下载」正下方），同步弹窗提供「双向同步 / 上传到云端 / 从云端下载」三个方向按钮，菜单「书库 → 双向同步」（`⌘R`）直接执行双向合并（本地书库页签下 `⌘R` 为「扫描书库文件夹」）。

现在 **四端（HarmonyOS、Android、Windows、macOS）都在执行同一份 `packages/core`**，不再四端各写一份同步与解析逻辑：

- **HarmonyOS / Android**：以包名 `easyread_core` 直接导入 `packages/core` 源码（阅读器脚本同样共用
  `packages/core/src/main/ets/reader/ReaderScriptBundle.ts`，各端 `ReaderScript` 只是薄转发）。
- **Windows**：由 `apps/windows/tools/build-shared-core.mjs` 用 esbuild 把 `packages/core/Index.ts`
  打成 `apps/windows/electron/shared-core.cjs`，在 Electron 主进程里运行（`package.json` 的 `test` / `pack` / `dist`
  都会先重新打包，`--check` 做漂移检查并接入 CI），配 `electron/core-transport.js`（`WebDavTransport` 适配器）
  与 `electron/core-sync-host.js`（`SyncHost` 适配器）。
- **macOS**：通过系统自带 **JavaScriptCore** 运行同一份 `packages/core` 的 esbuild IIFE 包（`Contents/Resources/shared-core/`）：
  - 运行时底座 `Sources/EasyRead/SharedCoreRuntime.swift`（串行队列驱动 `JSContext`、Promise/定时器与异步 HTTP 桥）；
  - 同步走 `SharedCoreSyncBridge.swift`（JS 侧 `SyncHost` + `WebDavTransport` 适配器 + core `ZenSyncEngine` / `deleteCloudBook` /
    `cleanupOrphanBlobs`），由 `ZenReaderSync` 薄封装映射回原有类型；所有 `LibraryStore` 书架读写仍在主线程按
    「先导入 → 再更新进度 → 后移除」执行，密码只从钥匙串取出后瞬时传入 JSC 内存、绝不落盘；
  - 非 PDF/CBZ 文本与书籍格式（EPUB / MOBI / AZW / AZW3 / TXT / Markdown / FB2 / RTF / DOCX）的解析走
    `SharedCoreParserBridge.swift`（core 解析器 + `assets` 落盘，正文与文档经 core `HtmlSanitizer` + `wrapReaderHtml`
    消毒包装并加 nonce CSP，由 `ReaderDocumentBuilder` 薄桥组装），目录直接使用 core 返回的 `chapters`
    （随阅读缓存持久化为 `chapters.json`，锚点与 HTML 同源）；**PDF 继续用原生 PDFKit**、
    **CBZ 继续用原生漫画阅读器**，iCloud 目录形式的 EPUB 会先打包成 ZIP 再交给 core。

四端共用同一份解析器、WebDAV 协议客户端与同步引擎，界面与壳各自原生/原生 Web 实现。各端的共同约束如下：

- **阅读器脚本也已单源在 core**：`packages/core` 导出三份脚本源码——`ReaderScriptBundle.ts`（HarmonyOS / Android 的
  章节窗口化阅读器，两端 `ReaderScript.ts` 只是传平台开关的薄转发）、`MacPagerScript.ts`（macOS 连续文档分页脚本，
  经 JSC `buildMacPagerScript` 返回 Swift 注入 WKWebView，原 `ReaderPagerScript.swift` 已删除）与
  `WindowsPagerScript.ts`（Windows 分页脚本 `WINDOWS_PAGER_SCRIPT`，由 `electron/protocols.js` 在 `/reader/pager.js`
  直接返回，磁盘上已无 `src/reader/pager.js`）。三者源码集中在 core，但分页交互模型仍按平台各自设计，未合并成同一套算法。
  原生保留的阅读器部分只有 PDF 渲染（mac PDFKit / Windows pdf.js / Android PdfService）与 CBZ 原生漫画视图/按页流式读取
  （mac `ComicReaderView` / `ZipArchive`、Android `ComicService` 等）。
- **纯规则单源与测试参考副本分开**：四端生产路径的进度换算、位置定位、墓碑与删除规则全部在 core（`SyncRules`、
  `ZenTextLocator`、`DeletionRule`、`TombstoneRule` 等）执行；Windows 生产代码经 `electron/shared-core.cjs` 调用，
  旧的 `electron/position-rules.js` / `tombstone-rules.js` / `deletion-rules.js` 薄转发壳已删除。`packages/spec/*-rule.mjs`
  是协议参考实现，`apps/windows/tools/shared-rules/`（由 `node apps/windows/tools/sync-shared-rules.mjs` 生成 `.cjs`
  及对应 `.js` 入口）只供 `apps/windows/tools/*-test.js` 做参考对照，不被 `electron/` 生产代码引用，也不在
  `package.json` 的打包 `files` 列表里。`npm test` 首步 `--check`、CI 漂移检查与向量/等价测试三重防漂移。
- **并发发布一致**：支持 ETag 的 WebDAV 服务端上，四端发布根 `manifest.json` 都用 `If-Match`（根清单 404 时用
  `If-None-Match: *`），收到 HTTP `412` 时做三方 rebase（保留远端新增条目、墓碑 `mergeTombstones` 取并集、删除不被
  进度编辑顶活），且每轮先算 rebase 结果再上传快照正文保证 `dataSha256` 一致，最多尝试 4 次。**四端在服务端无
  ETag 时的行为一致**：都降级为“写前再合并一次后 PUT”并在 `manifestWarning` 中注明；core 也可开 `requireEtag`
  严格模式（`ZenSyncEngine.requireEtag = true` / `WebDavClient.requireEtag = true`），开启后云端根清单返回 200
  却没有 ETag 就直接报错、拒绝发布——**目前四端默认都没有开启它**。
- **读侧与删除语义一致**：四端读取快照都校验 `dataSha256`/`dataSize`（清单提供时）并严格解析 JSON，校验失败直接报错，
  不再回退旧目录快照或当成“云端删了书”；四端主同步流程都接入了顶层 `tombstones`（下载跳过、书架移除、上传排除）、
  vanished 锚定护栏、主动回退到 0%（第一页）上传与持久化 `objectID`（mac 为 `zenObjectID`）。
- **快照与格式契约一致**：快照目录命名采用 UTC `yyyyMMdd-HHmmss-SSS-<6位hex>` 并兼容旧三段名（`snapshot-names.json`
  钉死日历回读与 UTC 解析），选最新优先 `dataPath`、回退按正文 `createdAt`；**云端只保留当前这一份快照目录**——根清单提交成功后
  删除其余历史快照目录（新建 2 分钟内的除外，避免打断另一台设备正在进行的发布），根清单的 `snapshots` 数组也只留当前快照一条引用；
  快照目录删除走专用集合删除，`deleteObject` 只放行 `objects/<集合>/<文件名>` 这种叶子文件路径，拒绝集合、`.`/`..`、百分号编码与控制字符）；WebDAV 同步格式统一为 12 个扩展名
  （`sync-formats.json`），PDF 与 CBZ 共用页码位置规则（`position-semantics.json`）。

## 快速开始

### 各端独立构建

```sh
# macOS
cd apps/mac && ARCH=universal ./build.sh

# Windows
cd apps/windows && npm ci && npm test && npm run dist

# HarmonyOS —— 先链接本地模块，再用 DevEco Studio 打开 apps/harmony
cd apps/harmony && ohpm install
# ohpm 在 DevEco Studio 的 tools/ohpm/bin 下；签名配置在 DevEco 里设置，
# 仓库不含任何证书材料

# Android
cd apps/android/web && npm ci && npm run build
cd .. && ./gradlew assembleDebug
```

### 正式签名与发布配置

- **macOS**：本地默认 `ARCH=universal` 构建并做 ad-hoc 签名（所有架构都能本机运行；ad-hoc 构建的钥匙串条目
  允许任意应用免弹窗读取，仅用于开发）。正式分发用 Developer ID 签名 + hardened runtime + 公证：
  ```sh
  cd apps/mac
  CODESIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" ./build.sh
  CODESIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" \
    NOTARYTOOL_KEYCHAIN_PROFILE="你的notarytool配置名" ./package-dmg.sh
  # 也可用 APPLE_ID + APPLE_TEAM_ID + APPLE_APP_SPECIFIC_PASSWORD 替代 NOTARYTOOL_KEYCHAIN_PROFILE
  ```
  非 ad-hoc 正式签名的 App 写入**仅信任本应用路径的钥匙串 ACL**，其他应用读取仍需授权。
- **Android**：release 默认开启 R8（`minifyEnabled`）与资源压缩（`shrinkResources`），已配置 Bridge /
  `@JavascriptInterface` keep 规则。正式签名从环境变量 `EASYREAD_KEYSTORE_FILE`、`EASYREAD_STORE_PASSWORD`、
  `EASYREAD_KEY_ALIAS`、`EASYREAD_KEY_PASSWORD` 或 gitignored 的 `keystore.properties` 读取；未提供时
  `./gradlew assembleRelease` 产出未签名的 `app-release-unsigned.apk`，不会提交或内置任何密钥。CI 会同时编译
  release（验证 R8）与 debug 并上传 debug APK。tag 触发的 GitHub Release 目前只配置在 `macos.yml`（`macos-v*`）与
  `windows.yml`（`windows-v*`）；`android.yml` 与 `harmony.yml` 只在 push/PR 跑 CI 构建，不自动发 tag Release。
- **Windows**：Electron `app.isPackaged` 后忽略 `EASYREAD_DEV` 与 `--capture` 任意路径写入；CI 用隔离临时目录的
  `--smoke-test` 对便携产物做真实启动自检。

### 本地工作副本

四个平台共用**一个** clone：

```sh
git clone https://github.com/KBDZequalsCK/EasyRead.git
cd EasyRead
```

以前每个平台一个独立仓库，合并后本地也应当只有这一个目录。改动落在
`apps/<平台>/` 下，提交到 `main`。

HarmonyOS 的签名材料是**本地专属**的：`apps/harmony/build-profile.json5`
在 GitHub 上是干净的模板，本地那份带签名配置。这个文件在本仓库里设了
`skip-worktree`：

```sh
git ls-files -v apps/harmony/build-profile.json5   # S 表示已保护
```

这样 `git add -A` 不会把证书路径和口令提交上去。**重新 clone 后需要重新设置**：

```sh
git update-index --skip-worktree apps/harmony/build-profile.json5
```

为了减少 `skip-worktree` 丢失/误操作风险，仓库提供辅助脚本（签名材料与备份存到仓库外的
`~/.easyread/`，文件权限 `0600`，**永不把口令打印到终端**）：

```sh
node scripts/harmony-signing.mjs status           # 只读查看 skip-worktree 与备份状态
node scripts/harmony-signing.mjs export           # 把当前本地 signingConfigs 导出到 ~/.easyread/ 备份
node scripts/harmony-signing.mjs apply [材料.json] # 从干净 HEAD 模板 + 材料生成本地配置并自动设 skip-worktree
node scripts/harmony-signing.mjs clean-template   # 恢复干净跟踪模板并清除 skip-worktree（会先备份本地文件）
```

在干净 clone 上首次执行 `apply` 后，本地配置自动指向材料里的第一个 `signingConfigs.name`，不依赖手工合并。
注意：早期提交历史里曾出现过的 DevEco 调试证书口令不会因后来的清理提交从历史消失；介意的话请在 DevEco 里
重新生成/轮换该调试证书，或由仓库所有者决定是否用 `git filter-repo` 清洗历史（本仓库不会自动改写历史）。

### 跑测试

协议向量、解析器、WebDAV 协议、同步规则与同步引擎测试在 `packages/core`、HarmonyOS 与 Android 跑的是同一组共享测试
（macOS 与 Windows 另有针对各自 core 桥接层的向量/JSC 测试）；
`packages/core`、HarmonyOS、Android 的测试运行器会**自动发现** `packages/core/tests/*.test.mjs` 和本端
`tests/*.test.mjs`；Windows（`apps/windows/tools/run-tests.mjs`）也会**自动发现** `tools/*-test.js`（已有套件按固定
顺序跑以免固定端口冲突，新增测试文件无需登记）；macOS（`apps/mac/tests/run-protocol-vectors.sh`）仍是**显式脚本清单**
（macOS 侧新增测试脚本时需同步登记到该脚本）。

```sh
node packages/spec/run-vectors.mjs                                  # spec 参考执行器与契约自检
(cd packages/core && npm ci && npm test)                            # core 独立全量测试（支持 npm test -- parsers 过滤）
(cd apps/harmony/tests && npm ci && npm test)                       # HarmonyOS：全部 core 共享测试 + 本地规则/CSP/隐私测试
(cd apps/android/web && npm ci && npm test)                         # Android：全部 core 共享测试 + 本地桥/存储/隐私测试
(cd apps/android && ./gradlew testDebugUnitTest)                    # Android JVM 桥鉴权/导航/重定向单测（需 JDK 17）
(cd apps/windows && npm ci && npm test)                             # Windows：向量/共享规则漂移/UI/跨源 scheme/隐私/冒烟
(cd apps/mac && ./tests/run-protocol-vectors.sh)                    # macOS：向量/策略/canonical/消毒/ZIP/JS 索引/隐私
```

本机一条命令跑完跨平台测试与原生构建验证（自动探测 DevEco JBR/SDK、JDK 17 与 Android SDK 路径）：

```sh
node scripts/verify-all.mjs                  # 全部测试 + Harmony HAP / Android APK / mac universal 与 DMG 构建
node scripts/verify-all.mjs --quick          # 只跑测试与类型检查（跳过原生打包，分钟级内完成）
node scripts/verify-all.mjs --only=core,mac  # 只跑指定端：spec,core,harmony,android,mac,windows
```

HarmonyOS 完整 ArkTS 严格编译也可直接用 DevEco 内置工具在本地执行（`verify-all.mjs` 已封装好环境变量）：

```sh
DEVECO=/Applications/DevEco-Studio.app/Contents
JAVA_HOME="$DEVECO/jbr/Contents/Home" DEVECO_SDK_HOME="$DEVECO/sdk" \
  "$DEVECO/tools/node/bin/node" "$DEVECO/tools/hvigor/hvigor/bin/hvigor.js" \
  --mode module -p product=default assembleHap --no-daemon
```

改协议时，各端测试必须同时变绿。详见
[`packages/spec/README.md`](packages/spec/README.md)。面向编码助手（AI agent）的架构约定、
共享内核桥接要点与测试安全红线见 [`AGENTS.md`](AGENTS.md)。

## CI

每个平台一个 workflow，按目录触发，互不干扰：

| Workflow | 触发路径 | 内容 |
|---|---|---|
| `protocol.yml` | `packages/spec/**`、`packages/core/**`、`docs/**`、`packages/design-tokens/**`、Windows/macOS 共享内核打包脚本与产物、`apps/windows/tools/shared-rules/**` 等 | 参考向量 + 重生成向量防手改 diff 检查 + Windows 测试对照共享规则漂移检查 + 隐私四端生成文件一致性检查 + 签名脚本单测 + 设计令牌/Windows `shared-core.cjs`/macOS `shared-core` bundle 漂移检查（在 `packages/core` 下 `npm ci` 取 esbuild） |
| `core.yml` | `packages/core/**`、`packages/spec/**` | 独立 `packages/core` `npm ci && npm test` + 参考向量 |
| `macos.yml` | `apps/mac/**`、`packages/spec/**`、`packages/core/**`、`packages/design-tokens/**` | 在 `packages/core` 下 `npm ci` 装 esbuild；跑全套向量/策略/安全/JS 索引/隐私测试 + JSC 底座/解析桥/同步桥测试 + universal 构建（无 esbuild 时退回预提交 bundle）+ DMG 打包上传；`macos-v*` tag 触发 Release |
| `windows.yml` | `apps/windows/**`、`packages/spec/**`、`packages/core/**`、`packages/design-tokens/**` | `npm run check:core` 漂移检查 + `npm test`（含共享向量、UI 与跨源 Electron 测试、开发态冒烟）+ NSIS/便携打包 + 便携 `EasyRead.exe --smoke-test`；`windows-v*` tag Release |
| `harmony.yml` | `apps/harmony/**`、`packages/core/**`、`packages/spec/**` | 共享内核全部测试 + Harmony 本地规则测试 + 跟踪配置敏感密码字段检查（GitHub 托管 runner 无 Harmony SDK，完整 ArkTS 编译由 `scripts/verify-all.mjs` 在本地执行） |
| `android.yml` | `apps/android/**`、`packages/core/**`、`packages/spec/**` | 类型检查 + 全部 Node 测试 + npm 缓存 + JVM 单测 + `assembleDebug` 与 `assembleRelease`（R8）构建 APK |
| `privacy-page.yml` | `docs/**` | 重新生成网页与四端应用内政策文件并做 `git diff --exit-code` 一致性检查后部署 Pages |

所有 workflow 均显式声明了最小 `permissions`（默认 `contents: read`，仅 release 发布或 Pages 部署 job 按需放宽）。

## 发布

各端版本号独立。tag 带上平台前缀，避免互相冲突：

```
windows-v1.0.1
macos-v0.9.6
harmony-v1.1.0
android-v1.0.0
```

## 历史

四个平台原本是四个独立仓库，2026 年 12 月合并到这里，保留了全部提交历史：

- `EasyRead-Mac`（Swift，31 个 commit）
- `EasyRead-Harmony`（ArkTS，8 个）
- `EasyRead-Windows`（Electron，12 个）
- `EasyRead-Android`（新建，此前只有本地代码）

这些旧仓库已删除，原有的 release 资产已迁到本仓库的 Releases，tag 改用
平台前缀：

| 旧仓库的 release | 现在的 tag |
|---|---|
| `EasyRead-Mac` v0.9.6 | [`macos-v0.9.6`](https://github.com/KBDZequalsCK/EasyRead/releases/tag/macos-v0.9.6) |
| `EasyRead-Harmony` v1.1.0 | [`harmony-v1.1.0`](https://github.com/KBDZequalsCK/EasyRead/releases/tag/harmony-v1.1.0) |
| `EasyRead-Windows` v1.0.1 | [`windows-v1.0.1`](https://github.com/KBDZequalsCK/EasyRead/releases/tag/windows-v1.0.1) |

每个平台的完整来历都能追溯：

```sh
git log --follow -- apps/mac/     # 追溯 macOS 部分
```

## 多端共用一份代码：现状与路线

EasyRead 的目标形态与 YepMusicPlayer 一致：**一份业务逻辑核心（`packages/core`）+ 四个平台薄壳**。`packages/core` 是这份逻辑核心，各端接入方式：

- **HarmonyOS / Android**：直接 import `packages/core`；
- **macOS**：用系统 **JavaScriptCore** 运行 core 的打包产物（`SharedCoreRuntime.swift` 桥接）；
- **Windows**：Electron 主进程 `require` core 的 CommonJS 打包产物（`electron/shared-core.cjs`）。

**目前已经四端单源在 core 的部分**：
- **同步与协议**：`ZenSyncEngine`/`WebDavClient`/删除/墓碑/残留清理规则/格式白名单（12 格式）；
- **解析与消毒**（非 PDF/CBZ）：TXT / MD / EPUB / MOBI / AZW / AZW3 / FB2 / RTF / DOCX 全部用 core 解析器 + core `HtmlSanitizer`；
- **阅读器脚本**：Harmony/Android 用 core `ReaderScriptBundle.ts`，macOS 用 core `MacPagerScript.ts`（经 JSC 注入），Windows 用 core `WindowsPagerScript.ts`（协议层 `/reader/pager.js` 直接由 core 字符串提供）——阅读器脚本源码全部集中在 `packages/core/src/main/ets/reader/`，各端不再持有脚本副本；
- **阅读器 HTML 外壳与 CSP**：Harmony/Android `ReaderDocument` 委托 core `wrapReaderHtml`，macOS `ReaderDocumentBuilder` 经 JSC 调 core `HtmlSanitizer` + `wrapReaderHtml`；
- **纯规则辅助**：书库损坏恢复（`storage/LibraryRecovery.ts`，Harmony/Android 薄转发）、渲染分发（`RenderDispatch.ts`）、DOM 文本模型（`DomTextModel.ts`，Windows 适配 linkedom 后调用）、进度位置换算（`BridgeSyncPosition.ts` / `SyncRules`）。

**仍然保留各端自有实现的部分（属于平台壳职责，不是规则副本）**：
- **PDF 渲染与页数**（PDFKit / pdf.js / PdfService）与 **CBZ 漫画按页流式解码**（原生 `ZipArchive` / `ComicService`）；
- **原生能力适配**：`SyncHost` 实现与 `WebDavTransport` 网络适配、系统安全存储（Keychain / Keystore / Asset Store / `safeStorage`）、以及各端 UI 框架与渲染页面（AppKit / Electron DOM / ArkUI 布局与 CSS 常量）。

注意：macOS `apps/mac/tests/support/*.swift` 是**仅供向量测试编译的 Swift 参考副本**，不在 `build.sh` 的 `Sources/EasyRead/*.swift` 编译范围内，不会打进 App；生产协议逻辑一律在 JSC 里跑 core。

## 安全基线（改动时请保留）

以下防线都有对应回归测试，重构时不要把它们拆掉：

- **core 解析与消毒**：所有渲染器输出过 `HtmlSanitizer` 白名单；`XmlLite` 用线性扫描器（不用易回溯嵌套正则）；
  `JsonCodec.parse` 严格抛错（规范序列化器 `canonical` 不受影响）；ZIP 有单条目与累计解压预算且声明长度严格核对；
  阅读文档带 nonce CSP（`connect-src 'none'`、`frame-src 'none'`、`base-uri 'none'`）。
- **HarmonyOS**：WebDAV 密码存系统 Asset Store（不可用时回退本地混淆存储），自动迁移旧 Base64 配置；设置面板未保存
  草稿绝不落盘；`runSync` 只读已存配置；同步后云端新进度真实跳转应用而不是只压一次 flush；WebDAV 有超时、取消和 5xx/429 退避。
- **Android**：所有 `@JavascriptInterface` 方法首参校验 `SecureRandom` 桥 token（JVM 反射测试强制检查未来新增方法也带
  token）；token 只由 `LocalContent` 动态注入主入口并在主 bundle 加载时立即从 `window` 和 DOM 中移除；阅读 iframe 有
  `sandbox` 与 nonce CSP；密码经 Android Keystore AES/GCM 加密存放；文件桥改分块读取；HTTP 拒绝 HTTPS→HTTP 降级与跨源携带
  `Authorization`，有超时/取消与 `onDestroy` 清理。
- **macOS**：非 PDF/CBZ 正文经 core `HtmlSanitizer` 白名单清洗并由 `ReaderDocumentBuilder`（JSC `__macWrapReaderDocument`）包装加 nonce CSP（PDF 走原生 PDFKit、CBZ 走原生漫画视图）；Keychain 正式签名用受限应用 ACL、仅本地
  ad-hoc 开发用开放 ACL；`library.json` 有 `.bak` 与 `.corrupt-<时间戳>` 备份且损坏时不静默用空书架覆盖。
- **Windows**：渲染进程 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`；书正文在独立的
  `easyread-book://local` origin（preload 对该 origin 不暴露任何 IPC bridge，session-token RPC 校验 `event.origin`、
  `event.source` 与 `sessionId`）；全部权限请求默认拒绝；IPC 仍校验主 frame `APP_URL` 与 `library:progress` 数值范围。

## 隐私政策

政策正文只有一份，在 [`docs/privacy-policy.md`](docs/privacy-policy.md)。
公开页面由 `docs/build-privacy-page.mjs` 生成；四端应用内展示的隐私政策（HarmonyOS 首次同意页与设置页、
Android 书架底栏「隐私政策」、macOS 应用菜单「隐私政策…」、Windows 侧栏/菜单/关于页）也都由
`docs/build-privacy-resources.mjs` 从同一份 Markdown 自动生成：

- HarmonyOS：`components/PrivacyPolicyText.generated.ets`
- Android：`web/src/services/PrivacyPolicyData.generated.ts`
- macOS：`Sources/EasyRead/PrivacyPolicyText.generated.swift`
- Windows：`src/js/privacy-policy.generated.js`

不要手改任何 `*.generated.*` 文件或 `docs/privacy/index.html`；改政策请改 `docs/privacy-policy.md` 后运行
`node docs/build-privacy-page.mjs && node docs/build-privacy-resources.mjs`。CI（`protocol.yml` 与
`privacy-page.yml`）会重新生成并用 `git diff --exit-code` 拒绝漂移。

本地还可以在**不写任何文件**的前提下做漂移检查：

```sh
node docs/build-privacy-page.mjs --check        # 只比对 docs/privacy/index.html
node docs/build-privacy-resources.mjs --check    # 比对网页 + 四端应用内生成文件
```

不一致时脚本会打印逐行差异并以非 0 退出；这两项已接入 `scripts/verify-all.mjs` 的 `spec` 组
（`node scripts/verify-all.mjs --quick --only=spec`）。

## 许可

MIT

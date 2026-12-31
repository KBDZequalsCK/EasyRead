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
| Android | Java WebView 壳 + TypeScript 阅读内核 | [`apps/android`](apps/android) |

共享的有三样东西：

1. **客户端内核** [`packages/core`](packages/core) —— 解析器（EPUB / TXT / MOBI /
   FB2 / CBZ / RTF / DOCX / MD）、`ZenJson` 编解码器、**WebDAV 协议客户端**、**同步引擎**
   （墓碑与删除传播、进度冲突规则、下载/上传与快照/manifest 发布）。HarmonyOS 与 Android
   直接引用**同一份源码**，用同一个包名 `easyread_core` 导入。各端只保留网络传输适配器
   和本地服务适配器（书库、书签、设置、文件）。
2. **协议规范** [`packages/spec/PROTOCOL.md`](packages/spec/PROTOCOL.md) ——
   云端 WebDAV 目录结构、快照格式、校验和算法与删除语义的唯一权威定义。
3. **黄金测试向量** [`packages/spec/fixtures/`](packages/spec/fixtures) ——
   每个客户端都必须跑通的同一组断言。

## 哪些共用代码，哪些不共用

能共用的部分已经共用：**解析层**、**WebDAV 协议客户端**、**同步引擎**、以及**协议规范与测试向量**。
这部分逻辑与 UI 无关，是各端最容易写歪的地方（解析结果、进度换算、JSON 序列化、
快照结构、云端目录规则）。

`packages/core` 里不放任何平台的网络或文件 API。以 WebDAV 为例：协议逻辑在
core，网络请求通过 `WebDavTransport` 接口交给各端——HarmonyOS 用自己的
`@kit.NetworkKit` 实现它，Android 用自己的 Java OkHttp 桥实现它（大文件直接读写
本机路径）。接口之上怎么发 HTTP，接口之下怎么解析 XML、组装快照，各管各的。

不共用的是**界面与各平台的壳**——四端用的是四套 UI 工具链：

- macOS 是原生 AppKit / Swift，窗口、书架、设置都是 Swift 写的；
- HarmonyOS 用 ArkUI / ArkTS；
- Android 的界面是 WebView 里的一套网页；
- Windows 的界面是 Electron 里的网页。

这与 YepMusicPlayer 那种「一套 Electron 代码跑四个系统」不同：那里界面本身
就是同一份代码。这里四端的界面各自独立，硬要把界面统一成一套 Electron 就意味
着重写 macOS 与 HarmonyOS 客户端。能共用的是界面**下面**的内核——这正是
`packages/core` 的边界。各端 `ZenSyncService` 现在只是约 40 行的薄外壳，把
本端的 `SyncHost` 实现交给共享引擎。

尚未直接引用 `packages/core` 源码的两端是 macOS（原生 Swift）和 Windows（CommonJS）。
它们保留各自的原生同步/阅读实现，通过 `packages/spec` 的规范与黄金向量对齐协议行为，并且：

- **纯规则单源**：Windows 的 `electron/position-rules.js` / `tombstone-rules.js` 只是薄转发壳，实际实现由
  `apps/windows/tools/sync-shared-rules.mjs` 从 `packages/spec` 参考实现生成到 `electron/shared-rules/*.cjs`
  （可直接打进安装包而不跨目录 `require`）。`npm test` 首步 `--check`、CI 漂移检查与随机输入等价测试三重防漂移。
- **并发发布一致**：支持 ETag 的 WebDAV 服务端上，四端发布根 `manifest.json` 都用 `If-Match`（根清单 404 时用
  `If-None-Match: *`），收到 HTTP `412` 时做三方 rebase（保留远端新增条目、墓碑 `mergeTombstones` 取并集、删除不被
  进度编辑顶活），且每轮先算 rebase 结果再上传快照正文保证 `dataSha256` 一致，最多尝试 4 次。Windows 在服务端无
  ETag 时拒绝盲写；HarmonyOS/Android/macOS 在服务端无 ETag 时降级为“写前再合并一次后 PUT”并在警告中注明（core 也可开
  `requireEtag` 严格模式）。
- **读侧与删除语义一致**：四端读取快照都校验 `dataSha256`/`dataSize`（清单提供时）并严格解析 JSON，校验失败直接报错，
  不再回退旧目录快照或当成“云端删了书”；四端主同步流程都接入了顶层 `tombstones`（下载跳过、书架移除、上传排除）、
  vanished 锚定护栏、主动回退到 0%（第一页）上传与持久化 `objectID`（mac 为 `zenObjectID`）。
- **快照与格式契约一致**：快照目录命名采用 UTC `yyyyMMdd-HHmmss-SSS-<6位hex>` 并兼容旧三段名（`snapshot-names.json`
  钉死日历回读与 UTC 解析），选最新优先 `dataPath`、回退按正文 `createdAt`；根清单提交成功后清理未被引用且满 7 天的
  历史快照目录（专用集合删除，`deleteObject` 的 `objects/` 白名单不放宽）；WebDAV 同步格式统一为 12 个扩展名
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
  release（验证 R8）与 debug 并上传 debug APK；tag 发布由 Windows/macOS 对应 release workflow 处理。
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

协议向量、解析器、WebDAV 协议、同步规则与同步引擎测试在两端（HarmonyOS、Android）跑的是同一组共享测试；
所有测试运行器都自动发现 `packages/core/tests/*.test.mjs` 和本端 `tests/*.test.mjs`，新增测试文件不需要手工登记：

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
[`packages/spec/README.md`](packages/spec/README.md)。

## CI

每个平台一个 workflow，按目录触发，互不干扰：

| Workflow | 触发路径 | 内容 |
|---|---|---|
| `protocol.yml` | `packages/spec/**`、`packages/core/**`、`docs/**` 等 | 参考向量 + 重生成向量防手改 diff 检查 + Windows 共享规则漂移检查 + 隐私四端生成文件一致性检查 + 签名脚本单测 |
| `core.yml` | `packages/core/**`、`packages/spec/**` | 独立 `packages/core` `npm ci && npm test` + 参考向量 |
| `macos.yml` | `apps/mac/**`、`packages/spec/**`、`packages/core/**` | 全套向量/策略/安全/JS 索引/隐私测试 + universal 构建 + DMG 打包上传；`macos-v*` tag 触发 Release |
| `windows.yml` | `apps/windows/**`、`packages/spec/**`、`packages/core/**` | `npm test`（含共享向量、UI 与跨源 Electron 测试、开发态冒烟）+ NSIS/便携打包 + 便携 `EasyRead.exe --smoke-test`；`windows-v*` tag Release |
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
| `EasyRead-Mac` v0.9.6 | [`macos-v0.9.6`](releases/tag/macos-v0.9.6) |
| `EasyRead-Harmony` v1.1.0 | [`harmony-v1.1.0`](releases/tag/harmony-v1.1.0) |
| `EasyRead-Windows` v1.0.1 | [`windows-v1.0.1`](releases/tag/windows-v1.0.1) |

每个平台的完整来历都能追溯：

```sh
git log --follow -- apps/mac/     # 追溯 macOS 部分
```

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
- **macOS**：所有格式正文经 `ReaderHtmlSanitizer` 白名单清洗并加 nonce CSP；Keychain 正式签名用受限应用 ACL、仅本地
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

## 许可

MIT

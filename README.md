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
它们通过 `packages/spec` 的共享规范与向量对齐协议行为：URL 与规范序列化、删除文件规则、
`tombstones` 规则（`DeletionRule.swift` / `electron/tombstone-rules.js`）以及进度换算
（`ZenPositionRules.swift` / `electron/position-rules.js`）都与 core 跑同一组黄金向量。
Windows 的 ETag 条件发布与并发 rebase 属于其传输层机制，予以保留。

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

### 跑测试

协议向量、解析器、WebDAV 协议、同步规则与同步引擎测试在两端（HarmonyOS、Android）跑的是同一组共享测试：

```sh
node packages/spec/run-vectors.mjs                                  # 参考执行器
(cd apps/harmony/tests && npm ci && npm test)                       # HarmonyOS：全部共享测试 + URL 规则
(cd apps/android/web && npm ci && npm test)                         # Android：全部共享测试
(cd apps/windows && node tools/protocol-vectors-test.js)            # Windows
(cd apps/mac && ./tests/run-protocol-vectors.sh)                    # macOS
```

改协议时，各端测试必须同时变绿。详见
[`packages/spec/README.md`](packages/spec/README.md)。

## CI

每个平台一个 workflow，按目录触发，互不干扰：

| Workflow | 触发路径 | 内容 |
|---|---|---|
| `protocol.yml` | `packages/spec/**` | 参考执行器跑向量 |
| `macos.yml` | `apps/mac/**`、`packages/spec/**` | 向量测试（协议 / 删除 / 进度与墓碑）+ 构建 universal 二进制 |
| `windows.yml` | `apps/windows/**`、`packages/spec/**` | 回归测试（含共享向量与同步场景）+ 打包 NSIS 安装包 |
| `harmony.yml` | `apps/harmony/**`、`packages/core/**` | 共享内核测试（解析器 / WebDAV / 同步规则 / 向量）+ URL 规则 |
| `android.yml` | `apps/android/**`、`packages/core/**` | 类型检查 + 向量/解析器测试 + 构建 APK |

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

## 隐私政策

政策正文只有一份，在 [`docs/privacy-policy.md`](docs/privacy-policy.md)。
公开页面由它生成（见 `docs/build-privacy-page.mjs`），应用内展示的文本
与之一致。

## 许可

MIT

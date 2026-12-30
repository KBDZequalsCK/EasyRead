# @easyread/core

四个客户端共享的 TypeScript 内核。目前 **HarmonyOS 与 Android 直接引用同一份
源码**，用同一个包名 `easyread_core` 导入。

## 目录

```
packages/core/
  Index.ts                        # 包入口（统一导出）
  oh-package.json5                # Harmony 本地模块清单（name: easyread_core，main: Index.ts）
  hvigorfile.ts                   # HAR 模块构建脚本
  build-profile.json5             # 模块构建配置
  src/main/module.json5           # 模块声明（type: har）
  src/main/ets/
    parser/                       # 15 个解析器文件：EPUB / TXT / MOBI / FB2 / CBZ / RTF / DOCX / MD、
                                  #   ZipReader、Inflate、XmlLite、HtmlText、ZenJson、BookTypes、Bytes
    sync/
      WebDavUrl.ts                # 服务器地址归一化、两个根（accountUrl / rootUrl）的规则
      WebDavClient.ts             # WebDAV 协议客户端 + WebDavTransport 传输接口
      Encoding.ts                 # 纯 TS 的 UTF-8、Base64 编码与 PROPFIND href 解析
      ZenModels.ts                # BookFormats、ZenPositionPayload
      ZenTextLocator.ts           # 字符位置与云端百分比之间的换算（文本锚点定位）
      SyncRules.ts                # 同步纯规则：匹配评分（matchIndex）、进度 payload 与回算、
                                  #   快照名/时间戳、大小与文件名规范化、webdav 路径与哈希读取
      DeletionRule.ts             # 删除云端文件的安全规则（墓碑后删 blob、防越界路径）
      TombstoneRule.ts            # 快照 tombstones 数组规则（去重、时间戳判定、合并、追加）
      Sha256.ts                   # 纯 TS 的 SHA-256（书摘、accountKey、manifest 校验和）
      ZenSyncEngine.ts            # 同步引擎 + SyncHost 接口：整个对账流程（墓碑/purged 清理、
                                  #   进度冲突规则、下载/上传顺序、快照与 manifest 发布）
  tests/
    parsers.test.mjs              # 共享解析器回归测试（两端都跑）
    webdav-client.test.mjs        # 内存假传输上的 WebDAV 协议测试（两端都跑）
    sync-rules.test.mjs           # 同步纯规则测试（两端都跑）
    sync-engine.test.mjs          # 同步引擎端到端测试（内存 SyncHost + 假 WebDAV，两端都跑）
```

## 两端怎么接入

**HarmonyOS**：本地 HAR 模块，模块名 `easyread_core`。

- `apps/harmony/build-profile.json5` 的 `modules` 里声明：
  `{ "name": "easyread_core", "srcPath": "../../packages/core" }`
- `apps/harmony/entry/oh-package.json5` 的 `dependencies`：
  `"easyread_core": "file:../../../packages/core"`
- 构建前先执行 `ohpm install`（在 DevEco Studio 的 `tools/ohpm/bin/` 下）。
  它会在 `entry/oh_modules/` 建一个指向 `packages/core` 的软链接，之后就能
  `import { ... } from 'easyread_core'`。

**Android**：esbuild 打包，tsc 类型检查。

- `apps/android/web/build.mjs` 与 `run-tests.mjs` 的 `alias` 把 `easyread_core`
  映射到 `packages/core/Index.ts`。
- `apps/android/web/tsconfig.json` 的 `paths` 做了同样的映射。

## 往这里加代码的规则

1. **不能 import 任何平台的包**（`@kit.*`、`easyread_core` 之外的应用模块、
   Node 内置模块、`window`）。解析器和 `sync/` 都必须能在纯 Node 里跑——测试靠
   这一点把两端的代码放在一起验证。
2. **跨平台差异通过接口注入**，写在 `.ts` 文件里。Harmony 的 `.ts` 文件不能 import
   `.ets` 文件（ArkTS 规则），所以纯逻辑一律放 `.ts`，各平台的 `.ets` 适配器去调用它。
3. 给纯逻辑配测试（放 `tests/`，并在两端的测试运行器里都加上），保证两端的改动
   都是一起验证的。
4. 改完跑一遍两端的测试与构建；Harmony 的完整 HAP 构建需要在 DevEco 环境里做。

## 平台壳怎么复用这些纯规则

两端的 `ZenSyncService` 里不再写第二份匹配/进度换算/JSON 字段逻辑，而是保留**单行
委托**调用 `SyncRules`。涉及本机状态的参数（PDF 页数、文本模型、书架上显示的云端
百分比）由调用方从本端 `BookService` 取来传进去——core 从不直接调用平台服务。

`BookFormats`（在 `LibraryStore` 中再导出）和 `ZenPositionPayload`（在
`LibraryModels` 中再导出）的原有引用路径保持不变。

## 同步引擎怎么分层

同步的**全部对账逻辑**现在在 `ZenSyncEngine` 里，两端各只有一个很小的外壳
（`ZenSyncService`）负责把本端服务传给 `SyncHost`：

- `SyncEngine`（core）：快照读写与重试、墓碑与保留期清理、进度冲突规则、下载与上传
  顺序、manifest 与历史记录发布、删除快照与清理 blob 的顺序。
- `SyncHost`（各端实现一次）：书库读写（`cloudShelf` / `addBook` / `removeFromShelf` /
  `applyCloudPosition`）、PDF 页数与文本模型查询、文件大小/存在性与目录路径、原生
  文件哈希、设置读写、`yieldUi()`（Android 用它让出主线程让 UI 重绘）。

`objectID` 与书架显示百分比这两处两端字段名不同，由 `SyncHost.objectIdOf` /
`shownPercentOf` 读写，核心不直接依赖模型字段名。

## 两端已知差异与后续

- `objectID`：规则支持按 `objectID` 匹配（改名后仍能认出同一本书）。Harmony 把它存在
  `LibraryBook.objectID` 并持久化；Android 的 `LibraryBook` 暂不持久化 `objectID`，
  由 `AndroidSyncHost` 在内存里记录本次会话学到的 objectID。
- 大文件 I/O：上传统一走 `putFile`（路径）、下载走 `downloadTo`（路径）。Android 的
  传输实现直接走 Java 桥流式读写，不把书读进 WebView 内存；Harmony 的传输实现读取/
  写入字节后通过 NetworkKit 收发。
- 下一步可共享的：各端 `SyncHost` 里 `positionPayload` 以外的阅读器交互（进度回调与
  页码统计）仍是平台自己的，不属于同步核心。

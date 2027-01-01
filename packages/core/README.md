# @easyread/core

EasyRead 的 TypeScript 共享内核。**四端（HarmonyOS、Android、Windows、macOS）都在运行这份
内核**：HarmonyOS 与 Android 用包名 `easyread_core` 直接导入源码；Windows 用 esbuild 打成
`electron/shared-core.cjs` 在 Electron 主进程执行；macOS 用 esbuild 打成 IIFE 包，通过系统
JavaScriptCore（`SharedCoreRuntime`）执行并由 `SharedCoreSyncBridge` / `SharedCoreParserBridge`
做平台适配。四端同时用 `packages/spec` 黄金向量校验协议一致性。

## 目录

```
packages/core/
  Index.ts                        # 包入口（统一导出）
  package.json                    # 独立 Node 测试脚本入口（npm test）
  run-tests.mjs                   # esbuild 打包 + node --test 独立测试运行器（自动发现 tests/*.test.mjs）
  oh-package.json5                # Harmony 本地模块清单（name: easyread_core，main: Index.ts）
  hvigorfile.ts                   # HAR 模块构建脚本
  build-profile.json5             # 模块构建配置
  src/main/module.json5           # 模块声明（type: har）
  src/main/ets/
    parser/                       # 解析与安全：EPUB / TXT / MOBI / FB2 / CBZ / RTF / DOCX / MD、
                                  #   ZipReader / Inflate（解压预算与长度一致性）、XmlLite（线性扫描）、
                                  #   HtmlSanitizer（白名单 HTML/CSS 消毒）、ZenJson（严格解析 + 规范序列化）、
                                  #   Bytes（WHATWG UTF-8 解码与编码降级标记）、HtmlText、BookTypes、
                                  #   ParserVersion（CORE_PARSER_VERSION，渲染/模型缓存键的一部分）
    reader/                       # 阅读器脚本与 HTML 文档外壳唯一来源：
                                  #   ReaderScriptBundle.ts（Harmony/Android）、MacPagerScript.ts（macOS）、
                                  #   WindowsPagerScript.ts（Windows）、ReaderDocumentShell.ts（wrapReaderHtml / CSP）
    storage/                      # LibraryRecovery.ts（书库 JSON 损坏恢复纯规则）
    sync/
      WebDavUrl.ts                # 服务器地址归一化、两个根（accountUrl / rootUrl）的规则
      WebDavClient.ts             # WebDAV 协议客户端 + WebDavTransport 接口（超时/重试退避/ETag 透传、
                                  #   If-Match/If-None-Match 条件 PUT、读侧 dataSha256/dataSize 校验、
                                  #   按 createdAt 选最新快照、专用快照集合删除与「只留当前快照」的安全回收）
      SyncRebase.ts               # 三方 rebase 纯函数（files 合并与墓碑并集、删除优先）
      Encoding.ts                 # UTF-8 / Base64 与 PROPFIND href 解析（utf8Decode 复用 TextCodec）
      ZenModels.ts                # BookFormats（SYNCABLE_EXTENSIONS 单一格式源）、ZenPositionPayload
      ZenTextLocator.ts           # 字符位置与云端百分比换算（稀疏检查点定位与窗口化加速）
      SyncRules.ts                # 同步纯规则：匹配评分、进度 payload（含 PDF/CBZ 页码模式）、
                                  #   UTC 快照名与严格日历校验、大小与文件名规范化
      DeletionRule.ts             # 删除云端文件的安全规则（墓碑后删 blob、引用计数、防越界路径）
      TombstoneRule.ts            # 快照 tombstones 数组规则（去重、时间戳判定、合并、追加）
      Sha256.ts                   # 纯 TS 的 SHA-256（书摘、accountKey、manifest 校验和）
      ZenSyncEngine.ts            # 同步引擎 + SyncHost 接口：对账全流程（墓碑/purged 与锚定护栏、
                                  #   进度冲突规则、ETag 条件发布 + 412 三方 rebase、提交后 GC、cancel()）
  tests/                          # *.test.mjs 全部被独立、Harmony、Android 运行器自动发现
```

## 解析器侧：解压预算、白名单、严格 JSON 与编码

同步协议那半边（`sync/`）的规则见下面几节；**解析器这半边同样有硬约束**，改解析或消毒行为时按下面的规则走
（最后一列是对应文件）：

| 规则 | 具体要求 | 文件 |
|---|---|---|
| 解压预算 | 单条目解压上限 256 MiB、累计上限 1536 MiB；条目**声明长度先核对**再分配内存；实际解压出的字节数还要再过一次预算（声明长度可能撒谎） | `src/main/ets/parser/ZipReader.ts` |
| 压缩比上限 | 膨胀超过声明大小 200 倍即判定为解压炸弹并拒绝；该比例门槛只对解压后超过 32 MiB 的条目生效，避免误伤高压缩率的小文件 | `src/main/ets/parser/ZipReader.ts` |
| 白名单消毒 | 只保留 `ALLOWED_TAGS` / `GLOBAL_ATTRIBUTES` / `TAG_ATTRIBUTES` 里的标签与属性；`script`/`iframe`/`object`/`embed`/`form`/`style`/`svg`/`input` 等在 `DROP_CONTENTS` 里连**内容一起丢弃**；`style` 属性与 `url(...)` 过 `safeUrl` 并去掉 CSS 注释；HTML 实体**只解码一遍**（`&amp;lt;` 保持字面量 `&lt;`），与浏览器 DOM 的行为一致。`img` 的 `src`（`kind='image'`）除相对路径、`#`、位图 `data:` 外放行 `https:` 图片与本机回环（`127.0.0.1`/`localhost`/`[::1]`）`http:` 图片，外部普通 `http:` 图片仍拒绝，且不交给 `resolveResource` 当本地资源改写；链接 `href` 规则不变 | `src/main/ets/parser/HtmlSanitizer.ts`、`src/main/ets/parser/HtmlText.ts` |
| 各格式统一渲染行为 | **DOCX**：`w:tbl/w:tr/w:tc` 输出带 `border-collapse` / 单元格边框样式和 `colspan`（`w:gridSpan`）/ `rowspan`（`w:vMerge`）的真实 `<table>`，单元格内仍按 `<p>` 渲染且文字进 textModel。**Markdown**：任务列表输出 `<li class="task-list-item"><span class="task-checkbox" aria-hidden="true">☐/☑</span> ...</li>`（不生成会被剥掉的 `<input>`）；远程 `https:` 图片直接保留 `src`（本地相对路径才走 `imageLoader`）；符合标签语法的原始内联 HTML（如 `<br>`、`<sub>`、`<u>`）保留给最终 `HtmlSanitizer.sanitizeBody` 统一消毒，孤立 `<` 仍转义为 `&lt;`；阅读器 CSP（`harmonyReaderCsp`/`androidReaderCsp`/`buildReaderCsp`）`img-src` 含 `https:`（其余指令不变）。**EPUB**：从 NCX 嵌套 `navPoint` / EPUB3 `<nav epub:type="toc">` 提取多级目录（`level` 0 起）；合并 HTML 中每章内部元素 `id` 加 `c<章序号>-` 前缀做章级命名空间隔离，同步重写页内 `href="#..."` 与跨文件 `href="other.xhtml#frag"`，找不到 fragment 回退到 `<section id="epub-h-N">`（指向未入 spine 文件的相对链接去掉 `href` 保留文字，外链 `http(s)://`/`mailto:` 不动）；`textModel` 仍按 spine 章切分，`ChapterLink.progress` 按正文字符位置单调不减。**TXT**：章标题行独立成 `<h2 class="ch-heading">`（包在 `<section class="txt-chapter" id="txt-h-N">` 内），不再与首行正文用 `<br/>` 粘在同一 `<p>`。**RTF**：切换粗体/斜体/下划线/字号或代码页前先 flush 累计的 `\'hh`/高位字节缓冲（保留粗体边界与代码页归属）；非 Latin-1 代码页（936/950/932/949/1250–1258/874 等）经 `TextCodec.externalDecoder` 解码，缺失/抛错/返回空时回退并在 `encodingWarning` 给出提示 | `DOCXRenderer.ts`、`MarkdownRenderer.ts`、`EpubParser.ts`、`TxtParser.ts`、`RTFRenderer.ts`、`HtmlSanitizer.ts`、`reader/ReaderDocumentShell.ts` |
| 严格 JSON | `JsonCodec.parse` 遇到非法 JSON、尾随字符、嵌套深度超过 512、未转义控制字符等一律抛错，**不做「尽力而为」的容错解析**；`JsonCodec.canonical` 是 manifest `dataSha256` 的规范序列化，改它会作废所有已发布的 manifest | `src/main/ets/parser/ZenJson.ts` |
| UTF-8 解码与编码降级 | `TextCodec.decodeWithInfo` 先看 BOM，再看调用方给的 `encodingHint`，最后用宽松 UTF-8 探测；GBK/GB18030/Big5/Shift-JIS 这类旧编码走 `TextCodec.externalDecoder`（macOS 由 CoreFoundation 的 native op `decodeText` 提供），探测不了就降级成 UTF-8 并在 `TextDecodeResult.warning` 里写明降级原因 | `src/main/ets/parser/Bytes.ts` |
| **textModel 是「有损投影」** | `TextModel`（`chapters` + `totalLength`）是**正文纯文本的投影**，不是渲染出来的 HTML：空章节被丢弃、实体只解码一遍、块边界被规范成 `\n`。**它的字符偏移与 HTML 的字符偏移不是一回事**，所以跨端定位必须以 `readText` 锚点（`ZenTextLocator.locateByText` 在邻近位置找定位句）为准，不要拿 textModel 的绝对偏移去对 HTML 下标 | `src/main/ets/parser/BookTypes.ts`、`src/main/ets/parser/HtmlText.ts`、`src/main/ets/sync/ZenTextLocator.ts` |
| 文本模型与渲染 HTML 的分工 | `RenderedBook.html` 是带标签的完整正文，`RenderedBook.css` 是出版社样式表，`RenderedBook.chapters` 是目录链接（`anchorId` 对应 HTML 里的 `id`，与 HTML 同源），`RenderedBook.textModel` 是同一份正文的纯文本投影（与进度锚点同源）。**目录锚点与进度锚点不能混用**：前者定位 HTML 节点，后者定位文本字符 | `src/main/ets/parser/BookTypes.ts` |
| 解析版本缓存键 | 改了解析或消毒行为，`CORE_PARSER_VERSION`（`parser/ParserVersion.ts`）要一起递增，否则各端会继续用旧的渲染/模型缓存 | `src/main/ets/parser/ParserVersion.ts` |

### 目录里各模块负责什么

- `parser/`：全部非 PDF 解析器（EPUB/MOBI/FB2/RTF/DOCX/MD/TXT/CBZ）、白名单 `HtmlSanitizer`、`ZipReader`/`Inflate`（解压预算与压缩比上限）、线性 `XmlLite`、严格 `ZenJson`、`Bytes`/`TextCodec`；以及跨端纯逻辑入口 `RenderDispatch.ts`（`renderBookBytes` 格式分发）、`BridgeRender.ts`（`renderForBridge` 渲染+章节+封面）、`DomTextModel.ts`（`modelFromDomRoot` DOM 文本模型）。
- `sync/`：WebDAV 与同步引擎、删除/墓碑规则、`SyncMatchIndex`（同步匹配索引）、`SyncRebase`（412 三方 rebase）、`BridgeSyncPosition.ts`（位置百分比换算桥接函数）。
- `reader/`：阅读器脚本与 HTML 外壳的唯一来源——`ReaderScriptBundle.ts`（Harmony/Android）、`MacPagerScript.ts`（macOS 阅读器脚本）、`WindowsPagerScript.ts`（Windows 阅读器脚本）、`ReaderDocumentShell.ts`（`wrapReaderHtml`/CSP/nonce 工具，四端文档包装共用）。
- `storage/`：`LibraryRecovery.ts`（书库损坏恢复纯规则，Harmony/Android 薄转发共用）。

## 独立跑测试

```sh
cd packages/core
npm ci
npm test                 # 跑 tests/ 下全部 *.test.mjs
npm test -- parsers      # 可选：按文件名子串过滤套件（可传多个过滤词）
```

## 四端怎么接入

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

**Windows**：esbuild 打成 CommonJS，在 Electron 主进程 `require`。

- `node apps/windows/tools/build-shared-core.mjs` 生成 `apps/windows/electron/shared-core.cjs`
  （已提交进仓库，`--check` 做漂移检查；`npm test` / `npm run pack` / `npm run dist` 会自动重打）。
- 生产同步/解析/阅读器脚本都通过 `shared-core.cjs` 调用；平台壳是 `electron/core-sync-host.js`（`SyncHost`）、
  `electron/core-transport.js`（`WebDavTransport`）、`electron/books.js` 与 `electron/text-model-core.js`。

**macOS**：esbuild 打成 IIFE 包，由系统 JavaScriptCore 执行。

- `node apps/mac/tools/build-core-bundle.mjs` 生成并提交到 `apps/mac/Contents/Resources/shared-core/`
  （`core.js`、`bridge.js`、`polyfills.js`、`manifest.json`，`--check` 做漂移检查）。
- Swift 底座是 `SharedCoreRuntime.swift`，同步桥 `SharedCoreSyncBridge.swift`、解析桥 `SharedCoreParserBridge.swift`、
  位置与阅读文档薄桥 `ReaderCoreBridge.swift`（`CorePositionBridge` / `ReaderDocumentBuilder`）。

## 往这里加代码的规则

1. **不能 import 任何平台的包**（`@kit.*`、应用私有模块、Node 内置模块、`window`）。
   解析器和 `sync/` 都必须能在纯 Node 里跑——测试靠这一点把多端代码放在一起验证。
2. **ArkTS 严格兼容**：禁 `any`、显式参数/返回值类型、类字段初始化、避免对象展开等
   ArkTS 受限语法；跨平台差异通过接口注入（`WebDavTransport` / `SyncHost`），纯逻辑放 `.ts`，
   平台的 `.ets` 适配器调用它（Harmony `.ts` 不 import `.ets`）。
3. **测试自动发现**：测试放 `tests/*.test.mjs`，本包 `npm test`、`apps/harmony/tests/run-tests.mjs`
   与 `apps/android/web/run-tests.mjs` 都会自动打包运行，不需要再手工登记文件列表。
4. **安全默认值**：解析器输出 HTML 必须经过 `HtmlSanitizer` 白名单；读取云端快照必须校验
   `dataSha256`/`dataSize`（manifest 提供时）与严格 JSON 结构；解压必须有预算上限；修改解析或
   消毒行为时同步评估 `CORE_PARSER_VERSION` 缓存失效。
5. **黄金向量不手改**：规则改动按 `packages/spec/README.md` 流程先改参考实现与生成器，再重新生成向量。

## 平台壳怎么复用这些纯规则

HarmonyOS 与 Android 的 `ZenSyncService`（macOS 的 `ZenReaderSync`、Windows 的 `webdav.js` 同理）不写第二份
进度换算/JSON 字段/同步编排逻辑，而是**薄委托**调用 `SyncRules` / `ZenSyncEngine`。涉及本机状态的参数（PDF 或 CBZ 页数、文本模型、书架上显示的云端
百分比、持久化的 `objectID`）由调用方从本端 `BookService` / `LibraryBook` 取来传进去——core 从不
直接调用平台服务。取消同步调用 `engine.cancel()`（以及平台 transport 的 `cancel()`）。

## 同步引擎怎么分层

- `ZenSyncEngine`（core）：快照读写与重试退避、墓碑与保留期/锚定护栏、进度冲突规则（含 0% 回退）、
  下载与上传顺序、ETag `If-Match` / 404 `If-None-Match: *` 条件发布、412 三方 rebase（调用
  `SyncRebase` 与 `mergeTombstones`）与每轮一致摘要、提交成功后「只保留当前快照目录」的回收（新建 2 分钟内的快照目录不删）。
- `SyncHost`（各端实现一次）：书库读写、PDF/CBZ 页数与文本模型查询（CBZ 的 `pdfPageCountOf`
  返回漫画总页数）、文件大小/存在性与目录路径、原生文件哈希（平台侧已做分块流式/LRU 缓存）、
  设置读写、`yieldUi()`（让出事件循环）。

## HarmonyOS 与 Android 已知差异

- `objectID`：Harmony 与 Android 都把 `objectID` 持久化在 `LibraryBook.objectID` 上（core 引擎
  经 `SyncHost.objectIdOf/setObjectIdOf` 读写），重启后墓碑匹配一致。
- 大文件 I/O：上传统一走 `putFile`（`bodyPath`）、下载走 `downloadTo`（`destPath`）。Android
  走 Java OkHttp 原生流式文件收发；HarmonyOS NetworkKit `extraData` 上传只接受内存 ArrayBuffer，
  因此上传阶段用单份预分配缓冲（避免二次复制），下载用 `requestInStream` 边收边写 `.part` 后改名。
- 无 ETag 服务端：core 默认在写前再合并一次降级发布并在结果 `manifestWarning` 中注明；也可把
  `engine.requireEtag` 置为 `true` 要求严格条件写。

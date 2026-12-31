# @easyread/core

EasyRead 的 TypeScript 共享内核。目前 **HarmonyOS 与 Android 直接引用同一份
源码**，用同一个包名 `easyread_core` 导入；macOS 与 Windows 的原生实现通过
`packages/spec` 的协议规范与黄金向量与本内核的行为对齐。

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
    sync/
      WebDavUrl.ts                # 服务器地址归一化、两个根（accountUrl / rootUrl）的规则
      WebDavClient.ts             # WebDAV 协议客户端 + WebDavTransport 接口（超时/重试退避/ETag 透传、
                                  #   If-Match/If-None-Match 条件 PUT、读侧 dataSha256/dataSize 校验、
                                  #   按 createdAt 选最新快照、专用快照集合删除与安全 GC）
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

## 独立跑测试

```sh
cd packages/core
npm ci
npm test                 # 跑 tests/ 下全部 *.test.mjs
npm test -- parsers      # 可选：按文件名子串过滤套件（可传多个过滤词）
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

两端的 `ZenSyncService` 里不写第二份匹配/进度换算/JSON 字段逻辑，而是**薄委托**调用
`SyncRules` / `ZenSyncEngine`。涉及本机状态的参数（PDF 或 CBZ 页数、文本模型、书架上显示的云端
百分比、持久化的 `objectID`）由调用方从本端 `BookService` / `LibraryBook` 取来传进去——core 从不
直接调用平台服务。取消同步调用 `engine.cancel()`（以及平台 transport 的 `cancel()`）。

## 同步引擎怎么分层

- `ZenSyncEngine`（core）：快照读写与重试退避、墓碑与保留期/锚定护栏、进度冲突规则（含 0% 回退）、
  下载与上传顺序、ETag `If-Match` / 404 `If-None-Match: *` 条件发布、412 三方 rebase（调用
  `SyncRebase` 与 `mergeTombstones`）与每轮一致摘要、提交成功后 ≥7 天未引用快照目录回收。
- `SyncHost`（各端实现一次）：书库读写、PDF/CBZ 页数与文本模型查询（CBZ 的 `pdfPageCountOf`
  返回漫画总页数）、文件大小/存在性与目录路径、原生文件哈希（平台侧已做分块流式/LRU 缓存）、
  设置读写、`yieldUi()`（让出事件循环）。

## 两端已知差异

- `objectID`：Harmony 与 Android 都把 `objectID` 持久化在 `LibraryBook.objectID` 上（core 引擎
  经 `SyncHost.objectIdOf/setObjectIdOf` 读写），重启后墓碑匹配一致。
- 大文件 I/O：上传统一走 `putFile`（`bodyPath`）、下载走 `downloadTo`（`destPath`）。Android
  走 Java OkHttp 原生流式文件收发；HarmonyOS NetworkKit `extraData` 上传只接受内存 ArrayBuffer，
  因此上传阶段用单份预分配缓冲（避免二次复制），下载用 `requestInStream` 边收边写 `.part` 后改名。
- 无 ETag 服务端：core 默认在写前再合并一次降级发布并在结果 `manifestWarning` 中注明；也可把
  `engine.requireEtag` 置为 `true` 要求严格条件写。

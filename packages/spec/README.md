# @easyread/spec

四个 EasyRead 客户端共享的**云端同步协议**：规范 + 黄金测试向量。

HarmonyOS 与 Android 直接共用 `packages/core` 的 TypeScript 源码；Windows 在 Electron 主进程运行
由 esbuild 打出的 `shared-core.cjs`（同一内核）；macOS 通过 JavaScriptCore 运行同一内核的 IIFE 包
（平台原生薄桥接把结果映射回 `LibraryStore`）。此外 macOS 与 Windows 在测试目录保留纯 Swift/CJS
参考副本跑向量对照（`apps/mac/tests/support/*.swift` 与 `apps/windows/tools/shared-rules/`，
**不进生产包、生产协议逻辑全走 core**）。**四端都必须跑通同一组黄金向量**——任何一端把协议改歪了，CI 立刻红。

## 内容

| 文件 | 说明 | 手写还是生成 |
|---|---|---|
| `PROTOCOL.md` | 协议规范，**唯一权威定义** | 手写 |
| `fixtures/webdav-roots.json` | 服务器地址归一化、layout 选择、两个根的区分 | 手写 |
| `fixtures/canonical-payload.json` | 规范序列化的输入与期望输出 | 手写 |
| `fixtures/canonical-payload-strip-createdat.json` | `createdAt` 剥离前后的对照 | 手写 |
| `fixtures/snapshot-structure.json` | 快照正文的字段语义 | 手写 |
| `fixtures/manifest-structure.json` | manifest 字段与校验和关系 | 手写 |
| `fixtures/deletion-semantics.json` | 删除语义：哪些云端文件可以删、哪些必须留（含 orphan / 老化 orphan 用例，以及「活引用集」三来源：路径 / 哈希推导 / 顶层清单 `books[].remotePath`，大小写不敏感、无法判定归属时一律保留） | **手写的规范用例** |
| `fixtures/position-semantics.json` | 进度换算：PDF/CBZ 页码、章节加权百分比、`readText` 锚点、邻居搜索 | 生成（`build-vectors.mjs`） |
| `fixtures/tombstone-semantics.json` | `tombstones` 数组：收集去重、时间戳判定、并发合并与追加 | 生成（`build-vectors.mjs`） |
| `fixtures/snapshot-names.json` | 快照名正则兼容、UTC 时间戳解析与非法日历日期拒绝（§1.1） | 生成（`build-contract-vectors.mjs`） |
| `fixtures/sync-formats.json` | 四端同步格式扩展名唯一集合（§4.6） | 生成（`build-contract-vectors.mjs`） |
| `run-vectors.mjs` | 参考执行器（只用 Node 内置能力，自检向量与参考实现一致） | 手写 |
| `deletion-rule.mjs` | 删除文件规则的参考实现（也用于生成 Windows 测试对照 `.cjs`） | 手写 |
| `position-rule.mjs` | 进度换算规则的参考实现（据此生成 Windows 测试对照 `.cjs`） | 手写 |
| `tombstone-rule.mjs` | 墓碑数组规则的参考实现（据此生成 Windows 测试对照 `.cjs`） | 手写 |
| `snapshot-name-rule.mjs` | 快照目录名规范与 UTC 解析参考实现 | 手写 |
| `build-vectors.mjs` | 用参考实现重新生成 `position-semantics.json` 与 `tombstone-semantics.json` | 手写（生成器） |
| `build-contract-vectors.mjs` | 生成 `snapshot-names.json` 与 `sync-formats.json` | 手写（生成器） |

## 向量条目与生成方式

**一次跑完全部生成器**：

```sh
(cd packages/spec && npm run build)
# 等价于 node packages/spec/build-vectors.mjs && node packages/spec/build-contract-vectors.mjs
```

`npm run build` 会依次跑两个生成器，产出**四个生成物**：

| 生成器 | 产出 | 期望值从哪来 |
|---|---|---|
| `build-vectors.mjs` | `fixtures/position-semantics.json`、`fixtures/tombstone-semantics.json` | 用例输入写在生成器里，`expect` 由 `position-rule.mjs` / `tombstone-rule.mjs` 参考实现算出 |
| `build-contract-vectors.mjs` | `fixtures/snapshot-names.json`、`fixtures/sync-formats.json` | 用例输入写在生成器里，`expect` 由 `snapshot-name-rule.mjs` 参考实现算出（同步格式列表是四端约定的常量） |

`deletion-semantics.json` 里的 `agedOrphanCases` 只用快照条目判定活引用；顶层 `manifest.json`
的 `books[].remotePath` 是第三个来源，用例放在 `agedOrphanManifestCases` 里，执行时把它作为
第五个参数传给规则实现（`staleUnreferencedObjectPaths(entries, files, nowMs, minAgeMs, manifestRemotePaths)`）。

**其余六个 fixture 是手写的规范用例**（`webdav-roots.json`、`canonical-payload.json`、
`canonical-payload-strip-createdat.json`、`snapshot-structure.json`、`manifest-structure.json`、
`deletion-semantics.json`）：它们描述的是「协议长什么样」而不是「某个函数算出什么」，
由 `run-vectors.mjs` 与各端执行器直接对照参考实现来校验。**`deletion-semantics.json` 尤其不要生成**——
它是删除语义的权威用例来源（哪些云端文件可以删、哪些必须留，以及 orphan / 老化 orphan 的门槛）。

**手改生成物等于把 bug 写进规范**：改了参考实现或协议，要改生成器再重新生成，
然后让四端全部变绿。

## 跑向量

```sh
node packages/spec/run-vectors.mjs
```

当前输出 `248 passed, 0 failed`（随向量用例增减而变化）。加 `--json` 得到机器可读的结果。

本地还可以在**不写任何文件**的前提下检查「入库向量是否还与参考实现一致」：

```sh
node scripts/verify-all.mjs --quick --only=spec
```

它会把 `packages/spec` 整棵树复制到临时目录、在副本里跑 `npm run build`，再逐个文件比对 sha256，
**不会改写仓库里的 fixtures**；不一致会报「向量被手改或参考实现与向量不一致」。

`packages/core` 本身也可以不借助平台目录直接跑全部共享测试（自动发现 `packages/core/tests/*.test.mjs`）：

```sh
(cd packages/core && npm ci && npm test)
```

## 各端怎么用

客户端测试**必须**读 `fixtures/` 下的向量，而不是自己造数据。
典型做法：

1. 读向量文件；
2. 用本端实现跑一遍；
3. 与 `expect` 逐字段比对。

向量里同时存 `inputText`（原始 JSON 文本）和期望的规范形式。
存原始文本是为了固定输入的字节形状（键顺序、空白、数字写法等），避免各端先解析成原生对象再序列化时提前改写输入。
注意规范序列化本身**不区分** `-0` 与 `0`：按 `PROTOCOL.md` §3.1 规定，负零统一归一化为正零输出 `"0"`
（`JSON.stringify(-0)` 也是 `"0"`，`fixtures/canonical-payload.json` 里的 `negative zero is normalized to positive zero` 用例钉死了这一点）。

## 改动协议的正确姿势

1. 改 `PROTOCOL.md`；
2. 改参考实现与各端实现（共用 `packages/core` 的两端改 core 即可）；
3. **重新生成**向量（不是手改期望值）：
   - `position-semantics.json` 与 `tombstone-semantics.json` 的输入用例与 `models` 在
     `build-vectors.mjs` 中维护，`expect` 由参考实现生成；
   - `snapshot-names.json` 与 `sync-formats.json` 在 `build-contract-vectors.mjs` 中维护；
   - 统一在 `packages/spec` 下执行 `npm run build`（或在仓库根执行
     `node packages/spec/build-vectors.mjs && node packages/spec/build-contract-vectors.mjs`）；
   - 若改了 `position-rule.mjs`、`tombstone-rule.mjs` 或 `deletion-rule.mjs`，再执行
     `node apps/windows/tools/sync-shared-rules.mjs` 刷新 Windows 测试对照副本
     `apps/windows/tools/shared-rules/*.cjs`（仅供 `tools/*-test.js` 对照，生产走 core；
     Windows `npm test` 首步 `--check` 与 CI 会拒绝未刷新的副本）；
4. 让四端测试全绿（所有 core 测试文件都会被本包、Harmony 与 Android 的运行器自动发现）：
   - `node packages/spec/run-vectors.mjs`；
   - `(cd packages/core && npm test)`；
   - `(cd apps/harmony/tests && npm test)` 与 `(cd apps/android/web && npm test)`；
   - `(cd apps/windows && node tools/protocol-vectors-test.js && node tools/deletion-test.js)`（完整回归跑 `npm test`）；
   - `(cd apps/mac && ./tests/run-protocol-vectors.sh)`。

仓库 CI（`protocol.yml`）还会重跑 `npm run build` 并断言 `fixtures/` 无未提交 diff，确保入库向量
一定来自生成器而不是手改期望值。

期望值永远是实现的产物。手写期望值等于把 bug 写进规范。

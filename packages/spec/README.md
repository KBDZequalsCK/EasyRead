# @easyread/spec

四个 EasyRead 客户端共享的**云端同步协议**：规范 + 黄金测试向量。

HarmonyOS 与 Android 直接共用 `packages/core` 的 TypeScript 源码；macOS（Swift）与
Windows（CommonJS）使用各自原生实现。无论共用源码还是各自实现，**四端都必须跑通同一组
向量**——任何一端把协议改歪了，CI 立刻红。

## 内容

| 文件 | 说明 |
|---|---|
| `PROTOCOL.md` | 协议规范，**唯一权威定义** |
| `fixtures/webdav-roots.json` | 服务器地址归一化、layout 选择、两个根的区分 |
| `fixtures/canonical-payload.json` | 规范序列化的输入与期望输出 |
| `fixtures/canonical-payload-strip-createdat.json` | `createdAt` 剥离前后的对照 |
| `fixtures/snapshot-structure.json` | 快照正文的字段语义 |
| `fixtures/manifest-structure.json` | manifest 字段与校验和关系 |
| `fixtures/deletion-semantics.json` | 删除语义：哪些云端文件可以删、哪些必须留 |
| `fixtures/position-semantics.json` | 进度换算：PDF/CBZ 页码、章节加权百分比、`readText` 锚点、邻居搜索 |
| `fixtures/tombstone-semantics.json` | `tombstones` 数组：收集去重、时间戳判定、并发合并与追加 |
| `fixtures/snapshot-names.json` | 快照名正则兼容、UTC 时间戳解析与非法日历日期拒绝（§1.1） |
| `fixtures/sync-formats.json` | 四端同步格式扩展名唯一集合（§4.6） |
| `run-vectors.mjs` | 参考执行器（只用 Node 内置能力，自检向量与参考实现一致） |
| `deletion-rule.mjs` | 删除文件规则的参考实现 |
| `position-rule.mjs` | 进度换算规则的参考实现（Windows 据此生成 vendored `.cjs`） |
| `tombstone-rule.mjs` | 墓碑数组规则的参考实现（Windows 据此生成 vendored `.cjs`） |
| `snapshot-name-rule.mjs` | 快照目录名规范与 UTC 解析参考实现 |
| `build-vectors.mjs` | 用参考实现重新生成 `position-semantics.json` 与 `tombstone-semantics.json` |
| `build-contract-vectors.mjs` | 生成 `snapshot-names.json` 与 `sync-formats.json` |

## 跑向量

```sh
node packages/spec/run-vectors.mjs
```

当前输出 `211 passed, 0 failed`（随向量用例增减而变化）。加 `--json` 得到机器可读的结果。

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
存原始文本是有原因的：`JSON.stringify(-0)` 会输出 `"0"`，符号就丢了，
而规范序列化必须区分 `0` 和 `-0`。

## 改动协议的正确姿势

1. 改 `PROTOCOL.md`；
2. 改参考实现与各端实现（共用 `packages/core` 的两端改 core 即可）；
3. **重新生成**向量（不是手改期望值）：
   - `position-semantics.json` 与 `tombstone-semantics.json` 的输入用例与 `models` 在
     `build-vectors.mjs` 中维护，`expect` 由参考实现生成；
   - `snapshot-names.json` 与 `sync-formats.json` 在 `build-contract-vectors.mjs` 中维护；
   - 统一在 `packages/spec` 下执行 `npm run build`（或在仓库根执行
     `node packages/spec/build-vectors.mjs && node packages/spec/build-contract-vectors.mjs`）；
   - 若改了 `position-rule.mjs` 或 `tombstone-rule.mjs`，再执行
     `node apps/windows/tools/sync-shared-rules.mjs` 刷新 Windows 的 vendored `.cjs`
     （Windows `npm test` 首步 `--check` 与 CI 会拒绝未刷新的副本）；
4. 让四端测试全绿（所有 core 测试文件都会被本包、Harmony 与 Android 的运行器自动发现）：
   - `node packages/spec/run-vectors.mjs`；
   - `(cd packages/core && npm test)`；
   - `(cd apps/harmony/tests && npm test)` 与 `(cd apps/android/web && npm test)`；
   - `(cd apps/windows && node tools/protocol-vectors-test.js && node tools/deletion-test.js)`（完整回归跑 `npm test`）；
   - `(cd apps/mac && ./tests/run-protocol-vectors.sh)`。

仓库 CI（`protocol.yml`）还会重跑 `npm run build` 并断言 `fixtures/` 无未提交 diff，确保入库向量
一定来自生成器而不是手改期望值。

期望值永远是实现的产物。手写期望值等于把 bug 写进规范。

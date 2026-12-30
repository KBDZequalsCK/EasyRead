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
| `fixtures/position-semantics.json` | 进度换算：PDF `readPage`、章节加权百分比、`readText` 锚点、邻居搜索 |
| `fixtures/tombstone-semantics.json` | `tombstones` 数组：收集去重、时间戳判定、并发合并与追加 |
| `run-vectors.mjs` | 参考执行器（只用 Node 内置能力，自检向量与参考实现一致） |
| `deletion-rule.mjs` | 删除文件规则的参考实现 |
| `position-rule.mjs` | 进度换算规则的参考实现 |
| `tombstone-rule.mjs` | 墓碑数组规则的参考实现 |
| `build-vectors.mjs` | 用参考实现重新生成 `position-semantics.json` 与 `tombstone-semantics.json` 的 `expect` |

## 跑向量

```sh
node packages/spec/run-vectors.mjs
```

输出 `159 passed, 0 failed`。加 `--json` 得到机器可读的结果。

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
     `build-vectors.mjs` 中维护，`expect` 由参考实现生成。改输入用例也请改 `build-vectors.mjs`，
     然后运行 `node packages/spec/build-vectors.mjs`；
   - 其余向量按其各自的生成方式从实现产出；
4. 让四端测试全绿：
   - `node packages/spec/run-vectors.mjs`；
   - `(cd apps/harmony/tests && npm test)` 与 `(cd apps/android/web && npm test)`（含 `packages/core/tests/sync-rules.test.mjs`）；
   - `(cd apps/windows && node tools/protocol-vectors-test.js && node tools/deletion-test.js)`；
   - `(cd apps/mac && ./tests/run-protocol-vectors.sh)`。

期望值永远是实现的产物。手写期望值等于把 bug 写进规范。

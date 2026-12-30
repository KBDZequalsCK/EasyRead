# ZenReader WebDAV 同步协议

EasyRead 的四个客户端（macOS / Windows / HarmonyOS / Android）在云端共享同一份
WebDAV 书库和阅读进度。本文是该协议的**唯一权威定义**。

任何一端修改协议，都必须：

1. 改动本文；
2. 同步更新 `fixtures/` 下的黄金测试向量；
3. 让四个客户端的协议测试全部通过。

四个客户端使用完全不同的技术栈（Swift / CommonJS / ArkTS / TypeScript），
无法共享实现代码，因此**共享的是这份规范和这组向量**。向量由
`packages/spec/run-vectors.mjs` 执行，各端各自实现同一组断言。

---

## 1. 云端目录结构

有两种同步目录（layout），由用户在设置中选择：

| layout | 目录 | 用途 |
|---|---|---|
| `EasyRead` | `EasyRead/` | EasyRead 私有目录，不与手机端互通 |
| `ZenReader/v1` | `ZenReader/v1/` | 与极简阅读（ZenReader）手机 App 互通 |

选择 `ZenReader/v1` 时，数据可以被 iPhone 上的极简阅读读取；选择 `EasyRead`
时，两个应用互不干扰。切换目录**只影响之后的同步**，不会搬移或删除另一个目录里的
任何文件。

### 1.1 目录树

以 `rootUrl`（= 账号根 + layout）为基准：

```
<rootUrl>/
  manifest.json                  # 顶层清单，指向最新快照
  snapshots/
    <snapshotRoot>/
      manifest.json              # 该快照自己的清单
      readerzen.json             # 快照正文（书籍 + 阅读进度）
    <snapshotRoot>/
      ...
  objects/
    books/<sha256>.<ext>         # 书籍二进制，按内容哈希存放
    covers/<sha256>.<png>        # 封面
```

`snapshotRoot` 的命名规则：`snapshots/<yyyyMMdd-HHmmss>-<短哈希>`。

每次上传或下载写入**一个新快照**，从不覆盖旧快照。历史在 `manifest.json` 的
`snapshots` 数组里保留最近 20 条。

### 1.2 两个根不能混用

实现必须区分：

- `accountUrl` —— 用户填写的账号根，始终以 `/` 结尾；
- `rootUrl` —— `accountUrl` + 选定的 layout，始终以 `/` 结尾。

**集合（目录）创建在 `accountUrl` 之下**，**文件请求走 `rootUrl`**。
把两者混用会产生 `.../ZenReader/v1/ZenReader/v1` 这样的重复路径。

向量 `webdav-roots.json` 覆盖了这条规则的全部边界情况。

### 1.3 服务器地址归一化

用户粘贴的地址可能已经带了 layout 后缀，实现必须：

1. 去掉 `?query` 和 `#fragment`；
2. 去掉结尾的 `/`；
3. 剥离结尾的 `EasyRead` / `ZenReader` / `ZenReader/v1` 路径段（**循环剥离**，
   所以 `ZenReader/v1/ZenReader/v1/` 会塌缩回账号根）；
4. 重新拼上 `/` 得到 `accountUrl`；
5. 拼上选定的 layout 得到 `rootUrl`。

选定的 layout **优先于**粘贴的地址里的后缀：粘贴
`https://dav.jianguoyun.com/dav/ZenReader/v1/` 而选择 `EasyRead`，结果是
`https://dav.jianguoyun.com/dav/EasyRead/`。

**只有本机地址允许 HTTP。** `127.0.0.1`、`localhost`、`[::1]` 之外的明文 HTTP
地址必须被拒绝——服务器地址里带的就是账号密码。

---

## 2. 快照正文 `readerzen.json`

正文是一个 JSON 对象，描述书库内容和阅读进度。

### 2.1 顶层结构

```json
{
  "app": "readerZen",
  "formatVersion": 1,
  "files": [ ... ],
  "tombstones": [ ... ],
  "deviceId": "…",
  "createdAt": 1764000000000
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `app` | string | 固定 `"readerZen"`，标识书写方 |
| `formatVersion` | number | 快照格式版本，当前为 `1` |
| `files` | array | 书籍与进度记录 |
| `tombstones` | array | 删除记录，见 §2.3 |
| `deviceId` | string | 写入本次快照的设备标识 |
| `createdAt` | number | 毫秒时间戳 |

> **注意**：数组名是 `files`，不是 `books`。四个客户端（以及手机端极简阅读）
> 都用 `files`。

### 2.2 书籍记录（`files` 条目）

```json
{
  "objectID": "a1b2c3d4",
  "displayName": "三体",
  "fileType": "epub",
  "fileSize": "1234567",
  "progress": 42.5,
  "readPage": 12,
  "readChapter": 0,
  "readText": "…",
  "isRemove": 0,
  "createdAt": 1764000000000,
  "updatedAt": 1764000000000,
  "extraJSON": "{\"webdav\":{\"path\":\"objects/books/<sha256>.epub\",\"sha256\":\"…\"}}"
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `objectID` | string | 稳定标识，用于跨快照匹配同一本书 |
| `displayName` | string | 书架上显示的名字，不含扩展名 |
| `fileType` | string | 小写格式标识，如 `epub`、`pdf` |
| `fileSize` | string | 字节数。**是字符串**，不是数字 |
| `progress` | number | 阅读进度百分比，见 §2.4 |
| `readPage` | number | 0 基页码，仅分页格式有意义 |
| `readChapter` | number | 章节号 |
| `readText` | string | 文本锚点，用于换算成本机字符位置，可缺省 |
| `isRemove` | number | `1` 表示墓碑（已删除），`0` 表示正常 |
| `createdAt` / `updatedAt` | number | 毫秒时间戳 |
| `extraJSON` | string | **JSON 字符串**（不是对象），内含 WebDAV 路径 |

`extraJSON` 解开后形如：

```json
{
  "schemaVersion": 1,
  "webdav": {
    "accountKey": "…",
    "path": "objects/books/<sha256>.epub",
    "sha256": "…",
    "syncedAt": 1764000000000
  }
}
```

`webdav.path` 是这本书在服务器上的**实际位置**，删除文件时要用到它。

### 2.3 删除记录（`tombstones` 条目）

```json
{
  "entity": "file",
  "objectID": "a1b2c3d4",
  "deletedAt": 1764000000000
}
```

`entity` 目前只有 `"file"` 一种。重复的 `objectID` 只保留最早的一条。

### 2.4 进度语义

不同格式的进度口径不同，这是四端必须一致的地方：

- **PDF**：`progress = readPage / (pageCount - 1)`，钳制到 `[0, 1]`，再乘 100；
  `readPage` 是 0 基页码。页数为 1 时进度按 `readPage` 本身处理。
- **文本类格式**（TXT / EPUB / MD / RTF / DOCX / FB2）：`progress` 是
  **章节加权百分比**，不是字符比例。
- **MOBI / AZW / AZW3**：同样按章节加权，但转换时需要搜索相邻章节，因为
  这几种格式的章节锚点比其它格式更容易漂移。

`readText` 保存一段文本锚点（句子片段），用于把百分比换算成本机的字符位置。
换算依赖本机的文本模型（章节划分、字符总数），因此**同一本书在不同设备上的
`progress` 相同，`readText` 锚点可能不同**——这是正常的，不要把它当成不一致。

---

## 3. 校验和：规范序列化

**这是整个协议最容易出错、也是历史上真正出过问题的地方。**

`manifest.json` 里的 `dataSha256` 和 `dataSize` **不是**上传文件的字节，
而是下面这个**规范载荷**的字节：

1. 取出 `readerzen.json` 的 JSON 对象；
2. **删除顶层的 `createdAt`**（时间戳由 manifest 自己携带，不参与校验）；
3. 用**规范序列化**规则把它转成紧凑字节串；
4. 对这些字节做 SHA-256，得到 `dataSha256`；字节数就是 `dataSize`。

如果直接对上传的文件字节做哈希，手机端会以「WebDAV数据校验失败」拒绝每一个
Mac 快照——尽管 manifest 自身是自洽的。这个 bug 已经发生过一次，不要重蹈覆辙。

### 3.1 规范序列化规则

必须与 Apple Foundation 的 `JSONSerialization` 行为**逐字节一致**：

| 规则 | 说明 |
|---|---|
| 键排序 | 对象键按**字节序**升序排列 |
| 紧凑格式 | 无空白、无换行 |
| 斜杠转义 | 所有 `/` 转义成 `\/` |
| 数字格式 | C 的 `printf("%.17g")` |
| 负零 | 规范化为正零，输出 `0` |
| 字符串转义 | `"`、`\`、`/`、`\b`、`\f`、`\n`、`\r`、`\t`，以及 `< 0x20` 的控制字符转成 `\u00XX` |

**数字格式**是最容易出错的一条。普通 `JSON.stringify` 用的是最短往返表示，
和 `%.17g` 不同。例如 `0.1`：

- `JSON.stringify(0.1)` → `0.1`
- `%.17g` → `0.10000000000000001`

**普通 JSON 往返会改变数字和斜杠的形状，因此不能用来做校验。**
必须实现与 Foundation 等价的序列化器。

**负零**需要单独说明。四端对 `-0` 的处理原本不一致：Foundation 的
`JSONSerialization` 在**解析**时丢掉符号（`-0` 变成 `0`），而 Harmony 和
Android 的解析器保留符号。同一份 JSON 在两端的规范形式因此不同，校验和
也对不上。

规范形式统一把负零**规范化为正零**，输出 `0`。这样无论端是「从内存对象
序列化」还是「解析 JSON 再序列化」，结果都一样。

各端的现有实现：

| 端 | 实现 |
|---|---|
| macOS | `JSONSerialization.data(withJSONObject:options:[.sortedKeys])` |
| HarmonyOS / Android | `packages/core` 的 `ZenJson` 模块（`canonical()`） |
| Windows | `electron/zen-json.js`（待从 `packages/core` 迁入） |

`fixtures/canonical-payload.json` 给出规范序列化的黄金输入输出。

### 3.2 manifest 自身的字节形状

`manifest.json` **文件本身**是 pretty-printed 且键排序的（ZenReader 就是这么
写的）。它和校验和描述的规范载荷是**两回事**：

- 文件字节：漂亮打印 + 键排序；
- `dataSha256` / `dataSize`：第 3.1 节的紧凑规范载荷。

`manifest.json` 的字段：

| 字段 | 说明 |
|---|---|
| `app` | 固定 `"readerZen"` |
| `books` | 书籍数组（与正文同步） |
| `covers` | 封面数组 |
| `createdAt` | 毫秒时间戳 |
| `createdAtText` | 可读时间戳 |
| `dataPath` | 快照正文路径，如 `snapshots/<root>/readerzen.json` |
| `dataSha256` | 规范载荷的 SHA-256 |
| `dataSize` | 规范载荷的字节数 |
| `formatVersion` | 当前为 `3` |
| `snapshotRoot` | 快照目录名 |
| `snapshots` | 历史快照数组，保留最近 20 条 |

---

## 4. 同步语义

### 4.1 上传

1. 收集本地书籍，计算内容哈希，缺的书上传到 `objects/books/`；
2. 写一个新的 `readerzen.json` 快照；
3. 写该快照的 `manifest.json`；
4. 写顶层 `manifest.json`，指向新快照。

**每一步都写新快照，绝不覆盖旧快照。**

### 4.2 下载

1. 读顶层 `manifest.json`，拿到 `dataPath`；
2. 读 `dataPath` 指向的 `readerzen.json`；
3. 按第 3 节重算规范载荷，校验 `dataSha256` 和 `dataSize`；
4. 按需下载书籍文件。

`manifest.json` 返回 404 表示**云端书库为空**，这是一个正常状态，不是错误。
其他错误码要当错误处理。

### 4.3 合并

从快照识别一本书的依据（任一命中即可）：`objectID`、`sha256`、文件路径、显示名。

**关键规则**：一个本地记录在快照里**既不存在、也没有墓碑**，等价于**该书已被
删除**。因此删除的传播依赖这个规则——快照必须携带墓碑（`isRemove: true`），
否则删除操作无法跨设备生效。

墓碑扫描**必须以快照描述的是同一个书库为前提**（例如 `app` 和 `formatVersion`
匹配）。否则快照被替换成另一个书库时，会把整库书籍误判为已删除。

### 4.4 删除书籍：快照与文件

用户选择「从云端删除」时，客户端要**按顺序**做两件事：

**第一步，写墓碑快照。** 在新的快照里把对应的 `files` 条目标上
`isRemove = 1` 和 `deleteDate`，并在 `tombstones` 里追加一条
`entity = "file"` 的记录。老快照不动。

**第二步，删除云端文件。** 墓碑快照写成功后，对这本书在
`extraJSON.webdav.path` 指向的对象发 WebDAV `DELETE`，把空间真正还回来。

顺序不能颠倒：先删文件再写快照，一旦快照写失败，这本书就会从服务器上消失
却没有任何记录，其他设备无从知晓它被删过。

**文件是内容寻址的**（`objects/books/<sha256>.<格式>`），所以同一本书被添加
两次时两个条目会指向同一个文件。只有在**没有任何其它未删除的条目**引用同一个
路径时，才可以删这个文件；否则另一条记录会指向一个不存在的文件。

删文件失败**不算删除失败**：墓碑已经写好，这本书在所有设备上都已经从书架消失，
剩下的只是一个占空间的孤儿文件。此时应当提示删除已完成，但云端文件没能清理。

删掉文件后，老快照仍然保留，但那本书的**内容**已经取不回来了——老快照只记
着书名、大小和进度。

### 4.5 「移出书架」与「删除本地副本」

这两个操作**只影响本机**，不写快照也不碰云端文件：

- 「移出书架」：删掉本机的书架记录，文件保留。下次同步会重新下载。
- 「删除本地副本」：删掉本机下载的缓存文件，云端文件和书架记录都保留。

只有「从云端删除」才会写墓碑并删云端文件。

---

## 5. 兼容性

- 客户端**必须**能读取 `formatVersion` 小于自己的快照，遇到未知字段要忽略而不是报错。
- 快照格式的破坏性变更需要提升 `formatVersion`。
- `EasyRead` 和 `ZenReader/v1` 两个 layout 的**正文格式完全相同**，区别只在目录名。
  切换 layout 相当于换了一个空书库，不会自动迁移数据。

---

## 6. 测试向量

`packages/spec/fixtures/` 下的文件是黄金数据：

| 文件 | 覆盖内容 |
|---|---|
| `webdav-roots.json` | 服务器地址归一化、layout 选择、两个根的区分 |
| `canonical-payload.json` | 规范序列化的输入与期望输出 |
| `snapshot-structure.json` | 快照正文的结构与字段语义 |
| `manifest-structure.json` | manifest 字段与校验和关系 |
| `deletion-semantics.json` | 删除语义：哪些云端文件可以删、哪些必须留 |

各端的协议测试**必须**读这些向量。端上的实现如果和向量不一致，就是实现错了，
不是向量错了。

`packages/spec/run-vectors.mjs` 是参考执行器：

```sh
node packages/spec/run-vectors.mjs
```

它用 Node 内置能力独立实现了向量断言，作为各端实现的对照基准。

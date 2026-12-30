# ZenReader WebDAV 同步协议

EasyRead 的四个客户端（macOS / Windows / HarmonyOS / Android）在云端共享同一份
WebDAV 书库和阅读进度。本文是该协议的**唯一权威定义**。

任何一端修改协议，都必须：

1. 改动本文；
2. 同步更新 `fixtures/` 下的黄金测试向量；
3. 让四个客户端的协议测试全部通过。

HarmonyOS 与 Android 直接共享 `packages/core` 中的同一份 TypeScript 实现；
macOS（Swift）和 Windows（CommonJS）使用各自的原生实现。**所有客户端都必须
通过 `fixtures/` 下的同一组黄金向量**。向量由 `packages/spec/run-vectors.mjs`
做参考自检，各端测试读取同一批 JSON 文件做断言。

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
  "progress": "42.5",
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
| `progress` | string | 阅读进度百分比（数字字符串，如 `"42.5"`），见 §2.4。**读取端也必须接受 number** |
| `readPage` | number | PDF 的 0 基页码。文本写入端也会填章内字符偏移，但文本读取端以 `progress` + `readText` 换算为准，不直接读它 |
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

`entity` 目前只有 `"file"` 一种（缺省按 `"file"` 处理，比较时忽略大小写与首尾空白）。规则：

- 解析时按 `objectID` 去重：`deletedAt` 优先取**正数时间戳**，多个正数取**最早**的一个；
  只有非正数（0 或缺失）时保留首个非正值。
- **保留与合并**：发布新快照时必须保留已有的 `tombstones` 数组，不得重写为一个不含它的新对象。
  并发发布合并（例如 ETag 冲突重试时的 rebase）时，`tombstones` 列表按 `objectID` 取并集，
  同样按上面的 `deletedAt` 优先级去重——**任何一端发布都不得弄丢别的设备写的墓碑记录**。
- `tombstones` 中的非 `file` 类型记录原样保留，不擅自删除。

### 2.4 进度语义

不同格式的进度口径不同，这是四端必须一致的地方（黄金向量 `position-semantics.json` 逐条固定了换算结果）：

- **`progress` 的线上类型**：写入端一律写**数字字符串**（如 `"42.5"`、`"10.0"`，数值等价；负零写 `"0"`），
  读取端必须同时接受数字字符串和 JSON number，并按 §2.4 下面的数值规则使用。
- **PDF**：
  - 本地位置用线性页比例表示：`fraction = readPage / (pageCount - 1)`（0 基页码，钳制到 `[0, 1]`）。
  - 写入快照：仅当 `pageCount > 1` 时生成 payload；`readPage = round(clamp(fraction, 0, 1) * (pageCount - 1))`，
    `progress = String((readPage + 1) / pageCount * 100)`。
  - 读取快照（`pageCount` 为本机页数）：当 `readPage` 是有效数字（`>= 0`）且本机 `pageCount > 1` 时，
    **优先用 `readPage`**，`fraction = clamp(readPage / (pageCount - 1), 0, 1)`——不要用 `progress` 覆盖它，
    因为 `readPage` 才是精确页码。其余情况回退到 `clamp(percent / 100, 0, 1)`。
- **文本类格式**（TXT / EPUB / MD / RTF / DOCX / FB2 等）：`progress` 是**章节加权百分比**，
  不是整书字符比例（章节长度常常差很多）。设本机文本模型有 `N` 个非空章节，第 `i` 章从整书偏移
  `start` 开始、长度 `length`（各章文本首尾相接，`totalLength` 为各章长度之和）：
  - 字符位置 `offset` → 百分比：`percent = (chapterIndex + offsetInChapter / max(chapter.length, 1)) / max(N, 1) * 100`。
    给定本地字符比例 `fraction`（`[0,1]`），`target = clamp(round(clamp(fraction, 0, 1) * totalLength), 0, totalLength - 1)`，
    落在哪一章就取哪一章，`readChapter = chapterIndex`，`readPage = offsetInChapter`。
  - 百分比 → 本地字符比例 `fraction`：
    - `percent <= 0` → `0`；`percent >= 100` → `1`（这两种情况不需要文本模型）。
    - `chapterPosition = percent / 100 * N`；`chapterIndex = clamp(floor(chapterPosition), 0, N - 1)`；
      `fractionInChapter = clamp(chapterPosition - chapterIndex, 0, 1)`；
      `offsetInChapter = min(round(fractionInChapter * max(chapter.length, 1)), chapter.length)`。
    - 若 `readText` 非空：先在目标章内做字面 `indexOf` 查找，命中则把 `offsetInChapter` 改成命中位置。
    - **邻居章节搜索只对 MOBI / AZW / AZW3 开启**：章内没找到时按 `[-3, -2, -1, 1, 2, 3]` 顺序搜索
      邻居章节的 `readText`（越界跳过），命中即采用该邻居章与偏移。
    - 本地字符比例 = `clamp(min(chapter.start + offsetInChapter, totalLength - 1) / totalLength, 0, 1)`。
    - 本机没有文本模型（或模型为空）时回退 `clamp(percent / 100, 0, 1)`。
- **本地阅读位置写入锚点（locatorText）**：若本机阅读器在刚读到的位置附近记录了文本片段 `locatorText`，
  且它的捕获位置 `locatorProgress` 满足 `locatorProgress >= 0 && |locatorProgress - clampedFraction| <= 0.01`
  （注意浮点误差，容差比较直接用这两个数计算），优先用 `readText` 锚点定位而不是纯比例定位：
  先按 `readText.trim()` 全书字面搜索，命中多次时取绝对字符偏移最接近 `fraction * totalLength` 的一处；
  全部未命中再把连续空白折叠成单个空格重试一次（偏移映射回原字符串位置）。仍找不到才回退到上面的比例定位。
  锚点定位得到的 `readText` 就是锚点本身；比例定位得到的 `readText` 是从当前位置起截取 64 字符、去掉开头空白后的**前 12 个字符**（允许为空串）。
- **书架显示百分比（shownPercent）**：若本机当前书架百分比来自云端且有效（`shownPercent >= 0`，以 0..1 小数传入），
  写入 `progress` 时保留它（`percent = clamp(shownPercent * 100, 0, 100)`），但 `readPage` / `readChapter` / `readText`
  仍按本机位置计算——显示值与阅读器坐标分开保存（显示用 `zenProgress`，本机恢复用 `progress` / `textProgress`）。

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
| Windows | `electron/zen-json.js`（CommonJS 实现，跑同一组向量） |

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
但**删除（墓碑）匹配只能用硬标识**（`objectID`、路径、`sha256`，绝不用标题模糊猜测来删本地书），
云端删除作用的对象范围是各端的云端书架记录（例如 HarmonyOS/macOS 的 `jianguoyun` 来源，
Windows 的 `webdav` 来源；从本机文件夹导入的书即使内容相同也不能被云端墓碑删掉）。

删除通过**两层墓碑**传播，缺一不可：

1. **`files` 条目上的 `isRemove`**（非零即视为已删除，规范写法是数字 `1`）：条目在保留期内留在
   `files` 里，`isRemove = 1` 并带 `deleteDate` 与最新 `updatedAt`。删除是最高优先级的操作：
   **一台设备上的后续阅读进度编辑绝不能把另一条删除墓碑顶回存活状态**。
2. **顶层 `tombstones` 数组**：条目被过保留期的客户端清除后，删除记录只活在这里。条目或本机云端书架书
   按 `objectID` 命中墓碑时，仅当 `deletedAt <= 0` 或 `entry.updatedAt <= deletedAt` 才视为已删除
   （`updatedAt > deletedAt` 说明删除之后有更新的重建/修改，墓碑不杀新记录）。下载时也必须跳过这种
   「`isRemove` 为 0 但已被 `tombstones` 判死」的条目，避免把已删除的书重新下回来。

**缺失条目的清理（vanished sweep）必须有防误删护栏**，不能简单地「不在快照里就删」：

- 空快照、或者没有任何一个本机云端记录还出现在快照里的**外来快照**（例如刚切换了 layout），
  绝不允许据此清空书架。客户端要求至少一个本机云端身份仍在快照中出现（锚定），或快照非空且只清理
  云端缓存路径下的书。
- 只清理云端来源的镜像记录。Windows 还要求该书至少一次被确认出现在云端（`cloudSeenAt`），
  保证刚导入但上传尚未写进 manifest 的书不会被误删。`isRemove` 非零的墓碑记录优先于缺失清理执行。
- 墓碑数组本身不受上述「非空 files」限制：只要 `tombstones` 记录有效且满足时间戳规则，就可以删除对应云端书架书。

**阅读进度冲突合并**（纯位置换算见 §2.4）：

- 两边都有可靠时间戳时按时间戳决定新旧（云端常用 `updatedAt` 或 `progressUpdatedAt`；同毫秒冲突可用
  `deviceId` 字典序打破平局）。新时间戳的一方获胜——**包括把进度往回退到 0%（第一页）**，不能当成倒退丢弃。
- 没有时间戳的旧记录保持单调：百分比更大的一方上传，更小的不回退本地（已上传过的条目 Windows 会写入时间戳，
  后续即按时间戳处理）。
- 显式「上传到云端」模式下，HarmonyOS/Android/macOS 对本机有阅读记录的书直接以本机位置为准；
  Windows 在合并式上传中仍按时间戳决定每个条目的进度胜负。

### 4.4 删除书籍：快照与文件

用户选择「从云端删除」时，客户端要**按顺序**做两件事：

**第一步，写墓碑快照。** 在新的快照里把对应的 `files` 条目标上
`isRemove = 1`、`deleteDate` 和最新的 `updatedAt`（删除比之后读到一半的进度更重要，
旧 `updatedAt` 会让别的设备把书复活），并在 `tombstones` 里按 §2.3 规则补上一条
`entity = "file"` 的记录（已有同一 `objectID` 记录则不重复追加）。老快照不动。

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

- 客户端**必须**能读取 `formatVersion` 小于自己的快照，遇到未知字段要忽略而不是报错；改写快照时也应保留
  顶层已知与未知的其他字段（例如 `tombstones`），只覆盖自己维护的字段。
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
| `position-semantics.json` | 进度换算语义（§2.4）：PDF 页码与百分比、文本章节加权百分比、`readText` 锚点、邻居章节搜索 |
| `tombstone-semantics.json` | `tombstones` 数组语义（§2.3、§4.3）：收集去重、`isTombstoned` 时间戳判定、并发合并与追加 |

各端的协议测试**必须**读这些向量。端上的实现如果和向量不一致，就是实现错了，
不是向量错了。

`packages/spec/run-vectors.mjs` 是参考执行器：

```sh
node packages/spec/run-vectors.mjs
```

它用 Node 内置能力独立实现了向量断言，作为各端实现的对照基准。

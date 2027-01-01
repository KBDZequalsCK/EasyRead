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

**新快照目录名规范格式**：`snapshots/<yyyyMMdd-HHmmss-SSS>-<6位小写hex>`，其中
`yyyyMMdd-HHmmss-SSS` 是 **UTC** 时间（`SSS` 为 3 位毫秒），后缀为 6 位十六进制随机串，
避免两台设备同一毫秒写入同一个目录互相覆盖。

兼容与解析规则（黄金向量 `snapshot-names.json` 固定）：

- 客户端列目录识别快照名时必须接受正则 `^\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?$`
  （即兼容旧三段名 `yyyyMMdd-HHmmss-SSS` 以及带 hex 后缀的名字），拒绝其他目录与路径。
- 解析时间戳时只取前 19 个字符 `yyyyMMdd-HHmmss-SSS` 按 **UTC** 解析并忽略后缀；
  必须做日历分量回读校验（拒绝 `2` 月 `29` 日非闰年、`2` 月 `31` 日、`13` 月等会被
  `Date` 自动进位的值），且 epoch 毫秒必须为正数；非法名字解析结果为无效。
- **选“最新快照”**：优先读顶层 `manifest.json` 的 `dataPath` 指向的快照；**根清单存在却缺
  `dataPath` 是错误**（红线 5），只有根清单 404 或 `dataPath` 所指正文 404 时才允许回退列目录。
  回退时把**全部合法快照名**按名字解析出的时间戳排序作为候选（**不得**只取名字排序靠前的若干个），
  在候选中按快照**正文 `createdAt` 最大**者选择（缺失或为 `0` 时退回名字解析出的时间戳，再按目录名
  字典序大者兜底），不能盲取目录名字典序最大者——旧版本地时区目录名与并发写入顺序可能不一致。
  回退候选仍然要做该快照自身 `manifest.json` 的哈希校验。

每次同步写入**一个新快照目录**，从不原地覆盖旧快照文件。云端**只保留当前这一个快照目录**：
根 `manifest.json` 的 `snapshots` 数组只留当前快照一条引用，其余历史快照目录按 §1.4 规则回收
（本项目没有「从某个快照复原书库」的功能，旧快照没有保留价值）。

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

### 1.4 历史快照目录回收（GC）

只增不减的 `snapshots/<stamp>/` 目录会在用户 WebDAV 上无限累积。云端只保留**当前快照目录**，
四端统一按以下规则回收：

- 时机：在顶层根 `manifest.json` **条件提交成功之后** best-effort 执行（每一轮同步都会执行，
  即使本轮没有新内容可发布）。单个目录删除失败或整个 GC 失败都不得让已经提交成功的同步报错。
- 保护集合：**当前快照目录**。具体是本轮刚提交的那一个，以及**重新读一次根 `manifest.json`
  后它所指向的那个**（另一台设备可能在本轮提交之后抢先提交了自己的快照，那一个不能删）。
  读不到根清单（不知道指针指向谁）时**不删任何东西**。
- 候选条件：目录名通过上面的快照名与日历校验，**不在保护集合中**，且目录的**年龄大于等于 2 分钟**。
  这 2 分钟是**在途保护窗口**：另一台设备正在发布时，会先写快照正文再提交根清单，这段时间里它的
  快照目录还不该被别人删掉。
- **年龄以服务器返回的 `getlastmodified` 为准**，而不是目录名里的时间戳：别的客户端可能用**本地时区**
  给快照目录命名（`yyyyMMdd-HHmmss` 写的是它自己的墙上时间），这种名字解析出来会比真实时钟快好几个
  小时甚至落在「未来」，拿它当年龄会让快照永远删不掉。服务器没给 `getlastmodified` 时才退回按名字
  解析出的时间戳判断。
- 删除方式：使用**专用的快照集合删除**方法，只对 `DELETE snapshots/<合法快照名>/`（带尾斜杠的
  collection 路径）发请求；`name` 必须是裸目录名（拒绝 `/`、`..`、非 hex 后缀、查询串等）。
  **不得放宽 `objects/` 文件删除接口（`deleteObject`）只允许 `objects/` 前缀的白名单**。
- 边界：历史快照 GC 只清理快照清单目录，**绝不删除 `objects/` 下的书籍原始文件**；书籍原始文件
  只按 §4.4 的显式云端删除与引用规则删除。

根 `manifest.json` 的 `snapshots` 数组随之只保留当前快照一条引用：数组里出现指向已被回收目录的
引用没有意义（那台设备读到的只会是 404）。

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
- `tombstones` 中的非 `file` 类型记录原样保留，不擅自删除；合并时按内容去重（见 §4.3），使同一批记录被反复合并也不会成倍增长。

### 2.4 进度语义

不同格式的进度口径不同，这是四端必须一致的地方（黄金向量 `position-semantics.json` 逐条固定了换算结果）：

- **`progress` 的线上类型**：写入端一律写**数字字符串**（如 `"42.5"`、`"10.0"`，数值等价；负零写 `"0"`），
  读取端必须同时接受数字字符串和 JSON number，并按 §2.4 下面的数值规则使用。
- **PDF 与 CBZ（页码模式）**：PDF 用 PDF 页数；CBZ（漫画）用漫画总页数作为 `pageCount`
  （本端从已持久化的页数/漫画会话/目录索引获取），两者共用同一组页码换算向量。规则如下（PDF 与 CBZ 相同）：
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
- **书架显示百分比（shownPercent）**：**仅文本类格式**适用——若本机当前书架百分比来自云端且有效
  （`shownPercent >= 0`，以 0..1 小数传入），写入 `progress` 时保留它（`percent = clamp(shownPercent * 100, 0, 100)`），
  但 `readPage` / `readChapter` / `readText` 仍按本机位置计算——显示值与阅读器坐标分开保存
  （显示用 `zenProgress`，本机恢复用 `progress` / `textProgress`）。
  PDF 与 CBZ 没有独立的显示百分比：`progress` 必须是上面的原生页码百分比
  （`(readPage + 1) / pageCount * 100`），否则读取端无法用 `readPage` 还原页码。
  同样地，**读取端的页数只能取本机页数**（本机从已持久化的页数/漫画会话/目录索引获取），
  **不得用线上的 `progress` 反推页数**——线上 `progress` 可能是显示值。
- **页数来源与页数未知时的写入规则**：`pageCount` 由各端的宿主（`SyncHost`）提供，
  是**本机文件**的属性，不是快照里的字段。已知事实：HarmonyOS 的 `pageCountOfFile`
  对 PDF 返回 `0`，Windows 的 `pageCountOfFile` 只实现了 CBZ、PDF 页数未知。
  因此当本机页数未知（`pageCount <= 1`）时：
  - **PDF 与 CBZ 一律不写 `progress` 字段**，也不改写云端条目已有的 `progress` 与 `readPage`——
    原生页码百分比算不出来时，写书架显示值当百分比会污染云端（红线 6）；
  - 文本类格式维持原样：没有文本模型时按 §2.4 的百分比回退写入。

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

**数字必须以文档里写下的那串数字为准。** 解析十进制字符串得到 double 时，
个别运行时（HarmonyOS 的 ArkTS 运行时）并不总是正确取整，可能差一个 ulp，
于是同一个 double 被渲染成末位不同的数字（例如 `116.71523928244909` 变成
`116.71523928244908`），校验和就会和其他客户端对不上。解析器因此要**保留
数字的原始文本**：规范化时先看按解析值渲染的结果是否与原文一致，不一致就在
相邻的 double 里找能渲染出同一串数字的那一个；找不到才退回按解析值渲染。
在正确取整的运行时（V8、JSC）上这条路径与直接按解析值渲染完全等价，
规范形式逐字节不变。

**负零**需要单独说明。四端对 `-0` 的处理原本不一致：Foundation 的
`JSONSerialization` 在**解析**时丢掉符号（`-0` 变成 `0`），而 Harmony 和
Android 的解析器保留符号。同一份 JSON 在两端的规范形式因此不同，校验和
也对不上。

规范形式统一把负零**规范化为正零**，输出 `0`。这样无论端是「从内存对象
序列化」还是「解析 JSON 再序列化」，结果都一样。

各端的现有实现：

| 路径 | 实现 |
|---|---|
| 四端生产路径 | 统一走 `packages/core` `ZenJson.ts` 的 `JsonCodec.canonical`（HarmonyOS / Android 直接 import TS；Windows 经 `electron/shared-core.cjs`；macOS 在 JSC 内由 core `WebDavClient` 计算快照摘要与做快照校验） |
| macOS 测试对照 | `apps/mac/tests/support/CanonicalJSON.swift`（Foundation `.sortedKeys` 参考实现，**仅供 Swift 向量测试**，在 `tests/support/` 下、不进 App） |
| Windows 测试对照 | `apps/windows/tools/shared-rules/zen-json.js`（CommonJS 测试参考实现，跑同一组向量；**只被 `tools/*-test.js` 使用**，不在 `electron/` 生产路径） |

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
| `snapshots` | 快照数组，只保留当前快照一条 |

---

## 4. 同步语义

**同步模式（mode）。** 同步入口的模式参数只接受下面五个值：`sync`（双向）、`both`（双向）、
`auto`（双向）、`upload`（只上传）、`download`（只下载）。**未知值必须抛明确错误**，
不得静默当成双向同步——一个拼错的模式名会让用户以为在单向同步，实际上却把本机改动推上了云端。

### 4.1 上传与并发安全发布

1. 收集本地书籍，计算内容哈希（墓碑命中与已删除对象不得作为新候选重传复活），缺的书上传到
   `objects/books/`。
2. 读取顶层 `manifest.json`（含 ETag）与其指向的最新快照。若最新快照相对本次同步开始时的
   基线快照 `base` 已变化（首次发布前或 412 冲突后），做**三方 rebase**：`base` = 基线快照，
   `desired` = 本机本次计算后的目标 `files`/`tombstones`，`latest` = 刚读到的最新远端：
   - 以稳定身份键（优先 `objectID`，缺失时退化 `objects/` 路径、`sha256+fileType` 等）对齐条目；
   - **远端新增而基线与本地目标都没有的条目必须保留**（不能因为本机书架视图不同丢掉另一台设备刚传的书）；
   - 本地在 `base → desired` 间**未改动**的条目采用远端 `latest` 版本；本地**改动过**的条目采用本机改动；
   - **删除优先**：`isRemove != 0` 或按 §4.3 时间戳规则被 `tombstones` 判死的条目，不能被本机的
     进度修改顶回存活状态（除非满足时间戳规则的新建/重建 `updatedAt > deletedAt`）；
   - `tombstones` 用 `mergeTombstones` 合并基线、本地与远端的列表取并集，非 `file` 类型记录按内容去重后原样保留。
3. 每一轮发布尝试都基于**本轮 rebase 后的最终内容**写入新的快照目录 `snapshots/<name>/` 下的
   `readerzen.json` 与该目录的 `manifest.json`。注意顺序：**先确定 rebase 结果再上传快照正文**，
   保证 manifest 的 `dataSha256`/`dataSize` 与本轮最终上传的快照正文规范载荷严格一致，不能先传正文再改内容。
4. 写顶层 `manifest.json` 必须带**条件请求头**：
   - 读到根清单且返回了非空 ETag → `If-Match: <etag>`；
   - 根清单 404 不存在 → `If-None-Match: *`；
   - 收到 HTTP `412 Precondition Failed` 时，回到第 2 步
     重读最新清单与正文、重新 rebase 后重试，最多 4 次尝试（退避等待），仍冲突则抛出明确冲突错误，
     **不得降级为无条件覆盖写**。
5. 根清单提交成功后按 §1.4 做历史快照目录回收（云端只保留当前快照）。

**服务端不提供 ETag 的降级策略**：Windows 要求服务端必须支持 ETag 条件发布，缺少 ETag 时拒绝发布并给出
明确错误；HarmonyOS / Android / macOS 在根清单返回 200 但缺 ETag 时，允许在普通 PUT 前**立即再读一次
根清单与快照做一次合并**缩短读改写窗口后写入，并在同步结果警告中注明当前服务无 ETag 并发保护。

**严格模式的语义（core `ZenSyncEngine.requireEtag`）**：开启严格模式后，根清单返回 200 但**没有 ETag
响应头**时必须**抛出明确错误**（“云端服务未提供 ETag，无法安全条件发布 manifest.json”）并**中止本次发布**，
绝不能走“再读一次就无条件 PUT”的降级路径；降级路径只属于默认模式，且必须在同步结果的
`manifestWarning` 里注明当前服务无 ETag 并发保护。严格模式下根清单**不得**被改写。

传输层必须把响应头（至少 `etag`、`retry-after`）和自定义条件头（`If-Match`、`If-None-Match`）原样透传，
并把 `412`/`409` 作为普通响应状态码交给协议层判断，不能当网络异常吞掉或重试。

### 4.2 下载

1. 读顶层 `manifest.json`，拿到 `dataPath`（根清单必须是合法 JSON 对象）；
2. 读 `dataPath` 指向的 `readerzen.json`，严格解析 JSON（拒绝截断/非法语法/尾随垃圾）并要求
   顶层 `files` 是数组；
3. 按第 3 节重算规范载荷：当 `manifest.json` 提供非空 `dataSha256` 或非零 `dataSize` 时，**必须**
   逐项核对 `dataSha256` 与 `dataSize`（旧清单两个字段都缺时允许仅做严格 JSON 与结构校验）；
   **任一不匹配、哈希校验失败或 JSON 非法都必须抛错中止**，绝不能回退去读另一个旧目录快照当作
   “最新快照”，更不能把残缺 JSON 当成“少了若干本书的快照”继续合并；
4. 按需下载书籍文件（跳过 `isRemove` 与命中 `tombstones` 的条目）。

仅当根 `manifest.json` 返回 404 或 `dataPath` 指向的正文返回 404 时，允许回退扫描
`snapshots/` 目录，按 §1.1 规则选出 `createdAt` 最大且通过该快照自身 `manifest.json`（若有）哈希
校验的候选。**根清单存在却缺 `dataPath` 是错误，必须中止同步**，不得静默回退列目录——否则读到的
可能是另一份快照，并把云端覆盖掉。根清单与回退目录都不存在表示**云端书库为空**，这是正常状态，
不是错误；其他 HTTP 错误码或 JSON/哈希校验错误都要当错误处理。

### 4.3 合并

从快照识别一本书的依据（任一命中即可）：`objectID`、`sha256`、文件路径、显示名。
但**删除（墓碑）匹配只能用硬标识**（`objectID`、路径、`sha256`，绝不用标题模糊猜测来删本地书），
云端删除作用的对象范围是各端的云端书架记录（例如 HarmonyOS/macOS 的 `jianguoyun` 来源，
Windows 的 `webdav` 来源；从本机文件夹导入的书即使内容相同也不能被云端墓碑删掉）。

**删除目标的匹配只接受硬标识。** 判定「本机这条记录对应快照里那条已删除的记录」时，只认这三种
精确相等：`objectID`、快照记录的 `extraJSON.webdav.path`、或 `sha256`。
**禁止用标题相似或文件大小相同来匹配删除目标**——标题相近、大小相同的书可能是完全不同的两本书，
按它们匹配会误删本地书。普通进度配对同样**不得仅凭「同格式 + 同大小」认定两本书是同一本**：
文件大小只能在书名或硬身份已经匹配上之后作为辅助加分（用于打破平局），不能单独成为「同一本书」
的依据。

删除通过**两层墓碑**传播，缺一不可：

1. **`files` 条目上的 `isRemove`**（非零即视为已删除，规范写法是数字 `1`）：条目在保留期内留在
   `files` 里，`isRemove = 1` 并带 `deleteDate` 与最新 `updatedAt`。删除是最高优先级的操作：
   **一台设备上的后续阅读进度编辑绝不能把另一条删除墓碑顶回存活状态**。
2. **顶层 `tombstones` 数组**：条目被过保留期的客户端清除后，删除记录只活在这里。条目或本机云端书架书
   按 `objectID` 命中墓碑时，仅当 `deletedAt <= 0` 或 `entry.updatedAt <= deletedAt` 才视为已删除
   （`updatedAt > deletedAt` 说明删除之后有更新的重建/修改，墓碑不杀新记录）。下载时也必须跳过这种
   「`isRemove` 为 0 但已被 `tombstones` 判死」的条目，避免把已删除的书重新下回来。

**缺失条目的清理（vanished sweep）必须有防误删护栏**，不能简单地「不在快照里就删」：

- 非空快照只是必要条件之一，还必须满足**本机云端身份锚定**：必须有**至少一条本机云端来源记录的
  `objectID` 精确出现在快照的 `files` 里**，才允许把「快照里消失的本机云端镜像书」判为云端已删除。
  **锚定只认硬标识**：标题相同、格式相同、文件大小相同都**不是**锚定依据——一条同名同大小的
  本地记录足以给一份外来（或被截断成另一批书的）快照提供假锚定，进而清空本机书架。
  对**没有 `objectID` 的历史书架**（尚未学到云端身份的老记录），降级策略必须**保守**：
  **宁可不做 vanished 清扫**，直到这些记录学到自己的 `objectID`。
  空快照、或没有任何一个本机云端 `objectID` 命中的**外来快照**（例如刚切换了 layout、
  或被截断成了完全另一批书），绝不允许据此清理书架。
- 只清理云端来源的镜像记录：HarmonyOS/Android/macOS 进一步限定只清理云端缓存目录下的镜像文件
  （`objects` 镜像缓存路径），Windows 还要求该书至少一次被确认出现在云端（`cloudSeenAt`），
  保证刚导入但上传尚未写进 manifest 的本机文件不会被误删。`isRemove` 非零与顶层 `tombstones`
  的精确删除判定优先于缺失清理执行（见下一条，不受锚定与非空 `files` 限制）。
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

删掉文件后，下一次同步发布的快照就不再有这本书，那本书的**内容**已经取不回来了——快照只记
着书名、大小和进度。老快照目录也会按 §1.4 被回收，云端只留当前快照。

**云端残留清理分两层。** 两层都以「服务器已提交的快照」为依据，绝不触碰仍被引用的文件与
历史快照目录（`snapshots/`），清理整体失败也不影响已经提交成功的快照。

**第 1 层（条目级，孤儿 blob）。** 墓碑快照已提交后（以及后续每一次同步），客户端清理快照 `files`
中只被 `isRemove != 0` 的条目引用、没有任何活条目引用的文件，再逐个发 WebDAV `DELETE`。
**只有当该文件路径不在活引用集里（定义见下）、并且通过叶子文件路径白名单校验时**
（`objects/<集合>/<文件名>`，拒绝集合目录、`.`/`..`、百分号编码与控制字符），才允许发 `DELETE`。
因此，只被已删除条目引用的孤儿文件即使当初的删除请求失败而遗留，也可以在之后的同步里、
或在用户手动触发的「清理云端残留文件」里被删掉；**仍被活条目引用的共享 blob 绝不清理**。

**第 2 层（目录级，超期无主文件，7 天安全期）。** 已经被过保留期清理出 `files` 的 `isRemove = 1`
条目，在快照中已不再记录文件路径，仅靠第 1 层无法找到残留文件。因此客户端**可**对服务器
`objects/books/` 目录做一次清单核对：只有同时满足以下全部条件的文件才允许 `DELETE`——
(1) 位于 `objects/books/` 直下、不是子目录且通过上述叶子文件白名单；
(2) 不被活引用集引用（定义见下）；
(3) 服务器 `getlastmodified` 距当前时间 **≥ 7 天**（安全期，防止误删另一台设备刚上传、
尚未提交快照的文件）；
(4) `getlastmodified` 存在且可解析（拿不到时间的一律不删）。

**活引用集（两层通用）。** 一个文件只要被下面**任意一个来源**指向，就**不是**残留文件：

1. 活条目（`isRemove == 0`）记录的 `extraJSON.webdav.path`；
2. 活条目的 `extraJSON.webdav.sha256` 与 `fileType` 推出的 `objects/books/<sha256>.<ext>`
   （手机端写的条目常常只有哈希、没有路径）；
3. 顶层 `manifest.json` 的 `books[].remotePath`（服务端自己认定的当前书籍位置）。

引用比较**大小写不敏感**：大小写不敏感的 WebDAV 服务器上 `ABC.epub` 与 `abc.epub` 是同一个实体。
**无法判定归属时一律保留**：如果存在一条活条目**既没有 path 也没有 sha**，就无法知道哪些文件属于它，
此时第 2 层**一个文件都不删**（宁可不做，也不要删掉活着的书）。

**两层清理的时机。** 第 1 层是条目级的，可以在每次同步结束时自动执行；第 2 层是目录级的深度清理，
每轮都要对 `objects/books/` 做一次全量列目录并解析，**因此默认只在用户手动触发的
「清理云端残留文件」入口里运行**，不属于每轮自动同步。客户端若要自动执行第 2 层，
必须自行保证低频（例如每天至多一次）且不与手动入口重复执行。

**同步结果里的清理计数。** `SyncResult.orphanBlobsRemoved` 的口径是**本轮自动清理（第 1 层）实际
删除成功的文件数**（服务端返回 204/200 才算，404 不算）；手动清理入口返回的是**两层之和**。

**取消语义。** 同步与手动清理各自持有**自己的**取消状态：取消一次同步不得让同一台设备上随后
的手动清理静默返回 0，取消一次清理也不得影响随后同步。只有同步拥有共享的取消标志与进度回调，
清理、连通性测试、计划预览这类辅助操作不得重置同步的取消状态。

### 4.5 「移出书架」与「删除本地副本」

这两个操作**只影响本机**，不写快照也不碰云端文件：

- 「移出书架」：删掉本机的书架记录，文件保留。下次同步会重新下载。
- 「删除本地副本」：删掉本机下载的缓存文件，云端文件和书架记录都保留。

只有「从云端删除」才会写墓碑并删云端文件。


### 4.6 跨端同步格式矩阵

四端共享同一组 WebDAV 可同步扩展名（唯一契约向量 `fixtures/sync-formats.json`）：

`txt`、`epub`、`pdf`、`mobi`、`azw`、`azw3`、`fb2`、`cbz`、`rtf`、`docx`、`md`、`markdown`

其中 `md` 与 `markdown` 都表示 Markdown（core 的 `BookFormats.fromExtension` 统一归一为 `MD`）。
各端的上传候选过滤与下载过滤必须引用**同一份格式数据源**，不得出现“本端能上传但另一端下载白名单
不含该格式”或反之的分裂。未内置纯文本章节模型（或暂未生成文本模型）的格式允许进度回退到百分比
换算；PDF 与 CBZ 走 §2.4 的页码模式。

---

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
| `canonical-payload.json` / `canonical-payload-strip-createdat.json` | 规范序列化的输入、期望输出与 `createdAt` 剥离对照 |
| `snapshot-structure.json` | 快照正文的结构与字段语义 |
| `manifest-structure.json` | manifest 字段与校验和关系 |
| `deletion-semantics.json` | 删除语义：哪些云端文件可以删、哪些必须留（§4.4 的两层清理、活引用集与 7 天安全期） |
| `position-semantics.json` | 进度换算语义（§2.4）：PDF 与 CBZ 页码、`MD`/文本章节加权百分比、`readText` 锚点、邻居章节搜索 |
| `tombstone-semantics.json` | `tombstones` 数组语义（§2.3、§4.3）：收集去重、`isTombstoned` 时间戳判定、并发合并与追加 |
| `snapshot-names.json` | 快照目录命名规范格式、UTC 时间解析、日历回读拒绝非法日期（§1.1） |
| `sync-formats.json` | 四端 WebDAV 可同步扩展名唯一集合（§4.6） |

各端的协议测试**必须**读这些向量。端上的实现如果和向量不一致，就是实现错了，
不是向量错了。

`packages/spec/run-vectors.mjs` 是参考执行器：

```sh
node packages/spec/run-vectors.mjs
```

它用 Node 内置能力独立实现了向量断言，作为各端实现的对照基准。

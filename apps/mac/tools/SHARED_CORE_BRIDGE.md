# macOS 共享内核桥接（SharedCoreRuntime）

macOS 客户端通过系统自带的 **JavaScriptCore** 运行共享内核 `packages/core`。
本文件是这层桥接的接口说明：Swift 侧调用什么、JavaScript 侧有什么、文件放在
哪里，以及调用方桥接层的设计与注意事项。

- Swift 实现：`apps/mac/Sources/EasyRead/SharedCoreRuntime.swift`
- JavaScript 资源：`apps/mac/tools/shared-core/{polyfills.js,bridge.js}` +
  `packages/core/Index.ts` 的 esbuild 产物
- 打包脚本：`apps/mac/tools/build-core-bundle.mjs`
- 测试：`apps/mac/tests/jsc-bridge-test.swift` + `apps/mac/tests/run-jsc-bridge-test.sh`
- 同步调用方桥接（已接入）：`apps/mac/Sources/EasyRead/SharedCoreSyncBridge.swift`
  （薄封装 `ZenReaderSync.swift`；测试 `tests/run-sync-jsc-bridge-test.sh`）
- 解析调用方桥接（已接入）：`apps/mac/Sources/EasyRead/SharedCoreParserBridge.swift`
  （薄封装 `BookImporter.swift`；测试 `tests/run-parser-jsc-bridge-test.sh`）

---

## 1. 资源位置

### 1.1 App Bundle 里的路径

```
EasyRead.app/Contents/Resources/shared-core/
├── polyfills.js   # 定时器 / base64 / UTF-8 的最小 polyfill
├── core.js        # packages/core 的 IIFE 包（全局名 EasyReadCore）
├── bridge.js      # Swift ↔ JavaScript 桥 + 正式入口函数
└── manifest.json  # 生成信息（内核文件 sha256 等）
```

`./build.sh` 每次都会重新生成这个目录（先跑 `tools/build-core-bundle.mjs`，
再编译 Swift），所以 App 里的 JS 永远和当下的 `packages/core` 一致。

### 1.2 运行时怎么找到它

`SharedCoreRuntime.resolveScriptDirectory(explicit:)` 按下面的顺序找，**第一个
含有 `core.js` 的目录获胜**：

1. 显式传入的 `scriptDirectory`；
2. 环境变量 **`EASYREAD_SHARED_CORE_PATH`**（测试与开发构建用它覆盖）；
3. `Bundle.main.resourceURL/shared-core`；
4. `Bundle.main.resourceURL/Resources/shared-core`；
5. `Bundle.main.bundleURL/Contents/Resources/shared-core`；
6. 源码树里的 `apps/mac/Contents/Resources/shared-core`（本地开发 / 测试二进制）。

测试脚本用的就是这个环境变量：

```bash
EASYREAD_SHARED_CORE_PATH=/tmp/xxx/shared-core ./jsc-bridge-test ...
```

### 1.3 自己重新打包

```bash
cd apps/mac
node tools/build-core-bundle.mjs                 # 写入 Contents/Resources/shared-core
node tools/build-core-bundle.mjs --out <dir>     # 写入任意目录
node tools/build-core-bundle.mjs --check         # 检查仓库里的副本是否过期
```

esbuild 取自工作区已有的安装（`apps/android/web/node_modules/esbuild`，
其次 `apps/windows`、`apps/harmony/tests`），**不会安装任何新依赖**。

---

## 2. Swift 公开 API

```swift
public final class SharedCoreRuntime: @unchecked Sendable {

    /// 进程级单例；资源加载失败时不会崩溃，而是让每次调用都报同一个错。
    public static let shared: SharedCoreRuntime

    /// 覆盖资源目录的环境变量名。
    public static let resourceDirectoryEnvironmentKey = "EASYREAD_SHARED_CORE_PATH"

    /// 原生 op 的处理器：请求参数（JSON 对象）→ 响应对象（JSON 对象）。
    public typealias NativeHandler = ([String: Any]) throws -> [String: Any]

    /// 资源实际被加载的目录。
    public let scriptDirectory: URL

    /// 加载顺序：polyfills.js → core.js → bridge.js。
    public static let resourceFileNames: [String]

    /// 运行时自带的原生 op 名称。
    public static let builtInOperations: [String]

    /// 创建并加载资源；资源缺失或脚本抛异常时抛出。
    public init(scriptDirectory: URL? = nil) throws

    /// 手动定位资源目录（不加载）。
    public static func resolveScriptDirectory(explicit: URL? = nil) throws -> URL

    /// 调用一个全局 JavaScript 函数（返回 Promise 时会自动驱动到 resolve/reject）。
    public func callJS(_ functionName: String,
                       arguments: [Any] = [],
                       timeout: TimeInterval = 60) throws -> Any?

    /// 执行一段 JavaScript，返回 JSON 化的结果（Promise 同样会被驱动）。
    public func evaluateJSON(_ script: String, timeout: TimeInterval = 60) throws -> Any?

    /// `evaluateJSON` 的别名。
    public func evaluate(_ script: String, timeout: TimeInterval = 60) throws -> Any?

    /// 异步调用，结果通过 completion 回调（默认在主队列）。
    public func callJSAsync(_ functionName: String,
                            arguments: [Any] = [],
                            timeout: TimeInterval = 60,
                            callbackQueue: DispatchQueue = .main,
                            completion: @escaping (Result<Any?, Error>) -> Void)

    /// 把 `{"$bytes": "<base64>"}` 还原成 Data。
    public static func bytes(from value: Any?) -> Data?

    /// 解析桥接信封（内部用，一般不需要）。
    public static func value(fromEnvelope envelope: String) throws -> Any?

    /// 注册一个原生 op（JavaScript 可用 `__nativeBridge(op, json)` 调用）。
    public func registerNativeHandler(op: String, handler: @escaping NativeHandler)

    /// 注销一个原生 op。
    public func unregisterNativeHandler(op: String)

    /// 当前可用的 op 名称。
    public func nativeOperationNames() -> [String]
}
```

错误类型：`SharedCoreError`（`resourceDirectoryNotFound` / `scriptMissing` /
`scriptFailed` / `javaScriptException` / `timeout` / `invalidEnvelope` /
`nativeOperationFailed` / `reentrantCall` / `unavailable`），都带可读的
`description`。

### 2.1 返回值约定

`callJS` / `evaluateJSON` 返回的是**纯 Swift 值**（不依赖任何 autorelease pool）：

| JSON | Swift |
| --- | --- |
| 字符串 | `String` |
| 数字 | `Double` |
| `true` / `false` | `Bool` |
| `null` | `NSNull` |
| 数组 | `[Any]` |
| 对象 | `[String: Any]` |
| `Uint8Array` | `{"$bytes": "<base64>", "$length": <n>}` |

参数 `Data` 也会被编码成 `{"$bytes": ...}`，`Date` 编码成 ISO-8601 字符串。

> **重要（工具链限制）**：在本机 Swift 5.8 工具链上，**不要把 `callJS` 返回的
> `[String: Any]` 跨过另一次运行时调用去读**。Swift 5.8 的优化器在这种情况下会
> 让字典的存储失效（表现为在 `dictionary["key"]` 处崩溃，或读出空值）。请在拿到
> 结果的**当场**把需要的字段取成 `let` 常量：

> ```swift
> // ✅ 安全
> let html = (book?["html"] as? String) ?? ""
> let chapters = (book?["chapters"] as? [[String: Any]]) ?? []
> // ❌ 会崩：book 跨越了另一次 callJS
> let book = try runtime.callJS(...) as? [String: Any]
> try runtime.callJS("somethingElse")
> print(book?["html"] as Any)
> ```

### 2.2 线程模型

- 一个串行后台 `DispatchQueue`（`com.easyread.mac.shared-core`）独占一个 `JSContext`；
  所有 `evaluateScript` / `JSValue` 调用都在这条队列上，**主线程不会被解析阻塞**。
- `callJS` / `evaluateJSON` 是**同步**的：调用线程会一直等到结果出来。
  需要在主线程拿结果时，请从后台队列调用，或用 `callJSAsync`。
- JavaScriptCore 在宿主离开 JS 引擎时会清空 microtask 队列，所以
  **返回 Promise 的函数必须靠反复进入 JS 才会 settle**：运行时在等待期间会
  泵 JS 定时器（`__easyReadPumpTimers`）并把完成的 HTTP 请求交回 JS
  （`__easyReadHttpSettled`），每次进入都会推进 Promise 链。
- 原生 op 处理器运行在 JS 线程上，**不能在处理器里再调用运行时**（会抛
  `reentrantCall`）。

---

## 3. JavaScript 侧约定

### 3.1 桥接信封

`bridge.js` 把所有调用包成同一个信封（JSON 字符串）：

```jsonc
{"__er":"ok","value": <json>}          // 调用完成
{"__er":"pending","id":"p1"}            // 返回了 Promise，等待中
{"__er":"error","message":"..."}        // 抛异常 / Promise reject
```

Swift 侧看到 `pending` 就会进入驱动循环，直到变成 `ok` 或 `error`。

### 3.2 注入给 JavaScript 的全局

| 全局 | 说明 |
| --- | --- |
| `__nativeBridge(op, jsonString)` | 原生 op 分发（`__nativeInvoke` 是同一个函数的别名） |
| `__easyReadInvoke(path, argsJson)` | 调用全局函数；`path` 可以是 `"a.b.c"` 这种带点的路径 |
| `__easyReadPoll(id)` | 查询 pending 的调用状态 |
| `__easyReadTrack(value)` | 把一个已算出的值包成信封 |
| `__easyReadHttp(spec)` | 通用 HTTP（Promise） |
| `__easyReadHttpSettled(id, resultJson)` | 由 Swift 调用，兑现上面的 Promise |
| `__easyReadPumpTimers()` | 泵 JS 定时器队列（`setTimeout` 的实现） |
| `__easyReadB64Encode(bytes)` / `__easyReadB64Decode(text)` | base64 |
| `__easyReadUtf8Encode(text)` / `__easyReadUtf8Decode(bytes)` | UTF-8 |

### 3.3 正式入口函数（下一阶段直接用）

```js
// 渲染一本书：读文件 → 跑内核渲染器 → （可选）把 assets 落盘
__easyReadRenderBook(path, options) -> RenderedBook
//   options: { kind, title, assetDirectory, publisherStyles, encodingHint }
//   kind 省略时按扩展名判断：epub/docx/cbz/txt/mobi/azw/azw3/rtf/fb2/md
//   返回内核的 RenderedBook：title, author, html, css, chapters,
//   textModel, assets, coverPath, error, encodingWarning
//   传了 assetDirectory 时额外返回 assetFiles: [{path, relative, mime, size}]

// 安装同步用的 SyncHost / WebDavTransport 实现
__easyReadCreateHost(config) -> true
//   config: { server, username, password, namespace, userAgent,
//              cloudBooksDir, settingsPath, deviceId }
//   装好后 globalThis.__easyReadHost / __easyReadTransport / __easyReadShelf 可用

// 跑一次同步（返回 Promise）
__easyReadRunSync(mode) -> SyncResult
//   mode: 'download' | 'upload' | ...
//   进度事件收集在 globalThis.__easyReadProgress
```

---

## 3.4 macOS 第二波桥接入口（bridge.js 内置，所有运行时启动即可用）

以下全局函数都由 `apps/mac/tools/shared-core/bridge.js` 在启动时安装，返回
**`String`**（原始脚本文本/HTML 文本，或 `JSON.stringify` 后的 JSON 字符串），
遵守 AGENTS §5.2 的返回约定：

```js
// 1. macOS 阅读器分页脚本（内部调 EasyReadCore.buildMacPagerScript，源头在 core）
__macBuildPagerScript(optionsJSON) -> 脚本 String
//   optionsJSON: { styleScript, fallbackProgress, textFraction, hasTextFraction,
//                  needleLiteral (JS 字面量，如 JSON.stringify(needle)), hasAnchor, pageMode }
//   Swift 封装：SharedCoreParserBridge.macPagerScript(...)

// 2. 正文单趟消毒（内部调 EasyReadCore.HtmlSanitizer.sanitizeBody）
__macSanitizeReaderBody(htmlString) -> 消毒后片段 String

// 3. 消毒 + macOS CSP 文档外壳包装（内部调 HtmlSanitizer.sanitizeBody + wrapReaderHtml）
__macWrapReaderDocument(optionsJSON) -> 完整 HTML String
//   optionsJSON: { bodyHtml (仅内部正文，不含外层 <main>), styleCss, extraHeadHtml,
//                  publisherCSS (经 HtmlSanitizer.sanitizeStylesheet 处理),
//                  title, style: 'book'|'plainText'|'markdown'|'raw',
//                  preserveComicPages, sanitizeBody, nonce,
//                  readerScript, extraScript, extraHeadHtml, cspPolicy?, bodyContainerOpen?, bodyContainerClose? }
//   外层 .page <main> 与 TXT <div class="title">/<article> 模板在 sanitizer 之外生成；
//   默认 CSP 的 img-src 为 'self' file: data: blob: easyread-comic: https:（其余指令不变）；
//   preserveComicPages=true 仅供原生 CBZ 包装保留 easyread-comic://page/N 页地址。
//   Swift 封装：ReaderDocumentBuilder.wrapDocument(...)

// 4. 位置换算（模型在 JS 内构建与有界缓存：最多 4 本且总字符数上限 2000 万，可用 __macClearBookModelCache 清空）
__macPositionPayloadFromModel(optionsJSON) -> JSON String（ZenPositionPayload 或 null）
__macLocalFractionFromModel(optionsJSON)   -> JSON String { fraction, ... }
__macPositionPercentForFile(optionsJSON)   -> JSON String { percent: number|null, error }
//   支持 format/progress(page progress)/pageCount/shownPercent/locatorText/locatorProgress/
//   localTextAnchor/localTextAnchorProgress（后两组支持本地锚点优先，PDF/CBZ 走页码规则）
__macLocalFractionForFile(optionsJSON)     -> JSON String { fraction, error }（走 SyncRules.remotePosition）
//   文件输入带 sourcePath/path/format/cacheKey，Swift 侧调用必须传 scope(readPaths: [sourcePath])；
//   只回传数值，不回传整本书文本。Swift 封装：CorePositionBridge。

// 5. 目录与封面（走 Core.renderForBridge，JS 侧复用同一份有界缓存）
__macBookChapters(optionsJSON)  -> JSON String { chapters: [{title,level,progress,anchorId,locatorText,pageIndex}], error }
__macExtractCover(optionsJSON)  -> JSON String { coverBase64, coverMime, error }
//   Swift 封装：SharedCoreParserBridge.coreChapters / coreCoverData（EPUB 文件夹会先打包临时 ZIP 再读）。
//   SharedCoreParserBridge.renderDocument 渲染时也会用 cacheKey 把 chapters/textModel/coverBase64
//   写入该有界缓存（不缓存 html/assets），随后书架 zenPercent 与封面查询直接命中。

// 6. 缓存维护
__macClearBookModelCache() -> true
```

同时 `bridge.js` 启动时会为当前 JSContext 安装 `TextCodec.externalDecoder`（走内置
`decodeText` op），因此无需先跑 `SharedCoreParserBridge.renderDocument`，任何运行时
实例（含位置换算与同步 `textModelOf`）都能解码 GB18030/Big5/Shift-JIS/EUC-JP/EUC-KR/Windows-125x 等旧编码。

---

## 4. 原生 op 协议

JavaScript 侧：

```js
var result = JSON.parse(__nativeBridge('fileExists', JSON.stringify({ path: p })));
if (result.error) { throw new Error(result.error); }
```

所有 op 的返回都是 JSON 对象；失败时带 `"error"` 字段。

| op | 参数 | 返回 |
| --- | --- | --- |
| `log` | `{level, text}` | `{ok}` |
| `readFileBase64` | `{path}` | `{base64, length}` |
| `writeFileBase64` | `{path, base64}` | `{ok, length}` |
| `readFileText` | `{path}` | `{text, length}` |
| `writeFileText` | `{path, text}` | `{ok, length}` |
| `fileExists` | `{path}` | `{exists}` |
| `fileSize` | `{path}` | `{size}` |
| `mkdir` | `{path}` | `{ok}`（递归创建） |
| `deleteFile` | `{path}` | `{ok}` |
| `sha256File` | `{path}` | `{sha256}`（CryptoKit 计算） |
| `decodeText` | `{base64, encoding}` | `{text}`（CoreFoundation 解码 GB18030/Big5/Shift-JIS/EUC-KR/Windows 代码页等；编码不支持或严格解码失败时返回空串 `""`，由 core `TextCodec`/`RTFRenderer` 走自身回退并写 `encodingWarning`） |
| `httpRequest` | `{method, url, headers, bodyText, bodyBase64, bodyFilePath, destFilePath, timeoutMs}` | `{requestId}`（异步） |
| `httpResult` | `{id}` | 已完成时是 HTTP 结果对象，否则 `{pending:true}` |

`httpRequest` 是异步的：Swift 起一个 `URLSession` 请求，立刻返回 `requestId`；
完成后 Swift 在 JS 线程上调用 `__easyReadHttpSettled(id, resultJson)`。
结果对象形如：

```jsonc
{ "status": 200, "headers": {"content-type": "..."}, "length": 1234 }
{ "status": 200, "headers": {...}, "bodyBase64": "...", "length": 1234, "bodyText": "..." }
{ "status": 200, "headers": {...}, "destFilePath": "/tmp/x.bin", "length": 1234 }
{ "error": "The request timed out." }
```

**大文件不要走 base64**：上传用 `bodyFilePath`（Swift 直接读本地文件当请求体），
下载用 `destFilePath`（Swift 用 `downloadTask` 落到本地文件）。

`bodyFilePath` / `destFilePath` 也接受内核 `WebDavTransportSpec` 的名字
（`bodyPath` / `destPath`），方便直接对接内核的 transport。

---

## 5. 调用示例

### 5.1 解析一个本地文件（解析调用方）

```swift
// 在后台队列调用，主线程不会被阻塞
DispatchQueue.global(qos: .userInitiated).async {
    do {
        let readerCache = "/Users/me/Library/Caches/EasyRead/reader"
        let rendered = try SharedCoreRuntime.shared.callJS(
            "__easyReadRenderBook",
            arguments: [
                "/Users/me/Books/book.epub",
                ["assetDirectory": readerCache]      // 内嵌图片落盘到这里
            ],
            timeout: 120
        )
        guard let book = rendered as? [String: Any] else { return }

        // 立刻把需要的字段取出来（见 §2.1 的注意事项）
        let title = book["title"] as? String ?? ""
        let html = book["html"] as? String ?? ""
        let css = book["css"] as? String ?? ""
        let chapters = book["chapters"] as? [[String: Any]] ?? []
        let assets = book["assets"] as? [[String: Any]] ?? []
        let textModel = book["textModel"] as? [String: Any]

        // assets 已经被写到 assetDirectory 下的 "assets/xxx"，html 里引用的
        // 就是这些相对路径。
        DispatchQueue.main.async {
            // 把 html + css 拼成完整文档落盘，再交给 WKWebView
        }
    } catch {
        print("解析失败: \(error)")
    }
}
```

只想看内核版本号之类的小值时：

```swift
let version = try SharedCoreRuntime.shared.evaluateJSON(
    "globalThis.EasyReadCore.CORE_PARSER_VERSION") as? String
```

### 5.2 调一个返回 Promise 的内核函数（同步调用方）

```swift
// 1) 安装 SyncHost（server / 账号 / 本地书库目录 / 状态文件）
try SharedCoreRuntime.shared.callJS("__easyReadCreateHost", arguments: [
    [
        "server": "https://dav.example.com/dav/",
        "username": "me@example.com",
        "password": password,          // 从 Keychain 取，不要落盘
        "namespace": "zenreader",
        "userAgent": "EasyRead-macOS",
        "cloudBooksDir": cloudBooksDirectory.path,
        "settingsPath": settingsFile.path,
        "deviceId": deviceId
    ]
])

// 2) 跑一次同步；返回的是 Promise，运行时负责驱动到 settle
let result = try SharedCoreRuntime.shared.callJS(
    "__easyReadRunSync",
    arguments: ["download"],
    timeout: 300
)
let summary = result as? [String: Any]
print("下载了 \(summary?["downloadedBooks"] ?? 0) 本书")
```

`__easyReadRunSync` 返回内核的 `SyncResult`：
`remoteSnapshot / totalRemoteBooks / matched / pulled / pushed /
downloadedBooks / uploadedBooks / transferSkipped / failures /
removedBookIds / uploadedSnapshot / manifestWarning`。

进度事件在 `globalThis.__easyReadProgress`（每项 `{stage, done, total}`），
UI 线程可以定时读取，或者在 JavaScript 侧自己装回调。

### 5.3 直接用内核的 WebDavClient

```swift
let client = try SharedCoreRuntime.shared.callJS(
    "__easyReadCreateWebDavClient",          // 桥接里没有这个函数时用下面这行
    arguments: [])
```

内核的 `WebDavClient` 需要一个 `WebDavTransport`；桥接已经提供了一个：

```js
globalThis.__easyReadTransport.send(spec)   // spec 是内核的 WebDavTransportSpec
```

所以在 Swift 侧可以直接：

```swift
try SharedCoreRuntime.shared.evaluate("""
    (function () {
      var host = globalThis.__easyReadHost;
      var client = new globalThis.EasyReadCore.WebDavClient(
        globalThis.__easyReadTransport, host.server(), host.username(),
        host.password(), host.namespace(), host.userAgent());
      return client;
    })()
    """)
```

### 5.4 注册自己的原生 op

```swift
SharedCoreRuntime.shared.registerNativeHandler(op: "readBookMetadata") { arguments in
    let path = arguments["path"] as? String ?? ""
    return ["title": "示例", "path": path]
}
```

JavaScript 侧：

```js
var meta = JSON.parse(__nativeBridge('readBookMetadata', JSON.stringify({ path: p })));
```

---

## 6. 调用方接入注意事项（同步与解析桥已按此落地）

### 解析调用方（替换 `BookImporter`）

1. 用 `__easyReadRenderBook(path, ["assetDirectory": readerCache])`，不要自己再写一遍
   读文件 + 调渲染器 + 落盘 asset 的胶水。
2. `RenderedBook.html` 只是**正文片段**，主题 CSS 仍由宿主拼（和 Android 的
   `RenderService` 分工一致）；`book.css` 只有在 `publisherStyles: true` 时才有内容。
3. `book.assets[].path` 是 `assets/epub-1-xxx` 这种相对路径，直接对应
   `assetDirectory` 下的目录结构；`book.assets[].bytes` 是 `Uint8Array`，
   `assetDirectory` 传了的话已经落盘，不用再处理。
4. `book.textModel` 用来把百分比换算成字符位置（`chapters: [{text,start,length}]`、
   `totalLength`）。**textModel 很大**（几 MB 的书会产生几 MB 的模型），
   同步时最好按 `path + size + mtime` 缓存，不要每次都重算。
5. 超时：3 MB 的 TXT 在 JSC 里大约 250–350 ms，大书建议 `timeout: 120` 以上。
6. **拿到结果后立刻取字段**，不要把字典跨过另一次运行时调用（§2.1）。

### 同步调用方（替换 `ZenReaderSync`）

1. `__easyReadCreateHost` 已经把内核的 `SyncHost` 和 `WebDavTransport` 实现好了：
   书架存在 `settingsPath` 指向的 JSON 文件里，书文件落在 `cloudBooksDir`。
   换成 macOS 现有的 `FolderLibrary` / `LibraryFileStore` 时，只要覆盖 host 的
   `cloudShelf` / `addBook` / `removeFromShelf` / `fileExists` / `fileSize` /
   `cloudBooksDir` / `textModelOf` 这几个方法即可。
2. **密码不要进 JS**：内核的 `host.password()` 是同步读取的，需要在调用
   `__easyReadCreateHost` 之前从 Keychain 取出来放进 config；如果不希望密码进 JS，
   就自己实现 host 的 `password()`，从原生回调里取。
3. `SharedCoreSyncBridge` 的 `textModelOf` 用 `Core.renderForBridge(format, bytes, false, null, true)`
   现场构建内核 `TextModel`，按 `path+size+mtime` 缓存，且每次同步结束（无论成败）清空。
4. `pageCountOfFile` 目前返回 0（内核不解析 PDF/CBZ，页数要宿主提供）。
5. 超时：内核自己给大文件用了 120 s，宿主给 `__easyReadRunSync` 的 `timeout`
   建议 ≥ 300 s；HTTP 层的超时由内核的 `WebDavClient` 设定（30 s / 120 s）。
6. `yieldUi()` 和 `sha256File()` 走 JS 定时器，靠运行时的定时器泵推进——
   不要绕过 `callJS` 直接在别的线程操作 JSContext。

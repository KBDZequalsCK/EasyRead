//
//  jsc-bridge-test.swift
//  EasyRead macOS client — shared-core bridge tests
//
//  Exercises the production bridge (Sources/EasyRead/SharedCoreRuntime.swift)
//  against the real shared kernel (packages/core) running on JavaScriptCore:
//
//    1. the kernel loads and exports the parser/sync symbols;
//    2. a real EPUB (container.xml + OPF + 3 chapters + an embedded PNG) is
//       parsed through the bridge, including the asset bytes and the text model;
//    3. a real TXT book is parsed;
//    4. the core WebDavClient / ZenSyncEngine talk to a local fake WebDAV
//       server: a real download and a real upload;
//    5. a failing request (timeout) raises a readable error and leaves the
//       runtime usable;
//    6. the runtime is driven from a background thread while the main thread
//       stays responsive, and the main thread also gets its result.
//
//  Everything happens inside a temporary directory; no user library, no
//  keychain and no network outside 127.0.0.1 is touched.
//
//  Usage:
//    jsc-bridge-test --resources <dir> --workspace <dir> --dav-root <dir> \
//                    --server <url> --fixtures <dir>
//

import Foundation

// MARK: - Helpers

/// A JavaScript string literal for the given text.
func jsQuote(_ value: String) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
          var text = String(data: data, encoding: .utf8), text.count >= 2 else {
        return "\"\""
    }
    text.removeFirst()
    text.removeLast()
    return text
}

func asDictionary(_ value: Any?) -> [String: Any]? {
    return value as? [String: Any]
}

func asDictionaries(_ value: Any?) -> [[String: Any]] {
    return (value as? [[String: Any]]) ?? []
}

func asArray(_ value: Any?) -> [Any] {
    return (value as? [Any]) ?? []
}

func asString(_ value: Any?) -> String {
    return (value as? String) ?? ""
}

func asDouble(_ value: Any?) -> Double {
    if let number = value as? NSNumber { return number.doubleValue }
    return 0
}

func fileSize(_ path: String) -> Int {
    let attributes = try? FileManager.default.attributesOfItem(atPath: path)
    return (attributes?[.size] as? NSNumber)?.intValue ?? 0
}

// MARK: - Tiny assertion harness

var checkCount = 0
var failureNames: [String] = []

func check(_ name: String, _ ok: Bool, _ detail: String = "") {
    checkCount += 1
    if ok {
        print("  PASS  \(name)\(detail.isEmpty ? "" : " — \(detail)")")
    } else {
        failureNames.append(name)
        print("  FAIL  \(name)\(detail.isEmpty ? "" : " — \(detail)")")
    }
}

func section(_ title: String) {
    print("\n=== \(title) ===")
}

// MARK: - Test entry point

@main
struct JSCBridgeTest {

    static func main() {
        // Unbuffered output: a crash must not swallow the report.
        setvbuf(stdout, nil, _IONBF, 0)
        var options: [String: String] = [:]
        var argumentIndex = 1
        while argumentIndex < CommandLine.arguments.count {
            let key = CommandLine.arguments[argumentIndex]
            if key.hasPrefix("--"), argumentIndex + 1 < CommandLine.arguments.count {
                options[String(key.dropFirst(2))] = CommandLine.arguments[argumentIndex + 1]
                argumentIndex += 2
            } else {
                argumentIndex += 1
            }
        }

        guard let resourcesPath = options["resources"],
              let workspacePath = options["workspace"],
              let davRootPath = options["dav-root"],
              let serverURL = options["server"],
              let fixturesPath = options["fixtures"] else {
            FileHandle.standardError.write(
                Data("missing --resources / --workspace / --dav-root / --server / --fixtures\n".utf8))
            exit(2)
        }

        let resourcesURL = URL(fileURLWithPath: resourcesPath)
        let workspaceURL = URL(fileURLWithPath: workspacePath)
        let davRootURL = URL(fileURLWithPath: davRootPath)
        let fixturesURL = URL(fileURLWithPath: fixturesPath)

        let epubPath = fixturesURL.appendingPathComponent("fixture.epub").path
        let txtPath = fixturesURL.appendingPathComponent("fixture.txt").path
        let uploadPath = fixturesURL.appendingPathComponent("upload.txt").path
        let bigPath = fixturesURL.appendingPathComponent("big.txt").path
        let cloudBooksDir = workspaceURL.appendingPathComponent("cloud-books").path
        let settingsPath = workspaceURL.appendingPathComponent("host-state.json").path
        try? FileManager.default.createDirectory(atPath: cloudBooksDir, withIntermediateDirectories: true)

        // MARK: - The runtime

        section("0. 加载共享内核")
        let runtime: SharedCoreRuntime
        do {
            runtime = try SharedCoreRuntime(scriptDirectory: resourcesURL)
            check("内核加载成功", true, runtime.scriptDirectory.path)
        } catch {
            check("内核加载成功", false, "\(error)")
            report()
            exit(1)
        }

        // The native HTTP gate only lets the declared hosts through, so the
        // calls that talk to the fake server carry its host.
        let httpScope = SharedCorePathScope(
            httpHosts: [URL(string: serverURL)?.host?.lowercased() ?? "127.0.0.1"]
        )

        // MARK: - JavaScript helpers

        // The parser helpers: read a book through the native file op, then run
        // the core renderer on the bytes.
        let parserHelpers = #"""
(function () {
  'use strict';
  var global = globalThis;

  global.__testReadBytes = function (path) {
    var raw = global.__easyReadNative('readFileBase64', { path: path });
    return global.__easyReadB64Decode(raw.base64);
  };

  /** Encodes byte values and returns the base64 string. */
  global.__testB64Encode = function (values) {
    return global.__easyReadB64Encode(new Uint8Array(values));
  };

  /** Decodes a base64 string and returns the byte values. */
  global.__testB64 = function (text) {
    var bytes = global.__easyReadB64Decode(text);
    var out = [];
    for (var i = 0; i < bytes.length; i++) { out.push(bytes[i]); }
    return out;
  };

  /** Copies a file through the bridge (base64 in, base64 out). */
  global.__testCopyFile = function (from, to) {
    var raw = global.__easyReadNative('readFileBase64', { path: from });
    var bytes = global.__easyReadB64Decode(raw.base64);
    global.__easyReadNative('writeFileBase64', {
      path: to,
      base64: global.__easyReadB64Encode(bytes)
    });
    return { length: bytes.length };
  };

  global.__testSha256 = function (path) {
    return global.__easyReadNative('sha256File', { path: path }).sha256;
  };

  /** A plain GET through the bridge HTTP channel; resolves with the status. */
  global.__testGetStatus = function (url) {
    return global.__easyReadHttp({ method: 'GET', url: url })
      .then(function (response) { return { status: response.status }; });
  };

  /** A request the fake server answers only after a long delay. */
  global.__testSlowRequest = function (url, timeoutMs) {
    return global.__easyReadHttp({ method: 'GET', url: url, timeoutMs: timeoutMs })
      .then(function (response) { return { status: response.status }; });
  };
})();
"""#

        // The fake cloud: a snapshot built with the kernel's own canonical
        // JSON, so the manifest digests match what the sync engine verifies.
        let cloudBuilderScript = #"""
(function () {
  'use strict';
  var global = globalThis;
  var Core = global.EasyReadCore;
  var native = global.__easyReadNative;

  global.__testBuildCloud = function (config, bookPath, title) {
    var JsonNode = Core.JsonNode;
    var JsonCodec = Core.JsonCodec;

    var raw = native('readFileBase64', { path: bookPath });
    var bytes = global.__easyReadB64Decode(raw.base64);
    var digest = Core.sha256Hex(bytes);
    var remoteName = digest + '.txt';
    var objectPath = 'objects/books/' + remoteName;
    var createdAt = Date.UTC(2025, 0, 2, 3, 4, 5);
    var snapshotName = '20250102-030405-000';
    var objectID = 'fixture-object-0001';

    var extra = JsonNode.object();
    extra.set('schemaVersion', JsonNode.number(1));
    var webdav = JsonNode.object();
    webdav.set('accountKey', JsonNode.string('fixture-account'));
    webdav.set('path', JsonNode.string(objectPath));
    webdav.set('sha256', JsonNode.string(digest));
    webdav.set('syncedAt', JsonNode.number(createdAt));
    extra.set('webdav', webdav);

    var entry = JsonNode.object();
    entry.set('author', JsonNode.string('EasyRead'));
    entry.set('createDate', JsonNode.number(createdAt));
    entry.set('displayName', JsonNode.string(title));
    entry.set('extraJSON', JsonNode.string(JsonCodec.stringify(extra, true, false, true)));
    entry.set('fileSize', JsonNode.string(String(bytes.length)));
    entry.set('fileType', JsonNode.string('txt'));
    entry.set('fromType', JsonNode.string(''));
    entry.set('isLock', JsonNode.number(0));
    entry.set('isReadOver', JsonNode.number(0));
    entry.set('isRemove', JsonNode.number(0));
    entry.set('isTop', JsonNode.number(0));
    entry.set('lastOpenDate', JsonNode.number(createdAt));
    entry.set('objectID', JsonNode.string(objectID));
    entry.set('parentId', JsonNode.string(''));
    entry.set('picModel', JsonNode.number(0));
    entry.set('pinYinName', JsonNode.string(title));
    entry.set('progress', JsonNode.string('12.5'));
    entry.set('readChapter', JsonNode.number(1));
    entry.set('readPage', JsonNode.number(0));
    entry.set('readText', JsonNode.string('清晨的雾气还没有散尽'));
    entry.set('score', JsonNode.number(0));
    entry.set('updatedAt', JsonNode.number(createdAt));

    var files = JsonNode.array();
    files.arrayValue.push(entry);

    var root = JsonNode.object();
    root.set('app', JsonNode.string('readerZen'));
    root.set('createdAt', JsonNode.number(createdAt));
    root.set('deviceId', JsonNode.string('fixture-device'));
    root.set('formatVersion', JsonNode.number(1));
    root.set('files', files);

    var snapshotText = JsonCodec.stringify(root, true, true, true);
    var snapshotDigest = Core.WebDavClient.computeSnapshotDigest(root);

    var manifest = JsonNode.object();
    manifest.set('app', JsonNode.string('readerZen'));
    manifest.set('books', JsonNode.array());
    manifest.set('covers', JsonNode.array());
    manifest.set('createdAt', JsonNode.number(createdAt));
    manifest.set('createdAtText', JsonNode.string('2025-01-02 03:04:05'));
    manifest.set('dataPath', JsonNode.string('snapshots/' + snapshotName + '/readerzen.json'));
    manifest.set('dataSha256', JsonNode.string(snapshotDigest.sha256));
    manifest.set('dataSize', JsonNode.number(snapshotDigest.size));
    manifest.set('formatVersion', JsonNode.number(3));
    manifest.set('snapshotRoot', JsonNode.string('snapshots/' + snapshotName));
    var history = JsonNode.array();
    history.arrayValue.push(Core.SyncRules.historyEntry(snapshotName, createdAt));
    manifest.set('snapshots', history);

    var rootDir = config.davRoot + '/' + config.collection;
    native('writeFileText', {
      path: rootDir + '/manifest.json',
      text: JsonCodec.stringify(manifest, true, true, true)
    });
    native('writeFileText', {
      path: rootDir + '/snapshots/' + snapshotName + '/readerzen.json',
      text: snapshotText
    });
    native('writeFileText', {
      path: rootDir + '/snapshots/' + snapshotName + '/manifest.json',
      text: JSON.stringify({
        app: 'readerZen',
        createdAt: createdAt,
        dataPath: 'snapshots/' + snapshotName + '/readerzen.json',
        dataSha256: snapshotDigest.sha256,
        dataSize: snapshotDigest.size,
        snapshotRoot: 'snapshots/' + snapshotName
      }, null, 2)
    });
    native('writeFileBase64', {
      path: rootDir + '/objects/books/' + remoteName,
      base64: global.__easyReadB64Encode(bytes)
    });

    return {
      snapshotName: snapshotName,
      remoteName: remoteName,
      sha256: digest,
      size: bytes.length,
      dataSha256: snapshotDigest.sha256,
      dataSize: snapshotDigest.size
    };
  };
})();
"""#

        let config: [String: Any] = [
            "server": serverURL,
            "username": "tester",
            "password": "tester",
            "namespace": "zenreader",
            "userAgent": "EasyRead-macOS-JSC/test",
            "cloudBooksDir": cloudBooksDir,
            "settingsPath": settingsPath,
            "davRoot": davRootURL.path,
            "collection": "ZenReader/v1",
            "deviceId": "mac-jsc-bridge-test",
        ]
        do {
            _ = try runtime.evaluate(parserHelpers)
            _ = try runtime.evaluate(cloudBuilderScript)
            // The formal entry point: the kernel's SyncHost implementation.
            _ = try runtime.callJS("__easyReadCreateHost", arguments: [config])
            check("注入测试脚本与 SyncHost", true)
        } catch {
            check("注入测试脚本与 SyncHost", false, "\(error)")
        }

        // MARK: - 1. The kernel and its exports

        section("1. 内核加载与导出符号")
        if let exports = try? runtime.evaluateJSON("Object.keys(globalThis.EasyReadCore)") as? [String] {
            check("EasyReadCore 是对象", exports.count > 0, "\(exports.count) 个导出")
            let required = ["renderEPUB", "renderTXT", "renderMOBI", "renderCBZ", "renderFB2",
                            "renderRTF", "renderDOCX", "renderMarkdown",
                            "ZenSyncEngine", "WebDavClient", "ZipArchive", "JsonCodec", "sha256Hex"]
            let missing = required.filter { !exports.contains($0) }
            check("解析器/同步符号齐全", missing.isEmpty,
                  missing.isEmpty ? "\(required.count) 个关键符号" : "缺少 \(missing)")
        } else {
            check("EasyReadCore 是对象", false)
        }

        if let version = try? runtime.evaluateJSON("globalThis.EasyReadCore.CORE_PARSER_VERSION") {
            check("能读到内核版本", !asString(version).isEmpty, asString(version))
        } else {
            check("能读到内核版本", false)
        }

        // MARK: - 2. EPUB

        section("2. EPUB 解析")
        do {
            let started = Date()
            let rendered = try runtime.callJS("__easyReadRenderBook", arguments: [epubPath, ["kind": "epub"]], timeout: 30)
            let elapsed = Date().timeIntervalSince(started) * 1000
            guard let book = asDictionary(rendered) else {
                check("epub: 解析成功", false, "没有拿到 RenderedBook")
                throw SharedCoreError.invalidEnvelope("no RenderedBook")
            }
            check("epub: 解析成功", true, String(format: "%.0f ms", elapsed))
            check("epub: 没有错误", asString(book["error"]).isEmpty, asString(book["error"]))
            let title = asString(book["title"])
            check("epub: 标题来自 OPF", title.contains("原型测试书"), title)
            let chapters = asDictionaries(book["chapters"])
            check("epub: 章节数为 3", chapters.count == 3, "\(chapters.count)")
            let chapterTitles = chapters.map { asString($0["title"]) }
            check("epub: 章节标题正确", chapterTitles.contains("第一章 出发"),
                  chapterTitles.joined(separator: " / "))
            let html = asString(book["html"])
            check("epub: 正文包含第一章内容", html.contains("清晨的雾气"), "\(html.count) 字符")
            check("epub: html 含 section", html.contains("<section"), "")
            let textModel = asDictionary(book["textModel"])
            let modelChapters = asDictionaries(textModel?["chapters"])
            check("epub: textModel 有 3 章", modelChapters.count == 3, "\(modelChapters.count)")
            let totalLength = asDouble(textModel?["totalLength"])
            check("epub: textModel 总长度大于 0", totalLength > 0, "\(Int(totalLength))")

            let assets = asDictionaries(book["assets"])
            check("epub: 收集到 1 个内嵌图片", assets.count == 1, "\(assets.count)")
            if let asset = assets.first {
                let relative = asString(asset["path"])
                let mime = asString(asset["mime"])
                check("epub: asset 路径在 assets/ 下", relative.hasPrefix("assets/"), relative)
                check("epub: asset 类型是 png", mime.contains("png"), mime)
                let bytes = SharedCoreRuntime.bytes(from: asset["bytes"])
                check("epub: asset 字节是 Uint8Array", bytes != nil,
                      bytes.map { "\($0.count) 字节" } ?? "nil")
                check("epub: asset 是合法 PNG",
                      bytes?.starts(with: [0x89, 0x50, 0x4E, 0x47]) == true,
                      bytes.map { String($0.prefix(4).map { String(format: "%02X", $0) }.joined(separator: " ")) } ?? "")
                check("epub: HTML 引用了 asset 路径", html.contains(relative), relative)
            }

            // Write the assets to disk through the native op and read them back.
            let assetDirectory = workspaceURL.appendingPathComponent("reader-assets").path
            try? FileManager.default.createDirectory(atPath: assetDirectory,
                                                     withIntermediateDirectories: true)
            let withAssets = asDictionary(try runtime.callJS(
                "__easyReadRenderBook",
                arguments: [epubPath, ["kind": "epub", "assetDirectory": assetDirectory]],
                timeout: 30))
            let written = asDictionaries(withAssets?["assetFiles"])
            check("asset 落盘成功", written.count == assets.count, "\(written.count) 个文件")
            for entry in written {
                let path = asString(entry["path"])
                let exists = FileManager.default.fileExists(atPath: path)
                let size = fileSize(path)
                check("asset 文件存在且非空: \(URL(fileURLWithPath: path).lastPathComponent)",
                      exists && size > 0, "\(size) 字节")
            }
        } catch {
            check("epub: 解析成功", false, "\(error)")
        }

        // MARK: - 3. TXT

        section("3. TXT 解析")
        do {
            let rendered = try runtime.callJS("__easyReadRenderBook", arguments: [txtPath, ["kind": "txt"]], timeout: 30)
            guard let book = asDictionary(rendered) else {
                check("txt: 解析成功", false, "没有拿到 RenderedBook")
                throw SharedCoreError.invalidEnvelope("no RenderedBook")
            }
            check("txt: 解析成功", true)
            check("txt: 没有错误", asString(book["error"]).isEmpty, asString(book["error"]))
            let chapters = asDictionaries(book["chapters"])
            check("txt: 章节数为 3", chapters.count == 3, "\(chapters.count)")
            let firstTitle = chapters.first.map { asString($0["title"]) } ?? ""
            check("txt: 章节标题来自正文", firstTitle.contains("第一章"), firstTitle)
            let html = asString(book["html"])
            check("txt: html 含 section", html.contains("<section"), "")
            let textModel = asDictionary(book["textModel"])
            let modelChapters = asDictionaries(textModel?["chapters"])
            check("txt: textModel 有 3 章", modelChapters.count == 3, "\(modelChapters.count)")
        } catch {
            check("txt: 解析成功", false, "\(error)")
        }

        // MARK: - 4. SHA-256 (native vs. the kernel's pure JS implementation)

        section("4. SHA-256（原生 vs 内核纯 JS）")
        do {
            let nativeDigest = asString(try runtime.callJS("__testSha256", arguments: [txtPath]))
            let kernelDigest = asString(try runtime.evaluateJSON(
                "globalThis.EasyReadCore.sha256Hex(globalThis.__testReadBytes(\(jsQuote(txtPath))))"))
            check("两种实现结果一致", !nativeDigest.isEmpty && nativeDigest == kernelDigest, nativeDigest)
        } catch {
            check("两种实现结果一致", false, "\(error)")
        }

        // MARK: - 4a. Base64 in JavaScript

        section("4a. base64 编解码")
        do {
            let abc = asArray(try runtime.evaluateJSON("globalThis.__testB64('QUJD')"))
            check("解码 ABC", abc.map { Int(asDouble($0)) } == [65, 66, 67],
                  "\(abc.map { Int(asDouble($0)) })")
            let encoded = asString(try runtime.evaluateJSON("globalThis.__testB64Encode([104,101,108,108,111])"))
            check("编码 hello", encoded == "aGVsbG8=", encoded)
            let hello = asArray(try runtime.evaluateJSON("globalThis.__testB64('aGVsbG8=')"))
            check("解码 hello（带补位）",
                  hello.map { Int(asDouble($0)) } == [104, 101, 108, 108, 111],
                  "\(hello.map { Int(asDouble($0)) })")
        } catch {
            check("解码 ABC", false, "\(error)")
        }

        // MARK: - 4b. A file copied through the bridge keeps its bytes

        section("4b. 文件经桥复制")
        do {
            let copyPath = workspaceURL.appendingPathComponent("copied.txt").path
            let copied = asDictionary(try runtime.callJS("__testCopyFile",
                                                          arguments: [txtPath, copyPath]))
            check("复制后大小一致", asDouble(copied?["length"]) == Double(fileSize(txtPath)),
                  "\(copied?["length"] ?? "-")")
            check("复制后 SHA-256 一致",
                  asString(try runtime.callJS("__testSha256", arguments: [copyPath]))
                    == asString(try runtime.callJS("__testSha256", arguments: [txtPath])),
                  "")
        } catch {
            check("复制后大小一致", false, "\(error)")
        }

        // MARK: - 5. The sync engine against the local fake WebDAV server

        section("5. 同步引擎（本地假 WebDAV）")
        // The values are extracted right away: a dictionary must not be kept
        // across another call into the runtime.
        var cloudRemoteName = ""
        var cloudDigest = ""
        var cloudSize = 0.0
        do {
            if let built = asDictionary(try runtime.callJS("__testBuildCloud",
                                                           arguments: [config, txtPath, "原型测试文本"])) {
                cloudRemoteName = asString(built["remoteName"])
                cloudDigest = asString(built["sha256"])
                cloudSize = asDouble(built["size"])
            }
            let remoteName = cloudRemoteName
            let digest = cloudDigest
            check("假云端快照已生成", !remoteName.isEmpty, remoteName)
            check("假云端对象文件已落盘",
                  FileManager.default.fileExists(atPath:
                    davRootURL.appendingPathComponent("ZenReader/v1/objects/books/\(remoteName)").path))
            check("内核快照摘要已计算", digest.count == 64, digest)
            let cloudObjectPath = davRootURL
                .appendingPathComponent("ZenReader/v1/objects/books/\(remoteName)").path
            let cloudDigest = asString(try runtime.callJS("__testSha256", arguments: [cloudObjectPath]))
            check("云端对象文件的 SHA-256 与内核一致", cloudDigest == digest,
                  "\(cloudDigest) vs \(digest)")

            // --- download ---
            let downloadStarted = Date()
            let downloadResult = asDictionary(try runtime.callJS("__easyReadRunSync",
                                                                  arguments: ["download"],
                                                                  timeout: 30,
                                                                  scope: httpScope))
            let downloadMs = Date().timeIntervalSince(downloadStarted) * 1000
            check("sync('download') 没有失败", downloadResult != nil, String(format: "%.0f ms", downloadMs))
            check("sync('download') downloadedBooks == 1",
                  asDouble(downloadResult?["downloadedBooks"]) == 1,
                  "\(downloadResult?["downloadedBooks"] ?? "-")")
            check("sync('download') totalRemoteBooks == 1",
                  asDouble(downloadResult?["totalRemoteBooks"]) == 1,
                  "\(downloadResult?["totalRemoteBooks"] ?? "-")")
            let downloadFailures = (downloadResult?["failures"] as? [String]) ?? []
            check("sync('download') 没有失败条目", downloadFailures.isEmpty,
                  downloadFailures.joined(separator: " | "))
            let progressEvents = asDouble(try runtime.evaluateJSON(
                "globalThis.__easyReadProgress ? globalThis.__easyReadProgress.length : 0"))
            check("sync('download') 触发了进度回调", progressEvents > 0, "\(Int(progressEvents)) 次")

            let shelf = asDictionaries(try runtime.evaluateJSON("globalThis.__easyReadShelf"))
            check("书架上有 1 本书", shelf.count == 1, "\(shelf.count)")
            if let book = shelf.first {
                let localPath = asString(book["path"])
                check("下载的文件落到了本地", FileManager.default.fileExists(atPath: localPath), localPath)
                let size = fileSize(localPath)
                let expected = cloudSize
                check("下载文件大小与云端一致", Double(size) == expected, "\(size) vs \(Int(expected))")
                let digestOnDisk = asString(try runtime.callJS("__testSha256", arguments: [localPath]))
                check("下载文件的 SHA-256 与内核一致", digestOnDisk == digest, digestOnDisk)
            }
        } catch {
            check("sync('download') 没有失败", false, "\(error)")
        }

        // MARK: - 6. Upload

        section("6. 同步上传")
        do {
            // A book that only exists locally has to reach the cloud.
            _ = try runtime.evaluate("""
                (function () {
                  var host = globalThis.__easyReadHost;
                  var book = host.createBook();
                  book.path = \(jsQuote(uploadPath));
                  book.title = '上传测试书';
                  book.format = 'TXT';
                  book.size = host.fileSize(book.path);
                  book.id = host.makeBookId();
                  host.addBook(book);
                  host.flushLibrary();
                  return book.id;
                })()
                """)
            let uploadResult = asDictionary(try runtime.callJS("__easyReadRunSync",
                                                               arguments: ["upload"],
                                                               timeout: 30,
                                                               scope: httpScope))
            check("sync('upload') 没有失败", uploadResult != nil)
            check("sync('upload') uploadedBooks == 1",
                  asDouble(uploadResult?["uploadedBooks"]) == 1,
                  "\(uploadResult?["uploadedBooks"] ?? "-")")
            let uploadFailures = (uploadResult?["failures"] as? [String]) ?? []
            check("sync('upload') 没有失败条目", uploadFailures.isEmpty,
                  uploadFailures.joined(separator: " | "))
            let snapshot = asString(uploadResult?["uploadedSnapshot"])
            check("sync('upload') 发布了新快照", !snapshot.isEmpty, snapshot)

            let objectsDirectory = davRootURL.appendingPathComponent("ZenReader/v1/objects/books")
            let objects = (try? FileManager.default.contentsOfDirectory(atPath: objectsDirectory.path)) ?? []
            check("云端 objects/books 有 2 个文件", objects.count == 2, "\(objects.count)")
            let snapshotsDirectory = davRootURL.appendingPathComponent("ZenReader/v1/snapshots")
            let snapshots = (try? FileManager.default.contentsOfDirectory(atPath: snapshotsDirectory.path)) ?? []
            check("云端只保留当前这 1 个快照目录", snapshots.count == 1, "\(snapshots.count)")

            // The cloud must still be readable through the same HTTP channel.
            let remoteName = cloudRemoteName
            let probe = asDictionary(try runtime.callJS(
                "__testGetStatus",
                arguments: ["\(serverURL)/ZenReader/v1/objects/books/\(remoteName)"],
                timeout: 20,
                scope: httpScope))
            check("上传后仍能通过 HTTP 通道读取云端", asDouble(probe?["status"]) == 200,
                  "\(probe?["status"] ?? "-")")
        } catch {
            check("sync('upload') 没有失败", false, "\(error)")
        }

        // MARK: - 7. Errors and timeouts

        section("7. 错误与超时路径")
        do {
            var raised = false
            var message = ""
            let started = Date()
            do {
                _ = try runtime.callJS("__testSlowRequest",
                                       arguments: ["\(serverURL)/slow", 400],
                                       timeout: 20,
                                       scope: httpScope)
            } catch {
                raised = true
                message = "\(error)"
            }
            let elapsed = Date().timeIntervalSince(started)
            check("超时请求抛出可读错误", raised, message)
            check("超时请求没有挂死", elapsed < 15, String(format: "%.1f s", elapsed))

            // The runtime must still serve requests after the failure.
            let alive = try runtime.evaluateJSON("1 + 1")
            check("异常之后运行时仍然可用", asDouble(alive) == 2, "\(alive ?? "-")")
            let shelf = asDictionaries(try runtime.evaluateJSON("globalThis.__easyReadShelf"))
            check("异常之后书架数据完好", shelf.count == 2, "\(shelf.count) 本书")
        } catch {
            check("超时请求抛出可读错误", false, "\(error)")
        }

        // MARK: - 8. Threading

        section("8. 线程模型")
        do {
            // A long call on a background thread must not block the main thread.
            let finished = DispatchSemaphore(value: 0)
            var backgroundElapsed: TimeInterval = 0
            var backgroundError = ""
            var backgroundChapters = 0
            DispatchQueue.global(qos: .userInitiated).async {
                let started = Date()
                do {
                    let rendered = try runtime.callJS("__easyReadRenderBook", arguments: [bigPath, ["kind": "txt"]], timeout: 60)
                    backgroundChapters = asDictionaries(asDictionary(rendered)?["chapters"]).count
                } catch {
                    backgroundError = "\(error)"
                }
                backgroundElapsed = Date().timeIntervalSince(started)
                finished.signal()
            }

            // The main thread stays responsive while the background call runs.
            var spins = 0
            var maxLoopGap: TimeInterval = 0
            var lastTick = Date()
            let responsivenessStart = Date()
            while Date().timeIntervalSince(responsivenessStart) < 0.3 {
                if finished.wait(timeout: .now()) != .timedOut { break }
                let nowTick = Date()
                maxLoopGap = max(maxLoopGap, nowTick.timeIntervalSince(lastTick))
                lastTick = nowTick
                spins += 1
                Thread.sleep(forTimeInterval: 0.0005)
            }
            // A blocked main thread shows a single ~300ms pause; OS sleep granularity
            // on loaded CI runners only stretches individual short sleeps slightly.
            check("后台线程调用时主线程没有被卡住", maxLoopGap < 0.05,
                  "循环 \(spins) 次，最大间隔 \(Int(maxLoopGap * 1000)) ms")

            if finished.wait(timeout: .now()) == .timedOut {
                finished.wait()
            }
            check("后台线程上的解析成功", backgroundError.isEmpty, backgroundError)
            check("后台线程上的解析有章节", backgroundChapters > 0, "\(backgroundChapters) 章")
            check("后台线程上的解析耗时合理", backgroundElapsed < 60,
                  String(format: "%.0f ms", backgroundElapsed * 1000))

            // The main thread also gets its result.
            let mainStarted = Date()
            let mainResult = try runtime.callJS("__easyReadRenderBook", arguments: [txtPath, ["kind": "txt"]], timeout: 30)
            let mainElapsed = Date().timeIntervalSince(mainStarted)
            check("主线程也能拿到结果", asDictionary(mainResult) != nil,
                  String(format: "%.0f ms", mainElapsed * 1000))
            check("主线程调用在合理时间内返回", mainElapsed < 10, String(format: "%.2f s", mainElapsed))
        } catch {
            check("后台线程上的解析成功", false, "\(error)")
        }

        // MARK: - Summary

        report()
        exit(failureNames.isEmpty ? 0 : 1)
    }

    static func report() {
        print("\n=== Summary ===")
        print("  checks: \(checkCount), failures: \(failureNames.count)")
        for name in failureNames {
            print("  FAILED: \(name)")
        }
    }
}

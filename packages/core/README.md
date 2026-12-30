# @easyread/core

四个客户端共享的 TypeScript 内核。目前 **HarmonyOS 与 Android 直接引用同一份
源码**，用同一个包名 `easyread_core` 导入。

## 目录

```
packages/core/
  Index.ts                        # 包入口（统一导出）
  oh-package.json5                # Harmony 本地模块清单（name: easyread_core，main: Index.ts）
  hvigorfile.ts                   # HAR 模块构建脚本
  build-profile.json5             # 模块构建配置
  src/main/module.json5           # 模块声明（type: har）
  src/main/ets/
    parser/                       # 15 个解析器文件：EPUB / TXT / MOBI / FB2 / CBZ / RTF / DOCX / MD、
                                  #   ZipReader、Inflate、XmlLite、HtmlText、ZenJson、BookTypes、Bytes
    sync/
      WebDavUrl.ts                # 服务器地址归一化、两个根（accountUrl / rootUrl）的规则
      WebDavClient.ts             # WebDAV 协议客户端 + WebDavTransport 传输接口
      Encoding.ts                 # 纯 TS 的 UTF-8、Base64 编码与 PROPFIND href 解析
  tests/
    parsers.test.mjs              # 共享解析器回归测试（两端都跑）
    webdav-client.test.mjs        # 内存假传输上的 WebDAV 协议测试（两端都跑）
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

1. **不能 import 任何平台的包**（`@kit.*`、`easyread_core` 之外的应用模块、
   Node 内置模块、`window`）。解析器和 `sync/` 都必须能在纯 Node 里跑——测试靠
   这一点把两端的代码放在一起验证。
2. **跨平台差异通过接口注入**，写在 `.ts` 文件里。Harmony 的 `.ts` 文件不能 import
   `.ets` 文件（ArkTS 规则），所以纯逻辑一律放 `.ts`，各平台的 `.ets` 适配器去调用它。
3. 给纯逻辑配测试（放 `tests/`，并在两端的测试运行器里都加上），保证两端的改动
   都是一起验证的。
4. 改完跑一遍两端的测试与构建；Harmony 的完整 HAP 构建需要在 DevEco 环境里做。

## 下一步可收的共享代码

同步逻辑 `ZenSyncService` 还分处两端。它的合并规则、墓碑处理、进度换算都是纯逻辑，
可以直接进 core；剩下的是对平台服务的调用（书库、设置、文件、书签）。把这些抽成接口
（类似 `WebDavTransport`），同步逻辑就能像 WebDAV 客户端一样两端共用一份。

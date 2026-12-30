# EasyRead

一个应用，四个平台实现。

EasyRead 是一款本地电子书阅读器，支持 macOS、Windows、HarmonyOS 和 Android。
四个客户端共享同一套云端书库与阅读进度协议（ZenReader / 坚果云 WebDAV），
因此在任意设备上读过的书，换到另一台设备能接着读。

| 平台 | 技术栈 | 目录 |
|---|---|---|
| macOS | Swift / AppKit 原生 | [`apps/mac`](apps/mac) |
| Windows | Electron | [`apps/windows`](apps/windows) |
| HarmonyOS | ArkTS / ArkUI 原生 | [`apps/harmony`](apps/harmony) |
| Android | Java WebView 壳 + TypeScript 阅读内核 | [`apps/android`](apps/android) |

四个端**不共享实现代码**——Swift、CommonJS、ArkTS、TypeScript 无法共用一份
源码。它们共享的是两样东西：

1. **协议规范** —— [`packages/spec/PROTOCOL.md`](packages/spec/PROTOCOL.md)，
   云端 WebDAV 目录结构、快照格式、校验和算法的唯一权威定义。
2. **黄金测试向量** —— [`packages/spec/fixtures/`](packages/spec/fixtures)，
   每个客户端都必须跑通的同一组断言。

这就是「同一个应用」在这个仓库里的含义：**同一份协议，同一组测试，
而不是同一份代码**。

## 为什么分成四个目录而不是合并实现

各端的历史、功能和目标用户都不同，且技术栈没有交集：

- HarmonyOS 与 Android 共享一份 TypeScript 解析层（历史上是复制粘贴的），
  但两端的 UI 层和服务层已经各自演化；
- Windows 是从 Mac 版移植的 Electron 实现，格式解析层是独立写的；
- macOS 是原生 Swift，结构与其它三端完全不同。

强行抽公共库会引入一个跨语言的构建系统，收益不足以抵消复杂度。共享协议和
测试向量则以极低的成本，拿到了真正要紧的东西：**行为一致**。

## 快速开始

### 各端独立构建

```sh
# macOS
cd apps/mac && ARCH=universal ./build.sh

# Windows
cd apps/windows && npm ci && npm test && npm run dist

# HarmonyOS —— 用 DevEco Studio 打开 apps/harmony
# 签名配置需要在 DevEco 里设置，仓库不含任何证书材料

# Android
cd apps/android/web && npm ci && npm run build
cd .. && ./gradlew assembleDebug
```

### 跑协议测试

每个客户端都有针对共享向量的测试：

```sh
node packages/spec/run-vectors.mjs                            # 参考执行器
(cd apps/harmony  && node --experimental-transform-types --test tests/protocol-vectors.test.mjs)
(cd apps/android/web && npm test)
(cd apps/windows && node tools/protocol-vectors-test.js)
(cd apps/mac && ./tests/run-protocol-vectors.sh)
```

改协议时，四端测试必须同时变绿。详见
[`packages/spec/README.md`](packages/spec/README.md)。

## CI

每个平台一个 workflow，按目录触发，互不干扰：

| Workflow | 触发路径 | 内容 |
|---|---|---|
| `protocol.yml` | `packages/spec/**` | 参考执行器跑向量 |
| `macos.yml` | `apps/mac/**` | 向量测试 + 构建 universal 二进制 |
| `windows.yml` | `apps/windows/**` | 回归测试 + 打包 NSIS 安装包 |
| `harmony.yml` | `apps/harmony/**` | 向量测试 + 回归测试 |
| `android.yml` | `apps/android/**` | 类型检查 + 向量测试 + 构建 APK |

## 发布

各端版本号独立。tag 带上平台前缀，避免互相冲突：

```
windows-v1.0.1
macos-v0.9.6
harmony-v1.1.0
android-v1.0.0
```

## 历史

四个平台原本是四个独立仓库，2026 年 12 月合并到这里，保留了全部提交历史：

- `EasyRead-Mac`（Swift）
- `EasyRead-Windows`（Electron）
- `EasyRead-Harmony`（ArkTS）
- `EasyRead-Android`（新建，此前只有本地代码）

`git log --follow` 可以追溯每个平台目录的完整来历。

## 许可

MIT

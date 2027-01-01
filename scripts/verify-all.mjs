#!/usr/bin/env node
/**
 * Runs EasyRead's cross-platform tests and native builds locally in one command.
 *
 * The `spec` group is a set of read-only drift checks: reference vectors, the
 * regenerated golden fixtures (built in a temporary copy so the repository is
 * never rewritten), the Windows vendored rules, the privacy policy outputs,
 * the design tokens and the two shared-core bundles.
 *
 * Usage:
 *   node scripts/verify-all.mjs                  # all tests + native builds
 *   node scripts/verify-all.mjs --quick          # tests/typechecks only (no HAP/APK/app builds)
 *   node scripts/verify-all.mjs --only=core,mac  # subset: spec,core,harmony,android,mac,windows
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

const args = process.argv.slice(2);
const quick = args.includes('--quick');
const onlyArg = args.find((arg) => arg.startsWith('--only='));
const only = onlyArg ? new Set(onlyArg.slice('--only='.length).split(',').map((s) => s.trim())) : null;
const enabled = (group) => !only || only.has(group);

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const devecoApp = '/Applications/DevEco-Studio.app/Contents';
const devecoNode = path.join(devecoApp, 'tools/node/bin/node');
const hvigorScript = path.join(devecoApp, 'tools/hvigor/hvigor/bin/hvigor.js');

function firstExisting(paths) {
  return paths.find((candidate) => candidate && fs.existsSync(candidate)) || '';
}

function findFullJdkHome() {
  if (process.env.JAVA_HOME &&
    fs.existsSync(path.join(process.env.JAVA_HOME, 'bin/javac')) &&
    fs.existsSync(path.join(process.env.JAVA_HOME, 'bin/jlink'))) {
    return process.env.JAVA_HOME;
  }
  const candidates = [
    '/usr/local/share/android-tools-download/jdk-17.0.21+9/Contents/Home',
    '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
    '/usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
    '/usr/lib/jvm/java-17-openjdk-amd64',
    '/usr/lib/jvm/java-17-openjdk-arm64',
  ];
  return firstExisting(candidates) || process.env.JAVA_HOME || '';
}

const androidJava = findFullJdkHome();
const androidSdk = process.env.ANDROID_HOME || firstExisting([
  path.join(os.homedir(), 'Library/Android/sdk'),
  path.join(os.homedir(), 'Android/Sdk'),
]);

function harmonyEnv() {
  const javaHome = path.join(devecoApp, 'jbr/Contents/Home');
  const env = { ...process.env, DEVECO_SDK_HOME: path.join(devecoApp, 'sdk') };
  if (fs.existsSync(javaHome)) env.JAVA_HOME = javaHome;
  const pathParts = [
    env.JAVA_HOME ? path.join(env.JAVA_HOME, 'bin') : '',
    path.dirname(devecoNode),
    path.join(devecoApp, 'tools/ohpm/bin'),
  ].filter(Boolean);
  env.PATH = pathParts.join(path.delimiter) + (env.PATH ? path.delimiter + env.PATH : '');
  return env;
}

function runStep(label, cwd, command, commandArgs, env = process.env, timeoutMs = 20 * 60 * 1000, hint = '') {
  const started = Date.now();
  const result = spawnSync(command, commandArgs, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: timeoutMs,
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const ok = result.status === 0 && !result.error;
  if (ok) {
    console.log(`PASS  ${label} (${seconds}s)`);
  } else {
    console.log(`FAIL  ${label} (${seconds}s, status=${result.status})`);
    const combined = ((result.stdout || '') + '\n' + (result.stderr || '') + '\n' + (result.error ? result.error.message : '')).trim();
    const lines = combined.split('\n');
    console.log(lines.slice(-60).join('\n'));
    if (hint.length > 0) {
      console.log('提示：' + hint);
    }
  }
  return ok;
}

function sha256(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/**
 * Checks that the committed golden vectors still match the reference
 * implementations.
 *
 * The generators write into the directory that holds them, so the whole
 * packages/spec tree is copied into a temporary directory first and the
 * generators run there. The repository's own fixtures are never rewritten by
 * this check, so a verify run cannot destroy uncommitted work.
 */
function checkVectorFixturesDrift() {
  const specDir = path.join(root, 'packages', 'spec');
  const fixturesDir = path.join(specDir, 'fixtures');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-spec-vectors-'));
  const label = '向量 fixtures 重生成漂移检查';
  const started = Date.now();
  try {
    const copyDir = path.join(tempDir, 'spec');
    fs.cpSync(specDir, copyDir, {
      recursive: true,
      filter: (source) => path.basename(source) !== 'node_modules',
    });

    const build = spawnSync(npmBin, ['run', 'build'], {
      cwd: copyDir,
      env: process.env,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 5 * 60 * 1000,
    });
    if (build.status !== 0 || build.error) {
      console.log(`FAIL  ${label} (向量生成器执行失败, status=${build.status})`);
      console.log(((build.stdout || '') + '\n' + (build.stderr || '') + '\n' +
        (build.error ? build.error.message : '')).trim());
      return false;
    }

    const committed = fs.readdirSync(fixturesDir).filter((name) => name.endsWith('.json')).sort();
    const regenerated = fs.readdirSync(path.join(copyDir, 'fixtures'))
      .filter((name) => name.endsWith('.json')).sort();
    const drifted = [];
    for (const name of new Set([...committed, ...regenerated])) {
      const a = path.join(fixturesDir, name);
      const b = path.join(copyDir, 'fixtures', name);
      if (!fs.existsSync(a) || !fs.existsSync(b)) {
        drifted.push(`${name}（一方缺失）`);
        continue;
      }
      if (sha256(a) !== sha256(b)) {
        drifted.push(name);
      }
    }

    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    if (drifted.length === 0) {
      console.log(`PASS  ${label} (${seconds}s)`);
      return true;
    }
    console.log(`FAIL  ${label} (${seconds}s)`);
    console.log('以下向量与参考实现重新生成的结果不一致：' + drifted.join('、'));
    console.log('向量被手改或参考实现与向量不一致：请改参考实现/生成器后重新生成，不要手改 fixtures。');
    const stat = spawnSync('git', ['diff', '--stat', '--', 'packages/spec/fixtures'], {
      cwd: root,
      encoding: 'utf8',
    });
    if (stat.stdout && stat.stdout.trim().length > 0) {
      console.log('当前工作区里 packages/spec/fixtures 的未提交改动（仅供参考，本检查没有改写任何文件）：');
      console.log(stat.stdout.trim());
    }
    return false;
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

const results = [];

if (enabled('spec')) {
  results.push(['spec vectors', runStep('spec 参考向量', root, process.execPath, ['packages/spec/run-vectors.mjs'])]);
  results.push(['spec fixture drift', checkVectorFixturesDrift()]);
  results.push(['shared rules drift', runStep('Windows 共享规则 vendor 漂移检查', root, process.execPath,
    ['apps/windows/tools/sync-shared-rules.mjs', '--check'], process.env, 5 * 60 * 1000,
    '可能是 packages/spec 的参考规则正在被并行修改导致；请在 spec 改动稳定后重新生成（node apps/windows/tools/sync-shared-rules.mjs）。')]);
  results.push(['privacy page drift', runStep('隐私政策网页漂移检查', root, process.execPath,
    ['docs/build-privacy-page.mjs', '--check'])]);
  results.push(['privacy drift', runStep('四端隐私政策生成文件漂移检查', root, process.execPath,
    ['docs/build-privacy-resources.mjs', '--check'])]);
  results.push(['privacy tools tests', runStep('隐私政策生成脚本自测', root, process.execPath,
    ['--test', 'scripts/privacy-tools.test.mjs'])]);
  results.push(['signing helper tests', runStep('Harmony 签名脚本纯函数测试', root, process.execPath,
    ['--test', 'scripts/harmony-signing.test.mjs'])]);
  results.push(['design tokens', runStep('四端设计令牌生成文件漂移检查', root, process.execPath,
    ['packages/design-tokens/build.mjs', '--check'])]);
  results.push(['windows shared core', runStep('Windows 共享内核 bundle 漂移检查', root, process.execPath,
    ['apps/windows/tools/build-shared-core.mjs', '--check'], process.env, 20 * 60 * 1000,
    '可能是 packages/core 正在被并行修改导致；请在 core 改动稳定后重打 bundle（node apps/windows/tools/build-shared-core.mjs）。')]);
  results.push(['mac shared core', runStep('macOS 共享内核 bundle 漂移检查', root, process.execPath,
    ['apps/mac/tools/build-core-bundle.mjs', '--check'], process.env, 20 * 60 * 1000,
    '可能是 packages/core 正在被并行修改导致；请在 core 改动稳定后重打 bundle（node apps/mac/tools/build-core-bundle.mjs）。')]);
}

if (enabled('core')) {
  results.push(['core tests', runStep('core 独立全量测试', path.join(root, 'packages/core'), npmBin, ['test'])]);
}

if (enabled('harmony')) {
  const testsDir = path.join(root, 'apps/harmony/tests');
  results.push(['harmony tests', runStep('Harmony Node 测试（本地 + core 全部共享测试）', testsDir, npmBin, ['test'])]);
  if (!quick) {
    const nodeBin = fs.existsSync(devecoNode) ? devecoNode : process.execPath;
    results.push(['harmony hvigor build', runStep('Harmony hvigor ArkTS 严格编译与 HAP 打包',
      path.join(root, 'apps/harmony'), nodeBin,
      [hvigorScript, '--mode', 'module', '-p', 'product=default', 'assembleHap', '--no-daemon'],
      harmonyEnv())]);
  }
}

if (enabled('android')) {
  const webDir = path.join(root, 'apps/android/web');
  results.push(['android typecheck', runStep('Android web tsc 类型检查', webDir, npmBin, ['run', 'typecheck'])]);
  results.push(['android tests', runStep('Android Node 测试（本地 + core 全部共享测试）', webDir, npmBin, ['test'])]);
  results.push(['android web build', runStep('Android web 资源构建', webDir, npmBin, ['run', 'build'])]);
  if (!quick) {
    const gradleEnv = { ...process.env };
    if (androidJava) gradleEnv.JAVA_HOME = androidJava;
    if (androidSdk) gradleEnv.ANDROID_HOME = androidSdk;
    gradleEnv.PATH = (androidJava ? path.join(androidJava, 'bin') + path.delimiter : '') + (gradleEnv.PATH || '');
    results.push(['android gradle', runStep('Android JVM 单测 + Debug/Release(R8) APK 构建',
      path.join(root, 'apps/android'), path.join(root, 'apps/android/gradlew'),
      [':app:testDebugUnitTest', ':app:assembleDebug', ':app:assembleRelease', '--no-daemon'], gradleEnv)]);
  }
}

if (enabled('mac')) {
  const macDir = path.join(root, 'apps/mac');
  results.push(['mac vectors & policy tests', runStep('macOS 向量/策略/安全/隐私测试与脚本测试', macDir,
    './tests/run-protocol-vectors.sh', [])]);
  if (!quick) {
    results.push(['mac universal build', runStep('macOS universal 构建与签名校验', macDir, './build.sh', [],
      { ...process.env, ARCH: 'universal' })]);
    results.push(['mac dmg package', runStep('macOS DMG 打包与挂载包签名校验', macDir, './package-dmg.sh', [])]);
  }
}

if (enabled('windows')) {
  results.push(['windows npm test', runStep('Windows 全量回归（含共享规则检查、UI、跨源与冒烟测试）',
    path.join(root, 'apps/windows'), npmBin, ['test'], process.env, 30 * 60 * 1000)]);
}

const failed = results.filter(([, ok]) => !ok);
console.log(`\nSummary: ${results.length - failed.length} passed, ${failed.length} failed`);
if (failed.length > 0) {
  console.log('Failed steps: ' + failed.map(([name]) => name).join(', '));
  process.exit(1);
}

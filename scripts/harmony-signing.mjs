#!/usr/bin/env node
/**
 * Helper for managing HarmonyOS local signing material without losing it to
 * `skip-worktree` surprises or committing passwords.
 *
 * Local signing material and backups live outside the repository in
 * `~/.easyread/` with mode 0600. Secret values are never printed to stdout.
 *
 * Usage:
 *   node scripts/harmony-signing.mjs status          # read-only status
 *   node scripts/harmony-signing.mjs backup          # back up current local build-profile.json5
 *   node scripts/harmony-signing.mjs export          # export signingConfigs to ~/.easyread/ (0600)
 *   node scripts/harmony-signing.mjs apply [file]    # build local profile from clean HEAD template + material, set skip-worktree
 *   node scripts/harmony-signing.mjs clean-template  # restore clean tracked template, clear skip-worktree (backs up first)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
export const PROFILE_REL = 'apps/harmony/build-profile.json5';

export function stripJson5Noise(text) {
  let out = '';
  let i = 0;
  let quote = '';
  while (i < text.length) {
    const ch = text[i];
    if (quote) {
      out += ch;
      if (ch === '\\') {
        out += text[i + 1] || '';
        i += 2;
        continue;
      }
      if (ch === quote) quote = '';
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

export function parseJson5Loose(text) {
  return JSON.parse(stripJson5Noise(text));
}

export function cleanBuildTemplate(headText) {
  const data = parseJson5Loose(headText);
  const app = data && data.app ? data.app : data;
  app.signingConfigs = [];
  for (const product of Array.isArray(app.products) ? app.products : []) {
    if (Object.prototype.hasOwnProperty.call(product, 'signingConfig')) {
      delete product.signingConfig;
    }
  }
  return data;
}

export function applySigningMaterial(headText, material) {
  if (!material || !Array.isArray(material.signingConfigs) || material.signingConfigs.length === 0) {
    throw new Error('material 文件必须包含非空 signingConfigs 数组');
  }
  const data = cleanBuildTemplate(headText);
  const app = data.app || data;
  app.signingConfigs = material.signingConfigs;
  const preferred = material.signingConfigs[0].name || 'default';
  for (const product of Array.isArray(app.products) ? app.products : []) {
    product.signingConfig = preferred;
  }
  return data;
}

function backupDir() {
  return path.join(os.homedir(), '.easyread');
}

function writePrivate(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.chmodSync(path.dirname(filePath), 0o700);
  fs.writeFileSync(filePath, content, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Best-effort on non-POSIX filesystems.
  }
}

function headTemplateText() {
  return execFileSync('git', ['show', `HEAD:${PROFILE_REL}`], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function profilePath() {
  return path.join(root, PROFILE_REL);
}

function backupCurrentProfile() {
  const current = fs.readFileSync(profilePath(), 'utf8');
  const target = path.join(backupDir(), 'harmony-build-profile.backup.json5');
  writePrivate(target, current);
  return target;
}

function setSkipWorktree(flag) {
  execFileSync('git', ['update-index', flag, '--', PROFILE_REL], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function printStatus() {
  const flagLine = execFileSync('git', ['ls-files', '-v', '--', PROFILE_REL], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  const flag = flagLine.split(/\s+/)[0] || '';
  const raw = fs.existsSync(profilePath()) ? fs.readFileSync(profilePath(), 'utf8') : '';
  const hasSecrets = /"(?:keyPassword|storePassword)"\s*:/.test(raw);
  const backupFile = path.join(backupDir(), 'harmony-build-profile.backup.json5');
  const materialFile = path.join(backupDir(), 'harmony-signing-material.json');
  console.log(`git ls-files 标记: ${flag || '(unknown)'}（S = skip-worktree 已启用）`);
  console.log(`本地 build-profile.json5 含签名字段: ${hasSecrets ? '是' : '否'}`);
  console.log(`~/.easyread 备份存在: ${fs.existsSync(backupFile) ? '是' : '否'}`);
  console.log(`~/.easyread signingConfigs 导出存在: ${fs.existsSync(materialFile) ? '是' : '否'}`);
  if (hasSecrets && !fs.existsSync(materialFile)) {
    console.log('建议运行一次 `node scripts/harmony-signing.mjs export` 把 signingConfigs 备份到仓库外的 ~/.easyread/。');
  }
}

function main() {
  const [command = 'status', arg] = process.argv.slice(2);
  const materialDefault = path.join(backupDir(), 'harmony-signing-material.json');

  if (command === 'status') {
    printStatus();
    return;
  }
  if (command === 'backup') {
    console.log('已备份当前本地配置到: ' + backupCurrentProfile());
    return;
  }
  if (command === 'export') {
    const raw = fs.readFileSync(profilePath(), 'utf8');
    const parsed = parseJson5Loose(raw);
    const signingConfigs = parsed?.app?.signingConfigs;
    if (!Array.isArray(signingConfigs) || signingConfigs.length === 0) {
      throw new Error('当前 build-profile.json5 的 app.signingConfigs 为空，没有可导出的签名配置');
    }
    const target = path.join(backupDir(), 'harmony-signing-material.json');
    writePrivate(target, JSON.stringify({ signingConfigs }, null, 2) + '\n');
    console.log('已导出 signingConfigs（文件权限 0600，不含明文输出）到: ' + target);
    console.log('同时已备份完整 build-profile.json5 到: ' + backupCurrentProfile());
    return;
  }
  if (command === 'apply') {
    const materialFile = arg ? path.resolve(process.cwd(), arg) : materialDefault;
    const material = JSON.parse(fs.readFileSync(materialFile, 'utf8'));
    const next = applySigningMaterial(headTemplateText(), material);
    if (fs.existsSync(profilePath())) {
      backupCurrentProfile();
    }
    writePrivate(profilePath(), JSON.stringify(next, null, 2) + '\n');
    setSkipWorktree('--skip-worktree');
    console.log('已从干净模板与签名材料生成本地 build-profile.json5 并设置 skip-worktree（旧文件已备份到 ~/.easyread）。');
    return;
  }
  if (command === 'clean-template') {
    if (fs.existsSync(profilePath())) {
      backupCurrentProfile();
    }
    const clean = cleanBuildTemplate(headTemplateText());
    writePrivate(profilePath(), JSON.stringify(clean, null, 2) + '\n');
    setSkipWorktree('--no-skip-worktree');
    console.log('已恢复干净的跟踪模板并清除 skip-worktree（之前内容已备份到 ~/.easyread，可用 apply 恢复签名）。');
    return;
  }
  throw new Error(`未知子命令：${command}（支持 status / backup / export / apply / clean-template）`);
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invoked === fileURLToPath(import.meta.url)) {
  main();
}

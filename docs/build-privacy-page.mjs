#!/usr/bin/env node
/**
 * Builds the public privacy policy page from docs/privacy-policy.md.
 *
 * The Markdown file is the single source of truth. The page and every in-app
 * policy view are generated from it by this script and
 * docs/build-privacy-resources.mjs.
 *
 * Usage:
 *   node docs/build-privacy-page.mjs [output-file]
 *   node docs/build-privacy-page.mjs --check [output-file]
 *
 * With --check the page is regenerated in memory and compared against the
 * file on disk. Nothing is written: a stale page is reported and the script
 * exits with a non-zero status.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Inline markup: `code`, **bold**, [text](url). */
function inline(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, (_, strong) => `<strong>${strong}</strong>`);
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g,
    (_, label, href) => `<a href="${href}">${label}</a>`);
  return out;
}

/** A stable slug for the heading anchors. */
function slug(text) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
}

export function renderPrivacyBody(markdown) {
  const lines = markdown.split('\n');
  const blocks = [];
  let list = null;

  function flushList() {
    if (list !== null) {
      blocks.push(`<ul>\n${list.map((item) => `  <li>${inline(item)}</li>`).join('\n')}\n</ul>`);
      list = null;
    }
  }

  for (const raw of lines) {
    const line = raw.trim();

    if (line.length === 0) {
      flushList();
      continue;
    }
    if (line.startsWith('---')) {
      flushList();
      blocks.push('<hr />');
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading !== null) {
      flushList();
      const level = heading[1].length;
      const text = heading[2];
      blocks.push(`<h${level} id="${slug(text)}">${inline(text)}</h${level}>`);
      continue;
    }
    if (line.startsWith('- ')) {
      if (list === null) list = [];
      list.push(line.slice(2));
      continue;
    }
    flushList();
    blocks.push(`<p>${inline(line)}</p>`);
  }
  flushList();
  return blocks.join('\n');
}

export function buildPrivacyPage(markdown) {
  const body = renderPrivacyBody(markdown);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="description" content="EasyRead 电子书阅读器的隐私政策，说明本地书籍、WebDAV 同步、权限和费用相关的处理方式。">
<title>EasyRead 隐私政策</title>
<style>
  :root {
    --bg: #f4f5f7;
    --card: #ffffff;
    --text: #24292f;
    --muted: #5b6573;
    --accent: #0a66c2;
    --border: #e3e6ee;
    --code-bg: #f2f4f7;
  }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    margin: 0;
    padding: 40px 20px 48px;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
      "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
    font-size: 16px;
    line-height: 1.8;
  }
  .page {
    max-width: 820px;
    margin: 0 auto;
    padding: 52px 64px 56px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 14px;
    box-shadow: 0 10px 30px rgba(20, 30, 50, 0.06);
  }
  h1, h2, h3 {
    color: #111827;
    line-height: 1.35;
    font-weight: 650;
  }
  h1 {
    margin: 0 0 28px;
    padding-bottom: 18px;
    font-size: 32px;
    letter-spacing: -0.01em;
  }
  h2 {
    margin: 40px 0 14px;
    font-size: 22px;
  }
  h3 {
    margin: 28px 0 10px;
    font-size: 18px;
  }
  p { margin: 12px 0; }
  ul { margin: 12px 0; padding-left: 24px; }
  li { margin: 8px 0; }
  code {
    background: var(--code-bg);
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 1px 5px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.9em;
  }
  a { color: var(--accent); }
  hr {
    margin: 32px 0;
    border: 0;
    border-top: 1px solid var(--border);
  }
  .footer {
    max-width: 820px;
    margin: 22px auto 0;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
  }
  @media (max-width: 640px) {
    body { padding: 16px 12px 32px; }
    .page { padding: 30px 22px 34px; }
    h1 { font-size: 26px; }
  }
</style>
</head>
<body>
<main class="page">
${body}
</main>
<footer class="footer">
  <p>本页面由 <a href="https://github.com/KBDZequalsCK/EasyRead">KBDZequalsCK/EasyRead</a> 的 <code>docs/privacy-policy.md</code> 生成。</p>
</footer>
</body>
</html>
`;
}

/**
 * A short description of the first differences between two texts.
 *
 * Returns an empty string when the texts are identical.
 */
export function describeDifference(existing, expected, maxLines = 20) {
  if (existing === expected) {
    return '';
  }
  const left = existing.split('\n');
  const right = expected.split('\n');
  const notes = [];
  let shown = 0;
  for (let i = 0; i < Math.max(left.length, right.length) && shown < maxLines; i++) {
    const a = left[i];
    const b = right[i];
    if (a === b) {
      continue;
    }
    shown += 1;
    if (a === undefined) {
      notes.push(`第 ${i + 1} 行：磁盘缺少内容，生成结果为 ${JSON.stringify(b)}`);
    } else if (b === undefined) {
      notes.push(`第 ${i + 1} 行：磁盘多出内容 ${JSON.stringify(a)}`);
    } else {
      notes.push(`第 ${i + 1} 行：磁盘为 ${JSON.stringify(a)}，生成结果为 ${JSON.stringify(b)}`);
    }
  }
  if (shown === 0) {
    notes.push('内容行数不同，但逐行比较没有差异。');
  }
  if (notes.length < maxLines) {
    notes.push(`（磁盘 ${left.length} 行，生成结果 ${right.length} 行）`);
  }
  return notes.join('\n');
}

/**
 * Compares the page that would be generated against the file on disk.
 *
 * Returns { ok, target, detail }. Never writes anything.
 */
export function checkPrivacyPage(target, markdown) {
  const expected = buildPrivacyPage(markdown);
  if (!existsSync(target)) {
    return {
      ok: false,
      target,
      detail: '文件不存在（请运行 node docs/build-privacy-page.mjs 生成）',
    };
  }
  const existing = readFileSync(target, 'utf8');
  if (existing === expected) {
    return { ok: true, target, detail: '' };
  }
  return { ok: false, target, detail: describeDifference(existing, expected) };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const positional = args.filter((arg) => arg !== '--check');
  const source = join(here, 'privacy-policy.md');
  const target = positional.length > 0
    ? resolve(process.cwd(), positional[0])
    : join(here, 'privacy', 'index.html');
  const markdown = readFileSync(source, 'utf8');
  if (checkOnly) {
    const result = checkPrivacyPage(target, markdown);
    if (!result.ok) {
      console.error('隐私政策网页已过期：' + result.target);
      if (result.detail.length > 0) {
        console.error(result.detail);
      }
      console.error('请运行 node docs/build-privacy-page.mjs 重新生成。');
      process.exit(1);
    }
    console.log('privacy page is up to date: ' + result.target);
  } else {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, buildPrivacyPage(markdown), 'utf8');
    console.log('privacy page written to ' + target);
  }
}

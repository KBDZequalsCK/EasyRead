/**
 * Unit tests for the privacy policy build tools.
 *
 * Run with: node --test scripts/privacy-tools.test.mjs
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildPrivacyPage,
  checkPrivacyPage,
  describeDifference,
  renderPrivacyBody,
} from '../docs/build-privacy-page.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const pageScript = join(root, 'docs', 'build-privacy-page.mjs');
const resourceScript = join(root, 'docs', 'build-privacy-resources.mjs');
const policySource = join(root, 'docs', 'privacy-policy.md');

function run(script, args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

test('the committed privacy page matches the markdown source', () => {
  const result = run(pageScript, ['--check']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('the committed in-app privacy resources match the markdown source', () => {
  const result = run(resourceScript, ['--check']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('--check reports a stale page and does not write it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'easyread-privacy-'));
  try {
    const target = join(dir, 'index.html');
    writeFileSync(target, '<!doctype html>\n<html><body>stale</body></html>\n', 'utf8');
    const before = readFileSync(target, 'utf8');

    const result = run(pageScript, ['--check', target]);
    assert.notEqual(result.status, 0, 'a stale page must fail the check');
    assert.match(result.stderr, /隐私政策网页已过期/);
    assert.match(result.stderr, /第 \d+ 行/);
    assert.equal(readFileSync(target, 'utf8'), before, '--check must not write the file');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--check reports a missing page', () => {
  const dir = mkdtempSync(join(tmpdir(), 'easyread-privacy-'));
  try {
    const target = join(dir, 'missing.html');
    const result = run(pageScript, ['--check', target]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /文件不存在/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the page generator still writes the file when asked', () => {
  const dir = mkdtempSync(join(tmpdir(), 'easyread-privacy-'));
  try {
    const target = join(dir, 'index.html');
    const result = run(pageScript, [target]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const written = readFileSync(target, 'utf8');
    assert.equal(written, buildPrivacyPage(readFileSync(policySource, 'utf8')));

    const check = run(pageScript, ['--check', target]);
    assert.equal(check.status, 0, check.stdout + check.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('checkPrivacyPage accepts the committed page and rejects a modified one', () => {
  const markdown = readFileSync(policySource, 'utf8');
  const committed = join(root, 'docs', 'privacy', 'index.html');
  const ok = checkPrivacyPage(committed, markdown);
  assert.equal(ok.ok, true, ok.detail);

  const stale = checkPrivacyPage(join(root, 'docs', 'privacy', 'index.html') + '.missing', markdown);
  assert.equal(stale.ok, false);
});

test('describeDifference is empty for identical texts', () => {
  assert.equal(describeDifference('a\nb\n', 'a\nb\n'), '');
  assert.notEqual(describeDifference('a\nb\n', 'a\nc\n'), '');
});

test('renderPrivacyBody escapes markup and renders headings and lists', () => {
  const body = renderPrivacyBody([
    '# 标题',
    '',
    '- 第一项 `代码`',
    '- [链接](https://example.com)',
    '',
    '<script>alert(1)</script>',
  ].join('\n'));
  assert.match(body, /<h1 id="标题">标题<\/h1>/);
  assert.match(body, /<ul>/);
  assert.match(body, /<code>代码<\/code>/);
  assert.match(body, /<a href="https:\/\/example\.com">链接<\/a>/);
  assert.ok(!body.includes('<script>'), 'raw script tags must be escaped');
  assert.match(body, /&lt;script&gt;/);
});

test('the generated page carries the policy text and the generator notice', () => {
  const markdown = readFileSync(policySource, 'utf8');
  const page = buildPrivacyPage(markdown);
  assert.match(page, /^<!doctype html>/);
  assert.match(page, /<html lang="zh-CN">/);
  assert.match(page, /本页面由/);
  assert.ok(page.includes(renderPrivacyBody(markdown)));
});

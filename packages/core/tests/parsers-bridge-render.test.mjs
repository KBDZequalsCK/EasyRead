/**
 * Tests for renderForBridge (core parser projection for host bridges).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  renderBookBytes,
  renderForBridge,
} from 'easyread_core';

const utf8 = (text) => new TextEncoder().encode(text);

test('renderForBridge renders text formats and omits full textModel by default', () => {
  const bytes = utf8('第一章 开头\n\n这是正文内容，包含足够文字用于测试文本模型。\n\n第二章 继续\n\n更多正文。\n');
  const result = renderForBridge('txt', bytes, false);
  assert.equal(result.error, '');
  assert.ok(result.html.includes('这是正文内容'));
  assert.equal(typeof result.title, 'string');
  assert.equal(typeof result.author, 'string');
  assert.equal(typeof result.css, 'string');
  assert.equal(typeof result.coverPath, 'string');
  assert.equal(typeof result.encodingWarning, 'string');
  assert.ok(Array.isArray(result.chapters));
  assert.equal(result.hasTextModel, true);
  assert.ok(result.textModelLength > 0);
  assert.equal(result.textModel, null, 'textModel must not be serialized by default');
  assert.equal(result.coverBytes, null);
  assert.equal(result.coverBase64, '');
  assert.equal(result.coverMime, '');

  const withModel = renderForBridge('TXT', bytes, false, null, true);
  assert.ok(withModel.textModel !== null, 'includeTextModel=true exposes core textModel from same pass');
  assert.equal(withModel.textModel.totalLength, withModel.textModelLength);
  assert.equal(withModel.html, result.html);

  const direct = renderBookBytes('TXT', bytes, { publisherStyles: false, imageLoader: null });
  assert.equal(result.chapters.length, direct.chapters.length);
  for (let i = 0; i < direct.chapters.length; i++) {
    const row = result.chapters[i];
    assert.equal(row.title, direct.chapters[i].title);
    assert.equal(row.level, direct.chapters[i].level);
    assert.equal(row.progress, direct.chapters[i].progress);
    assert.equal(row.anchorId, direct.chapters[i].anchorId);
    assert.equal(typeof row.title, 'string');
    assert.equal(typeof row.level, 'number');
    assert.equal(typeof row.progress, 'number');
    assert.equal(typeof row.anchorId, 'string');
  }
});

test('renderForBridge markdown normalization, imageLoader and JSON-safe metadata', () => {
  const md = '# 标题一\n\n第一段文字。\n\n## 子标题\n\n第二段文字。\n';
  const byMarkdown = renderForBridge('markdown', utf8(md), false);
  const byMd = renderForBridge('.MD', utf8(md), false);
  assert.equal(byMarkdown.error, '');
  assert.equal(byMarkdown.html, byMd.html);
  assert.ok(byMarkdown.chapters.length >= 1);

  const mdImage = utf8('# 图\n\n![插图](pic.png)\n');
  const loadedPaths = [];
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const withImage = renderForBridge('MD', mdImage, false, (relativePath) => {
    loadedPaths.push(relativePath);
    return relativePath === 'pic.png' ? pngBytes : null;
  });
  assert.equal(withImage.error, '');
  assert.ok(loadedPaths.includes('pic.png'), 'imageLoader callback is invoked with relative path');

  const json = JSON.stringify(withImage);
  assert.ok(typeof json === 'string' && json.length > 0);
});

test('renderForBridge surfaces renderer and unsupported format errors in error field', () => {
  const pdf = renderForBridge('PDF', utf8('%PDF-1.4'), false);
  assert.ok(pdf.error.length > 0, 'unsupported PDF format reported via error');
  assert.equal(pdf.error, '暂不支持的格式：PDF');

  const badEpub = renderForBridge('EPUB', new Uint8Array([1, 2, 3, 4]), false);
  assert.ok(badEpub.error.length > 0, 'broken EPUB reported via error instead of throwing');
  assert.equal(badEpub.html, '');
  assert.deepEqual(badEpub.chapters, []);
});

test('renderForBridge returns real EPUB cover bytes and matching coverBase64', (t) => {
  const repoRoot = process.env.EASYREAD_REPO_ROOT;
  const samplePath = repoRoot ? join(repoRoot, 'apps', 'harmony', 'samples', 'beijing.epub') : '';
  if (!samplePath || !existsSync(samplePath)) {
    t.skip('beijing.epub sample not available');
    return;
  }
  const bytes = new Uint8Array(readFileSync(samplePath));
  const result = renderForBridge('epub', bytes, true);
  assert.equal(result.error, '');
  assert.ok(result.title.length > 0);
  assert.ok(result.chapters.length > 0);
  assert.ok(result.coverPath.length > 0, 'EPUB sample exposes coverPath');
  assert.ok(result.coverBytes instanceof Uint8Array, 'cover bytes matched from assets');
  assert.ok(result.coverBytes.length > 0);
  assert.ok(result.coverMime.startsWith('image/'), 'coverMime populated: ' + result.coverMime);
  assert.equal(Buffer.from(result.coverBytes).toString('base64'), result.coverBase64);
  assert.equal(Buffer.from(result.coverBase64, 'base64').equals(Buffer.from(result.coverBytes)), true);

  const direct = renderBookBytes('EPUB', bytes, { publisherStyles: true, imageLoader: null });
  const asset = direct.assets.find((a) => a.path === direct.coverPath);
  assert.ok(asset !== undefined, 'asset matching coverPath exists in book.assets');
  assert.ok(Buffer.from(result.coverBytes).equals(Buffer.from(asset.bytes)));
});

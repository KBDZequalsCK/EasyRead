/**
 * Shared parser tests, run by every client that uses the core.
 *
 * The same file runs in the HarmonyOS test runner and in the Android one.
 * Both resolve 'easyread_core' to packages/core, so a parser change is
 * exercised on both platforms. Real books come from apps/harmony/samples.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  ChapterLink, HtmlText, TextCodec, ZipArchive, renderEPUB, renderTXT,
} from 'easyread_core';

const repoRoot = process.env.EASYREAD_REPO_ROOT;
assert.ok(repoRoot, 'EASYREAD_REPO_ROOT must point at the repository root');
const samplesDir = join(repoRoot, 'apps', 'harmony', 'samples');

test('every sample EPUB parses into readable content with a chapter list', () => {
  const names = readdirSync(samplesDir).filter((name) => name.endsWith('.epub')).sort();
  assert.ok(names.length >= 5, 'the sample EPUB collection must be present');

  for (const name of names) {
    const bytes = new Uint8Array(readFileSync(join(samplesDir, name)));
    const zip = ZipArchive.open(bytes);
    const book = renderEPUB(zip, false);
    assert.equal(book.error, '', name + ' must parse without an error');
    assert.ok(book.html.length > 1000, name + ' must produce body HTML');
    assert.ok(book.chapters.length > 0, name + ' must produce a table of contents');
  }
});

test('chapter levels distinguish volume dividers from ordinary chapters', () => {
  assert.equal(HtmlText.chapterHeadingLevel('第一卷 少年'), 0);
  assert.equal(HtmlText.chapterHeadingLevel('第三章 初识'), 1);
  assert.equal(HtmlText.chapterHeadingLevel('Book 2'), 0);
});

test('a plain novel keeps a flat list of chapters at one level', () => {
  const text = [
    '第一章 开始', '正文第一段。正文第二段。',
    '第二章 继续', '正文第三段。正文第四段。',
    '第三章 结束', '正文第五段。正文第六段。',
  ].join('\n\n');
  const book = renderTXT(new TextEncoder().encode(text), 'utf-8');
  assert.equal(book.error, '');
  assert.ok(book.chapters.length >= 3, 'each heading becomes a chapter');
  for (const link of book.chapters) {
    assert.equal(link.level, 1, 'ordinary chapters sit at level 1');
  }
});

test('normalizeChapterLevels leaves a structured table of contents alone', () => {
  const links = [];
  const a = new ChapterLink(); a.title = '第一卷'; a.level = 0; links.push(a);
  const b = new ChapterLink(); b.title = '第一章'; b.level = 1; links.push(b);
  const c = new ChapterLink(); c.title = '第二卷'; c.level = 0; links.push(c);
  HtmlText.normalizeChapterLevels(links, '测试合集');
  assert.deepEqual(links.map((link) => link.level), [0, 1, 0]);
});

test('normalizeChapterLevels groups a flat list that contains volumes', () => {
  const links = [];
  for (const title of ['第一卷 少年', '第一章 起', '第二章 承', '第二卷 远行', '第三章 转']) {
    const link = new ChapterLink();
    link.title = title;
    link.level = 1;
    links.push(link);
  }
  HtmlText.normalizeChapterLevels(links, '测试合集');
  assert.equal(links[0].level, 0, 'a volume divider becomes a parent row');
  assert.equal(links[3].level, 0);
  assert.equal(links[1].level, 1);
  assert.equal(links[2].level, 1);
});

test('text decoding handles UTF-8 Chinese text', () => {
  const sample = '给岁月以文明，而不是给文明以岁月';
  assert.equal(TextCodec.decode(new TextEncoder().encode(sample)), sample);
});

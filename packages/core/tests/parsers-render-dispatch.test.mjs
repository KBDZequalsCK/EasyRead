/**
 * The format dispatch shared by the HarmonyOS and the Android reader.
 *
 * The dispatch decides which renderer handles which format; the platform
 * layers only supply the bytes and the image loader. The same file runs in
 * every client test runner.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  RenderDispatchOptions,
  TextCodec,
  isRenderableFormat,
  renderBookBytes,
} from 'easyread_core';

const repoRoot = process.env.EASYREAD_REPO_ROOT;
assert.ok(repoRoot, 'EASYREAD_REPO_ROOT must point at the repository root');
const samplesDir = join(repoRoot, 'apps', 'harmony', 'samples');

const utf8 = (text) => new TextEncoder().encode(text);

function options() {
  const result = new RenderDispatchOptions();
  return result;
}

test('every supported format is sent to its own renderer', () => {
  const txt = renderBookBytes('TXT', utf8('第一行\n第二行\n'), options());
  assert.equal(txt.error, '');
  assert.ok(txt.html.includes('第一行'), 'TXT must be rendered as plain text');

  const md = renderBookBytes('MD', utf8('# 标题\n\n正文\n'), options());
  assert.equal(md.error, '');
  assert.ok(md.html.includes('<h1'), 'Markdown must be rendered as HTML');
  assert.ok(md.html.includes('标题'));

  const fb2 = renderBookBytes('FB2', utf8(
    '<?xml version="1.0"?><FictionBook><body><section><title><p>章节</p></title>' +
    '<p>正文内容</p></section></body></FictionBook>'), options());
  assert.equal(fb2.error, '');
  assert.ok(fb2.html.includes('正文内容'), 'FB2 must be rendered as HTML');

  const rtf = renderBookBytes('RTF', utf8('{\\rtf1\\ansi RTF 正文}'), options());
  assert.equal(rtf.error, '');
  assert.ok(rtf.html.length > 0, 'RTF must be rendered as HTML');
});

test('the MOBI family goes to the MOBI renderer', () => {
  const garbage = new Uint8Array([0x00, 0x01, 0x02, 0x03]);
  for (const format of ['MOBI', 'AZW', 'AZW3']) {
    const book = renderBookBytes(format, garbage, options());
    assert.equal(book.error, '不是有效的 MOBI/AZW 文件', format + ' must reach the MOBI renderer');
  }
});

test('an EPUB is opened as a ZIP archive and keeps the publisher styles on request', () => {
  const bytes = new Uint8Array(readFileSync(join(samplesDir, 'beijing.epub')));

  const plain = options();
  plain.publisherStyles = false;
  const plainBook = renderBookBytes('EPUB', bytes, plain);
  assert.equal(plainBook.error, '');
  assert.ok(plainBook.html.length > 0);
  assert.equal(plainBook.css, '', 'the publisher stylesheet is left out when it is not asked for');

  const styled = options();
  styled.publisherStyles = true;
  const styledBook = renderBookBytes('EPUB', bytes, styled);
  assert.equal(styledBook.error, '');
  assert.ok(styledBook.css.length > 0, 'the publisher stylesheet must be kept when it is asked for');
});

test('an unsupported format comes back as an error instead of an exception', () => {
  const book = renderBookBytes('PDF', utf8('%PDF-1.4'), options());
  assert.equal(book.error, '暂不支持的格式：PDF');
  assert.equal(book.html, '');

  assert.equal(isRenderableFormat('epub'), true);
  assert.equal(isRenderableFormat('AZW3'), true);
  assert.equal(isRenderableFormat('PDF'), false);
  assert.equal(isRenderableFormat('CBZ'), false);
});

test('a broken archive reports the format and the reason', () => {
  const garbage = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0x00]);
  const epub = renderBookBytes('EPUB', garbage, options());
  assert.ok(epub.error.includes('EPUB'), 'the error must name the format');
  assert.ok(epub.error.includes('不是有效的 ZIP 文件'), 'the error must explain the failure');

  const docx = renderBookBytes('DOCX', garbage, options());
  assert.ok(docx.error.includes('DOCX'), 'the error must name the format');
  assert.ok(docx.error.includes('不是有效的 ZIP 文件'), 'the error must explain the failure');
});

test('the image loader reaches the Markdown renderer', () => {
  const requested = [];
  const withLoader = options();
  withLoader.imageLoader = (relativePath) => {
    requested.push(relativePath);
    return new Uint8Array([1, 2, 3]);
  };
  const book = renderBookBytes('MD', utf8('![图](img.png)\n'), withLoader);
  assert.deepEqual(requested, ['img.png']);
  assert.equal(book.assets.length, 1);
  assert.equal(book.assets[0].bytes.length, 3);
  assert.equal(book.assets[0].path, 'assets/md-0.png');

  const withoutLoader = renderBookBytes('MD', utf8('![图](img.png)\n'), options());
  assert.equal(withoutLoader.assets.length, 0, 'without a loader no image is turned into an asset');
});

test('a text format without a platform decoder reports the downgrade', () => {
  const gbk = new Uint8Array([0xC4, 0xE3, 0xBA, 0xC3]);
  assert.equal(TextCodec.externalDecoder, null, 'the test must run without a platform decoder');

  const fb2 = renderBookBytes('FB2', gbk, options());
  assert.ok(fb2.encodingWarning.length > 0, 'the downgrade must be visible to the caller');
  assert.ok(fb2.encodingWarning.includes('GB18030'));

  const md = renderBookBytes('MD', gbk, options());
  assert.ok(md.encodingWarning.length > 0, 'the downgrade must be visible to the caller');

  // A platform that can decode the legacy encoding gets the real text and
  // no warning at all.
  TextCodec.externalDecoder = (bytes, encoding) => {
    assert.equal(encoding, 'gb18030');
    return '你好';
  };
  try {
    const decoded = renderBookBytes('MD', gbk, options());
    assert.equal(decoded.encodingWarning, '');
    assert.ok(decoded.html.includes('你好'));
  } finally {
    TextCodec.externalDecoder = null;
  }
});

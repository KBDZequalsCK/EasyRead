/**
 * Tests for renderForBridge cover extraction and chapter projection used by
 * the macOS cover loader and chapter-table bridge (wave 2).
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { renderForBridge } from 'easyread_core';

const utf8 = (text) => new TextEncoder().encode(text);

function tinyPngBytes() {
  const bytes = new Uint8Array(40);
  bytes.set([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], 0);
  bytes.set([0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x00], 16);
  return bytes;
}

function buildMobiWithCover(html, coverBytes) {
  const htmlBytes = utf8(html);
  const textLength = htmlBytes.length;

  // Records: [0] PalmDOC+MOBI+EXTH header, [1] text, [2] cover image resource.
  const recordCount = 3;
  const headerTableSize = 78 + recordCount * 8;
  const headerLength = 232;
  const exthOffset = 16 + headerLength; // MOBI header starts at byte 16 of record 0
  const exthLength = 12 + 12; // EXTH header + one 12-byte (201, 4-byte value) record
  const rec0 = new Uint8Array(Math.max(1024, exthOffset + exthLength));
  const dv0 = new DataView(rec0.buffer);
  rec0.set([0x4D, 0x4F, 0x42, 0x49], 16); // 'MOBI'
  dv0.setUint16(0x00, 1, false); // uncompressed
  dv0.setUint32(0x04, textLength, false);
  dv0.setUint16(0x08, 1, false); // one text record
  dv0.setUint16(0x0C, 0, false); // no DRM
  dv0.setUint32(0x14, headerLength, false);
  dv0.setUint32(0x1C, 65001, false); // UTF-8
  dv0.setUint32(0x24, 6, false); // MOBI6
  dv0.setUint32(0x6C, 2, false); // firstResource = record index 2
  dv0.setUint32(0x80, 0x40, false); // EXTH present flag

  rec0.set([0x45, 0x58, 0x54, 0x48], exthOffset); // 'EXTH'
  dv0.setUint32(exthOffset + 4, exthLength, false);
  dv0.setUint32(exthOffset + 8, 1, false);
  dv0.setUint32(exthOffset + 12, 201, false); // cover offset EXTH tag
  dv0.setUint32(exthOffset + 16, 12, false); // entry size
  dv0.setUint32(exthOffset + 20, 0, false); // cover = first resource (slot 1)

  const rec1 = new Uint8Array(textLength + 64);
  rec1.set(htmlBytes, 0);

  const recordStarts = [
    headerTableSize,
    headerTableSize + rec0.length,
    headerTableSize + rec0.length + rec1.length,
  ];
  const out = new Uint8Array(recordStarts[2] + coverBytes.length);
  out.set([0x42, 0x4F, 0x4F, 0x4B, 0x4D, 0x4F, 0x42, 0x49], 60); // 'BOOKMOBI'
  out[76] = (recordCount >> 8) & 0xFF;
  out[77] = recordCount & 0xFF;
  for (let i = 0; i < recordCount; i++) {
    const at = 78 + i * 8;
    out[at] = (recordStarts[i] >>> 24) & 0xFF;
    out[at + 1] = (recordStarts[i] >>> 16) & 0xFF;
    out[at + 2] = (recordStarts[i] >>> 8) & 0xFF;
    out[at + 3] = recordStarts[i] & 0xFF;
  }
  out.set(rec0, recordStarts[0]);
  out.set(rec1, recordStarts[1]);
  out.set(coverBytes, recordStarts[2]);
  return out;
}

test('renderForBridge extracts MOBI cover via EXTH 201 and returns core chapters', () => {
  const png = tinyPngBytes();
  const bytes = buildMobiWithCover(
    '<html><body><h2>第一章 封面书</h2><p>第一章的正文内容足够长用于文本模型。</p>' +
      '<h2>第二章 后续</h2><p>第二章继续内容。</p></body></html>',
    png,
  );
  const result = renderForBridge('mobi', bytes, false);
  assert.equal(result.error, '');
  assert.ok(result.coverPath.startsWith('assets/mobi-'), 'coverPath points into assets: ' + result.coverPath);
  assert.equal(result.coverBase64, Buffer.from(png).toString('base64'));
  assert.equal(result.coverMime, 'image/png');
  assert.ok(Buffer.from(result.coverBase64, 'base64').equals(Buffer.from(result.coverBytes)));

  assert.ok(result.chapters.length >= 1, 'MOBI chapters extracted from core parts');
  assert.ok(result.chapters[0].title.length > 0);
  for (const ch of result.chapters) {
    assert.equal(typeof ch.title, 'string');
    assert.equal(typeof ch.anchorId, 'string');
    assert.ok(ch.anchorId.startsWith('mobi-h-'), 'core HTML anchor id: ' + ch.anchorId);
    assert.ok(ch.progress >= 0 && ch.progress <= 1);
  }
  assert.equal(result.textModel, null);
  assert.ok(result.hasTextModel && result.textModelLength > 0);
});

test('renderForBridge extracts FB2 coverpage image and chapters without Swift parsers', () => {
  const png = tinyPngBytes();
  const b64 = Buffer.from(png).toString('base64');
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description><title-info><book-title>封面 FB2</book-title></title-info></description>
  <coverpage><image l:href="#cover-bin"/></coverpage>
  <body>
    <section><title><p>第一节</p></title><p>正文第一段内容。</p></section>
    <section><title><p>第二节</p></title><p>正文第二段内容。</p></section>
  </body>
  <binary id="cover-bin" content-type="image/png">${b64}</binary>
</FictionBook>`;
  const result = renderForBridge('fb2', utf8(xml), false);
  assert.equal(result.error, '');
  assert.equal(result.coverBase64, b64);
  assert.equal(result.coverMime, 'image/png');
  assert.ok(result.chapters.length >= 2);
  assert.equal(result.title, '封面 FB2');
});

test('renderForBridge chapters carry progress/locator fields for text formats', () => {
  const txt = renderForBridge('txt', utf8('第一章 起\n\n正文甲。\n\n第二章 承\n\n正文乙。\n'), false);
  assert.equal(txt.error, '');
  assert.ok(txt.chapters.length >= 1);
  for (const ch of txt.chapters) {
    assert.ok(ch.anchorId.startsWith('txt-h-'));
    assert.equal(typeof ch.locatorText, 'string');
  }
});

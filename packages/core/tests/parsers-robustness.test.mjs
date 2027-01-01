import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';

import {
  HtmlText, JsonCodec, TextCodec, XmlLite, ZipArchive, renderEPUB, renderFB2, renderTXT,
} from 'easyread_core';
import { HtmlSanitizer } from '../src/main/ets/parser/HtmlSanitizer';

// ------------------------------------------------------------------ ZIP helper

function concatBytes(parts) {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function u16(value) {
  return Uint8Array.of(value & 0xFF, (value >>> 8) & 0xFF);
}

function u32(value) {
  return Uint8Array.of(
    (value >>> 0) & 0xFF, (value >>> 8) & 0xFF, (value >>> 16) & 0xFF, (value >>> 24) & 0xFF
  );
}

function textBytes(text) {
  return new TextEncoder().encode(text);
}

/** Minimal ZIP writer; `name` may be raw bytes for non-UTF-8 file names. */
function buildZipBytes(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const data = entry.data;
    const method = entry.method !== undefined ? entry.method : 8;
    const compressed = method === 8 ? deflateRawSync(data, { level: 6 }) : data;
    const nameBytes = typeof entry.name === 'string' ? textBytes(entry.name) : entry.name;
    const localHeader = concatBytes([
      u32(0x04034B50), u16(20), u16(entry.flags || 0), u16(method), u16(0), u16(0),
      u32(0), u32(compressed.length), u32(data.length), u16(nameBytes.length), u16(0),
    ]);
    const localRecord = concatBytes([localHeader, nameBytes, compressed]);
    localParts.push(localRecord);

    const cdHeader = concatBytes([
      u32(0x02014B50), u16(20), u16(20), u16(entry.flags || 0), u16(method), u16(0), u16(0),
      u32(0), u32(compressed.length), u32(data.length),
      u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset),
    ]);
    centralParts.push(concatBytes([cdHeader, nameBytes]));
    offset += localRecord.length;
  }
  const localBytes = concatBytes(localParts);
  const cdBytes = concatBytes(centralParts);
  const eocd = concatBytes([
    u32(0x06054B50), u16(0), u16(0), u16(entries.length), u16(entries.length),
    u32(cdBytes.length), u32(localBytes.length), u16(0),
  ]);
  return concatBytes([localBytes, cdBytes, eocd]);
}

// ------------------------------------------------------------------ 1. numeric character references

test('numeric character references outside Unicode become U+FFFD instead of throwing', () => {
  assert.equal(HtmlText.stripTags('<p>&#x110000;</p>'), '\uFFFD');
  assert.equal(HtmlText.stripTags('<p>&#xD800;</p>'), '\uFFFD');
  assert.equal(HtmlText.stripTags('<p>&#xDFFF;</p>'), '\uFFFD');
  assert.equal(HtmlText.stripTags('<p>&#x0;</p>'), '\uFFFD');
  assert.equal(HtmlText.stripTags('<p>&#x4E2D;</p>'), '中');
  assert.equal(HtmlText.stripTags('<p>&#20013;</p>'), '中');

  assert.equal(XmlLite.decode('&#x110000;'), '\uFFFD');
  assert.equal(XmlLite.decode('&#xD800;'), '\uFFFD');
  assert.equal(XmlLite.decode('&#0;'), '\uFFFD');
  assert.equal(XmlLite.decode('&#x4E2D;'), '中');
  // Absurdly long references must not overflow into a RangeError either.
  assert.equal(XmlLite.decode('&#xFFFFFFFFFFFFFFFFFF;'), '\uFFFD');
  assert.equal(XmlLite.decode('&#999999999999;'), '\uFFFD');

  // The sanitizer shares the same rule.
  assert.equal(HtmlSanitizer.sanitizeBody('<p>&#x110000;</p>'), '<p>&#x110000;</p>');
});

test('an EPUB with an out-of-range character reference still opens', () => {
  const opf = '<?xml version="1.0" encoding="utf-8"?>' +
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">' +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>坏码点</dc:title><dc:creator>作者</dc:creator>' +
    '</metadata><manifest><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest>' +
    '<spine><itemref idref="ch1"/></spine></package>';
  const container = '<?xml version="1.0"?><container version="1.0" ' +
    'xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>' +
    '<rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>' +
    '</rootfiles></container>';
  const chapter = '<html><body><h1>标题</h1><p>&#x110000;正文</p></body></html>';

  const bytes = buildZipBytes([
    { name: 'mimetype', data: textBytes('application/epub+zip') },
    { name: 'META-INF/container.xml', data: textBytes(container) },
    { name: 'OEBPS/package.opf', data: textBytes(opf) },
    { name: 'OEBPS/ch1.xhtml', data: textBytes(chapter) },
  ]);
  const book = renderEPUB(ZipArchive.open(bytes), false);
  assert.equal(book.error, '');
  // The sanitizer keeps text nodes raw, so the browser decodes the reference
  // itself; the extracted text model resolves it to U+FFFD without throwing.
  assert.ok(book.html.includes('&#x110000;'), 'raw reference missing from html:\n' + book.html);
  assert.equal(book.textModel.chapters.length, 1);
  assert.ok(book.textModel.chapters[0].text.includes('\uFFFD'));
  assert.ok(book.textModel.chapters[0].text.includes('正文'));
});

// ------------------------------------------------------------------ 2. single-pass entity decoding

test('entity decoding is single pass and matches the DOM text', () => {
  // `&amp;lt;` is the literal text `&lt;` in a browser, not `<`.
  assert.equal(HtmlText.stripTags('<p>&amp;lt;script&amp;gt;</p>'), '&lt;script&gt;');
  // `&lt;script&gt;` is the text `<script>`, never a tag.
  assert.equal(HtmlText.stripTags('<p>&lt;script&gt;</p>'), '<script>');
  // `&amp;amp;` is the literal text `&amp;`.
  assert.equal(HtmlText.stripTags('<p>&amp;amp;</p>'), '&amp;');
  // Numeric and named references mixed in one run.
  assert.equal(HtmlText.stripTags('<p>&#x4E2D;&amp;&#38;</p>'), '中&&');
  assert.equal(HtmlText.stripTags('<p>&hellip;&mdash;</p>'), '…—');

  // The sanitizer keeps text nodes raw, so the DOM and the extracted text agree.
  const sanitized = HtmlSanitizer.sanitizeBody('<p>&amp;lt;script&amp;gt;</p>');
  assert.equal(sanitized, '<p>&amp;lt;script&amp;gt;</p>');
  assert.equal(HtmlText.stripTags(sanitized), '&lt;script&gt;');
});

test('entity decoding no longer resolves a decoded reference twice', () => {
  // Before the fix this produced `<script>` because `&amp;` was replaced first.
  assert.ok(!HtmlText.stripTags('<p>&amp;lt;script&amp;gt;</p>').includes('<script>'));
  assert.ok(!HtmlText.stripTags('<p>&amp;#60;script&amp;#62;</p>').includes('<script>'));
});

// ------------------------------------------------------------------ 3. UTF-8 encoding of lone surrogates

test('lone surrogates are encoded as U+FFFD so hashes match across platforms', () => {
  const node = JsonCodec.parse('{"v":"\\ud800"}');
  const bytes = JsonCodec.utf8(node.get('v').asString());
  assert.deepEqual(Array.from(bytes), [0xEF, 0xBF, 0xBD]);
  // The bytes must be valid UTF-8 (the old encoder produced the illegal ED A0 80).
  assert.doesNotThrow(() => new TextDecoder('utf-8', { fatal: true }).decode(bytes));

  const lowSurrogate = JsonCodec.utf8(JsonCodec.parse('{"v":"\\udfff"}').get('v').asString());
  assert.deepEqual(Array.from(lowSurrogate), [0xEF, 0xBF, 0xBD]);
});

test('valid strings still encode to exactly the same bytes', () => {
  const samples = ['给岁月以文明', 'emoji 😀 ok', 'plain ascii', '混合 mixed 文本 123'];
  for (const sample of samples) {
    assert.deepEqual(Array.from(JsonCodec.utf8(sample)), Array.from(new TextEncoder().encode(sample)), sample);
  }
  // A well-formed surrogate pair stays one four-byte sequence.
  assert.deepEqual(Array.from(JsonCodec.utf8('😀')), [0xF0, 0x9F, 0x98, 0x80]);
  // Canonical payloads of legal documents are byte-identical to the old encoder.
  const canonical = JsonCodec.canonical(JsonCodec.parse('{"a":1,"b":"中文"}'));
  assert.equal(canonical, '{"a":1,"b":"中文"}');
});

// ------------------------------------------------------------------ 4. ZIP hardening

test('a compression bomb is rejected before it is inflated', () => {
  // 33 MB of zeros deflates to a few tens of kilobytes: ratio far above 200.
  const bomb = new Uint8Array(33 * 1024 * 1024);
  const bytes = buildZipBytes([{ name: 'bomb.bin', data: bomb }]);
  const archive = ZipArchive.open(bytes);
  const entry = archive.find('bomb.bin');
  assert.ok(entry !== null);
  assert.throws(() => archive.readEntry(entry), /压缩比/);
});

test('a small high-compression entry is still accepted', () => {
  const payload = new Uint8Array(2 * 1024 * 1024); // 2 MB of zeros, ratio >> 200
  const bytes = buildZipBytes([{ name: 'text.txt', data: payload }]);
  const archive = ZipArchive.open(bytes);
  const entry = archive.find('text.txt');
  assert.ok(entry !== null);
  assert.equal(archive.readEntry(entry).length, payload.length);
});

test('a throwing platform decoder cannot make the archive unopenable', () => {
  // A GBK file name: the bytes are not valid UTF-8.
  const gbkName = Uint8Array.of(0xB5, 0xDA, 0xD2, 0xBB, 0x2E, 0x78, 0x68, 0x74, 0x6D, 0x6C);
  const bytes = buildZipBytes([{ name: gbkName, data: textBytes('hello') }]);
  const original = TextCodec.externalDecoder;
  try {
    TextCodec.externalDecoder = () => { throw new Error('platform decoder missing'); };
    let archive = null;
    assert.doesNotThrow(() => { archive = ZipArchive.open(bytes); });
    assert.ok(archive !== null);
    assert.equal(archive.entries.length, 1);
    assert.ok(archive.encodingWarning.length > 0, 'GBK file name fallback must warn');
    // The raw bytes survive as Latin-1 instead of the whole book failing.
    assert.equal(archive.entries[0].name, '\u00B5\u00DA\u00D2\u00BB.xhtml');

    // A missing platform decoder behaves the same way.
    TextCodec.externalDecoder = null;
    archive = ZipArchive.open(bytes);
    assert.equal(archive.entries.length, 1);
    assert.ok(archive.encodingWarning.length > 0);

    // A working decoder decodes the name and reports no warning.
    TextCodec.externalDecoder = (data, encoding) => {
      assert.equal(encoding, 'gbk');
      return '你好.xhtml';
    };
    archive = ZipArchive.open(bytes);
    assert.equal(archive.entries[0].name, '你好.xhtml');
    assert.equal(archive.encodingWarning, '');
  } finally {
    TextCodec.externalDecoder = original;
  }
});

test('the UTF-8 name flag is honoured even when the bytes look like GBK', () => {
  const bytes = buildZipBytes([
    { name: 'plain.txt', data: textBytes('hello'), flags: 0x0800 },
  ]);
  const archive = ZipArchive.open(bytes);
  assert.equal(archive.entries[0].name, 'plain.txt');
  assert.equal(archive.encodingWarning, '');
});

test('repeated reads keep consuming the cumulative decompression budget', () => {
  const payload = new Uint8Array(1024 * 1024);
  const bytes = buildZipBytes([{ name: 'a.bin', data: payload }]);
  const archive = ZipArchive.open(bytes, 256 * 1024 * 1024, 1024 * 1024);
  const entry = archive.find('a.bin');
  assert.ok(entry !== null);
  assert.equal(archive.readEntry(entry).length, payload.length);
  assert.throws(() => archive.readEntry(entry), /预算/);
});

// ------------------------------------------------------------------ 5. encoding degradation warnings

test('TextCodec.decodeDocument reports the same downgrade warning as the TXT renderer', () => {
  const gbkBytes = Uint8Array.of(0xB5, 0xDA, 0xD2, 0xBB, 0xD5, 0xC2, 0x0A, 0xD5, 0xFD, 0xCE, 0xC4);
  const original = TextCodec.externalDecoder;
  try {
    TextCodec.externalDecoder = null;
    const degraded = TextCodec.decodeDocument(gbkBytes);
    assert.equal(degraded.usedFallback, true);
    assert.ok(degraded.warning.length > 0, 'a downgrade must produce a warning');
    assert.ok(degraded.warning.includes('GBK'));

    const txt = renderTXT(gbkBytes, '');
    assert.equal(txt.encodingWarning, degraded.warning);

    TextCodec.externalDecoder = () => '第一章\n正文内容';
    const ok = TextCodec.decodeDocument(gbkBytes);
    assert.equal(ok.usedFallback, false);
    assert.equal(ok.warning, '');
    assert.ok(ok.text.includes('正文内容'));
  } finally {
    TextCodec.externalDecoder = original;
  }
});

// ------------------------------------------------------------------ 6. text model / chapter alignment

test('the TXT text model stays aligned with the chapter list and the rendered anchors', () => {
  const text = '第一章 开始\n\n开头的正文段落。\n\n第二章 继续\n\n后面的正文段落。\n';
  const book = renderTXT(new TextEncoder().encode(text), 'utf-8');
  assert.equal(book.error, '');
  assert.equal(book.chapters.length, 2);
  assert.equal(book.textModel.chapters.length, book.chapters.length);
  for (let i = 0; i < book.chapters.length; i++) {
    const anchor = book.chapters[i].anchorId;
    assert.ok(anchor.length > 0);
    assert.ok(book.html.includes('id="' + anchor + '"'), 'anchor ' + anchor + ' missing from html');
    const title = book.textModel.chapters[i].text.trim().split('\n')[0];
    assert.ok(book.chapters[i].title.length > 0);
    assert.ok(title.length > 0);
  }
  // The model keeps the chapter order and the anchors of the rendered HTML.
  assert.ok(book.textModel.chapters[0].text.includes('开头的正文段落'));
  assert.ok(book.textModel.chapters[1].text.includes('后面的正文段落'));
  assert.ok(book.textModel.chapters[0].start < book.textModel.chapters[1].start);
});

test('the FB2 text model chapters stay one-to-one with the chapter list', () => {
  const xml = '<?xml version="1.0" encoding="utf-8"?>' +
    '<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0"><body>' +
    '<section><title><p>第一章</p></title><p>正文一</p></section>' +
    '<section></section>' +
    '<section><title><p>第二章</p></title><p>正文二</p></section>' +
    '</body></FictionBook>';
  const book = renderFB2(xml);
  assert.equal(book.error, '');
  // An empty section is either kept by both lists or dropped by both, so the
  // chapter sequence of the text model matches the table of contents.
  assert.equal(book.textModel.chapters.length, book.chapters.length);
  for (let i = 0; i < book.chapters.length; i++) {
    const anchor = book.chapters[i].anchorId;
    assert.ok(anchor.length > 0);
    assert.ok(book.html.includes('id="' + anchor + '"'), 'anchor ' + anchor + ' missing from html');
  }
});

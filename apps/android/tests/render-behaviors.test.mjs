import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';

import { RenderDispatchOptions, renderBookBytes } from 'easyread_core';
import { ReaderDocument } from '../web/src/services/ReaderDocument.ts';
import { LibraryBook, ReaderSettings } from '../web/src/model/LibraryModels.ts';

function concatBytes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const p of parts) {
    out.set(p, cursor);
    cursor += p.length;
  }
  return out;
}

function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let b = 0; b < 8; b++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xEDB88320 : 0);
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function makeZipBytes(entries) {
  const encoder = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const raw = typeof e.data === 'string' ? encoder.encode(e.data) : e.data;
    const compressed = deflateRawSync(raw);
    const name = encoder.encode(e.name);
    const crc = crc32(raw);
    const local = new Uint8Array(30);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034B50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(8, 8, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, compressed.length, true);
    dv.setUint32(22, raw.length, true);
    dv.setUint16(26, name.length, true);
    locals.push(local, name, compressed);

    const cd = new Uint8Array(46);
    const cdv = new DataView(cd.buffer);
    cdv.setUint32(0, 0x02014B50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(10, 8, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, compressed.length, true);
    cdv.setUint32(24, raw.length, true);
    cdv.setUint16(28, name.length, true);
    cdv.setUint32(42, offset, true);
    centrals.push(cd, name);
    offset += 30 + name.length + compressed.length;
  }
  const cdBytes = concatBytes(centrals);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054B50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdBytes.length, true);
  ev.setUint32(16, offset, true);
  return concatBytes([...locals, cdBytes, eocd]);
}

function countOccurrences(text, needle) {
  let count = 0;
  let pos = 0;
  while (true) {
    const at = text.indexOf(needle, pos);
    if (at < 0) return count;
    count += 1;
    pos = at + needle.length;
  }
}

function buildReaderDoc(title, rendered) {
  const book = new LibraryBook();
  book.title = title;
  return ReaderDocument.build(book, rendered.html, rendered.css, new ReaderSettings());
}

test('Android TXT render has standalone h2.ch-heading inside txt-chapter sections and wraps into reader document', () => {
  const text = '第一章 开始\n正文第一行。\n\n第二段。\n\n第二章 继续\n更多正文。';
  const rendered = renderBookBytes('TXT', new TextEncoder().encode(text), new RenderDispatchOptions());
  assert.equal(rendered.error, '');
  assert.ok(rendered.html.includes(
    '<section class="txt-chapter" id="txt-h-0"><h2 class="ch-heading">第一章 开始</h2>\n<p>正文第一行。</p>'
  ), rendered.html);
  assert.ok(rendered.html.includes('<section class="txt-chapter" id="txt-h-1"><h2 class="ch-heading">第二章 继续</h2>'));
  assert.ok(!/<p>[^<]*第一章 开始/.test(rendered.html), 'chapter heading is not merged into a <p>');
  assert.equal(rendered.chapters[0].anchorId, 'txt-h-0');
  assert.equal(rendered.chapters[1].anchorId, 'txt-h-1');

  const doc = buildReaderDoc('TXT 书', rendered);
  assert.ok(doc.includes('<h2 class="ch-heading">第一章 开始</h2>'));
  assert.ok(doc.includes("img-src 'self' data: blob: https:"));
  assert.ok(doc.includes("connect-src 'none'"));
});

test('Android MD render keeps https images/task spans/inline tags and strips scripts, http images and javascript URLs', () => {
  const md = [
    '# 标题',
    '',
    '- [ ] 待办事项',
    '- [x] 已完成事项',
    '',
    '![远程](https://cdn.example.com/pic.png) ![外部http](http://evil.example.com/pic.png)',
    '',
    '[危险链接](javascript:alert(9)) <a href="javascript:alert(8)">实体链接文字</a>',
    '',
    '第一行<u>下划线文字</u><br>第二行',
    '',
    '<script>window.pwned=1</script>',
    '',
    '<img src="https://cdn.example.com/pic2.png" onerror="alert(3)">',
    '',
    '```html',
    '<script>alert(2)</script>',
    '```',
    '',
    '![本地图](images/local.png)',
  ].join('\n');

  const loadedPaths = [];
  const pngBytes = Uint8Array.of(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A);
  const options = new RenderDispatchOptions();
  options.imageLoader = (relativePath) => {
    loadedPaths.push(relativePath);
    return pngBytes;
  };

  const rendered = renderBookBytes('MD', new TextEncoder().encode(md), options);
  assert.equal(rendered.error, '');
  const html = rendered.html;

  assert.ok(html.includes('src="https://cdn.example.com/pic.png"'), html);
  assert.ok(html.includes('src="https://cdn.example.com/pic2.png"'), html);
  assert.ok(html.includes('<span class="task-checkbox" aria-hidden="true">☐</span>'), html);
  assert.ok(html.includes('<span class="task-checkbox" aria-hidden="true">☑</span>'), html);
  assert.ok(html.includes('<u>下划线文字</u><br>'), html);
  assert.ok(html.includes('&lt;script&gt;alert(2)&lt;/script&gt;'), 'script inside code block is escaped');

  assert.deepEqual(loadedPaths, ['images/local.png'], 'imageLoader only called for local relative images');
  assert.ok(html.includes('src="assets/md-0.png"'), html);
  assert.equal(rendered.assets.length, 1);

  for (const bad of [
    'http://evil.example.com', 'javascript:', 'window.pwned', 'onerror=', 'onclick=', '<script', '<iframe'
  ]) {
    assert.ok(!html.toLowerCase().includes(bad.toLowerCase()), `unsafe fragment ${bad} survived in:\n${html}`);
  }
  const badImgTag = (html.match(/<img[^>]*alt="外部http"[^>]*>/) || [''])[0];
  assert.ok(badImgTag.length > 0 && !badImgTag.includes('src='), 'external http image keeps alt without src');

  const doc = buildReaderDoc('MD 书', rendered);
  assert.ok(doc.includes('src="https://cdn.example.com/pic.png"'));
  assert.ok(doc.includes("img-src 'self' data: blob: https:"));
  const bodyMarkup = doc.slice(doc.indexOf('</head>'));
  const scripts = bodyMarkup.match(/<script\b[^>]*>/g) || [];
  assert.equal(scripts.length, 3, 'only the 3 nonce reader scripts exist in final document');
  assert.ok(scripts.every((tag) => /nonce="[0-9a-zA-Z]+"/.test(tag)));
});

function wP(text) {
  return '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p>';
}

test('Android DOCX render outputs real table/td with colspan/rowspan/borders into reader document', () => {
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    wP('表前段落') +
    '<w:tbl>' +
    '<w:tr>' +
    '<w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr>' + wP('合并表头') + '</w:tc>' +
    '<w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr>' + wP('纵向表头') + '</w:tc>' +
    '</w:tr>' +
    '<w:tr>' +
    '<w:tc>' + wP('左下格A') + '</w:tc>' +
    '<w:tc>' + wP('左下格B') + '</w:tc>' +
    '<w:tc><w:tcPr><w:vMerge/></w:tcPr>' + wP('续行文字') + '</w:tc>' +
    '</w:tr>' +
    '</w:tbl>' +
    wP('表后段落') +
    '</w:body></w:document>';
  const zipBytes = makeZipBytes([
    { name: 'word/document.xml', data: documentXml },
    { name: '[Content_Types].xml', data: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' }
  ]);

  const rendered = renderBookBytes('DOCX', zipBytes, new RenderDispatchOptions());
  assert.equal(rendered.error, '');
  assert.ok(rendered.html.includes('<table'), rendered.html);
  assert.ok(rendered.html.includes('<td'), rendered.html);
  assert.ok(rendered.html.includes('colspan="2"'), rendered.html);
  assert.ok(rendered.html.includes('rowspan="2"'), rendered.html);
  assert.ok(rendered.html.includes('border'), rendered.html);
  assert.ok(rendered.html.includes('合并表头') && rendered.html.includes('表后段落'));
  assert.ok(!/<script\b/i.test(rendered.html));

  const doc = buildReaderDoc('DOCX 书', rendered);
  assert.ok(doc.includes('<table') && doc.includes('colspan="2"') && doc.includes('rowspan="2"'));
});

test('Android EPUB render exposes nested levels, chapter-scoped anchorIds and rewritten internal links', () => {
  const opf = '<?xml version="1.0" encoding="utf-8"?>' +
    '<package xmlns="http://www.idpf.org/2007/opf" version="2.0">' +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>EPUB 目录书</dc:title></metadata>' +
    '<manifest>' +
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>' +
    '<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>' +
    '<item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>' +
    '</manifest><spine toc="ncx"><itemref idref="ch1"/><itemref idref="ch2"/></spine></package>';
  const ncx = '<?xml version="1.0" encoding="utf-8"?>' +
    '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>' +
    '<navPoint id="np1"><navLabel><text>第一章</text></navLabel><content src="ch1.xhtml#sec1"/>' +
    '<navPoint id="np11"><navLabel><text>第一节</text></navLabel><content src="ch1.xhtml#sub"/>' +
    '</navPoint></navPoint>' +
    '<navPoint id="np2"><navLabel><text>第二章</text></navLabel><content src="ch2.xhtml#missing"/></navPoint>' +
    '</navMap></ncx>';
  const ch1 = '<html><head><title>c1</title></head><body>' +
    '<h1 id="sec1">第一章标题</h1><p><a href="#sub">跳到本章小节</a> <a href="ch2.xhtml#sec1">跨文件到第二章</a></p>' +
    '<h2 id="sub">小节标题</h2><p>小节正文</p><script>alert(1)</script>' +
    '</body></html>';
  const ch2 = '<html><head><title>c2</title></head><body>' +
    '<h2 id="sec1">第二章标题</h2><p><a href="ch1.xhtml#sub">回第一章小节</a></p>' +
    '</body></html>';

  const zipBytes = makeZipBytes([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'OEBPS/package.opf', data: opf },
    { name: 'OEBPS/toc.ncx', data: ncx },
    { name: 'OEBPS/ch1.xhtml', data: ch1 },
    { name: 'OEBPS/ch2.xhtml', data: ch2 }
  ]);

  const rendered = renderBookBytes('EPUB', zipBytes, new RenderDispatchOptions());
  assert.equal(rendered.error, '');
  assert.deepEqual(rendered.chapters.map((c) => c.title), ['第一章', '第一节', '第二章']);
  assert.deepEqual(rendered.chapters.map((c) => c.level), [0, 1, 0]);
  for (const link of rendered.chapters) {
    assert.ok(link.anchorId.length > 0);
    assert.equal(countOccurrences(rendered.html, 'id="' + link.anchorId + '"'), 1,
      'anchorId ' + link.anchorId + ' must exist exactly once');
  }
  assert.ok(rendered.chapters.some((c) => /^c\d+-/.test(c.anchorId)), 'element ids namespaced by chapter');
  assert.equal(rendered.chapters[2].anchorId.startsWith('epub-h-'), true, 'missing fragment falls back to epub-h-N');

  const hrefPattern = /href="#([^"]+)"/g;
  let m = hrefPattern.exec(rendered.html);
  let internalLinks = 0;
  while (m !== null) {
    internalLinks++;
    assert.ok(rendered.html.includes('id="' + m[1] + '"'), 'rewritten href #' + m[1] + ' resolves to a merged id');
    m = hrefPattern.exec(rendered.html);
  }
  assert.ok(internalLinks >= 3, 'internal links were rewritten and present');
  assert.ok(!/<script\b/i.test(rendered.html));

  const doc = buildReaderDoc('EPUB 书', rendered);
  for (const link of rendered.chapters) {
    assert.ok(doc.includes('id="' + link.anchorId + '"'));
  }
});

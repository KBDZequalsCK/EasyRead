/**
 * Tests for unified format/rendering behaviors across all four clients:
 * DOCX real tables, Markdown task markers / https images / raw inline HTML +
 * reader CSP img-src, EPUB multi-level TOC + chapter-scoped id isolation +
 * cross-file link rewriting, TXT standalone chapter headings, RTF bold
 * boundaries and codepage decoding, and CORE_PARSER_VERSION bump.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';

import {
  CORE_PARSER_VERSION, HtmlText, TextCodec, ZenTextLocator, ZipArchive,
  androidReaderCsp, buildReaderCsp, harmonyReaderCsp,
  renderDOCX, renderEPUB, renderMarkdown, renderRTF, renderTXT,
} from 'easyread_core';
import { HtmlSanitizer } from '../src/main/ets/parser/HtmlSanitizer';
import { docxFragments } from '../src/main/ets/parser/DOCXRenderer.ts';

// ------------------------------------------------------------------ helpers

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

function makeZipArchive(entries) {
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
  return ZipArchive.open(concatBytes([...locals, cdBytes, eocd]));
}

function docxArchive(documentBodyXml) {
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' + documentBodyXml + '</w:body></w:document>';
  const stylesXml = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/>' +
    '<w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style></w:styles>';
  return makeZipArchive([
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml },
  ]);
}

function wP(text) {
  return '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p>';
}

function epubArchive(entries) {
  const container = '<?xml version="1.0"?>' +
    '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">' +
    '<rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>' +
    '</rootfiles></container>';
  return makeZipArchive([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: container },
    ...entries,
  ]);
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

// ------------------------------------------------------------------ 1. DOCX tables

test('DOCX renders w:tbl as real sanitized table with gridSpan, vMerge and intact textModel order', () => {
  const row0 = '<w:tr>' +
    '<w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr>' + wP('合并表头A') + '</w:tc>' +
    '<w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr>' + wP('纵向表头B') + '</w:tc>' +
    '</w:tr>';
  const row1 = '<w:tr>' +
    '<w:tc>' + wP('格R1C0') + '</w:tc>' +
    '<w:tc>' + wP('A &amp; B &lt;C&gt;') + '</w:tc>' +
    '<w:tc><w:tcPr><w:vMerge/></w:tcPr>' + wP('续行补充文字') + '</w:tc>' +
    '</w:tr>';
  const row2 = '<w:tr>' +
    '<w:tc><w:tcPr><w:gridSpan w:val="0"/></w:tcPr>' + wP('gridSpan0按1列') + '</w:tc>' +
    '<w:tc>' + wP('格R2C1') + '</w:tc>' +
    '<w:tc><w:tcPr><w:gridSpan w:val="-2"/></w:tcPr>' + wP('负数span按1列') + '</w:tc>' +
    '</w:tr>';
  const table = '<w:tbl>' + row0 + row1 + row2 + '</w:tbl>';
  const bodyXml = wP('表前正文') + table + wP('表后正文') +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>第二章 后续</w:t></w:r></w:p>' +
    wP('后续段落');

  const zip = docxArchive(bodyXml);
  const book = renderDOCX(zip);
  assert.equal(book.error, '');

  assert.ok(book.html.includes('<table style="border-collapse:collapse">'), book.html);
  assert.ok(book.html.includes('<tr>'), book.html);
  assert.ok(book.html.includes(
    '<td style="border:1px solid currentColor;padding:4px" colspan="2"><p>合并表头A</p></td>'), book.html);
  assert.ok(book.html.includes('rowspan="2"'), book.html);
  assert.ok(book.html.includes('纵向表头B'), book.html);
  assert.ok(book.html.includes('续行补充文字'), 'continuation cell text is not dropped');
  assert.ok(book.html.includes('A &amp; B &lt;C&gt;'));
  assert.ok(!book.html.includes('colspan="0"') && !book.html.includes('colspan="-2"'));

  // row0: 2 td (colspan2 + rowspan2), row1: 2 td (vMerge cell omitted), row2: 3 td -> 7 td.
  assert.equal(countOccurrences(book.html, '<td'), 7, book.html);
  assert.equal(countOccurrences(book.html, '<td style="border:1px solid currentColor;padding:4px"'), 7);
  assert.equal(countOccurrences(book.html, '<tr>'), 3);

  // Re-sanitizing final HTML must keep table structure, colspan/rowspan and styles.
  const reSanitized = HtmlSanitizer.sanitizeBody(book.html);
  assert.equal(reSanitized, book.html, 'DOCX output is idempotent under HtmlSanitizer');
  for (const needle of ['<table', '<tr>', 'colspan="2"', 'rowspan="2"', 'border-collapse:collapse']) {
    assert.ok(reSanitized.includes(needle), needle);
  }

  // Chunked sanitize (fragments never split a table) matches whole-book sanitize.
  const fragments = docxFragments(docxArchive(bodyXml));
  assert.ok(fragments.length > 1, 'heading splits fragments into multiple pieces');
  assert.ok(fragments.some((f) => f.includes('<table')), 'table fragment retained');
  assert.equal(HtmlSanitizer.sanitizeBody(fragments.join('')), book.html);

  assert.ok(!book.html.includes('<script') && !book.html.includes('onerror='));

  assert.ok(book.textModel !== null);
  const modelAll = book.textModel.chapters.map((c) => c.text).join('\n');
  for (const word of [
    '表前正文', '合并表头A', '纵向表头B', '续行补充文字', '格R1C0', 'A & B <C>',
    'gridSpan0按1列', '格R2C1', '负数span按1列', '表后正文', '第二章 后续', '后续段落',
  ]) {
    assert.ok(modelAll.includes(word), 'textModel missing ' + word + ' in:\n' + modelAll);
  }
  const firstChapterText = book.textModel.chapters[0].text;
  const orderWords = ['表前正文', '合并表头A', '纵向表头B', '格R1C0', '格R2C1', '表后正文'];
  let lastPos = -1;
  for (const word of orderWords) {
    const at = firstChapterText.indexOf(word);
    assert.ok(at > lastPos, word + ' should appear in HTML order inside chapter textModel: ' + firstChapterText);
    lastPos = at;
  }

  const chaptersByTitle = book.chapters.map((c) => c.title);
  assert.ok(chaptersByTitle.some((t) => t.includes('第二章 后续')));
});

test('DOCX fragment sanitizer equivalence holds with tables inside fragments', () => {
  const bodyXml = wP('开头段') + '<w:tbl><w:tr>' +
    '<w:tc>' + wP('甲格') + '</w:tc><w:tc>' + wP('乙格') + '</w:tc>' +
    '</w:tr></w:tbl>' + wP('结尾段') +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>标题切分</w:t></w:r></w:p>' + wP('末段');
  const zip = docxArchive(bodyXml);
  const book = renderDOCX(zip);
  const fragments = docxFragments(docxArchive(bodyXml));
  assert.equal(fragments.length, 2);
  assert.equal(book.html, HtmlSanitizer.sanitizeBody(fragments.join('')));
  assert.equal(book.html, HtmlSanitizer.sanitizeBody(book.html));
  assert.ok(book.html.includes('<table style="border-collapse:collapse"><tr><td'));
  assert.ok(book.html.includes('<p>甲格</p>') && book.html.includes('<p>乙格</p>'));
});

// ------------------------------------------------------------------ 2. Markdown

test('Markdown task lists emit sanitized span markers with task-list-item class', () => {
  const md = ['# 清单', '', '- [ ] 未完成项', '- [x] 已完成项', '- [X] 大写完成项', '- 普通项'].join('\n');
  const book = renderMarkdown(md, null);
  assert.equal(book.error, '');
  assert.ok(book.html.includes('<ul class="task-list">'), book.html);
  assert.ok(book.html.includes(
    '<li class="task-list-item"><span class="task-checkbox" aria-hidden="true">☐</span> 未完成项</li>'), book.html);
  assert.ok(book.html.includes(
    '<li class="task-list-item"><span class="task-checkbox" aria-hidden="true">☑</span> 已完成项</li>'), book.html);
  assert.ok(book.html.includes(
    '<li class="task-list-item"><span class="task-checkbox" aria-hidden="true">☑</span> 大写完成项</li>'), book.html);
  assert.ok(!/<input\b/i.test(book.html), 'no <input> tags survive');
  assert.ok(!book.html.includes('type="checkbox"'));
});

test('Markdown remote https images bypass imageLoader and survive sanitizer while unsafe src rejected', () => {
  const loaded = [];
  const loader = (relPath) => {
    loaded.push(relPath);
    return relPath === 'images/local.png' ? new Uint8Array([1, 2, 3, 4]) : null;
  };
  const md = [
    '![远程](https://cdn.example.com/pic.png?a=1&b=2)',
    '![本机](http://127.0.0.1:8080/local.png)',
    '![本机名](http://localhost/local2.png)',
    '![IPv6](http://[::1]/v6.png)',
    '![外网http](http://evil.example.com/x.png)',
    '![伪装本机](http://127.0.0.1.evil.com/x.png)',
    '![本地文件](file:///etc/passwd)',
    '![SVG](data:image/svg+xml;base64,PHN2Zz4=)',
    '![协议相对](//cdn.example.com/proto.png)',
    '![本地图](images/local.png)',
  ].join('\n\n');
  const book = renderMarkdown(md, loader);

  assert.deepEqual(loaded, ['images/local.png'], 'imageLoader only called for local relative paths');
  for (const needle of [
    'src="https://cdn.example.com/pic.png?a=1&amp;b=2"',
    'src="http://127.0.0.1:8080/local.png"',
    'src="http://localhost/local2.png"',
    'src="http://[::1]/v6.png"',
    'src="assets/md-0.png"',
  ]) {
    assert.ok(book.html.includes(needle), 'missing ' + needle + ' in ' + book.html);
  }
  for (const bad of [
    'http://evil.example.com', '127.0.0.1.evil.com', 'file://', 'data:image/svg', 'src="//',
  ]) {
    assert.ok(!book.html.includes(bad), 'must not contain ' + bad + ': ' + book.html);
  }
  assert.equal(book.assets.length, 1);
  assert.equal(book.assets[0].path, 'assets/md-0.png');
});

test('Markdown keeps harmless raw HTML via final sanitizer and escapes isolated < safely', () => {
  const md = [
    '# 标题 <u>下划线</u>',
    '',
    '第一行<br>第二行<br/>第三行 <sub>下标</sub> <u>字</u> <kbd>Ctrl</kbd> <mark>标记</mark>。',
    '',
    '算式 1 < 2 与 3<4 仍显示为文本，` <u>码内</u> ` 不被当 HTML，\\<u\\> 显示字面标签。',
    '',
    '<u onclick="alert(1)" style="background:url(javascript:alert(1))">安全下划线</u>',
    '<img src="https://cdn.example.com/a.png" onerror="alert(2)">',
    '<a href="&#x6a;avascript:alert(4)">实体链接</a>',
    '<a href="jav&#x09;ascript:alert(5)">控制符链接</a>',
    '<a href="javascript%3Aalert(6)">编码链接</a>',
    '<a href="https://example.com/ok">正常外链</a>',
    '<script>window.pwned=1</script>',
    '<iframe srcdoc="<script>alert(7)</script>"></iframe>',
    '<svg onload="alert(8)"><circle></circle></svg>',
  ].join('\n');

  const book = renderMarkdown(md, null);
  assert.equal(book.error, '');

  for (const needle of [
    '<h1 id="md-h-0">标题 <u>下划线</u></h1>',
    '<br>', '<sub>下标</sub>', '<u>字</u>', '<kbd>Ctrl</kbd>', '<mark>标记</mark>',
    '<u>安全下划线</u>', 'src="https://cdn.example.com/a.png"', 'href="https://example.com/ok"',
    '<code>&lt;u&gt;码内&lt;/u&gt;</code>',
  ]) {
    assert.ok(book.html.includes(needle), 'missing ' + needle + ' in:\n' + book.html);
  }

  const plainText = HtmlText.stripTags(book.html);
  assert.ok(plainText.includes('1 < 2'), 'isolated < renders as literal <: ' + plainText);
  assert.ok(plainText.includes('3<4'), 'digit after < renders literally: ' + plainText);
  assert.ok(plainText.includes('，<u> 显示字面标签'), 'escaped tag renders as literal text: ' + plainText);

  for (const bad of [
    '<script', 'window.pwned', 'onclick', 'onerror', 'onload', 'onmouseover', 'srcdoc',
    '<iframe', '<svg', 'javascript:', '<u onclick',
  ]) {
    assert.ok(!book.html.includes(bad), 'unsafe fragment ' + bad + ' survived in:\n' + book.html);
  }
  // Entity-obfuscated anchors must not keep an href at all.
  assert.ok(!/<a[^>]*href="[^"]*alert\(4\)/.test(book.html), book.html);
  assert.ok(!/<a[^>]*href="[^"]*alert\(5\)/.test(book.html), book.html);
  assert.ok(!/<a[^>]*href="[^"]*alert\(6\)/.test(book.html), book.html);
});

test('Reader CSP img-src allows https: while script/connect/frame directives stay strict', () => {
  const h = harmonyReaderCsp('NonceA1234567890');
  const a = androidReaderCsp('NonceB1234567890');
  const d = buildReaderCsp('NonceA1234567890');
  const dExplicit = buildReaderCsp('NonceA1234567890', null);

  assert.ok(h.includes('img-src file: data: blob: https:;'), h);
  assert.equal(d, h);
  assert.equal(dExplicit, h);
  assert.ok(a.includes("img-src 'self' data: blob: https:;"), a);

  for (const policy of [h, a]) {
    assert.ok(policy.includes("connect-src 'none';"), policy);
    assert.ok(policy.includes("frame-src 'none';"), policy);
    assert.ok(policy.includes("default-src 'none';"), policy);
    assert.ok(/script-src 'nonce-[A-Za-z0-9]+';/.test(policy), policy);
    assert.ok(!policy.includes('script-src https:') && !policy.includes("'unsafe-inline'; img-src https:"));
  }
  const custom = buildReaderCsp('N1234567890123456', { imgSrc: "'self'" });
  assert.ok(custom.includes("img-src 'self';"), custom);
});

// ------------------------------------------------------------------ 3. EPUB TOC + cross-file links

test('EPUB nested NCX TOC, chapter id namespace isolation and cross-file/footnote href rewriting', () => {
  const opf = '<?xml version="1.0" encoding="utf-8"?>' +
    '<package xmlns="http://www.idpf.org/2007/opf" version="2.0">' +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>链接测试书</dc:title></metadata>' +
    '<manifest>' +
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>' +
    '<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>' +
    '<item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>' +
    '</manifest><spine toc="ncx"><itemref idref="ch1"/><itemref idref="ch2"/></spine></package>';

  const ncx = '<?xml version="1.0" encoding="utf-8"?>' +
    '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/">' +
    '<navMap>' +
    '<navPoint id="np1"><navLabel><text>第一章 总览</text></navLabel><content src="ch1.xhtml#sec1"/>' +
    '<navPoint id="np11"><navLabel><text>第一节 细节</text></navLabel><content src="ch1.xhtml#detail"/>' +
    '<navPoint id="np111"><navLabel><text>子目标回退</text></navLabel><content src="ch1.xhtml#missing-frag"/></navPoint>' +
    '</navPoint></navPoint>' +
    '<navPoint id="np2"><navLabel><text>第二章 深入</text></navLabel><content src="ch2.xhtml#sec1"/></navPoint>' +
    '</navMap></ncx>';

  const ch1 = '<html><head><title>c1</title></head><body>' +
    '<h1 id="sec1">第一章标题</h1>' +
    '<p id="dup">重复id一</p><p id="dup">重复id二</p>' +
    '<p id="note.1">特殊字符id段落</p>' +
    '<p>链接：<a href="ch2.xhtml#sec1">去第二章sec1</a> ' +
    '<a href="ch2.xhtml">去第二章无fragment</a> ' +
    '<a href="https://example.com/ext">外链https</a> ' +
    '<a href="http://example.com/e">外链http</a> ' +
    '<a href="mailto:a@b.com">邮件</a> ' +
    '<a href="#sec1">页内回顶</a></p>' +
    '<h3 id="detail">细节小节</h3><p>细节正文</p>' +
    '<p id="fn1">第一章脚注定义</p><a href="#fn1">第一章内跳脚注</a>' +
    '<script>window.bad=1</script><p onclick="evil()">安全文本</p>' +
    '</body></html>';

  const ch2 = '<html><head><title>c2</title></head><body>' +
    '<h2 id="sec1">第二章标题</h2>' +
    '<p id="fn1">第二章同id脚注</p>' +
    '<p><a href="ch1.xhtml#sec1">回第一章sec1</a> ' +
    '<a href="#fn1">第二章页内跳自己fn1</a> ' +
    '<a href="ch1.xhtml#notexist">跨文件不存在frag</a> ' +
    '<a href="not-in-spine.xhtml#part">指向未入spine文件</a></p>' +
    '</body></html>';

  const zip = epubArchive([
    { name: 'OEBPS/package.opf', data: opf },
    { name: 'OEBPS/toc.ncx', data: ncx },
    { name: 'OEBPS/ch1.xhtml', data: ch1 },
    { name: 'OEBPS/ch2.xhtml', data: ch2 },
  ]);
  const book = renderEPUB(zip, false);
  assert.equal(book.error, '');

  assert.deepEqual(book.chapters.map((c) => c.title), [
    '第一章 总览', '第一节 细节', '子目标回退', '第二章 深入',
  ]);
  assert.deepEqual(book.chapters.map((c) => c.level), [0, 1, 2, 0]);
  let lastProgress = -1;
  for (const link of book.chapters) {
    assert.ok(link.anchorId.length > 0, 'TOC entry has anchorId');
    assert.equal(countOccurrences(book.html, 'id="' + link.anchorId + '"'), 1,
      'anchorId ' + link.anchorId + ' occurs exactly once in book.html');
    assert.ok(link.progress >= 0 && link.progress <= 1 && link.progress >= lastProgress);
    lastProgress = link.progress;
  }
  assert.equal(book.chapters[0].anchorId, 'c0-sec1');
  assert.equal(book.chapters[1].anchorId, 'c0-detail');
  assert.equal(book.chapters[2].anchorId, 'epub-h-0', 'missing fragment falls back to section id');
  assert.equal(book.chapters[3].anchorId, 'c1-sec1', 'same raw id in ch2 maps to chapter 1 namespace');

  // Every id in merged HTML is globally unique, non-empty and safe charset.
  const ids = [];
  const idPattern = / id="([^"]*)"/g;
  let idMatch = idPattern.exec(book.html);
  while (idMatch !== null) {
    ids.push(idMatch[1]);
    idMatch = idPattern.exec(book.html);
  }
  assert.ok(ids.length >= 10, 'found many ids');
  for (const id of ids) {
    assert.ok(/^[A-Za-z0-9_-]+$/.test(id), 'safe id charset: ' + id);
  }
  assert.equal(new Set(ids).size, ids.length, 'all ids globally unique: ' + ids.join(','));

  // Cross-file and in-page hrefs rewritten to real, unique, prefixed targets.
  for (const needle of [
    'href="#c1-sec1"', // ch1 -> ch2.xhtml#sec1 AND ch2? (both cross-file)
    'href="#c0-sec1"', // ch2 -> ch1.xhtml#sec1 AND ch1 in-page #sec1
    'href="#epub-h-1"', // ch1 -> ch2.xhtml (no fragment)
    'href="#epub-h-0"', // ch2 -> ch1.xhtml#notexist fallback
    'href="#c0-fn1"', // ch1 in-page footnote
    'href="#c1-fn1"', // ch2 in-page footnote (distinct from ch1!)
    'href="https://example.com/ext"', 'href="http://example.com/e"', 'href="mailto:a@b.com"',
  ]) {
    assert.ok(book.html.includes(needle), 'missing ' + needle + ' in:\n' + book.html);
  }
  assert.ok(!book.html.includes('href="ch2.xhtml'), 'cross-file href rewritten: ' + book.html);
  assert.ok(!book.html.includes('href="ch1.xhtml'), 'cross-file href rewritten: ' + book.html);
  assert.ok(!book.html.includes('not-in-spine.xhtml') && book.html.includes('指向未入spine文件'),
    'non-spine relative link drops href but keeps text');

  // Every internal fragment link in merged HTML lands on an existing unique id.
  const hrefPattern = / href="#([^"]*)"/g;
  let hrefMatch = hrefPattern.exec(book.html);
  let internalHrefs = 0;
  while (hrefMatch !== null) {
    internalHrefs += 1;
    assert.ok(ids.includes(hrefMatch[1]), 'href target #' + hrefMatch[1] + ' exists in ids');
    assert.equal(countOccurrences(book.html, 'id="' + hrefMatch[1] + '"'), 1);
    hrefMatch = hrefPattern.exec(book.html);
  }
  assert.ok(internalHrefs >= 7, 'exercised many internal links');

  assert.ok(!book.html.includes('<script') && !book.html.includes('window.bad'));
  assert.ok(!book.html.includes('onclick') && !book.html.includes('evil()'));
  assert.ok(book.html.includes('安全文本'));

  // textModel stays per-spine and position conversion round-trips.
  assert.ok(book.textModel !== null);
  assert.equal(book.textModel.chapters.length, 2);
  assert.equal(book.textModel.chapters[0].start, 0);
  assert.equal(book.textModel.chapters[1].start, book.textModel.chapters[0].length);
  for (const fraction of [0.1, 0.3, 0.6, 0.9]) {
    const located = ZenTextLocator.locate(fraction, book.textModel);
    assert.ok(located !== null);
  }
});

test('EPUB3 nav toc nesting is extracted and page-list/landmarks navs are excluded', () => {
  const opf = '<?xml version="1.0" encoding="utf-8"?>' +
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0">' +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>EPUB3 nav</dc:title></metadata>' +
    '<manifest>' +
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' +
    '<item id="a" href="a.xhtml" media-type="application/xhtml+xml"/>' +
    '<item id="b" href="b.xhtml" media-type="application/xhtml+xml"/>' +
    '</manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>';
  const nav = '<html xmlns:epub="http://www.idpf.org/2007/ops"><body>' +
    '<nav epub:type="landmarks"><ol><li><a href="a.xhtml#landmark">封面地标</a></li></ol></nav>' +
    '<nav epub:type="toc" id="toc"><ol>' +
    '<li><a href="a.xhtml">卷A</a><ol><li><a href="a.xhtml#s1">章A1</a><ol>' +
    '<li><a href="a.xhtml#s1">深一</a></li></ol></li></ol></li>' +
    '<li><a href="b.xhtml">卷B</a></li>' +
    '</ol></nav>' +
    '<nav epub:type="page-list"><ol><li><a href="b.xhtml#p10">第10页</a></li></ol></nav>' +
    '</body></html>';
  const page = (title, inner) => '<html><body><h1>' + title + '</h1>' + inner + '</body></html>';
  const zip = epubArchive([
    { name: 'OEBPS/package.opf', data: opf },
    { name: 'OEBPS/nav.xhtml', data: nav },
    { name: 'OEBPS/a.xhtml', data: page('A', '<p id="s1">A第一节</p>') },
    { name: 'OEBPS/b.xhtml', data: page('B', '<p>B正文</p>') },
  ]);
  const book = renderEPUB(zip, false);
  assert.equal(book.error, '');
  assert.deepEqual(book.chapters.map((c) => c.title), ['卷A', '章A1', '深一', '卷B']);
  assert.deepEqual(book.chapters.map((c) => c.level), [0, 1, 2, 0]);
  for (const link of book.chapters) {
    assert.ok(book.html.includes('id="' + link.anchorId + '"'), 'anchor exists: ' + link.anchorId);
  }
});

test('EPUB without TOC falls back to one chapter entry per spine section with working anchors', () => {
  const opf = '<package xmlns="http://www.idpf.org/2007/opf">' +
    '<metadata><title>无目录</title></metadata>' +
    '<manifest><item id="x" href="x.xhtml" media-type="application/xhtml+xml"/>' +
    '<item id="y" href="y.xhtml" media-type="application/xhtml+xml"/></manifest>' +
    '<spine><itemref idref="x"/><itemref idref="y"/></spine></package>';
  const zip = epubArchive([
    { name: 'OEBPS/package.opf', data: opf },
    { name: 'OEBPS/x.xhtml', data: '<html><body><p>X正文</p></body></html>' },
    { name: 'OEBPS/y.xhtml', data: '<html><body><p>Y正文</p></body></html>' },
  ]);
  const book = renderEPUB(zip, false);
  assert.equal(book.chapters.length, 2);
  assert.deepEqual(book.chapters.map((c) => c.anchorId), ['epub-h-0', 'epub-h-1']);
  assert.ok(book.html.includes('id="epub-h-0"') && book.html.includes('id="epub-h-1"'));
});

// ------------------------------------------------------------------ 4. TXT headings

test('TXT chapter heading is standalone h2.ch-heading inside txt-h-N section and not glued to body', () => {
  const text = [
    '第一卷 少年', '',
    '第一章 开始',
    '紧跟标题的第一行正文',
    '同一自然段第二行', '',
    '第二段独立段落。', '',
    '第二章 继续',
    '这一章的正文行', '',
  ].join('\n');
  const book = renderTXT(new TextEncoder().encode(text), 'utf-8');
  assert.equal(book.error, '');

  assert.ok(book.html.includes('<section class="txt-chapter" id="txt-h-0"><h2 class="ch-heading">第一卷 少年</h2></section>'), book.html);
  assert.ok(book.html.includes('<section class="txt-chapter" id="txt-h-1"><h2 class="ch-heading">第一章 开始</h2>\n' +
    '<p>紧跟标题的第一行正文<br/>同一自然段第二行</p>\n<p>第二段独立段落。</p></section>'), book.html);
  assert.ok(!book.html.includes('第一章 开始<br/>') && !book.html.includes('第一卷 少年<br/>'));

  assert.equal(book.chapters.length, 3);
  assert.equal(book.textModel.chapters.length, 3);
  assert.deepEqual(book.chapters.map((c) => c.anchorId), ['txt-h-0', 'txt-h-1', 'txt-h-2']);
  assert.deepEqual(book.chapters.map((c) => c.title), ['第一卷 少年', '第一章 开始', '第二章 继续']);
  assert.deepEqual(book.chapters.map((c) => c.level), [0, 1, 1]);
  for (let i = 0; i < book.chapters.length; i++) {
    const anchor = book.chapters[i].anchorId;
    assert.ok(book.html.includes('id="' + anchor + '"'));
    assert.ok(book.textModel.chapters[i].text.startsWith(book.chapters[i].title));
  }
  const ch1Model = book.textModel.chapters[1].text;
  assert.ok(ch1Model.indexOf('第一章 开始') < ch1Model.indexOf('紧跟标题的第一行正文') &&
    ch1Model.indexOf('紧跟标题的第一行正文') < ch1Model.indexOf('第二段独立段落'));

  // Preamble before first heading stays paragraph-only and gets a matching section anchor.
  const withPreamble = renderTXT(new TextEncoder().encode('书名页简介\n\n第一章 正文\n正文行\n'), 'utf-8');
  assert.ok(withPreamble.html.startsWith('<section class="txt-chapter" id="txt-h-0"><p>书名页简介</p></section>'));
  assert.ok(withPreamble.html.includes('<section class="txt-chapter" id="txt-h-1"><h2 class="ch-heading">第一章 正文</h2>'));
  assert.equal(withPreamble.chapters.length, withPreamble.textModel.chapters.length);
});

// ------------------------------------------------------------------ 5. RTF

function rtfAscii(source) {
  return new TextEncoder().encode(source);
}

test('RTF flushes hex/high byte runs under previous style across \\b and \\b0 boundaries', (t) => {
  const original = TextCodec.externalDecoder;
  t.after(() => { TextCodec.externalDecoder = original; });
  TextCodec.externalDecoder = (bytes, enc) => new TextDecoder(enc).decode(bytes);

  // \'c4\'e3 = 你, \'ba\'c3 = 好 in GBK (code page 936).
  // \'c6\'d5\'cd\'a8 = 普通 in GBK.
  const gbkBold = renderRTF(rtfAscii("{\\rtf1\\ansi\\ansicpg936\\b \\'c4\\'e3\\'ba\\'c3\\b0\\'c6\\'d5\\'cd\\'a8}"));
  assert.ok(gbkBold.html.includes('<p><strong>你好</strong>普通</p>'), gbkBold.html);
  assert.ok(!gbkBold.html.includes('<strong>你好普通</strong>'), gbkBold.html);
  assert.equal(gbkBold.encodingWarning, '');

  // Plain hex bytes before \b must NOT become bold; \b text then \b0 closes bold.
  const transition = renderRTF(rtfAscii("{\\rtf1\\ansi\\ansicpg936 \\'c4\\'e3\\b B\\b0 C}"));
  assert.ok(transition.html.includes('<p>你<strong>B</strong>C</p>'), transition.html);

  // Raw high byte in stream (0xC4) combined with \'e3 decodes together as 你.
  const rawPrefix = rtfAscii('{\\rtf1\\ansi\\ansicpg936\\b ');
  const rawSuffix = rtfAscii("\\b0}");
  const mixedBytes = concatBytes([rawPrefix, new Uint8Array([0xC4]), rtfAscii("\\'e3"), rawSuffix]);
  const mixed = renderRTF(mixedBytes);
  assert.ok(mixed.html.includes('<strong>你</strong>'), mixed.html);
  assert.equal(mixed.encodingWarning, '');
});

test('RTF decodes Shift-JIS, EUC-KR, GBK/Big5 and Cyrillic/Windows codepages via externalDecoder', (t) => {
  const original = TextCodec.externalDecoder;
  t.after(() => { TextCodec.externalDecoder = original; });
  const seenEncodings = [];
  TextCodec.externalDecoder = (bytes, enc) => {
    seenEncodings.push(enc);
    return new TextDecoder(enc).decode(bytes);
  };

  const sjis = renderRTF(rtfAscii("{\\rtf1\\ansi\\ansicpg932\\b \\'93\\'fa\\'96\\'7b\\'8c\\'ea\\b0\\par \\'93\\'fa}"));
  assert.ok(sjis.html.includes('<strong>日本語</strong>'), sjis.html);
  assert.ok(sjis.html.includes('<p>日</p>'), sjis.html);
  assert.equal(sjis.encodingWarning, '');

  const kr = renderRTF(rtfAscii("{\\rtf1\\ansi\\ansicpg949\\b \\'c7\\'d1\\'b1\\'db\\b0}"));
  assert.ok(kr.html.includes('<strong>한글</strong>'), kr.html);
  assert.equal(kr.encodingWarning, '');

  const ru = renderRTF(rtfAscii("{\\rtf1\\ansi\\ansicpg1251\\b \\'cf\\'f0\\'e8\\b0}"));
  assert.ok(ru.html.includes('<strong>При</strong>'), ru.html);
  assert.equal(ru.encodingWarning, '');

  const big5 = renderRTF(rtfAscii("{\\rtf1\\ansi\\ansicpg950\\b \\'a7\\'41\\b0}"));
  assert.ok(big5.html.includes('<strong>你</strong>'), big5.html);

  for (const enc of ['shift_jis', 'euc-kr', 'windows-1251', 'big5']) {
    assert.ok(seenEncodings.includes(enc), 'externalDecoder called with ' + enc);
  }
});

test('RTF codepage fallback without/throwing/empty externalDecoder does not crash and warns', (t) => {
  const original = TextCodec.externalDecoder;
  t.after(() => { TextCodec.externalDecoder = original; });
  const src = rtfAscii("{\\rtf1\\ansi\\ansicpg1251\\b \\'cf\\'f0\\'e8\\b0}");

  TextCodec.externalDecoder = null;
  const missing = renderRTF(src);
  assert.equal(missing.error, '');
  assert.ok(missing.html.length > 0 && missing.html.includes('Ïðè'), missing.html);
  assert.ok(missing.encodingWarning.length > 0, 'missing decoder sets encodingWarning');
  assert.ok(missing.html.includes('<strong>') && missing.html.includes('</strong>'), 'bold tags still well formed');

  TextCodec.externalDecoder = () => { throw new Error('codec missing'); };
  const throwing = renderRTF(src);
  assert.equal(throwing.error, '');
  assert.ok(throwing.html.includes('Ïðè'), throwing.html);
  assert.ok(throwing.encodingWarning.length > 0, 'throwing decoder sets encodingWarning');

  TextCodec.externalDecoder = () => '';
  const empty = renderRTF(src);
  assert.equal(empty.error, '');
  assert.ok(empty.html.includes('Ïðè'), empty.html);
  assert.ok(empty.encodingWarning.length > 0, 'empty decoder result sets encodingWarning');

  // Latin-1 / default 1252 stays unchanged and warning-free.
  TextCodec.externalDecoder = null;
  const latin = renderRTF(rtfAscii("{\\rtf1\\ansi\\ansicpg1252 \\'e9}"));
  assert.ok(latin.html.includes('é'), latin.html);
  assert.equal(latin.encodingWarning, '');
});

// ------------------------------------------------------------------ 6. parser version

test('CORE_PARSER_VERSION bumped from previous release cache key', () => {
  assert.match(CORE_PARSER_VERSION, /^\d{4}\.\d{2}\.\d{2}\.\d+$/);
  assert.ok(CORE_PARSER_VERSION > '2026.12.31.1', 'version moved forward: ' + CORE_PARSER_VERSION);
  assert.ok(typeof docxFragments === 'function');
});

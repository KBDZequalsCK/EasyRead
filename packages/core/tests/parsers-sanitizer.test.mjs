import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HtmlText, SyncRules, TextCodec, ZenPositionRequest, ZenTextLocator, ZipArchive,
  isMOBI, renderDOCX, renderEPUB, renderFB2, renderMOBI, renderRTF, renderMarkdown,
} from 'easyread_core';
import { HtmlSanitizer } from '../src/main/ets/parser/HtmlSanitizer';

// ------------------------------------------------------------------ ZIP helper for EPUB/DOCX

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

async function zipStore(entries) {
  // Use node:zlib deflateRawSync dynamically (Node-only test helper).
  const { deflateRawSync } = await import('node:zlib');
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
    dv.setUint16(8, 8, true); // method 8 deflate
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

function pngBytes() {
  const bytes = new Uint8Array(40);
  bytes.set([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], 0);
  // IHDR chunk width/height at 16..24
  bytes.set([0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x00], 16);
  return bytes;
}

function assertCleanHtml(html, forbidden) {
  for (const needle of forbidden) {
    assert.ok(!html.includes(needle), 'expected ' + JSON.stringify(needle) + ' to be absent from:\n' + html);
  }
}

// ------------------------------------------------------------------ HtmlSanitizer direct

test('HtmlSanitizer strips 20+ XSS/navigation/content-spoofing vectors and keeps safe typography', () => {
  const vectors = [
    {
      name: 'unquoted onerror',
      html: '<img src="assets/epub-1-a.png" onerror=alert(1)>',
      forbidden: ['onerror', 'alert(1)'],
      required: ['src="assets/epub-1-a.png"', '<img'],
    },
    {
      name: 'double quoted onerror',
      html: '<img src="a.png" onerror="alert(1)">',
      forbidden: ['onerror', 'alert(1)'],
      required: ['src="a.png"'],
    },
    {
      name: 'single quoted onerror',
      html: "<img src='a.png' onerror='alert(1)'>",
      forbidden: ['onerror', 'alert(1)'],
      required: ['src="a.png"'],
    },
    {
      name: 'mixed case ONLOAD with slash separator',
      html: '<img/src="ok.png"/OnLoAd=alert(1)>',
      forbidden: ['onload', 'OnLoAd', 'alert(1)'],
      required: ['src="ok.png"'],
    },
    {
      name: 'whitespace-padded event attr',
      html: '<div onerror\t=\n\talert(1) class="keep">txt</div>',
      forbidden: ['onerror', 'alert(1)'],
      required: ['class="keep"', 'txt'],
    },
    {
      name: 'data:text/html href',
      html: '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">label</a>',
      forbidden: ['data:text/html'],
      required: ['label'],
    },
    {
      name: 'data:image/svg+xml src',
      html: '<img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+" alt="pic">',
      forbidden: ['data:image/svg'],
      required: ['alt="pic"', '<img'],
    },
    {
      name: 'iframe srcdoc with script',
      html: '<iframe src="x" srcdoc="<script>alert(1)</script>">inner-frame</iframe><p>after</p>',
      forbidden: ['iframe', 'srcdoc', 'script', 'inner-frame'],
      required: ['<p>after</p>'],
    },
    {
      name: 'div srcdoc never allowed',
      html: '<div srcdoc="<script>alert(1)</script>" id="d1">text</div>',
      forbidden: ['srcdoc', 'script'],
      required: ['id="d1"', 'text'],
    },
    {
      name: 'base href hijack',
      html: '<base href="https://evil.example/"><p>body</p>',
      forbidden: ['<base', 'evil.example'],
      required: ['<p>body</p>'],
    },
    {
      name: 'meta refresh redirect',
      html: '<meta http-equiv="refresh" content="0;url=https://evil.example"><p>body</p>',
      forbidden: ['<meta', 'http-equiv', 'evil.example'],
      required: ['<p>body</p>'],
    },
    {
      name: 'svg onload',
      html: '<svg onload=alert(1)><a xlink:href="javascript:alert(1)">x</a><text>svg-content</text></svg><p>ok</p>',
      forbidden: ['svg', 'onload', 'javascript:', 'xlink', 'svg-content'],
      required: ['<p>ok</p>'],
    },
    {
      name: 'entity-encoded javascript href',
      html: '<a href="java&#x73;cript:alert(1)" title="t">click</a>',
      forbidden: ['javascript', 'alert(1)', 'href='],
      required: ['title="t"', 'click'],
    },
    {
      name: 'named colon entity javascript href',
      html: '<a href="javascript&colon;alert(1)">click</a>',
      forbidden: ['javascript', 'href='],
      required: ['click'],
    },
    {
      name: 'semicolon-less numeric entity javascript',
      html: '<a href="&#106&#97&#118&#97script:alert(1)">click</a>',
      forbidden: ['href=', 'alert(1)'],
      required: ['click'],
    },
    {
      name: 'control/whitespace padded javascript',
      html: '<a href="  \tJaVa\nScRiPt :alert(1)">click</a>',
      forbidden: ['href=', 'alert(1)'],
      required: ['click'],
    },
    {
      name: 'percent-encoded javascript',
      html: '<a href="javascript%3aalert(1)">click</a>',
      forbidden: ['javascript', 'alert', 'href='],
      required: ['click'],
    },
    {
      name: 'double percent-encoded javascript',
      html: '<a href="javascript%253aalert(1)">click</a>',
      forbidden: ['javascript', 'href='],
      required: ['click'],
    },
    {
      name: 'vbscript and file href',
      html: '<a href="vbscript:msgbox(1)">v</a><a href="file:///etc/passwd">f</a>',
      forbidden: ['vbscript', 'file:', 'passwd'],
      required: ['v', 'f'],
    },
    {
      name: 'protocol-relative link and leading backslash',
      html: '<a href="//evil.example/x">p</a><a href="\\\\evil.example">b</a>',
      forbidden: ['evil.example'],
      required: ['>p</a>', '>b</a>'],
    },
    {
      name: 'unquoted dangerous href',
      html: '<a href=javascript:alert(1)>unq</a>',
      forbidden: ['javascript', 'href='],
      required: ['unq'],
    },
    {
      name: 'style expression with CSS escapes and comments',
      html: '<p style="width: expr\\65 ssion(alert(1)); color:red">txt</p>',
      forbidden: ['style=', 'expression', 'alert(1)'],
      required: ['txt'],
    },
    {
      name: 'style comment-obfuscated expression',
      html: '<p style="width:exp/**/ression(alert(1))">txt</p>',
      forbidden: ['style=', 'alert'],
      required: ['txt'],
    },
    {
      name: 'style javascript url',
      html: '<p style="background-image:url(javascript:alert(1))">txt</p>',
      forbidden: ['style=', 'javascript:'],
      required: ['txt'],
    },
    {
      name: 'style remote url and protocol-relative url',
      html: '<p style="background:url(https://evil.example/a.png)">a</p><p style="background:url(//evil.example/b.png)">b</p>',
      forbidden: ['style=', 'evil.example'],
      required: ['>a</p>', '>b</p>'],
    },
    {
      name: 'style non-image data url and @import and moz-binding',
      html: '<p style="background:url(data:text/html;base64,aaaa)">a</p>' +
        '<p style="-moz-binding:url(x.xml#x)">b</p><p style="@import url(x.css)">c</p>',
      forbidden: ['style=', 'data:text', '-moz-binding', '@import'],
      required: ['>a</p>', '>b</p>', '>c</p>'],
    },
    {
      name: 'head and script/style contents dropped',
      html: '<head><title>SecretHeadTitle</title><link rel="stylesheet" href="https://evil.example/x.css"></head>' +
        '<script>alert("head-script")</script><style>.secret{}</style><p>visible</p>',
      forbidden: ['SecretHeadTitle', 'link', 'head-script', '.secret', '<style'],
      required: ['<p>visible</p>'],
    },
  ];

  for (const vector of vectors) {
    const out = HtmlSanitizer.sanitizeBody(vector.html);
    assertCleanHtml(out, vector.forbidden.map((s) => s));
    // Forbid case-insensitive event attributes / script tags regardless of case.
    assert.ok(!/<script[\s>]/i.test(out), vector.name + ' leaves script tag: ' + out);
    assert.ok(!/\son[a-z]+\s*=/i.test(out.replace(/&quot;[^&]*?&quot;/g, '')), vector.name + ' leaves on* attr: ' + out);
    for (const req of vector.required) {
      assert.ok(out.includes(req), vector.name + ' missing ' + req + ' in ' + out);
    }
  }

  // Extra vector: form/object/embed/template/noscript/option contents dropped, unwrap non-whitelist.
  const droppedContainers = HtmlSanitizer.sanitizeBody(
    '<form action="https://evil.example"><input type="text" value="x"><button>btn-text</button></form>' +
    '<object data="x"><param name="movie" value="y">object-fallback</object>' +
    '<template><p>tpl-inner</p></template>' +
    '<select><option value="1">opt-text</option></select>' +
    '<custom-box data-k="v"><p class="inner-p">unwrapped-content</p></custom-box>' +
    '<!-- comment-secret -->'
  );
  assertCleanHtml(droppedContainers, [
    'evil.example', '<form', '<input', 'btn-text', 'object-fallback', 'tpl-inner', 'opt-text', '<option',
    'custom-box', 'data-k', 'comment-secret', '<!--',
  ]);
  assert.ok(droppedContainers.includes('<p class="inner-p">unwrapped-content</p>'));
});

test('HtmlSanitizer preserves layout tags, ids, classes, data/aria, alt="a>b" and adds img defaults once', () => {
  const html = '<section id="sec-1" class="chapter" data-index="2" aria-label="第一章">' +
    '<h1 id="h1">标题</h1><blockquote><p>引言</p></blockquote><pre><code class="language-js">if (a &lt; b)</code></pre>' +
    '<table><colgroup><col span="2"></colgroup><thead><tr><th colspan="2" scope="col">表头</th></tr></thead>' +
    '<tbody><tr><td rowspan="2">单元格</td><td>值</td></tr></tbody></table>' +
    '<p><ruby>漢<rt>かん</rt><rp>(</rp><rp>)</rp></ruby><sup>注1</sup><sub>x</sub><s>删</s></p>' +
    '<img src="assets/epub-2-fig.png" alt="a>b<c" width="320" height="180" title="说明">' +
    '<img src="data:image/png;base64,iVBORw0KGgo=" loading="eager" alt="已有loading">' +
    '</section>';
  const out = HtmlSanitizer.sanitizeBody(html);

  for (const needle of [
    'id="sec-1"', 'class="chapter"', 'data-index="2"', 'aria-label="第一章"', '<h1 id="h1">标题</h1>',
    '<blockquote><p>引言</p></blockquote>', '<pre><code class="language-js">', 'colspan="2"', 'rowspan="2"',
    'scope="col"', '<colgroup>', '<col span="2">', '<ruby>', '<rt>かん</rt>', '<sup>注1</sup>', '<sub>x</sub>',
    'src="assets/epub-2-fig.png"', 'alt="a&gt;b&lt;c"', 'width="320"', 'height="180"', 'title="说明"',
    'src="data:image/png;base64,iVBORw0KGgo="', 'loading="eager"', 'alt="已有loading"',
  ]) {
    assert.ok(out.includes(needle), 'expected ' + needle + ' in:\n' + out);
  }
  assert.equal((out.match(/loading=/g) || []).length, 2, 'one loading per img, never duplicated');
  assert.equal((out.match(/decoding="async"/g) || []).length, 2, 'decoding="async" added to both imgs');

  // Safe style preserved; for link URL schemes allowed list enforced.
  const styled = HtmlSanitizer.sanitizeBody(
    '<p style="color: #333; font-weight: bold; text-align: center; margin: 0 auto;">t</p>' +
    '<a href="mailto:a@b.com">m</a><a href="tel:12345">p</a><a href="#frag">f</a><a href="ch2.xhtml#s">r</a>' +
    '<a href="http://example.com/a">h</a>'
  );
  assert.ok(styled.includes('style="color: #333; font-weight: bold; text-align: center; margin: 0 auto;"'));
  for (const href of ['mailto:a@b.com', 'tel:12345', '#frag', 'ch2.xhtml#s', 'http://example.com/a']) {
    assert.ok(styled.includes('href="' + href + '"'), 'keeps ' + href);
  }
});

test('HtmlSanitizer handles malformed quote/tag floods in linear time', () => {
  HtmlSanitizer.sanitizeBody('<p a="1">warm</p>');
  const inputs = [
    '<a ' + '"'.repeat(50000),
    '<img alt="' + '>'.repeat(40000) + '" onerror="x">',
    '<div ' + 'data-a="x>y" '.repeat(20000) + '><script>' + '<b>'.repeat(20000),
    '<svg>' + '<g>'.repeat(20000) + '<script>alert(1)</script>',
    '<script a="' + '>'.repeat(30000) + '</script><p>tail</p>',
  ];
  for (const html of inputs) {
    const t0 = performance.now();
    const out = HtmlSanitizer.sanitizeBody(html);
    const dt = performance.now() - t0;
    assert.ok(dt < 200, 'sanitizer took ' + dt.toFixed(1) + 'ms on malformed input');
    assertCleanHtml(out, ['<script', 'onerror=']);
  }
});

test('HtmlSanitizer.safeUrl / safeStyle exported helpers behave per kind', () => {
  assert.equal(HtmlSanitizer.safeUrl('javascript:alert(1)', 'link'), '');
  assert.equal(HtmlSanitizer.safeUrl('assets/a.png', 'image'), 'assets/a.png');
  assert.equal(HtmlSanitizer.safeUrl('https://example.com', 'link'), 'https://example.com');
  assert.equal(HtmlSanitizer.safeUrl('https://example.com/a.png', 'image'), 'https://example.com/a.png');
  assert.equal(HtmlSanitizer.safeUrl('http://example.com/a.png', 'image'), '');
  assert.equal(HtmlSanitizer.safeUrl('http://127.0.0.1:8080/a.png', 'image'), 'http://127.0.0.1:8080/a.png');
  assert.equal(HtmlSanitizer.safeUrl('http://localhost/a.png', 'image'), 'http://localhost/a.png');
  assert.equal(HtmlSanitizer.safeUrl('http://127.0.0.1.evil.com/a.png', 'image'), '');
  assert.equal(HtmlSanitizer.safeUrl('http://127.0.0.1@evil.com/a.png', 'image'), '');
  assert.equal(HtmlSanitizer.safeUrl('data:image/svg+xml;base64,PHN2Zz4=', 'image'), '');
  assert.equal(HtmlSanitizer.safeUrl('//cdn.example.com/a.png', 'image'), '');
  assert.ok(HtmlSanitizer.safeStyle('font-size: 12pt').includes('font-size'));
  assert.equal(HtmlSanitizer.safeStyle('background: url(//evil/x)'), '');
});

// ------------------------------------------------------------------ EPUB integration

test('EPUB renderer rewrites local images before whitelist sanitize and aligns textModel', async () => {
  const ch1 = '<html><head><title>第一章 标题</title><link rel="stylesheet" type="text/css" href="style.css"/><style>body{color:#111}</style></head>' +
    '<body><h1 id="ch1-title">第一章 标题</h1>' +
    '<p class="intro" onclick="alert(1)" data-note="ok">正文第一段</p>' +
    '<img src="images/pic.png" alt="插图>0" onerror=alert(1)>' +
    '<img src="http://evil.example/r.png" alt="远程http">' +
    '<img src="https://cdn.example.com/ok.png" alt="远程https">' +
    '<img src="data:image/svg+xml;base64,PHN2Zz4=" alt="svg">' +
    '<a href="javascript:alert(1)">危险链接</a><a href="#sec2">内链</a>' +
    '<section id="sec2"><p>第二节内容</p></section>' +
    '<script>var evil = 1;</script><iframe srcdoc="alert(1)"></iframe><svg onload="alert(1)"></svg>' +
    '<p style="color:green;background:url(https://evil.example/bg.png)">内联危险</p>' +
    '<p style="color:blue">内联安全</p>' +
    '<table><thead><tr><th colspan="2">表头</th></tr></thead><tbody><tr><td>格</td></tr></tbody></table>' +
    '<ruby>漢<rt>kan</rt></ruby></body></html>';

  const opf = '<?xml version="1.0" encoding="utf-8"?>' +
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">' +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>测试书</dc:title><dc:creator>作者</dc:creator>' +
    '<meta name="cover" content="cover-img"/></metadata>' +
    '<manifest>' +
    '<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>' +
    '<item id="css" href="style.css" media-type="text/css"/>' +
    '<item id="cover-img" href="images/pic.png" media-type="image/png" properties="cover-image"/>' +
    '</manifest><spine><itemref idref="ch1"/></spine></package>';

  const container = '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">' +
    '<rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';

  const css = '@import url("https://evil.example/a.css");' +
    '@import "local-import.css";' +
    '.keep { color: purple; font-weight: bold; }' +
    '.remote { background-image: url("https://evil.example/bg.png"); }' +
    '.local { background: url("images/pic.png"); }' +
    '.bad { behavior: url(evil.htc); }';

  const zip = await zipStore([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: container },
    { name: 'OEBPS/package.opf', data: opf },
    { name: 'OEBPS/ch1.xhtml', data: ch1 },
    { name: 'OEBPS/style.css', data: css },
    { name: 'OEBPS/images/pic.png', data: pngBytes() },
  ]);

  const book = renderEPUB(zip, true);
  assert.equal(book.error, '');
  for (const needle of [
    'id="epub-h-0"', 'id="c0-ch1-title"', 'class="intro"', 'data-note="ok"', '正文第一段',
    'id="c0-sec2"', 'href="#c0-sec2"', 'src="assets/epub-', 'alt="插图&gt;0"', 'colspan="2"', '<ruby>', '<rt>kan</rt>',
    'src="https://cdn.example.com/ok.png"', 'alt="远程https"',
    'style="color:blue"', 'loading="lazy"', 'decoding="async"',
  ]) {
    assert.ok(book.html.includes(needle), 'EPUB html missing ' + needle + ':\n' + book.html);
  }
  assertCleanHtml(book.html, [
    '<script', '<iframe', '<svg', 'onerror', 'onclick', 'onload', 'srcdoc', 'javascript:',
    'http://evil.example', 'https://evil.example', 'data:image/svg', '<style', '<link', 'var evil',
  ]);
  const inlineDangerMatch = book.html.match(/<p[^>]*>内联危险<\/p>/);
  assert.ok(inlineDangerMatch !== null, 'dangerous inline style paragraph text kept: ' + book.html);
  assert.ok(!inlineDangerMatch[0].includes('evil.example') && !inlineDangerMatch[0].includes('https:'),
    'remote url removed from inline style: ' + inlineDangerMatch[0]);

  assert.ok(!book.css.includes('@import'), 'stylesheet @import removed: ' + book.css);
  assertCleanHtml(book.css, ['evil.example', 'behavior:', 'behavior :']);
  assert.ok(book.css.includes('color: purple'), 'typography rule kept: ' + book.css);
  assert.ok(/background:\s*url\("assets\/epub-/.test(book.css), 'local CSS url rewritten to extracted asset: ' + book.css);

  assert.ok(book.assets.length >= 1);
  assert.ok(book.coverPath.startsWith('assets/epub-'));
  assert.ok(book.textModel !== null);
  assert.equal(book.textModel.chapters.length, 1);
  const sectionStart = book.html.indexOf('>') + 1;
  const sectionEnd = book.html.lastIndexOf('</section>');
  const innerHtml = book.html.substring(sectionStart, sectionEnd);
  assert.equal(book.textModel.chapters[0].text, HtmlText.stripTags(innerHtml), 'textModel text equals stripTags(final HTML)');
  assert.equal(book.textModel.totalLength, book.textModel.chapters[0].text.length);
});

// ------------------------------------------------------------------ MOBI integration

function buildMinimalMobi6(html) {
  const encoder = new TextEncoder();
  let posGuess = 500;
  let htmlWithFilepos = '';
  for (let iter = 0; iter < 5; iter++) {
    htmlWithFilepos = html.replaceAll('__FP__', String(posGuess));
    const marker = '<p>目标章节起点</p>';
    const charIdx = htmlWithFilepos.indexOf(marker);
    const byteOffset = encoder.encode(htmlWithFilepos.substring(0, charIdx)).length;
    if (byteOffset === posGuess) break;
    posGuess = byteOffset;
  }
  const htmlBytes = encoder.encode(htmlWithFilepos);
  const textLength = htmlBytes.length;

  // 3 records: [0]=header, [1]=text (padded), [2]=PNG resource.
  const recordCount = 3;
  const headerTableSize = 78 + recordCount * 8;
  const rec0 = new Uint8Array(1024);
  const dv0 = new DataView(rec0.buffer);
  rec0.set([0x4D, 0x4F, 0x42, 0x49], 16); // 'MOBI'
  dv0.setUint16(0x00, 1, false); // compression 1 = uncompressed
  dv0.setUint32(0x04, textLength, false);
  dv0.setUint16(0x08, 1, false); // textRecordCount
  dv0.setUint16(0x0C, 0, false); // cryptoType 0
  dv0.setUint32(0x14, 232, false); // headerLength 0xE8
  dv0.setUint32(0x1C, 65001, false); // UTF-8 codepage
  dv0.setUint32(0x24, 6, false); // version 6 -> MOBI6 path
  dv0.setUint32(0x6C, 2, false); // firstResource = record index 2

  const rec1 = new Uint8Array(textLength + 64); // zero padding trimmed by textLength
  rec1.set(htmlBytes, 0);
  const rec2 = pngBytes();

  const recordStarts = [headerTableSize, headerTableSize + rec0.length, headerTableSize + rec0.length + rec1.length];
  const out = new Uint8Array(recordStarts[2] + rec2.length);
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
  out.set(rec2, recordStarts[2]);
  return out;
}

test('MOBI renderer keeps filepos anchors and extracted images while stripping active content', () => {
  const html = '<html><body><h2 id="mobi-title">第一章 MOBI</h2>' +
    '<p>MOBI正文段落</p><a filepos="__FP__">跳转到目标</a><a href="#filepos99999">旧锚</a>' +
    '<p>目标章节起点</p>' +
    '<a href="javascript:alert(1)">坏链</a><a href="vbscript:evil()">vb链</a>' +
    '<img recindex="1" alt="插图" onerror="alert(1)"/>' +
    '<script>alert("mobi-evil")</script><iframe srcdoc="x">frame-inner</iframe>' +
    '<p><b>加粗保留</b></p></body></html>';
  const bytes = buildMinimalMobi6(html);
  assert.equal(isMOBI(bytes), true);

  const book = renderMOBI(bytes);
  assert.equal(book.error, '');
  for (const needle of [
    'MOBI正文段落', '目标章节起点', '加粗保留', 'src="assets/mobi-1.png"', 'alt="插图"',
    'href="#filepos', 'id="filepos',
  ]) {
    assert.ok(book.html.includes(needle), 'MOBI html missing ' + needle + ':\n' + book.html);
  }
  assertCleanHtml(book.html, [
    '<script', 'mobi-evil', 'onerror', 'javascript:', 'vbscript', '<iframe', 'frame-inner',
  ]);
  assert.ok(book.html.includes('loading="lazy"') && book.html.includes('decoding="async"'));
  assert.ok(book.textModel !== null && book.textModel.totalLength > 0);
  assert.ok(!book.textModel.chapters.some((c) => c.text.includes('mobi-evil')));
});

// ------------------------------------------------------------------ FB2 integration

test('FB2 renderer runs whitelist sanitizer and preserves images, ids and tables', () => {
  const xml = '<FictionBook><description><title-info><book-title>测试FB2</book-title>' +
    '<author><first-name>张三</first-name></author></title-info></description>' +
    '<body><section><title><p>第一章 FB2</p></title>' +
    '<p>FB2正文<strong>加粗</strong></p>' +
    '<p><a href="javascript:alert(1)">坏链接</a><a l:href="vbscript:evil(1)">vb链接</a><a l:href="#note1">脚注跳转</a></p>' +
    '<image l:href="#img1"/>' +
    '<table><tr><td>单元格</td></tr></table>' +
    '<custom-unknown><em>保留强调</em></custom-unknown>' +
    '</section></body>' +
    '<binary id="img1" content-type="image/png">iVBORw0KGgo=</binary></FictionBook>';
  const book = renderFB2(xml);
  assert.equal(book.error, '');
  for (const needle of ['src="assets/fb2-img1.png"', 'id="fb2-h-0"', '<table class="fb2-table">', '单元格', '保留强调', 'href="#note1"']) {
    assert.ok(book.html.includes(needle), 'FB2 html missing ' + needle + ':\n' + book.html);
  }
  assertCleanHtml(book.html, ['javascript:', 'vbscript:', 'onclick', 'onerror', '<script']);
  assert.ok(book.html.includes('loading="lazy"') && book.html.includes('decoding="async"'));
  assert.ok(book.textModel !== null && book.textModel.totalLength > 0);
});

// ------------------------------------------------------------------ DOCX integration

test('DOCX renderer keeps headings, ids, inline images with dimensions and styles safely', async () => {
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
    '<w:body>' +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>第一章 DOCX</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:b/><w:i/></w:rPr><w:t>加粗斜体正文</w:t></w:r><w:r><w:br/></w:r><w:r><w:t>第二行</w:t></w:r>' +
    '<w:r><w:drawing><wp:extent cx="914400" cy="457200"/><a:blip r:embed="rIdImg"/></w:drawing></w:r></w:p>' +
    '<w:p><w:r><w:t>危险字样 &lt;script&gt; 作为纯文本</w:t></w:r></w:p>' +
    '</w:body></w:document>';

  const rels = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>' +
    '</Relationships>';

  const zip = await zipStore([
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/_rels/document.xml.rels', data: rels },
    { name: 'word/media/image1.png', data: pngBytes() },
  ]);
  const book = renderDOCX(zip);
  assert.equal(book.error, '');
  for (const needle of [
    'id="docx-h-1"', '<strong>', '<em>', 'src="assets/docx-1.png"', 'max-width:100%;height:auto;width:96px',
    '<br>', '危险字样', 'loading="lazy"', 'decoding="async"',
  ]) {
    assert.ok(book.html.includes(needle), 'DOCX html missing ' + needle + ':\n' + book.html);
  }
  assertCleanHtml(book.html, ['<script', 'onload=', 'onerror=']);
  assert.ok(book.html.includes('max-width:100%;height:auto;width:96px'), 'img style width preserved');
  assert.ok(book.textModel !== null && book.textModel.totalLength > 0);
});

// ------------------------------------------------------------------ RTF integration

test('RTF renderer keeps font-size styles and heading ids under whitelist sanitizer', () => {
  const rtf = '{\\rtf1\\ansi\\deff0 {\\fonttbl{\\f0 SimSun;}} \\fs24 Chapter 1 RTF\\par body \\b bold\\b0\\par plain \\u26494? \\u28201?}';
  const bytes = new TextEncoder().encode(rtf);
  const book = renderRTF(bytes);
  assert.equal(book.error, '');
  for (const needle of ['id="rtf-h-1"', 'font-size:12pt', '<strong>bold</strong>', 'plain', '松', '温']) {
    assert.ok(book.html.includes(needle), 'RTF html missing ' + needle + ':\n' + book.html);
  }
  assertCleanHtml(book.html, ['<script', 'onload=']);
  assert.ok(book.textModel !== null && book.textModel.totalLength > 0);
});

// ------------------------------------------------------------------ Markdown + textModel + position

test('Markdown renderer sanitizes output, preserves table/list/code formatting and builds textModel', () => {
  const md = [
    '# 第一章 起点',
    '',
    '正文第一段，包含 **粗体**、`行内码` 与 <script>alert(1)</script> 字面文本。',
    '',
    '## 第二节 深入',
    '',
    '- 列表项一',
    '- [x] 任务完成',
    '',
    '> 引用文字',
    '',
    '| 名称 | 值 |',
    '| :--- | ---: |',
    '| 甲 | 1 |',
    '',
    '```js',
    'const x = "<script>alert(2)</script>";',
    '```',
    '',
    '![本地图](images/pic.png) 和 ![远程图](https://cdn.example.com/x.png) ![http图](http://evil.example/x.png)',
    '',
    '[外链](https://example.com/page) 与 [危险](javascript:alert(1))',
  ].join('\n');

  const book = renderMarkdown(md, (relPath) => {
    return relPath === 'images/pic.png' ? pngBytes() : null;
  });
  assert.equal(book.error, '');

  for (const needle of [
    'id="md-h-0"', 'id="md-h-1"', '<strong>粗体</strong>', '<code>行内码</code>',
    'style="text-align: left"', 'style="text-align: right"', 'class="task-list-item"', '任务完成',
    'src="assets/md-0.png"', 'alt="本地图"', 'href="https://example.com/page"',
    'src="https://cdn.example.com/x.png"', 'class="task-checkbox" aria-hidden="true"',
    '&lt;script&gt;alert(2)&lt;/script&gt;', 'loading="lazy"', 'decoding="async"',
  ]) {
    assert.ok(book.html.includes(needle), 'Markdown html missing ' + needle + ':\n' + book.html);
  }
  assertCleanHtml(book.html, [
    '<script', '<input', 'javascript:', 'http://evil.example', 'https://evil.example', 'onerror=',
  ]);
  assert.equal(book.assets.length, 1);

  // textModel contract: non-null, aligned contiguous chapters, usable by Zen locator & SyncRules.
  assert.ok(book.textModel !== null, 'Markdown textModel must not be null');
  assert.ok(book.textModel.totalLength > 0);
  assert.ok(book.textModel.chapters.length >= 2, 'split by headings into multiple text chapters');
  assert.equal(book.textModel.chapters[0].start, 0);
  let expectedStart = 0;
  for (const ch of book.textModel.chapters) {
    assert.equal(ch.start, expectedStart);
    assert.ok(ch.length > 0);
    assert.equal(ch.text.length, ch.length);
    expectedStart += ch.length;
  }
  assert.equal(expectedStart, book.textModel.totalLength);
  assert.ok(book.textModel.chapters[0].text.includes('第一章 起点'));
  assert.ok(book.textModel.chapters.some((c) => c.text.includes('第二节 深入')));

  const located = ZenTextLocator.locate(0.25, book.textModel);
  assert.ok(located !== null);
  assert.ok(located.readText.length <= 12);

  const probeText = book.textModel.chapters[0].text.substring(0, 6);
  const fromPercent = ZenTextLocator.progressFromPercent(15, probeText, false, book.textModel);
  assert.ok(fromPercent !== null && Number.isFinite(fromPercent) && fromPercent >= 0 && fromPercent <= 1);

  const payload = SyncRules.positionPayload(new ZenPositionRequest('MD', 0, 0.3, probeText, 0.3, -1), book.textModel);
  assert.ok(payload !== null && typeof payload.percent === 'number');
  assert.ok(payload.readText.length > 0);

  // Non-heading and empty Markdown still return a non-null TextModel.
  const plain = renderMarkdown('只有一段正文，没有标题。', null);
  assert.ok(plain.textModel !== null && plain.textModel.totalLength > 0 && plain.textModel.chapters.length === 1);
  const empty = renderMarkdown('', null);
  assert.ok(empty.textModel !== null);
  assert.equal(ZenTextLocator.locate(0.5, empty.textModel), null);
});

test('HtmlText.stripTags stays compatible for text extraction alongside sanitized HTML', () => {
  assert.equal(HtmlText.stripTags('<p>a</p><script>x</script>'), 'a');
});

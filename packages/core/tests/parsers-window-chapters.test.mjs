/**
 * Tests for the FB2, RTF and DOCX renderers.
 *
 * These three formats used to build the HTML of the whole book first and to
 * sanitize it in one go, so the unsanitized book and the sanitized book were
 * in memory at the same time. They now sanitize chapter by chapter (the way
 * the EPUB parser does) and join the pieces.
 *
 * The tests compare the new path with the old one - sanitize the whole book
 * in one pass - and pin the rendered result, so a change in the output of a
 * renderer has to be a deliberate one. They also check that the chapter
 * windows of a book (the table of contents and the chapters of the text
 * model) line up with each other.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';

import { HtmlSanitizer, ZipArchive, renderDOCX, renderFB2, renderRTF } from 'easyread_core';
import { fb2Fragments } from '../src/main/ets/parser/FB2Renderer.ts';
import { rtfFragments } from '../src/main/ets/parser/RTFRenderer.ts';
import { docxFragments } from '../src/main/ets/parser/DOCXRenderer.ts';

// ---------------------------------------------------------------- samples

const FB2_SAMPLE = `<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description>
    <title-info>
      <genre>prose</genre>
      <author><first-name>张</first-name><last-name>三</last-name></author>
      <book-title>测试书 &amp; 样本</book-title>
    </title-info>
    <document-info><program-used>test</program-used></document-info>
  </description>
  <body>
    <title>书名</title>
    <section>
      <title>第一章 开始</title>
      <p>第一段&amp;第二段。</p>
      <p>含有 &lt;与&gt; 的文字。</p>
      <p>emoji 😀 与中文。</p>
      <empty-line/>
    </section>
    <section>
      <p>没有标题的章节，但有正文。</p>
    </section>
    <section>
    </section>
    <section>
      <title>第二章</title>
      <p>更多正文。</p>
      <subtitle>小标题</subtitle>
      <poem><stanza><v>诗句一行</v></stanza></poem>
    </section>
  </body>
</FictionBook>
`;

const RTF_SAMPLE = `{\\rtf1\\ansi\\ansicpg936\\deff0
{\\fonttbl{\\f0\\froman Times;}}
{\\info{\\title 样本书}}
{\\i Copyright}
\\pard 第一章 开端\\par
第一段文字。\\par
\\b 粗体\\b0 段落。\\par
\\pard 第二章 继续\\par
第二段文字。\\par
}`;

const DOCX_DOCUMENT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
<w:p><w:r><w:t>书名页</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>第一章 开端</w:t></w:r></w:p>
<w:p><w:r><w:t>正文 &amp; 文字 &lt;here&gt; 😀</w:t></w:r></w:p>
<w:p><w:r><w:t>第二段</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>（粗体）</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>第二章 继续</w:t></w:r></w:p>
<w:p><w:r><w:t>更多正文</w:t></w:r></w:p>
</w:body>
</w:document>
`;

const DOCX_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>
</w:styles>
`;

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

/** Minimal ZIP writer: enough for a DOCX test document. */
function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const data = new TextEncoder().encode(entry.data);
    const compressed = deflateRawSync(data, { level: 6 });
    const nameBytes = new TextEncoder().encode(entry.name);
    const localHeader = concatBytes([
      u32(0x04034B50), u16(20), u16(0), u16(8), u16(0), u16(0),
      u32(0), u32(compressed.length), u32(data.length), u16(nameBytes.length), u16(0)
    ]);
    const localRecord = concatBytes([localHeader, nameBytes, compressed]);
    localParts.push(localRecord);
    const cdHeader = concatBytes([
      u32(0x02014B50), u16(20), u16(20), u16(0), u16(8), u16(0), u16(0),
      u32(0), u32(compressed.length), u32(data.length),
      u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset)
    ]);
    centralParts.push(concatBytes([cdHeader, nameBytes]));
    offset += localRecord.length;
  }
  const localBytes = concatBytes(localParts);
  const centralBytes = concatBytes(centralParts);
  const eocd = concatBytes([
    u32(0x06054B50), u16(0), u16(0), u16(entries.length), u16(entries.length),
    u32(centralBytes.length), u32(localBytes.length), u16(0)
  ]);
  return concatBytes([localBytes, centralBytes, eocd]);
}

function docxBytes() {
  return buildZip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0"?><Types/>' },
    { name: 'word/document.xml', data: DOCX_DOCUMENT },
    { name: 'word/styles.xml', data: DOCX_STYLES }
  ]);
}

function rtfBytes() {
  return new TextEncoder().encode(RTF_SAMPLE);
}

// ---------------------------------------------------------------- helpers

/** The old path: sanitize the whole book in one pass. */
function sanitizeWholeBook(fragments) {
  return HtmlSanitizer.sanitizeBody(fragments.join(''));
}

function chapterTexts(book) {
  assert.ok(book.textModel, 'the book has a text model');
  return book.textModel.chapters.map((chapter) => chapter.text);
}

// ---------------------------------------------------------------- FB2

test('FB2 renders the same HTML as the whole book sanitizer', () => {
  const book = renderFB2(FB2_SAMPLE);
  const fragments = fb2Fragments(FB2_SAMPLE);
  assert.ok(fragments.length > 1, 'the book is sanitized in more than one piece');
  assert.equal(book.html, sanitizeWholeBook(fragments), 'the HTML is byte identical');
});

test('FB2 keeps the rendered HTML and the text model', () => {
  const book = renderFB2(FB2_SAMPLE);
  assert.equal(book.title, '测试书 & 样本');
  assert.equal(book.author, '张 三');
  assert.equal(
    book.html,
    '\n    <div class="fb2-book-title">书名</div>\n' +
    '    <section>\n' +
    '      <div class="fb2-title" id="fb2-h-0">第一章 开始</div>\n' +
    '      <p>第一段&amp;第二段。</p>\n' +
    '      <p>含有 &lt;与&gt; 的文字。</p>\n' +
    '      <p>emoji 😀 与中文。</p>\n' +
    '      <div class="fb2-empty"></div>\n' +
    '    </section>\n' +
    '    <section>\n' +
    '      <p>没有标题的章节，但有正文。</p>\n' +
    '    </section>\n' +
    '    <section>\n' +
    '    </section>\n' +
    '    <section>\n' +
    '      <div class="fb2-title" id="fb2-h-1">第二章</div>\n' +
    '      <p>更多正文。</p>\n' +
    '      <p class="fb2-subtitle">小标题</p>\n' +
    '      <div class="fb2-poem"><div class="fb2-stanza"><p class="fb2-verse">诗句一行</p></div></div>\n' +
    '    </section>\n' +
    '  '
  );
  assert.deepEqual(chapterTexts(book), [
    '第一章 开始\n\n第一段&第二段。\n含有 <与> 的文字。\nemoji 😀 与中文。',
    '没有标题的章节，但有正文。',
    '第二章\n\n更多正文。\n小标题\n诗句一行'
  ]);
  assert.equal(book.textModel.totalLength, 74);
});

test('the FB2 table of contents lines up with the text model', () => {
  const book = renderFB2(FB2_SAMPLE);
  assert.equal(
    book.chapters.length,
    book.textModel.chapters.length,
    'every text chapter has a table of contents entry'
  );
  assert.deepEqual(book.chapters.map((chapter) => chapter.title), [
    '第一章 开始',
    '没有标题的章节，但有正文。',
    '第二章'
  ]);
  assert.deepEqual(book.chapters.map((chapter) => chapter.anchorId), ['fb2-h-0', '', 'fb2-h-1']);
});

// ---------------------------------------------------------------- RTF

test('RTF renders the same HTML as the whole book sanitizer', () => {
  const book = renderRTF(rtfBytes());
  const fragments = rtfFragments(rtfBytes());
  assert.ok(fragments.length > 1, 'the book is sanitized in more than one piece');
  assert.equal(book.html, sanitizeWholeBook(fragments), 'the HTML is byte identical');
});

test('RTF keeps the rendered HTML and the text model', () => {
  const book = renderRTF(rtfBytes());
  assert.equal(
    book.html,
    '<p><em>Copyright</em></p>' +
    '<h2 id="rtf-h-1">第一章 开端</h2>' +
    '<p>第一段文字。</p>' +
    '<p><strong>粗体</strong>段落。</p>' +
    '<h2 id="rtf-h-2">第二章 继续</h2>' +
    '<p>第二段文字。</p>'
  );
  assert.deepEqual(chapterTexts(book), [
    'Copyright',
    '第一章 开端\n第一段文字。\n粗体段落。',
    '第二章 继续\n第二段文字。'
  ]);
  assert.equal(book.textModel.totalLength, 41);
});

test('the RTF table of contents lines up with the text model', () => {
  const book = renderRTF(rtfBytes());
  assert.equal(
    book.chapters.length,
    book.textModel.chapters.length,
    'every text chapter has a table of contents entry'
  );
  assert.deepEqual(book.chapters.map((chapter) => chapter.title), [
    'Copyright',
    '第一章 开端',
    '第二章 继续'
  ]);
  assert.deepEqual(book.chapters.map((chapter) => chapter.anchorId), ['', 'rtf-h-1', 'rtf-h-2']);
});

// ---------------------------------------------------------------- DOCX

test('DOCX renders the same HTML as the whole book sanitizer', () => {
  const book = renderDOCX(ZipArchive.open(docxBytes()));
  const fragments = docxFragments(ZipArchive.open(docxBytes()));
  assert.ok(fragments.length > 1, 'the book is sanitized in more than one piece');
  assert.equal(book.html, sanitizeWholeBook(fragments), 'the HTML is byte identical');
});

test('DOCX keeps the rendered HTML and the text model', () => {
  const book = renderDOCX(ZipArchive.open(docxBytes()));
  assert.equal(
    book.html,
    '<p>书名页</p>' +
    '<h1 id="docx-h-1">第一章 开端</h1>' +
    '<p>正文 &amp; 文字 &lt;here&gt; 😀</p>' +
    '<p>第二段<strong>（粗体）</strong></p>' +
    '<h2 id="docx-h-2">第二章 继续</h2>' +
    '<p>更多正文</p>'
  );
  assert.deepEqual(chapterTexts(book), [
    '书名页',
    '第一章 开端\n正文 & 文字 <here> 😀\n第二段（粗体）',
    '第二章 继续\n更多正文'
  ]);
  assert.equal(book.textModel.totalLength, 46);
});

test('the DOCX table of contents lines up with the text model', () => {
  const book = renderDOCX(ZipArchive.open(docxBytes()));
  assert.equal(
    book.chapters.length,
    book.textModel.chapters.length,
    'every text chapter has a table of contents entry'
  );
  assert.deepEqual(book.chapters.map((chapter) => chapter.title), [
    '书名页',
    '第一章 开端',
    '第二章 继续'
  ]);
  assert.deepEqual(book.chapters.map((chapter) => chapter.anchorId), ['', 'docx-h-1', 'docx-h-2']);
});

// ---------------------------------------------------------------- shared

test('the chunked sanitizer matches the whole book sanitizer for plain fragments', () => {
  const fragments = [
    '<p>第一段&amp;第二段。</p>',
    '<p>含有 &lt;与&gt; 的文字。</p>',
    '<p>emoji 😀 与中文。</p>',
    '<section><div class="fb2-title">标题</div><p>正文</p></section>'
  ];
  const chunked = fragments.map((fragment) => HtmlSanitizer.sanitizeBody(fragment)).join('');
  assert.equal(chunked, sanitizeWholeBook(fragments));
});

test('a book without chapters still renders', () => {
  const empty = renderFB2('<?xml version="1.0"?><FictionBook><body></body></FictionBook>');
  assert.equal(empty.error, 'FB2 文件中没有可显示的正文');
  assert.equal(empty.html, '');
  assert.equal(empty.chapters.length, 0);
  assert.equal(empty.textModel.chapters.length, 0);
});

// ---------------------------------------------------------------- broken books

const BROKEN_FB2_CASES = {
  'a nested section': `<?xml version="1.0"?><FictionBook><body>
<section><title>外层</title><p>外层正文</p>
  <section><title>内层</title><p>内层正文</p></section>
</section>
<section><title>后面</title><p>后面正文</p></section>
</body></FictionBook>`,
  'an unclosed paragraph': `<?xml version="1.0"?><FictionBook><body>
<section><title>一</title><p>没有闭合的段落
<section><title>二</title><p>第二章正文</p></section>
</body></FictionBook>`,
  'an unclosed section': `<?xml version="1.0"?><FictionBook><body>
<section><title>一</title><p>正文
<section><title>二</title><p>第二章正文</p></section>
</body></FictionBook>`,
  'an unclosed title': `<?xml version="1.0"?><FictionBook><body>
<section><title>没有闭合的标题<p>正文</p></section>
<section><title>二</title><p>第二章正文</p></section>
</body></FictionBook>`,
  'a table': `<?xml version="1.0"?><FictionBook><body>
<section><title>表格</title><table><tr><th>头</th><td>格</td></tr></table><p>表格后的正文</p></section>
</body></FictionBook>`,
  'entities and raw text': `<?xml version="1.0"?><FictionBook><body>
<section><title>&amp;&lt;&gt;&quot;</title><p>a &amp;amp; b &lt; c &gt; d</p><p><![CDATA[原始 <标签> & 符号]]></p></section>
</body></FictionBook>`,
  'text outside a section': `<?xml version="1.0"?><FictionBook><body>正文之外的文字<section><title>一</title><p>正文</p></section>尾部文字</body></FictionBook>`
};

test('a broken FB2 book renders exactly like the whole book sanitizer', () => {
  for (const [name, xml] of Object.entries(BROKEN_FB2_CASES)) {
    const book = renderFB2(xml);
    const fragments = fb2Fragments(xml);
    assert.equal(book.html, sanitizeWholeBook(fragments), 'the HTML is byte identical (' + name + ')');
    assert.equal(
      book.chapters.length,
      book.textModel.chapters.length,
      'the chapters line up with the text model (' + name + ')'
    );
  }
});

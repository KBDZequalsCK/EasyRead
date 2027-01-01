'use strict';

/**
 * Format-parser self test.
 *
 * Builds small synthetic books for every supported format, runs them through
 * electron/books.js, and checks that the rendered HTML and chapter table come
 * out right. Run with: node tools/selftest.js
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
process.env.APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-selftest-appdata-'));
const books = require(path.join(ROOT, 'electron', 'books.js'));

// ------------------------------------------------------------------ zip writer

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[i]) & 0xff];
  }
  return (crc ^ -1) >>> 0;
}

function writeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    chunks.push(local, name, data);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0, 8);
    dir.writeUInt16LE(0, 10);
    dir.writeUInt16LE(0, 12);
    dir.writeUInt16LE(0, 14);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt16LE(0, 30);
    dir.writeUInt16LE(0, 32);
    dir.writeUInt16LE(0, 34);
    dir.writeUInt16LE(0, 36);
    dir.writeUInt32LE(0, 38);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, name);

    offset += local.length + name.length + data.length;
  }

  const centralBuffer = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([Buffer.concat(chunks), centralBuffer, end]);
}

// ---------------------------------------------------------------- png builder

function makePng(width, height, rgb) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      raw[rowStart + 1 + x * 3] = rgb[0];
      raw[rowStart + 2 + x * 3] = rgb[1];
      raw[rowStart + 3 + x * 3] = rgb[2];
    }
  }

  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);
    const typeBuffer = Buffer.from(type, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
    return Buffer.concat([length, typeBuffer, data, crc]);
  };

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------- samples

function sampleEpub() {
  const container = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>测试之书</dc:title>
    <dc:creator>张三</dc:creator>
    <dc:language>zh-CN</dc:language>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="cover-img" href="images/cover.png" media-type="image/png"/>
    <item id="css" href="style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>`;

  const nav = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>目录</title></head>
<body><nav epub:type="toc"><ol>
  <li><a href="text/ch1.xhtml">第一章 初见</a></li>
  <li><a href="text/ch2.xhtml">第二章 再会</a></li>
</ol></nav></body></html>`;

  const ch1 = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>一</title>
<link rel="stylesheet" href="../style.css"/></head>
<body><h1 id="h1">第一章 初见</h1>
<p>这是<em>第一章</em>的正文。</p>
<p><img src="../images/pic.png" alt="插图"/></p>
</body></html>`;

  const ch2 = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>二</title></head>
<body><h1 id="h2">第二章 再会</h1>
<p>这是第二章的正文，链接回 <a href="ch1.xhtml#h1">第一章</a>。</p>
</body></html>`;

  const css = `body { color: #222; } h1 { color: #a33; }`;

  return writeZip([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: container },
    { name: 'OEBPS/content.opf', data: opf },
    { name: 'OEBPS/nav.xhtml', data: nav },
    { name: 'OEBPS/text/ch1.xhtml', data: ch1 },
    { name: 'OEBPS/text/ch2.xhtml', data: ch2 },
    { name: 'OEBPS/style.css', data: css },
    { name: 'OEBPS/images/pic.png', data: makePng(40, 30, [200, 60, 60]) },
    { name: 'OEBPS/images/cover.png', data: makePng(60, 80, [40, 90, 70]) },
  ]);
}

function sampleCbz() {
  return writeZip([
    { name: 'page-1.png', data: makePng(30, 44, [10, 20, 30]) },
    { name: 'page-2.png', data: makePng(30, 44, [40, 50, 60]) },
    { name: 'page-3.png', data: makePng(60, 30, [70, 80, 90]) },
    { name: 'page-4.png', data: makePng(30, 44, [100, 110, 120]) },
  ]);
}

function sampleDocx() {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo.png"/>
</Relationships>`;

  const styles = `<?xml version="1.0" encoding="UTF-8"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr>
  </w:style>
</w:styles>`;

  const document = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>第一章 标题</w:t></w:r></w:p>
    <w:p><w:r><w:t>普通段落，</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>加粗文字</w:t></w:r></w:p>
    <w:p><w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r></w:p>
    <w:tbl>
      <w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid>
      <w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>合并表头</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>单元格 A</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>右一</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>
            <w:tc><w:p><w:r><w:t>单元格 B</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

  return writeZip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: 'word/_rels/document.xml.rels', data: rels },
    { name: 'word/document.xml', data: document },
    { name: 'word/styles.xml', data: styles },
    { name: 'word/media/photo.png', data: makePng(20, 20, [90, 140, 90]) },
  ]);
}

function sampleFb2() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description>
    <title-info>
      <book-title>FB2 样书</book-title>
      <author><first-name>李</first-name><last-name>四</last-name></author>
    </title-info>
  </description>
  <body>
    <section>
      <title><p>第一章 序</p></title>
      <p>正文第一段，含<emphasis>斜体</emphasis>与<strong>粗体</strong>。</p>
      <image l:href="#pic"/>
      <section>
        <title><p>第一节 子章节</p></title>
        <p>子章节正文。</p>
      </section>
    </section>
    <section>
      <title><p>第二章 终</p></title>
      <p>结尾。</p>
    </section>
  </body>
  <binary id="pic" content-type="image/png">${makePng(16, 16, [120, 60, 200]).toString('base64')}</binary>
</FictionBook>`;
}

function sampleRtf() {
  return `{\\rtf1\\ansi\\ansicpg936\\deff0
{\\fonttbl{\\f0 Times New Roman;}}
\\f0\\fs24 \\'b5\\'da\\'d2\\'bb\\'d5\\'c2 \\'bf\\'aa\\'ca\\'bc\\par
\\'d5\\'fd\\'ce\\'c4\\'b5\\'c4\\'b5\\'da\\'d2\\'bb\\'b6\\'ce\\'a1\\'a3\\par
\\b \\'bc\\'d3\\'b4\\'d6\\'ce\\'c4\\'d7\\'d6\\b0 \\'c6\\'d5\\'cd\\'a8\\'ce\\'c4\\'d7\\'d6\\par
}`;
}

/** Minimal PalmDOC (uncompressed) MOBI 6 container with one image. */
function sampleMobi() {
  const text = `<html><body><p>第一章 开端</p><p>这是正文第一段。</p>
<mbp:pagebreak/>
<p>第二章 继续</p><p>这是正文第二段。</p><p><img recindex="00001" /></p>
</body></html>`;

  const title = 'MOBI 样书';
  const titleBytes = Buffer.from(title, 'utf8');

  const record0 = Buffer.alloc(256 + titleBytes.length);
  record0.writeUInt16BE(1, 0); // compression: none
  record0.writeUInt32BE(Buffer.byteLength(text), 4);
  record0.writeUInt16BE(1, 8); // text record count
  record0.writeUInt16BE(4096, 10);
  record0.writeUInt16BE(0, 12); // no encryption
  record0.write('MOBI', 16, 'latin1');
  record0.writeUInt32BE(232, 20); // header length
  record0.writeUInt32BE(2, 24); // mobi type: book
  record0.writeUInt32BE(65001, 28); // UTF-8
  record0.writeUInt32BE(6, 36); // file version
  record0.writeUInt32BE(256, 0x54); // full name offset
  record0.writeUInt32BE(titleBytes.length, 0x58);
  record0.writeUInt32BE(6, 0x68); // min version
  record0.writeUInt32BE(2, 0x6c); // first image record index
  record0.writeUInt32BE(0, 0x70);
  record0.writeUInt32BE(0, 0x74);
  record0.writeUInt32BE(0, 0x80); // no EXTH
  record0.writeUInt32BE(0, 0xc0);
  record0.writeUInt32BE(0, 0xc4);
  record0.writeUInt32BE(0xffffffff, 0xf8);
  record0.writeUInt32BE(0xffffffff, 0xfc);

  titleBytes.copy(record0, 256);
  const records = [record0, Buffer.from(text, 'utf8'), makePng(24, 32, [70, 110, 180])];

  const header = Buffer.alloc(78);
  header.write('TestMobi', 0, 'latin1');
  header.write('BOOK', 60, 'latin1');
  header.write('MOBI', 64, 'latin1');
  header.writeUInt16BE(records.length, 76);

  const list = Buffer.alloc(8 * records.length);
  let offset = 78 + 8 * records.length + 2;
  records.forEach((record, index) => {
    list.writeUInt32BE(offset, index * 8);
    list.writeUInt32BE(0, index * 8 + 4);
    offset += record.length;
  });

  return Buffer.concat([header, list, Buffer.alloc(2), ...records]);
}

// --------------------------------------------------------------------- checks

let failures = 0;
let checks = 0;

function check(name, condition, detail) {
  checks++;
  if (condition) {
    console.log('  ✓ ' + name);
  } else {
    failures++;
    console.log('  ✗ ' + name + (detail ? '  → ' + detail : ''));
  }
}

async function runFormat(label, filePath, expectations) {
  console.log('\n[' + label + ']');
  let result;
  try {
    result = await books.prepare(filePath, { publishedStyles: false });
  } catch (error) {
    failures++;
    console.log('  ✗ prepare threw: ' + (error && error.stack ? error.stack : error));
    return;
  }
  const indexPath = path.join(books.cacheRoot(), result.key, 'index.html');
  const html = fs.readFileSync(indexPath, 'utf8');

  check('renders index.html', html.length > 200, 'len=' + html.length);
  check('kind is ' + (expectations.kind || 'text'), result.kind === (expectations.kind || 'text'), result.kind);
  check('meta version matches CACHE_VERSION', result.version === books.CACHE_VERSION, result.version);

  for (const needle of expectations.contains || []) {
    check('contains ' + JSON.stringify(needle), html.includes(needle));
  }
  for (const needle of expectations.notContains || []) {
    check('does not contain ' + JSON.stringify(needle), !html.includes(needle));
  }
  if (expectations.bodyNotContains || expectations.bodyRegex || expectations.bodyNotRegex) {
    const body = html.slice(html.indexOf('<main'), html.lastIndexOf('</main>'));
    for (const needle of expectations.bodyNotContains || []) {
      check('body does not contain ' + JSON.stringify(needle), !body.includes(needle));
    }
    for (const item of expectations.bodyRegex || []) {
      check('body matches ' + item.label, item.re.test(body), body.slice(0, 400));
    }
    for (const item of expectations.bodyNotRegex || []) {
      check('body does not match ' + item.label, !item.re.test(body), body.slice(0, 400));
    }
  }
  if (expectations.minChapters !== undefined) {
    check(
      'chapters >= ' + expectations.minChapters + ' (got ' + result.chapters.length + ')',
      result.chapters.length >= expectations.minChapters
    );
  }
  if (expectations.chapterTitle) {
    check(
      'chapter titled ' + JSON.stringify(expectations.chapterTitle),
      result.chapters.some((chapter) => String(chapter.title).includes(expectations.chapterTitle)),
      result.chapters.map((c) => c.title).join(' | ')
    );
  }
  if (expectations.title) {
    check('metadata title is ' + JSON.stringify(expectations.title), result.title === expectations.title, result.title);
  }
  if (expectations.author) {
    check('metadata author is ' + JSON.stringify(expectations.author), result.author === expectations.author, result.author);
  }
  if (expectations.assets) {
    const walk = (dir) => {
      if (!fs.existsSync(dir)) return [];
      let out = [];
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) out = out.concat(walk(full));
        else if (!/^(index\.html|meta\.json|model\.json)$/.test(item.name)) out.push(full);
      }
      return out;
    };
    const files = walk(path.join(books.cacheRoot(), result.key));
    check('wrote ' + expectations.assets + ' assets (got ' + files.length + ')', files.length >= expectations.assets);
    for (const needle of expectations.referenced || []) {
      check('asset ' + needle + ' referenced', html.includes(needle));
    }
  }
  console.log('  → chapters: ' + result.chapters.length + ', cached: ' + result.cached);
  return result;
}

async function main() {
  const work = process.env.EASYREAD_SAMPLES || path.join(os.tmpdir(), 'easyread-selftest-' + Date.now());
  fs.mkdirSync(work, { recursive: true });

  const txtPath = path.join(work, '测试小说.txt');
  fs.writeFileSync(
    txtPath,
    ['第一章 开始', '这是第一段。', '', '第二段内容。', '', '第二章 继续', '继续的正文。', '', '第三章 结束', '完。'].join(
      '\n'
    ),
    'utf8'
  );

  const mdPath = path.join(work, '笔记.md');
  fs.writeFileSync(path.join(work, 'md-pic.png'), makePng(12, 12, [10, 120, 90]));
  fs.writeFileSync(
    mdPath,
    [
      '# 一级标题',
      '',
      '正文 **加粗** 和 *斜体* 以及 `代码`。',
      '',
      '![插图](md-pic.png)',
      '',
      '## 二级标题',
      '',
      '- 项目一',
      '- 项目二',
      '  - 嵌套项目',
      '',
      '> 引用文字',
      '',
      '| 列A | 列B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
      '```js',
      'console.log("hi");',
      '```',
      '',
      '- [x] 已完成',
      '- [ ] 未完成',
    ].join('\n'),
    'utf8'
  );

  const epubPath = path.join(work, '样书.epub');
  fs.writeFileSync(epubPath, sampleEpub());

  const cbzPath = path.join(work, '漫画.cbz');
  fs.writeFileSync(cbzPath, sampleCbz());

  const docxPath = path.join(work, '文档.docx');
  fs.writeFileSync(docxPath, sampleDocx());

  const fb2Path = path.join(work, '样书.fb2');
  fs.writeFileSync(fb2Path, sampleFb2(), 'utf8');

  const rtfPath = path.join(work, '样书.rtf');
  fs.writeFileSync(rtfPath, sampleRtf(), 'latin1');

  const mobiPath = path.join(work, '样书.mobi');
  fs.writeFileSync(mobiPath, sampleMobi());

  const txtResult = await runFormat('TXT', txtPath, {
    minChapters: 3,
    chapterTitle: '第一章',
    contains: ['txt-chapter', '第一章 开始', '这是第一段', '<h2 class="ch-heading">第一章 开始</h2>'],
    bodyRegex: [
      {
        label: 'TXT heading <h2> separated from first body <p> in section#txt-h-0',
        re: /<section class="txt-chapter" id="txt-h-0"><h2 class="ch-heading">第一章 开始<\/h2>\n<p>这是第一段。<\/p>/,
      },
    ],
    bodyNotContains: ['<script', '第一章 开始<br'],
    title: '测试小说',
  });

  await runFormat('Markdown', mdPath, {
    minChapters: 2,
    chapterTitle: '一级标题',
    contains: [
      '<h1',
      '<strong>加粗</strong>',
      '<em>斜体</em>',
      '<code>代码</code>',
      'table-wrap',
      'language-js',
      'task-list-item',
      '<ul class="task-list">',
      '<span class="task-checkbox" aria-hidden="true">☑</span>',
      '<span class="task-checkbox" aria-hidden="true">☐</span>',
    ],
    bodyNotContains: ['<input', '<script'],
    assets: 1,
    referenced: ['assets/md-0.png'],
  });

  await runFormat('EPUB', epubPath, {
    title: '测试之书',
    author: '张三',
    contains: ['epub-chapter', '第一章 初见', '第二章 再会', 'src="assets/epub-', 'id="c0-h1"', 'href="#c0-h1"'],
    notContains: ['href="ch1.xhtml#h1"', 'href="#h1"'],
    bodyNotContains: ['<script'],
    assets: 2,
    referenced: ['assets/epub-'],
  });

  await runFormat('CBZ', cbzPath, {
    kind: 'comic',
    minChapters: 4,
    contains: ['__COMIC_PAGES', '/zip/'],
  });

  await runFormat('DOCX', docxPath, {
    minChapters: 1,
    chapterTitle: '第一章',
    contains: ['<strong>加粗文字</strong>', 'docx-image', '单元格 A', '单元格 B', '<table style="border-collapse:collapse">'],
    bodyRegex: [
      { label: 'DOCX gridSpan renders td colspan="2" with <p>', re: /<td[^>]*colspan="2"[^>]*><p>合并表头<\/p><\/td>/ },
      { label: 'DOCX vMerge renders td rowspan="2" with <p>', re: /<td[^>]*rowspan="2"[^>]*><p>单元格 A<\/p><\/td>/ },
    ],
    assets: 1,
    referenced: ['assets/docx-1.png'],
  });

  await runFormat('FB2', fb2Path, {
    title: 'FB2 样书',
    author: '李 四',
    minChapters: 3,
    contains: ['fb2-title ch-heading', 'src="assets/fb2-pic.png"'],
    assets: 1,
    referenced: ['assets/fb2-pic.png'],
  });

  await runFormat('RTF', rtfPath, {
    minChapters: 1,
    chapterTitle: '第一章',
    contains: ['rtf-h-', '正文的第一段', '<strong>加粗文字</strong>', '普通文字'],
    bodyNotRegex: [
      { label: 'RTF non-bold text not swallowed by <strong>', re: /<strong>[^<]*普通文字/ },
    ],
  });

  await runFormat('MOBI', mobiPath, {
    title: 'MOBI 样书',
    minChapters: 2,
    contains: ['mobi-chapter', '第一章 开端', '第二章 继续', 'src="assets/mobi-'],
    assets: 1,
    referenced: ['assets/mobi-'],
  });

  // Core-specific integration: model.json chapters, publisher CSS, covers and assets on disk.
  console.log('\n[core integration]');
  const txtDir = path.join(books.cacheRoot(), txtResult.key);
  const txtModel = JSON.parse(fs.readFileSync(path.join(txtDir, 'model.json'), 'utf8'));
  check('model.json slices TXT into chapter-aligned models from core anchors',
    txtModel.cacheVersion === books.CACHE_VERSION && books.CACHE_VERSION === 11 &&
    txtModel.chapters.length >= 3 && txtModel.totalLength > 0 &&
    /^第一章 开始\n+这是第一段。/.test(txtModel.chapters[0].text) &&
    txtModel.chapters.some((c) => /^第二章 继续\n+继续的正文。/.test(c.text)),
    JSON.stringify({ chapters: txtModel.chapters.map((c) => c.text), totalLength: txtModel.totalLength }));

  const stdEpubHtml = fs.readFileSync(path.join(books.cacheRoot(), (await books.prepare(epubPath, { publishedStyles: false })).key, 'index.html'), 'utf8');
  check('standard EPUB mode omits publisher CSS', !stdEpubHtml.includes('color: #a33'));
  const pubEpub = await books.prepare(epubPath, { publishedStyles: true });
  const pubEpubHtml = fs.readFileSync(path.join(books.cacheRoot(), pubEpub.key, 'index.html'), 'utf8');
  check('publishedStyles EPUB mode inlines core publisher CSS', pubEpubHtml.includes('color: #a33'));
  const epubCover = await books.coverFor(epubPath);
  check('coverFor extracts EPUB cover via core coverPath', Buffer.isBuffer(epubCover) && epubCover.length > 64,
    epubCover && epubCover.length);

  // Text covers: the opening line of prose, never a chapter heading.
  console.log('\n[excerpts]');
  const excerptCases = [
    [txtPath, '测试小说', '这是第一段。'],
    [mdPath, '笔记', '正文 加粗 和 斜体 以及 代码。'],
  ];
  for (const [file, title, expected] of excerptCases) {
    const line = await books.excerptFor(file, { title });
    check('excerpt for ' + path.basename(file), line === expected, JSON.stringify(line));
  }
  const headingExcerpt = await books.excerptFor(txtPath, { title: '测试小说' });
  check('excerpt skips the chapter heading', !/^第.+章/.test(headingExcerpt), headingExcerpt);

  console.log('\n' + (failures ? '✗ ' + failures + ' failures' : '✓ all checks passed') + ' (' + checks + ' checks)');
  console.log('samples: ' + work);
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

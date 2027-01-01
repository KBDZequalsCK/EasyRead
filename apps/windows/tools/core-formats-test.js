'use strict';

/**
 * Positive checks for the unified core rendering behaviors on Windows:
 * DOCX tables (colspan/rowspan + text model), TXT chapter sections/headings and
 * cache rebuild, Markdown task checkboxes / https images / inline HTML rules,
 * and RTF multi-codepage decoding with real bold spans through books.prepare().
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-core-formats-'));
const previousAppData = process.env.APPDATA;
process.env.APPDATA = path.join(tempRoot, 'appdata');

const books = require(path.join(ROOT, 'electron', 'books.js'));
const core = require(path.join(ROOT, 'electron', 'shared-core.cjs'));
const { textModelFor } = require(path.join(ROOT, 'electron', 'text-model'));
const { writeZip, makePng } = require(path.join(__dirname, 'test-fixtures.js'));

let checks = 0;
let failures = 0;

function check(name, ok, detail) {
  checks++;
  if (ok) {
    console.log('  ✓ ' + name);
  } else {
    failures++;
    console.log('  ✗ ' + name + (detail !== undefined ? '  → ' + JSON.stringify(detail) : ''));
  }
}

function bodyOf(filePath) {
  const html = fs.readFileSync(filePath, 'utf8');
  return html.slice(html.indexOf('<main'), html.lastIndexOf('</main>'));
}

function pagePathFor(prepared) {
  return path.join(books.cacheRoot(), prepared.key, 'index.html');
}

function sampleTableDocx() {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const document = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>第一章 表格</w:t></w:r></w:p>
    <w:tbl>
      <w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid>
      <w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>合并表头</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>纵跨两行</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>右一</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>
            <w:tc><w:p><w:r><w:t>右二</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
  </w:body>
</w:document>`;
  return writeZip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: 'word/document.xml', data: document },
  ]);
}

async function testVersionsAndTxtCache() {
  console.log('\n[versions, TXT structure and cache rebuild]');
  check('CORE_PARSER_VERSION is 2027.01.01.1', core.CORE_PARSER_VERSION === '2027.01.01.1', core.CORE_PARSER_VERSION);
  check('Windows books CACHE_VERSION bumped to 11', books.CACHE_VERSION === 11, books.CACHE_VERSION);

  const txtPath = path.join(tempRoot, 'chaptered.txt');
  fs.writeFileSync(
    txtPath,
    [
      '序言开头正文，不带章节标题。',
      '',
      '第一章 开始',
      '这是第一段。',
      '',
      '第二段内容。',
      '',
      '第二章 继续',
      '继续的正文。',
    ].join('\n'),
    'utf8'
  );

  const first = await books.prepare(txtPath, {});
  const html = fs.readFileSync(pagePathFor(first), 'utf8');
  const body = bodyOf(pagePathFor(first));
  const sections = body.match(/<section class="txt-chapter"[^>]*>[\s\S]*?<\/section>/g) || [];
  check('TXT renders section.txt-chapter with preface in <p> and no <h2>',
    sections.length === 3 && /^<section class="txt-chapter" id="txt-h-0"><p>序言开头正文，不带章节标题。<\/p><\/section>$/.test(sections[0]),
    sections[0]);
  check('TXT chapter heading is its own <h2 class="ch-heading"> separated from body <p>',
    sections[1] && sections[1].indexOf('<section class="txt-chapter" id="txt-h-1"><h2 class="ch-heading">第一章 开始</h2>\n<p>这是第一段。</p>') === 0 &&
    sections[2] && sections[2].indexOf('<section class="txt-chapter" id="txt-h-2"><h2 class="ch-heading">第二章 继续</h2>\n<p>继续的正文。</p>') === 0,
    sections);

  const modelPath = path.join(books.cacheRoot(), first.key, 'model.json');
  const modelRecord = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
  check('TXT model.json written with cacheVersion 11 and section-aligned slices',
    modelRecord.cacheVersion === 11 && modelRecord.totalLength > 0 &&
    modelRecord.chapters.some((c) => /^第一章 开始\n+这是第一段。/.test(c.text)) &&
    modelRecord.chapters.some((c) => /^第二章 继续\n+继续的正文。/.test(c.text)),
    modelRecord);

  const warm = await books.prepare(txtPath, {});
  check('second prepare hits warm cache at version 11', warm.cached === true && warm.key === first.key);

  const metaPath = path.join(books.cacheRoot(), first.key, 'meta.json');
  const staleMeta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  fs.writeFileSync(metaPath, JSON.stringify(Object.assign({}, staleMeta, { version: 10 })), 'utf8');
  fs.writeFileSync(pagePathFor(first), 'STALE_V10_HTML', 'utf8');
  fs.writeFileSync(modelPath, '{"stale":true}', 'utf8');

  const rebuilt = await books.prepare(txtPath, {});
  const rebuiltHtml = fs.readFileSync(pagePathFor(rebuilt), 'utf8');
  const rebuiltModel = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
  check('stale v10 meta/index/model cache is fully rebuilt with new TXT markup and model.json',
    rebuilt.cached === false && rebuilt.version === 11 &&
    !rebuiltHtml.includes('STALE_V10_HTML') &&
    rebuiltHtml.includes('<h2 class="ch-heading">第一章 开始</h2>') &&
    rebuiltModel.cacheVersion === 11 && rebuiltModel.totalLength > 0 &&
    rebuiltModel.chapters.length === modelRecord.chapters.length,
    { cached: rebuilt.cached, version: rebuilt.version, cacheVersion: rebuiltModel.cacheVersion });
  check('rebuilt TXT keeps all three chapter sections', rebuiltHtml.includes('id="txt-h-2"'));
}

async function testDocxTableAndTextModel() {
  console.log('\n[DOCX colspan/rowspan table and text model]');
  const docxPath = path.join(tempRoot, 'merged-table.docx');
  fs.writeFileSync(docxPath, sampleTableDocx());
  const prepared = await books.prepare(docxPath, {});
  const body = bodyOf(pagePathFor(prepared));

  check('DOCX renders real <table style="border-collapse:collapse"> with <tr> and <td>',
    body.includes('<table style="border-collapse:collapse">') && body.includes('<tr>') && body.includes('<td'));
  check('DOCX gridSpan renders colspan="2" cell with inner <p>',
    /<td[^>]*colspan="2"[^>]*><p>合并表头<\/p><\/td>/.test(body), body);
  check('DOCX vMerge renders single rowspan="2" cell and omits merged-away cell',
    /<td[^>]*rowspan="2"[^>]*><p>纵跨两行<\/p><\/td>/.test(body) && body.includes('<p>右二</p>'), body);

  const model = await textModelFor({ path: docxPath, format: 'DOCX' });
  const modelText = model ? model.chapters.map((c) => c.text).join('') : '';
  check('DOCX table cell text enters Windows sync text model',
    !!model && model.totalLength > 0 &&
    ['合并表头', '纵跨两行', '右一', '右二'].every((t) => modelText.includes(t)),
    modelText);
}

async function testMarkdownBehavior() {
  console.log('\n[Markdown task checkbox, https/http images and inline HTML rules]');
  const png = makePng(10, 10, [30, 160, 90]);
  const pngPath = path.join(tempRoot, 'local-pic.png');
  fs.writeFileSync(pngPath, png);
  const mdPath = path.join(tempRoot, 'features.md');
  fs.writeFileSync(
    mdPath,
    [
      '# 功能覆盖',
      '',
      '- [x] 已完成项',
      '- [ ] 未完成项',
      '',
      '![本地](local-pic.png) ![远程https](https://cdn.example.com/pic.png) ![外部http](http://tracker.example/pic.png)',
      '',
      '<u>下划线</u><sub>下标</sub> 第一行<br>第二行 1 < 2',
      '',
      '`<script>`',
      '',
      '<script>window.__mdPwned=1</script>',
      '',
    ].join('\n'),
    'utf8'
  );

  const calls = [];
  const opts = new core.RenderDispatchOptions();
  opts.imageLoader = (source) => {
    calls.push(source);
    return source === 'local-pic.png' ? new Uint8Array(png) : null;
  };
  const direct = core.renderBookBytes('MD', new Uint8Array(fs.readFileSync(mdPath)), opts);
  check('MD task list renders span.task-checkbox (☑/☐) without <input>',
    direct.html.includes('<ul class="task-list">') &&
    direct.html.includes('<li class="task-list-item"><span class="task-checkbox" aria-hidden="true">☑</span> 已完成项</li>') &&
    direct.html.includes('<li class="task-list-item"><span class="task-checkbox" aria-hidden="true">☐</span> 未完成项</li>') &&
    !direct.html.includes('<input'),
    direct.html.slice(0, 300));

  check('MD imageLoader is only called for local relative images, never for http(s) URLs',
    calls.includes('local-pic.png') && calls.every((src) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src)),
    calls);

  const urlCases = [
    '![ok](https://cdn.example.com/a.png)',
    '![no](http://tracker.example/a.png)',
    '![loop1](http://127.0.0.1:8765/a.png)',
    '![loop2](http://localhost/a.png)',
    '![spoof](http://127.0.0.1.evil.com/a.png)',
    '![rel](//cdn.example.com/a.png)',
    '![svg](data:image/svg+xml;base64,PHN2Zz4=)',
  ].join(' ');
  const urlRender = core.renderBookBytes('MD', new TextEncoder().encode(urlCases), opts).html;
  check('MD keeps https and loopback http image src, strips external http / spoofed loopback / // / svg data',
    urlRender.includes('src="https://cdn.example.com/a.png"') &&
    urlRender.includes('src="http://127.0.0.1:8765/a.png"') &&
    urlRender.includes('src="http://localhost/a.png"') &&
    !urlRender.includes('tracker.example') &&
    !urlRender.includes('127.0.0.1.evil.com') &&
    !urlRender.includes('src="//') &&
    !urlRender.includes('data:image/svg'),
    urlRender);

  check('MD strips <script> tag and its content while escaping code-span `<script>` and keeping inline HTML',
    !/<script/i.test(direct.html) && !direct.html.includes('__mdPwned') &&
    direct.html.includes('<code>&lt;script&gt;</code>') &&
    direct.html.includes('<u>下划线</u><sub>下标</sub>') &&
    /<br\s*\/?>/.test(direct.html) && direct.html.includes('1 &lt; 2'),
    direct.html);

  const securityMd = core.renderBookBytes(
    'MD',
    new TextEncoder().encode('[js](javascript:alert(1)) <span onclick="window.x=1">点</span> <iframe src="https://evil.example"></iframe>'),
    new core.RenderDispatchOptions()
  ).html;
  check('MD still strips javascript: links, on* handlers and iframe embeds',
    !/javascript:|onclick|__|window\.x|<iframe|evil\.example/i.test(securityMd), securityMd);

  const prepared = await books.prepare(mdPath, {});
  const body = bodyOf(pagePathFor(prepared));
  const outDir = path.join(books.cacheRoot(), prepared.key);
  const localAsset = fs.readdirSync(path.join(outDir, 'assets')).filter((n) => /^md-\d+\.png$/.test(n));
  check('books.prepare writes local MD image into cache assets and keeps remote https image in body',
    localAsset.length === 1 && body.includes('src="assets/' + localAsset[0] + '"') &&
    fs.statSync(path.join(outDir, 'assets', localAsset[0])).size === png.length &&
    body.includes('src="https://cdn.example.com/pic.png"') && !body.includes('http://tracker.example'),
    { localAsset, body });
}

async function testRtfCodePages() {
  console.log('\n[RTF code pages and <strong> bold preservation through books.prepare]');
  check('books.js injects Node TextDecoder-based TextCodec.externalDecoder',
    typeof core.TextCodec.externalDecoder === 'function');

  const cases = [
    { cp: 936, bold: '中文粗体', normal: '普通段落', boldHex: "\\'d6\\'d0\\'ce\\'c4\\'b4\\'d6\\'cc\\'e5", normalHex: "\\'c6\\'d5\\'cd\\'a8\\'b6\\'ce\\'c2\\'e4" },
    { cp: 932, bold: '日本語', normal: 'ひらがな', boldHex: "\\'93\\'fa\\'96\\'7b\\'8c\\'ea", normalHex: "\\'82\\'d0\\'82\\'e7\\'82\\'aa\\'82\\'c8" },
    { cp: 949, bold: '한국어', normal: '가나다라', boldHex: "\\'c7\\'d1\\'b1\\'b9\\'be\\'ee", normalHex: "\\'b0\\'a1\\'b3\\'aa\\'b4\\'d9\\'b6\\'f3" },
    { cp: 1251, bold: 'Привет', normal: 'Мир', boldHex: "\\'cf\\'f0\\'e8\\'e2\\'e5\\'f2", normalHex: "\\'cc\\'e8\\'f0" },
  ];

  for (const item of cases) {
    const rtf = `{\\rtf1\\ansi\\ansicpg${item.cp}\\deff0\n\\b ${item.boldHex}\\b0 ${item.normalHex}\\par\n}`;
    const filePath = path.join(tempRoot, `cp-${item.cp}.rtf`);
    fs.writeFileSync(filePath, Buffer.from(rtf, 'latin1'));
    const prepared = await books.prepare(filePath, {});
    const body = bodyOf(pagePathFor(prepared));
    const expected = `<p><strong>${item.bold}</strong>${item.normal}</p>`;
    check(`RTF ansicpg ${item.cp} decodes ${item.bold}/${item.normal} via externalDecoder and wraps bold in <strong>`,
      body.includes(expected) && !body.includes('\uFFFD'), body);
  }
}

(async () => {
  try {
    await testVersionsAndTxtCache();
    await testDocxTableAndTextModel();
    await testMarkdownBehavior();
    await testRtfCodePages();
  } catch (error) {
    failures++;
    console.error(error && error.stack ? error.stack : error);
  } finally {
    if (previousAppData === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = previousAppData;
    fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
  console.log(`\ncore formats tests: ${checks} checks, ${failures} failed`);
  process.exit(failures ? 1 : 0);
})();

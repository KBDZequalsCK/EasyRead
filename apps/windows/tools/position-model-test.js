'use strict';

/**
 * Tests for text-model.js: chapter slicing must match pager.js buildTextIndex()
 * text and offsets so the sync model and the reader measure characters the same way.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-position-model-'));
const { modelFromPageHTML, textModelFor } = require('../electron/text-model');
const positionRules = require('./shared-rules/position-rules');

let checks = 0;
let failures = 0;
function check(name, ok, detail) {
  checks++;
  if (ok) return;
  failures++;
  console.error('FAIL: ' + name + (detail !== undefined ? ' -> ' + JSON.stringify(detail) : ''));
}

async function main() {
  const html = `<!doctype html><html><body>
  <div id="page"><p id="ch-0">第一句</p><p id="ch-1">第二行<br>第三行<script>ignore()</script><style>.a{}</style></p><section id="ch-2"><p>末段</p></section></div>
  </body></html>`;
  const chapters = [{ anchor: 'ch-0' }, { anchor: 'ch-1' }, { anchor: 'ch-2' }];
  const model = await modelFromPageHTML(html, chapters);

  const expectedText = '第一句\n第二行\n第三行\n末段\n\n';
  check('model totalLength equals pager buildTextIndex length', model.totalLength === expectedText.length, model);
  check('chapter slices partition the text without gaps', model.chapters.map((c) => c.text).join('') === expectedText);
  check('chapter 0 slice matches its boundaries', model.chapters[0].text === '第一句\n' && model.chapters[0].start === 0 && model.chapters[0].length === 4);
  check('chapter 1 slice includes br newline and excludes script/style', model.chapters[1].text === '第二行\n第三行\n' && model.chapters[1].start === 4 && model.chapters[1].length === 8);
  check('chapter 2 slice matches its boundaries', model.chapters[2].text === '末段\n\n' && model.chapters[2].start === 12 && model.chapters[2].length === 4);

  const nestedHtml = '<div id="page"><section id="sec-0"><p>前文</p></section><section id="sec-1"><h2 id="frag-a">小节</h2><p>小节正文</p></section></div>';
  const loose = await modelFromPageHTML(nestedHtml, [
    { anchor: 'missing-anchor' },
    { anchor: 'sec-1::frag-a' },
    { anchor: 'sec-0' },
    { anchor: '' },
  ]);
  const fragOffset = loose.totalLength - '小节\n小节正文\n\n'.length;
  check('section::id anchor resolves to inner heading and unknown/out-of-order anchors are skipped',
    loose.chapters.length === 2 && loose.chapters[0].start === 0 && loose.chapters[1].start === fragOffset && loose.chapters[1].text === '小节\n小节正文\n\n',
    loose);

  const empty = await modelFromPageHTML('<div id="page"></div>', chapters);
  check('empty page produces an empty model', empty.totalLength === 0 && empty.chapters.length === 0);

  const epubLikeHtml = '<div id="page"><section class="epub-chapter" id="epub-h-0"><h1 id="c0-h1">第一章</h1><p>章一正文</p><h2 id="c0-sec1">第一节</h2><p>节正文</p></section><section class="epub-chapter" id="epub-h-1"><h1 id="c1-part">第二章</h1><p>章二正文</p></section></div>';
  const epubModel = await modelFromPageHTML(epubLikeHtml, [
    { anchor: 'epub-h-0' },
    { anchor: 'c0-sec1' },
    { anchor: 'c1-part' },
  ]);
  check('EPUB prefixed cK-* inner anchors slice model at exact target element offsets',
    epubModel.chapters.length === 3 &&
    epubModel.chapters[0].text.indexOf('章一正文') >= 0 && epubModel.chapters[0].text.indexOf('第一节') < 0 &&
    epubModel.chapters[1].text.indexOf('第一节') === 0 &&
    epubModel.chapters[2].text.indexOf('第二章') === 0,
    epubModel);

  const txtPath = path.join(process.env.APPDATA, 'sample.txt');
  const head0 = '第一章 起笔';
  const head1 = '第二章 转折';
  const body0 = '第一章的正文句子。'.repeat(60);
  const body1 = '第二章的正文句子，明显短一些。'.repeat(5);
  fs.writeFileSync(txtPath, `${head0}\n${body0}\n\n${head1}\n${body1}\n`, 'utf8');
  const realModel = await textModelFor({ path: txtPath, format: 'TXT' });
  check('textModelFor renders a real TXT file into a multi-chapter model',
    realModel !== null && realModel.chapters.length >= 2 && realModel.totalLength > 0);
  if (realModel && realModel.chapters.length >= 2) {
    const ch1 = realModel.chapters[1];
    check('chapter 1 text begins with its heading line', ch1.text.startsWith(head1), ch1.text.slice(0, 20));
    const localFraction = (ch1.start + 5) / realModel.totalLength;
    const payload = positionRules.positionPayload({
      format: 'TXT',
      pageCount: 0,
      progress: localFraction,
      locatorText: '',
      locatorProgress: -1,
      shownPercent: -1,
    }, realModel);
    check('local character fraction maps into chapter 1 with a chapter-weighted percent',
      payload !== null && payload.readChapter === 1 && Math.abs(payload.percent - localFraction * 100) > 5,
      payload);
  }
}

main()
  .then(() => {
    console.log(`position model tests: ${checks} checks, ${failures} failed`);
    process.exitCode = failures ? 1 : 0;
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });

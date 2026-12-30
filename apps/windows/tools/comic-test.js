'use strict';

/* Focused browser checks for the zero-based CBZ image position model. */
const http = require('http');
const { dumpDom } = require('./chromium');

const PORT = 45261;
const HOST = `http://127.0.0.1:${PORT}`;
const MIXED = [
  { w: 800, h: 1200 },
  { w: 800, h: 1200 },
  { w: 1400, h: 900 },
  { w: 800, h: 1200 },
  { w: 1400, h: 900 },
  { w: 800, h: 1200 },
];

const TEST_SCRIPT = String.raw`
(function () {
  var lines = [];
  var params = new URLSearchParams(location.search);
  var hundred = params.get('count') === '100';
  function check(name, ok, detail) {
    lines.push((ok ? 'PASS' : 'FAIL') + ' :: ' + name + (detail ? ' :: ' + detail : ''));
  }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function near(a, b) { return Math.abs(a - b) < 0.000001; }
  function nearPixel(a, b) { return Math.abs(a - b) <= 1; }

  async function mixed() {
    var api = window.easyread;
    var messages = window.__messages;
    check('comic API is installed', !!api);
    if (!api) return;

    var initial = api.getProgress();
    check('spread starts at image zero', initial.imageIndex === 0 && initial.page === 1 && initial.pages === 5, JSON.stringify(initial));
    check('mixed pages form dynamic groups', JSON.stringify(api.metrics().groups) === '[[0,1],[2],[3],[4],[5]]', JSON.stringify(api.metrics().groups));

    check('zero-based anchor succeeds', api.goToAnchor('cbz-page-1') === true);
    var info = api.getProgress();
    check('anchor keeps exact image in spread', info.imageIndex === 1 && info.page === 1, JSON.stringify(info));
    check('spread label uses image numbers', info.label === '1–2 / 6', info.label);
    check('fraction is canonical across spread groups', near(info.fraction, 1 / 5), String(info.fraction));

    api.next();
    check('spread next enters a landscape singleton', api.getProgress().imageIndex === 2 && api.getProgress().page === 2);
    api.next();
    check('spread next reaches following portrait', api.getProgress().imageIndex === 3 && api.getProgress().page === 3);
    api.next();
    api.next();
    check('spread reaches final singleton', api.getProgress().imageIndex === 5 && api.getProgress().page === 5, JSON.stringify(api.getProgress()));
    api.next();
    check('spread next clamps at final image', api.getProgress().imageIndex === 5);
    api.prev();
    check('spread previous maps through groups', api.getProgress().imageIndex === 4);

    api.goToPage(1, true);
    check('spread goToPage maps group to first image', api.getProgress().imageIndex === 0);
    api.goToPage(99, true);
    check('spread goToPage clamps to last group', api.getProgress().imageIndex === 5);

    api.setMode('horizontal');
    info = api.getProgress();
    check('mode change preserves image index', info.imageIndex === 5 && info.page === 6 && info.pages === 6, JSON.stringify(info));
    api.prev();
    check('horizontal previous uses image index directly', api.getProgress().imageIndex === 4 && api.getProgress().page === 5);
    api.next();
    check('horizontal next uses image index directly', api.getProgress().imageIndex === 5);
    api.goToFraction(0, true);
    check('fraction zero restores first image', api.getProgress().imageIndex === 0);
    api.goToFraction(1, true);
    check('fraction one restores last image', api.getProgress().imageIndex === 5 && api.getProgress().fraction === 1);
    api.goToFraction(0.5, true);
    check('fraction uses image count not group count', api.getProgress().imageIndex === 3);

    api.setMode('scroll');
    info = api.getProgress();
    var stage = document.getElementById('stage');
    var target = document.querySelector('.comic-page[data-index="3"]');
    check('scroll mode preserves image index', info.imageIndex === 3 && info.page === 4 && info.pages === 6);
    check('scroll restores exact target offsetTop', nearPixel(stage.scrollTop, target.offsetTop), stage.scrollTop + ' vs ' + target.offsetTop);
    check('known dimensions create width/height placeholder', target.style.width === '100%' && /px$/.test(target.style.height), target.style.width + ' ' + target.style.height);
    check('known dimensions create aspect ratio', target.style.aspectRatio === '800 / 1200', target.style.aspectRatio);
    target.querySelector('img').dispatchEvent(new Event('load'));
    await sleep(360);
    check('image load does not change image index', api.getProgress().imageIndex === 3);

    api.goToFraction(1, true);
    window.dispatchEvent(new Event('resize'));
    await sleep(360);
    target = document.querySelector('.comic-page[data-index="5"]');
    check('resize preserves last image index', api.getProgress().imageIndex === 5);
    check('resize restores last image offsetTop', nearPixel(stage.scrollTop, target.offsetTop), stage.scrollTop + ' vs ' + target.offsetTop);

    api.setMode('horizontal');
    api.goToFraction(0, true);
    await sleep(320);
    messages.length = 0;
    api.hold(true);
    api.next();
    api.setMode('scroll');
    api.prev();
    api.relayout();
    await sleep(380);
    check('hold suppresses progress and indicator messages', messages.length === 0, JSON.stringify(messages));
    check('hold still permits navigation state changes', api.getProgress().imageIndex === 0 && api.getProgress().pages === 6);
    api.hold(false);
    check('releasing hold emits only current indicator', messages.length === 1 && messages[0].type === 'easyread:indicator', JSON.stringify(messages));
  }

  async function lastPage() {
    var api = window.easyread;
    api.setMode('horizontal');
    for (var i = 0; i < 105; i++) api.next();
    var info = api.getProgress();
    check('100 portrait pages reach image 99', info.imageIndex === 99 && info.page === 100 && info.pages === 100, JSON.stringify(info));
    check('100th page has fraction and label at end', info.fraction === 1 && info.label === '100 / 100', info.label);
    api.next();
    check('100th page never advances past end', api.getProgress().imageIndex === 99);

    api.setMode('scroll');
    api.goToFraction(1, true);
    var target = document.querySelector('.comic-page[data-index="99"]');
    check('100-page scroll restores last placeholder', api.getProgress().imageIndex === 99 && nearPixel(document.getElementById('stage').scrollTop, target.offsetTop));

    api.setMode('spread');
    api.goToFraction(1, true);
    info = api.getProgress();
    check('100-page spread restores final pair', info.imageIndex === 99 && info.page === 50 && info.pages === 50 && info.label === '99–100 / 100', JSON.stringify(info));
  }

  Promise.resolve(hundred ? lastPage() : mixed()).catch(function (error) {
    check('test completed without exception', false, String(error && error.stack || error));
  }).then(function () {
    var output = document.createElement('pre');
    output.id = 'comic-results';
    output.textContent = '\n===RESULTS===\n' + lines.join('\n') + '\n===END===';
    document.body.appendChild(output);
  });
})();
`;

function pageFor(options) {
  const source = options.hundred ? Array.from({ length: 100 }, () => ({ w: 800, h: 1200 })) : MIXED;
  const pages = source.map((item, index) => ({ src: `/pixel.png?${index}`, w: item.w, h: item.h }));
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/shell.css"></head>
<body data-kind="comic"><div id="frame"><div id="stage"><div id="flow"></div></div></div>
<script>window.__COMIC_PAGES=${JSON.stringify(pages)};window.__messages=[];window.__erPost=function(type,payload){window.__messages.push(Object.assign({type:type},payload));};</script>
<script src="/comic-viewer.js"></script><script src="/test.js"></script></body></html>`;
}

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const server = http.createServer((request, response) => {
  const url = new URL(request.url, HOST);
  if (url.pathname === '/test') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(pageFor({ hundred: url.searchParams.get('count') === '100' }));
  } else if (url.pathname === '/test.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' });
    response.end(TEST_SCRIPT);
  } else if (url.pathname === '/comic-viewer.js' || url.pathname === '/shell.css') {
    const file = url.pathname === '/shell.css' ? 'shell.css' : 'comic-viewer.js';
    response.writeHead(200, { 'content-type': file.endsWith('.css') ? 'text/css' : 'text/javascript' });
    response.end(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'reader', file)));
  } else if (url.pathname === '/pixel.png') {
    response.writeHead(200, { 'content-type': 'image/png' });
    response.end(PIXEL);
  } else {
    response.writeHead(404);
    response.end('not found');
  }
});

async function run(url) {
  const html = await dumpDom(url, { width: 1000, height: 760, waitFor: '#comic-results', timeout: 20000 });
  const marker = html.indexOf('id="comic-results"');
  const start = marker < 0 ? -1 : html.indexOf('>', marker);
  const end = start < 0 ? -1 : html.indexOf('</pre>', start);
  if (start < 0 || end < 0) throw new Error('comic test produced no result node');
  return html
    .slice(start + 1, end)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^(PASS|FAIL) ::/.test(line));
}

server.listen(PORT, '127.0.0.1', async () => {
  let failures = 0;
  let count = 0;
  try {
    const lines = (await run(`${HOST}/test`)).concat(await run(`${HOST}/test?count=100`));
    for (const line of lines) {
      console.log((line.startsWith('PASS') ? '  ✓' : '  ✗') + ' ' + line.replace(/^(PASS|FAIL) :: /, ''));
      if (line.startsWith('FAIL')) failures++;
    }
    count = lines.length;
  } catch (error) {
    console.error(error && error.stack ? error.stack : error);
    failures++;
  } finally {
    server.close();
  }
  console.log('\n' + (failures ? `✗ ${failures} failures` : '✓ comic viewer OK') + ` (${count} checks)`);
  process.exit(failures || !count ? 1 : 0);
});

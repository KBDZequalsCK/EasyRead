'use strict';

/* Focused checks for untrusted book HTML, URL policy and local store safety. */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { sanitizeBody, safeUrl } = require(path.join(ROOT, 'electron', 'formats', 'sanitize.js'));
const { isPathInside } = require(path.join(ROOT, 'electron', 'formats', 'util.js'));
const { sanitizeProgressPatch, applyProgressPatch } = require(path.join(ROOT, 'electron', 'progress-rules.js'));
const {
  APP_URL,
  BOOK_ORIGIN,
  isHttpUrl,
  isAllowedAppNavigation,
  isAllowedBookFrameNavigation,
  isTrustedSender,
} = require(path.join(ROOT, 'electron', 'nav-rules.js'));

let checks = 0;
let failures = 0;

function check(name, ok, detail) {
  checks++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ' :: ' + detail : ''}`);
  if (!ok) failures++;
}

async function testSanitizer() {
  const dirty = [
    '<p class="keep" onclick="alert(1)">正文 <em>保留</em></p>',
    '<script>parent.easyread.updateBook({})</script>',
    '<img src="/cache/a/assets/x.png" onerror="alert(2)">',
    '<a href="javascript:alert(3)">危险链接</a>',
    '<a href="https://example.com/book">外部链接</a>',
    '<iframe src="easyread://local/app/index.html"></iframe>',
    '<svg onload="alert(4)"><text>x</text></svg>',
    '<div style="background:url(https://tracker.example/x.png);color:red">样式</div>',
  ].join('');
  const clean = await sanitizeBody(dirty);

  check('sanitizer keeps ordinary text and inline markup', /正文 <em>保留<\/em>/.test(clean));
  check('sanitizer removes scripts and event handlers', !/script|onclick|onerror|onload/i.test(clean));
  check('sanitizer removes embedded documents', !/iframe|object|embed|<svg/i.test(clean));
  check('sanitizer removes active URLs', !/javascript:|vbscript:/i.test(clean));
  check('sanitizer keeps safe external links', /href="https:\/\/example\.com\/book"/.test(clean));
  check('sanitizer strips styles with remote CSS URLs', !/tracker\.example/.test(clean) && !/style=/.test(clean));
}

function testUrls() {
  check('safeUrl keeps relative book assets', safeUrl('assets/cover.png', 'image') === 'assets/cover.png');
  check('safeUrl keeps fragment links', safeUrl('#chapter-1', 'link') === '#chapter-1');
  check('safeUrl rejects javascript', safeUrl('javascript:alert(1)', 'link') === '');
  check('safeUrl rejects nested encoded javascript', safeUrl('java%0Ascript:alert(1)', 'link') === '');
  check('safeUrl rejects protocol-relative remote URL', safeUrl('//evil.example/x.png', 'image') === '');
  check('safeUrl rejects file scheme', safeUrl('file:///C:/secret.txt', 'link') === '');
}

function testPathBoundaries() {
  const base = path.resolve('D:/Books');
  const sibling = path.resolve('D:/Books-Secret/secret.txt');
  const inside = path.resolve('D:/Books/chapter.txt');
  check('path boundary rejects prefix sibling', !isPathInside(base, sibling));
  check('path boundary accepts real child', isPathInside(base, inside));
  check('path boundary rejects parent traversal', !isPathInside(base, path.resolve(base, '..', 'secret.txt')));
}

function testStoreCorruption() {
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-security-'));
  const previous = process.env.APPDATA;
  process.env.APPDATA = appData;
  try {
    const support = path.join(appData, 'EasyRead');
    fs.mkdirSync(support, { recursive: true });
    const file = path.join(support, 'library.json');
    fs.writeFileSync(file, '{ broken json', 'utf8');

    const modulePath = path.join(ROOT, 'electron', 'store.js');
    delete require.cache[require.resolve(modulePath)];
    let threw = false;
    try {
      require(modulePath);
    } catch (error) {
      threw = true;
      check('corrupt store reports an error', /JSON|Unexpected|corrupt/i.test(String(error && error.message)));
    }
    check('corrupt store does not start silently', threw);
    check('corrupt store does not overwrite the original path', !fs.existsSync(file));
    const backups = fs.readdirSync(support).filter((name) => name.startsWith('library.json.corrupt-'));
    check(
      'corrupt store preserves a recoverable copy',
      backups.length === 1 && fs.readFileSync(path.join(support, backups[0]), 'utf8') === '{ broken json',
      backups.join(',')
    );
  } finally {
    if (previous === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = previous;
  }
}

function testProgressRules() {
  check('progress patch rejects non-object and missing/non-string id',
    sanitizeProgressPatch(null) === null &&
    sanitizeProgressPatch('x') === null &&
    sanitizeProgressPatch([]) === null &&
    sanitizeProgressPatch({ id: 42, progress: 0.5 }) === null &&
    sanitizeProgressPatch({ progress: 0.5 }) === null);

  const wide = sanitizeProgressPatch({
    id: 'b1',
    progress: 3,
    textProgress: -2,
    page: 12,
    pages: 40,
    layoutKey: 'L'.repeat(300),
    snippet: 'S'.repeat(600),
  });
  check('progress patch clamps fractions and truncates strings',
    wide && wide.progress === 1 && wide.textProgress === 0 && wide.layoutKey.length === 200 && wide.snippet.length === 500,
    wide);

  check('progress patch rejects page bounds and non-finite-only patch',
    sanitizeProgressPatch({ id: 'b1', progress: NaN }) === null &&
    sanitizeProgressPatch({ id: 'b1', progress: Infinity }) === null &&
    sanitizeProgressPatch({ id: 'b1', progress: '0.5' }) === null &&
    sanitizeProgressPatch({ id: 'b1', page: 0 }) === null &&
    sanitizeProgressPatch({ id: 'b1', page: -1 }) === null &&
    sanitizeProgressPatch({ id: 'b1', page: 1.5 }) === null &&
    sanitizeProgressPatch({ id: 'b1', pages: 10000001 }) === null &&
    sanitizeProgressPatch({ id: 'b1', progress: 0.5, layoutKey: 99 }) !== null);

  const book = { id: 'b1', progress: 0.4, textProgress: 0.3, progressUpdatedAt: 123, pageNumber: 2, pageCount: 50, anchorText: 'old' };
  const rejected = applyProgressPatch(book, { id: 'b1', progress: NaN }) === false && book.progress === 0.4 && book.progressUpdatedAt === 123;
  const mixed = applyProgressPatch(book, { id: 'b1', progress: -0.5, textProgress: 'bad', page: 10000000, pages: 0, layoutKey: 'new', snippet: 'note' });
  const nullText = applyProgressPatch(book, { id: 'b1', progress: 0.25, textProgress: null });
  const wrongId = applyProgressPatch(book, { id: 'other', progress: 0.9 });
  check('applyProgressPatch leaves invalid fields at stored values and applies valid ones',
    rejected && mixed === true && book.progress === 0.25 && book.pageNumber === 10000000 && book.pageCount === 50 &&
    book.anchorText === 'note' && book.layoutKey === 'new' &&
    nullText === true && book.textProgress === null && wrongId === false,
    book);
}

function testNavigationAndSenderRules() {
  check('main navigation only allows the exact app entry URL',
    isAllowedAppNavigation(APP_URL) && isAllowedAppNavigation(APP_URL + '#section') &&
    !isAllowedAppNavigation('easyread://local/app/index.html.evil') &&
    !isAllowedAppNavigation('easyread://local/cache/abc/index.html') &&
    !isAllowedAppNavigation('easyread-book://local/cache/abc/index.html') &&
    !isAllowedAppNavigation('https://example.com/'));

  check('book subframe navigation only allows easyread-book cache pages',
    isAllowedBookFrameNavigation(BOOK_ORIGIN + '/cache/abc/index.html?v=1') &&
    !isAllowedBookFrameNavigation(BOOK_ORIGIN + '/app/index.html') &&
    !isAllowedBookFrameNavigation('easyread://local/cache/abc/index.html') &&
    !isAllowedBookFrameNavigation('https://example.com/page'));

  const mainFrame = { url: APP_URL };
  const subFrame = { url: APP_URL, parent: mainFrame };
  const bookFrame = { url: BOOK_ORIGIN + '/cache/abc/index.html' };
  const sender = { mainFrame };
  check('isTrustedSender requires mainFrame identity and exact APP_URL',
    isTrustedSender({ sender, senderFrame: mainFrame }) === true &&
    isTrustedSender({ sender: { mainFrame: subFrame }, senderFrame: subFrame }) === true &&
    isTrustedSender({ sender, senderFrame: bookFrame }) === false &&
    isTrustedSender({ sender, senderFrame: subFrame }) === false &&
    isTrustedSender(null) === false &&
    isHttpUrl('https://example.com') && !isHttpUrl('javascript:alert(1)') && !isHttpUrl('easyread-book://local/x'));
}

async function testProtocolCors() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-cors-'));
  const file = path.join(dir, 'sample.bin');
  const bytes = Buffer.from('0123456789abcdef', 'utf8');
  fs.writeFileSync(file, bytes);
  const { fileResponse } = require(path.join(ROOT, 'electron', 'protocols.js'));
  const req = (headers, method) => new Request('easyread-book://local/source/k', { method: method || 'GET', headers: headers || {} });

  const allowed = fileResponse(file, req({ origin: BOOK_ORIGIN }), { allowBookCors: true });
  const allowedAca = allowed.headers.get('access-control-allow-origin');
  await allowed.arrayBuffer();
  check('book origin receives exact ACAO on book resource routes', allowed.status === 200 && allowedAca === BOOK_ORIGIN && allowed.headers.get('vary') === 'Origin');

  const stranger = fileResponse(file, req({ origin: 'https://evil.example' }), { allowBookCors: true });
  const strangerAca = stranger.headers.get('access-control-allow-origin');
  await stranger.arrayBuffer();
  const noOrigin = fileResponse(file, req(), { allowBookCors: true });
  const noOriginAca = noOrigin.headers.get('access-control-allow-origin');
  await noOrigin.arrayBuffer();
  const appRoute = fileResponse(file, req({ origin: BOOK_ORIGIN }), { allowBookCors: false });
  const appAca = appRoute.headers.get('access-control-allow-origin');
  await appRoute.arrayBuffer();
  check('stranger origin, no origin, and app routes never receive ACAO',
    strangerAca === null && noOriginAca === null && appAca === null);

  const ranged = fileResponse(file, req({ origin: BOOK_ORIGIN, range: 'bytes=4-7' }), { allowBookCors: true });
  const rangedBody = Buffer.from(await ranged.arrayBuffer());
  check('range request returns 206 and exact content-range without wildcard CORS',
    ranged.status === 206 && ranged.headers.get('content-range') === 'bytes 4-7/16' &&
    rangedBody.toString('utf8') === '4567' && ranged.headers.get('access-control-allow-origin') === BOOK_ORIGIN);

  const preflight = fileResponse(file, req({ origin: BOOK_ORIGIN }, 'OPTIONS'), { allowBookCors: true });
  await preflight.arrayBuffer();
  check('book CORS preflight allows only the book origin',
    preflight.status === 204 && preflight.headers.get('access-control-allow-origin') === BOOK_ORIGIN);

  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  const protoSrc = fs.readFileSync(path.join(ROOT, 'electron', 'protocols.js'), 'utf8');
  const preloadSrc = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
  check('production switches ignore EASYREAD_DEV and renderer sandbox is enabled',
    mainSrc.includes('const DEV_SWITCHES = !app.isPackaged;') && !mainSrc.includes('EASYREAD_DEV') &&
    mainSrc.includes('sandbox: true') && !mainSrc.includes('sandbox: false'));
  check('no wildcard ACAO remains in main or protocol handlers',
    !protoSrc.includes("'access-control-allow-origin': '*'") && !mainSrc.includes("'access-control-allow-origin': '*'"));
  check('preload withholds bridge from easyread-book frames',
    preloadSrc.includes("location.protocol === 'easyread-book:'") && preloadSrc.includes('return;'));
}

(async () => {
  await testSanitizer();
  testUrls();
  testPathBoundaries();
  testProgressRules();
  testNavigationAndSenderRules();
  testStoreCorruption();
  await testProtocolCors();
  console.log('\n' + (failures ? `✗ ${failures} failures` : '✓ security OK') + ` (${checks} checks)`);
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});

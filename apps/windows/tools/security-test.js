'use strict';

/* Focused checks for untrusted book HTML, URL policy and local store safety. */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const core = require(path.join(ROOT, 'electron', 'shared-core.cjs'));
const { HtmlSanitizer } = core;
const { isPathInside, handleBookRequest, handleAppRequest } = require(path.join(ROOT, 'electron', 'protocols.js'));
const { sanitizeProgressPatch, applyProgressPatch } = require(path.join(ROOT, 'electron', 'progress-rules.js'));
const { writeZip } = require(path.join(__dirname, 'test-fixtures.js'));
const {
  APP_URL,
  BOOK_ORIGIN,
  isHttpUrl,
  isSecureHttpUrl,
  isAllowedAppNavigation,
  isAllowedBookFrameNavigation,
  isSamePage,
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
  const clean = HtmlSanitizer.sanitizeBody(dirty);

  check('sanitizer keeps ordinary text and inline markup', /正文 <em>保留<\/em>/.test(clean));
  check('sanitizer removes scripts and event handlers', !/script|onclick|onerror|onload/i.test(clean));
  check('sanitizer removes embedded documents', !/iframe|object|embed|<svg/i.test(clean));
  check('sanitizer removes active URLs', !/javascript:|vbscript:/i.test(clean));
  check('sanitizer keeps safe external links', /href="https:\/\/example\.com\/book"/.test(clean));
  check('sanitizer strips styles with remote CSS URLs', !/tracker\.example/.test(clean) && !/style=/.test(clean));

  const sheet = HtmlSanitizer.sanitizeStylesheet(
    '@import url("https://tracker.example/a.css"); .keep { color: red; background: url(https://tracker.example/b.png); width: expression(alert(1)); }'
  );
  check('core stylesheet sanitizer strips @import, remote urls and expression()',
    !/@import|tracker\.example|expression/i.test(sheet) && sheet.includes('.keep') && sheet.includes('color: red'),
    sheet);
}

function testUrls() {
  const safeUrl = (value, kind) => HtmlSanitizer.safeUrl(value, kind);
  check('safeUrl keeps relative book assets', safeUrl('assets/cover.png', 'image') === 'assets/cover.png');
  check('safeUrl keeps fragment links', safeUrl('#chapter-1', 'link') === '#chapter-1');
  check('safeUrl rejects javascript', safeUrl('javascript:alert(1)', 'link') === '');
  check('safeUrl rejects nested encoded javascript', safeUrl('java%0Ascript:alert(1)', 'link') === '');
  check('safeUrl rejects protocol-relative remote URL', safeUrl('//evil.example/x.png', 'image') === '');
  check('safeUrl rejects file scheme', safeUrl('file:///C:/secret.txt', 'link') === '');
}

async function testCoreParserPipeline() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-sec-parse-'));
  const previousAppData = process.env.APPDATA;
  process.env.APPDATA = path.join(dir, 'appdata');
  try {
    const books = require(path.join(ROOT, 'electron', 'books.js'));
    const container = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;
    const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>安全测试书</dc:title></metadata>
  <manifest>
    <item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="c1"/><itemref idref="c2"/></spine>
</package>`;
    const chapter = `<html><head><style>.keepcss { color: rgb(12, 34, 56); } .a { background: url(https://tracker.example/s.png); } .b { background: url(http://tracker.example/s2.png); } @import url(https://tracker.example/i.css);</style></head>
<body><h1 id="h1">安全测试</h1><p>安全正文段落</p>
<script>window.__pwned=1;</script>
<img src="../images/missing.png" onerror="window.__pwned=1">
<img id="httpimg" src="http://tracker.example/pixel.png">
<img id="httpsimg" src="https://tracker.example/pixel.png">
<a id="badlink" href="javascript:alert(1)">坏链接</a>
<a id="extlink" href="https://example.com/book">外链</a>
<a id="rellink" href="c2.xhtml#part">跨文件链接</a>
<a id="nonspine" href="unlisted.xhtml#part">不在书脊链接</a>
<a id="datahref" data-href="c2.xhtml#part">仅数据属性</a>
<iframe src="https://evil.example"></iframe>
<object data="evil.swf"></object>
<svg onload="window.__pwned=1"><circle/></svg>
<div style="background:url(https://tracker.example/x.png);color:red">样式段落</div>
</body></html>`;
    const chapter2 = `<html><body><h1 id="part">第二章 部分</h1><p>第二章目标正文</p></body></html>`;
    const epubPath = path.join(dir, 'hostile.epub');
    fs.writeFileSync(epubPath, writeZip([
      { name: 'mimetype', data: 'application/epub+zip' },
      { name: 'META-INF/container.xml', data: container },
      { name: 'content.opf', data: opf },
      { name: 'c1.xhtml', data: chapter },
      { name: 'c2.xhtml', data: chapter2 },
    ]));

    const prepared = await books.prepare(epubPath, { publishedStyles: true });
    const page = fs.readFileSync(path.join(books.cacheRoot(), prepared.key, 'index.html'), 'utf8');
    const mainStart = page.indexOf('<main');
    const mainEnd = page.lastIndexOf('</main>');
    const body = mainStart >= 0 && mainEnd > mainStart ? page.slice(mainStart, mainEnd) : '';
    // Core prefixes every inner EPUB id with c<sectionIndex>- (c0- here).
    const tagById = (tagName, id) =>
      (body.match(new RegExp('<' + tagName + '\\b[^>]*>', 'gi')) || []).find((t) => t.includes('id="' + id + '"')) || '';
    const httpImgTag = tagById('img', 'c0-httpimg');
    const httpsImgTag = tagById('img', 'c0-httpsimg');
    const badTag = tagById('a', 'c0-badlink');
    const extTag = tagById('a', 'c0-extlink');
    const relTag = tagById('a', 'c0-rellink');
    const nonSpineTag = tagById('a', 'c0-nonspine');
    const dataHrefTag = tagById('a', 'c0-datahref');
    const cspMatch = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(page);
    const csp = cspMatch ? cspMatch[1] : '';
    const cspDirectives = {};
    for (const part of csp.split(';')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const spaceAt = trimmed.indexOf(' ');
      cspDirectives[spaceAt < 0 ? trimmed : trimmed.slice(0, spaceAt)] =
        spaceAt < 0 ? '' : trimmed.slice(spaceAt + 1).trim();
    }
    const scriptSrc = cspDirectives['script-src'] || '';
    const imgSrcTokens = (cspDirectives['img-src'] || '').split(/\s+/).filter(Boolean);
    const styleBlocks = [];
    const styleRe = /<style>([\s\S]*?)<\/style>/gi;
    let styleMatch;
    while ((styleMatch = styleRe.exec(page))) styleBlocks.push(styleMatch[1]);
    const publisherCss = styleBlocks.join('\n');

    check('core EPUB render path emits sanitized body into index.html',
      body.includes('安全正文段落') && body.includes('epub-chapter') && body.includes('第二章目标正文'), body.slice(0, 300));
    check('core EPUB render path strips scripts, handlers, active urls, embeds and plain-http trackers',
      !/<script|onerror|onload|__pwned|javascript:|<iframe|<object|<svg/i.test(body) &&
      !body.includes('http://tracker.example') && !body.includes('src="http://') &&
      !httpImgTag.includes('src=') && badTag.length > 0 && !badTag.includes('href='),
      body);
    check('core EPUB render path keeps https image src in body and shell CSP img-src allows https:',
      httpsImgTag.includes('src="https://tracker.example/pixel.png"') && imgSrcTokens.includes('https:'),
      JSON.stringify({ httpsImgTag, imgSrc: cspDirectives['img-src'] }));
    check('core EPUB publisher CSS style blocks strip all tracker urls and @import while keeping safe rules',
      styleBlocks.length > 0 && publisherCss.includes('.keepcss') &&
      !/tracker\.example|@import/i.test(publisherCss) &&
      !/style="[^"]*tracker\.example/i.test(body),
      publisherCss.slice(0, 300));
    check('reader shell keeps strict script CSP and safe link targets',
      scriptSrc === "'self'" && (cspDirectives['default-src'] || '') === "'none'" &&
      (cspDirectives['object-src'] || '') === "'none'" &&
      extTag.includes('href="https://example.com/book"') && extTag.includes('target="_blank"') &&
      relTag.includes('href="#c1-part"') && !relTag.includes('.xhtml') && body.includes('id="c1-part"') &&
      nonSpineTag === '<a id="c0-nonspine">' && body.includes('不在书脊链接') &&
      dataHrefTag.includes('data-href="c2.xhtml#part"') && !/\shref=/.test(dataHrefTag),
      JSON.stringify({ scriptSrc, extTag, relTag, nonSpineTag, dataHrefTag }));

    const crypto = require('crypto');
    const pdfShell = books.readerShell({ title: 'PDF', kind: 'pdf' });
    const pdfCsp = (/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(pdfShell) || [])[1] || '';
    const pdfScriptSrc = pdfCsp.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src ')) || '';
    const pdfImgSrc = pdfCsp.split(';').map((s) => s.trim()).find((s) => s.startsWith('img-src ')) || '';
    const pdfBootSource = 'window.__PDF_SOURCE__=document.body.getAttribute("data-pdf-source")||"";';
    const pdfBootHash = crypto.createHash('sha256').update(pdfBootSource, 'utf8').digest('base64');
    check('reader shell CSP for boot-hash PDF shell adds https: only to img-src and keeps exact script hash',
      pdfImgSrc === "img-src 'self' easyread: data: blob: https:" &&
      pdfScriptSrc === `script-src 'self' 'sha256-${pdfBootHash}'`,
      JSON.stringify({ pdfScriptSrc, pdfImgSrc }));

    const mdPath = path.join(dir, 'hostile.md');
    fs.writeFileSync(
      mdPath,
      [
        '# 标题',
        '',
        '[点我](javascript:alert(1)) ![http图](http://tracker.example/x.png) ![https图](https://cdn.example.com/x.png)',
        '',
        '<script>window.__pwned=1</script>',
        '',
        '`<script>`',
        '',
        '<u>下划线</u> 第一行<br>第二行 1 < 2',
        '',
        '<span onclick="window.__pwned=2">内联事件</span> <iframe src="https://evil.example"></iframe> <a href="javascript:alert(3)">坏链</a>',
        '',
        '<a href="#part&amp;1" title="a&quot;b">实体属性</a>',
        '',
      ].join('\n'),
      'utf8'
    );
    const mdPrep = await books.prepare(mdPath, {});
    const mdPage = fs.readFileSync(path.join(books.cacheRoot(), mdPrep.key, 'index.html'), 'utf8');
    const mdBody = mdPage.slice(mdPage.indexOf('<main'), mdPage.lastIndexOf('</main>'));
    check('core Markdown render path rejects javascript links, plain-http images, inline scripts, handlers and iframes',
      !/javascript:|tracker\.example|<script|__pwned|onclick|<iframe|evil\.example/i.test(mdBody) &&
      !mdBody.includes('http://tracker.example') && !/src="http:/i.test(mdBody),
      mdBody);
    check('core Markdown keeps https image, escaped code-span script, inline u/br, escaped less-than and entity escaping',
      mdBody.includes('src="https://cdn.example.com/x.png"') &&
      mdBody.includes('<code>&lt;script&gt;</code>') &&
      mdBody.includes('<u>下划线</u>') && /<br\s*\/?>/.test(mdBody) &&
      mdBody.includes('1 &lt; 2') &&
      mdBody.includes('href="#part&amp;1"') && mdBody.includes('title="a&quot;b"') &&
      !mdBody.includes('&amp;amp;'),
      mdBody);
  } finally {
    if (previousAppData === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = previousAppData;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function testPagerScriptProtocol() {
  const crypto = require('crypto');
  const expectedSha = 'abed921841c20eeabae41ec95316ed0bebe23932acc01bc9a70600ae7cb0d0f6';
  const bookRes = await handleBookRequest(new Request('easyread-book://local/reader/pager.js'));
  const bookText = await bookRes.text();
  const appRes = await handleAppRequest(new Request('easyread://local/reader/pager.js'));
  const appText = await appRes.text();
  const headRes = await handleBookRequest(new Request('easyread-book://local/reader/pager.js', { method: 'HEAD' }));
  const headText = await headRes.text();
  const optionsRes = await handleBookRequest(new Request('easyread-book://local/reader/pager.js', { method: 'OPTIONS' }));
  await optionsRes.arrayBuffer();
  const subPathRes = await handleBookRequest(new Request('easyread-book://local/reader/pager.js/extra'));
  await subPathRes.arrayBuffer();

  check('book protocol serves core WINDOWS_PAGER_SCRIPT with JS mime and no CORS wildcard',
    bookRes.status === 200 && bookText === core.WINDOWS_PAGER_SCRIPT &&
    (bookRes.headers.get('content-type') || '').includes('javascript') &&
    bookRes.headers.get('access-control-allow-origin') === null);
  check('served pager script matches pinned sha256 and byte length',
    crypto.createHash('sha256').update(bookText, 'utf8').digest('hex') === expectedSha &&
    Number(bookRes.headers.get('content-length')) === Buffer.byteLength(bookText, 'utf8'));
  check('app protocol also serves core pager script; HEAD/OPTIONS/subpaths behave safely',
    appRes.status === 200 && appText === core.WINDOWS_PAGER_SCRIPT &&
    headRes.status === 200 && headText === '' && optionsRes.status === 403 && subPathRes.status === 404);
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

  // The page is identified by its origin and its path, not by the whole
  // string: a window that carries a hash or a query is still the app.
  const hashed = { url: APP_URL + '#shelf' };
  const queried = { url: APP_URL + '?v=2' };
  const otherPath = { url: 'easyread://local/app/other.html' };
  check('isTrustedSender compares origin and path, not the whole URL',
    isSamePage(APP_URL + '#shelf', APP_URL) && isSamePage(APP_URL + '?v=2', APP_URL) &&
    !isSamePage(otherPath.url, APP_URL) && !isSamePage(BOOK_ORIGIN + '/cache/a/index.html', APP_URL) &&
    isTrustedSender({ sender: { mainFrame: hashed }, senderFrame: hashed }) === true &&
    isTrustedSender({ sender: { mainFrame: queried }, senderFrame: queried }) === true &&
    isTrustedSender({ sender: { mainFrame: otherPath }, senderFrame: otherPath }) === false);

  check('only HTTPS links may leave the app',
    isSecureHttpUrl('https://example.com/book') && !isSecureHttpUrl('http://example.com/book') &&
    !isSecureHttpUrl('javascript:alert(1)') && !isSecureHttpUrl('file:///C:/secret.txt'));
}

function testMainProcessGuards() {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  // The renderer may only hand over books from the library folder.
  check('library:add-paths is limited to the library folder',
    mainSrc.includes('withinLibraryFolder') && mainSrc.includes('approvedPaths') &&
    mainSrc.includes("handleIpc('library:add-paths', (event, paths) => addPaths(paths || []))"));
  // The files the user dropped are resolved by the preload, not by the
  // renderer, so a page cannot name an arbitrary path.
  const preloadSrc = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
  check('dropped files are resolved by the preload',
    preloadSrc.includes('droppedPaths') && preloadSrc.includes('webUtils.getPathForFile(file)') &&
    preloadSrc.includes("ipcRenderer.invoke('library:add-dropped', paths)") &&
    mainSrc.includes("handleIpc('library:add-dropped'"));
  // A plain http link never leaves the app.
  check('shell:open-external only opens HTTPS links',
    mainSrc.includes("if (!/^https:\\/\\//i.test(value)) return false;") &&
    !mainSrc.includes("if (/^https?:/i.test(url))"));
  // A window that fails to load says so instead of showing a blank frame.
  check('a failed load is reported to the user',
    mainSrc.includes("'did-fail-load'") && mainSrc.includes('dialog.showErrorBox'));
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
  await testCoreParserPipeline();
  testPathBoundaries();
  testProgressRules();
  testNavigationAndSenderRules();
  testMainProcessGuards();
  testStoreCorruption();
  await testProtocolCors();
  await testPagerScriptProtocol();
  console.log('\n' + (failures ? `✗ ${failures} failures` : '✓ security OK') + ` (${checks} checks)`);
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});

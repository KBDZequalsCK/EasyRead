'use strict';

/**
 * Electron main-process harness for book-scheme-test.js.
 *
 * Uses the production protocol handlers, preload.js, security-guards.js and
 * src/ application scripts, and drives real cross-origin book opens (TXT, EPUB,
 * PDF, CBZ) to verify origin isolation, session RPC, assets and CORS policy.
 */

const fs = require('fs');
const path = require('path');

const ROOT = process.env.EASYREAD_E2E_ROOT;
const WORK = process.env.EASYREAD_E2E_WORK;
if (!ROOT || !WORK) {
  console.error('book-scheme-harness requires EASYREAD_E2E_ROOT and EASYREAD_E2E_WORK');
  process.exit(2);
}

const appData = path.join(WORK, 'appdata');
fs.mkdirSync(appData, { recursive: true });
process.env.APPDATA = appData;

const { app, BrowserWindow, ipcMain, session } = require('electron');
app.setPath('userData', path.join(WORK, 'userData'));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('no-proxy-server');

const { registerPrivilegedSchemes, registerProtocolHandlers, handleBookRequest } = require(path.join(ROOT, 'electron', 'protocols.js'));
const { lockdownSession, attachNavigationGuards } = require(path.join(ROOT, 'electron', 'security-guards.js'));
const { APP_URL, APP_ORIGIN, BOOK_ORIGIN, isTrustedSender } = require(path.join(ROOT, 'electron', 'nav-rules.js'));
const books = require(path.join(ROOT, 'electron', 'books.js'));
const { applyProgressPatch } = require(path.join(ROOT, 'electron', 'progress-rules.js'));
const { writeZip, makePng, makeSampleEpub, makeSampleCbz, makeMinimalPdf } = require(path.join(__dirname, 'test-fixtures.js'));

registerPrivilegedSchemes();

app.on('session-created', lockdownSession);
app.on('window-all-closed', () => {});

const checks = [];
const consoleLines = [];
const externalOpened = [];
let savedCoverCount = 0;

function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail).slice(0, 500) });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(label, fn, timeoutMs = 20000, intervalMs = 100) {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = String(error && error.message ? error.message : error);
    }
    await sleep(intervalMs);
  }
  throw new Error(`timed out waiting for ${label}${lastError ? ' (' + lastError + ')' : ''}`);
}

function coverDataUrl(buffer) {
  if (!buffer || !buffer.length) return null;
  const ext = buffer[0] === 0x89 || (buffer[1] === 0x50 && buffer[2] === 0x4e) ? 'png' : /^GIF/.test(buffer.subarray(0, 3).toString('latin1')) ? 'gif' : 'jpeg';
  return `data:image/${ext};base64,${buffer.toString('base64')}`;
}

async function main() {
  const booksDir = path.join(WORK, 'books');
  fs.mkdirSync(booksDir, { recursive: true });

  const txtPath = path.join(booksDir, 'chapter-book.txt');
  fs.writeFileSync(
    txtPath,
    [
      '第一章 起点',
      '第一段正文内容，用于跨源阅读测试。'.repeat(80),
      '',
      '第二章 过程',
      '第二段正文内容，包含更多文字以便分页。'.repeat(80),
      '',
      '第三章 终点',
      '结尾段正文。'.repeat(40),
    ].join('\n'),
    'utf8'
  );
  const epubPath = path.join(booksDir, 'picture-book.epub');
  fs.writeFileSync(epubPath, makeSampleEpub());
  const pdfPath = path.join(booksDir, 'two-pages.pdf');
  fs.writeFileSync(pdfPath, makeMinimalPdf());
  const cbzPath = path.join(booksDir, 'three-pages.cbz');
  fs.writeFileSync(cbzPath, makeSampleCbz());

  const shelfBooks = [
    { id: 'bk-txt', path: txtPath, title: '章节 TXT', author: '', format: 'TXT', progress: 0, textProgress: null, addedAt: Date.now(), source: 'folder' },
    { id: 'bk-epub', path: epubPath, title: '跨源测试之书', author: '测试', format: 'EPUB', progress: 0, textProgress: null, addedAt: Date.now(), source: 'folder' },
    { id: 'bk-pdf', path: pdfPath, title: '两页 PDF', author: '', format: 'PDF', progress: 0, textProgress: null, addedAt: Date.now(), source: 'folder' },
    { id: 'bk-cbz', path: cbzPath, title: '三页 CBZ', author: '', format: 'CBZ', progress: 0, textProgress: null, addedAt: Date.now(), source: 'folder' },
  ];

  const prefs = {
    language: 'zh',
    shelfDisplayMode: 'list',
    readerPageMode: 'scroll',
    comicPageMode: 'spread',
    readerFontSize: 18,
    readerLineHeight: 1.82,
    readerTheme: 'light',
    readerPublisherStyles: false,
    sidebarHidden: false,
    windowBounds: null,
  };
  const webdavStub = {
    enabled: false, provider: 'custom', server: '', username: '', remoteLayout: 'easyread',
    autoSync: false, configured: false, hasPassword: false, lastSyncAt: null, providers: {}, lastError: '',
  };

  function trustedBook(payload) {
    if (!payload || typeof payload !== 'object') return null;
    if (typeof payload.id === 'string') return shelfBooks.find((b) => b.id === payload.id) || null;
    if (typeof payload.path === 'string') return shelfBooks.find((b) => path.resolve(b.path) === path.resolve(payload.path)) || null;
    return null;
  }

  const ipcTrusted = [];
  function handle(channel, fn) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!isTrustedSender(event, APP_URL)) {
        ipcTrusted.push(false);
        throw new Error('Forbidden IPC sender in harness');
      }
      ipcTrusted.push(true);
      return fn(...args);
    });
  }

  handle('app:bootstrap', () => ({
    language: 'zh', prefs, books: shelfBooks, folderPath: '', recentFolders: [],
    webdav: webdavStub, supportDir: appData, version: '1.0.1-e2e', openPaths: [],
  }));
  handle('prefs:set', (patch) => { Object.assign(prefs, patch || {}); return prefs; });
  handle('book:prepare', async (payload) => {
    const book = trustedBook(payload);
    if (!book) return { ok: false, error: 'untrusted book' };
    try {
      const result = await books.prepare(book.path, { publishedStyles: payload.publishedStyles === true });
      return { ok: true, book: result };
    } catch (error) {
      return { ok: false, error: String(error && error.message ? error.message : error) };
    }
  });
  handle('library:progress', (payload) => {
    if (!payload || typeof payload !== 'object') return false;
    const book = shelfBooks.find((item) => item.id === payload.id);
    if (!book || !applyProgressPatch(book, payload)) return false;
    return true;
  });
  handle('library:touch', () => true);
  handle('bookmark:list', () => []);
  handle('bookmark:add', (item) => item || {});
  handle('bookmark:update', (item) => item || {});
  handle('bookmark:remove', () => true);
  handle('book:cover', async (payload) => {
    const book = trustedBook(payload);
    return book ? coverDataUrl(await books.coverFor(book.path)) : null;
  });
  handle('book:excerpt', async (payload) => {
    const book = trustedBook(payload);
    return book ? books.excerptFor(book.path, { title: book.title }) : '';
  });
  handle('book:read-for-cover', async (payload) => {
    const book = trustedBook(payload);
    return book ? books.readForCover(book.path) : null;
  });
  handle('book:save-cover', (payload) => {
    savedCoverCount++;
    return typeof payload?.path === 'string' ? books.saveCover(payload.path, payload.dataUrl) : false;
  });
  handle('shell:open-external', (url) => {
    if (/^https?:/i.test(String(url || ''))) externalOpened.push(String(url));
    return true;
  });
  handle('shell:reveal', () => true);
  handle('webdav:status', () => webdavStub);

  await app.whenReady();
  lockdownSession(session.defaultSession);
  registerProtocolHandlers();

  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    backgroundThrottling: false,
    webPreferences: {
      preload: path.join(ROOT, 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      webviewTag: false,
      backgroundThrottling: false,
    },
  });

  win.webContents.on('console-message', (details) => {
    const msg = details && typeof details.message === 'string' ? details.message : String(details);
    consoleLines.push(msg);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    consoleLines.push('render-process-gone: ' + JSON.stringify(details));
  });

  attachNavigationGuards(win.webContents, (url) => {
    externalOpened.push(String(url));
  });

  await win.loadURL(APP_URL);
  const mainEval = (code) => win.webContents.executeJavaScript(code, true);

  function bookFrameMain() {
    const all = win.webContents.mainFrame.framesInSubtree;
    return all.find((f) => f !== win.webContents.mainFrame && !f.detached && f.url.startsWith(BOOK_ORIGIN + '/cache/')) || null;
  }

  const hardTimer = setTimeout(() => {
    console.log('BOOK_E2E_JSON ' + JSON.stringify({ ok: false, fatal: 'harness overall timeout', checks, consoleLines: consoleLines.slice(-30) }));
    app.exit(1);
  }, 110000);

  try {
    await waitFor('app shell boot', () => mainEval('!!(window.App && window.Reader && window.Dialogs)'));
    await sleep(500);

    const shellInfo = await mainEval(`(function(){
      return {
        href: location.href,
        origin: location.origin,
        hasBridge: !!(window.easyread && typeof window.easyread.bootstrap === 'function'),
        hasNodeProcess: typeof process !== 'undefined',
        shelfItems: document.getElementById('shelfList').children.length,
        csp: (document.querySelector('meta[http-equiv="Content-Security-Policy"]') || {}).content || ''
      };
    })()`);
    check('main shell runs on easyread://local with sandboxed preload bridge and no Node process',
      shellInfo.href === APP_URL && shellInfo.origin === 'easyread://local' && shellInfo.hasBridge && !shellInfo.hasNodeProcess,
      JSON.stringify(shellInfo));
    check('index.html CSP allows easyread-book: only in frame-src/child-src alongside self',
      shellInfo.csp.includes("frame-src 'self' easyread-book:") && shellInfo.csp.includes("child-src 'self' easyread-book:"));
    check('every preload IPC call from main frame passed strict isTrustedSender', ipcTrusted.length > 0 && ipcTrusted.every(Boolean), String(ipcTrusted.length));

    const permState = await mainEval("navigator.permissions.query({ name: 'notifications' }).then(function(r){ return r.state; }, function(e){ return 'error:' + e.name; })");
    check('permissions.query reports notifications denied under permission lockdown', permState === 'denied', permState);

    const mediaPerm = await mainEval("navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? navigator.mediaDevices.getUserMedia({ audio: true }).then(function(s){ s.getTracks().forEach(function(t){t.stop();}); return 'granted'; }, function(e){ return e.name || 'denied-error'; }) : Promise.resolve('unavailable')");
    check('getUserMedia permission request is not granted', mediaPerm !== 'granted', mediaPerm);

    // ---- TXT on easyread-book://local, cross-origin isolation and session RPC
    await mainEval(`window.App.openBook(${JSON.stringify(shelfBooks[0])})`);
    const txtFrameUrl = await mainEval("document.getElementById('bookFrame').src");
    check('book iframe src uses easyread-book://local/cache origin', txtFrameUrl.startsWith(BOOK_ORIGIN + '/cache/'), txtFrameUrl);

    const mainDomRead = await mainEval(`(function(){
      var f = document.getElementById('bookFrame');
      try { return 'accessible:' + f.contentWindow.document.title; } catch (e) { return 'blocked:' + e.name; }
    })()`);
    check('main window cannot read book iframe DOM across origins', mainDomRead === 'blocked:SecurityError', mainDomRead);

    const txtWf = await waitFor('TXT WebFrameMain', () => {
      const wf = bookFrameMain();
      return wf && wf.url.startsWith(BOOK_ORIGIN + '/cache/') ? wf : null;
    });
    const bookEnv = await txtWf.executeJavaScript(`(function(){
      var parentAccess = 'unknown';
      try { var t = window.parent.document.title; parentAccess = 'leaked:' + t; } catch (e) { parentAccess = 'blocked:' + e.name; }
      return {
        origin: location.origin,
        href: location.href,
        pagerApi: !!(window.easyread && typeof window.easyread.getProgress === 'function'),
        preloadBridgeLeaked: typeof window.easyread.bootstrap !== 'undefined',
        hostApi: typeof window.__erPost === 'function',
        parentAccess: parentAccess,
        text: document.getElementById('page') ? document.getElementById('page').textContent.slice(0, 60) : ''
      };
    })()`, true);
    check('book frame origin is easyread-book://local, pager installed, preload IPC bridge absent',
      bookEnv.origin === 'easyread-book://local' && bookEnv.pagerApi && !bookEnv.preloadBridgeLeaked && bookEnv.hostApi,
      JSON.stringify(bookEnv));
    check('book iframe cannot read parent app DOM across origins', bookEnv.parentAccess === 'blocked:SecurityError', bookEnv.parentAccess);
    check('book page DOM contains rendered chapter text', bookEnv.text.includes('第一章 起点'), bookEnv.text);

    const anchorBefore = await mainEval('window.Reader.currentAnchor()');
    await mainEval('window.Reader.jumpToChapter(1)');
    const anchorAfter = await waitFor('chapter 2 anchor after RPC navigation', async () => {
      const anchor = await mainEval('window.Reader.currentAnchor()');
      return anchor && anchor !== anchorBefore ? anchor : null;
    }, 10000);
    check('session RPC command/response roundtrip works across origins (jumpToChapter changes anchor)',
      typeof anchorBefore === 'string' && !!anchorAfter, JSON.stringify({ anchorBefore, anchorAfter }));

    // Real postMessage from book frame: correct origin/source/session accepted; wrong session ignored.
    const expectedSession = new URL(txtFrameUrl).searchParams.get('session');
    const erSession = await txtWf.executeJavaScript('window.__erSession || ""', true);
    check('book host-api session matches iframe session query parameter',
      !!expectedSession && erSession === expectedSession, JSON.stringify({ expectedSession, erSession }));

    await txtWf.executeJavaScript(`window.parent.postMessage({ type: 'easyread:error', sessionId: window.__erSession, message: 'RPC-SESSION-OK' }, 'easyread://local');`, true);
    await waitFor('valid session message handled', async () => {
      const text = await mainEval("document.getElementById('toast').textContent");
      return text === 'RPC-SESSION-OK' ? text : null;
    }, 5000);
    await txtWf.executeJavaScript(`window.parent.postMessage({ type: 'easyread:error', sessionId: 'wrong-session-id', message: 'FORGED-SESSION-MSG' }, 'easyread://local');`, true);
    await sleep(350);
    const toastAfterForged = await mainEval("document.getElementById('toast').textContent");
    check('host accepts book message with matching origin+source+session and rejects wrong sessionId',
      toastAfterForged === 'RPC-SESSION-OK', toastAfterForged);

    // Wrong-target postMessage to non-book origin must not deliver: book page listens for commands from easyread://local only.
    const commandIgnored = await txtWf.executeJavaScript(`(function(){
      var calls = [];
      window.easyread.goToPage = function(){ calls.push('called'); return true; };
      window.postMessage({ type: 'easyread:command', sessionId: window.__erSession, requestId: 'fake-self', method: 'goToPage', args: [2] }, '*');
      return new Promise(function(resolve){ setTimeout(function(){ resolve(calls.length === 0); }, 150); });
    })()`, true);
    check('book host-api ignores command message whose event.source is not window.parent', commandIgnored === true);

    // Protocol-level CORS and sandbox checks on book handler.
    const pdfPrep = await books.prepare(pdfPath, {});
    const pdfKey = pdfPrep.key;
    const directBookAppRes = await handleBookRequest(new Request('easyread-book://local/app/index.html'));
    await directBookAppRes.arrayBuffer();
    const directHostRes = await handleBookRequest(new Request('easyread-book://otherhost/cache/' + pdfKey + '/index.html'));
    await directHostRes.arrayBuffer();
    const directSourceRes = await handleBookRequest(new Request('easyread-book://local/source/' + pdfKey, { headers: { origin: BOOK_ORIGIN } }));
    await directSourceRes.arrayBuffer();
    const crossRangeRes = await handleBookRequest(new Request('easyread-book://local/source/' + pdfKey, { headers: { range: 'bytes=0-7' } }));
    const crossRangeBytes = Buffer.from(await crossRangeRes.arrayBuffer());
    check('easyread-book protocol serves reader resources, blocks /app/ and non-local host',
      directBookAppRes.status === 404 && directHostRes.status === 404);
    check('PDF source Range works and ACAO is exact book origin (never *)',
      crossRangeRes.status === 206 && crossRangeBytes.toString('latin1') === '%PDF-1.4' &&
      directSourceRes.headers.get('access-control-allow-origin') === BOOK_ORIGIN &&
      directSourceRes.headers.get('access-control-allow-origin') !== '*');

    // ---- EPUB: embedded image from easyread-book cache assets and cover
    await mainEval(`window.App.openBook(${JSON.stringify(shelfBooks[1])})`);
    const epubWf = await waitFor('EPUB WebFrameMain ready', async () => {
      const wf = bookFrameMain();
      if (!wf || !wf.url.startsWith(BOOK_ORIGIN + '/cache/')) return null;
      const ok = await wf.executeJavaScript(`!!(window.easyread && typeof window.easyread.getProgress === 'function' && window.easyread.kind !== 'pdf' && document.querySelector('#page img'))`, true).catch(() => false);
      return ok ? wf : null;
    });
    const epubImg = await waitFor('EPUB embedded image loaded', async () => {
      const info = await epubWf.executeJavaScript(`(function(){
        var img = document.querySelector('#page img');
        if (!img) return null;
        return { complete: img.complete, w: img.naturalWidth, h: img.naturalHeight, src: img.currentSrc || img.src };
      })()`, true);
      return info && info.complete && info.w > 0 ? info : null;
    }, 10000);
    check('EPUB embedded image loads from easyread-book:// self origin with naturalWidth',
      epubImg.w === 40 && epubImg.h === 30 && epubImg.src.startsWith(BOOK_ORIGIN + '/cache/'), JSON.stringify(epubImg));

    const epubCoverInfo = await mainEval(`(async function(){
      var dataUrl = await window.easyread.coverFor({ path: ${JSON.stringify(epubPath)} });
      if (!dataUrl || dataUrl.indexOf('data:image/png;base64,') !== 0) return { ok: false, dataUrl: dataUrl };
      return await new Promise(function(resolve){
        var img = new Image();
        img.onload = function(){ resolve({ ok: img.naturalWidth === 60 && img.naturalHeight === 80, w: img.naturalWidth }); };
        img.onerror = function(){ resolve({ ok: false }); };
        img.src = dataUrl;
      });
    })()`);
    check('EPUB cover extracted and decoded via coverFor IPC', epubCoverInfo.ok === true, JSON.stringify(epubCoverInfo));

    // ---- PDF: pdf.js on easyread-book origin with worker and range source fetch
    await mainEval(`window.App.openBook(${JSON.stringify(shelfBooks[2])})`);
    const pdfProgress = await waitFor('PDF pages via RPC indicator', async () => {
      const p = await mainEval('window.Reader.getProgress()');
      return p && p.pages === 2 ? p : null;
    }, 25000).catch((e) => ({ error: String(e.message || e) }));
    const pdfDom = await (async () => {
      const wf = bookFrameMain();
      if (!wf) return { missing: true };
      return wf.executeJavaScript(`({
        origin: location.origin,
        kind: window.easyread && window.easyread.kind,
        pages: window.easyread && window.easyread.getProgress ? window.easyread.getProgress().pages : 0,
        canvases: document.querySelectorAll('canvas').length,
        hasBridge: typeof (window.easyread || {}).bootstrap !== 'undefined',
        text: (document.getElementById('flow') || document.body).textContent.slice(0, 80)
      })`, true).catch((e) => ({ evalError: String(e) }));
    })();
    check('PDF opens in cross-origin book frame, 2 pages reported via session RPC indicator',
      pdfProgress && pdfProgress.pages === 2 && pdfDom.pages === 2 && pdfDom.origin === BOOK_ORIGIN && pdfDom.kind === 'pdf',
      JSON.stringify({ pdfProgress, pdfDom }));
    check('PDF viewer renders canvas and text without preload bridge', pdfDom.canvases >= 1 && !pdfDom.hasBridge, JSON.stringify({ canvases: pdfDom.canvases, text: pdfDom.text }));

    // ---- CBZ comic: archive pages served on easyread-book and displayed
    await mainEval(`window.App.openBook(${JSON.stringify(shelfBooks[3])})`);
    const cbzImg = await waitFor('comic page image on easyread-book', async () => {
      const wf = bookFrameMain();
      if (!wf) return null;
      const info = await wf.executeJavaScript(`(function(){
        var imgs = Array.from(document.querySelectorAll('img')).filter(function(i){ return i.complete && i.naturalWidth > 0; });
        if (!imgs.length) return null;
        return { count: imgs.length, w: imgs[0].naturalWidth, src: imgs[0].currentSrc || imgs[0].src };
      })()`, true).catch(() => null);
      return info ? info : null;
    }, 15000).catch((e) => ({ error: String(e.message || e) }));
    const comicLabel = await mainEval("document.getElementById('pageIndicatorText').textContent");
    check('CBZ comic page images load from easyread-book://local/zip/ with correct pixels',
      cbzImg && cbzImg.w === 30 && cbzImg.src.startsWith(BOOK_ORIGIN + '/zip/'), JSON.stringify(cbzImg));
    check('comic indicator arrives over cross-origin session RPC', /\/ 3$/.test(comicLabel), comicLabel);

    // Shelf PDF cover rasteriser on main origin renders page 1 and saves via IPC.
    const pdfCoverUrl = await mainEval(`window.PdfCover.render({ path: ${JSON.stringify(pdfPath)}, format: 'PDF' })`);
    await waitFor('PDF cover saved via IPC', () => savedCoverCount > 0, 5000).catch(() => null);
    check('shelf PDF cover renders on main origin and saves via IPC',
      typeof pdfCoverUrl === 'string' && pdfCoverUrl.startsWith('data:image/jpeg;base64,') && pdfCoverUrl.length > 1000 && savedCoverCount > 0,
      JSON.stringify({ len: pdfCoverUrl && pdfCoverUrl.length, savedCoverCount }));

    // ---- Navigation guards on real webContents events
    const extStart = externalOpened.length;
    await mainEval("try { window.location.href = 'https://example.com/top-blocked'; } catch (e) {} 'ok'");
    await sleep(500);
    check('top-level main navigation to https is blocked and sent to external handler',
      win.webContents.getURL() === APP_URL && externalOpened.slice(extStart).includes('https://example.com/top-blocked'),
      JSON.stringify({ url: win.webContents.getURL(), ext: externalOpened.slice(extStart) }));

    await mainEval(`try { window.location.href = ${JSON.stringify(txtFrameUrl)}; } catch (e) {} 'ok'`);
    await sleep(500);
    check('top-level main navigation to easyread-book is blocked',
      win.webContents.getURL() === APP_URL, win.webContents.getURL());

    await mainEval("try { window.open('https://example.com/popup-denied'); } catch (e) {} 'ok'");
    await sleep(300);
    check('window.open is denied and http(s) URL forwarded externally once',
      BrowserWindow.getAllWindows().length === 1 && externalOpened.includes('https://example.com/popup-denied'),
      JSON.stringify({ windows: BrowserWindow.getAllWindows().length, ext: externalOpened }));

    // External links inside EPUB book frame open in external browser via session bridge
    // and never navigate the reader frame away.
    await mainEval(`window.App.openBook(${JSON.stringify(shelfBooks[1])})`);
    const epubLinkWf = await waitFor('EPUB link frame', () => {
      const wf = bookFrameMain();
      return wf ? wf : null;
    });
    const linkTargets = await epubLinkWf.executeJavaScript(`(function(){
      var real = document.getElementById('external-link');
      var made = document.createElement('a');
      made.id = 'made-ext-link';
      made.href = 'https://example.com/plain-anchor';
      made.textContent = 'plain';
      (document.getElementById('page') || document.body).appendChild(made);
      return { real: real ? real.getAttribute('href') : null, target: real ? real.getAttribute('target') : null };
    })()`, true);
    const bookUrlBeforeLink = bookFrameMain() ? bookFrameMain().url : '';
    await epubLinkWf.executeJavaScript(`document.getElementById('external-link') && document.getElementById('external-link').click(); true`, true);
    await epubLinkWf.executeJavaScript(`document.getElementById('made-ext-link').click(); true`, true);
    await sleep(600);
    const wfAfterLink = bookFrameMain();
    check('EPUB external link is target=_blank and click is intercepted via session bridge',
      linkTargets.real === 'https://example.com/book' && linkTargets.target === '_blank' &&
      externalOpened.includes('https://example.com/book') && externalOpened.includes('https://example.com/plain-anchor') &&
      wfAfterLink && wfAfterLink.url === bookUrlBeforeLink && win.webContents.getURL() === APP_URL,
      JSON.stringify({ linkTargets, before: bookUrlBeforeLink, after: wfAfterLink && wfAfterLink.url, ext: externalOpened.slice(-4) }));

    check('no unexpected untrusted IPC sender was accepted', ipcTrusted.every(Boolean));
  } catch (error) {
    check('harness execution completed without uncaught exception', false, error && error.stack ? error.stack : String(error));
  } finally {
    clearTimeout(hardTimer);
  }

  const failed = checks.filter((c) => !c.ok);
  const result = {
    ok: failed.length === 0,
    checks,
    consoleLines: failed.length ? consoleLines.slice(-40) : undefined,
  };
  console.log('BOOK_E2E_JSON ' + JSON.stringify(result));
  if (win && !win.isDestroyed()) win.destroy();
  app.exit(result.ok ? 0 : 1);
}

main().catch((error) => {
  console.log('BOOK_E2E_JSON ' + JSON.stringify({ ok: false, fatal: String(error && error.stack ? error.stack : error), checks, consoleLines: consoleLines.slice(-40) }));
  app.exit(2);
});

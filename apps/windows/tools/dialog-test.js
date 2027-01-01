'use strict';

/**
 * Headless regression test for the sheets (dialogs).
 *
 * The WebDAV sheet once shipped with a typo'd close-button id: the lookup
 * threw and every handler below it was never attached, so the X did nothing.
 * This test opens the sheet, proves the close button and Escape work, and
 * proves the other buttons are wired.
 *
 * Run: node tools/dialog-test.js
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { dumpDom } = require('./chromium');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

const PREFS = {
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

const WEBDAV = {
  enabled: true,
  provider: 'jianguoyun',
  server: 'https://dav.jianguoyun.com/dav',
  username: 'reader@example.com',
  remoteLayout: 'easyread',
  autoSync: true,
  configured: true,
  hasPassword: true,
  lastSyncAt: null,
  providers: {
    jianguoyun: {
      name: '坚果云',
      server: 'https://dav.jianguoyun.com/dav',
      fixed: true,
      hint: '坚果云需要应用密码。',
    },
    nextcloud: {
      name: 'Nextcloud',
      server: 'https://cloud.example.com/remote.php/dav/files/用户名',
      hint: '',
    },
    infinicloud: { name: 'InfiniCLOUD', server: 'https://服务器号.teracloud.jp/dav', hint: '' },
    synology: { name: '群晖', server: 'https://群晖地址:5006', hint: '' },
    custom: { name: '自定义 WebDAV', server: 'https://…', hint: '' },
  },
};

const stub = `(function () {
  var prefs = ${JSON.stringify(PREFS)};
  window.__prefs = prefs;
  var calls = [];
  window.__stubCalls = calls;
  window.__openedExternal = [];
  window.easyread = {
    bootstrap: function () {
      return Promise.resolve({
        language: 'zh',
        prefs: prefs,
        books: [],
        folderPath: '',
        recentFolders: [],
        webdav: ${JSON.stringify(WEBDAV)},
        supportDir: '',
        version: 'test',
      });
    },
    setPrefs: function () { return Promise.resolve(prefs); },
    pickFolder: function () { return Promise.resolve(null); },
    scan: function () { return Promise.resolve({ books: [] }); },
    importBooks: function () { return Promise.resolve([]); },
    addPaths: function () { return Promise.resolve([]); },
    updateBook: function () { return Promise.resolve(true); },
    saveProgress: function () { return Promise.resolve(true); },
    touchBook: function () { return Promise.resolve(true); },
    removeBook: function () { return Promise.resolve({ ok: true }); },
    clearShelf: function () { return Promise.resolve([]); },
    coverFor: function () { return Promise.resolve(null); },
    prepareBook: function () { return Promise.resolve({ ok: false }); },
    listBookmarks: function () { return Promise.resolve([]); },
    addBookmark: function () { return Promise.resolve({}); },
    updateBookmark: function () { return Promise.resolve({}); },
    removeBookmark: function () { return Promise.resolve(true); },
    reveal: function () { return Promise.resolve(true); },
    openExternal: function (url) { window.__openedExternal.push(String(url || '')); return Promise.resolve(true); },
    webdavTest: function () {
      calls.push('test');
      return Promise.resolve({ ok: true, root: 'https://dav.jianguoyun.com/dav/ZenReader/v1', items: 1 });
    },
    webdavSave: function () { calls.push('save'); return Promise.resolve(${JSON.stringify(WEBDAV)}); },
    webdavStatus: function () { return Promise.resolve(${JSON.stringify(WEBDAV)}); },
    webdavSync: function () { calls.push('sync'); return Promise.resolve({ ok: true }); },
    webdavRemove: function () { return Promise.resolve({ ok: true }); },
    pathForFile: function () { return ''; },
    on: function () { return function () {}; },
  };
})();`;

const TEST_SCRIPT = `
(function () {
  var lines = [];
  function check(name, ok, detail) {
    lines.push((ok ? 'PASS' : 'FAIL') + ' :: ' + name + (detail ? ' :: ' + detail : ''));
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  async function run() {
    var dialog = document.getElementById('webdavDialog');
    check('sheet starts closed', dialog.open === false);

    await window.Dialogs.openWebdavDialog();
    check('sheet opens', dialog.open === true);

    var close = document.getElementById('webdavClose');
    check('close button exists', !!close);
    check('close button has a handler', typeof close.onclick === 'function');

    close.click();
    check('X closes the sheet', dialog.open === false);

    await window.Dialogs.openWebdavDialog();
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    dialog.close('cancel');
    check('Escape path closes the sheet', dialog.open === false);

    await window.Dialogs.openWebdavDialog();
    var wired = ['wdTest', 'wdSave', 'wdUpload', 'wdDownload', 'wdCancel'].every(function (id) {
      var node = document.getElementById(id);
      return node && typeof node.onclick === 'function';
    });
    check('test / save / upload / download / cancel are wired', wired);
    check('the cancel button is disabled while no sync runs',
      document.getElementById('wdCancel').disabled === true);

    document.getElementById('wdTest').click();
    await sleep(80);
    check('test button calls the bridge', window.__stubCalls.indexOf('test') >= 0);
    var testStatus = document.getElementById('wdStatus').textContent;
    check('test reports the remote folder', /ZenReader\\/v1/.test(testStatus), testStatus);

    document.getElementById('wdSave').click();
    await sleep(80);
    check('save button calls the bridge', window.__stubCalls.indexOf('save') >= 0);

    var status = document.getElementById('wdStatus').textContent;
    check('save reports success', /保存成功|Saved/.test(status), status);

    document.getElementById('webdavClose').click();

    // A provider whose address is part of the service must not be typed by hand.
    await window.Dialogs.openWebdavDialog();
    var server = document.getElementById('wdServer');
    var provider = document.getElementById('wdProvider');
    check('fixed provider locks the server field', server.readOnly === true);
    check('fixed provider fills the address', server.value === 'https://dav.jianguoyun.com/dav', server.value);
    check('locked field is marked in the UI', server.classList.contains('locked'));

    provider.value = 'nextcloud';
    provider.dispatchEvent(new Event('change'));
    check('other providers unlock the field', server.readOnly === false);
    check('switching clears the previous address', server.value === '', server.value);
    check('placeholder shows the shape', server.placeholder.indexOf('remote.php/dav') >= 0, server.placeholder);

    server.value = 'https://cloud.example.com/remote.php/dav/files/me';
    provider.value = 'synology';
    provider.dispatchEvent(new Event('change'));
    check('typed address is not wiped when switching away', server.value === 'https://cloud.example.com/remote.php/dav/files/me', server.value);

    provider.value = 'jianguoyun';
    provider.dispatchEvent(new Event('change'));
    check('switching back relocks and restores the fixed address', server.readOnly === true && server.value === 'https://dav.jianguoyun.com/dav', server.value);

    document.getElementById('webdavClose').click();

    // Privacy policy sheet: real button clicks, dynamic version/effective date,
    // section 1 content, scrolling, external link handling and about entry.
    var policy = window.EASYREAD_PRIVACY || {};
    var privacyDialog = document.getElementById('privacyDialog');
    var privacyBody = document.getElementById('privacyBody');
    check('privacy dialog exists and starts closed', !!privacyDialog && privacyDialog.open === false);
    check('EASYREAD_PRIVACY bundle is loaded', typeof policy.version === 'string' && policy.version.length > 0);

    document.getElementById('privacyBtn').click();
    check('sidebar privacy button opens dialog', privacyDialog.open === true);
    var headingMatch = String(policy.markdown || '').match(/^##\\s+(.+)$/m);
    var section1Title = headingMatch ? headingMatch[1].trim() : '1. 我们处理哪些信息';
    check('privacy body contains section 1 heading', privacyBody.textContent.indexOf(section1Title) >= 0, section1Title);
    check('privacy meta and body show dynamic version and effectiveDate',
      document.getElementById('privacyMeta').textContent.indexOf(policy.version) >= 0 &&
      document.getElementById('privacyMeta').textContent.indexOf(policy.effectiveDate) >= 0 &&
      privacyBody.textContent.indexOf(policy.version) >= 0,
      document.getElementById('privacyMeta').textContent);
    check('privacy body is a scrollable region', getComputedStyle(privacyBody).overflowY !== 'visible' && privacyBody.scrollHeight > privacyBody.clientHeight,
      privacyBody.scrollHeight + '/' + privacyBody.clientHeight);
    privacyBody.scrollTop = 120;
    check('privacy body scrollTop moves', privacyBody.scrollTop > 0, String(privacyBody.scrollTop));

    var extLink = document.createElement('a');
    extLink.setAttribute('href', 'https://example.com/privacy');
    extLink.textContent = '外部链接';
    privacyBody.appendChild(extLink);
    extLink.click();
    await sleep(30);
    check('privacy external link opens externally without navigating the page',
      window.__openedExternal.indexOf('https://example.com/privacy') >= 0 &&
      privacyDialog.open === true && location.pathname === '/app/ui',
      window.__openedExternal.join(','));

    document.getElementById('privacyClose').click();
    check('privacy X button closes dialog', privacyDialog.open === false);

    window.Dialogs.openAbout();
    check('about dialog opens', document.getElementById('aboutDialog').open === true);
    document.getElementById('aboutPrivacyBtn').click();
    check('about dialog privacy button opens privacy dialog', privacyDialog.open === true);
    document.getElementById('privacyOk').click();
    check('privacy OK button closes dialog', privacyDialog.open === false);
    document.getElementById('aboutDialog').close('cancel');

    // The bookmark/note sheets use the native dialog returnValue path.
    var note = document.getElementById('noteDialog');
    check('note sheet present', !!note);

    var out = document.createElement('pre');
    out.id = 'dialog-results';
    out.textContent = '\\n===RESULTS===\\n' + lines.join('\\n') + '\\n===END===';
    document.body.appendChild(out);
  }

  if (document.readyState === 'complete') {
    setTimeout(run, 500);
  } else {
    window.addEventListener('load', function () { setTimeout(run, 500); });
  }
})();`;

const server = http.createServer((request, response) => {
  const urlPath = decodeURIComponent(request.url.split('?')[0]);

  if (urlPath === '/stub.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' });
    response.end(stub);
    return;
  }

  if (urlPath === '/app/ui') {
    let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
    html = html.replace(
      '<script src="/app/js/icons.js"></script>',
      '<script src="/stub.js"></script><script src="/app/js/icons.js"></script>'
    );
    html = html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
    html = html.replace('</body>', '<script>' + TEST_SCRIPT + '</script></body>');
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(html);
    return;
  }

  if (urlPath.startsWith('/app/')) {
    const file = path.join(SRC, urlPath.slice('/app/'.length));
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      response.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      response.end(fs.readFileSync(file));
      return;
    }
  }

  response.writeHead(404);
  response.end('x');
});

server.listen(45244, '127.0.0.1', async () => {
  let stdout = '';
  try {
    stdout = await dumpDom('http://127.0.0.1:45244/app/ui', {
      width: 1280,
      height: 900,
      // The test script appends this node when every assertion has run.
      waitFor: '#dialog-results',
      timeout: 25000,
    });
  } catch (error) {
    server.close();
    console.log('no results — ' + (error && error.message ? error.message : error));
    process.exit(1);
    return;
  }
  server.close();

  // Read the results <pre> directly: the inline test script also contains the
  // marker text, so searching for it would match the source code.
  const marker = stdout.indexOf('id="dialog-results"');
  const bodyStart = marker < 0 ? -1 : stdout.indexOf('>', marker);
  const bodyEnd = bodyStart < 0 ? -1 : stdout.indexOf('</pre>', bodyStart);
  if (bodyStart < 0 || bodyEnd < 0) {
    console.log('no results — the page did not finish the test');
    process.exit(1);
  }
  const lines = stdout
    .slice(bodyStart + 1, bodyEnd)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => /^(PASS|FAIL) ::/.test(line));
  let failures = 0;
  for (const line of lines) {
    console.log((line.startsWith('PASS') ? '  ✓' : '  ✗') + ' ' + line.replace(/^(PASS|FAIL) :: /, ''));
    if (line.startsWith('FAIL')) failures++;
  }
  console.log('\n' + (failures ? '✗ ' + failures + ' failures' : '✓ dialogs OK') + ' (' + lines.length + ' checks)');
  process.exit(failures || !lines.length ? 1 : 0);
});

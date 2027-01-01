'use strict';

/**
 * The reader theme picker opens a menu listing every theme, marks the current
 * one, and applies the chosen theme — it is not click-to-cycle only.
 * Run only this suite with: node tools/theme-menu-test.js
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { dumpDom } = require('./chromium');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const PORT = 45262;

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
  readerTheme: 'paper',
  readerPublisherStyles: false,
  sidebarHidden: false,
  windowBounds: null,
};

const WEBDAV = {
  enabled: false,
  provider: 'jianguoyun',
  server: '',
  username: '',
  remoteLayout: 'easyread',
  autoSync: true,
  configured: false,
  hasPassword: false,
  lastSyncAt: null,
  providers: {},
};

const STUB = `(function () {
  var prefs = ${JSON.stringify(PREFS)};
  window.__prefs = prefs;
  window.__setPrefsCalls = [];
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
    setPrefs: function (patch) {
      Object.assign(prefs, patch || {});
      window.__setPrefsCalls.push(JSON.parse(JSON.stringify(patch || {})));
      return Promise.resolve(prefs);
    },
    on: function () { return function () {}; },
    onOpenPaths: function () { return function () {}; },
  };
})();`;

const TEST_SCRIPT = `
(function () {
  var lines = [];
  function check(name, ok, detail) {
    lines.push((ok ? 'PASS' : 'FAIL') + ' :: ' + name + (detail ? ' :: ' + detail : ''));
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function menu() { return document.getElementById('contextMenu'); }
  function menuItems() {
    var nodes = menu().querySelectorAll('button');
    return Array.prototype.slice.call(nodes).map(function (n) { return n.textContent; });
  }
  function findItem(fragment) {
    return Array.prototype.slice.call(menu().querySelectorAll('button')).find(function (n) {
      return n.textContent.indexOf(fragment) >= 0;
    });
  }
  function openMenu() {
    document.getElementById('themeBtn').click();
  }

  async function run() {
    await sleep(250);

    // 1. Clicking the button opens a list instead of only cycling.
    openMenu();
    await sleep(50);
    check('clicking the theme button opens the menu', !menu().classList.contains('hidden'));
    var texts = menuItems();
    check('all four themes are listed', ['纸白', '米黄', '浅绿', '夜间'].every(function (label) {
      return texts.some(function (t) { return t.indexOf(label) >= 0; });
    }), texts.join(' | '));
    check('the current theme is marked', !!findItem('纸白') && findItem('纸白').textContent.indexOf('✓') >= 0);
    check('a "next theme" entry is offered too', !!findItem('下一个主题'));

    // 2. Picking a theme applies it, stores it and closes the menu.
    findItem('浅绿').click();
    await sleep(50);
    check('choosing a theme applies it', window.__prefs.readerTheme === 'green', window.__prefs.readerTheme);
    check('choosing a theme closes the menu', menu().classList.contains('hidden'));
    check('the chosen theme is applied to the page root',
      document.documentElement.getAttribute('data-theme') === 'green',
      String(document.documentElement.getAttribute('data-theme')));
    check('the chosen theme is persisted through the bridge',
      window.__setPrefsCalls.some(function (c) { return c.readerTheme === 'green'; }));

    // 3. Reopening marks the new choice.
    openMenu();
    await sleep(30);
    check('reopening marks the chosen theme', findItem('浅绿').textContent.indexOf('✓') >= 0 &&
      findItem('纸白').textContent.indexOf('✓') < 0, menuItems().join(' | '));

    // 4. "Next theme" still cycles for the keyboard shortcut.
    findItem('下一个主题').click();
    await sleep(40);
    check('"next theme" still cycles', window.__prefs.readerTheme === 'night', window.__prefs.readerTheme);

    // 5. Legacy stored values still map onto the new names.
    window.__prefs.readerTheme = 'dark';
    window.Reader.applyTheme();
    openMenu();
    await sleep(30);
    check('an old "dark" setting is shown as 夜间', findItem('夜间').textContent.indexOf('✓') >= 0);

    var out = document.createElement('pre');
    out.id = 'theme-menu-results';
    out.textContent = '\\n' + lines.join('\\n') + '\\n';
    document.body.appendChild(out);
  }

  window.addEventListener('error', function (event) {
    var out = document.createElement('pre');
    out.id = 'theme-menu-results';
    out.textContent = '\\nFAIL :: test script error :: ' + (event.message || '') + '\\n';
    document.body.appendChild(out);
  });

  run();
})();
`;

const server = http.createServer((request, response) => {
  const urlPath = decodeURIComponent(request.url.split('?')[0]);

  if (urlPath === '/stub.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' });
    response.end(STUB);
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
    if (file.startsWith(SRC) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      response.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      response.end(fs.readFileSync(file));
      return;
    }
  }

  response.writeHead(404);
  response.end('x');
});

server.listen(PORT, '127.0.0.1', async () => {
  let stdout = '';
  try {
    stdout = await dumpDom('http://127.0.0.1:' + PORT + '/app/ui', {
      width: 1280,
      height: 900,
      waitFor: '#theme-menu-results',
      timeout: 25000,
    });
  } catch (error) {
    server.close();
    console.log('no results — ' + (error && error.message ? error.message : error));
    process.exit(1);
    return;
  }
  server.close();

  const marker = stdout.indexOf('id="theme-menu-results"');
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
  console.log('\n' + (failures ? '✗ ' + failures + ' failures' : '✓ theme menu OK') + ' (' + lines.length + ' checks)');
  process.exit(failures || !lines.length ? 1 : 0);
});

'use strict';

/**
 * Reads back computed styles from the rendered chrome, which makes theme and
 * sizing problems visible without eyeballing a screenshot.
 *
 * Run: node tools/style-probe.js dark
 *      node tools/style-probe.js light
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

const BOOKS = [
  {
    id: 'b1',
    path: 'C:\\Books\\a.epub',
    title: '测试书',
    author: '作者',
    format: 'EPUB',
    progress: 0.5,
    addedAt: Date.now(),
    lastOpenedAt: Date.now(),
    source: 'folder',
  },
];

const stub = `(function () {
  var params = new URLSearchParams(location.search);
  var prefs = ${JSON.stringify(PREFS)};
  if (params.get('theme')) prefs.readerTheme = params.get('theme');
  window.__prefs = prefs;
  var books = ${JSON.stringify(BOOKS)};
  window.easyread = {
    bootstrap: function () {
      return Promise.resolve({
        language: 'zh',
        prefs: prefs,
        books: books,
        folderPath: 'C:\\\\Books',
        recentFolders: [],
        webdav: { configured: false, providers: {} },
        supportDir: '',
        version: '1',
      });
    },
    setPrefs: function () { return Promise.resolve(prefs); },
    pickFolder: function () { return Promise.resolve(null); },
    scan: function () { return Promise.resolve({ books: books, folder: 'C:\\\\Books' }); },
    importBooks: function () { return Promise.resolve([]); },
    addPaths: function () { return Promise.resolve([]); },
    updateBook: function () { return Promise.resolve(true); },
    saveProgress: function () { return Promise.resolve(true); },
    touchBook: function () { return Promise.resolve(true); },
    removeBook: function () { return Promise.resolve({ ok: true }); },
    clearShelf: function () { return Promise.resolve(books); },
    coverFor: function () { return Promise.resolve(null); },
    prepareBook: function () { return Promise.resolve({ ok: false }); },
    listBookmarks: function () { return Promise.resolve([]); },
    addBookmark: function () { return Promise.resolve({}); },
    updateBookmark: function () { return Promise.resolve({}); },
    removeBookmark: function () { return Promise.resolve(true); },
    reveal: function () { return Promise.resolve(true); },
    openExternal: function () { return Promise.resolve(true); },
    webdavTest: function () { return Promise.resolve({ ok: true }); },
    webdavSave: function () { return Promise.resolve({}); },
    webdavStatus: function () { return Promise.resolve({ configured: false, providers: {} }); },
    webdavSync: function () { return Promise.resolve({ ok: true }); },
    webdavRemove: function () { return Promise.resolve({ ok: true }); },
    pathForFile: function () { return ''; },
    on: function () { return function () {}; },
  };

  window.__probe = function () {
    var out = [];
    function read(selector, label) {
      var element = document.querySelector(selector);
      if (!element) {
        out.push(label + ' :: MISSING');
        return;
      }
      var style = getComputedStyle(element);
      var rect = element.getBoundingClientRect();
      out.push(
        label +
          ' :: bg=' + style.backgroundColor +
          ' color=' + style.color +
          ' border=' + style.borderColor +
          ' size=' + Math.round(rect.width) + 'x' + Math.round(rect.height)
      );
    }
    read('#sidebar', 'sidebar');
    read('#libraryBar', 'libraryBar');
    read('#syncBtn', 'syncBtn');
    read('#importBtn', 'importBtn');
    read('#layoutBtn', 'layoutBtn');
    read('.book-row .row-title', 'rowTitle');
    read('.book-row .row-detail', 'rowDetail');
    read('.reader-toolbar', 'toolbar');
    read('#tocBtn', 'tocBtn');
    read('#themeBtn', 'themeBtn');
    var root = getComputedStyle(document.documentElement);
    out.push(
      'vars :: btn-bg=' + root.getPropertyValue('--btn-bg') +
        ' sidebar-bg=' + root.getPropertyValue('--sidebar-bg') +
        ' chrome=' + document.documentElement.getAttribute('data-chrome')
    );
    var node = document.createElement('pre');
    node.id = 'probe';
    node.textContent = '\\n===PROBE===\\n' + out.join('\\n') + '\\n===ENDPROBE===';
    document.body.appendChild(node);
  };

  // Run the probe as soon as the shelf has been rendered, so the DOM dump
  // that follows the load event already contains the measurements. This
  // script is injected at the end of <body>, so DOMContentLoaded may already
  // have fired — observe immediately instead of waiting for it.
  var fired = false;
  var observer = new MutationObserver(function () {
    if (fired) return;
    if (!document.querySelector('.book-row')) return;
    fired = true;
    observer.disconnect();
    window.__probe();
  });
  observer.observe(document.body, { childList: true, subtree: true });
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
    html = html.replace(
      '</body>',
      '<script>setTimeout(function () { window.__probe(); }, 1200);</script></body>'
    );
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

server.listen(45240, '127.0.0.1', async () => {
  const url = 'http://127.0.0.1:45240/app/ui?theme=' + (process.argv[2] || 'dark');
  let stdout = '';
  try {
    stdout = await dumpDom(url, { width: 1360, height: 900, waitForText: '#probe', timeout: 15000 });
  } catch {
    stdout = '';
  }
  server.close();
  const start = stdout.indexOf('===PROBE===');
  const end = stdout.indexOf('===ENDPROBE===', start);
  if (start >= 0) {
    console.log(stdout.slice(start + 11, end));
  } else {
    console.log('no probe output');
    if (process.env.EASYREAD_DEBUG) console.log('DOM: ' + stdout.slice(0, 600) + '\n...TAIL...\n' + stdout.slice(-900));
  }
});

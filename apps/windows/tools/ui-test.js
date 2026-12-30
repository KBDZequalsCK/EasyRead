'use strict';

/**
 * Renders the application chrome in headless Edge with a stubbed bridge and
 * saves screenshots, so layout and theming can be checked without launching
 * the packaged app.
 *
 * Run: node tools/ui-test.js
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { screenshot } = require('./chromium');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'work');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const now = Date.now();

const BOOKS = [
  {
    id: 'b1',
    path: 'C:\\Books\\玫瑰的名字.epub',
    title: '玫瑰的名字',
    author: '翁贝托·埃科',
    format: 'EPUB',
    progress: 0.1745,
    textProgress: 0.1745,
    addedAt: now - 900000,
    lastOpenedAt: now - 60000,
    source: 'folder',
  },
  {
    id: 'b2',
    path: 'C:\\Books\\心理罪.mobi',
    title: '心理罪',
    author: '雷米',
    format: 'MOBI',
    progress: 0.3046,
    textProgress: 0.3046,
    addedAt: now - 800000,
    lastOpenedAt: now - 120000,
    source: 'folder',
  },
  {
    id: 'b3',
    path: 'C:\\Books\\隆美尔战时文件.azw3',
    title: '隆美尔战时文件',
    author: '李德·哈特',
    format: 'AZW3',
    progress: 0.0621,
    textProgress: 0.0621,
    addedAt: now - 700000,
    lastOpenedAt: now - 240000,
    source: 'folder',
  },
  {
    id: 'b4',
    path: 'C:\\Books\\吃.txt',
    title: '吃',
    author: '',
    format: 'TXT',
    progress: 0.0021,
    textProgress: 0.0021,
    addedAt: now - 600000,
    lastOpenedAt: now - 400000,
    source: 'folder',
  },
  {
    id: 'b5',
    path: 'C:\\Books\\影后成双.epub',
    title: '影后成双',
    author: '叶涩',
    format: 'EPUB',
    progress: 0,
    textProgress: null,
    addedAt: now - 500000,
    lastOpenedAt: null,
    source: 'webdav',
  },
  {
    id: 'b6',
    path: 'C:\\Books\\海葵.cbz',
    title: '海葵',
    author: '贝客邦',
    format: 'CBZ',
    progress: 0.51,
    textProgress: 0.51,
    addedAt: now - 400000,
    lastOpenedAt: now - 300000,
    source: 'folder',
  },
];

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

const STUB = `
(function () {
  var params = new URLSearchParams(location.search);
  var prefs = ${JSON.stringify(PREFS)};
  if (params.get('theme')) prefs.readerTheme = params.get('theme');
  if (params.get('mode')) prefs.shelfDisplayMode = params.get('mode');
  if (params.get('sidebar') === 'hidden') prefs.sidebarHidden = true;
  window.__prefs = prefs;
  var books = ${JSON.stringify(BOOKS)};
  var callbacks = {};
  window.easyread = {
    bootstrap: function () {
      return Promise.resolve({
        language: prefs.language,
        prefs: prefs,
        books: books,
        folderPath: 'C:\\\\Books',
        recentFolders: ['C:\\\\Books'],
        webdav: {
          enabled: true,
          provider: 'jianguoyun',
          server: 'https://dav.jianguoyun.com/dav',
          username: 'reader@example.com',
          remoteLayout: 'zenreader',
          autoSync: true,
          configured: true,
          hasPassword: true,
          lastSyncAt: Date.now() - 3600000,
          providers: {},
        },
        supportDir: 'C:\\\\AppData\\\\Roaming\\\\EasyRead',
        version: '1.0.0',
      });
    },
    setPrefs: function (patch) { Object.assign(prefs, patch || {}); return Promise.resolve(prefs); },
    pickFolder: function () { return Promise.resolve(null); },
    scan: function () { return Promise.resolve({ books: books, folder: 'C:\\\\Books' }); },
    importBooks: function () { return Promise.resolve([]); },
    addPaths: function () { return Promise.resolve([]); },
    updateBook: function () { return Promise.resolve(true); },
    saveProgress: function () { return Promise.resolve(true); },
    touchBook: function () { return Promise.resolve(true); },
    removeBook: function () { return Promise.resolve({ ok: true }); },
    clearShelf: function () { return Promise.resolve(books); },
    coverFor: function (options) {
      if (/\.(mobi|azw3)$/i.test(options.path)) {
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="#d8b36a"/><circle cx="150" cy="165" r="82" fill="#f4e9c9"/><path d="M45 310h210" stroke="#6d5530" stroke-width="8"/></svg>';
        return Promise.resolve('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
      }
      return Promise.resolve(null);
    },
    prepareBook: function () { return Promise.resolve({ ok: false, error: 'stub' }); },
    listBookmarks: function () { return Promise.resolve([]); },
    addBookmark: function () { return Promise.resolve({}); },
    updateBookmark: function () { return Promise.resolve({}); },
    removeBookmark: function () { return Promise.resolve(true); },
    reveal: function () { return Promise.resolve(true); },
    openExternal: function () { return Promise.resolve(true); },
    webdavTest: function () { return Promise.resolve({ ok: true }); },
    webdavSave: function () { return Promise.resolve({}); },
    webdavStatus: function () { return Promise.resolve(window.__lastWebdav); },
    webdavSync: function () { return Promise.resolve({ ok: true }); },
    webdavRemove: function () { return Promise.resolve({ ok: true }); },
    pathForFile: function () { return ''; },
    on: function (channel, handler) {
      callbacks[channel] = handler;
      return function () {};
    },
  };

  // The WebDAV status stub needs the same shape as the real IPC reply.
  window.__lastWebdav = {
    enabled: true,
    provider: 'jianguoyun',
    server: 'https://dav.jianguoyun.com/dav',
    username: 'reader@example.com',
    remoteLayout: 'zenreader',
    autoSync: true,
    configured: true,
    hasPassword: true,
    lastSyncAt: Date.now() - 3600000,
    providers: {
      jianguoyun: { name: '坚果云', server: 'https://dav.jianguoyun.com/dav', hint: '坚果云需要在网页端生成应用密码。' },
      nextcloud: { name: 'Nextcloud', server: '', hint: '填写账号根目录。' },
      infinicloud: { name: 'InfiniCLOUD', server: '', hint: '' },
      synology: { name: '群晖', server: '', hint: '' },
      custom: { name: '自定义 WebDAV', server: '', hint: '' },
    },
  };
})();
`;

function serve(port) {
  const server = http.createServer((request, response) => {
    const urlPath = decodeURIComponent(request.url.split('?')[0]);

    if (urlPath === '/stub.js') {
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      response.end(STUB);
      return;
    }

    if (urlPath === '/app/ui' || urlPath === '/') {
      let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
      html = html.replace(
        '<script src="/app/js/icons.js"></script>',
        '<script src="/stub.js"></script><script src="/app/js/icons.js"></script>'
      );
      // The stub needs a CSP nonce-free path, so relax script-src for the test.
      html = html.replace(
        "script-src 'self'",
        "script-src 'self' 'unsafe-inline'"
      );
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
    response.end('not found');
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

async function shoot(url, output, width, height) {
  await screenshot(url, output, { width, height, timeout: 15000 });
  return output;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const port = 45232;
  const server = await serve(port);
  const base = 'http://127.0.0.1:' + port + '/app/ui';

  if (process.argv[2] === 'zoom') {
    await shoot(base + '?theme=' + (process.argv[3] || 'dark'), path.join(OUT, 'ui-zoom.png'), 560, 320);
    server.close();
    console.log('wrote work/ui-zoom.png');
    return;
  }

  await shoot(base, path.join(OUT, 'ui-light.png'), 1360, 900);
  await shoot(base + '?mode=covers', path.join(OUT, 'ui-covers.png'), 1360, 900);
  await shoot(base + '?theme=dark', path.join(OUT, 'ui-dark.png'), 1360, 900);
  await shoot(base + '?theme=dark&mode=covers', path.join(OUT, 'ui-dark-covers.png'), 1360, 900);

  server.close();
  console.log('wrote work/ui-*.png');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

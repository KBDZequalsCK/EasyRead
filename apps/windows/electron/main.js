'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, shell, protocol, net, nativeTheme, screen } = require('electron');

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { Readable } = require('stream');

const { library, prefs, bookmarks, supportDir } = require('./store');
const books = require('./books');
const webdav = require('./webdav');
const { mergeScan } = require('./library-scan');
const { isPathInside } = require('./formats/util');

const APP_URL = 'easyread://local/app/index.html';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'easyread',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      bypassCSP: false,
    },
  },
]);

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');

// Development switches (`--capture`, `--demo-*`) exist so the packaged UI can
// be verified headlessly. A shipped build ignores them unless EASYREAD_DEV=1.
const DEV_SWITCHES = !app.isPackaged || process.env.EASYREAD_DEV === '1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.xhtml': 'application/xhtml+xml; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ncx': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pfb': 'application/x-font-type1',
  '.txt': 'text/plain; charset=utf-8',
};

function mimeFor(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function fileResponse(filePath, request) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (stat.isDirectory()) return new Response('Not found', { status: 404 });

  const type = mimeFor(filePath);
  const range = request && request.headers ? request.headers.get('range') : null;
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (start <= end) {
        const stream = fs.createReadStream(filePath, { start, end });
        return new Response(Readable.toWeb(stream), {
          status: 206,
          headers: {
            'content-type': type,
            'content-length': String(end - start + 1),
            'content-range': `bytes ${start}-${end}/${stat.size}`,
            'accept-ranges': 'bytes',
            'access-control-allow-origin': '*',
            'cache-control': 'no-cache',
          },
        });
      }
    }
  }
  const stream = fs.createReadStream(filePath);
  return new Response(Readable.toWeb(stream), {
    status: 200,
    headers: {
      'content-type': type,
      'content-length': String(stat.size),
      'accept-ranges': 'bytes',
      'access-control-allow-origin': '*',
      'cache-control': 'no-cache',
    },
  });
}

function registerProtocol() {
  protocol.handle('easyread', async (request) => {
    const url = new URL(request.url);
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return new Response('Bad URL', { status: 400 });
    }
    if (pathname.includes('\0')) return new Response('Bad URL', { status: 400 });
    const segments = pathname.split('/').filter(Boolean);

    if (!segments.length) return new Response('Not found', { status: 404 });

    // App assets.
    if (segments[0] === 'app') {
      const relative = segments.slice(1).join('/') || 'index.html';
      const target = path.resolve(SRC, relative);
      if (!isPathInside(SRC, target)) return new Response('Forbidden', { status: 403 });
      return fileResponse(target, request);
    }

    if (segments[0] === 'reader') {
      const base = path.join(SRC, 'reader');
      const relative = segments.slice(1).join('/');
      const target = path.resolve(base, relative);
      if (!isPathInside(base, target)) return new Response('Forbidden', { status: 403 });
      return fileResponse(target, request);
    }

    // A prepared book's rendered page and its assets.
    if (segments[0] === 'cache' && segments[1]) {
      const entry = books.lookup(segments[1]);
      const relative = segments.slice(2).join('/');
      const root = books.cacheRoot();
      const base = entry ? entry.dir : path.resolve(root, segments[1]);
      const target = path.resolve(base, relative);
      if (!isPathInside(root, base) || !isPathInside(base, target)) {
        return new Response('Forbidden', { status: 403 });
      }
      return fileResponse(target, request);
    }

    // Comic pages are read straight out of the archive on demand.
    if (segments[0] === 'zip' && segments[1] && segments[2] === 'page' && segments[3] !== undefined) {
      const entry = books.lookup(segments[1]);
      if (!entry || entry.format !== 'cbz') return new Response('Not found', { status: 404 });
      if (!/^(?:0|[1-9]\d*)$/.test(segments[3])) return new Response('Invalid page', { status: 400 });
      const index = Number(segments[3]);
      if (!Number.isSafeInteger(index)) return new Response('Invalid page', { status: 400 });
      try {
        const { ZipFile } = require('./zip');
        const { naturalCompare } = require('./formats/util');
        if (!entry.zip) {
          if (!entry.zipPromise) {
            entry.zipPromise = ZipFile.open(entry.source)
              .then((zip) => {
                entry.zip = zip;
                entry.pages = zip.names
                  .filter((name) => /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(name) && !name.startsWith('__MACOSX'))
                  .sort(naturalCompare);
                return zip;
              })
              .catch((error) => {
                if (entry.zip) entry.zip.close();
                entry.zip = null;
                entry.zipPromise = null;
                throw error;
              });
          }
          await entry.zipPromise;
        }
        const name = entry.pages[index];
        if (!name) return new Response('Not found', { status: 404 });
        const buffer = await entry.zip.read(name);
        return new Response(buffer, {
          status: 200,
          headers: {
            'content-type': mimeFor(name),
            'access-control-allow-origin': '*',
            'cache-control': 'max-age=3600',
          },
        });
      } catch (error) {
        return new Response(String(error), { status: 500 });
      }
    }

    // The raw book file, used by the PDF viewer.
    if (segments[0] === 'source' && segments[1]) {
      const entry = books.lookup(segments[1]);
      if (!entry) return new Response('Not found', { status: 404 });
      return fileResponse(entry.source, request);
    }

    return new Response('Not found', { status: 404 });
  });
}

// ------------------------------------------------------------------ window

let mainWindow = null;
const pendingOpenPaths = [];

/**
 * Restore the last window geometry without trusting it blindly. A stored
 * position may belong to a monitor that is no longer attached — undocked
 * laptop, unplugged projector, or the same screen after a DPI change — and
 * opening the reader off-screen looks exactly like "the app will not start".
 */
function resolveWindowBounds(saved) {
  const displays = screen.getAllDisplays();
  let width = Math.round(Number(saved.width) || 1360);
  let height = Math.round(Number(saved.height) || 900);
  let x = typeof saved.x === 'number' ? Math.round(saved.x) : null;
  let y = typeof saved.y === 'number' ? Math.round(saved.y) : null;
  let area = screen.getPrimaryDisplay().workArea;

  if (x !== null && y !== null) {
    const host = displays.find((display) => {
      const box = display.workArea;
      return (
        x >= box.x - 32 &&
        x + 200 <= box.x + box.width &&
        y >= box.y - 32 &&
        y + 120 <= box.y + box.height
      );
    });
    if (host) area = host.workArea;
    else {
      x = null;
      y = null;
    }
  }

  width = Math.min(Math.max(900, width), area.width);
  height = Math.min(Math.max(600, height), area.height);
  if (x !== null) x = Math.min(Math.max(x, area.x), area.x + area.width - width);
  if (y !== null) y = Math.min(Math.max(y, area.y), area.y + area.height - height);
  return {
    width,
    height,
    x: x === null ? undefined : x,
    y: y === null ? undefined : y,
  };
}

function createWindow() {
  const saved = prefs.data.windowBounds || {};
  const bounds = resolveWindowBounds(saved);

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 860,
    minHeight: 560,
    show: false,
    backgroundColor: '#ffffff',
    title: 'EasyRead',
    titleBarStyle: 'default',
    autoHideMenuBar: false,
    icon: path.join(ROOT, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      webSecurity: true,
    },
  });

  mainWindow.loadURL(APP_URL);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (prefs.data.windowBounds && prefs.data.windowBounds.maximized) {
      mainWindow.maximize();
    }
  });

  // Development aid: `--capture=<file>` saves a screenshot and quits, which is
  // how the packaged UI is verified without a human looking at the screen.
  const captureArg = DEV_SWITCHES ? process.argv.find((arg) => arg.startsWith('--capture=')) : null;
  if (captureArg) {
    const target = captureArg.split('=').slice(1).join('=');
    const delay = Number((process.argv.find((arg) => arg.startsWith('--capture-delay=')) || '').split('=')[1]) || 3800;
    if (process.argv.includes('--demo-open')) {
      setTimeout(() => {
        mainWindow.webContents.executeJavaScript(
          `(function(){var node=document.querySelector('#shelfList .book-row, #shelfList .cover-cell');if(!node)return false;node.click();return true;})()`
        );
      }, 700);
    }
    if (process.argv.includes('--demo-webdav')) {
      setTimeout(() => send('menu:webdav-settings'), Math.max(600, delay - 2600));
    }
    if (process.argv.includes('--demo-toc')) {
      setTimeout(() => send('menu:toc'), Math.max(900, delay - 2200));
    }
    const demoMode = (process.argv.find((arg) => arg.startsWith('--demo-mode=')) || '').split('=')[1];
    const demoPage = Number((process.argv.find((arg) => arg.startsWith('--demo-page=')) || '').split('=')[1]);
    if (demoMode || demoPage) {
      setTimeout(() => {
        mainWindow.webContents.executeJavaScript(`(function(){
          var api = document.getElementById('bookFrame').contentWindow.easyread;
          if (!api) return false;
          if (${JSON.stringify(demoMode || '')}) api.setMode(${JSON.stringify(demoMode || '')});
          if (${demoPage || 0}) api.goToPage(${demoPage || 0}, false);
          return true;
        })()`);
      }, Math.max(1500, delay - 3000));
    }
    const demoHover = (process.argv.find((arg) => arg.startsWith('--demo-hover=')) || '').split('=')[1];
    if (demoHover) {
      setTimeout(async () => {
        try {
          const point = await mainWindow.webContents.executeJavaScript(`(function(){
            var frame = document.getElementById('bookFrame');
            var zone = frame.contentWindow.document.querySelector('.easyread-turn-zone[data-direction=${JSON.stringify(demoHover)}]');
            if (!zone) return null;
            var rect = zone.getBoundingClientRect();
            var outer = frame.getBoundingClientRect();
            return { x: outer.left + rect.left + rect.width / 2, y: outer.top + rect.top + rect.height / 2 };
          })()`);
          if (point) mainWindow.webContents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y });
        } catch (error) {
          console.error('[capture] hover failed', error);
        }
      }, Math.max(1800, delay - 1800));
    }
    const dumpIndex = process.argv.findIndex((arg) => arg === '--dump-progress');
    if (dumpIndex >= 0) {
      const dumpPath = process.argv[dumpIndex + 1];
      setTimeout(async () => {
        try {
          const raw = await mainWindow.webContents.executeJavaScript(`(async function(){
            try {
              var api = document.getElementById('bookFrame').contentWindow.easyread;
              var frameDoc = document.getElementById('bookFrame').contentWindow.document;
              var stage = frameDoc.getElementById('stage');
              var info = {
                progress: window.Reader.getProgress(),
                anchor: await window.Reader.currentAnchor(),
                activeIndex: window.Reader.activeChapterIndex(),
                chapters: (window.Reader.getMeta() ? 1 : 0),
                frame: api ? await api.getProgress() : null,
                scrollTop: stage ? stage.scrollTop : null,
                turnZones: api ? Array.prototype.map.call(frameDoc.querySelectorAll('.easyread-turn-zone'), function(zone) {
                  var arrow = zone.querySelector('.easyread-turn-arrow');
                  return { direction: zone.dataset.direction, display: getComputedStyle(zone).display, opacity: arrow ? getComputedStyle(arrow).opacity : '' };
                }) : [],
                covers: Array.prototype.map.call(document.querySelectorAll('.cover-art'), function(art) {
                  var image = art.querySelector('img');
                  var fallback = art.querySelector('.cover-fallback');
                  return { hasImage: !!image, fallbackDisplay: fallback ? getComputedStyle(fallback).display : '', artWidth: art.getBoundingClientRect().width, imageWidth: image ? image.getBoundingClientRect().width : 0 };
                })
              };
              return JSON.stringify(info);
            } catch (e) { return JSON.stringify({ error: String(e) }); }          })()`);
          const data = JSON.parse(raw);
          fs.writeFileSync(dumpPath, JSON.stringify(data, null, 2), 'utf8');
          console.log('[dump] wrote ' + dumpPath);
        } catch (error) {
          console.error('[dump] failed', error);
        }
      }, Math.max(1500, delay - 1200));
    }
    setTimeout(async () => {
      try {
        const image = await mainWindow.webContents.capturePage();
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, image.toPNG());
        console.log('[capture] wrote ' + target + ' bounds=' + JSON.stringify(mainWindow.getBounds()));
      } catch (error) {
        console.error('[capture] failed', error);
      }
      app.quit();
    }, delay);
  }

  mainWindow.on('close', () => {
    if (!mainWindow) return;
    const boundsNow = mainWindow.getNormalBounds();
    prefs.data.windowBounds = Object.assign({}, boundsNow, {
      maximized: mainWindow.isMaximized(),
    });
    prefs.saveSoon(300);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('easyread://')) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  // Links inside a book must never replace the reading pane. External links
  // open in the system browser; internal ones are handled by the pager.
  mainWindow.webContents.on('will-frame-navigate', (event) => {
    const url = event.url || '';
    if (/^https?:/i.test(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Dropping a file on the window is handled in the renderer; this stops
  // Chromium from navigating to it.
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());

  return mainWindow;
}

function send(channel, ...args) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
}

// ------------------------------------------------------------------ menu

const isZh = () => (prefs.data.language || 'zh') === 'zh';
const T = (zh, en) => (isZh() ? zh : en);

function buildMenu() {
  const template = [
    {
      label: T('文件', 'File'),
      submenu: [
        {
          label: T('导入书籍…', 'Import Books…'),
          accelerator: 'CmdOrCtrl+O',
          click: () => send('menu:import'),
        },
        {
          label: T('选择书库文件夹…', 'Choose Library Folder…'),
          click: () => send('menu:choose-folder'),
        },
        { type: 'separator' },
        {
          label: T('关闭', 'Close'),
          accelerator: 'CmdOrCtrl+W',
          role: 'close',
        },
        { type: 'separator' },
        { label: T('退出', 'Exit'), accelerator: 'Alt+F4', role: 'quit' },
      ],
    },
    {
      label: T('编辑', 'Edit'),
      submenu: [
        { label: T('撤销', 'Undo'), role: 'undo' },
        { label: T('重做', 'Redo'), role: 'redo' },
        { type: 'separator' },
        { label: T('剪切', 'Cut'), role: 'cut' },
        { label: T('复制', 'Copy'), role: 'copy' },
        { label: T('粘贴', 'Paste'), role: 'paste' },
        { label: T('全选', 'Select All'), role: 'selectAll' },
      ],
    },
    {
      label: T('书库', 'Library'),
      submenu: [
        { label: T('扫描书库', 'Rescan Library'), accelerator: 'F5', click: () => send('menu:scan') },
        { label: T('清理书架', 'Clear Shelf'), click: () => send('menu:clear-shelf') },
        { type: 'separator' },
        {
          label: T('WebDAV 同步设置…', 'WebDAV Sync Settings…'),
          click: () => send('menu:webdav-settings'),
        },
        { label: T('上传到云端', 'Upload to Cloud'), click: () => send('menu:webdav-upload') },
        { label: T('从云端下载', 'Download from Cloud'), click: () => send('menu:webdav-download') },
      ],
    },
    {
      label: T('显示', 'View'),
      submenu: [
        {
          label: T('显示 / 隐藏书架', 'Show / Hide Library'),
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => send('menu:toggle-sidebar'),
        },
        { type: 'separator' },
        {
          label: T('目录', 'Contents'),
          accelerator: 'CmdOrCtrl+T',
          click: () => send('menu:toc'),
        },
        {
          label: T('在书中查找', 'Find in Book'),
          accelerator: 'CmdOrCtrl+F',
          click: () => send('menu:find'),
        },
        { type: 'separator' },
        {
          label: T('添加书签', 'Add Bookmark'),
          accelerator: 'CmdOrCtrl+D',
          click: () => send('menu:add-bookmark'),
        },
        {
          label: T('添加笔记', 'Add Note'),
          accelerator: 'CmdOrCtrl+Shift+N',
          click: () => send('menu:add-note'),
        },
        {
          label: T('书签与笔记', 'Bookmarks & Notes'),
          accelerator: 'CmdOrCtrl+Shift+B',
          click: () => send('menu:bookmarks'),
        },
        { type: 'separator' },
        {
          label: T('夜间模式', 'Night Mode'),
          accelerator: 'CmdOrCtrl+Shift+D',
          click: () => send('menu:toggle-theme'),
        },
        { type: 'separator' },
        {
          // EPUB only; the renderer re-opens the current book in place.
          label: T('使用出版方排版', 'Use Publisher Layout'),
          type: 'checkbox',
          checked: !!prefs.data.readerPublisherStyles,
          click: () => send('menu:publisher-styles'),
        },
        { type: 'separator' },
        {
          label: T('界面语言', 'Language'),
          submenu: [
            {
              label: '中文',
              type: 'radio',
              checked: isZh(),
              click: () => send('menu:language', 'zh'),
            },
            {
              label: 'English',
              type: 'radio',
              checked: !isZh(),
              click: () => send('menu:language', 'en'),
            },
          ],
        },
        { type: 'separator' },
        {
          label: T('开发者工具', 'Developer Tools'),
          accelerator: 'F12',
          click: () => {
            if (mainWindow) mainWindow.webContents.toggleDevTools();
          },
        },
      ],
    },
    {
      label: T('帮助', 'Help'),
      submenu: [
        { label: T('关于 EasyRead', 'About EasyRead'), click: () => send('menu:about') },
        {
          label: T('爱发电支持作者', 'Support on 爱发电'),
          click: () => shell.openExternal('https://ifdian.net/a/easyread'),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ------------------------------------------------------------------ IPC

function isTrustedSender(event) {
  const frame = event && event.senderFrame;
  return !!(
    frame &&
    event.sender &&
    frame === event.sender.mainFrame &&
    frame.url === APP_URL
  );
}

function handleIpc(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event)) throw new Error('Forbidden IPC sender');
    return handler(event, ...args);
  });
}

function normalizeBook(record) {
  return Object.assign(
    {
      id: '',
      path: '',
      title: '',
      author: '',
      format: '',
      progress: 0,
      textProgress: null,
      addedAt: Date.now(),
      progressUpdatedAt: null,
      lastOpenedAt: null,
      source: 'folder',
      zenProgress: null,
    },
    record
  );
}

function samePath(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || !left || !right) return false;
  let a = path.resolve(left);
  let b = path.resolve(right);
  if (process.platform === 'win32') {
    a = a.toLowerCase();
    b = b.toLowerCase();
  }
  return a === b;
}

/** Resolve every file operation through an existing shelf record. */
function trustedBook(payload) {
  if (!payload || typeof payload !== 'object') return null;
  let book = null;
  if (payload.id !== undefined && payload.id !== null && payload.id !== '') {
    book = library.data.books.find((item) => item.id === payload.id) || null;
  } else if (typeof payload.path === 'string') {
    book = library.data.books.find((item) => samePath(item.path, payload.path)) || null;
  }
  if (!book || typeof book.path !== 'string' || !path.isAbsolute(book.path) || !books.isSupported(book.path)) {
    return null;
  }
  return book;
}

async function addPaths(paths, options = {}) {
  const added = [];
  for (const filePath of paths) {
    if (!books.isSupported(filePath)) continue;
    if (!fs.existsSync(filePath)) continue;
    const resolved = path.resolve(filePath);
    const existing = library.data.books.find(
      (book) => path.resolve(book.path) === resolved && book.source !== 'webdav'
    );
    const meta = books.titleFromFile(resolved);
    if (existing) {
      added.push(normalizeBook(existing));
      continue;
    }
    const record = normalizeBook({
      id: `bk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      path: resolved,
      title: meta.title,
      author: meta.author,
      format: books.formatOf(resolved).toUpperCase(),
      addedAt: Date.now(),
      source: 'folder',
    });
    library.data.books.push(record);
    added.push(record);
  }
  if (added.length) {
    library.save();
  }
  return added;
}

function ipcHandlers() {
  handleIpc('app:bootstrap', () => ({
    language: prefs.data.language,
    prefs: prefs.data,
    books: library.data.books,
    folderPath: library.data.folderPath,
    recentFolders: library.data.recentFolders,
    webdav: webdav.publicSettings(),
    supportDir: supportDir(),
    version: app.getVersion(),
    // Files handed to the app by "Open with" or the command line. They are
    // drained here instead of being pushed on ready-to-show, because the
    // renderer has not registered its listener yet at that point.
    openPaths: pendingOpenPaths.splice(0),
  }));

  handleIpc('prefs:set', (event, patch) => {
    Object.assign(prefs.data, patch || {});
    prefs.saveSoon(200);
    if (patch && patch.language) buildMenu();
    return prefs.data;
  });

  handleIpc('library:pick-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: T('选择书籍文件夹', 'Choose a book folder'),
      defaultPath: library.data.folderPath || undefined,
      properties: ['openDirectory', 'createDirectory'],
      buttonLabel: T('选择', 'Choose'),
    });
    if (result.canceled || !result.filePaths.length) return null;
    const folder = result.filePaths[0];
    library.data.folderPath = folder;
    const recent = [folder].concat((library.data.recentFolders || []).filter((item) => item !== folder));
    library.data.recentFolders = recent.slice(0, 8);
    library.save();
    return folder;
  });

  handleIpc('library:scan', async (event, folder) => {
    const dir = folder || library.data.folderPath;
    if (!dir || !fs.existsSync(dir)) {
      return { books: library.data.books, folder: dir || '', missing: true, complete: false, errors: [] };
    }
    const scanned = await books.scanFolder(dir);
    if (!scanned.complete) {
      return {
        books: library.data.books,
        folder: dir,
        removed: 0,
        complete: false,
        errors: scanned.errors,
        error: T('书库扫描不完整，已保留原书架', 'Library scan was incomplete; the existing shelf was kept'),
      };
    }
    const merged = mergeScan({
      existing: library.data.books,
      dir,
      found: scanned.books,
      createBook: (resolved, format) => {
        const meta = books.titleFromFile(resolved);
        return normalizeBook({
          id: `bk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          path: resolved,
          title: meta.title,
          author: meta.author,
          format,
          addedAt: Date.now(),
          source: 'folder',
        });
      },
    });
    library.data.books = merged.books;
    library.save();
    return { books: library.data.books, folder: dir, removed: merged.removed, complete: true, errors: [] };
  });

  handleIpc('library:import', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: T('导入书籍', 'Import books'),
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: T('电子书', 'E-books'),
          extensions: ['txt', 'md', 'markdown', 'epub', 'pdf', 'mobi', 'azw', 'azw3', 'fb2', 'cbz', 'rtf', 'docx'],
        },
        { name: T('所有文件', 'All files'), extensions: ['*'] },
      ],
    });
    if (result.canceled) return [];
    return addPaths(result.filePaths);
  });

  handleIpc('library:add-paths', (event, paths) => addPaths(paths || []));

  handleIpc('library:update', (event, patch) => {
    if (!patch || typeof patch !== 'object' || typeof patch.id !== 'string') return null;
    const book = library.data.books.find((item) => item.id === patch.id);
    if (!book) return null;
    // Metadata editing is the only UI use of this channel. Never copy identity
    // or path fields from a renderer-controlled patch.
    for (const field of ['title', 'author']) {
      if (Object.prototype.hasOwnProperty.call(patch, field) && typeof patch[field] === 'string') {
        book[field] = patch[field].slice(0, 1000);
      }
    }
    library.save();
    return book;
  });

  handleIpc('library:progress', (event, payload) => {
    const book = library.data.books.find((item) => item.id === payload.id);
    if (!book) return false;
    book.progress = payload.progress;
    book.textProgress = payload.textProgress === undefined ? book.textProgress : payload.textProgress;
    book.progressUpdatedAt = Date.now();
    book.positionSource = 'local';
    // The page number plus the layout that produced it reproduces the exact
    // spot on the next open. Text fractions are the portable coordinate, but
    // they are not invertible in a several-thousand-page book, so reopening by
    // fraction drifts a few pages every time.
    if (Number.isInteger(payload.page) && payload.page > 0) book.pageNumber = payload.page;
    if (Number.isInteger(payload.pages) && payload.pages > 0) book.pageCount = payload.pages;
    if (typeof payload.layoutKey === 'string' && payload.layoutKey) book.layoutKey = payload.layoutKey;
    if (payload.snippet) book.anchorText = payload.snippet;
    library.saveSoon(900);
    return true;
  });

  handleIpc('library:touch', (event, id) => {
    const book = library.data.books.find((item) => item.id === id);
    if (!book) return false;
    book.lastOpenedAt = Date.now();
    library.saveSoon(400);
    return true;
  });

  handleIpc('library:remove', async (event, { id, deleteFile }) => {
    const index = library.data.books.findIndex((item) => item.id === id);
    if (index < 0) return false;
    const book = library.data.books[index];
    if (deleteFile && book.source !== 'webdav') {
      if (!path.isAbsolute(book.path) || !books.isSupported(book.path)) {
        return { ok: false, error: T('书籍路径无效', 'Invalid book path') };
      }
      try {
        await fs.promises.unlink(book.path);
      } catch (error) {
        if (error.code !== 'ENOENT') return { ok: false, error: String(error.message || error) };
      }
    }
    library.data.books.splice(index, 1);
    bookmarks.data.items = bookmarks.data.items.filter((item) => item.bookId !== id);
    bookmarks.saveSoon(200);
    library.save();
    return { ok: true };
  });

  handleIpc('library:clear', () => {
    library.data.books = library.data.books.filter((book) => book.source === 'webdav');
    library.save();
    return library.data.books;
  });

  handleIpc('book:cover', async (event, payload) => {
    const book = trustedBook(payload);
    if (!book) return null;
    const buffer = await books.coverFor(book.path);
    if (!buffer) return null;
    const ext = /^GIF/.test(buffer.subarray(0, 3).toString('latin1'))
      ? 'gif'
      : buffer[0] === 0x89
      ? 'png'
      : buffer[1] === 0x50 && buffer[2] === 0x4e
      ? 'png'
      : 'jpeg';
    return `data:image/${ext};base64,${buffer.toString('base64')}`;
  });

  /** First line of prose, used as the text cover for books without artwork. */
  handleIpc('book:excerpt', async (event, payload) => {
    const book = trustedBook(payload);
    if (!book || !fs.existsSync(book.path)) return '';
    try {
      return await books.excerptFor(book.path, { title: book.title });
    } catch {
      return '';
    }
  });

  /** Raw bytes for the PDF cover renderer; only files already on the shelf. */
  handleIpc('book:read-for-cover', async (event, payload) => {
    const book = trustedBook(payload);
    if (!book) return null;
    const buffer = await books.readForCover(book.path);
    return buffer || null;
  });

  /** Persist a cover the UI rasterised (PDF page 1). */
  handleIpc('book:save-cover', async (event, payload) => {
    const book = trustedBook(payload);
    if (!book) return false;
    return books.saveCover(book.path, payload.dataUrl);
  });

  handleIpc('book:prepare', async (event, payload) => {
    const book = trustedBook(payload);
    if (!book || !fs.existsSync(book.path)) {
      return { ok: false, error: T('找不到书籍文件', 'Book file not found') };
    }
    try {
      const result = await books.prepare(book.path, {
        publishedStyles:
          payload.publishedStyles === undefined ? prefs.data.readerPublisherStyles : payload.publishedStyles === true,
      });
      if (!book.title || book.title === path.basename(book.path, path.extname(book.path))) {
        if (result.title) book.title = result.title;
      }
      if (!book.author && result.author) book.author = result.author;
      library.saveSoon(600);
      return { ok: true, book: result };
    } catch (error) {
      return { ok: false, error: String(error.message || error) };
    }
  });

  handleIpc('bookmark:list', (event, bookId) =>
    bookmarks.data.items.filter((item) => item.bookId === bookId)
  );

  handleIpc('bookmark:add', (event, item) => {
    const book = trustedBook({ id: item && item.bookId });
    if (!book) return null;
    const record = {
      id: `bm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      bookId: book.id,
      bookPath: book.path,
      bookTitle: book.title,
      createdAt: Date.now(),
    };
    for (const field of ['progress', 'textProgress', 'pageIndex']) {
      if (typeof item[field] === 'number' && Number.isFinite(item[field])) record[field] = item[field];
    }
    for (const field of ['snippet', 'note', 'chapter']) {
      if (typeof item[field] === 'string') record[field] = item[field].slice(0, 20000);
    }
    bookmarks.data.items.push(record);
    bookmarks.save();
    return record;
  });

  handleIpc('bookmark:update', (event, item) => {
    if (!item || typeof item.id !== 'string') return null;
    const existing = bookmarks.data.items.find((entry) => entry.id === item.id);
    if (!existing) return null;
    for (const field of ['note', 'snippet']) {
      if (typeof item[field] === 'string') existing[field] = item[field].slice(0, 20000);
    }
    existing.updatedAt = Date.now();
    bookmarks.save();
    return existing;
  });

  handleIpc('bookmark:remove', (event, id) => {
    bookmarks.data.items = bookmarks.data.items.filter((item) => item.id !== id);
    bookmarks.save();
    return true;
  });

  handleIpc('shell:reveal', (event, request) => {
    const book = trustedBook(typeof request === 'string' ? { path: request } : request);
    if (!book || !fs.existsSync(book.path)) return false;
    shell.showItemInFolder(book.path);
    return true;
  });

  handleIpc('shell:open-external', (event, url) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return true;
  });

  // ---------------------------------------------------------------- webdav
  handleIpc('webdav:test', async (event, settings) => webdav.test(settings));
  handleIpc('webdav:save', async (event, settings) => webdav.save(settings));
  handleIpc('webdav:status', () => webdav.publicSettings());
  handleIpc('webdav:sync', async (event, direction) => webdav.sync(direction, { onUpdate: (payload) => send('webdav:update', payload) }));
  handleIpc('webdav:remove-book', async (event, id) => webdav.removeBook(id));
}

// ------------------------------------------------------------------ files

function pathsFromArgv(argv) {
  const out = [];
  for (const arg of argv) {
    if (!arg || arg.startsWith('-')) continue;
    if (/\.(txt|md|markdown|epub|pdf|mobi|azw3?|fb2|cbz|rtf|docx)$/i.test(arg)) {
      const resolved = path.resolve(arg);
      if (fs.existsSync(resolved)) out.push(resolved);
    }
  }
  return out;
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (mainWindow) send('app:open-paths', [filePath]);
  else pendingOpenPaths.push(filePath);
});

// Capture runs use an isolated APPDATA and must not be forwarded to a regular
// window that is already open; normal launches keep the single-instance lock.
// A shipped build never honours the capture switches, so it must not drop the
// lock for them either — two processes would write the same library file.
const captureRun = DEV_SWITCHES && process.argv.some((arg) => arg.startsWith('--capture='));
const gotLock = captureRun || app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (event, argv) => {
    const paths = pathsFromArgv(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (paths.length) send('app:open-paths', paths);
    } else {
      pendingOpenPaths.push(...paths);
    }
  });

  app.whenReady().then(async () => {
    registerProtocol();
    ipcHandlers();
    buildMenu();
    nativeTheme.themeSource = 'light';
    createWindow();

    const initial = pathsFromArgv(process.argv.slice(1));
    if (initial.length) pendingOpenPaths.push(...initial);

    webdav.init({ onUpdate: (payload) => send('webdav:update', payload) });
  });

  app.on('window-all-closed', () => {
    library.flush();
    prefs.flush();
    bookmarks.flush();
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    library.flush();
    prefs.flush();
    bookmarks.flush();
  });
}

'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, shell, nativeTheme, screen, session } = require('electron');

const fs = require('fs');
const os = require('os');
const path = require('path');

const SMOKE_TEST = process.argv.includes('--smoke-test');
let smokeTempDir = '';
if (SMOKE_TEST) {
  smokeTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-smoke-'));
  const smokeAppData = path.join(smokeTempDir, 'appdata');
  fs.mkdirSync(smokeAppData, { recursive: true });
  app.setPath('userData', smokeTempDir);
  app.setPath('sessionData', path.join(smokeTempDir, 'session'));
  // store.js and BookCache resolve supportDir() through APPDATA; point it into
  // the same throwaway directory before requiring store/books/webdav.
  process.env.APPDATA = smokeAppData;
  app.disableHardwareAcceleration();
}

const { library, prefs, bookmarks, supportDir } = require('./store');
const books = require('./books');
const webdav = require('./webdav');
const { mergeScan } = require('./library-scan');
const { applyProgressPatch } = require('./progress-rules');
const { APP_URL, APP_ORIGIN, isTrustedSender: isTrustedSenderFrame } = require('./nav-rules');
const { registerPrivilegedSchemes, registerProtocolHandlers } = require('./protocols');
const { lockdownSession, attachNavigationGuards } = require('./security-guards');

registerPrivilegedSchemes();

app.on('session-created', lockdownSession);

const ROOT = path.join(__dirname, '..');

// Development switches (`--capture`, `--demo-*`) only run in unpackaged builds.
const DEV_SWITCHES = !app.isPackaged;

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
      sandbox: true,
      spellcheck: false,
      webSecurity: true,
      webviewTag: false,
    },
  });

  mainWindow.loadURL(APP_URL);

  // A load that fails leaves an empty window behind, and the user would
  // stare at a blank frame without knowing that the app did not start.
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
    if (!isMainFrame || SMOKE_TEST) return;
    console.error('[main] the app page failed to load', errorCode, errorDescription);
    if (!mainWindow || mainWindow.isDestroyed()) return;
    dialog.showErrorBox(
      T('EasyRead 无法启动', 'EasyRead could not start'),
      T(
        `应用页面加载失败（${errorDescription || errorCode}）。请重新启动应用。`,
        `The app page failed to load (${errorDescription || errorCode}). Please restart EasyRead.`
      )
    );
  });

  mainWindow.once('ready-to-show', () => {
    if (SMOKE_TEST || !mainWindow || mainWindow.isDestroyed()) return;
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

  // Links inside a book never replace the reading pane or enter the app origin;
  // external http(s) links open in the system browser. Top-level main frame is
  // pinned to APP_URL and webview attachment is denied.
  attachNavigationGuards(mainWindow.webContents, (url) => shell.openExternal(url));

  return mainWindow;
}

function send(channel, ...args) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
}

// ------------------------------------------------------------------ menu

const isZh = () => (prefs.data.language || 'zh') === 'zh';

/** Maps the old light/dark names onto the four shared theme names. */
function normalizeThemeName(value) {
  const name = String(value || '');
  if (name === 'light') return 'paper';
  if (name === 'dark') return 'night';
  return ['paper', 'sepia', 'green', 'night'].includes(name) ? name : 'paper';
}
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
          label: T('阅读主题', 'Reading Theme'),
          submenu: [
            { label: T('纸白', 'Paper'), value: 'paper' },
            { label: T('米黄', 'Sepia'), value: 'sepia' },
            { label: T('浅绿', 'Green'), value: 'green' },
            { label: T('夜间', 'Night'), value: 'night' },
          ].map((option) => ({
            label: option.label,
            type: 'radio',
            checked: normalizeThemeName(prefs.data.readerTheme) === option.value,
            click: () => send('menu:select-theme', option.value),
          })),
        },
        {
          label: T('下一个主题', 'Next Theme'),
          accelerator: 'CmdOrCtrl+Shift+D',
          click: () => send('menu:next-theme'),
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
        { label: T('隐私政策', 'Privacy Policy'), click: () => send('menu:privacy') },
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
  return isTrustedSenderFrame(event, APP_URL);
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

/**
 * Paths the user handed to the app themselves.
 *
 * A file the user opened with the app or picked in a dialog may be added to
 * the shelf from anywhere; every other path has to live in the library
 * folder the user chose.
 */
const approvedPaths = new Set();

function approvePath(filePath) {
  try {
    approvedPaths.add(path.resolve(String(filePath || '')));
  } catch (error) {
    /* an unusable path is simply not approved */
  }
}

/** Whether a path lies inside the folder the user chose as the library. */
function withinLibraryFolder(filePath) {
  const root = library.data.folderPath;
  if (!root) return false;
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(filePath);
  if (resolved === resolvedRoot) return false;
  const relative = path.relative(resolvedRoot, resolved);
  if (!relative) return false;
  if (path.isAbsolute(relative)) return false;
  return !relative.split(path.sep).includes('..');
}

async function addPaths(paths, options = {}) {
  const added = [];
  for (const filePath of paths) {
    if (!books.isSupported(filePath)) continue;
    if (!fs.existsSync(filePath)) continue;
    const resolved = path.resolve(filePath);
    // A renderer may only hand over books from the library folder, or books
    // the user picked themselves. Anything else would let a broken page put
    // an arbitrary file of the disk on the shelf and read it back.
    if (!options.trusted && !approvedPaths.has(resolved) && !withinLibraryFolder(resolved)) {
      continue;
    }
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
    if (patch && (patch.language || patch.readerTheme !== undefined)) buildMenu();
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
    // The user picked these files in a dialog, so they may live anywhere.
    for (const picked of result.filePaths) approvePath(picked);
    return addPaths(result.filePaths, { trusted: true });
  });

  handleIpc('library:add-paths', (event, paths) => addPaths(paths || []));

  // The files the user dropped on the window. The preload resolves them
  // from the dropped files themselves, so the renderer can only name a file
  // the user handed over.
  handleIpc('library:add-dropped', (event, paths) => {
    for (const filePath of paths || []) approvePath(filePath);
    return addPaths(paths || [], { trusted: true });
  });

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
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof payload.id !== 'string') return false;
    const book = library.data.books.find((item) => item.id === payload.id);
    if (!book) return false;
    if (!applyProgressPatch(book, payload)) return false;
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
    // Only HTTPS links leave the app: a plain http link would travel in the
    // clear, and the WebDAV side of this client refuses a plain http server
    // for the same reason.
    const value = String(url || '');
    if (!/^https:\/\//i.test(value)) return false;
    shell.openExternal(value);
    return true;
  });

  // ---------------------------------------------------------------- webdav
  handleIpc('webdav:test', async (event, settings) => webdav.test(settings));
  handleIpc('webdav:save', async (event, settings) => webdav.save(settings));
  handleIpc('webdav:status', () => webdav.publicSettings());
  handleIpc('webdav:sync', async (event, direction) => webdav.sync(direction, { onUpdate: (payload) => send('webdav:update', payload) }));
  handleIpc('webdav:cancel', async () => webdav.cancel());
  handleIpc('webdav:cleanup-orphans', async () => webdav.cleanupOrphanCloudFiles());
  handleIpc('webdav:remove-book', async (event, id) => webdav.removeBook(id));
}

// ------------------------------------------------------------------ files

function pathsFromArgv(argv) {
  const out = [];
  for (const arg of argv) {
    if (!arg || arg.startsWith('-')) continue;
    if (/\.(txt|md|markdown|epub|pdf|mobi|azw3?|fb2|cbz|rtf|docx)$/i.test(arg)) {
      const resolved = path.resolve(arg);
      if (fs.existsSync(resolved)) {
        // The user named this file on the command line, so the shelf may
        // take it even when it lives outside the library folder.
        approvePath(resolved);
        out.push(resolved);
      }
    }
  }
  return out;
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  approvePath(filePath);
  if (mainWindow) send('app:open-paths', [filePath]);
  else pendingOpenPaths.push(filePath);
});

// Capture runs use an isolated APPDATA and must not be forwarded to a regular
// window that is already open; normal launches keep the single-instance lock.
// A shipped build never honours the capture switches, so it must not drop the
// lock for them either — two processes would write the same library file.
// Smoke runs use their own mkdtemp userData + APPDATA and never touch user data.
const captureRun = DEV_SWITCHES && process.argv.some((arg) => arg.startsWith('--capture='));
const gotLock = SMOKE_TEST || captureRun || app.requestSingleInstanceLock();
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

  let smokeFinish = null;
  const cleanupSmokeDir = () => {
    if (!smokeTempDir) return;
    try {
      fs.rmSync(smokeTempDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {
      /* OS temp cleanup will collect any locked Chromium cache files */
    }
  };

  if (SMOKE_TEST) {
    const timer = setTimeout(() => {
      if (smokeFinish) smokeFinish(2, new Error('smoke test timed out after 30s'));
    }, 30000);
    smokeFinish = (code, error, detail) => {
      smokeFinish = null;
      clearTimeout(timer);
      if (error) {
        console.error('[smoke-test] ' + (error && error.stack ? error.stack : String(error)));
      } else {
        console.log('EASYREAD_SMOKE_OK');
        if (detail) console.log('[smoke-test] ' + JSON.stringify(detail));
      }
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.destroy();
      cleanupSmokeDir();
      app.exit(code);
    };
  }

  app.whenReady().then(async () => {
    lockdownSession(session.defaultSession);
    registerProtocolHandlers();
    ipcHandlers();
    buildMenu();
    nativeTheme.themeSource = 'light';
    createWindow();

    if (SMOKE_TEST && mainWindow) {
      const win = mainWindow;
      win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
        if (isMainFrame && smokeFinish) smokeFinish(2, new Error(`load failed ${errorCode}: ${errorDescription}`));
      });
      win.webContents.once('did-finish-load', async () => {
        try {
          const detail = await win.webContents.executeJavaScript(
            `(async function () {
              var bridge = window.easyread;
              if (!bridge || typeof bridge.bootstrap !== 'function') throw new Error('preload bridge missing');
              var data = await bridge.bootstrap();
              return {
                href: location.href,
                origin: location.origin,
                title: document.title,
                version: data && data.version,
                books: data && Array.isArray(data.books) ? data.books.length : -1,
                privacyVersion: window.EASYREAD_PRIVACY && window.EASYREAD_PRIVACY.version
              };
            })()`,
            true
          );
          if (
            !detail ||
            detail.href !== APP_URL ||
            detail.origin !== APP_ORIGIN ||
            detail.books < 0 ||
            typeof detail.privacyVersion !== 'string' ||
            !detail.privacyVersion
          ) {
            throw new Error('self-check assertions failed: ' + JSON.stringify(detail));
          }
          if (smokeFinish) smokeFinish(0, null, detail);
        } catch (error) {
          if (smokeFinish) smokeFinish(2, error);
        }
      });
      return;
    }

    const initial = pathsFromArgv(process.argv.slice(1));
    if (initial.length) pendingOpenPaths.push(...initial);

    webdav.init({ onUpdate: (payload) => send('webdav:update', payload) });
  }).catch((error) => {
    if (smokeFinish) smokeFinish(2, error);
    else console.error('[main] startup failed', error);
  });

  app.on('window-all-closed', () => {
    if (SMOKE_TEST) return;
    library.flush();
    prefs.flush();
    bookmarks.flush();
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (SMOKE_TEST) return;
    library.flush();
    prefs.flush();
    bookmarks.flush();
  });
}

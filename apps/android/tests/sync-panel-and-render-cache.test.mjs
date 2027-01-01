import test from 'node:test';
import assert from 'node:assert/strict';

const TOKEN = '0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0';

function createSandbox() {
  const filesInfo = '/data/user/0/com.kbdz.easyread/files/EasyRead';
  const cacheInfo = '/data/user/0/com.kbdz.easyread/cache/EasyRead';
  const pathsInfo = {
    files: filesInfo,
    cache: cacheInfo,
    books: filesInfo + '/Books',
    cloudBooks: filesInfo + '/ZenReaderBooks'
  };
  const fs = new Map();
  const mtimes = new Map();
  const secrets = new Map();
  const cleared = [];
  const comicCleared = [];
  const utf8 = (text) => new TextEncoder().encode(text);

  const nativeImpl = {
    paths: () => JSON.stringify(pathsInfo),
    exists: (path) => fs.has(path),
    fileSize: (path) => (fs.has(path) ? fs.get(path).length : 0),
    mtime: (path) => mtimes.get(path) || (fs.has(path) ? 1700000000000 : 0),
    readText: (path) => (fs.has(path) ? new TextDecoder().decode(fs.get(path)) : ''),
    readBase64: (path) => (fs.has(path) ? Buffer.from(fs.get(path)).toString('base64') : ''),
    readChunkBase64: (path, offset, length) => {
      if (!fs.has(path)) return '';
      return Buffer.from(fs.get(path).subarray(offset, offset + length)).toString('base64');
    },
    writeText: (path, text) => {
      fs.set(path, utf8(text));
      mtimes.set(path, 1700000000000 + mtimes.size);
      return true;
    },
    writeBase64: (path, b64) => {
      fs.set(path, new Uint8Array(Buffer.from(b64, 'base64')));
      return true;
    },
    rename: (from, to) => {
      if (!fs.has(from)) return false;
      fs.set(to, fs.get(from));
      fs.delete(from);
      return true;
    },
    mkdirs: () => true,
    delete: (path) => {
      fs.delete(path);
      return true;
    },
    list: (dir) => {
      const prefix = dir.endsWith('/') ? dir : dir + '/';
      const names = new Set();
      for (const key of fs.keys()) {
        if (key.startsWith(prefix)) {
          const rest = key.slice(prefix.length);
          if (rest.length > 0 && !rest.includes('/')) names.add(rest);
        }
      }
      return JSON.stringify(Array.from(names).sort());
    },
    secretPut: (key, plain) => { secrets.set(key, plain); return true; },
    secretGet: (key) => secrets.get(key) || '',
    secretDelete: (key) => secrets.delete(key),
    sha256Async: () => {},
    pdfClear: (path) => { cleared.push(path); },
    comicClear: (path) => { comicCleared.push(path); }
  };

  const nativeProxy = new Proxy({}, {
    get(_target, prop) {
      if (prop in nativeImpl) {
        return (token, ...args) => {
          if (token !== TOKEN) throw new Error('token mismatch');
          return nativeImpl[prop](...args);
        };
      }
      return (token, ..._args) => {
        if (token !== TOKEN) throw new Error('token mismatch');
        return false;
      };
    }
  });

  globalThis.window = {
    __EASYREAD_BOOT_TOKEN__: TOKEN,
    Native: nativeProxy,
    addEventListener() {},
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id)
  };
  return { fs, mtimes, secrets, cleared, comicCleared, pathsInfo, utf8 };
}

const box = createSandbox();

const NativeBridge = await import('../web/src/services/NativeBridge.ts');
NativeBridge.installNativeCallbacks();
const { AppPaths } = await import('../web/src/services/AppPaths.ts');
const { LibraryStore } = await import('../web/src/services/LibraryStore.ts');
const { LibraryBook, ReaderSettings } = await import('../web/src/model/LibraryModels.ts');
const { RenderService } = await import('../web/src/services/RenderService.ts');
const {
  BookService,
  renderCacheKey,
  renderStylesFlag,
  serializeRenderCache,
  deserializeRenderCache
} = await import('../web/src/services/BookService.ts');
const {
  buildSyncPanelHtml,
  planSyncForm,
  passwordPlaceholder
} = await import('../web/src/services/SyncPanel.ts');
const { explainServerUrl } = await import('../web/src/services/WebDavClient.ts');
const { ChapterLink, RenderedBook } = await import('easyread_core');

const SECRET = 'app-password-9f3c';

test('the sync panel never puts the stored password into the page', () => {
  const html = buildSyncPanelHtml({
    server: 'https://dav.jianguoyun.com/dav/',
    username: 'me@example.com',
    password: SECRET,
    autoSync: true,
    namespace: 'easyread'
  });
  assert.ok(!html.includes(SECRET), 'the stored password must not appear in the markup');
  assert.ok(!/id="sync-password"[^>]*value=/.test(html), 'the password field must have no value');
  assert.ok(html.includes(passwordPlaceholder(true)), 'the field must say that a password is stored');
  assert.ok(html.includes('清除已存凭据'), 'the credentials must be clearable');

  const fresh = buildSyncPanelHtml({
    server: '',
    username: '',
    password: '',
    autoSync: false,
    namespace: 'easyread'
  });
  assert.ok(!fresh.includes(SECRET));
  assert.ok(fresh.includes(passwordPlaceholder(false)));
  assert.ok(!fresh.includes('清除已存凭据'), 'there is nothing to clear without a stored password');
});

test('the sync panel escapes what the user typed', () => {
  const html = buildSyncPanelHtml({
    server: 'https://example.com/"><script>alert(1)</script>',
    username: '"><img src=x>',
    password: '',
    autoSync: false,
    namespace: 'easyread'
  });
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('<img src=x>'));
  assert.ok(html.includes('&quot;'));
});

test('an empty password field keeps the stored password', () => {
  const base = {
    server: 'https://dav.jianguoyun.com/dav/',
    username: 'me@example.com',
    password: '',
    autoSync: false,
    namespace: 'easyread'
  };
  const keep = planSyncForm(base, SECRET);
  assert.equal(keep.ok, true);
  assert.equal(keep.password, SECRET, 'an empty field must keep the stored password');

  const replace = planSyncForm({ ...base, password: 'new-password' }, SECRET);
  assert.equal(replace.ok, true);
  assert.equal(replace.password, 'new-password', 'a typed password replaces the stored one');

  const empty = planSyncForm(base, '');
  assert.equal(empty.ok, false);
  assert.equal(empty.error, '请填写应用密码');

  const noUser = planSyncForm({ ...base, username: '' }, SECRET);
  assert.equal(noUser.ok, false);
  assert.equal(noUser.error, '请填写账号');

  const noServer = planSyncForm({ ...base, server: '' }, SECRET);
  assert.equal(noServer.ok, false);
  assert.equal(noServer.error, '请填写服务器地址');
});

test('plain HTTP to another host is explained instead of failing silently', () => {
  assert.ok(explainServerUrl('http://192.168.1.10:8080/dav/').length > 0);
  assert.ok(explainServerUrl('http://dav.example.com/').includes('https://'));
  assert.equal(explainServerUrl('https://dav.example.com/'), '');
  assert.equal(explainServerUrl('http://localhost:8080/dav/'), '');
  assert.equal(explainServerUrl('http://127.0.0.1:8080/dav/'), '');
});

test('the render cache key changes with the file and the parser version', () => {
  const base = renderCacheKey('/books/a.epub', 100, 200, 'EPUB', '0');
  assert.notEqual(base, renderCacheKey('/books/a.epub', 101, 200, 'EPUB', '0'), 'size must matter');
  assert.notEqual(base, renderCacheKey('/books/a.epub', 100, 201, 'EPUB', '0'), 'mtime must matter');
  assert.notEqual(base, renderCacheKey('/books/a.epub', 100, 200, 'EPUB', '0', 'p2'), 'parser version must matter');
  assert.notEqual(base, renderCacheKey('/books/b.epub', 100, 200, 'EPUB', '0'), 'the path must matter');
  assert.notEqual(base, renderCacheKey('/books/a.epub', 100, 200, 'EPUB', '1'), 'the styles must matter');
  assert.equal(base, renderCacheKey('/books/a.epub', 100, 200, 'EPUB', '0'));
  assert.equal(renderStylesFlag('EPUB', true), '1');
  assert.equal(renderStylesFlag('TXT', true), '0', 'only EPUB honours the publisher styles');
});

test('a cached parse result can be read back', () => {
  const book = new RenderedBook();
  book.title = '一本书';
  book.author = '某人';
  book.html = '<p>正文</p>';
  book.css = 'p{color:red}';
  const link = new ChapterLink();
  link.title = '第一章';
  link.progress = 0.5;
  link.anchorId = 'c1';
  link.pageIndex = 3;
  book.chapters.push(link);
  const raw = serializeRenderCache('key-1', book);
  const back = deserializeRenderCache(raw, 'key-1');
  assert.ok(back !== null);
  assert.equal(back.title, '一本书');
  assert.equal(back.author, '某人');
  assert.equal(back.html, '');
  assert.equal(back.chapters.length, 1);
  assert.equal(back.chapters[0].title, '第一章');
  assert.equal(back.chapters[0].anchorId, 'c1');
  assert.equal(back.chapters[0].pageIndex, 3);
  assert.equal(deserializeRenderCache(raw, 'other-key'), null, 'another key must not be used');
  assert.equal(deserializeRenderCache('{broken', 'key-1'), null);
});

test('closing the reader drops the rendered page caches', () => {
  box.cleared.length = 0;
  box.comicCleared.length = 0;
  const book = new LibraryBook();
  book.id = 'comic1';
  book.format = 'CBZ';
  book.path = box.pathsInfo.books + '/comic.cbz';
  BookService.shared().releaseReaderCaches(book);
  assert.ok(box.comicCleared.includes(book.path), 'the comic page cache must be dropped');
  assert.ok(box.cleared.includes(book.path), 'the pdf page cache must be dropped');
});

test('opening a book parses it once and the cache serves the next open', async () => {
  box.fs.clear();
  const path = box.pathsInfo.books + '/plain.txt';
  box.fs.set(path, box.utf8('第一章\n\n正文内容。\n\n第二章\n\n更多正文。\n'));
  box.mtimes.set(path, 4242);

  const original = RenderService.render;
  let calls = 0;
  RenderService.render = (book, settings, loader) => {
    calls++;
    return original(book, settings, loader);
  };
  try {
    const book = new LibraryBook();
    book.id = 'book1';
    book.title = '测试书';
    book.format = 'TXT';
    book.path = path;
    book.size = box.fs.get(path).length;

    const store = LibraryStore.shared();
    store.books = [];
    store.load();

    const service = new BookService();
    const settings = new ReaderSettings();
    const first = await service.prepare(book, settings);
    assert.equal(first.error, '');
    assert.equal(first.kind, 'html');
    assert.equal(calls, 1, 'the book must be parsed once');

    // The parse result is kept on the disk for the next session.
    const cacheDir = AppPaths.readerCache() + '/' + book.id;
    assert.ok(box.fs.has(cacheDir + '/body.html'), 'the parsed text must be cached');
    assert.ok(box.fs.has(cacheDir + '/style.css'), 'the publisher css must be cached');
    assert.ok(box.fs.has(cacheDir + '/meta.json'), 'the cache metadata must be written');
    assert.ok(box.fs.has(cacheDir + '/index.html'), 'the reader document must be written');

    // The text model reuses the same parse result.
    const model = service.textModel(book);
    assert.ok(model !== null);
    assert.equal(calls, 1, 'the text model must not parse the book again');

    // The second open of the same book uses the cached result.
    const second = await service.prepare(book, settings);
    assert.equal(second.error, '');
    assert.equal(calls, 1, 'the cached result must be reused');
    assert.equal(second.chapters.length, first.chapters.length);

    // A fresh service (a new app session) still finds the result on disk.
    const reopened = new BookService();
    const third = await reopened.prepare(book, settings);
    assert.equal(third.error, '');
    assert.equal(calls, 1, 'the parse result must be cached on disk');

    // A changed file must be parsed again.
    box.mtimes.set(path, 9999);
    const changed = await reopened.prepare(book, settings);
    assert.equal(changed.error, '');
    assert.equal(calls, 2, 'a changed file must be parsed again');
  } finally {
    RenderService.render = original;
  }
});

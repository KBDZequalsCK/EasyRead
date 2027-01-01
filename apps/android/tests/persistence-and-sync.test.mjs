import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const TOKEN = '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef';

function createSandbox() {
  const filesInfo = '/data/user/0/com.kbdz.easyread/files/EasyRead';
  const cacheInfo = '/data/user/0/com.kbdz.easyread/cache/EasyRead';
  const pathsInfo = {
    files: filesInfo,
    cache: cacheInfo,
    books: filesInfo + '/Books',
    cloudBooks: filesInfo + '/ZenReaderBooks'
  };
  const fs = new Map(); // path -> Uint8Array
  const mtimes = new Map(); // path -> mtime override
  const secrets = new Map();
  const deletedPaths = [];
  const comicCleared = [];
  const state = { keystoreAvailable: true, shaAsyncCalls: 0, atomicRenames: 0 };
  let clock = 1700000000000;

  const utf8 = (text) => new TextEncoder().encode(text);
  const b64encode = (bytes) => Buffer.from(bytes).toString('base64');

  const nativeImpl = {
    paths: () => JSON.stringify(pathsInfo),
    exists: (path) => fs.has(path),
    fileSize: (path) => (fs.has(path) ? fs.get(path).length : 0),
    mtime: (path) => mtimes.get(path) || (fs.has(path) ? 1700000000000 : 0),
    readText: (path) => (fs.has(path) ? new TextDecoder().decode(fs.get(path)) : ''),
    readBase64: (path) => (fs.has(path) ? b64encode(fs.get(path)) : ''),
    readChunkBase64: (path, offset, length) => {
      if (!fs.has(path)) return '';
      return b64encode(fs.get(path).subarray(offset, offset + length));
    },
    writeText: (path, text) => {
      fs.set(path, utf8(text));
      clock += 1;
      mtimes.set(path, clock);
      return true;
    },
    writeBase64: (path, b64) => {
      fs.set(path, new Uint8Array(Buffer.from(b64, 'base64')));
      clock += 1;
      mtimes.set(path, clock);
      return true;
    },
    rename: (from, to) => {
      if (!fs.has(from)) return false;
      // POSIX rename(2): replaces destination atomically without unlink.
      fs.set(to, fs.get(from));
      fs.delete(from);
      mtimes.set(to, Date.now() + Math.random());
      if (to === filesInfo + '/library.json') state.atomicRenames++;
      return true;
    },
    mkdirs: () => true,
    delete: (path) => {
      deletedPaths.push(path);
      let found = false;
      for (const key of Array.from(fs.keys())) {
        if (key === path || key.startsWith(path + '/')) {
          fs.delete(key);
          found = true;
        }
      }
      return found || true;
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
    secretPut: (key, plain) => {
      if (!state.keystoreAvailable) return false;
      // Simulate Keystore ciphertext (never store raw plaintext in mock store).
      secrets.set(key, Buffer.from('enc:' + plain, 'utf8').toString('base64'));
      return true;
    },
    secretGet: (key) => {
      if (!state.keystoreAvailable || !secrets.has(key)) return '';
      const decoded = Buffer.from(secrets.get(key), 'base64').toString('utf8');
      return decoded.startsWith('enc:') ? decoded.slice(4) : '';
    },
    secretDelete: (key) => secrets.delete(key),
    sha256Async: (id, path) => {
      state.shaAsyncCalls++;
      setTimeout(() => {
        if (!fs.has(path)) {
          globalThis.window.NativeUI.onSha256Result(JSON.stringify({ id, ok: false, error: 'not found' }));
          return;
        }
        const hex = createHash('sha256').update(Buffer.from(fs.get(path))).digest('hex');
        globalThis.window.NativeUI.onSha256Result(JSON.stringify({ id, ok: true, sha256: hex }));
      }, 2);
    },
    pdfClear: () => {},
    comicClear: (path) => comicCleared.push(path)
  };

  const nativeProxy = new Proxy({}, {
    get(_t, prop) {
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
  return { fs, mtimes, secrets, deletedPaths, comicCleared, state, pathsInfo, utf8 };
}

const box = createSandbox();

const NativeBridge = await import('../web/src/services/NativeBridge.ts');
NativeBridge.installNativeCallbacks();
const { AppPaths } = await import('../web/src/services/AppPaths.ts');
const { FileService } = await import('../web/src/services/FileService.ts');
const { SettingsStore, planPasswordPersistence, resolvePasswordOnLoad, migrateNamespace, WEBDAV_PASSWORD_SECRET_KEY } =
  await import('../web/src/services/SettingsStore.ts');
const { LibraryStore } = await import('../web/src/services/LibraryStore.ts');
const { LibraryBook } = await import('../web/src/model/LibraryModels.ts');
const { AndroidSyncHost } = await import('../web/src/services/SyncHost.ts');
const { BookService } = await import('../web/src/services/BookService.ts');

test('the sync folder defaults to EasyRead but keeps existing accounts on ZenReader', () => {
  // A brand new configuration uses the app's own folder, so the four clients
  // agree on where an account's books live.
  assert.equal(migrateNamespace('', 'https://dav.jianguoyun.com/dav/', false), 'easyread');
  // An account that already synced keeps the folder it used, so its cloud
  // books do not appear to vanish.
  assert.equal(migrateNamespace('', 'https://dav.jianguoyun.com/dav/', true), 'zenreader');
  // A saved choice always wins.
  assert.equal(migrateNamespace('easyread', 'https://dav.jianguoyun.com/dav/', true), 'easyread');
  assert.equal(migrateNamespace('zenreader', 'https://dav.jianguoyun.com/dav/', false), 'zenreader');
  // The address tells us the folder too.
  assert.equal(migrateNamespace('', 'https://dav.jianguoyun.com/dav/ZenReader/v1', false), 'zenreader');
  assert.equal(migrateNamespace('', 'https://dav.jianguoyun.com/dav/EasyRead', false), 'easyread');
  assert.equal(migrateNamespace('  EASYREAD  ', 'https://dav.jianguoyun.com/dav/', true), 'easyread');
});

test('planPasswordPersistence and resolvePasswordOnLoad pure rules cover Keystore and fallback', () => {
  const mem = new Map();
  const secrets = {
    put: (k, v) => { mem.set(k, v); return true; },
    get: (k) => mem.get(k) || '',
    delete: (k) => mem.delete(k)
  };
  const enc = (v) => Buffer.from(v, 'utf8').toString('base64');
  const plan = planPasswordPersistence('pass-1', secrets, enc);
  assert.deepEqual(plan, { passwordInKeystore: true, storedPassword: '' });
  assert.equal(mem.get(WEBDAV_PASSWORD_SECRET_KEY), 'pass-1');
  assert.ok(!JSON.stringify(plan).includes(enc('pass-1')));

  const cleared = planPasswordPersistence('', secrets, enc);
  assert.equal(cleared.passwordInKeystore, true);
  assert.equal(mem.has(WEBDAV_PASSWORD_SECRET_KEY), false);

  const brokenSecrets = { ...secrets, put: () => false };
  const fallback = planPasswordPersistence('pass-2', brokenSecrets, enc);
  assert.equal(fallback.passwordInKeystore, false);
  assert.equal(fallback.storedPassword, enc('pass-2'));

  assert.deepEqual(resolvePasswordOnLoad('from-ks', '', (s) => enc(s)), {
    password: 'from-ks', rewriteWithoutLegacy: false
  });
  const mig = resolvePasswordOnLoad('', enc('legacy-pass'), (s) =>
    Buffer.from(s, 'base64').toString('utf8'));
  assert.deepEqual(mig, { password: 'legacy-pass', rewriteWithoutLegacy: true });
});

test('SettingsStore migrates legacy Base64 password into Keystore once and deletes on clear', () => {
  box.fs.clear();
  box.secrets.clear();
  box.state.keystoreAvailable = true;
  const syncFile = AppPaths.syncFile();
  const legacyBase64 = Buffer.from('旧密码-secret-123', 'utf8').toString('base64');
  box.fs.set(syncFile, box.utf8(JSON.stringify({
    server: 'https://dav.jianguoyun.com/dav/',
    username: 'u@example.com',
    password: legacyBase64,
    autoSync: true,
    lastSyncAt: 123,
    deviceId: 'dev1'
  })));

  const store = new SettingsStore();
  store.load();
  assert.equal(store.sync.password, '旧密码-secret-123');
  assert.ok(box.secrets.has(WEBDAV_PASSWORD_SECRET_KEY), 'password must be in Keystore after migration');
  const storedCipher = box.secrets.get(WEBDAV_PASSWORD_SECRET_KEY);
  assert.ok(!storedCipher.includes('旧密码'), 'Keystore value must not be raw plaintext');

  let rawJson = new TextDecoder().decode(box.fs.get(syncFile));
  let root = JSON.parse(rawJson);
  assert.equal(root.password, '');
  assert.equal(root.passwordInKeystore, true);
  assert.ok(!rawJson.includes(legacyBase64), 'sync.json must not contain legacy Base64 password');

  // Restart: reads back from Keystore without touching legacy Base64.
  const restarted = new SettingsStore();
  restarted.load();
  assert.equal(restarted.sync.password, '旧密码-secret-123');
  assert.equal(restarted.sync.username, 'u@example.com');

  restarted.sync.password = 'new-password-456';
  restarted.saveSync();
  rawJson = new TextDecoder().decode(box.fs.get(syncFile));
  assert.ok(!rawJson.includes(Buffer.from('new-password-456').toString('base64')));
  assert.ok(!rawJson.includes('new-password-456'));

  restarted.clearPassword();
  assert.equal(box.secrets.has(WEBDAV_PASSWORD_SECRET_KEY), false, 'clearPassword must delete Keystore entry');
  root = JSON.parse(new TextDecoder().decode(box.fs.get(syncFile)));
  assert.equal(root.password, '');
});

test('SettingsStore falls back to sandbox Base64 only when Keystore unavailable and recovers later', () => {
  box.fs.clear();
  box.secrets.clear();
  box.state.keystoreAvailable = false;
  const store = new SettingsStore();
  store.sync.username = 'fallback@example.com';
  store.sync.password = 'fallback-pass';
  store.saveSync();
  const root = JSON.parse(new TextDecoder().decode(box.fs.get(AppPaths.syncFile())));
  assert.equal(root.passwordInKeystore, false);
  assert.ok(root.password.length > 0);

  const loaded = new SettingsStore();
  loaded.load();
  assert.equal(loaded.sync.password, 'fallback-pass');

  box.state.keystoreAvailable = true;
  loaded.load();
  assert.equal(loaded.sync.password, 'fallback-pass');
  assert.equal(JSON.parse(new TextDecoder().decode(box.fs.get(AppPaths.syncFile()))).password, '');
});

test('LibraryBook objectID persists via LibraryStore and SyncHost without deleting target file first', () => {
  box.fs.clear();
  box.deletedPaths.length = 0;
  const store = LibraryStore.shared();
  store.books = [];
  store.load();
  const book = new LibraryBook();
  book.id = 'bookObj1';
  book.title = '测试书';
  book.format = 'EPUB';
  book.path = box.pathsInfo.books + '/a.epub';
  book.objectID = 'oid-initial';
  store.books.push(book);
  store.flush();

  assert.ok(!box.deletedPaths.includes(AppPaths.libraryFile()),
    'writeTextAtomic must never unlink existing library.json');

  const reloaded = LibraryStore.shared();
  reloaded.load();
  assert.equal(reloaded.books.length, 1);
  assert.equal(reloaded.books[0].objectID, 'oid-initial');

  const host = new AndroidSyncHost();
  host.setObjectIdOf(reloaded.books[0], 'oid-updated-99');
  assert.equal(host.objectIdOf(reloaded.books[0]), 'oid-updated-99');
  host.flushLibrary();

  const reloaded2 = LibraryStore.shared();
  reloaded2.load();
  assert.equal(reloaded2.books[0].objectID, 'oid-updated-99');

  const pureJson = LibraryStore.bookToJson(reloaded2.books[0]);
  const pureBack = LibraryStore.bookFromJson(JSON.parse(JSON.stringify(pureJson)));
  assert.equal(pureBack.objectID, 'oid-updated-99');
});

test('LibraryStore debounces progress writes separately and flush writes once immediately', () => {
  box.fs.clear();
  const store = new LibraryStore();
  store.books = [];
  store.load();
  const book = new LibraryBook();
  book.id = 'p1';
  book.path = box.pathsInfo.books + '/p1.txt';
  store.books.push(book);
  store.flush();

  // Install fake window timers.
  const realSetTimeout = window.setTimeout;
  const realClearTimeout = window.clearTimeout;
  const pending = new Map();
  let timerSeq = 1;
  window.setTimeout = (fn, delay) => {
    const id = timerSeq++;
    pending.set(id, { fn, delay });
    return id;
  };
  window.clearTimeout = (id) => pending.delete(id);

  try {
    let libraryWrites = box.state.atomicRenames;

    for (let i = 1; i <= 20; i++) {
      store.updateProgress('p1', i / 20, i / 20, '片段', i / 20, true);
    }
    assert.equal(pending.size, 1, 'many rapid page turns must coalesce into one progress timer');
    const entry = Array.from(pending.values())[0];
    assert.equal(entry.delay, 3000, 'progress debounce delay must be 3000ms');
    assert.equal(box.state.atomicRenames, libraryWrites, 'no write before debounce fires');

    pending.clear();
    entry.fn();
    assert.equal(box.state.atomicRenames, libraryWrites + 1, 'timer fire writes once');

    // Rapid updates then flush() -> one immediate write and timer cancelled.
    for (let i = 1; i <= 5; i++) {
      store.updateProgress('p1', 0.5 + i * 0.01, 0.5 + i * 0.01, '片段', 0.5, true);
    }
    assert.equal(pending.size, 1);
    const writesBeforeFlush = box.state.atomicRenames;
    store.flush();
    assert.equal(box.state.atomicRenames, writesBeforeFlush + 1, 'flush writes immediately once');
    assert.equal(pending.size, 0, 'flush clears pending timers');

    // Structural scheduleSave cancels pending progress timer so no double write.
    store.updateProgress('p1', 0.9, 0.9, '', -1, true);
    assert.equal(pending.size, 1);
    store.scheduleSave();
    assert.equal(pending.size, 1, 'scheduleSave replaces progress timer instead of doubling');
    assert.equal(Array.from(pending.values())[0].delay, 800);
    store.flush();
  } finally {
    window.setTimeout = realSetTimeout;
    window.clearTimeout = realClearTimeout;
    store.flush();
  }
});

test('SyncHost.sha256File is truly async, caches by path|size|mtime and dedupes in-flight calls', async () => {
  box.fs.clear();
  const host = new AndroidSyncHost();
  const path = box.pathsInfo.books + '/hash.txt';
  const bytes = box.utf8('hash me content'.repeat(1000));
  box.fs.set(path, bytes);
  box.mtimes.set(path, 1111);
  box.state.shaAsyncCalls = 0;

  const expected = createHash('sha256').update(Buffer.from(bytes)).digest('hex');
  const p1 = host.sha256File(path);
  const p2 = host.sha256File(path);
  const [d1, d2] = await Promise.all([p1, p2]);
  assert.equal(d1, expected);
  assert.equal(d2, expected);
  assert.equal(box.state.shaAsyncCalls, 1, 'concurrent identical hash calls must be deduped');

  await host.sha256File(path);
  assert.equal(box.state.shaAsyncCalls, 1, 'cache hit must not invoke native hash');

  box.mtimes.set(path, 2222);
  await host.sha256File(path);
  assert.equal(box.state.shaAsyncCalls, 2, 'mtime change must invalidate hash cache');
});

test('SyncHost CBZ pdfPageCountOf and BookService comic cache deletion', () => {
  box.fs.clear();
  box.comicCleared.length = 0;
  const book = new LibraryBook();
  book.id = 'cbz1';
  book.format = 'CBZ';
  book.path = box.pathsInfo.books + '/comic.cbz';
  book.pageCount = 77;
  const host = new AndroidSyncHost();
  assert.equal(host.pdfPageCountOf(book), 77);

  BookService.shared().deleteBookData(book);
  assert.ok(box.comicCleared.includes(book.path), 'deleteBookData must clear Comic cache for the CBZ');
});

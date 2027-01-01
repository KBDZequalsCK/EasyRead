import test from 'node:test';
import assert from 'node:assert/strict';

const TOKEN = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';

function createSandbox(options = {}) {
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
  const state = { failWrite: options.failWrite === true, failRename: options.failRename === true };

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
      if (state.failWrite) return false;
      fs.set(path, utf8(text));
      mtimes.set(path, 1700000000000 + mtimes.size);
      return true;
    },
    writeBase64: (path, b64) => {
      if (state.failWrite) return false;
      fs.set(path, new Uint8Array(Buffer.from(b64, 'base64')));
      return true;
    },
    rename: (from, to) => {
      if (state.failRename) return false;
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
    pdfClear: () => {},
    comicClear: () => {}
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
  return { fs, mtimes, secrets, state, pathsInfo, utf8 };
}

const box = createSandbox();

const NativeBridge = await import('../web/src/services/NativeBridge.ts');
NativeBridge.installNativeCallbacks();
const { AppPaths } = await import('../web/src/services/AppPaths.ts');
const { FileService, FileWriteError } = await import('../web/src/services/FileService.ts');
const { LibraryStore } = await import('../web/src/services/LibraryStore.ts');
const { LibraryBook } = await import('../web/src/model/LibraryModels.ts');
const {
  chooseLibraryRecovery,
  isValidLibraryJson,
  shouldPreserveCorruptInBak,
  corruptLibraryFileName,
  backupLibraryFileName
} = await import('../web/src/services/LibraryRecovery.ts');

const libraryPath = AppPaths.libraryFile();
const backupPath = backupLibraryFileName(libraryPath);

function shelf(books) {
  return JSON.stringify({ version: 1, lastOpenedId: '', activeSource: 'local', books }, null, 2);
}

function namesInFilesDir() {
  return Array.from(box.fs.keys())
    .filter((path) => path.startsWith(box.pathsInfo.files + '/'))
    .map((path) => path.slice((box.pathsInfo.files + '/').length));
}

test('a damaged shelf file is preserved and never replaced by an empty shelf', () => {
  box.fs.clear();
  const damaged = '{"version":1,"books":[{"path":"/x.epub"';
  box.fs.set(libraryPath, box.utf8(damaged));

  const store = new LibraryStore();
  store.load();

  assert.equal(store.books.length, 0, 'a damaged shelf must not produce books');
  assert.ok(store.loadWarning.length > 0, 'the user must be told the shelf was damaged');
  assert.equal(store.writesBlocked, true, 'writes must be blocked after a damaged load');

  // The damaged bytes are kept for forensics.
  const preserved = namesInFilesDir().filter((name) => name.startsWith('library.json.corrupt-'));
  assert.equal(preserved.length, 1, 'the damaged file must be kept as library.json.corrupt-<timestamp>');
  assert.ok(box.fs.has(libraryPath + '.broken'), 'the legacy .broken copy must be kept too');
  assert.equal(
    new TextDecoder().decode(box.fs.get(libraryPath + '.broken')),
    damaged,
    'the forensic copy must hold the original bytes'
  );

  // Any automatic write (progress tick, flush) must leave the file alone.
  store.flush();
  store.scheduleSave();
  store.scheduleProgressSave();
  assert.equal(
    new TextDecoder().decode(box.fs.get(libraryPath)),
    damaged,
    'an empty shelf must never overwrite the damaged file'
  );
});

test('a valid backup restores the shelf after the primary file is damaged', () => {
  box.fs.clear();
  const restored = shelf([
    { id: 'b1', title: '备份里的书', format: 'EPUB', path: '/books/b1.epub', size: 10 }
  ]);
  box.fs.set(libraryPath, box.utf8('not json at all'));
  box.fs.set(backupPath, box.utf8(restored));

  const store = new LibraryStore();
  store.load();
  assert.equal(store.books.length, 1, 'the shelf must come back from the backup');
  assert.equal(store.books[0].title, '备份里的书');
  assert.ok(store.loadWarning.length > 0);
  assert.equal(store.writesBlocked, true, 'writes stay blocked until the user really changes something');

  // The recovered shelf must not be written back over the damaged file yet.
  store.flush();
  assert.equal(new TextDecoder().decode(box.fs.get(libraryPath)), 'not json at all');
  assert.equal(new TextDecoder().decode(box.fs.get(backupPath)), restored,
    'a known-good backup must never be replaced by the damaged file');

  // A real user change unlocks the writes again.
  const book = new LibraryBook();
  book.id = 'b2';
  book.title = '新导入';
  book.format = 'EPUB';
  book.path = '/books/b2.epub';
  store.add(book);
  assert.equal(store.writesBlocked, false);
  store.flush();
  const written = JSON.parse(new TextDecoder().decode(box.fs.get(libraryPath)));
  assert.equal(written.books.length, 2, 'the recovered shelf plus the new book must be saved');
});

test('a normal save rotates the previous shelf into the backup file', () => {
  box.fs.clear();
  const first = shelf([{ id: 'b1', title: '第一本', format: 'TXT', path: '/books/a.txt', size: 1 }]);
  box.fs.set(libraryPath, box.utf8(first));

  const store = new LibraryStore();
  store.load();
  assert.equal(store.books.length, 1);

  const second = shelf([{ id: 'b1', title: '第一本', format: 'TXT', path: '/books/a.txt', size: 1 },
    { id: 'b2', title: '第二本', format: 'TXT', path: '/books/b.txt', size: 2 }]);
  store.books.push(Object.assign(new LibraryBook(), { id: 'b2', title: '第二本', format: 'TXT', path: '/books/b.txt' }));
  store.flush();

  assert.ok(box.fs.has(backupPath), 'a normal save must leave a backup behind');
  assert.equal(new TextDecoder().decode(box.fs.get(backupPath)), first,
    'the backup must hold the previous shelf');
  const current = JSON.parse(new TextDecoder().decode(box.fs.get(libraryPath)));
  assert.equal(current.books.length, 2);
});

test('recovery rules are pure and reject shelf files without a books array', () => {
  assert.equal(isValidLibraryJson(shelf([])), true);
  assert.equal(isValidLibraryJson('{"version":1}'), false);
  assert.equal(isValidLibraryJson('[]'), false);
  assert.equal(isValidLibraryJson(''), false);
  assert.equal(isValidLibraryJson(null), false);
  assert.equal(isValidLibraryJson('{oops'), false);

  const good = chooseLibraryRecovery(shelf([]), null);
  assert.equal(good.source, 'primary');
  assert.equal(good.preserveCorruptPrimary, false);

  const fromBackup = chooseLibraryRecovery('{broken', shelf([{ path: '/a.txt' }]));
  assert.equal(fromBackup.source, 'backup');
  assert.equal(fromBackup.preserveCorruptPrimary, true);
  assert.ok(fromBackup.warning.length > 0);

  const nothing = chooseLibraryRecovery('{broken', '{also broken');
  assert.equal(nothing.source, 'empty');
  assert.equal(nothing.raw, '');
  assert.equal(nothing.preserveCorruptPrimary, true);

  assert.equal(shouldPreserveCorruptInBak(shelf([])), false);
  assert.equal(shouldPreserveCorruptInBak('{broken'), true);
  assert.equal(corruptLibraryFileName('/x/library.json', 42), '/x/library.json.corrupt-42');
});

test('a failed write is reported instead of pretending the data was saved', () => {
  box.state.failWrite = true;
  let reported = '';
  LibraryStore.onSaveError = (message) => { reported = message; };
  const store = new LibraryStore();
  store.books = [];
  store.load();
  store.flush();
  LibraryStore.onSaveError = null;

  assert.ok(reported.length > 0, 'a failed shelf write must be reported to the caller');
  assert.ok(reported.includes(libraryPath), 'the report must name the file that was not written');
  assert.ok(store.lastSaveError.length > 0);

  assert.equal(FileService.writeTextAtomic('/x/y.json', '{}'), false,
    'writeTextAtomic must report failure');
  assert.throws(() => FileService.writeTextAtomicStrict('/x/y.json', '{}'), (error) => {
    assert.ok(error instanceof FileWriteError);
    assert.equal(error.path, '/x/y.json');
    assert.ok(error.message.includes('/x/y.json'));
    return true;
  });

  box.state.failWrite = false;
  box.state.failRename = true;
  assert.equal(FileService.writeTextAtomic('/x/z.json', '{}'), false,
    'a failed rename must report failure too');
  box.state.failRename = false;
  assert.equal(FileService.writeTextAtomic('/x/z.json', '{}'), true,
    'a successful write must report success');
});

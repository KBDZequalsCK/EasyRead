import test from 'node:test';
import assert from 'node:assert/strict';

const TOKEN = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
const pageListeners = {};

globalThis.window = {
  __EASYREAD_BOOT_TOKEN__: TOKEN,
  addEventListener(event, handler) {
    pageListeners[event] = handler;
  },
  document: undefined
};

const NativeBridge = await import('../web/src/services/NativeBridge.ts');
NativeBridge.installNativeCallbacks();

function installMockNative(overrides = {}) {
  const calls = [];
  const defaults = {
    version: () => '1.0.0',
    exists: () => false,
    fileSize: () => 0,
    mtime: () => 0,
    list: () => '[]',
    readText: () => '',
    readBase64: () => '',
    readChunkBase64: () => '',
    writeBase64: () => true,
    writeText: () => true,
    delete: () => true,
    mkdirs: () => true,
    rename: () => true,
    sha256: () => '',
    sha256Async: () => {},
    secretPut: () => true,
    secretGet: () => '',
    secretDelete: () => true,
    importBooks: () => {},
    httpRequest: () => {},
    httpCancel: () => {},
    pdfInfo: () => {},
    pdfPage: () => {},
    pdfClear: () => {},
    comicInfo: () => {},
    comicPage: () => {},
    comicClear: () => {}
  };
  const handlers = { ...defaults, ...overrides };
  const proxy = new Proxy({}, {
    get(_target, prop) {
      if (prop === '__calls') return calls;
      const fn = handlers[prop];
      if (typeof fn !== 'function') {
        throw new Error('unexpected native method ' + String(prop));
      }
      return (token, ...args) => {
        assert.equal(token, TOKEN, `bridge method ${String(prop)} must receive boot token first`);
        calls.push({ method: String(prop), args });
        return fn(...args);
      };
    }
  });
  globalThis.window.Native = proxy;
  return calls;
}

test('module boot consumed the token and removed it from window', () => {
  assert.equal('__EASYREAD_BOOT_TOKEN__' in globalThis.window, false);
});

test('base64 helpers round-trip binary data and base64ToBytesInto honors offsets', () => {
  for (const size of [0, 1, 2, 3, 31, 255, 0x8001, 70000]) {
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i++) bytes[i] = (i * 37 + size) & 0xff;
    const encoded = NativeBridge.bytesToBase64(bytes);
    assert.equal(encoded, size === 0 ? '' : Buffer.from(bytes).toString('base64'));
    const decoded = NativeBridge.base64ToBytes(encoded);
    assert.equal(Buffer.compare(Buffer.from(decoded), Buffer.from(bytes)), 0);
  }
  const target = new Uint8Array(10).fill(0xee);
  const written = NativeBridge.base64ToBytesInto(Buffer.from([1, 2, 3]).toString('base64'), target, 4);
  assert.equal(written, 3);
  assert.deepEqual(Array.from(target), [0xee, 0xee, 0xee, 0xee, 1, 2, 3, 0xee, 0xee, 0xee]);
});

test('readBytes reads via 2MB chunks into exact Uint8Array without full-file readBase64', () => {
  const total = 4 * 1024 * 1024 + 12345;
  const fileBytes = new Uint8Array(total);
  for (let i = 0; i < total; i++) fileBytes[i] = (i * 13 + 7) & 0xff;
  const offsets = [];
  installMockNative({
    exists: () => true,
    fileSize: () => total,
    readBase64: () => {
      throw new Error('readBase64 must not be used by readBytes');
    },
    readChunkBase64: (path, offset, length) => {
      offsets.push([offset, length]);
      return Buffer.from(fileBytes.subarray(offset, offset + length)).toString('base64');
    }
  });
  const result = NativeBridge.readBytes('/books/large.epub');
  assert.equal(result.length, total);
  assert.equal(Buffer.compare(Buffer.from(result), Buffer.from(fileBytes)), 0);
  assert.deepEqual(offsets, [
    [0, 2 * 1024 * 1024],
    [2 * 1024 * 1024, 2 * 1024 * 1024],
    [4 * 1024 * 1024, 12345]
  ]);
});

test('readBytes rejects >512MB files and corrupt chunk sizes clearly', () => {
  installMockNative({
    exists: () => true,
    fileSize: () => 513 * 1024 * 1024,
    readChunkBase64: () => {
      throw new Error('must not read huge file chunks');
    }
  });
  assert.throws(() => NativeBridge.readBytes('/books/huge.mobi'), /文件过大/);

  installMockNative({
    exists: () => true,
    fileSize: () => 1000,
    readChunkBase64: () => Buffer.from([1, 2, 3]).toString('base64')
  });
  assert.throws(() => NativeBridge.readBytes('/books/corrupt.epub'), /分块/);
});

test('assembleChunks assembles exact bytes and rejects gaps, overlaps and bad totals', () => {
  const out = NativeBridge.assembleChunks(6, [
    { offset: 3, data: Uint8Array.from([4, 5, 6]) },
    { offset: 0, data: Uint8Array.from([1, 2, 3]) }
  ]);
  assert.deepEqual(Array.from(out), [1, 2, 3, 4, 5, 6]);
  assert.throws(() => NativeBridge.assembleChunks(6, [
    { offset: 0, data: Uint8Array.from([1, 2]) },
    { offset: 4, data: Uint8Array.from([5, 6]) }
  ]), /偏移/);
  assert.throws(() => NativeBridge.assembleChunks(5, [
    { offset: 0, data: Uint8Array.from([1, 2, 3]) },
    { offset: 2, data: Uint8Array.from([3, 4]) }
  ]), /偏移/);
  assert.throws(() => NativeBridge.assembleChunks(10, [
    { offset: 0, data: Uint8Array.from([1, 2]) }
  ]), /总字节数/);
  assert.throws(() => NativeBridge.assembleChunks(2, [
    { offset: 0, data: Uint8Array.from([1, 2, 3]) }
  ]), /超出总字节数/);
});

test('sha256FileAsync resolves via callback, rejects on error, times out and cleans maps', async () => {
  const expectedHex = 'a'.repeat(64);
  let lastRequestId = '';
  // Mock overrides receive arguments after the token (token verified by proxy).
  installMockNative({
    sha256Async: (id, path) => {
      lastRequestId = id;
      assert.equal(path, '/books/a.txt');
      setTimeout(() => {
        globalThis.window.NativeUI.onSha256Result(JSON.stringify({ id, ok: true, sha256: expectedHex }));
      }, 5);
    }
  });
  const digest = await NativeBridge.sha256FileAsync('/books/a.txt', 500);
  assert.equal(digest, expectedHex);
  assert.ok(lastRequestId.length > 10);
  assert.equal(NativeBridge.pendingWaiterCounts().sha256, 0);
  // Late duplicate callback is ignored harmlessly.
  globalThis.window.NativeUI.onSha256Result(JSON.stringify({ id: lastRequestId, ok: true, sha256: 'b'.repeat(64) }));
  assert.equal(NativeBridge.pendingWaiterCounts().sha256, 0);

  installMockNative({
    sha256Async: (id) => {
      setTimeout(() => {
        globalThis.window.NativeUI.onSha256Result(JSON.stringify({ id, ok: false, error: '磁盘读取失败' }));
      }, 5);
    }
  });
  await assert.rejects(NativeBridge.sha256FileAsync('/missing', 500), /磁盘读取失败/);
  assert.equal(NativeBridge.pendingWaiterCounts().sha256, 0);

  installMockNative({ sha256Async: () => {} });
  await assert.rejects(NativeBridge.sha256FileAsync('/stalled', 25), /超时/);
  assert.equal(NativeBridge.pendingWaiterCounts().sha256, 0);
});

test('http timeout cancels native request and cleans up; pdf/comic timeouts resolve ok:false', async () => {
  const cancelledIds = [];
  let startedIds = 0;
  let endedIds = 0;
  installMockNative({
    httpCancel: (id) => cancelledIds.push(id),
  });
  await assert.rejects(NativeBridge.http('PROPFIND', 'https://dav.example.com/', {
    timeoutMs: 25,
    onRequestStart: () => { startedIds++; },
    onRequestEnd: () => { endedIds++; }
  }), /请求超时/);
  assert.equal(cancelledIds.length, 1);
  assert.equal(startedIds, 1);
  assert.equal(endedIds, 1);
  assert.equal(NativeBridge.pendingWaiterCounts().http, 0);

  installMockNative({
    httpRequest: (id) => {
      setTimeout(() => {
        globalThis.window.NativeUI.onHttpResult(JSON.stringify({ id, ok: true, status: 207, text: '<xml/>' }));
      }, 5);
    }
  });
  const ok = await NativeBridge.http('PROPFIND', 'https://dav.example.com/', { timeoutMs: 500 });
  assert.equal(ok.status, 207);
  assert.equal(NativeBridge.pendingWaiterCounts().http, 0);

  const pageTimeout = await NativeBridge.pdfPage('/p.pdf', 2, 800, 25);
  assert.equal(pageTimeout.ok, false);
  assert.equal(pageTimeout.error, '请求超时');
  assert.equal(pageTimeout.index, 2);
  assert.equal(NativeBridge.pendingWaiterCounts().pdfPage, 0);
  // Late callback after timeout is ignored.
  globalThis.window.NativeUI.onPdfPage(JSON.stringify({ id: pageTimeout.id, ok: true, path: '/x.jpg' }));
  assert.equal(NativeBridge.pendingWaiterCounts().pdfPage, 0);

  const comicTimeout = await NativeBridge.comicInfo('/c.cbz', 25);
  assert.equal(comicTimeout.ok, false);
  assert.equal(NativeBridge.pendingWaiterCounts().comicInfo, 0);
});

test('secret wrappers and pagehide clear every pending waiter map', async () => {
  const secrets = new Map();
  installMockNative({
    secretPut: (key, value) => { secrets.set(key, value); return true; },
    secretGet: (key) => secrets.get(key) || '',
    secretDelete: (key) => { secrets.delete(key); return true; },
    httpRequest: () => {},
    sha256Async: () => {},
    pdfInfo: () => {}
  });
  assert.equal(NativeBridge.secretPut('webdav.password', 'p@ss'), true);
  assert.equal(NativeBridge.secretGet('webdav.password'), 'p@ss');
  assert.equal(NativeBridge.secretDelete('webdav.password'), true);
  assert.equal(NativeBridge.secretGet('webdav.password'), '');

  const httpP = NativeBridge.http('GET', 'https://dav.example.com/', { timeoutMs: 5000 });
  const shaP = NativeBridge.sha256FileAsync('/x', 5000);
  const pdfP = NativeBridge.pdfInfo('/x.pdf', 5000);
  assert.deepEqual(NativeBridge.pendingWaiterCounts(), {
    http: 1, sha256: 1, pdfInfo: 1, pdfPage: 0, comicInfo: 0, comicPage: 0
  });
  assert.equal(typeof pageListeners.pagehide, 'function');
  pageListeners.pagehide();
  assert.deepEqual(NativeBridge.pendingWaiterCounts(), {
    http: 0, sha256: 0, pdfInfo: 0, pdfPage: 0, comicInfo: 0, comicPage: 0
  });
  await assert.rejects(httpP, /页面已关闭/);
  await assert.rejects(shaP, /页面已关闭/);
  const pdfResult = await pdfP;
  assert.equal(pdfResult.ok, false);
});

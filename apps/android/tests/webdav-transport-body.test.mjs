import test from 'node:test';
import assert from 'node:assert/strict';

const TOKEN = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const vfs = new Map();
const httpCalls = [];
let nextStatus = 201;
let nextHeaders = { ETag: '"server-etag"' };

globalThis.window = {
  __EASYREAD_BOOT_TOKEN__: TOKEN,
  addEventListener() {},
  document: undefined,
  Native: {
    paths(token) {
      assert.equal(token, TOKEN);
      return JSON.stringify({
        files: '/mock/files/EasyRead',
        cache: '/mock/cache/EasyRead',
        books: '/mock/files/EasyRead/Books',
        cloudBooks: '/mock/files/EasyRead/CloudBooks',
      });
    },
    mkdirs(token) {
      assert.equal(token, TOKEN);
      return true;
    },
    writeBase64(token, path, base64) {
      assert.equal(token, TOKEN);
      const bin = Buffer.from(base64, 'base64');
      vfs.set(path, new Uint8Array(bin));
      return true;
    },
    delete(token, path) {
      assert.equal(token, TOKEN);
      return vfs.delete(path);
    },
    exists(token, path) {
      assert.equal(token, TOKEN);
      return vfs.has(path);
    },
    httpCancel() {},
    httpRequest(token, id, method, url, headersJson, bodyPath, bodyText, destPath, contentType) {
      assert.equal(token, TOKEN);
      const bodySnapshot = bodyPath ? (vfs.get(bodyPath) || null) : null;
      httpCalls.push({ method, url, headers: JSON.parse(headersJson), bodyPath, bodyText, bodySnapshot });
      queueMicrotask(() => {
        globalThis.window.NativeUI.onHttpResult(JSON.stringify({
          id,
          ok: nextStatus >= 200 && nextStatus < 300,
          status: nextStatus,
          headers: nextHeaders,
          text: '{"received":true}',
          size: 16,
        }));
      });
    },
  },
};

const NativeBridge = await import('../web/src/services/NativeBridge.ts');
NativeBridge.installNativeCallbacks();
const { AndroidWebDavTransport } = await import('../web/src/services/WebDavClient.ts');

function makeSpec(overrides) {
  return {
    method: 'PUT',
    url: 'https://dav.example.com/EasyRead/objects/test.bin',
    headers: { 'Content-Type': 'application/octet-stream' },
    bodyText: '',
    body: null,
    bodyPath: '',
    destPath: '',
    timeoutMs: 5000,
    ...overrides,
  };
}

test('binary spec.body is staged as exact bytes on disk and temp file is cleaned up', async () => {
  const transport = new AndroidWebDavTransport();
  const binary = new Uint8Array([0xff, 0xfe, 0x00, 0xc0, 0x80, 0xed, 0xa0, 0x80, 0x41, 0x00, 0xf4]);
  nextStatus = 201;
  nextHeaders = { ETag: '"after-upload"' };
  const result = await transport.send(makeSpec({
    body: binary,
    headers: { 'Content-Type': 'application/octet-stream', 'If-Match': '"etag-before"' },
  }));
  assert.equal(result.status, 201);
  assert.equal(result.headers.etag, '"after-upload"');
  assert.equal(httpCalls.length, 1);
  const call = httpCalls[0];
  assert.ok(call.bodyPath.startsWith('/mock/cache/EasyRead/Tmp/webdav-body-'));
  assert.equal(call.bodyText, '');
  assert.equal(call.headers['If-Match'], '"etag-before"');
  assert.deepEqual(Array.from(call.bodySnapshot), Array.from(binary));
  assert.equal(vfs.has(call.bodyPath), false, 'temporary staged file must be removed after upload');
});

test('conditional text PUT passes inline body, headers and 412 status with lowercase headers', async () => {
  const transport = new AndroidWebDavTransport();
  httpCalls.length = 0;
  nextStatus = 412;
  nextHeaders = { ETag: '"newer-etag"', 'Retry-After': '2' };
  const result = await transport.send(makeSpec({
    body: null,
    bodyText: '{"hello":"中文"}',
    headers: { 'Content-Type': 'application/json', 'If-Match': '"expected"' },
  }));
  assert.equal(result.status, 412);
  assert.equal(result.headers.etag, '"newer-etag"');
  assert.equal(result.headers['retry-after'], '2');
  assert.deepEqual(httpCalls[0].headers, {
    'Content-Type': 'application/json',
    'If-Match': '"expected"',
  });
  assert.equal(httpCalls[0].bodyPath, '');
  assert.equal(httpCalls[0].bodyText, '{"hello":"中文"}');
  assert.equal(vfs.size, 0, 'text PUT must not create staging files');
});

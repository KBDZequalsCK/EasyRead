import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHttpMethodOptions,
  buildHttpTimeoutPlan,
  evaluateRedirect,
  headerValue,
  isRedirectStatus,
  normalizeResponseHeaders,
  parseUrlOrigin,
  resolveRedirectUrl,
  toExactArrayBuffer,
  uploadSizeNotice,
} from '../entry/src/main/ets/service/WebDavHttpRules.ts';
import { OVERSIZED_UPLOAD_BYTES } from '../entry/src/main/ets/model/ImportPlan.ts';

test('PROPFIND and MKCOL only attach customMethod on API 23+', () => {
  for (const method of ['PROPFIND', 'MKCOL']) {
    for (const apiVersion of [12, 20, 22]) {
      const plan = buildHttpMethodOptions(method, apiVersion);
      assert.equal(plan.method, method);
      assert.equal(plan.useCustomMethod, false);
      assert.equal(plan.customMethod, '');
    }
    const modern = buildHttpMethodOptions(method, 23);
    assert.equal(modern.method, 'POST');
    assert.equal(modern.customMethod, method);
    assert.equal(modern.useCustomMethod, true);
  }
  const get = buildHttpMethodOptions('GET', 12);
  assert.deepEqual({ ...get }, { method: 'GET', customMethod: '', useCustomMethod: false });
});

test('timeouts honour spec.timeoutMs and bound text responses without 15-minute stalls', () => {
  const small = buildHttpTimeoutPlan(0, false);
  assert.equal(small.connectTimeout, 20000);
  assert.equal(small.readTimeout, 60000);
  assert.equal(small.maxLimit, 32 * 1024 * 1024);

  const file = buildHttpTimeoutPlan(0, true);
  assert.equal(file.connectTimeout, 20000);
  assert.equal(file.readTimeout, 180000);
  assert.equal(file.maxLimit, 0);

  const explicit = buildHttpTimeoutPlan(45000, true);
  assert.equal(explicit.readTimeout, 45000);
  assert.equal(explicit.connectTimeout, 20000);
  const short = buildHttpTimeoutPlan(5000, false);
  assert.equal(short.connectTimeout, 5000);
  assert.equal(short.readTimeout, 5000);
});

test('response headers normalize case, arrays, numbers and JSON-string headers', () => {
  const headers = normalizeResponseHeaders({
    ETag: '"abc-123"',
    'Content-Length': 42,
    'Set-Cookie': ['a=1', 'b=2'],
  });
  assert.equal(headers.etag, '"abc-123"');
  assert.equal(headers['content-length'], '42');
  assert.equal(headers['set-cookie'], 'a=1, b=2');

  const fromJson = normalizeResponseHeaders(JSON.stringify({ ETag: 'xyz' }));
  assert.equal(fromJson.etag, 'xyz');
  assert.deepEqual(normalizeResponseHeaders(null), {});
});

test('toExactArrayBuffer never leaks trailing bytes from a larger backing buffer', () => {
  const backing = new Uint8Array([9, 9, 1, 2, 3, 4, 9, 9]);
  const view = backing.subarray(2, 6);
  const exact = toExactArrayBuffer(view);
  assert.equal(exact.byteLength, 4);
  assert.deepEqual(Array.from(new Uint8Array(exact)), [1, 2, 3, 4]);

  const full = new Uint8Array([5, 6]);
  assert.equal(toExactArrayBuffer(full), full.buffer);
});

test('redirect status codes are the ones a server uses to move a request', () => {
  for (const status of [301, 302, 303, 307, 308]) {
    assert.equal(isRedirectStatus(status), true);
  }
  for (const status of [200, 204, 304, 401, 404, 500]) {
    assert.equal(isRedirectStatus(status), false);
  }
});

test('an origin is scheme, host and port, with the default port filled in', () => {
  const secure = parseUrlOrigin('https://dav.example.com/EasyRead/manifest.json');
  assert.equal(secure.valid, true);
  assert.equal(secure.scheme, 'https');
  assert.equal(secure.host, 'dav.example.com');
  assert.equal(secure.port, 443);

  const explicit = parseUrlOrigin('https://dav.example.com:443/x');
  assert.equal(explicit.port, 443);
  assert.equal(explicit.host, 'dav.example.com');

  const plain = parseUrlOrigin('http://127.0.0.1:8080/dav');
  assert.equal(plain.scheme, 'http');
  assert.equal(plain.host, '127.0.0.1');
  assert.equal(plain.port, 8080);

  const credentials = parseUrlOrigin('https://user:secret@dav.example.com/x');
  assert.equal(credentials.host, 'dav.example.com');

  assert.equal(parseUrlOrigin('not a url').valid, false);
  assert.equal(parseUrlOrigin('/relative/path').valid, false);
});

test('a Location header is resolved against the URL that produced it', () => {
  const base = 'https://dav.example.com/EasyRead/objects/book.epub';
  assert.equal(resolveRedirectUrl(base, '/EasyRead/other.epub'),
    'https://dav.example.com/EasyRead/other.epub');
  assert.equal(resolveRedirectUrl(base, 'other.epub'),
    'https://dav.example.com/EasyRead/objects/other.epub');
  assert.equal(resolveRedirectUrl(base, '../other.epub'),
    'https://dav.example.com/EasyRead/other.epub');
  assert.equal(resolveRedirectUrl(base, 'https://dav.example.com/x'),
    'https://dav.example.com/x');
  assert.equal(resolveRedirectUrl(base, '//dav.example.com/x'),
    'https://dav.example.com/x');
  assert.equal(resolveRedirectUrl(base, '   '), '');
});

test('a redirect to another host is refused with a readable error', () => {
  const decision = evaluateRedirect('https://dav.example.com/dav', 'https://evil.example.net/dav');
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'cross-origin');
  assert.match(decision.error, /evil\.example\.net/);
  assert.match(decision.error, /拒绝/);
  assert.equal(decision.targetUrl, '');
});

test('a redirect that downgrades https to http is refused', () => {
  const decision = evaluateRedirect('https://dav.example.com/dav', 'http://dav.example.com/dav');
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'downgrade');
  assert.match(decision.error, /HTTPS/);
});

test('a redirect that changes the port is a different origin', () => {
  const decision = evaluateRedirect('https://dav.example.com/dav', 'https://dav.example.com:8443/dav');
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'cross-origin');
});

test('a redirect inside the same origin is allowed', () => {
  const decision = evaluateRedirect('https://dav.example.com/dav', '/dav/objects/book.epub');
  assert.equal(decision.allowed, true);
  assert.equal(decision.reason, 'ok');
  assert.equal(decision.targetUrl, 'https://dav.example.com/dav/objects/book.epub');
  assert.equal(decision.error, '');

  const relative = evaluateRedirect('https://dav.example.com/dav/x.epub', 'y.epub');
  assert.equal(relative.allowed, true);
  assert.equal(relative.targetUrl, 'https://dav.example.com/dav/y.epub');

  const explicitPort = evaluateRedirect('https://dav.example.com:443/dav', '/dav/x');
  assert.equal(explicitPort.allowed, true);
});

test('a redirect without a Location header is refused instead of followed', () => {
  const decision = evaluateRedirect('https://dav.example.com/dav', '');
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'missing-location');
  assert.match(decision.error, /Location/);
});

test('a redirect on a plain http server to the same host is allowed', () => {
  const decision = evaluateRedirect('http://127.0.0.1:8080/dav', '/dav/x');
  assert.equal(decision.allowed, true);
  assert.equal(decision.targetUrl, 'http://127.0.0.1:8080/dav/x');
});

test('only the Location header is read from a redirect response', () => {
  const headers = normalizeResponseHeaders({
    Location: 'https://dav.example.com/other',
    ETag: '"stale"',
    'Content-Length': 12,
  });
  assert.equal(headerValue(headers, 'location'), 'https://dav.example.com/other');
  assert.equal(headerValue(headers, 'etag'), '"stale"');
  assert.equal(headerValue(headers, 'missing'), '');
});

test('an oversized book gets a readable upload warning', () => {
  assert.equal(uploadSizeNotice(1024), '');
  assert.equal(uploadSizeNotice(OVERSIZED_UPLOAD_BYTES), '');
  const notice = uploadSizeNotice(OVERSIZED_UPLOAD_BYTES + 1024 * 1024);
  assert.match(notice, /MB/);
  assert.match(notice, /内存/);
});

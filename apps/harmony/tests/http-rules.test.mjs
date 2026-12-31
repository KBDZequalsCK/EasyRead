import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHttpMethodOptions,
  buildHttpTimeoutPlan,
  normalizeResponseHeaders,
  toExactArrayBuffer,
} from '../entry/src/main/ets/service/WebDavHttpRules.ts';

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

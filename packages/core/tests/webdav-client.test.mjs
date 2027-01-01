/**
 * Shared WebDAV client tests.
 *
 * Runs against an in-memory transport, so the protocol logic is exercised
 * identically on HarmonyOS and Android without touching a real server. Both
 * clients only supply the transport; everything tested here is shared code.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WebDavClient, WebDavError, JsonCodec, base64EncodeBytes, base64Utf8, sha256Hex, sha256Text,
  utf8Decode, utf8Encode, TextCodec,
} from 'easyread_core';

function getHeader(headers, name) {
  if (!headers) return undefined;
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return undefined;
}

function etagFor(bytes) {
  return '"' + sha256Hex(bytes).slice(0, 32) + '"';
}

function matchesTagList(headerValue, currentEtag, exists) {
  const parts = String(headerValue).split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.includes('*')) return exists;
  return exists && parts.includes(currentEtag);
}

class FakeTransport {
  constructor(rootUrl) {
    this.root = rootUrl;
    this.objects = new Map();       // path (relative to root) -> Uint8Array
    this.collections = new Set();   // path without trailing slash
    this.requests = [];
    this.hooks = [];
    this.suppressEtag = false;
    this.failCollectionDeletes = new Set();
    this.modifiedAt = new Map();    // path -> server modification time (ms)
    this.cancelCalls = 0;
  }

  relative(url) {
    assert.ok(url.startsWith(this.root), `request ${url} must stay under layout root ${this.root}`);
    return url.slice(this.root.length);
  }

  dirs() {
    const set = new Set(this.collections);
    for (const key of this.objects.keys()) {
      const parts = key.split('/');
      let acc = '';
      for (let i = 0; i < parts.length - 1; i++) {
        acc = acc ? acc + '/' + parts[i] : parts[i];
        set.add(acc);
      }
    }
    return set;
  }

  /** One PROPFIND response entry, with the server's modification time when known. */
  propfindResponse(href) {
    const path = this.relative(href).replace(/\/+$/, '');
    const modified = this.modifiedAt.get(path);
    let props = `<d:resourcetype>${href.endsWith('/') ? '<d:collection/>' : ''}</d:resourcetype>`;
    if (modified !== undefined) {
      props += `<d:getlastmodified>${new Date(modified).toUTCString()}</d:getlastmodified>`;
    }
    return `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop>` +
      `<d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  }

  ok(status, bytes = new Uint8Array(0), extraHeaders = {}) {
    const headers = { ...extraHeaders };
    if (!this.suppressEtag && extraHeaders.etag === undefined) headers.etag = etagFor(bytes);
    return { status, bytes, headers };
  }

  async send(spec) {
    this.requests.push({
      method: spec.method, url: spec.url, headers: spec.headers, bodyPath: spec.bodyPath,
      destPath: spec.destPath, timeoutMs: spec.timeoutMs, bodyText: spec.bodyText, body: spec.body,
    });
    for (const hook of this.hooks) {
      const custom = await hook(spec, this);
      if (custom !== undefined && custom !== null) return custom;
    }
    const path = this.relative(spec.url);
    const clean = path.replace(/\/+$/, '');
    const hadSlash = path.endsWith('/');

    if (spec.method === 'PROPFIND') {
      const dirs = this.dirs();
      const exists = clean === '' || dirs.has(clean) || this.objects.has(clean);
      if (!exists) return { status: 404, bytes: new Uint8Array(0), headers: {} };
      const hrefs = [];
      const selfHref = clean === '' ? this.root : this.root + clean + (dirs.has(clean) ? '/' : '');
      hrefs.push(selfHref);
      if (spec.headers['Depth'] !== '0') {
        const prefix = clean === '' ? '' : clean + '/';
        const children = new Set();
        for (const key of this.objects.keys()) {
          if (!key.startsWith(prefix)) continue;
          const rest = key.slice(prefix.length);
          if (rest && !rest.includes('/')) children.add(this.root + key);
        }
        for (const dir of dirs) {
          if (!dir.startsWith(prefix) || dir === clean) continue;
          const rest = dir.slice(prefix.length);
          if (rest && !rest.includes('/')) children.add(this.root + dir + '/');
        }
        for (const href of children) hrefs.push(href);
      }
      return { status: 207, bytes: utf8Encode('<d:multistatus>' + hrefs.map((h) => this.propfindResponse(h)).join('') + '</d:multistatus>'), headers: {} };
    }
    if (spec.method === 'MKCOL') {
      if (this.collections.has(clean)) return { status: 405, bytes: new Uint8Array(0), headers: {} };
      const slash = clean.lastIndexOf('/');
      const parent = slash >= 0 ? clean.slice(0, slash) : '';
      if (parent !== '' && !this.collections.has(parent)) return { status: 409, bytes: new Uint8Array(0), headers: {} };
      this.collections.add(clean);
      return { status: 201, bytes: new Uint8Array(0), headers: {} };
    }
    if (spec.method === 'PUT') {
      const slash = clean.lastIndexOf('/');
      const parent = slash >= 0 ? clean.slice(0, slash) : '';
      if (parent !== '' && !this.collections.has(parent)) return { status: 409, bytes: new Uint8Array(0), headers: {} };
      const current = this.objects.get(clean);
      const currentEtag = current ? etagFor(current) : '';
      const ifMatch = getHeader(spec.headers, 'If-Match');
      const ifNoneMatch = getHeader(spec.headers, 'If-None-Match');
      if (ifMatch !== undefined && !matchesTagList(ifMatch, currentEtag, current !== undefined)) {
        return { status: 412, bytes: new Uint8Array(0), headers: {} };
      }
      if (ifNoneMatch !== undefined && matchesTagList(ifNoneMatch, currentEtag, current !== undefined)) {
        return { status: 412, bytes: new Uint8Array(0), headers: {} };
      }
      let bytes = new Uint8Array(0);
      if (spec.body !== null) bytes = spec.body;
      else if (spec.bodyText) bytes = utf8Encode(spec.bodyText);
      this.objects.set(clean, bytes);
      this.modifiedAt.set(clean, Date.now());
      return { status: 201, bytes: new Uint8Array(0), headers: this.suppressEtag ? {} : { etag: etagFor(bytes) } };
    }
    if (spec.method === 'GET') {
      const bytes = this.objects.get(clean);
      if (!bytes) return { status: 404, bytes: new Uint8Array(0), headers: {} };
      return { status: 200, bytes, headers: this.suppressEtag ? {} : { etag: etagFor(bytes) } };
    }
    if (spec.method === 'DELETE') {
      if (hadSlash) {
        if (this.failCollectionDeletes.has(clean)) {
          return { status: 400, bytes: new Uint8Array(0), headers: {} };
        }
        let removed = false;
        for (const key of Array.from(this.objects.keys())) {
          if (key.startsWith(clean + '/')) {
            this.objects.delete(key);
            removed = true;
          }
        }
        for (const dir of Array.from(this.collections)) {
          if (dir === clean || dir.startsWith(clean + '/')) {
            this.collections.delete(dir);
            removed = true;
          }
        }
        return { status: removed ? 204 : 404, bytes: new Uint8Array(0), headers: {} };
      }
      if (!this.objects.delete(clean)) return { status: 404, bytes: new Uint8Array(0), headers: {} };
      return { status: 204, bytes: new Uint8Array(0), headers: {} };
    }
    return { status: 400, bytes: new Uint8Array(0), headers: {} };
  }

  cancel() {
    this.cancelCalls += 1;
  }
}

function makeClient(namespace, server = 'https://dav.jianguoyun.com/dav/', retryBaseDelayMs = 0) {
  const layout = namespace === 'zenreader' ? 'ZenReader/v1/' : 'EasyRead/';
  const rootUrl = 'https://dav.jianguoyun.com/dav/' + layout;
  const transport = new FakeTransport(rootUrl);
  const client = new WebDavClient(transport, server, 'user', '应用密码', namespace, 'Test/1.0', retryBaseDelayMs);
  return { client, transport, rootUrl };
}

function digestOf(payload) {
  const node = JsonCodec.parse(JSON.stringify(payload));
  node.remove('createdAt');
  const canonical = JsonCodec.canonical(node);
  return { sha: sha256Text(canonical), size: utf8Encode(canonical).length, canonical };
}

function seedFolder(transport, name, bodyObj, withSnapshotManifest = false, badHash = false) {
  const bodyText = JSON.stringify(bodyObj);
  const dataPath = `snapshots/${name}/readerzen.json`;
  transport.objects.set(dataPath, utf8Encode(bodyText));
  if (withSnapshotManifest) {
    const d = digestOf(bodyObj);
    transport.objects.set(`snapshots/${name}/manifest.json`, utf8Encode(JSON.stringify({
      dataPath, snapshotRoot: 'snapshots/' + name,
      dataSha256: badHash ? '0'.repeat(64) : d.sha, dataSize: d.size,
    })));
  }
  return dataPath;
}

test('snapshotNames lists snapshot folders newest first and ignores other entries', async () => {
  const { client, transport } = makeClient('zenreader');
  transport.collections.add('snapshots');
  transport.objects.set('snapshots/20261230-101530-001/readerzen.json', utf8Encode('{}'));
  transport.objects.set('snapshots/20261230-120000-002/readerzen.json', utf8Encode('{}'));
  transport.objects.set('objects/books/x.epub', utf8Encode('data'));
  const names = await client.snapshotNames();
  assert.deepEqual(names, ['20261230-120000-002', '20261230-101530-001']);
});

test('snapshotNames accepts Windows hex suffix and legacy names while filtering junk', async () => {
  const { client, transport } = makeClient('zenreader');
  transport.collections.add('snapshots');
  const good = [
    '20261230-101530-001',
    '20261230-120000-123-abcdef',
    '20261230-130000-001-ABCDEF',
    '20261230-140000-999',
  ];
  for (const name of good) {
    transport.objects.set(`snapshots/${name}/readerzen.json`, utf8Encode('{}'));
  }
  for (const bad of ['random', '20261230-120000', '20261230-120000-123-', '20261230_120000_123']) {
    transport.objects.set(`snapshots/${bad}/readerzen.json`, utf8Encode('{}'));
  }
  transport.collections.add('snapshots/not-a-snapshot-dir');
  const names = await client.snapshotNames();
  assert.ok(names.includes('20261230-120000-123-abcdef'));
  assert.ok(names.includes('20261230-101530-001'));
  assert.equal(names.length, good.length);
});

test('empty cloud returns null from latestSnapshotOrNull and creates the layout folder once', async () => {
  const { client, transport } = makeClient('easyread');
  assert.equal(await client.latestSnapshotOrNull(), null);
  assert.ok(transport.requests.some((r) => r.method === 'MKCOL' && r.url === 'https://dav.jianguoyun.com/dav/EasyRead/'));
  await client.ensureRoot();
  const mkcols = transport.requests.filter((r) => r.method === 'MKCOL');
  assert.equal(mkcols.length, 1, 'ensureRoot is cached and never nests layout paths');
});

test('latestSnapshot follows manifest dataPath when present', async () => {
  const { client, transport } = makeClient('zenreader');
  transport.objects.set('manifest.json', utf8Encode(JSON.stringify({
    dataPath: 'snapshots/20261230-120000-002/readerzen.json',
    snapshotRoot: 'snapshots/20261230-120000-002',
  })));
  transport.objects.set('snapshots/20261230-120000-002/readerzen.json', utf8Encode(JSON.stringify({ files: [{ objectID: 'a' }] })));
  const info = await client.latestSnapshot();
  assert.equal(info.name, '20261230-120000-002');
  assert.equal(info.node.get('files').arrayValue.length, 1);
});

test('createSnapshot handles parent collection creation and PUTs JSON', async () => {
  const { client, transport, rootUrl } = makeClient('easyread');
  const ok = await client.createSnapshot('20261230-120000-002', '{"files":[]}');
  assert.equal(ok, true);
  assert.equal(utf8Decode(transport.objects.get('snapshots/20261230-120000-002/readerzen.json')), '{"files":[]}');
  assert.ok(transport.objects.has('snapshots/20261230-120000-002/readerzen.json'));
  assert.equal(client.root, rootUrl);
});

test('deleteObject deletes blobs and refuses paths outside objects/', async () => {
  const { client, transport } = makeClient('zenreader');
  transport.objects.set('objects/books/aaa.epub', utf8Encode('book'));
  assert.equal(await client.deleteObject('objects/books/aaa.epub'), true);
  assert.equal(transport.objects.has('objects/books/aaa.epub'), false);
  assert.equal(await client.deleteObject('objects/books/aaa.epub'), false, 'already gone returns false');
  await assert.rejects(() => client.deleteObject('../escape.epub'), WebDavError);
  await assert.rejects(() => client.deleteObject('snapshots/20261230-120000-002/readerzen.json'), WebDavError);
  await assert.rejects(() => client.deleteObject('snapshots/20261230-120000-002/'), WebDavError);
  await assert.rejects(() => client.deleteObject('objects/../../escape'), WebDavError);
});

test('a path from the cloud cannot walk out of the library folder', async () => {
  const { client, transport } = makeClient('zenreader');
  const sent = [];
  const original = transport.send;
  transport.send = (spec) => {
    sent.push(spec.url);
    return original.call(transport, spec);
  };

  // A snapshot comes from another device, so the paths it records are
  // untrusted input. A ".." segment would leave the library folder.
  await assert.rejects(() => client.getText('snapshots/../../escape.json'), WebDavError);
  await assert.rejects(() => client.download('objects/books/../../escape.epub'), WebDavError);
  await assert.rejects(() => client.downloadTo('objects/../escape.epub', '/tmp/x'), WebDavError);
  await assert.rejects(() => client.readSnapshotBody('snapshots/../../escape.json'), WebDavError);
  assert.equal(sent.length, 0, 'no request may be sent for a path that walks out');

  // A normal path still works.
  transport.objects.set('manifest.json', utf8Encode('{"a":1}'));
  await client.getText('manifest.json');
  assert.equal(sent.length, 1);
  assert.ok(sent[0].endsWith('/manifest.json'), sent[0]);
});

test('Basic auth header is UTF-8 base64 of account and app password', () => {
  assert.equal(base64Utf8('user:应用密码'), Buffer.from('user:应用密码', 'utf8').toString('base64'));
  assert.equal(base64Utf8('a'), Buffer.from('a').toString('base64'));
  assert.equal(base64Utf8('ab'), Buffer.from('ab').toString('base64'));
  assert.equal(base64Utf8('abc'), Buffer.from('abc').toString('base64'));
  assert.equal(base64Utf8(''), '');
});

test('base64 matches the reference implementation for every byte length 0..64', () => {
  for (let length = 0; length <= 64; length++) {
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) bytes[i] = (i * 37 + length * 11) & 0xFF;
    assert.equal(base64EncodeBytes(bytes), Buffer.from(bytes).toString('base64'), `length ${length}`);
  }
  for (const text of ['', 'a', 'ab', 'abc', 'user:pass', 'user:应用密码', '🔥🔥🔥']) {
    assert.equal(base64Utf8(text), Buffer.from(text, 'utf8').toString('base64'), text);
  }
});

test('utf8Encode and utf8Decode delegate to TextCodec and round trip multi-byte text', () => {
  const text = '给岁月以文明 — Book 三 🔥 𝄞';
  assert.equal(utf8Decode(utf8Encode(text)), text);
  assert.deepEqual(utf8Encode(text), new TextEncoder().encode(text));
  for (const bytes of [new Uint8Array([0xC0, 0xAF]), new Uint8Array([0xED, 0xA0, 0x80]), new Uint8Array([0xE4, 0xB8]), new Uint8Array([0xF0, 0x9F, 0x94])]) {
    assert.equal(utf8Decode(bytes), TextCodec.decodeUtf8(bytes), 'delegates exact WHATWG replacement semantics');
    assert.equal(utf8Decode(bytes), new TextDecoder('utf-8').decode(bytes));
  }
});

test('a server rejecting credentials raises WebDavError with status 401', async () => {
  const transport = { send: async () => ({ status: 401, bytes: new Uint8Array(0) }) };
  const client = new WebDavClient(transport, 'https://dav.example.com/dav', 'u', 'wrong', 'zenreader');
  await assert.rejects(() => client.snapshotNames(), (error) => {
    assert.ok(error instanceof WebDavError);
    assert.equal(error.status, 401);
    return true;
  });
});

// ------------------------------------------------------- ETag & conditions

test('headerValue and etagOf read headers case-insensitively and tolerate missing headers', () => {
  assert.equal(WebDavClient.headerValue({ ETag: '"abc"' }, 'etag'), '"abc"');
  assert.equal(WebDavClient.headerValue({ 'RETRY-AFTER': '3' }, 'Retry-After'), '3');
  assert.equal(WebDavClient.headerValue(undefined, 'etag'), '');
  assert.equal(WebDavClient.etagOf({ status: 200, bytes: new Uint8Array(0), headers: { ETag: ' "v2" ' } }), '"v2"');
});

test('rootManifestResource returns status, node and etag and strictly validates JSON', async () => {
  const { client, transport } = makeClient('easyread');
  const missing = await client.rootManifestResource();
  assert.equal(missing.status, 404);
  assert.equal(missing.node, null);

  transport.objects.set('manifest.json', utf8Encode('{"dataPath":"snapshots/a/readerzen.json"}'));
  const found = await client.rootManifestResource();
  assert.equal(found.status, 200);
  assert.ok(found.etag.length > 0);
  assert.equal(found.node.get('dataPath').asString(), 'snapshots/a/readerzen.json');

  // Uppercase ETag header from a non-lowercasing transport
  transport.hooks.push((spec) => {
    if (spec.method === 'GET' && spec.url.endsWith('/manifest.json')) {
      return { status: 200, bytes: utf8Encode('{"ok":1}'), headers: { ETag: '"UPPER"' } };
    }
    return null;
  });
  const upper = await client.rootManifestResource();
  assert.equal(upper.etag, '"UPPER"');
  transport.hooks.length = 0;

  for (const bad of ['{"dataPath":', '[]', 'null', '{"a":1} trailing']) {
    transport.objects.set('manifest.json', utf8Encode(bad));
    await assert.rejects(() => client.rootManifestResource(), WebDavError, bad);
  }
  transport.objects.set('manifest.json', utf8Encode('{"dataPath":"snapshots/20261230-120000-001/readerzen.json"'));
  await assert.rejects(() => client.rootManifestResource(), WebDavError, 'outer brace truncated');
});

test('putConditional distinguishes 2xx success and 412 precondition failure and never retries 412', async () => {
  const { client, transport } = makeClient('easyread');
  const first = await client.putTextIfMatch('manifest.json', '{"v":1}', 'application/json; charset=utf-8', '', '*');
  assert.ok(first.status === 200 || first.status === 201 || first.status === 204);
  const v1Bytes = transport.objects.get('manifest.json');
  const etag1 = etagFor(v1Bytes);

  const putCountBefore = transport.requests.filter((r) => r.method === 'PUT' && r.url.endsWith('/manifest.json')).length;
  const stale = await client.putConditional('manifest.json', '{"v":2}', 'application/json', etag1 + '-stale', '');
  assert.equal(stale.status, 412);
  const putCountAfter = transport.requests.filter((r) => r.method === 'PUT' && r.url.endsWith('/manifest.json')).length;
  assert.equal(putCountAfter, putCountBefore + 1, '412 conditional PUT is sent exactly once (no retry)');

  const clashCreate = await client.putConditional('manifest.json', '{"v":2}', 'application/json', '', '*');
  assert.equal(clashCreate.status, 412);
  assert.equal(utf8Decode(transport.objects.get('manifest.json')), '{"v":1}', 'failed conditional PUT did not overwrite');

  const good = await client.putConditional('manifest.json', '{"v":2}', 'application/json', etag1, '');
  assert.equal(good.status, 201);
  assert.equal(utf8Decode(transport.objects.get('manifest.json')), '{"v":2}');

  // Non-2xx, non-412/409 statuses throw WebDavError with status.
  transport.hooks.push((spec) => {
    if (spec.method === 'PUT' && spec.url.endsWith('/other.json')) {
      return { status: 507, bytes: new Uint8Array(0), headers: {} };
    }
    return null;
  });
  await assert.rejects(() => client.putConditional('other.json', '{}', 'application/json', '', '*'), (e) => {
    assert.ok(e instanceof WebDavError);
    assert.equal(e.status, 507);
    return true;
  });
  // Ordinary putText/putObject keep Promise<void> compatibility.
  assert.equal(await client.putText('plain.txt', 'hi', 'text/plain'), undefined);
  assert.equal(await client.putObject('objects/books/x.epub', utf8Encode('x'), 'application/octet-stream'), undefined);
});

// ------------------------------------------------------------ timeouts

test('spec.timeoutMs is set with large/small defaults and caller overrides', async () => {
  const { client, transport } = makeClient('easyread');
  transport.objects.set('objects/books/a.epub', utf8Encode('abc'));
  await client.downloadTo('objects/books/a.epub', '');
  await client.putFile('objects/books/b.epub', '/local/b.epub', 'application/octet-stream');
  await client.putText('manifest.json', '{"files":[]}', 'application/json');
  await client.get('manifest.json');
  await client.putText('manifest.json', '{}', 'application/json', 4444);
  await client.downloadTo('objects/books/a.epub', '', 98765);

  const byMethod = (m) => transport.requests.filter((r) => r.method === m);
  const downloads = byMethod('GET');
  assert.equal(downloads[0].timeoutMs, 120000, 'downloadTo default 120s');
  assert.equal(downloads[downloads.length - 1].timeoutMs, 98765);
  const puts = byMethod('PUT');
  assert.equal(puts[0].timeoutMs, 120000, 'putFile default 120s');
  assert.equal(puts[1].timeoutMs, 30000, 'putText default 30s');
  assert.equal(puts[2].timeoutMs, 4444, 'caller override wins');
  assert.equal(byMethod('GET').some((r) => r.url.endsWith('/manifest.json') && r.timeoutMs === 30000), true);
});

// -------------------------------------------------------------- retries

test('retries status 0 and 503 up to total attempts and succeeds', async () => {
  let n1 = 0;
  const t1 = { send: async () => { n1 += 1; return n1 < 3 ? { status: 0, bytes: new Uint8Array(0) } : { status: 200, bytes: utf8Encode('ok'), headers: {} }; } };
  const c1 = new WebDavClient(t1, 'https://dav.example.com/dav', 'u', 'p', 'easyread', 'UA', 0);
  assert.equal(utf8Decode(await c1.get('a.json')), 'ok');
  assert.equal(n1, 3);

  let n2 = 0;
  const t2 = { send: async () => { n2 += 1; if (n2 === 1) throw new Error('socket hang up'); return n2 === 2 ? { status: 503, bytes: new Uint8Array(0) } : { status: 200, bytes: utf8Encode('fine'), headers: {} }; } };
  const c2 = new WebDavClient(t2, 'https://dav.example.com/dav', 'u', 'p', 'easyread', 'UA', 1);
  assert.equal(utf8Decode(await c2.get('a.json')), 'fine');
  assert.equal(n2, 3);

  // Exhausted 503 keeps its HTTP status and stops at configured max attempts.
  let n3 = 0;
  const t3 = { send: async () => { n3 += 1; return { status: 503, bytes: new Uint8Array(0), headers: {} }; } };
  const c3 = new WebDavClient(t3, 'https://dav.example.com/dav', 'u', 'p', 'easyread', 'UA', 0, 4);
  await assert.rejects(() => c3.get('a.json'), (e) => e instanceof WebDavError && e.status === 503);
  assert.equal(n3, 4);
});

test('never retries 401, 403, 404, 409 or 412', async () => {
  for (const status of [401, 403, 409, 412]) {
    let calls = 0;
    const t = { send: async () => { calls += 1; return { status, bytes: new Uint8Array(0), headers: {} }; } };
    const c = new WebDavClient(t, 'https://dav.example.com/dav', 'u', 'p', 'easyread', 'UA', 0);
    await assert.rejects(() => c.get('a.json'), (e) => e instanceof WebDavError && e.status === status);
    assert.equal(calls, 1, `status ${status} not retried on GET`);
  }
  let notFoundCalls = 0;
  const t404 = { send: async () => { notFoundCalls += 1; return { status: 404, bytes: new Uint8Array(0), headers: {} }; } };
  const c404 = new WebDavClient(t404, 'https://dav.example.com/dav', 'u', 'p', 'easyread', 'UA', 0);
  assert.equal(await c404.get('missing.json'), null);
  assert.equal(notFoundCalls, 1);
});

test('Retry-After is honored and capped at 10 seconds on the real backoff timer', async () => {
  assert.equal(WebDavClient.retryDelayMs(350, 0, '60'), 10000);
  assert.equal(WebDavClient.retryDelayMs(350, 0, '2'), 2000);
  assert.equal(WebDavClient.retryDelayMs(350, 0, '0'), 0);
  assert.equal(WebDavClient.retryDelayMs(350, 0, ''), 350);
  assert.equal(WebDavClient.retryDelayMs(350, 1, ''), 1050);
  assert.equal(WebDavClient.retryDelayMs(350, 2, ''), 2450);

  // Capture real setTimeout delays while making timers fire immediately.
  const originalSetTimeout = globalThis.setTimeout;
  const delays = [];
  globalThis.setTimeout = (cb, ms, ...rest) => {
    delays.push(ms);
    return originalSetTimeout(cb, 0, ...rest);
  };
  try {
    let calls = 0;
    const t = {
      send: async () => {
        calls += 1;
        if (calls <= 2) {
          return { status: 503, bytes: new Uint8Array(0), headers: { 'Retry-After': '60' } };
        }
        return { status: 200, bytes: utf8Encode('done'), headers: {} };
      },
    };
    // retryBaseDelayMs = 350 (default production value -> scale 1) so Retry-After is exact.
    const client = new WebDavClient(t, 'https://dav.example.com/dav', 'u', 'p', 'easyread', 'UA');
    assert.equal(utf8Decode(await client.get('a.json')), 'done');
    assert.deepEqual(delays, [10000, 10000], 'Retry-After: 60 sleeps exactly the 10s cap');
  } finally {
    globalThis.setTimeout = originalSetTimeout;
  }

  // With retryBaseDelayMs: 0, end-to-end completes in milliseconds without real sleeping.
  const start = Date.now();
  const t0 = { send: async () => ({ status: 503, bytes: new Uint8Array(0), headers: { 'Retry-After': '30' } }) };
  const c0 = new WebDavClient(t0, 'https://dav.example.com/dav', 'u', 'p', 'easyread', 'UA', 0);
  await assert.rejects(() => c0.get('a.json'), WebDavError);
  assert.ok(Date.now() - start < 1000, 'retryBaseDelayMs 0 avoids slow sleeps');
});

test('cancellation stops retries immediately and calls transport.cancel', async () => {
  let calls = 0;
  const transport = {
    cancelCalls: 0,
    cancel() { this.cancelCalls += 1; },
    send: async () => { calls += 1; return { status: 503, bytes: new Uint8Array(0), headers: {} }; },
  };
  const client = new WebDavClient(transport, 'https://dav.example.com/dav', 'u', 'p', 'easyread', 'UA', 0);
  transport.send = async () => {
    calls += 1;
    client.cancel();
    return { status: 503, bytes: new Uint8Array(0), headers: {} };
  };
  await assert.rejects(() => client.get('a.json'), (e) => e instanceof WebDavError && /取消/.test(e.message));
  assert.equal(calls, 1, 'cancelled client does not retry');
  assert.equal(transport.cancelCalls, 1);

  // Also aborts when transport.send itself rejects due to transport.cancel().
  let calls2 = 0;
  const transport2 = {
    cancelled: false,
    cancel() { this.cancelled = true; },
    send: async () => { calls2 += 1; throw new Error('request aborted by cancel'); },
  };
  const client2 = new WebDavClient(transport2, 'https://dav.example.com/dav', 'u', 'p', 'easyread', 'UA', 0);
  transport2.send = async () => { calls2 += 1; client2.cancel(); throw new Error('request aborted by cancel'); };
  await assert.rejects(() => client2.get('a.json'), (e) => e instanceof WebDavError && /取消/.test(e.message));
  assert.equal(calls2, 1);
  assert.equal(transport2.cancelled, true);
});

// ------------------------------------------- snapshot hash & structure rules

test('latestSnapshotOrNull verifies canonical dataSha256/dataSize and rejects mismatch without fallback', async () => {
  const { client, transport } = makeClient('zenreader');
  const goodBody = { app: 'readerZen', createdAt: 5000, files: [{ objectID: 'good-1', displayName: 'A', fileType: 'epub' }] };
  const goodPath = seedFolder(transport, '20261230-120000-000', goodBody, false);
  const d = digestOf(goodBody);

  // Legacy manifest without hash still works when structure is strict.
  transport.objects.set('manifest.json', utf8Encode(JSON.stringify({ dataPath: goodPath, snapshotRoot: 'snapshots/20261230-120000-000' })));
  assert.equal((await client.latestSnapshot()).node.get('files').arrayValue.length, 1);

  // Valid hash + size passes.
  transport.objects.set('manifest.json', utf8Encode(JSON.stringify({
    dataPath: goodPath, snapshotRoot: 'snapshots/20261230-120000-000', dataSha256: d.sha, dataSize: d.size,
  })));
  assert.equal((await client.latestSnapshot()).name, '20261230-120000-000');

  // Decoy older valid folder on disk: hash mismatch must NOT fall back to it.
  seedFolder(transport, '20261229-120000-000', { files: [{ objectID: 'decoy' }] }, true);

  transport.objects.set('manifest.json', utf8Encode(JSON.stringify({
    dataPath: goodPath, snapshotRoot: 'snapshots/20261230-120000-000', dataSha256: 'f'.repeat(64), dataSize: d.size,
  })));
  await assert.rejects(() => client.latestSnapshotOrNull(), (e) => e instanceof WebDavError && /校验失败/.test(e.message));

  transport.objects.set('manifest.json', utf8Encode(JSON.stringify({
    dataPath: goodPath, snapshotRoot: 'snapshots/20261230-120000-000', dataSha256: d.sha, dataSize: d.size + 1,
  })));
  await assert.rejects(() => client.latestSnapshotOrNull(), (e) => e instanceof WebDavError && /dataSize/.test(e.message));

  // Only dataSha256 supplied (dataSize omitted): still verified.
  transport.objects.set('manifest.json', utf8Encode(JSON.stringify({
    dataPath: goodPath, dataSha256: d.sha,
  })));
  assert.equal((await client.latestSnapshotOrNull()).node.get('files').arrayValue[0].get('objectID').asString(), 'good-1');
});

test('truncated snapshot JSON or non-array files is never treated as a smaller snapshot', async () => {
  const { client, transport } = makeClient('easyread');
  const olderPath = seedFolder(transport, '20261229-120000-000', { files: [{ objectID: 'old-1' }, { objectID: 'old-2' }] }, true);
  assert.ok(olderPath);

  const badBodies = [
    '{"files":[{"objectID":"only-1"},',
    '{"files":[{"objectID":"only-1"}',           // inner object closed, outer truncated
    '{"files":[{"objectID":"only-1"}],',          // array closed, root truncated
    '{"files":{"objectID":"only-1"}}',            // files not an ARRAY
    '{"app":"readerZen"}',                        // files missing
    '[{"objectID":"only-1"}]',                    // root not an object
  ];
  for (let i = 0; i < badBodies.length; i++) {
    const name = `20261230-120000-00${i}`;
    const path = `snapshots/${name}/readerzen.json`;
    transport.objects.set(path, utf8Encode(badBodies[i]));
    transport.objects.set('manifest.json', utf8Encode(JSON.stringify({ dataPath: path, snapshotRoot: 'snapshots/' + name })));
    await assert.rejects(() => client.latestSnapshotOrNull(), (e) => e instanceof WebDavError && /校验失败/.test(e.message), badBodies[i]);
  }
});

test('latestSnapshotOrNull falls back on manifest 404 or dataPath 404 and picks max body createdAt', async () => {
  const { client, transport } = makeClient('easyread');
  // A has a newer folder NAME but older body createdAt; B has older name but newer body createdAt.
  const nameA = '20261230-120000-000-aaaaaa';
  const nameB = '20261228-120000-000-bbbbbb';
  seedFolder(transport, nameA, { createdAt: 1700000001000, files: [{ objectID: 'A' }] }, true);
  seedFolder(transport, nameB, { createdAt: 1700000009000, files: [{ objectID: 'B' }] }, true);

  // Root manifest 404 → fallback chooses B despite A sorting first by folder name.
  let info = await client.latestSnapshotOrNull();
  assert.equal(info.name, nameB);
  assert.equal(info.node.get('files').arrayValue[0].get('objectID').asString(), 'B');

  // Root manifest points to a 404 dataPath → fallback also runs.
  transport.objects.set('manifest.json', utf8Encode(JSON.stringify({
    dataPath: 'snapshots/20261231-000000-000-missing/readerzen.json',
  })));
  info = await client.latestSnapshotOrNull();
  assert.equal(info.name, nameB);

  // Per-snapshot manifest checksum failure excludes a candidate in fallback.
  transport.objects.delete('manifest.json');
  transport.objects.delete(`snapshots/${nameB}/readerzen.json`);
  // Give B's per-snapshot manifest a stale bad hash while A is valid.
  const staleManifest = JSON.parse(utf8Decode(transport.objects.get(`snapshots/${nameB}/manifest.json`)));
  staleManifest.dataSha256 = 'a'.repeat(64);
  transport.objects.set(`snapshots/${nameB}/manifest.json`, utf8Encode(JSON.stringify(staleManifest)));
  seedFolder(transport, nameB, { createdAt: 1700000009000, files: [{ objectID: 'B' }] }, true, true);
  info = await client.latestSnapshotOrNull();
  assert.equal(info.name, nameA, 'candidate failing its snapshot manifest hash is skipped');

  // Tie on createdAt: larger folder name wins; missing body createdAt falls back to folder timestamp.
  transport.objects.delete(`snapshots/${nameB}/readerzen.json`);
  transport.objects.delete(`snapshots/${nameB}/manifest.json`);
  transport.objects.delete(`snapshots/${nameA}/manifest.json`);
  transport.objects.set('snapshots/' + nameA + '/readerzen.json', utf8Encode(JSON.stringify({ createdAt: 1700000001000, files: [] })));
  seedFolder(transport, '20261229-120000-000-cccccc', { createdAt: 1700000001000, files: [{ objectID: 'C' }] }, false);
  info = await client.latestSnapshotOrNull();
  assert.equal(info.name, nameA, 'equal createdAt picks lexicographically larger folder name');

  transport.objects.delete(`snapshots/${nameA}/readerzen.json`);
  transport.objects.set(`snapshots/${nameA}/readerzen.json`, utf8Encode(JSON.stringify({ files: [{ objectID: 'A2' }] })));
  info = await client.latestSnapshotOrNull();
  assert.equal(info.name, nameA, 'missing createdAt falls back to dateFromSnapshot(name)');
});

// ------------------------------------------------------------------- GC

test('deleteSnapshotCollection validates names strictly and deletes whole collections', async () => {
  const { client, transport } = makeClient('easyread');
  const name = '20261201-120000-123-abcdef';
  transport.objects.set(`snapshots/${name}/readerzen.json`, utf8Encode('{"files":[]}'));
  transport.objects.set(`snapshots/${name}/manifest.json`, utf8Encode('{}'));
  transport.objects.set('snapshots/20261201-120000-999/readerzen.json', utf8Encode('{"files":[]}'));
  transport.objects.set('objects/books/keep.epub', utf8Encode('blob'));

  assert.equal(await client.deleteSnapshotCollection(name), true);
  assert.equal(transport.objects.has(`snapshots/${name}/readerzen.json`), false);
  assert.equal(transport.objects.has(`snapshots/${name}/manifest.json`), false);
  assert.equal(transport.objects.has('snapshots/20261201-120000-999/readerzen.json'), true);
  assert.equal(transport.objects.has('objects/books/keep.epub'), true);
  assert.equal(await client.deleteSnapshotCollection(name), false, 'already deleted returns false');

  const deletesBefore = transport.requests.filter((r) => r.method === 'DELETE').length;
  for (const bad of ['', 'abc', '../x', 'a/b', 'snapshots/' + name, name + '/', name + ' ', ' ' + name,
    '20261201-120000', '20261201-120000-123-xyz!', '20261201-120000-123-..']) {
    await assert.rejects(() => client.deleteSnapshotCollection(bad), WebDavError, bad);
  }
  assert.equal(transport.requests.filter((r) => r.method === 'DELETE').length, deletesBefore, 'invalid names issue zero DELETEs');
});

test('pruneSnapshots keeps the named snapshot and deletes every other one, never touching objects/', async () => {
  const { client, transport } = makeClient('easyread');
  const now = Date.UTC(2026, 11, 31, 12, 0, 0);
  const nameFor = (ts, suffix) => {
    const d = new Date(ts);
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}-${pad(d.getUTCMilliseconds(), 3)}-${suffix}`;
  };
  const kept = nameFor(now - 10 * 86400000, 'aaaaaa');
  const oldPlain = nameFor(now - 9 * 86400000, 'bbbbbb');
  const oldFailing = nameFor(now - 8 * 86400000, 'cccccc');
  const fresh = nameFor(now - 60000, 'dddddd');

  for (const name of [kept, oldPlain, oldFailing, fresh]) {
    seedFolder(transport, name, { files: [{ objectID: 'x-' + name }] }, true);
  }
  transport.objects.set('objects/books/keep.epub', utf8Encode('keep me'));

  transport.failCollectionDeletes.add('snapshots/' + oldFailing);
  const deleted = await client.pruneSnapshots([kept], 2 * 60 * 1000, now);

  assert.equal(deleted, 1, 'only oldPlain deleted despite oldFailing failing');
  assert.equal(transport.objects.has(`snapshots/${kept}/readerzen.json`), true, 'the kept snapshot survives');
  assert.equal(transport.objects.has(`snapshots/${oldPlain}/readerzen.json`), false);
  assert.equal(transport.objects.has(`snapshots/${oldFailing}/readerzen.json`), true, 'failed DELETE left intact');
  assert.equal(transport.objects.has(`snapshots/${fresh}/readerzen.json`), true,
    'a snapshot younger than the in-flight window is left alone');
  assert.equal(transport.objects.has('objects/books/keep.epub'), true, 'objects/ never touched by GC');
});

test('pruneSnapshots trusts the server modification time over a folder name from the future', async () => {
  const { client, transport } = makeClient('easyread');
  const now = Date.UTC(2026, 11, 31, 12, 0, 0);
  // Another client names snapshot folders in local time: the name reads as a
  // timestamp hours ahead of the real clock.
  const futureNamed = '20271231-235959-999-abcdef';
  const kept = '20261130-120000-000-aaaaaa';
  seedFolder(transport, futureNamed, { files: [] }, true);
  seedFolder(transport, kept, { files: [] }, true);
  transport.modifiedAt.set(`snapshots/${futureNamed}`, now - 10 * 86400000);
  transport.modifiedAt.set(`snapshots/${kept}`, now - 10 * 86400000);

  const deleted = await client.pruneSnapshots([kept], 2 * 60 * 1000, now);

  assert.equal(deleted, 1, 'the folder the server says is old is deleted');
  assert.equal(transport.objects.has(`snapshots/${futureNamed}/readerzen.json`), false,
    'a folder whose name claims the future is deleted once the server says it is old');
  assert.equal(transport.objects.has(`snapshots/${kept}/readerzen.json`), true, 'the kept folder survives');
});

test('a root manifest without a dataPath is an error instead of a silent directory fallback', async () => {
  const { client, transport } = makeClient('easyread');
  seedFolder(transport, '20261230-120000-000', { files: [{ objectID: 'x' }] }, true);
  // The root manifest exists but names no snapshot body.
  transport.objects.set('manifest.json', utf8Encode(JSON.stringify({
    snapshotRoot: 'snapshots/20261230-120000-000',
  })));
  await assert.rejects(() => client.latestSnapshotOrNull(),
    (e) => e instanceof WebDavError && /dataPath/.test(e.message));

  // A root manifest that is not an object is refused as well.
  transport.objects.set('manifest.json', utf8Encode('[]'));
  await assert.rejects(() => client.latestSnapshotOrNull(),
    (e) => e instanceof WebDavError);
});

test('the fallback picks the newest body even when its folder name is the oldest one', async () => {
  const { client, transport } = makeClient('easyread');
  // 15 folders: the names run from 20260101 to 20260115, so the three oldest
  // names are outside the first twelve by name.
  const names = [];
  for (let day = 1; day <= 15; day++) {
    const name = '202601' + String(day).padStart(2, '0') + '-120000-000-aaaaaa';
    names.push(name);
    // Every folder but the first has an older body than the one before it,
    // except the very first one, whose body is the newest of all.
    const createdAt = day === 1 ? 1900000009000 : 1700000000000 + day;
    seedFolder(transport, name, { createdAt, files: [{ objectID: 'book-' + day }] }, true);
  }

  // No root manifest at all: the directory listing is the only source.
  const info = await client.latestSnapshotOrNull();
  assert.equal(info.name, names[0],
    'the body with the largest createdAt wins, even when its folder name is the oldest');
  assert.equal(info.node.get('files').arrayValue[0].get('objectID').asString(), 'book-1');
});

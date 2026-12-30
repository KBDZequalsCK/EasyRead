/**
 * Shared WebDAV client tests.
 *
 * Runs against an in-memory transport, so the protocol logic is exercised
 * identically on HarmonyOS and Android without touching a real server. Both
 * clients only supply the transport; everything tested here is shared code.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { WebDavClient, WebDavError, base64EncodeBytes, base64Utf8, utf8Decode, utf8Encode } from 'easyread_core';

class FakeTransport {
  constructor(rootUrl) {
    this.root = rootUrl;
    this.objects = new Map();       // path (relative to root) -> Uint8Array
    this.collections = new Set();   // path without trailing slash
    this.requests = [];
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

  async send(spec) {
    this.requests.push({ method: spec.method, url: spec.url, headers: spec.headers, bodyPath: spec.bodyPath, destPath: spec.destPath });
    const path = this.relative(spec.url);
    const clean = path.replace(/\/+$/, '');

    if (spec.method === 'PROPFIND') {
      const dirs = this.dirs();
      const exists = clean === '' || dirs.has(clean) || this.objects.has(clean);
      if (!exists) return { status: 404, bytes: new Uint8Array(0) };
      const hrefs = [];
      const selfHref = clean === '' ? this.root : this.root + clean + (dirs.has(clean) ? '/' : '');
      hrefs.push(selfHref);
      if (spec.headers['Depth'] !== '0' && clean !== '' || spec.headers['Depth'] !== '0' && clean === '') {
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
      return { status: 207, bytes: utf8Encode('<d:multistatus>' + hrefs.map((h) => `<d:response><d:href>${h}</d:href></d:response>`).join('') + '</d:multistatus>') };
    }
    if (spec.method === 'MKCOL') {
      if (this.collections.has(clean)) return { status: 405, bytes: new Uint8Array(0) };
      const slash = clean.lastIndexOf('/');
      const parent = slash >= 0 ? clean.slice(0, slash) : '';
      if (parent !== '' && !this.collections.has(parent)) return { status: 409, bytes: new Uint8Array(0) };
      this.collections.add(clean);
      return { status: 201, bytes: new Uint8Array(0) };
    }
    if (spec.method === 'PUT') {
      const slash = clean.lastIndexOf('/');
      const parent = slash >= 0 ? clean.slice(0, slash) : '';
      if (parent !== '' && !this.collections.has(parent)) return { status: 409, bytes: new Uint8Array(0) };
      let bytes = new Uint8Array(0);
      if (spec.body !== null) bytes = spec.body;
      else if (spec.bodyText) bytes = utf8Encode(spec.bodyText);
      this.objects.set(clean, bytes);
      return { status: 201, bytes: new Uint8Array(0) };
    }
    if (spec.method === 'GET') {
      const bytes = this.objects.get(clean);
      if (!bytes) return { status: 404, bytes: new Uint8Array(0) };
      return { status: 200, bytes };
    }
    if (spec.method === 'DELETE') {
      if (!this.objects.delete(clean)) return { status: 404, bytes: new Uint8Array(0) };
      return { status: 204, bytes: new Uint8Array(0) };
    }
    return { status: 400, bytes: new Uint8Array(0) };
  }
}

function makeClient(namespace, server = 'https://dav.jianguoyun.com/dav/') {
  const layout = namespace === 'zenreader' ? 'ZenReader/v1/' : 'EasyRead/';
  const rootUrl = 'https://dav.jianguoyun.com/dav/' + layout;
  const transport = new FakeTransport(rootUrl);
  const client = new WebDavClient(transport, server, 'user', '应用密码', namespace, 'Test/1.0');
  return { client, transport, rootUrl };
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
  await assert.rejects(() => client.deleteObject('objects/../../escape'), WebDavError);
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

test('utf8Encode and utf8Decode round trip multi-byte text', () => {
  const text = '给岁月以文明 — Book 三 🔥';
  assert.equal(utf8Decode(utf8Encode(text)), text);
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

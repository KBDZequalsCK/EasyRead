/**
 * Shared sync engine tests.
 *
 * Runs ZenSyncEngine against an in-memory SyncHost and an in-memory WebDAV
 * transport, on both platforms. Verifies that the two clients follow the
 * same reconciliation rules.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  JsonCodec, JsonKind, JsonNode, WebDavClient, ZenSyncEngine, sha256Hex, sha256Text, utf8Decode, utf8Encode,
} from 'easyread_core';

function node(obj) {
  return JsonCodec.parse(JSON.stringify(obj));
}

function getHeader(headers, name) {
  if (!headers) return undefined;
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return undefined;
}

function etagFor(bytes) {
  return '"' + sha256Hex(bytes || new Uint8Array(0)).slice(0, 32) + '"';
}

function tagMatches(headerValue, currentEtag, exists) {
  const parts = String(headerValue).split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.includes('*')) return exists;
  return exists && parts.includes(currentEtag);
}

class FakeFsTransport {
  constructor(files, rootUrl) {
    this.files = files;        // path -> Uint8Array (host filesystem)
    this.objects = new Map();  // relative webdav path -> Uint8Array
    this.collections = new Set();
    this.rootUrl = rootUrl;
    this.requests = [];
    this.hooks = [];
    this.suppressEtag = false;
    this.failSnapshotDeletes = false;
    this.cancelCalls = 0;
  }

  relative(url) {
    if (url.startsWith(this.rootUrl)) return url.slice(this.rootUrl.length);
    if (url.startsWith('https://dav.jianguoyun.com/dav/')) {
      return 'ACCOUNT:' + url.slice('https://dav.jianguoyun.com/dav/'.length);
    }
    return url;
  }

  resp(status, bytes = new Uint8Array(0), withEtag = false) {
    const headers = {};
    if (withEtag && !this.suppressEtag) headers.etag = etagFor(bytes);
    return { status, bytes, headers };
  }

  async send(spec) {
    this.requests.push({
      method: spec.method, url: spec.url, headers: spec.headers,
      timeoutMs: spec.timeoutMs, destPath: spec.destPath, bodyPath: spec.bodyPath,
    });
    for (const hook of this.hooks) {
      const custom = await hook(spec, this);
      if (custom !== undefined && custom !== null) return custom;
    }
    const rel = this.relative(spec.url);
    const clean = rel.replace(/\/+$/, '');
    const hadSlash = rel.endsWith('/');
    const isAccount = rel.startsWith('ACCOUNT:');
    const objKey = isAccount ? clean : clean;

    if (spec.method === 'PROPFIND') {
      if (spec.headers['Depth'] === '0') {
        if (clean === '' || this.collections.has(clean) || this.objects.has(objKey) || isAccount) {
          const href = spec.url.endsWith('/') ? spec.url : spec.url + '/';
          return { status: 207, bytes: utf8Encode(`<d:multistatus><d:response><d:href>${href}</d:href></d:response></d:multistatus>`), headers: {} };
        }
        return { status: 404, bytes: new Uint8Array(0), headers: {} };
      }
      if (!isAccount && !this.collections.has(clean) && clean !== '' && !this.dirs().has(clean)) {
        return { status: 404, bytes: new Uint8Array(0), headers: {} };
      }
      const hrefs = [];
      const selfHref = spec.url.endsWith('/') ? spec.url : spec.url + '/';
      hrefs.push(selfHref);
      const prefix = clean === '' ? '' : clean + '/';
      const children = new Set();
      for (const key of this.objects.keys()) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        if (rest && !rest.includes('/')) children.add(this.rootUrl + key);
      }
      for (const dir of this.dirs()) {
        if (dir === clean || !dir.startsWith(prefix)) continue;
        const rest = dir.slice(prefix.length);
        if (rest && !rest.includes('/')) children.add(this.rootUrl + dir + '/');
      }
      for (const href of children) hrefs.push(href);
      return { status: 207, bytes: utf8Encode('<d:multistatus>' + hrefs.map((h) => `<d:response><d:href>${h}</d:href></d:response>`).join('') + '</d:multistatus>'), headers: {} };
    }
    if (spec.method === 'MKCOL') {
      if (this.collections.has(clean) || clean === '') return this.resp(405);
      this.collections.add(clean);
      return this.resp(201);
    }
    if (spec.method === 'PUT') {
      const current = this.objects.get(clean);
      const currentEtag = current ? etagFor(current) : '';
      const ifMatch = getHeader(spec.headers, 'If-Match');
      const ifNoneMatch = getHeader(spec.headers, 'If-None-Match');
      if (ifMatch !== undefined && !tagMatches(ifMatch, currentEtag, current !== undefined)) {
        return { status: 412, bytes: new Uint8Array(0), headers: {} };
      }
      if (ifNoneMatch !== undefined && tagMatches(ifNoneMatch, currentEtag, current !== undefined)) {
        return { status: 412, bytes: new Uint8Array(0), headers: {} };
      }
      let bytes = new Uint8Array(0);
      if (spec.body !== null) bytes = spec.body;
      else if (spec.bodyPath) bytes = this.files[spec.bodyPath] || new Uint8Array(0);
      else if (spec.bodyText) bytes = utf8Encode(spec.bodyText);
      this.objects.set(clean, bytes);
      return { status: 201, bytes: new Uint8Array(0), headers: this.suppressEtag ? {} : { etag: etagFor(bytes) } };
    }
    if (spec.method === 'GET') {
      const b = this.objects.get(clean);
      if (!b) return { status: 404, bytes: new Uint8Array(0), headers: {} };
      if (spec.destPath) {
        this.files[spec.destPath] = b;
        return this.resp(200, new Uint8Array(0), false);
      }
      return { status: 200, bytes: b, headers: this.suppressEtag ? {} : { etag: etagFor(b) } };
    }
    if (spec.method === 'DELETE') {
      if (hadSlash) {
        if (this.failSnapshotDeletes) return this.resp(400);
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
        return this.resp(removed ? 204 : 404);
      }
      if (!this.objects.delete(clean)) return this.resp(404);
      return this.resp(204);
    }
    return this.resp(400);
  }

  cancel() {
    this.cancelCalls += 1;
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
}

class FakeHost {
  constructor() {
    this.files = {};
    this.shelf = [];
    this.models = new Map();
    this.pageCounts = new Map();
    this.removed = [];
    this.booksSeq = 1;
    this.cfg = { server: 'https://dav.jianguoyun.com/dav/', username: 'user', password: 'pass', deviceId: '' };
    this.ns = 'easyread';
    this.lastSyncAt = 0;
  }

  transport() {
    if (!this._transport) {
      const rootUrl = 'https://dav.jianguoyun.com/dav/' + (this.ns === 'easyread' ? 'EasyRead/' : 'ZenReader/v1/');
      this._transport = new FakeFsTransport(this.files, rootUrl);
    }
    return this._transport;
  }
  transportObj() { return this.transport(); }
  userAgent() { return 'Test/1.0'; }
  namespace() { return this.ns; }
  server() { return this.cfg.server; }
  username() { return this.cfg.username; }
  password() { return this.cfg.password; }
  deviceId() { return this.cfg.deviceId; }
  setDeviceId(v) { this.cfg.deviceId = v; }
  saveSyncSettings() {}
  markSyncDone() { this.lastSyncAt = Date.now(); }

  cloudShelf() { return this.shelf.filter((b) => b.source === 'jianguoyun'); }
  findByPath(p) { return this.shelf.find((b) => b.path === p) || null; }
  createBook() {
    return { id: '', title: '', author: '', format: '', path: '', size: 0, source: 'jianguoyun', addedAt: 0,
      progress: 0, textProgress: 0, progressUpdatedAt: 0, locatorText: '', locatorProgress: -1, pageCount: 0,
      objectID: '', shown: -1 };
  }
  addBook(b) { this.shelf.push(b); }
  removeFromShelf(b) {
    this.removed.push(b.id);
    this.shelf = this.shelf.filter((x) => x.id !== b.id);
    delete this.files[b.path];
  }
  applyCloudPosition(b, progress, textProgress, text, updatedAt, shownPercent) {
    b.progress = progress; b.textProgress = textProgress; b.locatorText = text;
    b.locatorProgress = text.length ? progress : -1; b.progressUpdatedAt = updatedAt;
    if (shownPercent >= 0) b.shown = shownPercent;
  }
  flushLibrary() {}
  makeBookId() { return 'b' + (this.booksSeq++); }
  objectIdOf(b) { return b.objectID || ''; }
  setObjectIdOf(b, v) { b.objectID = v; }
  shownPercentOf(b) { return b.shown !== undefined ? b.shown : -1; }
  setShownPercentOf(b, v) { b.shown = v; }
  pdfPageCountOf(b) { return this.pageCounts.get(b.id) || 0; }
  textModelOf(b) { return this.models.get(b.id) || null; }
  fileExists(p) { return Object.prototype.hasOwnProperty.call(this.files, p); }
  fileSize(p) { return this.fileExists(p) ? this.files[p].length : 0; }
  cloudBooksDir() { return '/cache/cloud'; }
  async sha256File(p) { return sha256Hex(this.files[p]); }
  async yieldUi() {}

  putLocal(path, text) { this.files[path] = utf8Encode(text); }
  putShelfBook(path, title, extra = {}) {
    const b = Object.assign(this.createBook(), { id: this.makeBookId(), title, path, size: this.fileSize(path), format: 'EPUB' }, extra);
    this.shelf.push(b);
    return b;
  }
}

function seedSnapshot(transport, name, payload, setManifest = true, withHashes = false) {
  const path = 'snapshots/' + name + '/readerzen.json';
  transport.objects.set(path, utf8Encode(JSON.stringify(payload)));
  if (setManifest) {
    const manifest = {
      dataPath: path, snapshotRoot: 'snapshots/' + name,
    };
    if (withHashes) {
      const parsed = JsonCodec.parse(JSON.stringify(payload));
      parsed.remove('createdAt');
      const canon = JsonCodec.canonical(parsed);
      manifest.dataSha256 = sha256Text(canon);
      manifest.dataSize = utf8Encode(canon).length;
    }
    transport.objects.set('manifest.json', utf8Encode(JSON.stringify(manifest)));
  }
}

function latestSnapshotName(transport) {
  const names = [];
  for (const key of transport.objects.keys()) {
    const m = /snapshots\/([^/]+)\/readerzen\.json/.exec(key);
    if (m) names.push(m[1]);
  }
  names.sort();
  return names[names.length - 1] || '';
}

test('sha256 helpers match the standard library on short and long inputs', () => {
  for (const text of ['', 'abc', '给岁月以文明，而不是给文明以岁月', 'a'.repeat(1000)]) {
    assert.equal(sha256Text(text), createHash('sha256').update(text, 'utf8').digest('hex'));
  }
  const bytes = new Uint8Array(65537);
  for (let i = 0; i < bytes.length; i++) bytes[i] = i & 0xFF;
  assert.equal(sha256Hex(bytes), createHash('sha256').update(bytes).digest('hex'));
});

test('first upload into an empty cloud folder publishes a snapshot and manifest', async () => {
  const host = new FakeHost();
  host.putLocal('/local/a.epub', 'book content A');
  host.putShelfBook('/local/a.epub', '三体', { size: 13 });
  const engine = new ZenSyncEngine(host);
  const result = await engine.sync('upload', null);
  assert.ok(result.uploadedSnapshot.length > 0, 'an initial snapshot is created');
  assert.equal(result.uploadedBooks, 1);
  const transport = host.transportObj();
  const manifest = JsonCodec.parse(utf8Decode(transport.objects.get('manifest.json')));
  assert.equal(manifest.get('dataSha256').asString(), sha256Text(canonicalOf(host, result.uploadedSnapshot)));
});

function canonicalOf(host, snapshotName) {
  const raw = utf8Decode(host.transport().objects.get('snapshots/' + snapshotName + '/readerzen.json'));
  const node = JsonCodec.parse(raw);
  node.remove('createdAt');
  return JsonCodec.canonical(node);
}

test('manifest dataSha256 and dataSize describe the canonical payload without createdAt', async () => {
  const host = new FakeHost();
  host.putLocal('/local/a.epub', 'book content A');
  host.putShelfBook('/local/a.epub', '三体', { size: 13 });
  await new ZenSyncEngine(host).sync('upload', null);
  const transport = host.transportObj();
  const manifest = JsonCodec.parse(utf8Decode(transport.objects.get('manifest.json')));
  const canon = canonicalOf(host, manifest.get('snapshotRoot').asString().slice('snapshots/'.length));
  assert.equal(manifest.get('dataSha256').asString(), createHash('sha256').update(canon, 'utf8').digest('hex'));
  assert.equal(manifest.get('dataSize').asNumber(), utf8Encode(canon).length);
});

test('deleteCloudBook writes a tombstone and removes the cloud blob', async () => {
  const host = new FakeHost();
  host.putLocal('/local/a.epub', 'book content A');
  const local = host.putShelfBook('/local/a.epub', '三体', { size: 13 });
  const engine = new ZenSyncEngine(host);
  await engine.sync('upload', null);
  const name = await engine.deleteCloudBook(local);
  assert.ok(name !== null);
  assert.equal(host.transport().objects.size > 0, true);
  for (const [key] of host.transport().objects) {
    assert.ok(!key.startsWith('objects/books/'), 'book blob must be gone: ' + key);
  }
  const transport = host.transportObj();
  const manifest = JsonCodec.parse(utf8Decode(transport.objects.get('manifest.json')));
  const dataPath = manifest.get('dataPath').asString();
  const snap = JsonCodec.parse(utf8Decode(host.transport().objects.get(dataPath)));
  const files = snap.get('files').arrayValue;
  assert.equal(files.length, 1);
  assert.equal(files[0].get('isRemove').asNumber(), 1);
});

test('a phone tombstone removes a matched book from the local shelf on download sync', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/book.epub', 'book content A');
  const b = host.putShelfBook('/cache/cloud/book.epub', '三体', { size: 13 });
  b.objectID = 'obj-1';
  const t = host.transportObj();
  seedSnapshot(t, '20260101-120000-000', {
    files: [{ objectID: 'obj-1', displayName: '三体', fileType: 'epub', fileSize: '13', isRemove: 1, updatedAt: 1000 }],
    tombstones: [{ entity: 'file', objectID: 'obj-1', deletedAt: 1000 }],
  });
  await new ZenSyncEngine(host).sync('download', null);
  assert.equal(host.shelf.length, 0, 'tombstoned book is removed from local shelf');
  assert.deepEqual(host.removed, [b.id]);
});

test('a purged entry with only a tombstone record still removes a legacy local book', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/三体.epub', 'book content A');
  host.putShelfBook('/cache/cloud/三体.epub', '三体', { size: 13, objectID: '', addedAt: 500 });
  const t = host.transportObj();
  seedSnapshot(t, '20260101-120000-000', {
    files: [{ objectID: 'gone-1', displayName: '三体', fileType: 'epub', fileSize: '13', isRemove: 0, updatedAt: 900 }],
  }, false);
  seedSnapshot(t, '20260102-120000-000', {
    files: [{ objectID: 'live-2', displayName: '别的书', fileType: 'epub', fileSize: '20', isRemove: 0, updatedAt: 2000 }],
    tombstones: [{ entity: 'file', objectID: 'gone-1', deletedAt: 1500 }],
  });
  await new ZenSyncEngine(host).sync('download', null);
  assert.equal(host.shelf.length, 0, 'legacy book matched from older snapshot is removed');
});

test('a deliberate rewind to the first page (0%) is pushed over newer cloud position', async () => {
  const host = new FakeHost();
  host.putLocal('/local/a.epub', '0123456789');
  const b = host.putShelfBook('/local/a.epub', '三体', { size: 10, textProgress: 0, progress: 0,
    progressUpdatedAt: Date.now() + 60000 });
  // A book that was read has a text model; with one present, local progress
  // converts directly and 0% is written to the cloud entry.
  host.models.set(b.id, {
    chapters: [{ text: '第一章正文内容。第二章内容。', start: 0, length: 12 }],
    totalLength: 12,
  });
  const t = host.transportObj();
  seedSnapshot(t, '20260101-120000-000', {
    files: [{ objectID: 'obj-9', displayName: '三体', fileType: 'epub', fileSize: '10', progress: '60', isRemove: 0, updatedAt: Date.now() - 100000 }],
  });
  await new ZenSyncEngine(host).sync('upload', null);
  const name = latestSnapshotName(t);
  assert.ok(name.length > 0);
  const snap = JsonCodec.parse(utf8Decode(t.objects.get('snapshots/' + name + '/readerzen.json')));
  const files = snap.get('files').arrayValue;
  assert.equal(files.length, 1, 'the existing cloud entry is updated rather than duplicated');
  assert.equal(files[0].get('progress').asString(), '0', '0% progress is written to cloud rather than keeping 60%');
});

test('download sync never re-downloads a book whose object is tombstoned', async () => {
  const host = new FakeHost();
  const t = host.transportObj();
  seedSnapshot(t, '20260101-120000-000', {
    files: [{ objectID: 'obj-dead', displayName: '已删除', fileType: 'epub', fileSize: '10', isRemove: 1, updatedAt: 1000 }],
    tombstones: [{ entity: 'file', objectID: 'obj-dead', deletedAt: 1000 }],
  });
  t.objects.set('objects/books/dead.epub', utf8Encode('content'));
  const result = await new ZenSyncEngine(host).sync('download', null);
  assert.equal(result.downloadedBooks, 0, 'tombstoned book is not re-downloaded');
  assert.equal(host.shelf.length, 0);
});

test('deleteCloudBook refuses to delete a shared blob used by another live book', async () => {
  const host = new FakeHost();
  host.putLocal('/local/a.epub', 'same bytes');
  const a = host.putShelfBook('/local/a.epub', '第一册', { size: 10 });
  const b = host.putShelfBook('/local/a.epub', '副本', { size: 10, id: 'other' });
  b.path = '/local/b.epub';
  host.files['/local/b.epub'] = utf8Encode('same bytes');
  const engine = new ZenSyncEngine(host);
  await engine.sync('upload', null);
  const t = host.transportObj();
  const blobsBefore = [...t.objects.keys()].filter((k) => k.startsWith('objects/books/'));
  assert.equal(blobsBefore.length, 1, 'identical content deduplicates to one blob');
  await engine.deleteCloudBook(a);
  const blobsAfter = [...t.objects.keys()].filter((k) => k.startsWith('objects/books/'));
  assert.equal(blobsAfter.length, 1, 'shared blob survives while the other book still needs it');
});

test('download mode on an empty cloud rejects without wiping the shelf', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/a.epub', 'content');
  host.putShelfBook('/cache/cloud/a.epub', '本地书', { size: 7 });
  await assert.rejects(() => new ZenSyncEngine(host).sync('download', null));
  assert.equal(host.shelf.length, 1);
});

test('foreign non-empty snapshot without any local cloud identity never sweeps local shelf', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/a.epub', 'book content A');
  host.putShelfBook('/cache/cloud/a.epub', '本机书A', { size: 13, objectID: 'mine-1' });
  host.putLocal('/cache/cloud/b.epub', 'book content B');
  host.putShelfBook('/cache/cloud/b.epub', '本机书B', { size: 13, objectID: 'mine-2' });
  const t = host.transportObj();
  seedSnapshot(t, '20261230-120000-000', {
    files: [
      { objectID: 'foreign-1', displayName: '别的库一', fileType: 'epub', fileSize: '99', isRemove: 0, updatedAt: 5000 },
      { objectID: 'foreign-2', displayName: '别的库二', fileType: 'epub', fileSize: '88', isRemove: 0, updatedAt: 5001 },
    ],
  }, true, true);

  const result = await new ZenSyncEngine(host).sync('download', null);
  assert.equal(host.shelf.length, 2, 'neither local cloud book removed by foreign snapshot');
  assert.deepEqual(result.removedBookIds, []);
  assert.deepEqual(host.removed, []);
});

test('anchored snapshot still sweeps vanished cloud-cache mirror but spares non-cache paths', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/anchor.epub', 'anchor book');
  host.putShelfBook('/cache/cloud/anchor.epub', '锚定书', { size: 11, objectID: 'anchor-1' });
  host.putLocal('/cache/cloud/vanished.epub', 'vanished book');
  host.putShelfBook('/cache/cloud/vanished.epub', '已消失书', { size: 13, objectID: 'vanished-1' });
  host.putLocal('/local/imported.epub', 'local import');
  host.putShelfBook('/local/imported.epub', '本机导入书', { size: 12, objectID: 'imported-1' });

  const t = host.transportObj();
  seedSnapshot(t, '20261230-120000-000', {
    files: [
      { objectID: 'anchor-1', displayName: '锚定书', fileType: 'epub', fileSize: '11', isRemove: 0, progress: '5', updatedAt: 1000 },
    ],
  }, true, true);

  const result = await new ZenSyncEngine(host).sync('download', null);
  assert.deepEqual(result.removedBookIds.length, 1, 'only vanished-1 swept');
  assert.ok(host.shelf.some((b) => b.objectID === 'anchor-1'), 'anchored book stays');
  assert.ok(host.shelf.some((b) => b.objectID === 'imported-1'), 'non-cache-path local book not swept by vanished rule');
  assert.ok(!host.shelf.some((b) => b.objectID === 'vanished-1'), 'vanished cloud mirror removed');
});

test('engine rejects corrupt or hash-mismatched snapshots without cleaning local shelf', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/a.epub', 'book content A');
  host.putShelfBook('/cache/cloud/a.epub', '本机书A', { size: 13, objectID: 'mine-1' });
  const t = host.transportObj();

  // Truncated JSON pointed to by root manifest
  t.objects.set('snapshots/20261230-120000-000/readerzen.json', utf8Encode('{"files":[{"objectID":"mine-1"}'));
  t.objects.set('manifest.json', utf8Encode(JSON.stringify({
    dataPath: 'snapshots/20261230-120000-000/readerzen.json',
    snapshotRoot: 'snapshots/20261230-120000-000',
  })));
  await assert.rejects(() => new ZenSyncEngine(host).sync('download', null));
  assert.equal(host.shelf.length, 1);
  assert.equal(host.removed.length, 0);

  // Wrong dataSha256
  seedSnapshot(t, '20261230-120000-000', {
    files: [{ objectID: 'other', displayName: '另一本', fileType: 'epub', fileSize: '13', isRemove: 0 }],
  }, true, true);
  const manifestPath = 'manifest.json';
  const manifestObj = JSON.parse(utf8Decode(t.objects.get(manifestPath)));
  manifestObj.dataSha256 = '0'.repeat(64);
  t.objects.set(manifestPath, utf8Encode(JSON.stringify(manifestObj)));
  await assert.rejects(() => new ZenSyncEngine(host).sync('download', null), (e) => /校验失败/.test(e.message));
  assert.equal(host.shelf.length, 1, 'shelf untouched when dataSha256 mismatches');

  // Truncated root manifest
  t.objects.set('manifest.json', utf8Encode('{"dataPath":"snapshots/20261230-120000-000/readerzen.json"'));
  await assert.rejects(() => new ZenSyncEngine(host).sync('download', null));
  assert.equal(host.shelf.length, 1);
});

test('cancel() during download aborts sync and never publishes a root manifest', async () => {
  const host = new FakeHost();
  const t = host.transportObj();
  const files = [];
  for (let i = 0; i < 4; i++) {
    const content = 'book-bytes-' + i;
    const remotePath = `objects/books/blob-${i}.epub`;
    t.objects.set(remotePath, utf8Encode(content));
    files.push({
      objectID: `obj-${i}`, displayName: `云端书${i}`, fileType: 'epub',
      fileSize: String(utf8Encode(content).length), isRemove: 0,
      extraJSON: JSON.stringify({ webdav: { path: remotePath } }), updatedAt: 1000 + i,
    });
  }
  seedSnapshot(t, '20261230-120000-000', { files }, true, true);
  const manifestBefore = t.objects.get('manifest.json');

  const engine = new ZenSyncEngine(host);
  await assert.rejects(() => engine.sync('download', (stage, done) => {
    if (stage === '正在下载云端书籍…' && done === 1) engine.cancel();
  }), (e) => /取消/.test(e.message));

  assert.equal(t.cancelCalls > 0, true, 'transport.cancel hook called');
  assert.equal(host.lastSyncAt, 0, 'markSyncDone not reached');
  assert.equal(t.requests.filter((r) => r.method === 'PUT' && r.url.endsWith('/manifest.json')).length, 0,
    'no root manifest PUT after cancellation');
  assert.equal(host.shelf.length < 4, true, 'sync stopped before completing all downloads');

  // A new sync resets the cancellation flag and succeeds normally.
  const result = await new ZenSyncEngine(host).sync('upload', null);
  assert.ok(result !== null);
});

test('purged history lookup reads Windows hex-suffixed snapshot folders', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/三体.epub', 'book content A');
  host.putShelfBook('/cache/cloud/三体.epub', '三体', { size: 13, objectID: '', addedAt: 500 });
  const t = host.transportObj();
  // Older snapshot uses Windows yyyyMMdd-HHmmss-mmm-hex naming (3 numeric + hex suffix).
  seedSnapshot(t, '20261229-120000-123-abcdef', {
    files: [{ objectID: 'gone-win', displayName: '三体', fileType: 'epub', fileSize: '13', isRemove: 0, updatedAt: 900 }],
  }, false);
  seedSnapshot(t, '20261230-120000-456-fedcba', {
    files: [{ objectID: 'live-other', displayName: '别的书', fileType: 'epub', fileSize: '20', isRemove: 0, updatedAt: 2000 }],
    tombstones: [{ entity: 'file', objectID: 'gone-win', deletedAt: 1500 }],
  }, true);
  await new ZenSyncEngine(host).sync('download', null);
  assert.equal(host.shelf.length, 0, 'legacy book matched via Windows-named historical snapshot is removed');
});

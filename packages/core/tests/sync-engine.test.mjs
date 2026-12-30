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

class FakeFsTransport {
  constructor(files, rootUrl) {
    this.files = files;        // path -> Uint8Array (host filesystem)
    this.objects = new Map();  // relative webdav path -> Uint8Array
    this.collections = new Set();
    this.rootUrl = rootUrl;
  }

  relative(url) {
    if (url.startsWith(this.rootUrl)) return url.slice(this.rootUrl.length);
    if (url.startsWith('https://dav.jianguoyun.com/dav/')) {
      return 'ACCOUNT:' + url.slice('https://dav.jianguoyun.com/dav/'.length);
    }
    return url;
  }

  async send(spec) {
    const rel = this.relative(spec.url);
    const clean = rel.replace(/\/+$/, '');
    const isAccount = rel.startsWith('ACCOUNT:');
    const objKey = isAccount ? clean : clean;

    if (spec.method === 'PROPFIND') {
      if (spec.headers['Depth'] === '0') {
        if (clean === '' || this.collections.has(clean) || this.objects.has(objKey) || isAccount) {
          const href = spec.url.endsWith('/') ? spec.url : spec.url + '/';
          return { status: 207, bytes: utf8Encode(`<d:multistatus><d:response><d:href>${href}</d:href></d:response></d:multistatus>`) };
        }
        return { status: 404, bytes: new Uint8Array(0) };
      }
      if (!isAccount && !this.collections.has(clean) && clean !== '' && !this.dirs().has(clean)) {
        return { status: 404, bytes: new Uint8Array(0) };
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
      return { status: 207, bytes: utf8Encode('<d:multistatus>' + hrefs.map((h) => `<d:response><d:href>${h}</d:href></d:response>`).join('') + '</d:multistatus>') };
    }
    if (spec.method === 'MKCOL') {
      if (this.collections.has(clean) || clean === '') return { status: 405, bytes: new Uint8Array(0) };
      if (isAccount && clean.startsWith('ACCOUNT:')) {
        this.collections.add(clean);
        return { status: 201, bytes: new Uint8Array(0) };
      }
      this.collections.add(clean);
      return { status: 201, bytes: new Uint8Array(0) };
    }
    if (spec.method === 'PUT') {
      let bytes = new Uint8Array(0);
      if (spec.body !== null) bytes = spec.body;
      else if (spec.bodyPath) bytes = this.files[spec.bodyPath] || new Uint8Array(0);
      else if (spec.bodyText) bytes = utf8Encode(spec.bodyText);
      this.objects.set(clean, bytes);
      return { status: 201, bytes: new Uint8Array(0) };
    }
    if (spec.method === 'GET') {
      const b = this.objects.get(clean);
      if (!b) return { status: 404, bytes: new Uint8Array(0) };
      if (spec.destPath) {
        this.files[spec.destPath] = b;
        return { status: 200, bytes: new Uint8Array(0) };
      }
      return { status: 200, bytes: b };
    }
    if (spec.method === 'DELETE') {
      if (!this.objects.delete(clean)) return { status: 404, bytes: new Uint8Array(0) };
      return { status: 204, bytes: new Uint8Array(0) };
    }
    return { status: 400, bytes: new Uint8Array(0) };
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

function seedSnapshot(transport, name, payload, setManifest = true) {
  const path = 'snapshots/' + name + '/readerzen.json';
  transport.objects.set(path, utf8Encode(JSON.stringify(payload)));
  if (setManifest) {
    transport.objects.set('manifest.json', utf8Encode(JSON.stringify({
      dataPath: path, snapshotRoot: 'snapshots/' + name,
    })));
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

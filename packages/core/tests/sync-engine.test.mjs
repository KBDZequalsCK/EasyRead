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
    this.filePageCounts = new Map();
    this.comicPageCount = 0;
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
  async pageCountOfFile(path, format) {
    if (this.filePageCounts.has(path)) { return this.filePageCounts.get(path); }
    // The real clients count the pages of the local file.
    return String(format || '').toUpperCase() === 'CBZ' ? this.comicPageCount : 0;
  }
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
  const indexBooks = manifest.get('books');
  assert.equal(indexBooks ? indexBooks.arrayValue.length : 0, 0,
    'root manifest index omits deleted books instead of listing them as available');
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

test('a purged tombstone removes a book sharing its objectID, never a book only sharing its name and size', async () => {
  // PROTOCOL.md 4.3: deletion matches hard identity only (objectID / path /
  // sha256), never a title or size guess. Same objectID -> removed.
  const known = new FakeHost();
  known.putLocal('/cache/cloud/三体.epub', 'book content A');
  known.putShelfBook('/cache/cloud/三体.epub', '三体（本地改过名）', { size: 13, objectID: 'gone-1', addedAt: 500 });
  const t1 = known.transportObj();
  seedSnapshot(t1, '20260102-120000-000', {
    files: [{ objectID: 'live-2', displayName: '别的书', fileType: 'epub', fileSize: '20', isRemove: 0, updatedAt: 2000 }],
    tombstones: [{ entity: 'file', objectID: 'gone-1', deletedAt: 1500 }],
  });
  await new ZenSyncEngine(known).sync('download', null);
  assert.equal(known.shelf.length, 0, 'book with the tombstoned objectID is removed');

  // No objectID on the shelf record and the tombstone only shares a title and
  // byte count -> the book must stay.
  const unknown = new FakeHost();
  unknown.putLocal('/cache/cloud/三体.epub', 'book content A');
  unknown.putShelfBook('/cache/cloud/三体.epub', '三体', { size: 13, objectID: '', addedAt: 500 });
  const t2 = unknown.transportObj();
  seedSnapshot(t2, '20260102-120000-000', {
    files: [{ objectID: 'live-2', displayName: '别的书', fileType: 'epub', fileSize: '20', isRemove: 0, updatedAt: 2000 }],
    tombstones: [{ entity: 'file', objectID: 'gone-1', deletedAt: 1500 }],
  });
  await new ZenSyncEngine(unknown).sync('download', null);
  assert.equal(unknown.shelf.length, 1, 'a book matched only by title and size is NOT deleted');

  // An isRemove=1 entry on the server with the same name and byte count but a
  // different (unknown-to-us) identity must not delete this book. Uses a record
  // with no learned objectID and a non-cache path so the unrelated vanished-sweep
  // rule is not what is being tested here.
  const twin = new FakeHost();
  twin.putLocal('/local/心理罪.epub', '1234567890123');
  twin.putShelfBook('/local/心理罪.epub', '心理罪', { size: 13, objectID: '', addedAt: 500 });
  const t3 = twin.transportObj();
  seedSnapshot(t3, '20260102-120000-000', {
    files: [
      { objectID: 'someone-else-deleted', displayName: '心理罪', fileType: 'epub', fileSize: '13', isRemove: 1, updatedAt: 900 },
    ],
    tombstones: [],
  }, true);
  await new ZenSyncEngine(twin).sync('download', null);
  assert.equal(twin.shelf.length, 1, 'an isRemove=1 twin with another objectID does not delete this book');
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

test('deleteCloudBook still publishes a tombstone when the entry already left files, and never deletes a fuzzy twin', async () => {
  // 1. Entry already purged from files, book still has its objectID -> tombstone published.
  const host = new FakeHost();
  host.putLocal('/local/a.epub', 'book content A');
  const a = host.putShelfBook('/local/a.epub', '书A', { size: 13, objectID: 'gone-obj' });
  a.progressUpdatedAt = 1;
  const t = host.transportObj();
  // Cloud has a DIFFERENT live book plus an unrelated live blob; the entry for gone-obj is already gone.
  seedSnapshot(t, '20260101-120000-000', {
    files: [{ objectID: 'other-live', displayName: '书A', fileType: 'epub', fileSize: '13', isRemove: 0, updatedAt: 1000 }],
    tombstones: [],
  });
  const otherBlob = 'objects/books/other-blob.epub';
  t.objects.set(otherBlob, utf8Encode('other bytes'));

  const name = await new ZenSyncEngine(host).deleteCloudBook(a);
  assert.ok(name !== null, 'tombstone snapshot published even when the entry left files');
  const snap = JsonCodec.parse(utf8Decode(t.objects.get(
    JsonCodec.parse(utf8Decode(t.objects.get('manifest.json'))).get('dataPath').asString())));
  const files = snap.get('files').arrayValue;
  assert.ok(files.some((f) => f.get('isRemove').asNumber() === 1 && f.get('objectID').asString() === 'gone-obj'),
    'a tombstone files entry is written for gone-obj');
  assert.ok(snap.get('tombstones').arrayValue.some((n) => n.get('objectID').asString() === 'gone-obj'),
    'tombstones array also records gone-obj');
  assert.equal(t.objects.get(otherBlob) !== undefined, true, 'a fuzzy twin live book is never deleted');

  // 2. Without an objectID, an explicit delete refuses to guess by title/size.
  const none = new FakeHost();
  none.putLocal('/local/b.epub', 'b');
  const b = none.putShelfBook('/local/b.epub', '书A', { size: 13, objectID: '' });
  const t2 = none.transportObj();
  seedSnapshot(t2, '20260101-120000-000', {
    files: [{ objectID: 'real-cloud-book', displayName: '书A', fileType: 'epub', fileSize: '13', isRemove: 0, updatedAt: 1000 }],
  });
  const res = await new ZenSyncEngine(none).deleteCloudBook(b);
  assert.equal(res, null, 'refuses to delete a cloud entry matched only by title and size');
  const snap2 = JsonCodec.parse(utf8Decode(t2.objects.get(
    JsonCodec.parse(utf8Decode(t2.objects.get('manifest.json'))).get('dataPath').asString())));
  assert.equal(snap2.get('files').arrayValue[0].get('isRemove').asNumber(), 0, 'cloud entry left untouched');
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

test('tombstones still remove by objectID when snapshots use Windows hex-suffixed names', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/三体.epub', 'book content A');
  host.putShelfBook('/cache/cloud/三体.epub', '三体', { size: 13, objectID: 'gone-win', addedAt: 500 });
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
  assert.equal(host.shelf.length, 0, 'book with the tombstoned objectID is removed');
});

test('an unknown sync mode is rejected instead of silently syncing both ways', async () => {
  const host = new FakeHost();
  const engine = new ZenSyncEngine(host);
  await assert.rejects(() => engine.sync('uplod', null),
    (e) => /同步模式/.test(e.message), 'a typo must not fall through to the two way sync');
  await assert.rejects(() => engine.sync('', null), (e) => /同步模式/.test(e.message));
  assert.equal(host.lastSyncAt, 0, 'a rejected mode never starts a sync');

  // The modes the clients use are accepted.
  for (const mode of ['sync', 'both', 'auto', 'upload', 'download']) {
    const local = new FakeHost();
    local.putLocal('/cache/cloud/a.epub', 'book content A');
    local.putShelfBook('/cache/cloud/a.epub', '云端书', { size: 13, objectID: 'obj-1' });
    const t = local.transportObj();
    seedSnapshot(t, '20261230-120000-000', {
      files: [{ objectID: 'obj-1', displayName: '云端书', fileType: 'epub', fileSize: '13', isRemove: 0, updatedAt: 1000 }],
    });
    const result = await new ZenSyncEngine(local).sync(mode, null);
    assert.ok(result !== null, 'mode ' + mode + ' is accepted');
  }
});

test('cancelling a sync does not stop the next cleanup on the same engine', async () => {
  const host = new FakeHost();
  const t = host.transportObj();
  const deadPath = 'objects/books/dead.epub';
  t.objects.set(deadPath, utf8Encode('dead bytes'));
  seedSnapshot(t, '20261230-120000-000', {
    files: [{ objectID: 'dead-1', displayName: '已删除的书', fileType: 'epub', fileSize: '10',
      isRemove: 1, updatedAt: 1000,
      extraJSON: JSON.stringify({ webdav: { path: deadPath, sha256: 'dead' } }) }],
  });

  const engine = new ZenSyncEngine(host);
  let cancelled = false;
  t.hooks.push((spec) => {
    if (!cancelled && spec.method === 'GET' && spec.url.indexOf('readerzen.json') >= 0) {
      cancelled = true;
      engine.cancel();
    }
    return null;
  });
  await assert.rejects(() => engine.sync('download', null), (e) => /取消/.test(e.message));

  // The manual cleanup owns its own cancel flag, so it still runs.
  const removed = await engine.cleanupOrphanBlobs();
  assert.equal(removed, 1, 'the cleanup still removes the orphan after a cancelled sync');
  assert.equal(t.objects.has(deadPath), false);
});

test('cancelling a cleanup leaves the next sync alone', async () => {
  const host = new FakeHost();
  const t = host.transportObj();
  seedSnapshot(t, '20261230-120000-000', {
    files: [{ objectID: 'live-1', displayName: '活着的书', fileType: 'epub', fileSize: '10', isRemove: 0, updatedAt: 1000 }],
  });
  host.putLocal('/local/b.epub', 'local book bytes');
  host.putShelfBook('/local/b.epub', '本机书', { size: 16 });

  const engine = new ZenSyncEngine(host);
  let cancelled = false;
  t.hooks.push((spec) => {
    if (!cancelled && spec.method === 'PROPFIND' && spec.url.indexOf('objects/books') >= 0) {
      cancelled = true;
      engine.cancel();
    }
    return null;
  });
  await engine.cleanupOrphanBlobs();

  // The cleanup's cancel flag is its own: the sync that follows is unaffected.
  const result = await new ZenSyncEngine(host).sync('upload', null);
  assert.ok(result.uploadedSnapshot.length > 0, 'the sync after a cancelled cleanup runs normally');
});

test('a PDF with an unknown page count never writes a polluted progress to the cloud', async () => {
  const host = new FakeHost();
  host.putLocal('/local/a.pdf', 'pdf bytes');
  host.putShelfBook('/local/a.pdf', '一本书', { size: 9, format: 'PDF', shown: 0.42, progress: 0.42 });
  const t = host.transportObj();

  await new ZenSyncEngine(host).sync('upload', null);

  const name = latestSnapshotName(t);
  const snap = JsonCodec.parse(utf8Decode(t.objects.get('snapshots/' + name + '/readerzen.json')));
  const files = snap.get('files').arrayValue;
  assert.equal(files.length, 1);
  assert.equal(files[0].get('progress'), null,
    'no progress is written when the page count is unknown (the shelf display value is not a page percent)');
});

test('a PDF push over an existing cloud entry leaves the cloud progress alone', async () => {
  const host = new FakeHost();
  host.putLocal('/local/a.pdf', 'pdf bytes');
  const book = host.putShelfBook('/local/a.pdf', '一本书', { size: 9, format: 'PDF', shown: 0.42, progress: 0.42 });
  book.objectID = 'pdf-1';
  const t = host.transportObj();
  seedSnapshot(t, '20261230-120000-000', {
    files: [{ objectID: 'pdf-1', displayName: '一本书', fileType: 'pdf', fileSize: '9',
      progress: '30', readPage: 3, isRemove: 0, updatedAt: 1000 }],
  });

  const result = await new ZenSyncEngine(host).sync('upload', null);

  const name = latestSnapshotName(t);
  const snap = JsonCodec.parse(utf8Decode(t.objects.get('snapshots/' + name + '/readerzen.json')));
  const files = snap.get('files').arrayValue;
  assert.equal(files.length, 1);
  assert.equal(files[0].get('progress').asString(), '30', 'the cloud page percent is not overwritten');
  assert.equal(files[0].get('readPage').asNumber(), 3, 'the cloud page number is kept');
  assert.equal(files[0].get('updatedAt').asNumber(), 1000,
    'the cloud entry is not touched at all, so its timestamp does not look fresher than it is');
  assert.equal(result.pushed, 0, 'nothing was pushed');
  assert.equal(result.uploadedSnapshot, '', 'no snapshot is published for a push that changed nothing');
});

test('a downloaded PDF or CBZ keeps no shelf display percentage', async () => {
  const host = new FakeHost();
  const t = host.transportObj();
  const content = utf8Encode('pdf bytes');
  const sha = sha256Hex(content);
  t.objects.set(`objects/books/${sha}.pdf`, content);
  seedSnapshot(t, '20261230-120000-000', {
    files: [{ objectID: 'pdf-1', displayName: 'PDF书', fileType: 'pdf', fileSize: String(content.length),
      isRemove: 0, progress: '30', updatedAt: 1000,
      extraJSON: JSON.stringify({ webdav: { path: `objects/books/${sha}.pdf`, sha256: sha } }) }],
  });

  await new ZenSyncEngine(host).sync('download', null);
  const book = host.shelf[0];
  assert.equal(book.format, 'PDF');
  assert.equal(book.shown, -1, 'a page based book keeps no separate display percentage');
});

test('a foreign snapshot with a same named local book never sweeps the local shelf', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/同名.epub', 'local bytes');
  host.putShelfBook('/cache/cloud/同名.epub', '同名', { size: 11, objectID: '' });
  const t = host.transportObj();
  seedSnapshot(t, '20261230-120000-000', {
    files: [{ objectID: 'foreign-1', displayName: '同名', fileType: 'epub', fileSize: '11', isRemove: 0, updatedAt: 1000 }],
  });

  const result = await new ZenSyncEngine(host).sync('download', null);
  assert.equal(host.shelf.length, 1, 'a local book without a hard identity is never swept');
  assert.deepEqual(result.removedBookIds, []);
});

test('a snapshot anchored by an objectID may still sweep a vanished cloud mirror', async () => {
  const host = new FakeHost();
  host.putLocal('/cache/cloud/anchor.epub', 'anchor bytes');
  host.putShelfBook('/cache/cloud/anchor.epub', '锚定书', { size: 11, objectID: 'anchor-1' });
  host.putLocal('/cache/cloud/gone.epub', 'gone bytes');
  host.putShelfBook('/cache/cloud/gone.epub', '消失书', { size: 13, objectID: 'gone-1' });
  const t = host.transportObj();
  seedSnapshot(t, '20261230-120000-000', {
    files: [{ objectID: 'anchor-1', displayName: '锚定书', fileType: 'epub', fileSize: '11', isRemove: 0, updatedAt: 1000 }],
  });

  const result = await new ZenSyncEngine(host).sync('download', null);
  assert.equal(result.removedBookIds.length, 1, 'the vanished cloud mirror is swept');
  assert.ok(!host.shelf.some((b) => b.objectID === 'gone-1'));
  assert.ok(host.shelf.some((b) => b.objectID === 'anchor-1'));
});

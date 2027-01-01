/**
 * Concurrent-safe publish (ETag + 412 rebase), GC integration, format matrix
 * and pure SyncRebase tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  JsonCodec, JsonKind, JsonNode, WebDavError, ZenSyncEngine, BookFormats,
  collectTombstones, isTombstoned, mergeTombstones, sha256Hex, sha256Text, utf8Decode, utf8Encode,
} from 'easyread_core';
import { rebaseFiles, mergeSnapshotTombstones, entryIdentityKey, CanonicalSignatureCache } from '../src/main/ets/sync/SyncRebase.ts';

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

class FakeTransport {
  constructor(rootUrl) {
    this.rootUrl = rootUrl;
    this.objects = new Map();
    this.collections = new Set();
    this.requests = [];
    this.hooks = [];
    this.suppressEtag = false;
    this.failSnapshotDeletes = false;
    this.forceManifest412 = false;
    this.cancelCalls = 0;
  }

  relative(url) {
    if (url.startsWith(this.rootUrl)) return url.slice(this.rootUrl.length);
    if (url.startsWith('https://dav.jianguoyun.com/dav/')) {
      return 'ACCOUNT:' + url.slice('https://dav.jianguoyun.com/dav/'.length);
    }
    return url;
  }

  resp(status, bytes = new Uint8Array(0)) {
    return { status, bytes, headers: {} };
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

    if (spec.method === 'PROPFIND') {
      if (spec.headers['Depth'] === '0') {
        if (clean === '' || this.collections.has(clean) || this.objects.has(clean) || isAccount) {
          const href = spec.url.endsWith('/') ? spec.url : spec.url + '/';
          return { status: 207, bytes: utf8Encode(`<d:multistatus><d:response><d:href>${href}</d:href></d:response></d:multistatus>`), headers: {} };
        }
        return this.resp(404);
      }
      if (!isAccount && !this.collections.has(clean) && clean !== '' && !this.dirs().has(clean)) {
        return this.resp(404);
      }
      const hrefs = [];
      hrefs.push(spec.url.endsWith('/') ? spec.url : spec.url + '/');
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
      if (this.forceManifest412 && clean === 'manifest.json') {
        return { status: 412, bytes: new Uint8Array(0), headers: {} };
      }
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
      else if (spec.bodyPath) bytes = this.files && this.files[spec.bodyPath] ? this.files[spec.bodyPath] : new Uint8Array(0);
      else if (spec.bodyText) bytes = utf8Encode(spec.bodyText);
      this.objects.set(clean, bytes);
      return { status: 201, bytes: new Uint8Array(0), headers: this.suppressEtag ? {} : { etag: etagFor(bytes) } };
    }
    if (spec.method === 'GET') {
      const b = this.objects.get(clean);
      if (!b) return this.resp(404);
      if (spec.destPath) {
        if (this.files) this.files[spec.destPath] = b;
        return this.resp(200);
      }
      return { status: 200, bytes: b, headers: this.suppressEtag ? {} : { etag: etagFor(b) } };
    }
    if (spec.method === 'DELETE') {
      if (hadSlash) {
        if (this.failSnapshotDeletes) return this.resp(400);
        let removed = false;
        for (const key of Array.from(this.objects.keys())) {
          if (key.startsWith(clean + '/')) { this.objects.delete(key); removed = true; }
        }
        for (const dir of Array.from(this.collections)) {
          if (dir === clean || dir.startsWith(clean + '/')) { this.collections.delete(dir); removed = true; }
        }
        return this.resp(removed ? 204 : 404);
      }
      return this.resp(this.objects.delete(clean) ? 204 : 404);
    }
    return this.resp(400);
  }

  cancel() { this.cancelCalls += 1; }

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
  constructor(sharedTransport = null, sharedFiles = null) {
    this.files = sharedFiles || {};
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
    this._transport = sharedTransport;
  }

  transport() {
    if (!this._transport) {
      const t = new FakeTransport('https://dav.jianguoyun.com/dav/EasyRead/');
      t.files = this.files;
      this._transport = t;
    }
    return this._transport;
  }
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

  putLocal(path, text) { this.files[path] = utf8Encode(text); return this.fileSize(path); }
  putShelfBook(path, title, extra = {}) {
    const b = Object.assign(this.createBook(), { id: this.makeBookId(), title, path, size: this.fileSize(path), format: 'EPUB' }, extra);
    this.shelf.push(b);
    return b;
  }
}

function webdavExtra(path, sha = 'a'.repeat(64)) {
  return JSON.stringify({ webdav: { path, sha256: sha } });
}

function makeRemoteEntry(objectID, displayName, fileType = 'epub', size = 10, extra = {}) {
  const sha = sha256Hex(utf8Encode('content:' + objectID));
  return Object.assign({
    objectID, displayName, fileType, fileSize: String(size), isRemove: 0,
    progress: '0', readPage: 0, readChapter: 0, createDate: 1000, updatedAt: 1000,
    extraJSON: webdavExtra(`objects/books/${sha}.${fileType}`, sha),
  }, extra);
}

function putSeedSnapshot(t, name, payload, setRootManifest = true, withHistory = null) {
  const dataPath = `snapshots/${name}/readerzen.json`;
  const text = JSON.stringify(payload);
  t.objects.set(dataPath, utf8Encode(text));
  const parsed = JsonCodec.parse(text);
  parsed.remove('createdAt');
  const canon = JsonCodec.canonical(parsed);
  const manifest = {
    app: 'readerZen', formatVersion: 3, books: [], covers: [],
    createdAt: Date.now(), createdAtText: '', dataPath,
    dataSha256: sha256Text(canon), dataSize: utf8Encode(canon).length,
    snapshotRoot: 'snapshots/' + name,
    snapshots: withHistory || [],
  };
  t.objects.set(`snapshots/${name}/manifest.json`, utf8Encode(JSON.stringify(manifest)));
  if (setRootManifest) {
    t.objects.set('manifest.json', utf8Encode(JSON.stringify(manifest)));
  }
  return manifest;
}

function readRootManifest(t) {
  return JsonCodec.parse(utf8Decode(t.objects.get('manifest.json')));
}

function readCommittedBody(t, rootManifest) {
  const path = rootManifest.get('dataPath').asString();
  return { path, node: JsonCodec.parse(utf8Decode(t.objects.get(path))) };
}

function canonicalDigestOfParsed(bodyNode) {
  const copy = bodyNode.copy();
  copy.remove('createdAt');
  const canon = JsonCodec.canonical(copy);
  return { sha: sha256Text(canon), size: utf8Encode(canon).length };
}

// ------------------------------------------------- ETag conditional publish

test('first publish sends If-None-Match: * and subsequent publish sends If-Match with current ETag', async () => {
  const host = new FakeHost();
  const t = host.transport();
  host.putLocal('/local/a.epub', 'book content A');
  host.putShelfBook('/local/a.epub', '书A', { size: 13 });
  const engine = new ZenSyncEngine(host);
  engine.publishRetryBaseDelayMs = 0;

  await engine.sync('upload', null);
  const rootUrl = 'https://dav.jianguoyun.com/dav/EasyRead/manifest.json';
  let rootPuts = t.requests.filter((r) => r.method === 'PUT' && r.url === rootUrl);
  assert.equal(rootPuts.length, 1);
  assert.equal(getHeader(rootPuts[0].headers, 'If-None-Match'), '*');
  assert.equal(getHeader(rootPuts[0].headers, 'If-Match'), undefined);

  const etagAfterFirst = etagFor(t.objects.get('manifest.json'));
  host.putLocal('/local/b.epub', 'completely different book B bytes 123456');
  host.putShelfBook('/local/b.epub', '另一部截然不同的作品B', { size: 36 });
  await engine.sync('upload', null);
  rootPuts = t.requests.filter((r) => r.method === 'PUT' && r.url === rootUrl);
  assert.equal(rootPuts.length, 2);
  assert.equal(getHeader(rootPuts[1].headers, 'If-Match'), etagAfterFirst);
  assert.equal(getHeader(rootPuts[1].headers, 'If-None-Match'), undefined);
});

// ------------------------------------------------------ 412 rebase merging

test('412 triggers rebase with concurrent remote books, tombstones and non-file records', async () => {
  const host = new FakeHost();
  const t = host.transport();
  const baseFiles = [
    makeRemoteEntry('obj-X', '共有书', 'epub', 10),
    makeRemoteEntry('obj-R', '会被删的书', 'epub', 20),
    makeRemoteEntry('obj-D', '被清理的书', 'epub', 30),
  ];
  const nameS0 = '20261220-120000-000';
  putSeedSnapshot(t, nameS0, {
    app: 'readerZen', formatVersion: 1, deviceId: 'other-device', createdAt: Date.UTC(2026, 11, 20, 12, 0, 0),
    files: baseFiles,
    tombstones: [
      { entity: 'file', objectID: 'old-purged', deletedAt: 12345 },
      { entity: 'bookmark', objectID: 'bm-base', deletedAt: 777, note: 'base-keep' },
    ],
  });

  host.putLocal('/local/new-a.epub', 'local book A bytes');
  const localNew = host.putShelfBook('/local/new-a.epub', '本地新书A', { size: 17 });
  host.putLocal('/cache/cloud/r.epub', 'r'.repeat(20));
  host.putShelfBook('/cache/cloud/r.epub', '会被删的书', { size: 20, objectID: 'obj-R', progress: 0.6, textProgress: 0.6, progressUpdatedAt: Date.now() + 10000 });
  host.putLocal('/cache/cloud/d.epub', 'd'.repeat(30));
  host.putShelfBook('/cache/cloud/d.epub', '被清理的书', { size: 30, objectID: 'obj-D', progress: 0.7, textProgress: 0.7, progressUpdatedAt: Date.now() + 10000 });

  const s0Etag = etagFor(t.objects.get('manifest.json'));
  let concurrentEtag = '';
  let injected = false;
  const futureDeletedAt = Date.now() + 120000;

  t.hooks.push((spec, transport) => {
    if (injected || spec.method !== 'PUT' || spec.url !== t.rootUrl + 'manifest.json') return null;
    injected = true;
    const remoteName = '20261221-120000-000-conc';
    const remoteFiles = [
      baseFiles[0],
      makeRemoteEntry('obj-R', '会被删的书', 'epub', 20, { isRemove: 1, deleteDate: Date.now(), updatedAt: Date.now() }),
      makeRemoteEntry('obj-remote-B', '并发设备书B', 'epub', 44, { progress: '25', updatedAt: Date.now() }),
    ];
    const remoteTombstones = [
      { entity: 'file', objectID: 'obj-R', deletedAt: 5000 },
      { entity: 'file', objectID: 'obj-D', deletedAt: futureDeletedAt },
      { entity: 'bookmark', objectID: 'bm-base', deletedAt: 777, note: 'base-keep' },
      { entity: 'bookmark', objectID: 'bm-remote', deletedAt: 888, extra: { keep: true } },
    ];
    const payload = {
      app: 'readerZen', formatVersion: 1, deviceId: 'concurrent-device',
      createdAt: Date.now() + 1000, files: remoteFiles, tombstones: remoteTombstones,
    };
    putSeedSnapshot(transport, remoteName, payload, true, [
      { createdAt: Date.UTC(2026, 11, 20, 12, 0, 0), createdAtText: '', snapshotRoot: 'snapshots/' + nameS0, manifestPath: 'snapshots/' + nameS0 + '/manifest.json' },
    ]);
    concurrentEtag = etagFor(transport.objects.get('manifest.json'));
    assert.notEqual(concurrentEtag, s0Etag, 'concurrent write changed manifest ETag');
    return null; // let our first conditional PUT run; it must get 412
  });

  const engine = new ZenSyncEngine(host);
  engine.publishRetryBaseDelayMs = 0;
  const result = await engine.sync('upload', null);
  assert.ok(result.uploadedSnapshot.length > 0);
  assert.ok(injected, 'concurrent writer ran');

  const rootPuts = t.requests.filter((r) => r.method === 'PUT' && r.url === t.rootUrl + 'manifest.json');
  assert.equal(rootPuts.length, 2, 'one 412 + one successful conditional PUT');
  assert.equal(getHeader(rootPuts[0].headers, 'If-Match'), s0Etag);
  assert.equal(getHeader(rootPuts[1].headers, 'If-Match'), concurrentEtag, 'retry uses freshly read ETag');

  const rootManifest = readRootManifest(t);
  const { path, node: committed } = readCommittedBody(t, rootManifest);
  assert.equal(path, 'snapshots/' + result.uploadedSnapshot + '/readerzen.json');

  // Final manifest checksums describe the final committed canonical payload.
  const expectedDigest = canonicalDigestOfParsed(committed);
  assert.equal(rootManifest.get('dataSha256').asString(), expectedDigest.sha);
  assert.equal(rootManifest.get('dataSize').asNumber(), expectedDigest.size);

  const files = committed.get('files').arrayValue;
  const byObjectID = new Map();
  for (const f of files) byObjectID.set(f.get('objectID').asString(), f);

  assert.ok(byObjectID.has('obj-X'), 'base shared book kept');
  assert.ok(byObjectID.has('obj-remote-B'), 'concurrently added remote book B survives');
  assert.ok(byObjectID.has(localNew.objectID) && localNew.objectID.length > 0, 'local uploaded book A survives with stable objectID');

  const rEntry = byObjectID.get('obj-R');
  assert.ok(rEntry, 'isRemove tombstone entry preserved');
  assert.notEqual(rEntry.get('isRemove').asNumber(), 0, 'remote isRemove deletion not revived by local progress push');

  assert.ok(!byObjectID.has('obj-D'), 'purged remote entry with newer tombstone not resurrected by local progress');

  const mergedTombstones = committed.get('tombstones').arrayValue;
  const ids = collectTombstones(mergedTombstones);
  assert.equal(isTombstoned(ids, 'obj-D', Date.now()), true, 'remote purged tombstone present');
  assert.equal(isTombstoned(ids, 'old-purged', 100), true, 'base tombstone not dropped');

  const nonFile = mergedTombstones.filter((n) => n.get('entity').asString() !== 'file');
  assert.equal(nonFile.length, 2, 'non-file tombstones preserved once each despite base+local+remote overlap');
  const bmBase = nonFile.find((n) => n.get('objectID').asString() === 'bm-base');
  const bmRemote = nonFile.find((n) => n.get('objectID').asString() === 'bm-remote');
  assert.equal(bmBase.get('note').asString(), 'base-keep');
  assert.equal(bmBase.get('deletedAt').asNumber(), 777);
  assert.equal(bmRemote.get('deletedAt').asNumber(), 888);
  assert.equal(bmRemote.get('extra').get('keep').asBool(), true, 'non-file record fields preserved verbatim');

  // books[] mirrors rebased files and snapshots history keeps previous + current.
  const booksIds = new Set(rootManifest.get('books').arrayValue.map((b) => b.get('objectID').asString()));
  assert.ok(booksIds.has('obj-remote-B'));
  assert.ok(booksIds.has(localNew.objectID));
  for (const id of booksIds) assert.ok(byObjectID.has(id), 'manifest books entry corresponds to rebased files');

  const snapRoots = rootManifest.get('snapshots').arrayValue.map((s) => s.get('snapshotRoot').asString());
  assert.ok(snapRoots.includes('snapshots/' + result.uploadedSnapshot));
  assert.deepEqual(snapRoots, ['snapshots/' + result.uploadedSnapshot],
    'the manifest references only the snapshot the server keeps');
  assert.equal(t.objects.has(`snapshots/${nameS0}/readerzen.json`), false,
    'the superseded snapshot collection is gone from the server');

  // Snapshot-internal manifest matches root manifest.
  const innerManifest = JsonCodec.parse(utf8Decode(t.objects.get(`snapshots/${result.uploadedSnapshot}/manifest.json`)));
  assert.equal(innerManifest.get('dataSha256').asString(), expectedDigest.sha);
});

test('persistent 412 exhausts MAX_PUBLISH_ATTEMPTS (4) and rejects with WebDavError without clobbering manifest', async () => {
  const host = new FakeHost();
  const t = host.transport();
  host.putLocal('/local/a.epub', 'book content A');
  host.putShelfBook('/local/a.epub', '书A', { size: 13 });
  await new ZenSyncEngine(host).sync('upload', null);
  const beforeBytes = t.objects.get('manifest.json');

  t.requests.length = 0;
  t.forceManifest412 = true;
  host.putLocal('/local/b.epub', 'completely different book B bytes 123456');
  host.putShelfBook('/local/b.epub', '另一部截然不同的作品B', { size: 36 });
  const engine = new ZenSyncEngine(host);
  engine.publishRetryBaseDelayMs = 0;

  await assert.rejects(() => engine.sync('upload', null), (e) => {
    assert.ok(e instanceof WebDavError);
    assert.equal(e.status, 412);
    return true;
  });
  const rootPuts = t.requests.filter((r) => r.method === 'PUT' && r.url === t.rootUrl + 'manifest.json');
  assert.equal(rootPuts.length, ZenSyncEngine.MAX_PUBLISH_ATTEMPTS);
  assert.equal(rootPuts.length, 4);
  assert.equal(utf8Decode(t.objects.get('manifest.json')), utf8Decode(beforeBytes), 'root manifest never overwritten on conflict exhaustion');
});

// ------------------------------------------------------- no-ETag fallback

test('root manifest without ETag merges again right before plain PUT and keeps concurrent books', async () => {
  const host = new FakeHost();
  const t = host.transport();
  t.suppressEtag = true;

  const nameS0 = '20261220-120000-000';
  putSeedSnapshot(t, nameS0, {
    app: 'readerZen', formatVersion: 1, createdAt: 1000,
    files: [makeRemoteEntry('obj-X', '原有书', 'epub', 10)],
    tombstones: [],
  });

  host.putLocal('/local/a.epub', 'book content A');
  const localA = host.putShelfBook('/local/a.epub', '本地书A', { size: 13 });

  let manifestGets = 0;
  let wroteConcurrent = false;
  t.hooks.push((spec, transport) => {
    if (spec.method !== 'GET' || spec.url !== t.rootUrl + 'manifest.json') return null;
    manifestGets += 1;
    // GET #1: latestSnapshotOrNull; GET #2: publish attempt rootManifestResource; GET #3: pre-PUT fresh re-read.
    if (manifestGets === 3 && !wroteConcurrent) {
      wroteConcurrent = true;
      const nameRemote = '20261221-120000-000-noetag';
      putSeedSnapshot(transport, nameRemote, {
        app: 'readerZen', formatVersion: 1, createdAt: Date.now() + 500,
        files: [
          makeRemoteEntry('obj-X', '原有书', 'epub', 10),
          makeRemoteEntry('obj-noetag-B', '无ETag并发书B', 'epub', 40),
        ],
        tombstones: [],
      }, true);
    }
    return null;
  });

  const engine = new ZenSyncEngine(host);
  engine.publishRetryBaseDelayMs = 0;
  const result = await engine.sync('upload', null);

  assert.ok(wroteConcurrent, 'concurrent write happened before final pre-PUT merge');
  assert.ok(result.manifestWarning.includes('ETag'), 'no-ETag warning surfaced without failing sync');
  const rootManifest = readRootManifest(t);
  const { node: committed } = readCommittedBody(t, rootManifest);
  const ids = new Set(committed.get('files').arrayValue.map((f) => f.get('objectID').asString()));
  assert.ok(ids.has('obj-noetag-B'), 'remote book B merged from fresh pre-PUT re-read');
  assert.ok(ids.has(localA.objectID), 'local uploaded book A present in merged result');

  const rootPut = t.requests.filter((r) => r.method === 'PUT' && r.url === t.rootUrl + 'manifest.json').pop();
  assert.equal(getHeader(rootPut.headers, 'If-Match'), undefined);
  assert.equal(getHeader(rootPut.headers, 'If-None-Match'), undefined);
});

test('requireEtag strict mode refuses to overwrite an ETag-less root manifest', async () => {
  const host = new FakeHost();
  const t = host.transport();
  t.suppressEtag = true;
  putSeedSnapshot(t, '20261220-120000-000', {
    app: 'readerZen', formatVersion: 1, createdAt: 1000,
    files: [makeRemoteEntry('obj-X', '原有书', 'epub', 10)], tombstones: [],
  });
  const manifestBefore = utf8Decode(t.objects.get('manifest.json'));

  host.putLocal('/local/a.epub', 'book content A');
  host.putShelfBook('/local/a.epub', '本地书A', { size: 13 });
  const engine = new ZenSyncEngine(host);
  engine.requireEtag = true;
  engine.publishRetryBaseDelayMs = 0;

  // Strict mode is an error, not a warning: the caller has to know that the
  // cloud manifest could not be published safely.
  await assert.rejects(() => engine.sync('upload', null),
    (e) => e instanceof WebDavError && /ETag/.test(e.message));

  assert.equal(utf8Decode(t.objects.get('manifest.json')), manifestBefore, 'root manifest untouched in strict mode');
  const rootPuts = t.requests.filter((r) => r.method === 'PUT' && r.url === t.rootUrl + 'manifest.json');
  assert.equal(rootPuts.length, 0, 'strict mode never issues unconditional root manifest PUT');
});

test('without strict mode an ETag-less root manifest degrades to a warned plain PUT', async () => {
  const host = new FakeHost();
  const t = host.transport();
  t.suppressEtag = true;
  putSeedSnapshot(t, '20261220-120000-000', {
    app: 'readerZen', formatVersion: 1, createdAt: 1000,
    files: [makeRemoteEntry('obj-X', '原有书', 'epub', 10)], tombstones: [],
  });

  host.putLocal('/local/a.epub', 'book content A');
  host.putShelfBook('/local/a.epub', '本地书A', { size: 13 });
  const engine = new ZenSyncEngine(host);
  engine.publishRetryBaseDelayMs = 0;
  const result = await engine.sync('upload', null);

  assert.ok(result.manifestWarning.includes('ETag'), 'the missing ETag is reported in manifestWarning');
  const rootPuts = t.requests.filter((r) => r.method === 'PUT' && r.url === t.rootUrl + 'manifest.json');
  assert.ok(rootPuts.length > 0, 'the default mode still publishes the manifest');
});

// ------------------------------------------------------------- GC after commit

function utcStampName(msOffsetFromNow, suffix) {
  const d = new Date(Date.now() + msOffsetFromNow);
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}-${pad(d.getUTCMilliseconds(), 3)}-${suffix}`;
}

test('engine GC after manifest commit keeps one snapshot collection and survives GC errors', async () => {
  const host = new FakeHost();
  const t = host.transport();
  const oldUnref = utcStampName(-10 * 86400000, 'aaaaaa');
  const oldReferenced = utcStampName(-9 * 86400000, 'bbbbbb');
  const recentUnref = utcStampName(-1 * 86400000, 'cccccc');
  const justWritten = utcStampName(-30000, 'dddddd');

  const history = [
    { createdAt: Date.now() - 9 * 86400000, createdAtText: '', snapshotRoot: 'snapshots/' + oldReferenced, manifestPath: 'snapshots/' + oldReferenced + '/manifest.json' },
  ];
  putSeedSnapshot(t, oldReferenced, { files: [makeRemoteEntry('obj-X', '书X', 'epub', 10)] }, false, history);
  // Seed root manifest pointing to oldReferenced (so it is also the "previous snapshot") with its history.
  const protectedManifest = JSON.parse(utf8Decode(t.objects.get(`snapshots/${oldReferenced}/manifest.json`)));
  t.objects.set('manifest.json', utf8Encode(JSON.stringify(protectedManifest)));
  putSeedSnapshot(t, oldUnref, { files: [] }, false);
  putSeedSnapshot(t, recentUnref, { files: [] }, false);
  putSeedSnapshot(t, justWritten, { files: [] }, false);

  host.putLocal('/objects/never-touch.epub', 'not-a-real-blob');
  t.objects.set('objects/books/keep-me.epub', utf8Encode('blob data'));
  host.putLocal('/local/new.epub', 'brand new book');
  host.putShelfBook('/local/new.epub', '新书', { size: 13 });

  const engine = new ZenSyncEngine(host);
  engine.publishRetryBaseDelayMs = 0;
  const result = await engine.sync('upload', null);
  assert.equal(result.uploadedSnapshot.length > 0, true);

  assert.equal(t.objects.has(`snapshots/${oldUnref}/readerzen.json`), false, 'old unreferenced snapshot removed by post-commit GC');
  assert.equal(t.objects.has(`snapshots/${oldReferenced}/readerzen.json`), false,
    'the snapshot the manifest used to point at is removed too');
  assert.equal(t.objects.has(`snapshots/${recentUnref}/readerzen.json`), false,
    'every superseded snapshot is removed, no matter how recent');
  assert.equal(t.objects.has(`snapshots/${justWritten}/readerzen.json`), true,
    'a snapshot younger than the in-flight window is left alone');
  assert.equal(t.objects.has(`snapshots/${result.uploadedSnapshot}/readerzen.json`), true, 'newly committed snapshot kept');
  assert.equal(t.objects.has('objects/books/keep-me.epub'), true, 'objects/ blobs untouched by GC');

  // Next sync with all snapshot DELETEs failing still succeeds and updates root manifest.
  t.failSnapshotDeletes = true;
  const oldUnref2 = utcStampName(-11 * 86400000, 'eeeeee');
  putSeedSnapshot(t, oldUnref2, { files: [] }, false);
  t.failSnapshotDeletes = true;
  // failSnapshotDeletes only affects DELETE; ensure our seed above is still on disk.
  assert.equal(t.objects.has(`snapshots/${oldUnref2}/readerzen.json`), true);

  host.putLocal('/local/second.epub', 'second brand new book');
  host.putShelfBook('/local/second.epub', '新书二', { size: 21 });
  const result2 = await engine.sync('upload', null);
  assert.ok(result2.uploadedSnapshot.length > 0, 'sync succeeds despite snapshot DELETE failures');
  assert.equal(result2.manifestWarning, '', 'GC failure is not reported as manifestWarning');
  assert.equal(readRootManifest(t).get('dataPath').asString(), `snapshots/${result2.uploadedSnapshot}/readerzen.json`);
});

// ------------------------------------------------- deleteCloudBook with rebase

test('deleteCloudBook commits tombstone with ETag rebase before deleting unreferenced blob', async () => {
  const host = new FakeHost();
  host.putLocal('/local/a.epub', 'book content A');
  const a = host.putShelfBook('/local/a.epub', '书A', { size: 13 });
  const engine = new ZenSyncEngine(host);
  await engine.sync('upload', null);
  const t = host.transport();

  const blobA = `objects/books/${sha256Hex(utf8Encode('book content A'))}.epub`;
  assert.equal(t.objects.has(blobA), true);

  let concurrentDone = false;
  t.hooks.push((spec, transport) => {
    if (concurrentDone || spec.method !== 'PUT' || spec.url !== t.rootUrl + 'manifest.json') return null;
    concurrentDone = true;
    const curManifest = readRootManifest(transport);
    const curPath = curManifest.get('dataPath').asString();
    const curSnap = JsonCodec.parse(utf8Decode(transport.objects.get(curPath)));
    const files = curSnap.get('files').arrayValue;
    files.push(makeRemoteEntry('obj-concurrent-keep', '别端同时上传的书', 'epub', 50));
    putSeedSnapshot(transport, '20261229-120000-000-conc', {
      app: 'readerZen', formatVersion: 1, createdAt: Date.now() + 100, files,
      tombstones: curSnap.get('tombstones') ? curSnap.get('tombstones').arrayValue.map((n) => JSON.parse(JsonCodec.stringify(n, true, false, false))) : [],
    }, true);
    return null;
  });

  const name = await engine.deleteCloudBook(a);
  assert.ok(name !== null);
  assert.equal(t.objects.has(blobA), false, 'unreferenced blob deleted after tombstone commit');

  const { node: committed } = readCommittedBody(t, readRootManifest(t));
  const files = committed.get('files').arrayValue;
  const aEntry = files.find((f) => f.get('objectID').asString() === a.objectID);
  assert.ok(aEntry && aEntry.get('isRemove').asNumber() === 1, 'A marked isRemove=1');
  assert.ok(files.some((f) => f.get('objectID').asString() === 'obj-concurrent-keep'), 'concurrent book kept by deleteCloudBook rebase');
});

// ------------------------------------------------- format matrix & CBZ engine

test('upload and download format sets share BookFormats and cover FB2/CBZ/RTF/DOCX/MD', async () => {
  const formats = ['EPUB', 'TXT', 'PDF', 'MOBI', 'AZW', 'AZW3', 'FB2', 'CBZ', 'RTF', 'DOCX', 'MD'];
  const host = new FakeHost();
  const t = host.transport();
  for (let i = 0; i < formats.length; i++) {
    const fmt = formats[i];
    const ext = fmt.toLowerCase();
    const p = `/local/book-${i}.${ext}`;
    host.putLocal(p, 'content-for-' + fmt);
    const extra = { format: fmt };
    if (fmt === 'CBZ') {
      Object.assign(extra, { progress: 0.5, textProgress: 0.5, progressUpdatedAt: 5000, pageCount: 100 });
    }
    const b = host.putShelfBook(p, '漫画书', Object.assign(extra, { title: '书-' + fmt, id: 'local-' + fmt }));
    if (fmt === 'CBZ') host.pageCounts.set(b.id, 100);
  }
  host.putLocal('/local/unsupported.doc', 'doc-bytes');
  host.putShelfBook('/local/unsupported.doc', '不支持', { format: 'DOC' });

  const engine = new ZenSyncEngine(host);
  engine.publishRetryBaseDelayMs = 0;
  const result = await engine.sync('upload', null);
  assert.equal(result.uploadedBooks, formats.length, 'all syncable formats uploaded, DOC skipped');

  const { node: committed } = readCommittedBody(host.transport(), readRootManifest(host.transport()));
  const files = committed.get('files').arrayValue;
  const uploadedTypes = new Set(files.map((f) => f.get('fileType').asString()));
  for (const fmt of formats) {
    assert.ok(uploadedTypes.has(fmt.toLowerCase()), `fileType ${fmt.toLowerCase()} in uploaded snapshot`);
  }
  assert.ok(!uploadedTypes.has('doc'));
  const cbzEntry = files.find((f) => f.get('fileType').asString() === 'cbz');
  assert.equal(cbzEntry.get('readPage').asNumber(), 50, 'CBZ writes page index like PDF');
  assert.ok(Math.abs(Number(cbzEntry.get('progress').asString()) - 51) < 1e-9, 'CBZ percent is page-based');

  // Download into a fresh host: every uploaded syncable format must be downloadable.
  const host2 = new FakeHost();
  // Share only WebDAV objects, with separate local filesystem map via fresh FakeTransport wrapping.
  const sharedT = new FakeTransport(t.rootUrl);
  sharedT.files = host2.files;
  for (const [k, v] of t.objects) sharedT.objects.set(k, v);
  host2._transport = sharedT;
  const result2 = await new ZenSyncEngine(host2).sync('download', null);
  assert.equal(result2.failures.length, 0, 'no download failures: ' + result2.failures.join(', '));
  assert.equal(result2.downloadedBooks, formats.length, 'download whitelist accepts every uploaded syncable format');
  for (const b of host2.shelf) assert.ok(host2.fileSize(b.path) > 0, 'downloaded file actually written for ' + b.format);
  const downloadedFormats = host2.shelf.map((b) => b.format).sort();
  assert.deepEqual(downloadedFormats, formats.slice().sort());
});

test('CBZ download restores page position without text model and uses comic page count', async () => {
  const host = new FakeHost();
  // The page count belongs to the local file, not to the snapshot.
  host.comicPageCount = 50;
  const t = host.transport();
  const cbzContent = 'comic-pages-bytes';
  const sha = sha256Hex(utf8Encode(cbzContent));
  const remotePath = `objects/books/${sha}.cbz`;
  t.objects.set(remotePath, utf8Encode(cbzContent));

  const cbzEntry = makeRemoteEntry('cbz-1', '漫画一', 'cbz', utf8Encode(cbzContent).length, {
    readPage: 24, progress: '50', readText: '', updatedAt: 2000,
    extraJSON: webdavExtra(remotePath, sha),
  });
  putSeedSnapshot(t, '20261230-120000-000', { app: 'readerZen', formatVersion: 1, createdAt: 1000, files: [cbzEntry], tombstones: [] });

  const result = await new ZenSyncEngine(host).sync('download', null);
  assert.equal(result.downloadedBooks, 1);
  assert.equal(host.shelf.length, 1);
  const book = host.shelf[0];
  assert.equal(book.format, 'CBZ');
  assert.ok(Math.abs(book.progress - 24 / 49) < 1e-6, `CBZ progress from readPage: expected ${24 / 49}, got ${book.progress}`);
});

test('a CBZ restores the right page even when the cloud percent is a display value', async () => {
  const host = new FakeHost();
  // The page count belongs to the local file, not to the snapshot.
  host.comicPageCount = 50;
  const t = host.transport();
  const cbzContent = 'comic-pages-bytes';
  const sha = sha256Hex(utf8Encode(cbzContent));
  const remotePath = `objects/books/${sha}.cbz`;
  t.objects.set(remotePath, utf8Encode(cbzContent));

  // `progress` carries the shelf percentage, which does not follow the page
  // convention. Deriving the page count from it would land on a wrong page.
  const cbzEntry = makeRemoteEntry('cbz-2', '漫画二', 'cbz', utf8Encode(cbzContent).length, {
    readPage: 24, progress: '12.34', readText: '', updatedAt: 2000,
    extraJSON: webdavExtra(remotePath, sha),
  });
  putSeedSnapshot(t, '20261230-120000-001', { app: 'readerZen', formatVersion: 1, createdAt: 1000, files: [cbzEntry], tombstones: [] });

  const result = await new ZenSyncEngine(host).sync('download', null);
  assert.equal(result.downloadedBooks, 1);
  const book = host.shelf[0];
  assert.equal(book.pageCount, 50, 'the page count comes from the local file');
  assert.ok(Math.abs(book.progress - 24 / 49) < 1e-6,
    `CBZ progress from readPage: expected ${24 / 49}, got ${book.progress}`);
});

test('sync cleans files that only deleted entries reference, leaving shared files alone', async () => {
  const host = new FakeHost();
  const t = host.transport();

  const deadSha = sha256Hex(utf8Encode('content:dead-1'));
  const deadPath = `objects/books/${deadSha}.epub`;
  t.objects.set(deadPath, utf8Encode('content:dead-1'));

  const liveSha = sha256Hex(utf8Encode('content:live-1'));
  const livePath = `objects/books/${liveSha}.epub`;
  t.objects.set(livePath, utf8Encode('content:live-1'));

  const deadEntry = makeRemoteEntry('dead-1', '已删除的书', 'epub', 15, {
    isRemove: 1,
    extraJSON: webdavExtra(deadPath, deadSha),
  });
  const liveEntry = makeRemoteEntry('live-1', '还在的书', 'epub', 15, {
    isRemove: 0,
    extraJSON: webdavExtra(livePath, liveSha),
  });
  // A deleted duplicate pointing at a file a live entry still uses.
  const dupEntry = makeRemoteEntry('dead-2', '已删除的重复副本', 'epub', 15, {
    isRemove: 1,
    extraJSON: webdavExtra(livePath, liveSha),
  });

  putSeedSnapshot(t, '20261230-120000-000', {
    app: 'readerZen', formatVersion: 1, createdAt: 1000,
    files: [deadEntry, liveEntry, dupEntry], tombstones: [],
  });
  assert.ok(t.objects.has(deadPath), 'the orphan file starts on the server');
  assert.ok(t.objects.has(livePath), 'the shared file starts on the server');

  await new ZenSyncEngine(host).sync('upload', null);

  assert.equal(t.objects.has(deadPath), false, 'the orphan file was deleted');
  assert.equal(t.objects.has(livePath), true, 'the file shared with a live entry was kept');
});

test('a shelf record whose local file is missing re-downloads it without a duplicate record', async () => {
  const host = new FakeHost();
  const t = host.transport();
  const content = utf8Encode('the real book bytes');
  const sha = sha256Hex(content);
  const remotePath = `objects/books/${sha}.epub`;
  t.objects.set(remotePath, content);

  const entry = makeRemoteEntry('obj-missing', '云端书', 'epub', content.length, {
    extraJSON: webdavExtra(remotePath, sha),
  });
  putSeedSnapshot(t, '20261230-120000-000', {
    app: 'readerZen', formatVersion: 1, createdAt: 1000, files: [entry], tombstones: [],
  });

  // The shelf record exists, but its file is not on this device.
  const target = '/cache/cloud/missing.epub';
  host.putShelfBook(target, '云端书', { objectID: 'obj-missing', source: 'jianguoyun' });
  assert.equal(host.fileExists(target), false, 'precondition: the local file is missing');

  const result = await new ZenSyncEngine(host).sync('download', null);

  assert.equal(host.fileExists(target), true, 'the missing local file was downloaded again');
  assert.equal(host.shelf.length, 1, 'no duplicate shelf record was created');

  // A second sync with the file present does not download it again.
  let downloads = 0;
  t.hooks.push((spec) => { if (spec.method === 'GET' && spec.url.indexOf(remotePath) >= 0) downloads += 1; return null; });
  await new ZenSyncEngine(host).sync('download', null);
  assert.equal(downloads, 0, 'a present file is not downloaded a second time');
  assert.equal(host.shelf.length, 1, 'still one shelf record');
});

test('a normal sync deletes objects/books blobs of entries marked isRemove=1', async () => {
  const host = new FakeHost();
  const t = host.transport();
  const deadContent = 'orphan book bytes';
  const deadSha = sha256Hex(utf8Encode(deadContent));
  const deadPath = `objects/books/${deadSha}.epub`;
  const dead = makeRemoteEntry('dead-book', '已标记删除的书', 'epub', deadContent.length, {
    isRemove: 1, updatedAt: 2000, deleteDate: 2000,
    extraJSON: webdavExtra(deadPath, deadSha),
  });
  // A live book whose blob happens to share nothing with the dead one.
  const liveContent = 'alive book bytes!';
  const liveSha = sha256Hex(utf8Encode(liveContent));
  const livePath = `objects/books/${liveSha}.epub`;
  const live = makeRemoteEntry('live-book', '活着的书', 'epub', liveContent.length, {
    isRemove: 0, updatedAt: 1000,
    extraJSON: webdavExtra(livePath, liveSha),
  });
  putSeedSnapshot(t, '20261230-120000-000', {
    app: 'readerZen', formatVersion: 1, createdAt: 1000,
    files: [dead, live], tombstones: [],
  });
  // Put the actual blob files onto the fake server.
  t.objects.set(deadPath, utf8Encode(deadContent));
  t.objects.set(livePath, utf8Encode(liveContent));

  // 1. Ordinary download-only sync on an idle cloud.
  const r1 = await new ZenSyncEngine(host).sync('download', null);
  assert.equal(t.objects.has(deadPath), false,
    'isRemove=1 entry blob was deleted from objects/books (download sync)');

  // Re-seed and test upload direction too (which publishes a fresh snapshot).
  t.objects.set(deadPath, utf8Encode(deadContent));
  await new ZenSyncEngine(host).sync('upload', null);
  assert.equal(t.objects.has(deadPath), false,
    'isRemove=1 entry blob was deleted from objects/books (upload sync)');
  assert.equal(t.objects.has(livePath), true, 'live book blob remains on objects/books');
});

test('aged directory cleanup deletes only old unreferenced objects/books files, never live or fresh uploads', async () => {
  const host = new FakeHost();
  const t = host.transport();
  const now = Date.now();
  const DAY = 86400000;

  const liveContent = utf8Encode('live book');
  const liveSha = sha256Hex(liveContent);
  const livePath = `objects/books/${liveSha}.epub`;
  const live = makeRemoteEntry('live-1', '活着的书', 'epub', liveContent.length, {
    isRemove: 0, extraJSON: webdavExtra(livePath, liveSha),
  });
  putSeedSnapshot(t, '20261230-120000-000', {
    app: 'readerZen', formatVersion: 1, createdAt: 1000, files: [live], tombstones: [],
  });
  t.objects.set(livePath, liveContent);

  // Leftover file from a purged entry (nothing in files points at it) and an
  // in-flight upload from another device that has not committed yet.
  t.objects.set('objects/books/aged-orphan.epub', utf8Encode('leftover bytes'));
  t.objects.set('objects/books/fresh-upload.epub', utf8Encode('uploading right now'));
  t.objects.set('objects/books/no-mtime.epub', utf8Encode('unknown timestamp'));

  t.hooks.push((spec) => {
    if (spec.method !== 'PROPFIND') return null;
    const url = spec.url.replace(/\/+$/, '');
    if (!url.endsWith('/objects/books')) return null;
    const entries = [
      { href: url + '/', folder: true, mtime: '' },
      { href: url + '/' + liveSha + '.epub', mtime: new Date(now - 30 * DAY).toUTCString() },
      { href: url + '/aged-orphan.epub', mtime: new Date(now - 10 * DAY).toUTCString() },
      { href: url + '/fresh-upload.epub', mtime: new Date(now - 1800000).toUTCString() },
      { href: url + '/no-mtime.epub', mtime: '' },
    ];
    const xml = '<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">' + entries.map((e) =>
      `<d:response><d:href>${e.href}</d:href><d:propstat><d:prop>` +
      `<d:resourcetype>${e.folder ? '<d:collection/>' : ''}</d:resourcetype>` +
      (e.mtime ? `<d:getlastmodified>${e.mtime}</d:getlastmodified>` : '') +
      `</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
    ).join('') + '</d:multistatus>';
    return { status: 207, bytes: utf8Encode(xml), headers: {} };
  });

  await new ZenSyncEngine(host).sync('download', null);

  // The deep directory sweep is a manual action, not part of every sync.
  assert.equal(t.objects.has('objects/books/aged-orphan.epub'), true,
    'a sync does not run the directory-wide cleanup');

  await new ZenSyncEngine(host).cleanupOrphanBlobs();

  assert.equal(t.objects.has('objects/books/aged-orphan.epub'), false,
    'old unreferenced leftover file (entry already purged) is removed from objects/books');
  assert.equal(t.objects.has(livePath), true,
    'live book blob stays even though its server mtime is 30 days old');
  assert.equal(t.objects.has('objects/books/fresh-upload.epub'), true,
    'fresh unreferenced upload is kept (7 day age gate)');
  assert.equal(t.objects.has('objects/books/no-mtime.epub'), true,
    'file without server mtime is kept');
});

test('every SYNCABLE_EXTENSIONS entry maps to a phone-syncable canonical format', () => {
  for (const ext of BookFormats.SYNCABLE_EXTENSIONS) {
    assert.equal(BookFormats.isSyncExtension(ext), true, ext);
    const canonical = BookFormats.fromExtension(ext);
    assert.ok(canonical.length > 0, ext);
    assert.equal(BookFormats.isPhoneSyncable(canonical), true, canonical);
  }
});

// ------------------------------------------------------------- cancel edge

test('cancel during upload progress callback or 412 backoff stops before root manifest commit', async () => {
  const host = new FakeHost();
  const t = host.transport();
  for (let i = 0; i < 4; i++) {
    const p = `/local/u${i}.epub`;
    host.putLocal(p, 'book-content-' + i);
    host.putShelfBook(p, '上传书' + i, { size: 14 });
  }
  const engine = new ZenSyncEngine(host);
  engine.publishRetryBaseDelayMs = 20;
  await assert.rejects(() => engine.sync('upload', (stage, done) => {
    if (stage === '正在上传云端书籍…' && done === 1) engine.cancel();
  }), (e) => /取消/.test(e.message));
  assert.equal(t.requests.filter((r) => r.method === 'PUT' && r.url === t.rootUrl + 'manifest.json').length, 0,
    'cancel during upload progress never commits root manifest');

  // Fresh engine, cancel inside the 412 retry progress callback.
  const host2 = new FakeHost();
  host2.putLocal('/local/x.epub', 'book content X');
  host2.putShelfBook('/local/x.epub', '书X', { size: 13 });
  const t2 = host2.transport();
  t2.forceManifest412 = true;
  const engine2 = new ZenSyncEngine(host2);
  engine2.publishRetryBaseDelayMs = 10;
  let sawRetryStage = false;
  await assert.rejects(() => engine2.sync('upload', (stage) => {
    if (stage === '云端快照已变化，合并后重试…') {
      sawRetryStage = true;
      engine2.cancel();
    }
  }), (e) => /取消/.test(e.message));
  assert.equal(sawRetryStage, true, 'hit 412 retry stage');
  assert.equal(t2.requests.filter((r) => r.method === 'PUT' && r.url === t2.rootUrl + 'manifest.json').length, 1,
    'no second root manifest PUT after cancel during 412 backoff');
});

// ------------------------------------------------------------- pure SyncRebase

test('rebaseFiles applies three-way rules and deletion priority', () => {
  const base = [
    node(makeRemoteEntry('keep', '未改', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('local-edit', '本地改', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('remote-edit', '远端改', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('remote-del', '远端删', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('remote-purged', '远端清', 'epub', 10, { progress: '10', updatedAt: 100 })),
  ];
  const desired = [
    base[0].copy(),
    node(makeRemoteEntry('local-edit', '本地改', 'epub', 10, { progress: '40', updatedAt: 500 })),
    node(makeRemoteEntry('remote-edit', '远端改', 'epub', 10, { progress: '30', updatedAt: 200 })),
    node(makeRemoteEntry('remote-del', '远端删', 'epub', 10, { progress: '80', updatedAt: 600 })),
    node(makeRemoteEntry('remote-purged', '远端清', 'epub', 10, { progress: '70', updatedAt: 550 })),
    node(makeRemoteEntry('local-new', '本地新增', 'epub', 10, { progress: '5', updatedAt: 600 })),
  ];
  const latest = [
    node(makeRemoteEntry('keep', '未改', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('local-edit', '本地改', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('remote-edit', '远端改', 'epub', 10, { progress: '65', updatedAt: 700 })),
    node(makeRemoteEntry('remote-del', '远端删', 'epub', 10, { isRemove: 1, progress: '0', updatedAt: 650 })),
    node(makeRemoteEntry('remote-only', '远端新增', 'epub', 10)),
  ];
  const tombstones = collectTombstones([
    node({ entity: 'file', objectID: 'remote-purged', deletedAt: 1000 }),
  ]);
  const merged = rebaseFiles(base, desired, latest, tombstones);
  const byId = new Map(merged.map((n) => [n.get('objectID').asString(), n]));

  assert.equal(byId.get('keep').get('progress').asString(), '10');
  assert.equal(byId.get('local-edit').get('progress').asString(), '40', 'local-only change wins');
  assert.equal(byId.get('remote-edit').get('progress').asString(), '65', 'newer remote timestamp beats older local edit on both-changed');
  assert.equal(byId.get('remote-del').get('isRemove').asNumber(), 1, 'isRemove deletion beats progress update');
  assert.ok(!byId.has('remote-purged'), 'tombstoned local desired omitted rather than resurrected');
  assert.ok(byId.has('remote-only'), 'remote-only addition kept');
  assert.ok(byId.has('local-new'), 'local-only addition kept');
  assert.equal(entryIdentityKey(base[0]), 'id:keep');
});

test('mergeSnapshotTombstones unions by TombstoneRule and dedups non-file records verbatim', () => {
  const baseT = [node({ entity: 'file', objectID: 'a', deletedAt: 500 }), node({ entity: 'bookmark', objectID: 'bm1', deletedAt: 77, label: '原样' })];
  const localT = [node({ entity: 'file', objectID: 'a', deletedAt: 400 }), node({ entity: 'bookmark', objectID: 'bm1', deletedAt: 77, label: '原样' })];
  const remoteT = [node({ entity: 'file', objectID: 'b', deletedAt: 0 }), node({ entity: 'bookmark', objectID: 'bm2', deletedAt: 1 })];

  const merged = mergeSnapshotTombstones(baseT, localT, remoteT);
  assert.deepEqual(JSON.parse(JsonCodec.stringify(arrayOf(merged), true, false, false)), [
    { entity: 'file', objectID: 'a', deletedAt: 400 },
    { entity: 'file', objectID: 'b', deletedAt: 0 },
    { entity: 'bookmark', objectID: 'bm1', deletedAt: 77, label: '原样' },
    { entity: 'bookmark', objectID: 'bm2', deletedAt: 1 },
  ]);
  // Cross-check that mergeTombstones is the underlying implementation for file records.
  const direct = mergeTombstones([baseT, localT, remoteT]).filter((n) => n.get('entity').asString() === 'file');
  assert.equal(merged.filter((n) => n.get('entity').asString() === 'file').length, direct.length);
});

test('repeated tombstone merges do not multiply non-file records', () => {
  // A publish attempt merges the baseline with the desired list, and the next
  // attempt feeds the already merged list back in. Non-file records have to
  // stay at one copy each, otherwise every publish multiplies them.
  const base = [node({ entity: 'file', objectID: 'a', deletedAt: 100 }),
    node({ entity: 'bookmark', objectID: 'bm1', deletedAt: 77 })];
  const desired = [node({ entity: 'file', objectID: 'a', deletedAt: 100 }),
    node({ entity: 'bookmark', objectID: 'bm1', deletedAt: 77 })];

  let current = mergeTombstones([base, desired]);
  assert.equal(current.length, 2, 'one file and one bookmark record');

  for (let round = 0; round < 8; round++) {
    current = mergeTombstones([base, current]);
  }
  assert.equal(current.length, 2, 'the merged list stays the same size over repeated publishes');

  // The same holds when a publish merges three lists at once, which is what
  // the rebase path does.
  const tripled = mergeSnapshotTombstones(base, current, current);
  assert.equal(tripled.length, 2, 'a three-way rebase does not multiply records either');

  // Two different bookmark records are still both kept.
  const distinct = mergeTombstones([
    [node({ entity: 'bookmark', objectID: 'bm1', deletedAt: 1 })],
    [node({ entity: 'bookmark', objectID: 'bm2', deletedAt: 2 })],
  ]);
  assert.equal(distinct.length, 2, 'records with different content are both kept');
});

function arrayOf(nodes) {
  const arr = JsonNode.array();
  for (const n of nodes) arr.arrayValue.push(n);
  return arr;
}

test('the canonical signature cache does not change the rebase result', () => {
  const base = [
    node(makeRemoteEntry('keep', '未改', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('local-edit', '本地改', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('remote-edit', '远端改', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('remote-del', '远端删', 'epub', 10, { progress: '10', updatedAt: 100 })),
  ];
  const desired = [
    base[0].copy(),
    node(makeRemoteEntry('local-edit', '本地改', 'epub', 10, { progress: '40', updatedAt: 500 })),
    node(makeRemoteEntry('remote-edit', '远端改', 'epub', 10, { progress: '30', updatedAt: 200 })),
    node(makeRemoteEntry('remote-del', '远端删', 'epub', 10, { progress: '80', updatedAt: 600 })),
    node(makeRemoteEntry('local-new', '本地新增', 'epub', 10, { progress: '5', updatedAt: 600 })),
  ];
  const latest = [
    node(makeRemoteEntry('keep', '未改', 'epub', 10, { progress: '10', updatedAt: 100 })),
    node(makeRemoteEntry('remote-edit', '远端改', 'epub', 10, { progress: '65', updatedAt: 700 })),
    node(makeRemoteEntry('remote-del', '远端删', 'epub', 10, { isRemove: 1, progress: '0', updatedAt: 650 })),
    node(makeRemoteEntry('remote-only', '远端新增', 'epub', 10)),
  ];
  const tombstones = collectTombstones([
    node({ entity: 'file', objectID: 'remote-purged', deletedAt: 1000 }),
  ]);

  const plain = rebaseFiles(base, desired, latest, tombstones);
  const cache = new CanonicalSignatureCache();
  const cached = rebaseFiles(base, desired, latest, tombstones, cache);
  const plainBytes = plain.map((n) => JsonCodec.canonical(n));
  const cachedBytes = cached.map((n) => JsonCodec.canonical(n));
  assert.deepEqual(cachedBytes, plainBytes,
    'the cached canonical signatures produce byte identical output');
  assert.equal(cachedBytes.length, plainBytes.length);

  // The cache is shared over several rebases of the same entries.
  const second = rebaseFiles(base, desired, latest, tombstones, cache);
  assert.deepEqual(second.map((n) => JsonCodec.canonical(n)), plainBytes);
});

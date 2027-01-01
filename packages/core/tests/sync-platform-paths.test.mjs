/**
 * Cross-platform path handling in the shared sync engine: Windows-style
 * backslash cloud-cache paths must behave like POSIX paths in vanished sweep.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { JsonCodec, WebDavClient, ZenSyncEngine } from 'easyread_core';

const BS = String.fromCharCode(92);
const CLOUD_DIR = ['C:', 'Users', 'tester', 'AppData', 'Roaming', 'EasyRead', 'CloudBooks'].join(BS);
const KEEP_PATH = CLOUD_DIR + BS + 'keep.txt';
const GONE_PATH = CLOUD_DIR + BS + 'gone.txt';
const OUTSIDE_PATH = ['C:', 'Users', 'tester', 'Documents', 'outside.txt'].join(BS);

test('vanished sweep recognizes backslash cloud cache paths and sweeps only vanished mirrors', async () => {
  const encoder = new TextEncoder();
  const store = new Map();
  const snapshot = {
    app: 'readerZen',
    formatVersion: 1,
    deviceId: 'other-dev',
    createdAt: 200,
    files: [
      { objectID: 'keep-id', displayName: 'keep.txt', fileType: 'txt', fileSize: '123', progress: '50', updatedAt: 200, isRemove: 0 },
    ],
    tombstones: [],
  };
  const digest = WebDavClient.computeSnapshotDigest(JsonCodec.parse(JSON.stringify(snapshot)));
  const manifest = {
    dataPath: 'snapshots/20270101-000000-000-abcdef/readerzen.json',
    dataSha256: digest.sha256,
    dataSize: digest.size,
    books: [],
  };
  store.set('manifest.json', JSON.stringify(manifest));
  store.set('snapshots/20270101-000000-000-abcdef/readerzen.json', JSON.stringify(snapshot));

  const transport = {
    async send(spec) {
      const rel = spec.url.split('/dav/EasyRead/')[1] || '';
      const h = {};
      for (const k of Object.keys(spec.headers || {})) h[k.toLowerCase()] = spec.headers[k];
      if (spec.method === 'GET') {
        if (!store.has(rel)) return { status: 404, bytes: new Uint8Array(0), headers: h };
        return { status: 200, bytes: encoder.encode(store.get(rel)), headers: { ...h, etag: '"m1"' } };
      }
      if (spec.method === 'MKCOL') return { status: 201, bytes: new Uint8Array(0), headers: h };
      if (spec.method === 'PROPFIND') return { status: 207, bytes: encoder.encode('<d:multistatus xmlns:d="DAV:"/>'), headers: h };
      if (spec.method === 'PUT') {
        store.set(rel, spec.bodyText || '');
        return { status: 201, bytes: new Uint8Array(0), headers: { ...h, etag: '"m2"' } };
      }
      if (spec.method === 'DELETE') {
        store.delete(rel);
        return { status: 204, bytes: new Uint8Array(0), headers: h };
      }
      return { status: 404, bytes: new Uint8Array(0), headers: h };
    },
  };

  const shelf = [
    { id: 'keep', title: 'keep', author: '', format: 'TXT', path: KEEP_PATH,
      progress: 0.5, textProgress: 0.5, progressUpdatedAt: 200, addedAt: 1, size: 123, pageCount: 0,
      objectID: 'keep-id', zenProgress: -1 },
    { id: 'gone', title: 'gone', author: '', format: 'TXT', path: GONE_PATH,
      progress: 0.2, textProgress: 0.2, progressUpdatedAt: 100, addedAt: 1, size: 123, pageCount: 0,
      objectID: 'gone-id', zenProgress: -1 },
    { id: 'outside', title: 'outside', author: '', format: 'TXT', path: OUTSIDE_PATH,
      progress: 0, textProgress: 0, progressUpdatedAt: 0, addedAt: 500, size: 123, pageCount: 0,
      objectID: '', zenProgress: -1 },
  ];
  const removed = [];
  const host = {
    transport: () => transport,
    namespace: () => 'easyread',
    userAgent: () => 'test',
    server: () => 'https://dav.example.com/dav',
    username: () => 'u',
    password: () => 'p',
    deviceId: () => 'dev-local',
    setDeviceId() {},
    saveSyncSettings() {},
    markSyncDone() {},
    cloudShelf: () => shelf.slice(),
    findByPath: () => null,
    createBook: () => ({ id: 'new-book' }),
    addBook: (b) => { shelf.push(b); },
    removeFromShelf: (b) => {
      removed.push(b.id);
      const i = shelf.indexOf(b);
      if (i >= 0) shelf.splice(i, 1);
    },
    applyCloudPosition() {},
    flushLibrary() {},
    makeBookId: () => 'made-id',
    objectIdOf: (b) => b.objectID || '',
    setObjectIdOf: (b, v) => { b.objectID = v; },
    shownPercentOf: (b) => b.zenProgress ?? -1,
    setShownPercentOf: (b, v) => { b.zenProgress = v; },
    pdfPageCountOf: () => 0,
    textModelOf: () => null,
    fileExists: (p) => p === KEEP_PATH || p === GONE_PATH,
    fileSize: () => 123,
    cloudBooksDir: () => CLOUD_DIR + BS,
    sha256File: async () => '0'.repeat(64),
    yieldUi: async () => {},
  };
  const engine = new ZenSyncEngine(host);
  await engine.sync('sync', null);

  assert.ok(removed.includes('gone'), 'vanished mirror with backslash path should be removed: ' + JSON.stringify(removed));
  assert.ok(!removed.includes('keep'), 'surviving mirror must not be removed');
  assert.ok(!removed.includes('outside'), 'book outside cloudBooksDir must never be swept');
});

/**
 * Manual "clean leftover cloud files" on Android.
 *
 * The rule itself lives in packages/core (ZenSyncEngine.cleanupOrphanBlobs);
 * this suite checks that the Android service wires it up, refuses to run it
 * while a sync is in flight, and leaves files that live entries still use.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { utf8Encode } from 'easyread_core';

const { ZenSyncService } = await import('../web/src/services/ZenSyncService.ts');

const SNAPSHOT_NAME = '20260101-000000-000-abcdef';
const SNAPSHOT_PATH = 'snapshots/' + SNAPSHOT_NAME + '/readerzen.json';

/** A snapshot with one orphan file, one shared file and one live file. */
function snapshotBody() {
  return JSON.stringify({
    version: 1,
    createdAt: 1767225600000,
    files: [
      {
        objectID: 'oid-live',
        displayName: 'Live Book',
        fileType: 'EPUB',
        fileSize: 100,
        isRemove: 0,
        extraJSON: JSON.stringify({ webdav: { path: 'objects/books/live.epub' } })
      },
      {
        objectID: 'oid-gone',
        displayName: 'Gone Book',
        fileType: 'EPUB',
        fileSize: 100,
        isRemove: 1,
        extraJSON: JSON.stringify({ webdav: { path: 'objects/books/gone.epub' } })
      },
      {
        objectID: 'oid-shared-gone',
        displayName: 'Shared Book',
        fileType: 'EPUB',
        fileSize: 100,
        isRemove: 1,
        extraJSON: JSON.stringify({ webdav: { path: 'objects/books/shared.epub' } })
      },
      {
        objectID: 'oid-shared-live',
        displayName: 'Shared Book Again',
        fileType: 'EPUB',
        fileSize: 100,
        isRemove: 0,
        extraJSON: JSON.stringify({ webdav: { path: 'objects/books/shared.epub' } })
      }
    ]
  });
}

/** A WebDAV server that only knows about the snapshot above. */
class FakeDavServer {
  constructor() {
    this.requests = [];
    this.deleted = [];
    this.hang = false;
  }

  async send(spec) {
    this.requests.push({ method: spec.method, url: spec.url });
    if (this.hang) {
      return new Promise(() => {});
    }
    if (spec.method === 'MKCOL') {
      return { status: 201, bytes: new Uint8Array(0), headers: {} };
    }
    if (spec.method === 'GET') {
      if (spec.url.endsWith('/manifest.json')) {
        return {
          status: 200,
          bytes: utf8Encode(JSON.stringify({ dataPath: SNAPSHOT_PATH })),
          headers: {}
        };
      }
      if (spec.url.endsWith('/' + SNAPSHOT_PATH)) {
        return { status: 200, bytes: utf8Encode(snapshotBody()), headers: {} };
      }
      return { status: 404, bytes: new Uint8Array(0), headers: {} };
    }
    if (spec.method === 'DELETE') {
      this.deleted.push(spec.url);
      return { status: 204, bytes: new Uint8Array(0), headers: {} };
    }
    return { status: 404, bytes: new Uint8Array(0), headers: {} };
  }
}

function fakeHost(server) {
  return {
    transport: () => server,
    namespace: () => 'easyread',
    userAgent: () => 'EasyRead-Android/1.0',
    server: () => 'https://dav.example.com/dav/',
    username: () => 'user@example.com',
    password: () => 'app-password',
    deviceId: () => 'device-1',
    setDeviceId: () => {},
    saveSyncSettings: () => {},
    markSyncDone: () => {},
    cloudShelf: () => [],
    findByPath: () => null,
    createBook: () => ({}),
    addBook: () => {},
    removeFromShelf: () => {},
    applyCloudPosition: () => {},
    flushLibrary: () => {},
    makeBookId: () => 'book-1',
    objectIdOf: () => '',
    setObjectIdOf: () => {},
    shownPercentOf: () => 0,
    setShownPercentOf: () => {},
    pdfPageCountOf: () => 0,
    pageCountOfFile: () => Promise.resolve(0),
    textModelOf: () => null,
    fileExists: () => false,
    fileSize: () => 0,
    cloudBooksDir: () => '/tmp/cloud',
    sha256File: () => Promise.resolve(''),
    yieldUi: () => Promise.resolve(),
    clearTransports: () => {},
    cancelTransports: () => {}
  };
}

test('cleanupOrphans deletes only files that deleted entries still reference', async () => {
  const server = new FakeDavServer();
  const service = new ZenSyncService(fakeHost(server));

  const removed = await service.cleanupOrphans();

  assert.equal(removed, 1, 'only the orphan of the deleted book is removed');
  assert.equal(server.deleted.length, 1);
  assert.ok(server.deleted[0].endsWith('/objects/books/gone.epub'),
    'the deleted book file is the one deleted');
  assert.ok(!server.deleted.some((url) => url.endsWith('/objects/books/live.epub')),
    'a live book file must never be deleted');
  assert.ok(!server.deleted.some((url) => url.endsWith('/objects/books/shared.epub')),
    'a file a live entry still uses must never be deleted');
});

test('cleanupOrphans refuses to run while a sync is in flight', async () => {
  const server = new FakeDavServer();
  server.hang = true;
  const service = new ZenSyncService(fakeHost(server));

  const running = service.sync([], 'both', null);
  running.catch(() => {});

  await assert.rejects(() => service.cleanupOrphans(), /正在同步中/);
});

'use strict';

/**
 * The Windows client and the shared kernel must agree on the formats that go
 * to the cloud.
 *
 * A format only one client syncs splits the library between the devices:
 * the book appears on the phone and never on the desktop, and the desktop
 * claims it synced when it did not. The list therefore lives in the kernel
 * (packages/core) and the Windows client reads it from there.
 *
 * Run only this suite with: node tools/sync-formats-test.js
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-sync-formats-'));

const books = require('../electron/books');
const core = require('../electron/shared-core.cjs');
const { WindowsSyncHost } = require('../electron/core-sync-host');

/** The formats the four clients sync, as the protocol fixture lists them. */
const EXPECTED = [
  'txt', 'epub', 'pdf', 'mobi', 'azw', 'azw3',
  'fb2', 'cbz', 'rtf', 'docx', 'md', 'markdown',
];

function main() {
  const syncable = core.BookFormats.SYNCABLE_EXTENSIONS;
  assert.ok(Array.isArray(syncable), 'the kernel exports a list of syncable formats');
  assert.deepStrictEqual(
    [...syncable].sort(),
    [...EXPECTED].sort(),
    'the kernel syncs exactly the formats the protocol fixture lists'
  );

  // The Windows client reads the list from the kernel instead of keeping a
  // copy of its own.
  assert.deepStrictEqual(
    [...books.SUPPORTED].sort(),
    [...syncable].sort(),
    'the formats the Windows client reads are the formats the kernel syncs'
  );
  assert.ok(!('isPhoneSyncable' in books), 'books.js no longer keeps its own syncable list');
  assert.ok(
    !('PHONE_SYNCABLE' in require('../electron/core-sync-host')),
    'core-sync-host.js no longer keeps its own syncable list'
  );

  // The shelf filter the sync run uses is the kernel's filter.
  const host = new WindowsSyncHost({ settings: {} });
  for (const extension of EXPECTED) {
    assert.ok(
      host.isShelfBook({ format: extension.toUpperCase(), path: `/books/book.${extension}` }),
      `${extension} belongs to the cloud shelf`
    );
  }
  for (const extension of ['chm', 'djvu', 'exe', 'mobi9']) {
    assert.ok(
      !host.isShelfBook({ format: extension.toUpperCase(), path: `/books/book.${extension}` }),
      `${extension} stays local`
    );
  }
  // A book the cloud knows is always part of the shelf, whatever its format.
  assert.ok(
    host.isShelfBook({ source: 'webdav', format: 'CHM', path: '/books/book.chm' }),
    'a book downloaded from the cloud stays on the cloud shelf'
  );

  console.log(`✓ sync formats OK (${EXPECTED.length} formats, one source of truth)`);
}

try {
  main();
} catch (error) {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
}

'use strict';

/**
 * Shelf merge rules.
 *
 * Scanning a folder must never drop books that were imported from somewhere
 * else (Downloads, a USB stick, "Open with"), but it must still forget records
 * whose file disappeared from the scanned folder.
 *
 * Run: node tools/scan-test.js
 */

const path = require('path');
const { mergeScan } = require('../electron/library-scan');

let failures = 0;
let checks = 0;

function check(name, ok, detail) {
  checks++;
  if (ok) {
    console.log('  ✓ ' + name);
  } else {
    failures++;
    console.log('  ✗ ' + name + (detail ? '  → ' + detail : ''));
  }
}

function book(filePath, extra) {
  return Object.assign(
    {
      id: 'id_' + path.basename(filePath),
      path: filePath,
      title: path.basename(filePath, path.extname(filePath)),
      format: 'EPUB',
      progress: 0,
      addedAt: 1,
      source: 'folder',
    },
    extra || {}
  );
}

function createBook(resolved, format) {
  return book(resolved, { id: 'new_' + path.basename(resolved), format, addedAt: 2 });
}

const LIB = 'D:\\Books';
const files = (...names) => names.map((name) => ({ path: path.join(LIB, name), format: 'EPUB' }));

// 1. A plain rescan keeps positions and ids.
{
  const existing = [book(path.join(LIB, 'a.epub'), { id: 'keep-a', progress: 0.42 })];
  const result = mergeScan({ existing, dir: LIB, found: files('a.epub'), createBook });
  check('rescan keeps the existing record', result.books.length === 1 && result.books[0].id === 'keep-a');
  check('rescan keeps the reading position', result.books[0].progress === 0.42);
  check('rescan reports nothing removed', result.removed === 0);
}

// 2. A new file in the folder is added.
{
  const existing = [book(path.join(LIB, 'a.epub'))];
  const result = mergeScan({ existing, dir: LIB, found: files('a.epub', 'b.epub'), createBook });
  check('new file is added', result.books.length === 2);
  check('new file gets a fresh id', result.books.some((item) => item.id === 'new_b.epub'));
}

// 3. A record whose file vanished from the folder is dropped.
{
  const existing = [book(path.join(LIB, 'gone.epub'))];
  const result = mergeScan({ existing, dir: LIB, found: [], createBook });
  check('missing file is dropped', result.books.length === 0);
  check('missing file is counted as removed', result.removed === 1);
}

// 4. A book imported from outside the folder survives the scan (the bug).
{
  const existing = [
    book(path.join(LIB, 'a.epub')),
    book('C:\\Users\\me\\Downloads\\imported.epub', { id: 'outside' }),
  ];
  const result = mergeScan({ existing, dir: LIB, found: files('a.epub'), createBook });
  check('outside import survives', result.books.length === 2);
  check('outside import keeps its record', result.books.some((item) => item.id === 'outside'));
  check('outside import is not counted as removed', result.removed === 0);
}

// 5. WebDAV records are never touched.
{
  const existing = [
    book(path.join(LIB, 'a.epub')),
    book('C:\\Cloud\\cloudbook.epub', { id: 'cloud', source: 'webdav' }),
  ];
  const result = mergeScan({ existing, dir: LIB, found: files('a.epub'), createBook });
  check('webdav record survives', result.books.some((item) => item.id === 'cloud'));
}

// 6. A sibling folder with a common prefix is not treated as "inside".
{
  const existing = [book('D:\\Bookshelf\\other.epub', { id: 'sibling' })];
  const result = mergeScan({ existing, dir: LIB, found: [], createBook });
  check('prefix-sibling folder is not swept', result.books.some((item) => item.id === 'sibling'));
}

// 7. Duplicate entries in the scan result are collapsed.
{
  const result = mergeScan({
    existing: [],
    dir: LIB,
    found: [...files('a.epub'), ...files('a.epub')],
    createBook,
  });
  check('duplicate scan entries collapse', result.books.length === 1, String(result.books.length));
}

console.log('\n' + (failures ? '✗ ' + failures + ' failures' : '✓ shelf merge OK') + ' (' + checks + ' checks)');
process.exit(failures ? 1 : 0);

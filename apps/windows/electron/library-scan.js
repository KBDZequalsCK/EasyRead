'use strict';

const path = require('path');

/**
 * Merge a folder scan into the shelf records.
 *
 * Rules:
 *  - a file found in the folder is added once, keeping the existing record
 *    (and therefore its reading position and id);
 *  - a record that used to live in *this folder* but whose file is gone is
 *    dropped, which is what "扫描" is for;
 *  - a record that lives outside this folder (imported from Downloads, a USB
 *    stick, or an "Open with" launch) is kept, because this scan says nothing
 *    about it;
 *  - WebDAV records are never touched here.
 *
 * Kept separate from main.js so the data-safety rules can be tested.
 */
function mergeScan(options) {
  const existing = options.existing || [];
  const dir = options.dir;
  const found = options.found || [];
  const createBook = options.createBook;

  const known = new Map();
  for (const book of existing) {
    if (book.source !== 'webdav') known.set(path.resolve(book.path), book);
  }

  const next = [];
  const seen = new Set();
  for (const file of found) {
    const resolved = path.resolve(file.path);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    const previous = known.get(resolved);
    if (previous) {
      previous.format = file.format;
      next.push(previous);
      known.delete(resolved);
    } else {
      next.push(createBook(resolved, file.format));
    }
  }

  const folderPrefix = path.resolve(dir) + path.sep;
  const outside = [];
  for (const book of existing) {
    if (book.source === 'webdav') continue;
    const resolved = path.resolve(book.path);
    if (seen.has(resolved)) continue;
    if (!resolved.startsWith(folderPrefix)) outside.push(book);
  }

  // Only records that belonged to this folder count as removed; the leftovers
  // in `known` also include books imported from elsewhere.
  let removed = 0;
  for (const resolved of known.keys()) {
    if (resolved.startsWith(folderPrefix)) removed++;
  }

  const webdav = existing.filter((book) => book.source === 'webdav');
  return { books: next.concat(outside, webdav), removed };
}

module.exports = { mergeScan };

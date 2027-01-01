'use strict';

/**
 * Page counting for PDF files.
 *
 * The Windows client renders PDFs with the bundled pdf.js viewer, but the
 * sync kernel needs the page count before the book is ever opened: the
 * `readPage` a phone published only means something when the page count is
 * known. The count is therefore derived from the file itself and written into
 * the prepared book's `meta.json`, so a later sync can read it back without
 * touching the PDF again.
 *
 * The counting is a heuristic on purpose — a PDF is a byte stream, not a
 * document model — but it follows the same rules the file format defines:
 * a page is an indirect object whose type is `/Page`, and the page tree
 * carries the authoritative total in `/Count`.
 */

const fs = require('fs');
const zlib = require('zlib');

/** The largest PDF the counter reads into memory. */
const MAX_PDF_BYTES = 128 * 1024 * 1024;

/** `/Type /Page` — the page object marker. `/Pages` is the tree node. */
const PAGE_MARKER = /\/Type[\s]*\/Page(?![A-Za-z0-9])/g;
/** The page tree node, which carries the total in `/Count`. */
const PAGES_TREE_MARKER = /\/Type[\s]*\/Pages(?![A-Za-z0-9])[\s\S]{0,600}?\/Count[\s]+(\d+)/g;

/** How many page objects the bytes contain. */
function countPageMarkers(buffer) {
  const text = buffer.toString('latin1');
  PAGE_MARKER.lastIndex = 0;
  let count = 0;
  while (PAGE_MARKER.exec(text) !== null) count += 1;
  return count;
}

/**
 * The page count the page tree reports.
 *
 * The tree node of the root carries the total number of pages; a nested tree
 * node carries the number of pages below it, so the largest count is the
 * book's total.
 */
function countFromPageTree(buffer) {
  const text = buffer.toString('latin1');
  PAGES_TREE_MARKER.lastIndex = 0;
  let count = 0;
  let match = PAGES_TREE_MARKER.exec(text);
  while (match !== null) {
    const value = Number(match[1]);
    if (Number.isFinite(value) && value > count) count = value;
    match = PAGES_TREE_MARKER.exec(text);
  }
  return count;
}

/**
 * The contents of every object stream in the file.
 *
 * A modern PDF keeps its page objects inside compressed object streams, so
 * the markers are invisible in the raw bytes. Inflating them is the only way
 * to count those pages.
 */
function inflateObjectStreams(buffer) {
  const chunks = [];
  const marker = Buffer.from('/ObjStm', 'latin1');
  const streamKeyword = Buffer.from('stream', 'latin1');
  const endKeyword = Buffer.from('endstream', 'latin1');
  let index = buffer.indexOf(marker);
  while (index >= 0) {
    const streamAt = buffer.indexOf(streamKeyword, index);
    if (streamAt < 0) break;
    let dataStart = streamAt + streamKeyword.length;
    if (buffer[dataStart] === 0x0d) dataStart += 1;
    if (buffer[dataStart] === 0x0a) dataStart += 1;
    const endAt = buffer.indexOf(endKeyword, dataStart);
    if (endAt < 0) break;
    try {
      chunks.push(zlib.inflateSync(buffer.subarray(dataStart, endAt)));
    } catch (error) {
      /* not a flate stream, or the data does not start where it should */
    }
    index = buffer.indexOf(marker, endAt);
  }
  return chunks;
}

/**
 * The number of pages in a PDF, or 0 when it cannot be determined.
 *
 * The order matters: plain page objects are counted first, then the page
 * tree, then the page objects that only exist inside object streams.
 */
function pdfPageCountFromBuffer(buffer) {
  if (!buffer || buffer.length === 0) return 0;
  const plain = countPageMarkers(buffer);
  if (plain > 0) return plain;
  const tree = countFromPageTree(buffer);
  if (tree > 0) return tree;
  let inflated = 0;
  for (const chunk of inflateObjectStreams(buffer)) {
    inflated += countPageMarkers(chunk);
  }
  return inflated;
}

/** The number of pages in a PDF file, or 0 when it cannot be determined. */
function pdfPageCount(filePath) {
  let stat = null;
  try {
    stat = fs.statSync(filePath);
  } catch (error) {
    return 0;
  }
  if (!stat.isFile() || stat.size === 0 || stat.size > MAX_PDF_BYTES) return 0;
  let buffer = null;
  try {
    buffer = fs.readFileSync(filePath);
  } catch (error) {
    return 0;
  }
  return pdfPageCountFromBuffer(buffer);
}

module.exports = {
  pdfPageCount,
  pdfPageCountFromBuffer,
  countPageMarkers,
  countFromPageTree,
};

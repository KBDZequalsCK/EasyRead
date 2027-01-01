'use strict';

/**
 * The page count of a PDF.
 *
 * The sync kernel publishes the page a reader is on (`readPage`), and that
 * page only means something when the client knows how many pages the book
 * has. The Windows client therefore counts the pages of the file itself and
 * keeps the number in the prepared book's `meta.json`, so a book the user
 * never opened still reports the right count.
 *
 * Run only this suite with: node tools/pdf-pages-test.js
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

process.env.APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-pdf-pages-'));

const books = require('../electron/books');
const { pdfPageCount, pdfPageCountFromBuffer } = require('../electron/formats/pdf-pages');
const { WindowsSyncHost } = require('../electron/core-sync-host');

/** A PDF whose page objects are written out in the clear. */
function plainPdf(pageCount) {
  const objects = [];
  const kids = [];
  for (let index = 0; index < pageCount; index++) {
    kids.push(`${3 + index} 0 R`);
  }
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pageCount} >>`);
  for (let index = 0; index < pageCount; index++) {
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>');
  }
  let body = '%PDF-1.4\n';
  objects.forEach((text, index) => {
    body += `${index + 1} 0 obj\n${text}\nendobj\n`;
  });
  body += 'trailer\n<< /Root 1 0 R >>\n%%EOF\n';
  return Buffer.from(body, 'latin1');
}

/** A PDF whose page objects live inside a compressed object stream. */
function objectStreamPdf(pageCount) {
  const bodies = [];
  for (let index = 0; index < pageCount; index++) {
    bodies.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>`);
  }
  let header = '';
  let offset = 0;
  bodies.forEach((text, index) => {
    header += `${3 + index} ${offset} `;
    offset += text.length + 1;
  });
  const data = header + bodies.join('\n');
  const compressed = zlib.deflateSync(Buffer.from(data, 'latin1'));
  let body = '%PDF-1.7\n';
  body += '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  body += '2 0 obj\n<< /Type /ObjStm /N ' + bodies.length + ' /First ' + header.length +
    ' /Length ' + compressed.length + ' >>\nstream\n';
  body += compressed.toString('latin1');
  body += '\nendstream\nendobj\n';
  body += 'trailer\n<< /Root 1 0 R >>\n%%EOF\n';
  return Buffer.from(body, 'latin1');
}

async function main() {
  const work = process.env.APPDATA;

  // The counter itself.
  assert.strictEqual(pdfPageCountFromBuffer(plainPdf(1)), 1);
  assert.strictEqual(pdfPageCountFromBuffer(plainPdf(7)), 7);
  assert.strictEqual(pdfPageCountFromBuffer(objectStreamPdf(4)), 4);
  assert.strictEqual(pdfPageCountFromBuffer(objectStreamPdf(12)), 12);
  assert.strictEqual(pdfPageCountFromBuffer(Buffer.alloc(0)), 0);

  // A file on disk.
  const pdfPath = path.join(work, 'sample.pdf');
  fs.writeFileSync(pdfPath, plainPdf(9));
  assert.strictEqual(pdfPageCount(pdfPath), 9);
  assert.strictEqual(pdfPageCount(path.join(work, 'missing.pdf')), 0);

  // The prepared book keeps the count in its meta.json.
  const prepared = await books.prepare(pdfPath, {});
  assert.strictEqual(prepared.kind, 'pdf');
  assert.strictEqual(prepared.pageCount, 9, 'prepare reports the page count');
  const metaPath = path.join(books.cacheRoot(), prepared.key, 'meta.json');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  assert.strictEqual(meta.pageCount, 9, 'meta.json keeps the page count');

  // A PDF the user never opened still reports its pages to the kernel.
  const host = new WindowsSyncHost({ settings: {} });
  assert.strictEqual(await host.pageCountOfFile(pdfPath, 'PDF'), 9);
  assert.strictEqual(await host.pageCountOfFile(path.join(work, 'missing.pdf'), 'PDF'), 0);
  assert.strictEqual(await host.pageCountOfFile(pdfPath, 'TXT'), 0, 'a text book has no pages');

  // A comic is counted from the images in its zip; a text book has none.
  assert.strictEqual(await host.pageCountOfFile(pdfPath, 'CBZ'), 0);

  console.log('✓ PDF page count OK (plain pages, object streams, meta.json)');
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});

'use strict';

/**
 * Verifies books.prepare writes model.json from its sanitized DOM and
 * textModelFor serves it without re-parsing DOM or doing sync whole-file IO.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-text-model-'));

const books = require('../electron/books');
const core = require('../electron/text-model-core');
const { textModelFor, _test } = require('../electron/text-model');

async function main() {
  const work = process.env.APPDATA;
  const txtPath = path.join(work, 'model-sample.txt');
  const head0 = '第一章 起始';
  const head1 = '第二章 深入';
  const body0 = '这是第一章的正文，包含足够长度的段落。'.repeat(40);
  const body1 = '这是第二章的正文，内容更短一些。'.repeat(10);
  fs.writeFileSync(txtPath, `${head0}\n${body0}\n\n${head1}\n${body1}\n`, 'utf8');

  const prepared = await books.prepare(txtPath, {});
  assert.strictEqual(prepared.kind, 'text');
  const outDir = path.join(books.cacheRoot(), prepared.key);
  const modelPath = path.join(outDir, 'model.json');
  assert.ok(fs.existsSync(modelPath), 'model.json written by books.prepare');
  const stored = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
  assert.strictEqual(stored.version, books.MODEL_VERSION);
  assert.strictEqual(stored.cacheVersion, books.CACHE_VERSION);
  assert.strictEqual(stored.key, prepared.key);

  const book = { path: txtPath, format: 'TXT' };
  _test.clearCache();
  const originalParser = core.modelFromPageHTML;
  let parserCalls = 0;
  core.modelFromPageHTML = async (...args) => {
    parserCalls++;
    return originalParser(...args);
  };
  try {
    const model = await textModelFor(book);
    assert.ok(model && model.chapters.length >= 2 && model.totalLength > 0);
    assert.deepStrictEqual(model, { chapters: stored.chapters, totalLength: stored.totalLength });
    assert.strictEqual(parserCalls, 0, 'warm prepare model.json path never invokes DOM parser');

    // Compare with full index.html DOM extraction: they must be identical.
    const indexHtml = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    const fullDomModel = await originalParser(indexHtml, prepared.chapters);
    assert.deepStrictEqual(model, fullDomModel, 'model.json matches full-shell DOM model');

    // Second call after memory-cache clear: no DOM parse and no sync fs IO at all.
    _test.clearCache();
    const syncRead = fs.readFileSync;
    const syncStat = fs.statSync;
    let syncReadCalls = 0;
    let syncStatCalls = 0;
    fs.readFileSync = function (...args) {
      syncReadCalls++;
      return syncRead.apply(this, args);
    };
    fs.statSync = function (...args) {
      syncStatCalls++;
      return syncStat.apply(this, args);
    };
    let second;
    try {
      second = await textModelFor(book);
    } finally {
      fs.readFileSync = syncRead;
      fs.statSync = syncStat;
    }
    assert.deepStrictEqual(second, model);
    assert.strictEqual(parserCalls, 0, 'second textModelFor still avoids DOM parser');
    assert.strictEqual(syncReadCalls, 0, 'hot textModelFor performs no readFileSync');
    assert.strictEqual(syncStatCalls, 0, 'hot textModelFor performs no statSync');

    // Corrupt model.json: self-heals via one fallback build and rewrites model.json.
    _test.clearCache();
    fs.writeFileSync(modelPath, '{not-json', 'utf8');
    const healed = await textModelFor(book);
    assert.deepStrictEqual(healed, model, 'corrupt model.json falls back to equivalent model');
    assert.strictEqual(parserCalls, 1, 'corrupt fallback parsed DOM once');
    const rewritten = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
    assert.strictEqual(rewritten.key, prepared.key, 'fallback writes repaired model.json');

    // Stale version model.json is also rebuilt and healed.
    _test.clearCache();
    fs.writeFileSync(modelPath, JSON.stringify(Object.assign({}, stored, { version: 99999 })), 'utf8');
    const staleHealed = await textModelFor(book);
    assert.deepStrictEqual(staleHealed, model);
    assert.strictEqual(parserCalls, 2, 'stale version model.json rebuilt once');
    assert.strictEqual(JSON.parse(fs.readFileSync(modelPath, 'utf8')).version, books.MODEL_VERSION);

    // After healing, subsequent calls read model.json without touching parser.
    _test.clearCache();
    core.modelFromPageHTML = async () => {
      throw new Error('DOM parser must not run for healed model.json');
    };
    assert.deepStrictEqual(await textModelFor(book), model);

    // Non-text formats return null and never produce a text model.
    const pdfPath = path.join(work, 'tiny.pdf');
    fs.writeFileSync(pdfPath, '%PDF-1.4\n%%EOF\n', 'utf8');
    assert.strictEqual(await textModelFor({ path: pdfPath, format: 'PDF' }), null);
  } finally {
    core.modelFromPageHTML = originalParser;
  }

  console.log('text model tests OK (model.json prebuilt, zero hot-path sync IO/DOM parse, self-healing fallback)');
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});

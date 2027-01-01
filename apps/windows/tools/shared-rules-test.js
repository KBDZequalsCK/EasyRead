'use strict';

/**
 * Proves the vendored CJS rules (required via electron/*-rules.js shells) are
 * behaviourally identical to packages/spec/*.mjs on random inputs, not merely
 * textually generated from them.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

function findSpecDir() {
  let dir = __dirname;
  for (let i = 0; i < 6; i++) {
    const candidate = path.join(dir, 'packages', 'spec');
    if (fs.existsSync(path.join(candidate, 'position-rule.mjs'))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('packages/spec not found');
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function main() {
  const specDir = findSpecDir();
  const specPosition = await import(pathToFileURL(path.join(specDir, 'position-rule.mjs')).href);
  const specTombstone = await import(pathToFileURL(path.join(specDir, 'tombstone-rule.mjs')).href);
  const position = require('./shared-rules/position-rules');
  const tombstone = require('./shared-rules/tombstone-rules');

  const legacyPositionKeys = [
    'locate',
    'locateByText',
    'progressFromPercent',
    'positionPayload',
    'remotePosition',
    'zenPercent',
    'percentString',
  ];
  for (const key of legacyPositionKeys) {
    assert.strictEqual(typeof position[key], 'function', `position-rules missing ${key}`);
  }
  assert.deepStrictEqual(Object.keys(position).sort(), Object.keys(specPosition).sort(), 'position export keys');
  assert.deepStrictEqual(Object.keys(tombstone).sort(), Object.keys(specTombstone).sort(), 'tombstone export keys');

  const rand = mulberry32(0x5eed1234);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const snippets = ['', '第一章', '第二段 内容', 'alpha beta', '  空白  折叠 ', '句子片段 xyz', '重复文字'];
  let modelCounter = 0;

  for (let iteration = 0; iteration < 500; iteration++) {
    const chapterCount = Math.floor(rand() * 5);
    let cursor = 0;
    const chapters = [];
    for (let c = 0; c < chapterCount; c++) {
      const len = Math.floor(rand() * 120);
      const text = Array.from({ length: Math.max(1, Math.ceil(len / 6)) }, () => pick(snippets)).join(' ').slice(0, len);
      chapters.push({ text, start: cursor, length: text.length });
      cursor += text.length;
    }
    const model = rand() < 0.08 ? null : { chapters, totalLength: cursor };
    modelCounter++;

    const progress = pick([rand(), rand() * 1.4 - 0.2, 0, 1, -0, 0.333333, NaN]);
    assert.deepStrictEqual(position.locate(progress, model), specPosition.locate(progress, model), 'locate');
    const readText = pick(snippets);
    const near = pick([rand(), 0, 1, -1]);
    assert.deepStrictEqual(position.locateByText(readText, near, model), specPosition.locateByText(readText, near, model), 'locateByText');
    const pct = pick([rand() * 100, rand() * 140 - 20, 0, 100]);
    const neighbor = rand() < 0.5;
    assert.deepStrictEqual(
      position.progressFromPercent(pct, readText, neighbor, model),
      specPosition.progressFromPercent(pct, readText, neighbor, model),
      'progressFromPercent'
    );

    const format = pick(['TXT', 'EPUB', 'PDF', 'MOBI', 'AZW3']);
    const input = {
      format,
      pageCount: Math.floor(rand() * 20),
      progress: rand(),
      locatorText: rand() < 0.5 ? readText : '',
      locatorProgress: rand(),
      shownPercent: pick([-1, rand() * 100]),
    };
    assert.deepStrictEqual(position.positionPayload(input, model), specPosition.positionPayload(input, model), 'positionPayload');
    const entry = { progress: pick([pct, String(pct), 'abc', -1]), readPage: Math.floor(rand() * 30) - 2, readText };
    const zen = pick([rand() * 100, -1, '25']);
    assert.deepStrictEqual(
      position.remotePosition(format, input.pageCount, entry, zen === -1 ? -1 : Number(zen), model),
      specPosition.remotePosition(format, input.pageCount, entry, zen === -1 ? -1 : Number(zen), model),
      'remotePosition'
    );
    assert.deepStrictEqual(position.zenPercent(entry), specPosition.zenPercent(entry), 'zenPercent');
    assert.deepStrictEqual(position.percentString(pct), specPosition.percentString(pct), 'percentString');

    const randomList = (count) =>
      Array.from({ length: count }, () => {
        const kind = rand();
        if (kind < 0.55) {
          return {
            entity: pick(['file', 'File', 'bookmark']),
            objectID: pick(['a', 'b', ' c ', '', 'd']),
            deletedAt: pick([0, 100, 200, 50, -1, '300', 'bad']),
          };
        }
        return { entity: 'bookmark', objectID: 'bm-' + Math.floor(rand() * 3), extra: 1 };
      });
    const lists = [randomList(Math.floor(rand() * 5)), randomList(Math.floor(rand() * 5)), null, undefined];

    const mapA = tombstone.collectTombstones(lists[0]);
    const mapB = specTombstone.collectTombstones(lists[0]);
    assert.deepStrictEqual(Object.assign({}, mapA), Object.assign({}, mapB), 'collectTombstones');
    for (const id of ['a', 'b', 'c', 'd', '']) {
      const entryUpdatedAt = pick([0, rand() * 400, 200]);
      assert.strictEqual(tombstone.isTombstoned(mapA, id, entryUpdatedAt), specTombstone.isTombstoned(mapB, id, entryUpdatedAt), 'isTombstoned ' + JSON.stringify({ mapA, mapB, id, entryUpdatedAt }));
    }
    assert.deepStrictEqual(tombstone.mergeTombstones(lists), specTombstone.mergeTombstones(lists), 'mergeTombstones');
  }

  // Dedicated non-aliased append check (fresh random inputs for both sides).
  for (let i = 0; i < 100; i++) {
    const list = [{ entity: 'file', objectID: 'a', deletedAt: 10 }, { entity: 'bookmark', objectID: 'x', deletedAt: 5 }];
    const id = pick(['a', 'b', ' new-id ']);
    const at = pick([0, 1234, -5, NaN]);
    assert.deepStrictEqual(tombstone.appendTombstone(list, id, at), specTombstone.appendTombstone(list, id, at), 'appendTombstone');
  }

  console.log(`shared rules equivalence OK (${modelCounter} random position cases, 100 append cases)`);
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});

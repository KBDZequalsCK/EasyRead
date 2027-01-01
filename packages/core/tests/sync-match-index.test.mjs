/**
 * The matching index has to return exactly what the plain scan returned.
 *
 * `SyncMatchIndex` narrows the candidates of a match with buckets, but the
 * result may not differ: same entry, same tie break, same "no match". This
 * suite keeps a copy of the previous, linear implementation and compares it
 * with the index on a large set of synthetic books and cloud entries.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { BookFormats, JsonCodec, JsonNode, SyncRules, ZenMatchBook } from 'easyread_core';
import { SyncMatchIndex } from '../src/main/ets/sync/SyncMatchIndex.ts';

/**
 * The previous implementation: walk every cloud entry, score it, keep the
 * best one. Copied verbatim from SyncRules.matchIndex.
 */
function referenceMatchIndex(book, files, localBytes) {
  const format = book.format.toLowerCase();
  const bookObjectID = book.objectID.trim();
  const candidates = [];
  for (let index = 0; index < files.length; index++) {
    const entry = files[index];
    const rawFormat = SyncRules.str(entry, 'fileType', '');
    const entryFormat = BookFormats.fromExtension(rawFormat).toLowerCase();
    if (entryFormat !== format) {
      continue;
    }
    const displayName = SyncRules.str(entry, 'displayName', '');
    const score = SyncRules.nameScore(book.title, displayName);
    const sizeMatches = SyncRules.remoteSizeMatches(entry, localBytes);
    const idMatches = bookObjectID.length > 0 &&
      SyncRules.str(entry, 'objectID', '').trim() === bookObjectID;
    if (score <= 0 && !idMatches) {
      continue;
    }
    let total = 10 + score;
    if (sizeMatches) {
      total += 25;
    }
    if (idMatches) {
      total += 100;
    }
    if (SyncRules.authorMatches(book.author, SyncRules.str(entry, 'author', ''))) {
      total += 8;
    }
    candidates.push({ index, score: total, removed: SyncRules.int(entry, 'isRemove', 0) !== 0,
      updatedAt: SyncRules.int(entry, 'updatedAt', 0) });
  }
  if (candidates.length === 0) {
    return -1;
  }
  let bestScore = 0;
  for (const candidate of candidates) {
    if (candidate.score > bestScore) {
      bestScore = candidate.score;
    }
  }
  if (bestScore < 30) {
    return -1;
  }
  let liveBest = null;
  let anyBest = null;
  for (const candidate of candidates) {
    if (candidate.score !== bestScore) {
      continue;
    }
    if (anyBest === null || candidate.updatedAt > anyBest.updatedAt) {
      anyBest = candidate;
    }
    if (!candidate.removed) {
      if (liveBest === null || candidate.updatedAt > liveBest.updatedAt) {
        liveBest = candidate;
      }
    }
  }
  if (liveBest !== null) {
    return liveBest.index;
  }
  return anyBest !== null ? anyBest.index : -1;
}

/** A deterministic pseudo random generator, so a failure can be reproduced. */
function lcg(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const WORDS = ['三体', '活着', 'Human ', 'A Tale of Two Cities', '心', 'ab', 'abc', 'abcd',
  'The Little Prince', '解忧杂货店', 'Dune', 'x', ' Sherlock Holmes ', '福尔摩斯探案全集'];

function pick(random, list) {
  return list[Math.floor(random() * list.length) % list.length];
}

function buildCorpus(seed, bookCount, entryCount) {
  const random = lcg(seed);
  const titles = [];
  for (let i = 0; i < bookCount; i++) {
    let title = pick(random, WORDS);
    if (random() < 0.4) {
      title = title + ' ' + pick(random, WORDS);
    }
    titles.push(title);
  }
  const entries = [];
  for (let i = 0; i < entryCount; i++) {
    let displayName = pick(random, WORDS);
    if (random() < 0.4) {
      displayName = displayName + ' ' + pick(random, WORDS);
    }
    const entry = {
      objectID: random() < 0.8 ? 'obj-' + i : '',
      displayName,
      author: random() < 0.5 ? pick(random, WORDS) : '',
      fileType: pick(random, ['epub', 'txt', 'pdf', 'cbz', 'md']),
      fileSize: String(random() < 0.5 ? 100 + Math.floor(random() * 10) : 200 + Math.floor(random() * 10)),
      isRemove: random() < 0.15 ? 1 : 0,
      updatedAt: 1000 + Math.floor(random() * 100),
    };
    entries.push(entry);
  }
  const books = titles.map((title, i) => ({
    title,
    author: random() < 0.5 ? pick(random, WORDS) : '',
    format: pick(random, ['EPUB', 'TXT', 'PDF', 'CBZ', 'MD']),
    objectID: random() < 0.7 ? 'obj-' + Math.floor(random() * entryCount) : '',
    bytes: random() < 0.5 ? 100 + Math.floor(random() * 10) : 200 + Math.floor(random() * 10),
  }));
  return { entries, books };
}

test('the match index returns exactly what the linear scan returned', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const corpus = buildCorpus(seed, 60, 140);
    const files = corpus.entries.map((entry) => JsonCodec.parse(JSON.stringify(entry)));
    const index = new SyncMatchIndex(files);
    for (const book of corpus.books) {
      const match = new ZenMatchBook(book.title, book.author, book.format, book.objectID);
      const expected = referenceMatchIndex(match, files, book.bytes);
      const actual = index.match(match, book.bytes);
      assert.equal(actual, expected,
        `seed ${seed}: "${book.title}" (${book.format}) matched ${actual}, expected ${expected}`);
    }
  }
});

test('the match index sees entries that are renamed while the index is alive', () => {
  const files = [
    JsonCodec.parse(JSON.stringify({ objectID: 'a', displayName: '旧名字', fileType: 'epub', fileSize: '10', updatedAt: 5 })),
    JsonCodec.parse(JSON.stringify({ objectID: 'b', displayName: '别的书', fileType: 'epub', fileSize: '10', updatedAt: 9 })),
  ];
  const index = new SyncMatchIndex(files);
  const book = new ZenMatchBook('旧名字', '', 'EPUB', '');
  assert.equal(index.match(book, 10), 0);

  // A push writes a new updatedAt on the entry; the tie break has to follow.
  files[1].set('updatedAt', JsonNode.number(50));
  files[0].set('updatedAt', JsonNode.number(50));
  const book2 = new ZenMatchBook('旧名字', '', 'EPUB', '');
  assert.equal(referenceMatchIndex(book2, files, 10), index.match(book2, 10),
    'the index follows a changed updatedAt like the linear scan does');
});

test('the match index keeps the hard identity match on a renamed book', () => {
  const files = [
    JsonCodec.parse(JSON.stringify({ objectID: 'kept', displayName: '完全不同的名字', fileType: 'epub', fileSize: '10', updatedAt: 5 })),
    JsonCodec.parse(JSON.stringify({ objectID: 'other', displayName: '原名', fileType: 'epub', fileSize: '10', updatedAt: 9 })),
  ];
  const index = new SyncMatchIndex(files);
  const book = new ZenMatchBook('原名', '', 'EPUB', 'kept');
  assert.equal(index.match(book, 10), referenceMatchIndex(book, files, 10));
  assert.equal(index.match(book, 10), 0, 'the objectID keeps the renamed book matched');
});

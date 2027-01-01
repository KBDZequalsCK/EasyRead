#!/usr/bin/env node
/**
 * Regenerates the position and tombstone golden vectors from the reference
 * implementations in position-rule.mjs and tombstone-rule.mjs.
 *
 * Never edit the `expect` fields of position-semantics.json or
 * tombstone-semantics.json by hand: change the inputs here (and, if the rule
 * itself changed, PROTOCOL.md and the reference implementations), then run
 *
 *   node packages/spec/build-vectors.mjs
 *
 * and run every client's vector tests against the result.
 */

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluatePositionCase } from './position-rule.mjs';
import { evaluateTombstoneCase } from './tombstone-rule.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, 'fixtures');

/** Same construction as HtmlText.buildTextModel: non-empty chapters back to back. */
function buildModel(chapterTexts) {
  const chapters = [];
  let cursor = 0;
  for (const text of chapterTexts) {
    if (!text.length) continue;
    chapters.push({ text, start: cursor, length: text.length });
    cursor += text.length;
  }
  return { chapters, totalLength: cursor };
}

const models = {
  threeChapters: buildModel([
    '第一章\n' + '山风拂过松林，雾气缓缓散开。'.repeat(10),
    '第二章\n' + '河边的灯火一盏一盏亮了起来。'.repeat(5),
    '第三章\n' + '夜色很深，只有远处的钟声还在回荡。'.repeat(4),
  ]),
  sixChapters: buildModel([
    '第0章 独有标记ALPHA0 ' + '内容甲'.repeat(20),
    '第1章 独有标记BRAVO1 ' + '内容乙'.repeat(15),
    '第2章 独有标记CHARLIE2 ' + '内容丙'.repeat(18),
    '第3章 独有标记DELTA3 ' + '内容丁'.repeat(12),
    '第4章 独有标记ECHO4 ' + '内容戊'.repeat(16),
    '第5章 独有标记FOXTROT5 ' + '内容己'.repeat(14),
  ]),
  anchors: buildModel([
    '序章\n' + '月光照在窗台上。\n'.repeat(6) + '结尾一行。\n',
    '第二章 深夜\n' + '月光照在窗台上。\n'.repeat(3) + '夜深了。\n',
  ]),
  messyWhitespace: buildModel([
    '开头段落。\n第一段  话\n\n第二句\u3000话，结尾。\n' + '填充内容。'.repeat(12),
    '下一章从这里开始。\n' + '更多正文。'.repeat(15),
  ]),
  empty: { chapters: [], totalLength: 0 },
};

const positionCases = [
  // ---- PDF payloads: progress is (readPage + 1) / pageCount * 100, readPage is exact.
  {
    description: 'PDF payload in the middle of a 200 page book',
    op: 'payload',
    input: { format: 'PDF', pageCount: 200, progress: 0.5 },
  },
  {
    description: 'PDF payload at the very first page reports readPage 0',
    op: 'payload',
    input: { format: 'PDF', pageCount: 200, progress: 0 },
  },
  {
    description: 'PDF payload at the very last page',
    op: 'payload',
    input: { format: 'PDF', pageCount: 200, progress: 1 },
  },
  {
    description: 'PDF payload clamps a local fraction above one',
    op: 'payload',
    input: { format: 'PDF', pageCount: 10, progress: 1.4 },
  },
  {
    description: 'PDF payload is null when pageCount is one',
    op: 'payload',
    input: { format: 'PDF', pageCount: 1, progress: 0.5 },
  },
  {
    description: 'PDF payload is null when pageCount is unknown',
    op: 'payload',
    input: { format: 'PDF', pageCount: 0, progress: 0.5 },
  },
  {
    description: 'PDF payload keeps the native percent even when shownPercent is set',
    op: 'payload',
    input: { format: 'PDF', pageCount: 200, progress: 0.5, shownPercent: 0.1234 },
  },
  // ---- PDF remote: readPage wins over progress whenever pageCount > 1.
  {
    description: 'PDF remote uses readPage and ignores a conflicting percent',
    op: 'remote',
    input: { format: 'PDF', pageCount: 11, percent: 90, readPage: 5 },
  },
  {
    description: 'PDF remote treats readPage 0 as a real position, not as missing',
    op: 'remote',
    input: { format: 'PDF', pageCount: 10, percent: 80, readPage: 0 },
  },
  {
    description: 'PDF remote falls back to percent when readPage is absent',
    op: 'remote',
    input: { format: 'PDF', pageCount: 10, percent: 42, readPage: null },
  },
  {
    description: 'PDF remote falls back to percent when pageCount is one',
    op: 'remote',
    input: { format: 'PDF', pageCount: 1, percent: 50, readPage: 0 },
  },
  {
    description: 'PDF remote clamps a readPage beyond the page count',
    op: 'remote',
    input: { format: 'PDF', pageCount: 10, percent: 50, readPage: 999 },
  },
  {
    description: 'PDF remote accepts a numeric progress field as well as a string',
    op: 'remote',
    input: { format: 'PDF', pageCount: 10, entryProgress: 30, readPage: null },
  },
  // ---- CBZ page-based payloads and remote positions share the PDF page rule.
  {
    description: 'CBZ payload in the middle of a 24 page comic',
    op: 'payload',
    input: { format: 'CBZ', pageCount: 24, progress: 0.5 },
  },
  {
    description: 'CBZ payload at the very first page reports readPage 0',
    op: 'payload',
    input: { format: 'CBZ', pageCount: 24, progress: 0 },
  },
  {
    description: 'CBZ payload at the last page',
    op: 'payload',
    input: { format: 'CBZ', pageCount: 24, progress: 1 },
  },
  {
    description: 'CBZ payload is null when pageCount is one',
    op: 'payload',
    input: { format: 'CBZ', pageCount: 1, progress: 0.5 },
  },
  {
    description: 'CBZ remote uses readPage over percent',
    op: 'remote',
    input: { format: 'CBZ', pageCount: 12, percent: 90, readPage: 5 },
  },
  {
    description: 'CBZ remote treats readPage 0 as a real position',
    op: 'remote',
    input: { format: 'CBZ', pageCount: 10, percent: 80, readPage: 0 },
  },
  {
    description: 'CBZ remote falls back to percent when readPage is absent',
    op: 'remote',
    input: { format: 'CBZ', pageCount: 10, percent: 42, readPage: null },
  },
  // ---- Markdown uses the text chapter-weighted model rule.
  {
    description: 'Markdown text payload uses chapter-weighted percent',
    op: 'payload',
    input: { format: 'MD', progress: 0.3, model: 'threeChapters' },
  },
  // ---- Text payloads: chapter-weighted percent, readChapter, in-chapter readPage, snippet.
  {
    description: 'text payload is chapter-weighted, not a character ratio',
    op: 'payload',
    input: { format: 'EPUB', progress: 0.3, model: 'threeChapters' },
  },
  {
    description: 'text payload at local fraction zero',
    op: 'payload',
    input: { format: 'TXT', progress: 0, model: 'threeChapters' },
  },
  {
    description: 'text payload at local fraction one stays inside the last chapter',
    op: 'payload',
    input: { format: 'TXT', progress: 1, model: 'threeChapters' },
  },
  {
    description: 'MOBI text payload uses the same chapter-weighted rule',
    op: 'payload',
    input: { format: 'MOBI', progress: 0.62, model: 'threeChapters' },
  },
  {
    description: 'text payload uses locatorText when locatorProgress is close to progress',
    op: 'payload',
    input: {
      format: 'EPUB',
      progress: 0.45,
      locatorText: '河边的灯火一盏一盏亮了起来。',
      locatorProgress: 0.445,
      model: 'threeChapters',
    },
  },
  {
    description: 'repeated locatorText picks the occurrence nearest to locatorProgress',
    op: 'payload',
    input: {
      format: 'EPUB',
      progress: 0.82,
      locatorText: '月光照在窗台上。',
      locatorProgress: 0.82,
      model: 'anchors',
    },
  },
  {
    description: 'locatorText with different whitespace matches after collapsing whitespace',
    op: 'payload',
    input: {
      format: 'EPUB',
      progress: 0.06,
      locatorText: '第一段 话 第二句 话',
      locatorProgress: 0.06,
      model: 'messyWhitespace',
    },
  },
  {
    description: 'locatorText that is not in the book falls back to percent lookup',
    op: 'payload',
    input: {
      format: 'EPUB',
      progress: 0.62,
      locatorText: '这句话根本不在书里出现',
      locatorProgress: 0.62,
      model: 'threeChapters',
    },
  },
  {
    description: 'locatorText is ignored when locatorProgress is far from progress',
    op: 'payload',
    input: {
      format: 'EPUB',
      progress: 0.45,
      locatorText: '河边的灯火一盏一盏亮了起来。',
      locatorProgress: 0.1,
      model: 'threeChapters',
    },
  },
  {
    description: 'locatorText is ignored when locatorProgress is negative',
    op: 'payload',
    input: {
      format: 'EPUB',
      progress: 0.45,
      locatorText: '河边的灯火一盏一盏亮了起来。',
      locatorProgress: -1,
      model: 'threeChapters',
    },
  },
  {
    description: 'text payload keeps shownPercent while locating by model',
    op: 'payload',
    input: { format: 'EPUB', progress: 0.3, shownPercent: 0.7777, model: 'threeChapters' },
  },
  {
    description: 'text payload is null when there is no text model',
    op: 'payload',
    input: { format: 'EPUB', progress: 0.3, model: null },
  },
  {
    description: 'text payload is null when the text model is empty',
    op: 'payload',
    input: { format: 'TXT', progress: 0.3, model: 'empty' },
  },
  // ---- Text remote: chapter-weighted percent + snippet, neighbor chapters only for MOBI/AZW/AZW3.
  {
    description: 'text remote percent zero maps to zero without needing a model',
    op: 'remote',
    input: { format: 'EPUB', percent: 0, model: null },
  },
  {
    description: 'text remote percent one hundred maps to one without needing a model',
    op: 'remote',
    input: { format: 'EPUB', percent: 100, model: null },
  },
  {
    description: 'text remote converts chapter-weighted percent using chapter lengths',
    op: 'remote',
    input: { format: 'EPUB', percent: 50, model: 'threeChapters' },
  },
  {
    description: 'text remote finds readText inside the target chapter',
    op: 'remote',
    input: {
      format: 'EPUB',
      percent: 40,
      readText: '河边的灯火一盏一盏亮了起来。',
      model: 'threeChapters',
    },
  },
  {
    description: 'EPUB does not search another chapter for a snippet from elsewhere',
    op: 'remote',
    input: {
      format: 'EPUB',
      percent: 20,
      readText: '独有标记CHARLIE2',
      model: 'sixChapters',
    },
  },
  {
    description: 'MOBI searches neighbor chapters when the snippet is not in the target chapter',
    op: 'remote',
    input: {
      format: 'MOBI',
      percent: 20,
      readText: '独有标记CHARLIE2',
      model: 'sixChapters',
    },
  },
  {
    description: 'AZW3 neighbor search reaches two chapters away',
    op: 'remote',
    input: {
      format: 'AZW3',
      percent: 20,
      readText: '独有标记DELTA3',
      model: 'sixChapters',
    },
  },
  {
    description: 'MOBI neighbor search does not reach four chapters away',
    op: 'remote',
    input: {
      format: 'MOBI',
      percent: 20,
      readText: '独有标记FOXTROT5',
      model: 'sixChapters',
    },
  },
  {
    description: 'text remote accepts numeric progress in the entry',
    op: 'remote',
    input: {
      format: 'EPUB',
      entryProgress: 20,
      readText: '独有标记CHARLIE2',
      model: 'sixChapters',
    },
  },
  {
    description: 'text remote falls back to percent divided by 100 when no model is available',
    op: 'remote',
    input: { format: 'EPUB', percent: 37, readText: '任何锚点', model: null },
  },
];

const t = (objectID, deletedAt, extra = {}) => ({
  entity: 'file',
  objectID,
  deletedAt,
  ...extra,
});

const tombstoneCases = [
  {
    description: 'collect keeps file tombstones and trims objectIDs',
    op: 'map',
    input: {
      tombstones: [
        t('a', 100),
        { objectID: '  b  ', deletedAt: '200' },
        t('c', 300, { entity: 'FILE' }),
        t('d', 400, { entity: 'bookmark' }),
        t('e', 500, { entity: '' }),
        t('', 600),
        t('   ', 700),
        { entity: 'file', deletedAt: 800 },
        null,
      ],
    },
  },
  {
    description: 'collect deduplicates by keeping the earliest positive deletedAt',
    op: 'map',
    input: {
      tombstones: [t('x', 500), t('x', 300), t('x', 900), t('y', 0), t('y', 250), t('z', 200), t('z', 0)],
    },
  },
  {
    description: 'collect ignores non-positive deletedAt when a positive one exists',
    op: 'map',
    input: { tombstones: [t('m', 0), t('m', 400), t('m', -5), t('n', -1), t('n', 0)] },
  },
  {
    description: 'isTombstoned is true when entry updatedAt is not newer than deletedAt',
    op: 'isTombstoned',
    input: { tombstones: [t('a', 1000)], objectID: 'a', entryUpdatedAt: 1000 },
  },
  {
    description: 'isTombstoned is false when entry was updated after the deletion (re-added)',
    op: 'isTombstoned',
    input: { tombstones: [t('a', 1000)], objectID: 'a', entryUpdatedAt: 1001 },
  },
  {
    description: 'isTombstoned is true for a purged entry with unknown updatedAt (0)',
    op: 'isTombstoned',
    input: { tombstones: [t('a', 1000)], objectID: 'a', entryUpdatedAt: 0 },
  },
  {
    description: 'isTombstoned is true when deletedAt is non-positive (legacy tombstone)',
    op: 'isTombstoned',
    input: { tombstones: [t('a', 0)], objectID: 'a', entryUpdatedAt: 999999 },
  },
  {
    description: 'isTombstoned is false for an unknown or blank objectID',
    op: 'isTombstoned',
    input: { tombstones: [t('a', 1000)], objectID: 'other', entryUpdatedAt: 1 },
  },
  {
    description: 'merge combines lists and keeps earliest deletedAt in first-seen order',
    op: 'merge',
    input: {
      lists: [
        [t('b', 500), t('a', 300)],
        [t('c', 200), t('b', 400), t('a', 900)],
      ],
    },
  },
  {
    description: 'merge never drops a tombstone that only one side has',
    op: 'merge',
    input: {
      lists: [[t('local-only', 100)], [], [t('remote-only', 50)]],
    },
  },
  {
    description: 'merge prefers positive deletedAt and preserves non-file records verbatim',
    op: 'merge',
    input: {
      lists: [
        [t('a', 0), { entity: 'bookmark', objectID: 'bm1', deletedAt: 77 }],
        [t('a', 120)],
      ],
    },
  },
  {
    description: 'append adds a tombstone when the objectID is not recorded',
    op: 'append',
    input: { tombstones: [t('a', 100)], objectID: 'b', deletedAt: 200 },
  },
  {
    description: 'append does not duplicate an existing tombstone or overwrite its clock',
    op: 'append',
    input: { tombstones: [t('a', 100)], objectID: ' a ', deletedAt: 500 },
  },
  {
    description: 'append ignores a blank objectID',
    op: 'append',
    input: { tombstones: [t('a', 100)], objectID: '  ', deletedAt: 200 },
  },
];

const positionFixture = {
  description:
    'Reading position conversion rules from PROTOCOL.md section 2.4. ' +
    'Models map names to TextModel objects ({totalLength, chapters:[{text,start,length}]}). ' +
    'Percent and fraction expectations are numbers compared with tolerance 1e-9; ' +
    'readPage, readChapter and readText are exact. Payload expectations are null when no payload is produced.',
  models,
  cases: positionCases.map((testCase) => ({
    description: testCase.description,
    op: testCase.op,
    input: testCase.input,
    expect: evaluatePositionCase(testCase, models),
  })),
};

const tombstoneFixture = {
  description:
    'Tombstone array rules from PROTOCOL.md section 2.3 and 4.3. ' +
    'Each client runs cases against its own tombstone implementation and compares `expect` field by field.',
  cases: tombstoneCases.map((testCase) => ({
    description: testCase.description,
    op: testCase.op,
    input: testCase.input,
    expect: evaluateTombstoneCase(testCase),
  })),
};

writeFileSync(
  join(fixturesDir, 'position-semantics.json'),
  JSON.stringify(positionFixture, null, 2) + '\n',
  'utf8'
);
writeFileSync(
  join(fixturesDir, 'tombstone-semantics.json'),
  JSON.stringify(tombstoneFixture, null, 2) + '\n',
  'utf8'
);

console.log(
  `Wrote ${positionCases.length} position vectors and ${tombstoneCases.length} tombstone vectors.`
);

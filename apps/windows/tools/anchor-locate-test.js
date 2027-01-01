'use strict';

/**
 * The reading anchor the Windows client publishes.
 *
 * The kernel only uses an anchor when the fraction it carries and the
 * fraction of the position agree (PROTOCOL.md §4, `|locatorProgress -
 * progress| <= 0.01`), and it then looks the anchor up in the text model
 * with `ZenTextLocator.locateByText`. Two things have to hold for that to
 * work on Windows:
 *
 * - both numbers are measured in characters. Windows keeps a page fraction
 *   for its own restore path; that fraction counts pages and must never be
 *   published as a reading position.
 * - the snippet is folded with the same whitespace rule the kernel uses
 *   when it looks a snippet up, or the anchor never matches.
 *
 * The test builds a book, takes the snippet the reader would publish, and
 * asks the shared kernel to turn it into a position.
 *
 * Run only this suite with: node tools/anchor-locate-test.js
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-anchor-'));

const core = require('../electron/shared-core.cjs');
const { textModelFor } = require('../electron/text-model');
const { bookView } = require('../electron/core-sync-host');

/**
 * The snippet the reader publishes, folded the way pager.js folds it.
 *
 * The whitespace set is the one the kernel collapses (space, tab, newline,
 * carriage return, ideographic space).
 */
function pagerSnippet(text, offset) {
  return text
    .slice(offset, offset + 90)
    .replace(/[ \t\n\r\u3000]+/g, ' ')
    .trim()
    .slice(0, 80);
}

/** The position the kernel publishes from a book, the way the engine does. */
function kernelPayload(book, model) {
  const local = book.textProgress > 0.000001 ? book.textProgress : book.progress;
  return core.SyncRules.positionPayload(
    new core.ZenPositionRequest('TXT', 0, local, book.locatorText, book.locatorProgress, -1),
    model
  );
}

async function main() {
  const work = process.env.APPDATA;
  const lines = [];
  for (let chapter = 0; chapter < 4; chapter++) {
    lines.push(`第${chapter + 1}章 起点`);
    lines.push(`这是第${chapter + 1}章的第一段，里面有一句独特的话 ${chapter}，这一章需要足够长，长到锚点留在里面。`);
    lines.push(`这是第${chapter + 1}章的第二段，文字换行之后要能被折叠规则找到 ${chapter}，这一章也要长一些才是。`);
    lines.push(`这是第${chapter + 1}章的第三段，用来把这一章撑长，让挑出来的锚点留在章节里面 ${chapter}，不然就跨章了。`);
    lines.push(`这是第${chapter + 1}章的第四段，再补一些字，好让这一章的长度足够容纳一段八十个字的锚点 ${chapter}。`);
    lines.push('');
  }
  const bookPath = path.join(work, 'anchor-book.txt');
  fs.writeFileSync(bookPath, lines.join('\n'), 'utf8');

  const model = await textModelFor({ path: bookPath, format: 'TXT' });
  assert.ok(model && model.totalLength > 0, 'the book has a text model');
  const full = model.chapters.map((chapter) => chapter.text).join('');

  // An anchor that starts right after a line break, so the snippet the
  // reader publishes is folded and no longer matches the model verbatim.
  const marker = '文字换行之后要能被折叠规则找到 2';
  const markerAt = full.indexOf(marker);
  assert.ok(markerAt > 0, 'the anchor sentence is in the model');
  const offset = full.lastIndexOf('\n', markerAt) + 1;
  const snippet = pagerSnippet(full, offset);
  assert.ok(snippet.length > 0, 'the reader publishes a snippet');
  assert.ok(
    !full.includes(snippet),
    'the published snippet is folded and does not match the model verbatim'
  );

  // The snippet has to stay inside one chapter: the kernel looks an anchor
  // up in a single chapter of the model.
  const chapterIndex = model.chapters.findIndex(
    (chapter) => offset >= chapter.start && offset < chapter.start + chapter.length
  );
  assert.ok(chapterIndex >= 0, 'the anchor is inside a chapter');
  assert.ok(
    offset + snippet.length <= model.chapters[chapterIndex].start + model.chapters[chapterIndex].length,
    'the anchor stays inside its chapter'
  );

  // What the reader stores: a page fraction for the shelf, a character
  // fraction for the sync, and the snippet it is at.
  const fraction = offset / full.length;
  const record = {
    id: 'bk-1',
    path: bookPath,
    format: 'TXT',
    title: 'anchor book',
    author: '',
    progress: 0.42,
    textProgress: fraction,
    anchorText: snippet,
    positionSource: 'local',
    progressUpdatedAt: Date.now(),
  };
  const view = bookView(record);

  // Both numbers the kernel sees are character fractions.
  assert.ok(
    Math.abs(view.progress - view.locatorProgress) <= 0.01,
    `the published position and the anchor are the same unit (${view.progress} vs ${view.locatorProgress})`
  );
  assert.ok(
    Math.abs(view.progress - fraction) <= 0.0001,
    'the published position is the character fraction, not the page fraction'
  );
  assert.strictEqual(view.locatorText, snippet, 'the anchor text is published');

  // The kernel turns the anchor into a position.
  const payload = kernelPayload(view, model);
  assert.ok(payload, 'the kernel publishes a position');
  assert.strictEqual(payload.readText, snippet, 'the published anchor is the snippet');
  assert.strictEqual(payload.readChapter, chapterIndex, 'the anchor points at its chapter');
  assert.strictEqual(
    payload.readPage,
    offset - model.chapters[chapterIndex].start,
    'the anchor points at its place in the chapter'
  );

  // The kernel really finds the anchor in the model.
  const anchored = core.ZenTextLocator.locateByText(snippet, fraction, model);
  assert.ok(anchored, 'the kernel finds the folded anchor in the text model');
  assert.strictEqual(anchored.readChapter, payload.readChapter);
  assert.strictEqual(anchored.readPage, payload.readPage);

  // Without the anchor the kernel publishes a fragment of the model instead
  // of the anchor, so the anchor really is what decides the position.
  const withoutAnchor = core.SyncRules.positionPayload(
    new core.ZenPositionRequest('TXT', 0, fraction, '', -1, -1),
    model
  );
  assert.notStrictEqual(withoutAnchor.readText, snippet, 'the anchor is what the cloud receives');
  assert.ok(withoutAnchor.readText.length <= 12, 'without the anchor the kernel sends a fragment');

  // A book whose text coordinate is unknown publishes no anchor.
  const unknown = bookView({
    id: 'bk-2',
    path: bookPath,
    format: 'TXT',
    progress: 0.42,
    textProgress: null,
    anchorText: snippet,
    positionSource: 'local',
  });
  assert.strictEqual(unknown.locatorProgress, -1, 'an unknown text position publishes no anchor');
  assert.strictEqual(unknown.progress, 0.42, 'a legacy record keeps its stored position');

  // A page based book is measured in pages and has no text anchor.
  const pdf = bookView({
    id: 'bk-3',
    path: '/books/sample.pdf',
    format: 'PDF',
    progress: 0.5,
    textProgress: null,
    anchorText: snippet,
    positionSource: 'local',
  });
  assert.strictEqual(pdf.progress, 0.5, 'a PDF publishes its page fraction');
  assert.strictEqual(pdf.locatorProgress, -1, 'a PDF publishes no text anchor');

  console.log('✓ anchor OK (dimension, whitespace, kernel lookup)');
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});

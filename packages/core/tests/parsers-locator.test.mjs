import test from 'node:test';
import assert from 'node:assert/strict';

import { TextModel, TextChapter, ZenTextLocator } from 'easyread_core';

// ------------------------------------------------------------------ legacy reference
// Verbatim behaviour of pre-optimization ZenTextLocator (dense offsets array).

function refCollapseWhitespace(text) {
  let builder = '';
  const offsets = [];
  let pendingSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\u3000') {
      if (builder.length > 0) {
        pendingSpace = true;
      }
      continue;
    }
    if (pendingSpace) {
      builder += ' ';
      offsets.push(Math.max(i - 1, 0));
      pendingSpace = false;
    }
    builder += ch;
    offsets.push(i);
  }
  return { text: builder, offsets };
}

function refSnippet(text, offset) {
  if (text.length === 0) return '';
  const start = Math.min(Math.max(offset, 0), text.length - 1);
  const windowText = text.substring(start, Math.min(text.length, start + 64));
  const trimmed = windowText.replace(/^[\s\u3000]+/, '');
  return trimmed.substring(0, 12);
}

function refLocate(progress, model) {
  if (model.totalLength <= 0 || model.chapters.length === 0) return null;
  const clamped = Math.min(Math.max(progress, 0), 1);
  const target = Math.min(Math.max(Math.round(clamped * model.totalLength), 0), model.totalLength - 1);
  let chapterIndex = 0;
  for (let i = 0; i < model.chapters.length; i++) {
    if (target >= model.chapters[i].start) {
      chapterIndex = i;
    } else {
      break;
    }
  }
  const chapter = model.chapters[chapterIndex];
  const offset = Math.min(Math.max(target - chapter.start, 0), Math.max(chapter.length - 1, 0));
  const chapterLength = Math.max(chapter.length, 1);
  const percent = (chapterIndex + offset / chapterLength) / Math.max(model.chapters.length, 1) * 100;
  return {
    percent: Math.min(Math.max(percent, 0), 100),
    readPage: offset,
    readChapter: chapterIndex,
    readText: refSnippet(chapter.text, offset),
  };
}

function refLocateByText(readText, nearProgress, model) {
  const needle = readText.trim();
  if (needle.length === 0 || model.totalLength <= 0 || model.chapters.length === 0) return null;
  const target = Math.min(Math.max(nearProgress, 0), 1) * model.totalLength;
  let bestChapter = 0;
  let bestOffset = 0;
  let bestDistance = Number.MAX_VALUE;

  const consider = (chapterIndex, offset) => {
    const absolute = model.chapters[chapterIndex].start + offset;
    const distance = Math.abs(absolute - target);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestChapter = chapterIndex;
      bestOffset = offset;
    }
  };

  for (let index = 0; index < model.chapters.length; index++) {
    const text = model.chapters[index].text;
    if (text.length === 0) continue;
    let from = 0;
    while (from < text.length) {
      const found = text.indexOf(needle, from);
      if (found < 0) break;
      consider(index, found);
      from = found + Math.max(needle.length, 1);
    }
  }

  if (bestDistance === Number.MAX_VALUE) {
    const collapsedNeedle = refCollapseWhitespace(needle);
    if (collapsedNeedle.text.length > 0) {
      for (let index = 0; index < model.chapters.length; index++) {
        const collapsed = refCollapseWhitespace(model.chapters[index].text);
        if (collapsed.text.length === 0) continue;
        let from = 0;
        while (from < collapsed.text.length) {
          const found = collapsed.text.indexOf(collapsedNeedle.text, from);
          if (found < 0) break;
          if (found < collapsed.offsets.length) consider(index, collapsed.offsets[found]);
          from = found + Math.max(collapsedNeedle.text.length, 1);
        }
      }
    }
  }

  if (bestDistance === Number.MAX_VALUE) return null;
  const chapter = model.chapters[bestChapter];
  const chapterLength = Math.max(chapter.length, 1);
  const percent = (bestChapter + bestOffset / chapterLength) / Math.max(model.chapters.length, 1) * 100;
  return {
    percent: Math.min(Math.max(percent, 0), 100),
    readPage: bestOffset,
    readChapter: bestChapter,
    readText: needle,
  };
}

function refProgressFromPercent(percent, readText, searchNeighborChapters, model) {
  if (model.totalLength <= 0 || model.chapters.length === 0) return null;
  const clamped = Math.min(Math.max(percent, 0), 100);
  const chapterPosition = clamped / 100 * model.chapters.length;
  let chapterIndex = Math.min(Math.max(Math.floor(chapterPosition), 0), model.chapters.length - 1);
  if (chapterPosition >= model.chapters.length) {
    chapterIndex = model.chapters.length - 1;
  }
  const fraction = Math.min(Math.max(chapterPosition - chapterIndex, 0), 1);
  let chapter = model.chapters[chapterIndex];
  let offsetInChapter = Math.min(Math.round(fraction * Math.max(chapter.length, 1)), chapter.length);
  const snippet = readText;
  if (snippet.length > 0) {
    const found = chapter.text.indexOf(snippet);
    if (found >= 0) {
      offsetInChapter = found;
    } else if (searchNeighborChapters) {
      const deltas = [-3, -2, -1, 1, 2, 3];
      for (let i = 0; i < deltas.length; i++) {
        const neighborIndex = chapterIndex + deltas[i];
        if (neighborIndex < 0 || neighborIndex >= model.chapters.length) continue;
        const neighbor = model.chapters[neighborIndex];
        const neighborFound = neighbor.text.indexOf(snippet);
        if (neighborFound >= 0) {
          chapter = neighbor;
          offsetInChapter = neighborFound;
          break;
        }
      }
    }
  }
  const offset = Math.min(chapter.start + offsetInChapter, model.totalLength - 1);
  return Math.min(Math.max(offset / model.totalLength, 0), 1);
}


/** Same dense offsets and consider() semantics as legacy reference, using typed arrays + chunked joins. */
function fastRefCollapseWhitespace(text) {
  const offsets = new Int32Array(text.length);
  let offsetCount = 0;
  const chunks = [];
  let chunk = [];
  let collapsedLength = 0;
  let pendingSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\u3000') {
      if (collapsedLength > 0) pendingSpace = true;
      continue;
    }
    if (pendingSpace) {
      chunk.push(' ');
      offsets[offsetCount] = Math.max(i - 1, 0);
      offsetCount += 1;
      collapsedLength += 1;
      pendingSpace = false;
    }
    chunk.push(ch);
    offsets[offsetCount] = i;
    offsetCount += 1;
    collapsedLength += 1;
    if (chunk.length >= 4096) {
      chunks.push(chunk.join(''));
      chunk = [];
    }
  }
  if (chunk.length > 0) chunks.push(chunk.join(''));
  return { text: chunks.join(''), offsets, offsetCount };
}

function fastRefLocateByText(readText, nearProgress, model) {
  const needle = readText.trim();
  if (needle.length === 0 || model.totalLength <= 0 || model.chapters.length === 0) return null;
  const target = Math.min(Math.max(nearProgress, 0), 1) * model.totalLength;
  let bestChapter = 0, bestOffset = 0, bestDistance = Number.MAX_VALUE;
  const consider = (chapterIndex, offset) => {
    const distance = Math.abs(model.chapters[chapterIndex].start + offset - target);
    if (distance < bestDistance) { bestDistance = distance; bestChapter = chapterIndex; bestOffset = offset; }
  };
  for (let index = 0; index < model.chapters.length; index++) {
    const text = model.chapters[index].text;
    if (text.length === 0) continue;
    let from = 0;
    while (from < text.length) {
      const found = text.indexOf(needle, from);
      if (found < 0) break;
      consider(index, found);
      from = found + Math.max(needle.length, 1);
    }
  }
  if (bestDistance === Number.MAX_VALUE) {
    const cn = fastRefCollapseWhitespace(needle);
    if (cn.text.length > 0) {
      for (let index = 0; index < model.chapters.length; index++) {
        const collapsed = fastRefCollapseWhitespace(model.chapters[index].text);
        if (collapsed.text.length === 0) continue;
        let from = 0;
        while (from < collapsed.text.length) {
          const found = collapsed.text.indexOf(cn.text, from);
          if (found < 0) break;
          if (found < collapsed.offsetCount) consider(index, collapsed.offsets[found]);
          from = found + Math.max(cn.text.length, 1);
        }
      }
    }
  }
  if (bestDistance === Number.MAX_VALUE) return null;
  const chapter = model.chapters[bestChapter];
  const percent = (bestChapter + bestOffset / Math.max(chapter.length, 1)) / Math.max(model.chapters.length, 1) * 100;
  return { percent: Math.min(Math.max(percent, 0), 100), readPage: bestOffset, readChapter: bestChapter, readText: needle };
}

// ------------------------------------------------------------------ helpers

function makePrng(seed) {
  let state = seed >>> 0;
  return (max) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % max;
  };
}

function assertPayloadEqual(actual, expected, label) {
  if (expected === null) {
    assert.equal(actual, null, label);
    return;
  }
  assert.ok(actual !== null, label + ' must not be null');
  assert.deepEqual(
    {
      percent: actual.percent,
      readPage: actual.readPage,
      readChapter: actual.readChapter,
      readText: actual.readText,
    },
    expected,
    label
  );
}

function buildModel(rawChapters) {
  const model = new TextModel();
  model.chapters = rawChapters;
  model.totalLength = rawChapters.reduce((acc, c) => acc + Math.max(c.text.length, c.length), 0);
  return model;
}

// ------------------------------------------------------------------ tests

test('sparse checkpoints + replay equal legacy dense offsets at EVERY collapsed position', () => {
  const collapseImpl = ZenTextLocator['collapseWhitespace'];
  const offsetImpl = ZenTextLocator['collapsedOffsetAt'];
  assert.equal(typeof collapseImpl, 'function');
  assert.equal(typeof offsetImpl, 'function');

  const rnd = makePrng(112233);
  const ws = [' ', '\t', '\n', '\r', '\u3000', '  ', ' \n\t ', '\u3000\u3000'];
  const nonWs = ['a', 'b', '松', '柏', '1', '🚀', 'é', '\u00a0', 'x', 'aa'];

  for (let iter = 0; iter < 250; iter++) {
    const targetLen = iter < 2 ? 60000 : 20 + rnd(3000);
    let text = iter % 5 === 0 ? ws[rnd(ws.length)].repeat(20) : '';
    while (text.length < targetLen) {
      text += rnd(3) === 0 ? ws[rnd(ws.length)] : nonWs[rnd(nonWs.length)];
    }
    if (iter % 3 === 0) text = ws[0].repeat(15) + text + ws[2].repeat(25) + ws[1];

    const reference = refCollapseWhitespace(text);
    const collapsed = collapseImpl(text);
    assert.equal(collapsed.text, reference.text, 'collapsed text exact');
    assert.equal(collapsed.checkpoints.length % 2, 0);
    assert.ok(collapsed.checkpoints.length / 2 <= Math.floor(collapsed.text.length / 64) + 2,
      'checkpoints stay sparse (<= 1 per 64 collapsed chars) rather than per-character');
    for (let i = 0; i < reference.offsets.length; i++) {
      assert.equal(offsetImpl(collapsed, text, i), reference.offsets[i], 'offset at ' + i);
    }
  }
});

test('locate / locateByText / progressFromPercent match legacy reference on >=200 random books', () => {
  const rnd = makePrng(20260101);
  const alphabet = ['松', '柏', '月', '光', 'a', 'b', ' ', '\t', '\n', '\r', '\u3000', '  ', '\n\n', '重复短语', 'aa', 'ab'];
  const phrases = ['松', '柏', '月光', 'a b', 'ab', 'aa', '重复短语', '松 柏', '月\n光', ' 月光 ', '不存在的词'];
  const progressSamples = [-0.25, 0, 0.001, 0.17, 0.5, 0.731, 0.999, 1, 1.4];
  const percents = [-10, 0, 3.3, 25, 50, 73.7, 99.9, 100, 120];

  let bookCount = 0;
  let queryCount = 0;

  for (let b = 0; b < 260; b++) {
    bookCount += 1;
    const chapterCount = rnd(13);
    const rawChapters = [];
    let cursor = 0;
    const allText = [];
    for (let c = 0; c < chapterCount; c++) {
      let text = '';
      const tokenCount = rnd(180);
      for (let k = 0; k < tokenCount; k++) text += alphabet[rnd(alphabet.length)];
      const chapter = new TextChapter();
      chapter.text = text;
      chapter.start = rnd(8) === 0 ? cursor + rnd(10) : cursor;
      // Mostly realistic chapter.length, sometimes perturbed to pin formula use of length vs text.length.
      chapter.length = rnd(5) === 0 ? Math.max(0, text.length + rnd(30) - 10) : text.length;
      cursor = chapter.start + Math.max(text.length, 1);
      rawChapters.push(chapter);
      if (text.length > 0) allText.push(text);
    }
    const model = new TextModel();
    model.chapters = rawChapters;
    model.totalLength = b % 17 === 0 ? 0 : (rawChapters.length > 0 ? Math.max(1, cursor - rnd(15)) : 0);
    if (b % 41 === 0 && rawChapters.length > 0) {
      // Non-contiguous / gap starts (still deterministic for both impls).
      model.chapters[0].start = 5;
      model.totalLength = Math.max(10, model.totalLength + 20);
    }
    assert.ok(rawChapters.length > 0 || model.totalLength === 0);

    const anchorSources = [];
    for (let i = 0; i < 10; i++) {
      const ch = rawChapters[rnd(rawChapters.length)];
      if (!ch || ch.text.length === 0) continue;
      const start = rnd(ch.text.length);
      const end = Math.min(ch.text.length, start + 1 + rnd(14));
      anchorSources.push(ch.text.substring(start, end));
    }
    for (const p of phrases) anchorSources.push(p);

    for (const p of progressSamples) {
      const got = ZenTextLocator.locate(p, model);
      const want = refLocate(p, model);
      assertPayloadEqual(got, want, 'locate(' + p + ') book ' + b);
      if (got !== null) assert.ok(got.readText.length <= 12, '12-char snippet cap unchanged');
      queryCount += 1;
    }

    for (let q = 0; q < 16; q++) {
      let needle = anchorSources[rnd(anchorSources.length)];
      // Force whitespace fallback by injecting extra whitespace inside needle words.
      if (q % 3 === 0 && needle.length > 1) {
        needle = needle.charAt(0) + '\n  \u3000' + needle.substring(1);
      }
      if (q === 15) needle = ' \t\n\u3000 ';
      const near = progressSamples[rnd(progressSamples.length)];
      const gotByText = ZenTextLocator.locateByText(needle, near, model);
      const wantByText = refLocateByText(needle, near, model);
      assertPayloadEqual(gotByText, wantByText, 'locateByText(' + JSON.stringify(needle) + ',' + near + ') book ' + b);
      queryCount += 1;

      const pct = percents[rnd(percents.length)] + rnd(10) * 0.03;
      const neighbor = q % 2 === 0;
      const snippet = rnd(3) === 0 ? '' : anchorSources[rnd(anchorSources.length)];
      const gotProg = ZenTextLocator.progressFromPercent(pct, snippet, neighbor, model);
      const wantProg = refProgressFromPercent(pct, snippet, neighbor, model);
      assert.ok(gotProg === wantProg, 'progressFromPercent mismatch book ' + b + ': ' + gotProg + ' vs ' + wantProg);
      queryCount += 1;
    }
  }
  assert.ok(bookCount >= 200, 'at least 200 random books covered, got ' + bookCount);
  assert.ok(queryCount > 10000, 'thousands of property cases compared, got ' + queryCount);

  // Explicit tie-breaking / neighbor order pins.
  const tieModel = buildModel([
    Object.assign(new TextChapter(), { text: '头' + 'x'.repeat(40) + '锚点', start: 0, length: 44 }),
    Object.assign(new TextChapter(), { text: '中' + 'y'.repeat(40), start: 50, length: 41 }),
    Object.assign(new TextChapter(), { text: '尾' + 'z'.repeat(38) + '锚点', start: 100, length: 40 }),
  ]);
  tieModel.totalLength = 140;
  // Two equal-distance occurrences of '锚点' around target: first encountered wins (< strict).
  assertPayloadEqual(
    ZenTextLocator.locateByText('锚点', 50 / 140, tieModel),
    refLocateByText('锚点', 50 / 140, tieModel),
    'tie-breaking keeps first encountered hit'
  );

  // Neighbor search order [-3, -2, -1, 1, 2, 3]: put snippet in -1 and +1 and -2 to verify delta order.
  const neighborModel = buildModel(Array.from({ length: 7 }, (_, i) => {
    const ch = new TextChapter();
    ch.text = i === 4 || i === 2 || i === 5 ? 'SHARED-ANCHOR in chapter ' + i : '普通内容 chapter ' + i;
    ch.start = i * 100;
    ch.length = ch.text.length;
    return ch;
  }));
  neighborModel.totalLength = 700;
  assert.equal(
    ZenTextLocator.progressFromPercent(50, 'SHARED-ANCHOR', true, neighborModel),
    refProgressFromPercent(50, 'SHARED-ANCHOR', true, neighborModel)
  );
  const withoutNeighbor = ZenTextLocator.progressFromPercent(50, 'SHARED-ANCHOR', false, neighborModel);
  const withNeighbor = ZenTextLocator.progressFromPercent(50, 'SHARED-ANCHOR', true, neighborModel);
  assert.equal(withoutNeighbor, refProgressFromPercent(50, 'SHARED-ANCHOR', false, neighborModel));
  assert.notEqual(withNeighbor, withoutNeighbor, 'neighbor delta order jumps to chapter 2 via -1');
});

test('3MB fallback locating avoids giant arrays and stays well under 1500ms with exact output', () => {
  // Scenario 1: unique needle with collapsed whitespace near 70% of a 3MB book, plus many decoys.
  const unit = '山风拂过松林，雾气缓缓散开。河边的灯火一盏一盏亮了起来。\n  ';
  const targetText = '松\t\t 柏\n\u3000风 起'; // collapses to '松 柏 风 起'
  const needle = '松 柏 风 起';

  const makeChunk = (targetChars, tail) => {
    const parts = [];
    let len = 0;
    while (len < targetChars) { parts.push(unit + '短  语 灯 火\n'); len += unit.length + 9; }
    return parts.join('') + tail;
  };
  const c0 = makeChunk(1150000, '');
  const c1 = makeChunk(1250000, '在此插入独特锚点：' + targetText + '，后续正文继续。' + unit.repeat(200));
  const c2 = makeChunk(1150000, '');

  const ch0 = new TextChapter(); ch0.text = c0; ch0.start = 0; ch0.length = c0.length;
  const ch1 = new TextChapter(); ch1.text = c1; ch1.start = c0.length; ch1.length = c1.length;
  const ch2 = new TextChapter(); ch2.text = c2; ch2.start = c0.length + c1.length; ch2.length = c2.length;
  const bigModel = new TextModel();
  bigModel.chapters = [ch0, ch1, ch2];
  bigModel.totalLength = ch0.text.length + ch1.text.length + ch2.text.length;
  assert.ok(bigModel.totalLength >= 3 * 1024 * 1024, 'model is at least 3MB of characters');

  const near = (ch1.start + c1.indexOf(targetText)) / bigModel.totalLength;
  const expected1 = fastRefLocateByText(needle, near, bigModel);
  assert.ok(expected1 !== null, 'reference finds the whitespace-mangled anchor');

  const t0 = performance.now();
  const actual1 = ZenTextLocator.locateByText(needle, near, bigModel);
  const elapsed1 = performance.now() - t0;
  assertPayloadEqual(actual1, expected1, '3MB scenario 1 exact result');
  assert.ok(elapsed1 < 1500, '3MB fallback scenario 1 took ' + elapsed1.toFixed(1) + 'ms (limit 1500ms)');

  // Scenario 2: pathological repeated collapsed match '短 语' at EVERY word (exact '短 语' never
  // matches original double-space text), forcing huge numbers of collapsed hits without early exit.
  const model2 = new TextModel();
  const bigText = '短  语 松 柏\n'.repeat(280000); // ~3.36M chars
  const cSingle = new TextChapter();
  cSingle.text = bigText;
  cSingle.start = 0;
  cSingle.length = bigText.length;
  model2.chapters = [cSingle];
  model2.totalLength = bigText.length;

  const expected2 = fastRefLocateByText('短 语', 0.5, model2);
  assert.ok(expected2 !== null);
  const t1 = performance.now();
  const actual2 = ZenTextLocator.locateByText('短 语', 0.5, model2);
  const elapsed2 = performance.now() - t1;
  assertPayloadEqual(actual2, expected2, '3MB scenario 2 exact result with repeated hits');
  assert.ok(elapsed2 < 1500, '3MB repeated-hit fallback scenario 2 took ' + elapsed2.toFixed(1) + 'ms (limit 1500ms)');

  // Also nearProgress = 0 and = 1 boundaries on fallback with huge repeated hit counts.
  for (const boundary of [0, 1]) {
    const tb = performance.now();
    const got = ZenTextLocator.locateByText('短 语', boundary, model2);
    const dt = performance.now() - tb;
    assertPayloadEqual(got, fastRefLocateByText('短 语', boundary, model2), 'boundary ' + boundary);
    assert.ok(dt < 1500, 'boundary ' + boundary + ' took ' + dt.toFixed(1) + 'ms');
  }
});

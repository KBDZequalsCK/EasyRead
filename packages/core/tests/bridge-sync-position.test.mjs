/**
 * Tests for BridgeSyncPosition wrappers around SyncRules position rules.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  JsonNode,
  SyncRules,
  ZenPositionRequest,
  localFractionFromCloud,
  positionPercentFromLocal,
  renderTXT,
} from 'easyread_core';

function makeModel() {
  const text = '第一段文字内容，用来构造稳定的文本模型定位点。'.repeat(20) +
    '\n\n第二段继续内容，跨段落定位需要保持一致。'.repeat(20);
  const book = renderTXT(new TextEncoder().encode(text), '');
  assert.ok(book.textModel !== null && book.textModel.totalLength > 0);
  return book.textModel;
}

test('positionPercentFromLocal equals SyncRules.positionPayload.percent for text books', () => {
  const model = makeModel();
  for (const format of ['TXT', 'EPUB', 'txt', 'mobi']) {
    for (const progress of [-0.1, 0, 0.25, 0.5, 0.75, 1, 1.2]) {
      for (const shown of [-1, 0, 0.4]) {
        const got = positionPercentFromLocal(format, progress, model, 0, shown);
        const direct = SyncRules.positionPayload(
          new ZenPositionRequest(format.toUpperCase(), 0, progress, '', -1, shown), model);
        assert.ok(direct !== null);
        assert.equal(got, direct.percent, `${format} progress=${progress} shown=${shown}`);
      }
    }
  }
  assert.equal(positionPercentFromLocal('TXT', 0.5, null, 0, -1), null, 'text with null model returns null');
});

test('positionPercentFromLocal handles PDF/CBZ native page percent and unknown page count', () => {
  for (const format of ['PDF', 'CBZ', 'pdf', 'cbz']) {
    assert.equal(positionPercentFromLocal(format, 0.5, null, 0, 0.9), null);
    assert.equal(positionPercentFromLocal(format, 0.5, null, 1, 0.9), null);
    for (const pageCount of [2, 10, 137]) {
      for (const fraction of [0, 0.13, 0.5, 0.99, 1]) {
        const got = positionPercentFromLocal(format, fraction, null, pageCount, 0.42);
        const direct = SyncRules.positionPayload(
          new ZenPositionRequest(format.toUpperCase(), pageCount, fraction, '', -1, 0.42), null);
        assert.ok(direct !== null);
        assert.equal(got, direct.percent);
      }
    }
  }
  // Page 1 of 10 -> (0+1)/10*100 = 10 (not shownPercent 90).
  assert.equal(positionPercentFromLocal('PDF', 0, null, 10, 0.9), 10);
});

test('localFractionFromCloud matches SyncRules.remotePosition across text and paged formats', () => {
  const model = makeModel();
  const entry = JsonNode.object();
  entry.set('readPage', JsonNode.number(3));
  entry.set('readText', JsonNode.string('第二段继续内容'));

  const formats = ['TXT', 'EPUB', 'MOBI', 'AZW', 'PDF', 'CBZ'];
  const percents = [-1, 0, 12.5, 50, 99.9, 100, 150];
  for (const format of formats) {
    for (const percent of percents) {
      for (const pageCount of [0, 1, 20]) {
        for (const m of [model, null]) {
          const got = localFractionFromCloud(format, percent, entry, m, pageCount);
          const direct = SyncRules.remotePosition(format.toUpperCase(), pageCount, entry, percent, m);
          assert.equal(got, direct, `${format} percent=${percent} pageCount=${pageCount} model=${m !== null}`);
        }
      }
    }
  }

  const emptyEntry = JsonNode.object();
  assert.equal(localFractionFromCloud('TXT', -1, emptyEntry, model, 0), 0);
  assert.equal(localFractionFromCloud('PDF', -1, emptyEntry, null, 10), 0);
  const half = localFractionFromCloud('PDF', 50, emptyEntry, null, 10);
  assert.ok(Math.abs(half - 0.5) < 1e-9, 'PDF fallback uses percent/100 when readPage absent');
});

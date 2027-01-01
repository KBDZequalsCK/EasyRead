/**
 * Tests for BridgeSyncPosition local-anchor support and entry helpers.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  JsonNode,
  SyncRules,
  ZenPositionRequest,
  localFractionFromCloud,
  localFractionFromCloudEntry,
  positionPercentFromLocal,
  positionPayloadWithLocalAnchor,
  renderTXT,
} from 'easyread_core';

function makeModel() {
  const ch1 = 'Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu';
  const ch2 = 'TargetAnchorSentence appears here in chapter two for exact match.';
  const text = ch1 + '\n\n' + ch2;
  const book = renderTXT(new TextEncoder().encode(text), '');
  assert.ok(book.textModel !== null && book.textModel.totalLength > 0);

  const custom = {
    totalLength: ch1.length + ch2.length,
    chapters: [
      { text: ch1, start: 0, length: ch1.length },
      { text: ch2, start: ch1.length, length: ch2.length },
    ],
  };
  return { model: book.textModel, custom, ch2Start: ch1.length / (ch1.length + ch2.length) };
}

test('positionPayloadWithLocalAnchor defaults match SyncRules.positionPayload exactly', () => {
  const { model } = makeModel();
  for (const format of ['TXT', 'EPUB', 'mobi', 'MOBI', 'FB2']) {
    for (const progress of [-0.2, 0, 0.3, 0.7, 1, 1.2]) {
      for (const shown of [-1, 0, 0.42, 2]) {
        const got = positionPayloadWithLocalAnchor(format, progress, model, 0, shown);
        const direct = SyncRules.positionPayload(
          new ZenPositionRequest(format.toUpperCase(), 0, progress, '', -1, shown), model);
        assert.deepEqual(JSON.parse(JSON.stringify(got)), JSON.parse(JSON.stringify(direct)));
        assert.equal(
          positionPercentFromLocal(format, progress, model, 0, shown),
          direct !== null ? direct.percent : null,
        );
      }
    }
  }
  assert.equal(positionPayloadWithLocalAnchor('TXT', 0.5, null, 0, -1), null);
});

test('positionPayloadWithLocalAnchor passes locatorText/locatorProgress through to SyncRules', () => {
  const { model, ch2Start } = makeModel();
  for (const locatorProgress of [ch2Start, 0.01, -1]) {
    const got = positionPayloadWithLocalAnchor('EPUB', ch2Start, model, 0, 0.3,
      'TargetAnchorSentence', locatorProgress);
    const direct = SyncRules.positionPayload(
      new ZenPositionRequest('EPUB', 0, ch2Start, 'TargetAnchorSentence', locatorProgress, 0.3), model);
    assert.deepEqual(JSON.parse(JSON.stringify(got)), JSON.parse(JSON.stringify(direct)));
  }
});

test('localTextAnchor wins over locatorText within 0.01 tolerance and honours shownPercent', () => {
  const { custom, ch2Start } = makeModel();

  const localWins = positionPayloadWithLocalAnchor('EPUB', ch2Start, custom, 0, -1,
    'Alpha beta', 0.02, 'TargetAnchorSentence', ch2Start);
  assert.ok(localWins !== null);
  assert.equal(localWins.readText, 'TargetAnchorSentence');
  assert.ok(localWins.percent > 49.0, `expected chapter-2 weighted percent, got ${localWins.percent}`);

  const shown = positionPayloadWithLocalAnchor('EPUB', ch2Start, custom, 0, 0.25,
    'Alpha beta', 0.02, 'TargetAnchorSentence', ch2Start);
  assert.ok(Math.abs(shown.percent - 25) < 1e-9);
  assert.equal(shown.readText, 'TargetAnchorSentence');

  const boundaryInside = positionPayloadWithLocalAnchor('EPUB', ch2Start, custom, 0, -1,
    '', -1, 'TargetAnchorSentence', ch2Start - (0.01 - 1e-6));
  assert.ok(boundaryInside !== null && boundaryInside.readText === 'TargetAnchorSentence');

  const stale = positionPayloadWithLocalAnchor('EPUB', ch2Start, custom, 0, -1,
    'TargetAnchorSentence', ch2Start, 'Alpha beta', 0.0);
  assert.ok(stale !== null);
  assert.equal(stale.readText, 'TargetAnchorSentence');
  assert.ok(stale.percent > 49.0);

  const missingAnchor = positionPayloadWithLocalAnchor('EPUB', ch2Start, custom, 0, -1,
    'TargetAnchorSentence', ch2Start, 'AnchorThatDoesNotExistAnywhere', ch2Start);
  assert.ok(missingAnchor !== null);
  assert.equal(missingAnchor.readText, 'TargetAnchorSentence');

  const pureRatio = positionPayloadWithLocalAnchor('EPUB', 0.1, custom, 0, -1,
    '', -1, 'MissingAnchor', 0.1);
  const directRatio = SyncRules.positionPayload(new ZenPositionRequest('EPUB', 0, 0.1, '', -1, -1), custom);
  assert.equal(pureRatio.percent, directRatio.percent);
});

test('localTextAnchor is ignored for PDF/CBZ and for empty models', () => {
  const { custom, ch2Start } = makeModel();
  for (const format of ['PDF', 'CBZ']) {
    const anchored = positionPayloadWithLocalAnchor(format, 0.5, custom, 10, 0.9,
      'Alpha beta', 0.5, 'TargetAnchorSentence', 0.5);
    const direct = SyncRules.positionPayload(
      new ZenPositionRequest(format, 10, 0.5, 'Alpha beta', 0.5, 0.9), custom);
    assert.deepEqual(JSON.parse(JSON.stringify(anchored)), JSON.parse(JSON.stringify(direct)));
    assert.equal(positionPayloadWithLocalAnchor(format, 0.5, custom, 1, -1,
      '', -1, 'TargetAnchorSentence', 0.5), null);
  }

  const emptyModel = { chapters: [], totalLength: 0 };
  assert.equal(positionPayloadWithLocalAnchor('TXT', 0.5, emptyModel, 0, -1,
    '', -1, 'TargetAnchorSentence', ch2Start), null);
});

test('localFractionFromCloudEntry reads entry.progress and delegates to SyncRules.remotePosition', () => {
  const { model } = makeModel();
  const entry = JsonNode.object();
  entry.set('progress', JsonNode.string('37.5'));
  entry.set('readText', JsonNode.string('TargetAnchorSentence'));
  entry.set('readPage', JsonNode.number(2));

  for (const format of ['TXT', 'EPUB', 'MOBI', 'PDF', 'CBZ']) {
    for (const pageCount of [0, 10]) {
      const got = localFractionFromCloudEntry(format, entry, model, pageCount);
      const expected = localFractionFromCloud(format, 37.5, entry, model, pageCount);
      assert.equal(got, expected);
      const direct = SyncRules.remotePosition(format, pageCount, entry, 37.5, model);
      assert.equal(got, direct);
    }
  }

  const missing = JsonNode.object();
  assert.equal(localFractionFromCloudEntry('EPUB', missing, model, 0), 0);
  assert.equal(localFractionFromCloudEntry('PDF', missing, null, 10), 0);

  const numeric = JsonNode.object();
  numeric.set('progress', JsonNode.number(50));
  assert.equal(localFractionFromCloudEntry('PDF', numeric, null, 10), 0.5);
});

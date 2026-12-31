import test from 'node:test';
import assert from 'node:assert/strict';
import {
  characterProgressToCloudPercent,
  cloudPageIndex,
  cloudPercentToCharacterProgress,
  shouldApplyCloudPosition,
} from '../entry/src/main/ets/model/SyncProgressRules.ts';
import { ReaderProgress } from '../entry/src/main/ets/model/LibraryModels.ts';
import { HtmlText, ZenTextLocator } from 'easyread_core';

test('cloud position applies only when the same reader did not turn a page', () => {
  const open = 0.4;
  assert.equal(shouldApplyCloudPosition(0.4, open, open, true), false);
  assert.equal(shouldApplyCloudPosition(0.4005, open, open, true), false);
  assert.equal(shouldApplyCloudPosition(0.55, open, open, true), true);
  assert.equal(shouldApplyCloudPosition(0.3, open, open, true), true);
  // User turned a page during sync: local screen position wins.
  assert.equal(shouldApplyCloudPosition(0.55, open, 0.405, true), false);
  assert.equal(shouldApplyCloudPosition(0.55, open, open, false), false);
  assert.equal(shouldApplyCloudPosition(0.55, open, open, true, true), false);
});

test('page-based cloud positions map onto valid page indices', () => {
  assert.equal(cloudPageIndex(0, 10), 0);
  assert.equal(cloudPageIndex(1, 10), 9);
  assert.equal(cloudPageIndex(0.5, 11), 5);
  assert.equal(cloudPageIndex(2, 11), 10);
  assert.equal(cloudPageIndex(-1, 11), 0);
  assert.equal(cloudPageIndex(0.5, 1), 0);
});

test('cloud percent conversion uses core ZenTextLocator rather than window character percent', () => {
  const passage = (start, count) =>
    Array.from({ length: count }, (_, i) => `(${start + i})节`).join('。');
  const model = HtmlText.buildTextModel([
    passage(1, 6),
    passage(100, 60),
    passage(300, 20),
  ]);
  const modelProgress = 0.55;
  const payload = ZenTextLocator.locate(modelProgress, model);
  assert.ok(payload !== null);
  const fromHelper = characterProgressToCloudPercent(modelProgress, '', model);
  assert.ok(fromHelper !== null);
  assert.ok(Math.abs(fromHelper - payload.percent / 100) < 1e-9);

  const restored = cloudPercentToCharacterProgress(payload.percent, payload.readText, false, model);
  assert.ok(restored !== null);
  const targetOffset = Math.min(Math.max(Math.round(modelProgress * model.totalLength), 0), model.totalLength - 1);
  const expectedOffsetProgress = targetOffset / model.totalLength;
  assert.ok(Math.abs(restored - expectedOffsetProgress) <= 1 / model.totalLength);

  // For the same chapter table ReaderProgress approximates the same chapter
  // weighting, while a window's local progress is a different coordinate.
  const chapters = model.chapters.map((chapter) => ({
    progress: chapter.start / model.totalLength,
    title: '',
    anchorId: '',
    locatorText: '',
    level: 0,
    pageIndex: -1,
  }));
  const chapterWeightedPercent = ReaderProgress.percent(modelProgress, chapters);
  assert.ok(Math.abs(chapterWeightedPercent - payload.percent / 100) < 0.02);
  const windowBase = 0.3;
  const windowSpan = 0.1;
  const localWindowProgress = 0.8;
  const globalCharacterProgress = windowBase + windowSpan * localWindowProgress;
  const windowCloudPercent = characterProgressToCloudPercent(globalCharacterProgress, '', model);
  assert.ok(windowCloudPercent !== null);
  assert.ok(Math.abs(windowCloudPercent - localWindowProgress) > 0.05);
  assert.equal(cloudPercentToCharacterProgress(30, '', false, null), null);
  assert.equal(characterProgressToCloudPercent(0.3, '', null), null);
});

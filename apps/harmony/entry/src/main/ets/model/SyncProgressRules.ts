import { TextModel, ZenTextLocator } from 'easyread_core';

/**
 * Cloud progress is applied only when the same book is still on screen and the
 * reader did not move during the sync. Local page turns win over cloud pulls.
 */
export function shouldApplyCloudPosition(cloudPosition: number, openProgress: number,
  currentProgress: number, sameBookStillOpen: boolean, cancelled: boolean = false): boolean {
  if (cancelled || !sameBookStillOpen) {
    return false;
  }
  if (Math.abs(cloudPosition - openProgress) <= 0.001) {
    return false;
  }
  return Math.abs(currentProgress - openProgress) < 0.001;
}

export function cloudPageIndex(cloudPosition: number, pageCount: number): number {
  if (pageCount <= 1) {
    return 0;
  }
  return Math.min(Math.max(Math.round(cloudPosition * (pageCount - 1)), 0), pageCount - 1);
}

/** Cloud snapshots store ZenTextLocator percentages; never convert them with window offsets. */
export function cloudPercentToCharacterProgress(percent: number, readText: string,
  searchNeighbor: boolean, model: TextModel | null): number | null {
  if (model === null) {
    return null;
  }
  return ZenTextLocator.progressFromPercent(percent, readText, searchNeighbor, model);
}

export function characterProgressToCloudPercent(characterProgress: number,
  locator: string, model: TextModel | null): number | null {
  if (model === null || model.totalLength <= 0 || model.chapters.length === 0) {
    return null;
  }
  const clamped = Math.min(Math.max(characterProgress, 0), 1);
  if (locator.length > 0) {
    const anchored = ZenTextLocator.locateByText(locator, clamped, model);
    if (anchored !== null) {
      return Math.min(Math.max(anchored.percent / 100, 0), 1);
    }
  }
  const payload = ZenTextLocator.locate(clamped, model);
  return payload !== null ? Math.min(Math.max(payload.percent / 100, 0), 1) : null;
}

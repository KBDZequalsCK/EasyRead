/**
 * Bridge-friendly reading-position percentage helpers wrapping SyncRules so
 * JSC/host bridges (e.g. macOS Swift avoiding duplicate ZenPositionRules logic)
 * can compute positions in JS and hand back plain numbers or JSON strings.
 *
 * Kept in sync/ (not parser/) because it calls SyncRules.
 */
import { TextModel } from '../parser/BookTypes';
import { JsonNode } from '../parser/ZenJson';
import { SyncRules, ZenPositionRequest } from './SyncRules';
import { BookFormats, ZenPositionPayload } from './ZenModels';
import { ZenTextLocator } from './ZenTextLocator';

function normalizePositionFormat(format: string): string {
  return format.trim().toUpperCase();
}

/**
 * Computes the Zen progress `percent` (0-100) for a local reading position by
 * calling SyncRules.positionPayload and returning payload.percent.
 *
 * - `format`: case-insensitive format name ('TXT', 'EPUB', 'PDF', 'CBZ', ...).
 * - `localFraction`: local progress fraction in [0, 1] (clamped by SyncRules).
 * - `model`: core TextModel for text books, or null (text with null model -> null).
 * - `pageCount`: total pages for PDF/CBZ; PDF/CBZ with pageCount <= 1 -> null.
 * - `shownPercent`: shelf display fraction in [0, 1] (pass -1 when unknown, in
 *   which case SyncRules keeps the text locator's own percent). For PDF/CBZ
 *   SyncRules ignores shownPercent and uses the native page percentage.
 * - `locatorText` / `locatorProgress`: optional saved cloud locator passed to
 *   SyncRules.positionPayload (defaults keep the pure-ratio behaviour).
 * - `localTextAnchor` / `localTextAnchorProgress`: optional host-local anchor
 *   (macOS shelf anchor) tried before `locatorText` when its progress is within
 *   0.01 of `localFraction`. Ignored for PDF/CBZ.
 * Returns null when SyncRules.positionPayload returns null (never fabricates a
 * page-based position when page count is unknown).
 */
export function positionPercentFromLocal(format: string, localFraction: number,
  model: TextModel | null, pageCount: number, shownPercent: number,
  locatorText: string = '', locatorProgress: number = -1,
  localTextAnchor: string = '', localTextAnchorProgress: number = -1): number | null {
  const payload = positionPayloadWithLocalAnchor(format, localFraction, model, pageCount,
    shownPercent, locatorText, locatorProgress, localTextAnchor, localTextAnchorProgress);
  return payload !== null ? payload.percent : null;
}

/**
 * Full ZenPositionPayload variant of positionPercentFromLocal supporting both
 * the kernel locator (`locatorText` / `locatorProgress`) and an optional
 * host-local anchor (`localTextAnchor` / `localTextAnchorProgress`) that takes
 * priority when within 0.01 of `localFraction`.
 *
 * PDF and CBZ always delegate straight to SyncRules.positionPayload (native
 * page math, `pageCount <= 1` -> null). Text books without a model -> null.
 */
export function positionPayloadWithLocalAnchor(format: string, localFraction: number,
  model: TextModel | null, pageCount: number, shownPercent: number,
  locatorText: string = '', locatorProgress: number = -1,
  localTextAnchor: string = '', localTextAnchorProgress: number = -1): ZenPositionPayload | null {
  const normalized = normalizePositionFormat(format);
  if (normalized === 'PDF' || BookFormats.isComic(normalized) || model === null ||
    model.totalLength <= 0 || model.chapters.length === 0 ||
    localTextAnchor.length === 0 || localTextAnchorProgress < 0) {
    return SyncRules.positionPayload(new ZenPositionRequest(normalized, pageCount,
      localFraction, locatorText, locatorProgress, shownPercent), model);
  }
  const clamped = Math.min(Math.max(localFraction, 0), 1);
  if (Math.abs(localTextAnchorProgress - clamped) <= 0.01) {
    const anchored = ZenTextLocator.locateByText(localTextAnchor, clamped, model);
    if (anchored !== null) {
      if (shownPercent >= 0) {
        anchored.percent = Math.min(Math.max(shownPercent * 100, 0), 100);
      }
      return anchored;
    }
  }
  return SyncRules.positionPayload(new ZenPositionRequest(normalized, pageCount,
    localFraction, locatorText, locatorProgress, shownPercent), model);
}

/**
 * Converts a cloud entry position into a local reading fraction in [0, 1] by
 * calling SyncRules.remotePosition.
 *
 * - `format`: case-insensitive format name ('TXT', 'PDF', 'CBZ', 'MOBI', ...).
 * - `percentValue`: cloud `progress` percentage string/number value in 0-100, or
 *   a negative number (e.g. -1) when the cloud entry has no `progress` field
 *   (same convention as SyncRules.remotePosition). To read it from entryFields:
 *   SyncRules.num(entryFields, 'progress', -1).
 * - `entryFields`: cloud entry JsonNode (readPage / readText fields are read
 *   from it by SyncRules).
 * - `model`: core TextModel for text books (or null to fall back to percent/100).
 * - `pageCount`: local page count for PDF/CBZ page math.
 */
export function localFractionFromCloud(format: string, percentValue: number,
  entryFields: JsonNode, model: TextModel | null, pageCount: number): number {
  return SyncRules.remotePosition(normalizePositionFormat(format), pageCount,
    entryFields, percentValue, model);
}

/**
 * Convenience wrapper around localFractionFromCloud for callers holding a
 * cloud entry JsonNode without a separately extracted percent value: reads
 * `progress` with SyncRules.num(entryFields, 'progress', -1) (same default as
 * ZenSyncEngine when `progress` is absent).
 */
export function localFractionFromCloudEntry(format: string, entryFields: JsonNode,
  model: TextModel | null, pageCount: number): number {
  return localFractionFromCloud(format, SyncRules.num(entryFields, 'progress', -1),
    entryFields, model, pageCount);
}

import { TextChapter, TextModel } from '../parser/BookTypes';
import { ZenPositionPayload } from './ZenModels';

class CollapsedText {
  text: string = '';
  /** Flat [collapsedIndex, nextOriginalIndex] pairs, one per 64 collapsed chars. */
  checkpoints: number[] = [];
}

export class ZenTextLocator {
  static locate(progress: number, model: TextModel): ZenPositionPayload | null {
    if (model.totalLength <= 0 || model.chapters.length === 0) {
      return null;
    }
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
    const payload = new ZenPositionPayload();
    payload.percent = Math.min(Math.max(percent, 0), 100);
    payload.readPage = offset;
    payload.readChapter = chapterIndex;
    payload.readText = ZenTextLocator.snippet(chapter.text, offset);
    return payload;
  }

  static locateByText(readText: string, nearProgress: number, model: TextModel): ZenPositionPayload | null {
    const needle = readText.trim();
    if (needle.length === 0 || model.totalLength <= 0 || model.chapters.length === 0) {
      return null;
    }
    const target = Math.min(Math.max(nearProgress, 0), 1) * model.totalLength;
    let bestChapter = 0;
    let bestOffset = 0;
    let bestDistance = Number.MAX_VALUE;

    const consider = (chapterIndex: number, offset: number): void => {
      const absolute = model.chapters[chapterIndex].start + offset;
      const distance = Math.abs(absolute - target);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestChapter = chapterIndex;
        bestOffset = offset;
      }
    };

    for (let index = 0; index < model.chapters.length; index++) {
      if (bestDistance === 0) {
        break;
      }
      const chapter = model.chapters[index];
      const text = chapter.text;
      if (text.length === 0) {
        continue;
      }
      const chapterStart = chapter.start;
      let from = 0;
      while (from < text.length) {
        const found = text.indexOf(needle, from);
        if (found < 0) {
          break;
        }
        consider(index, found);
        if (bestDistance === 0) {
          break;
        }
        // For absolute >= target distance grows monotonically with `found`,
        // and consider() only accepts strictly smaller distances.
        const absolute = chapterStart + found;
        if (absolute >= target && absolute - target >= bestDistance) {
          break;
        }
        from = found + Math.max(needle.length, 1);
      }
    }

    if (bestDistance === Number.MAX_VALUE) {
      const collapsedNeedle = ZenTextLocator.collapseWhitespace(needle);
      const needleText = collapsedNeedle.text;
      if (needleText.length > 0) {
        const needleStep = Math.max(needleText.length, 1);
        for (let index = 0; index < model.chapters.length; index++) {
          if (bestDistance === 0) {
            break;
          }
          const chapter = model.chapters[index];
          if (chapter.text.length === 0) {
            continue;
          }
          // Original offsets are >= 0 and strictly increase with `found`.
          if (chapter.start > target && chapter.start - target >= bestDistance) {
            continue;
          }
          const collapsed = ZenTextLocator.collapseWhitespace(chapter.text);
          if (collapsed.text.length === 0) {
            continue;
          }
          const chapterStart = chapter.start;
          let from = 0;
          while (from < collapsed.text.length) {
            const found = collapsed.text.indexOf(needleText, from);
            if (found < 0) {
              break;
            }
            const originalOffset = ZenTextLocator.collapsedOffsetAt(collapsed, chapter.text, found);
            consider(index, originalOffset);
            if (bestDistance === 0) {
              break;
            }
            const pos = chapterStart + originalOffset;
            if (pos >= target && pos - target >= bestDistance) {
              break;
            }
            from = found + needleStep;
          }
        }
      }
    }

    if (bestDistance === Number.MAX_VALUE) {
      return null;
    }
    const chapter = model.chapters[bestChapter];
    const chapterLength = Math.max(chapter.length, 1);
    const percent = (bestChapter + bestOffset / chapterLength) / Math.max(model.chapters.length, 1) * 100;
    const payload = new ZenPositionPayload();
    payload.percent = Math.min(Math.max(percent, 0), 100);
    payload.readPage = bestOffset;
    payload.readChapter = bestChapter;
    payload.readText = needle;
    return payload;
  }

  static progressFromPercent(percent: number, readText: string,
    searchNeighborChapters: boolean, model: TextModel): number | null {
    if (model.totalLength <= 0 || model.chapters.length === 0) {
      return null;
    }
    const clamped = Math.min(Math.max(percent, 0), 100);
    const chapterPosition = clamped / 100 * model.chapters.length;
    let chapterIndex = Math.min(Math.max(Math.floor(chapterPosition), 0), model.chapters.length - 1);
    if (chapterPosition >= model.chapters.length) {
      chapterIndex = model.chapters.length - 1;
    }
    const fraction = Math.min(Math.max(chapterPosition - chapterIndex, 0), 1);
    let chapter = model.chapters[chapterIndex];
    let offsetInChapter = Math.min(
      Math.round(fraction * Math.max(chapter.length, 1)),
      chapter.length
    );
    const snippet = readText;
    if (snippet.length > 0) {
      const found = chapter.text.indexOf(snippet);
      if (found >= 0) {
        offsetInChapter = found;
      } else if (searchNeighborChapters) {
        const deltas: number[] = [-3, -2, -1, 1, 2, 3];
        for (let i = 0; i < deltas.length; i++) {
          const neighborIndex = chapterIndex + deltas[i];
          if (neighborIndex < 0 || neighborIndex >= model.chapters.length) {
            continue;
          }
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

  private static snippet(text: string, offset: number): string {
    if (text.length === 0) {
      return '';
    }
    const start = Math.min(Math.max(offset, 0), text.length - 1);
    const windowText = text.substring(start, Math.min(text.length, start + 64));
    const trimmed = windowText.replace(/^[\s\u3000]+/, '');
    return trimmed.substring(0, 12);
  }

  private static collapseWhitespace(text: string): CollapsedText {
    const result = new CollapsedText();
    const chunks: string[] = [];
    let piece: string[] = [];
    let collapsedLength = 0;
    let lastCheckpointCollapsed = 0;
    let pendingSpace = false;
    const length = text.length;
    for (let i = 0; i < length; i++) {
      const ch = text.charAt(i);
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\u3000') {
        if (collapsedLength > 0) {
          pendingSpace = true;
        }
        continue;
      }
      if (collapsedLength === 0 && result.checkpoints.length === 0) {
        result.checkpoints.push(0, i);
      }
      if (pendingSpace) {
        piece.push(' ');
        collapsedLength += 1;
        pendingSpace = false;
      }
      piece.push(ch);
      collapsedLength += 1;
      if (collapsedLength - lastCheckpointCollapsed >= 64) {
        // Snapshot state right after a non-space char: next original char to
        // examine is i + 1, pendingSpace is false, collapsed length > 0.
        // Distance-based spacing guarantees a checkpoint at least every 65
        // collapsed chars regardless of space/non-space parity.
        result.checkpoints.push(collapsedLength, i + 1);
        lastCheckpointCollapsed = collapsedLength;
      }
      if (piece.length >= 8192) {
        chunks.push(piece.join(''));
        piece = [];
      }
    }
    if (piece.length > 0) {
      chunks.push(piece.join(''));
    }
    result.text = chunks.join('');
    return result;
  }

  /**
   * Exact equivalent of the legacy per-character offsets[target], replaying at
   * most 64 collapsed characters from the nearest preceding checkpoint.
   */
  private static collapsedOffsetAt(collapsed: CollapsedText, originalText: string, target: number): number {
    const checkpoints = collapsed.checkpoints;
    let low = 0;
    let high = checkpoints.length / 2 - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (checkpoints[mid * 2] <= target) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    let ci = checkpoints.length >= 2 ? checkpoints[low * 2] : 0;
    let oi = checkpoints.length >= 2 ? checkpoints[low * 2 + 1] : 0;
    let pendingSpace = false;
    const length = originalText.length;
    while (oi < length) {
      const ch = originalText.charAt(oi);
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\u3000') {
        pendingSpace = true;
        oi += 1;
        continue;
      }
      if (pendingSpace) {
        if (ci === target) {
          return Math.max(oi - 1, 0);
        }
        ci += 1;
        pendingSpace = false;
        if (ci > target) {
          break;
        }
      }
      if (ci === target) {
        return oi;
      }
      ci += 1;
      oi += 1;
    }
    return Math.min(oi, length);
  }
}

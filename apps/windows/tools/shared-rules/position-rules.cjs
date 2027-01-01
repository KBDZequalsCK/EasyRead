// GENERATED from packages/spec/position-rule.mjs by tools/sync-shared-rules.mjs -- do not edit
'use strict';

/**
 * Reference implementation of the reading-position rules in PROTOCOL.md §2.4.
 *
 * Written with plain JavaScript and no client imports, so the golden vectors in
 * fixtures/position-semantics.json are checked against an independent baseline.
 * Every client runs the same cases against its own position code.
 */

function numField(obj, key, fallback) {
  if (!obj || typeof obj !== 'object') return fallback;
  const value = obj[key];
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Number(value.trim());
    return Number.isNaN(parsed) ? fallback : parsed;
  }
  return fallback;
}

function intField(obj, key, fallback) {
  return Math.trunc(numField(obj, key, fallback));
}

function strField(obj, key, fallback) {
  if (!obj || typeof obj !== 'object') return fallback;
  return typeof obj[key] === 'string' ? obj[key] : fallback;
}

function clamp(value, low, high) {
  return Math.min(Math.max(value, low), high);
}

function collapseWhitespace(text) {
  let builder = '';
  const offsets = [];
  let pendingSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\u3000') {
      if (builder.length > 0) pendingSpace = true;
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

function snippet(text, offset) {
  if (text.length === 0) return '';
  const start = clamp(offset, 0, text.length - 1);
  const windowText = text.substring(start, Math.min(text.length, start + 64));
  const trimmed = windowText.replace(/^[\s\u3000]+/, '');
  return trimmed.substring(0, 12);
}

function validModel(model) {
  return model !== null && model !== undefined &&
    Array.isArray(model.chapters) && model.chapters.length > 0 && model.totalLength > 0;
}

function locate(progress, model) {
  if (!validModel(model)) return null;
  const clamped = clamp(progress, 0, 1);
  const target = clamp(Math.round(clamped * model.totalLength), 0, model.totalLength - 1);
  let chapterIndex = 0;
  for (let i = 0; i < model.chapters.length; i++) {
    if (target >= model.chapters[i].start) {
      chapterIndex = i;
    } else {
      break;
    }
  }
  const chapter = model.chapters[chapterIndex];
  const chapterLength = Math.max(chapter.length, 1);
  const offset = clamp(target - chapter.start, 0, Math.max(chapter.length - 1, 0));
  const percent = (chapterIndex + offset / chapterLength) / Math.max(model.chapters.length, 1) * 100;
  return {
    percent: clamp(percent, 0, 100),
    readPage: offset,
    readChapter: chapterIndex,
    readText: snippet(chapter.text, offset),
  };
}

function locateByText(readText, nearProgress, model) {
  if (!validModel(model)) return null;
  const needle = String(readText || '').trim();
  if (needle.length === 0) return null;
  const target = clamp(nearProgress, 0, 1) * model.totalLength;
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
    const collapsedNeedle = collapseWhitespace(needle).text;
    if (collapsedNeedle.length > 0) {
      for (let index = 0; index < model.chapters.length; index++) {
        const collapsed = collapseWhitespace(model.chapters[index].text);
        if (collapsed.text.length === 0) continue;
        let from = 0;
        while (from < collapsed.text.length) {
          const found = collapsed.text.indexOf(collapsedNeedle, from);
          if (found < 0) break;
          if (found < collapsed.offsets.length) {
            consider(index, collapsed.offsets[found]);
          }
          from = found + Math.max(collapsedNeedle.length, 1);
        }
      }
    }
  }

  if (bestDistance === Number.MAX_VALUE) return null;
  const chapter = model.chapters[bestChapter];
  const chapterLength = Math.max(chapter.length, 1);
  const percent = (bestChapter + bestOffset / chapterLength) / Math.max(model.chapters.length, 1) * 100;
  return {
    percent: clamp(percent, 0, 100),
    readPage: bestOffset,
    readChapter: bestChapter,
    readText: needle,
  };
}

function progressFromPercent(percent, readText, searchNeighborChapters, model) {
  if (!validModel(model)) return null;
  const clamped = clamp(percent, 0, 100);
  const chapterPosition = clamped / 100 * model.chapters.length;
  let chapterIndex = clamp(Math.floor(chapterPosition), 0, model.chapters.length - 1);
  if (chapterPosition >= model.chapters.length) {
    chapterIndex = model.chapters.length - 1;
  }
  const fraction = clamp(chapterPosition - chapterIndex, 0, 1);
  let chapter = model.chapters[chapterIndex];
  let offsetInChapter = Math.min(
    Math.round(fraction * Math.max(chapter.length, 1)),
    chapter.length
  );
  if (readText && readText.length > 0) {
    const found = chapter.text.indexOf(readText);
    if (found >= 0) {
      offsetInChapter = found;
    } else if (searchNeighborChapters) {
      const deltas = [-3, -2, -1, 1, 2, 3];
      for (let i = 0; i < deltas.length; i++) {
        const neighborIndex = chapterIndex + deltas[i];
        if (neighborIndex < 0 || neighborIndex >= model.chapters.length) continue;
        const neighbor = model.chapters[neighborIndex];
        const neighborFound = neighbor.text.indexOf(readText);
        if (neighborFound >= 0) {
          chapter = neighbor;
          offsetInChapter = neighborFound;
          break;
        }
      }
    }
  }
  const offset = Math.min(chapter.start + offsetInChapter, model.totalLength - 1);
  return clamp(offset / model.totalLength, 0, 1);
}

function withShownPercent(shownPercent, payload) {
  if (payload !== null && shownPercent >= 0) {
    payload.percent = clamp(shownPercent * 100, 0, 100);
  }
  return payload;
}

function positionPayload(input, model) {
  if (input.format === 'PDF' || input.format === 'CBZ') {
    let count = input.pageCount;
    if (count <= 1) count = 0;
    if (count <= 1) return null;
    const page = clamp(Math.round(input.progress * (count - 1)), 0, count - 1);
    // A page-based book has no separate display percentage: `progress` is
    // the native one, so the reading end can recover the page from
    // `readPage` and the local page count.
    return {
      percent: (page + 1) / count * 100,
      readPage: page,
      readChapter: 0,
      readText: '',
    };
  }
  if (!validModel(model)) return null;
  const clamped = clamp(input.progress, 0, 1);
  if (input.locatorText.length > 0 && input.locatorProgress >= 0 &&
    Math.abs(input.locatorProgress - clamped) <= 0.01) {
    const anchored = locateByText(input.locatorText, clamped, model);
    if (anchored !== null) return withShownPercent(input.shownPercent, anchored);
  }
  return withShownPercent(input.shownPercent, locate(clamped, model));
}

function remotePosition(format, pageCount, entry, percent, model) {
  if (format === 'PDF' || format === 'CBZ') {
    const page = intField(entry, 'readPage', -1);
    if (page >= 0 && pageCount > 1) {
      return clamp(page / (pageCount - 1), 0, 1);
    }
    return percent >= 0 ? clamp(percent / 100, 0, 1) : 0;
  }
  if (percent <= 0) return 0;
  if (percent >= 100) return 1;
  if (validModel(model)) {
    const readText = strField(entry, 'readText', '');
    const neighbor = format === 'MOBI' || format === 'AZW' || format === 'AZW3';
    const converted = progressFromPercent(percent, readText, neighbor, model);
    if (converted !== null) return converted;
  }
  return clamp(percent / 100, 0, 1);
}

function zenPercent(entry) {
  const value = numField(entry, 'progress', -1);
  return value >= 0 ? value : -1;
}

function percentString(value) {
  return String(clamp(value, 0, 100));
}

function neighborSearch(format) {
  return format === 'MOBI' || format === 'AZW' || format === 'AZW3';
}

function evaluatePositionCase(testCase, models) {
  const input = testCase.input || {};
  const model = input.model === null || input.model === undefined
    ? null
    : (typeof input.model === 'string' ? models[input.model] : input.model);
  const format = input.format || 'EPUB';
  if (testCase.op === 'payload') {
    const payload = positionPayload({
      format,
      pageCount: input.pageCount !== undefined ? input.pageCount : 0,
      progress: input.progress !== undefined ? input.progress : 0,
      locatorText: input.locatorText || '',
      locatorProgress: input.locatorProgress !== undefined ? input.locatorProgress : -1,
      shownPercent: input.shownPercent !== undefined ? input.shownPercent : -1,
    }, model);
    if (payload === null) return { payload: null };
    return {
      payload: {
        percent: payload.percent,
        readPage: payload.readPage,
        readChapter: payload.readChapter,
        readText: payload.readText,
      },
    };
  }
  if (testCase.op === 'remote') {
    const entry = {};
    if (Object.prototype.hasOwnProperty.call(input, 'entryProgress')) {
      if (input.entryProgress !== null) entry.progress = input.entryProgress;
    } else {
      entry.progress = String(input.percent !== undefined ? input.percent : 0);
    }
    if (input.readPage !== undefined && input.readPage !== null) entry.readPage = input.readPage;
    entry.readText = input.readText || '';
    const percent = zenPercent(entry);
    return {
      fraction: remotePosition(format, input.pageCount !== undefined ? input.pageCount : 0, entry, percent, model),
    };
  }
  throw new Error(`unknown position vector op: ${testCase.op}`);
}

const neighborForFormat = neighborSearch;

module.exports = {
  evaluatePositionCase,
  locate,
  locateByText,
  neighborForFormat,
  neighborSearch,
  percentString,
  positionPayload,
  progressFromPercent,
  remotePosition,
  zenPercent,
};

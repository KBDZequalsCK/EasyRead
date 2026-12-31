'use strict';

/**
 * Validation rules for the `library:progress` IPC channel. Kept pure so Node
 * tests can exercise them without importing electron/app side effects.
 */

const MAX_PAGE_COUNT = 10000000;

function clampFraction(value) {
  return Math.min(1, Math.max(0, value));
}

function isValidPage(value) {
  return Number.isInteger(value) && value > 0 && value <= MAX_PAGE_COUNT;
}

/**
 * Returns a plain patch containing only safe fields to write, or null when the
 * write must be rejected outright. Non-finite progress values are omitted so
 * the stored value is left untouched; a patch with nothing writable is null.
 */
function sanitizeProgressPatch(payload) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload) ||
    typeof payload.id !== 'string' ||
    !payload.id
  ) {
    return null;
  }

  const patch = { id: payload.id };

  if (payload.progress !== undefined) {
    if (typeof payload.progress === 'number' && Number.isFinite(payload.progress)) {
      patch.progress = clampFraction(payload.progress);
    }
  }

  if (payload.textProgress !== undefined) {
    if (payload.textProgress === null) {
      patch.textProgress = null;
    } else if (typeof payload.textProgress === 'number' && Number.isFinite(payload.textProgress)) {
      patch.textProgress = clampFraction(payload.textProgress);
    }
  }

  if (isValidPage(payload.page)) patch.page = payload.page;
  if (isValidPage(payload.pages)) patch.pages = payload.pages;

  if (typeof payload.layoutKey === 'string' && payload.layoutKey) {
    patch.layoutKey = payload.layoutKey.slice(0, 200);
  }
  if (typeof payload.snippet === 'string' && payload.snippet) {
    patch.snippet = payload.snippet.slice(0, 500);
  }

  const hasField =
    patch.progress !== undefined ||
    patch.textProgress !== undefined ||
    patch.page !== undefined ||
    patch.pages !== undefined ||
    patch.layoutKey !== undefined ||
    patch.snippet !== undefined;
  return hasField ? patch : null;
}

/** Apply a validated progress payload to one shelf book record. */
function applyProgressPatch(book, payload) {
  if (!book || typeof book !== 'object') return false;
  const patch = sanitizeProgressPatch(payload);
  if (!patch || patch.id !== book.id) return false;

  if (patch.progress !== undefined) book.progress = patch.progress;
  if (patch.textProgress !== undefined) book.textProgress = patch.textProgress;
  book.progressUpdatedAt = Date.now();
  book.positionSource = 'local';
  if (patch.page !== undefined) book.pageNumber = patch.page;
  if (patch.pages !== undefined) book.pageCount = patch.pages;
  if (patch.layoutKey !== undefined) book.layoutKey = patch.layoutKey;
  if (patch.snippet !== undefined) book.anchorText = patch.snippet;
  return true;
}

module.exports = { sanitizeProgressPatch, applyProgressPatch, MAX_PAGE_COUNT };

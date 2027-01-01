'use strict';

/**
 * TextModel for sync position rules. `books.prepare()` writes `model.json`
 * alongside `index.html` from the sanitized reader page DOM, so the sync hot
 * path only reads a precomputed JSON file and never re-parses a whole book DOM.
 */

const fs = require('fs');
const path = require('path');
const books = require('./books');
const core = require('./text-model-core');

/**
 * How many text models stay cached.
 *
 * A model holds the whole text of a book, so the cache is deliberately small:
 * a sync run works on one book at a time and releases its models when it is
 * done (see WindowsSyncHost.clearModels).
 */
const MODEL_CACHE_LIMIT = 6;
const modelCache = new Map();

function cachedModel(key) {
  if (!modelCache.has(key)) return { hit: false, model: null };
  const model = modelCache.get(key);
  modelCache.delete(key);
  modelCache.set(key, model);
  return { hit: true, model };
}

function storeModel(key, model) {
  modelCache.delete(key);
  modelCache.set(key, model);
  while (modelCache.size > MODEL_CACHE_LIMIT) {
    const oldest = modelCache.keys().next().value;
    modelCache.delete(oldest);
  }
}

function modelRecordValid(data, preparedKey) {
  if (
    !data ||
    typeof data !== 'object' ||
    data.version !== core.MODEL_VERSION ||
    data.cacheVersion !== books.CACHE_VERSION ||
    data.key !== preparedKey ||
    !Array.isArray(data.chapters) ||
    !Number.isFinite(data.totalLength) ||
    data.totalLength < 0
  ) {
    return false;
  }
  return data.chapters.every(
    (chapter) =>
      chapter &&
      typeof chapter === 'object' &&
      typeof chapter.text === 'string' &&
      Number.isFinite(chapter.start) &&
      Number.isFinite(chapter.length)
  );
}

/** Returns `{ chapters, totalLength }` for a valid file, or undefined when missing/stale/corrupt. */
async function readStoredModel(modelPath, preparedKey) {
  try {
    const raw = await fs.promises.readFile(modelPath, 'utf8');
    const data = JSON.parse(raw);
    if (!modelRecordValid(data, preparedKey)) return undefined;
    return { chapters: data.chapters, totalLength: data.totalLength };
  } catch {
    return undefined;
  }
}

/**
 * TextModel for a non-PDF, non-comic book, or null when it cannot be built.
 * Caches by path/size/mtime across a sync run (small LRU).
 */
async function textModelFor(book) {
  if (!book || typeof book.path !== 'string' || !book.path) return null;
  const format = String(book.format || '').toLowerCase() || path.extname(book.path).slice(1).toLowerCase();
  if (format === 'pdf' || format === 'cbz' || format === 'comic') return null;
  try {
    const stat = await fs.promises.stat(book.path);
    const key = `${book.path}|${stat.size}|${Math.round(stat.mtimeMs)}`;
    const cached = cachedModel(key);
    if (cached.hit) return cached.model;

    const prepared = await books.prepare(book.path, { stat });
    if (!prepared || (prepared.kind && prepared.kind !== 'text')) {
      storeModel(key, null);
      return null;
    }

    const outDir = path.join(books.cacheRoot(), prepared.key);
    const modelPath = path.join(outDir, 'model.json');
    const stored = await readStoredModel(modelPath, prepared.key);
    if (stored !== undefined) {
      const result = stored.totalLength > 0 ? stored : null;
      storeModel(key, result);
      return result;
    }

    // Legacy cache directory without model.json (or a corrupted one): rebuild
    // once asynchronously, write model.json back, and never repeat on hit.
    await new Promise((resolve) => setImmediate(resolve));
    const html = await fs.promises.readFile(path.join(outDir, 'index.html'), 'utf8');
    const model = await core.modelFromPageHTML(html, prepared.chapters);
    const record = {
      version: core.MODEL_VERSION,
      cacheVersion: books.CACHE_VERSION,
      key: prepared.key,
      chapters: model.chapters,
      totalLength: model.totalLength,
    };
    try {
      await fs.promises.writeFile(modelPath, JSON.stringify(record), 'utf8');
    } catch {
      /* cache writeback is best effort */
    }
    const result = model.totalLength > 0 ? { chapters: model.chapters, totalLength: model.totalLength } : null;
    storeModel(key, result);
    return result;
  } catch {
    return null;
  }
}

/** Drops every cached model; a sync run calls this when it ends. */
function clearCache() {
  modelCache.clear();
}

module.exports = {
  textModelFor,
  modelFromPageHTML: core.modelFromPageHTML,
  clearCache,
  MODEL_CACHE_LIMIT,
  _test: {
    clearCache,
    cacheSize: () => modelCache.size,
  },
};

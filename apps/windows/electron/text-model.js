'use strict';

/**
 * Builds the sync text model (`TextModel`) for a Windows book from the rendered
 * page DOM and chapter anchors.
 *
 * The text extraction mirrors pager.js buildTextIndex() character for character
 * (same block separators and skipped tags), so `model.totalLength` matches the
 * reader's `state.textLength` and model character fractions line up with the
 * reader's `textProgress` and `goToTextFraction()`.
 */

const fs = require('fs');
const path = require('path');
const books = require('./books');
const { loadDom } = require('./formats/dom');

const BLOCK_TAGS = /^(P|DIV|H1|H2|H3|H4|H5|H6|LI|TR|BLOCKQUOTE|SECTION|ARTICLE|PRE|FIGURE)$/;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
const MODEL_CACHE_LIMIT = 32;
const modelCache = new Map();

/** Full concatenated text of a DOM subtree using pager.js's break rules. */
function collectTextIndex(root) {
  const parts = [];
  const elementStarts = new Map();
  const byId = new Map();
  const byName = new Map();
  let length = 0;

  const addBreak = () => {
    parts.push('\n');
    length += 1;
  };

  const walk = (element) => {
    let child = element.firstChild;
    while (child) {
      if (child.nodeType === 3) {
        const value = child.nodeValue || '';
        if (value.length) {
          parts.push(value);
          length += value.length;
        }
      } else if (child.nodeType === 1) {
        const tag = String(child.tagName || '').toUpperCase();
        if (!SKIP_TAGS.has(tag)) {
          elementStarts.set(child, length);
          const id = typeof child.getAttribute === 'function' ? child.getAttribute('id') : '';
          const name = typeof child.getAttribute === 'function' ? child.getAttribute('name') : '';
          if (id && !byId.has(id)) byId.set(id, child);
          if (name && !byName.has(name)) byName.set(name, child);
          if (tag === 'BR') {
            addBreak();
          } else {
            walk(child);
            if (BLOCK_TAGS.test(tag)) addBreak();
          }
        }
      }
      child = child.nextSibling;
    }
  };

  walk(root);
  return { text: parts.join(''), elementStarts, byId, byName, length };
}

function findDescendant(root, predicate) {
  let child = root.firstChild;
  while (child) {
    if (child.nodeType === 1) {
      if (predicate(child)) return child;
      const inner = findDescendant(child, predicate);
      if (inner) return inner;
    }
    child = child.nextSibling;
  }
  return null;
}

const attrOf = (el, name) => (typeof el.getAttribute === 'function' ? el.getAttribute(name) : null) || '';

/** Resolve a chapter anchor to its DOM start offset exactly like pager.js goToAnchor. */
function anchorOffset(anchor, index) {
  if (!anchor) return null;
  const parts = String(anchor).split('::');
  let target = null;
  if (parts.length > 1) {
    const section = index.byId.get(parts[0]);
    if (section) {
      target = (parts[1] && (findDescendant(section, (el) => attrOf(el, 'id') === parts[1]) ||
        findDescendant(section, (el) => attrOf(el, 'name') === parts[1]))) || section;
    }
  } else {
    target = index.byId.get(parts[0]) || index.byName.get(parts[0]) || null;
  }
  if (!target || !index.elementStarts.has(target)) return null;
  return index.elementStarts.get(target);
}

/**
 * Build `{ chapters: [{ text, start, length }], totalLength }` from a page HTML
 * document and `meta.json` chapter links. Chapters partition the text in order;
 * unresolved or out-of-order anchors are skipped.
 */
async function modelFromPageHTML(html, chapters) {
  const dom = await loadDom();
  const doc = dom.parseHTML(String(html || '')).document;
  const root = doc.getElementById('page') || doc.querySelector('[id="page"]') || doc.body;
  if (!root) return { chapters: [], totalLength: 0 };

  const index = collectTextIndex(root);
  const { text, length } = index;
  if (!length) return { chapters: [], totalLength: 0 };

  const bounds = [0];
  for (const chapter of Array.isArray(chapters) ? chapters : []) {
    const anchor = chapter && typeof chapter.anchor === 'string' ? chapter.anchor : '';
    const raw = anchorOffset(anchor, index);
    if (raw === null) continue;
    const offset = Math.min(Math.max(raw, 0), length);
    if (offset > bounds[bounds.length - 1]) bounds.push(offset);
  }
  if (length > bounds[bounds.length - 1]) bounds.push(length);

  const modelChapters = [];
  let cursor = 0;
  for (let i = 0; i + 1 < bounds.length; i++) {
    const slice = text.slice(bounds[i], bounds[i + 1]);
    if (!slice.length) continue;
    modelChapters.push({ text: slice, start: cursor, length: slice.length });
    cursor += slice.length;
  }
  return { chapters: modelChapters, totalLength: cursor };
}

function cachedModel(key) {
  if (!modelCache.has(key)) return { hit: false, model: null };
  return { hit: true, model: modelCache.get(key) };
}

function storeModel(key, model) {
  modelCache.delete(key);
  modelCache.set(key, model);
  while (modelCache.size > MODEL_CACHE_LIMIT) {
    const oldest = modelCache.keys().next().value;
    modelCache.delete(oldest);
  }
}

/**
 * TextModel for a non-PDF, non-comic book, or null when it cannot be built.
 * Uses books.prepare(), so an already rendered book comes straight from the
 * on-disk cache, and caches by path/size/mtime across a sync run.
 */
async function textModelFor(book) {
  if (!book || typeof book.path !== 'string' || !book.path) return null;
  const format = String(book.format || '').toLowerCase() || path.extname(book.path).slice(1).toLowerCase();
  if (format === 'pdf' || format === 'cbz' || format === 'comic') return null;
  try {
    const stat = fs.statSync(book.path);
    const key = `${book.path}|${stat.size}|${Math.round(stat.mtimeMs)}`;
    const cached = cachedModel(key);
    if (cached.hit) return cached.model;
    const prepared = await books.prepare(book.path, {});
    if (prepared && prepared.kind && prepared.kind !== 'text') {
      storeModel(key, null);
      return null;
    }
    const indexPath = path.join(books.cacheRoot(), prepared.key, 'index.html');
    const html = fs.readFileSync(indexPath, 'utf8');
    const model = await modelFromPageHTML(html, prepared.chapters);
    const result = model.totalLength > 0 ? model : null;
    storeModel(key, result);
    return result;
  } catch {
    return null;
  }
}

module.exports = { textModelFor, modelFromPageHTML };

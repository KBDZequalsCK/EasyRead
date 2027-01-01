'use strict';

/**
 * Thin Windows adapter over packages/core DomTextModel (shared-core.cjs).
 * HTML parsing (linkedom via ./formats/dom) and `#page` root selection stay on
 * Windows; pure DOM -> TextModel extraction is shared in core.
 */

const sharedCore = require('./shared-core.cjs');

const MODEL_VERSION = 1;

function modelFromDomRoot(root, chapters) {
  return sharedCore.modelFromDomRoot(root, chapters);
}

async function modelFromPageHTML(html, chapters) {
  const { loadDom } = require('./formats/dom');
  const dom = await loadDom();
  const doc = dom.parseHTML(String(html || '')).document;
  const root = doc.getElementById('page') || doc.querySelector('[id="page"]') || doc.body;
  return modelFromDomRoot(root, chapters);
}

module.exports = { MODEL_VERSION, modelFromDomRoot, modelFromPageHTML };

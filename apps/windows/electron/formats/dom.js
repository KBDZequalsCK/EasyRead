'use strict';

/**
 * DOM helpers.
 *
 * `linkedom` is published as ESM. Loading it through a cached dynamic
 * `import()` keeps the parsers in CommonJS while still using the maintained
 * build across supported Electron Node runtimes.
 */

let modulePromise = null;

function loadDom() {
  if (!modulePromise) {
    modulePromise = import('linkedom');
  }
  return modulePromise;
}

/** Parse a fragment/document as HTML and return the Document. */
async function parseHTMLDocument(html) {
  const dom = await loadDom();
  return dom.parseHTML(String(html)).document;
}

/**
 * Parse real XML. HTML parsing silently rewrites unknown self-closing tags
 * (`<image/>`, `<w:br/>`), which breaks FB2 and WordprocessingML structure.
 */
async function parseXMLDocument(xml) {
  const dom = await loadDom();
  return new dom.DOMParser().parseFromString(String(xml), 'text/xml');
}

module.exports = { loadDom, parseHTMLDocument, parseXMLDocument };

'use strict';

const { parseHTMLDocument } = require('./dom');
const { decodeEntities } = require('./util');

// Active content and elements that can navigate, embed, submit, or load a
// secondary document are removed together with their contents.
const DROP_WITH_CONTENTS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'form',
  'link',
  'meta',
  'base',
  'style',
  'applet',
  'frame',
  'frameset',
  'portal',
  'fencedframe',
  'template',
  'noscript',
  'svg',
  'math',
  'audio',
  'video',
  'source',
  'track',
  'canvas',
  'input',
  'button',
  'select',
  'textarea',
  'option',
  'optgroup',
]);

const ALLOWED_TAGS = new Set([
  'article',
  'section',
  'div',
  'span',
  'p',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'em',
  'strong',
  'b',
  'i',
  'u',
  's',
  'strike',
  'sub',
  'sup',
  'small',
  'big',
  'mark',
  'del',
  'ins',
  'code',
  'pre',
  'blockquote',
  'q',
  'cite',
  'abbr',
  'dfn',
  'time',
  'kbd',
  'samp',
  'var',
  'ruby',
  'rt',
  'rp',
  'bdi',
  'bdo',
  'wbr',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'caption',
  'colgroup',
  'col',
  'figure',
  'figcaption',
  'img',
  'picture',
  'a',
  'font',
  'center',
  'tt',
  'nobr',
  'nav',
  'aside',
  'header',
  'footer',
  'address',
  'details',
  'summary',
]);

const GLOBAL_ATTRIBUTES = new Set(['id', 'class', 'style', 'title', 'lang', 'dir', 'role']);
const TAG_ATTRIBUTES = {
  a: new Set(['href', 'target', 'rel']),
  img: new Set(['src', 'alt', 'width', 'height', 'loading', 'decoding']),
  ol: new Set(['start', 'reversed', 'type']),
  li: new Set(['value']),
  td: new Set(['colspan', 'rowspan', 'headers']),
  th: new Set(['colspan', 'rowspan', 'headers', 'scope']),
  col: new Set(['span']),
  colgroup: new Set(['span']),
  time: new Set(['datetime']),
  font: new Set(['color', 'face', 'size']),
  details: new Set(['open']),
};

function localTagName(element) {
  return String((element && (element.tagName || element.nodeName)) || '').toLowerCase().split(':').pop();
}

function normalizedUrl(value) {
  let text = decodeEntities(String(value || '')).replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
  // Be conservative about nested encoding. Browsers do not decode every one of
  // these forms in every attribute, but rejecting them is safer than letting a
  // parser differential turn a harmless-looking value into an active URL.
  for (let i = 0; i < 3; i++) {
    try {
      const decoded = decodeURIComponent(text);
      if (decoded === text) break;
      text = decoded.replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
    } catch {
      break;
    }
  }
  return text;
}

function isSafeImageDataUrl(value) {
  return /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]+$/i.test(value);
}

function safeUrl(value, kind) {
  const original = String(value || '').trim();
  if (!original) return '';
  const normalized = normalizedUrl(original);
  if (!normalized || /^(?:javascript|vbscript|file|filesystem|about|chrome|chrome-extension|ms-appx|ms-local-stream):/i.test(normalized)) {
    return '';
  }
  if (/^data:/i.test(normalized)) {
    return kind === 'image' && isSafeImageDataUrl(normalized) ? original : '';
  }
  if (/^blob:/i.test(normalized)) return kind === 'image' ? original : '';
  if (/^easyread:/i.test(normalized)) return kind === 'image' ? original : '';
  if (/^https?:/i.test(normalized)) return kind === 'link' ? original : '';
  if (/^(?:mailto|tel):/i.test(normalized)) return kind === 'link' ? original : '';
  if (/^\/\//.test(normalized)) return '';
  // A remaining URI scheme is not needed for book content. Relative paths and
  // fragment identifiers are retained for chapter links and extracted images.
  if (/^[a-z][a-z0-9+.-]*:/i.test(normalized)) return '';
  if (/^[\\]/.test(normalized)) return '';
  return original;
}

function safeStyle(value) {
  const style = String(value || '');
  if (!style.trim()) return '';
  // Remove comments and decode CSS escapes before inspecting the value. Normal
  // typography is retained verbatim; only declarations with active or remote
  // behaviour are discarded as a whole.
  const compact = style
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\([0-9a-f]{1,6})(?:\r\n|[\s])?/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/\\(.)/g, '$1')
    .replace(/[\u0000-\u0020\u007f]/g, '')
    .toLowerCase();
  if (
    /(?:expression\s*\(|javascript:|vbscript:|-moz-binding|behavior\s*:|@import)/i.test(compact) ||
    /url\(\s*["']?\s*(?:https?:|\/\/|data:(?!image\/(?:png|jpe?g|gif|webp|bmp|avif);base64,))/i.test(compact)
  ) {
    return '';
  }
  return style;
}

function unwrap(element) {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  parent.removeChild(element);
}

/**
 * Parse and whitelist a final book-body fragment. Running this after every
 * format renderer also covers EPUB and MOBI markup that has already had image
 * and chapter references rewritten.
 */
async function sanitizeBody(html, options = {}) {
  const document = await parseHTMLDocument(`<!doctype html><html><body><main id="easyread-sanitize-root">${String(
    html || ''
  )}</main></body></html>`);
  const root = document.getElementById('easyread-sanitize-root');
  if (!root) throw new Error('Unable to sanitize book HTML');

  for (const element of [...root.querySelectorAll('*')]) {
    if (!element.parentNode) continue;
    const tag = localTagName(element);
    if (DROP_WITH_CONTENTS.has(tag)) {
      element.remove();
      continue;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      unwrap(element);
      continue;
    }

    for (const rawName of [...element.getAttributeNames()]) {
      const name = String(rawName).toLowerCase();
      const value = element.getAttribute(rawName) || '';
      const isData = /^data-[a-z0-9_.:-]+$/.test(name);
      const isAria = /^aria-[a-z0-9_.:-]+$/.test(name);
      const allowed =
        GLOBAL_ATTRIBUTES.has(name) ||
        isData ||
        isAria ||
        (TAG_ATTRIBUTES[tag] && TAG_ATTRIBUTES[tag].has(name));
      if (!allowed || /^on/i.test(name) || name === 'srcdoc') {
        element.removeAttribute(rawName);
        continue;
      }
      if (name === 'href') {
        const safe = safeUrl(value, 'link');
        if (safe) element.setAttribute(rawName, safe);
        else element.removeAttribute(rawName);
      } else if (name === 'src') {
        const safe = safeUrl(value, 'image');
        if (safe) element.setAttribute(rawName, safe);
        else element.removeAttribute(rawName);
      } else if (name === 'style') {
        const safe = safeStyle(value);
        if (safe) element.setAttribute(rawName, safe);
        else element.removeAttribute(rawName);
      } else if (name === 'target' && !['_blank', '_self'].includes(value.toLowerCase())) {
        element.removeAttribute(rawName);
      }
    }

    if (tag === 'a') {
      const href = normalizedUrl(element.getAttribute('href') || '');
      if (/^https?:/i.test(href)) {
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer');
      }
    }
    if (tag === 'img') {
      element.setAttribute('decoding', element.getAttribute('decoding') || 'async');
    }
  }

  // Comments are not layout content and have historically been a source of
  // parser differentials, so do not carry them into the reader document.
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 8) child.remove();
      else if (child.nodeType === 1) walk(child);
    }
  };
  walk(root);
  if (options && typeof options.onRoot === 'function') options.onRoot(root);
  return root.innerHTML;
}

module.exports = { sanitizeBody, safeUrl, safeStyle };

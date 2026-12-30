'use strict';

const path = require('path');

function escapeHTML(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Shared heuristic for deciding whether a paragraph is a chapter heading. */
const HEADING_RE = /^(第[0-9０-９零〇一二三四五六七八九十百千万两]+[章节回卷部篇]|chapter\s+\d+|序章?|前言|后记|尾声|楔子|番外|目录)/i;

function looksLikeHeading(text) {
  const trimmed = String(text).trim();
  if (!trimmed || trimmed.length > 80) return false;
  return HEADING_RE.test(trimmed);
}

/** First non-empty line, normalized across CR/CRLF/LF. */
function firstLine(text) {
  const normalized = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (const line of normalized.split('\n')) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  return '';
}

function stripTags(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function bodyContents(source) {
  const startTag = /<body[^>]*>/i.exec(source);
  if (!startTag) return source;
  const start = startTag.index + startTag[0].length;
  const end = source.toLowerCase().indexOf('</body', start);
  if (end < 0) return source.slice(start);
  return source.slice(start, end);
}

/** Plain text of a rendered document, used for the 0..1 text progress metric. */
function plainText(html) {
  return stripTags(
    String(html)
      .replace(/<head[\s\S]*?<\/head>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
  );
}

function slugify(text, prefix) {
  let hash = 0;
  const value = String(text);
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return `${prefix}-${Math.abs(hash).toString(36)}`;
}

/** Add loading="lazy" decoding="async" to every <img> that lacks them. */
function addLazyImages(html) {
  return String(html).replace(/<img\b[^>]*>/gi, (tag) => {
    let out = tag;
    const lower = tag.toLowerCase();
    let additions = '';
    if (!lower.includes('loading=')) additions += ' loading="lazy"';
    if (!lower.includes('decoding=')) additions += ' decoding="async"';
    if (!additions) return tag;
    if (out.endsWith('/>')) return out.slice(0, -2) + additions + '/>';
    return out.slice(0, -1) + additions + '>';
  });
}

function decodeEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/g, '\u00a0')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function safeCodePoint(code) {
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

/** True only when target is base itself or a descendant of base. */
function isPathInside(base, target) {
  const relative = path.relative(path.resolve(base), path.resolve(target));
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

/** Natural sort so "page2" comes before "page10". */
function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

/** Namespace-free, lowercase tag name: `w:p` -> `p`, `dc:title` -> `title`. */
function tagOf(element) {
  const name = element && (element.tagName || element.nodeName || '');
  return String(name).toLowerCase().split(':').pop();
}

/** First attribute whose local name matches, ignoring namespace prefixes. */
function attrByLocalName(element, name) {
  if (!element || !element.getAttributeNames) return '';
  const wanted = String(name).toLowerCase().split(':').pop();
  for (const key of element.getAttributeNames()) {
    if (String(key).toLowerCase().split(':').pop() === wanted) {
      return element.getAttribute(key) || '';
    }
  }
  return '';
}

module.exports = {
  escapeHTML,
  looksLikeHeading,
  firstLine,
  stripTags,
  bodyContents,
  plainText,
  slugify,
  addLazyImages,
  decodeEntities,
  naturalCompare,
  isPathInside,
  tagOf,
  attrByLocalName,
};

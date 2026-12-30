'use strict';

const fs = require('fs');
const { escapeHTML, firstLine } = require('./util');

const TXT_ENCODINGS = ['utf8', 'gb18030', 'big5', 'utf16le'];

/**
 * Decode a Chinese e-book text file.
 *
 * Most Chinese TXT novels are GBK/GB18030, some are UTF-8, a few are UTF-16.
 * Node only has UTF-8/UTF-16 decoders built in, so GB18030 is decoded through
 * a small reverse table generated from the platform iconv when available.
 */
function decodeText(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.slice(3).toString('utf8');
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.slice(2).toString('utf16le');
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const swapped = Buffer.from(buffer.slice(2));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  const utf8 = buffer.toString('utf8');
  // U+FFFD means the bytes were not valid UTF-8.
  if (!utf8.includes('\ufffd')) return utf8;
  try {
    const decoder = new TextDecoder('gb18030');
    return decoder.decode(buffer);
  } catch {
    return utf8;
  }
}

/** Split a novel into blocks at blank lines; long books stay fast to lay out. */
function paragraphs(text) {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = [];
  let current = [];
  const flush = () => {
    if (!current.length) return;
    blocks.push(current);
    current = [];
  };
  for (const line of normalized.split('\n')) {
    if (!line.trim()) {
      flush();
    } else {
      current.push(line);
    }
  }
  flush();
  return blocks;
}

const CHAPTER_LINE_RE = /^[\t \u3000]*(?:第[\t \u3000]*[0-9０-９零〇一二三四五六七八九十百千万两]+[\t \u3000]*[章节回卷部篇]|Chapter\s+\d+)[^\n]{0,60}$/i;

function isChapterLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed || trimmed.length > 80) return false;
  return CHAPTER_LINE_RE.test(trimmed);
}

function build({ text, title }) {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const total = Math.max(normalized.length, 1);
  const blocks = paragraphs(normalized);
  const chapters = [];
  const out = [];
  let offset = 0;

  for (const block of blocks) {
    // Novels often put the chapter title on its own line with the body
    // directly below it and no blank separator, so every line can start a
    // new chapter — not just the first line of a blank-line-delimited block.
    let buf = [];
    const flushBuf = () => {
      if (!buf.length) return;
      out.push(`<p>${buf.map(escapeHTML).join('<br>')}</p>`);
      buf = [];
    };
    for (const line of block) {
      if (isChapterLine(line)) {
        flushBuf();
        const anchor = `ch-${chapters.length}`;
        chapters.push({
          title: line.trim(),
          anchor,
          locator: firstLine(line),
          level: 0,
          progress: Math.min(1, Math.max(0, offset / total)),
        });
        out.push(`<p class="ch-heading" id="${anchor}">${escapeHTML(line)}</p>`);
      } else {
        buf.push(line);
      }
      offset += line.length + 1;
    }
    flushBuf();
  }

  if (!chapters.length) {
    chapters.push({ title: title || '正文', anchor: '', locator: '', level: 0, progress: 0 });
  }

  return {
    bodyHTML: `<article class="txt-body">${out.join('\n')}</article>`,
    extraCSS: `.txt-body p { margin: 0 0 1.1em; white-space: pre-wrap; }
      .txt-body p.ch-heading { font-weight: 600; font-size: 1.16em; margin: 1.9em 0 1.1em; }
      .txt-body p.ch-heading:first-child { margin-top: 0; }`,
    chapters,
  };
}

function read(filePath) {
  const buffer = fs.readFileSync(filePath);
  return decodeText(buffer);
}

module.exports = { build, read, decodeText, isChapterLine };

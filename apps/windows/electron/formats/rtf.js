'use strict';

const fs = require('fs');
const { escapeHTML } = require('./util');

/**
 * Minimal RTF renderer.
 *
 * Handles groups, control words, hex escapes in the document code page,
 * Unicode escapes, paragraph/line/tab breaks and basic emphasis. Formatting
 * tables, images and embedded objects are skipped instead of leaking as text.
 */
const SKIP_DESTINATIONS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'object',
  'header',
  'footer',
  'footnote',
  'xmlnstbl',
  'themedata',
  'colorschememapping',
  'datastore',
  'listtable',
  'listoverridetable',
  'rsidtbl',
  'generator',
  'mmathPr',
]);

function build({ filePath }) {
  const buffer = fs.readFileSync(filePath);
  const source = buffer.toString('latin1');

  const codepageMatch = /\\ansicpg(\d+)/.exec(source);
  const codepage = codepageMatch ? Number(codepageMatch[1]) : 1252;
  const decoder = (() => {
    if (codepage === 936) return (bytes) => new TextDecoder('gb18030').decode(Uint8Array.from(bytes));
    if (codepage === 950) return (bytes) => new TextDecoder('big5').decode(Uint8Array.from(bytes));
    if (codepage === 65001) return (bytes) => new TextDecoder('utf-8').decode(Uint8Array.from(bytes));
    return (bytes) => new TextDecoder('windows-1252').decode(Uint8Array.from(bytes));
  })();

  let index = 0;
  let html = '';
  let pending = '';
  let pendingBytes = [];
  const stack = [];
  const state = { bold: 0, italic: 0, underline: 0, strike: 0, hidden: false, skip: false };
  const paragraphs = [];
  let inParagraph = false;
  let headingCandidates = [];

  const flushBytes = () => {
    if (!pendingBytes.length) return;
    pending += decoder(pendingBytes);
    pendingBytes = [];
  };

  const flushText = () => {
    flushBytes();
    if (!pending) return;
    if (!state.skip) {
      let chunk = escapeHTML(pending);
      if (state.bold) chunk = `<strong>${chunk}</strong>`;
      if (state.italic) chunk = `<em>${chunk}</em>`;
      if (state.underline) chunk = `<u>${chunk}</u>`;
      if (state.strike) chunk = `<del>${chunk}</del>`;
      html += chunk;
      inParagraph = true;
    }
    pending = '';
  };

  const endParagraph = () => {
    flushText();
    const text = html.trim();
    if (html.trim() || inParagraph) {
      paragraphs.push(html);
      html = '';
      inParagraph = false;
    }
  };

  const pushState = () => stack.push({ ...state });
  const popState = () => {
    const previous = stack.pop();
    if (previous) Object.assign(state, previous);
  };

  const applyControl = (word, param) => {
    switch (word) {
      case 'par':
        endParagraph();
        return;
      case 'line':
        flushText();
        if (!state.skip) html += '<br>';
        return;
      case 'tab':
        flushText();
        if (!state.skip) html += '&nbsp;&nbsp;&nbsp;&nbsp;';
        return;
      case 'b':
        state.bold = param === 0 ? 0 : 1;
        return;
      case 'i':
        state.italic = param === 0 ? 0 : 1;
        return;
      case 'ul':
        state.underline = param === 0 ? 0 : 1;
        return;
      case 'ulnone':
        state.underline = 0;
        return;
      case 'strike':
        state.strike = param === 0 ? 0 : 1;
        return;
      case 'plain':
        state.bold = state.italic = state.underline = state.strike = 0;
        return;
      case 'u': {
        flushBytes();
        let code = param;
        if (code < 0) code += 65536;
        pending += String.fromCharCode(code);
        // RTF writes a fallback character after \uN; skip it.
        const skipped = /^\\?'?([0-9a-f]{2})?/i.exec(source.slice(index, index + 6));
        if (source[index] === '?') index += 1;
        else if (source[index] === '\\' && source[index + 1] === "'") index += 4;
        return;
      }
      case 'emdash':
        flushBytes();
        pending += '—';
        return;
      case 'endash':
        flushBytes();
        pending += '–';
        return;
      case 'lquote':
        pending += '‘';
        return;
      case 'rquote':
        pending += '’';
        return;
      case 'ldblquote':
        pending += '“';
        return;
      case 'rdblquote':
        pending += '”';
        return;
      case 'bullet':
        pending += '•';
        return;
      case 'v':
        state.hidden = param !== 0;
        return;
      case 'pard':
        return;
      default:
    }
  };

  while (index < source.length) {
    const ch = source[index];

    if (ch === '{') {
      pushState();
      index++;
      continue;
    }
    if (ch === '}') {
      flushText();
      popState();
      index++;
      continue;
    }
    if (ch === '\\') {
      const next = source[index + 1];
      if (next === '\\' || next === '{' || next === '}') {
        pending += next;
        index += 2;
        continue;
      }
      if (next === "'") {
        const hex = source.slice(index + 2, index + 4);
        if (/^[0-9a-f]{2}$/i.test(hex)) {
          if (!state.skip) pendingBytes.push(parseInt(hex, 16));
          index += 4;
          continue;
        }
        index += 2;
        continue;
      }
      if (next === '*') {
        // Ignorable destination: skip the whole group.
        index += 2;
        const wordMatch = /^\\?([a-z]+)/i.exec(source.slice(index));
        if (wordMatch && SKIP_DESTINATIONS.has(wordMatch[1].toLowerCase())) {
          let depth = 1;
          while (index < source.length && depth > 0) {
            if (source[index] === '{') depth++;
            else if (source[index] === '}') depth--;
            index++;
          }
        }
        continue;
      }
      if (next === '\n' || next === '\r') {
        endParagraph();
        index += 2;
        continue;
      }
      // Control word
      const match = /^\\([a-zA-Z]+)(-?\d+)?[ ]?/.exec(source.slice(index));
      if (match) {
        const word = match[1].toLowerCase();
        const param = match[2] === undefined ? null : Number(match[2]);
        index += match[0].length;
        if (SKIP_DESTINATIONS.has(word)) {
          state.skip = true;
          continue;
        }
        if (state.skip) continue;
        applyControl(word, param);
        continue;
      }
      const symbol = source[index + 1];
      if (symbol === '~') {
        pending += '\u00a0';
        index += 2;
        continue;
      }
      index += 2;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      index++;
      continue;
    }

    flushBytes();
    if (!state.skip && !state.hidden) pending += ch;
    index++;
  }
  flushText();
  endParagraph();

  // Build paragraphs with heading detection.
  const chapters = [];
  const out = [];
  for (const paragraph of paragraphs) {
    const text = paragraph.replace(/<[^>]+>/g, '').trim();
    if (!text) continue;
    const last = out.length ? out[out.length - 1] : '';
    const isShort = text.length <= 60;
    const looksHeading =
      isShort &&
      (/^(第[0-9０-９零〇一二三四五六七八九十百千万两]+[章节回卷部篇]|chapter\s+\d+|序章?|前言|后记|尾声|楔子|番外|目录)/i.test(
        text
      ) ||
        /^[\d一二三四五六七八九十]+[、.．]/.test(text));
    if (looksHeading) {
      const anchor = `rtf-${chapters.length}`;
      chapters.push({ title: text, anchor, level: 0 });
      out.push(`<p class="ch-heading" id="${anchor}">${paragraph}</p>`);
    } else {
      out.push(`<p>${paragraph}</p>`);
    }
  }

  return {
    bodyHTML: `<article class="rtf-body">${out.join('\n')}</article>`,
    extraCSS: `.rtf-body p { margin: 0 0 1em; text-align: justify; white-space: pre-wrap; }
      .rtf-body p.ch-heading { font-weight: 600; font-size: 1.16em; margin: 1.8em 0 1em; }`,
    chapters,
  };
}

module.exports = { build };

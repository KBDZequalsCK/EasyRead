'use strict';

const { escapeHTML, slugify, looksLikeHeading, stripTags } = require('./util');

/**
 * Dependency-free Markdown renderer.
 *
 * Supports headings, nested lists, task lists, block quotes, fenced code,
 * tables, links, images, strikethrough, horizontal rules and inline emphasis.
 * Raw HTML is escaped (the reader shows it as text), matching the macOS build.
 */
function render(source, options = {}) {
  const imageResolver = options.imageResolver || null;
  let text = String(source).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Drop YAML front matter.
  if (text.startsWith('---\n')) {
    const end = text.indexOf('\n---', 3);
    if (end > 0) text = text.slice(end + 4);
  }

  const headings = [];
  const lines = text.split('\n');
  let html = '';
  let index = 0;

  const inline = (raw) => renderInline(raw, imageResolver);

  while (index < lines.length) {
    const line = lines[index];

    // Fenced code block
    const fence = /^(\s*)(```+|~~~+)\s*([\w+-]*)\s*$/.exec(line);
    if (fence) {
      const marker = fence[2][0];
      const lang = fence[3];
      const buffer = [];
      index++;
      while (index < lines.length && !new RegExp(`^\\s*${marker}{3,}`).test(lines[index])) {
        buffer.push(lines[index]);
        index++;
      }
      index++;
      html += `<pre class="md-code"${lang ? ` data-lang="${escapeHTML(lang)}"` : ''}><code>${escapeHTML(
        buffer.join('\n')
      )}</code></pre>\n`;
      continue;
    }

    // ATX heading
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const content = heading[2];
      const id = slugify(content, 'md-h');
      headings.push({ level, title: stripTags(inline(content)), id });
      html += `<h${level} id="${id}">${inline(content)}</h${level}>\n`;
      index++;
      continue;
    }

    // Setext heading
    if (index + 1 < lines.length && /^=+\s*$/.test(lines[index + 1]) && line.trim()) {
      const id = slugify(line, 'md-h');
      headings.push({ level: 1, title: stripTags(inline(line)), id });
      html += `<h1 id="${id}">${inline(line.trim())}</h1>\n`;
      index += 2;
      continue;
    }
    if (index + 1 < lines.length && /^-{3,}\s*$/.test(lines[index + 1]) && line.trim()) {
      const id = slugify(line, 'md-h');
      headings.push({ level: 2, title: stripTags(inline(line)), id });
      html += `<h2 id="${id}">${inline(line.trim())}</h2>\n`;
      index += 2;
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) {
      html += '<hr>\n';
      index++;
      continue;
    }

    // Table
    if (line.includes('|') && index + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[index + 1])) {
      const header = splitRow(line);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        rows.push(splitRow(lines[index]));
        index++;
      }
      html += '<table class="md-table"><thead><tr>';
      for (const cell of header) html += `<th>${inline(cell)}</th>`;
      html += '</tr></thead><tbody>';
      for (const row of rows) {
        html += '<tr>';
        for (let c = 0; c < header.length; c++) {
          html += `<td>${inline(row[c] === undefined ? '' : row[c])}</td>`;
        }
        html += '</tr>';
      }
      html += '</tbody></table>\n';
      continue;
    }

    // Block quote
    if (/^\s*>/.test(line)) {
      const buffer = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        buffer.push(lines[index].replace(/^\s*>\s?/, ''));
        index++;
      }
      html += `<blockquote>${inline(buffer.join('\n')).replace(/\n/g, '<br>')}</blockquote>\n`;
      continue;
    }

    // List
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const result = parseList(lines, index, inline);
      html += result.html;
      index = result.next;
      continue;
    }

    // Blank
    if (!line.trim()) {
      index++;
      continue;
    }

    // Paragraph
    const buffer = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^\s*(#{1,6}\s|```|~~~|>|([-*+]|\d+[.)])\s)/.test(lines[index]) &&
      !/^\s*([-*_])\s*(\1\s*){2,}$/.test(lines[index])
    ) {
      buffer.push(lines[index]);
      index++;
    }
    if (!buffer.length) {
      buffer.push(lines[index]);
      index++;
    }
    const joined = buffer.join('\n');
    const paragraph = inline(joined).replace(/\n/g, '<br>');

    if (looksLikeHeading(stripTags(joined)) && joined.length <= 80) {
      const id = slugify(joined, 'md-h');
      headings.push({ level: 2, title: stripTags(joined), id });
      html += `<h2 class="md-implicit" id="${id}">${paragraph}</h2>\n`;
    } else {
      html += `<p>${paragraph}</p>\n`;
    }
  }

  return { html, headings };
}

function splitRow(line) {
  let value = line.trim();
  if (value.startsWith('|')) value = value.slice(1);
  if (value.endsWith('|')) value = value.slice(0, -1);
  return value.split('|').map((cell) => cell.trim());
}

function parseList(lines, start, inline) {
  const first = lines[start];
  const indentOf = (s) => /^\s*/.exec(s)[0].length;
  const baseIndent = indentOf(first);
  const ordered = /^\s*\d+[.)]\s/.test(first);
  let html = ordered ? '<ol>' : '<ul>';
  let index = start;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      // A blank line only ends the list when the next line is not a list item.
      let look = index + 1;
      while (look < lines.length && !lines[look].trim()) look++;
      if (look >= lines.length) break;
      if (indentOf(lines[look]) < baseIndent) break;
      if (!/^\s*([-*+]|\d+[.)])\s+/.test(lines[look])) break;
      index = look;
      continue;
    }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (!item) break;
    const indent = item[1].length;
    if (indent < baseIndent) break;
    if (indent > baseIndent) {
      const nested = parseList(lines, index, inline);
      html += nested.html;
      index = nested.next;
      continue;
    }
    const isOrderedItem = /^\d/.test(item[2]);
    if (isOrderedItem !== ordered) break;

    let content = item[3];
    let checkbox = '';
    const task = /^\[([ xX])\]\s+(.*)$/.exec(content);
    if (task) {
      checkbox = `<span class="md-task ${task[1].toLowerCase() === 'x' ? 'done' : ''}">${
        task[1].toLowerCase() === 'x' ? '☑' : '☐'
      }</span> `;
      content = task[2];
    }
    html += `<li>${checkbox}${inline(content)}`;

    // Collect continuation lines belonging to this item.
    index++;
    const extra = [];
    while (index < lines.length) {
      const next = lines[index];
      if (!next.trim()) break;
      if (/^\s*([-*+]|\d+[.)])\s+/.test(next) && indentOf(next) <= indent) break;
      if (indentOf(next) <= indent) break;
      extra.push(next.trim());
      index++;
    }
    if (extra.length) {
      html += `<br>${inline(extra.join('\n')).replace(/\n/g, '<br>')}`;
    }
    html += '</li>';
  }

  html += ordered ? '</ol>' : '</ul>';
  return { html: html + '\n', next: index };
}

function renderInline(text, imageResolver) {
  const codeSpans = [];
  // Protect inline code first so its content is not interpreted.
  let value = String(text).replace(/`([^`\n]+)`/g, (_, code) => {
    codeSpans.push(code);
    return `\u0000CODE${codeSpans.length - 1}\u0000`;
  });

  value = escapeHTML(value);

  if (imageResolver) {
    value = value.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (match, alt, src) => {
      const resolved = imageResolver(src);
      if (!resolved) return `<span class="md-missing-image">${alt}</span>`;
      return `<img src="${escapeHTML(resolved)}" alt="${alt}">`;
    });
  } else {
    value = value.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (match, alt) => {
      return `<span class="md-missing-image">${alt}</span>`;
    });
  }

  value = value.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, href) => {
    const safe = /^(https?:|mailto:|#)/i.test(href) ? href : href;
    return `<a href="${safe}" target="_blank" rel="noreferrer">${label}</a>`;
  });

  value = value.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  value = value.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  value = value.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  value = value.replace(/___([^_]+)___/g, '<strong><em>$1</em></strong>');
  value = value.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  value = value.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
  value = value.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  value = value.replace(/\\([\\`*_{}\[\]()#+\-.!>])/g, '$1');

  value = value.replace(/\u0000CODE(\d+)\u0000/g, (_, n) => `<code>${escapeHTML(codeSpans[Number(n)])}</code>`);
  return value;
}

module.exports = { render };

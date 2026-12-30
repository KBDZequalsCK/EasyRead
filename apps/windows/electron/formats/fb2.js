'use strict';

const fs = require('fs');
const { escapeHTML, decodeEntities, tagOf, attrByLocalName } = require('./util');
const { parseHTMLDocument, parseXMLDocument } = require('./dom');

/**
 * FictionBook (FB2) renderer.
 *
 * FB2 is XML with self-closing `<image/>` elements, so it is parsed as real
 * XML. Sections become chapters, `<binary>` payloads are decoded to images and
 * the usual prose containers (epigraph, poem, cite, table) get markup.
 */
async function build({ filePath, writeAsset }) {
  const xml = fs.readFileSync(filePath, 'utf8');
  let document;
  try {
    document = await parseXMLDocument(xml);
  } catch {
    document = await parseHTMLDocument(xml);
  }

  const textOf = (node) => (node ? decodeEntities(node.textContent || '').trim() : '');
  const find = (root, name) => {
    for (const child of (root && root.children) || []) {
      if (tagOf(child) === name) return child;
    }
    return null;
  };
  const findAll = (root, name) => {
    const out = [];
    for (const child of (root && root.children) || []) {
      if (tagOf(child) === name) out.push(child);
    }
    return out;
  };

  const description = find(document.documentElement, 'description');
  const titleInfo = find(description, 'title-info');
  const title = textOf(find(titleInfo, 'book-title'));
  let author = '';
  const authorNode = find(titleInfo, 'author');
  if (authorNode) {
    author = ['first-name', 'middle-name', 'last-name']
      .map((tag) => textOf(find(authorNode, tag)))
      .filter(Boolean)
      .join(' ');
  }

  // Binary resources become files in assets/.
  const binaryMap = new Map();
  let imageCounter = 0;
  for (const binary of findAll(document.documentElement, 'binary')) {
    const id = binary.getAttribute('id') || '';
    const contentType = (binary.getAttribute('content-type') || 'image/jpeg').toLowerCase();
    let ext = 'jpg';
    if (contentType.includes('png')) ext = 'png';
    else if (contentType.includes('gif')) ext = 'gif';
    else if (contentType.includes('svg')) ext = 'svg';
    else if (contentType.includes('webp')) ext = 'webp';
    const name = `assets/fb2-${++imageCounter}.${ext}`;
    const raw = (binary.textContent || '').replace(/\s+/g, '');
    if (!raw) continue;
    try {
      writeAsset(name, Buffer.from(raw, 'base64'));
      binaryMap.set(id, name);
    } catch {
      /* corrupt base64 payload, skip */
    }
  }

  const chapters = [];

  const imageSource = (element) => {
    const href = (attrByLocalName(element, 'href') || '').replace(/^#/, '');
    return binaryMap.get(href) || '';
  };

  const renderInline = (node) => {
    let out = '';
    for (const child of node.childNodes || []) {
      if (child.nodeType === 3) {
        out += escapeHTML(child.nodeValue || '');
      } else if (child.nodeType === 1) {
        const tag = tagOf(child);
        switch (tag) {
          case 'emphasis':
            out += `<em>${renderInline(child)}</em>`;
            break;
          case 'strong':
            out += `<strong>${renderInline(child)}</strong>`;
            break;
          case 'strikethrough':
            out += `<del>${renderInline(child)}</del>`;
            break;
          case 'sub':
            out += `<sub>${renderInline(child)}</sub>`;
            break;
          case 'sup':
            out += `<sup>${renderInline(child)}</sup>`;
            break;
          case 'code':
            out += `<code>${renderInline(child)}</code>`;
            break;
          case 'a': {
            const href = attrByLocalName(child, 'href') || '#';
            out += `<a href="${escapeHTML(href)}">${renderInline(child)}</a>`;
            break;
          }
          case 'image': {
            const name = imageSource(child);
            if (name) out += `<img src="${name}" alt="">`;
            break;
          }
          case 'br':
            out += '<br>';
            break;
          default:
            out += renderInline(child);
        }
      }
    }
    return out;
  };

  const renderTitle = (titleNode, level) => {
    const texts = findAll(titleNode, 'p').map((p) => renderInline(p).trim()).filter(Boolean);
    return `<h${level} class="fb2-title">${texts.join(' ')}</h${level}>`;
  };

  const renderTable = (tableNode) => {
    let out = '<table class="fb2-table"><tbody>';
    for (const tr of findAll(tableNode, 'tr')) {
      out += '<tr>';
      for (const cell of tr.children || []) {
        const tag = tagOf(cell) === 'th' ? 'th' : 'td';
        out += `<${tag}>${renderInline(cell)}</${tag}>`;
      }
      out += '</tr>';
    }
    return out + '</tbody></table>';
  };

  const renderStanza = (stanza) => {
    let out = '<div class="fb2-stanza">';
    for (const v of findAll(stanza, 'v')) out += `<div class="fb2-v">${renderInline(v)}</div>`;
    return out + '</div>';
  };

  const renderBlocks = (node, level) => {
    let out = '';
    for (const child of node.children || []) {
      const tag = tagOf(child);
      if (tag === 'section') out += renderSection(child, level + 1);
      else if (tag === 'title') out += renderTitle(child, Math.min(level + 2, 4));
      else if (tag === 'p') out += `<p>${renderInline(child)}</p>`;
      else if (tag === 'empty-line') out += '<div class="fb2-empty"></div>';
      else if (tag === 'epigraph') out += `<blockquote class="fb2-epigraph">${renderBlocks(child, level)}</blockquote>`;
      else if (tag === 'stanza') out += renderStanza(child);
      else if (tag === 'table') out += renderTable(child);
      else if (tag === 'image') {
        const name = imageSource(child);
        if (name) out += `<figure><img src="${name}" alt=""></figure>`;
      } else out += renderInline(child);
    }
    return out;
  };

  const renderSection = (section, level) => {
    let out = '';
    for (const child of section.children || []) {
      const tag = tagOf(child);
      switch (tag) {
        case 'title': {
          const headingLevel = Math.min(level + 1, 4);
          const anchor = `fb2-${chapters.length}`;
          const plain = (child.textContent || '').trim();
          const heading = renderTitle(child, headingLevel);
          if (plain) {
            chapters.push({ title: plain, anchor, level: Math.min(level, 3) });
            out += heading.replace(`<h${headingLevel}`, `<h${headingLevel} id="${anchor}"`);
          } else {
            out += heading;
          }
          break;
        }
        case 'subtitle': {
          const anchor = `fb2-${chapters.length}`;
          const plain = (child.textContent || '').trim();
          chapters.push({ title: plain, anchor, level: Math.min(level, 3) });
          out += `<h6 id="${anchor}" class="fb2-subtitle">${renderInline(child)}</h6>`;
          break;
        }
        case 'epigraph':
          out += `<blockquote class="fb2-epigraph">${renderBlocks(child, level)}</blockquote>`;
          break;
        case 'poem': {
          out += '<div class="fb2-poem">';
          for (const stanza of findAll(child, 'stanza')) out += renderStanza(stanza);
          const textAuthor = find(child, 'text-author');
          if (textAuthor) out += `<div class="fb2-poem-author">${renderInline(textAuthor)}</div>`;
          out += '</div>';
          break;
        }
        case 'cite':
          out += `<blockquote class="fb2-cite">${renderBlocks(child, level)}</blockquote>`;
          break;
        case 'p':
          out += `<p>${renderInline(child)}</p>`;
          break;
        case 'empty-line':
          out += '<div class="fb2-empty"></div>';
          break;
        case 'image': {
          const name = imageSource(child);
          if (name) out += `<figure><img src="${name}" alt=""></figure>`;
          break;
        }
        case 'table':
          out += renderTable(child);
          break;
        case 'section':
          out += renderSection(child, level + 1);
          break;
        default:
          out += renderBlocks(child, level);
      }
    }
    return out;
  };

  const body = find(document.documentElement, 'body');
  const bodyHTML = body ? renderSection(body, 0) : '';

  return {
    title,
    author,
    bodyHTML: `<article class="fb2-body">${bodyHTML}</article>`,
    extraCSS: `.fb2-body p { margin: 0 0 0.9em; text-align: justify; }
      .fb2-title { text-align: center; margin: 1.8em 0 1em; }
      .fb2-subtitle { text-align: center; font-weight: 600; margin: 1.4em 0 0.8em; }
      .fb2-epigraph, .fb2-cite { margin: 1.2em 2.2em; font-style: italic; }
      .fb2-poem { margin: 1.2em 0 1.2em 1.6em; }
      .fb2-stanza { margin-bottom: 0.9em; }
      .fb2-v { white-space: pre-wrap; }
      .fb2-poem-author { text-align: right; font-style: italic; margin-top: 0.4em; }
      .fb2-empty { height: 0.9em; }
      .fb2-table { width: 100%; border-collapse: collapse; margin: 1em 0; }
      .fb2-table td, .fb2-table th { border: 1px solid var(--rule); padding: 6px 8px; }
      figure { margin: 1.2em 0; text-align: center; }`,
    chapters,
  };
}

module.exports = { build };

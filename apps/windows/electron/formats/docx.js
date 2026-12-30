'use strict';

const { escapeHTML, decodeEntities } = require('./util');
const { parseHTMLDocument, parseXMLDocument } = require('./dom');
const { ZipFile } = require('../zip');

/**
 * DOCX (WordprocessingML) renderer.
 *
 * Reads word/document.xml, the relationship table and word/styles.xml, then
 * emits headings, paragraphs with emphasis, tables and inline images. Tables
 * keep their real structure, unlike the macOS build which flattened them.
 */
function localName(element) {
  const name = element && (element.tagName || element.nodeName || '');
  return String(name).toLowerCase().split(':').pop();
}

async function parseXml(source) {
  try {
    return await parseXMLDocument(source);
  } catch {
    return await parseHTMLDocument(source);
  }
}

function attr(element, name) {
  if (!element) return '';
  const direct = element.getAttribute(name);
  if (direct !== null && direct !== undefined) return direct;
  const short = name.includes(':') ? name.split(':')[1] : name;
  for (const key of element.getAttributeNames ? element.getAttributeNames() : []) {
    if (key.toLowerCase() === name.toLowerCase() || key.toLowerCase() === ('w:' + short).toLowerCase()) {
      return element.getAttribute(key) || '';
    }
  }
  return '';
}

function childElements(element, name) {
  const out = [];
  for (const child of element.childNodes || []) {
    if (child.nodeType !== 1) continue;
    if (localName(child) === name) out.push(child);
  }
  return out;
}

function descendants(element, name) {
  const out = [];
  const walk = (node) => {
    for (const child of node.childNodes || []) {
      if (child.nodeType !== 1) continue;
      if (localName(child) === name) out.push(child);
      walk(child);
    }
  };
  walk(element);
  return out;
}

function firstDescendant(element, name) {
  return descendants(element, name)[0] || null;
}

async function build({ filePath, writeAsset }) {
  const zip = await ZipFile.open(filePath);
  try {
    // Relationship table: rId -> media target.
  const rels = new Map();
  const relsXml = await zip.readText('word/_rels/document.xml.rels').catch(() => '');
  if (relsXml) {
    const relDoc = await parseXml(relsXml);
    for (const rel of descendants(relDoc, 'relationship')) {
      const id = rel.getAttribute('Id') || rel.getAttribute('id');
      const target = rel.getAttribute('Target') || rel.getAttribute('target');
      const type = rel.getAttribute('Type') || '';
      if (id && target) rels.set(id, { target, type });
    }
  }

  // Style table: styleId -> { name, outline }
  const styles = new Map();
  const stylesXml = await zip.readText('word/styles.xml').catch(() => '');
  if (stylesXml) {
    const styleDoc = await parseXml(stylesXml);
    for (const style of descendants(styleDoc, 'style')) {
      const id = attr(style, 'w:styleId');
      if (!id) continue;
      const nameNode = firstDescendant(style, 'name');
      const outlineNode = firstDescendant(style, 'outlinelvl');
      const basedNode = firstDescendant(style, 'basedon');
      styles.set(id, {
        name: nameNode ? attr(nameNode, 'w:val') : '',
        outline: outlineNode ? Number(attr(outlineNode, 'w:val')) : null,
        basedOn: basedNode ? attr(basedNode, 'w:val') : '',
      });
    }
  }

  // Media files are copied up front: the relationship table only carries
  // paths, and the renderer below is synchronous.
  const media = new Map();
  let imageCounter = 0;
  for (const name of zip.names) {
    if (!/^word\/media\//i.test(name)) continue;
    let buffer;
    try {
      buffer = await zip.read(name);
    } catch {
      continue;
    }
    const ext = (name.split('.').pop() || 'png').toLowerCase();
    const assetName = `assets/docx-${++imageCounter}.${ext}`;
    writeAsset(assetName, buffer);
    media.set(name.replace(/^\/?word\/media\//i, 'word/media/'), assetName);
  }

  const imageCache = new Map();
  const assetForRel = (relId) => {
    if (!relId) return '';
    if (imageCache.has(relId)) return imageCache.get(relId);
    const rel = rels.get(relId);
    if (!rel) return '';
    let target = rel.target.replace(/^\.\.\//, '').replace(/^\//, '');
    if (!/^word\//.test(target)) target = 'word/' + target;
    const assetName = media.get(target) || '';
    imageCache.set(relId, assetName);
    return assetName;
  };

  const chapters = [];
  const bodyParts = [];

  const headingLevel = (paragraph) => {
    const pPr = firstDescendant(paragraph, 'ppr');
    if (!pPr) return 0;
    const styleNode = firstDescendant(pPr, 'pstyle');
    const outlineNode = firstDescendant(pPr, 'outlinelvl');
    if (outlineNode) {
      const level = Number(attr(outlineNode, 'w:val'));
      if (!Number.isNaN(level)) return Math.min(level + 1, 6);
    }
    if (styleNode) {
      const val = attr(styleNode, 'w:val');
      const direct = /^heading\s*(\d)$/i.exec(val) || /^标题\s*(\d)$/.exec(val) || /^(\d)$/.exec(val);
      if (direct) return Math.min(Number(direct[1]), 6);
      if (/^title$/i.test(val) || /^标题$/.test(val)) return 1;
      const style = styles.get(val);
      if (style) {
        const byName = /^heading\s*(\d)$/i.exec(style.name) || /^标题\s*(\d)$/.exec(style.name);
        if (byName) return Math.min(Number(byName[1]), 6);
        if (typeof style.outline === 'number' && style.outline >= 0) {
          return Math.min(style.outline + 1, 6);
        }
      }
    }
    return 0;
  };

  const renderRun = (run) => {
    let text = '';
    let images = '';
    for (const child of run.childNodes || []) {
      if (child.nodeType !== 1) continue;
      const tag = localName(child);
      if (tag === 'rpr') continue;
      if (tag === 't') {
        text += escapeHTML(decodeEntities(child.textContent || ''));
      } else if (tag === 'tab') {
        text += '&nbsp;&nbsp;&nbsp;&nbsp;';
      } else if (tag === 'br') {
        text += '<br>';
      } else if (tag === 'drawing' || tag === 'pict' || tag === 'object') {
        const blips = descendants(child, 'blip');
        for (const blip of blips) {
          const relId = attr(blip, 'r:embed') || attr(blip, 'r:link');
          const name = assetForRel(relId);
          if (name) images += `<figure><img src="${name}" alt=""></figure>`;
        }
      }
    }
    const rPr = firstDescendant(run, 'rpr');
    if (rPr) {
      const has = (name) => {
        const node = firstDescendant(rPr, name);
        if (!node) return false;
        const val = attr(node, 'w:val');
        return val !== '0' && val !== 'false';
      };
      if (has('b')) text = `<strong>${text}</strong>`;
      if (has('i')) text = `<em>${text}</em>`;
      if (has('u')) text = `<u>${text}</u>`;
      if (has('strike')) text = `<del>${text}</del>`;
      const vert = firstDescendant(rPr, 'vertalign');
      if (vert) {
        const val = attr(vert, 'w:val');
        if (val === 'superscript') text = `<sup>${text}</sup>`;
        if (val === 'subscript') text = `<sub>${text}</sub>`;
      }
    }
    return text + images;
  };

  const renderParagraph = (paragraph) => {
    let inner = '';
    for (const child of paragraph.childNodes || []) {
      if (child.nodeType !== 1) continue;
      const tag = localName(child);
      if (tag === 'ppr') continue;
      if (tag === 'r') inner += renderRun(child);
      else if (tag === 'hyperlink') {
        for (const run of childElements(child, 'r')) inner += renderRun(run);
      } else if (tag === 'ins') {
        for (const run of childElements(child, 'r')) inner += renderRun(run);
      }
    }
    if (!inner.trim()) return '';

    const level = headingLevel(paragraph);
    const plain = inner.replace(/<[^>]+>/g, '').trim();
    if (level > 0 && plain) {
      const anchor = `docx-${chapters.length}`;
      chapters.push({ title: plain, anchor, level: Math.min(level - 1, 3) });
      return `<h${level} id="${anchor}">${inner}</h${level}>`;
    }
    return `<p>${inner}</p>`;
  };

  const renderTable = (table) => {
    let html = '<table class="docx-table"><tbody>';
    for (const row of childElements(table, 'tr')) {
      html += '<tr>';
      for (const cell of childElements(row, 'tc')) {
        const spanNode = firstDescendant(cell, 'gridspan');
        const span = spanNode ? Number(attr(spanNode, 'w:val')) || 1 : 1;
        let content = '';
        for (const child of cell.childNodes || []) {
          if (child.nodeType !== 1) continue;
          if (localName(child) === 'p') content += renderParagraph(child);
          else if (localName(child) === 'tbl') content += renderTable(child);
        }
        html += `<td${span > 1 ? ` colspan="${span}"` : ''}>${content || '&nbsp;'}</td>`;
      }
      html += '</tr>';
    }
    return html + '</tbody></table>';
  };

  const documentXml = await zip.readText('word/document.xml').catch(() => '');
  if (!documentXml) {
    zip.close();
    throw new Error('DOCX 缺少 word/document.xml');
  }
  const document = await parseXml(documentXml);
  const body = firstDescendant(document, 'body');

  if (body) {
    for (const child of body.childNodes || []) {
      if (child.nodeType !== 1) continue;
      const tag = localName(child);
      if (tag === 'p') {
        const html = renderParagraph(child);
        if (html) bodyParts.push(html);
      } else if (tag === 'tbl') {
        bodyParts.push(renderTable(child));
      } else if (tag === 'sdt') {
        const content = firstDescendant(child, 'sdtcontent');
        if (content) {
          for (const inner of content.childNodes || []) {
            if (inner.nodeType !== 1) continue;
            const innerTag = localName(inner);
            if (innerTag === 'p') {
              const html = renderParagraph(inner);
              if (html) bodyParts.push(html);
            } else if (innerTag === 'tbl') {
              bodyParts.push(renderTable(inner));
            }
          }
        }
      }
    }
  }

  zip.close();

    return {
      bodyHTML: `<article class="docx-body">${bodyParts.join('\n')}</article>`,
      extraCSS: `.docx-body p { margin: 0 0 0.9em; text-align: justify; }
        .docx-body h1, .docx-body h2, .docx-body h3 { margin: 1.6em 0 0.8em; }
        .docx-table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 0.95em; }
        .docx-table td { border: 1px solid var(--rule); padding: 6px 8px; vertical-align: top; }
        .docx-table p { margin: 0; }
        figure { margin: 1em 0; text-align: center; }`,
      chapters,
    };
  } finally {
    zip.close();
  }
}

module.exports = { build };

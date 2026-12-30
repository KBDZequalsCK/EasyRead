'use strict';

const path = require('path');
const { escapeHTML, decodeEntities } = require('./util');
const { parseHTMLDocument, parseXMLDocument } = require('./dom');
const { ZipFile } = require('../zip');

function attr(element, name) {
  return element.getAttribute(name) || '';
}

function tagName(element) {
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

async function openEpub(filePath) {
  const zip = await ZipFile.open(filePath);
  try {
    const containerXml = await zip.readText('META-INF/container.xml').catch(() => '');
  let opfPath = /full-path\s*=\s*"([^"]+)"/i.exec(containerXml)?.[1] || '';
  if (!opfPath) {
    opfPath = zip.names.find((name) => /\.opf$/i.test(name)) || '';
  }
  if (!opfPath) {
    zip.close();
    throw new Error('EPUB 缺少 OPF 文件');
  }
  const opfXml = await zip.readText(opfPath);
  const document = await parseXml(opfXml);
  const opfDir = path.posix.dirname(opfPath) === '.' ? '' : path.posix.dirname(opfPath);

  const metadata = document.querySelector('metadata') || document.querySelector('package');
  const readMeta = (tag) => {
    if (!metadata) return '';
    let node = null;
    try {
      node = metadata.querySelector(tag);
    } catch {
      node = null;
    }
    if (!node) {
      // Namespaced selectors are not portable across DOM implementations, so
      // fall back to a tag-name scan.
      const wanted = tag.split(':').pop().toLowerCase();
      for (const child of metadata.querySelectorAll('*')) {
        const name = (child.tagName || '').toLowerCase().split(':').pop();
        if (name === wanted) {
          node = child;
          break;
        }
      }
    }
    return node ? decodeEntities(node.textContent || '').trim() : '';
  };
  const title = readMeta('dc\\:title') || readMeta('title');
  const author =
    readMeta('dc\\:creator') ||
    readMeta('creator') ||
    '';
  const language = readMeta('dc\\:language') || readMeta('language');

  const manifest = new Map();
  let coverId = '';
  const coverMeta = document.querySelector('meta[name="cover"]');
  if (coverMeta) coverId = attr(coverMeta, 'content');

  for (const item of document.querySelectorAll('manifest > item, item')) {
    const id = attr(item, 'id');
    if (!id) continue;
    const href = attr(item, 'href');
    const properties = attr(item, 'properties');
    manifest.set(id, {
      id,
      href,
      mediaType: attr(item, 'media-type'),
      properties,
      path: zip.resolve(opfDir, href),
    });
    if (properties.split(/\s+/).includes('cover-image')) coverId = id;
  }

  let coverPath = '';
  if (coverId && manifest.has(coverId)) coverPath = manifest.get(coverId).path;

  const spineNode = document.querySelector('spine');
  const spine = [];
  for (const itemref of document.querySelectorAll('spine > itemref, itemref')) {
    const idref = attr(itemref, 'idref');
    const item = manifest.get(idref);
    if (!item) continue;
    if (attr(itemref, 'linear').toLowerCase() === 'no') continue;
    spine.push(item);
  }

  // TOC: EPUB3 nav document first, then NCX.
  let navItem = null;
  for (const item of manifest.values()) {
    if (item.properties.split(/\s+/).includes('nav')) navItem = item;
  }
  if (!navItem) {
    const tocId = spineNode ? attr(spineNode, 'toc') : '';
    const ncxId = tocId || [...manifest.values()].find((item) => /ncx/i.test(item.mediaType))?.id;
    if (ncxId && manifest.has(ncxId)) navItem = manifest.get(ncxId);
  }

  let tocEntries = [];
  if (navItem) {
    try {
      const xml = await zip.readText(navItem.path);
      tocEntries = /\.ncx$/i.test(navItem.path)
        ? await parseNcx(xml, navItem.path)
        : await parseNavDocument(xml, navItem.path);
    } catch {
      tocEntries = [];
    }
  }

    return { zip, opfPath, opfDir, manifest, spine, tocEntries, title, author, language, coverPath };
  } catch (error) {
    zip.close();
    throw error;
  }
}

async function parseNavDocument(xml, navPath) {
  const document = await parseXml(xml);
  const navs = [...document.querySelectorAll('nav')];
  const tocNav =
    navs.find((nav) => /toc/i.test(attr(nav, 'epub:type')) || attr(nav, 'type') === 'toc') ||
    navs[0];
  if (!tocNav) return [];
  const baseDir = path.posix.dirname(navPath);
  const entries = [];
  const walk = (list, level) => {
    for (const li of [...list.children].filter((child) => tagName(child) === 'li')) {
      const link = [...li.children].find((child) => tagName(child) === 'a');
      if (link) {
        const href = attr(link, 'href');
        entries.push({
          title: (link.textContent || '').trim(),
          href,
          target: resolveHref(baseDir, href),
          level,
        });
      }
      const sub = [...li.children].find((child) => tagName(child) === 'ol' || tagName(child) === 'ul');
      if (sub) walk(sub, level + 1);
    }
  };
  for (const list of [...tocNav.children].filter(
    (child) => tagName(child) === 'ol' || tagName(child) === 'ul'
  )) {
    walk(list, 0);
  }
  return entries.filter((entry) => entry.title);
}

async function parseNcx(xml, ncxPath) {
  const document = await parseXml(xml);
  const baseDir = path.posix.dirname(ncxPath);
  const entries = [];
  const walk = (parent, level) => {
    for (const point of [...parent.children].filter((child) => tagName(child) === 'navpoint')) {
      const label = point.querySelector('navLabel > text, navlabel > text');
      const content = point.querySelector('content');
      const href = content ? attr(content, 'src') : '';
      if (label || href) {
        entries.push({
          title: (label ? label.textContent : '').trim(),
          href,
          target: resolveHref(baseDir, href),
          level,
        });
      }
      const children = [...point.children].find((child) => tagName(child) === 'navpoint');
      if (children) walk(point, level + 1);
    }
  };
  const navMap = document.querySelector('navMap') || document.querySelector('navmap');
  if (navMap) walk(navMap, 0);
  return entries.filter((entry) => entry.title);
}

function resolveHref(baseDir, href) {
  if (!href) return { path: '', anchor: '' };
  const [file, anchor] = href.split('#');
  return {
    path: path.posix.normalize(path.posix.join(baseDir, decodeURIComponent(file))).replace(/^\.\//, ''),
    anchor: anchor || '',
  };
}

/**
 * Build the reader document. Resources (images, fonts, CSS) are copied into
 * `assets/` and every reference is rewritten to a flat, stable name.
 */
async function build({ filePath, publishedStyles = false, writeAsset, diagnostics }) {
  const book = await openEpub(filePath);
  const { zip, manifest, spine, opfDir } = book;
  try {
    const assetNames = new Map();
  const assetsWritten = new Set();
  let counter = 0;

  const assetKeyFor = async (zipPath, hintExt) => {
    if (!zipPath) return null;
    if (assetNames.has(zipPath)) return assetNames.get(zipPath);
    if (!zip.has(zipPath)) return null;
    const ext = (path.posix.extname(zipPath) || `.${hintExt || 'bin'}`).slice(1).toLowerCase();
    const name = `assets/r${++counter}${ext ? '.' + ext : ''}`;
    assetNames.set(zipPath, name);
    const buffer = await zip.read(zipPath);
    writeAsset(name, buffer);
    assetsWritten.add(name);
    return name;
  };

  const mediaTypeExt = (mediaType) => {
    if (!mediaType) return 'bin';
    if (/jpeg|jpg/.test(mediaType)) return 'jpg';
    if (/png/.test(mediaType)) return 'png';
    if (/gif/.test(mediaType)) return 'gif';
    if (/svg/.test(mediaType)) return 'svg';
    if (/webp/.test(mediaType)) return 'webp';
    if (/css/.test(mediaType)) return 'css';
    if (/xhtml|html/.test(mediaType)) return 'html';
    if (/ttf/.test(mediaType)) return 'ttf';
    if (/otf/.test(mediaType)) return 'otf';
    if (/woff2/.test(mediaType)) return 'woff2';
    if (/woff/.test(mediaType)) return 'woff';
    return 'bin';
  };

  const cssCache = new Map();
  const inlineCSS = [];

  /** Rewrite url(...) inside a stylesheet and return its text. */
  const loadCss = async (cssPath, seen = new Set()) => {
    if (cssCache.has(cssPath)) return cssCache.get(cssPath);
    if (seen.has(cssPath)) return '';
    seen.add(cssPath);
    let text = '';
    try {
      text = await zip.readText(cssPath);
    } catch {
      text = '';
    }
    const dir = path.posix.dirname(cssPath);
    const imports = [];
    text = text.replace(/@import\s+(?:url\()?["']?([^"')\s]+)["']?\)?\s*;/gi, (match, href) => {
      imports.push(href);
      return '';
    });
    // url(...) -> local asset
    const pieces = [];
    const re = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;
    let last = 0;
    let match;
    while ((match = re.exec(text))) {
      pieces.push(text.slice(last, match.index));
      const raw = match[1].trim();
      if (/^(data:|https?:|#)/i.test(raw)) {
        pieces.push(match[0]);
      } else {
        const target = zip.resolve(dir, raw);
        const asset = await assetKeyFor(target, 'bin');
        pieces.push(asset ? `url("${asset}")` : 'none');
      }
      last = match.index + match[0].length;
    }
    pieces.push(text.slice(last));
    const result = pieces.join('');
    cssCache.set(cssPath, result);
    for (const href of imports) {
      const target = zip.resolve(dir, href);
      if (target) {
        const nested = await loadCss(target, seen);
        inlineCSS.push(nested);
      }
    }
    return result;
  };

  const extractCss = async (doc, docPath) => {
    const dir = path.posix.dirname(docPath);
    const blocks = [];
    for (const link of doc.querySelectorAll('link')) {
      const rel = attr(link, 'rel').toLowerCase();
      const href = attr(link, 'href');
      if (!rel.includes('stylesheet') || !href) continue;
      const target = zip.resolve(dir, href);
      if (!target) continue;
      blocks.push(await loadCss(target));
    }
    for (const style of doc.querySelectorAll('style')) {
      const css = style.textContent || '';
      blocks.push(
        css.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/gi, (match, raw) => {
          if (/^(data:|https?:|#)/i.test(raw)) return match;
          const target = zip.resolve(dir, raw);
          return target && assetNames.has(target) ? `url("${assetNames.get(target)}")` : 'none';
        })
      );
    }
    return blocks.join('\n');
  };

  const rewriteDocument = async (doc, docPath) => {
    const dir = path.posix.dirname(docPath);
    const images = [];
    for (const img of doc.querySelectorAll('img')) {
      const src = attr(img, 'src');
      if (!src) continue;
      if (/^data:/i.test(src)) continue;
      const target = zip.resolve(dir, src);
      const asset = await assetKeyFor(target, 'jpg');
      if (asset) {
        img.setAttribute('src', asset);
        images.push(asset);
      } else {
        img.removeAttribute('src');
      }
    }
    // SVG <image xlink:href>
    for (const image of doc.querySelectorAll('image')) {
      const href = attr(image, 'xlink:href') || attr(image, 'href');
      if (!href || /^data:/i.test(href)) continue;
      const target = zip.resolve(dir, href);
      const asset = await assetKeyFor(target, 'jpg');
      if (asset) {
        image.removeAttribute('xlink:href');
        image.setAttribute('href', asset);
        image.setAttribute('xlink:href', asset);
      }
    }
    // Internal links keep their fragment but drop the file target.
    for (const anchor of doc.querySelectorAll('a')) {
      const href = attr(anchor, 'href');
      if (!href) continue;
      if (href.startsWith('#')) continue;
      if (/^(https?:|mailto:)/i.test(href)) {
        anchor.setAttribute('target', '_blank');
        continue;
      }
      const [file, fragment] = href.split('#');
      if (!file) {
        anchor.setAttribute('href', '#' + fragment);
        continue;
      }
      const target = zip.resolve(dir, file);
      if (target && assetNames.has(target) === false) {
        // Cross-chapter link: point at the concatenated chapter anchor.
        anchor.setAttribute('href', '#' + (fragment || ''));
      }
    }
    for (const source of doc.querySelectorAll('source')) {
      const src = attr(source, 'src');
      if (!src) continue;
      const target = zip.resolve(dir, src);
      const asset = await assetKeyFor(target, 'bin');
      if (asset) source.setAttribute('src', asset);
    }
    return images;
  };

  const parts = [];
  const chapters = [];
  const documentAnchors = new Map();

  for (let index = 0; index < spine.length; index++) {
    const item = spine[index];
    if (!item.path || !zip.has(item.path)) continue;
    let html = '';
    try {
      html = await zip.readText(item.path);
    } catch {
      continue;
    }
    const document = await parseHTMLDocument(html);
    const body = document.querySelector('body') || document.documentElement;
    if (!body) continue;

    await rewriteDocument(document, item.path);

    const anchor = `spine-${index}`;
    documentAnchors.set(item.path, anchor);

    // Give every heading a stable id so anchor jumps and the fallback table of
    // contents can target it. This must run before the body is serialized.
    const headings = [...body.querySelectorAll('h1, h2, h3')];
    let headingCounter = 0;
    for (const heading of headings) {
      if (attr(heading, 'id')) continue;
      if (!(heading.textContent || '').trim()) continue;
      heading.setAttribute('id', `h-${index}-${headingCounter++}`);
    }

    parts.push(`<section class="epub-doc" id="${anchor}">${body.innerHTML || ''}</section>`);

    if (publishedStyles) {
      const css = await extractCss(document, item.path);
      if (css.trim()) inlineCSS.push(`/* ${item.path} */\n${css}`);
    }
  }

  // Chapters: prefer the book's own TOC, fall back to headings.
  for (const entry of book.tocEntries) {
    const anchor = documentAnchors.get(entry.target.path);
    if (!anchor) continue;
    chapters.push({
      title: entry.title,
      anchor: entry.anchor ? `${anchor}::${entry.anchor}` : anchor,
      level: Math.min(entry.level, 3),
    });
  }

  if (chapters.length < 2) {
    // Heading-based table of contents. Parsing again is cheaper than keeping
    // every chapter document in memory.
    chapters.length = 0;
    for (let index = 0; index < spine.length; index++) {
      const item = spine[index];
      if (!item.path || !zip.has(item.path)) continue;
      let html = '';
      try {
        html = await zip.readText(item.path);
      } catch {
        continue;
      }
      const document = await parseHTMLDocument(html);
      const headings = [...document.querySelectorAll('h1, h2, h3')].slice(0, 20);
      for (const heading of headings) {
        const text = (heading.textContent || '').trim();
        const id = attr(heading, 'id');
        if (!text || !id) continue;
        chapters.push({
          title: text,
          anchor: `spine-${index}::${id}`,
          level: Number(heading.tagName.slice(1)) - 1,
        });
      }
      if (!headings.length) {
        chapters.push({ title: `第 ${index + 1} 节`, anchor: `spine-${index}`, level: 0 });
      }
    }
  }

  let coverAsset = '';
  if (book.coverPath) {
    coverAsset = await assetKeyFor(book.coverPath, 'jpg');
  }

  const extraCSS = publishedStyles
    ? `/* 出版方排版 */\n${dedupeCSS(inlineCSS).join('\n')}`
    : '';

    return {
      title: book.title,
      author: book.author,
      language: book.language,
      bodyHTML: parts.join('\n<hr class="chapter-break">\n'),
      extraCSS,
      chapters,
      coverAsset,
      assetCount: assetsWritten.size,
      close: () => zip.close(),
    };
  } catch (error) {
    zip.close();
    throw error;
  }
}

function dedupeCSS(blocks) {
  const seen = new Set();
  const out = [];
  for (const block of blocks) {
    const key = block.slice(0, 120);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(block);
  }
  return out;
}

module.exports = { build, openEpub };

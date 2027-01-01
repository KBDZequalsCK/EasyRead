'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { supportDir } = require('./store');
const { ZipFile } = require('./zip');
const { MODEL_VERSION, modelFromPageHTML } = require('./text-model-core');
const { pdfPageCount } = require('./formats/pdf-pages');
const core = require('./shared-core.cjs');

if (core.TextCodec && !core.TextCodec.externalDecoder) {
  core.TextCodec.externalDecoder = (bytes, encoding) => {
    try {
      return new TextDecoder(encoding).decode(bytes);
    } catch {
      return Buffer.from(bytes).toString('latin1');
    }
  };
}

const naturalCompare = core.naturalCompare;

function escapeHTML(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeCodePoint(code) {
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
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

const CACHE_VERSION = 11;

const BOOT_SCRIPTS = {
  comic: 'window.__COMIC_PAGES=JSON.parse(document.body.getAttribute("data-comic-pages")||"[]");',
  pdf: 'window.__PDF_SOURCE__=document.body.getAttribute("data-pdf-source")||"";',
};

function scriptHash(source) {
  return `'sha256-${crypto.createHash('sha256').update(source, 'utf8').digest('base64')}'`;
}

/**
 * The formats the Windows client reads.
 *
 * The shared kernel owns the list of formats the four clients sync, so the
 * Windows client never keeps a second copy of it: a format the kernel syncs
 * is a format this client can open, and a format it cannot sync is not one
 * the shelf accepts either.
 */
const SUPPORTED = core.BookFormats.SYNCABLE_EXTENSIONS.slice();

const IMAGE_ENTRY_RE = /\.(jpe?g|png|gif|webp|bmp|avif)$/i;

function cacheRoot() {
  const dir = path.join(supportDir(), 'BookCache');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function sha1(value) {
  return crypto.createHash('sha1').update(value).digest('hex');
}

function fileIdentity(filePath) {
  const stat = fs.statSync(filePath);
  return {
    size: stat.size,
    modified: Math.round(stat.mtimeMs / 1000),
  };
}

function cacheKeyFor(filePath, publishedStyles, knownStat) {
  const stat = knownStat || fs.statSync(filePath);
  return sha1(
    `${CACHE_VERSION}|${path.resolve(filePath)}|${stat.size}|${Math.round(stat.mtimeMs)}|${
      publishedStyles ? 'pub' : 'std'
    }`
  );
}

function formatOf(filePath) {
  const ext = path.extname(filePath).replace('.', '').toLowerCase();
  return ext;
}

function isSupported(filePath) {
  return SUPPORTED.includes(formatOf(filePath));
}

// ------------------------------------------------------------------ images

/** Width/height from an image header, without decoding the pixels. */
function imageSize(buffer) {
  if (!buffer || buffer.length < 16) return null;
  // PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    if (buffer.length >= 24) {
      return { w: buffer.readUInt32BE(16), h: buffer.readUInt32BE(20) };
    }
  }
  // GIF
  if (buffer.subarray(0, 3).toString('latin1') === 'GIF') {
    return { w: buffer.readUInt16LE(6), h: buffer.readUInt16LE(8) };
  }
  // BMP
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return { w: Math.abs(buffer.readInt32LE(18)), h: Math.abs(buffer.readInt32LE(22)) };
  }
  // WEBP
  if (
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    const chunk = buffer.subarray(12, 16).toString('latin1');
    if (chunk === 'VP8X' && buffer.length >= 30) {
      const w = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
      const h = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
      return { w, h };
    }
    if (chunk === 'VP8 ' && buffer.length >= 30) {
      return { w: buffer.readUInt16LE(26) & 0x3fff, h: buffer.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === 'VP8L' && buffer.length >= 25) {
      const bits = buffer.readUInt32LE(21);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buffer[offset + 1];
      const length = buffer.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return {
          h: buffer.readUInt16BE(offset + 5),
          w: buffer.readUInt16BE(offset + 7),
        };
      }
      offset += 2 + length;
    }
  }
  return null;
}

// ------------------------------------------------------------------ shell

function readerShell({ title, lang, css, body, kind, bootScript, bootData }) {
  const safeTitle = escapeHTML(title || 'EasyRead');
  const readerKind = kind || 'text';
  const fixedBoot = BOOT_SCRIPTS[readerKind];
  const csp = [
    "default-src 'none'",
    `script-src 'self'${fixedBoot ? ' ' + scriptHash(fixedBoot) : ''}`,
    "style-src 'self' easyread: 'unsafe-inline'",
    "img-src 'self' easyread: data: blob: https:",
    "font-src 'self' easyread: data:",
    "connect-src 'self' easyread: blob:",
    "worker-src 'self' easyread: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
  ].join('; ');
  const dataAttributes = Object.entries(bootData || {})
    .filter(([name]) => /^data-[a-z0-9-]+$/.test(name))
    .map(([name, value]) => ` ${name}="${escapeHTML(value)}"`)
    .join('');
  return `<!doctype html>
<html lang="${escapeHTML(lang || 'zh')}" data-theme="paper">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<script src="/reader/host-api.js"></script>
<link rel="stylesheet" href="/reader/shell.css">
<style>
${core.escapeStyleCloseTag(css || '')}
</style>
</head>
<body data-kind="${escapeHTML(readerKind)}"${dataAttributes}>
<div id="frame">
  <div id="stage">
    <div id="flow">
      <main class="page" id="page">${body || ''}</main>
    </div>
  </div>
</div>
${bootScript || ''}
${readerKind === 'text' ? '<script src="/reader/pager.js"></script>' : ''}
</body>
</html>`;
}

// ------------------------------------------------------------------ builders

const CORE_TEXT_FORMATS = new Set(['txt', 'md', 'markdown', 'epub', 'mobi', 'azw', 'azw3', 'fb2', 'rtf', 'docx']);

function markdownImageLoader(filePath) {
  const baseDir = path.dirname(filePath);
  return (source) => {
    try {
      let clean = String(source || '').split('#')[0].split('?')[0];
      if (!clean || /^(https?:|data:)/i.test(clean)) return null;
      try {
        clean = decodeURI(clean);
      } catch {
        /* keep the raw relative path */
      }
      const target = path.resolve(baseDir, clean);
      if (!fs.existsSync(target)) return null;
      const stat = fs.statSync(target);
      if (!stat.isFile() || stat.size > 10 * 1024 * 1024) return null;
      return new Uint8Array(fs.readFileSync(target));
    } catch {
      return null;
    }
  };
}

function writeCoreAssets(outDir, assets) {
  if (!Array.isArray(assets)) return;
  const base = path.resolve(outDir);
  for (const asset of assets) {
    if (!asset || !asset.path || !asset.bytes) continue;
    const rel = String(asset.path).replace(/^[/\\]+/, '');
    if (!rel || rel.includes('\0')) continue;
    const target = path.resolve(base, rel);
    if (target === base || !target.startsWith(base + path.sep)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(asset.bytes));
  }
}

/**
 * Windows reader shell adjustments on core's already-sanitized body markup.
 * Core EPUB already rewrites spine links to merged-fragment href="#..." and
 * strips href from non-spine targets; both pass through byte-for-byte untouched.
 * External http(s) links open in the system browser via target=_blank. Only
 * unrewritten relative links from other formats still keep just their fragment
 * so they never navigate beside index.html. FB2 title divs get ch-heading so
 * pager.js pins their anchor hint on goToAnchor.
 */
function adaptCoreBody(format, html) {
  let out = String(html || '');
  if (format === 'fb2') {
    out = out.replace(/<div class="fb2-title" id="/g, '<div class="fb2-title ch-heading" id="');
  }
  return out.replace(/<a\b[^>]*>/gi, (tag) => {
    const hrefMatch = /\s+href="([^"]*)"/i.exec(tag);
    if (!hrefMatch) return tag;
    const href = hrefMatch[1];
    if (href.startsWith('#') || /^(mailto|tel):/i.test(href)) return tag;
    if (/^https?:/i.test(href)) {
      if (/\s+target="[^"]*"/i.test(tag)) {
        return tag.replace(/\s+target="[^"]*"/i, ' target="_blank"');
      }
      return tag.slice(0, -1) + ' target="_blank">';
    }
    const hashAt = href.indexOf('#');
    const fragment = hashAt >= 0 ? href.slice(hashAt + 1) : '';
    return fragment
      ? tag.replace(/\s+href="[^"]*"/i, ` href="#${fragment}"`)
      : tag.replace(/\s+href="[^"]*"/i, '');
  });
}

function coreBaseCss(format) {
  if (format === 'md') {
    return `.md-body h1, .md-body h2, .md-body h3 { margin-top: 1.7em; }
      .md-body h1:first-child, .md-body h2:first-child { margin-top: 0; }
      .md-body table { width: 100%; }
      .md-body blockquote { border-left: 3px solid var(--rule); padding-left: 1em; margin-left: 0; }
      .md-body .table-wrap { overflow-x: auto; }`;
  }
  if (format === 'epub') {
    return '.epub-chapter { display: block; }\n.epub-chapter img { max-width: 100%; height: auto; }';
  }
  if (format === 'mobi' || format === 'azw' || format === 'azw3') {
    return '.mobi-chapter { display: block; }\n.mobi-chapter img { max-width: 100%; height: auto; }';
  }
  if (format === 'txt') {
    return '.txt-chapter { display: block; }';
  }
  return '';
}

function mapCoreChapters(links, format) {
  if (!Array.isArray(links)) return [];
  return links.map((link) => {
    const rawLevel = typeof link.level === 'number' ? link.level : 1;
    const level = format === 'epub' ? Math.max(0, rawLevel) : Math.max(0, rawLevel - 1);
    const anchor = link.anchorId || '';
    const locator = link.locatorText || '';
    return {
      title: link.title || '',
      anchor,
      anchorId: anchor,
      level,
      progress: typeof link.progress === 'number' ? link.progress : 0,
      locator,
      locatorText: locator,
      pageIndex: typeof link.pageIndex === 'number' ? link.pageIndex : -1,
    };
  });
}

async function buildCoreBook(filePath, format, outDir, options = {}) {
  const dispatchFormat = format === 'markdown' ? 'md' : format;
  const renderOptions = new core.RenderDispatchOptions();
  renderOptions.publisherStyles = !!options.publishedStyles;
  if (dispatchFormat === 'md') {
    renderOptions.imageLoader = markdownImageLoader(filePath);
  }
  const rendered = core.renderBookBytes(dispatchFormat, new Uint8Array(fs.readFileSync(filePath)), renderOptions);
  if (!rendered || rendered.error) {
    throw new Error((rendered && rendered.error) || '无法解析这本书');
  }
  writeCoreAssets(outDir, rendered.assets);
  const bodyHtml = adaptCoreBody(dispatchFormat, rendered.html);
  return {
    kind: 'text',
    bodyHTML: dispatchFormat === 'md' ? `<article class="md-body">${bodyHtml}</article>` : bodyHtml,
    extraCSS: `${coreBaseCss(dispatchFormat)}\n${rendered.css || ''}`.trim(),
    chapters: mapCoreChapters(rendered.chapters, dispatchFormat),
    title: rendered.title || path.basename(filePath, path.extname(filePath)),
    author: rendered.author || '',
  };
}

async function buildComic(filePath, outDir) {
  const zip = await ZipFile.open(filePath);
  try {
    const names = zip.names.filter((name) => IMAGE_ENTRY_RE.test(name) && !name.startsWith('__MACOSX'));
    names.sort(naturalCompare);
    const pages = [];
    for (let index = 0; index < names.length; index++) {
      let size = null;
      try {
        size = imageSize(await zip.readPrefix(names[index], 65536));
      } catch {
        size = null;
      }
      pages.push({ name: names[index], index, w: size ? size.w : 0, h: size ? size.h : 0 });
    }

    const chapters = names.map((name, index) => ({
      title: path.basename(name, path.extname(name)),
      anchor: `cbz-page-${index}`,
      level: 0,
    }));

    const pageData = pages.map((page) => ({
      src: `/zip/${path.basename(outDir)}/page/${page.index}`,
      w: page.w,
      h: page.h,
    }));

    return {
      kind: 'comic',
      bodyHTML: '',
      extraCSS: '',
      chapters,
      title: path.basename(filePath, path.extname(filePath)),
      bootData: { 'data-comic-pages': JSON.stringify(pageData) },
      bootScript: `<script>${BOOT_SCRIPTS.comic}</script>\n<script src="/reader/comic-viewer.js"></script>`,
      pageCount: pages.length,
    };
  } finally {
    zip.close();
  }
}

/**
 * The reader shell of a PDF.
 *
 * The page count is counted from the file and kept in `meta.json`: the sync
 * kernel needs it to map a phone's `readPage` onto a local page, and the
 * book may never be opened in this client.
 */
async function buildPdf(filePath, outDir) {
  return {
    kind: 'pdf',
    bodyHTML: '',
    extraCSS: '',
    chapters: [],
    title: path.basename(filePath, path.extname(filePath)),
    bootData: { 'data-pdf-source': `/source/${path.basename(outDir)}` },
    bootScript: `<script>${BOOT_SCRIPTS.pdf}</script>\n<script type="module" src="/reader/pdf-viewer.js"></script>`,
    pageCount: pdfPageCount(filePath),
  };
}

// ------------------------------------------------------------------ registry
//
// The custom protocol handler needs to know which book a cache key belongs to
// (for on-demand comic pages and the raw PDF stream), so keep a live map.

const registry = new Map();

function register(key, entry) {
  registry.set(key, entry);
}

function lookup(key) {
  return registry.get(key) || null;
}

async function prepare(filePath, options = {}) {
  const format = formatOf(filePath);
  if (!isSupported(filePath)) {
    throw new Error(`不支持的格式：${format}`);
  }
  const key = cacheKeyFor(filePath, options.publishedStyles, options.stat);
  const outDir = path.join(cacheRoot(), key);
  const indexPath = path.join(outDir, 'index.html');
  const metaPath = path.join(outDir, 'meta.json');
  const modelPath = path.join(outDir, 'model.json');

  register(key, { source: filePath, format, dir: outDir });

  try {
    const [metaRaw] = await Promise.all([
      fs.promises.readFile(metaPath, 'utf8'),
      fs.promises.stat(indexPath),
    ]);
    const meta = JSON.parse(metaRaw);
    if (meta.version === CACHE_VERSION) {
      return Object.assign({ key, url: `/cache/${key}/index.html`, cached: true }, meta);
    }
  } catch {
    /* rebuild below */
  }

  fs.mkdirSync(outDir, { recursive: true });

  let rendered;
  if (format === 'pdf') {
    rendered = await buildPdf(filePath, outDir);
  } else if (format === 'cbz') {
    rendered = await buildComic(filePath, outDir);
  } else if (CORE_TEXT_FORMATS.has(format)) {
    rendered = await buildCoreBook(filePath, format, outDir, options);
  } else {
    throw new Error(`不支持的格式：${format}`);
  }

  // Core text renderers already sanitize their HTML through core HtmlSanitizer;
  // PDF and CBZ shells emit their own fixed markup with an empty body.
  const html = readerShell({
    title: rendered.title,
    css: rendered.extraCSS,
    body: rendered.bodyHTML,
    kind: rendered.kind,
    bootScript: rendered.bootScript,
    bootData: rendered.bootData,
  });
  fs.writeFileSync(indexPath, html, 'utf8');

  const meta = {
    version: CACHE_VERSION,
    kind: rendered.kind || 'text',
    title: rendered.title || path.basename(filePath, path.extname(filePath)),
    author: rendered.author || '',
    chapters: rendered.chapters || [],
    pageCount: rendered.pageCount || 0,
    format,
  };
  fs.writeFileSync(metaPath, JSON.stringify(meta), 'utf8');

  if (meta.kind === 'text') {
    const textModel = await modelFromPageHTML(html, meta.chapters);
    const modelRecord = {
      version: MODEL_VERSION,
      cacheVersion: CACHE_VERSION,
      key,
      chapters: textModel.chapters,
      totalLength: textModel.totalLength,
    };
    fs.writeFileSync(modelPath, JSON.stringify(modelRecord), 'utf8');
  }

  // Keep the cache bounded without touching books currently open.
  pruneCache(outDir);

  return Object.assign({ key, url: `/cache/${key}/index.html`, cached: false }, meta);
}

function pruneCache(keepDir) {
  try {
    const root = cacheRoot();
    const entries = fs
      .readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => {
        const full = path.join(root, entry.name);
        let mtime = 0;
        try {
          mtime = fs.statSync(path.join(full, 'index.html')).mtimeMs;
        } catch {
          mtime = 0;
        }
        return { full, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime);
    const limit = 60;
    if (entries.length <= limit) return;
    for (const entry of entries.slice(limit)) {
      if (path.resolve(entry.full) === path.resolve(keepDir)) continue;
      for (const [key, value] of registry) {
        if (value.dir !== entry.full) continue;
        if (value.zip) value.zip.close();
        if (value.zipPromise) {
          value.zipPromise.then((zip) => zip.close()).catch(() => {});
        }
        registry.delete(key);
      }
      fs.rmSync(entry.full, { recursive: true, force: true });
    }
  } catch {
    /* cache pruning is best effort */
  }
}

// ------------------------------------------------------------------ covers

function coverFileFor(filePath) {
  const dir = path.join(supportDir(), 'Covers');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, sha1(path.resolve(filePath)) + '.img');
}

async function coverFor(filePath) {
  const cached = coverFileFor(filePath);
  if (fs.existsSync(cached)) {
    try {
      const stat = fs.statSync(cached);
      const source = fs.statSync(filePath);
      if (stat.mtimeMs >= source.mtimeMs) {
        return fs.readFileSync(cached);
      }
    } catch {
      /* regenerate */
    }
  }

  const format = formatOf(filePath);
  let data = null;
  let zip = null;
  try {
    if (['epub', 'mobi', 'azw', 'azw3', 'fb2'].includes(format)) {
      try {
        const bridgeRender = core.renderForBridge(
          format.toUpperCase(),
          new Uint8Array(fs.readFileSync(filePath)),
          false
        );
        if (bridgeRender && bridgeRender.coverBytes && bridgeRender.coverBytes.length) {
          data = Buffer.from(bridgeRender.coverBytes);
        }
      } catch {
        data = null;
      }
    }

    if (data) {
      // cover bytes came from core's coverPath + assets
    } else if (format === 'epub') {
      zip = await ZipFile.open(filePath);
      const containerXml = await zip.readText('META-INF/container.xml').catch(() => '');
      const opfPath = /full-path="([^"]+)"/.exec(containerXml)?.[1] || '';
      if (opfPath) {
        const opf = await zip.readText(opfPath).catch(() => '');
        const dir = path.posix.dirname(opfPath);
        let coverHref = '';
        const coverMeta = /<meta[^>]+name="cover"[^>]+content="([^"]+)"/i.exec(opf);
        if (coverMeta) {
          const re = new RegExp(`<item[^>]+id="${coverMeta[1]}"[^>]*>`, 'i');
          const item = re.exec(opf);
          if (item) coverHref = /href="([^"]+)"/.exec(item[0])?.[1] || '';
        }
        if (!coverHref) {
          const coverItem = /<item[^>]+properties="[^"]*cover-image[^"]*"[^>]*>/i.exec(opf);
          if (coverItem) coverHref = /href="([^"]+)"/.exec(coverItem[0])?.[1] || '';
        }
        if (!coverHref) {
          const guess = zip.names.find((name) => /cover[^/]*\.(jpe?g|png)$/i.test(name));
          if (guess) coverHref = path.posix.relative(dir || '.', guess);
        }
        if (coverHref) {
          const target = zip.resolve(dir === '.' ? '' : dir, decodeURI(coverHref));
          if (target && zip.has(target)) data = await zip.read(target);
        }
      }
      zip.close();
    } else if (format === 'cbz') {
      zip = await ZipFile.open(filePath);
      const names = zip.names.filter((name) => IMAGE_ENTRY_RE.test(name)).sort(naturalCompare);
      if (names.length) data = await zip.read(names[0]);
      zip.close();
    } else if (format === 'pdf') {
      data = null; // rendered by the shelf from the first page placeholder
    } else if (format === 'docx') {
      zip = await ZipFile.open(filePath);
      const names = zip.names.filter((name) => /^word\/media\//.test(name) && IMAGE_ENTRY_RE.test(name));
      if (names.length) data = await zip.read(names.sort()[0]);
      zip.close();
    }
  } catch {
    data = null;
  } finally {
    if (zip) zip.close();
  }

  // Small covers are legitimate (tiny EPUBs and test comics ship 200-byte
  // PNGs), so only reject payloads that cannot be an image at all.
  if (data && data.length > 64) {
    try {
      fs.writeFileSync(cached, data);
    } catch {
      /* ignore */
    }
    return data;
  }
  return null;
}

// ------------------------------------------------------------------ excerpts
//
// TXT/MD books have no cover image, so the shelf draws a text cover from the
// first line of prose. The line is taken from the rendered page when one is
// cached (works for every format) and otherwise read from the head of the file.

const EXCERPT_LIMIT = 46;
const excerptCache = new Map();

function cleanLine(value) {
  return decodeEntities(String(value || ''))
    .replace(/<[^>]+>/g, ' ')
    // Markdown markers would otherwise show up verbatim on the cover.
    .replace(/\*\*|__|~~|`|\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const CHAPTER_LINE_RE = /^[\t \u3000]*(?:第[\t \u3000]*[0-9０-９零〇一二三四五六七八九十百千万两]+[\t \u3000]*[章节回卷部篇]|Chapter\s+\d+)[^\n]{0,60}$/i;

function isChapterLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed || trimmed.length > 80) return false;
  return CHAPTER_LINE_RE.test(trimmed);
}

/** First line that reads like prose rather than a heading or a list marker. */
function firstProseLine(text, title) {
  const titleKey = cleanLine(title).toLowerCase();
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  for (const raw of lines.slice(0, 600)) {
    const line = cleanLine(raw);
    if (line.length < 6) continue;
    if (titleKey && line.toLowerCase() === titleKey) continue;
    if (/^[#>]|^[-*+]\s|^```|^---+$/.test(line)) continue;
    if (isChapterLine(line)) continue;
    return line.length > EXCERPT_LIMIT ? line.slice(0, EXCERPT_LIMIT) + '…' : line;
  }
  return '';
}

function excerptFromRendered(filePath, title) {
  for (const published of [false, true]) {
    let key;
    try {
      key = cacheKeyFor(filePath, published);
    } catch {
      continue;
    }
    const htmlPath = path.join(cacheRoot(), key, 'index.html');
    if (!fs.existsSync(htmlPath)) continue;
    let html = fs.readFileSync(htmlPath, 'utf8');
    const main = html.indexOf('<main');
    if (main >= 0) html = html.slice(main);
    const text = html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '\n')
      // Inline tags join without a space; block tags end a line.
      .replace(/<\/?(em|strong|b|i|u|span|a|code|sub|sup|small|mark|del)\b[^>]*>/gi, '')
      .replace(/<\/(p|div|h[1-6]|li|section|blockquote|figure|tr)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ');
    const line = firstProseLine(text, title);
    if (line) return line;
  }
  return '';
}

/**
 * Decode the head of a text file. A fixed-size read can split a multi-byte
 * character, which would make an otherwise valid UTF-8 file look broken and
 * fall back to GB18030; trimming the partial tail fixes that.
 */
function decodeHead(slice) {
  for (let trim = 0; trim <= 4; trim++) {
    const candidate = trim ? slice.subarray(0, slice.length - trim) : slice;
    const text = candidate.toString('utf8');
    if (!text.includes('\ufffd')) return text.replace(/^\ufeff/, '');
  }
  try {
    return new TextDecoder('gb18030').decode(slice).replace(/^\ufeff/, '');
  } catch {
    return slice.toString('utf8').replace(/^\ufeff/, '');
  }
}

function headText(filePath, format) {
  const limit = 32768;
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(limit);
    const read = fs.readSync(fd, buffer, 0, limit, 0);
    const slice = buffer.subarray(0, read);
    if (format === 'txt' || format === 'md' || format === 'markdown') {
      return decodeHead(slice);
    }
    if (format === 'fb2') {
      // Metadata lives before <body>; only the body is prose.
      let text = slice.toString('utf8');
      const body = text.indexOf('<body');
      if (body >= 0) text = text.slice(body);
      return text
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<\/?(emphasis|strong|strikethrough|sub|sup|code|a|image)\b[^>]*>/gi, '')
        .replace(/<\/(p|title|section|subtitle|v|cite|epigraph|text-author)>/gi, '\n')
        .replace(/<[^>]+>/g, '\n');
    }
  } catch {
    return '';
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }
  return '';
}

async function excerptFor(filePath, options = {}) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return '';
  }
  const key = `${filePath}|${stat.size}|${Math.round(stat.mtimeMs)}`;
  if (excerptCache.has(key)) return excerptCache.get(key);

  const title = options.title || titleFromFile(filePath).title;
  const format = formatOf(filePath);
  let line = excerptFromRendered(filePath, title);
  if (!line) line = firstProseLine(headText(filePath, format), title);

  excerptCache.set(key, line);
  if (excerptCache.size > 300) excerptCache.clear();
  return line;
}

// ------------------------------------------------------------------ images

/** Persist a cover rendered by the UI (PDF page 1) into the cover cache. */
function saveCover(filePath, dataUrl) {
  const match = /^data:image\/(?:png|jpeg|jpg|webp);base64,([\s\S]+)$/i.exec(String(dataUrl || ''));
  if (!match) return false;
  let buffer;
  try {
    buffer = Buffer.from(match[1], 'base64');
  } catch {
    return false;
  }
  if (buffer.length < 512) return false;
  try {
    fs.writeFileSync(coverFileFor(filePath), buffer);
    return true;
  } catch {
    return false;
  }
}

/**
 * Raw bytes for a cover renderer. Capped so a huge PDF is not pulled into
 * memory just to draw its first page.
 */
function readForCover(filePath, maxBytes = 120 * 1024 * 1024) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size > maxBytes) return null;
    return fs.readFileSync(filePath);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ scanning

async function scanFolder(dir) {
  const found = [];
  const errors = [];
  const fail = (filePath, error) => {
    errors.push({ path: filePath, error: String((error && error.message) || error) });
  };
  const walk = async (current, depth) => {
    if (depth > 3) return;
    let entries;
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true });
    } catch (error) {
      fail(current, error);
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (isSupported(full)) {
        try {
          const stat = await fs.promises.stat(full);
          found.push({
            path: full,
            format: formatOf(full).toUpperCase(),
            size: stat.size,
            modified: stat.mtimeMs,
            name: path.basename(full, path.extname(full)),
          });
        } catch (error) {
          fail(full, error);
        }
      }
    }
  };
  await walk(dir, 0);
  found.sort((a, b) => a.path.localeCompare(b.path, 'zh-Hans-CN'));
  return { books: found, complete: errors.length === 0, errors };
}

function titleFromFile(filePath) {
  let name = path.basename(filePath, path.extname(filePath));
  const separated = name.split(/\s*[-—_]\s*/);
  if (separated.length >= 2) {
    const first = separated[0].trim();
    const rest = separated.slice(1).join(' ').trim();
    if (first.length <= 40 && rest.length <= 40) {
      return { title: first, author: rest };
    }
  }
  name = name.replace(/[（(【\[].*?[)）】\]]/g, '').trim();
  return { title: name, author: '' };
}

module.exports = {
  prepare,
  coverFor,
  saveCover,
  readForCover,
  excerptFor,
  scanFolder,
  titleFromFile,
  isSupported,
  formatOf,
  lookup,
  cacheRoot,
  fileIdentity,
  imageSize,
  readerShell,
  CACHE_VERSION,
  MODEL_VERSION,
  SUPPORTED,
};

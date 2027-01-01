import { AssetBlob, ChapterLink, RenderedBook } from './BookTypes';
import { HtmlText } from './HtmlText';
import { HtmlSanitizer } from './HtmlSanitizer';
import { ZipArchive, naturalCompare } from './ZipReader';
import { XmlLite, XmlAttr, XmlTag, resolvePath, dirName, baseName, stripExtension } from './XmlLite';

class EpubItem {
  id: string = '';
  href: string = '';
  path: string = '';
  mediaType: string = '';
  properties: string = '';
}

class EpubChapterText {
  html: string = '';
  text: string = '';
  title: string = '';
  level: number = 0;
  zipPath: string = '';
  sectionId: string = '';
  innerHtml: string = '';
  charStart: number = 0;
  /** Original element id (entity-decoded) -> prefixed unique id in innerHtml. */
  idMap: Map<string, string> = new Map<string, string>();
  /** Original element id -> tag start offset inside innerHtml (first occurrence). */
  idOffsets: Map<string, number> = new Map<string, number>();
}

class EpubTocEntry {
  title: string = '';
  href: string = '';
  level: number = 0;
  /** Resolved zip path of target spine document (without fragment). */
  zipPath: string = '';
  /** URI-decoded fragment (without leading '#'), '' when absent. */
  fragment: string = '';
}

class EpubChapterCandidate {
  link: ChapterLink = new ChapterLink();
  order: number = 0;
  targetSection: number = 0;
  charOffset: number = 0;
}

/**
 * NCX navPoints keep their nesting; flattening them used to turn a multi-book
 * omnibus into one endless chapter list. The entry is recorded when its
 * navPoint opens so document order and depth are both preserved.
 */
function parseNcxEntries(xml: string): EpubTocEntry[] {
  const entries: EpubTocEntry[] = [];
  const stack: EpubTocEntry[] = [];
  const pattern = /<(?:[A-Za-z_][A-Za-z0-9_.-]*:)?text\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][A-Za-z0-9_.-]*:)?text\s*>|<(?:[A-Za-z_][A-Za-z0-9_.-]*:)?content\b([^>]*)>|<\/(?:[A-Za-z_][A-Za-z0-9_.-]*:)?navPoint\s*>|<(?:[A-Za-z_][A-Za-z0-9_.-]*:)?navPoint\b[^>]*>/gi;
  let match: RegExpExecArray | null = pattern.exec(xml);
  while (match !== null) {
    if (match[1] !== undefined) {
      if (stack.length > 0) {
        const current = stack[stack.length - 1];
        if (current.title.length === 0) {
          current.title = HtmlText.truncate(
            HtmlText.decodeEntities(HtmlText.stripTags(match[1])), 100);
        }
      }
    } else if (match[2] !== undefined) {
      if (stack.length > 0) {
        const current = stack[stack.length - 1];
        if (current.href.length === 0) {
          const attrs: XmlAttr[] = [];
          XmlLite.parseAttrs(match[2], attrs);
          for (let i = 0; i < attrs.length; i++) {
            const name = attrs[i].name.indexOf(':') >= 0 ?
              attrs[i].name.substring(attrs[i].name.indexOf(':') + 1) : attrs[i].name;
            if (name === 'src') {
              current.href = HtmlText.decodeEntities(attrs[i].value);
              break;
            }
          }
        }
      }
    } else if (match[0].charAt(1) === '/') {
      if (stack.length > 0) {
        stack.pop();
      }
    } else if (!match[0].endsWith('/>')) {
      const entry = new EpubTocEntry();
      entry.level = stack.length;
      entries.push(entry);
      stack.push(entry);
    }
    match = pattern.exec(xml);
  }
  return entries;
}

/** Picks the EPUB3 toc <nav> block (epub:type="toc" / role="doc-toc"), else first <nav>, else whole doc. */
function navTocFragment(xml: string): string {
  const pattern = /<nav\b([^>]*)>([\s\S]*?)<\/nav\s*>/gi;
  let firstNav: string = '';
  let match: RegExpExecArray | null = pattern.exec(xml);
  while (match !== null) {
    if (firstNav.length === 0) {
      firstNav = match[0];
    }
    const attrs = match[1];
    if (/(?:epub:)?type\s*=\s*["'][^"']*\btoc\b[^"']*["']/i.test(attrs) ||
      /role\s*=\s*["'][^"']*doc-toc\b[^"']*["']/i.test(attrs)) {
      return match[0];
    }
    match = pattern.exec(xml);
  }
  return firstNav.length > 0 ? firstNav : xml;
}

/** EPUB3 nav documents express the same tree with nested ol/ul lists. */
function parseNavEntries(xml: string): EpubTocEntry[] {
  const entries: EpubTocEntry[] = [];
  const fragment = navTocFragment(xml);
  const pattern = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>|<(?:ol|ul)\b[^>]*>|<\/(?:ol|ul)\s*>/gi;
  let depth = -1;
  let match: RegExpExecArray | null = pattern.exec(fragment);
  while (match !== null) {
    if (match[1] !== undefined) {
      const hrefMatch = match[1].match(/href\s*=\s*("([^"]*)"|'([^']*)')/i);
      const rawHref = hrefMatch !== null ?
        (hrefMatch[2] !== undefined ? hrefMatch[2] : hrefMatch[3]) : '';
      const href = HtmlText.decodeEntities(rawHref).trim();
      const title = HtmlText.truncate(
        HtmlText.decodeEntities(HtmlText.stripTags(match[2])), 100);
      if (href.length > 0 && title.length > 0 &&
        !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) {
        const entry = new EpubTocEntry();
        entry.href = href;
        entry.title = title;
        entry.level = depth > 0 ? depth : 0;
        entries.push(entry);
      }
    } else if (match[0].charAt(1) === '/') {
      depth -= 1;
    } else if (!match[0].endsWith('/>')) {
      depth += 1;
    }
    match = pattern.exec(fragment);
  }
  return entries;
}

function decodeUriComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch (error) {
    return value;
  }
}

/** Splits a decoded TOC href into resolved zip path and URI-decoded fragment. */
function resolveTocTarget(baseDir: string, href: string, entry: EpubTocEntry): void {
  const trimmed = href.trim();
  const hashAt = trimmed.indexOf('#');
  const filePart = hashAt >= 0 ? trimmed.substring(0, hashAt) : trimmed;
  const fragPart = hashAt >= 0 ? trimmed.substring(hashAt + 1) : '';
  entry.zipPath = resolvePath(baseDir, filePart);
  entry.fragment = hashAt >= 0 ? decodeUriComponentSafe(fragPart) : '';
}

function isExternalHref(href: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href);
}

/**
 * Encodes an element id suffix to [A-Za-z0-9-] so chapter-prefixed ids are always
 * valid, URL-fragment safe and inject no markup. Alphanumeric/hyphen ids stay
 * readable (`c0-sec1`); other characters use injective 4-hex-digit UTF-16 units.
 */
function encodeLocalId(rawId: string): string {
  if (/^[A-Za-z0-9-]+$/.test(rawId)) {
    return rawId;
  }
  let hex = '';
  for (let i = 0; i < rawId.length; i++) {
    const h = rawId.charCodeAt(i).toString(16);
    for (let pad = h.length; pad < 4; pad++) {
      hex += '0';
    }
    hex += h;
  }
  return 'u' + hex;
}

/** Pass 1: prefix every sanitized id with `c<sectionIndex>-` and build rawId -> newId map. */
function prefixChapterIds(sanitizedBody: string, sectionIndex: number, sectionId: string,
  chapter: EpubChapterText): void {
  const out: string[] = [];
  let outLength = 0;
  let lastIndex = 0;
  const usedIds: Set<string> = new Set<string>();
  usedIds.add(sectionId);
  const pattern = /<[^>]+>/g;
  let match: RegExpExecArray | null = pattern.exec(sanitizedBody);
  while (match !== null) {
    const gap = sanitizedBody.substring(lastIndex, match.index);
    out.push(gap);
    outLength += gap.length;
    let tagText = match[0];
    if (tagText.charAt(1) !== '/') {
      const idMatch = / id="([^"]*)"/.exec(tagText);
      if (idMatch !== null) {
        const rawId = HtmlText.decodeEntities(idMatch[1]);
        const baseId = 'c' + sectionIndex + '-' + encodeLocalId(rawId);
        let newId = baseId;
        let suffix = 2;
        while (usedIds.has(newId)) {
          newId = baseId + '-' + suffix;
          suffix += 1;
        }
        usedIds.add(newId);
        if (!chapter.idMap.has(rawId)) {
          chapter.idMap.set(rawId, newId);
          chapter.idOffsets.set(rawId, outLength);
        }
        tagText = tagText.substring(0, idMatch.index) + ' id="' + newId + '"' +
          tagText.substring(idMatch.index + idMatch[0].length);
      }
    }
    out.push(tagText);
    outLength += tagText.length;
    lastIndex = match.index + match[0].length;
    match = pattern.exec(sanitizedBody);
  }
  const tail = sanitizedBody.substring(lastIndex);
  out.push(tail);
  chapter.innerHtml = out.join('');
}

/**
 * Returns the new href, `null` to drop the href attribute (relative link to a
 * non-spine document that is not in the merged HTML), or original to keep.
 */
function rewriteOneHref(hrefValue: string, chapter: EpubChapterText,
  pathToSection: Map<string, number>, chapters: EpubChapterText[]): string | null {
  const trimmed = hrefValue.trim();
  if (trimmed.length === 0 || isExternalHref(trimmed)) {
    return hrefValue;
  }
  const hashAt = trimmed.indexOf('#');
  const hasHash = hashAt >= 0;
  const filePart = hasHash ? trimmed.substring(0, hashAt) : trimmed;
  const fragPart = hasHash ? trimmed.substring(hashAt + 1) : '';
  const frag = decodeUriComponentSafe(fragPart);

  if (filePart.length === 0) {
    if (frag.length > 0) {
      const localTarget = chapter.idMap.get(frag);
      if (localTarget !== undefined) {
        return '#' + localTarget;
      }
    }
    return hasHash ? '#' + chapter.sectionId : hrefValue;
  }

  const targetZip = resolvePath(dirName(chapter.zipPath), filePart);
  const targetSec = pathToSection.get(targetZip);
  if (targetSec === undefined || targetSec < 0 || targetSec >= chapters.length) {
    return null;
  }
  const targetChapter = chapters[targetSec];
  if (frag.length > 0) {
    const mapped = targetChapter.idMap.get(frag);
    if (mapped !== undefined) {
      return '#' + mapped;
    }
  }
  return '#' + targetChapter.sectionId;
}

/** Pass 2: rewrite internal href="#..." and href="other.xhtml#..." to prefixed/section anchors. */
function rewriteChapterHrefs(chapter: EpubChapterText,
  pathToSection: Map<string, number>, chapters: EpubChapterText[]): void {
  const source = chapter.innerHtml;
  const out: string[] = [];
  let lastIndex = 0;
  const pattern = /<[^>]+>/g;
  let match: RegExpExecArray | null = pattern.exec(source);
  while (match !== null) {
    out.push(source.substring(lastIndex, match.index));
    let tagText = match[0];
    if (tagText.charAt(1) !== '/') {
      const hrefMatch = / href="([^"]*)"/.exec(tagText);
      if (hrefMatch !== null) {
        const hrefValue = HtmlText.decodeEntities(hrefMatch[1]);
        const newHref = rewriteOneHref(hrefValue, chapter, pathToSection, chapters);
        if (newHref === null) {
          tagText = tagText.substring(0, hrefMatch.index) +
            tagText.substring(hrefMatch.index + hrefMatch[0].length);
        } else if (newHref !== hrefValue) {
          tagText = tagText.substring(0, hrefMatch.index) + ' href="' +
            HtmlText.escapeAttr(newHref) + '"' +
            tagText.substring(hrefMatch.index + hrefMatch[0].length);
        }
      }
    }
    out.push(tagText);
    lastIndex = match.index + match[0].length;
    match = pattern.exec(source);
  }
  out.push(source.substring(lastIndex));
  chapter.innerHtml = out.join('');
}

/**
 * ZIP-based EPUB renderer. Chapters come straight from the zip (no disk
 * extraction); only referenced images, fonts and (optionally) publisher CSS
 * become assets beside the generated reader page.
 */
export function renderEPUB(zip: ZipArchive, publisherStyles: boolean): RenderedBook {
  const book = new RenderedBook();
  const assets: AssetBlob[] = [];
  const assetMap: Map<string, string> = new Map<string, string>();
  let assetCounter = 0;

  const container = zip.readText('META-INF/container.xml');
  if (container === null) {
    book.error = 'EPUB 缺少 META-INF/container.xml';
    return book;
  }
  let opfPath = '';
  const rootFiles = XmlLite.tags(container, 'rootfile');
  for (let i = 0; i < rootFiles.length; i++) {
    const type = XmlLite.attr(rootFiles[i], 'media-type');
    const path = XmlLite.attr(rootFiles[i], 'full-path');
    if (path.length > 0 && (type.length === 0 || type.indexOf('oebps-package') >= 0)) {
      opfPath = path;
      break;
    }
  }
  if (opfPath.length === 0 && rootFiles.length > 0) {
    opfPath = XmlLite.attr(rootFiles[0], 'full-path');
  }
  const opf = opfPath.length > 0 ? zip.readText(opfPath) : null;
  if (opf === null) {
    book.error = 'EPUB 缺少 OPF 包文件';
    return book;
  }
  const opfDir = dirName(opfPath);

  book.title = HtmlText.collapseWhitespace(XmlLite.decode(XmlLite.firstInner(opf, 'title')));
  book.author = HtmlText.collapseWhitespace(XmlLite.decode(XmlLite.firstInner(opf, 'creator')));
  if (book.title.length === 0) {
    book.title = stripExtension(baseName(opfPath));
  }

  const manifest: Map<string, EpubItem> = new Map<string, EpubItem>();
  const items = XmlLite.tags(opf, 'item');
  for (let i = 0; i < items.length; i++) {
    const item = new EpubItem();
    item.id = XmlLite.attr(items[i], 'id');
    item.href = XmlLite.attr(items[i], 'href');
    item.mediaType = XmlLite.attr(items[i], 'media-type');
    item.properties = XmlLite.attr(items[i], 'properties');
    item.path = resolvePath(opfDir, item.href);
    if (item.id.length > 0) {
      manifest.set(item.id, item);
    }
  }

  const spineIds: string[] = [];
  const spineTags = XmlLite.tags(opf, 'itemref');
  for (let i = 0; i < spineTags.length; i++) {
    const idref = XmlLite.attr(spineTags[i], 'idref');
    if (idref.length > 0) {
      spineIds.push(idref);
    }
  }

  let spineItems: EpubItem[] = [];
  for (let i = 0; i < spineIds.length; i++) {
    const item = manifest.get(spineIds[i]);
    if (item !== undefined && item.path.length > 0) {
      spineItems.push(item);
    }
  }
  if (spineItems.length === 0) {
    const fallback: EpubItem[] = [];
    manifest.forEach((item: EpubItem): void => {
      if (item.mediaType.indexOf('html') >= 0 || item.path.toLowerCase().endsWith('.xhtml') ||
        item.path.toLowerCase().endsWith('.html') || item.path.toLowerCase().endsWith('.htm')) {
        fallback.push(item);
      }
    });
    fallback.sort((a: EpubItem, b: EpubItem): number => naturalCompare(a.path, b.path));
    spineItems = fallback;
  }

  const assetFor = (zipPath: string): string => {
    const cached = assetMap.get(zipPath);
    if (cached !== undefined) {
      return cached;
    }
    const entry = zip.find(zipPath);
    if (entry === null) {
      return zipPath;
    }
    let bytes: Uint8Array;
    try {
      bytes = zip.readEntry(entry);
    } catch (error) {
      return zipPath;
    }
    assetCounter += 1;
    const path = 'assets/epub-' + assetCounter + '-' + HtmlText.assetKey(zipPath);
    const asset = new AssetBlob();
    asset.path = path;
    asset.bytes = bytes;
    asset.mime = HtmlText.guessMime(zipPath);
    assets.push(asset);
    assetMap.set(zipPath, path);
    return path;
  };

  const rewriteCss = (css: string, cssPath: string): string => {
    return HtmlSanitizer.sanitizeStylesheet(css, (url: string): string => {
      if (/^(data:|https?:|#)/i.test(url)) {
        return url;
      }
      const resolved = resolvePath(dirName(cssPath), url);
      return assetFor(resolved);
    });
  };

  const chapterTexts: EpubChapterText[] = [];
  const collectedCss: string[] = [];
  let coverPath = '';

  // EPUB2 NCX / EPUB3 nav give multi-level TOC trees (title, href, nesting level).
  // Keep the first non-empty nav list and first non-empty NCX list separately so
  // books carrying both do not produce duplicate entries.
  let navList: EpubTocEntry[] = [];
  let ncxList: EpubTocEntry[] = [];
  manifest.forEach((item: EpubItem): void => {
    const isNcx = item.mediaType.indexOf('dtbncx') >= 0 || item.path.toLowerCase().endsWith('.ncx');
    const isNav = item.properties.split(/\s+/).indexOf('nav') >= 0;
    if (!isNcx && !isNav) {
      return;
    }
    if ((isNcx && ncxList.length > 0) || (isNav && navList.length > 0)) {
      return;
    }
    const xml = zip.readText(item.path);
    if (xml === null) {
      return;
    }
    const parsed = isNcx ? parseNcxEntries(xml) : parseNavEntries(xml);
    const resolved: EpubTocEntry[] = [];
    const baseDir = dirName(item.path);
    for (let i = 0; i < parsed.length; i++) {
      const entry = parsed[i];
      if (entry.title.length === 0 || entry.href.length === 0 ||
        isExternalHref(entry.href.trim())) {
        continue;
      }
      resolveTocTarget(baseDir, entry.href, entry);
      if (entry.zipPath.length > 0) {
        resolved.push(entry);
      }
    }
    if (isNcx) {
      ncxList = resolved;
    } else {
      navList = resolved;
    }
  });
  const tocList: EpubTocEntry[] = navList.length > 0 ? navList : ncxList;
  const firstTocByPath: Map<string, EpubTocEntry> = new Map<string, EpubTocEntry>();
  for (let i = 0; i < tocList.length; i++) {
    const entry = tocList[i];
    if (!firstTocByPath.has(entry.zipPath)) {
      firstTocByPath.set(entry.zipPath, entry);
    }
  }

  let fallbackLevel = 0;
  for (let i = 0; i < spineItems.length; i++) {
    const item = spineItems[i];
    const raw = zip.readText(item.path);
    if (raw === null) {
      continue;
    }
    let body = raw;
    const bodyMatch = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch !== null) {
      body = bodyMatch[1];
    } else {
      body = raw.replace(/<head[\s\S]*?<\/head>/gi, '');
    }

    const tocEntry = firstTocByPath.get(item.path);
    let chapterTitle = tocEntry !== undefined ? tocEntry.title : '';
    if (chapterTitle.length === 0) {
      const headingMatch = body.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
      if (headingMatch !== null) {
        chapterTitle = HtmlText.truncate(HtmlText.stripTags(headingMatch[1]), 80);
      }
    }
    if (chapterTitle.length === 0) {
      const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (titleMatch !== null) {
        chapterTitle = HtmlText.truncate(HtmlText.decodeEntities(titleMatch[1]), 80);
      }
    }
    if (chapterTitle.length === 0 && publisherStyles) {
      const heading = body.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
      if (heading !== null) {
        chapterTitle = HtmlText.truncate(HtmlText.stripTags(heading[1]), 80);
      }
    }

    if (publisherStyles) {
      const linkPattern = /<link\b[^>]*>/gi;
      let linkMatch = linkPattern.exec(raw);
      while (linkMatch !== null) {
        const tagText = linkMatch[0];
        if (/stylesheet/i.test(tagText)) {
          const hrefMatch = tagText.match(/href\s*=\s*("([^"]*)"|'([^']*)')/i);
          if (hrefMatch !== null) {
            const href = hrefMatch[2] !== undefined ? hrefMatch[2] : hrefMatch[3];
            const cssPath = resolvePath(dirName(item.path), href);
            const css = zip.readText(cssPath);
            if (css !== null) {
              collectedCss.push(rewriteCss(css, cssPath));
            }
          }
        }
        linkMatch = linkPattern.exec(raw);
      }
      const stylePattern = /<style[^>]*>([\s\S]*?)<\/style>/gi;
      let styleMatch = stylePattern.exec(raw);
      while (styleMatch !== null) {
        collectedCss.push(rewriteCss(styleMatch[1], item.path));
        styleMatch = stylePattern.exec(raw);
      }
    }

    const resolveLocalResource = (url: string): string => {
      const resolved = resolvePath(dirName(item.path), url.trim());
      return assetFor(resolved);
    };
    const rewriteInlineCss = (value: string): string => rewriteCss(value, item.path);
    const sanitizedBody = HtmlSanitizer.sanitizeBody(body, resolveLocalResource, rewriteInlineCss);

    const sectionIndex = chapterTexts.length;
    const sectionId = 'epub-h-' + sectionIndex;
    const chapterText = new EpubChapterText();
    chapterText.zipPath = item.path;
    chapterText.sectionId = sectionId;
    chapterText.innerHtml = sanitizedBody;
    chapterText.title = chapterTitle.length > 0 ? chapterTitle : '第 ' + (sectionIndex + 1) + ' 章';
    chapterText.level = tocEntry !== undefined ? tocEntry.level : fallbackLevel;
    if (tocEntry !== undefined) {
      fallbackLevel = tocEntry.level;
    }
    chapterTexts.push(chapterText);

    if (item.properties.indexOf('cover-image') >= 0 && coverPath.length === 0) {
      coverPath = assetFor(item.path);
    }
  }

  if (coverPath.length === 0) {
    const metas = XmlLite.tags(opf, 'meta');
    let coverId = '';
    for (let i = 0; i < metas.length; i++) {
      if (XmlLite.attr(metas[i], 'name').toLowerCase() === 'cover') {
        coverId = XmlLite.attr(metas[i], 'content');
        break;
      }
    }
    if (coverId.length > 0) {
      const coverItem = manifest.get(coverId);
      if (coverItem !== undefined) {
        coverPath = assetFor(coverItem.path);
      }
    }
  }

  const pathToSection: Map<string, number> = new Map<string, number>();
  for (let i = 0; i < chapterTexts.length; i++) {
    const path = chapterTexts[i].zipPath;
    if (!pathToSection.has(path)) {
      pathToSection.set(path, i);
    }
  }

  // Isolate inner ids per chapter and rewrite internal links against the final
  // post-sanitize id maps so every anchor survives sanitization and is unique.
  for (let i = 0; i < chapterTexts.length; i++) {
    const chapter = chapterTexts[i];
    prefixChapterIds(chapter.innerHtml, i, chapter.sectionId, chapter);
  }
  for (let i = 0; i < chapterTexts.length; i++) {
    rewriteChapterHrefs(chapterTexts[i], pathToSection, chapterTexts);
  }

  const htmlParts: string[] = [];
  const modelTexts: string[] = [];
  let totalText = 0;
  for (let i = 0; i < chapterTexts.length; i++) {
    const chapter = chapterTexts[i];
    chapter.html = '<section class="epub-chapter" id="' + chapter.sectionId + '">' +
      chapter.innerHtml + '</section>';
    chapter.text = HtmlText.stripTags(chapter.innerHtml);
    chapter.charStart = totalText;
    htmlParts.push(chapter.html);
    modelTexts.push(chapter.text);
    totalText += chapter.text.length;
  }
  book.html = htmlParts.join('\n');
  book.assets = assets;
  book.coverPath = coverPath;
  book.css = publisherStyles ? collectedCss.join('\n') : '';
  book.textModel = HtmlText.buildTextModel(modelTexts);

  // Multi-level TOC entries (resolved into the spine) plus any spine section no
  // TOC entry points to (e.g. cover page). Sorted by document position so both
  // `progress` and DOM anchor positions are monotonically non-decreasing.
  const candidates: EpubChapterCandidate[] = [];
  const sectionTargeted: boolean[] = [];
  for (let i = 0; i < chapterTexts.length; i++) {
    sectionTargeted.push(false);
  }

  for (let i = 0; i < tocList.length; i++) {
    const entry = tocList[i];
    const targetSec = pathToSection.get(entry.zipPath);
    if (targetSec === undefined || targetSec < 0 || targetSec >= chapterTexts.length) {
      continue;
    }
    sectionTargeted[targetSec] = true;
    const targetChapter = chapterTexts[targetSec];
    const link = new ChapterLink();
    link.title = entry.title;
    link.level = entry.level >= 0 ? entry.level : 0;

    let anchorId = targetChapter.sectionId;
    let localCharOffset = 0;
    if (entry.fragment.length > 0) {
      const mappedId = targetChapter.idMap.get(entry.fragment);
      const tagOffset = targetChapter.idOffsets.get(entry.fragment);
      if (mappedId !== undefined && tagOffset !== undefined) {
        anchorId = mappedId;
        const beforeHtml = targetChapter.innerHtml.substring(0, tagOffset);
        localCharOffset = Math.min(targetChapter.text.length,
          HtmlText.stripTags(beforeHtml).length);
      }
    }
    link.anchorId = anchorId;
    link.locatorText = localCharOffset > 0
      ? HtmlText.firstLine(targetChapter.text.substring(localCharOffset), 60)
      : '';
    if (link.locatorText.length === 0) {
      link.locatorText = HtmlText.firstLine(targetChapter.text, 60);
    }

    const candidate = new EpubChapterCandidate();
    candidate.link = link;
    candidate.order = candidates.length;
    candidate.targetSection = targetSec;
    candidate.charOffset = Math.min(totalText, targetChapter.charStart + localCharOffset);
    candidates.push(candidate);
  }

  for (let i = 0; i < chapterTexts.length; i++) {
    if (sectionTargeted[i]) {
      continue;
    }
    const chapter = chapterTexts[i];
    const link = new ChapterLink();
    link.title = chapter.title;
    link.anchorId = chapter.sectionId;
    link.level = chapter.level >= 0 ? chapter.level : 0;
    link.locatorText = HtmlText.firstLine(chapter.text, 60);

    const candidate = new EpubChapterCandidate();
    candidate.link = link;
    candidate.order = candidates.length;
    candidate.targetSection = i;
    candidate.charOffset = chapter.charStart;
    candidates.push(candidate);
  }

  // Sort by target spine section while keeping original TOC order inside each
  // section, so fallback section anchors never invert parent/child hierarchy.
  candidates.sort((a: EpubChapterCandidate, b: EpubChapterCandidate): number => {
    return a.targetSection !== b.targetSection ?
      a.targetSection - b.targetSection : a.order - b.order;
  });
  let lastProgress = 0;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    let progress = totalText > 0 ? candidate.charOffset / totalText : 0;
    progress = Math.min(1, Math.max(0, progress));
    if (progress < lastProgress) {
      progress = lastProgress;
    }
    candidate.link.progress = progress;
    lastProgress = progress;
    book.chapters.push(candidate.link);
  }
  return book;
}

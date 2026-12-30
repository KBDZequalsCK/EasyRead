import { AssetBlob, ChapterLink, TextChapter, TextModel } from './BookTypes';

export class HtmlText {
  static escape(value: string): string {
    let result = '';
    for (let i = 0; i < value.length; i++) {
      const ch = value.charAt(i);
      if (ch === '&') {
        result += '&amp;';
      } else if (ch === '<') {
        result += '&lt;';
      } else if (ch === '>') {
        result += '&gt;';
      } else if (ch === '"') {
        result += '&quot;';
      } else {
        result += ch;
      }
    }
    return result;
  }

  static escapeAttr(value: string): string {
    return HtmlText.escape(value).split('\'').join('&#39;');
  }

  static decodeEntities(value: string): string {
    if (value.indexOf('&') < 0) {
      return value;
    }
    return value
      .replace(/&nbsp;/g, ' ')
      .replace(/&#160;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, '\'')
      .replace(/&apos;/g, '\'')
      .replace(/&mdash;/g, '—')
      .replace(/&ndash;/g, '–')
      .replace(/&hellip;/g, '…')
      .replace(/&ldquo;/g, '“')
      .replace(/&rdquo;/g, '”')
      .replace(/&lsquo;/g, '‘')
      .replace(/&rsquo;/g, '’')
      .replace(/&#x([0-9a-fA-F]+);/g, (match: string, hex: string): string => {
        return String.fromCodePoint(parseInt(hex, 16));
      })
      .replace(/&#([0-9]+);/g, (match: string, digits: string): string => {
        return String.fromCodePoint(parseInt(digits, 10));
      });
  }

  /** Removes scripts/styles/head and tags, keeping readable block breaks. */
  static stripTags(html: string): string {
    let text = html;
    text = text.replace(/<head[\s\S]*?<\/head>/gi, '');
    text = text.replace(/<script[\s\S]*?<\/script>/gi, '');
    text = text.replace(/<style[\s\S]*?<\/style>/gi, '');
    text = text.replace(/<br\s*\/?>/gi, '\n');
    text = text.replace(/<\/(p|div|h[1-6]|li|tr|section|article|blockquote|pre)>/gi, '\n');
    text = text.replace(/<[^>]+>/g, '');
    text = HtmlText.decodeEntities(text);
    text = text.replace(/\r\n?/g, '\n');
    text = text.replace(/[ \t\u3000]+/g, ' ');
    text = text.replace(/ *\n */g, '\n');
    text = text.replace(/\n{3,}/g, '\n\n');
    return text.trim();
  }

  static normalizeNewlines(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  static collapseWhitespace(value: string): string {
    return value.replace(/\s+/g, ' ').trim();
  }

  static truncate(value: string, maxLength: number): string {
    const collapsed = HtmlText.collapseWhitespace(value);
    if (collapsed.length <= maxLength) {
      return collapsed;
    }
    return collapsed.substring(0, maxLength) + '…';
  }

  static headingFromHtml(html: string): string {
    const match = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
    if (match !== null) {
      const title = HtmlText.stripTags(match[1]);
      if (title.length > 0) {
        return HtmlText.truncate(title, 80);
      }
    }
    return '';
  }

  static firstLine(text: string, maxLength: number = 60): string {
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.length > 0) {
        return line.length <= maxLength ? line : '';
      }
    }
    return '';
  }

  static chapterTitle(text: string, fallback: string): string {
    const normalized = HtmlText.normalizeNewlines(text);
    const first = HtmlText.firstLine(normalized, 80);
    if (first.length > 0) {
      return HtmlText.truncate(first, 60);
    }
    return fallback;
  }

  static isChapterHeading(line: string): boolean {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.length > 60) {
      return false;
    }
    return /^(第[0-9０-９零〇一二三四五六七八九十百千万两]+[章节回卷]|Chapter\s+\d+)/i.test(trimmed);
  }

  /** Paragraph HTML for a plain-text chapter, preserving blank lines. */
  static paragraphsHtml(text: string): string {
    const normalized = HtmlText.normalizeNewlines(text);
    const blocks = normalized.split(/\n{2,}/);
    const parts: string[] = [];
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i].replace(/^\n+|\n+$/g, '');
      if (block.trim().length === 0) {
        continue;
      }
      const inner = HtmlText.escape(block).replace(/\n/g, '<br/>');
      parts.push('<p>' + inner + '</p>');
    }
    return parts.join('\n');
  }

  static buildTextModel(chapters: string[]): TextModel {
    const model = new TextModel();
    let cursor = 0;
    for (let i = 0; i < chapters.length; i++) {
      const text = chapters[i];
      if (text.length === 0) {
        continue;
      }
      const chapter = new TextChapter();
      chapter.text = text;
      chapter.start = cursor;
      chapter.length = text.length;
      cursor += text.length;
      model.chapters.push(chapter);
    }
    model.totalLength = cursor;
    return model;
  }

  static chapterLinksFromTextModel(model: TextModel, fallback: string): ChapterLink[] {
    const result: ChapterLink[] = [];
    for (let i = 0; i < model.chapters.length; i++) {
      const chapter = model.chapters[i];
      const link = new ChapterLink();
      link.title = HtmlText.chapterTitle(chapter.text, fallback + ' ' + (i + 1));
      link.progress = model.totalLength > 0 ? chapter.start / model.totalLength : 0;
      link.locatorText = HtmlText.firstLine(HtmlText.normalizeNewlines(chapter.text), 60);
      result.push(link);
    }
    return result;
  }

  static anchorId(prefix: string, index: number): string {
    return prefix + '-' + index;
  }

  /** Replaces `url(...)` and `src` values inside publisher CSS with assets. */
  static rewriteCssUrls(css: string, resolve: (url: string) => string): string {
    return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match: string, quote: string, url: string): string => {
      if (/^(data:|https?:|#)/i.test(url)) {
        return match;
      }
      const mapped = resolve(url);
      return 'url("' + mapped + '")';
    });
  }

  static guessMime(path: string): string {
    const lower = path.toLowerCase();
    if (lower.endsWith('.png')) {
      return 'image/png';
    }
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
      return 'image/jpeg';
    }
    if (lower.endsWith('.gif')) {
      return 'image/gif';
    }
    if (lower.endsWith('.webp')) {
      return 'image/webp';
    }
    if (lower.endsWith('.svg')) {
      return 'image/svg+xml';
    }
    if (lower.endsWith('.bmp')) {
      return 'image/bmp';
    }
    if (lower.endsWith('.woff')) {
      return 'font/woff';
    }
    if (lower.endsWith('.woff2')) {
      return 'font/woff2';
    }
    if (lower.endsWith('.ttf')) {
      return 'font/ttf';
    }
    if (lower.endsWith('.otf')) {
      return 'font/otf';
    }
    return 'application/octet-stream';
  }

  static assetKey(path: string): string {
    let key = path.replace(/\\/g, '/');
    const slash = key.lastIndexOf('/');
    if (slash >= 0) {
      key = key.substring(slash + 1);
    }
    key = key.replace(/[^A-Za-z0-9._-]/g, '_');
    return key.length > 0 ? key : 'asset.bin';
  }

  static addAsset(assets: AssetBlob[], path: string, bytes: Uint8Array): string {
    const asset = new AssetBlob();
    asset.path = path;
    asset.bytes = bytes;
    asset.mime = HtmlText.guessMime(path);
    assets.push(asset);
    return path;
  }
}

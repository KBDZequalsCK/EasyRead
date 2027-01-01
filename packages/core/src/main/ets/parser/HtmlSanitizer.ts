/**
 * Shared whitelist HTML sanitizer for every renderer's body fragment.
 *
 * Hand-written linear tokenizer: `cursor` in HtmlTokenReader only moves forward,
 * and dropped containers advance the same reader cursor past their contents, so
 * every character is visited O(1) times. No DOM and no backtracking regexes.
 *
 * Attribute values extracted here are RAW HTML substrings; decodeEntitiesOnce
 * decodes them exactly once to reproduce DOM getAttribute() semantics, checks
 * run on that decoded value, and output attributes are re-escaped and quoted.
 */

function stringSet(items: string[]): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    set.add(items[i]);
  }
  return set;
}

function stringMap(entries: string[][]): Map<string, string> {
  const map = new Map<string, string>();
  for (let i = 0; i < entries.length; i++) {
    map.set(entries[i][0], entries[i][1]);
  }
  return map;
}

const TOKEN_TEXT: number = 1;
const TOKEN_OPEN: number = 2;
const TOKEN_CLOSE: number = 3;

const DROP_CONTENTS: Set<string> = stringSet([
  'script', 'iframe', 'object', 'embed', 'form', 'link', 'meta', 'base', 'style',
  'applet', 'frame', 'frameset', 'portal', 'fencedframe', 'template', 'noscript',
  'svg', 'math', 'audio', 'video', 'source', 'track', 'canvas', 'input', 'button',
  'select', 'textarea', 'option', 'optgroup', 'head'
]);

const RAW_TEXT_DROP: Set<string> = stringSet([
  'script', 'style', 'iframe', 'textarea', 'noscript'
]);

const VOID_TAGS: Set<string> = stringSet([
  'area', 'base', 'br', 'col', 'embed', 'frame', 'hr', 'img', 'input', 'link',
  'meta', 'param', 'source', 'track', 'wbr'
]);

const ALLOWED_TAGS: Set<string> = stringSet([
  'article', 'section', 'div', 'span', 'p', 'br', 'hr',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'em', 'strong', 'b', 'i', 'u', 's', 'strike', 'sub', 'sup', 'small', 'big',
  'mark', 'del', 'ins', 'code', 'pre', 'blockquote', 'q', 'cite', 'abbr', 'dfn',
  'time', 'kbd', 'samp', 'var', 'ruby', 'rt', 'rp', 'bdi', 'bdo', 'wbr',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  'figure', 'figcaption', 'img', 'picture', 'a', 'font', 'center', 'tt', 'nobr',
  'nav', 'aside', 'header', 'footer', 'address', 'details', 'summary'
]);

const GLOBAL_ATTRIBUTES: Set<string> = stringSet([
  'id', 'class', 'style', 'title', 'lang', 'dir', 'role'
]);

const TAG_ATTRIBUTES: Map<string, string> = stringMap([
  ['a', 'href target rel'],
  ['img', 'src alt width height loading decoding poster'],
  ['ol', 'start reversed type'],
  ['ul', 'type'],
  ['li', 'value'],
  ['td', 'colspan rowspan headers'],
  ['th', 'colspan rowspan headers scope'],
  ['col', 'span'],
  ['colgroup', 'span'],
  ['time', 'datetime'],
  ['font', 'color face size'],
  ['details', 'open']
]);

const NAMED_ENTITIES: Map<string, string> = stringMap([
  ['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', '\''],
  ['nbsp', '\u00A0'], ['colon', ':'], ['Tab', '\t'], ['NewLine', '\n'],
  ['copy', '\u00A9'], ['reg', '\u00AE'], ['AMP', '&'], ['LT', '<'], ['GT', '>'], ['QUOT', '"'], ['mdash', '\u2014'], ['ndash', '\u2013'],
  ['hellip', '\u2026'], ['ldquo', '\u201C'], ['rdquo', '\u201D'],
  ['lsquo', '\u2018'], ['rsquo', '\u2019']
]);

const LEGACY_NO_SEMICOLON: Set<string> = stringSet([
  'amp', 'lt', 'gt', 'quot', 'nbsp'
]);

/**
 * Maps a numeric character reference to a valid Unicode code point.
 * NUL, values above U+10FFFF and the UTF-16 surrogate range become U+FFFD,
 * which is the HTML5 / WHATWG rule for numeric character references.
 * Shared by every decoder so one bad reference can never throw a RangeError
 * and take the whole book down.
 */
export function safeCodePoint(codePoint: number): number {
  if (!isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10FFFF) {
    return 0xFFFD;
  }
  const value = Math.floor(codePoint);
  if (value < 0xD800 || value > 0xDFFF) {
    return value;
  }
  return 0xFFFD;
}

class HtmlToken {
  type: number = TOKEN_TEXT;
  text: string = '';
  tag: string = '';
  attrStart: number = 0;
  attrEnd: number = 0;
  selfClosing: boolean = false;
  end: number = 0;
}

class EntityMatch {
  value: string = '';
  end: number = 0;
}

class HtmlTokenReader {
  source: string;
  cursor: number = 0;
  private length: number;

  constructor(source: string) {
    this.source = source;
    this.length = source.length;
  }

  next(): HtmlToken | null {
    const source = this.source;
    const length = this.length;
    while (this.cursor < length) {
      const lt = source.indexOf('<', this.cursor);
      if (lt < 0) {
        const tail = source.substring(this.cursor);
        this.cursor = length;
        if (tail.length > 0) {
          const textToken = new HtmlToken();
          textToken.type = TOKEN_TEXT;
          textToken.text = tail;
          return textToken;
        }
        return null;
      }
      if (lt > this.cursor) {
        const text = source.substring(this.cursor, lt);
        this.cursor = lt;
        const textToken = new HtmlToken();
        textToken.type = TOKEN_TEXT;
        textToken.text = text;
        return textToken;
      }
      // source[cursor] === '<'
      if (source.startsWith('<!--', lt)) {
        if (source.startsWith('<!-->', lt)) {
          this.cursor = lt + 5;
          continue;
        }
        if (source.startsWith('<!--->', lt)) {
          this.cursor = lt + 6;
          continue;
        }
        const close = source.indexOf('-->', lt + 4);
        this.cursor = close < 0 ? length : close + 3;
        continue;
      }
      if (source.startsWith('<![CDATA[', lt)) {
        const close = source.indexOf(']]>', lt + 9);
        this.cursor = close < 0 ? length : close + 3;
        continue;
      }
      if (source.startsWith('<?', lt)) {
        const close = source.indexOf('>', lt + 2);
        this.cursor = close < 0 ? length : close + 1;
        continue;
      }
      if (source.startsWith('<!', lt)) {
        this.cursor = skipHtmlDeclaration(source, lt + 2);
        continue;
      }
      if (source.startsWith('</', lt)) {
        const p = lt + 2;
        if (p < length && isAsciiAlphaCharCode(source.charCodeAt(p))) {
          const end = findHtmlTagEnd(source, p + 1);
          if (end < 0) {
            this.cursor = length;
            return null;
          }
          let nameEnd = p + 1;
          while (nameEnd < end && !isHtmlSpaceCharCode(source.charCodeAt(nameEnd)) &&
            source.charAt(nameEnd) !== '/') {
            nameEnd += 1;
          }
          const rawName = source.substring(p, nameEnd).toLowerCase();
          const token = new HtmlToken();
          token.type = TOKEN_CLOSE;
          token.tag = localHtmlTagName(rawName);
          token.end = end + 1;
          this.cursor = end + 1;
          return token;
        }
        const close = source.indexOf('>', p);
        this.cursor = close < 0 ? length : close + 1;
        continue;
      }
      if (lt + 1 < length && isAsciiAlphaCharCode(source.charCodeAt(lt + 1))) {
        const p = lt + 1;
        const end = findHtmlTagEnd(source, p + 1);
        if (end < 0) {
          this.cursor = length;
          return null;
        }
        let nameEnd = p + 1;
        while (nameEnd < end && !isHtmlSpaceCharCode(source.charCodeAt(nameEnd)) &&
          source.charAt(nameEnd) !== '/') {
          nameEnd += 1;
        }
        const rawName = source.substring(p, nameEnd).toLowerCase();
        const token = new HtmlToken();
        token.type = TOKEN_OPEN;
        token.tag = localHtmlTagName(rawName);
        token.attrStart = nameEnd;
        token.attrEnd = end;
        token.selfClosing = source.charAt(end - 1) === '/';
        token.end = end + 1;
        this.cursor = end + 1;
        return token;
      }
      const literalLt = new HtmlToken();
      literalLt.type = TOKEN_TEXT;
      literalLt.text = '&lt;';
      this.cursor = lt + 1;
      return literalLt;
    }
    return null;
  }

}

function isAsciiAlphaCharCode(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isHtmlSpaceCharCode(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0A || code === 0x0C || code === 0x0D;
}

function findHtmlTagEnd(source: string, from: number): number {
  const length = source.length;
  let quote = 0;
  for (let i = from; i < length; i++) {
    const code = source.charCodeAt(i);
    if (quote !== 0) {
      if (code === quote) {
        quote = 0;
      }
    } else if (code === 0x22 || code === 0x27) {
      quote = code;
    } else if (code === 0x3E) {
      return i;
    }
  }
  return -1;
}

function skipHtmlDeclaration(xml: string, from: number): number {
  const length = xml.length;
  let quote = 0;
  let bracketDepth = 0;
  for (let i = from; i < length; i++) {
    const code = xml.charCodeAt(i);
    if (quote !== 0) {
      if (code === quote) {
        quote = 0;
      }
      continue;
    }
    if (code === 0x22 || code === 0x27) {
      quote = code;
    } else if (code === 0x5B) {
      bracketDepth += 1;
    } else if (code === 0x5D) {
      if (bracketDepth > 0) {
        bracketDepth -= 1;
      }
    } else if (code === 0x3E && bracketDepth === 0) {
      return i + 1;
    }
  }
  return length;
}

function localHtmlTagName(lowerFullName: string): string {
  const colon = lowerFullName.lastIndexOf(':');
  return colon >= 0 ? lowerFullName.substring(colon + 1) : lowerFullName;
}

export class HtmlSanitizer {
  /**
   * Whitelists a final book-body fragment. Optional hooks run BEFORE url/style
   * checks so EPUB can rewrite local image src to extracted asset paths and
   * local style url(...) references; unsafe results are still rejected after.
   */
  static sanitizeBody(html: string,
    resolveResource: ((url: string) => string) | null = null,
    rewriteInlineCss: ((css: string) => string) | null = null): string {
    if (html.length === 0) {
      return '';
    }
    const reader = new HtmlTokenReader(html);
    const out: string[] = [];
    const openStack: string[] = [];

    let token = reader.next();
    while (token !== null) {
      if (token.type === TOKEN_TEXT) {
        out.push(token.text);
        token = reader.next();
        continue;
      }
      const tag = token.tag;
      if (token.type === TOKEN_CLOSE) {
        let foundIndex = -1;
        for (let i = openStack.length - 1; i >= 0; i--) {
          if (openStack[i] === tag) {
            foundIndex = i;
            break;
          }
        }
        while (openStack.length > foundIndex && foundIndex >= 0) {
          const closed = openStack.pop();
          if (closed !== undefined) {
            out.push('</' + closed + '>');
          }
        }
        token = reader.next();
        continue;
      }

      if (DROP_CONTENTS.has(tag)) {
        if (!VOID_TAGS.has(tag)) {
          if (RAW_TEXT_DROP.has(tag)) {
            reader.cursor = HtmlSanitizer.skipRawTextElement(html, reader.cursor, tag);
          } else {
            reader.cursor = HtmlSanitizer.skipBalancedElement(reader, tag);
          }
        }
        token = reader.next();
        continue;
      }

      if (!ALLOWED_TAGS.has(tag)) {
        token = reader.next();
        continue;
      }

      out.push(HtmlSanitizer.buildAllowedOpenTag(html, token, tag, resolveResource, rewriteInlineCss));
      if (!VOID_TAGS.has(tag)) {
        openStack.push(tag);
      }
      token = reader.next();
    }

    while (openStack.length > 0) {
      const closed = openStack.pop();
      if (closed !== undefined) {
        out.push('</' + closed + '>');
      }
    }
    return out.join('');
  }

  /**
   * Returns safe URL or '' (drop attribute). kind: 'link' or 'image' (or 'stylesheet').
   * Images allow relative paths, #fragments, whitelisted bitmap data: URLs,
   * remote https: URLs and plain http: only on loopback (127.0.0.1/localhost/[::1]).
   */
  static safeUrl(value: string, kind: string): string {
    const original = value.trim();
    if (original.length === 0) {
      return '';
    }
    const normalized = HtmlSanitizer.normalizedUrl(original);
    if (normalized.length === 0) {
      return '';
    }
    if (/^(?:javascript|vbscript|file|filesystem|about|chrome|chrome-extension|ms-appx|ms-local-stream|blob|view-source|mhtml):/i.test(normalized)) {
      return '';
    }
    if (/^data:/i.test(normalized)) {
      return kind === 'image' && HtmlSanitizer.isSafeImageDataUrl(normalized) ? original : '';
    }
    if (/^https:/i.test(normalized)) {
      return kind === 'link' || kind === 'image' ? original : '';
    }
    if (/^http:/i.test(normalized)) {
      if (kind === 'link' || (kind === 'image' && HtmlSanitizer.isLoopbackHttpUrl(normalized))) {
        return original;
      }
      return '';
    }
    if (/^(?:mailto|tel):/i.test(normalized)) {
      return kind === 'link' ? original : '';
    }
    if (/^\/\//.test(normalized) || /^[\\]/.test(normalized)) {
      return '';
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(normalized)) {
      return '';
    }
    return original;
  }

  /** Returns safe inline CSS (comment-stripped) or '' to drop the style attribute. */
  static safeStyle(value: string): string {
    const style = value;
    if (style.trim().length === 0) {
      return '';
    }
    const noComments = HtmlSanitizer.stripCssComments(style);
    const decoded = HtmlSanitizer.decodeCssEscapes(noComments);
    const compact = decoded.replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
    if (HtmlSanitizer.hasActiveCss(compact)) {
      return '';
    }
    if (!HtmlSanitizer.safeCssUrls(compact)) {
      return '';
    }
    return noComments;
  }

  /**
   * Sanitizes publisher stylesheet CSS: strips comments, removes all @import
   * rules (external and local), rewrites/filters url(...) targets, and drops
   * active CSS constructs. Typography and layout rules are preserved.
   */
  static sanitizeStylesheet(css: string,
    rewriteLocalUrl: ((url: string) => string) | null = null): string {
    if (css.length === 0) {
      return '';
    }
    const noComments = HtmlSanitizer.stripCssComments(css);
    const noImports = HtmlSanitizer.removeCssImports(noComments);
    const withSafeUrls = HtmlSanitizer.filterStylesheetUrls(noImports, rewriteLocalUrl);
    return HtmlSanitizer.filterCssDeclarations(withSafeUrls);
  }

  /**
   * Drops individual dangerous declarations (expression(), javascript:, -moz-binding,
   * behavior:, @import, remote/non-image urls) while preserving surrounding safe
   * rules and keeping `{`/`}` delimiters balanced.
   */
  private static filterCssDeclarations(css: string): string {
    const out: string[] = [];
    const length = css.length;
    let segmentStart = 0;
    let i = 0;
    let quote = 0;
    let parens = 0;
    while (i < length) {
      const code = css.charCodeAt(i);
      const ch = css.charAt(i);
      if (quote !== 0) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (code === quote) {
          quote = 0;
        }
        i += 1;
        continue;
      }
      if (ch === '"' || ch === '\'') {
        quote = code;
        i += 1;
        continue;
      }
      if (ch === '(') {
        parens += 1;
        i += 1;
        continue;
      }
      if (ch === ')') {
        if (parens > 0) {
          parens -= 1;
        }
        i += 1;
        continue;
      }
      if (parens === 0 && (ch === ';' || ch === '{' || ch === '}')) {
        const segment = css.substring(segmentStart, i);
        const dangerous = HtmlSanitizer.isDangerousCssFragment(segment);
        if (!dangerous) {
          out.push(segment, ch);
        } else if (ch === '{' || ch === '}') {
          out.push(ch);
        }
        segmentStart = i + 1;
      }
      i += 1;
    }
    const tail = css.substring(segmentStart);
    if (!HtmlSanitizer.isDangerousCssFragment(tail)) {
      out.push(tail);
    }
    return out.join('');
  }

  private static isDangerousCssFragment(segment: string): boolean {
    if (segment.indexOf('(') < 0 && segment.indexOf('@') < 0 && segment.indexOf(':') < 0) {
      return false;
    }
    const compact = HtmlSanitizer.decodeCssEscapes(segment)
      .replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
    return HtmlSanitizer.hasActiveCss(compact) || !HtmlSanitizer.safeCssUrls(compact);
  }

  private static hasActiveCss(compact: string): boolean {
    return compact.indexOf('expression(') >= 0 ||
      compact.indexOf('javascript:') >= 0 ||
      compact.indexOf('vbscript:') >= 0 ||
      compact.indexOf('-moz-binding') >= 0 ||
      compact.indexOf('behavior:') >= 0 ||
      compact.indexOf('@import') >= 0 ||
      compact.indexOf('-o-link') >= 0;
  }

  private static safeCssUrls(compact: string): boolean {
    let pos = 0;
    while (pos < compact.length) {
      const u = compact.indexOf('url(', pos);
      if (u < 0) {
        break;
      }
      let innerStart = u + 4;
      while (innerStart < compact.length &&
        (compact.charAt(innerStart) === '"' || compact.charAt(innerStart) === '\'')) {
        innerStart += 1;
      }
      const closeParen = compact.indexOf(')', innerStart);
      const innerEnd = closeParen >= 0 ? closeParen : compact.length;
      let targetEnd = innerEnd;
      while (targetEnd > innerStart &&
        (compact.charAt(targetEnd - 1) === '"' || compact.charAt(targetEnd - 1) === '\'')) {
        targetEnd -= 1;
      }
      const target = compact.substring(innerStart, targetEnd);
      if (target.indexOf('http:') === 0 || target.indexOf('https:') === 0 ||
        target.indexOf('//') === 0 || target.charAt(0) === '\\') {
        return false;
      }
      if (target.indexOf('data:') === 0 && !HtmlSanitizer.isSafeImageDataUrl(target)) {
        return false;
      }
      pos = closeParen >= 0 ? closeParen + 1 : compact.length;
    }
    return true;
  }

  private static filterStylesheetUrls(css: string,
    rewriteLocalUrl: ((url: string) => string) | null): string {
    const lower = css.toLowerCase();
    const out: string[] = [];
    let copyFrom = 0;
    let pos = 0;
    while (pos < lower.length) {
      const u = lower.indexOf('url(', pos);
      if (u < 0) {
        break;
      }
      // Make sure "url(" is not part of an identifier like myurl(...).
      if (u > 0) {
        const prevCode = lower.charCodeAt(u - 1);
        if ((prevCode >= 97 && prevCode <= 122) || (prevCode >= 48 && prevCode <= 57) ||
          prevCode === 45 || prevCode === 95) {
          pos = u + 4;
          continue;
        }
      }
      out.push(css.substring(copyFrom, u));
      let cursor = u + 4;
      while (cursor < css.length && HtmlSanitizer.isCssSpace(css.charCodeAt(cursor))) {
        cursor += 1;
      }
      let quote = 0;
      if (cursor < css.length && (css.charAt(cursor) === '"' || css.charAt(cursor) === '\'')) {
        quote = css.charCodeAt(cursor);
        cursor += 1;
      }
      const urlStart = cursor;
      while (cursor < css.length) {
        const code = css.charCodeAt(cursor);
        if (quote !== 0) {
          if (code === quote) {
            break;
          }
        } else if (code === 0x29 || HtmlSanitizer.isCssSpace(code)) {
          break;
        }
        cursor += 1;
      }
      const rawUrl = css.substring(urlStart, cursor);
      let endOfToken = cursor;
      if (quote !== 0 && endOfToken < css.length && css.charCodeAt(endOfToken) === quote) {
        endOfToken += 1;
      }
      while (endOfToken < css.length && HtmlSanitizer.isCssSpace(css.charCodeAt(endOfToken))) {
        endOfToken += 1;
      }
      if (endOfToken < css.length && css.charAt(endOfToken) === ')') {
        endOfToken += 1;
      }

      let mapped = rawUrl.trim();
      const lowered = mapped.toLowerCase();
      const isSpecial = lowered.startsWith('data:') || lowered.startsWith('http:') ||
        lowered.startsWith('https:') || lowered.startsWith('#') || lowered.startsWith('//');
      if (rewriteLocalUrl !== null && !isSpecial && mapped.length > 0) {
        mapped = rewriteLocalUrl(mapped);
      }
      const safe = HtmlSanitizer.safeStylesheetUrl(mapped);
      if (safe.length > 0) {
        out.push('url("' + safe.split('\\').join('\\\\').split('"').join('\\"') + '")');
      } else {
        out.push('none');
      }
      copyFrom = endOfToken;
      pos = endOfToken;
    }
    out.push(css.substring(copyFrom));
    return out.join('');
  }

  private static safeStylesheetUrl(value: string): string {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return '';
    }
    if (/^data:/i.test(trimmed)) {
      return HtmlSanitizer.isSafeImageDataUrl(trimmed) ? trimmed : '';
    }
    return HtmlSanitizer.safeUrl(trimmed, 'stylesheet');
  }

  private static removeCssImports(css: string): string {
    const out: string[] = [];
    const length = css.length;
    let copyFrom = 0;
    let cursor = 0;
    while (cursor < length) {
      const at = css.indexOf('@', cursor);
      if (at < 0) {
        break;
      }
      if (!HtmlSanitizer.isImportAt(css, at)) {
        cursor = at + 1;
        continue;
      }
      // Drop [copyFrom, at), then scan past the @import rule up to ';' (outside
      // strings/parens) or just before a closing '}' so block braces stay paired.
      out.push(css.substring(copyFrom, at));
      let i = at + 1;
      let quote = 0;
      let parens = 0;
      while (i < length) {
        const ch = css.charAt(i);
        const code = css.charCodeAt(i);
        if (quote !== 0) {
          if (ch === '\\') {
            i += 2;
            continue;
          }
          if (code === quote) {
            quote = 0;
          }
          i += 1;
          continue;
        }
        if (ch === '"' || ch === '\'') {
          quote = code;
          i += 1;
          continue;
        }
        if (ch === '(') {
          parens += 1;
        } else if (ch === ')') {
          if (parens > 0) {
            parens -= 1;
          }
        } else if (parens === 0 && ch === ';') {
          i += 1;
          break;
        } else if (parens === 0 && ch === '}') {
          break;
        }
        i += 1;
      }
      copyFrom = Math.min(i, length);
      cursor = copyFrom;
    }
    out.push(css.substring(copyFrom));
    return out.join('');
  }

  private static isImportAt(css: string, at: number): boolean {
    const windowText = css.substring(at + 1, Math.min(css.length, at + 48));
    const decoded = HtmlSanitizer.decodeCssEscapes(windowText).toLowerCase();
    if (!decoded.startsWith('import')) {
      return false;
    }
    if (decoded.length === 6) {
      return true;
    }
    const after = decoded.charAt(6);
    const code = decoded.charCodeAt(6);
    return HtmlSanitizer.isCssSpace(code) || after === '(' || after === '"' ||
      after === '\'' || after === ';';
  }

  private static isCssSpace(code: number): boolean {
    return code === 0x20 || code === 0x09 || code === 0x0A || code === 0x0C || code === 0x0D;
  }

  private static stripCssComments(css: string): string {
    if (css.indexOf('/*') < 0) {
      return css;
    }
    const out: string[] = [];
    let cursor = 0;
    while (cursor < css.length) {
      const start = css.indexOf('/*', cursor);
      if (start < 0) {
        out.push(css.substring(cursor));
        break;
      }
      out.push(css.substring(cursor, start));
      const end = css.indexOf('*/', start + 2);
      if (end < 0) {
        break;
      }
      cursor = end + 2;
    }
    return out.join('');
  }

  private static decodeCssEscapes(css: string): string {
    if (css.indexOf('\\') < 0) {
      return css;
    }
    const out: string[] = [];
    const length = css.length;
    let cursor = 0;
    while (cursor < length) {
      const slash = css.indexOf('\\', cursor);
      if (slash < 0) {
        out.push(css.substring(cursor));
        break;
      }
      out.push(css.substring(cursor, slash));
      let next = slash + 1;
      if (next >= length) {
        break;
      }
      const code = css.charCodeAt(next);
      if (code === 0x0A || code === 0x0C || code === 0x0D) {
        if (code === 0x0D && next + 1 < length && css.charCodeAt(next + 1) === 0x0A) {
          next += 1;
        }
        next += 1;
        cursor = next;
        continue;
      }
      if (HtmlSanitizer.hexValue(code) >= 0) {
        let value = 0;
        let count = 0;
        while (next < length && count < 6 && HtmlSanitizer.hexValue(css.charCodeAt(next)) >= 0) {
          value = value * 16 + HtmlSanitizer.hexValue(css.charCodeAt(next));
          next += 1;
          count += 1;
        }
        if (next < length && HtmlSanitizer.isCssSpace(css.charCodeAt(next))) {
          if (css.charCodeAt(next) === 0x0D && next + 1 < length && css.charCodeAt(next + 1) === 0x0A) {
            next += 1;
          }
          next += 1;
        }
        const cp = safeCodePoint(value);
        out.push(String.fromCodePoint(cp));
      } else {
        out.push(css.charAt(next));
        next += 1;
      }
      cursor = next;
    }
    return out.join('');
  }

  private static hexValue(code: number): number {
    if (code >= 48 && code <= 57) {
      return code - 48;
    }
    if (code >= 65 && code <= 70) {
      return code - 65 + 10;
    }
    if (code >= 97 && code <= 102) {
      return code - 97 + 10;
    }
    return -1;
  }

  private static normalizedUrl(value: string): string {
    let text = decodeEntitiesOnce(value)
      .replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
    for (let i = 0; i < 3; i++) {
      try {
        const decoded = decodeURIComponent(text);
        if (decoded === text) {
          break;
        }
        text = decoded.replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
      } catch (error) {
        break;
      }
    }
    return text;
  }

  private static isSafeImageDataUrl(value: string): boolean {
    return /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]+$/i.test(value);
  }

  private static isLoopbackHttpUrl(normalized: string): boolean {
    return /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?(?:[/?#]|$)/i.test(normalized);
  }

  private static skipBalancedElement(reader: HtmlTokenReader, tag: string): number {
    let depth = 1;
    let inner = reader.next();
    while (inner !== null) {
      if (inner.tag === tag) {
        if (inner.type === TOKEN_OPEN && !VOID_TAGS.has(tag)) {
          depth += 1;
        } else if (inner.type === TOKEN_CLOSE) {
          depth -= 1;
          if (depth <= 0) {
            return reader.cursor;
          }
        }
      }
      inner = reader.next();
    }
    return reader.cursor;
  }

  private static skipRawTextElement(html: string, from: number, tag: string): number {
    const length = html.length;
    const tagLength = tag.length;
    let pos = from;
    while (pos < length) {
      const lt = html.indexOf('</', pos);
      if (lt < 0 || lt + 2 + tagLength > length) {
        return length;
      }
      let matches = true;
      for (let k = 0; k < tagLength; k++) {
        const code = html.charCodeAt(lt + 2 + k);
        const lower = code >= 65 && code <= 90 ? code + 32 : code;
        if (lower !== tag.charCodeAt(k)) {
          matches = false;
          break;
        }
      }
      if (matches) {
        const boundary = lt + 2 + tagLength;
        const boundaryCode = boundary < length ? html.charCodeAt(boundary) : -1;
        if (boundary >= length || isHtmlSpaceCharCode(boundaryCode) ||
          boundaryCode === 0x2F || boundaryCode === 0x3E) {
          const end = findHtmlTagEnd(html, boundary);
          return end < 0 ? length : end + 1;
        }
      }
      pos = lt + 2;
    }
    return length;
  }

  private static buildAllowedOpenTag(html: string, token: HtmlToken, tag: string,
    resolveResource: ((url: string) => string) | null,
    rewriteInlineCss: ((css: string) => string) | null): string {
    const attrNames: string[] = [];
    const attrValues: string[] = [];
    HtmlSanitizer.scanAttributes(html, token.attrStart, token.attrEnd, attrNames, attrValues);

    const keptNames: string[] = [];
    const keptValues: string[] = [];
    const tagAllowed = TAG_ATTRIBUTES.get(tag);

    for (let i = 0; i < attrNames.length; i++) {
      const name = attrNames[i];
      if (name === 'srcdoc' || name.startsWith('on')) {
        continue;
      }
      const allowed = GLOBAL_ATTRIBUTES.has(name) ||
        HtmlSanitizer.isDataOrAriaAttribute(name) ||
        (tagAllowed !== undefined && HtmlSanitizer.wordInList(tagAllowed, name));
      if (!allowed) {
        continue;
      }

      const value = attrValues[i];
      let outputValue = value;
      if (name === 'href' || name === 'xlink:href') {
        outputValue = HtmlSanitizer.safeUrl(value, 'link');
        if (outputValue.length === 0) {
          continue;
        }
      } else if (name === 'src' || name === 'poster') {
        // Validate raw value first so javascript:/remote/data:text/html never
        // reach the local asset resolver and get disguised as relative paths.
        const preCheck = HtmlSanitizer.safeUrl(value, 'image');
        if (preCheck.length === 0) {
          continue;
        }
        let candidate = value;
        const normalizedValue = HtmlSanitizer.normalizedUrl(value);
        const keepDirect = normalizedValue.indexOf('data:') === 0 ||
          normalizedValue.indexOf('#') === 0 || /^https?:/i.test(normalizedValue);
        if (resolveResource !== null && name === 'src' && !keepDirect) {
          candidate = resolveResource(value);
        }
        outputValue = HtmlSanitizer.safeUrl(candidate, 'image');
        if (outputValue.length === 0) {
          continue;
        }
      } else if (name === 'style') {
        const candidate = rewriteInlineCss !== null ? rewriteInlineCss(value) : value;
        outputValue = HtmlSanitizer.safeStyle(candidate);
        if (outputValue.length === 0) {
          continue;
        }
      } else if (name === 'target') {
        const lower = value.toLowerCase();
        if (lower !== '_blank' && lower !== '_self') {
          continue;
        }
        outputValue = lower;
      }

      keptNames.push(name);
      keptValues.push(outputValue);
    }

    if (tag === 'img') {
      if (keptNames.indexOf('loading') < 0) {
        keptNames.push('loading');
        keptValues.push('lazy');
      }
      if (keptNames.indexOf('decoding') < 0) {
        keptNames.push('decoding');
        keptValues.push('async');
      }
    }

    const parts: string[] = ['<', tag];
    for (let i = 0; i < keptNames.length; i++) {
      parts.push(' ', keptNames[i], '="', HtmlSanitizer.escapeAttribute(keptValues[i]), '"');
    }
    parts.push('>');
    return parts.join('');
  }

  private static scanAttributes(html: string, from: number, end: number,
    names: string[], values: string[]): void {
    const seen: Set<string> = new Set<string>();
    let i = from;
    while (i < end) {
      while (i < end) {
        const code = html.charCodeAt(i);
        if (isHtmlSpaceCharCode(code) || code === 0x2F) {
          i += 1;
        } else {
          break;
        }
      }
      if (i >= end) {
        break;
      }
      const nameStart = i;
      while (i < end) {
        const code = html.charCodeAt(i);
        if (isHtmlSpaceCharCode(code) || code === 0x2F || code === 0x3D) {
          break;
        }
        i += 1;
      }
      const nameEnd = i;
      if (nameEnd === nameStart) {
        // Character like '=' directly in before-attribute-name state.
        i += 1;
        continue;
      }
      let probe = i;
      while (probe < end && isHtmlSpaceCharCode(html.charCodeAt(probe))) {
        probe += 1;
      }
      let rawValue = '';
      if (probe < end && html.charCodeAt(probe) === 0x3D) {
        i = probe + 1;
        while (i < end && isHtmlSpaceCharCode(html.charCodeAt(i))) {
          i += 1;
        }
        if (i < end) {
          const ch = html.charAt(i);
          if (ch === '"' || ch === '\'') {
            const close = html.indexOf(ch, i + 1);
            if (close >= 0 && close < end) {
              rawValue = html.substring(i + 1, close);
              i = close + 1;
            } else {
              rawValue = html.substring(i + 1, end);
              i = end;
            }
          } else {
            const valueStart = i;
            while (i < end && !isHtmlSpaceCharCode(html.charCodeAt(i))) {
              i += 1;
            }
            rawValue = html.substring(valueStart, i);
          }
        }
      } else {
        i = probe > i ? probe : i;
      }

      const name = html.substring(nameStart, nameEnd).toLowerCase().split('\u0000').join('');
      if (name.length === 0 || seen.has(name)) {
        continue;
      }
      seen.add(name);
      names.push(name);
      values.push(decodeEntitiesOnce(rawValue));
    }
  }

  private static isDataOrAriaAttribute(name: string): boolean {
    let prefixLength = 0;
    if (name.startsWith('data-')) {
      prefixLength = 5;
    } else if (name.startsWith('aria-')) {
      prefixLength = 5;
    } else {
      return false;
    }
    if (name.length <= prefixLength) {
      return false;
    }
    for (let i = prefixLength; i < name.length; i++) {
      const code = name.charCodeAt(i);
      const ok = (code >= 97 && code <= 122) || (code >= 48 && code <= 57) ||
        code === 46 || code === 95 || code === 58 || code === 45;
      if (!ok) {
        return false;
      }
    }
    return true;
  }

  private static wordInList(list: string, word: string): boolean {
    return (' ' + list + ' ').indexOf(' ' + word + ' ') >= 0;
  }

  private static escapeAttribute(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

}

/**
 * HTML5-style single-pass entity decoding. Never re-scans decoded characters,
 * so `&amp;lt;` becomes the literal text `&lt;` (not `<`). Numeric references
 * may omit the semicolon per HTML5; legacy named references without a
 * semicolon follow the attribute rule (not followed by alnum or '=').
 *
 * This is the only entity decoder in the core: the sanitizer, the HTML text
 * extractor and the XML reader resolve references with the same rules, so the
 * extracted text matches what the browser DOM shows.
 */
export function decodeEntitiesOnce(text: string): string {
  if (text.indexOf('&') < 0) {
    return text;
  }
  const parts: string[] = [];
  const length = text.length;
  let cursor = 0;
  while (cursor < length) {
    const amp = text.indexOf('&', cursor);
    if (amp < 0) {
      parts.push(text.substring(cursor));
      break;
    }
    if (amp > cursor) {
      parts.push(text.substring(cursor, amp));
    }
    const match = matchEntityAt(text, amp);
    if (match !== null) {
      parts.push(match.value);
      cursor = match.end;
    } else {
      parts.push('&');
      cursor = amp + 1;
    }
  }
  return parts.join('');
}

function matchEntityAt(text: string, amp: number): EntityMatch | null {
  const length = text.length;
  if (amp + 1 >= length) {
    return null;
  }
  const next = text.charCodeAt(amp + 1);
  if (next === 0x23) {
    // Numeric character reference: &#123; / &#x1F600;
    let pos = amp + 2;
    let base = 10;
    if (pos < length && (text.charCodeAt(pos) === 0x78 || text.charCodeAt(pos) === 0x58)) {
      base = 16;
      pos += 1;
    }
    const digitsStart = pos;
    let codePoint = 0;
    while (pos < length) {
      const code = text.charCodeAt(pos);
      let digit = -1;
      if (code >= 48 && code <= 57) {
        digit = code - 48;
      } else if (base === 16 && code >= 65 && code <= 70) {
        digit = code - 65 + 10;
      } else if (base === 16 && code >= 97 && code <= 102) {
        digit = code - 97 + 10;
      }
      if (digit < 0 || digit >= base) {
        break;
      }
      if (codePoint <= 0x110000) {
        codePoint = codePoint * base + digit;
      }
      pos += 1;
    }
    if (pos === digitsStart) {
      return null;
    }
    if (pos < length && text.charCodeAt(pos) === 0x3B) {
      pos += 1;
    }
    const match = new EntityMatch();
    match.value = String.fromCodePoint(safeCodePoint(codePoint));
    match.end = pos;
    return match;
  }

  if (!(next >= 65 && next <= 90) && !(next >= 97 && next <= 122)) {
    return null;
  }
  let nameEnd = amp + 1;
  while (nameEnd < length) {
    const code = text.charCodeAt(nameEnd);
    const isAlphaNum = (code >= 65 && code <= 90) || (code >= 97 && code <= 122) ||
      (code >= 48 && code <= 57);
    if (!isAlphaNum) {
      break;
    }
    nameEnd += 1;
  }
  const hasSemicolon = nameEnd < length && text.charCodeAt(nameEnd) === 0x3B;
  const name = text.substring(amp + 1, nameEnd);
  const value = NAMED_ENTITIES.get(name);
  if (value === undefined) {
    return null;
  }
  if (hasSemicolon) {
    const match = new EntityMatch();
    match.value = value;
    match.end = nameEnd + 1;
    return match;
  }
  if (LEGACY_NO_SEMICOLON.has(name) && nameEnd < length) {
    const after = text.charCodeAt(nameEnd);
    const isAlnumOrEq = (after >= 48 && after <= 57) || (after >= 65 && after <= 90) ||
      (after >= 97 && after <= 122) || after === 0x3D;
    if (isAlnumOrEq) {
      return null;
    }
  }
  if (!hasSemicolon && !LEGACY_NO_SEMICOLON.has(name)) {
    return null;
  }
  const match = new EntityMatch();
  match.value = value;
  match.end = nameEnd;
  return match;
}

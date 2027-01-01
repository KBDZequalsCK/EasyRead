import { safeCodePoint } from './HtmlSanitizer';

export class XmlAttr {
  name: string = '';
  value: string = '';
}

export class XmlTag {
  name: string = '';
  localName: string = '';
  attrs: XmlAttr[] = [];
  selfClosing: boolean = false;
  start: number = 0;
  end: number = 0;
}

/** Minimal tag scanner for OPF/NCX/container files and DOCX-like XML. */
export class XmlLite {
  static tags(xml: string, localName: string): XmlTag[] {
    const result: XmlTag[] = [];
    const length = xml.length;
    let cursor = 0;
    while (cursor < length) {
      const lt = xml.indexOf('<', cursor);
      if (lt < 0) {
        break;
      }
      if (xml.startsWith('<!--', lt)) {
        const close = xml.indexOf('-->', lt + 4);
        cursor = close < 0 ? length : close + 3;
        continue;
      }
      if (xml.startsWith('<![CDATA[', lt)) {
        const close = xml.indexOf(']]>', lt + 9);
        cursor = close < 0 ? length : close + 3;
        continue;
      }
      if (xml.startsWith('<?', lt)) {
        const close = xml.indexOf('?>', lt + 2);
        cursor = close < 0 ? length : close + 2;
        continue;
      }
      if (xml.startsWith('<!', lt)) {
        cursor = XmlLite.skipDeclaration(xml, lt + 2);
        continue;
      }
      if (lt + 1 >= length || !XmlLite.isNameStart(xml.charCodeAt(lt + 1))) {
        cursor = lt + 1;
        continue;
      }
      let nameEnd = lt + 2;
      while (nameEnd < length && XmlLite.isNameChar(xml.charCodeAt(nameEnd))) {
        nameEnd += 1;
      }
      const tagEnd = XmlLite.findTagEnd(xml, nameEnd);
      if (tagEnd < 0) {
        break;
      }
      const fullName = xml.substring(lt + 1, nameEnd);
      const colon = fullName.indexOf(':');
      const local = colon >= 0 ? fullName.substring(colon + 1) : fullName;
      if (local === localName) {
        const tag = new XmlTag();
        tag.name = fullName;
        tag.localName = local;
        tag.selfClosing = xml.charAt(tagEnd - 1) === '/';
        tag.start = lt;
        tag.end = tagEnd + 1;
        XmlLite.parseAttrs(xml.substring(nameEnd, tagEnd), tag.attrs);
        result.push(tag);
      }
      cursor = tagEnd + 1;
    }
    return result;
  }

  /**
   * Linear equivalent of /([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*("([^"]*)"|'([^']*)')/g.
   * cursor only moves forward and every inner scan stays inside [oldCursor, cursor),
   * so malformed inputs cannot trigger quadratic re-scanning. Values stay raw
   * (entity decoding belongs to callers via XmlLite.decode / HtmlText).
   */
  static parseAttrs(source: string, target: XmlAttr[]): void {
    const length = source.length;
    let cursor = 0;
    while (cursor < length) {
      while (cursor < length && !XmlLite.isNameStart(source.charCodeAt(cursor))) {
        cursor += 1;
      }
      if (cursor >= length) {
        break;
      }
      const nameStart = cursor;
      let nameEnd = nameStart + 1;
      while (nameEnd < length && XmlLite.isNameChar(source.charCodeAt(nameEnd))) {
        nameEnd += 1;
      }
      let probe = nameEnd;
      while (probe < length && XmlLite.isRegexSpace(source.charAt(probe))) {
        probe += 1;
      }
      if (probe >= length || source.charAt(probe) !== '=') {
        cursor = probe > nameEnd ? probe : nameEnd;
        continue;
      }
      let valueStart = probe + 1;
      while (valueStart < length && XmlLite.isRegexSpace(source.charAt(valueStart))) {
        valueStart += 1;
      }
      if (valueStart >= length) {
        cursor = valueStart;
        break;
      }
      const quote = source.charAt(valueStart);
      if (quote !== '"' && quote !== '\'') {
        cursor = valueStart;
        continue;
      }
      const closeQuote = source.indexOf(quote, valueStart + 1);
      if (closeQuote < 0) {
        cursor = valueStart + 1;
        continue;
      }
      const attr = new XmlAttr();
      attr.name = source.substring(nameStart, nameEnd);
      attr.value = source.substring(valueStart + 1, closeQuote);
      target.push(attr);
      cursor = closeQuote + 1;
    }
  }

  private static findTagEnd(xml: string, from: number): number {
    const length = xml.length;
    let quote = 0;
    for (let i = from; i < length; i++) {
      const code = xml.charCodeAt(i);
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

  private static skipDeclaration(xml: string, from: number): number {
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

  private static isNameStart(code: number): boolean {
    return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
  }

  private static isNameChar(code: number): boolean {
    return XmlLite.isNameStart(code) || (code >= 48 && code <= 57) ||
      code === 45 || code === 46 || code === 58;
  }

  private static isRegexSpace(ch: string): boolean {
    return ch.trim().length === 0;
  }

  static attr(tag: XmlTag, name: string, defaultValue: string = ''): string {
    for (let i = 0; i < tag.attrs.length; i++) {
      if (tag.attrs[i].name === name) {
        return tag.attrs[i].value;
      }
    }
    // Namespaced attributes such as `xlink:href` are often written with
    // different prefixes; accept the local name as a fallback.
    for (let i = 0; i < tag.attrs.length; i++) {
      const attrName = tag.attrs[i].name;
      const local = attrName.indexOf(':') >= 0 ? attrName.substring(attrName.indexOf(':') + 1) : attrName;
      if (local === name) {
        return tag.attrs[i].value;
      }
    }
    return defaultValue;
  }

  static hasAttr(tag: XmlTag, name: string): boolean {
    return XmlLite.attr(tag, name, '\u0000') !== '\u0000';
  }

  /** Raw inner text between a tag's end and its matching close tag. */
  static inner(xml: string, tag: XmlTag): string {
    if (tag.selfClosing) {
      return '';
    }
    const pattern = new RegExp('</' + tag.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*>', 'g');
    pattern.lastIndex = tag.end;
    const match = pattern.exec(xml);
    if (match === null) {
      return '';
    }
    return xml.substring(tag.end, match.index);
  }

  static firstInner(xml: string, localName: string): string {
    const tags = XmlLite.tags(xml, localName);
    if (tags.length === 0) {
      return '';
    }
    return XmlLite.inner(xml, tags[0]);
  }

  /**
   * Decodes XML entities. `&amp;` is resolved last so `&amp;lt;` keeps the
   * literal text `&lt;`. Numeric references outside the Unicode range become
   * U+FFFD instead of throwing a RangeError on the whole book.
   */
  static decode(value: string): string {
    return value
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, '\'')
      .replace(/&#x([0-9a-fA-F]+);/g, (m: string, hex: string): string => {
        return String.fromCodePoint(safeCodePoint(parseInt(hex, 16)));
      })
      .replace(/&#([0-9]+);/g, (m: string, digits: string): string => {
        return String.fromCodePoint(safeCodePoint(parseInt(digits, 10)));
      })
      .replace(/&amp;/g, '&');
  }
}

/** Joins a relative href onto a base directory and normalizes `..`. */
export function resolvePath(baseDir: string, href: string): string {
  let value = href;
  const hash = value.indexOf('#');
  if (hash >= 0) {
    value = value.substring(0, hash);
  }
  const query = value.indexOf('?');
  if (query >= 0) {
    value = value.substring(0, query);
  }
  try {
    value = decodeURIComponent(value);
  } catch (error) {
    // Keep the raw value when it contains a stray percent sign.
  }
  if (value.startsWith('/')) {
    value = value.substring(1);
  }
  const parts: string[] = [];
  const baseParts = baseDir.length > 0 ? baseDir.split('/') : [];
  for (let i = 0; i < baseParts.length; i++) {
    if (baseParts[i].length > 0 && baseParts[i] !== '.') {
      parts.push(baseParts[i]);
    }
  }
  const segments = value.split('/');
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (segment.length === 0 || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (parts.length > 0) {
        parts.pop();
      }
    } else {
      parts.push(segment);
    }
  }
  return parts.join('/');
}

export function dirName(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash >= 0 ? path.substring(0, slash) : '';
}

export function baseName(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash >= 0 ? path.substring(slash + 1) : path;
}

export function stripExtension(path: string): string {
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  if (dot > slash) {
    return path.substring(0, dot);
  }
  return path;
}

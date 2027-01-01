import { TextCodec } from '../parser/Bytes';

/**
 * Small encoding helpers for the WebDAV client.
 *
 * Written in plain TypeScript with no platform imports: HarmonyOS provides
 * encoding through util.* and Android through browser globals, and the shared
 * client must compile and behave the same in both. Behaviour is covered by
 * packages/core/tests/webdav-client.test.mjs.
 */

export function utf8Encode(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1);
      if (low >= 0xDC00 && low <= 0xDFFF) {
        code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
        i += 1;
      }
    }
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xC0 | (code >> 6));
      out.push(0x80 | (code & 0x3F));
    } else if (code < 0x10000) {
      out.push(0xE0 | (code >> 12));
      out.push(0x80 | ((code >> 6) & 0x3F));
      out.push(0x80 | (code & 0x3F));
    } else {
      out.push(0xF0 | (code >> 18));
      out.push(0x80 | ((code >> 12) & 0x3F));
      out.push(0x80 | ((code >> 6) & 0x3F));
      out.push(0x80 | (code & 0x3F));
    }
  }
  return new Uint8Array(out);
}

export function utf8Decode(bytes: Uint8Array): string {
  return TextCodec.decodeUtf8(bytes);
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 of a UTF-8 string, for HTTP Basic authentication. */
export function base64Utf8(text: string): string {
  return base64EncodeBytes(utf8Encode(text));
}

export function base64EncodeBytes(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += BASE64_CHARS[b0 >> 2];
    out += BASE64_CHARS[((b0 & 0x03) << 4) | (b1 >> 4)];
    out += BASE64_CHARS[((b1 & 0x0F) << 2) | (b2 >> 6)];
    out += BASE64_CHARS[b2 & 0x3F];
  }
  const remaining = bytes.length - i;
  if (remaining === 1) {
    const b0 = bytes[i];
    out += BASE64_CHARS[b0 >> 2];
    out += BASE64_CHARS[(b0 & 0x03) << 4];
    out += '==';
  } else if (remaining === 2) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    out += BASE64_CHARS[b0 >> 2];
    out += BASE64_CHARS[((b0 & 0x03) << 4) | (b1 >> 4)];
    out += BASE64_CHARS[(b1 & 0x0F) << 2];
    out += '=';
  }
  return out;
}

/** Extracts the values of every DAV href element in a PROPFIND response. */
export function propfindHrefs(xml: string): string[] {
  const result: string[] = [];
  const pattern = /href\s*>\s*([^<]+?)\s*<\/[^>]*href/gi;
  let match = pattern.exec(xml);
  while (match !== null) {
    let value = match[1];
    value = value.split('&amp;').join('&');
    try {
      value = decodeURIComponent(value);
    } catch (error) {
      // Keep the raw value when it is not percent-encoded.
    }
    result.push(value);
    match = pattern.exec(xml);
  }
  return result;
}

export class PropfindEntryInfo {
  name: string = '';
  isFolder: boolean = false;
  modifiedAtMs: number = 0;
}

function unescapeXml(value: string): string {
  return value
    .split('&amp;').join('&')
    .split('&lt;').join('<')
    .split('&gt;').join('>')
    .split('&quot;').join('"')
    .split('&apos;').join("'");
}

/**
 * Parses a PROPFIND multistatus response into file entries with their server
 * modification time. Missing or unparseable `getlastmodified` yields 0, which
 * callers treat as "unknown age, never delete".
 */
export function parsePropfindEntryInfos(xml: string): PropfindEntryInfo[] {
  const result: PropfindEntryInfo[] = [];
  const responsePattern = /<(?:[\w]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?response>/gi;
  let match = responsePattern.exec(xml);
  while (match !== null) {
    const body = match[1];
    const hrefMatch = /<(?:[\w]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?href>/i.exec(body);
    if (hrefMatch === null) {
      match = responsePattern.exec(xml);
      continue;
    }
    let href = unescapeXml(hrefMatch[1].trim());
    try {
      href = decodeURIComponent(href);
    } catch (error) {
      // Keep the raw href when it is not percent-encoded.
    }
    const isFolder = href.endsWith('/') || /<(?:[\w]+:)?collection\s*\/?>/i.test(body);
    while (href.endsWith('/')) {
      href = href.substring(0, href.length - 1);
    }
    const slash = href.lastIndexOf('/');
    const name = slash >= 0 ? href.substring(slash + 1) : href;
    if (name.length > 0) {
      const info = new PropfindEntryInfo();
      info.name = name;
      info.isFolder = isFolder;
      const modMatch = /<(?:[\w]+:)?getlastmodified\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?getlastmodified>/i.exec(body);
      if (modMatch !== null) {
        const ms = Date.parse(unescapeXml(modMatch[1].trim()));
        if (!isNaN(ms) && isFinite(ms) && ms > 0) {
          info.modifiedAtMs = ms;
        }
      }
      result.push(info);
    }
    match = responsePattern.exec(xml);
  }
  return result;
}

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
  let result = '';
  let i = 0;
  while (i < bytes.length) {
    const first = bytes[i];
    let code = 0;
    let extra = 0;
    if (first < 0x80) {
      code = first;
      extra = 0;
    } else if ((first & 0xE0) === 0xC0) {
      code = first & 0x1F;
      extra = 1;
    } else if ((first & 0xF0) === 0xE0) {
      code = first & 0x0F;
      extra = 2;
    } else if ((first & 0xF8) === 0xF0) {
      code = first & 0x07;
      extra = 3;
    } else {
      result += '\uFFFD';
      i += 1;
      continue;
    }
    if (i + extra >= bytes.length) {
      result += '\uFFFD';
      break;
    }
    let valid = true;
    for (let j = 1; j <= extra; j++) {
      const byte = bytes[i + j];
      if (byte === undefined || (byte & 0xC0) !== 0x80) {
        valid = false;
        break;
      }
      code = (code << 6) | (byte & 0x3F);
    }
    if (!valid) {
      result += '\uFFFD';
      i += 1;
      continue;
    }
    i += extra + 1;
    if (code > 0xFFFF) {
      code -= 0x10000;
      result += String.fromCharCode(0xD800 + (code >> 10), 0xDC00 + (code & 0x3FF));
    } else {
      result += String.fromCharCode(code);
    }
  }
  return result;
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

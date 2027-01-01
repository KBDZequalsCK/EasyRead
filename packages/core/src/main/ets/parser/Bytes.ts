/**
 * Byte-level helpers shared by every format parser.
 * Pure TypeScript so the same code runs in ArkTS and in the Node test harness.
 */
export class Bytes {
  static readU16LE(data: Uint8Array, offset: number): number {
    return data[offset] | (data[offset + 1] << 8);
  }

  static readU16BE(data: Uint8Array, offset: number): number {
    return (data[offset] << 8) | data[offset + 1];
  }

  static readU24LE(data: Uint8Array, offset: number): number {
    return data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16);
  }

  static readU32LE(data: Uint8Array, offset: number): number {
    return (data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16) | (data[offset + 3] << 24)) >>> 0;
  }

  static readU32BE(data: Uint8Array, offset: number): number {
    return ((data[offset] << 24) | (data[offset + 1] << 16) | (data[offset + 2] << 8) | data[offset + 3]) >>> 0;
  }

  static readI32LE(data: Uint8Array, offset: number): number {
    return data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16) | (data[offset + 3] << 24);
  }

  static readI64LE(data: Uint8Array, offset: number): number {
    const low = Bytes.readU32LE(data, offset);
    const high = Bytes.readI32LE(data, offset + 4);
    return high * 4294967296 + low;
  }

  static indexOf(data: Uint8Array, signature: number[], from: number, to: number): number {
    const n = signature.length;
    const limit = Math.min(to, data.length) - n;
    for (let i = Math.max(0, from); i <= limit; i++) {
      let match = true;
      for (let j = 0; j < n; j++) {
        if (data[i + j] !== signature[j]) {
          match = false;
          break;
        }
      }
      if (match) {
        return i;
      }
    }
    return -1;
  }

  static concat(parts: Uint8Array[]): Uint8Array {
    let total = 0;
    for (let i = 0; i < parts.length; i++) {
      total += parts[i].length;
    }
    const out = new Uint8Array(total);
    let cursor = 0;
    for (let i = 0; i < parts.length; i++) {
      out.set(parts[i], cursor);
      cursor += parts[i].length;
    }
    return out;
  }

  static slice(data: Uint8Array, start: number, end: number): Uint8Array {
    return data.subarray(start, end);
  }

  static ascii(data: Uint8Array, start: number, length: number): string {
    let text = '';
    const end = Math.min(data.length, start + length);
    for (let i = start; i < end; i++) {
      text += String.fromCharCode(data[i]);
    }
    return text;
  }
}

export class TextDecodeResult {
  text: string = '';
  encoding: string = '';
  usedFallback: boolean = false;
  /** Ready-to-display warning for the reader UI, empty when nothing degraded. */
  warning: string = '';
}

/**
 * A small, dependency-free UTF-8 / UTF-16 decoder. ArkTS does provide
 * util.TextDecoder, but keeping the fallback here means the parsers stay
 * testable in Node and never depend on platform text APIs for the common case.
 */
export class TextCodec {
  private static readonly CHUNK_SIZE: number = 8192;
  static externalDecoder: ((bytes: Uint8Array, encoding: string) => string) | null = null;

  /**
   * Strict WHATWG UTF-8 decoding: overlong forms, UTF-16 surrogates and code
   * points above U+10FFFF are rejected, and U+FFFD grouping (reprocessing the
   * offending byte as a new sequence start, one replacement at EOF for an
   * incomplete sequence) matches new TextDecoder('utf-8').decode(bytes).
   */
  static decodeUtf8(data: Uint8Array): string {
    const chunks: string[] = [];
    let piece: string[] = [];
    const length = data.length;
    let i = 0;
    let bytesNeeded = 0;
    let bytesSeen = 0;
    let codePoint = 0;
    let lowerBoundary = 0x80;
    let upperBoundary = 0xBF;

    while (i < length) {
      const byte = data[i];
      if (bytesNeeded === 0) {
        if (byte <= 0x7F) {
          piece.push(String.fromCharCode(byte));
          i += 1;
        } else if (byte >= 0xC2 && byte <= 0xDF) {
          bytesNeeded = 1;
          codePoint = byte & 0x1F;
          i += 1;
        } else if (byte >= 0xE0 && byte <= 0xEF) {
          if (byte === 0xE0) {
            lowerBoundary = 0xA0;
          } else if (byte === 0xED) {
            upperBoundary = 0x9F;
          }
          bytesNeeded = 2;
          codePoint = byte & 0x0F;
          i += 1;
        } else if (byte >= 0xF0 && byte <= 0xF4) {
          if (byte === 0xF0) {
            lowerBoundary = 0x90;
          } else if (byte === 0xF4) {
            upperBoundary = 0x8F;
          }
          bytesNeeded = 3;
          codePoint = byte & 0x07;
          i += 1;
        } else {
          piece.push('\uFFFD');
          i += 1;
        }
      } else if (byte < lowerBoundary || byte > upperBoundary) {
        bytesNeeded = 0;
        bytesSeen = 0;
        codePoint = 0;
        lowerBoundary = 0x80;
        upperBoundary = 0xBF;
        piece.push('\uFFFD');
        // Reprocess `byte` as the start of a new sequence (do not advance i).
      } else {
        lowerBoundary = 0x80;
        upperBoundary = 0xBF;
        codePoint = (codePoint << 6) | (byte & 0x3F);
        bytesSeen += 1;
        i += 1;
        if (bytesSeen === bytesNeeded) {
          piece.push(codePoint <= 0xFFFF ? String.fromCharCode(codePoint) : String.fromCodePoint(codePoint));
          codePoint = 0;
          bytesNeeded = 0;
          bytesSeen = 0;
        }
      }
      if (piece.length >= TextCodec.CHUNK_SIZE) {
        chunks.push(piece.join(''));
        piece = [];
      }
    }
    if (bytesNeeded !== 0) {
      piece.push('\uFFFD');
    }
    if (piece.length > 0) {
      chunks.push(piece.join(''));
    }
    return chunks.join('');
  }

  static decodeUtf16(data: Uint8Array, littleEndian: boolean): string {
    const chunks: string[] = [];
    let piece: string[] = [];
    for (let i = 0; i + 1 < data.length; i += 2) {
      const value = littleEndian
        ? (data[i] | (data[i + 1] << 8))
        : ((data[i] << 8) | data[i + 1]);
      piece.push(String.fromCharCode(value));
      if (piece.length >= TextCodec.CHUNK_SIZE) {
        chunks.push(piece.join(''));
        piece = [];
      }
    }
    if (piece.length > 0) {
      chunks.push(piece.join(''));
    }
    return chunks.join('');
  }

  static decodeLatin1(data: Uint8Array): string {
    const result: string[] = [];
    const chunk = 8192;
    for (let start = 0; start < data.length; start += chunk) {
      const end = Math.min(data.length, start + chunk);
      let text = '';
      for (let i = start; i < end; i++) {
        text += String.fromCharCode(data[i]);
      }
      result.push(text);
    }
    return result.join('');
  }

  /**
   * Decodes text with BOM detection. `encodingHint` is only consulted when the
   * bytes carry no BOM. Non-UTF-8 legacy encodings (GBK/GB18030/Big5 etc.) go
   * through the injected platform decoder and report usedFallback when that
   * decoder is missing, throws, or returns empty text for non-empty input.
   */
  static decodeWithInfo(data: Uint8Array, encodingHint: string = ''): TextDecodeResult {
    const result = new TextDecodeResult();
    if (data.length >= 3 && data[0] === 0xEF && data[1] === 0xBB && data[2] === 0xBF) {
      result.text = TextCodec.decodeUtf8(data.subarray(3));
      result.encoding = 'utf-8';
      return result;
    }
    if (data.length >= 2 && data[0] === 0xFF && data[1] === 0xFE) {
      result.text = TextCodec.decodeUtf16(data.subarray(2), true);
      result.encoding = 'utf-16le';
      return result;
    }
    if (data.length >= 2 && data[0] === 0xFE && data[1] === 0xFF) {
      result.text = TextCodec.decodeUtf16(data.subarray(2), false);
      result.encoding = 'utf-16be';
      return result;
    }
    const normalized = encodingHint.trim().toLowerCase();
    if (normalized === 'utf-16le') {
      result.text = TextCodec.decodeUtf16(data, true);
      result.encoding = 'utf-16le';
      return result;
    }
    if (normalized === 'utf-16be') {
      result.text = TextCodec.decodeUtf16(data, false);
      result.encoding = 'utf-16be';
      return result;
    }
    if (normalized === 'iso-8859-1' || normalized === 'latin1' || normalized === 'windows-1252') {
      result.text = TextCodec.decodeLatin1(data);
      result.encoding = normalized;
      return result;
    }
    if (normalized === '' || normalized === 'utf-8' || normalized === 'utf8') {
      result.text = TextCodec.decodeUtf8(data);
      result.encoding = 'utf-8';
      return result;
    }
    if (TextCodec.externalDecoder !== null) {
      try {
        const decoded = TextCodec.externalDecoder(data, normalized);
        if (decoded.length > 0 || data.length === 0) {
          result.text = decoded;
          result.encoding = normalized;
          return result;
        }
      } catch (error) {
        // Fall back to UTF-8 below and surface the fallback to the caller.
      }
    }
    result.text = TextCodec.decodeUtf8(data);
    result.encoding = 'utf-8';
    result.usedFallback = true;
    result.warning = TextCodec.fallbackWarning(normalized);
    return result;
  }

  /**
   * The single warning wording for a decoding downgrade. Every parser that
   * falls back to UTF-8 reports it the same way, so the reader UI shows one
   * consistent message instead of one message per format.
   */
  static fallbackWarning(encoding: string): string {
    const name = encoding.trim().toUpperCase();
    if (name === 'GB18030') {
      return '平台不支持 GBK/GB18030 解码，已按 UTF-8 尝试解码，可能出现乱码';
    }
    return '平台不支持 ' + name + ' 解码，已按 UTF-8 尝试解码，可能出现乱码';
  }

  /**
   * Decodes a document without an encoding hint: BOM first, then a UTF-8
   * validity probe, then GB18030 through the platform decoder.
   *
   * Formats whose bytes reach the renderer as a plain string (Markdown, FB2)
   * use this so a Chinese book stored in GBK is decoded correctly and a
   * missing platform decoder is reported through `warning`.
   */
  static decodeDocument(data: Uint8Array): TextDecodeResult {
    const result = new TextDecodeResult();
    if (data.length >= 3 && data[0] === 0xEF && data[1] === 0xBB && data[2] === 0xBF) {
      result.text = TextCodec.decodeUtf8(data.subarray(3));
      result.encoding = 'utf-8';
      return result;
    }
    if (data.length >= 2 && data[0] === 0xFF && data[1] === 0xFE) {
      result.text = TextCodec.decodeUtf16(data.subarray(2), true);
      result.encoding = 'utf-16le';
      return result;
    }
    if (data.length >= 2 && data[0] === 0xFE && data[1] === 0xFF) {
      result.text = TextCodec.decodeUtf16(data.subarray(2), false);
      result.encoding = 'utf-16be';
      return result;
    }
    if (TextCodec.looksLikeUtf8(data)) {
      result.text = TextCodec.decodeUtf8(data);
      result.encoding = 'utf-8';
      return result;
    }
    return TextCodec.decodeWithInfo(data, 'gb18030');
  }

  static decode(data: Uint8Array, encodingHint: string = ''): string {
    return TextCodec.decodeWithInfo(data, encodingHint).text;
  }

  /** A generous UTF-8 validity probe used to choose a fallback for TXT files. */
  static looksLikeUtf8(data: Uint8Array): boolean {
    let i = 0;
    let suspicious = 0;
    let multibyte = 0;
    while (i < data.length) {
      const b = data[i];
      if (b < 0x80) {
        i += 1;
        continue;
      }
      let need = 0;
      if ((b & 0xE0) === 0xC0) {
        need = 1;
      } else if ((b & 0xF0) === 0xE0) {
        need = 2;
      } else if ((b & 0xF8) === 0xF0) {
        need = 3;
      } else {
        return false;
      }
      if (i + need >= data.length) {
        return false;
      }
      for (let j = 1; j <= need; j++) {
        if ((data[i + j] & 0xC0) !== 0x80) {
          suspicious += 1;
          break;
        }
      }
      multibyte += 1;
      i += need + 1;
    }
    return suspicious * 20 < multibyte + 1;
  }
}

/** Growable byte buffer used by the inflater and by image extraction. */
export class ByteBuffer {
  private data: Uint8Array;
  private length: number = 0;
  private maxBytes: number = 0;

  constructor(capacity: number = 65536, maxBytes: number = 2147483647) {
    if (!isFinite(capacity) || capacity < 0 || !isFinite(maxBytes) || maxBytes < 0) {
      throw new Error('ByteBuffer: invalid capacity');
    }
    this.maxBytes = Math.min(Math.floor(maxBytes), 2147483647);
    const initial = Math.min(this.maxBytes, Math.max(16, Math.floor(capacity)));
    this.data = new Uint8Array(initial);
  }

  private ensure(extra: number): void {
    if (!isFinite(extra) || extra < 0 || Math.floor(extra) !== extra) {
      throw new Error('ByteBuffer: invalid size increment');
    }
    const needed = this.length + extra;
    if (needed > this.maxBytes) {
      throw new Error('ByteBuffer: capacity exceeds limit of ' + this.maxBytes);
    }
    if (needed <= this.data.length) {
      return;
    }
    let capacity = Math.max(this.data.length, 16);
    while (capacity < needed) {
      capacity = Math.min(capacity * 2, this.maxBytes);
    }
    const next = new Uint8Array(capacity);
    next.set(this.data.subarray(0, this.length));
    this.data = next;
  }

  push(value: number): void {
    this.ensure(1);
    this.data[this.length] = value;
    this.length += 1;
  }

  pushBytes(bytes: Uint8Array): void {
    this.ensure(bytes.length);
    this.data.set(bytes, this.length);
    this.length += bytes.length;
  }

  byteAtFromEnd(distance: number): number {
    return this.data[this.length - distance];
  }

  get size(): number {
    return this.length;
  }

  toUint8Array(): Uint8Array {
    return this.data.slice(0, this.length);
  }
}

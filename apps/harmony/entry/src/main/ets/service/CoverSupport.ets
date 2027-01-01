import { fileIo as fs } from '@kit.CoreFileKit';

/**
 * File helpers for the cover worker.
 *
 * They live in their own module because a concurrent function may only use
 * imported or local symbols, never a declaration of the module it is in.
 */

/** Reads the whole file. */
export function readAllBytes(path: string): Uint8Array {
  const size = fs.statSync(path).size;
  const file = fs.openSync(path, fs.OpenMode.READ_ONLY);
  try {
    const result = new Uint8Array(size);
    if (size === 0) {
      return result;
    }
    let offset = fs.readSync(file.fd, result.buffer);
    if (offset < 0) {
      offset = 0;
    }
    if (offset < size) {
      const scratch = new ArrayBuffer(Math.min(4 * 1024 * 1024, size - offset));
      while (offset < size) {
        const want = Math.min(scratch.byteLength, size - offset);
        const read = fs.readSync(file.fd, scratch, { length: want });
        if (read <= 0) {
          break;
        }
        result.set(new Uint8Array(scratch, 0, read), offset);
        offset += read;
      }
    }
    return result;
  } finally {
    fs.closeSync(file.fd);
  }
}

/** Writes the whole buffer and flushes it to the disk. */
export function writeAllBytes(path: string, bytes: Uint8Array): void {
  const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
  try {
    let offset = 0;
    while (offset < bytes.length) {
      const start = bytes.byteOffset + offset;
      const end = bytes.byteOffset + bytes.length;
      const piece: ArrayBuffer = start === 0 && end === bytes.buffer.byteLength
        ? bytes.buffer as ArrayBuffer
        : bytes.buffer.slice(start, end);
      const written = fs.writeSync(file.fd, piece);
      if (written <= 0) {
        throw new Error('封面写入失败');
      }
      offset += written;
    }
    fs.fsyncSync(file.fd);
  } finally {
    fs.closeSync(file.fd);
  }
}

/** The file extension of a path, in lower case. */
export function extensionOf(path: string): string {
  const dot = path.lastIndexOf('.');
  return dot > 0 ? path.substring(dot + 1).toLowerCase() : 'jpg';
}

/** Escapes a text so it can be put into a JSON string. */
export function jsonEscape(text: string): string {
  let result = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const character = text.charAt(i);
    if (character === '"') {
      result += '\\"';
    } else if (character === '\\') {
      result += '\\\\';
    } else if (code < 0x20) {
      result += ' ';
    } else {
      result += character;
    }
  }
  return result;
}

/** Builds the plain JSON result the cover worker sends back. */
export function coverResultJson(coverPath: string, extension: string, title: string,
  author: string, pageCount: number, error: string): string {
  return '{"coverPath":"' + jsonEscape(coverPath) + '","extension":"' + jsonEscape(extension) +
    '","title":"' + jsonEscape(title) + '","author":"' + jsonEscape(author) +
    '","pageCount":' + pageCount + ',"error":"' + jsonEscape(error) + '}';
}

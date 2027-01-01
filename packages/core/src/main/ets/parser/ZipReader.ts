import { Bytes, TextCodec } from './Bytes';
import { inflateRaw } from './Inflate';

export class ZipEntry {
  name: string = '';
  method: number = 0;
  flags: number = 0;
  compressedSize: number = 0;
  uncompressedSize: number = 0;
  localHeaderOffset: number = 0;
  isDirectory: boolean = false;
}

/**
 * In-process ZIP reader for EPUB, DOCX and CBZ. It reads the central
 * directory once and inflates entries on demand, so a 300 MB comic costs a few
 * milliseconds to open instead of extracting every page to disk.
 */
export class ZipArchive {
  static readonly DEFAULT_MAX_ENTRY_BYTES: number = 256 * 1024 * 1024;
  static readonly DEFAULT_MAX_TOTAL_BYTES: number = 1536 * 1024 * 1024;
  /**
   * Compression-ratio guard: an entry that inflates more than 200x its
   * compressed size is a decompression bomb, not a book. Same limit as the
   * macOS native reader so both ends accept exactly the same archives.
   */
  static readonly DEFAULT_MAX_COMPRESSION_RATIO: number = 200;
  /**
   * The ratio guard only applies to entries above this decompressed size, so
   * legitimately tiny high-compression text (a 2 KB chapter that inflates to
   * 400 KB) is never rejected.
   */
  static readonly RATIO_GUARD_MIN_BYTES: number = 32 * 1024 * 1024;

  private data: Uint8Array;
  readonly entries: ZipEntry[] = [];
  private byName: Map<string, ZipEntry> = new Map<string, ZipEntry>();
  private maxEntryBytes: number = ZipArchive.DEFAULT_MAX_ENTRY_BYTES;
  private maxTotalBytes: number = ZipArchive.DEFAULT_MAX_TOTAL_BYTES;
  private maxCompressionRatio: number = ZipArchive.DEFAULT_MAX_COMPRESSION_RATIO;
  private totalInflatedBytes: number = 0;
  /**
   * Set when an entry name could not be decoded with the platform decoder
   * (typically a GBK file name on a platform without a GBK decoder). The
   * renderers copy it into `RenderedBook.encodingWarning`.
   */
  encodingWarning: string = '';

  private constructor(data: Uint8Array, maxEntryBytes: number, maxTotalBytes: number,
    maxCompressionRatio: number) {
    if (!isFinite(maxEntryBytes) || maxEntryBytes < 0 || !isFinite(maxTotalBytes) || maxTotalBytes < 0) {
      throw new Error('ZIP 解压预算参数非法');
    }
    if (!isFinite(maxCompressionRatio) || maxCompressionRatio <= 0) {
      throw new Error('ZIP 压缩比上限参数非法');
    }
    this.data = data;
    this.maxEntryBytes = Math.floor(maxEntryBytes);
    this.maxTotalBytes = Math.floor(maxTotalBytes);
    this.maxCompressionRatio = maxCompressionRatio;
  }

  static open(data: Uint8Array, maxEntryBytes: number = ZipArchive.DEFAULT_MAX_ENTRY_BYTES,
    maxTotalBytes: number = ZipArchive.DEFAULT_MAX_TOTAL_BYTES,
    maxCompressionRatio: number = ZipArchive.DEFAULT_MAX_COMPRESSION_RATIO): ZipArchive {
    const archive = new ZipArchive(data, maxEntryBytes, maxTotalBytes, maxCompressionRatio);
    archive.readCentralDirectory();
    return archive;
  }

  private readCentralDirectory(): void {
    const minimum = Math.max(0, this.data.length - 66000);
    let eocd = -1;
    for (let i = this.data.length - 22; i >= minimum; i--) {
      if (this.data[i] === 0x50 && this.data[i + 1] === 0x4B &&
        this.data[i + 2] === 0x05 && this.data[i + 3] === 0x06) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0 || eocd + 22 > this.data.length) {
      throw new Error('不是有效的 ZIP 文件');
    }
    const diskNumber = Bytes.readU16LE(this.data, eocd + 4);
    const directoryDisk = Bytes.readU16LE(this.data, eocd + 6);
    const diskCount = Bytes.readU16LE(this.data, eocd + 8);
    let count = Bytes.readU16LE(this.data, eocd + 10);
    let directorySize = Bytes.readU32LE(this.data, eocd + 12);
    let directoryOffset = Bytes.readU32LE(this.data, eocd + 16);
    const useZip64 = count === 0xFFFF || directorySize === 0xFFFFFFFF || directoryOffset === 0xFFFFFFFF;

    if (useZip64) {
      const locator = eocd - 20;
      if (locator >= 0 && Bytes.readU32LE(this.data, locator) === 0x07064B50) {
        const zip64Offset = Bytes.readI64LE(this.data, locator + 8);
        if (zip64Offset >= 0 && zip64Offset + 56 <= this.data.length &&
          Bytes.readU32LE(this.data, zip64Offset) === 0x06064B50) {
          count = Bytes.readI64LE(this.data, zip64Offset + 32);
          directorySize = Bytes.readI64LE(this.data, zip64Offset + 40);
          directoryOffset = Bytes.readI64LE(this.data, zip64Offset + 48);
        }
      }
    }

    if (!useZip64 && (diskNumber !== 0 || directoryDisk !== 0 || diskCount !== count)) {
      throw new Error('不支持分卷 ZIP 或分卷信息损坏');
    }
    if (!isFinite(count) || count < 0 || Math.floor(count) !== count ||
      !isFinite(directorySize) || directorySize < 0 ||
      !isFinite(directoryOffset) || directoryOffset < 0 ||
      directoryOffset > this.data.length || directorySize > this.data.length - directoryOffset) {
      throw new Error('ZIP 中央目录超出文件范围');
    }
    const directoryLimit = directoryOffset + directorySize;
    if (count > Math.floor((directoryLimit - directoryOffset) / 46)) {
      throw new Error('ZIP 条目数量超出中央目录容量');
    }

    let cursor = directoryOffset;
    for (let index = 0; index < count; index++) {
      if (cursor < directoryOffset || cursor + 46 > directoryLimit || cursor + 46 > this.data.length) {
        throw new Error('ZIP 中央目录条目越界');
      }
      if (Bytes.readU32LE(this.data, cursor) !== 0x02014B50) {
        throw new Error('ZIP 中央目录签名错误');
      }
      const entry = new ZipEntry();
      entry.flags = Bytes.readU16LE(this.data, cursor + 8);
      entry.method = Bytes.readU16LE(this.data, cursor + 10);
      entry.compressedSize = Bytes.readU32LE(this.data, cursor + 20);
      entry.uncompressedSize = Bytes.readU32LE(this.data, cursor + 24);
      const nameLength = Bytes.readU16LE(this.data, cursor + 28);
      const extraLength = Bytes.readU16LE(this.data, cursor + 30);
      const commentLength = Bytes.readU16LE(this.data, cursor + 32);
      entry.localHeaderOffset = Bytes.readU32LE(this.data, cursor + 42);

      const recordEnd = cursor + 46 + nameLength + extraLength + commentLength;
      if (recordEnd < cursor || recordEnd > directoryLimit || recordEnd > this.data.length) {
        throw new Error('ZIP 中央目录字段长度越界');
      }

      const nameBytes = this.data.subarray(cursor + 46, cursor + 46 + nameLength);
      entry.name = this.decodeName(nameBytes, entry.flags);

      if (entry.compressedSize === 0xFFFFFFFF || entry.uncompressedSize === 0xFFFFFFFF ||
        entry.localHeaderOffset === 0xFFFFFFFF) {
        this.applyZip64Extra(entry, cursor + 46 + nameLength, extraLength);
      }
      if (entry.compressedSize < 0 || entry.uncompressedSize < 0 || entry.localHeaderOffset < 0) {
        throw new Error('ZIP 条目大小或偏移非法');
      }
      entry.isDirectory = entry.name.endsWith('/');
      this.entries.push(entry);
      if (!entry.isDirectory) {
        this.byName.set(entry.name, entry);
        const lower = entry.name.toLowerCase();
        if (!this.byName.has(lower)) {
          this.byName.set(lower, entry);
        }
      }
      cursor = recordEnd;
    }
  }

  private applyZip64Extra(entry: ZipEntry, start: number, length: number): void {
    let cursor = start;
    const end = start + length;
    while (cursor + 4 <= end) {
      const headerId = Bytes.readU16LE(this.data, cursor);
      const size = Bytes.readU16LE(this.data, cursor + 2);
      if (headerId === 0x0001) {
        let field = cursor + 4;
        if (entry.uncompressedSize === 0xFFFFFFFF && field + 8 <= end) {
          entry.uncompressedSize = Bytes.readI64LE(this.data, field);
          field += 8;
        }
        if (entry.compressedSize === 0xFFFFFFFF && field + 8 <= end) {
          entry.compressedSize = Bytes.readI64LE(this.data, field);
          field += 8;
        }
        if (entry.localHeaderOffset === 0xFFFFFFFF && field + 8 <= end) {
          entry.localHeaderOffset = Bytes.readI64LE(this.data, field);
        }
        return;
      }
      cursor += 4 + size;
    }
  }

  /**
   * Decodes an entry name. The UTF-8 flag (bit 11) wins, then a UTF-8
   * heuristic, then the platform GBK decoder for Chinese archives.
   *
   * The platform decoder is allowed to fail: a throwing decoder must not make
   * the whole archive unopenable, so the raw bytes are decoded as Latin-1
   * (the historic ZIP fallback) and the degradation is reported through
   * `encodingWarning`.
   */
  private decodeName(bytes: Uint8Array, flags: number): string {
    const utf8Flag = (flags & 0x0800) !== 0;
    if (utf8Flag || TextCodec.looksLikeUtf8(bytes)) {
      return TextCodec.decodeUtf8(bytes);
    }
    if (TextCodec.externalDecoder !== null) {
      try {
        const decoded = TextCodec.externalDecoder(bytes, 'gbk');
        if (decoded.length > 0 || bytes.length === 0) {
          return decoded;
        }
      } catch (error) {
        // Fall through to the Latin-1 fallback below.
      }
    }
    this.noteEncodingFallback('GBK');
    return TextCodec.decodeLatin1(bytes);
  }

  private noteEncodingFallback(encoding: string): void {
    if (this.encodingWarning.length > 0) {
      return;
    }
    this.encodingWarning = 'ZIP 内文件名不是 UTF-8，平台不支持 ' + encoding +
      ' 解码，文件名可能乱码';
  }

  get count(): number {
    return this.entries.length;
  }

  find(name: string): ZipEntry | null {
    const direct = this.byName.get(name);
    if (direct !== undefined) {
      return direct;
    }
    const lower = this.byName.get(name.toLowerCase());
    return lower !== undefined ? lower : null;
  }

  has(name: string): boolean {
    return this.find(name) !== null;
  }

  /** Inflates one entry. Stored and deflated entries are both supported. */
  readEntry(entry: ZipEntry): Uint8Array {
    if ((entry.flags & 0x0001) !== 0) {
      throw new Error('加密的 ZIP 条目暂不支持');
    }
    if (!isFinite(entry.compressedSize) || entry.compressedSize < 0 ||
      !isFinite(entry.uncompressedSize) || entry.uncompressedSize < 0) {
      throw new Error('ZIP 条目大小非法');
    }
    const offset = entry.localHeaderOffset;
    if (offset < 0 || offset + 30 > this.data.length || Bytes.readU32LE(this.data, offset) !== 0x04034B50) {
      throw new Error('ZIP 本地文件头损坏');
    }
    const nameLength = Bytes.readU16LE(this.data, offset + 26);
    const extraLength = Bytes.readU16LE(this.data, offset + 28);
    const dataStart = offset + 30 + nameLength + extraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataStart < offset || dataEnd < dataStart || dataStart > this.data.length || dataEnd > this.data.length) {
      throw new Error('ZIP 条目超出文件范围');
    }

    const remainingBudget = this.maxTotalBytes - this.totalInflatedBytes;
    if (remainingBudget < 0) {
      throw new Error('ZIP 累计解压预算超限');
    }
    const maxAllowed = Math.min(this.maxEntryBytes, remainingBudget);
    // Pre-check the declared size before allocating or inflating anything.
    if (entry.uncompressedSize > maxAllowed) {
      throw new Error('ZIP 条目解压大小超出预算上限');
    }
    // Compression-ratio guard, checked before the inflate allocates memory.
    if (entry.method === 8 && this.exceedsCompressionRatio(entry.uncompressedSize, entry.compressedSize)) {
      throw new Error('ZIP 条目压缩比超过上限（疑似压缩炸弹）');
    }

    const payload = this.data.subarray(dataStart, dataEnd);
    if (entry.method === 0) {
      // Stored entries are not compressed, so payload.length is the true
      // uncompressed byte count. A non-zero declared size must match it
      // exactly; writers that leave the field 0 fall back to payload.length
      // which is still checked against both budgets before slice() copies it.
      if (entry.uncompressedSize > 0 && payload.length !== entry.uncompressedSize) {
        throw new Error('ZIP 解压长度不一致');
      }
      if (payload.length > maxAllowed) {
        throw new Error('ZIP 条目解压大小超出预算上限');
      }
      this.totalInflatedBytes += payload.length;
      return payload.slice();
    }
    if (entry.method === 8) {
      const inflated = inflateRaw(payload, maxAllowed);
      if (entry.uncompressedSize > 0 && inflated.length !== entry.uncompressedSize) {
        // Some writers leave the size as zero in the central directory; that
        // zero-size compatibility path is bounded by maxAllowed above.
        throw new Error('ZIP 解压长度不一致');
      }
      // The declared size may lie; the real inflated size still has to obey
      // the compression-ratio guard.
      if (this.exceedsCompressionRatio(inflated.length, payload.length)) {
        throw new Error('ZIP 条目压缩比超过上限（疑似压缩炸弹）');
      }
      this.totalInflatedBytes += inflated.length;
      return inflated;
    }
    throw new Error('不支持的 ZIP 压缩方式：' + entry.method);
  }

  /**
   * True when the entry inflates more than the allowed ratio. Small entries
   * are exempt so that legitimate high-compression text is never rejected.
   */
  private exceedsCompressionRatio(uncompressedSize: number, compressedSize: number): boolean {
    if (uncompressedSize <= ZipArchive.RATIO_GUARD_MIN_BYTES) {
      return false;
    }
    return uncompressedSize > Math.max(compressedSize, 1) * this.maxCompressionRatio;
  }

  read(name: string): Uint8Array | null {
    const entry = this.find(name);
    if (entry === null) {
      return null;
    }
    return this.readEntry(entry);
  }

  readText(name: string): string | null {
    const bytes = this.read(name);
    if (bytes === null) {
      return null;
    }
    return TextCodec.decode(bytes);
  }

  names(): string[] {
    const result: string[] = [];
    for (let i = 0; i < this.entries.length; i++) {
      if (!this.entries[i].isDirectory) {
        result.push(this.entries[i].name);
      }
    }
    return result;
  }
}

/** Natural, case-insensitive ordering: page2 < page10. */
export function naturalCompare(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    const ca = left.charCodeAt(i);
    const cb = right.charCodeAt(j);
    if (ca >= 48 && ca <= 57 && cb >= 48 && cb <= 57) {
      let startA = i;
      let startB = j;
      while (i < left.length && left.charCodeAt(i) >= 48 && left.charCodeAt(i) <= 57) {
        i++;
      }
      while (j < right.length && right.charCodeAt(j) >= 48 && right.charCodeAt(j) <= 57) {
        j++;
      }
      const na = parseInt(left.substring(startA, i), 10);
      const nb = parseInt(right.substring(startB, j), 10);
      if (na !== nb) {
        return na - nb;
      }
      continue;
    }
    if (ca !== cb) {
      return ca - cb;
    }
    i++;
    j++;
  }
  return left.length - right.length;
}

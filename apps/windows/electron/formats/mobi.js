'use strict';

const fs = require('fs');

/**
 * Native reader for PalmDOC / Mobipocket 6 / KF8 (AZW3) containers.
 *
 * Port of the app's Swift decoder: Palm database records, PalmDOC and
 * HUFF/CDIC decompression, KF8 skeleton/fragment reconstruction, FDST text
 * flows, resource images and the old Mobipocket `filepos`/`recindex` markup.
 * No Calibre or external converter is involved.
 */

class MOBIError extends Error {
  constructor(kind, detail) {
    super(kind);
    this.kind = kind;
    this.detail = detail;
  }
}

function popcount(value) {
  let count = 0;
  let v = value >>> 0;
  while (v) {
    v &= v - 1;
    count++;
  }
  return count;
}

class PalmDatabase {
  constructor(buffer) {
    if (buffer.length < 78) throw new MOBIError('notMOBI');
    const count = (buffer[76] << 8) | buffer[77];
    if (!count) throw new MOBIError('notMOBI');
    const starts = [];
    for (let i = 0; i < count; i++) {
      const offset = 78 + i * 8;
      if (offset + 4 > buffer.length) throw new MOBIError('corrupted');
      starts.push(buffer.readUInt32BE(offset));
    }
    starts.push(buffer.length);
    this.ranges = [];
    let previous = 78;
    for (let i = 0; i < count; i++) {
      const start = starts[i];
      const end = starts[i + 1];
      if (start < previous || start > end || end > buffer.length) {
        throw new MOBIError('corrupted');
      }
      this.ranges.push([start, end]);
      previous = start;
    }
    this.buffer = buffer;
  }

  get count() {
    return this.ranges.length;
  }

  length(index) {
    if (index < 0 || index >= this.ranges.length) return 0;
    const [start, end] = this.ranges[index];
    return end - start;
  }

  record(index) {
    if (index < 0 || index >= this.ranges.length) return Buffer.alloc(0);
    const [start, end] = this.ranges[index];
    return this.buffer.subarray(start, end);
  }
}

function readU16(buffer, offset) {
  if (offset < 0 || offset + 2 > buffer.length) return 0;
  return buffer.readUInt16BE(offset);
}

function readU32(buffer, offset) {
  if (offset < 0 || offset + 4 > buffer.length) return 0;
  return buffer.readUInt32BE(offset);
}

const MOBI_MAGIC = Buffer.from('MOBI');

class MOBIHeader {
  constructor(palm, index) {
    const record = palm.record(index);
    if (record.length <= 40 || !record.subarray(16, 20).equals(MOBI_MAGIC)) {
      throw new MOBIError('notMOBI');
    }
    const u16 = (offset) => readU16(record, offset);
    const u32 = (offset) => readU32(record, offset);

    this.recordIndex = index;
    this.compression = u16(0x00);
    this.textLength = u32(0x04);
    this.textRecordCount = u16(0x08);
    this.cryptoType = u16(0x0c);
    this.headerLength = u32(0x14);
    this.codepage = u32(0x1c);
    this.version = u32(0x24);
    this.minVersion = u32(0x68);
    this.firstResource = u32(0x6c);
    this.huffOffset = u32(0x70);
    this.huffCount = u32(0x74);
    this.fdst = u32(0xc0);
    this.fdstCount = u32(0xc4);
    this.fragIndex = u32(0xf8);
    this.skelIndex = u32(0xfc);
    this.trailFlags = this.headerLength + 16 >= 0xf4 ? u16(0xf2) : 0;

    // EXTH metadata
    const metadata = new Map();
    const exthOffset = 16 + this.headerLength;
    if (
      (u32(0x80) & 0x40) !== 0 &&
      exthOffset + 12 <= record.length &&
      record.subarray(exthOffset, exthOffset + 4).equals(Buffer.from('EXTH'))
    ) {
      const count = record.readUInt32BE(exthOffset + 8);
      let position = exthOffset + 12;
      for (let i = 0; i < Math.max(count, 0); i++) {
        if (position + 8 > record.length) break;
        const type = record.readUInt32BE(position);
        const size = record.readUInt32BE(position + 4);
        if (size < 8 || position + size > record.length) break;
        metadata.set(type, record.subarray(position + 8, position + size));
        position += size;
      }
    }
    this.metadata = metadata;

    const titleOffset = u32(0x54);
    const titleLength = u32(0x58);
    let titleBytes = Buffer.alloc(0);
    if (titleOffset > 0 && titleLength > 0 && titleOffset + titleLength <= record.length) {
      titleBytes = record.subarray(titleOffset, titleOffset + titleLength);
    }
    this.title = decodeText(titleBytes, this.codepage).trim();
    const authorBytes = metadata.get(100);
    this.author = (authorBytes ? decodeText(authorBytes, this.codepage) : '').trim();

    const metadataInteger = (type) => {
      const bytes = metadata.get(type);
      if (!bytes || bytes.length < 4) return null;
      return bytes.readUInt32BE(0);
    };
    this.coverOffset = metadataInteger(201);
    this.thumbnailOffset = metadataInteger(202);
  }
}

function decodeText(bytes, codepage) {
  if (!bytes || !bytes.length) return '';
  let payload = bytes;
  if (payload.length >= 3 && payload[0] === 0xef && payload[1] === 0xbb && payload[2] === 0xbf) {
    return payload.subarray(3).toString('utf8');
  }
  if (codepage === 1252) {
    const utf8 = payload.toString('utf8');
    if (!utf8.includes('\ufffd')) return utf8;
  }
  const utf8 = payload.toString('utf8');
  if (!utf8.includes('\ufffd')) return utf8;
  try {
    return new TextDecoder('windows-1252').decode(payload);
  } catch {
    return utf8;
  }
}

// ---------------------------------------------------------------- decompressors

class PassthroughDecompressor {
  decompress(input) {
    return input;
  }
}

/** PalmDOC LZ77, used by nearly every MOBI/AZW file. */
class PalmDOCDecompressor {
  decompress(input) {
    const output = [];
    let position = 0;
    while (position < input.length) {
      const control = input[position];
      position++;
      if (control >= 0x01 && control <= 0x08) {
        const count = Math.min(control, input.length - position);
        for (let i = 0; i < count; i++) output.push(input[position + i]);
        position += count;
      } else if (control === 0x00 || (control >= 0x09 && control <= 0x7f)) {
        output.push(control);
      } else if (control >= 0x80 && control <= 0xbf) {
        if (position < input.length) {
          const pair = (control << 8) | input[position];
          position++;
          const distance = (pair >> 3) & 0x07ff;
          const length = (pair & 0x07) + 3;
          if (distance <= 0 || distance > output.length) continue;
          if (distance > length) {
            const start = output.length - distance;
            for (let i = 0; i < length; i++) output.push(output[start + i]);
          } else {
            for (let i = 0; i < length; i++) output.push(output[output.length - distance]);
          }
        }
      } else {
        output.push(0x20);
        output.push(control ^ 0x80);
      }
    }
    return Buffer.from(output);
  }
}

/** HUFF/CDIC dictionary compression used by older high-compression MOBI files. */
class HuffCDICDecompressor {
  constructor(huff, cdics) {
    if (huff.length < 24 || !huff.subarray(0, 4).equals(Buffer.from('HUFF'))) {
      throw new MOBIError('corrupted');
    }
    this.firstTable = [];
    this.minCode = new Array(33).fill(0);
    this.maxCode = new Array(33).fill(0);
    this.phrases = [];

    const firstOffset = huff.readUInt32BE(8);
    const secondOffset = huff.readUInt32BE(12);
    if (firstOffset + 256 * 4 > huff.length || secondOffset + 64 * 4 > huff.length) {
      throw new MOBIError('corrupted');
    }
    for (let index = 0; index < 256; index++) {
      const value = huff.readUInt32BE(firstOffset + index * 4);
      const length = value & 0x1f;
      if (length <= 0 || length > 32) throw new MOBIError('corrupted');
      const terminal = (value & 0x80) !== 0;
      const maxCode = Number(
        (((BigInt(value >>> 8) + 1n) << BigInt(32 - length)) - 1n) & 0xffffffffn
      );
      this.firstTable.push({ length, terminal, maxCode });
    }
    for (let length = 1; length <= 32; length++) {
      const offset = secondOffset + (length - 1) * 8;
      if (offset + 8 > huff.length) break;
      const minimum = huff.readUInt32BE(offset);
      const maximum = huff.readUInt32BE(offset + 4);
      this.minCode[length] = Number((BigInt(minimum) << BigInt(32 - length)) & 0xffffffffn);
      this.maxCode[length] = Number(
        (((BigInt(maximum) + 1n) << BigInt(32 - length)) - 1n) & 0xffffffffn
      );
    }

    for (const cdic of cdics) {
      if (cdic.length < 16 || !cdic.subarray(0, 4).equals(Buffer.from('CDIC'))) {
        throw new MOBIError('corrupted');
      }
      const phraseCount = cdic.readUInt32BE(8);
      const bits = cdic.readUInt32BE(12);
      if (bits <= 0 || bits >= 16) throw new MOBIError('corrupted');
      const capacity = Math.min(1 << bits, Math.max(phraseCount - this.phrases.length, 0));
      if (capacity <= 0 || 16 + capacity * 2 > cdic.length) continue;
      for (let index = 0; index < capacity; index++) {
        const offset = 16 + index * 2;
        const phraseOffset = (cdic[offset] << 8) | cdic[offset + 1];
        const headerPosition = 16 + phraseOffset;
        if (headerPosition + 2 > cdic.length) {
          this.phrases.push({ bytes: Buffer.alloc(0), literal: true });
          continue;
        }
        const header = (cdic[headerPosition] << 8) | cdic[headerPosition + 1];
        const length = header & 0x7fff;
        const start = headerPosition + 2;
        const end = Math.min(start + length, cdic.length);
        const bytes = start <= end ? cdic.subarray(start, end) : Buffer.alloc(0);
        this.phrases.push({ bytes, literal: (header & 0x8000) !== 0 });
      }
    }
  }

  decompress(input) {
    return this.unpack(input, 0);
  }

  unpack(input, depth) {
    if (depth >= 32) throw new MOBIError('corrupted');
    const data = Buffer.concat([input, Buffer.alloc(8)]);
    let bitsLeft = input.length * 8;
    const output = [];
    let position = 0;
    let window = this.readUInt64(data, position);
    let bitCount = 32;

    for (;;) {
      if (bitCount <= 0) {
        position += 4;
        window = this.readUInt64(data, position);
        bitCount += 32;
      }
      const code = Number((window >> BigInt(bitCount)) & 0xffffffffn);
      let entry = this.firstTable[code >>> 24];
      let length = entry.length;
      if (!entry.terminal) {
        while (length < 32 && code < this.minCode[length]) length++;
        entry = { length, terminal: true, maxCode: this.maxCode[length] };
      }
      bitCount -= length;
      bitsLeft -= length;
      if (bitsLeft < 0) break;
      if (length <= 0 || length > 32) break;
      const index = (((entry.maxCode - code) >>> 0) >>> (32 - length)) >>> 0;
      if (index < 0 || index >= this.phrases.length) break;
      const phrase = this.phrases[index];
      if (!phrase) break;
      if (phrase.literal) {
        for (const byte of phrase.bytes) output.push(byte);
      } else {
        const expanded = this.unpack(phrase.bytes, depth + 1);
        this.phrases[index] = { bytes: expanded, literal: true };
        for (const byte of expanded) output.push(byte);
      }
    }
    return Buffer.from(output);
  }

  readUInt64(bytes, offset) {
    let value = 0n;
    for (let index = 0; index < 8; index++) {
      value = value << 8n;
      if (offset + index < bytes.length) value |= BigInt(bytes[offset + index]);
    }
    return value;
  }
}

// ---------------------------------------------------------------- container

function preferredHeader(palm) {
  let header = new MOBIHeader(palm, 0);
  if (header.version < 8) {
    const limit = Math.max(palm.count - 1, 1);
    for (let index = 1; index < limit; index++) {
      if (palm.length(index) !== 8) continue;
      const record = palm.record(index);
      const isBoundary =
        (record.length === 4 && record[0] === 0xe9 && record[1] === 0x8e && record[2] === 0x0d && record[3] === 0x0a) ||
        record.toString('latin1') === 'BOUNDARY';
      if (!isBoundary) continue;
      const next = palm.record(index + 1);
      if (next.length <= 20 || !next.subarray(16, 20).equals(MOBI_MAGIC)) continue;
      try {
        const candidate = new MOBIHeader(palm, index + 1);
        if (candidate.version >= 8) header = candidate;
      } catch {
        /* not a real header */
      }
    }
  }
  return header;
}

function trimTrailingEntries(record, header) {
  if (header.headerLength < 0xe4 || header.minVersion < 5 || header.trailFlags <= 0) {
    return record;
  }
  let data = record;
  const flags = header.trailFlags;
  const trailers = popcount(flags >> 1);
  for (let i = 0; i < trailers; i++) {
    if (data.length < 4) break;
    let size = 0;
    for (let k = data.length - 4; k < data.length; k++) {
      const byte = data[k];
      if (byte & 0x80) size = 0;
      size = (size << 7) | (byte & 0x7f);
    }
    if (size <= 0 || size > data.length) break;
    data = data.subarray(0, data.length - size);
  }
  if (flags & 1) {
    const last = data[data.length - 1];
    if (last !== undefined) {
      const count = (last & 3) + 1;
      if (count <= data.length) data = data.subarray(0, data.length - count);
    }
  }
  return data;
}

function makeDecompressor(palm, header) {
  if (header.compression === 1) return new PassthroughDecompressor();
  if (header.compression === 2) return new PalmDOCDecompressor();
  if (header.compression === 17480) {
    const huffRecord = header.huffOffset + header.recordIndex;
    if (
      header.huffOffset <= 0 ||
      header.huffOffset >= 0xffff ||
      huffRecord < 0 ||
      huffRecord >= palm.count ||
      header.huffCount <= 0
    ) {
      throw new MOBIError('corrupted');
    }
    const cdics = [];
    for (let index = 1; index < header.huffCount; index++) {
      const record = huffRecord + index;
      if (record >= palm.count) break;
      cdics.push(palm.record(record));
    }
    return new HuffCDICDecompressor(palm.record(huffRecord), cdics);
  }
  throw new MOBIError('unsupportedCompression', header.compression);
}

function rawMarkup(palm, header) {
  const decompressor = makeDecompressor(palm, header);
  const chunks = [];
  for (let index = 1; index <= Math.max(header.textRecordCount, 1); index++) {
    const recordIndex = header.recordIndex + index;
    if (recordIndex >= palm.count) break;
    const record = trimTrailingEntries(palm.record(recordIndex), header);
    chunks.push(decompressor.decompress(record));
  }
  let output = Buffer.concat(chunks);
  if (header.version < 8 && header.textLength > 0 && output.length > header.textLength) {
    output = output.subarray(0, header.textLength);
  }
  return output;
}

function fdstFlows(raw, palm, header) {
  if (
    header.fdst <= 0 ||
    header.fdst >= 0xffff ||
    header.fdstCount <= 1 ||
    header.fdst + header.recordIndex >= palm.count
  ) {
    return [raw];
  }
  const data = palm.record(header.fdst + header.recordIndex);
  if (data.length < 12 || !data.subarray(0, 4).equals(Buffer.from('FDST'))) return [raw];
  const sectionCount = data.readUInt32BE(8);
  if (sectionCount <= 0) return [raw];
  const starts = [];
  for (let index = 0; index < sectionCount; index++) {
    const offset = 12 + index * 8;
    if (offset + 4 > data.length) return [raw];
    starts.push(data.readUInt32BE(offset));
  }
  starts.push(raw.length);
  const flows = [];
  for (let index = 0; index < sectionCount; index++) {
    const start = Math.min(Math.max(starts[index], 0), raw.length);
    const end = Math.min(Math.max(starts[index + 1], start), raw.length);
    flows.push(raw.subarray(start, end));
  }
  return flows;
}

function indexEntries(palm, index) {
  if (index < 0 || index >= palm.count) throw new MOBIError('corrupted');
  const main = palm.record(index);
  if (main.length < 56 || !main.subarray(0, 4).equals(Buffer.from('INDX'))) {
    throw new MOBIError('corrupted');
  }
  const headerLength = readU32(main, 4);
  const sectionCount = readU32(main, 24);
  const tagSectionStart = headerLength;
  if (
    tagSectionStart + 12 > main.length ||
    !main.subarray(tagSectionStart, tagSectionStart + 4).equals(Buffer.from('TAGX'))
  ) {
    throw new MOBIError('corrupted');
  }
  const tagTableEnd = readU32(main, tagSectionStart + 4);
  const controlByteCount = readU32(main, tagSectionStart + 8);
  const tagTable = [];
  if (tagTableEnd > 12) {
    let offset = tagSectionStart + 12;
    while (offset + 4 <= tagSectionStart + tagTableEnd && offset + 4 <= main.length) {
      tagTable.push({
        tag: main[offset],
        valuesPerEntry: main[offset + 1],
        mask: main[offset + 2],
        endFlag: main[offset + 3],
      });
      offset += 4;
    }
  }
  if (!controlByteCount || !tagTable.length) throw new MOBIError('corrupted');

  const entries = [];
  for (let sectionIndex = 0; sectionIndex < Math.max(sectionCount, 1); sectionIndex++) {
    const recordIndex = index + 1 + sectionIndex;
    if (recordIndex >= palm.count) break;
    const section = palm.record(recordIndex);
    if (section.length < 24) continue;
    const entryCount = readU32(section, 24);
    const positionsStart = readU32(section, 20);
    if (entryCount <= 0 || positionsStart < 0 || positionsStart + 4 + entryCount * 2 > section.length) {
      continue;
    }
    const positions = [];
    for (let entryIndex = 0; entryIndex < entryCount; entryIndex++) {
      const offset = positionsStart + 4 + entryIndex * 2;
      positions.push((section[offset] << 8) | section[offset + 1]);
    }
    positions.push(positionsStart);
    for (let entryIndex = 0; entryIndex < entryCount; entryIndex++) {
      const start = positions[entryIndex];
      const end = positions[entryIndex + 1];
      if (start < 0 || start >= section.length || end > section.length || start >= end) continue;
      const textLength = section[start];
      const textStart = start + 1;
      const tagStart = textStart + textLength;
      if (tagStart > end || tagStart + controlByteCount > end) continue;
      const tags = parseTags(section, tagStart, controlByteCount, tagTable);
      let textBytes = Buffer.alloc(0);
      if (textLength > 0 && textStart + textLength <= section.length) {
        textBytes = section.subarray(textStart, textStart + textLength);
      }
      entries.push({ text: textBytes, tags });
    }
  }
  return entries;
}

function parseTags(bytes, tagStart, controlByteCount, tagTable) {
  let dataStart = tagStart + controlByteCount;
  let controlIndex = 0;
  const pending = [];

  for (const definition of tagTable) {
    if (definition.endFlag === 1) {
      controlIndex += 1;
      continue;
    }
    if (tagStart + controlIndex >= bytes.length) break;
    const controlByte = bytes[tagStart + controlIndex];
    const value = controlByte & definition.mask;
    if (value === 0) continue;
    if (value === definition.mask) {
      if (popcount(definition.mask) > 1) {
        const read = variableWidth(bytes, dataStart);
        if (!read) continue;
        dataStart += read.consumed;
        pending.push({ tag: definition.tag, count: null, bytes: read.value, perEntry: definition.valuesPerEntry });
      } else {
        pending.push({ tag: definition.tag, count: 1, bytes: null, perEntry: definition.valuesPerEntry });
      }
    } else {
      let shifted = value;
      let mask = definition.mask;
      while ((mask & 1) === 0) {
        mask >>= 1;
        shifted >>= 1;
      }
      pending.push({ tag: definition.tag, count: shifted, bytes: null, perEntry: definition.valuesPerEntry });
    }
  }

  const map = new Map();
  for (const item of pending) {
    const values = [];
    if (item.count !== null) {
      for (let i = 0; i < item.count * Math.max(item.perEntry, 1); i++) {
        const read = variableWidth(bytes, dataStart);
        if (!read) break;
        dataStart += read.consumed;
        values.push(read.value);
      }
    } else if (item.bytes !== null) {
      let consumedTotal = 0;
      while (consumedTotal < item.bytes) {
        const read = variableWidth(bytes, dataStart);
        if (!read) break;
        dataStart += read.consumed;
        consumedTotal += read.consumed;
        values.push(read.value);
      }
    }
    map.set(item.tag, values);
  }
  return map;
}

function variableWidth(bytes, offset) {
  let value = 0;
  let consumed = 0;
  while (offset + consumed < bytes.length) {
    const byte = bytes[offset + consumed];
    consumed += 1;
    if (byte & 0x80) return { consumed, value: (value << 7) | (byte & 0x7f) };
    value = (value << 7) | (byte & 0x7f);
    if (consumed > 4) break;
  }
  return null;
}

function kf8Documents(raw, palm, header) {
  const flows = fdstFlows(raw, palm, header);
  const text = flows[0] || raw;

  let skeletons = null;
  let fragments = null;
  try {
    if (
      header.skelIndex !== 0xffff &&
      header.fragIndex !== 0xffff &&
      header.skelIndex !== 0xffffffff &&
      header.fragIndex !== 0xffffffff
    ) {
      skeletons = indexEntries(palm, header.skelIndex);
      fragments = indexEntries(palm, header.fragIndex);
    }
  } catch {
    skeletons = null;
  }
  if (!skeletons || !skeletons.length || !fragments) return [text];

  const skeletonTable = [];
  for (const entry of skeletons) {
    const range = entry.tags.get(6);
    if (!range || range.length < 2) continue;
    const count = entry.tags.get(1);
    skeletonTable.push({
      fragmentCount: count ? count[0] || 0 : 0,
      start: range[0],
      length: range[1],
    });
  }
  const fragmentTable = [];
  for (const entry of fragments) {
    const range = entry.tags.get(6);
    if (!range || range.length < 2) continue;
    let insert = 0;
    let valid = entry.text.length > 0;
    for (const byte of entry.text) {
      if (byte < 0x30 || byte > 0x39) {
        valid = false;
        break;
      }
      insert = insert * 10 + (byte - 0x30);
    }
    if (!valid) continue;
    fragmentTable.push({ insert, start: range[0], length: range[1] });
  }

  const documents = [];
  let fragmentPointer = 0;
  for (const skeleton of skeletonTable) {
    if (
      skeleton.start < 0 ||
      skeleton.length < 0 ||
      skeleton.start + skeleton.length > text.length
    ) {
      continue;
    }
    let basePointer = skeleton.start + skeleton.length;
    const document = Array.from(text.subarray(skeleton.start, basePointer));
    for (let i = 0; i < Math.max(skeleton.fragmentCount, 0); i++) {
      if (fragmentPointer >= fragmentTable.length) break;
      const fragment = fragmentTable[fragmentPointer];
      fragmentPointer += 1;
      if (fragment.start < 0 || fragment.length < 0 || basePointer + fragment.length > text.length) break;
      const data = Array.from(text.subarray(basePointer, basePointer + fragment.length));
      const at = Math.min(Math.max(fragment.insert - skeleton.start, 0), document.length);
      document.splice(at, 0, ...data);
      basePointer += fragment.length;
    }
    documents.push(Buffer.from(document));
  }
  return documents.length ? documents : [text];
}

// ---------------------------------------------------------------- resources

function imageExtension(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length >= 6 && bytes.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif';
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return 'bmp';
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function resources(palm, header) {
  const fallback = header.recordIndex + header.textRecordCount + 1;
  let start;
  if (header.firstResource <= 0 || header.firstResource >= 0xffff) {
    start = fallback;
  } else {
    start = header.firstResource + header.recordIndex;
  }
  const empty = { images: new Map(), slotNames: new Map(), records: [], orderedImages: [] };
  if (start <= 0 || start >= palm.count) return empty;

  const images = new Map();
  const slotNames = new Map();
  const records = [];
  const orderedImages = [];
  for (let recordIndex = start; recordIndex < palm.count; recordIndex++) {
    const slot = recordIndex - start + 1;
    const bytes = palm.record(recordIndex);
    records.push(bytes);
    const ext = imageExtension(bytes);
    if (!ext) continue;
    const name = `Images/img${slot}.${ext}`;
    slotNames.set(slot, name);
    images.set(name, Buffer.from(bytes));
    orderedImages.push(Buffer.from(bytes));
  }
  return { images, slotNames, records, orderedImages };
}

// ---------------------------------------------------------------- markup

function insertFilePositionAnchors(raw) {
  const positions = [];
  const needle = Buffer.from('filepos');
  let index = 0;
  while (index + needle.length <= raw.length) {
    let matches = true;
    for (let k = 0; k < needle.length; k++) {
      if (raw[index + k] !== needle[k]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      let cursor = index + needle.length;
      while (cursor < raw.length && (raw[cursor] === 0x20 || raw[cursor] === 0x09)) cursor++;
      if (cursor < raw.length && raw[cursor] === 0x3d) {
        cursor++;
        while (cursor < raw.length && (raw[cursor] === 0x20 || raw[cursor] === 0x09)) cursor++;
        if (cursor < raw.length && (raw[cursor] === 0x22 || raw[cursor] === 0x27)) cursor++;
        let value = 0;
        let digits = 0;
        while (cursor < raw.length && raw[cursor] >= 0x30 && raw[cursor] <= 0x39) {
          value = value * 10 + (raw[cursor] - 0x30);
          digits++;
          cursor++;
        }
        if (digits > 0) positions.push(value);
      }
      index = cursor;
    } else {
      index++;
    }
  }
  const unique = [...new Set(positions)].sort((a, b) => a - b);
  if (!unique.length) return raw;
  const parts = [];
  let cursor = 0;
  for (const position of unique) {
    if (position <= 0 || position >= raw.length) continue;
    parts.push(raw.subarray(cursor, position));
    parts.push(Buffer.from(`<a id="filepos${position}"></a>`));
    cursor = position;
  }
  parts.push(raw.subarray(cursor));
  return Buffer.concat(parts);
}

function base32(value) {
  let result = 0;
  for (const character of String(value).toUpperCase()) {
    let digit = -1;
    if (character >= '0' && character <= '9') digit = character.charCodeAt(0) - 48;
    else if (character >= 'A' && character <= 'V') digit = character.charCodeAt(0) - 65 + 10;
    if (digit < 0) continue;
    result = result * 32 + digit;
  }
  return result;
}

function replaceKindleEmbeds(html, slotNames) {
  return html.replace(/kindle:embed:([0-9A-V]+)[^"'\s)]*/gi, (match, token) => {
    const slot = base32(token);
    const name = slotNames.get(slot);
    return name ? name : '';
  });
}

function replaceImageReferences(html, slotNames, attribute) {
  const re = new RegExp(`${attribute}\\s*=\\s*["']?(\\d+)["']?`, 'gi');
  return html.replace(re, (match, token) => {
    const slot = Number(token);
    const name = slotNames.get(slot);
    return name ? `src="${name}"` : 'src=""';
  });
}

function cleanMobi6HTML(raw, header, slotNames) {
  const bytes = insertFilePositionAnchors(raw);
  let html = decodeText(bytes, header.codepage);
  html = html.replace(/<mbp:pagebreak\s*\/?>/gi, '<hr class="chapter-break">');
  html = html.replace(/filepos\s*=\s*["']?0*(\d+)["']?/gi, 'href="#filepos$1"');
  html = replaceImageReferences(html, slotNames, 'recindex');
  return html;
}

function splitMobi6HTML(html) {
  if (!html.includes('chapter-break') || !/<body/i.test(html)) return [html];
  const pieces = html.split('<hr class="chapter-break">');
  if (pieces.length > 1) {
    return pieces.map((piece) => (piece.includes('<body') ? piece : `<html><body>${piece}</body></html>`));
  }
  return [html];
}

function cleanKF8HTML(html, slotNames) {
  let text = html.replace(/kindle:pos:fid:[0-9A-V]+:off:[0-9A-V]+/gi, '#');
  text = replaceKindleEmbeds(text, slotNames);
  return text;
}

function bodyContents(source) {
  const startTag = /<body[^>]*>/i.exec(source);
  if (!startTag) return source;
  const start = startTag.index + startTag[0].length;
  const end = source.toLowerCase().indexOf('</body', start);
  if (end < 0) return source.slice(start);
  return source.slice(start, end);
}

// ---------------------------------------------------------------- entry points

function parseBuffer(buffer) {
  const palm = new PalmDatabase(buffer);
  const header = preferredHeader(palm);

  if (![1, 2, 17480].includes(header.compression)) {
    throw new MOBIError('unsupportedCompression', header.compression);
  }
  if (header.cryptoType !== 0) throw new MOBIError('encrypted');

  const raw = rawMarkup(palm, header);
  if (!raw.length) throw new MOBIError('corrupted');

  const res = resources(palm, header);
  const isKF8 = header.version >= 8;

  let parts;
  if (isKF8) {
    const documents = kf8Documents(raw, palm, header);
    parts = documents.map((doc) =>
      cleanKF8HTML(decodeText(doc, header.codepage), res.slotNames)
    );
  } else {
    const html = cleanMobi6HTML(raw, header, res.slotNames);
    parts = splitMobi6HTML(html);
  }

  parts = parts.filter((part) => bodyContents(part).trim().length > 0);
  if (!parts.length) throw new MOBIError('corrupted');

  return {
    title: header.title,
    author: header.author,
    parts,
    images: res.images,
    isKF8,
  };
}

function parse(filePath) {
  const buffer = fs.readFileSync(filePath);
  return parseBuffer(buffer);
}

/** Cover record declared by the producer, without decoding the text. */
function coverData(filePath) {
  try {
    const buffer = fs.readFileSync(filePath);
    const palm = new PalmDatabase(buffer);
    const header = preferredHeader(palm);
    const res = resources(palm, header);
    if (header.coverOffset !== null && header.coverOffset >= 0 && header.coverOffset < res.records.length) {
      const candidate = res.records[header.coverOffset];
      if (imageExtension(candidate.subarray(0, 16))) return Buffer.from(candidate);
    }
    if (header.thumbnailOffset !== null && header.thumbnailOffset >= 0 && header.thumbnailOffset < res.records.length) {
      const candidate = res.records[header.thumbnailOffset];
      if (imageExtension(candidate.subarray(0, 16))) return Buffer.from(candidate);
    }
    return res.orderedImages[0] || null;
  } catch {
    return null;
  }
}

module.exports = { parse, coverData, bodyContents, MOBIError };

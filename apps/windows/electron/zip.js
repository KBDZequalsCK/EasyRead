'use strict';

const yauzl = require('yauzl');

const ZIP_LIMITS = Object.freeze({
  maxEntries: 100000,
  maxEntrySize: 128 * 1024 * 1024,
  maxTotalSize: 1024 * 1024 * 1024,
  maxCompressionRatio: 1000,
  ratioMinSize: 1024 * 1024,
});

function validateEntry(entry, limits) {
  const size = entry.uncompressedSize;
  const compressed = entry.compressedSize;
  if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(compressed) || compressed < 0) {
    throw new Error('invalid ZIP entry size: ' + entry.fileName);
  }
  if (size > limits.maxEntrySize) {
    throw new Error(`ZIP entry exceeds ${limits.maxEntrySize} bytes: ${entry.fileName}`);
  }
  if (size >= limits.ratioMinSize) {
    const ratio = compressed > 0 ? size / compressed : size > 0 ? Infinity : 0;
    if (ratio > limits.maxCompressionRatio) {
      throw new Error(`ZIP entry compression ratio exceeds ${limits.maxCompressionRatio}: ${entry.fileName}`);
    }
  }
  return size;
}

/**
 * Random-access ZIP reader on top of yauzl.
 *
 * Comics and EPUBs are read through this instead of being unpacked up front.
 * Both central-directory declarations and bytes emitted by inflater streams
 * are checked, so forged sizes cannot bypass the configured memory ceilings.
 */
class ZipFile {
  constructor(zip, entries, options = {}) {
    this.zip = zip;
    this.limits = Object.assign({}, ZIP_LIMITS, options);
    this.entries = new Map();
    this.byLowerName = new Map();
    this.totalRead = 0;
    this.totalDeclared = 0;
    this.closed = false;
    for (const entry of entries) {
      this.totalDeclared += validateEntry(entry, this.limits);
      if (this.totalDeclared > this.limits.maxTotalSize) {
        throw new Error(`ZIP uncompressed size exceeds ${this.limits.maxTotalSize} bytes`);
      }
      if (entry.fileName.endsWith('/')) continue;
      if (!this.entries.has(entry.fileName)) {
        this.entries.set(entry.fileName, entry);
      }
      const lower = entry.fileName.toLowerCase();
      if (!this.byLowerName.has(lower)) {
        this.byLowerName.set(lower, entry);
      }
    }
    this.order = [...this.entries.keys()];
  }

  static open(filePath, options = {}) {
    const limits = Object.assign({}, ZIP_LIMITS, options);
    return new Promise((resolve, reject) => {
      yauzl.open(filePath, { lazyEntries: true, autoClose: false }, (error, zip) => {
        if (error) return reject(error);
        const entries = [];
        let totalDeclared = 0;
        let settled = false;
        const close = () => {
          try {
            zip.close();
          } catch {
            /* already closed */
          }
        };
        const fail = (reason) => {
          if (settled) return;
          settled = true;
          close();
          reject(reason);
        };
        zip.on('entry', (entry) => {
          if (settled) return;
          try {
            if (entries.length >= limits.maxEntries) {
              throw new Error(`ZIP has more than ${limits.maxEntries} entries`);
            }
            totalDeclared += validateEntry(entry, limits);
            if (totalDeclared > limits.maxTotalSize) {
              throw new Error(`ZIP uncompressed size exceeds ${limits.maxTotalSize} bytes`);
            }
            entries.push(entry);
            zip.readEntry();
          } catch (entryError) {
            fail(entryError);
          }
        });
        zip.on('end', () => {
          if (settled) return;
          try {
            const result = new ZipFile(zip, entries, limits);
            settled = true;
            resolve(result);
          } catch (constructionError) {
            fail(constructionError);
          }
        });
        zip.on('error', fail);
        zip.readEntry();
      });
    });
  }

  get names() {
    return this.order;
  }

  has(name) {
    return this.entries.has(name) || this.byLowerName.has(String(name).toLowerCase());
  }

  entry(name) {
    return this.entries.get(name) || this.byLowerName.get(String(name).toLowerCase()) || null;
  }

  size(name) {
    const entry = this.entry(name);
    return entry ? entry.uncompressedSize : 0;
  }

  /** Read one entry into memory. */
  read(name) {
    const entry = this.entry(name);
    if (!entry) return Promise.reject(new Error('missing zip entry: ' + name));
    return this._readEntry(entry);
  }

  readText(name) {
    return this.read(name).then((buffer) => buffer.toString('utf8'));
  }

  /** Resolve a relative path against a base directory inside the archive. */
  resolve(baseDir, relative) {
    const cleaned = String(relative).split('#')[0].split('?')[0];
    if (!cleaned) return null;
    if (cleaned.startsWith('/')) return cleaned.slice(1);
    const parts = (baseDir ? baseDir.split('/') : []).concat(cleaned.split('/'));
    const stack = [];
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') {
        stack.pop();
      } else {
        stack.push(part);
      }
    }
    return stack.join('/');
  }

  _checkRead(entry, expected) {
    if (this.closed) throw new Error('ZIP file is closed');
    validateEntry(entry, this.limits);
    if (this.totalRead + expected > this.limits.maxTotalSize) {
      throw new Error(`ZIP total output exceeds ${this.limits.maxTotalSize} bytes`);
    }
  }

  /** Read at most `limit` bytes from the start of an entry. */
  readPrefix(name, limit) {
    const entry = this.entry(name);
    if (!entry) return Promise.reject(new Error('missing zip entry: ' + name));
    if (!Number.isSafeInteger(limit) || limit < 0 || limit > this.limits.maxEntrySize) {
      return Promise.reject(new Error('invalid ZIP prefix limit'));
    }
    try {
      this._checkRead(entry, Math.min(limit, entry.uncompressedSize));
    } catch (error) {
      return Promise.reject(error);
    }
    if (limit === 0) return Promise.resolve(Buffer.alloc(0));

    return new Promise((resolve, reject) => {
      this.zip.openReadStream(entry, (error, stream) => {
        if (error) return reject(error);
        const chunks = [];
        let total = 0;
        let done = false;
        const finish = (reason) => {
          if (done) return;
          done = true;
          if (reason) reject(reason);
          else resolve(Buffer.concat(chunks).subarray(0, limit));
        };
        stream.on('data', (chunk) => {
          if (done) return;
          chunks.push(chunk);
          total += chunk.length;
          this.totalRead += chunk.length;
          if (total > this.limits.maxEntrySize || this.totalRead > this.limits.maxTotalSize) {
            finish(new Error('ZIP output limit exceeded'));
            stream.destroy();
            return;
          }
          if (total >= limit) {
            // Mark the operation complete before destroy(): some streams emit
            // an error for premature close, which must not settle twice.
            finish();
            stream.destroy();
          }
        });
        stream.on('error', (streamError) => {
          if (done) return;
          if (chunks.length) finish();
          else finish(streamError);
        });
        stream.on('end', () => finish());
      });
    });
  }

  _readEntry(entry) {
    try {
      this._checkRead(entry, entry.uncompressedSize);
    } catch (error) {
      return Promise.reject(error);
    }
    return new Promise((resolve, reject) => {
      this.zip.openReadStream(entry, (error, stream) => {
        if (error) return reject(error);
        const chunks = [];
        let total = 0;
        let done = false;
        const finish = (reason) => {
          if (done) return;
          done = true;
          if (reason) reject(reason);
          else resolve(Buffer.concat(chunks));
        };
        stream.on('data', (chunk) => {
          if (done) return;
          total += chunk.length;
          this.totalRead += chunk.length;
          if (total > this.limits.maxEntrySize || this.totalRead > this.limits.maxTotalSize) {
            finish(new Error('ZIP output limit exceeded'));
            stream.destroy();
            return;
          }
          chunks.push(chunk);
        });
        stream.on('error', finish);
        stream.on('end', () => finish());
      });
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.zip.close();
    } catch {
      /* already closed */
    }
  }
}

module.exports = { ZipFile, ZIP_LIMITS };

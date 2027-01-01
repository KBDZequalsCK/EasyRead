'use strict';

/**
 * Windows bindings for the shared sync kernel (packages/core).
 *
 * The kernel owns the cloud protocol: snapshots, tombstones, progress
 * conflicts, upload and download order, manifest publication. Everything
 * Windows-specific lives here: the local library store, the CloudBooks
 * folder, the text model of a book and the naming rules for downloaded files.
 *
 * The shelf records in library.json are the books the kernel works with. They
 * are handed to the kernel as thin views so that a change the kernel makes to
 * a book (a new progress, a new objectID) ends up in the stored record
 * without a copy-back step.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { library, supportDir } = require('./store');
const { textModelFor } = require('./text-model');
const { ZipFile } = require('./zip');
const { pdfPageCount } = require('./formats/pdf-pages');
const core = require('./shared-core.cjs');

const COMIC_IMAGE = /\.(jpe?g|png|gif|webp|bmp|avif)$/i;
const LOCAL_STEM_MAX = 70;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const CONTENT_ADDRESSED_NAME = /^[0-9a-f]{64}(\.[a-z0-9]+)?$/i;

/** The directory downloaded cloud books live in. */
function cloudBooksDir() {
  const dir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Whether a path points into the CloudBooks folder. */
function isCloudPath(filePath) {
  if (!filePath) return false;
  const dir = cloudBooksDir();
  const resolved = path.resolve(filePath);
  return resolved === dir || resolved.startsWith(dir + path.sep);
}

/**
 * A readable file name for a cloud book.
 *
 * Windows forbids a few characters and a few names, so the title is cleaned
 * up; the reader shows the title, not a content hash.
 */
function localFileParts(displayName, objectID, fileType) {
  let stem = String(displayName || '')
    .replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[. ]+|[. ]+$/, '');
  if (!stem) stem = String(objectID || '未命名').slice(0, 8);
  if (WINDOWS_RESERVED_NAME.test(stem)) stem = `_${stem}`;
  if (stem.length > LOCAL_STEM_MAX) stem = stem.slice(0, LOCAL_STEM_MAX).replace(/[. ]+$/, '');
  const type = String(fileType || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return { stem, ext: type ? `.${type}` : '' };
}

/** The author a display name carries in parentheses, if any. */
function splitDisplayName(displayName, fallbackAuthor) {
  const display = String(displayName || '');
  const match = /\s*[（(]([^（()）]*)[)）]\s*$/.exec(display);
  return {
    title: display.replace(/\s*[（(]([^（()）]*)[)）]\s*$/, '').trim() || display,
    author: match && match[1] ? match[1] : String(fallbackAuthor || ''),
  };
}

/**
 * Whether a book is measured in pages rather than in characters.
 *
 * A PDF and a comic are page based; every other format is a text the reader
 * walks through, and the kernel locates a position in it by characters.
 */
function isPageBased(record) {
  const format = String(
    (record && record.format) || path.extname((record && record.path) || '').slice(1)
  ).toUpperCase();
  return format === 'PDF' || format === 'CBZ';
}

/**
 * The character fraction of a text book, or null when it is unknown.
 *
 * A record without a text coordinate is one the reader never measured; it is
 * not the same as a book that is at the very beginning.
 */
function textFractionOf(record) {
  const value = record ? record.textProgress : null;
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * A view of one shelf record with the field names the kernel uses.
 *
 * The kernel writes to these fields directly, so every setter writes through
 * to the stored record.
 */
function bookView(record) {
  const view = { __record: record };
  const field = (name, read, write) => {
    Object.defineProperty(view, name, {
      enumerable: true,
      configurable: true,
      get() {
        return read(record);
      },
      set(value) {
        write(record, value);
      },
    });
  };

  field('id', (r) => r.id || '', (r, v) => { r.id = String(v || ''); });
  field('title', (r) => r.title || '', (r, v) => { r.title = String(v || ''); });
  field('author', (r) => r.author || '', (r, v) => { r.author = String(v || ''); });
  field('format', (r) => String(r.format || '').toUpperCase(), (r, v) => { r.format = String(v || '').toUpperCase(); });
  field('path', (r) => r.path || '', (r, v) => { r.path = String(v || ''); });
  field('size', (r) => Number(r.fileSize || 0) || 0, (r, v) => { r.fileSize = Number(v) || 0; });
  // The kernel tags downloaded books with its own source name; Windows keeps
  // its own marker, because the shelf is filtered by it.
  field('source', () => 'webdav', () => {});
  field('addedAt', (r) => Number(r.addedAt || 0), (r, v) => { r.addedAt = Number(v) || 0; });
  // The kernel locates a text position by characters and a page position by
  // pages, so the view reports the unit the kernel expects. The page
  // fraction Windows keeps for its own restore path counts pages and must
  // never be published as a reading position.
  field('progress', (r) => {
    if (isPageBased(r)) return Number(r.progress || 0) || 0;
    const text = textFractionOf(r);
    return text === null ? Number(r.progress || 0) || 0 : text;
  }, (r, v) => { r.progress = Number(v) || 0; });
  field('textProgress', (r) => Number(r.textProgress || 0), (r, v) => { r.textProgress = Number(v) || 0; });
  field('progressUpdatedAt', (r) => Number(r.progressUpdatedAt || 0), (r, v) => { r.progressUpdatedAt = Number(v) || 0; });
  field('pageCount', (r) => Number(r.pageCount || 0), (r, v) => { r.pageCount = Number(v) || 0; });
  // The locator is the text snippet the reader is at. It is only used to
  // publish a position the reader produced itself.
  field(
    'locatorText',
    (r) => (r.positionSource === 'local' && typeof r.anchorText === 'string' ? r.anchorText : ''),
    (r, v) => { r.cloudAnchorText = String(v || ''); }
  );
  // The anchor was captured at the character fraction of the text, so it is
  // measured in the same unit as `progress` above: the kernel compares the
  // two and only uses the anchor when they agree.
  field('locatorProgress', (r) => {
    if (isPageBased(r)) return -1;
    const text = textFractionOf(r);
    return text === null ? -1 : text;
  }, (r, v) => {
    const number = Number(v);
    // A negative value means "this book has no anchor"; it must not wipe
    // the text coordinate the book already carries.
    if (Number.isFinite(number) && number >= 0) r.textProgress = number;
  });
  return view;
}

/**
 * Windows implementation of the kernel's SyncHost interface.
 */
class WindowsSyncHost {
  constructor(options = {}) {
    this.settings = options.settings || {};
    this.plainPassword = options.password || '';
    this.transportFactory = options.transportFactory || (() => {
      throw new Error('no transport factory');
    });
    this.onSaveSettings = options.onSaveSettings || (() => {});
    this.onSaveLibrary = options.onSaveLibrary || (() => {});
    this.models = new Map();
    this.shaCache = new Map();
    this.integrityCache = new Map();
    this.transports = [];
    /** Whether the run downloads; only then a local copy is verified. */
    this.verifiesDownloads = true;
  }

  /**
   * Whether the run downloads books.
   *
   * Verifying a downloaded copy means hashing it, which is only worth the
   * time when the run may replace it.
   */
  setVerifiesDownloads(value) {
    this.verifiesDownloads = !!value;
  }

  // ------------------------------------------------------------- transport

  transport() {
    const transport = this.transportFactory();
    this.transports.push(transport);
    return transport;
  }

  cancelTransports() {
    for (const transport of this.transports) {
      try {
        transport.cancel();
      } catch (error) {
        /* the request is already gone */
      }
    }
  }

  clearTransports() {
    this.transports = [];
  }

  // -------------------------------------------------------------- settings

  namespace() {
    return this.settings.remoteLayout === 'zenreader' ? 'zenreader' : 'easyread';
  }

  userAgent() {
    return 'EasyRead-Windows/1.0';
  }

  server() {
    return this.settings.server || '';
  }

  username() {
    return this.settings.username || '';
  }

  password() {
    return this.plainPassword;
  }

  deviceId() {
    const current = String(this.settings.deviceId || '');
    if (!/^[a-f0-9-]{16,64}$/i.test(current)) {
      this.settings.deviceId = crypto.randomUUID();
    }
    return this.settings.deviceId;
  }

  setDeviceId(value) {
    this.settings.deviceId = String(value || '');
  }

  saveSyncSettings() {
    this.onSaveSettings();
  }

  markSyncDone() {
    this.settings.lastSyncAt = Date.now();
    this.onSaveSettings();
  }

  // ----------------------------------------------------------------- shelf

  /** Books the cloud may know about: everything Windows is willing to sync. */
  cloudShelf() {
    const out = [];
    for (const record of library.data.books) {
      if (this.isShelfBook(record)) out.push(bookView(record));
    }
    return out;
  }

  /**
   * Whether a record belongs to the cloud shelf.
   *
   * A book downloaded from the cloud always belongs to it. A book the user
   * imported from a folder only belongs to it when the shared kernel syncs
   * that format; the other formats stay local.
   */
  isShelfBook(record) {
    if (!record) return false;
    if (record.source === 'webdav') return true;
    const format = String(record.format || path.extname(record.path || '').slice(1)).toLowerCase();
    return core.BookFormats.isPhoneSyncable(format);
  }

  findByPath(target) {
    if (!target) return null;
    for (const record of library.data.books) {
      if (record.path === target) return bookView(record);
    }
    return null;
  }

  createBook() {
    return bookView({
      id: '',
      path: '',
      title: '',
      author: '',
      format: '',
      progress: 0,
      textProgress: 0,
      addedAt: Date.now(),
      progressUpdatedAt: 0,
      zenProgress: null,
      positionSource: 'cloud',
      source: 'webdav',
    });
  }

  /**
   * Adds a book the kernel has just downloaded.
   *
   * The book keeps the name the reader shows: the display name carries the
   * author in parentheses, which the local record stores in two fields.
   */
  addBook(book) {
    const record = book.__record;
    if (!record) return;
    const split = splitDisplayName(record.title, record.author);
    record.title = split.title;
    record.author = split.author;
    record.id = record.id || this.makeBookId();
    record.source = 'webdav';
    record.positionSource = 'cloud';
    record.cloudSeenAt = Date.now();
    record.addedAt = record.addedAt || Date.now();
    record.sha256 = this.shaOfDownloaded(record.path) || record.sha256 || '';
    this.renameToReadableName(record);
    library.data.books.push(record);
  }

  /**
   * Removes a book the cloud no longer has.
   *
   * A downloaded copy lives in CloudBooks and goes with the record. A book the
   * user imported from a folder is their own file: it stays on the shelf, but
   * it loses its cloud identity so the next sync treats it as a local book.
   */
  removeFromShelf(book) {
    const record = book.__record;
    if (!record) return;
    if (isCloudPath(record.path) && !this.wasDeletedInCloud(record) && !Number(record.cloudSeenAt || 0)) {
      // The cloud never confirmed this book and never recorded it as
      // deleted, so it cannot have been deleted there: its upload simply
      // did not reach the manifest yet.
      return;
    }
    if (isCloudPath(record.path)) {
      const index = library.data.books.indexOf(record);
      if (index >= 0) library.data.books.splice(index, 1);
      try {
        if (record.path && fs.existsSync(record.path)) fs.unlinkSync(record.path);
      } catch (error) {
        // The record is gone either way; a stray file is harmless.
      }
      return;
    }
    record.objectID = '';
    record.remotePath = '';
    record.sha256 = '';
  }

  /**
   * Writes a position that came from the cloud into the local record.
   */
  applyCloudPosition(book, progress, textProgress, locatorText, updatedAt, shownPercent) {
    const record = book.__record;
    if (!record) return;
    record.progress = Number(progress) || 0;
    record.textProgress = Number(textProgress) || 0;
    record.positionSource = 'cloud';
    record.cloudAnchorText = String(locatorText || '');
    if (shownPercent >= 0) {
      record.zenProgress = shownPercent * 100;
    }
    record.progressUpdatedAt = Number(updatedAt) || Date.now();
    // A stale page number must never override a position that just arrived
    // from the cloud: force the reader's anchor / fraction restore path.
    record.layoutKey = '';
    const format = String(record.format || '').toUpperCase();
    if (format === 'PDF') {
      record.cloudAnchorText = '';
      const pages = Number(record.pageCount || 0);
      if (pages > 1) {
        record.pageNumber = Math.round(record.progress * (pages - 1)) + 1;
      }
    }
  }

  flushLibrary() {
    this.onSaveLibrary();
  }

  makeBookId() {
    return `bk_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  }

  // --------------------------------------------------------------- models

  objectIdOf(book) {
    return String((book.__record || {}).objectID || '');
  }

  setObjectIdOf(book, value) {
    const record = book.__record;
    if (!record) return;
    record.objectID = String(value || '');
    if (record.objectID && !Number(record.cloudSeenAt || 0)) {
      record.cloudSeenAt = Date.now();
    }
  }

  /**
   * The percentage the shelf shows for a book, as a fraction.
   *
   * Windows keeps the cloud percentage separate from the local one: the
   * reader owns `progress`, the cloud owns `zenProgress`, and only a position
   * that came from the cloud may be published again.
   */
  shownPercentOf(book) {
    const record = book.__record;
    if (!record) return -1;
    if (record.positionSource === 'cloud' &&
        typeof record.zenProgress === 'number' && Number.isFinite(record.zenProgress) &&
        record.zenProgress >= 0) {
      return record.zenProgress / 100;
    }
    return -1;
  }

  setShownPercentOf(book, value) {
    const record = book.__record;
    if (!record) return;
    record.zenProgress = Number(value) * 100;
  }

  pdfPageCountOf(book) {
    const record = book.__record;
    if (!record) return 0;
    return Number(record.pageCount || 0) || 0;
  }

  /**
   * The number of pages of a page-based book file.
   *
   * A PDF is rendered by the bundled viewer, but its page count is counted
   * from the file itself, so a book the user never opened still reports the
   * right number of pages. A comic is counted from the images in its zip.
   */
  async pageCountOfFile(target, format) {
    const upper = String(format || '').toUpperCase();
    if (upper === 'PDF') {
      return pdfPageCount(target);
    }
    if (upper !== 'CBZ') return 0;
    try {
      const zip = await ZipFile.open(target);
      let count = 0;
      for (const name of zip.names) {
        if (COMIC_IMAGE.test(name)) count += 1;
      }
      return count;
    } catch (error) {
      return 0;
    }
  }

  /**
   * The text model of a book, used by the position rules.
   *
   * The kernel asks synchronously, so the models are prepared before a sync
   * run starts; a book that was never prepared simply has no model.
   */
  textModelOf(book) {
    const record = book.__record;
    if (!record || !record.path) return null;
    const cached = this.models.get(record.path);
    return cached === undefined ? null : cached;
  }

  /**
   * Builds the text models the position rules need.
   *
   * Only the books the cloud knows about need a model: a book that never
   * leaves this device has no position to publish. The model of a book is
   * expensive to compute, so it is built once per sync run and reused for
   * every position calculation.
   */
  async prepareModels() {
    const targets = [];
    for (const book of this.cloudShelf()) {
      const record = book.__record;
      if (!record || !record.path || !record.format) continue;
      const format = String(record.format).toLowerCase();
      if (format === 'pdf' || format === 'cbz') continue;
      if (!this.models.has(record.path)) targets.push(record);
    }
    for (const record of targets) {
      let model = null;
      try {
        model = await textModelFor(record);
      } catch (error) {
        model = null;
      }
      this.models.set(record.path, model || null);
    }
  }

  /**
   * Drops the text models.
   *
   * A model holds the whole text of a book, so it must not stay in the main
   * process between two sync runs.
   */
  clearModels() {
    this.models.clear();
  }

  // ---------------------------------------------------------------- files

  fileExists(target) {
    if (!target) return false;
    let stat;
    try {
      stat = fs.statSync(target);
    } catch (error) {
      return false;
    }
    if (!stat.isFile()) return false;
    if (isCloudPath(target) && !this.integrityOk(target, stat)) return false;
    return true;
  }

  /**
   * Whether a downloaded copy is still the file the cloud described.
   *
   * A cloud file is content addressed, so a file whose size or hash no
   * longer matches is broken and has to be downloaded again.
   */
  integrityOk(target, stat) {
    if (!this.verifiesDownloads) return true;
    const record = library.data.books.find((item) => item.path === target);
    if (!record) return true;
    const expectedSize = Number(record.fileSize || 0);
    if (expectedSize > 0 && stat.size !== expectedSize) return false;
    const expected = String(record.sha256 || '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(expected)) return true;
    const key = `${target}|${stat.size}|${Math.round(stat.mtimeMs)}`;
    const cached = this.integrityCache.get(key);
    if (cached !== undefined) return cached;
    const actual = this.hashFile(target);
    const ok = actual.toLowerCase() === expected;
    this.integrityCache.set(key, ok);
    return ok;
  }

  /** Whether the cloud records this book as deleted. */
  wasDeletedInCloud(record) {
    const objectID = String((record && record.objectID) || '').trim().toLowerCase();
    if (!objectID) return false;
    for (const transport of this.transports) {
      if (typeof transport.tombstonedObjectIds !== 'function') continue;
      if (transport.tombstonedObjectIds().has(objectID)) return true;
    }
    return false;
  }

  /** The hash the transport computed while it wrote a file. */
  shaOfDownloaded(target) {
    for (const transport of this.transports) {
      if (typeof transport.shaOf !== 'function') continue;
      const value = transport.shaOf(target);
      if (value) return value;
    }
    return '';
  }

  fileSize(target) {
    try {
      return fs.statSync(target).size;
    } catch (error) {
      return 0;
    }
  }

  cloudBooksDir() {
    return cloudBooksDir();
  }

  hashFile(target) {
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(target));
    return hash.digest('hex');
  }

  async sha256File(target) {
    let stat = null;
    try {
      stat = fs.statSync(target);
    } catch (error) {
      stat = null;
    }
    const key = stat ? `${target}|${stat.size}|${Math.round(stat.mtimeMs)}` : target;
    const cached = this.shaCache.get(key);
    if (cached !== undefined) return cached;
    const digest = await new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(target);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('error', reject);
      stream.on('end', () => resolve(hash.digest('hex')));
    });
    this.shaCache.set(key, digest);
    return digest;
  }

  async yieldUi() {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  // --------------------------------------------------------- local naming

  /**
   * Gives a downloaded book its readable file name.
   *
   * The kernel names a download after the book's title; Windows replaces the
   * characters Windows forbids, escapes the reserved device names and never
   * overwrites a file another book already owns.
   */
  renameToReadableName(record) {
    if (!record || !record.path) return false;
    if (!isCloudPath(record.path)) return false;
    const base = path.basename(record.path);
    const ext = path.extname(base);
    const type = ext.replace('.', '').toLowerCase();
    const { stem } = localFileParts(record.title, record.objectID, type);
    const wanted = `${stem}${ext}`;
    if (wanted === base) return false;
    const target = this.freeCloudPath(wanted, record);
    if (!target || path.resolve(target) === path.resolve(record.path)) return false;
    try {
      if (fs.existsSync(target)) return false;
      const previous = path.resolve(record.path);
      fs.renameSync(record.path, target);
      record.path = target;
      // A folder import may alias the very same file; keep it pointing at it
      // instead of leaving a record whose path no longer exists.
      for (const other of library.data.books) {
        if (other === record || !other.path) continue;
        if (path.resolve(other.path) === previous) other.path = target;
      }
      return true;
    } catch (error) {
      // Locked or blocked; the next sync tries again.
      return false;
    }
  }

  /**
   * Renames cloud files that still carry their content hash.
   *
   * Older downloads were stored under the name the server uses, which says
   * nothing in Explorer.
   */
  normalizeCloudFileNames() {
    let changed = false;
    for (const record of library.data.books) {
      if (record.source !== 'webdav' || !record.path) continue;
      if (!isCloudPath(record.path)) continue;
      if (!CONTENT_ADDRESSED_NAME.test(path.basename(record.path))) continue;
      if (this.renameToReadableName(record)) changed = true;
    }
    return changed;
  }

  /** A file name in CloudBooks that no other record owns. */
  freeCloudPath(name, record) {
    const dir = cloudBooksDir();
    const ext = path.extname(name);
    const stem = name.slice(0, name.length - ext.length);
    for (let index = 1; index < 100; index += 1) {
      const candidate = path.join(dir, index === 1 ? `${stem}${ext}` : `${stem} (${index})${ext}`);
      const owned = library.data.books.some(
        (book) => book !== record && path.resolve(book.path || '') === path.resolve(candidate)
      );
      if (!owned && !fs.existsSync(candidate)) return candidate;
    }
    return '';
  }
}

module.exports = {
  WindowsSyncHost,
  bookView,
  cloudBooksDir,
  isCloudPath,
  localFileParts,
  splitDisplayName,
};

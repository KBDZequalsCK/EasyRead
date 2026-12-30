'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

/**
 * EasyRead data directory. Mirrors the macOS app's
 * ~/Library/Application Support/IntelReader, but under %APPDATA% on Windows.
 */
function supportDir() {
  const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const dir = path.join(base, 'EasyRead');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function dataPath(name) {
  return path.join(supportDir(), name);
}

const DEFAULTS = {
  activeShelf: 'folder',
  folderPath: '',
  books: [],
  language: 'zh',
  shelfDisplayMode: 'list',
  readerPageMode: 'scroll',
  comicPageMode: 'spread',
  readerFontSize: 18,
  readerLineHeight: 1.82,
  readerTheme: 'light',
  readerPublisherStyles: false,
  sidebarHidden: false,
  windowBounds: null,
  webdav: {
    enabled: false,
    provider: 'jianguoyun',
    server: '',
    username: '',
    remoteLayout: 'easyread',
    autoSync: true,
    lastSyncAt: null,
  },
  recentFolders: [],
};

let temporaryFileCounter = 0;

/** Tiny JSON store with atomic writes and debounced flushing. */
class JsonStore {
  constructor(fileName, defaults) {
    this.file = dataPath(fileName);
    this.defaults = defaults;
    this.timer = null;
    this.lastError = null;
    this.data = this.load();
  }

  load() {
    let raw;
    try {
      raw = fs.readFileSync(this.file, 'utf8');
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        return JSON.parse(JSON.stringify(this.defaults));
      }
      throw error;
    }

    try {
      return mergeDefaults(JSON.parse(raw), this.defaults);
    } catch (error) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backup = `${this.file}.corrupt-${stamp}-${process.pid}`;
      try {
        fs.renameSync(this.file, backup);
      } catch (backupError) {
        console.error('[store] corrupt JSON backup failed', backupError);
        error.backupError = backupError;
        throw error;
      }
      error.message = `${error.message}; corrupt file preserved at ${backup}`;
      error.backup = backup;
      console.error('[store] corrupt JSON preserved', backup, error);
      throw error;
    }
  }

  save() {
    const tmp = `${this.file}.${process.pid}.${++temporaryFileCounter}.tmp`;
    try {
      const serialized = JSON.stringify(this.data, null, 2);
      fs.writeFileSync(tmp, serialized, 'utf8');
      if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
      fs.renameSync(tmp, this.file);
      this.lastError = null;
      return true;
    } catch (error) {
      this.lastError = error;
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* the temporary file may not have been created */
      }
      console.error('[store] save failed', error);
      throw error;
    }
  }

  /** Coalesce frequent writes (reading progress) into one flush. */
  saveSoon(delay = 800) {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        this.save();
      } catch (error) {
        // A timer has no caller to receive an exception. Keep the error visible
        // to diagnostics instead of creating an uncaught process exception.
        this.lastError = error;
      }
    }, delay);
  }

  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    return this.save();
  }
}

function mergeDefaults(value, defaults) {
  if (Array.isArray(defaults)) return Array.isArray(value) ? value : defaults;
  if (defaults && typeof defaults === 'object') {
    const out = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    for (const key of Object.keys(defaults)) {
      out[key] = mergeDefaults(out[key], defaults[key]);
    }
    return out;
  }
  return value === undefined || value === null ? defaults : value;
}

const library = new JsonStore('library.json', {
  activeShelf: DEFAULTS.activeShelf,
  folderPath: DEFAULTS.folderPath,
  books: DEFAULTS.books,
  recentFolders: DEFAULTS.recentFolders,
});

const prefs = new JsonStore('preferences.json', {
  language: DEFAULTS.language,
  shelfDisplayMode: DEFAULTS.shelfDisplayMode,
  readerPageMode: DEFAULTS.readerPageMode,
  comicPageMode: DEFAULTS.comicPageMode,
  readerFontSize: DEFAULTS.readerFontSize,
  readerLineHeight: DEFAULTS.readerLineHeight,
  readerTheme: DEFAULTS.readerTheme,
  readerPublisherStyles: DEFAULTS.readerPublisherStyles,
  sidebarHidden: DEFAULTS.sidebarHidden,
  windowBounds: DEFAULTS.windowBounds,
});

const webdav = new JsonStore('webdav.json', {
  settings: DEFAULTS.webdav,
  books: [],
});

const bookmarks = new JsonStore('bookmarks.json', { items: [] });

module.exports = { supportDir, dataPath, library, prefs, webdav, bookmarks, JsonStore, DEFAULTS };

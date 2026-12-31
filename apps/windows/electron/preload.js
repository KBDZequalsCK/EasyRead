'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Book pages run in isolated easyread-book:// frames and talk to the host via
// session-scoped postMessage RPC; never expose the privileged IPC bridge there.
if (location.protocol === 'easyread-book:') return;

contextBridge.exposeInMainWorld('easyread', {
  bootstrap: () => ipcRenderer.invoke('app:bootstrap'),

  /** Electron 32+ removed File.path; this is the supported replacement. */
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },

  setPrefs: (patch) => ipcRenderer.invoke('prefs:set', patch),

  pickFolder: () => ipcRenderer.invoke('library:pick-folder'),
  scan: (folder) => ipcRenderer.invoke('library:scan', folder),
  importBooks: () => ipcRenderer.invoke('library:import'),
  addPaths: (paths) => ipcRenderer.invoke('library:add-paths', paths),
  updateBook: (patch) => ipcRenderer.invoke('library:update', patch),
  saveProgress: (payload) => ipcRenderer.invoke('library:progress', payload),
  touchBook: (id) => ipcRenderer.invoke('library:touch', id),
  removeBook: (payload) => ipcRenderer.invoke('library:remove', payload),
  clearShelf: () => ipcRenderer.invoke('library:clear'),
  coverFor: (payload) => ipcRenderer.invoke('book:cover', payload),
  excerptFor: (payload) => ipcRenderer.invoke('book:excerpt', payload),
  readForCover: (payload) => ipcRenderer.invoke('book:read-for-cover', payload),
  saveCover: (payload) => ipcRenderer.invoke('book:save-cover', payload),
  prepareBook: (payload) => ipcRenderer.invoke('book:prepare', payload),

  listBookmarks: (bookId) => ipcRenderer.invoke('bookmark:list', bookId),
  addBookmark: (item) => ipcRenderer.invoke('bookmark:add', item),
  updateBookmark: (item) => ipcRenderer.invoke('bookmark:update', item),
  removeBookmark: (id) => ipcRenderer.invoke('bookmark:remove', id),

  reveal: (filePath) => ipcRenderer.invoke('shell:reveal', filePath),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),

  webdavTest: (settings) => ipcRenderer.invoke('webdav:test', settings),
  webdavSave: (settings) => ipcRenderer.invoke('webdav:save', settings),
  webdavStatus: () => ipcRenderer.invoke('webdav:status'),
  webdavSync: (direction) => ipcRenderer.invoke('webdav:sync', direction),
  webdavRemove: (id) => ipcRenderer.invoke('webdav:remove-book', id),

  on: (channel, handler) => {
    const allowed = [
      'menu:import',
      'menu:choose-folder',
      'menu:scan',
      'menu:clear-shelf',
      'menu:webdav-settings',
      'menu:webdav-upload',
      'menu:webdav-download',
      'menu:toggle-sidebar',
      'menu:toc',
      'menu:find',
      'menu:add-bookmark',
      'menu:add-note',
      'menu:bookmarks',
      'menu:toggle-theme',
      'menu:publisher-styles',
      'menu:language',
      'menu:about',
      'menu:privacy',
      'app:open-paths',
      'webdav:update',
    ];
    if (!allowed.includes(channel)) return () => {};
    const listener = (event, ...args) => handler(...args);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});

// bridge.js — the generic Swift <-> JavaScript bridge for the shared kernel.
//
// Loaded into the JSContext AFTER polyfills.js and core.js.
//
// Swift injects one global before this file runs:
//
//   __nativeBridge(op, jsonString) -> resultJson   synchronous native operation
//
// The result is always a JSON object. On failure it carries an "error" key.
//
// This file installs the small set of globals SharedCoreRuntime drives:
//
//   __easyReadInvoke(path, argsJson) -> envelope
//       Calls a global function. `path` may be dotted ("engine.sync"), in
//       which case the receiver is resolved from globalThis as well.
//       Arguments are a JSON array.
//
//   __easyReadPoll(id) -> envelope
//       Returns the state of a call that returned a Promise.
//
//   __easyReadTrack(value) -> envelope
//       Same envelope for an already computed value.
//
//   __easyReadHttp(spec) -> Promise
//       Generic HTTP over the native "httpRequest" op.
//
//   __easyReadHttpSettled(id, resultJson)
//       Called by Swift when an HTTP request finished; resolves the promise.
//
// And the reusable application-level entry points:
//
//   __easyReadRenderBook(path, options) -> RenderedBook
//       Renders a local book with the shared kernel. This is the entry point
//       the importer uses; it never has to be rewritten per platform.
//
//   __easyReadCreateHost(config) -> true
//       Installs the SyncHost/WebDavTransport implementation of the shared
//       kernel (globalThis.__easyReadHost, __easyReadTransport).
//
//   __easyReadRunSync(mode) -> SyncResult
//       Runs one sync pass with the installed host.
//
// Envelope format (JSON string):
//   {"__er":"ok","value":<json>}
//   {"__er":"pending","id":"<id>"}
//   {"__er":"error","message":"<text>"}
//
// Values are encoded JSON-safely: a Uint8Array becomes
// {"$bytes":"<base64>","$length":<n>} so binary can travel over the bridge.

(function () {
  'use strict';

  var global = globalThis;
  var nativeBridge = global.__nativeBridge;

  if (typeof nativeBridge !== 'function') {
    throw new Error('bridge.js: __nativeBridge was not installed by the host');
  }

  var pending = {};
  var pendingSeq = 1;
  var httpPending = {};

  // ---------------------------------------------------------------------
  // Native op helper.
  // ---------------------------------------------------------------------
  function nativeCall(op, args) {
    var raw = nativeBridge(op, JSON.stringify(args || {}));
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new Error('native bridge returned invalid JSON for op "' + op + '": ' + raw);
    }
    if (parsed && parsed.error) {
      var failure = new Error(parsed.error);
      failure.op = op;
      throw failure;
    }
    return parsed || {};
  }

  global.__easyReadNative = nativeCall;

  // ---------------------------------------------------------------------
  // JSON-safe encoding.
  // ---------------------------------------------------------------------
  function isByteArray(value) {
    return (typeof Uint8Array !== 'undefined' && value instanceof Uint8Array) ||
           (typeof ArrayBuffer !== 'undefined' && value instanceof ArrayBuffer);
  }

  function toByteArray(value) {
    if (typeof Uint8Array !== 'undefined' && value instanceof Uint8Array) { return value; }
    if (typeof ArrayBuffer !== 'undefined' && value instanceof ArrayBuffer) {
      return new Uint8Array(value);
    }
    return null;
  }

  function encode(value, seen) {
    if (value === null || value === undefined) { return null; }
    var type = typeof value;
    if (type === 'number' || type === 'boolean' || type === 'string') { return value; }
    if (type === 'function') { return null; }
    if (type === 'bigint') { return String(value); }
    if (type === 'symbol') { return null; }

    var bytes = toByteArray(value);
    if (bytes) {
      return { $bytes: global.__easyReadB64Encode(bytes), $length: bytes.length };
    }
    if (value instanceof Date) { return value.toISOString(); }
    if (value instanceof Error) { return { $error: value.message }; }

    seen = seen || [];
    for (var s = 0; s < seen.length; s++) {
      if (seen[s] === value) { return '[circular]'; }
    }
    seen.push(value);

    var result;
    if (Array.isArray(value)) {
      result = [];
      for (var i = 0; i < value.length; i++) {
        result.push(encode(value[i], seen));
      }
    } else {
      result = {};
      var keys = Object.keys(value);
      for (var k = 0; k < keys.length; k++) {
        try {
          result[keys[k]] = encode(value[keys[k]], seen);
        } catch (error) {
          result[keys[k]] = null;
        }
      }
    }
    seen.pop();
    return result;
  }

  global.__easyReadEncode = function (value) { return encode(value); };

  function errorMessage(error) {
    if (error === null || error === undefined) { return 'unknown error'; }
    if (typeof error === 'string') { return error; }
    var message = error.message ? String(error.message) : String(error);
    if (error.stack) { return message + '\n' + String(error.stack); }
    return message;
  }

  global.__easyReadErrorMessage = errorMessage;

  // ---------------------------------------------------------------------
  // Promise tracking.
  // ---------------------------------------------------------------------
  function track(value) {
    if (value && typeof value.then === 'function') {
      var id = 'p' + (pendingSeq++);
      pending[id] = { state: 'pending' };
      var settle = function (state, payload) {
        if (pending[id] && pending[id].state === 'pending') { pending[id] = payload; }
      };
      value.then(function (resolved) {
        settle('fulfilled', { state: 'fulfilled', value: encode(resolved) });
      }, function (rejected) {
        settle('rejected', { state: 'rejected', message: errorMessage(rejected) });
      });
      return JSON.stringify({ __er: 'pending', id: id });
    }
    return JSON.stringify({ __er: 'ok', value: encode(value) });
  }

  global.__easyReadTrack = track;

  global.__easyReadPoll = function (id) {
    var entry = pending[String(id)];
    if (!entry) {
      return JSON.stringify({ __er: 'error', message: 'unknown pending id ' + id });
    }
    if (entry.state === 'pending') {
      return JSON.stringify({ __er: 'pending', id: String(id) });
    }
    delete pending[String(id)];
    if (entry.state === 'rejected') {
      return JSON.stringify({ __er: 'error', message: entry.message });
    }
    return JSON.stringify({ __er: 'ok', value: entry.value });
  };

  // ---------------------------------------------------------------------
  // Global function invocation.
  // ---------------------------------------------------------------------
  global.__easyReadInvoke = function (path, argsJson) {
    var args = [];
    if (argsJson) {
      try {
        args = JSON.parse(argsJson);
      } catch (error) {
        return JSON.stringify({ __er: 'error', message: 'invalid arguments: ' + error });
      }
    }
    if (!Array.isArray(args)) { args = [args]; }

    var parts = String(path).split('.');
    var owner = global;
    for (var i = 0; i < parts.length - 1; i++) {
      if (owner === null || owner === undefined) {
        return JSON.stringify({ __er: 'error', message: 'no such path: ' + path });
      }
      owner = owner[parts[i]];
    }
    if (owner === null || owner === undefined) {
      return JSON.stringify({ __er: 'error', message: 'no such path: ' + path });
    }
    var method = owner[parts[parts.length - 1]];
    if (typeof method !== 'function') {
      return JSON.stringify({ __er: 'error', message: 'not a function: ' + path });
    }
    var receiver = parts.length > 1 ? owner : global;
    var result;
    try {
      result = method.apply(receiver, args);
    } catch (error) {
      return JSON.stringify({ __er: 'error', message: errorMessage(error) });
    }
    return track(result);
  };

  // ---------------------------------------------------------------------
  // Evaluating a script.
  // ---------------------------------------------------------------------
  // The script is evaluated in the global scope (indirect eval), so it may be
  // an expression or a sequence of statements; the value of the last
  // statement is returned, exactly like `eval` in a browser.
  global.__easyReadEval = function (script) {
    var value;
    try {
      value = (0, eval)(String(script));
    } catch (error) {
      return JSON.stringify({ __er: 'error', message: errorMessage(error) });
    }
    return track(value);
  };

  // ---------------------------------------------------------------------
  // Generic HTTP.
  // ---------------------------------------------------------------------
  // spec: { method, url, headers, bodyText, bodyBase64, bodyFilePath,
  //         destFilePath, timeoutMs }
  global.__easyReadHttp = function (spec) {
    return new Promise(function (resolve, reject) {
      var id;
      try {
        var started = nativeCall('httpRequest', spec || {});
        id = started.requestId;
      } catch (error) {
        reject(error);
        return;
      }
      httpPending[id] = { resolve: resolve, reject: reject };
    });
  };

  /** Called by Swift when an HTTP request finished. */
  global.__easyReadHttpSettled = function (id, resultJson) {
    var key = String(id);
    var entry = httpPending[key];
    if (!entry) { return false; }
    delete httpPending[key];
    var result;
    try {
      result = JSON.parse(resultJson);
    } catch (error) {
      entry.reject(new Error('invalid HTTP result: ' + resultJson));
      return true;
    }
    if (result.error) {
      entry.reject(new Error(result.error));
      return true;
    }
    var headers = {};
    var names = Object.keys(result.headers || {});
    for (var i = 0; i < names.length; i++) {
      headers[names[i].toLowerCase()] = result.headers[names[i]];
    }
    var bytes = new Uint8Array(0);
    if (result.bodyBase64) {
      bytes = global.__easyReadB64Decode(result.bodyBase64);
    }
    entry.resolve({
      status: result.status || 0,
      headers: headers,
      bytes: bytes,
      bodyText: result.bodyText || '',
      destFilePath: result.destFilePath || '',
      length: result.length || 0
    });
    return true;
  };

  /** Convenience view on the bundled kernel. */
  global.__easyReadCore = global.EasyReadCore || null;

  // ---------------------------------------------------------------------
  // Rendering a book with the shared kernel.
  // ---------------------------------------------------------------------
  // The importer on every platform does the same three steps: read the file,
  // run the kernel renderer, write the assets next to the reader page. That
  // is what this entry point does, so no platform has to write it again.
  function readBytes(path) {
    var raw = nativeCall('readFileBase64', { path: path });
    return global.__easyReadB64Decode(raw.base64);
  }

  function readText(path) {
    var raw = nativeCall('readFileText', { path: path });
    return raw.text || '';
  }

  function directoryOf(path) {
    var index = String(path).lastIndexOf('/');
    return index > 0 ? String(path).substring(0, index) : '';
  }

  function extensionOf(path) {
    var name = String(path).substring(String(path).lastIndexOf('/') + 1).toLowerCase();
    var dot = name.lastIndexOf('.');
    return dot >= 0 ? name.substring(dot + 1) : '';
  }

  /** Maps a file name to the renderer that handles it. */
  function kindForPath(path) {
    var extension = extensionOf(path);
    if (extension === 'epub') { return 'epub'; }
    if (extension === 'docx') { return 'docx'; }
    if (extension === 'cbz') { return 'cbz'; }
    if (extension === 'txt') { return 'txt'; }
    if (extension === 'mobi' || extension === 'azw' || extension === 'azw3') { return 'mobi'; }
    if (extension === 'rtf') { return 'rtf'; }
    if (extension === 'fb2') { return 'fb2'; }
    if (extension === 'md' || extension === 'markdown') { return 'md'; }
    return 'txt';
  }

  function imageLoaderFor(directory) {
    return function (relativePath) {
      try {
        var target = directory + '/' + relativePath;
        var raw = nativeCall('readFileBase64', { path: target });
        return global.__easyReadB64Decode(raw.base64);
      } catch (error) {
        return null;
      }
    };
  }

  function renderWithKind(kind, path, options) {
    var Core = global.EasyReadCore;
    var bytes = readBytes(path);
    switch (kind) {
      case 'epub':
        return Core.renderEPUB(Core.ZipArchive.open(bytes), options.publisherStyles === true);
      case 'docx':
        return Core.renderDOCX(Core.ZipArchive.open(bytes));
      case 'cbz':
        return Core.renderCBZ(Core.ZipArchive.open(bytes), options.title || '');
      case 'mobi':
        return Core.renderMOBI(bytes);
      case 'rtf':
        return Core.renderRTF(bytes);
      case 'fb2':
        return Core.renderFB2(global.__easyReadUtf8Decode(bytes));
      case 'md':
        return Core.renderMarkdown(global.__easyReadUtf8Decode(bytes),
                                   imageLoaderFor(directoryOf(path)));
      case 'txt':
      default:
        return Core.renderTXT(bytes, options.encodingHint || '');
    }
  }

  /** Writes the assets of a rendered book into `directory`. */
  function writeAssets(book, directory) {
    var written = [];
    if (!book || !book.assets) { return written; }
    for (var i = 0; i < book.assets.length; i++) {
      var asset = book.assets[i];
      var target = directory + '/' + asset.path;
      nativeCall('writeFileBase64', {
        path: target,
        base64: global.__easyReadB64Encode(asset.bytes)
      });
      written.push({ path: target, relative: asset.path, mime: asset.mime, size: asset.bytes.length });
    }
    return written;
  }

  /**
   * Renders a local book with the shared kernel.
   *
   * path:   absolute path of the book file
   * options: { kind, title, assetDirectory, publisherStyles, encodingHint }
   *
   * Returns the RenderedBook of the kernel: title, author, html, css,
   * chapters, textModel, assets, coverPath, error, encodingWarning.
   * When `assetDirectory` is given, the assets are written there (the paths
   * in `html` point at them) and the result carries an `assetFiles` list.
   */
  global.__easyReadRenderBook = function (path, options) {
    var opts = options || {};
    var kind = opts.kind || kindForPath(path);
    var book = renderWithKind(kind, path, opts);
    if (opts.assetDirectory) {
      book.assetFiles = writeAssets(book, opts.assetDirectory);
    }
    return book;
  };

  // ---------------------------------------------------------------------
  // The sync host: the kernel's SyncHost and WebDavTransport interfaces.
  // ---------------------------------------------------------------------
  // The kernel keeps every platform-specific decision behind these two
  // interfaces. This implementation puts the native file and HTTP
  // operations of the bridge underneath them, so a client only has to
  // provide the account settings and the local shelf directory.
  global.__easyReadCreateHost = function (config) {
    var Core = global.EasyReadCore;
    var cfg = config || {};
    var shelf = [];
    var state = { deviceId: cfg.deviceId || '', lastSyncAt: 0 };
    var textModelCache = {};

    function saveState() {
      try {
        nativeCall('writeFileText', {
          path: cfg.settingsPath,
          text: JSON.stringify({ shelf: shelf, settings: state })
        });
      } catch (error) { /* the in-memory state stays valid */ }
    }

    function loadState() {
      try {
        var raw = nativeCall('readFileText', { path: cfg.settingsPath });
        if (raw.text && raw.text.length > 0) {
          var parsed = JSON.parse(raw.text);
          if (parsed.shelf) { shelf = parsed.shelf; }
          if (parsed.settings) { state = parsed.settings; }
        }
      } catch (error) { /* no state yet */ }
    }

    var transport = {
      send: function (spec) {
        return global.__easyReadHttp({
          method: spec.method || 'GET',
          url: spec.url,
          headers: spec.headers || {},
          bodyText: spec.bodyText || '',
          bodyBase64: spec.body ? global.__easyReadB64Encode(spec.body) : '',
          bodyFilePath: spec.bodyPath || '',
          destFilePath: spec.destPath || '',
          timeoutMs: spec.timeoutMs || 0
        }).then(function (response) {
          return { status: response.status, bytes: response.bytes, headers: response.headers };
        });
      },
      cancel: function () { /* the kernel only calls this to stop in-flight work */ }
    };

    function newBook() {
      return {
        id: '', title: '', author: '', format: '', path: '', size: 0,
        source: 'jianguoyun', addedAt: 0, progress: 0, textProgress: 0,
        progressUpdatedAt: 0, locatorText: '', locatorProgress: -1, pageCount: 0,
        objectID: '', zenPercent: -1
      };
    }

    var host = {
      transport: function () { return transport; },
      namespace: function () { return cfg.namespace || 'zenreader'; },
      userAgent: function () { return cfg.userAgent || 'EasyRead'; },
      server: function () { return cfg.server || ''; },
      username: function () { return cfg.username || ''; },
      password: function () { return cfg.password || ''; },
      deviceId: function () { return state.deviceId || ''; },
      setDeviceId: function (value) { state.deviceId = value; },
      saveSyncSettings: function () { saveState(); },
      markSyncDone: function () { state.lastSyncAt = Date.now(); saveState(); },

      cloudShelf: function () { return shelf; },
      findByPath: function (path) {
        for (var i = 0; i < shelf.length; i++) {
          if (shelf[i].path === path) { return shelf[i]; }
        }
        return null;
      },
      createBook: function () { return newBook(); },
      addBook: function (book) { shelf.push(book); },
      removeFromShelf: function (book) {
        for (var i = 0; i < shelf.length; i++) {
          if (shelf[i].id === book.id) { shelf.splice(i, 1); break; }
        }
        if (book.path) {
          try { nativeCall('deleteFile', { path: book.path }); } catch (error) { /* ignore */ }
        }
      },
      applyCloudPosition: function (book, progress, textProgress, locatorText, updatedAt, shownPercent) {
        book.progress = progress;
        book.textProgress = textProgress;
        book.locatorText = locatorText;
        book.progressUpdatedAt = updatedAt;
        if (shownPercent >= 0) { book.zenPercent = shownPercent; }
      },
      flushLibrary: function () { saveState(); },
      makeBookId: function () {
        var hex = '0123456789abcdef';
        var out = '';
        for (var i = 0; i < 32; i++) {
          out += hex.charAt(Math.floor(Math.random() * 16));
          if (i === 7 || i === 11 || i === 15 || i === 19) { out += '-'; }
        }
        return out;
      },

      objectIdOf: function (book) { return book.objectID || ''; },
      setObjectIdOf: function (book, value) { book.objectID = value || ''; },
      shownPercentOf: function (book) {
        return typeof book.zenPercent === 'number' ? book.zenPercent : -1;
      },
      setShownPercentOf: function (book, value) { book.zenPercent = value; },
      pdfPageCountOf: function (book) { return book.pageCount || 0; },
      pageCountOfFile: function () { return Promise.resolve(0); },
      textModelOf: function (book) {
        if (!book.path) { return null; }
        var key = book.path + '|' + book.size;
        if (textModelCache[key]) { return textModelCache[key]; }
        try {
          var rendered = Core.renderTXT(readBytes(book.path), '');
          textModelCache[key] = rendered.textModel;
          return rendered.textModel;
        } catch (error) {
          return null;
        }
      },

      fileExists: function (path) { return nativeCall('fileExists', { path: path }).exists === true; },
      fileSize: function (path) { return nativeCall('fileSize', { path: path }).size || 0; },
      cloudBooksDir: function () { return cfg.cloudBooksDir || ''; },
      sha256File: function (path) {
        return new Promise(function (resolve, reject) {
          global.setTimeout(function () {
            try {
              resolve(nativeCall('sha256File', { path: path }).sha256);
            } catch (error) {
              reject(error);
            }
          }, 0);
        });
      },
      yieldUi: function () {
        return new Promise(function (resolve) { global.setTimeout(resolve, 0); });
      }
    };

    loadState();
    global.__easyReadHost = host;
    global.__easyReadTransport = transport;
    global.__easyReadShelf = shelf;
    return true;
  };

  /** Runs one sync pass with the host installed by __easyReadCreateHost. */
  global.__easyReadRunSync = function (mode, onProgress) {
    if (!global.__easyReadHost) {
      throw new Error('__easyReadCreateHost must be called before __easyReadRunSync');
    }
    var engine = new global.EasyReadCore.ZenSyncEngine(global.__easyReadHost);
    var progress = [];
    global.__easyReadProgress = progress;
    var report = function (stage, done, total) {
      progress.push({ stage: stage, done: done, total: total });
      if (typeof onProgress === 'function') { onProgress(stage, done, total); }
    };
    return engine.sync(mode, report).then(function (result) {
      return JSON.parse(JSON.stringify(result));
    });
  };

  // ---------------------------------------------------------------------
  // macOS reader, document-shell and position entry points.
  //
  // Every function below returns a String (either raw JavaScript/HTML or a
  // JSON.stringify payload) so Swift never holds a dictionary that crossed a
  // subsequent callJS (see AGENTS.md section 5.2). Text models stay in JS and
  // only small position numbers travel back to Swift.
  // ---------------------------------------------------------------------
  (function installMacTextDecoder() {
    var Core = global.EasyReadCore;
    if (!Core || !Core.TextCodec || Core.TextCodec.externalDecoder) { return; }
    Core.TextCodec.externalDecoder = function (bytes, encoding) {
      var base64 = global.__easyReadB64Encode(bytes);
      var parsed = nativeCall('decodeText', { base64: base64, encoding: encoding });
      return parsed && typeof parsed.text === 'string' ? parsed.text : '';
    };
  })();

  function parseOptionsJSON(raw) {
    if (typeof raw === 'string') { return raw.length > 0 ? JSON.parse(raw) : {}; }
    return raw || {};
  }

  function optionNumber(value, fallback) {
    return (typeof value === 'number' && isFinite(value)) ? value : fallback;
  }

  function optionString(value, fallback) {
    return typeof value === 'string' ? value : fallback;
  }

  var macModelCache = {};
  var macModelCacheOrder = [];
  var macModelCacheChars = 0;
  var MAC_MODEL_MAX_ENTRIES = 4;
  var MAC_MODEL_MAX_CHARS = 20000000;

  function macEntryChars(entry) {
    return entry && entry.textModel && typeof entry.textModel.totalLength === 'number' ?
      entry.textModel.totalLength : 0;
  }

  function storeMacModelEntry(key, entry) {
    if (!key) { return entry; }
    if (Object.prototype.hasOwnProperty.call(macModelCache, key)) {
      macModelCacheChars -= macEntryChars(macModelCache[key]);
      var filtered = [];
      for (var i = 0; i < macModelCacheOrder.length; i++) {
        if (macModelCacheOrder[i] !== key) { filtered.push(macModelCacheOrder[i]); }
      }
      macModelCacheOrder = filtered;
    }
    macModelCache[key] = entry;
    macModelCacheOrder.push(key);
    macModelCacheChars += macEntryChars(entry);
    while (macModelCacheOrder.length > 0 &&
           (macModelCacheOrder.length > MAC_MODEL_MAX_ENTRIES ||
            (macModelCacheChars > MAC_MODEL_MAX_CHARS && macModelCacheOrder.length > 1))) {
      var oldest = macModelCacheOrder.shift();
      if (Object.prototype.hasOwnProperty.call(macModelCache, oldest)) {
        macModelCacheChars -= macEntryChars(macModelCache[oldest]);
        delete macModelCache[oldest];
      }
    }
    return entry;
  }

  function getMacModelEntry(key) {
    if (!key || !Object.prototype.hasOwnProperty.call(macModelCache, key)) { return null; }
    var entry = macModelCache[key];
    var order = [];
    var found = false;
    for (var i = 0; i < macModelCacheOrder.length; i++) {
      if (macModelCacheOrder[i] === key) { found = true; continue; }
      order.push(macModelCacheOrder[i]);
    }
    if (found) {
      order.push(key);
      macModelCacheOrder = order;
    }
    return entry;
  }

  function normalizeMacChapters(list) {
    var out = [];
    var source = list || [];
    for (var i = 0; i < source.length; i++) {
      var c = source[i] || {};
      out.push({
        title: String(c.title || ''),
        level: typeof c.level === 'number' ? c.level : 0,
        progress: typeof c.progress === 'number' ? c.progress : 0,
        anchorId: String(c.anchorId || ''),
        locatorText: String(c.locatorText || ''),
        pageIndex: typeof c.pageIndex === 'number' ? c.pageIndex : -1
      });
    }
    return out;
  }

  function coverFieldsOfBook(book) {
    var result = { coverBase64: '', coverMime: '' };
    if (!book || !book.coverPath || !book.assets) { return result; }
    var found = null;
    var i;
    for (i = 0; i < book.assets.length; i++) {
      if (book.assets[i].path === book.coverPath) { found = book.assets[i]; break; }
    }
    if (!found) {
      for (i = 0; i < book.assets.length; i++) {
        if (book.assets[i].path.endsWith('/' + book.coverPath)) { found = book.assets[i]; break; }
      }
    }
    if (found && found.bytes) {
      result.coverBase64 = global.__easyReadB64Encode(found.bytes);
      result.coverMime = found.mime || '';
    }
    return result;
  }

  global.__macClearBookModelCache = function () {
    macModelCache = {};
    macModelCacheOrder = [];
    macModelCacheChars = 0;
    return true;
  };

  global.__macCacheRenderedBook = function (key, book) {
    if (!key || !book) { return false; }
    var cover = coverFieldsOfBook(book);
    storeMacModelEntry(String(key), {
      chapters: normalizeMacChapters(book.chapters),
      textModel: book.textModel || null,
      chaptersLoaded: true,
      modelLoaded: true,
      coverBase64: cover.coverBase64,
      coverMime: cover.coverMime,
      coverLoaded: true,
      error: book.error || ''
    });
    return true;
  };

  function loadMacBookEntry(opts, needModel, needCover) {
    var key = optionString(opts.cacheKey, '');
    if (!key) {
      key = optionString(opts.sourcePath || opts.path, '') + '|' +
        optionNumber(opts.size, 0) + '|' + optionNumber(opts.mtime, 0);
    }
    var existing = getMacModelEntry(key);
    if (existing && (!needModel || existing.modelLoaded) &&
        (needModel || existing.chaptersLoaded) && (!needCover || existing.coverLoaded)) {
      return existing;
    }
    var sourcePath = optionString(opts.sourcePath || opts.path, '');
    var format = optionString(opts.format, '');
    var bytes = readBytes(sourcePath);
    var rendered = global.EasyReadCore.renderForBridge(
      format, bytes, opts.publisherStyles === true, null, needModel || existing === null);
    if (rendered.error) {
      return storeMacModelEntry(key, {
        chapters: [], textModel: null,
        chaptersLoaded: true, modelLoaded: true,
        coverBase64: '', coverMime: '', coverLoaded: true,
        error: rendered.error
      });
    }
    return storeMacModelEntry(key, {
      chapters: normalizeMacChapters(rendered.chapters),
      textModel: rendered.textModel || (existing ? existing.textModel : null),
      chaptersLoaded: true,
      modelLoaded: true,
      coverBase64: rendered.coverBase64 || '',
      coverMime: rendered.coverMime || '',
      coverLoaded: true,
      error: ''
    });
  }

  global.__macBuildPagerScript = function (optionsJSON) {
    var Core = global.EasyReadCore;
    var defaults = Core.DEFAULT_MAC_PAGER_SCRIPT_OPTIONS;
    var opts = parseOptionsJSON(optionsJSON);
    return Core.buildMacPagerScript({
      styleScript: optionString(opts.styleScript, defaults.styleScript),
      fallbackProgress: optionNumber(opts.fallbackProgress, defaults.fallbackProgress),
      textFraction: optionNumber(opts.textFraction, defaults.textFraction),
      hasTextFraction: opts.hasTextFraction === true,
      needleLiteral: optionString(opts.needleLiteral, defaults.needleLiteral),
      hasAnchor: opts.hasAnchor === true,
      pageMode: optionString(opts.pageMode, defaults.pageMode)
    });
  };

  global.__macSanitizeReaderBody = function (html) {
    return global.EasyReadCore.HtmlSanitizer.sanitizeBody(String(html === null || html === undefined ? '' : html));
  };

  global.__macWrapReaderDocument = function (optionsJSON) {
    var Core = global.EasyReadCore;
    var opts = parseOptionsJSON(optionsJSON);

    var nonce = optionString(opts.nonce, '').replace(/[^A-Za-z0-9]/g, '');
    if (nonce.length === 0) { nonce = Core.generateReaderNonce(32); }

    var title = optionString(opts.title, '');
    var style = optionString(opts.style, 'raw');
    var bodyOpen = '';
    var bodyClose = '';
    if (style === 'book') {
      bodyOpen = '<main class="page core-book">\n';
      bodyClose = '\n</main>';
    } else if (style === 'plainText') {
      bodyOpen = '<main class="page txt">\n  <div class="title">' +
        Core.escapeHtmlText(title) + '</div>\n  <article>\n';
      bodyClose = '\n  </article>\n</main>';
    } else if (style === 'markdown') {
      bodyOpen = '<main class="page">\n';
      bodyClose = '\n</main>';
    }
    if (typeof opts.bodyContainerOpen === 'string') { bodyOpen = opts.bodyContainerOpen; }
    if (typeof opts.bodyContainerClose === 'string') { bodyClose = opts.bodyContainerClose; }

    var inner = optionString(opts.bodyHtml, '');
    if (opts.preserveComicPages === true) {
      inner = inner.replace(/src\s*=\s*(["'])easyread-comic:\/\/page\/([0-9]+)\1/gi,
                            'src="cbz-local-page-$2"');
    }
    var cleanInner = opts.sanitizeBody === false ? inner : Core.HtmlSanitizer.sanitizeBody(inner);
    if (opts.preserveComicPages === true) {
      cleanInner = cleanInner.replace(/src="cbz-local-page-([0-9]+)"/g,
                                      'src="easyread-comic://page/$1"');
    }

    var styleCss = optionString(opts.styleCss, '');
    var publisherCSS = optionString(opts.publisherCSS, '');
    if (publisherCSS.trim().length > 0) {
      publisherCSS = Core.HtmlSanitizer.sanitizeStylesheet(publisherCSS, null);
      if (publisherCSS.length > 0) { styleCss = styleCss + '\n' + publisherCSS; }
    }

    var csp = optionString(opts.cspPolicy, '');
    if (csp.length === 0) {
      csp = "default-src 'none'; " +
        "script-src 'nonce-" + nonce + "'; " +
        "style-src 'unsafe-inline' file:; " +
        "img-src 'self' file: data: blob: easyread-comic: https:; " +
        "font-src 'self' file: data:; " +
        "connect-src 'none'; " +
        "frame-src 'none'; " +
        "child-src 'none'; " +
        "object-src 'none'; " +
        "base-uri 'none'; " +
        "form-action 'none'";
    }

    var scripts = [];
    var rawScripts = [optionString(opts.readerScript, ''), optionString(opts.extraScript, '')];
    for (var i = 0; i < rawScripts.length; i++) {
      if (rawScripts[i].length > 0) {
        scripts.push(rawScripts[i].replace(/<\/script/gi, '<\\/script'));
      }
    }

    return Core.wrapReaderHtml({
      title: title,
      cssText: styleCss,
      bodyInnerHtml: cleanInner,
      nonce: nonce,
      cspPolicy: csp,
      viewportContent: 'width=device-width, initial-scale=1',
      bodyContainerOpen: bodyOpen,
      bodyContainerClose: bodyClose,
      headExtraEnd: optionString(opts.extraHeadHtml, ''),
      scripts: scripts
    });
  };

  global.__macBookChapters = function (optionsJSON) {
    var opts = parseOptionsJSON(optionsJSON);
    var entry = loadMacBookEntry(opts, false, false);
    return JSON.stringify({
      chapters: entry.chapters || [],
      error: entry.error || ''
    });
  };

  global.__macExtractCover = function (optionsJSON) {
    var opts = parseOptionsJSON(optionsJSON);
    var entry = loadMacBookEntry(opts, false, true);
    return JSON.stringify({
      coverBase64: entry.coverBase64 || '',
      coverMime: entry.coverMime || '',
      error: entry.error || ''
    });
  };

  function positionPayloadOfOptions(Core, opts, model) {
    return Core.positionPayloadWithLocalAnchor(
      optionString(opts.format, ''),
      optionNumber(opts.progress, 0),
      model,
      optionNumber(opts.pageCount, 0),
      optionNumber(opts.shownPercent, -1),
      optionString(opts.locatorText, ''),
      optionNumber(opts.locatorProgress, -1),
      optionString(opts.localTextAnchor, ''),
      optionNumber(opts.localTextAnchorProgress, -1)
    );
  }

  function jsonNodeOfEntry(Core, entry) {
    try {
      return Core.JsonCodec.parse(JSON.stringify(entry || {}));
    } catch (error) {
      return Core.JsonNode.object();
    }
  }

  global.__macPositionPayloadFromModel = function (optionsJSON) {
    var Core = global.EasyReadCore;
    var opts = parseOptionsJSON(optionsJSON);
    var model = (opts.model && typeof opts.model === 'object') ? opts.model : null;
    var payload = positionPayloadOfOptions(Core, opts, model);
    return JSON.stringify(payload);
  };

  global.__macLocalFractionFromModel = function (optionsJSON) {
    var Core = global.EasyReadCore;
    var opts = parseOptionsJSON(optionsJSON);
    var model = (opts.model && typeof opts.model === 'object') ? opts.model : null;
    var entryNode = jsonNodeOfEntry(Core, opts.entry);
    var percentValue = optionNumber(opts.percent, Core.SyncRules.num(entryNode, 'progress', -1));
    var fraction = Core.localFractionFromCloud(optionString(opts.format, ''),
      percentValue, entryNode, model, optionNumber(opts.pageCount, 0));
    return JSON.stringify({ fraction: fraction });
  };

  global.__macPositionPercentForFile = function (optionsJSON) {
    var Core = global.EasyReadCore;
    var opts = parseOptionsJSON(optionsJSON);
    var format = optionString(opts.format, '').toUpperCase();
    var model = null;
    var modelError = '';
    if (format !== 'PDF' && format !== 'CBZ') {
      var entry = loadMacBookEntry(opts, true, false);
      model = entry.textModel || null;
      modelError = entry.error || '';
    }
    var payload = positionPayloadOfOptions(Core, opts, model);
    return JSON.stringify({
      percent: payload ? payload.percent : null,
      error: modelError
    });
  };

  global.__macLocalFractionForFile = function (optionsJSON) {
    var Core = global.EasyReadCore;
    var opts = parseOptionsJSON(optionsJSON);
    var format = optionString(opts.format, '').toUpperCase();
    var model = null;
    var modelError = '';
    if (format !== 'PDF' && format !== 'CBZ') {
      var entry = loadMacBookEntry(opts, true, false);
      model = entry.textModel || null;
      modelError = entry.error || '';
    }
    var entryNode = jsonNodeOfEntry(Core, opts.entry);
    var percentValue = optionNumber(opts.percent, Core.SyncRules.num(entryNode, 'progress', -1));
    var fraction = Core.localFractionFromCloud(optionString(opts.format, ''),
      percentValue, entryNode, model, optionNumber(opts.pageCount, 0));
    return JSON.stringify({ fraction: fraction, error: modelError });
  };
})();

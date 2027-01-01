/* Reader pane: sandboxed frame RPC, paging modes, typography and bookmarks. */
(function () {
  'use strict';

  var BOOK_ORIGIN = 'easyread-book://local';

  var state = {
    book: null,
    meta: null,
    ready: false,
    chapters: [],
    page: 1,
    pages: 0,
    imageIndex: null,
    label: '',
    progress: 0,
    textProgress: null,
    snippet: '',
    mode: 'scroll',
    theme: 'paper',
    fontSize: 18,
    lineHeight: 1.82,
    sidebarVisible: true,
    findOpen: false,
    pendingRestore: null,
    bookmarkLocation: null,
    opening: false,
    generation: 0,
    session: '',
    anchor: '',
    restoreGuard: null,
    lastLayoutKey: '',
  };

  var els = {};
  var saveTimer = null;
  var readyWaiter = null;
  var findDebounce = null;
  var findGeneration = 0;
  var findReturnFocus = null;
  var requestSequence = 0;
  var pendingRequests = new Map();
  var frameMethods = [
    'setMode',
    'getMode',
    'next',
    'prev',
    'goToPage',
    'goToFraction',
    'goToTextFraction',
    'goToAnchor',
    'getProgress',
    'hold',
    'setFontSize',
    'setLineHeight',
    'setTheme',
    'find',
    'findNext',
    'goToText',
    'clearFind',
    'selectionText',
    'outline',
    'metrics',
    'relayout',
  ];

  function cacheElements() {
    els.frame = document.getElementById('bookFrame');
    els.empty = document.getElementById('emptyState');
    els.title = document.getElementById('bookTitle');
    els.subtitle = document.getElementById('bookSubtitle');
    els.indicator = document.getElementById('pageIndicator');
    els.indicatorText = document.getElementById('pageIndicatorText');
    els.loading = document.getElementById('loadingOverlay');
    els.loadingText = document.getElementById('loadingText');
    els.findBar = document.getElementById('findBar');
    els.findInput = document.getElementById('findInput');
    els.findResult = document.getElementById('findResult');
    els.modeLabel = document.getElementById('modeLabel');
    els.fontLabel = document.getElementById('fontSizeLabel');
    els.themeLabel = document.getElementById('themeLabel');
    els.themeBtn = document.getElementById('themeBtn');
  }

  function formatOf(value) {
    return String(value || '').toUpperCase();
  }

  function isCurrent(generation, session) {
    return generation === state.generation && session === state.session;
  }

  function currentFrameSource() {
    try {
      return (els.frame && els.frame.contentWindow) || null;
    } catch (error) {
      return null;
    }
  }

  // ------------------------------------------------------------------ theme

  // The four themes every client shares: paper, sepia, green, night.
  var THEME_ORDER = ['paper', 'sepia', 'green', 'night'];
  var THEME_LABELS = {
    paper: '纸白',
    sepia: '米黄',
    green: '浅绿',
    night: '夜间'
  };

  /** Older builds stored the themes under different names. */
  function normalizeTheme(value) {
    var name = String(value || '');
    if (name === 'light') return 'paper';
    if (name === 'dark') return 'night';
    return THEME_ORDER.indexOf(name) >= 0 ? name : 'paper';
  }

  function applyChromeTheme() {
    var theme = normalizeTheme(state.theme);
    state.theme = theme;
    document.documentElement.setAttribute('data-chrome', theme === 'night' ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
    var icon = theme === 'night' ? 'sun' : theme === 'sepia' || theme === 'green' ? 'book' : 'moon';
    // The label names the theme the button switches to next.
    var index = THEME_ORDER.indexOf(theme);
    var label = THEME_LABELS[THEME_ORDER[(index + 1) % THEME_ORDER.length]];
    Icons.set(document.querySelector('#themeBtn [data-icon], #themeBtn svg'), icon, 14);
    if (els.themeLabel) els.themeLabel.textContent = I18n.t(label);
  }

  async function applyFrameStyle(includeFontSize) {
    if (!state.ready) return false;
    var api = frameApi();
    if (!api) return false;
    var generation = state.generation;
    var session = state.session;
    await api.setTheme(state.theme);
    if (!isCurrent(generation, session)) return false;
    if (includeFontSize) {
      await api.setFontSize(state.fontSize);
      if (!isCurrent(generation, session)) return false;
    }
    await api.setLineHeight(state.lineHeight);
    return isCurrent(generation, session);
  }

  function persistStyleForFrame() {
    try {
      localStorage.setItem(
        'easyread.readerStyle',
        JSON.stringify({
          theme: state.theme,
          fontSize: state.fontSize,
          lineHeight: state.lineHeight,
        })
      );
    } catch (error) {
      /* An opaque sandbox origin cannot use localStorage; RPC applies the style. */
    }
  }

  // ------------------------------------------------------------------ frame

  function createSession() {
    try {
      var values = new Uint32Array(4);
      window.crypto.getRandomValues(values);
      return Array.prototype.map.call(values, function (value) {
        return value.toString(36);
      }).join('-');
    } catch (error) {
      return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + state.generation;
    }
  }

  function rejectFrameRequests(reason) {
    pendingRequests.forEach(function (request) {
      clearTimeout(request.timer);
      request.reject(new Error(reason || 'Reader frame changed'));
    });
    pendingRequests.clear();
  }

  function callFrame(method, args, options) {
    options = options || {};
    var context = options.context || null;
    var generation = context ? context.generation : state.generation;
    var session = context ? context.sessionId : state.session;
    var source = context ? context.source : currentFrameSource();
    if (!source || !session || (!context && !isCurrent(generation, session))) {
      return Promise.reject(new Error('Reader frame is unavailable'));
    }
    if (source !== currentFrameSource()) {
      return Promise.reject(new Error('Reader frame source changed'));
    }

    var requestId = 'rpc-' + (++requestSequence) + '-' + generation;
    var timeoutMs = options.timeoutMs || (method === 'find' || method === 'outline' ? 20000 : 5000);
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        pendingRequests.delete(requestId);
        reject(new Error('Reader RPC timed out: ' + method));
      }, timeoutMs);
      pendingRequests.set(requestId, {
        requestId: requestId,
        generation: generation,
        sessionId: session,
        source: source,
        timer: timer,
        resolve: resolve,
        reject: reject,
      });
      try {
        source.postMessage(
          {
            type: 'easyread:command',
            sessionId: session,
            requestId: requestId,
            method: method,
            args: args || [],
          },
          BOOK_ORIGIN
        );
      } catch (error) {
        clearTimeout(timer);
        pendingRequests.delete(requestId);
        reject(error);
      }
    });
  }

  function frameApi() {
    if (!state.session || !currentFrameSource()) return null;
    var api = {};
    frameMethods.forEach(function (method) {
      api[method] = function () {
        return callFrame(method, Array.prototype.slice.call(arguments));
      };
    });
    return api;
  }

  function ignoreRpc(promise) {
    if (promise && typeof promise.catch === 'function') promise.catch(function () {});
  }

  function showLoading(text) {
    els.loading.classList.remove('hidden');
    els.loadingText.textContent = text || I18n.t('正在打开…');
  }

  function hideLoading() {
    els.loading.classList.add('hidden');
  }

  function setEmpty(visible) {
    els.empty.classList.toggle('hidden', !visible);
    els.frame.classList.toggle('hidden', visible);
  }

  function subtitleFor(book) {
    var parts = [];
    if (book.format) parts.push(book.format);
    if (book.author) parts.push(book.author);
    parts.push(book.source === 'webdav' ? I18n.t('WebDAV 书库') : I18n.t('书库'));
    return parts.join(' · ');
  }

  function modeListFor(format) {
    format = formatOf(format);
    if (format === 'CBZ') {
      return [
        { value: 'spread', label: I18n.t('双页漫画'), detail: I18n.getLanguage() === 'zh' ? '左右两页并排，适合漫画' : 'Two pages side by side' },
        { value: 'horizontal', label: I18n.t('左右'), detail: I18n.getLanguage() === 'zh' ? '一页一页左右翻' : 'One page at a time' },
        { value: 'scroll', label: I18n.t('滚动阅读'), detail: I18n.getLanguage() === 'zh' ? '像网页一样连续读下去' : 'Keep reading continuously' },
      ];
    }
    if (format === 'PDF') {
      return [
        { value: 'scroll', label: I18n.t('滚动阅读'), detail: I18n.getLanguage() === 'zh' ? '连续翻看所有页面' : 'Continuous pages' },
        { value: 'vertical', label: I18n.t('上下'), detail: I18n.getLanguage() === 'zh' ? '一页一页上下翻' : 'One page at a time' },
        { value: 'horizontal', label: I18n.t('左右'), detail: I18n.getLanguage() === 'zh' ? '一页一页左右翻' : 'One page at a time' },
      ];
    }
    return [
      { value: 'scroll', label: I18n.t('滚动阅读'), detail: I18n.getLanguage() === 'zh' ? '像网页一样连续读下去' : 'Keep reading continuously like a web page' },
      { value: 'horizontal', label: I18n.t('左右翻页'), detail: I18n.getLanguage() === 'zh' ? '一页一页左右翻，正文按栏分页' : 'Pages flow into columns' },
      { value: 'vertical', label: I18n.t('上下翻页'), detail: I18n.getLanguage() === 'zh' ? '一页一页上下翻，按屏幕高度移动' : 'Move by one screen' },
    ];
  }

  function modeLabelFor(mode, format) {
    if (formatOf(format) === 'CBZ') {
      if (mode === 'spread') return I18n.t('双页');
      if (mode === 'horizontal') return I18n.t('左右');
      return I18n.t('滚动');
    }
    if (mode === 'horizontal') return I18n.t('左右');
    if (mode === 'vertical') return I18n.t('上下');
    return I18n.t('滚动');
  }

  function defaultModeFor(book, preparedFormat) {
    var format = formatOf(preparedFormat || book.format);
    var stored = format === 'CBZ' ? window.__prefs.comicPageMode : window.__prefs.readerPageMode;
    var options = modeListFor(format).map(function (item) {
      return item.value;
    });
    if (stored && options.indexOf(stored) >= 0) return stored;
    return format === 'CBZ' ? 'spread' : 'scroll';
  }

  function updateModeUi() {
    // With no book open the toolbar still shows the button, so localize the
    // label for the default mode instead of leaving the static markup.
    els.modeLabel.textContent = modeLabelFor(state.mode, state.meta ? state.meta.format : '');
  }

  // ------------------------------------------------------------------- open

  function settleReady(result) {
    if (!readyWaiter) return;
    var waiter = readyWaiter;
    readyWaiter = null;
    clearTimeout(waiter.timer);
    waiter.resolve(result);
  }

  function waitForReady(generation, session, timeoutMs) {
    settleReady({ ok: false, cancelled: true });
    return new Promise(function (resolve) {
      var waiter = { generation: generation, session: session, resolve: resolve, timer: null };
      waiter.timer = setTimeout(function () {
        if (readyWaiter !== waiter) return;
        readyWaiter = null;
        resolve({ ok: false, message: I18n.getLanguage() === 'zh' ? '阅读页加载超时' : 'The page took too long to load' });
      }, timeoutMs || 12000);
      readyWaiter = waiter;
    });
  }

  function resetPosition() {
    state.chapters = [];
    state.page = 1;
    state.pages = 0;
    state.imageIndex = null;
    state.label = '';
    state.progress = 0;
    state.textProgress = null;
    state.snippet = '';
    state.anchor = '';
    state.restoreGuard = null;
    state.pendingRestore = null;
    state.bookmarkLocation = null;
  }

  async function open(book) {
    if (!book) return;

    // Invalidate the previous open immediately, but keep its session installed
    // until its final getProgress/save has completed.
    var previous = captureSaveContext();
    var generation = ++state.generation;
    state.opening = true;
    settleReady({ ok: false, cancelled: true });
    rejectFrameRequests('Reader open superseded');
    clearSaveTimer();
    if (previous) await flushSave(previous);
    if (generation !== state.generation) return;

    resetPosition();
    resetFind(false);
    state.book = book;
    state.meta = null;
    state.ready = false;
    state.session = createSession();
    els.title.textContent = book.title || '';
    els.subtitle.textContent = subtitleFor(book);
    els.indicator.classList.add('hidden');
    setEmpty(false);
    showLoading(I18n.t('正在准备阅读页…'));
    persistStyleForFrame();

    var result;
    try {
      result = await window.easyread.prepareBook({
        id: book.id,
        path: book.path,
        publishedStyles: window.__prefs.readerPublisherStyles,
      });
    } catch (error) {
      result = { ok: false, error: String(error) };
    }
    if (generation !== state.generation) return;

    if (!result || !result.ok) {
      state.opening = false;
      state.ready = false;
      hideLoading();
      setEmpty(true);
      UI.toast((result && result.error) || I18n.t('找不到书籍文件'), 3200);
      return;
    }

    state.meta = result.book;
    state.chapters = Array.isArray(result.book.chapters) ? result.book.chapters : [];
    state.mode = defaultModeFor(book, result.book.format);
    updateModeUi();
    window.__lastChaptersFor = { bookId: book.id, chapters: state.chapters };

    // A cloud position is measured in the phone reader's own coordinate
    // system. When the two local fractions disagree, `progress` is the value
    // that came from the cloud and must be interpreted as a text fraction;
    // `textProgress` was produced by this Windows layout and points elsewhere.
    var cloudPositioned = isCloudPositioned(book);
    var targetText =
      cloudPositioned && finiteFraction(book.progress)
        ? book.progress
        : book.textProgress !== null && book.textProgress !== undefined
          ? book.textProgress
          : null;
    var targetFraction = Number.isFinite(book.progress) ? Math.min(1, Math.max(0, book.progress)) : 0;
    state.pendingRestore = { text: targetText, fraction: targetFraction };
    state.theme = normalizeTheme(window.__prefs.readerTheme);
    state.fontSize = Number(window.__prefs.readerFontSize) || 18;
    state.lineHeight = Number(window.__prefs.readerLineHeight) || 1.82;
    applyChromeTheme();
    els.fontLabel.textContent = String(state.fontSize);

    var session = state.session;
    var separator = String(result.book.url).indexOf('?') >= 0 ? '&' : '?';
    var url =
      BOOK_ORIGIN +
      result.book.url +
      separator +
      'v=' +
      Date.now() +
      '&session=' +
      encodeURIComponent(session);
    var ready = waitForReady(generation, session, 15000);
    els.frame.src = url;
    els.frame.classList.remove('hidden');

    var readyResult = await ready;
    if (!isCurrent(generation, session)) return;
    if (!readyResult.ok) {
      state.opening = false;
      state.ready = false;
      hideLoading();
      if (!readyResult.cancelled) UI.toast(readyResult.message || I18n.t('加载失败'), 3000);
      return;
    }

    state.ready = true;
    var api = frameApi();
    var restoreOverride = null;
    try {
      if (!api) throw new Error('Reader RPC is unavailable');
      await api.hold(true);
      if (!isCurrent(generation, session)) return;
      await applyFrameStyle(true);
      if (!isCurrent(generation, session)) return;
      await api.setMode(state.mode);
      if (!isCurrent(generation, session)) return;
      var restore = state.pendingRestore;
      state.pendingRestore = null;
      var anchored = false;
      var exactPage = false;
      if (restore && cloudPositioned && book.cloudAnchorText && typeof api.goToText === 'function') {
        try {
          anchored = (await api.goToText(book.cloudAnchorText, restore.fraction, true)) === true;
        } catch (error) {
          anchored = false;
        }
      }
      if (restore && !anchored) {
        // Same window, same type size, same mode: the stored page number is
        // the honest position and needs no measurement at all. Only when the
        // pagination changed do we fall back to a text coordinate, and then
        // the next save records a fresh page number for the new layout.
        var storedPage = Number(book.pageNumber);
        var storedCount = Number(book.pageCount);
        var sameLayout = !!book.layoutKey && book.layoutKey === layoutSignature();
        var usable = sameLayout && Number.isInteger(storedPage) && storedPage >= 1;
        if (usable) {
          await api.goToPage(storedPage, true);
          // The signature cannot see which fonts the machine actually has. If
          // the text broke into a different number of columns, the page number
          // means nothing and the text coordinate is the safe fallback.
          var probe = await api.getProgress();
          if (Number.isInteger(storedCount) && storedCount > 0 && probe && probe.pages !== storedCount) {
            usable = false;
          }
        }
        if (usable) {
          exactPage = true;
        } else if (restore.text !== null && formatOf(state.meta.format) !== 'CBZ') {
          await api.goToTextFraction(restore.text, true);
        } else {
          await api.goToFraction(restore.fraction, true);
        }
      }
      if (!isCurrent(generation, session)) return;
      var info = await api.getProgress();
      if (!isCurrent(generation, session)) return;
      adoptProgress(info);
      // A text-coordinate restore lands within a few pages of the mark but not
      // exactly on it, because the page/fraction inverse is not exact in a long
      // book. Keep showing the stored percentage so the shelf does not appear
      // to creep forward; the page we actually landed on is saved as-is.
      var restoredText = restore && typeof restore.text === 'number' ? restore.text : null;
      if (!anchored && !exactPage && restoredText !== null) {
        restoreOverride = {
          progress: finiteFraction(restore.fraction) ? restore.fraction : restoredText,
          text: restoredText,
        };
        applyStoredPosition(restoreOverride);
      }
    } catch (error) {
      if (isCurrent(generation, session)) console.warn('[reader] restore', error);
    } finally {
      if (isCurrent(generation, session) && api) {
        try {
          await api.hold(false);
        } catch (error) {
          console.warn('[reader] release hold', error);
        }
        if (restoreOverride) {
          applyStoredPosition(restoreOverride);
          state.restoreGuard = {
            text: restoreOverride.text,
            progress: restoreOverride.progress,
            // Long enough to swallow the iframe's pre-restore report, short
            // enough that an eager page turn still gets saved.
            until: Date.now() + 2500,
          };
        }
      }
    }
    if (!isCurrent(generation, session)) return;
    state.opening = false;
    scheduleSave();
    hideLoading();
    els.indicator.classList.remove('hidden');
    els.title.textContent = state.meta.title || book.title;
    window.easyread.touchBook(book.id);
  }

  function finiteFraction(value) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
  }

  // Everything that changes column breaks: type size, leading, mode and the
  // exact box the columns are laid into. A stored page number is only
  // reproducible while this signature still matches.
  function layoutSignature() {
    var width = els.frame ? Math.round(els.frame.clientWidth) : 0;
    var height = els.frame ? Math.round(els.frame.clientHeight) : 0;
    if (width > 0 && height > 0) {
      state.lastLayoutKey = [state.mode, state.fontSize, state.lineHeight, width, height].join('|');
      return state.lastLayoutKey;
    }
    // The frame is already detached (unload) — reuse the last measured box.
    return state.lastLayoutKey || '';
  }

  function isCloudPositioned(book) {
    if (!book || book.source !== 'webdav') return false;
    if (book.positionSource === 'cloud') return true;
    if (book.positionSource === 'local') return false;
    // Legacy records written before positionSource existed: a divergence
    // between the two fractions means the last position came from sync.
    return (
      finiteFraction(book.progress) &&
      typeof book.textProgress === 'number' &&
      Math.abs(book.progress - book.textProgress) > 0.005
    );
  }

  function normalizeProgress(info) {
    if (!info || typeof info !== 'object') return null;
    if (!Number.isInteger(info.page) || info.page < 1) return null;
    if (!Number.isInteger(info.pages) || info.pages < 0 || info.pages > 10000000) return null;
    if (info.page > Math.max(info.pages, 1) || !finiteFraction(info.fraction)) return null;
    if (info.textFraction !== null && info.textFraction !== undefined && !finiteFraction(info.textFraction)) return null;
    if (info.snippet !== undefined && typeof info.snippet !== 'string') return null;
    if (info.label !== undefined && typeof info.label !== 'string') return null;
    if (info.anchor !== undefined && info.anchor !== null && typeof info.anchor !== 'string') return null;
    if (info.imageIndex !== undefined && info.imageIndex !== null && (!Number.isInteger(info.imageIndex) || info.imageIndex < 0)) return null;
    return info;
  }

  function adoptProgress(info) {
    info = normalizeProgress(info);
    if (!info) return false;
    state.page = info.page;
    state.pages = info.pages;
    state.progress = info.fraction;
    if (info.textFraction !== undefined) {
      state.textProgress = typeof info.textFraction === 'number' ? info.textFraction : null;
    }
    if (info.imageIndex !== undefined) state.imageIndex = info.imageIndex;
    if (info.anchor !== undefined) state.anchor = info.anchor || '';
    if (info.snippet !== undefined) state.snippet = info.snippet;
    if (info.label !== undefined) state.label = info.label;
    renderIndicator();
    return true;
  }

  function renderIndicator() {
    if (!state.pages) {
      els.indicator.classList.add('hidden');
      return;
    }
    els.indicator.classList.remove('hidden');
    els.indicatorText.textContent = state.label || state.page + ' / ' + state.pages;
  }

  function applyStoredPosition(values) {
    if (!values) return;
    state.progress = values.progress;
    state.textProgress = values.text;
    renderIndicator();
  }

  function isStaleRestore(info) {
    var guard = state.restoreGuard;
    if (!guard || Date.now() > guard.until) return false;
    if (typeof info.textFraction === 'number' && Math.abs(info.textFraction - guard.text) > 0.01) return true;
    return typeof info.fraction === 'number' && Math.abs(info.fraction - guard.progress) > 0.01;
  }

  // ------------------------------------------------------------------- save

  function persist(payload) {
    var saved;
    try {
      saved = window.easyread.saveProgress(payload);
    } catch (error) {
      return Promise.resolve(false);
    }
    return Promise.resolve(saved)
      .then(function (ok) {
        if (ok && window.App && window.App.onProgressSaved) {
          window.App.onProgressSaved(payload.id, payload.progress);
        }
        return !!ok;
      })
      .catch(function () {
        return false;
      });
  }

  function positionSnapshot() {
    return {
      progress: state.progress,
      textProgress: typeof state.textProgress === 'number' ? state.textProgress : null,
      snippet: state.snippet || '',
      page: state.page,
      pages: state.pages,
      layoutKey: layoutSignature(),
    };
  }

  function captureSaveContext() {
    if (!state.book || (!state.ready && !saveTimer)) return null;
    return {
      bookId: state.book.id,
      generation: state.generation,
      sessionId: state.session,
      source: currentFrameSource(),
      canQuery: !!(state.ready && state.session && currentFrameSource()),
      snapshot: positionSnapshot(),
    };
  }

  function clearSaveTimer() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
  }

  function scheduleSave() {
    if (!state.book || state.opening || !state.ready) return;
    clearSaveTimer();
    // Everything the callback needs is captured now. It never consults the
    // state of a book that may have been opened in the meantime.
    var context = captureSaveContext();
    if (!context) return;
    var timer = setTimeout(function () {
      if (saveTimer === timer) saveTimer = null;
      ignoreRpc(flushSave(context));
    }, 700);
    saveTimer = timer;
  }

  async function flushSave(context, options) {
    options = options || {};
    var target = context || captureSaveContext();
    clearSaveTimer();
    if (!target) return false;

    var payload = {
      id: target.bookId,
      progress: target.snapshot.progress,
      textProgress: target.snapshot.textProgress,
      snippet: target.snapshot.snippet,
      page: target.snapshot.page,
      pages: target.snapshot.pages,
      layoutKey: target.snapshot.layoutKey,
    };
    var request = null;
    if (target.canQuery && target.sessionId === state.session && target.source === currentFrameSource()) {
      request = callFrame('getProgress', [], { context: target, timeoutMs: 900 }).then(normalizeProgress);
    }

    // beforeunload cannot wait for postMessage. Attempt the fresh read first,
    // then synchronously hand the old immutable snapshot to the main bridge.
    var fallback = null;
    if (options.immediate) fallback = persist(payload);

    if (request) {
      try {
        var info = await request;
        if (info && !isStaleRestore(info)) {
          payload.progress = info.fraction;
          payload.textProgress = typeof info.textFraction === 'number' ? info.textFraction : null;
          payload.snippet = typeof info.snippet === 'string' ? info.snippet : payload.snippet;
          payload.page = info.page;
          payload.pages = info.pages;
        }
      } catch (error) {
        if (fallback) return fallback;
      }
    }
    if (fallback && !request) return fallback;
    return persist(payload);
  }

  // ------------------------------------------------------------------ events

  window.addEventListener('message', function (event) {
    if (event.origin !== BOOK_ORIGIN) return;
    var data = event.data;
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
    if (!state.session || data.sessionId !== state.session) return;
    var source = currentFrameSource();
    if (!source || event.source !== source) return;

    if (data.type === 'easyread:response') {
      if (typeof data.requestId !== 'string' || typeof data.ok !== 'boolean') return;
      var request = pendingRequests.get(data.requestId);
      if (!request || request.source !== source || request.sessionId !== data.sessionId) return;
      if (!data.ok && typeof data.error !== 'string') return;
      pendingRequests.delete(data.requestId);
      clearTimeout(request.timer);
      if (data.ok) request.resolve(data.result);
      else request.reject(new Error(data.error));
      return;
    }

    if (data.type === 'easyread:external-link') {
      if (
        typeof data.url === 'string' &&
        /^https?:/i.test(data.url) &&
        window.easyread &&
        typeof window.easyread.openExternal === 'function'
      ) {
        window.easyread.openExternal(data.url);
      }
      return;
    }

    if (!state.book) return;
    if (data.type === 'easyread:ready') {
      if (
        state.opening &&
        readyWaiter &&
        readyWaiter.generation === state.generation &&
        readyWaiter.session === data.sessionId
      ) {
        settleReady({ ok: true });
      }
      return;
    }

    if (data.type === 'easyread:indicator') {
      if (!state.ready || state.opening) return;
      if (!Number.isInteger(data.page) || data.page < 1) return;
      if (!Number.isInteger(data.pages) || data.pages < 0 || data.pages > 10000000) return;
      if (data.page > Math.max(data.pages, 1)) return;
      if (data.label !== undefined && typeof data.label !== 'string') return;
      if (data.imageIndex !== undefined && data.imageIndex !== null && (!Number.isInteger(data.imageIndex) || data.imageIndex < 0)) return;
      state.page = data.page;
      state.pages = data.pages;
      state.label = data.label || '';
      if (data.imageIndex !== undefined) state.imageIndex = data.imageIndex;
      renderIndicator();
      return;
    }

    if (data.type === 'easyread:progress') {
      if (!state.ready || state.opening) return;
      if (isStaleRestore(data.info)) return;
      if (adoptProgress(data.info)) scheduleSave();
      return;
    }

    if (data.type === 'easyread:error') {
      if (typeof data.message !== 'string') return;
      var message = data.message || I18n.t('加载失败');
      if (state.opening && readyWaiter) settleReady({ ok: false, message: message });
      else {
        hideLoading();
        UI.toast(message, 3200);
      }
    }
  });

  // ------------------------------------------------------------------- modes

  async function setMode(mode, silent) {
    state.mode = mode;
    updateModeUi();
    var generation = state.generation;
    var session = state.session;
    var api = frameApi();
    if (api && state.ready) {
      try {
        await api.setMode(mode);
        if (!isCurrent(generation, session)) return;
        adoptProgress(await api.getProgress());
      } catch (error) {
        if (isCurrent(generation, session)) console.warn('[reader] setMode', error);
      }
    }
    if (!silent) {
      var target = state.meta && formatOf(state.meta.format) === 'CBZ' ? 'comicPageMode' : 'readerPageMode';
      window.__prefs[target] = mode;
      window.easyread.setPrefs(JSON.parse(JSON.stringify(window.__prefs)));
    }
  }

  function showModeMenu(anchor) {
    var format = state.meta ? state.meta.format : 'TXT';
    var options = modeListFor(format);
    var rect = anchor.getBoundingClientRect();
    UI.showContextMenu(
      rect.left,
      rect.bottom + 6,
      options.map(function (option) {
        return {
          label: option.label + (state.mode === option.value ? '  ✓' : '') + '  ·  ' + option.detail,
          action: function () {
            ignoreRpc(setMode(option.value));
          },
        };
      })
    );
  }

  // -------------------------------------------------------------- typography

  var fontTimer = null;
  function changeFontSize(delta) {
    var next = Math.min(32, Math.max(12, state.fontSize + delta));
    if (next === state.fontSize) return;
    state.fontSize = next;
    els.fontLabel.textContent = String(next);
    window.__prefs.readerFontSize = next;
    window.easyread.setPrefs(JSON.parse(JSON.stringify(window.__prefs)));
    persistStyleForFrame();
    if (fontTimer) clearTimeout(fontTimer);
    var generation = state.generation;
    var session = state.session;
    fontTimer = setTimeout(function () {
      fontTimer = null;
      var api = frameApi();
      if (api && state.ready && isCurrent(generation, session)) {
        ignoreRpc(api.setFontSize(state.fontSize));
      }
    }, 170);
  }

  function setTheme(theme) {
    state.theme = normalizeTheme(theme);
    window.__prefs.readerTheme = state.theme;
    window.easyread.setPrefs(JSON.parse(JSON.stringify(window.__prefs)));
    applyChromeTheme();
    ignoreRpc(applyFrameStyle(false));
    persistStyleForFrame();
  }

  function cycleTheme() {
    var order = THEME_ORDER;
    var index = order.indexOf(normalizeTheme(state.theme));
    setTheme(order[(index + 1) % order.length]);
  }

  function themeHint(theme) {
    var hints = {
      paper: '明亮的暖白纸面',
      sepia: '柔和的米黄底色',
      green: '浅绿底色，清爽护眼',
      night: '深色背景，适合弱光',
    };
    return I18n.t(hints[theme] || hints.paper);
  }

  function showThemeMenu(anchor) {
    var rect = anchor.getBoundingClientRect();
    var current = normalizeTheme(state.theme);
    var items = THEME_ORDER.map(function (theme) {
      return {
        label: I18n.t(THEME_LABELS[theme]) + (current === theme ? '  ✓' : '') + '  ·  ' + themeHint(theme),
        action: function () {
          setTheme(theme);
        },
      };
    });
    items.push('-');
    items.push({
      label: I18n.t('下一个主题') + '  (Ctrl+Shift+D)',
      action: cycleTheme,
    });
    UI.showContextMenu(rect.left, rect.bottom + 6, items);
  }

  async function setPublisherStyles(enabled) {
    var value = !!enabled;
    window.__prefs.readerPublisherStyles = value;
    window.easyread.setPrefs({ readerPublisherStyles: value });
    if (!state.book || !state.meta || formatOf(state.meta.format) !== 'EPUB') {
      UI.toast(I18n.getLanguage() === 'zh' ? '出版方排版只对 EPUB 生效' : 'Publisher layout applies to EPUB only');
      return;
    }
    var book = Object.assign({}, state.book, {
      progress: state.progress,
      textProgress: state.textProgress,
    });
    await open(book);
  }

  // ----------------------------------------------------------------- search

  function openFind() {
    if (!state.book) return;
    if (!state.findOpen) findReturnFocus = document.activeElement;
    els.findBar.classList.remove('hidden');
    state.findOpen = true;
    els.findInput.focus();
    els.findInput.select();
  }

  function resetFind(restoreFocus) {
    findGeneration++;
    if (findDebounce) clearTimeout(findDebounce);
    findDebounce = null;
    var wasOpen = state.findOpen;
    els.findBar.classList.add('hidden');
    state.findOpen = false;
    els.findResult.textContent = '';
    if (restoreFocus && wasOpen) {
      var target = findReturnFocus && findReturnFocus.isConnected !== false ? findReturnFocus : document.getElementById('searchBtn');
      if (target && typeof target.focus === 'function') target.focus();
    }
    findReturnFocus = null;
  }

  function closeFind() {
    var api = frameApi();
    if (api && state.ready) ignoreRpc(api.clearFind());
    resetFind(true);
  }

  function showFindResult(result) {
    if (!result || !Number.isInteger(result.count) || result.count < 0 || !Number.isInteger(result.index)) {
      els.findResult.textContent = '';
      return;
    }
    if (!result.count) {
      els.findResult.textContent = I18n.t('没有找到');
    } else if (result.index >= 1 && result.index <= result.count) {
      els.findResult.textContent = result.index + ' / ' + result.count;
    } else {
      els.findResult.textContent = '';
    }
  }

  async function runFind(query) {
    var token = ++findGeneration;
    var generation = state.generation;
    var session = state.session;
    var api = frameApi();
    if (!query) {
      els.findResult.textContent = '';
      if (api && state.ready) ignoreRpc(api.clearFind());
      return;
    }
    if (!api || !state.ready) return;
    try {
      var result = await api.find(query);
      if (token !== findGeneration || !isCurrent(generation, session) || els.findInput.value !== query) return;
      showFindResult(result);
    } catch (error) {
      if (token === findGeneration && isCurrent(generation, session)) els.findResult.textContent = '';
    }
  }

  async function findNext(direction) {
    var token = findGeneration;
    var generation = state.generation;
    var session = state.session;
    var api = frameApi();
    if (!api || !state.ready) return;
    try {
      var result = await api.findNext(direction);
      if (token !== findGeneration || !isCurrent(generation, session)) return;
      showFindResult(result);
    } catch (error) {
      /* A superseded/closed frame has no result to display. */
    }
  }

  // -------------------------------------------------------------- bookmarks

  function currentLocation() {
    return {
      progress: state.progress,
      textProgress: state.textProgress,
      page: state.page,
      pageIndex: typeof state.imageIndex === 'number' ? state.imageIndex : state.page - 1,
      snippet: state.snippet,
    };
  }

  async function addBookmark(note, quote) {
    if (!state.book) return;
    var location = currentLocation();
    await window.easyread.addBookmark({
      bookId: state.book.id,
      bookPath: state.book.path,
      bookTitle: state.book.title,
      progress: location.progress,
      textProgress: location.textProgress,
      pageIndex: location.pageIndex,
      snippet: quote || location.snippet || '',
      note: note || '',
      chapter: activeChapterTitle(),
    });
    UI.toast(I18n.getLanguage() === 'zh' ? (note ? '笔记已保存' : '书签已添加') : note ? 'Note saved' : 'Bookmark added');
  }

  function activeChapterIndex() {
    var chapters = state.chapters || [];
    if (!chapters.length) return -1;
    var anchor = state.anchor || '';
    if (anchor) {
      for (var i = chapters.length - 1; i >= 0; i--) {
        var value = chapters[i].anchor || '';
        if (!value) continue;
        var parts = value.split('::');
        var anchorParts = anchor.split('::');
        // pager.js canonicalizes a heading inside <section id="s"> to "s::id",
        // while core chapter links carry the bare inner id ("id").
        if (
          value === anchor ||
          parts[parts.length - 1] === anchor ||
          parts[0] === anchor ||
          (anchorParts.length > 1 && anchorParts[anchorParts.length - 1] === value)
        ) {
          return i;
        }
      }
    }
    if (typeof state.textProgress === 'number') {
      var best = -1;
      for (var index = 0; index < chapters.length; index++) {
        if (typeof chapters[index].progress === 'number' && chapters[index].progress <= state.textProgress + 0.0005) {
          best = index;
        }
      }
      return best;
    }
    return -1;
  }

  function activeChapterTitle() {
    var index = activeChapterIndex();
    if (index < 0) return '';
    return (state.chapters[index] && state.chapters[index].title) || '';
  }

  async function selectionText() {
    var api = frameApi();
    if (!api || !state.ready) return '';
    try {
      var value = await api.selectionText();
      return typeof value === 'string' ? value : '';
    } catch (error) {
      return '';
    }
  }

  async function jumpToBookmark(item) {
    var api = frameApi();
    if (!api || !state.ready) return;
    try {
      if (item.textProgress !== null && item.textProgress !== undefined) {
        await api.goToTextFraction(item.textProgress, false);
      } else if (item.progress) {
        await api.goToFraction(item.progress, false);
      }
    } catch (error) {
      /* The frame may have changed while the popover was open. */
    }
  }

  // ------------------------------------------------------------------- jump

  async function goToAnchor(anchor) {
    var api = frameApi();
    if (!api || !state.ready) return false;
    try {
      return (await api.goToAnchor(anchor)) === true;
    } catch (error) {
      return false;
    }
  }

  async function goToChapter(index) {
    var chapter = state.chapters[index];
    if (!chapter) return;
    if (chapter.anchor && (await goToAnchor(chapter.anchor))) return;
    if (chapter.progress !== undefined && chapter.progress !== null) {
      var api = frameApi();
      if (api && state.ready) {
        try {
          await api.goToTextFraction(chapter.progress, false);
        } catch (error) {
          /* Ignore a frame closed during navigation. */
        }
      }
    }
  }

  async function chaptersAsync() {
    if (state.chapters && state.chapters.length) return state.chapters;
    var api = frameApi();
    var generation = state.generation;
    var session = state.session;
    if (api && state.ready && state.meta && formatOf(state.meta.format) === 'PDF') {
      try {
        var outline = await api.outline();
        if (!isCurrent(generation, session)) return [];
        if (!Array.isArray(outline)) return [];
        state.chapters = outline.map(function (item) {
          return {
            title: item.title,
            page: item.page,
            level: item.level,
            anchor: item.page ? 'pdf:' + item.page : '',
          };
        });
      } catch (error) {
        if (isCurrent(generation, session)) state.chapters = [];
      }
    }
    return state.chapters;
  }

  async function jumpToPdfPage(page) {
    var api = frameApi();
    if (!api || !state.ready) return;
    var pages = state.pages || 1;
    try {
      await api.goToFraction((page - 1) / Math.max(pages - 1, 1), false);
    } catch (error) {
      /* Ignore a frame closed during navigation. */
    }
  }

  function isInteractiveTarget(target) {
    if (!target) return false;
    if (target.isContentEditable) return true;
    if (target.closest) {
      return !!target.closest(
        'input, textarea, select, button, a, summary, [contenteditable], [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="checkbox"]'
      );
    }
    var tag = target.tagName;
    return /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(tag || '');
  }

  // ------------------------------------------------------------------- init

  function init() {
    cacheElements();

    els.findInput.addEventListener('input', function () {
      var value = els.findInput.value;
      if (findDebounce) clearTimeout(findDebounce);
      findDebounce = setTimeout(function () {
        findDebounce = null;
        ignoreRpc(runFind(value));
      }, 220);
    });
    els.findInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        ignoreRpc(findNext(event.shiftKey ? -1 : 1));
      }
    });
    document.getElementById('findPrev').addEventListener('click', function () {
      ignoreRpc(findNext(-1));
    });
    document.getElementById('findNext').addEventListener('click', function () {
      ignoreRpc(findNext(1));
    });
    document.getElementById('findClose').addEventListener('click', closeFind);

    document.getElementById('fontUp').addEventListener('click', function () {
      changeFontSize(1);
    });
    document.getElementById('fontDown').addEventListener('click', function () {
      changeFontSize(-1);
    });
    els.themeBtn.addEventListener('click', function (event) {
      showThemeMenu(event.currentTarget);
    });
    document.getElementById('modeBtn').addEventListener('click', function (event) {
      if (!state.book) return;
      showModeMenu(event.currentTarget);
    });

    window.addEventListener('beforeunload', function () {
      ignoreRpc(flushSave(null, { immediate: true }));
    });
    window.addEventListener('blur', function () {
      if (state.book) ignoreRpc(flushSave());
    });

    document.addEventListener('keydown', function (event) {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape' && state.findOpen) {
        event.preventDefault();
        closeFind();
        return;
      }
      if (!state.book || isInteractiveTarget(event.target)) return;

      var api;
      if (event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey)) {
        api = frameApi();
        if (api && state.ready && state.mode !== 'scroll') {
          ignoreRpc(api.next());
          event.preventDefault();
        }
      } else if (event.key === 'PageUp' || (event.key === ' ' && event.shiftKey)) {
        api = frameApi();
        if (api && state.ready && state.mode !== 'scroll') {
          ignoreRpc(api.prev());
          event.preventDefault();
        }
      } else if (event.key === 'ArrowRight' && !state.findOpen) {
        api = frameApi();
        if (api && state.ready && state.mode !== 'scroll') {
          ignoreRpc(api.next());
          event.preventDefault();
        }
      } else if (event.key === 'ArrowLeft' && !state.findOpen) {
        api = frameApi();
        if (api && state.ready && state.mode !== 'scroll') {
          ignoreRpc(api.prev());
          event.preventDefault();
        }
      }
    });
  }

  function setSidebarVisible(visible) {
    state.sidebarVisible = visible;
    document.getElementById('app').classList.toggle('sidebar-hidden', !visible);
    document.getElementById('showSidebarBtn').classList.toggle('hidden', visible);
    var generation = state.generation;
    var session = state.session;
    setTimeout(function () {
      var api = frameApi();
      if (api && state.ready && isCurrent(generation, session)) ignoreRpc(api.relayout());
    }, 240);
  }

  async function closeBook() {
    var previous = captureSaveContext();
    var generation = ++state.generation;
    state.opening = false;
    settleReady({ ok: false, cancelled: true });
    rejectFrameRequests('Reader closed');
    clearSaveTimer();
    var saving = previous ? flushSave(previous) : Promise.resolve(false);

    state.book = null;
    state.meta = null;
    state.ready = false;
    resetPosition();
    resetFind(false);
    hideLoading();
    els.frame.classList.add('hidden');
    setEmpty(true);
    els.indicator.classList.add('hidden');
    els.title.textContent = I18n.t('选择一本书开始阅读');
    els.subtitle.textContent = I18n.t('支持拖入本地文件，内容保存在你的电脑上');

    await saving;
    if (generation !== state.generation) return;
    state.session = '';
    rejectFrameRequests('Reader closed');
    els.frame.src = 'about:blank';
  }

  window.Reader = {
    init: init,
    open: open,
    close: closeBook,
    setSidebarVisible: setSidebarVisible,
    openFind: openFind,
    closeFind: closeFind,
    addBookmark: addBookmark,
    selectionText: selectionText,
    jumpToBookmark: jumpToBookmark,
    jumpToChapter: goToChapter,
    jumpToPdfPage: jumpToPdfPage,
    chapters: chaptersAsync,
    currentLocation: currentLocation,
    flush: flushSave,
    setPublisherStyles: setPublisherStyles,
    activeChapterIndex: activeChapterIndex,
    currentAnchor: async function () {
      var api = frameApi();
      var generation = state.generation;
      var session = state.session;
      if (!api || !state.ready) return state.anchor || '';
      try {
        var info = normalizeProgress(await api.getProgress());
        if (info && isCurrent(generation, session) && info.anchor !== undefined) {
          state.anchor = info.anchor || '';
        }
      } catch (error) {
        /* Keep the last known anchor. */
      }
      return state.anchor || '';
    },
    setTheme: function (theme) {
      setTheme(theme);
    },
    cycleTheme: function () {
      cycleTheme();
    },
    applyTheme: function () {
      state.theme = normalizeTheme(window.__prefs.readerTheme);
      applyChromeTheme();
      ignoreRpc(applyFrameStyle(false));
    },
    applyLanguage: function () {
      applyChromeTheme();
      updateModeUi();
      els.fontLabel.textContent = String(state.fontSize);
      if (state.book) {
        els.subtitle.textContent = subtitleFor(state.book);
      } else {
        els.title.textContent = I18n.t('选择一本书开始阅读');
        els.subtitle.textContent = I18n.t('支持拖入本地文件，内容保存在你的电脑上');
      }
    },
    getBook: function () {
      return state.book;
    },
    getMeta: function () {
      return state.meta;
    },
    getProgress: function () {
      return {
        page: state.page,
        pages: state.pages,
        progress: state.progress,
        textProgress: state.textProgress,
      };
    },
    isOpen: function () {
      return !!state.book;
    },
  };
})();

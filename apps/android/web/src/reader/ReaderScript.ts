/**
 * JavaScript injected into every HTML book page.
 *
 * Paged mode uses CSS multi-column layout: on a tablet the same passage can be
 * shown as one comfortable column in portrait or two columns in landscape,
 * without turning the book into a phone page stretched across the screen.
 * Position is reported as a character fraction (the phone's metric), not as a
 * pixel scroll fraction.
 */
export const READER_SCRIPT: string = `
(function () {
  var config = window.__EASYREAD__ || {};
  var state = {
    mode: config.mode || 'paged',
    columns: config.columns || 1,
    page: 0,
    pages: 1,
    step: 0,
    gap: 28,
    charMap: [],
    totalChars: 0,
    nodeStarts: new Map(),
    layoutVersion: 0,
    reportCache: null,
    navToken: 0,
    pageTimer: 0,
    pageCleanup: null,
    marks: [],
    markIndex: -1,
    suppressReport: false,
    scrollTimer: 0,
    wheelTime: 0,
    lastReported: -1,
    anchorOffset: -1,
    touchX: 0,
    touchY: 0,
    touchTime: 0
  };
  var frame = null;
  var viewport = null;
  var paged = null;

  function post(payload) {
    try {
      if (window.easyread && window.easyread.postMessage) {
        window.easyread.postMessage(JSON.stringify(payload));
      }
    } catch (error) {
    }
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function debounce(fn, delay) {
    var timer = 0;
    return function () {
      clearTimeout(timer);
      timer = setTimeout(fn, delay);
    };
  }

  function cssNumber(name, fallback) {
    var value = getComputedStyle(document.documentElement).getPropertyValue(name);
    var parsed = parseFloat(value);
    return isNaN(parsed) ? fallback : parsed;
  }

  function applyTypography() {
    var root = document.documentElement;
    root.style.setProperty('--er-font-size', (config.fontSize || 20) + 'px');
    root.style.setProperty('--er-line-height', String(config.lineHeight || 1.8));
    root.style.setProperty('--er-margin', String(config.margin || 0.08));
    root.style.setProperty('--er-gap', state.gap + 'px');
    root.setAttribute('data-theme', config.theme || 'paper');
    root.setAttribute('data-font', config.fontFamily || 'serif');
  }

  function measureFrame() {
    // Measure the outer frame, not the already padded viewport: feeding the
    // viewport width back into the margin makes the reading column oscillate
    // between two widths on every re-layout (and the page count flicker).
    var width = frame.clientWidth;
    var height = frame.clientHeight;
    var margin = config.margin || 0.08;
    var padX = Math.max(20, Math.round(width * margin));
    var padY = Math.max(16, Math.round(height * 0.055));
    frame.style.padding = padY + 'px ' + padX + 'px';
    return { width: viewport.clientWidth, height: viewport.clientHeight };
  }

  function pickColumns(width) {
    if (state.mode !== 'paged') {
      return 1;
    }
    if (config.columns === 'two') {
      return width >= 620 ? 2 : 1;
    }
    if (config.columns === 'one') {
      return 1;
    }
    return width >= 760 ? 2 : 1;
  }

  function buildTextMap() {
    state.charMap = [];
    state.nodeStarts = new Map();
    var total = 0;
    var walker = document.createTreeWalker(paged, NodeFilter.SHOW_TEXT, null);
    var node = walker.nextNode();
    while (node) {
      var text = node.nodeValue || '';
      if (text.length > 0) {
        var entry = { node: node, start: total, length: text.length, index: state.charMap.length };
        state.charMap.push(entry);
        state.nodeStarts.set(node, total);
        total += text.length;
      }
      node = walker.nextNode();
    }
    state.totalChars = total;
    state.layoutVersion += 1;
  }

  // Reads only a tiny window around the requested offset instead of keeping
  // a full duplicate of the entire book string in memory.
  function textWindowAt(offset, maxLength) {
    if (state.totalChars <= 0 || maxLength <= 0) {
      return '';
    }
    var safeOffset = clamp(offset, 0, Math.max(0, state.totalChars - 1));
    var entry = entryFor(safeOffset);
    if (!entry) {
      return '';
    }
    var out = '';
    for (var i = entry.index; i < state.charMap.length && out.length < maxLength; i++) {
      var item = state.charMap[i];
      var text = item.node.nodeValue || '';
      var from = i === entry.index ? Math.max(0, Math.min(text.length, safeOffset - item.start)) : 0;
      if (from < text.length) {
        out += text.substring(from, Math.min(text.length, from + (maxLength - out.length)));
      }
    }
    return out;
  }

  function pageTopOffset() {
    var rect = viewport.getBoundingClientRect();
    var offset = offsetAtPoint(rect.left + 12, rect.top + 12);
    if (offset < 0 || (offset === 0 && state.page > 0)) {
      offset = Math.floor(state.page / Math.max(1, state.pages) * state.totalChars);
    }
    return offset;
  }

  function topSnippet(offsetOverride) {
    if (state.totalChars <= 0) {
      return '';
    }
    var offset = typeof offsetOverride === 'number' ? offsetOverride : pageTopOffset();
    var snippet = textWindowAt(offset, 64);
    snippet = snippet.replace(/^[\\s\\u3000]+/, '');
    return snippet.substring(0, 12);
  }

  function topSnippetLong(offsetOverride) {
    if (state.totalChars <= 0) {
      return '';
    }
    var offset = typeof offsetOverride === 'number' ? offsetOverride : pageTopOffset();
    return textWindowAt(offset, 80).replace(/\\s+/g, ' ').trim().substring(0, 60);
  }

  function entryFor(offset) {
    var map = state.charMap;
    if (map.length === 0) {
      return null;
    }
    var low = 0;
    var high = map.length - 1;
    while (low <= high) {
      var middle = Math.floor((low + high) / 2);
      var item = map[middle];
      if (offset < item.start) {
        high = middle - 1;
      } else if (offset >= item.start + item.length) {
        low = middle + 1;
      } else {
        return item;
      }
    }
    return map[map.length - 1];
  }

  function offsetAtPoint(x, y) {
    if (!document.caretRangeFromPoint) {
      return -1;
    }
    var range = document.caretRangeFromPoint(x, y);
    if (!range || !range.startContainer || range.startContainer.nodeType !== 3) {
      return -1;
    }
    var node = range.startContainer;
    if (state.nodeStarts && state.nodeStarts.has(node)) {
      return state.nodeStarts.get(node) + range.startOffset;
    }
    return -1;
  }

  function rectForOffset(offset) {
    var entry = entryFor(clamp(offset, 0, Math.max(0, state.totalChars - 1)));
    if (!entry) {
      return null;
    }
    var local = clamp(offset - entry.start, 0, Math.max(0, entry.length - 1));
    var range = document.createRange();
    range.setStart(entry.node, local);
    range.setEnd(entry.node, Math.min(entry.length, local + 1));
    return range.getBoundingClientRect();
  }

  function pageForOffset(offset) {
    if (state.mode !== 'paged') {
      return 0;
    }
    var rect = rectForOffset(offset);
    if (!rect) {
      var ratio = state.totalChars > 0 ? offset / state.totalChars : 0;
      return clamp(Math.round(ratio * Math.max(0, state.pages - 1)), 0, Math.max(0, state.pages - 1));
    }
    var base = paged.getBoundingClientRect();
    var x = rect.left - base.left;
    return clamp(Math.floor(x / Math.max(1, state.step)), 0, Math.max(0, state.pages - 1));
  }

  function textProgressAtPage() {
    if (state.mode !== 'paged') {
      return scrollProgress();
    }
    if (state.totalChars <= 0) {
      return 0;
    }
    var rect = viewport.getBoundingClientRect();
    var offset = offsetAtPoint(rect.left + 12, rect.top + 12);
    if (offset < 0 || (offset === 0 && state.page > 0)) {
      return clamp(state.page / Math.max(1, state.pages), 0, 1);
    }
    return clamp(offset / state.totalChars, 0, 1);
  }

  function setAnchorOffset(offset) {
    state.anchorOffset = clamp(offset, 0, Math.max(0, state.totalChars - 1));
  }

  // The character the reader is actually anchored to. Page starts are only a
  // rough stand-in: after a re-layout the same page can begin a little earlier,
  // so using the page start again on every rotation makes the position creep
  // backwards. Keeping one absolute offset makes rotation and typography
  // changes stable.
  function anchorProgress() {
    if (state.mode === 'paged' && state.anchorOffset >= 0 && state.totalChars > 0) {
      return clamp(state.anchorOffset / state.totalChars, 0, 1);
    }
    var progress = textProgressAtPage();
    if (progress <= 0 && state.page > 0) {
      progress = state.page / Math.max(1, state.pages);
    }
    return progress;
  }

  function applyTransform(animate) {
    paged.style.transition = animate ? 'transform 170ms ease-out' : 'none';
    paged.style.transform = 'translateX(' + (-state.page * state.step) + 'px)';
  }

  function layout(keepPosition) {
    state.navToken += 1;
    if (state.pageCleanup) {
      state.pageCleanup();
      state.pageCleanup = null;
    }
    if (state.mode !== 'paged') {
      layoutScroll(keepPosition);
      return;
    }
    var previousProgress = keepPosition ? anchorProgress() : -1;
    if (keepPosition && previousProgress <= 0 && state.page > 0) {
      previousProgress = state.page / Math.max(1, state.pages);
    }
    // Measurements must happen with the transform settled: a running slide
    // transition would make every page rect look shifted.
    paged.style.transition = 'none';
    paged.style.transform = 'translateX(0)';
    var size = measureFrame();
    if (size.width <= 0 || size.height <= 0) {
      return;
    }
    state.columns = pickColumns(size.width);
    paged.style.columnCount = String(state.columns);
    paged.style.columnGap = state.gap + 'px';
    paged.style.height = size.height + 'px';
    paged.style.width = size.width + 'px';
    paged.scrollWidth;
    buildTextMap();
    state.step = size.width + state.gap;
    var totalWidth = paged.scrollWidth;
    state.pages = Math.max(1, Math.ceil((totalWidth + state.gap) / state.step));
    var target = 0;
    if (previousProgress >= 0) {
      target = pageForOffset(Math.floor(previousProgress * state.totalChars));
    } else {
      target = initialPage();
    }
    state.page = clamp(target, 0, state.pages - 1);
    applyTransform(false);
    if (previousProgress >= 0) {
      setAnchorOffset(Math.floor(previousProgress * state.totalChars));
    } else {
      setAnchorOffset(Math.floor(textProgressAtPage() * state.totalChars));
    }
    post({ type: 'layout', page: state.page + 1, pages: state.pages });
    reportPosition(true);
  }

  function initialPage() {
    if (config.locatorText && config.locatorText.length > 0) {
      var offset = findTextOffset(config.locatorText, config.textProgress || 0);
      if (offset >= 0) {
        return pageForOffset(offset);
      }
    }
    var progress = config.textProgress || 0;
    if (progress <= 0 && config.progress > 0) {
      progress = config.progress;
    }
    if (progress <= 0) {
      return 0;
    }
    return pageForOffset(Math.floor(progress * state.totalChars));
  }

  function findTextOffset(needle, nearProgress) {
    if (!needle || needle.length === 0) {
      return -1;
    }
    var target = nearProgress * state.totalChars;
    var best = -1;
    var bestDistance = Infinity;
    for (var i = 0; i < state.charMap.length; i++) {
      var item = state.charMap[i];
      var text = item.node.nodeValue || '';
      var from = 0;
      while (from < text.length) {
        var index = text.indexOf(needle, from);
        if (index < 0) {
          break;
        }
        var absolute = item.start + index;
        var distance = Math.abs(absolute - target);
        if (distance < bestDistance) {
          best = absolute;
          bestDistance = distance;
        }
        from = index + Math.max(1, needle.length);
      }
    }
    return best;
  }

  function layoutScroll(keepPosition) {
    var previousProgress = keepPosition ? scrollProgress() : -1;
    paged.style.transition = 'none';
    paged.style.transform = 'none';
    paged.style.columnCount = '1';
    paged.style.columnGap = '0px';
    paged.style.height = 'auto';
    paged.style.width = 'auto';
    measureFrame();
    viewport.style.overflowY = 'auto';
    viewport.style.overflowX = 'hidden';
    buildTextMap();
    if (previousProgress >= 0) {
      scrollToOffset(Math.floor(previousProgress * state.totalChars));
      reportPosition(true);
      return;
    }
    var progress = config.textProgress || config.progress || 0;
    if (config.locatorText) {
      var offset = findTextOffset(config.locatorText, progress);
      if (offset >= 0) {
        scrollToOffset(offset);
        reportPosition(true);
        return;
      }
    }
    if (progress > 0) {
      scrollToOffset(Math.floor(progress * state.totalChars));
    }
    reportPosition(true);
  }

  function scrollToOffset(offset) {
    var rect = rectForOffset(offset);
    if (!rect) {
      return;
    }
    var top = viewport.getBoundingClientRect().top;
    viewport.scrollTop += rect.top - top - 8;
  }

  function scrollProgress() {
    if (state.totalChars <= 0) {
      return 0;
    }
    var rect = viewport.getBoundingClientRect();
    var offset = offsetAtPoint(rect.left + 2, rect.top + 2);
    if (offset < 0) {
      var max = Math.max(1, viewport.scrollHeight - viewport.clientHeight);
      return clamp(viewport.scrollTop / max, 0, 1);
    }
    return clamp(offset / state.totalChars, 0, 1);
  }

  function pageInfo() {
    return { page: state.page + 1, pages: state.pages };
  }

  function reportPosition(force) {
    if (state.suppressReport && !force) {
      return;
    }
    var cacheKey = state.layoutVersion + '|' + state.page + '|' + state.mode + '|' +
      Math.round(viewport.scrollTop || 0);
    var cached = state.reportCache;
    if (cached && cached.key === cacheKey) {
      state.lastReported = cached.progress;
      post({
        type: 'position',
        progress: cached.progress,
        page: state.page + 1,
        pages: state.pages,
        mode: state.mode,
        locator: cached.locator,
        snippet: cached.snippet
      });
      return;
    }
    var progress = 0;
    var topOffset = 0;
    if (state.mode === 'paged' && state.totalChars > 0) {
      var rect = viewport.getBoundingClientRect();
      var rawOffset = offsetAtPoint(rect.left + 12, rect.top + 12);
      var invalid = rawOffset < 0 || (rawOffset === 0 && state.page > 0);
      progress = invalid
        ? clamp(state.page / Math.max(1, state.pages), 0, 1)
        : clamp(rawOffset / state.totalChars, 0, 1);
      topOffset = invalid
        ? Math.floor(state.page / Math.max(1, state.pages) * state.totalChars)
        : rawOffset;
    } else {
      progress = textProgressAtPage();
      topOffset = pageTopOffset();
    }
    var info = pageInfo();
    if (!force && Math.abs(progress - state.lastReported) < 0.00002) {
      return;
    }
    var locator = topSnippet(topOffset);
    var snippet = topSnippetLong(topOffset);
    state.reportCache = {
      key: cacheKey,
      progress: progress,
      locator: locator,
      snippet: snippet
    };
    state.lastReported = progress;
    post({
      type: 'position',
      progress: progress,
      page: info.page,
      pages: info.pages,
      mode: state.mode,
      locator: locator,
      snippet: snippet
    });
  }

  function goToPage(page, anchorOffset) {
    if (state.mode !== 'paged') {
      return;
    }
    if (state.pageCleanup) {
      state.pageCleanup();
      state.pageCleanup = null;
    }
    var token = ++state.navToken;
    state.page = clamp(page, 0, state.pages - 1);
    applyTransform(true);
    var explicit = typeof anchorOffset === 'number' && anchorOffset >= 0;
    if (explicit) {
      setAnchorOffset(anchorOffset);
    }
    post({ type: 'layout', page: state.page + 1, pages: state.pages });
    // Read the page's first character once the slide settles: either at the
    // transform transitionend event or via a single fallback timer. Any new
    // page turn cancels the previous pending callback immediately.
    var settled = false;
    var onTransitionEnd = function (event) {
      if (event && event.target && event.target !== paged) {
        return;
      }
      finishTurn();
    };
    var cleanup = function () {
      paged.removeEventListener('transitionend', onTransitionEnd);
      if (state.pageTimer) {
        clearTimeout(state.pageTimer);
        state.pageTimer = 0;
      }
    };
    var finishTurn = function () {
      if (settled || token !== state.navToken) {
        return;
      }
      settled = true;
      cleanup();
      state.pageCleanup = null;
      if (!explicit) {
        setAnchorOffset(Math.floor(textProgressAtPage() * state.totalChars));
      }
      reportPosition(true);
    };
    state.pageCleanup = cleanup;
    paged.addEventListener('transitionend', onTransitionEnd);
    state.pageTimer = setTimeout(finishTurn, 185);
  }

  function nextPage() {
    if (state.mode !== 'paged') {
      viewport.scrollTop += viewport.clientHeight * 0.9;
      return;
    }
    if (state.page < state.pages - 1) {
      goToPage(state.page + 1);
    }
  }

  function previousPage() {
    if (state.mode !== 'paged') {
      viewport.scrollTop -= viewport.clientHeight * 0.9;
      return;
    }
    if (state.page > 0) {
      goToPage(state.page - 1);
    }
  }

  function goToAnchor(anchorId, locatorText, progress) {
    var offset = -1;
    if (locatorText && locatorText.length > 0) {
      offset = findTextOffset(locatorText, progress || 0);
    }
    if (offset < 0 && anchorId) {
      var element = document.getElementById(anchorId);
      if (element) {
        var range = document.createRange();
        range.setStartBefore(element);
        range.setEndBefore(element);
        var rect = range.getBoundingClientRect();
        if (state.mode === 'paged') {
          var base = paged.getBoundingClientRect();
          var page = clamp(Math.floor((rect.left - base.left) / Math.max(1, state.step)), 0, state.pages - 1);
          goToPage(page);
          return;
        }
        element.scrollIntoView({ block: 'start' });
        reportPosition(true);
        return;
      }
    }
    if (offset < 0 && progress > 0) {
      offset = Math.floor(progress * state.totalChars);
    }
    if (offset < 0) {
      return;
    }
    if (state.mode === 'paged') {
      goToPage(pageForOffset(offset), offset);
    } else {
      scrollToOffset(offset);
      reportPosition(true);
    }
  }

  function clearMarks() {
    var marks = paged.querySelectorAll('mark.er-find');
    for (var i = marks.length - 1; i >= 0; i--) {
      var mark = marks[i];
      var parent = mark.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
        parent.normalize();
      }
    }
    state.marks = [];
    state.markIndex = -1;
    // normalize() merges and replaces text nodes, so every node reference in
    // charMap is stale after this point. Rebuild it here, otherwise closing
    // search leaves progress/snippets reading a detached text map.
    buildTextMap();
  }

  function find(query) {
    clearMarks();
    if (!query || query.length === 0) {
      post({ type: 'search', count: 0, index: -1 });
      return;
    }
    var lowered = query.toLowerCase();
    var nodes = [];
    for (var i = 0; i < state.charMap.length; i++) {
      nodes.push(state.charMap[i]);
    }
    var found = 0;
    for (var n = 0; n < nodes.length && found < 300; n++) {
      var node = nodes[n].node;
      var text = node.nodeValue || '';
      var loweredText = text.toLowerCase();
      var index = loweredText.indexOf(lowered);
      if (index < 0) {
        continue;
      }
      var fragment = document.createDocumentFragment();
      var cursor = 0;
      while (index >= 0 && found < 300) {
        if (index > cursor) {
          fragment.appendChild(document.createTextNode(text.substring(cursor, index)));
        }
        var mark = document.createElement('mark');
        mark.className = 'er-find';
        mark.appendChild(document.createTextNode(text.substring(index, index + query.length)));
        fragment.appendChild(mark);
        found += 1;
        cursor = index + query.length;
        index = loweredText.indexOf(lowered, cursor);
      }
      if (cursor < text.length) {
        fragment.appendChild(document.createTextNode(text.substring(cursor)));
      }
      if (node.parentNode) {
        node.parentNode.replaceChild(fragment, node);
      }
    }
    state.marks = Array.prototype.slice.call(paged.querySelectorAll('mark.er-find'));
    if (state.marks.length === 0) {
      post({ type: 'search', count: 0, index: -1 });
      return;
    }
    buildTextMap();
    jumpToMark(0);
    post({ type: 'search', count: state.marks.length, index: 1 });
  }

  function offsetForNode(node, localOffset) {
    if (state.nodeStarts && state.nodeStarts.has(node)) {
      return state.nodeStarts.get(node) + localOffset;
    }
    return -1;
  }

  function jumpToMark(index) {
    if (state.marks.length === 0) {
      return;
    }
    state.markIndex = ((index % state.marks.length) + state.marks.length) % state.marks.length;
    for (var i = 0; i < state.marks.length; i++) {
      if (i === state.markIndex) {
        state.marks[i].classList.add('er-find-current');
      } else {
        state.marks[i].classList.remove('er-find-current');
      }
    }
    var mark = state.marks[state.markIndex];
    var textNode = mark.firstChild;
    if (!textNode) {
      return;
    }
    var offset = offsetForNode(textNode, 0);
    if (offset < 0) {
      return;
    }
    if (state.mode === 'paged') {
      goToPage(pageForOffset(offset), offset);
    } else {
      scrollToOffset(offset);
      reportPosition(true);
    }
  }

  function findNext() {
    if (state.marks.length === 0) {
      return;
    }
    jumpToMark(state.markIndex + 1);
    post({ type: 'search', count: state.marks.length, index: state.markIndex + 1 });
  }

  function findPrevious() {
    if (state.marks.length === 0) {
      return;
    }
    jumpToMark(state.markIndex - 1);
    post({ type: 'search', count: state.marks.length, index: state.markIndex + 1 });
  }

  function selectionText() {
    var selection = window.getSelection();
    return selection ? String(selection.toString() || '') : '';
  }

  function clearSelection() {
    var selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
    }
  }

  function onKey(event) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey) {
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
      nextPage();
      event.preventDefault();
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      previousPage();
      event.preventDefault();
    } else if (event.key === 'Home') {
      goToPage(0);
      event.preventDefault();
    } else if (event.key === 'End') {
      goToPage(state.pages - 1);
      event.preventDefault();
    }
  }

  function bindTouch() {
    paged.addEventListener('click', function (event) {
      var target = event.target;
      var anchor = target && target.closest ? target.closest('a') : null;
      if (anchor) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    viewport.addEventListener('touchstart', function (event) {
      if (event.touches.length !== 1) {
        return;
      }
      state.touchX = event.touches[0].clientX;
      state.touchY = event.touches[0].clientY;
      state.touchTime = Date.now();
    }, { passive: true });
    viewport.addEventListener('touchend', function (event) {
      if (event.changedTouches.length !== 1) {
        return;
      }
      var target = event.target;
      if (target && target.closest && target.closest('a')) {
        return;
      }
      var dx = event.changedTouches[0].clientX - state.touchX;
      var dy = event.changedTouches[0].clientY - state.touchY;
      var elapsed = Date.now() - state.touchTime;
      var selection = selectionText();
      if (selection.length > 0) {
        return;
      }
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) {
          nextPage();
        } else {
          previousPage();
        }
        return;
      }
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && elapsed < 350) {
        var width = viewport.clientWidth;
        var x = event.changedTouches[0].clientX - viewport.getBoundingClientRect().left;
        if (x < width * 0.3) {
          previousPage();
        } else if (x > width * 0.7) {
          nextPage();
        }
      }
    }, { passive: true });
    viewport.addEventListener('scroll', function () {
      if (state.mode !== 'scroll') {
        return;
      }
      clearTimeout(state.scrollTimer);
      state.scrollTimer = setTimeout(function () {
        reportPosition(false);
      }, 450);
    }, { passive: true });
    viewport.addEventListener('wheel', function (event) {
      if (state.mode !== 'paged') {
        return;
      }
      var now = Date.now();
      if (now - state.wheelTime < 320) {
        return;
      }
      var delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (Math.abs(delta) < 8) {
        return;
      }
      state.wheelTime = now;
      event.preventDefault();
      if (delta > 0) {
        nextPage();
      } else {
        previousPage();
      }
    }, { passive: false });
  }

  function setMode(mode, columns) {
    var progress = anchorProgress();
    state.mode = mode;
    if (columns) {
      config.columns = columns;
    }
    if (mode === 'scroll') {
      frame.style.overflow = 'visible';
      viewport.style.overflow = 'auto';
      viewport.style.overflowX = 'hidden';
      viewport.style.height = '100%';
      layoutScroll();
      var scrollOffset = Math.floor(progress * state.totalChars);
      scrollToOffset(scrollOffset);
      setAnchorOffset(scrollOffset);
      reportPosition(true);
    } else {
      frame.style.overflow = 'hidden';
      viewport.style.overflow = 'hidden';
      viewport.style.overflowY = 'hidden';
      viewport.scrollTop = 0;
      layout(false);
      var offset = Math.floor(progress * state.totalChars);
      goToPage(pageForOffset(offset), offset);
      setAnchorOffset(offset);
    }
    post({ type: 'mode', mode: mode });
  }

  function setTypography(fontSize, lineHeight, margin, theme, fontFamily) {
    var progress = anchorProgress();
    config.fontSize = fontSize;
    config.lineHeight = lineHeight;
    config.margin = margin;
    config.theme = theme;
    config.fontFamily = fontFamily;
    applyTypography();
    var offset = Math.floor(progress * state.totalChars);
    if (state.mode === 'paged') {
      layout(false);
      goToPage(pageForOffset(offset), offset);
    } else {
      layoutScroll();
      scrollToOffset(offset);
    }
    setAnchorOffset(offset);
    reportPosition(true);
  }

  function setColumns(value) {
    var progress = anchorProgress();
    config.columns = value;
    var offset = Math.floor(progress * state.totalChars);
    if (state.mode === 'paged') {
      layout(false);
      goToPage(pageForOffset(offset), offset);
    }
    setAnchorOffset(offset);
    reportPosition(true);
  }

  function goToProgress(progress) {
    if (state.totalChars <= 0) {
      return;
    }
    var offset = Math.floor(clamp(progress, 0, 1) * state.totalChars);
    if (state.mode === 'paged') {
      goToPage(pageForOffset(offset), offset);
    } else {
      scrollToOffset(offset);
      reportPosition(true);
    }
    setAnchorOffset(offset);
  }

  function setup() {
    frame = document.getElementById('er-frame');
    viewport = document.getElementById('er-viewport');
    paged = document.getElementById('er-paged');
    if (!frame || !viewport || !paged) {
      return;
    }
    applyTypography();
    bindTouch();
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', debounce(function () {
      layout(true);
    }, 220));
    if (state.mode === 'scroll') {
      viewport.style.overflowY = 'auto';
      layoutScroll();
    } else {
      layout(false);
    }
    // The first layout can run before the CJK font is ready, which slightly
    // changes the line metrics. Re-flow once metrics settle so the page count
    // shown on screen is the final one. The 450ms fallback only runs if
    // fonts.ready has not settled yet, avoiding a third full-book layout.
    var fontsSettled = false;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (fontsSettled) {
          return;
        }
        fontsSettled = true;
        layout(true);
      });
      setTimeout(function () {
        if (fontsSettled) {
          return;
        }
        fontsSettled = true;
        layout(true);
      }, 450);
    } else {
      setTimeout(function () {
        layout(true);
      }, 120);
    }
    post({ type: 'ready' });
    reportPosition(true);
  }

  window.easyreadPager = {
    nextPage: nextPage,
    previousPage: previousPage,
    goToPage: goToPage,
    goToAnchor: goToAnchor,
    setMode: setMode,
    setTypography: setTypography,
    setColumns: setColumns,
    goToProgress: goToProgress,
    find: find,
    findNext: findNext,
    findPrevious: findPrevious,
    clearMarks: clearMarks,
    selectionText: selectionText,
    clearSelection: clearSelection,
    currentSnippet: topSnippetLong,
    pageInfo: pageInfo,
    capture: function () {
      return { progress: textProgressAtPage(), page: state.page + 1, pages: state.pages };
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
`;

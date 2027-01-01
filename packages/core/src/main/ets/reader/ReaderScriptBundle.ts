/**
 * The reader script shared by the HarmonyOS and the Android WebView reader.
 *
 * Both apps render a book into a WebView and inject one JavaScript program
 * that turns the rendered HTML into a paged or scrolling reader. The two
 * copies of that program used to drift apart: a fix on one platform never
 * reached the other. This module holds the single implementation both
 * platforms run.
 *
 * The script itself is plain JavaScript that touches the DOM at runtime; this
 * file only builds its source text. The few genuine platform differences are
 * expressed as options (bridge object name, chapter windows, tap behaviour,
 * page turn animation), so the behaviour that matters - locating a passage,
 * restoring a position, reporting progress - is identical on both platforms.
 */

/** Platform switches for the shared reader script. */
export interface ReaderScriptOptions {
  /** Name of the bridge object the host exposes on window (postMessage/getConfig). */
  bridgeObject: string;
  /** Name of the pager object the script installs on window. */
  pagerObject: string;
  /** True when the host serves the book in chapter sized windows. */
  windowing: boolean;
  /** True when the host can push a live configuration through getConfig. */
  liveConfig: boolean;
  /** True when a tap turns the page instead of toggling the reader chrome. */
  tapTurnsPage: boolean;
  /** True when a page turn slides instead of cutting instantly. */
  animatePageTurn: boolean;
  /** True when the reading frame reserves room for an overlaid toolbar. */
  reserveChromeInset: boolean;
}

/** Options used when a platform does not need anything special. */
export const DEFAULT_READER_SCRIPT_OPTIONS: ReaderScriptOptions = {
  bridgeObject: 'easyread',
  pagerObject: 'easyreadPager',
  windowing: false,
  liveConfig: false,
  tapTurnsPage: false,
  animatePageTurn: false,
  reserveChromeInset: false
};

const OPTIONS_PLACEHOLDER: string = '__READER_OPTIONS__';

/**
 * The reader program. It runs inside the book page: it measures the rendered
 * text, lays it out in columns (paged mode) or lets it flow (scroll mode),
 * and reports the reading position back to the host.
 */
const READER_SCRIPT_SOURCE: string = `
(function () {
  var OPT = __READER_OPTIONS__;
  // One checkpoint every N collapsed characters of the whitespace-insensitive
  // text. 64 keeps the replay of a hit short without spending a number per
  // character of the book.
  var NORMALIZED_CHECKPOINT = 64;
  // The characters that are dropped from the collapsed text. The set is the
  // one the reader has always used, so the collapsed text does not change.
  var COLLAPSED_SPACE = /[ \\t\\n\\r\\u3000\\u00a0\\u200b\\ufeff]/g;
  var config = window.__EASYREAD__ || {};
  var state = {
    mode: config.mode || 'paged',
    columns: config.columns || 1,
    page: 0,
    pages: 1,
    step: 0,
    gap: 28,
    charMap: [],
    nodeMap: new Map(),
    totalChars: 0,
    normFlat: null,
    pageStarts: null,
    layoutVersion: 0,
    reportCache: null,
    navToken: 0,
    pageTimer: 0,
    pageCleanup: null,
    anchorOffset: -1,
    marks: [],
    markIndex: -1,
    suppressReport: false,
    scrollTimer: 0,
    wheelTime: 0,
    lastReported: -1,
    windowRequested: false,
    touchX: 0,
    touchY: 0,
    touchTime: 0,
    viewWidth: 0,
    viewHeight: 0,
    booted: false,
    scrollSettle: 0,
    lastScrollTop: 0
  };
  var frame = null;
  var viewport = null;
  var paged = null;

  function post(payload) {
    try {
      var bridge = window[OPT.bridgeObject];
      if (bridge && bridge.postMessage) {
        bridge.postMessage(JSON.stringify(payload));
      }
    } catch (error) {
    }
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function now() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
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
    if (OPT.reserveChromeInset) {
      // The top toolbar and the progress bar are overlays. Their height is
      // reserved inside the page so toggling them never resizes the WebView
      // (which used to leave a half-cut page behind).
      var padTop = Math.max(58, Math.round(height * 0.07));
      var padBottom = Math.max(48, Math.round(height * 0.06));
      frame.style.padding = padTop + 'px ' + padX + 'px ' + padBottom + 'px';
    } else {
      var padY = Math.max(16, Math.round(height * 0.055));
      frame.style.padding = padY + 'px ' + padX + 'px';
    }
    // Text is typeset into the size after padding, so that is the size to
    // remember: recording the pre-padding size made the self-inflicted change
    // look like a window resize and forced a second full typeset right after
    // the first one.
    state.viewWidth = viewport.clientWidth;
    state.viewHeight = viewport.clientHeight;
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
    var previous = state.charMap;
    state.charMap = [];
    state.nodeMap = new Map();
    var total = 0;
    var walker = document.createTreeWalker(paged, NodeFilter.SHOW_TEXT, null);
    var node = walker.nextNode();
    while (node) {
      var text = node.nodeValue || '';
      if (text.length > 0) {
        var entry = { node: node, start: total, length: text.length, index: state.charMap.length };
        state.charMap.push(entry);
        state.nodeMap.set(node, entry);
        total += text.length;
      }
      node = walker.nextNode();
    }
    state.totalChars = total;
    state.pageStarts = null;
    // The collapsed text only depends on the rendered characters, not on the
    // layout. Keeping it across re-layouts (font size, rotation, column
    // change) turns every re-layout into a cheap map rebuild instead of a
    // full re-scan of the book; it is dropped when the text itself changed.
    if (!sameTextNodes(previous, state.charMap)) {
      state.normFlat = null;
    }
    state.layoutVersion += 1;
  }

  /**
   * True when two text maps describe the same characters: the same text
   * nodes, in the same order, with the same lengths and the same first and
   * last character. Comparing the nodes themselves is enough for the reader,
   * because the host replaces the book content with fresh nodes instead of
   * rewriting the characters of the existing ones.
   */
  function sameTextNodes(previous, current) {
    if (previous.length !== current.length) {
      return false;
    }
    for (var i = 0; i < current.length; i++) {
      var before = previous[i];
      var after = current[i];
      if (before.node !== after.node || before.length !== after.length) {
        return false;
      }
      var beforeText = before.node.nodeValue || '';
      var afterText = after.node.nodeValue || '';
      if (beforeText.charCodeAt(0) !== afterText.charCodeAt(0) ||
        beforeText.charCodeAt(beforeText.length - 1) !== afterText.charCodeAt(afterText.length - 1)) {
        return false;
      }
    }
    return true;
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
    var entry = state.nodeMap.get(range.startContainer);
    if (entry) {
      return entry.start + range.startOffset;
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

  /** Column that a character is laid out in, -1 when it cannot be measured. */
  function columnAtOffset(offset) {
    var rect = rectForOffset(offset);
    if (!rect) {
      return -1;
    }
    var base = paged.getBoundingClientRect();
    var x = rect.left - base.left;
    if (x < -state.step / 2) {
      return -1;
    }
    return Math.floor((x + 1) / Math.max(1, state.step));
  }

  /**
   * Finds the first character of a page by binary search: a character's
   * column never decreases with its offset, so the search is exact and does
   * not depend on caret hit-testing. Results are cached per layout because
   * the reported progress must stay stable across page turns.
   */
  function pageStartOffset(page) {
    if (state.mode !== 'paged' || state.totalChars <= 0 || state.pages <= 0) {
      return -1;
    }
    var index = clamp(page, 0, state.pages - 1);
    if (index === 0) {
      return 0;
    }
    if (state.pageStarts === null) {
      state.pageStarts = {};
    }
    var cached = state.pageStarts[index];
    if (typeof cached === 'number' && cached >= 0) {
      return cached;
    }
    var found = -1;
    var a = 0;
    var b = state.totalChars - 1;
    while (a <= b) {
      var middle = Math.floor((a + b) / 2);
      var column = columnAtOffset(middle);
      if (column < 0) {
        a = middle + 1;
        continue;
      }
      if (column >= index) {
        found = middle;
        b = middle - 1;
      } else {
        a = middle + 1;
      }
    }
    if (found < 0) {
      return -1;
    }
    state.pageStarts[index] = found;
    return found;
  }

  /**
   * The character the reader is actually anchored to. The caret in the top
   * left corner is fragile: the first line is indented, whitespace-only nodes
   * have degenerate rects and the caret can snap into the previous column.
   * The exact page start bounds the sample instead of replacing it, so a
   * snapped caret can never report a position outside the visible page.
   */
  function currentOffset() {
    if (state.totalChars <= 0) {
      return 0;
    }
    var rect = viewport.getBoundingClientRect();
    if (state.mode === 'paged') {
      var start = pageStartOffset(state.page);
      var end = -1;
      if (state.page + 1 <= state.pages - 1) {
        end = pageStartOffset(state.page + 1);
      }
      var offset = offsetAtPoint(rect.left + 12, rect.top + 12);
      if (start >= 0 && offset >= 0 && offset < start) {
        offset = start;
      }
      if (end > 0 && offset >= end) {
        offset = end - 1;
      }
      if (offset < 0) {
        if (start >= 0) {
          offset = start;
        } else {
          offset = Math.floor(state.page / Math.max(1, state.pages) * state.totalChars);
        }
      }
      return clamp(offset, 0, Math.max(0, state.totalChars - 1));
    }
    var scrollOffset = offsetAtPoint(rect.left + 2, rect.top + 2);
    if (scrollOffset < 0) {
      var max = Math.max(1, viewport.scrollHeight - viewport.clientHeight);
      return Math.floor(clamp(viewport.scrollTop / max, 0, 1) * state.totalChars);
    }
    return clamp(scrollOffset, 0, Math.max(0, state.totalChars - 1));
  }

  function textProgressAtPage() {
    if (state.totalChars <= 0) {
      return 0;
    }
    return clamp(currentOffset() / state.totalChars, 0, 1);
  }

  function scrollProgress() {
    if (state.totalChars <= 0) {
      return 0;
    }
    return clamp(currentOffset() / state.totalChars, 0, 1);
  }

  /**
   * Whitespace-insensitive view of the text. Snippets are stored with their
   * whitespace collapsed, and markup inserts newlines and indentation
   * between text nodes, so a literal search for a saved snippet very often
   * finds nothing and the reader falls back to an approximate page. The
   * normalized text is built on demand so a whole book in the DOM does not
   * need a second copy of itself.
   *
   * The mapping back to the rendered text is a sparse checkpoint table: one
   * entry every 64 collapsed characters instead of one offset per character.
   * A million character book costs ~16k checkpoints instead of a million
   * numbers, and a hit is resolved by a binary search plus a replay of at
   * most 64 collapsed characters.
   */
  function normalizedFlat() {
    if (state.normFlat !== null) {
      return state.normFlat;
    }
    var pieces = [];
    var nodes = [];
    var starts = [];
    var checkpoints = [];
    var globals = [];
    var collapsed = 0;
    var total = 0;
    var walker = document.createTreeWalker(paged, NodeFilter.SHOW_TEXT, null);
    var node = walker.nextNode();
    while (node) {
      var text = node.nodeValue || '';
      if (text.length > 0) {
        nodes.push(node);
        starts.push(total);
        for (var i = 0; i < text.length; i++) {
          var code = text.charCodeAt(i);
          if (isCollapsedSpace(code)) {
            continue;
          }
          if (collapsed % NORMALIZED_CHECKPOINT === 0) {
            checkpoints.push(collapsed);
            globals.push(total + i);
          }
          collapsed += 1;
        }
        // One piece per text node: appending every single character would
        // build a rope of a million little strings.
        var piece = text.replace(COLLAPSED_SPACE, '');
        if (piece.length > 0) {
          pieces.push(piece);
        }
      }
      total += text.length;
      node = walker.nextNode();
    }
    state.normFlat = {
      text: pieces.join(''),
      nodes: nodes,
      starts: starts,
      checkpoints: checkpoints,
      globals: globals
    };
    return state.normFlat;
  }

  /** The characters that are dropped from the collapsed text. */
  function isCollapsedSpace(code) {
    return code === 32 || code === 9 || code === 10 || code === 13 ||
      code === 0x3000 || code === 0xa0 || code === 0x200b || code === 0xfeff;
  }

  /**
   * Maps a position in the collapsed text back to the position in the
   * rendered text. The nearest checkpoint at or before the target is found by
   * binary search, then the collapsed characters after it are replayed until
   * the target is reached.
   */
  function normalizedOffsetAt(norm, target) {
    var checkpoints = norm.checkpoints;
    if (checkpoints.length === 0 || target < 0) {
      return -1;
    }
    var low = 0;
    var high = checkpoints.length - 1;
    while (low < high) {
      var middle = Math.floor((low + high + 1) / 2);
      if (checkpoints[middle] <= target) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    var needed = target - checkpoints[low];
    var global = norm.globals[low];
    if (needed === 0) {
      return global;
    }
    var nodeIndex = normalizedNodeAt(norm, global);
    if (nodeIndex < 0) {
      return -1;
    }
    for (var n = nodeIndex; n < norm.nodes.length && needed > 0; n++) {
      var text = norm.nodes[n].nodeValue || '';
      var from = n === nodeIndex ? global - norm.starts[n] + 1 : 0;
      for (var i = from; i < text.length; i++) {
        if (isCollapsedSpace(text.charCodeAt(i))) {
          continue;
        }
        needed -= 1;
        if (needed === 0) {
          return norm.starts[n] + i;
        }
      }
    }
    return -1;
  }

  /** The text node that holds the given position in the rendered text. */
  function normalizedNodeAt(norm, global) {
    var starts = norm.starts;
    var low = 0;
    var high = starts.length - 1;
    while (low < high) {
      var middle = Math.floor((low + high + 1) / 2);
      if (starts[middle] <= global) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return starts.length > 0 ? low : -1;
  }

  /**
   * The occurrence of the needle that lies closest to the expected position.
   * The search runs outwards from that position instead of over the whole
   * book, so a passage near the saved progress is found without scanning the
   * entire text three times.
   */
  function nearestOccurrence(haystack, needle, expected) {
    if (haystack.length === 0 || needle.length === 0 || isNaN(expected)) {
      return -1;
    }
    var before = haystack.lastIndexOf(needle, Math.floor(expected));
    var after = haystack.indexOf(needle, Math.ceil(expected));
    if (before < 0) {
      return after;
    }
    if (after < 0) {
      return before;
    }
    // A tie keeps the earlier occurrence, exactly like the forward scan did.
    if (after - expected < expected - before) {
      return after;
    }
    return before;
  }

  function findTextOffset(needle, nearProgress) {
    if (!needle || needle.length === 0 || state.totalChars <= 0) {
      return -1;
    }
    var norm = normalizedFlat();
    if (norm.text.length === 0) {
      return -1;
    }
    var expected = clamp(nearProgress, 0, 1) * norm.text.length;
    var cleaned = needle.replace(/[\\s\\u3000\\u00a0\\u200b\\ufeff]/g, '');
    if (cleaned.length === 0) {
      return -1;
    }
    // Try the whole snippet first, then shorter prefixes. A snippet that was
    // cut mid-character or that runs into the next window still restores the
    // right page through its first characters.
    var candidates = [cleaned];
    if (cleaned.length > 24) {
      candidates.push(cleaned.substring(0, 24));
    }
    if (cleaned.length > 12) {
      candidates.push(cleaned.substring(0, 12));
    }
    for (var c = 0; c < candidates.length; c++) {
      var candidate = candidates[c];
      var hit = nearestOccurrence(norm.text, candidate, expected);
      if (hit >= 0) {
        return normalizedOffsetAt(norm, hit);
      }
    }
    return -1;
  }

  /**
   * A locator only refines the saved progress; it must not override it. An
   * older build could store a passage from elsewhere in the window (for
   * example the window's opening lines) together with the current page's
   * progress. Trusting that passage blindly would jump dozens of pages away,
   * so a hit far from the progress-implied offset is treated as a miss.
   */
  function locatorUsable(offset, localProgress) {
    if (state.totalChars <= 0) {
      return true;
    }
    var expected = clamp(localProgress, 0, 1) * state.totalChars;
    var tolerance = Math.max(600, state.totalChars * 0.06);
    var delta = Math.abs(offset - expected);
    if (delta <= tolerance) {
      return true;
    }
    post({ type: 'diag', message: 'locator ignored: off by ' + Math.round(delta) +
      ' chars (offset=' + offset + ' expected=' + Math.round(expected) + ')' });
    return false;
  }

  /*
   * A long book is delivered as a chapter-aligned window. Every position the
   * page reports to the host is a whole-book fraction; internally the page
   * keeps working with fractions of its own window so page turns stay local.
   */
  function windowBase() {
    if (!OPT.windowing) {
      return 0;
    }
    return typeof config.windowBase === 'number' ? config.windowBase : 0;
  }

  function windowSpan() {
    if (!OPT.windowing) {
      return 1;
    }
    var span = typeof config.windowSpan === 'number' ? config.windowSpan : 1;
    return span > 0.000001 ? span : 1;
  }

  function globalProgressOf(local) {
    return clamp(windowBase() + local * windowSpan(), 0, 1);
  }

  function globalProgress() {
    return globalProgressOf(textProgressAtPage());
  }

  function localProgressOf(global) {
    return clamp((global - windowBase()) / windowSpan(), 0, 1);
  }

  function initialLocalProgress() {
    var progress = typeof config.textProgress === 'number' ? config.textProgress : 0;
    if (progress <= 0 && typeof config.progress === 'number' && config.progress > 0) {
      progress = config.progress;
    }
    return localProgressOf(progress);
  }

  function hasNextWindow() {
    return OPT.windowing && windowBase() + windowSpan() < 0.999999;
  }

  function hasPreviousWindow() {
    return OPT.windowing && windowBase() > 0.000001;
  }

  function requestWindow(direction) {
    if (!OPT.windowing || state.windowRequested) {
      return;
    }
    state.windowRequested = true;
    var progress = direction === 'next'
      ? Math.min(1, windowBase() + windowSpan())
      : Math.max(0, windowBase() - 0.000001);
    post({ type: 'diag', message: 'request window ' + direction + ' scrollTop=' +
      Math.round(viewport.scrollTop) + ' max=' +
      Math.round(viewport.scrollHeight - viewport.clientHeight) });
    post({ type: 'window', direction: direction, progress: progress });
  }

  function requestWindowAt(progress) {
    if (!OPT.windowing || state.windowRequested) {
      return;
    }
    state.windowRequested = true;
    post({ type: 'window', direction: 'start', progress: clamp(progress, 0, 1) });
  }

  function setAnchorOffset(offset) {
    state.anchorOffset = clamp(offset, 0, Math.max(0, state.totalChars - 1));
  }

  /*
   * The character the reader is actually anchored to. Page starts are only a
   * rough stand-in: after a re-layout the same page can begin a little
   * earlier, so using the page start again on every rotation makes the
   * position creep backwards. Keeping one absolute offset makes rotation and
   * typography changes stable.
   */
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

  function anchorOffsetOrCurrent() {
    if (state.anchorOffset >= 0 && state.totalChars > 0) {
      return clamp(state.anchorOffset, 0, Math.max(0, state.totalChars - 1));
    }
    return currentOffset();
  }

  function applyTransform(animate) {
    paged.style.transition = (animate && OPT.animatePageTurn) ? 'transform 170ms ease-out' : 'none';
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
    var startedAt = now();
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
    var laidOutAt = now();
    buildTextMap();
    var mappedAt = now();
    state.step = size.width + state.gap;
    var totalWidth = paged.scrollWidth;
    state.pages = Math.max(1, Math.ceil((totalWidth + state.gap) / state.step));
    post({ type: 'diag', message: 'layout ' + size.width + 'x' + size.height + ' pages=' + state.pages +
      ' chars=' + state.totalChars + ' width=' + totalWidth + ' cols=' + state.columns +
      ' base=' + windowBase() + ' span=' + windowSpan() +
      ' format=' + Math.round(laidOutAt - startedAt) + ' map=' + Math.round(mappedAt - laidOutAt) +
      ' took=' + Math.round(now() - startedAt) + 'ms at ' + Math.round(now()) + 'ms' });
    var target = 0;
    if (previousProgress >= 0) {
      // Round instead of floor: the saved progress was produced by dividing an
      // exact character offset by totalChars, so flooring can land on the last
      // character of the previous page and reopen one page early.
      target = pageForOffset(Math.round(previousProgress * state.totalChars));
    } else {
      target = initialPage();
    }
    state.page = clamp(target, 0, state.pages - 1);
    applyTransform(false);
    if (previousProgress >= 0) {
      setAnchorOffset(Math.round(previousProgress * state.totalChars));
    } else {
      setAnchorOffset(currentOffset());
    }
    post({ type: 'layout', page: state.page + 1, pages: state.pages });
    reportPosition(true);
  }

  function initialPage() {
    var localTarget = initialLocalProgress();
    if (config.locatorText && config.locatorText.length > 0) {
      var offset = findTextOffset(config.locatorText, localTarget);
      if (offset >= 0 && locatorUsable(offset, localTarget)) {
        return pageForOffset(offset);
      }
    }
    if (localTarget <= 0) {
      return 0;
    }
    return pageForOffset(Math.round(localTarget * state.totalChars));
  }

  function layoutScroll(keepPosition) {
    var startedAt = now();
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
    var finish = function () {
      // Arm the guard after the programmatic scrolls below: a re-layout can
      // take longer than the guard itself, and scroll events from restoring
      // the position must not be mistaken for the reader reaching an edge.
      state.scrollSettle = Date.now() + 700;
      post({ type: 'diag', message: 'layoutScroll chars=' + state.totalChars +
        ' height=' + viewport.scrollHeight + ' base=' + windowBase() +
        ' span=' + windowSpan() + ' took=' +
        Math.round(now() - startedAt) + 'ms' });
      reportPosition(true);
    };
    if (previousProgress >= 0) {
      scrollToOffset(Math.floor(previousProgress * state.totalChars));
      finish();
      return;
    }
    var localTarget = initialLocalProgress();
    if (config.locatorText && config.locatorText.length > 0) {
      var offset = findTextOffset(config.locatorText, localTarget);
      if (offset >= 0 && locatorUsable(offset, localTarget)) {
        scrollToOffset(offset);
        finish();
        return;
      }
    }
    if (localTarget > 0) {
      scrollToOffset(Math.floor(localTarget * state.totalChars));
    }
    finish();
  }

  function scrollToOffset(offset) {
    var rect = rectForOffset(offset);
    if (!rect) {
      return;
    }
    var top = viewport.getBoundingClientRect().top;
    viewport.scrollTop += rect.top - top - 8;
  }

  function pageInfo() {
    return { page: state.page + 1, pages: state.pages };
  }

  function topSnippet(offset) {
    if (state.totalChars <= 0) {
      return '';
    }
    var at = typeof offset === 'number' ? offset : currentOffset();
    var snippet = textWindowAt(at, 64);
    snippet = snippet.replace(/^[\\s\\u3000]+/, '');
    return snippet.substring(0, 12);
  }

  function topSnippetLong(offset) {
    if (state.totalChars <= 0) {
      return '';
    }
    var at = typeof offset === 'number' ? offset : currentOffset();
    return textWindowAt(at, 80).replace(/\\s+/g, ' ').trim().substring(0, 60);
  }

  function postPosition(local, locator, snippet) {
    post({
      type: 'position',
      progress: globalProgressOf(local),
      page: state.page + 1,
      pages: state.pages,
      mode: state.mode,
      locator: locator,
      snippet: snippet
    });
  }

  function reportPosition(force) {
    if (state.suppressReport && !force) {
      return;
    }
    var cacheKey = state.layoutVersion + '|' + state.page + '|' + state.mode + '|' +
      Math.round(viewport.scrollTop || 0) + '|' + windowBase();
    var cached = state.reportCache;
    if (cached && cached.key === cacheKey) {
      state.lastReported = globalProgressOf(cached.local);
      postPosition(cached.local, cached.locator, cached.snippet);
      return;
    }
    // One caret lookup per report: the offset is sampled once and reused for
    // the progress and for the locator snippet.
    var offset = currentOffset();
    var local = state.totalChars > 0 ? clamp(offset / state.totalChars, 0, 1) : 0;
    var global = globalProgressOf(local);
    if (!force && Math.abs(global - state.lastReported) < 0.00002) {
      return;
    }
    var locator = topSnippet(offset);
    var snippet = topSnippetLong(offset);
    state.reportCache = {
      key: cacheKey,
      local: local,
      locator: locator,
      snippet: snippet
    };
    state.lastReported = global;
    postPosition(local, locator, snippet);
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
        setAnchorOffset(currentOffset());
      }
      reportPosition(true);
    };
    if (!OPT.animatePageTurn) {
      // Without a slide there is nothing to wait for: the page is already in
      // place when the transform is applied.
      finishTurn();
      return;
    }
    // Read the page's first character once the slide settles: either at the
    // transform transitionend event or via a single fallback timer. Any new
    // page turn cancels the previous pending callback immediately.
    state.pageCleanup = cleanup;
    paged.addEventListener('transitionend', onTransitionEnd);
    state.pageTimer = setTimeout(finishTurn, 185);
  }

  function nextPage() {
    if (state.mode !== 'paged') {
      var max = viewport.scrollHeight - viewport.clientHeight;
      if (max > 0 && viewport.scrollTop >= max - 24) {
        if (hasNextWindow()) {
          requestWindow('next');
        }
        return;
      }
      viewport.scrollTop += viewport.clientHeight * 0.9;
      return;
    }
    if (state.page < state.pages - 1) {
      goToPage(state.page + 1);
      return;
    }
    if (hasNextWindow()) {
      requestWindow('next');
    }
  }

  function previousPage() {
    if (state.mode !== 'paged') {
      if (viewport.scrollTop <= 4) {
        if (hasPreviousWindow()) {
          requestWindow('prev');
        }
        return;
      }
      viewport.scrollTop -= viewport.clientHeight * 0.9;
      return;
    }
    if (state.page > 0) {
      goToPage(state.page - 1);
      return;
    }
    if (hasPreviousWindow()) {
      requestWindow('prev');
    }
  }

  /**
   * Jumps to a chapter, bookmark or resume position given as a whole-book
   * progress value. The locator (a snippet of the passage) wins when it can
   * be found; the progress fallback converts through the window fraction.
   */
  function goToAnchor(anchorId, locatorText, progress) {
    var global = typeof progress === 'number' ? clamp(progress, 0, 1) : 0;
    var local = localProgressOf(global);
    var offset = -1;
    if (locatorText && locatorText.length > 0) {
      offset = findTextOffset(locatorText, local);
      if (offset >= 0 && !locatorUsable(offset, local)) {
        offset = -1;
      }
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
    if (offset < 0 && global > 0) {
      offset = Math.round(local * state.totalChars);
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
    var entry = state.nodeMap.get(node);
    return entry ? entry.start + localOffset : -1;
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
        if (state.mode === 'paged' || OPT.tapTurnsPage) {
          if (dx < 0) {
            nextPage();
          } else {
            previousPage();
          }
          return;
        }
      }
      if (OPT.tapTurnsPage) {
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && elapsed < 350) {
          var width = viewport.clientWidth;
          var x = event.changedTouches[0].clientX - viewport.getBoundingClientRect().left;
          if (x < width * 0.3) {
            previousPage();
          } else if (x > width * 0.7) {
            nextPage();
          }
        }
        return;
      }
      if (state.mode === 'scroll' && Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        // Pulling past the top or pushing past the bottom continues into the
        // neighbouring window. The scroll listener alone would miss these
        // gestures because the browser does not move (and fires no scroll
        // event) once the content is already at the edge.
        var max = viewport.scrollHeight - viewport.clientHeight;
        if (dy > 0 && viewport.scrollTop <= 4) {
          if (hasPreviousWindow()) {
            requestWindow('prev');
          }
          return;
        }
        if (dy < 0 && max > 0 && viewport.scrollTop >= max - 4) {
          if (hasNextWindow()) {
            requestWindow('next');
          }
          return;
        }
      }
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && elapsed < 350) {
        var rect = viewport.getBoundingClientRect();
        var localY = event.changedTouches[0].clientY - rect.top;
        // Taps under the overlaid toolbar or progress bar belong to those
        // controls; everything else is a request to show/hide the chrome.
        if (localY < 100 || localY > viewport.clientHeight - 56) {
          return;
        }
        post({ type: 'tap' });
      }
    }, { passive: true });
    viewport.addEventListener('scroll', function () {
      var top = viewport.scrollTop;
      var previous = state.lastScrollTop;
      state.lastScrollTop = top;
      if (state.mode !== 'scroll' || Date.now() < state.scrollSettle) {
        return;
      }
      var max = viewport.scrollHeight - viewport.clientHeight;
      var movedDown = top > previous + 0.5;
      var movedUp = top < previous - 0.5;
      // Only hand over when the reader reaches the very edge while moving
      // outward. Passing near an edge (for example the first scroll event
      // after a window opens at its top) must not bounce to another window.
      if (max > 0 && top >= max - 1 && movedDown && hasNextWindow()) {
        requestWindow('next');
        return;
      }
      if (top <= 0.5 && movedUp && hasPreviousWindow()) {
        requestWindow('prev');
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
    var offset = state.mode === 'paged' ? anchorOffsetOrCurrent() : currentOffset();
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
      scrollToOffset(offset);
      reportPosition(true);
    } else {
      frame.style.overflow = 'hidden';
      viewport.style.overflow = 'hidden';
      viewport.style.overflowY = 'hidden';
      viewport.scrollTop = 0;
      layout(false);
      goToPage(pageForOffset(offset), offset);
    }
    post({ type: 'diag', message: 'mode ' + mode + ' offset=' + offset + '/' + state.totalChars +
      ' now=' + currentOffset() + ' global=' + globalProgress().toFixed(5) });
    post({ type: 'mode', mode: mode });
  }

  function setTypography(fontSize, lineHeight, margin, theme, fontFamily) {
    var offset = anchorOffsetOrCurrent();
    config.fontSize = fontSize;
    config.lineHeight = lineHeight;
    config.margin = margin;
    config.theme = theme;
    config.fontFamily = fontFamily;
    applyTypography();
    if (state.mode === 'paged') {
      layout(false);
      goToPage(pageForOffset(offset), offset);
    } else {
      layoutScroll();
      scrollToOffset(offset);
    }
    reportPosition(true);
  }

  function setColumns(value) {
    var offset = anchorOffsetOrCurrent();
    config.columns = value;
    if (state.mode === 'paged') {
      layout(false);
      goToPage(pageForOffset(offset), offset);
    }
    reportPosition(true);
  }

  function goToProgress(progress) {
    if (state.totalChars <= 0) {
      return;
    }
    var global = clamp(progress, 0, 1);
    if (global < windowBase() - 0.000001 || global > windowBase() + windowSpan() + 0.000001) {
      requestWindowAt(global);
      return;
    }
    // Rounding matters: reported progress comes from an exact character
    // offset, and flooring the reconstructed offset can land on the previous
    // page when floating-point error makes it one character short.
    var offset = Math.round(localProgressOf(global) * state.totalChars);
    if (state.mode === 'paged') {
      goToPage(pageForOffset(offset), offset);
    } else {
      state.scrollSettle = Date.now() + 700;
      scrollToOffset(offset);
      reportPosition(true);
      post({ type: 'diag', message: 'seek ' + global.toFixed(5) + ' offset=' + offset +
        ' top=' + Math.round(viewport.scrollTop) });
    }
    setAnchorOffset(offset);
  }

  /**
   * Re-measures after the reading pane changed width (sidebar toggled,
   * window resized) and returns to an explicit text position. The position is
   * supplied by the host so a temporary half-page state cannot become the
   * anchor.
   */
  function reflow(progress) {
    var global = typeof progress === 'number' ? clamp(progress, 0, 1) : globalProgress();
    if (global < windowBase() - 0.000001 || global > windowBase() + windowSpan() + 0.000001) {
      requestWindowAt(global);
      return;
    }
    var target = localProgressOf(global);
    if (state.mode === 'scroll') {
      layoutScroll(false);
      scrollToOffset(Math.floor(target * state.totalChars));
      reportPosition(true);
    } else {
      layout(false);
      goToPage(pageForOffset(Math.round(target * state.totalChars)), Math.round(target * state.totalChars));
    }
  }

  function loadLiveConfig() {
    try {
      var bridge = window[OPT.bridgeObject];
      if (OPT.liveConfig && bridge && bridge.getConfig) {
        var raw = bridge.getConfig();
        if (raw && raw.length > 2) {
          var live = JSON.parse(raw);
          if (live && typeof live === 'object') {
            var keys = ['mode', 'columns', 'fontSize', 'lineHeight', 'margin',
              'theme', 'fontFamily', 'textProgress', 'progress', 'locatorText',
              'windowBase', 'windowSpan'];
            for (var i = 0; i < keys.length; i++) {
              if (live[keys[i]] !== undefined) {
                config[keys[i]] = live[keys[i]];
              }
            }
          }
        }
      }
    } catch (error) {
    }
    state.mode = config.mode === 'scroll' ? 'scroll' : 'paged';
    state.columns = config.columns || 1;
  }

  function revealPage() {
    if (!state.booted) {
      state.booted = true;
      paged.style.visibility = 'visible';
    }
  }

  function setup() {
    frame = document.getElementById('er-frame');
    viewport = document.getElementById('er-viewport');
    paged = document.getElementById('er-paged');
    if (!frame || !viewport || !paged) {
      return;
    }
    try {
      loadLiveConfig();
      applyTypography();
      bindTouch();
      document.addEventListener('keydown', onKey);
      window.addEventListener('resize', debounce(function () {
        if (viewport.clientWidth === state.viewWidth &&
          viewport.clientHeight === state.viewHeight) {
          return;
        }
        layout(true);
      }, 200));
      if (state.mode === 'scroll') {
        viewport.style.overflowY = 'auto';
        layoutScroll();
      } else {
        layout(false);
      }
      revealPage();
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
      var sections = 0;
      var textLength = 0;
      try {
        sections = document.querySelectorAll ? document.querySelectorAll('section').length : 0;
        textLength = document.body ? document.body.textContent.length : 0;
      } catch (error) {
      }
      post({ type: 'diag', message: 'setup viewport=' + viewport.clientWidth + 'x' + viewport.clientHeight +
        ' mode=' + state.mode + ' sections=' + sections +
        ' text=' + textLength + ' pages=' + state.pages +
        ' at=' + Math.round(now()) + 'ms' });
      post({ type: 'ready' });
      reportPosition(true);
    } catch (error) {
      paged.style.visibility = 'visible';
      post({ type: 'error', message: String(error && error.message ? error.message : error) });
    }
  }

  window[OPT.pagerObject] = {
    nextPage: nextPage,
    previousPage: previousPage,
    goToPage: goToPage,
    goToAnchor: goToAnchor,
    setMode: setMode,
    setTypography: setTypography,
    setColumns: setColumns,
    goToProgress: goToProgress,
    reflow: reflow,
    find: find,
    findNext: findNext,
    findPrevious: findPrevious,
    clearMarks: clearMarks,
    selectionText: selectionText,
    clearSelection: clearSelection,
    currentSnippet: topSnippetLong,
    pageInfo: pageInfo,
    capture: function () {
      return { progress: globalProgress(), page: state.page + 1, pages: state.pages,
        windowBase: windowBase(), windowSpan: windowSpan() };
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
`;

function jsonString(value: string): string {
  let out: string = '"';
  for (let i = 0; i < value.length; i++) {
    const code: number = value.charCodeAt(i);
    const ch: string = value.charAt(i);
    if (ch === '"' || ch === '\\') {
      out += '\\' + ch;
    } else if (code === 0x0a) {
      out += '\\n';
    } else if (code === 0x0d) {
      out += '\\r';
    } else if (code === 0x09) {
      out += '\\t';
    } else if (code < 0x20) {
      const hex: string = code.toString(16);
      for (let pad = hex.length; pad < 4; pad++) {
        out += '0';
      }
      out += '\\u' + hex;
    } else {
      out += ch;
    }
  }
  return out + '"';
}

function jsonBoolean(value: boolean): string {
  return value ? 'true' : 'false';
}

function optionsJson(options: ReaderScriptOptions): string {
  return '{' +
    '"bridgeObject":' + jsonString(options.bridgeObject) + ',' +
    '"pagerObject":' + jsonString(options.pagerObject) + ',' +
    '"windowing":' + jsonBoolean(options.windowing) + ',' +
    '"liveConfig":' + jsonBoolean(options.liveConfig) + ',' +
    '"tapTurnsPage":' + jsonBoolean(options.tapTurnsPage) + ',' +
    '"animatePageTurn":' + jsonBoolean(options.animatePageTurn) + ',' +
    '"reserveChromeInset":' + jsonBoolean(options.reserveChromeInset) +
    '}';
}

/**
 * Builds the reader script for one platform. The platform switches are the
 * only difference between the two apps; everything else is shared.
 */
export function buildReaderScript(options: ReaderScriptOptions): string {
  return READER_SCRIPT_SOURCE.split(OPTIONS_PLACEHOLDER).join(optionsJson(options));
}

/** The reader script with the default platform switches. */
export const SHARED_READER_SCRIPT: string = buildReaderScript(DEFAULT_READER_SCRIPT_OPTIONS);

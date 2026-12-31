/*
 * EasyRead paging engine.
 *
 * The macOS build injects a similar script into WKWebView after the page
 * loads. This version runs inside the reader iframe and exposes one uniform
 * API on `window.easyread` so PDF and comic viewers can present the same
 * surface to the host window.
 */
(function () {
  'use strict';

  // The comic and PDF viewers install their own API on the same document
  // origin; never clobber one that already exists.
  if (window.easyread) return;

  var stage = document.getElementById('stage');
  var flow = document.getElementById('flow');
  if (!stage || !flow) return;

  var state = {
    mode: 'scroll',
    page: 1,
    pages: 1,
    step: 0,
    pageStarts: [0],
    textIndex: null,
    textLength: 0,
    textFraction: null,
    suppress: false,
    hold: false,
    anchorHint: null,
  };

  var host = window.parent !== window ? window.parent : null;
  var querySessionId = '';
  try {
    var query = new URLSearchParams(window.location.search);
    querySessionId = query.get('sessionId') || query.get('session') || '';
  } catch (error) {
    /* no query session in older direct-test environments */
  }

  function post(type, payload) {
    if (typeof window.__erPost === 'function') {
      window.__erPost(type, payload || {});
      return;
    }
    if (!host) return;
    var message = Object.assign({ type: type }, payload || {});
    if (querySessionId && message.sessionId === undefined) message.sessionId = querySessionId;
    var targetOrigin = 'easyread://local';
    try {
      var refOrigin = new URL(document.referrer).origin;
      if (refOrigin && refOrigin !== 'null') targetOrigin = refOrigin;
    } catch (error) {
      /* keep the canonical host origin */
    }
    host.postMessage(message, targetOrigin);
  }

  // ---------------------------------------------------------------- text index
  //
  // The shelf and the phone both measure reading position as a fraction of the
  // book's text. Flattening the DOM once gives a stable mapping that survives
  // font-size changes, because it counts characters rather than pixels.
  function buildTextIndex() {
    if (state.textIndex) return state.textIndex;
    var root = document.getElementById('page') || document.body;
    var entries = [];
    var segments = [];
    var starts = new WeakMap();
    var elementStarts = new WeakMap();
    var parts = [];
    var length = 0;
    var blockTags = /^(P|DIV|H1|H2|H3|H4|H5|H6|LI|TR|BLOCKQUOTE|SECTION|ARTICLE|PRE|FIGURE)$/;

    var addBreak = function (node, after) {
      segments.push({ node: node, start: length, length: 1, after: !!after });
      length += 1;
      parts.push('\n');
    };

    var walk = function (element) {
      var child = element.firstChild;
      while (child) {
        if (child.nodeType === 3) {
          var value = child.nodeValue || '';
          if (value.length) {
            var entry = { node: child, start: length, length: value.length };
            entries.push(entry);
            segments.push(entry);
            starts.set(child, length);
            length += value.length;
            parts.push(value);
          }
        } else if (child.nodeType === 1) {
          var tag = child.tagName;
          if (tag !== 'SCRIPT' && tag !== 'STYLE' && tag !== 'NOSCRIPT' && tag !== 'TEMPLATE') {
            elementStarts.set(child, length);
            if (tag === 'BR') {
              addBreak(child, false);
            } else {
              walk(child);
              if (blockTags.test(tag)) addBreak(child, true);
            }
          }
        }
        child = child.nextSibling;
      }
    };
    elementStarts.set(root, 0);
    walk(root);
    state.textIndex = {
      entries: entries,
      segments: segments,
      starts: starts,
      elementStarts: elementStarts,
      text: parts.join(''),
    };
    state.textLength = length;
    return state.textIndex;
  }

  function entryForOffset(offset) {
    var index = buildTextIndex();
    var entries = index.entries;
    if (!entries.length) return null;
    var lo = 0;
    var hi = entries.length - 1;
    var best = entries[0];
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (entries[mid].start <= offset) {
        best = entries[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  }

  function rangeForOffset(offset) {
    var index = buildTextIndex();
    var entry = entryForOffset(offset);
    if (!entry) return null;
    // Between two text nodes the index holds a synthetic block separator, which
    // has no glyph. Clamping such an offset to the last character of the
    // previous paragraph points at the *previous column*, so a jump that is
    // off by a single character lands a whole page early. Resolve separators
    // to the first real character that follows them instead.
    if (offset >= entry.start + entry.length) {
      var entries = index.entries;
      var lo = 0;
      var hi = entries.length - 1;
      var candidate = null;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        if (entries[mid].start >= offset) {
          candidate = entries[mid];
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      if (candidate) entry = candidate;
    }
    var value = entry.node.nodeValue || '';
    if (!value.length) return null;
    var local = Math.min(Math.max(offset - entry.start, 0), value.length - 1);
    try {
      var range = document.createRange();
      range.setStart(entry.node, local);
      range.setEnd(entry.node, Math.min(local + 1, value.length));
      return range;
    } catch (e) {
      return null;
    }
  }

  /** Map a flattened-text boundary back to a DOM Range boundary point. */
  function pointForTextOffset(offset, end) {
    var index = buildTextIndex();
    var segments = index.segments;
    if (!segments.length || !index.text.length) return null;
    var target = end ? offset - 1 : offset;
    target = Math.min(index.text.length - 1, Math.max(0, target));
    var lo = 0;
    var hi = segments.length - 1;
    var best = segments[0];
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (segments[mid].start <= target) {
        best = segments[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (best.node.nodeType === 3) {
      return {
        node: best.node,
        offset: target - best.start + (end ? 1 : 0),
      };
    }
    var parent = best.node.parentNode;
    if (!parent) return null;
    var nodeOffset = Array.prototype.indexOf.call(parent.childNodes, best.node);
    if (nodeOffset < 0) return null;
    // A block separator is the boundary just after that block. A <br>, on the
    // other hand, is a real node and can be selected by a non-collapsed Range.
    return {
      node: parent,
      offset: nodeOffset + (best.after || end ? 1 : 0),
    };
  }

  function rangeForMatch(offset, length) {
    var start = pointForTextOffset(offset, false);
    var end = pointForTextOffset(offset + length, true);
    if (!start || !end) return null;
    try {
      var range = document.createRange();
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      return range;
    } catch (error) {
      return null;
    }
  }

  function stageRect() {
    return stage.getBoundingClientRect();
  }

  function flowOffset() {
    var rect = flow.getBoundingClientRect();
    var base = stageRect();
    return { x: rect.left - base.left, y: rect.top - base.top };
  }

  function caretRangeAt(x, y) {
    if (document.caretRangeFromPoint) {
      return document.caretRangeFromPoint(x, y);
    }
    if (document.caretPositionFromPoint) {
      var position = document.caretPositionFromPoint(x, y);
      if (position) {
        var range = document.createRange();
        range.setStart(position.offsetNode, position.offset);
        range.collapse(true);
        return range;
      }
    }
    return null;
  }

  /** A point inside the text column, just below the top edge. */
  function topProbePoint() {
    var rect = stageRect();
    var metrics = computeMetrics();
    return {
      x: rect.left + Math.max(12, Math.round((metrics.viewportWidth - metrics.width) / 2) + 14),
      y: rect.top + 10,
    };
  }

  function offsetForNode(node, offset) {
    var index = buildTextIndex();
    if (node.nodeType !== 3) {
      var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
      var first = walker.nextNode();
      if (!first) return null;
      var start = index.starts.get(first);
      return start === undefined ? null : start;
    }
    var nodeStart = index.starts.get(node);
    if (nodeStart === undefined) return null;
    return nodeStart + offset;
  }

  /**
   * Caret at the top of the visible page. This only works because paged modes
   * scroll the stage natively (see applyTransform): with a translate3d on the
   * column layer, Chromium answered this probe with text several columns away
   * from the page on screen. Headings and paragraph margins push the first
   * line down, so probe a few rows like the macOS reader does.
   */
  function topCaretRange() {
    var point = topProbePoint();
    var range = caretRangeAt(point.x, point.y);
    var rect = stageRect();
    for (var dy = 18; dy <= 96 && (!range || range.startContainer.nodeType !== 3); dy += 18) {
      range = caretRangeAt(point.x, rect.top + dy);
    }
    return range;
  }

  function offsetAtTop() {
    var range = topCaretRange();
    if (!range || !range.startContainer) return null;
    return offsetForNode(range.startContainer, range.startOffset);
  }

  /** Fraction (0..1) of book text that starts at the top of the current page. */
  function textFractionAtTop() {
    var offset = offsetAtTop();
    if (offset === null || !state.textLength) return null;
    var fraction = Math.min(1, Math.max(0, offset / state.textLength));
    state.textFraction = fraction;
    return fraction;
  }

  function snippetAtTop() {
    var offset = offsetAtTop();
    if (offset === null) return '';
    return buildTextIndex()
      .text.slice(offset, offset + 90)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  }

  // ---------------------------------------------------------------- layout

  function resetFlow() {
    // Hidden overflow still preserves scroll offsets. Clear the scroll-mode
    // offset before measuring columns, or it can push the whole page offscreen.
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
    flow.style.transform = 'none';
    flow.style.height = '';
    flow.style.columnWidth = '';
    flow.style.columnGap = '';
    flow.style.columnFill = '';
    stage.style.overflowX = '';
    stage.style.overflowY = '';
  }

  /**
   * Page geometry mirrors the macOS build: the text column is capped at 760 px
   * and centred, while each page steps by the full viewport width so the
   * margins between columns stay symmetric.
   */
  function computeMetrics() {
    var viewportWidth = stage.clientWidth;
    var width = Math.min(760, viewportWidth - 96);
    if (width < 280) width = Math.max(200, viewportWidth - 48);
    return {
      viewportWidth: viewportWidth,
      width: Math.round(width),
      height: Math.max(160, Math.round(stage.clientHeight)),
      step: Math.round(viewportWidth),
      gap: Math.round(viewportWidth - width),
    };
  }

  /** Greedy vertical pagination that never cuts a block element in half. */
  function computeVerticalStarts(height) {
    var blocks = flow.querySelectorAll(
      'p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, figure, table, div.fb2-empty, div.fb2-stanza, hr, section > img'
    );
    var tops = [];
    var flowTop = flow.getBoundingClientRect().top;
    for (var i = 0; i < blocks.length; i++) {
      var rect = blocks[i].getBoundingClientRect();
      if (rect.height <= 0) continue;
      tops.push(rect.top - flowTop);
    }
    tops.sort(function (a, b) {
      return a - b;
    });

    var starts = [0];
    var total = flow.scrollHeight;
    var cursor = 0;
    var index = 0;
    var guard = 0;
    while (cursor + height < total - 1 && guard < 20000) {
      guard++;
      var limit = cursor + height;
      // Blocks are sorted and the cursor only moves forward, so the scan
      // pointer never has to backtrack — long books stay linear.
      while (index < tops.length && tops[index] <= cursor + 2) index++;
      var next = null;
      var scan = index;
      while (scan < tops.length && tops[scan] <= limit + 2) {
        next = tops[scan];
        scan++;
      }
      if (next === null || next <= cursor + height * 0.35) {
        next = limit;
      }
      starts.push(next);
      cursor = next;
    }
    return starts;
  }

  /** Re-paginate, optionally restoring a known text fraction afterwards. */
  function layoutWith(fraction) {
    var metrics = computeMetrics();
    var height = metrics.height;
    var width = metrics.width;

    resetFlow();
    flow.style.width = width + 'px';

    if (state.mode === 'scroll') {
      stage.style.overflowY = 'auto';
      stage.style.overflowX = 'hidden';
      // Measure pages as viewport heights so the indicator stays meaningful.
      var total = Math.max(flow.scrollHeight, 1);
      state.pages = Math.max(1, Math.ceil(total / height));
      state.pageStarts = [];
      for (var p = 0; p < state.pages; p++) state.pageStarts.push(p * height);
      state.step = height;
      restoreScroll(fraction);
      return;
    }

    if (state.mode === 'horizontal') {
      stage.style.overflowY = 'hidden';
      stage.style.overflowX = 'hidden';
      flow.style.height = height + 'px';
      flow.style.columnWidth = width + 'px';
      flow.style.columnGap = metrics.gap + 'px';
      flow.style.columnFill = 'auto';
      var extent = flow.scrollWidth;
      var columns = Math.max(1, Math.round((extent + metrics.gap) / metrics.step));
      // The browser rounds the used column width, so the nominal viewport step
      // drifts by a fraction of a pixel per column — a whole page once a book
      // runs into the thousands. Measure the real pitch and page from it.
      var pitch = columns > 1 ? (extent + metrics.gap) / columns : metrics.step;
      state.step = pitch;
      state.pages = columns;
      state.pageStarts = [];
      for (var i = 0; i < columns; i++) state.pageStarts.push(i * pitch);
      applyTransform();
      restoreScroll(fraction);
      return;
    }

    // vertical
    stage.style.overflowY = 'hidden';
    stage.style.overflowX = 'hidden';
    state.pageStarts = computeVerticalStarts(height);
    state.pages = state.pageStarts.length;
    state.step = height;
    applyTransform();
    restoreScroll(fraction);
  }

  /** Measure the current position first, then re-paginate. */
  function layout(preserveTextFraction) {
    var fraction = preserveTextFraction ? textFractionAtTop() : null;
    layoutWith(fraction);
  }

  function applyTransform() {
    // Paged modes scroll the stage itself, the way the macOS reader assigns
    // `viewport.scrollLeft`. Moving a multi-million-pixel column layer with
    // translate3d makes Chromium's caret hit testing and Range rectangles
    // disagree with what is painted — both returned text several columns away
    // from the page on screen. A native scroller keeps every measurement in
    // the layout's own coordinate system and only paints the visible page.
    var start = state.pageStarts[state.page - 1] || 0;
    flow.style.transform = 'none';
    if (state.mode === 'horizontal') {
      stage.scrollTop = 0;
      stage.scrollLeft = start;
    } else if (state.mode === 'vertical') {
      stage.scrollLeft = 0;
      stage.scrollTop = start;
    }
  }

  // ---------------------------------------------------------- turn indicators
  // Fixed edge bands match the macOS reader: a quiet chevron fades in under
  // the pointer, while the whole margin remains a previous/next click target.
  var turnZones = null;

  function ensureTurnZones() {
    if (turnZones) return turnZones;
    var chevron = {
      left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
      right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
      up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>',
      down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    };
    var make = function (direction) {
      var zone = document.createElement('div');
      zone.className = 'easyread-turn-zone';
      zone.dataset.direction = direction;
      zone.setAttribute('role', 'button');
      zone.setAttribute('tabindex', '0');
      zone.setAttribute('aria-label', direction === 'left' || direction === 'up' ? '上一页' : '下一页');
      var arrow = document.createElement('div');
      arrow.className = 'easyread-turn-arrow';
      arrow.innerHTML = chevron[direction];
      zone.appendChild(arrow);
      var activate = function (event) {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        var selection = window.getSelection();
        if (selection && String(selection).length > 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (direction === 'left' || direction === 'up') prev();
        else next();
      };
      zone.addEventListener('click', activate);
      zone.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
        // Stop here so the global Space handler cannot turn the same page twice.
        activate(event);
      });
      document.body.appendChild(zone);
      return zone;
    };
    turnZones = {
      left: make('left'),
      right: make('right'),
      up: make('up'),
      down: make('down'),
    };
    return turnZones;
  }

  function placeTurnZone(zone, visible, box) {
    zone.style.display = visible ? 'flex' : 'none';
    zone.style.left = 'auto';
    zone.style.right = 'auto';
    zone.style.top = 'auto';
    zone.style.bottom = 'auto';
    zone.style.width = 'auto';
    zone.style.height = 'auto';
    if (!visible) return;
    Object.keys(box).forEach(function (key) {
      zone.style[key] = box[key];
    });
  }

  function updateTurnZones() {
    var zones = ensureTurnZones();
    var horizontal = state.mode === 'horizontal';
    var vertical = state.mode === 'vertical';
    var color = getComputedStyle(document.body).color || '#333333';
    Object.keys(zones).forEach(function (key) {
      zones[key].style.color = color;
    });
    var metrics = computeMetrics();
    var marginX = Math.max(0, (metrics.viewportWidth - metrics.width) / 2);
    var side = Math.max(32, Math.min(96, Math.round(marginX * 0.75)));
    var band = 36;
    placeTurnZone(zones.left, horizontal, { left: '0px', top: '0px', bottom: '0px', width: side + 'px' });
    placeTurnZone(zones.right, horizontal, { right: '0px', top: '0px', bottom: '0px', width: side + 'px' });
    placeTurnZone(zones.up, vertical, { left: '0px', right: '0px', top: '0px', height: band + 'px' });
    placeTurnZone(zones.down, vertical, { left: '0px', right: '0px', bottom: '0px', height: band + 'px' });
  }

  function restoreScroll(fraction) {
    if (fraction === null || fraction === undefined) {
      snapToPage();
      return;
    }
    goToTextFraction(fraction, true);
  }

  function pageFromScroll() {
    if (state.mode === 'scroll') {
      var top = stage.scrollTop;
      var maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
      // Fractional viewport heights make floor(maxScroll / step) land on the
      // penultimate page even though the reader has reached the bottom.
      if (maxScroll <= 0 || top >= maxScroll - 2) return state.pages;
      return Math.min(state.pages, Math.max(1, Math.floor(top / state.step) + 1));
    }
    var offset = flowOffset();
    var position = state.mode === 'horizontal' ? offset.x : offset.y;
    var start = -position;
    var best = 1;
    for (var i = 0; i < state.pageStarts.length; i++) {
      if (state.pageStarts[i] <= start + state.step * 0.35) best = i + 1;
    }
    return best;
  }

  function snapToPage() {
    state.page = Math.min(state.pages, Math.max(1, state.page));
    if (state.mode === 'scroll') {
      stage.scrollTop = state.pageStarts[state.page - 1] || 0;
    } else {
      applyTransform();
    }
  }

  function setMode(mode) {
    if (mode === 'spread') mode = 'horizontal';
    if (mode === state.mode) return;
    // Capture the current passage before the geometry changes, otherwise the
    // probe would read the new layout with the old transform applied.
    var fraction = textFractionAtTop();
    state.mode = mode;
    layoutWith(fraction);
    if (fraction === null) {
      state.page = 1;
      snapToPage();
    }
    notifyIndicator();
    report(true);
  }

  function next() {
    if (state.page < state.pages) {
      state.page++;
      snapToPage();
      notifyIndicator();
      report(true);
    }
  }

  function prev() {
    if (state.page > 1) {
      state.page--;
      snapToPage();
      notifyIndicator();
      report(true);
    }
  }

  function goToPage(page, silent) {
    state.page = Math.min(state.pages, Math.max(1, Math.round(page)));
    snapToPage();
    if (!silent) {
      notifyIndicator();
      report(true);
    }
  }

  function goToFraction(fraction, silent) {
    var value = Number(fraction);
    if (!isFinite(value)) value = 0;
    var clamped = Math.min(1, Math.max(0, value));
    var target = Math.round(clamped * Math.max(0, state.pages - 1)) + 1;
    goToPage(target, silent);
  }

  /** Jump to a position measured as a fraction of the book's text. */
  function goToTextFraction(fraction, silent) {
    var clamped = Math.min(Math.max(fraction, 0), 1);
    // textFractionAtTop divides by textLength, so multiply by the same value.
    // Using textLength-1 here makes every round trip one character short,
    // which at a paragraph boundary means a whole page.
    var offset = Math.min(Math.round(clamped * state.textLength), Math.max(state.textLength - 1, 0));
    var range = rangeForOffset(offset);
    if (!range) {
      goToFraction(clamped, silent);
      return;
    }
    var rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      goToFraction(clamped, silent);
      return;
    }
    var local = flowOffset();
    var localX = rect.left - (stageRect().left + local.x);
    var localY = rect.top - (stageRect().top + local.y);

    if (state.mode === 'horizontal' || state.mode === 'vertical') {
      state.page = pageForFlowPoint(localX, localY);
      applyTransform();
    } else {
      stage.scrollTop = Math.max(0, localY);
      state.page = pageFromScroll();
    }
    if (!silent) {
      notifyIndicator();
      report(true);
    }
  }

  /** Jump to a DOM anchor ("id" or "section::id" for merged EPUB chapters). */
  function goToAnchor(anchor) {
    if (!anchor) return false;
    var target = null;
    var parts = String(anchor).split('::');
    if (parts.length > 1) {
      var section = document.getElementById(parts[0]);
      if (section) {
        target =
          (parts[1] && (section.querySelector('#' + cssEscape(parts[1])) || section.querySelector('[name="' + cssEscape(parts[1]) + '"]'))) ||
          section;
      }
    } else {
      target = document.getElementById(parts[0]) || document.querySelector('[name="' + cssEscape(parts[0]) + '"]');
    }
    if (!target) return false;
    // Remember explicit chapter jumps. An empty section or a paragraph inside a
    // chapter has no text at the top of the column, so the generic top-of-page
    // probe would otherwise fall back to the preceding chapter.
    var canonical = anchorForElement(target);
    if (
      target.tagName === 'SECTION' ||
      /^H[1-6]$/.test(target.tagName) ||
      (target.classList && target.classList.contains('ch-heading')) ||
      canonical.indexOf('::') >= 0
    ) {
      state.anchorHint = { anchor: canonical, element: target };
    } else {
      state.anchorHint = null;
    }
    var rect = target.getBoundingClientRect();
    var local = flowOffset();
    var localY = rect.top - (stageRect().top + local.y);
    var localX = rect.left - (stageRect().left + local.x);

    if (state.mode === 'horizontal' || state.mode === 'vertical') {
      state.page = pageForFlowPoint(localX, localY);
      applyTransform();
    } else {
      stage.scrollTop = Math.max(0, localY - 8);
      state.page = pageFromScroll();
    }
    notifyIndicator();
    report(true);
    return true;
  }

  function cssEscape(value) {
    if (window.CSS && CSS.escape) return CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  function anchorForElement(element) {
    if (element.tagName === 'SECTION') return element.id;
    var parent = element.parentElement;
    while (parent && parent !== flow) {
      if (parent.tagName === 'SECTION' && parent.id) {
        if (/^H[1-6]$/.test(element.tagName) || (element.classList && element.classList.contains('ch-heading'))) {
          return parent.id + '::' + element.id;
        }
        // A paragraph without its own TOC entry belongs to the nearest
        // preceding heading, never becomes a chapter anchor itself.
        var headings = parent.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id], p.ch-heading[id]');
        for (var i = headings.length - 1; i >= 0; i--) {
          var heading = headings[i];
          if (heading === element || heading.contains(element)) return parent.id + '::' + heading.id;
          if (heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) {
            return parent.id + '::' + heading.id;
          }
        }
        return parent.id;
      }
      parent = parent.parentElement;
    }
    return element.id;
  }

  /**
   * Nearest chapter section/heading at or above the top of the current page.
   * Arbitrary element ids must not steal the TOC highlight. Element offsets are
   * captured on entry, so an empty section or heading is still a valid anchor.
   */
  function visibleAnchor() {
    var hint = state.anchorHint;
    if (hint && hint.element && hint.element.isConnected) {
      var hintRect = hint.element.getBoundingClientRect();
      var box = stage.getBoundingClientRect();
      var horizontalOverlap = hintRect.right > box.left - 8 && hintRect.left < box.right + 8;
      var verticalOverlap = hintRect.height
        ? hintRect.bottom > box.top - 8 && hintRect.top < box.bottom + 8
        : hintRect.top >= box.top - 24 && hintRect.top <= box.bottom + 24;
      if (horizontalOverlap && verticalOverlap) return hint.anchor;
    }
    var fraction = textFractionAtTop();
    var index = buildTextIndex();
    var nodes = flow.querySelectorAll(
      'section[id], h1[id], h2[id], h3[id], h4[id], h5[id], h6[id], p.ch-heading[id]'
    );
    if (fraction === null) {
      return !state.textLength && nodes.length ? anchorForElement(nodes[0]) : null;
    }
    var target = fraction * state.textLength;
    var best = null;
    for (var i = 0; i < nodes.length; i++) {
      var offset = index.elementStarts.get(nodes[i]);
      if (offset === undefined) continue;
      if (offset <= target + 1) best = anchorForElement(nodes[i]);
      else break;
    }
    return best;
  }

  // ---------------------------------------------------------------- reporting

  var reportTimer = null;
  /**
   * While held, nothing is reported. The host holds reports while it restores
   * the saved position, so the page-1 state produced by setMode/setFontSize
   * cannot be mistaken for the reader's position and saved over it.
   */
  function setHold(value) {
    state.hold = !!value;
    if (!state.hold) notifyIndicator();
  }
  function report(immediate) {
    if (state.suppress || state.hold) return;
    if (reportTimer) clearTimeout(reportTimer);
    var send = function () {
      reportTimer = null;
      if (state.hold) return;
      var info = {
        page: state.page,
        pages: state.pages,
        fraction: progressFraction(),
        textFraction: textFractionAtTop(),
        snippet: snippetAtTop(),
        anchor: visibleAnchor(),
      };
      post('easyread:progress', { info: info });
    };
    if (immediate) send();
    else reportTimer = setTimeout(send, 160);
  }

  function progressFraction() {
    if (state.mode === 'scroll') {
      var max = stage.scrollHeight - stage.clientHeight;
      if (max <= 0) return state.pages <= 1 ? 0 : 0;
      return Math.min(1, Math.max(0, stage.scrollTop / max));
    }
    if (state.pages <= 1) return 0;
    return Math.min(1, Math.max(0, (state.page - 1) / (state.pages - 1)));
  }

  function notifyIndicator() {
    updateTurnZones();
    // Held during restore: the page number produced by setMode/setFontSize is
    // not the restored one and would overwrite the host's counter.
    if (!state.hold) {
      post('easyread:indicator', { page: state.page, pages: state.pages });
    }
  }

  // ---------------------------------------------------------------- find

  var findState = { hits: [], offsets: [], index: -1, query: '' };

  function clearFind() {
    findState.hits = [];
    findState.offsets = [];
    findState.index = -1;
    findState.query = '';
    if (window.CSS && CSS.highlights) {
      CSS.highlights.delete('easyread-find');
      CSS.highlights.delete('easyread-find-active');
    }
  }

  function collectHits(query) {
    clearFind();
    if (!query) return 0;
    var needle = query.toLowerCase();
    // Reuse the same flattened DOM index as position restoration. Inline tags
    // add no separator, while <br> and block boundaries contribute newlines.
    var text = buildTextIndex().text.toLowerCase();
    var from = 0;
    while (from <= text.length - needle.length && findState.hits.length < 2000) {
      var at = text.indexOf(needle, from);
      if (at < 0) break;
      var range = rangeForMatch(at, needle.length);
      if (range) {
        findState.hits.push(range);
        findState.offsets.push(at);
      }
      from = at + Math.max(needle.length, 1);
    }
    findState.query = query;

    if (window.CSS && CSS.highlights && window.Highlight) {
      var highlight = new Highlight(...findState.hits.slice(0, 2000));
      CSS.highlights.set('easyread-find', highlight);
    }
    return findState.hits.length;
  }

  /**
   * Page that owns a point in flow coordinates.
   *
   * The first character of a column does not necessarily start exactly at the
   * column's left edge: sub-pixel rounding, CJK hanging punctuation and
   * negative indents can push it slightly into the gap. A plain floor() then
   * files that character under the previous column and the jump lands a whole
   * page early (measured: a hit 0.353px left of the boundary). The previous
   * column's text ends a full column gap away, so a one-character tolerance
   * can only ever pull in characters that belong to this column.
   */
  function pageForFlowPoint(localX, localY) {
    if (state.mode === 'horizontal') {
      return Math.min(state.pages, Math.max(1, Math.floor((localX + 24) / state.step) + 1));
    }
    var best = 1;
    for (var i = 0; i < state.pageStarts.length; i++) {
      if (state.pageStarts[i] <= localY + 2) best = i + 1;
    }
    return best;
  }

  function focusHit(index, alignTop) {
    var range = findState.hits[index];
    if (!range) return false;
    findState.index = index;
    var rect = range.getBoundingClientRect();
    var local = flowOffset();
    var localY = rect.top - (stageRect().top + local.y);
    var localX = rect.left - (stageRect().left + local.x);

    if (state.mode === 'horizontal' || state.mode === 'vertical') {
      state.page = pageForFlowPoint(localX, localY);
      applyTransform();
    } else {
      stage.scrollTop = Math.max(0, alignTop ? localY : localY - stage.clientHeight / 2);
    }
    if (window.CSS && CSS.highlights && window.Highlight) {
      var previous = CSS.highlights.get('easyread-find');
      CSS.highlights.set('easyread-find-active', new Highlight(range));
      if (previous) CSS.highlights.set('easyread-find', previous);
    }
    notifyIndicator();
    report(true);
    return true;
  }

  // Whitespace-stripped view of the book text, cached per layout. Runs are
  // stored as segments instead of one offset per character: a 1M-character
  // book keeps a few thousand entries rather than a million.
  var looseIndex = { source: null, text: '', runs: [] };

  function buildLooseIndex() {
    var source = buildTextIndex().text;
    if (looseIndex.source === source) return looseIndex;
    var runs = [];
    var parts = [];
    var at = 0;
    var length = 0;
    while (at < source.length) {
      while (at < source.length && /\s/.test(source.charAt(at))) at++;
      var start = at;
      while (at < source.length && !/\s/.test(source.charAt(at))) at++;
      if (at === start) continue;
      var chunk = source.slice(start, at).toLowerCase();
      runs.push({ normalized: length, raw: start, length: chunk.length });
      parts.push(chunk);
      length += chunk.length;
    }
    looseIndex = { source: source, text: parts.join(''), runs: runs };
    return looseIndex;
  }

  /** Map an index in the whitespace-stripped text back to the raw text. */
  function looseRawIndex(index) {
    var runs = looseIndex.runs;
    var low = 0;
    var high = runs.length - 1;
    while (low <= high) {
      var mid = (low + high) >> 1;
      var run = runs[mid];
      if (index < run.normalized) high = mid - 1;
      else if (index >= run.normalized + run.length) low = mid + 1;
      else return run.raw + (index - run.normalized);
    }
    return -1;
  }

  function collectLooseHits(query) {
    clearFind();
    var needle = String(query || '').replace(/\s+/g, '').toLowerCase().slice(0, 80);
    if (needle.length < 4) return 0;
    var index = buildLooseIndex();
    var text = index.text;
    var from = 0;
    while (from <= text.length - needle.length && findState.hits.length < 2000) {
      var at = text.indexOf(needle, from);
      if (at < 0) break;
      var start = looseRawIndex(at);
      var end = looseRawIndex(at + needle.length - 1);
      var range = start >= 0 && end >= start ? rangeForMatch(start, end - start + 1) : null;
      if (range) {
        findState.hits.push(range);
        findState.offsets.push(start);
      }
      from = at + Math.max(needle.length, 1);
    }
    findState.query = String(query || '');
    return findState.hits.length;
  }

  /**
   * Structural hint for an anchor hit. A cloud snippet is the first line of the
   * page, so a hit that occupies a whole block is either a heading (good) or a
   * table-of-contents link (bad). The fraction alone cannot tell them apart —
   * both sit within a few hundred characters in a MOBI's per-book TOC.
   */
  function anchorHitRank(index) {
    var range = findState.hits[index];
    if (!range) return 0;
    var node = range.startContainer;
    var element = node && node.nodeType === 3 ? node.parentElement : node;
    if (!element || !element.closest) return 0;
    var rank = 0;
    if (element.closest('a[href]')) rank -= 4;
    if (element.closest('h1, h2, h3, h4, h5, h6')) rank += 3;
    var block = element.closest('p, li, div, section, blockquote, td') || element;
    var blockText = String(block.textContent || '').replace(/\s+/g, '');
    var hitText = String(range.toString() || '').replace(/\s+/g, '');
    if (hitText && blockText === hitText) rank += 2;
    return rank;
  }

  /** Restore a cloud anchor snippet, preferring the hit nearest the saved fraction. */
  function goToText(text, fraction, silent) {
    var count = collectLooseHits(text);
    if (!count) return false;
    var target = null;
    if (typeof fraction === 'number' && isFinite(fraction) && state.textLength > 0) {
      target = Math.min(1, Math.max(0, fraction)) * Math.max(state.textLength - 1, 0);
    }
    // A phrase repeated hundreds of times is not a reliable anchor; score the
    // closest handful and let structure decide the rest.
    var limit = Math.min(count, 200);
    var best = 0;
    var bestRank = -Infinity;
    var bestDistance = Infinity;
    for (var i = 0; i < limit; i++) {
      var rank = anchorHitRank(i);
      var distance = target === null ? i : Math.abs(findState.offsets[i] - target);
      if (rank > bestRank || (rank === bestRank && distance < bestDistance)) {
        bestRank = rank;
        bestDistance = distance;
        best = i;
      }
    }
    var moved = focusHit(best, true);
    if (silent) clearFind();
    return moved;
  }

  function find(query) {
    var count = collectHits(query);
    if (count > 0) {
      // Start from the current page rather than the beginning of the book.
      var offset = Math.round(((state.page - 1) / Math.max(state.pages, 1)) * state.textLength);
      var start = 0;
      for (var i = 0; i < findState.hits.length; i++) {
        if (findState.offsets[i] >= offset) {
          start = i;
          break;
        }
      }
      focusHit(start);
    }
    return { count: count, index: count ? findState.index + 1 : 0 };
  }

  function findNext(direction) {
    if (!findState.hits.length) return { count: 0, index: 0 };
    var next = findState.index + (direction >= 0 ? 1 : -1);
    if (next < 0) next = findState.hits.length - 1;
    if (next >= findState.hits.length) next = 0;
    focusHit(next);
    return { count: findState.hits.length, index: next + 1 };
  }

  // ---------------------------------------------------------------- events

  function onScroll() {
    if (state.mode !== 'scroll') return;
    state.page = pageFromScroll();
    notifyIndicator();
    report(false);
  }
  stage.addEventListener('scroll', onScroll, { passive: true });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      layout(true);
      notifyIndicator();
      report(true);
    }, 140);
  });

  window.addEventListener('keydown', function (event) {
    if (event.defaultPrevented) return;
    var target = event.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (['ArrowRight', 'PageDown', ' '].includes(event.key)) {
      if (changeModePage(1)) event.preventDefault();
    } else if (['ArrowLeft', 'PageUp'].includes(event.key)) {
      if (changeModePage(-1)) event.preventDefault();
    } else if (event.key === 'ArrowDown') {
      if (state.mode === 'scroll') {
        stage.scrollTop += 80;
        event.preventDefault();
      }
    } else if (event.key === 'ArrowUp') {
      if (state.mode === 'scroll') {
        stage.scrollTop -= 80;
        event.preventDefault();
      }
    }
  });

  function changeModePage(delta) {
    if (state.mode === 'scroll') return false;
    if (delta > 0) next();
    else prev();
    return true;
  }

  // Click zones: left third / right two thirds, only in paged modes.
  stage.addEventListener('click', function (event) {
    if (state.mode === 'scroll') return;
    if (event.target && event.target.closest && event.target.closest('a')) return;
    var selection = window.getSelection();
    if (selection && String(selection).length > 0) return;
    var rect = stageRect();
    var ratio = (event.clientX - rect.left) / Math.max(rect.width, 1);
    if (ratio < 0.32) prev();
    else if (ratio > 0.68) next();
  });

  var wheelAccumulator = 0;
  var wheelTimer = null;
  stage.addEventListener(
    'wheel',
    function (event) {
      if (state.mode === 'scroll') return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.6) {
        event.preventDefault();
        wheelAccumulator += event.deltaX;
      } else {
        event.preventDefault();
        wheelAccumulator += event.deltaY;
      }
      if (wheelTimer) clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () {
        wheelAccumulator = 0;
      }, 220);
      if (Math.abs(wheelAccumulator) > 60) {
        if (wheelAccumulator > 0) next();
        else prev();
        wheelAccumulator = 0;
      }
    },
    { passive: false }
  );

  // ---------------------------------------------------------------- styling

  function setFontSize(px) {
    var fraction = textFractionAtTop();
    document.documentElement.style.setProperty('--font-size', px + 'px');
    layoutWith(fraction);
    notifyIndicator();
    report(true);
  }

  function setLineHeight(value) {
    var fraction = textFractionAtTop();
    document.documentElement.style.setProperty('--line-height', String(value));
    layoutWith(fraction);
    notifyIndicator();
    report(true);
  }

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    updateTurnZones();
  }

  function metrics() {
    return {
      pages: state.pages,
      page: state.page,
      total: state.textLength,
      mode: state.mode,
    };
  }

  // ---------------------------------------------------------------- boot

  var readyResolve = null;
  var initialLayoutDone = false;
  var startRequested = false;
  var readyPromise = new Promise(function (resolve) {
    readyResolve = resolve;
  });

  function waitForFonts() {
    return new Promise(function (resolve) {
      if (!document.fonts || !document.fonts.ready) {
        resolve();
        return;
      }
      var settled = false;
      var timer = null;
      var finish = function () {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve();
      };
      // A broken webfont must never leave the host's loading overlay stuck.
      timer = setTimeout(finish, 2000);
      try {
        Promise.resolve(document.fonts.ready).then(finish, finish);
      } catch (error) {
        finish();
      }
    });
  }

  function onFontsLoaded() {
    if (!initialLayoutDone) return;
    // The new font is already in effect by loadingdone, so probing now would
    // read a different passage. Restore the last stable text offset instead.
    layoutWith(state.textFraction);
    notifyIndicator();
    report(true);
  }

  window.easyread = {
    kind: 'text',
    ready: readyPromise,
    setMode: setMode,
    getMode: function () {
      return state.mode;
    },
    next: next,
    prev: prev,
    goToPage: goToPage,
    goToFraction: goToFraction,
    goToTextFraction: goToTextFraction,
    goToAnchor: goToAnchor,
    getProgress: function () {
      return {
        page: state.page,
        pages: state.pages,
        fraction: progressFraction(),
        textFraction: textFractionAtTop(),
        snippet: snippetAtTop(),
        anchor: visibleAnchor(),
      };
    },
    hold: setHold,
    setFontSize: setFontSize,
    setLineHeight: setLineHeight,
    setTheme: setTheme,
    find: find,
    findNext: findNext,
    goToText: goToText,
    clearFind: clearFind,
    selectionText: function () {
      return String(window.getSelection() || '').slice(0, 400);
    },
    metrics: metrics,
    relayout: function () {
      layout(true);
    },
  };

  function boot() {
    // The host stores the reader style on the shared origin so the first
    // painted frame already has the right theme and type size.
    try {
      var saved = JSON.parse(window.localStorage.getItem('easyread.readerStyle') || 'null');
      if (saved) {
        if (saved.theme) document.documentElement.setAttribute('data-theme', saved.theme);
        if (saved.fontSize) {
          document.documentElement.style.setProperty('--font-size', saved.fontSize + 'px');
        }
        if (saved.lineHeight) {
          document.documentElement.style.setProperty('--line-height', String(saved.lineHeight));
        }
      }
    } catch (error) {
      /* no stored style */
    }
    setTheme(document.documentElement.getAttribute('data-theme') || 'light');
    if (document.fonts && document.fonts.addEventListener) {
      document.fonts.addEventListener('loadingdone', onFontsLoaded);
    }
    // Wait for images, then fonts, so the first layout counts every column.
    var start = function () {
      if (startRequested) return;
      startRequested = true;
      waitForFonts().then(function () {
        buildTextIndex();
        layout(false);
        initialLayoutDone = true;
        notifyIndicator();
        post('easyread:ready', {});
        readyResolve(true);
      });
    };
    if (document.readyState === 'complete') {
      setTimeout(start, 0);
    } else {
      window.addEventListener('load', function () {
        setTimeout(start, 0);
      });
    }
  }

  boot();
})();

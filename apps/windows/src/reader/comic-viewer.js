/*
 * Comic (CBZ) viewer.
 *
 * The canonical position is always a zero-based imageIndex. Spread mode maps
 * that index to a dynamically-built group; horizontal and scroll modes use the
 * image index directly. Saved fractions therefore mean the same image in every
 * mode, including archives with a mixture of portrait and landscape pages.
 */
(function () {
  'use strict';

  var stage = document.getElementById('stage');
  var flow = document.getElementById('flow');
  var pages = Array.isArray(window.__COMIC_PAGES) ? window.__COMIC_PAGES : [];

  var state = {
    mode: 'spread',
    imageIndex: 0,
    groups: [],
    groupByImage: [],
    hold: false,
  };

  function post(type, payload) {
    if (typeof window.__erPost === 'function') window.__erPost(type, payload);
  }

  function isLandscape(page) {
    if (!page || !page.w || !page.h) return false;
    return page.w / page.h > 1.12;
  }

  function buildGroups() {
    var groups = [];
    var groupByImage = [];
    var index = 0;
    while (index < pages.length) {
      var current = pages[index];
      if (isLandscape(current)) {
        groupByImage[index] = groups.length;
        groups.push([index]);
        index += 1;
        continue;
      }
      var next = pages[index + 1];
      groupByImage[index] = groups.length;
      if (next && !isLandscape(next)) {
        groupByImage[index + 1] = groups.length;
        groups.push([index, index + 1]);
        index += 2;
      } else {
        groups.push([index]);
        index += 1;
      }
    }
    state.groups = groups;
    state.groupByImage = groupByImage;
    state.imageIndex = clampImageIndex(state.imageIndex);
  }

  function clampImageIndex(index) {
    var value = Number(index);
    if (!Number.isFinite(value)) value = 0;
    return Math.min(Math.max(0, Math.round(value)), Math.max(0, pages.length - 1));
  }

  function currentGroupIndex() {
    var index = state.groupByImage[state.imageIndex];
    return Number.isInteger(index) ? index : 0;
  }

  function currentGroup() {
    return state.groups[currentGroupIndex()] || [];
  }

  function pageSrc(page) {
    return page ? page.src : '';
  }

  function groupLabel(group) {
    if (!group || !group.length) return '0';
    if (group.length === 1) return String(group[0] + 1);
    return group[0] + 1 + '\u2013' + (group[group.length - 1] + 1);
  }

  function positionLabel() {
    return state.mode === 'spread' ? groupLabel(currentGroup()) : String(state.imageIndex + 1);
  }

  function displayPage() {
    return state.mode === 'spread' ? currentGroupIndex() + 1 : state.imageIndex + 1;
  }

  function displayPages() {
    return state.mode === 'spread' ? state.groups.length : pages.length;
  }

  function progressFraction() {
    if (pages.length <= 1) return 0;
    return Math.min(1, Math.max(0, state.imageIndex / (pages.length - 1)));
  }

  function progressInfo() {
    return {
      page: displayPage(),
      pages: displayPages(),
      imageIndex: state.imageIndex,
      fraction: progressFraction(),
      textFraction: progressFraction(),
      snippet: '第 ' + positionLabel() + ' 页',
      label: positionLabel() + ' / ' + pages.length,
      anchor: 'cbz-page-' + state.imageIndex,
    };
  }

  function makeImage(index, lazy) {
    var image = document.createElement('img');
    image.src = pageSrc(pages[index]);
    image.alt = '';
    image.decoding = 'async';
    if (lazy) image.loading = 'lazy';
    return image;
  }

  function setPagedGeometry() {
    flow.style.transform = 'none';
    flow.style.height = '100%';
    flow.style.width = '100%';
    stage.style.overflow = 'hidden';
    stage.style.overflowX = 'hidden';
    stage.style.overflowY = 'hidden';
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
  }

  function render() {
    flow.innerHTML = '';
    if (state.mode === 'spread' || state.mode === 'horizontal') {
      var indices = state.mode === 'spread' ? currentGroup() : [state.imageIndex];
      var container = document.createElement('div');
      container.className = 'comic-spread' + (indices.length === 1 ? ' single' : '');
      for (var i = 0; i < indices.length; i++) {
        container.appendChild(makeImage(indices[i], false));
      }
      flow.appendChild(container);
      setPagedGeometry();
      return;
    }

    // Continuous scroll: dimensions from the archive keep every placeholder's
    // offset stable before lazy images load and across resize relayouts.
    flow.style.transform = 'none';
    flow.style.height = '';
    flow.style.width = '100%';
    stage.style.overflowY = 'auto';
    stage.style.overflowX = 'hidden';
    var fragment = document.createDocumentFragment();
    for (var p = 0; p < pages.length; p++) {
      var wrapper = document.createElement('div');
      wrapper.className = 'comic-page';
      wrapper.dataset.index = String(p);
      var image = makeImage(p, true);
      var width = Number(pages[p].w);
      var height = Number(pages[p].h);
      if (width > 0 && height > 0) {
        var cssWidth = stage.clientWidth || width;
        wrapper.style.width = '100%';
        wrapper.style.height = Math.max(1, Math.round((cssWidth * height) / width)) + 'px';
        wrapper.style.aspectRatio = width + ' / ' + height;
        image.style.width = '100%';
        image.style.height = '100%';
        image.style.aspectRatio = width + ' / ' + height;
      }
      wrapper.appendChild(image);
      fragment.appendChild(wrapper);
    }
    flow.appendChild(fragment);
  }

  var skipNextScrollReport = false;
  var skipScrollTimer = null;
  function applyPosition(silent) {
    if (state.mode !== 'scroll') {
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
      return;
    }
    var target = flow.querySelector('.comic-page[data-index="' + state.imageIndex + '"]');
    if (target) {
      skipNextScrollReport = !!silent;
      if (skipScrollTimer) clearTimeout(skipScrollTimer);
      if (silent) {
        skipScrollTimer = setTimeout(function () {
          skipNextScrollReport = false;
          skipScrollTimer = null;
        }, 300);
      }
      stage.scrollTop = target.offsetTop;
    }
  }

  function layout(emit) {
    render();
    applyPosition(!emit);
    if (emit) {
      notify();
      report(true);
    }
  }

  function setMode(mode) {
    state.mode = mode === 'spread' || mode === 'horizontal' ? mode : mode === 'vertical' ? 'horizontal' : 'scroll';
    layout(true);
  }

  function goToImageIndex(index, silent) {
    state.imageIndex = clampImageIndex(index);
    if (state.mode === 'spread' || state.mode === 'horizontal') render();
    applyPosition(silent);
    if (!silent) {
      notify();
      report(true);
    }
  }

  function goToPage(page, silent) {
    var target = Number(page);
    if (!Number.isFinite(target)) target = 1;
    target = Math.max(1, Math.round(target));
    if (state.mode === 'spread') {
      var groupIndex = Math.min(state.groups.length, target) - 1;
      var group = state.groups[groupIndex];
      goToImageIndex(group && group.length ? group[0] : state.imageIndex, silent);
    } else {
      goToImageIndex(target - 1, silent);
    }
  }

  function goToFraction(fraction, silent) {
    var value = Number(fraction);
    if (!Number.isFinite(value)) value = 0;
    value = Math.min(1, Math.max(0, value));
    goToImageIndex(Math.round(value * Math.max(0, pages.length - 1)), silent);
  }

  function goToTextFraction(fraction, silent) {
    goToFraction(fraction, silent);
  }

  function goToAnchor(anchor) {
    var match = /^cbz-page-(\d+)$/.exec(String(anchor || ''));
    if (!match) return false;
    var index = Number(match[1]);
    if (index < 0 || index >= pages.length) return false;
    goToImageIndex(index, false);
    return true;
  }

  function next() {
    if (state.mode === 'spread') {
      var groupIndex = currentGroupIndex();
      if (groupIndex < state.groups.length - 1) {
        goToImageIndex(state.groups[groupIndex + 1][0], false);
      }
      return;
    }
    if (state.imageIndex < pages.length - 1) goToImageIndex(state.imageIndex + 1, false);
  }

  function prev() {
    if (state.mode === 'spread') {
      var groupIndex = currentGroupIndex();
      if (groupIndex > 0) goToImageIndex(state.groups[groupIndex - 1][0], false);
      return;
    }
    if (state.imageIndex > 0) goToImageIndex(state.imageIndex - 1, false);
  }

  function notify() {
    if (state.hold) return;
    var info = progressInfo();
    post('easyread:indicator', {
      page: info.page,
      pages: info.pages,
      imageIndex: info.imageIndex,
      label: info.label,
    });
  }

  var reportTimer = null;
  function report(immediate) {
    if (state.hold) return;
    if (reportTimer) clearTimeout(reportTimer);
    var send = function () {
      reportTimer = null;
      if (state.hold) return;
      post('easyread:progress', { info: progressInfo() });
    };
    if (immediate) send();
    else reportTimer = setTimeout(send, 220);
  }

  function setHold(value) {
    state.hold = !!value;
    if (state.hold && reportTimer) {
      clearTimeout(reportTimer);
      reportTimer = null;
    }
    if (!state.hold) notify();
  }

  var wheelAccumulator = 0;
  var wheelTimer = null;
  stage.addEventListener(
    'wheel',
    function (event) {
      if (state.mode === 'scroll') {
        onScroll();
        return;
      }
      event.preventDefault();
      wheelAccumulator += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (wheelTimer) clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () {
        wheelAccumulator = 0;
      }, 200);
      if (Math.abs(wheelAccumulator) > 50) {
        if (wheelAccumulator > 0) next();
        else prev();
        wheelAccumulator = 0;
      }
    },
    { passive: false }
  );

  stage.addEventListener('click', function (event) {
    if (state.mode === 'scroll') return;
    var rect = stage.getBoundingClientRect();
    var ratio = (event.clientX - rect.left) / Math.max(rect.width, 1);
    if (ratio < 0.3) prev();
    else if (ratio > 0.7) next();
  });

  var scrollTimer = null;
  function onScroll() {
    if (state.mode !== 'scroll') return;
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () {
      scrollTimer = null;
      var children = flow.querySelectorAll('.comic-page');
      var best = 0;
      for (var i = 0; i < children.length; i++) {
        if (children[i].offsetTop <= stage.scrollTop + 8) best = Number(children[i].dataset.index);
        else break;
      }
      if (skipNextScrollReport && best === state.imageIndex) {
        skipNextScrollReport = false;
        return;
      }
      skipNextScrollReport = false;
      state.imageIndex = clampImageIndex(best);
      notify();
      report(false);
    }, 120);
  }
  stage.addEventListener('scroll', onScroll, { passive: true });

  function isInteractiveTarget(target) {
    if (!target) return false;
    if (target.isContentEditable) return true;
    if (target.closest) {
      return !!target.closest(
        'input, textarea, select, button, a, [contenteditable], [role="button"], [role="link"], [role="menuitem"], [role="tab"]'
      );
    }
    return /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(target.tagName || '');
  }

  window.addEventListener('keydown', function (event) {
    if (event.defaultPrevented || isInteractiveTarget(event.target)) return;
    if (['ArrowRight', 'PageDown', ' '].includes(event.key)) {
      if (state.mode !== 'scroll') {
        next();
        event.preventDefault();
      }
    } else if (['ArrowLeft', 'PageUp'].includes(event.key)) {
      if (state.mode !== 'scroll') {
        prev();
        event.preventDefault();
      }
    }
  });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    var imageIndex = state.imageIndex;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      state.imageIndex = imageIndex;
      layout(true);
    }, 150);
  });

  window.easyread = {
    kind: 'comic',
    ready: Promise.resolve(true),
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
      return progressInfo();
    },
    hold: setHold,
    setFontSize: function () {},
    setLineHeight: function () {},
    setTheme: function (theme) {
      document.documentElement.setAttribute('data-theme', theme);
    },
    find: function () {
      return { count: 0, index: 0 };
    },
    findNext: function () {
      return { count: 0, index: 0 };
    },
    clearFind: function () {},
    selectionText: function () {
      return '';
    },
    metrics: function () {
      return {
        imageIndex: state.imageIndex,
        groupIndex: currentGroupIndex(),
        groups: state.groups.map(function (group) {
          return group.slice();
        }),
        mode: state.mode,
      };
    },
    relayout: function () {
      layout(true);
    },
  };

  buildGroups();
  try {
    var saved = JSON.parse(window.localStorage.getItem('easyread.readerStyle') || 'null');
    if (saved && saved.theme) document.documentElement.setAttribute('data-theme', saved.theme);
  } catch (error) {
    /* Sandboxed frames have no localStorage; the host applies theme over RPC. */
  }
  layout(false);
  post('easyread:ready', {});
})();

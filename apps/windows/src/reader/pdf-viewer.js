/*
 * PDF viewer built on pdf.js.
 *
 * Every page has a fixed-size placeholder, but only the current page and a
 * small set of its neighbours own a canvas bitmap. Rendering, measurement and
 * search are independently cancellable/generation-checked so stale async work
 * cannot change the current document or reading position.
 */
import * as pdfjsLib from './vendor/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/reader/vendor/pdf.worker.min.mjs';

const stage = document.getElementById('stage');
const flow = document.getElementById('flow');
const host = window.parent !== window ? window.parent : null;

const MAX_CANVASES = 6;
const TEXT_CACHE_LIMIT = 24;
const MEASURE_CONCURRENCY = 2;
const MAX_HITS = 500;

const state = {
  doc: null,
  loadingTask: null,
  mode: 'scroll',
  page: 1,
  pages: 0,
  // Intrinsic PDF dimensions. CSS dimensions are derived from these values.
  pageHeights: [],
  pageWidths: [],
  renders: new Map(),
  visible: new Set(),
  retained: new Set(),
  textCache: new Map(),
  textPending: new Map(),
  measurePending: new Set(),
  measuring: false,
  hits: [],
  hitIndex: -1,
  query: '',
  generation: 0,
  findGeneration: 0,
  hold: false,
  destroyed: false,
};

// ------------------------------------------------------------------ host IPC

function post(type, payload) {
  if (typeof window.__erPost === 'function') {
    window.__erPost(type, payload || {});
    return;
  }
  if (!host) return;
  const message = Object.assign({ type }, payload || {});
  try {
    const query = new URLSearchParams(window.location.search);
    const sessionId = query.get('sessionId') || query.get('session');
    if (sessionId && message.sessionId === undefined) message.sessionId = sessionId;
  } catch {
    /* location.search is always available in the reader shell */
  }
  let targetOrigin = 'easyread://local';
  try {
    const refOrigin = new URL(document.referrer).origin;
    if (refOrigin && refOrigin !== 'null') targetOrigin = refOrigin;
  } catch {
    /* keep the canonical host origin */
  }
  host.postMessage(message, targetOrigin);
}

function notify() {
  if (state.hold || state.destroyed) return;
  post('easyread:indicator', { page: state.page, pages: state.pages });
}

function progressFraction() {
  if (state.pages <= 1) return 0;
  return Math.min(1, Math.max(0, (state.page - 1) / (state.pages - 1)));
}

let reportTimer = null;
function clearReportTimer() {
  if (reportTimer) clearTimeout(reportTimer);
  reportTimer = null;
}

function report(immediate) {
  if (state.hold || state.destroyed) return;
  clearReportTimer();
  const send = () => {
    reportTimer = null;
    // A delayed report may run after restoration has started again.
    if (state.hold || state.destroyed) return;
    post('easyread:progress', {
      info: {
        page: state.page,
        pages: state.pages,
        fraction: progressFraction(),
        textFraction: progressFraction(),
        snippet: `第 ${state.page} 页`,
      },
    });
  };
  if (immediate) send();
  else reportTimer = setTimeout(send, 180);
}

function setHold(value) {
  state.hold = !!value;
  if (state.hold) {
    clearReportTimer();
    return;
  }
  // Never replay snapshots queued before/during a hold: only the restored
  // position is visible to the host now.
  notify();
  report(true);
}

// --------------------------------------------------------------- page layout

function targetWidth() {
  const available = stage.clientWidth;
  return Math.min(Math.max(420, available - 40), 980);
}

function cssHeightFor(index, width) {
  const pageWidth = state.pageWidths[index] || 612;
  const pageHeight = state.pageHeights[index] || 792;
  return Math.max(1, Math.round((pageHeight / pageWidth) * width));
}

function currentPageFromScroll() {
  const top = stage.scrollTop;
  let low = 0;
  let high = flow.children.length - 1;
  let best = 0;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (flow.children[middle].offsetTop <= top + 12) {
      best = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return Math.min(state.pages, best + 1);
}

// ----------------------------------------------------------- canvas lifetime

function isRenderingCancelled(error) {
  return !!error && (error.name === 'RenderingCancelledException' || String(error).includes('RenderingCancelledException'));
}

function cancelRender(index) {
  const entry = state.renders.get(index);
  if (!entry) return;
  entry.cancelled = true;
  if (entry.task) {
    try {
      entry.task.cancel();
    } catch {
      /* an already-settled RenderTask needs no further cleanup */
    }
  }
  if (state.renders.get(index) === entry) state.renders.delete(index);
}

function releasePage(index) {
  cancelRender(index);
  state.retained.delete(index);
  const wrapper = flow.children[index];
  if (!wrapper) return;
  const canvas = wrapper.querySelector('canvas');
  if (canvas) canvas.remove();
  const layer = wrapper.querySelector('.pdf-hits');
  if (layer) layer.remove();
  wrapper.dataset.rendered = '';
  wrapper.dataset.retained = '0';
}

function renderIsCurrent(index, entry, token, doc) {
  return (
    !state.destroyed &&
    !entry.cancelled &&
    token === state.generation &&
    doc === state.doc &&
    state.renders.get(index) === entry
  );
}

function failRender(index, entry) {
  if (state.renders.get(index) !== entry) return;
  state.renders.delete(index);
  state.retained.delete(index);
  if (entry.canvas) entry.canvas.remove();
  const wrapper = flow.children[index];
  if (wrapper) {
    wrapper.dataset.rendered = '';
    wrapper.dataset.retained = '0';
  }
}

async function renderPage(index, wrapper) {
  const doc = state.doc;
  if (!doc || state.destroyed || !wrapper) return false;
  const cssWidth = wrapper.clientWidth || parseFloat(wrapper.style.width) || targetWidth();
  const cssHeight = wrapper.clientHeight || parseFloat(wrapper.style.height) || 1;
  const token = state.generation;
  const key = `${token}:${cssWidth}:${cssHeight}`;
  const previous = state.renders.get(index);
  if (previous && previous.key === key && !previous.cancelled) return previous.promise;

  // A replacement must cancel the old RenderTask before touching its canvas.
  cancelRender(index);
  const entry = {
    key,
    cancelled: false,
    task: null,
    canvas: null,
    cssViewport: null,
    promise: null,
  };
  entry.promise = (async () => {
    try {
      const page = await doc.getPage(index + 1);
      if (!renderIsCurrent(index, entry, token, doc)) return false;

      const base = page.getViewport({ scale: 1 });
      const scale = cssWidth / base.width;
      const cssViewport = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelViewport = page.getViewport({ scale: scale * dpr });
      entry.cssViewport = cssViewport;

      let canvas = wrapper.querySelector('canvas');
      if (!canvas) {
        canvas = document.createElement('canvas');
        wrapper.appendChild(canvas);
      }
      entry.canvas = canvas;
      state.retained.add(index);
      wrapper.dataset.retained = '1';
      canvas.width = Math.max(1, Math.round(pixelViewport.width));
      canvas.height = Math.max(1, Math.round(pixelViewport.height));
      // The bitmap is DPR-sized, but its CSS box must exactly match the fixed
      // placeholder so allocating/releasing it never changes scroll layout.
      canvas.style.width = cssWidth + 'px';
      canvas.style.height = cssHeight + 'px';

      const context = canvas.getContext('2d', { alpha: false });
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      const task = page.render({ canvasContext: context, viewport: pixelViewport });
      entry.task = task;
      try {
        await task.promise;
      } catch (error) {
        if (!renderIsCurrent(index, entry, token, doc)) return false;
        if (!isRenderingCancelled(error)) console.warn('[pdf] render failed', index, error);
        failRender(index, entry);
        return false;
      }

      // In particular, an obsolete task must not mark a page rendered or draw
      // highlights belonging to a newer generation.
      if (!renderIsCurrent(index, entry, token, doc)) return false;
      wrapper.dataset.rendered = '1';
      wrapper.dataset.retained = '1';
      if (state.hits.length) drawHighlight(index, state.findGeneration);
      return true;
    } catch (error) {
      if (renderIsCurrent(index, entry, token, doc)) {
        if (!isRenderingCancelled(error)) console.warn('[pdf] page failed', index, error);
        failRender(index, entry);
      }
      return false;
    }
  })();
  state.renders.set(index, entry);
  return entry.promise;
}

function reconcileCanvases() {
  if (state.destroyed || !state.pages) return;
  const desired = new Set();
  const current = state.page - 1;
  const add = (index) => {
    if (desired.size >= MAX_CANVASES) return;
    if (index >= 0 && index < state.pages && flow.children[index]) desired.add(index);
  };

  add(current);
  add(current - 1);
  add(current + 1);
  const visible = Array.from(state.visible).sort((a, b) => {
    const distance = Math.abs(a - current) - Math.abs(b - current);
    return distance || a - b;
  });
  for (const index of visible) add(index);
  for (const index of visible) {
    if (state.visible.has(index - 1)) add(index - 1);
    if (state.visible.has(index + 1)) add(index + 1);
  }

  const active = new Set([...state.retained, ...state.renders.keys()]);
  for (const index of active) {
    if (!desired.has(index)) releasePage(index);
  }
  for (const index of desired) {
    const wrapper = flow.children[index];
    if (wrapper && wrapper.dataset.rendered !== '1') void renderPage(index, wrapper);
  }
}

let observer = null;
function observePages() {
  if (observer) observer.disconnect();
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const index = Number(entry.target.dataset.index);
        if (entry.isIntersecting) state.visible.add(index);
        else state.visible.delete(index);
      }
      // Visibility describes observation only. Bitmap ownership is decided by
      // the bounded retention set, never by visible.size.
      reconcileCanvases();
    },
    { root: stage, rootMargin: '700px 0px' }
  );
  for (const child of flow.children) observer.observe(child);
}

// --------------------------------------------------------- bounded measuring

function takeMeasurementIndex() {
  const current = state.page - 1;
  const priority = [current, current - 1, current + 1, current - 2, current + 2];
  const visible = Array.from(state.visible).sort((a, b) => Math.abs(a - current) - Math.abs(b - current));
  priority.push(...visible);
  for (const index of priority) {
    if (state.measurePending.has(index)) {
      state.measurePending.delete(index);
      return index;
    }
  }
  const next = state.measurePending.values().next();
  if (next.done) return -1;
  state.measurePending.delete(next.value);
  return next.value;
}

function applyMeasurement(index, page, doc) {
  if (state.destroyed || doc !== state.doc) return;
  const view = page.getViewport({ scale: 1 });
  if (!(view.width > 0) || !(view.height > 0)) return;
  const wrapper = flow.children[index];
  if (!wrapper) return;
  const oldHeight = parseFloat(wrapper.style.height) || cssHeightFor(index, targetWidth());
  state.pageWidths[index] = view.width;
  state.pageHeights[index] = view.height;
  const newHeight = cssHeightFor(index, targetWidth());
  wrapper.style.height = newHeight + 'px';

  // Growing/shrinking a page above the reader must not move the current page
  // under the viewport. Concurrent workers each apply their own delta.
  if (index < state.page - 1 && newHeight !== oldHeight) {
    stage.scrollTop = Math.max(0, stage.scrollTop + newHeight - oldHeight);
  }
}

async function measureWorker(doc) {
  while (!state.destroyed && state.doc === doc) {
    const index = takeMeasurementIndex();
    if (index < 0) return;
    try {
      const page = await doc.getPage(index + 1);
      if (state.destroyed || state.doc !== doc) return;
      applyMeasurement(index, page, doc);
    } catch (error) {
      if (!state.destroyed && state.doc === doc) console.warn('[pdf] measure failed', index, error);
    }
  }
}

function startMeasuring() {
  if (state.measuring || !state.doc || !state.measurePending.size) return;
  state.measuring = true;
  const count = Math.min(MEASURE_CONCURRENCY, state.measurePending.size);
  const workers = [];
  for (let i = 0; i < count; i++) workers.push(measureWorker(state.doc));
  void Promise.all(workers).then(() => {
    if (!state.destroyed) state.measuring = false;
  });
}

// ---------------------------------------------------------------------- open

async function open(url) {
  const loadingTask = pdfjsLib.getDocument({
    url,
    cMapUrl: '/reader/vendor/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/reader/vendor/standard_fonts/',
    enableXfa: true,
  });
  state.loadingTask = loadingTask;
  const doc = await loadingTask.promise;
  if (state.destroyed) {
    try {
      await doc.destroy();
    } catch {
      /* pagehide may already have destroyed the loading task */
    }
    return false;
  }
  state.doc = doc;
  state.pages = doc.numPages;

  // Only page 1 is needed before ready. All remaining measurements run through
  // two workers and are continually reprioritised around the restored page.
  const first = await doc.getPage(1);
  if (state.destroyed || state.doc !== doc) return false;
  const base = first.getViewport({ scale: 1 });
  state.pageWidths = new Array(state.pages).fill(base.width);
  state.pageHeights = new Array(state.pages).fill(base.height);

  const width = targetWidth();
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < state.pages; i++) {
    const wrapper = document.createElement('div');
    wrapper.className = 'pdf-page';
    wrapper.dataset.index = String(i);
    wrapper.dataset.rendered = '';
    wrapper.dataset.retained = '0';
    wrapper.style.width = width + 'px';
    wrapper.style.height = cssHeightFor(i, width) + 'px';
    const label = document.createElement('span');
    label.className = 'pdf-page-number';
    label.textContent = String(i + 1);
    wrapper.appendChild(label);
    fragment.appendChild(wrapper);
  }
  flow.innerHTML = '';
  flow.appendChild(fragment);
  flow.style.width = '100%';
  flow.style.overflowAnchor = 'none';

  for (let i = 1; i < state.pages; i++) state.measurePending.add(i);
  observePages();
  startMeasuring();
  reconcileCanvases();
  notify();
  report(true);
  return true;
}

// ------------------------------------------------------------------ position

function goToPage(page, silent) {
  if (!state.pages || state.destroyed) return;
  const target = Math.min(state.pages, Math.max(1, Math.round(page)));
  state.page = target;
  const wrapper = flow.children[target - 1];
  if (wrapper) stage.scrollTop = Math.max(0, wrapper.offsetTop - (state.mode === 'scroll' ? 6 : 0));
  reconcileCanvases();
  if (!silent) {
    notify();
    report(true);
  }
}

function goToFraction(fraction, silent) {
  const value = Number(fraction);
  goToPage(Math.round((Number.isFinite(value) ? value : 0) * (state.pages - 1)) + 1, silent);
}

function setMode(mode) {
  state.mode = mode === 'horizontal' || mode === 'vertical' ? 'paged' : 'scroll';
  stage.style.overflowY = 'auto';
  stage.style.overflowX = 'hidden';
  // Mode changes never synthesise page 1, including while restoration is held.
  goToPage(state.page, true);
  report(true);
}

function relayout() {
  if (!state.doc || state.destroyed) return;
  const current = state.page;
  state.generation++;
  const active = new Set([...state.retained, ...state.renders.keys()]);
  for (const index of active) releasePage(index);

  const width = targetWidth();
  for (let i = 0; i < state.pages; i++) {
    const wrapper = flow.children[i];
    if (!wrapper) continue;
    wrapper.style.width = width + 'px';
    wrapper.style.height = cssHeightFor(i, width) + 'px';
  }
  goToPage(current, true);
  notify();
  report(false);
}

// -------------------------------------------------------------------- search

function cachedText(index) {
  if (!state.textCache.has(index)) return null;
  const items = state.textCache.get(index);
  state.textCache.delete(index);
  state.textCache.set(index, items);
  return items;
}

function cacheText(index, items) {
  state.textCache.delete(index);
  state.textCache.set(index, items);
  while (state.textCache.size > TEXT_CACHE_LIMIT) {
    const oldest = state.textCache.keys().next().value;
    state.textCache.delete(oldest);
  }
}

async function pageText(index) {
  const cached = cachedText(index);
  if (cached) return cached;
  const doc = state.doc;
  if (!doc || state.destroyed) return [];
  const existing = state.textPending.get(index);
  if (existing && existing.doc === doc) return existing.promise;

  const entry = { doc, promise: null };
  entry.promise = (async () => {
    const page = await doc.getPage(index + 1);
    if (state.destroyed || state.doc !== doc) return [];
    const content = await page.getTextContent();
    if (state.destroyed || state.doc !== doc) return [];
    const items = content.items
      .filter((item) => item.str && item.str.length)
      .map((item) => ({
        str: item.str,
        transform: item.transform,
        width: item.width,
        height: item.height,
      }));
    cacheText(index, items);
    return items;
  })();
  state.textPending.set(index, entry);
  try {
    return await entry.promise;
  } finally {
    if (state.textPending.get(index) === entry) state.textPending.delete(index);
  }
}

function pageHits(items, pageIndex, needle, output) {
  const spans = [];
  let combined = '';
  for (const item of items) {
    const start = combined.length;
    combined += item.str;
    spans.push({ item, start, end: combined.length });
  }
  const lower = combined.toLowerCase();
  let from = 0;
  while (output.length < MAX_HITS) {
    const at = lower.indexOf(needle, from);
    if (at < 0) return;
    const end = at + needle.length;
    const parts = [];
    for (const span of spans) {
      if (span.end <= at) continue;
      if (span.start >= end) break;
      const start = Math.max(0, at - span.start);
      const partEnd = Math.min(span.item.str.length, end - span.start);
      if (partEnd <= start) continue;
      const length = span.item.str.length;
      parts.push({
        item: span.item,
        start,
        length: partEnd - start,
        ratioStart: Math.min(1, Math.max(0, start / Math.max(length, 1))),
        ratioEnd: Math.min(1, Math.max(0, partEnd / Math.max(length, 1))),
      });
    }
    if (parts.length) output.push({ page: pageIndex, parts });
    from = at + Math.max(needle.length, 1);
  }
}

function staleFindResult(token) {
  return { count: 0, index: 0, generation: token, stale: true };
}

function findIsCurrent(token, doc) {
  return !state.destroyed && token === state.findGeneration && doc === state.doc;
}

async function find(query) {
  clearFind();
  const token = state.findGeneration;
  const doc = state.doc;
  const value = String(query || '');
  if (!value || !doc) return { count: 0, index: 0, generation: token };
  state.query = value;
  const needle = value.toLowerCase();
  const hits = [];
  const order = [];
  for (let i = state.page - 1; i < state.pages; i++) order.push(i);
  for (let i = 0; i < state.page - 1; i++) order.push(i);

  for (const pageIndex of order) {
    if (!findIsCurrent(token, doc)) return staleFindResult(token);
    let items;
    try {
      items = await pageText(pageIndex);
    } catch (error) {
      if (!findIsCurrent(token, doc)) return staleFindResult(token);
      console.warn('[pdf] search failed', pageIndex, error);
      continue;
    }
    if (!findIsCurrent(token, doc)) return staleFindResult(token);
    pageHits(items, pageIndex, needle, hits);
    if (hits.length >= MAX_HITS) break;
  }

  if (!findIsCurrent(token, doc)) return staleFindResult(token);
  state.hits = hits;
  if (hits.length) await focusHit(0, token);
  if (!findIsCurrent(token, doc)) return staleFindResult(token);
  return { count: hits.length, index: hits.length ? 1 : 0, generation: token };
}

async function focusHit(index, token) {
  const findToken = token === undefined ? state.findGeneration : token;
  const doc = state.doc;
  const hit = state.hits[index];
  if (!hit || !findIsCurrent(findToken, doc)) return false;
  state.hitIndex = index;
  goToPage(hit.page + 1, true);
  await renderPage(hit.page, flow.children[hit.page]);
  if (!findIsCurrent(findToken, doc) || state.hits[index] !== hit) return false;
  drawHighlight(hit.page, findToken);
  notify();
  report(true);
  return true;
}

async function findNext(direction) {
  const token = state.findGeneration;
  if (!state.hits.length) return { count: 0, index: 0, generation: token };
  let next = state.hitIndex + (direction >= 0 ? 1 : -1);
  if (next < 0) next = state.hits.length - 1;
  if (next >= state.hits.length) next = 0;
  await focusHit(next, token);
  if (token !== state.findGeneration || state.destroyed) return staleFindResult(token);
  return { count: state.hits.length, index: next + 1, generation: token };
}

function clearFind() {
  state.findGeneration++;
  state.hits = [];
  state.hitIndex = -1;
  state.query = '';
  for (const wrapper of flow.children) {
    const layer = wrapper.querySelector('.pdf-hits');
    if (layer) layer.remove();
  }
}

function finiteBox(left, top, width, height) {
  if (![left, top, width, height].every(Number.isFinite)) return null;
  return { left, top, width: Math.max(2, width), height: Math.max(2, height) };
}

function highlightBox(part, viewport) {
  const item = part.item;
  const transform = item.transform;
  if (!transform || transform.length < 6) return null;
  const tx = pdfjsLib.Util.transform(viewport.transform, transform);
  if (!tx || tx.length < 6 || !Array.from(tx).every(Number.isFinite)) return null;

  const ratioStart = Number.isFinite(part.ratioStart) ? Math.min(1, Math.max(0, part.ratioStart)) : 0;
  const ratioEnd = Number.isFinite(part.ratioEnd) ? Math.min(1, Math.max(0, part.ratioEnd)) : 1;
  const horizontalScale = Math.hypot(transform[0], transform[1]);
  const fallbackWidth = Math.max(1, item.str.length) * (horizontalScale || 12) * 0.5;
  const itemWidth = Number.isFinite(item.width) && item.width > 0 ? item.width : fallbackWidth;
  // item.width is already in PDF user units. Dividing by the item transform's
  // font scale turns a substring advance into a matrix distance; applying the
  // combined viewport matrix then handles rotation without another DPR scale.
  const unit = horizontalScale || 1;
  const advance0 = (itemWidth * ratioStart) / unit;
  const advance1 = (itemWidth * Math.max(ratioStart, ratioEnd)) / unit;
  const x0 = tx[4] + tx[0] * advance0;
  const y0 = tx[5] + tx[1] * advance0;
  const x1 = tx[4] + tx[0] * advance1;
  const y1 = tx[5] + tx[1] * advance1;

  const matrixHeight = Math.hypot(tx[2], tx[3]);
  const itemHeight = Number.isFinite(item.height) ? Math.abs(item.height * viewport.scale) : 0;
  const fontHeight = matrixHeight || itemHeight || 12;
  let upX = 0;
  let upY = -fontHeight;
  if (matrixHeight > 0) {
    upX = (tx[2] / matrixHeight) * fontHeight;
    upY = (tx[3] / matrixHeight) * fontHeight;
  }
  // Form a text quad around the baseline. Its axis-aligned bounds work for
  // ordinary Y-flipped text as well as 90/180/270-degree transforms.
  const xs = [x0 + upX, x1 + upX, x0 - upX * 0.18, x1 - upX * 0.18];
  const ys = [y0 + upY, y1 + upY, y0 - upY * 0.18, y1 - upY * 0.18];
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return finiteBox(left, top, Math.max(...xs) - left, Math.max(...ys) - top);
}

function drawHighlight(pageIndex, token) {
  if (token !== undefined && token !== state.findGeneration) return;
  const wrapper = flow.children[pageIndex];
  const entry = state.renders.get(pageIndex);
  if (!wrapper || !entry || !entry.cssViewport || entry.cancelled) return;
  const canvas = wrapper.querySelector('canvas');
  if (!canvas || canvas.width <= 1 || wrapper.dataset.rendered !== '1') return;
  let layer = wrapper.querySelector('.pdf-hits');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'pdf-hits';
    layer.style.position = 'absolute';
    layer.style.inset = '0';
    layer.style.pointerEvents = 'none';
    wrapper.appendChild(layer);
  }
  layer.innerHTML = '';

  for (const hit of state.hits) {
    if (hit.page !== pageIndex) continue;
    for (const part of hit.parts) {
      const box = highlightBox(part, entry.cssViewport);
      if (!box) continue;
      const element = document.createElement('div');
      element.style.position = 'absolute';
      element.style.left = box.left + 'px';
      element.style.top = box.top + 'px';
      element.style.width = box.width + 'px';
      element.style.height = box.height + 'px';
      element.style.background = 'rgba(240,176,74,0.55)';
      element.style.borderRadius = '2px';
      layer.appendChild(element);
    }
  }
}

// -------------------------------------------------------------------- outline

async function outline() {
  const doc = state.doc;
  if (!doc) return [];
  const result = [];
  const walk = async (items, level) => {
    for (const item of items || []) {
      if (state.destroyed || state.doc !== doc) return;
      let pageIndex = null;
      try {
        if (item.dest) {
          const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
          if (state.destroyed || state.doc !== doc) return;
          if (dest && dest[0]) pageIndex = (await doc.getPageIndex(dest[0])) + 1;
        }
      } catch {
        pageIndex = null;
      }
      if (state.destroyed || state.doc !== doc) return;
      if (item.title) result.push({ title: item.title.trim(), page: pageIndex, level: Math.min(level, 3) });
      if (item.items && item.items.length) await walk(item.items, level + 1);
    }
  };
  const items = await doc.getOutline();
  if (state.destroyed || state.doc !== doc) return [];
  await walk(items, 0);
  return state.destroyed || state.doc !== doc ? [] : result;
}

// --------------------------------------------------------------------- events

let scrollTimer = null;
stage.addEventListener(
  'scroll',
  () => {
    if (state.destroyed) return;
    if (state.mode === 'scroll') {
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        if (state.destroyed) return;
        const page = currentPageFromScroll();
        if (page !== state.page) {
          state.page = page;
          reconcileCanvases();
          notify();
        }
        report(false);
      }, 90);
    }
    const centre = stage.scrollTop + stage.clientHeight / 2;
    for (let i = 0; i < flow.children.length; i++) {
      const child = flow.children[i];
      if (child.offsetTop <= centre && child.offsetTop + child.offsetHeight > centre) {
        if (state.mode !== 'scroll' && i + 1 !== state.page) {
          state.page = i + 1;
          reconcileCanvases();
          notify();
          report(false);
        }
        if (child.dataset.rendered !== '1') void renderPage(i, child);
        break;
      }
    }
  },
  { passive: true }
);

let resizeTimer = null;
window.addEventListener('resize', () => {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(relayout, 200);
});

window.addEventListener('keydown', (event) => {
  const target = event.target;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
  if (['ArrowRight', 'PageDown', ' '].includes(event.key)) {
    if (state.pages) goToPage(state.page + 1);
    event.preventDefault();
  } else if (['ArrowLeft', 'PageUp'].includes(event.key)) {
    if (state.pages) goToPage(state.page - 1);
    event.preventDefault();
  }
});

let destroyPromise = null;
function destroy() {
  if (destroyPromise) return destroyPromise;
  destroyPromise = (async () => {
    state.destroyed = true;
    state.generation++;
    state.findGeneration++;
    clearReportTimer();
    if (scrollTimer) clearTimeout(scrollTimer);
    if (resizeTimer) clearTimeout(resizeTimer);
    if (observer) observer.disconnect();
    observer = null;

    const active = new Set([...state.retained, ...state.renders.keys()]);
    for (const index of active) releasePage(index);
    state.visible.clear();
    state.retained.clear();
    state.renders.clear();
    state.textCache.clear();
    state.textPending.clear();
    state.measurePending.clear();

    const doc = state.doc;
    const loadingTask = state.loadingTask;
    state.doc = null;
    state.loadingTask = null;
    if (doc) {
      try {
        await doc.destroy();
      } catch {
        /* idempotent teardown */
      }
    }
    if (loadingTask && loadingTask !== doc) {
      try {
        await loadingTask.destroy();
      } catch {
        /* doc.destroy() normally destroys the same worker/loading task */
      }
    }
  })();
  return destroyPromise;
}

window.addEventListener('pagehide', () => {
  void destroy();
});

window.easyread = {
  kind: 'pdf',
  ready: Promise.resolve(true),
  setMode,
  getMode: () => state.mode,
  next: () => goToPage(state.page + 1),
  prev: () => goToPage(state.page - 1),
  goToPage,
  goToFraction,
  goToTextFraction: goToFraction,
  goToAnchor: () => false,
  getProgress: () => ({
    page: state.page,
    pages: state.pages,
    fraction: progressFraction(),
    textFraction: progressFraction(),
    snippet: `第 ${state.page} 页`,
  }),
  hold: setHold,
  setFontSize: () => {},
  setLineHeight: () => {},
  setTheme: (theme) => document.documentElement.setAttribute('data-theme', theme),
  find,
  findNext,
  clearFind,
  selectionText: () => '',
  outline,
  relayout,
};

(async function boot() {
  try {
    const saved = JSON.parse(window.localStorage.getItem('easyread.readerStyle') || 'null');
    if (saved && saved.theme) document.documentElement.setAttribute('data-theme', saved.theme);
  } catch {
    /* no stored style */
  }
  try {
    const opened = await open(window.__PDF_SOURCE__);
    if (opened && !state.destroyed) post('easyread:ready', {});
  } catch (error) {
    if (state.destroyed) return;
    console.error('[pdf] open failed', error);
    flow.innerHTML = '<div class="pdf-hint">无法打开这个 PDF 文件</div>';
    await destroy();
    post('easyread:error', { message: String(error && error.message ? error.message : error) });
  }
})();

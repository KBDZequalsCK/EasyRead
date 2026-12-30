/*
 * PDF cover renderer.
 *
 * A PDF has no embedded cover image, so the shelf draws page 1 instead. The
 * rasterising happens here — in Chromium, with the pdf.js build the reader
 * already ships — and the result is handed back to the main process, which
 * caches it next to the other covers. Only one page is rendered at a time so a
 * shelf full of PDFs cannot stall scrolling.
 */
(function () {
  'use strict';

  var modulePromise = null;
  var queue = Promise.resolve();
  var cache = new Map();
  var pending = new Map();
  var versions = new Map();
  var MAX_CACHE_ENTRIES = 32;
  var FAILURE_TTL = 30 * 1000;

  function cached(key) {
    if (!cache.has(key)) return { hit: false, value: null };
    var entry = cache.get(key);
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      cache.delete(key);
      return { hit: false, value: null };
    }
    // Map insertion order is the LRU order for both successes and failures.
    cache.delete(key);
    cache.set(key, entry);
    return { hit: true, value: entry.value };
  }

  function store(key, value) {
    cache.delete(key);
    cache.set(key, {
      value: value,
      // A missing/broken PDF may be fixed or become available later. Negative
      // results therefore expire instead of poisoning this path forever.
      expiresAt: value ? 0 : Date.now() + FAILURE_TTL,
    });
    while (cache.size > MAX_CACHE_ENTRIES) {
      cache.delete(cache.keys().next().value);
    }
  }

  function invalidate(path) {
    cache.delete(path);
    pending.delete(path);
    versions.set(path, (versions.get(path) || 0) + 1);
  }

  function loadPdfjs() {
    if (!modulePromise) {
      modulePromise = import('/reader/vendor/pdf.min.mjs').then(function (pdfjs) {
        pdfjs.GlobalWorkerOptions.workerSrc = '/reader/vendor/pdf.worker.min.mjs';
        return pdfjs;
      });
    }
    return modulePromise;
  }

  function enqueue(task) {
    var run = queue.then(task, task);
    queue = run.then(
      function () {},
      function () {}
    );
    return run;
  }

  async function renderPageOne(book) {
    var payload = await window.easyread.readForCover({ path: book.path });
    if (!payload) return null;
    var data = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
    if (data.length < 1024) return null;

    var pdfjs = await loadPdfjs();
    var doc = await pdfjs.getDocument({
      data: data,
      cMapUrl: '/reader/vendor/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/reader/vendor/standard_fonts/',
      isEvalSupported: false,
    }).promise;

    try {
      var page = await doc.getPage(1);
      var base = page.getViewport({ scale: 1 });
      var width = 420;
      var viewport = page.getViewport({ scale: width / base.width });
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      var context = canvas.getContext('2d', { alpha: false });
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport: viewport }).promise;
      var dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      canvas.width = 1;
      canvas.height = 1;
      return dataUrl;
    } finally {
      try {
        await doc.destroy();
      } catch (error) {
        /* already destroyed */
      }
    }
  }

  /** Resolve to a data URL for page 1, or null when the PDF cannot be drawn. */
  function render(book) {
    var key = book.path;
    var hit = cached(key);
    if (hit.hit) return Promise.resolve(hit.value);
    if (pending.has(key)) return pending.get(key);

    var version = versions.get(key) || 0;
    var promise = enqueue(function () {
      return renderPageOne(book);
    })
      .then(function (dataUrl) {
        if ((versions.get(key) || 0) === version) {
          store(key, dataUrl || null);
          if (dataUrl) window.easyread.saveCover({ path: key, dataUrl: dataUrl });
        }
        if (pending.get(key) === promise) pending.delete(key);
        return dataUrl || null;
      })
      .catch(function () {
        if ((versions.get(key) || 0) === version) store(key, null);
        if (pending.get(key) === promise) pending.delete(key);
        return null;
      });

    pending.set(key, promise);
    return promise;
  }

  window.PdfCover = { render: render, invalidate: invalidate };
})();

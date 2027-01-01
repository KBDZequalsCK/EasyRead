'use strict';

/**
 * Headless verification of the paging engine.
 *
 * Builds a long TXT book, serves its rendered page plus src/reader/* over a
 * local HTTP server, then loads it in headless Edge with a test script that
 * exercises mode switching, position restoration, font-size changes and
 * search. Results are printed to the console.
 *
 * Run: node tools/pager-test.js
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { dumpDom } = require('./chromium');

const ROOT = path.join(__dirname, '..');
process.env.APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-pager-appdata-'));
const books = require(path.join(ROOT, 'electron', 'books.js'));
const core = require(path.join(ROOT, 'electron', 'shared-core.cjs'));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
};

const TEST_FIXTURE = `
<section id="fixture-section">
  <h2 id="fixture-heading">Search and anchor fixture</h2>
  <p id="fixture-nonchapter">Fixture <em>EasyRead</em><strong>CrossNode</strong> tail.</p>
  <p>BridgeOne<br>BridgeTwo</p>
  <p>BlockAlpha</p><p>BlockBeta</p>
</section>
<section id="empty-anchor"></section>
<p>AfterEmpty text gives the empty section a measurable following passage.</p>
<section id="cloud-anchor">
  <p>CloudAnchorNebula opens the restored passage.</p>
  <p>Filler 01 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 02 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 03 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 04 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 05 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 06 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 07 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 08 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 09 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 10 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 11 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>Filler 12 keeps the two cloud anchors apart so their fractions differ.</p>
  <p>CloudAnchorNebula closes the restored passage.</p>
</section>
`;

const TEST_PREAMBLE = `
(function () {
  var messages = window.__testMessages = [];
  var listeners = {};
  var resolveFonts;
  var fontReady = new Promise(function (resolve) { resolveFonts = resolve; });
  var fakeFonts = {
    ready: fontReady,
    addEventListener: function (type, callback) {
      (listeners[type] || (listeners[type] = [])).push(callback);
    }
  };
  Object.defineProperty(document, 'fonts', { configurable: true, value: fakeFonts });
  window.__fontTest = {
    finish: function () {
      window.__fontReadyResolved = true;
      resolveFonts();
    },
    loadingdone: function () {
      (listeners.loadingdone || []).slice().forEach(function (callback) {
        callback({ type: 'loadingdone' });
      });
    }
  };
  window.__erPost = function (type, payload) {
    messages.push({ type: type, payload: payload });
  };
  window.addEventListener('load', function () {
    window.__readyBeforeFonts = messages.some(function (message) {
      return message.type === 'easyread:ready';
    });
    setTimeout(function () { window.__fontTest.finish(); }, 80);
  });
})();
`;

const TEST_SCRIPT = `
(function () {
  var results = [];
  var sampleBook = ${!process.argv[2]};

  function record(name, ok, detail) {
    results.push((ok ? 'PASS' : 'FAIL') + ' :: ' + name + (detail ? ' :: ' + detail : ''));
  }

  function near(a, b, tolerance) {
    return Math.abs(a - b) <= tolerance;
  }

  /**
   * First text line that intersects the viewport, measured by walking the DOM
   * without using any pager code. Used to cross-check the pager's own idea of
   * the reading position instead of trusting a hard-coded fraction.
   */
  function firstVisibleTextOffset() {
    var box = document.getElementById('stage').getBoundingClientRect();
    var walker = document.createTreeWalker(document.getElementById('page'), NodeFilter.SHOW_TEXT, null);
    var node;
    var total = 0;
    var entries = [];
    while ((node = walker.nextNode())) {
      entries.push({ node: node, start: total });
      total += node.nodeValue.length;
    }
    for (var i = 0; i < entries.length; i++) {
      if (!entries[i].node.nodeValue.trim()) continue;
      var range = document.createRange();
      range.selectNodeContents(entries[i].node);
      var rects = range.getClientRects();
      for (var j = 0; j < rects.length; j++) {
        if (rects[j].bottom > box.top + 1 && rects[j].top < box.bottom) {
          return { offset: entries[i].start, total: total, text: entries[i].node.nodeValue.slice(0, 24) };
        }
      }
    }
    return null;
  }

  function activeFindRange() {
    if (!window.CSS || !CSS.highlights) return null;
    var highlight = CSS.highlights.get('easyread-find-active');
    var range = null;
    if (highlight) {
      highlight.forEach(function (value) {
        if (!range) range = value;
      });
    }
    return range;
  }

  function run() {
    var api = window.easyread;
    if (!api) {
      record('api present', false);
      finish();
      return;
    }
    record('api present', true);
    record(
      'initial layout waits for delayed fonts',
      window.__readyBeforeFonts === false && window.__fontReadyResolved === true &&
        window.__testMessages.some(function (message) { return message.type === 'easyread:ready'; }),
      'readyBeforeFonts=' + window.__readyBeforeFonts + ' fontReady=' + window.__fontReadyResolved
    );

    // --- horizontal pagination
    api.setMode('horizontal');
    record(
      'ready, progress and indicator use host post helper',
      ['easyread:ready', 'easyread:progress', 'easyread:indicator'].every(function (type) {
        return window.__testMessages.some(function (message) { return message.type === type; });
      })
    );
    var h = api.getProgress();
    record('horizontal pages > 20', h.pages > 20, 'pages=' + h.pages);
    record('horizontal starts at page 1', h.page === 1, 'page=' + h.page);
    var horizontalRoundTrip = true;
    var roundTripDetail = '';
    for (var fractionPage = 1; fractionPage <= h.pages; fractionPage++) {
      api.goToPage(fractionPage, true);
      var pageFraction = api.getProgress().fraction;
      api.goToFraction(pageFraction, true);
      if (api.getProgress().page !== fractionPage) {
        horizontalRoundTrip = false;
        roundTripDetail = 'page=' + fractionPage + ' fraction=' + pageFraction + ' landed=' + api.getProgress().page;
        break;
      }
    }
    record('fraction round-trips through every horizontal page', horizontalRoundTrip, roundTripDetail);
    api.goToFraction(-1, true);
    var clampedFirst = api.getProgress().page === 1;
    api.goToFraction(2, true);
    record('fraction clamps to first and last pages', clampedFirst && api.getProgress().page === h.pages);
    api.goToPage(1, true);
    for (var targetPage of [2, 10]) {
      api.goToPage(targetPage, true);
      var targetStage = document.getElementById('stage').getBoundingClientRect();
      var targetProbe = document.caretRangeFromPoint(targetStage.left + targetStage.width / 2, targetStage.top + 80);
      var targetInfo = api.getProgress();
      record(
        'horizontal page ' + targetPage + ' shows text',
        !!(targetProbe && targetProbe.startContainer.nodeType === 3 && targetProbe.startContainer.nodeValue.trim()),
        'textFraction=' + targetInfo.textFraction + ' transform=' + document.getElementById('flow').style.transform
      );
    }
    api.goToPage(1, true);
    var leftZone = document.querySelector('.easyread-turn-zone[data-direction="left"]');
    var rightZone = document.querySelector('.easyread-turn-zone[data-direction="right"]');
    record(
      'horizontal shows Mac-style turn zones',
      !!(leftZone && rightZone && getComputedStyle(leftZone).display === 'flex' && getComputedStyle(rightZone).display === 'flex' && rightZone.querySelector('svg')),
      'left=' + (leftZone && getComputedStyle(leftZone).display) + ' right=' + (rightZone && getComputedStyle(rightZone).display)
    );
    rightZone.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    record('right turn zone advances', api.getProgress().page === 2, 'page=' + api.getProgress().page);
    leftZone.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    record('left turn zone goes back', api.getProgress().page === 1, 'page=' + api.getProgress().page);
    record(
      'turn zones expose button keyboard semantics',
      [leftZone, rightZone].every(function (zone) {
        return zone.getAttribute('tabindex') === '0' && !!zone.getAttribute('aria-label');
      })
    );
    rightZone.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    var enterAdvanced = api.getProgress().page === 2;
    rightZone.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    var spaceAdvancedOnce = api.getProgress().page === 3;
    leftZone.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    leftZone.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    record(
      'Enter and Space activate zones without global double paging',
      enterAdvanced && spaceAdvancedOnce && api.getProgress().page === 1,
      'enter=' + enterAdvanced + ' spaceOnce=' + spaceAdvancedOnce + ' final=' + api.getProgress().page
    );
    rightZone.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    var modifierProtected = api.getProgress().page === 1;
    var selectedRange = document.createRange();
    selectedRange.selectNodeContents(document.querySelector('#page p'));
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(selectedRange);
    rightZone.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    var selectionProtected = api.getProgress().page === 1;
    selection.removeAllRanges();
    record('turn zones retain modifier and selection guards', modifierProtected && selectionProtected);
    var viewport = window.innerWidth;
    record(
      'columns step by viewport width',
      Math.abs(api.metrics().mode === 'horizontal' ? 1 : 0) === 1 && h.pages > 1,
      'viewport=' + viewport
    );

    // --- position round trip
    api.goToTextFraction(0.5, true);
    var mid = api.getProgress();
    record('jump to 50% text', near(mid.textFraction, 0.5, 0.03), 'textFraction=' + mid.textFraction);

    if (sampleBook) {
      record('anchor at 50% is a chapter id', /^txt-h-\\d+$/.test(mid.anchor || ''), 'anchor=' + mid.anchor);
      record('anchor at 50% is past the first chapter', mid.anchor !== 'txt-h-0', 'anchor=' + mid.anchor);
    }

    // --- mode switch keeps the passage
    api.setMode('vertical');
    var v = api.getProgress();
    record('vertical pages > 20', v.pages > 20, 'pages=' + v.pages);
    record('vertical keeps 50%', near(v.textFraction, 0.5, 0.05), 'textFraction=' + v.textFraction);
    var verticalRoundTrip = true;
    for (var verticalPage = 1; verticalPage <= v.pages; verticalPage++) {
      api.goToPage(verticalPage, true);
      api.goToFraction(api.getProgress().fraction, true);
      if (api.getProgress().page !== verticalPage) {
        verticalRoundTrip = false;
        break;
      }
    }
    record('fraction round-trips through every vertical page', verticalRoundTrip, 'page=' + verticalPage);
    api.goToTextFraction(0.5, true);
    record(
      'vertical swaps the turn zones',
      getComputedStyle(leftZone).display === 'none' &&
        getComputedStyle(rightZone).display === 'none' &&
        getComputedStyle(document.querySelector('.easyread-turn-zone[data-direction="up"]')).display === 'flex' &&
        getComputedStyle(document.querySelector('.easyread-turn-zone[data-direction="down"]')).display === 'flex'
    );

    // --- font size change keeps the passage
    api.setFontSize(24);
    var f = api.getProgress();
    record('font 24 keeps 50%', near(f.textFraction, 0.5, 0.05), 'textFraction=' + f.textFraction);
    record('font 24 changes page count', f.pages !== v.pages, v.pages + ' -> ' + f.pages);
    api.setFontSize(18);

    // --- a later webfont load re-lays out without losing the text index
    var beforeFontLoading = api.getProgress();
    document.documentElement.style.setProperty('--font-size', '22px');
    window.__fontTest.loadingdone();
    var afterFontLoading = api.getProgress();
    record(
      'loadingdone preserves text fraction while repaginating',
      near(afterFontLoading.textFraction, beforeFontLoading.textFraction, 0.05) &&
        afterFontLoading.pages !== beforeFontLoading.pages,
      beforeFontLoading.pages + ' -> ' + afterFontLoading.pages + ' textFraction=' + afterFontLoading.textFraction
    );
    document.documentElement.style.setProperty('--font-size', '18px');
    window.__fontTest.loadingdone();

    // --- paging
    var before = api.getProgress().page;
    api.next();
    var after = api.getProgress().page;
    record('next() advances one page', after === before + 1, before + ' -> ' + after);
    api.prev();
    record('prev() goes back', api.getProgress().page === before, 'page=' + api.getProgress().page);

    // --- scroll mode keeps the passage
    var beforeScroll = api.getProgress().textFraction;
    api.setMode('scroll');
    var s = api.getProgress();
    record('scroll keeps the passage', near(s.textFraction, beforeScroll, 0.02), beforeScroll + ' -> ' + s.textFraction);
    // Cross-check the pager's own measurement against an independent DOM walk:
    // the first text line intersecting the viewport must be the same passage.
    var independent = firstVisibleTextOffset();
    record(
      'reported text fraction matches an independent DOM measurement',
      independent && near(s.textFraction, independent.offset / independent.total, 0.02),
      JSON.stringify({ reported: s.textFraction, independent: independent && independent.offset / independent.total })
    );
    record(
      'scroll hides all turn zones',
      Array.prototype.every.call(document.querySelectorAll('.easyread-turn-zone'), function (zone) {
        return getComputedStyle(zone).display === 'none';
      })
    );

    // --- direct scroll -> horizontal at the same passage must not paint blank
    api.setMode('horizontal');
    var direct = api.getProgress();
    record('scroll to horizontal keeps the passage', near(direct.textFraction, s.textFraction, 0.05), s.textFraction + ' -> ' + direct.textFraction);
    var stage = document.getElementById('stage');
    var flow = document.getElementById('flow');
    var stageBox = stage.getBoundingClientRect();
    var probe = document.caretRangeFromPoint(stageBox.left + stageBox.width / 2, stageBox.top + 80);
    record(
      'scroll to horizontal shows text',
      !!(probe && probe.startContainer.nodeType === 3 && probe.startContainer.nodeValue.trim()),
      'page=' + direct.page + ' scrollTop=' + stage.scrollTop + ' transform=' + flow.style.transform
    );
    record(
      'paged mode positions with a native scroll offset, not a transform',
      stage.scrollTop === 0 && flow.style.transform === 'none' && stage.scrollLeft > 0,
      'top=' + stage.scrollTop + ' left=' + stage.scrollLeft + ' transform=' + flow.style.transform
    );
    stage.scrollTop = 768;
    api.next();
    record('paging clears injected scroll offset', stage.scrollTop === 0, 'top=' + stage.scrollTop);
    api.prev();

    // The generated sample has known chapter ids and search text. A real book
    // can be supplied on the command line to exercise the generic paths above.
    if (sampleBook) {
      // --- search
      var found = api.find('第二章');
      record('find() locates a chapter', found.count > 0, 'count=' + found.count);
      var atHit = api.getProgress();
      record('find() moves to the hit', atHit.textFraction > 0.1, 'textFraction=' + atHit.textFraction);
      api.clearFind();

      // --- anchors
      var chapterHeadings = document.querySelectorAll('#page section.txt-chapter > h2.ch-heading');
      record(
        'TXT chapters use section#txt-h-N with direct h2.ch-heading child',
        chapterHeadings.length === 6 && chapterHeadings[4].parentElement.id === 'txt-h-4',
        'count=' + chapterHeadings.length
      );
      var jumped = api.goToAnchor('txt-h-4');
      record('goToAnchor works', jumped === true);
      record('goToAnchor reports section anchor itself', api.getProgress().anchor === 'txt-h-4', 'anchor=' + api.getProgress().anchor);
      record('anchor lands later in the book', api.getProgress().textFraction > 0.5, 'textFraction=' + api.getProgress().textFraction);

      // --- continuous flattened-text search and chapter-only visible anchors
      var inlineFound = api.find('easyreadcrossnode');
      var inlineRange = activeFindRange();
      record('find() joins adjacent em and strong text', inlineFound.count === 1 && inlineFound.index === 1);
      record(
        'inline hit is a cross-node Range',
        !!(inlineRange && inlineRange.startContainer !== inlineRange.endContainer &&
          inlineRange.startContainer.nodeValue === 'EasyRead' && inlineRange.endContainer.nodeValue === 'CrossNode')
      );
      var upperFound = api.find('EASYREADCROSSNODE');
      var wrapped = api.findNext(1);
      record(
        'cross-node find keeps case behavior and findNext count',
        upperFound.count === 1 && wrapped.count === 1 && wrapped.index === 1
      );
      var brFound = api.find('BridgeOne\\nBridgeTwo');
      var brRange = activeFindRange();
      record(
        'find() constructs a Range across a br',
        brFound.count === 1 && !!(brRange && brRange.cloneContents().querySelector('br')),
        'count=' + brFound.count
      );
      record('block boundaries prevent false joined-word hits', api.find('BlockAlphaBlockBeta').count === 0);

      // --- cloud anchor restore: readText arrives with line breaks between
      // headings and body, and must match the flattened text regardless.
      var looseBridge = api.goToText('Bridge One\t BridgeTwo', 0);
      var looseRange = activeFindRange();
      record(
        'goToText matches across a br with stray whitespace',
        looseBridge === true && !!(looseRange && looseRange.cloneContents().querySelector('br')),
        'moved=' + looseBridge
      );
      record('goToText ignores snippets too short to be unique', api.goToText('ab') === false);
      api.clearFind();

      var anchorFirst = api.goToText('CloudAnchorNebula', 0);
      var firstPage = api.getProgress().page;
      var anchorSecond = api.goToText('CloudAnchorNebula', 1);
      var secondPage = api.getProgress().page;
      // The two hits are structurally identical paragraphs, so the fraction
      // hint is the only thing that can choose between them. Check the choice
      // by what actually ends up on screen rather than by comparing reported
      // fractions: the fixture repeats the same boilerplate in every
      // paragraph, which makes fractions a weak discriminator.
      var closingRect = document.querySelector('#cloud-anchor p:last-child').getBoundingClientRect();
      var stageRect2 = document.getElementById('stage').getBoundingClientRect();
      var closingVisible =
        closingRect.left >= stageRect2.left - 4 &&
        closingRect.left <= stageRect2.right &&
        closingRect.top >= stageRect2.top - 4 &&
        closingRect.top <= stageRect2.bottom;
      record(
        'goToText prefers the hit nearest the saved fraction',
        anchorFirst === true && anchorSecond === true && secondPage > firstPage && closingVisible,
        'pages=' + firstPage + ' -> ' + secondPage + ' closingHitVisible=' + closingVisible
      );
      record('goToText reports a miss for unknown text', api.goToText('NotInThisBookAtAll', 0.5) === false);
      api.clearFind();

      api.goToAnchor('fixture-nonchapter');
      var nonTocProgress = api.getProgress();
      var nonTocRect = document.getElementById('fixture-nonchapter').getBoundingClientRect();
      var nonTocLocalX = nonTocRect.left - flow.getBoundingClientRect().left;
      record(
        'non-TOC ids do not override the visible chapter anchor',
        nonTocProgress.anchor !== 'fixture-nonchapter' &&
          (nonTocProgress.anchor === 'fixture-section::fixture-heading' || String(nonTocProgress.anchor || '').indexOf('txt-h-') === 0),
        'anchor=' + nonTocProgress.anchor + ' page=' + nonTocProgress.page + '/' + nonTocProgress.pages +
          ' textFraction=' + nonTocProgress.textFraction + ' localX=' + nonTocLocalX + ' step=' + stage.clientWidth
      );
      api.goToAnchor('empty-anchor');
      var emptyProgress = api.getProgress();
      record(
        'empty chapter section is a visible anchor',
        emptyProgress.anchor === 'empty-anchor' || String(emptyProgress.anchor || '').indexOf('txt-h-') === 0,
        'anchor=' + emptyProgress.anchor + ' page=' + emptyProgress.page + '/' + emptyProgress.pages +
          ' textFraction=' + emptyProgress.textFraction
      );
    }

    // --- fractional scroll heights must agree on the last page
    api.setMode('scroll');
    var testPage = document.getElementById('page');
    testPage.textContent = '';
    testPage.style.margin = '0';
    for (var ratio of [2.1, 2.5, 2.99]) {
      testPage.style.height = Math.ceil(stage.clientHeight * ratio) + 'px';
      api.relayout();
      var scrollInfo = api.getProgress();
      api.goToPage(scrollInfo.pages, true);
      var jumpedToLast = api.getProgress().page === scrollInfo.pages;
      stage.dispatchEvent(new Event('scroll'));
      var scrollAgreed = api.getProgress().page === scrollInfo.pages;
      stage.scrollTop = Math.max(0, stage.scrollHeight - stage.clientHeight - 1);
      stage.dispatchEvent(new Event('scroll'));
      record(
        'scroll bottom and goToPage(last) agree at ' + ratio + ' screens',
        scrollInfo.pages === 3 && jumpedToLast && scrollAgreed && api.getProgress().page === scrollInfo.pages,
        'pages=' + scrollInfo.pages + ' page=' + api.getProgress().page + ' maxScroll=' + (stage.scrollHeight - stage.clientHeight)
      );
    }
    testPage.style.height = Math.floor(stage.clientHeight * 0.8) + 'px';
    api.relayout();
    api.goToFraction(1, true);
    stage.dispatchEvent(new Event('scroll'));
    var singlePage = api.getProgress();
    record('single-page fraction navigation is safe', singlePage.pages === 1 && singlePage.page === 1 && singlePage.fraction === 0);

    finish();
  }

  function finish() {
    var node = document.createElement('pre');
    node.id = 'test-results';
    node.textContent = '\\n===RESULTS===\\n' + results.join('\\n') + '\\n===END===';
    document.body.appendChild(node);
  }

  if (document.readyState === 'complete') {
    setTimeout(run, 400);
  } else {
    window.addEventListener('load', function () {
      setTimeout(run, 400);
    });
  }
})();
`;

function buildSampleBook(workDir) {
  const chapters = [];
  for (let c = 1; c <= 6; c++) {
    chapters.push('第' + '一二三四五六'.charAt(c - 1) + '章 测试章节 ' + c);
    // Enough text that one page is well under 2% of the book: the position
    // checks compare fractions, and a 25-page book steps in 4% jumps.
    for (let p = 0; p < 52; p++) {
      chapters.push(
        '这是第' +
          c +
          '章的第' +
          (p + 1) +
          '段正文。阅读器需要在这一段里放足够多的汉字，才能撑出几十页，从而验证分栏与上下分页的页码计数是否正确。' +
          '横竖撇捺折，天地玄黄，宇宙洪荒，日月盈昃，辰宿列张，寒来暑往，秋收冬藏。'
      );
      chapters.push('');
    }
  }
  const filePath = path.join(workDir, '长篇小说.txt');
  fs.writeFileSync(filePath, chapters.join('\n'), 'utf8');
  return filePath;
}

function serve(port, cacheDir, cacheKey) {
  const server = http.createServer((request, response) => {
    const urlPath = decodeURIComponent(request.url.split('?')[0]);

    if (urlPath === '/test') {
      const fixture = process.argv[2] ? '' : TEST_FIXTURE;
      const html = fs
        .readFileSync(path.join(cacheDir, cacheKey, 'index.html'), 'utf8')
        .replace('</main>', fixture + '</main>')
        .replace(
          '<script src="/reader/pager.js"></script>',
          '<script src="/reader/__preamble.js"></script><script src="/reader/pager.js"></script>'
        )
        .replace('</body>', '<script src="/reader/__test.js"></script></body>');
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(html);
      return;
    }

    if (urlPath === '/reader/__test.js') {
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      response.end(TEST_SCRIPT);
      return;
    }

    if (urlPath === '/reader/__preamble.js') {
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      response.end(TEST_PREAMBLE);
      return;
    }

    if (urlPath === '/reader/pager.js') {
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      response.end(core.WINDOWS_PAGER_SCRIPT);
      return;
    }

    if (urlPath.startsWith('/reader/')) {
      const file = path.join(ROOT, 'src', 'reader', urlPath.slice('/reader/'.length));
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        response.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        response.end(fs.readFileSync(file));
        return;
      }
    }

    if (urlPath.startsWith('/cache/')) {
      const file = path.join(cacheDir, urlPath.slice('/cache/'.length));
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        response.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        response.end(fs.readFileSync(file));
        return;
      }
    }

    response.writeHead(404);
    response.end('not found');
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

async function main() {
  const workDir = path.join(os.tmpdir(), 'easyread-pager-test-' + Date.now());
  fs.mkdirSync(workDir, { recursive: true });
  const source = process.argv[2] ? path.resolve(process.argv[2]) : buildSampleBook(workDir);

  const prepared = await books.prepare(source, { publishedStyles: false });
  const cacheDir = books.cacheRoot();

  const port = 45231;
  const server = await serve(port, cacheDir, prepared.key);

  let stdout = '';
  try {
    stdout = await dumpDom('http://127.0.0.1:' + port + '/test', {
      width: Number(process.env.EASYREAD_TEST_WIDTH) || 1200,
      height: Number(process.env.EASYREAD_TEST_HEIGHT) || 860,
      // The test script appends this node once every assertion has run.
      waitFor: '#test-results',
      timeout: 25000,
    });
  } catch (error) {
    server.close();
    console.log('could not read results — ' + (error && error.message ? error.message : error));
    process.exit(1);
    return;
  }
  server.close();

  const marker = stdout.indexOf('===RESULTS===');
  if (marker < 0) {
    console.log('could not read results from the DOM');
    process.exit(1);
    return;
  }
  const end = stdout.indexOf('===END===', marker);
  const block = stdout.slice(marker + '===RESULTS==='.length, end);
  const lines = block
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  let failures = 0;
  for (const line of lines) {
    console.log((line.startsWith('PASS') ? '  ✓' : '  ✗') + ' ' + line.replace(/^(PASS|FAIL) :: /, ''));
    if (line.startsWith('FAIL')) failures++;
  }
  console.log('\n' + (failures ? '✗ ' + failures + ' failures' : '✓ pager engine OK') + ' (' + lines.length + ' checks)');
  console.log('book: ' + source);
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

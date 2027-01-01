#!/usr/bin/env node
'use strict';

// Runs the macOS pager JavaScript produced by core's buildMacPagerScript
// (packages/core/src/main/ets/reader/MacPagerScript.ts, bundled with esbuild)
// inside node:vm against a minimal DOM mock, then verifies anchorRect locates
// anchors through the text index without reading innerText or walking all
// block elements. Also verifies the committed JSC bundle (Contents/Resources/
// shared-core/core.js) exposes the byte-identical builder.

import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const testsDir = path.dirname(fileURLToPath(import.meta.url));
const macRoot = path.resolve(testsDir, '..');
const repoRoot = path.resolve(macRoot, '..', '..');
const coreIndexPath = path.join(repoRoot, 'packages', 'core', 'Index.ts');
const swiftScriptURL = path.join(macRoot, 'Sources', 'EasyRead', 'ReaderPagerScript.swift');

const esbuildCandidates = [
  path.join(repoRoot, 'packages', 'core', 'node_modules', 'esbuild'),
  path.join(repoRoot, 'node_modules', 'esbuild'),
  path.join(repoRoot, 'apps', 'android', 'web', 'node_modules', 'esbuild'),
  path.join(repoRoot, 'apps', 'windows', 'node_modules', 'esbuild'),
  path.join(repoRoot, 'apps', 'harmony', 'tests', 'node_modules', 'esbuild'),
];
let esbuild = null;
for (const candidate of esbuildCandidates) {
  try {
    esbuild = require(candidate);
    break;
  } catch {
    // try next workspace
  }
}
if (!esbuild) {
  console.error('esbuild not found in known workspace node_modules');
  process.exit(1);
}

const bundleTmpDir = mkdtempSync(path.join(tmpdir(), 'easyread-reader-script-test-'));
process.on('exit', () => {
  try { rmSync(bundleTmpDir, { recursive: true, force: true }); } catch {}
});
const coreBundlePath = path.join(bundleTmpDir, 'core.mjs');
await esbuild.build({
  entryPoints: [coreIndexPath],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: ['node20'],
  outfile: coreBundlePath,
  absWorkingDir: repoRoot,
  logLevel: 'warning',
  loader: { '.json': 'json', '.ets': 'ts' },
});
const coreModule = await import(pathToFileURL(coreBundlePath).href);
const buildMacPagerScript = coreModule.buildMacPagerScript;

function buildReaderScript(overrides = {}) {
  const values = {
    styleScript: '',
    fallbackProgress: '0.3',
    textFractionLiteral: '0.3',
    needleLiteral: JSON.stringify(''),
    hasAnchorLiteral: 'false',
    pageMode: 'scroll',
    ...overrides,
  };
  return buildMacPagerScript({
    styleScript: values.styleScript,
    fallbackProgress: Number(values.fallbackProgress),
    textFraction: Number(values.textFractionLiteral),
    hasTextFraction: values.textFractionLiteral !== 'null' && values.textFractionLiteral !== null,
    needleLiteral: values.needleLiteral,
    hasAnchor: values.hasAnchorLiteral === true || values.hasAnchorLiteral === 'true',
    pageMode: values.pageMode,
  });
}

let checks = 0;
let failures = 0;

function check(name, ok, detail = '') {
  checks += 1;
  if (ok) return;
  failures += 1;
  console.log(`FAIL: ${name}${detail ? ` -> ${detail}` : ''}`);
}

check('legacy Swift ReaderPagerScript.swift is removed from Sources',
  !existsSync(swiftScriptURL));

const fullScript = buildReaderScript();
new vm.Script(fullScript, { filename: 'MacPagerScript.core.js' });
check('full core buildMacPagerScript output compiles with vm.Script', true);

const noAnchorScript = buildReaderScript({
  hasAnchorLiteral: 'false',
  needleLiteral: JSON.stringify(''),
});
new vm.Script(noAnchorScript, { filename: 'MacPagerScript.core.noanchor.js' });
check('alternate interpolated variant compiles', true);

// The prebuilt IIFE bundle shipped inside the app must expose the same builder
// and produce byte-identical JavaScript for these options.
const bundleContext = vm.createContext({ TextEncoder, TextDecoder });
vm.runInContext(
  readFileSync(path.join(macRoot, 'Contents', 'Resources', 'shared-core', 'core.js'), 'utf8'),
  bundleContext,
  { timeout: 15000 },
);
check('shipped core.js bundle exposes buildMacPagerScript',
  bundleContext.EasyReadCore && typeof bundleContext.EasyReadCore.buildMacPagerScript === 'function');
check('shipped core.js buildMacPagerScript matches source-core output byte-for-byte',
  bundleContext.EasyReadCore.buildMacPagerScript({
    styleScript: '', fallbackProgress: 0.3, textFraction: 0.3, hasTextFraction: true,
    needleLiteral: JSON.stringify(''), hasAnchor: false, pageMode: 'scroll',
  }) === fullScript);

function createMockEnvironment({ paragraphs = 25000, textNodesPerParagraph = 2 } = {}) {
  const stats = {
    innerTextReads: 0,
    documentQueryAllCalls: 0,
    elementQueryAllCalls: 0,
    createRangeCalls: 0,
    elementRectReads: 0,
    rangeRectReads: 0,
  };
  const timers = [];
  let rafQueue = [];
  const messages = { readerProgress: [], readerReady: [], readerPageInfo: [] };

  const LINE_HEIGHT = 28;
  const CHARS_PER_LINE = 90;
  const PAGE_TOP = 60;

  class MockNode {
    constructor(nodeType, tagName = '') {
      this.nodeType = nodeType;
      this.tagName = tagName ? tagName.toUpperCase() : '';
      this.childNodes = [];
      this.parentNode = null;
      this.parentElement = null;
      this.firstChild = null;
      this.lastChild = null;
      this.nextSibling = null;
      this.previousSibling = null;
      this.nodeValue = '';
      this.id = '';
      this.className = '';
      this.attributes = {};
      this.textContent = '';
      this.innerHTML = '';
      this.scrollLeft = 0;
      this.scrollTop = 0;
      this.style = {
        cssText: '',
        setProperty() {},
        removeProperty() {},
        getPropertyValue() { return ''; },
      };
      const self = this;
      this.classList = {
        add(...names) {
          const set = new Set(self.className.split(/\s+/).filter(Boolean));
          for (const n of names) set.add(n);
          self.className = Array.from(set).join(' ');
        },
        remove(...names) {
          const drop = new Set(names);
          self.className = self.className.split(/\s+/).filter((n) => n && !drop.has(n)).join(' ');
        },
        contains(name) {
          return self.className.split(/\s+/).includes(name);
        },
        toggle(name, force) {
          const has = self.classList.contains(name);
          const want = force === undefined ? !has : !!force;
          if (want) self.classList.add(name);
          else self.classList.remove(name);
          return want;
        },
      };
    }

    get innerText() {
      stats.innerTextReads += 1;
      return this.textContent;
    }

    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      const prevLast = this.lastChild || (this.childNodes.length ? this.childNodes[this.childNodes.length - 1] : null);
      this.childNodes.push(child);
      child.parentNode = this;
      child.parentElement = this.nodeType === 1 ? this : null;
      child.previousSibling = prevLast;
      child.nextSibling = null;
      if (prevLast) prevLast.nextSibling = child;
      else this.firstChild = child;
      this.lastChild = child;
      return child;
    }

    removeChild(child) {
      const index = this.childNodes.indexOf(child);
      if (index < 0) return child;
      this.childNodes.splice(index, 1);
      child.parentNode = null;
      child.parentElement = null;
      const prev = child.previousSibling;
      const next = child.nextSibling;
      if (prev) prev.nextSibling = next;
      if (next) next.previousSibling = prev;
      if (this.firstChild === child) this.firstChild = next;
      if (this.lastChild === child) this.lastChild = prev;
      child.nextSibling = null;
      child.previousSibling = null;
      return child;
    }

    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const index = this.childNodes.indexOf(ref);
      if (index < 0) return this.appendChild(child);
      this.childNodes.splice(index, 0, child);
      child.parentNode = this;
      child.parentElement = this.nodeType === 1 ? this : null;
      const prev = index > 0 ? this.childNodes[index - 1] : null;
      child.previousSibling = prev;
      child.nextSibling = ref;
      if (prev) prev.nextSibling = child;
      else this.firstChild = child;
      ref.previousSibling = child;
      if (!this.lastChild) this.lastChild = this.childNodes[this.childNodes.length - 1];
      return child;
    }

    replaceChild(newChild, oldChild) {
      this.insertBefore(newChild, oldChild);
      this.removeChild(oldChild);
      return oldChild;
    }

    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === 'id') this.id = String(value);
      if (name === 'class') this.className = String(value);
    }

    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name)
        ? this.attributes[name]
        : null;
    }

    removeAttribute(name) {
      delete this.attributes[name];
    }

    addEventListener() {}
    removeEventListener() {}
    dispatchEvent() { return true; }
    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }

    querySelector(selector) {
      return querySelectorIn(this, selector);
    }

    querySelectorAll(selector) {
      stats.elementQueryAllCalls += 1;
      if (selector.includes('img') || selector.includes('svg')) return [];
      return [];
    }

    getBoundingClientRect() {
      stats.elementRectReads += 1;
      const top = PAGE_TOP - windowMock.scrollY + this._simulatedOffsetTop();
      return { top, bottom: top + 24, left: 40, right: 740, width: 700, height: 24 };
    }

    _simulatedOffsetTop() { return 0; }
  }

  function textNodeOrder(rootNode) {
    const ordered = [];
    function walk(node, depth = 0) {
      if (depth > 200) throw new Error('DOM cycle in textNodeOrder at ' + node.tagName);
      for (const c of node.childNodes || []) {
        if (c.nodeType === 3) ordered.push(c);
        else if (c.nodeType === 1) walk(c, depth + 1);
      }
    }
    walk(rootNode);
    return ordered;
  }

  function computeTextLengthBeforeNode(targetNode) {
    const all = textNodeOrder(documentMock.documentElement);
    let total = 0;
    for (const n of all) {
      if (n === targetNode) return total;
      total += (n.nodeValue || '').length;
    }
    return total;
  }

  function rectForRange(startContainer, startOffset, endContainer, endOffset) {
    stats.rangeRectReads += 1;
    const baseOffset = computeTextLengthBeforeNode(startContainer);
    const charPos = baseOffset + (startOffset || 0);
    const line = Math.floor(charPos / CHARS_PER_LINE);
    const top = PAGE_TOP + line * LINE_HEIGHT - windowMock.scrollY;
    void endContainer;
    void endOffset;
    return {
      top,
      bottom: top + LINE_HEIGHT,
      left: 40,
      right: 640,
      width: 600,
      height: LINE_HEIGHT,
    };
  }

  function walkElements(rootNode, visit, depth = 0) {
    if (depth > 200) throw new Error('DOM cycle in walkElements at ' + rootNode.tagName);
    for (const child of rootNode.childNodes || []) {
      if (child.nodeType === 1) {
        visit(child);
        walkElements(child, visit, depth + 1);
      }
    }
  }

  function matchesSelector(el, selector) {
    if (selector === '.page') return el.classList.contains('page');
    if (selector === 'body') return el.tagName === 'BODY';
    return false;
  }

  function querySelectorIn(rootNode, selector) {
    let found = null;
    walkElements(rootNode, (el) => {
      if (!found && matchesSelector(el, selector)) found = el;
    });
    return found;
  }

  const documentMock = {
    documentElement: new MockNode(1, 'html'),
    body: new MockNode(1, 'body'),
    head: new MockNode(1, 'head'),
    createElement(tag) {
      return new MockNode(1, tag);
    },
    createTextNode(value) {
      const n = new MockNode(3);
      n.nodeValue = String(value);
      return n;
    },
    getElementById(id) {
      let found = null;
      walkElements(documentMock.documentElement, (el) => {
        if (!found && el.id === id) found = el;
      });
      return found;
    },
    querySelector(selector) {
      return querySelectorIn(documentMock.documentElement, selector);
    },
    querySelectorAll() {
      stats.documentQueryAllCalls += 1;
      throw new Error('document.querySelectorAll must not be called by reader script');
    },
    createTreeWalker(rootNode, _whatToShow) {
      const list = [];
      (function collect(node, depth = 0) {
        if (depth > 200) throw new Error('DOM cycle in TreeWalker at ' + node.tagName);
        if (node.nodeType === 3) list.push(node);
        for (const c of node.childNodes || []) collect(c, depth + 1);
      })(rootNode);
      let index = -1;
      const walker = {
        currentNode: rootNode,
        nextNode() {
          index += 1;
          if (index < list.length) {
            walker.currentNode = list[index];
            return list[index];
          }
          walker.currentNode = null;
          return null;
        },
      };
      return walker;
    },
    createRange() {
      stats.createRangeCalls += 1;
      const range = {
        startContainer: null,
        startOffset: 0,
        endContainer: null,
        endOffset: 0,
        setStart(node, offset) {
          range.startContainer = node;
          range.startOffset = offset;
        },
        setEnd(node, offset) {
          range.endContainer = node;
          range.endOffset = offset;
        },
        selectNodeContents(node) {
          range.startContainer = node;
          range.startOffset = 0;
          range.endContainer = node;
          range.endOffset = (node.nodeValue || '').length || (node.textContent || '').length;
        },
        collapse() {},
        getBoundingClientRect() {
          return rectForRange(
            range.startContainer,
            range.startOffset,
            range.endContainer,
            range.endOffset
          );
        },
        getClientRects() {
          return [range.getBoundingClientRect()];
        },
      };
      return range;
    },
    caretRangeFromPoint() { return null; },
    addEventListener() {},
    removeEventListener() {},
  };
  documentMock.documentElement.appendChild(documentMock.head);
  documentMock.documentElement.appendChild(documentMock.body);

  const windowMock = {
    innerWidth: 1000,
    innerHeight: 800,
    scrollX: 0,
    scrollY: 0,
    scrollTo(a, b) {
      if (a && typeof a === 'object') {
        windowMock.scrollX = a.left || 0;
        windowMock.scrollY = a.top || 0;
      } else {
        windowMock.scrollX = Number(a) || 0;
        windowMock.scrollY = Number(b) || 0;
      }
    },
    addEventListener() {},
    removeEventListener() {},
    getSelection() {
      return {
        rangeCount: 0,
        removeAllRanges() {},
        addRange() {},
        getRangeAt() { return null; },
      };
    },
    matchMedia() {
      return { matches: false, addEventListener() {}, addListener() {} };
    },
    webkit: {
      messageHandlers: {
        readerProgress: { postMessage(m) { messages.readerProgress.push(m); } },
        readerReady: { postMessage(m) { messages.readerReady.push(m); } },
        readerPageInfo: { postMessage(m) { messages.readerPageInfo.push(m); } },
      },
    },
  };

  // Build a large synthetic book inside <main class="page">.
  const mainEl = new MockNode(1, 'main');
  mainEl.classList.add('page');
  const filler = '这是用于性能测试的普通正文段落，包含足够多的汉字用来撑满整章内容的宽度与长度。';
  for (let p = 0; p < paragraphs; p++) {
    const el = new MockNode(1, 'p');
    for (let part = 0; part < textNodesPerParagraph; part++) {
      const t = new MockNode(3);
      t.nodeValue = `${filler.slice(0, 18 + part * 7)}段落${p}片段${part}结束。`;
      el.appendChild(t);
    }
    mainEl.appendChild(el);
  }
  documentMock.body.appendChild(mainEl);

  function allTextNodesInDocument() {
    return textNodeOrder(documentMock.documentElement);
  }

  let cachedPageRoot = null;
  function appendParagraphText(content) {
    const el = new MockNode(1, 'p');
    const t = new MockNode(3);
    t.nodeValue = content;
    el.appendChild(t);
    if (!cachedPageRoot) {
      cachedPageRoot = documentMock.querySelector('.page') || documentMock.body;
    }
    cachedPageRoot.appendChild(el);
    return t;
  }

  const sandbox = {
    window: windowMock,
    document: documentMock,
    NodeFilter: { SHOW_TEXT: 4 },
    getComputedStyle() {
      return {
        backgroundColor: '#ffffff',
        color: '#222222',
        fontSize: '19px',
        lineHeight: '34px',
        fontFamily: 'Georgia',
      };
    },
    requestAnimationFrame(cb) {
      rafQueue.push(cb);
      return rafQueue.length;
    },
    cancelAnimationFrame() {},
    setTimeout(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
    setInterval() { return 1; },
    clearInterval() {},
    performance: { now: () => performance.now() },
    console,
  };
  windowMock.document = documentMock;
  windowMock.getComputedStyle = sandbox.getComputedStyle;
  windowMock.requestAnimationFrame = sandbox.requestAnimationFrame;
  windowMock.setTimeout = sandbox.setTimeout;
  windowMock.clearTimeout = sandbox.clearTimeout;

  const context = vm.createContext(sandbox);

  let rafQueueRef = rafQueue;
  sandbox.__runBatch = null;
  function runBatchInVM(list) {
    if (!list.length) return;
    sandbox.__batch = list;
    try {
      vm.runInContext('(function() { var b = __batch.slice(); for (var i = 0; i < b.length; i++) { b[i](performance.now()); } })()', context, { timeout: 3000 });
    } finally {
      sandbox.__batch = null;
    }
  }

  function flushFrames(maxFrames = 12) {
    let rounds = 0;
    while (rafQueueRef.length && rounds < maxFrames) {
      const batch = rafQueueRef.splice(0, rafQueueRef.length);
      runBatchInVM(batch);
      rounds += 1;
    }
  }

  function flushTimers(maxRounds = 8) {
    let rounds = 0;
    while (timers.length && rounds < maxRounds) {
      const batch = timers.splice(0, timers.length);
      runBatchInVM(batch);
      flushFrames(4);
      rounds += 1;
    }
  }

  return {
    context,
    windowMock,
    documentMock,
    stats,
    messages,
    flushFrames,
    flushTimers,
    allTextNodesInDocument,
    appendParagraphText,
    rectForRange,
    LINE_HEIGHT,
    CHARS_PER_LINE,
  };
}

// 1. Startup with a unique anchor needle near the end of the book.
const env = createMockEnvironment({ paragraphs: 12000, textNodesPerParagraph: 2 });
const startupNeedle = '第10500段中独特启动锚点句子XYZ';
// Inject unique sentences before running the script by appending to the page root.
env.appendParagraphText(startupNeedle + '，位于靠前段落。');
for (let i = 0; i < 300; i++) {
  env.appendParagraphText('额外填充段落' + i + '，用来把目标推到文档后半部分，避免回退到纯比例。');
}
const targetTextNode = env.appendParagraphText('目标句子' + startupNeedle + '在这里结束，后面还有补充文字。');
void targetTextNode;

const t0 = performance.now();
vm.runInContext(buildReaderScript({
  hasAnchorLiteral: 'true',
  needleLiteral: JSON.stringify(startupNeedle),
  fallbackProgress: '0.5',
  textFractionLiteral: '0.5',
}), env.context, { timeout: 10000 });
env.flushFrames();
env.flushTimers();
const startupMs = performance.now() - t0;
check('full reader script startup completes with anchor', startupMs < 8000, `${startupMs.toFixed(1)}ms`);
check('startup posted ready or progress messages to WKWebView handlers',
  env.messages.readerReady.length + env.messages.readerProgress.length > 0,
  `ready=${env.messages.readerReady.length} progress=${env.messages.readerProgress.length}`);
check('startup anchor jump did not read innerText',
  env.stats.innerTextReads === 0, `innerText reads=${env.stats.innerTextReads}`);
check('startup anchor jump never called document.querySelectorAll',
  env.stats.documentQueryAllCalls === 0);

// 2. Explicit __intelReaderGoTo calls on repeated and irregular-whitespace anchors.
const goEnv = createMockEnvironment({ paragraphs: 15000, textNodesPerParagraph: 2 });
vm.runInContext(fullScript, goEnv.context, { timeout: 10000 });
goEnv.flushFrames();
goEnv.flushTimers();

const repeatedPhrase = '重复出现的特定短语QWERTY';
goEnv.appendParagraphText('开头：' + repeatedPhrase + '。');
for (let i = 0; i < 500; i++) {
  goEnv.appendParagraphText('中间填充内容' + i + '用于拉开距离。');
}
const midIndex = goEnv.allTextNodesInDocument().length;
void midIndex;
goEnv.appendParagraphText('中段：' + repeatedPhrase + '。');
for (let i = 0; i < 500; i++) {
  goEnv.appendParagraphText('后半填充内容' + i + '继续拉开距离。');
}
const nearEndNode = goEnv.appendParagraphText('结尾：' + repeatedPhrase + '收尾。');

function resetStats() {
  for (const k of Object.keys(goEnv.stats)) goEnv.stats[k] = 0;
}

resetStats();
const earlyOk = goEnv.windowMock.__intelReaderGoTo(repeatedPhrase, 0.01, 0.01);
goEnv.flushTimers();
const earlyScroll = goEnv.windowMock.scrollY;

resetStats();
const lateOk = goEnv.windowMock.__intelReaderGoTo(repeatedPhrase, 0.99, 0.99);
goEnv.flushTimers();
const lateScroll = goEnv.windowMock.scrollY;

check('__intelReaderGoTo finds repeated phrase for early expected fraction', earlyOk === true);
check('__intelReaderGoTo finds repeated phrase for late expected fraction', lateOk === true);
check('repeated phrase occurrence selected by expected fraction',
  lateScroll > earlyScroll + 5000, `earlyScroll=${earlyScroll} lateScroll=${lateScroll}`);
check('large-doc anchor jump performs zero innerText reads',
  goEnv.stats.innerTextReads === 0, `innerText=${goEnv.stats.innerTextReads}`);
check('large-doc anchor jump never calls querySelectorAll',
  goEnv.stats.documentQueryAllCalls === 0 && goEnv.stats.elementQueryAllCalls === 0,
  `docQS=${goEnv.stats.documentQueryAllCalls} elQS=${goEnv.stats.elementQueryAllCalls}`);
check('large-doc anchor jump uses few range rect reads (O(1) DOM rects)',
  goEnv.stats.rangeRectReads <= 3, `rangeRectReads=${goEnv.stats.rangeRectReads}`);
void nearEndNode;

// Verify the exact landing line matches the expected text node's simulated position.
const targetOnly = '末尾唯一锚点短语OnlyAtEnd777';
const tailNode = goEnv.appendParagraphText('前面有很多文字。' + targetOnly + '后面也有很多文字。');
void tailNode;
// Reset cached index by reloading script in a fresh env that already contains the tail node.
const freshEnv = createMockEnvironment({ paragraphs: 15000, textNodesPerParagraph: 2 });
freshEnv.appendParagraphText('前段唯一句子BeforeOnly777。');
for (let i = 0; i < 800; i++) freshEnv.appendParagraphText('填充第' + i + '段用于模拟长书字符偏移。');
const wantedNode = freshEnv.appendParagraphText('本段含有' + targetOnly + '作为精确定位测试锚点。');
freshEnv.appendParagraphText('后段唯一句子AfterOnly777。');

vm.runInContext(buildReaderScript({ hasAnchorLiteral: 'false' }), freshEnv.context, { timeout: 10000 });
freshEnv.flushFrames();
freshEnv.flushTimers();

resetStatsOn(freshEnv);
const goOk = vm.runInContext('window.__intelReaderGoTo(' + JSON.stringify(targetOnly) + ', 0.99, 0.99)', freshEnv.context, { timeout: 3000 });
// After goToRect scrolls by rect.top - 12, window.scrollY equals old rect.top + old scrollY - 12.
function resetStatsOn(target) {
  for (const k of Object.keys(target.stats)) target.stats[k] = 0;
}

// Compute deterministic expected top directly from character position of wantedNode.
const nodesBefore = [];
for (const n of freshEnv.allTextNodesInDocument()) {
  if (n === wantedNode) break;
  nodesBefore.push(n.nodeValue || '');
}
const charOffsetOfNode = nodesBefore.join('').length;
const withinNodeOffset = (wantedNode.nodeValue || '').indexOf(targetOnly);
const totalCharPos = charOffsetOfNode + Math.max(0, withinNodeOffset);
const expectedLineWithMock = Math.floor(totalCharPos / 90);
const expectedScrollY = 60 + expectedLineWithMock * freshEnv.LINE_HEIGHT - 12;

check('goTo with unique late-book anchor returns true', goOk === true);
check('goTo lands on the exact line of the matched text node (±1 line)',
  Math.abs(freshEnv.windowMock.scrollY - expectedScrollY) <= freshEnv.LINE_HEIGHT,
  `got=${freshEnv.windowMock.scrollY} expected≈${expectedScrollY}`);
check('goTo on 30000+ text nodes does not touch innerText',
  freshEnv.stats.innerTextReads === 0, `reads=${freshEnv.stats.innerTextReads}`);
check('goTo on 30000+ text nodes uses O(log N) node search (few createRange calls per jump)',
  freshEnv.stats.createRangeCalls <= 6, `createRange=${freshEnv.stats.createRangeCalls}`);

// Irregular whitespace between DOM and needle, placed in the middle of filler text.
const wsEnv = createMockEnvironment({ paragraphs: 200, textNodesPerParagraph: 2 });
for (let i = 0; i < 40; i++) wsEnv.appendParagraphText('前置填充段落用于拉开偏移距离 ' + i + '。');
const wsPrefix = '前置偏移定界符StartOfDoc。\n第二段带有\n  换行与多余空白 的';
const wsTarget = '目标句子 Whitesp03';
const wsNode = wsEnv.appendParagraphText(wsPrefix + wsTarget + 'Whitesp03后文。');
// Put the exact needle string with irregular whitespace directly in DOM:
wsNode.nodeValue = '前置偏移定界符StartOfDoc。\n第二段带有\n  换行与多余空白 的目标句子   Whitesp03。后文继续。';
vm.runInContext(buildReaderScript({ hasAnchorLiteral: 'false' }), wsEnv.context, { timeout: 10000 });
wsEnv.flushFrames();
wsEnv.flushTimers();
wsEnv.stats.innerTextReads = 0;
const wsExpectedCharPos = wsPrefix.length + wsNode.nodeValue.indexOf('目标句子') - wsPrefix.length;
const wsAbsCharPos = wsNode.nodeValue.indexOf('目标句子');
let wsBeforeChars = 0;
for (const n of wsEnv.allTextNodesInDocument()) {
  if (n === wsNode) break;
  wsBeforeChars += (n.nodeValue || '').length;
}
const wsDocCharPos = wsBeforeChars + wsAbsCharPos;
const wsExpectedScroll = 60 + Math.floor(wsDocCharPos / 90) * wsEnv.LINE_HEIGHT - 12;
void wsExpectedCharPos;
const wsOk = wsEnv.windowMock.__intelReaderGoTo('目标句子 Whitesp03', 0.5, 0.5);
check('anchor with differing whitespace still resolves via normalized index',
  wsOk === true && wsEnv.stats.innerTextReads === 0);
check('whitespace-normalized anchor maps back to exact raw character offset (±1 line)',
  Math.abs(wsEnv.windowMock.scrollY - wsExpectedScroll) <= wsEnv.LINE_HEIGHT,
  `got=${wsEnv.windowMock.scrollY} expected≈${wsExpectedScroll}`);

// Missing anchor falls back cleanly (caller falls back to textFraction when provided).
const missingOk = wsEnv.windowMock.__intelReaderGoTo('完全不存在的锚点语句999999', 0.4, undefined);
check('missing anchor returns false when no textFraction fallback given',
  missingOk === false);

// Fresh script instance whose DOM already holds all nodes before initial index build.
const bigScript = buildReaderScript({ hasAnchorLiteral: 'false' });
const bigEnv = createMockEnvironment({ paragraphs: 30000, textNodesPerParagraph: 2 });
bigEnv.appendParagraphText('终极性能测试唯一锚点UltraPerf42标记结束。');
const bigStart = performance.now();
vm.runInContext(bigScript, bigEnv.context, { timeout: 10000 });
bigEnv.flushFrames();
bigEnv.flushTimers();
bigEnv.stats.innerTextReads = 0;
const beforeJump = performance.now();
const bigOk = bigEnv.windowMock.__intelReaderGoTo('UltraPerf42标记', 0.99, 0.99);
const jumpMs = performance.now() - beforeJump;
check('60,000-text-node anchor jump succeeds and stays fast (< 500 ms)',
  bigOk === true && jumpMs < 500, `ok=${bigOk} jumpMs=${jumpMs.toFixed(2)} totalSetupMs=${(beforeJump - bigStart).toFixed(1)}`);
check('60,000-text-node anchor jump has zero innerText reads',
  bigEnv.stats.innerTextReads === 0);

console.log(`reader script tests: ${checks} checks, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);

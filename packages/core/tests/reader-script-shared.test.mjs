/**
 * Tests for the reader script shared by the HarmonyOS and the Android reader.
 *
 * The reader program is a JavaScript string that runs inside the book page,
 * so the tests compile it with node:vm and drive it against a small DOM mock
 * instead of importing it as a module.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { buildReaderScript, DEFAULT_READER_SCRIPT_OPTIONS, SHARED_READER_SCRIPT } from 'easyread_core';
import { READER_SCRIPT as HARMONY_READER_SCRIPT } from '../../../apps/harmony/entry/src/main/ets/reader/ReaderScript.ts';
import { READER_SCRIPT as ANDROID_READER_SCRIPT } from '../../../apps/android/web/src/reader/ReaderScript.ts';

const OPTIONS_LINE = /^\s*var OPT = .*;$/m;

/** Strips the injected platform switches so two scripts can be compared. */
function withoutOptions(script) {
  const match = OPTIONS_LINE.exec(script);
  assert.ok(match, 'the script carries an options line');
  return script.replace(match[0], 'var OPT = <options>;');
}

function optionsOf(script) {
  const match = OPTIONS_LINE.exec(script);
  assert.ok(match, 'the script carries an options line');
  return match[0];
}

function createFakeTimers() {
  const timers = new Map();
  let seq = 1;
  return {
    setTimeout(fn, delay = 0) {
      const id = seq++;
      timers.set(id, { fn, delay: Number(delay) || 0 });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    runAll() {
      let count = 0;
      while (timers.size > 0 && count < 500) {
        const next = [...timers.entries()].sort((a, b) => a[1].delay - b[1].delay)[0];
        timers.delete(next[0]);
        next[1].fn();
        count++;
      }
      return count;
    },
    size() {
      return timers.size;
    }
  };
}

/**
 * A DOM mock that lays the text out in fixed size columns, so the reader can
 * measure a page boundary exactly like a real multi column layout. The caret
 * follows the visible page unless a test pins it to a fixed offset.
 */
function createReaderDom({ nodeTexts, charsPerPage = 100, config = {}, script = SHARED_READER_SCRIPT }) {
  const timers = createFakeTimers();
  const messages = [];
  const nodes = nodeTexts.map((value) => ({ nodeType: 3, nodeValue: value, parentNode: {} }));
  const starts = [];
  let total = 0;
  for (const node of nodes) {
    starts.push(total);
    total += node.nodeValue.length;
  }
  const step = 828;
  let pinnedCaret = null;

  const makeStyle = () => {
    const props = {};
    return {
      props,
      setProperty(name, value) { props[name] = String(value); },
      getPropertyValue(name) { return props[name] || ''; },
      transition: '',
      transform: '',
      padding: '',
      height: '',
      width: '',
      columnCount: '',
      columnGap: '',
      overflow: '',
      overflowX: '',
      overflowY: '',
      visibility: ''
    };
  };

  const translateX = () => {
    const match = /translateX\((-?[0-9.]+)px\)/.exec(paged.style.transform || '');
    return match ? Number(match[1]) : 0;
  };

  const currentPage = () => Math.max(0, Math.round(-translateX() / step));

  const nodeAt = (globalOffset) => {
    let running = 0;
    for (let i = 0; i < nodes.length; i++) {
      if (globalOffset < running + nodes[i].nodeValue.length) {
        return { node: nodes[i], offset: globalOffset - running };
      }
      running += nodes[i].nodeValue.length;
    }
    const last = nodes[nodes.length - 1];
    return { node: last, offset: last.nodeValue.length };
  };

  const globalOffsetOf = (node, local) => {
    const index = nodes.indexOf(node);
    return index < 0 ? -1 : starts[index] + local;
  };

  const frame = {
    clientWidth: 800,
    clientHeight: 1200,
    style: makeStyle(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 1200 })
  };
  const viewport = {
    clientWidth: 800,
    clientHeight: 1200,
    scrollTop: 0,
    scrollHeight: 1200,
    style: makeStyle(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 1200 }),
    addEventListener() {},
    scrollTo() {}
  };
  const paged = {
    clientWidth: 800,
    clientHeight: 1200,
    get scrollWidth() {
      return Math.max(2400, Math.ceil(total / charsPerPage) * step + step);
    },
    style: makeStyle(),
    getBoundingClientRect: () => ({ left: translateX(), top: 0, width: 800 * 3, height: 1200 }),
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll() { return []; }
  };

  const documentListeners = new Map();
  const documentObj = {
    readyState: 'loading',
    documentElement: { style: makeStyle(), setAttribute() {}, getAttribute() { return null; } },
    body: { textContent: nodeTexts.join('') },
    getElementById(id) {
      if (id === 'er-frame') return frame;
      if (id === 'er-viewport') return viewport;
      if (id === 'er-paged') return paged;
      return null;
    },
    addEventListener(type, fn) {
      const list = documentListeners.get(type) || [];
      list.push(fn);
      documentListeners.set(type, list);
    },
    createTreeWalker() {
      let index = 0;
      return {
        nextNode() {
          return index < nodes.length ? nodes[index++] : null;
        }
      };
    },
    caretRangeFromPoint() {
      const at = pinnedCaret || nodeAt(currentPage() * charsPerPage);
      return { startContainer: at.node, startOffset: at.offset };
    },
    createRange() {
      let node = null;
      let local = 0;
      return {
        setStart(target, offset) { node = target; local = offset; },
        setEnd() {},
        setStartBefore() {},
        setEndBefore() {},
        getBoundingClientRect() {
          const offset = node ? globalOffsetOf(node, local) : 0;
          const left = offset < 0 ? 0 : (offset / charsPerPage) * step + translateX();
          return { left, top: 0 };
        }
      };
    },
    createTextNode(text) { return { nodeType: 3, nodeValue: text }; },
    createElement() { return { className: '', appendChild() {}, classList: { add() {}, remove() {} } }; },
    createDocumentFragment() { return { appendChild() {} }; },
    querySelectorAll() { return []; }
  };

  const context = {
    document: documentObj,
    NodeFilter: { SHOW_TEXT: 4 },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    console,
    Date,
    Math
  };
  context.window = context;
  context.__EASYREAD__ = config;
  context.addEventListener = () => {};
  context.easyread = { postMessage: (json) => messages.push(JSON.parse(json)) };
  context.getSelection = () => ({ toString: () => '', removeAllRanges() {} });

  vm.createContext(context);
  new vm.Script(script, { filename: 'ReaderScript.js' }).runInContext(context);

  return {
    context,
    pager: context.window.easyreadPager,
    timers,
    messages,
    total,
    charsPerPage,
    pinCaret(offset) {
      pinnedCaret = offset === null ? null : nodeAt(offset);
    },
    dispatchDomContentLoaded() {
      for (const fn of documentListeners.get('DOMContentLoaded') || []) fn();
    },
    positions() {
      return messages.filter((message) => message.type === 'position');
    }
  };
}

test('the shared reader script is complete and parses as JavaScript', () => {
  assert.ok(SHARED_READER_SCRIPT.length > 10000, 'the script carries the whole reader program');
  assert.ok(!SHARED_READER_SCRIPT.includes('__READER_OPTIONS__'), 'no placeholder is left behind');
  assert.ok(SHARED_READER_SCRIPT.includes('var OPT = {'), 'the platform switches are injected');
  assert.doesNotThrow(() => new vm.Script(SHARED_READER_SCRIPT, { filename: 'ReaderScript.js' }));
});

test('the shared script contains the reader behaviour both platforms rely on', () => {
  for (const marker of [
    'function locatorUsable',
    'function normalizedFlat',
    'function pageStartOffset',
    'function findTextOffset',
    'function textWindowAt',
    'function anchorProgress',
    'function goToAnchor',
    'function reflow',
    'function loadLiveConfig'
  ]) {
    assert.ok(SHARED_READER_SCRIPT.includes(marker), 'the shared script keeps ' + marker);
  }
});

test('both platforms run the same reader program and differ only in the switches', () => {
  assert.notEqual(HARMONY_READER_SCRIPT, ANDROID_READER_SCRIPT, 'the platforms configure the script differently');
  assert.equal(
    withoutOptions(HARMONY_READER_SCRIPT),
    withoutOptions(ANDROID_READER_SCRIPT),
    'the reader program itself is byte identical on both platforms'
  );
  assert.match(optionsOf(HARMONY_READER_SCRIPT), /"windowing":true/);
  assert.match(optionsOf(HARMONY_READER_SCRIPT), /"liveConfig":true/);
  assert.match(optionsOf(HARMONY_READER_SCRIPT), /"reserveChromeInset":true/);
  assert.match(optionsOf(ANDROID_READER_SCRIPT), /"windowing":false/);
  assert.match(optionsOf(ANDROID_READER_SCRIPT), /"tapTurnsPage":true/);
  assert.match(optionsOf(ANDROID_READER_SCRIPT), /"animatePageTurn":true/);
});

test('buildReaderScript reproduces the shared script for the default switches', () => {
  assert.equal(buildReaderScript(DEFAULT_READER_SCRIPT_OPTIONS), SHARED_READER_SCRIPT);
});

test('the reader installs the full pager API', () => {
  const env = createReaderDom({ nodeTexts: ['正文内容。'.repeat(60)] });
  assert.equal(typeof env.pager.goToPage, 'function');
  for (const name of [
    'nextPage', 'previousPage', 'goToPage', 'goToAnchor', 'setMode', 'setTypography',
    'setColumns', 'goToProgress', 'reflow', 'find', 'findNext', 'findPrevious',
    'clearMarks', 'selectionText', 'clearSelection', 'currentSnippet', 'pageInfo', 'capture'
  ]) {
    assert.equal(typeof env.pager[name], 'function', 'the pager exposes ' + name);
  }
});

test('the reported position stays inside the visible page when the caret snaps back', () => {
  const text = '第一段内容。'.repeat(40) + '第二段内容。'.repeat(40) + '第三段内容。'.repeat(40);
  const env = createReaderDom({ nodeTexts: [text] });
  env.dispatchDomContentLoaded();
  env.timers.runAll();

  // Move to the second page, then let the caret fall back to the very first
  // character: the reader must report the start of the visible page.
  env.pager.goToPage(1);
  env.timers.runAll();
  env.messages.length = 0;
  env.pinCaret(3);
  env.pager.goToPage(1);
  env.timers.runAll();

  const position = env.positions()[env.positions().length - 1];
  assert.ok(position, 'a position is reported');
  const pageStart = env.charsPerPage;
  assert.ok(
    Math.abs(position.progress - pageStart / text.length) < 1e-6,
    `progress ${position.progress} should be the page start ${pageStart / text.length}`
  );
});

test('a locator with collapsed whitespace still finds the passage', () => {
  const first = '  前面   有   空白   的   段落。' + '甲'.repeat(40);
  const second = '后面是需要定位的段落。' + '乙'.repeat(40);
  const env = createReaderDom({
    nodeTexts: [first, second],
    charsPerPage: 20,
    config: { mode: 'paged', textProgress: 0.1, locatorText: '后面是需要定位的段落。' }
  });
  env.dispatchDomContentLoaded();
  env.timers.runAll();

  // The passage sits in a later column, the saved progress points at the
  // first one.
  const located = first.length;
  const locatedPage = Math.floor(located / env.charsPerPage);
  const pageStart = locatedPage * env.charsPerPage;
  assert.equal(env.pager.pageInfo().page, locatedPage + 1, 'the reader opened the page with the passage');
  const position = env.positions()[env.positions().length - 1];
  assert.ok(
    Math.abs(position.progress - pageStart / (first.length + second.length)) < 1e-6,
    `progress ${position.progress} should be the start of the located page`
  );
  assert.ok(located > pageStart, 'the passage is inside the located page');
});

test('a locator from another place is ignored instead of jumping away', () => {
  const text = '甲'.repeat(10000) + '乙'.repeat(10000);
  const env = createReaderDom({
    nodeTexts: [text],
    config: { mode: 'paged', textProgress: 0.1, locatorText: '乙乙乙乙乙乙乙乙' }
  });
  env.dispatchDomContentLoaded();
  env.timers.runAll();

  const position = env.positions()[env.positions().length - 1];
  assert.ok(
    Math.abs(position.progress - 0.1) < 0.001,
    `progress ${position.progress} should stay at the saved progress`
  );
  assert.ok(
    env.messages.some((message) => message.type === 'diag' && message.message.includes('locator ignored')),
    'the ignored locator is reported'
  );
});

test('a windowed reader reports whole book progress and asks for the next window', () => {
  const windowed = buildReaderScript({
    ...DEFAULT_READER_SCRIPT_OPTIONS,
    windowing: true
  });
  const text = '窗口内容。'.repeat(100);
  const env = createReaderDom({
    nodeTexts: [text],
    config: { mode: 'paged', textProgress: 0.05, windowBase: 0, windowSpan: 0.1 },
    script: windowed
  });
  env.dispatchDomContentLoaded();
  env.timers.runAll();

  const position = env.positions()[env.positions().length - 1];
  assert.ok(position.progress >= 0 && position.progress <= 0.1, 'the progress stays inside the window');

  env.messages.length = 0;
  env.pager.goToProgress(0.5);
  assert.ok(
    env.messages.some((message) => message.type === 'window' && message.direction === 'start'),
    'a progress outside the window asks the host for that window'
  );
});

test('a reader without windows never asks for a window', () => {
  const text = '整本内容。'.repeat(100);
  const env = createReaderDom({ nodeTexts: [text], config: { mode: 'paged' } });
  env.dispatchDomContentLoaded();
  env.timers.runAll();
  env.messages.length = 0;
  env.pager.goToProgress(0.5);
  assert.ok(
    !env.messages.some((message) => message.type === 'window'),
    'no window is requested'
  );
  const position = env.positions()[env.positions().length - 1];
  assert.ok(position.progress > 0.3 && position.progress < 0.7, 'the position jumped to the requested progress');
});

test('the reported progress never leaves the book', () => {
  const text = '边界内容。'.repeat(50);
  const env = createReaderDom({ nodeTexts: [text], config: { mode: 'paged' } });
  env.dispatchDomContentLoaded();
  env.timers.runAll();
  env.pager.goToProgress(-3);
  env.pager.goToProgress(4);
  for (const position of env.positions()) {
    assert.ok(position.progress >= 0 && position.progress <= 1, 'progress ' + position.progress + ' is clamped');
  }
});

/**
 * Tests for the whitespace-insensitive text index of the shared reader script.
 *
 * The reader keeps a collapsed copy of the book so a saved passage can be
 * found again. The mapping back to the rendered text used to be one offset
 * per character (a million numbers for a million character book). It is now
 * a sparse checkpoint table: one entry every 64 collapsed characters, plus a
 * short replay to answer a hit.
 *
 * These tests drive the real script source (extracted from the shipped
 * string) and compare it against a reference copy of the old implementation,
 * character by character.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { SHARED_READER_SCRIPT } from 'easyread_core';

// ---------------------------------------------------------------- helpers

/**
 * Extracts one function from the script source. Braces inside strings and
 * comments are ignored so the extraction cannot stop early.
 */
function extractFunction(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, 'the script defines ' + name);
  const open = source.indexOf('{', start);
  let depth = 0;
  let index = open;
  let quote = '';
  while (index < source.length) {
    const ch = source.charAt(index);
    if (quote.length > 0) {
      if (ch === '\\') {
        index += 2;
        continue;
      }
      if (ch === quote) {
        quote = '';
      }
      index += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      index += 1;
      continue;
    }
    if (ch === '/' && source.charAt(index + 1) === '/') {
      const lineEnd = source.indexOf('\n', index);
      index = lineEnd < 0 ? source.length : lineEnd;
      continue;
    }
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        index += 1;
        break;
      }
    }
    index += 1;
  }
  const text = source.substring(start, index);
  assert.ok(text.endsWith('}'), 'the extraction of ' + name + ' is complete');
  return text;
}

/** The checkpoint distance the shipped script uses. */
function checkpointStride() {
  const match = /var NORMALIZED_CHECKPOINT = (\d+);/.exec(SHARED_READER_SCRIPT);
  assert.ok(match, 'the script declares the checkpoint distance');
  return Number(match[1]);
}

/** The whitespace pattern the shipped script uses. */
function collapsedSpacePattern() {
  const match = /var COLLAPSED_SPACE = .*;/.exec(SHARED_READER_SCRIPT);
  assert.ok(match, 'the script declares the collapsed whitespace pattern');
  return match[0];
}

/**
 * Runs the real script functions against a list of text nodes and returns the
 * collapsed text, the checkpoint table and the offset lookup.
 */
function createReaderInternals(nodeTexts) {
  const nodes = nodeTexts.map((value) => ({ nodeType: 3, nodeValue: value }));
  const context = {
    state: { normFlat: null },
    paged: {},
    NodeFilter: { SHOW_TEXT: 4 },
    document: {
      createTreeWalker() {
        let index = 0;
        return {
          nextNode() {
            return index < nodes.length ? nodes[index++] : null;
          }
        };
      }
    }
  };
  vm.createContext(context);
  const source = [
    'var NORMALIZED_CHECKPOINT = ' + checkpointStride() + ';',
    collapsedSpacePattern(),
    extractFunction(SHARED_READER_SCRIPT, 'normalizedFlat'),
    extractFunction(SHARED_READER_SCRIPT, 'isCollapsedSpace'),
    extractFunction(SHARED_READER_SCRIPT, 'normalizedOffsetAt'),
    extractFunction(SHARED_READER_SCRIPT, 'normalizedNodeAt'),
    extractFunction(SHARED_READER_SCRIPT, 'nearestOccurrence')
  ].join('\n');
  new vm.Script(source, { filename: 'ReaderScriptInternals.js' }).runInContext(context);
  return context;
}

/** The old implementation: one offset per non whitespace character. */
function referenceNormalized(nodeTexts) {
  let chars = '';
  const offsets = [];
  let total = 0;
  for (const text of nodeTexts) {
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code === 32 || code === 9 || code === 10 || code === 13 ||
        code === 0x3000 || code === 0xa0 || code === 0x200b || code === 0xfeff) {
        continue;
      }
      chars += text.charAt(i);
      offsets.push(total + i);
    }
    total += text.length;
  }
  return { text: chars, offsets };
}

/** The old occurrence search: a forward scan over the whole haystack. */
function referenceNearest(haystack, needle, expected) {
  let best = -1;
  let bestDistance = Infinity;
  let from = 0;
  while (from < haystack.length) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) {
      break;
    }
    const distance = Math.abs(at - expected);
    if (distance < bestDistance) {
      best = at;
      bestDistance = distance;
    }
    from = at + 1;
  }
  return best;
}

function makePrng(seed) {
  let state = seed >>> 0;
  return (max) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % max;
  };
}

const ALPHABET = '甲乙丙丁中文测试内容段落';
const SPACES = [' ', '  ', '\t', '\n', '\r\n', '　', ' ', '', '﻿'];

/** Random text with plenty of whitespace in between. */
function randomNodeTexts(rounds, seed) {
  const random = makePrng(seed);
  const nodes = [];
  for (let round = 0; round < rounds; round++) {
    let text = '';
    const parts = 1 + random(12);
    for (let part = 0; part < parts; part++) {
      text += SPACES[random(SPACES.length)];
      const length = random(40);
      for (let i = 0; i < length; i++) {
        text += ALPHABET.charAt(random(ALPHABET.length));
      }
    }
    text += SPACES[random(SPACES.length)];
    nodes.push(text);
  }
  return nodes;
}

// ---------------------------------------------------------------- tests

test('the collapsed text and every offset match the old implementation', () => {  const samples = [
    ['hello world'],
    ['  前面   有   空白   的   段落。', '后面是需要定位的段落。'],
    ['第一行\n第二行\r\n第三行\t第四行'],
    ['全角　空格与不间断 空格'],
    ['零宽与 BOM﻿字符'],
    [''],
    ['   '],
    ['a', '', 'b'],
    ['😀 emoji 与中文混排 😀'],
    ['甲'.repeat(500)]
  ];
  for (const nodeTexts of samples) {
    const context = createReaderInternals(nodeTexts);
    const norm = context.normalizedFlat();
    const reference = referenceNormalized(nodeTexts);
    assert.equal(norm.text, reference.text, 'the collapsed text is unchanged');
    assert.equal(
      norm.checkpoints.length,
      reference.offsets.length === 0 ? 0 : Math.ceil(reference.offsets.length / checkpointStride()),
      'one checkpoint per checkpoint distance collapsed characters'
    );
    for (let i = 0; i < reference.offsets.length; i++) {
      assert.equal(
        context.normalizedOffsetAt(norm, i),
        reference.offsets[i],
        `offset ${i} of ${JSON.stringify(nodeTexts)}`
      );
    }
  }
});

test('random text keeps every offset of the old implementation', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const nodeTexts = randomNodeTexts(6, seed * 7919);
    const context = createReaderInternals(nodeTexts);
    const norm = context.normalizedFlat();
    const reference = referenceNormalized(nodeTexts);
    assert.equal(norm.text, reference.text, 'the collapsed text is unchanged (seed ' + seed + ')');
    for (let i = 0; i < reference.offsets.length; i++) {
      assert.equal(
        context.normalizedOffsetAt(norm, i),
        reference.offsets[i],
        `offset ${i} (seed ${seed})`
      );
    }
  }
});

test('the checkpoint table stays sparse for a long book', () => {
  const nodeTexts = ['甲乙丙丁'.repeat(50000)];
  const context = createReaderInternals(nodeTexts);
  const norm = context.normalizedFlat();
  const reference = referenceNormalized(nodeTexts);
  assert.equal(norm.text.length, reference.offsets.length);
  assert.equal(norm.checkpoints.length, Math.ceil(reference.offsets.length / checkpointStride()));
  assert.ok(
    norm.checkpoints.length * 4 < reference.offsets.length,
    'the table stores far fewer numbers than one offset per character'
  );
  // The first and the last offset still resolve.
  assert.equal(context.normalizedOffsetAt(norm, 0), reference.offsets[0]);
  assert.equal(
    context.normalizedOffsetAt(norm, reference.offsets.length - 1),
    reference.offsets[reference.offsets.length - 1]
  );
});

test('the nearest occurrence is the same one the forward scan found', () => {
  const haystacks = [
    'abcabcabcabcabc',
    '甲乙丙丁甲乙丙丁甲乙丙丁',
    'the quick brown fox jumps over the lazy dog',
    'aaaa',
    'zzzzzzzz'
  ];
  const needles = ['abc', '甲乙', 'quick', 'a', 'dog', 'zz', 'nope'];
  for (const haystack of haystacks) {
    for (const needle of needles) {
      for (let expected = -2; expected <= haystack.length + 2; expected += 0.5) {
        const context = createReaderInternals([]);
        assert.equal(
          context.nearestOccurrence(haystack, needle, expected),
          referenceNearest(haystack, needle, expected),
          `needle ${needle} at ${expected} in ${haystack}`
        );
      }
    }
  }
});

test('the nearest occurrence search stays correct for random haystacks', () => {
  const random = makePrng(20240607);
  for (let round = 0; round < 200; round++) {
    let haystack = '';
    const length = 1 + random(60);
    for (let i = 0; i < length; i++) {
      haystack += '甲乙丙丁戊'[random(5)];
    }
    const needle = haystack.substring(random(haystack.length), random(haystack.length) + 3);
    const expected = random(haystack.length + 4) - 2;
    const context = createReaderInternals([]);
    assert.equal(
      context.nearestOccurrence(haystack, needle, expected),
      referenceNearest(haystack, needle, expected),
      `round ${round}`
    );
  }
});

// ---------------------------------------------------------------- reuse

/**
 * A small reader DOM that counts how often the text is walked. The collapsed
 * text may only be rebuilt when the text itself changed: a new layout (font
 * size, rotation, column change) has to reuse it.
 */
function createCountingReader(nodeTexts, config = {}) {
  let nodes = nodeTexts.map((value) => ({ nodeType: 3, nodeValue: value, parentNode: {} }));
  let walkerCalls = 0;
  const timers = [];
  const makeStyle = () => ({
    props: {},
    setProperty(name, value) { this.props[name] = String(value); },
    getPropertyValue(name) { return this.props[name] || ''; }
  });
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
    get scrollWidth() { return 2400; },
    style: makeStyle(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 2400, height: 1200 }),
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
      walkerCalls += 1;
      let index = 0;
      return {
        nextNode() {
          return index < nodes.length ? nodes[index++] : null;
        }
      };
    },
    caretRangeFromPoint() {
      return { startContainer: nodes[0], startOffset: 0 };
    },
    createRange() {
      let node = null;
      let local = 0;
      return {
        setStart(target, offset) { node = target; local = offset; },
        setEnd() {},
        setStartBefore() {},
        setEndBefore() {},
        getBoundingClientRect() { return { left: 0, top: 0 }; }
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
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {},
    console,
    Date
  };
  context.window = context;
  context.__EASYREAD__ = config;
  context.addEventListener = () => {};
  context.easyread = { postMessage: () => {} };
  context.getSelection = () => ({ toString: () => '', removeAllRanges() {} });

  vm.createContext(context);
  new vm.Script(SHARED_READER_SCRIPT, { filename: 'ReaderScript.js' }).runInContext(context);

  return {
    pager: context.window.easyreadPager,
    walkerCalls() { return walkerCalls; },
    runTimers() {
      while (timers.length > 0) {
        const fn = timers.shift();
        fn();
      }
    },
    start() {
      for (const fn of documentListeners.get('DOMContentLoaded') || []) fn();
      this.runTimers();
    },
    replaceText(values) {
      nodes = values.map((value) => ({ nodeType: 3, nodeValue: value, parentNode: {} }));
    }
  };
}

test('a new layout reuses the collapsed text, new content rebuilds it', () => {
  const text = '甲乙丙丁戊己庚辛壬癸'.repeat(200);
  const reader = createCountingReader([text], {
    mode: 'paged',
    textProgress: 0.2,
    locatorText: '甲乙丙丁戊己庚辛'
  });
  reader.start();
  const afterStart = reader.walkerCalls();
  assert.ok(afterStart >= 2, 'the first layout walks the text for the map and for the collapsed text');

  // A typography change re-lays the book out but keeps the same characters:
  // the collapsed text must survive.
  reader.pager.setTypography(22, 1.8, 0.08, 'paper', 'serif');
  assert.equal(
    reader.walkerCalls(),
    afterStart + 1,
    'only the text map is rebuilt, the collapsed text is reused'
  );

  // New characters mean new content: the collapsed text has to be rebuilt.
  reader.replaceText([text + '新的一段内容']);
  reader.pager.setTypography(20, 1.8, 0.08, 'paper', 'serif');
  assert.equal(
    reader.walkerCalls(),
    afterStart + 3,
    'the map and the collapsed text are rebuilt for new content'
  );
});

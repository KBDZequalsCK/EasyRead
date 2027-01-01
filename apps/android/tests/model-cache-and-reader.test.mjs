import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { CORE_PARSER_VERSION, TextChapter, TextModel, ZenTextLocator } from 'easyread_core';
import { READER_SCRIPT } from '../web/src/reader/ReaderScript.ts';

const TOKEN = 'abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdef1234';

function createFsNative() {
  const filesInfo = '/data/user/0/com.kbdz.easyread/files/EasyRead';
  const cacheInfo = '/data/user/0/com.kbdz.easyread/cache/EasyRead';
  const pathsInfo = {
    files: filesInfo, cache: cacheInfo, books: filesInfo + '/Books', cloudBooks: filesInfo + '/ZenReaderBooks'
  };
  const fs = new Map();
  const mtimes = new Map();
  let tick = 1000;
  const native = {
    paths: () => JSON.stringify(pathsInfo),
    exists: (p) => fs.has(p),
    fileSize: (p) => (fs.has(p) ? fs.get(p).length : 0),
    mtime: (p) => mtimes.get(p) || 1,
    readText: (p) => (fs.has(p) ? new TextDecoder().decode(fs.get(p)) : ''),
    writeText: (p, text) => { fs.set(p, new TextEncoder().encode(text)); mtimes.set(p, ++tick); return true; },
    writeBase64: (p, b) => { fs.set(p, new Uint8Array(Buffer.from(b, 'base64'))); return true; },
    rename: (from, to) => {
      if (!fs.has(from)) return false;
      fs.set(to, fs.get(from));
      fs.delete(from);
      mtimes.set(to, ++tick);
      return true;
    },
    mkdirs: () => true,
    delete: (p) => {
      for (const k of Array.from(fs.keys())) {
        if (k === p || k.startsWith(p + '/')) fs.delete(k);
      }
      return true;
    },
    list: (dir) => {
      const prefix = dir + '/';
      const names = [];
      for (const k of fs.keys()) {
        if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) names.push(k.slice(prefix.length));
      }
      return JSON.stringify(names);
    },
    readChunkBase64: (p, offset, length) =>
      fs.has(p) ? Buffer.from(fs.get(p).subarray(offset, offset + length)).toString('base64') : ''
  };
  globalThis.window = {
    __EASYREAD_BOOT_TOKEN__: TOKEN,
    Native: new Proxy(native, {
      get(t, prop) {
        if (!(prop in t)) return () => false;
        return (token, ...args) => {
          if (token !== TOKEN) throw new Error('bad token');
          return t[prop](...args);
        };
      }
    }),
    addEventListener() {}
  };
  return { fs, mtimes, pathsInfo };
}

const store = createFsNative();

const { BookService, buildModelCacheKey, renderCacheKey, serializeTextModelCache, deserializeTextModelCache } =
  await import('../web/src/services/BookService.ts');
const { AppPaths } = await import('../web/src/services/AppPaths.ts');
const { LibraryBook } = await import('../web/src/model/LibraryModels.ts');
const { READER_DOCUMENT_VERSION } = await import('../web/src/services/ReaderDocument.ts');

function makeModel() {
  const model = new TextModel();
  const c0 = new TextChapter();
  c0.text = '第一章 开场';
  c0.start = 0;
  c0.length = c0.text.length;
  const c1 = new TextChapter();
  c1.text = '第二章 发展高潮';
  c1.start = c0.length;
  c1.length = c1.text.length;
  model.chapters = [c0, c1];
  model.totalLength = c0.length + c1.length;
  return model;
}

test('model cache key invalidates on size, mtime, parser version and reader doc version', () => {
  const base = buildModelCacheKey('b1', 100, 200, 'p1', 'd1');
  assert.equal(base, buildModelCacheKey('b1', 100, 200, 'p1', 'd1'));
  assert.notEqual(base, buildModelCacheKey('b2', 100, 200, 'p1', 'd1'));
  assert.notEqual(base, buildModelCacheKey('b1', 101, 200, 'p1', 'd1'));
  assert.notEqual(base, buildModelCacheKey('b1', 100, 201, 'p1', 'd1'));
  assert.notEqual(base, buildModelCacheKey('b1', 100, 200, 'p2', 'd1'));
  assert.notEqual(base, buildModelCacheKey('b1', 100, 200, 'p1', 'd2'));
  assert.ok(buildModelCacheKey('b1', 1, 2).includes(CORE_PARSER_VERSION));
  assert.ok(buildModelCacheKey('b1', 1, 2).includes(READER_DOCUMENT_VERSION));
});

test('render and model cache keys embed bumped CORE_PARSER_VERSION and READER_DOCUMENT_VERSION', () => {
  assert.equal(READER_DOCUMENT_VERSION, '5');
  assert.equal(CORE_PARSER_VERSION, '2027.01.01.1');
  const modelKey = buildModelCacheKey('b1', 100, 200);
  const renderKey = renderCacheKey('/books/a.epub', 100, 200, 'EPUB', '1');
  assert.ok(modelKey.includes(CORE_PARSER_VERSION) && modelKey.includes(READER_DOCUMENT_VERSION));
  assert.ok(renderKey.includes(CORE_PARSER_VERSION) && renderKey.includes(READER_DOCUMENT_VERSION));
  assert.notEqual(renderKey, renderCacheKey('/books/a.epub', 100, 200, 'EPUB', '1', CORE_PARSER_VERSION, '4'));
  assert.notEqual(modelKey, buildModelCacheKey('b1', 100, 200, CORE_PARSER_VERSION, '4'));
});

test('textModel cache serializes into real TextModel/TextChapter instances usable by ZenTextLocator', () => {
  const model = makeModel();
  const key = 'k123';
  const raw = serializeTextModelCache(key, model);
  const restored = deserializeTextModelCache(raw, key);
  assert.ok(restored instanceof TextModel);
  assert.ok(restored.chapters[0] instanceof TextChapter);
  assert.equal(restored.totalLength, model.totalLength);
  assert.equal(restored.chapters[1].text, model.chapters[1].text);
  assert.equal(restored.chapters[1].start, model.chapters[1].start);
  assert.equal(restored.chapters[1].length, model.chapters[1].length);

  const located = ZenTextLocator.locate(0.5, restored);
  assert.ok(located !== null && typeof located.readText === 'string');
  const byText = ZenTextLocator.locateByText('第二章', 0.5, restored);
  assert.ok(byText !== null);

  assert.equal(deserializeTextModelCache(raw, 'wrong-key'), null);
  assert.equal(deserializeTextModelCache('{broken', key), null);
  assert.equal(deserializeTextModelCache(JSON.stringify({ version: 99, key, model: {} }), key), null);
  assert.equal(deserializeTextModelCache(JSON.stringify({ version: 1, key, model: { totalLength: 5, chapters: [{}] } }), key), null);
});

test('BookService.textModel reads disk cache before re-render, invalidates on mtime and writes on miss', () => {
  store.fs.clear();
  store.mtimes.clear();
  const book = new LibraryBook();
  book.id = 'txtModelBook1';
  book.format = 'TXT';
  book.title = '测试文本';
  book.path = store.pathsInfo.books + '/novel.txt';
  const realContent = '第一章\n真实正文内容。'.repeat(60);
  store.fs.set(book.path, new TextEncoder().encode(realContent));
  store.mtimes.set(book.path, 555);
  book.size = store.fs.get(book.path).length;

  // Seed disk cache with a sentinel model that does not appear in the real TXT.
  const key = buildModelCacheKey(book.id, book.size, 555);
  const sentinel = new TextModel();
  const sc = new TextChapter();
  sc.text = 'DISK_SENTINEL_MODEL_TEXT';
  sc.start = 0;
  sc.length = sc.text.length;
  sentinel.chapters = [sc];
  sentinel.totalLength = sc.length;
  const dir = AppPaths.modelsCache();
  store.fs.set(dir + '/' + book.id + '.json', new TextEncoder().encode(serializeTextModelCache(key, sentinel)));

  const service = new BookService();
  const hit = service.textModel(book);
  assert.ok(hit !== null);
  assert.equal(hit.chapters[0].text, 'DISK_SENTINEL_MODEL_TEXT', 'must load model from disk without full parse');

  // mtime change invalidates disk cache and falls back to parsing real file.
  store.mtimes.set(book.path, 556);
  const reparsed = service.textModel(book);
  assert.ok(reparsed !== null && reparsed.chapters[0].text.includes('真实正文内容'));
  assert.notEqual(reparsed.chapters[0].text, 'DISK_SENTINEL_MODEL_TEXT');

  // New service instance (cold memory) reads freshly written disk model.
  const service2 = new BookService();
  const coldHit = service2.textModel(book);
  assert.ok(coldHit !== null && coldHit.totalLength > 0);
});

/* ---------------- ReaderScript VM tests with lightweight DOM ---------------- */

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
    runAll(max = 500) {
      let count = 0;
      while (timers.size > 0 && count < max) {
        const next = Array.from(timers.entries()).sort((a, b) => a[1].delay - b[1].delay)[0];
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

function createReaderVm({ nodeTexts, fontsReady, scrollWidth = 800 * 3 }) {
  const timers = createFakeTimers();
  const messages = [];
  const textNodes = nodeTexts.map((value) => ({ nodeType: 3, nodeValue: value, parentNode: {} }));
  let walkerCount = 0;
  let caretCalls = 0;
  const caret = { node: textNodes[0], offset: 0 };
  const elementListeners = new Map();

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
      columnGap: ''
    };
  };
  const pagedLeft = () => {
    const m = /translateX\((-?[0-9.]+)px\)/.exec(paged.style.transform || '');
    return m ? Number(m[1]) : 0;
  };
  const frame = {
    clientWidth: 800, clientHeight: 1200, style: makeStyle(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 1200 })
  };
  const viewport = {
    clientWidth: 800, clientHeight: 1200, scrollTop: 0, scrollHeight: 1200,
    style: makeStyle(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 1200 }),
    addEventListener() {},
    scrollTo() {}
  };
  const paged = {
    clientWidth: 800, clientHeight: 1200, scrollWidth, style: makeStyle(),
    getBoundingClientRect: () => ({ left: pagedLeft(), top: 0, width: scrollWidth, height: 1200 }),
    addEventListener(type, fn) {
      const list = elementListeners.get(type) || [];
      list.push(fn);
      elementListeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = elementListeners.get(type) || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    querySelectorAll() { return []; }
  };

  const docListeners = new Map();
  const documentObj = {
    readyState: 'loading',
    fonts: fontsReady !== undefined ? { ready: fontsReady } : undefined,
    documentElement: { style: makeStyle(), setAttribute() {}, getAttribute() { return null; } },
    getElementById(id) {
      if (id === 'er-frame') return frame;
      if (id === 'er-viewport') return viewport;
      if (id === 'er-paged') return paged;
      return null;
    },
    addEventListener(type, fn) {
      const list = docListeners.get(type) || [];
      list.push(fn);
      docListeners.set(type, list);
    },
    createTreeWalker() {
      walkerCount++;
      let index = 0;
      return {
        nextNode() {
          return index < textNodes.length ? textNodes[index++] : null;
        }
      };
    },
    caretRangeFromPoint() {
      caretCalls++;
      return { startContainer: caret.node, startOffset: caret.offset };
    },
    createRange() {
      return { setStart() {}, setEnd() {}, setStartBefore() {}, setEndBefore() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    },
    createTextNode(text) { return { nodeType: 3, nodeValue: text }; }
  };

  const context = {
    document: documentObj,
    NodeFilter: { SHOW_TEXT: 4 },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    console,
    postMessageData: null
  };
  context.window = context;
  context.parent = { postMessage() {} };
  context.addEventListener = () => {};
  context.easyread = { postMessage: (json) => messages.push(JSON.parse(json)) };
  context.getSelection = () => ({ toString: () => '', removeAllRanges() {} });

  vm.createContext(context);
  new vm.Script(READER_SCRIPT, { filename: 'ReaderScript.js' }).runInContext(context);
  assert.equal(typeof context.window.easyreadPager?.goToPage, 'function');

  return {
    context, pager: context.window.easyreadPager, timers, messages, textNodes, caret, paged, docListeners,
    getWalkerCount: () => walkerCount,
    getCaretCalls: () => caretCalls,
    resetCaretCalls: () => { caretCalls = 0; },
    dispatchDomContentLoaded() {
      for (const fn of docListeners.get('DOMContentLoaded') || []) fn();
    },
    fireTransitionEnd() {
      for (const fn of elementListeners.get('transitionend') || []) {
        fn({ target: paged, propertyName: 'transform' });
      }
    },
    listenerCount(type) {
      return (elementListeners.get(type) || []).length;
    }
  };
}

test('ReaderScript offsetAtPoint via Map returns exact cross-node offsets and snippets', () => {
  const t0 = '第一段开头文字内容。';
  const t1 = '第二段中间文字内容，长度稍长一些。';
  const t2 = '第三段结尾文字内容，用于验证二分或映射偏移。';
  const full = t0 + t1 + t2;
  const env = createReaderVm({ nodeTexts: [t0, t1, t2] });
  env.dispatchDomContentLoaded();

  const node2Start = t0.length + t1.length;
  env.caret.node = env.textNodes[2];
  env.caret.offset = 5;
  const expectedOffset = node2Start + 5;
  const expectedSnippet = full.substring(expectedOffset, expectedOffset + 80).replace(/\s+/g, ' ').trim().substring(0, 60);
  assert.equal(env.pager.currentSnippet(), expectedSnippet);

  const cap = env.pager.capture();
  assert.ok(Math.abs(cap.progress - expectedOffset / full.length) < 1e-6,
    `capture progress ${cap.progress} should match offset fraction ${expectedOffset / full.length}`);
});

test('ReaderScript reportPosition uses one caret lookup uncached and zero cached', () => {
  const t0 = '第一章 ' + '测试文字段落。'.repeat(300);
  const t1 = '第二章 ' + '后续内容文字。'.repeat(300);
  const env = createReaderVm({ nodeTexts: [t0, t1], scrollWidth: 800 * 5 });
  env.dispatchDomContentLoaded();
  env.timers.runAll();

  env.caret.node = env.textNodes[0];
  env.caret.offset = 120;
  env.pager.goToPage(2, 120);
  env.messages.length = 0;
  env.resetCaretCalls();
  env.fireTransitionEnd();
  const positions1 = env.messages.filter((m) => m.type === 'position');
  assert.equal(positions1.length, 1, 'one settled page turn reports once');
  assert.equal(env.getCaretCalls(), 1, 'uncached paged reportPosition must call caretRangeFromPoint exactly once');

  env.messages.length = 0;
  env.resetCaretCalls();
  env.pager.goToPage(2, 120); // same page, same layout version -> cache hit
  env.fireTransitionEnd();
  assert.equal(env.getCaretCalls(), 0, 'cached reportPosition must not touch caret/DOM again');
  assert.equal(env.messages.filter((m) => m.type === 'position').length, 1);
});

test('ReaderScript rapid goToPage cancels pending timers and transition listeners', () => {
  const text = '长文本内容。'.repeat(500);
  const env = createReaderVm({ nodeTexts: [text], scrollWidth: 800 * 6 });
  env.dispatchDomContentLoaded();
  env.timers.runAll();
  env.messages.length = 0;

  env.pager.goToPage(1);
  env.pager.goToPage(2);
  env.pager.goToPage(3);
  assert.equal(env.listenerCount('transitionend'), 1, 'only latest transition listener stays attached');
  assert.equal(env.timers.size(), 1, 'previous fallback timers are cleared on rapid page turns');
  env.fireTransitionEnd();
  env.timers.runAll();
  const positions = env.messages.filter((m) => m.type === 'position');
  assert.equal(positions.length, 1, 'only final page turn reports position');
  assert.equal(positions[0].page, 4);
});

test('ReaderScript setup skips 450ms reflow once fonts.ready settled, fallback runs when unsettled', async () => {
  const text = '字体测试文本。'.repeat(100);
  const resolved = createReaderVm({ nodeTexts: [text], fontsReady: Promise.resolve() });
  resolved.dispatchDomContentLoaded();
  await new Promise((r) => setTimeout(r, 5));
  resolved.timers.runAll();
  assert.equal(resolved.getWalkerCount(), 2, 'fonts already settled: initial + fonts.ready layouts only');

  let resolveLate;
  const pendingFonts = new Promise((r) => { resolveLate = r; });
  const unsettled = createReaderVm({ nodeTexts: [text], fontsReady: pendingFonts });
  unsettled.dispatchDomContentLoaded();
  assert.equal(unsettled.getWalkerCount(), 1);
  unsettled.timers.runAll();
  assert.equal(unsettled.getWalkerCount(), 2, 'unsettled fonts trigger single 450ms fallback layout');
  resolveLate();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(unsettled.getWalkerCount(), 2, 'late fonts.ready must not layout a third time after fallback');
});

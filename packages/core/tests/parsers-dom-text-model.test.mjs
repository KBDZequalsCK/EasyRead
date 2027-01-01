import test from 'node:test';
import assert from 'node:assert/strict';

import { modelFromDomRoot } from 'easyread_core';

function textNode(value) {
  return { nodeType: 3, nodeValue: value };
}

function element(tagName, children = [], attrs = {}, withGetAttribute = true) {
  const node = {
    nodeType: 1,
    tagName,
    attrs,
    getAttribute(name) {
      assert.equal(this, node, 'getAttribute must be invoked with element as this');
      return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
    },
  };
  if (!withGetAttribute) {
    delete node.getAttribute;
  }
  for (let i = 0; i < children.length; i++) {
    childLink(children[i], children[i + 1] || null);
  }
  node.firstChild = children.length > 0 ? children[0] : null;
  return node;
}

function childLink(node, next) {
  node.nextSibling = next;
}

function body(children, attrs = {}, withGetAttribute = true) {
  return element('div', children, { id: 'page', ...attrs }, withGetAttribute);
}

test('dom text model: block breaks, br and inline tags follow pager rules', () => {
  const blockTags = ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TR', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'PRE', 'FIGURE'];
  const children = blockTags.map((tag, i) => element(tag.toLowerCase(), [textNode(`b${i}`)]));
  children.push(element('span', [textNode('in'), element('em', [textNode('line')])]));
  children.push(element('br'), element('br'), textNode('尾'));
  const model = modelFromDomRoot(body(children), []);
  const expectedText = blockTags.map((_, i) => `b${i}\n`).join('') + 'inline\n\n尾';
  assert.deepEqual(model, {
    chapters: [{ text: expectedText, start: 0, length: expectedText.length }],
    totalLength: expectedText.length,
  });
});

test('dom text model: script/style/noscript/template subtrees and non-element nodes are skipped', () => {
  const root = body([
    { nodeType: 8, nodeValue: 'comment must not count' },
    { nodeType: 4, nodeValue: 'cdata must not count' },
    textNode('前'),
    element('script', [textNode('var x = 1;'), element('p', [textNode('hidden')], { id: 'hidden-id' })]),
    element('style', [textNode('.a{color:red}')]),
    element('noscript', [textNode('no js')]),
    element('template', [textNode('tpl'), element('div', [textNode('tpl-div')])]),
    element('p', [textNode('后')], { id: 'real' }),
  ]);
  const model = modelFromDomRoot(root, [{ anchor: 'hidden-id' }, { anchor: 'real' }]);
  assert.deepEqual(model, {
    chapters: [{ text: '前', start: 0, length: 1 }, { text: '后\n', start: 1, length: 2 }],
    totalLength: 3,
  });
});

test('dom text model: anchor ordering, section::frag resolution, empty inner anchors and non-string anchors', () => {
  const root = body([
    element('section', [
      textNode('sec0'),
      element('span', [textNode('named-span')], { name: 'frag-name' }),
      element('span', [textNode('name-shadow')], { name: 'frag-id' }),
      element('p', [textNode('p-by-id')], { id: 'frag-id' }),
      element('p', [textNode('p-dup')], { id: 'dup' }),
    ], { id: 'sec0' }),
    element('section', [textNode('sec1')], { id: 'sec1' }),
    element('div', [textNode('by-name-first')], { name: 'shared-name', id: 'by-id' }),
    element('div', [textNode('by-name-second')], { name: 'shared-name' }),
  ]);

  const fullText =
    'sec0' +
    'named-span' +
    'name-shadow' +
    'p-by-id\n' +
    'p-dup\n' +
    '\n' +
    'sec1\n' +
    'by-name-first\n' +
    'by-name-second\n';

  const sec1Offset = fullText.indexOf('sec1\n');
  const byNameFirstOffset = fullText.indexOf('by-name-first');

  const outOfOrderAndLoose = modelFromDomRoot(root, [
    { anchor: 'missing' },
    { anchor: '' },
    null,
    {},
    { anchor: 42 },
    { anchor: 'sec1' },
    { anchor: 'sec0::frag-name' },
    { anchor: 'sec0::missing-frag' },
    { anchor: 'sec0::' },
    { anchor: 'dup' },
    { anchor: 'shared-name' },
  ]);
  const expectedSlice1 = fullText.slice(0, sec1Offset);
  const expectedSlice2 = 'sec1\n';
  const expectedSlice3 = fullText.slice(byNameFirstOffset);
  assert.deepEqual(outOfOrderAndLoose, {
    chapters: [
      { text: expectedSlice1, start: 0, length: expectedSlice1.length },
      { text: expectedSlice2, start: expectedSlice1.length, length: expectedSlice2.length },
      {
        text: expectedSlice3,
        start: expectedSlice1.length + expectedSlice2.length,
        length: expectedSlice3.length,
      },
    ],
    totalLength: fullText.length,
  });

  const fragIdOffset = fullText.indexOf('p-by-id');
  const fragByIdWinsOverEarlierName = modelFromDomRoot(root, [{ anchor: 'sec0::frag-id' }]);
  assert.deepEqual(fragByIdWinsOverEarlierName, {
    chapters: [
      { text: fullText.slice(0, fragIdOffset), start: 0, length: fragIdOffset },
      {
        text: fullText.slice(fragIdOffset),
        start: fragIdOffset,
        length: fullText.length - fragIdOffset,
      },
    ],
    totalLength: fullText.length,
  });

  const namedSpanOffset = fullText.indexOf('named-span');
  const fragByName = modelFromDomRoot(root, [{ anchor: 'sec0::frag-name' }]);
  assert.deepEqual(fragByName, {
    chapters: [
      { text: fullText.slice(0, namedSpanOffset), start: 0, length: namedSpanOffset },
      {
        text: fullText.slice(namedSpanOffset),
        start: namedSpanOffset,
        length: fullText.length - namedSpanOffset,
      },
    ],
    totalLength: fullText.length,
  });
  assert.equal(fullText.slice(0, namedSpanOffset), 'sec0');

  const fallbackToSection = modelFromDomRoot(root, [
    { anchor: 'sec0::' },
    { anchor: 'sec1::missing-frag' },
    { anchor: 'sec1::' },
  ]);
  assert.deepEqual(fallbackToSection, {
    chapters: [
      { text: fullText.slice(0, sec1Offset), start: 0, length: sec1Offset },
      {
        text: fullText.slice(sec1Offset),
        start: sec1Offset,
        length: fullText.length - sec1Offset,
      },
    ],
    totalLength: fullText.length,
  });
});

test('dom text model: first id and first name occurrence win, byId beats byName', () => {
  const root = body([
    element('p', [textNode('A')], { id: 'x' }),
    element('p', [textNode('B')], { name: 'x' }),
    element('p', [textNode('C')], { id: 'n' }),
    element('p', [textNode('D')], { name: 'n' }),
    element('p', [textNode('E')], { id: 'dup' }),
    element('p', [textNode('F')], { id: 'dup' }),
  ]);
  const model = modelFromDomRoot(root, [{ anchor: 'n' }, { anchor: 'x' }, { anchor: 'dup' }]);
  assert.deepEqual(model, {
    chapters: [
      { text: 'A\nB\n', start: 0, length: 4 },
      { text: 'C\nD\n', start: 4, length: 4 },
      { text: 'E\nF\n', start: 8, length: 4 },
    ],
    totalLength: 12,
  });
});

test('dom text model: root itself is not indexed, only its descendants', () => {
  const root = element('section', [textNode('abc')], { id: 'root-id' });
  const model = modelFromDomRoot(root, [{ anchor: 'root-id' }]);
  assert.deepEqual(model, { chapters: [{ text: 'abc', start: 0, length: 3 }], totalLength: 3 });
});

test('dom text model: whitespace-only, br-only, null root, null chapters and non-array chapters', () => {
  assert.deepEqual(modelFromDomRoot(null, [{ anchor: 'a' }]), { chapters: [], totalLength: 0 });
  assert.deepEqual(modelFromDomRoot(body([]), [{ anchor: 'a' }]), { chapters: [], totalLength: 0 });
  assert.deepEqual(modelFromDomRoot(body([textNode('')]), []), { chapters: [], totalLength: 0 });
  assert.deepEqual(modelFromDomRoot(body([element('script', [textNode('x')])]), []), { chapters: [], totalLength: 0 });

  assert.deepEqual(modelFromDomRoot(body([textNode('　 \t')]), null), {
    chapters: [{ text: '　 \t', start: 0, length: 3 }],
    totalLength: 3,
  });
  assert.deepEqual(modelFromDomRoot(body([element('br')]), undefined), {
    chapters: [{ text: '\n', start: 0, length: 1 }],
    totalLength: 1,
  });
  assert.deepEqual(modelFromDomRoot(body([element('p', [textNode('ok')], { id: 'a' })]), {}), {
    chapters: [{ text: 'ok\n', start: 0, length: 3 }],
    totalLength: 3,
  });
});

test('dom text model: nodes without getAttribute are handled', () => {
  const bare = element('div', [textNode('裸节点')], {}, false);
  assert.deepEqual(modelFromDomRoot(bare, [{ anchor: 'any' }]), {
    chapters: [{ text: '裸节点', start: 0, length: 3 }],
    totalLength: 3,
  });
});

test('dom text model: UTF-16 offsets with CJK, full-width spaces and emoji match joined text', () => {
  const root = body([
    element('p', [textNode('😀😀开篇\u3000')], { id: 'c0' }),
    element('p', [textNode('中段𠮷野')], { id: 'c1' }),
    element('p', [textNode('终🚀')], { id: 'c2' }),
  ]);
  const model = modelFromDomRoot(root, [
    { anchor: 'c0' },
    { anchor: 'c1' },
    { anchor: 'c2' },
    { anchor: 'c1' },
  ]);
  const expectedTexts = ['😀😀开篇\u3000\n', '中段𠮷野\n', '终🚀\n'];
  const expectedJoined = expectedTexts.join('');
  assert.equal(model.chapters.map((c) => c.text).join(''), expectedJoined);
  assert.equal(model.totalLength, expectedJoined.length);
  let cursor = 0;
  model.chapters.forEach((chapter, i) => {
    assert.equal(chapter.start, cursor);
    assert.equal(chapter.length, expectedTexts[i].length);
    assert.equal(chapter.text, expectedTexts[i]);
    cursor += chapter.length;
  });
});

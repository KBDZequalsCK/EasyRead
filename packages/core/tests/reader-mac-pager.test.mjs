/**
 * Tests for the macOS reader pager script hosted in packages/core.
 *
 * The pinned sha256 digests below were computed from the actual Swift 5.8
 * ReaderPagerScript.didFinishScript(...) output compiled from
 * apps/mac/Sources/EasyRead/ReaderPagerScript.swift. Pinning digests keeps the
 * byte-exact equivalence check meaningful after wave 2 removes the Swift file.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

import {
  DEFAULT_MAC_PAGER_SCRIPT_OPTIONS,
  buildMacPagerScript,
} from 'easyread_core';

function opts(overrides = {}) {
  return { ...DEFAULT_MAC_PAGER_SCRIPT_OPTIONS, ...overrides };
}

function sha256(text) {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
}

test('default options build valid JavaScript with exact raw-string boundaries and no leftover tokens', () => {
  const script = buildMacPagerScript(DEFAULT_MAC_PAGER_SCRIPT_OPTIONS);
  new vm.Script(script, { filename: 'mac-pager-default.js' });
  assert.ok(script.startsWith('(function () {\n'), 'starts with IIFE right after Swift opening delimiter');
  assert.ok(script.endsWith('})();\n'), 'ends with single newline before closing Swift delimiter');
  assert.ok(!script.endsWith('})();\n\n'), 'no extra trailing newline');
  assert.ok(!script.includes('__ER_MAC_'), 'no unreplaced core placeholders');
  assert.ok(!script.includes('\\#('), 'no unreplaced Swift interpolations');
  for (const marker of ['buildReaderTextIndex', 'readerTopPoints', '__intelReaderGoTo', 'readerPager']) {
    assert.ok(script.includes(marker), 'contains ' + marker);
  }
});

test('textFraction nil, clamping and Swift Double literal formatting match Swift', () => {
  const nilScript = buildMacPagerScript(opts({ hasTextFraction: false, textFraction: 0.75 }));
  assert.ok(nilScript.includes('var initialTextFraction = null;'));

  const cases = [
    [0, '0.0'],
    [-0, '0.0'],
    [-0.5, '0.0'],
    [1, '1.0'],
    [2.5, '1.0'],
    [0.3, '0.3'],
    [0.0001, '0.0001'],
    [0.00001, '1e-05'],
  ];
  for (const [value, expected] of cases) {
    const script = buildMacPagerScript(opts({ hasTextFraction: true, textFraction: value }));
    assert.ok(script.includes(`  var initialTextFraction = ${expected};`), `textFraction ${value} -> ${expected}`);
    new vm.Script(script);
  }
});

test('fallbackProgress uses Swift Double interpolation (integers carry .0, exponents two digits)', () => {
  const cases = [
    [0, '0.0'],
    [1, '1.0'],
    [-0.25, '-0.25'],
    [1.25, '1.25'],
    [0.3, '0.3'],
    [0.00001, '1e-05'],
  ];
  for (const [value, expected] of cases) {
    const script = buildMacPagerScript(opts({ fallbackProgress: value }));
    assert.ok(script.includes(`  var fallbackProgress = ${expected};`), `fallbackProgress ${value} -> ${expected}`);
  }
});

test('needleLiteral and pageMode are inserted verbatim, hasAnchor is boolean literal', () => {
  const needleValue = '中文\\反斜杠"引号\n换行 </script> `tick` ${x}';
  const needleLiteral = JSON.stringify(needleValue);
  const script = buildMacPagerScript(opts({
    needleLiteral,
    hasAnchor: true,
    pageMode: 'vertical',
  }));
  assert.ok(script.includes(`  var initialNeedle = ${needleLiteral};`), 'needle literal inserted without extra quotes');
  assert.ok(script.includes('  var hasAnchor = true;'));
  assert.ok(script.includes('  var initialPageMode = "vertical";'));

  const falseScript = buildMacPagerScript(opts({ hasAnchor: false, pageMode: 'spread' }));
  assert.ok(falseScript.includes('  var hasAnchor = false;'));
  assert.ok(falseScript.includes('  var initialPageMode = "spread";'));
});

test('styleScript with quotes, backticks, backslashes, newlines and placeholder-like text is verbatim', () => {
  const styleScript =
    "var css = `a { content: '${notATemplate}' }`; // __ER_MAC_FALLBACK_PROGRESS__ __ER_MAC_NEEDLE_LITERAL__\n" +
    "var q = '单引号 \"双引号\" \\\\ \\' </script><style>';\n";
  const script = buildMacPagerScript(opts({ styleScript }));
  assert.ok(script.includes('  ' + styleScript + '\n'), 'inserted styleScript not re-scanned or altered');
  new vm.Script(script, { filename: 'mac-pager-style.js' });
});

test('byte-for-byte sha256 digests match compiled Swift ReaderPagerScript.didFinishScript', () => {
  // Swift case: styleScript="", fallbackProgress=0, textFraction=nil,
  // needleLiteral="\"\"", hasAnchor=false, pageMode="scroll".
  const s0 = buildMacPagerScript(opts());
  assert.equal(s0.length > 0, true);
  assert.equal(
    sha256(s0),
    '4cdd18bfe9cb1ab9007e96d82e82e89885b3cb7ae836cab869dd95577103f7ef',
  );

  // Swift case: styleScript="body { color: red; }", fallbackProgress=0.3,
  // textFraction=0.3, needleLiteral="\"needle\"", hasAnchor=true, pageMode="horizontal".
  const s1 = buildMacPagerScript(opts({
    styleScript: 'body { color: red; }',
    fallbackProgress: 0.3,
    textFraction: 0.3,
    hasTextFraction: true,
    needleLiteral: '"needle"',
    hasAnchor: true,
    pageMode: 'horizontal',
  }));
  assert.equal(
    sha256(s1),
    '620fd5e55a909edc1879f6e38c7fd389024a13efde7e00d446102adf783740f8',
  );

  // Swift case with Chinese, backticks, ${...}, backslashes, quotes, </script>,
  // array needle literal and non-trivial Double textFraction.
  const styleScript8 =
    "var s = '单引号 \"双引号\" `反引号` ${template} \\\\ \\' 换行</script><style>';";
  const needleLiteral8 = '["中文\\n反斜杠\\\\引号\\"结尾"]';
  const s8 = buildMacPagerScript(opts({
    styleScript: styleScript8,
    fallbackProgress: 0.999,
    textFraction: 0.12345678901234566,
    hasTextFraction: true,
    needleLiteral: needleLiteral8,
    hasAnchor: true,
    pageMode: 'scroll',
  }));
  assert.equal(
    sha256(s8),
    '0827ff49993da43c6820ac6faaf1b23c81a28b49f53b9aa26ce1eebb4331fb24',
  );
});

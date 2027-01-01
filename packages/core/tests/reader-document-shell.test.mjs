/**
 * Tests for the platform-agnostic reader HTML shell in packages/core.
 *
 * Expected HTML strings below are written out independently from
 * Harmony's ReaderDocument.ets and Android's ReaderDocument.ts templates so
 * any drift in newlines, meta ordering, nonce attributes or script placement
 * fails immediately.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import {
  ANDROID_READER_BRIDGE_SCRIPT,
  JsonNode,
  androidReaderCsp,
  buildReaderCsp,
  buildReaderCspMeta,
  buildReaderScriptTag,
  encodeReaderConfigScriptJson,
  escapeHtmlText,
  escapeHtmlTitle,
  escapeReaderConfigScriptJson,
  escapeStyleCloseTag,
  generateReaderNonce,
  harmonyReaderCsp,
  wrapReaderHtml,
} from 'easyread_core';

const VIEWPORT_META =
  '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>';

test('escapeHtmlText escapes & first plus < > ", escapeHtmlTitle leaves literal quote', () => {
  assert.equal(escapeHtmlText('a & b < c > d "e"'), 'a &amp; b &lt; c &gt; d &quot;e&quot;');
  assert.equal(escapeHtmlText('&lt;'), '&amp;lt;');
  assert.equal(escapeHtmlTitle('标题 <A> & "B"'), '标题 &lt;A&gt; &amp; "B"');
  assert.equal(escapeHtmlTitle('</title><script>1</script>'), '&lt;/title&gt;&lt;script&gt;1&lt;/script&gt;');
});

test('escapeStyleCloseTag replaces </style and is idempotent', () => {
  const css = 'a{content:"</style>"} b{content:"</STYLE>"}';
  assert.equal(escapeStyleCloseTag(css), 'a{content:"<\\/style>"} b{content:"<\\/style>"}');
  assert.equal(escapeStyleCloseTag(css, false), 'a{content:"<\\/style>"} b{content:"</STYLE>"}');
  const once = escapeStyleCloseTag(css);
  assert.equal(escapeStyleCloseTag(once), once, 'escaping already escaped CSS is a no-op');
});

test('encodeReaderConfigScriptJson escapes < as \\u003c and survives JSON.parse round-trip', () => {
  const config = JsonNode.object();
  const rawTitle = '</script><script>alert("x")</script> 中文';
  config.set('title', JsonNode.string(rawTitle));
  config.set('progress', JsonNode.number(0.25));
  config.set('flag', JsonNode.bool(true));

  const encoded = encodeReaderConfigScriptJson(config);
  assert.ok(!encoded.includes('<'), 'no literal < remains in embedded JSON');
  assert.ok(encoded.includes('\\u003c'), 'contains backslash-u003c escape');
  assert.equal(escapeReaderConfigScriptJson(encoded), encoded, 'idempotent on already escaped JSON');

  const parsed = JSON.parse(encoded);
  assert.equal(parsed.title, rawTitle);
  assert.equal(parsed.progress, 0.25);
  assert.equal(parsed.flag, true);

  assert.equal(escapeReaderConfigScriptJson('{"x":"</script>"}'), '{"x":"\\u003c/script>"}');
});

test('generateReaderNonce produces alphanumeric nonces of bounded length', () => {
  const a = generateReaderNonce();
  assert.match(a, /^[A-Za-z0-9]{24}$/);
  assert.equal(generateReaderNonce(4).length, 16);
  assert.equal(generateReaderNonce(40).length, 40);
  const deterministic = generateReaderNonce(16, () => 0);
  assert.equal(deterministic, 'A'.repeat(16));
  assert.notEqual(generateReaderNonce(), generateReaderNonce());
});

test('harmonyReaderCsp and androidReaderCsp preserve exact existing CSP directives', () => {
  const nonce = 'Nonce123abc';
  const expectedHarmony = "default-src 'none'; " +
    "script-src 'nonce-" + nonce + "'; " +
    "style-src 'unsafe-inline'; " +
    'img-src file: data: blob: https:; ' +
    'font-src file: data:; ' +
    'media-src file:; ' +
    "connect-src 'none'; " +
    "frame-src 'none'; " +
    "child-src 'none'; " +
    "object-src 'none'; " +
    "base-uri 'none'; " +
    "form-action 'none'";
  const expectedAndroid = "default-src 'none'; script-src 'nonce-" + nonce + "'; " +
    "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; " +
    "font-src 'self' data:; media-src 'self'; connect-src 'none'; " +
    "frame-src 'none'; child-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

  assert.equal(harmonyReaderCsp(nonce), expectedHarmony);
  assert.equal(buildReaderCsp(nonce), expectedHarmony);
  assert.equal(androidReaderCsp(nonce), expectedAndroid);
  assert.equal(buildReaderCspMeta(expectedHarmony),
    '<meta http-equiv="Content-Security-Policy" content="' + expectedHarmony + '"/>');
  assert.equal(buildReaderScriptTag(nonce, 'a=1'), '<script nonce="' + nonce + '">a=1</script>');
});

test('wrapReaderHtml matches Harmony template byte-for-byte with fixed nonce', () => {
  const nonce = 'HarmonyNonce001';
  const title = '书名 <卷一> & "引号"';
  const cssText = 'BASE_CSS\nPUB_CSS\nSTRUCT_CSS';
  const configJson = '{"mode":"paged","locatorText":"定位 </script>"}';
  const bodyInnerHtml = '<section><p>正文</p></section>';
  const readerScript = '/* harmony reader */\nwindow.__hr = 1;';

  const actual = wrapReaderHtml({
    title,
    cssText,
    bodyInnerHtml,
    configJson,
    scripts: [readerScript],
    nonce,
    cspPolicy: harmonyReaderCsp(nonce),
    theme: 'sepia',
  });

  const expected =
    '<!DOCTYPE html>\n<html lang="zh" data-theme="sepia">\n<head>\n' +
    '<meta charset="utf-8"/>\n' +
    '<meta http-equiv="Content-Security-Policy" content="' + harmonyReaderCsp(nonce) + '"/>\n' +
    VIEWPORT_META + '\n' +
    '<title>书名 &lt;卷一&gt; &amp; "引号"</title>\n' +
    '<style>\nBASE_CSS\nPUB_CSS\nSTRUCT_CSS\n</style>\n' +
    '</head>\n<body>\n' +
    '<div id="er-frame"><div id="er-viewport"><div id="er-paged" class="er-content">' +
    bodyInnerHtml + '</div></div></div>\n' +
    '<script nonce="' + nonce + '">window.__EASYREAD__ = {"mode":"paged","locatorText":"定位 \\u003c/script>"};</script>\n' +
    '<script nonce="' + nonce + '">' + readerScript + '</script>\n' +
    '</body>\n</html>';

  assert.equal(actual, expected);
});

test('wrapReaderHtml matches Android template byte-for-byte with fixed nonce', () => {
  const nonce = 'AndroidNonce002';
  const configJson = '{"mode":"scroll","title":"a</script>"}';
  const bodyInnerHtml = '<p>android body</p>';
  const readerScript = '/* android reader */';

  const actual = wrapReaderHtml({
    title: '安卓 "书"',
    cssText: 'FONT\nBASE\nPUB\nSTRUCT',
    bodyInnerHtml,
    configJson,
    scriptsBeforeConfig: [ANDROID_READER_BRIDGE_SCRIPT],
    scripts: [readerScript],
    nonce,
    cspPolicy: androidReaderCsp(nonce),
    cspBeforeCharset: true,
    theme: 'night',
    fontFamily: 'kai',
  });

  const expected =
    '<!DOCTYPE html>\n<html lang="zh" data-theme="night" data-font="kai">\n<head>\n' +
    '<meta http-equiv="Content-Security-Policy" content="' + androidReaderCsp(nonce) + '"/>\n' +
    '<meta charset="utf-8"/>\n' +
    VIEWPORT_META + '\n' +
    '<title>安卓 "书"</title>\n' +
    '<style>\nFONT\nBASE\nPUB\nSTRUCT\n</style>\n' +
    '</head>\n<body>\n' +
    '<div id="er-frame"><div id="er-viewport"><div id="er-paged" class="er-content">' +
    bodyInnerHtml + '</div></div></div>\n' +
    '<script nonce="' + nonce + '">' +
    'window.easyread = { postMessage: function (value) {' +
    '  try { parent.postMessage(value, "*"); } catch (error) { }' +
    '} };</script>\n' +
    '<script nonce="' + nonce + '">window.__EASYREAD__ = {"mode":"scroll","title":"a\\u003c/script>"};</script>\n' +
    '<script nonce="' + nonce + '">' + readerScript + '</script>\n' +
    '</body>\n</html>';

  assert.equal(actual, expected);
});

test('ANDROID_READER_BRIDGE_SCRIPT compiles and wraps safely without syntax errors', () => {
  new vm.Script(ANDROID_READER_BRIDGE_SCRIPT);
  const messages = [];
  const context = {
    window: {},
    parent: { postMessage: (value) => messages.push(value) },
  };
  vm.runInNewContext(ANDROID_READER_BRIDGE_SCRIPT, context);
  assert.equal(typeof context.window.easyread.postMessage, 'function');
  context.window.easyread.postMessage({ progress: 0.5 });
  assert.deepEqual(messages, [{ progress: 0.5 }]);
});

test('wrapReaderHtml default nonce, optional parts and CSS escaping behaviour', () => {
  const html = wrapReaderHtml({
    title: 't',
    cssText: 'a{content:"</style>"}',
    bodyInnerHtml: 'BODY',
    configJson: '',
    scripts: [],
  });
  const nonceMatch = /script-src 'nonce-([^']+)'/.exec(html);
  assert.ok(nonceMatch, 'auto-generated CSP nonce present');
  const nonce = nonceMatch[1];
  assert.match(nonce, /^[A-Za-z0-9]{24}$/);
  assert.ok(html.includes('<style>\na{content:"<\\/style>"}\n</style>'), 'default CSS escape runs inside style');
  assert.ok(!html.includes('window.__EASYREAD__'), 'empty configJson omits config script');
  assert.ok(html.includes('<div id="er-paged" class="er-content">BODY</div></div></div>'));

  const noChrome = wrapReaderHtml({
    title: 'x',
    cssText: '',
    bodyInnerHtml: 'RAW',
    bodyContainerOpen: '',
    bodyContainerClose: '',
    cspPolicy: '',
    viewportContent: '',
    scripts: ['a=1;'],
  });
  assert.ok(!noChrome.includes('Content-Security-Policy'), 'empty cspPolicy omits CSP meta');
  assert.ok(!noChrome.includes('viewport'), 'empty viewportContent omits viewport meta');
  assert.ok(noChrome.includes('<body>\nRAW\n<script nonce="'), 'empty body container disables wrapper');
  assert.equal((noChrome.match(/<script nonce="/g) || []).length, 1);
  assert.ok(noChrome.includes('nonce="' + /<script nonce="([^"]+)"/.exec(noChrome)[1] + '"'));
});

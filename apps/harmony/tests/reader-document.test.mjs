import test from 'node:test';
import assert from 'node:assert/strict';
import { ReaderDocument } from '../entry/src/main/ets/service/ReaderDocument.ets';
import { buildReaderCspMeta, generateScriptNonce } from '../entry/src/main/ets/service/ReaderHtmlSecurity.ts';
import { LibraryBook, ReaderSettings } from '../entry/src/main/ets/model/LibraryModels.ts';

test('script nonces are random alphanumeric strings of at least 16 characters', () => {
  const a = generateScriptNonce();
  const b = generateScriptNonce();
  assert.match(a, /^[A-Za-z0-9]{24}$/);
  assert.match(b, /^[A-Za-z0-9]{24}$/);
  assert.notEqual(a, b);
  assert.equal(generateScriptNonce(4).length, 16);
  assert.ok(buildReaderCspMeta(a).includes(`script-src 'nonce-${a}'`));
});

test('reader HTML has CSP meta, nonced scripts only, escaped config payloads and local assets', () => {
  const book = new LibraryBook();
  book.title = '测试 </script><script>window.pwned=1</script> 书名';
  book.locatorText = '</script><script>alert(2)</script>';
  book.progress = 0.25;
  book.textProgress = 0.25;
  const settings = new ReaderSettings();

  const html = ReaderDocument.build(
    book,
    '<section><p>正文 &amp; 内容</p><img src="assets/images/pic.png"/></section>',
    'p { color: #222; }',
    settings,
    0.2,
    0.1,
    0.25,
    book.locatorText,
  );

  assert.equal(ReaderDocument.CACHE_VERSION, 'r11');
  const cspMatch = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"\/>/);
  assert.ok(cspMatch, 'CSP meta present');
  const policy = cspMatch[1];
  const nonceMatch = policy.match(/script-src 'nonce-([A-Za-z0-9]{16,})'/);
  assert.ok(nonceMatch, 'script-src uses nonce');
  const nonce = nonceMatch[1];

  for (const directive of [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    "style-src 'unsafe-inline'",
    'img-src file: data: blob:',
    'font-src file: data:',
    'media-src file:',
    "connect-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ]) {
    assert.ok(policy.includes(directive), `CSP includes ${directive}`);
  }

  const openingScripts = html.match(/<script\b[^>]*>/g) || [];
  const closingScripts = html.match(/<\/script>/g) || [];
  assert.equal(openingScripts.length, 2);
  assert.equal(closingScripts.length, 2);
  for (const tag of openingScripts) {
    assert.equal(tag, `<script nonce="${nonce}">`);
  }
  assert.ok(html.includes('\\u003c/script>'));
  assert.ok(html.includes('&lt;script&gt;window.pwned=1&lt;/script&gt;'));
  assert.ok(html.includes('<img src="assets/images/pic.png"/>'));
});

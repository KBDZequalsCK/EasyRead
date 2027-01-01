import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ReaderDocument, buildReaderCsp, generateNonce } from '../web/src/services/ReaderDocument.ts';
import { consumeBootToken, __resetBridgeTokenForTests } from '../web/src/services/NativeBridge.ts';
import { LibraryBook, ReaderSettings } from '../web/src/model/LibraryModels.ts';

const repoRoot = process.env.EASYREAD_REPO_ROOT || join(import.meta.dirname, '..', '..', '..');
const readRepo = (rel) => readFileSync(join(repoRoot, rel), 'utf8');

test('ReaderDocument embeds CSP with a fresh nonce on all 3 scripts and escapes config/css', () => {
  const book = new LibraryBook();
  book.title = '<img src=x onerror=alert(1)>';
  book.locatorText = '</script><script>alert("breakout")</script>';
  book.progress = 0.25;
  const settings = new ReaderSettings();
  const bodyHtml = '<p id="chapter-1">你好，正文段落</p>';
  const publisherCss = 'p { color: #333; }</style><script>alert("css")</script>';

  const html = ReaderDocument.build(book, bodyHtml, publisherCss, settings);
  const cspMatch = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"\/>/);
  assert.ok(cspMatch, 'CSP meta tag must be present');
  const styleIndex = html.indexOf('<style>');
  assert.ok(cspMatch.index < styleIndex, 'CSP meta must appear before inline styles');
  const csp = cspMatch[1];
  for (const directive of [
    "default-src 'none'",
    "connect-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:"
  ]) {
    assert.ok(csp.includes(directive), 'CSP must include ' + directive);
  }

  const directives = new Map(csp.split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const space = part.indexOf(' ');
    return [part.slice(0, space), part.slice(space + 1).trim()];
  }));
  assert.equal(directives.get('img-src'), "'self' data: blob: https:");
  assert.ok(directives.get('img-src').split(/\s+/).includes('https:'), 'img-src allows https: images');
  assert.ok(!directives.get('img-src').split(/\s+/).includes('http:'), 'img-src must not allow plain http:');
  assert.equal(directives.get('connect-src'), "'none'", 'connect-src stays none with https: images');
  assert.match(directives.get('script-src'), /^'nonce-[A-Za-z0-9]+'$/, 'script-src only has a single nonce source');
  assert.ok(!directives.get('script-src').includes('https:') && !directives.get('script-src').includes('unsafe-inline'));

  const directCspDirectives = new Map(buildReaderCsp('CspCheckNonce123456').split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const space = part.indexOf(' ');
    return [part.slice(0, space), part.slice(space + 1).trim()];
  }));
  assert.equal(directCspDirectives.get('img-src'), "'self' data: blob: https:");
  assert.equal(directCspDirectives.get('connect-src'), "'none'");

  const bodyMarkup = html.slice(html.indexOf('</head>'));
  const scriptOpenTags = bodyMarkup.match(/<script\b[^>]*>/g) || [];
  assert.equal(scriptOpenTags.length, 3, 'reader document must emit exactly 3 script tags');
  const nonceMatches = scriptOpenTags.map((tag) => tag.match(/\bnonce="([0-9a-zA-Z]+)"/));
  assert.ok(nonceMatches.every((m) => m !== null), 'every script tag must carry a nonce');
  const nonce = nonceMatches[0][1];
  assert.ok(nonce.length >= 16, 'nonce must be at least 16 characters');
  assert.ok(csp.includes(`script-src 'nonce-${nonce}'`), 'CSP script-src nonce must match script tags');
  assert.equal(directives.get('script-src'), `'nonce-${nonce}'`);
  assert.equal(buildReaderCsp(nonce).includes(`script-src 'nonce-${nonce}'`), true);

  assert.ok(html.includes(bodyHtml), 'bodyHtml must be embedded normally');
  assert.ok(!html.includes('</script><script>alert("breakout")</script>'), 'config must not break out of script');
  assert.ok(html.includes('\\u003c/script\\u003e') || html.includes('\\u003c'), 'config < must be escaped');
  assert.ok(!html.includes('</style><script>'), 'publisher css </style must be escaped');

  const html2 = ReaderDocument.build(book, bodyHtml, publisherCss, settings);
  const nonce2 = (html2.match(/\bnonce="([0-9a-zA-Z]+)"/) || [])[1];
  assert.notEqual(nonce, nonce2, 'each document build must use a fresh nonce');
  assert.ok(/^[0-9A-Za-z]{24,}$/.test(generateNonce()));
});

test('consumeBootToken removes global and DOM script once and caches token in closure', () => {
  __resetBridgeTokenForTests();
  const token = '0123456789abcdef0123456789abcdef';
  const removedScripts = [];
  const makeScript = (id) => ({
    id,
    remove() {
      removedScripts.push(this.id);
    }
  });
  const scriptA = makeScript('er-boot');
  const scriptB = makeScript('other-token-script');
  const winLike = {
    __EASYREAD_BOOT_TOKEN__: token,
    document: {
      querySelectorAll(selector) {
        assert.ok(selector.includes('data-er-token'));
        return [scriptA, scriptB];
      },
      getElementById(id) {
        return id === 'er-boot' ? scriptA : null;
      }
    }
  };

  const first = consumeBootToken(winLike);
  assert.equal(first, token);
  assert.equal('__EASYREAD_BOOT_TOKEN__' in winLike, false, 'global boot token property must be deleted');
  assert.ok(removedScripts.includes('er-boot'), 'boot script element must be removed');
  assert.ok(removedScripts.includes('other-token-script'), 'all token-marked scripts must be removed');

  const second = consumeBootToken({ __EASYREAD_BOOT_TOKEN__: 'ffffffffffffffffffffffffffffffff' });
  assert.equal(second, token, 'subsequent calls must return the closure-cached token');
  __resetBridgeTokenForTests();
});

test('Bridge.java requires String token first on every @JavascriptInterface method with unique names', () => {
  const source = readRepo('apps/android/app/src/main/java/com/kbdz/easyread/Bridge.java');
  const pattern = /@JavascriptInterface\s+public\s+[\w<>[\]]+\s+(\w+)\s*\(([^)]*)\)\s*\{\s*([^\n]*)/g;
  const methods = [];
  let match;
  while ((match = pattern.exec(source)) !== null) {
    methods.push({ name: match[1], params: match[2].trim(), firstLine: match[3].trim() });
  }
  assert.ok(methods.length >= 30, 'expected at least 30 @JavascriptInterface methods, got ' + methods.length);
  const names = new Set();
  for (const method of methods) {
    const firstParam = method.params.split(',')[0].trim();
    assert.equal(firstParam, 'String token', method.name + ' first parameter must be String token');
    assert.ok(names.has(method.name) === false, 'bridge method names must be unique: ' + method.name);
    names.add(method.name);
    assert.ok(
      method.firstLine.startsWith('if (!isValidToken(token)) return'),
      method.name + ' must reject invalid token on its first line'
    );
  }
  for (const required of [
    'readChunkBase64', 'sha256', 'sha256Async', 'httpRequest', 'httpCancel',
    'secretPut', 'secretGet', 'secretDelete', 'importBooks', 'rename'
  ]) {
    assert.ok(names.has(required), 'missing bridge method ' + required);
  }
  assert.ok(!/@JavascriptInterface\s+public\s+[^\n]*\b(tokenValue|isValidToken|isValidTokenValue)\s*\(/.test(source));
  assert.ok(source.includes('MessageDigest.isEqual('), 'token comparison must use constant-time MessageDigest.isEqual');
  assert.ok(source.includes('SecureRandom'), 'token must come from SecureRandom');
});

test('NativeBridge.ts always passes bridgeToken() as first arg to api() methods', () => {
  const source = readRepo('apps/android/web/src/services/NativeBridge.ts');
  const calls = source.matchAll(/api\(\)\.(\w+)\(/g);
  let count = 0;
  for (const call of calls) {
    count++;
    const rest = source.slice(call.index + call[0].length);
    assert.ok(rest.startsWith('bridgeToken()'), `api().${call[1]} must pass bridgeToken() as its first argument`);
  }
  assert.ok(count >= 25, 'expected many native bridge calls, saw ' + count);
});

test('iframe sandbox, WebView settings, CSP-friendly LocalContent and UI bindings stay hardened', () => {
  const indexHtml = readRepo('apps/android/web/index.html');
  const mainTs = readRepo('apps/android/web/src/main.ts');
  const localContentJava = readRepo('apps/android/app/src/main/java/com/kbdz/easyread/LocalContent.java');
  const mainActivityJava = readRepo('apps/android/app/src/main/java/com/kbdz/easyread/MainActivity.java');

  const iframeTag = (indexHtml.match(/<iframe[^>]*id="reader-frame"[^>]*>/) || [])[0];
  assert.ok(iframeTag, 'reader iframe tag must exist');
  const sandbox = (iframeTag.match(/sandbox="([^"]*)"/) || [])[1];
  assert.equal(sandbox, 'allow-scripts allow-same-origin');
  for (const forbidden of ['allow-top-navigation', 'allow-popups', 'allow-forms', 'allow-modals']) {
    assert.ok(!sandbox.split(/\s+/).includes(forbidden), 'sandbox must not include ' + forbidden);
  }

  assert.ok(!localContentJava.includes('Access-Control-Allow-Origin'), 'ACAO:* must be removed');
  assert.ok(localContentJava.includes('private, max-age=3600'));
  assert.ok(
    /if \(uri == null \|\| !"easyread\.local"\.equals\(uri\.getHost\(\)\)\) \{\s*return null;\s*\}/.test(localContentJava),
    'LocalContent.respond must return null for non-local hosts so https: images use the system network stack'
  );
  assert.ok(mainActivityJava.includes('settings.setAllowFileAccess(false)'));
  assert.ok(mainActivityJava.includes('settings.setAllowContentAccess(false)'));
  assert.ok(!mainActivityJava.includes('setMixedContentMode'), 'mixed content must stay at platform default (never allow)');
  assert.ok(localContentJava.includes('"img-src \'self\' data: blob:; "'), 'parent page CSP img-src must not be widened');
  assert.ok(mainActivityJava.includes('settings.setSafeBrowsingEnabled(true)'));
  assert.ok(mainActivityJava.includes('settings.setSupportMultipleWindows(false)'));
  assert.ok(mainActivityJava.includes('settings.setCacheMode(WebSettings.LOAD_DEFAULT)'));
  assert.ok(mainActivityJava.includes('webView.removeJavascriptInterface("Native")'));
  assert.ok(mainActivityJava.includes('onRenderProcessGone'));
  assert.ok(mainActivityJava.includes('if (BuildConfig.DEBUG && message != null)'));

  assert.ok(mainTs.includes('event.source !== frame.contentWindow'));
  assert.ok(!mainTs.includes('eval(') && !mainTs.includes('new Function('));

  // Every static import button id in index.html has a click listener binding.
  const importIds = [...indexHtml.matchAll(/<button[^>]*\bid="([^"]*import[^"]*)"/g)].map((m) => m[1]);
  assert.ok(importIds.includes('btn-import') && importIds.includes('empty-import'));
  for (const id of importIds) {
    const re = new RegExp(`el<[^>]+>\\('${id}'\\)\\.addEventListener\\('click'`);
    assert.ok(re.test(mainTs), `import button #${id} must bind a click handler`);
  }
  assert.ok(mainTs.includes("target.closest('.empty-import-inline')"), 'delegated inline import button binding');
});

test('build config and manifest keep release R8, secret ignores and backup exclusions', () => {
  const gradle = readRepo('apps/android/app/build.gradle');
  const manifest = readRepo('apps/android/app/src/main/AndroidManifest.xml');
  const gitignore = readRepo('apps/android/.gitignore');
  const workflow = readRepo('.github/workflows/android.yml');

  assert.ok(gradle.includes('minifyEnabled true') && gradle.includes('shrinkResources true'));
  assert.ok(gradle.includes("proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'"));
  assert.ok(gradle.includes("okhttp:4.12.0") && gradle.includes("junit:junit:4.13.2"));
  assert.ok(!manifest.includes('ACCESS_NETWORK_STATE'));
  assert.ok(manifest.includes('android:dataExtractionRules="@xml/data_extraction_rules"'));
  assert.ok(manifest.includes('android:allowBackup="false"'));
  assert.ok(gitignore.includes('keystore.properties') && gitignore.includes('*.jks'));
  assert.ok(workflow.includes('permissions:\n  contents: read'));
  assert.ok(workflow.includes(':app:testDebugUnitTest') && workflow.includes(':app:assembleRelease'));
});

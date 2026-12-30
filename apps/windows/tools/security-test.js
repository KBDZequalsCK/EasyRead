'use strict';

/* Focused checks for untrusted book HTML, URL policy and local store safety. */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { sanitizeBody, safeUrl } = require(path.join(ROOT, 'electron', 'formats', 'sanitize.js'));
const { isPathInside } = require(path.join(ROOT, 'electron', 'formats', 'util.js'));

let checks = 0;
let failures = 0;

function check(name, ok, detail) {
  checks++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ' :: ' + detail : ''}`);
  if (!ok) failures++;
}

async function testSanitizer() {
  const dirty = [
    '<p class="keep" onclick="alert(1)">正文 <em>保留</em></p>',
    '<script>parent.easyread.updateBook({})</script>',
    '<img src="/cache/a/assets/x.png" onerror="alert(2)">',
    '<a href="javascript:alert(3)">危险链接</a>',
    '<a href="https://example.com/book">外部链接</a>',
    '<iframe src="easyread://local/app/index.html"></iframe>',
    '<svg onload="alert(4)"><text>x</text></svg>',
    '<div style="background:url(https://tracker.example/x.png);color:red">样式</div>',
  ].join('');
  const clean = await sanitizeBody(dirty);

  check('sanitizer keeps ordinary text and inline markup', /正文 <em>保留<\/em>/.test(clean));
  check('sanitizer removes scripts and event handlers', !/script|onclick|onerror|onload/i.test(clean));
  check('sanitizer removes embedded documents', !/iframe|object|embed|<svg/i.test(clean));
  check('sanitizer removes active URLs', !/javascript:|vbscript:/i.test(clean));
  check('sanitizer keeps safe external links', /href="https:\/\/example\.com\/book"/.test(clean));
  check('sanitizer strips styles with remote CSS URLs', !/tracker\.example/.test(clean) && !/style=/.test(clean));
}

function testUrls() {
  check('safeUrl keeps relative book assets', safeUrl('assets/cover.png', 'image') === 'assets/cover.png');
  check('safeUrl keeps fragment links', safeUrl('#chapter-1', 'link') === '#chapter-1');
  check('safeUrl rejects javascript', safeUrl('javascript:alert(1)', 'link') === '');
  check('safeUrl rejects nested encoded javascript', safeUrl('java%0Ascript:alert(1)', 'link') === '');
  check('safeUrl rejects protocol-relative remote URL', safeUrl('//evil.example/x.png', 'image') === '');
  check('safeUrl rejects file scheme', safeUrl('file:///C:/secret.txt', 'link') === '');
}

function testPathBoundaries() {
  const base = path.resolve('D:/Books');
  const sibling = path.resolve('D:/Books-Secret/secret.txt');
  const inside = path.resolve('D:/Books/chapter.txt');
  check('path boundary rejects prefix sibling', !isPathInside(base, sibling));
  check('path boundary accepts real child', isPathInside(base, inside));
  check('path boundary rejects parent traversal', !isPathInside(base, path.resolve(base, '..', 'secret.txt')));
}

function testStoreCorruption() {
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-security-'));
  const previous = process.env.APPDATA;
  process.env.APPDATA = appData;
  try {
    const support = path.join(appData, 'EasyRead');
    fs.mkdirSync(support, { recursive: true });
    const file = path.join(support, 'library.json');
    fs.writeFileSync(file, '{ broken json', 'utf8');

    const modulePath = path.join(ROOT, 'electron', 'store.js');
    delete require.cache[require.resolve(modulePath)];
    let threw = false;
    try {
      require(modulePath);
    } catch (error) {
      threw = true;
      check('corrupt store reports an error', /JSON|Unexpected|corrupt/i.test(String(error && error.message)));
    }
    check('corrupt store does not start silently', threw);
    check('corrupt store does not overwrite the original path', !fs.existsSync(file));
    const backups = fs.readdirSync(support).filter((name) => name.startsWith('library.json.corrupt-'));
    check(
      'corrupt store preserves a recoverable copy',
      backups.length === 1 && fs.readFileSync(path.join(support, backups[0]), 'utf8') === '{ broken json',
      backups.join(',')
    );
  } finally {
    if (previous === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = previous;
  }
}

(async () => {
  await testSanitizer();
  testUrls();
  testPathBoundaries();
  testStoreCorruption();
  console.log('\n' + (failures ? `✗ ${failures} failures` : '✓ security OK') + ` (${checks} checks)`);
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});

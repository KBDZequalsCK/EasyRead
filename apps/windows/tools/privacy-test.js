'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function findRepoFile(relative) {
  let dir = ROOT;
  for (let i = 0; i < 6; i++) {
    const candidate = path.join(dir, relative);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`Cannot find ${relative} above ${ROOT}`);
}

const data = require('../src/js/privacy-policy.generated.js');
assert.ok(data && typeof data === 'object', 'generated privacy module exports object');
for (const field of ['version', 'effectiveDate', 'markdown', 'html']) {
  assert.strictEqual(typeof data[field], 'string', `privacy ${field} is string`);
  assert.ok(data[field].length > 0, `privacy ${field} is non-empty`);
}

const policyMdPath = findRepoFile(path.join('docs', 'privacy-policy.md'));
const repoMarkdown = fs.readFileSync(policyMdPath, 'utf8');
assert.strictEqual(
  data.markdown.replace(/\s+$/, ''),
  repoMarkdown.replace(/\s+$/, ''),
  'bundled privacy markdown matches docs/privacy-policy.md'
);

const indexHtml = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
const scriptTag = '<script src="/app/js/privacy-policy.generated.js"></script>';
assert.ok(indexHtml.includes(scriptTag), 'index.html loads privacy-policy.generated.js');
assert.ok(indexHtml.includes('id="privacyDialog"'), 'index.html has privacyDialog');
assert.ok(indexHtml.includes('id="privacyBody"'), 'index.html has privacyBody container');
assert.ok(indexHtml.includes('id="privacyBtn"'), 'index.html has direct privacy entry button');
assert.ok(indexHtml.includes('id="aboutPrivacyBtn"'), 'index.html has about dialog privacy button');

const privacyScriptAt = indexHtml.indexOf(scriptTag);
const dialogsScriptAt = indexHtml.indexOf('<script src="/app/js/dialogs.js"></script>');
const appScriptAt = indexHtml.indexOf('<script src="/app/js/app.js"></script>');
assert.ok(privacyScriptAt > 0 && privacyScriptAt < dialogsScriptAt && privacyScriptAt < appScriptAt,
  'privacy generated script loads before dialogs.js and app.js');
assert.ok(!indexHtml.includes('id="privacyBody"') || indexHtml.indexOf('id="privacyBody"') < privacyScriptAt,
  'privacy dialog markup precedes script');

const dialogsJs = fs.readFileSync(path.join(ROOT, 'src', 'js', 'dialogs.js'), 'utf8');
assert.ok(dialogsJs.includes('EASYREAD_PRIVACY'), 'dialogs.js reads window.EASYREAD_PRIVACY');
assert.ok(!/EASYREAD_PRIVACY[\s\S]{0,200}version\s*[=!]==?\s*['"]4\.0['"]/.test(dialogsJs), 'version is not hardcoded');
assert.ok(dialogsJs.includes("policy.version"), 'dialogs.js renders dynamic version');
assert.ok(dialogsJs.includes('policy.effectiveDate'), 'dialogs.js renders effectiveDate');

console.log('privacy policy bundle and wiring tests OK (version ' + data.version + ')');

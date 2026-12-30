'use strict';

/**
 * The Windows client against the shared deletion vectors.
 *
 * The rule for which cloud files may be deleted when a book is removed is
 * defined once, in packages/spec/fixtures/deletion-semantics.json, and every
 * platform implements it. This suite checks the Windows implementation
 * against those vectors.
 *
 * Run only this suite with: node tools/deletion-test.js
 */

const fs = require('fs');
const path = require('path');

const { resolveDeletions } = require('../electron/webdav')._test;

const fixtures = path.join(__dirname, '..', '..', '..', 'packages', 'spec', 'fixtures');
const vectors = JSON.parse(
  fs.readFileSync(path.join(fixtures, 'deletion-semantics.json'), 'utf8'),
);

let failures = 0;
let checks = 0;
function check(name, actual, expected) {
  checks++;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) return;
  failures++;
  console.error('FAIL: ' + name);
  console.error('  expected: ' + e);
  console.error('  actual:   ' + a);
}

for (const vector of vectors.cases) {
  const plan = resolveDeletions(vector.files, vector.deleteObjectID);
  check(vector.description + ' (deleted)', plan.deletedPaths, vector.expect.deletedPaths);
  check(vector.description + ' (kept)', plan.keptPaths, vector.expect.keptPaths);
}

console.log(`deletion vectors: ${checks} checks, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);

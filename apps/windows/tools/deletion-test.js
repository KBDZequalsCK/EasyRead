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

const { resolveDeletions } = require('./shared-rules/deletion-rules');
const tombstoneRules = require('./shared-rules/tombstone-rules');
const { canonicalize } = require('./shared-rules/zen-json');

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

const { orphanBlobPaths } = require('./shared-rules/deletion-rules');
for (const vector of vectors.orphanCases || []) {
  check(vector.description, orphanBlobPaths(vector.files), vector.expect);
}
const { staleUnreferencedObjectPaths } = require('./shared-rules/deletion-rules');
for (const vector of vectors.agedOrphanCases || []) {
  check(vector.description, staleUnreferencedObjectPaths(vector.entries, vector.files, vector.nowMs, vector.minAgeMs), vector.expect);
}

const tombstoneVectors = JSON.parse(
  fs.readFileSync(path.join(fixtures, 'tombstone-semantics.json'), 'utf8'),
);

for (const vector of tombstoneVectors.cases) {
  const input = vector.input || {};
  if (vector.op === 'map') {
    const map = Object.assign({}, tombstoneRules.collectTombstones(input.tombstones));
    check(vector.description, map, vector.expect.map);
  } else if (vector.op === 'isTombstoned') {
    const ids = tombstoneRules.collectTombstones(input.tombstones);
    check(vector.description, tombstoneRules.isTombstoned(ids, input.objectID, input.entryUpdatedAt), vector.expect.value);
  } else if (vector.op === 'merge') {
    const merged = tombstoneRules.mergeTombstones(input.lists);
    check(vector.description, canonicalize(merged), canonicalize(vector.expect.tombstones));
  } else if (vector.op === 'append') {
    const appended = tombstoneRules.appendTombstone(input.tombstones, input.objectID, input.deletedAt);
    check(vector.description, canonicalize(appended), canonicalize(vector.expect.tombstones));
  }
}

console.log(`deletion vectors: ${checks} checks, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);

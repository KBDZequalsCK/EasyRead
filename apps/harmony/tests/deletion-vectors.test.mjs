/**
 * The HarmonyOS client against the shared deletion vectors.
 *
 * The rule for which cloud files may be deleted when a book is removed is
 * defined once, in packages/spec/fixtures/deletion-semantics.json, and every
 * platform implements it. This suite checks the HarmonyOS implementation
 * against those vectors.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveDeletions } from '../entry/src/main/ets/service/DeletionRule.ts';
import { JsonNode } from '../entry/src/main/ets/parser/ZenJson.ts';

const here = dirname(fileURLToPath(import.meta.url));
const specRoot = join(here, '..', '..', '..', 'packages', 'spec', 'fixtures');
const vectors = JSON.parse(readFileSync(join(specRoot, 'deletion-semantics.json'), 'utf8'));

/** The vectors describe plain objects; the client works on a JSON tree. */
function toNode(entry) {
  const node = JsonNode.object();
  for (const key of Object.keys(entry)) {
    const value = entry[key];
    if (typeof value === 'number') {
      node.set(key, JsonNode.number(value));
    } else {
      node.set(key, JsonNode.string(String(value)));
    }
  }
  return node;
}

test('the deletion rule matches the shared vectors', () => {
  for (const vector of vectors.cases) {
    const files = vector.files.map(toNode);
    const result = resolveDeletions(files, vector.deleteObjectID);
    const deletedPaths = result.deletedPaths;
    const keptPaths = result.keptPaths;
    assert.deepEqual(deletedPaths, vector.expect.deletedPaths, vector.description + ' (deleted)');
    assert.deepEqual(keptPaths, vector.expect.keptPaths, vector.description + ' (kept)');
  }
});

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
import vectors from '../../../packages/spec/fixtures/deletion-semantics.json' with { type: 'json' };

import { JsonNode, orphanBlobPaths, resolveDeletions, staleUnreferencedObjectPaths } from 'easyread_core';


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
  for (const vector of vectors.orphanCases || []) {
    const files = vector.files.map(toNode);
    assert.deepEqual(orphanBlobPaths(files), vector.expect, vector.description);
  }
  for (const vector of vectors.agedOrphanCases || []) {
    const files = vector.files.map(toNode);
    assert.deepEqual(
      staleUnreferencedObjectPaths(vector.entries, files, vector.nowMs, vector.minAgeMs),
      vector.expect, vector.description
    );
  }
});

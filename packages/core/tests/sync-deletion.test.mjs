/**
 * The cloud residue cleanup rules (PROTOCOL.md section 4.4).
 *
 * The shared vectors in packages/spec/fixtures/deletion-semantics.json are the
 * contract; this suite runs them against the core implementation and adds the
 * cases that the vectors only describe in prose.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { JsonNode, orphanBlobPaths, resolveDeletions, staleUnreferencedObjectPaths } from 'easyread_core';

import vectors from '../../spec/fixtures/deletion-semantics.json' with { type: 'json' };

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

function toNodes(list) {
  return (list || []).map(toNode);
}

const DAY = 24 * 3600 * 1000;
const NOW = 1800000000000;

function agedEntry(name, ageMs) {
  return { name, modifiedAtMs: NOW - ageMs };
}

test('the core deletion rule matches the shared vectors', () => {
  for (const vector of vectors.cases || []) {
    const result = resolveDeletions(toNodes(vector.files), vector.deleteObjectID);
    assert.deepEqual(result.deletedPaths, vector.expect.deletedPaths, vector.description + ' (deleted)');
    assert.deepEqual(result.keptPaths, vector.expect.keptPaths, vector.description + ' (kept)');
  }
  for (const vector of vectors.orphanCases || []) {
    assert.deepEqual(orphanBlobPaths(toNodes(vector.files)), vector.expect, vector.description);
  }
  for (const vector of vectors.agedOrphanCases || []) {
    assert.deepEqual(
      staleUnreferencedObjectPaths(vector.entries, toNodes(vector.files), vector.nowMs, vector.minAgeMs),
      vector.expect, vector.description
    );
  }
  for (const vector of vectors.agedOrphanManifestCases || []) {
    assert.deepEqual(
      staleUnreferencedObjectPaths(vector.entries, toNodes(vector.files), vector.nowMs,
        vector.minAgeMs, vector.manifestRemotePaths || []),
      vector.expect, vector.description
    );
  }
});

test('a live entry that records only the content hash still protects its blob', () => {
  const files = toNodes([{
    objectID: 'x1', isRemove: 0, fileType: 'epub',
    extraJSON: JSON.stringify({ webdav: { sha256: 'abc' } }),
  }]);
  const targets = staleUnreferencedObjectPaths([agedEntry('abc.epub', 30 * DAY)], files, NOW, 7 * DAY);
  assert.deepEqual(targets, [], 'the hash-only live entry protects objects/books/abc.epub');
});

test('a live entry protects its blob whatever the letter case is', () => {
  const files = toNodes([{
    objectID: 'x2', isRemove: 0, fileType: 'epub',
    extraJSON: JSON.stringify({ webdav: { path: 'objects/books/ABC.epub', sha256: 'ABC' } }),
  }]);
  assert.deepEqual(
    staleUnreferencedObjectPaths([agedEntry('abc.epub', 30 * DAY)], files, NOW, 7 * DAY), [],
    'the server file abc.epub is the same file as the recorded ABC.epub');
});

test('a live entry that names neither a path nor a hash keeps every file', () => {
  const files = toNodes([{ objectID: 'x3', isRemove: 0, fileType: 'epub' }]);
  assert.deepEqual(
    staleUnreferencedObjectPaths([agedEntry('unknown-owner.epub', 30 * DAY)], files, NOW, 7 * DAY), [],
    'nothing may be deleted when the owner of a file cannot be determined');
});

test('the root manifest book index protects a blob the snapshot entries do not name', () => {
  const targets = staleUnreferencedObjectPaths([agedEntry('indexed.epub', 30 * DAY)], [], NOW, 7 * DAY,
    ['objects/books/indexed.epub']);
  assert.deepEqual(targets, [], 'books[].remotePath is a live reference');
});

test('the seven day age gate keeps its >= boundary', () => {
  const entries = [
    { name: 'exact.epub', modifiedAtMs: NOW - 7 * DAY },
    { name: 'one-second-younger.epub', modifiedAtMs: NOW - 7 * DAY + 1000 },
  ];
  assert.deepEqual(staleUnreferencedObjectPaths(entries, [], NOW, 7 * DAY),
    ['objects/books/exact.epub'], 'exactly seven days old is deleted, one second younger is kept');
});

test('files without a known or with a future mtime are never deleted', () => {
  const entries = [
    { name: 'no-time.epub', modifiedAtMs: 0 },
    { name: 'negative-time.epub', modifiedAtMs: -1 },
    { name: 'future.epub', modifiedAtMs: NOW + 10 * DAY },
  ];
  assert.deepEqual(staleUnreferencedObjectPaths(entries, [], NOW, 7 * DAY), []);
});

test('collections, traversal names and Chinese names keep their meaning', () => {
  const entries = [
    { name: 'subdir', modifiedAtMs: NOW - 30 * DAY, isFolder: true },
    { name: '..', modifiedAtMs: NOW - 30 * DAY },
    { name: 'a/b.epub', modifiedAtMs: NOW - 30 * DAY },
    { name: '%2e%2e.epub', modifiedAtMs: NOW - 30 * DAY },
    { name: 'a\\b.epub', modifiedAtMs: NOW - 30 * DAY },
    { name: '心理罪画像.mobi', modifiedAtMs: NOW - 30 * DAY },
  ];
  assert.deepEqual(staleUnreferencedObjectPaths(entries, [], NOW, 7 * DAY),
    ['objects/books/心理罪画像.mobi'], 'a Chinese blob name is an ordinary file');
});

test('a live entry protects a blob of the first cleanup layer as well', () => {
  const files = toNodes([
    { objectID: 'dead', isRemove: 1, fileType: 'epub',
      extraJSON: JSON.stringify({ webdav: { path: 'objects/books/shared.epub' } }) },
    { objectID: 'live', isRemove: 0, fileType: 'epub',
      extraJSON: JSON.stringify({ webdav: { sha256: 'shared' } }) },
  ]);
  assert.deepEqual(orphanBlobPaths(files), [],
    'a live entry that only records the hash still keeps the shared blob alive');
});

test('the first cleanup layer ignores letter case as well', () => {
  const files = toNodes([
    { objectID: 'dead', isRemove: 1, fileType: 'epub',
      extraJSON: JSON.stringify({ webdav: { path: 'objects/books/shared.epub' } }) },
    { objectID: 'live', isRemove: 0, fileType: 'epub',
      extraJSON: JSON.stringify({ webdav: { path: 'objects/books/SHARED.EPUB' } }) },
  ]);
  assert.deepEqual(orphanBlobPaths(files), [],
    'SHARED.EPUB and shared.epub are the same file on a case-insensitive server');
});

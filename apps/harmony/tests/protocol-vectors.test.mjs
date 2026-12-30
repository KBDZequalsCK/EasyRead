/**
 * The HarmonyOS client against the shared protocol vectors.
 *
 * The vectors live in packages/spec/fixtures/ and are the same ones every
 * platform is validated against. When this test fails, either the Harmony
 * implementation drifted from the protocol or the protocol itself changed —
 * read packages/spec/PROTOCOL.md before touching the expectations.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeWebDavRoots,
  webDavUrl,
  WebDavUrlError,
} from '../entry/src/main/ets/service/WebDavUrl.ts';
import { JsonCodec } from '../entry/src/main/ets/parser/ZenJson.ts';

const here = dirname(fileURLToPath(import.meta.url));
const specRoot = join(here, '..', '..', '..', 'packages', 'spec', 'fixtures');

function load(name) {
  return JSON.parse(readFileSync(join(specRoot, name), 'utf8'));
}

function sha256Hex(text) {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
}

test('server address normalization matches the shared vectors', () => {
  for (const vector of load('webdav-roots.json')) {
    const { server, collection } = vector.input;
    if (vector.expect.error !== undefined) {
      assert.throws(
        () => normalizeWebDavRoots(server, collection),
        WebDavUrlError,
        vector.description,
      );
      continue;
    }
    const roots = normalizeWebDavRoots(server, collection);
    assert.equal(roots.accountUrl, vector.expect.accountUrl, vector.description);
    assert.equal(roots.rootUrl, vector.expect.rootUrl, vector.description);
    assert.equal(roots.collection, vector.expect.collection, vector.description);
  }
});

test('canonical serialization matches the shared vectors', () => {
  for (const vector of load('canonical-payload.json')) {
    const canonical = JsonCodec.canonical(JsonCodec.parse(vector.inputText));
    assert.equal(canonical, vector.expect.canonical, vector.description);
    assert.equal(Buffer.byteLength(canonical, 'utf8'), vector.expect.size, vector.description);
    assert.equal(sha256Hex(canonical), vector.expect.sha256, vector.description);
  }
});

test('createdAt is stripped before the payload is hashed', () => {
  for (const vector of load('canonical-payload-strip-createdat.json')) {
    const node = JsonCodec.parse(vector.inputText);
    node.objectValue.delete('createdAt');
    const canonical = JsonCodec.canonical(node);
    assert.equal(canonical, vector.expect.withoutCreatedAt.canonical, vector.description);
    assert.equal(
      Buffer.byteLength(canonical, 'utf8'),
      vector.expect.withoutCreatedAt.size,
      vector.description,
    );
    assert.equal(
      sha256Hex(canonical),
      vector.expect.withoutCreatedAt.sha256,
      vector.description,
    );
  }
});

test('webDavUrl joins a base and a path with exactly one slash', () => {
  assert.equal(
    webDavUrl('https://example.com/dav/EasyRead/', '/manifest.json'),
    'https://example.com/dav/EasyRead/manifest.json',
  );
  assert.equal(
    webDavUrl('https://example.com/dav/EasyRead', 'manifest.json'),
    'https://example.com/dav/EasyRead/manifest.json',
  );
});

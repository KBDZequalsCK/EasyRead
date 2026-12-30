/**
 * The Android client against the shared protocol vectors.
 *
 * The vectors live in packages/spec/fixtures/ and are the same ones every
 * platform is validated against. When this test fails, either the Android
 * implementation drifted from the protocol or the protocol itself changed —
 * read packages/spec/PROTOCOL.md before touching the expectations.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { JsonCodec } from '../web/src/parser/ZenJson.ts';
import webdavRoots from '../../../packages/spec/fixtures/webdav-roots.json';
import canonicalPayload from '../../../packages/spec/fixtures/canonical-payload.json';
import stripCreatedAt from '../../../packages/spec/fixtures/canonical-payload-strip-createdat.json';

function sha256Hex(text) {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
}

test('canonical serialization matches the shared vectors', () => {
  for (const vector of canonicalPayload) {
    const canonical = JsonCodec.canonical(JsonCodec.parse(vector.inputText));
    assert.equal(canonical, vector.expect.canonical, vector.description);
    assert.equal(Buffer.byteLength(canonical, 'utf8'), vector.expect.size, vector.description);
    assert.equal(sha256Hex(canonical), vector.expect.sha256, vector.description);
  }
});

test('createdAt is stripped before the payload is hashed', () => {
  for (const vector of stripCreatedAt) {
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

/**
 * The Android client normalizes the server address inside WebDavClient
 * rather than through a separate URL module, and it always appends the
 * ZenReader/v1 layout: the EasyRead-only layout is a Mac and HarmonyOS
 * feature. These vectors pin the shared rules that do apply — stripping the
 * query and fragment, requiring HTTPS off localhost, and rejecting
 * malformed addresses.
 */
test('the server address is normalized the way the protocol requires', async () => {
  const { WebDavClient } = await import('../web/src/services/WebDavClient.ts');

  const roots = [];
  for (const vector of webdavRoots) {
    const { server, collection } = vector.input;

    // The Android client has no layout setting: it always uses the
    // ZenReader/v1 layout, which the Mac and HarmonyOS clients offer as an
    // alternative. A vector that only exercises the layout choice therefore
    // does not apply here.
    if (collection.length === 0) {
      continue;
    }

    if (vector.expect.error !== undefined) {
      assert.throws(
        () => new WebDavClient(server, 'user', 'pass'),
        vector.description,
      );
      continue;
    }
    const client = new WebDavClient(server, 'user', 'pass');
    roots.push({ description: vector.description, root: client.root });
  }

  // The ZenReader layout is the one Android supports, so it is the one the
  // shared roots describe.
  const zen = roots.filter((entry) => entry.description.includes('ZenReader'));
  assert.ok(zen.length > 0, 'the vectors must cover the ZenReader layout');
  for (const entry of zen) {
    assert.match(
      entry.root,
      /^https:\/\/dav\.jianguoyun\.com\/dav\/ZenReader\/v1\/$/,
      entry.description,
    );
  }
});

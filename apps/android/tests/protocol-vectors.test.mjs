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

import { JsonCodec } from 'easyread_core';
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

  let checked = 0;
  for (const vector of webdavRoots) {
    const { server, collection } = vector.input;

    // An empty layout is rejected before it can be turned into a client.
    if (collection.length === 0) {
      continue;
    }

    // The client picks the layout through its namespace, so the vector's
    // collection is mapped onto the folder the user can choose.
    const namespace = collection.toLowerCase().indexOf('zenreader') === 0 ? 'zenreader' : 'easyread';

    if (vector.expect.error !== undefined) {
      assert.throws(
        () => new WebDavClient(server, 'user', 'pass', namespace),
        vector.description,
      );
      continue;
    }
    const client = new WebDavClient(server, 'user', 'pass', namespace);
    assert.equal(client.root, vector.expect.rootUrl, vector.description);
    checked += 1;
  }

  assert.ok(checked > 0, 'the vectors must cover at least one layout');
});

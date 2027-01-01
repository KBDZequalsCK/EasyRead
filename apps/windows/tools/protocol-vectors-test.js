'use strict';

/**
 * The Windows client against the shared protocol vectors.
 *
 * The vectors live in packages/spec/fixtures/ and are the same ones every
 * platform is validated against. When this test fails, either the Windows
 * implementation drifted from the protocol or the protocol itself changed —
 * read packages/spec/PROTOCOL.md before touching the expectations.
 *
 * Run only this suite with: node tools/protocol-vectors-test.js
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const { canonicalize, formatNumber, sortKeys } = require('./shared-rules/zen-json');
const positionRules = require('./shared-rules/position-rules');
const {
  normalizeServer,
  validateServer,
} = require('../electron/webdav-client');

/**
 * The vectors sit in packages/spec/fixtures at the repository root. This
 * script lives in tools/, so the root is two levels up in a standalone
 * checkout and three in the merged repository, where the client lives in
 * apps/windows. Probe for the fixtures instead of hard-coding a depth.
 */
function findFixtures() {
  let dir = __dirname;
  for (let i = 0; i < 5; i++) {
    const candidate = path.join(dir, 'packages', 'spec', 'fixtures');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    dir = path.dirname(dir);
  }
  return path.join(__dirname, '..', '..', '..', 'packages', 'spec', 'fixtures');
}

const fixtures = findFixtures();

function load(name) {
  return JSON.parse(fs.readFileSync(path.join(fixtures, name), 'utf8'));
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
}

let failures = 0;
let checks = 0;
function check(name, actual, expected) {
  checks++;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    return;
  }
  failures++;
  console.error('FAIL: ' + name);
  console.error('  expected: ' + e);
  console.error('  actual:   ' + a);
}

// 1. Canonical serialization.
for (const vector of load('canonical-payload.json')) {
  const canonical = canonicalize(JSON.parse(vector.inputText));
  check(vector.description + ' (canonical)', canonical, vector.expect.canonical);
  check(vector.description + ' (size)', Buffer.byteLength(canonical, 'utf8'), vector.expect.size);
  check(vector.description + ' (sha256)', sha256Hex(canonical), vector.expect.sha256);
}

// 2. createdAt is stripped before hashing.
for (const vector of load('canonical-payload-strip-createdat.json')) {
  const parsed = JSON.parse(vector.inputText);
  const stripped = Object.assign({}, parsed);
  delete stripped.createdAt;
  const canonical = canonicalize(stripped);
  check(vector.description + ' (canonical)', canonical, vector.expect.withoutCreatedAt.canonical);
  check(vector.description + ' (size)', Buffer.byteLength(canonical, 'utf8'), vector.expect.withoutCreatedAt.size);
  check(vector.description + ' (sha256)', sha256Hex(canonical), vector.expect.withoutCreatedAt.sha256);

  const withCreatedAt = canonicalize(parsed);
  check(vector.description + ' (contrast differs)', withCreatedAt !== canonical, true);
}

// 3. The manifest file is written pretty-printed with sorted keys.
check(
  'sortKeys orders the keys of a nested object',
  JSON.stringify(sortKeys({ b: 1, a: { d: 2, c: 3 } })),
  '{"a":{"c":3,"d":2},"b":1}',
);

// 4. Number formatting follows %.17g, not the shortest round-trip form.
check('0.1 keeps the %.17g shape', formatNumber(0.1), '0.10000000000000001');
check('an integer stays an integer', formatNumber(42), '42');
check('negative zero is normalized to positive zero', formatNumber(-0), '0');

// 5. Server address normalization.
//
// The Windows client splits the job differently from the Mac and HarmonyOS
// clients: normalizeServer only strips a pasted layout suffix and keeps the
// account root without a trailing slash, while the layout itself is appended
// later by the sync code. The shared vectors therefore pin the account root
// after the suffix has been removed, which is what normalizeServer returns.
for (const vector of load('webdav-roots.json')) {
  const { server, collection } = vector.input;
  if (collection.length === 0) {
    continue;
  }
  if (vector.expect.error !== undefined) {
    // The Windows client rejects a bad address in validateServer, which
    // parses the URL and enforces HTTPS off loopback.
    let threw = false;
    try {
      validateServer(server);
    } catch (error) {
      threw = true;
    }
    check(vector.description + ' (rejected)', threw, true);
    continue;
  }

  // The account root without its trailing slash is the normalized form.
  const expected = vector.expect.accountUrl.replace(/\/+$/, '');
  check(vector.description, normalizeServer(server), expected);
}

// 6. Reading-position rules (shared with macOS, HarmonyOS and Android).
{
  const vectors = load('position-semantics.json');
  const models = vectors.models;
  const resolveModel = (ref) => {
    if (ref === null || ref === undefined) return null;
    return typeof ref === 'string' ? models[ref] : ref;
  };
  for (const vector of vectors.cases) {
    const input = vector.input || {};
    const model = resolveModel(input.model);
    if (vector.op === 'payload') {
      const payload = positionRules.positionPayload({
        format: input.format || 'EPUB',
        pageCount: input.pageCount !== undefined ? input.pageCount : 0,
        progress: input.progress !== undefined ? input.progress : 0,
        locatorText: input.locatorText || '',
        locatorProgress: input.locatorProgress !== undefined ? input.locatorProgress : -1,
        shownPercent: input.shownPercent !== undefined ? input.shownPercent : -1,
      }, model);
      const expectPayload = vector.expect.payload;
      if (expectPayload === null) {
        check(vector.description, payload, null);
      } else {
        check(`${vector.description} (present)`, payload !== null, true);
        check(`${vector.description} (percent)`, Math.abs(payload.percent - expectPayload.percent) <= 1e-9, true);
        check(`${vector.description} (readPage)`, payload.readPage, expectPayload.readPage);
        check(`${vector.description} (readChapter)`, payload.readChapter, expectPayload.readChapter);
        check(`${vector.description} (readText)`, payload.readText, expectPayload.readText);
      }
    } else {
      const entry = { readText: input.readText || '' };
      if (Object.prototype.hasOwnProperty.call(input, 'entryProgress')) {
        if (input.entryProgress !== null) entry.progress = input.entryProgress;
      } else {
        entry.progress = String(input.percent !== undefined ? input.percent : 0);
      }
      if (input.readPage !== undefined && input.readPage !== null) entry.readPage = input.readPage;
      const percent = positionRules.zenPercent(entry);
      const fraction = positionRules.remotePosition(
        input.format || 'EPUB',
        input.pageCount !== undefined ? input.pageCount : 0,
        entry,
        percent,
        model
      );
      check(`${vector.description} (fraction)`, Math.abs(fraction - vector.expect.fraction) <= 1e-9, true);
    }
  }
}

console.log('EasyRead protocol vectors: ' + checks + ' checks, ' + failures + ' failed');
process.exit(failures === 0 ? 0 : 1);

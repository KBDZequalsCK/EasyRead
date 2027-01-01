#!/usr/bin/env node
/**
 * Reference executor for the EasyRead protocol vectors.
 *
 * This is an independent implementation of the rules in PROTOCOL.md, written
 * with nothing but Node built-ins. Each platform ships its own test that
 * reads the same fixture files; when an implementation disagrees with the
 * vectors, the implementation is wrong, not the vectors.
 *
 * Usage:
 *   node packages/spec/run-vectors.mjs
 *   node packages/spec/run-vectors.mjs --json
 */

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { orphanBlobPaths, resolveDeletions, staleUnreferencedObjectPaths } from './deletion-rule.mjs';
import { evaluatePositionCase } from './position-rule.mjs';
import { evaluateTombstoneCase } from './tombstone-rule.mjs';
import { isValidSnapshotName, parseSnapshotTimestampMs } from './snapshot-name-rule.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures');

function load(name) {
  return JSON.parse(readFileSync(join(fixtures, name), 'utf8'));
}

// ---------------------------------------------------------------- URL rules

/** Removes trailing EasyRead / ZenReader / ZenReader/v1 path segments. */
function stripLayoutSuffix(path) {
  let result = path;
  let changed = true;
  while (changed) {
    changed = false;
    const slash = result.lastIndexOf('/');
    if (slash < 0) break;
    const last = result.substring(slash + 1).toLowerCase();
    if (last === 'v1') {
      const before = result.substring(0, slash);
      const parentSlash = before.lastIndexOf('/');
      const parent = (parentSlash >= 0
        ? before.substring(parentSlash + 1)
        : before).toLowerCase();
      if (parent === 'zenreader' || parent === 'easyread') {
        result = parentSlash >= 0 ? before.substring(0, parentSlash) : '';
        changed = true;
      }
    } else if (last === 'easyread' || last === 'zenreader') {
      result = slash >= 0 ? result.substring(0, slash) : '';
      changed = true;
    }
  }
  while (result.endsWith('/')) result = result.substring(0, result.length - 1);
  return result;
}

class WebDavUrlError extends Error {}

function normalizeWebDavRoots(server, collection) {
  let value = String(server || '').trim();
  const cut = value.search(/[?#]/);
  if (cut >= 0) value = value.substring(0, cut);
  while (value.endsWith('/')) value = value.substring(0, value.length - 1);

  const match = value.match(/^(https?):\/\/([^\/]+)(\/.*)?$/i);
  if (match === null) throw new WebDavUrlError('服务器地址无效');

  const scheme = match[1].toLowerCase();
  let host = match[2].toLowerCase();
  if (host.startsWith('[')) {
    const end = host.indexOf(']');
    if (end >= 0) host = host.substring(0, end + 1);
  } else {
    const colon = host.indexOf(':');
    if (colon >= 0) host = host.substring(0, colon);
  }
  if (scheme === 'http' && host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]') {
    throw new WebDavUrlError('除本机调试外，服务器必须使用 HTTPS');
  }

  const path = stripLayoutSuffix(match[3] !== undefined ? match[3] : '');

  let layout = String(collection || '').trim();
  while (layout.startsWith('/')) layout = layout.substring(1);
  while (layout.endsWith('/')) layout = layout.substring(0, layout.length - 1);
  if (layout.length === 0) throw new WebDavUrlError('同步目录无效');

  const accountUrl = scheme + '://' + match[2] + path + '/';
  return { accountUrl, rootUrl: accountUrl + layout + '/', collection: layout };
}

function webDavUrl(baseUrl, relativePath) {
  let base = baseUrl;
  if (!base.endsWith('/')) base += '/';
  let path = relativePath;
  while (path.startsWith('/')) path = path.substring(1);
  return base + path;
}

// --------------------------------------------------- canonical JSON writer

/** C printf("%.17g"), which is what Foundation uses for doubles. */
function formatNumber(value) {
  if (value === 0) {
    // Negative zero is normalized to positive zero. Foundation drops the sign
    // when it parses "-0", so keeping it here would make the same document
    // hash differently on the two platforms.
    return '0';
  }
  if (value < 0) return '-' + formatNumber(-value);
  if (!Number.isFinite(value)) return 'null';

  const exponential = value.toExponential(16);
  const eIndex = exponential.indexOf('e');
  let mantissa = exponential.substring(0, eIndex);
  const exponent = parseInt(exponential.substring(eIndex + 1), 10);
  if (mantissa.indexOf('.') >= 0) {
    while (mantissa.endsWith('0')) mantissa = mantissa.substring(0, mantissa.length - 1);
    if (mantissa.endsWith('.')) mantissa = mantissa.substring(0, mantissa.length - 1);
  }
  if (exponent < -4 || exponent >= 17) {
    const digits = mantissa.replace('.', '');
    let text = digits.charAt(0);
    if (digits.length > 1) text += '.' + digits.substring(1);
    const sign = exponent >= 0 ? '+' : '-';
    let exponentText = Math.abs(exponent).toString();
    while (exponentText.length < 2) exponentText = '0' + exponentText;
    return text + 'e' + sign + exponentText;
  }
  const digits = mantissa.replace('.', '');
  if (exponent >= 0) {
    const integerLength = exponent + 1;
    if (digits.length <= integerLength) {
      let result = digits;
      while (result.length < integerLength) result += '0';
      return result;
    }
    return digits.substring(0, integerLength) + '.' + digits.substring(integerLength);
  }
  let result = '0.';
  for (let i = 0; i < -exponent - 1; i++) result += '0';
  return result + digits;
}

function quoteJsonString(value, escapeSlash) {
  let result = '"';
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (ch === '"') result += '\\"';
    else if (ch === '\\') result += '\\\\';
    else if (ch === '/') result += escapeSlash ? '\\/' : '/';
    else if (ch === '\b') result += '\\b';
    else if (ch === '\f') result += '\\f';
    else if (ch === '\n') result += '\\n';
    else if (ch === '\r') result += '\\r';
    else if (ch === '\t') result += '\\t';
    else if (code < 0x20) {
      const hex = code.toString(16);
      result += '\\u' + ('0000' + hex).substring(hex.length);
    } else result += ch;
  }
  return result + '"';
}

function writeCanonical(value, builder) {
  if (Array.isArray(value)) {
    builder.push('[');
    for (let i = 0; i < value.length; i++) {
      if (i > 0) builder.push(',');
      writeCanonical(value[i], builder);
    }
    builder.push(']');
    return;
  }
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    builder.push('{');
    for (let i = 0; i < keys.length; i++) {
      if (i > 0) builder.push(',');
      builder.push(quoteJsonString(keys[i], true));
      builder.push(':');
      writeCanonical(value[keys[i]], builder);
    }
    builder.push('}');
    return;
  }
  if (value === null) { builder.push('null'); return; }
  if (typeof value === 'boolean') { builder.push(value ? 'true' : 'false'); return; }
  if (typeof value === 'number') { builder.push(formatNumber(value)); return; }
  builder.push(quoteJsonString(String(value), true));
}

function canonicalize(value) {
  const builder = [];
  writeCanonical(value, builder);
  return builder.join('');
}

function sha256Hex(text) {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
}

// ------------------------------------------------------------------ runner

const failures = [];
let passed = 0;

function check(description, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed++;
  } else {
    failures.push({ description, actual, expected });
  }
}

// 1. WebDAV root normalization.
for (const vector of load('webdav-roots.json')) {
  const { server, collection } = vector.input;
  try {
    const roots = normalizeWebDavRoots(server, collection);
    check(vector.description, roots, vector.expect);
  } catch (error) {
    check(vector.description, { error: error.constructor.name }, vector.expect);
  }
}

// 2. Canonical serialization.
for (const vector of load('canonical-payload.json')) {
  const canonical = canonicalize(JSON.parse(vector.inputText));
  check(vector.description + ' (canonical)', canonical, vector.expect.canonical);
  check(vector.description + ' (size)', Buffer.byteLength(canonical, 'utf8'), vector.expect.size);
  check(vector.description + ' (sha256)', sha256Hex(canonical), vector.expect.sha256);
}

// 3. createdAt is stripped before hashing.
for (const vector of load('canonical-payload-strip-createdat.json')) {
  const parsed = JSON.parse(vector.inputText);
  const stripped = { ...parsed };
  delete stripped.createdAt;
  const canonical = canonicalize(stripped);
  check(vector.description + ' (canonical)', canonical, vector.expect.withoutCreatedAt.canonical);
  check(vector.description + ' (size)', Buffer.byteLength(canonical, 'utf8'), vector.expect.withoutCreatedAt.size);
  check(vector.description + ' (sha256)', sha256Hex(canonical), vector.expect.withoutCreatedAt.sha256);

  // Hashing the object WITH createdAt must give a different digest, otherwise
  // the stripping rule is not actually being exercised.
  const withCreatedAt = canonicalize(parsed);
  check(vector.description + ' (contrast differs)', withCreatedAt !== canonical, true);
  check(vector.description + ' (contrast sha256 differs)',
    sha256Hex(withCreatedAt) !== vector.expect.withoutCreatedAt.sha256, true);
}

// 4. URL joining keeps exactly one slash.
const urlJoinCases = [
  ['https://example.com/dav/EasyRead/', '/manifest.json', 'https://example.com/dav/EasyRead/manifest.json'],
  ['https://example.com/dav/EasyRead', 'manifest.json', 'https://example.com/dav/EasyRead/manifest.json'],
];
for (const [base, rel, expected] of urlJoinCases) {
  check('webDavUrl joins with exactly one slash', webDavUrl(base, rel), expected);
}

// 5. Structural contracts stay loadable and self-consistent.
const snapshotStructure = load('snapshot-structure.json');
check('the snapshot format version is 1', snapshotStructure.formatVersion, 1);
check('the book identity keys are the agreed four',
  snapshotStructure.bookIdentityKeys.keys, ['objectID', 'sha256', 'path', 'displayName']);
check('the files array is named files, not books',
  snapshotStructure.topLevelFields.files.description.includes('files, not books'), true);
check('the file size is a string, not a number',
  snapshotStructure.fileFields.fileSize.type, 'string');
check('the progress percent is a numeric string on the wire',
  snapshotStructure.fileFields.progress.type, 'string');

// 6. Deletion semantics: which blobs may go when a book is removed.
for (const vector of load('deletion-semantics.json').cases) {
  const result = resolveDeletions(vector.files, vector.deleteObjectID);
  check(vector.description + ' (deleted)', result.deletedPaths, vector.expect.deletedPaths);
  check(vector.description + ' (kept)', result.keptPaths, vector.expect.keptPaths);
}
for (const vector of load('deletion-semantics.json').orphanCases || []) {
  check(vector.description, orphanBlobPaths(vector.files), vector.expect);
}
for (const vector of load('deletion-semantics.json').agedOrphanCases || []) {
  check(vector.description, staleUnreferencedObjectPaths(vector.entries, vector.files, vector.nowMs, vector.minAgeMs), vector.expect);
}
for (const vector of load('deletion-semantics.json').agedOrphanManifestCases || []) {
  check(vector.description, staleUnreferencedObjectPaths(vector.entries, vector.files, vector.nowMs,
    vector.minAgeMs, vector.manifestRemotePaths || []), vector.expect);
}

// 7. Reading-position rules: the reference implementation must reproduce the
// stored expectations exactly (the clients run the same cases in their own code).
const positionFixture = load('position-semantics.json');
for (const vector of positionFixture.cases) {
  check(vector.description + ' (reference matches stored expectation)',
    evaluatePositionCase(vector, positionFixture.models), vector.expect);
}

// 8. Tombstone array rules.
const tombstoneFixture = load('tombstone-semantics.json');
for (const vector of tombstoneFixture.cases) {
  check(vector.description + ' (reference matches stored expectation)',
    evaluateTombstoneCase(vector), vector.expect);
}

const manifestStructure = load('manifest-structure.json');
check('the manifest format version is 3', manifestStructure.formatVersion, 3);
check('the manifest app identifier is readerZen', manifestStructure.app, 'readerZen');
check('the manifest checksum describes the canonical payload',
  manifestStructure.checksumRelationship.canonicalPayloadRules.length, 4);

// 9. Snapshot name validation and UTC timestamp parsing.
for (const vector of load('snapshot-names.json').cases) {
  check('snapshot name validity: ' + JSON.stringify(vector.name),
    isValidSnapshotName(vector.name), vector.valid);
  check('snapshot timestamp parse: ' + JSON.stringify(vector.name),
    parseSnapshotTimestampMs(vector.name), vector.epochMs);
}

// 10. Sync format matrix contract.
const syncFormats = load('sync-formats.json');
check('sync format matrix matches the agreed 12 extensions',
  syncFormats.extensions.slice().sort(),
  ['azw', 'azw3', 'cbz', 'docx', 'epub', 'fb2', 'markdown', 'md', 'mobi', 'pdf', 'rtf', 'txt'].sort());
check('sync format list has no duplicates',
  new Set(syncFormats.extensions).size, syncFormats.extensions.length);

// ----------------------------------------------------------------- report

const asJson = process.argv.includes('--json');
if (asJson) {
  console.log(JSON.stringify({ passed, failed: failures.length, failures }, null, 2));
  process.exit(failures.length === 0 ? 0 : 1);
}

console.log(`EasyRead protocol vectors: ${passed} passed, ${failures.length} failed`);
for (const failure of failures) {
  console.error(`\nFAIL: ${failure.description}`);
  console.error(`  expected: ${JSON.stringify(failure.expected)}`);
  console.error(`  actual:   ${JSON.stringify(failure.actual)}`);
}
process.exit(failures.length === 0 ? 0 : 1);

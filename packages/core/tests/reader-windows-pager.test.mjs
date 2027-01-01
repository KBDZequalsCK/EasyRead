/**
 * Tests for WINDOWS_PAGER_SCRIPT in packages/core.
 *
 * The fixed sha256 digest pins the exact bytes of apps/windows/src/reader/pager.js
 * (45,551 UTF-8 bytes) at the time it was moved into core. Keeping a fixed
 * constant (rather than only reading the source file) means this test keeps
 * guarding the core copy after wave 2 removes or rewires the original file.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  WINDOWS_PAGER_SCRIPT,
  buildWindowsPagerScript,
} from 'easyread_core';

const EXPECTED_SHA256 = 'abed921841c20eeabae41ec95316ed0bebe23932acc01bc9a70600ae7cb0d0f6';
const EXPECTED_BYTE_LENGTH = 45551;

function sha256OfBytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

test('WINDOWS_PAGER_SCRIPT matches pinned sha256 and byte length of pager.js', () => {
  const bytes = Buffer.from(WINDOWS_PAGER_SCRIPT, 'utf8');
  assert.equal(bytes.length, EXPECTED_BYTE_LENGTH);
  assert.equal(sha256OfBytes(bytes), EXPECTED_SHA256);
});

test('buildWindowsPagerScript returns the identical script and it compiles as JavaScript', () => {
  const built = buildWindowsPagerScript();
  assert.equal(built, WINDOWS_PAGER_SCRIPT);
  assert.ok(Buffer.from(built, 'utf8').equals(Buffer.from(WINDOWS_PAGER_SCRIPT, 'utf8')));
  new vm.Script(built, { filename: 'windows-pager.js' });
  assert.ok(WINDOWS_PAGER_SCRIPT.startsWith('/*\n * EasyRead paging engine.'));
  assert.ok(WINDOWS_PAGER_SCRIPT.endsWith('  boot();\n})();\n'));
  assert.ok(!/<\/script/i.test(WINDOWS_PAGER_SCRIPT), 'no closing script tag inside inline script');
});

test('while original pager.js exists, embedded script equals its raw bytes', (t) => {
  const repoRoot = process.env.EASYREAD_REPO_ROOT;
  const sourcePath = repoRoot ? join(repoRoot, 'apps', 'windows', 'src', 'reader', 'pager.js') : '';
  if (!sourcePath || !existsSync(sourcePath)) {
    t.skip('original pager.js not present (already migrated or removed)');
    return;
  }
  const original = readFileSync(sourcePath);
  const embedded = Buffer.from(buildWindowsPagerScript(), 'utf8');
  assert.ok(embedded.equals(original), 'embedded script must equal original file byte-for-byte');
  assert.equal(sha256OfBytes(original), EXPECTED_SHA256);
});

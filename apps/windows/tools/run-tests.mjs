import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Runs the Windows test suites.
 *
 * The suites are discovered instead of listed, so a new test file runs
 * without touching this script. The known suites keep their order, because
 * several of them use fixed local ports and must not overlap.
 *
 * The shared artefacts are checked before the suites run: a stale
 * `shared-core.cjs` would otherwise be rewritten silently and a drift that
 * CI reports would stay invisible locally.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The suites that already existed, in the order they used to run in. */
const KNOWN = [
  'scan-test.js',
  'selftest.js',
  'pager-test.js',
  'comic-test.js',
  'dialog-test.js',
  'theme-menu-test.js',
  'protocol-vectors-test.js',
  'deletion-test.js',
  'position-model-test.js',
  'text-model-test.js',
  'shared-rules-test.js',
  'webdav-test.js',
  'security-test.js',
  'privacy-test.js',
  'book-scheme-test.js',
  'ui-test.js',
  'smoke-test.js',
];

function run(script, args = []) {
  const result = spawnSync(process.execPath, [path.join(ROOT, 'tools', script), ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  return result.status === 0;
}

/**
 * Checks a generated artefact and regenerates it when it drifted.
 *
 * The drift is reported either way: a stale artefact that was regenerated
 * locally still has to be committed, and the warning says so.
 */
function checkGenerated(label, script) {
  if (run(script, ['--check'])) {
    console.log(`✓ ${label} is in sync`);
    return true;
  }
  console.warn(`! ${label} is out of date — regenerating it; commit the result`);
  if (run(script)) {
    return run(script, ['--check']);
  }
  return false;
}

function discover() {
  const known = new Set(KNOWN);
  const extra = fs
    .readdirSync(path.join(ROOT, 'tools'))
    .filter((name) => name.endsWith('-test.js') && !known.has(name))
    .sort();
  return [...KNOWN, ...extra];
}

function main() {
  if (!checkGenerated('the shared core bundle', 'build-shared-core.mjs')) {
    console.error('The shared core bundle does not match packages/core; run `npm run build:core`.');
    process.exit(1);
  }
  if (!checkGenerated('the shared rules', 'sync-shared-rules.mjs')) {
    console.error('The shared rules do not match packages/spec; run `node tools/sync-shared-rules.mjs`.');
    process.exit(1);
  }

  const suites = discover();
  console.log(`running ${suites.length} test suites`);
  const failed = [];
  for (const suite of suites) {
    console.log(`\n── ${suite} ──`);
    if (!run(suite)) failed.push(suite);
  }
  if (failed.length) {
    console.error(`\n✗ ${failed.length} of ${suites.length} suites failed: ${failed.join(', ')}`);
    process.exit(1);
  }
  console.log(`\n✓ all ${suites.length} suites passed`);
}

main();

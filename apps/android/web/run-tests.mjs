/**
 * Bundles the Android tests and runs them.
 *
 * The web sources import each other without file extensions, which is what
 * esbuild expects but what Node's TypeScript support does not resolve. The
 * bundler step bridges the two so the tests can exercise the real modules
 * instead of a copy, and resolves the shared 'easyread_core' package the
 * same way the app build does. Every tests/*.test.mjs and every shared
 * packages/core/tests/*.test.mjs suite is discovered automatically.
 */

import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'easyread-android-test-'));
const coreEntry = resolve(here, '..', '..', '..', 'packages', 'core', 'Index.ts');
const localTestsDir = resolve(here, '..', 'tests');
const sharedTestsDir = resolve(here, '..', '..', '..', 'packages', 'core', 'tests');
const suites = [
  ...readdirSync(localTestsDir)
    .filter((name) => name.endsWith('.test.mjs'))
    .sort()
    .map((name) => ({ name: 'local-' + name, entry: resolve(localTestsDir, name) })),
  ...readdirSync(sharedTestsDir)
    .filter((name) => name.endsWith('.test.mjs'))
    .sort()
    .map((name) => ({ name: 'shared-' + name, entry: resolve(sharedTestsDir, name) })),
];
const repoRoot = resolve(here, '..', '..', '..');

async function bundle(entry, outfile) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await build({
        entryPoints: [entry],
        bundle: true,
        format: 'esm',
        target: ['node20'],
        platform: 'node',
        outfile,
        logLevel: 'warning',
        alias: { easyread_core: coreEntry },
        loader: { '.json': 'json', '.ets': 'ts' },
      });
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 500));
    }
  }
  throw lastError;
}

try {
  const outputs = [];
  for (const { name, entry } of suites) {
    const outfile = join(outDir, name);
    await bundle(entry, outfile);
    outputs.push(outfile);
  }
  const run = spawnSync(process.execPath, ['--test', ...outputs], {
    stdio: 'inherit',
    env: { ...process.env, EASYREAD_REPO_ROOT: repoRoot },
  });
  if (run.status !== 0) {
    process.exitCode = run.status === null ? 1 : run.status;
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

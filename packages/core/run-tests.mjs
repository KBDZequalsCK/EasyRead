/**
 * Standalone Node test runner for packages/core.
 *
 * Bundles every tests/*.test.mjs with esbuild, resolving the 'easyread_core'
 * import used by tests (and platform adapters) to packages/core/Index.ts.
 */

import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');

async function loadEsbuild() {
  try {
    return (await import('esbuild')).build;
  } catch (error) {
    const require = createRequire(import.meta.url);
    const candidates = [
      join(repoRoot, 'apps', 'android', 'web', 'node_modules', 'esbuild'),
      join(repoRoot, 'apps', 'harmony', 'tests', 'node_modules', 'esbuild'),
    ];
    for (const candidate of candidates) {
      try {
        return require(candidate).build;
      } catch (inner) {
        // Try the next known workspace install.
      }
    }
    throw error;
  }
}

const build = await loadEsbuild();
const coreEntry = join(here, 'Index.ts');
const testsDir = join(here, 'tests');
const outDir = mkdtempSync(join(tmpdir(), 'easyread-core-test-'));
const filters = process.argv.slice(2);
const suites = readdirSync(testsDir)
  .filter((name) => name.endsWith('.test.mjs') &&
    (filters.length === 0 || filters.some((filter) => name.includes(filter))))
  .sort();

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

let exitCode = 0;
try {
  const outputs = [];
  for (const name of suites) {
    const outfile = join(outDir, name);
    await bundle(join(testsDir, name), outfile);
    outputs.push(outfile);
  }
  const run = spawnSync(process.execPath, ['--test', ...outputs], {
    stdio: 'inherit',
    env: { ...process.env, EASYREAD_REPO_ROOT: repoRoot },
  });
  exitCode = run.status === null ? 1 : run.status;
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
process.exit(exitCode);

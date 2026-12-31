/**
 * Bundles and runs the HarmonyOS tests.
 *
 * The app imports the shared parser core as 'easyread_core' (resolved by
 * Harmony's oh-package.json5 in a device build) and imports local modules
 * without file extensions. Node alone resolves neither, so esbuild bundles
 * each test with those rules and the resulting files run under node --test.
 */

import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..');
const coreEntry = join(repoRoot, 'packages', 'core', 'Index.ts');
const outDir = mkdtempSync(join(tmpdir(), 'easyread-harmony-test-'));

const sharedTestsDir = join(repoRoot, 'packages', 'core', 'tests');
const sharedSuites = readdirSync(sharedTestsDir)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort()
  .map((name) => ({ file: 'shared-' + name, entry: join(sharedTestsDir, name) }));
const suites = readdirSync(here)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort();

try {
  const entryPoints = [
    ...suites.map((name) => ({ file: name, entry: join(here, name) })),
    ...sharedSuites,
  ];
  const outputs = [];
  for (const { file: suite, entry } of entryPoints) {
    const outfile = join(outDir, suite);
    let bundled = false;
    for (let attempt = 0; attempt < 3 && !bundled; attempt++) {
      const result = await build({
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
      if (result.errors.length === 0) {
        bundled = true;
      } else if (attempt < 2) {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 500));
      }
    }
    if (!bundled) {
      process.exit(1);
    }
    outputs.push(outfile);
  }
  const run = spawnSync(process.execPath, ['--test', ...outputs], {
    stdio: 'inherit',
    env: { ...process.env, EASYREAD_REPO_ROOT: repoRoot },
  });
  process.exit(run.status ?? 1);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

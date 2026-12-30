/**
 * Bundles the Android tests and runs them.
 *
 * The web sources import each other without file extensions, which is what
 * esbuild expects but what Node's TypeScript support does not resolve. The
 * bundler step bridges the two so the tests can exercise the real modules
 * instead of a copy, and resolves the shared 'easyread_core' package the
 * same way the app build does.
 */

import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'easyread-android-test-'));
const coreEntry = resolve(here, '..', '..', '..', 'packages', 'core', 'Index.ts');
const suites = [
  { name: 'protocol-vectors.test.mjs', entry: resolve(here, '..', 'tests', 'protocol-vectors.test.mjs') },
  { name: 'deletion-vectors.test.mjs', entry: resolve(here, '..', 'tests', 'deletion-vectors.test.mjs') },
  {
    name: 'shared-sync-engine.test.mjs',
    entry: resolve(here, '..', '..', '..', 'packages', 'core', 'tests', 'sync-engine.test.mjs'),
  },
  {
    name: 'shared-sync-rules.test.mjs',
    entry: resolve(here, '..', '..', '..', 'packages', 'core', 'tests', 'sync-rules.test.mjs'),
  },
  {
    name: 'shared-webdav.test.mjs',
    entry: resolve(here, '..', '..', '..', 'packages', 'core', 'tests', 'webdav-client.test.mjs'),
  },
  {
    name: 'shared-parsers.test.mjs',
    entry: resolve(here, '..', '..', '..', 'packages', 'core', 'tests', 'parsers.test.mjs'),
  },
];
const repoRoot = resolve(here, '..', '..', '..');

try {
  const outputs = [];
  for (const { name: suite, entry } of suites) {
    const outfile = join(outDir, suite);
    const result = await build({
      entryPoints: [entry],
      bundle: true,
      format: 'esm',
      target: ['node20'],
      platform: 'node',
      outfile,
      logLevel: 'warning',
      alias: { easyread_core: coreEntry },
      // The vectors are imported as modules so they survive bundling; the
      // bundler then inlines them into the single output file.
      loader: { '.json': 'json' },
    });
    if (result.errors.length > 0) {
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

/**
 * Bundles the Android protocol tests and runs them.
 *
 * The web sources import each other without file extensions, which is what
 * esbuild expects but what Node's TypeScript support does not resolve. The
 * bundler step bridges the two so the tests can exercise the real modules
 * instead of a copy.
 */

import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'easyread-android-test-'));

try {
  const result = await build({
    entryPoints: [resolve(here, '..', 'tests/protocol-vectors.test.mjs')],
    bundle: true,
    format: 'esm',
    target: ['node20'],
    platform: 'node',
    outfile: join(outDir, 'protocol-vectors.test.mjs'),
    logLevel: 'warning',
    // The vectors are imported as modules so they survive bundling; the
    // bundler then inlines them into the single output file.
    loader: { '.json': 'json' },
  });
  if (result.errors.length > 0) {
    process.exit(1);
  }
  const run = spawnSync(
    process.execPath,
    ['--test', join(outDir, 'protocol-vectors.test.mjs')],
    { stdio: 'inherit' },
  );
  process.exit(run.status ?? 1);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

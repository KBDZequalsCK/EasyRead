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

const sharedParserTest = join(repoRoot, 'packages', 'core', 'tests', 'parsers.test.mjs');
const sharedWebDavTest = join(repoRoot, 'packages', 'core', 'tests', 'webdav-client.test.mjs');
const sharedSyncRulesTest = join(repoRoot, 'packages', 'core', 'tests', 'sync-rules.test.mjs');
const sharedSyncEngineTest = join(repoRoot, 'packages', 'core', 'tests', 'sync-engine.test.mjs');
const suites = readdirSync(here)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort();

try {
  const entryPoints = [
    ...suites.map((name) => ({ file: name, entry: join(here, name) })),
    { file: 'shared-parsers.test.mjs', entry: sharedParserTest },
    { file: 'shared-webdav.test.mjs', entry: sharedWebDavTest },
    { file: 'shared-sync-rules.test.mjs', entry: sharedSyncRulesTest },
    { file: 'shared-sync-engine.test.mjs', entry: sharedSyncEngineTest },
  ];
  const outputs = [];
  for (const { file: suite, entry } of entryPoints) {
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
      loader: { '.json': 'json', '.ets': 'ts' },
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

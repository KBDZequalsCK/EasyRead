/**
 * Bundles the shared sync kernel (packages/core) into a CommonJS file the
 * Electron main process can require.
 *
 * The Windows client used to carry its own hand-written WebDAV client and
 * sync engine. It now runs the same engine as HarmonyOS and Android, so the
 * kernel has to be compiled into the app bundle.
 *
 * Usage:
 *   node tools/build-shared-core.mjs           build electron/shared-core.cjs
 *   node tools/build-shared-core.mjs --check   fail when the built file drifts
 *
 * --check builds into a temporary file and compares it with the committed
 * one, so `npm test` can prove the bundle matches packages/core.
 */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const windowsRoot = path.resolve(here, '..');
const repoRoot = path.resolve(windowsRoot, '..', '..');

const CORE_ENTRY = path.join(repoRoot, 'packages', 'core', 'Index.ts');
const OUT_FILE = path.join(windowsRoot, 'electron', 'shared-core.cjs');

/** esbuild is a devDependency of apps/windows (so clean CI checkouts can build). */
function loadEsbuild() {
  const candidates = [
    path.join(windowsRoot, 'node_modules', 'esbuild'),
    path.join(repoRoot, 'packages', 'core', 'node_modules', 'esbuild'),
    path.join(repoRoot, 'apps', 'android', 'web', 'node_modules', 'esbuild'),
    path.join(repoRoot, 'apps', 'harmony', 'tests', 'node_modules', 'esbuild'),
  ];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (error) {
      /* try the next known workspace install */
    }
  }
  throw new Error(
    'esbuild was not found. Looked in:\n  ' + candidates.join('\n  ') +
    '\nInstall it in one of those workspaces (no new dependency is added here).'
  );
}

async function build(outfile) {
  const esbuild = loadEsbuild();
  await esbuild.build({
    entryPoints: [CORE_ENTRY],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: ['node20'],
    outfile,
    // Pin the working directory so module comments and relative paths are
    // byte-identical no matter which directory invokes this script.
    absWorkingDir: repoRoot,
    logLevel: 'warning',
    loader: { '.json': 'json', '.ets': 'ts' },
    legalComments: 'none',
  });
}

function readIfExists(file) {
  try {
    return fs.readFileSync(file);
  } catch (error) {
    return null;
  }
}

async function main() {
  const check = process.argv.slice(2).includes('--check');
  if (!fs.existsSync(CORE_ENTRY)) {
    throw new Error('shared kernel not found: ' + CORE_ENTRY);
  }

  if (!check) {
    await build(OUT_FILE);
    const size = fs.statSync(OUT_FILE).size;
    console.log('built ' + path.relative(windowsRoot, OUT_FILE) + ' (' + size + ' bytes)');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-shared-core-'));
  const tmpFile = path.join(tmpDir, 'shared-core.cjs');
  try {
    await build(tmpFile);
    const current = readIfExists(OUT_FILE);
    if (current === null) {
      console.error(
        'electron/shared-core.cjs is missing. Run: node tools/build-shared-core.mjs'
      );
      process.exitCode = 1;
      return;
    }
    const fresh = fs.readFileSync(tmpFile);
    if (!current.equals(fresh)) {
      console.error(
        'electron/shared-core.cjs is out of date with packages/core.\n' +
        'Run: node tools/build-shared-core.mjs'
      );
      process.exitCode = 1;
      return;
    }
    console.log('shared-core.cjs is up to date');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(String(error && error.message ? error.message : error));
  process.exitCode = 1;
});

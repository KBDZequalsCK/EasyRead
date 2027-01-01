#!/usr/bin/env node
/**
 * Bundles the shared kernel (packages/core) into the JavaScript resources the
 * macOS client ships.
 *
 * The output is a directory that holds three files, loaded in this order by
 * SharedCoreRuntime (apps/mac/Sources/EasyRead/SharedCoreRuntime.swift):
 *
 *   polyfills.js  minimal JavaScriptCore shims (timers, base64, UTF-8)
 *   core.js       packages/core/Index.ts bundled as an IIFE (global EasyReadCore)
 *   bridge.js     the generic Swift <-> JS bridge (see SHARED_CORE_BRIDGE.md)
 *
 * esbuild comes from a workspace install (apps/android/web or apps/windows);
 * nothing is installed by this script.
 *
 * Usage:
 *   node tools/build-core-bundle.mjs                 # build into Contents/Resources/shared-core
 *   node tools/build-core-bundle.mjs --out <dir>     # build into <dir>
 *   node tools/build-core-bundle.mjs --check         # fail when the committed copy drifted
 *   node tools/build-core-bundle.mjs --source-hash   # print the fingerprint of packages/core
 *   node tools/build-core-bundle.mjs --target es2017
 */

import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const macRoot = path.resolve(here, '..');
const repoRoot = path.resolve(macRoot, '..', '..');

const CORE_ENTRY = path.join(repoRoot, 'packages', 'core', 'Index.ts');
const CORE_DIR = path.join(repoRoot, 'packages', 'core');
const DEFAULT_OUT = path.join(macRoot, 'Contents', 'Resources', 'shared-core');
const RESOURCE_DIR = path.join(here, 'shared-core');

/** Files copied verbatim into the output directory. */
const STATIC_FILES = ['polyfills.js', 'bridge.js'];

function parseArgs(argv) {
  const options = { out: DEFAULT_OUT, check: false, target: 'es2017', sourceHash: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out') {
      options.out = path.resolve(argv[++i] || '');
    } else if (arg.startsWith('--out=')) {
      options.out = path.resolve(arg.slice('--out='.length));
    } else if (arg === '--check') {
      options.check = true;
    } else if (arg === '--source-hash') {
      options.sourceHash = true;
    } else if (arg === '--target') {
      options.target = argv[++i] || options.target;
    } else if (arg.startsWith('--target=')) {
      options.target = arg.slice('--target='.length);
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error('unknown argument: ' + arg);
    }
  }
  return options;
}

function loadEsbuild() {
  const candidates = [
    path.join(repoRoot, 'packages', 'core', 'node_modules', 'esbuild'),
    path.join(repoRoot, 'node_modules', 'esbuild'),
    path.join(repoRoot, 'apps', 'android', 'web', 'node_modules', 'esbuild'),
    path.join(repoRoot, 'apps', 'windows', 'node_modules', 'esbuild'),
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

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * Every source file below packages/core, with its content digest.
 *
 * The hash covers the whole source tree and not only `Index.ts`: a change in
 * `packages/core/src/**` that leaves the entry point alone changes the
 * bundle, and the old fingerprint did not notice it.
 *
 * Build artifacts and installed dependencies are not part of the source tree:
 * `build/`, `dist/`, `coverage/` and `node_modules/` are ignored by git, and
 * they change whenever somebody builds the kernel.
 */
function collectCoreSourceFiles(root) {
  const ignored = new Set(['node_modules', 'build', 'dist', 'coverage']);
  const files = [];
  const walk = (dir, prefix) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      return;
    }
    for (const entry of entries) {
      const name = entry.name;
      if (name.startsWith('.')) continue;
      if (ignored.has(name)) continue;
      const full = path.join(dir, name);
      const relative = prefix ? prefix + '/' + name : name;
      if (entry.isDirectory()) {
        walk(full, relative);
      } else if (entry.isFile()) {
        files.push(relative);
      }
    }
  };
  walk(root, '');
  files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return files;
}

/**
 * The fingerprint of the kernel's source tree.
 *
 * The same value is computed by `tools/core-source-hash.sh`, so a build
 * without node can still tell whether the committed bundle is current.
 */
function coreSourceSha256() {
  const files = collectCoreSourceFiles(CORE_DIR);
  const payload = files
    .map((relative) => relative + ' ' + sha256(fs.readFileSync(path.join(CORE_DIR, relative))) + '\n')
    .join('');
  return sha256(Buffer.from(payload, 'utf8'));
}

async function buildCore(esbuild, outfile, target) {
  await esbuild.build({
    entryPoints: [CORE_ENTRY],
    bundle: true,
    format: 'iife',
    globalName: 'EasyReadCore',
    target: [target],
    platform: 'neutral',
    outfile,
    // Pin the working directory so the bundle is byte-identical no matter
    // where the script is invoked from.
    absWorkingDir: repoRoot,
    logLevel: 'warning',
    legalComments: 'none',
    loader: { '.json': 'json', '.ets': 'ts' },
  });
}

/**
 * Writes the whole resource directory into `outDir`.
 * Returns the list of produced files with their sha256 digests.
 */
async function emit(outDir, target) {
  const esbuild = loadEsbuild();
  fs.mkdirSync(outDir, { recursive: true });
  const coreFile = path.join(outDir, 'core.js');
  await buildCore(esbuild, coreFile, target);

  const produced = [];
  for (const name of STATIC_FILES) {
    const source = path.join(RESOURCE_DIR, name);
    if (!fs.existsSync(source)) {
      throw new Error('missing bridge resource: ' + source);
    }
    const target2 = path.join(outDir, name);
    fs.copyFileSync(source, target2);
    produced.push(name);
  }
  produced.push('core.js');

  const files = {};
  for (const name of produced.slice().sort()) {
    files[name] = { bytes: fs.statSync(path.join(outDir, name)).size,
                    sha256: sha256(fs.readFileSync(path.join(outDir, name))) };
  }
  const manifest = {
    generatedBy: 'apps/mac/tools/build-core-bundle.mjs',
    coreEntry: path.relative(repoRoot, CORE_ENTRY),
    coreEntrySha256: sha256(fs.readFileSync(CORE_ENTRY)),
    coreSourceSha256: coreSourceSha256(),
    globalName: 'EasyReadCore',
    target,
    files,
  };
  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n');
  return { manifest, files };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
    return;
  }
  if (!fs.existsSync(CORE_ENTRY)) {
    throw new Error('shared kernel not found: ' + CORE_ENTRY);
  }

  if (options.sourceHash) {
    // The fingerprint of the kernel, without needing esbuild.
    console.log(coreSourceSha256());
    return;
  }

  if (!options.check) {
    const { files } = await emit(options.out, options.target);
    const total = Object.values(files).reduce((sum, f) => sum + f.bytes, 0);
    console.log('built ' + path.relative(macRoot, options.out) + ' (' + total + ' bytes, target=' + options.target + ')');
    for (const [name, info] of Object.entries(files)) {
      console.log('  ' + name + '  ' + info.bytes + ' bytes  sha256=' + info.sha256.slice(0, 12));
    }
    return;
  }

  // --check: the committed copy must match the kernel in every way.
  //
  // The fingerprint of the source tree is checked first, so a change in
  // packages/core that leaves `Index.ts` alone is caught even on a machine
  // without esbuild.
  let drifted = false;
  const expectedSourceHash = coreSourceSha256();
  const manifestPath = path.join(options.out, 'manifest.json');
  let committedManifest = null;
  if (fs.existsSync(manifestPath)) {
    try {
      committedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (error) {
      console.error('out of date: manifest.json in ' + path.relative(macRoot, options.out) + ' is not valid JSON');
      drifted = true;
    }
  } else {
    console.error('out of date: no manifest.json in ' + path.relative(macRoot, options.out));
    drifted = true;
  }
  if (committedManifest) {
    if (committedManifest.coreSourceSha256 !== expectedSourceHash) {
      console.error('out of date: the committed bundle was built from a different packages/core');
      console.error('  committed: ' + (committedManifest.coreSourceSha256 || '(none)'));
      console.error('  current:   ' + expectedSourceHash);
      drifted = true;
    }
  }

  // Then compare the bundle itself with a fresh build.
  const tmpDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'easyread-mac-core-'));
  try {
    await emit(tmpDir, options.target);
    const names = fs.readdirSync(tmpDir).sort();
    for (const name of names) {
      const fresh = fs.readFileSync(path.join(tmpDir, name));
      const current = fs.existsSync(path.join(options.out, name))
        ? fs.readFileSync(path.join(options.out, name))
        : null;
      if (current === null || !current.equals(fresh)) {
        console.error('out of date: ' + name + ' in ' + path.relative(macRoot, options.out));
        drifted = true;
      }
    }
    // A file the fresh build does not know about is a leftover.
    const committedNames = fs.existsSync(options.out) ? fs.readdirSync(options.out).sort() : [];
    for (const name of committedNames) {
      if (!names.includes(name)) {
        console.error('out of date: unexpected file ' + name + ' in ' + path.relative(macRoot, options.out));
        drifted = true;
      }
    }
    if (drifted) {
      console.error('Run: node tools/build-core-bundle.mjs');
      process.exitCode = 1;
      return;
    }
    console.log('shared-core bundle is up to date');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(String(error && error.message ? error.message : error));
  process.exitCode = 1;
});

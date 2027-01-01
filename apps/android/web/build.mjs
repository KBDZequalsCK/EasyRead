import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const outDir = resolve(root, 'app/src/main/assets/app');

// The book parsers live in one place, shared with the HarmonyOS build.
// HarmonyOS resolves 'easyread_core' through oh-package.json5; here the
// bundler resolves it to the same source file.
const coreEntry = resolve(here, '..', '..', '..', 'packages', 'core', 'Index.ts');

await mkdir(outDir, { recursive: true });
await build({
  entryPoints: [resolve(here, 'src/main.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2017'],
  platform: 'browser',
  charset: 'utf8',
  sourcemap: false,
  logLevel: 'info',
  alias: { easyread_core: coreEntry },
  outfile: resolve(outDir, 'app.js')
});
await copyFile(resolve(here, 'index.html'), resolve(outDir, 'index.html'));
await copyFile(resolve(here, 'src/styles.css'), resolve(outDir, 'styles.css'));
// The stylesheet imports the shared palette, so it travels with it.
await copyFile(resolve(here, 'src/styles/tokens.css'), resolve(outDir, 'tokens.css'));
console.log('EasyRead web assets written to ' + outDir);

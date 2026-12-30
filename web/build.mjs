import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const outDir = resolve(root, 'app/src/main/assets/app');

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
  outfile: resolve(outDir, 'app.js')
});
await copyFile(resolve(here, 'index.html'), resolve(outDir, 'index.html'));
await copyFile(resolve(here, 'src/styles.css'), resolve(outDir, 'styles.css'));
console.log('EasyRead web assets written to ' + outDir);
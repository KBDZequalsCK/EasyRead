'use strict';

/**
 * Builds a portable Windows distribution in outputs/EasyRead:
 * the Electron runtime plus the app, with only the runtime dependencies
 * copied in. No installer tooling or network access required.
 *
 * Run: node tools/package-app.js
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { stampExecutable } = require('./stamp-exe');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'outputs', 'EasyRead');
const ELECTRON_DIST = path.join(ROOT, 'node_modules', 'electron', 'dist');
const APP_DIR = path.join(OUT, 'resources', 'app');

/**
 * Electron 45 dropped its postinstall hook: `npm ci` installs the package but
 * no runtime, and the binary is fetched the first time something calls
 * `require('electron')`. Nothing in this script does, so ask for it explicitly
 * instead of failing on a fresh clone or a CI runner.
 */
function ensureRuntime() {
  if (fs.existsSync(path.join(ELECTRON_DIST, 'electron.exe'))) return;
  const installer = path.join(ROOT, 'node_modules', 'electron', 'install.js');
  if (!fs.existsSync(installer)) return;
  console.log('fetching the Electron runtime');
  execFileSync(process.execPath, [installer], { cwd: ROOT, stdio: 'inherit' });
}

function copyDir(from, to, filter) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (filter && !filter(source, entry)) continue;
    if (entry.isDirectory()) {
      copyDir(source, target, filter);
    } else if (entry.isSymbolicLink()) {
      fs.symlinkSync(fs.readlinkSync(source), target);
    } else {
      fs.copyFileSync(source, target);
    }
  }
}

/** Collect a package and its transitive runtime dependencies. */
function resolveDependencies(roots) {
  const resolved = new Map();
  const queue = roots.slice();
  while (queue.length) {
    const name = queue.shift();
    if (resolved.has(name)) continue;
    const packageDir = path.join(ROOT, 'node_modules', name);
    const manifestPath = path.join(packageDir, 'package.json');
    if (!fs.existsSync(manifestPath)) {
      console.warn('  missing dependency: ' + name);
      continue;
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    resolved.set(name, packageDir);
    for (const dependency of Object.keys(manifest.dependencies || {})) {
      if (!resolved.has(dependency)) queue.push(dependency);
    }
    for (const dependency of Object.keys(manifest.optionalDependencies || {})) {
      if (!resolved.has(dependency) && fs.existsSync(path.join(ROOT, 'node_modules', dependency))) {
        queue.push(dependency);
      }
    }
  }
  return resolved;
}

function main() {
  ensureRuntime();
  if (!fs.existsSync(ELECTRON_DIST)) {
    console.error(
      'Electron runtime not found. Run `npm ci`, then `node node_modules/electron/install.js`.'
    );
    process.exit(1);
  }

  console.log('cleaning outputs/EasyRead');
  try {
    fs.rmSync(OUT, { recursive: true, force: true });
  } catch (error) {
    // Some environments route deletes through the recycle bin, which can fail
    // on a large tree. Copying over the top still produces a correct build.
    console.warn('  could not fully clean the old build (' + error.message + ')');
  }
  fs.mkdirSync(OUT, { recursive: true });

  console.log('copying the Electron runtime');
  copyDir(ELECTRON_DIST, OUT, (source) => {
    const name = path.basename(source).toLowerCase();
    // Drop debugging artefacts that are not needed at runtime.
    if (name === 'electron.exe') return false;
    return true;
  });
  fs.copyFileSync(path.join(ELECTRON_DIST, 'electron.exe'), path.join(OUT, 'EasyRead.exe'));
  console.log('stamping icon and version info');
  try {
    stampExecutable(path.join(OUT, 'EasyRead.exe'));
  } catch (error) {
    console.warn('  could not stamp the executable: ' + error.message);
  }

  console.log('copying the application');
  fs.mkdirSync(APP_DIR, { recursive: true });
  for (const item of ['package.json', 'README.md', 'LICENSE']) {
    const source = path.join(ROOT, item);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(APP_DIR, item));
  }
  for (const dir of ['electron', 'src', 'assets']) {
    copyDir(path.join(ROOT, dir), path.join(APP_DIR, dir));
  }

  console.log('copying runtime dependencies');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const packages = resolveDependencies(Object.keys(manifest.dependencies || {}));
  for (const [name, dir] of packages) {
    const target = path.join(APP_DIR, 'node_modules', name);
    copyDir(dir, target, (source) => {
      const base = path.basename(source);
      // Trim tests, docs and type definitions to keep the bundle small.
      if (['test', 'tests', '__tests__', 'docs', 'examples', 'example'].includes(base)) return false;
      if (/\.(md|map|ts|flow)$/i.test(base) && base !== 'README.md') return false;
      return true;
    });
    console.log('  ' + name);
  }

  // A trimmed package.json keeps Electron from looking for dev tooling.
  manifest.main = 'electron/main.js';
  delete manifest.devDependencies;
  delete manifest.scripts;
  delete manifest.build;
  fs.writeFileSync(path.join(APP_DIR, 'package.json'), JSON.stringify(manifest, null, 2));

  const readme = `EasyRead for Windows
====================

双击 EasyRead.exe 即可运行，无需安装。

- 书架记录与偏好保存在 %APPDATA%\\EasyRead
- 首次运行请点书库栏右侧的文件夹按钮选择书籍文件夹
- 支持 TXT / Markdown / EPUB / PDF / MOBI / AZW / AZW3 / FB2 / CBZ / RTF / DOCX
- WebDAV 云端书库在书库栏的齿轮里配置，可与手机上的「极简阅读」互通

这个目录可以整体复制到任意位置或 U 盘，删除目录即卸载。
`;
  fs.writeFileSync(path.join(OUT, '使用说明.txt'), readme, 'utf8');

  const size = (() => {
    let total = 0;
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else total += fs.statSync(full).size;
      }
    };
    walk(OUT);
    return (total / 1024 / 1024).toFixed(1);
  })();

  console.log('done: outputs/EasyRead (' + size + ' MB)');
}

main();

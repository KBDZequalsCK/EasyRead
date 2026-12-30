'use strict';

/**
 * Stamps the app icon and version info into a Windows executable.
 *
 * Electron's own electron.exe carries the Electron icon; a portable build is
 * just that binary renamed, so without this step Explorer and the taskbar show
 * the default atom. electron-builder can do it, but only through its
 * winCodeSign bundle, which needs symlink privileges to extract — so the
 * standalone rcedit is used instead.
 *
 * Usage: node tools/stamp-exe.js <path-to-exe>
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ICON = path.join(ROOT, 'assets', 'icon.ico');

function rceditPath() {
  const candidates = [
    path.join(ROOT, 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe'),
    path.join(ROOT, 'node_modules', 'rcedit', 'bin', 'rcedit.exe'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function stampExecutable(exePath, options = {}) {
  if (!fs.existsSync(exePath)) {
    throw new Error('executable not found: ' + exePath);
  }
  const tool = rceditPath();
  if (!tool) {
    console.warn('  rcedit not installed, keeping the default Electron icon');
    return false;
  }
  if (!fs.existsSync(ICON)) {
    console.warn('  assets/icon.ico missing, keeping the default Electron icon');
    return false;
  }

  const version = options.version || JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const dotted = /^\d+\.\d+\.\d+\.\d+$/.test(version) ? version : version + '.0';

  const args = [
    exePath,
    '--set-icon', ICON,
    '--set-file-version', dotted,
    '--set-product-version', dotted,
    '--set-version-string', 'FileDescription', 'EasyRead 阅读器',
    '--set-version-string', 'ProductName', 'EasyRead',
    '--set-version-string', 'CompanyName', 'EasyRead',
    '--set-version-string', 'LegalCopyright', 'EasyRead',
    '--set-version-string', 'InternalName', 'EasyRead',
    '--set-version-string', 'OriginalFilename', path.basename(exePath),
  ];

  execFileSync(tool, args, { stdio: 'pipe', timeout: 120000 });
  return true;
}

module.exports = { stampExecutable };

if (require.main === module) {
  const target = process.argv[2];
  if (!target) {
    console.error('usage: node tools/stamp-exe.js <path-to-exe>');
    process.exit(1);
  }
  const ok = stampExecutable(path.resolve(target));
  console.log(ok ? 'stamped ' + target : 'skipped ' + target);
}

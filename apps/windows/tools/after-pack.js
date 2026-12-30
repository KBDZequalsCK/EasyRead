'use strict';

/**
 * electron-builder afterPack hook: stamp the icon and version info into the
 * packaged EasyRead.exe.
 *
 * This runs inside the build, right after the app is copied into appOutDir and
 * before the installer is produced, so the NSIS package always contains a
 * branded executable. electron-builder's own resource editing is disabled in
 * package.json because it depends on the winCodeSign bundle, which cannot be
 * extracted without symlink privileges.
 */

const path = require('path');
const { stampExecutable } = require('./stamp-exe');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exe = path.join(context.appOutDir, 'EasyRead.exe');
  try {
    const ok = stampExecutable(exe, { version: context.packager.appInfo.version });
    console.log('  • stamped EasyRead.exe' + (ok ? '' : ' (skipped)'));
  } catch (error) {
    console.warn('  • could not stamp EasyRead.exe: ' + error.message);
  }
};

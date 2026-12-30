'use strict';

/**
 * Builds the NSIS installer.
 *
 * The icon is written into EasyRead.exe by the `afterPack` hook
 * (tools/after-pack.js), so a single electron-builder pass is enough.
 *
 * The build happens in a fresh temporary directory: electron-builder has to
 * empty appOutDir before unpacking Electron, and a directory whose app.asar is
 * already memory-mapped (by a previously launched build) cannot be cleaned.
 * Starting from a new path sidesteps that entirely.
 *
 * Run: node tools/build-installer.js
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUTPUTS = path.join(ROOT, 'outputs');

function main() {
  fs.mkdirSync(OUTPUTS, { recursive: true });
  const stage = path.join(os.tmpdir(), 'easyread-build-' + Date.now());

  console.log('▶ building the installer (staging in ' + stage + ')');
  const cli = path.join(ROOT, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js');
  try {
    execFileSync(process.execPath, [
      cli,
      '--win',
      'nsis',
      '--x64',
      // electron-builder implicitly publishes when HEAD carries a tag, which
      // then fails with "GitHub Personal Access Token is not set". Producing the
      // file locally is the whole job here; pushing it anywhere is not.
      '--publish',
      'never',
      '-c.directories.output=' + stage,
    ], {
      cwd: ROOT,
      stdio: 'inherit',
      env: Object.assign({}, process.env, {
        ELECTRON_BUILDER_BINARIES_MIRROR:
          process.env.ELECTRON_BUILDER_BINARIES_MIRROR ||
          'https://npmmirror.com/mirrors/electron-builder-binaries/',
      }),
    });
  } catch (error) {
    console.error('\nthe build failed');
    process.exit(1);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const name = 'EasyRead-' + manifest.version + '-Setup.exe';
  const built = path.join(stage, name);
  if (!fs.existsSync(built)) {
    console.error('expected ' + built);
    process.exit(1);
  }

  const target = path.join(OUTPUTS, name);
  fs.copyFileSync(built, target);
  const blockmap = built + '.blockmap';
  if (fs.existsSync(blockmap)) fs.copyFileSync(blockmap, target + '.blockmap');

  try {
    fs.rmSync(stage, { recursive: true, force: true });
  } catch {
    /* a mapped app.asar can keep the temp directory alive; the OS clears it */
  }

  const size = (fs.statSync(target).size / 1024 / 1024).toFixed(1);
  console.log('\ndone: outputs/' + name + ' (' + size + ' MB)');
}

main();

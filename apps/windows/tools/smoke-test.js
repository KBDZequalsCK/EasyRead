'use strict';

/**
 * Launches the real Electron app with `--smoke-test` (isolated temporary
 * userData/APPDATA, hidden window) and requires exit code 0 plus the
 * EASYREAD_SMOKE_OK marker. Works against a packaged binary via `--exe=<path>`.
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

function electronBinary() {
  const arg = process.argv.find((item) => item.startsWith('--exe='));
  if (arg) return path.resolve(arg.slice('--exe='.length));
  const value = require('electron');
  if (typeof value !== 'string' || !fs.existsSync(value)) {
    throw new Error('Electron binary is not available; run npm install first');
  }
  return value;
}

function runSmoke() {
  const binary = electronBinary();
  const packaged = process.argv.some((item) => item.startsWith('--exe='));
  const args = packaged ? ['--smoke-test'] : ['--disable-gpu', '.', '--smoke-test'];
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_NO_ATTACH_CONSOLE;
  delete env.EASYREAD_DEV;

  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
      reject(new Error(`smoke test timed out after 60s\nstdout:\n${stdout}\nstderr:\n${stderr}`));
    }, 60000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0 && stdout.includes('EASYREAD_SMOKE_OK')) {
        resolve({ stdout, stderr });
      } else {
        reject(
          new Error(
            `smoke test failed (code=${code}, signal=${signal})\nstdout:\n${stdout}\nstderr:\n${stderr}`
          )
        );
      }
    });
  });
}

if (require.main === module) {
  runSmoke()
    .then(({ stdout }) => {
      for (const line of stdout.split(/\r?\n/)) {
        if (line.includes('EASYREAD_SMOKE_OK') || line.includes('[smoke-test]')) console.log(line);
      }
      console.log('smoke test OK');
    })
    .catch((error) => {
      console.error(error && error.stack ? error.stack : error);
      process.exit(1);
    });
}

module.exports = { runSmoke };

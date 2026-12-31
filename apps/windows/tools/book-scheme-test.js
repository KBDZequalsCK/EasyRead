'use strict';

/**
 * Spawns a hidden Electron app using production easyread / easyread-book
 * protocol handlers, sandboxed preload, guards and real src/index.html scripts,
 * and runs cross-origin reader checks (see book-scheme-harness.js).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const HARNESS = path.join(__dirname, 'book-scheme-harness.js');

function electronBinary() {
  const value = require('electron');
  if (typeof value !== 'string' || !fs.existsSync(value)) {
    throw new Error('Electron binary not found');
  }
  return value;
}

async function main() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-book-e2e-'));
  const env = Object.assign({}, process.env, {
    EASYREAD_E2E_ROOT: ROOT,
    EASYREAD_E2E_WORK: work,
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_NO_ATTACH_CONSOLE;

  try {
    const { code, stdout, stderr } = await new Promise((resolve, reject) => {
      const child = spawn(electronBinary(), [HARNESS], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdoutBuf = '';
      let stderrBuf = '';
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        try { child.kill('SIGKILL'); } catch {}
        reject(new Error(`book-scheme harness timed out\nstdout:\n${stdoutBuf}\nstderr:\n${stderrBuf}`));
      }, 150000);

      child.stdout.on('data', (chunk) => { stdoutBuf += chunk.toString('utf8'); });
      child.stderr.on('data', (chunk) => { stderrBuf += chunk.toString('utf8'); });
      child.on('error', (error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(error);
      });
      child.on('close', (exitCode, signal) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ code: exitCode, signal, stdout: stdoutBuf, stderr: stderrBuf });
      });
    });

    const markerLine = stdout.split(/\r?\n/).find((line) => line.startsWith('BOOK_E2E_JSON '));
    if (!markerLine) {
      throw new Error(`harness produced no result marker (exit ${code}, signal ${signal || ''})\nstdout:\n${stdout}\nstderr:\n${stderr}`);
    }
    const result = JSON.parse(markerLine.slice('BOOK_E2E_JSON '.length));
    if (result.fatal) console.error('fatal: ' + result.fatal);
    for (const item of result.checks || []) {
      console.log(`${item.ok ? '  ✓' : '  ✗'} ${item.name}${!item.ok && item.detail ? '  → ' + item.detail : ''}`);
    }
    if (result.consoleLines && result.consoleLines.length) {
      console.log('\nrenderer console tail:\n' + result.consoleLines.join('\n'));
    }
    if (code !== 0 || stderr.trim()) {
      const meaningfulStderr = stderr.split(/\r?\n/).filter((line) => line.trim() && !/Electron Security Warning|This warning will not show up/i.test(line));
      if (meaningfulStderr.length) console.log('\nelectron stderr:\n' + meaningfulStderr.slice(0, 30).join('\n'));
    }
    if (code !== 0 || !result.ok) {
      process.exitCode = 1;
      return;
    }
    console.log(`\n✓ book scheme cross-origin integration OK (${result.checks.length} checks)`);
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch {}
  }
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});

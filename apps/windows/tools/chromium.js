'use strict';

/**
 * One browser, two engines.
 *
 * Every regression test here loads a local page and reads the finished DOM (or
 * a screenshot). Headless Edge used to do that in one call, but on this machine
 * `msedge.exe --dump-dom` now exits 0 with empty stdout, which turned every
 * DOM-based test into "no results". Electron is already a dependency, is the
 * same Chromium the app ships, and can wait for the exact result node — so it
 * is the default. Set EASYREAD_BROWSER=edge to use Edge first.
 *
 * Two environment quirks are handled here rather than in every test:
 *  - ELECTRON_RUN_AS_NODE is inherited from Electron-based IDEs; with it set,
 *    electron.exe behaves like node and has no `app` / `BrowserWindow`.
 *  - an already-sandboxed parent cannot start Chromium renderers, so the shim
 *    needs --no-sandbox, and local loads must bypass any proxy.
 */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const SHIM = path.join(__dirname, 'dom-shim.js');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ELECTRON = (() => {
  try {
    // Required from node, `electron` resolves to the executable path.
    const value = require('electron');
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
})();

function run(command, args, timeout, env) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { maxBuffer: 48 * 1024 * 1024, timeout, env: env || process.env },
      (error, stdout, stderr) => {
        resolve({ error, stdout: stdout || '', stderr: stderr || '' });
      }
    );
  });
}

function edgeAvailable() {
  try {
    return fs.existsSync(EDGE);
  } catch {
    return false;
  }
}

function edgeFirst() {
  return process.env.EASYREAD_BROWSER === 'edge' && edgeAvailable();
}

function electronAvailable() {
  return !!ELECTRON && fs.existsSync(SHIM);
}

function electronEnv() {
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_NO_ATTACH_CONSOLE;
  return env;
}

function looksLikeHtml(text) {
  return typeof text === 'string' && text.length > 0 && /<html[\s>]/i.test(text);
}

function logDebug(result) {
  if (process.env.EASYREAD_DEBUG && result && result.stderr) {
    console.error(result.stderr.slice(0, 4000));
  }
}

function edgeArgs(url, width, height, virtualTime, extra) {
  return [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--hide-scrollbars',
    `--window-size=${width},${height}`,
    '--virtual-time-budget=' + virtualTime,
    ...extra,
    url,
  ];
}

function shimArgs(url, width, height, timeout, extra) {
  const args = [
    SHIM,
    '--url=' + url,
    '--width=' + width,
    '--height=' + height,
    '--timeout=' + timeout,
  ];
  return args.concat(extra);
}

/**
 * Return the DOM of `url` once `waitFor` (a CSS selector) exists, or once
 * `waitForText` has non-empty text. Resolves to a string; throws on failure.
 */
async function dumpDom(url, options = {}) {
  const width = options.width || 1280;
  const height = options.height || 900;
  const timeout = options.timeout || 30000;
  const virtualTime = options.virtualTime || 9000;
  const extra = [];
  if (options.waitFor) extra.push('--wait=' + options.waitFor);
  if (options.waitForText) extra.push('--text=' + options.waitForText);

  let lastError = '';

  if (edgeFirst()) {
    const result = await run(
      EDGE,
      edgeArgs(url, width, height, virtualTime, ['--dump-dom']),
      timeout + 60000
    );
    logDebug(result);
    if (looksLikeHtml(result.stdout)) return result.stdout;
    lastError = 'Edge returned no DOM';
  }

  if (electronAvailable()) {
    const result = await run(ELECTRON, shimArgs(url, width, height, timeout, extra), timeout + 60000, electronEnv());
    logDebug(result);
    if (looksLikeHtml(result.stdout)) return result.stdout;
    lastError =
      'the page produced no DOM' +
      (result.stderr ? '：' + result.stderr.slice(0, 500) : '') +
      (result.error ? '（' + result.error.message + '）' : '');
  }

  throw new Error(lastError || 'no browser available: run npm install to get Electron');
}

/** Write a PNG of `url` to `outPath`. Resolves to the engine that did it. */
async function screenshot(url, outPath, options = {}) {
  const width = options.width || 1280;
  const height = options.height || 900;
  const timeout = options.timeout || 30000;
  const virtualTime = options.virtualTime || 4000;

  if (edgeFirst()) {
    try {
      fs.unlinkSync(outPath);
    } catch {
      /* not there yet */
    }
    await run(EDGE, edgeArgs(url, width, height, virtualTime, ['--screenshot=' + outPath]), timeout + 60000);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1024) return 'edge';
  }

  if (!electronAvailable()) throw new Error('no browser available for a screenshot');
  const result = await run(
    ELECTRON,
    shimArgs(url, width, height, timeout, ['--png=' + outPath]),
    timeout + 60000,
    electronEnv()
  );
  logDebug(result);
  if (!fs.existsSync(outPath)) {
    throw new Error('the screenshot was not written' + (result.stderr ? '：' + result.stderr.slice(0, 400) : ''));
  }
  return 'electron';
}

module.exports = { dumpDom, screenshot, EDGE, ELECTRON };

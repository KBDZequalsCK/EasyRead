'use strict';

/**
 * Loads a URL in a hidden window and hands the finished DOM back to the caller.
 *
 * The regression tests used to drive headless Edge with `--dump-dom`. Edge on
 * this machine started exiting with empty stdout, which turned every DOM-based
 * test into "no results". Electron is already a dependency and is the same
 * Chromium the app ships, so it makes a more faithful and more reliable shim.
 *
 * Run: electron tools/dom-shim.js --url=<url> [--wait=<selector>] [--png=<file>]
 */

const fs = require('fs');
const { app, BrowserWindow } = require('electron');

const argv = process.argv.slice(2);

function arg(name, fallback) {
  const prefix = `--${name}=`;
  for (const item of argv) {
    if (item.startsWith(prefix)) return item.slice(prefix.length);
  }
  return fallback;
}

const url = arg('url', '');
const waitFor = arg('wait', '');
const waitText = arg('text', '');
const pngPath = arg('png', '');
const width = Number(arg('width', '1280')) || 1280;
const height = Number(arg('height', '900')) || 900;
const timeout = Number(arg('timeout', '20000')) || 20000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
// Renderers cannot start when this process is already inside another sandbox
// (an IDE's, for instance) and every load fails with ERR_FAILED. The shim only
// opens pages we serve ourselves, so the extra Chromium sandbox buys nothing.
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('hide-scrollbars');
// The shim only ever loads pages served from 127.0.0.1; a system or env proxy
// would turn those into ERR_FAILED.
app.commandLine.appendSwitch('no-proxy-server');
// The shim is not the app: keep it out of the user's single-instance world.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

app.on('window-all-closed', () => {});

app.whenReady().then(async () => {
  if (!url) {
    console.error('dom-shim: --url is required');
    app.exit(2);
    return;
  }

  const win = new BrowserWindow({
    show: false,
    useContentSize: true,
    width,
    height,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
      offscreen: false,
    },
  });
  win.setContentSize(width, height);
  if (process.env.EASYREAD_DEBUG) {
    win.webContents.on('console-message', (_event, level, message, line, source) => {
      console.error(`[page:${level}] ${message} (${source}:${line})`);
    });
  }
  try {
    await win.webContents.session.setProxy({ mode: 'direct' });
  } catch {
    /* older builds: the switch above already covers it */
  }

  let status = 0;
  try {
    await win.loadURL(url);
    const deadline = Date.now() + timeout;
    const selector = waitFor || waitText;
    if (selector) {
      // `text` waits for content, not just the node: tools that render into a
      // pre-existing <pre> would otherwise be read before they wrote anything.
      const expression = waitText
        ? `(function () { var n = document.querySelector(${JSON.stringify(selector)}); return !!(n && n.textContent.trim()); })()`
        : `!!document.querySelector(${JSON.stringify(selector)})`;
      let found = false;
      while (Date.now() < deadline) {
        found = await win.webContents.executeJavaScript(expression);
        if (found) break;
        await sleep(80);
      }
      if (!found) status = 3;
    } else {
      // Let layout and the first paint settle.
      await sleep(400);
    }

    if (pngPath) {
      // Screenshots should show the whole page, not just the first viewport:
      // the icon contact sheet is taller than the window it was tuned for.
      const pageHeight = await win.webContents.executeJavaScript(
        'Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)'
      );
      if (Number(pageHeight) > height) {
        win.setContentSize(width, Math.min(Number(pageHeight) + 8, 8000));
        await sleep(300);
      }
      const image = await win.webContents.capturePage();
      fs.writeFileSync(pngPath, image.toPNG());
    }
    const html = await win.webContents.executeJavaScript('document.documentElement.outerHTML');
    process.stdout.write(String(html || ''));
  } catch (error) {
    console.error('dom-shim: ' + (error && error.message ? error.message : error));
    status = 1;
  }
  win.destroy();
  app.exit(status);
});

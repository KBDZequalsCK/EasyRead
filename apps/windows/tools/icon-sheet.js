'use strict';

/**
 * Renders a contact sheet of every icon size on light and dark backgrounds,
 * so the small-size treatment can be judged the way Windows actually shows it.
 *
 * Run: node tools/icon-sheet.js
 */

const fs = require('fs');
const path = require('path');
const { screenshot } = require('./chromium');

const ROOT = path.join(__dirname, '..');
const WORK = path.join(ROOT, 'work');

function icoEntries() {
  const buffer = fs.readFileSync(path.join(ROOT, 'assets', 'icon.ico'));
  const count = buffer.readUInt16LE(4);
  const entries = [];
  for (let index = 0; index < count; index++) {
    const offset = 6 + index * 16;
    const size = buffer[offset] || 256;
    const length = buffer.readUInt32LE(offset + 8);
    const start = buffer.readUInt32LE(offset + 12);
    entries.push({
      size,
      dataUrl: 'data:image/png;base64,' + buffer.subarray(start, start + length).toString('base64'),
    });
  }
  return entries.sort((a, b) => a.size - b.size);
}

const entries = icoEntries();

function strip(background, label, scale) {
  const cells = entries
    .map(
      (entry) => `<div class="cell">
        <div class="art" style="width:${entry.size * scale}px;height:${entry.size * scale}px">
          <img src="${entry.dataUrl}" width="${entry.size * scale}" height="${entry.size * scale}" alt="">
        </div>
        <div class="label">${entry.size}px</div>
      </div>`
    )
    .join('');
  return `<section style="background:${background}">
    <h2 style="color:${background === '#1b1c1a' ? '#e7e4dc' : '#333'}">${label}</h2>
    <div class="row">${cells}</div>
  </section>`;
}

const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  body { margin: 0; font-family: 'Segoe UI', 'Microsoft YaHei', sans-serif; background: #fff; }
  section { padding: 22px 26px 18px; }
  h2 { font-size: 13px; font-weight: 600; margin: 0 0 14px; }
  .row { display: flex; align-items: flex-end; gap: 26px; }
  .cell { display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .art { display: flex; align-items: center; justify-content: center; }
  .art img { image-rendering: auto; }
  .label { font-size: 11px; opacity: .55; }
</style></head>
<body>
${strip('#ffffff', '浅色背景', 1)}
${strip('#f3f3f3', '面板 / 浅灰', 1)}
${strip('#1b1c1a', '深色任务栏', 1)}
${strip('#202020', '深色任务栏（放大 2×）', 2)}
</body></html>`;

fs.mkdirSync(WORK, { recursive: true });
const pagePath = path.join(WORK, 'icon-sheet.html');
fs.writeFileSync(pagePath, html, 'utf8');

const output = path.join(WORK, 'icon-sheet.png');
screenshot('file:///' + pagePath.replace(/\\/g, '/'), output, { width: 1500, height: 1200, timeout: 15000 })
  .then(() => console.log('wrote work/icon-sheet.png'))
  .catch((error) => console.error('could not render the sheet: ' + error.message));

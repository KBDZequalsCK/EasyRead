'use strict';

/** Extracts every PNG stored in assets/icon.ico so the small sizes can be inspected. */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const buffer = fs.readFileSync(path.join(ROOT, 'assets', 'icon.ico'));
const count = buffer.readUInt16LE(4);
const work = path.join(ROOT, 'work');
fs.mkdirSync(work, { recursive: true });

for (let index = 0; index < count; index++) {
  const entry = 6 + index * 16;
  const width = buffer[entry] || 256;
  const size = buffer.readUInt32LE(entry + 8);
  const offset = buffer.readUInt32LE(entry + 12);
  const png = buffer.subarray(offset, offset + size);
  const target = path.join(work, 'ico-' + width + '.png');
  fs.writeFileSync(target, png);
  console.log(width + 'px → ' + target + ' (' + size + ' bytes)');
}

'use strict';

/**
 * Dumps the PNG-compressed icons embedded in a Windows executable.
 *
 * Explorer renders the icon stored in the PE resource section, so pulling those
 * PNG payloads back out is the only reliable way to check what a build will
 * actually show — without opening Explorer.
 *
 * Usage: node tools/extract-exe-icon.js <path-to-exe> [out-dir]
 */

const fs = require('fs');
const path = require('path');

const exePath = process.argv[2];
const outDir = process.argv[3] || path.join(__dirname, '..', 'work', 'exe-icons');

if (!exePath) {
  console.error('usage: node tools/extract-exe-icon.js <path-to-exe> [out-dir]');
  process.exit(1);
}

const buffer = fs.readFileSync(exePath);
const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const endSignature = Buffer.from('IEND');

fs.mkdirSync(outDir, { recursive: true });

let index = 0;
let offset = 0;
const written = [];
while ((offset = buffer.indexOf(signature, offset)) !== -1) {
  const end = buffer.indexOf(endSignature, offset);
  if (end < 0) break;
  // PNG ends with IEND + 4-byte CRC.
  const length = end + 4 + 4 - offset;
  const png = buffer.subarray(offset, offset + length);
  // A real PNG chunk must fit inside the file and be a sane size.
  if (length > 64 && length < 8 * 1024 * 1024) {
    const width = png.length >= 24 ? png.readUInt32BE(16) : 0;
    const height = png.length >= 24 ? png.readUInt32BE(20) : 0;
    const name = 'icon-' + String(++index).padStart(2, '0') + '-' + width + 'x' + height + '.png';
    const target = path.join(outDir, name);
    fs.writeFileSync(target, png);
    written.push({ name, width, height, bytes: png.length });
  }
  offset += length;
}

if (!written.length) {
  console.log('no PNG icons found in ' + exePath);
  process.exit(1);
}

for (const item of written) {
  console.log('  ' + item.name + '  ' + item.width + 'x' + item.height + '  ' + item.bytes + ' bytes');
}
const largest = written.slice().sort((a, b) => b.width * b.height - a.width * a.height)[0];
console.log('\nlargest: ' + path.join(outDir, largest.name));

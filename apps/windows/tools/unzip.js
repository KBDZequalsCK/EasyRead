'use strict';

/**
 * Tiny ZIP extractor used to install the Electron runtime from a mirror.
 * Usage: node tools/unzip.js <archive.zip> <destination>
 */

const fs = require('fs');
const path = require('path');
const yauzl = require('yauzl');

const archive = process.argv[2];
const destination = process.argv[3];

if (!archive || !destination) {
  console.error('usage: node tools/unzip.js <archive.zip> <destination>');
  process.exit(1);
}

fs.mkdirSync(destination, { recursive: true });

let count = 0;

yauzl.open(archive, { lazyEntries: true }, (error, zip) => {
  if (error) {
    console.error(error);
    process.exit(1);
  }

  zip.on('entry', (entry) => {
    const target = path.join(destination, entry.fileName);
    if (!path.resolve(target).startsWith(path.resolve(destination))) {
      zip.readEntry();
      return;
    }
    if (entry.fileName.endsWith('/')) {
      fs.mkdirSync(target, { recursive: true });
      zip.readEntry();
      return;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    zip.openReadStream(entry, (streamError, stream) => {
      if (streamError) {
        console.error(streamError);
        process.exit(1);
      }
      const out = fs.createWriteStream(target);
      stream.pipe(out);
      out.on('finish', () => {
        count++;
        zip.readEntry();
      });
      out.on('error', (writeError) => {
        console.error(writeError);
        process.exit(1);
      });
    });
  });

  zip.on('end', () => {
    console.log('extracted ' + count + ' files to ' + destination);
  });

  zip.on('error', (zipError) => {
    console.error(zipError);
    process.exit(1);
  });

  zip.readEntry();
});

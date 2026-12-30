'use strict';

/**
 * Builds assets/icon.png and assets/icon.ico from assets/icon-source.png.
 *
 * The source is the macOS app icon (Resources/AppIcon.png, 1024×1024), so the
 * Windows build carries exactly the same mark as the GitHub release. A single
 * headless Chromium pass trims the transparent margin, downsamples to every
 * Windows size with canvas smoothing, and packs the ICO — no image library.
 *
 * Run: node tools/make-icon.js
 */

const fs = require('fs');
const path = require('path');
const { dumpDom } = require('./chromium');

const ROOT = path.join(__dirname, '..');
const ASSETS = path.join(ROOT, 'assets');
const WORK = path.join(ROOT, 'work');
const SOURCE = path.join(ASSETS, 'icon-source.png');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const CANVAS = 1024;
/** Share of the canvas kept as breathing room around the artwork. */
const PADDING = 0.05;

function pageHtml(sourceBase64) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}</style></head>
<body>
<pre id="out">rendering</pre>
<script>
(function () {
  var dataUrl = 'data:image/png;base64,${sourceBase64}';
  var sizes = ${JSON.stringify(SIZES)};
  var canvasSize = ${CANVAS};
  var padding = ${PADDING};

  var image = new Image();
  image.onload = function () {
    // 1. Paint the source once to find its opaque bounding box.
    var probe = document.createElement('canvas');
    probe.width = image.width;
    probe.height = image.height;
    var probeContext = probe.getContext('2d');
    probeContext.drawImage(image, 0, 0);
    var pixels = probeContext.getImageData(0, 0, probe.width, probe.height).data;

    var minX = probe.width;
    var minY = probe.height;
    var maxX = -1;
    var maxY = -1;
    for (var y = 0; y < probe.height; y++) {
      for (var x = 0; x < probe.width; x++) {
        if (pixels[(y * probe.width + x) * 4 + 3] > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) { minX = 0; minY = 0; maxX = probe.width - 1; maxY = probe.height - 1; }

    // 2. Fit that bounding box into the canvas with a small, even margin.
    var boxWidth = maxX - minX + 1;
    var boxHeight = maxY - minY + 1;
    var inner = canvasSize * (1 - padding * 2);
    var scale = Math.min(inner / boxWidth, inner / boxHeight);
    var drawWidth = boxWidth * scale;
    var drawHeight = boxHeight * scale;

    var base = document.createElement('canvas');
    base.width = canvasSize;
    base.height = canvasSize;
    var baseContext = base.getContext('2d');
    baseContext.imageSmoothingEnabled = true;
    baseContext.imageSmoothingQuality = 'high';
    baseContext.drawImage(
      image,
      minX, minY, boxWidth, boxHeight,
      (canvasSize - drawWidth) / 2, (canvasSize - drawHeight) / 2, drawWidth, drawHeight
    );

    // 3. Build an ink-only copy of the mark. Dropping the drop shadow and the
    //    paper tint leaves just the book's lines, which survives being scaled
    //    down to a handful of pixels far better than the shaded artwork.
    var ink = document.createElement('canvas');
    ink.width = canvasSize;
    ink.height = canvasSize;
    var inkContext = ink.getContext('2d');
    inkContext.drawImage(base, 0, 0);
    var inkImage = inkContext.getImageData(0, 0, canvasSize, canvasSize);
    var inkData = inkImage.data;
    var inkMinX = canvasSize;
    var inkMinY = canvasSize;
    var inkMaxX = -1;
    var inkMaxY = -1;
    for (var py = 0; py < canvasSize; py++) {
      for (var px = 0; px < canvasSize; px++) {
        var offset = (py * canvasSize + px) * 4;
        if (inkData[offset + 3] < 40) {
          inkData[offset + 3] = 0;
          continue;
        }
        var luminance =
          (0.299 * inkData[offset] + 0.587 * inkData[offset + 1] + 0.114 * inkData[offset + 2]) / 255;
        if (luminance > 0.5) {
          inkData[offset + 3] = 0;
          continue;
        }
        inkData[offset] = 0;
        inkData[offset + 1] = 0;
        inkData[offset + 2] = 0;
        inkData[offset + 3] = 255;
        if (px < inkMinX) inkMinX = px;
        if (px > inkMaxX) inkMaxX = px;
        if (py < inkMinY) inkMinY = py;
        if (py > inkMaxY) inkMaxY = py;
      }
    }
    inkContext.putImageData(inkImage, 0, 0);
    if (inkMaxX < 0) {
      inkMinX = 0;
      inkMinY = 0;
      inkMaxX = canvasSize - 1;
      inkMaxY = canvasSize - 1;
    }
    var inkBoxW = inkMaxX - inkMinX + 1;
    var inkBoxH = inkMaxY - inkMinY + 1;

    /** Max-filter + threshold: makes one-pixel strokes solid at tiny sizes. */
    function solidify(canvas, dilate) {
      var size = canvas.width;
      var context = canvas.getContext('2d');
      var source = context.getImageData(0, 0, size, size);
      var target = context.createImageData(size, size);
      var alphaAt = function (x, y) {
        if (x < 0 || y < 0 || x >= size || y >= size) return 0;
        return source.data[(y * size + x) * 4 + 3];
      };
      for (var y = 0; y < size; y++) {
        for (var x = 0; x < size; x++) {
          var best = alphaAt(x, y);
          if (dilate) {
            for (var dy = -1; dy <= 1; dy++) {
              for (var dx = -1; dx <= 1; dx++) {
                var value = alphaAt(x + dx, y + dy);
                if (value > best) best = value;
              }
            }
          }
          var index = (y * size + x) * 4;
          // A 20 px stroke in the source lands on ~0.3 px here, so keep
          // anything with real coverage; dropping it would erase the lines.
          var on = best >= 48;
          target.data[index] = 0;
          target.data[index + 1] = 0;
          target.data[index + 2] = 0;
          target.data[index + 3] = on ? 255 : 0;
        }
      }
      context.putImageData(target, 0, 0);
    }

    // 4. Downsample to every icon size.
    var lines = [];
    for (var i = 0; i < sizes.length; i++) {
      var size = sizes[i];
      var canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      var context = canvas.getContext('2d');
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';

      if (size <= 20) {
        // Tiny sizes get the solid-symbol treatment: white rounded square plus
        // the ink silhouette, thickened so it survives at 16 px.
        var radius = Math.max(3, size * 0.22);
        context.beginPath();
        context.moveTo(radius, 0.5);
        context.lineTo(size - radius, 0.5);
        context.quadraticCurveTo(size - 0.5, 0.5, size - 0.5, radius);
        context.lineTo(size - 0.5, size - radius);
        context.quadraticCurveTo(size - 0.5, size - 0.5, size - radius, size - 0.5);
        context.lineTo(radius, size - 0.5);
        context.quadraticCurveTo(0.5, size - 0.5, 0.5, size - radius);
        context.lineTo(0.5, radius);
        context.quadraticCurveTo(0.5, 0.5, radius, 0.5);
        context.closePath();
        context.fillStyle = '#ffffff';
        context.fill();
        context.strokeStyle = 'rgba(0,0,0,0.12)';
        context.lineWidth = 1;
        context.stroke();

        var inner = size * 0.78;
        var fit = Math.min(inner / inkBoxW, inner / inkBoxH);
        var markWidth = inkBoxW * fit;
        var markHeight = inkBoxH * fit;
        var mark = document.createElement('canvas');
        mark.width = size;
        mark.height = size;
        var markContext = mark.getContext('2d');
        markContext.imageSmoothingEnabled = true;
        markContext.imageSmoothingQuality = 'high';
        markContext.drawImage(
          ink,
          inkMinX, inkMinY, inkBoxW, inkBoxH,
          (size - markWidth) / 2, (size - markHeight) / 2, markWidth, markHeight
        );
        solidify(mark, false);
        context.drawImage(mark, 0, 0);
      } else if (size <= 32) {
        // Mid sizes keep the shaded artwork, thickened a touch.
        var overscan = 1.06;
        var drawn = size * overscan;
        var offset = (size - drawn) / 2;
        var step = 0.7;
        var shifts = [
          [0, 0],
          [step, 0],
          [-step, 0],
          [0, step],
          [0, -step],
        ];
        for (var s = 0; s < shifts.length; s++) {
          context.drawImage(base, offset + shifts[s][0], offset + shifts[s][1], drawn, drawn);
        }
      } else {
        context.drawImage(base, 0, 0, size, size);
      }
      lines.push(size + ':' + canvas.toDataURL('image/png').split(',')[1]);
    }
    document.getElementById('out').textContent =
      '===ICONS===\\n' + lines.join('\\n') + '\\n===ENDICONS===';
  };
  image.onerror = function () {
    document.getElementById('out').textContent = '===ICONS===\\nERROR\\n===ENDICONS===';
  };
  image.src = dataUrl;
})();
</script>
</body></html>`;
}

function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  const entries = [];
  let offset = 6 + images.length * 16;
  for (const image of images) {
    const entry = Buffer.alloc(16);
    entry[0] = image.size >= 256 ? 0 : image.size;
    entry[1] = image.size >= 256 ? 0 : image.size;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(image.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += image.png.length;
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)]);
}

function dump(url) {
  return dumpDom(url, { width: 900, height: 700, waitForText: '#out', timeout: 20000 }).catch(() => '');
}

async function main() {
  if (!fs.existsSync(SOURCE)) {
    console.error('missing assets/icon-source.png');
    process.exit(1);
  }
  fs.mkdirSync(WORK, { recursive: true });

  const base64 = fs.readFileSync(SOURCE).toString('base64');
  const pagePath = path.join(WORK, 'icon.html');
  fs.writeFileSync(pagePath, pageHtml(base64), 'utf8');

  const dom = await dump('file:///' + pagePath.replace(/\\/g, '/'));
  const start = dom.indexOf('===ICONS===');
  const end = dom.indexOf('===ENDICONS===', start);
  if (start < 0 || end < 0) {
    console.error('could not read the rendered icons');
    process.exit(1);
  }

  const images = [];
  for (const line of dom.slice(start + 11, end).split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === 'ERROR') continue;
    const separator = trimmed.indexOf(':');
    if (separator < 0) continue;
    const size = Number(trimmed.slice(0, separator));
    const png = Buffer.from(trimmed.slice(separator + 1), 'base64');
    if (!size || png.length < 40) continue;
    images.push({ size, png });
    console.log('  ' + size + 'px → ' + png.length + ' bytes');
    if (size === 256) fs.writeFileSync(path.join(ASSETS, 'icon.png'), png);
  }

  if (!images.length) {
    console.error('no icons rendered');
    process.exit(1);
  }

  images.sort((a, b) => a.size - b.size);
  fs.writeFileSync(path.join(ASSETS, 'icon.ico'), buildIco(images));
  console.log('wrote assets/icon.png and assets/icon.ico');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

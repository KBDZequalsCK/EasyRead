import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';

import {
  ByteBuffer, JsonCodec, RenderedBook, SyncRules, TextCodec, XmlLite, ZipArchive,
  deletionPath, inflateRaw, renderTXT, resolvePath,
} from 'easyread_core';
import canonicalVectors from '../../spec/fixtures/canonical-payload.json' with { type: 'json' };

// ---------------------------------------------------------------- helpers

function concatBytes(parts) {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function u16(value) {
  return Uint8Array.of(value & 0xFF, (value >>> 8) & 0xFF);
}

function u32(value) {
  return Uint8Array.of(
    value & 0xFF, (value >>> 8) & 0xFF, (value >>> 16) & 0xFF, (value >>> 24) & 0xFF
  );
}

function textBytes(text) {
  return new TextEncoder().encode(text);
}

/**
 * Minimal ZIP writer with optional corrupt-field overrides so tests can craft
 * lying headers and out-of-range offsets deterministically.
 */
function buildZip(entries, tweaks = {}) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  let cdSize = 0;

  for (const entry of entries) {
    const data = entry.data;
    const method = entry.method !== undefined ? entry.method : 8;
    const compressed = method === 8 ? deflateRawSync(data, { level: 6 }) : data;
    const nameBytes = textBytes(entry.name);
    const localExtra = entry.localExtra || new Uint8Array(0);
    const localHeaderOffset = tweaks.localHeaderOffset !== undefined
      ? tweaks.localHeaderOffset
      : offset;
    const compSize = entry.compressedSizeOverride !== undefined
      ? entry.compressedSizeOverride
      : compressed.length;
    const uncompSize = entry.declaredUncompressed !== undefined
      ? entry.declaredUncompressed
      : data.length;

    const localHeader = concatBytes([
      u32(0x04034B50), u16(20), u16(entry.flags || 0), u16(method), u16(0), u16(0),
      u32(0), u32(compSize), u32(uncompSize), u16(nameBytes.length), u16(localExtra.length),
    ]);
    const localRecord = concatBytes([localHeader, nameBytes, localExtra, compressed]);
    localParts.push(localRecord);

    const cdExtra = entry.cdExtra || new Uint8Array(0);
    const cdComment = entry.cdComment || new Uint8Array(0);
    const nameLengthField = tweaks.cdNameLengthOverride !== undefined
      ? tweaks.cdNameLengthOverride
      : nameBytes.length;
    const extraLengthField = tweaks.cdExtraLengthOverride !== undefined
      ? tweaks.cdExtraLengthOverride
      : cdExtra.length;
    const cdHeader = concatBytes([
      u32(0x02014B50), u16(20), u16(20), u16(entry.flags || 0), u16(method), u16(0), u16(0),
      u32(0), u32(compSize), u32(uncompSize),
      u16(nameLengthField), u16(extraLengthField), u16(cdComment.length),
      u16(0), u16(0), u32(0), u32(localHeaderOffset),
    ]);
    const cdRecord = concatBytes([cdHeader, nameBytes, cdExtra, cdComment]);
    centralParts.push(cdRecord);
    cdSize += cdRecord.length;
    offset += localRecord.length;
  }

  const localBytes = concatBytes(localParts);
  const cdBytes = concatBytes(centralParts);
  const count = tweaks.countOverride !== undefined ? tweaks.countOverride : entries.length;
  const cdOffset = tweaks.cdOffsetOverride !== undefined ? tweaks.cdOffsetOverride : localBytes.length;
  const cdSizeField = tweaks.cdSizeOverride !== undefined ? tweaks.cdSizeOverride : cdSize;
  const eocd = concatBytes([
    u32(0x06054B50),
    u16(tweaks.diskNumber !== undefined ? tweaks.diskNumber : 0),
    u16(tweaks.directoryDisk !== undefined ? tweaks.directoryDisk : 0),
    u16(tweaks.diskCount !== undefined ? tweaks.diskCount : count),
    u16(count),
    u32(cdSizeField),
    u32(cdOffset),
    u16(0),
  ]);
  return concatBytes([localBytes, cdBytes, eocd]);
}

function makePrng(seed) {
  let state = seed >>> 0;
  return (max) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % max;
  };
}

// ---------------------------------------------------------------- 1. ZIP / inflate

test('inflateRaw enforces maxOutputBytes before growing buffers across block types', () => {
  const repetitive = new Uint8Array(2 * 1024 * 1024).fill(0x61); // 2MB of 'a'
  const deflated = deflateRawSync(repetitive, { level: 9 });
  assert.ok(deflated.length < 10000, 'repetitive input compresses to a tiny payload');

  assert.throws(() => inflateRaw(deflated, 1024), /maxOutputBytes/i);
  assert.throws(() => inflateRaw(deflated, repetitive.length - 1), /maxOutputBytes/i);
  const exact = inflateRaw(deflated, repetitive.length);
  assert.equal(exact.length, repetitive.length);
  assert.equal(exact[0], 0x61);
  assert.equal(exact[exact.length - 1], 0x61);
  const defaultCap = inflateRaw(deflated);
  assert.equal(defaultCap.length, repetitive.length);

  // Stored DEFLATE blocks (blockType 0) must also respect the limit.
  const storedDeflate = deflateRawSync(repetitive.subarray(0, 100000), { level: 0 });
  assert.throws(() => inflateRaw(storedDeflate, 4096), /maxOutputBytes/i);
  assert.equal(inflateRaw(storedDeflate, 100000).length, 100000);

  assert.throws(() => inflateRaw(deflated, -1), /maxOutputBytes/);
  assert.throws(() => inflateRaw(deflated, NaN), /maxOutputBytes/);
});

test('ByteBuffer rejects negative and non-finite capacities', () => {
  assert.throws(() => new ByteBuffer(-5), /ByteBuffer/);
  assert.throws(() => new ByteBuffer(NaN), /ByteBuffer/);
  assert.throws(() => new ByteBuffer(16, -1), /ByteBuffer/);
});

test('ByteBuffer maxBytes boundary allows exact limit and rejects limit+1', () => {
  const buffer = new ByteBuffer(8, 32);
  buffer.pushBytes(new Uint8Array(32));
  assert.equal(buffer.size, 32);
  assert.throws(() => buffer.push(1), /ByteBuffer/);
  assert.throws(() => buffer.pushBytes(new Uint8Array(1)), /ByteBuffer/);
});

test('ZipArchive.readEntry requires strict declared-size equality when declared size > 0', () => {
  const content = textBytes('Hello EasyRead chapter content! '.repeat(50));

  // Declared smaller than real output (old code threw on `<`); now BOTH directions throw.
  const tooSmallDecl = buildZip([{
    name: 'small.xhtml', data: content, method: 8, declaredUncompressed: content.length - 10,
  }]);
  const zipSmall = ZipArchive.open(tooSmallDecl);
  assert.throws(() => zipSmall.readEntry(zipSmall.entries[0]), /ZIP 解压长度不一致/);

  // Declared larger than real output (old code silently accepted `>` mismatch!).
  const tooLargeDecl = buildZip([{
    name: 'large.xhtml', data: content, method: 8, declaredUncompressed: content.length + 500,
  }]);
  const zipLarge = ZipArchive.open(tooLargeDecl);
  assert.throws(() => zipLarge.readEntry(zipLarge.entries[0]), /ZIP 解压长度不一致/);

  // Exact declared size still works.
  const exactZip = ZipArchive.open(buildZip([{ name: 'ok.xhtml', data: content, method: 8 }]));
  assert.deepEqual(exactZip.readEntry(exactZip.entries[0]), content);

  // Declared 0 compatibility path keeps bytes and works under budget.
  const zeroDeclZip = ZipArchive.open(buildZip([{
    name: 'zero.xhtml', data: content, method: 8, declaredUncompressed: 0,
  }]));
  assert.deepEqual(zeroDeclZip.readEntry(zeroDeclZip.entries[0]), content);

  // Declared 0 compatibility path is still capped by maxOutputBytes / maxEntryBytes.
  const zeroCapped = ZipArchive.open(
    buildZip([{ name: 'zero.xhtml', data: content, method: 8, declaredUncompressed: 0 }]),
    128, // maxEntryBytes = 128 << content.length
    1024 * 1024
  );
  assert.throws(() => zeroCapped.readEntry(zeroCapped.entries[0]), /预算|maxOutputBytes|limit/i);
});

test('ZipArchive stored method checks size cap and declared equality with ZIP semantics', () => {
  const data = textBytes('stored-payload-0123456789');
  const storedOk = ZipArchive.open(buildZip([{ name: 's.bin', data, method: 0 }]));
  assert.deepEqual(storedOk.read(storedOk.entries[0].name), data);

  // Stored entries with non-zero declared size must match actual stored byte length.
  const storedLie = ZipArchive.open(buildZip([{
    name: 's.bin', data, method: 0, declaredUncompressed: data.length + 4,
  }]));
  assert.throws(() => storedLie.readEntry(storedLie.entries[0]), /ZIP 解压长度不一致/);

  // Stored with declared 0 falls back to actual payload.length, still budget-capped.
  const storedZero = ZipArchive.open(buildZip([{
    name: 's.bin', data, method: 0, declaredUncompressed: 0,
  }]));
  assert.deepEqual(storedZero.readEntry(storedZero.entries[0]), data);

  const storedCap = ZipArchive.open(
    buildZip([{ name: 's.bin', data, method: 0, declaredUncompressed: 0 }]),
    data.length - 1,
    1024
  );
  assert.throws(() => storedCap.readEntry(storedCap.entries[0]), /预算/);
});

test('ZipArchive pre-checks uncompressedSize before inflating and tracks cumulative budget', () => {
  // Pre-check: declared uncompressedSize > maxEntryBytes fails immediately even for corrupt deflate data.
  const bombData = new Uint8Array(512 * 1024).fill(0x5A);
  const entryBytes = 64 * 1024;
  const preCheckZip = ZipArchive.open(buildZip([
    { name: 'a.bin', data: bombData, method: 8 },
  ]), entryBytes, 10 * 1024 * 1024);
  assert.throws(() => preCheckZip.readEntry(preCheckZip.entries[0]), /预算/);

  // Cumulative budget: 3 entries of 100 bytes each, per-entry cap 200, total cap 250.
  const entryData = textBytes('0123456789'.repeat(10)); // 100 bytes, poorly compressed relative to 100 limit? deflate of 100 digits ~24 bytes -> fine.
  const multiZip = ZipArchive.open(buildZip([
    { name: '1.txt', data: entryData },
    { name: '2.txt', data: entryData },
    { name: '3.txt', data: entryData },
  ]), 200, 250);
  assert.equal(multiZip.readEntry(multiZip.entries[0]).length, 100);
  assert.equal(multiZip.readEntry(multiZip.entries[1]).length, 100);
  assert.throws(() => multiZip.readEntry(multiZip.entries[2]), /预算/);

  // open(data) single-argument call stays backward compatible.
  const defaultZip = ZipArchive.open(buildZip([{ name: 'plain.txt', data: textBytes('plain body text') }]));
  assert.equal(defaultZip.readText('plain.txt'), 'plain body text');
});

test('ZipArchive validates EOCD, central directory and local header bounds', () => {
  const entry = { name: 'chapter1.xhtml', data: textBytes('<p>hello chapter one</p>') };

  // Multi-disk EOCD rejected.
  assert.throws(() => ZipArchive.open(buildZip([entry], { diskNumber: 1 })), /分卷/);
  assert.throws(() => ZipArchive.open(buildZip([entry], { diskCount: 5 })), /分卷/);

  // entryCount larger than directory capacity / real entries rejected.
  assert.throws(() => ZipArchive.open(buildZip([entry], { countOverride: 50 })), /中央目录/);

  // directoryOffset / directorySize out of bounds rejected.
  assert.throws(() => ZipArchive.open(buildZip([entry], { cdOffsetOverride: 0x7FFFFF00 })), /中央目录/);
  assert.throws(() => ZipArchive.open(buildZip([entry], { cdSizeOverride: 0x7FFFFF00 })), /中央目录/);

  // nameLength / extraLength combination exceeding record bounds rejected.
  assert.throws(
    () => ZipArchive.open(buildZip([entry], { cdNameLengthOverride: 65000 })),
    /中央目录/
  );
  assert.throws(
    () => ZipArchive.open(buildZip([entry], { cdExtraLengthOverride: 65000 })),
    /中央目录/
  );

  // Broken central signature -> error rather than silent partial entries.
  const badSig = buildZip([entry]);
  const cdOffset = badSig.length - 22 - (46 + textBytes(entry.name).length);
  badSig[cdOffset] = 0x00;
  assert.throws(() => ZipArchive.open(badSig), /中央目录/);

  // Truncated file -> open throws cleanly.
  const full = buildZip([entry, { name: 'b.xhtml', data: textBytes('b chapter body text') }]);
  assert.throws(() => ZipArchive.open(full.subarray(0, full.length - 30)), /ZIP/);
  assert.throws(() => ZipArchive.open(new Uint8Array(10)), /ZIP/);

  // Local header corruption / local header offset out of bounds caught on readEntry.
  const good = buildZip([entry]);
  const localSigBad = good.slice();
  localSigBad[0] = 0x00;
  const zipLocalBad = ZipArchive.open(localSigBad);
  assert.throws(() => zipLocalBad.readEntry(zipLocalBad.entries[0]), /本地文件头/);

  const localOffsetOob = buildZip([entry], { localHeaderOffset: 5000 });
  assert.doesNotThrow(() => ZipArchive.open(localOffsetOob));
  const zipOob = ZipArchive.open(localOffsetOob);
  assert.throws(() => zipOob.readEntry(zipOob.entries[0]), /本地文件头|超出文件范围/);

  // Local nameLength + extraLength pushing dataStart past EOF caught on readEntry.
  const hugeLocalExtra = buildZip([entry]);
  // Find local header at 0; nameLength at 26, extraLength at 28 (little endian).
  hugeLocalExtra[28] = 0xFF;
  hugeLocalExtra[29] = 0x7F; // extraLength ~32767 while compressed payload is tiny -> dataEnd beyond file or budget
  const zipLocalExtra = ZipArchive.open(hugeLocalExtra);
  assert.throws(() => zipLocalExtra.readEntry(zipLocalExtra.entries[0]), /超出文件范围|本地文件头/);
});

test('resolvePath keeps traversal segments inside root and strips leading slashes', () => {
  assert.equal(resolvePath('OEBPS', '../../etc/passwd'), 'etc/passwd');
  assert.equal(resolvePath('a/b/c', '../../../..'), '');
  assert.equal(resolvePath('a', '%2e%2e/%2e%2e/x'), 'x');
  assert.equal(resolvePath('OEBPS/text', '../images/a.png'), 'OEBPS/images/a.png');
  assert.equal(resolvePath('', '/cover.png'), 'cover.png');
  assert.equal(resolvePath('OEBPS', 'chapter.xhtml#sec-2?x=1'), 'OEBPS/chapter.xhtml');

  const rnd = makePrng(7788);
  const tokens = ['..', '../', '%2e%2e', '.', 'a', 'b', '/', '//', '%2F', '..%2f'];
  for (let i = 0; i < 300; i++) {
    let href = '';
    const n = 1 + rnd(20);
    for (let k = 0; k < n; k++) href += tokens[rnd(tokens.length)];
    const resolved = resolvePath('base/dir', href);
    assert.ok(!resolved.startsWith('/'), 'never absolute: ' + resolved);
    assert.ok(!resolved.split('/').includes('..'), 'never has .. segment: ' + resolved);
  }
});

// ---------------------------------------------------------------- 2. XmlLite linear scanner

test('XmlLite skips comments, CDATA, PI and DOCTYPE internal subsets', () => {
  const xml = '<?xml version="1.0"?>' +
    '<!-- <item id="comment-fake" secret="1"> <item> -->' +
    '<!DOCTYPE package [ <!ENTITY gt ">"> <!ENTITY fake "<item id=\'doctype-fake\'/>"> [inner > "q"] ]>' +
    '<root>' +
    '<![CDATA[<item id="cdata-fake">]]>' +
    '<?proc <item id="pi-fake">?>' +
    '<ns:item id="real-1" title="a>b" other=\'x>y\' data-raw="a&amp;b"/>' +
    '<item id="real-2"/>' +
    '</root>';
  const items = XmlLite.tags(xml, 'item');
  assert.equal(items.length, 2);
  assert.equal(items[0].name, 'ns:item');
  assert.equal(items[0].localName, 'item');
  assert.equal(items[0].selfClosing, true);
  assert.equal(items[0].start, xml.indexOf('<ns:item'));
  assert.equal(items[0].end, xml.indexOf('/>', xml.indexOf('<ns:item')) + 2);
  assert.deepEqual(items[0].attrs.map((a) => a.name), ['id', 'title', 'other', 'data-raw']);
  assert.deepEqual(items[0].attrs.map((a) => a.value), ['real-1', 'a>b', 'x>y', 'a&amp;b']);
  assert.equal(XmlLite.attr(items[0], 'title'), 'a>b');
  assert.equal(XmlLite.attr(items[0], 'data-raw'), 'a&amp;b'); // raw, not decoded by parseAttrs
  assert.equal(XmlLite.decode(XmlLite.attr(items[0], 'data-raw')), 'a&b');
  assert.equal(items[1].attrs[0].value, 'real-2');

  // selfClosing only when '/' immediately precedes '>'
  const spaced = XmlLite.tags('<a x="1" / > <a y="2"/>', 'a');
  assert.equal(spaced[0].selfClosing, false);
  assert.equal(spaced[1].selfClosing, true);

  // First-colon localName rule preserved exactly (legacy indexOf(':') + 1).
  const multiColon = XmlLite.tags('<a:b:item id="x"/>', 'item');
  assert.equal(multiColon.length, 0);
  assert.equal(XmlLite.tags('<a:b:item id="x"/>', 'b:item').length, 1);
});

test('XmlLite.parseAttrs matches legacy regex semantics on tricky spacing and malformed tokens', () => {
  const target = [];
  XmlLite.parseAttrs('a="1" b=\'2\' bad= c="3" 1bad="4" on=\'5\' ns:href = "u" empty=""', target);
  assert.deepEqual(target.map((a) => [a.name, a.value]), [
    ['a', '1'], ['b', '2'], ['c', '3'], ['bad', '4'], ['on', '5'], ['ns:href', 'u'], ['empty', ''],
  ]);
});

test('XmlLite malformed quote floods complete well under 200ms without throwing', () => {
  // Warm-up JIT so the timing assertion measures scanner throughput only.
  XmlLite.tags('<a x="1">text</a>', 'a');
  XmlLite.parseAttrs('a="1" b="2"', []);

  const inputs = [
    '<a ' + '"'.repeat(50000),
    '<a ' + '"\''.repeat(25000),
    '<a b=' + '\''.repeat(50000),
    '<a ' + 'x="'.repeat(30000),
    '<a ' + 'x="'.repeat(30000) + '>',
    '<a ' + '\t'.repeat(50000) + 'href=' + ' '.repeat(50000),
    '<!-- ' + '<a href="'.repeat(20000),
    '<!DOCTYPE a [' + '"['.repeat(20000),
  ];
  for (const input of inputs) {
    const t0 = performance.now();
    assert.doesNotThrow(() => {
      XmlLite.tags(input, 'a');
      XmlLite.parseAttrs(input, []);
    });
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 200, 'expected < 200ms, took ' + elapsed.toFixed(2) + 'ms');
  }
});

// ---------------------------------------------------------------- 3. ZenJson strict parse

test('JsonCodec.parse rejects malformed JSON with offset-bearing Error', () => {
  const badInputs = [
    '', '   \n\t', 'null null', '1 2', '{}{}', '[] []', '{} garbage',
    '[1,]', '{"a":1,}', '{"a":1', '[1,2', '{', '[', '{"a"', '{"a":', '[1,',
    '{"a" 1}', '{a:1}', "{'a':1}", '{"a":}', '[,]', '[1 2]', '[1, 2,]',
    'tru', 'trux', 'truex', 'fals', 'nullx', 'NaN', 'Infinity', '-Infinity', 'undefined',
    '+1', '+0.5', '01', '-01', '00', '1.', '.5', '-.5', '1.2.3', '1e', '1e+', '1e-', '1E', '--1', '-', '0x10',
    '1e999', '-1e999', '1E400', '9e9999999',
    '"unclosed', '"backslash-at-end\\', '"\\x20"', '"\\q"', '"\\u12"', '"\\uZZZZ"', '"\\u123"', '"\\u12g4"',
    '"raw\nnewline"', '"raw\ttab"', '"' + String.fromCharCode(0) + '"', '"' + String.fromCharCode(0x1F) + '"',
    '[1e999]', '{"n":1e999}', '[{"a":[1,]}]',
  ];
  for (const input of badInputs) {
    let caught = null;
    try {
      JsonCodec.parse(input);
    } catch (error) {
      caught = error;
    }
    assert.ok(caught instanceof Error, 'expected Error for ' + JSON.stringify(input));
    assert.match(caught.message, /offset \d+/, 'message has offset for ' + JSON.stringify(input) + ': ' + caught.message);
  }
});

test('JsonCodec.parse depth limit prevents stack overflow while allowing depth <= 512', () => {
  const deepOk = '['.repeat(512) + '0' + ']'.repeat(512);
  assert.doesNotThrow(() => JsonCodec.parse(deepOk));

  const tooDeepArray = '['.repeat(2000);
  const tooDeepObject = '{"a":'.repeat(2000);
  for (const input of [tooDeepArray, tooDeepObject]) {
    assert.throws(() => JsonCodec.parse(input), (error) => {
      assert.ok(error instanceof Error);
      assert.ok(!(error instanceof RangeError), 'must be our depth Error, not a JS stack RangeError');
      assert.match(error.message, /depth|offset/);
      return true;
    });
  }
});

/** The double one ulp above `value`. */
function nextUp(value) {
  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  view.setFloat64(0, value);
  let high = view.getUint32(0);
  let low = view.getUint32(4);
  if (low === 0xFFFFFFFF) {
    low = 0;
    high += 1;
  } else {
    low += 1;
  }
  view.setUint32(0, high);
  view.setUint32(4, low);
  return view.getFloat64(0);
}

test('the canonical form keeps the digits a document was written with', () => {
  const text = '{"readMinutes":116.71523928244909,"half":0.5,"count":7}';
  const node = JsonCodec.parse(text);
  const canonical = JsonCodec.canonical(node);
  assert.ok(canonical.includes('116.71523928244909'), 'the parsed digits are rendered as written');

  // Some runtimes (the HarmonyOS one) turn a decimal string into a double
  // that is one ulp off. The document must still hash the same everywhere.
  const perturbed = JsonCodec.parse(text);
  const value = perturbed.get('readMinutes').numberValue;
  perturbed.get('readMinutes').numberValue = nextUp(value);
  assert.notEqual(perturbed.get('readMinutes').numberValue, value, 'the value really moved');
  assert.equal(JsonCodec.canonical(perturbed), canonical,
    'the canonical form follows the source text, not the parsed double');
  assert.equal(JsonCodec.stringify(perturbed, true, true, true),
    JsonCodec.stringify(node, true, true, true),
    'the uploaded document keeps the digits as well');
});

test('JsonCodec.parse accepts valid JSON and leaves canonical/stringify output unchanged', () => {
  for (const vector of canonicalVectors) {
    const node = JsonCodec.parse(vector.inputText);
    assert.equal(JsonCodec.canonical(node), vector.expect.canonical, vector.description);
  }
  const node = JsonCodec.parse(' \n\t { "s" : "a\\u0000\\b\\f\\n\\r\\t\\/\\\\\\"\\uD83D\\uDE00" , "n" : -1.25e-3 } \r\n ');
  assert.equal(node.get('s').asString(), 'a\u0000\b\f\n\r\t/\\"\uD83D\uDE00');
  assert.equal(node.get('n').asNumber(), -0.00125);
  // Whitespace must only be JSON whitespace (NBSP / vertical tab outside tokens rejected).
  assert.throws(() => JsonCodec.parse('\u00a0{}'), /offset/);
  assert.throws(() => JsonCodec.parse('{}\u00a0'), /offset/);
  assert.throws(() => JsonCodec.parse('[1,\u000b2]'), /offset/);

  // Downstream tolerant callers in core keep their try/catch fallback semantics.
  const entry = JsonCodec.parse('{"extraJSON":"{not valid json","progress":"25"}');
  assert.equal(SyncRules.zenPercent(entry), 25);
  assert.equal(SyncRules.extraNode(entry), null);
  assert.equal(deletionPath(entry), '');
});

// ---------------------------------------------------------------- 4. TextCodec UTF-8 & fallback

test('decodeUtf8 matches WHATWG TextDecoder byte-for-byte on malformed sequences', () => {
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  const curated = [
    [], [0x00], [0x7F], [0x80], [0xBF], [0xC0, 0xAF], [0xC1, 0xBF], [0xC2, 0x7F],
    [0xE0, 0x80, 0x80], [0xE0, 0x9F, 0xBF], [0xE0, 0xA0], [0xE1, 0x80, 0x41], [0xE2, 0x28, 0xA1],
    [0xE2, 0x82], [0xED, 0xA0, 0x80], [0xED, 0xBF, 0xBF], [0xED, 0x9F, 0xBF],
    [0xF0, 0x80, 0x80, 0x80], [0xF0, 0x8F, 0xBF, 0xBF], [0xF0, 0x90, 0x80], [0xF0, 0x90, 0x80, 0x41],
    [0xF0, 0x9F, 0x92, 0x80], [0xF4, 0x8F, 0xBF, 0xBF], [0xF4, 0x90, 0x80, 0x80], [0xF5, 0x80, 0x80, 0x80],
    [0xFF], [0xFE, 0xFF], [0xEF, 0xBB, 0xBF], [0xE0, 0xA0, 0xE0, 0xA0], [0xF0, 0x90, 0xF0, 0x90],
    [0xE6, 0x9D, 0xBE, 0xFF, 0xE6, 0x9F], // valid 松 + FF + partial 松
  ];
  for (const bytes of curated) {
    const arr = Uint8Array.from(bytes);
    assert.equal(TextCodec.decodeUtf8(arr), decoder.decode(arr), 'curated ' + JSON.stringify(bytes));
  }

  const rnd = makePrng(20261231);
  const interesting = [0x00, 0x41, 0x7F, 0x80, 0x8F, 0x90, 0x9F, 0xA0, 0xBF, 0xC0, 0xC1, 0xC2,
    0xDF, 0xE0, 0xED, 0xEE, 0xF0, 0xF4, 0xF5, 0xFE, 0xFF];
  for (let iter = 0; iter < 3000; iter++) {
    const len = rnd(16);
    const arr = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      arr[i] = rnd(3) === 0 ? rnd(256) : interesting[rnd(interesting.length)];
    }
    assert.equal(TextCodec.decodeUtf8(arr), decoder.decode(arr), 'random bytes ' + Array.from(arr).join(','));
  }

  // Large multi-megabyte input builds via small chunks without huge arrays.
  const sample = '三体ABC🚀x'.repeat(40000);
  assert.equal(TextCodec.decodeUtf8(new TextEncoder().encode(sample)), sample);
});

test('decodeUtf16 and TextCodec.decode BOM paths behave unchanged', () => {
  const text = '给岁月以文明'.repeat(3000) + 'tail';
  const le = new Uint8Array(text.length * 2 + 2);
  le[0] = 0xFF; le[1] = 0xFE;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    le[2 + i * 2] = code & 0xFF;
    le[3 + i * 2] = code >>> 8;
  }
  const decodedInfo = TextCodec.decodeWithInfo(le);
  assert.equal(decodedInfo.text, text);
  assert.equal(decodedInfo.usedFallback, false);
  assert.equal(decodedInfo.encoding, 'utf-16le');
  assert.equal(TextCodec.decode(le), text);
});

test('TextCodec.decodeWithInfo flags legacy encoding fallbacks across missing/throwing/empty decoders', () => {
  const originalExternal = TextCodec.externalDecoder;
  try {
    const gbkBytes = Uint8Array.of(0xC4, 0xE3, 0xBA, 0xC3); // GBK "你好"
    TextCodec.externalDecoder = null;
    const noDecoder = TextCodec.decodeWithInfo(gbkBytes, 'gbk');
    assert.equal(noDecoder.usedFallback, true);
    assert.equal(noDecoder.encoding, 'utf-8');
    assert.equal(noDecoder.text, TextCodec.decodeUtf8(gbkBytes));
    assert.equal(TextCodec.decode(gbkBytes, 'gbk'), noDecoder.text);

    // UTF-8 is not a legacy fallback.
    const utf8Info = TextCodec.decodeWithInfo(new TextEncoder().encode('hello'), 'utf-8');
    assert.equal(utf8Info.usedFallback, false);
    assert.equal(utf8Info.text, 'hello');

    // Successful external GBK decode -> no fallback, exact text.
    TextCodec.externalDecoder = (bytes, encoding) => {
      assert.equal(encoding, 'gbk');
      return '你好';
    };
    const okGbk = TextCodec.decodeWithInfo(gbkBytes, 'gbk');
    assert.equal(okGbk.usedFallback, false);
    assert.equal(okGbk.text, '你好');
    assert.equal(okGbk.encoding, 'gbk');

    // External decoder throws -> fallback flagged, no exception escapes.
    TextCodec.externalDecoder = () => { throw new Error('platform decoder missing'); };
    assert.equal(TextCodec.decodeWithInfo(gbkBytes, 'gbk').usedFallback, true);

    // External decoder returns empty on non-empty input -> fallback flagged.
    TextCodec.externalDecoder = () => '';
    assert.equal(TextCodec.decodeWithInfo(gbkBytes, 'big5').usedFallback, true);
    // Empty input returning empty is a legitimate empty result.
    assert.equal(TextCodec.decodeWithInfo(new Uint8Array(0), 'gbk').usedFallback, false);

    // latin1 path is built-in, never fallback.
    TextCodec.externalDecoder = null;
    const latin = TextCodec.decodeWithInfo(Uint8Array.of(0xE9), 'latin1');
    assert.equal(latin.text, 'é');
    assert.equal(latin.usedFallback, false);
  } finally {
    TextCodec.externalDecoder = originalExternal;
  }
});

test('renderTXT surfaces encodingWarning when GBK decoding falls back to UTF-8', () => {
  const gbkBytes = Uint8Array.from([0xB5, 0xDA, 0xD2, 0xBB, 0xD5, 0xC2, 0x0A, 0xD5, 0xFD, 0xCE, 0xC4]);
  const originalExternal = TextCodec.externalDecoder;
  try {
    TextCodec.externalDecoder = null;
    const fallbackBook = renderTXT(gbkBytes, 'gbk');
    assert.equal(fallbackBook.encodingWarning, '平台不支持 GBK 解码，已按 UTF-8 尝试解码，可能出现乱码');
    assert.ok(fallbackBook.encodingWarning.length > 0);

    // Auto-detected non-UTF8 TXT with no platform decoder also warns rather than silently garbling.
    const autoBook = renderTXT(gbkBytes, '');
    assert.ok(autoBook.encodingWarning.length > 0, 'auto GBK fallback must warn');

    // Working platform GBK decoder -> unchanged text and no warning.
    TextCodec.externalDecoder = () => '第一章\n正文内容';
    const okBook = renderTXT(gbkBytes, 'gbk');
    assert.equal(okBook.encodingWarning, '');
    assert.ok(okBook.textModel.chapters[0].text.includes('正文内容'));

    // Plain UTF-8 TXT unchanged.
    TextCodec.externalDecoder = null;
    const utf8Book = renderTXT(new TextEncoder().encode('第一章 开始\n\n正文第一段。'), 'utf-8');
    assert.equal(utf8Book.encodingWarning, '');
    assert.equal(new RenderedBook().encodingWarning, '');
  } finally {
    TextCodec.externalDecoder = originalExternal;
  }
});

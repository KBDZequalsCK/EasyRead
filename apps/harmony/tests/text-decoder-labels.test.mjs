import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHarmonyEncodingLabel } from '../entry/src/main/ets/service/TextDecoderLabels.ts';
import {
  RenderDispatchOptions,
  TextCodec,
  renderBookBytes,
  renderRTF,
} from 'easyread_core';

// Exact label list from @ohos.util.d.ts (TextDecoder.encoding / create).
const OHOS_UTIL_SUPPORTED = new Set([
  'utf-8', 'ibm866', 'iso-8859-2', 'iso-8859-3', 'iso-8859-4', 'iso-8859-5',
  'iso-8859-6', 'iso-8859-7', 'iso-8859-8', 'iso-8859-8-i', 'iso-8859-10',
  'iso-8859-13', 'iso-8859-14', 'iso-8859-15', 'koi8-r', 'koi8-u', 'macintosh',
  'windows-874', 'windows-1250', 'windows-1251', 'windows-1252', 'windows-1253',
  'windows-1254', 'windows-1255', 'windows-1256', 'windows-1257', 'windows-1258',
  'x-mac-cyrillic', 'gbk', 'gb18030', 'big5', 'euc-jp', 'iso-2022-jp',
  'shift_jis', 'euc-kr', 'utf-16be', 'utf-16le', 'gb2312', 'iso-8859-1',
]);

function makeHarmonyStyleExternalDecoder(options = {}) {
  return (bytes, encoding) => {
    if (bytes.length === 0) {
      return '';
    }
    const label = normalizeHarmonyEncodingLabel(encoding);
    if (label.length === 0) {
      return '';
    }
    try {
      if (options.throwOnCreate) {
        throw new Error('simulated util.TextDecoder.create failure');
      }
      return new TextDecoder(label, { ignoreBOM: true }).decode(bytes);
    } catch (error) {
      return '';
    }
  };
}

test('encoding label normalization maps core labels to util.TextDecoder documented labels', () => {
  // Labels emitted by core RTFRenderer.buildRtfCodePageEncodings.
  const rtfLabels = [
    'gbk', 'big5', 'gb18030', 'shift_jis', 'euc-jp', 'euc-kr', 'windows-874',
    'windows-1250', 'windows-1251', 'windows-1253', 'windows-1254', 'windows-1255',
    'windows-1256', 'windows-1257', 'windows-1258',
  ];
  for (const label of rtfLabels) {
    const normalized = normalizeHarmonyEncodingLabel(label);
    assert.ok(OHOS_UTIL_SUPPORTED.has(normalized), `${label} -> ${normalized} is in @ohos.util.d.ts list`);
  }

  // d.ts documents shift_jis (underscore), not shift-jis: both inputs map to shift_jis.
  assert.equal(normalizeHarmonyEncodingLabel('shift_jis'), 'shift_jis');
  assert.equal(normalizeHarmonyEncodingLabel('shift-jis'), 'shift_jis');
  assert.equal(normalizeHarmonyEncodingLabel('SJIS'), 'shift_jis');
  assert.equal(normalizeHarmonyEncodingLabel(' Shift_JIS '), 'shift_jis');

  // Windows-125x labels use hyphens and pass straight through.
  assert.equal(normalizeHarmonyEncodingLabel('windows-1251'), 'windows-1251');
  assert.equal(normalizeHarmonyEncodingLabel('WINDOWS-1258'), 'windows-1258');
  assert.equal(normalizeHarmonyEncodingLabel('windows-1252'), 'windows-1252');
  assert.equal(normalizeHarmonyEncodingLabel('windows-874'), 'windows-874');

  // CJK / UTF aliases.
  assert.equal(normalizeHarmonyEncodingLabel('gb2312'), 'gbk');
  assert.equal(normalizeHarmonyEncodingLabel('gbk'), 'gbk');
  assert.equal(normalizeHarmonyEncodingLabel('GB18030'), 'gb18030');
  assert.equal(normalizeHarmonyEncodingLabel('euc-jp'), 'euc-jp');
  assert.equal(normalizeHarmonyEncodingLabel('euc-kr'), 'euc-kr');
  assert.equal(normalizeHarmonyEncodingLabel('utf8'), 'utf-8');
  assert.equal(normalizeHarmonyEncodingLabel('utf-8'), 'utf-8');

  // Unsupported labels return '' so core can run its own fallback + warning.
  for (const unsupported of ['', '   ', 'x-unknown-charset', 'utf-32le', 'iso-8859-16']) {
    assert.equal(normalizeHarmonyEncodingLabel(unsupported), '');
  }
});

test('TextCodec.decodeWithInfo treats empty externalDecoder result as fallback with warning', (t) => {
  const original = TextCodec.externalDecoder;
  t.after(() => { TextCodec.externalDecoder = original; });

  TextCodec.externalDecoder = makeHarmonyStyleExternalDecoder();
  // 中文 in GBK.
  const gbkOk = TextCodec.decodeWithInfo(Uint8Array.of(0xD6, 0xD0, 0xCE, 0xC4), 'gbk');
  assert.equal(gbkOk.text, '中文');
  assert.equal(gbkOk.usedFallback, false);
  assert.equal(gbkOk.warning, '');

  // 日本 in Shift-JIS (93 FA 96 7B).
  const sjisBytes = Uint8Array.of(0x93, 0xFA, 0x96, 0x7B);
  for (const label of ['shift_jis', 'shift-jis']) {
    const sjis = TextCodec.decodeWithInfo(sjisBytes, label);
    assert.equal(sjis.text, '日本');
    assert.equal(sjis.usedFallback, false);
    assert.equal(sjis.warning, '');
  }

  // При in Windows-1251 (CF F0 E8).
  const cyrillic = TextCodec.decodeWithInfo(Uint8Array.of(0xCF, 0xF0, 0xE8), 'windows-1251');
  assert.equal(cyrillic.text, 'При');
  assert.equal(cyrillic.usedFallback, false);

  // Unsupported label: externalDecoder returns '' and core marks fallback + warning
  // (unlike decodeUtf8 fallback strings, which used to look like a successful decode).
  const unsupported = TextCodec.decodeWithInfo(sjisBytes, 'x-unknown-charset');
  assert.equal(unsupported.usedFallback, true);
  assert.ok(unsupported.warning.length > 0);
  assert.equal(unsupported.encoding, 'utf-8');

  // Platform create()/decode failure returns '' -> core fallback branch.
  TextCodec.externalDecoder = makeHarmonyStyleExternalDecoder({ throwOnCreate: true });
  const failed = TextCodec.decodeWithInfo(Uint8Array.of(0xD6, 0xD0, 0xCE, 0xC4), 'gbk');
  assert.equal(failed.usedFallback, true);
  assert.ok(failed.warning.length > 0);

  // Empty input is validly decoded as empty text (no spurious fallback warning).
  TextCodec.externalDecoder = makeHarmonyStyleExternalDecoder();
  const empty = TextCodec.decodeWithInfo(new Uint8Array(0), 'gbk');
  assert.equal(empty.text, '');
  assert.equal(empty.usedFallback, false);
});

test('renderRTF decodes Shift-JIS via normalized label and warns on empty-result fallback', (t) => {
  const original = TextCodec.externalDecoder;
  t.after(() => { TextCodec.externalDecoder = original; });
  const ascii = (s) => new TextEncoder().encode(s);

  TextCodec.externalDecoder = makeHarmonyStyleExternalDecoder();
  const sjis = renderRTF(ascii("{\\rtf1\\ansi\\ansicpg932\\b \\'93\\'fa\\'96\\'7b\\'8c\\'ea\\b0\\par \\'93\\'fa}"));
  assert.equal(sjis.error, '');
  assert.ok(sjis.html.includes('<strong>日本語</strong>'), sjis.html);
  assert.equal(sjis.encodingWarning, '');

  // When platform decoder fails, returning '' (not decodeUtf8) makes RTF take its
  // Latin-1 fallback and set encodingWarning instead of silently emitting U+FFFD.
  TextCodec.externalDecoder = makeHarmonyStyleExternalDecoder({ throwOnCreate: true });
  const cyrillicRtf = ascii("{\\rtf1\\ansi\\ansicpg1251\\b \\'cf\\'f0\\'e8\\b0}");
  const degraded = renderRTF(cyrillicRtf);
  assert.ok(degraded.html.includes('Ïðè'), degraded.html);
  assert.ok(degraded.encodingWarning.length > 0);
});

test('renderBookBytes TXT propagates encodingWarning when platform decoder returns empty', () => {
  const original = TextCodec.externalDecoder;
  try {
    // 你好 in GBK: C4 E3 BA C3 (not valid UTF-8).
    const gbkBytes = Uint8Array.of(0xC4, 0xE3, 0xBA, 0xC3);
    TextCodec.externalDecoder = makeHarmonyStyleExternalDecoder();
    const ok = renderBookBytes('TXT', gbkBytes, new RenderDispatchOptions());
    assert.equal(ok.html.includes('你好'), true, ok.html);
    assert.equal(ok.encodingWarning, '');

    TextCodec.externalDecoder = makeHarmonyStyleExternalDecoder({ throwOnCreate: true });
    const degraded = renderBookBytes('TXT', gbkBytes, new RenderDispatchOptions());
    assert.ok(degraded.encodingWarning.length > 0, 'TXT decode fallback sets encodingWarning');
  } finally {
    TextCodec.externalDecoder = original;
  }
});

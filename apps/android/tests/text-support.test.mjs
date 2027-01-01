import test from 'node:test';
import assert from 'node:assert/strict';

import { RenderDispatchOptions, TextCodec, renderBookBytes, renderTXT } from 'easyread_core';
import {
  TextSupport,
  decodeExternalText,
  normalizeTextDecoderLabel
} from '../web/src/services/TextSupport.ts';

test('normalizeTextDecoderLabel maps legacy/underscore aliases to WHATWG labels', () => {
  assert.equal(normalizeTextDecoderLabel('shift_jis'), 'shift-jis');
  assert.equal(normalizeTextDecoderLabel(' Shift_JIS '), 'shift-jis');
  assert.equal(normalizeTextDecoderLabel('SHIFT_JIS'), 'shift-jis');
  assert.equal(normalizeTextDecoderLabel('shift-jis'), 'shift-jis');
  assert.equal(normalizeTextDecoderLabel('euc_jp'), 'euc-jp');
  assert.equal(normalizeTextDecoderLabel('euc_kr'), 'euc-kr');
  assert.equal(normalizeTextDecoderLabel('euc-kr'), 'euc-kr');
  assert.equal(normalizeTextDecoderLabel('windows-1251'), 'windows-1251');
  assert.equal(normalizeTextDecoderLabel('windows-874'), 'windows-874');
  assert.equal(normalizeTextDecoderLabel('GBK'), 'gbk');
  assert.equal(normalizeTextDecoderLabel('gb18030'), 'gb18030');
  assert.equal(normalizeTextDecoderLabel('big5'), 'big5');
  assert.equal(normalizeTextDecoderLabel(''), '');
  assert.equal(normalizeTextDecoderLabel('   '), '');
});

test('decodeExternalText passes normalized label to TextDecoder even if engine rejects shift_jis', (t) => {
  const OriginalDecoder = globalThis.TextDecoder;
  t.after(() => { globalThis.TextDecoder = OriginalDecoder; });

  const seenLabels = [];
  globalThis.TextDecoder = class StrictTextDecoder {
    constructor(label) {
      seenLabels.push(label);
      if (label.includes('_') || label === 'unsupported-enc') {
        throw new RangeError('unsupported label: ' + label);
      }
      this.label = label;
    }
    decode(bytes) {
      return 'label=' + this.label + ',bytes=' + bytes.length;
    }
  };

  const bytes = Uint8Array.of(1, 2, 3);
  assert.equal(decodeExternalText(bytes, 'shift_jis'), 'label=shift-jis,bytes=3');
  assert.deepEqual(seenLabels, ['shift-jis']);

  assert.equal(decodeExternalText(bytes, 'unsupported-enc'), '');
  assert.equal(decodeExternalText(bytes, ''), '');
});

test('decodeExternalText returns empty string when TextDecoder is unavailable or decode throws', (t) => {
  const OriginalDecoder = globalThis.TextDecoder;
  t.after(() => { globalThis.TextDecoder = OriginalDecoder; });

  globalThis.TextDecoder = undefined;
  assert.equal(decodeExternalText(Uint8Array.of(0x93, 0xfa), 'shift_jis'), '');

  globalThis.TextDecoder = class BrokenDecoder {
    decode() {
      throw new Error('decode failure');
    }
  };
  assert.equal(decodeExternalText(Uint8Array.of(0x93, 0xfa), 'shift-jis'), '');
});

test('TextSupport.install decodes Shift-JIS/EUC-KR/Windows-1251 via real TextDecoder without fallback', (t) => {
  const originalExternal = TextCodec.externalDecoder;
  t.after(() => { TextCodec.externalDecoder = originalExternal; });

  TextSupport.install();
  assert.equal(TextCodec.externalDecoder, decodeExternalText);

  const sjis = Uint8Array.of(0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea);
  assert.equal(TextCodec.externalDecoder(sjis, 'shift_jis'), '日本語');
  assert.equal(TextCodec.externalDecoder(Uint8Array.of(0xB0, 0xA1), 'euc-kr'), '가');
  assert.equal(TextCodec.externalDecoder(Uint8Array.of(0xCF, 0xF0, 0xE8), 'windows-1251'), 'При');

  const info = TextCodec.decodeWithInfo(sjis, 'shift_jis');
  assert.equal(info.text, '日本語');
  assert.equal(info.usedFallback, false);
  assert.equal(info.warning, '');
});

test('TextSupport decoder feeds RTF codepages 932/949/1251 cleanly with bold intact', (t) => {
  const originalExternal = TextCodec.externalDecoder;
  t.after(() => { TextCodec.externalDecoder = originalExternal; });
  TextSupport.install();

  const options = new RenderDispatchOptions();
  const encode = (s) => new TextEncoder().encode(s);
  const cases = [
    ["{\\rtf1\\ansi\\ansicpg932\\b \\'93\\'fa\\'96\\'7b\\'8c\\'ea\\b0}", '<strong>日本語</strong>'],
    ["{\\rtf1\\ansi\\ansicpg949\\b \\'c7\\'d1\\'b1\\'db\\b0}", '<strong>한글</strong>'],
    ["{\\rtf1\\ansi\\ansicpg1251\\b \\'cf\\'f0\\'e8\\b0}", '<strong>При</strong>']
  ];
  for (const [src, expected] of cases) {
    const book = renderBookBytes('RTF', encode(src), new RenderDispatchOptions());
    assert.equal(book.error, '');
    assert.ok(book.html.includes(expected), `expected ${expected} in ${book.html}`);
    assert.equal(book.encodingWarning, '');
  }
});

test('unsupported label returns empty string so decodeWithInfo/TXT flag usedFallback and warning', (t) => {
  const originalExternal = TextCodec.externalDecoder;
  t.after(() => { TextCodec.externalDecoder = originalExternal; });
  TextSupport.install();

  const gbkBytes = Uint8Array.of(0xC4, 0xE3, 0xBA, 0xC3);
  assert.equal(TextCodec.externalDecoder(gbkBytes, 'x-unsupported-charset'), '');

  const info = TextCodec.decodeWithInfo(gbkBytes, 'x-unsupported-charset');
  assert.equal(info.usedFallback, true);
  assert.equal(info.encoding, 'utf-8');
  assert.equal(info.text, TextCodec.decodeUtf8(gbkBytes));
  assert.equal(info.warning, TextCodec.fallbackWarning('x-unsupported-charset'));
  assert.ok(info.warning.length > 0);

  const txt = renderTXT(gbkBytes, 'x-unsupported-charset');
  assert.ok(txt.encodingWarning.length > 0, 'TXT surfaces encodingWarning on external decoder fallback');

  const emptyInfo = TextCodec.decodeWithInfo(new Uint8Array(0), 'gbk');
  assert.equal(emptyInfo.usedFallback, false);
  assert.equal(emptyInfo.text, '');
});

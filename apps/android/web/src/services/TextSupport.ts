import { TextCodec } from 'easyread_core';

const TEXT_DECODER_LABEL_ALIASES: Record<string, string> = {
  'shift_jis': 'shift-jis',
  'euc_jp': 'euc-jp',
  'euc_kr': 'euc-kr'
};

export function normalizeTextDecoderLabel(encoding: string): string {
  const label = (encoding || '').trim().toLowerCase();
  return TEXT_DECODER_LABEL_ALIASES[label] || label;
}

export function decodeExternalText(bytes: Uint8Array, encoding: string): string {
  const label = normalizeTextDecoderLabel(encoding);
  if (!label || typeof TextDecoder !== 'function') {
    return '';
  }
  try {
    return new TextDecoder(label, { ignoreBOM: true }).decode(bytes);
  } catch (error) {
    return '';
  }
}

export class TextSupport {
  /**
   * Browser TextDecoder covers legacy encodings (GBK/GB18030, Big5, Shift-JIS,
   * EUC-KR, Windows code pages). Unsupported labels or decode failures return ''
   * so core's decodeWithInfo / RTF fallback flags usedFallback and reports its
   * encodingWarning instead of treating UTF-8 mojibake as decoded text.
   */
  static install(): void {
    TextCodec.externalDecoder = decodeExternalText;
  }
}

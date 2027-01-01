import { util } from '@kit.ArkTS';
import { TextCodec } from 'easyread_core';
import { normalizeHarmonyEncodingLabel } from './TextDecoderLabels';

export class TextSupport {
  /**
   * Legacy non-UTF encodings (GBK/GB18030, Big5, Shift-JIS, EUC, Windows
   * codepages) go through the platform codec. Labels are normalized to the
   * util.TextDecoder supported set; unsupported or failing decodes return ''
   * so core TextCodec / renderRTF take their fallback branch and surface
   * `encodingWarning` instead of treating replacement-character garbage as
   * a successful decode.
   */
  static install(): void {
    TextCodec.externalDecoder = (bytes: Uint8Array, encoding: string): string => {
      if (bytes.length === 0) {
        return '';
      }
      const label = normalizeHarmonyEncodingLabel(encoding);
      if (label.length === 0) {
        return '';
      }
      try {
        const decoder = util.TextDecoder.create(label, { ignoreBOM: true });
        const text = decoder.decodeToString(bytes);
        return text ? text : '';
      } catch (error) {
        return '';
      }
    };
  }
}

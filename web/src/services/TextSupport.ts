import { TextCodec } from '../parser/Bytes';

export class TextSupport {
  /**
   * The browser's TextDecoder covers GBK/GB18030, which is the only decode
   * that the pure TypeScript codec cannot handle by itself.
   */
  static install(): void {
    TextCodec.externalDecoder = (bytes: Uint8Array, encoding: string): string => {
      try {
        return new TextDecoder(encoding, { ignoreBOM: true }).decode(bytes);
      } catch (error) {
        return TextCodec.decodeUtf8(bytes);
      }
    };
  }
}
import {
  buildReaderCspMeta as buildCoreReaderCspMeta,
  buildReaderScriptTag,
  generateReaderNonce,
  harmonyReaderCsp
} from 'easyread_core';

export function generateScriptNonce(length: number = 24, randomFn: (() => number) | null = null): string {
  return generateReaderNonce(length, randomFn);
}

export function buildReaderCspMeta(nonce: string): string {
  return buildCoreReaderCspMeta(harmonyReaderCsp(nonce));
}

export function scriptElement(nonce: string, body: string): string {
  return buildReaderScriptTag(nonce, body);
}

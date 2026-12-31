const NONCE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function generateScriptNonce(length: number = 24, randomFn: (() => number) | null = null): string {
  const size = Math.max(16, Math.floor(length));
  const nextRandom = randomFn !== null ? randomFn : Math.random;
  let nonce = '';
  for (let i = 0; i < size; i++) {
    const sample = nextRandom();
    const bounded = Math.min(0.999999999, Math.max(0, sample));
    nonce += NONCE_ALPHABET.charAt(Math.floor(bounded * NONCE_ALPHABET.length));
  }
  return nonce;
}

export function buildReaderCspMeta(nonce: string): string {
  const policy = "default-src 'none'; " +
    "script-src 'nonce-" + nonce + "'; " +
    "style-src 'unsafe-inline'; " +
    'img-src file: data: blob:; ' +
    'font-src file: data:; ' +
    'media-src file:; ' +
    "connect-src 'none'; " +
    "frame-src 'none'; " +
    "child-src 'none'; " +
    "object-src 'none'; " +
    "base-uri 'none'; " +
    "form-action 'none'";
  return '<meta http-equiv="Content-Security-Policy" content="' + policy + '"/>';
}

export function scriptElement(nonce: string, body: string): string {
  return '<script nonce="' + nonce + '">' + body + '</script>';
}

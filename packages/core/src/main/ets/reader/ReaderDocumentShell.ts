/**
 * Shared reader HTML document shell (template, CSP meta, script nonce and
 * script/style escaping) used by the HarmonyOS and Android WebView readers.
 *
 * Platform styling and configuration fields stay on the platform side:
 * callers combine their own CSS text and JsonNode config and pass them here.
 * This module is pure string assembly and never touches DOM, window, crypto
 * or any other host global.
 */
import { JsonCodec, JsonNode } from '../parser/ZenJson';

const NONCE_ALPHABET: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** Default viewport meta content shared by HarmonyOS and Android. */
export const DEFAULT_READER_VIEWPORT: string =
  'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';

/** Default body container opening tag shared by HarmonyOS and Android. */
export const DEFAULT_READER_BODY_OPEN: string =
  '<div id="er-frame"><div id="er-viewport"><div id="er-paged" class="er-content">';

/** Default body container closing tag shared by HarmonyOS and Android. */
export const DEFAULT_READER_BODY_CLOSE: string = '</div></div></div>';

/**
 * The bridge stub script body Android places before the config script
 * (without <script> tags; pass inside scriptsBeforeConfig).
 */
export const ANDROID_READER_BRIDGE_SCRIPT: string =
  'window.easyread = { postMessage: function (value) {' +
  '  try { parent.postMessage(value, "*"); } catch (error) { }' +
  '} };';

/**
 * CSP directive source lists (the part after each directive name).
 * Defaults match the HarmonyOS reader policy; pass Android values via
 * ReaderCspOptions or use androidReaderCsp(nonce) directly.
 */
export interface ReaderCspOptions {
  /** Value after `style-src`. Default: "'unsafe-inline'". */
  styleSrc?: string;
  /** Value after `img-src`. Default: `file: data: blob: https:`. */
  imgSrc?: string;
  /** Value after `font-src`. Default: `file: data:`. */
  fontSrc?: string;
  /** Value after `media-src`. Default: `file:`. */
  mediaSrc?: string;
  /** Value after `connect-src`. Default: `'none'`. */
  connectSrc?: string;
}

/** Options for wrapReaderHtml. Optional fields have documented defaults. */
export interface ReaderHtmlShellOptions {
  /** Raw book title (unescaped). Core escapes &, <, > for <title>. */
  title: string;
  /**
   * Complete combined CSS that goes inside `<style>\n...\n</style>` (font
   * declaration, base CSS, publisher CSS, structure CSS already joined by the
   * caller with the exact separators it wants). Core only escapes `</style`
   * and wraps it once in `<style>...</style>`.
   */
  cssText: string;
  /** Inner body HTML placed inside the body container (caller ensures sanitized). */
  bodyInnerHtml: string;
  /**
   * Raw JSON config string produced by JsonCodec.stringify(config, false, false, false)
   * (unescaped `<`). Core escapes `<` as `\u003c` so `</script>` cannot close the
   * inline script, then emits `<script nonce="...">window.__EASYREAD__ = ...;</script>`.
   * When omitted or empty, the config script tag is omitted (for custom config
   * assignments put the full script body in scriptsBeforeConfig or scripts).
   */
  configJson?: string;
  /**
   * Inline script bodies placed AFTER the config script (without <script> tags).
   * Core wraps each element in `<script nonce="NONCE">...</script>`.
   */
  scripts?: string[];
  /**
   * Inline script bodies placed BEFORE the config script (without <script> tags).
   * Android passes [ANDROID_READER_BRIDGE_SCRIPT] here.
   */
  scriptsBeforeConfig?: string[];
  /**
   * Nonce shared by the CSP script-src and every script tag. Pass a fresh nonce
   * when the caller also builds cspPolicy (recommended). When omitted or empty,
   * core generates one via generateReaderNonce() and uses it everywhere.
   */
  nonce?: string;
  /**
   * Full CSP policy string (build with harmonyReaderCsp(nonce), androidReaderCsp(nonce)
   * or buildReaderCsp(nonce, ...)). Default when undefined: harmonyReaderCsp(effectiveNonce)
   * using the options nonce (or the auto-generated one). When non-empty, emits
   * `<meta http-equiv="Content-Security-Policy" content="..."/>`. Pass '' explicitly
   * to omit the CSP meta tag.
   */
  cspPolicy?: string;
  /**
   * false (default): `<meta charset="utf-8"/>` before the CSP meta (Harmony order).
   * true: CSP meta before `<meta charset="utf-8"/>` (Android order).
   */
  cspBeforeCharset?: boolean;
  /** `lang` attribute on `<html>`. Default: `zh`. */
  lang?: string;
  /** When non-empty, adds `data-theme="..."` on `<html>`. Default: omitted. */
  theme?: string;
  /** When non-empty, adds `data-font="..."` on `<html>`. Default: omitted. */
  fontFamily?: string;
  /** Extra raw attributes appended before `<html ...>` closing `>` (no leading space needed). */
  htmlExtraAttrs?: string;
  /** Viewport meta content value. Default: DEFAULT_READER_VIEWPORT; pass '' to omit. */
  viewportContent?: string;
  /** Extra HTML meta/head lines inserted after viewport meta and before `<title>`. */
  headExtraMeta?: string;
  /** Extra head HTML inserted after `</style>` and before `</head>`. */
  headExtraEnd?: string;
  /** Default: DEFAULT_READER_BODY_OPEN. Pass '' explicitly for no wrapper. */
  bodyContainerOpen?: string;
  /** Default: DEFAULT_READER_BODY_CLOSE. Pass '' explicitly for no wrapper. */
  bodyContainerClose?: string;
  /**
   * Default true: escape `</style` case-insensitively (Android behaviour, and
   * idempotent). Pass false for Harmony's legacy lowercase-only escaping.
   */
  cssCaseInsensitiveEscape?: boolean;
}

function strOr(value: string | undefined, fallback: string): string {
  return value !== undefined ? value : fallback;
}

/** Escapes `&`, `<`, `>` and `"` for HTML text or quoted attribute values. */
export function escapeHtmlText(text: string): string {
  return text
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;');
}

/**
 * Escapes `&`, `<`, `>` for `<title>` element text. Matches the existing
 * HarmonyOS and Android escapeTitle byte-for-byte (`"` is literal in element
 * text, and escaping `<`/`>`/`&` still prevents `</title>` breakout).
 */
export function escapeHtmlTitle(text: string): string {
  return text.split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;');
}

/**
 * Replaces `</style` with `<\/style` so CSS cannot close its own `<style>` tag.
 * Idempotent: `<\/style` does not contain `</style`. Case-insensitive by default.
 */
export function escapeStyleCloseTag(css: string, caseInsensitive: boolean = true): string {
  if (caseInsensitive) {
    return css.replace(/<\/style/gi, '<\\/style');
  }
  return css.split('</style').join('<\\/style');
}

/**
 * Escapes `<` as `\u003c` in an already serialized JSON string for embedding in
 * an inline <script>. Idempotent and leaves JSON.parse results unchanged.
 */
export function escapeReaderConfigScriptJson(configJson: string): string {
  return configJson.split('<').join('\\u003c');
}

/**
 * Serializes a JsonNode config with JsonCodec.stringify(node, false, false, false)
 * and escapes `<` as `\u003c`. Pass the returned string as `configJson` to
 * wrapReaderHtml (its idempotent escaping will leave it unchanged).
 */
export function encodeReaderConfigScriptJson(config: JsonNode): string {
  return escapeReaderConfigScriptJson(JsonCodec.stringify(config, false, false, false));
}

/**
 * Generates a fresh alphanumeric CSP nonce (default 24 chars, minimum 16).
 * Same algorithm and alphabet as Harmony's generateScriptNonce; pass randomFn
 * to make it deterministic in tests.
 */
export function generateReaderNonce(length: number = 24, randomFn: (() => number) | null = null): string {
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

/**
 * Builds a strict reader CSP policy string. Defaults equal the HarmonyOS policy
 * (style-src 'unsafe-inline', file:/https: image sources); pass
 * { styleSrc: "'self' 'unsafe-inline'", imgSrc: "'self' data: blob: https:",
 *   fontSrc: "'self' data:", mediaSrc: "'self'" }
 * (or call androidReaderCsp) for the Android policy. Directive names, order and
 * separators are identical to both existing clients.
 */
export function buildReaderCsp(nonce: string, options: ReaderCspOptions | null = null): string {
  const styleSrc = options !== null ? strOr(options.styleSrc, "'unsafe-inline'") : "'unsafe-inline'";
  const imgSrc = options !== null ? strOr(options.imgSrc, 'file: data: blob: https:') : 'file: data: blob: https:';
  const fontSrc = options !== null ? strOr(options.fontSrc, 'file: data:') : 'file: data:';
  const mediaSrc = options !== null ? strOr(options.mediaSrc, 'file:') : 'file:';
  const connectSrc = options !== null ? strOr(options.connectSrc, "'none'") : "'none'";
  return "default-src 'none'; " +
    "script-src 'nonce-" + nonce + "'; " +
    'style-src ' + styleSrc + '; ' +
    'img-src ' + imgSrc + '; ' +
    'font-src ' + fontSrc + '; ' +
    'media-src ' + mediaSrc + '; ' +
    'connect-src ' + connectSrc + '; ' +
    "frame-src 'none'; " +
    "child-src 'none'; " +
    "object-src 'none'; " +
    "base-uri 'none'; " +
    "form-action 'none'";
}

/** HarmonyOS CSP policy for `nonce` (file:/https:/data:/blob: images, local fonts/media). */
export function harmonyReaderCsp(nonce: string): string {
  return buildReaderCsp(nonce, null);
}

/** Android CSP policy for `nonce` ('self'/data:/blob:/https: images, local fonts/media). */
export function androidReaderCsp(nonce: string): string {
  const options: ReaderCspOptions = {
    styleSrc: "'self' 'unsafe-inline'",
    imgSrc: "'self' data: blob: https:",
    fontSrc: "'self' data:",
    mediaSrc: "'self'",
    connectSrc: "'none'"
  };
  return buildReaderCsp(nonce, options);
}

/** `<meta http-equiv="Content-Security-Policy" content="..."/>` for a policy string. */
export function buildReaderCspMeta(policy: string): string {
  return '<meta http-equiv="Content-Security-Policy" content="' + policy + '"/>';
}

/** `<script nonce="nonce">body</script>` (matches Harmony scriptElement). */
export function buildReaderScriptTag(nonce: string, body: string): string {
  return '<script nonce="' + nonce + '">' + body + '</script>';
}

/**
 * Assembles a complete reader HTML document.
 *
 * Layout (identical to existing Harmony/Android documents, separated by `\n`,
 * with no trailing newline after `</html>`):
 *   <!DOCTYPE html>
 *   <html lang="..." [data-theme] [data-font]>
 *   <head>
 *   [charset meta / CSP meta in chosen order, viewport meta, headExtraMeta]
 *   <title>escaped title</title>
 *   <style>\ncssText (style-close-escaped)\n</style>
 *   [headExtraEnd]
 *   </head>
 *   <body>
 *   bodyContainerOpen + bodyInnerHtml + bodyContainerClose
 *   scriptsBeforeConfig tags, then config script tag (if configJson non-empty),
 *   then scripts tags (each on its own line)
 *   </body>
 *   </html>
 */
export function wrapReaderHtml(options: ReaderHtmlShellOptions): string {
  const nonce = options.nonce !== undefined && options.nonce.length > 0 ?
    options.nonce : generateReaderNonce();

  const lang = strOr(options.lang, 'zh');
  let htmlOpen = '<html lang="' + escapeHtmlText(lang) + '"';
  const theme = strOr(options.theme, '');
  if (theme.length > 0) {
    htmlOpen += ' data-theme="' + escapeHtmlText(theme) + '"';
  }
  const fontFamily = strOr(options.fontFamily, '');
  if (fontFamily.length > 0) {
    htmlOpen += ' data-font="' + escapeHtmlText(fontFamily) + '"';
  }
  const htmlExtraAttrs = strOr(options.htmlExtraAttrs, '');
  if (htmlExtraAttrs.length > 0) {
    htmlOpen += ' ' + htmlExtraAttrs;
  }
  htmlOpen += '>';

  const metaLines: string[] = [];
  const cspPolicy = options.cspPolicy !== undefined ? options.cspPolicy : harmonyReaderCsp(nonce);
  const cspMeta = cspPolicy.length > 0 ? buildReaderCspMeta(cspPolicy) : '';
  const charsetMeta = '<meta charset="utf-8"/>';
  if (options.cspBeforeCharset === true) {
    if (cspMeta.length > 0) {
      metaLines.push(cspMeta);
    }
    metaLines.push(charsetMeta);
  } else {
    metaLines.push(charsetMeta);
    if (cspMeta.length > 0) {
      metaLines.push(cspMeta);
    }
  }
  const viewportContent = strOr(options.viewportContent, DEFAULT_READER_VIEWPORT);
  if (viewportContent.length > 0) {
    metaLines.push('<meta name="viewport" content="' + viewportContent + '"/>');
  }
  const headExtraMeta = strOr(options.headExtraMeta, '');
  if (headExtraMeta.length > 0) {
    metaLines.push(headExtraMeta);
  }

  const safeCss = escapeStyleCloseTag(options.cssText, options.cssCaseInsensitiveEscape !== false);
  const bodyOpen = strOr(options.bodyContainerOpen, DEFAULT_READER_BODY_OPEN);
  const bodyClose = strOr(options.bodyContainerClose, DEFAULT_READER_BODY_CLOSE);

  const lines: string[] = [];
  lines.push('<!DOCTYPE html>');
  lines.push(htmlOpen);
  lines.push('<head>');
  for (let i = 0; i < metaLines.length; i++) {
    lines.push(metaLines[i]);
  }
  lines.push('<title>' + escapeHtmlTitle(options.title) + '</title>');
  lines.push('<style>\n' + safeCss + '\n</style>');
  const headExtraEnd = strOr(options.headExtraEnd, '');
  if (headExtraEnd.length > 0) {
    lines.push(headExtraEnd);
  }
  lines.push('</head>');
  lines.push('<body>');
  lines.push(bodyOpen + options.bodyInnerHtml + bodyClose);

  const scriptsBeforeConfig = options.scriptsBeforeConfig;
  if (scriptsBeforeConfig !== undefined) {
    for (let i = 0; i < scriptsBeforeConfig.length; i++) {
      lines.push(buildReaderScriptTag(nonce, scriptsBeforeConfig[i]));
    }
  }
  const configJson = strOr(options.configJson, '');
  if (configJson.length > 0) {
    lines.push(buildReaderScriptTag(nonce,
      'window.__EASYREAD__ = ' + escapeReaderConfigScriptJson(configJson) + ';'));
  }
  const scripts = options.scripts;
  if (scripts !== undefined) {
    for (let i = 0; i < scripts.length; i++) {
      lines.push(buildReaderScriptTag(nonce, scripts[i]));
    }
  }

  lines.push('</body>');
  lines.push('</html>');
  return lines.join('\n');
}

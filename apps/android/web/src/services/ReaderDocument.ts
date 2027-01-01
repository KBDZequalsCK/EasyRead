import { LibraryBook, ReaderSettings } from '../model/LibraryModels';
import {
  ANDROID_READER_BRIDGE_SCRIPT,
  JsonNode,
  androidReaderCsp,
  encodeReaderConfigScriptJson,
  generateReaderNonce,
  wrapReaderHtml
} from 'easyread_core';
import { READER_SCRIPT } from '../reader/ReaderScript';
import { DEFAULT_THEME, THEME_ORDER, THEME_PALETTES } from './ThemeTokens.generated';

export const READER_DOCUMENT_VERSION: string = '5';

/** Generates a fresh alphanumeric nonce (24 chars) for each reader document. */
export function generateNonce(): string {
  return generateReaderNonce();
}

export function buildReaderCsp(nonce: string): string {
  return androidReaderCsp(nonce);
}

export class ReaderDocument {
  static build(book: LibraryBook, bodyHtml: string, publisherCss: string,
    settings: ReaderSettings): string {
    const nonce = generateReaderNonce();
    const config = JsonNode.object();
    config.set('mode', JsonNode.string(settings.pageMode === 'scroll' ? 'scroll' : 'paged'));
    config.set('columns', JsonNode.string(settings.columns));
    config.set('fontSize', JsonNode.number(settings.fontSize));
    config.set('lineHeight', JsonNode.number(settings.lineHeight));
    config.set('margin', JsonNode.number(settings.margin));
    config.set('theme', JsonNode.string(settings.theme));
    config.set('fontFamily', JsonNode.string(settings.fontFamily));
    config.set('textProgress', JsonNode.number(book.syncedPosition()));
    config.set('progress', JsonNode.number(book.progress));
    config.set('locatorText', JsonNode.string(book.locatorText));

    const cssText = ReaderDocument.fontDeclaration(settings.fontFamily) + '\n' +
      ReaderDocument.baseCss() + '\n' + publisherCss + '\n' + ReaderDocument.structureCss();
    return wrapReaderHtml({
      title: book.title,
      cssText,
      bodyInnerHtml: bodyHtml,
      configJson: encodeReaderConfigScriptJson(config),
      scriptsBeforeConfig: [ANDROID_READER_BRIDGE_SCRIPT],
      scripts: [READER_SCRIPT],
      nonce,
      cspPolicy: androidReaderCsp(nonce),
      cspBeforeCharset: true,
      theme: settings.theme,
      fontFamily: settings.fontFamily
    });
  }

  private static fontDeclaration(fontFamily: string): string {
    // Android ships Noto CJK fonts but not Songti/Kaiti; keep the Chinese
    // serif look by naming the Noto families first.
    if (fontFamily === 'sans') {
      return ':root { --font: "Noto Sans CJK SC", "HarmonyOS Sans SC", "PingFang SC", sans-serif; }';
    }
    if (fontFamily === 'kai') {
      return ':root { --font: "Noto Serif CJK SC", "Source Han Serif SC", "KaiTi", serif; }';
    }
    if (fontFamily === 'system') {
      return ':root { --font: system-ui, "Noto Sans CJK SC", sans-serif; }';
    }
    return ':root { --font: "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", serif; }';
  }

  private static structureCss(): string {
    // Publisher CSS may style the book, but it must never move the frame the
    // paged reader measures.
    return `
html, body {
  margin: 0 !important;
  padding: 0 !important;
  width: 100% !important;
  height: 100% !important;
  overflow: hidden !important;
}
#er-frame, #er-viewport, #er-paged {
  box-sizing: border-box !important;
}
`;
  }

  /**
   * The reader runs in its own document, so the palette comes from the
   * generated tokens rather than from a stylesheet it cannot import.
   */
  private static themeCss(): string {
    const lines: string[] = [];
    for (const theme of THEME_ORDER) {
      const palette = THEME_PALETTES[theme];
      if (palette === undefined) {
        continue;
      }
      const declarations = [
        `--bg: ${palette.bg};`,
        `--fg: ${palette.fg};`,
        `--muted: ${palette.muted};`,
        `--line: ${palette.line};`,
        `--accent: ${palette.accent};`
      ].join(' ');
      lines.push(`html[data-theme="${theme}"] { ${declarations} }`);
    }
    return lines.join('\n');
  }

  private static baseCss(): string {
    const defaultPalette = THEME_PALETTES[DEFAULT_THEME];
    const defaultDeclarations = defaultPalette === undefined ? '' : [
      `--bg: ${defaultPalette.bg};`,
      `--fg: ${defaultPalette.fg};`,
      `--muted: ${defaultPalette.muted};`,
      `--line: ${defaultPalette.line};`,
      `--accent: ${defaultPalette.accent};`
    ].join(' ');
    return `
:root {
  --er-font-size: 20px;
  --er-line-height: 1.8;
  --er-margin: 0.08;
  --er-gap: 28px;
  ${defaultDeclarations}
}
${ReaderDocument.themeCss()}
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--bg);
  color: var(--fg);
  -webkit-text-size-adjust: 100%;
}
#er-frame {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  box-sizing: border-box;
  overflow: hidden;
}
#er-viewport {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
#er-viewport::-webkit-scrollbar { width: 0; height: 0; }
#er-paged {
  box-sizing: border-box;
  font-family: var(--font);
  font-size: var(--er-font-size);
  line-height: var(--er-line-height);
  text-align: justify;
  word-break: break-word;
  overflow-wrap: break-word;
  column-fill: auto;
}
#er-paged p {
  margin: 0 0 0.55em;
  text-indent: 2em;
  orphans: 2;
  widows: 2;
}
#er-paged div { text-indent: 0; }
#er-paged h1, #er-paged h2, #er-paged h3, #er-paged h4, #er-paged h5, #er-paged h6 {
  font-weight: 600;
  line-height: 1.35;
  margin: 1.1em 0 0.55em;
  text-indent: 0;
  break-after: avoid-column;
}
#er-paged h1 { font-size: 1.55em; }
#er-paged h2 { font-size: 1.35em; }
#er-paged h3 { font-size: 1.18em; }
#er-paged img {
  display: block;
  max-width: 100%;
  max-height: 84vh;
  object-fit: contain;
  height: auto;
  margin: 0.6em auto;
  break-inside: avoid-column;
}
#er-paged svg { max-width: 100%; height: auto; }
#er-paged blockquote {
  margin: 0.8em 0;
  padding: 0.1em 0 0.1em 1em;
  border-left: 3px solid var(--line);
  color: var(--muted);
  text-indent: 0;
}
#er-paged table {
  border-collapse: collapse;
  max-width: 100%;
  margin: 0.8em auto;
  font-size: 0.92em;
  text-indent: 0;
}
#er-paged td, #er-paged th { border: 1px solid var(--line); padding: 0.3em 0.5em; }
#er-paged pre {
  white-space: pre-wrap;
  word-break: break-word;
  background: rgba(127, 127, 127, 0.08);
  padding: 0.7em;
  border-radius: 6px;
  text-indent: 0;
}
#er-paged code { font-family: ui-monospace, "SFMono-Regular", Menlo, monospace; font-size: 0.92em; }
#er-paged ul, #er-paged ol { padding-left: 1.6em; margin: 0.5em 0; text-indent: 0; }
#er-paged li { margin: 0.18em 0; }
#er-paged hr { border: none; border-top: 1px solid var(--line); margin: 1.2em 0; }
#er-paged a { color: var(--accent); text-decoration: none; }
#er-paged sup, #er-paged sub { line-height: 0; }
::selection { background: rgba(201, 162, 39, 0.35); }
mark.er-find { background: #ffe08a; color: #1b1b1b; border-radius: 2px; }
mark.er-find-current { background: #ff9f43; color: #1b1b1b; }
`;
  }
}
import { HtmlText } from 'easyread_core';

/**
 * Locator matching strips HTML, decodes entities like core text models do, and
 * ignores whitespace the same way ReaderScript.normalizedFlat does.
 */
export function normalizedHtmlText(html: string): string {
  return HtmlText.stripTags(html).replace(/[\s\u3000\u00a0\u200b\ufeff]+/g, '');
}

/**
 * Window boundaries rely on this exact visible-character count (each entity
 * token counts once, tags and whitespace rules stay compatible with slices).
 * Keep separate from normalizedHtmlText so offsets never shift.
 */
export function htmlVisibleTextLength(html: string, from: number, to: number): number {
  const end = Math.min(to, html.length);
  let count = 0;
  let inTag = false;
  for (let i = Math.max(0, from); i < end; i++) {
    const code = html.charCodeAt(i);
    if (inTag) {
      if (code === 62) {
        inTag = false;
      }
      continue;
    }
    if (code === 60) {
      inTag = true;
      continue;
    }
    if (code === 38) {
      const semi = html.indexOf(';', i + 1);
      if (semi > i && semi <= i + 10) {
        i = semi;
      }
    }
    count++;
  }
  return count;
}

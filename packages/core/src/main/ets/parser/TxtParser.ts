import { ChapterLink, RenderedBook } from './BookTypes';
import { HtmlText } from './HtmlText';
import { TextCodec } from './Bytes';

/**
 * Plain-text renderer. Chapter heading lines become their own
 * <h2 class="ch-heading"> inside <section id="txt-h-N"> and body text keeps
 * blank-line separated <p> blocks, so a 1 MB novel does not become a single
 * huge DOM text node.
 */
export function renderTXT(bytes: Uint8Array, encodingHint: string): RenderedBook {
  const book = new RenderedBook();
  let text = '';
  if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    text = TextCodec.decodeUtf8(bytes.subarray(3));
  } else if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
    text = TextCodec.decodeUtf16(bytes.subarray(2), true);
  } else if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    text = TextCodec.decodeUtf16(bytes.subarray(2), false);
  } else if (encodingHint.length > 0) {
    const decoded = TextCodec.decodeWithInfo(bytes, encodingHint);
    text = decoded.text;
    if (decoded.usedFallback) {
      book.encodingWarning = TextCodec.fallbackWarning(encodingHint);
    }
  } else if (TextCodec.looksLikeUtf8(bytes)) {
    text = TextCodec.decodeUtf8(bytes);
  } else {
    const decoded = TextCodec.decodeWithInfo(bytes, 'gb18030');
    text = decoded.text;
    if (decoded.usedFallback) {
      book.encodingWarning = TextCodec.fallbackWarning('gb18030');
    }
  }
  text = HtmlText.normalizeNewlines(text).replace(/^\uFEFF/, '');
  if (text.trim().length === 0) {
    book.error = 'TXT 文件没有可显示的文本';
    return book;
  }

  const lines = text.split('\n');
  const chapterStarts: number[] = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (HtmlText.isChapterHeading(line)) {
      chapterStarts.push(offset);
    }
    offset += line.length + 1;
  }
  if (chapterStarts.length === 0) {
    chapterStarts.push(0);
  } else if (chapterStarts[0] > 0) {
    const prefix = text.substring(0, chapterStarts[0]);
    if (prefix.trim().length > 0) {
      chapterStarts.unshift(0);
    }
  }

  const chapterTexts: string[] = [];
  const htmlParts: string[] = [];
  for (let i = 0; i < chapterStarts.length; i++) {
    const start = chapterStarts[i];
    const end = i + 1 < chapterStarts.length ? chapterStarts[i + 1] : text.length;
    const chapterText = text.substring(start, end);
    if (chapterText.trim().length === 0) {
      continue;
    }
    // The anchor index counts the chapters that were actually rendered, so the
    // section ids and `book.chapters` stay aligned even when a chapter is
    // dropped for being blank.
    const anchorId = 'txt-h-' + chapterTexts.length;
    const firstNewline = chapterText.indexOf('\n');
    const firstLine = firstNewline >= 0 ? chapterText.substring(0, firstNewline) : chapterText;
    let inner = '';
    if (HtmlText.isChapterHeading(firstLine)) {
      const rest = firstNewline >= 0 ? chapterText.substring(firstNewline + 1) : '';
      const headingHtml = '<h2 class="ch-heading">' + HtmlText.escape(firstLine.trim()) + '</h2>';
      const bodyHtml = HtmlText.paragraphsHtml(rest);
      inner = bodyHtml.length > 0 ? headingHtml + '\n' + bodyHtml : headingHtml;
    } else {
      inner = HtmlText.paragraphsHtml(chapterText);
    }
    htmlParts.push('<section class="txt-chapter" id="' + anchorId + '">' + inner + '</section>');
    chapterTexts.push(chapterText);
  }

  book.html = htmlParts.join('\n');
  // The text model is a lossy projection of the rendered document: the HTML
  // renderer puts the heading in its own <h2 class="ch-heading"> and turns
  // body line breaks into <p>/<br/>, so the model text differs in whitespace
  // from DOM textContent. The chapter
  // sequence is one-to-one with `book.chapters` and the relative order inside
  // a chapter is preserved, which is what cross-end positioning needs.
  // Cross-end anchoring always goes through the `readText` anchor, never
  // through raw model offsets.
  book.textModel = HtmlText.buildTextModel(chapterTexts);
  let cursor = 0;
  for (let i = 0; i < chapterTexts.length; i++) {
    const link = new ChapterLink();
    link.title = HtmlText.chapterTitle(chapterTexts[i], '第 ' + (i + 1) + ' 章');
    link.anchorId = 'txt-h-' + i;
    link.progress = book.textModel.totalLength > 0 ? cursor / book.textModel.totalLength : 0;
    link.level = HtmlText.chapterHeadingLevel(chapterTexts[i]);
    link.locatorText = HtmlText.firstLine(chapterTexts[i], 60);
    book.chapters.push(link);
    cursor += chapterTexts[i].length;
  }
  return book;
}

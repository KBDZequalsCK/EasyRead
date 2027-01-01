/**
 * Format dispatch for the readers.
 *
 * Every client that renders a book from bytes has to make the same decision:
 * which renderer handles which format and which formats are ZIP based. That
 * decision is pure, so it lives in the shared core; the platform layers only
 * supply the bytes, the publisher-styles switch and the image loader.
 */
import { RenderedBook } from './BookTypes';
import { TextCodec } from './Bytes';
import { renderDOCX } from './DOCXRenderer';
import { renderEPUB } from './EpubParser';
import { renderFB2 } from './FB2Renderer';
import { renderMarkdown } from './MarkdownRenderer';
import { renderMOBI } from './MobiParser';
import { renderRTF } from './RTFRenderer';
import { renderTXT } from './TxtParser';
import { ZipArchive } from './ZipReader';

/**
 * The platform supplied parts of a render. The image loader is a callback so
 * the core never touches a file system of its own.
 */
export class RenderDispatchOptions {
  /** Whether an EPUB keeps the publisher stylesheets. */
  publisherStyles: boolean = false;
  /** Reads an image next to the book; returns null when it is missing. */
  imageLoader: ((relativePath: string) => Uint8Array | null) | null = null;
}

/** The formats the shared renderers can handle. */
const RENDERABLE_FORMATS: string[] =
  ['TXT', 'EPUB', 'MD', 'FB2', 'RTF', 'DOCX', 'MOBI', 'AZW', 'AZW3'];

function errorText(error: Object): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function failedRender(format: string, error: Object): RenderedBook {
  const book = new RenderedBook();
  book.error = format + ' 解析失败：' + errorText(error);
  return book;
}

/**
 * Whether the shared renderers can handle this format at all. A client uses
 * it to avoid touching the file for a format it cannot read.
 */
export function isRenderableFormat(format: string): boolean {
  return RENDERABLE_FORMATS.indexOf(format.toUpperCase()) >= 0;
}

/**
 * Renders a book from its bytes.
 *
 * TXT goes to the plain text renderer, EPUB and DOCX are ZIP archives opened
 * first, Markdown and FB2 are decoded as text, and MOBI (with its AZW
 * aliases) goes to the MOBI renderer. An unsupported format and a broken
 * archive both come back as a `RenderedBook` carrying an error instead of an
 * exception, so the reader can show the message.
 */
export function renderBookBytes(format: string, bytes: Uint8Array,
  options: RenderDispatchOptions): RenderedBook {
  const normalized = format.toUpperCase();
  try {
    if (normalized === 'TXT') {
      return renderTXT(bytes, '');
    }
    if (normalized === 'EPUB') {
      return renderEPUB(ZipArchive.open(bytes), options.publisherStyles);
    }
    if (normalized === 'MD') {
      const decoded = TextCodec.decodeDocument(bytes);
      const book = renderMarkdown(decoded.text, options.imageLoader);
      book.encodingWarning = decoded.warning;
      return book;
    }
    if (normalized === 'FB2') {
      const decoded = TextCodec.decodeDocument(bytes);
      const book = renderFB2(decoded.text);
      book.encodingWarning = decoded.warning;
      return book;
    }
    if (normalized === 'RTF') {
      return renderRTF(bytes);
    }
    if (normalized === 'DOCX') {
      return renderDOCX(ZipArchive.open(bytes));
    }
    if (normalized === 'MOBI' || normalized === 'AZW' || normalized === 'AZW3') {
      return renderMOBI(bytes);
    }
  } catch (error) {
    return failedRender(normalized, error);
  }
  const unsupported = new RenderedBook();
  unsupported.error = '暂不支持的格式：' + format;
  return unsupported;
}

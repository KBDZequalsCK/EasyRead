/**
 * Bridge-friendly render entry point for hosts (such as the macOS JavaScriptCore
 * bridge) that want HTML, styles, chapters and the cover image from one core
 * render pass without serializing the whole book text model by default.
 *
 * Lives in parser/ and depends only on parser modules (never imports sync/).
 */
import { AssetBlob, RenderedBook, TextModel } from './BookTypes';
import { RenderDispatchOptions, renderBookBytes } from './RenderDispatch';

/** Normalized chapter row safe to serialize directly with JSON.stringify. */
export class BridgeRenderChapter {
  title: string = '';
  level: number = 0;
  progress: number = 0;
  anchorId: string = '';
  locatorText: string = '';
  pageIndex: number = -1;
}

/**
 * Result of renderForBridge. All fields except coverBytes (a Uint8Array or null)
 * and textModel (null unless requested) are plain JSON-safe values.
 *
 * For plain JSON.stringify without a Uint8Array replacer, read `coverBase64`
 * (or stringify with a replacer) instead of serializing `coverBytes` directly.
 */
export class BridgeRenderResult {
  title: string = '';
  author: string = '';
  html: string = '';
  css: string = '';
  coverPath: string = '';
  encodingWarning: string = '';
  /** Non-empty when the renderer failed (renderBookBytes returns errors in book.error). */
  error: string = '';
  chapters: BridgeRenderChapter[] = [];
  /** Cover image bytes matched from assets by coverPath, or null when absent. */
  coverBytes: Uint8Array | null = null;
  /** Base64 of coverBytes, or '' when there is no cover. */
  coverBase64: string = '';
  /** MIME type of the matched cover asset, or '' when absent. */
  coverMime: string = '';
  /** True when the render produced a text model (regardless of includeTextModel). */
  hasTextModel: boolean = false;
  /** Text model total character count (0 when no text model). */
  textModelLength: number = 0;
  /** Only populated when renderForBridge is called with includeTextModel = true. */
  textModel: TextModel | null = null;
}

const BASE64_ALPHABET: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  let i = 0;
  while (i < len) {
    const b0 = bytes[i] & 0xFF;
    const b1 = i + 1 < len ? bytes[i + 1] & 0xFF : 0;
    const b2 = i + 2 < len ? bytes[i + 2] & 0xFF : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET.charAt((triple >>> 18) & 0x3F);
    out += BASE64_ALPHABET.charAt((triple >>> 12) & 0x3F);
    out += i + 1 < len ? BASE64_ALPHABET.charAt((triple >>> 6) & 0x3F) : '=';
    out += i + 2 < len ? BASE64_ALPHABET.charAt(triple & 0x3F) : '=';
    i += 3;
  }
  return out;
}

function normalizeFormat(format: string): string {
  let value = format.trim().toUpperCase();
  while (value.startsWith('.')) {
    value = value.substring(1);
  }
  return value === 'MARKDOWN' ? 'MD' : value;
}

function findCoverAsset(assets: AssetBlob[], coverPath: string): AssetBlob | null {
  if (coverPath.length === 0) {
    return null;
  }
  for (let i = 0; i < assets.length; i++) {
    if (assets[i].path === coverPath) {
      return assets[i];
    }
  }
  for (let i = 0; i < assets.length; i++) {
    if (assets[i].path.endsWith('/' + coverPath)) {
      return assets[i];
    }
  }
  return null;
}

/**
 * Renders book bytes through core's renderBookBytes and projects the fields a
 * host bridge needs.
 *
 * - `format`: case-insensitive extension or format name ('TXT', 'epub', 'md',
 *   'markdown', 'mobi', ...). PDF and CBZ are not rendered by core's text
 *   renderers; renderBookBytes returns an unsupported-format error in `error`.
 * - `bytes`: full file bytes.
 * - `publisherStyles`: keeps EPUB publisher CSS in `css` when true.
 * - `imageLoader`: optional relative image loader (used by Markdown images).
 * - `includeTextModel`: default false keeps `textModel` null so full book text
 *   is NOT serialized. Pass true when the bridge wants core's TextModel from
 *   this same pass without a second parse.
 *
 * `chapters` preserves `book.chapters` order with title, level, progress,
 * anchorId (plus locatorText and pageIndex already present on ChapterLink).
 */
export function renderForBridge(format: string, bytes: Uint8Array, publisherStyles: boolean,
  imageLoader: ((relativePath: string) => Uint8Array | null) | null = null,
  includeTextModel: boolean = false): BridgeRenderResult {
  const options = new RenderDispatchOptions();
  options.publisherStyles = publisherStyles;
  options.imageLoader = imageLoader;
  const book: RenderedBook = renderBookBytes(normalizeFormat(format), bytes, options);

  const result = new BridgeRenderResult();
  result.title = book.title;
  result.author = book.author;
  result.html = book.html;
  result.css = book.css;
  result.coverPath = book.coverPath;
  result.encodingWarning = book.encodingWarning;
  result.error = book.error;

  for (let i = 0; i < book.chapters.length; i++) {
    const source = book.chapters[i];
    const chapter = new BridgeRenderChapter();
    chapter.title = source.title;
    chapter.level = source.level;
    chapter.progress = source.progress;
    chapter.anchorId = source.anchorId;
    chapter.locatorText = source.locatorText;
    chapter.pageIndex = source.pageIndex;
    result.chapters.push(chapter);
  }

  const cover = findCoverAsset(book.assets, book.coverPath);
  if (cover !== null) {
    result.coverBytes = cover.bytes;
    result.coverBase64 = bytesToBase64(cover.bytes);
    result.coverMime = cover.mime;
  }

  result.hasTextModel = book.textModel !== null;
  result.textModelLength = book.textModel !== null ? book.textModel.totalLength : 0;
  result.textModel = includeTextModel ? book.textModel : null;
  return result;
}

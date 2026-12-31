/**
 * Entry point of the shared parser core.
 *
 * One source of truth for book parsing and the JSON codec. The HarmonyOS
 * app consumes it as a local module (easyread_core) and the Android app
 * bundles it with esbuild under the same name.
 */

export { AssetBlob, BookMeta, ChapterLink, ComicPageInfo, RenderedBook, RenderedComic, TextChapter, TextModel } from './src/main/ets/parser/BookTypes';
export { CORE_PARSER_VERSION } from './src/main/ets/parser/ParserVersion';
export { ByteBuffer, Bytes, TextCodec, TextDecodeResult } from './src/main/ets/parser/Bytes';
export { ImageSize, comicChapters, imageSize, isComicImage, renderCBZ } from './src/main/ets/parser/CbzParser';
export { renderDOCX } from './src/main/ets/parser/DOCXRenderer';
export { renderEPUB } from './src/main/ets/parser/EpubParser';
export { renderFB2 } from './src/main/ets/parser/FB2Renderer';
export { HtmlText } from './src/main/ets/parser/HtmlText';
export { inflateRaw } from './src/main/ets/parser/Inflate';
export { renderMarkdown } from './src/main/ets/parser/MarkdownRenderer';
export { isMOBI, renderMOBI } from './src/main/ets/parser/MobiParser';
export { renderRTF } from './src/main/ets/parser/RTFRenderer';
export { renderTXT } from './src/main/ets/parser/TxtParser';
export { HtmlSanitizer } from './src/main/ets/parser/HtmlSanitizer';
export { XmlAttr, XmlLite, XmlTag, baseName, dirName, resolvePath, stripExtension } from './src/main/ets/parser/XmlLite';
export { JsonCodec, JsonKind, JsonNode } from './src/main/ets/parser/ZenJson';
export { ZipArchive, ZipEntry, naturalCompare } from './src/main/ets/parser/ZipReader';
export { normalizeWebDavRoots, webDavUrl, WebDavRoots, WebDavUrlError } from './src/main/ets/sync/WebDavUrl';
export { WebDavClient, WebDavError, WebDavTransport, WebDavTransportSpec, WebDavTransportResponse, SnapshotInfo, RootManifestResource, SnapshotDigest } from './src/main/ets/sync/WebDavClient';
export { base64EncodeBytes, base64Utf8, propfindHrefs, utf8Decode, utf8Encode } from './src/main/ets/sync/Encoding';
export { BookFormats, ZenPositionPayload } from './src/main/ets/sync/ZenModels';
export { ZenTextLocator } from './src/main/ets/sync/ZenTextLocator';
export { SyncRules, ZenMatchBook, ZenPositionRequest } from './src/main/ets/sync/SyncRules';
export { SyncResult } from './src/main/ets/sync/ZenModels';
export { sha256Hex, sha256Text } from './src/main/ets/sync/Sha256';
export { deletionPath, resolveDeletions } from './src/main/ets/sync/DeletionRule';
export { collectTombstones, collectTombstonesFromRoot, isTombstoned, mergeTombstones, appendTombstone } from './src/main/ets/sync/TombstoneRule';
export { ZenSyncEngine, SyncHost, SyncBook, SyncProgressFn } from './src/main/ets/sync/ZenSyncEngine';
export { rebaseFiles, mergeSnapshotTombstones, entryIdentityKey } from './src/main/ets/sync/SyncRebase';

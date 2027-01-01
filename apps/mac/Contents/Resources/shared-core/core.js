var EasyReadCore = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // packages/core/Index.ts
  var Index_exports = {};
  __export(Index_exports, {
    ANDROID_READER_BRIDGE_SCRIPT: () => ANDROID_READER_BRIDGE_SCRIPT,
    AssetBlob: () => AssetBlob,
    BookFormats: () => BookFormats,
    BookMeta: () => BookMeta,
    BridgeRenderChapter: () => BridgeRenderChapter,
    BridgeRenderResult: () => BridgeRenderResult,
    ByteBuffer: () => ByteBuffer,
    Bytes: () => Bytes,
    CORE_PARSER_VERSION: () => CORE_PARSER_VERSION,
    CanonicalSignatureCache: () => CanonicalSignatureCache,
    ChapterLink: () => ChapterLink,
    ComicPageInfo: () => ComicPageInfo,
    DEFAULT_MAC_PAGER_SCRIPT_OPTIONS: () => DEFAULT_MAC_PAGER_SCRIPT_OPTIONS,
    DEFAULT_READER_BODY_CLOSE: () => DEFAULT_READER_BODY_CLOSE,
    DEFAULT_READER_BODY_OPEN: () => DEFAULT_READER_BODY_OPEN,
    DEFAULT_READER_SCRIPT_OPTIONS: () => DEFAULT_READER_SCRIPT_OPTIONS,
    DEFAULT_READER_VIEWPORT: () => DEFAULT_READER_VIEWPORT,
    HtmlSanitizer: () => HtmlSanitizer,
    HtmlText: () => HtmlText,
    ImageSize: () => ImageSize,
    JsonCodec: () => JsonCodec,
    JsonKind: () => JsonKind,
    JsonNode: () => JsonNode,
    LibraryRecoveryCandidate: () => LibraryRecoveryCandidate,
    LibraryRecoveryPlan: () => LibraryRecoveryPlan,
    RenderDispatchOptions: () => RenderDispatchOptions,
    RenderedBook: () => RenderedBook,
    RenderedComic: () => RenderedComic,
    RootManifestResource: () => RootManifestResource,
    SHARED_READER_SCRIPT: () => SHARED_READER_SCRIPT,
    SnapshotDigest: () => SnapshotDigest,
    SnapshotInfo: () => SnapshotInfo,
    SyncMatchIndex: () => SyncMatchIndex,
    SyncResult: () => SyncResult,
    SyncRules: () => SyncRules,
    TextChapter: () => TextChapter,
    TextCodec: () => TextCodec,
    TextDecodeResult: () => TextDecodeResult,
    TextModel: () => TextModel,
    WINDOWS_PAGER_SCRIPT: () => WINDOWS_PAGER_SCRIPT,
    WebDavClient: () => WebDavClient,
    WebDavError: () => WebDavError,
    WebDavRoots: () => WebDavRoots,
    WebDavTransportResponse: () => WebDavTransportResponse,
    WebDavTransportSpec: () => WebDavTransportSpec,
    WebDavUrlError: () => WebDavUrlError,
    XmlAttr: () => XmlAttr,
    XmlLite: () => XmlLite,
    XmlTag: () => XmlTag2,
    ZenMatchBook: () => ZenMatchBook,
    ZenPositionPayload: () => ZenPositionPayload,
    ZenPositionRequest: () => ZenPositionRequest,
    ZenSyncEngine: () => ZenSyncEngine,
    ZenTextLocator: () => ZenTextLocator,
    ZipArchive: () => ZipArchive,
    ZipEntry: () => ZipEntry,
    androidReaderCsp: () => androidReaderCsp,
    appendTombstone: () => appendTombstone,
    backupLibraryFileName: () => backupLibraryFileName,
    base64EncodeBytes: () => base64EncodeBytes,
    base64Utf8: () => base64Utf8,
    baseName: () => baseName,
    brokenLibraryFileName: () => brokenLibraryFileName,
    buildMacPagerScript: () => buildMacPagerScript,
    buildReaderCsp: () => buildReaderCsp,
    buildReaderCspMeta: () => buildReaderCspMeta,
    buildReaderScript: () => buildReaderScript,
    buildReaderScriptTag: () => buildReaderScriptTag,
    buildWindowsPagerScript: () => buildWindowsPagerScript,
    chooseLibraryRecovery: () => chooseLibraryRecovery,
    chooseLibraryRecoveryCandidate: () => chooseLibraryRecoveryCandidate,
    collectTombstones: () => collectTombstones,
    collectTombstonesFromRoot: () => collectTombstonesFromRoot,
    comicChapters: () => comicChapters,
    corruptLibraryFileName: () => corruptLibraryFileName,
    deletionPath: () => deletionPath,
    deletionSha: () => deletionSha,
    deletionShaPath: () => deletionShaPath,
    dirName: () => dirName,
    encodeReaderConfigScriptJson: () => encodeReaderConfigScriptJson,
    entryIdentityKey: () => entryIdentityKey,
    escapeHtmlText: () => escapeHtmlText,
    escapeHtmlTitle: () => escapeHtmlTitle,
    escapeReaderConfigScriptJson: () => escapeReaderConfigScriptJson,
    escapeStyleCloseTag: () => escapeStyleCloseTag,
    generateReaderNonce: () => generateReaderNonce,
    harmonyReaderCsp: () => harmonyReaderCsp,
    imageSize: () => imageSize,
    inflateRaw: () => inflateRaw,
    isComicImage: () => isComicImage,
    isDeletableObjectPath: () => isDeletableObjectPath,
    isMOBI: () => isMOBI,
    isRenderableFormat: () => isRenderableFormat,
    isTombstoned: () => isTombstoned,
    isValidLibraryJson: () => isValidLibraryJson,
    localFractionFromCloud: () => localFractionFromCloud,
    localFractionFromCloudEntry: () => localFractionFromCloudEntry,
    mergeSnapshotTombstones: () => mergeSnapshotTombstones,
    mergeTombstones: () => mergeTombstones,
    modelFromDomRoot: () => modelFromDomRoot,
    naturalCompare: () => naturalCompare,
    normalizeWebDavRoots: () => normalizeWebDavRoots,
    orphanBlobPaths: () => orphanBlobPaths,
    positionPayloadWithLocalAnchor: () => positionPayloadWithLocalAnchor,
    positionPercentFromLocal: () => positionPercentFromLocal,
    propfindHrefs: () => propfindHrefs,
    rebaseFiles: () => rebaseFiles,
    renameBackupLibraryFileName: () => renameBackupLibraryFileName,
    renderBookBytes: () => renderBookBytes,
    renderCBZ: () => renderCBZ,
    renderDOCX: () => renderDOCX,
    renderEPUB: () => renderEPUB,
    renderFB2: () => renderFB2,
    renderForBridge: () => renderForBridge,
    renderMOBI: () => renderMOBI,
    renderMarkdown: () => renderMarkdown,
    renderRTF: () => renderRTF,
    renderTXT: () => renderTXT,
    resolveDeletions: () => resolveDeletions,
    resolvePath: () => resolvePath,
    sha256Hex: () => sha256Hex,
    sha256Text: () => sha256Text,
    shouldPreserveCorruptInBak: () => shouldPreserveCorruptInBak,
    snapshotTombstoneList: () => snapshotTombstoneList,
    staleUnreferencedObjectPaths: () => staleUnreferencedObjectPaths,
    stripExtension: () => stripExtension,
    utf8Decode: () => utf8Decode,
    utf8Encode: () => utf8Encode,
    webDavUrl: () => webDavUrl,
    wrapReaderHtml: () => wrapReaderHtml
  });

  // packages/core/src/main/ets/parser/BookTypes.ts
  var ChapterLink = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "progress", 0);
      __publicField(this, "anchorId", "");
      __publicField(this, "locatorText", "");
      __publicField(this, "level", 0);
      __publicField(this, "pageIndex", -1);
    }
  };
  var TextChapter = class {
    constructor() {
      __publicField(this, "text", "");
      __publicField(this, "start", 0);
      __publicField(this, "length", 0);
    }
  };
  var TextModel = class {
    constructor() {
      __publicField(this, "chapters", []);
      __publicField(this, "totalLength", 0);
    }
  };
  var AssetBlob = class {
    constructor() {
      __publicField(this, "path", "");
      __publicField(this, "bytes", new Uint8Array(0));
      __publicField(this, "mime", "");
    }
  };
  var RenderedBook = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "author", "");
      __publicField(this, "html", "");
      __publicField(this, "css", "");
      __publicField(this, "chapters", []);
      __publicField(this, "textModel", null);
      __publicField(this, "assets", []);
      __publicField(this, "coverPath", "");
      __publicField(this, "error", "");
      __publicField(this, "encodingWarning", "");
    }
  };
  var ComicPageInfo = class {
    constructor() {
      __publicField(this, "index", 0);
      __publicField(this, "entryName", "");
      __publicField(this, "width", 0);
      __publicField(this, "height", 0);
      __publicField(this, "aspect", 1);
    }
  };
  var RenderedComic = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "pages", []);
      __publicField(this, "error", "");
    }
  };
  var BookMeta = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "author", "");
      __publicField(this, "format", "");
    }
  };

  // packages/core/src/main/ets/parser/ParserVersion.ts
  var CORE_PARSER_VERSION = "2027.01.01.1";

  // packages/core/src/main/ets/parser/Bytes.ts
  var Bytes = class _Bytes {
    static readU16LE(data, offset) {
      return data[offset] | data[offset + 1] << 8;
    }
    static readU16BE(data, offset) {
      return data[offset] << 8 | data[offset + 1];
    }
    static readU24LE(data, offset) {
      return data[offset] | data[offset + 1] << 8 | data[offset + 2] << 16;
    }
    static readU32LE(data, offset) {
      return (data[offset] | data[offset + 1] << 8 | data[offset + 2] << 16 | data[offset + 3] << 24) >>> 0;
    }
    static readU32BE(data, offset) {
      return (data[offset] << 24 | data[offset + 1] << 16 | data[offset + 2] << 8 | data[offset + 3]) >>> 0;
    }
    static readI32LE(data, offset) {
      return data[offset] | data[offset + 1] << 8 | data[offset + 2] << 16 | data[offset + 3] << 24;
    }
    static readI64LE(data, offset) {
      const low = _Bytes.readU32LE(data, offset);
      const high = _Bytes.readI32LE(data, offset + 4);
      return high * 4294967296 + low;
    }
    static indexOf(data, signature, from, to) {
      const n = signature.length;
      const limit = Math.min(to, data.length) - n;
      for (let i = Math.max(0, from); i <= limit; i++) {
        let match = true;
        for (let j = 0; j < n; j++) {
          if (data[i + j] !== signature[j]) {
            match = false;
            break;
          }
        }
        if (match) {
          return i;
        }
      }
      return -1;
    }
    static concat(parts) {
      let total = 0;
      for (let i = 0; i < parts.length; i++) {
        total += parts[i].length;
      }
      const out = new Uint8Array(total);
      let cursor = 0;
      for (let i = 0; i < parts.length; i++) {
        out.set(parts[i], cursor);
        cursor += parts[i].length;
      }
      return out;
    }
    static slice(data, start, end) {
      return data.subarray(start, end);
    }
    static ascii(data, start, length) {
      let text = "";
      const end = Math.min(data.length, start + length);
      for (let i = start; i < end; i++) {
        text += String.fromCharCode(data[i]);
      }
      return text;
    }
  };
  var TextDecodeResult = class {
    constructor() {
      __publicField(this, "text", "");
      __publicField(this, "encoding", "");
      __publicField(this, "usedFallback", false);
      /** Ready-to-display warning for the reader UI, empty when nothing degraded. */
      __publicField(this, "warning", "");
    }
  };
  var _TextCodec = class _TextCodec {
    /**
     * Strict WHATWG UTF-8 decoding: overlong forms, UTF-16 surrogates and code
     * points above U+10FFFF are rejected, and U+FFFD grouping (reprocessing the
     * offending byte as a new sequence start, one replacement at EOF for an
     * incomplete sequence) matches new TextDecoder('utf-8').decode(bytes).
     */
    static decodeUtf8(data) {
      const chunks = [];
      let piece = [];
      const length = data.length;
      let i = 0;
      let bytesNeeded = 0;
      let bytesSeen = 0;
      let codePoint = 0;
      let lowerBoundary = 128;
      let upperBoundary = 191;
      while (i < length) {
        const byte = data[i];
        if (bytesNeeded === 0) {
          if (byte <= 127) {
            piece.push(String.fromCharCode(byte));
            i += 1;
          } else if (byte >= 194 && byte <= 223) {
            bytesNeeded = 1;
            codePoint = byte & 31;
            i += 1;
          } else if (byte >= 224 && byte <= 239) {
            if (byte === 224) {
              lowerBoundary = 160;
            } else if (byte === 237) {
              upperBoundary = 159;
            }
            bytesNeeded = 2;
            codePoint = byte & 15;
            i += 1;
          } else if (byte >= 240 && byte <= 244) {
            if (byte === 240) {
              lowerBoundary = 144;
            } else if (byte === 244) {
              upperBoundary = 143;
            }
            bytesNeeded = 3;
            codePoint = byte & 7;
            i += 1;
          } else {
            piece.push("\uFFFD");
            i += 1;
          }
        } else if (byte < lowerBoundary || byte > upperBoundary) {
          bytesNeeded = 0;
          bytesSeen = 0;
          codePoint = 0;
          lowerBoundary = 128;
          upperBoundary = 191;
          piece.push("\uFFFD");
        } else {
          lowerBoundary = 128;
          upperBoundary = 191;
          codePoint = codePoint << 6 | byte & 63;
          bytesSeen += 1;
          i += 1;
          if (bytesSeen === bytesNeeded) {
            piece.push(codePoint <= 65535 ? String.fromCharCode(codePoint) : String.fromCodePoint(codePoint));
            codePoint = 0;
            bytesNeeded = 0;
            bytesSeen = 0;
          }
        }
        if (piece.length >= _TextCodec.CHUNK_SIZE) {
          chunks.push(piece.join(""));
          piece = [];
        }
      }
      if (bytesNeeded !== 0) {
        piece.push("\uFFFD");
      }
      if (piece.length > 0) {
        chunks.push(piece.join(""));
      }
      return chunks.join("");
    }
    static decodeUtf16(data, littleEndian) {
      const chunks = [];
      let piece = [];
      for (let i = 0; i + 1 < data.length; i += 2) {
        const value = littleEndian ? data[i] | data[i + 1] << 8 : data[i] << 8 | data[i + 1];
        piece.push(String.fromCharCode(value));
        if (piece.length >= _TextCodec.CHUNK_SIZE) {
          chunks.push(piece.join(""));
          piece = [];
        }
      }
      if (piece.length > 0) {
        chunks.push(piece.join(""));
      }
      return chunks.join("");
    }
    static decodeLatin1(data) {
      const result = [];
      const chunk = 8192;
      for (let start = 0; start < data.length; start += chunk) {
        const end = Math.min(data.length, start + chunk);
        let text = "";
        for (let i = start; i < end; i++) {
          text += String.fromCharCode(data[i]);
        }
        result.push(text);
      }
      return result.join("");
    }
    /**
     * Decodes text with BOM detection. `encodingHint` is only consulted when the
     * bytes carry no BOM. Non-UTF-8 legacy encodings (GBK/GB18030/Big5 etc.) go
     * through the injected platform decoder and report usedFallback when that
     * decoder is missing, throws, or returns empty text for non-empty input.
     */
    static decodeWithInfo(data, encodingHint = "") {
      const result = new TextDecodeResult();
      if (data.length >= 3 && data[0] === 239 && data[1] === 187 && data[2] === 191) {
        result.text = _TextCodec.decodeUtf8(data.subarray(3));
        result.encoding = "utf-8";
        return result;
      }
      if (data.length >= 2 && data[0] === 255 && data[1] === 254) {
        result.text = _TextCodec.decodeUtf16(data.subarray(2), true);
        result.encoding = "utf-16le";
        return result;
      }
      if (data.length >= 2 && data[0] === 254 && data[1] === 255) {
        result.text = _TextCodec.decodeUtf16(data.subarray(2), false);
        result.encoding = "utf-16be";
        return result;
      }
      const normalized = encodingHint.trim().toLowerCase();
      if (normalized === "utf-16le") {
        result.text = _TextCodec.decodeUtf16(data, true);
        result.encoding = "utf-16le";
        return result;
      }
      if (normalized === "utf-16be") {
        result.text = _TextCodec.decodeUtf16(data, false);
        result.encoding = "utf-16be";
        return result;
      }
      if (normalized === "iso-8859-1" || normalized === "latin1" || normalized === "windows-1252") {
        result.text = _TextCodec.decodeLatin1(data);
        result.encoding = normalized;
        return result;
      }
      if (normalized === "" || normalized === "utf-8" || normalized === "utf8") {
        result.text = _TextCodec.decodeUtf8(data);
        result.encoding = "utf-8";
        return result;
      }
      if (_TextCodec.externalDecoder !== null) {
        try {
          const decoded = _TextCodec.externalDecoder(data, normalized);
          if (decoded.length > 0 || data.length === 0) {
            result.text = decoded;
            result.encoding = normalized;
            return result;
          }
        } catch (error) {
        }
      }
      result.text = _TextCodec.decodeUtf8(data);
      result.encoding = "utf-8";
      result.usedFallback = true;
      result.warning = _TextCodec.fallbackWarning(normalized);
      return result;
    }
    /**
     * The single warning wording for a decoding downgrade. Every parser that
     * falls back to UTF-8 reports it the same way, so the reader UI shows one
     * consistent message instead of one message per format.
     */
    static fallbackWarning(encoding) {
      const name = encoding.trim().toUpperCase();
      if (name === "GB18030") {
        return "\u5E73\u53F0\u4E0D\u652F\u6301 GBK/GB18030 \u89E3\u7801\uFF0C\u5DF2\u6309 UTF-8 \u5C1D\u8BD5\u89E3\u7801\uFF0C\u53EF\u80FD\u51FA\u73B0\u4E71\u7801";
      }
      return "\u5E73\u53F0\u4E0D\u652F\u6301 " + name + " \u89E3\u7801\uFF0C\u5DF2\u6309 UTF-8 \u5C1D\u8BD5\u89E3\u7801\uFF0C\u53EF\u80FD\u51FA\u73B0\u4E71\u7801";
    }
    /**
     * Decodes a document without an encoding hint: BOM first, then a UTF-8
     * validity probe, then GB18030 through the platform decoder.
     *
     * Formats whose bytes reach the renderer as a plain string (Markdown, FB2)
     * use this so a Chinese book stored in GBK is decoded correctly and a
     * missing platform decoder is reported through `warning`.
     */
    static decodeDocument(data) {
      const result = new TextDecodeResult();
      if (data.length >= 3 && data[0] === 239 && data[1] === 187 && data[2] === 191) {
        result.text = _TextCodec.decodeUtf8(data.subarray(3));
        result.encoding = "utf-8";
        return result;
      }
      if (data.length >= 2 && data[0] === 255 && data[1] === 254) {
        result.text = _TextCodec.decodeUtf16(data.subarray(2), true);
        result.encoding = "utf-16le";
        return result;
      }
      if (data.length >= 2 && data[0] === 254 && data[1] === 255) {
        result.text = _TextCodec.decodeUtf16(data.subarray(2), false);
        result.encoding = "utf-16be";
        return result;
      }
      if (_TextCodec.looksLikeUtf8(data)) {
        result.text = _TextCodec.decodeUtf8(data);
        result.encoding = "utf-8";
        return result;
      }
      return _TextCodec.decodeWithInfo(data, "gb18030");
    }
    static decode(data, encodingHint = "") {
      return _TextCodec.decodeWithInfo(data, encodingHint).text;
    }
    /** A generous UTF-8 validity probe used to choose a fallback for TXT files. */
    static looksLikeUtf8(data) {
      let i = 0;
      let suspicious = 0;
      let multibyte = 0;
      while (i < data.length) {
        const b = data[i];
        if (b < 128) {
          i += 1;
          continue;
        }
        let need = 0;
        if ((b & 224) === 192) {
          need = 1;
        } else if ((b & 240) === 224) {
          need = 2;
        } else if ((b & 248) === 240) {
          need = 3;
        } else {
          return false;
        }
        if (i + need >= data.length) {
          return false;
        }
        for (let j = 1; j <= need; j++) {
          if ((data[i + j] & 192) !== 128) {
            suspicious += 1;
            break;
          }
        }
        multibyte += 1;
        i += need + 1;
      }
      return suspicious * 20 < multibyte + 1;
    }
  };
  __publicField(_TextCodec, "CHUNK_SIZE", 8192);
  __publicField(_TextCodec, "externalDecoder", null);
  var TextCodec = _TextCodec;
  var ByteBuffer = class {
    constructor(capacity = 65536, maxBytes = 2147483647) {
      __publicField(this, "data");
      __publicField(this, "length", 0);
      __publicField(this, "maxBytes", 0);
      if (!isFinite(capacity) || capacity < 0 || !isFinite(maxBytes) || maxBytes < 0) {
        throw new Error("ByteBuffer: invalid capacity");
      }
      this.maxBytes = Math.min(Math.floor(maxBytes), 2147483647);
      const initial = Math.min(this.maxBytes, Math.max(16, Math.floor(capacity)));
      this.data = new Uint8Array(initial);
    }
    ensure(extra) {
      if (!isFinite(extra) || extra < 0 || Math.floor(extra) !== extra) {
        throw new Error("ByteBuffer: invalid size increment");
      }
      const needed = this.length + extra;
      if (needed > this.maxBytes) {
        throw new Error("ByteBuffer: capacity exceeds limit of " + this.maxBytes);
      }
      if (needed <= this.data.length) {
        return;
      }
      let capacity = Math.max(this.data.length, 16);
      while (capacity < needed) {
        capacity = Math.min(capacity * 2, this.maxBytes);
      }
      const next = new Uint8Array(capacity);
      next.set(this.data.subarray(0, this.length));
      this.data = next;
    }
    push(value) {
      this.ensure(1);
      this.data[this.length] = value;
      this.length += 1;
    }
    pushBytes(bytes) {
      this.ensure(bytes.length);
      this.data.set(bytes, this.length);
      this.length += bytes.length;
    }
    byteAtFromEnd(distance) {
      return this.data[this.length - distance];
    }
    get size() {
      return this.length;
    }
    toUint8Array() {
      return this.data.slice(0, this.length);
    }
  };

  // packages/core/src/main/ets/parser/Inflate.ts
  var LENGTH_BASE = [
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    11,
    13,
    15,
    17,
    19,
    23,
    27,
    31,
    35,
    43,
    51,
    59,
    67,
    83,
    99,
    115,
    131,
    163,
    195,
    227,
    258
  ];
  var LENGTH_EXTRA = [
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    2,
    2,
    2,
    2,
    3,
    3,
    3,
    3,
    4,
    4,
    4,
    4,
    5,
    5,
    5,
    5,
    0
  ];
  var DIST_BASE = [
    1,
    2,
    3,
    4,
    5,
    7,
    9,
    13,
    17,
    25,
    33,
    49,
    65,
    97,
    129,
    193,
    257,
    385,
    513,
    769,
    1025,
    1537,
    2049,
    3073,
    4097,
    6145,
    8193,
    12289,
    16385,
    24577
  ];
  var DIST_EXTRA = [
    0,
    0,
    0,
    0,
    1,
    1,
    2,
    2,
    3,
    3,
    4,
    4,
    5,
    5,
    6,
    6,
    7,
    7,
    8,
    8,
    9,
    9,
    10,
    10,
    11,
    11,
    12,
    12,
    13,
    13
  ];
  var CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  var BitReader = class {
    constructor(data) {
      __publicField(this, "data");
      __publicField(this, "position", 0);
      __publicField(this, "bitBuffer", 0);
      __publicField(this, "bitCount", 0);
      this.data = data;
    }
    readBits(count) {
      while (this.bitCount < count) {
        if (this.position >= this.data.length) {
          throw new Error("inflate: unexpected end of input");
        }
        this.bitBuffer |= this.data[this.position] << this.bitCount;
        this.position += 1;
        this.bitCount += 8;
      }
      const value = this.bitBuffer & (1 << count) - 1;
      this.bitBuffer >>>= count;
      this.bitCount -= count;
      return value;
    }
    readBit() {
      return this.readBits(1);
    }
    alignToByte() {
      this.bitBuffer = 0;
      this.bitCount = 0;
    }
    readBytes(count) {
      this.alignToByte();
      const start = this.position;
      this.position += count;
      if (this.position > this.data.length) {
        throw new Error("inflate: stored block exceeds input");
      }
      return this.data.subarray(start, this.position);
    }
    get remaining() {
      return this.data.length - this.position;
    }
  };
  var Huffman = class {
    constructor(lengths) {
      __publicField(this, "counts", new Int32Array(16));
      __publicField(this, "symbols");
      this.symbols = new Int32Array(lengths.length);
      for (let i = 0; i < lengths.length; i++) {
        this.counts[lengths[i]] += 1;
      }
      this.counts[0] = 0;
      const offsets = new Int32Array(16);
      for (let i = 1; i < 15; i++) {
        offsets[i + 1] = offsets[i] + this.counts[i];
      }
      for (let symbol = 0; symbol < lengths.length; symbol++) {
        const length = lengths[symbol];
        if (length !== 0) {
          this.symbols[offsets[length]] = symbol;
          offsets[length] += 1;
        }
      }
    }
    decode(reader) {
      let code = 0;
      let first = 0;
      let index = 0;
      for (let length = 1; length <= 15; length++) {
        code |= reader.readBit();
        const count = this.counts[length];
        if (code - first < count) {
          return this.symbols[index + (code - first)];
        }
        index += count;
        first = first + count << 1;
        code <<= 1;
      }
      throw new Error("inflate: invalid Huffman code");
    }
  };
  var fixedLiteralTable = null;
  var fixedDistanceTable = null;
  function fixedTables() {
    if (fixedLiteralTable === null || fixedDistanceTable === null) {
      const literalLengths = new Int32Array(288);
      for (let i = 0; i < 144; i++) {
        literalLengths[i] = 8;
      }
      for (let i = 144; i < 256; i++) {
        literalLengths[i] = 9;
      }
      for (let i = 256; i < 280; i++) {
        literalLengths[i] = 7;
      }
      for (let i = 280; i < 288; i++) {
        literalLengths[i] = 8;
      }
      const distanceLengths = new Int32Array(30);
      for (let i = 0; i < 30; i++) {
        distanceLengths[i] = 5;
      }
      fixedLiteralTable = new Huffman(literalLengths);
      fixedDistanceTable = new Huffman(distanceLengths);
    }
    return [fixedLiteralTable, fixedDistanceTable];
  }
  function inflateRaw(input, maxOutputBytes = 256 * 1024 * 1024) {
    if (!isFinite(maxOutputBytes) || maxOutputBytes < 0) {
      throw new Error("inflate: invalid maxOutputBytes");
    }
    const limit = Math.floor(maxOutputBytes);
    const reader = new BitReader(input);
    const initialCapacity = Math.min(limit, Math.max(65536, input.length * 3));
    const output = new ByteBuffer(initialCapacity, limit);
    let finalBlock = false;
    while (!finalBlock) {
      finalBlock = reader.readBit() === 1;
      const blockType = reader.readBits(2);
      if (blockType === 0) {
        reader.alignToByte();
        const length = reader.readBits(16);
        const complement = reader.readBits(16);
        if (((length ^ 65535) & 65535) !== complement) {
          throw new Error("inflate: invalid stored block length");
        }
        if (length > limit - output.size) {
          throw new Error("inflate: output exceeds maxOutputBytes limit (" + limit + ")");
        }
        output.pushBytes(reader.readBytes(length));
      } else if (blockType === 1) {
        const tables = fixedTables();
        inflateBlock(reader, output, tables[0], tables[1], limit);
      } else if (blockType === 2) {
        const literalCount = reader.readBits(5) + 257;
        const distanceCount = reader.readBits(5) + 1;
        const codeLengthCount = reader.readBits(4) + 4;
        const codeLengths = new Int32Array(19);
        for (let i = 0; i < codeLengthCount; i++) {
          codeLengths[CODE_LENGTH_ORDER[i]] = reader.readBits(3);
        }
        const codeLengthTable = new Huffman(codeLengths);
        const total = literalCount + distanceCount;
        const lengths = new Int32Array(total);
        let index = 0;
        while (index < total) {
          const symbol = codeLengthTable.decode(reader);
          if (symbol < 16) {
            lengths[index] = symbol;
            index += 1;
          } else if (symbol === 16) {
            if (index === 0) {
              throw new Error("inflate: repeat with no previous length");
            }
            const previous = lengths[index - 1];
            const repeat = 3 + reader.readBits(2);
            for (let i = 0; i < repeat && index < total; i++) {
              lengths[index] = previous;
              index += 1;
            }
          } else if (symbol === 17) {
            const repeat = 3 + reader.readBits(3);
            index += repeat;
          } else {
            const repeat = 11 + reader.readBits(7);
            index += repeat;
          }
        }
        if (index > total) {
          throw new Error("inflate: code length overflow");
        }
        const literalLengths = lengths.subarray(0, literalCount);
        const distanceLengths = lengths.subarray(literalCount);
        inflateBlock(reader, output, new Huffman(literalLengths), new Huffman(distanceLengths), limit);
      } else {
        throw new Error("inflate: invalid block type");
      }
    }
    return output.toUint8Array();
  }
  function inflateBlock(reader, output, literals, distances, maxOutputBytes) {
    while (true) {
      const symbol = literals.decode(reader);
      if (symbol < 256) {
        if (output.size >= maxOutputBytes) {
          throw new Error("inflate: output exceeds maxOutputBytes limit (" + maxOutputBytes + ")");
        }
        output.push(symbol);
        continue;
      }
      if (symbol === 256) {
        return;
      }
      const lengthIndex = symbol - 257;
      if (lengthIndex >= LENGTH_BASE.length) {
        throw new Error("inflate: invalid length symbol");
      }
      let length = LENGTH_BASE[lengthIndex];
      const lengthExtra = LENGTH_EXTRA[lengthIndex];
      if (lengthExtra > 0) {
        length += reader.readBits(lengthExtra);
      }
      const distanceSymbol = distances.decode(reader);
      if (distanceSymbol >= DIST_BASE.length) {
        throw new Error("inflate: invalid distance symbol");
      }
      let distance = DIST_BASE[distanceSymbol];
      const distanceExtra = DIST_EXTRA[distanceSymbol];
      if (distanceExtra > 0) {
        distance += reader.readBits(distanceExtra);
      }
      if (distance > output.size) {
        throw new Error("inflate: distance exceeds output");
      }
      if (length > maxOutputBytes - output.size) {
        throw new Error("inflate: output exceeds maxOutputBytes limit (" + maxOutputBytes + ")");
      }
      for (let i = 0; i < length; i++) {
        output.push(output.byteAtFromEnd(distance));
      }
    }
  }

  // packages/core/src/main/ets/parser/ZipReader.ts
  var ZipEntry = class {
    constructor() {
      __publicField(this, "name", "");
      __publicField(this, "method", 0);
      __publicField(this, "flags", 0);
      __publicField(this, "compressedSize", 0);
      __publicField(this, "uncompressedSize", 0);
      __publicField(this, "localHeaderOffset", 0);
      __publicField(this, "isDirectory", false);
    }
  };
  var _ZipArchive = class _ZipArchive {
    constructor(data, maxEntryBytes, maxTotalBytes, maxCompressionRatio) {
      __publicField(this, "data");
      __publicField(this, "entries", []);
      __publicField(this, "byName", /* @__PURE__ */ new Map());
      __publicField(this, "maxEntryBytes", _ZipArchive.DEFAULT_MAX_ENTRY_BYTES);
      __publicField(this, "maxTotalBytes", _ZipArchive.DEFAULT_MAX_TOTAL_BYTES);
      __publicField(this, "maxCompressionRatio", _ZipArchive.DEFAULT_MAX_COMPRESSION_RATIO);
      __publicField(this, "totalInflatedBytes", 0);
      /**
       * Set when an entry name could not be decoded with the platform decoder
       * (typically a GBK file name on a platform without a GBK decoder). The
       * renderers copy it into `RenderedBook.encodingWarning`.
       */
      __publicField(this, "encodingWarning", "");
      if (!isFinite(maxEntryBytes) || maxEntryBytes < 0 || !isFinite(maxTotalBytes) || maxTotalBytes < 0) {
        throw new Error("ZIP \u89E3\u538B\u9884\u7B97\u53C2\u6570\u975E\u6CD5");
      }
      if (!isFinite(maxCompressionRatio) || maxCompressionRatio <= 0) {
        throw new Error("ZIP \u538B\u7F29\u6BD4\u4E0A\u9650\u53C2\u6570\u975E\u6CD5");
      }
      this.data = data;
      this.maxEntryBytes = Math.floor(maxEntryBytes);
      this.maxTotalBytes = Math.floor(maxTotalBytes);
      this.maxCompressionRatio = maxCompressionRatio;
    }
    static open(data, maxEntryBytes = _ZipArchive.DEFAULT_MAX_ENTRY_BYTES, maxTotalBytes = _ZipArchive.DEFAULT_MAX_TOTAL_BYTES, maxCompressionRatio = _ZipArchive.DEFAULT_MAX_COMPRESSION_RATIO) {
      const archive = new _ZipArchive(data, maxEntryBytes, maxTotalBytes, maxCompressionRatio);
      archive.readCentralDirectory();
      return archive;
    }
    readCentralDirectory() {
      const minimum = Math.max(0, this.data.length - 66e3);
      let eocd = -1;
      for (let i = this.data.length - 22; i >= minimum; i--) {
        if (this.data[i] === 80 && this.data[i + 1] === 75 && this.data[i + 2] === 5 && this.data[i + 3] === 6) {
          eocd = i;
          break;
        }
      }
      if (eocd < 0 || eocd + 22 > this.data.length) {
        throw new Error("\u4E0D\u662F\u6709\u6548\u7684 ZIP \u6587\u4EF6");
      }
      const diskNumber = Bytes.readU16LE(this.data, eocd + 4);
      const directoryDisk = Bytes.readU16LE(this.data, eocd + 6);
      const diskCount = Bytes.readU16LE(this.data, eocd + 8);
      let count = Bytes.readU16LE(this.data, eocd + 10);
      let directorySize = Bytes.readU32LE(this.data, eocd + 12);
      let directoryOffset = Bytes.readU32LE(this.data, eocd + 16);
      const useZip64 = count === 65535 || directorySize === 4294967295 || directoryOffset === 4294967295;
      if (useZip64) {
        const locator = eocd - 20;
        if (locator >= 0 && Bytes.readU32LE(this.data, locator) === 117853008) {
          const zip64Offset = Bytes.readI64LE(this.data, locator + 8);
          if (zip64Offset >= 0 && zip64Offset + 56 <= this.data.length && Bytes.readU32LE(this.data, zip64Offset) === 101075792) {
            count = Bytes.readI64LE(this.data, zip64Offset + 32);
            directorySize = Bytes.readI64LE(this.data, zip64Offset + 40);
            directoryOffset = Bytes.readI64LE(this.data, zip64Offset + 48);
          }
        }
      }
      if (!useZip64 && (diskNumber !== 0 || directoryDisk !== 0 || diskCount !== count)) {
        throw new Error("\u4E0D\u652F\u6301\u5206\u5377 ZIP \u6216\u5206\u5377\u4FE1\u606F\u635F\u574F");
      }
      if (!isFinite(count) || count < 0 || Math.floor(count) !== count || !isFinite(directorySize) || directorySize < 0 || !isFinite(directoryOffset) || directoryOffset < 0 || directoryOffset > this.data.length || directorySize > this.data.length - directoryOffset) {
        throw new Error("ZIP \u4E2D\u592E\u76EE\u5F55\u8D85\u51FA\u6587\u4EF6\u8303\u56F4");
      }
      const directoryLimit = directoryOffset + directorySize;
      if (count > Math.floor((directoryLimit - directoryOffset) / 46)) {
        throw new Error("ZIP \u6761\u76EE\u6570\u91CF\u8D85\u51FA\u4E2D\u592E\u76EE\u5F55\u5BB9\u91CF");
      }
      let cursor = directoryOffset;
      for (let index = 0; index < count; index++) {
        if (cursor < directoryOffset || cursor + 46 > directoryLimit || cursor + 46 > this.data.length) {
          throw new Error("ZIP \u4E2D\u592E\u76EE\u5F55\u6761\u76EE\u8D8A\u754C");
        }
        if (Bytes.readU32LE(this.data, cursor) !== 33639248) {
          throw new Error("ZIP \u4E2D\u592E\u76EE\u5F55\u7B7E\u540D\u9519\u8BEF");
        }
        const entry = new ZipEntry();
        entry.flags = Bytes.readU16LE(this.data, cursor + 8);
        entry.method = Bytes.readU16LE(this.data, cursor + 10);
        entry.compressedSize = Bytes.readU32LE(this.data, cursor + 20);
        entry.uncompressedSize = Bytes.readU32LE(this.data, cursor + 24);
        const nameLength = Bytes.readU16LE(this.data, cursor + 28);
        const extraLength = Bytes.readU16LE(this.data, cursor + 30);
        const commentLength = Bytes.readU16LE(this.data, cursor + 32);
        entry.localHeaderOffset = Bytes.readU32LE(this.data, cursor + 42);
        const recordEnd = cursor + 46 + nameLength + extraLength + commentLength;
        if (recordEnd < cursor || recordEnd > directoryLimit || recordEnd > this.data.length) {
          throw new Error("ZIP \u4E2D\u592E\u76EE\u5F55\u5B57\u6BB5\u957F\u5EA6\u8D8A\u754C");
        }
        const nameBytes = this.data.subarray(cursor + 46, cursor + 46 + nameLength);
        entry.name = this.decodeName(nameBytes, entry.flags);
        if (entry.compressedSize === 4294967295 || entry.uncompressedSize === 4294967295 || entry.localHeaderOffset === 4294967295) {
          this.applyZip64Extra(entry, cursor + 46 + nameLength, extraLength);
        }
        if (entry.compressedSize < 0 || entry.uncompressedSize < 0 || entry.localHeaderOffset < 0) {
          throw new Error("ZIP \u6761\u76EE\u5927\u5C0F\u6216\u504F\u79FB\u975E\u6CD5");
        }
        entry.isDirectory = entry.name.endsWith("/");
        this.entries.push(entry);
        if (!entry.isDirectory) {
          this.byName.set(entry.name, entry);
          const lower = entry.name.toLowerCase();
          if (!this.byName.has(lower)) {
            this.byName.set(lower, entry);
          }
        }
        cursor = recordEnd;
      }
    }
    applyZip64Extra(entry, start, length) {
      let cursor = start;
      const end = start + length;
      while (cursor + 4 <= end) {
        const headerId = Bytes.readU16LE(this.data, cursor);
        const size = Bytes.readU16LE(this.data, cursor + 2);
        if (headerId === 1) {
          let field = cursor + 4;
          if (entry.uncompressedSize === 4294967295 && field + 8 <= end) {
            entry.uncompressedSize = Bytes.readI64LE(this.data, field);
            field += 8;
          }
          if (entry.compressedSize === 4294967295 && field + 8 <= end) {
            entry.compressedSize = Bytes.readI64LE(this.data, field);
            field += 8;
          }
          if (entry.localHeaderOffset === 4294967295 && field + 8 <= end) {
            entry.localHeaderOffset = Bytes.readI64LE(this.data, field);
          }
          return;
        }
        cursor += 4 + size;
      }
    }
    /**
     * Decodes an entry name. The UTF-8 flag (bit 11) wins, then a UTF-8
     * heuristic, then the platform GBK decoder for Chinese archives.
     *
     * The platform decoder is allowed to fail: a throwing decoder must not make
     * the whole archive unopenable, so the raw bytes are decoded as Latin-1
     * (the historic ZIP fallback) and the degradation is reported through
     * `encodingWarning`.
     */
    decodeName(bytes, flags) {
      const utf8Flag = (flags & 2048) !== 0;
      if (utf8Flag || TextCodec.looksLikeUtf8(bytes)) {
        return TextCodec.decodeUtf8(bytes);
      }
      if (TextCodec.externalDecoder !== null) {
        try {
          const decoded = TextCodec.externalDecoder(bytes, "gbk");
          if (decoded.length > 0 || bytes.length === 0) {
            return decoded;
          }
        } catch (error) {
        }
      }
      this.noteEncodingFallback("GBK");
      return TextCodec.decodeLatin1(bytes);
    }
    noteEncodingFallback(encoding) {
      if (this.encodingWarning.length > 0) {
        return;
      }
      this.encodingWarning = "ZIP \u5185\u6587\u4EF6\u540D\u4E0D\u662F UTF-8\uFF0C\u5E73\u53F0\u4E0D\u652F\u6301 " + encoding + " \u89E3\u7801\uFF0C\u6587\u4EF6\u540D\u53EF\u80FD\u4E71\u7801";
    }
    get count() {
      return this.entries.length;
    }
    find(name) {
      const direct = this.byName.get(name);
      if (direct !== void 0) {
        return direct;
      }
      const lower = this.byName.get(name.toLowerCase());
      return lower !== void 0 ? lower : null;
    }
    has(name) {
      return this.find(name) !== null;
    }
    /** Inflates one entry. Stored and deflated entries are both supported. */
    readEntry(entry) {
      if ((entry.flags & 1) !== 0) {
        throw new Error("\u52A0\u5BC6\u7684 ZIP \u6761\u76EE\u6682\u4E0D\u652F\u6301");
      }
      if (!isFinite(entry.compressedSize) || entry.compressedSize < 0 || !isFinite(entry.uncompressedSize) || entry.uncompressedSize < 0) {
        throw new Error("ZIP \u6761\u76EE\u5927\u5C0F\u975E\u6CD5");
      }
      const offset = entry.localHeaderOffset;
      if (offset < 0 || offset + 30 > this.data.length || Bytes.readU32LE(this.data, offset) !== 67324752) {
        throw new Error("ZIP \u672C\u5730\u6587\u4EF6\u5934\u635F\u574F");
      }
      const nameLength = Bytes.readU16LE(this.data, offset + 26);
      const extraLength = Bytes.readU16LE(this.data, offset + 28);
      const dataStart = offset + 30 + nameLength + extraLength;
      const dataEnd = dataStart + entry.compressedSize;
      if (dataStart < offset || dataEnd < dataStart || dataStart > this.data.length || dataEnd > this.data.length) {
        throw new Error("ZIP \u6761\u76EE\u8D85\u51FA\u6587\u4EF6\u8303\u56F4");
      }
      const remainingBudget = this.maxTotalBytes - this.totalInflatedBytes;
      if (remainingBudget < 0) {
        throw new Error("ZIP \u7D2F\u8BA1\u89E3\u538B\u9884\u7B97\u8D85\u9650");
      }
      const maxAllowed = Math.min(this.maxEntryBytes, remainingBudget);
      if (entry.uncompressedSize > maxAllowed) {
        throw new Error("ZIP \u6761\u76EE\u89E3\u538B\u5927\u5C0F\u8D85\u51FA\u9884\u7B97\u4E0A\u9650");
      }
      if (entry.method === 8 && this.exceedsCompressionRatio(entry.uncompressedSize, entry.compressedSize)) {
        throw new Error("ZIP \u6761\u76EE\u538B\u7F29\u6BD4\u8D85\u8FC7\u4E0A\u9650\uFF08\u7591\u4F3C\u538B\u7F29\u70B8\u5F39\uFF09");
      }
      const payload = this.data.subarray(dataStart, dataEnd);
      if (entry.method === 0) {
        if (entry.uncompressedSize > 0 && payload.length !== entry.uncompressedSize) {
          throw new Error("ZIP \u89E3\u538B\u957F\u5EA6\u4E0D\u4E00\u81F4");
        }
        if (payload.length > maxAllowed) {
          throw new Error("ZIP \u6761\u76EE\u89E3\u538B\u5927\u5C0F\u8D85\u51FA\u9884\u7B97\u4E0A\u9650");
        }
        this.totalInflatedBytes += payload.length;
        return payload.slice();
      }
      if (entry.method === 8) {
        const inflated = inflateRaw(payload, maxAllowed);
        if (entry.uncompressedSize > 0 && inflated.length !== entry.uncompressedSize) {
          throw new Error("ZIP \u89E3\u538B\u957F\u5EA6\u4E0D\u4E00\u81F4");
        }
        if (this.exceedsCompressionRatio(inflated.length, payload.length)) {
          throw new Error("ZIP \u6761\u76EE\u538B\u7F29\u6BD4\u8D85\u8FC7\u4E0A\u9650\uFF08\u7591\u4F3C\u538B\u7F29\u70B8\u5F39\uFF09");
        }
        this.totalInflatedBytes += inflated.length;
        return inflated;
      }
      throw new Error("\u4E0D\u652F\u6301\u7684 ZIP \u538B\u7F29\u65B9\u5F0F\uFF1A" + entry.method);
    }
    /**
     * True when the entry inflates more than the allowed ratio. Small entries
     * are exempt so that legitimate high-compression text is never rejected.
     */
    exceedsCompressionRatio(uncompressedSize, compressedSize) {
      if (uncompressedSize <= _ZipArchive.RATIO_GUARD_MIN_BYTES) {
        return false;
      }
      return uncompressedSize > Math.max(compressedSize, 1) * this.maxCompressionRatio;
    }
    read(name) {
      const entry = this.find(name);
      if (entry === null) {
        return null;
      }
      return this.readEntry(entry);
    }
    readText(name) {
      const bytes = this.read(name);
      if (bytes === null) {
        return null;
      }
      return TextCodec.decode(bytes);
    }
    names() {
      const result = [];
      for (let i = 0; i < this.entries.length; i++) {
        if (!this.entries[i].isDirectory) {
          result.push(this.entries[i].name);
        }
      }
      return result;
    }
  };
  __publicField(_ZipArchive, "DEFAULT_MAX_ENTRY_BYTES", 256 * 1024 * 1024);
  __publicField(_ZipArchive, "DEFAULT_MAX_TOTAL_BYTES", 1536 * 1024 * 1024);
  /**
   * Compression-ratio guard: an entry that inflates more than 200x its
   * compressed size is a decompression bomb, not a book. Same limit as the
   * macOS native reader so both ends accept exactly the same archives.
   */
  __publicField(_ZipArchive, "DEFAULT_MAX_COMPRESSION_RATIO", 200);
  /**
   * The ratio guard only applies to entries above this decompressed size, so
   * legitimately tiny high-compression text (a 2 KB chapter that inflates to
   * 400 KB) is never rejected.
   */
  __publicField(_ZipArchive, "RATIO_GUARD_MIN_BYTES", 32 * 1024 * 1024);
  var ZipArchive = _ZipArchive;
  function naturalCompare(a, b) {
    const left = a.toLowerCase();
    const right = b.toLowerCase();
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) {
      const ca = left.charCodeAt(i);
      const cb = right.charCodeAt(j);
      if (ca >= 48 && ca <= 57 && cb >= 48 && cb <= 57) {
        let startA = i;
        let startB = j;
        while (i < left.length && left.charCodeAt(i) >= 48 && left.charCodeAt(i) <= 57) {
          i++;
        }
        while (j < right.length && right.charCodeAt(j) >= 48 && right.charCodeAt(j) <= 57) {
          j++;
        }
        const na = parseInt(left.substring(startA, i), 10);
        const nb = parseInt(right.substring(startB, j), 10);
        if (na !== nb) {
          return na - nb;
        }
        continue;
      }
      if (ca !== cb) {
        return ca - cb;
      }
      i++;
      j++;
    }
    return left.length - right.length;
  }

  // packages/core/src/main/ets/parser/CbzParser.ts
  var IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"];
  function isComicImage(name) {
    const lower = name.toLowerCase();
    if (lower.indexOf("__macosx/") === 0 || lower.indexOf(".") === 0) {
      return false;
    }
    for (let i = 0; i < IMAGE_EXTENSIONS.length; i++) {
      if (lower.endsWith(IMAGE_EXTENSIONS[i])) {
        return true;
      }
    }
    return false;
  }
  function renderCBZ(zip, title) {
    const comic = new RenderedComic();
    comic.title = title;
    const names = [];
    for (let i = 0; i < zip.entries.length; i++) {
      const entry = zip.entries[i];
      if (!entry.isDirectory && isComicImage(entry.name)) {
        names.push(entry.name);
      }
    }
    names.sort((a, b) => naturalCompare(a, b));
    for (let i = 0; i < names.length; i++) {
      const page = new ComicPageInfo();
      page.index = i;
      page.entryName = names[i];
      comic.pages.push(page);
    }
    if (comic.pages.length === 0) {
      comic.error = "\u8FD9\u672C CBZ \u91CC\u6CA1\u6709\u56FE\u7247\u9875";
    }
    return comic;
  }
  function comicChapters(comic) {
    const links = [];
    for (let i = 0; i < comic.pages.length; i++) {
      const link = new ChapterLink();
      link.title = "\u7B2C " + (i + 1) + " \u9875";
      link.pageIndex = i;
      link.progress = comic.pages.length > 0 ? i / comic.pages.length : 0;
      links.push(link);
    }
    return links;
  }
  var ImageSize = class {
    constructor() {
      __publicField(this, "width", 0);
      __publicField(this, "height", 0);
    }
  };
  function imageSize(bytes) {
    const size = new ImageSize();
    if (bytes.length >= 24 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) {
      size.width = (bytes[16] << 24 | bytes[17] << 16 | bytes[18] << 8 | bytes[19]) >>> 0;
      size.height = (bytes[20] << 24 | bytes[21] << 16 | bytes[22] << 8 | bytes[23]) >>> 0;
      return size;
    }
    if (bytes.length >= 10 && bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70) {
      size.width = bytes[6] | bytes[7] << 8;
      size.height = bytes[8] | bytes[9] << 8;
      return size;
    }
    if (bytes.length >= 30 && bytes[0] === 66 && bytes[1] === 77) {
      size.width = (bytes[18] | bytes[19] << 8 | bytes[20] << 16 | bytes[21] << 24) >>> 0;
      size.height = (bytes[22] | bytes[23] << 8 | bytes[24] << 16 | bytes[25] << 24) >>> 0;
      return size;
    }
    if (bytes.length >= 30 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) {
      if (bytes[12] === 86 && bytes[13] === 80 && bytes[14] === 56 && bytes[15] === 88) {
        size.width = 1 + (bytes[24] | bytes[25] << 8 | bytes[26] << 16);
        size.height = 1 + (bytes[27] | bytes[28] << 8 | bytes[29] << 16);
        return size;
      }
      if (bytes[12] === 86 && bytes[13] === 80 && bytes[14] === 56 && bytes[15] === 32 && bytes.length >= 30) {
        size.width = (bytes[26] | bytes[27] << 8) & 16383;
        size.height = (bytes[28] | bytes[29] << 8) & 16383;
        return size;
      }
    }
    if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216) {
      let offset = 2;
      while (offset + 9 < bytes.length) {
        if (bytes[offset] !== 255) {
          offset++;
          continue;
        }
        const marker = bytes[offset + 1];
        if (marker === 216 || marker === 1 || marker >= 208 && marker <= 215) {
          offset += 2;
          continue;
        }
        if (offset + 4 > bytes.length) {
          break;
        }
        const length = bytes[offset + 2] << 8 | bytes[offset + 3];
        if (length < 2) {
          break;
        }
        const isSof = marker >= 192 && marker <= 207 && marker !== 196 && marker !== 200 && marker !== 204;
        if (isSof && offset + 9 <= bytes.length) {
          size.height = bytes[offset + 5] << 8 | bytes[offset + 6];
          size.width = bytes[offset + 7] << 8 | bytes[offset + 8];
          return size;
        }
        offset += 2 + length;
      }
    }
    return size;
  }

  // packages/core/src/main/ets/parser/HtmlSanitizer.ts
  function stringSet(items) {
    const set = /* @__PURE__ */ new Set();
    for (let i = 0; i < items.length; i++) {
      set.add(items[i]);
    }
    return set;
  }
  function stringMap(entries) {
    const map = /* @__PURE__ */ new Map();
    for (let i = 0; i < entries.length; i++) {
      map.set(entries[i][0], entries[i][1]);
    }
    return map;
  }
  var TOKEN_TEXT = 1;
  var TOKEN_OPEN = 2;
  var TOKEN_CLOSE = 3;
  var DROP_CONTENTS = stringSet([
    "script",
    "iframe",
    "object",
    "embed",
    "form",
    "link",
    "meta",
    "base",
    "style",
    "applet",
    "frame",
    "frameset",
    "portal",
    "fencedframe",
    "template",
    "noscript",
    "svg",
    "math",
    "audio",
    "video",
    "source",
    "track",
    "canvas",
    "input",
    "button",
    "select",
    "textarea",
    "option",
    "optgroup",
    "head"
  ]);
  var RAW_TEXT_DROP = stringSet([
    "script",
    "style",
    "iframe",
    "textarea",
    "noscript"
  ]);
  var VOID_TAGS = stringSet([
    "area",
    "base",
    "br",
    "col",
    "embed",
    "frame",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr"
  ]);
  var ALLOWED_TAGS = stringSet([
    "article",
    "section",
    "div",
    "span",
    "p",
    "br",
    "hr",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "em",
    "strong",
    "b",
    "i",
    "u",
    "s",
    "strike",
    "sub",
    "sup",
    "small",
    "big",
    "mark",
    "del",
    "ins",
    "code",
    "pre",
    "blockquote",
    "q",
    "cite",
    "abbr",
    "dfn",
    "time",
    "kbd",
    "samp",
    "var",
    "ruby",
    "rt",
    "rp",
    "bdi",
    "bdo",
    "wbr",
    "ul",
    "ol",
    "li",
    "dl",
    "dt",
    "dd",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    "caption",
    "colgroup",
    "col",
    "figure",
    "figcaption",
    "img",
    "picture",
    "a",
    "font",
    "center",
    "tt",
    "nobr",
    "nav",
    "aside",
    "header",
    "footer",
    "address",
    "details",
    "summary"
  ]);
  var GLOBAL_ATTRIBUTES = stringSet([
    "id",
    "class",
    "style",
    "title",
    "lang",
    "dir",
    "role"
  ]);
  var TAG_ATTRIBUTES = stringMap([
    ["a", "href target rel"],
    ["img", "src alt width height loading decoding poster"],
    ["ol", "start reversed type"],
    ["ul", "type"],
    ["li", "value"],
    ["td", "colspan rowspan headers"],
    ["th", "colspan rowspan headers scope"],
    ["col", "span"],
    ["colgroup", "span"],
    ["time", "datetime"],
    ["font", "color face size"],
    ["details", "open"]
  ]);
  var NAMED_ENTITIES = stringMap([
    ["amp", "&"],
    ["lt", "<"],
    ["gt", ">"],
    ["quot", '"'],
    ["apos", "'"],
    ["nbsp", "\xA0"],
    ["colon", ":"],
    ["Tab", "	"],
    ["NewLine", "\n"],
    ["copy", "\xA9"],
    ["reg", "\xAE"],
    ["AMP", "&"],
    ["LT", "<"],
    ["GT", ">"],
    ["QUOT", '"'],
    ["mdash", "\u2014"],
    ["ndash", "\u2013"],
    ["hellip", "\u2026"],
    ["ldquo", "\u201C"],
    ["rdquo", "\u201D"],
    ["lsquo", "\u2018"],
    ["rsquo", "\u2019"]
  ]);
  var LEGACY_NO_SEMICOLON = stringSet([
    "amp",
    "lt",
    "gt",
    "quot",
    "nbsp"
  ]);
  function safeCodePoint(codePoint) {
    if (!isFinite(codePoint) || codePoint <= 0 || codePoint > 1114111) {
      return 65533;
    }
    const value = Math.floor(codePoint);
    if (value < 55296 || value > 57343) {
      return value;
    }
    return 65533;
  }
  var HtmlToken = class {
    constructor() {
      __publicField(this, "type", TOKEN_TEXT);
      __publicField(this, "text", "");
      __publicField(this, "tag", "");
      __publicField(this, "attrStart", 0);
      __publicField(this, "attrEnd", 0);
      __publicField(this, "selfClosing", false);
      __publicField(this, "end", 0);
    }
  };
  var EntityMatch = class {
    constructor() {
      __publicField(this, "value", "");
      __publicField(this, "end", 0);
    }
  };
  var HtmlTokenReader = class {
    constructor(source) {
      __publicField(this, "source");
      __publicField(this, "cursor", 0);
      __publicField(this, "length");
      this.source = source;
      this.length = source.length;
    }
    next() {
      const source = this.source;
      const length = this.length;
      while (this.cursor < length) {
        const lt = source.indexOf("<", this.cursor);
        if (lt < 0) {
          const tail = source.substring(this.cursor);
          this.cursor = length;
          if (tail.length > 0) {
            const textToken = new HtmlToken();
            textToken.type = TOKEN_TEXT;
            textToken.text = tail;
            return textToken;
          }
          return null;
        }
        if (lt > this.cursor) {
          const text = source.substring(this.cursor, lt);
          this.cursor = lt;
          const textToken = new HtmlToken();
          textToken.type = TOKEN_TEXT;
          textToken.text = text;
          return textToken;
        }
        if (source.startsWith("<!--", lt)) {
          if (source.startsWith("<!-->", lt)) {
            this.cursor = lt + 5;
            continue;
          }
          if (source.startsWith("<!--->", lt)) {
            this.cursor = lt + 6;
            continue;
          }
          const close = source.indexOf("-->", lt + 4);
          this.cursor = close < 0 ? length : close + 3;
          continue;
        }
        if (source.startsWith("<![CDATA[", lt)) {
          const close = source.indexOf("]]>", lt + 9);
          this.cursor = close < 0 ? length : close + 3;
          continue;
        }
        if (source.startsWith("<?", lt)) {
          const close = source.indexOf(">", lt + 2);
          this.cursor = close < 0 ? length : close + 1;
          continue;
        }
        if (source.startsWith("<!", lt)) {
          this.cursor = skipHtmlDeclaration(source, lt + 2);
          continue;
        }
        if (source.startsWith("</", lt)) {
          const p = lt + 2;
          if (p < length && isAsciiAlphaCharCode(source.charCodeAt(p))) {
            const end = findHtmlTagEnd(source, p + 1);
            if (end < 0) {
              this.cursor = length;
              return null;
            }
            let nameEnd = p + 1;
            while (nameEnd < end && !isHtmlSpaceCharCode(source.charCodeAt(nameEnd)) && source.charAt(nameEnd) !== "/") {
              nameEnd += 1;
            }
            const rawName = source.substring(p, nameEnd).toLowerCase();
            const token = new HtmlToken();
            token.type = TOKEN_CLOSE;
            token.tag = localHtmlTagName(rawName);
            token.end = end + 1;
            this.cursor = end + 1;
            return token;
          }
          const close = source.indexOf(">", p);
          this.cursor = close < 0 ? length : close + 1;
          continue;
        }
        if (lt + 1 < length && isAsciiAlphaCharCode(source.charCodeAt(lt + 1))) {
          const p = lt + 1;
          const end = findHtmlTagEnd(source, p + 1);
          if (end < 0) {
            this.cursor = length;
            return null;
          }
          let nameEnd = p + 1;
          while (nameEnd < end && !isHtmlSpaceCharCode(source.charCodeAt(nameEnd)) && source.charAt(nameEnd) !== "/") {
            nameEnd += 1;
          }
          const rawName = source.substring(p, nameEnd).toLowerCase();
          const token = new HtmlToken();
          token.type = TOKEN_OPEN;
          token.tag = localHtmlTagName(rawName);
          token.attrStart = nameEnd;
          token.attrEnd = end;
          token.selfClosing = source.charAt(end - 1) === "/";
          token.end = end + 1;
          this.cursor = end + 1;
          return token;
        }
        const literalLt = new HtmlToken();
        literalLt.type = TOKEN_TEXT;
        literalLt.text = "&lt;";
        this.cursor = lt + 1;
        return literalLt;
      }
      return null;
    }
  };
  function isAsciiAlphaCharCode(code) {
    return code >= 65 && code <= 90 || code >= 97 && code <= 122;
  }
  function isHtmlSpaceCharCode(code) {
    return code === 32 || code === 9 || code === 10 || code === 12 || code === 13;
  }
  function findHtmlTagEnd(source, from) {
    const length = source.length;
    let quote = 0;
    for (let i = from; i < length; i++) {
      const code = source.charCodeAt(i);
      if (quote !== 0) {
        if (code === quote) {
          quote = 0;
        }
      } else if (code === 34 || code === 39) {
        quote = code;
      } else if (code === 62) {
        return i;
      }
    }
    return -1;
  }
  function skipHtmlDeclaration(xml, from) {
    const length = xml.length;
    let quote = 0;
    let bracketDepth = 0;
    for (let i = from; i < length; i++) {
      const code = xml.charCodeAt(i);
      if (quote !== 0) {
        if (code === quote) {
          quote = 0;
        }
        continue;
      }
      if (code === 34 || code === 39) {
        quote = code;
      } else if (code === 91) {
        bracketDepth += 1;
      } else if (code === 93) {
        if (bracketDepth > 0) {
          bracketDepth -= 1;
        }
      } else if (code === 62 && bracketDepth === 0) {
        return i + 1;
      }
    }
    return length;
  }
  function localHtmlTagName(lowerFullName) {
    const colon = lowerFullName.lastIndexOf(":");
    return colon >= 0 ? lowerFullName.substring(colon + 1) : lowerFullName;
  }
  var HtmlSanitizer = class _HtmlSanitizer {
    /**
     * Whitelists a final book-body fragment. Optional hooks run BEFORE url/style
     * checks so EPUB can rewrite local image src to extracted asset paths and
     * local style url(...) references; unsafe results are still rejected after.
     */
    static sanitizeBody(html, resolveResource = null, rewriteInlineCss = null) {
      if (html.length === 0) {
        return "";
      }
      const reader = new HtmlTokenReader(html);
      const out = [];
      const openStack = [];
      let token = reader.next();
      while (token !== null) {
        if (token.type === TOKEN_TEXT) {
          out.push(token.text);
          token = reader.next();
          continue;
        }
        const tag = token.tag;
        if (token.type === TOKEN_CLOSE) {
          let foundIndex = -1;
          for (let i = openStack.length - 1; i >= 0; i--) {
            if (openStack[i] === tag) {
              foundIndex = i;
              break;
            }
          }
          while (openStack.length > foundIndex && foundIndex >= 0) {
            const closed = openStack.pop();
            if (closed !== void 0) {
              out.push("</" + closed + ">");
            }
          }
          token = reader.next();
          continue;
        }
        if (DROP_CONTENTS.has(tag)) {
          if (!VOID_TAGS.has(tag)) {
            if (RAW_TEXT_DROP.has(tag)) {
              reader.cursor = _HtmlSanitizer.skipRawTextElement(html, reader.cursor, tag);
            } else {
              reader.cursor = _HtmlSanitizer.skipBalancedElement(reader, tag);
            }
          }
          token = reader.next();
          continue;
        }
        if (!ALLOWED_TAGS.has(tag)) {
          token = reader.next();
          continue;
        }
        out.push(_HtmlSanitizer.buildAllowedOpenTag(html, token, tag, resolveResource, rewriteInlineCss));
        if (!VOID_TAGS.has(tag)) {
          openStack.push(tag);
        }
        token = reader.next();
      }
      while (openStack.length > 0) {
        const closed = openStack.pop();
        if (closed !== void 0) {
          out.push("</" + closed + ">");
        }
      }
      return out.join("");
    }
    /**
     * Returns safe URL or '' (drop attribute). kind: 'link' or 'image' (or 'stylesheet').
     * Images allow relative paths, #fragments, whitelisted bitmap data: URLs,
     * remote https: URLs and plain http: only on loopback (127.0.0.1/localhost/[::1]).
     */
    static safeUrl(value, kind) {
      const original = value.trim();
      if (original.length === 0) {
        return "";
      }
      const normalized = _HtmlSanitizer.normalizedUrl(original);
      if (normalized.length === 0) {
        return "";
      }
      if (/^(?:javascript|vbscript|file|filesystem|about|chrome|chrome-extension|ms-appx|ms-local-stream|blob|view-source|mhtml):/i.test(normalized)) {
        return "";
      }
      if (/^data:/i.test(normalized)) {
        return kind === "image" && _HtmlSanitizer.isSafeImageDataUrl(normalized) ? original : "";
      }
      if (/^https:/i.test(normalized)) {
        return kind === "link" || kind === "image" ? original : "";
      }
      if (/^http:/i.test(normalized)) {
        if (kind === "link" || kind === "image" && _HtmlSanitizer.isLoopbackHttpUrl(normalized)) {
          return original;
        }
        return "";
      }
      if (/^(?:mailto|tel):/i.test(normalized)) {
        return kind === "link" ? original : "";
      }
      if (/^\/\//.test(normalized) || /^[\\]/.test(normalized)) {
        return "";
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(normalized)) {
        return "";
      }
      return original;
    }
    /** Returns safe inline CSS (comment-stripped) or '' to drop the style attribute. */
    static safeStyle(value) {
      const style = value;
      if (style.trim().length === 0) {
        return "";
      }
      const noComments = _HtmlSanitizer.stripCssComments(style);
      const decoded = _HtmlSanitizer.decodeCssEscapes(noComments);
      const compact = decoded.replace(/[\u0000-\u0020\u007f-\u009f]/g, "").toLowerCase();
      if (_HtmlSanitizer.hasActiveCss(compact)) {
        return "";
      }
      if (!_HtmlSanitizer.safeCssUrls(compact)) {
        return "";
      }
      return noComments;
    }
    /**
     * Sanitizes publisher stylesheet CSS: strips comments, removes all @import
     * rules (external and local), rewrites/filters url(...) targets, and drops
     * active CSS constructs. Typography and layout rules are preserved.
     */
    static sanitizeStylesheet(css, rewriteLocalUrl = null) {
      if (css.length === 0) {
        return "";
      }
      const noComments = _HtmlSanitizer.stripCssComments(css);
      const noImports = _HtmlSanitizer.removeCssImports(noComments);
      const withSafeUrls = _HtmlSanitizer.filterStylesheetUrls(noImports, rewriteLocalUrl);
      return _HtmlSanitizer.filterCssDeclarations(withSafeUrls);
    }
    /**
     * Drops individual dangerous declarations (expression(), javascript:, -moz-binding,
     * behavior:, @import, remote/non-image urls) while preserving surrounding safe
     * rules and keeping `{`/`}` delimiters balanced.
     */
    static filterCssDeclarations(css) {
      const out = [];
      const length = css.length;
      let segmentStart = 0;
      let i = 0;
      let quote = 0;
      let parens = 0;
      while (i < length) {
        const code = css.charCodeAt(i);
        const ch = css.charAt(i);
        if (quote !== 0) {
          if (ch === "\\") {
            i += 2;
            continue;
          }
          if (code === quote) {
            quote = 0;
          }
          i += 1;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = code;
          i += 1;
          continue;
        }
        if (ch === "(") {
          parens += 1;
          i += 1;
          continue;
        }
        if (ch === ")") {
          if (parens > 0) {
            parens -= 1;
          }
          i += 1;
          continue;
        }
        if (parens === 0 && (ch === ";" || ch === "{" || ch === "}")) {
          const segment = css.substring(segmentStart, i);
          const dangerous = _HtmlSanitizer.isDangerousCssFragment(segment);
          if (!dangerous) {
            out.push(segment, ch);
          } else if (ch === "{" || ch === "}") {
            out.push(ch);
          }
          segmentStart = i + 1;
        }
        i += 1;
      }
      const tail = css.substring(segmentStart);
      if (!_HtmlSanitizer.isDangerousCssFragment(tail)) {
        out.push(tail);
      }
      return out.join("");
    }
    static isDangerousCssFragment(segment) {
      if (segment.indexOf("(") < 0 && segment.indexOf("@") < 0 && segment.indexOf(":") < 0) {
        return false;
      }
      const compact = _HtmlSanitizer.decodeCssEscapes(segment).replace(/[\u0000-\u0020\u007f-\u009f]/g, "").toLowerCase();
      return _HtmlSanitizer.hasActiveCss(compact) || !_HtmlSanitizer.safeCssUrls(compact);
    }
    static hasActiveCss(compact) {
      return compact.indexOf("expression(") >= 0 || compact.indexOf("javascript:") >= 0 || compact.indexOf("vbscript:") >= 0 || compact.indexOf("-moz-binding") >= 0 || compact.indexOf("behavior:") >= 0 || compact.indexOf("@import") >= 0 || compact.indexOf("-o-link") >= 0;
    }
    static safeCssUrls(compact) {
      let pos = 0;
      while (pos < compact.length) {
        const u = compact.indexOf("url(", pos);
        if (u < 0) {
          break;
        }
        let innerStart = u + 4;
        while (innerStart < compact.length && (compact.charAt(innerStart) === '"' || compact.charAt(innerStart) === "'")) {
          innerStart += 1;
        }
        const closeParen = compact.indexOf(")", innerStart);
        const innerEnd = closeParen >= 0 ? closeParen : compact.length;
        let targetEnd = innerEnd;
        while (targetEnd > innerStart && (compact.charAt(targetEnd - 1) === '"' || compact.charAt(targetEnd - 1) === "'")) {
          targetEnd -= 1;
        }
        const target = compact.substring(innerStart, targetEnd);
        if (target.indexOf("http:") === 0 || target.indexOf("https:") === 0 || target.indexOf("//") === 0 || target.charAt(0) === "\\") {
          return false;
        }
        if (target.indexOf("data:") === 0 && !_HtmlSanitizer.isSafeImageDataUrl(target)) {
          return false;
        }
        pos = closeParen >= 0 ? closeParen + 1 : compact.length;
      }
      return true;
    }
    static filterStylesheetUrls(css, rewriteLocalUrl) {
      const lower = css.toLowerCase();
      const out = [];
      let copyFrom = 0;
      let pos = 0;
      while (pos < lower.length) {
        const u = lower.indexOf("url(", pos);
        if (u < 0) {
          break;
        }
        if (u > 0) {
          const prevCode = lower.charCodeAt(u - 1);
          if (prevCode >= 97 && prevCode <= 122 || prevCode >= 48 && prevCode <= 57 || prevCode === 45 || prevCode === 95) {
            pos = u + 4;
            continue;
          }
        }
        out.push(css.substring(copyFrom, u));
        let cursor = u + 4;
        while (cursor < css.length && _HtmlSanitizer.isCssSpace(css.charCodeAt(cursor))) {
          cursor += 1;
        }
        let quote = 0;
        if (cursor < css.length && (css.charAt(cursor) === '"' || css.charAt(cursor) === "'")) {
          quote = css.charCodeAt(cursor);
          cursor += 1;
        }
        const urlStart = cursor;
        while (cursor < css.length) {
          const code = css.charCodeAt(cursor);
          if (quote !== 0) {
            if (code === quote) {
              break;
            }
          } else if (code === 41 || _HtmlSanitizer.isCssSpace(code)) {
            break;
          }
          cursor += 1;
        }
        const rawUrl = css.substring(urlStart, cursor);
        let endOfToken = cursor;
        if (quote !== 0 && endOfToken < css.length && css.charCodeAt(endOfToken) === quote) {
          endOfToken += 1;
        }
        while (endOfToken < css.length && _HtmlSanitizer.isCssSpace(css.charCodeAt(endOfToken))) {
          endOfToken += 1;
        }
        if (endOfToken < css.length && css.charAt(endOfToken) === ")") {
          endOfToken += 1;
        }
        let mapped = rawUrl.trim();
        const lowered = mapped.toLowerCase();
        const isSpecial = lowered.startsWith("data:") || lowered.startsWith("http:") || lowered.startsWith("https:") || lowered.startsWith("#") || lowered.startsWith("//");
        if (rewriteLocalUrl !== null && !isSpecial && mapped.length > 0) {
          mapped = rewriteLocalUrl(mapped);
        }
        const safe = _HtmlSanitizer.safeStylesheetUrl(mapped);
        if (safe.length > 0) {
          out.push('url("' + safe.split("\\").join("\\\\").split('"').join('\\"') + '")');
        } else {
          out.push("none");
        }
        copyFrom = endOfToken;
        pos = endOfToken;
      }
      out.push(css.substring(copyFrom));
      return out.join("");
    }
    static safeStylesheetUrl(value) {
      const trimmed = value.trim();
      if (trimmed.length === 0) {
        return "";
      }
      if (/^data:/i.test(trimmed)) {
        return _HtmlSanitizer.isSafeImageDataUrl(trimmed) ? trimmed : "";
      }
      return _HtmlSanitizer.safeUrl(trimmed, "stylesheet");
    }
    static removeCssImports(css) {
      const out = [];
      const length = css.length;
      let copyFrom = 0;
      let cursor = 0;
      while (cursor < length) {
        const at = css.indexOf("@", cursor);
        if (at < 0) {
          break;
        }
        if (!_HtmlSanitizer.isImportAt(css, at)) {
          cursor = at + 1;
          continue;
        }
        out.push(css.substring(copyFrom, at));
        let i = at + 1;
        let quote = 0;
        let parens = 0;
        while (i < length) {
          const ch = css.charAt(i);
          const code = css.charCodeAt(i);
          if (quote !== 0) {
            if (ch === "\\") {
              i += 2;
              continue;
            }
            if (code === quote) {
              quote = 0;
            }
            i += 1;
            continue;
          }
          if (ch === '"' || ch === "'") {
            quote = code;
            i += 1;
            continue;
          }
          if (ch === "(") {
            parens += 1;
          } else if (ch === ")") {
            if (parens > 0) {
              parens -= 1;
            }
          } else if (parens === 0 && ch === ";") {
            i += 1;
            break;
          } else if (parens === 0 && ch === "}") {
            break;
          }
          i += 1;
        }
        copyFrom = Math.min(i, length);
        cursor = copyFrom;
      }
      out.push(css.substring(copyFrom));
      return out.join("");
    }
    static isImportAt(css, at) {
      const windowText = css.substring(at + 1, Math.min(css.length, at + 48));
      const decoded = _HtmlSanitizer.decodeCssEscapes(windowText).toLowerCase();
      if (!decoded.startsWith("import")) {
        return false;
      }
      if (decoded.length === 6) {
        return true;
      }
      const after = decoded.charAt(6);
      const code = decoded.charCodeAt(6);
      return _HtmlSanitizer.isCssSpace(code) || after === "(" || after === '"' || after === "'" || after === ";";
    }
    static isCssSpace(code) {
      return code === 32 || code === 9 || code === 10 || code === 12 || code === 13;
    }
    static stripCssComments(css) {
      if (css.indexOf("/*") < 0) {
        return css;
      }
      const out = [];
      let cursor = 0;
      while (cursor < css.length) {
        const start = css.indexOf("/*", cursor);
        if (start < 0) {
          out.push(css.substring(cursor));
          break;
        }
        out.push(css.substring(cursor, start));
        const end = css.indexOf("*/", start + 2);
        if (end < 0) {
          break;
        }
        cursor = end + 2;
      }
      return out.join("");
    }
    static decodeCssEscapes(css) {
      if (css.indexOf("\\") < 0) {
        return css;
      }
      const out = [];
      const length = css.length;
      let cursor = 0;
      while (cursor < length) {
        const slash = css.indexOf("\\", cursor);
        if (slash < 0) {
          out.push(css.substring(cursor));
          break;
        }
        out.push(css.substring(cursor, slash));
        let next = slash + 1;
        if (next >= length) {
          break;
        }
        const code = css.charCodeAt(next);
        if (code === 10 || code === 12 || code === 13) {
          if (code === 13 && next + 1 < length && css.charCodeAt(next + 1) === 10) {
            next += 1;
          }
          next += 1;
          cursor = next;
          continue;
        }
        if (_HtmlSanitizer.hexValue(code) >= 0) {
          let value = 0;
          let count = 0;
          while (next < length && count < 6 && _HtmlSanitizer.hexValue(css.charCodeAt(next)) >= 0) {
            value = value * 16 + _HtmlSanitizer.hexValue(css.charCodeAt(next));
            next += 1;
            count += 1;
          }
          if (next < length && _HtmlSanitizer.isCssSpace(css.charCodeAt(next))) {
            if (css.charCodeAt(next) === 13 && next + 1 < length && css.charCodeAt(next + 1) === 10) {
              next += 1;
            }
            next += 1;
          }
          const cp = safeCodePoint(value);
          out.push(String.fromCodePoint(cp));
        } else {
          out.push(css.charAt(next));
          next += 1;
        }
        cursor = next;
      }
      return out.join("");
    }
    static hexValue(code) {
      if (code >= 48 && code <= 57) {
        return code - 48;
      }
      if (code >= 65 && code <= 70) {
        return code - 65 + 10;
      }
      if (code >= 97 && code <= 102) {
        return code - 97 + 10;
      }
      return -1;
    }
    static normalizedUrl(value) {
      let text = decodeEntitiesOnce(value).replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
      for (let i = 0; i < 3; i++) {
        try {
          const decoded = decodeURIComponent(text);
          if (decoded === text) {
            break;
          }
          text = decoded.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
        } catch (error) {
          break;
        }
      }
      return text;
    }
    static isSafeImageDataUrl(value) {
      return /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]+$/i.test(value);
    }
    static isLoopbackHttpUrl(normalized) {
      return /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?(?:[/?#]|$)/i.test(normalized);
    }
    static skipBalancedElement(reader, tag) {
      let depth = 1;
      let inner = reader.next();
      while (inner !== null) {
        if (inner.tag === tag) {
          if (inner.type === TOKEN_OPEN && !VOID_TAGS.has(tag)) {
            depth += 1;
          } else if (inner.type === TOKEN_CLOSE) {
            depth -= 1;
            if (depth <= 0) {
              return reader.cursor;
            }
          }
        }
        inner = reader.next();
      }
      return reader.cursor;
    }
    static skipRawTextElement(html, from, tag) {
      const length = html.length;
      const tagLength = tag.length;
      let pos = from;
      while (pos < length) {
        const lt = html.indexOf("</", pos);
        if (lt < 0 || lt + 2 + tagLength > length) {
          return length;
        }
        let matches = true;
        for (let k = 0; k < tagLength; k++) {
          const code = html.charCodeAt(lt + 2 + k);
          const lower = code >= 65 && code <= 90 ? code + 32 : code;
          if (lower !== tag.charCodeAt(k)) {
            matches = false;
            break;
          }
        }
        if (matches) {
          const boundary = lt + 2 + tagLength;
          const boundaryCode = boundary < length ? html.charCodeAt(boundary) : -1;
          if (boundary >= length || isHtmlSpaceCharCode(boundaryCode) || boundaryCode === 47 || boundaryCode === 62) {
            const end = findHtmlTagEnd(html, boundary);
            return end < 0 ? length : end + 1;
          }
        }
        pos = lt + 2;
      }
      return length;
    }
    static buildAllowedOpenTag(html, token, tag, resolveResource, rewriteInlineCss) {
      const attrNames = [];
      const attrValues = [];
      _HtmlSanitizer.scanAttributes(html, token.attrStart, token.attrEnd, attrNames, attrValues);
      const keptNames = [];
      const keptValues = [];
      const tagAllowed = TAG_ATTRIBUTES.get(tag);
      for (let i = 0; i < attrNames.length; i++) {
        const name = attrNames[i];
        if (name === "srcdoc" || name.startsWith("on")) {
          continue;
        }
        const allowed = GLOBAL_ATTRIBUTES.has(name) || _HtmlSanitizer.isDataOrAriaAttribute(name) || tagAllowed !== void 0 && _HtmlSanitizer.wordInList(tagAllowed, name);
        if (!allowed) {
          continue;
        }
        const value = attrValues[i];
        let outputValue = value;
        if (name === "href" || name === "xlink:href") {
          outputValue = _HtmlSanitizer.safeUrl(value, "link");
          if (outputValue.length === 0) {
            continue;
          }
        } else if (name === "src" || name === "poster") {
          const preCheck = _HtmlSanitizer.safeUrl(value, "image");
          if (preCheck.length === 0) {
            continue;
          }
          let candidate = value;
          const normalizedValue = _HtmlSanitizer.normalizedUrl(value);
          const keepDirect = normalizedValue.indexOf("data:") === 0 || normalizedValue.indexOf("#") === 0 || /^https?:/i.test(normalizedValue);
          if (resolveResource !== null && name === "src" && !keepDirect) {
            candidate = resolveResource(value);
          }
          outputValue = _HtmlSanitizer.safeUrl(candidate, "image");
          if (outputValue.length === 0) {
            continue;
          }
        } else if (name === "style") {
          const candidate = rewriteInlineCss !== null ? rewriteInlineCss(value) : value;
          outputValue = _HtmlSanitizer.safeStyle(candidate);
          if (outputValue.length === 0) {
            continue;
          }
        } else if (name === "target") {
          const lower = value.toLowerCase();
          if (lower !== "_blank" && lower !== "_self") {
            continue;
          }
          outputValue = lower;
        }
        keptNames.push(name);
        keptValues.push(outputValue);
      }
      if (tag === "img") {
        if (keptNames.indexOf("loading") < 0) {
          keptNames.push("loading");
          keptValues.push("lazy");
        }
        if (keptNames.indexOf("decoding") < 0) {
          keptNames.push("decoding");
          keptValues.push("async");
        }
      }
      const parts = ["<", tag];
      for (let i = 0; i < keptNames.length; i++) {
        parts.push(" ", keptNames[i], '="', _HtmlSanitizer.escapeAttribute(keptValues[i]), '"');
      }
      parts.push(">");
      return parts.join("");
    }
    static scanAttributes(html, from, end, names, values) {
      const seen = /* @__PURE__ */ new Set();
      let i = from;
      while (i < end) {
        while (i < end) {
          const code = html.charCodeAt(i);
          if (isHtmlSpaceCharCode(code) || code === 47) {
            i += 1;
          } else {
            break;
          }
        }
        if (i >= end) {
          break;
        }
        const nameStart = i;
        while (i < end) {
          const code = html.charCodeAt(i);
          if (isHtmlSpaceCharCode(code) || code === 47 || code === 61) {
            break;
          }
          i += 1;
        }
        const nameEnd = i;
        if (nameEnd === nameStart) {
          i += 1;
          continue;
        }
        let probe = i;
        while (probe < end && isHtmlSpaceCharCode(html.charCodeAt(probe))) {
          probe += 1;
        }
        let rawValue = "";
        if (probe < end && html.charCodeAt(probe) === 61) {
          i = probe + 1;
          while (i < end && isHtmlSpaceCharCode(html.charCodeAt(i))) {
            i += 1;
          }
          if (i < end) {
            const ch = html.charAt(i);
            if (ch === '"' || ch === "'") {
              const close = html.indexOf(ch, i + 1);
              if (close >= 0 && close < end) {
                rawValue = html.substring(i + 1, close);
                i = close + 1;
              } else {
                rawValue = html.substring(i + 1, end);
                i = end;
              }
            } else {
              const valueStart = i;
              while (i < end && !isHtmlSpaceCharCode(html.charCodeAt(i))) {
                i += 1;
              }
              rawValue = html.substring(valueStart, i);
            }
          }
        } else {
          i = probe > i ? probe : i;
        }
        const name = html.substring(nameStart, nameEnd).toLowerCase().split("\0").join("");
        if (name.length === 0 || seen.has(name)) {
          continue;
        }
        seen.add(name);
        names.push(name);
        values.push(decodeEntitiesOnce(rawValue));
      }
    }
    static isDataOrAriaAttribute(name) {
      let prefixLength = 0;
      if (name.startsWith("data-")) {
        prefixLength = 5;
      } else if (name.startsWith("aria-")) {
        prefixLength = 5;
      } else {
        return false;
      }
      if (name.length <= prefixLength) {
        return false;
      }
      for (let i = prefixLength; i < name.length; i++) {
        const code = name.charCodeAt(i);
        const ok = code >= 97 && code <= 122 || code >= 48 && code <= 57 || code === 46 || code === 95 || code === 58 || code === 45;
        if (!ok) {
          return false;
        }
      }
      return true;
    }
    static wordInList(list, word) {
      return (" " + list + " ").indexOf(" " + word + " ") >= 0;
    }
    static escapeAttribute(value) {
      return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }
  };
  function decodeEntitiesOnce(text) {
    if (text.indexOf("&") < 0) {
      return text;
    }
    const parts = [];
    const length = text.length;
    let cursor = 0;
    while (cursor < length) {
      const amp = text.indexOf("&", cursor);
      if (amp < 0) {
        parts.push(text.substring(cursor));
        break;
      }
      if (amp > cursor) {
        parts.push(text.substring(cursor, amp));
      }
      const match = matchEntityAt(text, amp);
      if (match !== null) {
        parts.push(match.value);
        cursor = match.end;
      } else {
        parts.push("&");
        cursor = amp + 1;
      }
    }
    return parts.join("");
  }
  function matchEntityAt(text, amp) {
    const length = text.length;
    if (amp + 1 >= length) {
      return null;
    }
    const next = text.charCodeAt(amp + 1);
    if (next === 35) {
      let pos = amp + 2;
      let base = 10;
      if (pos < length && (text.charCodeAt(pos) === 120 || text.charCodeAt(pos) === 88)) {
        base = 16;
        pos += 1;
      }
      const digitsStart = pos;
      let codePoint = 0;
      while (pos < length) {
        const code = text.charCodeAt(pos);
        let digit = -1;
        if (code >= 48 && code <= 57) {
          digit = code - 48;
        } else if (base === 16 && code >= 65 && code <= 70) {
          digit = code - 65 + 10;
        } else if (base === 16 && code >= 97 && code <= 102) {
          digit = code - 97 + 10;
        }
        if (digit < 0 || digit >= base) {
          break;
        }
        if (codePoint <= 1114112) {
          codePoint = codePoint * base + digit;
        }
        pos += 1;
      }
      if (pos === digitsStart) {
        return null;
      }
      if (pos < length && text.charCodeAt(pos) === 59) {
        pos += 1;
      }
      const match2 = new EntityMatch();
      match2.value = String.fromCodePoint(safeCodePoint(codePoint));
      match2.end = pos;
      return match2;
    }
    if (!(next >= 65 && next <= 90) && !(next >= 97 && next <= 122)) {
      return null;
    }
    let nameEnd = amp + 1;
    while (nameEnd < length) {
      const code = text.charCodeAt(nameEnd);
      const isAlphaNum = code >= 65 && code <= 90 || code >= 97 && code <= 122 || code >= 48 && code <= 57;
      if (!isAlphaNum) {
        break;
      }
      nameEnd += 1;
    }
    const hasSemicolon = nameEnd < length && text.charCodeAt(nameEnd) === 59;
    const name = text.substring(amp + 1, nameEnd);
    const value = NAMED_ENTITIES.get(name);
    if (value === void 0) {
      return null;
    }
    if (hasSemicolon) {
      const match2 = new EntityMatch();
      match2.value = value;
      match2.end = nameEnd + 1;
      return match2;
    }
    if (LEGACY_NO_SEMICOLON.has(name) && nameEnd < length) {
      const after = text.charCodeAt(nameEnd);
      const isAlnumOrEq = after >= 48 && after <= 57 || after >= 65 && after <= 90 || after >= 97 && after <= 122 || after === 61;
      if (isAlnumOrEq) {
        return null;
      }
    }
    if (!hasSemicolon && !LEGACY_NO_SEMICOLON.has(name)) {
      return null;
    }
    const match = new EntityMatch();
    match.value = value;
    match.end = nameEnd;
    return match;
  }

  // packages/core/src/main/ets/parser/HtmlText.ts
  var HtmlText = class _HtmlText {
    static escape(value) {
      let result = "";
      for (let i = 0; i < value.length; i++) {
        const ch = value.charAt(i);
        if (ch === "&") {
          result += "&amp;";
        } else if (ch === "<") {
          result += "&lt;";
        } else if (ch === ">") {
          result += "&gt;";
        } else if (ch === '"') {
          result += "&quot;";
        } else {
          result += ch;
        }
      }
      return result;
    }
    static escapeAttr(value) {
      return _HtmlText.escape(value).split("'").join("&#39;");
    }
    /**
     * Single-pass HTML5 entity decoding, shared with the whitelist sanitizer.
     *
     * Decoded characters are never re-scanned, so `&amp;lt;` stays the literal
     * text `&lt;` instead of collapsing into `<`. The result is what a browser
     * DOM shows for the same source, which is what cross-end text anchoring
     * relies on. Numeric references outside the Unicode range become U+FFFD
     * instead of throwing.
     */
    static decodeEntities(value) {
      return decodeEntitiesOnce(value);
    }
    /** Removes scripts/styles/head and tags, keeping readable block breaks. */
    static stripTags(html) {
      let text = html;
      text = text.replace(/<head[\s\S]*?<\/head>/gi, "");
      text = text.replace(/<script[\s\S]*?<\/script>/gi, "");
      text = text.replace(/<style[\s\S]*?<\/style>/gi, "");
      text = text.replace(/<br\s*\/?>/gi, "\n");
      text = text.replace(/<\/(p|div|h[1-6]|li|tr|section|article|blockquote|pre)>/gi, "\n");
      text = text.replace(/<[^>]+>/g, "");
      text = _HtmlText.decodeEntities(text);
      text = text.replace(/\r\n?/g, "\n");
      text = text.replace(/[ \t\u3000]+/g, " ");
      text = text.replace(/ *\n */g, "\n");
      text = text.replace(/\n{3,}/g, "\n\n");
      return text.trim();
    }
    /**
     * Warning for a document whose text still contains Unicode replacement
     * characters. U+FFFD in the decoded text means the bytes were not decoded
     * with the right encoding, so the reader UI should say so instead of
     * showing silent garbage. Renderers copy the result into
     * `RenderedBook.encodingWarning`.
     */
    static encodingWarningForText(text) {
      if (text.indexOf("\uFFFD") < 0) {
        return "";
      }
      return "\u6587\u672C\u4E2D\u542B\u89E3\u7801\u5931\u8D25\u7684\u66FF\u6362\u5B57\u7B26\uFF08U+FFFD\uFF09\uFF0C\u539F\u6587\u53EF\u80FD\u4E0D\u662F UTF-8 \u7F16\u7801";
    }
    static normalizeNewlines(text) {
      return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    }
    static collapseWhitespace(value) {
      return value.replace(/\s+/g, " ").trim();
    }
    static truncate(value, maxLength) {
      const collapsed = _HtmlText.collapseWhitespace(value);
      if (collapsed.length <= maxLength) {
        return collapsed;
      }
      return collapsed.substring(0, maxLength) + "\u2026";
    }
    static headingFromHtml(html) {
      const match = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
      if (match !== null) {
        const title = _HtmlText.stripTags(match[1]);
        if (title.length > 0) {
          return _HtmlText.truncate(title, 80);
        }
      }
      return "";
    }
    static firstLine(text, maxLength = 60) {
      const lines = text.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.length > 0) {
          return line.length <= maxLength ? line : "";
        }
      }
      return "";
    }
    static chapterTitle(text, fallback) {
      const normalized = _HtmlText.normalizeNewlines(text);
      const first = _HtmlText.firstLine(normalized, 80);
      if (first.length > 0) {
        return _HtmlText.truncate(first, 60);
      }
      return fallback;
    }
    /** 合集里的“第一卷 / Book 2 / 上册”这类分卷标题。 */
    static isVolumeHeading(line) {
      const trimmed = line.trim();
      if (trimmed.length === 0 || trimmed.length > 60) {
        return false;
      }
      return /^(第[0-9０-９零〇一二三四五六七八九十百千万两]+[卷部篇集册]|卷[0-9０-９零〇一二三四五六七八九十百千万两]+|(?:Book|Volume|Vol\.?|Part)\s*\d+|(?:上|中|下)册)/i.test(trimmed);
    }
    static isChapterHeading(line) {
      const trimmed = line.trim();
      if (trimmed.length === 0 || trimmed.length > 60) {
        return false;
      }
      return _HtmlText.isVolumeHeading(trimmed) || /^(第[0-9０-９零〇一二三四五六七八九十百千万两]+[章节回话]|(?:Chapter|Ch\.)\s*\d+)/i.test(trimmed);
    }
    /**
     * 0 for a collection/volume divider, 1 for a normal chapter. A plain novel
     * whose headings are all level 1 stays flat; a multi-book TXT gains one
     * collapsible level per 卷/部 instead of an endless list.
     */
    static chapterHeadingLevel(text) {
      const first = _HtmlText.firstLine(_HtmlText.normalizeNewlines(text), 60);
      if (first.length === 0) {
        return 1;
      }
      return _HtmlText.isVolumeHeading(first) ? 0 : 1;
    }
    /** 合集里每本内含书自带的“目录 / Contents”页标题。 */
    static isTocMarker(title) {
      const compact = title.replace(/\s+/g, "").toLowerCase();
      return compact === "\u76EE\u5F55" || compact === "\u76EE\u9304" || compact === "\u76EE\u6B21" || compact === "contents" || compact === "tableofcontents";
    }
    /**
     * Splits "系列:第一册+第二册+…(套装共N册)" into the contained book names.
     * The title is only used when the segment count matches the TOC groups;
     * otherwise neutral 第N册 labels keep every group identifiable.
     */
    static collectionLabels(title, count) {
      const labels = [];
      if (count <= 0) {
        return labels;
      }
      let base = title.replace(/\s+/g, " ").trim();
      while (/[(（][^()（）]*[)）]$/.test(base)) {
        base = base.replace(/[(（][^()（）]*[)）]$/, "").trim();
      }
      const colon = Math.max(base.lastIndexOf(":"), base.lastIndexOf("\uFF1A"));
      if (colon >= 0 && colon + 1 < base.length) {
        base = base.substring(colon + 1).trim();
      }
      const separators = ["+", "\uFF0B", "\u3001", "|", "\uFF5C"];
      for (let s = 0; s < separators.length; s++) {
        const parts = base.split(separators[s]);
        if (parts.length !== count) {
          continue;
        }
        let valid = true;
        const candidate = [];
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i].trim();
          if (part.length === 0 || part.length > 40) {
            valid = false;
            break;
          }
          candidate.push(part);
        }
        if (valid) {
          return candidate;
        }
      }
      for (let i = 0; i < count; i++) {
        labels.push("\u7B2C " + (i + 1) + " \u518C");
      }
      return labels;
    }
    /**
     * Flat omnibus tables often contain one navigation page per contained book
     * (repeated “目录” / “Contents”), while the real book names only appear in
     * the collection title. Use those pages as group boundaries; the global
     * “总目录” and a trailing global contents page stay outside the groups.
     */
    static normalizeTocMarkerGroups(links, title) {
      const markers = [];
      for (let i = 0; i < links.length; i++) {
        if (!_HtmlText.isTocMarker(links[i].title)) {
          continue;
        }
        let followers = 0;
        for (let j = i + 1; j < links.length; j++) {
          if (_HtmlText.isTocMarker(links[j].title)) {
            break;
          }
          if (links[j].title.trim().length > 0) {
            followers += 1;
          }
        }
        if (followers > 0) {
          markers.push(i);
        }
      }
      if (markers.length < 2) {
        return false;
      }
      const labels = _HtmlText.collectionLabels(title, markers.length);
      const parent = links[0].level > 0 ? links[0].level - 1 : 0;
      for (let m = 0; m < markers.length; m++) {
        const start = markers[m];
        const end = m + 1 < markers.length ? markers[m + 1] : links.length;
        links[start].level = parent;
        links[start].title = labels[m];
        for (let i = start + 1; i < end; i++) {
          links[i].level = parent + 1;
        }
      }
      return true;
    }
    /**
     * Some formats only expose one heading style (RTF, a DOCX without heading
     * styles, a MOBI whose chapters are all h2). When such a flat table still
     * contains volume dividers, give the dividers a parent level so the TOC can
     * collapse each contained book. Flat omnibuses whose only boundaries are
     * per-book “目录” pages are grouped the same way. Structured tables are left
     * untouched.
     */
    static normalizeChapterLevels(links, collectionTitle = "") {
      if (links.length < 2) {
        return;
      }
      const base = links[0].level;
      let flat = true;
      let volumeCount = 0;
      let chapterCount = 0;
      for (let i = 0; i < links.length; i++) {
        if (links[i].level !== base) {
          flat = false;
        }
        if (_HtmlText.isVolumeHeading(links[i].title)) {
          volumeCount += 1;
        } else if (links[i].title.trim().length > 0) {
          chapterCount += 1;
        }
      }
      if (!flat || chapterCount === 0) {
        return;
      }
      if (volumeCount === 0 && _HtmlText.normalizeTocMarkerGroups(links, collectionTitle)) {
        return;
      }
      if (volumeCount === 0) {
        return;
      }
      const parent = base > 0 ? base - 1 : 0;
      for (let i = 0; i < links.length; i++) {
        links[i].level = _HtmlText.isVolumeHeading(links[i].title) ? parent : parent + 1;
      }
    }
    /** Paragraph HTML for a plain-text chapter, preserving blank lines. */
    static paragraphsHtml(text) {
      const normalized = _HtmlText.normalizeNewlines(text);
      const blocks = normalized.split(/\n{2,}/);
      const parts = [];
      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i].replace(/^\n+|\n+$/g, "");
        if (block.trim().length === 0) {
          continue;
        }
        const inner = _HtmlText.escape(block).replace(/\n/g, "<br/>");
        parts.push("<p>" + inner + "</p>");
      }
      return parts.join("\n");
    }
    /**
     * Builds the flat text model from the per-chapter texts.
     *
     * The model is a lossy projection of the rendered document: paragraph
     * breaks and blank lines are dropped by the HTML renderer, so the model
     * text is shorter than the DOM text of the same chapter. The chapter
     * sequence itself is one-to-one with `book.chapters`, and every chapter
     * keeps its relative order, so an anchor found in the model still points at
     * the right chapter. Cross-end positioning always goes through the
     * `readText` anchor, never through raw model offsets.
     */
    static buildTextModel(chapters) {
      const model = new TextModel();
      let cursor = 0;
      for (let i = 0; i < chapters.length; i++) {
        const text = chapters[i];
        if (text.length === 0) {
          continue;
        }
        const chapter = new TextChapter();
        chapter.text = text;
        chapter.start = cursor;
        chapter.length = text.length;
        cursor += text.length;
        model.chapters.push(chapter);
      }
      model.totalLength = cursor;
      return model;
    }
    static chapterLinksFromTextModel(model, fallback) {
      const result = [];
      for (let i = 0; i < model.chapters.length; i++) {
        const chapter = model.chapters[i];
        const link = new ChapterLink();
        link.title = _HtmlText.chapterTitle(chapter.text, fallback + " " + (i + 1));
        link.progress = model.totalLength > 0 ? chapter.start / model.totalLength : 0;
        link.locatorText = _HtmlText.firstLine(_HtmlText.normalizeNewlines(chapter.text), 60);
        result.push(link);
      }
      return result;
    }
    static anchorId(prefix, index) {
      return prefix + "-" + index;
    }
    /** Replaces `url(...)` and `src` values inside publisher CSS with assets. */
    static rewriteCssUrls(css, resolve) {
      return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, quote, url) => {
        if (/^(data:|https?:|#)/i.test(url)) {
          return match;
        }
        const mapped = resolve(url);
        return 'url("' + mapped + '")';
      });
    }
    static guessMime(path) {
      const lower = path.toLowerCase();
      if (lower.endsWith(".png")) {
        return "image/png";
      }
      if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
        return "image/jpeg";
      }
      if (lower.endsWith(".gif")) {
        return "image/gif";
      }
      if (lower.endsWith(".webp")) {
        return "image/webp";
      }
      if (lower.endsWith(".svg")) {
        return "image/svg+xml";
      }
      if (lower.endsWith(".bmp")) {
        return "image/bmp";
      }
      if (lower.endsWith(".woff")) {
        return "font/woff";
      }
      if (lower.endsWith(".woff2")) {
        return "font/woff2";
      }
      if (lower.endsWith(".ttf")) {
        return "font/ttf";
      }
      if (lower.endsWith(".otf")) {
        return "font/otf";
      }
      return "application/octet-stream";
    }
    static assetKey(path) {
      let key = path.replace(/\\/g, "/");
      const slash = key.lastIndexOf("/");
      if (slash >= 0) {
        key = key.substring(slash + 1);
      }
      key = key.replace(/[^A-Za-z0-9._-]/g, "_");
      return key.length > 0 ? key : "asset.bin";
    }
    static addAsset(assets, path, bytes) {
      const asset = new AssetBlob();
      asset.path = path;
      asset.bytes = bytes;
      asset.mime = _HtmlText.guessMime(path);
      assets.push(asset);
      return path;
    }
  };

  // packages/core/src/main/ets/parser/DOCXRenderer.ts
  var XmlTag = class {
    constructor() {
      __publicField(this, "name", "");
      __publicField(this, "closing", false);
      __publicField(this, "selfClosing", false);
      __publicField(this, "attrs", /* @__PURE__ */ new Map());
    }
    /** 按完整名称或本地名取属性值，找不到返回空串。 */
    attr(name) {
      const direct = this.attrs.get(name);
      if (direct !== void 0) {
        return direct;
      }
      const wanted = name.toLowerCase();
      let found = "";
      this.attrs.forEach((value, key) => {
        if (found.length === 0 && xmlLocalName(key) === wanted) {
          found = value;
        }
      });
      return found;
    }
  };
  var XmlToken = class {
    constructor(tag, text) {
      __publicField(this, "tag", null);
      __publicField(this, "text", "");
      this.tag = tag;
      this.text = text;
    }
  };
  function xmlLocalName(name) {
    const colon = name.lastIndexOf(":");
    const local = colon >= 0 ? name.substring(colon + 1) : name;
    return local.toLowerCase();
  }
  var XmlScanner = class _XmlScanner {
    constructor(source) {
      __publicField(this, "source");
      __publicField(this, "cursor", 0);
      this.source = source;
    }
    next() {
      const length = this.source.length;
      while (this.cursor < length) {
        const lt = this.source.indexOf("<", this.cursor);
        if (lt < 0) {
          const text = this.source.substring(this.cursor);
          this.cursor = length;
          return new XmlToken(null, text);
        }
        if (lt > this.cursor) {
          const text = this.source.substring(this.cursor, lt);
          this.cursor = lt;
          return new XmlToken(null, text);
        }
        if (this.source.startsWith("<!--", this.cursor)) {
          const end2 = this.source.indexOf("-->", this.cursor + 4);
          this.cursor = end2 < 0 ? length : end2 + 3;
          continue;
        }
        if (this.source.startsWith("<![CDATA[", this.cursor)) {
          const end2 = this.source.indexOf("]]>", this.cursor + 9);
          const stop = end2 < 0 ? length : end2;
          const text = this.source.substring(this.cursor + 9, stop);
          this.cursor = end2 < 0 ? length : end2 + 3;
          return new XmlToken(null, text);
        }
        if (this.source.startsWith("<?", this.cursor)) {
          const end2 = this.source.indexOf("?>", this.cursor + 2);
          this.cursor = end2 < 0 ? length : end2 + 2;
          continue;
        }
        if (this.source.startsWith("<!", this.cursor)) {
          const end2 = this.source.indexOf(">", this.cursor + 2);
          this.cursor = end2 < 0 ? length : end2 + 1;
          continue;
        }
        const end = this.findTagEnd(this.cursor);
        if (end < 0) {
          this.cursor = length;
          return null;
        }
        const tag = this.parseTag(this.source.substring(this.cursor, end + 1));
        this.cursor = end + 1;
        if (tag !== null) {
          return new XmlToken(tag, "");
        }
      }
      return null;
    }
    /** 找到标签结束的 '>'，属性值里的 '>' 不会被误判。 */
    findTagEnd(start) {
      let quote = "";
      let i = start + 1;
      while (i < this.source.length) {
        const ch = this.source.charAt(i);
        if (quote.length > 0) {
          if (ch === quote) {
            quote = "";
          }
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === ">") {
          return i;
        }
        i += 1;
      }
      return -1;
    }
    parseTag(raw) {
      let inner = raw.substring(1, raw.length - 1).trim();
      if (inner.length === 0) {
        return null;
      }
      const tag = new XmlTag();
      if (inner.startsWith("/")) {
        tag.closing = true;
        inner = inner.substring(1).trim();
      }
      if (inner.endsWith("/")) {
        tag.selfClosing = true;
        inner = inner.substring(0, inner.length - 1).trim();
      }
      let i = 0;
      while (i < inner.length && !_XmlScanner.isSpace(inner.charAt(i))) {
        i += 1;
      }
      tag.name = xmlLocalName(inner.substring(0, i));
      while (i < inner.length) {
        while (i < inner.length && _XmlScanner.isSpace(inner.charAt(i))) {
          i += 1;
        }
        const nameStart = i;
        while (i < inner.length && !_XmlScanner.isSpace(inner.charAt(i)) && inner.charAt(i) !== "=") {
          i += 1;
        }
        const attrName = inner.substring(nameStart, i);
        let probe = i;
        while (probe < inner.length && _XmlScanner.isSpace(inner.charAt(probe))) {
          probe += 1;
        }
        if (probe < inner.length && inner.charAt(probe) === "=") {
          i = probe + 1;
          while (i < inner.length && _XmlScanner.isSpace(inner.charAt(i))) {
            i += 1;
          }
          let value = "";
          if (i < inner.length && (inner.charAt(i) === '"' || inner.charAt(i) === "'")) {
            const quote = inner.charAt(i);
            i += 1;
            const valueStart = i;
            while (i < inner.length && inner.charAt(i) !== quote) {
              i += 1;
            }
            value = inner.substring(valueStart, i);
            if (i < inner.length) {
              i += 1;
            }
          } else {
            const valueStart = i;
            while (i < inner.length && !_XmlScanner.isSpace(inner.charAt(i))) {
              i += 1;
            }
            value = inner.substring(valueStart, i);
          }
          if (attrName.length > 0) {
            tag.attrs.set(attrName, value);
          }
        } else if (attrName.length > 0) {
          tag.attrs.set(attrName, "");
          i = probe;
        } else {
          i += 1;
        }
      }
      return tag;
    }
    static isSpace(ch) {
      return ch === " " || ch === "\n" || ch === "	" || ch === "\r";
    }
  };
  var DocxStyleInfo = class {
    constructor() {
      __publicField(this, "name", "");
      /** 由 outlineLvl 得出，1 起。 */
      __publicField(this, "level", 0);
    }
  };
  var DocxTableCell = class {
    constructor() {
      __publicField(this, "html", "");
      __publicField(this, "lines", []);
      __publicField(this, "colspan", 1);
      __publicField(this, "rowspan", 1);
      /** '' | 'restart' | 'continue'（来自 w:vMerge）。 */
      __publicField(this, "vMerge", "");
      __publicField(this, "gridCol", 0);
      __publicField(this, "lastMergeRow", 0);
    }
  };
  var DocxTableRow = class {
    constructor() {
      /** 最终输出的 td（vMerge 继续格已并入起始格，不在此重复出现）。 */
      __publicField(this, "cells", []);
      /** 本行 w:tc 在源网格里占用的总列数（含 vMerge 继续格与 gridSpan 列）。 */
      __publicField(this, "sourceGridCols", 0);
    }
  };
  var DocxTable = class {
    constructor() {
      __publicField(this, "rows", []);
      __publicField(this, "currentRow", null);
      __publicField(this, "currentCell", null);
      /** 仍处于纵向合并跨度内的网格列 -> 起始单元格。 */
      __publicField(this, "activeMerges", /* @__PURE__ */ new Map());
    }
  };
  function parseRelationships(xml) {
    const result = /* @__PURE__ */ new Map();
    const scanner = new XmlScanner(xml);
    let token = scanner.next();
    while (token !== null) {
      const tag = token.tag;
      if (tag !== null && tag.name === "relationship" && !tag.closing) {
        const identifier = tag.attr("Id");
        const target = tag.attr("Target");
        const mode = tag.attr("TargetMode");
        const external = mode.toLowerCase() === "external" || target.toLowerCase().startsWith("http");
        if (identifier.length > 0 && target.length > 0 && !external) {
          result.set(identifier, target);
        }
      }
      token = scanner.next();
    }
    return result;
  }
  function parseStyles(xml) {
    const result = /* @__PURE__ */ new Map();
    const scanner = new XmlScanner(xml);
    let token = scanner.next();
    let currentId = "";
    let currentType = "";
    let current = null;
    while (token !== null) {
      const tag = token.tag;
      if (tag !== null) {
        if (tag.name === "style") {
          if (tag.closing) {
            if (current !== null && currentId.length > 0) {
              result.set(currentId, current);
            }
            currentId = "";
            currentType = "";
            current = null;
          } else {
            currentId = tag.attr("styleId");
            currentType = tag.attr("type");
            current = new DocxStyleInfo();
          }
        } else if (current !== null && !tag.closing) {
          if (tag.name === "name" && currentType !== "character") {
            current.name = tag.attr("val");
          } else if (tag.name === "outlinelvl") {
            const value = parseInt(tag.attr("val"), 10);
            if (!isNaN(value)) {
              current.level = clampHeadingLevel(value + 1);
            }
          }
        }
      }
      token = scanner.next();
    }
    return result;
  }
  function clampHeadingLevel(level) {
    if (level < 1) {
      return 1;
    }
    if (level > 6) {
      return 6;
    }
    return level;
  }
  function normalizeWordPath(target) {
    let path = target.replace(/\\/g, "/");
    const query = path.indexOf("?");
    if (query >= 0) {
      path = path.substring(0, query);
    }
    const hash = path.indexOf("#");
    if (hash >= 0) {
      path = path.substring(0, hash);
    }
    if (path.startsWith("/")) {
      path = path.substring(1);
    } else if (!path.toLowerCase().startsWith("word/")) {
      path = "word/" + path;
    }
    const parts = path.split("/");
    const resolved = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.length === 0 || part === ".") {
        continue;
      }
      if (part === "..") {
        if (resolved.length > 0) {
          resolved.pop();
        }
        continue;
      }
      resolved.push(part);
    }
    return resolved.join("/");
  }
  function extensionOf(path) {
    const slash = path.lastIndexOf("/");
    const name = slash >= 0 ? path.substring(slash + 1) : path;
    const dot = name.lastIndexOf(".");
    if (dot < 0) {
      return "";
    }
    const ext = name.substring(dot + 1).toLowerCase();
    return /^[a-z0-9]{1,5}$/.test(ext) ? ext : "";
  }
  var DocxDocumentParser = class {
    constructor(zip, relationships, styles, book, keepFragments = false) {
      __publicField(this, "zip");
      __publicField(this, "relationships");
      __publicField(this, "styles");
      __publicField(this, "book");
      /** 当前章节片段的 HTML。 */
      __publicField(this, "fragment", []);
      /** 逐段消毒后的结果。 */
      __publicField(this, "sanitized", []);
      /** 未消毒的片段（仅测试对照时保留）。 */
      __publicField(this, "rawFragments", []);
      __publicField(this, "keepFragments", false);
      __publicField(this, "chapterTexts", []);
      __publicField(this, "chapterLines", []);
      __publicField(this, "chapterProgress", []);
      __publicField(this, "paragraphCount", 0);
      __publicField(this, "headingIndex", 0);
      __publicField(this, "usedImages", /* @__PURE__ */ new Map());
      __publicField(this, "inParagraph", false);
      __publicField(this, "paragraphHtml", "");
      __publicField(this, "paragraphPlain", "");
      __publicField(this, "paragraphStyleLevel", 0);
      __publicField(this, "paragraphOutlineLevel", 0);
      __publicField(this, "paragraphImageRels", []);
      __publicField(this, "inPPr", false);
      __publicField(this, "inTcPr", false);
      __publicField(this, "tableStack", []);
      __publicField(this, "inRPr", false);
      __publicField(this, "inText", false);
      __publicField(this, "inDrawing", false);
      __publicField(this, "drawingHasImage", false);
      __publicField(this, "drawingCx", 0);
      __publicField(this, "runBold", false);
      __publicField(this, "runItalic", false);
      __publicField(this, "runUnderline", false);
      __publicField(this, "runStrike", false);
      this.zip = zip;
      this.relationships = relationships;
      this.styles = styles;
      this.book = book;
      this.keepFragments = keepFragments;
    }
    /** 未消毒的片段（仅测试对照用）。 */
    fragments() {
      return this.rawFragments.slice();
    }
    parse(source) {
      const scanner = new XmlScanner(source);
      let token = scanner.next();
      while (token !== null) {
        const tag = token.tag;
        if (tag === null) {
          if (this.inText && this.inParagraph) {
            this.appendText(token.text);
          }
        } else {
          this.handleTag(tag);
        }
        token = scanner.next();
      }
    }
    handleTag(tag) {
      switch (tag.name) {
        case "p":
          if (tag.closing) {
            this.finishParagraph();
            this.inParagraph = false;
          } else {
            if (this.inParagraph) {
              this.finishParagraph();
            }
            this.startParagraph();
            if (tag.selfClosing) {
              this.finishParagraph();
              this.inParagraph = false;
            }
          }
          return;
        case "ppr":
          this.inPPr = !tag.closing && !tag.selfClosing;
          return;
        case "pstyle":
          if (!tag.closing && this.inPPr) {
            this.paragraphStyleLevel = this.headingLevelForStyle(tag.attr("val"));
          }
          return;
        case "outlinelvl":
          if (!tag.closing && this.inPPr) {
            const value = parseInt(tag.attr("val"), 10);
            if (!isNaN(value)) {
              this.paragraphOutlineLevel = clampHeadingLevel(value + 1);
            }
          }
          return;
        case "tbl":
          if (tag.closing) {
            this.closeTable();
          } else if (!tag.selfClosing) {
            if (this.inParagraph) {
              this.finishParagraph();
              this.inParagraph = false;
            }
            this.tableStack.push(new DocxTable());
          }
          return;
        case "tr":
          if (tag.closing) {
            this.closeTableRow();
          } else {
            this.startTableRow();
            if (tag.selfClosing) {
              this.closeTableRow();
            }
          }
          return;
        case "tc":
          if (tag.closing) {
            this.closeTableCell();
          } else {
            this.startTableCell();
            if (tag.selfClosing) {
              this.closeTableCell();
            }
          }
          return;
        case "tcpr":
          this.inTcPr = !tag.closing && !tag.selfClosing;
          return;
        case "gridspan":
          if (!tag.closing && this.inTcPr) {
            const cell = this.currentCell();
            const span = parseInt(tag.attr("val"), 10);
            if (cell !== null && !isNaN(span) && span > 0) {
              cell.colspan = Math.min(span, 1e3);
            }
          }
          return;
        case "vmerge":
          if (!tag.closing && this.inTcPr) {
            const cell = this.currentCell();
            if (cell !== null) {
              const val = tag.attr("val").toLowerCase();
              if (val === "restart") {
                cell.vMerge = "restart";
              } else if (val === "" || val === "continue") {
                cell.vMerge = "continue";
              } else {
                cell.vMerge = "";
              }
            }
          }
          return;
        case "r":
          if (!tag.closing) {
            this.runBold = false;
            this.runItalic = false;
            this.runUnderline = false;
            this.runStrike = false;
          }
          return;
        case "rpr":
          this.inRPr = !tag.closing && !tag.selfClosing;
          return;
        case "b":
          if (!tag.closing && this.inRPr) {
            this.runBold = this.booleanValue(tag);
          }
          return;
        case "i":
          if (!tag.closing && this.inRPr) {
            this.runItalic = this.booleanValue(tag);
          }
          return;
        case "u":
          if (!tag.closing && this.inRPr) {
            this.runUnderline = this.booleanValue(tag);
          }
          return;
        case "strike":
        case "dstrike":
          if (!tag.closing && this.inRPr) {
            this.runStrike = this.booleanValue(tag);
          }
          return;
        case "t":
          this.inText = !tag.closing && !tag.selfClosing;
          return;
        case "tab":
          if (!tag.closing && this.inParagraph && !this.inPPr) {
            this.paragraphHtml += "&nbsp;&nbsp;&nbsp;&nbsp;";
            this.paragraphPlain += "	";
          }
          return;
        case "br":
        case "cr":
          if (!tag.closing && this.inParagraph) {
            this.paragraphHtml += "<br/>";
            this.paragraphPlain += "\n";
          }
          return;
        case "drawing":
          if (tag.closing) {
            this.inDrawing = false;
            this.drawingHasImage = false;
            this.drawingCx = 0;
          } else {
            this.inDrawing = true;
            this.drawingHasImage = false;
            this.drawingCx = 0;
          }
          return;
        case "extent":
          if (!tag.closing && this.inDrawing) {
            const cx = parseInt(tag.attr("cx"), 10);
            if (!isNaN(cx) && cx > 0) {
              this.drawingCx = cx;
            }
          }
          return;
        case "blip":
          if (!tag.closing && this.inParagraph) {
            if (this.inDrawing && this.drawingHasImage) {
              return;
            }
            const relation = tag.attr("embed").length > 0 ? tag.attr("embed") : tag.attr("id");
            this.appendImage(relation, false);
            if (this.inDrawing) {
              this.drawingHasImage = true;
            }
          }
          return;
        case "imagedata":
          if (!tag.closing && this.inParagraph && !this.inDrawing) {
            this.appendImage(tag.attr("id"), true);
          }
          return;
        default:
          return;
      }
    }
    startParagraph() {
      this.inParagraph = true;
      this.paragraphHtml = "";
      this.paragraphPlain = "";
      this.paragraphStyleLevel = 0;
      this.paragraphOutlineLevel = 0;
      this.paragraphImageRels = [];
    }
    appendText(raw) {
      if (raw.length === 0) {
        return;
      }
      const decoded = HtmlText.decodeEntities(raw);
      let markup = HtmlText.escape(decoded);
      if (this.runStrike) {
        markup = "<s>" + markup + "</s>";
      }
      if (this.runUnderline) {
        markup = "<u>" + markup + "</u>";
      }
      if (this.runItalic) {
        markup = "<em>" + markup + "</em>";
      }
      if (this.runBold) {
        markup = "<strong>" + markup + "</strong>";
      }
      this.paragraphHtml += markup;
      this.paragraphPlain += decoded;
    }
    appendImage(relation, dedupeInParagraph) {
      if (relation.length === 0) {
        return;
      }
      if (dedupeInParagraph && this.paragraphImageRels.indexOf(relation) >= 0) {
        return;
      }
      const markup = this.imageMarkup(relation);
      if (markup.length === 0) {
        return;
      }
      this.paragraphImageRels.push(relation);
      this.paragraphHtml += markup;
    }
    imageMarkup(relation) {
      let assetPath = this.usedImages.get(relation);
      if (assetPath === void 0) {
        const target = this.relationships.get(relation);
        if (target === void 0) {
          return "";
        }
        const path = normalizeWordPath(target);
        const data = this.zip.read(path);
        if (data === null) {
          return "";
        }
        let ext = extensionOf(path);
        if (ext.length === 0) {
          ext = "png";
        }
        assetPath = "assets/docx-" + (this.usedImages.size + 1) + "." + ext;
        HtmlText.addAsset(this.book.assets, assetPath, data);
        this.usedImages.set(relation, assetPath);
      }
      let style = "max-width:100%;height:auto";
      if (this.drawingCx > 0) {
        const width = Math.round(this.drawingCx / 9525);
        if (width > 0) {
          style += ";width:" + width + "px";
        }
      }
      return '<img class="docx-image" src="' + HtmlText.escapeAttr(assetPath) + '" style="' + style + '">';
    }
    currentCell() {
      if (this.tableStack.length === 0) {
        return null;
      }
      return this.tableStack[this.tableStack.length - 1].currentCell;
    }
    startTableRow() {
      if (this.tableStack.length === 0) {
        return;
      }
      const table = this.tableStack[this.tableStack.length - 1];
      if (table.currentCell !== null) {
        this.closeTableCell();
      }
      if (table.currentRow !== null) {
        this.closeTableRow();
      }
      const row = new DocxTableRow();
      table.rows.push(row);
      table.currentRow = row;
    }
    closeTableRow() {
      if (this.tableStack.length === 0) {
        return;
      }
      const table = this.tableStack[this.tableStack.length - 1];
      if (table.currentCell !== null) {
        this.closeTableCell();
      }
      table.currentRow = null;
    }
    startTableCell() {
      if (this.tableStack.length === 0) {
        return;
      }
      const table = this.tableStack[this.tableStack.length - 1];
      if (table.currentCell !== null) {
        this.closeTableCell();
      }
      if (table.currentRow === null) {
        this.startTableRow();
      }
      const row = table.currentRow;
      if (row === null) {
        return;
      }
      const cell = new DocxTableCell();
      cell.gridCol = row.sourceGridCols;
      table.currentCell = cell;
    }
    closeTableCell() {
      if (this.tableStack.length === 0) {
        return;
      }
      const table = this.tableStack[this.tableStack.length - 1];
      const cell = table.currentCell;
      if (cell === null) {
        return;
      }
      table.currentCell = null;
      this.inTcPr = false;
      if (cell.colspan < 1) {
        cell.colspan = 1;
      }
      if (table.currentRow === null) {
        const created = new DocxTableRow();
        table.rows.push(created);
        table.currentRow = created;
      }
      const row = table.currentRow;
      if (row === null) {
        return;
      }
      row.sourceGridCols += cell.colspan;
      const rowIndex = table.rows.length - 1;
      const endCol = cell.gridCol + cell.colspan;
      if (cell.vMerge === "continue") {
        const origin = table.activeMerges.get(cell.gridCol);
        if (origin !== void 0) {
          origin.html += cell.html;
          for (let i = 0; i < cell.lines.length; i++) {
            origin.lines.push(cell.lines[i]);
          }
          if (origin.lastMergeRow !== rowIndex) {
            origin.rowspan += 1;
            origin.lastMergeRow = rowIndex;
          }
          for (let c = cell.gridCol; c < endCol; c++) {
            table.activeMerges.set(c, origin);
          }
          return;
        }
      }
      for (let c = cell.gridCol; c < endCol; c++) {
        table.activeMerges.delete(c);
      }
      if (cell.vMerge === "restart") {
        cell.rowspan = 1;
        cell.lastMergeRow = rowIndex;
        for (let c = cell.gridCol; c < endCol; c++) {
          table.activeMerges.set(c, cell);
        }
      }
      row.cells.push(cell);
    }
    closeTable() {
      if (this.tableStack.length === 0) {
        return;
      }
      const table = this.tableStack[this.tableStack.length - 1];
      if (table.currentCell !== null) {
        this.closeTableCell();
      }
      if (table.currentRow !== null) {
        this.closeTableRow();
      }
      this.tableStack.pop();
      let tableHtml = '<table style="border-collapse:collapse">';
      const lines = [];
      for (let r = 0; r < table.rows.length; r++) {
        const row = table.rows[r];
        if (row.cells.length === 0) {
          continue;
        }
        tableHtml += "<tr>";
        for (let c = 0; c < row.cells.length; c++) {
          const cell = row.cells[c];
          tableHtml += '<td style="border:1px solid currentColor;padding:4px"';
          if (cell.colspan > 1) {
            tableHtml += ' colspan="' + cell.colspan + '"';
          }
          if (cell.rowspan > 1) {
            tableHtml += ' rowspan="' + cell.rowspan + '"';
          }
          tableHtml += ">" + cell.html + "</td>";
          for (let k = 0; k < cell.lines.length; k++) {
            lines.push(cell.lines[k]);
          }
        }
        tableHtml += "</tr>";
      }
      tableHtml += "</table>";
      const parentCell = this.currentCell();
      if (parentCell !== null) {
        parentCell.html += tableHtml;
        for (let i = 0; i < lines.length; i++) {
          parentCell.lines.push(lines[i]);
        }
        return;
      }
      for (let i = 0; i < lines.length; i++) {
        this.chapterLines.push(lines[i]);
      }
      this.fragment.push(tableHtml);
    }
    finishParagraph() {
      if (!this.inParagraph) {
        return;
      }
      const plain = this.paragraphPlain.trim();
      const markup = this.paragraphHtml.trim();
      const styleLevel = this.paragraphStyleLevel;
      const outlineLevel = this.paragraphOutlineLevel;
      this.paragraphHtml = "";
      this.paragraphPlain = "";
      this.paragraphStyleLevel = 0;
      this.paragraphOutlineLevel = 0;
      this.paragraphImageRels = [];
      if (plain.length === 0 && markup.length === 0) {
        return;
      }
      this.paragraphCount += 1;
      const cell = this.currentCell();
      if (cell !== null) {
        cell.html += "<p>" + markup + "</p>";
        if (plain.length > 0) {
          cell.lines.push(plain);
        }
        return;
      }
      let level = styleLevel > 0 ? styleLevel : outlineLevel;
      let tocLevel = -1;
      if (level <= 0 && plain.length > 0 && HtmlText.isChapterHeading(plain)) {
        level = 2;
        tocLevel = HtmlText.chapterHeadingLevel(plain);
      }
      if (level > 0 && plain.length > 0) {
        const clamped = clampHeadingLevel(level);
        this.headingIndex += 1;
        const anchor = "docx-h-" + this.headingIndex;
        this.endFragment();
        this.fragment.push("<h" + clamped + ' id="' + anchor + '">' + markup + "</h" + clamped + ">");
        const link = new ChapterLink();
        link.title = HtmlText.truncate(plain, 80);
        link.progress = 0;
        link.anchorId = anchor;
        link.locatorText = HtmlText.truncate(plain, 60);
        link.level = tocLevel >= 0 ? tocLevel : clamped - 1;
        this.book.chapters.push(link);
        this.chapterProgress.push(this.paragraphCount);
        this.flushChapterText();
        this.chapterLines.push(plain);
      } else {
        this.fragment.push("<p>" + markup + "</p>");
        if (plain.length > 0) {
          this.chapterLines.push(plain);
        }
      }
    }
    /**
     * HTML 按章节切成片段，每段单独过一遍消毒器：整本未消毒的 HTML 与整本
     * 消毒结果不再同时驻留在内存里（原来峰值有三份正文）。
     *
     * 每一段都由完整的段落元素组成，消毒器不会跨段保留状态，所以逐段消毒
     * 后拼接的结果与整本消毒逐字节相同。
     */
    endFragment() {
      if (this.fragment.length === 0) {
        return;
      }
      const raw = this.fragment.join("");
      this.fragment = [];
      if (this.keepFragments) {
        this.rawFragments.push(raw);
      }
      this.sanitized.push(HtmlSanitizer.sanitizeBody(raw));
    }
    /**
     * 目录：与文本模型一一对应。
     *
     * 第一个标题之前的正文（书名页之类）在文本模型里是一章，却不是标题，
     * 所以它也要占一条目录项，否则目录条目与文本模型章节会错位。这种条目
     * 没有标题锚点，标题取正文的第一行。
     */
    buildChapters() {
      for (let i = 0; i < this.book.chapters.length; i++) {
        this.book.chapters[i].progress = this.paragraphCount > 0 ? this.chapterProgress[i] / this.paragraphCount : 0;
      }
      if (this.chapterTexts.length <= this.book.chapters.length) {
        return this.book.chapters;
      }
      const preamble = this.chapterTexts[0];
      const link = new ChapterLink();
      link.title = HtmlText.truncate(HtmlText.firstLine(preamble, 80), 80);
      link.progress = 0;
      link.anchorId = "";
      link.locatorText = HtmlText.firstLine(HtmlText.normalizeNewlines(preamble), 60);
      link.level = 1;
      return [link].concat(this.book.chapters);
    }
    flushChapterText() {
      if (this.chapterLines.length === 0) {
        return;
      }
      let text = "";
      for (let i = 0; i < this.chapterLines.length; i++) {
        if (i > 0) {
          text += "\n";
        }
        text += this.chapterLines[i];
      }
      if (text.trim().length > 0) {
        this.chapterTexts.push(text);
      }
      this.chapterLines = [];
    }
    /** 段落结束后写入 HTML、目录与文本模型，剩余段落与未闭合表格也要收尾。 */
    finish() {
      this.finishParagraph();
      this.inParagraph = false;
      while (this.tableStack.length > 0) {
        this.closeTable();
      }
      this.flushChapterText();
      this.endFragment();
      this.book.html = this.sanitized.join("");
      this.book.textModel = HtmlText.buildTextModel(this.chapterTexts);
      this.book.chapters = this.buildChapters();
    }
    headingLevelForStyle(styleId) {
      if (styleId.length === 0) {
        return 0;
      }
      const info = this.styles.get(styleId);
      const name = info !== void 0 && info.name.length > 0 ? info.name : styleId;
      const lower = name.toLowerCase();
      if (lower === "title") {
        return 1;
      }
      if (lower === "subtitle") {
        return 2;
      }
      if (lower.indexOf("heading") >= 0 || lower.indexOf("\u6807\u9898") >= 0) {
        const digits = lower.replace(/[^0-9]/g, "");
        if (digits.length > 0) {
          return clampHeadingLevel(parseInt(digits, 10));
        }
        return info !== void 0 && info.level > 0 ? info.level : 1;
      }
      return info !== void 0 ? info.level : 0;
    }
    booleanValue(tag) {
      const value = tag.attr("val").toLowerCase();
      if (value.length === 0) {
        return true;
      }
      return value !== "0" && value !== "false" && value !== "none" && value !== "off";
    }
  };
  function parseDocx(zip, book, keepFragments) {
    const documentBytes = zip.read("word/document.xml");
    if (documentBytes === null) {
      book.error = "DOCX \u7F3A\u5C11 word/document.xml";
      return null;
    }
    let relationships = /* @__PURE__ */ new Map();
    const relBytes = zip.read("word/_rels/document.xml.rels");
    if (relBytes !== null) {
      relationships = parseRelationships(TextCodec.decode(relBytes));
    }
    let styles = /* @__PURE__ */ new Map();
    const styleBytes = zip.read("word/styles.xml");
    if (styleBytes !== null) {
      styles = parseStyles(TextCodec.decode(styleBytes));
    }
    const parser = new DocxDocumentParser(zip, relationships, styles, book, keepFragments);
    parser.parse(TextCodec.decode(documentBytes));
    parser.finish();
    return parser;
  }
  function renderDOCX(zip) {
    const book = new RenderedBook();
    try {
      parseDocx(zip, book, false);
    } catch (e) {
      book.html = "";
      book.chapters = [];
      book.assets = [];
      book.textModel = null;
      book.error = "DOCX \u89E3\u6790\u5931\u8D25";
    }
    if (book.error.length === 0 && book.html.length === 0) {
      book.error = "DOCX \u6B63\u6587\u4E3A\u7A7A";
    }
    return book;
  }

  // packages/core/src/main/ets/parser/XmlLite.ts
  var XmlAttr = class {
    constructor() {
      __publicField(this, "name", "");
      __publicField(this, "value", "");
    }
  };
  var XmlTag2 = class {
    constructor() {
      __publicField(this, "name", "");
      __publicField(this, "localName", "");
      __publicField(this, "attrs", []);
      __publicField(this, "selfClosing", false);
      __publicField(this, "start", 0);
      __publicField(this, "end", 0);
    }
  };
  var XmlLite = class _XmlLite {
    static tags(xml, localName) {
      const result = [];
      const length = xml.length;
      let cursor = 0;
      while (cursor < length) {
        const lt = xml.indexOf("<", cursor);
        if (lt < 0) {
          break;
        }
        if (xml.startsWith("<!--", lt)) {
          const close = xml.indexOf("-->", lt + 4);
          cursor = close < 0 ? length : close + 3;
          continue;
        }
        if (xml.startsWith("<![CDATA[", lt)) {
          const close = xml.indexOf("]]>", lt + 9);
          cursor = close < 0 ? length : close + 3;
          continue;
        }
        if (xml.startsWith("<?", lt)) {
          const close = xml.indexOf("?>", lt + 2);
          cursor = close < 0 ? length : close + 2;
          continue;
        }
        if (xml.startsWith("<!", lt)) {
          cursor = _XmlLite.skipDeclaration(xml, lt + 2);
          continue;
        }
        if (lt + 1 >= length || !_XmlLite.isNameStart(xml.charCodeAt(lt + 1))) {
          cursor = lt + 1;
          continue;
        }
        let nameEnd = lt + 2;
        while (nameEnd < length && _XmlLite.isNameChar(xml.charCodeAt(nameEnd))) {
          nameEnd += 1;
        }
        const tagEnd = _XmlLite.findTagEnd(xml, nameEnd);
        if (tagEnd < 0) {
          break;
        }
        const fullName = xml.substring(lt + 1, nameEnd);
        const colon = fullName.indexOf(":");
        const local = colon >= 0 ? fullName.substring(colon + 1) : fullName;
        if (local === localName) {
          const tag = new XmlTag2();
          tag.name = fullName;
          tag.localName = local;
          tag.selfClosing = xml.charAt(tagEnd - 1) === "/";
          tag.start = lt;
          tag.end = tagEnd + 1;
          _XmlLite.parseAttrs(xml.substring(nameEnd, tagEnd), tag.attrs);
          result.push(tag);
        }
        cursor = tagEnd + 1;
      }
      return result;
    }
    /**
     * Linear equivalent of /([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*("([^"]*)"|'([^']*)')/g.
     * cursor only moves forward and every inner scan stays inside [oldCursor, cursor),
     * so malformed inputs cannot trigger quadratic re-scanning. Values stay raw
     * (entity decoding belongs to callers via XmlLite.decode / HtmlText).
     */
    static parseAttrs(source, target) {
      const length = source.length;
      let cursor = 0;
      while (cursor < length) {
        while (cursor < length && !_XmlLite.isNameStart(source.charCodeAt(cursor))) {
          cursor += 1;
        }
        if (cursor >= length) {
          break;
        }
        const nameStart = cursor;
        let nameEnd = nameStart + 1;
        while (nameEnd < length && _XmlLite.isNameChar(source.charCodeAt(nameEnd))) {
          nameEnd += 1;
        }
        let probe = nameEnd;
        while (probe < length && _XmlLite.isRegexSpace(source.charAt(probe))) {
          probe += 1;
        }
        if (probe >= length || source.charAt(probe) !== "=") {
          cursor = probe > nameEnd ? probe : nameEnd;
          continue;
        }
        let valueStart = probe + 1;
        while (valueStart < length && _XmlLite.isRegexSpace(source.charAt(valueStart))) {
          valueStart += 1;
        }
        if (valueStart >= length) {
          cursor = valueStart;
          break;
        }
        const quote = source.charAt(valueStart);
        if (quote !== '"' && quote !== "'") {
          cursor = valueStart;
          continue;
        }
        const closeQuote = source.indexOf(quote, valueStart + 1);
        if (closeQuote < 0) {
          cursor = valueStart + 1;
          continue;
        }
        const attr = new XmlAttr();
        attr.name = source.substring(nameStart, nameEnd);
        attr.value = source.substring(valueStart + 1, closeQuote);
        target.push(attr);
        cursor = closeQuote + 1;
      }
    }
    static findTagEnd(xml, from) {
      const length = xml.length;
      let quote = 0;
      for (let i = from; i < length; i++) {
        const code = xml.charCodeAt(i);
        if (quote !== 0) {
          if (code === quote) {
            quote = 0;
          }
        } else if (code === 34 || code === 39) {
          quote = code;
        } else if (code === 62) {
          return i;
        }
      }
      return -1;
    }
    static skipDeclaration(xml, from) {
      const length = xml.length;
      let quote = 0;
      let bracketDepth = 0;
      for (let i = from; i < length; i++) {
        const code = xml.charCodeAt(i);
        if (quote !== 0) {
          if (code === quote) {
            quote = 0;
          }
          continue;
        }
        if (code === 34 || code === 39) {
          quote = code;
        } else if (code === 91) {
          bracketDepth += 1;
        } else if (code === 93) {
          if (bracketDepth > 0) {
            bracketDepth -= 1;
          }
        } else if (code === 62 && bracketDepth === 0) {
          return i + 1;
        }
      }
      return length;
    }
    static isNameStart(code) {
      return code >= 65 && code <= 90 || code >= 97 && code <= 122 || code === 95;
    }
    static isNameChar(code) {
      return _XmlLite.isNameStart(code) || code >= 48 && code <= 57 || code === 45 || code === 46 || code === 58;
    }
    static isRegexSpace(ch) {
      return ch.trim().length === 0;
    }
    static attr(tag, name, defaultValue = "") {
      for (let i = 0; i < tag.attrs.length; i++) {
        if (tag.attrs[i].name === name) {
          return tag.attrs[i].value;
        }
      }
      for (let i = 0; i < tag.attrs.length; i++) {
        const attrName = tag.attrs[i].name;
        const local = attrName.indexOf(":") >= 0 ? attrName.substring(attrName.indexOf(":") + 1) : attrName;
        if (local === name) {
          return tag.attrs[i].value;
        }
      }
      return defaultValue;
    }
    static hasAttr(tag, name) {
      return _XmlLite.attr(tag, name, "\0") !== "\0";
    }
    /** Raw inner text between a tag's end and its matching close tag. */
    static inner(xml, tag) {
      if (tag.selfClosing) {
        return "";
      }
      const pattern = new RegExp("</" + tag.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*>", "g");
      pattern.lastIndex = tag.end;
      const match = pattern.exec(xml);
      if (match === null) {
        return "";
      }
      return xml.substring(tag.end, match.index);
    }
    static firstInner(xml, localName) {
      const tags = _XmlLite.tags(xml, localName);
      if (tags.length === 0) {
        return "";
      }
      return _XmlLite.inner(xml, tags[0]);
    }
    /**
     * Decodes XML entities. `&amp;` is resolved last so `&amp;lt;` keeps the
     * literal text `&lt;`. Numeric references outside the Unicode range become
     * U+FFFD instead of throwing a RangeError on the whole book.
     */
    static decode(value) {
      return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (m, hex) => {
        return String.fromCodePoint(safeCodePoint(parseInt(hex, 16)));
      }).replace(/&#([0-9]+);/g, (m, digits) => {
        return String.fromCodePoint(safeCodePoint(parseInt(digits, 10)));
      }).replace(/&amp;/g, "&");
    }
  };
  function resolvePath(baseDir, href) {
    let value = href;
    const hash = value.indexOf("#");
    if (hash >= 0) {
      value = value.substring(0, hash);
    }
    const query = value.indexOf("?");
    if (query >= 0) {
      value = value.substring(0, query);
    }
    try {
      value = decodeURIComponent(value);
    } catch (error) {
    }
    if (value.startsWith("/")) {
      value = value.substring(1);
    }
    const parts = [];
    const baseParts = baseDir.length > 0 ? baseDir.split("/") : [];
    for (let i = 0; i < baseParts.length; i++) {
      if (baseParts[i].length > 0 && baseParts[i] !== ".") {
        parts.push(baseParts[i]);
      }
    }
    const segments = value.split("/");
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      if (segment.length === 0 || segment === ".") {
        continue;
      }
      if (segment === "..") {
        if (parts.length > 0) {
          parts.pop();
        }
      } else {
        parts.push(segment);
      }
    }
    return parts.join("/");
  }
  function dirName(path) {
    const slash = path.lastIndexOf("/");
    return slash >= 0 ? path.substring(0, slash) : "";
  }
  function baseName(path) {
    const slash = path.lastIndexOf("/");
    return slash >= 0 ? path.substring(slash + 1) : path;
  }
  function stripExtension(path) {
    const slash = path.lastIndexOf("/");
    const dot = path.lastIndexOf(".");
    if (dot > slash) {
      return path.substring(0, dot);
    }
    return path;
  }

  // packages/core/src/main/ets/parser/EpubParser.ts
  var EpubItem = class {
    constructor() {
      __publicField(this, "id", "");
      __publicField(this, "href", "");
      __publicField(this, "path", "");
      __publicField(this, "mediaType", "");
      __publicField(this, "properties", "");
    }
  };
  var EpubChapterText = class {
    constructor() {
      __publicField(this, "html", "");
      __publicField(this, "text", "");
      __publicField(this, "title", "");
      __publicField(this, "level", 0);
      __publicField(this, "zipPath", "");
      __publicField(this, "sectionId", "");
      __publicField(this, "innerHtml", "");
      __publicField(this, "charStart", 0);
      /** Original element id (entity-decoded) -> prefixed unique id in innerHtml. */
      __publicField(this, "idMap", /* @__PURE__ */ new Map());
      /** Original element id -> tag start offset inside innerHtml (first occurrence). */
      __publicField(this, "idOffsets", /* @__PURE__ */ new Map());
    }
  };
  var EpubTocEntry = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "href", "");
      __publicField(this, "level", 0);
      /** Resolved zip path of target spine document (without fragment). */
      __publicField(this, "zipPath", "");
      /** URI-decoded fragment (without leading '#'), '' when absent. */
      __publicField(this, "fragment", "");
    }
  };
  var EpubChapterCandidate = class {
    constructor() {
      __publicField(this, "link", new ChapterLink());
      __publicField(this, "order", 0);
      __publicField(this, "targetSection", 0);
      __publicField(this, "charOffset", 0);
    }
  };
  function parseNcxEntries(xml) {
    const entries = [];
    const stack = [];
    const pattern = /<(?:[A-Za-z_][A-Za-z0-9_.-]*:)?text\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][A-Za-z0-9_.-]*:)?text\s*>|<(?:[A-Za-z_][A-Za-z0-9_.-]*:)?content\b([^>]*)>|<\/(?:[A-Za-z_][A-Za-z0-9_.-]*:)?navPoint\s*>|<(?:[A-Za-z_][A-Za-z0-9_.-]*:)?navPoint\b[^>]*>/gi;
    let match = pattern.exec(xml);
    while (match !== null) {
      if (match[1] !== void 0) {
        if (stack.length > 0) {
          const current = stack[stack.length - 1];
          if (current.title.length === 0) {
            current.title = HtmlText.truncate(
              HtmlText.decodeEntities(HtmlText.stripTags(match[1])),
              100
            );
          }
        }
      } else if (match[2] !== void 0) {
        if (stack.length > 0) {
          const current = stack[stack.length - 1];
          if (current.href.length === 0) {
            const attrs = [];
            XmlLite.parseAttrs(match[2], attrs);
            for (let i = 0; i < attrs.length; i++) {
              const name = attrs[i].name.indexOf(":") >= 0 ? attrs[i].name.substring(attrs[i].name.indexOf(":") + 1) : attrs[i].name;
              if (name === "src") {
                current.href = HtmlText.decodeEntities(attrs[i].value);
                break;
              }
            }
          }
        }
      } else if (match[0].charAt(1) === "/") {
        if (stack.length > 0) {
          stack.pop();
        }
      } else if (!match[0].endsWith("/>")) {
        const entry = new EpubTocEntry();
        entry.level = stack.length;
        entries.push(entry);
        stack.push(entry);
      }
      match = pattern.exec(xml);
    }
    return entries;
  }
  function navTocFragment(xml) {
    const pattern = /<nav\b([^>]*)>([\s\S]*?)<\/nav\s*>/gi;
    let firstNav = "";
    let match = pattern.exec(xml);
    while (match !== null) {
      if (firstNav.length === 0) {
        firstNav = match[0];
      }
      const attrs = match[1];
      if (/(?:epub:)?type\s*=\s*["'][^"']*\btoc\b[^"']*["']/i.test(attrs) || /role\s*=\s*["'][^"']*doc-toc\b[^"']*["']/i.test(attrs)) {
        return match[0];
      }
      match = pattern.exec(xml);
    }
    return firstNav.length > 0 ? firstNav : xml;
  }
  function parseNavEntries(xml) {
    const entries = [];
    const fragment = navTocFragment(xml);
    const pattern = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>|<(?:ol|ul)\b[^>]*>|<\/(?:ol|ul)\s*>/gi;
    let depth = -1;
    let match = pattern.exec(fragment);
    while (match !== null) {
      if (match[1] !== void 0) {
        const hrefMatch = match[1].match(/href\s*=\s*("([^"]*)"|'([^']*)')/i);
        const rawHref = hrefMatch !== null ? hrefMatch[2] !== void 0 ? hrefMatch[2] : hrefMatch[3] : "";
        const href = HtmlText.decodeEntities(rawHref).trim();
        const title = HtmlText.truncate(
          HtmlText.decodeEntities(HtmlText.stripTags(match[2])),
          100
        );
        if (href.length > 0 && title.length > 0 && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) {
          const entry = new EpubTocEntry();
          entry.href = href;
          entry.title = title;
          entry.level = depth > 0 ? depth : 0;
          entries.push(entry);
        }
      } else if (match[0].charAt(1) === "/") {
        depth -= 1;
      } else if (!match[0].endsWith("/>")) {
        depth += 1;
      }
      match = pattern.exec(fragment);
    }
    return entries;
  }
  function decodeUriComponentSafe(value) {
    try {
      return decodeURIComponent(value);
    } catch (error) {
      return value;
    }
  }
  function resolveTocTarget(baseDir, href, entry) {
    const trimmed = href.trim();
    const hashAt = trimmed.indexOf("#");
    const filePart = hashAt >= 0 ? trimmed.substring(0, hashAt) : trimmed;
    const fragPart = hashAt >= 0 ? trimmed.substring(hashAt + 1) : "";
    entry.zipPath = resolvePath(baseDir, filePart);
    entry.fragment = hashAt >= 0 ? decodeUriComponentSafe(fragPart) : "";
  }
  function isExternalHref(href) {
    return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href);
  }
  function encodeLocalId(rawId) {
    if (/^[A-Za-z0-9-]+$/.test(rawId)) {
      return rawId;
    }
    let hex = "";
    for (let i = 0; i < rawId.length; i++) {
      const h = rawId.charCodeAt(i).toString(16);
      for (let pad = h.length; pad < 4; pad++) {
        hex += "0";
      }
      hex += h;
    }
    return "u" + hex;
  }
  function prefixChapterIds(sanitizedBody, sectionIndex, sectionId, chapter) {
    const out = [];
    let outLength = 0;
    let lastIndex = 0;
    const usedIds = /* @__PURE__ */ new Set();
    usedIds.add(sectionId);
    const pattern = /<[^>]+>/g;
    let match = pattern.exec(sanitizedBody);
    while (match !== null) {
      const gap = sanitizedBody.substring(lastIndex, match.index);
      out.push(gap);
      outLength += gap.length;
      let tagText = match[0];
      if (tagText.charAt(1) !== "/") {
        const idMatch = / id="([^"]*)"/.exec(tagText);
        if (idMatch !== null) {
          const rawId = HtmlText.decodeEntities(idMatch[1]);
          const baseId = "c" + sectionIndex + "-" + encodeLocalId(rawId);
          let newId = baseId;
          let suffix = 2;
          while (usedIds.has(newId)) {
            newId = baseId + "-" + suffix;
            suffix += 1;
          }
          usedIds.add(newId);
          if (!chapter.idMap.has(rawId)) {
            chapter.idMap.set(rawId, newId);
            chapter.idOffsets.set(rawId, outLength);
          }
          tagText = tagText.substring(0, idMatch.index) + ' id="' + newId + '"' + tagText.substring(idMatch.index + idMatch[0].length);
        }
      }
      out.push(tagText);
      outLength += tagText.length;
      lastIndex = match.index + match[0].length;
      match = pattern.exec(sanitizedBody);
    }
    const tail = sanitizedBody.substring(lastIndex);
    out.push(tail);
    chapter.innerHtml = out.join("");
  }
  function rewriteOneHref(hrefValue, chapter, pathToSection, chapters) {
    const trimmed = hrefValue.trim();
    if (trimmed.length === 0 || isExternalHref(trimmed)) {
      return hrefValue;
    }
    const hashAt = trimmed.indexOf("#");
    const hasHash = hashAt >= 0;
    const filePart = hasHash ? trimmed.substring(0, hashAt) : trimmed;
    const fragPart = hasHash ? trimmed.substring(hashAt + 1) : "";
    const frag = decodeUriComponentSafe(fragPart);
    if (filePart.length === 0) {
      if (frag.length > 0) {
        const localTarget = chapter.idMap.get(frag);
        if (localTarget !== void 0) {
          return "#" + localTarget;
        }
      }
      return hasHash ? "#" + chapter.sectionId : hrefValue;
    }
    const targetZip = resolvePath(dirName(chapter.zipPath), filePart);
    const targetSec = pathToSection.get(targetZip);
    if (targetSec === void 0 || targetSec < 0 || targetSec >= chapters.length) {
      return null;
    }
    const targetChapter = chapters[targetSec];
    if (frag.length > 0) {
      const mapped = targetChapter.idMap.get(frag);
      if (mapped !== void 0) {
        return "#" + mapped;
      }
    }
    return "#" + targetChapter.sectionId;
  }
  function rewriteChapterHrefs(chapter, pathToSection, chapters) {
    const source = chapter.innerHtml;
    const out = [];
    let lastIndex = 0;
    const pattern = /<[^>]+>/g;
    let match = pattern.exec(source);
    while (match !== null) {
      out.push(source.substring(lastIndex, match.index));
      let tagText = match[0];
      if (tagText.charAt(1) !== "/") {
        const hrefMatch = / href="([^"]*)"/.exec(tagText);
        if (hrefMatch !== null) {
          const hrefValue = HtmlText.decodeEntities(hrefMatch[1]);
          const newHref = rewriteOneHref(hrefValue, chapter, pathToSection, chapters);
          if (newHref === null) {
            tagText = tagText.substring(0, hrefMatch.index) + tagText.substring(hrefMatch.index + hrefMatch[0].length);
          } else if (newHref !== hrefValue) {
            tagText = tagText.substring(0, hrefMatch.index) + ' href="' + HtmlText.escapeAttr(newHref) + '"' + tagText.substring(hrefMatch.index + hrefMatch[0].length);
          }
        }
      }
      out.push(tagText);
      lastIndex = match.index + match[0].length;
      match = pattern.exec(source);
    }
    out.push(source.substring(lastIndex));
    chapter.innerHtml = out.join("");
  }
  function renderEPUB(zip, publisherStyles) {
    const book = new RenderedBook();
    const assets = [];
    const assetMap = /* @__PURE__ */ new Map();
    let assetCounter = 0;
    const container = zip.readText("META-INF/container.xml");
    if (container === null) {
      book.error = "EPUB \u7F3A\u5C11 META-INF/container.xml";
      return book;
    }
    let opfPath = "";
    const rootFiles = XmlLite.tags(container, "rootfile");
    for (let i = 0; i < rootFiles.length; i++) {
      const type = XmlLite.attr(rootFiles[i], "media-type");
      const path = XmlLite.attr(rootFiles[i], "full-path");
      if (path.length > 0 && (type.length === 0 || type.indexOf("oebps-package") >= 0)) {
        opfPath = path;
        break;
      }
    }
    if (opfPath.length === 0 && rootFiles.length > 0) {
      opfPath = XmlLite.attr(rootFiles[0], "full-path");
    }
    const opf = opfPath.length > 0 ? zip.readText(opfPath) : null;
    if (opf === null) {
      book.error = "EPUB \u7F3A\u5C11 OPF \u5305\u6587\u4EF6";
      return book;
    }
    const opfDir = dirName(opfPath);
    book.title = HtmlText.collapseWhitespace(XmlLite.decode(XmlLite.firstInner(opf, "title")));
    book.author = HtmlText.collapseWhitespace(XmlLite.decode(XmlLite.firstInner(opf, "creator")));
    if (book.title.length === 0) {
      book.title = stripExtension(baseName(opfPath));
    }
    const manifest = /* @__PURE__ */ new Map();
    const items = XmlLite.tags(opf, "item");
    for (let i = 0; i < items.length; i++) {
      const item = new EpubItem();
      item.id = XmlLite.attr(items[i], "id");
      item.href = XmlLite.attr(items[i], "href");
      item.mediaType = XmlLite.attr(items[i], "media-type");
      item.properties = XmlLite.attr(items[i], "properties");
      item.path = resolvePath(opfDir, item.href);
      if (item.id.length > 0) {
        manifest.set(item.id, item);
      }
    }
    const spineIds = [];
    const spineTags = XmlLite.tags(opf, "itemref");
    for (let i = 0; i < spineTags.length; i++) {
      const idref = XmlLite.attr(spineTags[i], "idref");
      if (idref.length > 0) {
        spineIds.push(idref);
      }
    }
    let spineItems = [];
    for (let i = 0; i < spineIds.length; i++) {
      const item = manifest.get(spineIds[i]);
      if (item !== void 0 && item.path.length > 0) {
        spineItems.push(item);
      }
    }
    if (spineItems.length === 0) {
      const fallback = [];
      manifest.forEach((item) => {
        if (item.mediaType.indexOf("html") >= 0 || item.path.toLowerCase().endsWith(".xhtml") || item.path.toLowerCase().endsWith(".html") || item.path.toLowerCase().endsWith(".htm")) {
          fallback.push(item);
        }
      });
      fallback.sort((a, b) => naturalCompare(a.path, b.path));
      spineItems = fallback;
    }
    const assetFor = (zipPath) => {
      const cached = assetMap.get(zipPath);
      if (cached !== void 0) {
        return cached;
      }
      const entry = zip.find(zipPath);
      if (entry === null) {
        return zipPath;
      }
      let bytes;
      try {
        bytes = zip.readEntry(entry);
      } catch (error) {
        return zipPath;
      }
      assetCounter += 1;
      const path = "assets/epub-" + assetCounter + "-" + HtmlText.assetKey(zipPath);
      const asset = new AssetBlob();
      asset.path = path;
      asset.bytes = bytes;
      asset.mime = HtmlText.guessMime(zipPath);
      assets.push(asset);
      assetMap.set(zipPath, path);
      return path;
    };
    const rewriteCss = (css, cssPath) => {
      return HtmlSanitizer.sanitizeStylesheet(css, (url) => {
        if (/^(data:|https?:|#)/i.test(url)) {
          return url;
        }
        const resolved = resolvePath(dirName(cssPath), url);
        return assetFor(resolved);
      });
    };
    const chapterTexts = [];
    const collectedCss = [];
    let coverPath = "";
    let navList = [];
    let ncxList = [];
    manifest.forEach((item) => {
      const isNcx = item.mediaType.indexOf("dtbncx") >= 0 || item.path.toLowerCase().endsWith(".ncx");
      const isNav = item.properties.split(/\s+/).indexOf("nav") >= 0;
      if (!isNcx && !isNav) {
        return;
      }
      if (isNcx && ncxList.length > 0 || isNav && navList.length > 0) {
        return;
      }
      const xml = zip.readText(item.path);
      if (xml === null) {
        return;
      }
      const parsed = isNcx ? parseNcxEntries(xml) : parseNavEntries(xml);
      const resolved = [];
      const baseDir = dirName(item.path);
      for (let i = 0; i < parsed.length; i++) {
        const entry = parsed[i];
        if (entry.title.length === 0 || entry.href.length === 0 || isExternalHref(entry.href.trim())) {
          continue;
        }
        resolveTocTarget(baseDir, entry.href, entry);
        if (entry.zipPath.length > 0) {
          resolved.push(entry);
        }
      }
      if (isNcx) {
        ncxList = resolved;
      } else {
        navList = resolved;
      }
    });
    const tocList = navList.length > 0 ? navList : ncxList;
    const firstTocByPath = /* @__PURE__ */ new Map();
    for (let i = 0; i < tocList.length; i++) {
      const entry = tocList[i];
      if (!firstTocByPath.has(entry.zipPath)) {
        firstTocByPath.set(entry.zipPath, entry);
      }
    }
    let fallbackLevel = 0;
    for (let i = 0; i < spineItems.length; i++) {
      const item = spineItems[i];
      const raw = zip.readText(item.path);
      if (raw === null) {
        continue;
      }
      let body = raw;
      const bodyMatch = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      if (bodyMatch !== null) {
        body = bodyMatch[1];
      } else {
        body = raw.replace(/<head[\s\S]*?<\/head>/gi, "");
      }
      const tocEntry = firstTocByPath.get(item.path);
      let chapterTitle = tocEntry !== void 0 ? tocEntry.title : "";
      if (chapterTitle.length === 0) {
        const headingMatch = body.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
        if (headingMatch !== null) {
          chapterTitle = HtmlText.truncate(HtmlText.stripTags(headingMatch[1]), 80);
        }
      }
      if (chapterTitle.length === 0) {
        const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        if (titleMatch !== null) {
          chapterTitle = HtmlText.truncate(HtmlText.decodeEntities(titleMatch[1]), 80);
        }
      }
      if (chapterTitle.length === 0 && publisherStyles) {
        const heading = body.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
        if (heading !== null) {
          chapterTitle = HtmlText.truncate(HtmlText.stripTags(heading[1]), 80);
        }
      }
      if (publisherStyles) {
        const linkPattern = /<link\b[^>]*>/gi;
        let linkMatch = linkPattern.exec(raw);
        while (linkMatch !== null) {
          const tagText = linkMatch[0];
          if (/stylesheet/i.test(tagText)) {
            const hrefMatch = tagText.match(/href\s*=\s*("([^"]*)"|'([^']*)')/i);
            if (hrefMatch !== null) {
              const href = hrefMatch[2] !== void 0 ? hrefMatch[2] : hrefMatch[3];
              const cssPath = resolvePath(dirName(item.path), href);
              const css = zip.readText(cssPath);
              if (css !== null) {
                collectedCss.push(rewriteCss(css, cssPath));
              }
            }
          }
          linkMatch = linkPattern.exec(raw);
        }
        const stylePattern = /<style[^>]*>([\s\S]*?)<\/style>/gi;
        let styleMatch = stylePattern.exec(raw);
        while (styleMatch !== null) {
          collectedCss.push(rewriteCss(styleMatch[1], item.path));
          styleMatch = stylePattern.exec(raw);
        }
      }
      const resolveLocalResource = (url) => {
        const resolved = resolvePath(dirName(item.path), url.trim());
        return assetFor(resolved);
      };
      const rewriteInlineCss = (value) => rewriteCss(value, item.path);
      const sanitizedBody = HtmlSanitizer.sanitizeBody(body, resolveLocalResource, rewriteInlineCss);
      const sectionIndex = chapterTexts.length;
      const sectionId = "epub-h-" + sectionIndex;
      const chapterText = new EpubChapterText();
      chapterText.zipPath = item.path;
      chapterText.sectionId = sectionId;
      chapterText.innerHtml = sanitizedBody;
      chapterText.title = chapterTitle.length > 0 ? chapterTitle : "\u7B2C " + (sectionIndex + 1) + " \u7AE0";
      chapterText.level = tocEntry !== void 0 ? tocEntry.level : fallbackLevel;
      if (tocEntry !== void 0) {
        fallbackLevel = tocEntry.level;
      }
      chapterTexts.push(chapterText);
      if (item.properties.indexOf("cover-image") >= 0 && coverPath.length === 0) {
        coverPath = assetFor(item.path);
      }
    }
    if (coverPath.length === 0) {
      const metas = XmlLite.tags(opf, "meta");
      let coverId = "";
      for (let i = 0; i < metas.length; i++) {
        if (XmlLite.attr(metas[i], "name").toLowerCase() === "cover") {
          coverId = XmlLite.attr(metas[i], "content");
          break;
        }
      }
      if (coverId.length > 0) {
        const coverItem = manifest.get(coverId);
        if (coverItem !== void 0) {
          coverPath = assetFor(coverItem.path);
        }
      }
    }
    const pathToSection = /* @__PURE__ */ new Map();
    for (let i = 0; i < chapterTexts.length; i++) {
      const path = chapterTexts[i].zipPath;
      if (!pathToSection.has(path)) {
        pathToSection.set(path, i);
      }
    }
    for (let i = 0; i < chapterTexts.length; i++) {
      const chapter = chapterTexts[i];
      prefixChapterIds(chapter.innerHtml, i, chapter.sectionId, chapter);
    }
    for (let i = 0; i < chapterTexts.length; i++) {
      rewriteChapterHrefs(chapterTexts[i], pathToSection, chapterTexts);
    }
    const htmlParts = [];
    const modelTexts = [];
    let totalText = 0;
    for (let i = 0; i < chapterTexts.length; i++) {
      const chapter = chapterTexts[i];
      chapter.html = '<section class="epub-chapter" id="' + chapter.sectionId + '">' + chapter.innerHtml + "</section>";
      chapter.text = HtmlText.stripTags(chapter.innerHtml);
      chapter.charStart = totalText;
      htmlParts.push(chapter.html);
      modelTexts.push(chapter.text);
      totalText += chapter.text.length;
    }
    book.html = htmlParts.join("\n");
    book.assets = assets;
    book.coverPath = coverPath;
    book.css = publisherStyles ? collectedCss.join("\n") : "";
    book.textModel = HtmlText.buildTextModel(modelTexts);
    const candidates = [];
    const sectionTargeted = [];
    for (let i = 0; i < chapterTexts.length; i++) {
      sectionTargeted.push(false);
    }
    for (let i = 0; i < tocList.length; i++) {
      const entry = tocList[i];
      const targetSec = pathToSection.get(entry.zipPath);
      if (targetSec === void 0 || targetSec < 0 || targetSec >= chapterTexts.length) {
        continue;
      }
      sectionTargeted[targetSec] = true;
      const targetChapter = chapterTexts[targetSec];
      const link = new ChapterLink();
      link.title = entry.title;
      link.level = entry.level >= 0 ? entry.level : 0;
      let anchorId = targetChapter.sectionId;
      let localCharOffset = 0;
      if (entry.fragment.length > 0) {
        const mappedId = targetChapter.idMap.get(entry.fragment);
        const tagOffset = targetChapter.idOffsets.get(entry.fragment);
        if (mappedId !== void 0 && tagOffset !== void 0) {
          anchorId = mappedId;
          const beforeHtml = targetChapter.innerHtml.substring(0, tagOffset);
          localCharOffset = Math.min(
            targetChapter.text.length,
            HtmlText.stripTags(beforeHtml).length
          );
        }
      }
      link.anchorId = anchorId;
      link.locatorText = localCharOffset > 0 ? HtmlText.firstLine(targetChapter.text.substring(localCharOffset), 60) : "";
      if (link.locatorText.length === 0) {
        link.locatorText = HtmlText.firstLine(targetChapter.text, 60);
      }
      const candidate = new EpubChapterCandidate();
      candidate.link = link;
      candidate.order = candidates.length;
      candidate.targetSection = targetSec;
      candidate.charOffset = Math.min(totalText, targetChapter.charStart + localCharOffset);
      candidates.push(candidate);
    }
    for (let i = 0; i < chapterTexts.length; i++) {
      if (sectionTargeted[i]) {
        continue;
      }
      const chapter = chapterTexts[i];
      const link = new ChapterLink();
      link.title = chapter.title;
      link.anchorId = chapter.sectionId;
      link.level = chapter.level >= 0 ? chapter.level : 0;
      link.locatorText = HtmlText.firstLine(chapter.text, 60);
      const candidate = new EpubChapterCandidate();
      candidate.link = link;
      candidate.order = candidates.length;
      candidate.targetSection = i;
      candidate.charOffset = chapter.charStart;
      candidates.push(candidate);
    }
    candidates.sort((a, b) => {
      return a.targetSection !== b.targetSection ? a.targetSection - b.targetSection : a.order - b.order;
    });
    let lastProgress = 0;
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      let progress = totalText > 0 ? candidate.charOffset / totalText : 0;
      progress = Math.min(1, Math.max(0, progress));
      if (progress < lastProgress) {
        progress = lastProgress;
      }
      candidate.link.progress = progress;
      lastProgress = progress;
      book.chapters.push(candidate.link);
    }
    return book;
  }

  // packages/core/src/main/ets/parser/FB2Renderer.ts
  var Fb2Binary = class {
    constructor() {
      __publicField(this, "id", "");
      __publicField(this, "contentType", "");
      __publicField(this, "base64", "");
    }
  };
  var Fb2Section = class {
    constructor() {
      __publicField(this, "index", 0);
      __publicField(this, "level", 1);
      __publicField(this, "progress", 0);
      __publicField(this, "title", "");
      /** 正文文本（不含标题）。 */
      __publicField(this, "text", "");
      /** 标题与正文合并后的章节文本。 */
      __publicField(this, "combined", "");
      /** 标题锚点；空串表示该 section 没有标题。 */
      __publicField(this, "titleAnchor", "");
      __publicField(this, "titleLevel", 1);
      __publicField(this, "titleProgress", 0);
    }
  };
  var Fb2OpenTag = class {
    constructor() {
      __publicField(this, "name", "");
      __publicField(this, "attributes", /* @__PURE__ */ new Map());
    }
  };
  var BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function buildBase64Table() {
    const table = [];
    for (let i = 0; i < 256; i++) {
      table.push(-1);
    }
    for (let i = 0; i < BASE64_ALPHABET.length; i++) {
      table[BASE64_ALPHABET.charCodeAt(i)] = i;
    }
    table["-".charCodeAt(0)] = 62;
    table["_".charCodeAt(0)] = 63;
    return table;
  }
  var BASE64_TABLE = buildBase64Table();
  function decodeBase64Text(input) {
    const output = new Uint8Array(Math.floor(input.length * 3 / 4) + 4);
    let buffer = 0;
    let bits = 0;
    let length = 0;
    for (let i = 0; i < input.length; i++) {
      const code = input.charCodeAt(i);
      if (code === 61) {
        break;
      }
      const value = code < 256 ? BASE64_TABLE[code] : -1;
      if (value < 0) {
        continue;
      }
      buffer = (buffer << 6 | value) & 16777215;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        output[length] = buffer >> bits & 255;
        length += 1;
      }
    }
    return output.slice(0, length);
  }
  function imageExtension(contentType, data) {
    const lower = contentType.toLowerCase();
    if (lower.indexOf("jpeg") >= 0 || lower.indexOf("jpg") >= 0) {
      return "jpg";
    }
    if (lower.indexOf("png") >= 0) {
      return "png";
    }
    if (lower.indexOf("gif") >= 0) {
      return "gif";
    }
    if (lower.indexOf("svg") >= 0) {
      return "svg";
    }
    if (lower.indexOf("webp") >= 0) {
      return "webp";
    }
    if (data.length >= 2 && data[0] === 255 && data[1] === 216) {
      return "jpg";
    }
    if (data.length >= 4 && data[0] === 137 && data[1] === 80 && data[2] === 78 && data[3] === 71) {
      return "png";
    }
    if (data.length >= 4 && data[0] === 71 && data[1] === 73 && data[2] === 70 && data[3] === 56) {
      return "gif";
    }
    if (data.length >= 12 && data[0] === 82 && data[1] === 73 && data[2] === 70 && data[3] === 70 && data[8] === 87 && data[9] === 69 && data[10] === 66 && data[11] === 80) {
      return "webp";
    }
    return "bin";
  }
  var FB2_CSS = ".fb2-title{font-size:1.34em;font-weight:600;line-height:1.5;margin:1.5em 0 .8em;}.fb2-book-title{font-size:1.6em;font-weight:600;text-align:center;margin:1.2em 0 1.6em;}.fb2-subtitle{font-weight:600;margin:1.1em 0 .5em;}.fb2-epigraph,.fb2-cite{margin:1em 0;padding-left:1em;border-left:3px solid rgba(127,127,127,.35);opacity:.9;}.fb2-poem{margin:1em 0;}.fb2-stanza{margin:.8em 0;}.fb2-verse{margin:0 0 .2em;}.fb2-text-author{text-align:right;font-style:italic;opacity:.8;}.fb2-annotation{margin:1em 0;padding:.8em 1em;background:rgba(127,127,127,.08);border-radius:6px;}.fb2-image{max-width:100%;height:auto;display:block;margin:1em auto;}.fb2-empty{height:.8em;}.fb2-table{border-collapse:collapse;width:100%;margin:1em 0;}.fb2-table td,.fb2-table th{border:1px solid rgba(127,127,127,.35);padding:.35em .5em;}";
  function renderFB2(xml) {
    const builder = new Fb2Builder(false);
    return builder.render(xml);
  }
  var Fb2Builder = class _Fb2Builder {
    constructor(keepFragments = false) {
      /** 未消毒的当前片段。 */
      __publicField(this, "fragment", []);
      /** 逐段消毒后的结果。 */
      __publicField(this, "sanitized", []);
      /** 未消毒的片段（仅测试对照时保留）。 */
      __publicField(this, "rawFragments", []);
      __publicField(this, "keepFragments", false);
      /** 与消毒器同步的开放标签栈，用来判断能否切分片段。 */
      __publicField(this, "openTags", []);
      __publicField(this, "assets", []);
      __publicField(this, "imagePaths", /* @__PURE__ */ new Map());
      __publicField(this, "sections", []);
      __publicField(this, "sectionStack", []);
      __publicField(this, "sectionCounter", 0);
      __publicField(this, "sectionDepth", 0);
      __publicField(this, "headingCounter", 0);
      __publicField(this, "titleActive", false);
      __publicField(this, "titleText", "");
      __publicField(this, "titleAnchor", "");
      __publicField(this, "titleIsHeading", false);
      __publicField(this, "titleLevel", 1);
      __publicField(this, "titleProgress", 0);
      __publicField(this, "bodyLength", 1);
      this.keepFragments = keepFragments;
    }
    /** 未消毒的片段（仅测试对照用）。 */
    fragments() {
      return this.rawFragments.slice();
    }
    render(xml) {
      const book = new RenderedBook();
      let source = xml;
      if (source.length > 0 && source.charCodeAt(0) === 65279) {
        source = source.substring(1);
      }
      this.readMetadata(source, book);
      this.readBinaries(source);
      const coverMatch = source.match(/<coverpage[^>]*>[\s\S]*?<image[^>]*?(?:l:href|xlink:href|href)\s*=\s*["']#([^"']+)["']/i);
      if (coverMatch !== null) {
        const cover = this.imagePaths.get(coverMatch[1]);
        if (cover !== void 0) {
          book.coverPath = cover;
        }
      }
      const bodies = _Fb2Builder.bodySections(source);
      if (bodies.length === 0) {
        book.error = "\u4E0D\u662F\u6709\u6548\u7684 FB2 \u6587\u4EF6";
        return book;
      }
      for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        this.bodyLength = Math.max(1, body.length);
        this.sectionDepth = 0;
        this.sectionStack = [];
        this.titleActive = false;
        this.scan(body, 0);
      }
      this.endFragment();
      book.html = this.sanitized.join("");
      book.css = FB2_CSS;
      book.assets = this.assets;
      book.textModel = HtmlText.buildTextModel(this.collectSectionTexts());
      const chapters = this.buildChapters();
      for (let i = 0; i < chapters.length; i++) {
        book.chapters.push(chapters[i]);
      }
      if (book.html.length === 0) {
        book.error = "FB2 \u6587\u4EF6\u4E2D\u6CA1\u6709\u53EF\u663E\u793A\u7684\u6B63\u6587";
      }
      return book;
    }
    // MARK: - 输出片段
    /**
     * HTML 按 section 切成片段，每段单独过一遍消毒器。这样整本未消毒的
     * HTML 与整本消毒结果不会同时驻留在内存里（原来峰值有三份正文）。
     *
     * 切分点只出现在开放标签栈为空的地方，也就是消毒器本身也不会跨片段
     * 保留状态的地方，所以逐段消毒后拼接的结果与整本消毒逐字节相同。
     */
    emit(markup) {
      this.fragment.push(markup);
    }
    emitOpen(tag, markup, voidTag = false) {
      this.emit(markup);
      if (!voidTag) {
        this.openTags.push(tag);
      }
    }
    emitClose(tag) {
      this.emit("</" + tag + ">");
      let index = -1;
      for (let i = this.openTags.length - 1; i >= 0; i--) {
        if (this.openTags[i] === tag) {
          index = i;
          break;
        }
      }
      while (index >= 0 && this.openTags.length > index) {
        this.openTags.pop();
      }
    }
    /** 结束当前片段并消毒；只有标签栈为空时才可以安全切分。 */
    endFragment() {
      const raw = this.fragment.join("");
      this.fragment = [];
      if (this.keepFragments) {
        this.rawFragments.push(raw);
      }
      this.sanitized.push(HtmlSanitizer.sanitizeBody(raw));
    }
    // MARK: - 元数据与图片
    readMetadata(xml, book) {
      const titleInfo = _Fb2Builder.firstTagInner(xml, "title-info");
      const scope = titleInfo.length > 0 ? titleInfo : xml;
      book.title = HtmlText.collapseWhitespace(HtmlText.stripTags(_Fb2Builder.firstTagInner(scope, "book-title")));
      const authors = [];
      const authorPattern = /<author\b[^>]*>([\s\S]*?)<\/author>/gi;
      let match = authorPattern.exec(scope);
      while (match !== null) {
        const block = match[1];
        const parts = [];
        _Fb2Builder.pushTagText(parts, block, "first-name");
        _Fb2Builder.pushTagText(parts, block, "middle-name");
        _Fb2Builder.pushTagText(parts, block, "last-name");
        let name = parts.join(" ");
        if (name.length === 0) {
          name = HtmlText.collapseWhitespace(HtmlText.stripTags(_Fb2Builder.firstTagInner(block, "nickname")));
        }
        if (name.length > 0) {
          authors.push(name);
        }
        match = authorPattern.exec(scope);
      }
      if (authors.length === 0) {
        const author = HtmlText.collapseWhitespace(HtmlText.stripTags(_Fb2Builder.firstTagInner(scope, "author")));
        if (author.length > 0) {
          authors.push(author);
        }
      }
      book.author = authors.join(", ");
      if (book.title.length === 0) {
        book.title = HtmlText.collapseWhitespace(HtmlText.stripTags(_Fb2Builder.firstTagInner(xml, "book-title")));
      }
    }
    static pushTagText(parts, block, tag) {
      const value = HtmlText.collapseWhitespace(HtmlText.stripTags(_Fb2Builder.firstTagInner(block, tag)));
      if (value.length > 0) {
        parts.push(value);
      }
    }
    readBinaries(xml) {
      const pattern = /<binary\b([^>]*)>([\s\S]*?)<\/binary>/gi;
      let match = pattern.exec(xml);
      while (match !== null) {
        const attrs = _Fb2Builder.parseAttributes(match[1]);
        const id = _Fb2Builder.attribute(attrs, ["id"]);
        const contentType = _Fb2Builder.attribute(attrs, ["content-type"]);
        const binary = new Fb2Binary();
        binary.id = id;
        binary.contentType = contentType;
        binary.base64 = match[2];
        this.storeBinary(binary);
        match = pattern.exec(xml);
      }
    }
    storeBinary(binary) {
      if (binary.id.length === 0 || this.imagePaths.has(binary.id)) {
        return;
      }
      const compact = binary.base64.replace(/\s+/g, "");
      if (compact.length === 0) {
        return;
      }
      const bytes = decodeBase64Text(compact);
      if (bytes.length === 0) {
        return;
      }
      const extension = imageExtension(binary.contentType, bytes);
      const assetPath = "assets/fb2-" + _Fb2Builder.safeName(binary.id) + "." + extension;
      const asset = new AssetBlob();
      asset.path = assetPath;
      asset.bytes = bytes;
      asset.mime = binary.contentType.length > 0 && binary.contentType.toLowerCase().startsWith("image/") ? binary.contentType : HtmlText.guessMime(assetPath);
      this.assets.push(asset);
      this.imagePaths.set(binary.id, assetPath);
    }
    static safeName(value) {
      let result = "";
      for (let i = 0; i < value.length; i++) {
        const ch = value.charAt(i);
        const code = value.charCodeAt(i);
        const alnum = code >= 48 && code <= 57 || code >= 65 && code <= 90 || code >= 97 && code <= 122;
        if (alnum || ch === "." || ch === "-" || ch === "_") {
          result += ch;
        } else {
          result += "_";
        }
      }
      const dot = result.lastIndexOf(".");
      if (dot > 0 && dot < result.length - 1) {
        result = result.substring(0, dot);
      }
      return result.length > 0 ? result : "image";
    }
    // MARK: - 扫描
    scan(xml, base) {
      let index = 0;
      while (index < xml.length) {
        const lt = xml.indexOf("<", index);
        if (lt < 0) {
          this.handleText(xml.substring(index));
          break;
        }
        if (lt > index) {
          this.handleText(xml.substring(index, lt));
        }
        if (xml.startsWith("<!--", lt)) {
          const end = xml.indexOf("-->", lt + 4);
          index = end < 0 ? xml.length : end + 3;
          continue;
        }
        if (xml.startsWith("<![CDATA[", lt)) {
          const end = xml.indexOf("]]>", lt + 9);
          const content = end < 0 ? xml.substring(lt + 9) : xml.substring(lt + 9, end);
          this.handleCData(content);
          index = end < 0 ? xml.length : end + 3;
          continue;
        }
        if (xml.startsWith("<?", lt)) {
          const end = xml.indexOf("?>", lt + 2);
          index = end < 0 ? xml.length : end + 2;
          continue;
        }
        if (xml.startsWith("<!", lt)) {
          const end = xml.indexOf(">", lt + 2);
          index = end < 0 ? xml.length : end + 1;
          continue;
        }
        const gt = _Fb2Builder.findTagEnd(xml, lt + 1);
        if (gt < 0) {
          break;
        }
        const raw = xml.substring(lt + 1, gt);
        const trimmed = raw.trim();
        if (trimmed.startsWith("/")) {
          this.handleEnd(_Fb2Builder.normalizeName(trimmed.substring(1).trim()));
        } else {
          let content = trimmed;
          if (content.endsWith("/")) {
            content = content.substring(0, content.length - 1);
          }
          const tag = _Fb2Builder.parseTag(content);
          this.handleStart(tag.name, tag.attributes, base + lt);
        }
        index = gt + 1;
      }
    }
    static findTagEnd(xml, from) {
      let quote = "";
      for (let i = from; i < xml.length; i++) {
        const ch = xml.charAt(i);
        if (quote.length > 0) {
          if (ch === quote) {
            quote = "";
          }
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === ">") {
          return i;
        }
      }
      return -1;
    }
    static parseTag(content) {
      const tag = new Fb2OpenTag();
      let index = 0;
      while (index < content.length && !_Fb2Builder.isWhitespace(content.charAt(index))) {
        index += 1;
      }
      tag.name = _Fb2Builder.normalizeName(content.substring(0, index));
      tag.attributes = _Fb2Builder.parseAttributes(content.substring(index));
      return tag;
    }
    static parseAttributes(text) {
      const result = /* @__PURE__ */ new Map();
      const pattern = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let match = pattern.exec(text);
      while (match !== null) {
        const name = match[1].toLowerCase();
        const value = match[3] !== void 0 ? match[3] : match[4];
        if (!result.has(name)) {
          result.set(name, HtmlText.decodeEntities(value));
        }
        match = pattern.exec(text);
      }
      return result;
    }
    static normalizeName(name) {
      const lower = name.trim().toLowerCase();
      const colon = lower.lastIndexOf(":");
      return colon >= 0 ? lower.substring(colon + 1) : lower;
    }
    static isWhitespace(ch) {
      return ch === " " || ch === "	" || ch === "\n" || ch === "\r";
    }
    static attribute(attributes, names) {
      for (let i = 0; i < names.length; i++) {
        const value = attributes.get(names[i]);
        if (value !== void 0 && value.length > 0) {
          return value;
        }
      }
      return "";
    }
    // MARK: - 开始 / 结束标签
    handleStart(name, attributes, position) {
      switch (name) {
        case "section": {
          this.sectionDepth += 1;
          const frame = new Fb2Section();
          frame.index = this.sectionCounter;
          this.sectionCounter += 1;
          frame.level = this.sectionDepth;
          frame.progress = this.bodyLength > 0 ? position / this.bodyLength : 0;
          this.sectionStack.push(frame);
          this.sections[frame.index] = frame;
          this.emitOpen("section", "<section>");
          break;
        }
        case "title":
          this.titleActive = true;
          this.titleText = "";
          this.titleIsHeading = this.sectionDepth > 0;
          this.titleLevel = this.sectionDepth;
          if (this.titleIsHeading) {
            this.headingCounter += 1;
            this.titleAnchor = "fb2-h-" + (this.headingCounter - 1);
            const frameTop = this.sectionStack[this.sectionStack.length - 1];
            this.titleProgress = frameTop !== void 0 ? frameTop.progress : 0;
            this.emitOpen("div", '<div class="fb2-title" id="' + this.titleAnchor + '">');
          } else {
            this.titleAnchor = "";
            this.titleProgress = 0;
            this.emitOpen("div", '<div class="fb2-book-title">');
          }
          break;
        case "subtitle":
          this.emitOpen("p", '<p class="fb2-subtitle">');
          break;
        case "p":
          this.emitOpen("p", "<p>");
          break;
        case "v":
          this.emitOpen("p", '<p class="fb2-verse">');
          break;
        case "text-author":
          this.emitOpen("p", '<p class="fb2-text-author">');
          break;
        case "epigraph":
          this.emitOpen("div", '<div class="fb2-epigraph">');
          break;
        case "cite":
          this.emitOpen("div", '<div class="fb2-cite">');
          break;
        case "poem":
          this.emitOpen("div", '<div class="fb2-poem">');
          break;
        case "stanza":
          this.emitOpen("div", '<div class="fb2-stanza">');
          break;
        case "annotation":
          this.emitOpen("div", '<div class="fb2-annotation">');
          break;
        case "strong":
          this.emitOpen("strong", "<strong>");
          break;
        case "emphasis":
          this.emitOpen("em", "<em>");
          break;
        case "code":
          this.emitOpen("code", "<code>");
          break;
        case "sup":
          this.emitOpen("sup", "<sup>");
          break;
        case "sub":
          this.emitOpen("sub", "<sub>");
          break;
        case "strikethrough":
          this.emitOpen("s", "<s>");
          break;
        case "a": {
          const href = _Fb2Builder.attribute(attributes, ["href", "l:href", "xlink:href"]);
          if (href.length === 0 || href.toLowerCase().startsWith("javascript:")) {
            this.emitOpen("a", "<a>");
          } else {
            this.emitOpen("a", '<a href="' + HtmlText.escape(href) + '">');
          }
          break;
        }
        case "image":
          this.appendImage(_Fb2Builder.attribute(attributes, ["href", "l:href", "xlink:href"]));
          break;
        case "empty-line":
          this.emit('<div class="fb2-empty"></div>');
          break;
        case "table":
          this.emitOpen("table", '<table class="fb2-table">');
          break;
        case "tr":
          this.emitOpen("tr", "<tr>");
          break;
        case "td":
          this.emitOpen("td", "<td>");
          break;
        case "th":
          this.emitOpen("th", "<th>");
          break;
        default:
          break;
      }
    }
    handleEnd(name) {
      switch (name) {
        case "section":
          this.closeSection();
          break;
        case "title":
          this.closeTitle();
          break;
        case "subtitle":
        case "p":
        case "v":
        case "text-author":
          this.emitClose("p");
          break;
        case "epigraph":
        case "cite":
        case "poem":
        case "stanza":
        case "annotation":
          this.emitClose("div");
          break;
        case "strong":
          this.emitClose("strong");
          break;
        case "emphasis":
          this.emitClose("em");
          break;
        case "code":
          this.emitClose("code");
          break;
        case "sup":
          this.emitClose("sup");
          break;
        case "sub":
          this.emitClose("sub");
          break;
        case "strikethrough":
          this.emitClose("s");
          break;
        case "a":
          this.emitClose("a");
          break;
        case "table":
          this.emitClose("table");
          break;
        case "tr":
          this.emitClose("tr");
          break;
        case "td":
          this.emitClose("td");
          break;
        case "th":
          this.emitClose("th");
          break;
        default:
          break;
      }
    }
    appendImage(href) {
      if (href.length === 0) {
        return;
      }
      let identifier = href;
      if (identifier.startsWith("#")) {
        identifier = identifier.substring(1);
      }
      const path = this.imagePaths.get(identifier);
      if (path === void 0) {
        return;
      }
      this.emitOpen("img", '<img class="fb2-image" src="' + HtmlText.escape(path) + '" alt="">', true);
    }
    closeTitle() {
      const title = HtmlText.collapseWhitespace(this.titleText);
      if (this.titleIsHeading) {
        const frame = this.sectionStack[this.sectionStack.length - 1];
        if (frame !== void 0) {
          frame.title = title;
          frame.titleAnchor = this.titleAnchor;
          frame.titleLevel = this.titleLevel;
          frame.titleProgress = this.titleProgress;
        }
      }
      this.emitClose("div");
      this.titleActive = false;
      this.titleText = "";
      this.titleAnchor = "";
      this.titleIsHeading = false;
    }
    closeSection() {
      const frame = this.sectionStack.pop();
      if (frame !== void 0) {
        const bodyText = frame.text;
        let combined = frame.title;
        if (combined.length > 0 && bodyText.trim().length > 0) {
          combined += "\n" + bodyText;
        } else if (combined.length === 0) {
          combined = bodyText;
        }
        frame.combined = combined;
      }
      this.sectionDepth = Math.max(0, this.sectionDepth - 1);
      this.emitClose("section");
      if (this.openTags.length === 0) {
        this.endFragment();
      }
    }
    // MARK: - 文本
    handleText(text) {
      if (text.length === 0) {
        return;
      }
      const decoded = HtmlText.decodeEntities(text);
      if (this.titleActive) {
        this.titleText += decoded;
      } else if (this.sectionStack.length > 0) {
        const frame = this.sectionStack[this.sectionStack.length - 1];
        frame.text += decoded;
      }
      this.emit(HtmlText.escape(decoded));
    }
    handleCData(text) {
      if (text.length === 0) {
        return;
      }
      if (this.titleActive) {
        this.titleText += text;
      } else if (this.sectionStack.length > 0) {
        const frame = this.sectionStack[this.sectionStack.length - 1];
        frame.text += text;
      }
      this.emit(HtmlText.escape(text));
    }
    /**
     * 章节文本：每个有内容的 section 一章，顺序与 section 顺序一致。
     *
     * 注意：空的 section 会被渲染成 <section></section>，但既不进入文本模型
     * 也不进入目录，两份章节列表因此保持同样的长度。
     */
    collectSectionTexts() {
      const result = [];
      for (let i = 0; i < this.sections.length; i++) {
        const section = this.sections[i];
        if (section === void 0) {
          continue;
        }
        const text = _Fb2Builder.normalizeSectionText(section.combined);
        if (text.length > 0) {
          result.push(text);
        }
      }
      return result;
    }
    /**
     * 目录：与文本模型一一对应，每个有内容的 section 一条。
     *
     * 有标题的 section 用标题做目录项（锚点指向标题）；没有标题但有正文的
     * section 也要占一条，否则目录条目与文本模型章节会错位，章节序号对不上。
     * 这种 section 没有标题锚点，标题取正文的第一行。
     *
     * 三种 section 都不进两份列表：没有标题也没有正文的空 section（它仍会被
     * 渲染成 <section></section>）、以及格式错误导致没有闭合的 section（它的
     * 正文也不会进入文本模型，旧实现会在目录里留下一条没有对应文本章节的
     * 条目，章节序号因此错位）。
     */
    buildChapters() {
      const links = [];
      for (let i = 0; i < this.sections.length; i++) {
        const section = this.sections[i];
        if (section === void 0) {
          continue;
        }
        const text = _Fb2Builder.normalizeSectionText(section.combined);
        if (text.length === 0) {
          continue;
        }
        const link = new ChapterLink();
        if (section.title.length > 0) {
          link.title = section.title;
          link.anchorId = section.titleAnchor;
          link.level = section.titleLevel;
          link.progress = section.titleProgress;
          link.locatorText = "";
        } else {
          link.title = HtmlText.truncate(HtmlText.firstLine(text, 80), 80);
          link.anchorId = "";
          link.level = section.level;
          link.progress = section.progress;
          link.locatorText = HtmlText.firstLine(text, 60);
        }
        links.push(link);
      }
      return links;
    }
    static normalizeSectionText(value) {
      const normalized = HtmlText.normalizeNewlines(value).replace(/[ \t\u3000]+/g, " ");
      const lines = normalized.split("\n");
      const kept = [];
      let blank = false;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.length === 0) {
          if (!blank && kept.length > 0) {
            kept.push("");
            blank = true;
          }
          continue;
        }
        kept.push(line);
        blank = false;
      }
      return kept.join("\n").trim();
    }
    // MARK: - 文档结构辅助
    /** 返回所有 body 元素的内部 XML。 */
    static bodySections(xml) {
      const result = [];
      const openPattern = /<body\b[^>]*>/gi;
      let match = openPattern.exec(xml);
      while (match !== null) {
        const start = match.index + match[0].length;
        const closePattern = /<\/body\s*>/gi;
        closePattern.lastIndex = start;
        const closeMatch = closePattern.exec(xml);
        if (closeMatch === null) {
          result.push(xml.substring(start));
          break;
        }
        result.push(xml.substring(start, closeMatch.index));
        openPattern.lastIndex = closeMatch.index + closeMatch[0].length;
        match = openPattern.exec(xml);
      }
      return result;
    }
    static firstTagInner(xml, tag) {
      const openPattern = new RegExp("<" + tag + "\\b[^>]*>", "i");
      const open = openPattern.exec(xml);
      if (open === null) {
        return "";
      }
      const start = open.index + open[0].length;
      if (open[0].endsWith("/>")) {
        return "";
      }
      const closePattern = new RegExp("</" + tag + "\\s*>", "i");
      closePattern.lastIndex = start;
      const close = closePattern.exec(xml);
      if (close === null) {
        return "";
      }
      return xml.substring(start, close.index);
    }
  };

  // packages/core/src/main/ets/parser/MarkdownRenderer.ts
  var HARD_BREAK = "\uE00F";
  var TOKEN_OPEN2 = "\uE000";
  var TOKEN_CLOSE2 = "\uE001";
  var MarkdownHeading = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "identifier", "");
      __publicField(this, "level", 1);
      __publicField(this, "progress", 0);
    }
  };
  var BlockLines = class {
    constructor(lines, offsets) {
      __publicField(this, "lines", []);
      __publicField(this, "offsets", []);
      this.lines = lines;
      this.offsets = offsets;
    }
    offsetAt(index) {
      if (index < 0 || index >= this.offsets.length) {
        return 0;
      }
      return this.offsets[index];
    }
  };
  var HeadingMatch = class {
    constructor() {
      __publicField(this, "level", 1);
      __publicField(this, "text", "");
    }
  };
  var FenceInfo = class {
    constructor() {
      __publicField(this, "character", "`");
      __publicField(this, "length", 3);
      __publicField(this, "info", "");
    }
  };
  var ListMarker = class {
    constructor() {
      __publicField(this, "indent", 0);
      __publicField(this, "ordered", false);
      __publicField(this, "start", 1);
      __publicField(this, "content", "");
      __publicField(this, "contentIndent", 0);
    }
  };
  var ListResult = class {
    constructor() {
      __publicField(this, "html", "");
      __publicField(this, "next", 0);
    }
  };
  var TableInfo = class {
    constructor() {
      __publicField(this, "headers", []);
      __publicField(this, "alignments", []);
      __publicField(this, "rows", []);
      __publicField(this, "next", 0);
    }
  };
  var TaskInfo = class {
    constructor() {
      __publicField(this, "checked", false);
      __publicField(this, "content", "");
    }
  };
  var Destination = class {
    constructor() {
      __publicField(this, "url", "");
      __publicField(this, "title", null);
    }
  };
  var ImageStore = class _ImageStore {
    constructor(loader) {
      __publicField(this, "loader", null);
      __publicField(this, "assets", []);
      __publicField(this, "sequence", 0);
      this.loader = loader;
    }
    getAssets() {
      return this.assets;
    }
    /**
     * 返回可写入 img src 的路径；无法读取本地图片时返回 null，
     * 由调用方回退到原始相对路径。
     */
    resolve(source) {
      if (this.loader === null || source.length === 0) {
        return null;
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(source) || source.startsWith("//") || source.startsWith("\\")) {
        return null;
      }
      const path = source;
      const bytes = this.loader(path);
      if (bytes === null || bytes.length === 0) {
        return null;
      }
      const extension = _ImageStore.extensionOf(path);
      const assetPath = "assets/md-" + this.sequence + "." + extension;
      this.sequence += 1;
      const asset = new AssetBlob();
      asset.path = assetPath;
      asset.bytes = bytes;
      asset.mime = HtmlText.guessMime(assetPath);
      this.assets.push(asset);
      return assetPath;
    }
    static extensionOf(path) {
      let value = path;
      const query = value.indexOf("?");
      if (query >= 0) {
        value = value.substring(0, query);
      }
      const hash = value.indexOf("#");
      if (hash >= 0) {
        value = value.substring(0, hash);
      }
      const dot = value.lastIndexOf(".");
      if (dot < 0 || dot === value.length - 1) {
        return "bin";
      }
      const raw = value.substring(dot + 1).toLowerCase();
      let cleaned = "";
      for (let i = 0; i < raw.length; i++) {
        const ch = raw.charAt(i);
        if (ch >= "a" && ch <= "z" || ch >= "0" && ch <= "9") {
          cleaned += ch;
        }
      }
      return cleaned.length > 0 ? cleaned : "bin";
    }
  };
  function renderMarkdown(source, imageLoader) {
    const book = new RenderedBook();
    const store = new ImageStore(imageLoader);
    const builder = new MarkdownBuilder(store);
    const renderedHtml = HtmlSanitizer.sanitizeBody(builder.render(source));
    book.html = renderedHtml;
    book.textModel = buildMarkdownTextModel(renderedHtml);
    book.assets = store.getAssets();
    const headings = builder.getHeadings();
    for (let i = 0; i < headings.length; i++) {
      const heading = headings[i];
      const link = new ChapterLink();
      link.title = heading.title;
      link.anchorId = heading.identifier;
      link.level = heading.level;
      link.progress = heading.progress;
      link.locatorText = "";
      book.chapters.push(link);
    }
    return book;
  }
  function buildMarkdownTextModel(html) {
    const texts = [];
    const pattern = /<h[1-6]\b[^>]*>/gi;
    const ranges = [];
    let match = pattern.exec(html);
    while (match !== null) {
      ranges.push(match.index);
      match = pattern.exec(html);
    }
    if (ranges.length === 0 || ranges[0] > 0) {
      ranges.unshift(0);
    }
    ranges.push(html.length);
    for (let i = 0; i < ranges.length - 1; i++) {
      const segment = html.substring(ranges[i], ranges[i + 1]);
      const text = HtmlText.stripTags(segment);
      if (text.length > 0) {
        texts.push(text);
      }
    }
    return HtmlText.buildTextModel(texts);
  }
  var MarkdownBuilder = class _MarkdownBuilder {
    constructor(store) {
      __publicField(this, "store");
      __publicField(this, "headings", []);
      __publicField(this, "headingCount", 0);
      __publicField(this, "totalLength", 1);
      this.store = store;
    }
    getHeadings() {
      return this.headings;
    }
    render(source) {
      const normalized = HtmlText.normalizeNewlines(source);
      const allLines = normalized.split("\n");
      const lines = _MarkdownBuilder.stripFrontMatter(allLines);
      const offsets = [];
      let cursor = 0;
      for (let i = 0; i < lines.length; i++) {
        offsets.push(cursor);
        cursor += lines[i].length + 1;
      }
      this.totalLength = Math.max(1, cursor);
      return this.renderBlocks(new BlockLines(lines, offsets), false);
    }
    renderBlocks(block, tight) {
      const lines = block.lines;
      const output = [];
      let index = 0;
      while (index < lines.length) {
        const line = lines[index];
        if (line.trim().length === 0) {
          index += 1;
          continue;
        }
        const fence = _MarkdownBuilder.fenceStart(line);
        if (fence !== null) {
          const codeLines = [];
          let cursor = index + 1;
          while (cursor < lines.length) {
            if (_MarkdownBuilder.isFenceClose(lines[cursor], fence)) {
              cursor += 1;
              break;
            }
            codeLines.push(lines[cursor]);
            cursor += 1;
          }
          output.push(_MarkdownBuilder.codeBlockHTML(codeLines.join("\n"), fence.info));
          index = cursor;
          continue;
        }
        if (_MarkdownBuilder.isIndentedCode(line)) {
          const codeLines = [];
          let cursor = index;
          while (cursor < lines.length) {
            const candidate = lines[cursor];
            if (candidate.trim().length === 0) {
              codeLines.push("");
              cursor += 1;
              continue;
            }
            if (!_MarkdownBuilder.isIndentedCode(candidate)) {
              break;
            }
            codeLines.push(_MarkdownBuilder.stripIndent(candidate, 4));
            cursor += 1;
          }
          while (codeLines.length > 0 && codeLines[codeLines.length - 1].length === 0) {
            codeLines.pop();
          }
          output.push(_MarkdownBuilder.codeBlockHTML(codeLines.join("\n"), ""));
          index = cursor;
          continue;
        }
        const heading = _MarkdownBuilder.heading(line);
        if (heading !== null) {
          output.push(this.headingHTML(heading.level, heading.text, block.offsetAt(index)));
          index += 1;
          continue;
        }
        if (_MarkdownBuilder.isThematicBreak(line)) {
          output.push("<hr>");
          index += 1;
          continue;
        }
        if (_MarkdownBuilder.blockquoteContent(line) !== null) {
          const quoteLines = [];
          const quoteOffsets = [];
          let cursor = index;
          while (cursor < lines.length) {
            const content = _MarkdownBuilder.blockquoteContent(lines[cursor]);
            if (content !== null) {
              quoteLines.push(content);
              quoteOffsets.push(block.offsetAt(cursor));
              cursor += 1;
              continue;
            }
            if (lines[cursor].trim().length === 0) {
              let next = cursor + 1;
              while (next < lines.length && lines[next].trim().length === 0) {
                next += 1;
              }
              if (next < lines.length && _MarkdownBuilder.blockquoteContent(lines[next]) !== null) {
                quoteLines.push("");
                quoteOffsets.push(block.offsetAt(next));
                cursor += 1;
                continue;
              }
            }
            break;
          }
          const inner = this.renderBlocks(new BlockLines(quoteLines, quoteOffsets), false);
          output.push("<blockquote>\n" + inner + "\n</blockquote>");
          index = cursor;
          continue;
        }
        if (_MarkdownBuilder.listMarker(line) !== null) {
          const result = this.renderList(block, index);
          output.push(result.html);
          index = result.next;
          continue;
        }
        const table = this.tableDescriptor(block, index);
        if (table !== null) {
          output.push(this.tableHTML(table));
          index = table.next;
          continue;
        }
        const paragraphLines = [];
        const paragraphOffsets = [];
        let setextLevel = 0;
        const paragraphStart = index;
        while (index < lines.length) {
          const candidate = lines[index];
          if (candidate.trim().length === 0) {
            break;
          }
          if (paragraphLines.length > 0) {
            const level = _MarkdownBuilder.setextUnderlineLevel(candidate);
            if (level > 0) {
              setextLevel = level;
              index += 1;
              break;
            }
            if (this.beginsBlock(block, index)) {
              break;
            }
          }
          paragraphLines.push(candidate);
          paragraphOffsets.push(block.offsetAt(index));
          index += 1;
        }
        if (setextLevel > 0 && paragraphLines.length > 0) {
          const text = this.joinedParagraph(paragraphLines);
          output.push(this.headingHTML(setextLevel, text, block.offsetAt(paragraphStart)));
        } else if (paragraphLines.length > 0) {
          output.push(this.paragraphHTML(paragraphLines, tight));
        }
      }
      return output.join("\n");
    }
    // MARK: - 块级输出
    paragraphHTML(lines, tight) {
      const text = this.joinedParagraph(lines);
      const inline = new InlineRenderer(this.store).render(text);
      return tight ? inline : "<p>" + inline + "</p>";
    }
    headingHTML(level, text, offset) {
      const identifier = "md-h-" + this.headingCount;
      this.headingCount += 1;
      const heading = new MarkdownHeading();
      heading.title = _MarkdownBuilder.plainHeadingTitle(text);
      heading.identifier = identifier;
      heading.level = level;
      heading.progress = this.totalLength > 0 ? offset / this.totalLength : 0;
      this.headings.push(heading);
      const inline = new InlineRenderer(this.store).render(text);
      return "<h" + level + ' id="' + identifier + '">' + inline + "</h" + level + ">";
    }
    static codeBlockHTML(code, info) {
      let className = "";
      const parts = info.split(/[ \t]+/);
      if (parts.length > 0 && parts[0].length > 0) {
        const language = parts[0];
        let allowed = "";
        for (let i = 0; i < language.length; i++) {
          const ch = language.charAt(i);
          const code2 = language.charCodeAt(i);
          const isLetter = code2 >= 65 && code2 <= 90 || code2 >= 97 && code2 <= 122;
          const isDigit = code2 >= 48 && code2 <= 57;
          if (isLetter || isDigit || "-_+#.".indexOf(ch) >= 0) {
            allowed += ch;
          }
        }
        if (allowed.length > 0) {
          className = ' class="language-' + allowed + '"';
        }
      }
      return "<pre><code" + className + ">" + HtmlText.escape(code) + "</code></pre>";
    }
    joinedParagraph(lines) {
      let result = "";
      let previousWasHardBreak = false;
      for (let i = 0; i < lines.length; i++) {
        const rawLine = lines[i];
        const trimmedLine = rawLine.trim();
        const hardBreak = rawLine.endsWith("  ") || trimmedLine.endsWith("\\");
        let content = trimmedLine;
        if (content.endsWith("\\")) {
          content = content.substring(0, content.length - 1);
        }
        if (i > 0 && !previousWasHardBreak) {
          result += _MarkdownBuilder.softSeparator(result, content);
        }
        result += content;
        if (hardBreak) {
          result += HARD_BREAK;
        }
        previousWasHardBreak = hardBreak;
      }
      return result;
    }
    /** 中文之间不插空格，避免换行在段内产生空隙。 */
    static softSeparator(previous, next) {
      if (previous.length === 0 || next.length === 0) {
        return "";
      }
      const last = previous.charCodeAt(previous.length - 1);
      const first = next.charCodeAt(0);
      return _MarkdownBuilder.isCJK(last) && _MarkdownBuilder.isCJK(first) ? "" : " ";
    }
    static isCJK(code) {
      return code >= 11904 && code <= 40959 || code >= 63744 && code <= 64255 || code >= 65072 && code <= 65103 || code >= 65280 && code <= 65519;
    }
    static heading(line) {
      const indent = _MarkdownBuilder.leadingColumns(line);
      if (indent >= 4) {
        return null;
      }
      const content = _MarkdownBuilder.stripIndent(line, indent);
      let hashes = 0;
      while (hashes < content.length && content.charAt(hashes) === "#") {
        hashes += 1;
      }
      if (hashes < 1 || hashes > 6 || hashes >= content.length) {
        return null;
      }
      const separator = content.charAt(hashes);
      if (separator !== " " && separator !== "	") {
        return null;
      }
      let text = content.substring(hashes).trim();
      if (text.endsWith("#")) {
        let candidate = text;
        while (candidate.endsWith("#")) {
          candidate = candidate.substring(0, candidate.length - 1);
        }
        if (candidate.length === 0) {
          text = "";
        } else {
          const last = candidate.charAt(candidate.length - 1);
          if (last === " " || last === "	") {
            text = candidate.trim();
          }
        }
      }
      const match = new HeadingMatch();
      match.level = hashes;
      match.text = text;
      return match;
    }
    static setextUnderlineLevel(line) {
      const trimmed = line.trim();
      if (trimmed.length === 0) {
        return 0;
      }
      let allEquals = true;
      let allDashes = true;
      for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed.charAt(i);
        if (ch !== "=") {
          allEquals = false;
        }
        if (ch !== "-") {
          allDashes = false;
        }
      }
      if (allEquals) {
        return 1;
      }
      if (allDashes) {
        return 2;
      }
      return 0;
    }
    static isThematicBreak(line) {
      const trimmed = line.trim();
      let characters = "";
      for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed.charAt(i);
        if (ch !== " " && ch !== "	") {
          characters += ch;
        }
      }
      if (characters.length < 3) {
        return false;
      }
      const first = characters.charAt(0);
      if ("*_-".indexOf(first) < 0) {
        return false;
      }
      for (let i = 1; i < characters.length; i++) {
        if (characters.charAt(i) !== first) {
          return false;
        }
      }
      return true;
    }
    static fenceStart(line) {
      const indent = _MarkdownBuilder.leadingColumns(line);
      if (indent >= 4) {
        return null;
      }
      const content = _MarkdownBuilder.stripIndent(line, indent);
      if (content.length === 0) {
        return null;
      }
      const first = content.charAt(0);
      if (first !== "`" && first !== "~") {
        return null;
      }
      let run = 0;
      while (run < content.length && content.charAt(run) === first) {
        run += 1;
      }
      if (run < 3) {
        return null;
      }
      const info = content.substring(run).trim();
      if (first === "`" && info.indexOf("`") >= 0) {
        return null;
      }
      const fence = new FenceInfo();
      fence.character = first;
      fence.length = run;
      fence.info = info;
      return fence;
    }
    static isFenceClose(line, fence) {
      const indent = _MarkdownBuilder.leadingColumns(line);
      if (indent >= 4) {
        return false;
      }
      const trimmed = _MarkdownBuilder.stripIndent(line, indent).trim();
      if (trimmed.length < fence.length) {
        return false;
      }
      for (let i = 0; i < trimmed.length; i++) {
        if (trimmed.charAt(i) !== fence.character) {
          return false;
        }
      }
      return true;
    }
    static isIndentedCode(line) {
      return line.startsWith("    ") || line.startsWith("	");
    }
    static blockquoteContent(line) {
      const indent = _MarkdownBuilder.leadingColumns(line);
      if (indent >= 4) {
        return null;
      }
      let content = _MarkdownBuilder.stripIndent(line, indent);
      if (content.length === 0 || content.charAt(0) !== ">") {
        return null;
      }
      content = content.substring(1);
      if (content.startsWith(" ")) {
        content = content.substring(1);
      }
      return content;
    }
    beginsBlock(block, index) {
      const line = block.lines[index];
      if (line.trim().length === 0) {
        return true;
      }
      if (_MarkdownBuilder.fenceStart(line) !== null) {
        return true;
      }
      if (_MarkdownBuilder.heading(line) !== null) {
        return true;
      }
      if (_MarkdownBuilder.blockquoteContent(line) !== null) {
        return true;
      }
      if (_MarkdownBuilder.listMarker(line) !== null) {
        return true;
      }
      if (_MarkdownBuilder.isThematicBreak(line)) {
        return true;
      }
      if (this.tableDescriptor(block, index) !== null) {
        return true;
      }
      return false;
    }
    // MARK: - 列表
    static listMarker(line) {
      const indent = _MarkdownBuilder.leadingColumns(line);
      const content = _MarkdownBuilder.stripIndent(line, indent);
      if (content.length === 0) {
        return null;
      }
      let markerWidth = 0;
      let ordered = false;
      let start = 1;
      const first = content.charAt(0);
      if ("-+*".indexOf(first) >= 0) {
        if (content.length < 2) {
          return null;
        }
        const after = content.charAt(1);
        if (after !== " " && after !== "	") {
          return null;
        }
        markerWidth = 1;
      } else {
        let digits = 0;
        while (digits < content.length) {
          const ch = content.charAt(digits);
          if (ch < "0" || ch > "9") {
            break;
          }
          digits += 1;
        }
        if (digits === 0 || digits > 9 || digits >= content.length) {
          return null;
        }
        const separator = content.charAt(digits);
        if (separator !== "." && separator !== ")") {
          return null;
        }
        if (digits + 1 >= content.length) {
          return null;
        }
        const afterMarker = content.charAt(digits + 1);
        if (afterMarker !== " " && afterMarker !== "	") {
          return null;
        }
        ordered = true;
        const parsedStart = parseInt(content.substring(0, digits), 10);
        start = parsedStart > 0 ? parsedStart : 1;
        markerWidth = digits + 1;
      }
      let contentStart = markerWidth;
      let whitespaceColumns = 0;
      while (contentStart < content.length) {
        const ch = content.charAt(contentStart);
        if (ch === " ") {
          whitespaceColumns += 1;
        } else if (ch === "	") {
          whitespaceColumns += 4;
        } else {
          break;
        }
        contentStart += 1;
      }
      const marker = new ListMarker();
      marker.indent = indent;
      marker.ordered = ordered;
      marker.start = start;
      marker.content = content.substring(contentStart);
      marker.contentIndent = indent + markerWidth + whitespaceColumns;
      return marker;
    }
    renderList(block, startIndex) {
      const lines = block.lines;
      const result = new ListResult();
      const first = _MarkdownBuilder.listMarker(lines[startIndex]);
      if (first === null) {
        result.html = "";
        result.next = startIndex;
        return result;
      }
      const baseIndent = first.indent;
      const ordered = first.ordered;
      const contentIndent = Math.max(first.contentIndent, baseIndent + 2);
      const items = [];
      const itemOffsets = [];
      let current = [];
      let currentOffsets = [];
      let started = false;
      let cursor = startIndex;
      while (cursor < lines.length) {
        const line = lines[cursor];
        if (line.trim().length === 0) {
          let next = cursor + 1;
          while (next < lines.length && lines[next].trim().length === 0) {
            next += 1;
          }
          if (next >= lines.length) {
            break;
          }
          const nextMarker = _MarkdownBuilder.listMarker(lines[next]);
          const nextIndent = _MarkdownBuilder.leadingColumns(lines[next]);
          const continues = nextIndent > baseIndent || nextMarker !== null && nextMarker.indent === baseIndent && nextMarker.ordered === ordered;
          if (continues) {
            cursor += 1;
            continue;
          }
          break;
        }
        const marker = _MarkdownBuilder.listMarker(line);
        if (marker !== null) {
          if (marker.indent === baseIndent) {
            if (marker.ordered !== ordered) {
              break;
            }
            if (started) {
              items.push(current);
              itemOffsets.push(currentOffsets);
            }
            current = [marker.content];
            currentOffsets = [block.offsetAt(cursor)];
            started = true;
            cursor += 1;
            continue;
          }
          if (marker.indent > baseIndent) {
            current.push(_MarkdownBuilder.stripIndent(line, Math.min(marker.indent, contentIndent)));
            currentOffsets.push(block.offsetAt(cursor));
            cursor += 1;
            continue;
          }
          break;
        }
        const indent = _MarkdownBuilder.leadingColumns(line);
        if (indent > baseIndent) {
          current.push(_MarkdownBuilder.stripIndent(line, Math.min(indent, contentIndent)));
          currentOffsets.push(block.offsetAt(cursor));
          cursor += 1;
          continue;
        }
        if (this.beginsBlock(block, cursor)) {
          break;
        }
        current.push(line.trim());
        currentOffsets.push(block.offsetAt(cursor));
        cursor += 1;
      }
      if (started) {
        items.push(current);
        itemOffsets.push(currentOffsets);
      }
      result.next = cursor;
      let hasTaskItem = false;
      const itemHTML = [];
      for (let i = 0; i < items.length; i++) {
        const itemLines = items[i];
        const offsets = itemOffsets[i];
        let task = null;
        if (itemLines.length > 0) {
          const parsed = _MarkdownBuilder.taskPrefix(itemLines[0]);
          if (parsed !== null) {
            task = parsed;
            itemLines[0] = parsed.content;
          }
        }
        const inner = this.renderBlocks(new BlockLines(itemLines, offsets), true);
        if (task !== null) {
          hasTaskItem = true;
          const symbol = task.checked ? "\u2611" : "\u2610";
          itemHTML.push('<li class="task-list-item"><span class="task-checkbox" aria-hidden="true">' + symbol + "</span> " + inner + "</li>");
        } else {
          itemHTML.push("<li>" + inner + "</li>");
        }
      }
      const tag = ordered ? "ol" : "ul";
      const classAttribute = hasTaskItem ? ' class="task-list"' : "";
      const startAttribute = ordered && first.start !== 1 ? ' start="' + first.start + '"' : "";
      result.html = "<" + tag + classAttribute + startAttribute + ">\n" + itemHTML.join("\n") + "\n</" + tag + ">";
      return result;
    }
    static taskPrefix(line) {
      if (line.length < 4 || line.charAt(0) !== "[" || line.charAt(2) !== "]" || line.charAt(3) !== " ") {
        return null;
      }
      const marker = line.charAt(1);
      if (marker !== " " && marker !== "x" && marker !== "X") {
        return null;
      }
      const task = new TaskInfo();
      task.checked = marker !== " ";
      task.content = line.substring(4);
      return task;
    }
    // MARK: - 表格
    tableDescriptor(block, index) {
      const lines = block.lines;
      if (index + 1 >= lines.length) {
        return null;
      }
      const headerLine = lines[index];
      if (headerLine.indexOf("|") < 0) {
        return null;
      }
      const separatorCells = _MarkdownBuilder.splitTableRow(lines[index + 1]);
      if (separatorCells.length === 0) {
        return null;
      }
      const alignments = [];
      for (let i = 0; i < separatorCells.length; i++) {
        const trimmed = separatorCells[i].trim();
        if (!/^:?-{3,}:?$/.test(trimmed)) {
          return null;
        }
        const left = trimmed.startsWith(":");
        const right = trimmed.endsWith(":");
        if (left && right) {
          alignments.push("center");
        } else if (right) {
          alignments.push("right");
        } else if (left) {
          alignments.push("left");
        } else {
          alignments.push("");
        }
      }
      const headers = _MarkdownBuilder.splitTableRow(headerLine);
      if (headers.length !== separatorCells.length) {
        return null;
      }
      const rows = [];
      let cursor = index + 2;
      while (cursor < lines.length) {
        const line = lines[cursor];
        if (line.trim().length === 0 || line.indexOf("|") < 0) {
          break;
        }
        if (_MarkdownBuilder.heading(line) !== null || _MarkdownBuilder.fenceStart(line) !== null || _MarkdownBuilder.blockquoteContent(line) !== null || _MarkdownBuilder.listMarker(line) !== null || _MarkdownBuilder.isThematicBreak(line)) {
          break;
        }
        const cells = _MarkdownBuilder.splitTableRow(line);
        const padded = [];
        for (let i = 0; i < headers.length; i++) {
          padded.push(i < cells.length ? cells[i] : "");
        }
        rows.push(padded);
        cursor += 1;
      }
      const table = new TableInfo();
      table.headers = headers;
      table.alignments = alignments;
      table.rows = rows;
      table.next = cursor;
      return table;
    }
    static splitTableRow(line) {
      const trimmed = line.trim();
      if (trimmed.indexOf("|") < 0) {
        return [];
      }
      const cells = [];
      let current = "";
      let escaped = false;
      let inCode = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line.charAt(i);
        if (escaped) {
          current += ch;
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          current += ch;
          escaped = true;
          continue;
        }
        if (ch === "`") {
          inCode = !inCode;
          current += ch;
          continue;
        }
        if (ch === "|" && !inCode) {
          cells.push(current);
          current = "";
          continue;
        }
        current += ch;
      }
      cells.push(current);
      if (trimmed.startsWith("|") && cells.length > 0 && cells[0].trim().length === 0) {
        cells.shift();
      }
      if (trimmed.endsWith("|") && cells.length > 0 && cells[cells.length - 1].trim().length === 0) {
        cells.pop();
      }
      return cells;
    }
    tableHTML(table) {
      let html = '<div class="table-wrap"><table><thead><tr>';
      for (let i = 0; i < table.headers.length; i++) {
        html += this.tableCell(table.headers[i], "th", table.alignments[i]);
      }
      html += "</tr></thead>";
      if (table.rows.length > 0) {
        html += "<tbody>";
        for (let r = 0; r < table.rows.length; r++) {
          const row = table.rows[r];
          html += "<tr>";
          for (let c = 0; c < row.length; c++) {
            html += this.tableCell(row[c], "td", table.alignments[c]);
          }
          html += "</tr>";
        }
        html += "</tbody>";
      }
      html += "</table></div>";
      return html;
    }
    tableCell(text, tag, alignment) {
      const style = alignment.length === 0 ? "" : ' style="text-align: ' + alignment + '"';
      const inline = new InlineRenderer(this.store).render(text.trim());
      return "<" + tag + style + ">" + inline + "</" + tag + ">";
    }
    // MARK: - 缩进辅助
    static leadingColumns(line) {
      let columns = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line.charAt(i);
        if (ch === " ") {
          columns += 1;
        } else if (ch === "	") {
          columns += 4;
        } else {
          break;
        }
      }
      return columns;
    }
    static stripIndent(line, columns) {
      let removed = 0;
      let index = 0;
      while (index < line.length && removed < columns) {
        const ch = line.charAt(index);
        if (ch === " ") {
          removed += 1;
        } else if (ch === "	") {
          removed += 4;
        } else {
          break;
        }
        index += 1;
      }
      return line.substring(index);
    }
    // MARK: - 文本处理
    /** 去掉 YAML front matter；只有开闭围栏之间确实像元数据时才剥离。 */
    static stripFrontMatter(lines) {
      if (lines.length === 0 || lines[0].trim() !== "---") {
        return lines;
      }
      const limit = Math.min(lines.length, 80);
      for (let index = 1; index < limit; index++) {
        const marker = lines[index].trim();
        if (marker !== "---" && marker !== "...") {
          continue;
        }
        let looksLikeMetadata = false;
        for (let i = 1; i < index; i++) {
          const value = lines[i].trim();
          if (value.length > 0 && (value.indexOf(":") >= 0 || value.startsWith("- "))) {
            looksLikeMetadata = true;
            break;
          }
        }
        if (looksLikeMetadata) {
          return lines.slice(index + 1);
        }
        return lines;
      }
      return lines;
    }
    /** 标题纯文本：去掉图片、链接与强调标记。 */
    static plainHeadingTitle(text) {
      let value = text;
      value = value.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
      value = value.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
      value = value.replace(/[*_`~]/g, "");
      return value.trim();
    }
  };
  var InlineRenderer = class _InlineRenderer {
    constructor(store) {
      __publicField(this, "tokens", []);
      __publicField(this, "store");
      this.store = store;
    }
    render(text) {
      let value = this.extractCodeSpans(text);
      value = this.protectEscapes(value);
      value = this.extractPattern(
        value,
        /!\[([^\]]*)\]\(((?:[^()\n]|\([^()\n]*\))*)\)/g,
        (match) => {
          return this.imageHTML(match[1], match[2]);
        }
      );
      value = this.extractPattern(
        value,
        /\[([^\]]+)\]\(((?:[^()\n]|\([^()\n]*\))*)\)/g,
        (match) => {
          return this.linkHTML(match[1], match[2]);
        }
      );
      value = this.extractPattern(
        value,
        /<((?:https?|mailto):[^\s<>]+)>/gi,
        (match) => {
          const destination = match[1];
          return '<a href="' + HtmlText.escape(destination) + '">' + HtmlText.escape(destination) + "</a>";
        }
      );
      value = this.extractRawHtmlTags(value);
      value = HtmlText.escape(value);
      value = this.applyEmphasis(value);
      value = value.split(HARD_BREAK).join("<br>");
      return this.restoreTokens(value);
    }
    stash(html) {
      this.tokens.push(html);
      return TOKEN_OPEN2 + (this.tokens.length - 1) + TOKEN_CLOSE2;
    }
    restoreTokens(input) {
      const pattern = new RegExp(TOKEN_OPEN2 + "([0-9]+)" + TOKEN_CLOSE2, "g");
      return input.replace(pattern, (match, digits) => {
        const index = parseInt(digits, 10);
        if (index >= 0 && index < this.tokens.length) {
          return this.tokens[index];
        }
        return "";
      });
    }
    extractPattern(input, pattern, build) {
      const matches = [];
      pattern.lastIndex = 0;
      let match = pattern.exec(input);
      while (match !== null) {
        matches.push(match);
        if (match[0].length === 0) {
          pattern.lastIndex += 1;
        }
        match = pattern.exec(input);
      }
      let result = input;
      for (let i = matches.length - 1; i >= 0; i--) {
        const current = matches[i];
        const replacement = this.stash(build(current));
        result = result.substring(0, current.index) + replacement + result.substring(current.index + current[0].length);
      }
      return result;
    }
    /**
     * Keeps HTML-shaped tags (e.g. <br>, <sub>, <u>) as raw markup tokens so the
     * final HtmlSanitizer.sanitizeBody pass can whitelist tags/attributes/URLs
     * instead of showing escaped tag text. Isolated `<` (such as `1 < 2`) and
     * unterminated/malformed tag openers stay in the stream and get escaped.
     */
    extractRawHtmlTags(input) {
      const parts = [];
      const length = input.length;
      let index = 0;
      while (index < length) {
        const lt = input.indexOf("<", index);
        if (lt < 0) {
          parts.push(input.substring(index));
          break;
        }
        if (lt > index) {
          parts.push(input.substring(index, lt));
        }
        if (input.startsWith("<!--", lt)) {
          const commentEnd = input.indexOf("-->", lt + 4);
          if (commentEnd >= 0) {
            index = commentEnd + 3;
          } else {
            parts.push("<");
            index = lt + 1;
          }
          continue;
        }
        let p = lt + 1;
        if (p < length && input.charAt(p) === "/") {
          p += 1;
        }
        if (p >= length || !_InlineRenderer.isAsciiAlpha(input.charCodeAt(p))) {
          parts.push("<");
          index = lt + 1;
          continue;
        }
        p += 1;
        while (p < length) {
          const code = input.charCodeAt(p);
          if (!_InlineRenderer.isAsciiAlpha(code) && !(code >= 48 && code <= 57) && code !== 45 && code !== 58) {
            break;
          }
          p += 1;
        }
        if (p < length) {
          const afterName = input.charAt(p);
          if (afterName !== " " && afterName !== "	" && afterName !== "\n" && afterName !== "\r" && afterName !== "\f" && afterName !== "/" && afterName !== ">") {
            parts.push("<");
            index = lt + 1;
            continue;
          }
        }
        let quote = 0;
        let end = -1;
        let cursor = p;
        while (cursor < length) {
          const ch = input.charAt(cursor);
          const code = input.charCodeAt(cursor);
          if (quote !== 0) {
            if (code === quote) {
              quote = 0;
            }
          } else if (ch === '"' || ch === "'") {
            quote = code;
          } else if (ch === "<") {
            break;
          } else if (ch === ">") {
            end = cursor;
            break;
          }
          cursor += 1;
        }
        if (end < 0) {
          parts.push("<");
          index = lt + 1;
          continue;
        }
        parts.push(this.stash(input.substring(lt, end + 1)));
        index = end + 1;
      }
      return parts.join("");
    }
    static isAsciiAlpha(code) {
      return code >= 65 && code <= 90 || code >= 97 && code <= 122;
    }
    protectEscapes(text) {
      const escapable = "\\`*_{}[]()#+-.!~>|<";
      let result = "";
      let index = 0;
      while (index < text.length) {
        const ch = text.charAt(index);
        if (ch === "\\" && index + 1 < text.length && escapable.indexOf(text.charAt(index + 1)) >= 0) {
          result += this.stash(HtmlText.escape(text.charAt(index + 1)));
          index += 2;
          continue;
        }
        result += ch;
        index += 1;
      }
      return result;
    }
    extractCodeSpans(input) {
      let result = "";
      let index = 0;
      while (index < input.length) {
        const ch = input.charAt(index);
        const escaped = index > 0 && input.charAt(index - 1) === "\\";
        if (ch !== "`" || escaped) {
          result += ch;
          index += 1;
          continue;
        }
        let run = 0;
        while (index + run < input.length && input.charAt(index + run) === "`") {
          run += 1;
        }
        let cursor = index + run;
        let closeStart = -1;
        while (cursor < input.length) {
          if (input.charAt(cursor) === "`") {
            let closeRun = 0;
            while (cursor + closeRun < input.length && input.charAt(cursor + closeRun) === "`") {
              closeRun += 1;
            }
            if (closeRun === run) {
              closeStart = cursor;
              break;
            }
            cursor += closeRun;
          } else {
            cursor += 1;
          }
        }
        if (closeStart < 0) {
          result += input.substring(index, index + run);
          index += run;
          continue;
        }
        let content = input.substring(index + run, closeStart);
        if (content.length > 2 && content.startsWith(" ") && content.endsWith(" ") && content.trim().length > 0) {
          content = content.substring(1, content.length - 1);
        }
        result += this.stash("<code>" + HtmlText.escape(content) + "</code>");
        index = closeStart + run;
      }
      return result;
    }
    applyEmphasis(input) {
      let value = input;
      value = this.replaceDelimited(value, /\*\*\*([\s\S]+?)\*\*\*/g, "<strong><em>", "</em></strong>");
      value = this.replaceDelimited(value, /___([\s\S]+?)___/g, "<strong><em>", "</em></strong>");
      value = this.replaceDelimited(value, /\*\*([\s\S]+?)\*\*/g, "<strong>", "</strong>");
      value = this.replaceDelimited(value, /__([\s\S]+?)__/g, "<strong>", "</strong>");
      value = this.replaceDelimited(value, /~~([\s\S]+?)~~/g, "<del>", "</del>");
      value = this.replaceDelimited(value, /\*([^*\n]+?)\*/g, "<em>", "</em>");
      value = value.replace(
        /(^|[^A-Za-z0-9_])_([^_\n]+?)_(?![A-Za-z0-9_])/g,
        (match, prefix, inner) => {
          if (!_InlineRenderer.isTightSpan(inner)) {
            return match;
          }
          return prefix + "<em>" + inner + "</em>";
        }
      );
      return value;
    }
    /**
     * 强调标记替换：要求首尾都不是空白，避免把 `a * b * c` 误判成斜体。
     * 使用分组而非后行断言，保证 ArkTS 正则引擎兼容。
     */
    replaceDelimited(input, pattern, open, close) {
      return input.replace(pattern, (match, inner) => {
        if (!_InlineRenderer.isTightSpan(inner)) {
          return match;
        }
        return open + inner + close;
      });
    }
    static isTightSpan(inner) {
      if (inner.length === 0) {
        return false;
      }
      const first = inner.charAt(0);
      const last = inner.charAt(inner.length - 1);
      return first.trim().length > 0 && last.trim().length > 0;
    }
    linkHTML(label, destination) {
      const parsed = _InlineRenderer.parseDestination(destination);
      const labelHTML = new _InlineRenderer(this.store).render(label);
      if (!_InlineRenderer.isSafeLink(parsed.url)) {
        return labelHTML;
      }
      const title = parsed.title !== null ? ' title="' + HtmlText.escape(parsed.title) + '"' : "";
      return '<a href="' + HtmlText.escape(parsed.url) + '"' + title + ">" + labelHTML + "</a>";
    }
    imageHTML(alt, destination) {
      const parsed = _InlineRenderer.parseDestination(destination);
      if (parsed.url.length === 0) {
        return HtmlText.escape(alt);
      }
      const resolved = this.store.resolve(parsed.url);
      const src = resolved !== null ? resolved : parsed.url;
      const title = parsed.title !== null ? ' title="' + HtmlText.escape(parsed.title) + '"' : "";
      return '<img src="' + HtmlText.escape(src) + '" alt="' + HtmlText.escape(alt) + '"' + title + ' loading="lazy">';
    }
    static parseDestination(raw) {
      const result = new Destination();
      const value = raw.trim();
      if (value.length === 0) {
        return result;
      }
      let urlPart = "";
      let rest = "";
      if (value.startsWith("<")) {
        const end = value.indexOf(">");
        if (end >= 0) {
          urlPart = value.substring(1, end);
          rest = value.substring(end + 1);
        } else {
          urlPart = value;
        }
      } else {
        let escaped = false;
        let index = 0;
        while (index < value.length) {
          const ch = value.charAt(index);
          if (escaped) {
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === " " || ch === "	") {
            break;
          }
          index += 1;
        }
        urlPart = value.substring(0, index);
        rest = value.substring(index);
      }
      let title = rest.trim();
      if (title.length >= 2 && title.startsWith('"') && title.endsWith('"')) {
        title = title.substring(1, title.length - 1);
      } else if (title.length >= 2 && title.startsWith("'") && title.endsWith("'")) {
        title = title.substring(1, title.length - 1);
      } else if (title.length >= 2 && title.startsWith("(") && title.endsWith(")")) {
        title = title.substring(1, title.length - 1);
      } else {
        title = "";
      }
      result.url = urlPart.split("\\ ").join(" ");
      result.title = title.length > 0 ? title : null;
      return result;
    }
    static isSafeLink(url) {
      const lower = url.toLowerCase();
      return lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("mailto:");
    }
  };

  // packages/core/src/main/ets/parser/MobiParser.ts
  var MobiError = class extends Error {
    constructor(code, message) {
      super(message);
      __publicField(this, "code", "");
      this.code = code;
    }
  };
  function mobiCorrupted() {
    return new MobiError("corrupted", "MOBI \u6587\u4EF6\u5DF2\u635F\u574F\u6216\u4E0D\u5B8C\u6574");
  }
  var RecordRange = class {
    constructor() {
      __publicField(this, "start", 0);
      __publicField(this, "end", 0);
    }
    size() {
      return this.end - this.start;
    }
  };
  var PalmDatabase = class {
    constructor(data) {
      __publicField(this, "data");
      __publicField(this, "ranges", []);
      this.data = data;
      if (data.length < 78) {
        throw new MobiError("notMOBI", "\u4E0D\u662F\u6709\u6548\u7684 MOBI/AZW \u6587\u4EF6");
      }
      const count = data[76] << 8 | data[77];
      if (count <= 0) {
        throw new MobiError("notMOBI", "\u4E0D\u662F\u6709\u6548\u7684 MOBI/AZW \u6587\u4EF6");
      }
      const starts = [];
      for (let index = 0; index < count; index++) {
        const offset = 78 + index * 8;
        if (offset + 4 > data.length) {
          throw mobiCorrupted();
        }
        starts.push(Bytes.readU32BE(data, offset));
      }
      starts.push(data.length);
      let previous = 78;
      for (let index = 0; index < count; index++) {
        const start = starts[index];
        const end = starts[index + 1];
        if (start < previous || start > end || end > data.length) {
          throw mobiCorrupted();
        }
        const range = new RecordRange();
        range.start = start;
        range.end = end;
        this.ranges.push(range);
        previous = start;
      }
    }
    count() {
      return this.ranges.length;
    }
    lengthOf(index) {
      if (index < 0 || index >= this.ranges.length) {
        return 0;
      }
      return this.ranges[index].size();
    }
    record(index) {
      if (index < 0 || index >= this.ranges.length) {
        return new Uint8Array(0);
      }
      const range = this.ranges[index];
      return this.data.subarray(range.start, range.end);
    }
  };
  var MOBIHeader = class {
    constructor(palm, index) {
      __publicField(this, "recordIndex", 0);
      __publicField(this, "compression", 0);
      __publicField(this, "textLength", 0);
      __publicField(this, "textRecordCount", 0);
      __publicField(this, "cryptoType", 0);
      __publicField(this, "headerLength", 0);
      __publicField(this, "codepage", 0);
      __publicField(this, "version", 0);
      __publicField(this, "minVersion", 0);
      __publicField(this, "firstResource", 0);
      __publicField(this, "huffOffset", 0);
      __publicField(this, "huffCount", 0);
      __publicField(this, "fdst", 0);
      __publicField(this, "fdstCount", 0);
      __publicField(this, "fragIndex", 0);
      __publicField(this, "skelIndex", 0);
      __publicField(this, "trailFlags", 0);
      __publicField(this, "title", "");
      __publicField(this, "author", "");
      __publicField(this, "exth", /* @__PURE__ */ new Map());
      const record = palm.record(index);
      if (record.length <= 40 || Bytes.ascii(record, 16, 4) !== "MOBI") {
        throw new MobiError("notMOBI", "\u4E0D\u662F\u6709\u6548\u7684 MOBI/AZW \u6587\u4EF6");
      }
      const u16 = (offset) => {
        if (offset < 0 || offset + 2 > record.length) {
          return 0;
        }
        return record[offset] << 8 | record[offset + 1];
      };
      const u32 = (offset) => {
        if (offset < 0 || offset + 4 > record.length) {
          return 0;
        }
        return Bytes.readU32BE(record, offset);
      };
      this.recordIndex = index;
      this.compression = u16(0);
      this.textLength = u32(4);
      this.textRecordCount = u16(8);
      this.cryptoType = u16(12);
      this.headerLength = u32(20);
      const page = u32(28);
      this.codepage = page;
      this.version = u32(36);
      this.minVersion = u32(104);
      this.firstResource = u32(108);
      this.huffOffset = u32(112);
      this.huffCount = u32(116);
      this.fdst = u32(192);
      this.fdstCount = u32(196);
      this.fragIndex = u32(248);
      this.skelIndex = u32(252);
      this.trailFlags = this.headerLength + 16 >= 244 ? u16(242) : 0;
      const exthOffset = 16 + this.headerLength;
      if ((u32(128) & 64) !== 0 && exthOffset + 12 <= record.length && Bytes.ascii(record, exthOffset, 4) === "EXTH") {
        const count = Bytes.readU32BE(record, exthOffset + 8);
        let position = exthOffset + 12;
        for (let i = 0; i < Math.max(count, 0); i++) {
          if (position + 8 > record.length) {
            break;
          }
          const type = Bytes.readU32BE(record, position);
          const size = Bytes.readU32BE(record, position + 4);
          if (size < 8 || position + size > record.length) {
            break;
          }
          this.exth.set(type, record.subarray(position + 8, position + size));
          position += size;
        }
      }
      const titleOffset = u32(84);
      const titleLength = u32(88);
      const titleBytes = titleOffset > 0 && titleLength > 0 && titleOffset + titleLength <= record.length ? record.subarray(titleOffset, titleOffset + titleLength) : new Uint8Array(0);
      this.title = MobiParser.decode(titleBytes, page).trim();
      const authorBytes = this.exth.get(100);
      if (authorBytes !== void 0) {
        this.author = MobiParser.decode(authorBytes, page).trim();
      }
    }
  };
  var MobiResources = class {
    constructor() {
      __publicField(this, "slotNames", /* @__PURE__ */ new Map());
      __publicField(this, "assets", []);
      __publicField(this, "coverPath", "");
    }
  };
  var MobiContent = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "author", "");
      /** 每章 body 级 HTML，阅读顺序与文本模型一致。 */
      __publicField(this, "parts", []);
      /** 与 parts 一一对应的纯文本。 */
      __publicField(this, "texts", []);
      __publicField(this, "assets", []);
      __publicField(this, "coverPath", "");
    }
  };
  var MobiDecompressor = class {
    decompress(input) {
      return input;
    }
  };
  var PassthroughDecompressor = class extends MobiDecompressor {
    decompress(input) {
      return input;
    }
  };
  var PalmDOCDecompressor = class extends MobiDecompressor {
    decompress(input) {
      const output = new ByteBuffer(Math.max(input.length * 2, 64));
      let position = 0;
      while (position < input.length) {
        const control = input[position];
        position += 1;
        if (control >= 1 && control <= 8) {
          const count = Math.min(control, input.length - position);
          if (count > 0) {
            output.pushBytes(input.subarray(position, position + count));
          }
          position += count;
        } else if (control === 0 || control >= 9 && control <= 127) {
          output.push(control);
        } else if (control >= 128 && control <= 191) {
          if (position < input.length) {
            const pair = control << 8 | input[position];
            position += 1;
            const distance = pair >> 3 & 2047;
            const length = (pair & 7) + 3;
            if (distance > 0 && distance <= output.size) {
              for (let i = 0; i < length; i++) {
                output.push(output.byteAtFromEnd(distance));
              }
            }
          }
        } else {
          output.push(32);
          output.push(control ^ 128);
        }
      }
      return output.toUint8Array();
    }
  };
  var HuffCode = class {
    constructor() {
      __publicField(this, "length", 0);
      __publicField(this, "terminal", false);
      __publicField(this, "maxCode", 0);
    }
  };
  var HuffPhrase = class {
    constructor() {
      __publicField(this, "bytes", new Uint8Array(0));
      __publicField(this, "literal", false);
    }
  };
  var HuffCDICDecompressor = class extends MobiDecompressor {
    constructor(huff, cdics) {
      super();
      __publicField(this, "firstTable", []);
      __publicField(this, "minCodes", []);
      __publicField(this, "maxCodes", []);
      __publicField(this, "phrases", []);
      if (huff.length < 24 || Bytes.ascii(huff, 0, 4) !== "HUFF") {
        throw mobiCorrupted();
      }
      for (let i = 0; i < 33; i++) {
        this.minCodes.push(0);
        this.maxCodes.push(0);
      }
      const firstOffset = Bytes.readU32BE(huff, 8);
      const secondOffset = Bytes.readU32BE(huff, 12);
      if (firstOffset + 256 * 4 > huff.length || secondOffset + 64 * 4 > huff.length) {
        throw mobiCorrupted();
      }
      for (let index = 0; index < 256; index++) {
        const value = Bytes.readU32BE(huff, firstOffset + index * 4);
        const length = value & 31;
        if (length <= 0 || length > 32) {
          throw mobiCorrupted();
        }
        const code = new HuffCode();
        code.length = length;
        code.terminal = (value & 128) !== 0;
        const low = (Math.floor(value / 256) + 1) % Math.pow(2, length);
        const product = low * Math.pow(2, 32 - length);
        code.maxCode = product > 0 ? product - 1 : 4294967295;
        this.firstTable.push(code);
      }
      for (let length = 1; length <= 32; length++) {
        const offset = secondOffset + (length - 1) * 8;
        if (offset + 8 > huff.length) {
          break;
        }
        const minimum = Bytes.readU32BE(huff, offset);
        const maximum = Bytes.readU32BE(huff, offset + 4);
        const minLow = minimum % Math.pow(2, length);
        this.minCodes[length] = minLow * Math.pow(2, 32 - length);
        const maxLow = (maximum + 1) % Math.pow(2, length);
        const maxProduct = maxLow * Math.pow(2, 32 - length);
        this.maxCodes[length] = maxProduct > 0 ? maxProduct - 1 : 4294967295;
      }
      for (let cdicIndex = 0; cdicIndex < cdics.length; cdicIndex++) {
        const cdic = cdics[cdicIndex];
        if (cdic.length < 16 || Bytes.ascii(cdic, 0, 4) !== "CDIC") {
          throw mobiCorrupted();
        }
        const phraseCount = Bytes.readU32BE(cdic, 8);
        const bits = Bytes.readU32BE(cdic, 12);
        if (bits <= 0 || bits >= 16) {
          throw mobiCorrupted();
        }
        const capacity = Math.min(
          Math.pow(2, bits),
          Math.max(phraseCount - this.phrases.length, 0)
        );
        if (capacity <= 0 || 16 + capacity * 2 > cdic.length) {
          continue;
        }
        for (let index = 0; index < capacity; index++) {
          const offset = 16 + index * 2;
          const phraseOffset = Bytes.readU16BE(cdic, offset);
          const headerPosition = 16 + phraseOffset;
          const phrase = new HuffPhrase();
          if (headerPosition + 2 > cdic.length) {
            this.phrases.push(phrase);
            continue;
          }
          const header = Bytes.readU16BE(cdic, headerPosition);
          const length = header & 32767;
          const start = headerPosition + 2;
          const end = Math.min(start + length, cdic.length);
          phrase.bytes = start <= end ? cdic.subarray(start, end) : new Uint8Array(0);
          phrase.literal = (header & 32768) !== 0;
          this.phrases.push(phrase);
        }
      }
    }
    decompress(input) {
      return this.unpack(input, 0);
    }
    /** 按位读取 32 位大端窗口；data 末尾已补 8 个 0。 */
    readBits32(data, bitOffset) {
      const byteIndex = bitOffset >>> 3;
      const shift = bitOffset & 7;
      let value = (data[byteIndex] << 24 | data[byteIndex + 1] << 16 | data[byteIndex + 2] << 8 | data[byteIndex + 3]) >>> 0;
      value = value << shift >>> 0;
      if (shift > 0) {
        value = (value | data[byteIndex + 4] >>> 8 - shift) >>> 0;
      }
      return value;
    }
    unpack(input, depth) {
      if (depth >= 32) {
        throw mobiCorrupted();
      }
      const data = new Uint8Array(input.length + 8);
      data.set(input, 0);
      let bitsLeft = input.length * 8;
      const output = new ByteBuffer(Math.max(input.length * 4, 64));
      let cursor = 0;
      while (bitsLeft > 0) {
        const code = this.readBits32(data, cursor);
        let entry = this.firstTable[code >>> 24];
        let length = entry.length;
        let codeMax = entry.maxCode;
        if (!entry.terminal) {
          while (length < 32 && code < this.minCodes[length]) {
            length += 1;
          }
          codeMax = this.maxCodes[length];
        }
        cursor += length;
        bitsLeft -= length;
        if (bitsLeft < 0) {
          break;
        }
        if (length <= 0 || length > 32) {
          break;
        }
        const shift = 32 - length;
        const index = codeMax - code >>> 0 >>> shift;
        if (index < 0 || index >= this.phrases.length) {
          break;
        }
        const phrase = this.phrases[index];
        if (phrase.literal) {
          output.pushBytes(phrase.bytes);
        } else {
          const expanded = this.unpack(phrase.bytes, depth + 1);
          const stored = new HuffPhrase();
          stored.bytes = expanded;
          stored.literal = true;
          this.phrases[index] = stored;
          output.pushBytes(expanded);
        }
      }
      return output.toUint8Array();
    }
  };
  var IndexEntry = class {
    constructor() {
      __publicField(this, "text", new Uint8Array(0));
      __publicField(this, "tags", /* @__PURE__ */ new Map());
    }
    /** 十进制文本值；含非数字时返回 -1。 */
    numericValue() {
      let value = 0;
      for (let i = 0; i < this.text.length; i++) {
        const byte = this.text[i];
        if (byte < 48 || byte > 57) {
          return -1;
        }
        value = value * 10 + (byte - 48);
      }
      return value;
    }
  };
  var TagDefinition = class {
    constructor() {
      __publicField(this, "tag", 0);
      __publicField(this, "valuesPerEntry", 0);
      __publicField(this, "mask", 0);
      __publicField(this, "endFlag", 0);
    }
  };
  var PendingTag = class {
    constructor() {
      __publicField(this, "tag", 0);
      __publicField(this, "count", -1);
      __publicField(this, "byteCount", -1);
      __publicField(this, "perEntry", 1);
    }
  };
  var VarWidth = class {
    constructor() {
      __publicField(this, "consumed", 0);
      __publicField(this, "value", 0);
    }
  };
  var SkeletonEntry = class {
    constructor() {
      __publicField(this, "fragmentCount", 0);
      __publicField(this, "start", 0);
      __publicField(this, "length", 0);
    }
  };
  var FragmentEntry = class {
    constructor() {
      __publicField(this, "insert", 0);
      __publicField(this, "start", 0);
      __publicField(this, "length", 0);
    }
  };
  var MobiHeading = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "level", 0);
    }
  };
  function isMOBI(bytes) {
    if (bytes.length < 78) {
      return false;
    }
    return Bytes.ascii(bytes, 60, 4) === "BOOK" && Bytes.ascii(bytes, 64, 4) === "MOBI";
  }
  function renderMOBI(bytes) {
    const book = new RenderedBook();
    let content;
    try {
      content = MobiParser.parseContainer(bytes);
    } catch (error) {
      if (error instanceof MobiError) {
        book.error = error.message;
      } else {
        book.error = "MOBI \u6587\u4EF6\u89E3\u6790\u5931\u8D25";
      }
      return book;
    }
    book.title = content.title;
    book.author = content.author;
    book.assets = content.assets;
    book.coverPath = content.coverPath;
    const sections = [];
    let totalText = 0;
    for (let i = 0; i < content.parts.length; i++) {
      const anchorId = "mobi-h-" + i;
      sections.push('<section class="mobi-chapter" id="' + anchorId + '">' + content.parts[i] + "</section>");
      totalText += content.texts[i].length;
    }
    book.html = sections.join("\n");
    book.textModel = HtmlText.buildTextModel(content.texts);
    let cursor = 0;
    for (let i = 0; i < content.parts.length; i++) {
      const text = content.texts[i];
      const heading = MobiParser.headingOf(content.parts[i]);
      const fallback = "\u7B2C " + (i + 1) + " \u7AE0";
      const link = new ChapterLink();
      link.title = heading.title.length > 0 ? heading.title : HtmlText.chapterTitle(text, fallback);
      link.anchorId = "mobi-h-" + i;
      link.level = heading.level > 0 ? heading.level : HtmlText.chapterHeadingLevel(text);
      link.progress = totalText > 0 ? cursor / totalText : 0;
      link.locatorText = HtmlText.firstLine(HtmlText.normalizeNewlines(text), 60);
      book.chapters.push(link);
      cursor += text.length;
    }
    return book;
  }
  var _MobiParser = class _MobiParser {
    static parseContainer(bytes) {
      const palm = new PalmDatabase(bytes);
      let header = new MOBIHeader(palm, 0);
      if (header.version < 8) {
        const limit = Math.max(palm.count() - 1, 1);
        for (let index = 1; index < limit; index++) {
          if (palm.lengthOf(index) !== 8) {
            continue;
          }
          const record = palm.record(index);
          const isBoundary = record.length === 4 && record[0] === 233 && record[1] === 142 && record[2] === 13 && record[3] === 10 || Bytes.ascii(record, 0, 8) === "BOUNDARY";
          if (!isBoundary) {
            continue;
          }
          const next = palm.record(index + 1);
          if (next.length <= 20 || Bytes.ascii(next, 16, 4) !== "MOBI") {
            continue;
          }
          const candidate = _MobiParser.tryHeader(palm, index + 1);
          if (candidate !== null && candidate.version >= 8) {
            header = candidate;
          }
        }
      }
      if (header.compression !== 1 && header.compression !== 2 && header.compression !== 17480) {
        throw new MobiError("unsupportedCompression", "\u4E0D\u652F\u6301\u7684 MOBI \u538B\u7F29\u65B9\u5F0F\uFF1A" + header.compression);
      }
      if (header.cryptoType !== 0) {
        throw new MobiError("encrypted", "\u5E26 DRM \u7684 Kindle \u4E66\u65E0\u6CD5\u89E3\u7801");
      }
      const raw = _MobiParser.rawMarkup(palm, header);
      if (raw.length === 0) {
        throw mobiCorrupted();
      }
      const resources = _MobiParser.collectResources(palm, header);
      const isKF8 = header.version >= 8;
      const content = new MobiContent();
      content.assets = resources.assets;
      content.coverPath = resources.coverPath;
      if (isKF8) {
        const documents = _MobiParser.kf8Documents(raw, palm, header);
        for (let i = 0; i < documents.length; i++) {
          const html = _MobiParser.decode(documents[i], header.codepage);
          const cleaned = _MobiParser.cleanKF8HTML(html, resources.slotNames);
          _MobiParser.appendPart(content, cleaned);
        }
      } else {
        const html = _MobiParser.cleanMobi6HTML(raw, header, resources.slotNames);
        const documents = _MobiParser.splitMobi6HTML(html);
        for (let i = 0; i < documents.length; i++) {
          _MobiParser.appendPart(content, documents[i]);
        }
      }
      if (content.parts.length === 0) {
        throw mobiCorrupted();
      }
      content.title = header.title;
      if (content.title.length === 0) {
        const updatedTitle = header.exth.get(503);
        if (updatedTitle !== void 0) {
          content.title = _MobiParser.decode(updatedTitle, header.codepage).trim();
        }
      }
      if (content.title.length === 0) {
        content.title = "MOBI \u7535\u5B50\u4E66";
      }
      content.author = header.author;
      return content;
    }
    /** 提取 body 并生成对应的纯文本；空章节直接跳过。 */
    static appendPart(content, document) {
      const body = _MobiParser.sanitizeHtml(_MobiParser.bodyContents(document));
      const text = _MobiParser.plainText(body);
      if (text.trim().length === 0) {
        return;
      }
      content.parts.push(body);
      content.texts.push(text);
    }
    static tryHeader(palm, index) {
      try {
        return new MOBIHeader(palm, index);
      } catch (error) {
        return null;
      }
    }
    // MARK: - 文本流
    static rawMarkup(palm, header) {
      const decompressor = _MobiParser.makeDecompressor(palm, header);
      const chunks = [];
      const last = Math.max(header.textRecordCount, 1);
      for (let index = 1; index <= last; index++) {
        const recordIndex = header.recordIndex + index;
        if (recordIndex >= palm.count()) {
          break;
        }
        const record = _MobiParser.trimTrailingEntries(palm.record(recordIndex), header);
        const piece = decompressor.decompress(record);
        if (piece.length > 0) {
          chunks.push(piece);
        }
      }
      let output = Bytes.concat(chunks);
      if (header.version < 8 && header.textLength > 0 && output.length > header.textLength) {
        output = output.subarray(0, header.textLength);
      }
      return output;
    }
    static trimTrailingEntries(record, header) {
      if (header.headerLength < 228 || header.minVersion < 5 || header.trailFlags <= 0) {
        return record;
      }
      let data = record;
      const flags = header.trailFlags;
      let trailers = 0;
      let bits = flags >> 1;
      while (bits !== 0) {
        trailers += bits & 1;
        bits >>= 1;
      }
      for (let i = 0; i < trailers; i++) {
        if (data.length < 4) {
          break;
        }
        let size = 0;
        for (let j = data.length - 4; j < data.length; j++) {
          const byte = data[j];
          if ((byte & 128) !== 0) {
            size = 0;
          }
          size = size << 7 | byte & 127;
        }
        if (size <= 0 || size > data.length) {
          break;
        }
        data = data.subarray(0, data.length - size);
      }
      if ((flags & 1) !== 0 && data.length > 0) {
        const lastByte = data[data.length - 1];
        const count = (lastByte & 3) + 1;
        if (count <= data.length) {
          data = data.subarray(0, data.length - count);
        }
      }
      return data;
    }
    static makeDecompressor(palm, header) {
      if (header.compression === 1) {
        return new PassthroughDecompressor();
      }
      if (header.compression === 2) {
        return new PalmDOCDecompressor();
      }
      if (header.compression === 17480) {
        const huffRecord = header.huffOffset + header.recordIndex;
        if (header.huffOffset <= 0 || header.huffOffset >= 65535 || huffRecord < 0 || huffRecord >= palm.count() || header.huffCount <= 0) {
          throw mobiCorrupted();
        }
        const cdics = [];
        for (let index = 1; index < header.huffCount; index++) {
          const record = huffRecord + index;
          if (record >= palm.count()) {
            break;
          }
          cdics.push(palm.record(record));
        }
        return new HuffCDICDecompressor(palm.record(huffRecord), cdics);
      }
      throw new MobiError("unsupportedCompression", "\u4E0D\u652F\u6301\u7684 MOBI \u538B\u7F29\u65B9\u5F0F\uFF1A" + header.compression);
    }
    // MARK: - KF8 文档重组
    static kf8Documents(raw, palm, header) {
      const flows = _MobiParser.fdstFlows(raw, palm, header);
      const text = flows.length > 0 ? flows[0] : raw;
      if (header.skelIndex === 65535 || header.fragIndex === 65535 || header.skelIndex === 4294967295 || header.fragIndex === 4294967295) {
        return [text];
      }
      const skelRecord = header.recordIndex + header.skelIndex;
      const fragRecord = header.recordIndex + header.fragIndex;
      let skeletons = [];
      let fragments = [];
      try {
        skeletons = _MobiParser.indexEntries(palm, skelRecord);
        fragments = _MobiParser.indexEntries(palm, fragRecord);
      } catch (error) {
        return [text];
      }
      if (skeletons.length === 0) {
        return [text];
      }
      const skeletonTable = [];
      for (let i = 0; i < skeletons.length; i++) {
        const range = skeletons[i].tags.get(6);
        if (range === void 0 || range.length < 2) {
          continue;
        }
        const skeleton = new SkeletonEntry();
        const counts = skeletons[i].tags.get(1);
        skeleton.fragmentCount = counts !== void 0 && counts.length > 0 ? counts[0] : 0;
        skeleton.start = range[0];
        skeleton.length = range[1];
        skeletonTable.push(skeleton);
      }
      const fragmentTable = [];
      for (let i = 0; i < fragments.length; i++) {
        const range = fragments[i].tags.get(6);
        if (range === void 0 || range.length < 2) {
          continue;
        }
        const insert = fragments[i].numericValue();
        if (insert < 0) {
          continue;
        }
        const fragment = new FragmentEntry();
        fragment.insert = insert;
        fragment.start = range[0];
        fragment.length = range[1];
        fragmentTable.push(fragment);
      }
      const documents = [];
      let fragmentPointer = 0;
      for (let i = 0; i < skeletonTable.length; i++) {
        const skeleton = skeletonTable[i];
        if (skeleton.start < 0 || skeleton.length < 0 || skeleton.start + skeleton.length > text.length) {
          continue;
        }
        let basePointer = skeleton.start + skeleton.length;
        let document = text.subarray(skeleton.start, basePointer);
        for (let j = 0; j < Math.max(skeleton.fragmentCount, 0); j++) {
          if (fragmentPointer >= fragmentTable.length) {
            break;
          }
          const fragment = fragmentTable[fragmentPointer];
          fragmentPointer += 1;
          if (fragment.start < 0 || fragment.length < 0 || basePointer + fragment.length > text.length) {
            break;
          }
          let insert = fragment.insert - skeleton.start;
          insert = Math.min(Math.max(insert, 0), document.length);
          document = _MobiParser.insertBytes(
            document,
            insert,
            text.subarray(basePointer, basePointer + fragment.length)
          );
          basePointer += fragment.length;
        }
        documents.push(document);
      }
      if (documents.length === 0) {
        return [text];
      }
      return documents;
    }
    static insertBytes(target, at, bytes) {
      const out = new Uint8Array(target.length + bytes.length);
      out.set(target.subarray(0, at), 0);
      out.set(bytes, at);
      out.set(target.subarray(at), at + bytes.length);
      return out;
    }
    static fdstFlows(raw, palm, header) {
      if (header.fdst <= 0 || header.fdst >= 65535 || header.fdstCount <= 1 || header.fdst + header.recordIndex >= palm.count()) {
        return [raw];
      }
      const data = palm.record(header.fdst + header.recordIndex);
      if (data.length < 12 || Bytes.ascii(data, 0, 4) !== "FDST") {
        return [raw];
      }
      const sectionCount = Bytes.readU32BE(data, 8);
      if (sectionCount <= 0) {
        return [raw];
      }
      const starts = [];
      for (let index = 0; index < sectionCount; index++) {
        const offset = 12 + index * 8;
        if (offset + 4 > data.length) {
          return [raw];
        }
        starts.push(Bytes.readU32BE(data, offset));
      }
      starts.push(raw.length);
      const flows = [];
      for (let index = 0; index < sectionCount; index++) {
        const start = Math.min(Math.max(starts[index], 0), raw.length);
        const end = Math.min(Math.max(starts[index + 1], start), raw.length);
        flows.push(raw.subarray(start, end));
      }
      return flows;
    }
    static indexEntries(palm, index) {
      if (index < 0 || index >= palm.count()) {
        throw mobiCorrupted();
      }
      const main = palm.record(index);
      if (main.length < 56 || Bytes.ascii(main, 0, 4) !== "INDX") {
        throw mobiCorrupted();
      }
      const headerLength = Bytes.readU32BE(main, 4);
      const sectionCount = Bytes.readU32BE(main, 24);
      const tagSectionStart = headerLength;
      if (tagSectionStart + 12 > main.length || Bytes.ascii(main, tagSectionStart, 4) !== "TAGX") {
        throw mobiCorrupted();
      }
      const tagTableEnd = Bytes.readU32BE(main, tagSectionStart + 4);
      const controlByteCount = Bytes.readU32BE(main, tagSectionStart + 8);
      const tagTable = [];
      if (tagTableEnd > 12) {
        let offset = tagSectionStart + 12;
        while (offset + 4 <= tagSectionStart + tagTableEnd && offset + 4 <= main.length) {
          const definition = new TagDefinition();
          definition.tag = main[offset];
          definition.valuesPerEntry = main[offset + 1];
          definition.mask = main[offset + 2];
          definition.endFlag = main[offset + 3];
          tagTable.push(definition);
          offset += 4;
        }
      }
      if (controlByteCount <= 0 || tagTable.length === 0) {
        throw mobiCorrupted();
      }
      const entries = [];
      for (let sectionIndex = 0; sectionIndex < Math.max(sectionCount, 1); sectionIndex++) {
        const recordIndex = index + 1 + sectionIndex;
        if (recordIndex >= palm.count()) {
          break;
        }
        const section = palm.record(recordIndex);
        if (section.length < 24) {
          continue;
        }
        const entryCount = Bytes.readU32BE(section, 24);
        const positionsStart = Bytes.readU32BE(section, 20);
        if (entryCount <= 0 || positionsStart + 4 + entryCount * 2 > section.length) {
          continue;
        }
        const positions = [];
        for (let entryIndex = 0; entryIndex < entryCount; entryIndex++) {
          const offset = positionsStart + 4 + entryIndex * 2;
          positions.push(Bytes.readU16BE(section, offset));
        }
        positions.push(positionsStart);
        for (let entryIndex = 0; entryIndex < entryCount; entryIndex++) {
          const start = positions[entryIndex];
          const end = positions[entryIndex + 1];
          if (start < 0 || start >= section.length || end > section.length || start >= end) {
            continue;
          }
          const textLength = section[start];
          const textStart = start + 1;
          const tagStart = textStart + textLength;
          if (tagStart > end || tagStart + controlByteCount > end) {
            continue;
          }
          const entry = new IndexEntry();
          entry.tags = _MobiParser.parseTags(section, tagStart, controlByteCount, tagTable);
          if (textLength > 0 && textStart + textLength <= section.length) {
            entry.text = section.subarray(textStart, textStart + textLength);
          }
          entries.push(entry);
        }
      }
      return entries;
    }
    static parseTags(bytes, tagStart, controlByteCount, tagTable) {
      let dataStart = tagStart + controlByteCount;
      let controlIndex = 0;
      const pending = [];
      for (let i = 0; i < tagTable.length; i++) {
        const definition = tagTable[i];
        if (definition.endFlag === 1) {
          controlIndex += 1;
          continue;
        }
        if (tagStart + controlIndex >= bytes.length) {
          break;
        }
        const controlByte = bytes[tagStart + controlIndex];
        const value = controlByte & definition.mask;
        if (value === 0) {
          continue;
        }
        const item = new PendingTag();
        item.tag = definition.tag;
        item.perEntry = definition.valuesPerEntry;
        if (value === definition.mask) {
          if (_MobiParser.popCount(definition.mask) > 1) {
            const width = _MobiParser.variableWidth(bytes, dataStart);
            if (width === null) {
              continue;
            }
            dataStart += width.consumed;
            item.byteCount = width.value;
          } else {
            item.count = 1;
          }
        } else {
          let shifted = value;
          let mask = definition.mask;
          while ((mask & 1) === 0) {
            mask >>= 1;
            shifted >>= 1;
          }
          item.count = shifted;
        }
        pending.push(item);
      }
      const map = /* @__PURE__ */ new Map();
      for (let i = 0; i < pending.length; i++) {
        const item = pending[i];
        const values = [];
        if (item.count >= 0) {
          const total = item.count * Math.max(item.perEntry, 1);
          for (let j = 0; j < total; j++) {
            const width = _MobiParser.variableWidth(bytes, dataStart);
            if (width === null) {
              break;
            }
            dataStart += width.consumed;
            values.push(width.value);
          }
        } else if (item.byteCount >= 0) {
          let consumedTotal = 0;
          while (consumedTotal < item.byteCount) {
            const width = _MobiParser.variableWidth(bytes, dataStart);
            if (width === null) {
              break;
            }
            dataStart += width.consumed;
            consumedTotal += width.consumed;
            values.push(width.value);
          }
        }
        map.set(item.tag, values);
      }
      return map;
    }
    static popCount(value) {
      let bits = value;
      let count = 0;
      while (bits !== 0) {
        count += bits & 1;
        bits >>= 1;
      }
      return count;
    }
    static variableWidth(bytes, offset) {
      let value = 0;
      let consumed = 0;
      while (offset + consumed < bytes.length) {
        const byte = bytes[offset + consumed];
        consumed += 1;
        if ((byte & 128) !== 0) {
          const result = new VarWidth();
          result.consumed = consumed;
          result.value = value * 128 + (byte & 127);
          return result;
        }
        value = value * 128 + (byte & 127);
        if (consumed > 4) {
          break;
        }
      }
      return null;
    }
    // MARK: - 资源
    static collectResources(palm, header) {
      const result = new MobiResources();
      const fallback = header.recordIndex + header.textRecordCount + 1;
      let start = fallback;
      if (header.firstResource > 0 && header.firstResource < 65535) {
        start = header.firstResource + header.recordIndex;
      }
      if (start <= 0 || start >= palm.count()) {
        return result;
      }
      for (let recordIndex = start; recordIndex < palm.count(); recordIndex++) {
        const slot = recordIndex - start + 1;
        const record = palm.record(recordIndex);
        const ext = _MobiParser.imageExtension(record);
        if (ext === null) {
          continue;
        }
        const path = "assets/mobi-" + slot + "." + ext;
        result.slotNames.set(slot, path);
        HtmlText.addAsset(result.assets, path, record);
      }
      const coverBytes = header.exth.get(201);
      if (coverBytes !== void 0 && coverBytes.length >= 4) {
        const coverSlot = Bytes.readU32BE(coverBytes, 0) + 1;
        const coverPath = result.slotNames.get(coverSlot);
        if (coverPath !== void 0) {
          result.coverPath = coverPath;
        }
      }
      return result;
    }
    static imageExtension(bytes) {
      if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216) {
        return "jpg";
      }
      if (bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) {
        return "png";
      }
      if (bytes.length >= 6 && Bytes.ascii(bytes, 0, 4) === "GIF8") {
        return "gif";
      }
      if (bytes.length >= 2 && bytes[0] === 66 && bytes[1] === 77) {
        return "bmp";
      }
      if (bytes.length >= 12 && Bytes.ascii(bytes, 0, 4) === "RIFF" && Bytes.ascii(bytes, 8, 4) === "WEBP") {
        return "webp";
      }
      return null;
    }
    // MARK: - Mobi6 标记
    static cleanMobi6HTML(raw, header, slotNames) {
      const bytes = _MobiParser.insertFilePositionAnchors(raw);
      let html = _MobiParser.decode(bytes, header.codepage);
      html = html.replace(/<mbp:pagebreak\s*\/?>/gi, '<hr class="chapter-break">');
      html = html.replace(
        /filepos\s*=\s*["']?0*(\d+)["']?/gi,
        (match, digits) => 'href="#filepos' + digits + '"'
      );
      html = _MobiParser.replaceImageReferences(html, slotNames);
      return html;
    }
    /**
     * Mobipocket 6 用字节偏移做链接（filepos="12345"）。阅读器需要真正的锚点，
     * 所以在解码前向原始字节流插入 ASCII 标记；任何 MOBI 编码都兼容 ASCII。
     */
    static insertFilePositionAnchors(raw) {
      const needle = "filepos";
      const positions = /* @__PURE__ */ new Set();
      let index = 0;
      while (index + needle.length <= raw.length) {
        if (raw[index] === 102 && Bytes.ascii(raw, index, needle.length) === needle) {
          let cursor = index + needle.length;
          while (cursor < raw.length && (raw[cursor] === 32 || raw[cursor] === 9)) {
            cursor += 1;
          }
          if (cursor < raw.length && raw[cursor] === 61) {
            cursor += 1;
            while (cursor < raw.length && (raw[cursor] === 32 || raw[cursor] === 9)) {
              cursor += 1;
            }
            if (cursor < raw.length && (raw[cursor] === 34 || raw[cursor] === 39)) {
              cursor += 1;
            }
            let value = 0;
            let digits = 0;
            while (cursor < raw.length && raw[cursor] >= 48 && raw[cursor] <= 57) {
              value = value * 10 + (raw[cursor] - 48);
              digits += 1;
              cursor += 1;
            }
            if (digits > 0) {
              positions.add(value);
            }
          }
          index = cursor;
        } else {
          index += 1;
        }
      }
      if (positions.size === 0) {
        return raw;
      }
      const unique = [];
      positions.forEach((value) => {
        if (value > 0 && value < raw.length) {
          unique.push(value);
        }
      });
      if (unique.length === 0) {
        return raw;
      }
      unique.sort((a, b) => a - b);
      let total = raw.length;
      const markers = [];
      for (let i = 0; i < unique.length; i++) {
        const marker = _MobiParser.anchorMarker(unique[i]);
        markers.push(marker);
        total += marker.length;
      }
      const out = new Uint8Array(total);
      let source = 0;
      let destination = 0;
      for (let i = 0; i < unique.length; i++) {
        const position = unique[i];
        const chunk = raw.subarray(source, position);
        out.set(chunk, destination);
        destination += chunk.length;
        out.set(markers[i], destination);
        destination += markers[i].length;
        source = position;
      }
      const tail = raw.subarray(source);
      out.set(tail, destination);
      return out;
    }
    static anchorMarker(position) {
      const text = '<a id="filepos' + position + '"></a>';
      const out = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) {
        out[i] = text.charCodeAt(i) & 255;
      }
      return out;
    }
    static splitMobi6HTML(html) {
      if (html.indexOf("chapter-break") < 0 || html.toLowerCase().indexOf("<body") < 0) {
        return [html];
      }
      const pieces = html.split('<hr class="chapter-break">');
      if (pieces.length <= 1) {
        return [html];
      }
      const result = [];
      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        const lower = piece.toLowerCase();
        let inner = piece;
        const bodyStart = lower.indexOf("<body");
        if (bodyStart >= 0) {
          const bodyOpenEnd = lower.indexOf(">", bodyStart + 5);
          if (bodyOpenEnd >= 0) {
            inner = piece.substring(bodyOpenEnd + 1);
          }
        }
        const bodyEnd = inner.toLowerCase().indexOf("</body");
        if (bodyEnd >= 0) {
          inner = inner.substring(0, bodyEnd);
        }
        inner = inner.replace(/<head[\s\S]*?<\/head>/gi, "");
        result.push("<html><body>" + inner + "</body></html>");
      }
      return result;
    }
    // MARK: - KF8 标记
    static cleanKF8HTML(html, slotNames) {
      let text = html.replace(/kindle:pos:fid:[0-9A-V]+:off:[0-9A-V]+/gi, "#");
      text = _MobiParser.replaceKindleEmbeds(text, slotNames);
      return text;
    }
    static replaceKindleEmbeds(html, slotNames) {
      return html.replace(
        /kindle:embed:([0-9A-V]+)[^"'\s)]*/gi,
        (match, token) => {
          const slot = _MobiParser.base32(token);
          const name = slotNames.get(slot);
          return name !== void 0 ? name : "";
        }
      );
    }
    static replaceImageReferences(html, slotNames) {
      return html.replace(
        /recindex\s*=\s*["']?(\d+)["']?/gi,
        (match, digits) => {
          const slot = parseInt(digits, 10);
          const name = slotNames.get(slot);
          return name !== void 0 ? 'src="' + name + '"' : 'src=""';
        }
      );
    }
    static base32(value) {
      const upper = value.toUpperCase();
      let result = 0;
      for (let i = 0; i < upper.length; i++) {
        const code = upper.charCodeAt(i);
        let digit = -1;
        if (code >= 48 && code <= 57) {
          digit = code - 48;
        } else if (code >= 65 && code <= 86) {
          digit = code - 65 + 10;
        }
        if (digit < 0) {
          continue;
        }
        result = result * 32 + digit;
      }
      return result;
    }
    // MARK: - HTML 与文本
    /** 返回 <body> 内部 HTML；书里只存裸片段时返回原文档。 */
    static bodyContents(source) {
      const lower = source.toLowerCase();
      const startTag = lower.indexOf("<body");
      if (startTag < 0) {
        return source;
      }
      const startEnd = lower.indexOf(">", startTag + 5);
      if (startEnd < 0) {
        return source;
      }
      const endTag = lower.indexOf("</body", startEnd + 1);
      if (endTag < 0) {
        return source;
      }
      return source.substring(startEnd + 1, endTag);
    }
    /**
     * 去掉 script/style 等危险内容，只保留 p、div、br、img、b、i、u、
     * h1-h6、blockquote、table 这类阅读所需的基本标记。
     */
    static sanitizeHtml(source) {
      return HtmlSanitizer.sanitizeBody(source);
    }
    /** 与 Swift 版 plainText(fromHTML:) 一致：保留换行，不压缩空白。 */
    static plainText(source) {
      let text = source;
      text = text.replace(/<head[^>]*>[\s\S]*?<\/head>/gi, "");
      text = text.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "");
      text = text.replace(/<br\s*\/?>/gi, "\n");
      text = text.replace(/<\/(p|div|h[1-6]|li|tr)\s*>/gi, "\n");
      text = text.replace(/<[^>]+>/g, "");
      return HtmlText.decodeEntities(text);
    }
    static headingOf(body) {
      const heading = new MobiHeading();
      const match = body.match(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/i);
      if (match !== null) {
        const title = HtmlText.stripTags(match[2]);
        if (title.length > 0) {
          heading.title = HtmlText.truncate(title, 80);
          heading.level = parseInt(match[1], 10);
        }
      }
      return heading;
    }
    /** 与 Swift 版 decode 一致：合法 UTF-8 优先，否则按 Windows-1252 回退。 */
    static decode(bytes, codepage) {
      if (bytes.length === 0) {
        return "";
      }
      if (bytes.length >= 3 && bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191) {
        return TextCodec.decodeUtf8(bytes.subarray(3));
      }
      if (TextCodec.looksLikeUtf8(bytes)) {
        return TextCodec.decodeUtf8(bytes);
      }
      if (codepage === 65001) {
        return TextCodec.decodeUtf8(bytes);
      }
      return _MobiParser.decodeCp1252(bytes);
    }
    static decodeCp1252(data) {
      const chunks = [];
      const chunk = 8192;
      for (let start = 0; start < data.length; start += chunk) {
        const end = Math.min(data.length, start + chunk);
        let text = "";
        for (let i = start; i < end; i++) {
          const byte = data[i];
          if (byte >= 128 && byte <= 159) {
            text += _MobiParser.CP1252_HIGH[byte - 128];
          } else {
            text += String.fromCharCode(byte);
          }
        }
        chunks.push(text);
      }
      return chunks.join("");
    }
  };
  __publicField(_MobiParser, "CP1252_HIGH", [
    "\u20AC",
    "\x81",
    "\u201A",
    "\u0192",
    "\u201E",
    "\u2026",
    "\u2020",
    "\u2021",
    "\u02C6",
    "\u2030",
    "\u0160",
    "\u2039",
    "\u0152",
    "\x8D",
    "\u017D",
    "\x8F",
    "\x90",
    "\u2018",
    "\u2019",
    "\u201C",
    "\u201D",
    "\u2022",
    "\u2013",
    "\u2014",
    "\u02DC",
    "\u2122",
    "\u0161",
    "\u203A",
    "\u0153",
    "\x9D",
    "\u017E",
    "\u0178"
  ]);
  var MobiParser = _MobiParser;

  // packages/core/src/main/ets/parser/RTFRenderer.ts
  var RtfRunStyle = class {
    constructor() {
      __publicField(this, "bold", false);
      __publicField(this, "italic", false);
      __publicField(this, "underline", false);
      __publicField(this, "strike", false);
      /** 半磅值，0 表示未显式设置。 */
      __publicField(this, "fontSize", 0);
    }
  };
  var RtfRun = class {
    constructor() {
      __publicField(this, "text", "");
      __publicField(this, "style", new RtfRunStyle());
    }
  };
  var RtfState = class _RtfState {
    constructor() {
      __publicField(this, "bold", false);
      __publicField(this, "italic", false);
      __publicField(this, "underline", false);
      __publicField(this, "strike", false);
      __publicField(this, "fontSize", 0);
      /** 当前分组是否是需要跳过的目标（字体表、图片等）。 */
      __publicField(this, "skipped", false);
      /** \ucN 指定 \uN 之后需要跳过的回退字符数。 */
      __publicField(this, "ucSkip", 1);
    }
    clone() {
      const copy = new _RtfState();
      copy.bold = this.bold;
      copy.italic = this.italic;
      copy.underline = this.underline;
      copy.strike = this.strike;
      copy.fontSize = this.fontSize;
      copy.skipped = this.skipped;
      copy.ucSkip = this.ucSkip;
      return copy;
    }
  };
  function buildRtfCodePageEncodings() {
    const map = /* @__PURE__ */ new Map();
    map.set(936, "gbk");
    map.set(950, "big5");
    map.set(54936, "gb18030");
    map.set(932, "shift_jis");
    map.set(20932, "euc-jp");
    map.set(51932, "euc-jp");
    map.set(949, "euc-kr");
    map.set(874, "windows-874");
    map.set(1250, "windows-1250");
    map.set(1251, "windows-1251");
    map.set(1253, "windows-1253");
    map.set(1254, "windows-1254");
    map.set(1255, "windows-1255");
    map.set(1256, "windows-1256");
    map.set(1257, "windows-1257");
    map.set(1258, "windows-1258");
    return map;
  }
  var RTF_CODEPAGE_ENCODINGS = buildRtfCodePageEncodings();
  var RtfParser = class _RtfParser {
    constructor(bytes, keepFragments = false) {
      __publicField(this, "bytes");
      __publicField(this, "index", 0);
      __publicField(this, "state", new RtfState());
      __publicField(this, "stack", []);
      __publicField(this, "codePage", 1252);
      __publicField(this, "pendingBytes", []);
      __publicField(this, "skipRemaining", 0);
      __publicField(this, "encodingWarning", "");
      /** 当前章节片段的 HTML。 */
      __publicField(this, "fragment", []);
      /** 逐段消毒后的结果。 */
      __publicField(this, "sanitized", []);
      /** 未消毒的片段（仅测试对照时保留）。 */
      __publicField(this, "rawFragments", []);
      __publicField(this, "keepFragments", false);
      __publicField(this, "paragraphRuns", []);
      __publicField(this, "paragraphPlain", "");
      __publicField(this, "chapterTexts", []);
      __publicField(this, "chapterLines", []);
      __publicField(this, "chapterLinks", []);
      __publicField(this, "chapterProgress", []);
      __publicField(this, "paragraphCount", 0);
      this.bytes = bytes;
      this.keepFragments = keepFragments;
    }
    /** 未消毒的片段（仅测试对照用）。 */
    fragments() {
      return this.rawFragments.slice();
    }
    render(book) {
      while (this.index < this.bytes.length) {
        const byte = this.bytes[this.index];
        if (byte === 123) {
          this.stack.push(this.state.clone());
          this.skipRemaining = 0;
          this.index += 1;
          continue;
        }
        if (byte === 125) {
          this.flushPending();
          this.skipRemaining = 0;
          const previous = this.stack.pop();
          if (previous !== void 0) {
            this.state = previous;
          }
          this.index += 1;
          continue;
        }
        if (byte === 92) {
          this.index += 1;
          this.parseControl();
          continue;
        }
        if (byte === 13 || byte === 10) {
          this.index += 1;
          continue;
        }
        if (this.state.skipped) {
          this.index += 1;
          continue;
        }
        if (this.skipRemaining > 0) {
          this.skipRemaining -= 1;
          this.index += 1;
          continue;
        }
        if (byte >= 128) {
          this.pendingBytes.push(byte);
          this.index += 1;
          continue;
        }
        this.flushPending();
        this.appendText(String.fromCharCode(byte));
        this.index += 1;
      }
      this.flushPending();
      this.finishParagraph();
      this.flushChapterText();
      this.endFragment();
      book.html = this.sanitized.join("");
      book.chapters = this.buildChapters();
      book.textModel = HtmlText.buildTextModel(this.chapterTexts);
      if (this.encodingWarning.length > 0) {
        book.encodingWarning = this.encodingWarning;
      }
      if (book.html.length === 0) {
        book.error = "RTF \u5185\u5BB9\u4E3A\u7A7A\u6216\u65E0\u6CD5\u8BC6\u522B";
      }
    }
    // MARK: - 输出片段
    /**
     * HTML 按章节切成片段，每段单独过一遍消毒器：整本未消毒的 HTML 与整本
     * 消毒结果不再同时驻留在内存里（原来峰值有三份正文）。
     *
     * 每一段都由完整的段落元素组成，消毒器不会跨段保留状态，所以逐段消毒
     * 后拼接的结果与整本消毒逐字节相同。
     */
    endFragment() {
      if (this.fragment.length === 0) {
        return;
      }
      const raw = this.fragment.join("");
      this.fragment = [];
      if (this.keepFragments) {
        this.rawFragments.push(raw);
      }
      this.sanitized.push(HtmlSanitizer.sanitizeBody(raw));
    }
    /**
     * 目录：与文本模型一一对应。
     *
     * 第一个标题之前的正文（书名页之类）在文本模型里是一章，却不是标题，
     * 所以它也要占一条目录项，否则目录条目与文本模型章节会错位。这种条目
     * 没有标题锚点，标题取正文的第一行。
     */
    buildChapters() {
      for (let i = 0; i < this.chapterLinks.length; i++) {
        this.chapterLinks[i].progress = this.paragraphCount > 0 ? this.chapterProgress[i] / this.paragraphCount : 0;
      }
      if (this.chapterTexts.length <= this.chapterLinks.length) {
        return this.chapterLinks;
      }
      const preamble = this.chapterTexts[0];
      const link = new ChapterLink();
      link.title = HtmlText.truncate(HtmlText.firstLine(preamble, 80), 80);
      link.progress = 0;
      link.anchorId = "";
      link.locatorText = HtmlText.firstLine(HtmlText.normalizeNewlines(preamble), 60);
      link.level = 1;
      return [link].concat(this.chapterLinks);
    }
    parseControl() {
      if (this.index >= this.bytes.length) {
        return;
      }
      const byte = this.bytes[this.index];
      if (byte !== 39) {
        this.skipRemaining = 0;
      }
      if (byte === 39) {
        if (this.skipRemaining > 0) {
          this.skipRemaining -= 1;
          this.index += 3;
          return;
        }
        if (this.index + 2 >= this.bytes.length) {
          this.index += 1;
          return;
        }
        const high = this.hexValue(this.bytes[this.index + 1]);
        const low = this.hexValue(this.bytes[this.index + 2]);
        if (high < 0 || low < 0) {
          this.index += 1;
          return;
        }
        this.pendingBytes.push(high << 4 | low);
        this.index += 3;
        return;
      }
      if (byte === 92 || byte === 123 || byte === 125) {
        this.flushPending();
        if (!this.state.skipped) {
          this.appendText(String.fromCharCode(byte));
        }
        this.index += 1;
        return;
      }
      if (byte === 42) {
        this.flushPending();
        this.state.skipped = true;
        this.index += 1;
        return;
      }
      let cursor = this.index;
      let word = "";
      while (cursor < this.bytes.length) {
        const value = this.bytes[cursor];
        const isUpper = value >= 65 && value <= 90;
        const isLower = value >= 97 && value <= 122;
        if (!isUpper && !isLower) {
          break;
        }
        word += String.fromCharCode(value);
        cursor += 1;
      }
      if (word.length === 0) {
        this.index += 1;
        return;
      }
      let hasParameter = false;
      let parameter = 0;
      let sign = 1;
      if (cursor < this.bytes.length && this.bytes[cursor] === 45) {
        sign = -1;
        cursor += 1;
      }
      let digits = "";
      while (cursor < this.bytes.length && this.bytes[cursor] >= 48 && this.bytes[cursor] <= 57) {
        digits += String.fromCharCode(this.bytes[cursor]);
        cursor += 1;
      }
      if (digits.length > 0) {
        hasParameter = true;
        parameter = parseInt(digits, 10) * sign;
      }
      if (cursor < this.bytes.length && this.bytes[cursor] === 32) {
        cursor += 1;
      }
      this.index = cursor;
      const lower = word.toLowerCase();
      if (lower === "ansicpg" && hasParameter) {
        this.flushPending();
        this.codePage = parameter;
        return;
      }
      if (lower === "uc" && hasParameter) {
        this.state.ucSkip = parameter >= 0 ? parameter : 1;
        return;
      }
      if (this.state.skipped) {
        return;
      }
      this.flushPending();
      switch (lower) {
        case "par":
        case "pard":
          this.finishParagraph();
          return;
        case "line":
          this.appendText("\n");
          return;
        case "tab":
          this.appendText("	");
          return;
        case "b":
          this.state.bold = hasParameter ? parameter !== 0 : true;
          return;
        case "i":
          this.state.italic = hasParameter ? parameter !== 0 : true;
          return;
        case "ul":
          this.state.underline = hasParameter ? parameter !== 0 : true;
          return;
        case "ulnone":
          this.state.underline = false;
          return;
        case "strike":
          this.state.strike = hasParameter ? parameter !== 0 : true;
          return;
        case "plain":
          this.state.bold = false;
          this.state.italic = false;
          this.state.underline = false;
          this.state.strike = false;
          this.state.fontSize = 0;
          return;
        case "fs":
          this.state.fontSize = hasParameter ? parameter : 0;
          return;
        case "u":
          this.flushPending();
          if (hasParameter) {
            const value = parameter < 0 ? parameter + 65536 : parameter;
            if (value >= 0 && value <= 1114111) {
              this.appendText(String.fromCodePoint(value));
            }
            this.skipRemaining = this.state.ucSkip;
          }
          return;
        case "bin":
          if (hasParameter && parameter > 0) {
            this.index = Math.min(this.index + parameter, this.bytes.length);
          }
          return;
        default:
          break;
      }
      if (this.isSkippedDestination(lower)) {
        this.state.skipped = true;
      }
    }
    /** 这些目标组只包含字体、颜色、图片等元数据，不能进入正文。 */
    isSkippedDestination(word) {
      if (word === "fonttbl" || word === "colortbl" || word === "stylesheet") {
        return true;
      }
      if (word === "info" || word === "pict" || word === "object") {
        return true;
      }
      if (word === "header" || word === "headerl" || word === "headerr" || word === "headerf") {
        return true;
      }
      if (word === "footer" || word === "footerl" || word === "footerr" || word === "footerf") {
        return true;
      }
      if (word === "footnote" || word === "annotation" || word === "generator") {
        return true;
      }
      if (word === "listtable" || word === "listoverridetable" || word === "listtext") {
        return true;
      }
      if (word === "themedata" || word === "datastore" || word === "rsidtbl" || word === "xmlnstbl") {
        return true;
      }
      if (word === "filetbl" || word === "revtbl" || word === "latentstyles" || word === "upr") {
        return true;
      }
      return false;
    }
    appendText(text) {
      if (this.state.skipped || text.length === 0) {
        return;
      }
      this.paragraphPlain += text;
      const style = new RtfRunStyle();
      style.bold = this.state.bold;
      style.italic = this.state.italic;
      style.underline = this.state.underline;
      style.strike = this.state.strike;
      style.fontSize = this.state.fontSize;
      const last = this.paragraphRuns.length > 0 ? this.paragraphRuns[this.paragraphRuns.length - 1] : null;
      if (last !== null && this.sameStyle(last.style, style)) {
        last.text += text;
      } else {
        const run = new RtfRun();
        run.text = text;
        run.style = style;
        this.paragraphRuns.push(run);
      }
    }
    sameStyle(left, right) {
      return left.bold === right.bold && left.italic === right.italic && left.underline === right.underline && left.strike === right.strike && left.fontSize === right.fontSize;
    }
    flushPending() {
      if (this.pendingBytes.length === 0) {
        return;
      }
      const bytes = new Uint8Array(this.pendingBytes.length);
      for (let i = 0; i < this.pendingBytes.length; i++) {
        bytes[i] = this.pendingBytes[i];
      }
      this.pendingBytes = [];
      this.appendText(this.decodeBytes(bytes));
    }
    /**
     * Non-Latin-1 code pages decode through the injected externalDecoder; when it
     * is missing, throws or returns empty text, fall back to the legacy decode and
     * surface encodingWarning. 1252/0 keep Latin-1; 65001 decodes UTF-8 directly.
     */
    decodeBytes(bytes) {
      if (bytes.length === 0) {
        return "";
      }
      if (this.codePage === 65001) {
        return TextCodec.decodeUtf8(bytes);
      }
      if (this.codePage === 0 || this.codePage === 1252 || this.codePage === 28591) {
        return TextCodec.decodeLatin1(bytes);
      }
      const encoding = RTF_CODEPAGE_ENCODINGS.get(this.codePage);
      if (encoding === void 0) {
        return TextCodec.decodeLatin1(bytes);
      }
      if (TextCodec.externalDecoder !== null) {
        try {
          const decoded = TextCodec.externalDecoder(bytes, encoding);
          if (decoded.length > 0) {
            if (decoded.indexOf("\uFFFD") >= 0 && this.encodingWarning.length === 0) {
              this.encodingWarning = HtmlText.encodingWarningForText(decoded);
            }
            return decoded;
          }
        } catch (error) {
        }
      }
      if (this.encodingWarning.length === 0) {
        this.encodingWarning = this.codePage === 936 ? TextCodec.fallbackWarning(encoding) : "\u5E73\u53F0\u4E0D\u652F\u6301 " + encoding.toUpperCase() + " \u89E3\u7801\uFF0C\u5DF2\u6309\u5355\u5B57\u8282 Latin-1 \u56DE\u9000\u89E3\u7801\uFF0C\u53EF\u80FD\u51FA\u73B0\u4E71\u7801";
      }
      return this.codePage === 936 ? TextCodec.decodeUtf8(bytes) : TextCodec.decodeLatin1(bytes);
    }
    finishParagraph() {
      this.flushPending();
      const plain = this.paragraphPlain.trim();
      const markup = this.buildMarkup().trim();
      this.paragraphRuns = [];
      this.paragraphPlain = "";
      if (plain.length === 0 && markup.length === 0) {
        return;
      }
      this.paragraphCount += 1;
      if (plain.length > 0 && HtmlText.isChapterHeading(plain)) {
        const anchor = "rtf-h-" + (this.chapterLinks.length + 1);
        this.endFragment();
        this.fragment.push('<h2 id="' + anchor + '">' + markup + "</h2>");
        const link = new ChapterLink();
        link.title = HtmlText.truncate(plain, 80);
        link.progress = 0;
        link.anchorId = anchor;
        link.locatorText = HtmlText.truncate(plain, 60);
        link.level = HtmlText.chapterHeadingLevel(plain);
        this.chapterLinks.push(link);
        this.chapterProgress.push(this.paragraphCount);
        this.flushChapterText();
        this.chapterLines.push(plain);
      } else {
        this.fragment.push("<p>" + markup + "</p>");
        if (plain.length > 0) {
          this.chapterLines.push(plain);
        }
      }
    }
    /** 把已累积的段落纯文本收束为一章，供 textModel 使用。 */
    flushChapterText() {
      if (this.chapterLines.length === 0) {
        return;
      }
      let text = "";
      for (let i = 0; i < this.chapterLines.length; i++) {
        if (i > 0) {
          text += "\n";
        }
        text += this.chapterLines[i];
      }
      if (text.trim().length > 0) {
        this.chapterTexts.push(text);
      }
      this.chapterLines = [];
    }
    buildMarkup() {
      let result = "";
      for (let i = 0; i < this.paragraphRuns.length; i++) {
        const run = this.paragraphRuns[i];
        let text = HtmlText.escape(run.text);
        text = text.split("\n").join("<br/>");
        text = text.split("	").join("&nbsp;&nbsp;&nbsp;&nbsp;");
        if (run.style.strike) {
          text = "<s>" + text + "</s>";
        }
        if (run.style.underline) {
          text = "<u>" + text + "</u>";
        }
        if (run.style.italic) {
          text = "<em>" + text + "</em>";
        }
        if (run.style.bold) {
          text = "<strong>" + text + "</strong>";
        }
        if (run.style.fontSize > 0) {
          text = '<span style="font-size:' + _RtfParser.pointSize(run.style.fontSize) + 'pt">' + text + "</span>";
        }
        result += text;
      }
      return result;
    }
    static pointSize(halfPoints) {
      const points = halfPoints / 2;
      if (Math.abs(points - Math.round(points)) < 0.01) {
        return String(Math.round(points));
      }
      return points.toFixed(1);
    }
    hexValue(byte) {
      if (byte >= 48 && byte <= 57) {
        return byte - 48;
      }
      if (byte >= 65 && byte <= 70) {
        return byte - 65 + 10;
      }
      if (byte >= 97 && byte <= 102) {
        return byte - 97 + 10;
      }
      return -1;
    }
  };
  function renderRTF(bytes) {
    const book = new RenderedBook();
    if (bytes.length === 0) {
      book.error = "RTF \u6587\u4EF6\u4E3A\u7A7A";
      return book;
    }
    try {
      const parser = new RtfParser(bytes);
      parser.render(book);
    } catch (e) {
      book.html = "";
      book.chapters = [];
      book.textModel = null;
      book.error = "RTF \u89E3\u6790\u5931\u8D25";
    }
    return book;
  }

  // packages/core/src/main/ets/parser/TxtParser.ts
  function renderTXT(bytes, encodingHint) {
    const book = new RenderedBook();
    let text = "";
    if (bytes.length >= 3 && bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191) {
      text = TextCodec.decodeUtf8(bytes.subarray(3));
    } else if (bytes.length >= 2 && bytes[0] === 255 && bytes[1] === 254) {
      text = TextCodec.decodeUtf16(bytes.subarray(2), true);
    } else if (bytes.length >= 2 && bytes[0] === 254 && bytes[1] === 255) {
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
      const decoded = TextCodec.decodeWithInfo(bytes, "gb18030");
      text = decoded.text;
      if (decoded.usedFallback) {
        book.encodingWarning = TextCodec.fallbackWarning("gb18030");
      }
    }
    text = HtmlText.normalizeNewlines(text).replace(/^\uFEFF/, "");
    if (text.trim().length === 0) {
      book.error = "TXT \u6587\u4EF6\u6CA1\u6709\u53EF\u663E\u793A\u7684\u6587\u672C";
      return book;
    }
    const lines = text.split("\n");
    const chapterStarts = [];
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
    const chapterTexts = [];
    const htmlParts = [];
    for (let i = 0; i < chapterStarts.length; i++) {
      const start = chapterStarts[i];
      const end = i + 1 < chapterStarts.length ? chapterStarts[i + 1] : text.length;
      const chapterText = text.substring(start, end);
      if (chapterText.trim().length === 0) {
        continue;
      }
      const anchorId = "txt-h-" + chapterTexts.length;
      const firstNewline = chapterText.indexOf("\n");
      const firstLine = firstNewline >= 0 ? chapterText.substring(0, firstNewline) : chapterText;
      let inner = "";
      if (HtmlText.isChapterHeading(firstLine)) {
        const rest = firstNewline >= 0 ? chapterText.substring(firstNewline + 1) : "";
        const headingHtml = '<h2 class="ch-heading">' + HtmlText.escape(firstLine.trim()) + "</h2>";
        const bodyHtml = HtmlText.paragraphsHtml(rest);
        inner = bodyHtml.length > 0 ? headingHtml + "\n" + bodyHtml : headingHtml;
      } else {
        inner = HtmlText.paragraphsHtml(chapterText);
      }
      htmlParts.push('<section class="txt-chapter" id="' + anchorId + '">' + inner + "</section>");
      chapterTexts.push(chapterText);
    }
    book.html = htmlParts.join("\n");
    book.textModel = HtmlText.buildTextModel(chapterTexts);
    let cursor = 0;
    for (let i = 0; i < chapterTexts.length; i++) {
      const link = new ChapterLink();
      link.title = HtmlText.chapterTitle(chapterTexts[i], "\u7B2C " + (i + 1) + " \u7AE0");
      link.anchorId = "txt-h-" + i;
      link.progress = book.textModel.totalLength > 0 ? cursor / book.textModel.totalLength : 0;
      link.level = HtmlText.chapterHeadingLevel(chapterTexts[i]);
      link.locatorText = HtmlText.firstLine(chapterTexts[i], 60);
      book.chapters.push(link);
      cursor += chapterTexts[i].length;
    }
    return book;
  }

  // packages/core/src/main/ets/parser/RenderDispatch.ts
  var RenderDispatchOptions = class {
    constructor() {
      /** Whether an EPUB keeps the publisher stylesheets. */
      __publicField(this, "publisherStyles", false);
      /** Reads an image next to the book; returns null when it is missing. */
      __publicField(this, "imageLoader", null);
    }
  };
  var RENDERABLE_FORMATS = ["TXT", "EPUB", "MD", "FB2", "RTF", "DOCX", "MOBI", "AZW", "AZW3"];
  function errorText(error) {
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }
  function failedRender(format, error) {
    const book = new RenderedBook();
    book.error = format + " \u89E3\u6790\u5931\u8D25\uFF1A" + errorText(error);
    return book;
  }
  function isRenderableFormat(format) {
    return RENDERABLE_FORMATS.indexOf(format.toUpperCase()) >= 0;
  }
  function renderBookBytes(format, bytes, options) {
    const normalized = format.toUpperCase();
    try {
      if (normalized === "TXT") {
        return renderTXT(bytes, "");
      }
      if (normalized === "EPUB") {
        return renderEPUB(ZipArchive.open(bytes), options.publisherStyles);
      }
      if (normalized === "MD") {
        const decoded = TextCodec.decodeDocument(bytes);
        const book = renderMarkdown(decoded.text, options.imageLoader);
        book.encodingWarning = decoded.warning;
        return book;
      }
      if (normalized === "FB2") {
        const decoded = TextCodec.decodeDocument(bytes);
        const book = renderFB2(decoded.text);
        book.encodingWarning = decoded.warning;
        return book;
      }
      if (normalized === "RTF") {
        return renderRTF(bytes);
      }
      if (normalized === "DOCX") {
        return renderDOCX(ZipArchive.open(bytes));
      }
      if (normalized === "MOBI" || normalized === "AZW" || normalized === "AZW3") {
        return renderMOBI(bytes);
      }
    } catch (error) {
      return failedRender(normalized, error);
    }
    const unsupported = new RenderedBook();
    unsupported.error = "\u6682\u4E0D\u652F\u6301\u7684\u683C\u5F0F\uFF1A" + format;
    return unsupported;
  }

  // packages/core/src/main/ets/parser/ZenJson.ts
  var JsonKind = /* @__PURE__ */ ((JsonKind2) => {
    JsonKind2[JsonKind2["OBJECT"] = 0] = "OBJECT";
    JsonKind2[JsonKind2["ARRAY"] = 1] = "ARRAY";
    JsonKind2[JsonKind2["STRING"] = 2] = "STRING";
    JsonKind2[JsonKind2["NUMBER"] = 3] = "NUMBER";
    JsonKind2[JsonKind2["BOOL"] = 4] = "BOOL";
    JsonKind2[JsonKind2["NULL"] = 5] = "NULL";
    return JsonKind2;
  })(JsonKind || {});
  var JsonNode = class _JsonNode {
    constructor() {
      __publicField(this, "kind", 5 /* NULL */);
      __publicField(this, "objectValue", /* @__PURE__ */ new Map());
      __publicField(this, "arrayValue", []);
      __publicField(this, "stringValue", "");
      __publicField(this, "numberValue", 0);
      /**
       * The number exactly as it appeared in the parsed document. Some runtimes
       * turn a decimal string into a double that is one ulp off, so the text is
       * kept to render the canonical form from the digits that were written.
       */
      __publicField(this, "numberText", "");
      __publicField(this, "boolValue", false);
    }
    static object() {
      const node = new _JsonNode();
      node.kind = 0 /* OBJECT */;
      return node;
    }
    static array() {
      const node = new _JsonNode();
      node.kind = 1 /* ARRAY */;
      return node;
    }
    static string(value) {
      const node = new _JsonNode();
      node.kind = 2 /* STRING */;
      node.stringValue = value;
      return node;
    }
    static number(value) {
      const node = new _JsonNode();
      node.kind = 3 /* NUMBER */;
      node.numberValue = value;
      return node;
    }
    static bool(value) {
      const node = new _JsonNode();
      node.kind = 4 /* BOOL */;
      node.boolValue = value;
      return node;
    }
    static nullValue() {
      return new _JsonNode();
    }
    get(key) {
      if (this.kind !== 0 /* OBJECT */) {
        return null;
      }
      const value = this.objectValue.get(key);
      return value !== void 0 ? value : null;
    }
    set(key, value) {
      if (this.kind !== 0 /* OBJECT */) {
        this.kind = 0 /* OBJECT */;
      }
      this.objectValue.set(key, value);
    }
    remove(key) {
      if (this.kind === 0 /* OBJECT */) {
        this.objectValue.delete(key);
      }
    }
    get length() {
      if (this.kind === 1 /* ARRAY */) {
        return this.arrayValue.length;
      }
      if (this.kind === 0 /* OBJECT */) {
        return this.objectValue.size;
      }
      return 0;
    }
    asString(defaultValue = "") {
      return this.kind === 2 /* STRING */ ? this.stringValue : defaultValue;
    }
    asNumber(defaultValue = 0) {
      if (this.kind === 3 /* NUMBER */) {
        return this.numberValue;
      }
      if (this.kind === 2 /* STRING */) {
        const parsed = Number(this.stringValue.trim());
        return isNaN(parsed) ? defaultValue : parsed;
      }
      return defaultValue;
    }
    asInt(defaultValue = 0) {
      const value = this.asNumber(defaultValue);
      return Math.trunc(value);
    }
    asBool(defaultValue = false) {
      if (this.kind === 4 /* BOOL */) {
        return this.boolValue;
      }
      if (this.kind === 3 /* NUMBER */) {
        return this.numberValue !== 0;
      }
      return defaultValue;
    }
    isNull() {
      return this.kind === 5 /* NULL */;
    }
    copy() {
      const node = new _JsonNode();
      node.kind = this.kind;
      node.stringValue = this.stringValue;
      node.numberValue = this.numberValue;
      node.numberText = this.numberText;
      node.boolValue = this.boolValue;
      if (this.kind === 1 /* ARRAY */) {
        for (let i = 0; i < this.arrayValue.length; i++) {
          node.arrayValue.push(this.arrayValue[i].copy());
        }
      } else if (this.kind === 0 /* OBJECT */) {
        this.objectValue.forEach((value, key) => {
          node.objectValue.set(key, value.copy());
        });
      }
      return node;
    }
  };
  var JsonCodec = class _JsonCodec {
    static parse(text) {
      const parser = new JsonParser(text);
      const node = parser.parseValue();
      parser.finish();
      return node;
    }
    static stringify(node, sorted, pretty, escapeSlash) {
      const builder = [];
      JsonWriter.write(node, builder, 0, sorted, pretty, escapeSlash);
      return builder.join("");
    }
    /** The canonical payload Foundation hashes for manifest dataSha256. */
    static canonical(node) {
      return _JsonCodec.stringify(node, true, false, true);
    }
    static utf8(value) {
      return new Utf8Encoder().encode(value);
    }
  };
  var _JsonParser = class _JsonParser {
    constructor(text) {
      __publicField(this, "text");
      __publicField(this, "index", 0);
      this.text = text;
    }
    skipWhitespace() {
      while (this.index < this.text.length) {
        const ch = this.text.charCodeAt(this.index);
        if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
          this.index += 1;
        } else {
          break;
        }
      }
    }
    finish() {
      this.skipWhitespace();
      if (this.index < this.text.length) {
        throw this.error("unexpected trailing characters");
      }
    }
    parseValue(depth = 0) {
      if (depth > _JsonParser.MAX_DEPTH) {
        throw this.error("maximum nesting depth exceeded");
      }
      this.skipWhitespace();
      if (this.index >= this.text.length) {
        throw this.error("unexpected end of input");
      }
      const ch = this.text.charAt(this.index);
      if (ch === "{") {
        return this.parseObject(depth);
      }
      if (ch === "[") {
        return this.parseArray(depth);
      }
      if (ch === '"') {
        return JsonNode.string(this.parseString());
      }
      if (ch === "t" && this.text.startsWith("true", this.index)) {
        this.index += 4;
        return JsonNode.bool(true);
      }
      if (ch === "f" && this.text.startsWith("false", this.index)) {
        this.index += 5;
        return JsonNode.bool(false);
      }
      if (ch === "n" && this.text.startsWith("null", this.index)) {
        this.index += 4;
        return JsonNode.nullValue();
      }
      const code = this.text.charCodeAt(this.index);
      if (ch === "-" || code >= 48 && code <= 57) {
        return this.parseNumber();
      }
      throw this.error("unexpected character " + ch);
    }
    parseObject(depth) {
      const node = JsonNode.object();
      this.index += 1;
      this.skipWhitespace();
      if (this.index < this.text.length && this.text.charAt(this.index) === "}") {
        this.index += 1;
        return node;
      }
      while (true) {
        this.skipWhitespace();
        if (this.index >= this.text.length) {
          throw this.error("unterminated object");
        }
        if (this.text.charAt(this.index) !== '"') {
          throw this.error("expected string key in object");
        }
        const key = this.parseString();
        this.skipWhitespace();
        if (this.index >= this.text.length || this.text.charAt(this.index) !== ":") {
          throw this.error("expected : after object key");
        }
        this.index += 1;
        const value = this.parseValue(depth + 1);
        node.objectValue.set(key, value);
        this.skipWhitespace();
        if (this.index >= this.text.length) {
          throw this.error("unterminated object");
        }
        const ch = this.text.charAt(this.index);
        if (ch === ",") {
          this.index += 1;
          continue;
        }
        if (ch === "}") {
          this.index += 1;
          return node;
        }
        throw this.error("expected , or } in object");
      }
    }
    parseArray(depth) {
      const node = JsonNode.array();
      this.index += 1;
      this.skipWhitespace();
      if (this.index < this.text.length && this.text.charAt(this.index) === "]") {
        this.index += 1;
        return node;
      }
      while (true) {
        this.skipWhitespace();
        if (this.index >= this.text.length) {
          throw this.error("unterminated array");
        }
        node.arrayValue.push(this.parseValue(depth + 1));
        this.skipWhitespace();
        if (this.index >= this.text.length) {
          throw this.error("unterminated array");
        }
        const ch = this.text.charAt(this.index);
        if (ch === ",") {
          this.index += 1;
          continue;
        }
        if (ch === "]") {
          this.index += 1;
          return node;
        }
        throw this.error("expected , or ] in array");
      }
    }
    parseString() {
      const start = this.index;
      this.index += 1;
      const parts = [];
      let segmentStart = this.index;
      while (this.index < this.text.length) {
        const code = this.text.charCodeAt(this.index);
        if (code === 34) {
          parts.push(this.text.substring(segmentStart, this.index));
          this.index += 1;
          return parts.join("");
        }
        if (code === 92) {
          parts.push(this.text.substring(segmentStart, this.index));
          this.index += 1;
          if (this.index >= this.text.length) {
            throw this.error("unterminated escape sequence");
          }
          const escape = this.text.charAt(this.index);
          this.index += 1;
          if (escape === '"' || escape === "\\" || escape === "/") {
            parts.push(escape);
          } else if (escape === "b") {
            parts.push("\b");
          } else if (escape === "f") {
            parts.push("\f");
          } else if (escape === "n") {
            parts.push("\n");
          } else if (escape === "r") {
            parts.push("\r");
          } else if (escape === "t") {
            parts.push("	");
          } else if (escape === "u") {
            if (this.index + 4 > this.text.length) {
              throw this.error("incomplete \\u escape");
            }
            let value = 0;
            for (let i = 0; i < 4; i++) {
              const digit = _JsonParser.hexDigit(this.text.charCodeAt(this.index + i));
              if (digit < 0) {
                throw this.errorAt("invalid hex digit in \\u escape", this.index + i);
              }
              value = value << 4 | digit;
            }
            this.index += 4;
            parts.push(String.fromCharCode(value));
          } else {
            throw this.error("invalid escape sequence");
          }
          segmentStart = this.index;
          continue;
        }
        if (code < 32) {
          throw this.error("unescaped control character in string");
        }
        this.index += 1;
      }
      throw this.errorAt("unterminated string", start);
    }
    parseNumber() {
      const start = this.index;
      const length = this.text.length;
      if (this.text.charCodeAt(this.index) === 45) {
        this.index += 1;
      }
      if (this.index >= length) {
        throw this.error("incomplete number");
      }
      let code = this.text.charCodeAt(this.index);
      if (code === 48) {
        this.index += 1;
        if (this.index < length) {
          const next = this.text.charCodeAt(this.index);
          if (next >= 48 && next <= 57) {
            throw this.error("leading zero in number");
          }
        }
      } else if (code >= 49 && code <= 57) {
        this.index += 1;
        while (this.index < length) {
          code = this.text.charCodeAt(this.index);
          if (code < 48 || code > 57) {
            break;
          }
          this.index += 1;
        }
      } else {
        throw this.error("invalid number");
      }
      if (this.index < length && this.text.charCodeAt(this.index) === 46) {
        this.index += 1;
        if (this.index >= length || !_JsonParser.isDigit(this.text.charCodeAt(this.index))) {
          throw this.error("expected digit after decimal point");
        }
        while (this.index < length && _JsonParser.isDigit(this.text.charCodeAt(this.index))) {
          this.index += 1;
        }
      }
      if (this.index < length) {
        const marker = this.text.charCodeAt(this.index);
        if (marker === 101 || marker === 69) {
          this.index += 1;
          if (this.index < length) {
            const sign = this.text.charCodeAt(this.index);
            if (sign === 43 || sign === 45) {
              this.index += 1;
            }
          }
          if (this.index >= length || !_JsonParser.isDigit(this.text.charCodeAt(this.index))) {
            throw this.error("expected digit in exponent");
          }
          while (this.index < length && _JsonParser.isDigit(this.text.charCodeAt(this.index))) {
            this.index += 1;
          }
        }
      }
      const literal = this.text.substring(start, this.index);
      const value = Number(literal);
      if (!Number.isFinite(value)) {
        throw this.errorAt("number is not finite", start);
      }
      const node = JsonNode.number(value);
      node.numberText = literal;
      return node;
    }
    error(message) {
      return this.errorAt(message, this.index);
    }
    errorAt(message, offset) {
      return new Error("JSON parse error at offset " + offset + ": " + message);
    }
    static isDigit(code) {
      return code >= 48 && code <= 57;
    }
    static hexDigit(code) {
      if (code >= 48 && code <= 57) {
        return code - 48;
      }
      if (code >= 65 && code <= 70) {
        return code - 65 + 10;
      }
      if (code >= 97 && code <= 102) {
        return code - 97 + 10;
      }
      return -1;
    }
  };
  __publicField(_JsonParser, "MAX_DEPTH", 512);
  var JsonParser = _JsonParser;
  var JsonWriter = class _JsonWriter {
    static write(node, builder, depth, sorted, pretty, escapeSlash) {
      if (node.kind === 0 /* OBJECT */) {
        const keys = [];
        node.objectValue.forEach((value, key) => {
          keys.push(key);
        });
        if (sorted) {
          keys.sort();
        }
        if (keys.length === 0) {
          if (pretty) {
            builder.push("{\n\n" + _JsonWriter.indent(depth) + "}");
          } else {
            builder.push("{}");
          }
          return;
        }
        builder.push("{");
        for (let i = 0; i < keys.length; i++) {
          if (i > 0) {
            builder.push(",");
          }
          if (pretty) {
            builder.push("\n" + _JsonWriter.indent(depth + 1));
          }
          builder.push(_JsonWriter.quote(keys[i], escapeSlash));
          builder.push(pretty ? " : " : ":");
          const value = node.objectValue.get(keys[i]);
          if (value !== void 0) {
            _JsonWriter.write(value, builder, depth + 1, sorted, pretty, escapeSlash);
          } else {
            builder.push("null");
          }
        }
        if (pretty) {
          builder.push("\n" + _JsonWriter.indent(depth));
        }
        builder.push("}");
        return;
      }
      if (node.kind === 1 /* ARRAY */) {
        if (node.arrayValue.length === 0) {
          if (pretty) {
            builder.push("[\n\n" + _JsonWriter.indent(depth) + "]");
          } else {
            builder.push("[]");
          }
          return;
        }
        builder.push("[");
        for (let i = 0; i < node.arrayValue.length; i++) {
          if (i > 0) {
            builder.push(",");
          }
          if (pretty) {
            builder.push("\n" + _JsonWriter.indent(depth + 1));
          }
          _JsonWriter.write(node.arrayValue[i], builder, depth + 1, sorted, pretty, escapeSlash);
        }
        if (pretty) {
          builder.push("\n" + _JsonWriter.indent(depth));
        }
        builder.push("]");
        return;
      }
      if (node.kind === 2 /* STRING */) {
        builder.push(_JsonWriter.quote(node.stringValue, escapeSlash));
        return;
      }
      if (node.kind === 3 /* NUMBER */) {
        builder.push(_JsonWriter.numberOf(node));
        return;
      }
      if (node.kind === 4 /* BOOL */) {
        builder.push(node.boolValue ? "true" : "false");
        return;
      }
      builder.push("null");
    }
    static indent(depth) {
      let result = "";
      for (let i = 0; i < depth; i++) {
        result += "  ";
      }
      return result;
    }
    static quote(value, escapeSlash) {
      let result = '"';
      for (let i = 0; i < value.length; i++) {
        const ch = value.charAt(i);
        const code = value.charCodeAt(i);
        if (ch === '"') {
          result += '\\"';
        } else if (ch === "\\") {
          result += "\\\\";
        } else if (ch === "/") {
          result += escapeSlash ? "\\/" : "/";
        } else if (ch === "\b") {
          result += "\\b";
        } else if (ch === "\f") {
          result += "\\f";
        } else if (ch === "\n") {
          result += "\\n";
        } else if (ch === "\r") {
          result += "\\r";
        } else if (ch === "	") {
          result += "\\t";
        } else if (code < 32) {
          const hex = code.toString(16);
          result += "\\u" + ("0000" + hex).substring(hex.length);
        } else {
          result += ch;
        }
      }
      return result + '"';
    }
    /** C printf("%.17g") formatting, which Foundation uses for doubles. */
    /**
     * Renders a number node. The digits that were parsed win: a runtime whose
     * decimal string conversion is one ulp off would otherwise change the last
     * digit and hash the document differently from every other client. The
     * parsed value is only used when no neighbouring double reproduces the
     * text, which happens for numbers that were not written in the canonical
     * form in the first place.
     */
    static numberOf(node) {
      const text = node.numberText;
      if (text.length === 0) {
        return _JsonWriter.number(node.numberValue);
      }
      const direct = _JsonWriter.number(node.numberValue);
      if (direct === text) {
        return direct;
      }
      for (let step = 1; step <= 4; step++) {
        const up = _JsonWriter.neighbour(node.numberValue, step);
        if (_JsonWriter.number(up) === text) {
          return text;
        }
        const down = _JsonWriter.neighbour(node.numberValue, -step);
        if (_JsonWriter.number(down) === text) {
          return text;
        }
      }
      return direct;
    }
    /**
     * The double `steps` ulp away from `value`: a positive step moves away from
     * zero, a negative step moves towards it. The raw bit pattern of a double
     * is sign and magnitude, so stepping the low word up always grows the
     * magnitude and stepping it down always shrinks it.
     */
    static neighbour(value, steps) {
      const buffer = new ArrayBuffer(8);
      const view = new DataView(buffer);
      view.setFloat64(0, value);
      let high = view.getUint32(0);
      let low = view.getUint32(4);
      const magnitude = steps > 0 ? steps : -steps;
      for (let i = 0; i < magnitude; i++) {
        if (steps > 0) {
          if (low === 4294967295) {
            low = 0;
            high += 1;
          } else {
            low += 1;
          }
        } else {
          if (low === 0) {
            low = 4294967295;
            high -= 1;
          } else {
            low -= 1;
          }
        }
      }
      view.setUint32(0, high);
      view.setUint32(4, low);
      return view.getFloat64(0);
    }
    static number(value) {
      if (value === 0) {
        return "0";
      }
      if (value < 0) {
        return "-" + _JsonWriter.number(-value);
      }
      if (!isFinite(value)) {
        return "null";
      }
      const exponential = value.toExponential(16);
      const eIndex = exponential.indexOf("e");
      let mantissa = exponential.substring(0, eIndex);
      const exponent = parseInt(exponential.substring(eIndex + 1), 10);
      if (mantissa.indexOf(".") >= 0) {
        while (mantissa.endsWith("0")) {
          mantissa = mantissa.substring(0, mantissa.length - 1);
        }
        if (mantissa.endsWith(".")) {
          mantissa = mantissa.substring(0, mantissa.length - 1);
        }
      }
      if (exponent < -4 || exponent >= 17) {
        let digits2 = mantissa.replace(".", "");
        let text = digits2.charAt(0);
        if (digits2.length > 1) {
          text += "." + digits2.substring(1);
        }
        const sign = exponent >= 0 ? "+" : "-";
        let exponentText = Math.abs(exponent).toString();
        while (exponentText.length < 2) {
          exponentText = "0" + exponentText;
        }
        return text + "e" + sign + exponentText;
      }
      const digits = mantissa.replace(".", "");
      if (exponent >= 0) {
        const integerLength = exponent + 1;
        if (digits.length <= integerLength) {
          let result2 = digits;
          while (result2.length < integerLength) {
            result2 += "0";
          }
          return result2;
        }
        return digits.substring(0, integerLength) + "." + digits.substring(integerLength);
      }
      let result = "0.";
      for (let i = 0; i < -exponent - 1; i++) {
        result += "0";
      }
      return result + digits;
    }
  };
  var Utf8Encoder = class {
    encode(value) {
      const bytes = [];
      for (let i = 0; i < value.length; i++) {
        let code = value.charCodeAt(i);
        if (code >= 55296 && code <= 56319) {
          const low = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
          if (low >= 56320 && low <= 57343) {
            code = 65536 + (code - 55296 << 10) + (low - 56320);
            i += 1;
          } else {
            code = 65533;
          }
        } else if (code >= 56320 && code <= 57343) {
          code = 65533;
        }
        if (code < 128) {
          bytes.push(code);
        } else if (code < 2048) {
          bytes.push(192 | code >> 6, 128 | code & 63);
        } else if (code < 65536) {
          bytes.push(224 | code >> 12, 128 | code >> 6 & 63, 128 | code & 63);
        } else {
          bytes.push(
            240 | code >> 18,
            128 | code >> 12 & 63,
            128 | code >> 6 & 63,
            128 | code & 63
          );
        }
      }
      return new Uint8Array(bytes);
    }
  };

  // packages/core/src/main/ets/sync/WebDavUrl.ts
  var WebDavRoots = class {
    constructor() {
      __publicField(this, "accountUrl", "");
      __publicField(this, "rootUrl", "");
      __publicField(this, "collection", "");
    }
  };
  var WebDavUrlError = class extends Error {
    constructor(message) {
      super(message);
    }
  };
  var LAYOUT_NAMES = ["easyread", "zenreader"];
  function stripLayoutSuffix(path) {
    let result = path;
    let changed = true;
    while (changed) {
      changed = false;
      const slash = result.lastIndexOf("/");
      if (slash < 0) {
        break;
      }
      const last = result.substring(slash + 1).toLowerCase();
      if (last === "v1") {
        const before = result.substring(0, slash);
        const parentSlash = before.lastIndexOf("/");
        const parent = parentSlash >= 0 ? before.substring(parentSlash + 1).toLowerCase() : before.toLowerCase();
        if (parent === "zenreader" || parent === "easyread") {
          result = parentSlash >= 0 ? before.substring(0, parentSlash) : "";
          changed = true;
        }
      } else if (LAYOUT_NAMES.indexOf(last) >= 0) {
        result = slash >= 0 ? result.substring(0, slash) : "";
        changed = true;
      }
    }
    while (result.endsWith("/")) {
      result = result.substring(0, result.length - 1);
    }
    return result;
  }
  function normalizeWebDavRoots(server, collection) {
    let value = server.trim();
    const cut = value.search(/[?#]/);
    if (cut >= 0) {
      value = value.substring(0, cut);
    }
    while (value.endsWith("/")) {
      value = value.substring(0, value.length - 1);
    }
    const match = value.match(/^(https?):\/\/([^\/]+)(\/.*)?$/i);
    if (match === null) {
      throw new WebDavUrlError("\u670D\u52A1\u5668\u5730\u5740\u65E0\u6548");
    }
    const scheme = match[1].toLowerCase();
    let host = match[2].toLowerCase();
    if (host.startsWith("[")) {
      const end = host.indexOf("]");
      if (end >= 0) {
        host = host.substring(0, end + 1);
      }
    } else {
      const colon = host.indexOf(":");
      if (colon >= 0) {
        host = host.substring(0, colon);
      }
    }
    if (scheme === "http" && host !== "127.0.0.1" && host !== "localhost" && host !== "[::1]") {
      throw new WebDavUrlError("\u9664\u672C\u673A\u8C03\u8BD5\u5916\uFF0C\u670D\u52A1\u5668\u5FC5\u987B\u4F7F\u7528 HTTPS");
    }
    let path = match[3] !== void 0 ? match[3] : "";
    path = stripLayoutSuffix(path);
    let layout = collection.trim();
    while (layout.startsWith("/")) {
      layout = layout.substring(1);
    }
    while (layout.endsWith("/")) {
      layout = layout.substring(0, layout.length - 1);
    }
    if (layout.length === 0) {
      throw new WebDavUrlError("\u540C\u6B65\u76EE\u5F55\u65E0\u6548");
    }
    const roots = new WebDavRoots();
    roots.accountUrl = scheme + "://" + match[2] + path + "/";
    roots.collection = layout;
    roots.rootUrl = roots.accountUrl + layout + "/";
    return roots;
  }
  function isSafeRelativePath(path) {
    if (path.length === 0 || path.startsWith("/")) {
      return false;
    }
    const segments = path.split("/");
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      if (segment === "." || segment === "..") {
        return false;
      }
      if (segment.indexOf("\\") >= 0 || segment.indexOf("?") >= 0 || segment.indexOf("#") >= 0) {
        return false;
      }
      for (let j = 0; j < segment.length; j++) {
        const code = segment.charCodeAt(j);
        if (code < 32 || code === 127) {
          return false;
        }
      }
    }
    return true;
  }
  function webDavUrl(baseUrl, relativePath) {
    let base = baseUrl;
    if (!base.endsWith("/")) {
      base += "/";
    }
    let path = relativePath;
    while (path.startsWith("/")) {
      path = path.substring(1);
    }
    return base + path;
  }

  // packages/core/src/main/ets/sync/ObjectPathRule.ts
  var COLLECTION_NAME = /^[A-Za-z0-9_-]+$/;
  function isDeletableObjectPath(path) {
    if (path.length === 0 || path !== path.trim()) {
      return false;
    }
    for (let i = 0; i < path.length; i++) {
      const code = path.charCodeAt(i);
      if (code < 32 || code === 127) {
        return false;
      }
    }
    if (path.indexOf("\\") >= 0 || path.indexOf("?") >= 0 || path.indexOf("#") >= 0 || path.indexOf("%") >= 0) {
      return false;
    }
    if (path.endsWith("/")) {
      return false;
    }
    const segments = path.split("/");
    if (segments.length !== 3 || segments[0] !== "objects") {
      return false;
    }
    if (!COLLECTION_NAME.test(segments[1])) {
      return false;
    }
    const name = segments[2];
    if (name.startsWith(".")) {
      return false;
    }
    const dot = name.lastIndexOf(".");
    if (dot <= 0 || dot === name.length - 1) {
      return false;
    }
    return true;
  }

  // packages/core/src/main/ets/sync/Encoding.ts
  function utf8Encode(text) {
    const out = [];
    for (let i = 0; i < text.length; i++) {
      let code = text.charCodeAt(i);
      if (code >= 55296 && code <= 56319 && i + 1 < text.length) {
        const low = text.charCodeAt(i + 1);
        if (low >= 56320 && low <= 57343) {
          code = 65536 + (code - 55296 << 10) + (low - 56320);
          i += 1;
        }
      }
      if (code < 128) {
        out.push(code);
      } else if (code < 2048) {
        out.push(192 | code >> 6);
        out.push(128 | code & 63);
      } else if (code < 65536) {
        out.push(224 | code >> 12);
        out.push(128 | code >> 6 & 63);
        out.push(128 | code & 63);
      } else {
        out.push(240 | code >> 18);
        out.push(128 | code >> 12 & 63);
        out.push(128 | code >> 6 & 63);
        out.push(128 | code & 63);
      }
    }
    return new Uint8Array(out);
  }
  function utf8Decode(bytes) {
    return TextCodec.decodeUtf8(bytes);
  }
  var BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function base64Utf8(text) {
    return base64EncodeBytes(utf8Encode(text));
  }
  function base64EncodeBytes(bytes) {
    let out = "";
    let i = 0;
    for (; i + 2 < bytes.length; i += 3) {
      const b0 = bytes[i];
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      out += BASE64_CHARS[b0 >> 2];
      out += BASE64_CHARS[(b0 & 3) << 4 | b1 >> 4];
      out += BASE64_CHARS[(b1 & 15) << 2 | b2 >> 6];
      out += BASE64_CHARS[b2 & 63];
    }
    const remaining = bytes.length - i;
    if (remaining === 1) {
      const b0 = bytes[i];
      out += BASE64_CHARS[b0 >> 2];
      out += BASE64_CHARS[(b0 & 3) << 4];
      out += "==";
    } else if (remaining === 2) {
      const b0 = bytes[i];
      const b1 = bytes[i + 1];
      out += BASE64_CHARS[b0 >> 2];
      out += BASE64_CHARS[(b0 & 3) << 4 | b1 >> 4];
      out += BASE64_CHARS[(b1 & 15) << 2];
      out += "=";
    }
    return out;
  }
  function propfindHrefs(xml) {
    const result = [];
    const pattern = /href\s*>\s*([^<]+?)\s*<\/[^>]*href/gi;
    let match = pattern.exec(xml);
    while (match !== null) {
      let value = match[1];
      value = value.split("&amp;").join("&");
      try {
        value = decodeURIComponent(value);
      } catch (error) {
      }
      result.push(value);
      match = pattern.exec(xml);
    }
    return result;
  }
  var PropfindEntryInfo = class {
    constructor() {
      __publicField(this, "name", "");
      __publicField(this, "isFolder", false);
      __publicField(this, "modifiedAtMs", 0);
    }
  };
  function unescapeXml(value) {
    return value.split("&amp;").join("&").split("&lt;").join("<").split("&gt;").join(">").split("&quot;").join('"').split("&apos;").join("'");
  }
  function parsePropfindEntryInfos(xml) {
    const result = [];
    const responsePattern = /<(?:[\w]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?response>/gi;
    let match = responsePattern.exec(xml);
    while (match !== null) {
      const body = match[1];
      const hrefMatch = /<(?:[\w]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?href>/i.exec(body);
      if (hrefMatch === null) {
        match = responsePattern.exec(xml);
        continue;
      }
      let href = unescapeXml(hrefMatch[1].trim());
      try {
        href = decodeURIComponent(href);
      } catch (error) {
      }
      const isFolder = href.endsWith("/") || /<(?:[\w]+:)?collection\s*\/?>/i.test(body);
      while (href.endsWith("/")) {
        href = href.substring(0, href.length - 1);
      }
      const slash = href.lastIndexOf("/");
      const name = slash >= 0 ? href.substring(slash + 1) : href;
      if (name.length > 0) {
        const info = new PropfindEntryInfo();
        info.name = name;
        info.isFolder = isFolder;
        const modMatch = /<(?:[\w]+:)?getlastmodified\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?getlastmodified>/i.exec(body);
        if (modMatch !== null) {
          const ms = Date.parse(unescapeXml(modMatch[1].trim()));
          if (!isNaN(ms) && isFinite(ms) && ms > 0) {
            info.modifiedAtMs = ms;
          }
        }
        result.push(info);
      }
      match = responsePattern.exec(xml);
    }
    return result;
  }

  // packages/core/src/main/ets/sync/ZenModels.ts
  var _BookFormats = class _BookFormats {
    static fromExtension(extension) {
      let lower = extension.toLowerCase().trim();
      while (lower.startsWith(".")) {
        lower = lower.substring(1);
      }
      if (_BookFormats.SYNCABLE_EXTENSIONS.indexOf(lower) < 0) {
        return "";
      }
      if (lower === "markdown") {
        return "MD";
      }
      return lower.toUpperCase();
    }
    static isSupported(extension) {
      return _BookFormats.fromExtension(extension).length > 0;
    }
    static isSyncExtension(extension) {
      return _BookFormats.isSupported(extension);
    }
    static isSyncable(format) {
      return _BookFormats.fromExtension(format).length > 0;
    }
    static isComic(format) {
      return format.toUpperCase() === "CBZ";
    }
    static isPdf(format) {
      return format.toUpperCase() === "PDF";
    }
    static isPhoneSyncable(format) {
      return _BookFormats.isSyncable(format);
    }
  };
  /** Single source of truth for formats synced and rendered by both clients. */
  __publicField(_BookFormats, "SYNCABLE_EXTENSIONS", [
    "txt",
    "epub",
    "pdf",
    "mobi",
    "azw",
    "azw3",
    "fb2",
    "cbz",
    "rtf",
    "docx",
    "md",
    "markdown"
  ]);
  var BookFormats = _BookFormats;
  var ZenPositionPayload = class {
    constructor() {
      __publicField(this, "percent", 0);
      __publicField(this, "readPage", 0);
      __publicField(this, "readChapter", 0);
      __publicField(this, "readText", "");
    }
  };
  var SyncResult = class {
    constructor() {
      __publicField(this, "remoteSnapshot", "");
      __publicField(this, "totalRemoteBooks", 0);
      __publicField(this, "matched", 0);
      __publicField(this, "pulled", 0);
      __publicField(this, "pushed", 0);
      __publicField(this, "downloadedBooks", 0);
      __publicField(this, "uploadedBooks", 0);
      __publicField(this, "transferSkipped", 0);
      __publicField(this, "failures", []);
      __publicField(this, "removedBookIds", []);
      __publicField(this, "uploadedSnapshot", "");
      __publicField(this, "manifestWarning", "");
      /** Leftover cloud blob files removed by the post-sync cleanup passes. */
      __publicField(this, "orphanBlobsRemoved", 0);
    }
  };

  // packages/core/src/main/ets/sync/ZenTextLocator.ts
  var CollapsedText = class {
    constructor() {
      __publicField(this, "text", "");
      /** Flat [collapsedIndex, nextOriginalIndex] pairs, one per 64 collapsed chars. */
      __publicField(this, "checkpoints", []);
    }
  };
  var ZenTextLocator = class _ZenTextLocator {
    static locate(progress, model) {
      if (model.totalLength <= 0 || model.chapters.length === 0) {
        return null;
      }
      const clamped = Math.min(Math.max(progress, 0), 1);
      const target = Math.min(Math.max(Math.round(clamped * model.totalLength), 0), model.totalLength - 1);
      let chapterIndex = 0;
      for (let i = 0; i < model.chapters.length; i++) {
        if (target >= model.chapters[i].start) {
          chapterIndex = i;
        } else {
          break;
        }
      }
      const chapter = model.chapters[chapterIndex];
      const offset = Math.min(Math.max(target - chapter.start, 0), Math.max(chapter.length - 1, 0));
      const chapterLength = Math.max(chapter.length, 1);
      const percent = (chapterIndex + offset / chapterLength) / Math.max(model.chapters.length, 1) * 100;
      const payload = new ZenPositionPayload();
      payload.percent = Math.min(Math.max(percent, 0), 100);
      payload.readPage = offset;
      payload.readChapter = chapterIndex;
      payload.readText = _ZenTextLocator.snippet(chapter.text, offset);
      return payload;
    }
    static locateByText(readText, nearProgress, model) {
      const needle = readText.trim();
      if (needle.length === 0 || model.totalLength <= 0 || model.chapters.length === 0) {
        return null;
      }
      const target = Math.min(Math.max(nearProgress, 0), 1) * model.totalLength;
      let bestChapter = 0;
      let bestOffset = 0;
      let bestDistance = Number.MAX_VALUE;
      const consider = (chapterIndex, offset) => {
        const absolute = model.chapters[chapterIndex].start + offset;
        const distance = Math.abs(absolute - target);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestChapter = chapterIndex;
          bestOffset = offset;
        }
      };
      for (let index = 0; index < model.chapters.length; index++) {
        if (bestDistance === 0) {
          break;
        }
        const chapter2 = model.chapters[index];
        const text = chapter2.text;
        if (text.length === 0) {
          continue;
        }
        const chapterStart = chapter2.start;
        let from = 0;
        while (from < text.length) {
          const found = text.indexOf(needle, from);
          if (found < 0) {
            break;
          }
          consider(index, found);
          if (bestDistance === 0) {
            break;
          }
          const absolute = chapterStart + found;
          if (absolute >= target && absolute - target >= bestDistance) {
            break;
          }
          from = found + Math.max(needle.length, 1);
        }
      }
      if (bestDistance === Number.MAX_VALUE) {
        const collapsedNeedle = _ZenTextLocator.collapseWhitespace(needle);
        const needleText = collapsedNeedle.text;
        if (needleText.length > 0) {
          const needleStep = Math.max(needleText.length, 1);
          for (let index = 0; index < model.chapters.length; index++) {
            if (bestDistance === 0) {
              break;
            }
            const chapter2 = model.chapters[index];
            if (chapter2.text.length === 0) {
              continue;
            }
            if (chapter2.start > target && chapter2.start - target >= bestDistance) {
              continue;
            }
            const collapsed = _ZenTextLocator.collapseWhitespace(chapter2.text);
            if (collapsed.text.length === 0) {
              continue;
            }
            const chapterStart = chapter2.start;
            let from = 0;
            while (from < collapsed.text.length) {
              const found = collapsed.text.indexOf(needleText, from);
              if (found < 0) {
                break;
              }
              const originalOffset = _ZenTextLocator.collapsedOffsetAt(collapsed, chapter2.text, found);
              consider(index, originalOffset);
              if (bestDistance === 0) {
                break;
              }
              const pos = chapterStart + originalOffset;
              if (pos >= target && pos - target >= bestDistance) {
                break;
              }
              from = found + needleStep;
            }
          }
        }
      }
      if (bestDistance === Number.MAX_VALUE) {
        return null;
      }
      const chapter = model.chapters[bestChapter];
      const chapterLength = Math.max(chapter.length, 1);
      const percent = (bestChapter + bestOffset / chapterLength) / Math.max(model.chapters.length, 1) * 100;
      const payload = new ZenPositionPayload();
      payload.percent = Math.min(Math.max(percent, 0), 100);
      payload.readPage = bestOffset;
      payload.readChapter = bestChapter;
      payload.readText = needle;
      return payload;
    }
    static progressFromPercent(percent, readText, searchNeighborChapters, model) {
      if (model.totalLength <= 0 || model.chapters.length === 0) {
        return null;
      }
      const clamped = Math.min(Math.max(percent, 0), 100);
      const chapterPosition = clamped / 100 * model.chapters.length;
      let chapterIndex = Math.min(Math.max(Math.floor(chapterPosition), 0), model.chapters.length - 1);
      if (chapterPosition >= model.chapters.length) {
        chapterIndex = model.chapters.length - 1;
      }
      const fraction = Math.min(Math.max(chapterPosition - chapterIndex, 0), 1);
      let chapter = model.chapters[chapterIndex];
      let offsetInChapter = Math.min(
        Math.round(fraction * Math.max(chapter.length, 1)),
        chapter.length
      );
      const snippet = readText;
      if (snippet.length > 0) {
        const found = chapter.text.indexOf(snippet);
        if (found >= 0) {
          offsetInChapter = found;
        } else if (searchNeighborChapters) {
          const deltas = [-3, -2, -1, 1, 2, 3];
          for (let i = 0; i < deltas.length; i++) {
            const neighborIndex = chapterIndex + deltas[i];
            if (neighborIndex < 0 || neighborIndex >= model.chapters.length) {
              continue;
            }
            const neighbor = model.chapters[neighborIndex];
            const neighborFound = neighbor.text.indexOf(snippet);
            if (neighborFound >= 0) {
              chapter = neighbor;
              offsetInChapter = neighborFound;
              break;
            }
          }
        }
      }
      const offset = Math.min(chapter.start + offsetInChapter, model.totalLength - 1);
      return Math.min(Math.max(offset / model.totalLength, 0), 1);
    }
    static snippet(text, offset) {
      if (text.length === 0) {
        return "";
      }
      const start = Math.min(Math.max(offset, 0), text.length - 1);
      const windowText = text.substring(start, Math.min(text.length, start + 64));
      const trimmed = windowText.replace(/^[\s\u3000]+/, "");
      return trimmed.substring(0, 12);
    }
    static collapseWhitespace(text) {
      const result = new CollapsedText();
      const chunks = [];
      let piece = [];
      let collapsedLength = 0;
      let lastCheckpointCollapsed = 0;
      let pendingSpace = false;
      const length = text.length;
      for (let i = 0; i < length; i++) {
        const ch = text.charAt(i);
        if (ch === " " || ch === "	" || ch === "\n" || ch === "\r" || ch === "\u3000") {
          if (collapsedLength > 0) {
            pendingSpace = true;
          }
          continue;
        }
        if (collapsedLength === 0 && result.checkpoints.length === 0) {
          result.checkpoints.push(0, i);
        }
        if (pendingSpace) {
          piece.push(" ");
          collapsedLength += 1;
          pendingSpace = false;
        }
        piece.push(ch);
        collapsedLength += 1;
        if (collapsedLength - lastCheckpointCollapsed >= 64) {
          result.checkpoints.push(collapsedLength, i + 1);
          lastCheckpointCollapsed = collapsedLength;
        }
        if (piece.length >= 8192) {
          chunks.push(piece.join(""));
          piece = [];
        }
      }
      if (piece.length > 0) {
        chunks.push(piece.join(""));
      }
      result.text = chunks.join("");
      return result;
    }
    /**
     * Exact equivalent of the legacy per-character offsets[target], replaying at
     * most 64 collapsed characters from the nearest preceding checkpoint.
     */
    static collapsedOffsetAt(collapsed, originalText, target) {
      const checkpoints = collapsed.checkpoints;
      let low = 0;
      let high = checkpoints.length / 2 - 1;
      while (low < high) {
        const mid = low + high + 1 >> 1;
        if (checkpoints[mid * 2] <= target) {
          low = mid;
        } else {
          high = mid - 1;
        }
      }
      let ci = checkpoints.length >= 2 ? checkpoints[low * 2] : 0;
      let oi = checkpoints.length >= 2 ? checkpoints[low * 2 + 1] : 0;
      let pendingSpace = false;
      const length = originalText.length;
      while (oi < length) {
        const ch = originalText.charAt(oi);
        if (ch === " " || ch === "	" || ch === "\n" || ch === "\r" || ch === "\u3000") {
          pendingSpace = true;
          oi += 1;
          continue;
        }
        if (pendingSpace) {
          if (ci === target) {
            return Math.max(oi - 1, 0);
          }
          ci += 1;
          pendingSpace = false;
          if (ci > target) {
            break;
          }
        }
        if (ci === target) {
          return oi;
        }
        ci += 1;
        oi += 1;
      }
      return Math.min(oi, length);
    }
  };

  // packages/core/src/main/ets/sync/SyncRules.ts
  var MatchCandidate = class {
    constructor() {
      __publicField(this, "index", -1);
      __publicField(this, "score", 0);
      __publicField(this, "removed", false);
      __publicField(this, "updatedAt", 0);
    }
  };
  var ZenMatchBook = class {
    constructor(title, author, format, objectID) {
      __publicField(this, "title", "");
      __publicField(this, "author", "");
      __publicField(this, "format", "");
      __publicField(this, "objectID", "");
      this.title = title;
      this.author = author;
      this.format = format;
      this.objectID = objectID;
    }
  };
  var ZenPositionRequest = class {
    constructor(format, pageCount, progress, locatorText, locatorProgress, shownPercent) {
      __publicField(this, "format", "");
      __publicField(this, "pageCount", 0);
      __publicField(this, "progress", 0);
      __publicField(this, "locatorText", "");
      __publicField(this, "locatorProgress", -1);
      __publicField(this, "shownPercent", -1);
      this.format = format;
      this.pageCount = pageCount;
      this.progress = progress;
      this.locatorText = locatorText;
      this.locatorProgress = locatorProgress;
      this.shownPercent = shownPercent;
    }
  };
  var SyncRules = class _SyncRules {
    static str(node, key, fallback) {
      if (node === null || node === void 0) {
        return fallback;
      }
      const value = node.get(key);
      return value !== null ? value.asString(fallback) : fallback;
    }
    static num(node, key, fallback) {
      if (node === null || node === void 0) {
        return fallback;
      }
      const value = node.get(key);
      return value !== null ? value.asNumber(fallback) : fallback;
    }
    static int(node, key, fallback) {
      return Math.trunc(_SyncRules.num(node, key, fallback));
    }
    static uuid() {
      let result = "";
      const template = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx";
      for (let i = 0; i < template.length; i++) {
        const ch = template.charAt(i);
        if (ch === "x" || ch === "y") {
          const random = Math.floor(Math.random() * 16);
          const value = ch === "x" ? random : random & 3 | 8;
          result += value.toString(16);
        } else {
          result += ch;
        }
      }
      return result;
    }
    static pad(value, length) {
      let text = Math.trunc(value).toString();
      while (text.length < length) {
        text = "0" + text;
      }
      return text;
    }
    static snapshotName(date = /* @__PURE__ */ new Date()) {
      let hex = Math.floor(Math.random() * 16777216).toString(16);
      while (hex.length < 6) {
        hex = "0" + hex;
      }
      return "" + date.getUTCFullYear() + _SyncRules.pad(date.getUTCMonth() + 1, 2) + _SyncRules.pad(date.getUTCDate(), 2) + "-" + _SyncRules.pad(date.getUTCHours(), 2) + _SyncRules.pad(date.getUTCMinutes(), 2) + _SyncRules.pad(date.getUTCSeconds(), 2) + "-" + _SyncRules.pad(date.getUTCMilliseconds(), 3) + "-" + hex;
    }
    static dateFromSnapshot(name) {
      const match = name.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})(?:-[0-9a-fA-F]+)?$/);
      if (match === null) {
        return 0;
      }
      const year = parseInt(match[1], 10);
      const month = parseInt(match[2], 10);
      const day = parseInt(match[3], 10);
      const hour = parseInt(match[4], 10);
      const minute = parseInt(match[5], 10);
      const second = parseInt(match[6], 10);
      const ms = parseInt(match[7], 10);
      if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
        return 0;
      }
      const time = Date.UTC(year, month - 1, day, hour, minute, second, ms);
      const d = new Date(time);
      if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day || d.getUTCHours() !== hour || d.getUTCMinutes() !== minute || d.getUTCSeconds() !== second || d.getUTCMilliseconds() !== ms || time <= 0) {
        return 0;
      }
      return time;
    }
    static isValidSnapshotName(name) {
      return _SyncRules.dateFromSnapshot(name) > 0;
    }
    static dateText(timestamp) {
      const date = new Date(timestamp);
      return "" + date.getFullYear() + "." + _SyncRules.pad(date.getMonth() + 1, 2) + "." + _SyncRules.pad(date.getDate(), 2) + " " + _SyncRules.pad(date.getHours(), 2) + ":" + _SyncRules.pad(date.getMinutes(), 2) + ":" + _SyncRules.pad(date.getSeconds(), 2);
    }
    static normalizeName(value) {
      return value.split("\u3000").join("").split(" ").join("").split("\uFF08").join("(").split("\uFF09").join(")").split("\uFF1A").join(":").toLowerCase();
    }
    static formatFileSize(bytes) {
      if (bytes <= 0) {
        return "";
      }
      const value = bytes;
      if (value >= 1024 * 1024 * 1024) {
        return (value / (1024 * 1024 * 1024)).toFixed(2) + " GB";
      }
      if (value >= 1024 * 1024) {
        return (value / (1024 * 1024)).toFixed(2) + " MB";
      }
      if (value >= 1024) {
        return (value / 1024).toFixed(2) + " KB";
      }
      return bytes + " B";
    }
    static remoteSizeMatches(entry, localBytes) {
      return _SyncRules.remoteSizeMatchesNode(entry.get("fileSize"), localBytes);
    }
    /** The same size rule, on an already looked up `fileSize` node. */
    static remoteSizeMatchesNode(sizeNode, localBytes) {
      if (localBytes <= 0) {
        return false;
      }
      if (sizeNode === null) {
        return false;
      }
      if (sizeNode.kind === 3 /* NUMBER */) {
        return Math.trunc(sizeNode.numberValue) === localBytes;
      }
      const text = sizeNode.asString().trim();
      if (text.length === 0) {
        return false;
      }
      const bytes = Number(text);
      if (!isNaN(bytes)) {
        return Math.trunc(bytes) === localBytes;
      }
      return text === _SyncRules.formatFileSize(localBytes);
    }
    static nameScore(local, remote) {
      const a = _SyncRules.normalizeName(local);
      const b = _SyncRules.normalizeName(remote);
      if (b.length === 0) {
        return 0;
      }
      if (a === b) {
        return 60;
      }
      if (b.length >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) {
        return 45;
      }
      if (b.length >= 4 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)) {
        return 35;
      }
      return 0;
    }
    static authorMatches(local, remote) {
      const a = _SyncRules.normalizeName(local);
      const b = _SyncRules.normalizeName(remote);
      if (a.length === 0 || b.length === 0) {
        return false;
      }
      return a.indexOf(b) >= 0 || b.indexOf(a) >= 0;
    }
    static extraNode(entry) {
      const raw = entry.get("extraJSON");
      if (raw === null) {
        return null;
      }
      if (raw.kind === 2 /* STRING */) {
        try {
          return JsonCodec.parse(raw.stringValue);
        } catch (error) {
          return null;
        }
      }
      if (raw.kind === 0 /* OBJECT */) {
        return raw;
      }
      return null;
    }
    static webdavPath(entry) {
      const extra = _SyncRules.extraNode(entry);
      if (extra === null) {
        return "";
      }
      const webdav = extra.get("webdav");
      if (webdav === null) {
        return "";
      }
      const pathNode = webdav.get("path");
      if (pathNode === null) {
        return "";
      }
      const path = pathNode.asString().trim();
      if (path.indexOf("objects/") !== 0 || path.indexOf("..") >= 0) {
        return "";
      }
      return path;
    }
    static webdavSha(entry) {
      const extra = _SyncRules.extraNode(entry);
      if (extra === null) {
        return "";
      }
      const webdav = extra.get("webdav");
      if (webdav === null) {
        return "";
      }
      const sha = webdav.get("sha256");
      return sha !== null ? sha.asString().trim().toLowerCase() : "";
    }
    static zenPercent(entry) {
      const value = entry.get("progress");
      if (value === null) {
        return -1;
      }
      const number = value.asNumber(-1);
      return number >= 0 ? number : -1;
    }
    static percentString(value) {
      const clamped = Math.min(Math.max(value, 0), 100);
      return String(clamped);
    }
    static historyEntry(snapshotName, createdAt) {
      const node = JsonNode.object();
      node.set("createdAt", JsonNode.number(createdAt));
      node.set("createdAtText", JsonNode.string(_SyncRules.dateText(createdAt)));
      node.set("manifestPath", JsonNode.string("snapshots/" + snapshotName + "/manifest.json"));
      node.set("snapshotRoot", JsonNode.string("snapshots/" + snapshotName));
      return node;
    }
    static manifestOriginalName(entry, remoteName) {
      const originalName = _SyncRules.str(entry, "originalName", "").trim();
      if (originalName.length > 0) {
        return originalName;
      }
      const display = _SyncRules.str(entry, "displayName", "").trim();
      const type = _SyncRules.str(entry, "fileType", "").toLowerCase();
      if (display.length === 0) {
        return remoteName;
      }
      if (type.length > 0 && !display.toLowerCase().endsWith("." + type)) {
        return display + "." + type;
      }
      return display;
    }
    /**
     * Hard-identity match for deletion decisions (PROTOCOL.md 4.3): only an
     * exact `objectID` match counts, never a title or size resemblance.
     */
    static matchByObjectID(objectID, files) {
      const id = objectID.trim();
      if (id.length === 0) {
        return -1;
      }
      for (let index = 0; index < files.length; index++) {
        if (_SyncRules.str(files[index], "objectID", "").trim() === id) {
          return index;
        }
      }
      return -1;
    }
    static matchIndex(book, files, localBytes) {
      const format = book.format.toLowerCase();
      const bookObjectID = book.objectID.trim();
      const candidates = [];
      for (let index = 0; index < files.length; index++) {
        const entry = files[index];
        const rawFormat = _SyncRules.str(entry, "fileType", "");
        const entryFormat = BookFormats.fromExtension(rawFormat).toLowerCase();
        if (entryFormat !== format) {
          continue;
        }
        const displayName = _SyncRules.str(entry, "displayName", "");
        const score = _SyncRules.nameScore(book.title, displayName);
        const sizeMatches = _SyncRules.remoteSizeMatches(entry, localBytes);
        const idMatches = bookObjectID.length > 0 && _SyncRules.str(entry, "objectID", "").trim() === bookObjectID;
        if (score <= 0 && !idMatches) {
          continue;
        }
        let total = 10 + score;
        if (sizeMatches) {
          total += 25;
        }
        if (idMatches) {
          total += 100;
        }
        if (_SyncRules.authorMatches(book.author, _SyncRules.str(entry, "author", ""))) {
          total += 8;
        }
        const candidate = new MatchCandidate();
        candidate.index = index;
        candidate.score = total;
        candidate.removed = _SyncRules.int(entry, "isRemove", 0) !== 0;
        candidate.updatedAt = _SyncRules.int(entry, "updatedAt", 0);
        candidates.push(candidate);
      }
      if (candidates.length === 0) {
        return -1;
      }
      let bestScore = 0;
      for (let i = 0; i < candidates.length; i++) {
        if (candidates[i].score > bestScore) {
          bestScore = candidates[i].score;
        }
      }
      if (bestScore < 30) {
        return -1;
      }
      let liveBest = null;
      let anyBest = null;
      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        if (candidate.score !== bestScore) {
          continue;
        }
        if (anyBest === null || candidate.updatedAt > anyBest.updatedAt) {
          anyBest = candidate;
        }
        if (!candidate.removed) {
          if (liveBest === null || candidate.updatedAt > liveBest.updatedAt) {
            liveBest = candidate;
          }
        }
      }
      if (liveBest !== null) {
        return liveBest.index;
      }
      return anyBest !== null ? anyBest.index : -1;
    }
    static positionPayload(input, model) {
      if (input.format === "PDF" || BookFormats.isComic(input.format)) {
        let count = input.pageCount;
        if (count <= 1) {
          count = 0;
        }
        if (count <= 1) {
          return null;
        }
        const page = Math.min(Math.max(Math.round(input.progress * (count - 1)), 0), count - 1);
        const payload = new ZenPositionPayload();
        payload.percent = (page + 1) / count * 100;
        payload.readPage = page;
        payload.readChapter = 0;
        payload.readText = "";
        return payload;
      }
      if (model === null) {
        return null;
      }
      const clamped = Math.min(Math.max(input.progress, 0), 1);
      if (input.locatorText.length > 0 && input.locatorProgress >= 0 && Math.abs(input.locatorProgress - clamped) <= 0.01) {
        const anchored = ZenTextLocator.locateByText(input.locatorText, clamped, model);
        if (anchored !== null) {
          return _SyncRules.withShownPercent(input.shownPercent, anchored);
        }
      }
      return _SyncRules.withShownPercent(input.shownPercent, ZenTextLocator.locate(clamped, model));
    }
    static remotePosition(format, pageCount, entry, percent, model) {
      if (format === "PDF" || BookFormats.isComic(format)) {
        const page = _SyncRules.int(entry, "readPage", -1);
        if (page >= 0 && pageCount > 1) {
          return Math.min(Math.max(page / (pageCount - 1), 0), 1);
        }
        return percent >= 0 ? Math.min(Math.max(percent / 100, 0), 1) : 0;
      }
      if (percent < 0) {
        return 0;
      }
      if (percent <= 0) {
        return 0;
      }
      if (percent >= 100) {
        return 1;
      }
      if (model !== null) {
        const readText = _SyncRules.str(entry, "readText", "");
        const neighbor = format === "MOBI" || format === "AZW" || format === "AZW3";
        const converted = ZenTextLocator.progressFromPercent(percent, readText, neighbor, model);
        if (converted !== null) {
          return converted;
        }
      }
      return Math.min(Math.max(percent / 100, 0), 1);
    }
    /**
     * Cloud entries that must be downloaded again because a shelf record that
     * matches them has no local file.
     *
     * Such entries are "matched", so the ordinary missing-book pass skips them.
     * Without this pass a shelf record pointing at a deleted or never-downloaded
     * file stays unopenable forever. Only live, non-tombstoned entries in a
     * supported format are returned, and each entry is returned once.
     */
    static missingMirrorPlan(shelf, files, isTombstoned2, isSupportedFormat) {
      const result = [];
      const seenEntries = /* @__PURE__ */ new Map();
      const seenObjects = /* @__PURE__ */ new Map();
      for (let i = 0; i < shelf.length; i++) {
        const item = shelf[i];
        if (item.exists || item.matchedIndex < 0 || item.matchedIndex >= files.length) {
          continue;
        }
        if (seenEntries.get(item.matchedIndex) !== void 0) {
          continue;
        }
        const entry = files[item.matchedIndex];
        const objectID = entry.objectID;
        if (entry.isRemove !== 0 || objectID.length === 0 || seenObjects.get(objectID) !== void 0 || isTombstoned2(objectID, entry.updatedAt) || !isSupportedFormat(entry.fileType)) {
          continue;
        }
        seenEntries.set(item.matchedIndex, true);
        seenObjects.set(objectID, true);
        result.push({
          entryIndex: item.matchedIndex,
          destinationPath: item.path,
          objectID,
          fileType: entry.fileType
        });
      }
      return result;
    }
    static withShownPercent(shownPercent, payload) {
      if (payload !== null && shownPercent >= 0) {
        payload.percent = Math.min(Math.max(shownPercent * 100, 0), 100);
      }
      return payload;
    }
  };

  // packages/core/src/main/ets/sync/Sha256.ts
  function sha256Bytes(bytes) {
    const K = [
      1116352408,
      1899447441,
      3049323471,
      3921009573,
      961987163,
      1508970993,
      2453635748,
      2870763221,
      3624381080,
      310598401,
      607225278,
      1426881987,
      1925078388,
      2162078206,
      2614888103,
      3248222580,
      3835390401,
      4022224774,
      264347078,
      604807628,
      770255983,
      1249150122,
      1555081692,
      1996064986,
      2554220882,
      2821834349,
      2952996808,
      3210313671,
      3336571891,
      3584528711,
      113926993,
      338241895,
      666307205,
      773529912,
      1294757372,
      1396182291,
      1695183700,
      1986661051,
      2177026350,
      2456956037,
      2730485921,
      2820302411,
      3259730800,
      3345764771,
      3516065817,
      3600352804,
      4094571909,
      275423344,
      430227734,
      506948616,
      659060556,
      883997877,
      958139571,
      1322822218,
      1537002063,
      1747873779,
      1955562222,
      2024104815,
      2227730452,
      2361852424,
      2428436474,
      2756734187,
      3204031479,
      3329325298
    ];
    const hash = new Uint32Array([
      1779033703,
      3144134277,
      1013904242,
      2773480762,
      1359893119,
      2600822924,
      528734635,
      1541459225
    ]);
    const length = bytes.length;
    const withPadding = new Uint8Array(length + 9 + 63 >> 6 << 6);
    withPadding.set(bytes);
    withPadding[length] = 128;
    const bitLengthHigh = Math.floor(length / 536870912);
    const bitLengthLow = length << 3 >>> 0;
    const view = new DataView(withPadding.buffer);
    view.setUint32(withPadding.length - 8, bitLengthHigh);
    view.setUint32(withPadding.length - 4, bitLengthLow);
    const w = new Uint32Array(64);
    for (let offset = 0; offset < withPadding.length; offset += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = view.getUint32(offset + i * 4);
      }
      for (let i = 16; i < 64; i++) {
        const s0 = (w[i - 15] >>> 7 | w[i - 15] << 25) ^ (w[i - 15] >>> 18 | w[i - 15] << 14) ^ w[i - 15] >>> 3;
        const s1 = (w[i - 2] >>> 17 | w[i - 2] << 15) ^ (w[i - 2] >>> 19 | w[i - 2] << 13) ^ w[i - 2] >>> 10;
        w[i] = w[i - 16] + s0 + w[i - 7] + s1 >>> 0;
      }
      let a = hash[0], b = hash[1], c = hash[2], d = hash[3];
      let e = hash[4], f = hash[5], g = hash[6], h = hash[7];
      for (let i = 0; i < 64; i++) {
        const S1 = (e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7);
        const ch = e & f ^ ~e & g;
        const temp1 = h + S1 + ch + K[i] + w[i] >>> 0;
        const S0 = (a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10);
        const maj = a & b ^ a & c ^ b & c;
        const temp2 = S0 + maj >>> 0;
        h = g;
        g = f;
        f = e;
        e = d + temp1 >>> 0;
        d = c;
        c = b;
        b = a;
        a = temp1 + temp2 >>> 0;
      }
      hash[0] = hash[0] + a >>> 0;
      hash[1] = hash[1] + b >>> 0;
      hash[2] = hash[2] + c >>> 0;
      hash[3] = hash[3] + d >>> 0;
      hash[4] = hash[4] + e >>> 0;
      hash[5] = hash[5] + f >>> 0;
      hash[6] = hash[6] + g >>> 0;
      hash[7] = hash[7] + h >>> 0;
    }
    const result = new Uint8Array(32);
    const resultView = new DataView(result.buffer);
    for (let i = 0; i < 8; i++) {
      resultView.setUint32(i * 4, hash[i]);
    }
    return result;
  }
  function toHexLower(bytes) {
    let result = "";
    for (let i = 0; i < bytes.length; i++) {
      const value = bytes[i].toString(16);
      result += value.length === 1 ? "0" + value : value;
    }
    return result;
  }
  function sha256Hex(bytes) {
    return toHexLower(sha256Bytes(bytes));
  }
  function sha256Text(text) {
    return sha256Hex(utf8Encode(text));
  }

  // packages/core/src/main/ets/sync/WebDavClient.ts
  var WebDavError = class extends Error {
    constructor(message, status = 0) {
      super(message);
      __publicField(this, "status", 0);
      this.name = "WebDavError";
      this.status = status;
    }
  };
  var SnapshotInfo = class {
    constructor() {
      __publicField(this, "name", "");
      __publicField(this, "bytes", new Uint8Array(0));
      __publicField(this, "node", JsonNode.object());
    }
  };
  var RootManifestResource = class {
    constructor() {
      __publicField(this, "node", null);
      __publicField(this, "etag", "");
      __publicField(this, "status", 0);
    }
  };
  var SnapshotDigest = class {
    constructor() {
      __publicField(this, "sha256", "");
      __publicField(this, "size", 0);
      __publicField(this, "canonical", "");
    }
  };
  var WebDavTransportSpec = class {
    constructor() {
      __publicField(this, "method", "");
      __publicField(this, "url", "");
      __publicField(this, "headers", {});
      /** Inline text body; used when body is null and bodyPath is empty. */
      __publicField(this, "bodyText", "");
      /** Inline binary body, or null. */
      __publicField(this, "body", null);
      /** Local file to upload as the body, or '' when unused. */
      __publicField(this, "bodyPath", "");
      /** Local path to write the response body into, or '' when returning it. */
      __publicField(this, "destPath", "");
      /** Optional per-request timeout in milliseconds; 0 lets the transport choose. */
      __publicField(this, "timeoutMs", 0);
    }
  };
  var WebDavTransportResponse = class {
    constructor() {
      __publicField(this, "status", 0);
      __publicField(this, "bytes", new Uint8Array(0));
      /** Response headers (implementations should lowercase header names). */
      __publicField(this, "headers", {});
    }
  };
  var PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?><D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>';
  var SNAPSHOT_NAME_PATTERN = /^\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?$/;
  var SNAPSHOT_PRUNE_MIN_AGE_MS = 2 * 60 * 1e3;
  var PROPFIND_LIST_BODY = '<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/><D:getlastmodified/></D:prop></D:propfind>';
  var _WebDavClient = class _WebDavClient {
    /**
     * namespace is 'easyread' or 'zenreader' (SyncNamespace in the apps);
     * 'EasyRead' / 'ZenReader/v1' are accepted as well.
     * retryBaseDelayMs defaults to 350ms; pass 0 or a small value in tests.
     */
    constructor(transport, server, username, password, namespace = "easyread", userAgent = "EasyRead", retryBaseDelayMs = 350, maxRetryAttempts = 3) {
      /** The account root the user typed, e.g. https://dav.jianguoyun.com/dav/ */
      __publicField(this, "accountUrl", "");
      /** accountUrl + EasyRead or ZenReader/v1; used for every file request. */
      __publicField(this, "rootUrl", "");
      __publicField(this, "namespaceCollection", "EasyRead");
      __publicField(this, "username", "");
      __publicField(this, "password", "");
      __publicField(this, "userAgent", "EasyRead");
      __publicField(this, "transport");
      __publicField(this, "ensured", /* @__PURE__ */ new Map());
      __publicField(this, "cancelled", false);
      __publicField(this, "retryBaseDelayMs", 350);
      __publicField(this, "maxRetryAttempts", 3);
      __publicField(this, "requireEtag", false);
      this.transport = transport;
      this.username = username.trim();
      this.password = password;
      this.userAgent = userAgent;
      this.retryBaseDelayMs = Math.max(0, retryBaseDelayMs);
      this.maxRetryAttempts = Math.max(1, Math.min(10, Math.trunc(maxRetryAttempts)));
      const collection = _WebDavClient.collectionForNamespace(namespace);
      this.namespaceCollection = collection;
      try {
        const roots = normalizeWebDavRoots(server, collection);
        this.accountUrl = roots.accountUrl;
        this.rootUrl = roots.rootUrl;
      } catch (error) {
        if (error instanceof WebDavUrlError) {
          throw new WebDavError(error.message);
        }
        throw new WebDavError("\u670D\u52A1\u5668\u5730\u5740\u65E0\u6548");
      }
    }
    static collectionForNamespace(namespace) {
      const value = namespace.trim().toLowerCase();
      if (value === "zenreader" || value === "zenreader/v1") {
        return "ZenReader/v1";
      }
      if (value === "easyread") {
        return "EasyRead";
      }
      throw new WebDavError("\u672A\u77E5\u7684\u540C\u6B65\u76EE\u5F55\uFF1A" + namespace);
    }
    get root() {
      return this.rootUrl;
    }
    get isCancelled() {
      return this.cancelled;
    }
    cancel() {
      this.cancelled = true;
      if (this.transport.cancel !== void 0) {
        this.transport.cancel();
      }
    }
    resetCancel() {
      this.cancelled = false;
    }
    throwIfCancelled() {
      if (this.cancelled) {
        throw new WebDavError("\u540C\u6B65\u5DF2\u53D6\u6D88", 0);
      }
    }
    /** Case-insensitive response header lookup; tolerates fake transports omitting headers. */
    static headerValue(headers, name) {
      if (headers === void 0 || headers === null) {
        return "";
      }
      const direct = headers[name];
      if (direct !== void 0 && direct !== null) {
        return direct;
      }
      const lower = name.toLowerCase();
      const keys = Object.keys(headers);
      for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === lower) {
          const value = headers[keys[i]];
          return value !== void 0 && value !== null ? value : "";
        }
      }
      return "";
    }
    static etagOf(response) {
      return _WebDavClient.headerValue(response.headers, "etag").trim();
    }
    static isRetryableMethod(method) {
      const upper = method.toUpperCase();
      return upper === "GET" || upper === "HEAD" || upper === "PROPFIND" || upper === "MKCOL" || upper === "DELETE" || upper === "PUT";
    }
    static isRetryableStatus(status) {
      return status === 0 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
    }
    /** Pure backoff delay in ms: Retry-After seconds capped at 10s, else 1x/3x/7x base. */
    static retryDelayMs(baseDelayMs, retryIndex, retryAfter) {
      const header = retryAfter.trim();
      if (header.length > 0) {
        const seconds = Number(header);
        if (!isNaN(seconds) && isFinite(seconds) && seconds >= 0) {
          return Math.min(Math.trunc(seconds * 1e3), 1e4);
        }
        const parsedDate = Date.parse(header);
        if (!isNaN(parsedDate)) {
          const delta = Math.trunc(parsedDate - Date.now());
          return Math.min(Math.max(delta, 0), 1e4);
        }
      }
      const factor = retryIndex <= 0 ? 1 : retryIndex === 1 ? 3 : retryIndex === 2 ? 7 : 15;
      return Math.min(Math.trunc(Math.max(baseDelayMs, 0) * factor), 1e4);
    }
    async backoffBeforeRetry(attempt, result) {
      this.throwIfCancelled();
      const retryAfter = result !== null ? _WebDavClient.headerValue(result.headers, "Retry-After") : "";
      const delay = _WebDavClient.retryDelayMs(this.retryBaseDelayMs, attempt, retryAfter);
      const scale = Math.min(1, this.retryBaseDelayMs / 350);
      const sleepMs = this.retryBaseDelayMs <= 0 ? 0 : Math.max(0, Math.floor(delay * scale));
      if (sleepMs > 0) {
        await new Promise((resolve) => {
          setTimeout(resolve, sleepMs);
        });
      }
      this.throwIfCancelled();
    }
    async execute(baseUrl, method, relativePath, depth, contentType, bodyText, body, bodyPath, destPath, extraHeaders = null, timeoutMs = 0) {
      this.throwIfCancelled();
      const headers = {
        "Authorization": "Basic " + base64Utf8(this.username + ":" + this.password),
        "User-Agent": this.userAgent
      };
      if (depth.length > 0) {
        headers["Depth"] = depth;
      }
      if (contentType.length > 0) {
        headers["Content-Type"] = contentType;
      }
      if (extraHeaders !== null) {
        const keys = Object.keys(extraHeaders);
        for (let i = 0; i < keys.length; i++) {
          const value = extraHeaders[keys[i]];
          if (value !== void 0 && value.length > 0) {
            headers[keys[i]] = value;
          }
        }
      }
      const spec = new WebDavTransportSpec();
      spec.method = method;
      if (!isSafeRelativePath(relativePath)) {
        throw new WebDavError("\u62D2\u7EDD\u8BF7\u6C42\u65E0\u6548\u7684\u4E91\u7AEF\u8DEF\u5F84");
      }
      spec.url = webDavUrl(baseUrl, relativePath);
      spec.headers = headers;
      spec.bodyText = bodyText;
      spec.body = body;
      spec.bodyPath = bodyPath;
      spec.destPath = destPath;
      if (timeoutMs > 0) {
        spec.timeoutMs = timeoutMs;
      } else if (bodyPath.length > 0 || destPath.length > 0) {
        spec.timeoutMs = _WebDavClient.LARGE_TIMEOUT_MS;
      } else {
        spec.timeoutMs = _WebDavClient.SMALL_TIMEOUT_MS;
      }
      try {
        const result = await this.transport.send(spec);
        if (result.status === 401) {
          throw new WebDavError("\u8D26\u53F7\u6216\u5E94\u7528\u5BC6\u7801\u4E0D\u6B63\u786E", 401);
        }
        if (result.status === 403) {
          throw new WebDavError("\u670D\u52A1\u5668\u62D2\u7EDD\u8BBF\u95EE", 403);
        }
        return result;
      } catch (error) {
        if (this.cancelled) {
          throw new WebDavError("\u540C\u6B65\u5DF2\u53D6\u6D88", 0);
        }
        if (error instanceof WebDavError) {
          throw error;
        }
        throw new WebDavError("\u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25\uFF1A" + _WebDavClient.errorText(error), 0);
      }
    }
    async requestWithRetry(baseUrl, method, relativePath, depth, contentType, bodyText, body, bodyPath, destPath, extraHeaders = null, timeoutMs = 0) {
      const retryable = _WebDavClient.isRetryableMethod(method);
      let lastNetworkError = null;
      for (let attempt = 0; attempt < this.maxRetryAttempts; attempt++) {
        this.throwIfCancelled();
        try {
          const result = await this.execute(
            baseUrl,
            method,
            relativePath,
            depth,
            contentType,
            bodyText,
            body,
            bodyPath,
            destPath,
            extraHeaders,
            timeoutMs
          );
          this.throwIfCancelled();
          if (retryable && _WebDavClient.isRetryableStatus(result.status) && attempt + 1 < this.maxRetryAttempts) {
            await this.backoffBeforeRetry(attempt, result);
            continue;
          }
          if (result.status === 0) {
            throw new WebDavError("\u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25\uFF1A\u670D\u52A1\u5668\u65E0\u54CD\u5E94\u6216\u8BF7\u6C42\u8D85\u65F6", 0);
          }
          return result;
        } catch (error) {
          if (this.cancelled) {
            throw new WebDavError("\u540C\u6B65\u5DF2\u53D6\u6D88", 0);
          }
          if (error instanceof WebDavError && error.status !== 0) {
            throw error;
          }
          if (!retryable || attempt + 1 >= this.maxRetryAttempts) {
            if (error instanceof WebDavError) {
              throw error;
            }
            throw new WebDavError("\u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25\uFF1A" + _WebDavClient.errorText(error), 0);
          }
          lastNetworkError = error instanceof WebDavError ? error : new WebDavError("\u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25\uFF1A" + _WebDavClient.errorText(error), 0);
          await this.backoffBeforeRetry(attempt, null);
        }
      }
      throw lastNetworkError !== null ? lastNetworkError : new WebDavError("\u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25", 0);
    }
    async propfind(baseUrl, relativePath, depth) {
      return this.requestWithRetry(
        baseUrl,
        "PROPFIND",
        relativePath,
        depth,
        "application/xml; charset=utf-8",
        PROPFIND_BODY,
        null,
        "",
        ""
      );
    }
    async snapshotNames() {
      const result = await this.propfind(this.rootUrl, "snapshots/", "1");
      if (result.status === 404) {
        return [];
      }
      if (result.status !== 207 && result.status !== 200) {
        throw new WebDavError("\u65E0\u6CD5\u8BFB\u53D6\u4E91\u7AEF\u5FEB\u7167\u76EE\u5F55\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
      const names = [];
      const seen = /* @__PURE__ */ new Map();
      const hrefs = propfindHrefs(utf8Decode(result.bytes));
      for (let i = 0; i < hrefs.length; i++) {
        let href = hrefs[i];
        while (href.endsWith("/")) {
          href = href.substring(0, href.length - 1);
        }
        const slash = href.lastIndexOf("/");
        const name = slash >= 0 ? href.substring(slash + 1) : href;
        if (SyncRules.isValidSnapshotName(name) && seen.get(name) === void 0) {
          seen.set(name, true);
          names.push(name);
        }
      }
      names.sort();
      names.reverse();
      return names;
    }
    /** Lists non-collection entries below a folder together with server mtimes. */
    async fileEntriesWithDates(folder) {
      const result = await this.requestWithRetry(
        this.rootUrl,
        "PROPFIND",
        folder + "/",
        "1",
        "application/xml; charset=utf-8",
        PROPFIND_LIST_BODY,
        null,
        "",
        ""
      );
      if (result.status === 404) {
        return [];
      }
      if (result.status !== 207 && result.status !== 200) {
        throw new WebDavError("\u65E0\u6CD5\u5217\u51FA\u4E91\u7AEF\u6587\u4EF6\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
      return parsePropfindEntryInfos(utf8Decode(result.bytes)).filter((e) => !e.isFolder);
    }
    async fileNames(folder) {
      const result = await this.propfind(this.rootUrl, folder + "/", "1");
      if (result.status === 404) {
        return [];
      }
      if (result.status !== 207 && result.status !== 200) {
        throw new WebDavError("\u65E0\u6CD5\u5217\u51FA\u4E91\u7AEF\u4E66\u7C4D\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
      const names = [];
      const hrefs = propfindHrefs(utf8Decode(result.bytes));
      for (let i = 0; i < hrefs.length; i++) {
        let href = hrefs[i];
        const isFolder = href.endsWith("/");
        while (href.endsWith("/")) {
          href = href.substring(0, href.length - 1);
        }
        const slash = href.lastIndexOf("/");
        const name = slash >= 0 ? href.substring(slash + 1) : href;
        if (name.length > 0 && name !== folder && !isFolder) {
          names.push(name);
        }
      }
      return names;
    }
    async get(relativePath, timeoutMs = 0) {
      const result = await this.requestWithRetry(
        this.rootUrl,
        "GET",
        relativePath,
        "",
        "",
        "",
        null,
        "",
        "",
        null,
        timeoutMs
      );
      if (result.status === 404) {
        return null;
      }
      if (result.status !== 200 && result.status !== 206) {
        throw new WebDavError("\u4E0B\u8F7D\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
      return result.bytes;
    }
    async getText(relativePath, timeoutMs = 0) {
      const bytes = await this.get(relativePath, timeoutMs);
      if (bytes === null) {
        return null;
      }
      try {
        return utf8Decode(bytes);
      } catch (error) {
        throw new WebDavError("\u4E91\u7AEF\u6587\u672C\u89E3\u7801\u5931\u8D25\uFF1A" + relativePath);
      }
    }
    async download(relativePath, timeoutMs = _WebDavClient.LARGE_TIMEOUT_MS) {
      const bytes = await this.get(relativePath, timeoutMs);
      if (bytes === null) {
        throw new WebDavError("\u4E91\u7AEF\u6587\u4EF6\u4E0D\u5B58\u5728\uFF1A" + relativePath, 404);
      }
      return bytes;
    }
    /** Downloads straight into a local file; used for large book files. */
    async downloadTo(relativePath, destPath, timeoutMs = _WebDavClient.LARGE_TIMEOUT_MS) {
      const result = await this.requestWithRetry(
        this.rootUrl,
        "GET",
        relativePath,
        "",
        "",
        "",
        null,
        "",
        destPath,
        null,
        timeoutMs
      );
      if (result.status === 404) {
        return false;
      }
      if (result.status !== 200 && result.status !== 206) {
        throw new WebDavError("\u4E0B\u8F7D\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
      return true;
    }
    async ensureCollection(relativePath) {
      await this.ensureCollectionAt(this.rootUrl, relativePath);
    }
    async ensureCollectionAt(baseUrl, relativePath) {
      const cacheKey = baseUrl + "\n" + relativePath;
      if (this.ensured.get(cacheKey) !== void 0) {
        return;
      }
      const result = await this.requestWithRetry(baseUrl, "MKCOL", relativePath + "/", "", "", "", null, "", "");
      if (result.status === 201 || result.status === 200 || result.status === 405) {
        this.ensured.set(cacheKey, true);
        return;
      }
      if (result.status === 409) {
        if (await this.collectionExistsAt(baseUrl, relativePath)) {
          this.ensured.set(cacheKey, true);
          return;
        }
        const slash = relativePath.lastIndexOf("/");
        if (slash > 0) {
          await this.ensureCollectionAt(baseUrl, relativePath.substring(0, slash));
          const retry = await this.requestWithRetry(baseUrl, "MKCOL", relativePath + "/", "", "", "", null, "", "");
          let created = retry.status === 201 || retry.status === 200 || retry.status === 405;
          if (!created && retry.status === 409) {
            created = await this.collectionExistsAt(baseUrl, relativePath);
          }
          if (created) {
            this.ensured.set(cacheKey, true);
            return;
          }
          throw new WebDavError("\u65E0\u6CD5\u521B\u5EFA\u4E91\u7AEF\u76EE\u5F55\uFF08HTTP " + retry.status + "\uFF09", retry.status);
        }
        throw new WebDavError("\u65E0\u6CD5\u521B\u5EFA\u540C\u6B65\u76EE\u5F55\uFF0C\u8BF7\u786E\u8BA4\u670D\u52A1\u5668\u5730\u5740\u4E2D\u7684\u76EE\u5F55\u5DF2\u5B58\u5728", 409);
      }
      throw new WebDavError("\u65E0\u6CD5\u521B\u5EFA\u4E91\u7AEF\u76EE\u5F55\uFF08HTTP " + result.status + "\uFF09", result.status);
    }
    async collectionExistsAt(baseUrl, relativePath) {
      const result = await this.propfind(baseUrl, relativePath + "/", "0");
      return result.status === 207 || result.status === 200;
    }
    /**
     * Creates EasyRead (or ZenReader/v1) below the account root. This must use
     * accountUrl, not rootUrl: rootUrl already ends with the layout folder.
     */
    async ensureRoot() {
      await this.ensureCollectionAt(this.accountUrl, this.namespaceCollection);
    }
    async ensureParent(relativePath) {
      const segments = relativePath.split("/");
      let path = "";
      for (let i = 0; i < segments.length - 1; i++) {
        if (segments[i].length === 0) {
          continue;
        }
        path = path.length === 0 ? segments[i] : path + "/" + segments[i];
        await this.ensureCollection(path);
      }
    }
    async putObject(relativePath, bytes, contentType, timeoutMs = _WebDavClient.LARGE_TIMEOUT_MS) {
      await this.ensureParent(relativePath);
      const result = await this.requestWithRetry(
        this.rootUrl,
        "PUT",
        relativePath,
        "",
        contentType,
        "",
        bytes,
        "",
        "",
        null,
        timeoutMs
      );
      if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
        throw new WebDavError("\u4E0A\u4F20\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
    }
    async putText(relativePath, text, contentType, timeoutMs = _WebDavClient.SMALL_TIMEOUT_MS) {
      await this.ensureParent(relativePath);
      const result = await this.requestWithRetry(
        this.rootUrl,
        "PUT",
        relativePath,
        "",
        contentType,
        text,
        null,
        "",
        "",
        null,
        timeoutMs
      );
      if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
        throw new WebDavError("\u4E0A\u4F20\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
    }
    /** Uploads a local file straight to WebDAV; used for large book files. */
    async putFile(relativePath, localPath, contentType, timeoutMs = _WebDavClient.LARGE_TIMEOUT_MS) {
      await this.ensureParent(relativePath);
      const result = await this.requestWithRetry(
        this.rootUrl,
        "PUT",
        relativePath,
        "",
        contentType,
        "",
        null,
        localPath,
        "",
        null,
        timeoutMs
      );
      if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
        throw new WebDavError("\u4E0A\u4F20\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
    }
    /**
     * PUT with optional If-Match / If-None-Match conditions.
     * Returns the full response on 200/201/204 (success) and on 412/409 (caller
     * distinguishes precondition failure from other conflicts). Any other non-2xx
     * status throws WebDavError.
     */
    async putConditional(relativePath, content, contentType, ifMatch = "", ifNoneMatch = "", timeoutMs = 0) {
      await this.ensureParent(relativePath);
      const extraHeaders = {};
      const matchValue = ifMatch.trim();
      const noneMatchValue = ifNoneMatch.trim();
      if (matchValue.length > 0) {
        extraHeaders["If-Match"] = matchValue;
      }
      if (noneMatchValue.length > 0) {
        extraHeaders["If-None-Match"] = noneMatchValue;
      }
      const effectiveTimeout = timeoutMs > 0 ? timeoutMs : typeof content === "string" ? _WebDavClient.SMALL_TIMEOUT_MS : _WebDavClient.LARGE_TIMEOUT_MS;
      let result;
      if (typeof content === "string") {
        result = await this.requestWithRetry(
          this.rootUrl,
          "PUT",
          relativePath,
          "",
          contentType,
          content,
          null,
          "",
          "",
          extraHeaders,
          effectiveTimeout
        );
      } else {
        result = await this.requestWithRetry(
          this.rootUrl,
          "PUT",
          relativePath,
          "",
          contentType,
          "",
          content,
          "",
          "",
          extraHeaders,
          effectiveTimeout
        );
      }
      if (result.status >= 200 && result.status < 300 || result.status === 412 || result.status === 409) {
        return result;
      }
      throw new WebDavError("\u4E0A\u4F20\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
    }
    async putTextIfMatch(relativePath, text, contentType, ifMatch = "", ifNoneMatch = "", timeoutMs = 0) {
      return this.putConditional(relativePath, text, contentType, ifMatch, ifNoneMatch, timeoutMs);
    }
    /**
     * Deletes one object below the layout root.
     *
     * Returns false when the object was already gone, so a caller that only
     * wants the file to disappear does not have to treat "not found" as an
     * error.
     */
    async deleteObject(relativePath) {
      const clean = relativePath.trim();
      if (!isDeletableObjectPath(clean)) {
        throw new WebDavError("\u62D2\u7EDD\u5220\u9664 objects/ \u4E4B\u5916\u7684\u8DEF\u5F84");
      }
      const result = await this.requestWithRetry(this.rootUrl, "DELETE", clean, "", "", "", null, "", "");
      if (result.status === 404) {
        return false;
      }
      if (result.status !== 200 && result.status !== 202 && result.status !== 204) {
        throw new WebDavError("\u5220\u9664\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
      return true;
    }
    /** Deletes one validated snapshot collection via `DELETE snapshots/<name>/`. */
    async deleteSnapshotCollection(name) {
      const valid = name.length > 0 && name === name.trim() && SNAPSHOT_NAME_PATTERN.test(name) && name.indexOf("/") < 0 && name.indexOf("\\") < 0 && name.indexOf("..") < 0 && !/\s/.test(name);
      if (!valid) {
        throw new WebDavError("\u62D2\u7EDD\u5220\u9664\u975E\u6CD5\u7684\u5FEB\u7167\u76EE\u5F55\u540D\uFF1A" + name);
      }
      const result = await this.requestWithRetry(
        this.rootUrl,
        "DELETE",
        "snapshots/" + name + "/",
        "",
        "",
        "",
        null,
        "",
        ""
      );
      if (result.status === 404) {
        return false;
      }
      if (result.status === 200 || result.status === 202 || result.status === 204) {
        return true;
      }
      throw new WebDavError("\u5220\u9664\u4E91\u7AEF\u5FEB\u7167\u76EE\u5F55\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
    }
    /**
     * Best-effort GC of superseded snapshot collections: every valid snapshot
     * folder except the ones named in `keepNames` is deleted. Never touches
     * objects/, and skips folders younger than `minAgeMs` (another device may be
     * publishing them right now) or whose age cannot be established.
     *
     * The age comes from the server's `getlastmodified`, not from the folder
     * name: other clients may name snapshot folders in local time (or with a
     * skewed clock), and such a name parses into a timestamp far ahead of the
     * real clock. A folder whose name only says "the future" must still be
     * deletable once the server says it is old.
     */
    async pruneSnapshots(keepNames, minAgeMs = SNAPSHOT_PRUNE_MIN_AGE_MS, now = Date.now()) {
      const keep = /* @__PURE__ */ new Map();
      for (let i = 0; i < keepNames.length; i++) {
        let value = keepNames[i].trim();
        while (value.endsWith("/")) {
          value = value.substring(0, value.length - 1);
        }
        if (value.length === 0) {
          continue;
        }
        const slash = value.lastIndexOf("/");
        const name = slash >= 0 ? value.substring(slash + 1) : value;
        if (SNAPSHOT_NAME_PATTERN.test(name)) {
          keep.set(name, true);
        }
      }
      let entries = [];
      try {
        entries = await this.snapshotFoldersWithDates();
      } catch (error) {
        return 0;
      }
      let deleted = 0;
      for (let i = 0; i < entries.length; i++) {
        const name = entries[i].name;
        if (keep.get(name) !== void 0) {
          continue;
        }
        const stamp = entries[i].modifiedAtMs > 0 ? entries[i].modifiedAtMs : SyncRules.dateFromSnapshot(name);
        if (stamp <= 0 || now - stamp < minAgeMs) {
          continue;
        }
        try {
          if (await this.deleteSnapshotCollection(name)) {
            deleted += 1;
          }
        } catch (error) {
        }
      }
      return deleted;
    }
    /** Lists the snapshot collections with the server's modification times. */
    async snapshotFoldersWithDates() {
      const result = await this.requestWithRetry(
        this.rootUrl,
        "PROPFIND",
        "snapshots/",
        "1",
        "application/xml; charset=utf-8",
        PROPFIND_LIST_BODY,
        null,
        "",
        ""
      );
      if (result.status === 404) {
        return [];
      }
      if (result.status !== 207 && result.status !== 200) {
        throw new WebDavError("\u65E0\u6CD5\u8BFB\u53D6\u4E91\u7AEF\u5FEB\u7167\u76EE\u5F55\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
      const entries = [];
      const parsed = parsePropfindEntryInfos(utf8Decode(result.bytes));
      for (let i = 0; i < parsed.length; i++) {
        const entry = parsed[i];
        if (!entry.isFolder || !SNAPSHOT_NAME_PATTERN.test(entry.name)) {
          continue;
        }
        entries.push(entry);
      }
      return entries;
    }
    async createSnapshot(name, content) {
      const path = "snapshots/" + name + "/readerzen.json";
      await this.ensureParent(path);
      const contentType = "application/json; charset=utf-8";
      let result;
      if (typeof content === "string") {
        result = await this.requestWithRetry(this.rootUrl, "PUT", path, "", contentType, content, null, "", "");
      } else {
        result = await this.requestWithRetry(this.rootUrl, "PUT", path, "", contentType, "", content, "", "");
      }
      if (result.status === 200 || result.status === 201 || result.status === 204) {
        return true;
      }
      if (result.status === 409 || result.status === 412) {
        return false;
      }
      throw new WebDavError("\u5199\u5165\u4E91\u7AEF\u5FEB\u7167\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
    }
    async rootManifestResource(timeoutMs = _WebDavClient.SMALL_TIMEOUT_MS) {
      const result = await this.requestWithRetry(
        this.rootUrl,
        "GET",
        "manifest.json",
        "",
        "",
        "",
        null,
        "",
        "",
        null,
        timeoutMs
      );
      const resource = new RootManifestResource();
      resource.status = result.status;
      resource.etag = _WebDavClient.etagOf(result);
      if (result.status === 404) {
        resource.node = null;
        return resource;
      }
      if (result.status < 200 || result.status >= 300) {
        throw new WebDavError("\u8BFB\u53D6\u4E91\u7AEF\u6E05\u5355\u5931\u8D25\uFF08HTTP " + result.status + "\uFF09", result.status);
      }
      let text = "";
      try {
        text = utf8Decode(result.bytes);
      } catch (error) {
        throw new WebDavError("\u4E91\u7AEF manifest.json \u7F16\u7801\u65E0\u6548", result.status);
      }
      resource.node = _WebDavClient.parseObjectStrict(text, "\u4E91\u7AEF manifest.json");
      return resource;
    }
    async rootManifest() {
      const resource = await this.rootManifestResource();
      return resource.node;
    }
    static parseObjectStrict(text, label) {
      _WebDavClient.assertCompleteObjectText(text, label);
      let node;
      try {
        node = JsonCodec.parse(text);
      } catch (error) {
        throw new WebDavError(label + "\u89E3\u6790\u5931\u8D25\uFF1A" + _WebDavClient.errorText(error));
      }
      if (node === null || node.kind !== 0 /* OBJECT */) {
        throw new WebDavError(label + "\u4E0D\u662F JSON \u5BF9\u8C61");
      }
      return node;
    }
    static parseSnapshotStrict(text) {
      let node;
      try {
        node = _WebDavClient.parseObjectStrict(text, "\u4E91\u7AEF\u5FEB\u7167");
      } catch (error) {
        throw new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u6821\u9A8C\u5931\u8D25\uFF1A" + _WebDavClient.errorText(error));
      }
      const files = node.get("files");
      if (files === null || files.kind !== 1 /* ARRAY */) {
        throw new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u6821\u9A8C\u5931\u8D25\uFF1A\u7F3A\u5C11\u6709\u6548\u7684 files \u6570\u7EC4");
      }
      return node;
    }
    /**
     * Lexical envelope check (balanced {}, [], closed strings, no trailing text)
     * so truncated JSON is rejected even before JsonCodec.parse runs.
     */
    static assertCompleteObjectText(text, label) {
      let inString = false;
      let escaped = false;
      const stack = [];
      let started = false;
      for (let i = 0; i < text.length; i++) {
        const ch = text.charAt(i);
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }
        if (ch === '"') {
          inString = true;
          continue;
        }
        if (ch === "{") {
          stack.push("}");
          started = true;
          continue;
        }
        if (ch === "[") {
          stack.push("]");
          started = true;
          continue;
        }
        if (ch === "}" || ch === "]") {
          if (stack.length === 0 || stack[stack.length - 1] !== ch) {
            throw new WebDavError(label + "\u62EC\u53F7\u4E0D\u5339\u914D\u6216\u5DF2\u622A\u65AD");
          }
          stack.pop();
          if (stack.length === 0) {
            if (text.substring(i + 1).trim().length > 0) {
              throw new WebDavError(label + "\u672B\u5C3E\u5B58\u5728\u591A\u4F59\u5185\u5BB9");
            }
            return;
          }
        }
      }
      if (!started || inString || stack.length > 0) {
        throw new WebDavError(label + "\u5185\u5BB9\u4E3A\u7A7A\u6216\u672A\u95ED\u5408\uFF08\u53EF\u80FD\u5DF2\u622A\u65AD\uFF09");
      }
      throw new WebDavError(label + "\u5FC5\u987B\u662F JSON \u5BF9\u8C61");
    }
    static computeSnapshotDigest(node) {
      const payload = node.copy();
      payload.remove("createdAt");
      const canonical = JsonCodec.canonical(payload);
      const digest = new SnapshotDigest();
      digest.canonical = canonical;
      digest.size = utf8Encode(canonical).length;
      digest.sha256 = sha256Text(canonical);
      return digest;
    }
    /** Verifies structure (object + files array) and canonical dataSha256/dataSize when supplied. */
    static verifySnapshotPayload(node, dataSha256, dataSize) {
      if (node === null || node.kind !== 0 /* OBJECT */) {
        throw new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u6821\u9A8C\u5931\u8D25\uFF1A\u6B63\u6587\u4E0D\u662F JSON \u5BF9\u8C61");
      }
      const files = node.get("files");
      if (files === null || files.kind !== 1 /* ARRAY */) {
        throw new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u6821\u9A8C\u5931\u8D25\uFF1A\u7F3A\u5C11\u6709\u6548\u7684 files \u6570\u7EC4");
      }
      const expectedSha = dataSha256.trim().toLowerCase();
      const expectedSize = Math.trunc(dataSize);
      if (expectedSha.length === 0 && expectedSize === 0) {
        return;
      }
      const digest = _WebDavClient.computeSnapshotDigest(node);
      if (expectedSha.length > 0 && digest.sha256.toLowerCase() !== expectedSha) {
        throw new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u6821\u9A8C\u5931\u8D25\uFF1AdataSha256 \u4E0D\u5339\u914D");
      }
      if (expectedSize !== 0 && digest.size !== expectedSize) {
        throw new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u6821\u9A8C\u5931\u8D25\uFF1AdataSize \u4E0D\u5339\u914D");
      }
    }
    /** Reads a snapshot JSON body by relative path: 404 → null, invalid/truncated → WebDavError. */
    async readSnapshotBody(dataPath, verifySha = "", verifySize = 0) {
      const text = await this.getText(dataPath);
      if (text === null) {
        return null;
      }
      const node = _WebDavClient.parseSnapshotStrict(text);
      _WebDavClient.verifySnapshotPayload(node, verifySha, verifySize);
      return node;
    }
    /**
     * Reads the newest snapshot, or null when the selected remote folder has no
     * sync data yet.
     *
     * Priority:
     * 1. Root manifest `dataPath` (verified against dataSha256/dataSize when the
     *    manifest supplies them). Hash/size mismatch or corrupt/truncated JSON
     *    throws WebDavError and NEVER falls back to another snapshot. A root
     *    manifest without a `dataPath` is an error as well: only a 404 on the
     *    root manifest or on the body its `dataPath` names may fall back.
     * 2. Every snapshot folder of the directory listing, newest folder
     *    timestamp first: each candidate uses its own `manifest.json` checksums
     *    when present (else legacy strict parse), and the candidate with the
     *    largest body `createdAt` wins (folder timestamp when body `createdAt`
     *    is missing/0; ties broken by larger name).
     */
    async latestSnapshotOrNull() {
      await this.ensureRoot();
      const resource = await this.rootManifestResource();
      let preferredName = "";
      let preferredPath = "";
      let expectedSha = "";
      let expectedSize = 0;
      if (resource.node !== null) {
        const manifest = resource.node;
        preferredPath = SyncRules.str(manifest, "dataPath", "").trim();
        const snapshotRootNode = manifest.get("snapshotRoot");
        if (snapshotRootNode !== null) {
          let root = snapshotRootNode.asString().trim();
          while (root.endsWith("/")) {
            root = root.substring(0, root.length - 1);
          }
          if (root.length > 0) {
            const slash = root.lastIndexOf("/");
            preferredName = slash >= 0 ? root.substring(slash + 1) : root;
          }
        }
        if (preferredName.length === 0 && preferredPath.length > 0) {
          let dir = preferredPath;
          const fileSlash = dir.lastIndexOf("/");
          if (fileSlash >= 0) {
            dir = dir.substring(0, fileSlash);
          }
          const dirSlash = dir.lastIndexOf("/");
          preferredName = dirSlash >= 0 ? dir.substring(dirSlash + 1) : dir;
        }
        expectedSha = SyncRules.str(manifest, "dataSha256", "");
        const sizeNode = manifest.get("dataSize");
        expectedSize = sizeNode !== null ? Math.trunc(sizeNode.asNumber(0)) : 0;
        if (preferredPath.length === 0) {
          throw new WebDavError("\u4E91\u7AEF\u6E05\u5355\u7F3A\u5C11 dataPath\uFF0C\u65E0\u6CD5\u8BFB\u53D6\u4E91\u7AEF\u5FEB\u7167");
        }
      }
      if (preferredPath.length > 0) {
        if (preferredPath.indexOf("..") >= 0) {
          throw new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u6821\u9A8C\u5931\u8D25\uFF1AdataPath \u5305\u542B\u975E\u6CD5\u8DEF\u5F84\u6BB5");
        }
        const text = await this.getText(preferredPath);
        if (text !== null) {
          const node = _WebDavClient.parseSnapshotStrict(text);
          _WebDavClient.verifySnapshotPayload(node, expectedSha, expectedSize);
          const info = new SnapshotInfo();
          info.name = preferredName;
          info.bytes = utf8Encode(text);
          info.node = node;
          return info;
        }
      }
      const names = await this.snapshotNames();
      if (names.length === 0) {
        return null;
      }
      const candidates = names.slice();
      candidates.sort((a, b) => {
        const left = SyncRules.dateFromSnapshot(a);
        const right = SyncRules.dateFromSnapshot(b);
        if (left !== right) {
          return right - left;
        }
        return a < b ? 1 : a > b ? -1 : 0;
      });
      let bestInfo = null;
      let bestTime = -1;
      let bestName = "";
      let lastError = null;
      for (let i = 0; i < candidates.length; i++) {
        const name = candidates[i];
        const defaultBodyPath = "snapshots/" + name + "/readerzen.json";
        let bodyPath = defaultBodyPath;
        let sha = "";
        let size = 0;
        let snapshotManifestText = null;
        try {
          snapshotManifestText = await this.getText("snapshots/" + name + "/manifest.json");
        } catch (error) {
          lastError = error instanceof WebDavError ? error : new WebDavError(_WebDavClient.errorText(error));
          continue;
        }
        if (snapshotManifestText !== null) {
          let snapshotManifest;
          try {
            snapshotManifest = _WebDavClient.parseObjectStrict(snapshotManifestText, "\u4E91\u7AEF\u5FEB\u7167\u6E05\u5355");
          } catch (error) {
            lastError = error instanceof WebDavError ? error : new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u6E05\u5355\u6821\u9A8C\u5931\u8D25");
            continue;
          }
          const candidatePath = SyncRules.str(snapshotManifest, "dataPath", "").trim();
          if (candidatePath.length > 0 && candidatePath.indexOf("..") < 0) {
            bodyPath = candidatePath;
          }
          sha = SyncRules.str(snapshotManifest, "dataSha256", "");
          const sizeNode = snapshotManifest.get("dataSize");
          size = sizeNode !== null ? Math.trunc(sizeNode.asNumber(0)) : 0;
        }
        let bodyText = null;
        try {
          bodyText = await this.getText(bodyPath);
        } catch (error) {
          lastError = error instanceof WebDavError ? error : new WebDavError(_WebDavClient.errorText(error));
          continue;
        }
        if (bodyText === null) {
          continue;
        }
        let node;
        try {
          node = _WebDavClient.parseSnapshotStrict(bodyText);
          _WebDavClient.verifySnapshotPayload(node, sha, size);
        } catch (error) {
          lastError = error instanceof WebDavError ? error : new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u6821\u9A8C\u5931\u8D25\uFF1A" + _WebDavClient.errorText(error));
          continue;
        }
        const createdNode = node.get("createdAt");
        const bodyCreated = createdNode !== null ? Math.trunc(createdNode.asNumber(0)) : 0;
        const sortTime = bodyCreated > 0 ? bodyCreated : SyncRules.dateFromSnapshot(name);
        if (bestInfo === null || sortTime > bestTime || sortTime === bestTime && name > bestName) {
          const info = new SnapshotInfo();
          info.name = name;
          info.bytes = utf8Encode(bodyText);
          info.node = node;
          bestInfo = info;
          bestTime = sortTime;
          bestName = name;
        }
      }
      if (bestInfo !== null) {
        return bestInfo;
      }
      if (lastError !== null) {
        throw lastError;
      }
      throw new WebDavError("\u65E0\u6CD5\u8BFB\u53D6\u6700\u65B0\u7684\u4E91\u7AEF\u5FEB\u7167");
    }
    async latestSnapshot() {
      const info = await this.latestSnapshotOrNull();
      if (info === null) {
        throw new WebDavError("\u4E91\u7AEF\u8FD8\u6CA1\u6709\u540C\u6B65\u5FEB\u7167\uFF0C\u8BF7\u5148\u4E0A\u4F20\u4E00\u6B21");
      }
      return info;
    }
    /** Reads one historical snapshot by its folder name, or null when absent. */
    async snapshotNode(name) {
      if (name.length === 0 || name !== name.trim() || name.indexOf("/") >= 0 || name.indexOf("..") >= 0) {
        throw new WebDavError("\u5FEB\u7167\u540D\u79F0\u65E0\u6548");
      }
      const text = await this.getText("snapshots/" + name + "/readerzen.json");
      if (text === null) {
        return null;
      }
      return _WebDavClient.parseObjectStrict(text, "\u4E91\u7AEF\u5FEB\u7167");
    }
    async testConnection() {
      await this.ensureRoot();
      return (await this.snapshotNames()).length;
    }
    static errorText(error) {
      if (error instanceof Error) {
        return error.message;
      }
      return String(error);
    }
  };
  __publicField(_WebDavClient, "SMALL_TIMEOUT_MS", 3e4);
  __publicField(_WebDavClient, "LARGE_TIMEOUT_MS", 12e4);
  var WebDavClient = _WebDavClient;

  // packages/core/src/main/ets/sync/DeletionRule.ts
  function deletionPath(entry) {
    const raw = entry.get("extraJSON");
    if (raw === null) {
      return "";
    }
    let extra = null;
    if (raw.kind === 2 /* STRING */) {
      try {
        extra = JsonCodec.parse(raw.stringValue);
      } catch (error) {
        return "";
      }
    } else if (raw.kind === 0 /* OBJECT */) {
      extra = raw;
    }
    if (extra === null) {
      return "";
    }
    const webdav = extra.get("webdav");
    if (webdav === null) {
      return "";
    }
    const pathNode = webdav.get("path");
    if (pathNode === null) {
      return "";
    }
    const path = pathNode.asString().trim();
    if (!isDeletableObjectPath(path)) {
      return "";
    }
    return path;
  }
  function extraOf(entry) {
    const raw = entry.get("extraJSON");
    if (raw === null) {
      return null;
    }
    if (raw.kind === 2 /* STRING */) {
      try {
        return JsonCodec.parse(raw.stringValue);
      } catch (error) {
        return null;
      }
    }
    if (raw.kind === 0 /* OBJECT */) {
      return raw;
    }
    return null;
  }
  function deletionSha(entry) {
    const extra = extraOf(entry);
    if (extra === null) {
      return "";
    }
    const webdav = extra.get("webdav");
    if (webdav === null) {
      return "";
    }
    const shaNode = webdav.get("sha256");
    if (shaNode === null) {
      return "";
    }
    const sha = shaNode.asString("").trim().toLowerCase();
    if (sha.length === 0) {
      return "";
    }
    if (sha.indexOf("/") >= 0 || sha.indexOf("\\") >= 0 || sha.indexOf(".") >= 0) {
      return "";
    }
    for (let i = 0; i < sha.length; i++) {
      const code = sha.charCodeAt(i);
      if (code < 32 || code === 127) {
        return "";
      }
    }
    return sha;
  }
  function fileTypeOf(entry) {
    const node = entry.get("fileType");
    if (node === null) {
      return "";
    }
    const value = node.asString("").trim().toLowerCase();
    return value.startsWith(".") ? value.substring(1) : value;
  }
  function deletionShaPath(entry) {
    const sha = deletionSha(entry);
    if (sha.length === 0) {
      return "";
    }
    const fileType = fileTypeOf(entry);
    if (fileType.length === 0) {
      return "";
    }
    const path = "objects/books/" + sha + "." + fileType;
    return isDeletableObjectPath(path) ? path : "";
  }
  function blobStem(path) {
    const slash = path.lastIndexOf("/");
    const name = slash >= 0 ? path.substring(slash + 1) : path;
    const dot = name.lastIndexOf(".");
    return dot > 0 ? name.substring(0, dot) : name;
  }
  function blobExtension(path) {
    const slash = path.lastIndexOf("/");
    const name = slash >= 0 ? path.substring(slash + 1) : path;
    const dot = name.lastIndexOf(".");
    return dot > 0 && dot < name.length - 1 ? name.substring(dot + 1).toLowerCase() : "";
  }
  function collectLiveReferences(files, manifestRemotePaths) {
    const paths = /* @__PURE__ */ new Map();
    const shas = /* @__PURE__ */ new Map();
    let unattributable = false;
    for (let i = 0; i < files.length; i++) {
      if (isRemoved(files[i])) {
        continue;
      }
      const path = deletionPath(files[i]);
      const sha = deletionSha(files[i]);
      if (path.length === 0 && sha.length === 0) {
        unattributable = true;
        continue;
      }
      if (path.length > 0) {
        paths.set(path.toLowerCase(), true);
      }
      if (sha.length > 0) {
        const fileType = fileTypeOf(files[i]);
        const known = shas.get(sha);
        if (known === void 0) {
          shas.set(sha, fileType);
        } else if (known !== fileType) {
          shas.set(sha, "");
        }
        const derived = deletionShaPath(files[i]);
        if (derived.length > 0) {
          paths.set(derived.toLowerCase(), true);
        }
      }
    }
    if (manifestRemotePaths !== null) {
      for (let i = 0; i < manifestRemotePaths.length; i++) {
        const path = manifestRemotePaths[i].trim();
        if (path.length > 0) {
          paths.set(path.toLowerCase(), true);
        }
      }
    }
    return { paths, shas, unattributable };
  }
  function isLivePath(live, path) {
    if (live.paths.get(path.toLowerCase()) !== void 0) {
      return true;
    }
    const fileType = live.shas.get(blobStem(path).toLowerCase());
    if (fileType === void 0) {
      return false;
    }
    if (fileType.length === 0) {
      return true;
    }
    return fileType === blobExtension(path);
  }
  function objectIDOf(entry) {
    const node = entry.get("objectID");
    return node === null ? "" : node.asString("").trim();
  }
  function isRemoved(entry) {
    const node = entry.get("isRemove");
    if (node === null) {
      return false;
    }
    return node.asNumber(0) !== 0;
  }
  function resolveDeletions(files, deleteObjectID) {
    const deletedPaths = [];
    const keptPaths = [];
    if (deleteObjectID.length === 0) {
      return { deletedPaths, keptPaths };
    }
    const seen = [];
    for (let i = 0; i < files.length; i++) {
      if (objectIDOf(files[i]) !== deleteObjectID) {
        continue;
      }
      const path = deletionPath(files[i]);
      if (path.length === 0 || seen.indexOf(path) >= 0) {
        continue;
      }
      seen.push(path);
      let stillReferenced = false;
      for (let j = 0; j < files.length; j++) {
        if (objectIDOf(files[j]) === deleteObjectID) {
          continue;
        }
        if (isRemoved(files[j])) {
          continue;
        }
        if (deletionPath(files[j]) === path) {
          stillReferenced = true;
          break;
        }
      }
      if (stillReferenced) {
        keptPaths.push(path);
      } else {
        deletedPaths.push(path);
      }
    }
    return { deletedPaths, keptPaths };
  }
  function orphanBlobPaths(files) {
    const live = collectLiveReferences(files, null);
    const result = [];
    const seen = /* @__PURE__ */ new Map();
    for (let i = 0; i < files.length; i++) {
      if (!isRemoved(files[i])) {
        continue;
      }
      const path = deletionPath(files[i]);
      if (path.length === 0) {
        continue;
      }
      const key = path.toLowerCase();
      if (isLivePath(live, path) || seen.get(key) !== void 0) {
        continue;
      }
      seen.set(key, true);
      result.push(path);
    }
    return result;
  }
  function staleUnreferencedObjectPaths(entries, files, nowMs, minAgeMs, manifestRemotePaths = null) {
    const result = [];
    if (!isFinite(nowMs) || !isFinite(minAgeMs) || minAgeMs < 0) {
      return result;
    }
    const live = collectLiveReferences(files, manifestRemotePaths);
    if (live.unattributable) {
      return result;
    }
    const seen = /* @__PURE__ */ new Map();
    for (let i = 0; i < entries.length; i++) {
      const item = entries[i];
      if (item.isFolder === true) {
        continue;
      }
      const name = item.name;
      if (name.length === 0 || name.indexOf("/") >= 0 || name.indexOf("\\") >= 0) {
        continue;
      }
      const path = "objects/books/" + name;
      if (!isDeletableObjectPath(path)) {
        continue;
      }
      const key = path.toLowerCase();
      if (isLivePath(live, path) || seen.get(key) !== void 0) {
        continue;
      }
      const modifiedAt = item.modifiedAtMs;
      if (!isFinite(modifiedAt) || modifiedAt <= 0 || nowMs - modifiedAt < minAgeMs) {
        continue;
      }
      seen.set(key, true);
      result.push(path);
    }
    return result;
  }

  // packages/core/src/main/ets/sync/TombstoneRule.ts
  function isObject(entry) {
    return entry !== null && entry !== void 0 && entry.kind === 0 /* OBJECT */;
  }
  function strField(node, key, fallback) {
    const value = node.get(key);
    return value !== null ? value.asString(fallback) : fallback;
  }
  function intField(node, key, fallback) {
    const value = node.get(key);
    return value !== null ? Math.trunc(value.asNumber(fallback)) : fallback;
  }
  function entityName(entry) {
    return strField(entry, "entity", "file").trim().toLowerCase();
  }
  function preferDeletedAt(previous, candidate) {
    if (previous === void 0) {
      return true;
    }
    return candidate > 0 && (previous <= 0 || candidate < previous);
  }
  function collectTombstones(tombstones) {
    const result = /* @__PURE__ */ new Map();
    for (let i = 0; i < tombstones.length; i++) {
      const entry = tombstones[i];
      if (!isObject(entry) || entityName(entry) !== "file") {
        continue;
      }
      const objectID = strField(entry, "objectID", "").trim();
      if (objectID.length === 0) {
        continue;
      }
      const deletedAt = intField(entry, "deletedAt", 0);
      if (preferDeletedAt(result.get(objectID), deletedAt)) {
        result.set(objectID, deletedAt);
      }
    }
    return result;
  }
  function collectTombstonesFromRoot(root) {
    const node = root.get("tombstones");
    const list = node !== null && node.kind === 1 /* ARRAY */ ? node.arrayValue : [];
    return collectTombstones(list);
  }
  function isTombstoned(ids, objectID, entryUpdatedAt2) {
    const key = objectID.trim();
    if (key.length === 0) {
      return false;
    }
    const deletedAt = ids.get(key);
    if (deletedAt === void 0) {
      return false;
    }
    return deletedAt <= 0 || Math.trunc(entryUpdatedAt2) <= deletedAt;
  }
  function canonicalKey(entry) {
    try {
      return JsonCodec.canonical(entry);
    } catch (error) {
      return null;
    }
  }
  function mergeTombstones(lists) {
    var _a;
    const order = [];
    const chosen = /* @__PURE__ */ new Map();
    const passthrough = [];
    const passthroughSeen = /* @__PURE__ */ new Map();
    for (let i = 0; i < lists.length; i++) {
      const list = lists[i];
      for (let j = 0; j < list.length; j++) {
        const entry = list[j];
        if (!isObject(entry)) {
          continue;
        }
        if (entityName(entry) !== "file") {
          const key = canonicalKey(entry);
          if (key === null) {
            passthrough.push(entry);
            continue;
          }
          if (passthroughSeen.get(key) === void 0) {
            passthroughSeen.set(key, true);
            passthrough.push(entry);
          }
          continue;
        }
        const objectID = strField(entry, "objectID", "").trim();
        if (objectID.length === 0) {
          continue;
        }
        const deletedAt = intField(entry, "deletedAt", 0);
        if (!chosen.has(objectID)) {
          chosen.set(objectID, deletedAt);
          order.push(objectID);
        } else if (preferDeletedAt(chosen.get(objectID), deletedAt)) {
          chosen.set(objectID, deletedAt);
        }
      }
    }
    const merged = [];
    for (let i = 0; i < order.length; i++) {
      const objectID = order[i];
      const node = JsonNode.object();
      node.set("entity", JsonNode.string("file"));
      node.set("objectID", JsonNode.string(objectID));
      node.set("deletedAt", JsonNode.number((_a = chosen.get(objectID)) != null ? _a : 0));
      merged.push(node);
    }
    for (let i = 0; i < passthrough.length; i++) {
      merged.push(passthrough[i]);
    }
    return merged;
  }
  function appendTombstone(list, objectID, deletedAt) {
    const result = list.slice();
    const id = objectID.trim();
    if (id.length === 0) {
      return result;
    }
    for (let i = 0; i < result.length; i++) {
      const entry = result[i];
      if (!isObject(entry)) {
        continue;
      }
      if (entityName(entry) === "file" && strField(entry, "objectID", "").trim() === id) {
        return result;
      }
    }
    const node = JsonNode.object();
    node.set("entity", JsonNode.string("file"));
    node.set("objectID", JsonNode.string(id));
    node.set("deletedAt", JsonNode.number(Math.trunc(deletedAt)));
    result.push(node);
    return result;
  }

  // packages/core/src/main/ets/sync/SyncMatchIndex.ts
  var GRAM_SIZES = [1, 2, 3, 4];
  var IndexEntry2 = class {
    constructor() {
      __publicField(this, "index", -1);
      __publicField(this, "format", "");
      __publicField(this, "normTitle", "");
      __publicField(this, "normAuthor", "");
      __publicField(this, "fileSizeNode", null);
      __publicField(this, "objectID", "");
    }
  };
  var ScoredEntry = class {
    constructor() {
      __publicField(this, "index", -1);
      __publicField(this, "score", 0);
      __publicField(this, "updatedAt", 0);
      __publicField(this, "removed", false);
    }
  };
  function nameScoreOf(normLocal, normRemote) {
    if (normRemote.length === 0) {
      return 0;
    }
    if (normLocal === normRemote) {
      return 60;
    }
    if (normRemote.length >= 4 && (normLocal.indexOf(normRemote) === 0 || normRemote.indexOf(normLocal) === 0)) {
      return 45;
    }
    if (normRemote.length >= 4 && (normLocal.indexOf(normRemote) >= 0 || normRemote.indexOf(normLocal) >= 0)) {
      return 35;
    }
    return 0;
  }
  function authorMatchesOf(normLocal, normRemote) {
    if (normLocal.length === 0 || normRemote.length === 0) {
      return false;
    }
    return normLocal.indexOf(normRemote) >= 0 || normRemote.indexOf(normLocal) >= 0;
  }
  var SyncMatchIndex = class {
    constructor(files) {
      __publicField(this, "files", []);
      __publicField(this, "entries", []);
      __publicField(this, "byObjectID", /* @__PURE__ */ new Map());
      __publicField(this, "byTitle", /* @__PURE__ */ new Map());
      __publicField(this, "byGram", /* @__PURE__ */ new Map());
      this.files = files;
      for (let index = 0; index < files.length; index++) {
        const entry = files[index];
        const record = new IndexEntry2();
        record.index = index;
        record.format = BookFormats.fromExtension(SyncRules.str(entry, "fileType", "")).toLowerCase();
        record.normTitle = SyncRules.normalizeName(SyncRules.str(entry, "displayName", ""));
        record.normAuthor = SyncRules.normalizeName(SyncRules.str(entry, "author", ""));
        record.fileSizeNode = entry.get("fileSize");
        record.objectID = SyncRules.str(entry, "objectID", "").trim();
        this.entries.push(record);
        if (record.objectID.length > 0) {
          const ids = this.byObjectID.get(record.objectID);
          if (ids === void 0) {
            this.byObjectID.set(record.objectID, [index]);
          } else {
            ids.push(index);
          }
        }
        const title = record.normTitle;
        if (title.length > 0) {
          const bucket = this.byTitle.get(title);
          if (bucket === void 0) {
            this.byTitle.set(title, [index]);
          } else {
            bucket.push(index);
          }
          for (let g = 0; g < GRAM_SIZES.length; g++) {
            const size = GRAM_SIZES[g];
            if (title.length < size) {
              continue;
            }
            for (let i = 0; i + size <= title.length; i++) {
              const key = size + " " + title.substring(i, i + size);
              const grams = this.byGram.get(key);
              if (grams === void 0) {
                this.byGram.set(key, [index]);
              } else {
                grams.push(index);
              }
            }
          }
        }
      }
    }
    /**
     * The index of the cloud entry this book matches, or -1.
     *
     * Same rules as `SyncRules.matchIndex`: the format has to match, the name
     * score has to be above zero unless the objectID matches exactly, the size
     * only breaks ties, and among equally scored entries the live one with the
     * newest `updatedAt` wins.
     */
    match(book, localBytes) {
      const format = book.format.toLowerCase();
      const bookObjectID = book.objectID.trim();
      const normLocalTitle = SyncRules.normalizeName(book.title);
      const normLocalAuthor = SyncRules.normalizeName(book.author);
      const candidates = /* @__PURE__ */ new Map();
      this.collect(this.byTitle.get(normLocalTitle), candidates);
      this.collect(this.byObjectID.get(bookObjectID), candidates);
      if (normLocalTitle.length > 0) {
        if (normLocalTitle.length >= 4) {
          for (let i = 0; i + 4 <= normLocalTitle.length; i++) {
            this.collect(this.byGram.get("4 " + normLocalTitle.substring(i, i + 4)), candidates);
          }
        } else {
          this.collect(this.byGram.get(normLocalTitle.length + " " + normLocalTitle), candidates);
        }
      }
      const order = [];
      candidates.forEach((value, key) => {
        order.push(key);
      });
      order.sort((a, b) => a - b);
      const scored = [];
      let bestScore = 0;
      for (let i = 0; i < order.length; i++) {
        const record = this.entries[order[i]];
        if (record.format !== format) {
          continue;
        }
        const score = nameScoreOf(normLocalTitle, record.normTitle);
        const idMatches = bookObjectID.length > 0 && record.objectID === bookObjectID;
        if (score <= 0 && !idMatches) {
          continue;
        }
        let total = 10 + score;
        if (SyncRules.remoteSizeMatchesNode(record.fileSizeNode, localBytes)) {
          total += 25;
        }
        if (idMatches) {
          total += 100;
        }
        if (authorMatchesOf(normLocalAuthor, record.normAuthor)) {
          total += 8;
        }
        const entry = this.files[record.index];
        const candidate = new ScoredEntry();
        candidate.index = record.index;
        candidate.score = total;
        candidate.updatedAt = SyncRules.int(entry, "updatedAt", 0);
        candidate.removed = SyncRules.int(entry, "isRemove", 0) !== 0;
        scored.push(candidate);
        if (total > bestScore) {
          bestScore = total;
        }
      }
      if (scored.length === 0 || bestScore < 30) {
        return -1;
      }
      let liveBest = -1;
      let liveUpdatedAt = 0;
      let anyBest = -1;
      let anyUpdatedAt = 0;
      for (let i = 0; i < scored.length; i++) {
        const candidate = scored[i];
        if (candidate.score !== bestScore) {
          continue;
        }
        if (anyBest < 0 || candidate.updatedAt > anyUpdatedAt) {
          anyBest = candidate.index;
          anyUpdatedAt = candidate.updatedAt;
        }
        if (!candidate.removed && (liveBest < 0 || candidate.updatedAt > liveUpdatedAt)) {
          liveBest = candidate.index;
          liveUpdatedAt = candidate.updatedAt;
        }
      }
      return liveBest >= 0 ? liveBest : anyBest;
    }
    collect(list, into) {
      if (list === void 0) {
        return;
      }
      for (let i = 0; i < list.length; i++) {
        into.set(list[i], true);
      }
    }
  };

  // packages/core/src/main/ets/sync/SyncRebase.ts
  function textField(entry, key) {
    const value = entry.get(key);
    if (value === null) {
      return "";
    }
    if (value.kind === 2 /* STRING */) {
      return value.stringValue;
    }
    if (value.kind === 3 /* NUMBER */) {
      return String(value.numberValue);
    }
    return "";
  }
  function objectIdOf(entry) {
    return textField(entry, "objectID").trim();
  }
  function isExplicitlyRemoved(entry) {
    return SyncRules.int(entry, "isRemove", 0) !== 0;
  }
  function entryUpdatedAt(entry) {
    const updatedAt = SyncRules.int(entry, "updatedAt", 0);
    if (updatedAt > 0) {
      return updatedAt;
    }
    return SyncRules.int(entry, "progressUpdatedAt", 0);
  }
  function canonicalOf(entry) {
    return JsonCodec.canonical(entry);
  }
  var CanonicalSignatureCache = class {
    constructor() {
      __publicField(this, "signatures", /* @__PURE__ */ new Map());
    }
    of(entry) {
      const known = this.signatures.get(entry);
      if (known !== void 0) {
        return known;
      }
      const signature = canonicalOf(entry);
      this.signatures.set(entry, signature);
      return signature;
    }
  };
  function entryIdentityKey(entry) {
    if (entry === null || entry.kind !== 0 /* OBJECT */) {
      return "";
    }
    const objectID = objectIdOf(entry);
    if (objectID.length > 0) {
      return "id:" + objectID.toLowerCase();
    }
    const path = SyncRules.webdavPath(entry);
    if (path.length > 0) {
      return "path:" + path;
    }
    const sha = SyncRules.webdavSha(entry);
    if (sha.length > 0) {
      return "sha:" + sha.toLowerCase() + ":" + textField(entry, "fileType").toLowerCase();
    }
    const display = SyncRules.normalizeName(textField(entry, "displayName"));
    if (display.length === 0) {
      return "";
    }
    return "name:" + display + "|" + textField(entry, "fileType").toLowerCase() + "|" + textField(entry, "fileSize");
  }
  var KeyedEntries = class {
    constructor(signatures) {
      __publicField(this, "keys", []);
      __publicField(this, "byKey", /* @__PURE__ */ new Map());
      __publicField(this, "canonByKey", /* @__PURE__ */ new Map());
      __publicField(this, "keyless", []);
      __publicField(this, "signatures");
      this.signatures = signatures;
    }
    add(entry) {
      if (entry === null || entry.kind !== 0 /* OBJECT */) {
        return;
      }
      const key = entryIdentityKey(entry);
      if (key.length === 0) {
        this.keyless.push(entry);
        return;
      }
      const existing = this.byKey.get(key);
      if (existing === void 0) {
        this.keys.push(key);
        this.byKey.set(key, entry);
        this.canonByKey.set(key, this.signatures.of(entry));
        return;
      }
      const existingRemoved = isExplicitlyRemoved(existing);
      const candidateRemoved = isExplicitlyRemoved(entry);
      if (existingRemoved && !candidateRemoved || existingRemoved === candidateRemoved && entryUpdatedAt(entry) >= entryUpdatedAt(existing)) {
        this.byKey.set(key, entry);
        this.canonByKey.set(key, this.signatures.of(entry));
      }
    }
    get(key) {
      const value = this.byKey.get(key);
      return value !== void 0 ? value : null;
    }
    canonical(key) {
      const value = this.canonByKey.get(key);
      return value !== void 0 ? value : "";
    }
  };
  function tombstonesArray(root) {
    if (root === null || root.kind !== 0 /* OBJECT */) {
      return [];
    }
    const node = root.get("tombstones");
    if (node === null || node.kind !== 1 /* ARRAY */) {
      return [];
    }
    const list = [];
    for (let i = 0; i < node.arrayValue.length; i++) {
      list.push(node.arrayValue[i]);
    }
    return list;
  }
  function snapshotTombstoneList(root) {
    return tombstonesArray(root);
  }
  function mergeSnapshotTombstones(baseList, localList, remoteList) {
    return mergeTombstones([baseList, localList, remoteList]);
  }
  function isTombstonedLive(entry, tombstoneIds) {
    if (tombstoneIds === null || isExplicitlyRemoved(entry)) {
      return false;
    }
    return isTombstoned(tombstoneIds, objectIdOf(entry), entryUpdatedAt(entry));
  }
  function rebaseFiles(baseFiles, desiredFiles, latestFiles, tombstoneIds = null, canonicalCache = null) {
    const canonical = canonicalCache !== null ? canonicalCache : new CanonicalSignatureCache();
    const base = new KeyedEntries(canonical);
    const desired = new KeyedEntries(canonical);
    const latest = new KeyedEntries(canonical);
    for (let i = 0; i < baseFiles.length; i++) {
      base.add(baseFiles[i]);
    }
    for (let i = 0; i < desiredFiles.length; i++) {
      desired.add(desiredFiles[i]);
    }
    for (let i = 0; i < latestFiles.length; i++) {
      latest.add(latestFiles[i]);
    }
    const orderedKeys = [];
    const seenKey = /* @__PURE__ */ new Map();
    const collectKeys = (keys) => {
      for (let i = 0; i < keys.length; i++) {
        if (seenKey.get(keys[i]) === void 0) {
          seenKey.set(keys[i], true);
          orderedKeys.push(keys[i]);
        }
      }
    };
    collectKeys(base.keys);
    collectKeys(desired.keys);
    collectKeys(latest.keys);
    const merged = [];
    const mergedKeys = /* @__PURE__ */ new Map();
    const seenCanonical = /* @__PURE__ */ new Map();
    const emit = (node, key) => {
      if (node === null || node.kind !== 0 /* OBJECT */) {
        return;
      }
      if (!isExplicitlyRemoved(node) && tombstoneIds !== null && isTombstoned(tombstoneIds, objectIdOf(node), entryUpdatedAt(node))) {
        return;
      }
      const signature = canonical.of(node);
      if (seenCanonical.get(signature) !== void 0) {
        return;
      }
      seenCanonical.set(signature, true);
      if (key.length > 0) {
        mergedKeys.set(key, true);
      }
      merged.push(node.copy());
    };
    for (let i = 0; i < orderedKeys.length; i++) {
      const key = orderedKeys[i];
      const before = base.get(key);
      const wanted = desired.get(key);
      const current = latest.get(key);
      let chosen = null;
      if (wanted !== null && current !== null) {
        const wantedRemoved = isExplicitlyRemoved(wanted);
        const currentRemoved = isExplicitlyRemoved(current);
        if (wantedRemoved !== currentRemoved) {
          chosen = wantedRemoved ? wanted : current;
        } else {
          const wantedDead = isTombstonedLive(wanted, tombstoneIds);
          const currentDead = isTombstonedLive(current, tombstoneIds);
          const localChanged = before === null || base.canonical(key) !== canonical.of(wanted);
          const remoteChanged = before === null || base.canonical(key) !== canonical.of(current);
          if (wantedDead && !currentDead) {
            chosen = current;
          } else if (!localChanged) {
            chosen = current;
          } else if (!remoteChanged) {
            chosen = wanted;
          } else {
            const localAt = entryUpdatedAt(wanted);
            const remoteAt = entryUpdatedAt(current);
            chosen = remoteAt > localAt ? current : wanted;
          }
        }
      } else if (wanted !== null) {
        if (current !== null) {
          chosen = current;
        } else if (before === null) {
          chosen = wanted;
        } else if (base.canonical(key) !== canonical.of(wanted)) {
          chosen = wanted;
        } else {
          chosen = null;
        }
      } else {
        chosen = current;
      }
      emit(chosen, key);
    }
    for (let i = 0; i < baseFiles.length; i++) {
      const entry = baseFiles[i];
      if (entry === null || entry.kind !== 0 /* OBJECT */ || !isExplicitlyRemoved(entry)) {
        continue;
      }
      const key = entryIdentityKey(entry);
      if (key.length > 0 && mergedKeys.get(key) !== void 0) {
        continue;
      }
      if (key.length > 0) {
        mergedKeys.set(key, true);
      }
      merged.push(entry.copy());
    }
    const keylessSources = [desired.keyless, latest.keyless];
    for (let s = 0; s < keylessSources.length; s++) {
      const source = keylessSources[s];
      for (let i = 0; i < source.length; i++) {
        const entry = source[i];
        if (!isExplicitlyRemoved(entry) && tombstoneIds !== null && isTombstoned(tombstoneIds, objectIdOf(entry), entryUpdatedAt(entry))) {
          continue;
        }
        const signature = canonical.of(entry);
        if (seenCanonical.get(signature) === void 0) {
          seenCanonical.set(signature, true);
          merged.push(entry.copy());
        }
      }
    }
    return merged;
  }

  // packages/core/src/main/ets/sync/ZenSyncEngine.ts
  var STALE_BLOB_MIN_AGE_MS = 7 * 24 * 3600 * 1e3;
  var PendingDownload = class {
    constructor() {
      __publicField(this, "index", -1);
      __publicField(this, "objectID", "");
      __publicField(this, "displayName", "");
      __publicField(this, "fileType", "");
      __publicField(this, "remotePath", "");
      __publicField(this, "localPath", "");
      __publicField(this, "expectedSize", 0);
      __publicField(this, "exists", false);
    }
  };
  var PendingUpload = class {
    constructor(book) {
      __publicField(this, "book");
      __publicField(this, "size", 0);
      __publicField(this, "digest", "");
      __publicField(this, "remoteName", "");
      __publicField(this, "fileType", "");
      __publicField(this, "objectID", "");
      this.book = book;
    }
  };
  var PublishCandidate = class {
    constructor() {
      __publicField(this, "snapshotName", "");
      __publicField(this, "root", JsonNode.object());
      __publicField(this, "manifest", JsonNode.object());
      __publicField(this, "manifestText", "");
    }
  };
  var PublishedSnapshot = class {
    constructor() {
      __publicField(this, "snapshotName", "");
      __publicField(this, "root", JsonNode.object());
      __publicField(this, "manifest", JsonNode.object());
      __publicField(this, "warning", "");
    }
  };
  var _ZenSyncEngine = class _ZenSyncEngine {
    constructor(host) {
      __publicField(this, "host");
      /** The cancel flag of a sync. Only a sync owns it. */
      __publicField(this, "cancelled", false);
      /** The cancel flag of a manual cleanup. Only a cleanup owns it. */
      __publicField(this, "cleanupCancelled", false);
      __publicField(this, "activeClient", null);
      /** 'sync' or 'cleanup': the operation a cancel() call applies to. */
      __publicField(this, "activeOperation", "");
      /** The matching index of the snapshot the current operation works on. */
      __publicField(this, "matchIndex", null);
      __publicField(this, "matchIndexSource", null);
      __publicField(this, "matchIndexLength", -1);
      __publicField(this, "matchResults", /* @__PURE__ */ new Map());
      __publicField(this, "matchResultKeys", /* @__PURE__ */ new Map());
      __publicField(this, "requireEtag", false);
      __publicField(this, "publishRetryBaseDelayMs", 200);
      this.host = host;
    }
    /**
     * Aborts the operation that is running right now.
     *
     * A sync and a manual cleanup keep separate cancel flags, so cancelling one
     * never leaves the other silently doing nothing.
     */
    cancel() {
      if (this.activeOperation === "cleanup") {
        this.cleanupCancelled = true;
      } else {
        this.cancelled = true;
      }
      if (this.activeClient !== null) {
        this.activeClient.cancel();
      } else if (this.activeOperation === "sync") {
        const transport = this.host.transport();
        if (transport.cancel !== void 0) {
          transport.cancel();
        }
      }
    }
    throwIfCancelled() {
      if (this.cancelled) {
        throw new WebDavError("\u540C\u6B65\u5DF2\u53D6\u6D88", 0);
      }
    }
    /** Whether the operation that owns the given cancel flag was cancelled. */
    isCancelledFor(operation) {
      return operation === "cleanup" ? this.cleanupCancelled : this.cancelled;
    }
    makeClient() {
      return new WebDavClient(
        this.host.transport(),
        this.host.server(),
        this.host.username(),
        this.host.password(),
        this.host.namespace(),
        this.host.userAgent()
      );
    }
    requireCredentials() {
      if (this.host.username().trim().length === 0 || this.host.password().length === 0) {
        throw new WebDavError("\u8BF7\u5148\u586B\u5199 WebDAV \u8D26\u53F7\u548C\u5E94\u7528\u5BC6\u7801");
      }
    }
    ensureDeviceId() {
      if (this.host.deviceId().length === 0) {
        this.host.setDeviceId(SyncRules.uuid());
        this.host.saveSyncSettings();
      }
      return this.host.deviceId();
    }
    async sync(mode, onProgress) {
      _ZenSyncEngine.requireKnownMode(mode);
      this.cancelled = false;
      this.requireCredentials();
      const deviceId = this.ensureDeviceId();
      const result = new SyncResult();
      const client = this.makeClient();
      client.resetCancel();
      this.activeClient = client;
      this.activeOperation = "sync";
      try {
        _ZenSyncEngine.progress(onProgress, "\u6B63\u5728\u68C0\u67E5\u4E91\u7AEF\u5FEB\u7167\u2026", 0, 0);
        const latest = await client.latestSnapshotOrNull();
        this.throwIfCancelled();
        if (latest === null && mode === "download") {
          throw new WebDavError("\u4E91\u7AEF\u8FD8\u6CA1\u6709\u540C\u6B65\u6570\u636E\uFF0C\u8BF7\u5148\u4E0A\u4F20\u4E00\u6B21");
        }
        const baseSnapshotRoot = latest !== null ? latest.node.copy() : _ZenSyncEngine.emptySnapshot(deviceId);
        const root = latest !== null ? latest.node : _ZenSyncEngine.emptySnapshot(deviceId);
        const filesNode = root.get("files");
        if (filesNode === null || filesNode.kind !== 1 /* ARRAY */) {
          throw new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u7F3A\u5C11\u4E66\u7C4D\u5217\u8868");
        }
        const files = filesNode.arrayValue;
        const tombstonedObjects = collectTombstonesFromRoot(root);
        result.remoteSnapshot = latest !== null ? latest.name : "";
        result.totalRemoteBooks = files.length;
        let dirty = latest === null;
        const uploadMode = mode === "upload";
        const downloadMode = mode === "download";
        const preDownloadShelf = this.host.cloudShelf().slice();
        if (!uploadMode) {
          const downloaded = await this.downloadMissingBooks(
            client,
            files,
            tombstonedObjects,
            result,
            onProgress
          );
          this.throwIfCancelled();
          if (downloaded > 0) {
            dirty = false;
          }
        }
        _ZenSyncEngine.progress(onProgress, "\u6B63\u5728\u6574\u7406\u9605\u8BFB\u8FDB\u5EA6\u2026", 0, 0);
        this.throwIfCancelled();
        const removalIds = [];
        const shelf = this.host.cloudShelf();
        let latestCreatedAt = 0;
        if (latest !== null) {
          latestCreatedAt = SyncRules.dateFromSnapshot(latest.name);
          if (latestCreatedAt <= 0) {
            latestCreatedAt = SyncRules.int(latest.node, "createdAt", 0);
          }
        }
        let hasCloudAnchor = false;
        for (let i = 0; i < preDownloadShelf.length; i++) {
          const book = preDownloadShelf[i];
          if (this.objectIdOf(book).trim().length === 0) {
            continue;
          }
          if (this.hasCloudIdentityInFiles(book, files)) {
            hasCloudAnchor = true;
            break;
          }
        }
        const canSweepPurged = latest !== null && files.length > 0 && hasCloudAnchor;
        this.throwIfCancelled();
        for (let i = 0; i < shelf.length; i++) {
          const book = shelf[i];
          const objectID = this.objectIdOf(book).trim();
          const hardIndex = SyncRules.matchByObjectID(objectID, files);
          if (objectID.length > 0 && tombstonedObjects.has(objectID)) {
            const entryUpdatedAt2 = hardIndex >= 0 ? SyncRules.int(files[hardIndex], "updatedAt", 0) : 0;
            if (isTombstoned(tombstonedObjects, objectID, entryUpdatedAt2)) {
              removalIds.push(book.id);
            }
            continue;
          }
          if (objectID.length > 0 && canSweepPurged && this.isCloudCachePath(book.path) && hardIndex < 0) {
            removalIds.push(book.id);
            continue;
          }
          const index = hardIndex;
          if (index < 0) {
            continue;
          }
          const entry = files[index];
          const entryObjectID = SyncRules.str(entry, "objectID", "").trim();
          if (SyncRules.int(entry, "isRemove", 0) !== 0) {
            removalIds.push(book.id);
            continue;
          }
          if (entryObjectID.length > 0 && this.objectIdOf(book) !== entryObjectID) {
            this.setObjectIdOf(book, entryObjectID);
          }
          if (isTombstoned(
            tombstonedObjects,
            entryObjectID,
            SyncRules.int(entry, "updatedAt", 0)
          )) {
            removalIds.push(book.id);
          }
        }
        if (removalIds.length > 0) {
          for (let i = 0; i < shelf.length; i++) {
            if (removalIds.indexOf(shelf[i].id) >= 0) {
              this.host.removeFromShelf(shelf[i]);
            }
          }
          result.removedBookIds = removalIds;
          dirty = true;
        }
        const pushDate = latest !== null ? Math.max(Date.now(), latestCreatedAt + 2) : Date.now();
        for (let i = 0; i < shelf.length; i++) {
          this.throwIfCancelled();
          const book = shelf[i];
          if (removalIds.indexOf(book.id) >= 0) {
            continue;
          }
          const index = this.matchBook(book, files);
          if (index < 0) {
            continue;
          }
          result.matched += 1;
          const entry = files[index];
          const percent = SyncRules.zenPercent(entry);
          const local = _ZenSyncEngine.syncedPosition(book);
          const remote = this.remotePositionOf(book, entry, percent);
          const remoteDate = SyncRules.int(entry, "updatedAt", 0);
          const remoteText = SyncRules.str(entry, "readText", "").trim();
          let decision = "none";
          if (uploadMode) {
            if (local > 1e-4 || book.progressUpdatedAt > 0) {
              decision = "push";
            }
          } else if (downloadMode) {
            if (percent >= 0) {
              decision = "pull";
            }
          } else if (remoteDate > 0 || remote > 0) {
            if (book.progressUpdatedAt > 0) {
              if (remoteDate > book.progressUpdatedAt + 1e3) {
                decision = "pull";
              } else if (book.progressUpdatedAt > remoteDate + 1e3) {
                decision = "push";
              } else if (remote > local + 1e-4) {
                decision = "pull";
              } else if (local > remote + 1e-4) {
                decision = "push";
              }
            } else if (remote > local + 1e-4) {
              decision = "pull";
            } else if (local > remote + 1e-4) {
              decision = "push";
            }
          } else if (local > 1e-4) {
            decision = "push";
          }
          if (decision === "pull") {
            if (Math.abs(remote - local) > 1e-4) {
              result.pulled += 1;
            }
            this.host.applyCloudPosition(
              book,
              remote,
              remote,
              remoteText,
              remoteDate,
              _ZenSyncEngine.isPageBased(book.format) ? -1 : percent >= 0 ? percent / 100 : -1
            );
          } else if (decision === "push") {
            const payload = this.positionPayloadOf(book, local);
            const pageBased = _ZenSyncEngine.isPageBased(book.format);
            if (payload === null && pageBased) {
              this.setShownPercentOf(book, -1);
            } else {
              if (payload !== null) {
                if (pageBased) {
                  this.setShownPercentOf(book, -1);
                } else {
                  this.setShownPercentOf(book, Math.min(Math.max(payload.percent / 100, 0), 1));
                }
                entry.set("progress", JsonNode.string(SyncRules.percentString(payload.percent)));
                if (pageBased) {
                  entry.set("readPage", JsonNode.number(payload.readPage));
                } else {
                  entry.set("readChapter", JsonNode.number(payload.readChapter));
                  entry.set("readPage", JsonNode.number(payload.readPage));
                  if (payload.readText.length > 0) {
                    entry.set("readText", JsonNode.string(payload.readText));
                  }
                }
              } else {
                const shown = this.shownPercentOf(book);
                const fallbackPercent = shown >= 0 ? shown * 100 : local * 100;
                entry.set("progress", JsonNode.string(SyncRules.percentString(fallbackPercent)));
                this.setShownPercentOf(book, Math.min(Math.max(fallbackPercent / 100, 0), 1));
              }
              entry.set("updatedAt", JsonNode.number(pushDate));
              entry.set("lastOpenDate", JsonNode.number(pushDate));
              entry.set("isReadOver", JsonNode.number(local >= 0.995 ? 1 : 0));
              book.progressUpdatedAt = pushDate;
              result.pushed += 1;
              dirty = true;
            }
          }
          if (onProgress !== null && ((i + 1) % 5 === 0 || i + 1 === shelf.length)) {
            onProgress("\u6B63\u5728\u6574\u7406\u9605\u8BFB\u8FDB\u5EA6\u2026", i + 1, shelf.length);
          }
          if ((i + 1) % 3 === 0 && i + 1 < shelf.length) {
            await this.host.yieldUi();
          }
        }
        if (!downloadMode) {
          const uploaded = await this.uploadMissingBooks(client, files, result, pushDate, onProgress);
          if (uploaded > 0) {
            dirty = true;
          }
        }
        this.throwIfCancelled();
        let committedFiles = files;
        if (dirty) {
          _ZenSyncEngine.progress(onProgress, "\u6B63\u5728\u5199\u5165\u4E91\u7AEF\u5FEB\u7167\u2026", 0, 0);
          this.throwIfCancelled();
          root.set("files", filesNode);
          root.set("deviceId", JsonNode.string(deviceId));
          if (root.get("app") === null) {
            root.set("app", JsonNode.string("readerZen"));
          }
          if (root.get("formatVersion") === null) {
            root.set("formatVersion", JsonNode.number(1));
          }
          try {
            const published = await this.publishRebased(
              client,
              root,
              baseSnapshotRoot,
              pushDate,
              onProgress
            );
            result.uploadedSnapshot = published.snapshotName;
            if (published.warning.length > 0) {
              result.manifestWarning = published.warning;
            }
            committedFiles = _ZenSyncEngine.filesArrayOf(published.root);
          } catch (error) {
            if (this.cancelled || error instanceof WebDavError && error.message.indexOf("\u53D6\u6D88") >= 0) {
              throw new WebDavError("\u540C\u6B65\u5DF2\u53D6\u6D88", 0);
            }
            if (error instanceof WebDavError && error.status === 412) {
              throw error;
            }
            if (error instanceof WebDavError && error.message === _ZenSyncEngine.ETAG_REQUIRED_MESSAGE) {
              throw error;
            }
            result.manifestWarning = "\u4E91\u7AEF\u6E05\u5355\u672A\u66F4\u65B0\uFF1A" + _ZenSyncEngine.errorText(error);
          }
        }
        this.throwIfCancelled();
        const orphanRemoved = await this.deleteOrphanBlobs(client, committedFiles, "sync");
        result.orphanBlobsRemoved = orphanRemoved;
        await this.runSnapshotGc(client, result.uploadedSnapshot);
        this.host.markSyncDone();
        this.host.flushLibrary();
        return result;
      } finally {
        if (this.activeClient === client) {
          this.activeClient = null;
        }
        if (this.activeOperation === "sync") {
          this.activeOperation = "";
        }
      }
    }
    /**
     * The sync modes this engine understands.
     *
     * A typo used to fall through to the two-way sync silently, so the mode is
     * checked against an explicit list before anything else happens.
     */
    static requireKnownMode(mode) {
      const known = ["sync", "both", "auto", "upload", "download"];
      const value = typeof mode === "string" ? mode.trim() : "";
      if (known.indexOf(value) >= 0) {
        return;
      }
      throw new WebDavError("\u672A\u77E5\u7684\u540C\u6B65\u6A21\u5F0F\uFF1A" + value + "\uFF08\u53EF\u7528\u6A21\u5F0F\uFF1Async / both / auto / upload / download\uFF09");
    }
    async deleteCloudBook(book) {
      this.cancelled = false;
      this.requireCredentials();
      const deviceId = this.ensureDeviceId();
      const client = this.makeClient();
      client.resetCancel();
      this.activeClient = client;
      this.activeOperation = "sync";
      try {
        const latest = await client.latestSnapshot();
        this.throwIfCancelled();
        const baseSnapshotRoot = latest.node.copy();
        const root = latest.node;
        const filesNode = root.get("files");
        if (filesNode === null || filesNode.kind !== 1 /* ARRAY */) {
          throw new WebDavError("\u4E91\u7AEF\u5FEB\u7167\u7F3A\u5C11\u4E66\u7C4D\u5217\u8868");
        }
        const files = filesNode.arrayValue;
        let objectID = this.objectIdOf(book).trim();
        let index = SyncRules.matchByObjectID(objectID, files);
        if (index < 0 && objectID.length === 0) {
          const loose = this.matchBook(book, files);
          if (loose >= 0 && SyncRules.str(files[loose], "objectID", "").trim().length === 0) {
            index = loose;
          }
        }
        if (index < 0 && objectID.length === 0) {
          return null;
        }
        const now = Date.now();
        if (index >= 0) {
          const entry = files[index];
          if (objectID.length === 0) {
            objectID = SyncRules.str(entry, "objectID", "").trim();
          }
          if (objectID.length > 0) {
            this.setObjectIdOf(book, objectID);
          }
          entry.set("isRemove", JsonNode.number(1));
          entry.set("deleteDate", JsonNode.number(now));
          entry.set("updatedAt", JsonNode.number(now));
        } else {
          const tomb = JsonNode.object();
          tomb.set("objectID", JsonNode.string(objectID));
          tomb.set("displayName", JsonNode.string(book.title));
          tomb.set("fileType", JsonNode.string(String(book.format || "").toLowerCase()));
          tomb.set("fileSize", JsonNode.string(String(this.host.fileSize(book.path) || book.size || 0)));
          tomb.set("isRemove", JsonNode.number(1));
          tomb.set("deleteDate", JsonNode.number(now));
          tomb.set("createdAt", JsonNode.number(book.addedAt || now));
          tomb.set("updatedAt", JsonNode.number(now));
          tomb.set("progress", JsonNode.string("0"));
          tomb.set("readPage", JsonNode.number(0));
          tomb.set("readChapter", JsonNode.number(0));
          filesNode.arrayValue.push(tomb);
        }
        if (objectID.length > 0) {
          const existing = root.get("tombstones");
          const list = existing !== null && existing.kind === 1 /* ARRAY */ ? existing.arrayValue : [];
          const next = appendTombstone(list, objectID, now);
          const tombstones = JsonNode.array();
          for (let i = 0; i < next.length; i++) {
            tombstones.arrayValue.push(next[i]);
          }
          root.set("tombstones", tombstones);
        }
        root.set("files", filesNode);
        root.set("deviceId", JsonNode.string(deviceId));
        if (root.get("app") === null) {
          root.set("app", JsonNode.string("readerZen"));
        }
        if (root.get("formatVersion") === null) {
          root.set("formatVersion", JsonNode.number(1));
        }
        const latestDate = SyncRules.dateFromSnapshot(latest.name);
        const uploadDate = Math.max(now, latestDate + 2);
        const published = await this.publishRebased(
          client,
          root,
          baseSnapshotRoot,
          uploadDate,
          null
        );
        const publishedFilesNode = published.root.get("files");
        const publishedFiles = publishedFilesNode !== null && publishedFilesNode.kind === 1 /* ARRAY */ ? publishedFilesNode.arrayValue : [];
        const scope = publishedFiles.slice();
        const plan = resolveDeletions(scope, objectID);
        for (let i = 0; i < plan.deletedPaths.length; i++) {
          try {
            await client.deleteObject(plan.deletedPaths[i]);
          } catch (error) {
          }
        }
        await this.deleteOrphanBlobs(client, publishedFiles, "sync");
        await this.runSnapshotGc(client, published.snapshotName);
        this.host.markSyncDone();
        return published.snapshotName;
      } finally {
        if (this.activeClient === client) {
          this.activeClient = null;
        }
        if (this.activeOperation === "sync") {
          this.activeOperation = "";
        }
      }
    }
    /**
     * Whether this device may sweep books that vanished from the snapshot.
     *
     * The anchor has to be a hard identity: an `objectID` of a local cloud
     * record that still appears in the snapshot's `files`. A record without a
     * learned identity cannot anchor anything — a book of the same name and
     * size is not evidence that the snapshot belongs to this library.
     */
    hasCloudIdentityInFiles(book, files) {
      const objectID = this.objectIdOf(book).trim();
      if (objectID.length === 0) {
        return false;
      }
      return SyncRules.matchByObjectID(objectID, files) >= 0;
    }
    async publishRebased(client, localDesiredRoot, baseRoot, startDate, onProgress) {
      const baseFilesNode = baseRoot.get("files");
      const baseFiles = baseFilesNode !== null && baseFilesNode.kind === 1 /* ARRAY */ ? baseFilesNode.arrayValue : [];
      const desiredFilesNode = localDesiredRoot.get("files");
      const localDesiredFiles = desiredFilesNode !== null && desiredFilesNode.kind === 1 /* ARRAY */ ? desiredFilesNode.arrayValue : [];
      const baseTombstones = snapshotTombstoneList(baseRoot);
      const localTombstones = snapshotTombstoneList(localDesiredRoot);
      const deviceId = SyncRules.str(localDesiredRoot, "deviceId", "");
      const canonical = new CanonicalSignatureCache();
      for (let attempt = 0; attempt < _ZenSyncEngine.MAX_PUBLISH_ATTEMPTS; attempt++) {
        this.throwIfCancelled();
        const rootResource = await client.rootManifestResource();
        this.throwIfCancelled();
        const manifestMissing = rootResource.status === 404 || rootResource.node === null;
        if (rootResource.etag.length === 0 && !manifestMissing && (this.requireEtag || client.requireEtag)) {
          throw new WebDavError(_ZenSyncEngine.ETAG_REQUIRED_MESSAGE);
        }
        let candidate = await this.writeMergedSnapshotCandidate(
          client,
          baseFiles,
          localDesiredFiles,
          baseTombstones,
          localTombstones,
          localDesiredRoot,
          deviceId,
          startDate,
          rootResource.node,
          canonical
        );
        let ifMatch = "";
        let ifNoneMatch = "";
        let warning = "";
        let useCondition = true;
        if (rootResource.etag.length > 0) {
          ifMatch = rootResource.etag;
        } else if (manifestMissing) {
          ifNoneMatch = "*";
        } else {
          const freshResource = await client.rootManifestResource();
          this.throwIfCancelled();
          if (freshResource.etag.length > 0) {
            const freshDataPath = freshResource.node !== null ? SyncRules.str(freshResource.node, "dataPath", "") : "";
            const knownDataPath = rootResource.node !== null ? SyncRules.str(rootResource.node, "dataPath", "") : "";
            if (freshDataPath === knownDataPath) {
              ifMatch = freshResource.etag;
            } else {
              candidate = await this.writeMergedSnapshotCandidate(
                client,
                baseFiles,
                localDesiredFiles,
                baseTombstones,
                localTombstones,
                localDesiredRoot,
                deviceId,
                SyncRules.num(candidate.root, "createdAt", startDate) + 1,
                freshResource.node,
                canonical
              );
              ifMatch = freshResource.etag;
            }
          } else if (freshResource.status === 404 || freshResource.node === null) {
            ifNoneMatch = "*";
          } else {
            candidate = await this.writeMergedSnapshotCandidate(
              client,
              baseFiles,
              localDesiredFiles,
              baseTombstones,
              localTombstones,
              localDesiredRoot,
              deviceId,
              SyncRules.num(candidate.root, "createdAt", startDate) + 1,
              freshResource.node,
              canonical
            );
            useCondition = false;
            warning = "\u4E91\u7AEF\u670D\u52A1\u672A\u63D0\u4F9B ETag\uFF0C\u53D1\u5E03\u524D\u5DF2\u5408\u5E76\u6700\u65B0\u4E91\u7AEF\u5FEB\u7167\uFF08\u672A\u542F\u7528\u6761\u4EF6\u4FDD\u62A4\uFF09";
          }
        }
        this.throwIfCancelled();
        const putResult = useCondition ? await client.putConditional(
          "manifest.json",
          candidate.manifestText,
          "application/json; charset=utf-8",
          ifMatch,
          ifNoneMatch
        ) : await client.putConditional(
          "manifest.json",
          candidate.manifestText,
          "application/json; charset=utf-8",
          "",
          ""
        );
        if (putResult.status === 200 || putResult.status === 201 || putResult.status === 204) {
          const published = new PublishedSnapshot();
          published.snapshotName = candidate.snapshotName;
          published.root = candidate.root;
          published.manifest = candidate.manifest;
          published.warning = warning;
          return published;
        }
        if (putResult.status === 412) {
          if (attempt + 1 >= _ZenSyncEngine.MAX_PUBLISH_ATTEMPTS) {
            throw new WebDavError("\u4E91\u7AEF\u6E05\u5355\u5E76\u53D1\u51B2\u7A81\uFF0C\u8FDE\u7EED " + _ZenSyncEngine.MAX_PUBLISH_ATTEMPTS + " \u6B21\u53D1\u5E03\u5747\u88AB\u5176\u4ED6\u8BBE\u5907\u62A2\u5148\u4FEE\u6539\uFF08HTTP 412\uFF09\uFF0C\u8BF7\u91CD\u8BD5", 412);
          }
          _ZenSyncEngine.progress(
            onProgress,
            "\u4E91\u7AEF\u5FEB\u7167\u5DF2\u53D8\u5316\uFF0C\u5408\u5E76\u540E\u91CD\u8BD5\u2026",
            attempt + 1,
            _ZenSyncEngine.MAX_PUBLISH_ATTEMPTS - 1
          );
          await this.backoffPublishConflict(attempt);
          continue;
        }
        throw new WebDavError("\u6761\u4EF6\u53D1\u5E03\u4E91\u7AEF\u6E05\u5355\u5931\u8D25\uFF08HTTP " + putResult.status + "\uFF09", putResult.status);
      }
      throw new WebDavError("\u4E91\u7AEF\u6E05\u5355\u5E76\u53D1\u51B2\u7A81\uFF0C\u91CD\u8BD5\u6B21\u6570\u5DF2\u7528\u5C3D", 412);
    }
    async backoffPublishConflict(attempt) {
      this.throwIfCancelled();
      const base = Math.max(0, this.publishRetryBaseDelayMs);
      const delay = Math.min(Math.floor(base * Math.pow(2, attempt)), 5e3);
      if (delay > 0) {
        await new Promise((resolve) => {
          setTimeout(resolve, delay);
        });
      }
      this.throwIfCancelled();
    }
    async writeMergedSnapshotCandidate(client, baseFiles, localDesiredFiles, baseTombstones, localTombstones, localDesiredRoot, deviceId, preferredDate, remoteManifest, canonical) {
      let latestRemoteRoot = null;
      let latestRemoteName = "";
      if (remoteManifest !== null) {
        const dataPath = SyncRules.str(remoteManifest, "dataPath", "").trim();
        if (dataPath.length === 0) {
          throw new WebDavError("\u4E91\u7AEF\u6E05\u5355\u7F3A\u5C11 dataPath\uFF0C\u65E0\u6CD5\u5B89\u5168\u53D1\u5E03 manifest.json");
        }
        if (dataPath.indexOf("..") < 0) {
          const remoteSha = SyncRules.str(remoteManifest, "dataSha256", "");
          const sizeNode = remoteManifest.get("dataSize");
          const remoteSize = sizeNode !== null ? Math.trunc(sizeNode.asNumber(0)) : 0;
          latestRemoteRoot = await client.readSnapshotBody(dataPath, remoteSha, remoteSize);
        }
        const snapshotRootText = SyncRules.str(remoteManifest, "snapshotRoot", "").trim();
        if (snapshotRootText.length > 0) {
          const slash = snapshotRootText.lastIndexOf("/");
          latestRemoteName = slash >= 0 ? snapshotRootText.substring(slash + 1) : snapshotRootText;
        }
        if (latestRemoteRoot === null) {
          const fallback = await client.latestSnapshotOrNull();
          if (fallback !== null) {
            latestRemoteRoot = fallback.node;
            latestRemoteName = fallback.name;
          }
        }
      }
      const latestFiles = latestRemoteRoot !== null ? _ZenSyncEngine.filesArrayOf(latestRemoteRoot) : baseFiles;
      const remoteTombstones = snapshotTombstoneList(latestRemoteRoot);
      const mergedTombstones = mergeSnapshotTombstones(baseTombstones, localTombstones, remoteTombstones);
      const mergedIds = collectTombstones(mergedTombstones);
      const mergedFiles = rebaseFiles(baseFiles, localDesiredFiles, latestFiles, mergedIds, canonical);
      const mergedRoot = latestRemoteRoot !== null ? latestRemoteRoot.copy() : localDesiredRoot.copy();
      localDesiredRoot.objectValue.forEach((value, key) => {
        if (mergedRoot.get(key) === null) {
          mergedRoot.set(key, value.copy());
        }
      });
      const mergedFilesNode = JsonNode.array();
      for (let i = 0; i < mergedFiles.length; i++) {
        mergedFilesNode.arrayValue.push(mergedFiles[i]);
      }
      mergedRoot.set("files", mergedFilesNode);
      if (mergedTombstones.length > 0 || mergedRoot.get("tombstones") !== null) {
        const tombstoneNode = JsonNode.array();
        for (let i = 0; i < mergedTombstones.length; i++) {
          tombstoneNode.arrayValue.push(mergedTombstones[i]);
        }
        mergedRoot.set("tombstones", tombstoneNode);
      }
      mergedRoot.set("deviceId", JsonNode.string(deviceId));
      if (mergedRoot.get("app") === null) {
        mergedRoot.set("app", JsonNode.string("readerZen"));
      }
      if (mergedRoot.get("formatVersion") === null) {
        mergedRoot.set("formatVersion", JsonNode.number(1));
      }
      let attemptDate = Math.max(preferredDate, Date.now());
      if (latestRemoteRoot !== null) {
        const remoteCreated = SyncRules.int(latestRemoteRoot, "createdAt", 0);
        if (remoteCreated > 0) {
          attemptDate = Math.max(attemptDate, remoteCreated + 1);
        }
      }
      const remoteNameDate = SyncRules.dateFromSnapshot(latestRemoteName);
      if (remoteNameDate > 0) {
        attemptDate = Math.max(attemptDate, remoteNameDate + 1);
      }
      let snapshotName = "";
      for (let nameAttempt = 0; nameAttempt < 6; nameAttempt++) {
        const candidateName = SyncRules.snapshotName(new Date(attemptDate));
        mergedRoot.set("createdAt", JsonNode.number(attemptDate));
        const bodyText = JsonCodec.stringify(mergedRoot, true, true, true);
        if (await client.createSnapshot(candidateName, bodyText)) {
          snapshotName = candidateName;
          break;
        }
        attemptDate += 10;
      }
      if (snapshotName.length === 0) {
        throw new WebDavError("\u65E0\u6CD5\u5199\u5165\u65B0\u7684\u4E91\u7AEF\u5FEB\u7167\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
      }
      const createdAt = SyncRules.num(mergedRoot, "createdAt", attemptDate);
      const digest = WebDavClient.computeSnapshotDigest(mergedRoot);
      const manifest = _ZenSyncEngine.buildManifestNode(
        remoteManifest,
        mergedRoot,
        snapshotName,
        createdAt,
        digest.sha256,
        digest.size
      );
      const manifestText = JsonCodec.stringify(manifest, true, true, true);
      await client.putText(
        "snapshots/" + snapshotName + "/manifest.json",
        manifestText,
        "application/json; charset=utf-8"
      );
      const candidate = new PublishCandidate();
      candidate.snapshotName = snapshotName;
      candidate.root = mergedRoot;
      candidate.manifest = manifest;
      candidate.manifestText = manifestText;
      return candidate;
    }
    static filesArrayOf(root) {
      const files = root.get("files");
      return files !== null && files.kind === 1 /* ARRAY */ ? files.arrayValue : [];
    }
    /**
     * Keeps a single snapshot collection on the server: the one the root
     * manifest points at. The snapshot this device just committed is protected,
     * and so is whatever the root manifest points at when it is read again here
     * (another device may have committed after us). Collections younger than the
     * in-flight window are left alone: another device may be publishing one of
     * them right now and must not lose it before its own commit.
     */
    async runSnapshotGc(client, publishedName) {
      try {
        const keep = [];
        if (publishedName.length > 0) {
          keep.push(publishedName);
        }
        const resource = await client.rootManifestResource();
        if (resource.node === null) {
          return;
        }
        const pointer = _ZenSyncEngine.snapshotNameOfManifest(resource.node);
        if (pointer.length > 0) {
          keep.push(pointer);
        }
        await client.pruneSnapshots(keep);
      } catch (error) {
      }
    }
    /** The snapshot collection a root manifest points at, or '' when it names none. */
    static snapshotNameOfManifest(manifest) {
      const root = SyncRules.str(manifest, "snapshotRoot", "").trim();
      if (root.length > 0) {
        const slash = root.lastIndexOf("/");
        const name = slash >= 0 ? root.substring(slash + 1) : root;
        if (SyncRules.isValidSnapshotName(name)) {
          return name;
        }
      }
      const dataPath = SyncRules.str(manifest, "dataPath", "").trim();
      const marker = "snapshots/";
      const start = dataPath.indexOf(marker);
      if (start >= 0) {
        const rest = dataPath.substring(start + marker.length);
        const slash = rest.indexOf("/");
        const name = slash >= 0 ? rest.substring(0, slash) : rest;
        if (SyncRules.isValidSnapshotName(name)) {
          return name;
        }
      }
      return "";
    }
    /**
     * Deletes cloud files that only deleted (`isRemove != 0`) entries still
     * reference. Files still referenced by a live entry are left alone.
     */
    async deleteOrphanBlobs(client, files, operation) {
      let removed = 0;
      try {
        const targets = orphanBlobPaths(files);
        for (let i = 0; i < targets.length; i++) {
          if (this.isCancelledFor(operation)) {
            break;
          }
          try {
            if (await client.deleteObject(targets[i])) {
              removed += 1;
            }
          } catch (error) {
          }
        }
      } catch (error) {
      }
      return removed;
    }
    /**
     * Deletes unreferenced files in `objects/books/` that have not changed on the
     * server for `STALE_BLOB_MIN_AGE_MS`. These are leftovers of deleted entries
     * that have already been purged from `files`, so they cannot be found from
     * `files` alone. The age gate protects books another device is still uploading.
     *
     * This is the deep, directory-wide pass: it needs a full listing of
     * `objects/books/`, so it only runs for the manual cleanup, never at the end
     * of every sync.
     */
    async deleteStaleUnreferencedBlobs(client, files, operation, manifestRemotePaths) {
      let entries = [];
      try {
        const listed = await client.fileEntriesWithDates("objects/books");
        entries = listed.map((info) => ({
          name: info.name,
          modifiedAtMs: info.modifiedAtMs,
          isFolder: info.isFolder
        }));
      } catch (error) {
        return 0;
      }
      const targets = staleUnreferencedObjectPaths(
        entries,
        files,
        Date.now(),
        STALE_BLOB_MIN_AGE_MS,
        manifestRemotePaths
      );
      let removed = 0;
      for (let i = 0; i < targets.length; i++) {
        if (this.isCancelledFor(operation)) {
          break;
        }
        try {
          if (await client.deleteObject(targets[i])) {
            removed += 1;
          }
        } catch (error) {
        }
      }
      return removed;
    }
    /**
     * The blob paths the root manifest still lists as the location of a book.
     *
     * The manifest's book index is what the server itself considers current, so
     * a file it names is never a leftover.
     */
    async manifestRemotePaths(client) {
      const paths = [];
      try {
        const resource = await client.rootManifestResource();
        if (resource.node === null) {
          return paths;
        }
        const books = resource.node.get("books");
        if (books === null || books.kind !== 1 /* ARRAY */) {
          return paths;
        }
        for (let i = 0; i < books.arrayValue.length; i++) {
          const path = SyncRules.str(books.arrayValue[i], "remotePath", "").trim();
          if (path.length > 0) {
            paths.push(path);
          }
        }
      } catch (error) {
      }
      return paths;
    }
    /**
     * The manual "clean leftover cloud files" action.
     *
     * Runs both cleanup layers: the entries that only deleted records reference,
     * and the directory-wide sweep for files that no live record points at any
     * more. The cleanup owns its own cancel flag, so it can be cancelled on its
     * own and never inherits the cancel state of a sync.
     */
    async cleanupOrphanBlobs() {
      this.cleanupCancelled = false;
      const client = this.makeClient();
      client.resetCancel();
      this.activeClient = client;
      this.activeOperation = "cleanup";
      try {
        const latest = await client.latestSnapshotOrNull();
        if (latest === null || latest.node === null) {
          return 0;
        }
        const filesNode = latest.node.get("files");
        if (filesNode === null || filesNode.kind !== 1 /* ARRAY */) {
          return 0;
        }
        const files = filesNode.arrayValue;
        const remotePaths = await this.manifestRemotePaths(client);
        const fromEntries = await this.deleteOrphanBlobs(client, files, "cleanup");
        const fromFolder = await this.deleteStaleUnreferencedBlobs(client, files, "cleanup", remotePaths);
        return fromEntries + fromFolder;
      } finally {
        if (this.activeClient === client) {
          this.activeClient = null;
        }
        if (this.activeOperation === "cleanup") {
          this.activeOperation = "";
        }
      }
    }
    static buildManifestNode(previous, root, snapshotName, createdAt, dataSha, dataSize) {
      const previousBooks = /* @__PURE__ */ new Map();
      if (previous !== null) {
        const oldBooks = previous.get("books");
        if (oldBooks !== null && oldBooks.kind === 1 /* ARRAY */) {
          for (let i = 0; i < oldBooks.arrayValue.length; i++) {
            const node = oldBooks.arrayValue[i];
            const objectID = SyncRules.str(node, "objectID", "");
            if (objectID.length > 0) {
              previousBooks.set(objectID, node);
            }
          }
        }
      }
      const files = root.get("files");
      const books = JsonNode.array();
      if (files !== null && files.kind === 1 /* ARRAY */) {
        for (let i = 0; i < files.arrayValue.length; i++) {
          const entry = files.arrayValue[i];
          if (SyncRules.int(entry, "isRemove", 0) !== 0) {
            continue;
          }
          const path = SyncRules.webdavPath(entry);
          const objectID = SyncRules.str(entry, "objectID", "").trim();
          const size = SyncRules.int(entry, "fileSize", 0);
          if (path.length === 0 || objectID.length === 0 || size <= 0) {
            continue;
          }
          const slash = path.lastIndexOf("/");
          const remoteName = slash >= 0 ? path.substring(slash + 1) : path;
          if (remoteName.length === 0) {
            continue;
          }
          let sha = SyncRules.webdavSha(entry);
          if (sha.length === 0) {
            const dot = remoteName.lastIndexOf(".");
            sha = (dot > 0 ? remoteName.substring(0, dot) : remoteName).toLowerCase();
          }
          const old = previousBooks.get(objectID) !== void 0 ? previousBooks.get(objectID) : null;
          let originalName = SyncRules.str(old, "originalName", "").trim();
          if (originalName.length === 0) {
            originalName = SyncRules.str(entry, "originalName", "").trim();
          }
          if (originalName.length === 0) {
            originalName = SyncRules.manifestOriginalName(entry, remoteName);
          }
          const book = JsonNode.object();
          book.set("available", JsonNode.bool(true));
          let contentUpdatedAt = SyncRules.int(old, "contentUpdatedAt", 0);
          if (contentUpdatedAt === 0) {
            contentUpdatedAt = SyncRules.int(entry, "contentUpdatedAt", 0);
          }
          if (contentUpdatedAt === 0) {
            contentUpdatedAt = SyncRules.int(entry, "createDate", 0);
          }
          if (contentUpdatedAt === 0) {
            contentUpdatedAt = SyncRules.int(entry, "updatedAt", createdAt);
          }
          book.set("contentUpdatedAt", JsonNode.number(contentUpdatedAt));
          book.set("objectID", JsonNode.string(objectID));
          book.set("originalName", JsonNode.string(originalName));
          book.set("remoteName", JsonNode.string(remoteName));
          book.set("remotePath", JsonNode.string(path));
          book.set("sha256", JsonNode.string(sha));
          book.set("size", JsonNode.number(size));
          books.arrayValue.push(book);
        }
      }
      const snapshotRoot = "snapshots/" + snapshotName;
      const history = JsonNode.array();
      history.arrayValue.push(SyncRules.historyEntry(snapshotName, createdAt));
      const manifest = previous !== null ? previous.copy() : JsonNode.object();
      manifest.set("app", JsonNode.string(SyncRules.str(manifest, "app", "readerZen")));
      manifest.set("books", books);
      if (manifest.get("covers") === null) {
        manifest.set("covers", JsonNode.array());
      }
      manifest.set("createdAt", JsonNode.number(createdAt));
      manifest.set("createdAtText", JsonNode.string(SyncRules.dateText(createdAt)));
      manifest.set("dataPath", JsonNode.string(snapshotRoot + "/readerzen.json"));
      manifest.set("dataSha256", JsonNode.string(dataSha));
      manifest.set("dataSize", JsonNode.number(dataSize));
      manifest.set("formatVersion", JsonNode.number(3));
      manifest.set("snapshotRoot", JsonNode.string(snapshotRoot));
      manifest.set("snapshots", history);
      return manifest;
    }
    async downloadMissingBooks(client, files, tombstonedObjects, result, onProgress) {
      const matched = [];
      const shelf = this.host.cloudShelf();
      const shelfMatches = [];
      for (let i = 0; i < shelf.length; i++) {
        const index = this.matchBook(shelf[i], files);
        if (index >= 0) {
          matched.push(index);
        }
        shelfMatches.push({
          path: shelf[i].path,
          exists: this.host.fileExists(shelf[i].path),
          matchedIndex: index
        });
      }
      const repairEntries = [];
      for (let i = 0; i < files.length; i++) {
        const entry = files[i];
        repairEntries.push({
          objectID: SyncRules.str(entry, "objectID", "").trim(),
          fileType: SyncRules.str(entry, "fileType", "").trim().toLowerCase(),
          isRemove: SyncRules.int(entry, "isRemove", 0),
          updatedAt: SyncRules.int(entry, "updatedAt", 0)
        });
      }
      const repairs = SyncRules.missingMirrorPlan(
        shelfMatches,
        repairEntries,
        (objectID, updatedAt) => isTombstoned(tombstonedObjects, objectID, updatedAt),
        (fileType) => BookFormats.isSyncExtension(fileType)
      );
      const seen = /* @__PURE__ */ new Map();
      const pending = [];
      for (let index = 0; index < files.length; index++) {
        if (matched.indexOf(index) >= 0) {
          continue;
        }
        const entry = files[index];
        if (SyncRules.int(entry, "isRemove", 0) !== 0) {
          continue;
        }
        const objectID = SyncRules.str(entry, "objectID", "").trim();
        if (objectID.length === 0 || seen.get(objectID) !== void 0) {
          continue;
        }
        seen.set(objectID, true);
        if (isTombstoned(
          tombstonedObjects,
          objectID,
          SyncRules.int(entry, "updatedAt", 0)
        )) {
          continue;
        }
        const fileType = SyncRules.str(entry, "fileType", "").trim().toLowerCase();
        if (!BookFormats.isSyncExtension(fileType)) {
          result.transferSkipped += 1;
          continue;
        }
        const displayName = SyncRules.str(entry, "displayName", objectID);
        const expectedSize = SyncRules.int(entry, "fileSize", 0);
        const localPath = this.cachedBookPath(displayName, fileType, objectID, expectedSize);
        const item = new PendingDownload();
        item.index = index;
        item.objectID = objectID;
        item.displayName = displayName;
        item.fileType = fileType;
        item.remotePath = SyncRules.webdavPath(entry);
        item.localPath = localPath;
        item.expectedSize = expectedSize;
        item.exists = this.host.fileExists(localPath) && (expectedSize <= 0 || this.host.fileSize(localPath) === expectedSize);
        pending.push(item);
      }
      const seenRepair = /* @__PURE__ */ new Map();
      for (let i = 0; i < repairs.length; i++) {
        const repair = repairs[i];
        const destination = repair.destinationPath;
        if (destination.length === 0 || seenRepair.get(destination) !== void 0) {
          continue;
        }
        seenRepair.set(destination, true);
        const entry = files[repair.entryIndex];
        const item = new PendingDownload();
        item.index = repair.entryIndex;
        item.objectID = repair.objectID;
        item.displayName = SyncRules.str(entry, "displayName", repair.objectID);
        item.fileType = repair.fileType;
        item.remotePath = SyncRules.webdavPath(entry);
        item.localPath = destination;
        item.expectedSize = SyncRules.int(entry, "fileSize", 0);
        item.exists = false;
        pending.push(item);
      }
      const downloads = [];
      for (let i = 0; i < pending.length; i++) {
        if (!pending[i].exists) {
          downloads.push(pending[i]);
        }
      }
      if (downloads.length > 0 && onProgress !== null) {
        onProgress("\u6B63\u5728\u4E0B\u8F7D\u4E91\u7AEF\u4E66\u7C4D\u2026", 0, downloads.length);
      }
      this.throwIfCancelled();
      let completed = 0;
      for (let i = 0; i < downloads.length; i++) {
        this.throwIfCancelled();
        const item = downloads[i];
        try {
          let remotePath = item.remotePath;
          if (remotePath.length === 0) {
            remotePath = "objects/books/" + item.objectID + "." + item.fileType;
          }
          const saved = await client.downloadTo(remotePath, item.localPath);
          if (!saved) {
            throw new WebDavError("\u4E91\u7AEF\u6587\u4EF6\u4E0D\u5B58\u5728\uFF1A" + remotePath, 404);
          }
          item.exists = true;
        } catch (error) {
          if (this.cancelled) {
            throw new WebDavError("\u540C\u6B65\u5DF2\u53D6\u6D88", 0);
          }
          result.failures.push(item.displayName + "\uFF1A" + _ZenSyncEngine.errorText(error));
        }
        completed += 1;
        if (onProgress !== null) {
          onProgress("\u6B63\u5728\u4E0B\u8F7D\u4E91\u7AEF\u4E66\u7C4D\u2026", completed, downloads.length);
        }
      }
      this.throwIfCancelled();
      let downloaded = 0;
      for (let i = 0; i < pending.length; i++) {
        this.throwIfCancelled();
        const item = pending[i];
        if (!item.exists) {
          continue;
        }
        if (this.host.findByPath(item.localPath) !== null) {
          continue;
        }
        const entry = files[item.index];
        const book = this.host.createBook();
        book.id = this.host.makeBookId();
        book.title = item.displayName;
        book.author = SyncRules.str(entry, "author", "");
        book.format = BookFormats.fromExtension(item.fileType);
        if (book.format.length === 0) {
          continue;
        }
        book.path = item.localPath;
        book.size = this.host.fileSize(item.localPath);
        book.source = "jianguoyun";
        this.setObjectIdOf(book, item.objectID);
        book.addedAt = SyncRules.int(entry, "createDate", Date.now());
        const percent = SyncRules.zenPercent(entry);
        if (book.format === "PDF" || BookFormats.isComic(book.format)) {
          const count = await this.host.pageCountOfFile(book.path, book.format);
          if (count > 0) {
            book.pageCount = count;
          }
        }
        const remote = this.remotePositionOf(book, entry, percent);
        book.progress = remote;
        book.textProgress = remote;
        this.setShownPercentOf(book, _ZenSyncEngine.isPageBased(book.format) ? -1 : percent >= 0 ? Math.min(Math.max(percent / 100, 0), 1) : -1);
        book.locatorText = SyncRules.str(entry, "readText", "");
        book.locatorProgress = book.locatorText.length > 0 && !BookFormats.isComic(book.format) && book.format !== "PDF" ? remote : -1;
        book.progressUpdatedAt = SyncRules.int(entry, "updatedAt", 0);
        this.host.addBook(book);
        result.downloadedBooks += 1;
        downloaded += 1;
        if (onProgress !== null && ((i + 1) % 3 === 0 || i + 1 === pending.length)) {
          onProgress("\u6B63\u5728\u5EFA\u7ACB\u4E91\u7AEF\u4E66\u67B6\u2026", i + 1, pending.length);
        }
        if ((i + 1) % 3 === 0 && i + 1 < pending.length) {
          await this.host.yieldUi();
        }
      }
      this.host.flushLibrary();
      return downloaded;
    }
    async uploadMissingBooks(client, files, result, pushDate, onProgress) {
      const candidates = [];
      const shelf = this.host.cloudShelf();
      for (let i = 0; i < shelf.length; i++) {
        this.throwIfCancelled();
        const book = shelf[i];
        if (!BookFormats.isPhoneSyncable(book.format)) {
          continue;
        }
        if (!this.host.fileExists(book.path)) {
          continue;
        }
        const size = this.host.fileSize(book.path);
        if (size <= 0) {
          continue;
        }
        if (this.matchBook(book, files) >= 0) {
          continue;
        }
        candidates.push(book);
      }
      if (candidates.length === 0) {
        return 0;
      }
      _ZenSyncEngine.progress(onProgress, "\u6B63\u5728\u68C0\u67E5\u4E91\u7AEF\u4E66\u7C4D\u2026", 0, candidates.length);
      let existing = [];
      try {
        existing = await client.fileNames("objects/books");
      } catch (error) {
        if (this.cancelled) {
          throw new WebDavError("\u540C\u6B65\u5DF2\u53D6\u6D88", 0);
        }
        try {
          await client.ensureCollection("objects/books");
        } catch (inner) {
        }
        existing = [];
      }
      const prepared = [];
      for (let i = 0; i < candidates.length; i++) {
        this.throwIfCancelled();
        const book = candidates[i];
        try {
          const digest = await this.host.sha256File(book.path);
          if (digest.length !== 64) {
            throw new Error("\u65E0\u6CD5\u8BFB\u53D6\u4E66\u7C4D\u5185\u5BB9");
          }
          this.throwIfCancelled();
          const item = new PendingUpload(book);
          item.size = this.host.fileSize(book.path);
          item.digest = digest;
          item.fileType = BookFormats.fromExtension(book.format).toLowerCase();
          item.remoteName = digest + "." + item.fileType;
          item.objectID = SyncRules.uuid();
          prepared.push(item);
        } catch (error) {
          if (this.cancelled) {
            throw new WebDavError("\u540C\u6B65\u5DF2\u53D6\u6D88", 0);
          }
          result.failures.push(book.title + "\uFF1A" + _ZenSyncEngine.errorText(error));
        }
      }
      if (prepared.length === 0) {
        return 0;
      }
      let uploaded = 0;
      const accountKey = _ZenSyncEngine.accountKey(this.host.server(), this.host.username());
      for (let i = 0; i < prepared.length; i++) {
        this.throwIfCancelled();
        const item = prepared[i];
        try {
          if (existing.indexOf(item.remoteName) < 0) {
            await client.putFile(
              "objects/books/" + item.remoteName,
              item.book.path,
              "application/octet-stream"
            );
            existing.push(item.remoteName);
          }
          this.throwIfCancelled();
          const entry = this.uploadedEntry(item, accountKey, pushDate);
          files.push(entry);
          if (item.objectID.length > 0) {
            this.setObjectIdOf(item.book, item.objectID);
          }
          uploaded += 1;
        } catch (error) {
          if (this.cancelled) {
            throw new WebDavError("\u540C\u6B65\u5DF2\u53D6\u6D88", 0);
          }
          result.failures.push(item.book.title + "\uFF1A" + _ZenSyncEngine.errorText(error));
        }
        if (onProgress !== null) {
          onProgress("\u6B63\u5728\u4E0A\u4F20\u4E91\u7AEF\u4E66\u7C4D\u2026", i + 1, prepared.length);
        }
      }
      result.uploadedBooks += uploaded;
      return uploaded;
    }
    uploadedEntry(item, accountKey, pushDate) {
      const book = item.book;
      const progress = _ZenSyncEngine.syncedPosition(book);
      const payload = this.positionPayloadOf(book, progress);
      const pageBased = _ZenSyncEngine.isPageBased(book.format);
      let percent = -1;
      if (payload !== null) {
        percent = payload.percent;
        this.setShownPercentOf(book, pageBased ? -1 : Math.min(Math.max(percent / 100, 0), 1));
      } else if (pageBased) {
        this.setShownPercentOf(book, -1);
      } else {
        const shown = this.shownPercentOf(book);
        percent = shown >= 0 ? shown * 100 : progress * 100;
        this.setShownPercentOf(book, Math.min(Math.max(percent / 100, 0), 1));
      }
      let displayName = book.title;
      if (book.author.length > 0 && SyncRules.normalizeName(book.title).indexOf(SyncRules.normalizeName(book.author)) < 0) {
        displayName += " (" + book.author + ")";
      }
      const created = book.addedAt > 0 ? book.addedAt : pushDate;
      const extra = JsonNode.object();
      extra.set("schemaVersion", JsonNode.number(1));
      const webdav = JsonNode.object();
      webdav.set("accountKey", JsonNode.string(accountKey));
      webdav.set("path", JsonNode.string("objects/books/" + item.remoteName));
      webdav.set("sha256", JsonNode.string(item.digest));
      webdav.set("syncedAt", JsonNode.number(pushDate));
      extra.set("webdav", webdav);
      const entry = JsonNode.object();
      entry.set("author", JsonNode.string(book.author));
      entry.set("createDate", JsonNode.number(created));
      entry.set("displayName", JsonNode.string(displayName));
      entry.set("extraJSON", JsonNode.string(JsonCodec.stringify(extra, true, false, true)));
      entry.set("fileSize", JsonNode.string(String(item.size)));
      entry.set("fileType", JsonNode.string(item.fileType.length > 0 ? item.fileType : book.format.toLowerCase()));
      entry.set("fromType", JsonNode.string(""));
      entry.set("isLock", JsonNode.number(0));
      entry.set("isReadOver", JsonNode.number(progress >= 0.995 ? 1 : 0));
      entry.set("isRemove", JsonNode.number(0));
      entry.set("isTop", JsonNode.number(0));
      entry.set("lastOpenDate", JsonNode.number(pushDate));
      entry.set("objectID", JsonNode.string(item.objectID));
      entry.set("parentId", JsonNode.string(""));
      entry.set("picModel", JsonNode.number(0));
      entry.set("pinYinName", JsonNode.string(SyncRules.normalizeName(displayName)));
      if (percent >= 0) {
        entry.set("progress", JsonNode.string(SyncRules.percentString(percent)));
      }
      entry.set("readChapter", JsonNode.number(payload !== null ? payload.readChapter : 0));
      entry.set("readPage", JsonNode.number(payload !== null ? payload.readPage : 0));
      entry.set("score", JsonNode.number(0));
      entry.set("updatedAt", JsonNode.number(pushDate));
      if (payload !== null && payload.readText.length > 0) {
        entry.set("readText", JsonNode.string(payload.readText));
      }
      return entry;
    }
    cachedBookPath(displayName, fileType, objectID, expectedSize) {
      let safeName = displayName.replace(/[\/\\:*?"<>|]/g, "_").trim();
      if (safeName.length === 0) {
        safeName = objectID;
      }
      if (safeName.toLowerCase().endsWith("." + fileType.toLowerCase())) {
        safeName = safeName.substring(0, safeName.length - fileType.length - 1);
      }
      const primary = this.host.cloudBooksDir() + "/" + safeName + "." + fileType;
      if (this.host.fileExists(primary)) {
        if (expectedSize <= 0 || this.host.fileSize(primary) === expectedSize) {
          return primary;
        }
      }
      const fallback = this.host.cloudBooksDir() + "/" + safeName + "-" + objectID.substring(0, 8) + "." + fileType;
      if (this.host.fileExists(fallback)) {
        return fallback;
      }
      return primary;
    }
    isCloudCachePath(path) {
      const dir = this.host.cloudBooksDir().split("\\").join("/").replace(/\/+$/, "");
      const target = path.split("\\").join("/");
      return dir.length > 0 && target.indexOf(dir + "/") === 0;
    }
    /**
     * The index of the cloud entry this book matches.
     *
     * The snapshot is indexed once and the result is remembered per book, so the
     * three or four matching passes of one sync share the work. The cached
     * result is only reused while every input of the match is unchanged.
     */
    matchBook(book, files) {
      const index = this.ensureMatchIndex(files);
      const objectID = this.objectIdOf(book);
      const bytes = this.host.fileSize(book.path);
      const key = book.id + "\0" + objectID + "\0" + book.title + "\0" + book.format + "\0" + bytes;
      const cachedKey = this.matchResultKeys.get(book.id);
      if (cachedKey !== void 0 && cachedKey === key) {
        const cached = this.matchResults.get(book.id);
        return cached !== void 0 ? cached : -1;
      }
      const matched = index.match(new ZenMatchBook(
        book.title,
        book.author,
        book.format,
        objectID
      ), bytes);
      this.matchResultKeys.set(book.id, key);
      this.matchResults.set(book.id, matched);
      return matched;
    }
    ensureMatchIndex(files) {
      if (this.matchIndex === null || this.matchIndexSource !== files || this.matchIndexLength !== files.length) {
        this.matchIndex = new SyncMatchIndex(files);
        this.matchIndexSource = files;
        this.matchIndexLength = files.length;
        this.matchResults = /* @__PURE__ */ new Map();
        this.matchResultKeys = /* @__PURE__ */ new Map();
      }
      return this.matchIndex;
    }
    objectIdOf(book) {
      return this.host.objectIdOf(book);
    }
    setObjectIdOf(book, value) {
      this.host.setObjectIdOf(book, value);
    }
    shownPercentOf(book) {
      return this.host.shownPercentOf(book);
    }
    setShownPercentOf(book, value) {
      this.host.setShownPercentOf(book, value);
    }
    pageCountOf(book) {
      const hostCount = this.host.pdfPageCountOf(book);
      return hostCount > 0 ? hostCount : book.pageCount;
    }
    remotePositionOf(book, entry, percent) {
      return SyncRules.remotePosition(
        book.format,
        this.pageCountOf(book),
        entry,
        percent,
        this.host.textModelOf(book)
      );
    }
    positionPayloadOf(book, progress) {
      return SyncRules.positionPayload(new ZenPositionRequest(
        book.format,
        this.pageCountOf(book),
        progress,
        book.locatorText,
        book.locatorProgress,
        this.shownPercentOf(book)
      ), this.host.textModelOf(book));
    }
    static syncedPosition(book) {
      if (book.textProgress > 1e-6) {
        return book.textProgress;
      }
      return book.progress;
    }
    /** Whether a format counts its position in pages instead of in text. */
    static isPageBased(format) {
      return format === "PDF" || BookFormats.isComic(format);
    }
    static accountKey(server, username) {
      let value = server.trim();
      while (value.endsWith("/")) {
        value = value.substring(0, value.length - 1);
      }
      value += "/";
      return sha256Text(value + "|" + username.trim());
    }
    static emptySnapshot(deviceId) {
      const root = JsonNode.object();
      root.set("files", JsonNode.array());
      root.set("deviceId", JsonNode.string(deviceId));
      root.set("app", JsonNode.string("readerZen"));
      root.set("formatVersion", JsonNode.number(1));
      return root;
    }
    static progress(onProgress, stage, done, total) {
      if (onProgress !== null) {
        onProgress(stage, done, total);
      }
    }
    static errorText(error) {
      if (error instanceof Error) {
        return error.message;
      }
      return String(error);
    }
  };
  __publicField(_ZenSyncEngine, "MAX_PUBLISH_ATTEMPTS", 4);
  /** The message of the error raised when a strict ETag publish cannot be conditional. */
  __publicField(_ZenSyncEngine, "ETAG_REQUIRED_MESSAGE", "\u4E91\u7AEF\u670D\u52A1\u672A\u63D0\u4F9B ETag\uFF0C\u65E0\u6CD5\u5B89\u5168\u6761\u4EF6\u53D1\u5E03 manifest.json");
  var ZenSyncEngine = _ZenSyncEngine;

  // packages/core/src/main/ets/reader/ReaderScriptBundle.ts
  var DEFAULT_READER_SCRIPT_OPTIONS = {
    bridgeObject: "easyread",
    pagerObject: "easyreadPager",
    windowing: false,
    liveConfig: false,
    tapTurnsPage: false,
    animatePageTurn: false,
    reserveChromeInset: false
  };
  var OPTIONS_PLACEHOLDER = "__READER_OPTIONS__";
  var READER_SCRIPT_SOURCE = `
(function () {
  var OPT = __READER_OPTIONS__;
  // One checkpoint every N collapsed characters of the whitespace-insensitive
  // text. 64 keeps the replay of a hit short without spending a number per
  // character of the book.
  var NORMALIZED_CHECKPOINT = 64;
  // The characters that are dropped from the collapsed text. The set is the
  // one the reader has always used, so the collapsed text does not change.
  var COLLAPSED_SPACE = /[ \\t\\n\\r\\u3000\\u00a0\\u200b\\ufeff]/g;
  var config = window.__EASYREAD__ || {};
  var state = {
    mode: config.mode || 'paged',
    columns: config.columns || 1,
    page: 0,
    pages: 1,
    step: 0,
    gap: 28,
    charMap: [],
    nodeMap: new Map(),
    totalChars: 0,
    normFlat: null,
    pageStarts: null,
    layoutVersion: 0,
    reportCache: null,
    navToken: 0,
    pageTimer: 0,
    pageCleanup: null,
    anchorOffset: -1,
    marks: [],
    markIndex: -1,
    suppressReport: false,
    scrollTimer: 0,
    wheelTime: 0,
    lastReported: -1,
    windowRequested: false,
    touchX: 0,
    touchY: 0,
    touchTime: 0,
    viewWidth: 0,
    viewHeight: 0,
    booted: false,
    scrollSettle: 0,
    lastScrollTop: 0
  };
  var frame = null;
  var viewport = null;
  var paged = null;

  function post(payload) {
    try {
      var bridge = window[OPT.bridgeObject];
      if (bridge && bridge.postMessage) {
        bridge.postMessage(JSON.stringify(payload));
      }
    } catch (error) {
    }
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function now() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  function debounce(fn, delay) {
    var timer = 0;
    return function () {
      clearTimeout(timer);
      timer = setTimeout(fn, delay);
    };
  }

  function cssNumber(name, fallback) {
    var value = getComputedStyle(document.documentElement).getPropertyValue(name);
    var parsed = parseFloat(value);
    return isNaN(parsed) ? fallback : parsed;
  }

  function applyTypography() {
    var root = document.documentElement;
    root.style.setProperty('--er-font-size', (config.fontSize || 20) + 'px');
    root.style.setProperty('--er-line-height', String(config.lineHeight || 1.8));
    root.style.setProperty('--er-margin', String(config.margin || 0.08));
    root.style.setProperty('--er-gap', state.gap + 'px');
    root.setAttribute('data-theme', config.theme || 'paper');
    root.setAttribute('data-font', config.fontFamily || 'serif');
  }

  function measureFrame() {
    // Measure the outer frame, not the already padded viewport: feeding the
    // viewport width back into the margin makes the reading column oscillate
    // between two widths on every re-layout (and the page count flicker).
    var width = frame.clientWidth;
    var height = frame.clientHeight;
    var margin = config.margin || 0.08;
    var padX = Math.max(20, Math.round(width * margin));
    if (OPT.reserveChromeInset) {
      // The top toolbar and the progress bar are overlays. Their height is
      // reserved inside the page so toggling them never resizes the WebView
      // (which used to leave a half-cut page behind).
      var padTop = Math.max(58, Math.round(height * 0.07));
      var padBottom = Math.max(48, Math.round(height * 0.06));
      frame.style.padding = padTop + 'px ' + padX + 'px ' + padBottom + 'px';
    } else {
      var padY = Math.max(16, Math.round(height * 0.055));
      frame.style.padding = padY + 'px ' + padX + 'px';
    }
    // Text is typeset into the size after padding, so that is the size to
    // remember: recording the pre-padding size made the self-inflicted change
    // look like a window resize and forced a second full typeset right after
    // the first one.
    state.viewWidth = viewport.clientWidth;
    state.viewHeight = viewport.clientHeight;
    return { width: viewport.clientWidth, height: viewport.clientHeight };
  }

  function pickColumns(width) {
    if (state.mode !== 'paged') {
      return 1;
    }
    if (config.columns === 'two') {
      return width >= 620 ? 2 : 1;
    }
    if (config.columns === 'one') {
      return 1;
    }
    return width >= 760 ? 2 : 1;
  }

  function buildTextMap() {
    var previous = state.charMap;
    state.charMap = [];
    state.nodeMap = new Map();
    var total = 0;
    var walker = document.createTreeWalker(paged, NodeFilter.SHOW_TEXT, null);
    var node = walker.nextNode();
    while (node) {
      var text = node.nodeValue || '';
      if (text.length > 0) {
        var entry = { node: node, start: total, length: text.length, index: state.charMap.length };
        state.charMap.push(entry);
        state.nodeMap.set(node, entry);
        total += text.length;
      }
      node = walker.nextNode();
    }
    state.totalChars = total;
    state.pageStarts = null;
    // The collapsed text only depends on the rendered characters, not on the
    // layout. Keeping it across re-layouts (font size, rotation, column
    // change) turns every re-layout into a cheap map rebuild instead of a
    // full re-scan of the book; it is dropped when the text itself changed.
    if (!sameTextNodes(previous, state.charMap)) {
      state.normFlat = null;
    }
    state.layoutVersion += 1;
  }

  /**
   * True when two text maps describe the same characters: the same text
   * nodes, in the same order, with the same lengths and the same first and
   * last character. Comparing the nodes themselves is enough for the reader,
   * because the host replaces the book content with fresh nodes instead of
   * rewriting the characters of the existing ones.
   */
  function sameTextNodes(previous, current) {
    if (previous.length !== current.length) {
      return false;
    }
    for (var i = 0; i < current.length; i++) {
      var before = previous[i];
      var after = current[i];
      if (before.node !== after.node || before.length !== after.length) {
        return false;
      }
      var beforeText = before.node.nodeValue || '';
      var afterText = after.node.nodeValue || '';
      if (beforeText.charCodeAt(0) !== afterText.charCodeAt(0) ||
        beforeText.charCodeAt(beforeText.length - 1) !== afterText.charCodeAt(afterText.length - 1)) {
        return false;
      }
    }
    return true;
  }

  // Reads only a tiny window around the requested offset instead of keeping
  // a full duplicate of the entire book string in memory.
  function textWindowAt(offset, maxLength) {
    if (state.totalChars <= 0 || maxLength <= 0) {
      return '';
    }
    var safeOffset = clamp(offset, 0, Math.max(0, state.totalChars - 1));
    var entry = entryFor(safeOffset);
    if (!entry) {
      return '';
    }
    var out = '';
    for (var i = entry.index; i < state.charMap.length && out.length < maxLength; i++) {
      var item = state.charMap[i];
      var text = item.node.nodeValue || '';
      var from = i === entry.index ? Math.max(0, Math.min(text.length, safeOffset - item.start)) : 0;
      if (from < text.length) {
        out += text.substring(from, Math.min(text.length, from + (maxLength - out.length)));
      }
    }
    return out;
  }

  function entryFor(offset) {
    var map = state.charMap;
    if (map.length === 0) {
      return null;
    }
    var low = 0;
    var high = map.length - 1;
    while (low <= high) {
      var middle = Math.floor((low + high) / 2);
      var item = map[middle];
      if (offset < item.start) {
        high = middle - 1;
      } else if (offset >= item.start + item.length) {
        low = middle + 1;
      } else {
        return item;
      }
    }
    return map[map.length - 1];
  }

  function offsetAtPoint(x, y) {
    if (!document.caretRangeFromPoint) {
      return -1;
    }
    var range = document.caretRangeFromPoint(x, y);
    if (!range || !range.startContainer || range.startContainer.nodeType !== 3) {
      return -1;
    }
    var entry = state.nodeMap.get(range.startContainer);
    if (entry) {
      return entry.start + range.startOffset;
    }
    return -1;
  }

  function rectForOffset(offset) {
    var entry = entryFor(clamp(offset, 0, Math.max(0, state.totalChars - 1)));
    if (!entry) {
      return null;
    }
    var local = clamp(offset - entry.start, 0, Math.max(0, entry.length - 1));
    var range = document.createRange();
    range.setStart(entry.node, local);
    range.setEnd(entry.node, Math.min(entry.length, local + 1));
    return range.getBoundingClientRect();
  }

  function pageForOffset(offset) {
    if (state.mode !== 'paged') {
      return 0;
    }
    var rect = rectForOffset(offset);
    if (!rect) {
      var ratio = state.totalChars > 0 ? offset / state.totalChars : 0;
      return clamp(Math.round(ratio * Math.max(0, state.pages - 1)), 0, Math.max(0, state.pages - 1));
    }
    var base = paged.getBoundingClientRect();
    var x = rect.left - base.left;
    return clamp(Math.floor(x / Math.max(1, state.step)), 0, Math.max(0, state.pages - 1));
  }

  /** Column that a character is laid out in, -1 when it cannot be measured. */
  function columnAtOffset(offset) {
    var rect = rectForOffset(offset);
    if (!rect) {
      return -1;
    }
    var base = paged.getBoundingClientRect();
    var x = rect.left - base.left;
    if (x < -state.step / 2) {
      return -1;
    }
    return Math.floor((x + 1) / Math.max(1, state.step));
  }

  /**
   * Finds the first character of a page by binary search: a character's
   * column never decreases with its offset, so the search is exact and does
   * not depend on caret hit-testing. Results are cached per layout because
   * the reported progress must stay stable across page turns.
   */
  function pageStartOffset(page) {
    if (state.mode !== 'paged' || state.totalChars <= 0 || state.pages <= 0) {
      return -1;
    }
    var index = clamp(page, 0, state.pages - 1);
    if (index === 0) {
      return 0;
    }
    if (state.pageStarts === null) {
      state.pageStarts = {};
    }
    var cached = state.pageStarts[index];
    if (typeof cached === 'number' && cached >= 0) {
      return cached;
    }
    var found = -1;
    var a = 0;
    var b = state.totalChars - 1;
    while (a <= b) {
      var middle = Math.floor((a + b) / 2);
      var column = columnAtOffset(middle);
      if (column < 0) {
        a = middle + 1;
        continue;
      }
      if (column >= index) {
        found = middle;
        b = middle - 1;
      } else {
        a = middle + 1;
      }
    }
    if (found < 0) {
      return -1;
    }
    state.pageStarts[index] = found;
    return found;
  }

  /**
   * The character the reader is actually anchored to. The caret in the top
   * left corner is fragile: the first line is indented, whitespace-only nodes
   * have degenerate rects and the caret can snap into the previous column.
   * The exact page start bounds the sample instead of replacing it, so a
   * snapped caret can never report a position outside the visible page.
   */
  function currentOffset() {
    if (state.totalChars <= 0) {
      return 0;
    }
    var rect = viewport.getBoundingClientRect();
    if (state.mode === 'paged') {
      var start = pageStartOffset(state.page);
      var end = -1;
      if (state.page + 1 <= state.pages - 1) {
        end = pageStartOffset(state.page + 1);
      }
      var offset = offsetAtPoint(rect.left + 12, rect.top + 12);
      if (start >= 0 && offset >= 0 && offset < start) {
        offset = start;
      }
      if (end > 0 && offset >= end) {
        offset = end - 1;
      }
      if (offset < 0) {
        if (start >= 0) {
          offset = start;
        } else {
          offset = Math.floor(state.page / Math.max(1, state.pages) * state.totalChars);
        }
      }
      return clamp(offset, 0, Math.max(0, state.totalChars - 1));
    }
    var scrollOffset = offsetAtPoint(rect.left + 2, rect.top + 2);
    if (scrollOffset < 0) {
      var max = Math.max(1, viewport.scrollHeight - viewport.clientHeight);
      return Math.floor(clamp(viewport.scrollTop / max, 0, 1) * state.totalChars);
    }
    return clamp(scrollOffset, 0, Math.max(0, state.totalChars - 1));
  }

  function textProgressAtPage() {
    if (state.totalChars <= 0) {
      return 0;
    }
    return clamp(currentOffset() / state.totalChars, 0, 1);
  }

  function scrollProgress() {
    if (state.totalChars <= 0) {
      return 0;
    }
    return clamp(currentOffset() / state.totalChars, 0, 1);
  }

  /**
   * Whitespace-insensitive view of the text. Snippets are stored with their
   * whitespace collapsed, and markup inserts newlines and indentation
   * between text nodes, so a literal search for a saved snippet very often
   * finds nothing and the reader falls back to an approximate page. The
   * normalized text is built on demand so a whole book in the DOM does not
   * need a second copy of itself.
   *
   * The mapping back to the rendered text is a sparse checkpoint table: one
   * entry every 64 collapsed characters instead of one offset per character.
   * A million character book costs ~16k checkpoints instead of a million
   * numbers, and a hit is resolved by a binary search plus a replay of at
   * most 64 collapsed characters.
   */
  function normalizedFlat() {
    if (state.normFlat !== null) {
      return state.normFlat;
    }
    var pieces = [];
    var nodes = [];
    var starts = [];
    var checkpoints = [];
    var globals = [];
    var collapsed = 0;
    var total = 0;
    var walker = document.createTreeWalker(paged, NodeFilter.SHOW_TEXT, null);
    var node = walker.nextNode();
    while (node) {
      var text = node.nodeValue || '';
      if (text.length > 0) {
        nodes.push(node);
        starts.push(total);
        for (var i = 0; i < text.length; i++) {
          var code = text.charCodeAt(i);
          if (isCollapsedSpace(code)) {
            continue;
          }
          if (collapsed % NORMALIZED_CHECKPOINT === 0) {
            checkpoints.push(collapsed);
            globals.push(total + i);
          }
          collapsed += 1;
        }
        // One piece per text node: appending every single character would
        // build a rope of a million little strings.
        var piece = text.replace(COLLAPSED_SPACE, '');
        if (piece.length > 0) {
          pieces.push(piece);
        }
      }
      total += text.length;
      node = walker.nextNode();
    }
    state.normFlat = {
      text: pieces.join(''),
      nodes: nodes,
      starts: starts,
      checkpoints: checkpoints,
      globals: globals
    };
    return state.normFlat;
  }

  /** The characters that are dropped from the collapsed text. */
  function isCollapsedSpace(code) {
    return code === 32 || code === 9 || code === 10 || code === 13 ||
      code === 0x3000 || code === 0xa0 || code === 0x200b || code === 0xfeff;
  }

  /**
   * Maps a position in the collapsed text back to the position in the
   * rendered text. The nearest checkpoint at or before the target is found by
   * binary search, then the collapsed characters after it are replayed until
   * the target is reached.
   */
  function normalizedOffsetAt(norm, target) {
    var checkpoints = norm.checkpoints;
    if (checkpoints.length === 0 || target < 0) {
      return -1;
    }
    var low = 0;
    var high = checkpoints.length - 1;
    while (low < high) {
      var middle = Math.floor((low + high + 1) / 2);
      if (checkpoints[middle] <= target) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    var needed = target - checkpoints[low];
    var global = norm.globals[low];
    if (needed === 0) {
      return global;
    }
    var nodeIndex = normalizedNodeAt(norm, global);
    if (nodeIndex < 0) {
      return -1;
    }
    for (var n = nodeIndex; n < norm.nodes.length && needed > 0; n++) {
      var text = norm.nodes[n].nodeValue || '';
      var from = n === nodeIndex ? global - norm.starts[n] + 1 : 0;
      for (var i = from; i < text.length; i++) {
        if (isCollapsedSpace(text.charCodeAt(i))) {
          continue;
        }
        needed -= 1;
        if (needed === 0) {
          return norm.starts[n] + i;
        }
      }
    }
    return -1;
  }

  /** The text node that holds the given position in the rendered text. */
  function normalizedNodeAt(norm, global) {
    var starts = norm.starts;
    var low = 0;
    var high = starts.length - 1;
    while (low < high) {
      var middle = Math.floor((low + high + 1) / 2);
      if (starts[middle] <= global) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return starts.length > 0 ? low : -1;
  }

  /**
   * The occurrence of the needle that lies closest to the expected position.
   * The search runs outwards from that position instead of over the whole
   * book, so a passage near the saved progress is found without scanning the
   * entire text three times.
   */
  function nearestOccurrence(haystack, needle, expected) {
    if (haystack.length === 0 || needle.length === 0 || isNaN(expected)) {
      return -1;
    }
    var before = haystack.lastIndexOf(needle, Math.floor(expected));
    var after = haystack.indexOf(needle, Math.ceil(expected));
    if (before < 0) {
      return after;
    }
    if (after < 0) {
      return before;
    }
    // A tie keeps the earlier occurrence, exactly like the forward scan did.
    if (after - expected < expected - before) {
      return after;
    }
    return before;
  }

  function findTextOffset(needle, nearProgress) {
    if (!needle || needle.length === 0 || state.totalChars <= 0) {
      return -1;
    }
    var norm = normalizedFlat();
    if (norm.text.length === 0) {
      return -1;
    }
    var expected = clamp(nearProgress, 0, 1) * norm.text.length;
    var cleaned = needle.replace(/[\\s\\u3000\\u00a0\\u200b\\ufeff]/g, '');
    if (cleaned.length === 0) {
      return -1;
    }
    // Try the whole snippet first, then shorter prefixes. A snippet that was
    // cut mid-character or that runs into the next window still restores the
    // right page through its first characters.
    var candidates = [cleaned];
    if (cleaned.length > 24) {
      candidates.push(cleaned.substring(0, 24));
    }
    if (cleaned.length > 12) {
      candidates.push(cleaned.substring(0, 12));
    }
    for (var c = 0; c < candidates.length; c++) {
      var candidate = candidates[c];
      var hit = nearestOccurrence(norm.text, candidate, expected);
      if (hit >= 0) {
        return normalizedOffsetAt(norm, hit);
      }
    }
    return -1;
  }

  /**
   * A locator only refines the saved progress; it must not override it. An
   * older build could store a passage from elsewhere in the window (for
   * example the window's opening lines) together with the current page's
   * progress. Trusting that passage blindly would jump dozens of pages away,
   * so a hit far from the progress-implied offset is treated as a miss.
   */
  function locatorUsable(offset, localProgress) {
    if (state.totalChars <= 0) {
      return true;
    }
    var expected = clamp(localProgress, 0, 1) * state.totalChars;
    var tolerance = Math.max(600, state.totalChars * 0.06);
    var delta = Math.abs(offset - expected);
    if (delta <= tolerance) {
      return true;
    }
    post({ type: 'diag', message: 'locator ignored: off by ' + Math.round(delta) +
      ' chars (offset=' + offset + ' expected=' + Math.round(expected) + ')' });
    return false;
  }

  /*
   * A long book is delivered as a chapter-aligned window. Every position the
   * page reports to the host is a whole-book fraction; internally the page
   * keeps working with fractions of its own window so page turns stay local.
   */
  function windowBase() {
    if (!OPT.windowing) {
      return 0;
    }
    return typeof config.windowBase === 'number' ? config.windowBase : 0;
  }

  function windowSpan() {
    if (!OPT.windowing) {
      return 1;
    }
    var span = typeof config.windowSpan === 'number' ? config.windowSpan : 1;
    return span > 0.000001 ? span : 1;
  }

  function globalProgressOf(local) {
    return clamp(windowBase() + local * windowSpan(), 0, 1);
  }

  function globalProgress() {
    return globalProgressOf(textProgressAtPage());
  }

  function localProgressOf(global) {
    return clamp((global - windowBase()) / windowSpan(), 0, 1);
  }

  function initialLocalProgress() {
    var progress = typeof config.textProgress === 'number' ? config.textProgress : 0;
    if (progress <= 0 && typeof config.progress === 'number' && config.progress > 0) {
      progress = config.progress;
    }
    return localProgressOf(progress);
  }

  function hasNextWindow() {
    return OPT.windowing && windowBase() + windowSpan() < 0.999999;
  }

  function hasPreviousWindow() {
    return OPT.windowing && windowBase() > 0.000001;
  }

  function requestWindow(direction) {
    if (!OPT.windowing || state.windowRequested) {
      return;
    }
    state.windowRequested = true;
    var progress = direction === 'next'
      ? Math.min(1, windowBase() + windowSpan())
      : Math.max(0, windowBase() - 0.000001);
    post({ type: 'diag', message: 'request window ' + direction + ' scrollTop=' +
      Math.round(viewport.scrollTop) + ' max=' +
      Math.round(viewport.scrollHeight - viewport.clientHeight) });
    post({ type: 'window', direction: direction, progress: progress });
  }

  function requestWindowAt(progress) {
    if (!OPT.windowing || state.windowRequested) {
      return;
    }
    state.windowRequested = true;
    post({ type: 'window', direction: 'start', progress: clamp(progress, 0, 1) });
  }

  function setAnchorOffset(offset) {
    state.anchorOffset = clamp(offset, 0, Math.max(0, state.totalChars - 1));
  }

  /*
   * The character the reader is actually anchored to. Page starts are only a
   * rough stand-in: after a re-layout the same page can begin a little
   * earlier, so using the page start again on every rotation makes the
   * position creep backwards. Keeping one absolute offset makes rotation and
   * typography changes stable.
   */
  function anchorProgress() {
    if (state.mode === 'paged' && state.anchorOffset >= 0 && state.totalChars > 0) {
      return clamp(state.anchorOffset / state.totalChars, 0, 1);
    }
    var progress = textProgressAtPage();
    if (progress <= 0 && state.page > 0) {
      progress = state.page / Math.max(1, state.pages);
    }
    return progress;
  }

  function anchorOffsetOrCurrent() {
    if (state.anchorOffset >= 0 && state.totalChars > 0) {
      return clamp(state.anchorOffset, 0, Math.max(0, state.totalChars - 1));
    }
    return currentOffset();
  }

  function applyTransform(animate) {
    paged.style.transition = (animate && OPT.animatePageTurn) ? 'transform 170ms ease-out' : 'none';
    paged.style.transform = 'translateX(' + (-state.page * state.step) + 'px)';
  }

  function layout(keepPosition) {
    state.navToken += 1;
    if (state.pageCleanup) {
      state.pageCleanup();
      state.pageCleanup = null;
    }
    if (state.mode !== 'paged') {
      layoutScroll(keepPosition);
      return;
    }
    var startedAt = now();
    var previousProgress = keepPosition ? anchorProgress() : -1;
    if (keepPosition && previousProgress <= 0 && state.page > 0) {
      previousProgress = state.page / Math.max(1, state.pages);
    }
    // Measurements must happen with the transform settled: a running slide
    // transition would make every page rect look shifted.
    paged.style.transition = 'none';
    paged.style.transform = 'translateX(0)';
    var size = measureFrame();
    if (size.width <= 0 || size.height <= 0) {
      return;
    }
    state.columns = pickColumns(size.width);
    paged.style.columnCount = String(state.columns);
    paged.style.columnGap = state.gap + 'px';
    paged.style.height = size.height + 'px';
    paged.style.width = size.width + 'px';
    paged.scrollWidth;
    var laidOutAt = now();
    buildTextMap();
    var mappedAt = now();
    state.step = size.width + state.gap;
    var totalWidth = paged.scrollWidth;
    state.pages = Math.max(1, Math.ceil((totalWidth + state.gap) / state.step));
    post({ type: 'diag', message: 'layout ' + size.width + 'x' + size.height + ' pages=' + state.pages +
      ' chars=' + state.totalChars + ' width=' + totalWidth + ' cols=' + state.columns +
      ' base=' + windowBase() + ' span=' + windowSpan() +
      ' format=' + Math.round(laidOutAt - startedAt) + ' map=' + Math.round(mappedAt - laidOutAt) +
      ' took=' + Math.round(now() - startedAt) + 'ms at ' + Math.round(now()) + 'ms' });
    var target = 0;
    if (previousProgress >= 0) {
      // Round instead of floor: the saved progress was produced by dividing an
      // exact character offset by totalChars, so flooring can land on the last
      // character of the previous page and reopen one page early.
      target = pageForOffset(Math.round(previousProgress * state.totalChars));
    } else {
      target = initialPage();
    }
    state.page = clamp(target, 0, state.pages - 1);
    applyTransform(false);
    if (previousProgress >= 0) {
      setAnchorOffset(Math.round(previousProgress * state.totalChars));
    } else {
      setAnchorOffset(currentOffset());
    }
    post({ type: 'layout', page: state.page + 1, pages: state.pages });
    reportPosition(true);
  }

  function initialPage() {
    var localTarget = initialLocalProgress();
    if (config.locatorText && config.locatorText.length > 0) {
      var offset = findTextOffset(config.locatorText, localTarget);
      if (offset >= 0 && locatorUsable(offset, localTarget)) {
        return pageForOffset(offset);
      }
    }
    if (localTarget <= 0) {
      return 0;
    }
    return pageForOffset(Math.round(localTarget * state.totalChars));
  }

  function layoutScroll(keepPosition) {
    var startedAt = now();
    var previousProgress = keepPosition ? scrollProgress() : -1;
    paged.style.transition = 'none';
    paged.style.transform = 'none';
    paged.style.columnCount = '1';
    paged.style.columnGap = '0px';
    paged.style.height = 'auto';
    paged.style.width = 'auto';
    measureFrame();
    viewport.style.overflowY = 'auto';
    viewport.style.overflowX = 'hidden';
    buildTextMap();
    var finish = function () {
      // Arm the guard after the programmatic scrolls below: a re-layout can
      // take longer than the guard itself, and scroll events from restoring
      // the position must not be mistaken for the reader reaching an edge.
      state.scrollSettle = Date.now() + 700;
      post({ type: 'diag', message: 'layoutScroll chars=' + state.totalChars +
        ' height=' + viewport.scrollHeight + ' base=' + windowBase() +
        ' span=' + windowSpan() + ' took=' +
        Math.round(now() - startedAt) + 'ms' });
      reportPosition(true);
    };
    if (previousProgress >= 0) {
      scrollToOffset(Math.floor(previousProgress * state.totalChars));
      finish();
      return;
    }
    var localTarget = initialLocalProgress();
    if (config.locatorText && config.locatorText.length > 0) {
      var offset = findTextOffset(config.locatorText, localTarget);
      if (offset >= 0 && locatorUsable(offset, localTarget)) {
        scrollToOffset(offset);
        finish();
        return;
      }
    }
    if (localTarget > 0) {
      scrollToOffset(Math.floor(localTarget * state.totalChars));
    }
    finish();
  }

  function scrollToOffset(offset) {
    var rect = rectForOffset(offset);
    if (!rect) {
      return;
    }
    var top = viewport.getBoundingClientRect().top;
    viewport.scrollTop += rect.top - top - 8;
  }

  function pageInfo() {
    return { page: state.page + 1, pages: state.pages };
  }

  function topSnippet(offset) {
    if (state.totalChars <= 0) {
      return '';
    }
    var at = typeof offset === 'number' ? offset : currentOffset();
    var snippet = textWindowAt(at, 64);
    snippet = snippet.replace(/^[\\s\\u3000]+/, '');
    return snippet.substring(0, 12);
  }

  function topSnippetLong(offset) {
    if (state.totalChars <= 0) {
      return '';
    }
    var at = typeof offset === 'number' ? offset : currentOffset();
    return textWindowAt(at, 80).replace(/\\s+/g, ' ').trim().substring(0, 60);
  }

  function postPosition(local, locator, snippet) {
    post({
      type: 'position',
      progress: globalProgressOf(local),
      page: state.page + 1,
      pages: state.pages,
      mode: state.mode,
      locator: locator,
      snippet: snippet
    });
  }

  function reportPosition(force) {
    if (state.suppressReport && !force) {
      return;
    }
    var cacheKey = state.layoutVersion + '|' + state.page + '|' + state.mode + '|' +
      Math.round(viewport.scrollTop || 0) + '|' + windowBase();
    var cached = state.reportCache;
    if (cached && cached.key === cacheKey) {
      state.lastReported = globalProgressOf(cached.local);
      postPosition(cached.local, cached.locator, cached.snippet);
      return;
    }
    // One caret lookup per report: the offset is sampled once and reused for
    // the progress and for the locator snippet.
    var offset = currentOffset();
    var local = state.totalChars > 0 ? clamp(offset / state.totalChars, 0, 1) : 0;
    var global = globalProgressOf(local);
    if (!force && Math.abs(global - state.lastReported) < 0.00002) {
      return;
    }
    var locator = topSnippet(offset);
    var snippet = topSnippetLong(offset);
    state.reportCache = {
      key: cacheKey,
      local: local,
      locator: locator,
      snippet: snippet
    };
    state.lastReported = global;
    postPosition(local, locator, snippet);
  }

  function goToPage(page, anchorOffset) {
    if (state.mode !== 'paged') {
      return;
    }
    if (state.pageCleanup) {
      state.pageCleanup();
      state.pageCleanup = null;
    }
    var token = ++state.navToken;
    state.page = clamp(page, 0, state.pages - 1);
    applyTransform(true);
    var explicit = typeof anchorOffset === 'number' && anchorOffset >= 0;
    if (explicit) {
      setAnchorOffset(anchorOffset);
    }
    post({ type: 'layout', page: state.page + 1, pages: state.pages });
    var settled = false;
    var onTransitionEnd = function (event) {
      if (event && event.target && event.target !== paged) {
        return;
      }
      finishTurn();
    };
    var cleanup = function () {
      paged.removeEventListener('transitionend', onTransitionEnd);
      if (state.pageTimer) {
        clearTimeout(state.pageTimer);
        state.pageTimer = 0;
      }
    };
    var finishTurn = function () {
      if (settled || token !== state.navToken) {
        return;
      }
      settled = true;
      cleanup();
      state.pageCleanup = null;
      if (!explicit) {
        setAnchorOffset(currentOffset());
      }
      reportPosition(true);
    };
    if (!OPT.animatePageTurn) {
      // Without a slide there is nothing to wait for: the page is already in
      // place when the transform is applied.
      finishTurn();
      return;
    }
    // Read the page's first character once the slide settles: either at the
    // transform transitionend event or via a single fallback timer. Any new
    // page turn cancels the previous pending callback immediately.
    state.pageCleanup = cleanup;
    paged.addEventListener('transitionend', onTransitionEnd);
    state.pageTimer = setTimeout(finishTurn, 185);
  }

  function nextPage() {
    if (state.mode !== 'paged') {
      var max = viewport.scrollHeight - viewport.clientHeight;
      if (max > 0 && viewport.scrollTop >= max - 24) {
        if (hasNextWindow()) {
          requestWindow('next');
        }
        return;
      }
      viewport.scrollTop += viewport.clientHeight * 0.9;
      return;
    }
    if (state.page < state.pages - 1) {
      goToPage(state.page + 1);
      return;
    }
    if (hasNextWindow()) {
      requestWindow('next');
    }
  }

  function previousPage() {
    if (state.mode !== 'paged') {
      if (viewport.scrollTop <= 4) {
        if (hasPreviousWindow()) {
          requestWindow('prev');
        }
        return;
      }
      viewport.scrollTop -= viewport.clientHeight * 0.9;
      return;
    }
    if (state.page > 0) {
      goToPage(state.page - 1);
      return;
    }
    if (hasPreviousWindow()) {
      requestWindow('prev');
    }
  }

  /**
   * Jumps to a chapter, bookmark or resume position given as a whole-book
   * progress value. The locator (a snippet of the passage) wins when it can
   * be found; the progress fallback converts through the window fraction.
   */
  function goToAnchor(anchorId, locatorText, progress) {
    var global = typeof progress === 'number' ? clamp(progress, 0, 1) : 0;
    var local = localProgressOf(global);
    var offset = -1;
    if (locatorText && locatorText.length > 0) {
      offset = findTextOffset(locatorText, local);
      if (offset >= 0 && !locatorUsable(offset, local)) {
        offset = -1;
      }
    }
    if (offset < 0 && anchorId) {
      var element = document.getElementById(anchorId);
      if (element) {
        var range = document.createRange();
        range.setStartBefore(element);
        range.setEndBefore(element);
        var rect = range.getBoundingClientRect();
        if (state.mode === 'paged') {
          var base = paged.getBoundingClientRect();
          var page = clamp(Math.floor((rect.left - base.left) / Math.max(1, state.step)), 0, state.pages - 1);
          goToPage(page);
          return;
        }
        element.scrollIntoView({ block: 'start' });
        reportPosition(true);
        return;
      }
    }
    if (offset < 0 && global > 0) {
      offset = Math.round(local * state.totalChars);
    }
    if (offset < 0) {
      return;
    }
    if (state.mode === 'paged') {
      goToPage(pageForOffset(offset), offset);
    } else {
      scrollToOffset(offset);
      reportPosition(true);
    }
  }

  function clearMarks() {
    var marks = paged.querySelectorAll('mark.er-find');
    for (var i = marks.length - 1; i >= 0; i--) {
      var mark = marks[i];
      var parent = mark.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
        parent.normalize();
      }
    }
    state.marks = [];
    state.markIndex = -1;
    // normalize() merges and replaces text nodes, so every node reference in
    // charMap is stale after this point. Rebuild it here, otherwise closing
    // search leaves progress/snippets reading a detached text map.
    buildTextMap();
  }

  function find(query) {
    clearMarks();
    if (!query || query.length === 0) {
      post({ type: 'search', count: 0, index: -1 });
      return;
    }
    var lowered = query.toLowerCase();
    var nodes = [];
    for (var i = 0; i < state.charMap.length; i++) {
      nodes.push(state.charMap[i]);
    }
    var found = 0;
    for (var n = 0; n < nodes.length && found < 300; n++) {
      var node = nodes[n].node;
      var text = node.nodeValue || '';
      var loweredText = text.toLowerCase();
      var index = loweredText.indexOf(lowered);
      if (index < 0) {
        continue;
      }
      var fragment = document.createDocumentFragment();
      var cursor = 0;
      while (index >= 0 && found < 300) {
        if (index > cursor) {
          fragment.appendChild(document.createTextNode(text.substring(cursor, index)));
        }
        var mark = document.createElement('mark');
        mark.className = 'er-find';
        mark.appendChild(document.createTextNode(text.substring(index, index + query.length)));
        fragment.appendChild(mark);
        found += 1;
        cursor = index + query.length;
        index = loweredText.indexOf(lowered, cursor);
      }
      if (cursor < text.length) {
        fragment.appendChild(document.createTextNode(text.substring(cursor)));
      }
      if (node.parentNode) {
        node.parentNode.replaceChild(fragment, node);
      }
    }
    state.marks = Array.prototype.slice.call(paged.querySelectorAll('mark.er-find'));
    if (state.marks.length === 0) {
      post({ type: 'search', count: 0, index: -1 });
      return;
    }
    buildTextMap();
    jumpToMark(0);
    post({ type: 'search', count: state.marks.length, index: 1 });
  }

  function offsetForNode(node, localOffset) {
    var entry = state.nodeMap.get(node);
    return entry ? entry.start + localOffset : -1;
  }

  function jumpToMark(index) {
    if (state.marks.length === 0) {
      return;
    }
    state.markIndex = ((index % state.marks.length) + state.marks.length) % state.marks.length;
    for (var i = 0; i < state.marks.length; i++) {
      if (i === state.markIndex) {
        state.marks[i].classList.add('er-find-current');
      } else {
        state.marks[i].classList.remove('er-find-current');
      }
    }
    var mark = state.marks[state.markIndex];
    var textNode = mark.firstChild;
    if (!textNode) {
      return;
    }
    var offset = offsetForNode(textNode, 0);
    if (offset < 0) {
      return;
    }
    if (state.mode === 'paged') {
      goToPage(pageForOffset(offset), offset);
    } else {
      scrollToOffset(offset);
      reportPosition(true);
    }
  }

  function findNext() {
    if (state.marks.length === 0) {
      return;
    }
    jumpToMark(state.markIndex + 1);
    post({ type: 'search', count: state.marks.length, index: state.markIndex + 1 });
  }

  function findPrevious() {
    if (state.marks.length === 0) {
      return;
    }
    jumpToMark(state.markIndex - 1);
    post({ type: 'search', count: state.marks.length, index: state.markIndex + 1 });
  }

  function selectionText() {
    var selection = window.getSelection();
    return selection ? String(selection.toString() || '') : '';
  }

  function clearSelection() {
    var selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
    }
  }

  function onKey(event) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey) {
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
      nextPage();
      event.preventDefault();
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      previousPage();
      event.preventDefault();
    } else if (event.key === 'Home') {
      goToPage(0);
      event.preventDefault();
    } else if (event.key === 'End') {
      goToPage(state.pages - 1);
      event.preventDefault();
    }
  }

  function bindTouch() {
    paged.addEventListener('click', function (event) {
      var target = event.target;
      var anchor = target && target.closest ? target.closest('a') : null;
      if (anchor) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    viewport.addEventListener('touchstart', function (event) {
      if (event.touches.length !== 1) {
        return;
      }
      state.touchX = event.touches[0].clientX;
      state.touchY = event.touches[0].clientY;
      state.touchTime = Date.now();
    }, { passive: true });
    viewport.addEventListener('touchend', function (event) {
      if (event.changedTouches.length !== 1) {
        return;
      }
      var target = event.target;
      if (target && target.closest && target.closest('a')) {
        return;
      }
      var dx = event.changedTouches[0].clientX - state.touchX;
      var dy = event.changedTouches[0].clientY - state.touchY;
      var elapsed = Date.now() - state.touchTime;
      var selection = selectionText();
      if (selection.length > 0) {
        return;
      }
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (state.mode === 'paged' || OPT.tapTurnsPage) {
          if (dx < 0) {
            nextPage();
          } else {
            previousPage();
          }
          return;
        }
      }
      if (OPT.tapTurnsPage) {
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && elapsed < 350) {
          var width = viewport.clientWidth;
          var x = event.changedTouches[0].clientX - viewport.getBoundingClientRect().left;
          if (x < width * 0.3) {
            previousPage();
          } else if (x > width * 0.7) {
            nextPage();
          }
        }
        return;
      }
      if (state.mode === 'scroll' && Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        // Pulling past the top or pushing past the bottom continues into the
        // neighbouring window. The scroll listener alone would miss these
        // gestures because the browser does not move (and fires no scroll
        // event) once the content is already at the edge.
        var max = viewport.scrollHeight - viewport.clientHeight;
        if (dy > 0 && viewport.scrollTop <= 4) {
          if (hasPreviousWindow()) {
            requestWindow('prev');
          }
          return;
        }
        if (dy < 0 && max > 0 && viewport.scrollTop >= max - 4) {
          if (hasNextWindow()) {
            requestWindow('next');
          }
          return;
        }
      }
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && elapsed < 350) {
        var rect = viewport.getBoundingClientRect();
        var localY = event.changedTouches[0].clientY - rect.top;
        // Taps under the overlaid toolbar or progress bar belong to those
        // controls; everything else is a request to show/hide the chrome.
        if (localY < 100 || localY > viewport.clientHeight - 56) {
          return;
        }
        post({ type: 'tap' });
      }
    }, { passive: true });
    viewport.addEventListener('scroll', function () {
      var top = viewport.scrollTop;
      var previous = state.lastScrollTop;
      state.lastScrollTop = top;
      if (state.mode !== 'scroll' || Date.now() < state.scrollSettle) {
        return;
      }
      var max = viewport.scrollHeight - viewport.clientHeight;
      var movedDown = top > previous + 0.5;
      var movedUp = top < previous - 0.5;
      // Only hand over when the reader reaches the very edge while moving
      // outward. Passing near an edge (for example the first scroll event
      // after a window opens at its top) must not bounce to another window.
      if (max > 0 && top >= max - 1 && movedDown && hasNextWindow()) {
        requestWindow('next');
        return;
      }
      if (top <= 0.5 && movedUp && hasPreviousWindow()) {
        requestWindow('prev');
        return;
      }
      clearTimeout(state.scrollTimer);
      state.scrollTimer = setTimeout(function () {
        reportPosition(false);
      }, 450);
    }, { passive: true });
    viewport.addEventListener('wheel', function (event) {
      if (state.mode !== 'paged') {
        return;
      }
      var now = Date.now();
      if (now - state.wheelTime < 320) {
        return;
      }
      var delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (Math.abs(delta) < 8) {
        return;
      }
      state.wheelTime = now;
      event.preventDefault();
      if (delta > 0) {
        nextPage();
      } else {
        previousPage();
      }
    }, { passive: false });
  }

  function setMode(mode, columns) {
    var offset = state.mode === 'paged' ? anchorOffsetOrCurrent() : currentOffset();
    state.mode = mode;
    if (columns) {
      config.columns = columns;
    }
    if (mode === 'scroll') {
      frame.style.overflow = 'visible';
      viewport.style.overflow = 'auto';
      viewport.style.overflowX = 'hidden';
      viewport.style.height = '100%';
      layoutScroll();
      scrollToOffset(offset);
      reportPosition(true);
    } else {
      frame.style.overflow = 'hidden';
      viewport.style.overflow = 'hidden';
      viewport.style.overflowY = 'hidden';
      viewport.scrollTop = 0;
      layout(false);
      goToPage(pageForOffset(offset), offset);
    }
    post({ type: 'diag', message: 'mode ' + mode + ' offset=' + offset + '/' + state.totalChars +
      ' now=' + currentOffset() + ' global=' + globalProgress().toFixed(5) });
    post({ type: 'mode', mode: mode });
  }

  function setTypography(fontSize, lineHeight, margin, theme, fontFamily) {
    var offset = anchorOffsetOrCurrent();
    config.fontSize = fontSize;
    config.lineHeight = lineHeight;
    config.margin = margin;
    config.theme = theme;
    config.fontFamily = fontFamily;
    applyTypography();
    if (state.mode === 'paged') {
      layout(false);
      goToPage(pageForOffset(offset), offset);
    } else {
      layoutScroll();
      scrollToOffset(offset);
    }
    reportPosition(true);
  }

  function setColumns(value) {
    var offset = anchorOffsetOrCurrent();
    config.columns = value;
    if (state.mode === 'paged') {
      layout(false);
      goToPage(pageForOffset(offset), offset);
    }
    reportPosition(true);
  }

  function goToProgress(progress) {
    if (state.totalChars <= 0) {
      return;
    }
    var global = clamp(progress, 0, 1);
    if (global < windowBase() - 0.000001 || global > windowBase() + windowSpan() + 0.000001) {
      requestWindowAt(global);
      return;
    }
    // Rounding matters: reported progress comes from an exact character
    // offset, and flooring the reconstructed offset can land on the previous
    // page when floating-point error makes it one character short.
    var offset = Math.round(localProgressOf(global) * state.totalChars);
    if (state.mode === 'paged') {
      goToPage(pageForOffset(offset), offset);
    } else {
      state.scrollSettle = Date.now() + 700;
      scrollToOffset(offset);
      reportPosition(true);
      post({ type: 'diag', message: 'seek ' + global.toFixed(5) + ' offset=' + offset +
        ' top=' + Math.round(viewport.scrollTop) });
    }
    setAnchorOffset(offset);
  }

  /**
   * Re-measures after the reading pane changed width (sidebar toggled,
   * window resized) and returns to an explicit text position. The position is
   * supplied by the host so a temporary half-page state cannot become the
   * anchor.
   */
  function reflow(progress) {
    var global = typeof progress === 'number' ? clamp(progress, 0, 1) : globalProgress();
    if (global < windowBase() - 0.000001 || global > windowBase() + windowSpan() + 0.000001) {
      requestWindowAt(global);
      return;
    }
    var target = localProgressOf(global);
    if (state.mode === 'scroll') {
      layoutScroll(false);
      scrollToOffset(Math.floor(target * state.totalChars));
      reportPosition(true);
    } else {
      layout(false);
      goToPage(pageForOffset(Math.round(target * state.totalChars)), Math.round(target * state.totalChars));
    }
  }

  function loadLiveConfig() {
    try {
      var bridge = window[OPT.bridgeObject];
      if (OPT.liveConfig && bridge && bridge.getConfig) {
        var raw = bridge.getConfig();
        if (raw && raw.length > 2) {
          var live = JSON.parse(raw);
          if (live && typeof live === 'object') {
            var keys = ['mode', 'columns', 'fontSize', 'lineHeight', 'margin',
              'theme', 'fontFamily', 'textProgress', 'progress', 'locatorText',
              'windowBase', 'windowSpan'];
            for (var i = 0; i < keys.length; i++) {
              if (live[keys[i]] !== undefined) {
                config[keys[i]] = live[keys[i]];
              }
            }
          }
        }
      }
    } catch (error) {
    }
    state.mode = config.mode === 'scroll' ? 'scroll' : 'paged';
    state.columns = config.columns || 1;
  }

  function revealPage() {
    if (!state.booted) {
      state.booted = true;
      paged.style.visibility = 'visible';
    }
  }

  function setup() {
    frame = document.getElementById('er-frame');
    viewport = document.getElementById('er-viewport');
    paged = document.getElementById('er-paged');
    if (!frame || !viewport || !paged) {
      return;
    }
    try {
      loadLiveConfig();
      applyTypography();
      bindTouch();
      document.addEventListener('keydown', onKey);
      window.addEventListener('resize', debounce(function () {
        if (viewport.clientWidth === state.viewWidth &&
          viewport.clientHeight === state.viewHeight) {
          return;
        }
        layout(true);
      }, 200));
      if (state.mode === 'scroll') {
        viewport.style.overflowY = 'auto';
        layoutScroll();
      } else {
        layout(false);
      }
      revealPage();
      // The first layout can run before the CJK font is ready, which slightly
      // changes the line metrics. Re-flow once metrics settle so the page count
      // shown on screen is the final one. The 450ms fallback only runs if
      // fonts.ready has not settled yet, avoiding a third full-book layout.
      var fontsSettled = false;
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(function () {
          if (fontsSettled) {
            return;
          }
          fontsSettled = true;
          layout(true);
        });
        setTimeout(function () {
          if (fontsSettled) {
            return;
          }
          fontsSettled = true;
          layout(true);
        }, 450);
      } else {
        setTimeout(function () {
          layout(true);
        }, 120);
      }
      var sections = 0;
      var textLength = 0;
      try {
        sections = document.querySelectorAll ? document.querySelectorAll('section').length : 0;
        textLength = document.body ? document.body.textContent.length : 0;
      } catch (error) {
      }
      post({ type: 'diag', message: 'setup viewport=' + viewport.clientWidth + 'x' + viewport.clientHeight +
        ' mode=' + state.mode + ' sections=' + sections +
        ' text=' + textLength + ' pages=' + state.pages +
        ' at=' + Math.round(now()) + 'ms' });
      post({ type: 'ready' });
      reportPosition(true);
    } catch (error) {
      paged.style.visibility = 'visible';
      post({ type: 'error', message: String(error && error.message ? error.message : error) });
    }
  }

  window[OPT.pagerObject] = {
    nextPage: nextPage,
    previousPage: previousPage,
    goToPage: goToPage,
    goToAnchor: goToAnchor,
    setMode: setMode,
    setTypography: setTypography,
    setColumns: setColumns,
    goToProgress: goToProgress,
    reflow: reflow,
    find: find,
    findNext: findNext,
    findPrevious: findPrevious,
    clearMarks: clearMarks,
    selectionText: selectionText,
    clearSelection: clearSelection,
    currentSnippet: topSnippetLong,
    pageInfo: pageInfo,
    capture: function () {
      return { progress: globalProgress(), page: state.page + 1, pages: state.pages,
        windowBase: windowBase(), windowSpan: windowSpan() };
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
`;
  function jsonString(value) {
    let out = '"';
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      const ch = value.charAt(i);
      if (ch === '"' || ch === "\\") {
        out += "\\" + ch;
      } else if (code === 10) {
        out += "\\n";
      } else if (code === 13) {
        out += "\\r";
      } else if (code === 9) {
        out += "\\t";
      } else if (code < 32) {
        const hex = code.toString(16);
        for (let pad = hex.length; pad < 4; pad++) {
          out += "0";
        }
        out += "\\u" + hex;
      } else {
        out += ch;
      }
    }
    return out + '"';
  }
  function jsonBoolean(value) {
    return value ? "true" : "false";
  }
  function optionsJson(options) {
    return '{"bridgeObject":' + jsonString(options.bridgeObject) + ',"pagerObject":' + jsonString(options.pagerObject) + ',"windowing":' + jsonBoolean(options.windowing) + ',"liveConfig":' + jsonBoolean(options.liveConfig) + ',"tapTurnsPage":' + jsonBoolean(options.tapTurnsPage) + ',"animatePageTurn":' + jsonBoolean(options.animatePageTurn) + ',"reserveChromeInset":' + jsonBoolean(options.reserveChromeInset) + "}";
  }
  function buildReaderScript(options) {
    return READER_SCRIPT_SOURCE.split(OPTIONS_PLACEHOLDER).join(optionsJson(options));
  }
  var SHARED_READER_SCRIPT = buildReaderScript(DEFAULT_READER_SCRIPT_OPTIONS);

  // packages/core/src/main/ets/storage/LibraryRecovery.ts
  var LibraryRecoveryPlan = class {
    constructor() {
      /** Which file the shelf is loaded from. */
      __publicField(this, "source", "empty");
      /** The raw JSON to parse; empty when there is nothing usable. */
      __publicField(this, "raw", "");
      /** User-facing explanation; empty when nothing went wrong. */
      __publicField(this, "warning", "");
      /** Whether the damaged primary file must be kept aside before writing. */
      __publicField(this, "preserveCorruptPrimary", false);
    }
  };
  var LibraryRecoveryCandidate = class {
    constructor() {
      __publicField(this, "source", "primary");
      __publicField(this, "raw", null);
    }
  };
  var RECOVERY_ORDER = ["primary", "backup", "renamebak"];
  function candidatePriority(source) {
    const index = RECOVERY_ORDER.indexOf(source);
    return index >= 0 ? index : RECOVERY_ORDER.length;
  }
  function isValidLibraryJson(raw) {
    if (raw === null || raw.trim().length === 0) {
      return false;
    }
    try {
      const root = JsonCodec.parse(raw);
      if (root.kind !== 0 /* OBJECT */) {
        return false;
      }
      const books = root.get("books");
      return books !== null && books.kind === 1 /* ARRAY */;
    } catch (error) {
      return false;
    }
  }
  function chooseLibraryRecoveryCandidate(candidates) {
    const plan = new LibraryRecoveryPlan();
    let primaryRaw = null;
    for (let i = 0; i < candidates.length; i++) {
      if (candidates[i].source === "primary") {
        primaryRaw = candidates[i].raw;
      }
    }
    let found = false;
    let bestPriority = RECOVERY_ORDER.length + 1;
    let bestSource = "";
    let bestRaw = "";
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      const raw = candidate.raw;
      if (raw === null || !isValidLibraryJson(raw)) {
        continue;
      }
      const priority = candidatePriority(candidate.source);
      if (priority < bestPriority) {
        found = true;
        bestPriority = priority;
        bestSource = candidate.source;
        bestRaw = raw;
      }
    }
    if (!found) {
      plan.source = "empty";
      plan.raw = "";
      plan.preserveCorruptPrimary = primaryRaw !== null;
      plan.warning = primaryRaw !== null ? "\u4E66\u5E93\u6587\u4EF6\u635F\u574F\uFF0C\u5DF2\u4FDD\u7559\u5907\u4EFD" : "";
      return plan;
    }
    plan.source = bestSource;
    plan.raw = bestRaw;
    if (bestSource === "primary") {
      return plan;
    }
    plan.preserveCorruptPrimary = primaryRaw !== null;
    if (bestSource === "renamebak") {
      plan.warning = primaryRaw !== null ? "\u4E66\u5E93\u6587\u4EF6\u635F\u574F\uFF0C\u5DF2\u4ECE\u5199\u5165\u4E2D\u65AD\u7684\u5907\u4EFD\u6062\u590D\uFF1B\u539F\u6587\u4EF6\u5DF2\u4FDD\u7559\u5907\u4EFD" : "\u4E66\u5E93\u4E3B\u6587\u4EF6\u7F3A\u5931\uFF0C\u5DF2\u4ECE\u5199\u5165\u4E2D\u65AD\u7684\u5907\u4EFD\u6062\u590D";
    } else {
      plan.warning = primaryRaw !== null ? "\u4E66\u5E93\u6587\u4EF6\u635F\u574F\uFF0C\u5DF2\u4ECE\u5907\u4EFD\u6062\u590D\uFF1B\u539F\u6587\u4EF6\u5DF2\u4FDD\u7559\u5907\u4EFD" : "\u4E66\u5E93\u4E3B\u6587\u4EF6\u7F3A\u5931\uFF0C\u5DF2\u4ECE\u5907\u4EFD\u6062\u590D";
    }
    return plan;
  }
  function chooseLibraryRecovery(primaryRaw, backupRaw) {
    const primary = new LibraryRecoveryCandidate();
    primary.source = "primary";
    primary.raw = primaryRaw;
    const backup = new LibraryRecoveryCandidate();
    backup.source = "backup";
    backup.raw = backupRaw;
    return chooseLibraryRecoveryCandidate([primary, backup]);
  }
  function shouldPreserveCorruptInBak(backupRaw) {
    return !isValidLibraryJson(backupRaw);
  }
  function corruptLibraryFileName(libraryPath, timestamp) {
    return libraryPath + ".corrupt-" + timestamp;
  }
  function brokenLibraryFileName(libraryPath) {
    return libraryPath + ".broken";
  }
  function backupLibraryFileName(libraryPath) {
    return libraryPath + ".bak";
  }
  function renameBackupLibraryFileName(libraryPath) {
    return libraryPath + ".renamebak";
  }

  // packages/core/src/main/ets/reader/MacPagerScript.ts
  var DEFAULT_MAC_PAGER_SCRIPT_OPTIONS = {
    styleScript: "",
    fallbackProgress: 0,
    textFraction: 0,
    hasTextFraction: false,
    needleLiteral: '""',
    hasAnchor: false,
    pageMode: "scroll"
  };
  var MAC_PAGER_SCRIPT_TEMPLATE = `(function () {
  __ER_MAC_STYLE_SCRIPT__
  var fallbackProgress = __ER_MAC_FALLBACK_PROGRESS__;
  var initialTextFraction = __ER_MAC_TEXT_FRACTION__;
  var initialNeedle = __ER_MAC_NEEDLE_LITERAL__;
  var hasAnchor = __ER_MAC_HAS_ANCHOR__;
  var initialPageMode = "__ER_MAC_PAGE_MODE__";
  var readerPager = null;

  var normalize = function (value) {
    return (value || '').replace(/\\s+/g, ' ').trim();
  };

  // The phone measures positions in characters, the WebView scrolls
  // by rendered height. Flatten the rendered page back into text -
  // inserting the same newlines the sync's text model uses for block
  // boundaries - so the two metrics can be converted exactly.
  var readerTextIndex = null;
  var buildReaderTextIndex = function () {
    if (readerTextIndex) { return readerTextIndex; }
    var root = document.querySelector('.page') || document.body;
    var parts = [];
    var entries = [];
    var starts = new Map();
    var length = 0;
    var blockTags = /^(P|DIV|H1|H2|H3|H4|H5|H6|LI|TR)$/;
    var append = function (value) {
      if (!value) { return; }
      parts.push(value);
      length += value.length;
    };
    var walk = function (element) {
      var child = element.firstChild;
      while (child) {
        if (child.nodeType === 3) {
          var nodeValue = child.nodeValue || '';
          if (nodeValue.length > 0) {
            entries.push({ node: child, start: length });
            starts.set(child, length);
            append(nodeValue);
          }
        } else if (child.nodeType === 1) {
          var tag = child.tagName;
          if (tag !== 'SCRIPT' && tag !== 'STYLE' && tag !== 'NOSCRIPT' && tag !== 'TEMPLATE') {
            if (tag === 'BR') {
              append('\\n');
            } else {
              walk(child);
              if (blockTags.test(tag)) {
                // TXT paragraphs were split at blank lines for layout; give
                // each paragraph the same two newlines the raw text had so
                // textProgress keeps matching the sync's character model.
                append(tag === 'P' && root.classList && root.classList.contains('txt') ? '\\n\\n' : '\\n');
              }
            }
          }
        }
        child = child.nextSibling;
      }
    };
    walk(root);
    readerTextIndex = {
      entries: entries,
      starts: starts,
      length: length,
      text: parts.join(''),
      normText: null,
      wsNormPos: null,
      wsRawStart: null,
      wsLen: null,
      wsExtraPrefix: null,
      totalExtra: 0,
      trimStart: 0
    };
    return readerTextIndex;
  };

  // The first line of a page does not always start right under the top
  // margin: headings and paragraph margins push it down a little. Offer
  // several candidate points so the caret probe lands inside the first
  // line even when its text starts with an indent.
  var readerTopPoints = function () {
    if (readerPager) {
      var pagedPoints = readerPager.topPoints ? readerPager.topPoints() : null;
      if (pagedPoints && pagedPoints.length) { return pagedPoints; }
      var pagedPoint = readerPager.topPoint();
      if (pagedPoint) { return [pagedPoint]; }
    }
    var root = document.querySelector('.page') || document.body;
    var rootRect = root.getBoundingClientRect();
    return [{
      x: Math.min(window.innerWidth - 8, Math.max(8, rootRect.left + 48)),
      y: 16
    }];
  };

  var readerTopRange = function () {
    var points = readerTopPoints();
    var first = null;
    for (var i = 0; i < points.length; i++) {
      var range = document.caretRangeFromPoint
        ? document.caretRangeFromPoint(points[i].x, points[i].y)
        : null;
      if (!range || !range.startContainer) { continue; }
      if (!first) { first = range; }
      if (range.startContainer.nodeType === 3) { return range; }
    }
    return first;
  };

  var textRectForFraction = function (fraction) {
    var index = buildReaderTextIndex();
    if (index.length <= 0 || !index.entries.length) { return null; }
    var clamped = Math.min(Math.max(fraction, 0), 1);
    var target = Math.round(clamped * (index.length - 1));
    var entries = index.entries;
    var lo = 0;
    var hi = entries.length - 1;
    var best = entries[0];
    while (lo <= hi) {
      var mid = Math.floor((lo + hi) / 2);
      if (entries[mid].start <= target) {
        best = entries[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    var nodeValue = best.node.nodeValue || '';
    if (!nodeValue.length) { return null; }
    var offset = Math.min(Math.max(target - best.start, 0), nodeValue.length - 1);
    try {
      var range = document.createRange();
      range.setStart(best.node, offset);
      range.setEnd(best.node, Math.min(offset + 1, nodeValue.length));
      var rect = range.getBoundingClientRect();
      if (rect && rect.height > 0) {
        return rect;
      }
      var parent = best.node.parentElement;
      if (parent) {
        return parent.getBoundingClientRect();
      }
    } catch (e) {}
    return null;
  };

  var textFractionAtTop = function () {
    var index = buildReaderTextIndex();
    if (index.length <= 0) { return null; }
    var range = readerTopRange();
    if (!range || !range.startContainer) { return null; }
    var node = range.startContainer;
    if (node.nodeType !== 3) {
      var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
      node = walker.nextNode();
      if (!node) { return null; }
      var nodeStart = index.starts.get(node);
      if (nodeStart === undefined) { return null; }
      return Math.min(1, Math.max(0, nodeStart / index.length));
    }
    var start = index.starts.get(node);
    if (start === undefined) { return null; }
    var offset = start + range.startOffset;
    return Math.min(1, Math.max(0, offset / index.length));
  };

  var topSnippet = function () {
    var range = readerTopRange();
    if (!range || !range.startContainer || range.startContainer.nodeType !== 3) {
      return '';
    }
    var node = range.startContainer;
    var value = node.nodeValue || '';
    var start = range.startOffset;
    while (start < value.length && /\\s/.test(value.charAt(start))) { start++; }
    var out = value.slice(start, start + 12);
    if (out.replace(/\\s+/g, '').length < 4) {
      var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      walker.currentNode = node;
      out = '';
      var offset = start;
      var current = node;
      while (current && out.length < 12) {
        out += (current.nodeValue || '').slice(offset);
        offset = 0;
        var next = walker.nextNode();
        if (next && current.parentElement !== next.parentElement) { out += ' '; }
        current = next;
      }
    }
    return out.replace(/\\s+/g, ' ').trim().slice(0, 12);
  };

  var textRect = function (element, rawIndex, length) {
    var walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
    var consumed = 0;
    var startNode = null;
    var startOffset = 0;
    var endNode = null;
    var endOffset = 0;
    var node;
    while ((node = walker.nextNode())) {
      var len = node.nodeValue ? node.nodeValue.length : 0;
      if (!startNode && rawIndex < consumed + len) {
        startNode = node;
        startOffset = rawIndex - consumed;
      }
      if (startNode && rawIndex + length <= consumed + len) {
        endNode = node;
        endOffset = rawIndex + length - consumed;
        break;
      }
      consumed += len;
    }
    if (!startNode || !endNode) { return null; }
    try {
      var range = document.createRange();
      range.setStart(startNode, startOffset);
      range.setEnd(endNode, endOffset);
      return range.getBoundingClientRect();
    } catch (e) {
      return null;
    }
  };

  var elementTextFraction = function (element, rawIndex) {
    var index = buildReaderTextIndex();
    if (index.length <= 0) { return null; }
    var walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
    var first = walker.nextNode();
    if (!first) { return null; }
    var start = index.starts.get(first);
    if (start === undefined) { return null; }
    return Math.min(1, Math.max(0, (start + rawIndex) / index.length));
  };

  var ensureNormalizedTextIndex = function (index) {
    if (index.normText !== null) { return; }
    var raw = index.text || '';
    var norm = raw.replace(/\\s+/g, ' ').replace(/^\\s+|\\s+$/g, '');
    var wsNormPos = [];
    var wsRawStart = [];
    var wsLen = [];
    var wsExtraPrefix = [];
    var trimStart = 0;
    while (trimStart < raw.length && /\\s/.test(raw.charAt(trimStart))) { trimStart++; }
    var re = /\\s+/g;
    re.lastIndex = trimStart;
    var m;
    var extraSoFar = 0;
    while ((m = re.exec(raw)) !== null) {
      var mStart = m.index;
      var len = m[0].length;
      // Ignore trailing whitespace stripped from the normalized string.
      if (mStart + len >= raw.length || mStart < trimStart) { continue; }
      wsRawStart.push(mStart);
      wsLen.push(len);
      wsNormPos.push(mStart - trimStart - extraSoFar);
      wsExtraPrefix.push(extraSoFar);
      extraSoFar += (len - 1);
    }
    index.normText = norm;
    index.wsNormPos = wsNormPos;
    index.wsRawStart = wsRawStart;
    index.wsLen = wsLen;
    index.wsExtraPrefix = wsExtraPrefix;
    index.totalExtra = extraSoFar;
    index.trimStart = trimStart;
  };

  var normToRawOffset = function (index, normOffset) {
    var wsNormPos = index.wsNormPos || [];
    var lo = 0;
    var hi = wsNormPos.length - 1;
    var best = -1;
    while (lo <= hi) {
      var mid = Math.floor((lo + hi) / 2);
      if (wsNormPos[mid] <= normOffset) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (best >= 0 && wsNormPos[best] === normOffset) {
      return index.wsRawStart[best];
    }
    if (best >= 0) {
      var extraAfter = index.wsExtraPrefix[best] + index.wsLen[best] - 1;
      return normOffset + (index.trimStart || 0) + extraAfter;
    }
    return normOffset + (index.trimStart || 0);
  };

  var entryForOffset = function (entries, charOffset) {
    if (!entries.length) { return null; }
    var lo = 0;
    var hi = entries.length - 1;
    var best = entries.length - 1;
    while (lo <= hi) {
      var mid = Math.floor((lo + hi) / 2);
      if (entries[mid].start <= charOffset) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    // Offsets landing on a synthetic block separator map to the next text
    // node; the scan is bounded so lookup stays O(log N).
    var steps = 0;
    while (best < entries.length - 1 && steps < 8) {
      var len = (entries[best].node.nodeValue || '').length;
      if (charOffset < entries[best].start + len) { break; }
      best += 1;
      steps += 1;
    }
    return entries[best];
  };

  var rectForRawSpan = function (index, rawStart, rawLength) {
    var rawEnd = Math.min(index.length, rawStart + Math.max(1, rawLength));
    var startEntry = entryForOffset(index.entries, rawStart);
    var endEntry = entryForOffset(index.entries, Math.max(rawStart, rawEnd - 1));
    if (!startEntry || !endEntry) { return null; }
    var startNode = startEntry.node;
    var endNode = endEntry.node;
    var startNodeLength = (startNode.nodeValue || '').length;
    var endNodeLength = (endNode.nodeValue || '').length;
    var startOffset = Math.min(Math.max(rawStart - startEntry.start, 0), Math.max(0, startNodeLength - 1));
    var endOffset = Math.min(Math.max(rawEnd - endEntry.start, 0), endNodeLength);
    if (startNode === endNode && endOffset <= startOffset) {
      endOffset = Math.min(startNodeLength, startOffset + 1);
    }
    try {
      var range = document.createRange();
      range.setStart(startNode, startOffset);
      range.setEnd(endNode, endOffset);
      var rect = range.getBoundingClientRect();
      if (rect) { return rect; }
    } catch (e) {}
    var parent = startNode.parentElement;
    if (parent) {
      var fallback = parent.getBoundingClientRect();
      if (fallback) {
        return {
          top: fallback.top,
          left: fallback.left,
          width: fallback.width,
          height: Math.max(1, fallback.height || 1)
        };
      }
    }
    return null;
  };

  // Locates \`needle\` through the shared character index instead of forcing
  // layout text on thousands of block elements. Exact matches run straight on
  // the cached raw string via native indexOf; only when whitespace differs do
  // we fall back to a lazily built normalized string with compact run tables.
  // Candidate ranking is arithmetic and only the winner touches a Range rect.
  var anchorRect = function (needle, expected) {
    var target = normalize(needle);
    if (!target) { return null; }
    var index = buildReaderTextIndex();
    if (index.length <= 0 || !index.entries.length) { return null; }

    var raw = index.text || '';
    var rawStart = -1;
    var bestDistance = Infinity;
    if (needle && needle.length > 0 && raw.indexOf(needle) >= 0) {
      var from = 0;
      while (from <= raw.length - needle.length) {
        var at = raw.indexOf(needle, from);
        if (at < 0) { break; }
        var dist = Math.abs(at / index.length - expected);
        if (dist < bestDistance) {
          bestDistance = dist;
          rawStart = at;
          if (dist === 0) { break; }
        }
        from = at + Math.max(1, needle.length);
      }
      if (rawStart >= 0) {
        return rectForRawSpan(index, rawStart, needle.length);
      }
    }

    ensureNormalizedTextIndex(index);
    var normText = index.normText || '';
    if (!normText.length || target.length > normText.length) { return null; }

    rawStart = -1;
    bestDistance = Infinity;
    var searchFrom = 0;
    while (searchFrom <= normText.length - target.length) {
      var found = normText.indexOf(target, searchFrom);
      if (found < 0) { break; }
      var rawPos = normToRawOffset(index, found);
      var estFraction = rawPos / index.length;
      var distance = Math.abs(estFraction - expected);
      if (distance < bestDistance) {
        bestDistance = distance;
        rawStart = rawPos;
        if (distance === 0) { break; }
      }
      searchFrom = found + Math.max(1, target.length);
    }
    if (rawStart < 0 || rawStart >= index.length) { return null; }

    var rawLength = 0;
    var counted = 0;
    var previousSpace = false;
    while (rawStart + rawLength < raw.length && counted < target.length) {
      var current = raw.charAt(rawStart + rawLength);
      if (/\\s/.test(current)) {
        if (!previousSpace) { counted++; previousSpace = true; }
      } else {
        counted++;
        previousSpace = false;
      }
      rawLength++;
    }
    return rectForRawSpan(index, rawStart, rawLength);
  };

  // MARK: Pager

  readerPager = (function () {
    var P = {};
    var state = {
      mode: initialPageMode,
      wrapper: null,
      viewport: null,
      metrics: null,
      pages: 1,
      page: 0,
      lastTextFraction: null,
      wheelAt: 0,
      reportTimer: null,
      resizeTimer: null,
      verticalRecheckTimer: null,
      verticalRoot: null,
      scrollRoot: null,
      zones: null,
      interactions: false,
      ready: false,
      silent: false
    };

    var ensureStyle = function () {
      if (document.getElementById('intel-pager-style')) { return; }
      var style = document.createElement('style');
      style.id = 'intel-pager-style';
      style.textContent = [
        'html.intel-paged, body.intel-paged { overflow: hidden !important; height: 100% !important; }',
        'body.intel-paged { margin: 0 !important; padding: 0 !important; max-width: none !important; }',
        'html.intel-paged { margin: 0 !important; padding: 0 !important; }',
        'body.intel-paged .intel-paged-root .page, body.intel-paged .intel-paged-root.page { max-width: none !important; margin: 0 !important; padding: 0 !important; }',
        'body.intel-paged .intel-paged-root img { max-height: var(--intel-page-height); width: auto; max-width: 100%; }',
        'body.intel-paged .intel-paged-root pre { white-space: pre-wrap !important; overflow: visible !important; overflow-wrap: break-word; }',
        'body.intel-paged .intel-paged-root pre, body.intel-paged .intel-paged-root img { break-inside: avoid; -webkit-column-break-inside: avoid; }',
        'body.intel-paged .intel-paged-root h1, body.intel-paged .intel-paged-root h2, body.intel-paged .intel-paged-root h3, body.intel-paged .intel-paged-root h4, body.intel-paged .intel-paged-root h5, body.intel-paged .intel-paged-root h6 { break-after: avoid; }',
        '#intel-paged-viewport { scrollbar-width: none; -ms-overflow-style: none; }',
        '#intel-paged-viewport::-webkit-scrollbar { width: 0; height: 0; display: none; }',
        '.intel-turn-zone:hover .intel-turn-arrow { opacity: 0.5 !important; }',
        'html.intel-vertical { overflow-y: auto !important; }',
        'html.intel-vertical body { margin: 0 !important; padding-left: 0 !important; padding-right: 0 !important; padding-bottom: 0 !important; max-width: none !important; }',
        'html.intel-vertical body .page { max-width: none !important; margin-left: 0 !important; margin-right: 0 !important; padding-left: 0 !important; padding-right: 0 !important; padding-bottom: 0 !important; }',
        'html.intel-vertical img { max-height: var(--intel-page-height); width: auto; max-width: 100%; }',
        'html.intel-vertical pre { white-space: pre-wrap !important; overflow: visible !important; overflow-wrap: break-word; }',
        'html.intel-vertical .intel-vertical-column, html.intel-vertical body .intel-vertical-column { box-sizing: content-box !important; width: var(--intel-column-width) !important; margin-left: auto !important; margin-right: auto !important; padding-top: var(--intel-column-top) !important; }',
        // Scroll mode keeps the same text column as the paged modes: the
        // publisher's side padding is dropped and the content is centred at
        // the paged width, so switching modes never rewraps a line.
        'html.intel-scroll body { margin: 0 !important; padding-left: 0 !important; padding-right: 0 !important; max-width: none !important; }',
        'html.intel-scroll body .page { max-width: none !important; margin-left: 0 !important; margin-right: 0 !important; padding-left: 0 !important; padding-right: 0 !important; }',
        'html.intel-scroll .intel-scroll-column, html.intel-scroll body .intel-scroll-column { box-sizing: content-box !important; width: var(--intel-column-width) !important; max-width: var(--intel-column-width) !important; margin-left: auto !important; margin-right: auto !important; padding-top: var(--intel-column-top) !important; padding-bottom: var(--intel-column-bottom) !important; }'
      ].join('\\n');
      document.head.appendChild(style);
    };

    var ensureViewport = function () {
      if (state.viewport && document.body.contains(state.viewport)) { return state.viewport; }
      var viewport = document.createElement('div');
      viewport.id = 'intel-paged-viewport';
      viewport.setAttribute('data-intel-overlay', '1');
      viewport.style.cssText =
        'position:fixed;left:0;top:0;width:100%;height:100%;box-sizing:border-box;' +
        'overflow-x:auto;overflow-y:hidden;overscroll-behavior:contain;';
      // The page label must follow native scrolling (smooth turns, any
      // interrupted animation) without re-reporting the reading position.
      viewport.addEventListener('scroll', function () {
        if (state.mode !== 'horizontal' || !state.metrics) { return; }
        var page = Math.round(viewport.scrollLeft / state.metrics.step);
        page = Math.max(0, Math.min(state.pages - 1, page));
        if (page !== state.page) {
          state.page = page;
          postIndicator();
        }
      }, { passive: true });
      document.body.appendChild(viewport);
      state.viewport = viewport;
      return viewport;
    };

    var isOverlayNode = function (node) {
      return node.nodeType === 1 && node.hasAttribute && node.hasAttribute('data-intel-overlay');
    };

    var ensureWrapper = function () {
      if (state.wrapper && document.body.contains(state.wrapper)) {
        var currentViewport = ensureViewport();
        if (state.wrapper.parentNode !== currentViewport) {
          currentViewport.appendChild(state.wrapper);
        }
        return state.wrapper;
      }
      var wrapper = document.createElement('div');
      wrapper.className = 'intel-paged-root';
      var children = Array.prototype.slice.call(document.body.childNodes);
      for (var i = 0; i < children.length; i++) {
        if (isOverlayNode(children[i])) { continue; }
        wrapper.appendChild(children[i]);
      }
      var viewport = ensureViewport();
      viewport.appendChild(wrapper);
      state.wrapper = wrapper;
      return wrapper;
    };

    // WebKit leaves the scroll container's padding out of the scrollable
    // overflow, so the last column could not reach its own left edge.
    // An absolutely positioned spacer after the last column provides the
    // right-hand margin and the missing scroll room.
    var rightSpacer = null;
    var ensureRightSpacer = function (viewport) {
      if (rightSpacer && rightSpacer.parentNode === viewport) { return rightSpacer; }
      rightSpacer = document.createElement('div');
      rightSpacer.setAttribute('data-intel-overlay', '1');
      rightSpacer.style.cssText =
        'position:absolute;top:0;left:0;width:1px;height:1px;pointer-events:none;';
      viewport.appendChild(rightSpacer);
      return rightSpacer;
    };

    var removeRightSpacer = function () {
      if (rightSpacer && rightSpacer.parentNode) {
        rightSpacer.parentNode.removeChild(rightSpacer);
      }
      rightSpacer = null;
    };

    // Vertical pages share the horizontal page frame: the same text column
    // width and the same page height, with the side/top margins left blank.
    // Switching between the two paged modes then keeps the same page of
    // text instead of reflowing to the full window width.
    var applyVerticalFrame = function (metrics) {
      ensureStyle();
      var root = document.querySelector('.page') || document.body;
      if (state.verticalRoot && state.verticalRoot !== root) {
        state.verticalRoot.classList.remove('intel-vertical-column');
      }
      document.documentElement.classList.add('intel-vertical');
      root.classList.add('intel-vertical-column');
      state.verticalRoot = root;
      document.documentElement.style.setProperty('--intel-column-width', metrics.width + 'px');
      document.documentElement.style.setProperty('--intel-column-top', metrics.marginY + 'px');
      document.documentElement.style.setProperty('--intel-page-height', metrics.height + 'px');
    };

    var removeVerticalFrame = function () {
      document.documentElement.classList.remove('intel-vertical');
      if (state.verticalRoot) {
        state.verticalRoot.classList.remove('intel-vertical-column');
        state.verticalRoot = null;
      }
      document.documentElement.style.removeProperty('--intel-column-width');
      document.documentElement.style.removeProperty('--intel-column-top');
      document.documentElement.style.removeProperty('--intel-page-height');
    };

    // Scroll mode is continuous, but it still shows the very same text
    // column as the two paged modes: same width, same centring, same top
    // inset. Only the vertical flow (and the lack of page steps) differs.
    var applyScrollFrame = function (metrics) {
      ensureStyle();
      var root = document.querySelector('.page') || document.body;
      if (state.scrollRoot && state.scrollRoot !== root) {
        state.scrollRoot.classList.remove('intel-scroll-column');
      }
      document.documentElement.classList.add('intel-scroll');
      root.classList.add('intel-scroll-column');
      state.scrollRoot = root;
      state.metrics = metrics;
      document.documentElement.style.setProperty('--intel-column-width', metrics.width + 'px');
      document.documentElement.style.setProperty('--intel-column-top', metrics.marginY + 'px');
      document.documentElement.style.setProperty(
        '--intel-column-bottom', Math.max(96, metrics.marginY * 2) + 'px'
      );
    };

    var removeScrollFrame = function () {
      document.documentElement.classList.remove('intel-scroll');
      if (state.scrollRoot) {
        state.scrollRoot.classList.remove('intel-scroll-column');
        state.scrollRoot = null;
      }
      document.documentElement.style.removeProperty('--intel-column-width');
      document.documentElement.style.removeProperty('--intel-column-top');
      document.documentElement.style.removeProperty('--intel-column-bottom');
    };

    var computeMetrics = function () {
      var viewportWidth = window.innerWidth;
      var viewportHeight = window.innerHeight;
      var width = Math.min(760, viewportWidth - 96);
      if (width < 280) { width = Math.max(200, viewportWidth - 48); }
      width = Math.round(width);
      var marginX = Math.round((viewportWidth - width) / 2);
      var marginY = Math.max(28, Math.min(56, Math.round(viewportHeight * 0.06)));
      var height = Math.max(200, viewportHeight - marginY * 2);
      return {
        viewportWidth: viewportWidth,
        viewportHeight: viewportHeight,
        width: width,
        marginX: marginX,
        marginY: marginY,
        height: height,
        gap: viewportWidth - width,
        step: viewportWidth
      };
    };

    // The text column keeps its page metrics after the window widens
    // without changing the column itself (the sidebar sliding out), so
    // its live distance from the window edge is not metrics.marginX any
    // more. Caret probes and click bands must follow the visible margin.
    var visibleMarginX = function (metrics) {
      var frameWidth = Math.min(window.innerWidth, Math.max(1, metrics.viewportWidth));
      var frameLeft = Math.round((window.innerWidth - frameWidth) / 2);
      return Math.max(0, frameLeft + metrics.marginX);
    };

    // Keep the page window exactly one frozen page step wide. When the
    // text width and page height are unchanged there is nothing to
    // re-columnise: sliding this frame to the window centre puts the
    // text where a full relayout would, while its own clipping keeps
    // the next column hidden during the transition.
    var applyViewportFrame = function (metrics) {
      var viewport = ensureViewport();
      var windowWidth = window.innerWidth;
      var frameWidth = Math.min(windowWidth, Math.max(1, metrics.viewportWidth));
      viewport.style.left = Math.round((windowWidth - frameWidth) / 2) + 'px';
      viewport.style.width = frameWidth + 'px';
    };

    // Vertical page mode: the screen height rarely lines up with the text
    // grid, so stepping by a plain screen height slices the boundary line in
    // half. Build the pages from the real line boxes instead and always
    // start a page at the top of a line; whatever does not fit leaves a
    // small blank strip at the bottom of the previous page.
    var verticalPages = null;
    var verticalLineBoxes = null;
    var verticalFingerprint = null;
    var invalidateVerticalPages = function () {
      verticalPages = null;
      verticalLineBoxes = null;
      verticalFingerprint = null;
    };

    // WebKit can settle a late line-metric change (font fallback for a rare
    // glyph, a scrollbar, a lazy image) after the pages were measured. The
    // real line grid then sits a few pixels above the stored starts and the
    // boundary line gets sliced again. Content height is a cheap fingerprint
    // of that drift: when it moves, the pages are rebuilt from the current
    // line boxes before the next turn or mask update.
    var contentHeight = function () {
      var total = document.documentElement.scrollHeight;
      if (tailSpacer) {
        var spacerRect = tailSpacer.getBoundingClientRect();
        if (spacerRect.height > 0) { total -= spacerRect.height; }
      }
      return Math.round(total);
    };

    var layoutFingerprint = function () {
      // Only the text grid moves the line boxes. A window-width change
      // that leaves the fixed column untouched (sidebar toggle) must not
      // discard the vertical page starts and re-measure the book.
      var metrics = computeMetrics();
      return metrics.width + 'x' + metrics.height + '|' + contentHeight();
    };

    // Merge overlapping rectangles (a heading's inline boxes, a link that
    // spans several lines, an image next to a caption) into the real visual
    // line grid. Coordinates are relative to the passed origin.
    var mergeLineRects = function (raw) {
      raw.sort(function (a, b) { return a.top - b.top || a.bottom - b.bottom; });
      var lines = [];
      for (var j = 0; j < raw.length; j++) {
        var current = raw[j];
        var last = lines.length ? lines[lines.length - 1] : null;
        if (last && (current.top - last.top < 8 || current.top < last.bottom - 1)) {
          last.bottom = Math.max(last.bottom, current.bottom);
        } else {
          lines.push({ top: current.top, bottom: current.bottom });
        }
      }
      return lines;
    };

    var collectLineBoxes = function () {
      var root = document.querySelector('.page') || document.body;
      var raw = [];
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        if (!(node.nodeValue || '').trim()) { continue; }
        var range = document.createRange();
        range.selectNodeContents(node);
        var rects = range.getClientRects();
        for (var i = 0; i < rects.length; i++) {
          var rect = rects[i];
          if (rect.width < 1 || rect.height < 1) { continue; }
          raw.push({
            top: rect.top + window.scrollY,
            bottom: rect.bottom + window.scrollY
          });
        }
      }
      var media = root.querySelectorAll('img, svg, video, canvas');
      for (var m = 0; m < media.length; m++) {
        var mediaRect = media[m].getBoundingClientRect();
        if (mediaRect.width < 1 || mediaRect.height < 1) { continue; }
        raw.push({
          top: mediaRect.top + window.scrollY,
          bottom: mediaRect.bottom + window.scrollY
        });
      }
      return mergeLineRects(raw);
    };

    // Horizontal columns and vertical pages must hold the same text. Both
    // modes use the same column width, so they break lines identically;
    // only the page boundaries drift because WebKit preserves a block's
    // top margin (and half-leading) at the top of a column while vertical
    // pages start at the bare line box. Record each column's line count
    // and that top offset, then place vertical page starts on the same
    // lines with the same offset.
    var collectColumnStats = function (root, metrics, originLeft, originTop, columnCount) {
      var columns = [];
      for (var c = 0; c < columnCount; c++) { columns.push([]); }
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var node;
      var pushRect = function (rect) {
        if (rect.width < 1 || rect.height < 1) { return; }
        var relativeLeft = rect.left - originLeft;
        var index = Math.floor((relativeLeft + 0.5) / metrics.step);
        if (index < 0) { index = 0; }
        if (index >= columnCount) { index = columnCount - 1; }
        columns[index].push({
          top: rect.top - originTop,
          bottom: rect.bottom - originTop
        });
      };
      while ((node = walker.nextNode())) {
        if (!(node.nodeValue || '').trim()) { continue; }
        var range = document.createRange();
        range.selectNodeContents(node);
        var rects = range.getClientRects();
        for (var i = 0; i < rects.length; i++) { pushRect(rects[i]); }
      }
      var media = root.querySelectorAll('img, svg, video, canvas');
      for (var m = 0; m < media.length; m++) {
        pushRect(media[m].getBoundingClientRect());
      }
      var stats = [];
      var total = 0;
      for (var k = 0; k < columnCount; k++) {
        var lines = mergeLineRects(columns[k]);
        var offset = lines.length ? lines[0].top : 0;
        stats.push({ count: lines.length, offset: Math.round(offset) });
        total += lines.length;
      }
      return { columns: stats, total: total };
    };

    // The cached stats describe the wrapper's own column grid: text
    // width, page height, and the step the columns advance on. The live
    // window width is only the frame around that grid, so it must not
    // invalidate a cache filled before a sidebar toggle - otherwise the
    // first probe after every widen would walk the whole book again.
    var statsKey = function (metrics) {
      // The column grid is described by its step and text size; the frame
      // around it (viewportWidth/marginX) may shrink without touching a
      // single column, so a sidebar toggle must not invalidate this cache.
      return metrics.step + '@' + metrics.width + 'x' + metrics.height;
    };
    var cachedColumnStats = null;

    var statsFromWrapper = function (metrics) {
      if (!state.wrapper || !document.body.contains(state.wrapper)) { return null; }
      var wrapperRect = state.wrapper.getBoundingClientRect();
      var stats = collectColumnStats(
        state.wrapper, metrics, wrapperRect.left, wrapperRect.top, Math.max(1, state.pages)
      );
      return stats.total > 0 ? stats : null;
    };

    // Vertical mode has no wrapper, so measure the columns by temporarily
    // laying the root out as the same multicol block. The reflow is
    // synchronous inside one task (nothing paints) and the scroll offset
    // is restored before returning.
    var statsInPlace = function (metrics) {
      var root = document.querySelector('.page') || document.body;
      if (!root) { return null; }
      var scrollX = window.scrollX;
      var scrollY = window.scrollY;
      var savedStyle = root.getAttribute('style') || '';
      var hadVerticalClass = root.classList.contains('intel-vertical-column');
      var hadHtmlClass = document.documentElement.classList.contains('intel-vertical');
      document.documentElement.classList.remove('intel-vertical');
      root.classList.remove('intel-vertical-column');
      var props = {
        'box-sizing': 'content-box',
        'width': metrics.width + 'px',
        'height': metrics.height + 'px',
        'max-width': 'none',
        'margin': '0',
        'padding': '0',
        'column-width': metrics.width + 'px',
        'column-gap': metrics.gap + 'px',
        'column-fill': 'auto'
      };
      for (var key in props) {
        root.style.setProperty(key, props[key], 'important');
      }
      var stats = null;
      try {
        void root.offsetWidth;
        var rootRect = root.getBoundingClientRect();
        var extent = root.scrollWidth;
        var columnCount = Math.max(1, Math.ceil((extent + metrics.gap - 0.5) / metrics.step));
        if (columnCount <= 8000) {
          stats = collectColumnStats(root, metrics, rootRect.left, rootRect.top, columnCount);
          if (!stats.total) { stats = null; }
        }
      } catch (e) {
        stats = null;
      }
      root.style.cssText = savedStyle;
      if (hadVerticalClass) { root.classList.add('intel-vertical-column'); }
      if (hadHtmlClass) { document.documentElement.classList.add('intel-vertical'); }
      window.scrollTo(scrollX, scrollY);
      if (stats) { stats.columnCount = stats.columns.length; }
      return stats;
    };

    var ensureColumnStats = function (metrics) {
      var key = statsKey(metrics);
      if (cachedColumnStats && cachedColumnStats.key === key) {
        return cachedColumnStats;
      }
      var stats = null;
      if (state.mode === 'horizontal' && state.wrapper) {
        stats = statsFromWrapper(metrics);
      }
      if (!stats) { stats = statsInPlace(metrics); }
      if (stats) {
        stats.key = key;
        cachedColumnStats = stats;
      }
      return stats;
    };

    var buildPagesFromColumns = function (stats, lines, metrics) {
      if (!stats || !stats.columns || !stats.columns.length) { return null; }
      if (!lines.length || stats.total !== lines.length) { return null; }
      var pages = [];
      var cumulative = 0;
      for (var k = 0; k < stats.columns.length; k++) {
        var column = stats.columns[k];
        var line = lines[cumulative];
        if (!column || column.count <= 0 || !line) { return null; }
        var start = Math.round(line.top - metrics.marginY - column.offset);
        if (start < 0) { start = 0; }
        if (pages.length && start <= pages[pages.length - 1].start) { return null; }
        pages.push({ start: start, offset: column.offset });
        cumulative += column.count;
      }
      if (cumulative !== lines.length) { return null; }
      return pages;
    };

    var lineScanPages = function (lines, metrics) {
      var pages = [];
      var lineIndex = 0;
      var guard = 0;
      while (lineIndex < lines.length && guard < 20000) {
        guard++;
        var first = lines[lineIndex];
        var limit = first.top + metrics.height;
        var scan = lineIndex + 1;
        while (scan < lines.length && lines[scan].top < limit - 0.5) {
          if (lines[scan].bottom > limit + 0.5) { break; }
          scan++;
        }
        pages.push({ start: Math.max(0, Math.round(first.top - metrics.marginY)), offset: 0 });
        if (scan <= lineIndex + 1) {
          // One line or image is taller than the page. Step a whole line
          // so paging still advances; the mask hides the overhang.
          scan = lineIndex + 1;
        }
        lineIndex = scan;
      }
      return pages;
    };

    // Give the final page enough scroll room to sit at the top of the
    // viewport. Without it the last page start would be past the maximum
    // scroll offset and the browser would clamp the page turn.
    var tailSpacer = null;
    var ensureTailSpacer = function () {
      if (tailSpacer && document.body.contains(tailSpacer)) { return tailSpacer; }
      tailSpacer = document.createElement('div');
      tailSpacer.id = 'intel-paged-tail';
      tailSpacer.setAttribute('data-intel-overlay', '1');
      tailSpacer.style.cssText =
        'display:block;height:0;margin:0;padding:0;border:0;flex:none;';
      document.body.appendChild(tailSpacer);
      return tailSpacer;
    };

    var removeTailSpacer = function () {
      if (tailSpacer && tailSpacer.parentNode) {
        tailSpacer.parentNode.removeChild(tailSpacer);
      }
      tailSpacer = null;
    };

    var syncVerticalTail = function (pages, viewportHeight) {
      var spacer = ensureTailSpacer();
      spacer.style.height = '0px';
      var lastStart = pages[pages.length - 1].start;
      // Keep a modest blank tail past the last page. A scrollbar that
      // disappears between paged modes can grow the viewport without a
      // resize event, and the slack keeps the last page reachable.
      var needed = lastStart + viewportHeight + 96;
      var extra = Math.ceil(needed - document.documentElement.scrollHeight);
      if (extra < 0) { extra = 0; }
      spacer.style.height = extra + 'px';
      for (var i = 0; i < 2; i++) {
        var shortfall = needed - document.documentElement.scrollHeight;
        if (shortfall <= 0) { break; }
        extra += Math.ceil(shortfall);
        spacer.style.height = extra + 'px';
      }
    };

    var ensureVerticalPages = function () {
      if (verticalPages) {
        if (layoutFingerprint() === verticalFingerprint) { return verticalPages; }
        // The line grid drifted after it was measured; the column grid
        // describes the old metrics too.
        invalidateVerticalPages();
        cachedColumnStats = null;
      }
      var metrics = computeMetrics();
      state.metrics = metrics;
      applyVerticalFrame(metrics);
      var viewportHeight = Math.max(200, window.innerHeight);
      // Prefer page starts derived from the horizontal columns: page k
      // then begins on the same line and with the same top offset as the
      // k-th horizontal page. Fall back to scanning the vertical line grid
      // when the two layouts disagree (a late font settle, an image).
      var stats = ensureColumnStats(metrics);
      var lines = collectLineBoxes();
      var pages = buildPagesFromColumns(stats, lines, metrics);
      if (!pages || !pages.length) {
        pages = lineScanPages(lines, metrics);
      }
      if (!pages.length) { pages = [{ start: 0, offset: 0 }]; }
      verticalPages = pages;
      verticalLineBoxes = lines;
      syncVerticalTail(pages, viewportHeight);
      verticalFingerprint = layoutFingerprint();
      return pages;
    };

    // A window scroll can stop anywhere, so the line that crosses the
    // viewport edge is still half rendered. Cover the partial strip with
    // the page background so only whole lines are ever visible.
    var masks = null;
    var ensureMasks = function () {
      if (masks && document.body.contains(masks.top)) { return masks; }
      var top = document.createElement('div');
      top.id = 'intel-vertical-mask-top';
      top.setAttribute('data-intel-overlay', '1');
      top.style.cssText =
        'position:fixed;left:0;right:0;top:0;height:0;pointer-events:none;z-index:2147483000;';
      var bottom = document.createElement('div');
      bottom.id = 'intel-vertical-mask-bottom';
      bottom.setAttribute('data-intel-overlay', '1');
      bottom.style.cssText =
        'position:fixed;left:0;right:0;bottom:0;height:0;pointer-events:none;z-index:2147483000;';
      document.body.appendChild(top);
      document.body.appendChild(bottom);
      masks = { top: top, bottom: bottom };
      return masks;
    };

    var removeMasks = function () {
      if (!masks) { return; }
      if (masks.top.parentNode) { masks.top.parentNode.removeChild(masks.top); }
      if (masks.bottom.parentNode) { masks.bottom.parentNode.removeChild(masks.bottom); }
      masks = null;
    };

    // Line boxes are sorted and their bottoms increase; find the first
    // one that reaches past \`y\` instead of walking the whole book on every
    // scroll frame.
    var firstLineBelow = function (lines, y) {
      var lo = 0;
      var hi = lines.length;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (lines[mid].bottom <= y + 0.5) { lo = mid + 1; } else { hi = mid; }
      }
      return lo;
    };

    var updateVerticalMask = function () {
      if (state.mode !== 'vertical') {
        removeMasks();
        return;
      }
      var m = ensureMasks();
      var color = getComputedStyle(document.body).backgroundColor || '#ffffff';
      m.top.style.background = color;
      m.bottom.style.background = color;
      var lines = verticalLineBoxes || [];
      var metrics = state.metrics || computeMetrics();
      var band = Math.max(0, metrics.marginY);
      var topY = window.scrollY;
      var viewportBottom = topY + window.innerHeight;
      var topLimit = topY + band;
      var bottomLimit = viewportBottom - band;
      var topHeight = band;
      var bottomHeight = band;
      var topIndex = firstLineBelow(lines, topLimit);
      if (topIndex < lines.length) {
        var line = lines[topIndex];
        if (line.top < topLimit - 0.5) { topHeight = line.bottom - topY; }
      }
      var bottomIndex = firstLineBelow(lines, bottomLimit);
      if (bottomIndex < lines.length) {
        var next = lines[bottomIndex];
        if (next.top < viewportBottom - 0.5 && next.top < bottomLimit - 0.5) {
          // Cover from the straddling line's top down to the viewport
          // bottom. Height is viewport-relative; line boxes are in
          // document coordinates.
          bottomHeight = window.innerHeight - (next.top - topY);
        }
      }
      m.top.style.height = Math.max(0, Math.round(Math.min(topHeight, window.innerHeight))) + 'px';
      m.bottom.style.height = Math.max(0, Math.round(Math.min(bottomHeight, window.innerHeight))) + 'px';
    };

    var verticalPageIndexAt = function (scrollTop) {
      var pages = ensureVerticalPages();
      var lo = 0;
      var hi = pages.length - 1;
      var best = 0;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        if (pages[mid].start <= scrollTop + 1) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      return best;
    };

    var verticalSnap = function (target) {
      var pages = ensureVerticalPages();
      return pages[verticalPageIndexAt(target)].start;
    };

    var positionInfo = function () {
      if (state.mode === 'scroll') { return null; }
      if (state.mode === 'horizontal') {
        return { page: state.page + 1, pages: state.pages };
      }
      var pages = ensureVerticalPages();
      updateVerticalMask();
      return { page: verticalPageIndexAt(window.scrollY) + 1, pages: pages.length };
    };

    var postIndicator = function () {
      if (state.silent) { return; }
      var info = positionInfo();
      if (!info) { return; }
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.readerPageInfo) {
        window.webkit.messageHandlers.readerPageInfo.postMessage(info);
      }
    };

    // Four fixed click bands over the blank page margins: left/right in
    // horizontal paging, top/bottom in vertical paging. A chevron fades in
    // under the cursor so the reserved space advertises what it does.
    var zones = null;
    var ensureTurnZones = function () {
      if (zones) { return zones; }
      var chevron = {
        left: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
        right: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
        up: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>',
        down: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>'
      };
      var make = function (dir) {
        var el = document.createElement('div');
        el.className = 'intel-turn-zone';
        el.setAttribute('data-intel-overlay', '1');
        el.style.cssText =
          'position:fixed;display:none;z-index:2147483002;align-items:center;justify-content:center;' +
          'cursor:pointer;-webkit-user-select:none;user-select:none;';
        var arrow = document.createElement('div');
        arrow.className = 'intel-turn-arrow';
        arrow.style.cssText =
          'opacity:0;transition:opacity 120ms ease-out;pointer-events:none;display:flex;';
        arrow.innerHTML = chevron[dir];
        el.appendChild(arrow);
        el.addEventListener('click', function (event) {
          if (event.metaKey || event.ctrlKey || event.altKey) { return; }
          var selection = window.getSelection();
          if (selection && selection.toString().length > 0) { return; }
          event.preventDefault();
          turn(dir === 'left' || dir === 'up' ? -1 : 1);
        });
        document.body.appendChild(el);
        return { el: el, arrow: arrow };
      };
      zones = {
        left: make('left'),
        right: make('right'),
        top: make('up'),
        bottom: make('down')
      };
      return zones;
    };

    var placeZone = function (zone, visible, box) {
      var style = zone.el.style;
      style.display = visible ? 'flex' : 'none';
      style.left = 'auto';
      style.right = 'auto';
      style.top = 'auto';
      style.bottom = 'auto';
      style.width = 'auto';
      style.height = 'auto';
      if (!visible) { return; }
      for (var key in box) { style[key] = box[key]; }
    };

    var updateTurnZones = function () {
      var z = ensureTurnZones();
      var horizontal = state.mode === 'horizontal';
      var vertical = state.mode === 'vertical';
      if (!horizontal && !vertical) {
        placeZone(z.left, false, null);
        placeZone(z.right, false, null);
        placeZone(z.top, false, null);
        placeZone(z.bottom, false, null);
        return;
      }
      var metrics = state.metrics || computeMetrics();
      var color = getComputedStyle(document.body).color || '#333333';
      if (!color || color === 'rgba(0, 0, 0, 0)') { color = '#333333'; }
      var all = [z.left, z.right, z.top, z.bottom];
      for (var i = 0; i < all.length; i++) { all[i].el.style.color = color; }
      // Keep the click bands to the blank margin itself, capped so a wide
      // window does not turn every side click into a page turn.
      var side = Math.max(32, Math.min(96, Math.round(visibleMarginX(metrics) * 0.75)));
      var band = Math.max(20, Math.round(metrics.marginY));
      placeZone(z.left, horizontal, { left: '0px', top: '0px', bottom: '0px', width: side + 'px' });
      placeZone(z.right, horizontal, { right: '0px', top: '0px', bottom: '0px', width: side + 'px' });
      placeZone(z.top, vertical, { left: '0px', right: '0px', top: '0px', height: band + 'px' });
      placeZone(z.bottom, vertical, { left: '0px', right: '0px', bottom: '0px', height: band + 'px' });
    };

    var setPage = function (index, animate) {
      var metrics = state.metrics;
      if (!metrics) { return; }
      state.page = Math.max(0, Math.min(index, state.pages - 1));
      var viewport = state.viewport;
      if (!viewport) { return; }
      var left = state.page * metrics.step;
      if (animate && viewport.scrollTo) {
        // Let WebKit scroll its own composited layer. Animating a
        // transform on the full-width column layer re-rasterised the
        // whole book on every turn and stuttered; a native scroller
        // only paints the visible page.
        viewport.scrollTo({ left: left, behavior: 'smooth' });
      } else {
        viewport.scrollLeft = left;
      }
      postIndicator();
    };

    var pageForRect = function (rect) {
      if (!rect || !state.wrapper || !state.metrics) { return 0; }
      var wrapperRect = state.wrapper.getBoundingClientRect();
      var offset = rect.left - wrapperRect.left;
      return Math.max(0, Math.min(state.pages - 1, Math.round(offset / state.metrics.step)));
    };

    var layout = function (preferredPage) {
      ensureStyle();
      removeScrollFrame();
      removeVerticalFrame();
      removeTailSpacer();
      removeMasks();
      var wrapper = ensureWrapper();
      var viewport = state.viewport;
      var metrics = computeMetrics();
      state.metrics = metrics;
      applyViewportFrame(metrics);
      // The wrapper margin provides the left gutter; the spacer below
      // provides the matching right gutter inside the scroller.
      viewport.style.paddingRight = '0px';
      wrapper.style.transition = 'none';
      wrapper.style.transform = 'none';
      wrapper.style.width = metrics.width + 'px';
      wrapper.style.height = metrics.height + 'px';
      wrapper.style.marginLeft = metrics.marginX + 'px';
      wrapper.style.marginRight = '0';
      wrapper.style.marginTop = metrics.marginY + 'px';
      wrapper.style.marginBottom = '0';
      wrapper.style.padding = '0';
      wrapper.style.columnWidth = metrics.width + 'px';
      wrapper.style.columnGap = metrics.gap + 'px';
      wrapper.style.columnFill = 'auto';
      wrapper.style.setProperty('--intel-page-height', metrics.height + 'px');
      document.documentElement.classList.add('intel-paged');
      document.body.classList.add('intel-paged');
      window.scrollTo(0, 0);
      viewport.scrollLeft = 0;
      void wrapper.offsetWidth;
      var extent = wrapper.scrollWidth;
      state.pages = Math.max(1, Math.ceil((extent + metrics.gap - 0.5) / metrics.step));
      var spacer = ensureRightSpacer(viewport);
      spacer.style.left =
        (metrics.marginX + (state.pages - 1) * metrics.step + metrics.width) + 'px';
      spacer.style.width = metrics.marginX + 'px';
      // A page handed over from the vertical layout lets the first painted
      // frame already be the target page: scrolling to page 0 first and
      // fixing it one task later made the reader flash a different page
      // while a long TXT was re-columned.
      var initialPage = typeof preferredPage === 'number' ? preferredPage : state.page;
      state.page = Math.max(0, Math.min(initialPage, state.pages - 1));
      setPage(state.page, false);
      state.ready = true;
      updateTurnZones();
    };

    var teardown = function (preserveWrapper) {
      var wrapper = state.wrapper;
      if (wrapper) {
        if (preserveWrapper) {
          // Keep the whole book inside one stable wrapper. Moving tens of
          // thousands of nodes back to <body> on every mode change cost
          // ~650 ms on a 1 MB TXT; vertical paging reads \`.page\` either way.
          wrapper.style.cssText = '';
          wrapper.className = 'intel-paged-root';
          if (wrapper.parentNode !== document.body) {
            document.body.appendChild(wrapper);
          }
        } else {
          // Put the book back where it came from so the plain scroll mode
          // sees the untouched document structure.
          var children = Array.prototype.slice.call(wrapper.childNodes);
          for (var i = 0; i < children.length; i++) {
            document.body.appendChild(children[i]);
          }
          if (wrapper.parentNode) { wrapper.parentNode.removeChild(wrapper); }
          wrapper.style.cssText = '';
          state.wrapper = null;
        }
      }
      var viewport = state.viewport;
      if (viewport) {
        if (viewport.parentNode) { viewport.parentNode.removeChild(viewport); }
        state.viewport = null;
      }
      document.documentElement.classList.remove('intel-paged');
      document.body.classList.remove('intel-paged');
      removeRightSpacer();
      removeTailSpacer();
      removeMasks();
      invalidateVerticalPages();
      state.metrics = null;
      state.pages = 1;
      state.page = 0;
      updateTurnZones();
    };

    var progressFraction = function () {
      if (state.mode === 'horizontal') {
        return state.pages <= 1 ? 0 : state.page / (state.pages - 1);
      }
      var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      return max <= 0 ? 0 : Math.min(1, Math.max(0, window.scrollY / max));
    };

    var scrollToFraction = function (fraction) {
      var clamped = Math.min(Math.max(fraction, 0), 1);
      if (state.mode === 'vertical') {
        // Build the page grid (which applies the shared column frame)
        // before measuring the sentence, otherwise the rectangle would
        // describe the un-framed document and land on a different line.
        ensureVerticalPages();
        var rect = textRectForFraction(clamped);
        var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        var target = rect ? rect.top + window.scrollY : max * clamped;
        // Land on the top of the page that holds the sentence, never on
        // an arbitrary scroll offset that could cut the first line.
        window.scrollTo(0, Math.max(0, verticalSnap(target)));
        return rect !== null;
      }
      var rect = textRectForFraction(clamped);
      var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      // Scroll mode now starts its text at the same inset as the paged
      // modes, so returning to the same sentence keeps the same top gap.
      var inset = state.mode === 'scroll' && state.metrics ? state.metrics.marginY : 12;
      var top = rect ? rect.top + window.scrollY - inset : max * clamped;
      window.scrollTo(0, Math.max(0, top));
      return rect !== null;
    };

    var pageForFraction = function (fraction) {
      var rect = textRectForFraction(fraction);
      if (rect) { return pageForRect(rect); }
      return Math.round(Math.min(Math.max(fraction, 0), 1) * Math.max(0, state.pages - 1));
    };

    var scheduleReport = function (delay) {
      clearTimeout(state.reportTimer);
      state.reportTimer = setTimeout(function () {
        var report = window.__intelReaderPostPosition;
        if (report) { report(true); }
      }, delay);
    };

    var capturePosition = function () {
      var textFraction = textFractionAtTop();
      if (textFraction === null) { textFraction = state.lastTextFraction; }
      return { textFraction: textFraction, progress: progressFraction() };
    };

    var isPlainTextDocument = function () {
      return !!document.querySelector('.page.txt');
    };

    var restorePosition = function (position, usePage) {
      if (!position) { return; }
      var hasFraction = typeof position.textFraction === 'number';
      var hasPage = usePage && typeof position.page === 'number';
      var plainText = isPlainTextDocument();
      if (state.mode === 'horizontal') {
        state.silent = true;
        // TXT pages are built on the same line grid as the horizontal
        // columns, so its page number can be handed over directly and the
        // first painted frame is the target page. Other formats can use a
        // different page grid (DOCX page 9 started 13 paragraphs apart),
        // so they restore by the sentence at the top of the old page.
        if (hasPage && plainText) {
          layout(position.page);
          if (typeof position.pages === 'number' && state.pages !== position.pages && hasFraction) {
            setPage(pageForFraction(position.textFraction), false);
          }
        } else {
          layout();
          if (hasFraction) {
            setPage(pageForFraction(position.textFraction), false);
          } else {
            setPage(Math.round(Math.min(Math.max(position.progress || 0, 0), 1) * Math.max(0, state.pages - 1)), false);
          }
        }
        state.silent = false;
      } else if (state.mode === 'vertical') {
        var pages = ensureVerticalPages();
        if (hasPage && plainText && typeof position.pages === 'number' &&
            pages.length === position.pages && position.page < pages.length) {
          window.scrollTo(0, pages[position.page].start);
        } else {
          scrollToFraction(hasFraction ? position.textFraction : (position.progress || 0));
        }
      } else {
        // Apply the shared column before measuring, otherwise the scroll
        // offset would be computed for the publisher's narrower page.
        applyScrollFrame(computeMetrics());
        if (hasFraction) {
          scrollToFraction(position.textFraction);
        } else {
          var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          window.scrollTo(0, max * Math.min(Math.max(position.progress || 0, 0), 1));
        }
      }
      if (hasFraction) { state.lastTextFraction = position.textFraction; }
      postIndicator();
    };

    var turn = function (delta) {
      if (state.mode === 'horizontal') {
        if (state.pages <= 1) { return; }
        var next = Math.min(state.pages - 1, Math.max(0, state.page + delta));
        if (next === state.page) { return; }
        setPage(next, true);
        scheduleReport(420);
        return;
      }
      if (state.mode === 'vertical') {
        var pages = ensureVerticalPages();
        var current = verticalPageIndexAt(window.scrollY);
        var next = current + delta;
        if (delta < 0 && window.scrollY > pages[current].start + 4) {
          // Part-way into a page: step back to its first line before
          // moving to the previous page.
          next = current;
        }
        next = Math.min(pages.length - 1, Math.max(0, next));
        var target = pages[next].start;
        if (Math.abs(target - window.scrollY) < 1) { return; }
        window.scrollTo({ top: target, behavior: 'smooth' });
        scheduleReport(420);
      }
    };

    var onWheel = function (event) {
      if (state.mode === 'scroll' || event.ctrlKey || event.metaKey) { return; }
      if (window.__intelReaderHold) { event.preventDefault(); return; }
      var delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (Math.abs(delta) < 16) { return; }
      event.preventDefault();
      var now = Date.now();
      if (now - state.wheelAt < 420) { return; }
      state.wheelAt = now;
      turn(delta > 0 ? 1 : -1);
    };

    // Re-check the page grid once the layout has settled. Switching modes,
    // resizing, or a late font/style change can move the line grid after the
    // first measurement; without this the first screen could keep a sliced
    // boundary line until the next turn.
    var scheduleVerticalRecheck = function (delay) {
      clearTimeout(state.verticalRecheckTimer);
      state.verticalRecheckTimer = setTimeout(function () {
        if (state.mode !== 'vertical') { return; }
        var before = verticalPages;
        var pages = ensureVerticalPages();
        updateVerticalMask();
        if (pages !== before) {
          var current = pages[verticalPageIndexAt(window.scrollY)].start;
          var drift = Math.abs(current - window.scrollY);
          if (drift > 0.5 && drift <= Math.max(64, window.innerHeight * 0.25)) {
            window.scrollTo(0, current);
          }
          postIndicator();
          scheduleReport(360);
        }
      }, delay);
    };

    var onResize = function () {
      clearTimeout(state.resizeTimer);
      // The text column is fixed at 760 px and the page height depends
      // only on the window height, so most window-width changes (a
      // sidebar sliding in or out, a wider desktop) leave the column
      // grid untouched. Slide the frozen page frame to the new centre
      // right inside the resize event: nothing is re-columnised, page
      // numbers stay put, and the next column can never peek through
      // while a debounced relayout is pending.
      var live = computeMetrics();
      if (state.ready && state.metrics &&
          live.width === state.metrics.width && live.height === state.metrics.height) {
        if (state.mode === 'horizontal') {
          if (window.innerWidth < state.metrics.viewportWidth) {
            // The sidebar slid in and the window is now narrower than the
            // frozen page step. The column grid itself did not change, so
            // shrink only the visible frame and re-centre the text inside
            // it. Re-columnising here cost a full WebKit reflow and made
            // wrapper.scrollWidth keep its old value, which in turn
            // invented phantom trailing pages. Page numbers (one per
            // column) stay valid; the turns still step over the full grid.
            var frameMargin = live.marginX;
            state.metrics.viewportWidth = live.viewportWidth;
            state.metrics.marginX = frameMargin;
            if (state.wrapper) {
              state.wrapper.style.marginLeft = frameMargin + 'px';
            }
            if (rightSpacer) {
              rightSpacer.style.left =
                (frameMargin + (state.pages - 1) * state.metrics.step + state.metrics.width) + 'px';
              rightSpacer.style.width = frameMargin + 'px';
            }
          }
          applyViewportFrame(state.metrics);
          updateTurnZones();
          return;
        } else {
          if (state.mode === 'vertical') { updateVerticalMask(); }
          updateTurnZones();
          return;
        }
      }
      state.resizeTimer = setTimeout(function () {
        window.__intelReaderHold = true;
        // The resize event arrives after WebKit has already rewrapped the
        // text, so measuring the fraction here would describe the new
        // layout instead of the spot the reader was looking at. The last
        // reported fraction was captured in the old layout and is stable
        // across the reflow.
        var savedFraction = state.lastTextFraction;
        if (typeof savedFraction !== 'number') {
          savedFraction = capturePosition().textFraction;
        }
        if (state.mode === 'scroll') {
          // The shared column is derived from the viewport width, so a
          // narrow window re-applies it and lands on the same sentence.
          applyScrollFrame(computeMetrics());
          if (typeof savedFraction === 'number') {
            scrollToFraction(savedFraction);
          }
          setTimeout(function () {
            window.__intelReaderHold = false;
          }, 260);
          return;
        }
        invalidateVerticalPages();
        if (state.mode === 'horizontal') {
          state.silent = true;
          layout();
        }
        restorePosition({ textFraction: savedFraction });
        updateTurnZones();
        scheduleVerticalRecheck(360);
        setTimeout(function () {
          window.__intelReaderHold = false;
        }, 260);
      }, 180);
    };

    var enableInteractions = function () {
      if (state.interactions) { return; }
      state.interactions = true;
      window.addEventListener('wheel', onWheel, { passive: false });
      window.addEventListener('resize', onResize);
    };

    P.prepare = function () {
      state.silent = true;
      if (state.mode === 'horizontal') {
        layout();
      } else if (state.mode === 'vertical') {
        // Apply the shared page frame before anything measures text, so
        // the first anchor lookup happens in the final column width.
        ensureVerticalPages();
      } else {
        // Continuous scroll shares the paged column, so the first anchor
        // lookup already measures the same lines the paged modes show.
        applyScrollFrame(computeMetrics());
      }
      state.silent = false;
      enableInteractions();
      updateTurnZones();
    };

    P.notifyIndicator = postIndicator;

    // A theme change only swaps colors, so it must not touch the column
    // layout: repainting the fixed masks and the page indicator is enough.
    // \`afterStyleChange\` still handles font-size changes, which do reflow.
    P.refreshTheme = function () {
      updateVerticalMask();
      postIndicator();
    };

    P.topPoint = function () {
      var points = P.topPoints();
      return points.length ? points[0] : null;
    };

    // Candidate caret probes just inside the first line of the current
    // page. Horizontal pages keep the block's top offset inside their
    // column; vertical pages carry the same offset so the first line sits
    // at the same height in both modes.
    P.topPoints = function () {
      var points = [];
      if (state.mode === 'horizontal' && state.metrics) {
        var metrics = state.metrics;
        var offset = 0;
        var stats = ensureColumnStats(metrics);
        if (stats && stats.columns[state.page]) {
          offset = stats.columns[state.page].offset || 0;
        }
        var y = metrics.marginY + Math.max(6, offset) + 10;
        if (y > window.innerHeight - 8) { y = window.innerHeight - 8; }
        if (y < 2) { y = 2; }
        var marginX = visibleMarginX(metrics);
        var xs = [
          marginX + 12,
          marginX + Math.round(metrics.width * 0.35),
          marginX + Math.round(metrics.width * 0.6)
        ];
        for (var i = 0; i < xs.length; i++) {
          points.push({ x: Math.min(window.innerWidth - 8, Math.max(8, xs[i])), y: y });
        }
        return points;
      }
      if (state.mode === 'vertical') {
        var metricsV = state.metrics || computeMetrics();
        var pages = ensureVerticalPages();
        var index = verticalPageIndexAt(window.scrollY);
        var page = pages[index] || { start: 0, offset: 0 };
        var root = document.querySelector('.page') || document.body;
        var rootRect = root.getBoundingClientRect();
        var yV = metricsV.marginY + Math.max(6, page.offset || 0) + 10 +
          (page.start - window.scrollY);
        if (yV > window.innerHeight - 8) { yV = window.innerHeight - 8; }
        if (yV < 2) { yV = 2; }
        var left = rootRect.left;
        var xsV = [
          left + 12,
          left + Math.round(metricsV.width * 0.35),
          left + Math.round(metricsV.width * 0.6)
        ];
        for (var j = 0; j < xsV.length; j++) {
          points.push({ x: Math.min(window.innerWidth - 8, Math.max(8, xsV[j])), y: yV });
        }
        return points;
      }
      return points;
    };

    P.isColumnPaged = function () { return state.mode === 'horizontal'; };
    P.isPaged = function () { return state.mode !== 'scroll'; };
    P.snapVertical = function (top) {
      if (state.mode !== 'vertical') { return top; }
      return verticalSnap(Math.max(0, top));
    };
    P.pageCount = function () { return state.pages; };
    P.currentPage = function () { return state.page; };
    P.progressFraction = progressFraction;
    P.positionInfo = positionInfo;
    P.capturePosition = capturePosition;
    P.noteTextFraction = function (fraction) {
      if (typeof fraction === 'number') { state.lastTextFraction = fraction; }
    };
    P.goToPage = function (index, animate) {
      if (state.mode !== 'horizontal') { return; }
      setPage(index, animate === true);
    };
    P.goToPageFraction = function (fraction) {
      if (state.mode !== 'horizontal') { return; }
      setPage(pageForFraction(fraction), false);
    };
    P.goToRect = function (rect) {
      if (state.mode !== 'horizontal') { return; }
      setPage(pageForRect(rect), false);
    };
    P.turn = turn;

    P.setMode = function (mode) {
      if (mode !== 'scroll' && mode !== 'horizontal' && mode !== 'vertical') { return; }
      if (mode === state.mode) { return; }
      window.__intelReaderHold = true;
      var position = capturePosition();
      // Remember the page we are leaving as well as the sentence. Switching
      // between the two paged modes then lands on the same page directly.
      if (state.mode === 'horizontal') {
        position.page = state.page;
        position.pages = state.pages;
      } else if (state.mode === 'vertical') {
        position.page = verticalPageIndexAt(window.scrollY);
        position.pages = verticalPages ? verticalPages.length : null;
      }
      // Keep the horizontal column grid: the vertical pages are placed on
      // the same lines, and measuring it later without the wrapper would
      // cost an extra temporary reflow.
      if (state.mode === 'horizontal' && state.metrics) {
        ensureColumnStats(state.metrics);
      }
      state.mode = mode;
      invalidateVerticalPages();
      if (mode === 'vertical') {
        // Rebuild the vertical page grid from the same in-place measurement
        // as the first entry. Reusing the horizontal wrapper's column stats
        // here made FB2/DOCX page counts and page starts drift after a
        // round-trip (18 \u2192 17 pages, a two-paragraph jump).
        cachedColumnStats = null;
      }
      if (mode !== 'horizontal') {
        teardown(mode === 'vertical');
        removeVerticalFrame();
        removeScrollFrame();
        // Let the column wrapper's overflow clear before line boxes and
        // the viewport height are measured for vertical pages.
        void document.documentElement.offsetHeight;
      } else {
        removeVerticalFrame();
        removeScrollFrame();
        removeMasks();
        removeTailSpacer();
      }
      restorePosition(position, true);
      updateTurnZones();
      setTimeout(function () {
        window.__intelReaderHold = false;
      }, 120);
      scheduleReport(320);
      scheduleVerticalRecheck(360);
    };

    P.ensureVerticalLayout = function () {
      if (state.mode !== 'vertical') { return; }
      ensureVerticalPages();
    };

    P.afterStyleChange = function (position) {
      window.__intelReaderHold = true;
      invalidateVerticalPages();
      cachedColumnStats = null;
      if (state.mode === 'horizontal' || state.mode === 'vertical') {
        restorePosition(position || { textFraction: state.lastTextFraction });
      } else if (position && typeof position.textFraction === 'number') {
        scrollToFraction(position.textFraction);
      }
      updateTurnZones();
      setTimeout(function () {
        window.__intelReaderHold = false;
      }, 260);
      scheduleVerticalRecheck(360);
    };

    // A font change only needs the new size to become visible; the expensive
    // full re-columnization can wait until the user stops clicking. Every
    // click used to capture the position and re-layout synchronously, so a
    // quick A+/A\u2212 burst queued several whole-book layouts and the text took
    // seconds to settle. Apply the CSS at once and coalesce the reflow.
    var pendingFontTimer = null;
    var pendingFontPosition = null;
    P.applyFontSize = function (size) {
      if (typeof size !== 'number' || !isFinite(size) || size <= 0) { return; }
      if (!pendingFontTimer) {
        pendingFontPosition = capturePosition();
      }
      document.body.style.fontSize = size + 'px';
      var page = document.querySelector('.page');
      if (page) { page.style.fontSize = size + 'px'; }
      window.__intelReaderHold = true;
      if (pendingFontTimer) { clearTimeout(pendingFontTimer); }
      pendingFontTimer = setTimeout(function () {
        pendingFontTimer = null;
        var position = pendingFontPosition ||
          { textFraction: state.lastTextFraction };
        pendingFontPosition = null;
        P.afterStyleChange(position);
      }, 170);
    };

    P.setLastTextFraction = function (fraction) {
      P.noteTextFraction(fraction);
    };

    return P;
  })();

  var goToRect = function (rect) {
    if (!rect) { return false; }
    if (readerPager && readerPager.isColumnPaged()) {
      readerPager.goToRect(rect);
      return true;
    }
    var top = Math.max(0, rect.top + window.scrollY - 12);
    if (readerPager && readerPager.isPaged()) {
      // Vertical page mode: land on the page start that holds the line.
      top = readerPager.snapVertical(rect.top + window.scrollY);
    }
    window.scrollTo(0, top);
    return true;
  };

  var goToTextFraction = function (fraction) {
    if (readerPager && readerPager.isPaged() && !readerPager.isColumnPaged()) {
      readerPager.ensureVerticalLayout();
    }
    var rect = textRectForFraction(fraction);
    if (rect) {
      goToRect(rect);
      return true;
    }
    if (readerPager && readerPager.isColumnPaged()) {
      readerPager.goToPageFraction(fraction);
      return false;
    }
    var currentMax = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    var top = currentMax * fraction;
    if (readerPager && readerPager.isPaged()) {
      top = readerPager.snapVertical(top);
    }
    window.scrollTo(0, top);
    return false;
  };

  // The native reader keeps an opaque overlay above the WebView until the
  // saved position is on screen; this tells it the page can be revealed.
  var postReady = function () {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.readerReady) {
      window.webkit.messageHandlers.readerReady.postMessage({});
    }
  };

  var postAnchored = function () {
    var fraction = readerPager
      ? readerPager.progressFraction()
      : (function () {
          var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          return max <= 0 ? 0 : window.scrollY / max;
        })();
    var textFraction = textFractionAtTop();
    var payload = {
      progress: fraction,
      text: topSnippet() || initialNeedle,
      anchored: true
    };
    if (textFraction !== null) { payload.textProgress = textFraction; }
    if (readerPager) {
      readerPager.noteTextFraction(textFraction);
      var info = readerPager.positionInfo();
      if (info) {
        payload.page = info.page;
        payload.pages = info.pages;
      }
    }
    window.webkit.messageHandlers.readerProgress.postMessage(payload);
    window.__intelReaderHold = false;
    postReady();
  };

  var postPosition = function (settled) {
    var fraction = readerPager
      ? readerPager.progressFraction()
      : (function () {
          var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          return max <= 0 ? 0 : window.scrollY / max;
        })();
    var textFraction = textFractionAtTop();
    var payload = {
      progress: fraction,
      text: topSnippet(),
      anchored: false,
      settled: settled
    };
    if (textFraction !== null) { payload.textProgress = textFraction; }
    if (readerPager) {
      readerPager.noteTextFraction(textFraction);
      var info = readerPager.positionInfo();
      if (info) {
        payload.page = info.page;
        payload.pages = info.pages;
      }
    }
    window.webkit.messageHandlers.readerProgress.postMessage(payload);
  };

  window.__intelReaderPostPosition = postPosition;

  window.__intelReaderGoTo = function (needle, expected, textFraction) {
    window.__intelReaderHold = true;
    if (readerPager && readerPager.isPaged() && !readerPager.isColumnPaged()) {
      readerPager.ensureVerticalLayout();
    }
    var columnPaged = readerPager && readerPager.isColumnPaged();
    var anchorExpected = (columnPaged && typeof textFraction === 'number') ? textFraction : expected;
    var rect = needle ? anchorRect(needle, anchorExpected) : null;
    if (rect === null && typeof textFraction === 'number') {
      rect = textRectForFraction(textFraction);
    }
    if (rect !== null) {
      goToRect(rect);
    } else if (columnPaged) {
      readerPager.goToPageFraction(expected);
    } else {
      var currentMax = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      var top = currentMax * expected;
      if (readerPager && readerPager.isPaged()) {
        top = readerPager.snapVertical(top);
      }
      window.scrollTo(0, top);
    }
    // External jumps suppress the scroll handler while __intelReaderHold is
    // set; refresh the page indicator explicitly, including after the hold.
    if (readerPager) { readerPager.notifyIndicator(); }
    setTimeout(function () {
      window.__intelReaderHold = false;
      if (readerPager) { readerPager.notifyIndicator(); }
    }, 300);
    return rect !== null;
  };

  window.__intelReaderSetMode = function (mode) {
    if (readerPager) { readerPager.setMode(mode); }
  };

  window.__intelReaderTurnPage = function (delta) {
    if (readerPager) { readerPager.turn(delta); }
  };

  window.__intelReaderPager = readerPager;

  var apply = function () {
    window.__intelReaderHold = true;
    if (readerPager) { readerPager.prepare(); }
    var currentMax = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    var expectedFraction = fallbackProgress;
    if (readerPager && readerPager.isColumnPaged() && initialTextFraction !== null) {
      expectedFraction = initialTextFraction;
    }
    var rect = hasAnchor ? anchorRect(initialNeedle, expectedFraction) : null;
    if (rect === null && initialTextFraction !== null) {
      rect = textRectForFraction(initialTextFraction);
    }
    if (rect !== null) {
      goToRect(rect);
    } else if (readerPager && readerPager.isColumnPaged()) {
      readerPager.goToPageFraction(fallbackProgress);
    } else {
      var applyTop = currentMax * fallbackProgress;
      if (readerPager && readerPager.isPaged()) {
        applyTop = readerPager.snapVertical(applyTop);
      }
      window.scrollTo(0, applyTop);
    }
    if (readerPager) { readerPager.notifyIndicator(); }
    if (!window.__intelReaderProgressInstalled) {
      window.__intelReaderProgressInstalled = true;
      window.addEventListener('scroll', function () {
        if (window.__intelReaderHold) { return; }
        postPosition(false);
        // Once the scroll comes to rest, report the exact resting
        // sentence even when it moved less than one percent.
        clearTimeout(window.__intelReaderSettleTimer);
        window.__intelReaderSettleTimer = setTimeout(function () {
          if (window.__intelReaderHold) { return; }
          postPosition(true);
        }, 300);
      }, { passive: true });
    }
    if (rect !== null) {
      setTimeout(postAnchored, 120);
    } else {
      setTimeout(function () {
        window.__intelReaderHold = false;
        postReady();
      }, 250);
    }
  };

  requestAnimationFrame(function () {
    requestAnimationFrame(apply);
  });
})();
`;
  var MAC_PAGER_PARTS = MAC_PAGER_SCRIPT_TEMPLATE.split(/__ER_MAC_STYLE_SCRIPT__|__ER_MAC_FALLBACK_PROGRESS__|__ER_MAC_TEXT_FRACTION__|__ER_MAC_NEEDLE_LITERAL__|__ER_MAC_HAS_ANCHOR__|__ER_MAC_PAGE_MODE__/);
  function swiftDoubleLiteral(value) {
    if (isNaN(value)) {
      return "nan";
    }
    if (value === Infinity) {
      return "inf";
    }
    if (value === -Infinity) {
      return "-inf";
    }
    if (value === 0) {
      return 1 / value < 0 ? "-0.0" : "0.0";
    }
    const negative = value < 0;
    const absValue = negative ? -value : value;
    const exponential = absValue.toExponential();
    const eIndex = exponential.indexOf("e");
    const mantissa = exponential.substring(0, eIndex);
    const exp10 = parseInt(exponential.substring(eIndex + 1), 10);
    const digits = mantissa.split(".").join("");
    let body = "";
    if (exp10 >= -4 && exp10 < 16) {
      if (exp10 >= digits.length - 1) {
        let zeros = "";
        const count = exp10 - digits.length + 1;
        for (let i = 0; i < count; i++) {
          zeros += "0";
        }
        body = digits + zeros + ".0";
      } else if (exp10 >= 0) {
        body = digits.substring(0, exp10 + 1) + "." + digits.substring(exp10 + 1);
      } else {
        let zeros = "";
        const count = -exp10 - 1;
        for (let i = 0; i < count; i++) {
          zeros += "0";
        }
        body = "0." + zeros + digits;
      }
    } else {
      const head = digits.substring(0, 1);
      const tail = digits.substring(1);
      const mantissaOut = tail.length > 0 ? head + "." + tail : head;
      const expAbs = Math.abs(exp10).toString();
      const expPadded = expAbs.length < 2 ? "0" + expAbs : expAbs;
      body = mantissaOut + "e" + (exp10 >= 0 ? "+" : "-") + expPadded;
    }
    return negative ? "-" + body : body;
  }
  function textFractionLiteral(options) {
    if (!options.hasTextFraction) {
      return "null";
    }
    const value = options.textFraction;
    if (isNaN(value)) {
      return "nan";
    }
    if (!(value > 0)) {
      return "0.0";
    }
    if (value >= 1) {
      return "1.0";
    }
    return swiftDoubleLiteral(value);
  }
  function buildMacPagerScript(options) {
    const values = [
      options.styleScript,
      swiftDoubleLiteral(options.fallbackProgress),
      textFractionLiteral(options),
      options.needleLiteral,
      options.hasAnchor ? "true" : "false",
      options.pageMode
    ];
    let result = MAC_PAGER_PARTS[0];
    for (let i = 0; i < values.length; i++) {
      result += values[i] + MAC_PAGER_PARTS[i + 1];
    }
    return result;
  }

  // packages/core/src/main/ets/reader/WindowsPagerScript.ts
  var WINDOWS_PAGER_SCRIPT = `/*
 * EasyRead paging engine.
 *
 * The macOS build injects a similar script into WKWebView after the page
 * loads. This version runs inside the reader iframe and exposes one uniform
 * API on \`window.easyread\` so PDF and comic viewers can present the same
 * surface to the host window.
 */
(function () {
  'use strict';

  // The comic and PDF viewers install their own API on the same document
  // origin; never clobber one that already exists.
  if (window.easyread) return;

  var stage = document.getElementById('stage');
  var flow = document.getElementById('flow');
  if (!stage || !flow) return;

  var state = {
    mode: 'scroll',
    page: 1,
    pages: 1,
    step: 0,
    pageStarts: [0],
    textIndex: null,
    textLength: 0,
    textFraction: null,
    suppress: false,
    hold: false,
    anchorHint: null,
  };

  var host = window.parent !== window ? window.parent : null;
  var querySessionId = '';
  try {
    var query = new URLSearchParams(window.location.search);
    querySessionId = query.get('sessionId') || query.get('session') || '';
  } catch (error) {
    /* no query session in older direct-test environments */
  }

  function post(type, payload) {
    if (typeof window.__erPost === 'function') {
      window.__erPost(type, payload || {});
      return;
    }
    if (!host) return;
    var message = Object.assign({ type: type }, payload || {});
    if (querySessionId && message.sessionId === undefined) message.sessionId = querySessionId;
    var targetOrigin = 'easyread://local';
    try {
      var refOrigin = new URL(document.referrer).origin;
      if (refOrigin && refOrigin !== 'null') targetOrigin = refOrigin;
    } catch (error) {
      /* keep the canonical host origin */
    }
    host.postMessage(message, targetOrigin);
  }

  // ---------------------------------------------------------------- text index
  //
  // The shelf and the phone both measure reading position as a fraction of the
  // book's text. Flattening the DOM once gives a stable mapping that survives
  // font-size changes, because it counts characters rather than pixels.
  function buildTextIndex() {
    if (state.textIndex) return state.textIndex;
    var root = document.getElementById('page') || document.body;
    var entries = [];
    var segments = [];
    var starts = new WeakMap();
    var elementStarts = new WeakMap();
    var parts = [];
    var length = 0;
    var blockTags = /^(P|DIV|H1|H2|H3|H4|H5|H6|LI|TR|BLOCKQUOTE|SECTION|ARTICLE|PRE|FIGURE)$/;

    var addBreak = function (node, after) {
      segments.push({ node: node, start: length, length: 1, after: !!after });
      length += 1;
      parts.push('\\n');
    };

    var walk = function (element) {
      var child = element.firstChild;
      while (child) {
        if (child.nodeType === 3) {
          var value = child.nodeValue || '';
          if (value.length) {
            var entry = { node: child, start: length, length: value.length };
            entries.push(entry);
            segments.push(entry);
            starts.set(child, length);
            length += value.length;
            parts.push(value);
          }
        } else if (child.nodeType === 1) {
          var tag = child.tagName;
          if (tag !== 'SCRIPT' && tag !== 'STYLE' && tag !== 'NOSCRIPT' && tag !== 'TEMPLATE') {
            elementStarts.set(child, length);
            if (tag === 'BR') {
              addBreak(child, false);
            } else {
              walk(child);
              if (blockTags.test(tag)) addBreak(child, true);
            }
          }
        }
        child = child.nextSibling;
      }
    };
    elementStarts.set(root, 0);
    walk(root);
    state.textIndex = {
      entries: entries,
      segments: segments,
      starts: starts,
      elementStarts: elementStarts,
      text: parts.join(''),
    };
    state.textLength = length;
    return state.textIndex;
  }

  function entryForOffset(offset) {
    var index = buildTextIndex();
    var entries = index.entries;
    if (!entries.length) return null;
    var lo = 0;
    var hi = entries.length - 1;
    var best = entries[0];
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (entries[mid].start <= offset) {
        best = entries[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  }

  function rangeForOffset(offset) {
    var index = buildTextIndex();
    var entry = entryForOffset(offset);
    if (!entry) return null;
    // Between two text nodes the index holds a synthetic block separator, which
    // has no glyph. Clamping such an offset to the last character of the
    // previous paragraph points at the *previous column*, so a jump that is
    // off by a single character lands a whole page early. Resolve separators
    // to the first real character that follows them instead.
    if (offset >= entry.start + entry.length) {
      var entries = index.entries;
      var lo = 0;
      var hi = entries.length - 1;
      var candidate = null;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        if (entries[mid].start >= offset) {
          candidate = entries[mid];
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      if (candidate) entry = candidate;
    }
    var value = entry.node.nodeValue || '';
    if (!value.length) return null;
    var local = Math.min(Math.max(offset - entry.start, 0), value.length - 1);
    try {
      var range = document.createRange();
      range.setStart(entry.node, local);
      range.setEnd(entry.node, Math.min(local + 1, value.length));
      return range;
    } catch (e) {
      return null;
    }
  }

  /** Map a flattened-text boundary back to a DOM Range boundary point. */
  function pointForTextOffset(offset, end) {
    var index = buildTextIndex();
    var segments = index.segments;
    if (!segments.length || !index.text.length) return null;
    var target = end ? offset - 1 : offset;
    target = Math.min(index.text.length - 1, Math.max(0, target));
    var lo = 0;
    var hi = segments.length - 1;
    var best = segments[0];
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (segments[mid].start <= target) {
        best = segments[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (best.node.nodeType === 3) {
      return {
        node: best.node,
        offset: target - best.start + (end ? 1 : 0),
      };
    }
    var parent = best.node.parentNode;
    if (!parent) return null;
    var nodeOffset = Array.prototype.indexOf.call(parent.childNodes, best.node);
    if (nodeOffset < 0) return null;
    // A block separator is the boundary just after that block. A <br>, on the
    // other hand, is a real node and can be selected by a non-collapsed Range.
    return {
      node: parent,
      offset: nodeOffset + (best.after || end ? 1 : 0),
    };
  }

  function rangeForMatch(offset, length) {
    var start = pointForTextOffset(offset, false);
    var end = pointForTextOffset(offset + length, true);
    if (!start || !end) return null;
    try {
      var range = document.createRange();
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      return range;
    } catch (error) {
      return null;
    }
  }

  function stageRect() {
    return stage.getBoundingClientRect();
  }

  function flowOffset() {
    var rect = flow.getBoundingClientRect();
    var base = stageRect();
    return { x: rect.left - base.left, y: rect.top - base.top };
  }

  function caretRangeAt(x, y) {
    if (document.caretRangeFromPoint) {
      return document.caretRangeFromPoint(x, y);
    }
    if (document.caretPositionFromPoint) {
      var position = document.caretPositionFromPoint(x, y);
      if (position) {
        var range = document.createRange();
        range.setStart(position.offsetNode, position.offset);
        range.collapse(true);
        return range;
      }
    }
    return null;
  }

  /** A point inside the text column, just below the top edge. */
  function topProbePoint() {
    var rect = stageRect();
    var metrics = computeMetrics();
    return {
      x: rect.left + Math.max(12, Math.round((metrics.viewportWidth - metrics.width) / 2) + 14),
      y: rect.top + 10,
    };
  }

  function offsetForNode(node, offset) {
    var index = buildTextIndex();
    if (node.nodeType !== 3) {
      var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
      var first = walker.nextNode();
      if (!first) return null;
      var start = index.starts.get(first);
      return start === undefined ? null : start;
    }
    var nodeStart = index.starts.get(node);
    if (nodeStart === undefined) return null;
    return nodeStart + offset;
  }

  /**
   * Caret at the top of the visible page. This only works because paged modes
   * scroll the stage natively (see applyTransform): with a translate3d on the
   * column layer, Chromium answered this probe with text several columns away
   * from the page on screen. Headings and paragraph margins push the first
   * line down, so probe a few rows like the macOS reader does.
   */
  function topCaretRange() {
    var point = topProbePoint();
    var range = caretRangeAt(point.x, point.y);
    var rect = stageRect();
    for (var dy = 18; dy <= 96 && (!range || range.startContainer.nodeType !== 3); dy += 18) {
      range = caretRangeAt(point.x, rect.top + dy);
    }
    return range;
  }

  function offsetAtTop() {
    var range = topCaretRange();
    if (!range || !range.startContainer) return null;
    return offsetForNode(range.startContainer, range.startOffset);
  }

  /** Fraction (0..1) of book text that starts at the top of the current page. */
  function textFractionAtTop() {
    var offset = offsetAtTop();
    if (offset === null || !state.textLength) return null;
    var fraction = Math.min(1, Math.max(0, offset / state.textLength));
    state.textFraction = fraction;
    return fraction;
  }

  /**
   * The text the reader is at, as the sync anchor.
   *
   * The whitespace is folded with the same rule the shared kernel uses when
   * it looks a snippet up in the text model (space, tab, newline, carriage
   * return and ideographic space). A broader rule would turn a character the
   * kernel keeps into one it does not, and the anchor would never match.
   */
  function snippetAtTop() {
    var offset = offsetAtTop();
    if (offset === null) return '';
    return buildTextIndex()
      .text.slice(offset, offset + 90)
      .replace(/[ \\t\\n\\r\\u3000]+/g, ' ')
      .trim()
      .slice(0, 80);
  }

  // ---------------------------------------------------------------- layout

  function resetFlow() {
    // Hidden overflow still preserves scroll offsets. Clear the scroll-mode
    // offset before measuring columns, or it can push the whole page offscreen.
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
    flow.style.transform = 'none';
    flow.style.height = '';
    flow.style.columnWidth = '';
    flow.style.columnGap = '';
    flow.style.columnFill = '';
    stage.style.overflowX = '';
    stage.style.overflowY = '';
  }

  /**
   * Page geometry mirrors the macOS build: the text column is capped at 760 px
   * and centred, while each page steps by the full viewport width so the
   * margins between columns stay symmetric.
   */
  function computeMetrics() {
    var viewportWidth = stage.clientWidth;
    var width = Math.min(760, viewportWidth - 96);
    if (width < 280) width = Math.max(200, viewportWidth - 48);
    return {
      viewportWidth: viewportWidth,
      width: Math.round(width),
      height: Math.max(160, Math.round(stage.clientHeight)),
      step: Math.round(viewportWidth),
      gap: Math.round(viewportWidth - width),
    };
  }

  /** Greedy vertical pagination that never cuts a block element in half. */
  function computeVerticalStarts(height) {
    var blocks = flow.querySelectorAll(
      'p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, figure, table, div.fb2-empty, div.fb2-stanza, hr, section > img'
    );
    var tops = [];
    var flowTop = flow.getBoundingClientRect().top;
    for (var i = 0; i < blocks.length; i++) {
      var rect = blocks[i].getBoundingClientRect();
      if (rect.height <= 0) continue;
      tops.push(rect.top - flowTop);
    }
    tops.sort(function (a, b) {
      return a - b;
    });

    var starts = [0];
    var total = flow.scrollHeight;
    var cursor = 0;
    var index = 0;
    var guard = 0;
    while (cursor + height < total - 1 && guard < 20000) {
      guard++;
      var limit = cursor + height;
      // Blocks are sorted and the cursor only moves forward, so the scan
      // pointer never has to backtrack \u2014 long books stay linear.
      while (index < tops.length && tops[index] <= cursor + 2) index++;
      var next = null;
      var scan = index;
      while (scan < tops.length && tops[scan] <= limit + 2) {
        next = tops[scan];
        scan++;
      }
      if (next === null || next <= cursor + height * 0.35) {
        next = limit;
      }
      starts.push(next);
      cursor = next;
    }
    return starts;
  }

  /** Re-paginate, optionally restoring a known text fraction afterwards. */
  function layoutWith(fraction) {
    var metrics = computeMetrics();
    var height = metrics.height;
    var width = metrics.width;

    resetFlow();
    flow.style.width = width + 'px';

    if (state.mode === 'scroll') {
      stage.style.overflowY = 'auto';
      stage.style.overflowX = 'hidden';
      // Measure pages as viewport heights so the indicator stays meaningful.
      var total = Math.max(flow.scrollHeight, 1);
      state.pages = Math.max(1, Math.ceil(total / height));
      state.pageStarts = [];
      for (var p = 0; p < state.pages; p++) state.pageStarts.push(p * height);
      state.step = height;
      restoreScroll(fraction);
      return;
    }

    if (state.mode === 'horizontal') {
      stage.style.overflowY = 'hidden';
      stage.style.overflowX = 'hidden';
      flow.style.height = height + 'px';
      flow.style.columnWidth = width + 'px';
      flow.style.columnGap = metrics.gap + 'px';
      flow.style.columnFill = 'auto';
      var extent = flow.scrollWidth;
      var columns = Math.max(1, Math.round((extent + metrics.gap) / metrics.step));
      // The browser rounds the used column width, so the nominal viewport step
      // drifts by a fraction of a pixel per column \u2014 a whole page once a book
      // runs into the thousands. Measure the real pitch and page from it.
      var pitch = columns > 1 ? (extent + metrics.gap) / columns : metrics.step;
      state.step = pitch;
      state.pages = columns;
      state.pageStarts = [];
      for (var i = 0; i < columns; i++) state.pageStarts.push(i * pitch);
      applyTransform();
      restoreScroll(fraction);
      return;
    }

    // vertical
    stage.style.overflowY = 'hidden';
    stage.style.overflowX = 'hidden';
    state.pageStarts = computeVerticalStarts(height);
    state.pages = state.pageStarts.length;
    state.step = height;
    applyTransform();
    restoreScroll(fraction);
  }

  /** Measure the current position first, then re-paginate. */
  function layout(preserveTextFraction) {
    var fraction = preserveTextFraction ? textFractionAtTop() : null;
    layoutWith(fraction);
  }

  function applyTransform() {
    // Paged modes scroll the stage itself, the way the macOS reader assigns
    // \`viewport.scrollLeft\`. Moving a multi-million-pixel column layer with
    // translate3d makes Chromium's caret hit testing and Range rectangles
    // disagree with what is painted \u2014 both returned text several columns away
    // from the page on screen. A native scroller keeps every measurement in
    // the layout's own coordinate system and only paints the visible page.
    var start = state.pageStarts[state.page - 1] || 0;
    flow.style.transform = 'none';
    if (state.mode === 'horizontal') {
      stage.scrollTop = 0;
      stage.scrollLeft = start;
    } else if (state.mode === 'vertical') {
      stage.scrollLeft = 0;
      stage.scrollTop = start;
    }
  }

  // ---------------------------------------------------------- turn indicators
  // Fixed edge bands match the macOS reader: a quiet chevron fades in under
  // the pointer, while the whole margin remains a previous/next click target.
  var turnZones = null;

  function ensureTurnZones() {
    if (turnZones) return turnZones;
    var chevron = {
      left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
      right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
      up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>',
      down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    };
    var make = function (direction) {
      var zone = document.createElement('div');
      zone.className = 'easyread-turn-zone';
      zone.dataset.direction = direction;
      zone.setAttribute('role', 'button');
      zone.setAttribute('tabindex', '0');
      zone.setAttribute('aria-label', direction === 'left' || direction === 'up' ? '\u4E0A\u4E00\u9875' : '\u4E0B\u4E00\u9875');
      var arrow = document.createElement('div');
      arrow.className = 'easyread-turn-arrow';
      arrow.innerHTML = chevron[direction];
      zone.appendChild(arrow);
      var activate = function (event) {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        var selection = window.getSelection();
        if (selection && String(selection).length > 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (direction === 'left' || direction === 'up') prev();
        else next();
      };
      zone.addEventListener('click', activate);
      zone.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
        // Stop here so the global Space handler cannot turn the same page twice.
        activate(event);
      });
      document.body.appendChild(zone);
      return zone;
    };
    turnZones = {
      left: make('left'),
      right: make('right'),
      up: make('up'),
      down: make('down'),
    };
    return turnZones;
  }

  function placeTurnZone(zone, visible, box) {
    zone.style.display = visible ? 'flex' : 'none';
    zone.style.left = 'auto';
    zone.style.right = 'auto';
    zone.style.top = 'auto';
    zone.style.bottom = 'auto';
    zone.style.width = 'auto';
    zone.style.height = 'auto';
    if (!visible) return;
    Object.keys(box).forEach(function (key) {
      zone.style[key] = box[key];
    });
  }

  function updateTurnZones() {
    var zones = ensureTurnZones();
    var horizontal = state.mode === 'horizontal';
    var vertical = state.mode === 'vertical';
    var color = getComputedStyle(document.body).color || '#333333';
    Object.keys(zones).forEach(function (key) {
      zones[key].style.color = color;
    });
    var metrics = computeMetrics();
    var marginX = Math.max(0, (metrics.viewportWidth - metrics.width) / 2);
    var side = Math.max(32, Math.min(96, Math.round(marginX * 0.75)));
    var band = 36;
    placeTurnZone(zones.left, horizontal, { left: '0px', top: '0px', bottom: '0px', width: side + 'px' });
    placeTurnZone(zones.right, horizontal, { right: '0px', top: '0px', bottom: '0px', width: side + 'px' });
    placeTurnZone(zones.up, vertical, { left: '0px', right: '0px', top: '0px', height: band + 'px' });
    placeTurnZone(zones.down, vertical, { left: '0px', right: '0px', bottom: '0px', height: band + 'px' });
  }

  function restoreScroll(fraction) {
    if (fraction === null || fraction === undefined) {
      snapToPage();
      return;
    }
    goToTextFraction(fraction, true);
  }

  function pageFromScroll() {
    if (state.mode === 'scroll') {
      var top = stage.scrollTop;
      var maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
      // Fractional viewport heights make floor(maxScroll / step) land on the
      // penultimate page even though the reader has reached the bottom.
      if (maxScroll <= 0 || top >= maxScroll - 2) return state.pages;
      return Math.min(state.pages, Math.max(1, Math.floor(top / state.step) + 1));
    }
    var offset = flowOffset();
    var position = state.mode === 'horizontal' ? offset.x : offset.y;
    var start = -position;
    var best = 1;
    for (var i = 0; i < state.pageStarts.length; i++) {
      if (state.pageStarts[i] <= start + state.step * 0.35) best = i + 1;
    }
    return best;
  }

  function snapToPage() {
    state.page = Math.min(state.pages, Math.max(1, state.page));
    if (state.mode === 'scroll') {
      stage.scrollTop = state.pageStarts[state.page - 1] || 0;
    } else {
      applyTransform();
    }
  }

  function setMode(mode) {
    if (mode === 'spread') mode = 'horizontal';
    if (mode === state.mode) return;
    // Capture the current passage before the geometry changes, otherwise the
    // probe would read the new layout with the old transform applied.
    var fraction = textFractionAtTop();
    state.mode = mode;
    layoutWith(fraction);
    if (fraction === null) {
      state.page = 1;
      snapToPage();
    }
    notifyIndicator();
    report(true);
  }

  function next() {
    if (state.page < state.pages) {
      state.page++;
      snapToPage();
      notifyIndicator();
      report(true);
    }
  }

  function prev() {
    if (state.page > 1) {
      state.page--;
      snapToPage();
      notifyIndicator();
      report(true);
    }
  }

  function goToPage(page, silent) {
    state.page = Math.min(state.pages, Math.max(1, Math.round(page)));
    snapToPage();
    if (!silent) {
      notifyIndicator();
      report(true);
    }
  }

  function goToFraction(fraction, silent) {
    var value = Number(fraction);
    if (!isFinite(value)) value = 0;
    var clamped = Math.min(1, Math.max(0, value));
    var target = Math.round(clamped * Math.max(0, state.pages - 1)) + 1;
    goToPage(target, silent);
  }

  /** Jump to a position measured as a fraction of the book's text. */
  function goToTextFraction(fraction, silent) {
    var clamped = Math.min(Math.max(fraction, 0), 1);
    // textFractionAtTop divides by textLength, so multiply by the same value.
    // Using textLength-1 here makes every round trip one character short,
    // which at a paragraph boundary means a whole page.
    var offset = Math.min(Math.round(clamped * state.textLength), Math.max(state.textLength - 1, 0));
    var range = rangeForOffset(offset);
    if (!range) {
      goToFraction(clamped, silent);
      return;
    }
    var rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      goToFraction(clamped, silent);
      return;
    }
    var local = flowOffset();
    var localX = rect.left - (stageRect().left + local.x);
    var localY = rect.top - (stageRect().top + local.y);

    if (state.mode === 'horizontal' || state.mode === 'vertical') {
      state.page = pageForFlowPoint(localX, localY);
      applyTransform();
    } else {
      stage.scrollTop = Math.max(0, localY);
      state.page = pageFromScroll();
    }
    if (!silent) {
      notifyIndicator();
      report(true);
    }
  }

  /** Jump to a DOM anchor ("id" or "section::id" for merged EPUB chapters). */
  function goToAnchor(anchor) {
    if (!anchor) return false;
    var target = null;
    var parts = String(anchor).split('::');
    if (parts.length > 1) {
      var section = document.getElementById(parts[0]);
      if (section) {
        target =
          (parts[1] && (section.querySelector('#' + cssEscape(parts[1])) || section.querySelector('[name="' + cssEscape(parts[1]) + '"]'))) ||
          section;
      }
    } else {
      target = document.getElementById(parts[0]) || document.querySelector('[name="' + cssEscape(parts[0]) + '"]');
    }
    if (!target) return false;
    // Remember explicit chapter jumps. An empty section or a paragraph inside a
    // chapter has no text at the top of the column, so the generic top-of-page
    // probe would otherwise fall back to the preceding chapter.
    var canonical = anchorForElement(target);
    if (
      target.tagName === 'SECTION' ||
      /^H[1-6]$/.test(target.tagName) ||
      (target.classList && target.classList.contains('ch-heading')) ||
      canonical.indexOf('::') >= 0
    ) {
      state.anchorHint = { anchor: canonical, element: target };
    } else {
      state.anchorHint = null;
    }
    var rect = target.getBoundingClientRect();
    var local = flowOffset();
    var localY = rect.top - (stageRect().top + local.y);
    var localX = rect.left - (stageRect().left + local.x);

    if (state.mode === 'horizontal' || state.mode === 'vertical') {
      state.page = pageForFlowPoint(localX, localY);
      applyTransform();
    } else {
      stage.scrollTop = Math.max(0, localY - 8);
      state.page = pageFromScroll();
    }
    notifyIndicator();
    report(true);
    return true;
  }

  function cssEscape(value) {
    if (window.CSS && CSS.escape) return CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '\\\\$&');
  }

  function anchorForElement(element) {
    if (element.tagName === 'SECTION') return element.id;
    var parent = element.parentElement;
    while (parent && parent !== flow) {
      if (parent.tagName === 'SECTION' && parent.id) {
        if (/^H[1-6]$/.test(element.tagName) || (element.classList && element.classList.contains('ch-heading'))) {
          return parent.id + '::' + element.id;
        }
        // A paragraph without its own TOC entry belongs to the nearest
        // preceding heading, never becomes a chapter anchor itself.
        var headings = parent.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id], p.ch-heading[id]');
        for (var i = headings.length - 1; i >= 0; i--) {
          var heading = headings[i];
          if (heading === element || heading.contains(element)) return parent.id + '::' + heading.id;
          if (heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) {
            return parent.id + '::' + heading.id;
          }
        }
        return parent.id;
      }
      parent = parent.parentElement;
    }
    return element.id;
  }

  /**
   * Nearest chapter section/heading at or above the top of the current page.
   * Arbitrary element ids must not steal the TOC highlight. Element offsets are
   * captured on entry, so an empty section or heading is still a valid anchor.
   */
  function visibleAnchor() {
    var hint = state.anchorHint;
    if (hint && hint.element && hint.element.isConnected) {
      var hintRect = hint.element.getBoundingClientRect();
      var box = stage.getBoundingClientRect();
      var horizontalOverlap = hintRect.right > box.left - 8 && hintRect.left < box.right + 8;
      var verticalOverlap = hintRect.height
        ? hintRect.bottom > box.top - 8 && hintRect.top < box.bottom + 8
        : hintRect.top >= box.top - 24 && hintRect.top <= box.bottom + 24;
      if (horizontalOverlap && verticalOverlap) return hint.anchor;
    }
    var fraction = textFractionAtTop();
    var index = buildTextIndex();
    var nodes = flow.querySelectorAll(
      'section[id], h1[id], h2[id], h3[id], h4[id], h5[id], h6[id], p.ch-heading[id]'
    );
    if (fraction === null) {
      return !state.textLength && nodes.length ? anchorForElement(nodes[0]) : null;
    }
    var target = fraction * state.textLength;
    var best = null;
    for (var i = 0; i < nodes.length; i++) {
      var offset = index.elementStarts.get(nodes[i]);
      if (offset === undefined) continue;
      if (offset <= target + 1) best = anchorForElement(nodes[i]);
      else break;
    }
    return best;
  }

  // ---------------------------------------------------------------- reporting

  var reportTimer = null;
  /**
   * While held, nothing is reported. The host holds reports while it restores
   * the saved position, so the page-1 state produced by setMode/setFontSize
   * cannot be mistaken for the reader's position and saved over it.
   */
  function setHold(value) {
    state.hold = !!value;
    if (!state.hold) notifyIndicator();
  }
  function report(immediate) {
    if (state.suppress || state.hold) return;
    if (reportTimer) clearTimeout(reportTimer);
    var send = function () {
      reportTimer = null;
      if (state.hold) return;
      var info = {
        page: state.page,
        pages: state.pages,
        fraction: progressFraction(),
        textFraction: textFractionAtTop(),
        snippet: snippetAtTop(),
        anchor: visibleAnchor(),
      };
      post('easyread:progress', { info: info });
    };
    if (immediate) send();
    else reportTimer = setTimeout(send, 160);
  }

  function progressFraction() {
    if (state.mode === 'scroll') {
      var max = stage.scrollHeight - stage.clientHeight;
      if (max <= 0) return state.pages <= 1 ? 0 : 0;
      return Math.min(1, Math.max(0, stage.scrollTop / max));
    }
    if (state.pages <= 1) return 0;
    return Math.min(1, Math.max(0, (state.page - 1) / (state.pages - 1)));
  }

  function notifyIndicator() {
    updateTurnZones();
    // Held during restore: the page number produced by setMode/setFontSize is
    // not the restored one and would overwrite the host's counter.
    if (!state.hold) {
      post('easyread:indicator', { page: state.page, pages: state.pages });
    }
  }

  // ---------------------------------------------------------------- find

  var findState = { hits: [], offsets: [], index: -1, query: '' };

  function clearFind() {
    findState.hits = [];
    findState.offsets = [];
    findState.index = -1;
    findState.query = '';
    if (window.CSS && CSS.highlights) {
      CSS.highlights.delete('easyread-find');
      CSS.highlights.delete('easyread-find-active');
    }
  }

  function collectHits(query) {
    clearFind();
    if (!query) return 0;
    var needle = query.toLowerCase();
    // Reuse the same flattened DOM index as position restoration. Inline tags
    // add no separator, while <br> and block boundaries contribute newlines.
    var text = buildTextIndex().text.toLowerCase();
    var from = 0;
    while (from <= text.length - needle.length && findState.hits.length < 2000) {
      var at = text.indexOf(needle, from);
      if (at < 0) break;
      var range = rangeForMatch(at, needle.length);
      if (range) {
        findState.hits.push(range);
        findState.offsets.push(at);
      }
      from = at + Math.max(needle.length, 1);
    }
    findState.query = query;

    if (window.CSS && CSS.highlights && window.Highlight) {
      var highlight = new Highlight(...findState.hits.slice(0, 2000));
      CSS.highlights.set('easyread-find', highlight);
    }
    return findState.hits.length;
  }

  /**
   * Page that owns a point in flow coordinates.
   *
   * The first character of a column does not necessarily start exactly at the
   * column's left edge: sub-pixel rounding, CJK hanging punctuation and
   * negative indents can push it slightly into the gap. A plain floor() then
   * files that character under the previous column and the jump lands a whole
   * page early (measured: a hit 0.353px left of the boundary). The previous
   * column's text ends a full column gap away, so a one-character tolerance
   * can only ever pull in characters that belong to this column.
   */
  function pageForFlowPoint(localX, localY) {
    if (state.mode === 'horizontal') {
      return Math.min(state.pages, Math.max(1, Math.floor((localX + 24) / state.step) + 1));
    }
    var best = 1;
    for (var i = 0; i < state.pageStarts.length; i++) {
      if (state.pageStarts[i] <= localY + 2) best = i + 1;
    }
    return best;
  }

  function focusHit(index, alignTop) {
    var range = findState.hits[index];
    if (!range) return false;
    findState.index = index;
    var rect = range.getBoundingClientRect();
    var local = flowOffset();
    var localY = rect.top - (stageRect().top + local.y);
    var localX = rect.left - (stageRect().left + local.x);

    if (state.mode === 'horizontal' || state.mode === 'vertical') {
      state.page = pageForFlowPoint(localX, localY);
      applyTransform();
    } else {
      stage.scrollTop = Math.max(0, alignTop ? localY : localY - stage.clientHeight / 2);
    }
    if (window.CSS && CSS.highlights && window.Highlight) {
      var previous = CSS.highlights.get('easyread-find');
      CSS.highlights.set('easyread-find-active', new Highlight(range));
      if (previous) CSS.highlights.set('easyread-find', previous);
    }
    notifyIndicator();
    report(true);
    return true;
  }

  // Whitespace-stripped view of the book text, cached per layout. Runs are
  // stored as segments instead of one offset per character: a 1M-character
  // book keeps a few thousand entries rather than a million.
  var looseIndex = { source: null, text: '', runs: [] };

  function buildLooseIndex() {
    var source = buildTextIndex().text;
    if (looseIndex.source === source) return looseIndex;
    var runs = [];
    var parts = [];
    var at = 0;
    var length = 0;
    while (at < source.length) {
      while (at < source.length && /\\s/.test(source.charAt(at))) at++;
      var start = at;
      while (at < source.length && !/\\s/.test(source.charAt(at))) at++;
      if (at === start) continue;
      var chunk = source.slice(start, at).toLowerCase();
      runs.push({ normalized: length, raw: start, length: chunk.length });
      parts.push(chunk);
      length += chunk.length;
    }
    looseIndex = { source: source, text: parts.join(''), runs: runs };
    return looseIndex;
  }

  /** Map an index in the whitespace-stripped text back to the raw text. */
  function looseRawIndex(index) {
    var runs = looseIndex.runs;
    var low = 0;
    var high = runs.length - 1;
    while (low <= high) {
      var mid = (low + high) >> 1;
      var run = runs[mid];
      if (index < run.normalized) high = mid - 1;
      else if (index >= run.normalized + run.length) low = mid + 1;
      else return run.raw + (index - run.normalized);
    }
    return -1;
  }

  function collectLooseHits(query) {
    clearFind();
    var needle = String(query || '').replace(/\\s+/g, '').toLowerCase().slice(0, 80);
    if (needle.length < 4) return 0;
    var index = buildLooseIndex();
    var text = index.text;
    var from = 0;
    while (from <= text.length - needle.length && findState.hits.length < 2000) {
      var at = text.indexOf(needle, from);
      if (at < 0) break;
      var start = looseRawIndex(at);
      var end = looseRawIndex(at + needle.length - 1);
      var range = start >= 0 && end >= start ? rangeForMatch(start, end - start + 1) : null;
      if (range) {
        findState.hits.push(range);
        findState.offsets.push(start);
      }
      from = at + Math.max(needle.length, 1);
    }
    findState.query = String(query || '');
    return findState.hits.length;
  }

  /**
   * Structural hint for an anchor hit. A cloud snippet is the first line of the
   * page, so a hit that occupies a whole block is either a heading (good) or a
   * table-of-contents link (bad). The fraction alone cannot tell them apart \u2014
   * both sit within a few hundred characters in a MOBI's per-book TOC.
   */
  function anchorHitRank(index) {
    var range = findState.hits[index];
    if (!range) return 0;
    var node = range.startContainer;
    var element = node && node.nodeType === 3 ? node.parentElement : node;
    if (!element || !element.closest) return 0;
    var rank = 0;
    if (element.closest('a[href]')) rank -= 4;
    if (element.closest('h1, h2, h3, h4, h5, h6')) rank += 3;
    var block = element.closest('p, li, div, section, blockquote, td') || element;
    var blockText = String(block.textContent || '').replace(/\\s+/g, '');
    var hitText = String(range.toString() || '').replace(/\\s+/g, '');
    if (hitText && blockText === hitText) rank += 2;
    return rank;
  }

  /** Restore a cloud anchor snippet, preferring the hit nearest the saved fraction. */
  function goToText(text, fraction, silent) {
    var count = collectLooseHits(text);
    if (!count) return false;
    var target = null;
    if (typeof fraction === 'number' && isFinite(fraction) && state.textLength > 0) {
      target = Math.min(1, Math.max(0, fraction)) * Math.max(state.textLength - 1, 0);
    }
    // A phrase repeated hundreds of times is not a reliable anchor; score the
    // closest handful and let structure decide the rest.
    var limit = Math.min(count, 200);
    var best = 0;
    var bestRank = -Infinity;
    var bestDistance = Infinity;
    for (var i = 0; i < limit; i++) {
      var rank = anchorHitRank(i);
      var distance = target === null ? i : Math.abs(findState.offsets[i] - target);
      if (rank > bestRank || (rank === bestRank && distance < bestDistance)) {
        bestRank = rank;
        bestDistance = distance;
        best = i;
      }
    }
    var moved = focusHit(best, true);
    if (silent) clearFind();
    return moved;
  }

  function find(query) {
    var count = collectHits(query);
    if (count > 0) {
      // Start from the current page rather than the beginning of the book.
      var offset = Math.round(((state.page - 1) / Math.max(state.pages, 1)) * state.textLength);
      var start = 0;
      for (var i = 0; i < findState.hits.length; i++) {
        if (findState.offsets[i] >= offset) {
          start = i;
          break;
        }
      }
      focusHit(start);
    }
    return { count: count, index: count ? findState.index + 1 : 0 };
  }

  function findNext(direction) {
    if (!findState.hits.length) return { count: 0, index: 0 };
    var next = findState.index + (direction >= 0 ? 1 : -1);
    if (next < 0) next = findState.hits.length - 1;
    if (next >= findState.hits.length) next = 0;
    focusHit(next);
    return { count: findState.hits.length, index: next + 1 };
  }

  // ---------------------------------------------------------------- events

  function onScroll() {
    if (state.mode !== 'scroll') return;
    state.page = pageFromScroll();
    notifyIndicator();
    report(false);
  }
  stage.addEventListener('scroll', onScroll, { passive: true });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      layout(true);
      notifyIndicator();
      report(true);
    }, 140);
  });

  window.addEventListener('keydown', function (event) {
    if (event.defaultPrevented) return;
    var target = event.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (['ArrowRight', 'PageDown', ' '].includes(event.key)) {
      if (changeModePage(1)) event.preventDefault();
    } else if (['ArrowLeft', 'PageUp'].includes(event.key)) {
      if (changeModePage(-1)) event.preventDefault();
    } else if (event.key === 'ArrowDown') {
      if (state.mode === 'scroll') {
        stage.scrollTop += 80;
        event.preventDefault();
      }
    } else if (event.key === 'ArrowUp') {
      if (state.mode === 'scroll') {
        stage.scrollTop -= 80;
        event.preventDefault();
      }
    }
  });

  function changeModePage(delta) {
    if (state.mode === 'scroll') return false;
    if (delta > 0) next();
    else prev();
    return true;
  }

  // Click zones: left third / right two thirds, only in paged modes.
  stage.addEventListener('click', function (event) {
    if (state.mode === 'scroll') return;
    if (event.target && event.target.closest && event.target.closest('a')) return;
    var selection = window.getSelection();
    if (selection && String(selection).length > 0) return;
    var rect = stageRect();
    var ratio = (event.clientX - rect.left) / Math.max(rect.width, 1);
    if (ratio < 0.32) prev();
    else if (ratio > 0.68) next();
  });

  var wheelAccumulator = 0;
  var wheelTimer = null;
  stage.addEventListener(
    'wheel',
    function (event) {
      if (state.mode === 'scroll') return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.6) {
        event.preventDefault();
        wheelAccumulator += event.deltaX;
      } else {
        event.preventDefault();
        wheelAccumulator += event.deltaY;
      }
      if (wheelTimer) clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () {
        wheelAccumulator = 0;
      }, 220);
      if (Math.abs(wheelAccumulator) > 60) {
        if (wheelAccumulator > 0) next();
        else prev();
        wheelAccumulator = 0;
      }
    },
    { passive: false }
  );

  // ---------------------------------------------------------------- styling

  function setFontSize(px) {
    var fraction = textFractionAtTop();
    document.documentElement.style.setProperty('--font-size', px + 'px');
    layoutWith(fraction);
    notifyIndicator();
    report(true);
  }

  function setLineHeight(value) {
    var fraction = textFractionAtTop();
    document.documentElement.style.setProperty('--line-height', String(value));
    layoutWith(fraction);
    notifyIndicator();
    report(true);
  }

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    updateTurnZones();
  }

  function metrics() {
    return {
      pages: state.pages,
      page: state.page,
      total: state.textLength,
      mode: state.mode,
    };
  }

  // ---------------------------------------------------------------- boot

  var readyResolve = null;
  var initialLayoutDone = false;
  var startRequested = false;
  var readyPromise = new Promise(function (resolve) {
    readyResolve = resolve;
  });

  function waitForFonts() {
    return new Promise(function (resolve) {
      if (!document.fonts || !document.fonts.ready) {
        resolve();
        return;
      }
      var settled = false;
      var timer = null;
      var finish = function () {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve();
      };
      // A broken webfont must never leave the host's loading overlay stuck.
      timer = setTimeout(finish, 2000);
      try {
        Promise.resolve(document.fonts.ready).then(finish, finish);
      } catch (error) {
        finish();
      }
    });
  }

  function onFontsLoaded() {
    if (!initialLayoutDone) return;
    // The new font is already in effect by loadingdone, so probing now would
    // read a different passage. Restore the last stable text offset instead.
    layoutWith(state.textFraction);
    notifyIndicator();
    report(true);
  }

  window.easyread = {
    kind: 'text',
    ready: readyPromise,
    setMode: setMode,
    getMode: function () {
      return state.mode;
    },
    next: next,
    prev: prev,
    goToPage: goToPage,
    goToFraction: goToFraction,
    goToTextFraction: goToTextFraction,
    goToAnchor: goToAnchor,
    getProgress: function () {
      return {
        page: state.page,
        pages: state.pages,
        fraction: progressFraction(),
        textFraction: textFractionAtTop(),
        snippet: snippetAtTop(),
        anchor: visibleAnchor(),
      };
    },
    hold: setHold,
    setFontSize: setFontSize,
    setLineHeight: setLineHeight,
    setTheme: setTheme,
    find: find,
    findNext: findNext,
    goToText: goToText,
    clearFind: clearFind,
    selectionText: function () {
      return String(window.getSelection() || '').slice(0, 400);
    },
    metrics: metrics,
    relayout: function () {
      layout(true);
    },
  };

  function boot() {
    // The host stores the reader style on the shared origin so the first
    // painted frame already has the right theme and type size.
    try {
      var saved = JSON.parse(window.localStorage.getItem('easyread.readerStyle') || 'null');
      if (saved) {
        if (saved.theme) document.documentElement.setAttribute('data-theme', saved.theme);
        if (saved.fontSize) {
          document.documentElement.style.setProperty('--font-size', saved.fontSize + 'px');
        }
        if (saved.lineHeight) {
          document.documentElement.style.setProperty('--line-height', String(saved.lineHeight));
        }
      }
    } catch (error) {
      /* no stored style */
    }
    setTheme(document.documentElement.getAttribute('data-theme') || 'paper');
    if (document.fonts && document.fonts.addEventListener) {
      document.fonts.addEventListener('loadingdone', onFontsLoaded);
    }
    // Wait for images, then fonts, so the first layout counts every column.
    var start = function () {
      if (startRequested) return;
      startRequested = true;
      waitForFonts().then(function () {
        buildTextIndex();
        layout(false);
        initialLayoutDone = true;
        notifyIndicator();
        post('easyread:ready', {});
        readyResolve(true);
      });
    };
    if (document.readyState === 'complete') {
      setTimeout(start, 0);
    } else {
      window.addEventListener('load', function () {
        setTimeout(start, 0);
      });
    }
  }

  boot();
})();
`;
  function buildWindowsPagerScript() {
    return WINDOWS_PAGER_SCRIPT;
  }

  // packages/core/src/main/ets/reader/ReaderDocumentShell.ts
  var NONCE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  var DEFAULT_READER_VIEWPORT = "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no";
  var DEFAULT_READER_BODY_OPEN = '<div id="er-frame"><div id="er-viewport"><div id="er-paged" class="er-content">';
  var DEFAULT_READER_BODY_CLOSE = "</div></div></div>";
  var ANDROID_READER_BRIDGE_SCRIPT = 'window.easyread = { postMessage: function (value) {  try { parent.postMessage(value, "*"); } catch (error) { }} };';
  function strOr(value, fallback) {
    return value !== void 0 ? value : fallback;
  }
  function escapeHtmlText(text) {
    return text.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;").split('"').join("&quot;");
  }
  function escapeHtmlTitle(text) {
    return text.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;");
  }
  function escapeStyleCloseTag(css, caseInsensitive = true) {
    if (caseInsensitive) {
      return css.replace(/<\/style/gi, "<\\/style");
    }
    return css.split("</style").join("<\\/style");
  }
  function escapeReaderConfigScriptJson(configJson) {
    return configJson.split("<").join("\\u003c");
  }
  function encodeReaderConfigScriptJson(config) {
    return escapeReaderConfigScriptJson(JsonCodec.stringify(config, false, false, false));
  }
  function generateReaderNonce(length = 24, randomFn = null) {
    const size = Math.max(16, Math.floor(length));
    const nextRandom = randomFn !== null ? randomFn : Math.random;
    let nonce = "";
    for (let i = 0; i < size; i++) {
      const sample = nextRandom();
      const bounded = Math.min(0.999999999, Math.max(0, sample));
      nonce += NONCE_ALPHABET.charAt(Math.floor(bounded * NONCE_ALPHABET.length));
    }
    return nonce;
  }
  function buildReaderCsp(nonce, options = null) {
    const styleSrc = options !== null ? strOr(options.styleSrc, "'unsafe-inline'") : "'unsafe-inline'";
    const imgSrc = options !== null ? strOr(options.imgSrc, "file: data: blob: https:") : "file: data: blob: https:";
    const fontSrc = options !== null ? strOr(options.fontSrc, "file: data:") : "file: data:";
    const mediaSrc = options !== null ? strOr(options.mediaSrc, "file:") : "file:";
    const connectSrc = options !== null ? strOr(options.connectSrc, "'none'") : "'none'";
    return "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src " + styleSrc + "; img-src " + imgSrc + "; font-src " + fontSrc + "; media-src " + mediaSrc + "; connect-src " + connectSrc + "; frame-src 'none'; child-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
  }
  function harmonyReaderCsp(nonce) {
    return buildReaderCsp(nonce, null);
  }
  function androidReaderCsp(nonce) {
    const options = {
      styleSrc: "'self' 'unsafe-inline'",
      imgSrc: "'self' data: blob: https:",
      fontSrc: "'self' data:",
      mediaSrc: "'self'",
      connectSrc: "'none'"
    };
    return buildReaderCsp(nonce, options);
  }
  function buildReaderCspMeta(policy) {
    return '<meta http-equiv="Content-Security-Policy" content="' + policy + '"/>';
  }
  function buildReaderScriptTag(nonce, body) {
    return '<script nonce="' + nonce + '">' + body + "</script>";
  }
  function wrapReaderHtml(options) {
    const nonce = options.nonce !== void 0 && options.nonce.length > 0 ? options.nonce : generateReaderNonce();
    const lang = strOr(options.lang, "zh");
    let htmlOpen = '<html lang="' + escapeHtmlText(lang) + '"';
    const theme = strOr(options.theme, "");
    if (theme.length > 0) {
      htmlOpen += ' data-theme="' + escapeHtmlText(theme) + '"';
    }
    const fontFamily = strOr(options.fontFamily, "");
    if (fontFamily.length > 0) {
      htmlOpen += ' data-font="' + escapeHtmlText(fontFamily) + '"';
    }
    const htmlExtraAttrs = strOr(options.htmlExtraAttrs, "");
    if (htmlExtraAttrs.length > 0) {
      htmlOpen += " " + htmlExtraAttrs;
    }
    htmlOpen += ">";
    const metaLines = [];
    const cspPolicy = options.cspPolicy !== void 0 ? options.cspPolicy : harmonyReaderCsp(nonce);
    const cspMeta = cspPolicy.length > 0 ? buildReaderCspMeta(cspPolicy) : "";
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
    const headExtraMeta = strOr(options.headExtraMeta, "");
    if (headExtraMeta.length > 0) {
      metaLines.push(headExtraMeta);
    }
    const safeCss = escapeStyleCloseTag(options.cssText, options.cssCaseInsensitiveEscape !== false);
    const bodyOpen = strOr(options.bodyContainerOpen, DEFAULT_READER_BODY_OPEN);
    const bodyClose = strOr(options.bodyContainerClose, DEFAULT_READER_BODY_CLOSE);
    const lines = [];
    lines.push("<!DOCTYPE html>");
    lines.push(htmlOpen);
    lines.push("<head>");
    for (let i = 0; i < metaLines.length; i++) {
      lines.push(metaLines[i]);
    }
    lines.push("<title>" + escapeHtmlTitle(options.title) + "</title>");
    lines.push("<style>\n" + safeCss + "\n</style>");
    const headExtraEnd = strOr(options.headExtraEnd, "");
    if (headExtraEnd.length > 0) {
      lines.push(headExtraEnd);
    }
    lines.push("</head>");
    lines.push("<body>");
    lines.push(bodyOpen + options.bodyInnerHtml + bodyClose);
    const scriptsBeforeConfig = options.scriptsBeforeConfig;
    if (scriptsBeforeConfig !== void 0) {
      for (let i = 0; i < scriptsBeforeConfig.length; i++) {
        lines.push(buildReaderScriptTag(nonce, scriptsBeforeConfig[i]));
      }
    }
    const configJson = strOr(options.configJson, "");
    if (configJson.length > 0) {
      lines.push(buildReaderScriptTag(
        nonce,
        "window.__EASYREAD__ = " + escapeReaderConfigScriptJson(configJson) + ";"
      ));
    }
    const scripts = options.scripts;
    if (scripts !== void 0) {
      for (let i = 0; i < scripts.length; i++) {
        lines.push(buildReaderScriptTag(nonce, scripts[i]));
      }
    }
    lines.push("</body>");
    lines.push("</html>");
    return lines.join("\n");
  }

  // packages/core/src/main/ets/parser/BridgeRender.ts
  var BridgeRenderChapter = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "level", 0);
      __publicField(this, "progress", 0);
      __publicField(this, "anchorId", "");
      __publicField(this, "locatorText", "");
      __publicField(this, "pageIndex", -1);
    }
  };
  var BridgeRenderResult = class {
    constructor() {
      __publicField(this, "title", "");
      __publicField(this, "author", "");
      __publicField(this, "html", "");
      __publicField(this, "css", "");
      __publicField(this, "coverPath", "");
      __publicField(this, "encodingWarning", "");
      /** Non-empty when the renderer failed (renderBookBytes returns errors in book.error). */
      __publicField(this, "error", "");
      __publicField(this, "chapters", []);
      /** Cover image bytes matched from assets by coverPath, or null when absent. */
      __publicField(this, "coverBytes", null);
      /** Base64 of coverBytes, or '' when there is no cover. */
      __publicField(this, "coverBase64", "");
      /** MIME type of the matched cover asset, or '' when absent. */
      __publicField(this, "coverMime", "");
      /** True when the render produced a text model (regardless of includeTextModel). */
      __publicField(this, "hasTextModel", false);
      /** Text model total character count (0 when no text model). */
      __publicField(this, "textModelLength", 0);
      /** Only populated when renderForBridge is called with includeTextModel = true. */
      __publicField(this, "textModel", null);
    }
  };
  var BASE64_ALPHABET2 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function bytesToBase64(bytes) {
    let out = "";
    const len = bytes.length;
    let i = 0;
    while (i < len) {
      const b0 = bytes[i] & 255;
      const b1 = i + 1 < len ? bytes[i + 1] & 255 : 0;
      const b2 = i + 2 < len ? bytes[i + 2] & 255 : 0;
      const triple = b0 << 16 | b1 << 8 | b2;
      out += BASE64_ALPHABET2.charAt(triple >>> 18 & 63);
      out += BASE64_ALPHABET2.charAt(triple >>> 12 & 63);
      out += i + 1 < len ? BASE64_ALPHABET2.charAt(triple >>> 6 & 63) : "=";
      out += i + 2 < len ? BASE64_ALPHABET2.charAt(triple & 63) : "=";
      i += 3;
    }
    return out;
  }
  function normalizeFormat(format) {
    let value = format.trim().toUpperCase();
    while (value.startsWith(".")) {
      value = value.substring(1);
    }
    return value === "MARKDOWN" ? "MD" : value;
  }
  function findCoverAsset(assets, coverPath) {
    if (coverPath.length === 0) {
      return null;
    }
    for (let i = 0; i < assets.length; i++) {
      if (assets[i].path === coverPath) {
        return assets[i];
      }
    }
    for (let i = 0; i < assets.length; i++) {
      if (assets[i].path.endsWith("/" + coverPath)) {
        return assets[i];
      }
    }
    return null;
  }
  function renderForBridge(format, bytes, publisherStyles, imageLoader = null, includeTextModel = false) {
    const options = new RenderDispatchOptions();
    options.publisherStyles = publisherStyles;
    options.imageLoader = imageLoader;
    const book = renderBookBytes(normalizeFormat(format), bytes, options);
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

  // packages/core/src/main/ets/sync/BridgeSyncPosition.ts
  function normalizePositionFormat(format) {
    return format.trim().toUpperCase();
  }
  function positionPercentFromLocal(format, localFraction, model, pageCount, shownPercent, locatorText = "", locatorProgress = -1, localTextAnchor = "", localTextAnchorProgress = -1) {
    const payload = positionPayloadWithLocalAnchor(
      format,
      localFraction,
      model,
      pageCount,
      shownPercent,
      locatorText,
      locatorProgress,
      localTextAnchor,
      localTextAnchorProgress
    );
    return payload !== null ? payload.percent : null;
  }
  function positionPayloadWithLocalAnchor(format, localFraction, model, pageCount, shownPercent, locatorText = "", locatorProgress = -1, localTextAnchor = "", localTextAnchorProgress = -1) {
    const normalized = normalizePositionFormat(format);
    if (normalized === "PDF" || BookFormats.isComic(normalized) || model === null || model.totalLength <= 0 || model.chapters.length === 0 || localTextAnchor.length === 0 || localTextAnchorProgress < 0) {
      return SyncRules.positionPayload(new ZenPositionRequest(
        normalized,
        pageCount,
        localFraction,
        locatorText,
        locatorProgress,
        shownPercent
      ), model);
    }
    const clamped = Math.min(Math.max(localFraction, 0), 1);
    if (Math.abs(localTextAnchorProgress - clamped) <= 0.01) {
      const anchored = ZenTextLocator.locateByText(localTextAnchor, clamped, model);
      if (anchored !== null) {
        if (shownPercent >= 0) {
          anchored.percent = Math.min(Math.max(shownPercent * 100, 0), 100);
        }
        return anchored;
      }
    }
    return SyncRules.positionPayload(new ZenPositionRequest(
      normalized,
      pageCount,
      localFraction,
      locatorText,
      locatorProgress,
      shownPercent
    ), model);
  }
  function localFractionFromCloud(format, percentValue, entryFields, model, pageCount) {
    return SyncRules.remotePosition(
      normalizePositionFormat(format),
      pageCount,
      entryFields,
      percentValue,
      model
    );
  }
  function localFractionFromCloudEntry(format, entryFields, model, pageCount) {
    return localFractionFromCloud(
      format,
      SyncRules.num(entryFields, "progress", -1),
      entryFields,
      model,
      pageCount
    );
  }

  // packages/core/src/main/ets/parser/DomTextModel.ts
  var BLOCK_TAGS = /^(P|DIV|H1|H2|H3|H4|H5|H6|LI|TR|BLOCKQUOTE|SECTION|ARTICLE|PRE|FIGURE)$/;
  var SKIP_TAGS = ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"];
  function callGetAttribute(el, name) {
    if (typeof el.getAttribute === "function") {
      return el.getAttribute(name);
    }
    return null;
  }
  function attrOf(el, name) {
    const value = callGetAttribute(el, name);
    return value !== null && value !== void 0 ? value : "";
  }
  function addBreak(state) {
    state.parts.push("\n");
    state.length += 1;
  }
  function walkDom(element, state) {
    let child = element.firstChild;
    while (child !== null && child !== void 0) {
      if (child.nodeType === 3) {
        const value = child.nodeValue !== void 0 && child.nodeValue !== null ? child.nodeValue : "";
        if (value.length > 0) {
          state.parts.push(value);
          state.length += value.length;
        }
      } else if (child.nodeType === 1) {
        const tag = String(child.tagName !== void 0 && child.tagName !== null ? child.tagName : "").toUpperCase();
        if (SKIP_TAGS.indexOf(tag) === -1) {
          state.elementStarts.set(child, state.length);
          const id = callGetAttribute(child, "id");
          const name = callGetAttribute(child, "name");
          if (id !== null && id !== void 0 && id.length > 0 && !state.byId.has(id)) {
            state.byId.set(id, child);
          }
          if (name !== null && name !== void 0 && name.length > 0 && !state.byName.has(name)) {
            state.byName.set(name, child);
          }
          if (tag === "BR") {
            addBreak(state);
          } else {
            walkDom(child, state);
            if (BLOCK_TAGS.test(tag)) {
              addBreak(state);
            }
          }
        }
      }
      child = child.nextSibling;
    }
  }
  function collectTextIndex(root) {
    const state = {
      parts: [],
      elementStarts: /* @__PURE__ */ new Map(),
      byId: /* @__PURE__ */ new Map(),
      byName: /* @__PURE__ */ new Map(),
      length: 0
    };
    walkDom(root, state);
    return {
      text: state.parts.join(""),
      elementStarts: state.elementStarts,
      byId: state.byId,
      byName: state.byName,
      length: state.length
    };
  }
  function findDescendant(root, predicate) {
    let child = root.firstChild;
    while (child !== null && child !== void 0) {
      if (child.nodeType === 1) {
        if (predicate(child)) {
          return child;
        }
        const inner = findDescendant(child, predicate);
        if (inner !== null) {
          return inner;
        }
      }
      child = child.nextSibling;
    }
    return null;
  }
  function anchorOffset(anchor, index) {
    if (anchor.length === 0) {
      return null;
    }
    const parts = String(anchor).split("::");
    let target = null;
    if (parts.length > 1) {
      const section = index.byId.get(parts[0]);
      if (section !== void 0) {
        let inner = null;
        if (parts[1].length > 0) {
          inner = findDescendant(section, (el) => attrOf(el, "id") === parts[1]);
          if (inner === null) {
            inner = findDescendant(section, (el) => attrOf(el, "name") === parts[1]);
          }
        }
        target = inner !== null ? inner : section;
      }
    } else {
      const byIdTarget = index.byId.get(parts[0]);
      const byNameTarget = index.byName.get(parts[0]);
      target = byIdTarget !== void 0 ? byIdTarget : byNameTarget !== void 0 ? byNameTarget : null;
    }
    if (target === null || !index.elementStarts.has(target)) {
      return null;
    }
    const offset = index.elementStarts.get(target);
    return offset !== void 0 ? offset : null;
  }
  function modelFromDomRoot(root, chapters = null) {
    if (root === null || root === void 0) {
      return { chapters: [], totalLength: 0 };
    }
    const index = collectTextIndex(root);
    const text = index.text;
    const length = index.length;
    if (length === 0) {
      return { chapters: [], totalLength: 0 };
    }
    const bounds = [0];
    const chapterList = chapters !== null && Array.isArray(chapters) ? chapters : [];
    for (const chapter of chapterList) {
      const anchor = chapter !== null && chapter !== void 0 && typeof chapter.anchor === "string" ? chapter.anchor : "";
      const raw = anchorOffset(anchor, index);
      if (raw === null) {
        continue;
      }
      const offset = Math.min(Math.max(raw, 0), length);
      if (offset > bounds[bounds.length - 1]) {
        bounds.push(offset);
      }
    }
    if (length > bounds[bounds.length - 1]) {
      bounds.push(length);
    }
    const modelChapters = [];
    let cursor = 0;
    for (let i = 0; i + 1 < bounds.length; i++) {
      const slice = text.slice(bounds[i], bounds[i + 1]);
      if (slice.length === 0) {
        continue;
      }
      modelChapters.push({ text: slice, start: cursor, length: slice.length });
      cursor += slice.length;
    }
    return { chapters: modelChapters, totalLength: cursor };
  }
  return __toCommonJS(Index_exports);
})();

/**
 * Thin wrapper around the Android @JavascriptInterface. Everything that
 * cannot be done from a WebView (sandboxed file access, WebDAV, PDF and CBZ
 * extraction) is routed through here.
 *
 * Every native method takes the per-process boot token as its first argument.
 * The token is read from window.__EASYREAD_BOOT_TOKEN__ (injected only into the
 * served index.html), removed from window and the DOM immediately, and kept
 * only in this module's closure.
 */

export interface AppPathsInfo {
  files: string;
  cache: string;
  books: string;
  cloudBooks: string;
}

export interface ImportedFile {
  name: string;
  path: string;
  size: number;
}

export interface ImportResult {
  ok: boolean;
  cancelled?: boolean;
  source?: string;
  files: ImportedFile[];
  skipped?: string[];
}

export interface NativeHttpResponse {
  id: string;
  ok: boolean;
  status: number;
  statusText?: string;
  headers?: Record<string, string>;
  text?: string;
  size?: number;
  path?: string;
  error?: string;
}

export interface PdfInfoResult {
  id: string;
  ok: boolean;
  pages?: number;
  width?: number;
  height?: number;
  error?: string;
}

export interface PdfPageResult {
  id: string;
  ok: boolean;
  index?: number;
  path?: string;
  width?: number;
  height?: number;
  error?: string;
}

export interface ComicInfoResult {
  id: string;
  ok: boolean;
  pages?: number;
  error?: string;
}

export interface ComicPageResult {
  id: string;
  ok: boolean;
  index?: number;
  path?: string;
  width?: number;
  height?: number;
  entry?: string;
  error?: string;
}

interface NativeApi {
  version(token: string): string;
  debugFlag(token: string): boolean;
  paths(token: string): string;
  readText(token: string, path: string): string;
  readBase64(token: string, path: string): string;
  readChunkBase64(token: string, path: string, offset: number, length: number): string;
  writeBase64(token: string, path: string, base64: string): boolean;
  writeText(token: string, path: string, text: string): boolean;
  exists(token: string, path: string): boolean;
  fileSize(token: string, path: string): number;
  mtime(token: string, path: string): number;
  list(token: string, path: string): string;
  delete(token: string, path: string): boolean;
  mkdirs(token: string, path: string): boolean;
  rename(token: string, from: string, to: string): boolean;
  sha256(token: string, path: string): string;
  sha256Async(token: string, id: string, path: string): void;
  secretPut(token: string, key: string, plainValue: string): boolean;
  secretGet(token: string, key: string): string;
  secretDelete(token: string, key: string): boolean;
  importBooks(token: string, source: string): void;
  httpRequest(token: string, id: string, method: string, url: string, headersJson: string,
    bodyPath: string, bodyText: string, destPath: string, contentType: string): void;
  httpCancel(token: string, id: string): void;
  pdfInfo(token: string, id: string, path: string): void;
  pdfPage(token: string, id: string, path: string, index: number, width: number): void;
  pdfClear(token: string, path: string): void;
  comicInfo(token: string, id: string, path: string): void;
  comicPage(token: string, id: string, path: string, index: number): void;
  comicClear(token: string, path: string): void;
  setTheme(token: string, bg: string, fg: string, lightBars: boolean): void;
  setImmersive(token: string, immersive: boolean): void;
  keepScreenOn(token: string, keep: boolean): void;
  keyboardOverlay(token: string, overlay: boolean): void;
  openExternal(token: string, url: string): void;
  toast(token: string, text: string): void;
  finishApp(token: string): void;
  tmpDir(token: string): string;
}

const MAX_READ_BYTES = 512 * 1024 * 1024;
const READ_CHUNK_BYTES = 2 * 1024 * 1024;
const HTTP_DEFAULT_TIMEOUT_MS = 75000;
const HTTP_LARGE_TIMEOUT_MS = 180000;
const PDF_COMIC_TIMEOUT_MS = 45000;
const SHA_DEFAULT_TIMEOUT_MS = 120000;

let cachedBootToken: string | null = null;

export function consumeBootToken(winLike: any): string {
  if (cachedBootToken !== null) {
    return cachedBootToken;
  }
  let token = '';
  try {
    if (winLike && typeof winLike.__EASYREAD_BOOT_TOKEN__ === 'string') {
      token = winLike.__EASYREAD_BOOT_TOKEN__;
    }
    if (winLike && '__EASYREAD_BOOT_TOKEN__' in winLike) {
      try {
        delete winLike.__EASYREAD_BOOT_TOKEN__;
      } catch (deleteError) {
        try {
          winLike.__EASYREAD_BOOT_TOKEN__ = undefined;
        } catch (assignError) {
        }
      }
    }
    const doc = winLike ? winLike.document : null;
    if (doc && typeof doc.querySelectorAll === 'function') {
      const scripts = doc.querySelectorAll('script[data-er-token], script#er-boot');
      for (let i = 0; i < scripts.length; i++) {
        const script = scripts[i];
        if (script && typeof script.remove === 'function') {
          script.remove();
        }
      }
    }
    if (doc && typeof doc.getElementById === 'function') {
      const byId = doc.getElementById('er-boot');
      if (byId && typeof byId.remove === 'function') {
        byId.remove();
      }
    }
  } catch (error) {
    // Token string was already captured into the closure.
  }
  cachedBootToken = token;
  return token;
}

export function __resetBridgeTokenForTests(): void {
  cachedBootToken = null;
}

function bridgeToken(): string {
  if (cachedBootToken === null && typeof window !== 'undefined') {
    consumeBootToken(window);
  }
  return cachedBootToken !== null ? cachedBootToken : '';
}

function api(): NativeApi {
  const value = (window as unknown as { Native?: NativeApi }).Native;
  if (!value) {
    throw new Error('原生桥接尚未就绪');
  }
  return value;
}

const listeners: Map<string, Array<(payload: unknown) => void>> = new Map();

export function onNative(event: string, handler: (payload: unknown) => void): () => void {
  const list = listeners.get(event) || [];
  list.push(handler);
  listeners.set(event, list);
  return (): void => {
    const current = listeners.get(event) || [];
    const index = current.indexOf(handler);
    if (index >= 0) {
      current.splice(index, 1);
    }
  };
}

function emit(event: string, payload: unknown): void {
  const list = listeners.get(event);
  if (!list) {
    return;
  }
  for (let i = 0; i < list.length; i++) {
    try {
      list[i](payload);
    } catch (error) {
      logError('原生事件处理失败', error);
    }
  }
}

let debugBuild: boolean | null = null;

/** Whether the app runs as a debug build. */
export function isDebugBuild(): boolean {
  if (debugBuild !== null) {
    return debugBuild;
  }
  try {
    debugBuild = api().debugFlag(bridgeToken()) === true;
  } catch (error) {
    // The bridge is not ready yet; try again later.
    return false;
  }
  return debugBuild;
}

/**
 * Writes a diagnostic line.
 *
 * The release build must not print payloads that may hold personal data, so
 * only a short marker is written there; the debug build gets the details.
 */
export function logError(message: string, error?: unknown): void {
  if (isDebugBuild()) {
    console.error('[EasyRead] ' + message, error);
    return;
  }
  console.error('[EasyRead] ' + message);
}

interface HttpWaiter {
  resolve: (value: NativeHttpResponse) => void;
  reject: (error: Error) => void;
  progress: ((bytes: number, total: number, direction: string) => void) | null;
  timer: any;
  onEnd: ((id: string) => void) | null;
}

interface ShaWaiter {
  resolve: (value: string) => void;
  reject: (error: Error) => void;
  timer: any;
}

interface ResultWaiter<T> {
  resolve: (value: T) => void;
  timer: any;
  failure: (message: string) => T;
}

const httpWaiters: Map<string, HttpWaiter> = new Map();
const shaWaiters: Map<string, ShaWaiter> = new Map();
const pdfInfoWaiters: Map<string, ResultWaiter<PdfInfoResult>> = new Map();
const pdfPageWaiters: Map<string, ResultWaiter<PdfPageResult>> = new Map();
const comicInfoWaiters: Map<string, ResultWaiter<ComicInfoResult>> = new Map();
const comicPageWaiters: Map<string, ResultWaiter<ComicPageResult>> = new Map();
let sequence = 0;

function randomHex(bytesCount: number): string {
  const out: string[] = [];
  try {
    const cryptoObj = (globalThis as any).crypto;
    if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
      const bytes = new Uint8Array(bytesCount);
      cryptoObj.getRandomValues(bytes);
      for (let i = 0; i < bytes.length; i++) {
        out.push((bytes[i] < 16 ? '0' : '') + bytes[i].toString(16));
      }
      return out.join('');
    }
  } catch (error) {
  }
  for (let i = 0; i < bytesCount * 2; i++) {
    out.push(Math.floor(Math.random() * 16).toString(16));
  }
  return out.join('');
}

function nextId(prefix: string): string {
  sequence += 1;
  return prefix + '-' + randomHex(16) + '-' + sequence.toString(36);
}

function parse(json: string): any {
  try {
    return JSON.parse(json);
  } catch (error) {
    return {};
  }
}

function settleResult<T>(map: Map<string, ResultWaiter<T>>, data: { id: string } & T): void {
  const waiter = map.get(data.id);
  if (!waiter) {
    return;
  }
  clearTimeout(waiter.timer);
  map.delete(data.id);
  waiter.resolve(data);
}

export function installNativeCallbacks(): void {
  (window as unknown as { NativeUI: unknown }).NativeUI = {
    onImportStarted: (json: string): void => emit('importStarted', parse(json)),
    onImportDone: (json: string): void => emit('importDone', parse(json)),
    onHttpResult: (json: string): void => {
      const data = parse(json) as NativeHttpResponse;
      const waiter = httpWaiters.get(data.id);
      if (!waiter) {
        return;
      }
      clearTimeout(waiter.timer);
      httpWaiters.delete(data.id);
      if (waiter.onEnd) {
        waiter.onEnd(data.id);
      }
      if (data.ok || (data.status && data.status > 0)) {
        waiter.resolve(data);
      } else {
        waiter.reject(new Error(data.error || '网络请求失败'));
      }
    },
    onHttpProgress: (json: string): void => {
      const data = parse(json);
      const waiter = httpWaiters.get(data.id);
      if (waiter && waiter.progress) {
        waiter.progress(Number(data.bytes) || 0, Number(data.total) || 0, String(data.direction || ''));
      }
    },
    onSha256Result: (json: string): void => {
      const data = parse(json);
      const id = String(data.id || '');
      const waiter = shaWaiters.get(id);
      if (!waiter) {
        return;
      }
      clearTimeout(waiter.timer);
      shaWaiters.delete(id);
      if (data.ok && typeof data.sha256 === 'string' && data.sha256.length > 0) {
        waiter.resolve(data.sha256);
      } else {
        waiter.reject(new Error(data.error || '计算文件哈希失败'));
      }
    },
    onPdfInfo: (json: string): void => settleResult(pdfInfoWaiters, parse(json)),
    onPdfPage: (json: string): void => settleResult(pdfPageWaiters, parse(json)),
    onComicInfo: (json: string): void => settleResult(comicInfoWaiters, parse(json)),
    onComicPage: (json: string): void => settleResult(comicPageWaiters, parse(json))
  };
}

export function version(): string {
  try {
    return api().version(bridgeToken());
  } catch (error) {
    return 'web';
  }
}

export function paths(): AppPathsInfo {
  try {
    return parse(api().paths(bridgeToken())) as AppPathsInfo;
  } catch (error) {
    return { files: '', cache: '', books: '', cloudBooks: '' };
  }
}

export function readText(path: string): string {
  try {
    return api().readText(bridgeToken(), path);
  } catch (error) {
    return '';
  }
}

export function readBase64(path: string): string {
  try {
    return api().readBase64(bridgeToken(), path);
  } catch (error) {
    return '';
  }
}

export function base64ToBytes(value: string): Uint8Array {
  if (!value) {
    return new Uint8Array(0);
  }
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch (error) {
    return new Uint8Array(0);
  }
}

/** Decodes one Base64 chunk straight into target at targetOffset (no extra array copy). */
export function base64ToBytesInto(value: string, target: Uint8Array, targetOffset: number): number {
  if (!value) {
    return 0;
  }
  const binary = atob(value);
  if (targetOffset < 0 || targetOffset + binary.length > target.length) {
    throw new Error('读取分块超出目标缓冲区');
  }
  for (let i = 0; i < binary.length; i++) {
    target[targetOffset + i] = binary.charCodeAt(i);
  }
  return binary.length;
}

/** Assembles offset-addressed chunks into one exact buffer; throws on gaps/overlaps/bad totals. */
export function assembleChunks(
  totalLength: number,
  chunks: Array<{ offset: number; data: Uint8Array }>
): Uint8Array {
  if (!Number.isFinite(totalLength) || totalLength < 0 || Math.floor(totalLength) !== totalLength) {
    throw new Error('非法的目标缓冲区长度');
  }
  const ordered = chunks.slice().sort((a, b) => a.offset - b.offset);
  const result = new Uint8Array(totalLength);
  let expectedOffset = 0;
  for (let i = 0; i < ordered.length; i++) {
    const chunk = ordered[i];
    if (!chunk || !chunk.data || chunk.offset < 0) {
      throw new Error('非法的分块数据');
    }
    if (chunk.offset !== expectedOffset) {
      throw new Error('分块偏移存在空洞或重叠');
    }
    if (chunk.offset + chunk.data.length > totalLength) {
      throw new Error('分块长度超出总字节数');
    }
    result.set(chunk.data, chunk.offset);
    expectedOffset += chunk.data.length;
  }
  if (expectedOffset !== totalLength) {
    throw new Error('分块总字节数与预期不符');
  }
  return result;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) {
    return '';
  }
  const parts: string[] = [];
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunk));
    parts.push(String.fromCharCode.apply(null, slice as unknown as number[]));
  }
  return btoa(parts.join(''));
}

export function readChunkBase64(path: string, offset: number, length: number): string {
  try {
    return api().readChunkBase64(bridgeToken(), path, offset, length);
  } catch (error) {
    return '';
  }
}

export function readBytes(path: string): Uint8Array {
  if (!exists(path)) {
    return new Uint8Array(0);
  }
  const total = fileSize(path);
  if (total <= 0) {
    return new Uint8Array(0);
  }
  if (total > MAX_READ_BYTES) {
    throw new Error('文件过大（超过 512MB），无法一次读入');
  }
  const output = new Uint8Array(total);
  let offset = 0;
  while (offset < total) {
    const expected = Math.min(READ_CHUNK_BYTES, total - offset);
    let encoded = '';
    try {
      encoded = api().readChunkBase64(bridgeToken(), path, offset, expected);
    } catch (error) {
      throw new Error('读取文件分块失败：' + (error instanceof Error ? error.message : String(error)));
    }
    if (!encoded) {
      throw new Error('读取文件分块失败（偏移 ' + offset + '）');
    }
    const written = base64ToBytesInto(encoded, output, offset);
    if (written !== expected) {
      throw new Error('文件分块长度不符（偏移 ' + offset + '）');
    }
    offset += expected;
  }
  return output;
}

export function writeText(path: string, text: string): boolean {
  try {
    return api().writeText(bridgeToken(), path, text);
  } catch (error) {
    return false;
  }
}

export function writeBytes(path: string, bytes: Uint8Array): boolean {
  try {
    return api().writeBase64(bridgeToken(), path, bytesToBase64(bytes));
  } catch (error) {
    return false;
  }
}

export function exists(path: string): boolean {
  if (!path) {
    return false;
  }
  try {
    return api().exists(bridgeToken(), path);
  } catch (error) {
    return false;
  }
}

export function fileSize(path: string): number {
  try {
    return api().fileSize(bridgeToken(), path);
  } catch (error) {
    return 0;
  }
}

export function mtime(path: string): number {
  try {
    return api().mtime(bridgeToken(), path);
  } catch (error) {
    return 0;
  }
}

export function list(path: string): string[] {
  try {
    const value = JSON.parse(api().list(bridgeToken(), path));
    return Array.isArray(value) ? value as string[] : [];
  } catch (error) {
    return [];
  }
}

export function removeFile(path: string): boolean {
  if (!path) {
    return false;
  }
  try {
    return api().delete(bridgeToken(), path);
  } catch (error) {
    return false;
  }
}

export function mkdirs(path: string): boolean {
  try {
    return api().mkdirs(bridgeToken(), path);
  } catch (error) {
    return false;
  }
}

export function rename(from: string, to: string): boolean {
  try {
    return api().rename(bridgeToken(), from, to);
  } catch (error) {
    return false;
  }
}

export function sha256File(path: string): string {
  try {
    return api().sha256(bridgeToken(), path);
  } catch (error) {
    return '';
  }
}

export function sha256FileAsync(path: string, timeoutMs: number = SHA_DEFAULT_TIMEOUT_MS): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const id = nextId('sha');
    const waitMs = timeoutMs > 0 ? timeoutMs : SHA_DEFAULT_TIMEOUT_MS;
    const timer = setTimeout((): void => {
      shaWaiters.delete(id);
      reject(new Error('计算文件哈希超时'));
    }, waitMs);
    shaWaiters.set(id, { resolve: resolve, reject: reject, timer: timer });
    try {
      api().sha256Async(bridgeToken(), id, path);
    } catch (error) {
      clearTimeout(timer);
      shaWaiters.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

export function secretPut(key: string, plainValue: string): boolean {
  try {
    return api().secretPut(bridgeToken(), key, plainValue);
  } catch (error) {
    return false;
  }
}

export function secretGet(key: string): string {
  try {
    return api().secretGet(bridgeToken(), key);
  } catch (error) {
    return '';
  }
}

export function secretDelete(key: string): boolean {
  try {
    return api().secretDelete(bridgeToken(), key);
  } catch (error) {
    return false;
  }
}

export function importBooks(source: string): void {
  try {
    api().importBooks(bridgeToken(), source);
  } catch (error) {
    emit('importDone', { ok: false, cancelled: true, files: [] });
  }
}

export function fileUrl(path: string): string {
  return '/files?path=' + encodeURIComponent(path);
}

export function openExternal(url: string): void {
  try {
    api().openExternal(bridgeToken(), url);
  } catch (error) {
  }
}

export function toast(text: string): void {
  try {
    api().toast(bridgeToken(), text);
  } catch (error) {
  }
}

export function setTheme(bg: string, fg: string, lightBars: boolean): void {
  try {
    api().setTheme(bridgeToken(), bg, fg, lightBars);
  } catch (error) {
  }
}

export function setImmersive(value: boolean): void {
  try {
    api().setImmersive(bridgeToken(), value);
  } catch (error) {
  }
}

export function keepScreenOn(value: boolean): void {
  try {
    api().keepScreenOn(bridgeToken(), value);
  } catch (error) {
  }
}

export function keyboardOverlay(value: boolean): void {
  try {
    api().keyboardOverlay(bridgeToken(), value);
  } catch (error) {
  }
}

export function finishApp(): void {
  try {
    api().finishApp(bridgeToken());
  } catch (error) {
  }
}

export interface HttpOptions {
  headers?: Record<string, string>;
  bodyText?: string;
  bodyPath?: string;
  destPath?: string;
  contentType?: string;
  timeoutMs?: number;
  onProgress?: (bytes: number, total: number, direction: string) => void;
  onRequestStart?: (id: string) => void;
  onRequestEnd?: (id: string) => void;
}

export function httpCancel(id: string): void {
  try {
    api().httpCancel(bridgeToken(), id);
  } catch (error) {
  }
}

export function http(method: string, url: string, options: HttpOptions): Promise<NativeHttpResponse> {
  return new Promise<NativeHttpResponse>((resolve, reject) => {
    const id = nextId('http');
    const hasLargeBody = Boolean(options.bodyPath) || Boolean(options.bodyText && options.bodyText.length > 65536);
    const timeoutMs = options.timeoutMs && options.timeoutMs > 0
      ? options.timeoutMs
      : (hasLargeBody ? HTTP_LARGE_TIMEOUT_MS : HTTP_DEFAULT_TIMEOUT_MS);
    const onEnd = options.onRequestEnd || null;
    const timer = setTimeout((): void => {
      const waiter = httpWaiters.get(id);
      if (!waiter) {
        return;
      }
      httpWaiters.delete(id);
      httpCancel(id);
      if (waiter.onEnd) {
        waiter.onEnd(id);
      }
      waiter.reject(new Error('请求超时'));
    }, timeoutMs);
    httpWaiters.set(id, {
      resolve: resolve,
      reject: reject,
      progress: options.onProgress || null,
      timer: timer,
      onEnd: onEnd
    });
    try {
      if (options.onRequestStart) {
        options.onRequestStart(id);
      }
      api().httpRequest(bridgeToken(), id, method, url, JSON.stringify(options.headers || {}),
        options.bodyPath || '', options.bodyText || '', options.destPath || '',
        options.contentType || '');
    } catch (error) {
      clearTimeout(timer);
      httpWaiters.delete(id);
      if (onEnd) {
        onEnd(id);
      }
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function resultPromise<T>(
  map: Map<string, ResultWaiter<T>>,
  prefix: string,
  failure: (id: string, message: string) => T,
  timeoutMs: number,
  start: (id: string) => void
): Promise<T> {
  return new Promise<T>((resolve) => {
    const id = nextId(prefix);
    const waiter: ResultWaiter<T> = {
      resolve: resolve,
      timer: null,
      failure: (message: string): T => failure(id, message)
    };
    waiter.timer = setTimeout((): void => {
      map.delete(id);
      waiter.resolve(waiter.failure('请求超时'));
    }, timeoutMs > 0 ? timeoutMs : PDF_COMIC_TIMEOUT_MS);
    map.set(id, waiter);
    try {
      start(id);
    } catch (error) {
      clearTimeout(waiter.timer);
      map.delete(id);
      resolve(failure(id, String(error)));
    }
  });
}

export function pdfInfo(path: string, timeoutMs: number = PDF_COMIC_TIMEOUT_MS): Promise<PdfInfoResult> {
  return resultPromise<PdfInfoResult>(pdfInfoWaiters, 'pdfinfo',
    (id, message) => ({ id: id, ok: false, error: message }), timeoutMs,
    (id) => api().pdfInfo(bridgeToken(), id, path));
}

export function pdfPage(path: string, index: number, width: number,
  timeoutMs: number = PDF_COMIC_TIMEOUT_MS): Promise<PdfPageResult> {
  return resultPromise<PdfPageResult>(pdfPageWaiters, 'pdfpage',
    (id, message) => ({ id: id, ok: false, index: index, error: message }), timeoutMs,
    (id) => api().pdfPage(bridgeToken(), id, path, index, width));
}

export function pdfClear(path: string): void {
  try {
    api().pdfClear(bridgeToken(), path);
  } catch (error) {
  }
}

export function comicInfo(path: string, timeoutMs: number = PDF_COMIC_TIMEOUT_MS): Promise<ComicInfoResult> {
  return resultPromise<ComicInfoResult>(comicInfoWaiters, 'comicinfo',
    (id, message) => ({ id: id, ok: false, error: message }), timeoutMs,
    (id) => api().comicInfo(bridgeToken(), id, path));
}

export function comicPage(path: string, index: number, timeoutMs: number = PDF_COMIC_TIMEOUT_MS): Promise<ComicPageResult> {
  return resultPromise<ComicPageResult>(comicPageWaiters, 'comicpage',
    (id, message) => ({ id: id, ok: false, index: index, error: message }), timeoutMs,
    (id) => api().comicPage(bridgeToken(), id, path, index));
}

export function comicClear(path: string): void {
  try {
    api().comicClear(bridgeToken(), path);
  } catch (error) {
  }
}

export function cancelAllPending(reason: string = '页面已关闭'): void {
  const httpEntries = Array.from(httpWaiters.entries());
  httpWaiters.clear();
  for (let i = 0; i < httpEntries.length; i++) {
    const id = httpEntries[i][0];
    const waiter = httpEntries[i][1];
    clearTimeout(waiter.timer);
    httpCancel(id);
    if (waiter.onEnd) {
      try { waiter.onEnd(id); } catch (error) { }
    }
    waiter.reject(new Error(reason));
  }
  const shaEntries = Array.from(shaWaiters.entries());
  shaWaiters.clear();
  for (let i = 0; i < shaEntries.length; i++) {
    clearTimeout(shaEntries[i][1].timer);
    shaEntries[i][1].reject(new Error(reason));
  }
  const failMaps: Array<Map<string, ResultWaiter<any>>> = [
    pdfInfoWaiters, pdfPageWaiters, comicInfoWaiters, comicPageWaiters
  ];
  for (let m = 0; m < failMaps.length; m++) {
    const map = failMaps[m];
    const values = Array.from(map.values());
    map.clear();
    for (let i = 0; i < values.length; i++) {
      clearTimeout(values[i].timer);
      values[i].resolve(values[i].failure(reason));
    }
  }
}

export function pendingWaiterCounts(): Record<string, number> {
  return {
    http: httpWaiters.size,
    sha256: shaWaiters.size,
    pdfInfo: pdfInfoWaiters.size,
    pdfPage: pdfPageWaiters.size,
    comicInfo: comicInfoWaiters.size,
    comicPage: comicPageWaiters.size
  };
}

if (typeof window !== 'undefined') {
  consumeBootToken(window);
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', (): void => {
      cancelAllPending('页面已关闭');
    });
  }
}

/**
 * Thin wrapper around the Android @JavascriptInterface. Everything that
 * cannot be done from a WebView (sandboxed file access, WebDAV, PDF and CBZ
 * extraction) is routed through here.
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
  version(): string;
  paths(): string;
  readText(path: string): string;
  readBase64(path: string): string;
  writeBase64(path: string, base64: string): boolean;
  writeText(path: string, text: string): boolean;
  exists(path: string): boolean;
  fileSize(path: string): number;
  mtime(path: string): number;
  list(path: string): string;
  delete(path: string): boolean;
  mkdirs(path: string): boolean;
  rename(from: string, to: string): boolean;
  sha256(path: string): string;
  importBooks(source: string): void;
  httpRequest(id: string, method: string, url: string, headersJson: string,
    bodyPath: string, bodyText: string, destPath: string, contentType: string): void;
  pdfInfo(id: string, path: string): void;
  pdfPage(id: string, path: string, index: number, width: number): void;
  pdfClear(path: string): void;
  comicInfo(id: string, path: string): void;
  comicPage(id: string, path: string, index: number): void;
  setTheme(bg: string, fg: string, lightBars: boolean): void;
  setImmersive(immersive: boolean): void;
  keepScreenOn(keep: boolean): void;
  keyboardOverlay(overlay: boolean): void;
  openExternal(url: string): void;
  toast(text: string): void;
  finishApp(): void;
  tmpDir(): string;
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
      console.error(error);
    }
  }
}

interface HttpWaiter {
  resolve: (value: NativeHttpResponse) => void;
  reject: (error: Error) => void;
  progress: ((bytes: number, total: number, direction: string) => void) | null;
}

const httpWaiters: Map<string, HttpWaiter> = new Map();
const pdfInfoWaiters: Map<string, (value: PdfInfoResult) => void> = new Map();
const pdfPageWaiters: Map<string, (value: PdfPageResult) => void> = new Map();
const comicInfoWaiters: Map<string, (value: ComicInfoResult) => void> = new Map();
const comicPageWaiters: Map<string, (value: ComicPageResult) => void> = new Map();
let sequence = 0;

function nextId(prefix: string): string {
  sequence += 1;
  return prefix + '-' + sequence + '-' + Date.now().toString(36);
}

function parse(json: string): any {
  try {
    return JSON.parse(json);
  } catch (error) {
    return {};
  }
}

export function installNativeCallbacks(): void {
  (window as unknown as { NativeUI: unknown }).NativeUI = {
    onImportStarted: (json: string): void => emit('importStarted', parse(json)),
    onImportDone: (json: string): void => emit('importDone', parse(json)),
    onHttpResult: (json: string): void => {
      const data = parse(json) as NativeHttpResponse;
      const waiter = httpWaiters.get(data.id);
      if (waiter) {
        httpWaiters.delete(data.id);
        if (data.ok || (data.status && data.status > 0)) {
          waiter.resolve(data);
        } else {
          waiter.reject(new Error(data.error || '网络请求失败'));
        }
      }
    },
    onHttpProgress: (json: string): void => {
      const data = parse(json);
      const waiter = httpWaiters.get(data.id);
      if (waiter && waiter.progress) {
        waiter.progress(Number(data.bytes) || 0, Number(data.total) || 0, String(data.direction || ''));
      }
    },
    onPdfInfo: (json: string): void => {
      const data = parse(json) as PdfInfoResult;
      const waiter = pdfInfoWaiters.get(data.id);
      if (waiter) {
        pdfInfoWaiters.delete(data.id);
        waiter(data);
      }
    },
    onPdfPage: (json: string): void => {
      const data = parse(json) as PdfPageResult;
      const waiter = pdfPageWaiters.get(data.id);
      if (waiter) {
        pdfPageWaiters.delete(data.id);
        waiter(data);
      }
    },
    onComicInfo: (json: string): void => {
      const data = parse(json) as ComicInfoResult;
      const waiter = comicInfoWaiters.get(data.id);
      if (waiter) {
        comicInfoWaiters.delete(data.id);
        waiter(data);
      }
    },
    onComicPage: (json: string): void => {
      const data = parse(json) as ComicPageResult;
      const waiter = comicPageWaiters.get(data.id);
      if (waiter) {
        comicPageWaiters.delete(data.id);
        waiter(data);
      }
    }
  };
}

export function version(): string {
  try {
    return api().version();
  } catch (error) {
    return 'web';
  }
}

export function paths(): AppPathsInfo {
  try {
    return parse(api().paths()) as AppPathsInfo;
  } catch (error) {
    return { files: '', cache: '', books: '', cloudBooks: '' };
  }
}

export function readText(path: string): string {
  try {
    return api().readText(path);
  } catch (error) {
    return '';
  }
}

export function readBase64(path: string): string {
  try {
    return api().readBase64(path);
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

export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunk));
    let text = '';
    for (let j = 0; j < slice.length; j++) {
      text += String.fromCharCode(slice[j]);
    }
    parts.push(text);
  }
  return btoa(parts.join(''));
}

export function readBytes(path: string): Uint8Array {
  if (!exists(path)) {
    return new Uint8Array(0);
  }
  return base64ToBytes(readBase64(path));
}

export function writeText(path: string, text: string): boolean {
  try {
    return api().writeText(path, text);
  } catch (error) {
    return false;
  }
}

export function writeBytes(path: string, bytes: Uint8Array): boolean {
  try {
    return api().writeBase64(path, bytesToBase64(bytes));
  } catch (error) {
    return false;
  }
}

export function exists(path: string): boolean {
  if (!path) {
    return false;
  }
  try {
    return api().exists(path);
  } catch (error) {
    return false;
  }
}

export function fileSize(path: string): number {
  try {
    return api().fileSize(path);
  } catch (error) {
    return 0;
  }
}

export function mtime(path: string): number {
  try {
    return api().mtime(path);
  } catch (error) {
    return 0;
  }
}

export function list(path: string): string[] {
  try {
    const value = JSON.parse(api().list(path));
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
    return api().delete(path);
  } catch (error) {
    return false;
  }
}

export function mkdirs(path: string): boolean {
  try {
    return api().mkdirs(path);
  } catch (error) {
    return false;
  }
}

export function rename(from: string, to: string): boolean {
  try {
    return api().rename(from, to);
  } catch (error) {
    return false;
  }
}

export function sha256File(path: string): string {
  try {
    return api().sha256(path);
  } catch (error) {
    return '';
  }
}

export function importBooks(source: string): void {
  try {
    api().importBooks(source);
  } catch (error) {
    emit('importDone', { ok: false, cancelled: true, files: [] });
  }
}

export function fileUrl(path: string): string {
  return '/files?path=' + encodeURIComponent(path);
}

export function openExternal(url: string): void {
  try {
    api().openExternal(url);
  } catch (error) {
  }
}

export function toast(text: string): void {
  try {
    api().toast(text);
  } catch (error) {
  }
}

export function setTheme(bg: string, fg: string, lightBars: boolean): void {
  try {
    api().setTheme(bg, fg, lightBars);
  } catch (error) {
  }
}

export function setImmersive(value: boolean): void {
  try {
    api().setImmersive(value);
  } catch (error) {
  }
}

export function keepScreenOn(value: boolean): void {
  try {
    api().keepScreenOn(value);
  } catch (error) {
  }
}

export function keyboardOverlay(value: boolean): void {
  try {
    api().keyboardOverlay(value);
  } catch (error) {
  }
}

export function finishApp(): void {
  try {
    api().finishApp();
  } catch (error) {
  }
}

export interface HttpOptions {
  headers?: Record<string, string>;
  bodyText?: string;
  bodyPath?: string;
  destPath?: string;
  contentType?: string;
  onProgress?: (bytes: number, total: number, direction: string) => void;
}

export function http(method: string, url: string, options: HttpOptions): Promise<NativeHttpResponse> {
  return new Promise<NativeHttpResponse>((resolve, reject) => {
    const id = nextId('http');
    httpWaiters.set(id, { resolve: resolve, reject: reject, progress: options.onProgress || null });
    try {
      api().httpRequest(id, method, url, JSON.stringify(options.headers || {}),
        options.bodyPath || '', options.bodyText || '', options.destPath || '',
        options.contentType || '');
    } catch (error) {
      httpWaiters.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

export function pdfInfo(path: string): Promise<PdfInfoResult> {
  return new Promise<PdfInfoResult>((resolve) => {
    const id = nextId('pdfinfo');
    pdfInfoWaiters.set(id, resolve);
    try {
      api().pdfInfo(id, path);
    } catch (error) {
      pdfInfoWaiters.delete(id);
      resolve({ id: id, ok: false, error: String(error) });
    }
  });
}

export function pdfPage(path: string, index: number, width: number): Promise<PdfPageResult> {
  return new Promise<PdfPageResult>((resolve) => {
    const id = nextId('pdfpage');
    pdfPageWaiters.set(id, resolve);
    try {
      api().pdfPage(id, path, index, width);
    } catch (error) {
      pdfPageWaiters.delete(id);
      resolve({ id: id, ok: false, index: index, error: String(error) });
    }
  });
}

export function pdfClear(path: string): void {
  try {
    api().pdfClear(path);
  } catch (error) {
  }
}

export function comicInfo(path: string): Promise<ComicInfoResult> {
  return new Promise<ComicInfoResult>((resolve) => {
    const id = nextId('comicinfo');
    comicInfoWaiters.set(id, resolve);
    try {
      api().comicInfo(id, path);
    } catch (error) {
      comicInfoWaiters.delete(id);
      resolve({ id: id, ok: false, error: String(error) });
    }
  });
}

export function comicPage(path: string, index: number): Promise<ComicPageResult> {
  return new Promise<ComicPageResult>((resolve) => {
    const id = nextId('comicpage');
    comicPageWaiters.set(id, resolve);
    try {
      api().comicPage(id, path, index);
    } catch (error) {
      comicPageWaiters.delete(id);
      resolve({ id: id, ok: false, index: index, error: String(error) });
    }
  });
}
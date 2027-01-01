import { JsonCodec, JsonKind, JsonNode } from '../parser/ZenJson';
import { isDeletableObjectPath } from './ObjectPathRule';
import { isSafeRelativePath, normalizeWebDavRoots, WebDavUrlError, webDavUrl } from './WebDavUrl';
import { base64Utf8, parsePropfindEntryInfos, propfindHrefs, PropfindEntryInfo, utf8Decode, utf8Encode } from './Encoding';
import { SyncRules } from './SyncRules';
import { sha256Text } from './Sha256';

export class WebDavError extends Error {
  status: number = 0;

  constructor(message: string, status: number = 0) {
    super(message);
    this.name = 'WebDavError';
    this.status = status;
  }
}

export class SnapshotInfo {
  name: string = '';
  bytes: Uint8Array = new Uint8Array(0);
  node: JsonNode = JsonNode.object();
}

export class RootManifestResource {
  node: JsonNode | null = null;
  etag: string = '';
  status: number = 0;
}

export class SnapshotDigest {
  sha256: string = '';
  size: number = 0;
  canonical: string = '';
}

export class WebDavTransportSpec {
  method: string = '';
  url: string = '';
  headers: Record<string, string> = {};
  /** Inline text body; used when body is null and bodyPath is empty. */
  bodyText: string = '';
  /** Inline binary body, or null. */
  body: Uint8Array | null = null;
  /** Local file to upload as the body, or '' when unused. */
  bodyPath: string = '';
  /** Local path to write the response body into, or '' when returning it. */
  destPath: string = '';
  /** Optional per-request timeout in milliseconds; 0 lets the transport choose. */
  timeoutMs: number = 0;
}

export class WebDavTransportResponse {
  status: number = 0;
  bytes: Uint8Array = new Uint8Array(0);
  /** Response headers (implementations should lowercase header names). */
  headers: Record<string, string> = {};
}

/**
 * The network side of WebDAV. The protocol logic lives in WebDavClient above
 * this interface and never talks to a network library directly.
 *
 * Implementations receive either an inline body (body / bodyText), or a local
 * file to upload (bodyPath), and either return the response bytes or write
 * them to destPath. That covers both HarmonyOS (bytes over NetworkKit) and
 * Android (file paths over the native OkHttp bridge).
 */
export interface WebDavTransport {
  send(spec: WebDavTransportSpec): Promise<WebDavTransportResponse>;
  /** Optional hook aborting in-flight requests when a sync is cancelled. */
  cancel?(): void;
}

const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?>' +
  '<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>';
const SNAPSHOT_NAME_PATTERN = /^\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?$/;
/**
 * How long a snapshot collection stays untouched after it was created. Another
 * device may be publishing it right now: its body is uploaded first and the
 * root manifest is committed afterwards, so a collection younger than this
 * window can still be the one a concurrent publish is about to point at.
 */
const SNAPSHOT_PRUNE_MIN_AGE_MS = 2 * 60 * 1000;
const PROPFIND_LIST_BODY =
  '<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/><D:getlastmodified/></D:prop></D:propfind>';

/**
 * WebDAV client for the ZenReader snapshot protocol.
 *
 * Shared by HarmonyOS and Android; only the transport underneath differs.
 */
export class WebDavClient {
  static readonly SMALL_TIMEOUT_MS: number = 30000;
  static readonly LARGE_TIMEOUT_MS: number = 120000;

  /** The account root the user typed, e.g. https://dav.jianguoyun.com/dav/ */
  private accountUrl: string = '';
  /** accountUrl + EasyRead or ZenReader/v1; used for every file request. */
  private rootUrl: string = '';
  private namespaceCollection: string = 'EasyRead';
  private username: string = '';
  private password: string = '';
  private userAgent: string = 'EasyRead';
  private transport: WebDavTransport;
  private ensured: Map<string, boolean> = new Map<string, boolean>();
  private cancelled: boolean = false;
  retryBaseDelayMs: number = 350;
  maxRetryAttempts: number = 3;
  requireEtag: boolean = false;

  /**
   * namespace is 'easyread' or 'zenreader' (SyncNamespace in the apps);
   * 'EasyRead' / 'ZenReader/v1' are accepted as well.
   * retryBaseDelayMs defaults to 350ms; pass 0 or a small value in tests.
   */
  constructor(transport: WebDavTransport, server: string, username: string, password: string,
    namespace: string = 'easyread', userAgent: string = 'EasyRead',
    retryBaseDelayMs: number = 350, maxRetryAttempts: number = 3) {
    this.transport = transport;
    this.username = username.trim();
    this.password = password;
    this.userAgent = userAgent;
    this.retryBaseDelayMs = Math.max(0, retryBaseDelayMs);
    this.maxRetryAttempts = Math.max(1, Math.min(10, Math.trunc(maxRetryAttempts)));
    const collection = WebDavClient.collectionForNamespace(namespace);
    this.namespaceCollection = collection;
    try {
      const roots = normalizeWebDavRoots(server, collection);
      this.accountUrl = roots.accountUrl;
      this.rootUrl = roots.rootUrl;
    } catch (error) {
      if (error instanceof WebDavUrlError) {
        throw new WebDavError(error.message);
      }
      throw new WebDavError('服务器地址无效');
    }
  }

  static collectionForNamespace(namespace: string): string {
    const value = namespace.trim().toLowerCase();
    if (value === 'zenreader' || value === 'zenreader/v1') {
      return 'ZenReader/v1';
    }
    if (value === 'easyread') {
      return 'EasyRead';
    }
    throw new WebDavError('未知的同步目录：' + namespace);
  }

  get root(): string {
    return this.rootUrl;
  }

  get isCancelled(): boolean {
    return this.cancelled;
  }

  cancel(): void {
    this.cancelled = true;
    if (this.transport.cancel !== undefined) {
      this.transport.cancel();
    }
  }

  resetCancel(): void {
    this.cancelled = false;
  }

  private throwIfCancelled(): void {
    if (this.cancelled) {
      throw new WebDavError('同步已取消', 0);
    }
  }

  /** Case-insensitive response header lookup; tolerates fake transports omitting headers. */
  static headerValue(headers: Record<string, string> | undefined, name: string): string {
    if (headers === undefined || headers === null) {
      return '';
    }
    const direct = headers[name];
    if (direct !== undefined && direct !== null) {
      return direct;
    }
    const lower = name.toLowerCase();
    const keys = Object.keys(headers);
    for (let i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === lower) {
        const value = headers[keys[i]];
        return value !== undefined && value !== null ? value : '';
      }
    }
    return '';
  }

  static etagOf(response: WebDavTransportResponse): string {
    return WebDavClient.headerValue(response.headers, 'etag').trim();
  }

  static isRetryableMethod(method: string): boolean {
    const upper = method.toUpperCase();
    return upper === 'GET' || upper === 'HEAD' || upper === 'PROPFIND' ||
      upper === 'MKCOL' || upper === 'DELETE' || upper === 'PUT';
  }

  static isRetryableStatus(status: number): boolean {
    return status === 0 || status === 429 || status === 500 ||
      status === 502 || status === 503 || status === 504;
  }

  /** Pure backoff delay in ms: Retry-After seconds capped at 10s, else 1x/3x/7x base. */
  static retryDelayMs(baseDelayMs: number, retryIndex: number, retryAfter: string): number {
    const header = retryAfter.trim();
    if (header.length > 0) {
      const seconds = Number(header);
      if (!isNaN(seconds) && isFinite(seconds) && seconds >= 0) {
        return Math.min(Math.trunc(seconds * 1000), 10000);
      }
      const parsedDate = Date.parse(header);
      if (!isNaN(parsedDate)) {
        const delta = Math.trunc(parsedDate - Date.now());
        return Math.min(Math.max(delta, 0), 10000);
      }
    }
    const factor = retryIndex <= 0 ? 1 : (retryIndex === 1 ? 3 : (retryIndex === 2 ? 7 : 15));
    return Math.min(Math.trunc(Math.max(baseDelayMs, 0) * factor), 10000);
  }

  private async backoffBeforeRetry(attempt: number, result: WebDavTransportResponse | null): Promise<void> {
    this.throwIfCancelled();
    const retryAfter = result !== null ? WebDavClient.headerValue(result.headers, 'Retry-After') : '';
    const delay = WebDavClient.retryDelayMs(this.retryBaseDelayMs, attempt, retryAfter);
    const scale = Math.min(1, this.retryBaseDelayMs / 350);
    const sleepMs = this.retryBaseDelayMs <= 0 ? 0 : Math.max(0, Math.floor(delay * scale));
    if (sleepMs > 0) {
      await new Promise<void>((resolve: () => void): void => {
        setTimeout(resolve, sleepMs);
      });
    }
    this.throwIfCancelled();
  }

  private async execute(baseUrl: string, method: string, relativePath: string, depth: string,
    contentType: string, bodyText: string, body: Uint8Array | null, bodyPath: string,
    destPath: string, extraHeaders: Record<string, string> | null = null,
    timeoutMs: number = 0): Promise<WebDavTransportResponse> {
    this.throwIfCancelled();
    const headers: Record<string, string> = {
      'Authorization': 'Basic ' + base64Utf8(this.username + ':' + this.password),
      'User-Agent': this.userAgent
    };
    if (depth.length > 0) {
      headers['Depth'] = depth;
    }
    if (contentType.length > 0) {
      headers['Content-Type'] = contentType;
    }
    if (extraHeaders !== null) {
      const keys = Object.keys(extraHeaders);
      for (let i = 0; i < keys.length; i++) {
        const value = extraHeaders[keys[i]];
        if (value !== undefined && value.length > 0) {
          headers[keys[i]] = value;
        }
      }
    }
    const spec = new WebDavTransportSpec();
    spec.method = method;
    if (!isSafeRelativePath(relativePath)) {
      throw new WebDavError('拒绝请求无效的云端路径');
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
      spec.timeoutMs = WebDavClient.LARGE_TIMEOUT_MS;
    } else {
      spec.timeoutMs = WebDavClient.SMALL_TIMEOUT_MS;
    }
    try {
      const result = await this.transport.send(spec);
      if (result.status === 401) {
        throw new WebDavError('账号或应用密码不正确', 401);
      }
      if (result.status === 403) {
        throw new WebDavError('服务器拒绝访问', 403);
      }
      return result;
    } catch (error) {
      if (this.cancelled) {
        throw new WebDavError('同步已取消', 0);
      }
      if (error instanceof WebDavError) {
        throw error;
      }
      throw new WebDavError('网络请求失败：' + WebDavClient.errorText(error), 0);
    }
  }

  private async requestWithRetry(baseUrl: string, method: string, relativePath: string,
    depth: string, contentType: string, bodyText: string, body: Uint8Array | null,
    bodyPath: string, destPath: string, extraHeaders: Record<string, string> | null = null,
    timeoutMs: number = 0): Promise<WebDavTransportResponse> {
    const retryable = WebDavClient.isRetryableMethod(method);
    let lastNetworkError: WebDavError | null = null;
    for (let attempt = 0; attempt < this.maxRetryAttempts; attempt++) {
      this.throwIfCancelled();
      try {
        const result = await this.execute(baseUrl, method, relativePath, depth, contentType,
          bodyText, body, bodyPath, destPath, extraHeaders, timeoutMs);
        this.throwIfCancelled();
        if (retryable && WebDavClient.isRetryableStatus(result.status) && attempt + 1 < this.maxRetryAttempts) {
          await this.backoffBeforeRetry(attempt, result);
          continue;
        }
        if (result.status === 0) {
          throw new WebDavError('网络请求失败：服务器无响应或请求超时', 0);
        }
        return result;
      } catch (error) {
        if (this.cancelled) {
          throw new WebDavError('同步已取消', 0);
        }
        if (error instanceof WebDavError && error.status !== 0) {
          throw error;
        }
        if (!retryable || attempt + 1 >= this.maxRetryAttempts) {
          if (error instanceof WebDavError) {
            throw error;
          }
          throw new WebDavError('网络请求失败：' + WebDavClient.errorText(error), 0);
        }
        lastNetworkError = error instanceof WebDavError ?
          error : new WebDavError('网络请求失败：' + WebDavClient.errorText(error), 0);
        await this.backoffBeforeRetry(attempt, null);
      }
    }
    throw lastNetworkError !== null ? lastNetworkError : new WebDavError('网络请求失败', 0);
  }

  private async propfind(baseUrl: string, relativePath: string, depth: string): Promise<WebDavTransportResponse> {
    return this.requestWithRetry(baseUrl, 'PROPFIND', relativePath, depth,
      'application/xml; charset=utf-8', PROPFIND_BODY, null, '', '');
  }

  async snapshotNames(): Promise<string[]> {
    const result = await this.propfind(this.rootUrl, 'snapshots/', '1');
    if (result.status === 404) {
      return [];
    }
    if (result.status !== 207 && result.status !== 200) {
      throw new WebDavError('无法读取云端快照目录（HTTP ' + result.status + '）', result.status);
    }
    const names: string[] = [];
    const seen: Map<string, boolean> = new Map<string, boolean>();
    const hrefs = propfindHrefs(utf8Decode(result.bytes));
    for (let i = 0; i < hrefs.length; i++) {
      let href = hrefs[i];
      while (href.endsWith('/')) {
        href = href.substring(0, href.length - 1);
      }
      const slash = href.lastIndexOf('/');
      const name = slash >= 0 ? href.substring(slash + 1) : href;
      if (SyncRules.isValidSnapshotName(name) && seen.get(name) === undefined) {
        seen.set(name, true);
        names.push(name);
      }
    }
    names.sort();
    names.reverse();
    return names;
  }

  /** Lists non-collection entries below a folder together with server mtimes. */
  async fileEntriesWithDates(folder: string): Promise<PropfindEntryInfo[]> {
    const result = await this.requestWithRetry(this.rootUrl, 'PROPFIND', folder + '/', '1',
      'application/xml; charset=utf-8', PROPFIND_LIST_BODY, null, '', '');
    if (result.status === 404) {
      return [];
    }
    if (result.status !== 207 && result.status !== 200) {
      throw new WebDavError('无法列出云端文件（HTTP ' + result.status + '）', result.status);
    }
    return parsePropfindEntryInfos(utf8Decode(result.bytes)).filter((e: PropfindEntryInfo) => !e.isFolder);
  }

  async fileNames(folder: string): Promise<string[]> {
    const result = await this.propfind(this.rootUrl, folder + '/', '1');
    if (result.status === 404) {
      return [];
    }
    if (result.status !== 207 && result.status !== 200) {
      throw new WebDavError('无法列出云端书籍（HTTP ' + result.status + '）', result.status);
    }
    const names: string[] = [];
    const hrefs = propfindHrefs(utf8Decode(result.bytes));
    for (let i = 0; i < hrefs.length; i++) {
      let href = hrefs[i];
      const isFolder = href.endsWith('/');
      while (href.endsWith('/')) {
        href = href.substring(0, href.length - 1);
      }
      const slash = href.lastIndexOf('/');
      const name = slash >= 0 ? href.substring(slash + 1) : href;
      if (name.length > 0 && name !== folder && !isFolder) {
        names.push(name);
      }
    }
    return names;
  }

  async get(relativePath: string, timeoutMs: number = 0): Promise<Uint8Array | null> {
    const result = await this.requestWithRetry(this.rootUrl, 'GET', relativePath, '', '', '', null, '', '',
      null, timeoutMs);
    if (result.status === 404) {
      return null;
    }
    if (result.status !== 200 && result.status !== 206) {
      throw new WebDavError('下载失败（HTTP ' + result.status + '）', result.status);
    }
    return result.bytes;
  }

  async getText(relativePath: string, timeoutMs: number = 0): Promise<string | null> {
    const bytes = await this.get(relativePath, timeoutMs);
    if (bytes === null) {
      return null;
    }
    try {
      return utf8Decode(bytes);
    } catch (error) {
      throw new WebDavError('云端文本解码失败：' + relativePath);
    }
  }

  async download(relativePath: string, timeoutMs: number = WebDavClient.LARGE_TIMEOUT_MS): Promise<Uint8Array> {
    const bytes = await this.get(relativePath, timeoutMs);
    if (bytes === null) {
      throw new WebDavError('云端文件不存在：' + relativePath, 404);
    }
    return bytes;
  }

  /** Downloads straight into a local file; used for large book files. */
  async downloadTo(relativePath: string, destPath: string,
    timeoutMs: number = WebDavClient.LARGE_TIMEOUT_MS): Promise<boolean> {
    const result = await this.requestWithRetry(this.rootUrl, 'GET', relativePath, '', '', '', null, '', destPath,
      null, timeoutMs);
    if (result.status === 404) {
      return false;
    }
    if (result.status !== 200 && result.status !== 206) {
      throw new WebDavError('下载失败（HTTP ' + result.status + '）', result.status);
    }
    return true;
  }

  async ensureCollection(relativePath: string): Promise<void> {
    await this.ensureCollectionAt(this.rootUrl, relativePath);
  }

  private async ensureCollectionAt(baseUrl: string, relativePath: string): Promise<void> {
    const cacheKey = baseUrl + '\n' + relativePath;
    if (this.ensured.get(cacheKey) !== undefined) {
      return;
    }
    const result = await this.requestWithRetry(baseUrl, 'MKCOL', relativePath + '/', '', '', '', null, '', '');
    if (result.status === 201 || result.status === 200 || result.status === 405) {
      this.ensured.set(cacheKey, true);
      return;
    }
    if (result.status === 409) {
      // Most servers use 405 for an existing collection, but some answer 409
      // either for "already here" or for a missing parent. Check first.
      if (await this.collectionExistsAt(baseUrl, relativePath)) {
        this.ensured.set(cacheKey, true);
        return;
      }
      const slash = relativePath.lastIndexOf('/');
      if (slash > 0) {
        await this.ensureCollectionAt(baseUrl, relativePath.substring(0, slash));
        const retry = await this.requestWithRetry(baseUrl, 'MKCOL', relativePath + '/', '', '', '', null, '', '');
        let created = retry.status === 201 || retry.status === 200 || retry.status === 405;
        if (!created && retry.status === 409) {
          created = await this.collectionExistsAt(baseUrl, relativePath);
        }
        if (created) {
          this.ensured.set(cacheKey, true);
          return;
        }
        throw new WebDavError('无法创建云端目录（HTTP ' + retry.status + '）', retry.status);
      }
      throw new WebDavError('无法创建同步目录，请确认服务器地址中的目录已存在', 409);
    }
    throw new WebDavError('无法创建云端目录（HTTP ' + result.status + '）', result.status);
  }

  private async collectionExistsAt(baseUrl: string, relativePath: string): Promise<boolean> {
    const result = await this.propfind(baseUrl, relativePath + '/', '0');
    return result.status === 207 || result.status === 200;
  }

  /**
   * Creates EasyRead (or ZenReader/v1) below the account root. This must use
   * accountUrl, not rootUrl: rootUrl already ends with the layout folder.
   */
  async ensureRoot(): Promise<void> {
    await this.ensureCollectionAt(this.accountUrl, this.namespaceCollection);
  }

  async ensureParent(relativePath: string): Promise<void> {
    const segments = relativePath.split('/');
    let path = '';
    for (let i = 0; i < segments.length - 1; i++) {
      if (segments[i].length === 0) {
        continue;
      }
      path = path.length === 0 ? segments[i] : path + '/' + segments[i];
      await this.ensureCollection(path);
    }
  }

  async putObject(relativePath: string, bytes: Uint8Array, contentType: string,
    timeoutMs: number = WebDavClient.LARGE_TIMEOUT_MS): Promise<void> {
    await this.ensureParent(relativePath);
    const result = await this.requestWithRetry(this.rootUrl, 'PUT', relativePath, '', contentType, '', bytes, '', '',
      null, timeoutMs);
    if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
      throw new WebDavError('上传失败（HTTP ' + result.status + '）', result.status);
    }
  }

  async putText(relativePath: string, text: string, contentType: string,
    timeoutMs: number = WebDavClient.SMALL_TIMEOUT_MS): Promise<void> {
    await this.ensureParent(relativePath);
    const result = await this.requestWithRetry(this.rootUrl, 'PUT', relativePath, '', contentType, text, null, '', '',
      null, timeoutMs);
    if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
      throw new WebDavError('上传失败（HTTP ' + result.status + '）', result.status);
    }
  }

  /** Uploads a local file straight to WebDAV; used for large book files. */
  async putFile(relativePath: string, localPath: string, contentType: string,
    timeoutMs: number = WebDavClient.LARGE_TIMEOUT_MS): Promise<void> {
    await this.ensureParent(relativePath);
    const result = await this.requestWithRetry(this.rootUrl, 'PUT', relativePath, '', contentType, '', null, localPath, '',
      null, timeoutMs);
    if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
      throw new WebDavError('上传失败（HTTP ' + result.status + '）', result.status);
    }
  }

  /**
   * PUT with optional If-Match / If-None-Match conditions.
   * Returns the full response on 200/201/204 (success) and on 412/409 (caller
   * distinguishes precondition failure from other conflicts). Any other non-2xx
   * status throws WebDavError.
   */
  async putConditional(relativePath: string, content: string | Uint8Array, contentType: string,
    ifMatch: string = '', ifNoneMatch: string = '',
    timeoutMs: number = 0): Promise<WebDavTransportResponse> {
    await this.ensureParent(relativePath);
    const extraHeaders: Record<string, string> = {};
    const matchValue = ifMatch.trim();
    const noneMatchValue = ifNoneMatch.trim();
    if (matchValue.length > 0) {
      extraHeaders['If-Match'] = matchValue;
    }
    if (noneMatchValue.length > 0) {
      extraHeaders['If-None-Match'] = noneMatchValue;
    }
    const effectiveTimeout = timeoutMs > 0 ? timeoutMs :
      (typeof content === 'string' ? WebDavClient.SMALL_TIMEOUT_MS : WebDavClient.LARGE_TIMEOUT_MS);
    let result: WebDavTransportResponse;
    if (typeof content === 'string') {
      result = await this.requestWithRetry(this.rootUrl, 'PUT', relativePath, '', contentType,
        content, null, '', '', extraHeaders, effectiveTimeout);
    } else {
      result = await this.requestWithRetry(this.rootUrl, 'PUT', relativePath, '', contentType,
        '', content, '', '', extraHeaders, effectiveTimeout);
    }
    if ((result.status >= 200 && result.status < 300) ||
      result.status === 412 || result.status === 409) {
      return result;
    }
    throw new WebDavError('上传失败（HTTP ' + result.status + '）', result.status);
  }

  async putTextIfMatch(relativePath: string, text: string, contentType: string,
    ifMatch: string = '', ifNoneMatch: string = '',
    timeoutMs: number = 0): Promise<WebDavTransportResponse> {
    return this.putConditional(relativePath, text, contentType, ifMatch, ifNoneMatch, timeoutMs);
  }

  /**
   * Deletes one object below the layout root.
   *
   * Returns false when the object was already gone, so a caller that only
   * wants the file to disappear does not have to treat "not found" as an
   * error.
   */
  async deleteObject(relativePath: string): Promise<boolean> {
    // Only a named blob file below objects/ may be deleted. A snapshot comes
    // from another device and could name any path; a collection would take
    // everything below it with it.
    const clean = relativePath.trim();
    if (!isDeletableObjectPath(clean)) {
      throw new WebDavError('拒绝删除 objects/ 之外的路径');
    }
    const result = await this.requestWithRetry(this.rootUrl, 'DELETE', clean, '', '', '', null, '', '');
    if (result.status === 404) {
      return false;
    }
    if (result.status !== 200 && result.status !== 202 && result.status !== 204) {
      throw new WebDavError('删除失败（HTTP ' + result.status + '）', result.status);
    }
    return true;
  }

  /** Deletes one validated snapshot collection via `DELETE snapshots/<name>/`. */
  async deleteSnapshotCollection(name: string): Promise<boolean> {
    const valid = name.length > 0 && name === name.trim() &&
      SNAPSHOT_NAME_PATTERN.test(name) &&
      name.indexOf('/') < 0 && name.indexOf('\\') < 0 && name.indexOf('..') < 0 &&
      !/\s/.test(name);
    if (!valid) {
      throw new WebDavError('拒绝删除非法的快照目录名：' + name);
    }
    const result = await this.requestWithRetry(this.rootUrl, 'DELETE',
      'snapshots/' + name + '/', '', '', '', null, '', '');
    if (result.status === 404) {
      return false;
    }
    if (result.status === 200 || result.status === 202 || result.status === 204) {
      return true;
    }
    throw new WebDavError('删除云端快照目录失败（HTTP ' + result.status + '）', result.status);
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
  async pruneSnapshots(keepNames: string[], minAgeMs: number = SNAPSHOT_PRUNE_MIN_AGE_MS,
    now: number = Date.now()): Promise<number> {
    const keep: Map<string, boolean> = new Map<string, boolean>();
    for (let i = 0; i < keepNames.length; i++) {
      let value = keepNames[i].trim();
      while (value.endsWith('/')) {
        value = value.substring(0, value.length - 1);
      }
      if (value.length === 0) {
        continue;
      }
      const slash = value.lastIndexOf('/');
      const name = slash >= 0 ? value.substring(slash + 1) : value;
      if (SNAPSHOT_NAME_PATTERN.test(name)) {
        keep.set(name, true);
      }
    }
    let entries: PropfindEntryInfo[] = [];
    try {
      entries = await this.snapshotFoldersWithDates();
    } catch (error) {
      return 0;
    }
    let deleted = 0;
    for (let i = 0; i < entries.length; i++) {
      const name = entries[i].name;
      if (keep.get(name) !== undefined) {
        continue;
      }
      const stamp = entries[i].modifiedAtMs > 0 ?
        entries[i].modifiedAtMs : SyncRules.dateFromSnapshot(name);
      if (stamp <= 0 || now - stamp < minAgeMs) {
        continue;
      }
      try {
        if (await this.deleteSnapshotCollection(name)) {
          deleted += 1;
        }
      } catch (error) {
        // Best-effort: one failing folder must not stop cleaning the others.
      }
    }
    return deleted;
  }

  /** Lists the snapshot collections with the server's modification times. */
  async snapshotFoldersWithDates(): Promise<PropfindEntryInfo[]> {
    const result = await this.requestWithRetry(this.rootUrl, 'PROPFIND', 'snapshots/', '1',
      'application/xml; charset=utf-8', PROPFIND_LIST_BODY, null, '', '');
    if (result.status === 404) {
      return [];
    }
    if (result.status !== 207 && result.status !== 200) {
      throw new WebDavError('无法读取云端快照目录（HTTP ' + result.status + '）', result.status);
    }
    const entries: PropfindEntryInfo[] = [];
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

  async createSnapshot(name: string, content: string | Uint8Array): Promise<boolean> {
    const path = 'snapshots/' + name + '/readerzen.json';
    await this.ensureParent(path);
    const contentType = 'application/json; charset=utf-8';
    let result: WebDavTransportResponse;
    if (typeof content === 'string') {
      result = await this.requestWithRetry(this.rootUrl, 'PUT', path, '', contentType, content, null, '', '');
    } else {
      result = await this.requestWithRetry(this.rootUrl, 'PUT', path, '', contentType, '', content, '', '');
    }
    if (result.status === 200 || result.status === 201 || result.status === 204) {
      return true;
    }
    if (result.status === 409 || result.status === 412) {
      return false;
    }
    throw new WebDavError('写入云端快照失败（HTTP ' + result.status + '）', result.status);
  }

  async rootManifestResource(timeoutMs: number = WebDavClient.SMALL_TIMEOUT_MS): Promise<RootManifestResource> {
    const result = await this.requestWithRetry(this.rootUrl, 'GET', 'manifest.json', '', '', '', null, '', '',
      null, timeoutMs);
    const resource = new RootManifestResource();
    resource.status = result.status;
    resource.etag = WebDavClient.etagOf(result);
    if (result.status === 404) {
      resource.node = null;
      return resource;
    }
    if (result.status < 200 || result.status >= 300) {
      throw new WebDavError('读取云端清单失败（HTTP ' + result.status + '）', result.status);
    }
    let text = '';
    try {
      text = utf8Decode(result.bytes);
    } catch (error) {
      throw new WebDavError('云端 manifest.json 编码无效', result.status);
    }
    resource.node = WebDavClient.parseObjectStrict(text, '云端 manifest.json');
    return resource;
  }

  async rootManifest(): Promise<JsonNode | null> {
    const resource = await this.rootManifestResource();
    return resource.node;
  }

  static parseObjectStrict(text: string, label: string): JsonNode {
    WebDavClient.assertCompleteObjectText(text, label);
    let node: JsonNode;
    try {
      node = JsonCodec.parse(text);
    } catch (error) {
      throw new WebDavError(label + '解析失败：' + WebDavClient.errorText(error));
    }
    if (node === null || node.kind !== JsonKind.OBJECT) {
      throw new WebDavError(label + '不是 JSON 对象');
    }
    return node;
  }

  static parseSnapshotStrict(text: string): JsonNode {
    let node: JsonNode;
    try {
      node = WebDavClient.parseObjectStrict(text, '云端快照');
    } catch (error) {
      throw new WebDavError('云端快照校验失败：' + WebDavClient.errorText(error));
    }
    const files = node.get('files');
    if (files === null || files.kind !== JsonKind.ARRAY) {
      throw new WebDavError('云端快照校验失败：缺少有效的 files 数组');
    }
    return node;
  }

  /**
   * Lexical envelope check (balanced {}, [], closed strings, no trailing text)
   * so truncated JSON is rejected even before JsonCodec.parse runs.
   */
  private static assertCompleteObjectText(text: string, label: string): void {
    let inString = false;
    let escaped = false;
    const stack: string[] = [];
    let started = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charAt(i);
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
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
      if (ch === '{') {
        stack.push('}');
        started = true;
        continue;
      }
      if (ch === '[') {
        stack.push(']');
        started = true;
        continue;
      }
      if (ch === '}' || ch === ']') {
        if (stack.length === 0 || stack[stack.length - 1] !== ch) {
          throw new WebDavError(label + '括号不匹配或已截断');
        }
        stack.pop();
        if (stack.length === 0) {
          if (text.substring(i + 1).trim().length > 0) {
            throw new WebDavError(label + '末尾存在多余内容');
          }
          return;
        }
      }
    }
    if (!started || inString || stack.length > 0) {
      throw new WebDavError(label + '内容为空或未闭合（可能已截断）');
    }
    throw new WebDavError(label + '必须是 JSON 对象');
  }

  static computeSnapshotDigest(node: JsonNode): SnapshotDigest {
    const payload = node.copy();
    payload.remove('createdAt');
    const canonical = JsonCodec.canonical(payload);
    const digest = new SnapshotDigest();
    digest.canonical = canonical;
    digest.size = utf8Encode(canonical).length;
    digest.sha256 = sha256Text(canonical);
    return digest;
  }

  /** Verifies structure (object + files array) and canonical dataSha256/dataSize when supplied. */
  static verifySnapshotPayload(node: JsonNode, dataSha256: string, dataSize: number): void {
    if (node === null || node.kind !== JsonKind.OBJECT) {
      throw new WebDavError('云端快照校验失败：正文不是 JSON 对象');
    }
    const files = node.get('files');
    if (files === null || files.kind !== JsonKind.ARRAY) {
      throw new WebDavError('云端快照校验失败：缺少有效的 files 数组');
    }
    const expectedSha = dataSha256.trim().toLowerCase();
    const expectedSize = Math.trunc(dataSize);
    if (expectedSha.length === 0 && expectedSize === 0) {
      return;
    }
    const digest = WebDavClient.computeSnapshotDigest(node);
    if (expectedSha.length > 0 && digest.sha256.toLowerCase() !== expectedSha) {
      throw new WebDavError('云端快照校验失败：dataSha256 不匹配');
    }
    if (expectedSize !== 0 && digest.size !== expectedSize) {
      throw new WebDavError('云端快照校验失败：dataSize 不匹配');
    }
  }

  /** Reads a snapshot JSON body by relative path: 404 → null, invalid/truncated → WebDavError. */
  async readSnapshotBody(dataPath: string, verifySha: string = '', verifySize: number = 0): Promise<JsonNode | null> {
    const text = await this.getText(dataPath);
    if (text === null) {
      return null;
    }
    const node = WebDavClient.parseSnapshotStrict(text);
    WebDavClient.verifySnapshotPayload(node, verifySha, verifySize);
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
  async latestSnapshotOrNull(): Promise<SnapshotInfo | null> {
    await this.ensureRoot();
    const resource = await this.rootManifestResource();
    let preferredName = '';
    let preferredPath = '';
    let expectedSha = '';
    let expectedSize = 0;

    if (resource.node !== null) {
      const manifest = resource.node;
      preferredPath = SyncRules.str(manifest, 'dataPath', '').trim();
      const snapshotRootNode = manifest.get('snapshotRoot');
      if (snapshotRootNode !== null) {
        let root = snapshotRootNode.asString().trim();
        while (root.endsWith('/')) {
          root = root.substring(0, root.length - 1);
        }
        if (root.length > 0) {
          const slash = root.lastIndexOf('/');
          preferredName = slash >= 0 ? root.substring(slash + 1) : root;
        }
      }
      if (preferredName.length === 0 && preferredPath.length > 0) {
        let dir = preferredPath;
        const fileSlash = dir.lastIndexOf('/');
        if (fileSlash >= 0) {
          dir = dir.substring(0, fileSlash);
        }
        const dirSlash = dir.lastIndexOf('/');
        preferredName = dirSlash >= 0 ? dir.substring(dirSlash + 1) : dir;
      }
      expectedSha = SyncRules.str(manifest, 'dataSha256', '');
      const sizeNode = manifest.get('dataSize');
      expectedSize = sizeNode !== null ? Math.trunc(sizeNode.asNumber(0)) : 0;
      if (preferredPath.length === 0) {
        // The root manifest exists but names no snapshot body. Falling back to
        // the directory listing would silently read a different snapshot than
        // the server committed, so this is an error.
        throw new WebDavError('云端清单缺少 dataPath，无法读取云端快照');
      }
    }

    if (preferredPath.length > 0) {
      if (preferredPath.indexOf('..') >= 0) {
        throw new WebDavError('云端快照校验失败：dataPath 包含非法路径段');
      }
      const text = await this.getText(preferredPath);
      if (text !== null) {
        const node = WebDavClient.parseSnapshotStrict(text);
        WebDavClient.verifySnapshotPayload(node, expectedSha, expectedSize);
        const info = new SnapshotInfo();
        info.name = preferredName;
        info.bytes = utf8Encode(text);
        info.node = node;
        return info;
      }
      // dataPath returned 404: fall through to snapshot folder listing.
    }

    const names = await this.snapshotNames();
    if (names.length === 0) {
      return null;
    }
    // Every valid snapshot folder is a candidate: the folder name only says
    // when a folder was created, not which body is the newest one. The
    // candidates are visited newest folder timestamp first so that the
    // usual case needs the fewest requests.
    const candidates = names.slice();
    candidates.sort((a: string, b: string): number => {
      const left = SyncRules.dateFromSnapshot(a);
      const right = SyncRules.dateFromSnapshot(b);
      if (left !== right) {
        return right - left;
      }
      return a < b ? 1 : (a > b ? -1 : 0);
    });
    let bestInfo: SnapshotInfo | null = null;
    let bestTime = -1;
    let bestName = '';
    let lastError: WebDavError | null = null;

    for (let i = 0; i < candidates.length; i++) {
      const name = candidates[i];
      const defaultBodyPath = 'snapshots/' + name + '/readerzen.json';
      let bodyPath = defaultBodyPath;
      let sha = '';
      let size = 0;

      let snapshotManifestText: string | null = null;
      try {
        snapshotManifestText = await this.getText('snapshots/' + name + '/manifest.json');
      } catch (error) {
        lastError = error instanceof WebDavError ? error : new WebDavError(WebDavClient.errorText(error));
        continue;
      }
      if (snapshotManifestText !== null) {
        let snapshotManifest: JsonNode;
        try {
          snapshotManifest = WebDavClient.parseObjectStrict(snapshotManifestText, '云端快照清单');
        } catch (error) {
          lastError = error instanceof WebDavError ? error : new WebDavError('云端快照清单校验失败');
          continue;
        }
        const candidatePath = SyncRules.str(snapshotManifest, 'dataPath', '').trim();
        if (candidatePath.length > 0 && candidatePath.indexOf('..') < 0) {
          bodyPath = candidatePath;
        }
        sha = SyncRules.str(snapshotManifest, 'dataSha256', '');
        const sizeNode = snapshotManifest.get('dataSize');
        size = sizeNode !== null ? Math.trunc(sizeNode.asNumber(0)) : 0;
      }

      let bodyText: string | null = null;
      try {
        bodyText = await this.getText(bodyPath);
      } catch (error) {
        lastError = error instanceof WebDavError ? error : new WebDavError(WebDavClient.errorText(error));
        continue;
      }
      if (bodyText === null) {
        continue;
      }
      let node: JsonNode;
      try {
        node = WebDavClient.parseSnapshotStrict(bodyText);
        WebDavClient.verifySnapshotPayload(node, sha, size);
      } catch (error) {
        lastError = error instanceof WebDavError ?
          error : new WebDavError('云端快照校验失败：' + WebDavClient.errorText(error));
        continue;
      }
      const createdNode = node.get('createdAt');
      const bodyCreated = createdNode !== null ? Math.trunc(createdNode.asNumber(0)) : 0;
      const sortTime = bodyCreated > 0 ? bodyCreated : SyncRules.dateFromSnapshot(name);
      if (bestInfo === null || sortTime > bestTime || (sortTime === bestTime && name > bestName)) {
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
    throw new WebDavError('无法读取最新的云端快照');
  }

  async latestSnapshot(): Promise<SnapshotInfo> {
    const info = await this.latestSnapshotOrNull();
    if (info === null) {
      throw new WebDavError('云端还没有同步快照，请先上传一次');
    }
    return info;
  }

  /** Reads one historical snapshot by its folder name, or null when absent. */
  async snapshotNode(name: string): Promise<JsonNode | null> {
    if (name.length === 0 || name !== name.trim() || name.indexOf('/') >= 0 || name.indexOf('..') >= 0) {
      throw new WebDavError('快照名称无效');
    }
    const text = await this.getText('snapshots/' + name + '/readerzen.json');
    if (text === null) {
      return null;
    }
    return WebDavClient.parseObjectStrict(text, '云端快照');
  }

  async testConnection(): Promise<number> {
    await this.ensureRoot();
    return (await this.snapshotNames()).length;
  }

  private static errorText(error: Object): string {
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }
}

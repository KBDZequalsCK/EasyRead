import { JsonCodec, JsonNode } from '../parser/ZenJson';
import { normalizeWebDavRoots, WebDavUrlError, webDavUrl } from './WebDavUrl';
import { base64Utf8, propfindHrefs, utf8Decode, utf8Encode } from './Encoding';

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
}

export class WebDavTransportResponse {
  status: number = 0;
  bytes: Uint8Array = new Uint8Array(0);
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
}

const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?>' +
  '<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>';

/**
 * WebDAV client for the ZenReader snapshot protocol.
 *
 * Shared by HarmonyOS and Android; only the transport underneath differs.
 */
export class WebDavClient {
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

  /**
   * namespace is 'easyread' or 'zenreader' (SyncNamespace in the apps);
   * 'EasyRead' / 'ZenReader/v1' are accepted as well.
   */
  constructor(transport: WebDavTransport, server: string, username: string, password: string,
    namespace: string = 'easyread', userAgent: string = 'EasyRead') {
    this.transport = transport;
    this.username = username.trim();
    this.password = password;
    this.userAgent = userAgent;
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

  private async execute(baseUrl: string, method: string, relativePath: string, depth: string,
    contentType: string, bodyText: string, body: Uint8Array | null, bodyPath: string,
    destPath: string): Promise<WebDavTransportResponse> {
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
    const spec = new WebDavTransportSpec();
    spec.method = method;
    spec.url = webDavUrl(baseUrl, relativePath);
    spec.headers = headers;
    spec.bodyText = bodyText;
    spec.body = body;
    spec.bodyPath = bodyPath;
    spec.destPath = destPath;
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
      if (error instanceof WebDavError) {
        throw error;
      }
      throw new WebDavError('网络请求失败：' + WebDavClient.errorText(error), 0);
    }
  }

  private async requestWithRetry(baseUrl: string, method: string, relativePath: string,
    depth: string, contentType: string, bodyText: string, body: Uint8Array | null,
    bodyPath: string, destPath: string): Promise<WebDavTransportResponse> {
    try {
      return await this.execute(baseUrl, method, relativePath, depth, contentType, bodyText,
        body, bodyPath, destPath);
    } catch (error) {
      if (error instanceof WebDavError && error.status !== 0) {
        throw error;
      }
      await new Promise<void>((resolve: () => void): void => {
        setTimeout(resolve, 350);
      });
      return await this.execute(baseUrl, method, relativePath, depth, contentType, bodyText,
        body, bodyPath, destPath);
    }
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
      if (/^\d{8}-\d{6}-\d{3}$/.test(name) && seen.get(name) === undefined) {
        seen.set(name, true);
        names.push(name);
      }
    }
    names.sort();
    names.reverse();
    return names;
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

  async get(relativePath: string): Promise<Uint8Array | null> {
    const result = await this.requestWithRetry(this.rootUrl, 'GET', relativePath, '', '', '', null, '', '');
    if (result.status === 404) {
      return null;
    }
    if (result.status !== 200 && result.status !== 206) {
      throw new WebDavError('下载失败（HTTP ' + result.status + '）', result.status);
    }
    return result.bytes;
  }

  async getText(relativePath: string): Promise<string | null> {
    const bytes = await this.get(relativePath);
    return bytes === null ? null : utf8Decode(bytes);
  }

  async download(relativePath: string): Promise<Uint8Array> {
    const bytes = await this.get(relativePath);
    if (bytes === null) {
      throw new WebDavError('云端文件不存在：' + relativePath, 404);
    }
    return bytes;
  }

  /** Downloads straight into a local file; used for large book files. */
  async downloadTo(relativePath: string, destPath: string): Promise<boolean> {
    const result = await this.requestWithRetry(this.rootUrl, 'GET', relativePath, '', '', '', null, '', destPath);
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

  async putObject(relativePath: string, bytes: Uint8Array, contentType: string): Promise<void> {
    await this.ensureParent(relativePath);
    const result = await this.requestWithRetry(this.rootUrl, 'PUT', relativePath, '', contentType, '', bytes, '', '');
    if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
      throw new WebDavError('上传失败（HTTP ' + result.status + '）', result.status);
    }
  }

  async putText(relativePath: string, text: string, contentType: string): Promise<void> {
    await this.ensureParent(relativePath);
    const result = await this.requestWithRetry(this.rootUrl, 'PUT', relativePath, '', contentType, text, null, '', '');
    if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
      throw new WebDavError('上传失败（HTTP ' + result.status + '）', result.status);
    }
  }

  /** Uploads a local file straight to WebDAV; used for large book files. */
  async putFile(relativePath: string, localPath: string, contentType: string): Promise<void> {
    await this.ensureParent(relativePath);
    const result = await this.requestWithRetry(this.rootUrl, 'PUT', relativePath, '', contentType, '', null, localPath, '');
    if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
      throw new WebDavError('上传失败（HTTP ' + result.status + '）', result.status);
    }
  }

  /**
   * Deletes one object below the layout root.
   *
   * Returns false when the object was already gone, so a caller that only
   * wants the file to disappear does not have to treat "not found" as an
   * error.
   */
  async deleteObject(relativePath: string): Promise<boolean> {
    // Only blobs below objects/ may be deleted. A snapshot comes from another
    // device and could name any path; a ".." segment would let it reach
    // outside the library folder.
    const clean = relativePath.trim();
    if (clean.indexOf('objects/') !== 0 || clean.indexOf('..') >= 0) {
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

  async rootManifest(): Promise<JsonNode | null> {
    const text = await this.getText('manifest.json');
    if (text === null) {
      return null;
    }
    try {
      return JsonCodec.parse(text);
    } catch (error) {
      return null;
    }
  }

  /**
   * Reads the newest snapshot, or null when the selected remote folder has no
   * sync data yet. Creating the folder here means a fresh EasyRead folder works
   * without any manual setup in the WebDAV provider.
   */
  async latestSnapshotOrNull(): Promise<SnapshotInfo | null> {
    await this.ensureRoot();
    let preferredName = '';
    let preferredPath = '';
    try {
      const manifest = await this.rootManifest();
      if (manifest !== null) {
        const dataPath = manifest.get('dataPath');
        if (dataPath !== null) {
          preferredPath = dataPath.asString();
        }
        const snapshotRoot = manifest.get('snapshotRoot');
        if (snapshotRoot !== null) {
          const root = snapshotRoot.asString();
          const slash = root.lastIndexOf('/');
          preferredName = slash >= 0 ? root.substring(slash + 1) : root;
        }
      }
    } catch (error) {
      // A stale or unreadable root manifest is not fatal; fall back to the
      // newest snapshot folder below.
    }

    if (preferredPath.length > 0) {
      const text = await this.getText(preferredPath);
      if (text !== null) {
        try {
          const node = JsonCodec.parse(text);
          if (node.get('files') !== null) {
            const info = new SnapshotInfo();
            info.name = preferredName;
            info.bytes = utf8Encode(text);
            info.node = node;
            return info;
          }
        } catch (error) {
          // Fall through to listing snapshot folders.
        }
      }
    }

    const names = await this.snapshotNames();
    if (names.length === 0) {
      return null;
    }
    const limit = Math.min(names.length, 12);
    for (let i = 0; i < limit; i++) {
      const path = 'snapshots/' + names[i] + '/readerzen.json';
      const text = await this.getText(path);
      if (text === null) {
        continue;
      }
      try {
        const info = new SnapshotInfo();
        info.name = names[i];
        info.bytes = utf8Encode(text);
        info.node = JsonCodec.parse(text);
        return info;
      } catch (error) {
        continue;
      }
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
    const text = await this.getText('snapshots/' + name + '/readerzen.json');
    if (text === null) {
      return null;
    }
    try {
      return JsonCodec.parse(text);
    } catch (error) {
      return null;
    }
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

import { JsonCodec, JsonNode } from '../parser/ZenJson';
import { HashService } from './HashService';
import * as Native from './NativeBridge';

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
  node: JsonNode = JsonNode.object();
}

/**
 * WebDAV client for the ZenReader snapshot protocol. The Android WebView
 * cannot issue custom verbs, so every request goes through the native OkHttp
 * bridge while the protocol logic stays here in TypeScript.
 */
export class WebDavClient {
  private rootUrl: string = '';
  private username: string = '';
  private password: string = '';
  private ensured: Map<string, boolean> = new Map<string, boolean>();

  constructor(server: string, username: string, password: string) {
    this.username = username.trim();
    this.password = password;
    this.rootUrl = WebDavClient.normalizeServer(server);
  }

  private static normalizeServer(server: string): string {
    let value = server.trim();
    const cut = value.search(/[?#]/);
    if (cut >= 0) {
      value = value.substring(0, cut);
    }
    while (value.endsWith('/')) {
      value = value.substring(0, value.length - 1);
    }
    const match = value.match(/^(https?):\/\/([^\/]+)(\/.*)?$/i);
    if (match === null) {
      throw new WebDavError('服务器地址无效');
    }
    const scheme = match[1].toLowerCase();
    let host = match[2].toLowerCase();
    if (host.startsWith('[')) {
      const end = host.indexOf(']');
      if (end >= 0) {
        host = host.substring(0, end + 1);
      }
    } else {
      const colon = host.indexOf(':');
      if (colon >= 0) {
        host = host.substring(0, colon);
      }
    }
    if (scheme === 'http' && host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]') {
      throw new WebDavError('除本机调试外，服务器必须使用 HTTPS');
    }
    let path = match[3] !== undefined ? match[3] : '';
    while (path.endsWith('/')) {
      path = path.substring(0, path.length - 1);
    }
    const lower = path.toLowerCase();
    if (!lower.endsWith('/zenreader/v1')) {
      if (lower.endsWith('/zenreader')) {
        path += '/v1';
      } else {
        path += '/ZenReader/v1';
      }
    }
    return scheme + '://' + match[2] + path + '/';
  }

  get root(): string {
    return this.rootUrl;
  }

  private authHeader(): string {
    return 'Basic ' + HashService.base64Utf8(this.username + ':' + this.password);
  }

  private async execute(method: string, relativePath: string, depth: string,
    contentType: string, bodyText: string, bodyPath: string,
    destPath: string): Promise<Native.NativeHttpResponse> {
    const headers: Record<string, string> = {
      'Authorization': this.authHeader(),
      'User-Agent': 'EasyRead-Android/1.0'
    };
    if (depth.length > 0) {
      headers['Depth'] = depth;
    }
    if (contentType.length > 0) {
      headers['Content-Type'] = contentType;
    }
    let response: Native.NativeHttpResponse;
    try {
      response = await Native.http(method, this.rootUrl + relativePath, {
        headers: headers,
        bodyText: bodyText,
        bodyPath: bodyPath,
        destPath: destPath,
        contentType: contentType
      });
    } catch (error) {
      throw new WebDavError('网络请求失败：' + WebDavClient.errorText(error), 0);
    }
    if (response.status === 401) {
      throw new WebDavError('账号或应用密码不正确', 401);
    }
    if (response.status === 403) {
      throw new WebDavError('服务器拒绝访问', 403);
    }
    return response;
  }

  private async requestWithRetry(method: string, relativePath: string, depth: string,
    contentType: string, bodyText: string, bodyPath: string,
    destPath: string): Promise<Native.NativeHttpResponse> {
    try {
      return await this.execute(method, relativePath, depth, contentType, bodyText, bodyPath, destPath);
    } catch (error) {
      if (error instanceof WebDavError && error.status !== 0) {
        throw error;
      }
      await new Promise<void>((resolve: () => void): void => {
        setTimeout(resolve, 350);
      });
      return await this.execute(method, relativePath, depth, contentType, bodyText, bodyPath, destPath);
    }
  }

  private static errorText(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }

  private static hrefs(xml: string): string[] {
    const result: string[] = [];
    const pattern = /href\s*>\s*([^<]+?)\s*<\/[^>]*href/gi;
    let match = pattern.exec(xml);
    while (match !== null) {
      let value = match[1];
      value = value.split('&amp;').join('&');
      try {
        value = decodeURIComponent(value);
      } catch (error) {
      }
      result.push(value);
      match = pattern.exec(xml);
    }
    return result;
  }

  async snapshotNames(): Promise<string[]> {
    const xmlBody = '<?xml version="1.0" encoding="utf-8"?>' +
      '<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>';
    const result = await this.requestWithRetry(
      'PROPFIND', 'snapshots/', '1', 'application/xml; charset=utf-8', xmlBody, '', ''
    );
    if (result.status === 404) {
      return [];
    }
    if (result.status !== 207 && result.status !== 200) {
      throw new WebDavError('无法读取坚果云快照目录（HTTP ' + result.status + '）', result.status);
    }
    const names: string[] = [];
    const seen: Map<string, boolean> = new Map<string, boolean>();
    const hrefs = WebDavClient.hrefs(result.text || '');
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
    const xmlBody = '<?xml version="1.0" encoding="utf-8"?>' +
      '<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>';
    const result = await this.requestWithRetry(
      'PROPFIND', folder + '/', '1', 'application/xml; charset=utf-8', xmlBody, '', ''
    );
    if (result.status === 404) {
      return [];
    }
    if (result.status !== 207 && result.status !== 200) {
      throw new WebDavError('无法列出云端书籍（HTTP ' + result.status + '）', result.status);
    }
    const names: string[] = [];
    const hrefs = WebDavClient.hrefs(result.text || '');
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

  async getText(relativePath: string): Promise<string | null> {
    const result = await this.requestWithRetry('GET', relativePath, '', '', '', '', '');
    if (result.status === 404) {
      return null;
    }
    if (result.status !== 200 && result.status !== 206) {
      throw new WebDavError('下载失败（HTTP ' + result.status + '）', result.status);
    }
    return result.text !== undefined ? result.text : '';
  }

  async downloadTo(relativePath: string, destPath: string): Promise<boolean> {
    const result = await this.requestWithRetry('GET', relativePath, '', '', '', '', destPath);
    if (result.status === 404) {
      return false;
    }
    if (result.status !== 200 && result.status !== 206) {
      throw new WebDavError('下载失败（HTTP ' + result.status + '）', result.status);
    }
    return true;
  }

  async ensureCollection(relativePath: string): Promise<void> {
    const cached = this.ensured.get(relativePath);
    if (cached !== undefined) {
      return;
    }
    const result = await this.requestWithRetry('MKCOL', relativePath + '/', '', '', '', '', '');
    if (result.status !== 201 && result.status !== 200 && result.status !== 405 && result.status !== 409) {
      throw new WebDavError('无法创建云端目录（HTTP ' + result.status + '）', result.status);
    }
    this.ensured.set(relativePath, true);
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

  async putText(relativePath: string, text: string, contentType: string): Promise<void> {
    await this.ensureParent(relativePath);
    const result = await this.requestWithRetry('PUT', relativePath, '', contentType, text, '', '');
    if (result.status !== 200 && result.status !== 201 && result.status !== 204) {
      throw new WebDavError('上传失败（HTTP ' + result.status + '）', result.status);
    }
  }

  async putFile(relativePath: string, localPath: string, contentType: string): Promise<void> {
    await this.ensureParent(relativePath);
    const result = await this.requestWithRetry('PUT', relativePath, '', contentType, '', localPath, '');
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
    const result = await this.requestWithRetry('DELETE', clean, '', '', '', '', '');
    if (result.status === 404) {
      return false;
    }
    if (result.status !== 200 && result.status !== 202 && result.status !== 204) {
      throw new WebDavError('删除失败（HTTP ' + result.status + '）', result.status);
    }
    return true;
  }

  async createSnapshot(name: string, text: string): Promise<boolean> {
    const path = 'snapshots/' + name + '/readerzen.json';
    await this.ensureParent(path);
    const result = await this.requestWithRetry(
      'PUT', path, '', 'application/json; charset=utf-8', text, '', ''
    );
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

  async latestSnapshot(): Promise<SnapshotInfo> {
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
      // A stale or unreadable root manifest is not fatal.
    }

    if (preferredPath.length > 0) {
      const text = await this.getText(preferredPath);
      if (text !== null) {
        const info = new SnapshotInfo();
        info.name = preferredName;
        try {
          info.node = JsonCodec.parse(text);
          if (info.node.get('files') !== null) {
            return info;
          }
        } catch (error) {
        }
      }
    }

    const names = await this.snapshotNames();
    if (names.length === 0) {
      throw new WebDavError('坚果云上还没有极简阅读快照，请先在手机上同步一次');
    }
    const limit = Math.min(names.length, 12);
    for (let i = 0; i < limit; i++) {
      const path = 'snapshots/' + names[i] + '/readerzen.json';
      const text = await this.getText(path);
      if (text === null) {
        continue;
      }
      const info = new SnapshotInfo();
      info.name = names[i];
      try {
        info.node = JsonCodec.parse(text);
      } catch (error) {
        continue;
      }
      return info;
    }
    throw new WebDavError('无法读取最新的云端快照');
  }

  async testConnection(): Promise<number> {
    return (await this.snapshotNames()).length;
  }
}
import {
  WebDavClient as CoreWebDavClient,
  WebDavTransport,
  WebDavTransportResponse,
  WebDavTransportSpec,
  utf8Encode,
} from 'easyread_core';
import * as Native from './NativeBridge';
import { FileService } from './FileService';
import { AppPaths } from './AppPaths';

export { WebDavError, SnapshotInfo } from 'easyread_core';

/**
 * Network transport over the native OkHttp bridge.
 *
 * The WebView cannot issue custom verbs, so every request goes through Java.
 * Protocol logic is shared in packages/core; only HTTP lives here.
 */
export class AndroidWebDavTransport implements WebDavTransport {
  private activeIds: Set<string> = new Set<string>();
  private cancelled: boolean = false;
  private static bodySeq: number = 0;

  resetCancel(): void {
    this.cancelled = false;
  }

  cancel(): void {
    this.cancelled = true;
    const ids = Array.from(this.activeIds);
    this.activeIds.clear();
    for (let i = 0; i < ids.length; i++) {
      Native.httpCancel(ids[i]);
    }
  }

  async send(spec: WebDavTransportSpec): Promise<WebDavTransportResponse> {
    if (this.cancelled) {
      throw new Error('同步已取消');
    }
    const headers = spec.headers || {};
    const contentType = headers['Content-Type'] !== undefined
      ? headers['Content-Type'] : (headers['content-type'] || '');

    // Binary inline bodies (e.g. WebDavClient.putObject) must never pass through
    // utf8Decode; stage them on disk and let OkHttp stream them via bodyPath.
    let bodyPath = spec.bodyPath;
    let bodyText = spec.bodyText;
    let tempBodyPath = '';
    if (spec.body !== null && spec.body !== undefined && bodyPath.length === 0) {
      AndroidWebDavTransport.bodySeq += 1;
      tempBodyPath = AppPaths.cacheRoot() + '/Tmp/webdav-body-' + Date.now() + '-' +
        AndroidWebDavTransport.bodySeq + '.bin';
      FileService.writeBytes(tempBodyPath, spec.body);
      bodyPath = tempBodyPath;
      bodyText = '';
    }

    const specTimeout = typeof spec.timeoutMs === 'number' ? spec.timeoutMs : 0;
    try {
      const response = await Native.http(spec.method, spec.url, {
        headers: headers,
        bodyText: bodyText,
        bodyPath: bodyPath,
        destPath: spec.destPath,
        contentType: contentType,
        timeoutMs: specTimeout > 0 ? specTimeout : undefined,
        onRequestStart: (id: string): void => {
          if (this.cancelled) {
            Native.httpCancel(id);
          } else {
            this.activeIds.add(id);
          }
        },
        onRequestEnd: (id: string): void => {
          this.activeIds.delete(id);
        }
      });
      if (this.cancelled) {
        throw new Error('同步已取消');
      }
      const result = new WebDavTransportResponse();
      result.status = response.status;
      result.bytes = spec.destPath.length > 0 ? new Uint8Array(0) : utf8Encode(response.text || '');
      const lowerHeaders: Record<string, string> = {};
      const rawHeaders = response.headers || {};
      for (const key of Object.keys(rawHeaders)) {
        lowerHeaders[key.toLowerCase()] = String(rawHeaders[key]);
      }
      result.headers = lowerHeaders;
      return result;
    } finally {
      if (tempBodyPath.length > 0) {
        FileService.delete(tempBodyPath);
      }
    }
  }
}

/** The addresses plain HTTP is still allowed for: the machine itself. */
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1', '10.0.2.2'];

/**
 * Explains why a server address cannot be used on Android.
 *
 * The shared URL rules only allow plain HTTP for the local machine, and the
 * Android platform blocks cleartext traffic as well, so the other three
 * clients can talk to a NAS over http:// while this one cannot. The message
 * has to say that instead of showing a plain network error.
 */
export function explainServerUrl(server: string): string {
  const value = server.trim().toLowerCase();
  if (!value.startsWith('http://')) {
    return '';
  }
  const rest = value.substring('http://'.length);
  const host = rest.split('/')[0].split('?')[0].split('#')[0];
  const name = host.startsWith('[') ? host : host.split(':')[0];
  if (LOOPBACK_HOSTS.indexOf(name) >= 0 || LOOPBACK_HOSTS.indexOf(host) >= 0) {
    return '';
  }
  return 'Android 出于安全默认禁止明文 HTTP（其他平台允许局域网地址），请改用 https:// 的服务器地址。';
}

/** WebDAV client backed by the Android native bridge. */
export class WebDavClient extends CoreWebDavClient {
  constructor(server: string, username: string, password: string, namespace: string = 'easyread') {
    super(new AndroidWebDavTransport(), server, username, password, namespace, 'EasyRead-Android/1.0');
  }
}

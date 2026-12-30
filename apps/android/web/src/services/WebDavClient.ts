import {
  WebDavClient as CoreWebDavClient,
  WebDavTransport,
  WebDavTransportResponse,
  WebDavTransportSpec,
  utf8Decode,
  utf8Encode,
} from 'easyread_core';
import * as Native from './NativeBridge';

export { WebDavError, SnapshotInfo } from 'easyread_core';

/**
 * Network transport over the native OkHttp bridge.
 *
 * The WebView cannot issue custom verbs, so every request goes through Java.
 * Protocol logic is shared in packages/core; only HTTP lives here.
 */
export class AndroidWebDavTransport implements WebDavTransport {
  async send(spec: WebDavTransportSpec): Promise<WebDavTransportResponse> {
    const contentType = spec.headers['Content-Type'] !== undefined ? spec.headers['Content-Type'] : '';
    const bodyText = spec.bodyText.length > 0
      ? spec.bodyText
      : (spec.body !== null ? utf8Decode(spec.body) : '');
    const response = await Native.http(spec.method, spec.url, {
      headers: spec.headers,
      bodyText: bodyText,
      bodyPath: spec.bodyPath,
      destPath: spec.destPath,
      contentType: contentType
    });
    const result = new WebDavTransportResponse();
    result.status = response.status;
    result.bytes = spec.destPath.length > 0 ? new Uint8Array(0) : utf8Encode(response.text || '');
    return result;
  }
}

/** WebDAV client backed by the Android native bridge. */
export class WebDavClient extends CoreWebDavClient {
  constructor(server: string, username: string, password: string, namespace: string = 'zenreader') {
    super(new AndroidWebDavTransport(), server, username, password, namespace, 'EasyRead-Android/1.0');
  }
}

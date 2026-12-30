import { http } from '@kit.NetworkKit';
import { util } from '@kit.ArkTS';
import {
  WebDavClient as CoreWebDavClient,
  WebDavError,
  WebDavTransport,
  WebDavTransportResponse,
  WebDavTransportSpec,
} from 'easyread_core';
import { SyncNamespace } from '../model/LibraryModels';
import { FileService } from './FileService';

export { WebDavError, SnapshotInfo } from 'easyread_core';

/**
 * `customMethod` is the official WebDAV hook from API 23. Declaring it locally
 * keeps the project buildable with an API 12 SDK while still passing it on
 * newer devices; older runtimes fall back to the method string itself.
 */
interface WebDavHttpOptions extends http.HttpRequestOptions {
  customMethod?: string;
}

/**
 * Network transport over HarmonyOS NetworkKit.
 *
 * Only HTTP lives here: URL rules, snapshot layout, MKCOL recovery and the
 * manifest format are all in the shared WebDavClient above.
 */
export class HarmonyWebDavTransport implements WebDavTransport {
  async send(spec: WebDavTransportSpec): Promise<WebDavTransportResponse> {
    const client = http.createHttp();
    try {
      const headers: Record<string, string> = {};
      const keys = Object.keys(spec.headers);
      for (let i = 0; i < keys.length; i++) {
        headers[keys[i]] = spec.headers[keys[i]];
      }
      const options: WebDavHttpOptions = {
        method: spec.method as http.RequestMethod,
        header: headers,
        expectDataType: http.HttpDataType.ARRAY_BUFFER,
        connectTimeout: 30000,
        readTimeout: 900000,
        usingCache: false,
        maxLimit: 512 * 1024 * 1024
      };
      if (spec.method === 'PROPFIND' || spec.method === 'MKCOL') {
        options.customMethod = spec.method;
      }
      if (spec.body !== null) {
        options.extraData = spec.body.buffer.slice(
          spec.body.byteOffset, spec.body.byteOffset + spec.body.byteLength) as ArrayBuffer;
      } else if (spec.bodyPath.length > 0) {
        const bytes = FileService.readBytes(spec.bodyPath);
        options.extraData = bytes.buffer.slice(
          bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      } else if (spec.bodyText.length > 0) {
        options.extraData = new util.TextEncoder().encodeInto(spec.bodyText).buffer as ArrayBuffer;
      }
      const response = await client.request(spec.url, options);
      const result = new WebDavTransportResponse();
      result.status = response.responseCode;
      if (response.result instanceof ArrayBuffer) {
        result.bytes = new Uint8Array(response.result);
      } else if (typeof response.result === 'string') {
        result.bytes = new util.TextEncoder().encodeInto(response.result);
      }
      if (spec.destPath.length > 0 && result.status !== 404) {
        FileService.writeBytes(spec.destPath, result.bytes);
        result.bytes = new Uint8Array(0);
      }
      return result;
    } finally {
      client.destroy();
    }
  }
}

/** WebDAV client backed by HarmonyOS's HTTP stack. */
export class WebDavClient extends CoreWebDavClient {
  constructor(server: string, username: string, password: string,
    namespace: string = SyncNamespace.EASYREAD) {
    super(new HarmonyWebDavTransport(), server, username, password, namespace, 'EasyRead-Harmony/1.0');
  }
}

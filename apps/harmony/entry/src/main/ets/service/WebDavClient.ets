import { http } from '@kit.NetworkKit';
import { util } from '@kit.ArkTS';
import { fileIo as fs } from '@kit.CoreFileKit';
import { deviceInfo } from '@kit.BasicServicesKit';
import { BusinessError } from '@kit.BasicServicesKit';
import {
  WebDavClient as CoreWebDavClient,
  WebDavError,
  WebDavTransport,
  WebDavTransportResponse,
  WebDavTransportSpec,
} from 'easyread_core';
import { SyncNamespace } from '../model/LibraryModels';
import { AppLog } from './AppLog';
import { FileService } from './FileService';
import {
  buildHttpMethodOptions,
  buildHttpTimeoutPlan,
  evaluateRedirect,
  headerValue,
  isRedirectStatus,
  MAX_REDIRECT_HOPS,
  normalizeResponseHeaders,
  toExactArrayBuffer,
  uploadSizeNotice,
} from './WebDavHttpRules';

export { WebDavError, SnapshotInfo } from 'easyread_core';

class RequestCancelState {
  cancelled: boolean = false;
}

/** The error code NetworkKit reports when it refuses to follow a redirect. */
const REDIRECT_LIMIT_ERROR: number = 2300047;

/** The status a refused redirect is reported with, so that it is not retried. */
const REDIRECT_STATUS: number = 310;

/**
 * Network transport over HarmonyOS NetworkKit.
 *
 * SDK @ohos.net.http documents one HttpRequest per request, so handles are not
 * shared concurrently; the OS network stack still pools and reuses underlying
 * TCP/TLS connections. Tracks every active handle so cancel() aborts promptly.
 *
 * Redirects are handled here and not by the SDK: the request carries a Basic
 * authentication header, so a hop to another host would hand the account
 * password to that host. The SDK can be told not to follow redirects
 * (maxRedirects, API 23 and newer); the hop is then validated against the
 * origin of the request and only a same-origin, non-downgrading hop is
 * followed by this class.
 */
export class HarmonyWebDavTransport implements WebDavTransport {
  private activeRequests: Map<http.HttpRequest, RequestCancelState> =
    new Map<http.HttpRequest, RequestCancelState>();
  private cancelled: boolean = false;

  async send(spec: WebDavTransportSpec): Promise<WebDavTransportResponse> {
    if (this.cancelled) {
      throw new WebDavError('同步已取消', -1);
    }
    let url = spec.url;
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const client = http.createHttp();
      const state = new RequestCancelState();
      this.activeRequests.set(client, state);
      try {
        const response = spec.destPath.length > 0
          ? await this.sendStream(client, spec, url, state)
          : await this.sendBuffered(client, spec, url, state);
        if (!isRedirectStatus(response.status)) {
          return response;
        }
        // Only the Location header of the redirect response is read here. The
        // headers of the hop are never merged into the final result.
        const decision = evaluateRedirect(url, headerValue(response.headers, 'location'));
        if (!decision.allowed) {
          throw new WebDavError(decision.error, response.status);
        }
        if (hop >= MAX_REDIRECT_HOPS) {
          throw new WebDavError('服务器重定向次数过多，已中止', response.status);
        }
        AppLog.debug('[ER] redirect hop=' + (hop + 1) + ' status=' + response.status);
        url = decision.targetUrl;
      } finally {
        this.activeRequests.delete(client);
        try {
          client.destroy();
        } catch (error) {
        }
      }
    }
    throw new WebDavError('服务器重定向次数过多，已中止', REDIRECT_STATUS);
  }


  cancel(): void {
    this.cancelled = true;
    const clients: http.HttpRequest[] = [];
    this.activeRequests.forEach((state: RequestCancelState, client: http.HttpRequest): void => {
      state.cancelled = true;
      clients.push(client);
    });
    for (let i = 0; i < clients.length; i++) {
      try {
        clients[i].destroy();
      } catch (error) {
      }
    }
  }

  private buildOptions(spec: WebDavTransportSpec, headers: Record<string, string>): http.HttpRequestOptions {
    const largeTransfer = spec.destPath.length > 0 || spec.bodyPath.length > 0;
    const timeouts = buildHttpTimeoutPlan(spec.timeoutMs, largeTransfer);
    const methodPlan = buildHttpMethodOptions(spec.method, deviceInfo.sdkApiVersion);
    const options: http.HttpRequestOptions = {
      method: methodPlan.method as http.RequestMethod,
      header: headers,
      connectTimeout: timeouts.connectTimeout,
      readTimeout: timeouts.readTimeout,
      usingCache: false
    };
    // Redirects are followed by this class, never by the SDK, so that the
    // Basic authentication header can not be handed to another host. The
    // option exists from API 23; on older systems the SDK keeps its default
    // of following redirects on its own.
    if (deviceInfo.sdkApiVersion >= 23) {
      options.maxRedirects = 0;
    }
    if (spec.destPath.length === 0) {
      options.expectDataType = http.HttpDataType.ARRAY_BUFFER;
      options.maxLimit = timeouts.maxLimit > 0 ? timeouts.maxLimit : 32 * 1024 * 1024;
    }
    // customMethod is API 23+; older devices get only the method string.
    if (methodPlan.useCustomMethod) {
      options.customMethod = methodPlan.customMethod;
    }
    if (spec.body !== null) {
      options.extraData = toExactArrayBuffer(spec.body);
    } else if (spec.bodyPath.length > 0) {
      // NetworkKit's raw-body fields (extraData / API 26 body) accept only
      // string | Object | ArrayBuffer, not a file path. multiFormDataList would
      // rewrite the WebDAV PUT body as multipart, so upload bytes directly.
      // readBytes returns an exact full buffer, avoiding a second full copy.
      // The whole book therefore has to be in memory while it is uploaded;
      // the SDK offers no streaming body, so a very large file is reported to
      // the user instead of failing silently.
      const notice = uploadSizeNotice(FileService.size(spec.bodyPath));
      if (notice.length > 0) {
        AppLog.warn('[ER] upload ' + notice);
      }
      options.extraData = toExactArrayBuffer(FileService.readBytes(spec.bodyPath));
    } else if (spec.bodyText.length > 0) {
      options.extraData = toExactArrayBuffer(new util.TextEncoder().encodeInto(spec.bodyText));
    }
    return options;
  }

  private copyRequestHeaders(spec: WebDavTransportSpec): Record<string, string> {
    const headers: Record<string, string> = {};
    const keys = Object.keys(spec.headers);
    for (let i = 0; i < keys.length; i++) {
      headers[keys[i]] = spec.headers[keys[i]];
    }
    return headers;
  }

  private sendBuffered(client: http.HttpRequest, spec: WebDavTransportSpec, url: string,
    state: RequestCancelState): Promise<WebDavTransportResponse> {
    const options = this.buildOptions(spec, this.copyRequestHeaders(spec));
    return new Promise<WebDavTransportResponse>((resolve, reject): void => {
      let settled = false;
      let guardTimer: number = -1;
      const finishError = (error: Object): void => {
        if (settled) {
          return;
        }
        settled = true;
        if (guardTimer >= 0) {
          clearInterval(guardTimer);
          guardTimer = -1;
        }
        this.activeRequests.delete(client);
        if (this.cancelled || state.cancelled) {
          reject(new WebDavError('同步已取消', -1));
        } else {
          reject(error);
        }
      };
      guardTimer = setInterval((): void => {
        if (state.cancelled || this.cancelled) {
          finishError(new WebDavError('同步已取消', -1));
        }
      }, 150);
      try {
        client.request(url, options).then((response: http.HttpResponse): void => {
          if (settled) {
            return;
          }
          if (this.cancelled || state.cancelled) {
            finishError(new WebDavError('同步已取消', -1));
            return;
          }
          settled = true;
          if (guardTimer >= 0) {
            clearInterval(guardTimer);
            guardTimer = -1;
          }
          this.activeRequests.delete(client);
          const result = new WebDavTransportResponse();
          result.status = response.responseCode;
          result.headers = normalizeResponseHeaders(response.header);
          if (response.result instanceof ArrayBuffer) {
            result.bytes = new Uint8Array(response.result);
          } else if (typeof response.result === 'string') {
            result.bytes = new util.TextEncoder().encodeInto(response.result);
          }
          resolve(result);
        }).catch((error: Object): void => {
          finishError(this.describeRequestError(error));
        });
      } catch (error) {
        finishError(this.describeRequestError(error as Object));
      }
    });
  }

  /**
   * Turns the error of a refused redirect into something the user can act
   * on. The SDK refuses to follow a redirect when it is not allowed to, and
   * reports it as a plain error code.
   */
  private describeRequestError(error: Object): Object {
    if (error instanceof Error) {
      const business = error as BusinessError;
      if (business.code === REDIRECT_LIMIT_ERROR) {
        return new WebDavError('服务器返回了重定向，出于账号安全没有自动跟随；请检查服务器地址',
          REDIRECT_STATUS);
      }
    }
    return error;
  }

  private sendStream(client: http.HttpRequest, spec: WebDavTransportSpec, url: string,
    state: RequestCancelState): Promise<WebDavTransportResponse> {
    const options = this.buildOptions(spec, this.copyRequestHeaders(spec));
    const destination = spec.destPath;
    const partPath = destination + '.part';
    FileService.ensureDir(FileService.parent(destination));
    FileService.delete(partPath);

    return new Promise<WebDavTransportResponse>((resolve, reject): void => {
      const file = fs.openSync(partPath, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      let closed = false;
      let settled = false;
      let status = 0;
      let statusKnown = false;
      let dataEnded = false;
      let receivedBytes = 0;
      let finishTimer: number = -1;
      let guardTimer: number = -1;
      let headers: Record<string, string> = {};
      let preview: Uint8Array = new Uint8Array(0);

      const closeFile = (): void => {
        if (!closed) {
          closed = true;
          try {
            fs.closeSync(file.fd);
          } catch (error) {
          }
        }
      };

      const cleanup = (removePart: boolean): void => {
        if (finishTimer >= 0) {
          clearTimeout(finishTimer);
          finishTimer = -1;
        }
        if (guardTimer >= 0) {
          clearInterval(guardTimer);
          guardTimer = -1;
        }
        try {
          client.off('headersReceive', onHeaders);
          client.off('dataReceive', onData);
          client.off('dataEnd', onEnd);
        } catch (error) {
        }
        closeFile();
        if (removePart) {
          try {
            FileService.delete(partPath);
          } catch (error) {
          }
        }
        this.activeRequests.delete(client);
      };

      const failRequest = (error: Object): void => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup(true);
        if (this.cancelled || state.cancelled) {
          reject(new WebDavError('同步已取消', -1));
        } else {
          reject(error);
        }
      };

      const finishIfReady = (): void => {
        if (settled || !statusKnown || !dataEnded) {
          return;
        }
        if (this.cancelled || state.cancelled) {
          failRequest(new WebDavError('同步已取消', -1));
          return;
        }
        const ok = status >= 200 && status < 300;
        const expectedText = headers['content-length'];
        if (ok && expectedText !== undefined) {
          const expected = parseInt(expectedText, 10);
          if (!isNaN(expected) && expected > 0 && receivedBytes < expected) {
            failRequest(new Error('下载内容长度不完整'));
            return;
          }
        }
        if (ok) {
          try {
            fs.fsyncSync(file.fd);
          } catch (error) {
            failRequest(error as Object);
            return;
          }
        }
        settled = true;
        cleanup(!ok);
        if (ok) {
          try {
            FileService.renameReplacing(partPath, destination);
          } catch (error) {
            FileService.delete(partPath);
            reject(error as Error);
            return;
          }
        }
        const result = new WebDavTransportResponse();
        result.status = status;
        result.headers = headers;
        result.bytes = ok ? new Uint8Array(0) : preview;
        resolve(result);
      };

      const onHeaders = (raw: Object): void => {
        // Replace rather than merge so headers from a redirect hop never leave
        // a stale content-length or etag on the final response.
        headers = normalizeResponseHeaders(raw);
      };

      const onData = (chunk: ArrayBuffer): void => {
        if (settled) {
          return;
        }
        try {
          FileService.writeFdAll(file.fd, new Uint8Array(chunk));
          receivedBytes += chunk.byteLength;
          if (preview.length < 65536) {
            const take = Math.min(65536 - preview.length, chunk.byteLength);
            if (take > 0) {
              const next = new Uint8Array(preview.length + take);
              next.set(preview, 0);
              next.set(new Uint8Array(chunk, 0, take), preview.length);
              preview = next;
            }
          }
        } catch (error) {
          failRequest(error as Object);
        }
      };

      const onEnd = (): void => {
        dataEnded = true;
        finishIfReady();
      };

      try {
        client.on('headersReceive', onHeaders);
        client.on('dataReceive', onData);
        client.on('dataEnd', onEnd);
        guardTimer = setInterval((): void => {
          if (state.cancelled || this.cancelled) {
            failRequest(new WebDavError('同步已取消', -1));
          }
        }, 150);
        client.requestInStream(url, options).then((code: number): void => {
          if (settled) {
            return;
          }
          status = code;
          statusKnown = true;
          if (code === 204 || code === 304) {
            dataEnded = true;
          }
          if (code >= 300 && code < 400) {
            // A redirect carries no body. The caller reads the Location header
            // and decides whether the hop may be followed.
            dataEnded = true;
          }
          if (code < 200 || code >= 300) {
            // Error bodies are tiny; never let a missing dataEnd stall 404/401 handling.
            finishTimer = setTimeout((): void => {
              dataEnded = true;
              finishIfReady();
            }, 1500);
          }
          finishIfReady();
        }).catch((error: Object): void => {
          failRequest(this.describeRequestError(error));
        });
      } catch (error) {
        failRequest(this.describeRequestError(error as Object));
      }
    });
  }
}

/** WebDAV client backed by HarmonyOS's HTTP stack. */
export class WebDavClient extends CoreWebDavClient {
  constructor(server: string, username: string, password: string,
    namespace: string = SyncNamespace.EASYREAD) {
    super(new HarmonyWebDavTransport(), server, username, password, namespace, 'EasyRead-Harmony/1.0');
  }
}

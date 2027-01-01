'use strict';

/**
 * WebDavTransport for the shared sync kernel (packages/core).
 *
 * The kernel owns the protocol: which collections exist, how snapshots are
 * read and published, when a blob is deleted. This file owns the network:
 * one HTTP request per transport call, with the guards the Windows client has
 * always applied — HTTPS only (loopback excepted), no redirect to another
 * host, no downgrade from HTTPS to HTTP, and the WebDAV password never leaves
 * the account host.
 *
 * The transport is deliberately free of Electron imports so it can be driven
 * against the fake server in tools/webdav-test.js.
 */

const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');

const { normalizeServer, validateServer, assertNoDowngrade, assertSameOrigin } = require('./webdav-client');

const DEFAULT_REQUEST_TIMEOUT = 45000;
const DEFAULT_IDLE_TIMEOUT = 30000;
const MAX_REDIRECTS = 5;
const MAX_TRANSFER_BYTES = 2 * 1024 * 1024 * 1024;
const REDIRECT_STATUSES = [301, 302, 303, 307, 308];
/** A content-addressed blob: objects/books/<sha256>.<ext>. */
const CONTENT_ADDRESSED = /^objects\/books\/([0-9a-f]{64})(?:\.[a-z0-9]+)?$/i;

/** Why an in-flight request was aborted. */
const ABORT_CANCELLED = 'CANCELLED';
const ABORT_TIMEOUT = 'TIMEOUT';

/** An error that carries the HTTP status, so callers can branch on it. */
function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * Network transport for the shared WebDAV client.
 *
 * One instance serves one sync run; `cancel()` aborts every request that is
 * still in flight.
 */
class CoreWebDavTransport {
  constructor(options = {}) {
    this.server = normalizeServer(options.server || '');
    this.accountRoot = this.server ? this.server + '/' : '';
    this.requestTimeout = Number(options.requestTimeout) || 0;
    this.idleTimeout = Number(options.idleTimeout) || 0;
    this.maxTransferBytes = Number(options.maxTransferBytes) || MAX_TRANSFER_BYTES;
    this.controllers = new Set();
    this.cancelled = false;
    /** Why the current request was aborted: CANCELLED or TIMEOUT. */
    this.abortReason = '';
    /** The hashes of the files this transport wrote. */
    this.downloads = new Map();
    /** The objectIDs the cloud snapshot records as deleted. */
    this.tombstones = new Set();
  }

  /** The objectIDs the last snapshot recorded as deleted. */
  tombstonedObjectIds() {
    return this.tombstones;
  }

  /** The SHA-256 of a file this transport downloaded, if it knows it. */
  shaOf(target) {
    const entry = this.downloads.get(target);
    return entry ? entry.sha256 : '';
  }

  /**
   * Remembers what the snapshot says about the books.
   *
   * Nothing here changes the bytes on the wire: the snapshot is stored
   * exactly as the server sent it, so its checksum still verifies. Only the
   * deletion records are remembered, because the shelf needs to know which
   * books the cloud has removed.
   *
   * The snapshot entry is the only authority for a book's object
   * (`files[].extraJSON.webdav.path`, PROTOCOL.md §4.4). The manifest index
   * is deliberately not consulted: substituting the object it advertises
   * would make this client download different bytes than the other three.
   */
  rememberResource(url, buffer) {
    let pathname;
    try {
      pathname = new URL(url).pathname;
    } catch (error) {
      return;
    }
    const snapshot = /^(.*)\/snapshots\/[^/]+\/readerzen\.json$/.exec(pathname);
    if (!snapshot) return;
    let data = null;
    try {
      data = JSON.parse(buffer.toString('utf8'));
    } catch (error) {
      return;
    }
    this.tombstones = new Set();
    const tombstones = Array.isArray(data && data.tombstones) ? data.tombstones : [];
    for (const record of tombstones) {
      const objectID = String((record && record.objectID) || '').trim().toLowerCase();
      if (objectID) this.tombstones.add(objectID);
    }
    const files = Array.isArray(data && data.files) ? data.files : [];
    for (const entry of files) {
      const objectID = String((entry && entry.objectID) || '').trim().toLowerCase();
      // An entry that is marked as removed is a deletion record as well.
      if (objectID && Number((entry && entry.isRemove) || 0) !== 0) {
        this.tombstones.add(objectID);
      }
    }
  }

  /** Aborts every in-flight request; the kernel turns this into a cancel error. */
  cancel() {
    this.cancelled = true;
    this.abortReason = ABORT_CANCELLED;
    for (const controller of Array.from(this.controllers)) {
      try {
        controller.abort(new Error(ABORT_CANCELLED));
      } catch (error) {
        /* the request is already gone */
      }
    }
    this.controllers.clear();
  }

  resetCancel() {
    this.cancelled = false;
    this.abortReason = '';
  }

  /**
   * The absolute URL a request may use.
   *
   * A path that comes from the cloud is untrusted input: it may name another
   * host or walk out of the account folder. Every request carries the WebDAV
   * password, so the target must stay inside the account the user typed.
   */
  checkUrl(target) {
    let url;
    try {
      url = new URL(String(target || ''));
    } catch (error) {
      throw new Error('请求地址无效');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('WebDAV 只支持 HTTPS URL');
    }
    validateServer(url.href);
    if (this.accountRoot) {
      const root = new URL(this.accountRoot);
      if (url.origin !== root.origin) {
        throw new Error('云端路径指向了其它主机，已拒绝该请求');
      }
      if (!url.pathname.startsWith(root.pathname)) {
        throw new Error('云端路径超出了账号目录，已拒绝该请求');
      }
    }
    return url;
  }

  /** The body of a request: a local file, an inline buffer or inline text. */
  requestBody(spec) {
    if (spec.bodyPath && String(spec.bodyPath).length > 0) {
      const stat = fs.statSync(spec.bodyPath);
      if (!stat.isFile()) throw new Error('要上传的文件不可用');
      if (stat.size > this.maxTransferBytes) throw new Error('文件超过 WebDAV 传输大小限制');
      const stream = fs.createReadStream(spec.bodyPath);
      // request() owns the stream once fetch starts; an early fs error must not
      // become an uncaught EventEmitter exception.
      stream.on('error', () => {});
      return { body: stream, contentLength: stat.size };
    }
    if (spec.body !== null && spec.body !== undefined) {
      const buffer = Buffer.from(spec.body);
      return { body: buffer, contentLength: buffer.length };
    }
    if (spec.bodyText && String(spec.bodyText).length > 0) {
      const buffer = Buffer.from(String(spec.bodyText), 'utf8');
      return { body: buffer, contentLength: buffer.length };
    }
    return { body: undefined, contentLength: 0 };
  }

  /**
   * One request, following the redirect rules the Windows client always used.
   *
   * Redirects stay on the account host, never downgrade from HTTPS to HTTP and
   * never replay a consumed upload stream.
   *
   * Two clocks guard a request, and neither of them bounds the whole
   * transfer:
   *
   * - the idle clock watches the transfer itself. It is restarted every time
   *   a chunk is written, so a large book on a slow link is cut off only when
   *   it really stops moving.
   * - the connect clock watches for the answer of the server. It runs while
   *   the client waits for the response headers, and for an upload it only
   *   starts once the whole body has been sent: the time the body needs is
   *   the transfer's business, not the answer's.
   */
  async request(method, target, options = {}) {
    const startUrl = this.checkUrl(target);
    const headers = Object.assign({}, options.headers || {});
    const timeout = options.timeout || this.requestTimeout || DEFAULT_REQUEST_TIMEOUT;
    const idleTimeout = options.idleTimeout || this.idleTimeout || DEFAULT_IDLE_TIMEOUT;
    const controller = new AbortController();
    this.controllers.add(controller);
    let timer = null;
    const clearTimer = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const armTimer = (ms) => {
      clearTimer();
      timer = setTimeout(() => {
        this.abortReason = ABORT_TIMEOUT;
        controller.abort(new Error(ABORT_TIMEOUT));
      }, ms);
    };
    const armConnectTimer = () => armTimer(timeout);
    const armIdleTimer = () => armTimer(idleTimeout);

    // An upload that stops producing bytes is a stalled upload, not a slow
    // one. The body is metered so the idle clock can tell the difference;
    // reading it directly would steal bytes from fetch.
    let uploadBody = options.body;
    const hasBody = !!(uploadBody && typeof uploadBody.pipe === 'function');
    if (hasBody) {
      const meter = new Transform({
        transform(chunk, encoding, callback) {
          armIdleTimer();
          callback(null, chunk);
        },
        flush(callback) {
          // The whole body is on the wire; the server now has to answer.
          armConnectTimer();
          callback();
        },
      });
      uploadBody.on('error', () => {});
      uploadBody.pipe(meter);
      uploadBody = meter;
    } else {
      armConnectTimer();
    }

    try {
      let response = null;
      let currentUrl = startUrl.href;
      let currentMethod = method;
      let currentBody = uploadBody;
      let currentHeaders = headers;
      let currentLength = options.contentLength;
      for (let redirectCount = 0; ; redirectCount++) {
        try {
          response = await fetch(currentUrl, {
            method: currentMethod,
            headers: currentHeaders,
            body: currentBody,
            duplex: currentBody && typeof currentBody.pipe === 'function' ? 'half' : undefined,
            signal: controller.signal,
            redirect: 'manual',
          });
        } catch (error) {
          if (controller.signal.aborted) {
            throw new Error(this.abortError(method));
          }
          throw new Error(`无法连接服务器：${error && error.message ? error.message : error}`);
        }

        const location = response.headers.get('location');
        if (!REDIRECT_STATUSES.includes(response.status) || !location) break;
        if (response.body) await response.body.cancel().catch(() => {});
        if (redirectCount >= MAX_REDIRECTS) throw new Error('服务器重定向次数过多');

        const nextUrl = new URL(location, currentUrl).href;
        assertNoDowngrade(currentUrl, nextUrl);
        assertSameOrigin(startUrl.href, nextUrl);
        if (response.status === 303 && currentMethod !== 'GET' && currentMethod !== 'HEAD') {
          currentMethod = 'GET';
          currentBody = undefined;
          currentLength = 0;
          currentHeaders = Object.assign({}, currentHeaders);
          for (const name of Object.keys(currentHeaders)) {
            if (/^content-/i.test(name)) delete currentHeaders[name];
          }
        } else if (currentBody && typeof currentBody.pipe === 'function') {
          // A consumed file stream cannot be replayed safely on a redirected PUT.
          throw new Error('服务器要求重定向上传，请将服务器地址改为重定向后的地址');
        }
        currentUrl = nextUrl;
      }

      // The server answered: the clock has done its job and the body is now
      // bounded by the idle clock instead.
      clearTimer();
      assertNoDowngrade(startUrl.href, response.url || currentUrl);
      assertSameOrigin(startUrl.href, response.url || currentUrl);
      return { response, controller, clearTimer, idleTimeout, currentUrl };
    } catch (error) {
      clearTimer();
      this.controllers.delete(controller);
      throw error;
    }
  }

  /**
   * The message an aborted request reports.
   *
   * A cancelled run and a stalled connection are different problems, so the
   * user is told which one happened.
   */
  abortError(method) {
    if (this.abortReason === ABORT_CANCELLED) return '同步已取消';
    return method === 'PUT' ? '上传超时，请检查网络后重试' : '连接或读取服务器超时，请检查网络';
  }

  /** Reads a response body into memory, honouring the idle timeout. */
  async readBuffer(response, limit, label, idleTimeout) {
    // 204 and 304 answers carry no body at all.
    if (!response.body) return Buffer.alloc(0);
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > limit) throw new Error(`${label || '响应'}超过大小限制`);
    const source = Readable.fromWeb(response.body);
    const budget = Number(idleTimeout) || this.idleTimeout || DEFAULT_IDLE_TIMEOUT;
    let idle = null;
    const resetIdle = () => {
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => source.destroy(new Error('BODY_TIMEOUT')), budget);
    };
    resetIdle();
    source.on('data', resetIdle);
    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of source) {
        size += chunk.length;
        if (size > limit) {
          source.destroy(new Error('RESPONSE_TOO_LARGE'));
          throw new Error(`${label || '响应'}超过大小限制`);
        }
        chunks.push(chunk);
      }
    } catch (error) {
      if (error && error.message === 'BODY_TIMEOUT') throw new Error('读取服务器响应超时');
      throw error;
    } finally {
      if (idle) clearTimeout(idle);
    }
    return Buffer.concat(chunks, size);
  }

  /**
   * Streams a response body into a local file.
   *
   * The download lands in a temporary file next to the target and is renamed
   * into place, so an interrupted download never leaves a half-written book.
   * A content-addressed blob is verified against the hash in its name.
   */
  async writeToFile(response, destPath, expectedSha, idleTimeout) {
    const limit = this.maxTransferBytes;
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > limit) {
      if (response.body) await response.body.cancel().catch(() => {});
      throw new Error('下载文件超过大小限制');
    }
    const dir = path.dirname(destPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(
      dir,
      `.${path.basename(destPath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
    );
    const hash = crypto.createHash('sha256');
    let size = 0;
    const output = fs.createWriteStream(tmp);
    if (!response.body) {
      // A bodyless answer means an empty file.
      await new Promise((resolve, reject) => {
        output.end((error) => (error ? reject(error) : resolve()));
      });
      if (declared > 0 && size !== declared) {
        throw new Error(`下载大小不符：预期 ${declared} 字节，实际 ${size} 字节`);
      }
      fs.renameSync(tmp, destPath);
      return { size, sha256: hash.digest('hex') };
    }
    const source = Readable.fromWeb(response.body);
    const budget = Number(idleTimeout) || this.idleTimeout || DEFAULT_IDLE_TIMEOUT;
    let idle = null;
    const resetIdle = () => {
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => source.destroy(new Error('BODY_TIMEOUT')), budget);
    };
    resetIdle();
    source.on('data', resetIdle);
    const meter = new Transform({
      transform(chunk, encoding, callback) {
        size += chunk.length;
        if (size > limit) {
          callback(new Error('下载文件超过大小限制'));
          return;
        }
        hash.update(chunk);
        callback(null, chunk);
      },
    });
    try {
      await pipeline(source, meter, output);
      if (idle) clearTimeout(idle);
      if (declared > 0 && size !== declared) {
        throw new Error(`下载大小不符：预期 ${declared} 字节，实际 ${size} 字节`);
      }
      const digest = hash.digest('hex');
      if (expectedSha && digest.toLowerCase() !== String(expectedSha).toLowerCase()) {
        throw new Error('下载文件 SHA-256 校验失败');
      }
      fs.renameSync(tmp, destPath);
      this.downloads.set(destPath, { size, sha256: digest });
      return { size, sha256: digest };
    } catch (error) {
      if (idle) clearTimeout(idle);
      output.destroy();
      fs.rmSync(tmp, { force: true });
      if (error && error.message === 'BODY_TIMEOUT') throw new Error('下载过程中连接停滞，已中止');
      throw error;
    }
  }

  /** Lower-cased response headers, the shape the kernel reads. */
  static headerMap(headers) {
    const out = {};
    const raw = headers && typeof headers.forEach === 'function' ? headers : null;
    if (raw) {
      raw.forEach((value, key) => {
        out[String(key).toLowerCase()] = String(value);
      });
      return out;
    }
    for (const key of Object.keys(headers || {})) {
      out[key.toLowerCase()] = String(headers[key]);
    }
    return out;
  }

  /**
   * Sends one request described by the kernel.
   *
   * `spec.destPath` streams the response into a local file, `spec.bodyPath`
   * streams a local file into the request, and `spec.bodyText`/`spec.body`
   * carry an inline body.
   */
  async send(spec) {
    if (this.cancelled) throw new Error('同步已取消');
    const method = String(spec.method || 'GET').toUpperCase();
    const headers = Object.assign({}, spec.headers || {});
    const { body, contentLength } = this.requestBody(spec);
    if (contentLength > 0 && headers['Content-Length'] === undefined) {
      headers['Content-Length'] = String(contentLength);
    }
    const timeout = spec.timeoutMs > 0 ? spec.timeoutMs : 0;
    // The URL the kernel asked for is the URL that is used: the snapshot entry
    // is the only authority for a book's object (PROTOCOL.md §4.4), so the
    // manifest index never redirects the download to another object.
    const target = spec.url;
    const opened = await this.request(method, target, {
      headers,
      body,
      contentLength,
      timeout,
    });
    const { response, controller, clearTimer, idleTimeout } = opened;
    try {
      const result = { status: response.status, bytes: new Uint8Array(0), headers: {} };
      const destPath = spec.destPath ? String(spec.destPath) : '';
      if (destPath) {
        if (response.status === 404 || response.status === 204) {
          if (response.body) await response.body.cancel().catch(() => {});
          result.headers = CoreWebDavTransport.headerMap(response.headers);
          return result;
        }
        if (response.status < 200 || response.status >= 300) {
          if (response.body) await response.body.cancel().catch(() => {});
          result.headers = CoreWebDavTransport.headerMap(response.headers);
          return result;
        }
        const segments = decodeURIComponent(new URL(opened.currentUrl).pathname).split('/').filter(Boolean);
        const match = CONTENT_ADDRESSED.exec(segments.slice(-3).join('/'));
        const expectedSha = match ? match[1] : '';
        await this.writeToFile(response, destPath, expectedSha, idleTimeout);
        result.headers = CoreWebDavTransport.headerMap(response.headers);
        return result;
      }
      const buffer = await this.readBuffer(response, this.maxTransferBytes, '响应', idleTimeout);
      result.bytes = new Uint8Array(buffer);
      result.headers = CoreWebDavTransport.headerMap(response.headers);
      if (response.status >= 200 && response.status < 300) {
        this.rememberResource(opened.currentUrl, buffer);
      }
      return result;
    } finally {
      clearTimer();
      this.controllers.delete(controller);
    }
  }
}

module.exports = {
  CoreWebDavTransport,
  httpError,
  DEFAULT_REQUEST_TIMEOUT,
  DEFAULT_IDLE_TIMEOUT,
  ABORT_CANCELLED,
  ABORT_TIMEOUT,
};

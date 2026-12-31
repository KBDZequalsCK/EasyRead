'use strict';

/**
 * Minimal WebDAV client: PROPFIND / MKCOL / PUT / GET over fetch.
 *
 * Kept free of Electron imports so it can be exercised against a fake server in
 * tests (see tools/webdav-test.js).
 */

const fs = require('fs');
const crypto = require('crypto');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');

const LAYOUTS = {
  easyread: 'EasyRead',
  zenreader: 'ZenReader/v1',
};

const PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:"><d:prop>
<d:resourcetype/><d:getcontentlength/><d:getlastmodified/><d:displayname/>
</d:prop></d:propfind>`;

const MAX_JSON_BYTES = 16 * 1024 * 1024;
const MAX_PROPFIND_BYTES = 4 * 1024 * 1024;
const DEFAULT_GET_TIMEOUT = 45000;
const DEFAULT_PUT_TIMEOUT = 300000;
const DEFAULT_IDLE_TIMEOUT = 30000;
const MAX_TRANSFER_BYTES = 2 * 1024 * 1024 * 1024;

/**
 * Keep the account root only: a pasted layout path is stripped.
 *
 * The suffix is stripped repeatedly, so a path that accidentally nests the
 * layout twice (".../ZenReader/v1/ZenReader/v1") collapses back to the
 * account root instead of leaving one copy behind.
 */
function normalizeServer(value) {
  let server = String(value || '').trim();
  if (!server) return '';
  const cut = server.search(/[?#]/);
  if (cut >= 0) {
    server = server.substring(0, cut);
  }
  server = server.replace(/\/+$/, '');
  let changed = true;
  while (changed) {
    changed = false;
    const match = server.match(/\/(ZenReader(\/v1)?|EasyRead)$/i);
    if (match) {
      server = server.substring(0, server.length - match[0].length);
      changed = true;
    }
  }
  return server;
}

/**
 * Validate the parsed URL, not a string prefix. Only exact loopback hostnames
 * may use plain HTTP; HTTPS is required everywhere else.
 */
function validateServer(value) {
  const server = normalizeServer(value);
  if (!server) throw new Error('请填写服务器地址');
  let url;
  try {
    url = new URL(server);
  } catch {
    throw new Error('服务器地址不是有效的 URL');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const loopback = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  if (url.protocol === 'http:') {
    if (!loopback) throw new Error('出于安全考虑，只接受 HTTPS 地址（本机测试除外）');
  } else if (url.protocol !== 'https:') {
    throw new Error('WebDAV 只支持 HTTPS URL');
  }
  if (url.username || url.password) throw new Error('请在账号和密码字段中填写凭据，不要放进 URL');
  return server;
}

function assertNoDowngrade(initialURL, finalURL) {
  if (!finalURL) return;
  validateServer(finalURL);
  if (new URL(initialURL).protocol === 'https:' && new URL(finalURL).protocol !== 'https:') {
    throw new Error('服务器尝试从 HTTPS 降级到 HTTP，已拒绝');
  }
}

function assertSameOrigin(initialURL, finalURL) {
  if (new URL(initialURL).origin !== new URL(finalURL).origin) {
    throw new Error('服务器尝试跨主机重定向，已拒绝');
  }
}

/** Percent-encode each segment, keeping the slashes between them. */
function encodePath(relative) {
  return String(relative == null ? '' : relative)
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function responseError(method, url, status) {
  if (status === 401) return new Error('账号或应用密码不正确');
  const error = new Error(`WebDAV ${method} ${url} 失败：HTTP ${status}`);
  error.status = status;
  return error;
}

function isPreconditionFailed(error) {
  return !!(error && error.status === 412);
}

class WebDAVClient {
  constructor(options) {
    this.server = validateServer(options.server);
    this.username = options.username || '';
    this.password = options.password || '';
    this.layout = LAYOUTS[options.remoteLayout] || LAYOUTS.easyread;
    this.requestTimeout = Number(options.requestTimeout) || 0;
    this.idleTimeout = Number(options.idleTimeout) || 0;
    this.maxDownloadBytes = options.maxDownloadBytes || MAX_TRANSFER_BYTES;
  }

  /** Everything above the layout folder: the address the user typed. */
  get accountRoot() {
    return String(this.server || '').replace(/\/+$/, '');
  }

  /** The layout folder itself, e.g. `https://dav.jianguoyun.com/dav/ZenReader/v1`. */
  get root() {
    return `${this.accountRoot}/${this.layout}`;
  }

  get authHeader() {
    const raw = `${this.username}:${this.password}`;
    return 'Basic ' + Buffer.from(raw, 'utf8').toString('base64');
  }

  /** Absolute URL for a path below the layout root. */
  url(relative) {
    const clean = encodePath(relative);
    return clean ? `${this.root}/${clean}` : `${this.root}/`;
  }

  /** Resolve paths below the account root, including the two-level ZenReader layout. */
  accountUrl(relative) {
    const clean = encodePath(relative);
    return clean ? `${this.accountRoot}/${clean}` : `${this.accountRoot}/`;
  }

  async request(method, target, options = {}) {
    const url = /^https?:\/\//i.test(target) ? target : this.url(target);
    validateServer(url);
    const headers = Object.assign({ Authorization: this.authHeader }, options.headers || {});
    const timeout = options.timeout || this.requestTimeout || (method === 'PUT' ? DEFAULT_PUT_TIMEOUT : DEFAULT_GET_TIMEOUT);
    const idleTimeout = options.idleTimeout || this.idleTimeout || DEFAULT_IDLE_TIMEOUT;
    const controller = new AbortController();
    let timer = null;
    const clearTimer = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const touch = () => {
      clearTimer();
      timer = setTimeout(() => controller.abort(new Error('BODY_TIMEOUT')), timeout);
    };
    touch();

    try {
      let response;
      let currentUrl = url;
      let currentMethod = method;
      let currentBody = options.body;
      let currentHeaders = headers;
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
          if (controller.signal.aborted || (error && error.name === 'AbortError')) {
            throw new Error(method === 'PUT' ? '上传超时，请检查网络后重试' : '连接或读取服务器超时，请检查网络');
          }
          throw new Error(`无法连接服务器：${error && error.message ? error.message : error}`);
        }

        const location = response.headers.get('location');
        if (![301, 302, 303, 307, 308].includes(response.status) || !location) break;
        if (response.body) await response.body.cancel().catch(() => {});
        if (redirectCount >= 5) throw new Error('服务器重定向次数过多');

        const nextUrl = new URL(location, currentUrl).href;
        assertNoDowngrade(currentUrl, nextUrl);
        assertSameOrigin(url, nextUrl);
        if (response.status === 303 && currentMethod !== 'GET' && currentMethod !== 'HEAD') {
          currentMethod = 'GET';
          currentBody = undefined;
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

      assertNoDowngrade(url, response.url || currentUrl);
      assertSameOrigin(url, response.url || currentUrl);
      if (response.status === 404 && options.allow404) {
        if (response.body) await response.body.cancel().catch(() => {});
        clearTimer();
        return null;
      }
      if (!response.ok && response.status !== 207 && !options.allowStatus) {
        if (response.body) await response.body.cancel().catch(() => {});
        throw responseError(method, url, response.status);
      }
      if (!response.body) {
        clearTimer();
        return response;
      }

      const source = Readable.fromWeb(response.body);
      let idle = null;
      const resetIdle = () => {
        if (idle) clearTimeout(idle);
        idle = setTimeout(() => source.destroy(new Error('BODY_TIMEOUT')), idleTimeout);
      };
      resetIdle();
      source.on('data', resetIdle);
      source.once('close', () => {
        if (idle) clearTimeout(idle);
        clearTimer();
      });
      return new Response(Readable.toWeb(source), {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } catch (error) {
      clearTimer();
      if (error && error.message === 'BODY_TIMEOUT') throw new Error('读取服务器响应超时');
      throw error;
    }
  }

  async readBuffer(response, limit, label) {
    if (!response) return null;
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > limit) throw new Error(`${label || '响应'}超过大小限制`);
    const source = Readable.fromWeb(response.body);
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
    }
    return Buffer.concat(chunks, size);
  }

  async propfind(relative, depth = '0') {
    const response = await this.request('PROPFIND', relative, {
      headers: { Depth: depth, 'Content-Type': 'application/xml; charset=utf-8' },
      body: PROPFIND_BODY,
    });
    if (!response) return [];
    const buffer = await this.readBuffer(response, MAX_PROPFIND_BYTES, 'PROPFIND 响应');
    return parsePropfind(buffer.toString('utf8'));
  }

  /** MKCOL on an already absolute URL; 405 means "it is there already". */
  async mkcolAt(url, label) {
    const response = await this.request('MKCOL', url, { allowStatus: true });
    const status = response.status;
    if (response.body) await response.body.cancel().catch(() => {});
    if ([201, 204, 301, 405].includes(status)) return;
    if (status === 401) throw new Error('账号或应用密码不正确');
    if (status === 403) throw new Error('没有写入权限，请检查账号');
    if (status === 409) throw new Error('云端目录的上级目录不存在，请检查服务器地址');
    throw responseError('MKCOL', url, status);
  }

  async mkcol(relative) {
    return this.mkcolAt(this.url(relative), relative);
  }

  async ensureCollection(relative) {
    const segments = String(relative).split('/').filter(Boolean);
    let current = '';
    for (const segment of segments) {
      current = current ? `${current}/${segment}` : segment;
      await this.mkcol(current);
    }
  }

  /**
   * Probe the account root first. 坚果云 returns 401 for a missing layout
   * folder, whereas a 401 at the account root really is a credential failure.
   */
  async ensureLayout() {
    const account = await this.request('PROPFIND', this.accountUrl(''), {
      headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      body: PROPFIND_BODY,
    });
    await this.readBuffer(account, MAX_PROPFIND_BYTES, 'PROPFIND 响应');
    let current = '';
    for (const segment of String(this.layout).split('/').filter(Boolean)) {
      current = current ? `${current}/${segment}` : segment;
      await this.mkcolAt(this.accountUrl(current), current);
    }
    return this.root;
  }

  async put(relative, body, options = {}) {
    const headers = { 'Content-Type': 'application/octet-stream' };
    if (options.ifMatch) headers['If-Match'] = options.ifMatch;
    if (options.ifNoneMatch) headers['If-None-Match'] = options.ifNoneMatch;
    if (options.contentLength !== undefined) headers['Content-Length'] = String(options.contentLength);
    const response = await this.request('PUT', relative, {
      body,
      headers,
      timeout: options.timeout,
      idleTimeout: options.idleTimeout,
      allowStatus: options.allowStatus,
    });
    if (!response.ok) throw responseError('PUT', this.url(relative), response.status);
    if (response.body) await response.body.cancel().catch(() => {});
    return response.status;
  }

  async putFile(relative, filePath, options = {}) {
    const stat = fs.statSync(filePath);
    if (stat.size > this.maxDownloadBytes) throw new Error('文件超过 WebDAV 传输大小限制');
    const stream = fs.createReadStream(filePath);
    // request() owns the stream once fetch starts; prevent an early fs error
    // from becoming an uncaught EventEmitter exception.
    stream.on('error', () => {});
    return this.put(relative, stream, Object.assign({}, options, { contentLength: stat.size }));
  }

  async getBuffer(relative, options = {}) {
    const response = await this.request('GET', relative, options);
    if (!response) return null;
    return this.readBuffer(response, options.maxBytes || this.maxDownloadBytes, '下载文件');
  }

  /**
   * Deletes one object below the layout root.
   *
   * Returns false when the object was already gone, so a caller that only
   * wants the file to disappear does not have to treat "not found" as an
   * error.
   */
  async deleteObject(relative) {
    // Only blobs below objects/ may be deleted. A snapshot comes from another
    // device and could name any path; a ".." segment would let it reach
    // outside the library folder.
    const clean = String(relative || '').trim();
    if (!clean.startsWith('objects/') || clean.includes('..')) {
      throw new Error('拒绝删除 objects/ 之外的路径');
    }
    const response = await this.request('DELETE', clean, { allowStatus: true });
    const status = response.status;
    if (response.body) await response.body.cancel().catch(() => {});
    if (status === 404) return false;
    if (!response.ok) throw responseError('DELETE', this.url(relative), status);
    return true;
  }

  /**
   * Deletes one entire snapshot collection `snapshots/<stamp>/`.
   *
   * Only direct children of snapshots/ whose name is a valid snapshot stamp
   * match. Traversal, extra subpaths, files inside a snapshot and everything
   * outside snapshots/ are rejected before any request is sent. Returns false
   * on 404 (already gone), true on 2xx, and throws on other failures.
   */
  async deleteSnapshotCollection(relative) {
    const raw = String(relative == null ? '' : relative).trim();
    if (
      !raw ||
      raw.startsWith('/') ||
      raw.includes('..') ||
      raw.includes('\\') ||
      raw.includes('%') ||
      raw.includes('?') ||
      raw.includes('#')
    ) {
      throw new Error('拒绝删除非快照目录路径');
    }
    const clean = raw.endsWith('/') ? raw.slice(0, -1) : raw;
    if (!/^snapshots\/\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?$/.test(clean)) {
      throw new Error('拒绝删除非快照目录路径');
    }
    const target = this.url(clean) + '/';
    const response = await this.request('DELETE', target, { allowStatus: true });
    const status = response.status;
    if (response.body) await response.body.cancel().catch(() => {});
    if (status === 404) return false;
    if (!response.ok) throw responseError('DELETE', target, status);
    return true;
  }

  async getJSONResource(relative) {
    const response = await this.request('GET', relative, { allow404: true });
    if (!response) return { value: null, etag: '', status: 404 };
    const buffer = await this.readBuffer(response, MAX_JSON_BYTES, 'JSON 响应');
    let value;
    try {
      value = JSON.parse(buffer.toString('utf8'));
    } catch (error) {
      throw new Error(`云端 ${relative} 不是有效 JSON：${error.message}`);
    }
    return { value, etag: response.headers.get('etag') || '', status: response.status };
  }

  async getJSON(relative) {
    const resource = await this.getJSONResource(relative);
    return resource.value;
  }

  /** Stream a download to a unique temporary path; the caller verifies and renames it. */
  async downloadToFile(relative, target, options = {}) {
    const response = await this.request('GET', relative);
    if (!response) return null;
    const limit = options.maxBytes || this.maxDownloadBytes;
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > limit) {
      await response.body.cancel().catch(() => {});
      throw new Error('下载文件超过大小限制');
    }
    const source = Readable.fromWeb(response.body);
    const output = fs.createWriteStream(target, { flags: 'wx' });
    let size = 0;
    const hash = options.sha256 === false ? null : crypto.createHash('sha256');
    const meter = new Transform({
      transform(chunk, encoding, callback) {
        size += chunk.length;
        if (size > limit) {
          callback(new Error('下载文件超过大小限制'));
          return;
        }
        if (hash) hash.update(chunk);
        callback(null, chunk);
      },
    });
    try {
      await pipeline(source, meter, output);
      if (options.expectedSize !== undefined && options.expectedSize !== null && size !== Number(options.expectedSize)) {
        throw new Error(`下载大小不符：预期 ${options.expectedSize} 字节，实际 ${size} 字节`);
      }
      if (options.expectedSha256) {
        const actual = hash.digest('hex');
        if (actual.toLowerCase() !== String(options.expectedSha256).toLowerCase()) {
          throw new Error('下载文件 SHA-256 校验失败');
        }
        return { size, sha256: actual.toLowerCase() };
      }
      return { size, sha256: hash ? hash.digest('hex') : '' };
    } catch (error) {
      output.destroy();
      fs.rmSync(target, { force: true });
      if (error && error.message === 'BODY_TIMEOUT') throw new Error('下载过程中连接停滞，已中止');
      throw error;
    }
  }

  async list(relative) {
    return this.propfind(relative, '1');
  }

  /** Credentials + layout check behind the dialog's 测试连接 button. */
  async verify() {
    const root = await this.ensureLayout();
    const items = await this.propfind('', '0');
    return { root, items: items.length };
  }
}

function parsePropfind(xml) {
  const out = [];
  const responseRe = /<(?:d:|D:|[a-zA-Z]+:)?response\b[\s\S]*?<\/(?:d:|D:|[a-zA-Z]+:)?response>/g;
  const blocks = xml.match(responseRe) || [];
  for (const block of blocks) {
    const href = /<(?:d:|D:)?href>([\s\S]*?)<\/(?:d:|D:)?href>/i.exec(block);
    if (!href) continue;
    const isCollection = /<(?:d:|D:)?collection\s*\/?>/.test(block);
    const length = /<(?:d:|D:)?getcontentlength>(\d+)</i.exec(block);
    out.push({
      href: decodeURIComponent(href[1].trim()),
      isCollection,
      size: length ? Number(length[1]) : 0,
    });
  }
  return out;
}

module.exports = {
  WebDAVClient,
  LAYOUTS,
  normalizeServer,
  validateServer,
  assertNoDowngrade,
  parsePropfind,
  isPreconditionFailed,
  PROPFIND_BODY,
};

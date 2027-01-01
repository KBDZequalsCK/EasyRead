import { OVERSIZED_UPLOAD_BYTES } from '../model/ImportPlan';

/**
 * The scheme, host and port a URL points at. Two URLs share an origin when
 * all three parts are equal, which is exactly what a WebDAV request may
 * follow without moving the account credentials to another party.
 */
export class UrlOrigin {
  scheme: string = '';
  host: string = '';
  port: number = 0;
  valid: boolean = false;
}

/** The outcome of a redirect check. `allowed` is true only for a safe hop. */
export class RedirectDecision {
  allowed: boolean = false;
  targetUrl: string = '';
  reason: string = '';
  error: string = '';
}

/** How many redirects one request may follow before it is called abusive. */
export const MAX_REDIRECT_HOPS: number = 5;

/**
 * Uploads larger than this are read into memory in one piece, because
 * NetworkKit has no "send this file" option for a request body. The limit is
 * a warning threshold, not a hard failure: the transfer may still work.
 */
const DEFAULT_PORTS: Map<string, number> = new Map<string, number>([
  ['http', 80], ['https', 443]
]);

/**
 * Splits a URL into its origin. Anything that is not an absolute http(s)
 * URL is reported as invalid so a caller can refuse it instead of guessing.
 */
export function parseUrlOrigin(url: string): UrlOrigin {
  const origin = new UrlOrigin();
  const trimmed = url.trim();
  const match = trimmed.match(/^([A-Za-z][A-Za-z0-9+.\-]*):\/\/([^/?#]*)([/?#].*)?$/);
  if (match === null) {
    return origin;
  }
  origin.scheme = match[1].toLowerCase();
  let authority = match[2];
  const at = authority.lastIndexOf('@');
  if (at >= 0) {
    authority = authority.substring(at + 1);
  }
  let host = authority;
  let port = 0;
  if (authority.startsWith('[')) {
    const end = authority.indexOf(']');
    if (end < 0) {
      return origin;
    }
    host = authority.substring(0, end + 1);
    const rest = authority.substring(end + 1);
    if (rest.startsWith(':')) {
      port = parseInt(rest.substring(1), 10);
    }
  } else {
    const colon = authority.lastIndexOf(':');
    if (colon >= 0) {
      host = authority.substring(0, colon);
      port = parseInt(authority.substring(colon + 1), 10);
    } else {
      host = authority;
    }
  }
  if (host.length === 0 || isNaN(port)) {
    return origin;
  }
  origin.host = host.toLowerCase();
  if (port === 0) {
    const fallback = DEFAULT_PORTS.get(origin.scheme);
    origin.port = fallback !== undefined ? fallback : 0;
  } else {
    origin.port = port;
  }
  origin.valid = origin.scheme.length > 0 && origin.host.length > 0;
  return origin;
}

/** Removes "." and ".." segments from a path. */
function normalizePathSegments(path: string): string {
  const segments = path.split('/');
  const result: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (segment.length === 0 || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (result.length > 0) {
        result.pop();
      }
      continue;
    }
    result.push(segment);
  }
  const trailing = path.endsWith('/') || path.endsWith('/.') || path.endsWith('/..');
  let normalized = '/' + result.join('/');
  if (trailing && normalized.length > 1) {
    normalized += '/';
  }
  return normalized;
}

/** The host of an origin, with the port when it is not the default one. */
function authorityOf(origin: UrlOrigin): string {
  const fallback = DEFAULT_PORTS.get(origin.scheme);
  if (fallback !== undefined && fallback === origin.port) {
    return origin.host;
  }
  return origin.host + ':' + origin.port;
}

/**
 * Resolves a Location header against the URL that produced it. Servers send
 * absolute URLs, root-relative paths or plain relative paths; all three have
 * to end up as one absolute URL before the origin can be compared.
 */
export function resolveRedirectUrl(baseUrl: string, location: string): string {
  const trimmed = location.trim();
  if (trimmed.length === 0) {
    return '';
  }
  if (trimmed.indexOf('://') >= 0) {
    return trimmed;
  }
  const base = baseUrl.trim();
  const origin = parseUrlOrigin(base);
  if (!origin.valid) {
    return '';
  }
  const authority = authorityOf(origin);
  if (trimmed.startsWith('//')) {
    return origin.scheme + ':' + trimmed;
  }
  if (trimmed.startsWith('/')) {
    return origin.scheme + '://' + authority + normalizePathSegments(trimmed);
  }
  const cut = base.indexOf('://');
  const afterScheme = cut >= 0 ? base.substring(cut + 3) : base;
  const slash = afterScheme.indexOf('/');
  const path = slash >= 0 ? afterScheme.substring(slash) : '/';
  const lastSlash = path.lastIndexOf('/');
  const directory = lastSlash >= 0 ? path.substring(0, lastSlash + 1) : '/';
  return origin.scheme + '://' + authority + normalizePathSegments(directory + trimmed);
}

/** Whether a status code asks the client to fetch a different URL. */
export function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

/**
 * Decides whether a redirect may be followed.
 *
 * Only a hop that keeps the very same origin is allowed, and a hop that
 * downgrades an https request to plain http is refused even when the host
 * stays the same. A cross-origin hop would hand the Basic authentication
 * header to a host the user never typed, so it is refused with a readable
 * error instead of being followed silently.
 */
export function evaluateRedirect(baseUrl: string, location: string): RedirectDecision {
  const decision = new RedirectDecision();
  const trimmed = location.trim();
  if (trimmed.length === 0) {
    decision.reason = 'missing-location';
    decision.error = '服务器返回了重定向，但没有 Location 头，已中止以免泄露账号密码';
    return decision;
  }
  const base = parseUrlOrigin(baseUrl);
  if (!base.valid) {
    decision.reason = 'invalid-url';
    decision.error = '请求地址无效，无法校验重定向目标';
    return decision;
  }
  const target = resolveRedirectUrl(baseUrl, trimmed);
  const targetOrigin = parseUrlOrigin(target);
  if (!targetOrigin.valid) {
    decision.reason = 'invalid-url';
    decision.error = '服务器返回的重定向地址无效，已中止';
    return decision;
  }
  if (base.scheme === 'https' && targetOrigin.scheme !== 'https') {
    decision.reason = 'downgrade';
    decision.error = '服务器尝试从 HTTPS 降级到 ' + targetOrigin.scheme.toUpperCase() + '，已拒绝';
    return decision;
  }
  if (targetOrigin.scheme !== base.scheme || targetOrigin.host !== base.host ||
    targetOrigin.port !== base.port) {
    decision.reason = 'cross-origin';
    decision.error = '服务器尝试重定向到其它主机（' + targetOrigin.host + '），已拒绝';
    return decision;
  }
  decision.allowed = true;
  decision.reason = 'ok';
  decision.targetUrl = target;
  return decision;
}

/**
 * A readable warning for a book that is too large to be uploaded safely.
 * Returns an empty string when the size is fine.
 */
export function uploadSizeNotice(sizeBytes: number): string {
  if (!isFinite(sizeBytes) || sizeBytes <= OVERSIZED_UPLOAD_BYTES) {
    return '';
  }
  const megabytes = Math.round(sizeBytes / (1024 * 1024));
  return '该书体积约 ' + megabytes + 'MB，超过 ' +
    Math.round(OVERSIZED_UPLOAD_BYTES / (1024 * 1024)) + 'MB；' +
    'HarmonyOS 的网络接口只能整本读入内存后上传，同步可能失败或占用大量内存';
}

export class HttpMethodPlan {
  method: string = 'GET';
  customMethod: string = '';
  useCustomMethod: boolean = false;
}

export class HttpTimeoutPlan {
  connectTimeout: number = 20000;
  readTimeout: number = 60000;
  maxLimit: number = 0;
}

const STANDARD_METHODS: string[] = [
  'OPTIONS', 'GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'TRACE', 'CONNECT'
];

/**
 * customMethod exists only from API 23. On newer devices `method` stays a valid
 * RequestMethod enum value (POST also enables body handling in NetworkKit) and
 * customMethod overrides the wire verb. Older devices receive only `method`.
 */
export function buildHttpMethodOptions(method: string, apiVersion: number): HttpMethodPlan {
  const upper = method.trim().toUpperCase();
  const plan = new HttpMethodPlan();
  if (STANDARD_METHODS.indexOf(upper) >= 0) {
    plan.method = upper;
    return plan;
  }
  if (apiVersion >= 23) {
    plan.method = 'POST';
    plan.customMethod = upper;
    plan.useCustomMethod = true;
  } else {
    plan.method = upper;
  }
  return plan;
}

export function buildHttpTimeoutPlan(timeoutMs: number, fileTransfer: boolean): HttpTimeoutPlan {
  const plan = new HttpTimeoutPlan();
  if (timeoutMs > 0) {
    const bounded = Math.max(1000, Math.floor(timeoutMs));
    plan.readTimeout = bounded;
    plan.connectTimeout = Math.min(20000, bounded);
  } else {
    plan.connectTimeout = 20000;
    plan.readTimeout = fileTransfer ? 180000 : 60000;
  }
  // Streaming downloads write straight to .part; text/PROPFIND bodies stay bounded.
  plan.maxLimit = fileTransfer ? 0 : 32 * 1024 * 1024;
  return plan;
}

export function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
    return bytes.buffer as ArrayBuffer;
  }
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/** Reads one header of an already normalized header map. */
export function headerValue(headers: Record<string, string>, name: string): string {
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] === name) {
      return headers[keys[i]];
    }
  }
  return '';
}

export function normalizeResponseHeaders(raw: Object | null | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (raw === null || raw === undefined) {
    return result;
  }
  let source: Object = raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw as string) as Object | null;
      if (parsed === null || parsed === undefined) {
        return result;
      }
      source = parsed;
    } catch (error) {
      return result;
    }
  }
  const record = source as Record<string, Object>;
  const keys = Object.keys(record);
  for (let i = 0; i < keys.length; i++) {
    const value = record[keys[i]];
    if (value === undefined || value === null) {
      continue;
    }
    const lower = keys[i].toLowerCase();
    if (typeof value === 'string') {
      result[lower] = value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      result[lower] = String(value);
    } else if (Array.isArray(value)) {
      const items = value as Object[];
      const parts: string[] = [];
      for (let j = 0; j < items.length; j++) {
        parts.push(String(items[j]));
      }
      result[lower] = parts.join(', ');
    }
  }
  return result;
}

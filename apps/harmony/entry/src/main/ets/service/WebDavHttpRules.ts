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

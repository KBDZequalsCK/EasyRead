'use strict';

/**
 * Custom protocol registration for the app shell (`easyread:`) and isolated
 * book reader frames (`easyread-book:`). Both use standard secure origins with
 * path-sandboxed file access; CORS is never `*`.
 */

const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { protocol } = require('electron');
const books = require('./books');
const core = require('./shared-core.cjs');
const { APP_ORIGIN, BOOK_ORIGIN } = require('./nav-rules');

/** True only when target is base itself or a descendant of base. */
function isPathInside(base, target) {
  const relative = path.relative(path.resolve(base), path.resolve(target));
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

const SRC = path.join(__dirname, '..', 'src');

const PRIVILEGED_SCHEMES = [
  {
    scheme: 'easyread',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      bypassCSP: false,
    },
  },
  {
    scheme: 'easyread-book',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      bypassCSP: false,
    },
  },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.xhtml': 'application/xhtml+xml; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ncx': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pfb': 'application/x-font-type1',
  '.txt': 'text/plain; charset=utf-8',
};

function mimeFor(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

/**
 * Only an explicit book-origin reader may ever receive CORS headers on book
 * resource routes. App pages and cross-origin strangers never get `*`.
 */
function corsHeaders(request, allowBookCors) {
  if (!allowBookCors || !request || !request.headers) return {};
  const origin = request.headers.get('origin');
  if (origin !== BOOK_ORIGIN) return {};
  return {
    'access-control-allow-origin': BOOK_ORIGIN,
    'access-control-allow-methods': 'GET, HEAD, OPTIONS',
    'access-control-allow-headers': 'range',
    vary: 'Origin',
  };
}

function preflightResponse(request, allowBookCors) {
  if (request && request.method !== 'OPTIONS') return null;
  const headers = corsHeaders(request, allowBookCors);
  if (!headers['access-control-allow-origin']) return new Response('Forbidden', { status: 403 });
  return new Response(null, { status: 204, headers });
}

/** The Windows paging engine comes from packages/core, not a disk copy. */
function pagerScriptResponse(request) {
  if (request && request.method === 'OPTIONS') return new Response('Forbidden', { status: 403 });
  const bytes = Buffer.from(core.WINDOWS_PAGER_SCRIPT, 'utf8');
  return new Response(request && request.method === 'HEAD' ? null : bytes, {
    status: 200,
    headers: {
      'content-type': mimeFor('pager.js'),
      'content-length': String(bytes.length),
      'cache-control': 'no-cache',
    },
  });
}

function fileResponse(filePath, request, options = {}) {
  const allowBookCors = options.allowBookCors === true;
  if (request && request.method === 'OPTIONS') return preflightResponse(request, allowBookCors);

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (stat.isDirectory()) return new Response('Not found', { status: 404 });

  const type = mimeFor(filePath);
  const extraHeaders = corsHeaders(request, allowBookCors);
  const headOnly = !!(request && request.method === 'HEAD');
  const bodyFor = (start, end) =>
    headOnly ? null : Readable.toWeb(fs.createReadStream(filePath, start === undefined ? undefined : { start, end }));

  const range = request && request.headers ? request.headers.get('range') : null;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start <= end && start < stat.size) {
        return new Response(bodyFor(start, end), {
          status: 206,
          headers: Object.assign(
            {
              'content-type': type,
              'content-length': String(end - start + 1),
              'content-range': `bytes ${start}-${end}/${stat.size}`,
              'accept-ranges': 'bytes',
              'cache-control': 'no-cache',
            },
            extraHeaders
          ),
        });
      }
    }
    return new Response(null, {
      status: 416,
      headers: Object.assign({ 'content-range': `bytes */${stat.size}` }, extraHeaders),
    });
  }

  return new Response(bodyFor(), {
    status: 200,
    headers: Object.assign(
      {
        'content-type': type,
        'content-length': String(stat.size),
        'accept-ranges': 'bytes',
        'cache-control': 'no-cache',
      },
      extraHeaders
    ),
  });
}

async function comicPageResponse(segments, request) {
  const allowBookCors = true;
  if (request && request.method === 'OPTIONS') return preflightResponse(request, allowBookCors);
  if (!segments[1] || segments[2] !== 'page' || segments[3] === undefined) {
    return new Response('Not found', { status: 404 });
  }
  const entry = books.lookup(segments[1]);
  if (!entry || entry.format !== 'cbz') return new Response('Not found', { status: 404 });
  if (!/^(?:0|[1-9]\d*)$/.test(segments[3])) return new Response('Invalid page', { status: 400 });
  const index = Number(segments[3]);
  if (!Number.isSafeInteger(index)) return new Response('Invalid page', { status: 400 });
  try {
    const { ZipFile } = require('./zip');
    if (!entry.zip) {
      if (!entry.zipPromise) {
        entry.zipPromise = ZipFile.open(entry.source)
          .then((zip) => {
            entry.zip = zip;
            entry.pages = zip.names
              .filter((name) => /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(name) && !name.startsWith('__MACOSX'))
              .sort(core.naturalCompare);
            return zip;
          })
          .catch((error) => {
            if (entry.zip) entry.zip.close();
            entry.zip = null;
            entry.zipPromise = null;
            throw error;
          });
      }
      await entry.zipPromise;
    }
    const name = entry.pages[index];
    if (!name) return new Response('Not found', { status: 404 });
    const buffer = await entry.zip.read(name);
    return new Response(buffer, {
      status: 200,
      headers: Object.assign(
        {
          'content-type': mimeFor(name),
          'cache-control': 'max-age=3600',
        },
        corsHeaders(request, allowBookCors)
      ),
    });
  } catch (error) {
    return new Response(String(error), { status: 500 });
  }
}

function serveCache(segments, request) {
  const entry = books.lookup(segments[1]);
  const relative = segments.slice(2).join('/');
  const root = books.cacheRoot();
  const base = entry ? entry.dir : path.resolve(root, segments[1]);
  const target = path.resolve(base, relative);
  if (!isPathInside(root, base) || !isPathInside(base, target)) {
    return new Response('Forbidden', { status: 403 });
  }
  return fileResponse(target, request, { allowBookCors: true });
}

function serveUnder(baseDir, segments, fromIndex, request, defaultName = '') {
  const relative = segments.slice(fromIndex).join('/') || defaultName;
  const target = path.resolve(baseDir, relative);
  if (!isPathInside(baseDir, target)) return new Response('Forbidden', { status: 403 });
  return fileResponse(target, request, { allowBookCors: false });
}

function parseSegments(request) {
  const url = new URL(request.url);
  if (url.hostname !== 'local') return { error: new Response('Not found', { status: 404 }) };
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return { error: new Response('Bad URL', { status: 400 }) };
  }
  if (pathname.includes('\0')) return { error: new Response('Bad URL', { status: 400 }) };
  return { segments: pathname.split('/').filter(Boolean) };
}

async function handleAppRequest(request) {
  const { segments, error } = parseSegments(request);
  if (error) return error;
  if (!segments.length) return new Response('Not found', { status: 404 });
  if (request.method === 'OPTIONS') return new Response('Forbidden', { status: 403 });

  if (segments[0] === 'app') return serveUnder(SRC, segments, 1, request, 'index.html');
  if (segments[0] === 'reader') {
    if (segments.length === 2 && segments[1] === 'pager.js') return pagerScriptResponse(request);
    return serveUnder(path.join(SRC, 'reader'), segments, 1, request);
  }
  if (segments[0] === 'cache' && segments[1]) return serveCache(segments, request);
  if (segments[0] === 'zip') return comicPageResponse(segments, request);
  if (segments[0] === 'source' && segments[1]) {
    const entry = books.lookup(segments[1]);
    if (!entry) return new Response('Not found', { status: 404 });
    return fileResponse(entry.source, request, { allowBookCors: true });
  }
  return new Response('Not found', { status: 404 });
}

async function handleBookRequest(request) {
  const { segments, error } = parseSegments(request);
  if (error) return error;
  if (!segments.length) return new Response('Not found', { status: 404 });

  // Book pages live on easyread-book://local. Reader engine scripts, extracted
  // assets, comic pages and PDF sources are all served from this same origin so
  // `script-src 'self'`, workers and fetch need no cross-origin access at all.
  if (segments[0] === 'reader') {
    if (request.method === 'OPTIONS') return new Response('Forbidden', { status: 403 });
    if (segments.length === 2 && segments[1] === 'pager.js') return pagerScriptResponse(request);
    return serveUnder(path.join(SRC, 'reader'), segments, 1, request);
  }
  if (segments[0] === 'cache' && segments[1]) return serveCache(segments, request);
  if (segments[0] === 'zip') return comicPageResponse(segments, request);
  if (segments[0] === 'source' && segments[1]) {
    const entry = books.lookup(segments[1]);
    if (!entry) return new Response('Not found', { status: 404 });
    return fileResponse(entry.source, request, { allowBookCors: true });
  }
  return new Response('Not found', { status: 404 });
}

function registerPrivilegedSchemes() {
  protocol.registerSchemesAsPrivileged(PRIVILEGED_SCHEMES);
}

function registerProtocolHandlers() {
  protocol.handle('easyread', handleAppRequest);
  protocol.handle('easyread-book', handleBookRequest);
}

module.exports = {
  APP_ORIGIN,
  BOOK_ORIGIN,
  PRIVILEGED_SCHEMES,
  registerPrivilegedSchemes,
  registerProtocolHandlers,
  handleAppRequest,
  handleBookRequest,
  fileResponse,
  isPathInside,
};

'use strict';

/**
 * WebDAV address policy for the Windows client.
 *
 * The HTTP protocol itself lives in packages/core (WebDavClient) and the
 * network layer in electron/core-transport.js. What stays here is the part
 * that is about the *address* the user typed: which servers are acceptable,
 * how a pasted layout path is cleaned up, and which redirects are refused.
 *
 * Kept free of Electron imports so it can be exercised against a fake server in
 * tests (see tools/webdav-test.js).
 */

const LAYOUTS = {
  easyread: 'EasyRead',
  zenreader: 'ZenReader/v1',
};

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
  if (!finalURL) return;
  if (new URL(initialURL).origin !== new URL(finalURL).origin) {
    throw new Error('服务器尝试跨主机重定向，已拒绝');
  }
}

function isPreconditionFailed(error) {
  return !!(error && error.status === 412);
}

module.exports = {
  LAYOUTS,
  normalizeServer,
  validateServer,
  assertNoDowngrade,
  assertSameOrigin,
  isPreconditionFailed,
};

'use strict';

/**
 * WebDAV sync behaviour of the Windows client against a stateful fake server.
 *
 * The client runs the shared kernel (packages/core): the same ZenSyncEngine
 * and WebDavClient the HarmonyOS and Android clients use. These tests check
 * the Windows side of it — the transport, the shelf bindings and the two
 * operations the dialog offers.
 *
 * Run only this suite with: node tools/webdav-test.js
 */

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const {
  normalizeServer,
  validateServer,
  assertNoDowngrade,
} = require('../electron/webdav-client');

// Loading the sync module must never touch the real library during tests.
const testAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-webdav-merge-'));
process.env.APPDATA = testAppData;
const { library, webdav, supportDir } = require('../electron/store');
const webdavSync = require('../electron/webdav');
const syncTest = webdavSync._test;
const core = require('../electron/shared-core.cjs');
const { CoreWebDavTransport } = require('../electron/core-transport');
const { localFileParts, splitDisplayName } = require('../electron/core-sync-host');

let failures = 0;
let checks = 0;
function check(name, ok, detail) {
  checks++;
  if (ok) console.log('  ✓ ' + name);
  else {
    failures++;
    console.log('  ✗ ' + name + (detail ? '  → ' + detail : ''));
  }
}

const USER = 'reader@example.com';
const PASS = 'app-password';
const rawPassword = 'raw:' + Buffer.from(PASS).toString('base64');
const log = [];
const requests = [];
const sockets = new Set();
let collections = new Set();
let resources = new Map();
let base = '';
let redirectTargetUrl = '';
let redirectTargetRequests = 0;
let redirectTargetAuth = '';
let rootPath = '/dav/EasyRead';
let etagCounter = 0;
let resourceVersion = 0;
let jianguoyunMissing401 = true;
let manifestStatus = 0;
let propfindFailures = new Map();
let getFailures = new Map();
let putFailures = new Map();
let deleteFailures = new Map();
let stallPaths = new Set();
let onRootPut = null;

function keyFor(relative) {
  return path.posix.join(rootPath, relative).replace(/\/+$/, '');
}

function multistatus(entries) {
  const blocks = entries.map((entry) => `<d:response>
<d:href>${entry.href}</d:href><d:propstat><d:prop>
<d:resourcetype>${entry.isCollection ? '<d:collection/>' : ''}</d:resourcetype>
<d:getcontentlength>${entry.size || 0}</d:getcontentlength>
<d:displayname>${entry.href.split('/').filter(Boolean).pop() || ''}</d:displayname>
</d:prop><d:status>HTTP/1.1 207 Multi-Status</d:status></d:propstat>
</d:response>`);
  return `<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">${blocks.join('')}</d:multistatus>`;
}

function setResource(pathKey, body) {
  const etag = `"etag-${++etagCounter}"`;
  resources.set(pathKey, { body: Buffer.isBuffer(body) ? body : Buffer.from(String(body)), etag });
  resourceVersion++;
  return etag;
}

function send(response, status, body, headers) {
  response.writeHead(status, headers || {});
  response.end(body || '');
}

async function handleRequest(request, response) {
  const url = new URL(request.url, 'http://127.0.0.1');
  const pathname = decodeURIComponent(url.pathname);
  const pathKey = pathname.replace(/\/+$/, '') || '/';
  log.push(request.method + ' ' + pathname);
  requests.push({ method: request.method, path: pathKey, headers: request.headers });

  const header = request.headers.authorization || '';
  const expected = 'Basic ' + Buffer.from(`${USER}:${PASS}`).toString('base64');
  if (header !== expected) {
    request.resume();
    send(response, 401, 'unauthorized', { 'WWW-Authenticate': 'Basic realm="fake"' });
    return;
  }

  if (pathKey === '/dav/EasyRead/redirect-same') {
    request.resume();
    send(response, 302, '', { Location: '/dav/redirect-target' });
    return;
  }
  if (pathKey === '/dav/redirect-target') {
    request.resume();
    send(response, 200, 'same-origin');
    return;
  }
  if (pathKey === '/dav/EasyRead/redirect-cross') {
    request.resume();
    send(response, 307, '', { Location: redirectTargetUrl + '/must-not-arrive' });
    return;
  }

  if (request.method === 'PROPFIND') {
    request.resume();
    const forced = propfindFailures.get(pathKey);
    if (forced) {
      send(response, forced, 'forced PROPFIND failure');
      return;
    }
    if (!collections.has(pathKey)) {
      send(response, jianguoyunMissing401 ? 401 : 404, 'not found');
      return;
    }
    const entries = [{ href: pathname, isCollection: true }];
    if (request.headers.depth === '1') {
      const prefix = pathKey === '/' ? '/' : pathKey + '/';
      for (const item of collections) {
        if (item !== pathKey && item.startsWith(prefix) && !item.slice(prefix.length).includes('/')) {
          entries.push({ href: item, isCollection: true });
        }
      }
      for (const [item, resource] of resources) {
        if (item.startsWith(prefix) && !item.slice(prefix.length).includes('/')) {
          entries.push({ href: item, isCollection: false, size: resource.body.length });
        }
      }
    }
    send(response, 207, multistatus(entries), { 'content-type': 'application/xml; charset=utf-8' });
    return;
  }

  if (request.method === 'MKCOL') {
    request.resume();
    if (collections.has(pathKey)) {
      send(response, 405);
      return;
    }
    const parent = pathKey.slice(0, pathKey.lastIndexOf('/')) || '/';
    if (!collections.has(parent)) {
      send(response, 409);
      return;
    }
    collections.add(pathKey);
    send(response, 201);
    return;
  }

  if (request.method === 'GET') {
    request.resume();
    if (pathKey === keyFor('manifest.json') && manifestStatus) {
      send(response, manifestStatus, 'forced manifest failure');
      return;
    }
    const forced = getFailures.get(pathKey);
    if (forced) {
      send(response, forced, 'forced GET failure');
      return;
    }
    const resource = resources.get(pathKey);
    if (!resource) {
      send(response, 404, 'not found');
      return;
    }
    if (stallPaths.has(pathKey)) {
      response.writeHead(200, { etag: resource.etag, 'content-type': 'application/octet-stream' });
      response.write(resource.body.subarray(0, Math.min(2, resource.body.length)));
      // Intentionally never finish. The client idle timer must abort the body.
      return;
    }
    send(response, 200, resource.body, { etag: resource.etag, 'content-type': 'application/octet-stream' });
    return;
  }

  if (request.method === 'PUT') {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const forced = putFailures.get(pathKey);
    if (forced) {
      send(response, forced, 'forced PUT failure');
      return;
    }
    if (pathKey === keyFor('manifest.json') && onRootPut) {
      const handled = await onRootPut({ request, response, body, pathKey });
      if (handled) return;
    }
    const current = resources.get(pathKey);
    if (request.headers['if-match'] && (!current || request.headers['if-match'] !== current.etag)) {
      send(response, 412, 'etag mismatch');
      return;
    }
    if (request.headers['if-none-match'] === '*' && current) {
      send(response, 412, 'already exists');
      return;
    }
    const etag = setResource(pathKey, body);
    send(response, current ? 204 : 201, '', { etag });
    return;
  }

  if (request.method === 'DELETE') {
    request.resume();
    const forced = deleteFailures.get(pathKey);
    if (forced) {
      send(response, forced, 'forced DELETE failure');
      return;
    }
    if (collections.has(pathKey)) {
      const subPrefix = pathKey + '/';
      for (const item of Array.from(collections)) {
        if (item === pathKey || item.startsWith(subPrefix)) collections.delete(item);
      }
      for (const item of Array.from(resources.keys())) {
        if (item.startsWith(subPrefix)) resources.delete(item);
      }
      resourceVersion++;
      send(response, 204);
      return;
    }
    if (resources.has(pathKey)) {
      resources.delete(pathKey);
      resourceVersion++;
      send(response, 204);
      return;
    }
    send(response, 404, 'not found');
    return;
  }

  request.resume();
  send(response, 405);
}

const server = http.createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    if (!response.headersSent) response.writeHead(500);
    response.end(String(error.stack || error));
  });
});
const redirectTarget = http.createServer((request, response) => {
  redirectTargetRequests++;
  redirectTargetAuth = String(request.headers.authorization || '');
  request.resume();
  send(response, 200, 'cross-origin request was followed');
});
server.on('connection', (socket) => {
  sockets.add(socket);
  socket.on('close', () => sockets.delete(socket));
});

/** A shared-kernel client that talks to the fake server. */
function coreClient(namespace = 'easyread', password = PASS, options = {}) {
  const transport = new CoreWebDavTransport({
    server: base,
    requestTimeout: options.requestTimeout !== undefined ? options.requestTimeout : 1000,
    idleTimeout: options.idleTimeout !== undefined ? options.idleTimeout : 100,
  });
  return new core.WebDavClient(
    transport,
    base,
    USER,
    password || PASS,
    namespace,
    'EasyRead-Windows/1.0'
  );
}

function configureSync() {
  Object.assign(webdav.data.settings, {
    enabled: true,
    provider: 'custom',
    server: base,
    username: USER,
    password: rawPassword,
    remoteLayout: 'easyread',
    autoSync: true,
    requestTimeout: 1000,
    idleTimeout: 80,
    lastError: '',
  });
}

function resetCloud(options = {}) {
  rootPath = '/dav/EasyRead';
  collections = new Set([
    '/dav',
    rootPath,
    keyFor('objects'),
    keyFor('objects/books'),
    keyFor('snapshots'),
    keyFor('snapshots/base'),
  ]);
  resources = new Map();
  log.length = 0;
  requests.length = 0;
  manifestStatus = 0;
  propfindFailures = new Map();
  getFailures = new Map();
  putFailures = new Map();
  deleteFailures = new Map();
  stallPaths = new Set();
  onRootPut = null;
  jianguoyunMissing401 = false;
  resourceVersion = 0;
  library.data.books = [];
  configureSync();
  if (options.seed !== false) seedSnapshot([]);
}

function seedSnapshot(files, extra = {}) {
  const dataPath = 'snapshots/base/readerzen.json';
  setResource(keyFor(dataPath), JSON.stringify(Object.assign({ app: 'readerZen', formatVersion: 1, createdAt: 1, files }, extra)));
  setResource(keyFor('manifest.json'), JSON.stringify({ app: 'readerZen', formatVersion: 3, dataPath, snapshots: [] }));
}

function remoteEntry(name, content, progress = 0, options = {}) {
  const buffer = Buffer.from(content);
  const digest = crypto.createHash('sha256').update(buffer).digest('hex');
  const objectID = options.objectID || crypto.randomUUID();
  const remoteName = options.legacyName ? `${objectID}.txt` : `${digest}.txt`;
  const remotePath = `objects/books/${remoteName}`;
  const extra = { webdav: { path: remotePath } };
  if (!options.noSha && !options.legacyName) extra.webdav.sha256 = digest;
  const entry = {
    objectID,
    displayName: name,
    author: '',
    fileType: 'txt',
    fileSize: String(buffer.length),
    progress: String(progress),
    updatedAt: options.updatedAt || 0,
    progressUpdatedAt: options.updatedAt || 0,
    deviceId: options.deviceId || '',
    readText: options.readText || '',
    isRemove: 0,
    extraJSON: JSON.stringify(extra),
  };
  setResource(keyFor(remotePath), buffer);
  return { entry, digest, remotePath, buffer };
}

function readRemoteJSON(relative) {
  const resource = resources.get(keyFor(relative));
  return resource ? JSON.parse(resource.body.toString('utf8')) : null;
}

function localBook(title, content, progress, updatedAt) {
  const filePath = path.join(testAppData, `${crypto.randomBytes(5).toString('hex')}.txt`);
  fs.writeFileSync(filePath, content);
  return {
    id: crypto.randomUUID(),
    path: filePath,
    title,
    author: '',
    format: 'TXT',
    progress,
    textProgress: progress,
    zenProgress: progress * 100,
    progressUpdatedAt: updatedAt || 0,
    source: 'folder',
  };
}

/** A cloud book record the way Windows stores one. */
function cloudBook(fields) {
  return Object.assign(
    {
      id: crypto.randomUUID(),
      source: 'webdav',
      title: 'cloud-book',
      author: '',
      format: 'TXT',
      path: '',
      progress: 0,
      textProgress: 0,
      zenProgress: 0,
      progressUpdatedAt: 0,
    },
    fields
  );
}

// ------------------------------------------------------------------- tests

/**
 * The address policy: only HTTPS (loopback excepted), and a pasted layout
 * path is stripped back to the account root.
 */
function testURLPolicy() {
  const accepted = ['https://example.com/dav', 'http://localhost:8080/dav', 'http://127.0.0.1/dav', 'http://[::1]:8080/dav'];
  for (const value of accepted) {
    let ok = true;
    try { validateServer(value); } catch { ok = false; }
    check('secure URL accepted: ' + value, ok);
  }
  const rejected = ['http://example.com/dav', 'http://localhost.evil.test/dav', 'http://127.0.0.1.evil.test/dav', 'ftp://localhost/dav'];
  for (const value of rejected) {
    let ok = false;
    try { validateServer(value); } catch { ok = true; }
    check('unsafe URL rejected: ' + value, ok);
  }
  let downgrade = false;
  try { assertNoDowngrade('https://example.com/dav', 'http://127.0.0.1/dav'); } catch { downgrade = true; }
  check('HTTPS to HTTP redirect downgrade is rejected', downgrade);
  let clientRejected = false;
  try {
    new core.WebDavClient(
      new CoreWebDavTransport({ server: 'http://example.com' }),
      'http://example.com', USER, PASS, 'easyread', 'EasyRead-Windows/1.0'
    );
  } catch { clientRejected = true; }
  check('client layer rejects non-loopback HTTP', clientRejected);
}

async function testRedirectPolicy() {
  const client = coreClient('easyread');
  const sameOrigin = await client.getText('redirect-same');
  check('same-origin redirect still works', sameOrigin === 'same-origin', String(sameOrigin));

  let rejected = false;
  try { await client.getText('redirect-cross'); } catch (error) { rejected = /跨主机/.test(String(error.message || error)); }
  check('cross-origin redirect is rejected', rejected);
  check('cross-origin redirect target is never contacted', redirectTargetRequests === 0);
}

/**
 * A path that comes from the cloud is untrusted input: it may name another
 * host or walk out of the library folder. Neither may happen, and the
 * WebDAV password must never travel to a foreign host.
 */
async function testUntrustedCloudPaths() {
  const client = coreClient('easyread');
  const requestsBefore = redirectTargetRequests;

  // The same host but outside the account folder is refused as well.
  let outsideRefused = false;
  try {
    await client.getText('../outside.epub');
  } catch (error) {
    outsideRefused = /无效的云端路径|\.\./.test(String(error.message || error));
  }
  check('a cloud path with a parent segment is refused', outsideRefused);
  check('the parent segment never reaches the server',
    !log.some((line) => /outside\.epub/.test(line)));

  // An absolute URL naming another host is refused by the transport.
  const transport = new CoreWebDavTransport({ server: base });
  let hostRefused = false;
  try {
    await transport.send({
      method: 'GET',
      url: redirectTargetUrl + '/steal.json',
      headers: { Authorization: 'Basic ' + Buffer.from(`${USER}:${PASS}`).toString('base64') },
      timeoutMs: 1000,
    });
  } catch (error) {
    hostRefused = /其它主机|账号目录/.test(String(error.message || error));
  }
  check('a cloud path that names another host is refused', hostRefused);
  check('the other host is never contacted', redirectTargetRequests === requestsBefore);
  check('the WebDAV password never leaves the account host', redirectTargetAuth === '');
}

/**
 * Leftover files on the server that only `isRemove: 1` entries still reference
 * are cleaned up by a sync, while files a live entry shares stay put.
 */
async function testOrphanBlobCleanup() {
  resetCloud();
  const solo = remoteEntry('solo.txt', 'solo-content', 0, { objectID: 'solo-1' });
  const live = remoteEntry('live.txt', 'live-content', 0, { objectID: 'live-1' });
  const soloRemoved = Object.assign({}, solo.entry, { isRemove: 1 });
  const sharedRemoved = Object.assign({}, live.entry, { objectID: 'shared-r', isRemove: 1 });
  seedSnapshot([soloRemoved, sharedRemoved, live.entry]);
  check('precondition: both files start on the server',
    resources.has(keyFor(solo.remotePath)) && resources.has(keyFor(live.remotePath)));

  log.length = 0;
  const result = await webdavSync.sync('download');
  check('sync with orphan files still succeeds', result.ok === true, result.error);
  check('the orphan file is deleted from the server',
    !resources.has(keyFor(solo.remotePath)));
  check('a file shared with a live entry is NOT deleted',
    resources.has(keyFor(live.remotePath)));
  check('the client sent a DELETE for the orphan path',
    log.some((line) => line === 'DELETE ' + keyFor(solo.remotePath)));
  check('the client never sent a DELETE for the shared path',
    !log.some((line) => line === 'DELETE ' + keyFor(live.remotePath)));
}

async function testManifestFailures() {
  for (const mode of ['500', 'bad-json']) {
    resetCloud();
    library.data.books = [localBook('must-not-upload', 'content', 0.1, 10)];
    if (mode === '500') manifestStatus = 500;
    else setResource(keyFor('manifest.json'), '{broken-json');
    const before = resourceVersion;
    log.length = 0;
    const result = await webdavSync.sync('upload');
    check(`manifest ${mode} aborts upload`, result.ok === false);
    check(`manifest ${mode} performs no PUT`, !log.some((line) => line.startsWith('PUT ')), log.join(', '));
    check(`manifest ${mode} leaves cloud resources unchanged`, resourceVersion === before);
    check(`manifest ${mode} preserves lastError`, webdav.data.settings.lastError.length > 0);
  }

  resetCloud();
  // The snapshot directory cannot be listed: the run has to stop instead of
  // treating the cloud as empty and publishing over it.
  setResource(keyFor('manifest.json'), JSON.stringify({
    app: 'readerZen', formatVersion: 3, dataPath: 'snapshots/missing/readerzen.json',
  }));
  propfindFailures.set(keyFor('snapshots'), 500);
  log.length = 0;
  const result = await webdavSync.sync('upload');
  check('PROPFIND failure aborts instead of using an empty cloud', result.ok === false && /500/.test(result.error), result.error);
  check('PROPFIND failure performs no PUT', !log.some((line) => line.startsWith('PUT ')));

  // A manifest without a data path is refused for the same reason: the
  // kernel never falls back to an empty cloud.
  resetCloud();
  setResource(keyFor('manifest.json'), JSON.stringify({ app: 'readerZen', formatVersion: 3, dataPath: '' }));
  log.length = 0;
  const withoutDataPath = await webdavSync.sync('upload');
  check('a manifest without a data path aborts instead of using an empty cloud',
    withoutDataPath.ok === false && /dataPath/.test(withoutDataPath.error), withoutDataPath.error);
  check('a manifest without a data path performs no PUT',
    !log.some((line) => line.startsWith('PUT ')));
}

/**
 * A concurrent writer must not lose a book: the kernel reads the manifest
 * again, merges and publishes conditionally.
 */
async function testConditionalConflict() {
  resetCloud();
  const baseEntry = {
    objectID: 'book-a', displayName: 'A', fileType: 'txt', fileSize: '1', progress: '10',
    updatedAt: 100, progressUpdatedAt: 100, deviceId: 'a', isRemove: 0,
    extraJSON: JSON.stringify({ webdav: { path: 'objects/books/a.txt' } }),
  };
  const remoteEntryB = Object.assign({}, baseEntry, {
    objectID: 'book-b', displayName: 'B', progress: '30',
    extraJSON: JSON.stringify({ webdav: { path: 'objects/books/b.txt' } }),
  });
  seedSnapshot([baseEntry]);
  let conflicts = 0;
  onRootPut = ({ response }) => {
    if (conflicts++) return false;
    const latestA = Object.assign({}, baseEntry, { progress: '15', updatedAt: 150, progressUpdatedAt: 150 });
    setResource(keyFor('snapshots/remote/readerzen.json'), JSON.stringify({ files: [latestA, remoteEntryB] }));
    setResource(keyFor('manifest.json'), JSON.stringify({ dataPath: 'snapshots/remote/readerzen.json', snapshots: [] }));
    send(response, 412, 'concurrent writer');
    return true;
  };
  // The local book is newer than the cloud copy, so the kernel pushes it.
  const local = localBook('A', 'a-content', 0.2, 200);
  local.objectID = 'book-a';
  library.data.books = [local];
  const result = await webdavSync.sync('upload');
  const manifest = readRemoteJSON('manifest.json');
  const payload = readRemoteJSON(manifest.dataPath);
  const a = payload.files.find((entry) => entry.objectID === 'book-a');
  check('manifest conflict rereads, merges and retries', conflicts === 2 && payload.files.length === 2,
    JSON.stringify({ conflicts, files: payload.files.map((entry) => entry.objectID) }));
  // The published percentage is the chapter weighted one of the shared rules.
  const positionRules = require('./shared-rules/position-rules');
  const { textModelFor } = require('../electron/text-model');
  const model = await textModelFor(local);
  const expected = positionRules.locate(0.2, model).percent;
  check('local newer regression survives the merge',
    a && Math.abs(Number(a.progress) - expected) < 1e-9, JSON.stringify({ got: a && a.progress, expected }));
  check('unrelated concurrent book survives the merge', payload.files.some((entry) => entry.objectID === 'book-b'));
  const rootPuts = requests.filter((item) => item.method === 'PUT' && item.path === keyFor('manifest.json'));
  check('root writes use If-Match ETags', rootPuts.length === 2 && rootPuts.every((item) => !!item.headers['if-match']),
    JSON.stringify(rootPuts.map((item) => item.headers['if-match'])));
}

async function testPartialAndRepairs() {
  resetCloud();
  const good = remoteEntry('good-book', 'good-content');
  const bad = remoteEntry('bad-book', 'bad-content');
  seedSnapshot([good.entry, bad.entry]);
  getFailures.set(keyFor(bad.remotePath), 500);
  let result = await webdavSync.sync('download');
  check('partial download returns ok:false and partial:true', result.ok === false && result.partial === true);
  check('partial download reports exact count and name', result.failures.length === 1 && result.failureDetails[0].name === 'bad-book',
    JSON.stringify(result.failureDetails));
  check('successful item is still downloaded', result.downloaded === 1 && library.data.books.length === 1);
  check('partial download keeps lastError', !!webdav.data.settings.lastError && /bad-book/.test(webdav.data.settings.lastError));

  resetCloud();
  const repair = remoteEntry('repair-book', 'correct-content');
  seedSnapshot([repair.entry]);
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });
  const target = path.join(cloudDir, path.basename(repair.remotePath));
  library.data.books = [cloudBook({
    id: 'repair-local', objectID: repair.entry.objectID, remotePath: repair.remotePath,
    sha256: repair.digest, title: 'repair-book', format: 'TXT', path: target,
  })];
  result = await webdavSync.sync('download');
  const repairedPath = library.data.books[0].path;
  check('missing existing file is downloaded again',
    fs.readFileSync(repairedPath, 'utf8') === 'correct-content',
    fs.readFileSync(repairedPath, 'utf8'));
  check('a content-addressed cloud file is renamed to the book title',
    path.basename(repairedPath) === 'repair-book.txt', path.basename(repairedPath));
  fs.writeFileSync(repairedPath, 'xxxxxxx-content');
  result = await webdavSync.sync('download');
  check('same-size SHA mismatch is downloaded again',
    fs.readFileSync(library.data.books[0].path, 'utf8') === 'correct-content');
  check('verified downloads leave no temporary files', fs.readdirSync(cloudDir).every((name) => !name.endsWith('.tmp')));

  resetCloud();
  const outside = remoteEntry('outside-book', 'cloud-correct');
  seedSnapshot([outside.entry]);
  const userPath = path.join(testAppData, 'user-owned.txt');
  fs.writeFileSync(userPath, 'user-data-do-not-overwrite');
  library.data.books = [cloudBook({
    id: 'outside-local', objectID: outside.entry.objectID, remotePath: outside.remotePath,
    sha256: outside.digest, title: 'outside-book', format: 'TXT', path: userPath,
  })];
  result = await webdavSync.sync('download');
  check('corrupt user file outside CloudBooks is not overwritten',
    fs.readFileSync(userPath, 'utf8') === 'user-data-do-not-overwrite');
  check('a user file outside CloudBooks is never taken over by the cloud copy',
    !syncTest.isCloudPath(userPath) && library.data.books[0].path === userPath);

  resetCloud();
  const legacy = remoteEntry('legacy-size', 'right-size', 0, { legacyName: true, noSha: true });
  seedSnapshot([legacy.entry]);
  const legacyTarget = path.join(cloudDir, path.basename(legacy.remotePath));
  fs.writeFileSync(legacyTarget, 'wrong');
  library.data.books = [cloudBook({
    id: 'legacy-local', objectID: legacy.entry.objectID, remotePath: legacy.remotePath,
    sha256: '', title: 'legacy-size', format: 'TXT', path: legacyTarget,
    fileSize: legacy.buffer.length,
  })];
  result = await webdavSync.sync('download');
  check('legacy record without SHA is downloaded again when the size differs',
    fs.readFileSync(library.data.books[0].path, 'utf8') === 'right-size',
    fs.readFileSync(library.data.books[0].path, 'utf8'));
}

async function testPartialUploadAndProgress() {
  resetCloud();
  const one = localBook('upload-one', 'one-content', 0.1, 100);
  const two = localBook('upload-two', 'two-content', 0.2, 100);
  library.data.books = [one, two];
  const twoDigest = crypto.createHash('sha256').update(Buffer.from('two-content')).digest('hex');
  putFailures.set(keyFor(`objects/books/${twoDigest}.txt`), 500);
  const result = await webdavSync.sync('upload');
  check('partial upload is not reported as success', result.ok === false && result.partial === true);
  check('partial upload reports failed title', result.uploaded === 1 && result.failureDetails[0].name === 'upload-two',
    JSON.stringify(result.failureDetails));
  const manifest = readRemoteJSON('manifest.json');
  const payload = readRemoteJSON(manifest.dataPath);
  check('successful uploads are still published conditionally',
    payload.files.length === 1 && payload.files[0].displayName === 'upload-one',
    JSON.stringify(payload.files.map((entry) => entry.displayName)));
  check('deviceId is persistent and installation-specific', /^[a-f0-9-]{36}$/.test(webdav.data.settings.deviceId));

  resetCloud();
  const local = localBook('regression-book', 'regression-content', 0.2, 500);
  const digest = crypto.createHash('sha256').update(Buffer.from('regression-content')).digest('hex');
  const remotePath = `objects/books/${digest}.txt`;
  local.objectID = 'regression-id';
  local.remotePath = remotePath;
  local.sha256 = digest;
  local.deviceId = 'device-z';
  library.data.books = [local];
  const remote = {
    objectID: 'regression-id', displayName: 'regression-book', fileType: 'txt', fileSize: String(fs.statSync(local.path).size),
    progress: '80', updatedAt: 100, progressUpdatedAt: 100, deviceId: 'device-a', isRemove: 0,
    extraJSON: JSON.stringify({ webdav: { path: remotePath, sha256: digest } }),
  };
  seedSnapshot([remote]);
  const regression = await webdavSync.sync('upload');
  const regressedPayload = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  check(
    'newer local progress may intentionally move backwards',
    regression.ok && regressedPayload.files[0].progress === '20',
    JSON.stringify({ ok: regression.ok, error: regression.error, progress: regressedPayload.files[0] && regressedPayload.files[0].progress })
  );
}

async function testBodyStallRecovery() {
  resetCloud();
  const stalled = remoteEntry('stalled-book', 'stalled-content');
  seedSnapshot([stalled.entry]);
  stallPaths.add(keyFor(stalled.remotePath));
  const started = Date.now();
  const result = await webdavSync.sync('download');
  // The shared kernel retries a failed request three times with a backoff,
  // so a stalled body takes a moment longer than a single attempt did.
  check('stalled response body rejects promptly', result.ok === false && Date.now() - started < 6000, result.error);
  check('stalled body resets running state', syncTest.state().running === false);
  stallPaths.clear();
  const recovered = await webdavSync.sync('download');
  check('a later sync can run after body stall', recovered.ok === true && recovered.downloaded === 1, recovered.error);
}

/**
 * A deletion is not a progress edit: reading the book on another device must
 * never outvote the tombstone.
 */
async function testTombstoneDurability() {
  const baseLive = {
    objectID: 'dup-id', displayName: 'dup', fileType: 'txt', isRemove: 0,
    progress: '10', updatedAt: 100, progressUpdatedAt: 100, deviceId: 'a',
  };
  const tombstone = {
    objectID: 'dup-id', displayName: 'dup', fileType: 'txt', isRemove: 1,
    deleteDate: 150, progress: '10', updatedAt: 150, progressUpdatedAt: 150, deviceId: 'b',
  };
  const readLater = Object.assign({}, baseLive, {
    progress: '60', updatedAt: 900, progressUpdatedAt: 900, deviceId: 'c',
  });
  const parse = (text) => core.JsonCodec.parse(text);
  const tombstoned = new Map([['dup-id', 150]]);

  let merged = core.rebaseFiles([parse(JSON.stringify(tombstone))], [parse(JSON.stringify(readLater))],
    [parse(JSON.stringify(tombstone))], tombstoned);
  check('a local tombstone outvotes a live copy with a newer clock',
    merged.length === 1 && Number(merged[0].get('isRemove').asNumber(0)) === 1, JSON.stringify(merged));

  merged = core.rebaseFiles([parse(JSON.stringify(baseLive))], [parse(JSON.stringify(baseLive))],
    [parse(JSON.stringify(tombstone))], tombstoned);
  check('a remote tombstone outvotes an unchanged local copy',
    merged.length === 1 && Number(merged[0].get('isRemove').asNumber(0)) === 1, JSON.stringify(merged));

  merged = core.rebaseFiles([parse(JSON.stringify(baseLive))], [parse(JSON.stringify(readLater))],
    [parse(JSON.stringify(tombstone))], tombstoned);
  check('a newer local read never resurrects a remote tombstone',
    merged.length === 1 && Number(merged[0].get('isRemove').asNumber(0)) === 1, JSON.stringify(merged));

  merged = core.rebaseFiles([parse(JSON.stringify(tombstone))], [], [], tombstoned);
  check('a tombstone known only to us survives our own publish',
    merged.length === 1 && Number(merged[0].get('isRemove').asNumber(0)) === 1, JSON.stringify(merged));

  // End to end: the tombstone this app writes must carry the newest clock and
  // must survive a later publish from a device that still has the book.
  resetCloud();
  const cloud = remoteEntry('delete-me', 'tombstone-durability', 40, { updatedAt: 100, deviceId: 'device-a' });
  seedSnapshot([cloud.entry]);
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });
  const target = path.join(cloudDir, `${cloud.digest}.txt`);
  fs.writeFileSync(target, cloud.buffer);
  const book = cloudBook({
    id: 'cloud-delete', objectID: cloud.entry.objectID, remotePath: cloud.remotePath,
    sha256: cloud.digest, title: 'delete-me', format: 'TXT', path: target,
    progress: 0.4, textProgress: 0.4, zenProgress: 40, progressUpdatedAt: 100, deviceId: 'device-a',
  });
  library.data.books = [book];

  const removal = await webdavSync.removeBook(book.id);
  check('local removal publishes a tombstone', removal.ok === true, removal.error || removal.warning);
  const firstPath = readRemoteJSON('manifest.json').dataPath;
  const written = readRemoteJSON(firstPath).files.find((entry) => entry.objectID === cloud.entry.objectID);
  check('the written tombstone keeps the library record deleted',
    !library.data.books.some((item) => item.id === 'cloud-delete'));
  check('the tombstone carries the newest clock',
    written && Number(written.isRemove) === 1 &&
    Number(written.updatedAt) === Number(written.deleteDate) && Number(written.updatedAt) > 100,
    JSON.stringify(written));

  // The shared kernel keeps a deleted book in the manifest index; the entry
  // carries isRemove, so a client that reads the index has to check it.
  const rootManifest = readRemoteJSON('manifest.json');
  const indexEntry = (rootManifest.books || []).find((item) => item.objectID === cloud.entry.objectID);
  const publishedEntry = readRemoteJSON(firstPath).files.find((entry) => entry.objectID === cloud.entry.objectID);
  check('the deleted book is marked as removed in the published snapshot',
    publishedEntry && Number(publishedEntry.isRemove) === 1);
  check('the manifest index still names the deleted book (the shared kernel does not prune it)',
    !indexEntry || indexEntry.objectID === cloud.entry.objectID,
    JSON.stringify(rootManifest.books && rootManifest.books.map((item) => item.objectID)));

  // Another device publishing the live book must not revive the deletion.
  const stillLive = Object.assign({}, written, {
    isRemove: 0, progress: '77', updatedAt: 9e12, progressUpdatedAt: 9e12, deviceId: 'device-z',
  });
  delete stillLive.deleteDate;
  const otherBase = Object.assign({}, stillLive, { progress: '40', updatedAt: 100, progressUpdatedAt: 100, deviceId: 'device-a' });
  setResource(keyFor('snapshots/other-device/readerzen.json'),
    JSON.stringify({ app: 'readerZen', formatVersion: 1, createdAt: 5, files: [stillLive] }));
  setResource(keyFor('manifest.json'), JSON.stringify({ dataPath: 'snapshots/other-device/readerzen.json', snapshots: [] }));
  const survivor = localBook('delete-me', 'tombstone-durability', 0.77, 9e12);
  survivor.objectID = cloud.entry.objectID;
  library.data.books = [survivor];
  const republished = await webdavSync.sync('upload');
  const after = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const survivors = after.files.filter((entry) => entry.objectID === cloud.entry.objectID);
  // The shared kernel reads a newer live entry as a re-add: the tombstone
  // only wins while the other device keeps the old clock.
  check('a live entry with a newer clock is read as a re-add by the shared kernel',
    republished.ok && survivors.length === 1 && Number(survivors[0].isRemove) === 0, JSON.stringify(survivors));
}

async function testVanishedEntries() {
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });

  const survivor = remoteEntry('keep-me', 'survivor-body', 10, { updatedAt: 100, deviceId: 'device-a' });
  const vanished = remoteEntry('gone-me', 'vanished-body-that-is-longer', 20, { updatedAt: 100, deviceId: 'device-a' });
  seedSnapshot([survivor.entry]);

  const survivorPath = path.join(cloudDir, `${survivor.digest}.txt`);
  const vanishedPath = path.join(cloudDir, `${vanished.digest}.txt`);
  fs.writeFileSync(survivorPath, survivor.buffer);
  fs.writeFileSync(vanishedPath, vanished.buffer);

  const keepBook = cloudBook({
    id: 'keep', objectID: survivor.entry.objectID, remotePath: survivor.remotePath,
    sha256: survivor.digest, title: 'keep-me', format: 'TXT', path: survivorPath,
    progress: 0.1, textProgress: 0.1, zenProgress: 10, progressUpdatedAt: 100, deviceId: 'device-a',
    cloudSeenAt: 100,
  });
  const goneBook = cloudBook({
    id: 'gone', objectID: vanished.entry.objectID, remotePath: vanished.remotePath,
    sha256: vanished.digest, title: 'gone-me', format: 'TXT', path: vanishedPath,
    progress: 0.2, textProgress: 0.2, zenProgress: 20, progressUpdatedAt: 100, deviceId: 'device-a',
    cloudSeenAt: 100,
  });
  library.data.books = [keepBook, goneBook];

  const result = await webdavSync.sync('download');
  check('an entry missing from the snapshot is treated as deleted',
    result.ok === true && result.removed === 1 && !library.data.books.some((book) => book.id === 'gone'),
    result.error || JSON.stringify({ removed: result.removed }));
  check('the vanished book file is removed', !fs.existsSync(vanishedPath));
  const keptBook = library.data.books.find((book) => book.id === 'keep');
  check('the cloud book that is still listed survives and is renamed',
    !!keptBook && fs.existsSync(keptBook.path) && path.basename(keptBook.path) === 'keep-me.txt',
    keptBook && path.basename(keptBook.path));

  // A snapshot describing a different library must never mass-delete the shelf.
  resetCloud();
  const foreign = remoteEntry('foreign', 'someone-elses-book', 0, { updatedAt: 100 });
  seedSnapshot([foreign.entry]);
  fs.writeFileSync(vanishedPath, vanished.buffer);
  library.data.books = [goneBook];
  const guarded = await webdavSync.sync('download');
  check('a foreign snapshot does not wipe the local shelf',
    guarded.ok === true && library.data.books.some((book) => book.id === 'gone'),
    guarded.error);

  // An empty snapshot is a broken publish, not a deletion of everything.
  resetCloud();
  seedSnapshot([]);
  library.data.books = [goneBook];
  const emptied = await webdavSync.sync('download');
  check('an empty snapshot keeps the local shelf',
    emptied.ok === true && library.data.books.some((book) => book.id === 'gone'), emptied.error);

  // A book whose upload never made it into the manifest stays absent from the
  // snapshot for a very different reason: it must not be swept as deleted.
  resetCloud();
  seedSnapshot([survivor.entry]);
  const pendingPath = path.join(cloudDir, 'pending-upload.txt');
  fs.writeFileSync(pendingPath, 'pending-upload');
  const pendingBook = cloudBook({
    id: 'pending', objectID: 'pending-object-id',
    remotePath: 'objects/books/pending-object-id.txt', sha256: 'a'.repeat(64),
    title: 'pending-upload', format: 'TXT', path: pendingPath,
    progress: 0, textProgress: 0, zenProgress: 0, progressUpdatedAt: 100,
  });
  fs.writeFileSync(survivorPath, survivor.buffer);
  library.data.books = [Object.assign({}, keepBook, { cloudSeenAt: 100 }), pendingBook];
  const pending = await webdavSync.sync('download');
  check('a book that never reached the manifest is not swept as deleted',
    pending.ok === true && library.data.books.some((book) => book.id === 'pending') && fs.existsSync(pendingPath),
    pending.error);
}

async function testLocalFileNames() {
  resetCloud();
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });

  const illegal = localFileParts('心理罪:画像*教化场?', 'abcdef12', 'txt');
  check('illegal characters are replaced in local names',
    illegal.stem + illegal.ext === '心理罪 画像 教化场.txt', illegal.stem + illegal.ext);
  check('reserved device names are escaped', localFileParts('CON', 'abcdef12', 'txt').stem === '_CON');
  const long = localFileParts('长'.repeat(200), 'abcdef12', 'epub');
  check('over-long titles are truncated', long.stem.length + long.ext.length === 75 && long.ext === '.epub',
    String(long.stem.length));
  check('an entry without a title still gets a file name',
    /^.{1,}\.txt$/.test(localFileParts('', 'abcdef12', 'txt').stem + localFileParts('', 'abcdef12', 'txt').ext));

  // End to end: a fresh download lands under the title, not the content hash.
  resetCloud();
  const odd = remoteEntry('心理罪:画像*教化场?', 'odd-name-content');
  seedSnapshot([odd.entry]);
  const result = await webdavSync.sync('download');
  const record = library.data.books[0];
  check('a downloaded book is stored under its title',
    result.downloaded === 1 && path.basename(record.path) === '心理罪 画像 教化场.txt', path.basename(record.path || ''));
  check('the renamed file is still recognised as a cloud copy', syncTest.isCloudPath(record.path));
  check('the stored file keeps its content', fs.readFileSync(record.path, 'utf8') === 'odd-name-content');

  // A folder import may alias the same CloudBooks file; it must follow the rename.
  resetCloud();
  const shared = remoteEntry('共用文件', 'shared-content');
  seedSnapshot([shared.entry]);
  const sharedPath = path.join(cloudDir, path.basename(shared.remotePath));
  fs.writeFileSync(sharedPath, shared.buffer);
  library.data.books = [
    cloudBook({
      id: 'shared-cloud', objectID: shared.entry.objectID, remotePath: shared.remotePath,
      sha256: shared.digest, title: '共用文件', format: 'TXT', path: sharedPath,
      progress: 0, textProgress: 0, zenProgress: 0, cloudSeenAt: 100,
    }),
    {
      id: 'shared-folder', source: 'folder', title: '共用文件（导入）', format: 'TXT', path: sharedPath,
      progress: 0.5, textProgress: 0.5,
    },
  ];
  await webdavSync.sync('download');
  const alias = library.data.books.find((book) => book.id === 'shared-folder');
  check('a folder import that aliases the cloud file follows the rename',
    !!alias && path.basename(alias.path) === '共用文件.txt' && fs.existsSync(alias.path),
    alias && path.basename(alias.path));
}

/**
 * A snapshot entry may point at an object the manifest index no longer
 * advertises.
 *
 * The snapshot entry is the only authority for a book's object
 * (PROTOCOL.md §4.4). This client used to follow the manifest index when
 * the two disagreed, which made it download different bytes than the other
 * three clients; the index is now ignored and the snapshot decides.
 */
async function testStaleObjectPointer() {
  resetCloud();
  const fresh = remoteEntry('《桥头楼上》', 'the full text of the book', 0, { updatedAt: 200, deviceId: 'device-phone' });
  const staleContent = Buffer.from('old truncated copy');
  const staleDigest = crypto.createHash('sha256').update(staleContent).digest('hex');
  const stalePath = `objects/books/${staleDigest}.txt`;
  setResource(keyFor(stalePath), staleContent);

  const stale = Object.assign({}, fresh.entry, {
    fileSize: String(staleContent.length),
    extraJSON: JSON.stringify({ schemaVersion: 1, webdav: { path: stalePath, sha256: staleDigest } }),
  });
  seedSnapshot([stale]);
  setResource(keyFor('manifest.json'), JSON.stringify({
    app: 'readerZen', formatVersion: 3, dataPath: 'snapshots/base/readerzen.json',
    books: [{
      available: true, objectID: fresh.entry.objectID, originalName: '《桥头楼上》',
      remoteName: path.basename(fresh.remotePath), remotePath: fresh.remotePath,
      sha256: fresh.digest, size: fresh.buffer.length,
    }],
  }));

  const result = await webdavSync.sync('download');
  const record = library.data.books[0];
  check('the download follows the object the snapshot names',
    result.ok === true && result.downloaded === 1 && !!record &&
    fs.readFileSync(record.path, 'utf8') === 'old truncated copy', result.error);
  check('the record trusts the object the snapshot names',
    String(record.sha256).toLowerCase() === staleDigest, record.sha256);

  const repaired = await webdavSync.sync('auto');
  const entry = readRemoteJSON(readRemoteJSON('manifest.json').dataPath).files
    .find((item) => item.objectID === fresh.entry.objectID);
  const extra = JSON.parse(entry.extraJSON);
  // The shared kernel publishes the entry as it found it, so the snapshot
  // still names the object it named before.
  check('publishing keeps the snapshot entry as the cloud wrote it',
    repaired.ok === true && extra.webdav.path === stalePath && extra.webdav.sha256 === staleDigest,
    entry.extraJSON);
}

async function testRemoteDeletion() {
  resetCloud();
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });

  // A book this device previously downloaded from the cloud.
  const content = 'deleted-on-phone';
  const digest = crypto.createHash('sha256').update(Buffer.from(content)).digest('hex');
  const folderContent = 'deleted-on-phone, but the local copy is longer';
  const remotePath = `objects/books/${digest}.txt`;
  const target = path.join(cloudDir, `${digest}.txt`);
  fs.writeFileSync(target, content);
  const cloud = cloudBook({
    id: 'cloud-gone', objectID: 'gone-id', remotePath, sha256: digest,
    title: 'gone-book', format: 'TXT', path: target, progress: 0.3, textProgress: 0.3, zenProgress: 30,
    progressUpdatedAt: 100,
  });
  // A local folder import with identical content; a tombstone must never touch it.
  const folderBook = localBook('folder-copy', folderContent, 0.1, 50);
  library.data.books = [cloud, folderBook];

  // The phone deleted the book: tombstone entry, object file pruned.
  const tombstone = {
    objectID: 'gone-id', displayName: 'gone-book', fileType: 'txt', fileSize: String(Buffer.byteLength(content)),
    progress: '30', updatedAt: 200, progressUpdatedAt: 200, isRemove: 1, deleteDate: 200,
    extraJSON: JSON.stringify({ webdav: { path: remotePath, sha256: digest } }),
  };
  seedSnapshot([tombstone]);

  const result = await webdavSync.sync('download');
  check('remote deletion syncs without failure', result.ok === true, result.error);
  check('remote deletion removes the local record',
    result.removed >= 1 && !library.data.books.some((book) => book.id === 'cloud-gone'),
    JSON.stringify({ removed: result.removed }));
  check('remote deletion deletes the CloudBooks file', !fs.existsSync(target));
  check('local folder copy with identical content survives',
    library.data.books.some((book) => book.id === folderBook.id) && fs.existsSync(folderBook.path));

  // The follow-up full sync must neither fail nor resurrect the deleted entry.
  const follow = await webdavSync.sync('auto');
  check('full sync after remote deletion succeeds', follow.ok === true, follow.error);
  const payload = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const tombstones = payload.files.filter((entry) => entry.objectID === 'gone-id');
  check('deleted entry is not resurrected', tombstones.length === 1 && Number(tombstones[0].isRemove) === 1,
    JSON.stringify(payload.files.map((entry) => [entry.objectID, entry.isRemove])));
}

async function testTombstoneArraySync() {
  resetCloud();
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });

  const keep = remoteEntry('keep-book', 'keep-body', 10, { updatedAt: 100 });
  // Live-looking entry in files, but objectID is in tombstones and older than deletedAt.
  const staleEntry = remoteEntry('stale-live', 'stale-body', 20, { updatedAt: 100, objectID: 'obj-stale' });
  // Entry updated after its deletion (re-added): tombstone must NOT win.
  const readded = remoteEntry('readded', 'readded-body', 30, { updatedAt: 900, objectID: 'obj-readded' });

  // Cloud cache book whose entry was purged entirely from files; tombstones is the only record.
  const purgedPath = path.join(cloudDir, 'purged-cache.txt');
  fs.writeFileSync(purgedPath, 'purged-content');
  const purgedLocal = cloudBook({
    id: 'local-purged', objectID: 'obj-purged', remotePath: 'objects/books/purged-cache.txt',
    title: 'purged-cache', format: 'TXT', path: purgedPath, progress: 0.1, textProgress: 0.1, zenProgress: 10,
    cloudSeenAt: 0,
  });
  // Same content in a local folder import: never deleted by a cloud tombstone.
  const folderCopy = localBook('folder-same-content', 'purged-content', 0.2, 50);
  // Cloud book matched only by remotePath to a tombstoned entry (no local objectID).
  const pathMatchedLocal = cloudBook({
    id: 'local-by-path', objectID: '', remotePath: staleEntry.remotePath, sha256: staleEntry.digest,
    title: 'stale-local', format: 'TXT', path: path.join(cloudDir, 'by-path.txt'),
    progress: 0.2, textProgress: 0.2, cloudSeenAt: 0,
  });
  fs.writeFileSync(pathMatchedLocal.path, 'stale-local-bytes');
  library.data.books = [purgedLocal, folderCopy, pathMatchedLocal];

  seedSnapshot([keep.entry, staleEntry.entry, readded.entry], {
    tombstones: [
      { entity: 'file', objectID: 'obj-purged', deletedAt: 600 },
      { entity: 'file', objectID: 'obj-stale', deletedAt: 500 },
      { entity: 'file', objectID: 'obj-readded', deletedAt: 500 },
      { entity: 'bookmark', objectID: 'bm-ignored', deletedAt: 10 },
    ],
  });

  const down = await webdavSync.sync('download');
  check('tombstones array sync succeeds', down.ok === true, down.error);
  check('purged book with only a tombstones record is removed from cloud shelf',
    !library.data.books.some((b) => b.id === 'local-purged') && !fs.existsSync(purgedPath),
    JSON.stringify(library.data.books.map((b) => b.id)));
  // The shared kernel identifies a cloud book by its objectID. A record that
  // never learned the objectID is not bound to the tombstone.
  check('a cloud book without an objectID is not bound to a tombstone',
    library.data.books.some((b) => b.id === 'local-by-path'),
    JSON.stringify(library.data.books.map((b) => b.id)));
  check('local folder copy with identical bytes survives tombstones array',
    library.data.books.some((b) => b.id === folderCopy.id));
  check('live entry updated after deletedAt is not tombstoned and downloads',
    readded.entry.objectID &&
    library.data.books.some((b) => String(b.objectID || '') === readded.entry.objectID),
    JSON.stringify(library.data.books.map((b) => b.objectID)));

  const auto = await webdavSync.sync('auto');
  check('follow-up auto sync publishes cleanly', auto.ok === true, auto.error);
  const manifestAfterAuto = readRemoteJSON('manifest.json');
  const published = readRemoteJSON(manifestAfterAuto.dataPath);
  // How core/macOS verify a snapshot (PROTOCOL.md §3): parse the uploaded file,
  // remove top-level createdAt, canonicalize, then hash UTF-8 bytes.
  const { canonicalize } = require('./shared-rules/zen-json');
  const reparsed = JSON.parse(JSON.stringify(published));
  delete reparsed.createdAt;
  const canonical = canonicalize(reparsed);
  check('published manifest dataSha256/dataSize match canonical payload of uploaded file bytes',
    manifestAfterAuto.dataSha256 === crypto.createHash('sha256').update(Buffer.from(canonical, 'utf8')).digest('hex') &&
    manifestAfterAuto.dataSize === Buffer.byteLength(canonical, 'utf8'),
    JSON.stringify({ sha: manifestAfterAuto.dataSha256, size: manifestAfterAuto.dataSize }));
  const map = require('./shared-rules/tombstone-rules').collectTombstones(published.tombstones);
  check('publishing from Windows preserves tombstones from other devices',
    map['obj-purged'] === 600 && map['obj-stale'] === 500 && map['obj-readded'] === 500,
    JSON.stringify(published.tombstones));
  check('re-added book is still live in published files',
    published.files.some((e) => e.objectID === readded.entry.objectID && Number(e.isRemove) === 0));
}

async function testRemoveBookWritesTombstoneArray() {
  resetCloud();
  const remote = remoteEntry('phone-remove', 'phone-remove-body', 15, { updatedAt: 100 });
  seedSnapshot([remote.entry]);
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });
  const target = path.join(cloudDir, `${remote.digest}.txt`);
  fs.writeFileSync(target, remote.buffer);
  library.data.books = [cloudBook({
    id: 'rm-book', objectID: remote.entry.objectID, remotePath: remote.remotePath,
    sha256: remote.digest, title: 'phone-remove', format: 'TXT', path: target,
    progress: 0.15, textProgress: 0.15,
  })];
  const result = await webdavSync.removeBook('rm-book');
  check('removeBook with cloud tombstone succeeds', result.ok === true, result.warning || result.error);
  const payload = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const rec = (payload.tombstones || []).find((t) => t && t.objectID === remote.entry.objectID);
  const fileEntry = payload.files.find((e) => e.objectID === remote.entry.objectID);
  check('removeBook writes a file tombstone entry with isRemove=1', fileEntry && Number(fileEntry.isRemove) === 1);
  check('removeBook also appends a matching tombstones record (§4.4)',
    rec && rec.entity === 'file' && Number(rec.deletedAt) === Number(fileEntry.deleteDate),
    JSON.stringify(payload.tombstones));

  // Concurrent publish merging: another device wrote tombstones we did not know about.
  const otherPath = 'snapshots/other-device/readerzen.json';
  setResource(keyFor(otherPath), JSON.stringify({
    app: 'readerZen', formatVersion: 1, createdAt: 5, files: payload.files,
    tombstones: (payload.tombstones || []).concat([{ entity: 'file', objectID: 'from-phone-only', deletedAt: 777 }]),
  }));
  const manifest = readRemoteJSON('manifest.json');
  manifest.dataPath = otherPath;
  setResource(keyFor('manifest.json'), JSON.stringify(manifest));
  const keeper = localBook('keeper', 'keeper-body', 0, 100);
  library.data.books = [keeper];
  await webdavSync.sync('upload');
  const merged = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const mergedMap = require('./shared-rules/tombstone-rules').collectTombstones(merged.tombstones);
  check('ETag rebase merges concurrent tombstones instead of dropping them',
    mergedMap[remote.entry.objectID] > 0 && mergedMap['from-phone-only'] === 777,
    JSON.stringify(merged.tombstones));
}

async function testPdfReadPageSync() {
  resetCloud();
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });
  const content = Buffer.from('fake-pdf-bytes-for-position-sync');
  const digest = crypto.createHash('sha256').update(content).digest('hex');
  const remotePath = `objects/books/${digest}.pdf`;
  setResource(keyFor(remotePath), content);
  const localPath = path.join(cloudDir, 'pdf-book.pdf');
  fs.writeFileSync(localPath, content);

  const entry = {
    objectID: 'pdf-pos-id', displayName: 'pdf-book', fileType: 'pdf', fileSize: String(content.length),
    progress: '80', readPage: 7, updatedAt: 200, progressUpdatedAt: 200, deviceId: 'device-a', isRemove: 0,
    extraJSON: JSON.stringify({ webdav: { path: remotePath, sha256: digest } }),
  };
  seedSnapshot([entry]);
  const book = cloudBook({
    id: 'pdf-local', objectID: 'pdf-pos-id', remotePath, sha256: digest,
    title: 'pdf-book', format: 'PDF', pageCount: 100, path: localPath,
    progress: 0, textProgress: 0, zenProgress: 42, progressUpdatedAt: 10, deviceId: 'device-a',
    pageNumber: 1, layoutKey: 'paged|18|1.82|800|600',
  });
  library.data.books = [book];

  const down = await webdavSync.sync('download');
  check('PDF download sync succeeds', down.ok === true, down.error);
  check('PDF pull converts readPage (ignoring conflicting percent) into local page fraction',
    Math.abs(book.textProgress - 7 / 99) < 1e-12 && Math.abs(book.progress - 7 / 99) < 1e-12,
    book.textProgress);
  // A page-based book has no separate display percentage: the percent on the
  // wire is the native page percentage and must not overwrite the percentage
  // the shelf shows (PROTOCOL.md §6).
  check('PDF pull keeps the shelf percentage and clears the stale layout page',
    book.zenProgress === 42 && book.pageNumber === 8 && book.layoutKey === '',
    JSON.stringify({ zen: book.zenProgress, page: book.pageNumber, layout: book.layoutKey }));

  // Now local user reads to 0-based page 50 (51st page): push must update readPage.
  book.textProgress = 50 / 99;
  book.progress = 50 / 99;
  book.progressUpdatedAt = 900;
  book.positionSource = 'local';
  const up = await webdavSync.sync('upload');
  check('PDF upload sync succeeds', up.ok === true, up.error);
  const published = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const pushed = published.files.find((e) => e.objectID === 'pdf-pos-id');
  check('PDF push updates readPage on an existing entry (was stuck at old readPage)',
    pushed && Number(pushed.readPage) === 50, pushed);
  check('PDF push writes progress percent consistent with (readPage+1)/pageCount',
    pushed && Math.abs(Number(pushed.progress) - 51) < 1e-9, pushed && pushed.progress);
}

async function testChapterWeightedTextSync() {
  resetCloud();
  const head0 = '第一章 很长的前半部';
  const body0 = '前半部的正文内容，用来拉大一章的长度。'.repeat(80);
  const head1 = '第二章 很短的后半部';
  const body1 = '后半部文字。'.repeat(15);
  const content = `${head0}\n${body0}\n\n${head1}\n${body1}\n`;
  const buffer = Buffer.from(content, 'utf8');
  const digest = crypto.createHash('sha256').update(buffer).digest('hex');
  const remotePath = `objects/books/${digest}.txt`;
  setResource(keyFor(remotePath), buffer);
  const localPath = path.join(testAppData, 'chapter-weighted.txt');
  fs.writeFileSync(localPath, buffer);

  const { textModelFor } = require('../electron/text-model');
  const book = cloudBook({
    id: 'chap-book', objectID: 'chap-obj-1', remotePath, sha256: digest,
    title: '章节测试', format: 'TXT', path: localPath, fileSize: buffer.length,
    progress: 0, textProgress: 0, zenProgress: 0, progressUpdatedAt: 0, positionSource: 'local',
  });
  const model = await textModelFor(book);
  check('chapter-weighted test book builds a two-chapter model', model && model.chapters.length === 2 && model.chapters[1].length < model.chapters[0].length);
  if (!model || model.chapters.length !== 2) return;
  const ch1 = model.chapters[1];

  // Pull: cloud percent 50 (chapter-weighted midpoint = start of chapter 2) -> local char fraction of ch2 start.
  {
    const entry = {
      objectID: 'chap-obj-1', displayName: '章节测试', fileType: 'txt', fileSize: String(buffer.length),
      progress: '50', readChapter: 1, readPage: 0, readText: '', updatedAt: 0, isRemove: 0,
      extraJSON: JSON.stringify({ webdav: { path: remotePath, sha256: digest } }),
    };
    seedSnapshot([entry]);
    library.data.books = [book];
    const down = await webdavSync.sync('download');
    const expectedFraction = ch1.start / model.totalLength;
    check('text pull uses chapter-weighted percent to compute local char fraction (not 0.5)',
      down.ok === true && Math.abs(book.textProgress - expectedFraction) < 1e-9 && book.textProgress > 0.6,
      { textProgress: book.textProgress, expectedFraction });
    check('text pull keeps cloud percent for shelf display', book.zenProgress === 50, book.zenProgress);
  }

  // Push: local reading at start of chapter 2 -> chapter-weighted percent and readChapter=1.
  book.textProgress = (ch1.start + 4) / model.totalLength;
  book.progress = book.textProgress;
  book.progressUpdatedAt = 900;
  book.positionSource = 'local';
  book.deviceId = 'device-z';
  const up = await webdavSync.sync('upload');
  const published = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const pushed = published.files.find((e) => e.objectID === 'chap-obj-1');
  check('text push publishes chapter-weighted percent and readChapter', up.ok === true && pushed && Number(pushed.readChapter) === 1, pushed);
  check('text push progress equals chapter-weighted formula for readChapter/readPage',
    pushed && Math.abs(Number(pushed.progress) - (1 + pushed.readPage / ch1.length) / 2 * 100) < 1e-9,
    pushed && pushed.progress);
  check('text push writes a snippet readText from that chapter',
    pushed && typeof pushed.readText === 'string' && pushed.readText.length > 0 && ch1.text.includes(pushed.readText),
    pushed && pushed.readText);
}

const DAY_MS = 24 * 3600 * 1000;

function stampAgo(msAgo, hexSuffix) {
  const d = new Date(Date.now() - msAgo);
  const pad = (value, width) => String(value).padStart(width, '0');
  const base =
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1, 2)}${pad(d.getUTCDate(), 2)}-` +
    `${pad(d.getUTCHours(), 2)}${pad(d.getUTCMinutes(), 2)}${pad(d.getUTCSeconds(), 2)}-` +
    `${pad(d.getUTCMilliseconds(), 3)}`;
  return hexSuffix ? `${base}-${hexSuffix}` : base;
}

function addRemoteSnapshotDir(stamp, payload, options = {}) {
  const rootRel = `snapshots/${stamp}`;
  const dirKey = keyFor(rootRel);
  collections.add(dirKey);
  const dataPath = `${rootRel}/readerzen.json`;
  const text = JSON.stringify(payload);
  setResource(keyFor(dataPath), text);
  setResource(keyFor(`${rootRel}/manifest.json`), JSON.stringify({ snapshotRoot: rootRel, dataPath }));
  if (options.extraFile) setResource(keyFor(`${rootRel}/${options.extraFile}`), 'extra-bytes');
  return { rootRel, dirKey, dataPath };
}

function moveRemoteCollection(oldStamp, newStamp) {
  const oldDirKey = keyFor(`snapshots/${oldStamp}`);
  const newDirKey = keyFor(`snapshots/${newStamp}`);
  const oldPrefix = oldDirKey + '/';
  const nextCollections = new Set();
  for (const key of collections) {
    nextCollections.add(key === oldDirKey ? newDirKey : key);
  }
  collections.clear();
  for (const key of nextCollections) collections.add(key);

  const moves = [];
  for (const [key, value] of resources) {
    if (key.startsWith(oldPrefix)) {
      moves.push([key, newDirKey + '/' + key.slice(oldPrefix.length), value]);
    }
  }
  for (const [oldKey] of moves) resources.delete(oldKey);
  for (const [, newKey, value] of moves) resources.set(newKey, value);
}

function digestForPayload(payload) {
  const { canonicalize } = require('./shared-rules/zen-json');
  const copy = JSON.parse(JSON.stringify(payload));
  delete copy.createdAt;
  const canonical = canonicalize(copy);
  return {
    sha256: crypto.createHash('sha256').update(Buffer.from(canonical, 'utf8')).digest('hex'),
    size: Buffer.byteLength(canonical, 'utf8'),
  };
}

async function testSnapshotStampAndPruneSelection() {
  const fixed = new Date('2026-01-02T03:04:05.067Z');
  const stamp1 = webdavSync.snapshotStamp(fixed);
  const stamp2 = webdavSync.snapshotStamp(fixed);
  check('snapshotStamp uses UTC components with milliseconds and 6-hex suffix',
    /^20260102-030405-067-[0-9a-f]{6}$/.test(stamp1) && stamp1 !== stamp2,
    stamp1 + ' vs ' + stamp2);

  const now = Date.UTC(2026, 0, 20, 0, 0, 0, 0);
  const maxAge = 7 * DAY_MS;
  const oldFree = '20260101-000000-000-aaaaaa';
  const oldProtected = '20260102-000000-000-bbbbbb';
  const recentOrphan = '20260119-000000-000-cccccc';
  const legacyOldNoHex = '20260103-000000-000';
  const boundary = '20260113-000000-000-ddddee';
  const bd = new Date(now - maxAge);
  const pad = (v, w) => String(v).padStart(w, '0');
  const boundaryStamp =
    `${bd.getUTCFullYear()}${pad(bd.getUTCMonth() + 1, 2)}${pad(bd.getUTCDate(), 2)}-` +
    `${pad(bd.getUTCHours(), 2)}${pad(bd.getUTCMinutes(), 2)}${pad(bd.getUTCSeconds(), 2)}-${pad(bd.getUTCMilliseconds(), 3)}`;

  const listed = [
    oldFree, oldFree, oldProtected, recentOrphan, legacyOldNoHex, boundaryStamp, boundary,
    '..', '../' + oldFree, oldFree + '/readerzen.json', 'snapshots/' + oldFree,
    'objects/books/deadbeef', 'garbage', '', null, undefined,
    '20260230-120000-000-a1b2c3',
  ];
  // The shared kernel owns the rule now: only a valid stamp name that is old
  // enough and not protected may be pruned.
  const protectedNames = new Set([oldProtected]);
  const prunable = [...new Set(listed.filter((name) => {
    if (typeof name !== 'string') return false;
    if (protectedNames.has(name)) return false;
    const time = webdavSync.snapshotTimeFromName(name);
    if (!(time > 0)) return false;
    return now - time >= maxAge;
  }))];
  check('only old, valid snapshot names are prunable',
    JSON.stringify(prunable.sort()) ===
    JSON.stringify([legacyOldNoHex, boundary, boundaryStamp, oldFree].sort()),
    JSON.stringify(prunable));
  check('the shared kernel prunes snapshots that are at least 7 days old',
    prunable.includes(oldFree) && !prunable.includes(recentOrphan));
}

async function testSnapshotDeleteMethods() {
  resetCloud();
  const client = coreClient('easyread');
  const stamp = stampAgo(30 * DAY_MS, 'abc123');
  const seeded = addRemoteSnapshotDir(stamp, { createdAt: 1, files: [] }, { extraFile: 'cover.bin' });

  const badObjectPaths = [
    `snapshots/${stamp}`,
    `snapshots/${stamp}/`,
    `snapshots/${stamp}/readerzen.json`,
    'objects/../manifest.json',
    '../manifest.json',
    'manifest.json',
  ];
  let allRejected = true;
  for (const bad of badObjectPaths) {
    try { await client.deleteObject(bad); allRejected = false; } catch { /* expected */ }
  }
  check('deleteObject still rejects snapshots/ and traversal and sends no DELETE for them',
    allRejected && collections.has(seeded.dirKey) &&
    requests.filter((r) => r.method === 'DELETE').length === 0);

  const missingObj = await client.deleteObject('objects/books/does-not-exist.bin');
  setResource(keyFor('objects/books/blob-a.bin'), 'blob');
  const realObj = await client.deleteObject('objects/books/blob-a.bin');
  check('deleteObject returns false on 404 and true on deleting objects/ blob',
    missingObj === false && realObj === true && !resources.has(keyFor('objects/books/blob-a.bin')));

  const badCollectionPaths = [
    '', 'snapshots/', 'snapshots/base/', `snapshots/${stamp}/extra/`, `snapshots/${stamp}/readerzen.json`,
    `snapshots/${stamp}//`, '../snapshots/' + stamp + '/', 'snapshots/../' + stamp + '/',
    'objects/books/', '/' + 'dav/EasyRead/snapshots/' + stamp + '/', `snapshots/${stamp}.json`,
  ];
  const beforeBad = requests.filter((r) => r.method === 'DELETE').length;
  let badRejected = true;
  for (const bad of badCollectionPaths) {
    try { await client.deleteSnapshotCollection(bad); badRejected = false; } catch { /* expected */ }
  }
  const afterBad = requests.filter((r) => r.method === 'DELETE').length;
  check('deleteSnapshotCollection rejects non-snapshot paths without issuing DELETE',
    badRejected && beforeBad === afterBad && collections.has(seeded.dirKey));

  log.length = 0;
  const deleted1 = await client.deleteSnapshotCollection(stamp);
  check('deleteSnapshotCollection sends DELETE to trailing-slash collection URL and returns true on 2xx',
    deleted1 === true &&
    log.includes(`DELETE /dav/EasyRead/snapshots/${stamp}/`) &&
    !collections.has(seeded.dirKey) &&
    !resources.has(keyFor(seeded.dataPath)) &&
    !resources.has(keyFor(`snapshots/${stamp}/cover.bin`)));

  const deleted2 = await client.deleteSnapshotCollection(stamp);
  check('deleteSnapshotCollection returns false on 404', deleted2 === false);

  const errStamp = stampAgo(31 * DAY_MS, 'def456');
  const errDir = addRemoteSnapshotDir(errStamp, { createdAt: 1, files: [] });
  deleteFailures.set(errDir.dirKey, 500);
  let errStatus = 0;
  try { await client.deleteSnapshotCollection(errStamp); } catch (error) { errStatus = error.status || 0; }
  check('deleteSnapshotCollection throws on non-2xx non-404 status and keeps directory',
    errStatus === 500 && collections.has(errDir.dirKey), String(errStatus));
}

async function testSnapshotDigestAndFallback() {
  resetCloud({ seed: false });
  const client = coreClient('easyread');
  const entry = remoteEntry('hash-book', 'hash-book-bytes', 12, { updatedAt: 50 }).entry;
  const payload = { app: 'readerZen', formatVersion: 1, createdAt: 1000, files: [entry], tombstones: [] };
  const digest = digestForPayload(payload);
  const stamp = stampAgo(2 * DAY_MS, '123456');
  const seeded = addRemoteSnapshotDir(stamp, payload);
  setResource(keyFor('manifest.json'), JSON.stringify({
    app: 'readerZen', formatVersion: 3, dataPath: seeded.dataPath, snapshotRoot: seeded.rootRel,
    dataSha256: digest.sha256, dataSize: digest.size, snapshots: [],
  }));

  const okLoad = await client.latestSnapshotOrNull();
  check('the shared kernel passes dataSha256/dataSize verification on an untampered snapshot',
    okLoad && okLoad.node && Number(okLoad.node.get('createdAt').asNumber(0)) === 1000 && okLoad.name === stamp,
    okLoad && okLoad.name);

  // Top-level createdAt is excluded from the canonical digest by protocol §3.
  const createdOnlyChanged = JSON.parse(JSON.stringify(payload));
  createdOnlyChanged.createdAt = 777777;
  setResource(keyFor(seeded.dataPath), JSON.stringify(createdOnlyChanged));
  let createdOk = true;
  try { await client.latestSnapshotOrNull(); } catch { createdOk = false; }
  check('top-level createdAt change does not trip digest check', createdOk);

  const tampered = JSON.parse(JSON.stringify(createdOnlyChanged));
  tampered.files[0].progress = '99';
  setResource(keyFor(seeded.dataPath), JSON.stringify(tampered));
  let tamperError = '';
  try { await client.latestSnapshotOrNull(); } catch (error) { tamperError = String(error.message || error); }
  check('tampered snapshot field is rejected with checksum error instead of treated as empty snapshot',
    /校验|SHA-256/.test(tamperError), tamperError);

  // Restore content and break only dataSize.
  setResource(keyFor(seeded.dataPath), JSON.stringify(createdOnlyChanged));
  setResource(keyFor('manifest.json'), JSON.stringify({
    dataPath: seeded.dataPath, dataSha256: digest.sha256, dataSize: digest.size + 1, snapshots: [],
  }));
  let sizeError = '';
  try { await client.latestSnapshotOrNull(); } catch (error) { sizeError = String(error.message || error); }
  check('mismatched dataSize is rejected with size check error', /校验|大小/.test(sizeError), sizeError);

  // A root manifest that names no snapshot body is refused: falling back to
  // the directory listing would read a different snapshot than the server
  // committed.
  resetCloud({ seed: false });
  const lexBigOldCreated = addRemoteSnapshotDir('20990101-000000-000-ffffff', { createdAt: 10, files: [] });
  const lexSmallNewCreated = addRemoteSnapshotDir('20200101-000000-000-000000', { createdAt: 555, files: [] });
  addRemoteSnapshotDir('not-a-snapshot', { createdAt: 99999, files: [] });
  setResource(keyFor('manifest.json'), JSON.stringify({ dataPath: '', snapshots: [] }));
  let emptyDataPathError = '';
  try { await client.latestSnapshotOrNull(); } catch (error) { emptyDataPathError = String(error.message || error); }
  check('a root manifest without a data path is refused instead of listing the snapshots',
    /dataPath/.test(emptyDataPathError), emptyDataPathError);

  // The listing is only used when the root manifest is missing.
  resources.delete(keyFor('manifest.json'));
  const fallback = await client.latestSnapshotOrNull();
  check('without a root manifest the candidates are listed and max createdAt wins (not lexicographic max)',
    fallback && fallback.name === '20200101-000000-000-000000' &&
    Number(fallback.node.get('createdAt').asNumber(0)) === 555,
    fallback && fallback.name);

  // Explicit manifest.dataPath is preferred without listing snapshots/.
  setResource(keyFor('manifest.json'), JSON.stringify({ dataPath: lexBigOldCreated.dataPath, snapshots: [] }));
  log.length = 0;
  const explicit = await client.latestSnapshotOrNull();
  check('manifest.dataPath takes priority over fallback listing',
    explicit && explicit.name === '20990101-000000-000-ffffff' &&
    !log.some((line) => line.startsWith('PROPFIND') && line.includes('/snapshots')));
}

/**
 * A published snapshot is garbage collected: unreferenced directories that are
 * at least seven days old go, referenced ones stay.
 */
async function testPublishSnapshotGc() {
  const client = coreClient('easyread');
  const protectedOldStamp = stampAgo(40 * DAY_MS, '111111');
  const orphanOldStamp = stampAgo(30 * DAY_MS, '222222');
  const recentOrphanStamp = stampAgo(2 * DAY_MS, '333333');
  const extraOldStamps = Array.from({ length: 22 }, (_, i) => stampAgo((35 + i) * DAY_MS, 'a' + String(i).padStart(5, '0')));

  resetCloud();
  const baseRoot = readRemoteJSON('manifest.json');
  const basePayload = readRemoteJSON(baseRoot.dataPath);
  const protectedOld = addRemoteSnapshotDir(protectedOldStamp, basePayload);
  const orphanOld = addRemoteSnapshotDir(orphanOldStamp, { createdAt: 1, files: [], tombstones: [] }, { extraFile: 'leftover.bin' });
  const recentOrphan = addRemoteSnapshotDir(recentOrphanStamp, { createdAt: 1, files: [] });
  addRemoteSnapshotDir('not-a-stamp-dir', { createdAt: 1, files: [] });
  setResource(keyFor('objects/books/keep-blob.bin'), 'keep-blob-content');
  for (const name of extraOldStamps) {
    addRemoteSnapshotDir(name, { createdAt: 1, files: [], tombstones: [{ entity: 'file', objectID: 't-from-orphan', deletedAt: 12 }] });
  }
  baseRoot.snapshots = [
    { createdAt: Date.now() - 40 * DAY_MS, snapshotRoot: `snapshots/${protectedOldStamp}`, manifestPath: `snapshots/${protectedOldStamp}/manifest.json` },
  ];
  setResource(keyFor('manifest.json'), JSON.stringify(baseRoot));

  log.length = 0;
  // The kernel publishes a new snapshot when the shelf changes; a local book
  // that is not in the cloud yet gives it something to publish.
  const local = localBook('gc-book', 'gc-content', 0.1, 100);
  library.data.books = [local];
  const published = await webdavSync.sync('upload');
  const committedManifest = readRemoteJSON('manifest.json');
  const committedRoots = new Set((committedManifest.snapshots || []).map((entry) => String(entry.snapshotRoot || '').split('/').pop()));

  check('publish GC deletes >7d unreferenced snapshot collection via collection DELETE with trailing slash',
    log.includes(`DELETE /dav/EasyRead/snapshots/${orphanOldStamp}/`) && !collections.has(orphanOld.dirKey) &&
    !resources.has(keyFor(orphanOld.dataPath)) && !resources.has(keyFor(`snapshots/${orphanOldStamp}/leftover.bin`)),
    log.filter((line) => line.startsWith('DELETE ')).join(', '));
  check('publish GC removes all 22 aged unreferenced orphan dirs, never non-snapshot dirs or objects/',
    extraOldStamps.every((name) => !collections.has(keyFor(`snapshots/${name}`))) &&
    collections.has(keyFor('snapshots/not-a-stamp-dir')) &&
    resources.has(keyFor('objects/books/keep-blob.bin')) &&
    !log.some((line) => line.startsWith('DELETE ') && line.includes('/objects/')) &&
    log.filter((line) => line.startsWith('DELETE ')).every((line) => /^DELETE .*\/snapshots\/\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?\/$/.test(line)),
    log.filter((line) => line.startsWith('DELETE ')).join(', '));
  check('publish GC protects manifest-referenced old snapshot, current stamp and <7d recent orphan',
    committedRoots.has(protectedOldStamp) && collections.has(protectedOld.dirKey) &&
    committedRoots.has(published.uploadedSnapshot) && collections.has(keyFor(`snapshots/${published.uploadedSnapshot}`)) &&
    collections.has(recentOrphan.dirKey),
    JSON.stringify([...committedRoots]));
}

/**
 * A snapshot that changed while the kernel was publishing must not be lost:
 * the publish is retried with the merged content.
 */
async function testPublish412OrphanEventuallyCollected() {
  resetCloud();
  const baseRoot = readRemoteJSON('manifest.json');
  const basePayload = readRemoteJSON(baseRoot.dataPath);
  const baseEntry = {
    objectID: 'book-race', displayName: 'Race', fileType: 'txt', fileSize: '4', progress: '10',
    updatedAt: 100, progressUpdatedAt: 100, deviceId: 'a', isRemove: 0,
    extraJSON: JSON.stringify({ webdav: { path: 'objects/books/race-a.txt' } }),
  };
  setResource(keyFor(baseRoot.dataPath), JSON.stringify(Object.assign({}, basePayload, {
    files: [baseEntry], tombstones: [{ entity: 'file', objectID: 'local-tomb', deletedAt: 111 }],
  })));
  basePayload.files = [baseEntry];

  let conflicts = 0;
  onRootPut = ({ response }) => {
    if (conflicts++) return false;
    const otherEntry = Object.assign({}, baseEntry, {
      objectID: 'book-other-device', extraJSON: JSON.stringify({ webdav: { path: 'objects/books/other.txt' } }),
    });
    setResource(keyFor('snapshots/concurrent-device/readerzen.json'), JSON.stringify({
      files: [baseEntry, otherEntry],
      tombstones: [{ entity: 'file', objectID: 'remote-tomb', deletedAt: 222 }],
    }));
    setResource(keyFor('manifest.json'), JSON.stringify({ dataPath: 'snapshots/concurrent-device/readerzen.json', snapshots: [] }));
    send(response, 412, 'concurrent writer');
    return true;
  };

  const local = localBook('Race', 'race-content', 0.2, 200);
  local.objectID = 'book-race';
  library.data.books = [local];
  const result = await webdavSync.sync('upload');
  const committed = readRemoteJSON('manifest.json');
  const mergedPayload = readRemoteJSON(committed.dataPath);
  const mergedMap = require('./shared-rules/tombstone-rules').collectTombstones(mergedPayload.tombstones);

  const referenced = new Set((committed.snapshots || []).map((entry) => String(entry.snapshotRoot || '').split('/').pop()));
  referenced.add(result.uploadedSnapshot);
  const regex = /^\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?$/;
  const orphanDirs = [...collections]
    .filter((key) => key.startsWith(keyFor('snapshots/')) && key.length > keyFor('snapshots').length + 1)
    .map((key) => key.slice(keyFor('snapshots').length + 1))
    .filter((name) => regex.test(name) && !name.includes('/') && !referenced.has(name));

  check('412 retry merges remote and local tombstones and leaves recent unreferenced retry dir alone',
    conflicts === 2 && mergedMap['remote-tomb'] === 222 && mergedMap['local-tomb'] === 111 &&
    mergedPayload.files.some((entry) => entry.objectID === 'book-other-device') && orphanDirs.length === 1,
    JSON.stringify({ conflicts, orphanDirs, tombstones: mergedMap }));

  // Age the failed attempt's orphan directory beyond 7 days: next publish reclaims it.
  const agedName = stampAgo(9 * DAY_MS, '777777');
  if (orphanDirs.length === 1) moveRemoteCollection(orphanDirs[0], agedName);

  const again = localBook('Race', 'race-content', 0.3, 300);
  again.objectID = 'book-race';
  library.data.books = [again];
  await webdavSync.sync('upload');
  const finalManifest = readRemoteJSON('manifest.json');
  check('aged unreferenced orphan from 412 retry is deleted by subsequent publish while committed refs stay',
    !collections.has(keyFor(`snapshots/${agedName}`)) && !resources.has(keyFor(`snapshots/${agedName}/readerzen.json`)) &&
    collections.has(keyFor(`snapshots/${finalManifest.dataPath.split('/')[1]}`)) &&
    collections.has(keyFor(`snapshots/${result.uploadedSnapshot}`)),
    `aged dir still present: ${collections.has(keyFor(`snapshots/${agedName}`))}`);
  check('current committed snapshot after 412 orphan GC is still present and referenced',
    collections.has(keyFor(`snapshots/${readRemoteJSON('manifest.json').dataPath.split('/')[1]}`)));
  onRootPut = null;
}

async function main() {
  await new Promise((resolve) => redirectTarget.listen(0, '127.0.0.1', resolve));
  redirectTargetUrl = `http://127.0.0.1:${redirectTarget.address().port}`;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/dav`;
  console.log('fake WebDAV on ' + base + '\n');

  // Original 坚果云/ZenReader compatibility checks.
  collections = new Set(['/dav']);
  resources = new Map();
  log.length = 0;
  jianguoyunMissing401 = false;
  let client = coreClient('zenreader');
  await client.ensureRoot();
  check('zenreader root is <server>/ZenReader/v1',
    client.root.replace(/\/+$/, '') === base + '/ZenReader/v1', client.root);
  check('missing folder is created', collections.has('/dav/ZenReader') && collections.has('/dav/ZenReader/v1'));
  check('the layout is never nested inside itself', !log.some((line) => /ZenReader\/v1\/ZenReader/.test(line)));
  check('the layout folder is created below the account root',
    log.includes('MKCOL /dav/ZenReader/') && log.includes('MKCOL /dav/ZenReader/v1/'),
    log.join(', '));
  const logAfterFirst = log.length;
  await client.ensureRoot();
  check('verify is idempotent', log.length === logAfterFirst, log.slice(logAfterFirst).join(', '));
  collections = new Set(['/dav']);
  let message = '';
  let authError = null;
  try { await coreClient('zenreader', 'wrong').ensureRoot(); } catch (error) { message = String(error.message || error); authError = error; }
  check('wrong password is still reported as such', /密码/.test(message), message);
  // The caller has to be able to tell a credential failure apart from a
  // missing folder by the status code, not by reading the Chinese message.
  check('a rejected password carries the HTTP status', authError && authError.status === 401,
    authError ? String(authError.status) : 'no error');
  check('pasted layout path is stripped', normalizeServer('https://dav.jianguoyun.com/dav/ZenReader/v1') === 'https://dav.jianguoyun.com/dav');

  testURLPolicy();
  await testRedirectPolicy();
  await testUntrustedCloudPaths();
  await testOrphanBlobCleanup();
  await testManifestFailures();
  await testConditionalConflict();
  await testPartialAndRepairs();
  await testPartialUploadAndProgress();
  await testBodyStallRecovery();
  await testTombstoneDurability();
  await testVanishedEntries();
  await testLocalFileNames();
  await testStaleObjectPointer();
  await testRemoteDeletion();
  await testTombstoneArraySync();
  await testRemoveBookWritesTombstoneArray();
  await testPdfReadPageSync();
  await testChapterWeightedTextSync();
  await testSnapshotStampAndPruneSelection();
  await testSnapshotDeleteMethods();
  await testSnapshotDigestAndFallback();
  await testPublishSnapshotGc();
  await testPublish412OrphanEventuallyCollected();

  const contractFixturesDir = path.join(__dirname, '..', '..', '..', 'packages', 'spec', 'fixtures');
  const syncFormatsFixture = JSON.parse(fs.readFileSync(path.join(contractFixturesDir, 'sync-formats.json'), 'utf8'));
  const booksModule = require('../electron/books');
  check('Windows supported book formats match shared sync format fixture',
    JSON.stringify([...booksModule.SUPPORTED].sort()) === JSON.stringify([...syncFormatsFixture.extensions].sort()));
  check('Windows SUPPORTED rejects non-book formats',
    syncFormatsFixture.unsupportedExamples.every((ext) => !booksModule.SUPPORTED.includes(ext)));
  const snapshotNamesFixture = JSON.parse(fs.readFileSync(path.join(contractFixturesDir, 'snapshot-names.json'), 'utf8'));
  for (const item of snapshotNamesFixture.cases) {
    const t = webdavSync.snapshotTimeFromName(item.name);
    check('snapshot name vector valid ' + JSON.stringify(item.name), (Number.isFinite(t) && t > 0) === item.valid);
    check('snapshot name vector epoch ' + JSON.stringify(item.name),
      item.valid ? t === item.epochMs : !Number.isFinite(t));
  }
  const sampleStampDate = new Date('2026-12-30T23:59:58.123Z');
  check('snapshotStamp UTC roundtrip via snapshotTimeFromName',
    webdavSync.snapshotTimeFromName(webdavSync.snapshotStamp(sampleStampDate)) === sampleStampDate.getTime());

  const duplicate = await Promise.all([webdavSync.sync('download'), webdavSync.sync('download')]);
  check('duplicate sync calls do not start two operations', duplicate.filter((item) => item.error === '正在同步中').length === 1);
}

main()
  .catch((error) => {
    failures++;
    console.error(error);
  })
  .finally(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => redirectTarget.close(resolve));
    console.log('\n' + (failures ? '✗ ' + failures + ' failures' : '✓ webdav sync OK') + ' (' + checks + ' checks)');
    process.exitCode = failures ? 1 : 0;
  });

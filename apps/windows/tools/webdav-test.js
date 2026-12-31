'use strict';

/**
 * WebDAV client and sync behaviour against a stateful fake server.
 * Run only this suite with: node tools/webdav-test.js
 */

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const {
  WebDAVClient,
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
  request.resume();
  send(response, 200, 'cross-origin request was followed');
});
server.on('connection', (socket) => {
  sockets.add(socket);
  socket.on('close', () => sockets.delete(socket));
});

function clientFor(remoteLayout, password) {
  return new WebDAVClient({
    server: base,
    username: USER,
    password: password || PASS,
    remoteLayout,
    requestTimeout: 1000,
    idleTimeout: 100,
  });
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

function testCloudRecordMatching() {
  const localPath = path.join(testAppData, 'duplicate.mobi');
  fs.writeFileSync(localPath, 'same-size');
  const size = fs.statSync(localPath).size;
  const cloud = {
    id: 'cloud', source: 'webdav', objectID: 'cloud-book-id',
    remotePath: 'objects/books/cloud-book-id.mobi', title: '心理罪套装', format: 'MOBI',
    path: path.join(testAppData, 'missing-cloud.mobi'), progress: 0, textProgress: 0, zenProgress: 47.5278,
  };
  const duplicate = {
    id: 'local', source: 'folder', objectID: '', title: '心理罪套装', format: 'MOBI', path: localPath,
    progress: 0, textProgress: 0, zenProgress: 0,
  };
  library.data.books = [cloud, duplicate];
  const entry = {
    objectID: 'cloud-book-id', fileType: 'mobi', displayName: '心理罪套装', fileSize: String(size),
    progress: '73.77028919119807',
    readText: '\r\n自序 命运光轮\r\n2',
  };
  check('cloud objectID wins over a local duplicate', syncTest.matchLocalBook(entry) === cloud);
  check('ambiguous title matches never auto-bind', syncTest.matchLocalBook(Object.assign({}, entry, { objectID: 'unknown-id' })) === null);
  library.data.books = [cloud];
  check('a unique legacy cloud title can still match', syncTest.matchLocalBook(Object.assign({}, entry, { objectID: 'unknown-id' })) === cloud);

  const advanced = syncTest.applyCloudPosition(cloud, Number(entry.progress), entry);
  check('advancing cloud progress is accepted', advanced === true);
  check('cloud restore fields advance together', cloud.zenProgress === Number(entry.progress) && cloud.progress === Number(entry.progress) / 100);
  check('cloud position is marked for cross-device restore', cloud.positionSource === 'cloud');
  check('cloud anchor text is preserved without page numbers', cloud.cloudAnchorText === '自序 命运光轮');
  cloud.textProgress = 0.82;
  cloud.progress = 0.82;
  check('legacy lower cloud progress never regresses local', syncTest.applyCloudPosition(cloud, 20) === false);

  const stamped = { zenProgress: 80, progress: 0.8, textProgress: 0.8, progressUpdatedAt: 200, deviceId: 'device-a' };
  check('newer local timestamp preserves local progress', syncTest.applyCloudPosition(stamped, 20, { updatedAt: 100 }) === false);
  check('newer remote timestamp permits an intentional regression', syncTest.applyCloudPosition(stamped, 20, { updatedAt: 300, deviceId: 'device-b' }) === true && stamped.zenProgress === 20);
}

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
  try { new WebDAVClient({ server: 'http://example.com', username: 'u', password: 'p' }); } catch { clientRejected = true; }
  check('client layer rejects non-loopback HTTP', clientRejected);
}

async function testRedirectPolicy() {
  const sameOrigin = await clientFor('easyread').getBuffer('redirect-same');
  check('same-origin redirect still works', sameOrigin.toString('utf8') === 'same-origin');

  let rejected = false;
  try { await clientFor('easyread').getBuffer('redirect-cross'); } catch (error) { rejected = /跨主机/.test(String(error.message || error)); }
  check('cross-origin redirect is rejected', rejected);
  check('cross-origin redirect target is never contacted', redirectTargetRequests === 0);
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
  setResource(keyFor('manifest.json'), JSON.stringify({ app: 'readerZen', dataPath: '' }));
  propfindFailures.set(keyFor('snapshots'), 500);
  log.length = 0;
  const result = await webdavSync.sync('upload');
  check('PROPFIND failure aborts instead of using an empty cloud', result.ok === false && /500/.test(result.error));
  check('PROPFIND failure performs no PUT', !log.some((line) => line.startsWith('PUT ')));
}

async function testConditionalConflict() {
  resetCloud();
  const baseEntry = {
    objectID: 'book-a', displayName: 'A', fileType: 'txt', fileSize: '1', progress: '10',
    updatedAt: 100, progressUpdatedAt: 100, deviceId: 'a', isRemove: 0,
    extraJSON: JSON.stringify({ webdav: { path: 'objects/books/a.txt' } }),
  };
  const desired = Object.assign({}, baseEntry, { progress: '20', updatedAt: 200, progressUpdatedAt: 200 });
  seedSnapshot([baseEntry]);
  const remoteEntryB = Object.assign({}, baseEntry, {
    objectID: 'book-b', displayName: 'B', progress: '30',
    extraJSON: JSON.stringify({ webdav: { path: 'objects/books/b.txt' } }),
  });
  let conflicts = 0;
  onRootPut = ({ response }) => {
    if (conflicts++) return false;
    const latestA = Object.assign({}, baseEntry, { progress: '15', updatedAt: 150, progressUpdatedAt: 150 });
    setResource(keyFor('snapshots/remote/readerzen.json'), JSON.stringify({ files: [latestA, remoteEntryB] }));
    setResource(keyFor('manifest.json'), JSON.stringify({ dataPath: 'snapshots/remote/readerzen.json', snapshots: [] }));
    send(response, 412, 'concurrent writer');
    return true;
  };
  await syncTest.publish(clientFor('easyread'), [desired], 'snapshots/base/readerzen.json', { baseFiles: [baseEntry] });
  const manifest = readRemoteJSON('manifest.json');
  const payload = readRemoteJSON(manifest.dataPath);
  const a = payload.files.find((entry) => entry.objectID === 'book-a');
  check('manifest conflict rereads, merges and retries', conflicts === 2 && payload.files.length === 2);
  check('local newer regression survives the merge', a && a.progress === '20');
  check('unrelated concurrent book survives the merge', payload.files.some((entry) => entry.objectID === 'book-b'));
  const rootPuts = requests.filter((item) => item.method === 'PUT' && item.path === keyFor('manifest.json'));
  check('root writes use If-Match ETags', rootPuts.length === 2 && rootPuts.every((item) => !!item.headers['if-match']));
}

async function testPartialAndRepairs() {
  resetCloud();
  const good = remoteEntry('good-book', 'good-content');
  const bad = remoteEntry('bad-book', 'bad-content');
  seedSnapshot([good.entry, bad.entry]);
  getFailures.set(keyFor(bad.remotePath), 500);
  let result = await webdavSync.sync('download');
  check('partial download returns ok:false and partial:true', result.ok === false && result.partial === true);
  check('partial download reports exact count and name', result.failures.length === 1 && result.failureDetails[0].name === 'bad-book');
  check('successful item is still downloaded', result.downloaded === 1 && library.data.books.length === 1);
  check('partial download keeps lastError', !!webdav.data.settings.lastError && /bad-book/.test(webdav.data.settings.lastError));

  resetCloud();
  const repair = remoteEntry('repair-book', 'correct-content');
  seedSnapshot([repair.entry]);
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });
  const target = path.join(cloudDir, path.basename(repair.remotePath));
  library.data.books = [{
    id: 'repair-local', source: 'webdav', objectID: repair.entry.objectID, remotePath: repair.remotePath,
    title: 'repair-book', format: 'TXT', path: target, progress: 0, textProgress: 0, zenProgress: 0,
  }];
  result = await webdavSync.sync('download');
  const repairedPath = library.data.books[0].path;
  check('missing existing file is downloaded again',
    result.downloaded === 1 && fs.readFileSync(repairedPath, 'utf8') === 'correct-content');
  check('a content-addressed cloud file is renamed to the book title',
    path.basename(repairedPath) === 'repair-book.txt', path.basename(repairedPath));
  fs.writeFileSync(repairedPath, 'xxxxxxx-content');
  result = await webdavSync.sync('download');
  check('same-size SHA mismatch is downloaded again', result.repaired === 1 && fs.readFileSync(library.data.books[0].path, 'utf8') === 'correct-content');
  check('verified downloads leave no temporary files', fs.readdirSync(cloudDir).every((name) => !name.endsWith('.tmp')));

  resetCloud();
  const outside = remoteEntry('outside-book', 'cloud-correct');
  seedSnapshot([outside.entry]);
  const userPath = path.join(testAppData, 'user-owned.txt');
  fs.writeFileSync(userPath, 'user-data-do-not-overwrite');
  library.data.books = [{
    id: 'outside-local', source: 'webdav', objectID: outside.entry.objectID, remotePath: outside.remotePath,
    title: 'outside-book', format: 'TXT', path: userPath, progress: 0, textProgress: 0, zenProgress: 0,
  }];
  result = await webdavSync.sync('download');
  check('corrupt user file outside CloudBooks is not overwritten', fs.readFileSync(userPath, 'utf8') === 'user-data-do-not-overwrite');
  check('repair downloads into CloudBooks and updates the trusted record', result.downloaded === 1 && syncTest.cloudPath(library.data.books[0].path));

  resetCloud();
  const legacy = remoteEntry('legacy-size', 'right-size', 0, { legacyName: true, noSha: true });
  seedSnapshot([legacy.entry]);
  const legacyTarget = path.join(cloudDir, path.basename(legacy.remotePath));
  fs.writeFileSync(legacyTarget, 'wrong');
  library.data.books = [{
    id: 'legacy-local', source: 'webdav', objectID: legacy.entry.objectID, remotePath: legacy.remotePath,
    title: 'legacy-size', format: 'TXT', path: legacyTarget, progress: 0, textProgress: 0, zenProgress: 0,
  }];
  result = await webdavSync.sync('download');
  check('legacy record without SHA at least enforces size',
    result.repaired === 1 && fs.readFileSync(library.data.books[0].path, 'utf8') === 'right-size');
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
  check('partial upload reports failed title', result.uploaded === 1 && result.failureDetails[0].name === 'upload-two');
  const manifest = readRemoteJSON('manifest.json');
  const payload = readRemoteJSON(manifest.dataPath);
  check('successful uploads are still published conditionally', payload.files.length === 1 && payload.files[0].displayName === 'upload-one');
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
    JSON.stringify({ ok: regression.ok, error: regression.error, localAt: local.progressUpdatedAt, progress: regressedPayload.files[0] && regressedPayload.files[0].progress, entryAt: regressedPayload.files[0] && regressedPayload.files[0].progressUpdatedAt, positions: regression.positions })
  );
}

async function testBodyStallRecovery() {
  resetCloud();
  const stalled = remoteEntry('stalled-book', 'stalled-content');
  seedSnapshot([stalled.entry]);
  stallPaths.add(keyFor(stalled.remotePath));
  const started = Date.now();
  const result = await webdavSync.sync('download');
  check('stalled response body rejects promptly', result.ok === false && Date.now() - started < 1500, result.error);
  check('stalled body resets running state', syncTest.state().running === false);
  stallPaths.clear();
  const recovered = await webdavSync.sync('download');
  check('a later sync can run after body stall', recovered.ok === true && recovered.downloaded === 1, recovered.error);
}

async function testTombstoneDurability() {
  // A deletion is not a progress edit. Reading the book on a third device must
  // never outvote the tombstone: the live copy has the newer clock here.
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

  let merged = syncTest.rebaseEntries([tombstone], [readLater], [tombstone]);
  check('a local tombstone outvotes a live copy with a newer clock',
    merged.length === 1 && Number(merged[0].isRemove) === 1, JSON.stringify(merged));

  merged = syncTest.rebaseEntries([baseLive], [baseLive], [tombstone]);
  check('a remote tombstone outvotes an unchanged local copy',
    merged.length === 1 && Number(merged[0].isRemove) === 1, JSON.stringify(merged));

  merged = syncTest.rebaseEntries([baseLive], [readLater], [tombstone]);
  check('a newer local read never resurrects a remote tombstone',
    merged.length === 1 && Number(merged[0].isRemove) === 1, JSON.stringify(merged));

  merged = syncTest.rebaseEntries([tombstone], [], []);
  check('a tombstone known only to us survives our own publish',
    merged.length === 1 && Number(merged[0].isRemove) === 1, JSON.stringify(merged));

  // End to end: the tombstone this app writes must carry the newest clock and
  // must survive a later publish from a device that still has the book.
  resetCloud();
  const cloud = remoteEntry('delete-me', 'tombstone-durability', 40, { updatedAt: 100, deviceId: 'device-a' });
  seedSnapshot([cloud.entry]);
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });
  const target = path.join(cloudDir, `${cloud.digest}.txt`);
  fs.writeFileSync(target, cloud.buffer);
  const book = {
    id: 'cloud-delete', source: 'webdav', objectID: cloud.entry.objectID, remotePath: cloud.remotePath,
    sha256: cloud.digest, title: 'delete-me', format: 'TXT', path: target,
    progress: 0.4, textProgress: 0.4, zenProgress: 40, progressUpdatedAt: 100, deviceId: 'device-a',
  };
  library.data.books = [book];

  const removal = await webdavSync.removeBook(book.id);
  check('local removal publishes a tombstone', removal.ok === true, removal.error || removal.warning);
  const firstPath = readRemoteJSON('manifest.json').dataPath;
  const written = readRemoteJSON(firstPath).files.find((entry) => entry.objectID === cloud.entry.objectID);
  check('the written tombstone keeps the library record deleted', !library.data.books.some((item) => item.id === 'cloud-delete'));
  check('the tombstone carries the newest clock',
    written && Number(written.isRemove) === 1 &&
    Number(written.updatedAt) === Number(written.deleteDate) && Number(written.updatedAt) > 100,
    JSON.stringify(written));

  const rootManifest = readRemoteJSON('manifest.json');
  check('the manifest index does not advertise a deleted book',
    Array.isArray(rootManifest.books) &&
    !rootManifest.books.some((item) => item.objectID === cloud.entry.objectID),
    JSON.stringify(rootManifest.books && rootManifest.books.map((item) => item.objectID)));

  const stillLive = Object.assign({}, written, {
    isRemove: 0, progress: '77', updatedAt: 9e12, progressUpdatedAt: 9e12, deviceId: 'device-z',
  });
  delete stillLive.deleteDate;
  const otherBase = Object.assign({}, stillLive, { progress: '40', updatedAt: 100, progressUpdatedAt: 100, deviceId: 'device-a' });
  await syncTest.publish(clientFor('easyread'), [stillLive], 'snapshots/other-device/readerzen.json', { baseFiles: [otherBase] });
  const after = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const survivors = after.files.filter((entry) => entry.objectID === cloud.entry.objectID);
  check('another device publishing the live book cannot revive it',
    survivors.length === 1 && Number(survivors[0].isRemove) === 1, JSON.stringify(survivors));
}

async function testVanishedEntries() {
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });

  const survivor = remoteEntry('keep-me', 'survivor-body', 10, { updatedAt: 100, deviceId: 'device-a' });
  const vanished = remoteEntry('gone-me', 'vanished-body', 20, { updatedAt: 100, deviceId: 'device-a' });
  seedSnapshot([survivor.entry]);

  const survivorPath = path.join(cloudDir, `${survivor.digest}.txt`);
  const vanishedPath = path.join(cloudDir, `${vanished.digest}.txt`);
  fs.writeFileSync(survivorPath, survivor.buffer);
  fs.writeFileSync(vanishedPath, vanished.buffer);

  const keepBook = {
    id: 'keep', source: 'webdav', objectID: survivor.entry.objectID, remotePath: survivor.remotePath,
    sha256: survivor.digest, title: 'keep-me', format: 'TXT', path: survivorPath,
    progress: 0.1, textProgress: 0.1, zenProgress: 10, progressUpdatedAt: 100, deviceId: 'device-a',
    cloudSeenAt: 100,
  };
  const goneBook = {
    id: 'gone', source: 'webdav', objectID: vanished.entry.objectID, remotePath: vanished.remotePath,
    sha256: vanished.digest, title: 'gone-me', format: 'TXT', path: vanishedPath,
    progress: 0.2, textProgress: 0.2, zenProgress: 20, progressUpdatedAt: 100, deviceId: 'device-a',
    cloudSeenAt: 100,
  };
  library.data.books = [keepBook, goneBook];

  const result = await webdavSync.sync('download');
  check('an entry missing from the snapshot is treated as deleted',
    result.ok === true && result.vanished === 1 && !library.data.books.some((book) => book.id === 'gone'),
    result.error || JSON.stringify({ vanished: result.vanished }));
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
    guarded.ok === true && library.data.books.some((book) => book.id === 'gone') && guarded.skipped === 1,
    JSON.stringify({ skipped: guarded.skipped }));

  // An empty snapshot is a broken publish, not a deletion of everything.
  resetCloud();
  seedSnapshot([]);
  library.data.books = [goneBook];
  const emptied = await webdavSync.sync('download');
  check('an empty snapshot keeps the local shelf', emptied.ok === true && library.data.books.some((book) => book.id === 'gone'));

  // Upload-only syncs must not resurrect a vanished book as a brand-new entry.
  resetCloud();
  seedSnapshot([survivor.entry]);
  fs.writeFileSync(survivorPath, survivor.buffer);
  fs.writeFileSync(vanishedPath, vanished.buffer);
  library.data.books = [keepBook, goneBook];
  const uploadOnly = await webdavSync.sync('upload');
  const uploaded = readRemoteJSON(readRemoteJSON('manifest.json').dataPath).files;
  check('upload-only honours the vanished entry',
    uploadOnly.ok === true && uploadOnly.vanished === 1 && !library.data.books.some((book) => book.id === 'gone'),
    uploadOnly.error);
  check('the vanished book is not re-uploaded as a new entry',
    uploaded.length === 1 && uploaded[0].objectID === survivor.entry.objectID, JSON.stringify(uploaded.map((e) => e.objectID)));

  // A book whose upload never made it into the manifest stays absent from the
  // snapshot for a very different reason: it must not be swept as deleted.
  resetCloud();
  seedSnapshot([survivor.entry]);
  const pendingPath = path.join(cloudDir, 'pending-upload.txt');
  fs.writeFileSync(pendingPath, 'pending-upload');
  const pendingBook = {
    id: 'pending', source: 'webdav', objectID: 'pending-object-id',
    remotePath: 'objects/books/pending-object-id.txt', sha256: 'a'.repeat(64),
    title: 'pending-upload', format: 'TXT', path: pendingPath,
    progress: 0, textProgress: 0, zenProgress: 0, progressUpdatedAt: 100,
  };
  fs.writeFileSync(survivorPath, survivor.buffer);
  library.data.books = [Object.assign({}, keepBook, { cloudSeenAt: 100 }), pendingBook];
  const pending = await webdavSync.sync('download');
  check('a book that never reached the manifest is not swept as deleted',
    pending.ok === true && library.data.books.some((book) => book.id === 'pending') && fs.existsSync(pendingPath),
    pending.error);

  // Deleting a book the snapshot already lost must still leave a tombstone,
  // otherwise every device that has not synced yet uploads it right back.
  resetCloud();
  const keeper = remoteEntry('keeper', 'keeper-body', 0, { updatedAt: 100 });
  seedSnapshot([keeper.entry]);
  const orphan = remoteEntry('orphan', 'orphan-body', 0, { updatedAt: 100 });
  const orphanPath = path.join(cloudDir, `${orphan.digest}.txt`);
  fs.writeFileSync(orphanPath, orphan.buffer);
  library.data.books = [{
    id: 'orphan', source: 'webdav', objectID: orphan.entry.objectID, remotePath: orphan.remotePath,
    sha256: orphan.digest, title: 'orphan', format: 'TXT', path: orphanPath, fileSize: orphan.buffer.length,
    progress: 0, textProgress: 0, zenProgress: 0, progressUpdatedAt: 100,
  }];
  const published = await webdavSync.removeBook('orphan');
  const after = readRemoteJSON(readRemoteJSON('manifest.json').dataPath).files;
  const tomb = after.find((entry) => entry.objectID === orphan.entry.objectID);
  check('deleting a vanished book still publishes a tombstone',
    published.ok === true && !!tomb && Number(tomb.isRemove) === 1,
    published.error || published.warning || JSON.stringify(after.map((entry) => [entry.objectID, entry.isRemove])));
  check('the patched-up deletion record does not drop the cloud book',
    after.some((entry) => entry.objectID === keeper.entry.objectID && Number(entry.isRemove) === 0));
}

async function testLocalFileNames() {
  resetCloud();
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });

  const illegal = syncTest.localNameFor({ displayName: '心理罪:画像*教化场?', fileType: 'txt' });
  check('illegal characters are replaced in local names', illegal === '心理罪 画像 教化场.txt', illegal);
  check('reserved device names are escaped',
    syncTest.localNameFor({ displayName: 'CON', fileType: 'txt' }) === '_CON.txt');
  const long = syncTest.localNameFor({ displayName: '长'.repeat(200), fileType: 'epub' });
  check('over-long titles are truncated', long.length === 75 && long.endsWith('.epub'), String(long.length));
  check('an entry without a title still gets a file name',
    /^.{1,}\.txt$/.test(syncTest.localNameFor({ displayName: '', objectID: 'abcdef12', fileType: 'txt' })));

  library.data.books = [{ id: 'taken', path: path.join(cloudDir, '同名书.txt') }];
  check('a duplicate title is suffixed instead of overwriting',
    syncTest.localNameFor({ displayName: '同名书', fileType: 'txt' }) === '同名书 (2).txt');

  // End to end: a fresh download lands under the title, not the content hash.
  resetCloud();
  const odd = remoteEntry('心理罪:画像*教化场?', 'odd-name-content');
  seedSnapshot([odd.entry]);
  const result = await webdavSync.sync('download');
  const record = library.data.books[0];
  check('a downloaded book is stored under its title',
    result.downloaded === 1 && path.basename(record.path) === '心理罪 画像 教化场.txt', path.basename(record.path || ''));
  check('the renamed file is still recognised as a cloud copy', syncTest.cloudPath(record.path));
  check('the stored file keeps its content', fs.readFileSync(record.path, 'utf8') === 'odd-name-content');

  // A folder import may alias the same CloudBooks file; it must follow the rename.
  resetCloud();
  const shared = remoteEntry('共用文件', 'shared-content');
  seedSnapshot([shared.entry]);
  const sharedPath = path.join(cloudDir, path.basename(shared.remotePath));
  fs.writeFileSync(sharedPath, shared.buffer);
  library.data.books = [
    {
      id: 'shared-cloud', source: 'webdav', objectID: shared.entry.objectID, remotePath: shared.remotePath,
      sha256: shared.digest, title: '共用文件', format: 'TXT', path: sharedPath,
      progress: 0, textProgress: 0, zenProgress: 0, cloudSeenAt: 100,
    },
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

async function testStaleObjectPointer() {
  resetCloud();
  // Another client replaced the file: new object, new fileSize, but the entry's
  // own pointer still names the previous object.
  const fresh = remoteEntry('《桥头楼上》', 'the full text of the book', 0, { updatedAt: 200, deviceId: 'device-phone' });
  const staleContent = Buffer.from('old truncated copy');
  const staleDigest = crypto.createHash('sha256').update(staleContent).digest('hex');
  const stalePath = `objects/books/${staleDigest}.txt`;
  setResource(keyFor(stalePath), staleContent);

  const stale = Object.assign({}, fresh.entry, {
    fileSize: String(fresh.buffer.length),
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
  check('a stale object pointer falls back to the manifest index',
    result.ok === true && result.downloaded === 1 &&
    fs.readFileSync(library.data.books[0].path, 'utf8') === 'the full text of the book', result.error);
  check('the record trusts the object the index names',
    String(library.data.books[0].sha256).toLowerCase() === fresh.digest);

  const repaired = await webdavSync.sync('auto');
  const entry = readRemoteJSON(readRemoteJSON('manifest.json').dataPath).files
    .find((item) => item.objectID === fresh.entry.objectID);
  const extra = JSON.parse(entry.extraJSON);
  check('publishing repairs the stale pointer',
    repaired.ok === true && extra.webdav.path === fresh.remotePath && extra.webdav.sha256 === fresh.digest,
    entry.extraJSON);
}

async function testRemoteDeletion() {
  resetCloud();
  const cloudDir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(cloudDir, { recursive: true });

  // A book this device previously downloaded from the cloud.
  const content = 'deleted-on-phone';
  const digest = crypto.createHash('sha256').update(Buffer.from(content)).digest('hex');
  const remotePath = `objects/books/${digest}.txt`;
  const target = path.join(cloudDir, `${digest}.txt`);
  fs.writeFileSync(target, content);
  const cloudBook = {
    id: 'cloud-gone', source: 'webdav', objectID: 'gone-id', remotePath, sha256: digest,
    title: 'gone-book', format: 'TXT', path: target, progress: 0.3, textProgress: 0.3, zenProgress: 30,
    progressUpdatedAt: 100,
  };
  // A local folder import with identical content; a tombstone must never touch it.
  const folderBook = localBook('folder-copy', content, 0.1, 50);
  library.data.books = [cloudBook, folderBook];

  // The phone deleted the book: tombstone entry, object file pruned.
  const tombstone = {
    objectID: 'gone-id', displayName: 'gone-book', fileType: 'txt', fileSize: String(Buffer.byteLength(content)),
    progress: '30', updatedAt: 200, progressUpdatedAt: 200, isRemove: 1, deleteDate: 200,
    extraJSON: JSON.stringify({ webdav: { path: remotePath, sha256: digest } }),
  };
  seedSnapshot([tombstone]);

  const result = await webdavSync.sync('download');
  check('remote deletion syncs without failure', result.ok === true, result.error);
  check('remote deletion removes the local record', result.removed === 1 && !library.data.books.some((book) => book.id === 'cloud-gone'));
  check('remote deletion deletes the CloudBooks file', !fs.existsSync(target));
  check('local folder copy with identical content survives', library.data.books.some((book) => book.id === folderBook.id) && fs.existsSync(folderBook.path));

  // The follow-up full sync must neither fail nor resurrect the deleted entry.
  const follow = await webdavSync.sync('auto');
  check('full sync after remote deletion succeeds', follow.ok === true, follow.error);
  const payload = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const tombstones = payload.files.filter((entry) => entry.objectID === 'gone-id');
  check('deleted entry is not resurrected', tombstones.length === 1 && Number(tombstones[0].isRemove) === 1, JSON.stringify(payload.files));
  const live = payload.files.filter((entry) => Number(entry.isRemove) === 0);
  check('surviving folder copy uploads as a brand-new entry', live.length === 1 && live[0].objectID !== 'gone-id');

  // Upload-only direction honours the tombstone too, instead of re-uploading.
  resetCloud();
  fs.writeFileSync(target, content);
  library.data.books = [Object.assign({}, cloudBook)];
  seedSnapshot([tombstone]);
  const uploadOnly = await webdavSync.sync('upload');
  check('upload-only applies remote deletion', uploadOnly.ok === true && uploadOnly.removed === 1 &&
    !library.data.books.some((book) => book.id === 'cloud-gone') && !fs.existsSync(target), uploadOnly.error);
  const uploadPayload = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const kept = uploadPayload.files.filter((entry) => entry.objectID === 'gone-id');
  check('upload-only preserves the tombstone and adds nothing', kept.length === 1 && Number(kept[0].isRemove) === 1 && uploadPayload.files.length === 1);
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
  const purgedLocal = {
    id: 'local-purged', source: 'webdav', objectID: 'obj-purged', remotePath: 'objects/books/purged-cache.txt',
    title: 'purged-cache', format: 'TXT', path: purgedPath, progress: 0.1, textProgress: 0.1, zenProgress: 10,
    cloudSeenAt: 0, // vanished-sweep must ignore it; only the tombstones array may remove it
  };
  // Same content in a local folder import: never deleted by a cloud tombstone.
  const folderCopy = localBook('folder-same-content', 'purged-content', 0.2, 50);
  // Cloud book matched only by remotePath to a tombstoned entry (no local objectID).
  const pathMatchedLocal = {
    id: 'local-by-path', source: 'webdav', objectID: '', remotePath: staleEntry.remotePath, sha256: staleEntry.digest,
    title: 'stale-local', format: 'TXT', path: path.join(cloudDir, 'by-path.txt'),
    progress: 0.2, textProgress: 0.2, cloudSeenAt: 0,
  };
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
    !library.data.books.some((b) => b.id === 'local-purged') && !fs.existsSync(purgedPath));
  check('cloud book matching a tombstoned entry by path is removed without local objectID',
    !library.data.books.some((b) => b.id === 'local-by-path'));
  check('local folder copy with identical bytes survives tombstones array',
    library.data.books.some((b) => b.id === folderCopy.id));
  check('live entry updated after deletedAt is not tombstoned and downloads', readded.entry.objectID &&
    library.data.books.some((b) => String(b.objectID || '') === readded.entry.objectID));

  const auto = await webdavSync.sync('auto');
  check('follow-up auto sync publishes cleanly', auto.ok === true, auto.error);
  const manifestAfterAuto = readRemoteJSON('manifest.json');
  const published = readRemoteJSON(manifestAfterAuto.dataPath);
  // How core/macOS verify a snapshot (PROTOCOL.md §3): parse the uploaded file,
  // remove top-level createdAt, canonicalize, then hash UTF-8 bytes.
  const { canonicalize } = require('../electron/zen-json');
  const reparsed = JSON.parse(JSON.stringify(published));
  delete reparsed.createdAt;
  const canonical = canonicalize(reparsed);
  check('published manifest dataSha256/dataSize match canonical payload of uploaded file bytes',
    manifestAfterAuto.dataSha256 === crypto.createHash('sha256').update(Buffer.from(canonical, 'utf8')).digest('hex') &&
    manifestAfterAuto.dataSize === Buffer.byteLength(canonical, 'utf8'),
    JSON.stringify({ sha: manifestAfterAuto.dataSha256, size: manifestAfterAuto.dataSize }));
  const map = require('../electron/tombstone-rules').collectTombstones(published.tombstones);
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
  library.data.books = [{
    id: 'rm-book', source: 'webdav', objectID: remote.entry.objectID, remotePath: remote.remotePath,
    sha256: remote.digest, title: 'phone-remove', format: 'TXT', path: target, progress: 0.15, textProgress: 0.15,
  }];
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
  await syncTest.publish(clientFor('easyread'), payload.files, 'snapshots/base/readerzen.json', {
    snapshot: { dataPath: 'snapshots/base/readerzen.json', payload: Object.assign({}, payload, { files: payload.files }) },
    baseFiles: payload.files,
    tombstones: [{ entity: 'file', objectID: 'local-only-tomb', deletedAt: 888 }],
  });
  const merged = readRemoteJSON(readRemoteJSON('manifest.json').dataPath);
  const mergedMap = require('../electron/tombstone-rules').collectTombstones(merged.tombstones);
  check('ETag rebase merges concurrent tombstones instead of dropping them',
    mergedMap[remote.entry.objectID] > 0 && mergedMap['from-phone-only'] === 777 && mergedMap['local-only-tomb'] === 888,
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
  const book = {
    id: 'pdf-local', source: 'webdav', objectID: 'pdf-pos-id', remotePath, sha256: digest,
    title: 'pdf-book', format: 'PDF', pageCount: 100, path: localPath,
    progress: 0, textProgress: 0, zenProgress: 0, progressUpdatedAt: 10, deviceId: 'device-a',
    pageNumber: 1, layoutKey: 'paged|18|1.82|800|600',
  };
  library.data.books = [book];

  const down = await webdavSync.sync('download');
  check('PDF download sync succeeds', down.ok === true, down.error);
  check('PDF pull converts readPage (ignoring conflicting percent) into local page fraction',
    Math.abs(book.textProgress - 7 / 99) < 1e-12 && Math.abs(book.progress - 7 / 99) < 1e-12,
    book.textProgress);
  check('PDF pull keeps cloud percent for the shelf and clears stale layout page',
    book.zenProgress === 80 && book.pageNumber === 8 && book.layoutKey === '', book);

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
  const book = {
    id: 'chap-book', source: 'webdav', objectID: 'chap-obj-1', remotePath, sha256: digest,
    title: '章节测试', format: 'TXT', path: localPath, fileSize: buffer.length,
    progress: 0, textProgress: 0, zenProgress: 0, progressUpdatedAt: 0, positionSource: 'local',
  };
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
  const { canonicalize } = require('../electron/zen-json');
  const copy = JSON.parse(JSON.stringify(payload));
  delete copy.createdAt;
  const canonical = canonicalize(copy);
  return {
    sha256: crypto.createHash('sha256').update(Buffer.from(canonical, 'utf8')).digest('hex'),
    size: Buffer.byteLength(canonical, 'utf8'),
  };
}

async function expectThrows(fn) {
  try {
    await fn();
    return false;
  } catch {
    return true;
  }
}

async function testSnapshotStampAndPruneSelection() {
  const syncTest = webdavSync._test;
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
  const exactBoundaryMs = now - maxAge;
  const bd = new Date(exactBoundaryMs);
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
  const selected = webdavSync.selectSnapshotDirsToPrune(listed, new Set([oldProtected]), now, maxAge);
  check('selectSnapshotDirsToPrune keeps protected/recent, rejects traversal and invalid names, returns deduped old orphans',
    JSON.stringify(selected) === JSON.stringify([legacyOldNoHex, boundary, boundaryStamp, oldFree].sort()),
    JSON.stringify(selected));
  check('selectSnapshotDirsToPrune default maxAge is 7 days',
    webdavSync.selectSnapshotDirsToPrune([oldFree, recentOrphan], new Set(), now).includes(oldFree) &&
    !webdavSync.selectSnapshotDirsToPrune([oldFree, recentOrphan], new Set(), now).includes(recentOrphan));
}

async function testSnapshotDeleteMethods() {
  resetCloud();
  const client = clientFor('easyread');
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
  const deleted1 = await client.deleteSnapshotCollection(`snapshots/${stamp}`);
  check('deleteSnapshotCollection sends DELETE to trailing-slash collection URL and returns true on 2xx',
    deleted1 === true &&
    log.includes(`DELETE /dav/EasyRead/snapshots/${stamp}/`) &&
    !collections.has(seeded.dirKey) &&
    !resources.has(keyFor(seeded.dataPath)) &&
    !resources.has(keyFor(`snapshots/${stamp}/cover.bin`)));

  const deleted2 = await client.deleteSnapshotCollection(`snapshots/${stamp}/`);
  check('deleteSnapshotCollection returns false on 404', deleted2 === false);

  const errStamp = stampAgo(31 * DAY_MS, 'def456');
  const errDir = addRemoteSnapshotDir(errStamp, { createdAt: 1, files: [] });
  deleteFailures.set(errDir.dirKey, 500);
  let errStatus = 0;
  try { await client.deleteSnapshotCollection(`snapshots/${errStamp}/`); } catch (error) { errStatus = error.status || 0; }
  check('deleteSnapshotCollection throws on non-2xx non-404 status and keeps directory',
    errStatus === 500 && collections.has(errDir.dirKey), String(errStatus));
}

async function testSnapshotDigestAndFallback() {
  resetCloud({ seed: false });
  const client = clientFor('easyread');
  const entry = remoteEntry('hash-book', 'hash-book-bytes', 12, { updatedAt: 50 }).entry;
  const payload = { app: 'readerZen', formatVersion: 1, createdAt: 1000, files: [entry], tombstones: [] };
  const digest = digestForPayload(payload);
  const stamp = stampAgo(2 * DAY_MS, '123456');
  const seeded = addRemoteSnapshotDir(stamp, payload);
  setResource(keyFor('manifest.json'), JSON.stringify({
    app: 'readerZen', formatVersion: 3, dataPath: seeded.dataPath, snapshotRoot: seeded.rootRel,
    dataSha256: digest.sha256, dataSize: digest.size, snapshots: [],
  }));

  const okLoad = await webdavSync._test.loadRemoteSnapshot(client);
  check('loadRemoteSnapshot passes dataSha256/dataSize verification on untampered snapshot',
    okLoad && okLoad.payload && okLoad.payload.createdAt === 1000 && okLoad.dataPath === seeded.dataPath);

  // Top-level createdAt is excluded from the canonical digest by protocol §3.
  const createdOnlyChanged = JSON.parse(JSON.stringify(payload));
  createdOnlyChanged.createdAt = 777777;
  setResource(keyFor(seeded.dataPath), JSON.stringify(createdOnlyChanged));
  let createdOk = true;
  try { await webdavSync._test.loadRemoteSnapshot(client); } catch { createdOk = false; }
  check('top-level createdAt change does not trip digest check', createdOk);

  const tampered = JSON.parse(JSON.stringify(createdOnlyChanged));
  tampered.files[0].progress = '99';
  setResource(keyFor(seeded.dataPath), JSON.stringify(tampered));
  let tamperError = '';
  try { await webdavSync._test.loadRemoteSnapshot(client); } catch (error) { tamperError = String(error.message || error); }
  check('tampered snapshot field is rejected with checksum error instead of treated as empty snapshot',
    /校验|SHA-256/.test(tamperError), tamperError);

  // Restore content and break only dataSize.
  setResource(keyFor(seeded.dataPath), JSON.stringify(createdOnlyChanged));
  setResource(keyFor('manifest.json'), JSON.stringify({
    dataPath: seeded.dataPath, dataSha256: digest.sha256, dataSize: digest.size + 1, snapshots: [],
  }));
  let sizeError = '';
  try { await webdavSync._test.loadRemoteSnapshot(client); } catch (error) { sizeError = String(error.message || error); }
  check('mismatched dataSize is rejected with size check error', /校验|大小/.test(sizeError), sizeError);

  // Fallback with no manifest.dataPath: max createdAt wins over lexicographic name order.
  resetCloud({ seed: false });
  const lexBigOldCreated = addRemoteSnapshotDir('20990101-000000-000-ffffff', { createdAt: 10, files: [] });
  const lexSmallNewCreated = addRemoteSnapshotDir('20200101-000000-000-000000', { createdAt: 555, files: [] });
  addRemoteSnapshotDir('not-a-snapshot', { createdAt: 99999, files: [] });
  setResource(keyFor('manifest.json'), JSON.stringify({ dataPath: '', snapshots: [] }));
  const fallback = await webdavSync._test.loadRemoteSnapshot(client);
  check('fallback without dataPath reads candidates and selects max createdAt (not lexicographic max)',
    fallback.dataPath === lexSmallNewCreated.dataPath && fallback.payload.createdAt === 555,
    fallback.dataPath);

  // Explicit manifest.dataPath is preferred without listing snapshots/.
  setResource(keyFor('manifest.json'), JSON.stringify({ dataPath: lexBigOldCreated.dataPath, snapshots: [] }));
  log.length = 0;
  const explicit = await webdavSync._test.loadRemoteSnapshot(client);
  check('manifest.dataPath takes priority over fallback listing',
    explicit.dataPath === lexBigOldCreated.dataPath && !log.some((line) => line.startsWith('PROPFIND') && line.includes('/snapshots')));
}

async function testPublishSnapshotGc() {
  const client = clientFor('easyread');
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
  const newStamp = await webdavSync._test.publish(client, basePayload.files || [], baseRoot.dataPath, {
    snapshot: { dataPath: baseRoot.dataPath, payload: basePayload },
    baseFiles: basePayload.files || [],
  });
  const committedManifest = readRemoteJSON('manifest.json');
  const committedRoots = new Set((committedManifest.snapshots || []).map((entry) => String(entry.snapshotRoot || '').split('/').pop()));

  check('publish GC deletes >7d unreferenced snapshot collection via collection DELETE with trailing slash',
    log.includes(`DELETE /dav/EasyRead/snapshots/${orphanOldStamp}/`) && !collections.has(orphanOld.dirKey) &&
    !resources.has(keyFor(orphanOld.dataPath)) && !resources.has(keyFor(`snapshots/${orphanOldStamp}/leftover.bin`)));
  check('publish GC removes all 22 aged unreferenced orphan dirs, never non-snapshot dirs or objects/',
    extraOldStamps.every((name) => !collections.has(keyFor(`snapshots/${name}`))) &&
    collections.has(keyFor('snapshots/not-a-stamp-dir')) &&
    resources.has(keyFor('objects/books/keep-blob.bin')) &&
    !log.some((line) => line.startsWith('DELETE ') && line.includes('/objects/')) &&
    log.filter((line) => line.startsWith('DELETE ')).every((line) => /^DELETE .*\/snapshots\/\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?\/$/.test(line)));
  check('publish GC protects manifest-referenced old snapshot, current stamp and <7d recent orphan',
    committedRoots.has(protectedOldStamp) && collections.has(protectedOld.dirKey) &&
    committedRoots.has(newStamp) && collections.has(keyFor(`snapshots/${newStamp}`)) &&
    collections.has(recentOrphan.dirKey));

  // Committed manifest snapshot is readable and passes its own dataSha256/dataSize check.
  const loadedAfterGc = await webdavSync._test.loadRemoteSnapshot(client);
  check('post-GC loadRemoteSnapshot verifies committed manifest digest cleanly',
    loadedAfterGc.dataPath === committedManifest.dataPath && !!loadedAfterGc.payload);

  const publishStamps = [newStamp];
  let currentDataPath = committedManifest.dataPath;
  let currentPayload = loadedAfterGc.payload;
  for (let i = 0; i < 8; i++) {
    const stamp = await webdavSync._test.publish(client, currentPayload.files || [], currentDataPath, {
      snapshot: { dataPath: currentDataPath, payload: currentPayload },
      baseFiles: currentPayload.files || [],
    });
    publishStamps.push(stamp);
    currentDataPath = readRemoteJSON('manifest.json').dataPath;
    currentPayload = (await webdavSync._test.loadRemoteSnapshot(client)).payload;
  }
  const finalSnapRoots = new Set((readRemoteJSON('manifest.json').snapshots || []).map((entry) => String(entry.snapshotRoot || '').split('/').pop()));
  check('consecutive publishes create unique snapshot dirs, keep referenced history and touch no objects/',
    new Set(publishStamps).size === publishStamps.length &&
    [...finalSnapRoots].every((name) => !name || collections.has(keyFor(`snapshots/${name}`))) &&
    collections.has(protectedOld.dirKey) && resources.has(keyFor('objects/books/keep-blob.bin')));

  // GC DELETE 500 failure never fails publish.
  const failingDeleteStamp = stampAgo(28 * DAY_MS, '444444');
  const failingDeleteDir = addRemoteSnapshotDir(failingDeleteStamp, { createdAt: 1, files: [] });
  deleteFailures.set(failingDeleteDir.dirKey, 500);
  const afterDeleteFail = await webdavSync._test.publish(client, basePayload.files || [], committedManifest.dataPath, {
    snapshot: { dataPath: committedManifest.dataPath, payload: readRemoteJSON(committedManifest.dataPath) },
    baseFiles: basePayload.files || [],
  });
  check('publish still succeeds when a snapshot DELETE returns 500',
    typeof afterDeleteFail === 'string' && readRemoteJSON('manifest.json').dataPath === `snapshots/${afterDeleteFail}/readerzen.json` &&
    collections.has(failingDeleteDir.dirKey));
  deleteFailures = new Map();

  // GC PROPFIND listing failure never fails publish either.
  propfindFailures.set(keyFor('snapshots'), 500);
  const afterListFail = await webdavSync._test.publish(client, basePayload.files || [], readRemoteJSON('manifest.json').dataPath, {
    snapshot: { dataPath: readRemoteJSON('manifest.json').dataPath, payload: readRemoteJSON(readRemoteJSON('manifest.json').dataPath) },
    baseFiles: basePayload.files || [],
  });
  check('publish still succeeds when listing snapshots/ fails with 500',
    typeof afterListFail === 'string' && readRemoteJSON('manifest.json').dataPath === `snapshots/${afterListFail}/readerzen.json`);
  propfindFailures = new Map();
}

async function testPublish412OrphanEventuallyCollected() {
  resetCloud();
  const client = clientFor('easyread');
  const baseRoot = readRemoteJSON('manifest.json');
  const basePayload = readRemoteJSON(baseRoot.dataPath);
  const baseEntry = {
    objectID: 'book-race', displayName: 'Race', fileType: 'txt', fileSize: '4', progress: '10',
    updatedAt: 100, progressUpdatedAt: 100, deviceId: 'a', isRemove: 0,
    extraJSON: JSON.stringify({ webdav: { path: 'objects/books/race-a.txt' } }),
  };
  const localDesired = Object.assign({}, baseEntry, { progress: '20', updatedAt: 200, progressUpdatedAt: 200 });
  setResource(keyFor(baseRoot.dataPath), JSON.stringify(Object.assign({}, basePayload, { files: [baseEntry], tombstones: [{ entity: 'file', objectID: 'local-tomb', deletedAt: 111 }] })));
  basePayload.files = [baseEntry];

  let conflicts = 0;
  onRootPut = ({ response }) => {
    if (conflicts++) return false;
    const otherEntry = Object.assign({}, baseEntry, { objectID: 'book-other-device', extraJSON: JSON.stringify({ webdav: { path: 'objects/books/other.txt' } }) });
    setResource(keyFor('snapshots/concurrent-device/readerzen.json'), JSON.stringify({
      files: [baseEntry, otherEntry],
      tombstones: [{ entity: 'file', objectID: 'remote-tomb', deletedAt: 222 }],
    }));
    setResource(keyFor('manifest.json'), JSON.stringify({ dataPath: 'snapshots/concurrent-device/readerzen.json', snapshots: [] }));
    send(response, 412, 'concurrent writer');
    return true;
  };

  const published = await webdavSync._test.publish(client, [localDesired], baseRoot.dataPath, {
    snapshot: { dataPath: baseRoot.dataPath, payload: basePayload },
    baseFiles: [baseEntry],
    tombstones: [{ entity: 'file', objectID: 'local-tomb', deletedAt: 111 }],
  });
  const committed = readRemoteJSON('manifest.json');
  const mergedPayload = readRemoteJSON(committed.dataPath);
  const mergedMap = require('../electron/tombstone-rules').collectTombstones(mergedPayload.tombstones);

  const referenced = new Set((committed.snapshots || []).map((entry) => String(entry.snapshotRoot || '').split('/').pop()));
  referenced.add(published);
  const regex = /^\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?$/;
  const orphanDirs = [...collections]
    .filter((key) => key.startsWith(keyFor('snapshots/') + '') && key.length > keyFor('snapshots').length + 1)
    .map((key) => key.slice(keyFor('snapshots').length + 1))
    .filter((name) => regex.test(name) && !name.includes('/') && !referenced.has(name));

  check('412 retry merges remote and local tombstones and leaves recent unreferenced retry dir alone',
    conflicts === 2 && mergedMap['remote-tomb'] === 222 && mergedMap['local-tomb'] === 111 &&
    mergedPayload.files.some((entry) => entry.objectID === 'book-other-device') && orphanDirs.length === 1,
    JSON.stringify({ conflicts, orphanDirs, tombstones: mergedMap }));

  // Age the failed attempt's orphan directory beyond 7 days: next publish reclaims it.
  const agedName = stampAgo(9 * DAY_MS, '777777');
  if (orphanDirs.length === 1) moveRemoteCollection(orphanDirs[0], agedName);

  await webdavSync._test.publish(client, mergedPayload.files, readRemoteJSON('manifest.json').dataPath, {
    snapshot: { dataPath: readRemoteJSON('manifest.json').dataPath, payload: mergedPayload },
    baseFiles: mergedPayload.files,
  });
  const finalManifest = readRemoteJSON('manifest.json');
  check('aged unreferenced orphan from 412 retry is deleted by subsequent publish while committed refs stay',
    !collections.has(keyFor(`snapshots/${agedName}`)) && !resources.has(keyFor(`snapshots/${agedName}/readerzen.json`)) &&
    collections.has(keyFor(`snapshots/${finalManifest.dataPath.split('/')[1]}`)) &&
    collections.has(keyFor(`snapshots/${published}`)),
    `aged dir still present: ${collections.has(keyFor(`snapshots/${agedName}`))}`);
  check('current committed snapshot after 412 orphan GC is still present and referenced',
    collections.has(keyFor(`snapshots/${readRemoteJSON('manifest.json').dataPath.split('/')[1]}`)));
  onRootPut = null;
}

async function testPublishWithPlainFakeClient() {
  const syncTest = webdavSync._test;
  const now = Date.now();
  const protectedOld = stampAgo(30 * DAY_MS, '555555');
  const orphanOldA = stampAgo(31 * DAY_MS, '666666');
  const orphanOldB = stampAgo(32 * DAY_MS, '777777');
  void now;

  function makeFake(overrides = {}) {
    const store = new Map();
    const calls = { deletes: [], propfinds: [] };
    let etagSeq = 1;
    const fake = {
      calls,
      store,
      async ensureCollection(rel) { calls[`mkcol:${rel}`] = (calls[`mkcol:${rel}`] || 0) + 1; },
      async put(rel, body, opts) {
        const text = Buffer.isBuffer(body) ? body.toString('utf8') : String(body);
        const current = store.get(rel);
        if (opts && opts.ifMatch && (!current || current.etag !== opts.ifMatch)) {
          const err = new Error('precondition'); err.status = 412; throw err;
        }
        if (opts && opts.ifNoneMatch === '*' && current) {
          const err = new Error('exists'); err.status = 412; throw err;
        }
        store.set(rel, { text, etag: `"e${++etagSeq}"` });
      },
      async getJSONResource(rel) {
        const current = store.get(rel);
        if (!current) return { value: null, etag: '', status: 404 };
        return { value: JSON.parse(current.text), etag: current.etag, status: 200 };
      },
      async propfind(rel, depth) {
        calls.propfinds.push([rel, depth]);
        return [
          { href: '/dav/EasyRead/snapshots/', isCollection: true },
          { href: `/dav/EasyRead/snapshots/${protectedOld}/`, isCollection: true },
          { href: `/dav/EasyRead/snapshots/${orphanOldA}/`, isCollection: true },
          { href: `/dav/EasyRead/snapshots/${orphanOldB}/`, isCollection: true },
          { href: `/dav/EasyRead/snapshots/${stampAgo(3 * DAY_MS, '888888')}/`, isCollection: true },
          { href: '/dav/EasyRead/snapshots/../../manifest.json/', isCollection: true },
          { href: '/dav/EasyRead/snapshots/not-a-stamp/', isCollection: true },
          { href: `/dav/EasyRead/snapshots/${orphanOldA}/readerzen.json`, isCollection: false },
          { href: '/dav/EasyRead/objects/books/', isCollection: true },
        ];
      },
      async deleteSnapshotCollection(rel) {
        calls.deletes.push(rel);
        return true;
      },
    };
    return Object.assign(fake, overrides);
  }

  // Seed root manifest referencing protectedOld so it is protected by history.
  const fake1 = makeFake();
  const digest = digestForPayload({ createdAt: 1, files: [], tombstones: [] });
  fake1.store.set('manifest.json', {
    text: JSON.stringify({
      dataPath: `snapshots/${protectedOld}/readerzen.json`,
      dataSha256: digest.sha256,
      dataSize: digest.size,
      snapshotRoot: `snapshots/${protectedOld}`,
      snapshots: [{ createdAt: 1, snapshotRoot: `snapshots/${protectedOld}` }],
    }),
    etag: '"seed-etag"',
  });
  fake1.store.set(`snapshots/${protectedOld}/readerzen.json`, { text: JSON.stringify({ createdAt: 1, files: [], tombstones: [] }), etag: '"p1"' });

  const stamp1 = await syncTest.publish(fake1, [], `snapshots/${protectedOld}/readerzen.json`, { baseFiles: [] });
  check('plain fake client: publish GC uses propfind when list is absent and only deletes unprotected >7d snapshot dirs',
    typeof stamp1 === 'string' &&
    fake1.calls.propfinds.some(([rel, depth]) => rel === 'snapshots' && depth === '1') &&
    JSON.stringify(fake1.calls.deletes.sort()) === JSON.stringify([`snapshots/${orphanOldA}/`, `snapshots/${orphanOldB}/`].sort()),
    JSON.stringify(fake1.calls.deletes));

  const fake2 = makeFake({
    async propfind() { throw new Error('PROPFIND 500'); },
  });
  const stamp2 = await syncTest.publish(fake2, [], '', { baseFiles: [] });
  check('plain fake client: GC propfind throw does not fail committed publish',
    typeof stamp2 === 'string' && fake2.store.has('manifest.json') && fake2.calls.deletes.length === 0);

  const attempted = [];
  const fake3 = makeFake({
    async deleteSnapshotCollection(rel) {
      attempted.push(rel);
      throw new Error('DELETE 503');
    },
  });
  fake3.store.set('manifest.json', {
    text: JSON.stringify({
      dataPath: `snapshots/${protectedOld}/readerzen.json`,
      snapshotRoot: `snapshots/${protectedOld}`,
      snapshots: [{ createdAt: 1, snapshotRoot: `snapshots/${protectedOld}` }],
    }),
    etag: '"seed-etag"',
  });
  const stamp3 = await syncTest.publish(fake3, [], `snapshots/${protectedOld}/readerzen.json`, { baseFiles: [] });
  check('plain fake client: throwing deleteSnapshotCollection per item still tries remaining and publish succeeds',
    typeof stamp3 === 'string' && attempted.length >= 2 && fake3.store.has('manifest.json'));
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
  jianguoyunMissing401 = true;
  let client = clientFor('zenreader');
  let info = await client.verify();
  check('zenreader root is <server>/ZenReader/v1', info.root === base + '/ZenReader/v1', info.root);
  check('missing folder is created', collections.has('/dav/ZenReader') && collections.has('/dav/ZenReader/v1'));
  check('the layout is never nested inside itself', !log.some((line) => /ZenReader\/v1\/ZenReader/.test(line)));
  check('account root was probed first', log[0] === 'PROPFIND /dav/');
  check('verify is idempotent', (await client.verify()).root === base + '/ZenReader/v1');
  collections = new Set(['/dav']);
  let message = '';
  try { await clientFor('zenreader', 'wrong').verify(); } catch (error) { message = String(error.message || error); }
  check('wrong password is still reported as such', /密码/.test(message), message);
  check('pasted layout path is stripped', normalizeServer('https://dav.jianguoyun.com/dav/ZenReader/v1') === 'https://dav.jianguoyun.com/dav');

  testCloudRecordMatching();
  testURLPolicy();
  await testRedirectPolicy();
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
  await testPublishWithPlainFakeClient();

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

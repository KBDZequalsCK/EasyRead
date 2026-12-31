'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { safeStorage } = require('electron');

const { webdav, library, supportDir } = require('./store');
const books = require('./books');
const {
  WebDAVClient,
  LAYOUTS,
  normalizeServer,
  validateServer,
  isPreconditionFailed,
} = require('./webdav-client');
const { canonicalize, sortKeys } = require('./zen-json');
const positionRules = require('./position-rules');
const tombstoneRules = require('./tombstone-rules');
const { textModelFor } = require('./text-model');

const PROVIDERS = {
  jianguoyun: {
    name: '坚果云',
    server: 'https://dav.jianguoyun.com/dav',
    fixed: true,
    hint: '坚果云需要在网页端“安全选项 → 添加应用密码”，不要使用登录密码。',
  },
  nextcloud: {
    name: 'Nextcloud',
    server: 'https://cloud.example.com/remote.php/dav/files/用户名',
    hint: '填账号根目录，登录后可在网页左下角「WebDAV 地址」里复制。',
  },
  infinicloud: {
    name: 'InfiniCLOUD',
    server: 'https://服务器号.teracloud.jp/dav',
    hint: '服务器号在 InfiniCLOUD 的「WebDAV 连接信息」里。',
  },
  synology: {
    name: '群晖',
    server: 'https://群晖地址:5006',
    hint: '先在套件中心装 WebDAV Server，并启用 HTTPS 端口。',
  },
  custom: {
    name: '自定义 WebDAV',
    server: 'https://…',
    hint: '填账号根目录即可，EasyRead 会自己追加云端目录。',
  },
};

const MAX_PUBLISH_ATTEMPTS = 4;
let syncState = { running: false, stage: '', done: 0, total: 0, lastSyncAt: null, message: '' };
let onUpdate = () => {};
let operationTail = Promise.resolve();
let operationActive = false;
let syncQueued = false;
let volatilePassword = '';

function init(options) {
  onUpdate = (options && options.onUpdate) || (() => {});
  syncState.lastSyncAt = webdav.data.settings.lastSyncAt || null;
}

function emit(patch) {
  Object.assign(syncState, patch);
  onUpdate({ state: Object.assign({}, syncState), settings: publicSettings() });
}

function enqueue(operation) {
  const run = operationTail.then(operation, operation);
  operationTail = run.catch(() => {});
  return run;
}

// ------------------------------------------------------------------ settings

function encrypt(plain) {
  if (!plain) return '';
  if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
    throw new Error('系统安全存储不可用，未保存密码；请稍后再试');
  }
  try {
    return 'enc:' + safeStorage.encryptString(plain).toString('base64');
  } catch (error) {
    throw new Error(`无法安全保存密码：${String(error.message || error)}`);
  }
}

function decrypt(stored) {
  if (!stored) return '';
  try {
    if (stored.startsWith('enc:')) {
      if (!safeStorage) return '';
      return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
    }
    // Read legacy values so users can migrate by re-entering their password.
    if (stored.startsWith('raw:')) return Buffer.from(stored.slice(4), 'base64').toString('utf8');
  } catch {
    return '';
  }
  return stored;
}

function clientFor(settings, plainPassword) {
  return new WebDAVClient({
    server: settings.server,
    username: settings.username,
    password: plainPassword !== undefined ? plainPassword : decrypt(settings.password),
    remoteLayout: settings.remoteLayout,
    requestTimeout: settings.requestTimeout,
    idleTimeout: settings.idleTimeout,
  });
}

function publicSettings() {
  const settings = webdav.data.settings;
  return {
    enabled: !!settings.enabled,
    provider: settings.provider || 'jianguoyun',
    server: settings.server || '',
    username: settings.username || '',
    remoteLayout: settings.remoteLayout || 'easyread',
    autoSync: settings.autoSync !== false,
    configured: !!(settings.server && settings.username && (settings.password || volatilePassword)),
    hasPassword: !!(settings.password || volatilePassword),
    lastSyncAt: settings.lastSyncAt || null,
    providers: PROVIDERS,
    lastError: settings.lastError || '',
  };
}

function credentialsChanged(before, patch) {
  const serverChanged = patch.server !== undefined && normalizeServer(patch.server) !== normalizeServer(before.server);
  const userChanged = patch.username !== undefined && String(patch.username).trim() !== String(before.username || '').trim();
  return serverChanged || userChanged;
}

function save(patch) {
  const settings = webdav.data.settings;
  const before = { server: settings.server, username: settings.username };
  const hasNewPassword = !!(patch && patch.password);
  if (credentialsChanged(before, patch || {}) && !hasNewPassword && (settings.password || volatilePassword)) {
    throw new Error('服务器或用户名已变更，请重新输入应用密码');
  }
  const nextServer = normalizeServer(patch.server !== undefined ? patch.server : settings.server);
  if (nextServer) validateServer(nextServer);
  const next = Object.assign({}, settings);
  if (patch.provider && PROVIDERS[patch.provider]) next.provider = patch.provider;
  next.server = nextServer;
  const preset = PROVIDERS[next.provider];
  if (preset && preset.fixed && !next.server) next.server = preset.server;
  if (next.server) validateServer(next.server);
  if (patch.username !== undefined) next.username = String(patch.username).trim();
  if (hasNewPassword) next.password = encrypt(patch.password);
  if (patch.remoteLayout && LAYOUTS[patch.remoteLayout]) next.remoteLayout = patch.remoteLayout;
  if (patch.autoSync !== undefined) next.autoSync = !!patch.autoSync;
  if (patch.enabled !== undefined) next.enabled = !!patch.enabled;
  next.lastError = '';
  Object.assign(settings, next);
  if (hasNewPassword) volatilePassword = '';
  try {
    webdav.save();
  } catch (error) {
    settings.lastError = `设置保存失败：${String(error.message || error)}`;
    throw error;
  }
  emit({});
  return publicSettings();
}

// ------------------------------------------------------------------ helpers

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

const SNAPSHOT_NAME_RE = /^\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?$/;
const SNAPSHOT_MAX_AGE_MS = 7 * 24 * 3600 * 1000;

function snapshotStamp(date = new Date()) {
  const pad = (value, width) => String(value).padStart(width, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}-` +
    `${pad(date.getUTCHours(), 2)}${pad(date.getUTCMinutes(), 2)}${pad(date.getUTCSeconds(), 2)}-` +
    `${pad(date.getUTCMilliseconds(), 3)}-${crypto.randomBytes(3).toString('hex')}`
  );
}

/** Parse a snapshot directory stamp's date-time part strictly as UTC. */
function snapshotTimeFromName(name) {
  const match = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})(?:-[0-9a-fA-F]+)?$/.exec(String(name || ''));
  if (!match) return NaN;
  const [year, month, day, hour, minute, second, ms] = match.slice(1).map(Number);
  const time = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const d = new Date(time);
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day ||
    d.getUTCHours() !== hour ||
    d.getUTCMinutes() !== minute ||
    d.getUTCSeconds() !== second ||
    d.getUTCMilliseconds() !== ms
  ) {
    return NaN;
  }
  if (time <= 0 || year < 1970) return NaN;
  return time;
}

/**
 * Pure selection of snapshot directory names that are safe to prune:
 * strict stamp names only (never `..`, nested paths or objects/), not in the
 * protected set, and at least `maxAgeMs` old measured from UTC stamp time.
 */
function selectSnapshotDirsToPrune(listed, protectedSet, now = Date.now(), maxAgeMs = SNAPSHOT_MAX_AGE_MS) {
  const protectedNames =
    protectedSet instanceof Set
      ? protectedSet
      : new Set(Array.isArray(protectedSet) ? protectedSet : []);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const ageLimit = Number(maxAgeMs);
  const result = new Set();
  if (!Number.isFinite(nowMs) || !Number.isFinite(ageLimit) || ageLimit < 0) return [];

  for (const name of Array.isArray(listed) ? listed : []) {
    if (typeof name !== 'string' || !SNAPSHOT_NAME_RE.test(name) || !Number.isFinite(snapshotTimeFromName(name))) continue;
    if (protectedNames.has(name)) continue;
    const stampTime = snapshotTimeFromName(name);
    if (!Number.isFinite(stampTime)) continue;
    if (nowMs - stampTime >= ageLimit) result.add(name);
  }
  return [...result].sort();
}

/** Extract one-level snapshot child directory names from PROPFIND items. */
function snapshotChildNames(items) {
  const names = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || item.isCollection === false) continue;
    const raw = typeof item === 'string' ? item : String(item.href || item.name || '');
    if (!raw) continue;
    let clean = raw.split(/[?#]/)[0].replace(/\/+$/, '');
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(clean)) {
      try {
        clean = new URL(clean).pathname.replace(/\/+$/, '');
      } catch {
        continue;
      }
    }
    const segments = clean.split('/').filter(Boolean);
    if (!segments.length) continue;
    if (segments.length === 1) {
      if (!raw.includes('/') && SNAPSHOT_NAME_RE.test(segments[0]) && Number.isFinite(snapshotTimeFromName(segments[0]))) names.add(segments[0]);
      continue;
    }
    const name = segments[segments.length - 1];
    if (segments[segments.length - 2] === 'snapshots' && SNAPSHOT_NAME_RE.test(name) && Number.isFinite(snapshotTimeFromName(name))) names.add(name);
  }
  return [...names];
}

async function listSnapshotCollection(client, relative) {
  if (typeof client.list === 'function') return client.list(relative);
  return client.propfind(relative, '1');
}

/**
 * Best-effort GC of unreferenced snapshot directories older than maxAgeMs.
 * Referenced directories (manifest.snapshots / snapshotRoot / current stamp)
 * are protected regardless of age; recent orphans are left for a later run.
 */
async function cleanupOldSnapshots(client, protectedNames, options = {}) {
  const now = options.now !== undefined ? options.now : Date.now();
  const maxAgeMs = options.maxAgeMs !== undefined ? options.maxAgeMs : SNAPSHOT_MAX_AGE_MS;
  const items = await listSnapshotCollection(client, 'snapshots');
  const names = snapshotChildNames(items);
  const targets = selectSnapshotDirsToPrune(names, protectedNames, now, maxAgeMs);
  if (typeof client.deleteSnapshotCollection !== 'function') return [];
  const deleted = [];
  for (const name of targets) {
    try {
      if (await client.deleteSnapshotCollection(`snapshots/${name}/`)) deleted.push(name);
    } catch {
      /* one undeletable snapshot never blocks the rest or the sync */
    }
  }
  return deleted;
}

function accountKey(settings) {
  const server = normalizeServer(settings.server) + '/';
  return sha256(Buffer.from(`${server}|${settings.username}`, 'utf8'));
}

function deviceId() {
  const settings = webdav.data.settings;
  if (!settings.deviceId || !/^[a-f0-9-]{16,64}$/i.test(settings.deviceId)) {
    settings.deviceId = crypto.randomUUID();
    webdav.save();
  }
  return settings.deviceId;
}

function payloadDigest(payload) {
  const copy = Object.assign({}, payload);
  delete copy.createdAt;
  const buffer = Buffer.from(canonicalize(copy), 'utf8');
  return { sha256: sha256(buffer), size: buffer.length };
}

function normalizeName(value) {
  return String(value || '').toLowerCase().replace(/[\s\-_·:：,.，。()（）\[\]【】]/g, '');
}

function displayNameFor(book) {
  let name = book.title || path.basename(book.path, path.extname(book.path));
  if (book.author && !normalizeName(name).includes(normalizeName(book.author))) name += ` (${book.author})`;
  return name;
}

function localDownloadDir() {
  const dir = path.join(supportDir(), 'CloudBooks');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cloudPath(filePath) {
  const dir = localDownloadDir();
  const resolved = path.resolve(filePath || '');
  return resolved === dir || resolved.startsWith(dir + path.sep);
}

function recordFailure(result, label, error) {
  const failure = { name: String(label || '未命名项目'), error: String(error.message || error) };
  result.failures.push(failure);
  result.failureDetails.push(failure);
  result.lastError = `${failure.name}：${failure.error}`;
  return failure;
}

function persistLibrary() {
  try {
    library.save();
  } catch (error) {
    throw new Error(`本地书库保存失败：${String(error.message || error)}`);
  }
}

function persistSettings(settings) {
  try {
    webdav.save();
  } catch (error) {
    throw new Error(`同步状态保存失败：${String(error.message || error)}`);
  }
}

/**
 * Record that the cloud has confirmed these entries. Only a confirmed record
 * can later be recognised as deleted on the other side; see applyVanishedEntries.
 */
function markCloudSeen(files) {
  const seen = new Set(
    (Array.isArray(files) ? files : [])
      .map((entry) => String(entry.objectID || '').toLowerCase())
      .filter(Boolean)
  );
  if (!seen.size) return;
  const now = Date.now();
  let changed = false;
  for (const book of library.data.books) {
    const id = String(book.objectID || '').toLowerCase();
    if (!id || !seen.has(id) || Number(book.cloudSeenAt || 0)) continue;
    book.cloudSeenAt = now;
    changed = true;
  }
  if (changed) persistLibrary();
}

// ------------------------------------------------------------------ remote snapshot

async function test(settingsOverride) {
  const overrides = settingsOverride || {};
  const settings = Object.assign({}, webdav.data.settings, overrides);
  const hasNewPassword = Object.prototype.hasOwnProperty.call(overrides, 'password') && !!overrides.password;
  if (credentialsChanged(webdav.data.settings, overrides) && !hasNewPassword && webdav.data.settings.password) {
    return { ok: false, error: '服务器或用户名已变更，请重新输入应用密码' };
  }
  try {
    validateServer(settings.server);
    const password = hasNewPassword ? overrides.password : decrypt(settings.password);
    if (!settings.server || !settings.username || !password) {
      return { ok: false, error: '请先填写服务器地址、账号和应用密码' };
    }
    const client = clientFor(settings, password);
    const info = await client.verify();
    return { ok: true, items: info.items, root: info.root };
  } catch (error) {
    return { ok: false, error: String(error.message || error) };
  }
}

function verifySnapshotDigest(payload, manifest, dataPath) {
  if (!manifest || typeof manifest !== 'object') return;
  const expectedSha = typeof manifest.dataSha256 === 'string' ? manifest.dataSha256.trim().toLowerCase() : '';
  const hasSize = manifest.dataSize !== undefined && manifest.dataSize !== null && manifest.dataSize !== '';
  if (!expectedSha && !hasSize) return;
  const actual = payloadDigest(payload);
  if (expectedSha && actual.sha256 !== expectedSha) {
    throw new Error(`云端快照内容校验失败（SHA-256 不匹配）：${dataPath}`);
  }
  if (hasSize && Number(manifest.dataSize) !== actual.size) {
    throw new Error(`云端快照大小校验失败：${dataPath}`);
  }
}

async function readSnapshotAt(client, dataPath, expectedManifest) {
  const resource = await client.getJSONResource(dataPath);
  if (!resource.value) {
    const error = new Error(`云端快照不存在：${dataPath}`);
    error.status = 404;
    throw error;
  }
  if (typeof resource.value !== 'object' || Array.isArray(resource.value)) {
    throw new Error(`云端快照正文结构无效：${dataPath}`);
  }
  if (expectedManifest) verifySnapshotDigest(resource.value, expectedManifest, dataPath);
  return { payload: resource.value, dataPath, etag: resource.etag };
}

/** Only an explicit manifest 404 means a new, empty cloud library. */
async function loadRemoteSnapshot(client) {
  const resource = await client.getJSONResource('manifest.json');
  const manifest = resource.value;
  if (manifest !== null && (typeof manifest !== 'object' || Array.isArray(manifest))) {
    throw new Error('云端 manifest.json 结构无效');
  }
  const dataPath = manifest && typeof manifest.dataPath === 'string' ? manifest.dataPath : '';
  if (!dataPath) {
    // No dataPath in manifest: pick by snapshot payload createdAt, never by
    // directory-name sort order (UTC stamp names can disagree with createdAt).
    const items = await listSnapshotCollection(client, 'snapshots');
    const names = snapshotChildNames(items);
    let best = null;
    for (const name of names) {
      const candidatePath = `snapshots/${name}/readerzen.json`;
      let candidate;
      try {
        candidate = await readSnapshotAt(client, candidatePath);
      } catch (error) {
        if (error && error.status === 404) continue;
        throw error;
      }
      const createdAt = Number(candidate.payload.createdAt) || 0;
      if (!best || createdAt > best.createdAt) {
        best = { createdAt, snapshot: candidate };
      }
    }
    if (!best) return { payload: null, manifest: manifest || null, manifestEtag: resource.etag, dataPath: '' };
    return {
      payload: best.snapshot.payload,
      manifest: manifest || null,
      manifestEtag: resource.etag,
      dataPath: best.snapshot.dataPath,
      dataEtag: best.snapshot.etag,
    };
  }
  const snapshot = await readSnapshotAt(client, dataPath, manifest && manifest.dataPath === dataPath ? manifest : null);
  return {
    payload: snapshot.payload,
    manifest: manifest || null,
    manifestEtag: resource.etag,
    dataPath,
    dataEtag: snapshot.etag,
  };
}

function entryExtra(entry) {
  let extra = entry && entry.extraJSON;
  if (typeof extra === 'string') {
    try {
      extra = JSON.parse(extra);
    } catch {
      extra = null;
    }
  }
  return extra && typeof extra === 'object' ? extra : {};
}

/**
 * The paths that may be deleted when a book is removed from the cloud.
 *
 * The blob is content-addressed, so two entries can point at the same file.
 * The file may only go once no live entry needs it any more.
 *
 * The rule is defined by packages/spec/fixtures/deletion-semantics.json;
 * every platform implements the same one and is checked against the same
 * vectors.
 */
function resolveDeletions(files, deleteObjectID) {
  const deletedPaths = [];
  const keptPaths = [];
  if (!deleteObjectID) return { deletedPaths, keptPaths };
  const seen = new Set();
  for (const entry of Array.isArray(files) ? files : []) {
    if (!entry || String(entry.objectID || '') !== deleteObjectID) continue;
    const path = blobPath(entry);
    if (!path || seen.has(path)) continue;
    seen.add(path);
    const stillReferenced = (Array.isArray(files) ? files : []).some(
      (other) =>
        other &&
        String(other.objectID || '') !== deleteObjectID &&
        Number(other.isRemove || 0) === 0 &&
        blobPath(other) === path
    );
    if (stillReferenced) keptPaths.push(path);
    else deletedPaths.push(path);
  }
  return { deletedPaths, keptPaths };
}

/**
 * The path of the file a snapshot entry points at, but only when it is one
 * this client may touch: below objects/, and without a ".." segment.
 *
 * Unlike entryObjectPath, which falls back to guessing a name from the
 * objectID, this returns '' when the entry records no path. A deletion must
 * never guess where a file is.
 */
function blobPath(entry) {
  const extra = entryExtra(entry);
  const raw = extra && extra.webdav ? extra.webdav.path : '';
  const path = typeof raw === 'string' ? raw.trim() : '';
  if (!path.startsWith('objects/') || path.includes('..')) return '';
  return path;
}

function entryObjectPath(entry) {
  const extra = entryExtra(entry);
  if (extra.webdav && extra.webdav.path) return extra.webdav.path;
  const id = entry.objectID || '';
  const type = String(entry.fileType || '').toLowerCase();
  return id ? `objects/books/${id}${type ? '.' + type : ''}` : '';
}

function entrySha256(entry) {
  const extra = entryExtra(entry);
  const digest = extra.webdav && extra.webdav.sha256;
  if (digest && /^[a-f0-9]{64}$/i.test(String(digest))) return String(digest).toLowerCase();
  const name = path.basename(entryObjectPath(entry)).split('.')[0];
  return /^[a-f0-9]{64}$/i.test(name) ? name.toLowerCase() : '';
}

function hasEntrySize(entry) {
  return entry && entry.fileSize !== undefined && entry.fileSize !== null && entry.fileSize !== '' &&
    Number.isFinite(Number(entry.fileSize)) && Number(entry.fileSize) >= 0;
}

function entrySize(entry) {
  const value = Number(entry.fileSize || 0);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function isRemovedEntry(entry) {
  if (!entry) return false;
  const value = Number(entry.isRemove);
  return Number.isFinite(value) && value !== 0;
}

function entryTime(entry) {
  const value = Number(entry && entry.updatedAt);
  return Number.isFinite(value) ? Math.trunc(value) : 0;
}

/**
 * Local character/page fraction in [0, 1] — the coordinate this device's reader
 * uses (`textProgress` for text, `(page - 1) / (pages - 1)` for PDF).
 */
function localCharFraction(book) {
  const raw = book && book.textProgress !== undefined && book.textProgress !== null
    ? book.textProgress
    : (book ? book.progress : 0);
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 1);
}

function localPercent(book) {
  return Math.round(localCharFraction(book) * 100 * 10000) / 10000;
}

function pageCountOf(book) {
  const count = Number(book && book.pageCount);
  return Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
}

/** Shelf-displayed cloud percent (0..1 fraction for positionPayload), or -1. */
function shownPercentOf(book) {
  if (book && book.positionSource === 'cloud' &&
    typeof book.zenProgress === 'number' && Number.isFinite(book.zenProgress) && book.zenProgress >= 0) {
    return book.zenProgress / 100;
  }
  return -1;
}

/**
 * Convert a cloud entry's position into this device's local fraction using the
 * shared rules (PROTOCOL.md §2.4): readPage for PDF, chapter-weighted percent
 * plus the readText snippet for text formats.
 */
async function remoteLocalFractionFor(book, entry) {
  const format = String(entry.fileType || (book && book.format) || '').toUpperCase();
  const percent = positionRules.zenPercent(entry);
  if (percent < 0) return 0;
  let model = null;
  if (format !== 'PDF' && format !== 'CBZ' && percent > 0 && percent < 100 && book && book.path) {
    model = await textModelFor(book);
  }
  return positionRules.remotePosition(format, pageCountOf(book), entry, percent, model);
}

/** Compute the position fields to publish for a local book. */
async function localPushPositionFor(book) {
  const format = String(book.format || '').toUpperCase();
  const local = localCharFraction(book);
  const model = format === 'PDF' || format === 'CBZ' ? null : await textModelFor(book);
  const locatorText = book.positionSource === 'local' && typeof book.anchorText === 'string' ? book.anchorText : '';
  const locatorProgress = typeof book.textProgress === 'number' && Number.isFinite(book.textProgress)
    ? book.textProgress
    : -1;
  const payload = positionRules.positionPayload({
    format,
    pageCount: pageCountOf(book),
    progress: local,
    locatorText,
    locatorProgress,
    shownPercent: shownPercentOf(book),
  }, model);
  const fallbackPercent = shownPercentOf(book) >= 0 ? shownPercentOf(book) * 100 : local * 100;
  const percent = payload !== null ? payload.percent : fallbackPercent;
  return { format, payload, percent: Math.min(Math.max(percent, 0), 100), local };
}

/** Write position fields into a snapshot entry following the shared field rules. */
function writePositionToEntry(entry, posInfo, now, id) {
  if (posInfo.payload !== null) {
    entry.progress = positionRules.percentString(posInfo.payload.percent);
    if (posInfo.format === 'PDF' || posInfo.format === 'CBZ') {
      entry.readPage = posInfo.payload.readPage;
    } else {
      entry.readChapter = posInfo.payload.readChapter;
      entry.readPage = posInfo.payload.readPage;
      if (posInfo.payload.readText && posInfo.payload.readText.length > 0) {
        entry.readText = posInfo.payload.readText;
      }
    }
  } else {
    entry.progress = positionRules.percentString(posInfo.percent);
  }
  entry.updatedAt = now;
  entry.progressUpdatedAt = now;
  entry.lastOpenDate = now;
  entry.isReadOver = posInfo.local >= 0.995 ? 1 : 0;
  entry.deviceId = id;
  entry.progressDeviceId = id;
}

function pushLocalToEntry(book, entry, posInfo, now, id) {
  writePositionToEntry(entry, posInfo, now, id);
  book.zenProgress = posInfo.percent;
}

function entryKey(entry) {
  if (!entry) return '';
  if (entry.objectID) return `id:${String(entry.objectID).toLowerCase()}`;
  const remotePath = entryObjectPath(entry);
  if (remotePath) return `path:${remotePath}`;
  const digest = entrySha256(entry);
  if (digest) return `sha:${digest}:${String(entry.fileType || '').toLowerCase()}`;
  return '';
}

function uniqueKey(items, key) {
  if (!key) return null;
  const matches = items.filter((item) => entryKey(item) === key);
  return matches.length === 1 ? matches[0] : null;
}

function matchLocalBook(entry) {
  const type = String(entry.fileType || '').toLowerCase();
  const objectID = String(entry.objectID || '');
  const remotePath = entryObjectPath(entry);
  const digest = entrySha256(entry);
  if (objectID) {
    const matches = library.data.books.filter(
      (book) => book.source === 'webdav' && String(book.objectID || '') === objectID
    );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return null;
  }
  if (remotePath) {
    const matches = library.data.books.filter(
      (book) => book.source === 'webdav' && String(book.remotePath || '') === remotePath
    );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return null;
  }
  if (digest) {
    const matches = library.data.books.filter(
      (book) => book.source === 'webdav' && String(book.sha256 || '').toLowerCase() === digest
    );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return null;
  }

  // Title is a last-resort migration path only. Ambiguous titles never bind.
  const display = String(entry.displayName || '');
  const title = String(entry.title || display.split(' (')[0] || '');
  const size = entrySize(entry);
  const candidates = library.data.books.filter((book) => {
    if (String(book.format || '').toLowerCase() !== type) return false;
    if (normalizeName(book.title) !== normalizeName(title)) return false;
    if (size) {
      try {
        if (fs.statSync(book.path).size !== size) return false;
      } catch {
        // A missing cloud download is exactly what this matcher must find;
        // missing folder imports cannot provide a reliable size match.
        if (book.source !== 'webdav') return false;
      }
    }
    return true;
  });
  return candidates.length === 1 ? candidates[0] : null;
}

/**
 * A cloud tombstone (`isRemove: 1`) means another device deleted the book.
 * Only hard identities may bind a tombstone — the title fallback used for
 * migration matching is far too weak to justify destroying local data, and
 * only cloud-linked books can ever have a remote counterpart.
 */
function matchTombstone(entry) {
  const objectID = String(entry.objectID || '');
  const remotePath = entryObjectPath(entry);
  const digest = entrySha256(entry);
  const checks = [];
  if (objectID) checks.push((book) => String(book.objectID || '') === objectID);
  if (remotePath) checks.push((book) => String(book.remotePath || '') === remotePath);
  if (digest) checks.push((book) => String(book.sha256 || '').toLowerCase() === digest);
  for (const check of checks) {
    const matches = library.data.books.filter((book) => book.source === 'webdav' && check(book));
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return null;
  }
  return null;
}

/** Drop one local record and its CloudBooks copy. */
function dropLocalBook(book) {
  const index = library.data.books.indexOf(book);
  if (index < 0) return false;
  library.data.books.splice(index, 1);
  if (book.path && cloudPath(book.path)) {
    try {
      if (fs.existsSync(book.path)) fs.unlinkSync(book.path);
    } catch {
      // The library record is gone either way; a stray file is harmless.
    }
  }
  return true;
}

/**
 * Apply remote deletions locally. Without this the surviving local copy is
 * re-uploaded on the next sync (resurrecting the book everywhere) or fails
 * with HTTP 409 when the other device pruned the objects collection.
 */
function applyRemoteRemovals(files, result) {
  const tombstones = (Array.isArray(files) ? files : []).filter(isRemovedEntry);
  if (!tombstones.length) return 0;
  let removed = 0;
  for (const entry of tombstones) {
    const book = matchTombstone(entry);
    if (!book) continue;
    if (dropLocalBook(book)) removed += 1;
  }
  if (removed) {
    persistLibrary();
    if (result) result.removed = (result.removed || 0) + removed;
  }
  return removed;
}

/**
 * Apply the `tombstones` array: records that survive after a `files` tombstone
 * has been purged by another device. Only cloud-linked records and hard
 * identities (objectID, or the hard identity of a tombstoned entry) may remove
 * a local book — never a title guess.
 */
function applyTombstoneArray(payload, result) {
  const list = payload && Array.isArray(payload.tombstones) ? payload.tombstones : [];
  const ids = tombstoneRules.collectTombstones(list);
  const all = payload && Array.isArray(payload.files) ? payload.files : [];
  const toDrop = [];

  for (const entry of all) {
    if (!entry) continue;
    const objectID = String(entry.objectID || '').trim();
    if (objectID && tombstoneRules.isTombstoned(ids, objectID, entryTime(entry))) {
      const book = matchTombstone(entry);
      if (book && !toDrop.includes(book)) toDrop.push(book);
    }
  }

  for (const book of library.data.books) {
    if (!book || book.source !== 'webdav') continue;
    const objectID = String(book.objectID || '').trim();
    if (!objectID || !Object.prototype.hasOwnProperty.call(ids, objectID)) continue;
    let latestUpdatedAt = 0;
    for (const entry of all) {
      if (!entry || String(entry.objectID || '').trim() !== objectID) continue;
      latestUpdatedAt = Math.max(latestUpdatedAt, entryTime(entry));
    }
    if (tombstoneRules.isTombstoned(ids, objectID, latestUpdatedAt) && !toDrop.includes(book)) {
      toDrop.push(book);
    }
  }

  let removed = 0;
  for (const book of toDrop) {
    if (dropLocalBook(book)) removed += 1;
  }
  if (removed) {
    persistLibrary();
    if (result) result.removed = (result.removed || 0) + removed;
  }
  return removed;
}

/** Every identity a local record could be recognised by in a snapshot. */
function localIdentities(book) {
  const keys = [];
  if (book.objectID) keys.push(`id:${String(book.objectID).toLowerCase()}`);
  if (book.remotePath) keys.push(`path:${book.remotePath}`);
  if (book.sha256) keys.push(`sha:${String(book.sha256).toLowerCase()}:${String(book.format || '').toLowerCase()}`);
  return keys;
}

/**
 * Some clients rebuild the whole snapshot from their own library instead of
 * publishing a merge, so a tombstone written moments earlier can vanish and
 * take the deletion record with it. A local record that no longer appears in
 * the snapshot — neither live nor tombstoned — is therefore treated as deleted.
 *
 * The sweep is gated on the snapshot still describing this same library: at
 * least one remaining local record must appear in it. An empty or foreign list
 * is a broken publish, and mass-deleting the user's shelf to match it would be
 * far worse than the duplicate it prevents.
 */
function applyVanishedEntries(files, result) {
  const all = Array.isArray(files) ? files : [];
  const localCloud = library.data.books.filter((book) => book.source === 'webdav');
  if (!all.length || !localCloud.length) return { removed: 0, skipped: 0 };

  const known = new Set();
  for (const entry of all) {
    const key = entryKey(entry);
    if (key) known.add(key);
  }
  const anchored = localCloud.some((book) => localIdentities(book).some((key) => known.has(key)));
  if (!anchored) {
    const skipped = localCloud.filter((book) => localIdentities(book).length).length;
    if (result && skipped) result.skipped = (result.skipped || 0) + skipped;
    return { removed: 0, skipped };
  }

  let removed = 0;
  for (const book of localCloud.slice()) {
    // Only a record that was confirmed in the cloud at least once can have been
    // deleted there. A book whose upload never reached the manifest is absent
    // for a very different reason, and must survive to be uploaded again.
    if (!Number(book.cloudSeenAt || 0)) continue;
    const identities = localIdentities(book);
    // A record without any identity cannot be judged; never delete it blindly.
    if (!identities.length) continue;
    if (identities.some((key) => known.has(key))) continue;
    if (dropLocalBook(book)) removed += 1;
  }
  if (removed) {
    persistLibrary();
    if (result) result.vanished = (result.vanished || 0) + removed;
  }
  return { removed, skipped: 0 };
}

/**
 * Timestamped local edits may intentionally move backwards. Legacy records
 * without local timestamps retain the old monotonic cloud-only behaviour.
 */
function entryAnchorText(entry) {
  return String((entry && (entry.readText || entry.anchorText)) || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^\d+$/.test(line))
    .join(' ')
    .slice(0, 160);
}

function applyCloudPosition(book, percent, entry = {}, localFraction) {
  if (!(percent >= 0)) return false;
  const previous = Number(book.zenProgress !== null && book.zenProgress !== undefined ? book.zenProgress : localPercent(book));
  const localAt = Number(book.progressUpdatedAt || 0);
  const remoteAt = Number(entry.progressUpdatedAt || entry.updatedAt || 0);
  const remoteDevice = String(entry.deviceId || entry.progressDeviceId || '');
  if (localAt && remoteAt) {
    if (localAt > remoteAt) return false;
    if (localAt === remoteAt && remoteDevice && String(book.deviceId || '') >= remoteDevice && previous >= percent) return false;
  } else if (percent <= previous) {
    return false;
  }
  if (percent === previous && localAt === remoteAt) return false;
  const fraction = typeof localFraction === 'number' && Number.isFinite(localFraction)
    ? Math.min(Math.max(localFraction, 0), 1)
    : percent / 100;
  book.zenProgress = percent;
  book.progress = fraction;
  book.textProgress = fraction;
  book.positionSource = 'cloud';
  const cloudAnchor = entryAnchorText(entry);
  if (String(book.format || '').toUpperCase() === 'PDF') {
    book.cloudAnchorText = '';
    const readPage = Number(entry.readPage);
    if (Number.isFinite(readPage) && readPage >= 0) book.pageNumber = Math.trunc(readPage) + 1;
  } else if (cloudAnchor) {
    book.cloudAnchorText = cloudAnchor;
  }
  // A stale local page number must never override a position that just arrived
  // from the cloud: force the reader's anchor / fraction restore path.
  book.layoutKey = '';
  book.progressUpdatedAt = remoteAt || Date.now();
  book.deviceId = remoteDevice || book.deviceId || '';
  return true;
}

// ------------------------------------------------------------------ download

async function inspectLocalFile(book, entry, remote) {
  if (!book || !book.path) return { usable: false, reason: 'missing' };
  let stat;
  try {
    stat = fs.statSync(book.path);
    if (!stat.isFile()) return { usable: false, reason: 'missing' };
  } catch {
    return { usable: false, reason: 'missing' };
  }
  const expectedSize = remote && remote.size ? remote.size : entrySize(entry);
  const sizeKnown = (remote && remote.size) || hasEntrySize(entry);
  if (sizeKnown && stat.size !== expectedSize) return { usable: false, reason: 'size' };
  const expectedSha = (remote && remote.sha256) || entrySha256(entry);
  if (expectedSha) {
    const actual = await sha256File(book.path);
    if (actual.toLowerCase() !== expectedSha) return { usable: false, reason: 'sha256', actualSha256: actual };
  }
  return { usable: true, size: stat.size, sha256: expectedSha || '' };
}

function safeRemoteName(remotePath, entry) {
  const base = path.basename(remotePath);
  if (!base || base === '.' || base === '..' || /[\\/\0]/.test(base)) throw new Error('云端文件路径无效');
  const type = String(entry.fileType || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return type && path.extname(base).toLowerCase() !== `.${type}` ? `${base}.${type}` : base;
}

/** objectID → manifest index entry, which some clients refresh before the snapshot. */
function manifestIndex(manifest) {
  const map = new Map();
  const books = manifest && Array.isArray(manifest.books) ? manifest.books : [];
  for (const item of books) {
    const id = String((item && item.objectID) || '').toLowerCase();
    if (id) map.set(id, item);
  }
  return map;
}

/**
 * Resolve the object a snapshot entry points at.
 *
 * A client that replaces a book's file is supposed to update both the entry's
 * `extraJSON.webdav.path` and the manifest index. Some only update the index and
 * `fileSize`, leaving the entry pointing at the previous object — downloading it
 * then fails the size/SHA check for good. When the index agrees with the entry's
 * declared size but disagrees with its pointer, the pointer is the stale part.
 */
function remoteObjectFor(entry, index) {
  const own = { path: entryObjectPath(entry), sha256: entrySha256(entry), size: entrySize(entry) };
  const item = index ? index.get(String(entry.objectID || '').toLowerCase()) : null;
  if (!item || !item.remotePath || item.available === false) return own;
  const size = Number(item.size || 0);
  const sha = String(item.sha256 || '').toLowerCase();
  if (!size || size !== own.size) return own;
  if (item.remotePath === own.path && (!sha || sha === own.sha256)) return own;
  try {
    safeRemoteName(item.remotePath, entry);
  } catch {
    return own;
  }
  return { path: item.remotePath, sha256: sha || own.sha256, size };
}

/** Point a stale entry at the object the manifest index already advertises. */
function repairEntryObject(entry, index) {
  const remote = remoteObjectFor(entry, index);
  if (!remote.path || remote.path === entryObjectPath(entry)) return false;
  let extra;
  try {
    extra = JSON.parse(entry.extraJSON || '{}');
  } catch {
    return false;
  }
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return false;
  const webdav = extra.webdav && typeof extra.webdav === 'object' ? extra.webdav : (extra.webdav = {});
  webdav.path = remote.path;
  if (remote.sha256) webdav.sha256 = remote.sha256;
  webdav.syncedAt = Date.now();
  entry.extraJSON = JSON.stringify(extra);
  if (remote.size) entry.fileSize = String(remote.size);
  return true;
}

// ------------------------------------------------------------ local file names

const LOCAL_STEM_MAX = 70;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const CONTENT_ADDRESSED_NAME = /^[0-9a-f]{64}(\.[a-z0-9]+)?$/i;

/** Books live on the server under their content hash; locally they get a title. */
function localFileParts(entry) {
  let stem = String(entry.displayName || entry.author || '')
    .replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[. ]+|[. ]+$/, '');
  if (!stem) stem = String(entry.objectID || '未命名').slice(0, 8);
  if (WINDOWS_RESERVED_NAME.test(stem)) stem = `_${stem}`;
  if (stem.length > LOCAL_STEM_MAX) stem = stem.slice(0, LOCAL_STEM_MAX).replace(/[. ]+$/, '');
  const type = String(entry.fileType || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return { stem, ext: type ? `.${type}` : '' };
}

function nameOwnedByOther(full, bookId) {
  const resolved = path.resolve(full);
  return library.data.books.some(
    (book) => book.id !== bookId && path.resolve(book.path || '') === resolved
  );
}

/** First readable name no other record has claimed; `(2)`, `(3)`… on collisions. */
function localNameFor(entry, bookId) {
  const dir = localDownloadDir();
  const { stem, ext } = localFileParts(entry);
  for (let index = 1; index < 100; index += 1) {
    const name = index === 1 ? `${stem}${ext}` : `${stem} (${index})${ext}`;
    if (!nameOwnedByOther(path.join(dir, name), bookId)) return name;
  }
  return `${stem} (${String(entrySha256(entry) || crypto.randomBytes(4).toString('hex')).slice(0, 8)})${ext}`;
}

/** Like localNameFor, but the name must also be unused on disk. */
function freeLocalName(entry, bookId) {
  const dir = localDownloadDir();
  const { stem, ext } = localFileParts(entry);
  for (let index = 2; index < 100; index += 1) {
    const name = `${stem} (${index})${ext}`;
    const full = path.join(dir, name);
    if (!fs.existsSync(full) && !nameOwnedByOther(full, bookId)) return name;
  }
  return `${stem} (${String(entrySha256(entry) || crypto.randomBytes(4).toString('hex')).slice(0, 8)})${ext}`;
}

/**
 * CloudBooks used to mirror the content-addressed remote names, which say
 * nothing in Explorer. Rename such a file to the book's own name; a book the
 * reader holds open keeps its old name until the next sync retries.
 */
function renameToReadableName(book, entry) {
  if (!book || !book.path || !cloudPath(book.path)) return;
  if (!CONTENT_ADDRESSED_NAME.test(path.basename(book.path))) return;
  const target = path.join(localDownloadDir(), localNameFor(entry, book.id));
  if (path.resolve(target) === path.resolve(book.path)) return;
  try {
    if (fs.existsSync(target)) return;
    const previous = path.resolve(book.path);
    fs.renameSync(book.path, target);
    book.path = target;
    // A folder import may alias the very same file; keep it pointing at it
    // instead of leaving a record whose path no longer exists.
    for (const other of library.data.books) {
      if (other === book || !other.path) continue;
      if (path.resolve(other.path) === previous) other.path = target;
    }
  } catch {
    // Locked or blocked; the next sync tries again.
  }
}

async function materializeDownload(client, remotePath, target, expected) {
  const tmp = path.join(
    path.dirname(target),
    `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`
  );
  try {
    const info = await client.downloadToFile(remotePath, tmp, {
      expectedSize: expected.size !== null && expected.size !== undefined ? expected.size : undefined,
      expectedSha256: expected.sha256 || undefined,
    });
    if (!info) throw new Error('云端文件不存在');
    fs.renameSync(tmp, target);
    return info;
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

function cloudRecord(entry, target, percent, info, remote) {
  const base = path.basename(target);
  const display = String(entry.displayName || path.basename(base, path.extname(base)));
  const authorMatch = /\s*[（(]([^（()）]*)[)）]\s*$/.exec(display);
  return {
    id: `bk_cloud_${crypto.randomBytes(6).toString('hex')}`,
    path: target,
    title: display.replace(/\s*[（(]([^（()）]*)[)）]\s*$/, '') || path.basename(base, path.extname(base)),
    author: authorMatch ? authorMatch[1] : String(entry.author || ''),
    format: String(entry.fileType || path.extname(base).slice(1)).toUpperCase(),
    progress: percent / 100,
    textProgress: percent / 100,
    zenProgress: percent,
    positionSource: 'cloud',
    cloudAnchorText: entryAnchorText(entry),
    addedAt: Date.now(),
    progressUpdatedAt: Number(entry.progressUpdatedAt || entry.updatedAt || Date.now()),
    deviceId: String(entry.deviceId || entry.progressDeviceId || ''),
    lastOpenedAt: null,
    source: 'webdav',
    remotePath: (remote && remote.path) || entryObjectPath(entry),
    objectID: entry.objectID || '',
    sha256: String((remote && remote.sha256) || entrySha256(entry) || info.sha256 || ''),
    fileSize: Number((remote && remote.size) || entrySize(entry) || info.size || 0),
    cloudSeenAt: Date.now(),
  };
}

function bindCloudRecord(book, entry, target, info, remote) {
  book.source = 'webdav';
  book.path = target;
  book.remotePath = (remote && remote.path) || entryObjectPath(entry);
  book.objectID = entry.objectID || book.objectID || '';
  book.sha256 = String((remote && remote.sha256) || entrySha256(entry) || info.sha256 || book.sha256 || '');
  book.fileSize = Number((remote && remote.size) || entrySize(entry) || info.size || book.fileSize || 0);
  book.cloudSeenAt = Date.now();
}

async function download(client, result, loadedSnapshot) {
  emit({ stage: 'checking', message: '检查云端快照' });
  const snapshot = loadedSnapshot || (await loadRemoteSnapshot(client));
  if (!snapshot.payload) {
    if (!snapshot.manifest) {
      result.empties = true;
      return result;
    }
    throw new Error('云端还没有可用的 readerzen.json 快照');
  }
  if (!Array.isArray(snapshot.payload.files)) throw new Error('云端 readerzen.json 缺少 files 数组');
  applyRemoteRemovals(snapshot.payload.files, result);
  applyTombstoneArray(snapshot.payload, result);
  applyVanishedEntries(snapshot.payload.files, result);
  const tombstoneIds = tombstoneRules.collectTombstones(snapshot.payload.tombstones);
  const files = snapshot.payload.files.filter(
    (entry) =>
      !isRemovedEntry(entry) &&
      !tombstoneRules.isTombstoned(tombstoneIds, String(entry.objectID || '').trim(), entryTime(entry))
  );
  const dir = localDownloadDir();
  const cloudIndex = manifestIndex(snapshot.manifest);

  for (let i = 0; i < files.length; i++) {
    const entry = files[i];
    emit({ stage: 'downloading', done: i + 1, total: files.length, message: `下载 ${i + 1}/${files.length}` });
    const type = String(entry.fileType || '').toLowerCase();
    if (!books.SUPPORTED.includes(type)) continue;
    const remote = remoteObjectFor(entry, cloudIndex);
    if (!remote.path) {
      recordFailure(result, entry.displayName || entry.objectID, new Error('云端记录缺少文件路径'));
      continue;
    }
    const percent = positionRules.zenPercent(entry);
    const existing = matchLocalBook(entry);
    try {
      const inspection = await inspectLocalFile(existing, entry, remote);
      if (existing && inspection.usable) {
        bindCloudRecord(existing, entry, existing.path, inspection);
        const fraction = percent >= 0 ? await remoteLocalFractionFor(existing, entry) : 0;
        applyCloudPosition(existing, percent, entry, fraction);
        renameToReadableName(existing, entry);
        continue;
      }

      let target;
      if (existing && cloudPath(existing.path)) {
        target = path.resolve(existing.path);
      } else {
        // Validates the remote path; the local file gets the book's own name.
        safeRemoteName(remote.path, entry);
        const base = localNameFor(entry, existing && existing.id);
        target = path.join(dir, base);
        if (fs.existsSync(target)) {
          const probe = { path: target };
          const targetInspection = await inspectLocalFile(probe, entry);
          if (!targetInspection.usable) {
            target = path.join(dir, freeLocalName(entry, existing && existing.id));
          }
        }
      }
      if (!cloudPath(target)) throw new Error('拒绝覆盖 CloudBooks 之外的用户文件');
      const info = await materializeDownload(client, remote.path, target, {
        size: remote.size ? remote.size : null,
        sha256: remote.sha256,
      });
      if (existing) {
        bindCloudRecord(existing, entry, target, info, remote);
        const fraction = percent >= 0 ? await remoteLocalFractionFor(existing, entry) : 0;
        applyCloudPosition(existing, percent, entry, fraction);
        renameToReadableName(existing, entry);
      } else {
        const record = cloudRecord(entry, target, percent >= 0 ? percent : 0, info, remote);
        if (percent >= 0) {
          const fraction = await remoteLocalFractionFor(record, entry);
          record.progress = fraction;
          record.textProgress = fraction;
        }
        if (type === 'pdf') record.cloudAnchorText = '';
        library.data.books.push(record);
      }
      result.downloaded += 1;
      if (inspection.reason) result.repaired += 1;
    } catch (error) {
      recordFailure(result, entry.displayName || path.basename(remote.path), error);
    }
  }
  persistLibrary();
  return result;
}

// ------------------------------------------------------------------ upload

async function upload(client, result, snapshot) {
  emit({ stage: 'checking', message: '检查本地书籍' });
  const settings = webdav.data.settings;
  const key = accountKey(settings);
  const id = deviceId();
  // Honour cloud tombstones before choosing candidates; otherwise a book
  // deleted on another device is re-uploaded (or fails with HTTP 409).
  const snapshotPayload = (snapshot && snapshot.payload) || {};
  applyRemoteRemovals(snapshotPayload.files, result);
  applyTombstoneArray(snapshotPayload, result);
  applyVanishedEntries(snapshotPayload.files, result);
  const candidates = library.data.books.filter((book) => books.isPhoneSyncable(book.path));

  const existingNames = new Set();
  try {
    const items = await client.list('objects/books');
    for (const item of items) {
      if (!item.isCollection) existingNames.add(item.href.replace(/\/$/, '').split('/').pop());
    }
  } catch (error) {
    const missingJianguoyun = settings.provider === 'jianguoyun' && /密码不正确/.test(String(error.message || error));
    if (error.status !== 404 && !missingJianguoyun) throw error;
    await client.ensureCollection('objects/books');
  }

  const allEntries = Array.isArray(snapshotPayload.files) ? snapshotPayload.files : [];
  // Some clients refresh the manifest index but leave the snapshot entry
  // pointing at the previous object; fix those before republishing.
  const cloudIndex = manifestIndex(snapshot.manifest);
  // Tombstones must survive the next publish: they are the deletion records
  // every not-yet-synced device relies on. Matching, however, only ever sees
  // live entries, so a locally re-added book never binds to a deleted entry.
  const tombstoneIds = tombstoneRules.collectTombstones(snapshotPayload.tombstones);
  const files = allEntries.map((entry) => Object.assign({}, entry));
  const liveFiles = files.filter(
    (entry) =>
      !isRemovedEntry(entry) &&
      !tombstoneRules.isTombstoned(tombstoneIds, String(entry.objectID || '').trim(), entryTime(entry))
  );
  const byKey = new Map();
  for (const entry of liveFiles) if (entryKey(entry)) byKey.set(entryKey(entry), entry);
  const now = Date.now();

  for (let index = 0; index < candidates.length; index++) {
    const book = candidates[index];
    emit({ stage: 'uploading', done: index + 1, total: candidates.length, message: `上传 ${index + 1}/${candidates.length}` });
    let stat;
    try {
      stat = fs.statSync(book.path);
      if (!stat.isFile() || !stat.size) continue;
    } catch (error) {
      recordFailure(result, book.title, new Error(`本地文件不可用：${String(error.message || error)}`));
      continue;
    }

    const localFrac = localCharFraction(book);
    let posInfoPromise = null;
    const getPosInfo = () => {
      if (!posInfoPromise) posInfoPromise = localPushPositionFor(book);
      return posInfoPromise;
    };
    const localAt = Number(book.progressUpdatedAt || 0);
    const localDevice = String(book.deviceId || id);
    let matched = null;
    for (const keyName of [
      book.objectID ? `id:${String(book.objectID).toLowerCase()}` : '',
      book.remotePath ? `path:${book.remotePath}` : '',
      book.sha256 ? `sha:${String(book.sha256).toLowerCase()}:${String(book.format || '').toLowerCase()}` : '',
    ]) {
      if (keyName && byKey.has(keyName)) {
        matched = byKey.get(keyName);
        break;
      }
    }

    try {
      if (matched) {
        if (repairEntryObject(matched, cloudIndex)) result.repaired += 1;
        const remoteAt = Number(matched.progressUpdatedAt || matched.updatedAt || 0);
        const remoteDevice = String(matched.deviceId || matched.progressDeviceId || '');
        if (localAt && remoteAt) {
          if (localAt > remoteAt || (localAt === remoteAt && localDevice > remoteDevice)) {
            pushLocalToEntry(book, matched, await getPosInfo(), localAt, localDevice);
            result.positions += 1;
          } else {
            const remotePercent = positionRules.zenPercent(matched);
            const fraction = remotePercent >= 0 ? await remoteLocalFractionFor(book, matched) : 0;
            if (applyCloudPosition(book, remotePercent, matched, fraction)) result.positions += 1;
          }
        } else {
          // Legacy entries without timestamps compare local fractions in the
          // same coordinate system and stay monotonic in both directions.
          const remotePercent = positionRules.zenPercent(matched);
          const remoteFraction = remotePercent >= 0 ? await remoteLocalFractionFor(book, matched) : 0;
          if ((remotePercent < 0 && localFrac > 0) || localFrac > remoteFraction + 0.0001) {
            pushLocalToEntry(book, matched, await getPosInfo(), localAt || now, localDevice);
            result.positions += 1;
          } else if (applyCloudPosition(book, remotePercent, matched, remoteFraction)) {
            result.positions += 1;
          }
        }
        book.objectID = matched.objectID || book.objectID || '';
        book.remotePath = entryObjectPath(matched) || book.remotePath || '';
        continue;
      }

      const digest = await sha256File(book.path);
      const ext = book.format.toLowerCase();
      const remoteName = `${digest}.${ext}`;
      const byHash = uniqueKey(liveFiles, `sha:${digest}:${ext}`);
      if (byHash) {
        bindCloudRecord(book, byHash, book.path, { size: stat.size, sha256: digest });
        const remoteAt = Number(byHash.progressUpdatedAt || byHash.updatedAt || 0);
        const remotePercent = positionRules.zenPercent(byHash);
        const remoteFraction = remotePercent >= 0 ? await remoteLocalFractionFor(book, byHash) : 0;
        if (localAt > remoteAt || (!localAt && localFrac > remoteFraction + 0.0001)) {
          pushLocalToEntry(book, byHash, await getPosInfo(), localAt || now, localDevice);
          result.positions += 1;
        }
        continue;
      }
      if (!existingNames.has(remoteName)) {
        await client.putFile(`objects/books/${remoteName}`, book.path);
        existingNames.add(remoteName);
      }
      const posInfo = await getPosInfo();
      const entry = makeEntry(book, digest, remoteName, stat.size, key, localAt || now, id, posInfo);
      book.zenProgress = posInfo.percent;
      files.push(entry);
      byKey.set(entryKey(entry), entry);
      book.objectID = entry.objectID;
      book.remotePath = entryObjectPath(entry);
      book.sha256 = digest;
      book.fileSize = stat.size;
      result.uploaded += 1;
    } catch (error) {
      recordFailure(result, book.title, error);
    }
  }

  persistLibrary();
  return files;
}

function makeEntry(book, digest, remoteName, size, key, now, id, posInfo) {
  const extra = {
    schemaVersion: 1,
    webdav: { accountKey: key, path: `objects/books/${remoteName}`, sha256: digest, syncedAt: now },
  };
  const entry = {
    author: book.author || '',
    createDate: book.addedAt || now,
    displayName: displayNameFor(book),
    extraJSON: JSON.stringify(extra),
    fileSize: String(size),
    fileType: book.format.toLowerCase(),
    fromType: '',
    isLock: 0,
    isReadOver: posInfo.local >= 0.995 ? 1 : 0,
    isRemove: 0,
    isTop: 0,
    lastOpenDate: now,
    objectID: crypto.randomUUID().toLowerCase(),
    parentId: '',
    picModel: 0,
    pinYinName: normalizeName(displayNameFor(book)),
    readChapter: 0,
    readPage: 0,
    score: 0,
    updatedAt: now,
    progressUpdatedAt: now,
    deviceId: id,
    progressDeviceId: id,
  };
  writePositionToEntry(entry, posInfo, now, id);
  return entry;
}

/**
 * A deletion record for a book the snapshot no longer lists. Clients that
 * rebuild the snapshot instead of merging can drop a tombstone; without this
 * the device that still holds the book simply re-uploads it as a new entry.
 */
function tombstoneFor(book, now, key, id) {
  const type = String(book.format || '').toLowerCase();
  const remotePath = book.remotePath || (book.sha256 ? `objects/books/${book.sha256}.${type}` : '');
  if (!book.objectID && !remotePath) return null;
  const display = displayNameFor(book);
  const extra = {
    schemaVersion: 1,
    webdav: { accountKey: key, path: remotePath, sha256: book.sha256 || '', syncedAt: now },
  };
  return {
    author: book.author || '',
    createDate: book.addedAt || now,
    deleteDate: now,
    displayName: display,
    extraJSON: JSON.stringify(extra),
    fileSize: String(book.fileSize || 0),
    fileType: type,
    fromType: '',
    isLock: 0,
    isReadOver: 0,
    isRemove: 1,
    isTop: 0,
    lastOpenDate: now,
    objectID: book.objectID || '',
    parentId: '',
    picModel: 0,
    pinYinName: normalizeName(display),
    progress: String(localPercent(book)),
    readChapter: 0,
    readPage: 0,
    score: 0,
    updatedAt: now,
    progressUpdatedAt: now,
    deviceId: id,
    progressDeviceId: id,
  };
}

// ------------------------------------------------------------------ publish

function cloneEntries(files) {
  return (Array.isArray(files) ? files : []).map((entry) => Object.assign({}, entry));
}

/** Rebase only entries this invocation changed; unrelated remote edits survive. */
function rebaseEntries(baseFiles, desiredFiles, latestFiles) {
  const base = cloneEntries(baseFiles);
  const desired = cloneEntries(desiredFiles);
  const latest = cloneEntries(latestFiles);
  const all = base.concat(desired, latest);
  const keySet = new Set(all.map(entryKey).filter(Boolean));
  const baseMap = new Map(base.map((entry) => [entryKey(entry), entry]).filter(([key]) => key));
  const desiredMap = new Map(desired.map((entry) => [entryKey(entry), entry]).filter(([key]) => key));
  const latestMap = new Map(latest.map((entry) => [entryKey(entry), entry]).filter(([key]) => key));
  const merged = [];
  for (const key of keySet) {
    const before = baseMap.get(key);
    const wanted = desiredMap.get(key);
    const current = latestMap.get(key);
    if (current && wanted && JSON.stringify(current) === JSON.stringify(wanted)) {
      merged.push(current);
      continue;
    }
    if (wanted && (!before || JSON.stringify(before) !== JSON.stringify(wanted))) {
      if (current) {
        // A deletion is not a progress edit: reading a book on another device must
        // never outvote the tombstone that removed it. A genuine re-add creates a
        // new objectID, so it never collides with the tombstone's identity.
        const wantedRemoved = Number(wanted.isRemove || 0) !== 0;
        const currentRemoved = Number(current.isRemove || 0) !== 0;
        if (wantedRemoved !== currentRemoved) {
          merged.push(Object.assign({}, current, wantedRemoved ? wanted : current));
          continue;
        }
        const localAt = Number(wanted.progressUpdatedAt || wanted.updatedAt || 0);
        const remoteAt = Number(current.progressUpdatedAt || current.updatedAt || 0);
        const localDevice = String(wanted.deviceId || wanted.progressDeviceId || '');
        const remoteDevice = String(current.deviceId || current.progressDeviceId || '');
        const keepLocal = wantedRemoved || !localAt || !remoteAt ||
          localAt > remoteAt || (localAt === remoteAt && localDevice > remoteDevice);
        const winner = keepLocal ? wanted : current;
        merged.push(Object.assign({}, current, winner));
      } else {
        merged.push(wanted);
      }
    } else if (current) {
      merged.push(current);
    }
  }
  // Preserve legacy entries without a stable identity instead of dropping them.
  for (const entry of latest) if (!entryKey(entry)) merged.push(entry);
  // A tombstone we already knew about must survive our own publish. Losing it
  // tells every device that has not synced yet that the book still exists, and
  // the next upload resurrects it as a brand-new entry.
  const mergedKeys = new Set(merged.map(entryKey).filter(Boolean));
  for (const entry of base) {
    const key = entryKey(entry);
    if (key && !mergedKeys.has(key) && Number(entry.isRemove || 0) !== 0) {
      mergedKeys.add(key);
      merged.push(entry);
    }
  }
  return merged;
}

function manifestFor(files, root, stamp, now, digest) {
  // The index is what other clients read to see which books exist; a tombstone
  // is a deletion record, not an available download.
  const booksIndex = files
    .filter((entry) => !isRemovedEntry(entry))
    .map((entry) => ({
      available: true,
      contentUpdatedAt: entry.createDate || now.getTime(),
      objectID: entry.objectID,
      originalName: entry.displayName,
      remoteName: path.basename(entryObjectPath(entry)),
      remotePath: entryObjectPath(entry),
      sha256: entrySha256(entry),
      size: entrySize(entry),
    }));
  const history = Array.isArray(root.snapshots) ? root.snapshots.slice() : [];
  history.push({
    createdAt: now.getTime(),
    createdAtText: now.toLocaleString('zh-CN'),
    manifestPath: `snapshots/${stamp}/manifest.json`,
    snapshotRoot: `snapshots/${stamp}`,
  });
  const deduped = [];
  for (const item of history.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))) {
    const existing = deduped.findIndex((entry) => entry.snapshotRoot === (item.snapshotRoot || ''));
    if (existing >= 0) deduped.splice(existing, 1);
    deduped.push(item);
  }
  return {
    app: 'readerZen',
    books: booksIndex,
    covers: root.covers || [],
    createdAt: now.getTime(),
    createdAtText: now.toLocaleString('zh-CN'),
    dataPath: `snapshots/${stamp}/readerzen.json`,
    dataSha256: digest.sha256,
    dataSize: digest.size,
    formatVersion: 3,
    snapshotRoot: `snapshots/${stamp}`,
    snapshots: deduped.slice(-20),
  };
}

async function writeSnapshot(client, files, root, previousDataPath, tombstones, basePayload) {
  const now = new Date();
  const stamp = snapshotStamp(now);
  const base = basePayload && typeof basePayload === 'object' && !Array.isArray(basePayload) ? basePayload : {};
  const payload = Object.assign({}, base, {
    app: 'readerZen',
    formatVersion: 1,
    createdAt: now.getTime(),
    deviceId: deviceId(),
    files,
    tombstones: Array.isArray(tombstones) ? tombstones : [],
  });
  const digest = payloadDigest(payload);
  const text = JSON.stringify(sortKeys(payload), null, 2);
  await client.ensureCollection('snapshots');
  await client.ensureCollection(`snapshots/${stamp}`);
  await client.put(`snapshots/${stamp}/readerzen.json`, Buffer.from(text, 'utf8'));
  const manifest = manifestFor(files, root || {}, stamp, now, digest);
  const manifestText = JSON.stringify(sortKeys(manifest), null, 2);
  await client.put(`snapshots/${stamp}/manifest.json`, Buffer.from(manifestText, 'utf8'));
  return { stamp, manifestText, previousDataPath };
}

async function publish(client, files, previousDataPath, options = {}) {
  const baseDataPath = previousDataPath || (options.snapshot && options.snapshot.dataPath) || '';
  const baseSnapshot = options.snapshot && options.snapshot.payload;
  const baseFiles = options.baseFiles || (baseSnapshot && baseSnapshot.files) || [];
  let desired = cloneEntries(files);
  let desiredTombstones = tombstoneRules.mergeTombstones([
    baseSnapshot && baseSnapshot.tombstones,
    Array.isArray(options.tombstones) ? options.tombstones : [],
  ]);
  let basePayload = baseSnapshot;
  let previous = baseDataPath;

  for (let attempt = 0; attempt < MAX_PUBLISH_ATTEMPTS; attempt++) {
    const rootResource = await client.getJSONResource('manifest.json');
    const root = rootResource.value || {};
    const latestPath = root.dataPath || '';
    if (latestPath && latestPath !== previous) {
      const latest = await readSnapshotAt(client, latestPath);
      if (!Array.isArray(latest.payload.files)) throw new Error('最新云端快照缺少 files 数组');
      desired = rebaseEntries(baseFiles, desired, latest.payload.files);
      desiredTombstones = tombstoneRules.mergeTombstones([desiredTombstones, latest.payload.tombstones]);
      basePayload = latest.payload;
      previous = latestPath;
    }
    const written = await writeSnapshot(client, desired, root, previous, desiredTombstones, basePayload);
    try {
      const conditions = rootResource.etag
        ? { ifMatch: rootResource.etag }
        : rootResource.status === 404
        ? { ifNoneMatch: '*' }
        : {};
      if (!conditions.ifMatch && !conditions.ifNoneMatch) {
        throw new Error('云端 manifest 缺少 ETag，无法安全发布；请使用支持条件请求的 WebDAV 服务');
      }
      await client.put('manifest.json', Buffer.from(written.manifestText, 'utf8'), conditions);
      // Best-effort snapshot GC after the new manifest is durable. Protect
      // everything referenced by the committed manifest and only prune
      // unreferenced directories at least 7 days old.
      try {
        const protectedNames = new Set([written.stamp]);
        const committed = JSON.parse(written.manifestText);
        const roots = [];
        if (committed && typeof committed.snapshotRoot === 'string') roots.push(committed.snapshotRoot);
        if (committed && Array.isArray(committed.snapshots)) {
          for (const entry of committed.snapshots) {
            if (entry && typeof entry.snapshotRoot === 'string') roots.push(entry.snapshotRoot);
          }
        }
        for (const rootPath of roots) {
          const name = rootPath.replace(/\/+$/, '').split('/').pop();
          if (name) protectedNames.add(name);
        }
        await cleanupOldSnapshots(client, protectedNames);
      } catch {
        /* GC failure must never fail an already-committed publish */
      }
      return written.stamp;
    } catch (error) {
      if (!isPreconditionFailed(error) || attempt === MAX_PUBLISH_ATTEMPTS - 1) throw error;
      emit({ stage: 'writing', message: `云端快照已变化，合并后重试 ${attempt + 1}/${MAX_PUBLISH_ATTEMPTS - 1}` });
    }
  }
  throw new Error('云端发布冲突，重试次数已用尽');
}

// ------------------------------------------------------------------ operations

function resultMessage(result, ok) {
  let summary = `${ok ? '同步完成' : '同步部分失败'} · 下载 ${result.downloaded} · 上传 ${result.uploaded}`;
  if (result.removed) summary += ` · 删除 ${result.removed}`;
  if (result.vanished) summary += ` · 云端已删 ${result.vanished}`;
  if (result.skipped) summary += ` · ${result.skipped} 本云端无记录已保留`;
  return result.failures.length ? `${summary} · 失败 ${result.failures.length} 项` : summary;
}

async function runSync(direction, options) {
  operationActive = true;
  syncState.running = true;
  const settings = webdav.data.settings;
  const result = {
    downloaded: 0,
    uploaded: 0,
    positions: 0,
    repaired: 0,
    removed: 0,
    vanished: 0,
    skipped: 0,
    failures: [],
    failureDetails: [],
    partial: false,
    lastError: '',
  };
  emit({ stage: 'checking', done: 0, total: 0, message: '准备同步' });
  try {
    validateServer(settings.server);
    const password = decrypt(settings.password) || volatilePassword;
    if (!settings.server || !settings.username || !password) throw new Error('还没有配置 WebDAV');
    const client = clientFor(settings, password);
    await client.ensureLayout();
    const snapshot = await loadRemoteSnapshot(client);

    if (direction === 'download' || direction === 'auto') await download(client, result, snapshot);
    if (direction === 'upload' || direction === 'auto') {
      const files = await upload(client, result, snapshot);
      emit({ stage: 'writing', message: '写入云端快照' });
      await publish(client, files, snapshot.dataPath, { snapshot, baseFiles: snapshot.payload && snapshot.payload.files });
      // Only after the manifest is committed is a new entry really in the cloud.
      markCloudSeen(files);
    }

    result.partial = result.failures.length > 0;
    result.lastError = result.lastError || (result.failures.length ? `${result.failures.length} 个项目同步失败` : '');
    settings.lastError = result.lastError;
    if (!result.partial) settings.lastSyncAt = Date.now();
    persistSettings(settings);
    emit({
      running: false,
      stage: result.partial ? 'error' : 'done',
      lastSyncAt: settings.lastSyncAt || null,
      message: resultMessage(result, !result.partial),
    });
    if (options.onUpdate) options.onUpdate({ state: Object.assign({}, syncState), settings: publicSettings() });
    return Object.assign({ ok: !result.partial, error: result.partial ? resultMessage(result, false) : '' }, result);
  } catch (error) {
    result.lastError = String(error.message || error);
    settings.lastError = result.lastError;
    try {
      persistSettings(settings);
    } catch (saveError) {
      result.lastError += `；${String(saveError.message || saveError)}`;
      settings.lastError = result.lastError;
    }
    emit({ running: false, stage: 'error', message: result.lastError });
    return Object.assign({ ok: false, error: result.lastError, partial: result.failures.length > 0 }, result);
  } finally {
    syncState.running = false;
    operationActive = false;
  }
}

function sync(direction = 'auto', options = {}) {
  if (syncState.running || syncQueued || operationActive) return Promise.resolve({ ok: false, error: '正在同步中' });
  const settings = webdav.data.settings;
  if (!settings.server || !settings.username || !(settings.password || volatilePassword)) {
    return Promise.resolve({ ok: false, error: '还没有配置 WebDAV' });
  }
  syncQueued = true;
  const run = enqueue(() => runSync(direction, options));
  return run.finally(() => {
    syncQueued = false;
  });
}

async function removeBookExclusive(id) {
  operationActive = true;
  const index = library.data.books.findIndex((book) => book.id === id);
  if (index < 0) {
    operationActive = false;
    return { ok: false };
  }
  const book = library.data.books[index];
  if (book.source !== 'webdav') {
    operationActive = false;
    return { ok: false, error: '只能从云端书架删除' };
  }

  library.data.books.splice(index, 1);
  try {
    persistLibrary();
    if (book.path && cloudPath(book.path) && fs.existsSync(book.path)) fs.unlinkSync(book.path);
    const settings = webdav.data.settings;
    if (!settings.server) return { ok: true, local: true };
    validateServer(settings.server);
    const password = decrypt(settings.password) || volatilePassword;
    if (!settings.username || !password) return { ok: true, local: true, warning: '云端凭据不完整，仅完成本地删除' };
    const client = clientFor(settings, password);
    const snapshot = await loadRemoteSnapshot(client);
    const files = cloneEntries(snapshot.payload && snapshot.payload.files);
    const baseTombstones = tombstoneRules.mergeTombstones([snapshot.payload && snapshot.payload.tombstones]);
    let tombstonesList = baseTombstones;
    let changed = false;
    const removedAt = Date.now();
    // The entries this deletion covers. The book may be matched by its
    // objectID or by the remote path, so the matched objectIDs are collected
    // rather than assumed.
    const removedObjectIDs = [];
    for (const entry of files) {
      if ((book.objectID && entry.objectID === book.objectID) || (book.remotePath && entryObjectPath(entry) === book.remotePath)) {
        if (entry.objectID && removedObjectIDs.indexOf(entry.objectID) < 0) {
          removedObjectIDs.push(entry.objectID);
        }
        entry.isRemove = 1;
        entry.deleteDate = removedAt;
        // Deleting is an edit with the newest clock. Without this the tombstone
        // keeps the book's old reading timestamp and any device that read the
        // book later wins the merge, bringing the entry back from the dead.
        entry.updatedAt = removedAt;
        entry.progressUpdatedAt = removedAt;
        changed = true;
      }
    }
    if (!changed && files.length) {
      // The snapshot no longer lists this book at all, but devices that have
      // not synced yet would re-upload it. Publish the missing tombstone now.
      const tombstone = tombstoneFor(book, removedAt, accountKey(settings), deviceId());
      if (tombstone) {
        files.push(tombstone);
        changed = true;
      }
    }
    // §4.4 requires both the files tombstone and the tombstones array record so
    // deletion still propagates after a phone purges the files entry.
    const idsToRecord = removedObjectIDs.slice();
    const localObjectID = String(book.objectID || '').trim();
    if (localObjectID && !idsToRecord.includes(localObjectID)) idsToRecord.push(localObjectID);
    for (const id of idsToRecord) {
      tombstonesList = tombstoneRules.appendTombstone(tombstonesList, id, removedAt);
    }
    if (tombstonesList.length !== baseTombstones.length) changed = true;
    if (changed) {
      await publish(client, files, snapshot.dataPath, {
        snapshot,
        baseFiles: snapshot.payload && snapshot.payload.files,
        tombstones: tombstonesList,
      });
    }
    // Now that the tombstone is durable, the book file can go. The blob is
    // content-addressed, so another live entry may still point at the same
    // path — that one has to keep working, so the file stays until the last
    // reference is gone. A failed delete only wastes space; the book is
    // already removed from every shelf, so it must not fail the deletion.
    for (const objectID of removedObjectIDs) {
      const plan = resolveDeletions(files, objectID);
      for (const target of plan.deletedPaths) {
        try {
          await client.deleteObject(target);
        } catch (error) {
          // The book is already gone from every shelf; a leftover file only
          // wastes space.
        }
      }
    }
    return { ok: true };
  } catch (error) {
    const warning = String(error.message || error);
    webdav.data.settings.lastError = warning;
    try {
      persistSettings(webdav.data.settings);
    } catch {
      // Preserve the original deletion warning.
    }
    return { ok: true, local: true, partial: true, warning };
  } finally {
    operationActive = false;
  }
}

function removeBook(id) {
  return enqueue(() => removeBookExclusive(id));
}

module.exports = {
  snapshotTimeFromName,
  init,
  test,
  save,
  sync,
  publicSettings,
  removeBook,
  snapshotStamp,
  selectSnapshotDirsToPrune,
  cleanupOldSnapshots,
  _test: {
    matchLocalBook,
    applyCloudPosition,
    loadRemoteSnapshot,
    readSnapshotAt,
    publish,
    snapshotStamp,
    selectSnapshotDirsToPrune,
    cleanupOldSnapshots,
    snapshotChildNames,
    rebaseEntries,
    entryObjectPath,
    entrySha256,
    resolveDeletions,
    inspectLocalFile,
    cloudPath,
    localNameFor,
    saveSettings: save,
    encrypt,
    state: () => Object.assign({}, syncState),
  },
};

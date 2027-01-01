'use strict';

const fs = require('fs');
const { safeStorage } = require('electron');

const { webdav, library } = require('./store');
const { LAYOUTS, normalizeServer, validateServer } = require('./webdav-client');
const core = require('./shared-core.cjs');
const { CoreWebDavTransport } = require('./core-transport');
const textModel = require('./text-model');
const {
  WindowsSyncHost,
  bookView,
  cloudBooksDir,
  isCloudPath,
  localFileParts,
  splitDisplayName,
} = require('./core-sync-host');

/**
 * Cloud sync for the Windows client.
 *
 * The protocol itself lives in the shared kernel (packages/core): the same
 * ZenSyncEngine and WebDavClient the HarmonyOS and Android clients run. This
 * file is the Windows shell around it: the settings the user types, the
 * password handling, the progress the UI shows, and the two operations the
 * dialog offers — sync and delete from the cloud.
 */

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

let syncState = { running: false, stage: '', done: 0, total: 0, lastSyncAt: null, message: '' };
let onUpdate = () => {};
let operationTail = Promise.resolve();
let operationActive = false;
let syncQueued = false;
/**
 * The run that is currently on the wire.
 *
 * The kernel can be stopped between two requests, but a request that is
 * already in flight has to be aborted, so the engine and its host are kept
 * until the run is over.
 */
let activeRun = null;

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

function publicSettings() {
  const settings = webdav.data.settings;
  return {
    enabled: !!settings.enabled,
    provider: settings.provider || 'jianguoyun',
    server: settings.server || '',
    username: settings.username || '',
    remoteLayout: settings.remoteLayout || 'easyread',
    autoSync: settings.autoSync !== false,
    configured: !!(settings.server && settings.username && settings.password),
    hasPassword: !!settings.password,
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
  if (credentialsChanged(before, patch || {}) && !hasNewPassword && settings.password) {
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

/** The password to use for a request: the stored one or the one just typed. */
function currentPassword() {
  return decrypt(webdav.data.settings.password);
}

/**
 * The Windows side of the shared kernel.
 *
 * The host owns everything local: the shelf, the files, the text models and
 * the network transport underneath the shared WebDAV client.
 */
function makeHost(settings, password) {
  return new WindowsSyncHost({
    settings,
    password,
    transportFactory: () => new CoreWebDavTransport({
      server: settings.server,
      requestTimeout: settings.requestTimeout,
      idleTimeout: settings.idleTimeout,
    }),
    onSaveSettings: () => {
      try {
        webdav.save();
      } catch (error) {
        /* the sync result reports the failure */
      }
    },
    onSaveLibrary: () => {
      try {
        library.save();
      } catch (error) {
        /* the sync result reports the failure */
      }
    },
  });
}

/** A kernel client for the current settings; used by the connection test. */
function makeClient(settings, password) {
  const host = makeHost(settings, password);
  return new core.WebDavClient(
    host.transport(),
    settings.server,
    settings.username,
    password,
    host.namespace(),
    host.userAgent()
  );
}

function recordFailure(result, label, error) {
  const failure = { name: String(label || '未命名项目'), error: String(error.message || error) };
  result.failures.push(failure);
  result.failureDetails.push(failure);
  result.lastError = `${failure.name}：${failure.error}`;
  return failure;
}

/** Splits a kernel failure ("name：error") into its two parts. */
function splitFailure(text) {
  const value = String(text || '');
  const index = value.indexOf('：');
  if (index < 0) return { name: '未命名项目', error: value };
  return { name: value.slice(0, index), error: value.slice(index + 1) };
}

// ------------------------------------------------------------------ testing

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
    const client = makeClient(settings, password);
    await client.ensureRoot();
    const items = await client.testConnection();
    return { ok: true, items, root: client.root };
  } catch (error) {
    return { ok: false, error: String(error.message || error) };
  }
}

// ----------------------------------------------------------------- syncing

function resultMessage(result, ok) {
  let summary = `${ok ? '同步完成' : '同步部分失败'} · 下载 ${result.downloaded} · 上传 ${result.uploaded}`;
  if (result.positions) summary += ` · 进度 ${result.positions}`;
  if (result.removed) summary += ` · 删除 ${result.removed}`;
  if (result.failures.length) summary += ` · 失败 ${result.failures.length} 项`;
  return summary;
}

async function runSync(direction, options) {
  operationActive = true;
  syncState.running = true;
  const settings = webdav.data.settings;
  const result = {
    downloaded: 0,
    uploaded: 0,
    positions: 0,
    removed: 0,
    failures: [],
    failureDetails: [],
    partial: false,
    lastError: '',
    uploadedSnapshot: '',
  };
  emit({ stage: 'checking', done: 0, total: 0, message: '准备同步' });
  const previousSyncAt = settings.lastSyncAt || null;
  try {
    validateServer(settings.server);
    const password = currentPassword();
    if (!settings.server || !settings.username || !password) throw new Error('还没有配置 WebDAV');
    const host = makeHost(settings, password);
    const engine = new core.ZenSyncEngine(host);
    activeRun = { engine, host };
    // Only a run that downloads may replace a local copy, so only then is a
    // copy verified against the hash the cloud recorded.
    host.setVerifiesDownloads(direction !== 'upload');
    // The text models feed the position rules; the kernel asks for them
    // synchronously, so they are built before the run starts.
    await host.prepareModels();
    const onProgress = (stage, done, total) => {
      const message = total > 0 ? `${stage} ${done}/${total}` : String(stage || '');
      emit({ stage: 'syncing', done, total, message });
    };
    const outcome = await engine.sync(direction === 'auto' ? 'auto' : direction, onProgress);
    host.clearTransports();

    result.downloaded = outcome.downloadedBooks;
    result.uploaded = outcome.uploadedBooks;
    result.positions = outcome.pushed + outcome.pulled;
    result.removed = outcome.removedBookIds.length;
    result.uploadedSnapshot = outcome.uploadedSnapshot;
    for (const failure of outcome.failures) {
      const parts = splitFailure(failure);
      result.failures.push(parts);
      result.failureDetails.push(parts);
    }
    if (result.failures.length) {
      const last = result.failures[result.failures.length - 1];
      result.lastError = `${last.name}：${last.error}`;
    }
    if (outcome.manifestWarning) {
      result.lastError = result.lastError
        ? `${result.lastError}；${outcome.manifestWarning}`
        : outcome.manifestWarning;
    }
    // Books that were downloaded may still carry the name the server uses.
    if (host.normalizeCloudFileNames()) library.save();

    result.partial = result.failures.length > 0;
    settings.lastError = result.lastError;
    if (result.partial) {
      // A run that failed in parts does not count as a successful sync.
      settings.lastSyncAt = previousSyncAt;
    }
    try {
      webdav.save();
    } catch (error) {
      result.lastError += `；${String(error.message || error)}`;
      settings.lastError = result.lastError;
    }
    emit({
      running: false,
      stage: result.partial ? 'error' : 'done',
      lastSyncAt: settings.lastSyncAt || null,
      message: resultMessage(result, !result.partial),
    });
    if (options.onUpdate) options.onUpdate({ state: Object.assign({}, syncState), settings: publicSettings() });
    return Object.assign({ ok: !result.partial, error: result.partial ? resultMessage(result, false) : '' }, result);
  } catch (error) {
    settings.lastSyncAt = previousSyncAt;
    result.lastError = String(error.message || error);
    settings.lastError = result.lastError;
    try {
      webdav.save();
    } catch (saveError) {
      result.lastError += `；${String(saveError.message || saveError)}`;
      settings.lastError = result.lastError;
    }
    emit({ running: false, stage: 'error', message: result.lastError });
    return Object.assign({ ok: false, error: result.lastError, partial: result.failures.length > 0 }, result);
  } finally {
    // A text model holds the whole text of a book; it must not stay in the
    // main process after the run that needed it.
    releaseModels();
    activeRun = null;
    syncState.running = false;
    operationActive = false;
  }
}

/** Releases the text models a run built. */
function releaseModels() {
  try {
    if (activeRun && activeRun.host) activeRun.host.clearModels();
  } catch (error) {
    /* the models are gone either way */
  }
  try {
    textModel.clearCache();
  } catch (error) {
    /* the cache is empty either way */
  }
}

/**
 * Stops the run that is currently on the wire.
 *
 * The kernel stops between two requests, and the request that is in flight
 * is aborted, so the run ends promptly instead of waiting for the server.
 */
function cancel() {
  if (!activeRun) return { ok: false, error: '没有正在进行的同步' };
  try {
    activeRun.engine.cancel();
  } catch (error) {
    /* the run is already over */
  }
  try {
    activeRun.host.cancelTransports();
  } catch (error) {
    /* the request is already gone */
  }
  return { ok: true };
}

function sync(direction = 'auto', options = {}) {
  if (syncState.running || syncQueued || operationActive) return Promise.resolve({ ok: false, error: '正在同步中' });
  const settings = webdav.data.settings;
  if (!settings.server || !settings.username || !settings.password) {
    return Promise.resolve({ ok: false, error: '还没有配置 WebDAV' });
  }
  syncQueued = true;
  const run = enqueue(() => runSync(direction, options));
  return run.finally(() => {
    syncQueued = false;
  });
}

// ------------------------------------------------------------ cloud removal

/** Removes a book from the local shelf and deletes its downloaded copy. */
function dropLocalBook(book) {
  const index = library.data.books.indexOf(book);
  if (index >= 0) library.data.books.splice(index, 1);
  try {
    if (book.path && isCloudPath(book.path) && fs.existsSync(book.path)) fs.unlinkSync(book.path);
  } catch (error) {
    // The library record is gone either way; a stray file is harmless.
  }
}

/**
 * Deletes a book from the cloud.
 *
 * The kernel writes the tombstone into the snapshot manifest before it
 * deletes the blob, so a device that has not synced yet still learns about
 * the deletion.
 */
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

  try {
    const settings = webdav.data.settings;
    if (!settings.server) {
      dropLocalBook(book);
      library.save();
      return { ok: true, local: true };
    }
    validateServer(settings.server);
    const password = currentPassword();
    if (!settings.username || !password) {
      dropLocalBook(book);
      library.save();
      return { ok: true, local: true, warning: '云端凭据不完整，仅完成本地删除' };
    }
    const host = makeHost(settings, password);
    const engine = new core.ZenSyncEngine(host);
    // The kernel matches the book against the cloud snapshot by its own
    // fields, so the local copy has to be intact while it does that.
    await engine.deleteCloudBook(bookView(book));
    host.clearTransports();
    dropLocalBook(book);
    library.save();
    return { ok: true };
  } catch (error) {
    const warning = String(error.message || error);
    // The book leaves the shelf even when the cloud could not be updated:
    // the user asked for it, and the shelf must not show it any more.
    dropLocalBook(book);
    try {
      library.save();
    } catch (error) {
      /* the original warning is the one that matters */
    }
    webdav.data.settings.lastError = warning;
    try {
      webdav.save();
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

// ------------------------------------------------------------------ cleanup

/**
 * Deletes cloud files that only belong to entries already marked deleted.
 *
 * The kernel reads the committed snapshot and removes the files no live entry
 * references any more.
 */
async function cleanupOrphanCloudFiles() {
  const settings = webdav.data.settings;
  validateServer(settings.server);
  const password = currentPassword();
  if (!settings.server || !settings.username || !password) throw new Error('还没有配置 WebDAV');
  const host = makeHost(settings, password);
  const engine = new core.ZenSyncEngine(host);
  const removed = await engine.cleanupOrphanBlobs();
  host.clearTransports();
  return { ok: true, removed };
}

// ------------------------------------------------------------------ exports

module.exports = {
  init,
  test,
  save,
  sync,
  cancel,
  cleanupOrphanCloudFiles,
  publicSettings,
  removeBook,
  /** The snapshot name format the shared kernel writes. */
  snapshotStamp: (date) => core.SyncRules.snapshotName(date),
  /**
   * The timestamp a snapshot directory name carries.
   *
   * An invalid name has no timestamp, so the result is NaN — the same
   * contract the Windows client had before the shared kernel took over.
   */
  snapshotTimeFromName: (name) => {
    const value = core.SyncRules.dateFromSnapshot(name);
    return value > 0 ? value : NaN;
  },
  _test: {
    makeHost,
    makeClient,
    dropLocalBook,
    localFileParts,
    splitDisplayName,
    cloudBooksDir,
    isCloudPath,
    state: () => Object.assign({}, syncState),
    saveSettings: save,
    encrypt,
    activeRun: () => activeRun,
  },
};

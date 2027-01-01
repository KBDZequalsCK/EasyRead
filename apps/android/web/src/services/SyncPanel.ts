import { SyncNamespace } from '../model/LibraryModels';

/**
 * The WebDAV sync panel.
 *
 * The password lives in the Keystore and is never written into the DOM: the
 * field starts empty and only the fact that a password is stored is shown.
 * An empty field means "keep the stored password"; typing a password
 * replaces it. Clearing the credentials is an explicit action.
 */

export interface SyncPanelConfig {
  server: string;
  username: string;
  /** The stored password; only used to decide which hint is shown. */
  password: string;
  autoSync: boolean;
  namespace: string;
}

export interface SyncFormValues {
  server: string;
  username: string;
  password: string;
  autoSync: boolean;
  namespace: string;
}

export interface SyncFormPlan {
  ok: boolean;
  /** Message for the user when the form cannot be saved. */
  error: string;
  /** The password to store; the stored one when the field was left empty. */
  password: string;
}

export function escapeHtml(value: string): string {
  return value
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;')
    .split('\'').join('&#39;');
}

/** The hint of the password field. */
export function passwordPlaceholder(hasStoredPassword: boolean): string {
  return hasStoredPassword ? '已保存（留空则沿用已存密码）' : '请输入应用密码';
}

/**
 * Decides what the form means.
 *
 * An empty password field keeps the stored password, so the user never has
 * to type it again and it never has to be written into the page.
 */
export function planSyncForm(values: SyncFormValues, storedPassword: string): SyncFormPlan {
  if (values.username.length === 0) {
    return { ok: false, error: '请填写账号', password: storedPassword };
  }
  if (values.password.length === 0 && storedPassword.length === 0) {
    return { ok: false, error: '请填写应用密码', password: storedPassword };
  }
  if (values.server.length === 0) {
    return { ok: false, error: '请填写服务器地址', password: storedPassword };
  }
  return {
    ok: true,
    error: '',
    password: values.password.length > 0 ? values.password : storedPassword
  };
}

/** Builds the markup of the sync panel; the password is never part of it. */
export function buildSyncPanelHtml(config: SyncPanelConfig): string {
  const hasStoredPassword = config.password.length > 0;
  return '<div class="field"><label>服务器</label>' +
    '<input id="sync-server" type="url" autocomplete="off" spellcheck="false" value="' +
    escapeHtml(config.server) + '"/>' +
    '<div class="note">坚果云默认：https://dav.jianguoyun.com/dav/</div></div>' +
    '<div class="field"><label>账号（邮箱）</label>' +
    '<input id="sync-user" type="email" autocomplete="off" spellcheck="false" value="' +
    escapeHtml(config.username) + '"/></div>' +
    '<div class="field"><label>应用密码</label>' +
    '<input id="sync-password" type="password" autocomplete="off" spellcheck="false" placeholder="' +
    escapeHtml(passwordPlaceholder(hasStoredPassword)) + '"/>' +
    '<div class="note">在坚果云网页版「安全选项」中生成应用密码。密码使用本机 Keystore 密钥加密保存，不落明文配置。</div>' +
    (hasStoredPassword ?
      '<div class="row-between" style="margin-top:8px"><span class="hint">本机已保存密码，输入新密码即可替换。</span>' +
      '<button class="text-btn" id="sync-clear-credentials">清除已存凭据</button></div>' : '') +
    '</div>' +
    '<div class="row-between" style="margin-top:14px"><span class="label">自动同步' +
    '<span class="hint">启动后每 5 分钟检查一次云端。</span></span>' +
    '<button class="switch' + (config.autoSync ? ' on' : '') + '" id="sync-auto"></button></div>' +
    '<div class="field"><label>同步目录</label>' +
    '<div class="chip-row">' +
    '<button class="chip' + (config.namespace === SyncNamespace.ZENREADER ? ' active' : '') +
    '" data-namespace="' + SyncNamespace.EASYREAD + '">EasyRead（默认）</button>' +
    '<button class="chip' + (config.namespace === SyncNamespace.ZENREADER ? ' active' : '') +
    '" data-namespace="' + SyncNamespace.ZENREADER + '">ZenReader（兼容）</button></div>' +
    '<div class="note" data-namespace-note>' +
    (config.namespace === SyncNamespace.ZENREADER ? 'ZenReader/v1' : 'EasyRead') +
    '，不存在时自动创建。</div></div>' +
    '<div class="sheet-buttons" style="margin-top:16px">' +
    '<button id="sync-save">保存</button><button id="sync-test">测试连接</button></div>' +
    '<div class="field"><span class="note" id="sync-note">同步只会新增云端快照，不会覆盖旧快照。' +
    '上传使用本机进度和书籍，下载以云端为准，双向按更新时间合并。</span></div>' +
    '<div class="section-title">开始同步</div>' +
    '<div class="sheet-action" data-sync="upload"><span>上传到云端' +
    '<span class="hint">把本机的阅读进度和缺失的书上传到坚果云。</span></span></div>' +
    '<div class="sheet-action" data-sync="download"><span>从云端下载' +
    '<span class="hint">用云端快照中的进度覆盖本机，并下载缺少的书。</span></span></div>' +
    '<div class="sheet-action" data-sync="both"><span>双向同步' +
    '<span class="hint">比较两边的更新时间，较新的进度胜出。</span></span></div>' +
    '<div class="section-title">维护云端空间</div>' +
    '<div class="sheet-action" data-sync-cleanup="1"><span>清理残留文件' +
    '<span class="hint">清理已标记删除的孤儿文件，以及满 7 天且没有活记录引用的无主残留。</span></span></div>';
}

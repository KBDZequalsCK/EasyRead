import { ReaderSettings, SyncConfig, SyncNamespace } from '../model/LibraryModels';
import { AppPaths } from './AppPaths';
import { FileService } from './FileService';
import * as Native from './NativeBridge';

export const WEBDAV_PASSWORD_SECRET_KEY = 'webdav.password';

/**
 * Decides which cloud folder an account writes to.
 *
 * Before the folder choice existed every configuration wrote to ZenReader/v1.
 * Existing accounts keep that folder so their cloud books do not appear to
 * vanish; new or empty configurations start in the app's own EasyRead folder,
 * which is what the other three clients use by default.
 */
export function migrateNamespace(saved: string, server: string, configured: boolean): string {
  const value = saved.trim().toLowerCase();
  if (value === SyncNamespace.EASYREAD || value === SyncNamespace.ZENREADER) {
    return value;
  }
  const lowerServer = server.toLowerCase();
  if (lowerServer.indexOf('/zenreader/v1') >= 0 || lowerServer.endsWith('/zenreader')) {
    return SyncNamespace.ZENREADER;
  }
  if (lowerServer.indexOf('/easyread/v1') >= 0 || lowerServer.endsWith('/easyread')) {
    return SyncNamespace.EASYREAD;
  }
  return configured ? SyncNamespace.ZENREADER : SyncNamespace.EASYREAD;
}

export interface SecretBackend {
  put(key: string, value: string): boolean;
  get(key: string): string;
  delete(key: string): boolean;
}

const nativeSecrets: SecretBackend = {
  put: (key: string, value: string): boolean => Native.secretPut(key, value),
  get: (key: string): string => Native.secretGet(key),
  delete: (key: string): boolean => Native.secretDelete(key)
};

/**
 * Decides how a password is persisted. When the Android Keystore secretPut
 * succeeds, sync.json only gets an empty password and passwordInKeystore:true.
 * Only if Keystore is unavailable/throws does it fall back to the legacy
 * Base64 obfuscation in the app-private sandbox so sync keeps working.
 */
export function planPasswordPersistence(
  password: string,
  secrets: SecretBackend | null,
  encodeFallback: (value: string) => string
): { passwordInKeystore: boolean; storedPassword: string } {
  if (secrets !== null) {
    try {
      if (password.length === 0) {
        if (secrets.delete(WEBDAV_PASSWORD_SECRET_KEY)) {
          return { passwordInKeystore: true, storedPassword: '' };
        }
      } else if (secrets.put(WEBDAV_PASSWORD_SECRET_KEY, password)) {
        return { passwordInKeystore: true, storedPassword: '' };
      }
    } catch (error) {
      // Fall through to sandboxed Base64 obfuscation below.
    }
  }
  return {
    passwordInKeystore: false,
    storedPassword: password.length > 0 ? encodeFallback(password) : ''
  };
}

/**
 * Resolves password on load: Keystore first, then one-time migration of the
 * legacy Base64 field. Returns rewriteWithoutLegacy=true only when migration
 * or secret retrieval succeeded and the file should be rewritten cleanly.
 */
export function resolvePasswordOnLoad(
  keystorePassword: string,
  legacyEncodedPassword: string,
  decodeLegacy: (value: string) => string
): { password: string; rewriteWithoutLegacy: boolean } {
  if (keystorePassword.length > 0) {
    return {
      password: keystorePassword,
      rewriteWithoutLegacy: legacyEncodedPassword.length > 0
    };
  }
  if (legacyEncodedPassword.length > 0) {
    const decoded = decodeLegacy(legacyEncodedPassword);
    return { password: decoded, rewriteWithoutLegacy: decoded.length > 0 };
  }
  return { password: '', rewriteWithoutLegacy: false };
}

export class SettingsStore {
  private static instance: SettingsStore | null = null;
  reader: ReaderSettings = new ReaderSettings();
  sync: SyncConfig = new SyncConfig();
  /** Called when a settings file could not be written. */
  static onSaveError: ((message: string) => void) | null = null;

  static shared(): SettingsStore {
    if (SettingsStore.instance === null) {
      SettingsStore.instance = new SettingsStore();
    }
    return SettingsStore.instance;
  }

  private static reportSaveError(message: string): void {
    const handler = SettingsStore.onSaveError;
    if (handler === null) {
      return;
    }
    try {
      handler(message);
    } catch (error) {
    }
  }

  load(): void {
    this.reader = new ReaderSettings();
    this.sync = new SyncConfig();
    if (FileService.exists(AppPaths.settingsFile())) {
      try {
        const root = JSON.parse(FileService.readText(AppPaths.settingsFile())) || {};
        const reader = this.reader;
        if (typeof root.fontSize === 'number') {
          reader.fontSize = root.fontSize;
        }
        if (typeof root.lineHeight === 'number') {
          reader.lineHeight = root.lineHeight;
        }
        if (typeof root.margin === 'number') {
          reader.margin = root.margin;
        }
        if (typeof root.theme === 'string') {
          reader.theme = root.theme;
        }
        if (typeof root.pageMode === 'string') {
          reader.pageMode = root.pageMode;
        }
        if (typeof root.columns === 'string') {
          reader.columns = root.columns;
        }
        if (typeof root.publisherStyles === 'boolean') {
          reader.publisherStyles = root.publisherStyles;
        }
        if (typeof root.fontFamily === 'string') {
          reader.fontFamily = root.fontFamily;
        }
        if (typeof root.showProgress === 'boolean') {
          reader.showProgress = root.showProgress;
        }
      } catch (error) {
        // Keep defaults when the settings file is damaged.
      }
    }
    if (FileService.exists(AppPaths.syncFile())) {
      try {
        const root = JSON.parse(FileService.readText(AppPaths.syncFile())) || {};
        const sync = this.sync;
        if (typeof root.server === 'string' && root.server.length > 0) {
          sync.server = root.server;
        }
        if (typeof root.username === 'string') {
          sync.username = root.username;
        }
        if (typeof root.autoSync === 'boolean') {
          sync.autoSync = root.autoSync;
        }
        if (typeof root.lastSyncAt === 'number') {
          sync.lastSyncAt = root.lastSyncAt;
        }
        if (typeof root.deviceId === 'string') {
          sync.deviceId = root.deviceId;
        }
        const savedNamespace = typeof root.namespace === 'string' ? root.namespace : '';
        const legacyPassword = typeof root.password === 'string' ? root.password : '';
        let keystorePassword = '';
        try {
          keystorePassword = Native.secretGet(WEBDAV_PASSWORD_SECRET_KEY) || '';
        } catch (error) {
          keystorePassword = '';
        }
        const resolved = resolvePasswordOnLoad(keystorePassword, legacyPassword,
          (value: string): string => SettingsStore.decodePassword(value));
        sync.password = resolved.password;
        const migratedNamespace = migrateNamespace(savedNamespace, sync.server,
          sync.username.trim().length > 0 || sync.password.length > 0 || sync.lastSyncAt > 0);
        sync.namespace = migratedNamespace;
        if (migratedNamespace !== savedNamespace) {
          // The folder was inferred, so write the choice down.
          this.saveSync();
        }
        if (resolved.rewriteWithoutLegacy) {
          // Migrates legacy Base64 into Keystore, or rewrites sync.json without
          // a stale password once Keystore already holds the active password.
          this.saveSync();
        }
      } catch (error) {
        // Keep defaults when the sync file is damaged.
      }
    }
  }

  saveReader(): void {
    const reader = this.reader;
    const payload = {
      fontSize: reader.fontSize,
      lineHeight: reader.lineHeight,
      margin: reader.margin,
      theme: reader.theme,
      pageMode: reader.pageMode,
      columns: reader.columns,
      publisherStyles: reader.publisherStyles,
      fontFamily: reader.fontFamily,
      showProgress: reader.showProgress
    };
    if (!FileService.writeTextAtomic(AppPaths.settingsFile(), JSON.stringify(payload, null, 2))) {
      SettingsStore.reportSaveError('阅读设置保存失败：' + AppPaths.settingsFile());
    }
  }

  saveSync(): void {
    const sync = this.sync;
    const plan = planPasswordPersistence(sync.password, nativeSecrets,
      (value: string): string => SettingsStore.encodePassword(value));
    const payload: Record<string, unknown> = {
      server: sync.server,
      username: sync.username,
      password: plan.storedPassword,
      passwordInKeystore: plan.passwordInKeystore,
      autoSync: sync.autoSync,
      lastSyncAt: sync.lastSyncAt,
      deviceId: sync.deviceId,
      namespace: sync.namespace
    };
    if (!FileService.writeTextAtomic(AppPaths.syncFile(), JSON.stringify(payload, null, 2))) {
      SettingsStore.reportSaveError('同步设置保存失败：' + AppPaths.syncFile());
    }
  }

  clearPassword(): void {
    this.sync.password = '';
    try {
      Native.secretDelete(WEBDAV_PASSWORD_SECRET_KEY);
    } catch (error) {
    }
    this.saveSync();
  }

  private static encodePassword(value: string): string {
    try {
      return btoa(unescape(encodeURIComponent(value)));
    } catch (error) {
      return '';
    }
  }

  private static decodePassword(value: string): string {
    try {
      return decodeURIComponent(escape(atob(value)));
    } catch (error) {
      return '';
    }
  }
}

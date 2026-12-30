import { ReaderSettings, SyncConfig } from '../model/LibraryModels';
import { AppPaths } from './AppPaths';
import { FileService } from './FileService';

export class SettingsStore {
  private static instance: SettingsStore | null = null;
  reader: ReaderSettings = new ReaderSettings();
  sync: SyncConfig = new SyncConfig();

  static shared(): SettingsStore {
    if (SettingsStore.instance === null) {
      SettingsStore.instance = new SettingsStore();
    }
    return SettingsStore.instance;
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
        if (typeof root.password === 'string' && root.password.length > 0) {
          sync.password = SettingsStore.decodePassword(root.password);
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
    FileService.writeTextAtomic(AppPaths.settingsFile(), JSON.stringify(payload, null, 2));
  }

  saveSync(): void {
    const sync = this.sync;
    const payload = {
      server: sync.server,
      username: sync.username,
      password: SettingsStore.encodePassword(sync.password),
      autoSync: sync.autoSync,
      lastSyncAt: sync.lastSyncAt,
      deviceId: sync.deviceId
    };
    FileService.writeTextAtomic(AppPaths.syncFile(), JSON.stringify(payload, null, 2));
  }

  /**
   * A Jianguoyun app password is revocable and only grants WebDAV access to
   * its own folder; it is obfuscated here rather than treated as a system
   * secret. The file lives in the app sandbox and never leaves the device.
   */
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
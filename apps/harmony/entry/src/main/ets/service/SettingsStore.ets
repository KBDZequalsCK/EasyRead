import { ReaderSettings, SyncConfig, SyncNamespace } from '../model/LibraryModels';
import { JsonCodec, JsonNode } from 'easyread_core';
import { AppPaths, FileService } from './FileService';
import { util } from '@kit.ArkTS';
import { asset } from '@kit.AssetStoreKit';
import { BusinessError, deviceInfo } from '@kit.BasicServicesKit';
import { SecretStoreBackend, SyncPasswordVault } from '../model/SyncPasswordVault';

const WEBDAV_PASSWORD_ALIAS = 'easyread.webdav.password';
const ASSET_NOT_FOUND_CODE = 24000002;

function assetAliasBytes(): Uint8Array {
  return new util.TextEncoder().encodeInto(WEBDAV_PASSWORD_ALIAS);
}

function assetErrorCode(error: Object): number {
  return (error as BusinessError).code;
}

/** API 12 synchronous Asset Store wrapper. Secrets and alias bytes are never logged. */
class HarmonyAssetSecretBackend implements SecretStoreBackend {
  private ensureSupported(): void {
    if (deviceInfo.sdkApiVersion < 12) {
      throw new Error('Asset Store synchronous APIs require API 12');
    }
  }

  readSecret(): string | null {
    this.ensureSupported();
    const query = new Map<asset.Tag, asset.Value>();
    query.set(asset.Tag.ALIAS, assetAliasBytes());
    query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL);
    query.set(asset.Tag.RETURN_LIMIT, 1);
    try {
      const found = asset.querySync(query);
      if (found.length === 0) {
        return null;
      }
      const secret = found[0].get(asset.Tag.SECRET);
      if (secret === undefined || secret === null) {
        return null;
      }
      const bytes = secret as Uint8Array;
      return new util.TextDecoder('utf-8').decodeWithStream(bytes);
    } catch (error) {
      if (assetErrorCode(error as Object) === ASSET_NOT_FOUND_CODE) {
        return null;
      }
      throw error as Error;
    }
  }

  writeSecret(secret: string): void {
    this.ensureSupported();
    const attributes = new Map<asset.Tag, asset.Value>();
    attributes.set(asset.Tag.ALIAS, assetAliasBytes());
    attributes.set(asset.Tag.SECRET, new util.TextEncoder().encodeInto(secret));
    attributes.set(asset.Tag.SYNC_TYPE, asset.SyncType.NEVER);
    attributes.set(asset.Tag.CONFLICT_RESOLUTION, asset.ConflictResolution.OVERWRITE);
    try {
      asset.addSync(attributes);
    } catch (addError) {
      const query = new Map<asset.Tag, asset.Value>();
      query.set(asset.Tag.ALIAS, assetAliasBytes());
      const updates = new Map<asset.Tag, asset.Value>();
      updates.set(asset.Tag.SECRET, new util.TextEncoder().encodeInto(secret));
      asset.updateSync(query, updates);
    }
  }

  removeSecret(): void {
    this.ensureSupported();
    const query = new Map<asset.Tag, asset.Value>();
    query.set(asset.Tag.ALIAS, assetAliasBytes());
    try {
      asset.removeSync(query);
    } catch (error) {
      if (assetErrorCode(error as Object) !== ASSET_NOT_FOUND_CODE) {
        throw error as Error;
      }
    }
  }
}

export class SettingsStore {
  /** Bump this when the in-app privacy policy changes materially. */
  static readonly PRIVACY_VERSION: number = 4;

  private static instance: SettingsStore | null = null;
  reader: ReaderSettings = new ReaderSettings();
  sync: SyncConfig = new SyncConfig();
  privacyAcceptedVersion: number = 0;
  private passwordVault: SyncPasswordVault =
    new SyncPasswordVault(new HarmonyAssetSecretBackend());

  static shared(): SettingsStore {
    if (SettingsStore.instance === null) {
      SettingsStore.instance = new SettingsStore();
    }
    return SettingsStore.instance;
  }

  /** Reads only the consent marker; no book, account or settings data. */
  loadPrivacy(): void {
    this.privacyAcceptedVersion = 0;
    if (!FileService.exists(AppPaths.privacyFile())) {
      return;
    }
    try {
      const root = JsonCodec.parse(FileService.readText(AppPaths.privacyFile()));
      this.privacyAcceptedVersion = SettingsStore.number(root, 'version', 0);
    } catch (error) {
      // A damaged consent file shows the policy again instead of skipping it.
    }
  }

  acceptPrivacy(): void {
    this.privacyAcceptedVersion = SettingsStore.PRIVACY_VERSION;
    const root = JsonNode.object();
    root.set('version', JsonNode.number(this.privacyAcceptedVersion));
    root.set('acceptedAt', JsonNode.number(Date.now()));
    FileService.writeTextAtomic(AppPaths.privacyFile(), JsonCodec.stringify(root, false, true, false));
  }

  load(): void {
    this.reader = new ReaderSettings();
    this.sync = new SyncConfig();
    if (FileService.exists(AppPaths.settingsFile())) {
      try {
        const root = JsonCodec.parse(FileService.readText(AppPaths.settingsFile()));
        this.reader.fontSize = SettingsStore.number(root, 'fontSize', this.reader.fontSize);
        this.reader.lineHeight = SettingsStore.number(root, 'lineHeight', this.reader.lineHeight);
        this.reader.margin = SettingsStore.number(root, 'margin', this.reader.margin);
        this.reader.theme = SettingsStore.string(root, 'theme', this.reader.theme);
        this.reader.pageMode = SettingsStore.string(root, 'pageMode', this.reader.pageMode);
        this.reader.columns = SettingsStore.string(root, 'columns', this.reader.columns);
        this.reader.publisherStyles = SettingsStore.bool(root, 'publisherStyles', false);
        this.reader.fontFamily = SettingsStore.string(root, 'fontFamily', this.reader.fontFamily);
        this.reader.showProgress = SettingsStore.bool(root, 'showProgress', true);
        this.reader.shelfLayout = SettingsStore.string(root, 'shelfLayout', this.reader.shelfLayout);
        this.reader.shelfVisible = SettingsStore.bool(root, 'shelfVisible', this.reader.shelfVisible);
      } catch (error) {
        // Keep defaults when the settings file is damaged.
      }
    }

    let legacyPassword = '';
    let savedNamespace = '';
    if (FileService.exists(AppPaths.syncFile())) {
      try {
        const root = JsonCodec.parse(FileService.readText(AppPaths.syncFile()));
        this.sync.provider = SettingsStore.string(root, 'provider', this.sync.provider);
        this.sync.server = SettingsStore.string(root, 'server', this.sync.server);
        this.sync.username = SettingsStore.string(root, 'username', '');
        this.sync.autoSync = SettingsStore.bool(root, 'autoSync', true);
        this.sync.lastSyncAt = SettingsStore.number(root, 'lastSyncAt', 0);
        this.sync.deviceId = SettingsStore.string(root, 'deviceId', '');
        legacyPassword = SettingsStore.string(root, 'password', '');
        savedNamespace = SettingsStore.string(root, 'namespace', '');
      } catch (error) {
        legacyPassword = '';
        savedNamespace = '';
      }
    }

    const outcome = this.passwordVault.load(legacyPassword,
      (value: string): string => SettingsStore.decodePassword(value),
      (value: string): string => SettingsStore.encodePassword(value));
    this.sync.password = outcome.password;
    this.sync.remoteFolder = SettingsStore.migrateNamespace(
      savedNamespace, this.sync.server,
      this.sync.username.trim().length > 0 || this.sync.password.length > 0 ||
        this.sync.lastSyncAt > 0
    );
    if (outcome.rewriteFile) {
      this.writeSyncJson(outcome.base64ForFile);
    }
  }

  /**
   * Before the folder choice existed every configuration wrote to
   * ZenReader/v1. Preserve that for existing WebDAV accounts so their cloud
   * books do not appear to vanish; new or empty configurations start in the
   * app's own EasyRead folder.
   */
  private static migrateNamespace(saved: string, server: string, configured: boolean): string {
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

  private static string(node: JsonNode, key: string, fallback: string): string {
    const value = node.get(key);
    return value !== null ? value.asString(fallback) : fallback;
  }

  private static number(node: JsonNode, key: string, fallback: number): number {
    const value = node.get(key);
    return value !== null ? value.asNumber(fallback) : fallback;
  }

  private static bool(node: JsonNode, key: string, fallback: boolean): boolean {
    const value = node.get(key);
    return value !== null ? value.asBool(fallback) : fallback;
  }

  saveReader(): void {
    const root = JsonNode.object();
    root.set('fontSize', JsonNode.number(this.reader.fontSize));
    root.set('lineHeight', JsonNode.number(this.reader.lineHeight));
    root.set('margin', JsonNode.number(this.reader.margin));
    root.set('theme', JsonNode.string(this.reader.theme));
    root.set('pageMode', JsonNode.string(this.reader.pageMode));
    root.set('columns', JsonNode.string(this.reader.columns));
    root.set('publisherStyles', JsonNode.bool(this.reader.publisherStyles));
    root.set('fontFamily', JsonNode.string(this.reader.fontFamily));
    root.set('showProgress', JsonNode.bool(this.reader.showProgress));
    root.set('shelfLayout', JsonNode.string(this.reader.shelfLayout));
    root.set('shelfVisible', JsonNode.bool(this.reader.shelfVisible));
    FileService.writeTextAtomic(AppPaths.settingsFile(), JsonCodec.stringify(root, false, true, false));
  }

  /**
   * WebDAV passwords live in system Asset Store whenever the service works;
   * sync.json carries an empty password placeholder then. Only when Asset Store
   * throws or is unavailable do we fall back to Base64 in sync.json (kept
   * consistent with the in-memory vault cache) so sync never breaks.
   */
  saveSync(): void {
    const outcome = this.passwordVault.store(this.sync.password,
      (value: string): string => SettingsStore.encodePassword(value));
    this.writeSyncJson(outcome.base64ForFile);
  }

  clearSyncPassword(): void {
    this.passwordVault.clear();
    this.sync.password = '';
  }

  private writeSyncJson(base64Password: string): void {
    const root = JsonNode.object();
    root.set('provider', JsonNode.string(this.sync.provider));
    root.set('server', JsonNode.string(this.sync.server));
    root.set('username', JsonNode.string(this.sync.username));
    root.set('password', JsonNode.string(base64Password));
    root.set('autoSync', JsonNode.bool(this.sync.autoSync));
    root.set('lastSyncAt', JsonNode.number(this.sync.lastSyncAt));
    root.set('deviceId', JsonNode.string(this.sync.deviceId));
    root.set('namespace', JsonNode.string(this.sync.remoteFolder));
    FileService.writeTextAtomic(AppPaths.syncFile(), JsonCodec.stringify(root, false, true, false));
  }

  private static encodePassword(value: string): string {
    const helper = new util.Base64Helper();
    return helper.encodeToStringSync(new util.TextEncoder().encodeInto(value));
  }

  private static decodePassword(value: string): string {
    try {
      const helper = new util.Base64Helper();
      return new util.TextDecoder('utf-8').decodeWithStream(helper.decodeSync(value));
    } catch (error) {
      return '';
    }
  }
}

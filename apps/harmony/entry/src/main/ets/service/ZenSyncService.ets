import { ZenSyncEngine, SyncResult } from 'easyread_core';
import { LibraryBook } from '../model/LibraryModels';
import { HarmonySyncHost } from './SyncHost';

/**
 * HarmonyOS entry point for cloud sync.
 *
 * Sync rules and orchestration live in packages/core (ZenSyncEngine);
 * platform bindings are in HarmonySyncHost.
 */
export class ZenSyncService {
  private static instance: ZenSyncService | null = null;
  private host: HarmonySyncHost;
  private engine: ZenSyncEngine;

  constructor() {
    this.host = new HarmonySyncHost();
    this.engine = new ZenSyncEngine(this.host);
  }

  static shared(): ZenSyncService {
    if (ZenSyncService.instance === null) {
      ZenSyncService.instance = new ZenSyncService();
    }
    return ZenSyncService.instance;
  }

  async sync(books: LibraryBook[], mode: string,
    onProgress: ((stage: string, done: number, total: number) => void) | null): Promise<SyncResult> {
    this.host.resetTransports();
    return this.engine.sync(mode, onProgress);
  }

  /** Aborts the sync engine and all in-flight WebDAV handles on this platform. */
  cancelSync(): void {
    this.engine.cancel();
    this.host.cancelTransports();
  }

  async deleteCloudBook(book: LibraryBook): Promise<string | null> {
    return this.engine.deleteCloudBook(book);
  }
}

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
  /** The engine of a running cleanup, so that a cancel reaches it as well. */
  private cleanupEngine: ZenSyncEngine | null = null;
  private busy: boolean = false;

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
    if (this.busy) {
      throw new Error('正在同步中，请稍后再试');
    }
    this.busy = true;
    this.host.resetTransports();
    try {
      return await this.engine.sync(mode, onProgress);
    } finally {
      this.host.resetTransports();
      this.busy = false;
    }
  }

  /**
   * Deletes cloud files that only deleted (`isRemove != 0`) entries still
   * reference. Files a live entry uses are left alone.
   *
   * It runs on its own engine so a cleanup can never disturb a sync, and it
   * refuses to start while a sync is in flight.
   */
  async cleanupOrphans(): Promise<number> {
    if (this.busy) {
      throw new Error('正在同步中，请稍后再试');
    }
    this.busy = true;
    const engine = new ZenSyncEngine(this.host);
    this.cleanupEngine = engine;
    try {
      return await engine.cleanupOrphanBlobs();
    } finally {
      this.cleanupEngine = null;
      this.host.resetTransports();
      this.busy = false;
    }
  }

  /**
   * Aborts the sync engine and all in-flight WebDAV handles on this platform.
   *
   * A cleanup runs on its own engine, so it is cancelled as well. The
   * transport of a request that is started after the cancel refuses to run,
   * which covers a request that waits between two others.
   */
  cancelSync(): void {
    this.engine.cancel();
    if (this.cleanupEngine !== null) {
      this.cleanupEngine.cancel();
    }
    this.host.cancelTransports();
  }

  async deleteCloudBook(book: LibraryBook): Promise<string | null> {
    return this.engine.deleteCloudBook(book);
  }
}

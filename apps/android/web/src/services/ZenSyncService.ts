import { SyncHost, SyncResult, ZenSyncEngine } from 'easyread_core';
import { LibraryBook } from '../model/LibraryModels';
import { AndroidSyncHost } from './SyncHost';

export type SyncProgress = (stage: string, done: number, total: number) => void;

/**
 * The core host contract plus the Android-only transport bookkeeping the
 * service needs to release in-flight requests.
 */
interface AndroidServiceHost extends SyncHost {
  clearTransports(): void;
  cancelTransports(): void;
}

/**
 * Android entry point for cloud sync.
 *
 * Sync rules and orchestration live in packages/core (ZenSyncEngine);
 * platform bindings are in AndroidSyncHost.
 */
export class ZenSyncService {
  private static instance: ZenSyncService | null = null;
  private host: AndroidServiceHost;
  private engine: ZenSyncEngine;
  private busy: boolean = false;

  constructor(host?: AndroidServiceHost) {
    this.host = host ?? new AndroidSyncHost();
    this.engine = new ZenSyncEngine(this.host);
  }

  static shared(): ZenSyncService {
    if (ZenSyncService.instance === null) {
      ZenSyncService.instance = new ZenSyncService();
    }
    return ZenSyncService.instance;
  }

  async sync(books: LibraryBook[], mode: string, onProgress: SyncProgress | null): Promise<SyncResult> {
    if (this.busy) {
      throw new Error('正在同步中，请稍后再试');
    }
    this.busy = true;
    this.host.clearTransports();
    try {
      return await this.engine.sync(mode, onProgress);
    } finally {
      this.host.clearTransports();
      this.busy = false;
    }
  }

  /**
   * Deletes cloud files that only deleted entries still reference.
   *
   * Runs on its own engine so it cannot disturb a running sync, and refuses
   * to start while a sync is in flight.
   */
  async cleanupOrphans(): Promise<number> {
    if (this.busy) {
      throw new Error('正在同步中，请稍后再试');
    }
    this.busy = true;
    const engine = new ZenSyncEngine(this.host);
    try {
      return await engine.cleanupOrphanBlobs();
    } finally {
      this.host.clearTransports();
      this.busy = false;
    }
  }

  /** Cancels core engine work and aborts in-flight WebDAV HTTP calls. */
  cancelSync(): void {
    if (typeof this.engine.cancel === 'function') {
      try {
        this.engine.cancel();
      } catch (error) {
      }
    }
    this.host.cancelTransports();
  }

  async deleteCloudBook(book: LibraryBook): Promise<string | null> {
    return this.engine.deleteCloudBook(book);
  }
}

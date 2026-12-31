import { SyncResult, ZenSyncEngine } from 'easyread_core';
import { LibraryBook } from '../model/LibraryModels';
import { AndroidSyncHost } from './SyncHost';

export type SyncProgress = (stage: string, done: number, total: number) => void;

/**
 * Android entry point for cloud sync.
 *
 * Sync rules and orchestration live in packages/core (ZenSyncEngine);
 * platform bindings are in AndroidSyncHost.
 */
export class ZenSyncService {
  private static instance: ZenSyncService | null = null;
  private host: AndroidSyncHost;
  private engine: ZenSyncEngine;

  constructor() {
    this.host = new AndroidSyncHost();
    this.engine = new ZenSyncEngine(this.host);
  }

  static shared(): ZenSyncService {
    if (ZenSyncService.instance === null) {
      ZenSyncService.instance = new ZenSyncService();
    }
    return ZenSyncService.instance;
  }

  async sync(books: LibraryBook[], mode: string, onProgress: SyncProgress | null): Promise<SyncResult> {
    this.host.clearTransports();
    try {
      return await this.engine.sync(mode, onProgress);
    } finally {
      this.host.clearTransports();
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

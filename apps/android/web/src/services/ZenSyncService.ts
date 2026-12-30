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
  private engine: ZenSyncEngine = new ZenSyncEngine(new AndroidSyncHost());

  static shared(): ZenSyncService {
    if (ZenSyncService.instance === null) {
      ZenSyncService.instance = new ZenSyncService();
    }
    return ZenSyncService.instance;
  }

  async sync(books: LibraryBook[], mode: string, onProgress: SyncProgress | null): Promise<SyncResult> {
    return this.engine.sync(mode, onProgress);
  }

  async deleteCloudBook(book: LibraryBook): Promise<string | null> {
    return this.engine.deleteCloudBook(book);
  }
}

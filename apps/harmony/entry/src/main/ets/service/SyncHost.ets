import { SyncBook, SyncHost, WebDavTransport, TextModel } from 'easyread_core';
import { taskpool } from '@kit.ArkTS';
import { LibraryBook } from '../model/LibraryModels';
import { SimpleLruCache } from '../model/SimpleLruCache';
import { LibraryStore } from './LibraryStore';
import { SettingsStore } from './SettingsStore';
import { BookmarkStore } from './BookmarkStore';
import { BookService } from './BookService';
import { AppPaths, FileService } from './FileService';
import { HashService } from './HashService';
import { HarmonyWebDavTransport } from './WebDavClient';
import { hashFileTask } from './HashTask';
import { PdfPageCounter } from './PdfPageCounter';

/**
 * HarmonyOS bindings for the shared sync engine.
 *
 * Everything platform-specific about reconciliation — the library store,
 * bookmarks, local files and settings — lives here. The rules that decide
 * what happens to a book are in ZenSyncEngine.
 */
export class HarmonySyncHost implements SyncHost {
  private fileHashCache: SimpleLruCache<string, string> = new SimpleLruCache<string, string>(512);
  private activeTransports: HarmonyWebDavTransport[] = [];
  /**
   * Set when the user cancels a sync. A transport that is created after the
   * cancel starts out cancelled as well, so a request that is started while
   * the engine is between two requests can not slip through.
   */
  private cancelled: boolean = false;

  transport(): WebDavTransport {
    const transport = new HarmonyWebDavTransport();
    if (this.cancelled) {
      transport.cancel();
    }
    this.activeTransports.push(transport);
    return transport;
  }

  resetTransports(): void {
    this.activeTransports = [];
    this.cancelled = false;
  }

  cancelTransports(): void {
    this.cancelled = true;
    const copy = this.activeTransports.slice();
    for (let i = 0; i < copy.length; i++) {
      copy[i].cancel();
    }
  }

  namespace(): string {
    return SettingsStore.shared().sync.remoteFolder;
  }

  userAgent(): string {
    return 'EasyRead-Harmony/1.0';
  }

  server(): string {
    return SettingsStore.shared().sync.server;
  }

  username(): string {
    return SettingsStore.shared().sync.username;
  }

  password(): string {
    return SettingsStore.shared().sync.password;
  }

  deviceId(): string {
    return SettingsStore.shared().sync.deviceId;
  }

  setDeviceId(value: string): void {
    SettingsStore.shared().sync.deviceId = value;
  }

  saveSyncSettings(): void {
    SettingsStore.shared().saveSync();
  }

  markSyncDone(): void {
    SettingsStore.shared().sync.lastSyncAt = Date.now();
    SettingsStore.shared().saveSync();
  }

  cloudShelf(): SyncBook[] {
    return LibraryStore.shared().bySource('jianguoyun') as SyncBook[];
  }

  findByPath(path: string): SyncBook | null {
    const book = LibraryStore.shared().findByPath(path);
    return book === null ? null : book as SyncBook;
  }

  createBook(): SyncBook {
    return new LibraryBook() as SyncBook;
  }

  addBook(book: SyncBook): void {
    LibraryStore.shared().add(book as LibraryBook);
  }

  removeFromShelf(book: SyncBook): void {
    BookService.shared().deleteBookData(book as LibraryBook);
    BookmarkStore.shared().removeForBook(book.id);
    LibraryStore.shared().remove(book.id);
  }

  applyCloudPosition(book: SyncBook, progress: number, textProgress: number,
    locatorText: string, updatedAt: number, shownPercent: number): void {
    LibraryStore.shared().applyCloudPosition(book.id, progress, textProgress,
      locatorText, updatedAt, shownPercent);
  }

  flushLibrary(): void {
    LibraryStore.shared().flush();
  }

  makeBookId(): string {
    return LibraryStore.makeId();
  }

  objectIdOf(book: SyncBook): string {
    return (book as LibraryBook).objectID;
  }

  setObjectIdOf(book: SyncBook, value: string): void {
    (book as LibraryBook).objectID = value;
  }

  shownPercentOf(book: SyncBook): number {
    return (book as LibraryBook).zenProgress;
  }

  setShownPercentOf(book: SyncBook, value: number): void {
    (book as LibraryBook).zenProgress = value;
  }

  /** Page count for PDF and CBZ page-based progress rules. */
  pdfPageCountOf(book: SyncBook): number {
    const local = book as LibraryBook;
    if (local.format.toUpperCase() === 'CBZ') {
      return BookService.shared().comicPageCountForSync(local);
    }
    return BookService.shared().pdfPageCount(local.id);
  }

  /**
   * The number of pages of a page-based book file.
   *
   * The page count belongs to the file, so a freshly downloaded book takes it
   * from the local copy instead of deriving it from the snapshot. A comic is
   * counted from its archive; a PDF is counted by the system PDF service, and
   * only when that service is present on the device. A book whose page count
   * can not be read keeps the count of zero, and the shared engine then does
   * not write a page based progress for it.
   */
  async pageCountOfFile(path: string, format: string): Promise<number> {
    const upper = format.toUpperCase();
    if (upper === 'CBZ') {
      return BookService.shared().comicPageCountForPath(path, '');
    }
    if (upper === 'PDF') {
      return PdfPageCounter.countOf(path);
    }
    return 0;
  }

  textModelOf(book: SyncBook): TextModel | null {
    return BookService.shared().textModel(book as LibraryBook);
  }

  fileExists(path: string): boolean {
    return FileService.exists(path);
  }

  fileSize(path: string): number {
    return FileService.size(path);
  }

  cloudBooksDir(): string {
    return AppPaths.cloudBooks();
  }

  async sha256File(path: string): Promise<string> {
    const key = path + '|' + FileService.size(path) + '|' + FileService.mtimeMs(path);
    const cached = this.fileHashCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    let hex: string;
    try {
      const value = await taskpool.execute(hashFileTask, path);
      hex = value as string;
    } catch (error) {
      hex = await HashService.sha256FileLocal(path);
    }
    this.fileHashCache.set(key, hex);
    return hex;
  }

  yieldUi(): Promise<void> {
    return new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0);
    });
  }
}

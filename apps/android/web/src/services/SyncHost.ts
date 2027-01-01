import { SyncBook, SyncHost, TextModel, WebDavTransport } from 'easyread_core';
import { LibraryBook } from '../model/LibraryModels';
import { LibraryStore } from './LibraryStore';
import { SettingsStore } from './SettingsStore';
import { BookmarkStore } from './BookmarkStore';
import { BookService } from './BookService';
import { AppPaths } from './AppPaths';
import { FileService } from './FileService';
import * as Native from './NativeBridge';
import { AndroidWebDavTransport } from './WebDavClient';

const SHA_CACHE_LIMIT = 512;

/**
 * Android bindings for the shared sync engine.
 *
 * File transfers and hashes use Android's native bridges so large books do
 * not pass through the WebView JSON channel. Decisions about those transfers
 * come from ZenSyncEngine.
 */
export class AndroidSyncHost implements SyncHost {
  private shaCache: Map<string, string> = new Map<string, string>();
  private shaInFlight: Map<string, Promise<string>> = new Map<string, Promise<string>>();
  private activeTransports: AndroidWebDavTransport[] = [];

  transport(): WebDavTransport {
    const transport = new AndroidWebDavTransport();
    this.activeTransports.push(transport);
    return transport;
  }

  cancelTransports(): void {
    for (let i = 0; i < this.activeTransports.length; i++) {
      this.activeTransports[i].cancel();
    }
  }

  clearTransports(): void {
    this.activeTransports = [];
  }

  namespace(): string {
    return SettingsStore.shared().sync.namespace;
  }

  userAgent(): string {
    return 'EasyRead-Android/1.0';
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
    LibraryStore.shared().applyCloudPosition(book.id, progress, textProgress, locatorText, updatedAt);
    if (shownPercent >= 0) {
      (book as LibraryBook).zenPercent = Math.min(Math.max(shownPercent, 0), 1);
    }
  }

  flushLibrary(): void {
    LibraryStore.shared().flush();
  }

  makeBookId(): string {
    return LibraryStore.makeId();
  }

  objectIdOf(book: SyncBook): string {
    return (book as LibraryBook).objectID || '';
  }

  setObjectIdOf(book: SyncBook, value: string): void {
    const target = book as LibraryBook;
    if (target.objectID === value) {
      return;
    }
    target.objectID = value || '';
    LibraryStore.shared().scheduleSave();
  }

  shownPercentOf(book: SyncBook): number {
    return (book as LibraryBook).zenPercent;
  }

  setShownPercentOf(book: SyncBook, value: number): void {
    (book as LibraryBook).zenPercent = value;
  }

  pdfPageCountOf(book: SyncBook): number {
    const format = String(book.format || '').toUpperCase();
    if (format === 'PDF' || format === 'CBZ') {
      const count = BookService.shared().pdfPageCount(book.id);
      return count > 0 ? count : book.pageCount;
    }
    return book.pageCount || 0;
  }

  /**
   * The number of pages of a page-based book file.
   *
   * The page count belongs to the file, so a freshly downloaded book takes it
   * from the local copy instead of deriving it from the snapshot.
   */
  async pageCountOfFile(path: string, format: string): Promise<number> {
    const upper = String(format || '').toUpperCase();
    try {
      if (upper === 'PDF') {
        const info = await Native.pdfInfo(path);
        return info.ok && info.pages > 0 ? info.pages : 0;
      }
      if (upper === 'CBZ') {
        const info = await Native.comicInfo(path);
        return info.ok && info.pages > 0 ? info.pages : 0;
      }
    } catch (error) {
      return 0;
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

  sha256File(path: string): Promise<string> {
    const key = path + '|' + FileService.size(path) + '|' + FileService.mtimeMs(path);
    const cached = this.shaCache.get(key);
    if (cached !== undefined) {
      this.shaCache.delete(key);
      this.shaCache.set(key, cached);
      return Promise.resolve(cached);
    }
    const running = this.shaInFlight.get(key);
    if (running !== undefined) {
      return running;
    }
    const task = FileService.sha256FileAsync(path).then((digest: string): string => {
      this.shaInFlight.delete(key);
      if (digest && digest.length === 64) {
        this.shaCache.set(key, digest);
        while (this.shaCache.size > SHA_CACHE_LIMIT) {
          const oldest = this.shaCache.keys().next();
          if (oldest.done) {
            break;
          }
          this.shaCache.delete(oldest.value);
        }
      }
      return digest;
    }, (error: unknown): Promise<string> => {
      this.shaInFlight.delete(key);
      return Promise.reject(error);
    });
    this.shaInFlight.set(key, task);
    return task;
  }

  async yieldUi(): Promise<void> {
    await new Promise<void>((resolve): void => {
      setTimeout(resolve, 0);
    });
  }
}

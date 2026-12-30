import { SyncBook, SyncHost, WebDavTransport, TextModel } from 'easyread_core';
import { LibraryBook } from '../model/LibraryModels';
import { LibraryStore } from './LibraryStore';
import { SettingsStore } from './SettingsStore';
import { BookmarkStore } from './BookmarkStore';
import { BookService } from './BookService';
import { AppPaths, FileService } from './FileService';
import { HashService } from './HashService';
import { HarmonyWebDavTransport } from './WebDavClient';

/**
 * HarmonyOS bindings for the shared sync engine.
 *
 * Everything platform-specific about reconciliation — the library store,
 * bookmarks, local files and settings — lives here. The rules that decide
 * what happens to a book are in ZenSyncEngine.
 */
export class HarmonySyncHost implements SyncHost {
  transport(): WebDavTransport {
    return new HarmonyWebDavTransport();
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

  pdfPageCountOf(book: SyncBook): number {
    return BookService.shared().pdfPageCount(book.id);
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
    return HashService.sha256(FileService.readBytes(path));
  }

  yieldUi(): Promise<void> {
    return Promise.resolve();
  }
}

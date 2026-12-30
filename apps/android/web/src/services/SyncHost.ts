import { SyncBook, SyncHost, TextModel, WebDavTransport } from 'easyread_core';
import { LibraryBook } from '../model/LibraryModels';
import { LibraryStore } from './LibraryStore';
import { SettingsStore } from './SettingsStore';
import { BookmarkStore } from './BookmarkStore';
import { BookService } from './BookService';
import { AppPaths } from './AppPaths';
import { FileService } from './FileService';
import { AndroidWebDavTransport } from './WebDavClient';

/**
 * Android bindings for the shared sync engine.
 *
 * File transfers and hashes use Android's native bridges so large books do
 * not pass through the WebView JSON channel. Decisions about those transfers
 * come from ZenSyncEngine.
 */
export class AndroidSyncHost implements SyncHost {
  /** objectID kept for this session; LibraryBook does not persist it yet. */
  private objectIds: Map<string, string> = new Map<string, string>();

  transport(): WebDavTransport {
    return new AndroidWebDavTransport();
  }

  namespace(): string {
    return 'zenreader';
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
    return this.objectIds.get(book.id) || '';
  }

  setObjectIdOf(book: SyncBook, value: string): void {
    this.objectIds.set(book.id, value);
  }

  shownPercentOf(book: SyncBook): number {
    return (book as LibraryBook).zenPercent;
  }

  setShownPercentOf(book: SyncBook, value: number): void {
    (book as LibraryBook).zenPercent = value;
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

  sha256File(path: string): Promise<string> {
    return Promise.resolve(FileService.sha256File(path));
  }

  async yieldUi(): Promise<void> {
    await new Promise<void>((resolve): void => {
      setTimeout(resolve, 0);
    });
  }
}

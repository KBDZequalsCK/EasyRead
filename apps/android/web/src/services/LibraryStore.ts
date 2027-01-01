import { LibraryBook } from '../model/LibraryModels';
import { AppPaths } from './AppPaths';
import { FileService } from './FileService';
import {
  backupLibraryFileName,
  brokenLibraryFileName,
  chooseLibraryRecovery,
  corruptLibraryFileName,
  isValidLibraryJson,
  shouldPreserveCorruptInBak
} from './LibraryRecovery';
export { BookFormats } from 'easyread_core';

export class LibraryStore {
  private static instance: LibraryStore | null = null;
  books: LibraryBook[] = [];
  lastOpenedId: string = '';
  activeSource: string = 'local';
  /** Non-empty when the shelf file was damaged and had to be recovered. */
  loadWarning: string = '';
  /** Message of the last failed write; empty when the shelf is on disk. */
  lastSaveError: string = '';
  /** Called when a write failed so the UI can tell the user. */
  static onSaveError: ((message: string) => void) | null = null;
  private loaded: boolean = false;
  /**
   * Blocks automatic writes after a damaged load until the user really
   * changed the shelf, so an empty shelf can never overwrite the file.
   */
  private saveBlocked: boolean = false;
  private saveTimer: number = -1;
  private progressTimer: number = -1;

  static shared(): LibraryStore {
    if (LibraryStore.instance === null) {
      LibraryStore.instance = new LibraryStore();
    }
    return LibraryStore.instance;
  }

  load(): void {
    this.books = [];
    this.lastOpenedId = '';
    this.activeSource = 'local';
    this.loadWarning = '';
    this.lastSaveError = '';
    this.saveBlocked = false;
    if (this.saveTimer >= 0) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = -1;
    }
    if (this.progressTimer >= 0) {
      window.clearTimeout(this.progressTimer);
      this.progressTimer = -1;
    }

    const path = AppPaths.libraryFile();
    const backupPath = backupLibraryFileName(path);
    let primaryRaw: string | null = null;
    if (FileService.exists(path)) {
      try {
        primaryRaw = FileService.readText(path);
      } catch (error) {
        primaryRaw = null;
      }
    }
    let backupRaw: string | null = null;
    if (FileService.exists(backupPath)) {
      try {
        backupRaw = FileService.readText(backupPath);
      } catch (error) {
        backupRaw = null;
      }
    }

    const plan = chooseLibraryRecovery(primaryRaw, backupRaw);
    if (plan.preserveCorruptPrimary && primaryRaw !== null) {
      this.preserveDamagedFile(path, primaryRaw, backupRaw);
      this.saveBlocked = true;
    }
    this.loadWarning = plan.warning;

    if (plan.raw.length > 0) {
      try {
        this.applyJson(plan.raw);
      } catch (error) {
        this.books = [];
        this.saveBlocked = true;
        if (this.loadWarning.length === 0) {
          this.loadWarning = '书库文件损坏，已保留备份';
        }
      }
    }
    this.loaded = true;
  }

  /**
   * Keeps a damaged shelf file around before anything else touches it, so the
   * original bytes survive even when the app writes a new shelf later.
   */
  private preserveDamagedFile(path: string, raw: string, backupRaw: string | null): void {
    try {
      FileService.writeTextAtomic(corruptLibraryFileName(path, Date.now()), raw);
      FileService.writeTextAtomic(brokenLibraryFileName(path), raw);
    } catch (error) {
      // Not being able to keep the forensic copy must not stop the recovery.
    }
    try {
      // A broken backup may be replaced by the damaged primary, but a
      // known-good backup is never overwritten by a broken file.
      if (shouldPreserveCorruptInBak(backupRaw)) {
        FileService.writeTextAtomic(backupLibraryFileName(path), raw);
      }
    } catch (error) {
    }
  }

  private applyJson(raw: string): void {
    const root = JSON.parse(raw);
    if (!root || typeof root !== 'object' || !Array.isArray(root.books)) {
      throw new Error('书库 JSON 缺少 books 数组');
    }
    if (typeof root.lastOpenedId === 'string') {
      this.lastOpenedId = root.lastOpenedId;
    }
    if (typeof root.activeSource === 'string' && root.activeSource.length > 0) {
      this.activeSource = root.activeSource;
    }
    const list = root.books;
    for (let i = 0; i < list.length; i++) {
      const book = LibraryStore.bookFromJson(list[i]);
      if (book !== null) {
        this.books.push(book);
      }
    }
  }

  static bookFromJson(node: any): LibraryBook | null {
    if (!node || typeof node.path !== 'string' || node.path.length === 0) {
      return null;
    }
    const book = new LibraryBook();
    book.id = LibraryStore.stringField(node, 'id');
    if (book.id.length === 0) {
      book.id = LibraryStore.makeId();
    }
    book.title = LibraryStore.stringField(node, 'title');
    book.author = LibraryStore.stringField(node, 'author');
    book.format = LibraryStore.stringField(node, 'format');
    book.path = node.path;
    book.size = LibraryStore.numberField(node, 'size', 0);
    book.source = LibraryStore.stringField(node, 'source');
    if (book.source.length === 0) {
      book.source = 'local';
    }
    book.addedAt = LibraryStore.numberField(node, 'addedAt', 0);
    book.progress = LibraryStore.numberField(node, 'progress', 0);
    book.textProgress = LibraryStore.numberField(node, 'textProgress', 0);
    book.progressUpdatedAt = LibraryStore.numberField(node, 'progressUpdatedAt', 0);
    book.zenPercent = LibraryStore.numberField(node, 'zenPercent', -1);
    book.locatorText = LibraryStore.stringField(node, 'locatorText');
    book.locatorProgress = LibraryStore.numberField(node, 'locatorProgress', -1);
    book.coverPath = LibraryStore.stringField(node, 'coverPath');
    book.pageCount = LibraryStore.numberField(node, 'pageCount', 0);
    book.objectID = LibraryStore.stringField(node, 'objectID');
    if (book.title.length === 0) {
      const name = FileService.fileName(book.path);
      const dot = name.lastIndexOf('.');
      book.title = dot > 0 ? name.substring(0, dot) : name;
    }
    return book;
  }

  private static stringField(node: any, key: string): string {
    return node && typeof node[key] === 'string' ? node[key] : '';
  }

  private static numberField(node: any, key: string, fallback: number): number {
    return node && typeof node[key] === 'number' && isFinite(node[key]) ? node[key] : fallback;
  }

  static makeId(): string {
    return 'b' + Date.now().toString(36) + Math.floor(Math.random() * 100000).toString(36);
  }

  static bookToJson(book: LibraryBook): Record<string, unknown> {
    return {
      id: book.id,
      title: book.title,
      author: book.author,
      format: book.format,
      path: book.path,
      size: book.size,
      source: book.source,
      addedAt: book.addedAt,
      progress: book.progress,
      textProgress: book.textProgress,
      progressUpdatedAt: book.progressUpdatedAt,
      zenPercent: book.zenPercent,
      locatorText: book.locatorText,
      locatorProgress: book.locatorProgress,
      coverPath: book.coverPath,
      pageCount: book.pageCount,
      objectID: book.objectID
    };
  }

  private toJson(): string {
    const list: Record<string, unknown>[] = [];
    for (let i = 0; i < this.books.length; i++) {
      list.push(LibraryStore.bookToJson(this.books[i]));
    }
    return JSON.stringify({
      version: 1,
      lastOpenedId: this.lastOpenedId,
      activeSource: this.activeSource,
      books: list
    }, null, 2);
  }

  saveNow(): void {
    if (!this.loaded || this.saveBlocked) {
      return;
    }
    const path = AppPaths.libraryFile();
    const backupPath = backupLibraryFileName(path);
    try {
      if (FileService.exists(path)) {
        // Only roll a valid primary into the backup so a broken file never
        // replaces a known-good backup.
        const previous = FileService.readText(path);
        if (isValidLibraryJson(previous)) {
          FileService.writeTextAtomic(backupPath, previous);
        }
      }
    } catch (error) {
      // A missing backup only costs one recovery round.
    }
    if (!FileService.writeTextAtomic(path, this.toJson())) {
      this.lastSaveError = '书库写入失败：' + path;
      this.reportSaveError(this.lastSaveError);
      return;
    }
    this.lastSaveError = '';
    this.loadWarning = '';
  }

  private reportSaveError(message: string): void {
    const handler = LibraryStore.onSaveError;
    if (handler === null) {
      return;
    }
    try {
      handler(message);
    } catch (error) {
    }
  }

  /**
   * A real user change unlocks the writes again: the shelf the user sees is
   * now authoritative, so it may replace the damaged file.
   */
  private allowUserSave(): void {
    this.saveBlocked = false;
  }

  /** Whether automatic writes are blocked after a damaged load. */
  get writesBlocked(): boolean {
    return this.saveBlocked;
  }

  scheduleSave(): void {
    if (!this.loaded || this.saveBlocked) {
      return;
    }
    // A full shelf write includes the latest progress too, so cancel any
    // pending progress-only timer to avoid writing library.json twice.
    if (this.progressTimer >= 0) {
      window.clearTimeout(this.progressTimer);
      this.progressTimer = -1;
    }
    if (this.saveTimer >= 0) {
      window.clearTimeout(this.saveTimer);
    }
    this.saveTimer = window.setTimeout((): void => {
      this.saveTimer = -1;
      this.saveNow();
    }, 800);
  }

  /**
   * Debounced save for pure progress updates (page turns). Structural shelf
   * changes still use scheduleSave(), and flush() writes immediately once.
   */
  scheduleProgressSave(): void {
    if (!this.loaded || this.saveBlocked) {
      return;
    }
    if (this.saveTimer >= 0) {
      return;
    }
    if (this.progressTimer >= 0) {
      window.clearTimeout(this.progressTimer);
    }
    this.progressTimer = window.setTimeout((): void => {
      this.progressTimer = -1;
      this.saveNow();
    }, 3000);
  }

  flush(): void {
    if (this.saveTimer >= 0) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = -1;
    }
    if (this.progressTimer >= 0) {
      window.clearTimeout(this.progressTimer);
      this.progressTimer = -1;
    }
    this.saveNow();
  }

  find(id: string): LibraryBook | null {
    for (let i = 0; i < this.books.length; i++) {
      if (this.books[i].id === id) {
        return this.books[i];
      }
    }
    return null;
  }

  findByPath(path: string): LibraryBook | null {
    for (let i = 0; i < this.books.length; i++) {
      if (this.books[i].path === path) {
        return this.books[i];
      }
    }
    return null;
  }

  add(book: LibraryBook): void {
    this.allowUserSave();
    for (let i = 0; i < this.books.length; i++) {
      if (this.books[i].path === book.path) {
        this.books[i] = book;
        this.scheduleSave();
        return;
      }
    }
    this.books.push(book);
    this.scheduleSave();
  }

  remove(id: string): void {
    this.allowUserSave();
    const next: LibraryBook[] = [];
    for (let i = 0; i < this.books.length; i++) {
      if (this.books[i].id !== id) {
        next.push(this.books[i]);
      }
    }
    this.books = next;
    if (this.lastOpenedId === id) {
      this.lastOpenedId = '';
    }
    this.scheduleSave();
  }

  bySource(source: string): LibraryBook[] {
    const result: LibraryBook[] = [];
    for (let i = 0; i < this.books.length; i++) {
      if (this.books[i].source === source) {
        result.push(this.books[i]);
      }
    }
    result.sort((a: LibraryBook, b: LibraryBook): number => b.addedAt - a.addedAt);
    return result;
  }

  updateProgress(bookId: string, progress: number, textProgress: number,
    locatorText: string, locatorProgress: number, settled: boolean): void {
    const book = this.find(bookId);
    if (book === null) {
      return;
    }
    book.progress = Math.min(Math.max(progress, 0), 1);
    book.textProgress = Math.min(Math.max(textProgress, 0), 1);
    if (locatorText.length > 0) {
      book.locatorText = locatorText;
      book.locatorProgress = locatorProgress;
    }
    book.progressUpdatedAt = Date.now();
    if (settled) {
      this.allowUserSave();
      this.scheduleProgressSave();
    }
  }

  applyCloudPosition(bookId: string, progress: number, textProgress: number,
    locatorText: string, updatedAt: number): void {
    const book = this.find(bookId);
    if (book === null) {
      return;
    }
    this.allowUserSave();
    book.progress = progress;
    book.textProgress = textProgress;
    book.locatorText = locatorText;
    book.locatorProgress = locatorText.length > 0 ? progress : -1;
    book.progressUpdatedAt = updatedAt;
    this.scheduleSave();
  }
}

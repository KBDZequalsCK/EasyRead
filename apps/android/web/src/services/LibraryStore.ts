import { LibraryBook } from '../model/LibraryModels';
import { AppPaths } from './AppPaths';
import { FileService } from './FileService';
export { BookFormats } from 'easyread_core';

export class LibraryStore {
  private static instance: LibraryStore | null = null;
  books: LibraryBook[] = [];
  lastOpenedId: string = '';
  activeSource: string = 'local';
  private loaded: boolean = false;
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
    this.loaded = true;
    if (!FileService.exists(AppPaths.libraryFile())) {
      return;
    }
    let raw = '';
    try {
      raw = FileService.readText(AppPaths.libraryFile());
      const root = JSON.parse(raw) || {};
      if (typeof root.lastOpenedId === 'string') {
        this.lastOpenedId = root.lastOpenedId;
      }
      if (typeof root.activeSource === 'string' && root.activeSource.length > 0) {
        this.activeSource = root.activeSource;
      }
      const list = root.books;
      if (!Array.isArray(list)) {
        return;
      }
      for (let i = 0; i < list.length; i++) {
        const book = LibraryStore.bookFromJson(list[i]);
        if (book !== null) {
          this.books.push(book);
        }
      }
    } catch (error) {
      try {
        if (raw.length > 0) {
          FileService.writeText(AppPaths.libraryFile() + '.broken', raw);
        }
      } catch (inner) {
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
    if (!this.loaded) {
      return;
    }
    FileService.writeTextAtomic(AppPaths.libraryFile(), this.toJson());
  }

  scheduleSave(): void {
    if (!this.loaded) {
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
    if (!this.loaded) {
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
      this.scheduleProgressSave();
    }
  }

  applyCloudPosition(bookId: string, progress: number, textProgress: number,
    locatorText: string, updatedAt: number): void {
    const book = this.find(bookId);
    if (book === null) {
      return;
    }
    book.progress = progress;
    book.textProgress = textProgress;
    book.locatorText = locatorText;
    book.locatorProgress = locatorText.length > 0 ? progress : -1;
    book.progressUpdatedAt = updatedAt;
    this.scheduleSave();
  }
}

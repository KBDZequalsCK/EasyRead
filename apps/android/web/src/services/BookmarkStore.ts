import { BookmarkItem } from '../model/LibraryModels';
import { AppPaths } from './AppPaths';
import { FileService } from './FileService';

export class BookmarkStore {
  private static instance: BookmarkStore | null = null;
  items: BookmarkItem[] = [];

  static shared(): BookmarkStore {
    if (BookmarkStore.instance === null) {
      BookmarkStore.instance = new BookmarkStore();
    }
    return BookmarkStore.instance;
  }

  load(): void {
    this.items = [];
    if (!FileService.exists(AppPaths.bookmarksFile())) {
      return;
    }
    try {
      const root = JSON.parse(FileService.readText(AppPaths.bookmarksFile())) || {};
      const list = root.items;
      if (!Array.isArray(list)) {
        return;
      }
      for (let i = 0; i < list.length; i++) {
        const node = list[i] || {};
        const item = new BookmarkItem();
        item.id = BookmarkStore.str(node, 'id');
        item.bookId = BookmarkStore.str(node, 'bookId');
        item.progress = BookmarkStore.num(node, 'progress', 0);
        item.textProgress = BookmarkStore.num(node, 'textProgress', 0);
        item.pageIndex = BookmarkStore.num(node, 'pageIndex', -1);
        item.snippet = BookmarkStore.str(node, 'snippet');
        item.note = BookmarkStore.str(node, 'note');
        item.createdAt = BookmarkStore.num(node, 'createdAt', 0);
        if (item.id.length > 0 && item.bookId.length > 0) {
          this.items.push(item);
        }
      }
    } catch (error) {
      // Ignore a damaged bookmark file; new bookmarks will rewrite it.
    }
  }

  private static str(node: any, key: string): string {
    return typeof node[key] === 'string' ? node[key] : '';
  }

  private static num(node: any, key: string, fallback: number): number {
    return typeof node[key] === 'number' ? node[key] : fallback;
  }

  private save(): void {
    const list: any[] = [];
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      list.push({
        id: item.id,
        bookId: item.bookId,
        progress: item.progress,
        textProgress: item.textProgress,
        pageIndex: item.pageIndex,
        snippet: item.snippet,
        note: item.note,
        createdAt: item.createdAt
      });
    }
    if (!FileService.writeTextAtomic(AppPaths.bookmarksFile(),
      JSON.stringify({ version: 1, items: list }, null, 2))) {
      BookmarkStore.reportSaveError('书签保存失败：' + AppPaths.bookmarksFile());
    }
  }

  /** Called when the bookmark file could not be written. */
  static onSaveError: ((message: string) => void) | null = null;

  private static reportSaveError(message: string): void {
    const handler = BookmarkStore.onSaveError;
    if (handler === null) {
      return;
    }
    try {
      handler(message);
    } catch (error) {
    }
  }

  forBook(bookId: string): BookmarkItem[] {
    const result: BookmarkItem[] = [];
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].bookId === bookId) {
        result.push(this.items[i]);
      }
    }
    result.sort((a: BookmarkItem, b: BookmarkItem): number => b.createdAt - a.createdAt);
    return result;
  }

  add(item: BookmarkItem): void {
    if (item.id.length === 0) {
      item.id = 'm' + Date.now().toString(36) + Math.floor(Math.random() * 100000).toString(36);
    }
    if (item.createdAt === 0) {
      item.createdAt = Date.now();
    }
    this.items.push(item);
    this.save();
  }

  updateNote(id: string, note: string, snippet: string): void {
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].id === id) {
        this.items[i].note = note;
        if (snippet.length > 0) {
          this.items[i].snippet = snippet;
        }
        break;
      }
    }
    this.save();
  }

  remove(id: string): void {
    const next: BookmarkItem[] = [];
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].id !== id) {
        next.push(this.items[i]);
      }
    }
    this.items = next;
    this.save();
  }

  removeForBook(bookId: string): void {
    const next: BookmarkItem[] = [];
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].bookId !== bookId) {
        next.push(this.items[i]);
      }
    }
    this.items = next;
    this.save();
  }
}
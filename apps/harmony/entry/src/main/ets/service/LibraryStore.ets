import { LibraryBook } from '../model/LibraryModels';
import { BookFormats, JsonCodec, JsonKind, JsonNode } from 'easyread_core';
import {
  chooseLibraryRecoveryCandidate,
  isValidLibraryJson,
  LibraryRecoveryCandidate,
  shouldPreserveCorruptInBak,
} from '../model/LibraryRecovery';
import { AppPaths, FileService } from './FileService';
export { BookFormats } from 'easyread_core';

export class LibraryStore {
  private static instance: LibraryStore | null = null;
  books: LibraryBook[] = [];
  lastOpenedId: string = '';
  /**
   * Whether the reader was the last visible surface. A cold start restores
   * the last book only when the app went away while reading; after the reader
   * has been closed back to the shelf, launching again shows the shelf.
   */
  resumeReaderOnLaunch: boolean = false;
  activeSource: string = 'local';
  /** Picker URI of the folder linked to the local shelf, if any. */
  localFolderUri: string = '';
  localFolderName: string = '';
  /** Non-empty when load recovered from damage; surfaced once by the UI. */
  loadWarning: string = '';
  private loaded: boolean = false;
  /** Blocks background/automatic writes after a corrupt load until a real user change. */
  private saveBlocked: boolean = false;
  private saveTimer: number = -1;

  static shared(): LibraryStore {
    if (LibraryStore.instance === null) {
      LibraryStore.instance = new LibraryStore();
    }
    return LibraryStore.instance;
  }

  load(): void {
    this.books = [];
    this.lastOpenedId = '';
    this.resumeReaderOnLaunch = false;
    this.activeSource = 'local';
    this.localFolderUri = '';
    this.localFolderName = '';
    this.loadWarning = '';
    this.saveBlocked = false;
    if (this.saveTimer >= 0) {
      clearTimeout(this.saveTimer);
      this.saveTimer = -1;
    }
    this.loaded = false;

    const path = AppPaths.libraryFile();
    const backupPath = path + '.bak';
    // An interrupted atomic write leaves the shelved file next to the
    // library. It is the only copy of that generation when the process died
    // between the two renames, so it is a recovery candidate as well.
    const renameBackupPath = path + '.renamebak';
    const primaryExists = FileService.exists(path);
    let primaryRaw: string | null = null;
    if (primaryExists) {
      try {
        primaryRaw = FileService.readText(path);
      } catch (error) {
        primaryRaw = '';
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
    let renameBackupRaw: string | null = null;
    if (FileService.exists(renameBackupPath)) {
      try {
        renameBackupRaw = FileService.readText(renameBackupPath);
      } catch (error) {
        renameBackupRaw = null;
      }
    }

    const primaryCandidate = new LibraryRecoveryCandidate();
    primaryCandidate.source = 'primary';
    primaryCandidate.raw = primaryRaw;
    const backupCandidate = new LibraryRecoveryCandidate();
    backupCandidate.source = 'backup';
    backupCandidate.raw = backupRaw;
    const renameCandidate = new LibraryRecoveryCandidate();
    renameCandidate.source = 'renamebak';
    renameCandidate.raw = renameBackupRaw;
    const plan = chooseLibraryRecoveryCandidate([primaryCandidate, backupCandidate, renameCandidate]);
    if (plan.preserveCorruptPrimary && primaryRaw !== null) {
      const stamp = Date.now();
      try {
        // Keep an immutable forensic copy before touching anything else.
        FileService.writeTextAtomic(path + '.corrupt-' + stamp, primaryRaw);
        if (shouldPreserveCorruptInBak(backupRaw)) {
          FileService.writeTextAtomic(backupPath, primaryRaw);
        }
      } catch (error) {
      }
      this.saveBlocked = true;
    }
    if (plan.source === 'renamebak') {
      // Put the recovered generation back in place so the next save writes a
      // normal primary file again.
      try {
        FileService.copyFile(renameBackupPath, path);
        FileService.delete(renameBackupPath);
      } catch (error) {
      }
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

  private applyJson(raw: string): void {
    const root = JsonCodec.parse(raw);
    const books = root.get('books');
    if (root.kind !== JsonKind.OBJECT || books === null || books.kind !== JsonKind.ARRAY) {
      throw new Error('书库 JSON 缺少 books 数组');
    }
    const last = root.get('lastOpenedId');
    this.lastOpenedId = last !== null ? last.asString() : '';
    const resume = root.get('resumeReaderOnLaunch');
    this.resumeReaderOnLaunch = resume !== null ? resume.asBool(false) : false;
    const source = root.get('activeSource');
    if (source !== null) {
      this.activeSource = source.asString('local');
    }
    const folderUri = root.get('localFolderUri');
    this.localFolderUri = folderUri !== null ? folderUri.asString() : '';
    const folderName = root.get('localFolderName');
    this.localFolderName = folderName !== null ? folderName.asString() : '';
    for (let i = 0; i < books.arrayValue.length; i++) {
      const book = LibraryStore.bookFromJson(books.arrayValue[i]);
      if (book !== null) {
        this.books.push(book);
      }
    }
  }

  private static bookFromJson(node: JsonNode): LibraryBook | null {
    const path = node.get('path');
    if (path === null || path.asString().length === 0) {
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
    book.path = path.asString();
    book.size = LibraryStore.numberField(node, 'size', 0);
    book.source = LibraryStore.stringField(node, 'source');
    if (book.source.length === 0) {
      book.source = 'local';
    }
    book.addedAt = LibraryStore.numberField(node, 'addedAt', 0);
    book.progress = LibraryStore.numberField(node, 'progress', 0);
    book.textProgress = LibraryStore.numberField(node, 'textProgress', 0);
    book.progressUpdatedAt = LibraryStore.numberField(node, 'progressUpdatedAt', 0);
    book.locatorText = LibraryStore.stringField(node, 'locatorText');
    book.locatorProgress = LibraryStore.numberField(node, 'locatorProgress', -1);
    book.coverPath = LibraryStore.stringField(node, 'coverPath');
    book.pageCount = LibraryStore.numberField(node, 'pageCount', 0);
    book.zenProgress = LibraryStore.numberField(node, 'zenProgress', -1);
    book.objectID = LibraryStore.stringField(node, 'objectID');
    const metadataEdited = node.get('metadataEdited');
    book.metadataEdited = metadataEdited !== null ? metadataEdited.asBool(false) : false;
    if (book.title.length === 0) {
      const name = FileService.fileName(book.path);
      const dot = name.lastIndexOf('.');
      book.title = dot > 0 ? name.substring(0, dot) : name;
    }
    return book;
  }

  private static stringField(node: JsonNode, key: string): string {
    const value = node.get(key);
    return value !== null ? value.asString() : '';
  }

  private static numberField(node: JsonNode, key: string, fallback: number): number {
    const value = node.get(key);
    return value !== null ? value.asNumber(fallback) : fallback;
  }

  static makeId(): string {
    return 'b' + Date.now().toString(36) + Math.floor(Math.random() * 100000).toString(36);
  }

  private toJson(): string {
    const root = JsonNode.object();
    root.set('version', JsonNode.number(1));
    root.set('lastOpenedId', JsonNode.string(this.lastOpenedId));
    root.set('resumeReaderOnLaunch', JsonNode.bool(this.resumeReaderOnLaunch));
    root.set('activeSource', JsonNode.string(this.activeSource));
    root.set('localFolderUri', JsonNode.string(this.localFolderUri));
    root.set('localFolderName', JsonNode.string(this.localFolderName));
    const list = JsonNode.array();
    for (let i = 0; i < this.books.length; i++) {
      const book = this.books[i];
      const node = JsonNode.object();
      node.set('id', JsonNode.string(book.id));
      node.set('title', JsonNode.string(book.title));
      node.set('author', JsonNode.string(book.author));
      node.set('format', JsonNode.string(book.format));
      node.set('path', JsonNode.string(book.path));
      node.set('size', JsonNode.number(book.size));
      node.set('source', JsonNode.string(book.source));
      node.set('addedAt', JsonNode.number(book.addedAt));
      node.set('progress', JsonNode.number(book.progress));
      node.set('textProgress', JsonNode.number(book.textProgress));
      node.set('progressUpdatedAt', JsonNode.number(book.progressUpdatedAt));
      node.set('locatorText', JsonNode.string(book.locatorText));
      node.set('locatorProgress', JsonNode.number(book.locatorProgress));
      node.set('coverPath', JsonNode.string(book.coverPath));
      node.set('pageCount', JsonNode.number(book.pageCount));
      node.set('zenProgress', JsonNode.number(book.zenProgress));
      node.set('objectID', JsonNode.string(book.objectID));
      node.set('metadataEdited', JsonNode.bool(book.metadataEdited));
      list.arrayValue.push(node);
    }
    root.set('books', list);
    return JsonCodec.stringify(root, false, true, false);
  }

  saveNow(): void {
    if (!this.loaded || this.saveBlocked) {
      return;
    }
    const path = AppPaths.libraryFile();
    const backupPath = path + '.bak';
    if (FileService.exists(path)) {
      try {
        // Only roll a valid primary into .bak so a broken file never replaces
        // a known-good backup.
        const previous = FileService.readText(path);
        if (isValidLibraryJson(previous)) {
          FileService.copyFile(path, backupPath);
        }
      } catch (error) {
      }
    }
    FileService.writeTextAtomic(path, this.toJson());
    this.loadWarning = '';
  }

  private allowUserSave(): void {
    this.saveBlocked = false;
  }

  scheduleSave(): void {
    if (!this.loaded || this.saveBlocked) {
      return;
    }
    if (this.saveTimer >= 0) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout((): void => {
      this.saveTimer = -1;
      this.saveNow();
    }, 800);
  }

  flush(): void {
    if (this.saveTimer >= 0) {
      clearTimeout(this.saveTimer);
      this.saveTimer = -1;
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
    const next: LibraryBook[] = [];
    let removed = false;
    for (let i = 0; i < this.books.length; i++) {
      if (this.books[i].id === id) {
        removed = true;
        continue;
      }
      next.push(this.books[i]);
    }
    this.books = next;
    if (this.lastOpenedId === id) {
      this.lastOpenedId = '';
    }
    // A recovery that blocked the automatic writes stays blocked until the
    // user really changes the shelf. A removal that did not touch a book is
    // no such change.
    if (removed) {
      this.allowUserSave();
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
    locatorText: string, locatorProgress: number, settled: boolean,
    zenProgress: number = -1): void {
    const book = this.find(bookId);
    if (book === null) {
      return;
    }
    book.progress = Math.min(Math.max(progress, 0), 1);
    book.textProgress = Math.min(Math.max(textProgress, 0), 1);
    if (zenProgress >= 0) {
      book.zenProgress = Math.min(Math.max(zenProgress, 0), 1);
    }
    if (locatorText.length > 0) {
      book.locatorText = locatorText;
      book.locatorProgress = locatorProgress;
    }
    book.progressUpdatedAt = Date.now();
    if (settled) {
      this.allowUserSave();
      this.scheduleSave();
    }
  }

  applyCloudPosition(bookId: string, progress: number, textProgress: number,
    locatorText: string, updatedAt: number, zenProgress: number = -1): void {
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
    if (zenProgress >= 0) {
      book.zenProgress = Math.min(Math.max(zenProgress, 0), 1);
    }
    this.scheduleSave();
  }
}

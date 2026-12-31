import { ChapterLink, CORE_PARSER_VERSION, HtmlText, RenderedBook, TextChapter, TextModel } from 'easyread_core';
import { BookFormats, LibraryStore } from './LibraryStore';
import { LibraryBook, ReaderChapter, ReaderSettings } from '../model/LibraryModels';
import { AppPaths } from './AppPaths';
import { FileService } from './FileService';
import { RenderService } from './RenderService';
import { READER_DOCUMENT_VERSION, ReaderDocument } from './ReaderDocument';
import * as Native from './NativeBridge';

export class PreparedBook {
  kind: string = 'html';
  url: string = '';
  filePath: string = '';
  chapters: ReaderChapter[] = [];
  error: string = '';
  pageCount: number = 0;
  pages: number = 0;
  pageWidth: number = 0;
  pageHeight: number = 0;
  encodingWarning: string = '';
}

class CachedTextModel {
  key: string = '';
  model: TextModel | null = null;
}

export const MODEL_CACHE_FORMAT_VERSION = 1;
const MODEL_CACHE_MAX_FILES = 50;
const MODEL_CACHE_MAX_BYTES = 200 * 1024 * 1024;
const MODEL_MEMORY_LIMIT = 8;
const MODEL_DISK_MAX_CHARS = 48 * 1024 * 1024;

export function buildModelCacheKey(
  bookId: string,
  size: number,
  mtime: number,
  parserVersion: string = CORE_PARSER_VERSION,
  docVersion: string = READER_DOCUMENT_VERSION
): string {
  return [bookId, size, mtime, parserVersion, docVersion].join('|');
}

export function serializeTextModelCache(key: string, model: TextModel): string {
  const chapters: Record<string, unknown>[] = [];
  const source = model.chapters || [];
  for (let i = 0; i < source.length; i++) {
    const chapter = source[i];
    const entry: Record<string, unknown> = {
      text: chapter.text || '',
      start: chapter.start,
      length: chapter.length
    };
    if (typeof (chapter as unknown as { title?: unknown }).title === 'string') {
      entry.title = (chapter as unknown as { title: string }).title;
    }
    chapters.push(entry);
  }
  return JSON.stringify({
    version: MODEL_CACHE_FORMAT_VERSION,
    key: key,
    model: { totalLength: model.totalLength, chapters: chapters }
  });
}

export function deserializeTextModelCache(raw: string, expectedKey: string): TextModel | null {
  try {
    if (!raw || raw.length === 0) {
      return null;
    }
    const root = JSON.parse(raw);
    if (!root || root.version !== MODEL_CACHE_FORMAT_VERSION || root.key !== expectedKey || !root.model) {
      return null;
    }
    const body = root.model;
    if (!Array.isArray(body.chapters) || typeof body.totalLength !== 'number'
      || !isFinite(body.totalLength) || body.totalLength < 0) {
      return null;
    }
    const model = new TextModel();
    const chapters: TextChapter[] = [];
    for (let i = 0; i < body.chapters.length; i++) {
      const item = body.chapters[i];
      if (!item || typeof item.text !== 'string' || typeof item.start !== 'number'
        || typeof item.length !== 'number' || !isFinite(item.start) || !isFinite(item.length)
        || item.start < 0 || item.length < 0) {
        return null;
      }
      const chapter = new TextChapter();
      chapter.text = item.text;
      chapter.start = item.start;
      chapter.length = item.length;
      if (typeof item.title === 'string') {
        (chapter as unknown as { title: string }).title = item.title;
      }
      chapters.push(chapter);
    }
    model.chapters = chapters;
    model.totalLength = Math.max(0, Math.floor(body.totalLength));
    return model;
  } catch (error) {
    return null;
  }
}

/**
 * Turns a shelf record into something the reader can display. HTML-based
 * formats are parsed here in TypeScript; PDF and CBZ stay native and only
 * hand rendered pages to the WebView.
 */
export class BookService {
  private static instance: BookService | null = null;
  private modelCache: Map<string, CachedTextModel> = new Map<string, CachedTextModel>();
  private pdfPages: Map<string, number> = new Map<string, number>();
  private pdfSizes: Map<string, { width: number; height: number }> = new Map();

  static shared(): BookService {
    if (BookService.instance === null) {
      BookService.instance = new BookService();
    }
    return BookService.instance;
  }

  async prepare(book: LibraryBook, settings: ReaderSettings): Promise<PreparedBook> {
    const prepared = new PreparedBook();
    if (!FileService.exists(book.path)) {
      prepared.error = '书籍文件已不存在：' + FileService.fileName(book.path);
      return prepared;
    }
    const format = book.format.toUpperCase();
    if (format === 'PDF') {
      prepared.kind = 'pdf';
      prepared.filePath = book.path;
      const info = await Native.pdfInfo(book.path);
      if (!info.ok || !info.pages) {
        prepared.error = 'PDF 打开失败：' + (info.error || '无法读取页数');
        return prepared;
      }
      this.setPdfPageCount(book, info.pages);
      this.pdfSizes.set(book.id, {
        width: info.width || 0,
        height: info.height || 0
      });
      prepared.pageCount = info.pages;
      prepared.pages = info.pages;
      prepared.pageWidth = info.width || 0;
      prepared.pageHeight = info.height || 0;
      for (let i = 0; i < info.pages; i++) {
        const link = new ChapterLink();
        link.title = '第 ' + (i + 1) + ' 页';
        link.progress = info.pages > 1 ? i / (info.pages - 1) : 0;
        link.pageIndex = i;
        prepared.chapters.push(BookService.toReaderChapter(link));
      }
      return prepared;
    }
    if (format === 'CBZ') {
      const info = await Native.comicInfo(book.path);
      if (!info.ok || !info.pages) {
        prepared.error = '漫画打开失败：' + (info.error || '这本 CBZ 里没有图片页');
        return prepared;
      }
      prepared.kind = 'comic';
      prepared.filePath = book.path;
      prepared.pages = info.pages;
      prepared.pageCount = info.pages;
      // Persist comic page count so CBZ page-mode progress syncs after restart.
      this.setPdfPageCount(book, info.pages);
      for (let i = 0; i < info.pages; i++) {
        const link = new ChapterLink();
        link.title = '第 ' + (i + 1) + ' 页';
        link.progress = i / info.pages;
        link.pageIndex = i;
        prepared.chapters.push(BookService.toReaderChapter(link));
      }
      this.ensureComicCover(book);
      return prepared;
    }

    let rendered: RenderedBook;
    try {
      rendered = this.render(book, settings);
    } catch (error) {
      prepared.error = '解析失败：' + BookService.errorText(error);
      return prepared;
    }
    if (rendered.error.length > 0) {
      prepared.error = rendered.error;
      return prepared;
    }
    if (typeof rendered.encodingWarning === 'string' && rendered.encodingWarning.length > 0) {
      prepared.encodingWarning = rendered.encodingWarning;
    }
    // Formats without a native heading hierarchy still need collapsible book
    // groups when the file is a collection; this only touches flat tables
    // that contain volume dividers or repeated per-book contents pages.
    HtmlText.normalizeChapterLevels(rendered.chapters,
      rendered.title.length > 0 ? rendered.title : book.title);
    if (rendered.html.trim().length === 0) {
      prepared.error = '这本书没有可显示的正文';
      return prepared;
    }
    prepared.kind = 'html';
    for (let i = 0; i < rendered.chapters.length; i++) {
      prepared.chapters.push(BookService.toReaderChapter(rendered.chapters[i]));
    }

    if (rendered.title.length > 0) {
      book.title = rendered.title;
    }
    if (rendered.author.length > 0) {
      book.author = rendered.author;
    }
    LibraryStore.shared().scheduleSave();

    const directory = AppPaths.readerCache() + '/' + book.id;
    FileService.ensureDir(directory);
    for (let i = 0; i < rendered.assets.length; i++) {
      const asset = rendered.assets[i];
      const relative = BookService.safeAssetPath(asset.path);
      if (relative.length === 0) {
        continue;
      }
      const target = directory + '/' + relative;
      if (FileService.exists(target) && FileService.size(target) === asset.bytes.length) {
        continue;
      }
      FileService.writeBytes(target, asset.bytes);
    }
    const document = ReaderDocument.build(book, rendered.html, rendered.css, settings);
    FileService.writeText(directory + '/index.html', document);
    prepared.url = '/book/' + encodeURIComponent(book.id) + '/index.html';

    if (rendered.coverPath.length > 0) {
      this.writeCoverFromAssets(book, rendered);
    }
    this.storeModel(book, rendered.textModel);
    return prepared;
  }

  private render(book: LibraryBook, settings: ReaderSettings): RenderedBook {
    return RenderService.render(book, settings, (relativePath: string): Uint8Array | null => {
      const resolved = FileService.parent(book.path) + '/' + relativePath;
      if (!FileService.exists(resolved)) {
        return null;
      }
      return FileService.readBytes(resolved);
    });
  }

  private static toReaderChapter(link: ChapterLink): ReaderChapter {
    const chapter = new ReaderChapter();
    chapter.title = link.title;
    chapter.progress = link.progress;
    chapter.anchorId = link.anchorId;
    chapter.locatorText = link.locatorText;
    chapter.level = link.level;
    chapter.pageIndex = link.pageIndex;
    return chapter;
  }

  private writeCoverFromAssets(book: LibraryBook, rendered: RenderedBook): void {
    for (let i = 0; i < rendered.assets.length; i++) {
      if (rendered.assets[i].path === rendered.coverPath) {
        const extension = BookService.extensionOf(rendered.coverPath);
        this.writeCover(book, rendered.assets[i].bytes, extension);
        return;
      }
    }
  }

  private writeCover(book: LibraryBook, bytes: Uint8Array, extension: string): void {
    if (bytes.length === 0) {
      return;
    }
    FileService.ensureDir(AppPaths.coverCache());
    const path = AppPaths.coverCache() + '/' + book.id + '.' + extension;
    FileService.writeBytes(path, bytes);
    book.coverPath = path;
    LibraryStore.shared().scheduleSave();
  }

  private ensureComicCover(book: LibraryBook): void {
    if (book.coverPath.length > 0 && FileService.exists(book.coverPath)) {
      return;
    }
    setTimeout((): void => {
      Native.comicPage(book.path, 0).then((page): void => {
        if (page.ok && page.path) {
          book.coverPath = page.path;
          LibraryStore.shared().scheduleSave();
        }
      }).catch((): void => {
      });
    }, 30);
  }

  private static extensionOf(path: string): string {
    const extension = FileService.extension(path);
    return extension.length > 0 ? extension : 'jpg';
  }

  /**
   * Asset names inside EPUB/MOBI archives are untrusted; keep every file
   * inside the book cache by rejecting absolute paths and parent segments.
   */
  private static safeAssetPath(path: string): string {
    const normalized = path.replace(/\\/g, '/');
    if (normalized.length === 0 || normalized.charAt(0) === '/') {
      return '';
    }
    const parts: string[] = [];
    const segments = normalized.split('/');
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      if (segment.length === 0 || segment === '.') {
        continue;
      }
      if (segment === '..') {
        return '';
      }
      parts.push(segment);
    }
    return parts.join('/');
  }

  async comicPage(book: LibraryBook, index: number): Promise<{ path: string; width: number; height: number } | null> {
    const page = await Native.comicPage(book.path, index);
    if (!page.ok || !page.path) {
      return null;
    }
    return { path: page.path, width: page.width || 0, height: page.height || 0 };
  }

  setPdfPageCount(book: LibraryBook, count: number): void {
    if (count > 0) {
      this.pdfPages.set(book.id, count);
      if (book.pageCount !== count) {
        book.pageCount = count;
        LibraryStore.shared().scheduleSave();
      }
    }
  }

  pdfPageCount(bookId: string): number {
    const count = this.pdfPages.get(bookId);
    if (count !== undefined) {
      return count;
    }
    const book = LibraryStore.shared().find(bookId);
    return book !== null ? book.pageCount : 0;
  }

  pdfPageAspect(bookId: string): number {
    const size = this.pdfSizes.get(bookId);
    if (size && size.width > 0) {
      return size.height / size.width;
    }
    return 1.414;
  }

  private preheatGate: (() => boolean) | null = null;

  setPreheatGate(gate: (() => boolean) | null): void {
    this.preheatGate = gate;
  }

  private modelKey(book: LibraryBook): string {
    return buildModelCacheKey(book.id, FileService.size(book.path), FileService.mtimeMs(book.path));
  }

  private modelFilePath(book: LibraryBook): string {
    const stem = String(book.id || '').replace(/[^A-Za-z0-9._-]/g, '_') || 'book';
    return AppPaths.modelsCache() + '/' + stem + '.json';
  }

  private rememberModel(path: string, key: string, model: TextModel | null): void {
    const entry = new CachedTextModel();
    entry.key = key;
    entry.model = model;
    if (this.modelCache.has(path)) {
      this.modelCache.delete(path);
    }
    this.modelCache.set(path, entry);
    while (this.modelCache.size > MODEL_MEMORY_LIMIT) {
      const oldest = this.modelCache.keys().next();
      if (oldest.done) {
        break;
      }
      this.modelCache.delete(oldest.value);
    }
  }

  textModel(book: LibraryBook): TextModel | null {
    const format = book.format.toUpperCase();
    if (format === 'PDF' || format === 'CBZ') {
      return null;
    }
    const key = this.modelKey(book);
    const cached = this.modelCache.get(book.path);
    if (cached !== undefined && cached.key === key) {
      return cached.model;
    }
    // Try persisted model JSON before paying for a full book re-parse.
    const file = this.modelFilePath(book);
    try {
      if (FileService.exists(file)) {
        const fromDisk = deserializeTextModelCache(FileService.readText(file), key);
        if (fromDisk !== null) {
          this.rememberModel(book.path, key, fromDisk);
          return fromDisk;
        }
      }
    } catch (error) {
      // Corrupt or unreadable disk cache falls back to parsing below.
    }
    let model: TextModel | null = null;
    try {
      const rendered = RenderService.render(book, new ReaderSettings(), null);
      model = rendered.textModel;
    } catch (error) {
      model = null;
    }
    this.rememberModel(book.path, key, model);
    if (model !== null) {
      this.writeModelToDisk(book, key, model);
    }
    return model;
  }

  private writeModelToDisk(book: LibraryBook, key: string, model: TextModel): void {
    try {
      if (model.totalLength <= 0) {
        return;
      }
      const serialized = serializeTextModelCache(key, model);
      if (serialized.length > MODEL_DISK_MAX_CHARS) {
        return;
      }
      FileService.ensureDir(AppPaths.modelsCache());
      FileService.writeTextAtomic(this.modelFilePath(book), serialized);
      this.trimModelCache();
    } catch (error) {
      // Disk model caching is an optimization; never fail sync or reading.
    }
  }

  private trimModelCache(): void {
    try {
      const directory = AppPaths.modelsCache();
      const names = FileService.list(directory).filter((name: string): boolean => name.endsWith('.json'));
      const entries: Array<{ path: string; mtime: number; size: number }> = [];
      let totalBytes = 0;
      for (let i = 0; i < names.length; i++) {
        const full = directory + '/' + names[i];
        const size = FileService.size(full);
        totalBytes += size;
        entries.push({ path: full, mtime: FileService.mtimeMs(full), size: size });
      }
      if (entries.length <= MODEL_CACHE_MAX_FILES && totalBytes <= MODEL_CACHE_MAX_BYTES) {
        return;
      }
      entries.sort((a, b): number => a.mtime - b.mtime);
      let count = entries.length;
      for (let i = 0; i < entries.length && (count > MODEL_CACHE_MAX_FILES || totalBytes > MODEL_CACHE_MAX_BYTES); i++) {
        if (FileService.exists(entries[i].path)) {
          FileService.delete(entries[i].path);
        }
        totalBytes -= entries[i].size;
        count--;
      }
    } catch (error) {
      // LRU pruning is best-effort.
    }
  }

  private storeModel(book: LibraryBook, model: TextModel | null): void {
    if (model === null || model.totalLength <= 0) {
      return;
    }
    const key = this.modelKey(book);
    this.rememberModel(book.path, key, model);
    this.writeModelToDisk(book, key, model);
  }

  /**
   * The native picker already copied the files into the sandbox. This creates
   * the shelf records and kicks off cover extraction in the background.
   */
  importFiles(files: { name: string; path: string; size: number }[], source: string): LibraryBook[] {
    const store = LibraryStore.shared();
    const imported: LibraryBook[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const fileName = file.name;
      const extension = FileService.extension(fileName);
      const format = BookFormats.fromExtension(extension);
      if (format.length === 0) {
        continue;
      }
      const dot = fileName.lastIndexOf('.');
      const stem = dot > 0 ? fileName.substring(0, dot) : fileName;
      let duplicate = false;
      for (let b = 0; b < store.books.length; b++) {
        if (store.books[b].source === source && store.books[b].format === format &&
          store.books[b].title === stem && Math.abs(store.books[b].size - file.size) < 2) {
          duplicate = true;
          break;
        }
      }
      if (duplicate) {
        Native.removeFile(file.path);
        continue;
      }
      const book = new LibraryBook();
      book.id = LibraryStore.makeId();
      book.title = stem;
      book.format = format;
      book.path = file.path;
      book.size = file.size > 0 ? file.size : FileService.size(file.path);
      book.source = source;
      book.addedAt = Date.now();
      store.add(book);
      imported.push(book);
      if (format === 'EPUB' || format === 'CBZ' || format === 'MOBI' ||
        format === 'AZW' || format === 'AZW3' || format === 'FB2') {
        this.extractCoverQuickly(book);
      }
    }
    store.flush();
    this.scheduleModelPreheat(imported);
    return imported;
  }

  private scheduleModelPreheat(books: LibraryBook[]): void {
    const candidates = books.filter((book: LibraryBook): boolean => {
      const format = book.format.toUpperCase();
      return format !== 'PDF' && format !== 'CBZ' && book.size <= 64 * 1024 * 1024;
    });
    if (candidates.length === 0) {
      return;
    }
    setTimeout((): void => {
      void (async (): Promise<void> => {
        for (let i = 0; i < candidates.length; i++) {
          // Yield between books so import toasts, cover extraction and page
          // turns are never starved by back-to-back full parses.
          await new Promise<void>((resolve: () => void): void => {
            setTimeout(resolve, 250);
          });
          if (this.preheatGate !== null) {
            for (let wait = 0; wait < 30 && this.preheatGate !== null && this.preheatGate(); wait++) {
              await new Promise<void>((resolve: () => void): void => {
                setTimeout(resolve, 1000);
              });
            }
          }
          const book = candidates[i];
          if (LibraryStore.shared().find(book.id) === null) {
            continue;
          }
          try {
            this.textModel(book);
          } catch (error) {
            // Preheating is optional.
          }
        }
      })();
    }, 1500);
  }

  private extractCoverQuickly(book: LibraryBook): void {
    if (book.size > 120 * 1024 * 1024) {
      // Huge files get their cover when first opened; reading them twice
      // during import would make the picker feel stuck.
      return;
    }
    setTimeout((): void => {
      try {
        if (book.format === 'CBZ') {
          this.ensureComicCover(book);
          return;
        }
        let rendered: RenderedBook;
        if (book.format === 'MOBI' || book.format === 'AZW' || book.format === 'AZW3' ||
          book.format === 'FB2') {
          rendered = RenderService.render(book, new ReaderSettings(), null);
        } else {
          rendered = RenderService.render(book, new ReaderSettings(), null);
        }
        if (rendered.coverPath.length > 0) {
          for (let i = 0; i < rendered.assets.length; i++) {
            if (rendered.assets[i].path === rendered.coverPath) {
              this.writeCover(book, rendered.assets[i].bytes, BookService.extensionOf(rendered.coverPath));
              break;
            }
          }
        }
        if (rendered.title.length > 0) {
          book.title = rendered.title;
        }
        if (rendered.author.length > 0) {
          book.author = rendered.author;
        }
        LibraryStore.shared().scheduleSave();
      } catch (error) {
        // Cover extraction is optional.
      }
    }, 80);
  }

  deleteBookData(book: LibraryBook): void {
    FileService.delete(book.coverPath);
    FileService.delete(book.path);
    FileService.delete(AppPaths.readerCache() + '/' + book.id);
    if (book.format === 'PDF') {
      Native.pdfClear(book.path);
    }
    Native.comicClear(book.path);
    FileService.delete(this.modelFilePath(book));
    this.modelCache.delete(book.path);
    this.pdfSizes.delete(book.id);
    this.pdfPages.delete(book.id);
  }

  private static errorText(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }
}
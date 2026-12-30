import { fileIo as fs, fileUri, picker } from '@kit.CoreFileKit';
import { LibraryBook } from '../model/LibraryModels';
import { AppContext, FileService } from './FileService';

/** The user-visible copy that backs “打开本地文件位置”. */
export class BookLocationResult {
  /** URI of the app's Download directory, handed to the system file manager. */
  directoryUri: string = '';
  /** Readable file name used inside that directory. */
  fileName: string = '';
  /** True when this call copied the book into the Download directory. */
  copied: boolean = false;
  error: string = '';
}

/**
 * HarmonyOS keeps imported books inside the app sandbox, which the system file
 * manager cannot browse. “打开本地文件位置” therefore keeps a user-visible copy
 * named after the book's metadata in Download/<bundleName>/ and opens that
 * folder, instead of exposing the sandbox path.
 *
 * The Download directory is obtained through DocumentViewPicker's DOWNLOAD
 * mode, which needs no permission and returns a persistent directory URI.
 */
export class BookLocationService {
  private static instance: BookLocationService | null = null;
  private downloadDirUri: string = '';

  static shared(): BookLocationService {
    if (BookLocationService.instance === null) {
      BookLocationService.instance = new BookLocationService();
    }
    return BookLocationService.instance;
  }

  /**
   * Ensures the book exists under Download/<bundleName>/ with a name built
   * from its title and author. Returns the directory URI to open and the file
   * name, or an error message for the UI.
   */
  async prepare(book: LibraryBook): Promise<BookLocationResult> {
    const result = new BookLocationResult();
    if (!FileService.exists(book.path)) {
      result.error = '本地文件不存在，请重新导入或同步这本书';
      return result;
    }
    let directoryUri = await this.ensureDownloadDir();
    if (directoryUri.length === 0) {
      result.error = '无法访问系统「下载」目录，请在系统设置中允许 EasyRead 保存文件';
      return result;
    }
    const fileName = BookLocationService.displayFileName(book);
    let error = await this.copyInto(directoryUri, book, fileName, result);
    if (error.length > 0) {
      // The user may have renamed or deleted Download/<bundleName>/ outside
      // the app; that revokes the grant. Ask the picker for a fresh one once.
      this.downloadDirUri = '';
      const retryUri = await this.ensureDownloadDir();
      if (retryUri.length > 0 && retryUri !== directoryUri) {
        directoryUri = retryUri;
        result.copied = false;
        error = await this.copyInto(directoryUri, book, fileName, result);
      }
    }
    result.directoryUri = directoryUri;
    result.fileName = fileName;
    result.error = error;
    return result;
  }

  /**
   * Copies the book into the Download directory. Returns '' on success (or
   * when the same-size export is already there), or an error message.
   */
  private async copyInto(directoryUri: string, book: LibraryBook, fileName: string,
    result: BookLocationResult): Promise<string> {
    let directoryPath = '';
    try {
      directoryPath = new fileUri.FileUri(directoryUri).path;
    } catch (error) {
      directoryPath = '';
    }
    if (directoryPath.length === 0) {
      return '无法解析系统「下载」目录';
    }
    const target = directoryPath + '/' + fileName;
    if (book.size > 0 && FileService.exists(target) && FileService.size(target) === book.size) {
      return '';
    }
    try {
      const source = fs.openSync(book.path, fs.OpenMode.READ_ONLY);
      try {
        // copyFile mode 0 overwrites an older export with the same name.
        await fs.copyFile(source.fd, target);
      } finally {
        fs.closeSync(source.fd);
      }
      result.copied = true;
      return '';
    } catch (error) {
      return '导出到系统「下载」失败：' + BookLocationService.errorText(error);
    }
  }

  private async ensureDownloadDir(): Promise<string> {
    if (this.downloadDirUri.length > 0) {
      return this.downloadDirUri;
    }
    try {
      const options = new picker.DocumentSaveOptions();
      // DOWNLOAD mode skips the file picker and returns the app's own
      // Download/<bundleName>/ directory with a persistent grant.
      options.pickerMode = picker.DocumentPickerMode.DOWNLOAD;
      const savePicker = new picker.DocumentViewPicker(AppContext.abilityContext());
      const uris = await savePicker.save(options);
      if (uris.length > 0 && uris[0].length > 0) {
        this.downloadDirUri = uris[0];
        return this.downloadDirUri;
      }
    } catch (error) {
    }
    return '';
  }

  /**
   * “书名 (作者).格式”，matching the names ZenReader uses for synced books.
   * Author is skipped when the title already contains it.
   */
  private static displayFileName(book: LibraryBook): string {
    let name = BookLocationService.sanitize(book.title);
    if (name.length === 0) {
      name = '未命名书籍';
    }
    const author = BookLocationService.sanitize(book.author);
    if (author.length > 0 &&
      BookLocationService.normalize(name).indexOf(BookLocationService.normalize(author)) < 0) {
      name = name + ' (' + author + ')';
    }
    if (name.length > 120) {
      name = name.substring(0, 120);
    }
    while (name.endsWith('.') || name.endsWith(' ')) {
      name = name.substring(0, name.length - 1);
    }
    let format = book.format.length > 0 ? book.format.toLowerCase() : FileService.extension(book.path);
    if (format.length === 0) {
      return name;
    }
    if (name.toLowerCase().endsWith('.' + format)) {
      return name;
    }
    return name + '.' + format;
  }

  private static sanitize(value: string): string {
    let text = value
      .split('\n').join(' ')
      .split('\r').join(' ')
      .split('\t').join(' ')
      .replace(/[\/\\:*?"<>|]/g, ' ');
    while (text.indexOf('  ') >= 0) {
      text = text.split('  ').join(' ');
    }
    return text.trim();
  }

  private static normalize(value: string): string {
    return value
      .split('\u3000').join('')
      .split(' ').join('')
      .split('（').join('(')
      .split('）').join(')')
      .split('：').join(':')
      .toLowerCase();
  }

  private static errorText(error: Object): string {
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }
}

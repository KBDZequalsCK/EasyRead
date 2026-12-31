import { common } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';

export class AppContext {
  private static context: common.UIAbilityContext | null = null;
  private static window: window.Window | null = null;

  static init(context: common.UIAbilityContext, mainWindow: window.Window): void {
    AppContext.context = context;
    AppContext.window = mainWindow;
  }

  static abilityContext(): common.UIAbilityContext {
    if (AppContext.context === null) {
      throw new Error('应用上下文尚未初始化');
    }
    return AppContext.context;
  }

  static mainWindow(): window.Window | null {
    return AppContext.window;
  }

  static filesDir(): string {
    return AppContext.abilityContext().filesDir;
  }

  static cacheDir(): string {
    return AppContext.abilityContext().cacheDir;
  }
}

export class AppPaths {
  static root(): string {
    return AppContext.filesDir() + '/EasyRead';
  }

  static localBooks(): string {
    return AppPaths.root() + '/Books';
  }

  static cloudBooks(): string {
    return AppPaths.root() + '/ZenReaderBooks';
  }

  static libraryFile(): string {
    return AppPaths.root() + '/library.json';
  }

  static settingsFile(): string {
    return AppPaths.root() + '/settings.json';
  }

  static bookmarksFile(): string {
    return AppPaths.root() + '/bookmarks.json';
  }

  static syncFile(): string {
    return AppPaths.root() + '/sync.json';
  }

  static privacyFile(): string {
    return AppPaths.root() + '/privacy.json';
  }

  static cacheRoot(): string {
    return AppContext.cacheDir() + '/EasyRead';
  }

  static readerCache(): string {
    return AppPaths.cacheRoot() + '/Reader';
  }

  static coverCache(): string {
    return AppPaths.cacheRoot() + '/Covers';
  }

  static comicCache(): string {
    return AppPaths.cacheRoot() + '/Comic';
  }
}

export class FileService {
  static ensureBaseDirs(): void {
    const dirs: string[] = [
      AppPaths.root(), AppPaths.localBooks(), AppPaths.cloudBooks(),
      AppPaths.cacheRoot(), AppPaths.readerCache(), AppPaths.coverCache(), AppPaths.comicCache()
    ];
    for (let i = 0; i < dirs.length; i++) {
      FileService.ensureDir(dirs[i]);
    }
    FileService.cleanupFilesEnding(AppPaths.root(), '.tmp');
    FileService.cleanupFilesEnding(AppPaths.cloudBooks(), '.part');
  }

  private static cleanupFilesEnding(dir: string, suffix: string): void {
    const names = FileService.list(dir);
    for (let i = 0; i < names.length; i++) {
      if (!names[i].endsWith(suffix)) {
        continue;
      }
      try {
        FileService.delete(dir + '/' + names[i]);
      } catch (error) {
      }
    }
  }

  static ensureDir(path: string): void {
    if (!fs.accessSync(path)) {
      fs.mkdirSync(path, true);
    }
  }

  static exists(path: string): boolean {
    if (path.length === 0) {
      return false;
    }
    return fs.accessSync(path);
  }

  static size(path: string): number {
    try {
      return fs.statSync(path).size;
    } catch (error) {
      return 0;
    }
  }

  static mtimeMs(path: string): number {
    try {
      return Math.round(fs.statSync(path).mtime * 1000);
    } catch (error) {
      return 0;
    }
  }

  static readBytes(path: string): Uint8Array {
    const stat = fs.statSync(path);
    const size = stat.size;
    const maxBytes = 512 * 1024 * 1024;
    if (isNaN(size) || !isFinite(size) || size < 0 || Math.floor(size) !== size ||
      size > 2147483647 || size > maxBytes) {
      throw new Error('文件大小超出可安全读取范围（最大 512MB）：' + path);
    }
    const file = fs.openSync(path, fs.OpenMode.READ_ONLY);
    try {
      const result = new Uint8Array(size);
      if (size === 0) {
        return result;
      }
      let offset = fs.readSync(file.fd, result.buffer);
      if (offset < 0) {
        offset = 0;
      }
      if (offset < size) {
        const scratch = new ArrayBuffer(Math.min(4 * 1024 * 1024, size - offset));
        while (offset < size) {
          const want = Math.min(scratch.byteLength, size - offset);
          const read = fs.readSync(file.fd, scratch, { length: want });
          if (read <= 0) {
            break;
          }
          result.set(new Uint8Array(scratch, 0, read), offset);
          offset += read;
        }
      }
      if (offset !== size) {
        throw new Error('文件读取不完整（预期 ' + size + ' 字节，实际 ' + offset + '）：' + path);
      }
      const probe = new ArrayBuffer(1);
      if (fs.readSync(file.fd, probe, { length: 1 }) > 0) {
        throw new Error('文件在读取过程中被修改，大小不一致：' + path);
      }
      return result;
    } finally {
      fs.closeSync(file.fd);
    }
  }

  static readText(path: string): string {
    const bytes = FileService.readBytes(path);
    if (bytes.length === 0) {
      return '';
    }
    const text = new util.TextDecoder('utf-8', { ignoreBOM: true }).decodeWithStream(bytes);
    return text ? text : '';
  }

  static writeFdAll(fd: number, bytes: Uint8Array): void {
    let offset = 0;
    while (offset < bytes.length) {
      const start = bytes.byteOffset + offset;
      const end = bytes.byteOffset + bytes.length;
      const piece: ArrayBuffer = start === 0 && end === bytes.buffer.byteLength
        ? bytes.buffer as ArrayBuffer
        : bytes.buffer.slice(start, end);
      const written = fs.writeSync(fd, piece);
      if (written <= 0) {
        throw new Error('文件写入失败：writeSync 返回 ' + written);
      }
      offset += written;
    }
    if (offset !== bytes.length) {
      throw new Error('文件写入不完整：' + offset + '/' + bytes.length);
    }
  }

  static writeBytes(path: string, bytes: Uint8Array): void {
    FileService.ensureDir(FileService.parent(path));
    const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
    try {
      FileService.writeFdAll(file.fd, bytes);
      fs.fsyncSync(file.fd);
    } finally {
      fs.closeSync(file.fd);
    }
  }

  static writeBytesAtomic(path: string, bytes: Uint8Array): void {
    const temporary = path + '.tmp';
    try {
      FileService.writeBytes(temporary, bytes);
      FileService.renameReplacing(temporary, path);
    } catch (error) {
      FileService.delete(temporary);
      throw error as Error;
    }
  }

  static renameReplacing(temporary: string, destination: string): void {
    try {
      fs.renameSync(temporary, destination);
      return;
    } catch (firstError) {
      const backup = destination + '.renamebak';
      FileService.delete(backup);
      if (FileService.exists(destination)) {
        fs.renameSync(destination, backup);
      }
      try {
        fs.renameSync(temporary, destination);
        FileService.delete(backup);
      } catch (error) {
        if (FileService.exists(backup) && !FileService.exists(destination)) {
          try {
            fs.renameSync(backup, destination);
          } catch (restoreError) {
          }
        }
        throw error as Error;
      }
    }
  }

  static copyFile(source: string, destination: string): void {
    FileService.ensureDir(FileService.parent(destination));
    fs.copyFileSync(source, destination);
  }

  static writeText(path: string, text: string): void {
    if (!text || text.length === 0) {
      // util.TextEncoder.encodeInto('') is not reliable on every device build;
      // write an explicit empty buffer instead of passing a possibly undefined.
      FileService.writeBytes(path, new Uint8Array(0));
      return;
    }
    const encoder = new util.TextEncoder();
    FileService.writeBytes(path, encoder.encodeInto(text));
  }

  static writeTextAtomic(path: string, text: string): void {
    const temporary = path + '.tmp';
    try {
      // writeText -> writeBytes fsyncs the complete .tmp before rename; POSIX
      // rename replaces an existing target atomically.
      FileService.writeText(temporary, text);
    } catch (error) {
      FileService.delete(temporary);
      throw error as Error;
    }
    try {
      fs.renameSync(temporary, path);
    } catch (firstError) {
      try {
        FileService.renameReplacing(temporary, path);
      } catch (error) {
        FileService.delete(temporary);
        throw error as Error;
      }
    }
  }

  static delete(path: string): void {
    if (FileService.exists(path)) {
      fs.unlinkSync(path);
    }
  }

  static list(path: string): string[] {
    try {
      return fs.listFileSync(path);
    } catch (error) {
      return [];
    }
  }

  static parent(path: string): string {
    const index = path.lastIndexOf('/');
    return index > 0 ? path.substring(0, index) : path;
  }

  static fileName(path: string): string {
    const index = path.lastIndexOf('/');
    return index >= 0 ? path.substring(index + 1) : path;
  }

  static extension(path: string): string {
    const name = FileService.fileName(path);
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.substring(dot + 1).toLowerCase() : '';
  }

  private static uniqueDestination(destinationDir: string, preferredName: string): string {
    let name = preferredName.length > 0 ? preferredName : 'book';
    name = name.replace(/[\/\\:*?"<>|]/g, '_');
    let destination = destinationDir + '/' + name;
    if (FileService.exists(destination)) {
      const dot = name.lastIndexOf('.');
      const stem = dot > 0 ? name.substring(0, dot) : name;
      const suffix = dot > 0 ? name.substring(dot) : '';
      const stamp = Date.now().toString();
      destination = destinationDir + '/' + stem + '-' + stamp + suffix;
    }
    return destination;
  }

  /** Copies a picker URI into the app sandbox and returns the new path. */
  static copyFromUri(uri: string, destinationDir: string, preferredName: string): string {
    FileService.ensureDir(destinationDir);
    const destination = FileService.uniqueDestination(destinationDir, preferredName);
    const source = fs.openSync(uri, fs.OpenMode.READ_ONLY);
    const target = fs.openSync(destination, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
    try {
      const buffer = new ArrayBuffer(1024 * 1024);
      while (true) {
        const read = fs.readSync(source.fd, buffer);
        if (read <= 0) {
          break;
        }
        FileService.writeFdAll(target.fd, new Uint8Array(buffer, 0, read));
      }
      fs.fsyncSync(target.fd);
    } finally {
      fs.closeSync(source.fd);
      fs.closeSync(target.fd);
    }
    return destination;
  }

  /**
   * Asynchronous variant used for folder imports. The native copy runs off the
   * UI thread, so importing a directory with hundreds of megabytes of books
   * does not freeze the shelf the way the synchronous loop above would.
   */
  static async copyFromUriAsync(uri: string, destinationDir: string,
    preferredName: string): Promise<string> {
    FileService.ensureDir(destinationDir);
    const destination = FileService.uniqueDestination(destinationDir, preferredName);
    const source = fs.openSync(uri, fs.OpenMode.READ_ONLY);
    try {
      await fs.copyFile(source.fd, destination);
    } finally {
      fs.closeSync(source.fd);
    }
    return destination;
  }

  static uriFileName(uri: string): string {
    const index = uri.lastIndexOf('/');
    const raw = index >= 0 ? uri.substring(index + 1) : uri;
    try {
      return decodeURIComponent(raw);
    } catch (error) {
      return raw;
    }
  }
}

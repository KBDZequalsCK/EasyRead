import * as Native from './NativeBridge';
import { AppPaths } from './AppPaths';

export class FileService {
  static ensureBaseDirs(): void {
    const paths = AppPaths.paths();
    const dirs = [
      paths.files, paths.books, paths.cloudBooks,
      paths.cache, AppPaths.readerCache(), AppPaths.coverCache(),
      AppPaths.comicCache(), AppPaths.pdfCache(), AppPaths.modelsCache()
    ];
    for (let i = 0; i < dirs.length; i++) {
      FileService.ensureDir(dirs[i]);
    }
  }

  static ensureDir(path: string): void {
    Native.mkdirs(path);
  }

  static exists(path: string): boolean {
    return Native.exists(path);
  }

  static size(path: string): number {
    return Native.fileSize(path);
  }

  static mtimeMs(path: string): number {
    return Native.mtime(path);
  }

  static readBytes(path: string): Uint8Array {
    return Native.readBytes(path);
  }

  static readText(path: string): string {
    return Native.readText(path);
  }

  static writeBytes(path: string, bytes: Uint8Array): void {
    FileService.ensureDir(FileService.parent(path));
    Native.writeBytes(path, bytes);
  }

  static writeText(path: string, text: string): void {
    FileService.ensureDir(FileService.parent(path));
    Native.writeText(path, text);
  }

  static writeTextAtomic(path: string, text: string): void {
    // Never unlink the old file first: native rename uses POSIX rename(2),
    // which atomically replaces the destination and keeps the old file intact
    // if the temporary write fails.
    const temporary = path + '.tmp';
    if (!Native.writeText(temporary, text)) {
      Native.removeFile(temporary);
      return;
    }
    if (!Native.rename(temporary, path)) {
      Native.removeFile(temporary);
    }
  }

  static delete(path: string): void {
    if (path.length > 0) {
      Native.removeFile(path);
    }
  }

  static list(path: string): string[] {
    return Native.list(path);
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

  static fileUrl(path: string): string {
    return Native.fileUrl(path);
  }

  static sha256File(path: string): string {
    return Native.sha256File(path);
  }

  static sha256FileAsync(path: string, timeoutMs?: number): Promise<string> {
    return Native.sha256FileAsync(path, timeoutMs);
  }
}
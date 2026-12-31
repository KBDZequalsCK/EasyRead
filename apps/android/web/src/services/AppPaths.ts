import * as Native from './NativeBridge';

/** Mirrors the native AppPaths helper so both layers agree on file layout. */
export class AppPaths {
  private static info: Native.AppPathsInfo | null = null;

  static paths(): Native.AppPathsInfo {
    if (AppPaths.info === null) {
      AppPaths.info = Native.paths();
    }
    return AppPaths.info;
  }

  static root(): string {
    return AppPaths.paths().files;
  }

  static localBooks(): string {
    return AppPaths.paths().books;
  }

  static cloudBooks(): string {
    return AppPaths.paths().cloudBooks;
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

  static cacheRoot(): string {
    return AppPaths.paths().cache;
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

  static pdfCache(): string {
    return AppPaths.cacheRoot() + '/Pdf';
  }

  static modelsCache(): string {
    return AppPaths.cacheRoot() + '/Models';
  }
}
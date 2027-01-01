/** Book format names and the position payload shared by the sync services. */

export class BookFormats {
  /** Single source of truth for formats synced and rendered by both clients. */
  static readonly SYNCABLE_EXTENSIONS: string[] = [
    'txt', 'epub', 'pdf', 'mobi', 'azw', 'azw3', 'fb2', 'cbz', 'rtf', 'docx', 'md', 'markdown'
  ];

  static fromExtension(extension: string): string {
    let lower = extension.toLowerCase().trim();
    while (lower.startsWith('.')) {
      lower = lower.substring(1);
    }
    if (BookFormats.SYNCABLE_EXTENSIONS.indexOf(lower) < 0) {
      return '';
    }
    if (lower === 'markdown') {
      return 'MD';
    }
    return lower.toUpperCase();
  }

  static isSupported(extension: string): boolean {
    return BookFormats.fromExtension(extension).length > 0;
  }

  static isSyncExtension(extension: string): boolean {
    return BookFormats.isSupported(extension);
  }

  static isSyncable(format: string): boolean {
    return BookFormats.fromExtension(format).length > 0;
  }

  static isComic(format: string): boolean {
    return format.toUpperCase() === 'CBZ';
  }

  static isPdf(format: string): boolean {
    return format.toUpperCase() === 'PDF';
  }

  static isPhoneSyncable(format: string): boolean {
    return BookFormats.isSyncable(format);
  }
}

/** The position fields written into a readerzen.json files[] entry. */
export class ZenPositionPayload {
  percent: number = 0;
  readPage: number = 0;
  readChapter: number = 0;
  readText: string = '';
}

/** Outcome of one sync pass; identical fields on every platform. */
export class SyncResult {
  remoteSnapshot: string = '';
  totalRemoteBooks: number = 0;
  matched: number = 0;
  pulled: number = 0;
  pushed: number = 0;
  downloadedBooks: number = 0;
  uploadedBooks: number = 0;
  transferSkipped: number = 0;
  failures: string[] = [];
  removedBookIds: string[] = [];
  uploadedSnapshot: string = '';
  manifestWarning: string = '';
  /** Leftover cloud blob files removed by the post-sync cleanup passes. */
  orphanBlobsRemoved: number = 0;
}

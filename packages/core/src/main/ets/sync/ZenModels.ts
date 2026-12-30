/** Book format names and the position payload shared by the sync services. */

export class BookFormats {
  static fromExtension(extension: string): string {
    const lower = extension.toLowerCase();
    if (lower === 'md' || lower === 'markdown') {
      return 'MD';
    }
    if (['txt', 'epub', 'pdf', 'mobi', 'azw', 'azw3', 'fb2', 'cbz', 'rtf', 'docx'].indexOf(lower) >= 0) {
      return lower.toUpperCase();
    }
    return '';
  }

  static isSupported(extension: string): boolean {
    return BookFormats.fromExtension(extension).length > 0;
  }

  static isComic(format: string): boolean {
    return format === 'CBZ';
  }

  static isPdf(format: string): boolean {
    return format === 'PDF';
  }

  static isPhoneSyncable(format: string): boolean {
    return ['TXT', 'EPUB', 'PDF', 'MOBI', 'AZW', 'AZW3'].indexOf(format) >= 0;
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
}

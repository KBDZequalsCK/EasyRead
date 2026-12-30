export class BookSource {
  static readonly LOCAL: string = 'local';
  static readonly JIANGUOYUN: string = 'jianguoyun';
}

export class LibraryBook {
  id: string = '';
  title: string = '';
  author: string = '';
  format: string = '';
  path: string = '';
  size: number = 0;
  source: string = BookSource.LOCAL;
  addedAt: number = 0;
  /** Rendered scroll fraction (0..1), used for the shelf and scroll mode. */
  progress: number = 0;
  /** Character fraction of the extracted book text, the phone's metric. */
  textProgress: number = 0;
  progressUpdatedAt: number = 0;
  /** The phone's percentage, stored as a 0..1 fraction (see BookCover). */
  zenPercent: number = -1;
  locatorText: string = '';
  locatorProgress: number = -1;
  coverPath: string = '';
  pageCount: number = 0;

  syncedPosition(): number {
    if (this.textProgress > 0.000001) {
      return this.textProgress;
    }
    return this.progress;
  }

  displayProgress(): number {
    if (this.zenPercent >= 0) {
      return Math.min(Math.max(this.zenPercent, 0), 1);
    }
    return Math.min(Math.max(this.progress, 0), 1);
  }
}

export class ReaderSettings {
  fontSize: number = 20;
  lineHeight: number = 1.8;
  /** Side margin as a fraction of the reading pane width. */
  margin: number = 0.08;
  theme: string = 'paper';
  pageMode: string = 'paged';
  /** auto / one / two */
  columns: string = 'auto';
  publisherStyles: boolean = false;
  fontFamily: string = 'serif';
  showProgress: boolean = true;
}

export class SyncConfig {
  server: string = 'https://dav.jianguoyun.com/dav/';
  username: string = '';
  password: string = '';
  autoSync: boolean = true;
  lastSyncAt: number = 0;
  deviceId: string = '';
}

export class BookmarkItem {
  id: string = '';
  bookId: string = '';
  progress: number = 0;
  textProgress: number = 0;
  pageIndex: number = -1;
  snippet: string = '';
  note: string = '';
  createdAt: number = 0;
}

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

export class ZenPositionPayload {
  percent: number = 0;
  readPage: number = 0;
  readChapter: number = 0;
  readText: string = '';
}

export class ProgressUpdate {
  bookId: string = '';
  progress: number = 0;
  textProgress: number = 0;
  updatedAt: number = 0;
  locatorText: string = '';
  fromCloud: boolean = true;
}

export class ReaderChapter {
  title: string = '';
  progress: number = 0;
  anchorId: string = '';
  locatorText: string = '';
  level: number = 0;
  pageIndex: number = -1;
}

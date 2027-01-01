import { SyncResult, ZenPositionPayload } from 'easyread_core';
export { SyncResult, ZenPositionPayload } from 'easyread_core';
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
  objectID: string = '';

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

/**
 * The cloud folders this app can write to.
 *
 * New installations use the app's own folder, so the four clients agree on
 * where an account's books live. ZenReader stays available for accounts that
 * were set up before the choice existed.
 */
export class SyncNamespace {
  static readonly EASYREAD: string = 'easyread';
  static readonly ZENREADER: string = 'zenreader';
}

export class SyncConfig {
  server: string = 'https://dav.jianguoyun.com/dav/';
  username: string = '';
  password: string = '';
  autoSync: boolean = true;
  lastSyncAt: number = 0;
  deviceId: string = '';
  /** The cloud folder this account writes to: 'easyread' or 'zenreader'. */
  namespace: string = SyncNamespace.EASYREAD;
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

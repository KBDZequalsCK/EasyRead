import { JsonCodec, JsonKind, JsonNode } from '../parser/ZenJson';
import { TextModel } from '../parser/BookTypes';
import { WebDavClient, WebDavError, WebDavTransport } from './WebDavClient';
import { PropfindEntryInfo } from './Encoding';
const STALE_BLOB_MIN_AGE_MS: number = 7 * 24 * 3600 * 1000;
import { SyncRules, ZenMatchBook, ZenPositionRequest } from './SyncRules';
import { SyncMatchIndex } from './SyncMatchIndex';
import { BookFormats, SyncResult, ZenPositionPayload } from './ZenModels';
import { AgedObjectFileInfo, orphanBlobPaths, resolveDeletions, staleUnreferencedObjectPaths } from './DeletionRule';
import { appendTombstone, collectTombstones, collectTombstonesFromRoot, isTombstoned } from './TombstoneRule';
import { CanonicalSignatureCache, mergeSnapshotTombstones, rebaseFiles, snapshotTombstoneList } from './SyncRebase';
import { sha256Text } from './Sha256';

export type SyncProgressFn = (stage: string, done: number, total: number) => void;

/**
 * The subset of a library book that sync reads and writes. Both platforms'
 * LibraryBook classes satisfy this structurally; the few fields whose names
 * or storage differ (objectID, shelf-shown cloud percent) are accessed
 * through SyncHost below.
 */
export interface SyncBook {
  id: string;
  title: string;
  author: string;
  format: string;
  path: string;
  size: number;
  source: string;
  addedAt: number;
  progress: number;
  textProgress: number;
  progressUpdatedAt: number;
  locatorText: string;
  locatorProgress: number;
  pageCount: number;
}

/**
 * Platform services the sync engine needs.
 *
 * The engine contains the whole cloud reconciliation policy: tombstones and
 * retention purges, progress conflict rules, download and upload order, and
 * manifest publication. Everything touching local data or platform APIs goes
 * through this interface, implemented once per client in its own language
 * bindings. Tests implement the same interface over in-memory state.
 */
export interface SyncHost {
  // WebDAV transport and settings
  transport(): WebDavTransport;
  /** 'easyread' or 'zenreader', as accepted by WebDavClient. */
  namespace(): string;
  userAgent(): string;
  server(): string;
  username(): string;
  password(): string;
  deviceId(): string;
  setDeviceId(value: string): void;
  saveSyncSettings(): void;
  markSyncDone(): void;

  // Library shelf
  cloudShelf(): SyncBook[];
  findByPath(path: string): SyncBook | null;
  createBook(): SyncBook;
  addBook(book: SyncBook): void;
  /** Removes a cloud-shelf book: shelf record, downloaded copy, bookmarks. */
  removeFromShelf(book: SyncBook): void;
  applyCloudPosition(book: SyncBook, progress: number, textProgress: number,
    locatorText: string, updatedAt: number, shownPercent: number): void;
  flushLibrary(): void;
  makeBookId(): string;

  // Model fields that differ in name or presence between platforms
  objectIdOf(book: SyncBook): string;
  setObjectIdOf(book: SyncBook, value: string): void;
  shownPercentOf(book: SyncBook): number;
  setShownPercentOf(book: SyncBook, value: number): void;
  pdfPageCountOf(book: SyncBook): number;
  /**
   * The number of pages of a page-based book file, or 0 when it cannot be
   * read. The page count is a property of the file, so the reading end takes
   * it from the local copy instead of deriving it from the wire.
   */
  pageCountOfFile(path: string, format: string): Promise<number>;
  textModelOf(book: SyncBook): TextModel | null;

  // Files
  fileExists(path: string): boolean;
  fileSize(path: string): number;
  cloudBooksDir(): string;
  sha256File(path: string): Promise<string>;

  /** Lets the UI repaint between batches on platforms with synchronous work. */
  yieldUi(): Promise<void>;
}

class PendingDownload {
  index: number = -1;
  objectID: string = '';
  displayName: string = '';
  fileType: string = '';
  remotePath: string = '';
  localPath: string = '';
  expectedSize: number = 0;
  exists: boolean = false;
}

class PendingUpload {
  book: SyncBook;
  size: number = 0;
  digest: string = '';
  remoteName: string = '';
  fileType: string = '';
  objectID: string = '';

  constructor(book: SyncBook) {
    this.book = book;
  }
}

class PublishCandidate {
  snapshotName: string = '';
  root: JsonNode = JsonNode.object();
  manifest: JsonNode = JsonNode.object();
  manifestText: string = '';
}

class PublishedSnapshot {
  snapshotName: string = '';
  root: JsonNode = JsonNode.object();
  manifest: JsonNode = JsonNode.object();
  warning: string = '';
}

/**
 * Cloud sync orchestration shared by the clients.
 *
 * Rules for tombstones, purged entries, conflict resolution and snapshot
 * publication live here once. Per-platform differences (how a book is added
 * to a shelf, how progress is stored, how a file reaches disk) live behind
 * SyncHost and the WebDavTransport underneath.
 */
export class ZenSyncEngine {
  static readonly MAX_PUBLISH_ATTEMPTS: number = 4;
  /** The message of the error raised when a strict ETag publish cannot be conditional. */
  static readonly ETAG_REQUIRED_MESSAGE: string =
    '云端服务未提供 ETag，无法安全条件发布 manifest.json';

  private host: SyncHost;
  /** The cancel flag of a sync. Only a sync owns it. */
  private cancelled: boolean = false;
  /** The cancel flag of a manual cleanup. Only a cleanup owns it. */
  private cleanupCancelled: boolean = false;
  private activeClient: WebDavClient | null = null;
  /** 'sync' or 'cleanup': the operation a cancel() call applies to. */
  private activeOperation: string = '';
  /** The matching index of the snapshot the current operation works on. */
  private matchIndex: SyncMatchIndex | null = null;
  private matchIndexSource: JsonNode[] | null = null;
  private matchIndexLength: number = -1;
  private matchResults: Map<string, number> = new Map<string, number>();
  private matchResultKeys: Map<string, string> = new Map<string, string>();
  requireEtag: boolean = false;
  publishRetryBaseDelayMs: number = 200;

  constructor(host: SyncHost) {
    this.host = host;
  }

  /**
   * Aborts the operation that is running right now.
   *
   * A sync and a manual cleanup keep separate cancel flags, so cancelling one
   * never leaves the other silently doing nothing.
   */
  cancel(): void {
    if (this.activeOperation === 'cleanup') {
      this.cleanupCancelled = true;
    } else {
      this.cancelled = true;
    }
    if (this.activeClient !== null) {
      this.activeClient.cancel();
    } else if (this.activeOperation === 'sync') {
      const transport = this.host.transport();
      if (transport.cancel !== undefined) {
        transport.cancel();
      }
    }
  }

  private throwIfCancelled(): void {
    if (this.cancelled) {
      throw new WebDavError('同步已取消', 0);
    }
  }

  /** Whether the operation that owns the given cancel flag was cancelled. */
  private isCancelledFor(operation: string): boolean {
    return operation === 'cleanup' ? this.cleanupCancelled : this.cancelled;
  }

  private makeClient(): WebDavClient {
    return new WebDavClient(this.host.transport(), this.host.server(),
      this.host.username(), this.host.password(), this.host.namespace(), this.host.userAgent());
  }

  private requireCredentials(): void {
    if (this.host.username().trim().length === 0 || this.host.password().length === 0) {
      throw new WebDavError('请先填写 WebDAV 账号和应用密码');
    }
  }

  private ensureDeviceId(): string {
    if (this.host.deviceId().length === 0) {
      this.host.setDeviceId(SyncRules.uuid());
      this.host.saveSyncSettings();
    }
    return this.host.deviceId();
  }

  async sync(mode: string, onProgress: SyncProgressFn | null): Promise<SyncResult> {
    ZenSyncEngine.requireKnownMode(mode);
    this.cancelled = false;
    this.requireCredentials();
    const deviceId = this.ensureDeviceId();
    const result = new SyncResult();
    const client = this.makeClient();
    client.resetCancel();
    this.activeClient = client;
    this.activeOperation = 'sync';
    try {
      ZenSyncEngine.progress(onProgress, '正在检查云端快照…', 0, 0);
      const latest = await client.latestSnapshotOrNull();
      this.throwIfCancelled();
      if (latest === null && mode === 'download') {
        throw new WebDavError('云端还没有同步数据，请先上传一次');
      }
      // Deep copy BEFORE root is mutated in place: base of the 3-way publish rebase.
      const baseSnapshotRoot: JsonNode = latest !== null ? latest.node.copy() : ZenSyncEngine.emptySnapshot(deviceId);
      const root = latest !== null ? latest.node : ZenSyncEngine.emptySnapshot(deviceId);
      const filesNode = root.get('files');
      if (filesNode === null || filesNode.kind !== JsonKind.ARRAY) {
        throw new WebDavError('云端快照缺少书籍列表');
      }
      const files = filesNode.arrayValue;
      const tombstonedObjects = collectTombstonesFromRoot(root);
      result.remoteSnapshot = latest !== null ? latest.name : '';
      result.totalRemoteBooks = files.length;
      // First upload into a freshly created folder still publishes a snapshot,
      // even when the shelf is empty.
      let dirty = latest === null;

      const uploadMode = mode === 'upload';
      const downloadMode = mode === 'download';

      // Pre-existing cloud mirror identities, captured BEFORE downloadMissingBooks
      // adds any books from this snapshot onto the shelf.
      const preDownloadShelf = this.host.cloudShelf().slice();

      if (!uploadMode) {
        const downloaded = await this.downloadMissingBooks(client, files,
          tombstonedObjects, result, onProgress);
        this.throwIfCancelled();
        if (downloaded > 0) {
          dirty = false;
        }
      }

      ZenSyncEngine.progress(onProgress, '正在整理阅读进度…', 0, 0);
      this.throwIfCancelled();

      const removalIds: string[] = [];
      const shelf = this.host.cloudShelf();
      // ZenReader signals deletion in two ways: the entry stays in `files` with
      // isRemove = 1 until its retention window ends, then it is purged entirely
      // and only a `tombstones` record with the objectID remains. A book EasyRead
      // downloaded from (or uploaded to) the cloud mirrors that library, so its
      // absence from a real snapshot means the cloud copy is gone. An empty
      // snapshot is never treated as "delete everything", and a foreign
      // snapshot sharing none of our cloud identities never sweeps the shelf.
      let latestCreatedAt = 0;
      if (latest !== null) {
        latestCreatedAt = SyncRules.dateFromSnapshot(latest.name);
        if (latestCreatedAt <= 0) {
          latestCreatedAt = SyncRules.int(latest.node, 'createdAt', 0);
        }
      }
      let hasCloudAnchor = false;
      for (let i = 0; i < preDownloadShelf.length; i++) {
        const book = preDownloadShelf[i];
        if (this.objectIdOf(book).trim().length === 0) {
          // No hard identity: this record can never anchor a sweep.
          continue;
        }
        if (this.hasCloudIdentityInFiles(book, files)) {
          hasCloudAnchor = true;
          break;
        }
      }
      const canSweepPurged = latest !== null && files.length > 0 && hasCloudAnchor;
      this.throwIfCancelled();
      for (let i = 0; i < shelf.length; i++) {
        const book = shelf[i];
        // Deletions never use fuzzy title/size matching (PROTOCOL.md 4.3).
        // A tombstone or an isRemove flag only reaches this device through a
        // shared hard identity (objectID).
        const objectID = this.objectIdOf(book).trim();
        const hardIndex = SyncRules.matchByObjectID(objectID, files);
        if (objectID.length > 0 && tombstonedObjects.has(objectID)) {
          const entryUpdatedAt = hardIndex >= 0 ?
            SyncRules.int(files[hardIndex], 'updatedAt', 0) : 0;
          if (isTombstoned(tombstonedObjects, objectID, entryUpdatedAt)) {
            removalIds.push(book.id);
          }
          continue;
        }
        if (objectID.length > 0 && canSweepPurged && this.isCloudCachePath(book.path) && hardIndex < 0) {
          // The entry disappeared from a snapshot we are anchored in. Only
          // sweep books whose cached mirror path we already know.
          removalIds.push(book.id);
          continue;
        }
        const index = hardIndex;
        if (index < 0) {
          continue;
        }
        const entry = files[index];
        const entryObjectID = SyncRules.str(entry, 'objectID', '').trim();
        if (SyncRules.int(entry, 'isRemove', 0) !== 0) {
          removalIds.push(book.id);
          continue;
        }
        // Remember the object ID so a later tombstone-only snapshot still
        // matches this shelf record after the entry is purged.
        if (entryObjectID.length > 0 && this.objectIdOf(book) !== entryObjectID) {
          this.setObjectIdOf(book, entryObjectID);
        }
        if (isTombstoned(tombstonedObjects, entryObjectID,
          SyncRules.int(entry, 'updatedAt', 0))) {
          removalIds.push(book.id);
        }
      }
      if (removalIds.length > 0) {
        for (let i = 0; i < shelf.length; i++) {
          if (removalIds.indexOf(shelf[i].id) >= 0) {
            this.host.removeFromShelf(shelf[i]);
          }
        }
        result.removedBookIds = removalIds;
        dirty = true;
      }

      const pushDate = latest !== null ?
        Math.max(Date.now(), latestCreatedAt + 2) : Date.now();
      for (let i = 0; i < shelf.length; i++) {
        this.throwIfCancelled();
        const book = shelf[i];
        if (removalIds.indexOf(book.id) >= 0) {
          continue;
        }
        const index = this.matchBook(book, files);
        if (index < 0) {
          continue;
        }
        result.matched += 1;
        const entry = files[index];
        const percent = SyncRules.zenPercent(entry);
        // Keep the percent this device already shows on the shelf. The reader
        // maintains it as the user reads; overwriting it with the old cloud value
        // here would make positionPayload (withShownPercent) write that stale value
        // back to the cloud on push.
        const local = ZenSyncEngine.syncedPosition(book);
        const remote = this.remotePositionOf(book, entry, percent);
        const remoteDate = SyncRules.int(entry, 'updatedAt', 0);
        const remoteText = SyncRules.str(entry, 'readText', '').trim();
        let decision = 'none';
        if (uploadMode) {
          // A local progress record wins even when it is 0%, so a deliberate
          // rewind to the first page can overwrite the cloud. Books never read
          // on this device keep the cloud position.
          if (local > 0.0001 || book.progressUpdatedAt > 0) {
            decision = 'push';
          }
        } else if (downloadMode) {
          if (percent >= 0) {
            decision = 'pull';
          }
        } else if (remoteDate > 0 || remote > 0) {
          if (book.progressUpdatedAt > 0) {
            if (remoteDate > book.progressUpdatedAt + 1000) {
              decision = 'pull';
            } else if (book.progressUpdatedAt > remoteDate + 1000) {
              // Newer local reading wins even when it moved back to 0% (first
              // page). Comparing progress values dropped that rewind: 0 is
              // never larger than the cloud's 60%.
              decision = 'push';
            } else if (remote > local + 0.0001) {
              decision = 'pull';
            } else if (local > remote + 0.0001) {
              decision = 'push';
            }
          } else if (remote > local + 0.0001) {
            decision = 'pull';
          } else if (local > remote + 0.0001) {
            decision = 'push';
          }
        } else if (local > 0.0001) {
          decision = 'push';
        }

        if (decision === 'pull') {
          if (Math.abs(remote - local) > 0.0001) {
            result.pulled += 1;
          }
          // A page-based book has no separate display percentage: the wire
          // percent is the native page percentage.
          this.host.applyCloudPosition(book, remote, remote, remoteText, remoteDate,
            ZenSyncEngine.isPageBased(book.format) ? -1 : (percent >= 0 ? percent / 100 : -1));
        } else if (decision === 'push') {
          const payload = this.positionPayloadOf(book, local);
          const pageBased = ZenSyncEngine.isPageBased(book.format);
          if (payload === null && pageBased) {
            // A PDF or comic whose local page count is unknown has no native
            // page percentage, and the shelf display value must never stand in
            // for it (PROTOCOL.md 2.4). The cloud entry keeps its progress and
            // its page number, and nothing about it is touched: bumping the
            // timestamp without a position would make the stale percent look
            // fresh to the other devices.
            this.setShownPercentOf(book, -1);
          } else {
            if (payload !== null) {
              if (pageBased) {
                // A page-based book has no separate display percentage: its
                // percent is the native page percentage.
                this.setShownPercentOf(book, -1);
              } else {
                this.setShownPercentOf(book, Math.min(Math.max(payload.percent / 100, 0), 1));
              }
              entry.set('progress', JsonNode.string(SyncRules.percentString(payload.percent)));
              if (pageBased) {
                entry.set('readPage', JsonNode.number(payload.readPage));
              } else {
                entry.set('readChapter', JsonNode.number(payload.readChapter));
                entry.set('readPage', JsonNode.number(payload.readPage));
                if (payload.readText.length > 0) {
                  entry.set('readText', JsonNode.string(payload.readText));
                }
              }
            } else {
              const shown = this.shownPercentOf(book);
              const fallbackPercent = shown >= 0 ? shown * 100 : local * 100;
              entry.set('progress', JsonNode.string(SyncRules.percentString(fallbackPercent)));
              this.setShownPercentOf(book, Math.min(Math.max(fallbackPercent / 100, 0), 1));
            }
            entry.set('updatedAt', JsonNode.number(pushDate));
            entry.set('lastOpenDate', JsonNode.number(pushDate));
            entry.set('isReadOver', JsonNode.number(local >= 0.995 ? 1 : 0));
            book.progressUpdatedAt = pushDate;
            result.pushed += 1;
            dirty = true;
          }
        }
        if (onProgress !== null && ((i + 1) % 5 === 0 || i + 1 === shelf.length)) {
          onProgress('正在整理阅读进度…', i + 1, shelf.length);
        }
        // Text models are built synchronously; yield regularly so the shelf
        // keeps repainting while a large library is reconciled.
        if ((i + 1) % 3 === 0 && i + 1 < shelf.length) {
          await this.host.yieldUi();
        }
      }

      if (!downloadMode) {
        const uploaded = await this.uploadMissingBooks(client, files, result, pushDate, onProgress);
        if (uploaded > 0) {
          dirty = true;
        }
      }

      this.throwIfCancelled();
      let committedFiles: JsonNode[] = files;
      if (dirty) {
        ZenSyncEngine.progress(onProgress, '正在写入云端快照…', 0, 0);
        this.throwIfCancelled();
        root.set('files', filesNode);
        root.set('deviceId', JsonNode.string(deviceId));
        if (root.get('app') === null) {
          root.set('app', JsonNode.string('readerZen'));
        }
        if (root.get('formatVersion') === null) {
          root.set('formatVersion', JsonNode.number(1));
        }
        try {
          const published = await this.publishRebased(client, root, baseSnapshotRoot, pushDate,
            latest !== null ? latest.name : '', onProgress);
          result.uploadedSnapshot = published.snapshotName;
          if (published.warning.length > 0) {
            result.manifestWarning = published.warning;
          }
          committedFiles = ZenSyncEngine.filesArrayOf(published.root);
          await this.runSnapshotGc(client, published);
        } catch (error) {
          if (this.cancelled || (error instanceof WebDavError && error.message.indexOf('取消') >= 0)) {
            throw new WebDavError('同步已取消', 0);
          }
          if (error instanceof WebDavError && error.status === 412) {
            throw error;
          }
          if (error instanceof WebDavError && error.message === ZenSyncEngine.ETAG_REQUIRED_MESSAGE) {
            // Strict mode: an ETag-less server is an error, not a warning.
            throw error;
          }
          result.manifestWarning = '云端清单未更新：' + ZenSyncEngine.errorText(error);
        }
      }

      this.throwIfCancelled();
      // Leftover files from earlier deletions are cleaned against the snapshot
      // the server has actually committed: the one just published when a
      // publish happened, otherwise the one read at the start of this sync.
      // Only the first layer runs here: the deep directory sweep is a manual
      // action (cleanupOrphanBlobs), because it costs a full listing of
      // objects/books/ on every round.
      const orphanRemoved = await this.deleteOrphanBlobs(client, committedFiles, 'sync');
      result.orphanBlobsRemoved = orphanRemoved;
      this.host.markSyncDone();
      this.host.flushLibrary();
      return result;
    } finally {
      if (this.activeClient === client) {
        this.activeClient = null;
      }
      if (this.activeOperation === 'sync') {
        this.activeOperation = '';
      }
    }
  }

  /**
   * The sync modes this engine understands.
   *
   * A typo used to fall through to the two-way sync silently, so the mode is
   * checked against an explicit list before anything else happens.
   */
  private static requireKnownMode(mode: string): void {
    const known: string[] = ['sync', 'both', 'auto', 'upload', 'download'];
    const value = typeof mode === 'string' ? mode.trim() : '';
    if (known.indexOf(value) >= 0) {
      return;
    }
    throw new WebDavError('未知的同步模式：' + value + '（可用模式：sync / both / auto / upload / download）');
  }

  async deleteCloudBook(book: SyncBook): Promise<string | null> {
    this.cancelled = false;
    this.requireCredentials();
    const deviceId = this.ensureDeviceId();
    const client = this.makeClient();
    client.resetCancel();
    this.activeClient = client;
    this.activeOperation = 'sync';
    try {
      const latest = await client.latestSnapshot();
      this.throwIfCancelled();
      const baseSnapshotRoot = latest.node.copy();
      const root = latest.node;
      const filesNode = root.get('files');
      if (filesNode === null || filesNode.kind !== JsonKind.ARRAY) {
        throw new WebDavError('云端快照缺少书籍列表');
      }
      const files = filesNode.arrayValue;
      let objectID = this.objectIdOf(book).trim();
      let index = SyncRules.matchByObjectID(objectID, files);
      if (index < 0 && objectID.length === 0) {
        // Without an objectID only ever match an entry that also has none:
        // never tombstone and delete a cloud blob on a title/size guess.
        const loose = this.matchBook(book, files);
        if (loose >= 0 && SyncRules.str(files[loose], 'objectID', '').trim().length === 0) {
          index = loose;
        }
      }
      if (index < 0 && objectID.length === 0) {
        return null;
      }
      const now = Date.now();
      if (index >= 0) {
        const entry = files[index];
        if (objectID.length === 0) {
          objectID = SyncRules.str(entry, 'objectID', '').trim();
        }
        if (objectID.length > 0) {
          this.setObjectIdOf(book, objectID);
        }
        entry.set('isRemove', JsonNode.number(1));
        entry.set('deleteDate', JsonNode.number(now));
        entry.set('updatedAt', JsonNode.number(now));
      } else {
        // The entry already disappeared from `files` (purged, or deleted on
        // another device), but this device still knows its objectID. Publish a
        // tombstone anyway so unsynced devices do not re-upload the book.
        const tomb = JsonNode.object();
        tomb.set('objectID', JsonNode.string(objectID));
        tomb.set('displayName', JsonNode.string(book.title));
        tomb.set('fileType', JsonNode.string(String(book.format || '').toLowerCase()));
        tomb.set('fileSize', JsonNode.string(String(this.host.fileSize(book.path) || book.size || 0)));
        tomb.set('isRemove', JsonNode.number(1));
        tomb.set('deleteDate', JsonNode.number(now));
        tomb.set('createdAt', JsonNode.number(book.addedAt || now));
        tomb.set('updatedAt', JsonNode.number(now));
        tomb.set('progress', JsonNode.string('0'));
        tomb.set('readPage', JsonNode.number(0));
        tomb.set('readChapter', JsonNode.number(0));
        filesNode.arrayValue.push(tomb);
      }
      if (objectID.length > 0) {
        const existing = root.get('tombstones');
        const list = existing !== null && existing.kind === JsonKind.ARRAY ? existing.arrayValue : [];
        const next = appendTombstone(list, objectID, now);
        const tombstones = JsonNode.array();
        for (let i = 0; i < next.length; i++) {
          tombstones.arrayValue.push(next[i]);
        }
        root.set('tombstones', tombstones);
      }
      root.set('files', filesNode);
      root.set('deviceId', JsonNode.string(deviceId));
      if (root.get('app') === null) {
        root.set('app', JsonNode.string('readerZen'));
      }
      if (root.get('formatVersion') === null) {
        root.set('formatVersion', JsonNode.number(1));
      }
      const latestDate = SyncRules.dateFromSnapshot(latest.name);
      const uploadDate = Math.max(now, latestDate + 2);
      // Tombstone must be committed to root manifest.json BEFORE any blob DELETE.
      const published = await this.publishRebased(client, root, baseSnapshotRoot, uploadDate,
        latest.name, null);

      const publishedFilesNode = published.root.get('files');
      const publishedFiles = publishedFilesNode !== null && publishedFilesNode.kind === JsonKind.ARRAY ?
        publishedFilesNode.arrayValue : [];
      const scope: JsonNode[] = publishedFiles.slice();
      const plan = resolveDeletions(scope, objectID);
      for (let i = 0; i < plan.deletedPaths.length; i++) {
        try {
          await client.deleteObject(plan.deletedPaths[i]);
        } catch (error) {
          // The book is already gone from every shelf; a leftover file only
          // wastes space.
        }
      }
      await this.deleteOrphanBlobs(client, publishedFiles, 'sync');
      await this.runSnapshotGc(client, published);
      this.host.markSyncDone();
      return published.snapshotName;
    } finally {
      if (this.activeClient === client) {
        this.activeClient = null;
      }
      if (this.activeOperation === 'sync') {
        this.activeOperation = '';
      }
    }
  }

  /**
   * Whether this device may sweep books that vanished from the snapshot.
   *
   * The anchor has to be a hard identity: an `objectID` of a local cloud
   * record that still appears in the snapshot's `files`. A record without a
   * learned identity cannot anchor anything — a book of the same name and
   * size is not evidence that the snapshot belongs to this library.
   */
  private hasCloudIdentityInFiles(book: SyncBook, files: JsonNode[]): boolean {
    const objectID = this.objectIdOf(book).trim();
    if (objectID.length === 0) {
      return false;
    }
    return SyncRules.matchByObjectID(objectID, files) >= 0;
  }

  private async publishRebased(client: WebDavClient, localDesiredRoot: JsonNode,
    baseRoot: JsonNode, startDate: number, previousSnapshotName: string,
    onProgress: SyncProgressFn | null): Promise<PublishedSnapshot> {
    const baseFilesNode = baseRoot.get('files');
    const baseFiles: JsonNode[] = baseFilesNode !== null && baseFilesNode.kind === JsonKind.ARRAY ?
      baseFilesNode.arrayValue : [];
    const desiredFilesNode = localDesiredRoot.get('files');
    const localDesiredFiles: JsonNode[] = desiredFilesNode !== null && desiredFilesNode.kind === JsonKind.ARRAY ?
      desiredFilesNode.arrayValue : [];
    const baseTombstones = snapshotTombstoneList(baseRoot);
    const localTombstones = snapshotTombstoneList(localDesiredRoot);
    const deviceId = SyncRules.str(localDesiredRoot, 'deviceId', '');
    // One cache for the whole publish: the same entries are canonicalized in
    // every rebase, and a publish may run several attempts.
    const canonical = new CanonicalSignatureCache();

    for (let attempt = 0; attempt < ZenSyncEngine.MAX_PUBLISH_ATTEMPTS; attempt++) {
      this.throwIfCancelled();
      const rootResource = await client.rootManifestResource();
      this.throwIfCancelled();
      const manifestMissing = rootResource.status === 404 || rootResource.node === null;
      if (rootResource.etag.length === 0 && !manifestMissing &&
        (this.requireEtag || client.requireEtag)) {
        // Strict mode: without an ETag there is no safe conditional publish.
        // Fail before a snapshot directory is written, and never fall back to
        // an unconditional PUT.
        throw new WebDavError(ZenSyncEngine.ETAG_REQUIRED_MESSAGE);
      }
      let candidate = await this.writeMergedSnapshotCandidate(client, baseFiles,
        localDesiredFiles, baseTombstones, localTombstones, localDesiredRoot, deviceId,
        startDate, rootResource.node, previousSnapshotName, canonical);

      let ifMatch = '';
      let ifNoneMatch = '';
      let warning = '';
      let useCondition = true;

      if (rootResource.etag.length > 0) {
        ifMatch = rootResource.etag;
      } else if (manifestMissing) {
        ifNoneMatch = '*';
      } else {
        // Server returned 200 without an ETag. Never blind-write when we can merge again.
        const freshResource = await client.rootManifestResource();
        this.throwIfCancelled();
        if (freshResource.etag.length > 0) {
          const freshDataPath = freshResource.node !== null ? SyncRules.str(freshResource.node, 'dataPath', '') : '';
          const knownDataPath = rootResource.node !== null ? SyncRules.str(rootResource.node, 'dataPath', '') : '';
          if (freshDataPath === knownDataPath) {
            ifMatch = freshResource.etag;
          } else {
            candidate = await this.writeMergedSnapshotCandidate(client, baseFiles,
              localDesiredFiles, baseTombstones, localTombstones, localDesiredRoot, deviceId,
              SyncRules.num(candidate.root, 'createdAt', startDate) + 1, freshResource.node,
              previousSnapshotName, canonical);
            ifMatch = freshResource.etag;
          }
        } else if (freshResource.status === 404 || freshResource.node === null) {
          ifNoneMatch = '*';
        } else {
          // Still no ETag: merge once more immediately before the plain PUT.
          candidate = await this.writeMergedSnapshotCandidate(client, baseFiles,
            localDesiredFiles, baseTombstones, localTombstones, localDesiredRoot, deviceId,
            SyncRules.num(candidate.root, 'createdAt', startDate) + 1, freshResource.node,
            previousSnapshotName, canonical);
          useCondition = false;
          warning = '云端服务未提供 ETag，发布前已合并最新云端快照（未启用条件保护）';
        }
      }

      this.throwIfCancelled();
      const putResult = useCondition ?
        await client.putConditional('manifest.json', candidate.manifestText,
          'application/json; charset=utf-8', ifMatch, ifNoneMatch) :
        await client.putConditional('manifest.json', candidate.manifestText,
          'application/json; charset=utf-8', '', '');

      if (putResult.status === 200 || putResult.status === 201 || putResult.status === 204) {
        const published = new PublishedSnapshot();
        published.snapshotName = candidate.snapshotName;
        published.root = candidate.root;
        published.manifest = candidate.manifest;
        published.warning = warning;
        return published;
      }

      if (putResult.status === 412) {
        if (attempt + 1 >= ZenSyncEngine.MAX_PUBLISH_ATTEMPTS) {
          throw new WebDavError('云端清单并发冲突，连续 ' + ZenSyncEngine.MAX_PUBLISH_ATTEMPTS +
            ' 次发布均被其他设备抢先修改（HTTP 412），请重试', 412);
        }
        ZenSyncEngine.progress(onProgress, '云端快照已变化，合并后重试…', attempt + 1,
          ZenSyncEngine.MAX_PUBLISH_ATTEMPTS - 1);
        await this.backoffPublishConflict(attempt);
        continue;
      }
      throw new WebDavError('条件发布云端清单失败（HTTP ' + putResult.status + '）', putResult.status);
    }
    throw new WebDavError('云端清单并发冲突，重试次数已用尽', 412);
  }

  private async backoffPublishConflict(attempt: number): Promise<void> {
    this.throwIfCancelled();
    const base = Math.max(0, this.publishRetryBaseDelayMs);
    const delay = Math.min(Math.floor(base * Math.pow(2, attempt)), 5000);
    if (delay > 0) {
      await new Promise<void>((resolve: () => void): void => {
        setTimeout(resolve, delay);
      });
    }
    this.throwIfCancelled();
  }

  private async writeMergedSnapshotCandidate(client: WebDavClient, baseFiles: JsonNode[],
    localDesiredFiles: JsonNode[], baseTombstones: JsonNode[], localTombstones: JsonNode[],
    localDesiredRoot: JsonNode, deviceId: string, preferredDate: number,
    remoteManifest: JsonNode | null, previousSnapshotName: string,
    canonical: CanonicalSignatureCache): Promise<PublishCandidate> {
    let latestRemoteRoot: JsonNode | null = null;
    let latestRemoteName = '';
    if (remoteManifest !== null) {
      const dataPath = SyncRules.str(remoteManifest, 'dataPath', '').trim();
      if (dataPath.length === 0) {
        // The root manifest names no snapshot body: there is nothing to merge
        // against, and writing over it would drop another device's books.
        throw new WebDavError('云端清单缺少 dataPath，无法安全发布 manifest.json');
      }
      if (dataPath.indexOf('..') < 0) {
        const remoteSha = SyncRules.str(remoteManifest, 'dataSha256', '');
        const sizeNode = remoteManifest.get('dataSize');
        const remoteSize = sizeNode !== null ? Math.trunc(sizeNode.asNumber(0)) : 0;
        latestRemoteRoot = await client.readSnapshotBody(dataPath, remoteSha, remoteSize);
      }
      const snapshotRootText = SyncRules.str(remoteManifest, 'snapshotRoot', '').trim();
      if (snapshotRootText.length > 0) {
        const slash = snapshotRootText.lastIndexOf('/');
        latestRemoteName = slash >= 0 ? snapshotRootText.substring(slash + 1) : snapshotRootText;
      }
      if (latestRemoteRoot === null) {
        // Root manifest points at a missing dataPath: use verified folder fallback.
        const fallback = await client.latestSnapshotOrNull();
        if (fallback !== null) {
          latestRemoteRoot = fallback.node;
          latestRemoteName = fallback.name;
        }
      }
    }

    const latestFiles: JsonNode[] = latestRemoteRoot !== null ?
      ZenSyncEngine.filesArrayOf(latestRemoteRoot) : baseFiles;
    const remoteTombstones = snapshotTombstoneList(latestRemoteRoot);
    const mergedTombstones = mergeSnapshotTombstones(baseTombstones, localTombstones, remoteTombstones);
    const mergedIds = collectTombstones(mergedTombstones);
    const mergedFiles = rebaseFiles(baseFiles, localDesiredFiles, latestFiles, mergedIds, canonical);

    const mergedRoot = latestRemoteRoot !== null ? latestRemoteRoot.copy() : localDesiredRoot.copy();
    localDesiredRoot.objectValue.forEach((value: JsonNode, key: string): void => {
      if (mergedRoot.get(key) === null) {
        mergedRoot.set(key, value.copy());
      }
    });
    const mergedFilesNode = JsonNode.array();
    for (let i = 0; i < mergedFiles.length; i++) {
      mergedFilesNode.arrayValue.push(mergedFiles[i]);
    }
    mergedRoot.set('files', mergedFilesNode);
    if (mergedTombstones.length > 0 || mergedRoot.get('tombstones') !== null) {
      const tombstoneNode = JsonNode.array();
      for (let i = 0; i < mergedTombstones.length; i++) {
        tombstoneNode.arrayValue.push(mergedTombstones[i]);
      }
      mergedRoot.set('tombstones', tombstoneNode);
    }
    mergedRoot.set('deviceId', JsonNode.string(deviceId));
    if (mergedRoot.get('app') === null) {
      mergedRoot.set('app', JsonNode.string('readerZen'));
    }
    if (mergedRoot.get('formatVersion') === null) {
      mergedRoot.set('formatVersion', JsonNode.number(1));
    }

    let attemptDate = Math.max(preferredDate, Date.now());
    if (latestRemoteRoot !== null) {
      const remoteCreated = SyncRules.int(latestRemoteRoot, 'createdAt', 0);
      if (remoteCreated > 0) {
        attemptDate = Math.max(attemptDate, remoteCreated + 1);
      }
    }
    const remoteNameDate = SyncRules.dateFromSnapshot(latestRemoteName);
    if (remoteNameDate > 0) {
      attemptDate = Math.max(attemptDate, remoteNameDate + 1);
    }

    let snapshotName = '';
    for (let nameAttempt = 0; nameAttempt < 6; nameAttempt++) {
      const candidateName = SyncRules.snapshotName(new Date(attemptDate));
      mergedRoot.set('createdAt', JsonNode.number(attemptDate));
      const bodyText = JsonCodec.stringify(mergedRoot, true, true, true);
      if (await client.createSnapshot(candidateName, bodyText)) {
        snapshotName = candidateName;
        break;
      }
      attemptDate += 10;
    }
    if (snapshotName.length === 0) {
      throw new WebDavError('无法写入新的云端快照，请稍后重试');
    }

    const createdAt = SyncRules.num(mergedRoot, 'createdAt', attemptDate);
    const digest = WebDavClient.computeSnapshotDigest(mergedRoot);
    const manifest = ZenSyncEngine.buildManifestNode(remoteManifest, mergedRoot, snapshotName,
      createdAt, previousSnapshotName, digest.sha256, digest.size);
    const manifestText = JsonCodec.stringify(manifest, true, true, true);
    await client.putText('snapshots/' + snapshotName + '/manifest.json', manifestText,
      'application/json; charset=utf-8');

    const candidate = new PublishCandidate();
    candidate.snapshotName = snapshotName;
    candidate.root = mergedRoot;
    candidate.manifest = manifest;
    candidate.manifestText = manifestText;
    return candidate;
  }

  private static filesArrayOf(root: JsonNode): JsonNode[] {
    const files = root.get('files');
    return files !== null && files.kind === JsonKind.ARRAY ? files.arrayValue : [];
  }

  private async runSnapshotGc(client: WebDavClient, published: PublishedSnapshot): Promise<void> {
    try {
      const protectedRoots: string[] = [];
      protectedRoots.push('snapshots/' + published.snapshotName);
      const currentRoot = SyncRules.str(published.manifest, 'snapshotRoot', '');
      if (currentRoot.length > 0) {
        protectedRoots.push(currentRoot);
      }
      const history = published.manifest.get('snapshots');
      if (history !== null && history.kind === JsonKind.ARRAY) {
        for (let i = 0; i < history.arrayValue.length; i++) {
          const snapshotRoot = SyncRules.str(history.arrayValue[i], 'snapshotRoot', '');
          if (snapshotRoot.length > 0) {
            protectedRoots.push(snapshotRoot);
          }
        }
      }
      await client.cleanupOldSnapshots(protectedRoots);
    } catch (error) {
      // GC is best-effort and must never fail an already committed sync.
    }
  }

  /**
   * Deletes cloud files that only deleted (`isRemove != 0`) entries still
   * reference. Files still referenced by a live entry are left alone.
   */
  private async deleteOrphanBlobs(client: WebDavClient, files: JsonNode[],
    operation: string): Promise<number> {
    let removed = 0;
    try {
      const targets = orphanBlobPaths(files);
      for (let i = 0; i < targets.length; i++) {
        if (this.isCancelledFor(operation)) {
          break;
        }
        try {
          if (await client.deleteObject(targets[i])) {
            removed += 1;
          }
        } catch (error) {
          // Best-effort: a file that could not be deleted stays a harmless orphan.
        }
      }
    } catch (error) {
      // Never let cleanup fail a sync or a deletion.
    }
    return removed;
  }

  /**
   * Deletes unreferenced files in `objects/books/` that have not changed on the
   * server for `STALE_BLOB_MIN_AGE_MS`. These are leftovers of deleted entries
   * that have already been purged from `files`, so they cannot be found from
   * `files` alone. The age gate protects books another device is still uploading.
   *
   * This is the deep, directory-wide pass: it needs a full listing of
   * `objects/books/`, so it only runs for the manual cleanup, never at the end
   * of every sync.
   */
  private async deleteStaleUnreferencedBlobs(client: WebDavClient, files: JsonNode[],
    operation: string, manifestRemotePaths: string[] | null): Promise<number> {
    let entries: AgedObjectFileInfo[] = [];
    try {
      const listed = await client.fileEntriesWithDates('objects/books');
      entries = listed.map((info: PropfindEntryInfo): AgedObjectFileInfo => ({
        name: info.name,
        modifiedAtMs: info.modifiedAtMs,
        isFolder: info.isFolder,
      }));
    } catch (error) {
      return 0;
    }
    const targets = staleUnreferencedObjectPaths(entries, files, Date.now(),
      STALE_BLOB_MIN_AGE_MS, manifestRemotePaths);
    let removed = 0;
    for (let i = 0; i < targets.length; i++) {
      if (this.isCancelledFor(operation)) {
        break;
      }
      try {
        if (await client.deleteObject(targets[i])) {
          removed += 1;
        }
      } catch (error) {
        // Best-effort cleanup; failures stay harmless orphans.
      }
    }
    return removed;
  }

  /**
   * The blob paths the root manifest still lists as the location of a book.
   *
   * The manifest's book index is what the server itself considers current, so
   * a file it names is never a leftover.
   */
  private async manifestRemotePaths(client: WebDavClient): Promise<string[]> {
    const paths: string[] = [];
    try {
      const resource = await client.rootManifestResource();
      if (resource.node === null) {
        return paths;
      }
      const books = resource.node.get('books');
      if (books === null || books.kind !== JsonKind.ARRAY) {
        return paths;
      }
      for (let i = 0; i < books.arrayValue.length; i++) {
        const path = SyncRules.str(books.arrayValue[i], 'remotePath', '').trim();
        if (path.length > 0) {
          paths.push(path);
        }
      }
    } catch (error) {
      // A manifest that cannot be read simply contributes no extra reference.
    }
    return paths;
  }

  /**
   * The manual "clean leftover cloud files" action.
   *
   * Runs both cleanup layers: the entries that only deleted records reference,
   * and the directory-wide sweep for files that no live record points at any
   * more. The cleanup owns its own cancel flag, so it can be cancelled on its
   * own and never inherits the cancel state of a sync.
   */
  async cleanupOrphanBlobs(): Promise<number> {
    this.cleanupCancelled = false;
    const client = this.makeClient();
    client.resetCancel();
    this.activeClient = client;
    this.activeOperation = 'cleanup';
    try {
      const latest = await client.latestSnapshotOrNull();
      if (latest === null || latest.node === null) {
        return 0;
      }
      const filesNode = latest.node.get('files');
      if (filesNode === null || filesNode.kind !== JsonKind.ARRAY) {
        return 0;
      }
      const files = filesNode.arrayValue;
      const remotePaths = await this.manifestRemotePaths(client);
      const fromEntries = await this.deleteOrphanBlobs(client, files, 'cleanup');
      const fromFolder = await this.deleteStaleUnreferencedBlobs(client, files, 'cleanup', remotePaths);
      return fromEntries + fromFolder;
    } finally {
      if (this.activeClient === client) {
        this.activeClient = null;
      }
      if (this.activeOperation === 'cleanup') {
        this.activeOperation = '';
      }
    }
  }

  private static buildManifestNode(previous: JsonNode | null, root: JsonNode,
    snapshotName: string, createdAt: number, previousSnapshotName: string,
    dataSha: string, dataSize: number): JsonNode {
    const previousBooks: Map<string, JsonNode> = new Map<string, JsonNode>();
    if (previous !== null) {
      const oldBooks = previous.get('books');
      if (oldBooks !== null && oldBooks.kind === JsonKind.ARRAY) {
        for (let i = 0; i < oldBooks.arrayValue.length; i++) {
          const node = oldBooks.arrayValue[i];
          const objectID = SyncRules.str(node, 'objectID', '');
          if (objectID.length > 0) {
            previousBooks.set(objectID, node);
          }
        }
      }
    }

    const files = root.get('files');
    const books = JsonNode.array();
    if (files !== null && files.kind === JsonKind.ARRAY) {
      for (let i = 0; i < files.arrayValue.length; i++) {
        const entry = files.arrayValue[i];
        if (SyncRules.int(entry, 'isRemove', 0) !== 0) {
          continue;
        }
        const path = SyncRules.webdavPath(entry);
        const objectID = SyncRules.str(entry, 'objectID', '').trim();
        const size = SyncRules.int(entry, 'fileSize', 0);
        if (path.length === 0 || objectID.length === 0 || size <= 0) {
          continue;
        }
        const slash = path.lastIndexOf('/');
        const remoteName = slash >= 0 ? path.substring(slash + 1) : path;
        if (remoteName.length === 0) {
          continue;
        }
        let sha = SyncRules.webdavSha(entry);
        if (sha.length === 0) {
          const dot = remoteName.lastIndexOf('.');
          sha = (dot > 0 ? remoteName.substring(0, dot) : remoteName).toLowerCase();
        }
        const old = previousBooks.get(objectID) !== undefined ? previousBooks.get(objectID) : null;
        let originalName = SyncRules.str(old, 'originalName', '').trim();
        if (originalName.length === 0) {
          originalName = SyncRules.str(entry, 'originalName', '').trim();
        }
        if (originalName.length === 0) {
          originalName = SyncRules.manifestOriginalName(entry, remoteName);
        }
        const book = JsonNode.object();
        book.set('available', JsonNode.bool(true));
        let contentUpdatedAt = SyncRules.int(old, 'contentUpdatedAt', 0);
        if (contentUpdatedAt === 0) {
          contentUpdatedAt = SyncRules.int(entry, 'contentUpdatedAt', 0);
        }
        if (contentUpdatedAt === 0) {
          contentUpdatedAt = SyncRules.int(entry, 'createDate', 0);
        }
        if (contentUpdatedAt === 0) {
          contentUpdatedAt = SyncRules.int(entry, 'updatedAt', createdAt);
        }
        book.set('contentUpdatedAt', JsonNode.number(contentUpdatedAt));
        book.set('objectID', JsonNode.string(objectID));
        book.set('originalName', JsonNode.string(originalName));
        book.set('remoteName', JsonNode.string(remoteName));
        book.set('remotePath', JsonNode.string(path));
        book.set('sha256', JsonNode.string(sha));
        book.set('size', JsonNode.number(size));
        books.arrayValue.push(book);
      }
    }

    const snapshotRoot = 'snapshots/' + snapshotName;
    const historyItems: JsonNode[] = [];
    if (previous !== null) {
      const oldHistory = previous.get('snapshots');
      if (oldHistory !== null && oldHistory.kind === JsonKind.ARRAY) {
        for (let i = 0; i < oldHistory.arrayValue.length; i++) {
          historyItems.push(oldHistory.arrayValue[i].copy());
        }
      }
    }
    if (previousSnapshotName.length > 0 && previousSnapshotName !== snapshotName) {
      let exists = false;
      for (let i = 0; i < historyItems.length; i++) {
        if (SyncRules.str(historyItems[i], 'snapshotRoot', '') === 'snapshots/' + previousSnapshotName) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        const previousTime = SyncRules.dateFromSnapshot(previousSnapshotName);
        historyItems.push(SyncRules.historyEntry(
          previousSnapshotName, previousTime > 0 ? previousTime : createdAt - 1
        ));
      }
    }
    historyItems.push(SyncRules.historyEntry(snapshotName, createdAt));
    historyItems.sort((a: JsonNode, b: JsonNode): number =>
      SyncRules.int(a, 'createdAt', 0) - SyncRules.int(b, 'createdAt', 0));
    const byRoot: Map<string, JsonNode> = new Map<string, JsonNode>();
    for (let i = 0; i < historyItems.length; i++) {
      byRoot.set(SyncRules.str(historyItems[i], 'snapshotRoot', ''), historyItems[i]);
    }
    const deduped: JsonNode[] = [];
    byRoot.forEach((value: JsonNode): void => {
      deduped.push(value);
    });
    deduped.sort((a: JsonNode, b: JsonNode): number =>
      SyncRules.int(a, 'createdAt', 0) - SyncRules.int(b, 'createdAt', 0));
    const history = JsonNode.array();
    const start = Math.max(0, deduped.length - 20);
    for (let i = start; i < deduped.length; i++) {
      history.arrayValue.push(deduped[i]);
    }

    const manifest = previous !== null ? previous.copy() : JsonNode.object();
    manifest.set('app', JsonNode.string(SyncRules.str(manifest, 'app', 'readerZen')));
    manifest.set('books', books);
    if (manifest.get('covers') === null) {
      manifest.set('covers', JsonNode.array());
    }
    manifest.set('createdAt', JsonNode.number(createdAt));
    manifest.set('createdAtText', JsonNode.string(SyncRules.dateText(createdAt)));
    manifest.set('dataPath', JsonNode.string(snapshotRoot + '/readerzen.json'));
    manifest.set('dataSha256', JsonNode.string(dataSha));
    manifest.set('dataSize', JsonNode.number(dataSize));
    manifest.set('formatVersion', JsonNode.number(3));
    manifest.set('snapshotRoot', JsonNode.string(snapshotRoot));
    manifest.set('snapshots', history);
    return manifest;
  }

  private async downloadMissingBooks(client: WebDavClient, files: JsonNode[],
    tombstonedObjects: Map<string, number>, result: SyncResult,
    onProgress: SyncProgressFn | null): Promise<number> {
    const matched: number[] = [];
    const shelf = this.host.cloudShelf();
    const shelfMatches: Array<{ path: string; exists: boolean; matchedIndex: number }> = [];
    for (let i = 0; i < shelf.length; i++) {
      const index = this.matchBook(shelf[i], files);
      if (index >= 0) {
        matched.push(index);
      }
      shelfMatches.push({
        path: shelf[i].path,
        exists: this.host.fileExists(shelf[i].path),
        matchedIndex: index,
      });
    }
    const repairEntries: Array<{ objectID: string; fileType: string; isRemove: number; updatedAt: number }> = [];
    for (let i = 0; i < files.length; i++) {
      const entry = files[i];
      repairEntries.push({
        objectID: SyncRules.str(entry, 'objectID', '').trim(),
        fileType: SyncRules.str(entry, 'fileType', '').trim().toLowerCase(),
        isRemove: SyncRules.int(entry, 'isRemove', 0),
        updatedAt: SyncRules.int(entry, 'updatedAt', 0),
      });
    }
    // Shelf records whose local file is gone still match their cloud entry, so
    // the pass below skips them; schedule a download back to the record's path.
    const repairs = SyncRules.missingMirrorPlan(
      shelfMatches, repairEntries,
      (objectID: string, updatedAt: number): boolean => isTombstoned(tombstonedObjects, objectID, updatedAt),
      (fileType: string): boolean => BookFormats.isSyncExtension(fileType)
    );
    const seen: Map<string, boolean> = new Map<string, boolean>();
    const pending: PendingDownload[] = [];
    for (let index = 0; index < files.length; index++) {
      if (matched.indexOf(index) >= 0) {
        continue;
      }
      const entry = files[index];
      if (SyncRules.int(entry, 'isRemove', 0) !== 0) {
        continue;
      }
      const objectID = SyncRules.str(entry, 'objectID', '').trim();
      if (objectID.length === 0 || seen.get(objectID) !== undefined) {
        continue;
      }
      seen.set(objectID, true);
      if (isTombstoned(tombstonedObjects, objectID,
        SyncRules.int(entry, 'updatedAt', 0))) {
        // A live-looking entry can survive in an older snapshot after the
        // phone has already tombstoned the same object; never resurrect it.
        continue;
      }
      const fileType = SyncRules.str(entry, 'fileType', '').trim().toLowerCase();
      if (!BookFormats.isSyncExtension(fileType)) {
        result.transferSkipped += 1;
        continue;
      }
      const displayName = SyncRules.str(entry, 'displayName', objectID);
      const expectedSize = SyncRules.int(entry, 'fileSize', 0);
      const localPath = this.cachedBookPath(displayName, fileType, objectID, expectedSize);
      const item = new PendingDownload();
      item.index = index;
      item.objectID = objectID;
      item.displayName = displayName;
      item.fileType = fileType;
      item.remotePath = SyncRules.webdavPath(entry);
      item.localPath = localPath;
      item.expectedSize = expectedSize;
      item.exists = this.host.fileExists(localPath) &&
        (expectedSize <= 0 || this.host.fileSize(localPath) === expectedSize);
      pending.push(item);
    }
    const seenRepair: Map<string, boolean> = new Map<string, boolean>();
    for (let i = 0; i < repairs.length; i++) {
      const repair = repairs[i];
      const destination = repair.destinationPath;
      if (destination.length === 0 || seenRepair.get(destination) !== undefined) {
        continue;
      }
      seenRepair.set(destination, true);
      const entry = files[repair.entryIndex];
      const item = new PendingDownload();
      item.index = repair.entryIndex;
      item.objectID = repair.objectID;
      item.displayName = SyncRules.str(entry, 'displayName', repair.objectID);
      item.fileType = repair.fileType;
      item.remotePath = SyncRules.webdavPath(entry);
      item.localPath = destination;
      item.expectedSize = SyncRules.int(entry, 'fileSize', 0);
      // The path belongs to an existing shelf record, so the import loop below
      // finds it via findByPath and never creates a duplicate record.
      item.exists = false;
      pending.push(item);
    }
    const downloads: PendingDownload[] = [];
    for (let i = 0; i < pending.length; i++) {
      if (!pending[i].exists) {
        downloads.push(pending[i]);
      }
    }
    if (downloads.length > 0 && onProgress !== null) {
      onProgress('正在下载云端书籍…', 0, downloads.length);
    }
    this.throwIfCancelled();
    let completed = 0;
    for (let i = 0; i < downloads.length; i++) {
      this.throwIfCancelled();
      const item = downloads[i];
      try {
        let remotePath = item.remotePath;
        if (remotePath.length === 0) {
          remotePath = 'objects/books/' + item.objectID + '.' + item.fileType;
        }
        const saved = await client.downloadTo(remotePath, item.localPath);
        if (!saved) {
          throw new WebDavError('云端文件不存在：' + remotePath, 404);
        }
        item.exists = true;
      } catch (error) {
        if (this.cancelled) {
          throw new WebDavError('同步已取消', 0);
        }
        result.failures.push(item.displayName + '：' + ZenSyncEngine.errorText(error));
      }
      completed += 1;
      if (onProgress !== null) {
        onProgress('正在下载云端书籍…', completed, downloads.length);
      }
    }
    this.throwIfCancelled();
    let downloaded = 0;
    for (let i = 0; i < pending.length; i++) {
      this.throwIfCancelled();
      const item = pending[i];
      if (!item.exists) {
        continue;
      }
      if (this.host.findByPath(item.localPath) !== null) {
        continue;
      }
      const entry = files[item.index];
      const book = this.host.createBook();
      book.id = this.host.makeBookId();
      book.title = item.displayName;
      book.author = SyncRules.str(entry, 'author', '');
      book.format = BookFormats.fromExtension(item.fileType);
      if (book.format.length === 0) {
        continue;
      }
      book.path = item.localPath;
      book.size = this.host.fileSize(item.localPath);
      book.source = 'jianguoyun';
      this.setObjectIdOf(book, item.objectID);
      book.addedAt = SyncRules.int(entry, 'createDate', Date.now());
      const percent = SyncRules.zenPercent(entry);
      if (book.format === 'PDF' || BookFormats.isComic(book.format)) {
        // The page count belongs to the file, not to the snapshot: the wire
        // percentage carries the display value, and deriving the count from
        // it would land the reader on a wrong page.
        const count = await this.host.pageCountOfFile(book.path, book.format);
        if (count > 0) {
          book.pageCount = count;
        }
      }
      const remote = this.remotePositionOf(book, entry, percent);
      book.progress = remote;
      book.textProgress = remote;
      // A page-based book has no separate display percentage: the wire
      // percent is the native page percentage, and the shelf must not keep a
      // copy of it that could later be written back as one.
      this.setShownPercentOf(book, ZenSyncEngine.isPageBased(book.format) ? -1 :
        (percent >= 0 ? Math.min(Math.max(percent / 100, 0), 1) : -1));
      book.locatorText = SyncRules.str(entry, 'readText', '');
      book.locatorProgress = book.locatorText.length > 0 && !BookFormats.isComic(book.format) &&
        book.format !== 'PDF' ? remote : -1;
      book.progressUpdatedAt = SyncRules.int(entry, 'updatedAt', 0);
      this.host.addBook(book);
      result.downloadedBooks += 1;
      downloaded += 1;
      if (onProgress !== null && ((i + 1) % 3 === 0 || i + 1 === pending.length)) {
        onProgress('正在建立云端书架…', i + 1, pending.length);
      }
      if ((i + 1) % 3 === 0 && i + 1 < pending.length) {
        await this.host.yieldUi();
      }
    }
    this.host.flushLibrary();
    return downloaded;
  }

  private async uploadMissingBooks(client: WebDavClient, files: JsonNode[],
    result: SyncResult, pushDate: number,
    onProgress: SyncProgressFn | null): Promise<number> {
    const candidates: SyncBook[] = [];
    const shelf = this.host.cloudShelf();
    for (let i = 0; i < shelf.length; i++) {
      this.throwIfCancelled();
      const book = shelf[i];
      if (!BookFormats.isPhoneSyncable(book.format)) {
        continue;
      }
      if (!this.host.fileExists(book.path)) {
        continue;
      }
      const size = this.host.fileSize(book.path);
      if (size <= 0) {
        continue;
      }
      if (this.matchBook(book, files) >= 0) {
        continue;
      }
      candidates.push(book);
    }
    if (candidates.length === 0) {
      return 0;
    }
    ZenSyncEngine.progress(onProgress, '正在检查云端书籍…', 0, candidates.length);
    let existing: string[] = [];
    try {
      existing = await client.fileNames('objects/books');
    } catch (error) {
      if (this.cancelled) {
        throw new WebDavError('同步已取消', 0);
      }
      try {
        await client.ensureCollection('objects/books');
      } catch (inner) {
      }
      existing = [];
    }
    const prepared: PendingUpload[] = [];
    for (let i = 0; i < candidates.length; i++) {
      this.throwIfCancelled();
      const book = candidates[i];
      try {
        const digest = await this.host.sha256File(book.path);
        if (digest.length !== 64) {
          throw new Error('无法读取书籍内容');
        }
        this.throwIfCancelled();
        const item = new PendingUpload(book);
        item.size = this.host.fileSize(book.path);
        item.digest = digest;
        item.fileType = BookFormats.fromExtension(book.format).toLowerCase();
        item.remoteName = digest + '.' + item.fileType;
        item.objectID = SyncRules.uuid();
        prepared.push(item);
      } catch (error) {
        if (this.cancelled) {
          throw new WebDavError('同步已取消', 0);
        }
        result.failures.push(book.title + '：' + ZenSyncEngine.errorText(error));
      }
    }
    if (prepared.length === 0) {
      return 0;
    }
    let uploaded = 0;
    const accountKey = ZenSyncEngine.accountKey(this.host.server(), this.host.username());
    for (let i = 0; i < prepared.length; i++) {
      this.throwIfCancelled();
      const item = prepared[i];
      try {
        if (existing.indexOf(item.remoteName) < 0) {
          await client.putFile('objects/books/' + item.remoteName, item.book.path,
            'application/octet-stream');
          existing.push(item.remoteName);
        }
        this.throwIfCancelled();
        const entry = this.uploadedEntry(item, accountKey, pushDate);
        files.push(entry);
        // Remember the objectID on the shelf record for future tombstone matches.
        if (item.objectID.length > 0) {
          this.setObjectIdOf(item.book, item.objectID);
        }
        uploaded += 1;
      } catch (error) {
        if (this.cancelled) {
          throw new WebDavError('同步已取消', 0);
        }
        result.failures.push(item.book.title + '：' + ZenSyncEngine.errorText(error));
      }
      if (onProgress !== null) {
        onProgress('正在上传云端书籍…', i + 1, prepared.length);
      }
    }
    result.uploadedBooks += uploaded;
    return uploaded;
  }

  private uploadedEntry(item: PendingUpload, accountKey: string, pushDate: number): JsonNode {
    const book = item.book;
    const progress = ZenSyncEngine.syncedPosition(book);
    const payload = this.positionPayloadOf(book, progress);
    const pageBased = ZenSyncEngine.isPageBased(book.format);
    let percent = -1;
    if (payload !== null) {
      percent = payload.percent;
      this.setShownPercentOf(book, pageBased ? -1 : Math.min(Math.max(percent / 100, 0), 1));
    } else if (pageBased) {
      // Without a local page count there is no native page percentage, and the
      // shelf display value must never be written as one.
      this.setShownPercentOf(book, -1);
    } else {
      const shown = this.shownPercentOf(book);
      percent = shown >= 0 ? shown * 100 : progress * 100;
      this.setShownPercentOf(book, Math.min(Math.max(percent / 100, 0), 1));
    }
    let displayName = book.title;
    if (book.author.length > 0 &&
      SyncRules.normalizeName(book.title).indexOf(SyncRules.normalizeName(book.author)) < 0) {
      displayName += ' (' + book.author + ')';
    }
    const created = book.addedAt > 0 ? book.addedAt : pushDate;
    const extra = JsonNode.object();
    extra.set('schemaVersion', JsonNode.number(1));
    const webdav = JsonNode.object();
    webdav.set('accountKey', JsonNode.string(accountKey));
    webdav.set('path', JsonNode.string('objects/books/' + item.remoteName));
    webdav.set('sha256', JsonNode.string(item.digest));
    webdav.set('syncedAt', JsonNode.number(pushDate));
    extra.set('webdav', webdav);
    const entry = JsonNode.object();
    entry.set('author', JsonNode.string(book.author));
    entry.set('createDate', JsonNode.number(created));
    entry.set('displayName', JsonNode.string(displayName));
    entry.set('extraJSON', JsonNode.string(JsonCodec.stringify(extra, true, false, true)));
    entry.set('fileSize', JsonNode.string(String(item.size)));
    entry.set('fileType', JsonNode.string(item.fileType.length > 0 ? item.fileType : book.format.toLowerCase()));
    entry.set('fromType', JsonNode.string(''));
    entry.set('isLock', JsonNode.number(0));
    entry.set('isReadOver', JsonNode.number(progress >= 0.995 ? 1 : 0));
    entry.set('isRemove', JsonNode.number(0));
    entry.set('isTop', JsonNode.number(0));
    entry.set('lastOpenDate', JsonNode.number(pushDate));
    entry.set('objectID', JsonNode.string(item.objectID));
    entry.set('parentId', JsonNode.string(''));
    entry.set('picModel', JsonNode.number(0));
    entry.set('pinYinName', JsonNode.string(SyncRules.normalizeName(displayName)));
    if (percent >= 0) {
      entry.set('progress', JsonNode.string(SyncRules.percentString(percent)));
    }
    entry.set('readChapter', JsonNode.number(payload !== null ? payload.readChapter : 0));
    entry.set('readPage', JsonNode.number(payload !== null ? payload.readPage : 0));
    entry.set('score', JsonNode.number(0));
    entry.set('updatedAt', JsonNode.number(pushDate));
    if (payload !== null && payload.readText.length > 0) {
      entry.set('readText', JsonNode.string(payload.readText));
    }
    return entry;
  }

  private cachedBookPath(displayName: string, fileType: string, objectID: string,
    expectedSize: number): string {
    let safeName = displayName.replace(/[\/\\:*?"<>|]/g, '_').trim();
    if (safeName.length === 0) {
      safeName = objectID;
    }
    if (safeName.toLowerCase().endsWith('.' + fileType.toLowerCase())) {
      safeName = safeName.substring(0, safeName.length - fileType.length - 1);
    }
    const primary = this.host.cloudBooksDir() + '/' + safeName + '.' + fileType;
    if (this.host.fileExists(primary)) {
      if (expectedSize <= 0 || this.host.fileSize(primary) === expectedSize) {
        return primary;
      }
    }
    const fallback = this.host.cloudBooksDir() + '/' + safeName + '-' +
      objectID.substring(0, 8) + '.' + fileType;
    if (this.host.fileExists(fallback)) {
      return fallback;
    }
    return primary;
  }

  private isCloudCachePath(path: string): boolean {
    // Normalize separators and trailing slashes: Windows hosts return paths
    // with backslashes while this engine joins suffixes with forward slashes.
    const dir = this.host.cloudBooksDir().split('\\').join('/').replace(/\/+$/, '');
    const target = path.split('\\').join('/');
    return dir.length > 0 && target.indexOf(dir + '/') === 0;
  }

  /**
   * The index of the cloud entry this book matches.
   *
   * The snapshot is indexed once and the result is remembered per book, so the
   * three or four matching passes of one sync share the work. The cached
   * result is only reused while every input of the match is unchanged.
   */
  private matchBook(book: SyncBook, files: JsonNode[]): number {
    const index = this.ensureMatchIndex(files);
    const objectID = this.objectIdOf(book);
    const bytes = this.host.fileSize(book.path);
    const key = book.id + ' ' + objectID + ' ' + book.title + ' ' +
      book.format + ' ' + bytes;
    const cachedKey = this.matchResultKeys.get(book.id);
    if (cachedKey !== undefined && cachedKey === key) {
      const cached = this.matchResults.get(book.id);
      return cached !== undefined ? cached : -1;
    }
    const matched = index.match(new ZenMatchBook(book.title, book.author, book.format,
      objectID), bytes);
    this.matchResultKeys.set(book.id, key);
    this.matchResults.set(book.id, matched);
    return matched;
  }

  private ensureMatchIndex(files: JsonNode[]): SyncMatchIndex {
    if (this.matchIndex === null || this.matchIndexSource !== files ||
      this.matchIndexLength !== files.length) {
      this.matchIndex = new SyncMatchIndex(files);
      this.matchIndexSource = files;
      this.matchIndexLength = files.length;
      this.matchResults = new Map<string, number>();
      this.matchResultKeys = new Map<string, string>();
    }
    return this.matchIndex;
  }

  private objectIdOf(book: SyncBook): string {
    return this.host.objectIdOf(book);
  }

  private setObjectIdOf(book: SyncBook, value: string): void {
    this.host.setObjectIdOf(book, value);
  }

  private shownPercentOf(book: SyncBook): number {
    return this.host.shownPercentOf(book);
  }

  private setShownPercentOf(book: SyncBook, value: number): void {
    this.host.setShownPercentOf(book, value);
  }

  private pageCountOf(book: SyncBook): number {
    const hostCount = this.host.pdfPageCountOf(book);
    return hostCount > 0 ? hostCount : book.pageCount;
  }

  private remotePositionOf(book: SyncBook, entry: JsonNode, percent: number): number {
    return SyncRules.remotePosition(book.format, this.pageCountOf(book), entry,
      percent, this.host.textModelOf(book));
  }

  private positionPayloadOf(book: SyncBook, progress: number): ZenPositionPayload | null {
    return SyncRules.positionPayload(new ZenPositionRequest(book.format,
      this.pageCountOf(book), progress, book.locatorText, book.locatorProgress,
      this.shownPercentOf(book)), this.host.textModelOf(book));
  }

  private static syncedPosition(book: SyncBook): number {
    if (book.textProgress > 0.000001) {
      return book.textProgress;
    }
    return book.progress;
  }

  /** Whether a format counts its position in pages instead of in text. */
  private static isPageBased(format: string): boolean {
    return format === 'PDF' || BookFormats.isComic(format);
  }

  private static accountKey(server: string, username: string): string {
    let value = server.trim();
    while (value.endsWith('/')) {
      value = value.substring(0, value.length - 1);
    }
    value += '/';
    return sha256Text(value + '|' + username.trim());
  }

  private static emptySnapshot(deviceId: string): JsonNode {
    const root = JsonNode.object();
    root.set('files', JsonNode.array());
    root.set('deviceId', JsonNode.string(deviceId));
    root.set('app', JsonNode.string('readerZen'));
    root.set('formatVersion', JsonNode.number(1));
    return root;
  }

  private static progress(onProgress: SyncProgressFn | null, stage: string, done: number, total: number): void {
    if (onProgress !== null) {
      onProgress(stage, done, total);
    }
  }

  private static errorText(error: Object): string {
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }
}

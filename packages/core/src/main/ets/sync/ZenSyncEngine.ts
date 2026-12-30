import { JsonCodec, JsonKind, JsonNode } from '../parser/ZenJson';
import { TextModel } from '../parser/BookTypes';
import { WebDavClient, WebDavError, WebDavTransport } from './WebDavClient';
import { SyncRules, ZenMatchBook, ZenPositionRequest } from './SyncRules';
import { BookFormats, SyncResult, ZenPositionPayload } from './ZenModels';
import { resolveDeletions } from './DeletionRule';
import { sha256Text } from './Sha256';
import { utf8Encode } from './Encoding';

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
  objectID: string = '';

  constructor(book: SyncBook) {
    this.book = book;
  }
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
  private host: SyncHost;

  constructor(host: SyncHost) {
    this.host = host;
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
    this.requireCredentials();
    const deviceId = this.ensureDeviceId();
    const result = new SyncResult();
    const client = this.makeClient();
    ZenSyncEngine.progress(onProgress, '正在检查云端快照…', 0, 0);
    const latest = await client.latestSnapshotOrNull();
    if (latest === null && mode === 'download') {
      throw new WebDavError('云端还没有同步数据，请先上传一次');
    }
    const root = latest !== null ? latest.node : ZenSyncEngine.emptySnapshot(deviceId);
    const filesNode = root.get('files');
    if (filesNode === null || filesNode.kind !== JsonKind.ARRAY) {
      throw new WebDavError('云端快照缺少书籍列表');
    }
    const files = filesNode.arrayValue;
    const tombstonedObjects = ZenSyncEngine.tombstones(root);
    result.remoteSnapshot = latest !== null ? latest.name : '';
    result.totalRemoteBooks = files.length;
    // First upload into a freshly created folder still publishes a snapshot,
    // even when the shelf is empty.
    let dirty = latest === null;

    const uploadMode = mode === 'upload';
    const downloadMode = mode === 'download';

    if (!uploadMode) {
      const downloaded = await this.downloadMissingBooks(client, files,
        tombstonedObjects, result, onProgress);
      if (downloaded > 0) {
        dirty = false;
      }
    }

    ZenSyncEngine.progress(onProgress, '正在整理阅读进度…', 0, 0);

    const removalIds: string[] = [];
    const shelf = this.host.cloudShelf();
    // ZenReader signals deletion in two ways: the entry stays in `files` with
    // isRemove = 1 until its retention window ends, then it is purged entirely
    // and only a `tombstones` record with the objectID remains. A book EasyRead
    // downloaded from (or uploaded to) the cloud mirrors that library, so its
    // absence from a real snapshot means the cloud copy is gone. An empty
    // snapshot is never treated as "delete everything".
    const latestCreatedAt = latest !== null ? SyncRules.dateFromSnapshot(latest.name) : 0;
    const canSweepPurged = latest !== null && files.length > 0;
    let needsPurgedHistory = false;
    if (tombstonedObjects.size > 0) {
      for (let i = 0; i < shelf.length; i++) {
        const book = shelf[i];
        if (this.objectIdOf(book).length === 0 && this.isCloudCachePath(book.path) &&
          this.matchBook(book, files) < 0) {
          needsPurgedHistory = true;
          break;
        }
      }
    }
    const purged = needsPurgedHistory ?
      await this.purgedEntries(client, latest !== null ? latest.name : '', tombstonedObjects) : [];
    for (let i = 0; i < shelf.length; i++) {
      const book = shelf[i];
      const index = this.matchBook(book, files);
      if (index < 0) {
        const objectID = this.objectIdOf(book);
        if (objectID.length > 0 && tombstonedObjects.has(objectID)) {
          removalIds.push(book.id);
        } else if (canSweepPurged && objectID.length > 0 && this.isCloudCachePath(book.path)) {
          removalIds.push(book.id);
        } else if (objectID.length === 0 && purged.length > 0) {
          // Legacy records without a stored objectID are matched against the
          // deleted entry from an older snapshot, but never a file imported
          // after the deletion (a deliberate re-add pending upload).
          const purgedIndex = this.matchIn(book, purged);
          if (purgedIndex >= 0) {
            const purgedID = SyncRules.str(purged[purgedIndex], 'objectID', '').trim();
            const deletedAt = tombstonedObjects.get(purgedID);
            const deletionTime = deletedAt !== undefined && deletedAt > 0 ? deletedAt : latestCreatedAt;
            if (deletionTime <= 0 || book.addedAt <= deletionTime) {
              removalIds.push(book.id);
            }
          }
        }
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
      if (ZenSyncEngine.isTombstoned(tombstonedObjects, entryObjectID,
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
      Math.max(Date.now(), SyncRules.dateFromSnapshot(latest.name) + 2) : Date.now();
    for (let i = 0; i < shelf.length; i++) {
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
        this.host.applyCloudPosition(book, remote, remote, remoteText, remoteDate,
          percent >= 0 ? percent / 100 : -1);
      } else if (decision === 'push') {
        const payload = this.positionPayloadOf(book, local);
        if (payload !== null) {
          this.setShownPercentOf(book, Math.min(Math.max(payload.percent / 100, 0), 1));
          entry.set('progress', JsonNode.string(SyncRules.percentString(payload.percent)));
          if (book.format === 'PDF') {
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

    if (dirty) {
      ZenSyncEngine.progress(onProgress, '正在写入云端快照…', 0, 0);
      root.set('files', filesNode);
      root.set('deviceId', JsonNode.string(deviceId));
      if (root.get('app') === null) {
        root.set('app', JsonNode.string('readerZen'));
      }
      if (root.get('formatVersion') === null) {
        root.set('formatVersion', JsonNode.number(1));
      }
      const uploadedName = await this.writeSnapshotNamed(client, root, pushDate);
      result.uploadedSnapshot = uploadedName;
      const createdNode = root.get('createdAt');
      const createdAt = createdNode !== null ? createdNode.asNumber() : pushDate;
      try {
        await this.publishManifest(client, root, uploadedName, createdAt, latest !== null ? latest.name : '');
      } catch (error) {
        result.manifestWarning = '云端清单未更新：' + ZenSyncEngine.errorText(error);
      }
    }

    this.host.markSyncDone();
    this.host.flushLibrary();
    return result;
  }

  /**
   * Writes a new snapshot with retry on name collision. Returns the snapshot
   * name written. Shared by sync and delete so retry and naming never diverge.
   */
  private async writeSnapshotNamed(client: WebDavClient, root: JsonNode, startDate: number): Promise<string> {
    let uploadDate = startDate;
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = SyncRules.snapshotName(new Date(uploadDate));
      root.set('createdAt', JsonNode.number(uploadDate));
      const text = JsonCodec.stringify(root, true, true, true);
      if (await client.createSnapshot(candidate, text)) {
        return candidate;
      }
      uploadDate += 10;
    }
    throw new WebDavError('无法写入新的云端快照，请稍后重试');
  }

  async deleteCloudBook(book: SyncBook): Promise<string | null> {
    this.requireCredentials();
    const deviceId = this.ensureDeviceId();
    const client = this.makeClient();
    const latest = await client.latestSnapshot();
    const root = latest.node;
    const filesNode = root.get('files');
    if (filesNode === null || filesNode.kind !== JsonKind.ARRAY) {
      throw new WebDavError('云端快照缺少书籍列表');
    }
    const files = filesNode.arrayValue;
    const index = this.matchBook(book, files);
    if (index < 0) {
      return null;
    }
    const entry = files[index];
    const objectID = SyncRules.str(entry, 'objectID', '').trim();
    if (objectID.length > 0) {
      this.setObjectIdOf(book, objectID);
    }
    const now = Date.now();
    entry.set('isRemove', JsonNode.number(1));
    entry.set('deleteDate', JsonNode.number(now));
    entry.set('updatedAt', JsonNode.number(now));
    if (objectID.length > 0) {
      let tombstones = root.get('tombstones');
      if (tombstones === null || tombstones.kind !== JsonKind.ARRAY) {
        tombstones = JsonNode.array();
        root.set('tombstones', tombstones);
      }
      let exists = false;
      for (let i = 0; i < tombstones.arrayValue.length; i++) {
        const tombstone = tombstones.arrayValue[i];
        if (SyncRules.str(tombstone, 'entity', '') === 'file' &&
          SyncRules.str(tombstone, 'objectID', '') === objectID) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        const tombstone = JsonNode.object();
        tombstone.set('deletedAt', JsonNode.number(now));
        tombstone.set('entity', JsonNode.string('file'));
        tombstone.set('objectID', JsonNode.string(objectID));
        tombstones.arrayValue.push(tombstone);
      }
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
    const uploadedName = await this.writeSnapshotNamed(client, root, uploadDate);
    try {
      await this.publishManifest(client, root, uploadedName, root.get('createdAt').asNumber(), latest.name);
    } catch (error) {
      // The deletion snapshot is already safe; only the pointer update failed.
    }
    // Now that the tombstone is durable, the book file can go. The blob is
    // content-addressed, so another live entry may still point at the same
    // path; it is only deleted once no live entry references it.
    const plan = resolveDeletions(files, objectID);
    for (let i = 0; i < plan.deletedPaths.length; i++) {
      try {
        await client.deleteObject(plan.deletedPaths[i]);
      } catch (error) {
        // The book is already gone from every shelf; a leftover file only
        // wastes space.
      }
    }
    this.host.markSyncDone();
    return uploadedName;
  }

  private async downloadMissingBooks(client: WebDavClient, files: JsonNode[],
    tombstonedObjects: Map<string, number>, result: SyncResult,
    onProgress: SyncProgressFn | null): Promise<number> {
    const matched: number[] = [];
    const shelf = this.host.cloudShelf();
    for (let i = 0; i < shelf.length; i++) {
      const index = this.matchBook(shelf[i], files);
      if (index >= 0) {
        matched.push(index);
      }
    }
    const supported: string[] = ['txt', 'epub', 'pdf', 'mobi', 'azw', 'azw3', 'md', 'markdown'];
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
      if (ZenSyncEngine.isTombstoned(tombstonedObjects, objectID,
        SyncRules.int(entry, 'updatedAt', 0))) {
        // A live-looking entry can survive in an older snapshot after the
        // phone has already tombstoned the same object; never resurrect it.
        continue;
      }
      const fileType = SyncRules.str(entry, 'fileType', '').toLowerCase();
      if (supported.indexOf(fileType) < 0) {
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
    const downloads: PendingDownload[] = [];
    for (let i = 0; i < pending.length; i++) {
      if (!pending[i].exists) {
        downloads.push(pending[i]);
      }
    }
    if (downloads.length > 0 && onProgress !== null) {
      onProgress('正在下载云端书籍…', 0, downloads.length);
    }
    let completed = 0;
    for (let i = 0; i < downloads.length; i++) {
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
        result.failures.push(item.displayName + '：' + ZenSyncEngine.errorText(error));
      }
      completed += 1;
      if (onProgress !== null) {
        onProgress('正在下载云端书籍…', completed, downloads.length);
      }
    }
    let downloaded = 0;
    for (let i = 0; i < pending.length; i++) {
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
      if (book.format === 'PDF') {
        const readPage = SyncRules.int(entry, 'readPage', -1);
        if (readPage >= 0 && percent > 0) {
          book.pageCount = Math.round((readPage + 1) * 100 / percent);
        }
      }
      const remote = this.remotePositionOf(book, entry, percent);
      book.progress = remote;
      book.textProgress = remote;
      this.setShownPercentOf(book, percent >= 0 ? Math.min(Math.max(percent / 100, 0), 1) : -1);
      book.locatorText = SyncRules.str(entry, 'readText', '');
      book.locatorProgress = book.locatorText.length > 0 ? remote : -1;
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
      try {
        await client.ensureCollection('objects/books');
      } catch (inner) {
      }
      existing = [];
    }
    const prepared: PendingUpload[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const book = candidates[i];
      try {
        const digest = await this.host.sha256File(book.path);
        if (digest.length !== 64) {
          throw new Error('无法读取书籍内容');
        }
        const item = new PendingUpload(book);
        item.size = this.host.fileSize(book.path);
        item.digest = digest;
        item.remoteName = digest + '.' + book.format.toLowerCase();
        item.objectID = SyncRules.uuid();
        prepared.push(item);
      } catch (error) {
        result.failures.push(book.title + '：' + ZenSyncEngine.errorText(error));
      }
    }
    if (prepared.length === 0) {
      return 0;
    }
    let uploaded = 0;
    const accountKey = ZenSyncEngine.accountKey(this.host.server(), this.host.username());
    for (let i = 0; i < prepared.length; i++) {
      const item = prepared[i];
      try {
        if (existing.indexOf(item.remoteName) < 0) {
          await client.putFile('objects/books/' + item.remoteName, item.book.path,
            'application/octet-stream');
          existing.push(item.remoteName);
        }
        const entry = this.uploadedEntry(item, accountKey, pushDate);
        files.push(entry);
        // Remember the objectID on the shelf record for future tombstone matches.
        if (item.objectID.length > 0) {
          this.setObjectIdOf(item.book, item.objectID);
        }
        uploaded += 1;
      } catch (error) {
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
    const shown = this.shownPercentOf(book);
    const percent = payload !== null ? payload.percent :
      (shown >= 0 ? shown * 100 : progress * 100);
    this.setShownPercentOf(book, Math.min(Math.max(percent / 100, 0), 1));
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
    entry.set('fileType', JsonNode.string(book.format.toLowerCase()));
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
    entry.set('progress', JsonNode.string(SyncRules.percentString(percent)));
    entry.set('readChapter', JsonNode.number(payload !== null ? payload.readChapter : 0));
    entry.set('readPage', JsonNode.number(payload !== null ? payload.readPage : 0));
    entry.set('score', JsonNode.number(0));
    entry.set('updatedAt', JsonNode.number(pushDate));
    if (payload !== null && payload.readText.length > 0) {
      entry.set('readText', JsonNode.string(payload.readText));
    }
    return entry;
  }

  private async publishManifest(client: WebDavClient, root: JsonNode,
    snapshotName: string, createdAt: number, previousSnapshotName: string): Promise<void> {
    const payload = root.copy();
    payload.remove('createdAt');
    const canonical = JsonCodec.canonical(payload);
    const dataSize = utf8Encode(canonical).length;
    const dataSha = sha256Text(canonical);

    let previous: JsonNode | null = null;
    try {
      previous = await client.rootManifest();
    } catch (error) {
      previous = null;
    }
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
    const text = JsonCodec.stringify(manifest, true, true, true);
    await client.putText(snapshotRoot + '/manifest.json', text, 'application/json; charset=utf-8');
    await client.putText('manifest.json', text, 'application/json; charset=utf-8');
  }

  private async purgedEntries(client: WebDavClient, latestName: string,
    tombstonedObjects: Map<string, number>): Promise<JsonNode[]> {
    const entries: JsonNode[] = [];
    if (tombstonedObjects.size === 0) {
      return entries;
    }
    let names: string[] = [];
    try {
      names = await client.snapshotNames();
    } catch (error) {
      return entries;
    }
    const latestDate = SyncRules.dateFromSnapshot(latestName);
    const found: Map<string, boolean> = new Map<string, boolean>();
    let examined = 0;
    for (let i = 0; i < names.length && examined < 8; i++) {
      const name = names[i];
      if (name === latestName) {
        continue;
      }
      const date = SyncRules.dateFromSnapshot(name);
      if (latestDate > 0 && date > latestDate) {
        continue;
      }
      examined += 1;
      let node: JsonNode | null = null;
      try {
        node = await client.snapshotNode(name);
      } catch (error) {
        node = null;
      }
      if (node === null) {
        continue;
      }
      const files = node.get('files');
      if (files === null || files.kind !== JsonKind.ARRAY) {
        continue;
      }
      for (let j = 0; j < files.arrayValue.length; j++) {
        const entry = files.arrayValue[j];
        const objectID = SyncRules.str(entry, 'objectID', '').trim();
        if (objectID.length === 0 || !tombstonedObjects.has(objectID) ||
          found.get(objectID) !== undefined) {
          continue;
        }
        found.set(objectID, true);
        entries.push(entry);
      }
      if (found.size >= tombstonedObjects.size) {
        break;
      }
    }
    return entries;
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
    return path.indexOf(this.host.cloudBooksDir() + '/') === 0;
  }

  private matchBook(book: SyncBook, files: JsonNode[]): number {
    return SyncRules.matchIndex(new ZenMatchBook(book.title, book.author, book.format,
      this.objectIdOf(book)), files, this.host.fileSize(book.path));
  }

  private matchIn(book: SyncBook, files: JsonNode[]): number {
    return SyncRules.matchIndex(new ZenMatchBook(book.title, book.author, book.format, ''),
      files, this.host.fileSize(book.path));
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

  private remotePositionOf(book: SyncBook, entry: JsonNode, percent: number): number {
    return SyncRules.remotePosition(book.format, this.host.pdfPageCountOf(book), entry,
      percent, this.host.textModelOf(book));
  }

  private positionPayloadOf(book: SyncBook, progress: number): ZenPositionPayload | null {
    return SyncRules.positionPayload(new ZenPositionRequest(book.format,
      this.host.pdfPageCountOf(book), progress, book.locatorText, book.locatorProgress,
      this.shownPercentOf(book)), this.host.textModelOf(book));
  }

  private static syncedPosition(book: SyncBook): number {
    if (book.textProgress > 0.000001) {
      return book.textProgress;
    }
    return book.progress;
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

  private static tombstones(root: JsonNode): Map<string, number> {
    const ids: Map<string, number> = new Map<string, number>();
    const tombstones = root.get('tombstones');
    if (tombstones === null || tombstones.kind !== JsonKind.ARRAY) {
      return ids;
    }
    for (let i = 0; i < tombstones.arrayValue.length; i++) {
      const tombstone = tombstones.arrayValue[i];
      const entity = SyncRules.str(tombstone, 'entity', 'file').trim().toLowerCase();
      if (entity !== 'file') {
        continue;
      }
      const objectID = SyncRules.str(tombstone, 'objectID', '').trim();
      if (objectID.length === 0) {
        continue;
      }
      const deletedAt = SyncRules.int(tombstone, 'deletedAt', 0);
      // Keep the earliest tombstone when the phone appends duplicates.
      const previous = ids.get(objectID);
      if (previous === undefined || (deletedAt > 0 && (previous <= 0 || deletedAt < previous))) {
        ids.set(objectID, deletedAt);
      }
    }
    return ids;
  }

  private static isTombstoned(ids: Map<string, number>, objectID: string,
    entryUpdatedAt: number): boolean {
    if (objectID.length === 0) {
      return false;
    }
    const deletedAt = ids.get(objectID);
    if (deletedAt === undefined) {
      return false;
    }
    return deletedAt <= 0 || entryUpdatedAt <= deletedAt;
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

import { JsonCodec, JsonKind, JsonNode } from '../parser/ZenJson';
import { TextModel } from '../parser/BookTypes';
import { WebDavClient, WebDavError, WebDavTransport } from './WebDavClient';
import { SyncRules, ZenMatchBook, ZenPositionRequest } from './SyncRules';
import { BookFormats, SyncResult, ZenPositionPayload } from './ZenModels';
import { resolveDeletions } from './DeletionRule';
import { appendTombstone, collectTombstones, collectTombstonesFromRoot, isTombstoned } from './TombstoneRule';
import { mergeSnapshotTombstones, rebaseFiles, snapshotTombstoneList } from './SyncRebase';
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

  private host: SyncHost;
  private cancelled: boolean = false;
  private activeClient: WebDavClient | null = null;
  requireEtag: boolean = false;
  publishRetryBaseDelayMs: number = 200;

  constructor(host: SyncHost) {
    this.host = host;
  }

  /** Aborts in-flight requests and stops before committing a further manifest. */
  cancel(): void {
    this.cancelled = true;
    if (this.activeClient !== null) {
      this.activeClient.cancel();
    } else {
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
    this.cancelled = false;
    this.requireCredentials();
    const deviceId = this.ensureDeviceId();
    const result = new SyncResult();
    const client = this.makeClient();
    client.resetCancel();
    this.activeClient = client;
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
        if (this.objectIdOf(book).length === 0 && !this.isCloudCachePath(book.path)) {
          continue;
        }
        if (this.hasCloudIdentityInFiles(book, files)) {
          hasCloudAnchor = true;
          break;
        }
      }
      const canSweepPurged = latest !== null && files.length > 0 && hasCloudAnchor;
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
      this.throwIfCancelled();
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
          this.host.applyCloudPosition(book, remote, remote, remoteText, remoteDate,
            percent >= 0 ? percent / 100 : -1);
        } else if (decision === 'push') {
          const payload = this.positionPayloadOf(book, local);
          if (payload !== null) {
            this.setShownPercentOf(book, Math.min(Math.max(payload.percent / 100, 0), 1));
            entry.set('progress', JsonNode.string(SyncRules.percentString(payload.percent)));
            if (book.format === 'PDF' || BookFormats.isComic(book.format)) {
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

      this.throwIfCancelled();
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
          await this.runSnapshotGc(client, published);
        } catch (error) {
          if (this.cancelled || (error instanceof WebDavError && error.message.indexOf('取消') >= 0)) {
            throw new WebDavError('同步已取消', 0);
          }
          if (error instanceof WebDavError && error.status === 412) {
            throw error;
          }
          result.manifestWarning = '云端清单未更新：' + ZenSyncEngine.errorText(error);
        }
      }

      this.throwIfCancelled();
      this.host.markSyncDone();
      this.host.flushLibrary();
      return result;
    } finally {
      if (this.activeClient === client) {
        this.activeClient = null;
      }
    }
  }

  async deleteCloudBook(book: SyncBook): Promise<string | null> {
    this.cancelled = false;
    this.requireCredentials();
    const deviceId = this.ensureDeviceId();
    const client = this.makeClient();
    client.resetCancel();
    this.activeClient = client;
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
      const scope: JsonNode[] = [];
      for (let i = 0; i < publishedFiles.length; i++) {
        scope.push(publishedFiles[i]);
      }
      scope.push(entry);
      const plan = resolveDeletions(scope, objectID);
      for (let i = 0; i < plan.deletedPaths.length; i++) {
        try {
          await client.deleteObject(plan.deletedPaths[i]);
        } catch (error) {
          // The book is already gone from every shelf; a leftover file only
          // wastes space.
        }
      }
      await this.runSnapshotGc(client, published);
      this.host.markSyncDone();
      return published.snapshotName;
    } finally {
      if (this.activeClient === client) {
        this.activeClient = null;
      }
    }
  }

  private hasCloudIdentityInFiles(book: SyncBook, files: JsonNode[]): boolean {
    const objectID = this.objectIdOf(book).trim();
    if (objectID.length > 0) {
      for (let i = 0; i < files.length; i++) {
        if (SyncRules.str(files[i], 'objectID', '').trim() === objectID) {
          return true;
        }
      }
    }
    return this.matchBook(book, files) >= 0;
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

    for (let attempt = 0; attempt < ZenSyncEngine.MAX_PUBLISH_ATTEMPTS; attempt++) {
      this.throwIfCancelled();
      const rootResource = await client.rootManifestResource();
      this.throwIfCancelled();
      let candidate = await this.writeMergedSnapshotCandidate(client, baseFiles,
        localDesiredFiles, baseTombstones, localTombstones, localDesiredRoot, deviceId,
        startDate, rootResource.node, previousSnapshotName);

      let ifMatch = '';
      let ifNoneMatch = '';
      let warning = '';
      let useCondition = true;

      if (rootResource.etag.length > 0) {
        ifMatch = rootResource.etag;
      } else if (rootResource.status === 404 || rootResource.node === null) {
        ifNoneMatch = '*';
      } else {
        // Server returned 200 without an ETag. Never blind-write when we can merge again.
        if (this.requireEtag || client.requireEtag) {
          throw new WebDavError('云端服务未提供 ETag，无法安全条件发布 manifest.json');
        }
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
              SyncRules.num(candidate.root, 'createdAt', startDate) + 1, freshResource.node, previousSnapshotName);
            ifMatch = freshResource.etag;
          }
        } else if (freshResource.status === 404 || freshResource.node === null) {
          ifNoneMatch = '*';
        } else {
          // Still no ETag: merge once more immediately before the plain PUT.
          candidate = await this.writeMergedSnapshotCandidate(client, baseFiles,
            localDesiredFiles, baseTombstones, localTombstones, localDesiredRoot, deviceId,
            SyncRules.num(candidate.root, 'createdAt', startDate) + 1, freshResource.node, previousSnapshotName);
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
    remoteManifest: JsonNode | null, previousSnapshotName: string): Promise<PublishCandidate> {
    let latestRemoteRoot: JsonNode | null = null;
    let latestRemoteName = '';
    if (remoteManifest !== null) {
      const dataPath = SyncRules.str(remoteManifest, 'dataPath', '').trim();
      if (dataPath.length > 0 && dataPath.indexOf('..') < 0) {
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
    const mergedFiles = rebaseFiles(baseFiles, localDesiredFiles, latestFiles, mergedIds);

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
    for (let i = 0; i < shelf.length; i++) {
      const index = this.matchBook(shelf[i], files);
      if (index >= 0) {
        matched.push(index);
      }
    }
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

import { BookFormats, LibraryStore } from './LibraryStore';
import { BookService } from './BookService';
import { BookmarkStore } from './BookmarkStore';
import { SettingsStore } from './SettingsStore';
import { WebDavClient, SnapshotInfo, WebDavError } from './WebDavClient';
import { HashService } from './HashService';
import { LibraryBook, SyncResult, ZenPositionPayload } from '../model/LibraryModels';
import { JsonCodec, JsonKind, JsonNode, SyncRules, ZenMatchBook, ZenPositionRequest, ZenTextLocator } from 'easyread_core';
import { resolveDeletions } from './DeletionRule';
import { AppPaths } from './AppPaths';
import { FileService } from './FileService';

class MatchCandidate {
  index: number = -1;
  score: number = 0;
  removed: boolean = false;
  updatedAt: number = 0;
}

class PendingDownload {
  index: number = 0;
  objectID: string = '';
  displayName: string = '';
  fileType: string = '';
  remotePath: string = '';
  localPath: string = '';
  expectedSize: number = 0;
  exists: boolean = false;
}

class PendingUpload {
  book: LibraryBook;
  size: number = 0;
  digest: string = '';
  remoteName: string = '';
  objectID: string = '';

  constructor(book: LibraryBook, size: number) {
    this.book = book;
    this.size = size;
  }
}

export type SyncProgress = (stage: string, done: number, total: number) => void;

export class ZenSyncService {
  private static instance: ZenSyncService | null = null;

  static shared(): ZenSyncService {
    if (ZenSyncService.instance === null) {
      ZenSyncService.instance = new ZenSyncService();
    }
    return ZenSyncService.instance;
  }

  private static str(node: JsonNode | null | undefined, key: string, fallback: string): string {
    return SyncRules.str(node, key, fallback);
  }

  private static num(node: JsonNode | null | undefined, key: string, fallback: number): number {
    return SyncRules.num(node, key, fallback);
  }

  private static int(node: JsonNode | null | undefined, key: string, fallback: number): number {
    return SyncRules.int(node, key, fallback);
  }

  private static uuid(): string {
    return SyncRules.uuid();
  }

  private static pad(value: number, length: number): string {
    return SyncRules.pad(value, length);
  }

  private static snapshotName(date: Date): string {
    return SyncRules.snapshotName(date);
  }

  private static dateFromSnapshot(name: string): number {
    return SyncRules.dateFromSnapshot(name);
  }

  private static dateText(timestamp: number): string {
    return SyncRules.dateText(timestamp);
  }

  private static normalizeName(value: string): string {
    return SyncRules.normalizeName(value);
  }

  private static formatFileSize(bytes: number): string {
    return SyncRules.formatFileSize(bytes);
  }

  private static remoteSizeMatches(entry: JsonNode, localBytes: number): boolean {
    return SyncRules.remoteSizeMatches(entry, localBytes);
  }

  private static nameScore(local: string, remote: string): number {
    return SyncRules.nameScore(local, remote);
  }

  private static authorMatches(local: string, remote: string): boolean {
    return SyncRules.authorMatches(local, remote);
  }

  private static matchIndex(book: LibraryBook, files: JsonNode[], localBytes: number): number {
    return SyncRules.matchIndex(new ZenMatchBook(book.title, book.author, book.format, '' /* LibraryBook 暂不持久化 objectID */), files, localBytes);
  }

  private static webdavPath(entry: JsonNode): string {
    return SyncRules.webdavPath(entry);
  }

  private static webdavSha(entry: JsonNode): string {
    return SyncRules.webdavSha(entry);
  }

  private static zenPercent(entry: JsonNode): number {
    return SyncRules.zenPercent(entry);
  }

  private static remotePosition(book: LibraryBook, entry: JsonNode, percent: number): number {
    return SyncRules.remotePosition(book.format, BookService.shared().pdfPageCount(book.id), entry, percent, BookService.shared().textModel(book));
  }

  private static positionPayload(book: LibraryBook, progress: number): ZenPositionPayload | null {
    return SyncRules.positionPayload(new ZenPositionRequest(book.format, BookService.shared().pdfPageCount(book.id), progress, book.locatorText, book.locatorProgress, book.zenPercent), BookService.shared().textModel(book));
  }

  private static percentString(value: number): string {
    return SyncRules.percentString(value);
  }

  private static tick(): Promise<void> {
    return new Promise<void>((resolve): void => {
      setTimeout(resolve, 0);
    });
  }

  private static async accountKeyAsync(server: string, username: string): Promise<string> {    let value = server.trim();
    while (value.endsWith('/')) {
      value = value.substring(0, value.length - 1);
    }
    value += '/';
    return await HashService.sha256Text(value + '|' + username.trim());
  }

  private static cachedBookPath(displayName: string, fileType: string, objectID: string,
    expectedSize: number): string {
    let safeName = displayName.replace(/[\/\\:*?"<>|]/g, '_').trim();
    if (safeName.length === 0) {
      safeName = objectID;
    }
    if (safeName.toLowerCase().endsWith('.' + fileType.toLowerCase())) {
      safeName = safeName.substring(0, safeName.length - fileType.length - 1);
    }
    const primary = AppPaths.cloudBooks() + '/' + safeName + '.' + fileType;
    if (FileService.exists(primary)) {
      if (expectedSize <= 0 || FileService.size(primary) === expectedSize) {
        return primary;
      }
    }
    const fallback = AppPaths.cloudBooks() + '/' + safeName + '-' +
      objectID.substring(0, 8) + '.' + fileType;
    if (FileService.exists(fallback)) {
      return fallback;
    }
    return primary;
  }

  async sync(books: LibraryBook[], mode: string, onProgress: SyncProgress | null): Promise<SyncResult> {
    const config = SettingsStore.shared().sync;
    if (config.username.trim().length === 0 || config.password.length === 0) {
      throw new WebDavError('请先在坚果云设置里填写账号和应用密码');
    }
    if (config.deviceId.length === 0) {
      config.deviceId = ZenSyncService.uuid();
      SettingsStore.shared().saveSync();
    }
    const result = new SyncResult();
    const client = new WebDavClient(config.server, config.username, config.password);
    if (onProgress !== null) {
      onProgress('正在检查云端快照…', 0, 0);
    }
    const latest = await client.latestSnapshot();
    const root = latest.node;
    const filesNode = root.get('files');
    if (filesNode === null || filesNode.kind !== JsonKind.ARRAY) {
      throw new WebDavError('云端快照缺少书籍列表');
    }
    const files = filesNode.arrayValue;
    result.remoteSnapshot = latest.name;
    result.totalRemoteBooks = files.length;
    const store = LibraryStore.shared();
    let dirty = false;

    const uploadMode = mode === 'upload';
    const downloadMode = mode === 'download';
    const transferBooks = !uploadMode;

    if (transferBooks) {
      await this.downloadMissingBooks(client, files, result, onProgress);
    }

    const removalIds: string[] = [];
    const shelf = store.bySource('jianguoyun');
    if (onProgress !== null) {
      onProgress('正在整理阅读进度…', 0, shelf.length);
    }
    for (let i = 0; i < shelf.length; i++) {
      const book = shelf[i];
      const localBytes = FileService.size(book.path);
      const index = ZenSyncService.matchIndex(book, files, localBytes);
      if (index < 0) {
        continue;
      }
      if (ZenSyncService.int(files[index], 'isRemove', 0) !== 0) {
        removalIds.push(book.id);
      }
    }
    if (removalIds.length > 0) {
      for (let i = 0; i < removalIds.length; i++) {
        const book = store.find(removalIds[i]);
        if (book !== null) {
          BookService.shared().deleteBookData(book);
          BookmarkStore.shared().removeForBook(book.id);
          store.remove(book.id);
        }
      }
      result.removedBookIds = removalIds;
      dirty = true;
    }

    const pushDate = Math.max(Date.now(), ZenSyncService.dateFromSnapshot(latest.name) + 2);
    for (let i = 0; i < shelf.length; i++) {
      const book = shelf[i];
      if (removalIds.indexOf(book.id) >= 0) {
        continue;
      }
      const localBytes = FileService.size(book.path);
      const index = ZenSyncService.matchIndex(book, files, localBytes);
      if (index < 0) {
        continue;
      }
      result.matched += 1;
      const entry = files[index];
      const percent = ZenSyncService.zenPercent(entry);
      if (percent >= 0) {
        book.zenPercent = Math.min(Math.max(percent / 100, 0), 1);
      }
      const local = book.syncedPosition();
      const remote = ZenSyncService.remotePosition(book, entry, percent);
      const remoteDate = ZenSyncService.int(entry, 'updatedAt', 0);
      const remoteText = ZenSyncService.str(entry, 'readText', '').trim();
      let decision = 'none';
      if (uploadMode) {
        if (local > 0.0001 || (book.progressUpdatedAt > 0 && remote <= 0.0001)) {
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
            if (local > 0.0001 || remote <= 0.0001) {
              decision = 'push';
            }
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
        store.applyCloudPosition(book.id, remote, remote, remoteText, remoteDate);
      } else if (decision === 'push') {
        const payload = ZenSyncService.positionPayload(book, local);
        if (payload !== null) {
          entry.set('progress', JsonNode.string(ZenSyncService.percentString(payload.percent)));
          book.zenPercent = Math.min(Math.max(payload.percent / 100, 0), 1);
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
          entry.set('progress', JsonNode.string(ZenSyncService.percentString(local * 100)));
          book.zenPercent = local;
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
      // Chapter-weighted text models are built synchronously; yield regularly
      // so the shelf keeps repainting while a large library is reconciled.
      if ((i + 1) % 3 === 0 && i + 1 < shelf.length) {
        await ZenSyncService.tick();
      }
    }

    if (!downloadMode) {
      const uploaded = await this.uploadMissingBooks(client, files, result, pushDate, onProgress);
      if (uploaded > 0) {
        dirty = true;
      }
    }

    if (dirty) {
      if (onProgress !== null) {
        onProgress('正在写入云端快照…', 0, 0);
      }
      root.set('files', filesNode);
      root.set('deviceId', JsonNode.string(config.deviceId));
      if (root.get('app') === null) {
        root.set('app', JsonNode.string('readerZen'));
      }
      if (root.get('formatVersion') === null) {
        root.set('formatVersion', JsonNode.number(1));
      }
      let uploadDate = pushDate;
      let uploadedName = '';
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = ZenSyncService.snapshotName(new Date(uploadDate));
        root.set('createdAt', JsonNode.number(uploadDate));
        const text = JsonCodec.stringify(root, true, true, true);
        if (await client.createSnapshot(candidate, text)) {
          uploadedName = candidate;
          break;
        }
        uploadDate += 10;
      }
      if (uploadedName.length === 0) {
        throw new WebDavError('无法写入新的云端快照，请稍后重试');
      }
      result.uploadedSnapshot = uploadedName;
      try {
        await this.publishManifest(client, root, uploadedName, uploadDate, latest.name);
      } catch (error) {
        result.manifestWarning = '云端清单未更新：' + ZenSyncService.errorText(error);
      }
    }

    config.lastSyncAt = Date.now();
    SettingsStore.shared().saveSync();
    store.flush();
    return result;
  }

  async deleteCloudBook(book: LibraryBook): Promise<string | null> {
    const config = SettingsStore.shared().sync;
    if (config.username.trim().length === 0 || config.password.length === 0) {
      throw new WebDavError('请先在坚果云设置里填写账号和应用密码');
    }
    if (config.deviceId.length === 0) {
      config.deviceId = ZenSyncService.uuid();
      SettingsStore.shared().saveSync();
    }
    const client = new WebDavClient(config.server, config.username, config.password);
    const latest = await client.latestSnapshot();
    const root = latest.node;
    const filesNode = root.get('files');
    if (filesNode === null || filesNode.kind !== JsonKind.ARRAY) {
      throw new WebDavError('云端快照缺少书籍列表');
    }
    const files = filesNode.arrayValue;
    const index = ZenSyncService.matchIndex(book, files, FileService.size(book.path));
    if (index < 0) {
      return null;
    }
    const entry = files[index];
    const objectID = ZenSyncService.str(entry, 'objectID', '').trim();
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
        if (ZenSyncService.str(tombstone, 'entity', '') === 'file' &&
          ZenSyncService.str(tombstone, 'objectID', '') === objectID) {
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
    root.set('deviceId', JsonNode.string(config.deviceId.length > 0 ? config.deviceId : ZenSyncService.uuid()));
    if (root.get('app') === null) {
      root.set('app', JsonNode.string('readerZen'));
    }
    if (root.get('formatVersion') === null) {
      root.set('formatVersion', JsonNode.number(1));
    }
    const latestDate = ZenSyncService.dateFromSnapshot(latest.name);
    let uploadDate = Math.max(now, latestDate + 2);
    let uploadedName = '';
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = ZenSyncService.snapshotName(new Date(uploadDate));
      root.set('createdAt', JsonNode.number(uploadDate));
      const text = JsonCodec.stringify(root, true, true, true);
      if (await client.createSnapshot(candidate, text)) {
        uploadedName = candidate;
        break;
      }
      uploadDate += 10;
    }
    if (uploadedName.length === 0) {
      throw new WebDavError('无法写入删除快照');
    }
    try {
      await this.publishManifest(client, root, uploadedName, uploadDate, latest.name);
    } catch (error) {
      // The deletion snapshot is already safe; only the pointer failed.
    }
    // Now that the tombstone is durable, the book file can go. The blob is
    // content-addressed, so another live entry may still point at the same
    // path — that one has to keep working, so the file stays until the last
    // reference is gone. A failed delete only wastes space; the book is
    // already removed from every shelf, so it must not fail the deletion.
    const plan = resolveDeletions(files, objectID);
    for (const path of plan.deletedPaths) {
      try {
        await client.deleteObject(path);
      } catch (error) {
        // The book is already gone from every shelf; a leftover file only
        // wastes space.
      }
    }
    config.lastSyncAt = Date.now();
    SettingsStore.shared().saveSync();
    return uploadedName;
  }

  private async downloadMissingBooks(client: WebDavClient, files: JsonNode[],
    result: SyncResult, onProgress: SyncProgress | null): Promise<number> {
    const store = LibraryStore.shared();
    const matched: number[] = [];
    const shelf = store.bySource('jianguoyun');
    for (let i = 0; i < shelf.length; i++) {
      const index = ZenSyncService.matchIndex(shelf[i], files, FileService.size(shelf[i].path));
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
      if (ZenSyncService.int(entry, 'isRemove', 0) !== 0) {
        continue;
      }
      const objectID = ZenSyncService.str(entry, 'objectID', '').trim();
      if (objectID.length === 0 || seen.get(objectID) !== undefined) {
        continue;
      }
      seen.set(objectID, true);
      const fileType = ZenSyncService.str(entry, 'fileType', '').toLowerCase();
      if (supported.indexOf(fileType) < 0) {
        result.transferSkipped += 1;
        continue;
      }
      const displayName = ZenSyncService.str(entry, 'displayName', objectID);
      const expectedSize = ZenSyncService.int(entry, 'fileSize', 0);
      const localPath = ZenSyncService.cachedBookPath(displayName, fileType, objectID, expectedSize);
      const item = new PendingDownload();
      item.index = index;
      item.objectID = objectID;
      item.displayName = displayName;
      item.fileType = fileType;
      item.remotePath = ZenSyncService.webdavPath(entry);
      item.localPath = localPath;
      item.expectedSize = expectedSize;
      item.exists = FileService.exists(localPath) &&
        (expectedSize <= 0 || FileService.size(localPath) === expectedSize);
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
        result.failures.push(item.displayName + '：' + ZenSyncService.errorText(error));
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
      if (store.findByPath(item.localPath) !== null) {
        continue;
      }
      const entry = files[item.index];
      const book = new LibraryBook();
      book.id = LibraryStore.makeId();
      book.title = item.displayName;
      book.author = ZenSyncService.str(entry, 'author', '');
      book.format = BookFormats.fromExtension(item.fileType);
      if (book.format.length === 0) {
        continue;
      }
      book.path = item.localPath;
      book.size = FileService.size(item.localPath);
      book.source = 'jianguoyun';
      book.addedAt = ZenSyncService.int(entry, 'createDate', Date.now());
      const percent = ZenSyncService.zenPercent(entry);
      if (book.format === 'PDF') {
        const readPage = ZenSyncService.int(entry, 'readPage', -1);
        if (readPage >= 0 && percent > 0) {
          book.pageCount = Math.round((readPage + 1) * 100 / percent);
        }
      }
      const remote = ZenSyncService.remotePosition(book, entry, percent);
      book.progress = remote;
      book.textProgress = remote;
      book.zenPercent = percent >= 0 ? Math.min(Math.max(percent / 100, 0), 1) : -1;
      book.locatorText = ZenSyncService.str(entry, 'readText', '');
      book.locatorProgress = book.locatorText.length > 0 ? remote : -1;
      book.progressUpdatedAt = ZenSyncService.int(entry, 'updatedAt', 0);
      store.add(book);
      result.downloadedBooks += 1;
      downloaded += 1;
      if (onProgress !== null && ((i + 1) % 3 === 0 || i + 1 === pending.length)) {
        onProgress('正在建立云端书架…', i + 1, pending.length);
      }
      if ((i + 1) % 3 === 0 && i + 1 < pending.length) {
        await ZenSyncService.tick();
      }
    }
    store.flush();
    return downloaded;
  }

  private async uploadMissingBooks(client: WebDavClient, files: JsonNode[],
    result: SyncResult, pushDate: number,
    onProgress: SyncProgress | null): Promise<number> {
    const store = LibraryStore.shared();
    const candidates: LibraryBook[] = [];
    const shelf = store.bySource('jianguoyun');
    for (let i = 0; i < shelf.length; i++) {
      const book = shelf[i];
      if (!BookFormats.isPhoneSyncable(book.format)) {
        continue;
      }
      if (!FileService.exists(book.path)) {
        continue;
      }
      const size = FileService.size(book.path);
      if (size <= 0) {
        continue;
      }
      if (ZenSyncService.matchIndex(book, files, size) >= 0) {
        continue;
      }
      candidates.push(book);
    }
    if (candidates.length === 0) {
      return 0;
    }
    if (onProgress !== null) {
      onProgress('正在检查云端书籍…', 0, candidates.length);
    }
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
        const digest = FileService.sha256File(book.path);
        if (digest.length !== 64) {
          throw new Error('无法读取书籍内容');
        }
        const item = new PendingUpload(book, FileService.size(book.path));
        item.digest = digest;
        item.remoteName = digest + '.' + book.format.toLowerCase();
        item.objectID = ZenSyncService.uuid();
        prepared.push(item);
      } catch (error) {
        result.failures.push(book.title + '：' + ZenSyncService.errorText(error));
      }
    }
    if (prepared.length === 0) {
      return 0;
    }
    let uploaded = 0;
    const accountKey = await ZenSyncService.accountKeyAsync(
      SettingsStore.shared().sync.server, SettingsStore.shared().sync.username
    );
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
        uploaded += 1;
      } catch (error) {
        result.failures.push(item.book.title + '：' + ZenSyncService.errorText(error));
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
    const progress = book.syncedPosition();
    const payload = ZenSyncService.positionPayload(book, progress);
    const percent = payload !== null ? payload.percent : progress * 100;
    let displayName = book.title;
    if (book.author.length > 0 &&
      ZenSyncService.normalizeName(book.title).indexOf(ZenSyncService.normalizeName(book.author)) < 0) {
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
    entry.set('pinYinName', JsonNode.string(ZenSyncService.normalizeName(displayName)));
    entry.set('progress', JsonNode.string(ZenSyncService.percentString(percent)));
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
    const dataSize = HashService.utf8Length(canonical);
    const dataSha = await HashService.sha256Text(canonical);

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
          const objectID = ZenSyncService.str(node, 'objectID', '');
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
        const path = ZenSyncService.webdavPath(entry);
        const objectID = ZenSyncService.str(entry, 'objectID', '').trim();
        const size = ZenSyncService.int(entry, 'fileSize', 0);
        if (path.length === 0 || objectID.length === 0 || size <= 0) {
          continue;
        }
        const slash = path.lastIndexOf('/');
        const remoteName = slash >= 0 ? path.substring(slash + 1) : path;
        if (remoteName.length === 0) {
          continue;
        }
        let sha = ZenSyncService.webdavSha(entry);
        if (sha.length === 0) {
          const dot = remoteName.lastIndexOf('.');
          sha = (dot > 0 ? remoteName.substring(0, dot) : remoteName).toLowerCase();
        }
        const old = previousBooks.get(objectID);
        let originalName = ZenSyncService.str(old, 'originalName', '').trim();
        if (originalName.length === 0) {
          originalName = ZenSyncService.str(entry, 'originalName', '').trim();
        }
        if (originalName.length === 0) {
          originalName = ZenSyncService.manifestOriginalName(entry, remoteName);
        }
        const book = JsonNode.object();
        book.set('available', JsonNode.bool(true));
        let contentUpdatedAt = ZenSyncService.int(old, 'contentUpdatedAt', 0);
        if (contentUpdatedAt === 0) {
          contentUpdatedAt = ZenSyncService.int(entry, 'contentUpdatedAt', 0);
        }
        if (contentUpdatedAt === 0) {
          contentUpdatedAt = ZenSyncService.int(entry, 'createDate', 0);
        }
        if (contentUpdatedAt === 0) {
          contentUpdatedAt = ZenSyncService.int(entry, 'updatedAt', createdAt);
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
        if (ZenSyncService.str(historyItems[i], 'snapshotRoot', '') === 'snapshots/' + previousSnapshotName) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        const previousTime = ZenSyncService.dateFromSnapshot(previousSnapshotName);
        historyItems.push(ZenSyncService.historyEntry(
          previousSnapshotName, previousTime > 0 ? previousTime : createdAt - 1
        ));
      }
    }
    historyItems.push(ZenSyncService.historyEntry(snapshotName, createdAt));
    historyItems.sort((a: JsonNode, b: JsonNode): number =>
      ZenSyncService.int(a, 'createdAt', 0) - ZenSyncService.int(b, 'createdAt', 0));
    const byRoot: Map<string, JsonNode> = new Map<string, JsonNode>();
    for (let i = 0; i < historyItems.length; i++) {
      byRoot.set(ZenSyncService.str(historyItems[i], 'snapshotRoot', ''), historyItems[i]);
    }
    const deduped: JsonNode[] = [];
    byRoot.forEach((value: JsonNode): void => {
      deduped.push(value);
    });
    deduped.sort((a: JsonNode, b: JsonNode): number =>
      ZenSyncService.int(a, 'createdAt', 0) - ZenSyncService.int(b, 'createdAt', 0));
    const history = JsonNode.array();
    const start = Math.max(0, deduped.length - 20);
    for (let i = start; i < deduped.length; i++) {
      history.arrayValue.push(deduped[i]);
    }

    const manifest = previous !== null ? previous.copy() : JsonNode.object();
    manifest.set('app', JsonNode.string(ZenSyncService.str(manifest, 'app', 'readerZen')));
    manifest.set('books', books);
    if (manifest.get('covers') === null) {
      manifest.set('covers', JsonNode.array());
    }
    manifest.set('createdAt', JsonNode.number(createdAt));
    manifest.set('createdAtText', JsonNode.string(ZenSyncService.dateText(createdAt)));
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

  private static historyEntry(snapshotName: string, createdAt: number): JsonNode {
    return SyncRules.historyEntry(snapshotName, createdAt);
  }

  private static manifestOriginalName(entry: JsonNode, remoteName: string): string {
    return SyncRules.manifestOriginalName(entry, remoteName);
  }

  private static errorText(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }


}
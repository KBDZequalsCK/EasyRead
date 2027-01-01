import { JsonCodec, JsonKind, JsonNode } from '../parser/ZenJson';
import { TextModel } from '../parser/BookTypes';
import { BookFormats, ZenPositionPayload } from './ZenModels';
import { ZenTextLocator } from './ZenTextLocator';

class MatchCandidate {
  index: number = -1;
  score: number = 0;
  removed: boolean = false;
  updatedAt: number = 0;
}

/** The book fields used to match a local record against a cloud entry. */
export class ZenMatchBook {
  title: string = '';
  author: string = '';
  format: string = '';
  objectID: string = '';

  constructor(title: string, author: string, format: string, objectID: string) {
    this.title = title;
    this.author = author;
    this.format = format;
    this.objectID = objectID;
  }
}

/** Everything needed to turn a local reading position into a cloud payload. */
export class ZenPositionRequest {
  format: string = '';
  pageCount: number = 0;
  progress: number = 0;
  locatorText: string = '';
  locatorProgress: number = -1;
  shownPercent: number = -1;

  constructor(format: string, pageCount: number, progress: number, locatorText: string,
    locatorProgress: number, shownPercent: number) {
    this.format = format;
    this.pageCount = pageCount;
    this.progress = progress;
    this.locatorText = locatorText;
    this.locatorProgress = locatorProgress;
    this.shownPercent = shownPercent;
  }
}

/**
 * Pure rules of the ZenReader sync: matching, timestamps, progress payloads and
 * the JSON fields of readerzen.json.
 *
 * Nothing in here touches platform services. Callers supply the two pieces of
 * device state a position conversion needs — page count and text model — so
 * the rules themselves can live in one place for every platform.
 */
export class SyncRules {
  static str(node: JsonNode | null | undefined, key: string, fallback: string): string {
    if (node === null || node === undefined) {
      return fallback;
    }
    const value = node.get(key);
    return value !== null ? value.asString(fallback) : fallback;
  }
  static num(node: JsonNode | null | undefined, key: string, fallback: number): number {
    if (node === null || node === undefined) {
      return fallback;
    }
    const value = node.get(key);
    return value !== null ? value.asNumber(fallback) : fallback;
  }
  static int(node: JsonNode | null | undefined, key: string, fallback: number): number {
    return Math.trunc(SyncRules.num(node, key, fallback));
  }
  static uuid(): string {
    let result = '';
    const template = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
    for (let i = 0; i < template.length; i++) {
      const ch = template.charAt(i);
      if (ch === 'x' || ch === 'y') {
        const random = Math.floor(Math.random() * 16);
        const value = ch === 'x' ? random : ((random & 0x3) | 0x8);
        result += value.toString(16);
      } else {
        result += ch;
      }
    }
    return result;
  }
  static pad(value: number, length: number): string {
    let text = Math.trunc(value).toString();
    while (text.length < length) {
      text = '0' + text;
    }
    return text;
  }
  static snapshotName(date: Date = new Date()): string {
    let hex = Math.floor(Math.random() * 16777216).toString(16);
    while (hex.length < 6) {
      hex = '0' + hex;
    }
    return '' + date.getUTCFullYear() + SyncRules.pad(date.getUTCMonth() + 1, 2) +
      SyncRules.pad(date.getUTCDate(), 2) + '-' +
      SyncRules.pad(date.getUTCHours(), 2) + SyncRules.pad(date.getUTCMinutes(), 2) +
      SyncRules.pad(date.getUTCSeconds(), 2) + '-' + SyncRules.pad(date.getUTCMilliseconds(), 3) +
      '-' + hex;
  }
  static dateFromSnapshot(name: string): number {
    const match = name.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})(?:-[0-9a-fA-F]+)?$/);
    if (match === null) {
      return 0;
    }
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);
    const hour = parseInt(match[4], 10);
    const minute = parseInt(match[5], 10);
    const second = parseInt(match[6], 10);
    const ms = parseInt(match[7], 10);
    if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31 ||
      hour > 23 || minute > 59 || second > 59) {
      return 0;
    }
    const time = Date.UTC(year, month - 1, day, hour, minute, second, ms);
    const d = new Date(time);
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== day || d.getUTCHours() !== hour ||
      d.getUTCMinutes() !== minute || d.getUTCSeconds() !== second ||
      d.getUTCMilliseconds() !== ms || time <= 0) {
      return 0;
    }
    return time;
  }
  static isValidSnapshotName(name: string): boolean {
    return SyncRules.dateFromSnapshot(name) > 0;
  }
  static dateText(timestamp: number): string {
    const date = new Date(timestamp);
    return '' + date.getFullYear() + '.' + SyncRules.pad(date.getMonth() + 1, 2) + '.' +
      SyncRules.pad(date.getDate(), 2) + ' ' + SyncRules.pad(date.getHours(), 2) + ':' +
      SyncRules.pad(date.getMinutes(), 2) + ':' + SyncRules.pad(date.getSeconds(), 2);
  }
  static normalizeName(value: string): string {
    return value
      .split('\u3000').join('')
      .split(' ').join('')
      .split('（').join('(')
      .split('）').join(')')
      .split('：').join(':')
      .toLowerCase();
  }
  static formatFileSize(bytes: number): string {
    if (bytes <= 0) {
      return '';
    }
    const value = bytes;
    if (value >= 1024 * 1024 * 1024) {
      return (value / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    }
    if (value >= 1024 * 1024) {
      return (value / (1024 * 1024)).toFixed(2) + ' MB';
    }
    if (value >= 1024) {
      return (value / 1024).toFixed(2) + ' KB';
    }
    return bytes + ' B';
  }
  static remoteSizeMatches(entry: JsonNode, localBytes: number): boolean {
    return SyncRules.remoteSizeMatchesNode(entry.get('fileSize'), localBytes);
  }
  /** The same size rule, on an already looked up `fileSize` node. */
  static remoteSizeMatchesNode(sizeNode: JsonNode | null, localBytes: number): boolean {
    if (localBytes <= 0) {
      return false;
    }
    if (sizeNode === null) {
      return false;
    }
    if (sizeNode.kind === JsonKind.NUMBER) {
      return Math.trunc(sizeNode.numberValue) === localBytes;
    }
    const text = sizeNode.asString().trim();
    if (text.length === 0) {
      return false;
    }
    const bytes = Number(text);
    if (!isNaN(bytes)) {
      return Math.trunc(bytes) === localBytes;
    }
    return text === SyncRules.formatFileSize(localBytes);
  }
  static nameScore(local: string, remote: string): number {
    const a = SyncRules.normalizeName(local);
    const b = SyncRules.normalizeName(remote);
    if (b.length === 0) {
      return 0;
    }
    if (a === b) {
      return 60;
    }
    if (b.length >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) {
      return 45;
    }
    if (b.length >= 4 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)) {
      return 35;
    }
    return 0;
  }
  static authorMatches(local: string, remote: string): boolean {
    const a = SyncRules.normalizeName(local);
    const b = SyncRules.normalizeName(remote);
    if (a.length === 0 || b.length === 0) {
      return false;
    }
    return a.indexOf(b) >= 0 || b.indexOf(a) >= 0;
  }
  static extraNode(entry: JsonNode): JsonNode | null {
    const raw = entry.get('extraJSON');
    if (raw === null) {
      return null;
    }
    if (raw.kind === JsonKind.STRING) {
      try {
        return JsonCodec.parse(raw.stringValue);
      } catch (error) {
        return null;
      }
    }
    if (raw.kind === JsonKind.OBJECT) {
      return raw;
    }
    return null;
  }
  static webdavPath(entry: JsonNode): string {
    const extra = SyncRules.extraNode(entry);
    if (extra === null) {
      return '';
    }
    const webdav = extra.get('webdav');
    if (webdav === null) {
      return '';
    }
    const pathNode = webdav.get('path');
    if (pathNode === null) {
      return '';
    }
    const path = pathNode.asString().trim();
    if (path.indexOf('objects/') !== 0 || path.indexOf('..') >= 0) {
      return '';
    }
    return path;
  }
  static webdavSha(entry: JsonNode): string {
    const extra = SyncRules.extraNode(entry);
    if (extra === null) {
      return '';
    }
    const webdav = extra.get('webdav');
    if (webdav === null) {
      return '';
    }
    const sha = webdav.get('sha256');
    return sha !== null ? sha.asString().trim().toLowerCase() : '';
  }
  static zenPercent(entry: JsonNode): number {
    const value = entry.get('progress');
    if (value === null) {
      return -1;
    }
    const number = value.asNumber(-1);
    return number >= 0 ? number : -1;
  }
  static percentString(value: number): string {
    const clamped = Math.min(Math.max(value, 0), 100);
    return String(clamped);
  }
  static historyEntry(snapshotName: string, createdAt: number): JsonNode {
    const node = JsonNode.object();
    node.set('createdAt', JsonNode.number(createdAt));
    node.set('createdAtText', JsonNode.string(SyncRules.dateText(createdAt)));
    node.set('manifestPath', JsonNode.string('snapshots/' + snapshotName + '/manifest.json'));
    node.set('snapshotRoot', JsonNode.string('snapshots/' + snapshotName));
    return node;
  }
  static manifestOriginalName(entry: JsonNode, remoteName: string): string {
    const originalName = SyncRules.str(entry, 'originalName', '').trim();
    if (originalName.length > 0) {
      return originalName;
    }
    const display = SyncRules.str(entry, 'displayName', '').trim();
    const type = SyncRules.str(entry, 'fileType', '').toLowerCase();
    if (display.length === 0) {
      return remoteName;
    }
    if (type.length > 0 && !display.toLowerCase().endsWith('.' + type)) {
      return display + '.' + type;
    }
    return display;
  }
  /**
   * Hard-identity match for deletion decisions (PROTOCOL.md 4.3): only an
   * exact `objectID` match counts, never a title or size resemblance.
   */
  static matchByObjectID(objectID: string, files: JsonNode[]): number {
    const id = objectID.trim();
    if (id.length === 0) {
      return -1;
    }
    for (let index = 0; index < files.length; index++) {
      if (SyncRules.str(files[index], 'objectID', '').trim() === id) {
        return index;
      }
    }
    return -1;
  }

  static matchIndex(book: ZenMatchBook, files: JsonNode[], localBytes: number): number {
    const format = book.format.toLowerCase();
    const bookObjectID = book.objectID.trim();
    const candidates: MatchCandidate[] = [];
    for (let index = 0; index < files.length; index++) {
      const entry = files[index];
      const rawFormat = SyncRules.str(entry, 'fileType', '');
      const entryFormat = BookFormats.fromExtension(rawFormat).toLowerCase();
      if (entryFormat !== format) {
        continue;
      }
      const displayName = SyncRules.str(entry, 'displayName', '');
      const score = SyncRules.nameScore(book.title, displayName);
      const sizeMatches = SyncRules.remoteSizeMatches(entry, localBytes);
      // The object ID survives a title/author edit, so it keeps a renamed
      // cloud book matched even when the display name no longer agrees.
      const idMatches = bookObjectID.length > 0 &&
        SyncRules.str(entry, 'objectID', '').trim() === bookObjectID;
      // Size alone is never a reason to pair two entries: two different books
      // of the same format often share a byte count. Size only breaks ties.
      if (score <= 0 && !idMatches) {
        continue;
      }
      let total = 10 + score;
      if (sizeMatches) {
        total += 25;
      }
      if (idMatches) {
        total += 100;
      }
      if (SyncRules.authorMatches(book.author, SyncRules.str(entry, 'author', ''))) {
        total += 8;
      }
      const candidate = new MatchCandidate();
      candidate.index = index;
      candidate.score = total;
      candidate.removed = SyncRules.int(entry, 'isRemove', 0) !== 0;
      candidate.updatedAt = SyncRules.int(entry, 'updatedAt', 0);
      candidates.push(candidate);
    }
    if (candidates.length === 0) {
      return -1;
    }
    let bestScore = 0;
    for (let i = 0; i < candidates.length; i++) {
      if (candidates[i].score > bestScore) {
        bestScore = candidates[i].score;
      }
    }
    if (bestScore < 30) {
      return -1;
    }
    let liveBest: MatchCandidate | null = null;
    let anyBest: MatchCandidate | null = null;
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      if (candidate.score !== bestScore) {
        continue;
      }
      if (anyBest === null || candidate.updatedAt > anyBest.updatedAt) {
        anyBest = candidate;
      }
      if (!candidate.removed) {
        if (liveBest === null || candidate.updatedAt > liveBest.updatedAt) {
          liveBest = candidate;
        }
      }
    }
    if (liveBest !== null) {
      return liveBest.index;
    }
    return anyBest !== null ? anyBest.index : -1;
  }
  static positionPayload(input: ZenPositionRequest, model: TextModel | null): ZenPositionPayload | null {
    if (input.format === 'PDF' || BookFormats.isComic(input.format)) {
      let count = input.pageCount;
      if (count <= 1) {
        count = 0;
      }
      if (count <= 1) {
        return null;
      }
      const page = Math.min(Math.max(Math.round(input.progress * (count - 1)), 0), count - 1);
      const payload = new ZenPositionPayload();
      payload.percent = (page + 1) / count * 100;
      payload.readPage = page;
      payload.readChapter = 0;
      payload.readText = '';
      // A page-based book has no separate display percentage: `percent` is
      // the native one, so the reading end can recover the page from
      // `readPage` and the local page count.
      return payload;
    }
    if (model === null) {
      return null;
    }
    const clamped = Math.min(Math.max(input.progress, 0), 1);
    if (input.locatorText.length > 0 && input.locatorProgress >= 0 &&
      Math.abs(input.locatorProgress - clamped) <= 0.01) {
      const anchored = ZenTextLocator.locateByText(input.locatorText, clamped, model);
      if (anchored !== null) {
        return SyncRules.withShownPercent(input.shownPercent, anchored);
      }
    }
    return SyncRules.withShownPercent(input.shownPercent, ZenTextLocator.locate(clamped, model));
  }
  static remotePosition(format: string, pageCount: number, entry: JsonNode, percent: number, model: TextModel | null): number {
    if (format === 'PDF' || BookFormats.isComic(format)) {
      const page = SyncRules.int(entry, 'readPage', -1);
      if (page >= 0 && pageCount > 1) {
        return Math.min(Math.max(page / (pageCount - 1), 0), 1);
      }
      return percent >= 0 ? Math.min(Math.max(percent / 100, 0), 1) : 0;
    }
    if (percent < 0) {
      return 0;
    }
    if (percent <= 0) {
      return 0;
    }
    if (percent >= 100) {
      return 1;
    }
    if (model !== null) {
      const readText = SyncRules.str(entry, 'readText', '');
      const neighbor = format === 'MOBI' || format === 'AZW' || format === 'AZW3';
      const converted = ZenTextLocator.progressFromPercent(percent, readText, neighbor, model);
      if (converted !== null) {
        return converted;
      }
    }
    return Math.min(Math.max(percent / 100, 0), 1);
  }
  /**
   * Cloud entries that must be downloaded again because a shelf record that
   * matches them has no local file.
   *
   * Such entries are "matched", so the ordinary missing-book pass skips them.
   * Without this pass a shelf record pointing at a deleted or never-downloaded
   * file stays unopenable forever. Only live, non-tombstoned entries in a
   * supported format are returned, and each entry is returned once.
   */
  static missingMirrorPlan(
    shelf: Array<{ path: string; exists: boolean; matchedIndex: number }>,
    files: Array<{ objectID: string; fileType: string; isRemove: number; updatedAt: number }>,
    isTombstoned: (objectID: string, updatedAt: number) => boolean,
    isSupportedFormat: (fileType: string) => boolean
  ): Array<{ entryIndex: number; destinationPath: string; objectID: string; fileType: string }> {
    const result: Array<{ entryIndex: number; destinationPath: string; objectID: string; fileType: string }> = [];
    const seenEntries: Map<number, boolean> = new Map<number, boolean>();
    const seenObjects: Map<string, boolean> = new Map<string, boolean>();
    for (let i = 0; i < shelf.length; i++) {
      const item = shelf[i];
      if (item.exists || item.matchedIndex < 0 || item.matchedIndex >= files.length) {
        continue;
      }
      if (seenEntries.get(item.matchedIndex) !== undefined) {
        continue;
      }
      const entry = files[item.matchedIndex];
      const objectID = entry.objectID;
      if (entry.isRemove !== 0 || objectID.length === 0 ||
          seenObjects.get(objectID) !== undefined ||
          isTombstoned(objectID, entry.updatedAt) || !isSupportedFormat(entry.fileType)) {
        continue;
      }
      seenEntries.set(item.matchedIndex, true);
      seenObjects.set(objectID, true);
      result.push({
        entryIndex: item.matchedIndex,
        destinationPath: item.path,
        objectID: objectID,
        fileType: entry.fileType,
      });
    }
    return result;
  }

  private static withShownPercent(shownPercent: number, payload: ZenPositionPayload | null): ZenPositionPayload | null {
    if (payload !== null && shownPercent >= 0) {
      payload.percent = Math.min(Math.max(shownPercent * 100, 0), 100);
    }
    return payload;
  }

}

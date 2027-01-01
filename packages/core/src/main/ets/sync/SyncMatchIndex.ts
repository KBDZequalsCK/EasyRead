import { JsonNode } from '../parser/ZenJson';
import { BookFormats } from './ZenModels';
import { SyncRules, ZenMatchBook } from './SyncRules';

/**
 * The matching index of one snapshot.
 *
 * `SyncRules.matchIndex` walks every cloud entry for every local book, and it
 * normalizes the same titles again for every pass. A sync matches the same
 * shelf against the same snapshot three or four times (download pairing,
 * progress reconciliation, upload candidates, the vanished-sweep anchor), so
 * the walk and the string work dominate the sync on a large library.
 *
 * This index keeps the expensive part — normalizing the cloud titles once —
 * and narrows the candidates to the entries whose title can possibly match:
 *
 * - an exact table of `objectID` values, for the hard identity match;
 * - buckets of normalized titles, plus n-gram buckets for the "one title is
 *   contained in the other" rule the name score uses.
 *
 * The result of `match` is identical to `SyncRules.matchIndex`, including which
 * candidate wins a tie.
 */

/** The title n-gram sizes the index keeps. */
const GRAM_SIZES: number[] = [1, 2, 3, 4];

class IndexEntry {
  index: number = -1;
  format: string = '';
  normTitle: string = '';
  normAuthor: string = '';
  fileSizeNode: JsonNode | null = null;
  objectID: string = '';
}

class ScoredEntry {
  index: number = -1;
  score: number = 0;
  updatedAt: number = 0;
  removed: boolean = false;
}

function nameScoreOf(normLocal: string, normRemote: string): number {
  if (normRemote.length === 0) {
    return 0;
  }
  if (normLocal === normRemote) {
    return 60;
  }
  if (normRemote.length >= 4 &&
    (normLocal.indexOf(normRemote) === 0 || normRemote.indexOf(normLocal) === 0)) {
    return 45;
  }
  if (normRemote.length >= 4 &&
    (normLocal.indexOf(normRemote) >= 0 || normRemote.indexOf(normLocal) >= 0)) {
    return 35;
  }
  return 0;
}

function authorMatchesOf(normLocal: string, normRemote: string): boolean {
  if (normLocal.length === 0 || normRemote.length === 0) {
    return false;
  }
  return normLocal.indexOf(normRemote) >= 0 || normRemote.indexOf(normLocal) >= 0;
}

export class SyncMatchIndex {
  private files: JsonNode[] = [];
  private entries: IndexEntry[] = [];
  private byObjectID: Map<string, number[]> = new Map<string, number[]>();
  private byTitle: Map<string, number[]> = new Map<string, number[]>();
  private byGram: Map<string, number[]> = new Map<string, number[]>();

  constructor(files: JsonNode[]) {
    this.files = files;
    for (let index = 0; index < files.length; index++) {
      const entry = files[index];
      const record = new IndexEntry();
      record.index = index;
      record.format = BookFormats.fromExtension(SyncRules.str(entry, 'fileType', '')).toLowerCase();
      record.normTitle = SyncRules.normalizeName(SyncRules.str(entry, 'displayName', ''));
      record.normAuthor = SyncRules.normalizeName(SyncRules.str(entry, 'author', ''));
      record.fileSizeNode = entry.get('fileSize');
      record.objectID = SyncRules.str(entry, 'objectID', '').trim();
      this.entries.push(record);

      if (record.objectID.length > 0) {
        const ids = this.byObjectID.get(record.objectID);
        if (ids === undefined) {
          this.byObjectID.set(record.objectID, [index]);
        } else {
          ids.push(index);
        }
      }
      const title = record.normTitle;
      if (title.length > 0) {
        const bucket = this.byTitle.get(title);
        if (bucket === undefined) {
          this.byTitle.set(title, [index]);
        } else {
          bucket.push(index);
        }
        for (let g = 0; g < GRAM_SIZES.length; g++) {
          const size = GRAM_SIZES[g];
          if (title.length < size) {
            continue;
          }
          for (let i = 0; i + size <= title.length; i++) {
            const key = size + ' ' + title.substring(i, i + size);
            const grams = this.byGram.get(key);
            if (grams === undefined) {
              this.byGram.set(key, [index]);
            } else {
              grams.push(index);
            }
          }
        }
      }
    }
  }

  /**
   * The index of the cloud entry this book matches, or -1.
   *
   * Same rules as `SyncRules.matchIndex`: the format has to match, the name
   * score has to be above zero unless the objectID matches exactly, the size
   * only breaks ties, and among equally scored entries the live one with the
   * newest `updatedAt` wins.
   */
  match(book: ZenMatchBook, localBytes: number): number {
    const format = book.format.toLowerCase();
    const bookObjectID = book.objectID.trim();
    const normLocalTitle = SyncRules.normalizeName(book.title);
    const normLocalAuthor = SyncRules.normalizeName(book.author);

    const candidates: Map<number, boolean> = new Map<number, boolean>();
    this.collect(this.byTitle.get(normLocalTitle), candidates);
    this.collect(this.byObjectID.get(bookObjectID), candidates);
    if (normLocalTitle.length > 0) {
      if (normLocalTitle.length >= 4) {
        for (let i = 0; i + 4 <= normLocalTitle.length; i++) {
          this.collect(this.byGram.get('4 ' + normLocalTitle.substring(i, i + 4)), candidates);
        }
      } else {
        this.collect(this.byGram.get(normLocalTitle.length + ' ' + normLocalTitle), candidates);
      }
    }

    const order: number[] = [];
    candidates.forEach((value: boolean, key: number): void => {
      order.push(key);
    });
    order.sort((a: number, b: number): number => a - b);

    const scored: ScoredEntry[] = [];
    let bestScore = 0;
    for (let i = 0; i < order.length; i++) {
      const record = this.entries[order[i]];
      if (record.format !== format) {
        continue;
      }
      const score = nameScoreOf(normLocalTitle, record.normTitle);
      const idMatches = bookObjectID.length > 0 && record.objectID === bookObjectID;
      if (score <= 0 && !idMatches) {
        continue;
      }
      let total = 10 + score;
      if (SyncRules.remoteSizeMatchesNode(record.fileSizeNode, localBytes)) {
        total += 25;
      }
      if (idMatches) {
        total += 100;
      }
      if (authorMatchesOf(normLocalAuthor, record.normAuthor)) {
        total += 8;
      }
      const entry = this.files[record.index];
      const candidate = new ScoredEntry();
      candidate.index = record.index;
      candidate.score = total;
      candidate.updatedAt = SyncRules.int(entry, 'updatedAt', 0);
      candidate.removed = SyncRules.int(entry, 'isRemove', 0) !== 0;
      scored.push(candidate);
      if (total > bestScore) {
        bestScore = total;
      }
    }
    if (scored.length === 0 || bestScore < 30) {
      return -1;
    }

    let liveBest = -1;
    let liveUpdatedAt = 0;
    let anyBest = -1;
    let anyUpdatedAt = 0;
    for (let i = 0; i < scored.length; i++) {
      const candidate = scored[i];
      if (candidate.score !== bestScore) {
        continue;
      }
      if (anyBest < 0 || candidate.updatedAt > anyUpdatedAt) {
        anyBest = candidate.index;
        anyUpdatedAt = candidate.updatedAt;
      }
      if (!candidate.removed && (liveBest < 0 || candidate.updatedAt > liveUpdatedAt)) {
        liveBest = candidate.index;
        liveUpdatedAt = candidate.updatedAt;
      }
    }
    return liveBest >= 0 ? liveBest : anyBest;
  }

  private collect(list: number[] | undefined, into: Map<number, boolean>): void {
    if (list === undefined) {
      return;
    }
    for (let i = 0; i < list.length; i++) {
      into.set(list[i], true);
    }
  }
}

/**
 * Recovery rules for the shelf file.
 *
 * A damaged library.json must never be replaced by an empty shelf: the very
 * next save (an import, a progress tick, a flush) would overwrite the only
 * copy of the user's library. These rules decide which file the shelf is
 * loaded from, whether the damaged file is preserved for forensics, and
 * whether the app may write back before the user really changed something.
 *
 * The rules are pure, so every client shares one implementation instead of
 * writing its own copy that drifts over time.
 */
import { JsonCodec, JsonKind } from '../parser/ZenJson';

/**
 * The result of a recovery decision: which file the shelf is loaded from and
 * what the caller has to do about the damaged primary file.
 */
export class LibraryRecoveryPlan {
  /** Which file the shelf is loaded from. */
  source: string = 'empty';
  /** The raw JSON to parse; empty when there is nothing usable. */
  raw: string = '';
  /** User-facing explanation; empty when nothing went wrong. */
  warning: string = '';
  /** Whether the damaged primary file must be kept aside before writing. */
  preserveCorruptPrimary: boolean = false;
}

/**
 * One file the library can be restored from. The candidates are tried in a
 * fixed order: the primary file first, then the `.bak` copy, then the
 * `.renamebak` file an interrupted atomic write leaves behind.
 */
export class LibraryRecoveryCandidate {
  source: string = 'primary';
  raw: string | null = null;
}

/** The order the recovery candidates are tried in. */
const RECOVERY_ORDER: string[] = ['primary', 'backup', 'renamebak'];

function candidatePriority(source: string): number {
  const index = RECOVERY_ORDER.indexOf(source);
  return index >= 0 ? index : RECOVERY_ORDER.length;
}

/**
 * A shelf file is usable when it parses and carries a books array. A file
 * that parses but has no books array is treated as damaged too: writing it
 * back would silently drop the library.
 */
export function isValidLibraryJson(raw: string | null): boolean {
  if (raw === null || raw.trim().length === 0) {
    return false;
  }
  try {
    const root = JsonCodec.parse(raw);
    if (root.kind !== JsonKind.OBJECT) {
      return false;
    }
    const books = root.get('books');
    return books !== null && books.kind === JsonKind.ARRAY;
  } catch (error) {
    return false;
  }
}

/**
 * Picks the first candidate that holds a usable library.
 *
 * The `.renamebak` file exists because the atomic write falls back to
 * renaming the old file aside before the new one is put in place. A process
 * that dies between the two renames leaves neither the primary file nor the
 * `.bak` copy, so the shelved file is the only remaining copy of that
 * generation and has to be a candidate as well.
 *
 * When every candidate is unusable the plan is `empty`; the caller keeps the
 * damaged primary file and blocks the automatic writes instead of overwriting
 * it with an empty shelf.
 */
export function chooseLibraryRecoveryCandidate(candidates: LibraryRecoveryCandidate[]): LibraryRecoveryPlan {
  const plan = new LibraryRecoveryPlan();
  let primaryRaw: string | null = null;
  for (let i = 0; i < candidates.length; i++) {
    if (candidates[i].source === 'primary') {
      primaryRaw = candidates[i].raw;
    }
  }
  let found: boolean = false;
  let bestPriority: number = RECOVERY_ORDER.length + 1;
  let bestSource: string = '';
  let bestRaw: string = '';
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const raw = candidate.raw;
    if (raw === null || !isValidLibraryJson(raw)) {
      continue;
    }
    const priority = candidatePriority(candidate.source);
    if (priority < bestPriority) {
      found = true;
      bestPriority = priority;
      bestSource = candidate.source;
      bestRaw = raw;
    }
  }
  if (!found) {
    plan.source = 'empty';
    plan.raw = '';
    plan.preserveCorruptPrimary = primaryRaw !== null;
    plan.warning = primaryRaw !== null ? '书库文件损坏，已保留备份' : '';
    return plan;
  }
  plan.source = bestSource;
  plan.raw = bestRaw;
  if (bestSource === 'primary') {
    return plan;
  }
  plan.preserveCorruptPrimary = primaryRaw !== null;
  if (bestSource === 'renamebak') {
    plan.warning = primaryRaw !== null
      ? '书库文件损坏，已从写入中断的备份恢复；原文件已保留备份'
      : '书库主文件缺失，已从写入中断的备份恢复';
  } else {
    plan.warning = primaryRaw !== null
      ? '书库文件损坏，已从备份恢复；原文件已保留备份'
      : '书库主文件缺失，已从备份恢复';
  }
  return plan;
}

/**
 * Picks the source the shelf is loaded from when only the primary file and
 * the rolling backup are known.
 *
 * A valid primary wins. Otherwise the backup is used when it is valid, and
 * the damaged primary is preserved so nothing is lost.
 */
export function chooseLibraryRecovery(primaryRaw: string | null,
  backupRaw: string | null): LibraryRecoveryPlan {
  const primary = new LibraryRecoveryCandidate();
  primary.source = 'primary';
  primary.raw = primaryRaw;
  const backup = new LibraryRecoveryCandidate();
  backup.source = 'backup';
  backup.raw = backupRaw;
  return chooseLibraryRecoveryCandidate([primary, backup]);
}

/**
 * Whether the damaged primary may replace the backup. It may only when the
 * backup is damaged as well, so a known-good backup is never overwritten by
 * a broken file.
 */
export function shouldPreserveCorruptInBak(backupRaw: string | null): boolean {
  return !isValidLibraryJson(backupRaw);
}

/** Name of the forensic copy kept beside a damaged shelf file. */
export function corruptLibraryFileName(libraryPath: string, timestamp: number): string {
  return libraryPath + '.corrupt-' + timestamp;
}

/** Legacy forensic name kept in sync for older tooling. */
export function brokenLibraryFileName(libraryPath: string): string {
  return libraryPath + '.broken';
}

/** Name of the rolling backup of the shelf file. */
export function backupLibraryFileName(libraryPath: string): string {
  return libraryPath + '.bak';
}

/** Name of the file an interrupted atomic write leaves behind. */
export function renameBackupLibraryFileName(libraryPath: string): string {
  return libraryPath + '.renamebak';
}

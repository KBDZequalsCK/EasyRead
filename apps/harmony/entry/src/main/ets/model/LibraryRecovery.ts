import { JsonCodec, JsonKind } from 'easyread_core';

export class LibraryRecoveryPlan {
  source: string = 'empty';
  raw: string = '';
  warning: string = '';
  preserveCorruptPrimary: boolean = false;
}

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

export function chooseLibraryRecovery(primaryRaw: string | null,
  backupRaw: string | null): LibraryRecoveryPlan {
  const plan = new LibraryRecoveryPlan();
  const primaryValid = isValidLibraryJson(primaryRaw);
  const backupValid = isValidLibraryJson(backupRaw);
  if (primaryValid && primaryRaw !== null) {
    plan.source = 'primary';
    plan.raw = primaryRaw;
    return plan;
  }
  plan.preserveCorruptPrimary = primaryRaw !== null;
  if (backupValid && backupRaw !== null) {
    plan.source = 'backup';
    plan.raw = backupRaw;
    plan.warning = primaryRaw !== null
      ? '书库文件损坏，已从备份恢复；原文件已保留备份'
      : '书库主文件缺失，已从备份恢复';
  } else {
    plan.source = 'empty';
    plan.raw = '';
    plan.warning = primaryRaw !== null ? '书库文件损坏，已保留备份' : '';
  }
  return plan;
}

export function shouldPreserveCorruptInBak(backupRaw: string | null): boolean {
  return !isValidLibraryJson(backupRaw);
}

import { JsonCodec, JsonKind, JsonNode } from '../parser/ZenJson';
import { SyncRules } from './SyncRules';
import { isTombstoned, mergeTombstones } from './TombstoneRule';

function textField(entry: JsonNode, key: string): string {
  const value = entry.get(key);
  if (value === null) {
    return '';
  }
  if (value.kind === JsonKind.STRING) {
    return value.stringValue;
  }
  if (value.kind === JsonKind.NUMBER) {
    return String(value.numberValue);
  }
  return '';
}

function objectIdOf(entry: JsonNode): string {
  return textField(entry, 'objectID').trim();
}

function isExplicitlyRemoved(entry: JsonNode): boolean {
  return SyncRules.int(entry, 'isRemove', 0) !== 0;
}

function entryUpdatedAt(entry: JsonNode): number {
  const updatedAt = SyncRules.int(entry, 'updatedAt', 0);
  if (updatedAt > 0) {
    return updatedAt;
  }
  return SyncRules.int(entry, 'progressUpdatedAt', 0);
}

function canonicalOf(entry: JsonNode): string {
  return JsonCodec.canonical(entry);
}

/**
 * The canonical signature of an entry, remembered per entry object.
 *
 * A publish rebases the same entries several times (once per publish attempt,
 * and once more per comparison inside a rebase), and every canonicalization
 * serializes the whole entry. The cache is keyed by the entry object, so it
 * stays correct as long as the entries are not modified while it is alive.
 */
export class CanonicalSignatureCache {
  private signatures: Map<JsonNode, string> = new Map<JsonNode, string>();

  of(entry: JsonNode): string {
    const known = this.signatures.get(entry);
    if (known !== undefined) {
      return known;
    }
    const signature = canonicalOf(entry);
    this.signatures.set(entry, signature);
    return signature;
  }
}

/** Stable identity key aligning one entry across base, desired and latest lists. */
export function entryIdentityKey(entry: JsonNode): string {
  if (entry === null || entry.kind !== JsonKind.OBJECT) {
    return '';
  }
  const objectID = objectIdOf(entry);
  if (objectID.length > 0) {
    return 'id:' + objectID.toLowerCase();
  }
  const path = SyncRules.webdavPath(entry);
  if (path.length > 0) {
    return 'path:' + path;
  }
  const sha = SyncRules.webdavSha(entry);
  if (sha.length > 0) {
    return 'sha:' + sha.toLowerCase() + ':' + textField(entry, 'fileType').toLowerCase();
  }
  const display = SyncRules.normalizeName(textField(entry, 'displayName'));
  if (display.length === 0) {
    return '';
  }
  return 'name:' + display + '|' + textField(entry, 'fileType').toLowerCase() +
    '|' + textField(entry, 'fileSize');
}

class KeyedEntries {
  keys: string[] = [];
  byKey: Map<string, JsonNode> = new Map<string, JsonNode>();
  canonByKey: Map<string, string> = new Map<string, string>();
  keyless: JsonNode[] = [];
  private signatures: CanonicalSignatureCache;

  constructor(signatures: CanonicalSignatureCache) {
    this.signatures = signatures;
  }

  add(entry: JsonNode): void {
    if (entry === null || entry.kind !== JsonKind.OBJECT) {
      return;
    }
    const key = entryIdentityKey(entry);
    if (key.length === 0) {
      this.keyless.push(entry);
      return;
    }
    const existing = this.byKey.get(key);
    if (existing === undefined) {
      this.keys.push(key);
      this.byKey.set(key, entry);
      this.canonByKey.set(key, this.signatures.of(entry));
      return;
    }
    // Duplicate objectIDs inside one list: keep the newer, live-leaning record.
    const existingRemoved = isExplicitlyRemoved(existing);
    const candidateRemoved = isExplicitlyRemoved(entry);
    if ((existingRemoved && !candidateRemoved) ||
      (existingRemoved === candidateRemoved && entryUpdatedAt(entry) >= entryUpdatedAt(existing))) {
      this.byKey.set(key, entry);
      this.canonByKey.set(key, this.signatures.of(entry));
    }
  }

  get(key: string): JsonNode | null {
    const value = this.byKey.get(key);
    return value !== undefined ? value : null;
  }

  canonical(key: string): string {
    const value = this.canonByKey.get(key);
    return value !== undefined ? value : '';
  }
}

function tombstonesArray(root: JsonNode | null): JsonNode[] {
  if (root === null || root.kind !== JsonKind.OBJECT) {
    return [];
  }
  const node = root.get('tombstones');
  if (node === null || node.kind !== JsonKind.ARRAY) {
    return [];
  }
  const list: JsonNode[] = [];
  for (let i = 0; i < node.arrayValue.length; i++) {
    list.push(node.arrayValue[i]);
  }
  return list;
}

export function snapshotTombstoneList(root: JsonNode | null): JsonNode[] {
  return tombstonesArray(root);
}

/**
 * Unions tombstone lists with mergeTombstones rules. Identical non-file records
 * are deduplicated by content inside mergeTombstones, so rebasing [base, local,
 * remote] on every attempt does not multiply them.
 */
export function mergeSnapshotTombstones(baseList: JsonNode[], localList: JsonNode[],
  remoteList: JsonNode[]): JsonNode[] {
  return mergeTombstones([baseList, localList, remoteList]);
}

function isTombstonedLive(entry: JsonNode, tombstoneIds: Map<string, number> | null): boolean {
  if (tombstoneIds === null || isExplicitlyRemoved(entry)) {
    return false;
  }
  return isTombstoned(tombstoneIds, objectIdOf(entry), entryUpdatedAt(entry));
}

/**
 * Three-way merge of snapshot `files`.
 *
 * - Remote-only entries survive; local-unchanged entries take the remote version.
 * - Locally changed entries win unless deletion says otherwise: an explicit
 *   `isRemove` on either side, or a `tombstones` record killing the candidate,
 *   cannot be outvoted by a progress edit.
 * - Absence from `files` alone is not a deletion; deletions travel via
 *   `isRemove` and `tombstones`.
 */
export function rebaseFiles(baseFiles: JsonNode[], desiredFiles: JsonNode[], latestFiles: JsonNode[],
  tombstoneIds: Map<string, number> | null = null,
  canonicalCache: CanonicalSignatureCache | null = null): JsonNode[] {
  const canonical = canonicalCache !== null ? canonicalCache : new CanonicalSignatureCache();
  const base = new KeyedEntries(canonical);
  const desired = new KeyedEntries(canonical);
  const latest = new KeyedEntries(canonical);
  for (let i = 0; i < baseFiles.length; i++) {
    base.add(baseFiles[i]);
  }
  for (let i = 0; i < desiredFiles.length; i++) {
    desired.add(desiredFiles[i]);
  }
  for (let i = 0; i < latestFiles.length; i++) {
    latest.add(latestFiles[i]);
  }

  const orderedKeys: string[] = [];
  const seenKey: Map<string, boolean> = new Map<string, boolean>();
  const collectKeys = (keys: string[]): void => {
    for (let i = 0; i < keys.length; i++) {
      if (seenKey.get(keys[i]) === undefined) {
        seenKey.set(keys[i], true);
        orderedKeys.push(keys[i]);
      }
    }
  };
  collectKeys(base.keys);
  collectKeys(desired.keys);
  collectKeys(latest.keys);

  const merged: JsonNode[] = [];
  const mergedKeys: Map<string, boolean> = new Map<string, boolean>();
  const seenCanonical: Map<string, boolean> = new Map<string, boolean>();
  const emit = (node: JsonNode | null, key: string): void => {
    if (node === null || node.kind !== JsonKind.OBJECT) {
      return;
    }
    if (!isExplicitlyRemoved(node) && tombstoneIds !== null &&
      isTombstoned(tombstoneIds, objectIdOf(node), entryUpdatedAt(node))) {
      return;
    }
    const signature = canonical.of(node);
    if (seenCanonical.get(signature) !== undefined) {
      return;
    }
    seenCanonical.set(signature, true);
    if (key.length > 0) {
      mergedKeys.set(key, true);
    }
    merged.push(node.copy());
  };

  for (let i = 0; i < orderedKeys.length; i++) {
    const key = orderedKeys[i];
    const before = base.get(key);
    const wanted = desired.get(key);
    const current = latest.get(key);
    let chosen: JsonNode | null = null;

    if (wanted !== null && current !== null) {
      const wantedRemoved = isExplicitlyRemoved(wanted);
      const currentRemoved = isExplicitlyRemoved(current);
      if (wantedRemoved !== currentRemoved) {
        // Deletion beats a live-looking edit from the other device.
        chosen = wantedRemoved ? wanted : current;
      } else {
        const wantedDead = isTombstonedLive(wanted, tombstoneIds);
        const currentDead = isTombstonedLive(current, tombstoneIds);
        const localChanged = before === null || base.canonical(key) !== canonical.of(wanted);
        const remoteChanged = before === null || base.canonical(key) !== canonical.of(current);
        if (wantedDead && !currentDead) {
          chosen = current;
        } else if (!localChanged) {
          chosen = current;
        } else if (!remoteChanged) {
          chosen = wanted;
        } else {
          const localAt = entryUpdatedAt(wanted);
          const remoteAt = entryUpdatedAt(current);
          chosen = remoteAt > localAt ? current : wanted;
        }
      }
    } else if (wanted !== null) {
      if (current !== null) {
        chosen = current;
      } else if (before === null) {
        // Brand-new local upload that the remote has not seen yet.
        chosen = wanted;
      } else if (base.canonical(key) !== canonical.of(wanted)) {
        chosen = wanted;
      } else {
        // Unchanged locally and already absent from remote `files`.
        chosen = null;
      }
    } else {
      // Local desired does not contain this key: keep remote's entry when present.
      chosen = current;
    }

    emit(chosen, key);
  }

  // Explicit `isRemove` entries known in base stay visible for their retention window.
  for (let i = 0; i < baseFiles.length; i++) {
    const entry = baseFiles[i];
    if (entry === null || entry.kind !== JsonKind.OBJECT || !isExplicitlyRemoved(entry)) {
      continue;
    }
    const key = entryIdentityKey(entry);
    if (key.length > 0 && mergedKeys.get(key) !== undefined) {
      continue;
    }
    if (key.length > 0) {
      mergedKeys.set(key, true);
    }
    merged.push(entry.copy());
  }

  // Preserve legacy entries without a stable identity.
  const keylessSources: JsonNode[][] = [desired.keyless, latest.keyless];
  for (let s = 0; s < keylessSources.length; s++) {
    const source = keylessSources[s];
    for (let i = 0; i < source.length; i++) {
      const entry = source[i];
      if (!isExplicitlyRemoved(entry) && tombstoneIds !== null &&
        isTombstoned(tombstoneIds, objectIdOf(entry), entryUpdatedAt(entry))) {
        continue;
      }
      const signature = canonical.of(entry);
      if (seenCanonical.get(signature) === undefined) {
        seenCanonical.set(signature, true);
        merged.push(entry.copy());
      }
    }
  }

  return merged;
}

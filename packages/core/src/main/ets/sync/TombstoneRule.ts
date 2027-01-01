import { JsonCodec, JsonKind, JsonNode } from '../parser/ZenJson';

/**
 * Rules for the `tombstones` array of a snapshot (PROTOCOL.md §2.3 and §4.3).
 *
 * The array is the deletion record that survives after a `files` entry has been
 * purged past its retention window. Pinned by
 * packages/spec/fixtures/tombstone-semantics.json on every platform.
 */

function isObject(entry: JsonNode | null | undefined): boolean {
  return entry !== null && entry !== undefined && entry.kind === JsonKind.OBJECT;
}

function strField(node: JsonNode, key: string, fallback: string): string {
  const value = node.get(key);
  return value !== null ? value.asString(fallback) : fallback;
}

function intField(node: JsonNode, key: string, fallback: number): number {
  const value = node.get(key);
  return value !== null ? Math.trunc(value.asNumber(fallback)) : fallback;
}

function entityName(entry: JsonNode): string {
  return strField(entry, 'entity', 'file').trim().toLowerCase();
}

function preferDeletedAt(previous: number | undefined, candidate: number): boolean {
  if (previous === undefined) {
    return true;
  }
  return candidate > 0 && (previous <= 0 || candidate < previous);
}

/** objectID → deletedAt for every well-formed `file` tombstone. */
export function collectTombstones(tombstones: JsonNode[]): Map<string, number> {
  const result: Map<string, number> = new Map<string, number>();
  for (let i = 0; i < tombstones.length; i++) {
    const entry = tombstones[i];
    if (!isObject(entry) || entityName(entry) !== 'file') {
      continue;
    }
    const objectID = strField(entry, 'objectID', '').trim();
    if (objectID.length === 0) {
      continue;
    }
    const deletedAt = intField(entry, 'deletedAt', 0);
    if (preferDeletedAt(result.get(objectID), deletedAt)) {
      result.set(objectID, deletedAt);
    }
  }
  return result;
}

export function collectTombstonesFromRoot(root: JsonNode): Map<string, number> {
  const node = root.get('tombstones');
  const list = node !== null && node.kind === JsonKind.ARRAY ? node.arrayValue : [];
  return collectTombstones(list);
}

export function isTombstoned(ids: Map<string, number>, objectID: string, entryUpdatedAt: number): boolean {
  const key = objectID.trim();
  if (key.length === 0) {
    return false;
  }
  const deletedAt = ids.get(key);
  if (deletedAt === undefined) {
    return false;
  }
  return deletedAt <= 0 || Math.trunc(entryUpdatedAt) <= deletedAt;
}

/**
 * A stable key for a record, with object keys sorted, so that two records that
 * carry the same content produce the same key.
 */
function canonicalKey(entry: JsonNode): string | null {
  try {
    return JsonCodec.canonical(entry);
  } catch (error) {
    return null;
  }
}

/**
 * Union tombstone lists so a merge never drops a tombstone. File records are
 * deduplicated by objectID in first-seen order; non-file records are preserved
 * verbatim after them, deduplicated by content so that merging the same list
 * again does not multiply them.
 */
export function mergeTombstones(lists: JsonNode[][]): JsonNode[] {
  const order: string[] = [];
  const chosen: Map<string, number> = new Map<string, number>();
  const passthrough: JsonNode[] = [];
  const passthroughSeen: Map<string, boolean> = new Map<string, boolean>();
  for (let i = 0; i < lists.length; i++) {
    const list = lists[i];
    for (let j = 0; j < list.length; j++) {
      const entry = list[j];
      if (!isObject(entry)) {
        continue;
      }
      if (entityName(entry) !== 'file') {
        const key = canonicalKey(entry);
        if (key === null) {
          // A record the canonical encoder cannot handle is kept as it is,
          // because dropping it would lose another device's tombstone.
          passthrough.push(entry);
          continue;
        }
        if (passthroughSeen.get(key) === undefined) {
          passthroughSeen.set(key, true);
          passthrough.push(entry);
        }
        continue;
      }
      const objectID = strField(entry, 'objectID', '').trim();
      if (objectID.length === 0) {
        continue;
      }
      const deletedAt = intField(entry, 'deletedAt', 0);
      if (!chosen.has(objectID)) {
        chosen.set(objectID, deletedAt);
        order.push(objectID);
      } else if (preferDeletedAt(chosen.get(objectID), deletedAt)) {
        chosen.set(objectID, deletedAt);
      }
    }
  }
  const merged: JsonNode[] = [];
  for (let i = 0; i < order.length; i++) {
    const objectID = order[i];
    const node = JsonNode.object();
    node.set('entity', JsonNode.string('file'));
    node.set('objectID', JsonNode.string(objectID));
    node.set('deletedAt', JsonNode.number(chosen.get(objectID) ?? 0));
    merged.push(node);
  }
  for (let i = 0; i < passthrough.length; i++) {
    merged.push(passthrough[i]);
  }
  return merged;
}

/** Return a new list with one tombstone appended, unless the objectID is already recorded. */
export function appendTombstone(list: JsonNode[], objectID: string, deletedAt: number): JsonNode[] {
  const result = list.slice();
  const id = objectID.trim();
  if (id.length === 0) {
    return result;
  }
  for (let i = 0; i < result.length; i++) {
    const entry = result[i];
    if (!isObject(entry)) {
      continue;
    }
    if (entityName(entry) === 'file' && strField(entry, 'objectID', '').trim() === id) {
      return result;
    }
  }
  const node = JsonNode.object();
  node.set('entity', JsonNode.string('file'));
  node.set('objectID', JsonNode.string(id));
  node.set('deletedAt', JsonNode.number(Math.trunc(deletedAt)));
  result.push(node);
  return result;
}

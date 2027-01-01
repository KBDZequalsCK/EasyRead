// GENERATED from packages/spec/tombstone-rule.mjs by tools/sync-shared-rules.mjs -- do not edit
'use strict';

/**
 * Reference implementation of the `tombstones` array rules in PROTOCOL.md §2.3
 * and §4.3. Plain JavaScript, independent of every client, so all clients can be
 * checked against fixtures/tombstone-semantics.json.
 */

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function strField(obj, key, fallback) {
  return isRecord(obj) && typeof obj[key] === 'string' ? obj[key] : fallback;
}

function intField(obj, key, fallback) {
  if (!isRecord(obj)) return fallback;
  const value = obj[key];
  if (typeof value === 'number') return Math.trunc(value);
  if (typeof value === 'string') {
    const parsed = Number(value.trim());
    return Number.isNaN(parsed) ? fallback : Math.trunc(parsed);
  }
  return fallback;
}

function entityName(entry) {
  return strField(entry, 'entity', 'file').trim().toLowerCase();
}

/** Prefer a positive deletedAt over a non-positive one, then keep the earliest. */
function preferDeletedAt(previous, candidate) {
  if (previous === undefined) return true;
  return candidate > 0 && (previous <= 0 || candidate < previous);
}

/** objectID → deletedAt dictionary for all well-formed file tombstones. */
function collectTombstones(tombstones) {
  const result = Object.create(null);
  for (const entry of Array.isArray(tombstones) ? tombstones : []) {
    if (!isRecord(entry) || entityName(entry) !== 'file') continue;
    const objectID = strField(entry, 'objectID', '').trim();
    if (!objectID) continue;
    const deletedAt = intField(entry, 'deletedAt', 0);
    if (preferDeletedAt(result[objectID], deletedAt)) {
      result[objectID] = deletedAt;
    }
  }
  return result;
}

function isTombstoned(ids, objectID, entryUpdatedAt) {
  const key = typeof objectID === 'string' ? objectID.trim() : '';
  if (!key || !ids || !Object.prototype.hasOwnProperty.call(ids, key)) return false;
  const deletedAt = ids[key];
  const updatedAt = Number.isFinite(entryUpdatedAt) ? Math.trunc(entryUpdatedAt) : 0;
  return deletedAt <= 0 || updatedAt <= deletedAt;
}

/**
 * A stable key for a record, with object keys sorted, so that two records that
 * carry the same content produce the same key.
 */
function canonicalKey(value) {
  if (value === null || typeof value !== 'object') {
    const encoded = JSON.stringify(value);
    return encoded === undefined ? 'null' : encoded;
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalKey).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  return '{' + keys.map((key) => JSON.stringify(key) + ':' + canonicalKey(value[key])).join(',') + '}';
}

/**
 * Union tombstone lists so an ETag rebase or merge never drops a tombstone.
 * File records are normalised and deduplicated by objectID in first-seen order;
 * non-file records are preserved verbatim after them, deduplicated by content
 * so that merging the same list again does not multiply them.
 */
function mergeTombstones(lists) {
  const order = [];
  const chosen = new Map();
  const passthrough = [];
  const passthroughSeen = new Set();
  for (const list of Array.isArray(lists) ? lists : []) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!isRecord(entry)) continue;
      if (entityName(entry) !== 'file') {
        const key = canonicalKey(entry);
        if (!passthroughSeen.has(key)) {
          passthroughSeen.add(key);
          passthrough.push(entry);
        }
        continue;
      }
      const objectID = strField(entry, 'objectID', '').trim();
      if (!objectID) continue;
      const deletedAt = intField(entry, 'deletedAt', 0);
      if (!chosen.has(objectID)) {
        chosen.set(objectID, deletedAt);
        order.push(objectID);
      } else if (preferDeletedAt(chosen.get(objectID), deletedAt)) {
        chosen.set(objectID, deletedAt);
      }
    }
  }
  const merged = order.map((objectID) => ({
    entity: 'file',
    objectID,
    deletedAt: chosen.get(objectID),
  }));
  return merged.concat(passthrough);
}

/** Return a new list with one tombstone appended, unless the objectID is already recorded. */
function appendTombstone(list, objectID, deletedAt) {
  const result = (Array.isArray(list) ? list : []).slice();
  const id = typeof objectID === 'string' ? objectID.trim() : '';
  if (!id) return result;
  for (const entry of result) {
    if (!isRecord(entry)) continue;
    if (entityName(entry) === 'file' && strField(entry, 'objectID', '').trim() === id) {
      return result;
    }
  }
  result.push({
    entity: 'file',
    objectID: id,
    deletedAt: Number.isFinite(deletedAt) ? Math.trunc(deletedAt) : 0,
  });
  return result;
}

function evaluateTombstoneCase(testCase) {
  const input = testCase.input || {};
  switch (testCase.op) {
    case 'map': {
      const map = collectTombstones(input.tombstones);
      return { map: Object.assign({}, map) };
    }
    case 'isTombstoned':
      return {
        value: isTombstoned(
          collectTombstones(input.tombstones),
          input.objectID,
          input.entryUpdatedAt
        ),
      };
    case 'merge':
      return { tombstones: mergeTombstones(input.lists) };
    case 'append':
      return {
        tombstones: appendTombstone(input.tombstones, input.objectID, input.deletedAt),
      };
    default:
      throw new Error(`unknown tombstone vector op: ${testCase.op}`);
  }
}

module.exports = {
  appendTombstone,
  collectTombstones,
  evaluateTombstoneCase,
  isTombstoned,
  mergeTombstones,
};

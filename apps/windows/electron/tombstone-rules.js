'use strict';

/**
 * Rules for the `tombstones` array of a snapshot (packages/spec/PROTOCOL.md §2.3
 * and §4.3). Pure functions over plain snapshot objects; pinned by
 * fixtures/tombstone-semantics.json on every platform.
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

function preferDeletedAt(previous, candidate) {
  if (previous === undefined) return true;
  return candidate > 0 && (previous <= 0 || candidate < previous);
}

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

function mergeTombstones(lists) {
  const order = [];
  const chosen = new Map();
  const passthrough = [];
  for (const list of Array.isArray(lists) ? lists : []) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!isRecord(entry)) continue;
      if (entityName(entry) !== 'file') {
        passthrough.push(entry);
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

module.exports = {
  collectTombstones,
  isTombstoned,
  mergeTombstones,
  appendTombstone,
};

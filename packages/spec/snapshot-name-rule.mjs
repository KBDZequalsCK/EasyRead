/**
 * Reference rules for snapshot directory names (PROTOCOL.md §1).
 *
 * Canonical new names are UTC `yyyyMMdd-HHmmss-SSS-<6 lowercase hex>`; legacy
 * `yyyyMMdd-HHmmss-SSS` names (and any short hex suffix) remain readable. All
 * calendar components must round-trip in UTC and the timestamp must be > 0.
 */

export const SNAPSHOT_NAME_PATTERN = /^\d{8}-\d{6}-\d{3}(?:-[0-9a-fA-F]+)?$/;

export function parseSnapshotTimestampMs(name) {
  const match = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})(?:-[0-9a-fA-F]+)?$/.exec(
    String(name === null || name === undefined ? '' : name)
  );
  if (match === null) return null;
  const [year, month, day, hour, minute, second, ms] = match.slice(1).map(Number);
  if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31 ||
    hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const time = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const d = new Date(time);
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day ||
    d.getUTCHours() !== hour ||
    d.getUTCMinutes() !== minute ||
    d.getUTCSeconds() !== second ||
    d.getUTCMilliseconds() !== ms ||
    time <= 0
  ) {
    return null;
  }
  return time;
}

export function isValidSnapshotName(name) {
  return SNAPSHOT_NAME_PATTERN.test(String(name === null || name === undefined ? '' : name)) &&
    parseSnapshotTimestampMs(name) !== null;
}

export function formatSnapshotStamp(date, hexSuffix) {
  if (!/^[0-9a-f]{6}$/.test(hexSuffix)) {
    throw new Error('hexSuffix must be 6 lowercase hex characters');
  }
  const pad = (value, width) => String(value).padStart(width, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}-` +
    `${pad(date.getUTCHours(), 2)}${pad(date.getUTCMinutes(), 2)}${pad(date.getUTCSeconds(), 2)}-` +
    `${pad(date.getUTCMilliseconds(), 3)}-${hexSuffix}`
  );
}

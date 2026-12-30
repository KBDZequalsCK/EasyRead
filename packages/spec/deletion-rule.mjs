/**
 * The reference implementation of the deletion rule.
 *
 * This is one more implementation of the rule, written independently of the
 * clients, so that the shared vectors are checked against something other
 * than the code they were derived from. See PROTOCOL.md section 4.4.
 */

/**
 * The path of the file a snapshot entry points at, or '' when it does not
 * record one. Only paths below objects/ are considered; anything else is not
 * a blob this client is allowed to delete.
 */
export function objectPath(entry) {
  if (!entry) return '';
  const raw = entry.extraJSON;
  let extra = null;
  if (typeof raw === 'string') {
    try {
      extra = JSON.parse(raw);
    } catch (error) {
      return '';
    }
  } else if (raw && typeof raw === 'object') {
    extra = raw;
  }
  if (!extra || typeof extra !== 'object') return '';
  const webdav = extra.webdav;
  if (!webdav || typeof webdav !== 'object') return '';
  const path = typeof webdav.path === 'string' ? webdav.path.trim() : '';
  if (!path.startsWith('objects/') || path.includes('..')) return '';
  return path;
}

/**
 * The paths that may be deleted when the given objectID is removed.
 *
 * Returns the paths to delete and the paths that have to stay.
 */
export function resolveDeletions(files, deleteObjectID) {
  const deletedPaths = [];
  const keptPaths = [];
  if (!deleteObjectID) return { deletedPaths, keptPaths };
  const seen = new Set();

  for (const entry of Array.isArray(files) ? files : []) {
    if (!entry || String(entry.objectID || '') !== deleteObjectID) continue;
    const path = objectPath(entry);
    if (!path || seen.has(path)) continue;
    seen.add(path);

    // Another live entry may point at the same content-addressed blob.
    const stillReferenced = (Array.isArray(files) ? files : []).some(
      (other) =>
        other &&
        String(other.objectID || '') !== deleteObjectID &&
        Number(other.isRemove || 0) === 0 &&
        objectPath(other) === path
    );
    if (stillReferenced) {
      keptPaths.push(path);
    } else {
      deletedPaths.push(path);
    }
  }
  return { deletedPaths, keptPaths };
}

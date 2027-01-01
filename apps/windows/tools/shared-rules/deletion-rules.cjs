// GENERATED from packages/spec/deletion-rule.mjs by tools/sync-shared-rules.mjs -- do not edit
'use strict';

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
function objectPath(entry) {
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
  if (!isDeletableObjectPath(path)) return '';
  return path;
}

/** A collection name: plain letters, digits, dash and underscore. */
const COLLECTION = /^[A-Za-z0-9_-]+$/;

/**
 * Whether a path names exactly one blob file that this client may delete.
 *
 * A snapshot comes from another device, so its paths are untrusted input. The
 * layout is `objects/<collection>/<file>`, and a DELETE on a collection
 * removes everything below it, so the whitelist only accepts a full path down
 * to a named file. Percent signs are rejected outright: every blob name is a
 * content hash plus a format extension, so an encoded character can only be
 * an attempt to smuggle a traversal past the segment checks.
 */
function isDeletableObjectPath(path) {
  if (typeof path !== 'string' || path.length === 0) return false;
  if (path !== path.trim()) return false;
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  if (path.indexOf('\\') >= 0) return false;
  if (path.indexOf('?') >= 0) return false;
  if (path.indexOf('#') >= 0) return false;
  if (path.indexOf('%') >= 0) return false;
  if (path.endsWith('/')) return false;
  const segments = path.split('/');
  if (segments.length !== 3) return false;
  if (segments[0] !== 'objects') return false;
  if (!COLLECTION.test(segments[1])) return false;
  // A blob name may contain Chinese or other non-ASCII letters. It is still one
  // path segment: no slash, percent sign, query or fragment (checked above), and
  // it cannot be a dot segment because it does not start with a dot.
  const name = segments[2];
  if (name.startsWith('.')) return false;
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return false;
  return true;
}

/**
 * The `extraJSON` object of an entry, parsed, or null when it records none.
 */
function extraOf(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const raw = entry.extraJSON;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  }
  if (raw && typeof raw === 'object') return raw;
  return null;
}

/**
 * The content hash an entry records, lowercased, or '' when it records none.
 *
 * A hash is only usable as a blob name when it is a single path segment
 * without a dot, so a malformed hash never turns into a path.
 */
function objectSha(entry) {
  const extra = extraOf(entry);
  if (!extra) return '';
  const webdav = extra.webdav;
  if (!webdav || typeof webdav !== 'object') return '';
  const raw = webdav.sha256;
  if (typeof raw !== 'string') return '';
  const sha = raw.trim().toLowerCase();
  if (!sha) return '';
  if (sha.indexOf('/') >= 0 || sha.indexOf('\\') >= 0 || sha.indexOf('.') >= 0) return '';
  for (let i = 0; i < sha.length; i++) {
    const code = sha.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return '';
  }
  return sha;
}

/** The lowercased file type of an entry, without a leading dot. */
function fileTypeOf(entry) {
  const raw = entry && typeof entry.fileType === 'string' ? entry.fileType : '';
  const value = raw.trim().toLowerCase();
  return value.startsWith('.') ? value.substring(1) : value;
}

/**
 * The blob path an entry's content hash implies: `objects/books/<sha>.<ext>`.
 *
 * A snapshot entry may record the hash without recording the path, and the
 * file name on the server is derived from exactly that pair.
 */
function objectShaPath(entry) {
  const sha = objectSha(entry);
  if (!sha) return '';
  const fileType = fileTypeOf(entry);
  if (!fileType) return '';
  const path = 'objects/books/' + sha + '.' + fileType;
  return isDeletableObjectPath(path) ? path : '';
}

/** The name of a blob path without its extension: `objects/books/abc.epub` -> `abc`. */
function blobStem(path) {
  const slash = path.lastIndexOf('/');
  const name = slash >= 0 ? path.substring(slash + 1) : path;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.substring(0, dot) : name;
}

/** The extension of a blob path, lowercased: `objects/books/abc.epub` -> `epub`. */
function blobExtension(path) {
  const slash = path.lastIndexOf('/');
  const name = slash >= 0 ? path.substring(slash + 1) : path;
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.substring(dot + 1).toLowerCase() : '';
}

/**
 * The files that live entries still point at.
 *
 * Three sources contribute: the path an entry records, the blob path implied
 * by the entry's content hash and file type, and the `remotePath` of the root
 * manifest's book index. The comparison is case-insensitive, because on a
 * case-insensitive WebDAV server `ABC.epub` and `abc.epub` are one file.
 *
 * `unattributable` is true when a live entry records neither a path nor a
 * hash: such an entry cannot be tied to any file, so a directory scan must
 * not delete anything it might own.
 */
function collectLiveReferences(files, manifestRemotePaths) {
  const paths = new Set();
  const shas = new Map();
  let unattributable = false;
  for (const entry of Array.isArray(files) ? files : []) {
    if (!entry) continue;
    if (Number(entry.isRemove || 0) !== 0) continue;
    const path = objectPath(entry);
    const sha = objectSha(entry);
    if (!path && !sha) {
      unattributable = true;
      continue;
    }
    if (path) paths.add(path.toLowerCase());
    if (sha) {
      const fileType = fileTypeOf(entry);
      const known = shas.has(sha) ? shas.get(sha) : undefined;
      if (known === undefined) {
        shas.set(sha, fileType);
      } else if (known !== fileType) {
        // Two live entries share the hash but disagree about the format, so
        // the extension of the file they own is unknown.
        shas.set(sha, '');
      }
      const derived = objectShaPath(entry);
      if (derived) paths.add(derived.toLowerCase());
    }
  }
  if (Array.isArray(manifestRemotePaths)) {
    for (const raw of manifestRemotePaths) {
      if (typeof raw !== 'string') continue;
      const path = raw.trim();
      if (path) paths.add(path.toLowerCase());
    }
  }
  return { paths, shas, unattributable };
}

/** Whether a live reference still points at the blob a path names. */
function isLivePath(live, path) {
  if (live.paths.has(path.toLowerCase())) return true;
  const fileType = live.shas.has(blobStem(path).toLowerCase())
    ? live.shas.get(blobStem(path).toLowerCase())
    : undefined;
  if (fileType === undefined) return false;
  if (fileType.length === 0) return true;
  return fileType === blobExtension(path);
}

/**
 * The object files that belong only to entries already marked deleted.
 *
 * Deleting a book writes its tombstone snapshot first and the blob DELETE
 * after. When that second step fails, or the failure was silently ignored, the
 * file stays on the server forever: nothing retries it, and once the entry is
 * purged after its retention window the reference is gone for good.
 *
 * Returns only paths that are named by at least one `isRemove != 0` entry and
 * by no live (`isRemove == 0`) entry, and that pass the deletable-path
 * whitelist. A live entry protects a file either by recording its path or by
 * recording the content hash the file name is built from; the comparison
 * ignores letter case. Callers run it after a snapshot has been committed,
 * never before.
 */
function orphanBlobPaths(files) {
  const live = collectLiveReferences(files, null);
  const result = [];
  const seen = new Set();
  for (const entry of Array.isArray(files) ? files : []) {
    if (!entry || Number(entry.isRemove || 0) === 0) continue;
    const path = objectPath(entry);
    if (!path) continue;
    const key = path.toLowerCase();
    if (isLivePath(live, path) || seen.has(key)) continue;
    seen.add(key);
    result.push(path);
  }
  return result;
}

/**
 * Old files sitting directly in `objects/books/` that no live entry references.
 *
 * Beyond entries still marked `isRemove` in the snapshot, files whose entries
 * were already purged leave nothing pointing at them. They can only be found by
 * listing `objects/books/`. A DELETE on an unreferenced file is only safe when
 * the file is old enough that another device cannot have just uploaded it and
 * not yet committed its snapshot, so an age gate and a known server mtime are
 * both required.
 *
 * `entries` are `{ name, modifiedAtMs }` from a server listing. Only files that:
 * - form a whitelisted leaf path `objects/books/<name>`,
 * - are not referenced by any live (`isRemove == 0`) snapshot entry, nor by
 *   the content hash such an entry records, nor by the root manifest's
 *   `books[].remotePath`,
 * - have a known mtime `modifiedAtMs > 0` with `nowMs - modifiedAtMs >= minAgeMs`
 * are returned.
 *
 * When a live entry records neither a path nor a hash, no file can be tied to
 * it, so nothing is deleted at all.
 */
function staleUnreferencedObjectPaths(entries, files, nowMs, minAgeMs, manifestRemotePaths) {
  const result = [];
  const now = Number(nowMs);
  const gate = Number(minAgeMs);
  if (!isFinite(now) || !isFinite(gate) || gate < 0) return result;
  const live = collectLiveReferences(files, manifestRemotePaths === undefined ? null : manifestRemotePaths);
  if (live.unattributable) return result;
  const seen = new Set();
  for (const item of Array.isArray(entries) ? entries : []) {
    if (!item || item.isFolder) continue;
    const name = typeof item.name === 'string' ? item.name : '';
    if (!name || name.indexOf('/') >= 0 || name.indexOf('\\') >= 0) continue;
    const path = 'objects/books/' + name;
    if (!isDeletableObjectPath(path)) continue;
    const key = path.toLowerCase();
    if (isLivePath(live, path) || seen.has(key)) continue;
    const modifiedAt = Number(item.modifiedAtMs);
    if (!isFinite(modifiedAt) || modifiedAt <= 0 || now - modifiedAt < gate) continue;
    seen.add(key);
    result.push(path);
  }
  return result;
}

/**
 * The paths that may be deleted when the given objectID is removed.
 *
 * Returns the paths to delete and the paths that have to stay.
 */
function resolveDeletions(files, deleteObjectID) {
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

module.exports = {
  isDeletableObjectPath,
  objectPath,
  objectSha,
  objectShaPath,
  orphanBlobPaths,
  resolveDeletions,
  staleUnreferencedObjectPaths,
};

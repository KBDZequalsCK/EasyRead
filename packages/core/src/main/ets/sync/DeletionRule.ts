import { JsonCodec, JsonKind, JsonNode } from '../parser/ZenJson';
import { isDeletableObjectPath } from './ObjectPathRule';

/**
 * The rule for which cloud files may be deleted when a book is removed.
 *
 * The blob is content-addressed, so two entries can point at the same file.
 * The file may only go once no live entry needs it any more.
 *
 * The rule itself is defined by packages/spec/fixtures/deletion-semantics.json;
 * every platform implements the same one and is checked against the same
 * vectors.
 */

/**
 * The path of the file a snapshot entry points at, but only when it is one
 * this client may touch: a named blob file below objects/.
 *
 * Unlike the general path reader, this returns '' when the entry records no
 * path. A deletion must never guess where a file is.
 */
export function deletionPath(entry: JsonNode): string {
  const raw = entry.get('extraJSON');
  if (raw === null) {
    return '';
  }
  let extra: JsonNode | null = null;
  if (raw.kind === JsonKind.STRING) {
    try {
      extra = JsonCodec.parse(raw.stringValue);
    } catch (error) {
      return '';
    }
  } else if (raw.kind === JsonKind.OBJECT) {
    extra = raw;
  }
  if (extra === null) {
    return '';
  }
  const webdav = extra.get('webdav');
  if (webdav === null) {
    return '';
  }
  const pathNode = webdav.get('path');
  if (pathNode === null) {
    return '';
  }
  const path = pathNode.asString().trim();
  if (!isDeletableObjectPath(path)) {
    return '';
  }
  return path;
}

/**
 * The `extraJSON` object of an entry, parsed, or null when it records none.
 */
function extraOf(entry: JsonNode): JsonNode | null {
  const raw = entry.get('extraJSON');
  if (raw === null) {
    return null;
  }
  if (raw.kind === JsonKind.STRING) {
    try {
      return JsonCodec.parse(raw.stringValue);
    } catch (error) {
      return null;
    }
  }
  if (raw.kind === JsonKind.OBJECT) {
    return raw;
  }
  return null;
}

/**
 * The content hash an entry records, lowercased, or '' when it records none.
 *
 * A hash is only usable as a blob name when it is a single path segment
 * without a dot, so a malformed hash never turns into a path.
 */
export function deletionSha(entry: JsonNode): string {
  const extra = extraOf(entry);
  if (extra === null) {
    return '';
  }
  const webdav = extra.get('webdav');
  if (webdav === null) {
    return '';
  }
  const shaNode = webdav.get('sha256');
  if (shaNode === null) {
    return '';
  }
  const sha = shaNode.asString('').trim().toLowerCase();
  if (sha.length === 0) {
    return '';
  }
  if (sha.indexOf('/') >= 0 || sha.indexOf('\\') >= 0 || sha.indexOf('.') >= 0) {
    return '';
  }
  for (let i = 0; i < sha.length; i++) {
    const code = sha.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return '';
    }
  }
  return sha;
}

/** The lowercased file type of an entry, without a leading dot. */
function fileTypeOf(entry: JsonNode): string {
  const node = entry.get('fileType');
  if (node === null) {
    return '';
  }
  const value = node.asString('').trim().toLowerCase();
  return value.startsWith('.') ? value.substring(1) : value;
}

/**
 * The blob path an entry's content hash implies: `objects/books/<sha>.<ext>`.
 *
 * A snapshot entry may record the hash without recording the path (the phone
 * app writes the hash only), and the file name on the server is derived from
 * exactly that pair. Returns '' when the pair cannot name a blob.
 */
export function deletionShaPath(entry: JsonNode): string {
  const sha = deletionSha(entry);
  if (sha.length === 0) {
    return '';
  }
  const fileType = fileTypeOf(entry);
  if (fileType.length === 0) {
    return '';
  }
  const path = 'objects/books/' + sha + '.' + fileType;
  return isDeletableObjectPath(path) ? path : '';
}

/** The name of a blob path without its extension: `objects/books/abc.epub` -> `abc`. */
function blobStem(path: string): string {
  const slash = path.lastIndexOf('/');
  const name = slash >= 0 ? path.substring(slash + 1) : path;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.substring(0, dot) : name;
}

/** The extension of a blob path, lowercased: `objects/books/abc.epub` -> `epub`. */
function blobExtension(path: string): string {
  const slash = path.lastIndexOf('/');
  const name = slash >= 0 ? path.substring(slash + 1) : path;
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.substring(dot + 1).toLowerCase() : '';
}

/**
 * The files that live entries still point at.
 *
 * Three sources contribute, and a file is protected when any of them names it:
 *
 * - the path an entry records (`extraJSON.webdav.path`);
 * - the blob path implied by the entry's content hash and file type
 *   (`objects/books/<sha256>.<ext>`), because the phone app records the hash
 *   without the path;
 * - the `remotePath` of the root manifest's book index, which is what the
 *   server itself considers the current location of a book.
 *
 * The comparison is case-insensitive: on a case-insensitive WebDAV server
 * `ABC.epub` and `abc.epub` are the same file.
 *
 * `unattributable` is true when a live entry records neither a path nor a
 * hash. Such an entry cannot be tied to any file, so a directory scan must
 * not delete anything it might own.
 */
interface LiveBlobReferences {
  paths: Map<string, boolean>;
  shas: Map<string, string>;
  unattributable: boolean;
}

function collectLiveReferences(files: JsonNode[], manifestRemotePaths: string[] | null): LiveBlobReferences {
  const paths: Map<string, boolean> = new Map<string, boolean>();
  const shas: Map<string, string> = new Map<string, string>();
  let unattributable = false;
  for (let i = 0; i < files.length; i++) {
    if (isRemoved(files[i])) {
      continue;
    }
    const path = deletionPath(files[i]);
    const sha = deletionSha(files[i]);
    if (path.length === 0 && sha.length === 0) {
      unattributable = true;
      continue;
    }
    if (path.length > 0) {
      paths.set(path.toLowerCase(), true);
    }
    if (sha.length > 0) {
      const fileType = fileTypeOf(files[i]);
      const known = shas.get(sha);
      if (known === undefined) {
        shas.set(sha, fileType);
      } else if (known !== fileType) {
        // Two live entries share the hash but disagree about the format, so
        // the extension of the file they own is unknown.
        shas.set(sha, '');
      }
      const derived = deletionShaPath(files[i]);
      if (derived.length > 0) {
        paths.set(derived.toLowerCase(), true);
      }
    }
  }
  if (manifestRemotePaths !== null) {
    for (let i = 0; i < manifestRemotePaths.length; i++) {
      const path = manifestRemotePaths[i].trim();
      if (path.length > 0) {
        paths.set(path.toLowerCase(), true);
      }
    }
  }
  return { paths: paths, shas: shas, unattributable: unattributable };
}

/** Whether a live reference still points at the blob a path names. */
function isLivePath(live: LiveBlobReferences, path: string): boolean {
  if (live.paths.get(path.toLowerCase()) !== undefined) {
    return true;
  }
  const fileType = live.shas.get(blobStem(path).toLowerCase());
  if (fileType === undefined) {
    return false;
  }
  if (fileType.length === 0) {
    return true;
  }
  return fileType === blobExtension(path);
}

function objectIDOf(entry: JsonNode): string {
  const node = entry.get('objectID');
  return node === null ? '' : node.asString('').trim();
}

function isRemoved(entry: JsonNode): boolean {
  const node = entry.get('isRemove');
  if (node === null) {
    return false;
  }
  return node.asNumber(0) !== 0;
}

/** The paths that may be deleted, and the ones that have to stay. */
export function resolveDeletions(files: JsonNode[], deleteObjectID: string): {
  deletedPaths: string[];
  keptPaths: string[];
} {
  const deletedPaths: string[] = [];
  const keptPaths: string[] = [];
  if (deleteObjectID.length === 0) {
    return { deletedPaths: deletedPaths, keptPaths: keptPaths };
  }
  const seen: string[] = [];
  for (let i = 0; i < files.length; i++) {
    if (objectIDOf(files[i]) !== deleteObjectID) {
      continue;
    }
    const path = deletionPath(files[i]);
    if (path.length === 0 || seen.indexOf(path) >= 0) {
      continue;
    }
    seen.push(path);
    let stillReferenced = false;
    for (let j = 0; j < files.length; j++) {
      if (objectIDOf(files[j]) === deleteObjectID) {
        continue;
      }
      if (isRemoved(files[j])) {
        continue;
      }
      if (deletionPath(files[j]) === path) {
        stillReferenced = true;
        break;
      }
    }
    if (stillReferenced) {
      keptPaths.push(path);
    } else {
      deletedPaths.push(path);
    }
  }
  return { deletedPaths: deletedPaths, keptPaths: keptPaths };
}

/**
 * The object files that belong only to entries already marked deleted.
 *
 * Deleting a book writes its tombstone snapshot first and the blob DELETE
 * after. When that second step fails or is ignored, the file stays on the
 * server, and once the entry is purged no reference to it remains.
 *
 * Returns only paths named by at least one `isRemove != 0` entry and by no live
 * entry, and only paths that pass the deletable-path whitelist. A live entry
 * protects a file either by recording its path or by recording the content
 * hash the file name is built from; the comparison ignores letter case.
 */
export function orphanBlobPaths(files: JsonNode[]): string[] {
  const live = collectLiveReferences(files, null);
  const result: string[] = [];
  const seen: Map<string, boolean> = new Map<string, boolean>();
  for (let i = 0; i < files.length; i++) {
    if (!isRemoved(files[i])) {
      continue;
    }
    const path = deletionPath(files[i]);
    if (path.length === 0) {
      continue;
    }
    const key = path.toLowerCase();
    if (isLivePath(live, path) || seen.get(key) !== undefined) {
      continue;
    }
    seen.set(key, true);
    result.push(path);
  }
  return result;
}

export interface AgedObjectFileInfo {
  name: string;
  modifiedAtMs: number;
  isFolder?: boolean;
}

/**
 * Old files sitting in `objects/books/` that no live entry references, gated by
 * an age check against their server modification time so uploads in flight are
 * never touched. Returns only whitelisted leaf file paths.
 *
 * A file counts as referenced when any live entry names it, when a live entry
 * records the content hash the file name is built from, or when the root
 * manifest's book index still lists it under `books[].remotePath`. The
 * comparison ignores letter case.
 *
 * When a live entry records neither a path nor a hash there is no way to tell
 * which file it owns, so nothing is deleted at all: a directory scan may only
 * remove files whose owner is known to be gone.
 */
export function staleUnreferencedObjectPaths(
  entries: AgedObjectFileInfo[],
  files: JsonNode[],
  nowMs: number,
  minAgeMs: number,
  manifestRemotePaths: string[] | null = null
): string[] {
  const result: string[] = [];
  if (!isFinite(nowMs) || !isFinite(minAgeMs) || minAgeMs < 0) {
    return result;
  }
  const live = collectLiveReferences(files, manifestRemotePaths);
  if (live.unattributable) {
    return result;
  }
  const seen: Map<string, boolean> = new Map<string, boolean>();
  for (let i = 0; i < entries.length; i++) {
    const item = entries[i];
    if (item.isFolder === true) {
      continue;
    }
    const name = item.name;
    if (name.length === 0 || name.indexOf('/') >= 0 || name.indexOf('\\') >= 0) {
      continue;
    }
    const path = 'objects/books/' + name;
    if (!isDeletableObjectPath(path)) {
      continue;
    }
    const key = path.toLowerCase();
    if (isLivePath(live, path) || seen.get(key) !== undefined) {
      continue;
    }
    const modifiedAt = item.modifiedAtMs;
    if (!isFinite(modifiedAt) || modifiedAt <= 0 || nowMs - modifiedAt < minAgeMs) {
      continue;
    }
    seen.set(key, true);
    result.push(path);
  }
  return result;
}


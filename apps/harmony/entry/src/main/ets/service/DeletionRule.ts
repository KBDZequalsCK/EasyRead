import { JsonCodec, JsonKind, JsonNode } from '../parser/ZenJson.ts';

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
 * this client may touch: below objects/, and without a ".." segment.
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
  if (path.indexOf('objects/') !== 0 || path.indexOf('..') >= 0) {
    return '';
  }
  return path;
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

/**
 * The whitelist for paths this client is allowed to delete from the cloud.
 *
 * A snapshot comes from another device, so the paths it records are untrusted
 * input. The layout is `objects/<collection>/<file>`, and a DELETE on a
 * collection removes everything below it, so the whitelist only accepts a full
 * path down to a named file.
 *
 * The rule is defined by packages/spec/deletion-rule.mjs; every platform
 * implements the same one and is checked against the same vectors.
 */

/** A collection name: plain letters, digits, dash and underscore. */
const COLLECTION_NAME = /^[A-Za-z0-9_-]+$/;

/**
 * Whether a path names exactly one blob file that this client may delete.
 *
 * Percent signs are rejected outright: an encoded character could otherwise
 * smuggle a traversal or a separator past the segment checks.
 */
export function isDeletableObjectPath(path: string): boolean {
  if (path.length === 0 || path !== path.trim()) {
    return false;
  }
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return false;
    }
  }
  if (path.indexOf('\\') >= 0 || path.indexOf('?') >= 0 ||
      path.indexOf('#') >= 0 || path.indexOf('%') >= 0) {
    return false;
  }
  if (path.endsWith('/')) {
    return false;
  }
  const segments = path.split('/');
  if (segments.length !== 3 || segments[0] !== 'objects') {
    return false;
  }
  if (!COLLECTION_NAME.test(segments[1])) {
    return false;
  }
  const name = segments[2];
  // Chinese and other non-ASCII names are allowed; a dot segment is not,
  // because the name cannot start with a dot.
  if (name.startsWith('.')) {
    return false;
  }
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) {
    return false;
  }
  return true;
}

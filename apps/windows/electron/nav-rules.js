'use strict';

const APP_ORIGIN = 'easyread://local';
const BOOK_ORIGIN = 'easyread-book://local';
const APP_URL = `${APP_ORIGIN}/app/index.html`;

function isHttpUrl(value) {
  return typeof value === 'string' && /^https?:/i.test(value);
}

/**
 * Whether a link may leave the app.
 *
 * Only HTTPS links are opened. A plain http link would travel in the clear,
 * and the WebDAV side of this client refuses a plain http server for the
 * same reason.
 */
function isSecureHttpUrl(value) {
  return typeof value === 'string' && /^https:\/\//i.test(value);
}

/** Top-level main window navigation is pinned to the packaged app entry page. */
function isAllowedAppNavigation(url) {
  return url === APP_URL || (typeof url === 'string' && url.startsWith(`${APP_URL}#`));
}

/** A book iframe may only stay inside its own origin's prepared book pages. */
function isAllowedBookFrameNavigation(url) {
  return typeof url === 'string' && url.startsWith(`${BOOK_ORIGIN}/cache/`);
}

/**
 * Whether two URLs name the same page.
 *
 * The origin and the path have to match; the query and the fragment may
 * differ. Comparing the whole string would silently disable every IPC
 * channel as soon as the window carries a hash.
 */
function isSamePage(url, expectedUrl) {
  let actual = null;
  let expected = null;
  try {
    actual = new URL(String(url || ''));
  } catch (error) {
    return false;
  }
  try {
    expected = new URL(String(expectedUrl || ''));
  } catch (error) {
    return false;
  }
  // A custom scheme has no origin of its own, so the protocol and the host
  // stand in for it.
  return (
    actual.protocol === expected.protocol &&
    actual.host === expected.host &&
    actual.pathname === expected.pathname
  );
}

function isTrustedSender(event, expectedUrl = APP_URL) {
  const frame = event && event.senderFrame;
  return !!(
    frame &&
    event.sender &&
    frame === event.sender.mainFrame &&
    isSamePage(frame.url, expectedUrl)
  );
}

module.exports = {
  APP_URL,
  APP_ORIGIN,
  BOOK_ORIGIN,
  isHttpUrl,
  isSecureHttpUrl,
  isAllowedAppNavigation,
  isAllowedBookFrameNavigation,
  isSamePage,
  isTrustedSender,
};

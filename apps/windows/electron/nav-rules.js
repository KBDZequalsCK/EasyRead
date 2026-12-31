'use strict';

const APP_ORIGIN = 'easyread://local';
const BOOK_ORIGIN = 'easyread-book://local';
const APP_URL = `${APP_ORIGIN}/app/index.html`;

function isHttpUrl(value) {
  return typeof value === 'string' && /^https?:/i.test(value);
}

/** Top-level main window navigation is pinned to the packaged app entry page. */
function isAllowedAppNavigation(url) {
  return url === APP_URL || (typeof url === 'string' && url.startsWith(`${APP_URL}#`));
}

/** A book iframe may only stay inside its own origin's prepared book pages. */
function isAllowedBookFrameNavigation(url) {
  return typeof url === 'string' && url.startsWith(`${BOOK_ORIGIN}/cache/`);
}

function isTrustedSender(event, expectedUrl = APP_URL) {
  const frame = event && event.senderFrame;
  return !!(
    frame &&
    event.sender &&
    frame === event.sender.mainFrame &&
    frame.url === expectedUrl
  );
}

module.exports = {
  APP_URL,
  APP_ORIGIN,
  BOOK_ORIGIN,
  isHttpUrl,
  isAllowedAppNavigation,
  isAllowedBookFrameNavigation,
  isTrustedSender,
};

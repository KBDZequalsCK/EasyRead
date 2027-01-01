'use strict';

const {
  isSecureHttpUrl,
  isAllowedAppNavigation,
  isAllowedBookFrameNavigation,
} = require('./nav-rules');

/** Deny every permission request/check (notifications, camera, mic, geolocation, clipboard). */
function lockdownSession(ses) {
  if (!ses) return;
  ses.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  if (typeof ses.setDevicePermissionHandler === 'function') ses.setDevicePermissionHandler(() => false);
}

/**
 * Window and frame navigation policy:
 * - top-level main window may only stay on APP_URL;
 * - subframes may only navigate within easyread-book://local/cache/;
 * - external https links go to openExternal, everything else is blocked;
 * - window.open is always denied and webview attachment is forbidden.
 */
function attachNavigationGuards(webContents, openExternal) {
  const external = typeof openExternal === 'function' ? openExternal : () => {};
  const openHttpExternal = (url) => {
    if (isSecureHttpUrl(url)) external(url);
  };

  webContents.setWindowOpenHandler(({ url }) => {
    openHttpExternal(url);
    return { action: 'deny' };
  });

  webContents.on('will-navigate', (details, legacyUrl) => {
    const url = (details && details.url) || legacyUrl || '';
    if (isAllowedAppNavigation(url)) return;
    if (details && typeof details.preventDefault === 'function') details.preventDefault();
    openHttpExternal(url);
  });

  webContents.on('will-frame-navigate', (details, legacyUrl) => {
    const url = (details && details.url) || legacyUrl || '';
    const isMainFrame = details && typeof details.isMainFrame === 'boolean' ? details.isMainFrame : false;
    const allowed = isMainFrame ? isAllowedAppNavigation(url) : isAllowedBookFrameNavigation(url);
    if (allowed) return;
    if (details && typeof details.preventDefault === 'function') details.preventDefault();
    openHttpExternal(url);
  });

  webContents.on('will-attach-webview', (event) => event.preventDefault());
}

module.exports = { lockdownSession, attachNavigationGuards };

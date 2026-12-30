/* Sandboxed reader bridge: session-scoped notifications and command RPC. */
(function () {
  'use strict';

  var session = '';
  try {
    session = new URLSearchParams(window.location.search).get('session') || '';
  } catch (error) {
    session = '';
  }
  window.__erSession = session;

  window.__erPost = function (type, payload) {
    var message = Object.assign({}, payload || {}, {
      type: type,
      sessionId: session,
    });
    if (window.parent !== window) window.parent.postMessage(message, '*');
    return message;
  };

  var methods = [
    'setMode',
    'getMode',
    'next',
    'prev',
    'goToPage',
    'goToFraction',
    'goToTextFraction',
    'goToAnchor',
    'getProgress',
    'hold',
    'setFontSize',
    'setLineHeight',
    'setTheme',
    'find',
    'findNext',
    'goToText',
    'clearFind',
    'selectionText',
    'outline',
    'metrics',
    'relayout',
  ];
  var allowed = Object.create(null);
  methods.forEach(function (method) {
    allowed[method] = true;
  });

  window.addEventListener('message', async function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || typeof data !== 'object' || data.type !== 'easyread:command') return;
    if (typeof data.sessionId !== 'string' || data.sessionId !== session) return;
    if (typeof data.requestId !== 'string' || !data.requestId) return;
    if (typeof data.method !== 'string' || !allowed[data.method] || !Array.isArray(data.args)) return;

    try {
      var api = window.easyread;
      if (!api || typeof api[data.method] !== 'function') {
        throw new Error('Reader method is unavailable: ' + data.method);
      }
      var result = await api[data.method].apply(api, data.args);
      window.__erPost('easyread:response', {
        requestId: data.requestId,
        ok: true,
        result: result === undefined ? null : result,
      });
    } catch (error) {
      window.__erPost('easyread:response', {
        requestId: data.requestId,
        ok: false,
        error: String(error && error.message ? error.message : error),
      });
    }
  });
})();

/* Inline icon set — the Windows counterpart of the SF Symbols used on macOS. */
(function () {
  'use strict';

  var paths = {
    folder:
      '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l1.6 1.8h9.4A1.5 1.5 0 0 1 21 9.3v8.2A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z"/>',
    chevronDown: '<path d="M6 9.5 12 15l6-5.5"/>',
    chevronUp: '<path d="M6 14.5 12 9l6 5.5"/>',
    chevronRight: '<path d="M9.5 6 15 12l-5.5 6"/>',
    gear:
      '<circle cx="12" cy="12" r="3.1"/><path d="M19.4 13.6a1.6 1.6 0 0 0 .3 1.8l.1.1a1.9 1.9 0 1 1-2.7 2.7l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a1.9 1.9 0 1 1-3.8 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a1.9 1.9 0 1 1-2.7-2.7l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3.4a1.9 1.9 0 1 1 0-3.8h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a1.9 1.9 0 1 1 2.7-2.7l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3.4a1.9 1.9 0 1 1 3.8 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a1.9 1.9 0 1 1 2.7 2.7l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1h.2a1.9 1.9 0 1 1 0 3.8h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    sidebar:
      '<rect x="3" y="4.5" width="18" height="15" rx="2.2"/><path d="M9 4.5v15"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.6" cy="6" r="1.1"/><circle cx="3.6" cy="12" r="1.1"/><circle cx="3.6" cy="18" r="1.1"/>',
    search: '<circle cx="11" cy="11" r="6.4"/><path d="m16 16 4.4 4.4"/>',
    bookmark: '<path d="M6.5 4.6A1.6 1.6 0 0 1 8.1 3h7.8a1.6 1.6 0 0 1 1.6 1.6V21l-5.5-3.7L6.5 21z"/>',
    columns:
      '<rect x="3" y="4.5" width="7.5" height="15" rx="1.6"/><rect x="13.5" y="4.5" width="7.5" height="15" rx="1.6"/>',
    rows: '<rect x="4" y="5" width="16" height="6" rx="1.4"/><rect x="4" y="13.5" width="16" height="6" rx="1.4"/>',
    scroll: '<rect x="5" y="2.8" width="14" height="18.4" rx="2"/><path d="M9 9h6M9 12.5h6M9 16h3"/>',
    moon: '<path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a8.8 8.8 0 1 0 11.1 11.1z"/>',
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.4M12 19.6V22M2 12h2.4M19.6 12H22M4.9 4.9 6.6 6.6M17.4 17.4l1.7 1.7M19.1 4.9l-1.7 1.7M6.6 17.4l-1.7 1.7"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    trash: '<path d="M4 7h16M9.5 7V4.6h5V7M6.5 7l1 13h9l1-13"/><path d="M10.2 11v5.4M13.8 11v5.4"/>',
    edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/><path d="M14.5 5.5 18.5 9.5"/>',
    sync:
      '<path d="M20 12a8 8 0 0 1-13.8 5.5M4 12a8 8 0 0 1 13.8-5.5"/><path d="M20 5.5V11h-5.4M4 18.5V13h5.4"/>',
    upload: '<path d="M12 20V5.5M6.5 11 12 5.5 17.5 11"/><path d="M4 20h16"/>',
    download: '<path d="M12 4v14.5M6.5 13l5.5 5.5L17.5 13"/><path d="M4 20h16"/>',
    cloud: '<path d="M7 18.5h10.2a3.8 3.8 0 0 0 .3-7.6 5.6 5.6 0 0 0-10.8-1.2A4.2 4.2 0 0 0 7 18.5z"/>',
    check: '<path d="M5 12.5 10 17.5 19.5 7"/>',
    book: '<path d="M4.5 5.2c0-.9.7-1.6 1.6-1.6H11v16H6.1a1.6 1.6 0 0 1-1.6-1.6z"/><path d="M19.5 5.2c0-.9-.7-1.6-1.6-1.6H13v16h4.9a1.6 1.6 0 0 0 1.6-1.6z"/>',
    cards: '<rect x="3" y="4" width="7" height="9" rx="1.4"/><rect x="14" y="4" width="7" height="9" rx="1.4"/><rect x="3" y="15.5" width="7" height="4.5" rx="1.2"/><rect x="14" y="15.5" width="7" height="4.5" rx="1.2"/>',
    note: '<path d="M5 4.6h14v10.8L14.4 20H5z"/><path d="M14 20v-4.6h4.6"/>',
  };

  function svg(name, size) {
    var body = paths[name];
    if (!body) return '';
    var dimension = size || 16;
    return (
      '<svg viewBox="0 0 24 24" width="' +
      dimension +
      '" height="' +
      dimension +
      '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      body +
      '</svg>'
    );
  }

  function applyIcons(root) {
    var scope = root || document;
    scope.querySelectorAll('[data-icon]').forEach(function (element) {
      var name = element.getAttribute('data-icon');
      if (!name || element.dataset.iconDone === '1') return;
      element.insertAdjacentHTML('afterbegin', svg(name, element.dataset.iconSize || 16));
      element.dataset.iconDone = '1';
    });
  }

  /** Fill an element with an icon, replacing whatever it held. */
  function setIcon(element, name, size) {
    if (!element) return;
    element.innerHTML = svg(name, size || 16);
    element.dataset.iconDone = '1';
  }

  window.Icons = { svg: svg, apply: applyIcons, set: setIcon };
  document.addEventListener('DOMContentLoaded', function () {
    applyIcons();
  });
})();

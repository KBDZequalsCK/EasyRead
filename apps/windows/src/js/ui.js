/* Small shared UI helpers: toasts, context menus, popovers, formatting. */
(function () {
  'use strict';

  var toastTimer = null;

  function toast(message, duration) {
    var element = document.getElementById('toast');
    if (!element) return;
    element.textContent = message;
    element.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      element.classList.add('hidden');
      toastTimer = null;
    }, duration || 2000);
  }

  function hideContextMenu() {
    var menu = document.getElementById('contextMenu');
    if (menu) menu.classList.add('hidden');
  }

  function showContextMenu(x, y, items) {
    var menu = document.getElementById('contextMenu');
    if (!menu) return;
    menu.innerHTML = '';
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item === '-') {
        var separator = document.createElement('div');
        separator.className = 'sep';
        menu.appendChild(separator);
        continue;
      }
      var button = document.createElement('button');
      button.textContent = item.label;
      button.addEventListener('click', function (handler) {
        return function () {
          hideContextMenu();
          handler();
        };
      }(item.action));
      menu.appendChild(button);
    }
    menu.classList.remove('hidden');
    var rect = menu.getBoundingClientRect();
    var left = Math.min(x, window.innerWidth - rect.width - 8);
    var top = Math.min(y, window.innerHeight - rect.height - 8);
    menu.style.left = Math.max(8, left) + 'px';
    menu.style.top = Math.max(8, top) + 'px';
  }

  document.addEventListener('mousedown', function (event) {
    var menu = document.getElementById('contextMenu');
    if (menu && !menu.classList.contains('hidden') && !menu.contains(event.target)) {
      hideContextMenu();
    }
    var popover = document.getElementById('popover');
    if (
      popover &&
      !popover.classList.contains('hidden') &&
      !popover.contains(event.target) &&
      !event.target.closest('[data-popover-anchor]')
    ) {
      hidePopover();
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      hideContextMenu();
      hidePopover();
    }
  });

  // ------------------------------------------------------------------ popover

  function showPopover(options) {
    var popover = document.getElementById('popover');
    var title = document.getElementById('popoverTitle');
    var body = document.getElementById('popoverBody');
    var searchWrap = document.getElementById('popoverSearchWrap');
    var close = document.getElementById('popoverClose');

    title.textContent = options.title || '';
    body.innerHTML = '';
    const previousFooter = popover.querySelector('.popover-foot');
    if (previousFooter) previousFooter.remove();
    if (options.content) body.appendChild(options.content);
    if (options.footer) popover.appendChild(options.footer);

    searchWrap.classList.toggle('hidden', !options.search);
    if (options.search) {
      var input = document.getElementById('tocFilter');
      input.value = '';
      input.placeholder = options.searchPlaceholder || '筛选';
      input.oninput = function () {
        options.onSearch(input.value);
      };
      setTimeout(function () {
        input.focus();
      }, 30);
    }

    close.onclick = hidePopover;
    popover.classList.remove('hidden');
    popover.style.width = (options.width || 330) + 'px';

    var anchor = options.anchor;
    var rect = anchor ? anchor.getBoundingClientRect() : null;
    var top = rect ? rect.bottom + 8 : 80;
    var left = rect ? rect.right - (options.width || 330) : window.innerWidth - 360;
    if (left < 12) left = 12;
    popover.style.left = left + 'px';
    popover.style.top = top + 'px';
    var height = popover.getBoundingClientRect().height;
    if (top + height > window.innerHeight - 12) {
      popover.style.top = Math.max(12, window.innerHeight - height - 12) + 'px';
    }
  }

  function hidePopover() {
    var popover = document.getElementById('popover');
    if (popover) popover.classList.add('hidden');
  }

  // ------------------------------------------------------------------ helpers

  function debounce(fn, delay) {
    var timer = null;
    return function () {
      var args = arguments;
      var self = this;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        fn.apply(self, args);
      }, delay);
    };
  }

  function progressText(progress) {
    if (!progress || progress <= 0.0005) return I18n.t('未开始', 'Not started');
    return Math.min(100, Math.floor(progress * 100)) + '%';
  }

  /** "作者：张三" / "作者未设置", matching the macOS detail line. */
  function authorText(book) {
    if (!book.author) return I18n.t('作者未设置');
    return I18n.getLanguage() === 'zh' ? '作者：' + book.author : 'By ' + book.author;
  }

  function sourceTitle(source) {
    if (source === 'webdav') return I18n.t('WebDAV');
    return I18n.getLanguage() === 'zh' ? '本地' : 'Local';
  }

  function formatDate(timestamp) {
    if (!timestamp) return '';
    var date = new Date(timestamp);
    var pad = function (value) {
      return String(value).padStart(2, '0');
    };
    return (
      date.getFullYear() +
      '-' +
      pad(date.getMonth() + 1) +
      '-' +
      pad(date.getDate()) +
      ' ' +
      pad(date.getHours()) +
      ':' +
      pad(date.getMinutes())
    );
  }

  function escapeHTML(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  window.UI = {
    toast: toast,
    showContextMenu: showContextMenu,
    hideContextMenu: hideContextMenu,
    showPopover: showPopover,
    hidePopover: hidePopover,
    debounce: debounce,
    progressText: progressText,
    authorText: authorText,
    sourceTitle: sourceTitle,
    formatDate: formatDate,
    escapeHTML: escapeHTML,
  };
})();

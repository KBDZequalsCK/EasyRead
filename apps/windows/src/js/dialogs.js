/* Contents, bookmarks, notes and the WebDAV settings sheet. */
(function () {
  'use strict';

  var bookmarkCache = [];
  var editingBookmarkId = null;
  var webdavBusy = false;
  var webdavRunning = false;

  function el(id) {
    return document.getElementById(id);
  }

  // -------------------------------------------------------------------- TOC

  function buildTocRows(chapters, filter, activeIndex) {
    var container = document.createDocumentFragment();
    var needle = (filter || '').trim().toLowerCase();
    var shown = 0;
    var activeRow = null;
    chapters.forEach(function (chapter, index) {
      var title = chapter.title || '';
      if (needle && title.toLowerCase().indexOf(needle) < 0) return;
      var row = document.createElement('div');
      row.className = 'toc-row level-' + Math.min(chapter.level || 0, 2);
      if (index === activeIndex && !needle) {
        row.classList.add('active');
        activeRow = row;
      }
      var number = document.createElement('span');
      number.className = 'row-num';
      number.textContent = String(index + 1);
      var text = document.createElement('span');
      text.className = 'row-text';
      text.textContent = title || I18n.t('第 N 章');
      text.title = title;
      row.appendChild(number);
      row.appendChild(text);
      row.addEventListener('click', function () {
        if (chapter.anchor && String(chapter.anchor).indexOf('pdf:') === 0) {
          Reader.jumpToPdfPage(Number(String(chapter.anchor).slice(4)));
        } else {
          Reader.jumpToChapter(index);
        }
        UI.hidePopover();
      });
      container.appendChild(row);
      shown++;
    });
    if (!shown) {
      var empty = document.createElement('div');
      empty.className = 'hint';
      empty.style.padding = '12px';
      empty.textContent = I18n.t('本书没有目录');
      container.appendChild(empty);
    }
    // The fragment is not in the document yet, so remember the row and scroll
    // to it once the popover has inserted the content.
    container.activeRow = activeRow;
    return container;
  }

  async function showToc(anchor) {
    var chapters = await Reader.chapters();
    if (!chapters.length) {
      UI.toast(I18n.t('本书没有目录'));
      return;
    }
    var activeIndex = Reader.activeChapterIndex();
    var body = document.createElement('div');
    var rows = buildTocRows(chapters, '', activeIndex);
    body.appendChild(rows);

    UI.showPopover({
      title: I18n.t('目录'),
      anchor: anchor,
      width: 340,
      search: chapters.length > 12,
      searchPlaceholder: I18n.t('筛选目录'),
      content: body,
      onSearch: function (value) {
        body.innerHTML = '';
        body.appendChild(buildTocRows(chapters, value, activeIndex));
      },
    });

    // Bring the chapter being read into view inside the popover.
    if (rows.activeRow) {
      var scroller = document.getElementById('popoverBody');
      if (scroller) {
        var rowRect = rows.activeRow.getBoundingClientRect();
        var boxRect = scroller.getBoundingClientRect();
        if (rowRect.top < boxRect.top || rowRect.bottom > boxRect.bottom) {
          scroller.scrollTop += rowRect.top - boxRect.top - boxRect.height / 3;
        }
      }
    }
  }

  // -------------------------------------------------------------- bookmarks

  function locationLabel(item) {
    if (item.pageIndex !== null && item.pageIndex !== undefined) {
      return I18n.t('第') + ' ' + (item.pageIndex + 1) + ' ' + (I18n.getLanguage() === 'zh' ? '页' : '');
    }
    if (item.textProgress !== null && item.textProgress !== undefined) {
      return Math.round(item.textProgress * 100) + '%';
    }
    return '';
  }

  function buildBookmarkRows(items) {
    var container = document.createDocumentFragment();
    if (!items.length) {
      var empty = document.createElement('div');
      empty.className = 'hint';
      empty.style.padding = '14px';
      empty.textContent = I18n.t('书中还没有书签或笔记');
      container.appendChild(empty);
      return container;
    }

    items
      .slice()
      .sort(function (a, b) {
        return (b.createdAt || 0) - (a.createdAt || 0);
      })
      .forEach(function (item) {
        var row = document.createElement('div');
        row.className = 'bm-row';

        var main = document.createElement('div');
        main.className = 'bm-main';

        var meta = document.createElement('div');
        meta.className = 'bm-meta';
        meta.textContent = [item.chapter, locationLabel(item), UI.formatDate(item.createdAt)]
          .filter(Boolean)
          .join('  ·  ');
        meta.title = meta.textContent;

        var text = document.createElement('div');
        text.className = 'bm-text';
        text.textContent = item.snippet || I18n.t('未命名书签');

        main.appendChild(meta);
        main.appendChild(text);

        if (item.note) {
          var note = document.createElement('div');
          note.className = 'bm-text bm-note';
          note.textContent = item.note;
          main.appendChild(note);
        }

        var actions = document.createElement('div');
        actions.className = 'bm-actions';

        var goButton = document.createElement('button');
        goButton.className = 'icon-btn';
        goButton.title = I18n.t('打开');
        goButton.setAttribute('aria-label', I18n.t('打开'));
        Icons.set(goButton, 'chevronRight', 14);
        goButton.addEventListener('click', function () {
          Reader.jumpToBookmark(item);
          UI.hidePopover();
        });

        var editButton = document.createElement('button');
        editButton.className = 'icon-btn';
        editButton.title = I18n.t('编辑');
        editButton.setAttribute('aria-label', I18n.t('编辑'));
        Icons.set(editButton, 'edit', 14);
        editButton.addEventListener('click', function () {
          openNoteDialog(item);
        });

        var deleteButton = document.createElement('button');
        deleteButton.className = 'icon-btn';
        deleteButton.title = I18n.t('删除');
        deleteButton.setAttribute('aria-label', I18n.t('删除'));
        Icons.set(deleteButton, 'trash', 14);
        deleteButton.addEventListener('click', async function () {
          await window.easyread.removeBookmark(item.id);
          await refreshBookmarks(true);
        });

        actions.appendChild(goButton);
        actions.appendChild(editButton);
        actions.appendChild(deleteButton);

        row.appendChild(main);
        row.appendChild(actions);
        container.appendChild(row);
      });
    return container;
  }

  async function refreshBookmarks(keepOpen) {
    var book = Reader.getBook();
    if (!book) return;
    bookmarkCache = await window.easyread.listBookmarks(book.id);
    if (!keepOpen) return;
    var body = el('popoverBody');
    if (!body || el('popover').classList.contains('hidden')) return;
    body.innerHTML = '';
    body.appendChild(buildBookmarkRows(bookmarkCache));
  }

  async function showBookmarks(anchor) {
    var book = Reader.getBook();
    if (!book) return;
    bookmarkCache = await window.easyread.listBookmarks(book.id);

    var body = document.createElement('div');
    body.appendChild(buildBookmarkRows(bookmarkCache));

    var footer = document.createElement('div');
    footer.className = 'popover-foot';
    var addMark = document.createElement('button');
    addMark.className = 'mini';
    addMark.textContent = I18n.t('添加书签');
    addMark.addEventListener('click', async function () {
      await Reader.addBookmark('', '');
      await refreshBookmarks(true);
    });
    var addNote = document.createElement('button');
    addNote.className = 'mini';
    addNote.textContent = I18n.t('添加笔记');
    addNote.addEventListener('click', function () {
      openNoteDialog(null);
    });
    footer.appendChild(addMark);
    footer.appendChild(addNote);

    UI.showPopover({
      title: I18n.t('书签与笔记'),
      anchor: anchor,
      width: 360,
      content: body,
      footer: footer,
    });
  }

  // ------------------------------------------------------------------ notes

  async function openNoteDialog(existing) {
    var book = Reader.getBook();
    if (!book) return;
    var dialog = el('noteDialog');
    var heading = el('noteHeading');
    var quote = el('noteQuote');
    var text = el('noteText');
    editingBookmarkId = existing ? existing.id : null;

    heading.textContent = existing ? I18n.t('编辑笔记') : I18n.t('添加笔记');
    var selection = existing ? '' : await Reader.selectionText();
    var currentBook = Reader.getBook();
    if (!currentBook || currentBook.id !== book.id) return;
    var quoteText = existing ? existing.snippet || '' : selection;
    quote.textContent = quoteText;
    quote.classList.toggle('hidden', !quoteText);
    text.value = existing ? existing.note || '' : '';
    dialog.showModal();
    setTimeout(function () {
      text.focus();
    }, 40);

    dialog.returnValue = '';
    dialog.onclose = async function () {
      if (dialog.returnValue !== 'ok') return;
      var value = text.value.trim();
      if (!value && !quoteText) return;
      if (editingBookmarkId) {
        await window.easyread.updateBookmark({ id: editingBookmarkId, note: value, snippet: quoteText });
        await refreshBookmarks(true);
        UI.toast(I18n.getLanguage() === 'zh' ? '笔记已更新' : 'Note updated');
      } else {
        await Reader.addBookmark(value, quoteText);
        await refreshBookmarks(true);
      }
      editingBookmarkId = null;
    };
  }

  // --------------------------------------------------------------- metadata

  function openMetaDialog(book, onSaved) {
    var dialog = el('metaDialog');
    el('metaTitle').value = book.title || '';
    el('metaAuthor').value = book.author || '';
    dialog.returnValue = '';
    dialog.showModal();
    setTimeout(function () {
      el('metaTitle').focus();
      el('metaTitle').select();
    }, 40);
    dialog.onclose = async function () {
      if (dialog.returnValue !== 'ok') return;
      var patch = {
        id: book.id,
        title: el('metaTitle').value.trim() || book.title,
        author: el('metaAuthor').value.trim(),
      };
      await window.easyread.updateBook(patch);
      if (onSaved) onSaved(patch);
    };
  }

  // ---------------------------------------------------------------- webdav

  function fillWebdav(settings) {
    var provider = settings.provider || 'jianguoyun';
    el('wdProvider').value = provider;
    el('wdLayout').value = settings.remoteLayout || 'easyread';
    var preset = (settings.providers && settings.providers[provider]) || null;
    el('wdServer').value = settings.server || (preset ? preset.server : '');
    el('wdUser').value = settings.username || '';
    el('wdPass').value = '';
    el('wdPass').placeholder = settings.hasPassword
      ? I18n.getLanguage() === 'zh'
        ? '已保存，留空则不修改'
        : 'Saved — leave blank to keep'
      : '';
    el('wdAuto').checked = settings.autoSync !== false;
    applyServerMode(provider, settings);
    updateProviderHint(settings);
    var status = el('wdStatus');
    if (settings.configured) {
      status.textContent = settings.lastSyncAt
        ? (I18n.getLanguage() === 'zh' ? '上次同步 ' : 'Last sync ') + UI.formatDate(settings.lastSyncAt)
        : I18n.t('已连接');
    } else {
      status.textContent = I18n.t('未连接');
    }
  }

  /**
   * A provider whose address is part of the service (e.g. 坚果云) needs no
   * input: the field is locked and shows the resolved address. Providers that
   * live on the user's own host stay editable, with the shape as a placeholder.
   */
  function applyServerMode(provider, settings) {
    var preset = (settings.providers && settings.providers[provider]) || null;
    var field = el('wdServer');
    var fixed = !!(preset && preset.fixed);
    var zh = I18n.getLanguage() === 'zh';
    field.readOnly = fixed;
    field.classList.toggle('locked', fixed);
    var label = el('wdServerLabel');
    if (label) {
      label.textContent = fixed
        ? zh
          ? '服务器地址（服务商已确定）'
          : 'Server address (set by the provider)'
        : zh
        ? '服务器地址（填账号根目录）'
        : 'Server address (account root)';
    }
    if (fixed) {
      field.value = preset.server;
      field.placeholder = '';
      field.title = zh ? '由所选服务商固定，无需填写' : 'Fixed by the provider';
    } else {
      field.placeholder = preset ? preset.server : '';
      field.title = '';
    }
  }

  function updateProviderHint(settings) {
    var provider = el('wdProvider').value;
    var hint = (settings && settings.providers && settings.providers[provider]) || null;
    var text = el('wdHint');
    if (!hint) {
      text.textContent = '';
      return;
    }
    var zh = I18n.getLanguage() === 'zh';
    text.textContent = [hint.hint, hint.fixed ? (zh ? '地址已固定，无需填写。' : 'The address is fixed.') : '']
      .filter(Boolean)
      .join(' ');
  }

  /**
   * Assign (not add) a handler by element id. Assigning keeps repeated opens
   * from stacking listeners, and a missing id degrades to a warning instead of
   * throwing — a throw here used to leave every later button unwired.
   */
  function bind(id, event, handler) {
    var node = el(id);
    if (!node) {
      console.warn('[dialogs] missing element: ' + id);
      return null;
    }
    node['on' + event] = handler;
    return node;
  }

  async function openWebdavDialog() {
    var settings = await window.easyread.webdavStatus();
    fillWebdav(settings);
    var dialog = el('webdavDialog');
    dialog.returnValue = '';
    dialog.showModal();
    // showModal() focuses the first focusable child — the close button — which
    // paints a heavy focus ring on open. Sit the focus on the sheet instead;
    // Tab still walks into the fields.
    dialog.focus();

    bind('wdProvider', 'change', function () {
      var provider = el('wdProvider').value;
      applyServerMode(provider, settings);
      updateProviderHint(settings);
      if (el('wdServer').readOnly) return;
      // Only clear a value that is still another provider's preset address, so
      // a URL the user typed survives switching back and forth.
      var current = el('wdServer').value.trim();
      var providers = settings.providers || {};
      var isPreset = Object.keys(providers).some(function (key) {
        return providers[key].server === current;
      });
      if (!current || isPreset) el('wdServer').value = '';
    });

    bind('webdavClose', 'click', function () {
      dialog.close('cancel');
    });

    bind('wdTest', 'click', async function () {
      setWebdavStatus(I18n.t('加载中…'), true);
      var payload = readWebdavForm();
      var result = await window.easyread.webdavTest(payload);
      // Show the folder that was actually reached: for 极简阅读 compatibility
      // that is <account>/ZenReader/v1, and seeing it settles most doubts.
      var shown = result.ok && result.root ? ' · ' + shortRoot(result.root) : '';
      setWebdavStatus(
        result.ok ? I18n.t('已连接') + shown : I18n.t('连接失败') + '：' + result.error,
        false,
        result.ok
      );
    });

    var saveSettings = async function () {
      var payload = readWebdavForm();
      try {
        await window.easyread.webdavSave(payload);
        settings = await window.easyread.webdavStatus();
        window.__webdavConfigured = settings.configured;
        setWebdavStatus(I18n.t('保存成功'), false, true);
        if (window.App && window.App.refreshWebdavState) window.App.refreshWebdavState();
      } catch (error) {
        setWebdavStatus((I18n.getLanguage() === 'zh' ? '保存失败：' : 'Save failed: ') + (error.message || error), false);
      }
    };

    bind('wdSave', 'click', saveSettings);

    // Enter in a field should save, not submit the method="dialog" form and
    // silently close the sheet.
    bind('webdavForm', 'submit', function (event) {
      event.preventDefault();
      saveSettings();
    });

    bind('wdUpload', 'click', function () {
      runWebdavSync('upload');
    });
    bind('wdDownload', 'click', function () {
      runWebdavSync('download');
    });
    bind('wdCleanup', 'click', function () {
      cleanupOrphans();
    });
    bind('wdCancel', 'click', function () {
      cancelWebdavSync();
    });
    // A sync may have been started from the menu, so the sheet follows the
    // state the main process reported.
    setWebdavRunning(webdavRunning);
  }

  /**
   * Stops the sync that is running.
   *
   * The main process aborts the request that is in flight, so the run ends
   * right away instead of waiting for the server.
   */
  async function cancelWebdavSync() {
    var button = el('wdCancel');
    if (button) button.disabled = true;
    setWebdavStatus(I18n.t('正在取消同步…'), true);
    try {
      var result = await window.easyread.webdavCancel();
      if (!result || !result.ok) {
        setWebdavStatus(result && result.error ? result.error : I18n.t('没有正在进行的同步'), false);
      }
    } catch (error) {
      setWebdavStatus(
        (I18n.getLanguage() === 'zh' ? '取消失败：' : 'Cancel failed: ') + (error && error.message ? error.message : error),
        false,
        false
      );
    }
  }

  async function cleanupOrphans() {
    var zh = I18n.getLanguage() === 'zh';
    var button = el('wdCleanup');
    if (button) button.disabled = true;
    setWebdavStatus(zh ? '正在检查云端残留文件…' : 'Checking for leftover cloud files…', true, false);
    try {
      await window.easyread.webdavSave(readWebdavForm());
      var result = await window.easyread.webdavCleanupOrphans();
      var count = result && result.removed ? result.removed : 0;
      setWebdavStatus(
        count > 0
          ? (zh ? '已清理 ' + count + ' 个已删除书的残留文件' : 'Removed ' + count + ' leftover file(s) from deleted books')
          : (zh ? '没有需要清理的残留文件' : 'No leftover files to clean'),
        false,
        true
      );
    } catch (error) {
      setWebdavStatus((zh ? '清理失败：' : 'Cleanup failed: ') + (error && error.message ? error.message : error), false, false);
    } finally {
      if (button) button.disabled = false;
    }
  }

  function readWebdavForm() {
    var payload = {
      provider: el('wdProvider').value,
      remoteLayout: el('wdLayout').value,
      server: el('wdServer').value.trim(),
      username: el('wdUser').value.trim(),
      autoSync: el('wdAuto').checked,
    };
    var password = el('wdPass').value;
    if (password) payload.password = password;
    return payload;
  }

  function setWebdavStatus(text, busy, good) {
    var status = el('wdStatus');
    status.textContent = text;
    status.style.color = good ? 'var(--accent)' : '';
    el('wdSpinner').classList.toggle('hidden', !busy);
  }

  /**
   * The cancel button is only useful while a sync is on the wire.
   *
   * The state comes from the main process, because a sync may also be
   * started from the menu or by the automatic sync on start-up.
   */
  function setWebdavRunning(running) {
    webdavRunning = !!running;
    var button = el('wdCancel');
    if (!button) return;
    button.disabled = !running;
    var upload = el('wdUpload');
    var download = el('wdDownload');
    if (upload) upload.disabled = !!running;
    if (download) download.disabled = !!running;
  }

  /** `/dav/ZenReader/v1`: the remote path without the scheme and host. */
  function shortRoot(url) {
    return String(url || '').replace(/^https?:\/\/[^/]+/i, '');
  }

  async function runWebdavSync(direction) {
    if (webdavBusy) {
      UI.toast(I18n.t('正在同步中'));
      return;
    }
    var settings = await window.easyread.webdavStatus();
    if (!settings.configured) {
      setWebdavStatus(I18n.t('还没有配置 WebDAV'), false);
      return;
    }
    webdavBusy = true;
    setWebdavRunning(true);
    setWebdavStatus(I18n.t('加载中…'), true);
    var result = await window.easyread.webdavSync(direction);
    webdavBusy = false;
    setWebdavRunning(false);
    if (window.App && window.App.reloadLibrary) await window.App.reloadLibrary();
    if (result.ok) {
      setWebdavStatus(I18n.t('同步完成'), false, true);
    } else {
      var failures = result.failureDetails || result.failures || [];
      var details = failures.map(function (failure) {
        return typeof failure === 'string' ? failure : failure.name + '：' + failure.error;
      });
      var message = result.error || I18n.t('连接失败');
      if (details.length) message += '\n' + (I18n.getLanguage() === 'zh' ? '失败明细：' : 'Failures: ') + details.join('；');
      setWebdavStatus(message, false);
    }
  }

  // ------------------------------------------------------------------ about

  function openAbout() {
    var dialog = el('aboutDialog');
    dialog.returnValue = '';
    dialog.showModal();
  }

  // ------------------------------------------------------------- privacy

  function refreshPrivacyMeta() {
    var meta = el('privacyMeta');
    if (!meta) return;
    var policy = window.EASYREAD_PRIVACY || {};
    var version = String(policy.version || '');
    var effective = String(policy.effectiveDate || '');
    meta.textContent =
      I18n.getLanguage() === 'zh'
        ? '生效日期：' + effective + ' · 版本 ' + version
        : 'Effective: ' + effective + ' · Version ' + version;
  }

  function openPrivacy() {
    var dialog = el('privacyDialog');
    if (!dialog) return;
    var policy = window.EASYREAD_PRIVACY || {};
    var body = el('privacyBody');
    body.innerHTML = typeof policy.html === 'string' ? policy.html : '';
    body.scrollTop = 0;
    refreshPrivacyMeta();
    dialog.returnValue = '';
    if (!dialog.open) dialog.showModal();

    bind('privacyClose', 'click', function () {
      dialog.close('cancel');
    });
    bind('privacyOk', 'click', function () {
      dialog.close('ok');
    });
    body.onclick = function (event) {
      var node = event.target;
      while (node && node !== body && node.tagName !== 'A') node = node.parentNode;
      if (!node || node.tagName !== 'A') return;
      event.preventDefault();
      var href = node.getAttribute('href') || '';
      if (/^https?:/i.test(href) && window.easyread && typeof window.easyread.openExternal === 'function') {
        window.easyread.openExternal(href);
      }
    };
    dialog.focus();
  }

  bind('privacyBtn', 'click', openPrivacy);
  bind('aboutPrivacyBtn', 'click', openPrivacy);

  window.Dialogs = {
    showToc: showToc,
    showBookmarks: showBookmarks,
    openNoteDialog: openNoteDialog,
    openMetaDialog: openMetaDialog,
    openWebdavDialog: openWebdavDialog,
    openAbout: openAbout,
    openPrivacy: openPrivacy,
    refreshPrivacyMeta: refreshPrivacyMeta,
    refreshBookmarks: refreshBookmarks,
    setWebdavRunning: setWebdavRunning,
  };
})();

/* Application bootstrap: shelf wiring, library switching, menus, drag & drop. */
(function () {
  'use strict';

  var state = {
    books: [],
    folderPath: '',
    shelf: 'folder',
    webdav: null,
    scanning: false,
    language: 'zh',
  };
  var webdavAutoSyncStarted = false;

  function el(id) {
    return document.getElementById(id);
  }

  function applyLanguage() {
    var zh = state.language === 'zh';
    document.documentElement.setAttribute('lang', zh ? 'zh' : 'en');
    el('clearShelf').textContent = I18n.t('清理书架');
    el('importBtn').querySelector('span:last-child').textContent = I18n.t('导入');
    el('syncBtn').textContent = I18n.t('同步');
    el('uploadBtn').textContent = I18n.t('上传');
    el('downloadBtn').textContent = I18n.t('下载');
    el('langBtn').textContent = zh ? 'English' : '中文';
    el('findInput').placeholder = zh ? '在书中查找' : 'Find in book';
    el('tocFilter').placeholder = I18n.t('筛选目录');
    // Static markup (empty state, tooltips, dialogs) carries data-i18n keys.
    if (I18n.apply) I18n.apply();
    if (window.Dialogs && Dialogs.refreshPrivacyMeta) Dialogs.refreshPrivacyMeta();
    // The "no folder yet" status line is only set at boot; keep it in sync.
    if (!state.folderPath) {
      setStatus(zh ? '还没有选择书库文件夹' : 'No library folder yet', false);
    }
    setLibraryTitle();
    Reader.applyLanguage();
    Shelf.render();
    updateLayoutButton();
  }

  function setLibraryTitle() {
    el('libraryTitle').textContent =
      state.shelf === 'webdav' ? I18n.t('WebDAV 书库') : I18n.t('书库');
    Icons.set(el('librarySwitch').querySelector('.library-icon'), state.shelf === 'webdav' ? 'cloud' : 'folder', 15);
    el('uploadBtn').classList.toggle('hidden', state.shelf !== 'webdav');
    el('downloadBtn').classList.toggle('hidden', state.shelf !== 'webdav');
    el('syncBtn').classList.toggle('hidden', state.shelf === 'webdav');
  }

  function updateLayoutButton() {
    var button = el('layoutBtn');
    var covers = Shelf.getMode() === 'covers';
    Icons.set(button, covers ? 'list' : 'cards', 16);
    button.title = covers
      ? state.language === 'zh'
        ? '切换为列表'
        : 'Show as list'
      : state.language === 'zh'
      ? '切换为封面'
      : 'Show covers';
  }

  function setStatus(text, busy) {
    el('libStatusText').textContent = text;
    el('libSpinner').classList.toggle('on', !!busy);
  }

  // ------------------------------------------------------------------- books

  function refreshBooks(books, options) {
    state.books = books || state.books;
    Shelf.setBooks(state.books);
    if (options && options.keepSelection) return;
    var current = Reader.getBook();
    if (current) {
      var still = state.books.find(function (book) {
        return book.id === current.id;
      });
      if (!still) Reader.close();
    }
  }

  async function reloadLibrary() {
    var result = await window.easyread.scan(state.folderPath);
    state.books = result.books || [];
    state.folderPath = result.folder || state.folderPath;
    refreshBooks(state.books);
    var count = state.books.filter(function (book) {
      return book.source !== 'webdav';
    }).length;
    setStatus(
      state.language === 'zh'
        ? result.folder
          ? '书库已就绪 · ' + count + ' 本'
          : '还没有选择书库文件夹'
        : result.folder
        ? 'Library ready · ' + count + ' books'
        : 'No library folder yet',
      false
    );
  }

  async function doImport() {
    var books = await window.easyread.importBooks();
    if (!books || !books.length) {
      UI.toast(I18n.t('没有可导入的文件'));
      return;
    }
    var bootstrap = await window.easyread.bootstrap();
    state.books = bootstrap.books;
    refreshBooks(state.books);
    UI.toast(I18n.t('书籍已导入') + ' · ' + books.length);
    if (books.length === 1) {
      openBook(books[0]);
    }
  }

  async function importPaths(paths) {
    if (!paths || !paths.length) return;
    importAddedBooks(await window.easyread.addPaths(paths));
  }

  /** Shows the books that were just added to the shelf. */
  async function importAddedBooks(added) {
    if (!added || !added.length) {
      UI.toast(I18n.t('没有可导入的文件'));
      return;
    }
    var bootstrap = await window.easyread.bootstrap();
    state.books = bootstrap.books;
    refreshBooks(state.books);
    UI.toast(I18n.t('书籍已导入') + ' · ' + added.length);
    if (added.length === 1) openBook(added[0]);
  }

  async function chooseFolder() {
    var folder = await window.easyread.pickFolder();
    if (!folder) return;
    state.folderPath = folder;
    if (state.shelf !== 'folder') {
      state.shelf = 'folder';
      window.easyread.setPrefs({ activeShelf: 'folder' });
      Shelf.setShelf('folder');
      setLibraryTitle();
    }
    setStatus(state.language === 'zh' ? '正在扫描…' : 'Scanning…', true);
    await reloadLibrary();
  }

  async function clearShelf() {
    var zh = state.language === 'zh';
    var confirmed = window.confirm(
      zh
        ? '只清理当前书库的书架记录，不会删除任何书籍文件。继续吗？'
        : "This clears the current shelf's records only; no book files are deleted. Continue?"
    );
    if (!confirmed) return;
    var remaining = await window.easyread.clearShelf();
    state.books = remaining || [];
    refreshBooks(state.books);
    Reader.close();
    UI.toast(I18n.t('书架已清理'));
  }

  // ------------------------------------------------------------------- open

  async function openBook(book) {
    Shelf.setSelected(book.id);
    await Reader.open(book);
    refreshBooks(state.books, { keepSelection: true });
  }

  // ----------------------------------------------------------- context menu

  function showBookMenu(book, x, y) {
    var items = [
      {
        label: I18n.t('编辑书名和作者'),
        action: function () {
          Dialogs.openMetaDialog(book, function () {
            window.easyread.bootstrap().then(function (data) {
              refreshBooks(data.books);
            });
          });
        },
      },
      {
        label: I18n.t('在文件夹中显示'),
        action: function () {
          window.easyread.reveal(book.path);
        },
      },
      '-',
      {
        label: I18n.t('从书架移除'),
        action: function () {
          removeBook(book, false);
        },
      },
    ];

    if (book.source === 'webdav') {
      items.push({
        label: I18n.t('从 WebDAV 删除并移出书架'),
        action: async function () {
          var zh = state.language === 'zh';
          if (!window.confirm(zh ? '会从云端书架删除这本书，并删除云端上的书籍文件；云端只保留当前快照，旧快照会被回收，已无法再取回这本书的内容。继续吗？' : 'This removes the book from the cloud shelf and deletes its file from WebDAV. Only the current snapshot is kept; older ones are pruned and can no longer restore this book. Continue?')) {
            return;
          }
          await window.easyread.webdavRemove(book.id);
          var data = await window.easyread.bootstrap();
          refreshBooks(data.books);
        },
      });
    } else if (state.shelf === 'folder' && state.folderPath && book.path.indexOf(state.folderPath) === 0) {
      items.push({
        label: I18n.t('从书库文件夹删除并移出书架'),
        action: function () {
          var zh = state.language === 'zh';
          if (!window.confirm(zh ? '这会删除原文件，且无法撤销。继续吗？' : 'This deletes the original file and cannot be undone. Continue?')) {
            return;
          }
          removeBook(book, true);
        },
      });
    }

    UI.showContextMenu(x, y, items);
  }

  async function removeBook(book, deleteFile) {
    var result = await window.easyread.removeBook({ id: book.id, deleteFile: deleteFile });
    if (result && result.ok === false) {
      UI.toast(result.error || '删除失败');
      return;
    }
    var data = await window.easyread.bootstrap();
    refreshBooks(data.books);
    if (Reader.getBook() && Reader.getBook().id === book.id) Reader.close();
  }

  // ----------------------------------------------------------- library bar

  function showLibraryMenu(anchor) {
    var rect = anchor.getBoundingClientRect();
    UI.showContextMenu(rect.left, rect.bottom + 6, [
      {
        label: I18n.t('书库') + (state.shelf === 'folder' ? '  ✓' : ''),
        action: function () {
          switchShelf('folder');
        },
      },
      {
        label: I18n.t('WebDAV 书库') + (state.shelf === 'webdav' ? '  ✓' : ''),
        action: function () {
          switchShelf('webdav');
        },
      },
      '-',
      {
        label: state.language === 'zh' ? '选择书库文件夹…' : 'Choose library folder…',
        action: chooseFolder,
      },
      {
        label: I18n.t('WebDAV 同步设置…'),
        action: function () {
          Dialogs.openWebdavDialog();
        },
      },
    ]);
  }

  function switchShelf(shelf) {
    state.shelf = shelf;
    window.easyread.setPrefs({ activeShelf: shelf });
    Shelf.setShelf(shelf);
    setLibraryTitle();
    if (shelf === 'webdav') {
      var settings = state.webdav;
      if (!settings || !settings.configured) {
        setStatus(I18n.t('还没有配置云端书库'), false);
      } else if (settings.lastSyncAt) {
        setStatus(
          (state.language === 'zh' ? '上次同步 ' : 'Last sync ') + UI.formatDate(settings.lastSyncAt),
          false
        );
      } else {
        setStatus(I18n.t('准备同步'), false);
      }
    } else {
      reloadLibrary();
    }
  }

  // ---------------------------------------------------------------- webdav

  async function refreshWebdavState() {
    state.webdav = await window.easyread.webdavStatus();
    window.__webdavConfigured = !!(state.webdav && state.webdav.configured);
    if (state.shelf === 'webdav') {
      setStatus(
        state.webdav.configured
          ? state.webdav.lastSyncAt
            ? (state.language === 'zh' ? '上次同步 ' : 'Last sync ') + UI.formatDate(state.webdav.lastSyncAt)
            : I18n.t('准备同步')
          : I18n.t('还没有配置云端书库'),
        false
      );
    }
  }

  function webdavFailureMessage(result) {
    var zh = state.language === 'zh';
    var failures = result.failureDetails || result.failures || [];
    var details = failures.map(function (failure) {
      return typeof failure === 'string' ? failure : failure.name + '：' + failure.error;
    });
    var summary = result.error || (zh ? '同步失败' : 'Sync failed');
    if (details.length) summary += (zh ? '\n失败明细：' : '\nFailures: ') + details.join('；');
    return summary;
  }

  async function runWebdavSync(direction, options) {
    options = options || {};
    if (!state.webdav || !state.webdav.configured) {
      if (!options.automatic) Dialogs.openWebdavDialog();
      return;
    }
    setStatus(I18n.t('加载中…'), true);
    var result = await window.easyread.webdavSync(direction);
    var data = await window.easyread.bootstrap();
    refreshBooks(data.books);
    await refreshWebdavState();
    if (result.ok) {
      setStatus(I18n.t('同步完成') + ' · ' + UI.formatDate(Date.now()), false);
      if (!options.automatic) UI.toast(I18n.t('同步完成'));
    } else {
      var message = webdavFailureMessage(result);
      setStatus(message, false);
      UI.toast(message, 6500);
    }
  }

  // ------------------------------------------------------------------ init

  async function boot() {
    var bootstrap = await window.easyread.bootstrap();
    window.__prefs = bootstrap.prefs;
    state.language = bootstrap.language || 'zh';
    I18n.setLanguage(state.language);
    state.books = bootstrap.books || [];
    state.folderPath = bootstrap.folderPath || '';
    state.webdav = bootstrap.webdav;

    Shelf.setMode(window.__prefs.shelfDisplayMode || 'list');
    Shelf.setShelf(window.__prefs.activeShelf === 'webdav' ? 'webdav' : 'folder');
    state.shelf = window.__prefs.activeShelf === 'webdav' ? 'webdav' : 'folder';

    Reader.init();
    Reader.setSidebarVisible(!window.__prefs.sidebarHidden);
    Reader.applyTheme();

    Shelf.onOpen = openBook;
    Shelf.onContext = showBookMenu;

    refreshBooks(state.books);
    applyLanguage();
    setLibraryTitle();
    updateLayoutButton();
    await refreshWebdavState();

    // ------------------------------------------------------------- listeners
    el('importBtn').addEventListener('click', doImport);
    el('clearShelf').addEventListener('click', clearShelf);
    el('hideSidebar').addEventListener('click', function () {
      Reader.setSidebarVisible(false);
      window.__prefs.sidebarHidden = true;
      window.easyread.setPrefs({ sidebarHidden: true });
    });
    el('showSidebarBtn').addEventListener('click', function () {
      Reader.setSidebarVisible(true);
      window.__prefs.sidebarHidden = false;
      window.easyread.setPrefs({ sidebarHidden: false });
    });
    el('syncBtn').addEventListener('click', function () {
      reloadLibrary();
    });
    el('uploadBtn').addEventListener('click', function () {
      runWebdavSync('upload');
    });
    el('downloadBtn').addEventListener('click', function () {
      runWebdavSync('download');
    });
    el('libSettings').addEventListener('click', function (event) {
      event.stopPropagation();
      if (state.shelf === 'webdav') Dialogs.openWebdavDialog();
      else chooseFolder();
    });
    el('librarySwitch').addEventListener('click', function (event) {
      showLibraryMenu(event.currentTarget);
    });
    el('layoutBtn').addEventListener('click', function () {
      var next = Shelf.getMode() === 'covers' ? 'list' : 'covers';
      Shelf.setMode(next);
      window.__prefs.shelfDisplayMode = next;
      window.easyread.setPrefs({ shelfDisplayMode: next });
      updateLayoutButton();
    });
    el('langBtn').addEventListener('click', function () {
      var next = state.language === 'zh' ? 'en' : 'zh';
      setLanguage(next);
    });
    el('tocBtn').addEventListener('click', function (event) {
      DialogOpenGuard(event.currentTarget, function (anchor) {
        Dialogs.showToc(anchor);
      });
    });
    el('searchBtn').addEventListener('click', function () {
      Reader.openFind();
    });
    el('bookmarkBtn').addEventListener('click', function (event) {
      DialogOpenGuard(event.currentTarget, function (anchor) {
        Dialogs.showBookmarks(anchor);
      });
    });

    // Drag & drop
    var readerBody = el('readerBody');
    var dropHint = el('dropHint');
    var dragDepth = 0;
    window.addEventListener('dragenter', function (event) {
      if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes('Files')) return;
      dragDepth++;
      dropHint.classList.remove('hidden');
    });
    window.addEventListener('dragover', function (event) {
      event.preventDefault();
    });
    window.addEventListener('dragleave', function () {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) dropHint.classList.add('hidden');
    });
    window.addEventListener('drop', function (event) {
      event.preventDefault();
      dragDepth = 0;
      dropHint.classList.add('hidden');
      var files = event.dataTransfer ? Array.from(event.dataTransfer.files || []) : [];
      if (!files.length) return;
      // The preload resolves the dropped files, so the main process only
      // ever sees a file the user handed over.
      window.easyread.droppedPaths(files).then(importAddedBooks);
    });

    // Menu events from the native menu bar.
    window.easyread.on('menu:import', doImport);
    window.easyread.on('menu:choose-folder', chooseFolder);
    window.easyread.on('menu:scan', function () {
      if (state.shelf === 'folder') reloadLibrary();
      else runWebdavSync('download');
    });
    window.easyread.on('menu:clear-shelf', clearShelf);
    window.easyread.on('menu:webdav-settings', function () {
      Dialogs.openWebdavDialog();
    });
    window.easyread.on('menu:webdav-upload', function () {
      runWebdavSync('upload');
    });
    window.easyread.on('menu:webdav-download', function () {
      runWebdavSync('download');
    });
    window.easyread.on('menu:toggle-sidebar', function () {
      var hidden = !document.getElementById('app').classList.contains('sidebar-hidden');
      Reader.setSidebarVisible(!hidden);
      window.__prefs.sidebarHidden = hidden;
      window.easyread.setPrefs({ sidebarHidden: hidden });
    });
    window.easyread.on('menu:toc', function () {
      Dialogs.showToc(el('tocBtn'));
    });
    window.easyread.on('menu:find', function () {
      Reader.openFind();
    });
    window.easyread.on('menu:add-bookmark', async function () {
      if (!Reader.isOpen()) return;
      await Reader.addBookmark('', '');
    });
    window.easyread.on('menu:add-note', function () {
      if (!Reader.isOpen()) return;
      Dialogs.openNoteDialog(null);
    });
    window.easyread.on('menu:bookmarks', function () {
      if (!Reader.isOpen()) return;
      Dialogs.showBookmarks(el('bookmarkBtn'));
    });
    window.easyread.on('menu:toggle-theme', function () {
      Reader.cycleTheme();
    });
    window.easyread.on('menu:next-theme', function () {
      Reader.cycleTheme();
    });
    window.easyread.on('menu:select-theme', function (theme) {
      Reader.setTheme(theme);
    });
    window.easyread.on('menu:publisher-styles', function () {
      Reader.setPublisherStyles(!window.__prefs.readerPublisherStyles);
    });
    window.easyread.on('menu:language', function (language) {
      setLanguage(language);
    });
    window.easyread.on('menu:about', function () {
      Dialogs.openAbout();
    });
    window.easyread.on('menu:privacy', function () {
      Dialogs.openPrivacy();
    });
    window.easyread.on('app:open-paths', function (paths) {
      importPaths(paths);
    });
    window.easyread.on('webdav:update', function (payload) {
      if (!payload) return;
      if (payload.settings) {
        state.webdav = payload.settings;
        window.__webdavConfigured = payload.settings.configured;
      }
      if (payload.state) {
        // The sync may have been started from the menu, so the cancel button
        // follows the state the main process reports.
        if (window.Dialogs && typeof window.Dialogs.setWebdavRunning === 'function') {
          window.Dialogs.setWebdavRunning(!!payload.state.running);
        }
        if (state.shelf === 'webdav') {
          var text = payload.state.message || payload.state.stage;
          setStatus(text, payload.state.running);
        }
      }
    });

    // Initial scan of the chosen folder.
    if (state.folderPath) {
      reloadLibrary();
    } else {
      setStatus(
        state.language === 'zh' ? '还没有选择书库文件夹' : 'No library folder yet',
        false
      );
    }

    if (state.shelf === 'webdav') switchShelf('webdav');

    // A book passed on the command line or through "Open with" is imported
    // and opened once the shelf is ready.
    if (bootstrap.openPaths && bootstrap.openPaths.length) {
      importPaths(bootstrap.openPaths);
    }

    // Run only after bootstrap and every event listener above are installed.
    if (
      !webdavAutoSyncStarted &&
      state.webdav &&
      state.webdav.enabled &&
      state.webdav.configured &&
      state.webdav.autoSync
    ) {
      webdavAutoSyncStarted = true;
      runWebdavSync('auto', { automatic: true }).catch(function (error) {
        console.error('[webdav] auto sync failed', error);
      });
    }
  }

  function DialogOpenGuard(anchor, action) {
    action(anchor);
  }

  function setLanguage(language) {
    state.language = language === 'en' ? 'en' : 'zh';
    I18n.setLanguage(state.language);
    window.easyread.setPrefs({ language: state.language });
    applyLanguage();
    Dialogs.refreshBookmarks(true);
  }

  window.App = {
    reloadLibrary: async function () {
      var data = await window.easyread.bootstrap();
      refreshBooks(data.books);
    },
    refreshWebdavState: refreshWebdavState,
    openBook: openBook,
    /** Called by the reader after it saved progress, to refresh that one row. */
    onProgressSaved: function (bookId, progress) {
      for (var i = 0; i < state.books.length; i++) {
        if (state.books[i].id === bookId) {
          state.books[i].progress = progress;
          break;
        }
      }
      if (window.Shelf && window.Shelf.updateProgress) {
        window.Shelf.updateProgress(bookId, progress);
      }
    },
  };

  document.addEventListener('DOMContentLoaded', function () {
    boot().catch(function (error) {
      console.error('[app] boot failed', error);
      UI.toast('启动失败：' + (error && error.message ? error.message : error), 5000);
    });
  });
})();

/* Bookshelf rendering: list rows and cover grid, matching the macOS sidebar. */
(function () {
  'use strict';

  var state = {
    books: [],
    selectedId: null,
    mode: 'list',
    filterShelf: 'folder',
    coverCache: new Map(),
    coverPending: new Set(),
    excerptCache: new Map(),
    onOpen: null,
    onContext: null,
  };

  var observer = null;

  function setBooks(books) {
    state.books = books.slice();
    render();
  }

  function setMode(mode) {
    state.mode = mode === 'covers' ? 'covers' : 'list';
    render();
  }

  function setSelected(id) {
    state.selectedId = id;
    var list = document.getElementById('shelfList');
    if (!list) return;
    list.querySelectorAll('.book-row, .cover-cell').forEach(function (node) {
      node.classList.toggle('selected', node.dataset.id === id);
    });
  }

  /**
   * Refresh one row after the reader saved progress, without re-rendering the
   * shelf (which would reload every cover and reset the scroll position).
   */
  function updateProgress(bookId, progress) {
    var book = null;
    for (var i = 0; i < state.books.length; i++) {
      if (state.books[i].id === bookId) {
        book = state.books[i];
        break;
      }
    }
    if (!book) return;
    book.progress = progress;
    var list = document.getElementById('shelfList');
    if (!list) return;
    var node = list.querySelector('[data-id="' + bookId + '"]');
    if (!node) return;
    var detail = node.querySelector('.row-detail');
    if (detail) detail.textContent = detailText(book);
    var meta = node.querySelector('.cover-meta');
    if (meta) meta.textContent = metaText(book);
  }

  function filtered() {
    var shelf = state.filterShelf;
    var books = state.books.filter(function (book) {
      if (shelf === 'webdav') return book.source === 'webdav';
      return book.source !== 'webdav';
    });
    return books.sort(function (a, b) {
      var left = a.lastOpenedAt || a.progressUpdatedAt || a.addedAt || 0;
      var right = b.lastOpenedAt || b.progressUpdatedAt || b.addedAt || 0;
      return right - left;
    });
  }

  function attachContext(node, book) {
    node.addEventListener('contextmenu', function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (state.onContext) state.onContext(book, event.clientX, event.clientY);
    });
  }

  function makeActivatable(node, book) {
    node.setAttribute('role', 'button');
    node.setAttribute('tabindex', '0');
    node.setAttribute('aria-label', book.title || book.path.split(/[\\/]/).pop());
    node.addEventListener('click', function () {
      if (state.onOpen) state.onOpen(book);
    });
    node.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (state.onOpen) state.onOpen(book);
    });
  }

  /** The percentage a row should show: cloud shelves display ZenReader's own. */
  function shownProgress(book) {
    return (
      book.source === 'webdav' &&
      book.positionSource !== 'local' &&
      book.zenProgress !== null &&
      book.zenProgress !== undefined
    )
      ? book.zenProgress / 100
      : book.progress || 0;
  }

  function detailText(book) {
    return (
      UI.authorText(book) +
      '\n' +
      UI.sourceTitle(book.source) +
      '  ·  ' +
      book.format +
      '  ·  ' +
      UI.progressText(shownProgress(book))
    );
  }

  function metaText(book) {
    return (book.author ? book.author : I18n.t('作者未设置')) + ' · ' + UI.progressText(shownProgress(book));
  }

  function buildRow(book) {
    var row = document.createElement('div');
    row.className = 'book-row';
    row.dataset.id = book.id;
    if (book.id === state.selectedId) row.classList.add('selected');

    var title = document.createElement('div');
    title.className = 'row-title';
    title.textContent = book.title || book.path.split(/[\\/]/).pop();
    title.title = title.textContent;

    var detail = document.createElement('div');
    detail.className = 'row-detail';
    detail.textContent = detailText(book);

    row.appendChild(title);
    row.appendChild(detail);

    makeActivatable(row, book);
    attachContext(row, book);
    return row;
  }

  function buildCoverCell(book) {
    var cell = document.createElement('div');
    cell.className = 'cover-cell';
    cell.dataset.id = book.id;
    if (book.id === state.selectedId) cell.classList.add('selected');

    var art = document.createElement('div');
    art.className = 'cover-art';

    // Until a cover image (or an excerpt) arrives this shows the title, so a
    // card is never blank while its metadata loads.
    var fallback = document.createElement('div');
    fallback.className = 'cover-fallback';
    fallback.textContent = book.title || '';
    art.appendChild(fallback);

    var badge = document.createElement('span');
    badge.className = 'cover-badge';
    badge.textContent = book.format;
    art.appendChild(badge);

    var title = document.createElement('div');
    title.className = 'cover-title';
    title.textContent = book.title || '';
    title.title = book.title || '';

    var meta = document.createElement('div');
    meta.className = 'cover-meta';
    meta.textContent = metaText(book);

    cell.appendChild(art);
    cell.appendChild(title);
    cell.appendChild(meta);

    makeActivatable(cell, book);
    attachContext(cell, book);

    if (observer) observer.observe(art);
    art.dataset.bookId = book.id;
    art.dataset.bookPath = book.path;
    return cell;
  }

  function installCoverObserver() {
    if (observer) observer.disconnect();
    observer = new IntersectionObserver(
      function (entries) {
        for (var i = 0; i < entries.length; i++) {
          var entry = entries[i];
          if (!entry.isIntersecting) continue;
          var art = entry.target;
          observer.unobserve(art);
          loadCover(art);
        }
      },
      { root: document.getElementById('shelfScroll'), rootMargin: '220px' }
    );
  }

  function bookById(bookId) {
    for (var i = 0; i < state.books.length; i++) {
      if (state.books[i].id === bookId) return state.books[i];
    }
    return null;
  }

  function coverArt(bookId) {
    return document.querySelector('.cover-art[data-book-id="' + bookId + '"]');
  }

  /** Paint the text cover: the first line of prose, set like a page. */
  function paintTextCover(bookId, line, fallbackTitle) {
    var art = coverArt(bookId);
    if (!art || art.querySelector('img')) return;
    var fallback = art.querySelector('.cover-fallback');
    if (!fallback) return;
    if (!line) {
      art.classList.remove('has-excerpt');
      fallback.textContent = fallbackTitle || '';
      return;
    }
    art.classList.add('has-excerpt');
    fallback.innerHTML = '<div class="cf-excerpt"></div>';
    fallback.firstChild.textContent = line;
  }

  function fillTextCover(book) {
    var path = book.path;
    if (state.excerptCache.has(path)) {
      paintTextCover(book.id, state.excerptCache.get(path), book.title);
      return;
    }
    window.easyread
      .excerptFor({ path: path, title: book.title })
      .then(function (line) {
        state.excerptCache.set(path, line || '');
        paintTextCover(book.id, line || '', book.title);
      })
      .catch(function () {
        state.excerptCache.set(path, '');
      });
  }

  function insertCoverImage(bookId, dataUrl) {
    var art = coverArt(bookId);
    if (!art || art.querySelector('img')) return;
    var image = document.createElement('img');
    image.src = dataUrl;
    image.alt = '';
    image.onerror = function () {
      image.remove();
      art.classList.remove('has-image');
    };
    art.classList.add('has-image');
    art.insertBefore(image, art.firstChild);
  }

  function loadCover(art) {
    var bookId = art.dataset.bookId;
    var bookPath = art.dataset.bookPath;
    if (!bookId || !bookPath) return;
    // Both the observer and the first-screen pass can reach the same cell;
    // without these guards each visible cover is fetched and inserted twice.
    if (art.querySelector('img')) return;
    if (state.coverPending.has(bookPath)) return;

    var book = bookById(bookId);
    var cached = state.coverCache.get(bookPath);
    if (cached !== undefined) {
      if (cached) insertCoverImage(bookId, cached);
      else if (book) fillTextCover(book);
      return;
    }

    state.coverPending.add(bookPath);
    window.easyread
      .coverFor({ path: bookPath, id: bookId })
      .then(function (dataUrl) {
        if (dataUrl) {
          state.coverCache.set(bookPath, dataUrl);
          insertCoverImage(bookId, dataUrl);
          return null;
        }
        // No artwork in the file: PDFs get their first page drawn, everything
        // else gets a text cover made from the opening line.
        if (book && String(book.format).toUpperCase() === 'PDF' && window.PdfCover) {
          return window.PdfCover.render(book).then(function (rendered) {
            if (rendered) {
              state.coverCache.set(bookPath, rendered);
              insertCoverImage(bookId, rendered);
            } else {
              state.coverCache.set(bookPath, null);
              if (book) fillTextCover(book);
            }
            return null;
          });
        }
        state.coverCache.set(bookPath, null);
        if (book) fillTextCover(book);
        return null;
      })
      .catch(function () {
        state.coverCache.set(bookPath, null);
      })
      .then(function () {
        state.coverPending.delete(bookPath);
      });
  }

  function render() {
    var list = document.getElementById('shelfList');
    var empty = document.getElementById('shelfEmpty');
    var count = document.getElementById('shelfCount');
    if (!list) return;

    var books = filtered();
    list.innerHTML = '';
    list.className = 'shelf-list' + (state.mode === 'covers' ? ' covers' : '');
    installCoverObserver();

    if (!books.length) {
      empty.classList.remove('hidden');
      if (state.filterShelf === 'webdav') {
        var webdavConfigured = window.__webdavConfigured === true;
        empty.innerHTML = webdavConfigured
          ? '<strong>' + I18n.t('这里还没有书') + '</strong>' +
            I18n.t('点“同步”从云端取回书籍与进度')
          : '<strong>' + I18n.t('还没有配置云端书库') + '</strong>' +
            I18n.t('点右上角齿轮配置 WebDAV，即可同步手机上的书与进度');
      } else {
        empty.innerHTML =
          '<strong>' + I18n.t('这里还没有书') + '</strong>' +
          I18n.t('点“导入”或把文件拖进来，也会自动扫描所选文件夹');
      }
    } else {
      empty.classList.add('hidden');
    }

    var fragment = document.createDocumentFragment();
    for (var i = 0; i < books.length; i++) {
      fragment.appendChild(state.mode === 'covers' ? buildCoverCell(books[i]) : buildRow(books[i]));
    }
    list.appendChild(fragment);

    if (count) {
      count.textContent =
        I18n.getLanguage() === 'zh' ? books.length + ' 本' : books.length + (books.length === 1 ? ' book' : ' books');
    }

    // Covers inside the first screen never trigger the observer in some
    // Electron builds; load the visible ones once directly.
    if (state.mode === 'covers') {
      requestAnimationFrame(function () {
        var scroll = document.getElementById('shelfScroll');
        var nodes = list.querySelectorAll('.cover-art');
        for (var index = 0; index < nodes.length; index++) {
          var rect = nodes[index].getBoundingClientRect();
          if (rect.top < (scroll ? scroll.getBoundingClientRect().bottom : window.innerHeight) + 220) {
            loadCover(nodes[index]);
          }
        }
      });
    }
  }

  window.Shelf = {
    setBooks: setBooks,
    setMode: setMode,
    setSelected: setSelected,
    updateProgress: updateProgress,
    setShelf: function (shelf) {
      state.filterShelf = shelf;
      render();
    },
    getShelf: function () {
      return state.filterShelf;
    },
    getMode: function () {
      return state.mode;
    },
    books: function () {
      return state.books;
    },
    invalidateCover: function (bookPath) {
      state.coverCache.delete(bookPath);
    },
    render: render,
    set onOpen(handler) {
      state.onOpen = handler;
    },
    set onContext(handler) {
      state.onContext = handler;
    },
  };
})();

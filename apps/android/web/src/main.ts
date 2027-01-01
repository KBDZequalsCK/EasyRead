import * as Native from './services/NativeBridge';
import { WebDavClient, explainServerUrl } from './services/WebDavClient';
import { LibraryStore } from './services/LibraryStore';
import { SettingsStore } from './services/SettingsStore';
import { BookmarkStore } from './services/BookmarkStore';
import { BookService, PreparedBook } from './services/BookService';
import { ZenSyncService } from './services/ZenSyncService';
import { TextSupport } from './services/TextSupport';
import { buildSyncPanelHtml, planSyncForm } from './services/SyncPanel';
import { FileService } from './services/FileService';
import { renderPrivacyPolicyHtml } from './services/PrivacyPolicyFormat';
import { PRIVACY_POLICY_MARKDOWN } from './services/PrivacyPolicyData.generated';
import { BookSource, BookmarkItem, LibraryBook, ReaderChapter, SyncNamespace, SyncResult } from './model/LibraryModels';

type ReaderKind = 'none' | 'html' | 'pdf' | 'comic';
type DrawerPanel = 'toc' | 'marks' | 'notes';

interface PdfState {
  book: LibraryBook;
  pages: number;
  index: number;
  token: number;
  width: number;
  cache: Map<number, string>;
  prefetching: Set<number>;
}

interface ComicState {
  book: LibraryBook;
  pages: number;
  index: number;
  twoPage: boolean;
  token: number;
}

interface ImportPayload {
  ok?: boolean;
  cancelled?: boolean;
  source?: string;
  files?: Array<{ name: string; path: string; size: number }>;
  skipped?: string[];
}

interface ImportStartedPayload {
  source?: string;
  count?: number;
}

const store = LibraryStore.shared();
const settingsStore = SettingsStore.shared();
const bookmarkStore = BookmarkStore.shared();
const bookService = BookService.shared();
const syncService = ZenSyncService.shared();

let activeSource: string = BookSource.LOCAL;
let shelfQuery: string = '';
let currentBook: LibraryBook | null = null;
let preparedBook: PreparedBook | null = null;
let readerKind: ReaderKind = 'none';
let chapters: ReaderChapter[] = [];
let currentPage: number = 1;
let totalPages: number = 0;
let progress: number = 0;
let lastRecorded: number = -1;
let currentLocator: string = '';
let currentSnippet: string = '';
let openToken: number = 0;
let pdfState: PdfState | null = null;
let comicState: ComicState | null = null;
let comicLabel: string = '';
let drawerPanel: DrawerPanel = 'toc';
let searchCount: number = 0;
let searchIndex: number = 0;
let searchQuery: string = '';
let syncRunning: boolean = false;
let syncRunToken: number = 0;
let syncWatchdogTimer: number = 0;
let syncCancelRequested: boolean = false;
let cleanupRunning: boolean = false;
let openingInProgress: boolean = false;
const encodingWarnedBookIds: Set<string> = new Set<string>();
const SYNC_WATCHDOG_MS: number = 15 * 60 * 1000;
const coverFailureCache: Map<string, number> = new Map<string, number>();
const COVER_RETRY_TTL_MS: number = 30000;
let statusOverride: string = '';
let importSource: string = BookSource.LOCAL;
let toastTimer: number = 0;
let typingTimer: number = 0;
let searchTimer: number = 0;
let readyTimer: number = 0;
let trackingPointer: boolean = false;

function el<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as unknown as T;
}

function errText(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function esc(value: string): string {
  return value
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;')
    .split('\'').join('&#39;');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function formatSize(bytes: number): string {
  if (bytes <= 0) {
    return '';
  }
  if (bytes >= 1024 * 1024 * 1024) {
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }
  if (bytes >= 1024 * 1024) {
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }
  if (bytes >= 1024) {
    return (bytes / 1024).toFixed(0) + ' KB';
  }
  return bytes + ' B';
}

function pad(value: number): string {
  return value < 10 ? '0' + value : '' + value;
}

function dateTimeText(timestamp: number): string {
  if (!timestamp) {
    return '';
  }
  const date = new Date(timestamp);
  return date.getFullYear() + '.' + pad(date.getMonth() + 1) + '.' + pad(date.getDate()) +
    ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function showToast(text: string, duration: number = 2600): void {
  const toast = el<HTMLDivElement>('toast');
  toast.textContent = text;
  toast.classList.add('show');
  if (toastTimer) {
    clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout((): void => {
    toast.classList.remove('show');
  }, duration);
}

function setStatus(text: string): void {
  el<HTMLSpanElement>('shelf-status').textContent = text;
}

function currentFraction(): number {
  if (readerKind === 'pdf' || readerKind === 'comic') {
    return totalPages > 1 ? clamp((currentPage - 1) / (totalPages - 1), 0, 1) : 0;
  }
  return clamp(progress, 0, 1);
}

/* ------------------------------ theme ------------------------------ */

function applyTheme(): void {
  const theme = settingsStore.reader.theme || 'paper';
  document.documentElement.setAttribute('data-theme', theme);
  const style = getComputedStyle(document.documentElement);
  const bg = style.getPropertyValue('--bg').trim() || '#fbf8f1';
  const fg = style.getPropertyValue('--fg').trim() || '#2c2925';
  Native.setTheme(bg, fg, theme !== 'night');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', bg);
  }
}

/* ------------------------------ shelf ------------------------------ */

function updateTabs(): void {
  const tabs = document.querySelectorAll<HTMLButtonElement>('#source-tabs .tab');
  for (let i = 0; i < tabs.length; i++) {
    tabs[i].classList.toggle('active', tabs[i].dataset.source === activeSource);
  }
  const localCount = store.bySource(BookSource.LOCAL).length;
  const cloudCount = store.bySource(BookSource.JIANGUOYUN).length;
  el<HTMLSpanElement>('count-local').textContent = String(localCount);
  el<HTMLSpanElement>('count-cloud').textContent = String(cloudCount);
}

function bookMatches(book: LibraryBook, query: string): boolean {
  if (query.length === 0) {
    return true;
  }
  const needle = query.toLowerCase();
  return book.title.toLowerCase().indexOf(needle) >= 0 ||
    book.author.toLowerCase().indexOf(needle) >= 0;
}

function placeholderLetter(book: LibraryBook): string {
  const title = book.title.trim();
  return title.length > 0 ? title.charAt(0) : '书';
}

function coverHtml(book: LibraryBook): string {
  // No synchronous JNI exists() per cover per render. The placeholder span
  // always renders underneath the image; failed loads are recorded in memory
  // (short TTL) and hidden by the delegated capture-phase error handler.
  const placeholder = '<span class="placeholder">' + esc(placeholderLetter(book)) + '</span>';
  if (book.coverPath.length > 0) {
    const failedAt = coverFailureCache.get(book.coverPath) || 0;
    if (failedAt === 0 || Date.now() - failedAt >= COVER_RETRY_TTL_MS) {
      const src = Native.fileUrl(book.coverPath);
      return '<div class="cover">' + placeholder +
        '<img src="' + esc(src) + '" alt="" loading="lazy" data-cover-path="' + esc(book.coverPath) + '" ' +
        'style="position:absolute;left:0;top:0;object-position:top"/></div>';
    }
  }
  return '<div class="cover">' + placeholder + '</div>';
}

function recordCoverLoadFailure(target: EventTarget | null): void {
  if (!target || !(target instanceof HTMLImageElement)) {
    return;
  }
  const coverPath = target.dataset.coverPath || '';
  if (coverPath.length > 0) {
    coverFailureCache.set(coverPath, Date.now());
    while (coverFailureCache.size > 500) {
      const oldest = coverFailureCache.keys().next();
      if (oldest.done) {
        break;
      }
      coverFailureCache.delete(oldest.value);
    }
  }
  // Placeholder underneath remains visible; remove broken image element.
  target.remove();
}

function renderShelf(): void {
  updateTabs();
  const list = el<HTMLDivElement>('book-list');
  const scrollTop = list.scrollTop;
  const books = store.bySource(activeSource).filter((book: LibraryBook): boolean => bookMatches(book, shelfQuery));
  if (books.length === 0) {
    const hint = shelfQuery.length > 0
      ? '没有找到匹配「' + esc(shelfQuery) + '」的书。'
      : (activeSource === BookSource.JIANGUOYUN
        ? '坚果云书架还是空的。<br/>可以导入本机书籍后上传，或者同步云端已有的书。'
        : '本机书架还是空的。<br/>导入 TXT、EPUB、PDF 等文件开始阅读。');
    list.innerHTML = '<div class="empty-shelf">' +
      '<div class="big">' + (shelfQuery.length > 0 ? '没有结果' : '书架空空') + '</div>' +
      '<p>' + hint + '</p>' +
      (shelfQuery.length > 0 ? '' : '<p><button class="text-btn empty-import-inline">导入书籍</button></p>') +
      '</div>';
  } else {
    let html = '';
    for (let i = 0; i < books.length; i++) {
      const book = books[i];
      const percent = Math.round(clamp(book.displayProgress(), 0, 1) * 100);
      const author = book.author.trim().length > 0 ? book.author.trim() : '未知作者';
      const current = currentBook !== null && currentBook.id === book.id;
      html += '<div class="book' + (current ? ' current' : '') + '" data-id="' + esc(book.id) + '" role="button">' +
        coverHtml(book) +
        '<div class="book-info">' +
        '<div class="book-title">' + esc(book.title) + '</div>' +
        '<div class="book-meta">' + esc(book.format) + ' · ' + esc(author) + '</div>' +
        '<div class="book-progress"><i style="width:' + percent + '%"></i></div>' +
        '</div>' +
        '<button class="book-more" title="更多">⋯</button>' +
        '</div>';
    }
    list.innerHTML = html;
  }
  list.scrollTop = scrollTop;
  updateFooter();
}

function updateFooter(): void {
  if (statusOverride.length > 0) {
    setStatus(statusOverride);
    return;
  }
  const total = store.books.length;
  const lastSync = settingsStore.sync.lastSyncAt;
  const syncText = lastSync > 0 ? '上次同步 ' + dateTimeText(lastSync) : '尚未同步';
  setStatus('共 ' + total + ' 本 · ' + syncText);
}

function updateCurrentShelfProgress(): void {
  if (currentBook === null) {
    return;
  }
  const rows = document.querySelectorAll<HTMLDivElement>('#book-list .book');
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].dataset.id === currentBook.id) {
      const bar = rows[i].querySelector<HTMLElement>('.book-progress i');
      if (bar) {
        bar.style.width = Math.round(clamp(currentBook.displayProgress(), 0, 1) * 100) + '%';
      }
      break;
    }
  }
}

/* ------------------------------ sheets ------------------------------ */

function openSheet(title: string, html: string, after?: () => void): void {
  el<HTMLHeadingElement>('sheet-title').textContent = title;
  const body = el<HTMLDivElement>('sheet-body');
  body.innerHTML = html;
  body.scrollTop = 0;
  el<HTMLDivElement>('sheet-mask').classList.remove('hidden');
  if (after) {
    after();
  }
}

function closeSheet(): void {
  el<HTMLDivElement>('sheet-mask').classList.add('hidden');
  el<HTMLDivElement>('sheet-body').innerHTML = '';
}

function showImportSheet(): void {
  openSheet('导入书籍',
    '<div class="sheet-action" data-import="local"><span>导入到本机书架' +
    '<span class="hint">文件会复制到 App 的私有目录，卸载 App 后一并删除。</span></span></div>' +
    '<div class="sheet-action" data-import="jianguoyun"><span>导入到坚果云书架' +
    '<span class="hint">先复制到本机，同步时再上传成云端书籍。</span></span></div>' +
    '<p class="field"><span class="note">支持 TXT、EPUB、PDF、MOBI、AZW、AZW3、FB2、CBZ、Markdown、RTF、DOCX。' +
    '扫描版 PDF 只能按页阅读，无法提取文字。</span></p>',
    (): void => {
      const rows = document.querySelectorAll<HTMLElement>('#sheet-body [data-import]');
      for (let i = 0; i < rows.length; i++) {
        rows[i].addEventListener('click', (): void => {
          const source = rows[i].dataset.import || BookSource.LOCAL;
          importSource = source;
          closeSheet();
          try {
            Native.importBooks(source);
          } catch (error) {
            showToast('无法打开文件选择器：' + errText(error));
          }
        });
      }
    });
}

function showTypographySheet(): void {
  const reader = settingsStore.reader;
  const themeNames: string[] = ['paper', 'sepia', 'green', 'night'];
  const themeLabels: string[] = ['纸白', '米黄', '浅绿', '夜间'];
  const fontNames: string[] = ['serif', 'sans', 'kai', 'system'];
  const fontLabels: string[] = ['宋体', '黑体', '楷体', '系统'];
  let themeHtml = '';
  for (let i = 0; i < themeNames.length; i++) {
    themeHtml += '<button class="theme-chip' + (reader.theme === themeNames[i] ? ' active' : '') +
      '" data-theme="' + themeNames[i] + '">' + themeLabels[i] + '</button>';
  }
  let fontHtml = '';
  for (let i = 0; i < fontNames.length; i++) {
    fontHtml += '<button class="chip' + (reader.fontFamily === fontNames[i] ? ' active' : '') +
      '" data-font="' + fontNames[i] + '">' + fontLabels[i] + '</button>';
  }
  const modeHtml = '<button class="chip' + (reader.pageMode === 'paged' ? ' active' : '') +
    '" data-mode="paged">翻页</button>' +
    '<button class="chip' + (reader.pageMode === 'scroll' ? ' active' : '') +
    '" data-mode="scroll">滚动</button>';
  const columnsHtml = '<button class="chip' + (reader.columns === 'auto' ? ' active' : '') +
    '" data-columns="auto">自动</button>' +
    '<button class="chip' + (reader.columns === 'one' ? ' active' : '') +
    '" data-columns="one">单栏</button>' +
    '<button class="chip' + (reader.columns === 'two' ? ' active' : '') +
    '" data-columns="two">双栏</button>';
  openSheet('阅读设置',
    '<div class="slider-row"><label>字号</label>' +
    '<input id="set-size" type="range" min="15" max="34" step="1" value="' + reader.fontSize + '"/>' +
    '<span class="value" id="set-size-value">' + reader.fontSize + ' px</span></div>' +
    '<div class="slider-row"><label>行距</label>' +
    '<input id="set-height" type="range" min="1.4" max="2.4" step="0.1" value="' + reader.lineHeight + '"/>' +
    '<span class="value" id="set-height-value">' + reader.lineHeight.toFixed(1) + '</span></div>' +
    '<div class="slider-row"><label>页边距</label>' +
    '<input id="set-margin" type="range" min="0.03" max="0.16" step="0.01" value="' + reader.margin + '"/>' +
    '<span class="value" id="set-margin-value">' + Math.round(reader.margin * 100) + '%</span></div>' +
    '<div class="section-title">主题</div><div class="chip-row" id="theme-row">' + themeHtml + '</div>' +
    '<div class="section-title">字体</div><div class="chip-row" id="font-row">' + fontHtml + '</div>' +
    '<div class="section-title">翻页方式</div><div class="chip-row" id="mode-row">' + modeHtml + '</div>' +
    '<div class="section-title">分栏</div><div class="chip-row" id="columns-row">' + columnsHtml + '</div>' +
    '<div class="row-between" style="margin-top:18px"><span class="label">出版方样式' +
    '<span class="hint">按书里的 CSS 排版，重开本书后生效。</span></span>' +
    '<button class="switch' + (reader.publisherStyles ? ' on' : '') + '" id="set-publisher"></button></div>' +
    '<div class="row-between" style="margin-top:14px"><span class="label">显示底部进度条</span>' +
    '<button class="switch' + (reader.showProgress ? ' on' : '') + '" id="set-progress"></button></div>' +
    '<div class="sheet-buttons" style="margin-top:20px"><button class="primary" id="set-done">完成</button></div>',
    (): void => {
      bindTypographyControls();
    });
}

function bindTypographyControls(): void {
  const reader = settingsStore.reader;
  const size = el<HTMLInputElement>('set-size');
  const height = el<HTMLInputElement>('set-height');
  const margin = el<HTMLInputElement>('set-margin');
  size.addEventListener('input', (): void => {
    reader.fontSize = Number(size.value) || 20;
    el<HTMLSpanElement>('set-size-value').textContent = reader.fontSize + ' px';
    scheduleTypography();
  });
  height.addEventListener('input', (): void => {
    reader.lineHeight = Number(height.value) || 1.8;
    el<HTMLSpanElement>('set-height-value').textContent = reader.lineHeight.toFixed(1);
    scheduleTypography();
  });
  margin.addEventListener('input', (): void => {
    reader.margin = Number(margin.value) || 0.08;
    el<HTMLSpanElement>('set-margin-value').textContent = Math.round(reader.margin * 100) + '%';
    scheduleTypography();
  });
  size.addEventListener('change', (): void => {
    settingsStore.saveReader();
  });
  height.addEventListener('change', (): void => {
    settingsStore.saveReader();
  });
  margin.addEventListener('change', (): void => {
    settingsStore.saveReader();
  });

  const themes = document.querySelectorAll<HTMLElement>('#theme-row .theme-chip');
  for (let i = 0; i < themes.length; i++) {
    themes[i].addEventListener('click', (): void => {
      reader.theme = themes[i].dataset.theme || 'paper';
      markActive(themes, reader.theme, 'theme');
      settingsStore.saveReader();
      applyTheme();
      applyReaderTypography();
    });
  }
  const fonts = document.querySelectorAll<HTMLElement>('#font-row .chip');
  for (let i = 0; i < fonts.length; i++) {
    fonts[i].addEventListener('click', (): void => {
      reader.fontFamily = fonts[i].dataset.font || 'serif';
      markActive(fonts, reader.fontFamily, 'font');
      settingsStore.saveReader();
      applyReaderTypography();
    });
  }
  const modes = document.querySelectorAll<HTMLElement>('#mode-row .chip');
  for (let i = 0; i < modes.length; i++) {
    modes[i].addEventListener('click', (): void => {
      reader.pageMode = modes[i].dataset.mode || 'paged';
      markActive(modes, reader.pageMode, 'mode');
      settingsStore.saveReader();
      applyReaderMode();
    });
  }
  const columns = document.querySelectorAll<HTMLElement>('#columns-row .chip');
  for (let i = 0; i < columns.length; i++) {
    columns[i].addEventListener('click', (): void => {
      reader.columns = columns[i].dataset.columns || 'auto';
      markActive(columns, reader.columns, 'columns');
      settingsStore.saveReader();
      applyReaderMode();
    });
  }
  el<HTMLButtonElement>('set-publisher').addEventListener('click', (event: Event): void => {
    const target = event.currentTarget as HTMLButtonElement;
    reader.publisherStyles = !reader.publisherStyles;
    target.classList.toggle('on', reader.publisherStyles);
    settingsStore.saveReader();
    if (readerKind === 'html' && currentBook !== null) {
      const book = currentBook;
      closeSheet();
      showToast('正在按新的样式重新排版…');
      openBook(book);
    }
  });
  el<HTMLButtonElement>('set-progress').addEventListener('click', (event: Event): void => {
    const target = event.currentTarget as HTMLButtonElement;
    reader.showProgress = !reader.showProgress;
    target.classList.toggle('on', reader.showProgress);
    settingsStore.saveReader();
    el<HTMLDivElement>('reader-bottom').classList.toggle('hidden', !reader.showProgress);
  });
  el<HTMLButtonElement>('set-done').addEventListener('click', (): void => {
    closeSheet();
  });
}

function markActive(nodes: NodeListOf<HTMLElement>, value: string, key: string): void {
  for (let i = 0; i < nodes.length; i++) {
    nodes[i].classList.toggle('active', nodes[i].dataset[key] === value);
  }
}

function scheduleTypography(): void {
  if (typingTimer) {
    clearTimeout(typingTimer);
  }
  typingTimer = window.setTimeout((): void => {
    applyReaderTypography();
  }, 180);
}

function applyReaderTypography(): void {
  if (readerKind !== 'html') {
    return;
  }
  const reader = settingsStore.reader;
  pagerCall('setTypography', reader.fontSize, reader.lineHeight, reader.margin,
    reader.theme, reader.fontFamily);
}

function applyReaderMode(): void {
  if (readerKind !== 'html') {
    return;
  }
  const reader = settingsStore.reader;
  pagerCall('setMode', reader.pageMode === 'scroll' ? 'scroll' : 'paged', reader.columns);
}

function showSyncSheet(): void {
  const config = settingsStore.sync;
  openSheet('WebDAV 同步', buildSyncPanelHtml({
    server: config.server,
    username: config.username,
    password: config.password,
    autoSync: config.autoSync,
    namespace: config.namespace
  }), (): void => {
    bindSyncControls();
  });
}

function bindSyncControls(): void {
  const auto = el<HTMLButtonElement>('sync-auto');
  auto.addEventListener('click', (): void => {
    auto.classList.toggle('on');
  });
  const chips = document.querySelectorAll<HTMLElement>('#sheet-body [data-namespace]');
  for (let i = 0; i < chips.length; i++) {
    chips[i].addEventListener('click', (): void => {
      for (let j = 0; j < chips.length; j++) {
        chips[j].classList.remove('active');
      }
      chips[i].classList.add('active');
      const note = document.querySelector<HTMLElement>('#sheet-body [data-namespace-note]');
      if (note) {
        const value = chips[i].dataset.namespace || SyncNamespace.EASYREAD;
        note.textContent = (value === SyncNamespace.ZENREADER ? 'ZenReader/v1' : 'EasyRead') +
          '，不存在时自动创建。';
      }
    });
  }
  el<HTMLButtonElement>('sync-save').addEventListener('click', (): void => {
    if (saveSyncForm()) {
      showToast('同步设置已保存');
    }
  });
  el<HTMLButtonElement>('sync-test').addEventListener('click', (): void => {
    testSyncConnection();
  });
  const rows = document.querySelectorAll<HTMLElement>('#sheet-body [data-sync]');
  for (let i = 0; i < rows.length; i++) {
    rows[i].addEventListener('click', (): void => {
      if (!saveSyncForm()) {
        return;
      }
      const mode = rows[i].dataset.sync || 'both';
      closeSheet();
      runSync(mode);
    });
  }
  const cleanup = document.querySelector<HTMLElement>('#sheet-body [data-sync-cleanup]');
  if (cleanup) {
    cleanup.addEventListener('click', (): void => {
      cleanupCloudOrphans();
    });
  }
  const clearCredentials = document.getElementById('sync-clear-credentials');
  if (clearCredentials) {
    clearCredentials.addEventListener('click', (): void => {
      settingsStore.clearPassword();
      showToast('已清除本机保存的同步凭据');
      showSyncSheet();
    });
  }
}

/**
 * Removes cloud files that only deleted books still reference.
 *
 * The settings are saved first so the cleanup talks to the account the panel
 * shows, and a failing cleanup keeps them.
 */
async function cleanupCloudOrphans(): Promise<void> {
  if (cleanupRunning || syncRunning) {
    showToast('正在同步中，请稍后再试');
    return;
  }
  if (!saveSyncForm()) {
    return;
  }
  const note = el<HTMLSpanElement>('sync-note');
  const row = document.querySelector<HTMLElement>('#sheet-body [data-sync-cleanup]');
  cleanupRunning = true;
  if (row) {
    row.classList.add('busy');
  }
  if (note) {
    note.textContent = '正在检查云端残留文件…';
  }
  try {
    const removed = await syncService.cleanupOrphans();
    const text = removed > 0 ? '已清理 ' + removed + ' 个残留文件' : '没有需要清理的残留文件';
    if (note) {
      note.textContent = text;
    }
    showToast(text);
  } catch (error) {
    const text = '清理失败：' + errText(error);
    if (note) {
      note.textContent = text;
    }
    showToast(text, 5000);
  } finally {
    cleanupRunning = false;
    if (row) {
      row.classList.remove('busy');
    }
  }
}

/**
 * Reads the sync form.
 *
 * The password field is empty when the user did not type anything, which
 * means "keep the stored password" - the stored password is never written
 * into the field, so it cannot be read back from the DOM.
 */
function readSyncForm(): { server: string; username: string; password: string; autoSync: boolean; namespace: string } {
  const auto = el<HTMLButtonElement>('sync-auto');
  const selected = document.querySelector<HTMLElement>('#sheet-body [data-namespace].active');
  const namespace = selected && selected.dataset.namespace === SyncNamespace.ZENREADER
    ? SyncNamespace.ZENREADER
    : SyncNamespace.EASYREAD;
  return {
    server: el<HTMLInputElement>('sync-server').value.trim(),
    username: el<HTMLInputElement>('sync-user').value.trim(),
    password: el<HTMLInputElement>('sync-password').value,
    autoSync: auto.classList.contains('on'),
    namespace: namespace
  };
}

/**
 * Saves the sync form.
 *
 * An empty password field keeps the password that is already stored; only a
 * typed password replaces it. Clearing the credentials is an explicit action
 * in the panel.
 */
function saveSyncForm(): boolean {
  const values = readSyncForm();
  const config = settingsStore.sync;
  const blocked = explainServerUrl(values.server);
  if (blocked.length > 0) {
    showToast(blocked, 5000);
    return false;
  }
  const plan = planSyncForm({
    server: values.server,
    username: values.username,
    password: values.password,
    autoSync: values.autoSync,
    namespace: values.namespace
  }, config.password);
  if (!plan.ok) {
    showToast(plan.error);
    return false;
  }
  config.server = values.server;
  config.username = values.username;
  config.password = plan.password;
  config.autoSync = values.autoSync;
  config.namespace = values.namespace;
  settingsStore.saveSync();
  return true;
}

async function testSyncConnection(): Promise<void> {
  const note = el<HTMLSpanElement>('sync-note');
  const values = readSyncForm();
  const password = values.password.length > 0 ? values.password : settingsStore.sync.password;
  if (values.username.length === 0 || password.length === 0) {
    note.textContent = '请先填写账号和应用密码。';
    return;
  }
  note.textContent = '正在连接 WebDAV 服务器…';
  try {
    const client = new WebDavClient(values.server, values.username, password, values.namespace);
    const count = await client.testConnection();
    note.textContent = '连接成功，云端现有 ' + count + ' 个快照。';
  } catch (error) {
    note.textContent = '连接失败：' + errText(error);
  }
}

/* ------------------------------ reader ------------------------------ */

function pager(): any {
  const frame = document.getElementById('reader-frame') as HTMLIFrameElement | null;
  if (!frame) {
    return null;
  }
  const win = frame.contentWindow as any;
  if (!win || !win.easyreadPager) {
    return null;
  }
  return win.easyreadPager;
}

function pagerCall(name: string, ...args: unknown[]): any {
  const target = pager();
  if (!target || typeof target[name] !== 'function') {
    return null;
  }
  try {
    return target[name].apply(target, args);
  } catch (error) {
    return null;
  }
}

function showOverlay(message: string, error: boolean = false, showAction: boolean = false): void {
  el<HTMLDivElement>('reader-overlay').classList.remove('hidden');
  el<HTMLDivElement>('overlay-spinner').classList.toggle('hidden', error);
  const text = el<HTMLDivElement>('overlay-message');
  text.textContent = message;
  text.classList.toggle('error', error);
  el<HTMLButtonElement>('overlay-action').classList.toggle('hidden', !showAction);
}

function hideOverlay(): void {
  el<HTMLDivElement>('reader-overlay').classList.add('hidden');
}

function setBarVisibility(kind: ReaderKind): void {
  el<HTMLButtonElement>('btn-search').classList.toggle('hidden', kind !== 'html');
  el<HTMLButtonElement>('btn-type').classList.toggle('hidden', kind !== 'html');
  el<HTMLButtonElement>('btn-spread').classList.toggle('hidden', kind !== 'comic');
  el<HTMLDivElement>('reader-bottom').classList.toggle('hidden', !settingsStore.reader.showProgress);
}

function armReadyTimeout(): void {
  if (readyTimer) {
    clearTimeout(readyTimer);
  }
  readyTimer = window.setTimeout((): void => {
    if (readerKind === 'html' && !el<HTMLDivElement>('reader-overlay').classList.contains('hidden')) {
      showOverlay('正文排版没有响应。可以返回书架，再打开一次。', true, true);
    }
  }, 20000);
}

function chapterIndexAt(value: number): number {
  if (chapters.length === 0) {
    return -1;
  }
  let found = -1;
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].progress <= value + 0.0001) {
      found = i;
    } else {
      break;
    }
  }
  if (found < 0) {
    found = 0;
  }
  return found;
}

function updateHeading(): void {
  if (currentBook === null) {
    return;
  }
  el<HTMLDivElement>('reader-title').textContent = currentBook.title;
  const chapter = el<HTMLDivElement>('reader-chapter');
  if (readerKind === 'pdf') {
    chapter.textContent = 'PDF · 第 ' + currentPage + ' / ' + Math.max(totalPages, 1) + ' 页';
    return;
  }
  if (readerKind === 'comic') {
    chapter.textContent = comicLabel.length > 0 ? comicLabel : '漫画';
    return;
  }
  const index = chapterIndexAt(progress);
  if (index >= 0 && chapters[index].title.trim().length > 0) {
    chapter.textContent = chapters[index].title;
  } else if (currentBook.author.trim().length > 0) {
    chapter.textContent = currentBook.author.trim();
  } else {
    chapter.textContent = currentPage + ' / ' + Math.max(totalPages, 1) + ' 页';
  }
}

function pageLabelText(): string {
  if (readerKind === 'pdf') {
    return totalPages > 0 ? '第 ' + currentPage + ' / ' + totalPages + ' 页' : '–';
  }
  if (readerKind === 'comic') {
    return comicLabel.length > 0 ? comicLabel : (totalPages > 0 ? currentPage + ' / ' + totalPages : '–');
  }
  if (readerKind === 'html' && totalPages > 0) {
    return currentPage + ' / ' + totalPages + ' 页';
  }
  return currentPage > 0 ? '第 ' + currentPage + ' 页' : '–';
}

function setProgressVisual(fraction: number): void {
  const percent = Math.round(clamp(fraction, 0, 1) * 100);
  el<HTMLElement>('progress-fill').style.width = percent + '%';
  el<HTMLElement>('progress-thumb').style.left = percent + '%';
  el<HTMLSpanElement>('percent-label').textContent = percent + '%';
}

function updateChrome(): void {
  el<HTMLSpanElement>('page-label').textContent = pageLabelText();
  setProgressVisual(currentFraction());
}

function recordPosition(value: number, page: number, pages: number, locator: string): void {
  if (currentBook === null) {
    return;
  }
  const clamped = clamp(value, 0, 1);
  progress = clamped;
  currentPage = Math.max(page, 1);
  totalPages = Math.max(pages, 0);
  if (locator.length > 0) {
    currentLocator = locator;
    currentSnippet = locator;
  }
  updateChrome();
  updateHeading();
  const changed = Math.abs(clamped - lastRecorded) > 0.0001;
  lastRecorded = clamped;
  if (!changed) {
    return;
  }
  const book = currentBook;
  book.progress = clamped;
  book.textProgress = clamped;
  book.zenPercent = -1;
  const anchor = readerKind === 'html' ? currentLocator : '';
  if (anchor.length > 0) {
    book.locatorText = anchor;
    book.locatorProgress = clamped;
  }
  store.updateProgress(book.id, clamped, clamped, anchor, clamped, true);
  updateCurrentShelfProgress();
}

function flushPosition(): void {
  if (currentBook === null || readerKind === 'none') {
    return;
  }
  const anchor = readerKind === 'html' ? currentLocator : '';
  store.updateProgress(currentBook.id, progress, progress, anchor, progress, true);
  store.flush();
}

function setReaderVisible(visible: boolean): void {
  el<HTMLElement>('reader').classList.toggle('hidden', !visible);
  el<HTMLElement>('empty-stage').classList.toggle('hidden', visible);
}

async function openBook(selected: LibraryBook): Promise<void> {
  const stored = store.find(selected.id);
  const book = stored !== null ? stored : selected;
  if (currentBook !== null || readerKind !== 'none') {
    closeReader();
  }
  const token = ++openToken;
  currentBook = book;
  preparedBook = null;
  readerKind = 'none';
  chapters = [];
  currentPage = 1;
  totalPages = 0;
  progress = clamp(book.syncedPosition(), 0, 1);
  lastRecorded = progress;
  currentLocator = book.locatorText;
  currentSnippet = book.locatorText;
  comicLabel = '';
  pdfState = null;
  comicState = null;
  closeSearch(true);
  closeDrawer();
  closeSheet();
  el<HTMLDivElement>('reader-frame').classList.add('hidden');
  el<HTMLDivElement>('pdf-view').classList.add('hidden');
  el<HTMLDivElement>('comic-view').classList.add('hidden');
  el<HTMLDivElement>('pdf-view').innerHTML = '';
  el<HTMLDivElement>('comic-view').innerHTML = '';
  setReaderVisible(true);
  document.body.classList.add('reading');
  el<HTMLDivElement>('reader-title').textContent = book.title;
  el<HTMLDivElement>('reader-chapter').textContent = '正在准备…';
  setBarVisibility('none');
  updateChrome();
  showOverlay('正在准备《' + book.title + '》…');
  Native.keepScreenOn(true);
  Native.setImmersive(false);
  store.lastOpenedId = book.id;
  store.scheduleSave();
  renderShelf();
  await new Promise<void>((resolve: () => void): void => {
    setTimeout(resolve, 40);
  });
  if (token !== openToken) {
    return;
  }
  let prepared: PreparedBook;
  openingInProgress = true;
  try {
    prepared = await bookService.prepare(book, settingsStore.reader);
  } catch (error) {
    if (token === openToken) {
      el<HTMLDivElement>('reader-chapter').textContent = '';
      showOverlay('打开失败：' + errText(error), true, true);
    }
    return;
  } finally {
    openingInProgress = false;
  }
  if (token !== openToken) {
    return;
  }
  if (prepared.error.length > 0) {
    el<HTMLDivElement>('reader-chapter').textContent = '';
    setBarVisibility('none');
    showOverlay(prepared.error, true, true);
    return;
  }
  preparedBook = prepared;
  if (prepared.encodingWarning && !encodingWarnedBookIds.has(book.id)) {
    encodingWarnedBookIds.add(book.id);
    showToast(prepared.encodingWarning, 4200);
  }
  chapters = prepared.chapters;
  totalPages = prepared.pageCount;
  if (prepared.kind === 'html') {
    readerKind = 'html';
    setBarVisibility('html');
    const frame = el<HTMLIFrameElement>('reader-frame');
    frame.classList.remove('hidden');
    el<HTMLDivElement>('pdf-view').classList.add('hidden');
    el<HTMLDivElement>('comic-view').classList.add('hidden');
    showOverlay('正在排版…');
    armReadyTimeout();
    frame.src = prepared.url + '?v=' + Date.now();
    updateHeading();
    updateChrome();
    return;
  }
  if (prepared.kind === 'pdf') {
    readerKind = 'pdf';
    setBarVisibility('pdf');
    el<HTMLDivElement>('pdf-view').classList.remove('hidden');
    applyThemeToStage();
    pdfState = {
      book: book,
      pages: prepared.pages,
      index: 0,
      token: 0,
      width: 0,
      cache: new Map<number, string>(),
      prefetching: new Set<number>()
    };
    const target = prepared.pages > 1 ? Math.round(progress * (prepared.pages - 1)) : 0;
    await showPdfPage(target);
    return;
  }
  if (prepared.kind === 'comic') {
    readerKind = 'comic';
    setBarVisibility('comic');
    el<HTMLDivElement>('comic-view').classList.remove('hidden');
    const wide = window.innerWidth > window.innerHeight && window.innerWidth >= 700;
    comicState = {
      book: book,
      pages: prepared.pages,
      index: 0,
      twoPage: wide,
      token: 0
    };
    el<HTMLButtonElement>('btn-spread').textContent = wide ? '单页' : '双页';
    const target = prepared.pages > 1 ? Math.round(progress * (prepared.pages - 1)) : 0;
    await showComicPage(target);
  }
}

function applyThemeToStage(): void {
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  const views = document.querySelectorAll<HTMLElement>('.pdf-view, .comic-view');
  for (let i = 0; i < views.length; i++) {
    views[i].style.background = bg;
  }
}

function closeReader(): void {
  if (currentBook === null && readerKind === 'none') {
    return;
  }
  flushPosition();
  if (currentBook !== null && (readerKind === 'pdf' || readerKind === 'comic')) {
    // The rendered pages are dropped when the reader closes, so they cannot
    // pile up in the app cache.
    bookService.releaseReaderCaches(currentBook);
  }
  pdfState = null;
  comicState = null;
  if (readyTimer) {
    clearTimeout(readyTimer);
    readyTimer = 0;
  }
  const frame = el<HTMLIFrameElement>('reader-frame');
  frame.classList.add('hidden');
  frame.removeAttribute('src');
  el<HTMLDivElement>('pdf-view').innerHTML = '';
  el<HTMLDivElement>('comic-view').innerHTML = '';
  setReaderVisible(false);
  document.body.classList.remove('reading');
  currentBook = null;
  preparedBook = null;
  readerKind = 'none';
  chapters = [];
  currentPage = 1;
  totalPages = 0;
  progress = 0;
  currentLocator = '';
  currentSnippet = '';
  comicLabel = '';
  hideOverlay();
  closeDrawer();
  closeSearch(true);
  closeSheet();
  Native.keepScreenOn(false);
  Native.setImmersive(false);
  renderShelf();
  window.setTimeout(maybeAutoSync, 1200);
}

function toggleSpread(): void {
  if (comicState === null || readerKind !== 'comic') {
    return;
  }
  comicState.twoPage = !comicState.twoPage;
  el<HTMLButtonElement>('btn-spread').textContent = comicState.twoPage ? '单页' : '双页';
  showComicPage(comicState.index);
}

/* ------------------------------ PDF ------------------------------ */

function pdfRenderWidth(): number {
  const box = el<HTMLDivElement>('reader-body').getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const base = box.width > 0 ? box.width : 600;
  return Math.max(320, Math.min(Math.round(base * dpr), 2400));
}

function pdfImage(path: string): Promise<HTMLImageElement | null> {
  return new Promise<HTMLImageElement | null>((resolve: (value: HTMLImageElement | null) => void): void => {
    const img = new Image();
    img.alt = '';
    img.onload = (): void => resolve(img);
    img.onerror = (): void => resolve(null);
    img.src = Native.fileUrl(path);
  });
}

async function showPdfImage(path: string, token: number): Promise<void> {
  const img = await pdfImage(path);
  if (pdfState === null || pdfState.token !== token) {
    return;
  }
  if (img === null) {
    showOverlay('页面图片加载失败', true, true);
    return;
  }
  el<HTMLDivElement>('pdf-view').replaceChildren(img);
  hideOverlay();
}

async function showPdfPage(index: number): Promise<void> {
  const state = pdfState;
  if (state === null || readerKind !== 'pdf') {
    return;
  }
  const target = Math.min(Math.max(Math.round(index), 0), Math.max(state.pages - 1, 0));
  state.index = target;
  currentPage = target + 1;
  totalPages = state.pages;
  const fraction = state.pages > 1 ? target / (state.pages - 1) : 0;
  recordPosition(fraction, currentPage, state.pages, '第 ' + currentPage + ' 页');
  const token = ++state.token;
  const cached = state.cache.get(target);
  if (cached !== undefined) {
    await showPdfImage(cached, token);
  } else {
    if (el<HTMLDivElement>('pdf-view').childElementCount === 0) {
      showOverlay('正在渲染第 ' + currentPage + ' 页…');
    }
    const width = pdfRenderWidth();
    state.width = width;
    let result: Native.PdfPageResult;
    try {
      result = await Native.pdfPage(state.book.path, target, width);
    } catch (error) {
      if (state.token === token) {
        showOverlay('PDF 渲染失败：' + errText(error), true, true);
      }
      return;
    }
    if (state.token !== token || pdfState !== state) {
      return;
    }
    if (!result.ok || !result.path) {
      showOverlay('PDF 渲染失败：' + (result.error || '未知错误'), true, true);
      return;
    }
    state.cache.set(target, result.path);
    await showPdfImage(result.path, token);
  }
  prefetchPdf(target - 1);
  prefetchPdf(target + 1);
}

function prefetchPdf(index: number): void {
  const state = pdfState;
  if (state === null || index < 0 || index >= state.pages) {
    return;
  }
  if (state.cache.has(index) || state.prefetching.has(index)) {
    return;
  }
  state.prefetching.add(index);
  const width = state.width > 0 ? state.width : pdfRenderWidth();
  Native.pdfPage(state.book.path, index, width).then((result: Native.PdfPageResult): void => {
    if (pdfState === state && result.ok && result.path) {
      state.cache.set(index, result.path);
    }
  }).catch((): void => {
  }).finally((): void => {
    state.prefetching.delete(index);
  });
}

/* ------------------------------ comic ------------------------------ */

function comicProgress(index: number, pages: number): number {
  return pages > 1 ? clamp(index / (pages - 1), 0, 1) : 1;
}

async function showComicPage(index: number): Promise<void> {
  const state = comicState;
  if (state === null || readerKind !== 'comic') {
    return;
  }
  let start = Math.min(Math.max(Math.round(index), 0), Math.max(state.pages - 1, 0));
  if (state.twoPage) {
    start = Math.floor(start / 2) * 2;
  }
  state.index = start;
  currentPage = start + 1;
  totalPages = state.pages;
  if (state.twoPage && start + 1 < state.pages) {
    comicLabel = (start + 1) + '–' + (start + 2) + ' / ' + state.pages;
  } else {
    comicLabel = (start + 1) + ' / ' + state.pages;
  }
  const fraction = comicProgress(start, state.pages);
  recordPosition(fraction, currentPage, state.pages, comicLabel);
  const token = ++state.token;
  const indices: number[] = [start];
  if (state.twoPage && start + 1 < state.pages) {
    indices.push(start + 1);
  }
  const paths: HTMLImageElement[] = [];
  if (indices.length === 0) {
    return;
  }
  if (el<HTMLDivElement>('comic-view').childElementCount === 0) {
    showOverlay('正在打开漫画…');
  }
  for (let i = 0; i < indices.length; i++) {
    let result: Native.ComicPageResult;
    try {
      result = await Native.comicPage(state.book.path, indices[i]);
    } catch (error) {
      if (state.token === token) {
        showOverlay('漫画页面读取失败：' + errText(error), true, true);
      }
      return;
    }
    if (state.token !== token || comicState !== state) {
      return;
    }
    if (!result.ok || !result.path) {
      showOverlay('漫画页面读取失败：' + (result.error || '未知错误'), true, true);
      return;
    }
    const img = await pdfImage(result.path);
    if (state.token !== token || comicState !== state) {
      return;
    }
    if (img === null) {
      showOverlay('漫画图片加载失败', true, true);
      return;
    }
    paths.push(img);
  }
  const view = el<HTMLDivElement>('comic-view');
  view.classList.toggle('spread', state.twoPage);
  view.replaceChildren();
  for (let i = 0; i < paths.length; i++) {
    view.appendChild(paths[i]);
  }
  hideOverlay();
  prefetchComic(start + (state.twoPage ? 2 : 1));
  prefetchComic(start + (state.twoPage ? 4 : 2));
}

function prefetchComic(index: number): void {
  const state = comicState;
  if (state === null || index < 0 || index >= state.pages) {
    return;
  }
  Native.comicPage(state.book.path, index).catch((): void => {
  });
}

/* ------------------------------ chapter / marks ------------------------------ */

function currentMarkSnippet(): string {
  const selected = pagerCall('selectionText');
  if (typeof selected === 'string' && selected.trim().length > 0) {
    return selected.trim().substring(0, 120);
  }
  const snippet = pagerCall('currentSnippet');
  if (typeof snippet === 'string' && snippet.trim().length > 0) {
    return snippet.trim().substring(0, 120);
  }
  return currentSnippet.length > 0 ? currentSnippet.substring(0, 120) : positionLabel();
}

function positionLabel(): string {
  if (readerKind === 'pdf') {
    return '第 ' + currentPage + ' 页';
  }
  if (readerKind === 'comic') {
    return comicLabel.length > 0 ? comicLabel : '漫画页';
  }
  return '第 ' + currentPage + ' / ' + Math.max(totalPages, 1) + ' 页';
}

function jumpToChapter(chapter: ReaderChapter): void {
  if (readerKind === 'html') {
    pagerCall('goToAnchor', chapter.anchorId, chapter.locatorText, chapter.progress);
  } else if (readerKind === 'pdf' && chapter.pageIndex >= 0) {
    showPdfPage(chapter.pageIndex);
  } else if (readerKind === 'comic' && chapter.pageIndex >= 0) {
    showComicPage(chapter.pageIndex);
  }
  closeDrawer();
}

function jumpToBookmark(item: BookmarkItem): void {
  if (readerKind === 'html') {
    pagerCall('goToAnchor', '', item.snippet, item.progress);
  } else if (readerKind === 'pdf' && item.pageIndex >= 0) {
    showPdfPage(item.pageIndex);
  } else if (readerKind === 'comic' && item.pageIndex >= 0) {
    showComicPage(item.pageIndex);
  }
  closeDrawer();
}

function openDrawer(panel: DrawerPanel): void {
  if (currentBook === null) {
    return;
  }
  drawerPanel = panel;
  renderDrawer();
  el<HTMLDivElement>('drawer-mask').classList.add('open');
}

function closeDrawer(): void {
  el<HTMLDivElement>('drawer-mask').classList.remove('open');
}

function updateDrawerTabs(): void {
  const tabs = document.querySelectorAll<HTMLButtonElement>('#drawer-tabs .drawer-tab');
  for (let i = 0; i < tabs.length; i++) {
    tabs[i].classList.toggle('active', tabs[i].dataset.panel === drawerPanel);
  }
}

/**
 * Depth of each row in the table of contents, derived from parent and child
 * levels the way the shared parser emits them: volume dividers sit at level 0
 * and their chapters at level 1, while a plain book whose chapters are all at
 * one level stays a flat list with every row at depth 0.
 */
function chapterDisplayDepths(list: ReaderChapter[]): number[] {
  const depths: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < list.length; i++) {
    const level = list[i].level;
    while (stack.length > 0 && list[stack[stack.length - 1]].level >= level) {
      stack.pop();
    }
    depths.push(stack.length === 0 ? 0 : depths[stack[stack.length - 1]] + 1);
    stack.push(i);
  }
  return depths;
}

function renderDrawer(): void {
  updateDrawerTabs();
  const body = el<HTMLDivElement>('drawer-body');
  if (currentBook === null) {
    body.innerHTML = '<div class="drawer-empty">还没有打开书籍。</div>';
    return;
  }
  if (drawerPanel === 'toc') {
    if (chapters.length === 0) {
      body.innerHTML = '<div class="drawer-empty">这本书没有目录信息。PDF 只能按页浏览。</div>';
      return;
    }
    const index = chapterIndexAt(progress);
    const depths = chapterDisplayDepths(chapters);
    let html = '';
    for (let i = 0; i < chapters.length; i++) {
      const chapter = chapters[i];
      const depth = Math.min(depths[i], 3);
      const prefix = depth > 0 ? '<span class="level">' + '·'.repeat(depth) + '</span>' : '';
      const indent = depth > 0 ? ' style="padding-left:' + (depth * 14) + 'px"' : '';
      html += '<div class="chapter-row' + (i === index ? ' current' : '') + '"' + indent + ' data-chapter="' + i + '">' +
        prefix + esc(chapter.title.length > 0 ? chapter.title : '第 ' + (i + 1) + ' 章') + '</div>';
    }
    body.innerHTML = html;
    return;
  }
  const all = bookmarkStore.forBook(currentBook.id);
  const items = drawerPanel === 'notes'
    ? all.filter((item: BookmarkItem): boolean => item.note.trim().length > 0)
    : all;
  if (items.length === 0) {
    body.innerHTML = '<div class="drawer-empty">' +
      (drawerPanel === 'notes' ? '还没有笔记。<br/>在阅读时点击下方「添加笔记」。' : '还没有书签。<br/>可以点击下方「添加书签」记录当前位置。') +
      '</div>';
    return;
  }
  let html = '';
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    html += '<div class="mark-row" data-mark="' + esc(item.id) + '">' +
      '<div class="snippet">' + esc(item.snippet.length > 0 ? item.snippet : '(未记录摘录)') + '</div>' +
      (item.note.length > 0 ? '<div class="note">' + esc(item.note) + '</div>' : '') +
      '<div class="mark-meta"><span>' + dateTimeText(item.createdAt) +
      ' · ' + Math.round(clamp(item.progress, 0, 1) * 100) + '%</span>' +
      '<button class="mark-action" data-mark-action="edit" data-mark-id="' + esc(item.id) + '">编辑</button>' +
      '<button class="mark-action danger" data-mark-action="delete" data-mark-id="' + esc(item.id) + '">删除</button>' +
      '</div></div>';
  }
  body.innerHTML = html;
}

function addBookmark(withNote: boolean): void {
  if (currentBook === null) {
    return;
  }
  const item = new BookmarkItem();
  item.bookId = currentBook.id;
  item.progress = progress;
  item.textProgress = progress;
  item.pageIndex = readerKind === 'pdf' || readerKind === 'comic' ? currentPage - 1 : -1;
  item.snippet = currentMarkSnippet();
  if (!withNote) {
    bookmarkStore.add(item);
    renderDrawer();
    clearMarkSelection();
    showToast('已添加书签');
    return;
  }
  showNoteSheet('添加笔记', '', (note: string): boolean => {
    if (note.trim().length === 0) {
      showToast('笔记内容为空');
      return false;
    }
    item.note = note.trim();
    bookmarkStore.add(item);
    renderDrawer();
    clearMarkSelection();
    showToast('笔记已保存');
    return true;
  });
}

/** Drops the live text selection so the next bookmark starts from a clean state. */
function clearMarkSelection(): void {
  if (readerKind === 'html') {
    pagerCall('clearSelection');
  }
}

function editBookmarkNote(item: BookmarkItem): void {
  showNoteSheet('编辑笔记', item.note, (note: string): boolean => {
    bookmarkStore.updateNote(item.id, note.trim(), item.snippet);
    renderDrawer();
    showToast('笔记已更新');
    return true;
  });
}

function showNoteSheet(title: string, initial: string, onSave: (note: string) => boolean): void {
  openSheet(title,
    '<div class="field"><label>笔记</label>' +
    '<textarea id="note-text" rows="6" placeholder="写下这一页的想法…">' + esc(initial) + '</textarea></div>' +
    '<div class="sheet-buttons" style="margin-top:16px">' +
    '<button id="note-cancel">取消</button><button class="primary" id="note-save">保存</button></div>',
    (): void => {
      const input = el<HTMLTextAreaElement>('note-text');
      input.focus();
      el<HTMLButtonElement>('note-cancel').addEventListener('click', (): void => {
        closeSheet();
      });
      el<HTMLButtonElement>('note-save').addEventListener('click', (): void => {
        if (onSave(input.value)) {
          closeSheet();
        }
      });
    });
}

/* ------------------------------ search ------------------------------ */

function openSearch(): void {
  if (readerKind !== 'html') {
    showToast('当前格式不支持全文搜索');
    return;
  }
  el<HTMLDivElement>('searchbar').classList.remove('hidden');
  Native.keyboardOverlay(true);
  const input = el<HTMLInputElement>('search-input');
  input.focus();
  if (searchQuery.length > 0) {
    pagerCall('find', searchQuery);
  }
}

function closeSearch(silent: boolean): void {
  pagerCall('clearMarks');
  el<HTMLDivElement>('searchbar').classList.add('hidden');
  Native.keyboardOverlay(false);
  searchCount = 0;
  searchIndex = 0;
  el<HTMLSpanElement>('search-count').textContent = '';
  if (!silent) {
    closeSearchKeyboard();
  }
}

function closeSearchKeyboard(): void {
  const input = document.getElementById('search-input') as HTMLInputElement | null;
  if (input) {
    input.blur();
  }
}

function runSearch(query: string): void {
  searchQuery = query;
  if (query.trim().length === 0) {
    pagerCall('clearMarks');
    el<HTMLSpanElement>('search-count').textContent = '';
    return;
  }
  pagerCall('find', query);
}

function updateSearchCount(): void {
  const label = el<HTMLSpanElement>('search-count');
  if (searchCount === 0) {
    label.textContent = searchQuery.length > 0 ? '无结果' : '';
  } else {
    label.textContent = Math.max(searchIndex, 1) + ' / ' + searchCount;
  }
}

/* ------------------------------ progress track ------------------------------ */

function seekFromEvent(event: PointerEvent): number {
  const track = el<HTMLDivElement>('progress-track');
  const rect = track.getBoundingClientRect();
  return clamp((event.clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
}

function seekTo(fraction: number): void {
  if (readerKind === 'html') {
    pagerCall('goToProgress', fraction);
  } else if (readerKind === 'pdf' && pdfState !== null) {
    showPdfPage(Math.round(fraction * Math.max(pdfState.pages - 1, 0)));
  } else if (readerKind === 'comic' && comicState !== null) {
    showComicPage(Math.round(fraction * Math.max(comicState.pages - 1, 0)));
  }
}

/* ------------------------------ book menu ------------------------------ */

function showBookMenu(book: LibraryBook): void {
  const author = book.author.trim().length > 0 ? book.author.trim() : '未知作者';
  const percent = Math.round(clamp(book.displayProgress(), 0, 1) * 100);
  const cloud = book.source === BookSource.JIANGUOYUN;
  openSheet(book.title,
    '<div class="book-detail">' +
    '<div class="detail-row"><span>格式</span><b>' + esc(book.format) + '</b></div>' +
    '<div class="detail-row"><span>作者</span><b>' + esc(author) + '</b></div>' +
    '<div class="detail-row"><span>大小</span><b>' + (formatSize(book.size) || '未知') + '</b></div>' +
    '<div class="detail-row"><span>进度</span><b>' + percent + '%</b></div>' +
    '<div class="detail-row"><span>位置</span><b class="path">' + esc(cloud ? '坚果云书架' : '本机书架') + '</b></div>' +
    '</div>' +
    '<div class="sheet-action" data-book-action="open"><span>打开阅读</span></div>' +
    '<div class="sheet-action" data-book-action="remove"><span>从书架删除' +
    '<span class="hint">' + (cloud ? '删除本机的这份副本，云端书籍不受影响。' : '同时删除 App 私有目录里的书籍文件。') + '</span></span></div>' +
    (cloud ? '<div class="sheet-action danger" data-book-action="cloud-delete"><span>从云端书架删除' +
      '<span class="hint">在云端快照中标记删除；手机上同步后也会移除。</span></span></div>' : ''),
    (): void => {
      const actions = document.querySelectorAll<HTMLElement>('#sheet-body [data-book-action]');
      for (let i = 0; i < actions.length; i++) {
        actions[i].addEventListener('click', (): void => {
          const action = actions[i].dataset.bookAction || '';
          if (action === 'open') {
            closeSheet();
            openBook(book);
          } else if (action === 'remove') {
            confirmRemoveBook(book, false);
          } else if (action === 'cloud-delete') {
            confirmRemoveBook(book, true);
          }
        });
      }
    });
}

function confirmRemoveBook(book: LibraryBook, fromCloud: boolean): void {
  const message = fromCloud
    ? '会新建一个云端删除快照，删除云端上的书籍文件，并移除本机上的这本书。手机同步后也会从书架消失。确定删除《' +
      esc(book.title) + '》吗？'
    : '只删除本机书架和 App 私有目录中的文件，不会影响云端。确定删除《' + esc(book.title) + '》吗？';
  openSheet(fromCloud ? '从云端删除' : '删除书籍',
    '<p class="confirm-text">' + message + '</p>' +
    '<div class="sheet-buttons" style="margin-top:16px"><button id="remove-cancel">取消</button>' +
    '<button class="danger" id="remove-confirm">删除</button></div>',
    (): void => {
      el<HTMLButtonElement>('remove-cancel').addEventListener('click', (): void => {
        closeSheet();
      });
      el<HTMLButtonElement>('remove-confirm').addEventListener('click', (): void => {
        closeSheet();
        if (fromCloud) {
          deleteFromCloud(book);
        } else {
          removeLocalBook(book);
        }
      });
    });
}

function removeLocalBook(book: LibraryBook): void {
  if (currentBook !== null && currentBook.id === book.id) {
    closeReader();
  }
  try {
    bookService.deleteBookData(book);
    bookmarkStore.removeForBook(book.id);
    store.remove(book.id);
    store.flush();
    renderShelf();
    showToast('已删除《' + book.title + '》');
  } catch (error) {
    showToast('删除失败：' + errText(error));
  }
}

async function deleteFromCloud(book: LibraryBook): Promise<void> {
  statusOverride = '正在从云端删除《' + book.title + '》…';
  updateFooter();
  try {
    const snapshot = await syncService.deleteCloudBook(book);
    if (currentBook !== null && currentBook.id === book.id) {
      closeReader();
    }
    bookService.deleteBookData(book);
    bookmarkStore.removeForBook(book.id);
    store.remove(book.id);
    store.flush();
    showToast(snapshot !== null ? '已从云端删除，并创建快照 ' + snapshot : '云端没有找到这本书');
  } catch (error) {
    showToast('云端删除失败：' + errText(error), 5000);
  } finally {
    statusOverride = '';
    renderShelf();
  }
}

/* ------------------------------ sync ------------------------------ */

function cancelRunningSync(fromWatchdog: boolean): void {
  if (!syncRunning) {
    return;
  }
  syncCancelRequested = true;
  try {
    syncService.cancelSync();
  } catch (error) {
  }
  if (fromWatchdog) {
    // Hard reset so a wedged engine cannot lock the shelf forever. Bump the
    // generation token so the old run's finally block cannot clobber new runs.
    syncRunToken += 1;
    if (syncWatchdogTimer) {
      clearTimeout(syncWatchdogTimer);
      syncWatchdogTimer = 0;
    }
    syncRunning = false;
    syncCancelRequested = false;
    statusOverride = '';
    el<HTMLButtonElement>('btn-sync').classList.remove('syncing');
    el<HTMLButtonElement>('btn-sync').title = '坚果云同步';
    renderShelf();
    showToast('同步超时，已自动取消，请稍后重试', 5000);
  } else {
    statusOverride = '正在取消同步…';
    updateFooter();
    showToast('正在取消同步…');
  }
}

async function runSync(mode: string): Promise<void> {
  if (syncRunning) {
    showToast('同步正在进行，可点击左上角同步按钮取消');
    return;
  }
  const config = settingsStore.sync;
  if (config.username.trim().length === 0 || config.password.length === 0) {
    showToast('请先在同步设置里填写坚果云账号和应用密码');
    showSyncSheet();
    return;
  }
  syncRunning = true;
  syncCancelRequested = false;
  const runToken = ++syncRunToken;
  el<HTMLButtonElement>('btn-sync').classList.add('syncing');
  el<HTMLButtonElement>('btn-sync').title = '正在同步，点击取消';
  if (syncWatchdogTimer) {
    clearTimeout(syncWatchdogTimer);
  }
  syncWatchdogTimer = window.setTimeout((): void => {
    if (syncRunning && syncRunToken === runToken) {
      cancelRunningSync(true);
    }
  }, SYNC_WATCHDOG_MS);
  statusOverride = '正在同步…';
  updateFooter();
  try {
    const result: SyncResult = await syncService.sync(
      store.bySource(BookSource.JIANGUOYUN), mode,
      (stage: string, done: number, total: number): void => {
        if (runToken !== syncRunToken) {
          return;
        }
        statusOverride = stage + (total > 0 ? ' ' + done + ' / ' + total : '');
        updateFooter();
      });
    if (runToken !== syncRunToken || syncCancelRequested) {
      if (runToken === syncRunToken) {
        showToast('已取消同步');
      }
      return;
    }
    const parts: string[] = [];
    if (result.uploadedSnapshot.length > 0) {
      parts.push('新快照 ' + result.uploadedSnapshot);
    }
    if (result.pulled > 0) {
      parts.push('更新 ' + result.pulled + ' 本进度');
    }
    if (result.pushed > 0) {
      parts.push('上传 ' + result.pushed + ' 本进度');
    }
    if (result.downloadedBooks > 0) {
      parts.push('下载 ' + result.downloadedBooks + ' 本');
    }
    if (result.uploadedBooks > 0) {
      parts.push('上传 ' + result.uploadedBooks + ' 本');
    }
    if (result.removedBookIds.length > 0) {
      parts.push('移除 ' + result.removedBookIds.length + ' 本');
    }
    if (parts.length === 0) {
      parts.push('没有需要变更的内容');
    }
    showToast('同步完成：' + parts.join('，'), 4200);
    if (result.manifestWarning.length > 0) {
      showToast(result.manifestWarning, 5000);
    }
    if (currentBook !== null && store.find(currentBook.id) === null) {
      closeReader();
    }
  } catch (error) {
    if (runToken === syncRunToken) {
      showToast(syncCancelRequested ? '已取消同步' : '同步失败：' + errText(error), syncCancelRequested ? 2600 : 5200);
    }
  } finally {
    if (runToken === syncRunToken) {
      if (syncWatchdogTimer) {
        clearTimeout(syncWatchdogTimer);
        syncWatchdogTimer = 0;
      }
      syncRunning = false;
      syncCancelRequested = false;
      statusOverride = '';
      el<HTMLButtonElement>('btn-sync').classList.remove('syncing');
      el<HTMLButtonElement>('btn-sync').title = '坚果云同步';
      renderShelf();
      if (currentBook !== null) {
        updateHeading();
      }
    }
  }
}

function maybeAutoSync(): void {
  const config = settingsStore.sync;
  if (syncRunning || !config.autoSync) {
    return;
  }
  // Parsing books is synchronous; a background sync while reading would stall
  // the page turn animations, so it is deferred until the reader is closed.
  if (readerKind !== 'none') {
    return;
  }
  if (config.username.trim().length === 0 || config.password.length === 0) {
    return;
  }
  if (Date.now() - config.lastSyncAt < 5 * 60 * 1000) {
    return;
  }
  if (document.visibilityState !== 'visible') {
    return;
  }
  runSync('both');
}

/* ------------------------------ messages ------------------------------ */

function installMessageListener(): void {
  window.addEventListener('message', (event: MessageEvent): void => {
    const frame = document.getElementById('reader-frame') as HTMLIFrameElement | null;
    if (!frame || event.source !== frame.contentWindow) {
      return;
    }
    let payload: any = event.data;
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch (error) {
        return;
      }
    }
    if (!payload || typeof payload.type !== 'string') {
      return;
    }
    handleReaderMessage(payload);
  });
}

function handleReaderMessage(payload: any): void {
  // Strict whitelist of reader events; never eval or execute payload fields.
  if (payload.type !== 'ready' && payload.type !== 'position' &&
    payload.type !== 'layout' && payload.type !== 'search' && payload.type !== 'mode') {
    return;
  }
  if (payload.type === 'ready') {
    if (readyTimer) {
      clearTimeout(readyTimer);
      readyTimer = 0;
    }
    hideOverlay();
    updateHeading();
    updateChrome();
  } else if (payload.type === 'position') {
    const value = typeof payload.progress === 'number' ? payload.progress : progress;
    const page = typeof payload.page === 'number' ? payload.page : currentPage;
    const pages = typeof payload.pages === 'number' ? payload.pages : totalPages;
    const locator = typeof payload.locator === 'string' ? payload.locator : '';
    recordPosition(value, page, pages, locator);
    const snippet = typeof payload.snippet === 'string' ? payload.snippet : '';
    if (snippet.length > 0) {
      currentSnippet = snippet;
    }
  } else if (payload.type === 'layout') {
    if (typeof payload.page === 'number') {
      currentPage = payload.page;
    }
    if (typeof payload.pages === 'number') {
      totalPages = payload.pages;
    }
    updateChrome();
    updateHeading();
  } else if (payload.type === 'search') {
    searchCount = typeof payload.count === 'number' ? payload.count : 0;
    searchIndex = typeof payload.index === 'number' ? payload.index : 0;
    updateSearchCount();
  }
}

/* ------------------------------ navigation ------------------------------ */

function navigatePdf(step: number): void {
  if (pdfState === null) {
    return;
  }
  const target = pdfState.index + step;
  if (target >= 0 && target < pdfState.pages) {
    showPdfPage(target);
  }
}

function navigateComic(step: number): void {
  if (comicState === null) {
    return;
  }
  const stride = comicState.twoPage ? 2 : 1;
  const target = comicState.index + step * stride;
  if (target >= 0 && target < comicState.pages) {
    showComicPage(target);
  }
}

function bindViewGestures(view: HTMLElement, previous: () => void, next: () => void): void {
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let moved = false;
  view.addEventListener('touchstart', (event: TouchEvent): void => {
    if (event.touches.length !== 1) {
      return;
    }
    const touch = event.touches[0];
    startX = touch.clientX;
    startY = touch.clientY;
    startTime = Date.now();
    moved = false;
  }, { passive: true });
  view.addEventListener('touchmove', (event: TouchEvent): void => {
    if (event.touches.length !== 1) {
      return;
    }
    const touch = event.touches[0];
    if (Math.abs(touch.clientX - startX) > 10 || Math.abs(touch.clientY - startY) > 10) {
      moved = true;
    }
  }, { passive: true });
  view.addEventListener('touchend', (event: TouchEvent): void => {
    if (event.changedTouches.length === 0) {
      return;
    }
    const touch = event.changedTouches[0];
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;
    const elapsed = Date.now() - startTime;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) {
        next();
      } else {
        previous();
      }
      return;
    }
    if (moved || elapsed > 600) {
      return;
    }
    const rect = view.getBoundingClientRect();
    const ratio = (touch.clientX - rect.left) / Math.max(rect.width, 1);
    if (ratio < 0.32) {
      previous();
    } else if (ratio > 0.68) {
      next();
    }
  }, { passive: true });
}

/* ------------------------------ bindings ------------------------------ */

function bindStatic(): void {
  el<HTMLButtonElement>('btn-import').addEventListener('click', (): void => {
    showImportSheet();
  });
  el<HTMLButtonElement>('empty-import').addEventListener('click', (): void => {
    showImportSheet();
  });
  el<HTMLButtonElement>('btn-sync').addEventListener('click', (): void => {
    if (syncRunning) {
      cancelRunningSync(false);
    } else {
      showSyncSheet();
    }
  });
  el<HTMLButtonElement>('btn-sync-settings').addEventListener('click', (): void => {
    showSyncSheet();
  });
  el<HTMLButtonElement>('btn-settings').addEventListener('click', (): void => {
    showTypographySheet();
  });
  el<HTMLButtonElement>('btn-privacy').addEventListener('click', (): void => {
    openSheet('隐私政策', renderPrivacyPolicyHtml(PRIVACY_POLICY_MARKDOWN));
  });

  const search = el<HTMLInputElement>('shelf-search');
  search.addEventListener('input', (): void => {
    shelfQuery = search.value.trim();
    renderShelf();
  });

  el<HTMLDivElement>('source-tabs').addEventListener('click', (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const tab = target.closest('.tab') as HTMLElement | null;
    if (!tab) {
      return;
    }
    activeSource = tab.dataset.source || BookSource.LOCAL;
    renderShelf();
  });

  // Resource load errors do not bubble; capture phase catches cover failures.
  el<HTMLDivElement>('book-list').addEventListener('error', (event: Event): void => {
    recordCoverLoadFailure(event.target);
  }, true);

  el<HTMLDivElement>('book-list').addEventListener('click', (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    if (target.closest('.empty-import-inline')) {
      showImportSheet();
      return;
    }
    const row = target.closest('.book') as HTMLElement | null;
    if (!row) {
      return;
    }
    const book = store.find(row.dataset.id || '');
    if (book === null) {
      return;
    }
    if (target.closest('.book-more')) {
      showBookMenu(book);
      return;
    }
    openBook(book);
  });

  el<HTMLButtonElement>('btn-back').addEventListener('click', (): void => {
    closeReader();
  });
  el<HTMLButtonElement>('btn-toc').addEventListener('click', (): void => {
    openDrawer('toc');
  });
  el<HTMLButtonElement>('btn-marks').addEventListener('click', (): void => {
    openDrawer('marks');
  });
  el<HTMLButtonElement>('btn-search').addEventListener('click', (): void => {
    openSearch();
  });
  el<HTMLButtonElement>('btn-type').addEventListener('click', (): void => {
    showTypographySheet();
  });
  el<HTMLButtonElement>('btn-spread').addEventListener('click', (): void => {
    toggleSpread();
  });
  el<HTMLButtonElement>('overlay-action').addEventListener('click', (): void => {
    closeReader();
  });

  el<HTMLButtonElement>('drawer-close').addEventListener('click', (): void => {
    closeDrawer();
  });
  el<HTMLDivElement>('drawer-mask').addEventListener('click', (event: MouseEvent): void => {
    if (event.target === el<HTMLDivElement>('drawer-mask')) {
      closeDrawer();
    }
  });
  el<HTMLDivElement>('drawer-tabs').addEventListener('click', (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const tab = target.closest('.drawer-tab') as HTMLElement | null;
    if (!tab) {
      return;
    }
    drawerPanel = (tab.dataset.panel as DrawerPanel) || 'toc';
    renderDrawer();
  });
  el<HTMLDivElement>('drawer-body').addEventListener('click', (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const action = target.closest('[data-mark-action]') as HTMLElement | null;
    if (action) {
      const id = action.dataset.markId || '';
      const items = currentBook !== null ? bookmarkStore.forBook(currentBook.id) : [];
      let item: BookmarkItem | null = null;
      for (let i = 0; i < items.length; i++) {
        if (items[i].id === id) {
          item = items[i];
          break;
        }
      }
      if (item === null) {
        return;
      }
      if (action.dataset.markAction === 'edit') {
        editBookmarkNote(item);
      } else if (action.dataset.markAction === 'delete') {
        bookmarkStore.remove(item.id);
        renderDrawer();
        showToast('书签已删除');
      }
      return;
    }
    const mark = target.closest('.mark-row') as HTMLElement | null;
    if (mark) {
      const id = mark.dataset.mark || '';
      const items = currentBook !== null ? bookmarkStore.forBook(currentBook.id) : [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].id === id) {
          jumpToBookmark(items[i]);
          return;
        }
      }
      return;
    }
    const chapterRow = target.closest('.chapter-row') as HTMLElement | null;
    if (chapterRow) {
      const index = Number(chapterRow.dataset.chapter);
      if (!isNaN(index) && index >= 0 && index < chapters.length) {
        jumpToChapter(chapters[index]);
      }
    }
  });
  el<HTMLButtonElement>('btn-add-bookmark').addEventListener('click', (): void => {
    addBookmark(false);
  });
  el<HTMLButtonElement>('btn-add-note').addEventListener('click', (): void => {
    addBookmark(true);
  });

  el<HTMLDivElement>('sheet-mask').addEventListener('click', (event: MouseEvent): void => {
    if (event.target === el<HTMLDivElement>('sheet-mask')) {
      closeSheet();
    }
  });
  el<HTMLButtonElement>('sheet-close').addEventListener('click', (): void => {
    closeSheet();
  });

  el<HTMLInputElement>('search-input').addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.key === 'Enter') {
      event.preventDefault();
      runSearch(el<HTMLInputElement>('search-input').value);
    } else if (event.key === 'Escape') {
      closeSearch(false);
    }
  });
  el<HTMLInputElement>('search-input').addEventListener('input', (): void => {
    if (searchTimer) {
      clearTimeout(searchTimer);
    }
    searchTimer = window.setTimeout((): void => {
      runSearch(el<HTMLInputElement>('search-input').value);
    }, 300);
  });
  el<HTMLButtonElement>('search-prev').addEventListener('click', (): void => {
    pagerCall('findPrevious');
  });
  el<HTMLButtonElement>('search-next').addEventListener('click', (): void => {
    pagerCall('findNext');
  });
  el<HTMLButtonElement>('search-close').addEventListener('click', (): void => {
    closeSearch(false);
  });

  const track = el<HTMLDivElement>('progress-track');
  track.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (readerKind === 'none') {
      return;
    }
    trackingPointer = true;
    setProgressVisual(seekFromEvent(event));
    try {
      track.setPointerCapture(event.pointerId);
    } catch (error) {
    }
  });
  track.addEventListener('pointermove', (event: PointerEvent): void => {
    if (!trackingPointer) {
      return;
    }
    setProgressVisual(seekFromEvent(event));
  });
  const finishTrack = (event: PointerEvent): void => {
    if (!trackingPointer) {
      return;
    }
    trackingPointer = false;
    seekTo(seekFromEvent(event));
  };
  track.addEventListener('pointerup', finishTrack);
  track.addEventListener('pointercancel', (event: PointerEvent): void => {
    if (trackingPointer) {
      trackingPointer = false;
      seekTo(seekFromEvent(event));
    }
  });

  bindViewGestures(el<HTMLDivElement>('pdf-view'), (): void => navigatePdf(-1), (): void => navigatePdf(1));
  bindViewGestures(el<HTMLDivElement>('comic-view'), (): void => navigateComic(-1), (): void => navigateComic(1));

  window.addEventListener('keydown', (event: KeyboardEvent): void => {
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      return;
    }
    if (readerKind === 'pdf' || readerKind === 'comic') {
      if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
        event.preventDefault();
        if (readerKind === 'pdf') {
          navigatePdf(1);
        } else {
          navigateComic(1);
        }
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        if (readerKind === 'pdf') {
          navigatePdf(-1);
        } else {
          navigateComic(-1);
        }
      }
    }
  });

  let resizeTimer = 0;
  window.addEventListener('resize', (): void => {
    if (resizeTimer) {
      clearTimeout(resizeTimer);
    }
    resizeTimer = window.setTimeout((): void => {
      if (readerKind === 'pdf' && pdfState !== null) {
        const width = pdfRenderWidth();
        if (width !== pdfState.width) {
          pdfState.cache.clear();
          showPdfPage(pdfState.index);
        }
      }
      if (readerKind === 'comic' && comicState !== null) {
        const wide = window.innerWidth > window.innerHeight && window.innerWidth >= 700;
        if (wide !== comicState.twoPage) {
          comicState.twoPage = wide;
          el<HTMLButtonElement>('btn-spread').textContent = wide ? '单页' : '双页';
          showComicPage(comicState.index);
        }
      }
    }, 320);
  });
}

function installNativeListeners(): void {
  Native.onNative('importStarted', (payload: unknown): void => {
    const data = payload as ImportStartedPayload;
    const count = typeof data.count === 'number' ? data.count : 0;
    showToast(count > 0 ? '正在导入 ' + count + ' 个文件…' : '正在导入…', 4000);
  });
  Native.onNative('importDone', (payload: unknown): void => {
    const data = payload as ImportPayload;
    if (data.cancelled) {
      return;
    }
    const files = Array.isArray(data.files) ? data.files : [];
    const source = data.source || importSource;
    if (files.length === 0) {
      const skipped = Array.isArray(data.skipped) && data.skipped.length > 0
        ? '，' + data.skipped.length + ' 个文件不支持或无法读取'
        : '';
      showToast('没有导入书籍' + skipped, 4000);
      return;
    }
    let imported: LibraryBook[] = [];
    try {
      imported = bookService.importFiles(files, source);
    } catch (error) {
      showToast('建立书架记录失败：' + errText(error));
      return;
    }
    activeSource = source;
    renderShelf();
    const skipped = Array.isArray(data.skipped) && data.skipped.length > 0
      ? '，跳过 ' + data.skipped.length + ' 个'
      : '';
    showToast(imported.length > 0
      ? '已导入 ' + imported.length + ' 本书' + skipped
      : '这些书已经在书架里了' + skipped, 4000);
    window.setTimeout((): void => {
      renderShelf();
    }, 1400);
  });
}

function installGlobalHooks(): void {
  const globals = window as any;
  globals.__handleBack = (): boolean => {
    if (!el<HTMLDivElement>('sheet-mask').classList.contains('hidden')) {
      closeSheet();
      return true;
    }
    if (el<HTMLDivElement>('drawer-mask').classList.contains('open')) {
      closeDrawer();
      return true;
    }
    if (!el<HTMLDivElement>('searchbar').classList.contains('hidden')) {
      closeSearch(false);
      return true;
    }
    if (readerKind !== 'none') {
      closeReader();
      return true;
    }
    return false;
  };
  globals.__nativePause = (): void => {
    flushPosition();
    store.flush();
  };
  globals.__nativeResume = (): void => {
    updateFooter();
    maybeAutoSync();
  };
  document.addEventListener('visibilitychange', (): void => {
    if (document.visibilityState === 'hidden') {
      flushPosition();
      store.flush();
    }
  });
}

/* ------------------------------ boot ------------------------------ */

function restoreLastBook(): void {
  if (window.innerWidth < 900) {
    return;
  }
  if (store.lastOpenedId.length === 0) {
    return;
  }
  const book = store.find(store.lastOpenedId);
  if (book === null) {
    return;
  }
  if (book.source !== activeSource) {
    return;
  }
  window.setTimeout((): void => {
    if (currentBook === null && readerKind === 'none') {
      openBook(book);
    }
  }, 600);
}

function boot(): void {
  TextSupport.install();
  Native.installNativeCallbacks();
  FileService.ensureBaseDirs();
  settingsStore.load();
  store.load();
  bookmarkStore.load();
  if (bookmarkStore === null) {
    return;
  }
  // A failed write must be visible: the data is not on the disk yet.
  LibraryStore.onSaveError = (message: string): void => {
    showToast(message, 5000);
  };
  SettingsStore.onSaveError = (message: string): void => {
    showToast(message, 5000);
  };
  BookmarkStore.onSaveError = (message: string): void => {
    showToast(message, 5000);
  };
  applyTheme();
  bindStatic();
  installMessageListener();
  installNativeListeners();
  installGlobalHooks();
  bookService.setPreheatGate((): boolean => openingInProgress || readerKind !== 'none');
  updateTabs();
  renderShelf();
  setBarVisibility('none');
  if (store.loadWarning.length > 0) {
    showToast(store.loadWarning, 6000);
  }
  restoreLastBook();
  window.setInterval(maybeAutoSync, 5 * 60 * 1000);
  window.setTimeout(maybeAutoSync, 4000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
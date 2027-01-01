/* Chinese/English switch, mirroring the macOS app's in-app language choice. */
(function () {
  'use strict';

  var current = 'zh';

  var strings = {
    '书库': 'Library',
    'WebDAV 书库': 'WebDAV Library',
    '准备同步': 'Ready',
    '同步': 'Sync',
    '上传': 'Upload',
    '下载': 'Download',
    '导入': 'Import',
    '清理书架': 'Clear Shelf',
    '编辑书名和作者': 'Edit Title & Author',
    '在文件夹中显示': 'Show in Folder',
    '从书架移除': 'Remove from Library',
    '从书库文件夹删除并移出书架': 'Delete File & Remove',
    '从 WebDAV 删除并移出书架': 'Delete from WebDAV & Remove',
    '目录': 'Contents',
    '书签与笔记': 'Bookmarks & Notes',
    '滚动': 'Scroll',
    '左右': 'Pages ↔',
    '上下': 'Pages ↕',
    '双页': 'Spread',
    '滚动阅读': 'Continuous scroll',
    '左右翻页': 'Flip pages left/right',
    '上下翻页': 'Flip pages up/down',
    '双页漫画': 'Two-page comic spread',
    '夜间': 'Night',
    '纸白': 'Paper',
    '下一个主题': 'Next Theme',
    '明亮的暖白纸面': 'Bright warm paper',
    '柔和的米黄底色': 'Soft warm sepia paper',
    '浅绿底色，清爽护眼': 'Fresh pale green paper',
    '深色背景，适合弱光': 'Dark background for low light',
    '米黄': 'Sepia',
    '浅绿': 'Green',
    '日间': 'Day',
    '护眼': 'Sepia',
    '未开始': 'Not started',
    '作者未设置': 'Author not set',
    '安静地读一本书': 'Read in peace',
    '从左侧导入书籍，或直接把文件拖进窗口': 'Import books from the sidebar, or drag files into the window',
    '选择一本书开始阅读': 'Select a book to start reading',
    '支持拖入本地文件，内容保存在你的电脑上': 'Drag in local files; content stays on your computer',
    '这里还没有书': 'Nothing here yet',
    '点“导入”或把文件拖进来，也会自动扫描所选文件夹': 'Use Import or drop files here — the chosen folder is scanned automatically',
    '还没有配置云端书库': 'The cloud library is not configured',
    '点右上角齿轮配置 WebDAV，即可同步手机上的书与进度': 'Open the gear to set up WebDAV and sync with your phone',
    '正在打开…': 'Opening…',
    '正在准备阅读页…': 'Preparing the page…',
    '加载中…': 'Loading…',
    '添加书签': 'Add bookmark',
    '添加笔记': 'Add note',
    '保存笔记': 'Save note',
    '编辑笔记': 'Edit note',
    '删除': 'Delete',
    '打开': 'Open',
    '编辑': 'Edit',
    '取消': 'Cancel',
    '保存': 'Save',
    '好': 'OK',
    '关闭': 'Close',
    '隐私政策': 'Privacy Policy',
    '查看隐私政策': 'Privacy Policy',
    '书中还没有书签或笔记': 'No bookmarks or notes yet',
    '未命名书签': 'Untitled bookmark',
    '进度': 'Progress',
    '页': 'p.',
    '已找到': 'Found',
    '没有找到': 'Not found',
    '第 N 章': 'Chapter',
    '同步完成': 'Sync complete',
    '正在下载': 'Downloading',
    '正在上传': 'Uploading',
    '正在写入云端快照': 'Writing cloud snapshot',
    '检查云端快照': 'Checking the cloud snapshot',
    '云端还没有可用的快照': 'No cloud snapshot yet',
    '未连接': 'Not connected',
    '已连接': 'Connected',
    '连接失败': 'Connection failed',
    '保存成功': 'Saved',
    '正在同步中': 'A sync is already running',
    '还没有配置 WebDAV': 'WebDAV is not configured',
    '只能从云端书架删除': 'Only cloud books can be deleted this way',
    '这本书带有 DRM 保护，无法解码': 'This book is DRM protected and cannot be decoded',
    '无法解析这本 Kindle 电子书': 'Could not parse this Kindle book',
    '不支持的文件格式': 'Unsupported file format',
    '找不到书籍文件': 'Book file not found',
    '双击添加标签': 'Double-click to add a tag',
    '筛选目录': 'Filter contents',
    '此页没有内容': 'Nothing on this page',
    '正在生成目录…': 'Building contents…',
    '书籍已导入': 'Books imported',
    '没有可导入的文件': 'No importable files',
    '书架已清理': 'Shelf cleared',
    '已扫描': 'Scanned',
    '本书没有目录': 'This book has no contents',
    '第': 'Page',
    '页 / 共': 'of',
    '在书中查找': 'Find in book',
    '在书中查找（Ctrl+F）': 'Find in book (Ctrl+F)',
    '上一个': 'Previous',
    '下一个': 'Next',
    '关闭查找': 'Close find',
    '书库设置': 'Library settings',
    '显示书架': 'Show sidebar',
    '隐藏书架': 'Hide sidebar',
    '隐藏左侧书架（Ctrl+Shift+S）': 'Hide sidebar (Ctrl+Shift+S)',
    '松开以导入书籍': 'Release to import',
    '写下你的想法…': 'Write your thoughts…',
    '书名': 'Title',
    '作者': 'Author',
    'WebDAV 书库': 'WebDAV Library',
    '云端书库会把书籍文件和阅读进度与手机、平板上的「极简阅读」互通。': 'The cloud library syncs books and reading progress with ZenReader on your phone and tablet.',
    '服务商': 'Provider',
    '云端目录': 'Cloud folder',
    '服务器地址（只填账号根目录）': 'Server (account root URL)',
    '账号': 'Username',
    '应用密码': 'App password',
    '打开时自动同步': 'Auto-sync on open',
    '测试连接': 'Test connection',
    '清理残留文件': 'Clean Leftovers',
    '上传到云端': 'Upload to cloud',
    '从云端下载': 'Download from cloud',
    '取消同步': 'Cancel sync',
    '正在取消同步…': 'Cancelling the sync…',
    '保存配置': 'Save settings',
    '自定义 WebDAV': 'Custom WebDAV',
    '群晖': 'Synology',
    'EasyRead（默认）': 'EasyRead (default)',
    'ZenReader（兼容极简阅读）': 'ZenReader (ZenReader compatible)',
    '一个安静的本地阅读器，支持 TXT、Markdown、EPUB、PDF、MOBI、AZW3、FB2、CBZ、RTF、DOCX。': 'A quiet local reader for TXT, Markdown, EPUB, PDF, MOBI, AZW3, FB2, CBZ, RTF, and DOCX.',
    '书籍与阅读进度保存在本机；WebDAV 云端书库可选。所有格式内置解码，不依赖 Calibre。': 'Books and progress stay on this machine; a WebDAV cloud library is optional. All formats are decoded in-app — no Calibre required.',
  };

  /** Retranslate static DOM: [data-i18n] text, [data-i18n-ph] placeholder,
      [data-i18n-title] title + aria-label. */
  function apply(root) {
    var scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach(function (node) {
      node.textContent = t(node.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-ph]').forEach(function (node) {
      node.setAttribute('placeholder', t(node.getAttribute('data-i18n-ph')));
    });
    scope.querySelectorAll('[data-i18n-title]').forEach(function (node) {
      var value = t(node.getAttribute('data-i18n-title'));
      node.setAttribute('title', value);
      node.setAttribute('aria-label', value);
    });
  }

  function t(zh, en) {
    if (current === 'zh') return zh;
    if (en !== undefined && en !== null) return en;
    return strings[zh] || zh;
  }

  function setLanguage(language) {
    current = language === 'en' ? 'en' : 'zh';
    document.documentElement.setAttribute('lang', current);
  }

  function getLanguage() {
    return current;
  }

  /** Number of pages label, e.g. "12 / 480" or "1–2 / 5". */
  function pageLabel(page, pages, explicit) {
    if (explicit) return explicit;
    if (!pages) return '';
    return current === 'zh' ? page + ' / ' + pages : page + ' / ' + pages;
  }

  window.I18n = { t: t, setLanguage: setLanguage, getLanguage: getLanguage, pageLabel: pageLabel, apply: apply };
})();

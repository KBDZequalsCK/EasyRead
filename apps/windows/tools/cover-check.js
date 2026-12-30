'use strict';

const books = require('../electron/books.js');

const files = ['样书.epub', '漫画.cbz', '文档.docx', '样书.fb2', '样书.mobi', '测试.pdf'];
const dir = 'D:/ChenKe/TestBooks/';

(async () => {
  for (const file of files) {
    try {
      const buffer = await books.coverFor(dir + file);
      console.log(file.padEnd(12), buffer ? 'cover ' + buffer.length + ' bytes' : 'no cover');
    } catch (error) {
      console.log(file.padEnd(12), 'error', error.message);
    }
  }
})();

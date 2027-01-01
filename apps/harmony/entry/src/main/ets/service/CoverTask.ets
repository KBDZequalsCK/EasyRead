import {
  renderCBZ,
  renderFB2,
  renderMOBI,
  TextCodec,
  ZipArchive,
} from 'easyread_core';
import { coverExtensionForEntry, inspectEpubCover } from './EpubCover';
import { coverResultJson, extensionOf, readAllBytes, writeAllBytes } from './CoverSupport';

/** What the worker found in an imported book. */
export class CoverTaskResult {
  /** Absolute path of the written cover, empty when there is none. */
  coverPath: string = '';
  extension: string = '';
  title: string = '';
  author: string = '';
  pageCount: number = 0;
  error: string = '';
}

/**
 * Extracts the cover of an imported book.
 *
 * Runs in taskpool: the book has to be read as a whole to look for its
 * cover, and that must not happen on the UI thread while the shelf waits for
 * the import. Only a JSON string leaves the worker, so no class instance and
 * no image buffer crosses the taskpool boundary.
 *
 * @param sourcePath the imported book
 * @param coverDir the directory the cover is written to
 * @param bookId the id of the imported book, used as the file name
 * @param format the book format, for example EPUB or CBZ
 * @param title the file name of the book, used when a comic has no title
 */
@Concurrent
export function extractCoverTask(sourcePath: string, coverDir: string, bookId: string,
  format: string, title: string): string {
  let coverPath = '';
  let extension = '';
  let bookTitle = '';
  let bookAuthor = '';
  let pageCount = 0;
  let error = '';
  try {
    const bytes = readAllBytes(sourcePath);
    const upper = format.toUpperCase();
    let coverBytes = new Uint8Array(0);
    if (upper === 'CBZ') {
      // Only the first page is taken; the other entries are never inflated.
      const zip = ZipArchive.open(bytes);
      const comic = renderCBZ(zip, title);
      pageCount = comic.pages.length;
      if (comic.pages.length > 0) {
        const entryName = comic.pages[0].entryName;
        const data = zip.read(entryName);
        if (data !== null) {
          coverBytes = data;
          extension = extensionOf(entryName);
        }
      }
    } else if (upper === 'EPUB') {
      // Only container.xml, the package document and the cover entry are
      // read; no chapter is rendered for the sake of a cover.
      const zip = ZipArchive.open(bytes);
      const info = inspectEpubCover(zip);
      bookTitle = info.title;
      bookAuthor = info.author;
      if (info.entryPath.length > 0) {
        const data = zip.read(info.entryPath);
        if (data !== null) {
          coverBytes = data;
          extension = coverExtensionForEntry(info.entryPath);
        }
      }
    } else {
      const rendered = upper === 'FB2'
        ? renderFB2(TextCodec.decode(bytes))
        : renderMOBI(bytes);
      bookTitle = rendered.title;
      bookAuthor = rendered.author;
      if (rendered.coverPath.length > 0) {
        for (let i = 0; i < rendered.assets.length; i++) {
          if (rendered.assets[i].path === rendered.coverPath) {
            coverBytes = rendered.assets[i].bytes;
            extension = extensionOf(rendered.coverPath);
            break;
          }
        }
      }
    }
    if (coverBytes.length > 0 && extension.length > 0) {
      coverPath = coverDir + '/' + bookId + '.' + extension;
      writeAllBytes(coverPath, coverBytes);
    }
  } catch (failure) {
    error = '封面提取失败';
  }
  return coverResultJson(coverPath, extension, bookTitle, bookAuthor, pageCount, error);
}

import {
  RenderDispatchOptions,
  RenderedBook,
  ZipArchive,
  isRenderableFormat,
  renderBookBytes,
  renderEPUB as renderEpubBook
} from 'easyread_core';
import { LibraryBook, ReaderSettings } from '../model/LibraryModels';
import { FileService } from './FileService';

export class RenderService {
  static render(book: LibraryBook, settings: ReaderSettings,
    imageLoader: ((relativePath: string) => Uint8Array | null) | null): RenderedBook {
    if (!isRenderableFormat(book.format)) {
      const unsupported = new RenderedBook();
      unsupported.error = '暂不支持的格式：' + book.format;
      return unsupported;
    }
    const options = new RenderDispatchOptions();
    options.publisherStyles = settings.publisherStyles;
    options.imageLoader = imageLoader;
    const rendered = renderBookBytes(book.format, FileService.readBytes(book.path), options);
    if (rendered.title.length === 0) {
      rendered.title = book.title;
    }
    return rendered;
  }

  static renderEPUB(zip: ZipArchive, publisherStyles: boolean): RenderedBook {
    return renderEpubBook(zip, publisherStyles);
  }
}

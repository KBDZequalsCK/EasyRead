import { pdfService } from '@kit.PDFKit';
import { FileService } from './FileService';

/**
 * Counts the pages of a PDF with the system PDF service.
 *
 * The service is not part of every device and a document that can not be
 * parsed has no page count either. In both cases the count is zero, and the
 * shared engine then leaves the page based progress of that book alone
 * instead of writing a wrong one.
 */
export class PdfPageCounter {
  static countOf(path: string): number {
    if (path.length === 0 || !FileService.exists(path)) {
      return 0;
    }
    let document: pdfService.PdfDocument | null = null;
    try {
      document = new pdfService.PdfDocument();
      const parsed = document.loadDocument(path);
      if (parsed !== pdfService.ParseResult.PARSE_SUCCESS) {
        return 0;
      }
      const count = document.getPageCount();
      return count > 0 ? count : 0;
    } catch (error) {
      return 0;
    } finally {
      if (document !== null) {
        try {
          document.releaseDocument();
        } catch (error) {
        }
      }
    }
  }
}

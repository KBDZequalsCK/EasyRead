/**
 * How a batch of picked files is imported.
 *
 * The rules live here so the Node test can check them without a device:
 * the file picker import and the folder scan both have to run off the UI
 * thread, and a book that is too big must not be read into memory while the
 * shelf is waiting for it.
 */

/**
 * Above this size the cover is not extracted during the import. Reading a
 * book of that size into memory to look for its cover blocks the shelf for
 * seconds; the cover is then taken when the book is opened for the first
 * time, where the file has to be read anyway.
 */
export const COVER_IMPORT_MAX_BYTES: number = 32 * 1024 * 1024;

/**
 * Above this size a book can not be uploaded to a WebDAV server safely on
 * HarmonyOS: the network interface only accepts a body that is already in
 * memory, so the whole book has to be held there at once.
 */
export const OVERSIZED_UPLOAD_BYTES: number = 64 * 1024 * 1024;

export class ImportPlan {
  /** The importer never runs on the UI thread, so the shelf stays usable. */
  useAsyncImport: boolean = true;
  /** Number of files in the batch. */
  total: number = 0;
  /** Files whose cover is taken later, when the book is opened. */
  coverDeferred: number = 0;
  /** Files that are too large to be uploaded to a WebDAV server. */
  oversized: number = 0;
}

/** Builds the plan for a batch of files with the given sizes in bytes. */
export function planImport(sizes: number[]): ImportPlan {
  const plan = new ImportPlan();
  plan.useAsyncImport = true;
  plan.total = sizes.length;
  for (let i = 0; i < sizes.length; i++) {
    const size = sizes[i];
    if (!isFinite(size) || size < 0) {
      continue;
    }
    if (size > COVER_IMPORT_MAX_BYTES) {
      plan.coverDeferred++;
    }
    if (size > OVERSIZED_UPLOAD_BYTES) {
      plan.oversized++;
    }
  }
  return plan;
}

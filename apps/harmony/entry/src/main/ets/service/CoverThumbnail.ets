import { image } from '@kit.ImageKit';
import { FileService } from './FileService';

export function coverThumbnailPath(coverPath: string): string {
  return coverPath + '.thumb.jpg';
}

/** Generates ~400px wide JPEG thumbnails off the Image decode/pack pipeline. */
export class CoverThumbnailService {
  private static pending: Map<string, Promise<boolean>> = new Map<string, Promise<boolean>>();

  static invalidate(coverPath: string): void {
    if (coverPath.length === 0) {
      return;
    }
    try {
      FileService.delete(coverThumbnailPath(coverPath));
    } catch (error) {
    }
  }

  static ensure(coverPath: string): Promise<boolean> {
    if (coverPath.length === 0) {
      return Promise.resolve(false);
    }
    const existing = CoverThumbnailService.pending.get(coverPath);
    if (existing !== undefined) {
      return existing;
    }
    const job = CoverThumbnailService.runTracked(coverPath);
    CoverThumbnailService.pending.set(coverPath, job);
    return job;
  }

  private static async runTracked(coverPath: string): Promise<boolean> {
    try {
      return await CoverThumbnailService.generate(coverPath);
    } finally {
      CoverThumbnailService.pending.delete(coverPath);
    }
  }

  private static async generate(coverPath: string): Promise<boolean> {
    const thumbPath = coverThumbnailPath(coverPath);
    try {
      if (!FileService.exists(coverPath)) {
        return false;
      }
      const sourceMtime = FileService.mtimeMs(coverPath);
      if (FileService.exists(thumbPath) && FileService.size(thumbPath) > 0 &&
        FileService.mtimeMs(thumbPath) >= sourceMtime) {
        return true;
      }

      let source: image.ImageSource | null = null;
      let pixelMap: image.PixelMap | null = null;
      let packer: image.ImagePacker | null = null;
      try {
        source = image.createImageSource('file://' + coverPath);
        const info = await source.getImageInfo();
        const width = info.size.width;
        const height = info.size.height;
        if (width <= 0 || height <= 0) {
          return false;
        }
        const targetWidth = Math.min(400, Math.round(width));
        const targetHeight = Math.max(1, Math.round(targetWidth * height / width));
        const options: image.DecodingOptions = {
          desiredSize: { width: targetWidth, height: targetHeight }
        };
        pixelMap = await source.createPixelMap(options);
        packer = image.createImagePacker();
        const packed = await packer.packing(pixelMap, { format: 'image/jpeg', quality: 85 });
        FileService.writeBytesAtomic(thumbPath, new Uint8Array(packed));
        return true;
      } finally {
        if (pixelMap !== null) {
          try {
            await pixelMap.release();
          } catch (error) {
          }
        }
        if (source !== null) {
          try {
            await source.release();
          } catch (error) {
          }
        }
        if (packer !== null) {
          try {
            await packer.release();
          } catch (error) {
          }
        }
      }
    } catch (error) {
      return false;
    }
  }
}

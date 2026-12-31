import { fileIo as fs } from '@kit.CoreFileKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';

/** Runs in taskpool: streams 1 MiB chunks into SHA-256 without retaining file data. */
@Concurrent
export function hashFileTask(path: string): string {
  const file = fs.openSync(path, fs.OpenMode.READ_ONLY);
  try {
    const md = cryptoFramework.createMd('SHA256');
    const buffer = new ArrayBuffer(1024 * 1024);
    while (true) {
      const read = fs.readSync(file.fd, buffer);
      if (read <= 0) {
        break;
      }
      const blob: cryptoFramework.DataBlob = { data: new Uint8Array(buffer, 0, read) };
      md.updateSync(blob);
    }
    const digest = md.digestSync();
    let hex = '';
    for (let i = 0; i < digest.data.length; i++) {
      const value = digest.data[i].toString(16);
      hex += value.length === 1 ? '0' + value : value;
    }
    return hex;
  } finally {
    fs.closeSync(file.fd);
  }
}

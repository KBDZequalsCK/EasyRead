/**
 * Diagnostics for the app.
 *
 * The verbose `[ER]` traces used to be printed with console.info in every
 * build, and the messages carried the absolute path of the user's book
 * library, so a release log exposed where the books live. Everything that is
 * only interesting while debugging now goes through this helper: the message
 * is masked and written on the DEBUG level, which the system keeps out of the
 * default log view of a shipped build.
 */
export class AppLog {
  /** Characters that may precede the start of a local path inside a word. */
  private static readonly separators: string = ' \t:：,，=（(【[「"\'';

  /**
   * Removes local file system paths from a message. A URL is kept as it is,
   * because a WebDAV server address is part of the diagnostic value and holds
   * no private path.
   */
  static mask(message: string): string {
    if (message.length === 0 || message.indexOf('/') < 0) {
      return message;
    }
    const parts = message.split(' ');
    for (let i = 0; i < parts.length; i++) {
      parts[i] = AppLog.maskToken(parts[i]);
    }
    return parts.join(' ');
  }

  private static maskToken(token: string): string {
    if (token.length === 0 || token.indexOf('://') >= 0) {
      return token;
    }
    let start = -1;
    for (let i = 0; i < token.length; i++) {
      if (token.charAt(i) !== '/') {
        continue;
      }
      if (i === 0 || AppLog.separators.indexOf(token.charAt(i - 1)) >= 0) {
        start = i;
        break;
      }
    }
    if (start < 0) {
      return token;
    }
    const rest = token.substring(start);
    const cut = rest.lastIndexOf('/');
    return token.substring(0, start) + rest.substring(cut + 1);
  }

  /** A trace that is only interesting while debugging. */
  static debug(message: string): void {
    console.debug(AppLog.mask(message));
  }

  /** A problem the user should know about; the message is masked as well. */
  static warn(message: string): void {
    console.warn(AppLog.mask(message));
  }
}

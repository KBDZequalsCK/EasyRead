import { ThemeTokens } from './ThemeTokens.generated';

/**
 * The colours of the interface.
 *
 * The values live in packages/design-tokens/tokens.json, which every client
 * reads, so the four apps cannot drift apart on their palette. This file
 * only names the roles the interface uses.
 */
export class Theme {
  static bg(theme: string): string {
    return ThemeTokens.bg(theme);
  }

  static surface(theme: string): string {
    return ThemeTokens.surface(theme);
  }

  static surfaceStrong(theme: string): string {
    return ThemeTokens.surfaceStrong(theme);
  }

  static card(theme: string): string {
    return ThemeTokens.card(theme);
  }

  static fg(theme: string): string {
    return ThemeTokens.fg(theme);
  }

  static muted(theme: string): string {
    return ThemeTokens.muted(theme);
  }

  static line(theme: string): string {
    return ThemeTokens.line(theme);
  }

  static accent(theme: string): string {
    return ThemeTokens.accent(theme);
  }

  static accentFg(theme: string): string {
    return ThemeTokens.accentFg(theme);
  }

  static accentSoft(theme: string): string {
    return ThemeTokens.accentSoft(theme);
  }

  static danger(theme: string): string {
    return ThemeTokens.danger(theme);
  }

  static isDark(theme: string): boolean {
    return theme === ThemeTokens.NIGHT;
  }

  /** The colour of the reading progress bar. */
  static progress(theme: string): string {
    return theme === ThemeTokens.NIGHT ? '#C9A227' : '#A66A33';
  }

  /** The badge colour of a book format. */
  static formatColor(format: string): string {
    if (format === 'EPUB') {
      return '#3F6B4A';
    }
    if (format === 'PDF') {
      return '#9C3D3D';
    }
    if (format === 'MOBI' || format === 'AZW' || format === 'AZW3') {
      return '#7A5B2E';
    }
    if (format === 'CBZ') {
      return '#4A5578';
    }
    if (format === 'MD') {
      return '#5B4A86';
    }
    if (format === 'TXT') {
      return '#6B6257';
    }
    return '#6C6A65';
  }
}

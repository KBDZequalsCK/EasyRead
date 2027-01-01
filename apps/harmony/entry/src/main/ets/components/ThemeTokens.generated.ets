// Generated from packages/design-tokens/tokens.json by packages/design-tokens/build.mjs. Do not edit.

/** The themes every client shares: paper, sepia, green, night. */
export class ThemeTokens {
  static readonly PAPER: string = 'paper';
  static readonly SEPIA: string = 'sepia';
  static readonly GREEN: string = 'green';
  static readonly NIGHT: string = 'night';

  static bg(theme: string): string {
    if (theme === 'paper') {
      return '#fcfbf7';
    }
    if (theme === 'sepia') {
      return '#f9f1de';
    }
    if (theme === 'green') {
      return '#e9f0e6';
    }
    if (theme === 'night') {
      return '#101214';
    }
    return '#fcfbf7';
  }

  static surface(theme: string): string {
    if (theme === 'paper') {
      return '#f4f2ec';
    }
    if (theme === 'sepia') {
      return '#f1e6cb';
    }
    if (theme === 'green') {
      return '#dce8d8';
    }
    if (theme === 'night') {
      return '#181c20';
    }
    return '#f4f2ec';
  }

  static surfaceStrong(theme: string): string {
    if (theme === 'paper') {
      return '#eae6dc';
    }
    if (theme === 'sepia') {
      return '#e9dcc0';
    }
    if (theme === 'green') {
      return '#cde0c8';
    }
    if (theme === 'night') {
      return '#232830';
    }
    return '#eae6dc';
  }

  static card(theme: string): string {
    if (theme === 'paper') {
      return '#ffffff';
    }
    if (theme === 'sepia') {
      return '#fffcf3';
    }
    if (theme === 'green') {
      return '#f3f8f1';
    }
    if (theme === 'night') {
      return '#21262c';
    }
    return '#ffffff';
  }

  static fg(theme: string): string {
    if (theme === 'paper') {
      return '#2b2925';
    }
    if (theme === 'sepia') {
      return '#433828';
    }
    if (theme === 'green') {
      return '#263a2c';
    }
    if (theme === 'night') {
      return '#d7d3ca';
    }
    return '#2b2925';
  }

  static muted(theme: string): string {
    if (theme === 'paper') {
      return '#7a756a';
    }
    if (theme === 'sepia') {
      return '#8c7d62';
    }
    if (theme === 'green') {
      return '#6f8274';
    }
    if (theme === 'night') {
      return '#8b857a';
    }
    return '#7a756a';
  }

  static line(theme: string): string {
    if (theme === 'paper') {
      return '#e6e2d8';
    }
    if (theme === 'sepia') {
      return '#e8dcc0';
    }
    if (theme === 'green') {
      return '#d3dfd0';
    }
    if (theme === 'night') {
      return '#262a2e';
    }
    return '#e6e2d8';
  }

  static accent(theme: string): string {
    if (theme === 'paper') {
      return '#8a5a2b';
    }
    if (theme === 'sepia') {
      return '#8a5a2b';
    }
    if (theme === 'green') {
      return '#3f6b4a';
    }
    if (theme === 'night') {
      return '#c9a227';
    }
    return '#8a5a2b';
  }

  static accentFg(theme: string): string {
    if (theme === 'paper') {
      return '#fffaf1';
    }
    if (theme === 'sepia') {
      return '#fffaf1';
    }
    if (theme === 'green') {
      return '#f6fbf5';
    }
    if (theme === 'night') {
      return '#14140f';
    }
    return '#fffaf1';
  }

  static accentSoft(theme: string): string {
    if (theme === 'paper') {
      return '#eadfce';
    }
    if (theme === 'sepia') {
      return '#efdfc2';
    }
    if (theme === 'green') {
      return '#d3e4ce';
    }
    if (theme === 'night') {
      return '#2a2a22';
    }
    return '#eadfce';
  }

  static danger(theme: string): string {
    if (theme === 'paper') {
      return '#b04a3a';
    }
    if (theme === 'sepia') {
      return '#b04a3a';
    }
    if (theme === 'green') {
      return '#b04a3a';
    }
    if (theme === 'night') {
      return '#d07a68';
    }
    return '#b04a3a';
  }

  static readonly RADIUS_SM: string = '8px';
  static readonly RADIUS_MD: string = '12px';
  static readonly RADIUS_LG: string = '16px';
  static readonly RADIUS_PILL: string = '999px';

  static readonly SPACE_XS: string = '4px';
  static readonly SPACE_SM: string = '8px';
  static readonly SPACE_MD: string = '12px';
  static readonly SPACE_LG: string = '16px';
  static readonly SPACE_XL: string = '24px';

  static readonly FONT_SIZE_XS: string = '11px';
  static readonly FONT_SIZE_SM: string = '12px';
  static readonly FONT_SIZE_MD: string = '14px';
  static readonly FONT_SIZE_LG: string = '16px';
  static readonly FONT_SIZE_XL: string = '20px';
  static readonly FONT_SIZE_TITLE: string = '26px';
}

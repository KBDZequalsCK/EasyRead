// Generated from packages/design-tokens/tokens.json by packages/design-tokens/build.mjs. Do not edit.

/** The themes every client shares: paper, sepia, green, night. */
export const THEME_ORDER: string[] = ["paper","sepia","green","night"];

export interface ThemePalette {
  bg: string;
  surface: string;
  surfaceStrong: string;
  card: string;
  fg: string;
  muted: string;
  line: string;
  accent: string;
  accentFg: string;
  accentSoft: string;
  danger: string;
}

export const THEME_PALETTES: { [theme: string]: ThemePalette } = {
  'paper': {
    bg: '#fcfbf7',
    surface: '#f4f2ec',
    surfaceStrong: '#eae6dc',
    card: '#ffffff',
    fg: '#2b2925',
    muted: '#7a756a',
    line: '#e6e2d8',
    accent: '#8a5a2b',
    accentFg: '#fffaf1',
    accentSoft: '#eadfce',
    danger: '#b04a3a',
  },
  'sepia': {
    bg: '#f9f1de',
    surface: '#f1e6cb',
    surfaceStrong: '#e9dcc0',
    card: '#fffcf3',
    fg: '#433828',
    muted: '#8c7d62',
    line: '#e8dcc0',
    accent: '#8a5a2b',
    accentFg: '#fffaf1',
    accentSoft: '#efdfc2',
    danger: '#b04a3a',
  },
  'green': {
    bg: '#e9f0e6',
    surface: '#dce8d8',
    surfaceStrong: '#cde0c8',
    card: '#f3f8f1',
    fg: '#263a2c',
    muted: '#6f8274',
    line: '#d3dfd0',
    accent: '#3f6b4a',
    accentFg: '#f6fbf5',
    accentSoft: '#d3e4ce',
    danger: '#b04a3a',
  },
  'night': {
    bg: '#101214',
    surface: '#181c20',
    surfaceStrong: '#232830',
    card: '#21262c',
    fg: '#d7d3ca',
    muted: '#8b857a',
    line: '#262a2e',
    accent: '#c9a227',
    accentFg: '#14140f',
    accentSoft: '#2a2a22',
    danger: '#d07a68',
  },
};

export const DEFAULT_THEME: string = "paper";

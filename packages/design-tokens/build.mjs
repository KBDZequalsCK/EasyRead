#!/usr/bin/env node
/**
 * Generates the design token files for every client from tokens.json.
 *
 * tokens.json is the single source of truth for the EasyRead design
 * language. This script writes one file per platform:
 * - apps/windows/src/styles/tokens.css
 * - apps/android/web/src/styles/tokens.css
 * - apps/harmony/entry/src/main/ets/components/ThemeTokens.generated.ets
 * - apps/mac/Sources/EasyRead/DesignTokens.generated.swift
 *
 * Pass --check to fail without writing when any generated output is stale.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const tokens = JSON.parse(readFileSync(join(here, 'tokens.json'), 'utf8'));

const THEMES = Object.keys(tokens.themes);
const COLOR_ROLES = [
  'bg', 'surface', 'surfaceStrong', 'card', 'fg', 'muted', 'line',
  'accent', 'accentFg', 'accentSoft', 'danger',
];

const HEADER_CSS = `/* Generated from packages/design-tokens/tokens.json by packages/design-tokens/build.mjs. Do not edit. */`;
const HEADER_ETS = `// Generated from packages/design-tokens/tokens.json by packages/design-tokens/build.mjs. Do not edit.`;
const HEADER_SWIFT = `// Generated from packages/design-tokens/tokens.json by packages/design-tokens/build.mjs. Do not edit.`;
const HEADER_TS = `// Generated from packages/design-tokens/tokens.json by packages/design-tokens/build.mjs. Do not edit.`;

function cssVariable(role) {
  return '--' + role.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
}

/** The CSS custom properties of one theme, in a stable order. */
function themeCssVariables(theme) {
  return COLOR_ROLES.map((role) => `  ${cssVariable(role)}: ${tokens.themes[theme][role]};`);
}

function buildWindowsCss() {
  const lines = [HEADER_CSS, ''];
  lines.push('/* The four themes every client shares: paper, sepia, green, night. */');
  for (const theme of THEMES) {
    lines.push(`html[data-theme='${theme}'] {`);
    lines.push(...themeCssVariables(theme));
    lines.push('}');
    lines.push('');
  }
  lines.push(':root {');
  lines.push(...themeCssVariables(THEMES[0]));
  for (const [key, value] of Object.entries(tokens.radius)) {
    lines.push(`  --radius-${key}: ${value};`);
  }
  for (const [key, value] of Object.entries(tokens.space)) {
    lines.push(`  --space-${key}: ${value};`);
  }
  for (const [key, value] of Object.entries(tokens.fontSize)) {
    lines.push(`  --font-size-${key}: ${value};`);
  }
  lines.push(`  --ui-font: ${tokens.font.ui};`);
  lines.push(`  --serif: ${tokens.font.serif};`);
  lines.push(`  --shadow-panel: ${tokens.shadow.panel};`);
  lines.push('}');
  lines.push('');
  lines.push('/* The application shell reuses the shared palette under the names its');
  lines.push('   own stylesheets already use. */');
  lines.push(':root {');
  const aliases = [
    ['--sidebar-bg', '--surface'],
    ['--sidebar-card', '--card'],
    ['--sidebar-border', '--line'],
    ['--sidebar-text', '--fg'],
    ['--sidebar-dim', '--muted'],
    ['--sidebar-muted', '--muted'],
    ['--sidebar-hover', '--surface-strong'],
    ['--sidebar-active', '--surface-strong'],
    ['--reader-bg', '--bg'],
    ['--reader-text', '--fg'],
    ['--reader-dim', '--muted'],
    ['--reader-border', '--line'],
    ['--divider', '--line'],
    ['--accent-text', '--accent'],
    ['--btn-bg', '--card'],
    ['--btn-border', '--line'],
    ['--btn-hover', '--surface-strong'],
    ['--btn-active', '--surface-strong'],
  ];
  for (const [name, target] of aliases) {
    lines.push(`  ${name}: var(${target});`);
  }
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function buildAndroidCss() {
  // Android drives the whole app from html[data-theme], so the same file
  // serves both the web layer and the native theme colours.
  const lines = [HEADER_CSS, ''];
  lines.push(':root {');
  lines.push(...themeCssVariables(THEMES[0]));
  for (const [key, value] of Object.entries(tokens.radius)) {
    lines.push(`  --radius-${key}: ${value};`);
  }
  for (const [key, value] of Object.entries(tokens.space)) {
    lines.push(`  --space-${key}: ${value};`);
  }
  for (const [key, value] of Object.entries(tokens.fontSize)) {
    lines.push(`  --font-size-${key}: ${value};`);
  }
  lines.push(`  --ui-font: ${tokens.font.ui};`);
  lines.push(`  --serif: ${tokens.font.serif};`);
  lines.push(`  --shadow-panel: ${tokens.shadow.panel};`);
  lines.push('}');
  lines.push('');
  for (const theme of THEMES.slice(1)) {
    lines.push(`html[data-theme='${theme}'] {`);
    lines.push(...themeCssVariables(theme));
    lines.push('}');
    lines.push('');
  }
  return lines.join('\n');
}

/** ArkTS method names: the CSS role name in camelCase. */
function arktsName(role) {
  return role.charAt(0).toLowerCase() + role.slice(1);
}

function buildHarmonyEts() {
  const lines = [HEADER_ETS, ''];
  lines.push('/** The themes every client shares: paper, sepia, green, night. */');
  lines.push('export class ThemeTokens {');
  for (const theme of THEMES) {
    const constant = theme.charAt(0).toUpperCase() + theme.slice(1).toUpperCase();
    lines.push(`  static readonly ${constant}: string = '${theme}';`);
  }
  lines.push('');
  for (const role of COLOR_ROLES) {
    lines.push(`  static ${arktsName(role)}(theme: string): string {`);
    for (const theme of THEMES) {
      lines.push(`    if (theme === '${theme}') {`);
      lines.push(`      return '${tokens.themes[theme][role]}';`);
      lines.push('    }');
    }
    lines.push(`    return '${tokens.themes[THEMES[0]][role]}';`);
    lines.push('  }');
    lines.push('');
  }
  for (const [key, value] of Object.entries(tokens.radius)) {
    lines.push(`  static readonly RADIUS_${key.toUpperCase()}: string = '${value}';`);
  }
  lines.push('');
  for (const [key, value] of Object.entries(tokens.space)) {
    lines.push(`  static readonly SPACE_${key.toUpperCase()}: string = '${value}';`);
  }
  lines.push('');
  for (const [key, value] of Object.entries(tokens.fontSize)) {
    lines.push(`  static readonly FONT_SIZE_${key.toUpperCase()}: string = '${value}';`);
  }
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function buildSwift() {
  const lines = [HEADER_SWIFT, ''];
  lines.push('import AppKit');
  lines.push('');
  lines.push('/// The themes every client shares: paper, sepia, green, night.');
  lines.push('enum DesignTokens {');
  lines.push('    static let paper = "paper"');
  lines.push('    static let sepia = "sepia"');
  lines.push('    static let green = "green"');
  lines.push('    static let night = "night"');
  lines.push('');
  lines.push('    static let allThemes = [paper, sepia, green, night]');
  lines.push('');
  lines.push('    /// The theme names in the order the theme picker shows them.');
  lines.push('    static let themeOrder = allThemes');
  lines.push('');
  lines.push('    /// The colours of every theme, so a stylesheet and a colour can');
  lines.push('    /// come from the same place.');
  lines.push('    static let palette: [String: [String: String]] = [');
  for (const theme of THEMES) {
    lines.push(`        "${theme}": [`);
    for (const role of COLOR_ROLES) {
      lines.push(`            "${role}": "${tokens.themes[theme][role]}",`);
    }
    lines.push('        ],');
  }
  lines.push('    ]');
  lines.push('');
  lines.push('    /// The hex value of a colour role in a theme.');
  lines.push('    static func hex(_ role: String, _ theme: String) -> String {');
  lines.push('        return palette[theme]?[role] ?? palette[paper]?[role] ?? "#000000"');
  lines.push('    }');
  lines.push('');
  for (const role of COLOR_ROLES) {
    lines.push(`    /// The \`${role}\` colour of a theme.`);
    lines.push(`    static func ${arktsName(role)}(_ theme: String) -> NSColor {`);
    lines.push(`        return NSColor(hex: hex("${role}", theme))`);
    lines.push('    }');
    lines.push('');
  }
  for (const [key, value] of Object.entries(tokens.radius)) {
    lines.push(`    static let radius${key.charAt(0).toUpperCase()}${key.slice(1)}: CGFloat = ${parseFloat(value)}`);
  }
  lines.push('');
  for (const [key, value] of Object.entries(tokens.space)) {
    lines.push(`    static let space${key.charAt(0).toUpperCase()}${key.slice(1)}: CGFloat = ${parseFloat(value)}`);
  }
  lines.push('}');
  lines.push('');
  lines.push('extension NSColor {');
  lines.push('    /// Builds a colour from a `#rrggbb` string, so the palette can live in');
  lines.push('    /// one plain text file instead of being written out four times.');
  lines.push('    convenience init(hex: String) {');
  lines.push('        let cleaned = hex.trimmingCharacters(in: .whitespacesAndNewlines)');
  lines.push('        let digits = cleaned.hasPrefix("#") ? String(cleaned.dropFirst()) : cleaned');
  lines.push('        var value: UInt64 = 0');
  lines.push('        Scanner(string: digits).scanHexInt64(&value)');
  lines.push('        let red = CGFloat((value & 0xFF0000) >> 16) / 255');
  lines.push('        let green = CGFloat((value & 0x00FF00) >> 8) / 255');
  lines.push('        let blue = CGFloat(value & 0x0000FF) / 255');
  lines.push('        let alpha = digits.count > 6 ? CGFloat((value & 0xFF000000) >> 24) / 255 : 1');
  lines.push('        self.init(srgbRed: red, green: green, blue: blue, alpha: alpha)');
  lines.push('    }');
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function buildAndroidReaderTs() {
  // The reader runs in its own document, built as a string, so it cannot
  // import a stylesheet. It gets the palette as data instead.
  const lines = [HEADER_TS, ''];
  lines.push('/** The themes every client shares: paper, sepia, green, night. */');
  lines.push('export const THEME_ORDER: string[] = ' + JSON.stringify(THEMES) + ';');
  lines.push('');
  lines.push('export interface ThemePalette {');
  for (const role of COLOR_ROLES) {
    lines.push(`  ${arktsName(role)}: string;`);
  }
  lines.push('}');
  lines.push('');
  lines.push('export const THEME_PALETTES: { [theme: string]: ThemePalette } = {');
  for (const theme of THEMES) {
    lines.push(`  '${theme}': {`);
    for (const role of COLOR_ROLES) {
      lines.push(`    ${arktsName(role)}: '${tokens.themes[theme][role]}',`);
    }
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  lines.push('export const DEFAULT_THEME: string = ' + JSON.stringify(THEMES[0]) + ';');
  lines.push('');
  return lines.join('\n');
}

function buildWindowsReaderCss() {
  // The reader runs on the book origin and cannot reach the app's
  // stylesheet, so it gets its own copy of the same palette.
  const lines = [HEADER_CSS, ''];
  lines.push(':root {');
  for (const role of COLOR_ROLES) {
    lines.push(`  ${cssVariable(role)}: ${tokens.themes[THEMES[0]][role]};`);
  }
  lines.push(`  --link: ${tokens.themes[THEMES[0]].accent};`);
  lines.push(`  --rule: ${tokens.themes[THEMES[0]].line};`);
  lines.push(`  --mark: ${tokens.themes[THEMES[0]].accentSoft};`);
  lines.push(`  color-scheme: light;`);
  lines.push('}');
  lines.push('');
  for (const theme of THEMES) {
    lines.push(`html[data-theme='${theme}'] {`);
    for (const role of COLOR_ROLES) {
      lines.push(`  ${cssVariable(role)}: ${tokens.themes[theme][role]};`);
    }
    lines.push(`  --link: ${tokens.themes[theme].accent};`);
    lines.push(`  --rule: ${tokens.themes[theme].line};`);
    lines.push(`  --mark: ${tokens.themes[theme].accentSoft};`);
    lines.push(`  color-scheme: ${theme === 'night' ? 'dark' : 'light'};`);
    lines.push('}');
    lines.push('');
  }
  return lines.join('\n');
}

const TARGETS = [
  {
    path: join(root, 'apps/windows/src/styles/tokens.css'),
    content: buildWindowsCss(),
  },
  {
    path: join(root, 'apps/windows/src/reader/tokens.css'),
    content: buildWindowsReaderCss(),
  },
  {
    path: join(root, 'apps/android/web/src/styles/tokens.css'),
    content: buildAndroidCss(),
  },
  {
    path: join(root, 'apps/android/web/src/services/ThemeTokens.generated.ts'),
    content: buildAndroidReaderTs(),
  },
  {
    path: join(root, 'apps/harmony/entry/src/main/ets/components/ThemeTokens.generated.ets'),
    content: buildHarmonyEts(),
  },
  {
    path: join(root, 'apps/mac/Sources/EasyRead/DesignTokens.generated.swift'),
    content: buildSwift(),
  },
];

const checkOnly = process.argv.includes('--check');
let stale = 0;

for (const target of TARGETS) {
  const relative = target.path.slice(root.length + 1);
  if (checkOnly) {
    let existing = null;
    try {
      existing = readFileSync(target.path, 'utf8');
    } catch (error) {
      existing = null;
    }
    if (existing !== target.content) {
      stale += 1;
      console.error('stale design tokens: ' + relative + '; run node packages/design-tokens/build.mjs');
    }
    continue;
  }
  mkdirSync(dirname(target.path), { recursive: true });
  writeFileSync(target.path, target.content, 'utf8');
  console.log('wrote ' + relative);
}

if (stale > 0) {
  process.exit(1);
}
if (checkOnly) {
  console.log('design tokens are in sync with packages/design-tokens/tokens.json');
}

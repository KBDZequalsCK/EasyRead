// Generated from packages/design-tokens/tokens.json by packages/design-tokens/build.mjs. Do not edit.

import AppKit

/// The themes every client shares: paper, sepia, green, night.
enum DesignTokens {
    static let paper = "paper"
    static let sepia = "sepia"
    static let green = "green"
    static let night = "night"

    static let allThemes = [paper, sepia, green, night]

    /// The theme names in the order the theme picker shows them.
    static let themeOrder = allThemes

    /// The colours of every theme, so a stylesheet and a colour can
    /// come from the same place.
    static let palette: [String: [String: String]] = [
        "paper": [
            "bg": "#fcfbf7",
            "surface": "#f4f2ec",
            "surfaceStrong": "#eae6dc",
            "card": "#ffffff",
            "fg": "#2b2925",
            "muted": "#7a756a",
            "line": "#e6e2d8",
            "accent": "#8a5a2b",
            "accentFg": "#fffaf1",
            "accentSoft": "#eadfce",
            "danger": "#b04a3a",
        ],
        "sepia": [
            "bg": "#f9f1de",
            "surface": "#f1e6cb",
            "surfaceStrong": "#e9dcc0",
            "card": "#fffcf3",
            "fg": "#433828",
            "muted": "#8c7d62",
            "line": "#e8dcc0",
            "accent": "#8a5a2b",
            "accentFg": "#fffaf1",
            "accentSoft": "#efdfc2",
            "danger": "#b04a3a",
        ],
        "green": [
            "bg": "#e9f0e6",
            "surface": "#dce8d8",
            "surfaceStrong": "#cde0c8",
            "card": "#f3f8f1",
            "fg": "#263a2c",
            "muted": "#6f8274",
            "line": "#d3dfd0",
            "accent": "#3f6b4a",
            "accentFg": "#f6fbf5",
            "accentSoft": "#d3e4ce",
            "danger": "#b04a3a",
        ],
        "night": [
            "bg": "#101214",
            "surface": "#181c20",
            "surfaceStrong": "#232830",
            "card": "#21262c",
            "fg": "#d7d3ca",
            "muted": "#8b857a",
            "line": "#262a2e",
            "accent": "#c9a227",
            "accentFg": "#14140f",
            "accentSoft": "#2a2a22",
            "danger": "#d07a68",
        ],
    ]

    /// The hex value of a colour role in a theme.
    static func hex(_ role: String, _ theme: String) -> String {
        return palette[theme]?[role] ?? palette[paper]?[role] ?? "#000000"
    }

    /// The `bg` colour of a theme.
    static func bg(_ theme: String) -> NSColor {
        return NSColor(hex: hex("bg", theme))
    }

    /// The `surface` colour of a theme.
    static func surface(_ theme: String) -> NSColor {
        return NSColor(hex: hex("surface", theme))
    }

    /// The `surfaceStrong` colour of a theme.
    static func surfaceStrong(_ theme: String) -> NSColor {
        return NSColor(hex: hex("surfaceStrong", theme))
    }

    /// The `card` colour of a theme.
    static func card(_ theme: String) -> NSColor {
        return NSColor(hex: hex("card", theme))
    }

    /// The `fg` colour of a theme.
    static func fg(_ theme: String) -> NSColor {
        return NSColor(hex: hex("fg", theme))
    }

    /// The `muted` colour of a theme.
    static func muted(_ theme: String) -> NSColor {
        return NSColor(hex: hex("muted", theme))
    }

    /// The `line` colour of a theme.
    static func line(_ theme: String) -> NSColor {
        return NSColor(hex: hex("line", theme))
    }

    /// The `accent` colour of a theme.
    static func accent(_ theme: String) -> NSColor {
        return NSColor(hex: hex("accent", theme))
    }

    /// The `accentFg` colour of a theme.
    static func accentFg(_ theme: String) -> NSColor {
        return NSColor(hex: hex("accentFg", theme))
    }

    /// The `accentSoft` colour of a theme.
    static func accentSoft(_ theme: String) -> NSColor {
        return NSColor(hex: hex("accentSoft", theme))
    }

    /// The `danger` colour of a theme.
    static func danger(_ theme: String) -> NSColor {
        return NSColor(hex: hex("danger", theme))
    }

    static let radiusSm: CGFloat = 8
    static let radiusMd: CGFloat = 12
    static let radiusLg: CGFloat = 16
    static let radiusPill: CGFloat = 999

    static let spaceXs: CGFloat = 4
    static let spaceSm: CGFloat = 8
    static let spaceMd: CGFloat = 12
    static let spaceLg: CGFloat = 16
    static let spaceXl: CGFloat = 24
}

extension NSColor {
    /// Builds a colour from a `#rrggbb` string, so the palette can live in
    /// one plain text file instead of being written out four times.
    convenience init(hex: String) {
        let cleaned = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        let digits = cleaned.hasPrefix("#") ? String(cleaned.dropFirst()) : cleaned
        var value: UInt64 = 0
        Scanner(string: digits).scanHexInt64(&value)
        let red = CGFloat((value & 0xFF0000) >> 16) / 255
        let green = CGFloat((value & 0x00FF00) >> 8) / 255
        let blue = CGFloat(value & 0x0000FF) / 255
        let alpha = digits.count > 6 ? CGFloat((value & 0xFF000000) >> 24) / 255 : 1
        self.init(srgbRed: red, green: green, blue: blue, alpha: alpha)
    }
}

import AppKit
import Foundation

/// The reading themes every client shares: paper, sepia, green, night.
///
/// The colours live in packages/design-tokens/tokens.json and reach this
/// client through DesignTokens.generated.swift, so the four apps cannot drift
/// apart on their palette.
enum ReaderTheme {
    /// The theme a fresh installation starts with.
    static let defaultTheme = DesignTokens.paper

    /// The theme names in the order the picker cycles through them.
    static let order = DesignTokens.themeOrder

    /// The Chinese name of a theme.
    static func label(_ theme: String) -> String {
        switch theme {
        case DesignTokens.sepia: return "米黄"
        case DesignTokens.green: return "浅绿"
        case DesignTokens.night: return "夜间"
        default: return "纸白"
        }
    }

    /// One-line description shown next to the theme name in the picker.
    static func hint(_ theme: String) -> String {
        switch theme {
        case DesignTokens.sepia:
            return L("柔和的米黄底色，长时间阅读不刺眼", "Warm sepia paper, gentle on the eyes")
        case DesignTokens.green:
            return L("浅绿底色，清爽护眼", "Soft green paper for relaxed reading")
        case DesignTokens.night:
            return L("深色背景，适合夜间和弱光环境", "Dark background for low light")
        default:
            return L("明亮的暖白纸面，默认主题", "Bright warm paper, the default theme")
        }
    }

    /// Whether a theme is the dark one.
    static func isDark(_ theme: String) -> Bool {
        return theme == DesignTokens.night
    }

    /// The theme that follows this one.
    static func next(_ theme: String) -> String {
        let index = order.firstIndex(of: theme) ?? 0
        return order[(index + 1) % order.count]
    }

    /// Reads the stored theme, migrating the old light/dark switch.
    ///
    /// Older builds stored a `ReaderDarkMode` boolean, so a theme that is not
    /// a known name is read from that switch instead.
    static func storedTheme(themeKey: String, darkKey: String) -> String {
        let defaults = UserDefaults.standard
        if let raw = defaults.string(forKey: themeKey), order.contains(raw) {
            return raw
        }
        return defaults.bool(forKey: darkKey) ? DesignTokens.night : defaultTheme
    }

    /// Writes the theme down, so the old switch cannot fight with it.
    static func store(_ theme: String, themeKey: String, darkKey: String) {
        let defaults = UserDefaults.standard
        defaults.set(theme, forKey: themeKey)
        defaults.set(isDark(theme), forKey: darkKey)
    }
}

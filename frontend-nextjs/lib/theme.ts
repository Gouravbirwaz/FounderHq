/**
 * Shared Design Tokens aligned 1:1 with `founderhq_app/lib/core/theme/app_theme.dart`.
 *
 * Uses CSS custom properties from `globals.css` for the Obsidian Dark (#09090B / #12141A)
 * and Executive Slate Light (#F8FAFC / #FFFFFF) dual-theme palette with Steel Cobalt accents.
 */
export const APP_THEME = {
    bg:           "var(--surface-0, #09090B)",
    card:         "var(--card-bg, #12141A)",
    surface:      "var(--surface-2, #16181F)",
    surfaceHover: "var(--surface-3, #1E222D)",
    border:       "var(--border-default, #27272A)",
    borderStrong: "var(--border-hover, #3F4454)",

    // Formal Steel Cobalt accent (#3B82F6 dark / #1D4ED8 light)
    accent:         "var(--accent-violet, #3B82F6)",
    accentCta:      "var(--accent-cta, #2563EB)",
    accentContrast: "var(--accent-contrast, #FFFFFF)",
    accentBright:   "var(--accent-cyan, #60A5FA)",
    accentSoft:     "var(--accent-soft, rgba(59,130,246,0.14))",
    accentBorder:   "var(--accent-border, rgba(59,130,246,0.34))",

    // Semantic financial & status accents (Flutter AppTheme.emerald / roseRed / warnAmber)
    up:           "var(--accent-emerald, #10B981)",
    upBg:         "rgba(16, 185, 129, 0.12)",
    upBorder:     "rgba(16, 185, 129, 0.30)",
    warn:         "var(--accent-amber, #F59E0B)",
    warnBg:       "rgba(245, 158, 11, 0.12)",
    warnBorder:   "rgba(245, 158, 11, 0.28)",
    down:         "var(--accent-rose, #EF4444)",
    downBg:       "rgba(239, 68, 68, 0.12)",
    downBorder:   "rgba(239, 68, 68, 0.30)",
    neutral:      "#64748B",
    neutralBg:    "rgba(100, 116, 139, 0.12)",

    text:         "var(--text-primary, #F4F4F5)",
    textMuted:    "var(--text-secondary, #A1A1AA)",
    textDim:      "var(--text-tertiary, #71717A)",

    mono:         "'JetBrains Mono', 'DM Mono', monospace",
    sans:         "'Outfit', 'Inter', system-ui, sans-serif",

    radiusTile:   "14px",
    radiusCard:   "16px",
    radiusChip:   "12px",
} as const;

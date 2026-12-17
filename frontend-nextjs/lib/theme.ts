/**
 * Shared Design Tokens aligned 1:1 with `founderhq_app/lib/core/theme/app_theme.dart`.
 *
 * Uses CSS custom properties from `globals.css` for the Matte Charcoal Dark (#0C0D0E / #16181A)
 * and Soft Alabaster Light (#F6F7F3 / #FFFFFF) dual-theme palette with Lime Volt (#D5EC5C) accents.
 */
export const APP_THEME = {
    bg:           "var(--surface-0, #0C0D0E)",
    card:         "var(--card-bg, #16181A)",
    surface:      "var(--surface-2, #1F2225)",
    surfaceHover: "var(--surface-3, #26292D)",
    border:       "var(--border-default, #26292D)",
    borderStrong: "var(--border-hover, #383C42)",

    // Signature Lime Volt accent (#D5EC5C dark / #557200 accessible light text + #D5EC5C CTA fill)
    accent:         "var(--accent-violet, #D5EC5C)",
    accentCta:      "var(--accent-cta, #D5EC5C)",
    accentContrast: "var(--accent-contrast, #0C0D0E)",
    accentBright:   "var(--accent-cyan, #E3F57A)",
    accentSoft:     "var(--accent-soft, rgba(213, 236, 92, 0.14))",
    accentBorder:   "var(--accent-border, rgba(213, 236, 92, 0.34))",

    // Semantic financial & status accents (Flutter AppTheme.emerald / roseRed / warnAmber)
    up:           "var(--accent-emerald, #4ADE80)",
    upBg:         "rgba(74, 222, 128, 0.12)",
    upBorder:     "rgba(74, 222, 128, 0.30)",
    warn:         "var(--accent-amber, #F59E0B)",
    warnBg:       "rgba(245, 158, 11, 0.12)",
    warnBorder:   "rgba(245, 158, 11, 0.28)",
    down:         "var(--accent-rose, #F87171)",
    downBg:       "rgba(248, 113, 113, 0.12)",
    downBorder:   "rgba(248, 113, 113, 0.30)",
    neutral:      "#6B7077",
    neutralBg:    "rgba(107, 112, 119, 0.12)",

    text:         "var(--text-primary, #F4F5F6)",
    textMuted:    "var(--text-secondary, #A0A5AC)",
    textDim:      "var(--text-tertiary, #6B7077)",

    mono:         "'JetBrains Mono', 'DM Mono', monospace",
    sans:         "'Plus Jakarta Sans', 'Outfit', 'Inter', system-ui, sans-serif",

    radiusTile:   "16px",
    radiusCard:   "22px",
    radiusChip:   "9999px",
} as const;

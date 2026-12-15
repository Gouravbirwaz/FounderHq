import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class AppTheme {
  static bool isDarkMode = true;

  // Formal Steel Cobalt Brand Accent (Dark & Light)
  static const Color cobaltDark = Color(0xFF3B82F6);
  static const Color cobaltCtaDark = Color(0xFF2563EB);
  static const Color cobaltLight = Color(0xFF1D4ED8);
  static const Color cobaltSoftDark = Color(0x243B82F6);
  static const Color cobaltSoftLight = Color(0x141D4ED8);

  // Semantic Status Tokens
  static const Color emerald = Color(0xFF10B981);
  static const Color emeraldLight = Color(0xFF059669);
  static const Color warnAmber = Color(0xFFF59E0B);
  static const Color roseRed = Color(0xFFEF4444);

  // Obsidian Command Dark Constants (Radial UI / Telemetry)
  static const Color _obsidianBg = Color(0xFF09090B);
  static const Color _obsidianCard = Color(0xFF12141A);
  static const Color _obsidianSurface = Color(0xFF16181F);
  static const Color _obsidianBorder = Color(0xFF27272A);
  static const Color _obsidianTextPrimary = Color(0xFFF4F4F5);
  static const Color _obsidianTextSecondary = Color(0xFFA1A1AA);
  static const Color _obsidianTextTertiary = Color(0xFF71717A);

  // Executive Slate Light Constants (Formal High-Visibility Toggle)
  static const Color lightBg = Color(0xFFF8FAFC);
  static const Color lightCard = Color(0xFFFFFFFF);
  static const Color lightSurface = Color(0xFFF1F5F9);
  static const Color lightBorder = Color(0xFFCBD5E1);

  static const Color lightTextPrimary = Color(0xFF0F172A);
  static const Color lightTextSecondary = Color(0xFF475569);
  static const Color lightTextTertiary = Color(0xFF64748B);

  // Reactive palette getters — switch seamlessly across every page on theme toggle
  static Color get darkBg => isDarkMode ? _obsidianBg : lightBg;
  static Color get darkCard => isDarkMode ? _obsidianCard : lightCard;
  static Color get darkSurface => isDarkMode ? _obsidianSurface : lightSurface;
  static Color get darkBorder => isDarkMode ? _obsidianBorder : lightBorder;

  static Color get textPrimary => isDarkMode ? _obsidianTextPrimary : lightTextPrimary;
  static Color get textSecondary => isDarkMode ? _obsidianTextSecondary : lightTextSecondary;
  static Color get textTertiary => isDarkMode ? _obsidianTextTertiary : lightTextTertiary;

  static Color get gold => isDarkMode ? cobaltDark : cobaltLight;
  static Color get goldBright => isDarkMode ? const Color(0xFF60A5FA) : cobaltLight;
  static Color get goldSoft => isDarkMode ? cobaltSoftDark : cobaltSoftLight;
  static Color get neonYellow => isDarkMode ? cobaltDark : cobaltLight;

  // Legacy color tokens preserved for compatibility across modules
  static Color get charcoal => isDarkMode ? const Color(0xFF090A0C) : lightCard;
  static const Color techBlue = Color(0xFF3B82F6);
  static const Color successGreen = Color(0xFF10B981);
  static const Color accentPurple = Color(0xFF6366F1);
  static const Color mintBackground = Color(0xFFEEF5F3);
  static const Color pastelGreen = Color(0xFFE2F4E6);
  static const Color pastelBlue = Color(0xFFE4EEF7);
  static const Color pastelYellow = Color(0xFFFFFBE5);
  static const Color pastelGrey = Color(0xFFF0F3F2);
  static const Color borderSubtle = Color(0xFFE2E8F0);

  // Context-aware adaptive theme helpers
  static bool isDark(BuildContext context) => Theme.of(context).brightness == Brightness.dark;
  static Color bg(BuildContext context) => isDark(context) ? darkBg : lightBg;
  static Color card(BuildContext context) => isDark(context) ? darkCard : lightCard;
  static Color surface(BuildContext context) => isDark(context) ? darkSurface : lightSurface;
  static Color border(BuildContext context) => isDark(context) ? darkBorder : lightBorder;
  static Color accent(BuildContext context) => isDark(context) ? cobaltDark : cobaltLight;
  static Color accentCta(BuildContext context) => isDark(context) ? cobaltCtaDark : cobaltLight;
  static Color accentSoft(BuildContext context) => isDark(context) ? cobaltSoftDark : cobaltSoftLight;
  static Color titleColor(BuildContext context) => isDark(context) ? textPrimary : lightTextPrimary;
  static Color bodyColor(BuildContext context) => isDark(context) ? textSecondary : lightTextSecondary;
  static Color mutedColor(BuildContext context) => isDark(context) ? textTertiary : lightTextTertiary;

  static ThemeData get darkTheme => _baseDarkTheme;
  static ThemeData get lightTheme => _baseLightTheme;

  static ThemeData get _baseDarkTheme {
    return ThemeData(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: _obsidianBg,
      primaryColor: cobaltDark,
      dividerColor: _obsidianBorder,
      colorScheme: const ColorScheme.dark(
        primary: cobaltDark,
        secondary: cobaltCtaDark,
        surface: _obsidianCard,
        error: roseRed,
        onPrimary: Colors.white,
        onSecondary: Colors.white,
        onSurface: _obsidianTextPrimary,
        onError: Colors.white,
      ),
      textTheme: GoogleFonts.interTextTheme(ThemeData.dark().textTheme).copyWith(
        bodyLarge: GoogleFonts.inter(color: _obsidianTextPrimary),
        bodyMedium: GoogleFonts.inter(color: _obsidianTextSecondary),
      ),
      cardTheme: CardThemeData(
        color: _obsidianCard,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20.0),
          side: const BorderSide(color: _obsidianBorder, width: 1.0),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: _obsidianCard,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: cobaltCtaDark,
        foregroundColor: Colors.white,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: cobaltCtaDark,
          foregroundColor: Colors.white,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14.0),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        ),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: _obsidianBg,
        elevation: 0,
        centerTitle: false,
        iconTheme: IconThemeData(color: _obsidianTextPrimary),
        titleTextStyle: TextStyle(
          color: _obsidianTextPrimary,
          fontWeight: FontWeight.bold,
          fontSize: 18,
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: _obsidianCard,
        indicatorColor: cobaltSoftDark,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return GoogleFonts.jetBrainsMono(color: cobaltDark, fontSize: 10, fontWeight: FontWeight.w700);
          }
          return GoogleFonts.jetBrainsMono(color: _obsidianTextSecondary, fontSize: 10);
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return const IconThemeData(color: cobaltDark);
          }
          return const IconThemeData(color: _obsidianTextSecondary);
        }),
      ),
    );
  }

  static ThemeData get _baseLightTheme {
    return ThemeData(
      brightness: Brightness.light,
      scaffoldBackgroundColor: lightBg,
      primaryColor: cobaltLight,
      dividerColor: lightBorder,
      colorScheme: const ColorScheme.light(
        primary: cobaltLight,
        secondary: cobaltDark,
        surface: lightCard,
        error: roseRed,
        onPrimary: Colors.white,
        onSecondary: Colors.white,
        onSurface: lightTextPrimary,
        onError: Colors.white,
      ),
      textTheme: GoogleFonts.interTextTheme(ThemeData.light().textTheme).copyWith(
        bodyLarge: GoogleFonts.inter(color: lightTextPrimary),
        bodyMedium: GoogleFonts.inter(color: lightTextSecondary),
      ),
      cardTheme: CardThemeData(
        color: lightCard,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20.0),
          side: const BorderSide(color: lightBorder, width: 1.0),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: lightCard,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: cobaltLight,
        foregroundColor: Colors.white,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: cobaltLight,
          foregroundColor: Colors.white,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14.0),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        ),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: lightBg,
        elevation: 0,
        centerTitle: false,
        iconTheme: IconThemeData(color: lightTextPrimary),
        titleTextStyle: TextStyle(
          color: lightTextPrimary,
          fontWeight: FontWeight.bold,
          fontSize: 18,
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: lightCard,
        indicatorColor: cobaltSoftLight,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return GoogleFonts.jetBrainsMono(color: cobaltLight, fontSize: 10, fontWeight: FontWeight.w700);
          }
          return GoogleFonts.jetBrainsMono(color: lightTextSecondary, fontSize: 10);
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return const IconThemeData(color: cobaltLight);
          }
          return const IconThemeData(color: lightTextSecondary);
        }),
      ),
    );
  }
}

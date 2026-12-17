import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class AppTheme {
  static bool isDarkMode = true;

  // Signature Lime-Volt & Matte Charcoal Palette
  static const Color limeVolt = Color(0xFFD5EC5C);
  static const Color limeVoltBright = Color(0xFFE3F57A);
  static const Color limeVoltSoftDark = Color(0x24D5EC5C);
  static const Color limeVoltLight = Color(0xFF557200);
  static const Color limeVoltSoftLight = Color(0x33D5EC5C);
  static const Color onLime = Color(0xFF0C0D0E);

  // Legacy accent aliases mapped to Lime-Volt so existing modules stay cohesive
  static const Color cobaltDark = limeVolt;
  static const Color cobaltCtaDark = limeVolt;
  static const Color cobaltLight = limeVoltLight;
  static const Color cobaltSoftDark = limeVoltSoftDark;
  static const Color cobaltSoftLight = limeVoltSoftLight;

  // Semantic Status Tokens
  static const Color emerald = Color(0xFF4ADE80);
  static const Color emeraldLight = Color(0xFF15803D);
  static const Color warnAmber = Color(0xFFF59E0B);
  static const Color roseRed = Color(0xFFF87171);

  // Matte Charcoal Dark Constants
  static const Color _obsidianBg = Color(0xFF0C0D0E);
  static const Color _obsidianCard = Color(0xFF16181A);
  static const Color _obsidianSurface = Color(0xFF1F2225);
  static const Color _obsidianBorder = Color(0xFF26292D);
  static const Color _obsidianTextPrimary = Color(0xFFF4F5F6);
  static const Color _obsidianTextSecondary = Color(0xFFA0A5AC);
  static const Color _obsidianTextTertiary = Color(0xFF6B7077);

  // Soft Alabaster Light Constants (Clean Light Toggle)
  static const Color lightBg = Color(0xFFF6F7F3);
  static const Color lightCard = Color(0xFFFFFFFF);
  static const Color lightSurface = Color(0xFFECEEE7);
  static const Color lightBorder = Color(0xFFE0E3D8);

  static const Color lightTextPrimary = Color(0xFF111310);
  static const Color lightTextSecondary = Color(0xFF52564E);
  static const Color lightTextTertiary = Color(0xFF7B8077);

  // Reactive palette getters — switch seamlessly across every page on theme toggle
  static Color get darkBg => isDarkMode ? _obsidianBg : lightBg;
  static Color get darkCard => isDarkMode ? _obsidianCard : lightCard;
  static Color get darkSurface => isDarkMode ? _obsidianSurface : lightSurface;
  static Color get darkBorder => isDarkMode ? _obsidianBorder : lightBorder;

  static Color get textPrimary => isDarkMode ? _obsidianTextPrimary : lightTextPrimary;
  static Color get textSecondary => isDarkMode ? _obsidianTextSecondary : lightTextSecondary;
  static Color get textTertiary => isDarkMode ? _obsidianTextTertiary : lightTextTertiary;

  static Color get gold => isDarkMode ? limeVolt : limeVoltLight;
  static Color get goldBright => isDarkMode ? limeVoltBright : limeVoltLight;
  static Color get goldSoft => isDarkMode ? limeVoltSoftDark : limeVoltSoftLight;
  static Color get neonYellow => limeVolt;

  // Legacy color tokens preserved for compatibility across modules
  static Color get charcoal => isDarkMode ? const Color(0xFF0C0D0E) : lightCard;
  static const Color techBlue = Color(0xFFD5EC5C);
  static const Color successGreen = Color(0xFF4ADE80);
  static const Color accentPurple = Color(0xFFA3E635);
  static const Color mintBackground = Color(0xFFEEF5F3);
  static const Color pastelGreen = Color(0xFFE2F4E6);
  static const Color pastelBlue = Color(0xFFE4EEF7);
  static const Color pastelYellow = Color(0xFFFFFBE5);
  static const Color pastelGrey = Color(0xFFF0F3F2);
  static const Color borderSubtle = Color(0xFFE2E8F0);

  // Context-aware adaptive theme helpers
  static bool isDark(BuildContext context) => Theme.of(context).brightness == Brightness.dark;
  static Color bg(BuildContext context) => isDark(context) ? _obsidianBg : lightBg;
  static Color card(BuildContext context) => isDark(context) ? _obsidianCard : lightCard;
  static Color surface(BuildContext context) => isDark(context) ? _obsidianSurface : lightSurface;
  static Color border(BuildContext context) => isDark(context) ? _obsidianBorder : lightBorder;
  static Color accent(BuildContext context) => isDark(context) ? limeVolt : limeVoltLight;
  static Color accentFill(BuildContext context) => limeVolt;
  static Color accentCta(BuildContext context) => limeVolt;
  static Color onAccent(BuildContext context) => onLime;
  static Color accentSoft(BuildContext context) => isDark(context) ? limeVoltSoftDark : limeVoltSoftLight;
  static Color titleColor(BuildContext context) => isDark(context) ? _obsidianTextPrimary : lightTextPrimary;
  static Color bodyColor(BuildContext context) => isDark(context) ? _obsidianTextSecondary : lightTextSecondary;
  static Color mutedColor(BuildContext context) => isDark(context) ? _obsidianTextTertiary : lightTextTertiary;

  static ThemeData get darkTheme => _baseDarkTheme;
  static ThemeData get lightTheme => _baseLightTheme;

  static ThemeData get _baseDarkTheme {
    return ThemeData(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: _obsidianBg,
      primaryColor: limeVolt,
      dividerColor: _obsidianBorder,
      colorScheme: const ColorScheme.dark(
        primary: limeVolt,
        secondary: limeVoltBright,
        surface: _obsidianCard,
        error: roseRed,
        onPrimary: onLime,
        onSecondary: onLime,
        onSurface: _obsidianTextPrimary,
        onError: Colors.white,
      ),
      textTheme: GoogleFonts.plusJakartaSansTextTheme(ThemeData.dark().textTheme).copyWith(
        bodyLarge: GoogleFonts.plusJakartaSans(color: _obsidianTextPrimary),
        bodyMedium: GoogleFonts.plusJakartaSans(color: _obsidianTextSecondary),
      ),
      cardTheme: CardThemeData(
        color: _obsidianCard,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24.0),
          side: const BorderSide(color: _obsidianBorder, width: 1.0),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: _obsidianCard,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: limeVolt,
        foregroundColor: onLime,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: limeVolt,
          foregroundColor: onLime,
          elevation: 0,
          textStyle: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w700, fontSize: 14),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(999.0),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 14),
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: _obsidianBg,
        elevation: 0,
        centerTitle: false,
        iconTheme: const IconThemeData(color: _obsidianTextPrimary),
        titleTextStyle: GoogleFonts.plusJakartaSans(
          color: _obsidianTextPrimary,
          fontWeight: FontWeight.w700,
          fontSize: 19,
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: _obsidianCard,
        indicatorColor: limeVoltSoftDark,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return GoogleFonts.plusJakartaSans(color: limeVolt, fontSize: 11, fontWeight: FontWeight.w700);
          }
          return GoogleFonts.plusJakartaSans(color: _obsidianTextSecondary, fontSize: 11);
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return const IconThemeData(color: limeVolt);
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
      primaryColor: limeVoltLight,
      dividerColor: lightBorder,
      colorScheme: const ColorScheme.light(
        primary: limeVolt,
        secondary: limeVoltLight,
        surface: lightCard,
        error: roseRed,
        onPrimary: onLime,
        onSecondary: onLime,
        onSurface: lightTextPrimary,
        onError: Colors.white,
      ),
      textTheme: GoogleFonts.plusJakartaSansTextTheme(ThemeData.light().textTheme).copyWith(
        bodyLarge: GoogleFonts.plusJakartaSans(color: lightTextPrimary),
        bodyMedium: GoogleFonts.plusJakartaSans(color: lightTextSecondary),
      ),
      cardTheme: CardThemeData(
        color: lightCard,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24.0),
          side: const BorderSide(color: lightBorder, width: 1.0),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: lightCard,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: limeVolt,
        foregroundColor: onLime,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: limeVolt,
          foregroundColor: onLime,
          elevation: 0,
          textStyle: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w700, fontSize: 14),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(999.0),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 14),
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: lightBg,
        elevation: 0,
        centerTitle: false,
        iconTheme: const IconThemeData(color: lightTextPrimary),
        titleTextStyle: GoogleFonts.plusJakartaSans(
          color: lightTextPrimary,
          fontWeight: FontWeight.w700,
          fontSize: 19,
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: lightCard,
        indicatorColor: limeVoltSoftLight,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return GoogleFonts.plusJakartaSans(color: lightTextPrimary, fontSize: 11, fontWeight: FontWeight.w700);
          }
          return GoogleFonts.plusJakartaSans(color: lightTextSecondary, fontSize: 11);
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return const IconThemeData(color: limeVoltLight);
          }
          return const IconThemeData(color: lightTextSecondary);
        }),
      ),
    );
  }
}

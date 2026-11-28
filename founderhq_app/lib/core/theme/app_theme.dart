import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class AppTheme {
  // Uniform Pitch-Black & Stark White Monochrome Palette
  static const Color gold = Color(0xFFFFFFFF);
  static const Color goldBright = Color(0xFFE4E4E7);
  static const Color goldSoft = Color(0x18FFFFFF);
  static const Color emerald = Color(0xFF10B981);
  static const Color warnAmber = Color(0xFFA1A1AA);
  static const Color roseRed = Color(0xFFEF4444);

  static const Color darkBg = Color(0xFF000000);
  static const Color darkCard = Color(0xFF0C0C0E);
  static const Color darkSurface = Color(0xFF121216);
  static const Color darkBorder = Color(0xFF1E1E22);

  static const Color textPrimary = Color(0xFFFFFFFF);
  static const Color textSecondary = Color(0xFFA1A1AA);
  static const Color textTertiary = Color(0xFF71717A);

  // Legacy color tokens preserved for compatibility across older modules
  static const Color charcoal = Color(0xFF090A0C);
  static const Color techBlue = Color(0xFF007AFF);
  static const Color successGreen = Color(0xFF10B981);
  static const Color accentPurple = Color(0xFF8B5CF6);
  static const Color mintBackground = Color(0xFFEEF5F3);
  static const Color pastelGreen = Color(0xFFE2F4E6);
  static const Color pastelBlue = Color(0xFFE4EEF7);
  static const Color pastelYellow = Color(0xFFFFFBE5);
  static const Color pastelGrey = Color(0xFFF0F3F2);
  static const Color neonYellow = Color(0xFFFFFFFF);
  static const Color borderSubtle = Color(0xFFE5E9E8);

  static Color titleColor(BuildContext context) => Colors.white;
  static Color bodyColor(BuildContext context) => textSecondary;
  static Color mutedColor(BuildContext context) => textTertiary;

  static ThemeData get darkTheme => _baseDarkTheme;
  static ThemeData get lightTheme => _baseDarkTheme;

  static ThemeData get _baseDarkTheme {
    return ThemeData(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: darkBg,
      primaryColor: Colors.white,
      dividerColor: darkBorder,
      colorScheme: const ColorScheme.dark(
        primary: Colors.white,
        secondary: Colors.white,
        surface: darkCard,
        error: Colors.redAccent,
        onPrimary: Colors.black,
        onSecondary: Colors.black,
        onSurface: Colors.white,
        onError: Colors.white,
      ),
      textTheme: GoogleFonts.interTextTheme(ThemeData.dark().textTheme).copyWith(
        bodyLarge: GoogleFonts.inter(color: Colors.white),
        bodyMedium: GoogleFonts.inter(color: textSecondary),
      ),
      cardTheme: CardThemeData(
        color: darkCard,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20.0),
          side: const BorderSide(color: darkBorder, width: 1.0),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: darkBg,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: Colors.white,
        foregroundColor: Colors.black,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: Colors.white,
          foregroundColor: Colors.black,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14.0),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        ),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.black,
        elevation: 0,
        centerTitle: false,
        iconTheme: IconThemeData(color: Colors.white),
        titleTextStyle: TextStyle(
          color: Colors.white,
          fontWeight: FontWeight.bold,
          fontSize: 18,
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: darkCard,
        indicatorColor: const Color(0x1AFFFFFF),
        labelTextStyle: MaterialStateProperty.resolveWith((states) {
          if (states.contains(MaterialState.selected)) {
            return GoogleFonts.jetBrainsMono(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700);
          }
          return GoogleFonts.jetBrainsMono(color: textSecondary, fontSize: 10);
        }),
        iconTheme: MaterialStateProperty.resolveWith((states) {
          if (states.contains(MaterialState.selected)) {
            return const IconThemeData(color: Colors.white);
          }
          return const IconThemeData(color: textSecondary);
        }),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class AppTheme {
  static const Color charcoal = Color(0xFF090A0C); // Sleek sidebar black/slate
  static const Color techBlue = Color(0xFF007AFF);
  static const Color successGreen = Color(0xFF10B981);
  static const Color accentPurple = Color(0xFF8B5CF6);
  
  // Custom colors for image-like UI alignment
  static const Color mintBackground = Color(0xFFEEF5F3);
  static const Color pastelGreen = Color(0xFFE2F4E6);
  static const Color pastelBlue = Color(0xFFE4EEF7);
  static const Color pastelYellow = Color(0xFFFFFBE5);
  static const Color pastelGrey = Color(0xFFF0F3F2);
  static const Color neonYellow = Color(0xFFEDF88B); // Neon yellow sidebar active pill
  static const Color borderSubtle = Color(0xFFE5E9E8);

  // New premium monochrome dark constants
  static const Color darkBg = Color(0xFF000000); // Pitch black
  static const Color darkCard = Color(0xFF0C0C0E); // Sleek dark card background
  static const Color darkBorder = Color(0xFF1E1E22); // Subtle white-translucent border

  // Dynamic getters for text contrast styling
  static Color titleColor(BuildContext context) => Colors.white;
  static Color bodyColor(BuildContext context) => const Color(0xFFA1A1AA);
  static Color mutedColor(BuildContext context) => const Color(0xFF71717A);

  static ThemeData get darkTheme {
    return _baseDarkTheme;
  }

  static ThemeData get lightTheme {
    return _baseDarkTheme;
  }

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
        bodyMedium: GoogleFonts.inter(color: const Color(0xFFA1A1AA)),
      ),
      cardTheme: CardThemeData(
        color: darkCard,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24.0),
          side: const BorderSide(color: darkBorder, width: 1.0),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: darkBg,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(32)),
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
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24.0),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
        ),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.black,
        elevation: 0,
        centerTitle: false,
        iconTheme: IconThemeData(color: Colors.white),
        titleTextStyle: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 18),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: darkCard,
        indicatorColor: Colors.white.withOpacity(0.1),
        labelTextStyle: MaterialStateProperty.resolveWith((states) {
          if (states.contains(MaterialState.selected)) {
            return const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold);
          }
          return const TextStyle(color: Color(0xFFA1A1AA), fontSize: 12);
        }),
        iconTheme: MaterialStateProperty.resolveWith((states) {
          if (states.contains(MaterialState.selected)) {
            return const IconThemeData(color: Colors.white);
          }
          return const IconThemeData(color: Color(0xFFA1A1AA));
        }),
      ),
    );
  }
}

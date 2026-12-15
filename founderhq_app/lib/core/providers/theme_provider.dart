import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import '../theme/app_theme.dart';

/// Persisted theme controller switching between Obsidian Dark and Executive Slate Light.
class ThemeNotifier extends Notifier<ThemeMode> {
  static const String _boxName = 'settings';
  static const String _key = 'theme_mode';

  @override
  ThemeMode build() {
    ThemeMode initial = ThemeMode.dark;
    try {
      if (Hive.isBoxOpen(_boxName)) {
        final raw = Hive.box(_boxName).get(_key)?.toString();
        if (raw == 'light') initial = ThemeMode.light;
      }
    } catch (_) {}
    AppTheme.isDarkMode = initial == ThemeMode.dark;
    return initial;
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    AppTheme.isDarkMode = mode == ThemeMode.dark;
    state = mode;
    try {
      final box = Hive.isBoxOpen(_boxName) ? Hive.box(_boxName) : await Hive.openBox(_boxName);
      await box.put(_key, mode == ThemeMode.light ? 'light' : 'dark');
    } catch (_) {}
  }

  Future<void> toggleTheme() async {
    await setThemeMode(state == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark);
  }
}

final themeModeProvider = NotifierProvider<ThemeNotifier, ThemeMode>(
  ThemeNotifier.new,
);

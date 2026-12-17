import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';

/// Shared mobile UI tokens aligned natively with FounderHQ AppTheme:
/// Pitch-black (#000000) / Card (#0C0C0E) / Surface (#121216) / Stark white accent (#FFFFFF),
/// Emerald (#10B981) positive status, rounded cards (14-16px), Outfit headings, Inter body, JetBrainsMono meta.
class VT {
  static Color get bg => AppTheme.darkBg;
  static Color get card => AppTheme.darkCard;
  static Color get surface => AppTheme.darkSurface;
  static Color get border => AppTheme.darkBorder;
  static Color get borderStrong => AppTheme.isDarkMode ? const Color(0xFF3F4454) : const Color(0xFF94A3B8);

  static Color get gold => AppTheme.gold;
  static Color get goldBright => AppTheme.goldBright;
  static Color get goldBg => AppTheme.goldSoft;

  static Color get text => AppTheme.textPrimary;
  static Color get muted => AppTheme.textSecondary;
  static Color get dim => AppTheme.textTertiary;
  static const Color emerald = AppTheme.emerald;
  static const Color danger = AppTheme.roseRed;

  static const BorderRadius cardRadius = BorderRadius.all(Radius.circular(22));
  static const BorderRadius controlRadius = BorderRadius.all(Radius.circular(999));
  static const BorderRadius badgeRadius = BorderRadius.all(Radius.circular(999));
  static const RoundedRectangleBorder sheetShape = RoundedRectangleBorder(
    borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
  );
  static const RoundedRectangleBorder dialogShape = RoundedRectangleBorder(
    borderRadius: BorderRadius.all(Radius.circular(24)),
  );

  static BoxDecoration boxDecoration({
    Color? color,
    bool highlighted = false,
    bool isDanger = false,
    double radius = 14,
  }) {
    return BoxDecoration(
      color: color ?? card,
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(
        color: isDanger
            ? danger.withValues(alpha: 0.55)
            : (highlighted ? gold.withValues(alpha: 0.45) : border),
        width: 1,
      ),
    );
  }

  static TextStyle serif(double size, {FontWeight weight = FontWeight.w700, Color? color}) {
    return GoogleFonts.outfit(
      fontSize: size,
      fontWeight: weight,
      color: color ?? text,
      height: 1.25,
    );
  }

  static TextStyle mono(
    double size, {
    FontWeight weight = FontWeight.w600,
    Color? color,
    double letterSpacing = 0.8,
  }) {
    return GoogleFonts.jetBrainsMono(
      fontSize: size,
      fontWeight: weight,
      color: color ?? muted,
      letterSpacing: letterSpacing,
    );
  }

  static InputDecoration inputDecoration(String label, {String? hint}) {
    return InputDecoration(
      labelText: label,
      hintText: hint,
      labelStyle: GoogleFonts.inter(color: muted, fontSize: 12),
      hintStyle: GoogleFonts.inter(color: dim, fontSize: 13),
      filled: true,
      fillColor: surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      enabledBorder: OutlineInputBorder(
        borderRadius: controlRadius,
        borderSide: BorderSide(color: border, width: 1),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: controlRadius,
        borderSide: BorderSide(color: gold, width: 1),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: controlRadius,
        borderSide: const BorderSide(color: danger, width: 1),
      ),
    );
  }

  static String formatMoney(dynamic amount, [String currency = 'INR']) {
    final val = (amount is num) ? amount.toDouble() : double.tryParse(amount?.toString() ?? '') ?? 0.0;
    final prefix = currency.toUpperCase() == 'USD' ? '\$' : '₹';
    return '$prefix${val.toStringAsFixed(0)}';
  }
}

class VBadge extends StatelessWidget {
  final String label;
  final bool highlight;
  final bool danger;

  const VBadge(this.label, {super.key, this.highlight = false, this.danger = false});

  @override
  Widget build(BuildContext context) {
    final fg = danger ? VT.danger : (highlight ? VT.emerald : VT.muted);
    final bd = danger
        ? VT.danger.withValues(alpha: 0.45)
        : (highlight ? VT.emerald.withValues(alpha: 0.45) : VT.border);
    final bg = danger
        ? const Color(0x18EF4444)
        : (highlight ? const Color(0x1810B981) : VT.surface);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: VT.badgeRadius,
        border: Border.all(color: bd, width: 1),
      ),
      child: Text(
        label.toUpperCase(),
        style: VT.mono(9.5, color: fg, weight: FontWeight.w700, letterSpacing: 0.7),
      ),
    );
  }
}

class VPrimaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool loading;
  final bool compact;

  const VPrimaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.loading = false,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: VT.controlRadius,
      onTap: loading ? null : onPressed,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: compact ? 14 : 18, vertical: compact ? 10 : 14),
        decoration: BoxDecoration(
          color: onPressed == null ? VT.surface : AppTheme.limeVolt,
          borderRadius: VT.controlRadius,
          border: Border.all(
            color: onPressed == null ? VT.border : AppTheme.limeVolt,
            width: 1,
          ),
        ),
        alignment: Alignment.center,
        child: loading
            ? const SizedBox(
                width: 15,
                height: 15,
                child: CircularProgressIndicator(strokeWidth: 2, color: AppTheme.onLime),
              )
            : Text(
                label.toUpperCase(),
                style: VT.mono(
                  compact ? 10 : 11,
                  color: onPressed == null ? VT.dim : AppTheme.onLime,
                  weight: FontWeight.w700,
                ),
              ),
      ),
    );
  }
}

class VSecondaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool highlight;
  final bool danger;
  final bool compact;

  const VSecondaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.highlight = false,
    this.danger = false,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) {
    final fg = danger ? VT.danger : (highlight ? VT.text : VT.muted);
    final bd = danger
        ? VT.danger.withValues(alpha: 0.5)
        : (highlight ? VT.gold.withValues(alpha: 0.45) : VT.borderStrong);
    return InkWell(
      borderRadius: VT.controlRadius,
      onTap: onPressed,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: compact ? 12 : 16, vertical: compact ? 9 : 12),
        decoration: BoxDecoration(
          color: highlight ? VT.goldBg : VT.surface,
          borderRadius: VT.controlRadius,
          border: Border.all(color: bd, width: 1),
        ),
        alignment: Alignment.center,
        child: Text(
          label.toUpperCase(),
          style: VT.mono(compact ? 9.5 : 10.5, color: fg, weight: FontWeight.w600),
        ),
      ),
    );
  }
}

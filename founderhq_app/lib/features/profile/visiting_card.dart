import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/flippable_card.dart';

enum CardThemePreset {
  limeVolt,
  alabaster,
  carbonMono,
  roleSignal,
}

class VisitingCardConfig {
  final CardThemePreset preset;
  final bool showVenture;
  final bool showContact;
  final int nonce;

  const VisitingCardConfig({
    this.preset = CardThemePreset.limeVolt,
    this.showVenture = true,
    this.showContact = true,
    this.nonce = 1,
  });

  VisitingCardConfig copyWith({
    CardThemePreset? preset,
    bool? showVenture,
    bool? showContact,
    int? nonce,
  }) {
    return VisitingCardConfig(
      preset: preset ?? this.preset,
      showVenture: showVenture ?? this.showVenture,
      showContact: showContact ?? this.showContact,
      nonce: nonce ?? this.nonce,
    );
  }
}

class _ResolvedCardPalette {
  final List<Color> gradient;
  final Color border;
  final Color accent;
  final Color textPrimary;
  final Color textSecondary;
  final Color textMuted;
  final Color chipBg;
  final Color chipFg;

  const _ResolvedCardPalette({
    required this.gradient,
    required this.border,
    required this.accent,
    required this.textPrimary,
    required this.textSecondary,
    required this.textMuted,
    required this.chipBg,
    required this.chipFg,
  });
}

const Map<String, Color> roleAccentColors = {
  'founder': AppTheme.limeVolt,
  'investor': AppTheme.emerald,
  'mentor': Color(0xFFA3E635),
  'vendor': AppTheme.warnAmber,
  'student': Color(0xFF94A3B8),
};

_ResolvedCardPalette _resolvePalette(CardThemePreset preset, String role) {
  switch (preset) {
    case CardThemePreset.alabaster:
      return const _ResolvedCardPalette(
        gradient: [Color(0xFFFFFFFF), Color(0xFFF6F7F3), Color(0xFFECEEE7)],
        border: Color(0xFFD5DAC7),
        accent: AppTheme.limeVoltLight,
        textPrimary: Color(0xFF111310),
        textSecondary: Color(0xFF52564E),
        textMuted: Color(0xFF7B8077),
        chipBg: AppTheme.limeVolt,
        chipFg: AppTheme.onLime,
      );
    case CardThemePreset.carbonMono:
      return const _ResolvedCardPalette(
        gradient: [Color(0xFF0A0B0C), Color(0xFF141618), Color(0xFF0C0D0E)],
        border: Color(0xFF2E3238),
        accent: Color(0xFFE4E6EA),
        textPrimary: Color(0xFFF4F5F6),
        textSecondary: Color(0xFFA0A5AC),
        textMuted: Color(0xFF6B7077),
        chipBg: Color(0xFF26292D),
        chipFg: Color(0xFFF4F5F6),
      );
    case CardThemePreset.roleSignal:
      final roleAccent = roleAccentColors[role] ?? AppTheme.limeVolt;
      return _ResolvedCardPalette(
        gradient: const [Color(0xFF0C0D0E), Color(0xFF16181A), Color(0xFF111315)],
        border: roleAccent.withValues(alpha: 0.42),
        accent: roleAccent,
        textPrimary: const Color(0xFFF4F5F6),
        textSecondary: const Color(0xFFA0A5AC),
        textMuted: const Color(0xFF6B7077),
        chipBg: roleAccent,
        chipFg: AppTheme.onLime,
      );
    case CardThemePreset.limeVolt:
      return const _ResolvedCardPalette(
        gradient: [Color(0xFF0C0D0E), Color(0xFF16181A), Color(0xFF121416)],
        border: Color(0xFF26292D),
        accent: AppTheme.limeVolt,
        textPrimary: Color(0xFFF4F5F6),
        textSecondary: Color(0xFFA0A5AC),
        textMuted: Color(0xFF6B7077),
        chipBg: AppTheme.limeVolt,
        chipFg: AppTheme.onLime,
      );
  }
}

String _buildCredentialSerial(Map<String, dynamic> user, int nonce) {
  final created = user['created_at']?.toString() ?? '';
  final year = created.length >= 4 ? created.substring(2, 4) : '26';
  final rawId = (user['id'] ?? user['_id'] ?? 'FHQ1')
      .toString()
      .replaceAll('-', '')
      .toUpperCase();
  final tail = rawId.length >= 4 ? rawId.substring(0, 4) : rawId.padRight(4, '0');
  return 'FHQ-$year-$tail-${nonce.toString().padLeft(2, '0')}';
}

String _buildDynamicVCard(
  Map<String, dynamic> user, {
  String? companyName,
  required VisitingCardConfig config,
}) {
  final name = (user['name'] ?? 'Founder').toString().trim();
  final role = (user['role'] ?? 'founder').toString().toUpperCase();
  final company = (companyName != null && companyName.trim().isNotEmpty)
      ? companyName.trim()
      : (user['company']?.toString().trim().isNotEmpty == true
          ? user['company'].toString().trim()
          : 'FounderHQ');
  final email = (user['email'] ?? '').toString().trim();
  final phone = (user['phone_number'] ?? '').toString().trim();

  final buf = StringBuffer()
    ..writeln('BEGIN:VCARD')
    ..writeln('VERSION:3.0')
    ..writeln('FN:$name')
    ..writeln('N:$name')
    ..writeln('TITLE:$role');
  if (config.showVenture) {
    buf.writeln('ORG:$company');
  }
  if (config.showContact && phone.isNotEmpty) {
    buf.writeln('TEL;TYPE=CELL:$phone');
  }
  if (config.showContact && email.isNotEmpty) {
    buf.writeln('EMAIL:$email');
  }
  buf.writeln('NOTE:Credential ${_buildCredentialSerial(user, config.nonce)}');
  buf.write('END:VCARD');
  return buf.toString();
}

Future<void> showDynamicCardGenerator(
  BuildContext context, {
  required Map<String, dynamic> user,
  required ImageProvider avatarImage,
  Map<dynamic, dynamic>? activeCompany,
}) async {
  final companyName = activeCompany?['company_name']?.toString();
  final stageLabel = activeCompany?['stage']?.toString();

  await showGeneralDialog(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'Dynamic Card Generator',
    barrierColor: Colors.black.withValues(alpha: 0.82),
    transitionDuration: const Duration(milliseconds: 280),
    transitionBuilder: (ctx, a1, a2, child) {
      final curve = CurvedAnimation(parent: a1, curve: Curves.easeOutCubic);
      return Transform.scale(
        scale: 0.94 + (0.06 * curve.value),
        child: FadeTransition(opacity: a1, child: child),
      );
    },
    pageBuilder: (ctx, _, _) {
      return BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
        child: Material(
          color: Colors.transparent,
          child: _DynamicCardStudio(
            user: user,
            avatarImage: avatarImage,
            companyName: companyName,
            stageLabel: stageLabel,
          ),
        ),
      );
    },
  );
}

class _DynamicCardStudio extends StatefulWidget {
  final Map<String, dynamic> user;
  final ImageProvider avatarImage;
  final String? companyName;
  final String? stageLabel;

  const _DynamicCardStudio({
    required this.user,
    required this.avatarImage,
    this.companyName,
    this.stageLabel,
  });

  @override
  State<_DynamicCardStudio> createState() => _DynamicCardStudioState();
}

class _DynamicCardStudioState extends State<_DynamicCardStudio> {
  VisitingCardConfig _config = const VisitingCardConfig();
  bool _flipped = false;
  bool _isGenerating = true;
  bool _copied = false;

  @override
  void initState() {
    super.initState();
    _triggerGeneration();
  }

  Future<void> _triggerGeneration({bool bumpNonce = false}) async {
    setState(() {
      _isGenerating = true;
      _copied = false;
      if (bumpNonce) {
        _config = _config.copyWith(nonce: _config.nonce + 1);
      }
    });
    await Future.delayed(const Duration(milliseconds: 420));
    if (mounted) {
      setState(() => _isGenerating = false);
    }
  }

  Future<void> _copyVCard() async {
    final vCard = _buildDynamicVCard(
      widget.user,
      companyName: widget.companyName,
      config: _config,
    );
    await Clipboard.setData(ClipboardData(text: vCard));
    if (!mounted) return;
    setState(() => _copied = true);
    Future.delayed(const Duration(seconds: 2), () {
      if (mounted) setState(() => _copied = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    final cardCol = AppTheme.card(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final accentCol = AppTheme.accent(context);
    final ctaCol = AppTheme.accentCta(context);

    final presets = <(CardThemePreset, String)>[
      (CardThemePreset.limeVolt, 'Lime Volt'),
      (CardThemePreset.alabaster, 'Alabaster'),
      (CardThemePreset.carbonMono, 'Carbon'),
      (CardThemePreset.roleSignal, 'Role'),
    ];

    return SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 20),
          child: Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: cardCol,
              borderRadius: BorderRadius.circular(26),
              border: Border.all(color: borderCol),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Studio Header
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: AppTheme.accentSoft(context),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(Icons.auto_awesome, size: 17, color: accentCol),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Dynamic Card Studio',
                            style: GoogleFonts.plusJakartaSans(
                              color: titleCol,
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          Text(
                            'Generated live from your profile & venture',
                            style: GoogleFonts.plusJakartaSans(
                              color: bodyCol,
                              fontSize: 11.5,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: () => Navigator.of(context).pop(),
                      icon: Icon(Icons.close, color: bodyCol, size: 20),
                    ),
                  ],
                ),
                const SizedBox(height: 16),

                // Generated Interactive Card Preview
                GestureDetector(
                  onTap: _isGenerating ? null : () => setState(() => _flipped = !_flipped),
                  child: AspectRatio(
                    aspectRatio: 1.5,
                    child: AnimatedSwitcher(
                      duration: const Duration(milliseconds: 260),
                      child: _isGenerating
                          ? Container(
                              key: const ValueKey('generating'),
                              decoration: BoxDecoration(
                                color: surfaceCol,
                                borderRadius: BorderRadius.circular(22),
                                border: Border.all(color: borderCol),
                              ),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  SizedBox(
                                    width: 26,
                                    height: 26,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2.4,
                                      color: accentCol,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  Text(
                                    'GENERATING CREDENTIAL...',
                                    style: GoogleFonts.jetBrainsMono(
                                      color: accentCol,
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                      letterSpacing: 1.2,
                                    ),
                                  ),
                                ],
                              ),
                            )
                          : FlippableCard(
                              key: ValueKey('card_${_config.preset.name}_${_config.nonce}'),
                              front: VisitingCardFront(
                                user: widget.user,
                                avatarImage: widget.avatarImage,
                                companyName: widget.companyName,
                                stageLabel: widget.stageLabel,
                                config: _config,
                              ),
                              back: VisitingCardBack(
                                user: widget.user,
                                companyName: widget.companyName,
                                config: _config,
                              ),
                              showBack: _flipped,
                            ),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                Center(
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.flip, size: 13, color: accentCol),
                      const SizedBox(width: 6),
                      Text(
                        _flipped ? 'Showing QR back • Tap to flip' : 'Tap card to flip for dynamic QR',
                        style: GoogleFonts.plusJakartaSans(
                          color: bodyCol,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),

                // Dynamic Preset Selector
                Text(
                  'STYLE PRESET',
                  style: GoogleFonts.jetBrainsMono(
                    color: AppTheme.mutedColor(context),
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 1.1,
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: presets.map((item) {
                    final selected = _config.preset == item.$1;
                    return GestureDetector(
                      onTap: () {
                        setState(() => _config = _config.copyWith(preset: item.$1));
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                        decoration: BoxDecoration(
                          color: selected ? ctaCol : surfaceCol,
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(color: selected ? ctaCol : borderCol),
                        ),
                        child: Text(
                          item.$2,
                          style: GoogleFonts.plusJakartaSans(
                            color: selected ? AppTheme.onLime : titleCol,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 14),

                // Dynamic Data Toggles
                Row(
                  children: [
                    _StudioToggleChip(
                      label: 'Show Venture',
                      active: _config.showVenture,
                      onTap: () => setState(
                        () => _config = _config.copyWith(showVenture: !_config.showVenture),
                      ),
                    ),
                    const SizedBox(width: 8),
                    _StudioToggleChip(
                      label: 'Contact in QR',
                      active: _config.showContact,
                      onTap: () => setState(
                        () => _config = _config.copyWith(showContact: !_config.showContact),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 18),

                // Studio Action Buttons
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _isGenerating ? null : () => _triggerGeneration(bumpNonce: true),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: titleCol,
                          side: BorderSide(color: borderCol),
                          padding: const EdgeInsets.symmetric(vertical: 13),
                          shape: const StadiumBorder(),
                        ),
                        icon: const Icon(Icons.refresh_rounded, size: 17),
                        label: Text(
                          'Regenerate',
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: _isGenerating ? null : _copyVCard,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: ctaCol,
                          foregroundColor: AppTheme.onLime,
                          elevation: 0,
                          padding: const EdgeInsets.symmetric(vertical: 13),
                          shape: const StadiumBorder(),
                        ),
                        icon: Icon(_copied ? Icons.check : Icons.copy_rounded, size: 16),
                        label: Text(
                          _copied ? 'Copied vCard' : 'Copy vCard',
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _StudioToggleChip extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _StudioToggleChip({
    required this.label,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final accentCol = AppTheme.accent(context);
    final bodyCol = AppTheme.bodyColor(context);

    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(
          color: active ? AppTheme.accentSoft(context) : surfaceCol,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: active ? accentCol.withValues(alpha: 0.45) : borderCol,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              active ? Icons.check_circle_rounded : Icons.circle_outlined,
              size: 14,
              color: active ? accentCol : bodyCol,
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: GoogleFonts.plusJakartaSans(
                color: active ? accentCol : bodyCol,
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class VisitingCardFront extends StatelessWidget {
  final Map<String, dynamic> user;
  final ImageProvider avatarImage;
  final String? companyName;
  final String? stageLabel;
  final VisitingCardConfig config;

  const VisitingCardFront({
    super.key,
    required this.user,
    required this.avatarImage,
    this.companyName,
    this.stageLabel,
    this.config = const VisitingCardConfig(),
  });

  @override
  Widget build(BuildContext context) {
    final name = (user['name'] ?? 'Founder').toString();
    final role = (user['role'] ?? 'founder').toString().toLowerCase();
    final verified = user['vetting_badge'] == true;
    final company = (companyName != null && companyName!.trim().isNotEmpty)
        ? companyName!.trim()
        : (user['company']?.toString().trim().isNotEmpty == true
            ? user['company'].toString().trim()
            : 'FounderHQ Member');
    final ventureSubtitle = (stageLabel != null && stageLabel!.trim().isNotEmpty)
        ? '$company • ${stageLabel!.trim()}'
        : company;
    final serial = _buildCredentialSerial(user, config.nonce);
    final pal = _resolvePalette(config.preset, role);

    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: pal.border, width: 1.15),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: pal.gradient,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.34),
            blurRadius: 24,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: Stack(
          children: [
            Positioned(
              right: -55,
              top: -55,
              child: Container(
                width: 200,
                height: 200,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      pal.accent.withValues(alpha: 0.16),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 20, 22, 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  // Top Row: Brand & Role Pill
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 28,
                            height: 28,
                            decoration: BoxDecoration(
                              color: pal.accent.withValues(alpha: 0.16),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: pal.accent.withValues(alpha: 0.45)),
                            ),
                            child: Icon(
                              verified ? Icons.verified_outlined : Icons.shield_outlined,
                              color: pal.accent,
                              size: 16,
                            ),
                          ),
                          const SizedBox(width: 9),
                          Text(
                            'FounderHQ',
                            style: GoogleFonts.plusJakartaSans(
                              color: pal.textPrimary,
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.2,
                            ),
                          ),
                        ],
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
                        decoration: BoxDecoration(
                          color: pal.chipBg,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          role.toUpperCase(),
                          style: GoogleFonts.jetBrainsMono(
                            color: pal.chipFg,
                            fontSize: 10,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 1.0,
                          ),
                        ),
                      ),
                    ],
                  ),

                  // Center Identity Row
                  Row(
                    children: [
                      Container(
                        width: 62,
                        height: 62,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(color: pal.accent, width: 2),
                          image: DecorationImage(
                            image: avatarImage,
                            fit: BoxFit.cover,
                          ),
                        ),
                      ),
                      const SizedBox(width: 15),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: GoogleFonts.plusJakartaSans(
                                color: pal.textPrimary,
                                fontSize: 20,
                                fontWeight: FontWeight.w800,
                                letterSpacing: -0.3,
                              ),
                            ),
                            if (config.showVenture) ...[
                              const SizedBox(height: 3),
                              Text(
                                ventureSubtitle,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: GoogleFonts.plusJakartaSans(
                                  color: pal.textSecondary,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),

                  // Bottom Credential Row
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        serial,
                        style: GoogleFonts.jetBrainsMono(
                          color: pal.textMuted,
                          fontSize: 10.5,
                          fontWeight: FontWeight.w600,
                          letterSpacing: 1.0,
                        ),
                      ),
                      Row(
                        children: [
                          Icon(Icons.qr_code_2_rounded, size: 14, color: pal.accent),
                          const SizedBox(width: 5),
                          Text(
                            'FLIP FOR QR',
                            style: GoogleFonts.jetBrainsMono(
                              color: pal.textMuted,
                              fontSize: 9.5,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 0.8,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class VisitingCardBack extends StatelessWidget {
  final Map<String, dynamic> user;
  final String? companyName;
  final VisitingCardConfig config;

  const VisitingCardBack({
    super.key,
    required this.user,
    this.companyName,
    this.config = const VisitingCardConfig(),
  });

  @override
  Widget build(BuildContext context) {
    final email = (user['email'] ?? 'founder@founderhq.app').toString();
    final phone = (user['phone_number']?.toString().trim().isNotEmpty == true)
        ? user['phone_number'].toString()
        : 'Not added';
    final company = (companyName != null && companyName!.trim().isNotEmpty)
        ? companyName!.trim()
        : (user['company']?.toString().trim().isNotEmpty == true
            ? user['company'].toString().trim()
            : 'FounderHQ');
    final role = (user['role'] ?? 'founder').toString().toLowerCase();
    final pal = _resolvePalette(config.preset, role);
    final vCardString = _buildDynamicVCard(
      user,
      companyName: companyName,
      config: config,
    );

    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: pal.border, width: 1.15),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: pal.gradient.reversed.toList(),
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.34),
            blurRadius: 24,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(22, 20, 22, 18),
          child: Row(
            children: [
              Expanded(
                flex: 3,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          config.showContact ? 'DYNAMIC CONTACT' : 'VERIFIED ID',
                          style: GoogleFonts.jetBrainsMono(
                            color: pal.accent,
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 1.2,
                          ),
                        ),
                        const SizedBox(height: 12),
                        if (config.showContact) ...[
                          _buildContactInfo(Icons.email_outlined, email, pal),
                          const SizedBox(height: 8),
                          _buildContactInfo(Icons.phone_outlined, phone, pal),
                          const SizedBox(height: 8),
                        ] else ...[
                          _buildContactInfo(Icons.lock_outline_rounded, 'Direct contact hidden', pal),
                          const SizedBox(height: 8),
                        ],
                        if (config.showVenture)
                          _buildContactInfo(Icons.business_outlined, company, pal),
                      ],
                    ),
                    Text(
                      _buildCredentialSerial(user, config.nonce),
                      style: GoogleFonts.jetBrainsMono(
                        color: pal.textMuted,
                        fontSize: 9.5,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 1.0,
                      ),
                    ),
                  ],
                ),
              ),
              Container(
                width: 1,
                color: pal.border,
                margin: const EdgeInsets.symmetric(vertical: 6),
              ),
              const SizedBox(width: 16),
              Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Container(
                    padding: const EdgeInsets.all(7),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: _buildQRCode(vCardString, pal.accent),
                  ),
                  const SizedBox(height: 7),
                  Text(
                    'SCAN VCARD',
                    style: GoogleFonts.jetBrainsMono(
                      color: pal.textMuted,
                      fontSize: 9,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.0,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildQRCode(String vCardString, Color accentColor) {
    final qrUrl =
        'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${Uri.encodeComponent(vCardString)}';

    return Image.network(
      qrUrl,
      width: 84,
      height: 84,
      fit: BoxFit.contain,
      errorBuilder: (context, error, stackTrace) {
        return Icon(
          Icons.qr_code_2,
          size: 84,
          color: accentColor,
        );
      },
      loadingBuilder: (context, child, loadingProgress) {
        if (loadingProgress == null) return child;
        return SizedBox(
          width: 84,
          height: 84,
          child: Center(
            child: SizedBox(
              width: 20,
              height: 20,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                valueColor: AlwaysStoppedAnimation<Color>(accentColor),
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildContactInfo(IconData icon, String text, _ResolvedCardPalette pal) {
    return Row(
      children: [
        Icon(icon, size: 14, color: pal.textSecondary),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: GoogleFonts.plusJakartaSans(
              color: pal.textPrimary,
              fontSize: 12,
              fontWeight: FontWeight.w500,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }
}

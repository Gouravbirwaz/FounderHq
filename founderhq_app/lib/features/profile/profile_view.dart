import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/api_client.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/company_provider.dart';
import '../../core/providers/theme_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/glass_card.dart';
import 'visiting_card.dart';

class ProfileView extends ConsumerStatefulWidget {
  const ProfileView({super.key});

  @override
  ConsumerState<ProfileView> createState() => _ProfileViewState();
}

class _ProfileViewState extends ConsumerState<ProfileView> {
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _phoneController = TextEditingController();

  File? _localImage;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    _populateFields();
  }

  void _populateFields() {
    final user = ref.read(authProvider).user;
    if (user != null) {
      _nameController.text = user['name']?.toString() ?? '';
      _emailController.text = user['email']?.toString() ?? '';
      _phoneController.text = user['phone_number']?.toString() ?? '';
    }
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final pickedFile = await picker.pickImage(source: ImageSource.gallery);
    if (pickedFile != null && mounted) {
      setState(() {
        _localImage = File(pickedFile.path);
      });
    }
  }

  Future<bool> _saveProfile() async {
    setState(() => _isSaving = true);
    final authNotif = ref.read(authProvider.notifier);

    if (_localImage != null) {
      final successImg = await authNotif.uploadAvatar(_localImage!.path);
      if (!successImg && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Failed to upload image')),
        );
      }
    }

    final successProfile = await authNotif.updateProfile(
      _nameController.text.trim(),
      _emailController.text.trim(),
      _phoneController.text.trim(),
    );

    if (mounted) {
      setState(() => _isSaving = false);
      if (successProfile) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text(
              'Profile Updated Successfully',
              style: TextStyle(color: AppTheme.onLime, fontWeight: FontWeight.w700),
            ),
            backgroundColor: AppTheme.accentCta(context),
          ),
        );
      } else {
        final error = ref.read(authProvider).error;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error ?? 'Failed to update user')),
        );
      }
    }
    return successProfile;
  }

  ImageProvider _getAvatarImage(Map<String, dynamic>? user) {
    if (_localImage != null) {
      return FileImage(_localImage!);
    }
    if (user != null && user['avatar_url'] != null && user['avatar_url'].toString().isNotEmpty) {
      final url = user['avatar_url'].toString();
      final fullUrl = url.startsWith('http') ? url : '${ApiClient.resolveBaseUrl()}$url';
      return NetworkImage(fullUrl);
    }
    return const NetworkImage('https://i.imgur.com/8QWv1xN.png');
  }

  void _showEditProfileSheet(BuildContext context, Map<String, dynamic>? user) {
    _populateFields();
    final cardCol = AppTheme.card(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final brandAccent = AppTheme.accent(context);
    final brandCta = AppTheme.accentCta(context);

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: cardCol,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetCtx) {
        bool sheetSaving = false;
        return StatefulBuilder(
          builder: (sheetCtx, setSheetState) {
            return Padding(
              padding: EdgeInsets.only(
                left: 22,
                right: 22,
                top: 20,
                bottom: MediaQuery.of(sheetCtx).viewInsets.bottom + 24,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: borderCol,
                          borderRadius: BorderRadius.circular(999),
                        ),
                      ),
                    ),
                    const SizedBox(height: 18),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Edit Profile',
                            style: GoogleFonts.plusJakartaSans(
                              color: titleCol,
                              fontSize: 18,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        TextButton.icon(
                          onPressed: () async {
                            await _pickImage();
                            if (sheetCtx.mounted) setSheetState(() {});
                          },
                          icon: Icon(Icons.photo_camera_outlined, size: 16, color: brandAccent),
                          label: Text(
                            'Change Photo',
                            style: GoogleFonts.plusJakartaSans(
                              color: brandAccent,
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    _CleanProfileField(
                      label: 'Full Name',
                      icon: Icons.person_outline,
                      controller: _nameController,
                      brandColor: brandAccent,
                      fillColor: surfaceCol,
                      borderColor: borderCol,
                    ),
                    const SizedBox(height: 14),
                    _CleanProfileField(
                      label: 'Email',
                      icon: Icons.email_outlined,
                      controller: _emailController,
                      brandColor: brandAccent,
                      fillColor: surfaceCol,
                      borderColor: borderCol,
                      keyboardType: TextInputType.emailAddress,
                    ),
                    const SizedBox(height: 14),
                    _CleanProfileField(
                      label: 'Phone',
                      icon: Icons.phone_outlined,
                      controller: _phoneController,
                      brandColor: brandAccent,
                      fillColor: surfaceCol,
                      borderColor: borderCol,
                      keyboardType: TextInputType.phone,
                    ),
                    const SizedBox(height: 22),
                    ElevatedButton(
                      onPressed: (sheetSaving || _isSaving)
                          ? null
                          : () async {
                              setSheetState(() => sheetSaving = true);
                              final ok = await _saveProfile();
                              if (sheetCtx.mounted) {
                                setSheetState(() => sheetSaving = false);
                                if (ok) Navigator.of(sheetCtx).pop();
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: brandCta,
                        foregroundColor: AppTheme.onLime,
                        elevation: 0,
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        shape: const StadiumBorder(),
                      ),
                      child: (sheetSaving || _isSaving)
                          ? const SizedBox(
                              height: 18,
                              width: 18,
                              child: CircularProgressIndicator(
                                color: AppTheme.onLime,
                                strokeWidth: 2.2,
                              ),
                            )
                          : Text(
                              'Save Changes',
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                    ),
                    if (_localImage != null) ...[
                      const SizedBox(height: 8),
                      Text(
                        'New avatar selected — tap Save Changes to upload',
                        textAlign: TextAlign.center,
                        style: GoogleFonts.plusJakartaSans(color: bodyCol, fontSize: 11.5),
                      ),
                    ],
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;
    final companiesAsync = ref.watch(myCompaniesProvider);
    final activeCompany = companiesAsync.value?['active_company'] as Map?;
    final primaryCompanyName = activeCompany?['company_name']?.toString();

    final themeMode = ref.watch(themeModeProvider);
    final isDarkMode = themeMode == ThemeMode.dark;
    final brandAccent = AppTheme.accent(context);
    final brandCta = AppTheme.accentCta(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final mutedCol = AppTheme.mutedColor(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);

    final displayName = (user?['name']?.toString().trim().isNotEmpty == true)
        ? user!['name'].toString()
        : 'Founder';
    final role = (user?['role']?.toString() ?? 'founder').toUpperCase();
    final email = (user?['email']?.toString().trim().isNotEmpty == true)
        ? user!['email'].toString()
        : 'Not added';
    final phone = (user?['phone_number']?.toString().trim().isNotEmpty == true)
        ? user!['phone_number'].toString()
        : 'Not added';
    final verified = user?['vetting_badge'] == true;

    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        centerTitle: false,
        automaticallyImplyLeading: false,
        leadingWidth: Navigator.canPop(context) ? 56 : 0,
        leading: Navigator.canPop(context)
            ? IconButton(
                icon: Icon(Icons.arrow_back_ios, color: titleCol, size: 20),
                onPressed: () => Navigator.of(context).pop(),
              )
            : null,
        title: Text(
          'Profile',
          style: GoogleFonts.plusJakartaSans(
            fontWeight: FontWeight.w800,
            fontSize: 21,
            color: titleCol,
          ),
        ),
      ),
      body: GlowingBackground(
        child: RefreshIndicator(
          onRefresh: () async {
            await ref.read(authProvider.notifier).refreshUser();
            ref.invalidate(myCompaniesProvider);
            _populateFields();
          },
          color: brandAccent,
          backgroundColor: AppTheme.card(context),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // ── Clean Identity Header Card ─────────────────────────────────
                GlassCard(
                  padding: 20,
                  child: Column(
                    children: [
                      Row(
                        children: [
                          GestureDetector(
                            onTap: () => _showEditProfileSheet(context, user),
                            child: Stack(
                              children: [
                                Container(
                                  width: 68,
                                  height: 68,
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    border: Border.all(color: brandAccent, width: 2),
                                    image: DecorationImage(
                                      image: _getAvatarImage(user),
                                      fit: BoxFit.cover,
                                    ),
                                  ),
                                ),
                                Positioned(
                                  bottom: 0,
                                  right: 0,
                                  child: Container(
                                    padding: const EdgeInsets.all(5),
                                    decoration: BoxDecoration(
                                      color: brandCta,
                                      shape: BoxShape.circle,
                                      border: Border.all(color: AppTheme.card(context), width: 2),
                                    ),
                                    child: const Icon(
                                      Icons.camera_alt_rounded,
                                      color: AppTheme.onLime,
                                      size: 12,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 16),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Flexible(
                                      child: Text(
                                        displayName,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: GoogleFonts.plusJakartaSans(
                                          color: titleCol,
                                          fontSize: 19,
                                          fontWeight: FontWeight.w800,
                                          letterSpacing: -0.3,
                                        ),
                                      ),
                                    ),
                                    if (verified) ...[
                                      const SizedBox(width: 6),
                                      Icon(Icons.verified, color: brandAccent, size: 17),
                                    ],
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  primaryCompanyName?.isNotEmpty == true
                                      ? primaryCompanyName!
                                      : email,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: GoogleFonts.plusJakartaSans(
                                    color: bodyCol,
                                    fontSize: 13,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: AppTheme.accentSoft(context),
                                    borderRadius: BorderRadius.circular(999),
                                  ),
                                  child: Text(
                                    role,
                                    style: GoogleFonts.jetBrainsMono(
                                      color: brandAccent,
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                      letterSpacing: 0.9,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 18),

                      // Clean Action Bar: Edit Profile + On-Demand Dynamic Card Generator
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () => _showEditProfileSheet(context, user),
                              style: OutlinedButton.styleFrom(
                                foregroundColor: titleCol,
                                backgroundColor: surfaceCol,
                                side: BorderSide(color: borderCol),
                                padding: const EdgeInsets.symmetric(vertical: 13),
                                shape: const StadiumBorder(),
                              ),
                              icon: const Icon(Icons.edit_outlined, size: 16),
                              label: Text(
                                'Edit Profile',
                                style: GoogleFonts.plusJakartaSans(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ),
                          if (user != null) ...[
                            const SizedBox(width: 10),
                            Expanded(
                              child: ElevatedButton.icon(
                                onPressed: () => showDynamicCardGenerator(
                                  context,
                                  user: user,
                                  avatarImage: _getAvatarImage(user),
                                  activeCompany: activeCompany,
                                ),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: brandCta,
                                  foregroundColor: AppTheme.onLime,
                                  elevation: 0,
                                  padding: const EdgeInsets.symmetric(vertical: 13),
                                  shape: const StadiumBorder(),
                                ),
                                icon: const Icon(Icons.auto_awesome_outlined, size: 16),
                                label: Text(
                                  'Generate Card',
                                  style: GoogleFonts.plusJakartaSans(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),

                // ── Clean Account Details Card ──────────────────────────────────
                GlassCard(
                  padding: 18,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'ACCOUNT DETAILS',
                        style: GoogleFonts.jetBrainsMono(
                          color: mutedCol,
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 1.1,
                        ),
                      ),
                      const SizedBox(height: 10),
                      _DetailRow(
                        icon: Icons.email_outlined,
                        label: 'Email',
                        value: email,
                        titleCol: titleCol,
                        bodyCol: bodyCol,
                      ),
                      Divider(height: 18, color: borderCol),
                      _DetailRow(
                        icon: Icons.phone_outlined,
                        label: 'Phone',
                        value: phone,
                        titleCol: titleCol,
                        bodyCol: bodyCol,
                      ),
                      if (primaryCompanyName?.isNotEmpty == true) ...[
                        Divider(height: 18, color: borderCol),
                        _DetailRow(
                          icon: Icons.business_outlined,
                          label: 'Active Venture',
                          value: primaryCompanyName!,
                          titleCol: titleCol,
                          bodyCol: bodyCol,
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 14),

                // ── Dual-Theme Appearance Switch ────────────────────────────────
                GlassCard(
                  padding: 16,
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: AppTheme.accentSoft(context),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Icon(
                          isDarkMode ? Icons.dark_mode_outlined : Icons.light_mode_outlined,
                          color: brandAccent,
                          size: 20,
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Appearance',
                              style: GoogleFonts.plusJakartaSans(
                                color: titleCol,
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              isDarkMode ? 'Matte Charcoal' : 'Soft Alabaster',
                              style: GoogleFonts.plusJakartaSans(color: bodyCol, fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                      Switch.adaptive(
                        value: !isDarkMode,
                        activeThumbColor: brandCta,
                        onChanged: (useLight) {
                          ref.read(themeModeProvider.notifier).setThemeMode(
                                useLight ? ThemeMode.light : ThemeMode.dark,
                              );
                        },
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24),

                // ── Sign Out Pill ───────────────────────────────────────────────
                Center(
                  child: ElevatedButton.icon(
                    onPressed: () async {
                      await ref.read(authProvider.notifier).logout();
                      if (context.mounted) {
                        Navigator.of(context).popUntil((route) => route.isFirst);
                      }
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.roseRed.withValues(alpha: 0.14),
                      foregroundColor: AppTheme.roseRed,
                      elevation: 0,
                      shape: const StadiumBorder(),
                      padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 13),
                    ),
                    icon: const Icon(Icons.logout_rounded, size: 16),
                    label: Text(
                      'Sign Out',
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final Color titleCol;
  final Color bodyCol;

  const _DetailRow({
    required this.icon,
    required this.label,
    required this.value,
    required this.titleCol,
    required this.bodyCol,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Icon(icon, size: 17, color: bodyCol),
          const SizedBox(width: 12),
          Text(
            label,
            style: GoogleFonts.plusJakartaSans(
              color: bodyCol,
              fontSize: 13,
              fontWeight: FontWeight.w500,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.right,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: GoogleFonts.plusJakartaSans(
                color: titleCol,
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _CleanProfileField extends StatelessWidget {
  final String label;
  final IconData icon;
  final TextEditingController controller;
  final Color brandColor;
  final Color fillColor;
  final Color borderColor;
  final TextInputType keyboardType;

  const _CleanProfileField({
    required this.label,
    required this.icon,
    required this.controller,
    required this.brandColor,
    required this.fillColor,
    required this.borderColor,
    this.keyboardType = TextInputType.text,
  });

  @override
  Widget build(BuildContext context) {
    final textCol = AppTheme.titleColor(context);
    final labelCol = AppTheme.bodyColor(context);
    return TextFormField(
      controller: controller,
      keyboardType: keyboardType,
      style: GoogleFonts.plusJakartaSans(color: textCol, fontSize: 14.5, fontWeight: FontWeight.w500),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: GoogleFonts.plusJakartaSans(color: labelCol, fontSize: 13),
        filled: true,
        fillColor: fillColor,
        prefixIcon: Icon(icon, color: brandColor, size: 19),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: borderColor, width: 1),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: brandColor, width: 1.6),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
      ),
    );
  }
}

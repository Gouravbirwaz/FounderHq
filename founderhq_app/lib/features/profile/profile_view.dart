import 'dart:io';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/company_provider.dart';
import '../../core/providers/theme_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/glass_card.dart';
import '../../shared/flippable_card.dart';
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
  bool _inlineCardFlipped = false;

  @override
  void initState() {
    super.initState();
    _populateFields();
  }

  void _populateFields() {
    final user = ref.read(authProvider).user;
    if (user != null) {
      _nameController.text = user['name'] ?? '';
      _emailController.text = user['email'] ?? '';
      _phoneController.text = user['phone_number'] ?? '';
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
    if (pickedFile != null) {
      setState(() {
        _localImage = File(pickedFile.path);
      });
    }
  }

  Future<void> _saveProfile() async {
    setState(() => _isSaving = true);
    
    final authNotif = ref.read(authProvider.notifier);
    
    if (_localImage != null) {
      final successImg = await authNotif.uploadAvatar(_localImage!.path);
      if (!successImg && mounted) {
         ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Failed to upload image')));
      }
    }
    
    final successProfile = await authNotif.updateProfile(
      _nameController.text.trim(),
      _emailController.text.trim(),
      _phoneController.text.trim(),
    );

    setState(() => _isSaving = false);

    if (mounted) {
      if (successProfile) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Profile Updated Successfully', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
            backgroundColor: AppTheme.accentCta(context),
          )
        );
      } else {
        final error = ref.read(authProvider).error;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error ?? 'Failed to update user')));
      }
    }
  }

  ImageProvider _getAvatarImage(Map<String, dynamic>? user) {
    if (_localImage != null) {
      return FileImage(_localImage!);
    }
    if (user != null && user['avatar_url'] != null) {
      final url = user['avatar_url'].toString();
      final fullUrl = url.startsWith('http') ? url : '${const String.fromEnvironment('API_URL', defaultValue: 'https://unengaged-slatier-anibal.ngrok-free.dev')}$url';
      return NetworkImage(fullUrl);
    }
    return const NetworkImage('https://i.imgur.com/8QWv1xN.png'); 
  }

  void _showVisitingCardDialog(BuildContext context, Map<String, dynamic> user, {String? companyName}) {
    bool dialogFlipped = false;
    final Color brandAccent = AppTheme.accent(context);

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Founder Credential',
      barrierColor: Colors.black.withValues(alpha: 0.78),
      transitionDuration: const Duration(milliseconds: 350),
      transitionBuilder: (context, a1, a2, child) {
        final curve = CurvedAnimation(parent: a1, curve: Curves.easeOutBack);
        return Transform.scale(
          scale: curve.value,
          child: FadeTransition(
            opacity: a1,
            child: child,
          ),
        );
      },
      pageBuilder: (context, anim1, anim2) {
        return BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
          child: Material(
            color: Colors.transparent,
            child: StatefulBuilder(
              builder: (context, setDialogState) {
                return Center(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20.0),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        GestureDetector(
                          onTap: () {
                            setDialogState(() {
                              dialogFlipped = !dialogFlipped;
                            });
                          },
                          child: SizedBox(
                            width: double.infinity,
                            child: AspectRatio(
                              aspectRatio: 1.48,
                              child: FlippableCard(
                                front: VisitingCardFront(
                                  user: user,
                                  avatarImage: _getAvatarImage(user),
                                  companyName: companyName,
                                ),
                                back: VisitingCardBack(
                                  user: user,
                                  companyName: companyName,
                                ),
                                showBack: dialogFlipped,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 16),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(Icons.flip, size: 14, color: brandAccent),
                            const SizedBox(width: 6),
                            Text(
                              'Tap card to flip',
                              style: TextStyle(
                                color: AppTheme.textSecondary,
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                letterSpacing: 0.3,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 36),
                        IconButton(
                          onPressed: () => Navigator.of(context).pop(),
                          icon: Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppTheme.darkSurface,
                              shape: BoxShape.circle,
                              border: Border.all(color: AppTheme.darkBorder),
                            ),
                            child: Icon(Icons.close, color: AppTheme.textPrimary, size: 22),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;
    final companiesAsync = ref.watch(myCompaniesProvider);
    final activeCompany = companiesAsync.value?['active_company'] as Map?;
    final String? primaryCompanyName = activeCompany?['company_name']?.toString();

    final themeMode = ref.watch(themeModeProvider);
    final isDarkMode = themeMode == ThemeMode.dark;
    final Color brandAccent = AppTheme.accent(context);
    final Color brandCta = AppTheme.accentCta(context);
    final Color titleCol = AppTheme.titleColor(context);
    final Color bodyCol = AppTheme.bodyColor(context);
    final Color borderCol = AppTheme.border(context);

    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        centerTitle: false,
        automaticallyImplyLeading: false,
        leadingWidth: Navigator.canPop(context) ? 56 : 64,
        leading: Navigator.canPop(context)
            ? IconButton(
                icon: Icon(Icons.arrow_back_ios, color: titleCol, size: 20),
                onPressed: () => Navigator.of(context).pop(),
              )
            : const SizedBox.shrink(),
        title: Text('Profile', style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 20, color: titleCol)),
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
            padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 10.0),
            child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Large Interactive Founder Credential Card
              if (user != null) ...[
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'FOUNDER CARD',
                      style: GoogleFonts.jetBrainsMono(
                        color: AppTheme.mutedColor(context),
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.1,
                      ),
                    ),
                    GestureDetector(
                      onTap: () => _showVisitingCardDialog(context, user, companyName: primaryCompanyName),
                      child: Row(
                        children: [
                          Icon(Icons.open_in_full, size: 13, color: brandAccent),
                          const SizedBox(width: 5),
                          Text(
                            'Expand',
                            style: GoogleFonts.inter(
                              color: brandAccent,
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                GestureDetector(
                  onTap: () => setState(() => _inlineCardFlipped = !_inlineCardFlipped),
                  child: AspectRatio(
                    aspectRatio: 1.48,
                    child: FlippableCard(
                      front: VisitingCardFront(
                        user: user,
                        avatarImage: _getAvatarImage(user),
                        companyName: primaryCompanyName,
                      ),
                      back: VisitingCardBack(
                        user: user,
                        companyName: primaryCompanyName,
                      ),
                      showBack: _inlineCardFlipped,
                    ),
                  ),
                ),
                const SizedBox(height: 22),
              ],

              // Avatar Quick Change Row
              GlassCard(
                padding: 14,
                child: Row(
                  children: [
                    GestureDetector(
                      onTap: _pickImage,
                      child: Stack(
                        children: [
                          Container(
                            width: 56,
                            height: 56,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(color: borderCol, width: 2),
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
                              padding: const EdgeInsets.all(4),
                              decoration: BoxDecoration(
                                color: brandCta,
                                shape: BoxShape.circle,
                              ),
                              child: Icon(Icons.camera_alt, color: AppTheme.textPrimary, size: 12),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            user?['name']?.toString() ?? 'Founder',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.outfit(color: titleCol, fontSize: 16, fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Tap photo to update avatar',
                            style: TextStyle(color: bodyCol, fontSize: 11.5),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),

              // Dual-Theme Appearance Switch
              GlassCard(
                padding: 16,
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppTheme.accentSoft(context),
                        borderRadius: BorderRadius.circular(12),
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
                            'Theme',
                            style: TextStyle(color: titleCol, fontSize: 14, fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            isDarkMode ? 'Obsidian Dark' : 'Executive Slate',
                            style: TextStyle(color: bodyCol, fontSize: 11.5),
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
              const SizedBox(height: 20),

              // Form Glass Card
              GlassCard(
                padding: 24,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _CustomTextField(
                      label: 'Full Name',
                      icon: Icons.person_outline,
                      controller: _nameController,
                      brandColor: brandAccent,
                    ),
                    const SizedBox(height: 20),

                    _CustomTextField(
                      label: 'E-Mail',
                      icon: Icons.email_outlined,
                      controller: _emailController,
                      brandColor: brandAccent,
                    ),
                    const SizedBox(height: 20),

                    _CustomTextField(
                      label: 'Phone No',
                      icon: Icons.phone_outlined,
                      controller: _phoneController,
                      brandColor: brandAccent,
                      keyboardType: TextInputType.phone,
                    ),
                    const SizedBox(height: 30),

                    // Edit Profile Button
                    ElevatedButton(
                      onPressed: _isSaving ? null : _saveProfile,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: brandCta,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 18),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(30),
                        ),
                        elevation: 0,
                      ),
                      child: _isSaving 
                        ? SizedBox(height: 20, width: 20, child: CircularProgressIndicator(color: AppTheme.textPrimary, strokeWidth: 2))
                        : const Text('Save Changes', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 32),

              // Sign Out button
              Center(
                child: ElevatedButton(
                  onPressed: () async {
                    await ref.read(authProvider.notifier).logout();
                    if (context.mounted) {
                      Navigator.of(context).popUntil((route) => route.isFirst);
                    }
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.redAccent.withValues(alpha: 0.15),
                    foregroundColor: Colors.redAccent,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(20),
                    ),
                    padding: const EdgeInsets.symmetric(horizontal: 40, vertical: 12),
                  ),
                  child: const Text('Sign Out', style: TextStyle(fontWeight: FontWeight.bold)),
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

class _CustomTextField extends StatelessWidget {
  final String label;
  final IconData icon;
  final TextEditingController controller;
  final Color brandColor;
  final TextInputType keyboardType;

  const _CustomTextField({
    required this.label,
    required this.icon,
    required this.controller,
    required this.brandColor,
    this.keyboardType = TextInputType.text,
  });

  @override
  Widget build(BuildContext context) {
    final textCol = AppTheme.titleColor(context);
    final borderCol = AppTheme.border(context);
    return TextFormField(
      controller: controller,
      keyboardType: keyboardType,
      style: TextStyle(color: textCol, fontSize: 16),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: TextStyle(color: brandColor, fontSize: 14),
        floatingLabelBehavior: FloatingLabelBehavior.always,
        prefixIcon: Icon(icon, color: brandColor),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(30),
          borderSide: BorderSide(color: borderCol, width: 1),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(30),
          borderSide: BorderSide(color: brandColor, width: 2),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 18),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/auth_provider.dart';
import 'otp_view.dart';
import '../../core/theme/app_theme.dart';

class BottomUpRegisterSheet extends ConsumerStatefulWidget {
  final String? initialEmail;
  final String? initialName;
  final String? initialIdToken;

  const BottomUpRegisterSheet({
    Key? key,
    this.initialEmail,
    this.initialName,
    this.initialIdToken,
  }) : super(key: key);

  @override
  ConsumerState<BottomUpRegisterSheet> createState() => _BottomUpRegisterSheetState();
}

class _BottomUpRegisterSheetState extends ConsumerState<BottomUpRegisterSheet> {
  int _currentStep = 0;
  String _selectedRole = 'founder';
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _agreed = false;
  bool _isLoading = false;

  final List<String> _sectors = ["AI/ML", "FinTech", "HealthTech", "B2B SaaS", "Web3/Crypto", "Cleantech", "EdTech"];
  final List<String> _lookingForOptions = ["Investment", "Co-founder", "Mentorship", "Partnerships", "Career Opportunities"];

  final List<String> _selectedSectors = [];
  final List<String> _selectedLookingFor = [];

  @override
  void initState() {
    super.initState();
    if (widget.initialName != null) {
      _nameController.text = widget.initialName!;
    }
    if (widget.initialEmail != null) {
      _emailController.text = widget.initialEmail!;
    }
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submitRegistration() async {
    if (!_agreed) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please agree to the Terms of Service')),
      );
      return;
    }

    final isGoogleRegister = widget.initialEmail != null || widget.initialIdToken != null;

    if (_nameController.text.trim().isEmpty ||
        _emailController.text.trim().isEmpty ||
        _phoneController.text.trim().isEmpty ||
        (!isGoogleRegister && _passwordController.text.isEmpty)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('All fields are mandatory')),
      );
      return;
    }

    setState(() {
      _isLoading = true;
    });

    final res = isGoogleRegister
        ? await ref.read(authProvider.notifier).authenticateWithGoogle(
            idToken: widget.initialIdToken,
            email: widget.initialIdToken == null ? _emailController.text.trim() : null,
            name: widget.initialIdToken == null ? _nameController.text.trim() : null,
            role: _selectedRole,
            phoneNumber: _phoneController.text.trim(),
            interests: _selectedSectors,
            lookingFor: _selectedLookingFor,
          )
        : await ref.read(authProvider.notifier).register(
            _nameController.text.trim(),
            _emailController.text.trim(),
            _phoneController.text.trim(),
            _passwordController.text,
            _selectedRole,
            interests: _selectedSectors,
            lookingFor: _selectedLookingFor,
          );

    setState(() {
      _isLoading = false;
    });

    if (res != null && res['otp_required'] == true && mounted) {
      // Close the sheet
      Navigator.pop(context);
      // Navigate to OTP verification view
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => OTPVerificationView(
            sessionId: res['session_id'],
            email: res['email'],
          ),
        ),
      );
    } else if (mounted) {
      final error = ref.read(authProvider).error;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(error ?? 'Registration failed'),
        backgroundColor: Colors.redAccent,
      ));
    }
  }

  Widget _buildStepIndicator() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List.generate(4, (index) {
        return Container(
          margin: const EdgeInsets.symmetric(horizontal: 4),
          height: 6,
          width: _currentStep == index ? 24 : 6,
          decoration: BoxDecoration(
            color: _currentStep == index ? AppTheme.textPrimary : AppTheme.darkBorder,
            borderRadius: BorderRadius.circular(3),
          ),
        );
      }),
    );
  }

  Widget _buildRoleStep() {
    final roles = ['founder', 'mentor', 'investor', 'incubator'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Select Workspace Role',
          style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
        ),
        const SizedBox(height: 16),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
            childAspectRatio: 2.2,
          ),
          itemCount: roles.length,
          itemBuilder: (context, index) {
            final role = roles[index];
            final isSelected = _selectedRole == role;
            return GestureDetector(
              onTap: () => setState(() => _selectedRole = role),
              child: Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: isSelected ? Colors.white : AppTheme.darkBorder,
                    width: 2,
                  ),
                  color: isSelected ? AppTheme.darkSurface : Colors.transparent,
                ),
                alignment: Alignment.center,
                child: Text(
                  role.toUpperCase(),
                  style: GoogleFonts.inter(
                    color: isSelected ? Colors.white : AppTheme.textSecondary,
                    fontWeight: FontWeight.bold,
                    fontSize: 11,
                    letterSpacing: 1,
                  ),
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 24),
        Container(
          height: 52,
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), color: Colors.white),
          child: ElevatedButton(
            onPressed: () => setState(() => _currentStep = 1),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.gold,
              foregroundColor: AppTheme.onLime,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text('Next Step', style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 13)),
                const SizedBox(width: 8),
                const Icon(Icons.arrow_forward, size: 16),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildProfileStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Personal Credentials',
          style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
        ),
        const SizedBox(height: 16),
        _buildInputField(
          controller: _nameController,
          label: 'Full Name',
          icon: Icons.person_outline,
        ),
        const SizedBox(height: 12),
        _buildInputField(
          controller: _emailController,
          label: 'Professional Email',
          icon: Icons.alternate_email,
          keyboardType: TextInputType.emailAddress,
        ),
        const SizedBox(height: 24),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: () => setState(() => _currentStep = 0),
                style: OutlinedButton.styleFrom(
                  side: BorderSide(color: AppTheme.darkBorder),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
                child: Text('Back', style: GoogleFonts.inter(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 13)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: ElevatedButton(
                onPressed: () {
                  if (_nameController.text.trim().isEmpty || _emailController.text.trim().isEmpty) {
                    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please fill all fields')));
                    return;
                  }
                  setState(() => _currentStep = 2);
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.gold,
                  foregroundColor: AppTheme.onLime,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
                child: Text('Next', style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 13)),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildInterestsStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Sectors & Interests',
          style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
        ),
        const SizedBox(height: 8),
        Text(
          'Select sectors you are interested in and what you are looking for to match with the right connections.',
          style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.4),
        ),
        const SizedBox(height: 20),
        Text(
          'SECTORS OF INTEREST',
          style: GoogleFonts.inter(fontSize: 10, color: AppTheme.textSecondary, fontWeight: FontWeight.bold, letterSpacing: 1),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: _sectors.map((sec) {
            final isSel = _selectedSectors.contains(sec);
            return GestureDetector(
              onTap: () {
                setState(() {
                  if (isSel) {
                    _selectedSectors.remove(sec);
                  } else {
                    _selectedSectors.add(sec);
                  }
                });
              },
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: isSel ? AppTheme.gold : Colors.transparent,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: isSel ? AppTheme.gold : AppTheme.darkBorder,
                    width: 1.5,
                  ),
                ),
                child: Text(
                  sec,
                  style: GoogleFonts.inter(
                    color: isSel ? Colors.white : AppTheme.textPrimary,
                    fontWeight: isSel ? FontWeight.bold : FontWeight.normal,
                    fontSize: 12,
                  ),
                ),
              ),
            );
          }).toList(),
        ),
        const SizedBox(height: 24),
        Text(
          'WHAT ARE YOU LOOKING FOR?',
          style: GoogleFonts.inter(fontSize: 10, color: AppTheme.textSecondary, fontWeight: FontWeight.bold, letterSpacing: 1),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: _lookingForOptions.map((look) {
            final isSel = _selectedLookingFor.contains(look);
            return GestureDetector(
              onTap: () {
                setState(() {
                  if (isSel) {
                    _selectedLookingFor.remove(look);
                  } else {
                    _selectedLookingFor.add(look);
                  }
                });
              },
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: isSel ? AppTheme.gold : Colors.transparent,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: isSel ? AppTheme.gold : AppTheme.darkBorder,
                    width: 1.5,
                  ),
                ),
                child: Text(
                  look,
                  style: GoogleFonts.inter(
                    color: isSel ? Colors.white : AppTheme.textPrimary,
                    fontWeight: isSel ? FontWeight.bold : FontWeight.normal,
                    fontSize: 12,
                  ),
                ),
              ),
            );
          }).toList(),
        ),
        const SizedBox(height: 32),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: () => setState(() => _currentStep = 1),
                style: OutlinedButton.styleFrom(
                  side: BorderSide(color: AppTheme.darkBorder),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
                child: Text('Back', style: GoogleFonts.inter(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 13)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: ElevatedButton(
                onPressed: () {
                  setState(() => _currentStep = 3);
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.gold,
                  foregroundColor: AppTheme.onLime,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
                child: Text('Next', style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 13)),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildSecurityStep() {
    final isGoogleRegister = widget.initialEmail != null || widget.initialIdToken != null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Security & Validation',
          style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
        ),
        const SizedBox(height: 16),
        _buildInputField(
          controller: _phoneController,
          label: 'Phone Number',
          icon: Icons.phone_android,
          keyboardType: TextInputType.phone,
        ),
        if (!isGoogleRegister) ...[
          const SizedBox(height: 12),
          _buildInputField(
            controller: _passwordController,
            label: 'Secure Password',
            icon: Icons.lock_outline,
            isObscure: true,
          ),
        ],
        const SizedBox(height: 16),
        GestureDetector(
          onTap: () => setState(() => _agreed = !_agreed),
          child: Row(
            children: [
              Container(
                height: 20,
                width: 20,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(color: _agreed ? AppTheme.textPrimary : AppTheme.darkBorder, width: 1.5),
                  color: _agreed ? AppTheme.darkSurface : Colors.transparent,
                ),
                child: _agreed ? Icon(Icons.check, size: 14, color: AppTheme.textPrimary) : null,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'I agree to terms of service & data vetting.',
                  style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12, fontWeight: FontWeight.w500),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 24),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: () => setState(() => _currentStep = 2),
                style: OutlinedButton.styleFrom(
                  side: BorderSide(color: AppTheme.darkBorder),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
                child: Text('Back', style: GoogleFonts.inter(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 13)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: ElevatedButton(
                onPressed: _isLoading ? null : _submitRegistration,
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.gold,
                  foregroundColor: AppTheme.onLime,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
                child: _isLoading
                    ? SizedBox(
                        height: 18,
                        width: 18,
                        child: CircularProgressIndicator(color: AppTheme.textPrimary, strokeWidth: 2),
                      )
                    : Text('Complete', style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 13)),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildInputField({
    required TextEditingController controller,
    required String label,
    required IconData icon,
    bool isObscure = false,
    TextInputType keyboardType = TextInputType.text,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: AppTheme.darkSurface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: TextField(
        controller: controller,
        obscureText: isObscure,
        keyboardType: keyboardType,
        style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 14),
        decoration: InputDecoration(
          labelText: label,
          labelStyle: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 13),
          floatingLabelStyle: GoogleFonts.inter(color: AppTheme.textPrimary, fontWeight: FontWeight.w700),
          border: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          prefixIcon: Icon(icon, color: AppTheme.textSecondary, size: 18),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    // Add extra padding at the bottom for virtual keyboard safety
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Container(
      padding: EdgeInsets.fromLTRB(24, 24, 24, 24 + bottomInset),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.vertical(top: Radius.circular(32)),
        border: Border(top: BorderSide(color: AppTheme.darkBorder, width: 1.5)),
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                height: 4,
                width: 40,
                decoration: BoxDecoration(
                  color: AppTheme.darkBorder,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 20),
            _buildStepIndicator(),
            const SizedBox(height: 24),
            AnimatedSize(
              duration: const Duration(milliseconds: 250),
              curve: Curves.easeInOut,
              child: _currentStep == 0
                  ? _buildRoleStep()
                  : _currentStep == 1
                      ? _buildProfileStep()
                      : _currentStep == 2
                          ? _buildInterestsStep()
                          : _buildSecurityStep(),
            ),
          ],
        ),
      ),
    );
  }
}

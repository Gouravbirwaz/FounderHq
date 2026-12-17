import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:google_sign_in/google_sign_in.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import 'otp_view.dart';
import 'register_view.dart';

class LoginView extends ConsumerStatefulWidget {
  const LoginView({Key? key}) : super(key: key);

  @override
  ConsumerState<LoginView> createState() => _LoginViewState();
}

class _LoginViewState extends ConsumerState<LoginView> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;
  bool _googleLoading = false;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    final email = _emailController.text.trim();
    final password = _passwordController.text;
    if (email.isEmpty || password.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Please enter your email and password.'),
          backgroundColor: AppTheme.darkCard,
        ),
      );
      return;
    }

    final res = await ref.read(authProvider.notifier).login(email, password);

    if (!mounted) return;
    if (res != null && res['otp_required'] == true) {
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => OTPVerificationView(
            sessionId: res['session_id'],
            email: res['email'],
          ),
        ),
      );
    } else if (res == null) {
      final error = ref.read(authProvider).error;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(error ?? 'Authentication failed. Check your credentials.'),
          backgroundColor: AppTheme.roseRed,
        ),
      );
    }
  }

  void _showRegisterSheet({String? initialEmail, String? initialName, String? initialIdToken}) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => BottomUpRegisterSheet(
        initialEmail: initialEmail,
        initialName: initialName,
        initialIdToken: initialIdToken,
      ),
    );
  }

  Future<void> _handleGoogleSignIn() async {
    if (_googleLoading) return;
    setState(() => _googleLoading = true);
    try {
      final googleSignIn = GoogleSignIn(
        serverClientId: '1089373221577-s3m7s2n9frlu8ih9ks49um8cvbbqt6n7.apps.googleusercontent.com',
        scopes: ['email', 'profile'],
      );
      final account = await googleSignIn.signIn();
      if (account == null) {
        return;
      }
      final auth = await account.authentication;
      final idToken = auth.idToken;

      if (idToken == null) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Unable to retrieve Google ID token.'),
            backgroundColor: AppTheme.roseRed,
          ),
        );
        return;
      }

      final res = await ref.read(authProvider.notifier).authenticateWithGoogle(idToken: idToken);

      if (!mounted) return;
      if (res != null) {
        if (res['registration_needed'] == true) {
          _showRegisterSheet(
            initialEmail: res['email'] ?? account.email,
            initialName: res['name'] ?? account.displayName,
            initialIdToken: idToken,
          );
        } else if (res['otp_required'] == true) {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => OTPVerificationView(
                sessionId: res['session_id'],
                email: res['email'],
              ),
            ),
          );
        }
      } else {
        final error = ref.read(authProvider).error;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(error ?? 'Google sign-in failed.'),
            backgroundColor: AppTheme.roseRed,
          ),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Google sign-in unavailable: $e'),
          backgroundColor: AppTheme.roseRed,
        ),
      );
    } finally {
      if (mounted) setState(() => _googleLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            return SingleChildScrollView(
              physics: const ClampingScrollPhysics(),
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  minHeight: (constraints.maxHeight - 40).clamp(0.0, double.infinity),
                ),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 440),
                    child: IntrinsicHeight(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          // Top Brand Wordmark
                          Row(
                            children: [
                              Container(
                                width: 34,
                                height: 34,
                                decoration: BoxDecoration(
                                  color: AppTheme.gold,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Icon(Icons.shield_outlined, color: Colors.white, size: 18),
                              ),
                              const SizedBox(width: 12),
                              Text(
                                'FounderHQ',
                                style: GoogleFonts.outfit(
                                  fontSize: 20,
                                  fontWeight: FontWeight.w700,
                                  color: Colors.white,
                                  letterSpacing: -0.3,
                                ),
                              ),
                            ],
                          ),

                          // Center Auth Workspace
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 32),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  'Sign in',
                                  style: GoogleFonts.outfit(
                                    fontSize: 30,
                                    fontWeight: FontWeight.w700,
                                    color: AppTheme.textPrimary,
                                    letterSpacing: -0.6,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  'Enter your workspace credentials to continue.',
                                  style: GoogleFonts.inter(
                                    fontSize: 13.5,
                                    color: AppTheme.textSecondary,
                                  ),
                                ),
                                const SizedBox(height: 28),

                                // Email Field
                                _buildLabel('WORK EMAIL'),
                                const SizedBox(height: 8),
                                _buildInputField(
                                  controller: _emailController,
                                  hint: 'name@company.com',
                                  icon: Icons.mail_outline,
                                  keyboardType: TextInputType.emailAddress,
                                  textInputAction: TextInputAction.next,
                                ),
                                const SizedBox(height: 18),

                                // Password Field
                                _buildLabel('PASSWORD'),
                                const SizedBox(height: 8),
                                _buildInputField(
                                  controller: _passwordController,
                                  hint: '••••••••',
                                  icon: Icons.lock_outline,
                                  obscureText: _obscurePassword,
                                  textInputAction: TextInputAction.done,
                                  onSubmitted: (_) => _handleLogin(),
                                  suffixIcon: IconButton(
                                    icon: Icon(
                                      _obscurePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                                      color: AppTheme.textSecondary,
                                      size: 18,
                                    ),
                                    onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                                  ),
                                ),
                                const SizedBox(height: 26),

                                // Primary Sign-In Button
                                SizedBox(
                                  height: 54,
                                  child: ElevatedButton(
                                    onPressed: authState.isLoading ? null : _handleLogin,
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: AppTheme.limeVolt,
                                      foregroundColor: AppTheme.onLime,
                                      disabledBackgroundColor: AppTheme.darkSurface,
                                      elevation: 0,
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(999),
                                      ),
                                    ),
                                    child: authState.isLoading
                                        ? const SizedBox(
                                            height: 20,
                                            width: 20,
                                            child: CircularProgressIndicator(color: AppTheme.onLime, strokeWidth: 2),
                                          )
                                        : Text(
                                            'Sign In',
                                            style: GoogleFonts.plusJakartaSans(
                                              fontSize: 15,
                                              fontWeight: FontWeight.w700,
                                              color: AppTheme.darkCard,
                                            ),
                                          ),
                                  ),
                                ),

                                const SizedBox(height: 20),

                                // Divider
                                Row(
                                  children: [
                                    Expanded(child: Divider(color: AppTheme.darkBorder, height: 1)),
                                    Padding(
                                      padding: const EdgeInsets.symmetric(horizontal: 14),
                                      child: Text(
                                        'OR',
                                        style: GoogleFonts.jetBrainsMono(
                                          fontSize: 10,
                                          color: AppTheme.textTertiary,
                                          letterSpacing: 1.2,
                                        ),
                                      ),
                                    ),
                                    Expanded(child: Divider(color: AppTheme.darkBorder, height: 1)),
                                  ],
                                ),

                                const SizedBox(height: 20),

                                // Google Sign-In Button
                                SizedBox(
                                  height: 52,
                                  child: OutlinedButton(
                                    onPressed: (_googleLoading || authState.isLoading) ? null : _handleGoogleSignIn,
                                    style: OutlinedButton.styleFrom(
                                      backgroundColor: AppTheme.darkCard,
                                      side: BorderSide(color: AppTheme.darkBorder),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                    ),
                                    child: _googleLoading
                                        ? SizedBox(
                                            height: 18,
                                            width: 18,
                                            child: CircularProgressIndicator(color: AppTheme.textPrimary, strokeWidth: 2),
                                          )
                                        : Row(
                                            mainAxisAlignment: MainAxisAlignment.center,
                                            children: [
                                              Image.network(
                                                'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c1/Google_%22G%22_logo.svg/1024px-Google_%22G%22_logo.svg.png',
                                                height: 18,
                                                width: 18,
                                                errorBuilder: (_, __, ___) => Icon(
                                                  Icons.g_mobiledata,
                                                  color: AppTheme.textPrimary,
                                                  size: 22,
                                                ),
                                              ),
                                              const SizedBox(width: 10),
                                              Text(
                                                'Continue with Google',
                                                style: GoogleFonts.inter(
                                                  fontSize: 14,
                                                  fontWeight: FontWeight.w600,
                                                  color: Colors.white,
                                                ),
                                              ),
                                            ],
                                          ),
                                  ),
                                ),
                              ],
                            ),
                          ),

                          // Bottom Footer: Request Access
                          Column(
                            children: [
                              Divider(color: AppTheme.darkBorder, height: 1),
                              const SizedBox(height: 16),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Text(
                                    'New to FounderHQ? ',
                                    style: GoogleFonts.inter(
                                      color: AppTheme.textSecondary,
                                      fontSize: 13,
                                    ),
                                  ),
                                  GestureDetector(
                                    onTap: () => _showRegisterSheet(),
                                    child: Text(
                                      'Request Access',
                                      style: GoogleFonts.inter(
                                        color: AppTheme.textPrimary,
                                        fontWeight: FontWeight.w700,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildLabel(String text) {
    return Text(
      text,
      style: GoogleFonts.jetBrainsMono(
        fontSize: 10,
        fontWeight: FontWeight.w600,
        color: AppTheme.textSecondary,
        letterSpacing: 1.1,
      ),
    );
  }

  Widget _buildInputField({
    required TextEditingController controller,
    required String hint,
    required IconData icon,
    bool obscureText = false,
    TextInputType? keyboardType,
    TextInputAction? textInputAction,
    ValueChanged<String>? onSubmitted,
    Widget? suffixIcon,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: TextField(
        controller: controller,
        obscureText: obscureText,
        keyboardType: keyboardType,
        textInputAction: textInputAction,
        onSubmitted: onSubmitted,
        style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 14.5),
        cursorColor: AppTheme.gold,
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 14),
          border: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
          prefixIcon: Icon(icon, color: AppTheme.textSecondary, size: 18),
          suffixIcon: suffixIcon,
        ),
      ),
    );
  }
}

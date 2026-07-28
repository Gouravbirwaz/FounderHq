import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:google_sign_in/google_sign_in.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/market_provider.dart';
import '../../shared/glass_card.dart';
import '../main_view.dart';
import 'register_view.dart';
import 'otp_view.dart';

class LoginView extends ConsumerStatefulWidget {
  const LoginView({Key? key}) : super(key: key);

  @override
  ConsumerState<LoginView> createState() => _LoginViewState();
}

class _LoginViewState extends ConsumerState<LoginView> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    if (_emailController.text.isEmpty || _passwordController.text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter all fields')),
      );
      return;
    }

    final res = await ref.read(authProvider.notifier).login(
      _emailController.text.trim(),
      _passwordController.text,
    );

    if (res != null && res['otp_required'] == true && mounted) {
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => OTPVerificationView(
            sessionId: res['session_id'],
            email: res['email'],
          ),
        ),
      );
    } else if (res == null && mounted) {
      final error = ref.read(authProvider).error;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(error ?? 'Login Failed'),
        backgroundColor: Colors.redAccent,
      ));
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

  void _showGoogleAccountSelector() {
    showDialog(
      context: context,
      builder: (BuildContext context) {
        final mockAccounts = [
          {"name": "Priya Sharma", "email": "priya@founderhq.com"},
          {"name": "Arjun Mehta", "email": "arjun@founderhq.com"},
          {"name": "Neha Joshi", "email": "neha@founderhq.com"},
          {"name": "Dev Innovator", "email": "dev@founderhq.com", "isNew": true}
        ];

        return AlertDialog(
          backgroundColor: const Color(0xFF0C0C0E),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
            side: const BorderSide(color: Color(0xFF1E1E22)),
          ),
          title: Text(
            'Choose a Google Account',
            textAlign: TextAlign.center,
            style: GoogleFonts.outfit(
              color: Colors.white,
              fontSize: 18,
              fontWeight: FontWeight.bold,
            ),
          ),
          content: SizedBox(
            width: double.maxFinite,
            child: ListView.builder(
              shrinkWrap: true,
              itemCount: mockAccounts.length,
              itemBuilder: (BuildContext context, int index) {
                final account = mockAccounts[index];
                final isNew = account['isNew'] == true;
                return Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  decoration: BoxDecoration(
                    color: const Color(0xFF121214),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: const Color(0xFF1E1E22)),
                  ),
                  child: ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                    title: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          account['name'] as String,
                          style: GoogleFonts.inter(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                        if (isNew)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: Colors.cyan.withOpacity(0.12),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              'NEW',
                              style: GoogleFonts.inter(color: Colors.cyan, fontSize: 8, fontWeight: FontWeight.bold),
                            ),
                          ),
                      ],
                    ),
                    subtitle: Text(
                      account['email'] as String,
                      style: GoogleFonts.inter(color: const Color(0xFFA1A1AA), fontSize: 11),
                    ),
                    onTap: () async {
                      Navigator.pop(context); // Close dialog
                      _handleGoogleAuth(account['email'] as String, account['name'] as String);
                    },
                  ),
                );
              },
            ),
          ),
        );
      },
    );
  }

  Future<void> _handleGoogleAuth(String email, String name) async {
    final res = await ref.read(authProvider.notifier).authenticateWithGoogle(
      email: email,
      name: name,
    );

    if (res != null) {
      if (res['registration_needed'] == true) {
        // Open the bottom registration sheet with details prefilled
        _showRegisterSheet(initialEmail: email, initialName: name);
      } else if (res['otp_required'] == true) {
        // Open the OTP screen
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(error ?? 'Google Sign-in failed'),
        backgroundColor: Colors.redAccent,
      ));
    }
  }

  Future<void> _handleActualGoogleSignIn() async {
    try {
      final googleSignIn = GoogleSignIn(
        serverClientId: '1089373221577-s3m7s2n9frlu8ih9ks49um8cvbbqt6n7.apps.googleusercontent.com',
        scopes: ['email', 'profile'],
      );
      final account = await googleSignIn.signIn();
      if (account == null) {
        return; // User cancelled
      }
      final auth = await account.authentication;
      final idToken = auth.idToken;

      if (idToken == null) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Failed to retrieve Google ID Token.'),
          backgroundColor: Colors.redAccent,
        ));
        return;
      }

      final res = await ref.read(authProvider.notifier).authenticateWithGoogle(
        idToken: idToken,
      );

      if (res != null) {
        if (res['registration_needed'] == true) {
          _showRegisterSheet(
            initialEmail: res['email'] ?? account.email,
            initialName: res['name'] ?? account.displayName,
            initialIdToken: idToken,
          );
        } else if (res['otp_required'] == true) {
          if (!mounted) return;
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
        if (!mounted) return;
        final error = ref.read(authProvider).error;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(error ?? 'Google Sign-in failed'),
          backgroundColor: Colors.redAccent,
        ));
      }
    } catch (e) {
      print("Google Sign-In error: $e");
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text('Google Sign-in failed. Using demo fallback...'),
        backgroundColor: Colors.orangeAccent,
      ));
      _showGoogleAccountSelector();
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final marketSnapshotAsync = ref.watch(marketSnapshotProvider);

    return Scaffold(
      backgroundColor: Colors.black,
      body: GlowingBackground(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 30.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 10),
              
              // BENTO CARD 1: Branding Header Card
              GlassCard(
                padding: 24,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          height: 48,
                          width: 48,
                          decoration: const BoxDecoration(
                            shape: BoxShape.circle,
                            color: Colors.white,
                          ),
                          child: const Icon(Icons.rocket_launch, color: Colors.black, size: 24),
                        ),
                        const SizedBox(width: 16),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'FOUNDERHQ COMMAND CENTER',
                              style: GoogleFonts.inter(
                                fontSize: 9,
                                fontWeight: FontWeight.w900,
                                color: Colors.white.withOpacity(0.6),
                                letterSpacing: 1.5,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              'FounderHQ',
                              style: GoogleFonts.outfit(
                                fontSize: 28,
                                fontWeight: FontWeight.w800,
                                color: Colors.white,
                                letterSpacing: -0.5,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'The Forge of Indian Innovation.',
                      style: GoogleFonts.outfit(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                        color: Colors.white.withOpacity(0.9),
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Access live market feeds, escrow-locked raising hubs, Direct-Message channels, and community-driven verification logs.',
                      style: GoogleFonts.inter(
                        fontSize: 12,
                        color: const Color(0xFFA1A1AA),
                        height: 1.4,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // BENTO CARD 2: Live Commodity Ticker Card
              GlassCard(
                padding: 20,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'LIVE COMMODITIES',
                          style: GoogleFonts.inter(
                            fontSize: 9,
                            fontWeight: FontWeight.w900,
                            color: Colors.white.withOpacity(0.6),
                            letterSpacing: 1.0,
                          ),
                        ),
                        const Icon(Icons.show_chart, color: Colors.white, size: 16),
                      ],
                    ),
                    const SizedBox(height: 12),
                    marketSnapshotAsync.when(
                      data: (snapshot) {
                        final goldPrice = snapshot['XAU']?['price'] ?? 2354.20;
                        final silverPrice = snapshot['XAG']?['price'] ?? 29.85;
                        return Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            _buildMiniTicker('Gold (XAU)', '\$${goldPrice.toStringAsFixed(2)}'),
                            Container(width: 1, height: 24, color: Colors.white.withOpacity(0.08)),
                            _buildMiniTicker('Silver (XAG)', '\$${silverPrice.toStringAsFixed(2)}'),
                          ],
                        );
                      },
                      loading: () => const Center(
                        child: SizedBox(
                          height: 16,
                          width: 16,
                          child: CircularProgressIndicator(color: Colors.white, strokeWidth: 1.5),
                        ),
                      ),
                      error: (_, __) => Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          _buildMiniTicker('Gold (XAU)', '\$2,354.20'),
                          Container(width: 1, height: 24, color: Colors.white.withOpacity(0.08)),
                          _buildMiniTicker('Silver (XAG)', '\$29.85'),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // BENTO CARD 3: Login Credentials Form
              GlassCard(
                padding: 24,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Welcome Back',
                      style: GoogleFonts.outfit(
                        fontSize: 22,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                    Text(
                      'Authenticate credentials to continue to dashboard.',
                      style: GoogleFonts.inter(
                        fontSize: 12,
                        color: const Color(0xFFA1A1AA),
                      ),
                    ),
                    const SizedBox(height: 24),
                    
                    // Email
                    _buildPremiumTextField(
                      controller: _emailController,
                      label: 'Email Address',
                      icon: Icons.alternate_email,
                      isObscure: false,
                    ),
                    const SizedBox(height: 16),
                    
                    // Password
                    _buildPremiumTextField(
                      controller: _passwordController,
                      label: 'Password',
                      icon: Icons.lock_outline,
                      isObscure: true,
                    ),
                    const SizedBox(height: 24),
                    
                    // Action Button
                    Container(
                      height: 54,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(16),
                        color: Colors.white,
                      ),
                      child: ElevatedButton(
                        onPressed: authState.isLoading ? null : _handleLogin,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: Colors.black,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        child: authState.isLoading
                            ? const SizedBox(
                                height: 20,
                                width: 20,
                                child: CircularProgressIndicator(color: Colors.black, strokeWidth: 2),
                              )
                            : Text(
                                'Enter Command Center',
                                style: GoogleFonts.inter(
                                  fontSize: 14,
                                  fontWeight: FontWeight.bold,
                                  color: Colors.black,
                                ),
                              ),
                      ),
                    ),

                    const SizedBox(height: 16),

                    // Google Sign-In Button
                    Container(
                      height: 54,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: const Color(0xFF1E1E22)),
                        color: const Color(0xFF121214),
                      ),
                      child: OutlinedButton(
                        onPressed: _handleActualGoogleSignIn,
                        style: OutlinedButton.styleFrom(
                          side: BorderSide.none,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Image.network(
                              'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c1/Google_%22G%22_logo.svg/1024px-Google_%22G%22_logo.svg.png',
                              height: 18,
                              width: 18,
                              errorBuilder: (_, __, ___) => const Icon(Icons.g_mobiledata, color: Colors.white),
                            ),
                            const SizedBox(width: 10),
                            Text(
                              'Sign In with Google',
                              style: GoogleFonts.inter(
                                fontSize: 13,
                                fontWeight: FontWeight.bold,
                                color: Colors.white,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    
                    const SizedBox(height: 12),

                    // Demo Accounts Selector Button
                    Container(
                      height: 54,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: Colors.orangeAccent.withOpacity(0.25)),
                        color: const Color(0xFF121214),
                      ),
                      child: OutlinedButton(
                        onPressed: _showGoogleAccountSelector,
                        style: OutlinedButton.styleFrom(
                          side: BorderSide.none,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(Icons.account_circle_outlined, color: Colors.orangeAccent, size: 20),
                            const SizedBox(width: 10),
                            Text(
                              'Choose Demo Google Account',
                              style: GoogleFonts.inter(
                                fontSize: 13,
                                fontWeight: FontWeight.bold,
                                color: Colors.orangeAccent,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    
                    const SizedBox(height: 20),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          'New to FounderHQ? ', 
                          style: GoogleFonts.inter(color: const Color(0xFFA1A1AA), fontSize: 13)
                        ),
                        TextButton(
                          onPressed: () => _showRegisterSheet(),
                          style: TextButton.styleFrom(
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                            minimumSize: Size.zero,
                            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          ),
                          child: Text(
                            'Request Access', 
                            style: GoogleFonts.inter(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 13)
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // BENTO ROW 4: Network Stats & Security Badges
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Card 4A: Network Stats
                  Expanded(
                    child: GlassCard(
                      padding: 16,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'ECOSYSTEM NETWORK',
                            style: GoogleFonts.inter(
                              fontSize: 8,
                              fontWeight: FontWeight.w900,
                              color: Colors.white.withOpacity(0.6),
                            ),
                          ),
                          const SizedBox(height: 12),
                          Text('10k+', style: GoogleFonts.outfit(fontSize: 20, fontWeight: FontWeight.w900, color: Colors.white)),
                          Text('Verified Founders', style: GoogleFonts.inter(fontSize: 10, color: const Color(0xFFA1A1AA))),
                          const SizedBox(height: 10),
                          Text('₹500 Cr+', style: GoogleFonts.outfit(fontSize: 20, fontWeight: FontWeight.w900, color: Colors.white)),
                          Text('Deal Pipeline', style: GoogleFonts.inter(fontSize: 10, color: const Color(0xFFA1A1AA))),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 16),
                  
                  // Card 4B: Security badges
                  Expanded(
                    child: GlassCard(
                      padding: 16,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'TRUST & SECURITY',
                            style: GoogleFonts.inter(
                              fontSize: 8,
                              fontWeight: FontWeight.w900,
                              color: Colors.white.withOpacity(0.6),
                            ),
                          ),
                          const SizedBox(height: 12),
                          _buildMiniTrustBadge(Icons.verified_user, 'MCA Checked'),
                          const SizedBox(height: 8),
                          _buildMiniTrustBadge(Icons.lock_clock, 'Escrow Locks'),
                          const SizedBox(height: 8),
                          _buildMiniTrustBadge(Icons.security, 'SOC2 Synced'),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 24),

              // Compliance Trustline
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.shield, color: Colors.white, size: 12),
                  const SizedBox(width: 6),
                  Text(
                    '256-BIT ENCRYPTED · SOC2 COMPLIANT · MCA VERIFIED',
                    style: GoogleFonts.inter(
                      fontSize: 8,
                      fontWeight: FontWeight.w800,
                      color: const Color(0xFFA1A1AA),
                      letterSpacing: 0.5,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildMiniTicker(String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: GoogleFonts.inter(fontSize: 10, color: const Color(0xFFA1A1AA), fontWeight: FontWeight.bold)),
        const SizedBox(height: 2),
        Text(value, style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.w900, color: Colors.white, letterSpacing: -0.5)),
      ],
    );
  }

  Widget _buildMiniTrustBadge(IconData icon, String text) {
    return Row(
      children: [
        Icon(icon, color: Colors.white, size: 14),
        const SizedBox(width: 8),
        Text(
          text,
          style: GoogleFonts.inter(
            fontSize: 11,
            fontWeight: FontWeight.bold,
            color: Colors.white,
          ),
        ),
      ],
    );
  }

  Widget _buildPremiumTextField({
    required TextEditingController controller,
    required String label,
    required IconData icon,
    required bool isObscure,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF121214),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF1E1E22)),
      ),
      child: TextField(
        controller: controller,
        obscureText: isObscure,
        style: GoogleFonts.inter(color: Colors.white, fontSize: 14),
        decoration: InputDecoration(
          labelText: label,
          labelStyle: GoogleFonts.inter(color: const Color(0xFFA1A1AA), fontSize: 13),
          floatingLabelStyle: GoogleFonts.inter(color: Colors.white, fontWeight: FontWeight.w700),
          border: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          prefixIcon: Icon(icon, color: const Color(0xFFA1A1AA), size: 18),
        ),
      ),
    );
  }
}

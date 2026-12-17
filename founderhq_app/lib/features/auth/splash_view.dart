import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import '../main_view.dart';
import 'login_view.dart';

class SplashView extends ConsumerStatefulWidget {
  const SplashView({super.key});

  @override
  ConsumerState<SplashView> createState() => _SplashViewState();
}

class _SplashViewState extends ConsumerState<SplashView> with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  late final Animation<double> _ringSweep;
  late final Animation<double> _rippleProgress;
  late final Animation<double> _logoOpacity;
  late final Animation<double> _logoScale;
  late final Animation<double> _titleOpacity;
  late final Animation<Offset> _titleSlide;
  late final Animation<double> _sheenProgress;
  late final Animation<double> _dividerWidth;
  late final Animation<double> _sloganOpacity;
  late final Animation<double> _loaderProgress;

  bool _navigated = false;

  static const Curve _expoOut = Cubic(0.22, 1.0, 0.36, 1.0);

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2100),
    );

    _ringSweep = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.0, 0.42, curve: _expoOut),
    );
    _rippleProgress = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.18, 0.58, curve: Curves.easeOutCubic),
    );
    _logoOpacity = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.06, 0.36, curve: Curves.easeOut),
    );
    _logoScale = Tween<double>(begin: 0.86, end: 1.0).animate(
      CurvedAnimation(
        parent: _controller,
        curve: const Interval(0.06, 0.44, curve: _expoOut),
      ),
    );
    _titleOpacity = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.28, 0.62, curve: Curves.easeOut),
    );
    _titleSlide = Tween<Offset>(
      begin: const Offset(0, 0.18),
      end: Offset.zero,
    ).animate(
      CurvedAnimation(
        parent: _controller,
        curve: const Interval(0.28, 0.64, curve: _expoOut),
      ),
    );
    _sheenProgress = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.45, 0.86, curve: Curves.easeInOut),
    );
    _dividerWidth = Tween<double>(begin: 0.0, end: 1.0).animate(
      CurvedAnimation(
        parent: _controller,
        curve: const Interval(0.42, 0.74, curve: _expoOut),
      ),
    );
    _sloganOpacity = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.54, 0.84, curve: Curves.easeOut),
    );
    _loaderProgress = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.35, 0.98, curve: Curves.easeInOutCubic),
    );

    _controller.forward();
    _startTransitionTimer();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _startTransitionTimer() async {
    await Future.delayed(const Duration(milliseconds: 2300));
    _checkAuthAndNavigate();
  }

  void _checkAuthAndNavigate() {
    if (!mounted || _navigated) return;

    final authState = ref.read(authProvider);
    if (authState.isLoading) {
      Timer(const Duration(milliseconds: 160), _checkAuthAndNavigate);
      return;
    }

    _navigated = true;
    Navigator.pushReplacement(
      context,
      PageRouteBuilder(
        pageBuilder: (context, animation, secondaryAnimation) =>
            authState.isAuthenticated ? const MainView() : const LoginView(),
        transitionsBuilder: (context, animation, secondaryAnimation, child) {
          return FadeTransition(
            opacity: CurvedAnimation(parent: animation, curve: Curves.easeOut),
            child: child,
          );
        },
        transitionDuration: const Duration(milliseconds: 450),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bgCol = AppTheme.bg(context);
    final cardCol = AppTheme.card(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final mutedCol = AppTheme.mutedColor(context);
    final accentCol = AppTheme.accent(context);
    final isDark = AppTheme.isDark(context);

    return Scaffold(
      backgroundColor: bgCol,
      body: AnimatedBuilder(
        animation: _controller,
        builder: (context, _) {
          return Stack(
            fit: StackFit.expand,
            children: [
              // Subtle top radial depth
              DecoratedBox(
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    center: const Alignment(0, -0.25),
                    radius: 0.95,
                    colors: [
                      accentCol.withValues(alpha: isDark ? 0.08 : 0.05),
                      bgCol,
                    ],
                  ),
                ),
              ),

              SafeArea(
                child: Column(
                  children: [
                    const Spacer(flex: 3),

                    // Precision Mark + Drawn Perimeter Ring
                    SizedBox(
                      width: 128,
                      height: 128,
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          CustomPaint(
                            size: const Size(128, 128),
                            painter: _PrecisionMarkPainter(
                              sweep: _ringSweep.value,
                              ripple: _rippleProgress.value,
                              accentColor: accentCol,
                              borderColor: borderCol,
                            ),
                          ),
                          FadeTransition(
                            opacity: _logoOpacity,
                            child: ScaleTransition(
                              scale: _logoScale,
                              child: Container(
                                width: 82,
                                height: 82,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: isDark ? const Color(0xFF16181A) : cardCol,
                                  border: Border.all(
                                    color: borderCol.withValues(alpha: 0.8),
                                    width: 1,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Colors.black.withValues(alpha: isDark ? 0.45 : 0.08),
                                      blurRadius: 24,
                                      offset: const Offset(0, 8),
                                    ),
                                  ],
                                ),
                                clipBehavior: Clip.antiAlias,
                                child: Image.asset(
                                  'assets/images/logo.png',
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, _, _) => Icon(
                                    Icons.rocket_launch_rounded,
                                    color: titleCol,
                                    size: 36,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 26),

                    // Wordmark with single clean light sheen pass
                    FadeTransition(
                      opacity: _titleOpacity,
                      child: SlideTransition(
                        position: _titleSlide,
                        child: ShaderMask(
                          blendMode: BlendMode.srcIn,
                          shaderCallback: (bounds) {
                            final t = _sheenProgress.value;
                            if (t <= 0.0 || t >= 1.0) {
                              return LinearGradient(colors: [titleCol, titleCol]).createShader(bounds);
                            }
                            final pos = -0.4 + t * 1.8;
                            return LinearGradient(
                              begin: Alignment(pos - 0.35, -0.2),
                              end: Alignment(pos + 0.35, 0.2),
                              colors: [
                                titleCol,
                                isDark ? AppTheme.limeVolt : accentCol,
                                titleCol,
                              ],
                              stops: const [0.0, 0.5, 1.0],
                            ).createShader(bounds);
                          },
                          child: Text(
                            'FounderHQ',
                            style: GoogleFonts.outfit(
                              fontSize: 40,
                              fontWeight: FontWeight.w800,
                              color: titleCol,
                              letterSpacing: -1.2,
                            ),
                          ),
                        ),
                      ),
                    ),

                    const SizedBox(height: 12),

                    // Expanding hairline rule
                    Container(
                      width: 132 * _dividerWidth.value,
                      height: 1,
                      color: borderCol,
                    ),

                    const SizedBox(height: 12),

                    // Editorial subtitle
                    FadeTransition(
                      opacity: _sloganOpacity,
                      child: Text(
                        'THE COMMAND CENTER FOR STARTUPS',
                        style: GoogleFonts.jetBrainsMono(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w600,
                          color: mutedCol,
                          letterSpacing: 2.2,
                        ),
                      ),
                    ),

                    const Spacer(flex: 3),

                    // Minimalist bottom progress hairline
                    FadeTransition(
                      opacity: _titleOpacity,
                      child: SizedBox(
                        width: 108,
                        height: 2,
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(2),
                          child: Stack(
                            children: [
                              Container(color: borderCol.withValues(alpha: 0.5)),
                              FractionallySizedBox(
                                widthFactor: _loaderProgress.value.clamp(0.04, 1.0),
                                child: Container(color: accentCol),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),

                    const SizedBox(height: 40),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _PrecisionMarkPainter extends CustomPainter {
  final double sweep;
  final double ripple;
  final Color accentColor;
  final Color borderColor;

  const _PrecisionMarkPainter({
    required this.sweep,
    required this.ripple,
    required this.accentColor,
    required this.borderColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);

    // Subtle single expansion ring
    if (ripple > 0.0 && ripple < 1.0) {
      final radius = 44.0 + ripple * 20.0;
      final ripplePaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.0
        ..color = accentColor.withValues(alpha: (1.0 - ripple) * 0.28);
      canvas.drawCircle(center, radius, ripplePaint);
    }

    // Precision drawn perimeter ring
    if (sweep > 0.0) {
      final rect = Rect.fromCircle(center: center, radius: 48);
      final ringPaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.25
        ..strokeCap = StrokeCap.round
        ..color = Color.lerp(accentColor, borderColor.withValues(alpha: 0.7), sweep)!;
      canvas.drawArc(
        rect,
        -math.pi / 2,
        math.pi * 2 * sweep,
        false,
        ringPaint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _PrecisionMarkPainter oldDelegate) {
    return oldDelegate.sweep != sweep ||
        oldDelegate.ripple != ripple ||
        oldDelegate.accentColor != accentColor ||
        oldDelegate.borderColor != borderColor;
  }
}

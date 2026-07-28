import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/glass_card.dart';
import '../fundraise/fundraise_session_detail_view.dart';
import '../fundraise/fundraise_live_session_view.dart';
import '../../core/providers/fundraise_provider.dart';

class IdeationView extends ConsumerStatefulWidget {
  const IdeationView({Key? key}) : super(key: key);

  @override
  ConsumerState<IdeationView> createState() => _IdeationViewState();
}

class _IdeationViewState extends ConsumerState<IdeationView> {
  @override
  Widget build(BuildContext context) {
    final sessionsAsync = ref.watch(fundraiseSessionsProvider);

    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        iconTheme: const IconThemeData(color: Colors.white),
        automaticallyImplyLeading: false,
        leadingWidth: 64,
        leading: const SizedBox.shrink(),
        centerTitle: false,
        title: const Text(
          'Funding Section',
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 24),
        ),
      ),
      body: GlowingBackground(
        child: RefreshIndicator(
          onRefresh: () async => ref.invalidate(fundraiseSessionsProvider),
          color: Colors.cyanAccent,
          backgroundColor: AppTheme.darkCard,
          child: sessionsAsync.when(
            loading: () => const Center(
              child: CircularProgressIndicator(color: Colors.white),
            ),
            error: (err, stack) => Center(
              child: Padding(
                padding: const EdgeInsets.all(24.0),
                child: Text(
                  'Error loading sessions: $err',
                  style: const TextStyle(color: Color(0xFFA1A1AA)),
                  textAlign: TextAlign.center,
                ),
              ),
            ),
            data: (sessions) {
              if (sessions.isEmpty) {
                return ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: [
                    SizedBox(
                      height: MediaQuery.of(context).size.height * 0.5,
                      child: const Center(
                        child: Text(
                          'No live or upcoming pitches scheduled',
                          style: TextStyle(color: Color(0xFFA1A1AA)),
                        ),
                      ),
                    ),
                  ],
                );
              }
              return ListView.builder(
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                physics: const AlwaysScrollableScrollPhysics(),
                itemCount: sessions.length,
                itemBuilder: (context, idx) {
                  final session = sessions[idx] as Map<String, dynamic>;
                  final sessionId = session['id'] ?? session['_id'];
                  final status = session['status']?.toString() ?? 'scheduled';
                  final isLive = status == 'live';
                  final totalPledged = (session['total_pledged'] ?? 0.0).toDouble();
                  final softCap = (session['funding_goal_soft_cap'] ?? 1.0).toDouble();
                  final hardCap = (session['funding_goal_hard_cap'] ?? 1.0).toDouble();
                  final progressPct = (hardCap > 0 ? totalPledged / hardCap : 0.0).clamp(0.0, 1.0);

                  final navigateToRoom = () {
                    if (isLive) {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => FundraiseLiveSessionView(sessionId: sessionId),
                        ),
                      );
                    } else {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => FundraiseSessionDetailView(sessionId: sessionId),
                        ),
                      );
                    }
                  };

                  return GestureDetector(
                    onTap: navigateToRoom,
                    child: Container(
                      margin: const EdgeInsets.only(bottom: 16),
                      padding: const EdgeInsets.all(20),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0C0C0E),
                        borderRadius: BorderRadius.circular(24),
                        border: Border.all(
                          color: isLive 
                              ? Colors.redAccent.withOpacity(0.3) 
                              : const Color(0xFF1E1E22),
                        ),
                        boxShadow: isLive ? [
                          BoxShadow(
                            color: Colors.redAccent.withOpacity(0.05),
                            blurRadius: 15,
                            offset: const Offset(0, 5),
                          )
                        ] : null,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          // Top Header: Name and Status Tag
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Expanded(
                                child: Text(
                                  session['company_name'] ?? '',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold, 
                                    fontSize: 18, 
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              isLive ? const PulsingLiveBadge() : const UpcomingBadge(),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            session['sector']?.toString().toUpperCase() ?? 'SECTOR',
                            style: const TextStyle(
                              color: Colors.cyanAccent, 
                              fontSize: 10, 
                              fontWeight: FontWeight.bold,
                              letterSpacing: 0.5,
                            ),
                          ),
                          const SizedBox(height: 12),
                          // Brief description
                          if (session['company_description'] != null) ...[
                            Text(
                              session['company_description'],
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Color(0xFFA1A1AA),
                                fontSize: 12,
                                height: 1.4,
                              ),
                            ),
                            const SizedBox(height: 12),
                          ],
                          // Pledged and Hardcap info
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text('PLEDGED', style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 9, fontWeight: FontWeight.bold)),
                                  const SizedBox(height: 2),
                                  Text(
                                    '₹${totalPledged.toStringAsFixed(0)}', 
                                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14),
                                  ),
                                ],
                              ),
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  const Text('HARD CAP', style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 9, fontWeight: FontWeight.bold)),
                                  const SizedBox(height: 2),
                                  Text(
                                    '₹${hardCap.toStringAsFixed(0)}', 
                                    style: const TextStyle(color: Colors.white70, fontWeight: FontWeight.bold, fontSize: 14),
                                  ),
                                ],
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          // Progress Bar
                          LinearProgressIndicator(
                            value: progressPct,
                            minHeight: 5,
                            color: totalPledged >= softCap ? Colors.greenAccent : Colors.cyanAccent,
                            backgroundColor: Colors.white10,
                          ),
                          const SizedBox(height: 16),
                          // Clear CTA button
                          GestureDetector(
                            onTap: navigateToRoom,
                            child: Container(
                              width: double.infinity,
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              decoration: BoxDecoration(
                                gradient: isLive 
                                    ? const LinearGradient(
                                        colors: [Colors.redAccent, Color(0xFFE11D48)],
                                      )
                                    : null,
                                color: isLive ? null : Colors.white.withOpacity(0.05),
                                borderRadius: BorderRadius.circular(12),
                                border: isLive 
                                    ? null 
                                    : Border.all(color: Colors.white.withOpacity(0.1)),
                                boxShadow: isLive ? [
                                  BoxShadow(
                                    color: Colors.redAccent.withOpacity(0.2),
                                    blurRadius: 8,
                                    offset: const Offset(0, 3),
                                  )
                                ] : null,
                              ),
                              child: Center(
                                child: Text(
                                  isLive ? 'Enter Live Funding Room' : 'View Details & Notify Me',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    letterSpacing: 0.5,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              );
            },
          ),
        ),
      ),
    );
  }
}

class PulsingLiveBadge extends StatefulWidget {
  const PulsingLiveBadge({Key? key}) : super(key: key);

  @override
  State<PulsingLiveBadge> createState() => _PulsingLiveBadgeState();
}

class _PulsingLiveBadgeState extends State<PulsingLiveBadge> with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _animation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 1),
    )..repeat(reverse: true);
    _animation = Tween<double>(begin: 0.4, end: 1.0).animate(_controller);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.redAccent.withOpacity(0.1),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Colors.redAccent.withOpacity(0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          AnimatedBuilder(
            animation: _animation,
            builder: (context, child) {
              return Opacity(
                opacity: _animation.value,
                child: Container(
                  width: 6,
                  height: 6,
                  decoration: const BoxDecoration(
                    color: Colors.redAccent,
                    shape: BoxShape.circle,
                  ),
                ),
              );
            },
          ),
          const SizedBox(width: 6),
          const Text(
            'LIVE NOW',
            style: TextStyle(
              color: Colors.redAccent,
              fontSize: 9,
              fontWeight: FontWeight.bold,
              letterSpacing: 0.5,
            ),
          ),
        ],
      ),
    );
  }
}

class UpcomingBadge extends StatelessWidget {
  const UpcomingBadge({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.cyanAccent.withOpacity(0.05),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Colors.cyanAccent.withOpacity(0.2)),
      ),
      child: const Text(
        'UPCOMING',
        style: TextStyle(
          color: Colors.cyanAccent,
          fontSize: 9,
          fontWeight: FontWeight.bold,
          letterSpacing: 0.5,
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/fundraise_provider.dart';
import '../../core/theme/app_theme.dart';
import 'fundraise_live_session_view.dart';

class FundraiseSessionDetailView extends ConsumerStatefulWidget {
  final String sessionId;
  const FundraiseSessionDetailView({Key? key, required this.sessionId}) : super(key: key);

  @override
  ConsumerState<FundraiseSessionDetailView> createState() => _FundraiseSessionDetailViewState();
}

class _FundraiseSessionDetailViewState extends ConsumerState<FundraiseSessionDetailView> {
  bool _isTogglingWatch = false;

  Future<void> _refresh() async {
    ref.invalidate(fundraiseSessionDetailProvider(widget.sessionId));
  }

  void _handleWatchToggle(Map<String, dynamic> session) async {
    setState(() => _isTogglingWatch = true);
    final isWatching = session['is_watching'] == true;
    final success = await ref.read(fundraiseActionProvider.notifier).toggleWatch(widget.sessionId, isWatching);
    setState(() => _isTogglingWatch = false);
    
    if (success && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: AppTheme.gold,
          content: Text(
            isWatching ? 'Unsubscribed from notifications' : 'Subscribed to go-live notifications!',
            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
          ),
        ),
      );
      _refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final detailAsync = ref.watch(fundraiseSessionDetailProvider(widget.sessionId));

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Text('Pitch Details', style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
      ),
      body: RefreshIndicator(
        onRefresh: _refresh,
        color: Colors.cyanAccent,
        backgroundColor: AppTheme.darkCard,
        child: detailAsync.when(
          loading: () => Center(child: CircularProgressIndicator(color: AppTheme.gold)),
          error: (err, stack) => ListView(
            padding: const EdgeInsets.all(24),
            children: [
              Text('Error: $err', style: const TextStyle(color: Colors.redAccent)),
              const SizedBox(height: 16),
              ElevatedButton(onPressed: _refresh, child: const Text('Retry')),
            ],
          ),
          data: (session) {
            final status = session['status']?.toString() ?? 'scheduled';
            final isLive = status == 'live';
            final totalPledged = (session['total_pledged'] ?? 0.0).toDouble();
            final softCap = (session['funding_goal_soft_cap'] ?? 1.0).toDouble();
            final hardCap = (session['funding_goal_hard_cap'] ?? 1.0).toDouble();
            final progressPct = (totalPledged / hardCap).clamp(0.0, 1.0);
            final softCapPct = (softCap / hardCap).clamp(0.0, 1.0);
            
            final isWatching = session['is_watching'] == true;
            final roundType = session['round_type']?.toString().toUpperCase() ?? 'EQUITY';
            
            final team = session['public_documents'] ?? []; // Fallback for display
            final description = session['company_description'] ?? 'No description provided';
            
            return SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Header Card
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: AppTheme.darkCard,
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(color: AppTheme.darkBorder),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                session['company_name'] ?? 'Untitled Venture',
                                style: GoogleFonts.inter(fontSize: 22, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: (isLive ? Colors.redAccent : Colors.cyanAccent).withOpacity(0.1),
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(color: (isLive ? Colors.redAccent : Colors.cyanAccent).withOpacity(0.3)),
                              ),
                              child: Row(
                                children: [
                                  if (isLive) ...[
                                    Container(
                                      width: 6,
                                      height: 6,
                                      margin: const EdgeInsets.only(right: 6),
                                      decoration: const BoxDecoration(color: Colors.redAccent, shape: BoxShape.circle),
                                    ),
                                  ],
                                  Text(
                                    status.toUpperCase(),
                                    style: GoogleFonts.inter(
                                      color: isLive ? Colors.redAccent : Colors.cyanAccent,
                                      fontSize: 10,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          session['sector']?.toString().toUpperCase() ?? 'SECTOR',
                          style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.cyan),
                        ),
                        const SizedBox(height: 16),
                        Text(
                          description,
                          style: GoogleFonts.inter(fontSize: 14, color: AppTheme.textSecondary, height: 1.5),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),

                  // Progress & Pledge Meter
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: AppTheme.darkCard,
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(color: AppTheme.darkBorder),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('FUNDRAISE METER', style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.cyan)),
                        const SizedBox(height: 16),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('PLEDGED CAPITAL', style: GoogleFonts.inter(fontSize: 10, color: AppTheme.textSecondary)),
                                const SizedBox(height: 4),
                                Text('₹${totalPledged.toStringAsFixed(0)}', style: GoogleFonts.inter(fontSize: 20, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                              ],
                            ),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text('HARD CAP GOAL', style: GoogleFonts.inter(fontSize: 10, color: AppTheme.textSecondary)),
                                const SizedBox(height: 4),
                                Text('₹${hardCap.toStringAsFixed(0)}', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.bold, color: AppTheme.textSecondary)),
                              ],
                            ),
                          ],
                        ),
                        const SizedBox(height: 16),
                        
                        // Custom progress bar with Soft Cap and progress markers
                        LayoutBuilder(
                          builder: (context, constraints) {
                            final width = constraints.maxWidth;
                            final softCapX = width * softCapPct;
                            return Stack(
                              clipBehavior: Clip.none,
                              children: [
                                // Background bar
                                Container(
                                  height: 8,
                                  decoration: BoxDecoration(
                                    color: AppTheme.darkBorder,
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                ),
                                // Progress bar
                                FractionallySizedBox(
                                  widthFactor: progressPct,
                                  child: Container(
                                    height: 8,
                                    decoration: BoxDecoration(
                                      color: totalPledged >= softCap ? Colors.greenAccent : Colors.cyanAccent,
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                  ),
                                ),
                                // Soft cap tick marker
                                Positioned(
                                  left: softCapX,
                                  top: -2,
                                  child: Container(
                                    width: 2,
                                    height: 12,
                                    color: AppTheme.textSecondary,
                                  ),
                                ),
                                // Soft cap label
                                Positioned(
                                  left: softCapX - 25,
                                  top: 14,
                                  child: Text(
                                    'Soft Cap (₹${(softCap / 100000).toStringAsFixed(0)}L)',
                                    style: TextStyle(color: AppTheme.textTertiary, fontSize: 8),
                                  ),
                                ),
                              ],
                            );
                          },
                        ),
                        const SizedBox(height: 28),
                        
                        _buildStatRow('ROUND TYPE', roundType),
                        _buildStatRow('INVESTOR COUNT', '${session['investor_count'] ?? 0}'),
                        if (session['scheduled_at'] != null)
                          _buildStatRow('SCHEDULED START', DateTime.parse(session['scheduled_at']).toLocal().toString().substring(0, 16)),
                      ],
                    ),
                  ),
                  const SizedBox(height: 24),

                  // Call to Action
                  if (isLive) ...[
                    ElevatedButton.icon(
                      onPressed: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => FundraiseLiveSessionView(sessionId: widget.sessionId)),
                        ).then((_) => _refresh());
                      },
                      icon: const Icon(Icons.video_call_outlined, size: 22),
                      label: const Text('ENTER LIVE PITCH ROOM', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.redAccent,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 18),
                      ),
                    ),
                  ] else if (status == 'scheduled') ...[
                    OutlinedButton.icon(
                      onPressed: _isTogglingWatch ? null : () => _handleWatchToggle(session),
                      icon: _isTogglingWatch 
                          ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                          : Icon(isWatching ? Icons.notifications_off_outlined : Icons.notifications_active_outlined, size: 18),
                      label: Text(
                        isWatching ? 'CANCEL GO-LIVE REMINDER' : 'NOTIFY ME WHEN LIVE',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.white),
                      ),
                      style: OutlinedButton.styleFrom(
                        side: BorderSide(color: AppTheme.darkBorder),
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
                      ),
                    ),
                  ],
                  const SizedBox(height: 32),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildStatRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 11, fontWeight: FontWeight.bold)),
          Text(value, style: GoogleFonts.inter(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 12)),
        ],
      ),
    );
  }
}

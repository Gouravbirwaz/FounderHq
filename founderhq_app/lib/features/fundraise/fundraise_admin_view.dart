import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/fundraise_provider.dart';
import '../../core/theme/app_theme.dart';

class FundraiseAdminView extends ConsumerStatefulWidget {
  const FundraiseAdminView({Key? key}) : super(key: key);

  @override
  ConsumerState<FundraiseAdminView> createState() => _FundraiseAdminViewState();
}

class _FundraiseAdminViewState extends ConsumerState<FundraiseAdminView> with SingleTickerProviderStateMixin {
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  void _refreshAll() {
    ref.invalidate(adminApplicationsProvider);
    ref.invalidate(adminAllSessionsProvider);
    ref.invalidate(fundraiseSessionsProvider);
  }

  void _approveApp(String appId) async {
    final scaffoldMessenger = ScaffoldMessenger.of(context);
    final success = await ref.read(fundraiseActionProvider.notifier).reviewApplication(
      appId,
      action: 'approve',
      note: 'Approved by admin',
    );
    if (success) {
      scaffoldMessenger.showSnackBar(const SnackBar(content: Text('Application Approved! Stripe checkout generated.')));
      _refreshAll();
    } else {
      scaffoldMessenger.showSnackBar(SnackBar(content: Text('Error: ${ref.read(fundraiseActionProvider).error}')));
    }
  }

  void _rejectApp(String appId) async {
    final reasonController = TextEditingController();
    showDialog(
      context: context,
      builder: (context) {
        return AlertDialog(
          backgroundColor: AppTheme.darkCard,
          title: const Text('Reject Application'),
          content: TextField(
            controller: reasonController,
            style: TextStyle(color: AppTheme.textPrimary),
            decoration: InputDecoration(
              labelText: 'Rejection Reason',
              labelStyle: TextStyle(color: AppTheme.textSecondary),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text('Cancel', style: TextStyle(color: AppTheme.textSecondary)),
            ),
            ElevatedButton(
              onPressed: () async {
                Navigator.pop(context);
                final scaffoldMessenger = ScaffoldMessenger.of(context);
                final success = await ref.read(fundraiseActionProvider.notifier).reviewApplication(
                  appId,
                  action: 'reject',
                  rejectionReason: reasonController.text,
                );
                if (success) {
                  scaffoldMessenger.showSnackBar(const SnackBar(content: Text('Application Rejected.')));
                  _refreshAll();
                } else {
                  scaffoldMessenger.showSnackBar(SnackBar(content: Text('Error: ${ref.read(fundraiseActionProvider).error}')));
                }
              },
              child: const Text('Reject', style: TextStyle(fontWeight: FontWeight.bold)),
            ),
          ],
        );
      },
    );
  }

  void _requestInfo(String appId) async {
    final messageController = TextEditingController();
    showDialog(
      context: context,
      builder: (context) {
        return AlertDialog(
          backgroundColor: AppTheme.darkCard,
          title: const Text('Request More Information'),
          content: TextField(
            controller: messageController,
            style: TextStyle(color: AppTheme.textPrimary),
            decoration: InputDecoration(
              labelText: 'Message to Venture',
              labelStyle: TextStyle(color: AppTheme.textSecondary),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text('Cancel', style: TextStyle(color: AppTheme.textSecondary)),
            ),
            ElevatedButton(
              onPressed: () async {
                Navigator.pop(context);
                final scaffoldMessenger = ScaffoldMessenger.of(context);
                final success = await ref.read(fundraiseActionProvider.notifier).reviewApplication(
                  appId,
                  action: 'request_info',
                  infoRequestMessage: messageController.text,
                );
                if (success) {
                  scaffoldMessenger.showSnackBar(const SnackBar(content: Text('Info request sent to venture.')));
                  _refreshAll();
                } else {
                  scaffoldMessenger.showSnackBar(SnackBar(content: Text('Error: ${ref.read(fundraiseActionProvider).error}')));
                }
              },
              child: const Text('Send Request', style: TextStyle(fontWeight: FontWeight.bold)),
            ),
          ],
        );
      },
    );
  }

  void _schedulePitch(String appId) async {
    final date = await showDatePicker(
      context: context,
      initialDate: DateTime.now().add(const Duration(days: 1)),
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 90)),
    );
    if (date == null) return;

    if (!mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.now(),
    );
    if (time == null) return;

    final scheduledAt = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    
    if (!mounted) return;
    final durController = TextEditingController(text: '60');
    showDialog(
      context: context,
      builder: (context) {
        return AlertDialog(
          backgroundColor: AppTheme.darkCard,
          title: const Text('Set Pitch Duration'),
          content: TextField(
            controller: durController,
            keyboardType: TextInputType.number,
            style: TextStyle(color: AppTheme.textPrimary),
            decoration: InputDecoration(
              labelText: 'Duration (Minutes)',
              labelStyle: TextStyle(color: AppTheme.textSecondary),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text('Cancel', style: TextStyle(color: AppTheme.textSecondary)),
            ),
            ElevatedButton(
              onPressed: () async {
                Navigator.pop(context);
                final scaffoldMessenger = ScaffoldMessenger.of(context);
                final dur = int.tryParse(durController.text) ?? 60;
                final success = await ref.read(fundraiseActionProvider.notifier).scheduleSession(
                  appId,
                  scheduledAt.toUtc().toIso8601String(),
                  dur,
                );
                if (success) {
                  scaffoldMessenger.showSnackBar(const SnackBar(content: Text('Pitch scheduled successfully!')));
                  _refreshAll();
                } else {
                  scaffoldMessenger.showSnackBar(SnackBar(content: Text('Error scheduling: ${ref.read(fundraiseActionProvider).error}')));
                }
              },
              child: const Text('Schedule', style: TextStyle(fontWeight: FontWeight.bold)),
            ),
          ],
        );
      },
    );
  }

  void _goLive(String sessionId) async {
    final scaffoldMessenger = ScaffoldMessenger.of(context);
    final success = await ref.read(fundraiseActionProvider.notifier).forceGoLive(sessionId);
    if (success) {
      scaffoldMessenger.showSnackBar(const SnackBar(content: Text('Session is now LIVE!')));
      _refreshAll();
    } else {
      scaffoldMessenger.showSnackBar(SnackBar(content: Text('Error: ${ref.read(fundraiseActionProvider).error}')));
    }
  }

  void _closeSession(String sessionId) async {
    final scaffoldMessenger = ScaffoldMessenger.of(context);
    final success = await ref.read(fundraiseActionProvider.notifier).forceCloseSession(sessionId);
    if (success) {
      scaffoldMessenger.showSnackBar(const SnackBar(content: Text('Session closed successfully.')));
      _refreshAll();
    } else {
      scaffoldMessenger.showSnackBar(SnackBar(content: Text('Error: ${ref.read(fundraiseActionProvider).error}')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        title: Text('HQ Investment Committee', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold)),
        backgroundColor: Colors.transparent,
        elevation: 0,
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Colors.cyanAccent,
          tabs: const [
            Tab(text: 'Reviews'),
            Tab(text: 'Schedule'),
            Tab(text: 'Active Pitches'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildReviewsTab(),
          _buildScheduleTab(),
          _buildActivePitchesTab(),
        ],
      ),
    );
  }

  Widget _buildReviewsTab() {
    final appsAsync = ref.watch(adminApplicationsProvider);
    return RefreshIndicator(
      onRefresh: () async => ref.invalidate(adminApplicationsProvider),
      child: appsAsync.when(
        loading: () => Center(child: CircularProgressIndicator(color: AppTheme.gold)),
        error: (err, stack) => Center(child: Text('Error: $err', style: TextStyle(color: AppTheme.textSecondary))),
        data: (applications) {
          final reviewApps = applications.where((a) => a['status'] == 'pending_manual_review' || a['status'] == 'kyb_in_progress' || a['status'] == 'pending_review').toList();
          
          if (reviewApps.isEmpty) {
            return Center(child: Text('No applications pending committee review', style: TextStyle(color: AppTheme.textSecondary)));
          }

          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: reviewApps.length,
            itemBuilder: (context, idx) {
              final app = reviewApps[idx] as Map<String, dynamic>;
              final appId = app['id'] ?? app['_id'];
              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(app['company_name'] ?? '', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 16)),
                        Text(app['status']?.toString().toUpperCase() ?? '', style: const TextStyle(color: Colors.cyan, fontSize: 10, fontWeight: FontWeight.bold)),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(app['company_description'] ?? '', style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
                    const SizedBox(height: 12),
                    Text('Goal: ₹${(app['funding_goal_soft_cap'] ?? 0.0).toStringAsFixed(0)} - ₹${(app['funding_goal_hard_cap'] ?? 0.0).toStringAsFixed(0)}', style: TextStyle(color: AppTheme.textPrimary, fontSize: 12, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        TextButton(
                          onPressed: () => _requestInfo(appId),
                          child: const Text('Request Info', style: TextStyle(color: Colors.cyan, fontSize: 12)),
                        ),
                        TextButton(
                          onPressed: () => _rejectApp(appId),
                          child: const Text('Reject', style: TextStyle(color: Colors.redAccent, fontSize: 12)),
                        ),
                        ElevatedButton(
                          onPressed: () => _approveApp(appId),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.gold,
                            foregroundColor: AppTheme.onLime,
                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                            minimumSize: Size.zero,
                          ),
                          child: const Text('Approve', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                        ),
                      ],
                    ),
                  ],
                ),
              );
            },
          );
        },
      ),
    );
  }

  Widget _buildScheduleTab() {
    final appsAsync = ref.watch(adminApplicationsProvider);
    return RefreshIndicator(
      onRefresh: () async => ref.invalidate(adminApplicationsProvider),
      child: appsAsync.when(
        loading: () => Center(child: CircularProgressIndicator(color: AppTheme.gold)),
        error: (err, stack) => Center(child: Text('Error: $err', style: TextStyle(color: AppTheme.textSecondary))),
        data: (applications) {
          final schedApps = applications.where((a) => a['status'] == 'slot_paid').toList();
          
          if (schedApps.isEmpty) {
            return Center(child: Text('No approved applications waiting for scheduling', style: TextStyle(color: AppTheme.textSecondary)));
          }

          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: schedApps.length,
            itemBuilder: (context, idx) {
              final app = schedApps[idx] as Map<String, dynamic>;
              final appId = app['id'] ?? app['_id'];
              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(app['company_name'] ?? '', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 15)),
                          const SizedBox(height: 4),
                          Text('Target: ₹${(app['funding_goal_hard_cap'] ?? 0).toStringAsFixed(0)}', style: TextStyle(color: AppTheme.textSecondary, fontSize: 11)),
                        ],
                      ),
                    ),
                    ElevatedButton(
                      onPressed: () => _schedulePitch(appId),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.gold,
                        foregroundColor: AppTheme.onLime,
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                      ),
                      child: const Text('Schedule', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              );
            },
          );
        },
      ),
    );
  }

  Widget _buildActivePitchesTab() {
    final sessionsAsync = ref.watch(adminAllSessionsProvider);
    return RefreshIndicator(
      onRefresh: () async => ref.invalidate(adminAllSessionsProvider),
      child: sessionsAsync.when(
        loading: () => Center(child: CircularProgressIndicator(color: AppTheme.gold)),
        error: (err, stack) => Center(child: Text('Error: $err', style: TextStyle(color: AppTheme.textSecondary))),
        data: (sessions) {
          if (sessions.isEmpty) {
            return Center(child: Text('No active or scheduled pitches found', style: TextStyle(color: AppTheme.textSecondary)));
          }

          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: sessions.length,
            itemBuilder: (context, idx) {
              final session = sessions[idx] as Map<String, dynamic>;
              final sessionId = session['id'] ?? session['_id'];
              final status = session['status']?.toString() ?? 'scheduled';
              final totalPledged = (session['total_pledged'] ?? 0.0).toDouble();

              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(session['company_name'] ?? '', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 15)),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: (status == 'live' ? Colors.redAccent : Colors.cyan).withOpacity(0.1),
                            borderRadius: BorderRadius.circular(6),
                            border: Border.all(color: (status == 'live' ? Colors.redAccent : Colors.cyan).withOpacity(0.3)),
                          ),
                          child: Text(
                            status.toUpperCase(),
                            style: TextStyle(color: status == 'live' ? Colors.redAccent : Colors.cyan, fontSize: 9, fontWeight: FontWeight.bold),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text('Total Pledged: ₹${totalPledged.toStringAsFixed(0)}', style: const TextStyle(color: Colors.green, fontSize: 13, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        if (status == 'scheduled')
                          ElevatedButton(
                            onPressed: () => _goLive(sessionId),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppTheme.gold,
                              foregroundColor: AppTheme.onLime,
                              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                              minimumSize: Size.zero,
                            ),
                            child: const Text('Go Live Now', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                          ),
                        if (status == 'live')
                          ElevatedButton(
                            onPressed: () => _closeSession(sessionId),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.redAccent,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                              minimumSize: Size.zero,
                            ),
                            child: const Text('Force Close / Capture Pledges', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                          ),
                      ],
                    ),
                  ],
                ),
              );
            },
          );
        },
      ),
    );
  }
}

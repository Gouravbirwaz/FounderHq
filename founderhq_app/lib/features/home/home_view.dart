import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/campaign_provider.dart';
import '../../core/providers/market_provider.dart';
import '../../core/providers/schedule_provider.dart';
import '../../core/providers/theme_provider.dart';
import '../../core/models/schedule.dart';
import '../../core/huddle_client.dart';
import '../../shared/lazy_viewport_loader.dart';
import '../agent/agent_chat_view.dart';
import '../news/news_detail_view.dart';
import '../news/news_view.dart';
import '../terminal/stock_detail_view.dart';
import '../vault/campaign_detail_view.dart';
import '../community/direct_message_view.dart';

String _fmtInr(dynamic raw) {
  final val = (raw is num) ? raw.toDouble() : double.tryParse(raw?.toString() ?? '') ?? 0.0;
  if (val >= 10000000) return '₹${(val / 10000000).toStringAsFixed(2)} Cr';
  if (val >= 100000) return '₹${(val / 100000).toStringAsFixed(1)} L';
  return '₹${val.toStringAsFixed(0)}';
}

class HomeView extends ConsumerStatefulWidget {
  const HomeView({Key? key}) : super(key: key);

  @override
  ConsumerState<HomeView> createState() => _HomeViewState();
}

class _HomeViewState extends ConsumerState<HomeView> {
  final _taskTitleController = TextEditingController();
  final _taskTimeController = TextEditingController();
  final _scratchPadController = TextEditingController();
  final _storage = const FlutterSecureStorage();
  Timer? _debounceTimer;

  @override
  void initState() {
    super.initState();
    _loadScratchPad();
  }

  @override
  void dispose() {
    _taskTitleController.dispose();
    _taskTimeController.dispose();
    _scratchPadController.dispose();
    _debounceTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadScratchPad() async {
    final note = await _storage.read(key: 'scratchpad_note');
    if (note != null && mounted) {
      _scratchPadController.text = note;
    }
  }

  void _saveScratchPad(String value) {
    _debounceTimer?.cancel();
    _debounceTimer = Timer(const Duration(milliseconds: 300), () async {
      await _storage.write(key: 'scratchpad_note', value: value);
    });
  }

  void _submitTask() {
    final title = _taskTitleController.text.trim();
    final time = _taskTimeController.text.trim();
    if (title.isNotEmpty) {
      ref.read(scheduleProvider.notifier).addSchedule(title, time.isEmpty ? 'Today' : time);
      _taskTitleController.clear();
      _taskTimeController.clear();
    }
  }

  void _showAddTaskSheet(BuildContext context) {
    final cardCol = AppTheme.card(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final accentCol = AppTheme.accent(context);
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: cardCol,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (context) => Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom + 24,
          left: 22,
          right: 22,
          top: 22,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Add Task', style: GoogleFonts.outfit(fontSize: 19, fontWeight: FontWeight.bold, color: titleCol)),
            const SizedBox(height: 16),
            TextField(
              controller: _taskTitleController,
              style: GoogleFonts.inter(color: titleCol, fontSize: 13),
              decoration: InputDecoration(
                labelText: 'Task Title',
                labelStyle: GoogleFonts.inter(color: bodyCol, fontSize: 12),
                filled: true,
                fillColor: surfaceCol,
                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: borderCol)),
                focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: accentCol)),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _taskTimeController,
              style: GoogleFonts.inter(color: titleCol, fontSize: 13),
              decoration: InputDecoration(
                labelText: 'Due Time (e.g. 5:00 PM)',
                labelStyle: GoogleFonts.inter(color: bodyCol, fontSize: 12),
                filled: true,
                fillColor: surfaceCol,
                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: borderCol)),
                focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: accentCol)),
              ),
            ),
            const SizedBox(height: 18),
            ElevatedButton(
              onPressed: () {
                _submitTask();
                Navigator.pop(context);
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.limeVolt,
                foregroundColor: AppTheme.onLime,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
              ),
              child: Text('Save Task', style: GoogleFonts.plusJakartaSans(fontSize: 13, fontWeight: FontWeight.w700)),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final user = authState.user;
    final name = (user?['name'] ?? 'Founder').toString();
    final userId = (user?['id'] ?? user?['user_id'] ?? '').toString();
    final isMobile = MediaQuery.of(context).size.width < 800;

    final campaignsAsync = ref.watch(campaignsListProvider);
    final fundingStatsAsync = ref.watch(fundingStatsProvider);

    final List<dynamic> campaigns = campaignsAsync.value ?? [];
    Map<String, dynamic>? myCampaign;
    for (final c in campaigns) {
      if (c is Map && c['owner_id']?.toString() == userId) {
        myCampaign = Map<String, dynamic>.from(c);
        break;
      }
    }

    // Real reported financials (zero fake multipliers)
    final Map<String, dynamic> financials = (myCampaign?['financials'] as Map<String, dynamic>?) ?? {};
    final double mrr = (financials['mrr'] ?? 0).toDouble();
    final double runwayMo = (financials['runway_months'] ?? 0).toDouble();
    final double raised = (myCampaign?['amount_raised'] ?? 0).toDouble();
    final double goal = (myCampaign?['funding_goal'] ?? 0).toDouble();
    final double progress = goal > 0 ? (raised / goal).clamp(0.0, 1.0) : 0.0;

    final stats = fundingStatsAsync.value ?? {};
    final firstName = name.trim().split(' ').first;
    final roleTag = (user?['role'] ?? 'Founder').toString();
    final isDark = AppTheme.isDark(context);
    final bgCol = AppTheme.bg(context);
    final cardCol = AppTheme.card(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final mutedCol = AppTheme.mutedColor(context);

    return Scaffold(
      backgroundColor: bgCol,
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(marketNewsProvider);
            ref.invalidate(marketStocksProvider);
            ref.invalidate(campaignsListProvider);
            ref.invalidate(fundingStatsProvider);
            ref.invalidate(scheduleProvider);
            ref.invalidate(recommendedMatchesProvider);
          },
          color: AppTheme.limeVolt,
          backgroundColor: cardCol,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
            padding: const EdgeInsets.fromLTRB(18, 10, 18, 32),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Top Header matching clean circular action layout
                Row(
                  children: [
                    if (isMobile) const SizedBox(width: 50),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.shield_moon_outlined, size: 12, color: mutedCol),
                              const SizedBox(width: 5),
                              Text(
                                'FounderHQ · ${roleTag[0].toUpperCase()}${roleTag.substring(1)}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: GoogleFonts.plusJakartaSans(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w500,
                                  color: mutedCol,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Hi, $firstName',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 23,
                              fontWeight: FontWeight.w700,
                              color: titleCol,
                              letterSpacing: -0.3,
                            ),
                          ),
                        ],
                      ),
                    ),
                    GestureDetector(
                      onTap: () => ref.read(themeModeProvider.notifier).toggleTheme(),
                      child: Container(
                        width: 42,
                        height: 42,
                        decoration: BoxDecoration(
                          color: surfaceCol,
                          shape: BoxShape.circle,
                          border: Border.all(color: borderCol),
                        ),
                        child: Icon(
                          isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
                          color: titleCol,
                          size: 19,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    GestureDetector(
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const AgentChatView()),
                      ),
                      child: Container(
                        width: 42,
                        height: 42,
                        decoration: BoxDecoration(
                          color: AppTheme.limeVolt,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          Icons.auto_awesome_rounded,
                          color: AppTheme.onLime,
                          size: 19,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),

                // Pill Search / AI Command Bar
                GestureDetector(
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const AgentChatView()),
                  ),
                  child: Container(
                    height: 50,
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    decoration: BoxDecoration(
                      color: cardCol,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: borderCol),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.search_rounded, color: bodyCol, size: 20),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            'Ask FounderHQ AI or search workspace...',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 13.5,
                              color: mutedCol,
                            ),
                          ),
                        ),
                        Icon(Icons.tune_rounded, color: mutedCol, size: 19),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 20),

                // Horizontal Services / Live Metrics Pill Row
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Metrics & Signals',
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: titleCol,
                      ),
                    ),
                    GestureDetector(
                      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NewsView())),
                      child: Text(
                        'See All',
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          color: bodyCol,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),

                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  physics: const BouncingScrollPhysics(),
                  child: Row(
                    children: [
                      if (myCampaign != null) ...[
                        _metricPill(
                          icon: Icons.trending_up_rounded,
                          topLabel: 'ARR ${_fmtInr(mrr * 12)}',
                          mainLabel: 'MRR ${_fmtInr(mrr)}',
                        ),
                        _metricPill(
                          icon: Icons.timelapse_rounded,
                          topLabel: 'Reported MIS',
                          mainLabel: '${runwayMo.toStringAsFixed(1)} mo',
                        ),
                        _metricPill(
                          icon: Icons.account_balance_wallet_rounded,
                          topLabel: '${(progress * 100).toStringAsFixed(0)}% of goal',
                          mainLabel: _fmtInr(raised),
                        ),
                      ] else ...[
                        _metricPill(
                          icon: Icons.check_circle_outline_rounded,
                          topLabel: 'Ecosystem',
                          mainLabel: _fmtInr(stats['capital_raised']),
                        ),
                        _metricPill(
                          icon: Icons.shield_outlined,
                          topLabel: 'Escrow',
                          mainLabel: _fmtInr(stats['escrow_balance']),
                        ),
                        _metricPill(
                          icon: Icons.layers_outlined,
                          topLabel: 'Rounds',
                          mainLabel: '${stats['active_rounds_count'] ?? campaigns.length} Active',
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 12),

                // Live Market Ticker Pill Row (lazy viewport)
                LazyViewportLoader(
                  placeholderHeight: 50,
                  builder: (ctx) => Consumer(
                    builder: (ctx, cRef, _) {
                      final stocksAsync = cRef.watch(marketStocksProvider);
                      return stocksAsync.when(
                        loading: () => const SizedBox(height: 44),
                        error: (_, __) => const SizedBox.shrink(),
                        data: (stocks) => _buildLiveTickerRow(stocks),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 20),

                // Featured Raise Card (with inner Lime-Volt progress band matching screenshot)
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      myCampaign != null ? 'Active Raise' : 'Capital Overview',
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: titleCol,
                      ),
                    ),
                    GestureDetector(
                      onTap: () {
                        if (myCampaign != null) {
                          Navigator.push(
                            context,
                            MaterialPageRoute(builder: (_) => CampaignDetailView(campaign: myCampaign!)),
                          );
                        }
                      },
                      child: Text(
                        myCampaign != null ? 'Details' : 'Overview',
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          color: bodyCol,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),

                _buildFeaturedCapitalCard(
                  myCampaign: myCampaign,
                  stats: stats,
                  raised: raised,
                  goal: goal,
                  progress: progress,
                  campaignsCount: campaigns.length,
                ),
                const SizedBox(height: 18),

                // Top Stocks & Crypto (dynamic scroll-triggered loading)
                LazyViewportLoader(
                  placeholderHeight: 160,
                  builder: (ctx) => Consumer(
                    builder: (ctx, cRef, _) {
                      final stocksAsync = cRef.watch(marketStocksProvider);
                      return stocksAsync.when(
                        loading: () => Center(child: Padding(padding: const EdgeInsets.all(24), child: CircularProgressIndicator(color: AppTheme.accent(ctx)))),
                        error: (_, __) => const SizedBox.shrink(),
                        data: (stocks) => MediaQuery.of(ctx).size.width >= 560
                            ? Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Expanded(child: _buildTopStocksCard(stocks)),
                                  const SizedBox(width: 12),
                                  Expanded(child: _buildCryptosCard(stocks)),
                                ],
                              )
                            : Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  _buildTopStocksCard(stocks),
                                  const SizedBox(height: 14),
                                  _buildCryptosCard(stocks),
                                ],
                              ),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 14),

                // Latest News (loads only when scrolled into view)
                LazyViewportLoader(
                  placeholderHeight: 150,
                  builder: (ctx) => Consumer(
                    builder: (ctx, cRef, _) {
                      final newsAsync = cRef.watch(marketNewsProvider);
                      return newsAsync.when(
                        loading: () => Center(child: Padding(padding: const EdgeInsets.all(16), child: CircularProgressIndicator(color: AppTheme.mutedColor(ctx)))),
                        error: (_, __) => const SizedBox.shrink(),
                        data: (newsList) => _buildNewsCard(newsList),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 14),

                // Tasks (loads only when scrolled into view)
                LazyViewportLoader(
                  placeholderHeight: 140,
                  builder: (ctx) => Consumer(
                    builder: (ctx, cRef, _) {
                      final schedules = cRef.watch(scheduleProvider);
                      return _buildTasksCard(schedules);
                    },
                  ),
                ),
                const SizedBox(height: 14),

                // Recommended Connections (loads only when scrolled into view)
                LazyViewportLoader(
                  placeholderHeight: 140,
                  builder: (ctx) => _buildMatchesCard(),
                ),
                const SizedBox(height: 14),

                // Quick Notes
                _buildScratchPadCard(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _metricPill({
    required IconData icon,
    required String topLabel,
    required String mainLabel,
  }) {
    final cardCol = AppTheme.card(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final mutedCol = AppTheme.mutedColor(context);
    return Container(
      margin: const EdgeInsets.only(right: 10),
      padding: const EdgeInsets.fromLTRB(6, 6, 16, 6),
      decoration: BoxDecoration(
        color: cardCol,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: borderCol),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: const BoxDecoration(
              color: AppTheme.limeVolt,
              shape: BoxShape.circle,
            ),
            child: Icon(icon, color: AppTheme.onLime, size: 18),
          ),
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                topLabel,
                style: GoogleFonts.plusJakartaSans(fontSize: 10.5, color: mutedCol, fontWeight: FontWeight.w500),
              ),
              Text(
                mainLabel,
                style: GoogleFonts.plusJakartaSans(fontSize: 13.5, fontWeight: FontWeight.w700, color: titleCol),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildFeaturedCapitalCard({
    required Map<String, dynamic>? myCampaign,
    required Map<String, dynamic> stats,
    required double raised,
    required double goal,
    required double progress,
    required int campaignsCount,
  }) {
    final cardCol = AppTheme.card(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final mutedCol = AppTheme.mutedColor(context);

    final hasCampaign = myCampaign != null;
    final subLabel = hasCampaign ? 'Your Active Raise Round' : 'Ecosystem Capital Pool';
    final mainTitle = hasCampaign ? (myCampaign['title']?.toString() ?? 'Seed Round') : 'FounderHQ Capital';
    final leftHead = hasCampaign ? 'Raised' : 'Settled';
    final leftVal = hasCampaign ? _fmtInr(raised) : _fmtInr(stats['capital_raised']);
    final midVal = hasCampaign ? '${(progress * 100).toStringAsFixed(0)}%' : '$campaignsCount rounds';
    final rightHead = hasCampaign ? 'Goal' : 'In Escrow';
    final rightVal = hasCampaign ? _fmtInr(goal) : _fmtInr(stats['escrow_balance']);

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: cardCol,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: borderCol),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      subLabel,
                      style: GoogleFonts.plusJakartaSans(fontSize: 12, color: mutedCol, fontWeight: FontWeight.w500),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      mainTitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.plusJakartaSans(fontSize: 20, fontWeight: FontWeight.w700, color: titleCol),
                    ),
                  ],
                ),
              ),
              GestureDetector(
                onTap: () => _showAddTaskSheet(context),
                child: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(color: surfaceCol, shape: BoxShape.circle, border: Border.all(color: borderCol)),
                  child: Icon(Icons.add_task_rounded, size: 18, color: titleCol),
                ),
              ),
              const SizedBox(width: 8),
              GestureDetector(
                onTap: () {
                  if (hasCampaign) {
                    Navigator.push(context, MaterialPageRoute(builder: (_) => CampaignDetailView(campaign: myCampaign)));
                  }
                },
                child: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(color: surfaceCol, shape: BoxShape.circle, border: Border.all(color: borderCol)),
                  child: Icon(Icons.account_balance_outlined, size: 18, color: titleCol),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),

          // Signature Lime-Volt Inner Progress Band
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            decoration: BoxDecoration(
              color: AppTheme.limeVolt,
              borderRadius: BorderRadius.circular(18),
            ),
            child: Row(
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      leftHead,
                      style: GoogleFonts.plusJakartaSans(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppTheme.onLime),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      leftVal,
                      style: GoogleFonts.plusJakartaSans(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.onLime.withValues(alpha: 0.72)),
                    ),
                  ],
                ),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    child: Column(
                      children: [
                        Text(
                          midVal,
                          style: GoogleFonts.plusJakartaSans(fontSize: 11, fontWeight: FontWeight.w700, color: AppTheme.onLime),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            Expanded(
                              child: Container(
                                height: 1.5,
                                color: AppTheme.onLime.withValues(alpha: 0.45),
                              ),
                            ),
                            const Icon(Icons.arrow_forward_rounded, size: 14, color: AppTheme.onLime),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      rightHead,
                      style: GoogleFonts.plusJakartaSans(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppTheme.onLime),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      rightVal,
                      style: GoogleFonts.plusJakartaSans(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.onLime.withValues(alpha: 0.72)),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Divider(color: borderCol, height: 1),
          const SizedBox(height: 12),

          Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(color: surfaceCol, shape: BoxShape.circle),
                child: Icon(Icons.smart_toy_rounded, color: AppTheme.accent(context), size: 18),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'FounderHQ Copilot',
                      style: GoogleFonts.plusJakartaSans(fontSize: 13.5, fontWeight: FontWeight.w700, color: titleCol),
                    ),
                    Text(
                      'Streaming AI Workspace',
                      style: GoogleFonts.plusJakartaSans(fontSize: 11, color: mutedCol),
                    ),
                  ],
                ),
              ),
              GestureDetector(
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AgentChatView())),
                child: Container(
                  width: 36,
                  height: 36,
                  decoration: const BoxDecoration(color: AppTheme.limeVolt, shape: BoxShape.circle),
                  child: const Icon(Icons.chat_bubble_rounded, color: AppTheme.onLime, size: 16),
                ),
              ),
              if (hasCampaign) ...[
                const SizedBox(width: 8),
                GestureDetector(
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => CampaignDetailView(campaign: myCampaign))),
                  child: Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(color: surfaceCol, shape: BoxShape.circle),
                    child: Icon(Icons.arrow_outward_rounded, color: titleCol, size: 17),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildLiveTickerRow(List<dynamic> stocks) {
    final gold = stocks.firstWhere((s) => s['ticker'] == 'XAU', orElse: () => null);
    final btc = stocks.firstWhere((s) => s['ticker'] == 'BINANCE:BTCUSDT', orElse: () => null);
    final spy = stocks.firstWhere((s) => s['ticker'] == 'SPY', orElse: () => null);

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      physics: const BouncingScrollPhysics(),
      child: Row(
        children: [
          if (gold != null) _tickerChip('Gold', gold),
          if (btc != null) _tickerChip('BTC', btc),
          if (spy != null) _tickerChip('S&P 500', spy),
        ],
      ),
    );
  }

  Widget _tickerChip(String name, Map<String, dynamic> stock) {
    final double pct = (stock['change_pct'] ?? 0.0).toDouble();
    final isUp = pct >= 0;
    return GestureDetector(
      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => StockDetailView(stock: stock))),
      child: Container(
        margin: const EdgeInsets.only(right: 8),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        decoration: BoxDecoration(
          color: AppTheme.card(context),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: AppTheme.border(context)),
        ),
        child: Row(
          children: [
            Text(name, style: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w700, fontSize: 12, color: AppTheme.titleColor(context))),
            const SizedBox(width: 6),
            Text('\$${stock['price']}', style: GoogleFonts.plusJakartaSans(fontSize: 11.5, fontWeight: FontWeight.w600, color: AppTheme.bodyColor(context))),
            const SizedBox(width: 6),
            Text(
              '${isUp ? '+' : ''}${pct.toStringAsFixed(1)}%',
              style: GoogleFonts.plusJakartaSans(color: isUp ? AppTheme.emerald : AppTheme.roseRed, fontWeight: FontWeight.w700, fontSize: 11),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTopStocksCard(List<dynamic> stocks) {
    const stockTickers = {'AAPL', 'TSLA', 'SPY', 'ZOMATO', 'SWIGGY'};
    final topStocks = stocks.where((s) => stockTickers.contains(s['ticker'])).take(4).toList();
    return _cardShell(
      title: 'Top Equities',
      icon: Icons.trending_up_rounded,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: topStocks.map((s) => _stockRow(s, cleanCrypto: false)).toList(),
      ),
    );
  }

  Widget _buildCryptosCard(List<dynamic> stocks) {
    final cryptos = stocks
        .where((s) => s['ticker'].toString().contains('BTC') || s['ticker'].toString().contains('ETH') || s['ticker'].toString().contains('BINANCE'))
        .take(4)
        .toList();
    return _cardShell(
      title: 'Digital Assets',
      icon: Icons.currency_bitcoin_rounded,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: cryptos.map((s) => _stockRow(s, cleanCrypto: true)).toList(),
      ),
    );
  }

  Widget _stockRow(dynamic item, {required bool cleanCrypto}) {
    final s = item as Map<String, dynamic>;
    final String rawTicker = (s['ticker'] ?? '').toString();
    final String label = cleanCrypto ? rawTicker.replaceAll('BINANCE:', '').replaceAll('USDT', '') : rawTicker;
    final double price = (s['price'] ?? 0).toDouble();
    final double pct = (s['change_pct'] ?? 0).toDouble();
    final isUp = pct >= 0;

    return GestureDetector(
      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => StockDetailView(stock: s))),
      behavior: HitTestBehavior.opaque,
      child: Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: GoogleFonts.jetBrainsMono(fontWeight: FontWeight.w700, fontSize: 11, color: AppTheme.titleColor(context))),
                  Text(s['name']?.toString() ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: GoogleFonts.inter(fontSize: 9, color: AppTheme.mutedColor(context))),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text('\$${price.toStringAsFixed(1)}', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w600, color: AppTheme.titleColor(context))),
                Text('${isUp ? '+' : ''}${pct.toStringAsFixed(1)}%', style: GoogleFonts.jetBrainsMono(fontSize: 9, color: isUp ? AppTheme.emerald : AppTheme.roseRed)),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNewsCard(List<dynamic> news) {
    final displayNews = news.take(3).toList();
    final cardCol = AppTheme.card(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final mutedCol = AppTheme.mutedColor(context);
    final accentCol = AppTheme.accent(context);
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(color: cardCol, borderRadius: BorderRadius.circular(24), border: Border.all(color: borderCol)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  'Market Intelligence',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.plusJakartaSans(fontSize: 15, fontWeight: FontWeight.w700, color: titleCol),
                ),
              ),
              const SizedBox(width: 8),
              GestureDetector(
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NewsView())),
                child: Text('See All', style: GoogleFonts.plusJakartaSans(fontSize: 12, fontWeight: FontWeight.w600, color: bodyCol)),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (displayNews.isEmpty)
            Text('No market updates available.', style: GoogleFonts.plusJakartaSans(color: mutedCol, fontSize: 12.5))
          else
            ...displayNews.map((item) => GestureDetector(
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => NewsDetailView(newsItem: item, heroTag: 'home_news_${item['title']}')),
                  ),
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: surfaceCol, borderRadius: BorderRadius.circular(16), border: Border.all(color: borderCol)),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(item['title']?.toString() ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 12, color: titleCol)),
                              const SizedBox(height: 3),
                              Text(item['source']?.toString() ?? 'Market', style: GoogleFonts.jetBrainsMono(color: accentCol, fontSize: 9)),
                            ],
                          ),
                        ),
                        Icon(Icons.chevron_right, size: 16, color: mutedCol),
                      ],
                    ),
                  ),
                )),
        ],
      ),
    );
  }

  Widget _buildTasksCard(List<Schedule> schedules) {
    final completed = schedules.where((t) => t.isCompleted).length;
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final mutedCol = AppTheme.mutedColor(context);
    final accentCol = AppTheme.accent(context);
    return _cardShell(
      title: 'TASKS ($completed/${schedules.length})',
      icon: Icons.checklist,
      trailing: GestureDetector(
        onTap: () => _showAddTaskSheet(context),
        child: Icon(Icons.add_circle_outline, size: 18, color: accentCol),
      ),
      child: schedules.isEmpty
          ? Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Center(child: Text('All tasks complete', style: GoogleFonts.inter(color: mutedCol, fontSize: 12))),
            )
          : Column(
              mainAxisSize: MainAxisSize.min,
              children: schedules.take(5).map((t) {
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(
                    children: [
                      GestureDetector(
                        onTap: () => ref.read(scheduleProvider.notifier).toggleComplete(t.id),
                        child: Icon(t.isCompleted ? Icons.check_circle : Icons.circle_outlined, size: 16, color: t.isCompleted ? AppTheme.emerald : bodyCol),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          t.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: GoogleFonts.inter(
                            fontSize: 12,
                            color: t.isCompleted ? mutedCol : titleCol,
                            decoration: t.isCompleted ? TextDecoration.lineThrough : null,
                          ),
                        ),
                      ),
                      GestureDetector(
                        onTap: () => ref.read(scheduleProvider.notifier).removeSchedule(t.id),
                        child: Icon(Icons.close, size: 14, color: mutedCol),
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),
    );
  }

  Widget _buildMatchesCard() {
    final matchesAsync = ref.watch(recommendedMatchesProvider);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final mutedCol = AppTheme.mutedColor(context);
    final accentCol = AppTheme.accent(context);
    final accentSoftCol = AppTheme.accentSoft(context);
    return _cardShell(
      title: 'RECOMMENDED CONNECTIONS',
      icon: Icons.people_outline,
      trailing: GestureDetector(
        onTap: () => ref.invalidate(recommendedMatchesProvider),
        child: Icon(Icons.refresh, size: 16, color: bodyCol),
      ),
      child: matchesAsync.when(
        loading: () => Center(child: Padding(padding: const EdgeInsets.all(12), child: CircularProgressIndicator(color: accentCol))),
        error: (_, __) => Center(child: Text('Unable to load matches', style: GoogleFonts.inter(color: mutedCol, fontSize: 11))),
        data: (matches) => matches.isEmpty
            ? Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Center(child: Text('No matches yet', style: GoogleFonts.inter(color: mutedCol, fontSize: 11))),
              )
            : Column(
                mainAxisSize: MainAxisSize.min,
                children: matches.take(4).map((m) {
                  final mName = (m['name'] ?? 'Member').toString();
                  final mRole = (m['role'] ?? 'founder').toString().toUpperCase();
                  final mId = (m['id'] ?? '').toString();
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Row(
                      children: [
                        CircleAvatar(
                          radius: 13,
                          backgroundColor: accentSoftCol,
                          child: Text(mName.isNotEmpty ? mName[0].toUpperCase() : '?', style: GoogleFonts.outfit(color: accentCol, fontSize: 11, fontWeight: FontWeight.bold)),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(mName, maxLines: 1, overflow: TextOverflow.ellipsis, style: GoogleFonts.inter(color: titleCol, fontSize: 12, fontWeight: FontWeight.w600)),
                              Text(mRole, style: GoogleFonts.jetBrainsMono(color: mutedCol, fontSize: 9)),
                            ],
                          ),
                        ),
                        TextButton(
                          onPressed: () async {
                            try {
                              final client = ref.read(huddleClientProvider);
                              final res = await client.dio.post('/messages/conversations', data: {'participantId': mId});
                              if (!mounted) return;
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => ChatView(receiverName: mName, receiverId: mId, conversationId: res.data['_id']),
                                ),
                              );
                            } catch (_) {}
                          },
                          style: TextButton.styleFrom(
                            backgroundColor: accentSoftCol,
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            minimumSize: Size.zero,
                          ),
                          child: Text('CHAT', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: accentCol)),
                        ),
                      ],
                    ),
                  );
                }).toList(),
              ),
      ),
    );
  }

  Widget _buildScratchPadCard() {
    return _cardShell(
      title: 'QUICK NOTES',
      icon: Icons.edit_note_outlined,
      child: TextField(
        controller: _scratchPadController,
        onChanged: _saveScratchPad,
        minLines: 3,
        maxLines: 6,
        keyboardType: TextInputType.multiline,
        style: GoogleFonts.inter(color: AppTheme.titleColor(context), fontSize: 12.5, height: 1.45),
        decoration: InputDecoration(
          hintText: 'Jot down meeting notes or pitch reminders...',
          hintStyle: GoogleFonts.inter(color: AppTheme.mutedColor(context), fontSize: 12),
          border: InputBorder.none,
          isDense: true,
        ),
      ),
    );
  }

  Widget _cardShell({required String title, required IconData icon, Widget? trailing, required Widget child}) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppTheme.card(context),
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: AppTheme.border(context)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 30,
                height: 30,
                decoration: BoxDecoration(
                  color: AppTheme.surface(context),
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, size: 15, color: AppTheme.accent(context)),
              ),
              const SizedBox(width: 10),
              Expanded(child: Text(title, style: GoogleFonts.plusJakartaSans(fontSize: 15, fontWeight: FontWeight.w700, color: AppTheme.titleColor(context)))),
              if (trailing != null) trailing,
            ],
          ),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }
}

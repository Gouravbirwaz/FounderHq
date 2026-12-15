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
import '../../core/models/schedule.dart';
import '../../core/huddle_client.dart';
import '../../shared/lazy_viewport_loader.dart';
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
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.darkCard,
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
            Text('Add Task', style: GoogleFonts.outfit(fontSize: 19, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
            const SizedBox(height: 16),
            TextField(
              controller: _taskTitleController,
              style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13),
              decoration: InputDecoration(
                labelText: 'Task Title',
                labelStyle: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
                filled: true,
                fillColor: AppTheme.darkSurface,
                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: AppTheme.darkBorder)),
                focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: AppTheme.gold)),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _taskTimeController,
              style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13),
              decoration: InputDecoration(
                labelText: 'Due Time (e.g. 5:00 PM)',
                labelStyle: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
                filled: true,
                fillColor: AppTheme.darkSurface,
                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: AppTheme.darkBorder)),
                focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: AppTheme.gold)),
              ),
            ),
            const SizedBox(height: 18),
            ElevatedButton(
              onPressed: () {
                _submitTask();
                Navigator.pop(context);
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.gold,
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              child: Text('SAVE TASK', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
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

    return Scaffold(
      backgroundColor: AppTheme.bg(context),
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
          color: AppTheme.accent(context),
          backgroundColor: AppTheme.card(context),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
            padding: const EdgeInsets.fromLTRB(18, 12, 18, 32),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Greeting Header
                Row(
                  children: [
                    if (isMobile) const SizedBox(width: 44),
                    Expanded(
                      child: Text(
                        'Welcome, $name',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GoogleFonts.outfit(
                          fontSize: 22,
                          fontWeight: FontWeight.w700,
                          color: AppTheme.titleColor(context),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),

                // Live Market Ticker Strip (only subscribes when visible in viewport)
                LazyViewportLoader(
                  placeholderHeight: 42,
                  builder: (ctx) => Consumer(
                    builder: (ctx, cRef, _) {
                      final stocksAsync = cRef.watch(marketStocksProvider);
                      return stocksAsync.when(
                        loading: () => const SizedBox(height: 40),
                        error: (_, __) => const SizedBox.shrink(),
                        data: (stocks) => _buildLiveTickerRow(stocks),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 14),

                // KPI Row (Real Campaign or Ecosystem Metrics)
                Row(
                  children: myCampaign != null
                      ? [
                          Expanded(child: _kpiBox('REPORTED MRR', _fmtInr(mrr), 'ARR ${_fmtInr(mrr * 12)}', AppTheme.emerald)),
                          const SizedBox(width: 10),
                          Expanded(child: _kpiBox('RUNWAY', '${runwayMo.toStringAsFixed(1)} mo', 'Reported MIS', AppTheme.textPrimary)),
                          const SizedBox(width: 10),
                          Expanded(child: _kpiBox('ESCROW RAISED', _fmtInr(raised), '${(progress * 100).toStringAsFixed(0)}% of goal', AppTheme.gold)),
                        ]
                      : [
                          Expanded(child: _kpiBox('SETTLED', _fmtInr(stats['capital_raised']), 'Ecosystem', AppTheme.emerald)),
                          const SizedBox(width: 10),
                          Expanded(child: _kpiBox('IN ESCROW', _fmtInr(stats['escrow_balance']), 'Protected', AppTheme.gold)),
                          const SizedBox(width: 10),
                          Expanded(child: _kpiBox('ROUNDS', '${stats['active_rounds_count'] ?? campaigns.length}', 'Active', AppTheme.textPrimary)),
                        ],
                ),

                const SizedBox(height: 14),

                // Active Round Quick Card
                if (myCampaign != null) ...[
                  const SizedBox(height: 14),
                  GestureDetector(
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => CampaignDetailView(campaign: myCampaign!)),
                      );
                    },
                    child: Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: AppTheme.darkCard,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: AppTheme.gold.withOpacity(0.35)),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.account_balance_outlined, color: AppTheme.gold, size: 20),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('YOUR ACTIVE RAISE ROUND', style: GoogleFonts.jetBrainsMono(fontSize: 8.5, color: AppTheme.gold)),
                                const SizedBox(height: 2),
                                Text(myCampaign['title']?.toString() ?? 'Round', maxLines: 1, overflow: TextOverflow.ellipsis, style: GoogleFonts.outfit(fontSize: 14, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                              ],
                            ),
                          ),
                          Icon(Icons.chevron_right, color: AppTheme.gold, size: 18),
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 14),

                // Top Stocks & Crypto (dynamic scroll-triggered loading)
                LazyViewportLoader(
                  placeholderHeight: 160,
                  builder: (ctx) => Consumer(
                    builder: (ctx, cRef, _) {
                      final stocksAsync = cRef.watch(marketStocksProvider);
                      return stocksAsync.when(
                        loading: () => Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator(color: AppTheme.gold))),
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
                                  const SizedBox(height: 12),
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
                        loading: () => Center(child: Padding(padding: EdgeInsets.all(16), child: CircularProgressIndicator(color: AppTheme.textTertiary))),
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

  Widget _kpiBox(String label, String value, String sub, Color color) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppTheme.card(context),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppTheme.border(context)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: GoogleFonts.jetBrainsMono(fontSize: 8, color: AppTheme.mutedColor(context), fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: GoogleFonts.jetBrainsMono(fontSize: 14, fontWeight: FontWeight.w700, color: color)),
          const SizedBox(height: 3),
          Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: GoogleFonts.inter(fontSize: 9.5, color: AppTheme.bodyColor(context))),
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
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: AppTheme.darkCard,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Row(
          children: [
            Text(name, style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 11, color: AppTheme.textPrimary)),
            const SizedBox(width: 6),
            Text('\$${stock['price']}', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, color: AppTheme.textSecondary)),
            const SizedBox(width: 6),
            Text(
              '${isUp ? '+' : ''}${pct.toStringAsFixed(1)}%',
              style: GoogleFonts.jetBrainsMono(color: isUp ? AppTheme.emerald : AppTheme.roseRed, fontWeight: FontWeight.bold, fontSize: 9.5),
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
      title: 'TOP EQUITIES',
      icon: Icons.trending_up,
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
      title: 'DIGITAL ASSETS',
      icon: Icons.currency_bitcoin,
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
                  Text(label, style: GoogleFonts.jetBrainsMono(fontWeight: FontWeight.w700, fontSize: 11, color: AppTheme.textPrimary)),
                  Text(s['name']?.toString() ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: GoogleFonts.inter(fontSize: 9, color: AppTheme.textTertiary)),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text('\$${price.toStringAsFixed(1)}', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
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
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: AppTheme.darkCard, borderRadius: BorderRadius.circular(16), border: Border.all(color: AppTheme.darkBorder)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  'MARKET INTELLIGENCE',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: AppTheme.textSecondary),
                ),
              ),
              const SizedBox(width: 8),
              GestureDetector(
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NewsView())),
                child: Text('VIEW FEED ›', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: AppTheme.gold)),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (displayNews.isEmpty)
            Text('No market updates available.', style: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12))
          else
            ...displayNews.map((item) => GestureDetector(
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => NewsDetailView(newsItem: item, heroTag: 'home_news_${item['title']}')),
                  ),
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(color: AppTheme.darkSurface, borderRadius: BorderRadius.circular(12), border: Border.all(color: AppTheme.darkBorder)),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(item['title']?.toString() ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 12, color: AppTheme.textPrimary)),
                              const SizedBox(height: 3),
                              Text(item['source']?.toString() ?? 'Market', style: GoogleFonts.jetBrainsMono(color: AppTheme.gold, fontSize: 9)),
                            ],
                          ),
                        ),
                        Icon(Icons.chevron_right, size: 16, color: AppTheme.textTertiary),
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
    return _cardShell(
      title: 'TASKS ($completed/${schedules.length})',
      icon: Icons.checklist,
      trailing: GestureDetector(
        onTap: () => _showAddTaskSheet(context),
        child: Icon(Icons.add_circle_outline, size: 18, color: AppTheme.gold),
      ),
      child: schedules.isEmpty
          ? Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Center(child: Text('All tasks complete', style: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12))),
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
                        child: Icon(t.isCompleted ? Icons.check_circle : Icons.circle_outlined, size: 16, color: t.isCompleted ? AppTheme.emerald : AppTheme.textSecondary),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          t.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: GoogleFonts.inter(
                            fontSize: 12,
                            color: t.isCompleted ? AppTheme.textTertiary : AppTheme.textPrimary,
                            decoration: t.isCompleted ? TextDecoration.lineThrough : null,
                          ),
                        ),
                      ),
                      GestureDetector(
                        onTap: () => ref.read(scheduleProvider.notifier).removeSchedule(t.id),
                        child: Icon(Icons.close, size: 14, color: AppTheme.textTertiary),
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
    return _cardShell(
      title: 'RECOMMENDED CONNECTIONS',
      icon: Icons.people_outline,
      trailing: GestureDetector(
        onTap: () => ref.invalidate(recommendedMatchesProvider),
        child: Icon(Icons.refresh, size: 16, color: AppTheme.textSecondary),
      ),
      child: matchesAsync.when(
        loading: () => Center(child: Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator(color: AppTheme.gold))),
        error: (_, __) => Center(child: Text('Unable to load matches', style: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 11))),
        data: (matches) => matches.isEmpty
            ? Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Center(child: Text('No matches yet', style: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 11))),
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
                          backgroundColor: AppTheme.goldSoft,
                          child: Text(mName.isNotEmpty ? mName[0].toUpperCase() : '?', style: GoogleFonts.outfit(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold)),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(mName, maxLines: 1, overflow: TextOverflow.ellipsis, style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 12, fontWeight: FontWeight.w600)),
                              Text(mRole, style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 9)),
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
                            backgroundColor: AppTheme.goldSoft,
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            minimumSize: Size.zero,
                          ),
                          child: Text('CHAT', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: Colors.white)),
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
        style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 12.5, height: 1.45),
        decoration: InputDecoration(
          hintText: 'Jot down meeting notes or pitch reminders...',
          hintStyle: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12),
          border: InputBorder.none,
          isDense: true,
        ),
      ),
    );
  }

  Widget _cardShell({required String title, required IconData icon, Widget? trailing, required Widget child}) {
    return Container(
      padding: const EdgeInsets.all(15),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(icon, size: 14, color: AppTheme.textPrimary),
              const SizedBox(width: 7),
              Expanded(child: Text(title, style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: AppTheme.textSecondary))),
              if (trailing != null) trailing,
            ],
          ),
          const SizedBox(height: 10),
          child,
        ],
      ),
    );
  }
}

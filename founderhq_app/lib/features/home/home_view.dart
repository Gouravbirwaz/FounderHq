import 'dart:math';
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/campaign_provider.dart';
import '../../core/providers/market_provider.dart';
import '../../core/providers/poc_provider.dart';
import '../../core/providers/schedule_provider.dart';
import '../../core/models/schedule.dart';
import '../news/news_detail_view.dart';
import '../news/news_view.dart';
import '../terminal/stock_detail_view.dart';
import '../vault/campaign_detail_view.dart';
import '../../shared/glass_card.dart';
import '../../shared/bento_card.dart';
import '../../core/huddle_client.dart';
import '../community/direct_message_view.dart';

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
      final finalTime = time.isEmpty ? "Today" : time;
      ref.read(scheduleProvider.notifier).addSchedule(title, finalTime);
      _taskTitleController.clear();
      _taskTimeController.clear();
    }
  }

  void _showAddTaskSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF0C0C0E),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) {
        return Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.of(context).viewInsets.bottom,
            left: 24,
            right: 24,
            top: 24,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Create New Task',
                style: GoogleFonts.outfit(
                  fontSize: 20,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                ),
              ),
              const SizedBox(height: 20),
              TextField(
                controller: _taskTitleController,
                style: const TextStyle(color: Colors.white),
                decoration: InputDecoration(
                  labelText: 'Task Title',
                  labelStyle: const TextStyle(color: Color(0xFFA1A1AA)),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: Colors.white24),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: Colors.white),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _taskTimeController,
                style: const TextStyle(color: Colors.white),
                decoration: InputDecoration(
                  labelText: 'Due Time (e.g. 5:00 PM)',
                  labelStyle: const TextStyle(color: Color(0xFFA1A1AA)),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: Colors.white24),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: Colors.white),
                  ),
                ),
              ),
              const SizedBox(height: 24),
              ElevatedButton(
                onPressed: () {
                  _submitTask();
                  Navigator.pop(context);
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: Colors.black,
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                child: const Text('Add Task', style: TextStyle(fontWeight: FontWeight.bold)),
              ),
              const SizedBox(height: 24),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final user = authState.user;
    final name = user?['name'] ?? 'Founder';
    final userId = user?['id']?.toString();

    // Watch all data providers
    final newsAsync = ref.watch(marketNewsProvider);
    final stocksAsync = ref.watch(marketStocksProvider);
    final campaignsAsync = ref.watch(campaignsListProvider);
    final pocsAsync = ref.watch(pocListProvider);
    final schedules = ref.watch(scheduleProvider);

    // Synchronous data access to compile top-level KPIs
    final List<dynamic> campaigns = campaignsAsync.value ?? [];
    final List<dynamic> pocs = pocsAsync.value ?? [];

    // Find current user's campaign & POC
    Map<String, dynamic>? myCampaign;
    for (final c in campaigns) {
      if (c is Map && c['owner_id']?.toString() == userId) {
        myCampaign = Map<String, dynamic>.from(c);
        break;
      }
    }
    Map<String, dynamic>? myPoc;
    for (final p in pocs) {
      if (p is Map && p['author_id']?.toString() == userId) {
        myPoc = Map<String, dynamic>.from(p);
        break;
      }
    }

    // Dynamic calculations for KPIs
    double raised = 0.0;
    double goal = 0.0;
    double progress = 0.0;
    String stripeMRRStr = "₹0.0";
    String stripeMRRSub = "No Integrations";
    String runwayStr = "N/A";
    String runwaySub = "Create Campaign";

    if (myCampaign != null) {
      raised = (myCampaign['amount_raised'] ?? 0.0).toDouble();
      goal = (myCampaign['funding_goal'] ?? 0.0).toDouble();
      progress = goal > 0 ? raised / goal : 0.0;
      if (progress > 1.0) progress = 1.0;

      final tractionMetrics = myCampaign['traction_metrics'] as Map<String, dynamic>? ?? {};
      final stripe = tractionMetrics['stripe'] as Map<String, dynamic>? ?? {};
      if (stripe['connected'] == true) {
        final mrr = (stripe['mrr'] ?? 0.0).toDouble();
        if (mrr >= 100000) {
          stripeMRRStr = "₹${(mrr / 100000).toStringAsFixed(1)} L";
        } else {
          stripeMRRStr = "₹${mrr.toStringAsFixed(0)}";
        }
        final customers = stripe['customers'] ?? 0;
        stripeMRRSub = "$customers Customers";
      } else {
        stripeMRRStr = "₹0.0";
        stripeMRRSub = "Disconnected";
      }

      if (raised > 0) {
        final double burnRate = goal / 20.0 > 0 ? goal / 20.0 : 500000.0;
        final double months = raised / burnRate;
        runwayStr = "${months.toStringAsFixed(1)} Mo";
        runwaySub = "Burn: ₹${(burnRate / 100000).toStringAsFixed(0)} L/mo";
      } else {
        runwayStr = "0 Mo";
        runwaySub = "No Capital";
      }
    }

    String raisedStr = "₹0.0";
    if (raised >= 10000000) {
      raisedStr = "₹${(raised / 10000000).toStringAsFixed(1)} Cr";
    } else if (raised >= 100000) {
      raisedStr = "₹${(raised / 100000).toStringAsFixed(0)} L";
    } else {
      raisedStr = "₹${raised.toStringAsFixed(0)}";
    }

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Container(
        color: Colors.black,
        child: SafeArea(
          child: RefreshIndicator(
            onRefresh: () async {
              ref.invalidate(marketNewsProvider);
              ref.invalidate(marketStocksProvider);
              ref.invalidate(campaignsListProvider);
              ref.invalidate(pocListProvider);
              ref.invalidate(scheduleProvider);
              await Future.delayed(const Duration(seconds: 1));
            },
            color: Colors.white,
            backgroundColor: const Color(0xFF0C0C0E),
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
              padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 16.0),
              child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // ── 1. GREETING HEADER ──
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    if (MediaQuery.of(context).size.width < 800)
                      const SizedBox(width: 48), // Spacing for global floating menu button
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Welcome, $name',
                            style: GoogleFonts.outfit(
                              fontSize: 26,
                              fontWeight: FontWeight.w900,
                              color: Colors.white,
                              letterSpacing: -1.0,
                            ),
                          ),
                          Text(
                            'FOUNDERHQ COMMAND CENTER',
                            style: GoogleFonts.inter(
                              fontSize: 9,
                              fontWeight: FontWeight.w900,
                              color: Colors.white.withOpacity(0.6),
                              letterSpacing: 1.2,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (MediaQuery.of(context).size.width >= 800)
                      CircleAvatar(
                        radius: 20,
                        backgroundColor: Colors.white.withOpacity(0.1),
                        child: const Icon(Icons.dashboard_customize, color: Colors.white, size: 20),
                      ),
                  ],
                ),
                const SizedBox(height: 20),

                // ── 2. REAL-TIME TICKER HEADER (BENTO CARD) ──
                stocksAsync.when(
                  loading: () => const SizedBox(height: 50, child: Center(child: CircularProgressIndicator(color: Colors.white))),
                  error: (e, s) => const SizedBox.shrink(),
                  data: (stocks) => _buildLiveTickerRow(stocks),
                ),
                const SizedBox(height: 16),

                // ── 3. FOUNDER KPI METRICS SECTION ──
                Row(
                  children: [
                    Expanded(
                      child: _buildBentoKPICard(
                        title: 'STRIPE MRR',
                        value: stripeMRRStr,
                        change: stripeMRRSub,
                        icon: Icons.trending_up,
                        trendUp: true,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _buildBentoKPICard(
                        title: 'RUNWAY',
                        value: runwayStr,
                        change: runwaySub,
                        icon: Icons.shield_outlined,
                        trendUp: true,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _buildBentoKPICard(
                        title: 'ROUND FUNDED',
                        value: raisedStr,
                        change: '${(progress * 100).toStringAsFixed(1)}% Raised',
                        icon: Icons.monetization_on_outlined,
                        trendUp: true,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),

                // ── 4. BENTO GRID SYSTEM ──
                stocksAsync.when(
                  loading: () => const Center(child: CircularProgressIndicator(color: Colors.white)),
                  error: (err, stack) => const Center(child: Text('Failed to load market feeds', style: TextStyle(color: Color(0xFFA1A1AA)))),
                  data: (stocks) {
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Row 1: Top Stocks & Cryptocurrencies
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            // Top Stocks desk
                            Expanded(
                              child: SizedBox(
                                height: 200,
                                child: _buildBentoTopStocksCell(stocks),
                              ),
                            ),
                            const SizedBox(width: 14),
                            // Cryptos desk
                            Expanded(
                              child: SizedBox(
                                height: 200,
                                child: _buildBentoCryptosCell(stocks),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),

                        // Row 2: Top 4 News Feed
                        newsAsync.when(
                          loading: () => const SizedBox(height: 180, child: Center(child: CircularProgressIndicator(color: Colors.white))),
                          error: (err, stack) => const SizedBox.shrink(),
                          data: (newsList) => _buildBentoNewsCell(newsList),
                        ),
                        const SizedBox(height: 14),

                        // Row 3: Tasks (Full Width - Stacking Up and Down)
                        SizedBox(
                          height: 240,
                          child: _buildBentoTasksCell(schedules),
                        ),
                        const SizedBox(height: 14),

                        // Recommended Leads
                        SizedBox(
                          height: 240,
                          child: _buildBentoMatchesCell(),
                        ),
                        const SizedBox(height: 14),

                        // Row 4: Scratchpad (Local Only Note Editor)
                        SizedBox(
                          height: 240,
                          child: _buildBentoScratchPadCell(),
                        ),
                      ],
                    );
                  },
                ),
              ],
            ),
          ),
        ),
      ),
      ),
    );
  }

  // Bento KPI Card
  Widget _buildBentoKPICard({
    required String title,
    required String value,
    required String change,
    required IconData icon,
    required bool trendUp,
  }) {
    return BentoCard(
      padding: 14,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.inter(
                    fontSize: 9,
                    fontWeight: FontWeight.w900,
                    color: const Color(0xFFA1A1AA),
                    letterSpacing: 1.0,
                  ),
                ),
              ),
              const SizedBox(width: 4),
              Icon(icon, size: 14, color: Colors.white60),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            value,
            style: GoogleFonts.outfit(
              fontSize: 16,
              fontWeight: FontWeight.w900,
              color: Colors.white,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            change,
            style: TextStyle(
              fontSize: 9,
              fontWeight: FontWeight.bold,
              color: trendUp ? AppTheme.successGreen : Colors.white60,
            ),
          ),
        ],
      ),
    );
  }

  // Live horizontal ticker
  Widget _buildLiveTickerRow(List<dynamic> stocks) {
    // Pick Gold, Bitcoin, S&P 500
    final gold = stocks.firstWhere((s) => s['ticker'] == 'XAU', orElse: () => null);
    final btc = stocks.firstWhere((s) => s['ticker'] == 'BINANCE:BTCUSDT', orElse: () => null);
    final spy = stocks.firstWhere((s) => s['ticker'] == 'SPY', orElse: () => null);

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      physics: const BouncingScrollPhysics(),
      child: Row(
        children: [
          if (gold != null) _buildTickerChip('Gold', '\$${gold['price']}', gold['change_pct'], Colors.white),
          if (btc != null) _buildTickerChip('Bitcoin', '\$${btc['price']}', btc['change_pct'], Colors.white),
          if (spy != null) _buildTickerChip('S&P 500', '\$${spy['price']}', spy['change_pct'], Colors.white),
        ],
      ),
    );
  }

  Widget _buildTickerChip(String name, String price, dynamic changePct, Color color) {
    final double pct = (changePct ?? 0.0).toDouble();
    final isUp = pct >= 0;

    return Container(
      margin: const EdgeInsets.only(right: 8),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: const Color(0xFF0C0C0E),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF1E1E22)),
      ),
      child: Row(
        children: [
          CircleAvatar(radius: 4, backgroundColor: color),
          const SizedBox(width: 8),
          Text(name, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 11, color: Colors.white)),
          const SizedBox(width: 6),
          Text(price, style: const TextStyle(fontSize: 10, fontFamily: 'monospace', color: Color(0xFFA1A1AA))),
          const SizedBox(width: 6),
          Text(
            '${isUp ? '+' : ''}${pct.toStringAsFixed(1)}%',
            style: TextStyle(color: isUp ? AppTheme.successGreen : Colors.redAccent, fontWeight: FontWeight.bold, fontSize: 9),
          ),
        ],
      ),
    );
  }

  // Bento Top Stocks Card
  Widget _buildBentoTopStocksCell(List<dynamic> stocks) {
    final stockTickers = {'AAPL', 'TSLA', 'SPY', 'ZOMATO', 'SWIGGY'};
    final topStocks = stocks.where((s) => stockTickers.contains(s['ticker'])).toList();

    return BentoCard(
      padding: 16,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: const [
              Icon(Icons.trending_up, size: 16, color: Colors.white),
              SizedBox(width: 8),
              Text('TOP STOCKS', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 9, color: Color(0xFFA1A1AA))),
            ],
          ),
          const SizedBox(height: 12),
          Expanded(
            child: ListView.builder(
              padding: EdgeInsets.zero,
              physics: const BouncingScrollPhysics(),
              itemCount: topStocks.length,
              itemBuilder: (context, index) {
                final stock = topStocks[index];
                final double price = (stock['price'] ?? 0.0).toDouble();
                final double pct = (stock['change_pct'] ?? 0.0).toDouble();
                final isUp = pct >= 0;

                return GestureDetector(
                  onTap: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => StockDetailView(stock: stock)),
                    );
                  },
                  behavior: HitTestBehavior.opaque,
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 12.0),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                stock['ticker'] ?? '',
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 11, color: Colors.white),
                              ),
                              Text(
                                stock['name'] ?? '',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 8, color: Color(0xFFA1A1AA)),
                              ),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              '\$${price.toStringAsFixed(1)}',
                              style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.white),
                            ),
                            Text(
                              '${isUp ? '+' : ''}${pct.toStringAsFixed(1)}%',
                              style: TextStyle(fontSize: 8, color: isUp ? AppTheme.successGreen : Colors.redAccent, fontWeight: FontWeight.bold),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  // Bento Cryptos Card
  Widget _buildBentoCryptosCell(List<dynamic> stocks) {
    final cryptos = stocks.where((s) => s['ticker'].toString().contains('BTC') || s['ticker'].toString().contains('ETH') || s['ticker'].toString().contains('BINANCE')).toList();
    
    if (cryptos.isEmpty) {
      final btcData = stocks.firstWhere((s) => s['ticker'] == 'BINANCE:BTCUSDT', orElse: () => null);
      if (btcData != null) cryptos.add(btcData);
    }

    return BentoCard(
      padding: 16,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: const [
              Icon(Icons.currency_bitcoin, size: 16, color: Colors.white),
              SizedBox(width: 8),
              Text('CRYPTOS', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 9, color: Color(0xFFA1A1AA))),
            ],
          ),
          const SizedBox(height: 12),
          Expanded(
            child: ListView.builder(
              padding: EdgeInsets.zero,
              physics: const BouncingScrollPhysics(),
              itemCount: cryptos.length,
              itemBuilder: (context, index) {
                final crypto = cryptos[index];
                final String rawTicker = crypto['ticker'] ?? '';
                final String cleanTicker = rawTicker.replaceAll('BINANCE:', '').replaceAll('USDT', '');
                final double price = (crypto['price'] ?? 0.0).toDouble();
                final double pct = (crypto['change_pct'] ?? 0.0).toDouble();
                final isUp = pct >= 0;

                return GestureDetector(
                  onTap: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => StockDetailView(stock: crypto)),
                    );
                  },
                  behavior: HitTestBehavior.opaque,
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 12.0),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                cleanTicker,
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 11, color: Colors.white),
                              ),
                              Text(
                                crypto['name'] ?? 'Crypto Asset',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 8, color: Color(0xFFA1A1AA)),
                              ),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              '\$${price.toStringAsFixed(1)}',
                              style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.white),
                            ),
                            Text(
                              '${isUp ? '+' : ''}${pct.toStringAsFixed(1)}%',
                              style: TextStyle(fontSize: 8, color: isUp ? AppTheme.successGreen : Colors.redAccent, fontWeight: FontWeight.bold),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  // Bento News Card
  Widget _buildBentoNewsCell(List<dynamic> news) {
    final displayNews = news.take(3).toList();

    return BentoCard(
      padding: 16,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: const [
                  Icon(Icons.newspaper, size: 16, color: Colors.white),
                  SizedBox(width: 8),
                  Text('LATEST NEWS (TOP 3)', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 9, color: Color(0xFFA1A1AA))),
                ],
              ),
              GestureDetector(
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const NewsView()),
                  );
                },
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: const [
                    Text(
                      'VIEW FEED',
                      style: TextStyle(
                        color: AppTheme.techBlue,
                        fontSize: 9,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 1.0,
                      ),
                    ),
                    Icon(Icons.chevron_right, size: 12, color: AppTheme.techBlue),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (displayNews.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 20.0),
              child: Text('No real-time market updates available.', style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 12)),
            )
          else
            ...displayNews.map((item) => GestureDetector(
                  onTap: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => NewsDetailView(newsItem: item, heroTag: 'home_news_${item['title']}')),
                    );
                  },
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFF000000),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: const Color(0xFF1E1E22)),
                    ),
                    child: Row(
                      children: [
                        SizedBox(
                          width: 44,
                          height: 44,
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(8),
                            child: Image.network(
                              item['image_url'] ?? 'https://images.unsplash.com/photo-1495020689067-958852a7765e?auto=format&fit=crop&q=80&w=800',
                              width: 44,
                              height: 44,
                              fit: BoxFit.cover,
                              errorBuilder: (context, error, stackTrace) => Container(
                                color: Colors.white.withOpacity(0.05),
                                child: const Icon(Icons.newspaper, color: Colors.white30, size: 20),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(item['title'] ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 11, color: Colors.white)),
                              const SizedBox(height: 2),
                              Row(
                                children: [
                                  Text(item['source'] ?? 'General', style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 9)),
                                  if (item['similarity_score'] != null) ...[
                                    const SizedBox(width: 6),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                                      decoration: BoxDecoration(
                                        color: (item['should_note'] == true)
                                            ? const Color(0xFFF5C563)
                                            : const Color(0xFF1E1E22),
                                        borderRadius: BorderRadius.circular(4),
                                        border: Border.all(
                                          color: (item['should_note'] == true)
                                              ? const Color(0xFFF5C563)
                                              : const Color(0xFF333338),
                                          width: 0.5,
                                        ),
                                      ),
                                      child: Text(
                                        '${(((item['similarity_score'] ?? 0.0) as num) * 100).toStringAsFixed(0)}% MATCH',
                                        style: TextStyle(
                                          color: (item['should_note'] == true)
                                              ? Colors.black
                                              : Colors.white70,
                                          fontSize: 7,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                )),
        ],
      ),
    );
  }

  // Bento Tasks Card
  Widget _buildBentoTasksCell(List<Schedule> schedules) {
    final completedCount = schedules.where((t) => t.isCompleted).length;
    final totalCount = schedules.length;
    final tasksStatus = totalCount > 0 ? "$completedCount/$totalCount done" : "0/0 done";

    return BentoCard(
      padding: 18,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: const [
                  Icon(Icons.checklist, size: 16, color: Colors.white),
                  SizedBox(width: 8),
                  Text('TASKS', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 9, color: Color(0xFFA1A1AA))),
                ],
              ),
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: Colors.white.withOpacity(0.08),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      tasksStatus,
                      style: const TextStyle(color: Colors.white, fontSize: 8, fontWeight: FontWeight.bold),
                    ),
                  ),
                  const SizedBox(width: 8),
                  GestureDetector(
                    onTap: () => _showAddTaskSheet(context),
                    behavior: HitTestBehavior.opaque,
                    child: const Icon(Icons.add_circle_outline, size: 16, color: Colors.white),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (schedules.isEmpty)
            const Expanded(
              child: Center(
                child: Text('All tasks done!', style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 11)),
              ),
            )
          else
            Expanded(
              child: Scrollbar(
                child: ListView.builder(
                  padding: EdgeInsets.zero,
                  itemCount: schedules.length,
                  itemBuilder: (context, index) {
                    final t = schedules[index];
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8.0),
                      child: Row(
                        children: [
                          GestureDetector(
                            onTap: () => ref.read(scheduleProvider.notifier).toggleComplete(t.id),
                            behavior: HitTestBehavior.opaque,
                            child: Icon(
                              t.isCompleted ? Icons.check_circle : Icons.circle_outlined,
                              size: 15,
                              color: t.isCompleted ? const Color(0xFF10B981) : const Color(0xFFA1A1AA),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: GestureDetector(
                              onTap: () => ref.read(scheduleProvider.notifier).toggleComplete(t.id),
                              behavior: HitTestBehavior.opaque,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    t.title,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                      decoration: t.isCompleted ? TextDecoration.lineThrough : null,
                                      color: t.isCompleted ? Colors.white60 : Colors.white,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    t.time ?? "Today",
                                    style: TextStyle(
                                      fontSize: 9,
                                      color: t.isCompleted ? Colors.white30 : Color(0xFFA1A1AA),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(width: 4),
                          GestureDetector(
                            onTap: () => ref.read(scheduleProvider.notifier).removeSchedule(t.id),
                            behavior: HitTestBehavior.opaque,
                            child: const Icon(Icons.delete_outline, size: 14, color: Colors.redAccent),
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ),
            ),
        ],
      ),
    );
  }

  // Bento ScratchPad Card
  Widget _buildBentoScratchPadCell() {
    return BentoCard(
      padding: 16,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: const [
                  Icon(Icons.edit_note_outlined, size: 18, color: Colors.white),
                  SizedBox(width: 8),
                  Text(
                    'SCRATCHPAD',
                    style: TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 9,
                      color: Color(0xFFA1A1AA),
                      letterSpacing: 1.2,
                    ),
                  ),
                ],
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(0.08),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: const Text(
                  'LOCAL ONLY',
                  style: TextStyle(color: Colors.white60, fontSize: 8, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Expanded(
            child: Container(
              decoration: BoxDecoration(
                color: Colors.white.withOpacity(0.02),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: Colors.white.withOpacity(0.06),
                ),
              ),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: TextField(
                controller: _scratchPadController,
                onChanged: _saveScratchPad,
                maxLines: null,
                minLines: 5,
                keyboardType: TextInputType.multiline,
                style: GoogleFonts.inter(
                  color: Colors.white,
                  fontSize: 12,
                  height: 1.5,
                ),
                decoration: InputDecoration(
                  hintText: 'Jot down ideas, pitch reminders, or tasks here...',
                  hintStyle: TextStyle(
                    color: Colors.white.withOpacity(0.25),
                    fontSize: 12,
                  ),
                  border: InputBorder.none,
                  contentPadding: EdgeInsets.zero,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  // Bento Recommended Leads Card
  Widget _buildBentoMatchesCell() {
    final matchesAsync = ref.watch(recommendedMatchesProvider);

    return BentoCard(
      padding: 16,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: const [
                  Icon(Icons.people_outline, size: 16, color: Colors.white),
                  SizedBox(width: 8),
                  Text('RECOMMENDED LEADS', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 9, color: Color(0xFFA1A1AA))),
                ],
              ),
              IconButton(
                icon: const Icon(Icons.refresh, size: 14, color: Colors.white60),
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(),
                onPressed: () => ref.invalidate(recommendedMatchesProvider),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Expanded(
            child: matchesAsync.when(
              data: (matches) {
                if (matches.isEmpty) {
                  return const Center(
                    child: Text(
                      'No matching leads found.\nTry updating your sectors of interest.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 10),
                    ),
                  );
                }
                return ListView.builder(
                  padding: EdgeInsets.zero,
                  itemCount: matches.length,
                  itemBuilder: (context, index) {
                    final match = matches[index];
                    final name = match['name'] ?? 'Anonymous';
                    final role = match['role'] ?? 'user';
                    final score = match['score'] ?? 0;
                    final interests = List<String>.from(match['interests'] ?? []);
                    final matchId = match['id']?.toString() ?? '';

                    return Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                      decoration: BoxDecoration(
                        color: Colors.white.withOpacity(0.02),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.white.withOpacity(0.05)),
                      ),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 14,
                            backgroundColor: Colors.white.withOpacity(0.1),
                            child: Text(
                              name.isNotEmpty ? name[0].toUpperCase() : '?',
                              style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        name,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold),
                                      ),
                                    ),
                                    const SizedBox(width: 4),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                                      decoration: BoxDecoration(
                                        color: Colors.green.withOpacity(0.1),
                                        borderRadius: BorderRadius.circular(4),
                                      ),
                                      child: Text(
                                        '$score pts',
                                        style: const TextStyle(color: Colors.greenAccent, fontSize: 8, fontWeight: FontWeight.bold),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  '${role.toUpperCase()} · ${interests.join(", ")}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 9),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          SizedBox(
                            height: 26,
                            child: ElevatedButton(
                              onPressed: () async {
                                try {
                                  final client = ref.read(huddleClientProvider);
                                  final res = await client.dio.post('/messages/conversations', data: {
                                    'participantId': matchId,
                                  });
                                  final conv = res.data;
                                  if (!mounted) return;
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute(
                                      builder: (_) => ChatView(
                                        receiverName: name,
                                        receiverId: matchId,
                                        conversationId: conv['_id'],
                                      ),
                                    ),
                                  );
                                } catch (e) {
                                  if (!mounted) return;
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(content: Text('Could not start conversation: $e')),
                                  );
                                }
                              },
                              style: ElevatedButton.styleFrom(
                                backgroundColor: Colors.white,
                                foregroundColor: Colors.black,
                                padding: const EdgeInsets.symmetric(horizontal: 10),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                              ),
                              child: const Text('Connect', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold)),
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                );
              },
              loading: () => const Center(child: CircularProgressIndicator(color: Colors.white)),
              error: (err, stack) => Center(
                child: Text('Error: $err', style: const TextStyle(color: Colors.redAccent, fontSize: 10)),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/api_client.dart';
import '../../core/providers/market_provider.dart';
import '../../core/theme/app_theme.dart';
import 'tradingview_widgets.dart';

class StockDetailView extends ConsumerStatefulWidget {
  final Map<String, dynamic> stock;

  const StockDetailView({super.key, required this.stock});

  @override
  ConsumerState<StockDetailView> createState() => _StockDetailViewState();
}

class _StockDetailViewState extends ConsumerState<StockDetailView> {
  String _timeframe = '3M';
  String _chartStyle = 'candles';
  bool _showVolume = true;
  bool _showSma = true;
  bool _showEma = false;
  bool _showLevels = false;
  int _activeTab = 0; // 0: Overview, 1: History, 2: AI Signal, 3: News
  String _newsFilter = 'all';
  bool _isFav = false;

  void _showCreateAlertDialog(BuildContext context, String ticker, double currentPrice) {
    final controller = TextEditingController(text: currentPrice.toStringAsFixed(2));
    String direction = 'above';
    showDialog(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: AppTheme.darkCard,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: BorderSide(color: AppTheme.darkBorder),
          ),
          title: Text('Price Alert · $ticker',
              style: GoogleFonts.outfit(fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: ['above', 'below'].map((d) {
                  final active = direction == d;
                  final col = d == 'above' ? tvUpColor : tvDownColor;
                  return Expanded(
                    child: Padding(
                      padding: EdgeInsets.only(right: d == 'above' ? 6 : 0, left: d == 'below' ? 6 : 0),
                      child: InkWell(
                        onTap: () => setLocal(() => direction = d),
                        borderRadius: BorderRadius.circular(8),
                        child: Container(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          decoration: BoxDecoration(
                            color: active ? col.withOpacity(0.18) : AppTheme.darkSurface,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: active ? col : AppTheme.darkBorder),
                          ),
                          child: Center(
                            child: Text(
                              d.toUpperCase(),
                              style: GoogleFonts.inter(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: active ? col : AppTheme.textSecondary,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  );
                }).toList(),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: controller,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 15),
                decoration: InputDecoration(
                  labelText: 'Target Price (USD)',
                  labelStyle: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                  prefixText: r'$ ',
                  prefixStyle: TextStyle(color: AppTheme.textPrimary),
                  enabledBorder: OutlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
                  focusedBorder: OutlineInputBorder(borderSide: BorderSide(color: AppTheme.gold)),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: Text('Cancel', style: TextStyle(color: AppTheme.textSecondary)),
            ),
            ElevatedButton(
              onPressed: () async {
                final val = double.tryParse(controller.text.trim());
                if (val == null || val <= 0) return;
                final messenger = ScaffoldMessenger.of(context);
                Navigator.pop(dialogContext);
                try {
                  final client = ref.read(apiClientProvider);
                  await client.dio.post('/api/v1/market/alerts', data: {
                    'ticker': ticker,
                    'threshold': val,
                    'direction': direction,
                  });
                  ref.invalidate(marketAlertsProvider);
                  messenger.showSnackBar(
                    SnackBar(
                      backgroundColor: tvUpColor,
                      content: Text('Alert saved: $ticker $direction \$${val.toStringAsFixed(2)}'),
                    ),
                  );
                } catch (_) {
                  messenger.showSnackBar(
                    SnackBar(
                      backgroundColor: tvDownColor,
                      content: const Text('Sign in required to save persistent price alerts.'),
                    ),
                  );
                }
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.limeVolt,
                foregroundColor: AppTheme.onLime,
              ),
              child: const Text('Set Alert', style: TextStyle(fontWeight: FontWeight.bold)),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ticker = (widget.stock['ticker'] ?? 'AAPL').toString();
    final liveSnapshot = ref.watch(marketLiveSnapshotProvider);
    Map<String, dynamic> currentStock = widget.stock;
    List<Map<String, dynamic>> allStocks = [];
    if (liveSnapshot.hasValue) {
      allStocks = List<Map<String, dynamic>>.from(liveSnapshot.value?['stocks'] ?? []);
      final found = allStocks.where((s) => s['ticker'] == ticker).toList();
      if (found.isNotEmpty) currentStock = found.first;
    }

    final overviewAsync = ref.watch(stockOverviewProvider((ticker, '1Y')));
    final historyAsync = ref.watch(stockHistoryCandlesProvider((ticker, _timeframe)));

    final overview = overviewAsync.value;
    final info = Map<String, dynamic>.from(overview?['info'] as Map? ?? {});
    final aiRec = Map<String, dynamic>.from(overview?['ai_recommendation'] as Map? ?? {});
    final newsList = List<Map<String, dynamic>>.from(
      (overview?['news'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)),
    );

    final historyPayload = historyAsync.value ?? (overview?['history'] as Map<String, dynamic>?);
    final candles = List<Map<String, dynamic>>.from(
      (historyPayload?['candles'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)),
    );
    final historyStats = Map<String, dynamic>.from(historyPayload?['stats'] as Map? ?? {});
    final dataSource = (historyPayload?['source'] ?? 'synthesized_anchored').toString();

    final category = (currentStock['category'] ?? overview?['category'] ?? 'stocks').toString();
    final displayName = (overview?['name'] ?? currentStock['name'] ?? ticker).toString();
    final exchange = (overview?['exchange'] ?? category.toUpperCase()).toString();
    final price = (currentStock['price'] ?? overview?['price'] ?? 0).toDouble();
    final absChange = (currentStock['change'] ?? overview?['change'] ?? 0).toDouble();
    final pctChange = (currentStock['change_pct'] ?? overview?['change_pct'] ?? 0).toDouble();
    final isUp = pctChange >= 0;
    final trendCol = isUp ? tvUpColor : tvDownColor;
    final rating = (aiRec['rating'] ?? '—').toString();

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: AppTheme.darkCard,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios, color: AppTheme.textPrimary, size: 19),
          onPressed: () => Navigator.pop(context),
        ),
        title: allStocks.isEmpty
            ? Text(ticker, style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontWeight: FontWeight.w800, fontSize: 16))
            : DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  isDense: true,
                  value: allStocks.any((s) => s['ticker'] == ticker) ? ticker : null,
                  hint: Text(ticker, style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontWeight: FontWeight.w800)),
                  dropdownColor: AppTheme.darkCard,
                  icon: Icon(Icons.arrow_drop_down, color: AppTheme.textSecondary),
                  style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontWeight: FontWeight.w800, fontSize: 15),
                  onChanged: (next) {
                    if (next == null || next == ticker) return;
                    final s = allStocks.firstWhere((e) => e['ticker'] == next);
                    Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => StockDetailView(stock: s)));
                  },
                  items: allStocks
                      .map((s) => DropdownMenuItem<String>(
                            value: s['ticker'].toString(),
                            child: Text(s['name']?.toString() ?? s['ticker'].toString()),
                          ))
                      .toList(),
                ),
              ),
        actions: [
          IconButton(
            icon: Icon(_isFav ? Icons.star : Icons.star_border,
                color: _isFav ? AppTheme.limeVolt : AppTheme.textSecondary, size: 22),
            onPressed: () => setState(() => _isFav = !_isFav),
          ),
          IconButton(
            icon: Icon(Icons.notifications_outlined, color: AppTheme.textSecondary, size: 22),
            onPressed: () => _showCreateAlertDialog(context, ticker, price),
          ),
        ],
      ),
      body: RefreshIndicator(
        color: AppTheme.limeVolt,
        backgroundColor: AppTheme.darkCard,
        onRefresh: () async {
          ref.invalidate(stockOverviewProvider((ticker, '1Y')));
          ref.invalidate(stockHistoryCandlesProvider((ticker, _timeframe)));
        },
        child: ListView(
          padding: const EdgeInsets.only(bottom: 32),
          children: [
            // ── Header Ribbon ──
            Container(
              color: AppTheme.darkCard,
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          displayName,
                          style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 17, fontWeight: FontWeight.w800),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                        decoration: BoxDecoration(
                          color: AppTheme.darkSurface,
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Text(
                          '$exchange : ${ticker.contains(':') ? ticker.split(':').last : ticker}',
                          style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textSecondary, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        '\$${fmtSpot(price, category)}',
                        style: GoogleFonts.jetBrainsMono(
                          fontSize: 28,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.textPrimary,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Row(
                          children: [
                            Icon(isUp ? Icons.trending_up : Icons.trending_down, size: 15, color: trendCol),
                            const SizedBox(width: 3),
                            Text(
                              '${isUp ? '+' : ''}${absChange.toStringAsFixed(2)} (${isUp ? '+' : ''}${pctChange.toStringAsFixed(2)}%)',
                              style: GoogleFonts.jetBrainsMono(fontSize: 11.5, fontWeight: FontWeight.w700, color: trendCol),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (rating != '—') ...[
                    const SizedBox(height: 8),
                    GestureDetector(
                      onTap: () => setState(() => _activeTab = 2),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                        decoration: BoxDecoration(
                          color: (rating.contains('BUY') ? tvUpColor : rating.contains('SELL') ? tvDownColor : const Color(0xFF94A3B8))
                              .withOpacity(0.16),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.auto_awesome,
                              size: 12,
                              color: rating.contains('BUY') ? tvUpColor : rating.contains('SELL') ? tvDownColor : AppTheme.textSecondary,
                            ),
                            const SizedBox(width: 5),
                            Text(
                              'AI SIGNAL: $rating  ·  ${aiRec['confidence'] ?? 0}% CONF',
                              style: GoogleFonts.jetBrainsMono(
                                fontSize: 10,
                                fontWeight: FontWeight.w800,
                                color: rating.contains('BUY') ? tvUpColor : rating.contains('SELL') ? tvDownColor : AppTheme.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 6),

            // ── TradingView Chart Container ──
            Container(
              color: AppTheme.darkCard,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Timeframes row
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    child: Row(
                      children: ['1D', '1W', '1M', '3M', '6M', '1Y', 'ALL'].map((tf) {
                        final active = _timeframe == tf;
                        return GestureDetector(
                          onTap: () => setState(() => _timeframe = tf),
                          child: Container(
                            margin: const EdgeInsets.only(right: 6),
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: active ? AppTheme.goldSoft : Colors.transparent,
                              borderRadius: BorderRadius.circular(7),
                              border: active ? Border.all(color: AppTheme.gold.withOpacity(0.5)) : null,
                            ),
                            child: Text(
                              tf,
                              style: GoogleFonts.jetBrainsMono(
                                fontSize: 11,
                                fontWeight: active ? FontWeight.w800 : FontWeight.w500,
                                color: active ? AppTheme.gold : AppTheme.textSecondary,
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                  // Chart styles & indicator toggles
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
                    child: Row(
                      children: [
                        ...['candles', 'area', 'line'].map((st) {
                          final active = _chartStyle == st;
                          return _miniChip(st.toUpperCase(), active, () => setState(() => _chartStyle = st));
                        }),
                        Container(width: 1, height: 16, color: AppTheme.darkBorder, margin: const EdgeInsets.symmetric(horizontal: 8)),
                        _miniChip('VOL', _showVolume, () => setState(() => _showVolume = !_showVolume), dot: tvUpColor),
                        _miniChip('SMA', _showSma, () => setState(() => _showSma = !_showSma), dot: tvSmaColor),
                        _miniChip('EMA', _showEma, () => setState(() => _showEma = !_showEma), dot: tvEmaColor),
                        _miniChip('S/R', _showLevels, () => setState(() => _showLevels = !_showLevels), dot: AppTheme.warnAmber),
                      ],
                    ),
                  ),
                  const Divider(height: 1, thickness: 0.6),
                  if (historyAsync.isLoading && candles.isEmpty)
                    SizedBox(
                      height: 270,
                      child: Center(child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 2)),
                    )
                  else
                    TradingViewCandleChart(
                      candles: candles,
                      chartStyle: _chartStyle,
                      showVolume: _showVolume,
                      showSma: _showSma,
                      showEma: _showEma,
                      showLevels: _showLevels,
                      pivotLevels: aiRec['levels'] as Map<String, dynamic>?,
                      livePrice: price,
                      category: category,
                      dataSource: dataSource,
                    ),
                ],
              ),
            ),
            const SizedBox(height: 10),

            // ── 4-Tab Bar: Overview | History | AI Signal | News ──
            Container(
              color: AppTheme.darkCard,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(
                children: [
                  _sectionTab(0, 'Overview'),
                  _sectionTab(1, 'History'),
                  _sectionTab(2, 'AI Signal'),
                  _sectionTab(3, 'News (${newsList.length})'),
                ],
              ),
            ),

            // ── Active Tab Body ──
            Container(
              color: AppTheme.darkCard,
              padding: const EdgeInsets.all(16),
              child: overviewAsync.isLoading && overview == null
                  ? Padding(
                      padding: const EdgeInsets.symmetric(vertical: 40),
                      child: Center(child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 2)),
                    )
                  : _activeTab == 0
                      ? _buildOverviewTab(displayName, info, price)
                      : _activeTab == 1
                          ? _buildHistoryTab(candles, historyStats)
                          : _activeTab == 2
                              ? _buildAiSignalTab(aiRec, price)
                              : _buildNewsTab(newsList, displayName),
            ),
          ],
        ),
      ),
    );
  }

  Widget _miniChip(String label, bool active, VoidCallback onTap, {Color? dot}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(right: 6),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: active ? AppTheme.darkSurface : Colors.transparent,
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: active ? AppTheme.gold.withOpacity(0.45) : AppTheme.darkBorder),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (dot != null) ...[
              Container(width: 6, height: 6, decoration: BoxDecoration(color: dot, borderRadius: BorderRadius.circular(2))),
              const SizedBox(width: 4),
            ],
            Text(
              label,
              style: GoogleFonts.jetBrainsMono(
                fontSize: 9.5,
                fontWeight: FontWeight.w700,
                color: active ? AppTheme.textPrimary : AppTheme.textTertiary,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _sectionTab(int index, String label) {
    final active = _activeTab == index;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => _activeTab = index),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 9),
          decoration: BoxDecoration(
            border: Border(
              bottom: BorderSide(
                color: active ? AppTheme.gold : Colors.transparent,
                width: 2.2,
              ),
            ),
          ),
          child: Center(
            child: Text(
              label,
              style: GoogleFonts.inter(
                fontSize: 11.5,
                fontWeight: active ? FontWeight.w800 : FontWeight.w500,
                color: active ? AppTheme.gold : AppTheme.textSecondary,
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ),
      ),
    );
  }

  // ── TAB 1: Overview & All Stock Info ──
  Widget _buildOverviewTab(String name, Map<String, dynamic> info, double price) {
    final high52 = (info['high_52w'] as num? ?? price * 1.15).toDouble();
    final low52 = (info['low_52w'] as num? ?? price * 0.85).toDouble();
    final pos52 = ((price - low52) / (high52 - low52 == 0 ? 1 : high52 - low52)).clamp(0.0, 1.0);
    final perf = Map<String, dynamic>.from(info['performance'] as Map? ?? {});

    final metrics = [
      ('Market Cap', fmtMoney(info['market_cap'] as num?)),
      ('P/E Ratio', info['pe_ratio'] != null ? '${(info['pe_ratio'] as num).toStringAsFixed(2)}' : '—'),
      ('Fwd P/E', info['forward_pe'] != null ? '${(info['forward_pe'] as num).toStringAsFixed(2)}' : '—'),
      ('EPS (TTM)', info['eps'] != null ? '\$${(info['eps'] as num).toStringAsFixed(2)}' : '—'),
      ('Revenue', fmtMoney(info['revenue'] as num?)),
      ('Net Income', fmtMoney(info['net_income'] as num?)),
      ('Margin', info['profit_margin'] != null ? '${(info['profit_margin'] as num).toStringAsFixed(1)}%' : '—'),
      ('ROE', info['roe'] != null ? '${(info['roe'] as num).toStringAsFixed(1)}%' : '—'),
      ('Beta', info['beta'] != null ? '${(info['beta'] as num).toStringAsFixed(2)}' : '—'),
      ('Dividend', '${((info['dividend_yield'] as num?) ?? 0).toStringAsFixed(2)}%'),
      ('Avg Volume', fmtMoney(info['avg_volume'] as num?, prefix: '')),
      ('Debt/Eq', info['debt_to_equity'] != null ? '${(info['debt_to_equity'] as num).toStringAsFixed(2)}' : '—'),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          '${info['sector'] ?? ''} · ${info['industry'] ?? ''}',
          style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w700, color: AppTheme.gold),
        ),
        const SizedBox(height: 6),
        Text(
          (info['description'] ?? '$name tracked live on FounderHQ Terminal.').toString(),
          style: GoogleFonts.inter(fontSize: 12.5, color: AppTheme.textSecondary, height: 1.5),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 14,
          runSpacing: 6,
          children: [
            _metaChip('HQ', info['hq']?.toString()),
            _metaChip('CEO', info['ceo']?.toString()),
            _metaChip('Founded', info['founded']?.toString()),
            _metaChip('Employees', info['employees']?.toString()),
          ],
        ),
        const SizedBox(height: 16),

        // 52W Range
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: AppTheme.darkSurface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppTheme.darkBorder),
          ),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('52W Low \$${low52.toStringAsFixed(2)}', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.textSecondary)),
                  Text('52W Range', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.gold)),
                  Text('52W High \$${high52.toStringAsFixed(2)}', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.textSecondary)),
                ],
              ),
              const SizedBox(height: 8),
              ClipRRect(
                borderRadius: BorderRadius.circular(999),
                child: LinearProgressIndicator(
                  value: pos52,
                  minHeight: 6,
                  backgroundColor: AppTheme.darkBorder,
                  color: tvUpColor,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // Performance strip
        Row(
          children: ['1D', '1W', '1M', '3M', '6M', '1Y'].map((k) {
            final v = (perf[k] as num? ?? 0).toDouble();
            final up = v >= 0;
            final c = up ? tvUpColor : tvDownColor;
            return Expanded(
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: 2),
                padding: const EdgeInsets.symmetric(vertical: 8),
                decoration: BoxDecoration(
                  color: c.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: c.withOpacity(0.3)),
                ),
                child: Column(
                  children: [
                    Text(k, style: GoogleFonts.inter(fontSize: 9.5, color: AppTheme.textTertiary, fontWeight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    Text('${up ? '+' : ''}${v.toStringAsFixed(1)}%',
                        style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: c)),
                  ],
                ),
              ),
            );
          }).toList(),
        ),
        const SizedBox(height: 16),

        // Key Fundamentals Grid
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: metrics.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 3,
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 1.8,
          ),
          itemBuilder: (_, i) => Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: AppTheme.darkSurface,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(metrics[i].$1, style: GoogleFonts.inter(fontSize: 9.5, color: AppTheme.textTertiary)),
                const SizedBox(height: 2),
                Text(metrics[i].$2,
                    style: GoogleFonts.jetBrainsMono(fontSize: 12, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _metaChip(String label, String? val) => Text(
        '$label: ${val ?? '—'}',
        style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textSecondary, fontWeight: FontWeight.w600),
      );

  // ── TAB 2: Previous Historical OHLCV Data ──
  Widget _buildHistoryTab(List<Map<String, dynamic>> candles, Map<String, dynamic> stats) {
    final ret = (stats['period_return_pct'] as num? ?? 0).toDouble();
    final rows = candles.reversed.take(40).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        GridView.count(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          crossAxisCount: 3,
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: 1.8,
          children: [
            _statTile('$_timeframe Return', '${ret >= 0 ? '+' : ''}${ret.toStringAsFixed(2)}%', ret >= 0 ? tvUpColor : tvDownColor),
            _statTile('$_timeframe High', '\$${(stats['period_high'] as num? ?? 0).toStringAsFixed(2)}', AppTheme.textPrimary),
            _statTile('$_timeframe Low', '\$${(stats['period_low'] as num? ?? 0).toStringAsFixed(2)}', AppTheme.textPrimary),
            _statTile('Volatility', '${(stats['volatility_pct'] as num? ?? 0).toStringAsFixed(2)}%', AppTheme.warnAmber),
            _statTile('Best Bar', '+${(stats['best_bar_pct'] as num? ?? 0).toStringAsFixed(2)}%', tvUpColor),
            _statTile('Worst Bar', '${(stats['worst_bar_pct'] as num? ?? 0).toStringAsFixed(2)}%', tvDownColor),
          ],
        ),
        const SizedBox(height: 14),
        Container(
          decoration: BoxDecoration(
            border: Border.all(color: AppTheme.darkBorder),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(
                  color: AppTheme.darkSurface,
                  borderRadius: const BorderRadius.vertical(top: Radius.circular(11)),
                ),
                child: Row(
                  children: [
                    Expanded(flex: 3, child: Text('DATE', style: _thStyle)),
                    Expanded(flex: 2, child: Text('OPEN', style: _thStyle, textAlign: TextAlign.right)),
                    Expanded(flex: 2, child: Text('HIGH', style: _thStyle, textAlign: TextAlign.right)),
                    Expanded(flex: 2, child: Text('LOW', style: _thStyle, textAlign: TextAlign.right)),
                    Expanded(flex: 2, child: Text('CLOSE', style: _thStyle, textAlign: TextAlign.right)),
                  ],
                ),
              ),
              ...rows.map((r) {
                final o = (r['open'] as num? ?? 0).toDouble();
                final h = (r['high'] as num? ?? 0).toDouble();
                final l = (r['low'] as num? ?? 0).toDouble();
                final c = (r['close'] as num? ?? 0).toDouble();
                final up = c >= o;
                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(border: Border(top: BorderSide(color: AppTheme.darkBorder, width: 0.6))),
                  child: Row(
                    children: [
                      Expanded(flex: 3, child: Text((r['date'] ?? '').toString(), style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textSecondary))),
                      Expanded(flex: 2, child: Text(o.toStringAsFixed(2), style: _tdStyle(AppTheme.textSecondary), textAlign: TextAlign.right)),
                      Expanded(flex: 2, child: Text(h.toStringAsFixed(2), style: _tdStyle(tvUpColor), textAlign: TextAlign.right)),
                      Expanded(flex: 2, child: Text(l.toStringAsFixed(2), style: _tdStyle(tvDownColor), textAlign: TextAlign.right)),
                      Expanded(flex: 2, child: Text(c.toStringAsFixed(2), style: _tdStyle(up ? tvUpColor : tvDownColor, bold: true), textAlign: TextAlign.right)),
                    ],
                  ),
                );
              }),
            ],
          ),
        ),
      ],
    );
  }

  TextStyle get _thStyle => GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.textTertiary);
  TextStyle _tdStyle(Color c, {bool bold = false}) =>
      GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: bold ? FontWeight.w700 : FontWeight.w500, color: c);

  Widget _statTile(String label, String val, Color col) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          color: AppTheme.darkSurface,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(label, style: GoogleFonts.inter(fontSize: 9, color: AppTheme.textTertiary)),
            const SizedBox(height: 2),
            Text(val, style: GoogleFonts.jetBrainsMono(fontSize: 12, fontWeight: FontWeight.w700, color: col)),
          ],
        ),
      );

  // ── TAB 3: AI Recommendation & Technical Gauges ──
  Widget _buildAiSignalTab(Map<String, dynamic> aiRec, double price) {
    if (aiRec.isEmpty) {
      return Center(child: Text('No AI signal available yet.', style: TextStyle(color: AppTheme.textSecondary)));
    }
    final counts = Map<String, dynamic>.from(aiRec['counts'] as Map? ?? {});
    final sumC = Map<String, dynamic>.from(counts['summary'] as Map? ?? {});
    final oscC = Map<String, dynamic>.from(counts['oscillators'] as Map? ?? {});
    final maC = Map<String, dynamic>.from(counts['moving_averages'] as Map? ?? {});
    final levels = Map<String, dynamic>.from(aiRec['levels'] as Map? ?? {});
    final bull = List<String>.from((aiRec['bull_case'] as List? ?? []).map((e) => e.toString()));
    final bear = List<String>.from((aiRec['bear_case'] as List? ?? []).map((e) => e.toString()));
    final oscRows = List<Map<String, dynamic>>.from((aiRec['oscillators'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)));
    final maRows = List<Map<String, dynamic>>.from((aiRec['moving_averages'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AiSpeedometerGauge(
          title: 'Summary (AI Consensus)',
          buy: (sumC['buy'] as num? ?? 0).toInt(),
          neutral: (sumC['neutral'] as num? ?? 0).toInt(),
          sell: (sumC['sell'] as num? ?? 0).toInt(),
          large: true,
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: AiSpeedometerGauge(
                title: 'Oscillators',
                buy: (oscC['buy'] as num? ?? 0).toInt(),
                neutral: (oscC['neutral'] as num? ?? 0).toInt(),
                sell: (oscC['sell'] as num? ?? 0).toInt(),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: AiSpeedometerGauge(
                title: 'Moving Averages',
                buy: (maC['buy'] as num? ?? 0).toInt(),
                neutral: (maC['neutral'] as num? ?? 0).toInt(),
                sell: (maC['sell'] as num? ?? 0).toInt(),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Text(
          (aiRec['summary_text'] ?? '').toString(),
          style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.5),
        ),
        const SizedBox(height: 12),
        // Target prices card
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: AppTheme.darkSurface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppTheme.darkBorder),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              _targetCol('Target Low', aiRec['target_low'], tvDownColor),
              _targetCol('Target Avg', aiRec['target_avg'], AppTheme.textPrimary),
              _targetCol('Target High', aiRec['target_high'], tvUpColor),
            ],
          ),
        ),
        const SizedBox(height: 12),
        // Pivot S/R strip
        Row(
          children: [
            Expanded(child: _pivotBox('S2', levels['s2'], tvUpColor)),
            Expanded(child: _pivotBox('S1', levels['s1'], const Color(0xFF22C55E))),
            Expanded(child: _pivotBox('PIVOT', levels['pivot'], AppTheme.warnAmber)),
            Expanded(child: _pivotBox('R1', levels['r1'], const Color(0xFFF97316))),
            Expanded(child: _pivotBox('R2', levels['r2'], tvDownColor)),
          ],
        ),
        const SizedBox(height: 14),
        if (bull.isNotEmpty) _thesisBox('AI Bull Case', bull, tvUpColor),
        if (bear.isNotEmpty) ...[const SizedBox(height: 10), _thesisBox('Key Risks / Bear Case', bear, tvDownColor)],
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: AppTheme.goldSoft,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppTheme.gold.withOpacity(0.35)),
          ),
          child: Text(
            'Treasury Note: ${aiRec['treasury_note'] ?? ''}',
            style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textPrimary, height: 1.45),
          ),
        ),
        const SizedBox(height: 14),
        _indicatorTable('Oscillators', oscRows),
        const SizedBox(height: 12),
        _indicatorTable('Moving Averages', maRows),
      ],
    );
  }

  Widget _targetCol(String label, dynamic val, Color c) => Column(
        children: [
          Text(label, style: GoogleFonts.inter(fontSize: 9.5, color: AppTheme.textTertiary)),
          const SizedBox(height: 3),
          Text('\$${(val as num? ?? 0).toStringAsFixed(2)}',
              style: GoogleFonts.jetBrainsMono(fontSize: 13, fontWeight: FontWeight.w800, color: c)),
        ],
      );

  Widget _pivotBox(String label, dynamic val, Color c) => Container(
        margin: const EdgeInsets.symmetric(horizontal: 2),
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: AppTheme.darkSurface,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Column(
          children: [
            Text(label, style: GoogleFonts.jetBrainsMono(fontSize: 8.5, color: AppTheme.textTertiary)),
            const SizedBox(height: 2),
            Text('\$${(val as num? ?? 0).toStringAsFixed(0)}',
                style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: c)),
          ],
        ),
      );

  Widget _thesisBox(String title, List<String> bullets, Color col) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: col.withOpacity(0.08),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: col.withOpacity(0.32)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title.toUpperCase(), style: GoogleFonts.inter(fontSize: 10.5, fontWeight: FontWeight.w800, color: col)),
            const SizedBox(height: 6),
            ...bullets.map((b) => Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Text('• $b', style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textPrimary, height: 1.4)),
                )),
          ],
        ),
      );

  Widget _indicatorTable(String title, List<Map<String, dynamic>> rows) => Container(
        decoration: BoxDecoration(
          color: AppTheme.darkSurface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
              child: Text(title, style: GoogleFonts.inter(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
            ),
            ...rows.map((r) {
              final act = (r['action'] ?? 'NEUTRAL').toString();
              final col = act == 'BUY' ? tvUpColor : act == 'SELL' ? tvDownColor : AppTheme.textSecondary;
              return Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(border: Border(top: BorderSide(color: AppTheme.darkBorder, width: 0.6))),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(child: Text(r['name'].toString(), style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textPrimary))),
                    Text('${r['value']}', style: GoogleFonts.jetBrainsMono(fontSize: 11, color: AppTheme.textSecondary)),
                    const SizedBox(width: 14),
                    SizedBox(
                      width: 58,
                      child: Text(act, textAlign: TextAlign.right, style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w800, color: col)),
                    ),
                  ],
                ),
              );
            }),
          ],
        ),
      );

  // ── TAB 4: Company News ──
  Widget _buildNewsTab(List<Map<String, dynamic>> newsList, String companyName) {
    final filtered = _newsFilter == 'all'
        ? newsList
        : newsList.where((n) => (n['sentiment'] ?? 'neutral').toString() == _newsFilter).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: ['all', 'bullish', 'neutral', 'bearish'].map((f) {
              final active = _newsFilter == f;
              return GestureDetector(
                onTap: () => setState(() => _newsFilter = f),
                child: Container(
                  margin: const EdgeInsets.only(right: 6),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                  decoration: BoxDecoration(
                    color: active ? AppTheme.goldSoft : AppTheme.darkSurface,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: active ? AppTheme.gold.withOpacity(0.5) : AppTheme.darkBorder),
                  ),
                  child: Text(
                    f.toUpperCase(),
                    style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w700, color: active ? AppTheme.gold : AppTheme.textSecondary),
                  ),
                ),
              );
            }).toList(),
          ),
        ),
        const SizedBox(height: 12),
        if (filtered.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 28),
            child: Center(
              child: Text('No $_newsFilter headlines for $companyName.', style: TextStyle(color: AppTheme.textTertiary, fontSize: 12)),
            ),
          )
        else
          ...filtered.map((n) {
            final sent = (n['sentiment'] ?? 'neutral').toString();
            final sentCol = sent == 'bullish' ? tvUpColor : sent == 'bearish' ? tvDownColor : const Color(0xFF94A3B8);
            final url = (n['url'] ?? '').toString();
            return GestureDetector(
              onTap: () async {
                if (url.startsWith('http')) {
                  await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
                }
              },
              child: Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(13),
                decoration: BoxDecoration(
                  color: AppTheme.darkSurface,
                  borderRadius: BorderRadius.circular(12),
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
                            '${n['source'] ?? 'Wire'}  ·  ${n['tag'] ?? 'Market'}',
                            style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textSecondary),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                          decoration: BoxDecoration(
                            color: sentCol.withOpacity(0.16),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(sent.toUpperCase(),
                              style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w800, color: sentCol)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      (n['title'] ?? '').toString(),
                      style: GoogleFonts.outfit(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary, height: 1.3),
                    ),
                    if ((n['summary'] ?? '').toString().isNotEmpty) ...[
                      const SizedBox(height: 5),
                      Text(
                        n['summary'].toString(),
                        style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textSecondary, height: 1.4),
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }
}

import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:fl_chart/fl_chart.dart';
import '../../core/providers/market_provider.dart';
import '../../core/theme/app_theme.dart';
import 'trade_success_view.dart';

class StockDetailView extends ConsumerStatefulWidget {
  final Map<String, dynamic> stock;

  const StockDetailView({Key? key, required this.stock}) : super(key: key);

  @override
  ConsumerState<StockDetailView> createState() => _StockDetailViewState();
}

class _StockDetailViewState extends ConsumerState<StockDetailView> with SingleTickerProviderStateMixin {
  String _activeTimeline = '1D';
  String _activeIndicator = 'MA'; // MA, EMA, BOLL, None
  late TabController _tabController;
  final math.Random _random = math.Random();

  // Binance dark mode colors
  final Color binanceBg = const Color(0xFF12161A);
  final Color binancePanel = const Color(0xFF161A1E);
  final Color binanceCard = const Color(0xFF1E2329);
  final Color binanceGreen = const Color(0xFF0ECB81);
  final Color binanceRed = const Color(0xFFF6465D);
  final Color binanceTextPrimary = const Color(0xFFEAECEF);
  final Color binanceTextSecondary = const Color(0xFF848E9C);
  final Color binanceBorder = const Color(0xFF2B3139);

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 5, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  void _showCreateAlertDialog(BuildContext context, String ticker, double currentPrice) {
    double threshold = currentPrice;
    showDialog(
      context: context,
      builder: (context) {
        return AlertDialog(
          backgroundColor: binanceBg,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(color: binanceBorder),
          ),
          title: Text(
            'Create Price Alert',
            style: GoogleFonts.outfit(fontWeight: FontWeight.bold, color: binanceTextPrimary),
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Notify when $ticker crosses:',
                style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 13),
              ),
              const SizedBox(height: 16),
              TextField(
                style: GoogleFonts.inter(color: binanceTextPrimary),
                decoration: InputDecoration(
                  labelText: 'Threshold Price (INR)',
                  labelStyle: GoogleFonts.inter(color: binanceTextSecondary),
                  prefixText: '₹ ',
                  prefixStyle: GoogleFonts.inter(color: binanceTextPrimary),
                  enabledBorder: OutlineInputBorder(borderSide: BorderSide(color: binanceBorder)),
                  focusedBorder: OutlineInputBorder(borderSide: BorderSide(color: binanceGreen)),
                ),
                keyboardType: TextInputType.number,
                controller: TextEditingController(text: currentPrice.toStringAsFixed(2)),
                onChanged: (val) => threshold = double.tryParse(val) ?? currentPrice,
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text('Cancel', style: GoogleFonts.inter(color: binanceTextSecondary)),
            ),
            ElevatedButton(
              onPressed: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    backgroundColor: binanceGreen,
                    content: Text(
                      'Price alert created for $ticker at ₹${threshold.toStringAsFixed(2)}!',
                      style: GoogleFonts.inter(color: Colors.black, fontWeight: FontWeight.bold),
                    ),
                  ),
                );
                Navigator.pop(context);
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: binanceGreen,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
              ),
              child: Text(
                'Set Alert',
                style: GoogleFonts.inter(color: Colors.black, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        );
      },
    );
  }

  void _handleTrade(BuildContext context, String type, String ticker, double price) {
    int shares = 1;
    final portfolioAsync = ref.read(userHoldingsProvider);
    final portfolio = portfolioAsync.value;
    final holding = portfolio?.holdings[ticker.toUpperCase()];
    final availableShares = holding?.shares ?? 0;
    final cash = portfolio?.cashBalance ?? 0.0;

    showDialog(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          backgroundColor: binanceBg,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(color: binanceBorder),
          ),
          title: Text(
            '$type shares of $ticker',
            style: GoogleFonts.outfit(fontWeight: FontWeight.bold, color: binanceTextPrimary),
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Current Market Price: ₹${price.toStringAsFixed(2)}',
                style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 13),
              ),
              const SizedBox(height: 8),
              if (type == 'BUY')
                Text(
                  'Available Cash: ₹${cash.toStringAsFixed(2)}',
                  style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 11),
                )
              else
                Text(
                  'Available Shares: $availableShares',
                  style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 11),
                ),
              const SizedBox(height: 16),
              TextField(
                style: GoogleFonts.inter(color: binanceTextPrimary),
                decoration: InputDecoration(
                  labelText: 'Number of Shares',
                  labelStyle: GoogleFonts.inter(color: binanceTextSecondary),
                  enabledBorder: OutlineInputBorder(borderSide: BorderSide(color: binanceBorder)),
                  focusedBorder: OutlineInputBorder(borderSide: BorderSide(color: type == 'BUY' ? binanceGreen : binanceRed)),
                ),
                keyboardType: TextInputType.number,
                controller: TextEditingController(text: '1'),
                onChanged: (val) => shares = int.tryParse(val) ?? 1,
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: Text('Cancel', style: GoogleFonts.inter(color: binanceTextSecondary)),
            ),
            ElevatedButton(
              onPressed: () {
                if (type == 'BUY') {
                  final cost = shares * price;
                  if (cash < cost) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        backgroundColor: Colors.redAccent,
                        content: Text('Insufficient cash to execute buy order!'),
                      ),
                    );
                    return;
                  }
                } else {
                  if (availableShares < shares) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        backgroundColor: Colors.redAccent,
                        content: Text('Insufficient shares to execute sell order!'),
                      ),
                    );
                    return;
                  }
                }

                // Dismiss dialog first using dialogContext
                Navigator.pop(dialogContext);

                ref.read(tradeActionProvider.notifier).executeTrade(
                  ticker: ticker,
                  shares: type == 'BUY' ? shares : -shares,
                  price: price,
                ).then((res) {
                  if (res != null) {
                    final double cashVal = (res['cash_balance'] ?? 0.0).toDouble();
                    final double realizedPnlVal = (res['realized_pnl'] ?? 0.0).toDouble();
                    if (mounted) {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => TradeSuccessView(
                            ticker: ticker,
                            shares: shares,
                            price: price,
                            type: type,
                            cash: cashVal,
                            realizedPnl: realizedPnlVal,
                          ),
                        ),
                      );
                    }
                  } else {
                    if (mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          backgroundColor: Colors.redAccent,
                          content: Text('Transaction failed! Server error.'),
                        ),
                      );
                    }
                  }
                });
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: type == 'BUY' ? binanceGreen : binanceRed,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
              ),
              child: Text(
                type,
                style: GoogleFonts.inter(color: Colors.black, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        );
      },
    );
  }

  void _showAnalysisModal(BuildContext context, String ticker) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: binancePanel,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) {
        return DraggableScrollableSheet(
          initialChildSize: 0.6,
          minChildSize: 0.4,
          maxChildSize: 0.9,
          expand: false,
          builder: (context, scrollController) {
            return Consumer(
              builder: (context, ref, child) {
                final analysisAsync = ref.watch(stockAnalysisProvider(ticker));
                return analysisAsync.when(
                  loading: () => const Center(
                    child: CircularProgressIndicator(color: Color(0xFFF0B90B)),
                  ),
                  error: (err, stack) => Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24.0),
                      child: Text(
                        'Failed to load analysis: $err',
                        style: GoogleFonts.inter(color: binanceRed),
                      ),
                    ),
                  ),
                  data: (data) {
                    final analysis = data['analysis'] as Map<String, dynamic>?;
                    if (analysis == null) {
                      return Center(
                        child: Text(
                          'No analysis report available.',
                          style: GoogleFonts.inter(color: binanceTextSecondary),
                        ),
                      );
                    }

                    final strategicRole = analysis['strategic_role'] ?? '';
                    final condition = analysis['condition'] ?? '';
                    final founderNeed = analysis['founder_need'] ?? '';
                    final liquidity = analysis['liquidity_rating'] ?? '';
                    final risk = analysis['risk_profile'] ?? '';
                    final advice = analysis['capital_allocation_advice'] ?? '';
                    final competitorIndex = (analysis['competitor_index'] ?? 0) as int;

                    return ListView(
                      controller: scrollController,
                      padding: const EdgeInsets.all(24),
                      children: [
                        const SizedBox(height: 8),
                        Center(
                          child: Container(
                            width: 40,
                            height: 4,
                            decoration: BoxDecoration(
                              color: binanceBorder,
                              borderRadius: BorderRadius.circular(2),
                            ),
                          ),
                        ),
                        const SizedBox(height: 24),
                        Row(
                          children: [
                            const Icon(Icons.analytics, color: Color(0xFFF0B90B), size: 24),
                            const SizedBox(width: 10),
                            Text(
                              'Founder Strategic Analysis',
                              style: GoogleFonts.outfit(
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                                color: const Color(0xFFF0B90B),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 20),
                        
                        _buildSectionHeader('STRATEGIC ROLE'),
                        const SizedBox(height: 6),
                        Text(
                          strategicRole,
                          style: GoogleFonts.inter(color: binanceTextPrimary, fontSize: 13, height: 1.5),
                        ),
                        const SizedBox(height: 20),

                        _buildSectionHeader('ASSET CONDITION'),
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF0B90B).withOpacity(0.1),
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: Text(
                                condition.toUpperCase(),
                                style: GoogleFonts.inter(
                                  color: const Color(0xFFF0B90B),
                                  fontWeight: FontWeight.bold,
                                  fontSize: 11,
                                  letterSpacing: 0.5,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 20),

                        _buildSectionHeader("FOUNDER'S CORE PURPOSE"),
                        const SizedBox(height: 6),
                        Text(
                          founderNeed,
                          style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 12, height: 1.5),
                        ),
                        const SizedBox(height: 20),

                        Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  _buildSectionHeader('LIQUIDITY'),
                                  const SizedBox(height: 6),
                                  Text(
                                    liquidity,
                                    style: GoogleFonts.inter(color: binanceTextPrimary, fontSize: 13, fontWeight: FontWeight.bold),
                                  ),
                                ],
                              ),
                            ),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  _buildSectionHeader('RISK PROFILE'),
                                  const SizedBox(height: 6),
                                  Text(
                                    risk,
                                    style: GoogleFonts.inter(color: binanceTextPrimary, fontSize: 13, fontWeight: FontWeight.bold),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 20),

                        _buildSectionHeader('CAPITAL ALLOCATION ADVICE'),
                        const SizedBox(height: 6),
                        Text(
                          '"$advice"',
                          style: GoogleFonts.inter(
                            color: binanceTextSecondary,
                            fontSize: 12,
                            fontStyle: FontStyle.italic,
                            height: 1.5,
                          ),
                        ),
                        const SizedBox(height: 20),

                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            _buildSectionHeader('DOMAIN DOMINANCE'),
                            Text(
                              '$competitorIndex/100',
                              style: GoogleFonts.inter(
                                color: const Color(0xFFF0B90B),
                                fontWeight: FontWeight.bold,
                                fontSize: 12,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(2),
                          child: LinearProgressIndicator(
                            value: competitorIndex / 100.0,
                            backgroundColor: binanceBorder,
                            color: const Color(0xFFF0B90B),
                            minHeight: 4,
                          ),
                        ),
                      ],
                    );
                  },
                );
              },
            );
          },
        );
      },
    );
  }

  Widget _buildSectionHeader(String title) {
    return Text(
      title,
      style: GoogleFonts.inter(
        color: binanceTextSecondary,
        fontSize: 10,
        fontWeight: FontWeight.bold,
        letterSpacing: 1.0,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final liveSnapshot = ref.watch(marketLiveSnapshotProvider);
    final ticker = widget.stock['ticker'] ?? 'Unknown';

    Map<String, dynamic> currentStock = widget.stock;
    List<Map<String, dynamic>> allStocks = [];
    if (liveSnapshot.hasValue) {
      allStocks = List<Map<String, dynamic>>.from(liveSnapshot.value?['stocks'] ?? []);
      final found = allStocks.where((s) => s['ticker'] == ticker).toList();
      if (found.isNotEmpty) {
        currentStock = found.first;
      }
    }

    final name = currentStock['name'] ?? ticker;
    final price = (currentStock['price'] ?? 0.0).toDouble();
    final absChange = (currentStock['change'] ?? 0.0).toDouble();
    final pctChange = (currentStock['change_pct'] ?? 0.0).toDouble();
    final isUp = pctChange >= 0;
    Color trendColor = isUp ? binanceGreen : binanceRed;
    final sign = isUp ? '+' : '';

    final historyMap = ref.watch(stockHistoryProvider);
    final history = historyMap[ticker] ?? [price];
    List<double> finalHistory = history;
    if (finalHistory.length < 2) {
      finalHistory = [price * 0.99, price];
    }

    // Build timeline price min/max constraints
    final minPrice = finalHistory.reduce((a, b) => a < b ? a : b);
    final maxPrice = finalHistory.reduce((a, b) => a > b ? a : b);
    final priceRange = maxPrice - minPrice > 0 ? maxPrice - minPrice : 1.0;

    // Simulated stats for Binance header panel
    final high24h = price * (1 + 0.012);
    final low24h = price * (1 - 0.015);
    final vol24h = (price * 12345.67) % 50000000 + 2000000;
    final turnover24h = vol24h * price * 0.72;

    // Simulated Order Book Lists
    final List<Map<String, dynamic>> asks = List.generate(5, (idx) {
      final askPrice = price * (1 + 0.0003 * (5 - idx));
      final size = 100.0 + _random.nextDouble() * 900.0;
      return {'price': askPrice, 'size': size};
    });
    final List<Map<String, dynamic>> bids = List.generate(5, (idx) {
      final bidPrice = price * (1 - 0.0003 * (idx + 1));
      final size = 100.0 + _random.nextDouble() * 900.0;
      return {'price': bidPrice, 'size': size};
    });

    final totalBidSize = bids.fold<double>(0, (sum, item) => sum + (item['size'] as double));
    final totalAskSize = asks.fold<double>(0, (sum, item) => sum + (item['size'] as double));
    final buyPressure = (totalBidSize / (totalBidSize + totalAskSize)) * 100.0;

    return Scaffold(
      backgroundColor: binanceBg,
      appBar: AppBar(
        backgroundColor: binancePanel,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios, color: binanceTextPrimary, size: 20),
          onPressed: () => Navigator.pop(context),
        ),
        title: allStocks.isEmpty
            ? Text(
                ticker,
                style: GoogleFonts.outfit(color: binanceTextPrimary, fontWeight: FontWeight.bold, fontSize: 16),
              )
            : SizedBox(
                width: 120,
                child: DropdownButtonHideUnderline(
                  child: DropdownButton<String>(
                    isDense: true,
                    isExpanded: true,
                    value: ticker,
                    dropdownColor: binancePanel,
                    icon: Icon(Icons.arrow_drop_down, color: binanceTextSecondary, size: 22),
                    style: GoogleFonts.outfit(color: binanceTextPrimary, fontWeight: FontWeight.bold, fontSize: 16),
                    onChanged: (newTicker) {
                      if (newTicker != null) {
                        final selectedStock = allStocks.firstWhere((s) => s['ticker'] == newTicker);
                        Navigator.pushReplacement(
                          context,
                          MaterialPageRoute(
                            builder: (_) => StockDetailView(stock: selectedStock),
                          ),
                        );
                      }
                    },
                    items: allStocks.map<DropdownMenuItem<String>>((stock) {
                      return DropdownMenuItem<String>(
                        value: stock['ticker'] as String,
                        child: Text(
                          stock['ticker'] as String,
                          overflow: TextOverflow.ellipsis,
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ),
        actions: [
          IconButton(
            icon: Icon(Icons.bolt, color: binanceTextSecondary, size: 22),
            onPressed: () {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('AI Price Prediction: Bulllish Outlook (+2.4%)')),
              );
            },
          ),
          IconButton(
            icon: Icon(Icons.star_border, color: binanceTextSecondary, size: 22),
            onPressed: () {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('Saved $ticker to watchlist')),
              );
            },
          ),
          IconButton(
            icon: Icon(Icons.notifications_none, color: binanceTextSecondary, size: 22),
            onPressed: () => _showCreateAlertDialog(context, ticker, price),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Ticker Main Info + 24h Stats Panel
                    Container(
                      color: binancePanel,
                      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 12.0),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // Left Side: Live Price
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                name,
                                style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 11, fontWeight: FontWeight.w500),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                '₹${price.toStringAsFixed(2)}',
                                style: GoogleFonts.outfit(
                                  fontSize: 32,
                                  fontWeight: FontWeight.w900,
                                  color: trendColor,
                                  letterSpacing: -0.5,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Row(
                                children: [
                                  Text(
                                    '$sign${absChange.toStringAsFixed(2)}',
                                    style: GoogleFonts.inter(color: trendColor, fontWeight: FontWeight.bold, fontSize: 12),
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    '$sign${pctChange.toStringAsFixed(2)}%',
                                    style: GoogleFonts.inter(color: trendColor, fontWeight: FontWeight.bold, fontSize: 12),
                                  ),
                                ],
                              ),
                            ],
                          ),
                          // Right Side: 24h Stats
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              _buildMiniStat('24h High', '₹${high24h.toStringAsFixed(2)}'),
                              const SizedBox(height: 4),
                              _buildMiniStat('24h Low', '₹${low24h.toStringAsFixed(2)}'),
                              const SizedBox(height: 4),
                              _buildMiniStat('24h Vol(Shares)', vol24h > 1000000 ? '${(vol24h / 1000000).toStringAsFixed(2)}M' : vol24h.toStringAsFixed(0)),
                              const SizedBox(height: 4),
                              _buildMiniStat('24h Turnover', '₹${(turnover24h / 10000000).toStringAsFixed(2)} Cr'),
                            ],
                          ),
                        ],
                      ),
                    ),

                    // Binance style Tab Navigation (Price, Info, Trading Data, Square, Trade-X)
                    Container(
                      color: binancePanel,
                      child: TabBar(
                        controller: _tabController,
                        isScrollable: true,
                        tabAlignment: TabAlignment.start,
                        indicatorColor: binanceGreen,
                        labelColor: binanceTextPrimary,
                        unselectedLabelColor: binanceTextSecondary,
                        labelStyle: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.bold),
                        unselectedLabelStyle: GoogleFonts.inter(fontSize: 12),
                        tabs: const [
                          Tab(text: 'Price'),
                          Tab(text: 'Info'),
                          Tab(text: 'Data'),
                          Tab(text: 'Square'),
                          Tab(text: 'Trade-X'),
                        ],
                      ),
                    ),
                    const SizedBox(height: 4),

                    // Timeline Selector (15m, 1h, 4h, 1D, More) + Technical Indicator toggles
                    Container(
                      color: binancePanel,
                      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: ['15m', '1h', '4h', '1D', 'More'].map((label) {
                              final isSelected = _activeTimeline == label;
                              return GestureDetector(
                                onTap: () => setState(() => _activeTimeline = label),
                                child: Container(
                                  margin: const EdgeInsets.only(right: 12),
                                  child: Text(
                                    label,
                                    style: GoogleFonts.inter(
                                      color: isSelected ? binanceGreen : binanceTextSecondary,
                                      fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                                      fontSize: 12,
                                    ),
                                  ),
                                ),
                              );
                            }).toList(),
                          ),
                          Container(width: 1, height: 16, color: binanceBorder),
                          Row(
                            children: ['MA', 'EMA', 'BOLL'].map((indicator) {
                              final isSelected = _activeIndicator == indicator;
                              return GestureDetector(
                                onTap: () => setState(() {
                                  _activeIndicator = isSelected ? 'None' : indicator;
                                }),
                                child: Container(
                                  margin: const EdgeInsets.only(left: 12),
                                  child: Text(
                                    indicator,
                                    style: GoogleFonts.inter(
                                      color: isSelected ? binanceGreen : binanceTextSecondary,
                                      fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                                      fontSize: 11,
                                    ),
                                  ),
                                ),
                              );
                            }).toList(),
                          ),
                        ],
                      ),
                    ),

                    // Double-stacked Grid Charts Panel (Price line chart + Volume bars)
                    Container(
                      color: binancePanel,
                      height: 250,
                      padding: const EdgeInsets.only(top: 16.0),
                      child: Stack(
                        children: [
                          // Synchronized double chart layout
                          Column(
                            children: [
                              // 1. Line Chart (Price)
                              Expanded(
                                flex: 3,
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(horizontal: 12.0),
                                  child: LineChart(
                                    LineChartData(
                                      gridData: FlGridData(
                                        show: true,
                                        drawVerticalLine: true,
                                        drawHorizontalLine: true,
                                        getDrawingHorizontalLine: (_) => FlLine(color: binanceBorder.withOpacity(0.4), strokeWidth: 0.5),
                                        getDrawingVerticalLine: (_) => FlLine(color: binanceBorder.withOpacity(0.4), strokeWidth: 0.5),
                                      ),
                                      titlesData: const FlTitlesData(show: false),
                                      borderData: FlBorderData(show: false),
                                      minX: 0,
                                      maxX: finalHistory.length.toDouble() - 1,
                                      minY: minPrice - (priceRange * 0.05),
                                      maxY: maxPrice + (priceRange * 0.05),
                                      extraLinesData: ExtraLinesData(
                                        horizontalLines: [
                                          HorizontalLine(
                                            y: price,
                                            color: trendColor.withOpacity(0.5),
                                            strokeWidth: 1,
                                            dashArray: [4, 4],
                                            label: HorizontalLineLabel(
                                              show: true,
                                              alignment: Alignment.topRight,
                                              style: GoogleFonts.inter(
                                                color: trendColor,
                                                fontSize: 9,
                                                fontWeight: FontWeight.bold,
                                                backgroundColor: binancePanel,
                                              ),
                                              labelResolver: (line) => ' ₹${price.toStringAsFixed(2)}',
                                            ),
                                          ),
                                        ],
                                      ),
                                      lineBarsData: [
                                        LineChartBarData(
                                          spots: finalHistory
                                              .asMap()
                                              .entries
                                              .map((e) => FlSpot(e.key.toDouble(), e.value))
                                              .toList(),
                                          isCurved: true,
                                          color: trendColor,
                                          barWidth: 2,
                                          dotData: const FlDotData(show: false),
                                          belowBarData: BarAreaData(
                                            show: true,
                                            gradient: LinearGradient(
                                              begin: Alignment.topCenter,
                                              end: Alignment.bottomCenter,
                                              colors: [
                                                trendColor.withOpacity(0.18),
                                                trendColor.withOpacity(0.00),
                                              ],
                                            ),
                                          ),
                                        ),
                                        // Indicator Line MA overlay
                                        if (_activeIndicator == 'MA')
                                          LineChartBarData(
                                            spots: finalHistory.asMap().entries.map((e) {
                                              int idx = e.key;
                                              double ma = 0.0;
                                              int count = 0;
                                              for (int k = math.max(0, idx - 4); k <= idx; k++) {
                                                ma += finalHistory[k];
                                                count++;
                                              }
                                              return FlSpot(idx.toDouble(), ma / count);
                                            }).toList(),
                                            isCurved: true,
                                            color: Colors.amberAccent,
                                            barWidth: 1,
                                            dotData: const FlDotData(show: false),
                                          ),
                                        // Indicator Line EMA overlay
                                        if (_activeIndicator == 'EMA')
                                          LineChartBarData(
                                            spots: finalHistory.asMap().entries.map((e) {
                                              int idx = e.key;
                                              double ema = finalHistory[0];
                                              double k = 2 / (5 + 1);
                                              for (int j = 1; j <= idx; j++) {
                                                ema = finalHistory[j] * k + ema * (1 - k);
                                              }
                                              return FlSpot(idx.toDouble(), ema);
                                            }).toList(),
                                            isCurved: true,
                                            color: Colors.purpleAccent,
                                            barWidth: 1,
                                            dotData: const FlDotData(show: false),
                                          ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 8),
                              // 2. Volume Bar Chart
                              SizedBox(
                                height: 50,
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(horizontal: 12.0),
                                  child: BarChart(
                                    BarChartData(
                                      gridData: const FlGridData(show: false),
                                      titlesData: const FlTitlesData(show: false),
                                      borderData: FlBorderData(show: false),
                                      barGroups: finalHistory.asMap().entries.map((e) {
                                        final idx = e.key;
                                        final val = e.value;
                                        final isUpBar = idx == 0 ? isUp : val >= finalHistory[idx - 1];
                                        final volValue = (val * 12.3) % 200 + 40;
                                        return BarChartGroupData(
                                          x: idx,
                                          barRods: [
                                            BarChartRodData(
                                              toY: volValue,
                                              color: isUpBar ? binanceGreen.withOpacity(0.6) : binanceRed.withOpacity(0.6),
                                              width: 3,
                                              borderRadius: BorderRadius.circular(1),
                                            ),
                                          ],
                                        );
                                      }).toList(),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                          // Float tag on indicator
                          if (_activeIndicator != 'None')
                            Positioned(
                              top: 8,
                              left: 16,
                              child: Text(
                                '${_activeIndicator}(5): ${price.toStringAsFixed(2)}',
                                style: GoogleFonts.inter(
                                  color: _activeIndicator == 'MA' ? Colors.amberAccent : Colors.purpleAccent,
                                  fontSize: 9,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),

                    // Return Percentages Box
                    Container(
                      color: binancePanel,
                      padding: const EdgeInsets.all(16),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          _buildReturnColumn('1 Month', '+4.61%', binanceGreen),
                          _buildReturnColumn('3 Month', '+12.43%', binanceGreen),
                          _buildReturnColumn('1 Year', '+28.91%', binanceGreen),
                          _buildReturnColumn('All Time', '+184.20%', binanceGreen),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),

                    // Order Book (Bids/Asks) + Volume Pressure Bar
                    Container(
                      color: binancePanel,
                      padding: const EdgeInsets.all(16.0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          // Header title
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                'Order Book',
                                style: GoogleFonts.outfit(color: binanceTextPrimary, fontWeight: FontWeight.bold, fontSize: 14),
                              ),
                              Text(
                                'Depth: 5 levels',
                                style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 11),
                              ),
                            ],
                          ),
                          const SizedBox(height: 16),

                          // Bids and Asks columns side by side
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              // 1. BUY Bids Column (Green)
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Padding(
                                      padding: const EdgeInsets.only(bottom: 8.0),
                                      child: Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          Text('Bid Price(INR)', style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 10)),
                                          Text('Amount', style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 10)),
                                        ],
                                      ),
                                    ),
                                    ...List.generate(bids.length, (index) {
                                      final bid = bids[index];
                                      final bidPriceVal = bid['price'] as double;
                                      final bidSizeVal = bid['size'] as double;
                                      final depthPct = (bidSizeVal / 1000.0).clamp(0.1, 0.9);

                                      return Stack(
                                        alignment: Alignment.centerLeft,
                                        children: [
                                          // Depth shading background (right aligned color fill effect)
                                          Align(
                                            alignment: Alignment.centerRight,
                                            child: FractionallySizedBox(
                                              widthFactor: depthPct,
                                              child: Container(
                                                height: 22,
                                                color: binanceGreen.withOpacity(0.08),
                                              ),
                                            ),
                                          ),
                                          Padding(
                                            padding: const EdgeInsets.symmetric(vertical: 4.0, horizontal: 4.0),
                                            child: Row(
                                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                              children: [
                                                Text(
                                                  bidPriceVal.toStringAsFixed(2),
                                                  style: GoogleFonts.inter(color: binanceGreen, fontWeight: FontWeight.bold, fontSize: 11),
                                                ),
                                                Text(
                                                  bidSizeVal.toStringAsFixed(0),
                                                  style: GoogleFonts.inter(color: binanceTextPrimary, fontSize: 11),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ],
                                      );
                                    }),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 16),
                              // 2. SELL Asks Column (Red)
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Padding(
                                      padding: const EdgeInsets.only(bottom: 8.0),
                                      child: Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          Text('Ask Price(INR)', style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 10)),
                                          Text('Amount', style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 10)),
                                        ],
                                      ),
                                    ),
                                    ...List.generate(asks.length, (index) {
                                      final ask = asks[index];
                                      final askPriceVal = ask['price'] as double;
                                      final askSizeVal = ask['size'] as double;
                                      final depthPct = (askSizeVal / 1000.0).clamp(0.1, 0.9);

                                      return Stack(
                                        alignment: Alignment.centerLeft,
                                        children: [
                                          // Depth shading background
                                          Align(
                                            alignment: Alignment.centerRight,
                                            child: FractionallySizedBox(
                                              widthFactor: depthPct,
                                              child: Container(
                                                height: 22,
                                                color: binanceRed.withOpacity(0.08),
                                              ),
                                            ),
                                          ),
                                          Padding(
                                            padding: const EdgeInsets.symmetric(vertical: 4.0, horizontal: 4.0),
                                            child: Row(
                                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                              children: [
                                                Text(
                                                  askPriceVal.toStringAsFixed(2),
                                                  style: GoogleFonts.inter(color: binanceRed, fontWeight: FontWeight.bold, fontSize: 11),
                                                ),
                                                Text(
                                                  askSizeVal.toStringAsFixed(0),
                                                  style: GoogleFonts.inter(color: binanceTextPrimary, fontSize: 11),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ],
                                      );
                                    }),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 16),

                          // Volume Pressure Ratio Bar
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    'Buy ${buyPressure.toStringAsFixed(1)}%',
                                    style: GoogleFonts.inter(color: binanceGreen, fontSize: 10, fontWeight: FontWeight.bold),
                                  ),
                                  Text(
                                    'Sell ${(100.0 - buyPressure).toStringAsFixed(1)}%',
                                    style: GoogleFonts.inter(color: binanceRed, fontSize: 10, fontWeight: FontWeight.bold),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(2),
                                child: Container(
                                  height: 4,
                                  color: binanceRed,
                                  child: Row(
                                    children: [
                                      Expanded(
                                        flex: buyPressure.round(),
                                        child: Container(color: binanceGreen),
                                      ),
                                      Expanded(
                                        flex: (100.0 - buyPressure).round(),
                                        child: Container(color: Colors.transparent),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 20),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 12.0),
        decoration: BoxDecoration(
          color: binancePanel,
          border: Border(top: BorderSide(color: binanceBorder)),
        ),
        child: Row(
          children: [
            // More utility icons
            IconButton(
              icon: Icon(Icons.tune, color: binanceTextSecondary, size: 20),
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(),
              onPressed: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Technical Chart Settings Opened')),
                );
              },
            ),
            const SizedBox(width: 14),
            IconButton(
              icon: Icon(Icons.share, color: binanceTextSecondary, size: 20),
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(),
              onPressed: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Share snapshot generated!')),
                );
              },
            ),
            const SizedBox(width: 20),
            // Founder Strategic Analysis premium button
            Expanded(
              child: Container(
                height: 40,
                child: ElevatedButton(
                  onPressed: () => _showAnalysisModal(context, ticker),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFF0B90B), // premium gold
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
                    padding: EdgeInsets.zero,
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.analytics, size: 16, color: Colors.black),
                      const SizedBox(width: 8),
                      Text(
                        'Founder Strategic Analysis',
                        style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.bold, color: Colors.black),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMiniStat(String label, String value) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 10),
        ),
        const SizedBox(width: 16),
        Text(
          value,
          style: GoogleFonts.inter(color: binanceTextPrimary, fontSize: 10, fontWeight: FontWeight.w600),
        ),
      ],
    );
  }

  Widget _buildReturnColumn(String label, String val, Color col) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: GoogleFonts.inter(color: binanceTextSecondary, fontSize: 10),
        ),
        const SizedBox(height: 4),
        Text(
          val,
          style: GoogleFonts.inter(color: col, fontSize: 12, fontWeight: FontWeight.bold),
        ),
      ],
    );
  }
}

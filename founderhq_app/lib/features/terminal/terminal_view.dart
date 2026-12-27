import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/market_provider.dart';
import 'stock_detail_view.dart';
import 'tradingview_widgets.dart';
import '../../shared/glass_card.dart';

class TerminalView extends ConsumerStatefulWidget {
  const TerminalView({Key? key}) : super(key: key);

  @override
  ConsumerState<TerminalView> createState() => _TerminalViewState();
}

class _TerminalViewState extends ConsumerState<TerminalView> {
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';
  String _activeSector = 'All';
  final Set<String> _favorites = {'XAU', 'BINANCE:BTCUSDT', 'AAPL'};
  
  String? _sortField;
  bool _sortAscending = false;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _toggleFavorite(String ticker) {
    setState(() {
      if (_favorites.contains(ticker)) {
        _favorites.remove(ticker);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Removed $ticker from Watchlist'), duration: const Duration(seconds: 1)),
        );
      } else {
        _favorites.add(ticker);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Added $ticker to Watchlist'), duration: const Duration(seconds: 1)),
        );
      }
    });
  }

  void _handleSort(String field) {
    setState(() {
      if (_sortField == field) {
        _sortAscending = !_sortAscending;
      } else {
        _sortField = field;
        _sortAscending = false;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final liveMarketAsync = ref.watch(marketLiveSnapshotProvider);
    final initialStocksAsync = ref.watch(marketStocksProvider);

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        iconTheme: IconThemeData(color: AppTheme.textPrimary),
        automaticallyImplyLeading: false,
        leadingWidth: MediaQuery.of(context).size.width < 800 ? 56 : 0,
        leading: MediaQuery.of(context).size.width < 800 ? const SizedBox.shrink() : null,
        titleSpacing: MediaQuery.of(context).size.width < 800 ? 4 : 20,
        centerTitle: false,
        title: Row(
          children: [
            Text(
              'Supercharts Terminal',
              style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 19),
            ),
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
              decoration: BoxDecoration(
                color: tvUpColor.withOpacity(0.16),
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                'LIVE',
                style: GoogleFonts.jetBrainsMono(color: tvUpColor, fontSize: 9, fontWeight: FontWeight.w800),
              ),
            ),
          ],
        ),
      ),
      body: GlowingBackground(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // TradingView-style Quick Ticker Strip
            SizedBox(
              height: 36,
              child: Builder(builder: (context) {
                final stripStocks = liveMarketAsync.hasValue
                    ? List<Map<String, dynamic>>.from(liveMarketAsync.value?['stocks'] ?? [])
                    : initialStocksAsync.hasValue
                        ? List<Map<String, dynamic>>.from(initialStocksAsync.value ?? [])
                        : <Map<String, dynamic>>[];
                if (stripStocks.isEmpty) return const SizedBox.shrink();
                return ListView.builder(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  itemCount: stripStocks.length.clamp(0, 12),
                  itemBuilder: (context, idx) {
                    final s = stripStocks[idx];
                    final up = (s['change_pct'] as num? ?? 0) >= 0;
                    final col = up ? tvUpColor : tvDownColor;
                    final pr = (s['price'] as num? ?? 0).toDouble();
                    return GestureDetector(
                      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => StockDetailView(stock: s))),
                      child: Container(
                        margin: const EdgeInsets.only(right: 8),
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        decoration: BoxDecoration(
                          color: AppTheme.darkCard,
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Row(
                          children: [
                            Text(
                              (s['name'] ?? s['ticker']).toString(),
                              style: GoogleFonts.inter(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
                            ),
                            const SizedBox(width: 6),
                            Text(
                              fmtSpot(pr, s['category']?.toString()),
                              style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.textSecondary),
                            ),
                            const SizedBox(width: 5),
                            Text(
                              '${up ? '+' : ''}${(s['change_pct'] as num? ?? 0).toStringAsFixed(2)}%',
                              style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: col),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                );
              }),
            ),
            const SizedBox(height: 6),
            // Search Bar
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 8.0),
              child: Container(
                height: 48,
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: TextField(
                  controller: _searchController,
                  onChanged: (val) => setState(() => _searchQuery = val.trim().toLowerCase()),
                  style: TextStyle(color: AppTheme.textPrimary, fontSize: 13),
                  decoration: InputDecoration(
                    icon: Icon(Icons.search, color: AppTheme.textSecondary, size: 18),
                    hintText: 'Search tickers...',
                    hintStyle: TextStyle(color: AppTheme.textSecondary, fontSize: 13),
                    border: InputBorder.none,
                    isDense: true,
                  ),
                ),
              ),
            ),

            // Sector Chips
            SizedBox(
              height: 42,
              child: ListView(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                scrollDirection: Axis.horizontal,
                children: [
                  'All',
                  'Favorites',
                  'Materials',
                  'Stocks',
                  'Forex',
                  'Crypto',
                  'Indices'
                ].map((sector) {
                  final isSelected = _activeSector == sector;
                  return GestureDetector(
                    onTap: () => setState(() => _activeSector = sector),
                    child: Container(
                      margin: const EdgeInsets.only(right: 8),
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
                      decoration: BoxDecoration(
                        color: isSelected ? AppTheme.gold : AppTheme.darkCard,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: isSelected ? Colors.transparent : AppTheme.darkBorder),
                      ),
                      child: Center(
                        child: Text(
                          sector,
                          style: GoogleFonts.inter(
                            color: isSelected ? Colors.white : AppTheme.textSecondary,
                            fontWeight: isSelected ? FontWeight.bold : FontWeight.w600,
                            fontSize: 12,
                          ),
                        ),
                      ),
                    ),
                  );
                }).toList(),
              ),
            ),
            const SizedBox(height: 14),

            // Headers Row
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 6.0),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    flex: 4,
                    child: InkWell(
                      onTap: () => _handleSort('name'),
                      child: Row(
                        children: [
                          Text('Asset', style: TextStyle(color: AppTheme.textSecondary, fontSize: 10, fontWeight: FontWeight.bold)),
                          if (_sortField == 'name') Icon(_sortAscending ? Icons.arrow_upward : Icons.arrow_downward, size: 10, color: AppTheme.textPrimary),
                        ],
                      ),
                    ),
                  ),
                  Expanded(
                    flex: 3,
                    child: InkWell(
                      onTap: () => _handleSort('price'),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          Text('Price', style: TextStyle(color: AppTheme.textSecondary, fontSize: 10, fontWeight: FontWeight.bold)),
                          if (_sortField == 'price') Icon(_sortAscending ? Icons.arrow_upward : Icons.arrow_downward, size: 10, color: AppTheme.textPrimary),
                        ],
                      ),
                    ),
                  ),
                  Expanded(
                    flex: 3,
                    child: InkWell(
                      onTap: () => _handleSort('change'),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          Text('Change', style: TextStyle(color: AppTheme.textSecondary, fontSize: 10, fontWeight: FontWeight.bold)),
                          if (_sortField == 'change') Icon(_sortAscending ? Icons.arrow_upward : Icons.arrow_downward, size: 10, color: AppTheme.textPrimary),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),

            // Market List
            Expanded(
              child: liveMarketAsync.when(
                data: (liveData) {
                  final List<Map<String, dynamic>> stocks = List<Map<String, dynamic>>.from(liveData['stocks'] ?? []);
                  if (stocks.isEmpty) return _buildInitialView(initialStocksAsync);
                  return _buildMarketList(stocks);
                },
                loading: () => _buildInitialView(initialStocksAsync),
                error: (err, stack) => _buildInitialView(initialStocksAsync),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildInitialView(AsyncValue<List<dynamic>> initialStocksAsync) {
    return initialStocksAsync.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppTheme.techBlue)),
      error: (err, stack) => Center(child: Text('Failed to load market data', style: TextStyle(color: AppTheme.textSecondary))),
      data: (stocksList) => _buildMarketList(List<Map<String, dynamic>>.from(stocksList)),
    );
  }

  Widget _buildMarketList(List<Map<String, dynamic>> stocks) {
    final historyMap = ref.watch(stockHistoryProvider);

    // 1. Sector filtering
    List<Map<String, dynamic>> filtered = stocks;
    if (_activeSector == 'Favorites') {
      filtered = stocks.where((s) => _favorites.contains(s['ticker'])).toList();
    } else if (_activeSector != 'All') {
      filtered = stocks.where((s) => s['category']?.toString().toLowerCase() == _activeSector.toLowerCase()).toList();
    }

    // 2. Search filtering
    if (_searchQuery.isNotEmpty) {
      filtered = filtered.where((s) {
        final ticker = (s['ticker'] ?? '').toString().toLowerCase();
        final name = (s['name'] ?? ticker).toString().toLowerCase();
        return ticker.contains(_searchQuery) || name.contains(_searchQuery);
      }).toList();
    }

    // 3. Sorting
    if (_sortField != null) {
      filtered.sort((a, b) {
        dynamic aVal;
        dynamic bVal;
        if (_sortField == 'name') {
          aVal = a['name'] ?? a['ticker'] ?? '';
          bVal = b['name'] ?? b['ticker'] ?? '';
        } else if (_sortField == 'price') {
          aVal = (a['price'] ?? 0.0).toDouble();
          bVal = (b['price'] ?? 0.0).toDouble();
        } else if (_sortField == 'change') {
          aVal = (a['change_pct'] ?? 0.0).toDouble();
          bVal = (b['change_pct'] ?? 0.0).toDouble();
        }

        if (_sortAscending) {
          return aVal.compareTo(bVal);
        } else {
          return bVal.compareTo(aVal);
        }
      });
    }

    if (filtered.isEmpty) {
      return RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(marketLiveSnapshotProvider);
          ref.invalidate(marketStocksProvider);
          await ref.read(marketLiveSnapshotProvider.future).catchError((_){});
          await ref.read(marketStocksProvider.future).catchError((_){});
        },
        color: AppTheme.textPrimary,
        backgroundColor: AppTheme.darkCard,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            SizedBox(
              height: MediaQuery.of(context).size.height * 0.5,
              child: Center(
                child: Text('No assets match filters.', style: TextStyle(color: AppTheme.textSecondary)),
              ),
            ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(marketLiveSnapshotProvider);
        ref.invalidate(marketStocksProvider);
        await ref.read(marketLiveSnapshotProvider.future).catchError((_){});
        await ref.read(marketStocksProvider.future).catchError((_){});
      },
      color: AppTheme.textPrimary,
      backgroundColor: AppTheme.darkCard,
      child: ListView.builder(
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
        itemCount: filtered.length,
        itemBuilder: (context, index) {
          final stock = filtered[index];
          final ticker = stock['ticker'] ?? 'Unknown';
          final isFav = _favorites.contains(ticker);
          final price = (stock['price'] ?? 0.0).toDouble();
          final history = historyMap[ticker] ?? [price];
          
          return _StockListTile(
            stock: stock,
            isFav: isFav,
            history: history,
            onFavoriteToggle: () => _toggleFavorite(ticker),
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => StockDetailView(stock: stock)),
              );
            },
          );
        },
      ),
    );
  }
}

class _StockListTile extends StatelessWidget {
  final Map<String, dynamic> stock;
  final bool isFav;
  final List<double> history;
  final VoidCallback onFavoriteToggle;
  final VoidCallback onTap;

  const _StockListTile({
    required this.stock,
    required this.isFav,
    required this.history,
    required this.onFavoriteToggle,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final ticker = stock['ticker'] ?? '';
    final name = stock['name'] ?? ticker;
    final price = (stock['price'] ?? 0.0).toDouble();
    final pctChange = (stock['change_pct'] ?? 0.0).toDouble();
    final isUp = pctChange >= 0;
    final trendColor = isUp ? AppTheme.successGreen : Colors.redAccent;
    final sign = isUp ? '+' : '';

    List<double> finalHistory = history;
    if (finalHistory.length < 2) {
      finalHistory = [price * 0.99, price];
    }

    final List<FlSpot> sparkPoints = finalHistory
        .asMap()
        .entries
        .map((e) => FlSpot(e.key.toDouble(), e.value))
        .toList();

    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppTheme.darkCard,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Row(
          children: [
            IconButton(
              icon: Icon(
                isFav ? Icons.star : Icons.star_border,
                color: isFav ? Colors.amberAccent : AppTheme.textTertiary,
                size: 18,
              ),
              onPressed: onFavoriteToggle,
            ),
            
            Expanded(
              flex: 4,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    name,
                    style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 13, color: AppTheme.textPrimary),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  Text(ticker, style: TextStyle(color: AppTheme.textSecondary, fontSize: 10, fontWeight: FontWeight.w500)),
                ],
              ),
            ),
            
            Expanded(
              flex: 3,
              child: SizedBox(
                height: 28,
                child: LineChart(
                  LineChartData(
                    gridData: const FlGridData(show: false),
                    titlesData: const FlTitlesData(show: false),
                    borderData: FlBorderData(show: false),
                    lineBarsData: [
                      LineChartBarData(
                        spots: sparkPoints,
                        isCurved: true,
                        color: trendColor,
                        barWidth: 1.5,
                        dotData: const FlDotData(show: false),
                        belowBarData: BarAreaData(show: false),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            
            Expanded(
              flex: 3,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    '\$${price.toStringAsFixed(2)}',
                    style: GoogleFonts.outfit(fontWeight: FontWeight.w900, fontSize: 13, color: AppTheme.textPrimary),
                  ),
                  const SizedBox(height: 2),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: trendColor.withOpacity(0.15),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      '$sign${pctChange.toStringAsFixed(1)}%',
                      style: TextStyle(color: trendColor, fontWeight: FontWeight.bold, fontSize: 9),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:pie_chart/pie_chart.dart' as pie;
import '../../core/theme/app_theme.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/campaign_provider.dart';
import '../../core/providers/market_provider.dart';
import '../../shared/glass_card.dart';
import '../terminal/stock_detail_view.dart';

class PortfolioView extends ConsumerStatefulWidget {
  const PortfolioView({Key? key}) : super(key: key);

  @override
  ConsumerState<PortfolioView> createState() => _PortfolioViewState();
}

class _PortfolioViewState extends ConsumerState<PortfolioView> {
  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final user = authState.user;
    final userId = user?['id']?.toString() ?? user?['_id']?.toString() ?? '';
    final userName = user?['name'] ?? 'Founder';

    final portfolioAsync = ref.watch(userHoldingsProvider);
    final liveSnapshot = ref.watch(marketLiveSnapshotProvider);
    final campaignsAsync = ref.watch(campaignsListProvider);

    if (portfolioAsync.isLoading || campaignsAsync.isLoading) {
      return const Scaffold(
        backgroundColor: Colors.black,
        body: Center(child: CircularProgressIndicator(color: Colors.white)),
      );
    }

    if (portfolioAsync.hasError) {
      return Scaffold(
        backgroundColor: Colors.black,
        body: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(userHoldingsProvider);
            ref.invalidate(campaignsListProvider);
            await ref.read(userHoldingsProvider.future).catchError((_){});
            await ref.read(campaignsListProvider.future).catchError((_){});
          },
          color: Colors.white,
          backgroundColor: const Color(0xFF0C0C0E),
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              SizedBox(
                height: MediaQuery.of(context).size.height * 0.8,
                child: Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24.0),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text('Error loading portfolio: ${portfolioAsync.error}', style: const TextStyle(color: Colors.redAccent)),
                        const SizedBox(height: 12),
                        const Text('Pull down to retry', style: TextStyle(color: Colors.white30, fontSize: 11)),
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

    final portfolio = portfolioAsync.value!;
    final holdings = portfolio.holdings;

    // 1. Stock price helper
    double getStockPrice(String ticker) {
      if (liveSnapshot.hasValue) {
        final List stocks = liveSnapshot.value?['stocks'] ?? [];
        Map<String, dynamic>? found;
        for (final s in stocks) {
          if (s is Map && s['ticker'] == ticker) {
            found = s as Map<String, dynamic>;
            break;
          }
        }
        if (found != null) return (found['price'] ?? 0.0).toDouble();
      }
      final bases = {
        "PAYTM": 520.0,
        "ZOMATO": 205.0,
        "SWIGGY": 420.0,
        "NYKAA": 170.0,
        "POLICYBAZAAR": 890.0,
        "DELHIVERY": 390.0,
        "MAPMYINDIA": 1750.0,
        "IDEAFORGE": 680.0,
      };
      return bases[ticker] ?? 100.0;
    }

    // 2. Calculations
    double totalStockCost = 0.0;
    double totalStockValue = 0.0;
    
    final stockHoldingsList = <Map<String, dynamic>>[];
    holdings.forEach((ticker, h) {
      final currentPrice = getStockPrice(ticker);
      final cost = h.shares * h.avgBuyPrice;
      final val = h.shares * currentPrice;
      totalStockCost += cost;
      totalStockValue += val;
      
      stockHoldingsList.add({
        'ticker': ticker,
        'shares': h.shares,
        'avgBuyPrice': h.avgBuyPrice,
        'currentPrice': currentPrice,
        'cost': cost,
        'value': val,
        'pl': val - cost,
        'plPct': cost > 0 ? ((val - cost) / cost) * 100.0 : 0.0,
      });
    });

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        iconTheme: const IconThemeData(color: Colors.white),
        automaticallyImplyLeading: false,
        leadingWidth: MediaQuery.of(context).size.width < 800 ? 56 : 0,
        leading: MediaQuery.of(context).size.width < 800 ? const SizedBox.shrink() : null,
        titleSpacing: MediaQuery.of(context).size.width < 800 ? 4 : 20,
        centerTitle: false,
        title: Text(
          'My Portfolio',
          style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 21),
        ),
      ),
      body: GlowingBackground(
        child: campaignsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator(color: AppTheme.techBlue)),
          error: (err, stack) => Center(child: Text('Error loading portfolio: $err', style: const TextStyle(color: Colors.redAccent))),
          data: (campaigns) {
            // Filter campaigns where user has invested
            final myInvestments = campaigns.where((c) {
              final List investmentsList = c['investments'] as List? ?? [];
              return investmentsList.any((inv) => inv['investor_id']?.toString() == userId);
            }).toList();

            double totalCampaignInvested = 0.0;
            final campaignInvestmentsList = <Map<String, dynamic>>[];
            for (final c in myInvestments) {
              final totalInvested = (c['investments'] as List)
                  .where((inv) => inv['investor_id']?.toString() == userId)
                  .fold(0.0, (sum, inv) => sum + (inv['amount'] ?? 0.0).toDouble());
              totalCampaignInvested += totalInvested;
              campaignInvestmentsList.add({
                'title': c['title'] ?? 'Venture',
                'status': c['status'] ?? 'active',
                'amount': totalInvested,
                'campaign': c,
              });
            }

            // Filter campaigns where user is founder/shareholder
            final myCompanies = campaigns.where((c) {
              final isOwner = c['owner_id']?.toString() == userId;
              final List shareholdersList = c['shareholders'] as List? ?? [];
              final isShareholder = shareholdersList.any((sh) => sh['name']?.toString() == userName);
              return isOwner || isShareholder;
            }).toList();

            double totalShareholdingValue = 0.0;
            final companyShareholdingsList = <Map<String, dynamic>>[];
            for (final c in myCompanies) {
              final isOwner = c['owner_id']?.toString() == userId;
              final List shareholdersList = c['shareholders'] as List? ?? [];
              Map<String, dynamic>? shEntry;
              for (final sh in shareholdersList) {
                if (sh is Map && sh['name']?.toString() == userName) {
                  shEntry = sh as Map<String, dynamic>;
                  break;
                }
              }
              
              double equityPct = 100.0 - (c['equity_offered'] ?? 0.0);
              if (shEntry != null) {
                equityPct = (shEntry['equity'] ?? 0.0).toDouble();
              } else if (!isOwner) {
                equityPct = 0.0;
              }

              double equityOffered = (c['equity_offered'] ?? 0.0).toDouble();
              double goal = (c['funding_goal'] ?? 10000000.0).toDouble();
              double valuation = equityOffered > 0 ? (goal / (equityOffered / 100.0)) : 100000000.0;
              double estimatedValue = valuation * (equityPct / 100.0);
              totalShareholdingValue += estimatedValue;

              companyShareholdingsList.add({
                'title': c['title'] ?? 'My Startup',
                'role': isOwner ? 'Founder / Owner' : (shEntry?['role'] ?? 'Shareholder'),
                'equity': equityPct,
                'valuation': estimatedValue,
              });
            }

            // KPIs
            final double netPortfolioValue = totalStockValue + totalCampaignInvested + totalShareholdingValue + portfolio.cashBalance;
            final double totalInvestedCapital = totalStockCost + totalCampaignInvested;
            final double totalGainLoss = (totalStockValue - totalStockCost) + portfolio.realizedPnL;
            final double totalGainLossPct = totalStockCost > 0 
                ? (totalGainLoss / totalStockCost) * 100.0 
                : (portfolio.realizedPnL / 1000000.0) * 100.0;

            // Pie chart data
            final dataMap = <String, double>{
              if (totalStockValue > 0) "Stocks": totalStockValue,
              if (totalCampaignInvested > 0) "Escrow Bids": totalCampaignInvested,
              if (totalShareholdingValue > 0) "Org Equity": totalShareholdingValue,
              "Cash Balance": portfolio.cashBalance,
            };
            
            if (dataMap.isEmpty) {
              dataMap["Empty Portfolio"] = 1.0;
            }

            final colorList = <Color>[
              AppTheme.techBlue,
              AppTheme.successGreen,
              Colors.purpleAccent,
              Colors.white24,
              Colors.grey[700]!,
            ];

            return RefreshIndicator(
              onRefresh: () async {
                ref.invalidate(userHoldingsProvider);
                ref.invalidate(marketLiveSnapshotProvider);
                ref.invalidate(campaignsListProvider);
                await ref.read(userHoldingsProvider.future).catchError((_){});
                await ref.read(marketLiveSnapshotProvider.future).catchError((_){});
                await ref.read(campaignsListProvider.future).catchError((_){});
              },
              color: Colors.white,
              backgroundColor: const Color(0xFF0C0C0E),
              child: SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 12.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                  // ── BENTO GRID 1: Portfolio value large card ──
                  _buildKPICard(
                    title: 'NET PORTFOLIO VALUE',
                    value: '₹${netPortfolioValue.toStringAsFixed(0)}',
                    subtitle: 'Est. Equity + Liquid Assets',
                    icon: Icons.account_balance_wallet,
                  ),
                  const SizedBox(height: 14),

                  // ── BENTO GRID 2: Invested Capital & P&L Side by Side ──
                  Row(
                    children: [
                      Expanded(
                        child: _buildKPICard(
                          title: 'INVESTED CAPITAL',
                          value: '₹${totalInvestedCapital.toStringAsFixed(0)}',
                          subtitle: 'Stocks + Escrow Bids',
                          icon: Icons.payments_outlined,
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: _buildKPICard(
                          title: 'STOCK P&L',
                          value: '${totalGainLoss >= 0 ? '+' : ''}₹${totalGainLoss.toStringAsFixed(0)}',
                          subtitle: '${totalGainLossPct >= 0 ? '+' : ''}${totalGainLossPct.toStringAsFixed(1)}%',
                          icon: Icons.trending_up,
                          iconColor: totalGainLoss >= 0 ? AppTheme.successGreen : Colors.redAccent,
                          valueColor: totalGainLoss >= 0 ? AppTheme.successGreen : Colors.redAccent,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),

                  // ── BENTO GRID 3: Asset Allocation Pie Chart ──
                  GlassCard(
                    padding: 20,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Asset Allocation',
                          style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                        const SizedBox(height: 20),
                        pie.PieChart(
                          dataMap: dataMap,
                          animationDuration: const Duration(milliseconds: 500),
                          chartRadius: MediaQuery.of(context).size.width / 3.2,
                          colorList: colorList,
                          initialAngleInDegree: 0,
                          chartType: pie.ChartType.ring,
                          ringStrokeWidth: 14,
                          legendOptions: const pie.LegendOptions(
                            showLegendsInRow: true,
                            legendPosition: pie.LegendPosition.bottom,
                            showLegends: true,
                            legendTextStyle: TextStyle(fontWeight: FontWeight.bold, color: const Color(0xFFA1A1AA), fontSize: 10),
                          ),
                          chartValuesOptions: const pie.ChartValuesOptions(
                            showChartValueBackground: false,
                            showChartValues: true,
                            showChartValuesInPercentage: true,
                            showChartValuesOutside: true,
                            decimalPlaces: 1,
                            chartValueStyle: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 9),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 24),

                  // ── BENTO GRID 4: Stocks Portfolio Section ──
                  _buildSectionTitle(title: 'Bought Stocks', count: stockHoldingsList.length),

                  if (stockHoldingsList.isEmpty)
                    _buildEmptyState('No stocks owned. Buy stocks from the Terminal Desk.')
                  else
                    ...stockHoldingsList.map((s) {
                      final ticker = s['ticker'].toString();
                      Map<String, dynamic>? foundStock;
                      if (liveSnapshot.hasValue) {
                        final List stocks = liveSnapshot.value?['stocks'] ?? [];
                        for (final st in stocks) {
                          if (st is Map && st['ticker'] == ticker) {
                            foundStock = Map<String, dynamic>.from(st);
                            break;
                          }
                        }
                      }
                      final stockObj = foundStock ?? {
                        'ticker': ticker,
                        'name': ticker,
                        'price': getStockPrice(ticker),
                        'change': 0.0,
                        'change_pct': 0.0,
                      };
                      return _buildStockCard(context, s, stockObj);
                    }),
                  const SizedBox(height: 24),

                  // ── BENTO GRID 5: Escrow Investments Section ──
                  _buildSectionTitle(title: 'Venture Escrow Investments', count: campaignInvestmentsList.length),
                  if (campaignInvestmentsList.isEmpty)
                    _buildEmptyState('No startup investments. Lock Escrow Bids from the Funding Vault.')
                  else
                    ...campaignInvestmentsList.map((i) => _buildInvestmentCard(i)),
                  const SizedBox(height: 24),

                  // ── BENTO GRID 6: Internal Corporate Shareholdings ──
                  _buildSectionTitle(title: 'My Corporate Shareholdings', count: companyShareholdingsList.length),
                  if (companyShareholdingsList.isEmpty)
                    _buildEmptyState('No corporate equity registered in the MCA directory.')
                  else
                    ...companyShareholdingsList.map((c) => _buildShareholdingCard(c)),
                ],
              ),
            ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildSectionTitle({required String title, required int count}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            title,
            style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
            decoration: BoxDecoration(
              color: Colors.white.withOpacity(0.08),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Text(
              '$count',
              style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Color(0xFFA1A1AA)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState(String text) {
    return GlassCard(
      padding: 16,
      child: Center(
        child: Text(
          text,
          style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 11),
          textAlign: TextAlign.center,
        ),
      ),
    );
  }

  Widget _buildKPICard({
    required String title,
    required String value,
    required String subtitle,
    required IconData icon,
    Color? iconColor,
    Color? valueColor,
  }) {
    return GlassCard(
      padding: 16,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                title,
                style: GoogleFonts.inter(
                  color: const Color(0xFFA1A1AA),
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 1.0,
                ),
              ),
              Icon(
                icon,
                color: iconColor ?? Colors.white38,
                size: 16,
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            value,
            style: GoogleFonts.outfit(
              color: valueColor ?? Colors.white,
              fontSize: 20,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            subtitle,
            style: const TextStyle(
              color: const Color(0xFF94A3B8),
              fontSize: 10,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStockCard(BuildContext context, Map<String, dynamic> s, Map<String, dynamic> stockObj) {
    final double pl = s['pl'];
    final double plPct = s['plPct'];
    final bool isUp = pl >= 0;

    return GestureDetector(
      onTap: () {
        Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => StockDetailView(stock: stockObj)),
        );
      },
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppTheme.darkCard,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Expanded(
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 16,
                    backgroundColor: Colors.white.withOpacity(0.1),
                    child: Text(
                      s['ticker'].toString().substring(0, min(3, s['ticker'].toString().length)),
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 9),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          s['ticker'],
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.white),
                        ),
                        Text(
                          '${s['shares']} shares · Avg ₹${s['avgBuyPrice'].toStringAsFixed(1)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 10),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  '₹${s['value'].toStringAsFixed(1)}',
                  style: GoogleFonts.outfit(fontWeight: FontWeight.w900, fontSize: 13, color: Colors.white),
                ),
                Text(
                  '${isUp ? '+' : ''}₹${pl.toStringAsFixed(1)} (${isUp ? '+' : ''}${plPct.toStringAsFixed(1)}%)',
                  style: TextStyle(
                    color: isUp ? AppTheme.successGreen : Colors.redAccent,
                    fontWeight: FontWeight.bold,
                    fontSize: 10,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildInvestmentCard(Map<String, dynamic> i) {
    final status = i['status'].toString().toUpperCase();
    
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Row(
              children: [
                Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    color: AppTheme.successGreen.withOpacity(0.15),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(Icons.shield, color: AppTheme.successGreen, size: 16),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        i['title']?.toString() ?? 'Venture Round',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.white),
                      ),
                      const Text(
                        'Escrow Segregated Ledger',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 10),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                '₹${i['amount'].toStringAsFixed(0)}',
                style: GoogleFonts.outfit(fontWeight: FontWeight.w900, fontSize: 13, color: Colors.white),
              ),
              const SizedBox(height: 4),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: status == 'ACTIVE' ? AppTheme.successGreen.withOpacity(0.15) : Colors.amber.withOpacity(0.15),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  status,
                  style: TextStyle(
                    color: status == 'ACTIVE' ? Colors.greenAccent : Colors.amberAccent,
                    fontWeight: FontWeight.bold,
                    fontSize: 8,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildShareholdingCard(Map<String, dynamic> c) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Row(
              children: [
                Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.08),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(Icons.business_center_outlined, color: Colors.white, size: 16),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        c['title']?.toString() ?? 'Venture Holding',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.white),
                      ),
                      Text(
                        c['role']?.toString() ?? '',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 10),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                '${c['equity'].toStringAsFixed(1)}% equity',
                style: GoogleFonts.outfit(fontWeight: FontWeight.w900, fontSize: 13, color: Colors.white),
              ),
              Text(
                'Est. Value: ₹${(c['valuation'] / 100000.0).toStringAsFixed(1)} L',
                style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 10),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

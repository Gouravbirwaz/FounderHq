import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:pie_chart/pie_chart.dart' as pie;
import '../../core/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/campaign_provider.dart';
import '../../core/providers/company_provider.dart';
import '../../core/providers/vault_provider.dart';
import '../../shared/glass_card.dart';
import 'campaign_detail_view.dart';

final _portfolioAllocationsProvider = FutureProvider<List<dynamic>>((ref) async {
  try {
    final client = ref.watch(apiClientProvider);
    final response = await client.dio.get('/api/v1/funding/my-allocations');
    return (response.data as List?) ?? [];
  } catch (_) {
    return [];
  }
});

final _portfolioSafesProvider = FutureProvider<List<dynamic>>((ref) async {
  try {
    final client = ref.watch(apiClientProvider);
    final response = await client.dio.get('/api/v1/safe');
    return (response.data as List?) ?? [];
  } catch (_) {
    return [];
  }
});

String _formatInr(double amount) {
  if (amount >= 10000000) return '₹${(amount / 10000000).toStringAsFixed(2)} Cr';
  if (amount >= 100000) return '₹${(amount / 100000).toStringAsFixed(2)} L';
  return '₹${amount.toStringAsFixed(0)}';
}

class PortfolioView extends ConsumerStatefulWidget {
  const PortfolioView({super.key});

  @override
  ConsumerState<PortfolioView> createState() => _PortfolioViewState();
}

class _PortfolioViewState extends ConsumerState<PortfolioView> {
  Future<void> _refreshAll() async {
    ref.invalidate(vaultBalanceProvider);
    ref.invalidate(campaignsListProvider);
    ref.invalidate(_portfolioAllocationsProvider);
    ref.invalidate(_portfolioSafesProvider);
    ref.invalidate(myCompaniesProvider);
    await Future.wait<dynamic>([
      ref.read(vaultBalanceProvider.future).catchError((_) => VaultState(cashBalance: 0, transactions: [])),
      ref.read(campaignsListProvider.future).catchError((_) => <dynamic>[]),
      ref.read(_portfolioAllocationsProvider.future).catchError((_) => <dynamic>[]),
      ref.read(_portfolioSafesProvider.future).catchError((_) => <dynamic>[]),
      ref.read(myCompaniesProvider.future).catchError((_) => <String, dynamic>{}),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final user = authState.user;
    final userId = user?['id']?.toString() ?? user?['_id']?.toString() ?? '';

    final vaultAsync = ref.watch(vaultBalanceProvider);
    final campaignsAsync = ref.watch(campaignsListProvider);
    final allocsAsync = ref.watch(_portfolioAllocationsProvider);
    final safesAsync = ref.watch(_portfolioSafesProvider);
    final companiesAsync = ref.watch(myCompaniesProvider);

    final bgCol = AppTheme.bg(context);
    final cardCol = AppTheme.card(context);
    final accentCol = AppTheme.accent(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final emeraldCol = AppTheme.isDark(context) ? AppTheme.emerald : AppTheme.emeraldLight;

    final isLoading = vaultAsync.isLoading && campaignsAsync.isLoading;
    if (isLoading) {
      return Scaffold(
        backgroundColor: bgCol,
        body: Center(child: CircularProgressIndicator(color: accentCol)),
      );
    }

    final vaultState = vaultAsync.value ?? VaultState(cashBalance: 0.0, transactions: []);
    final double vaultCash = vaultState.cashBalance;
    final List<VaultTransaction> transactions = vaultState.transactions;

    final List<dynamic> campaigns = campaignsAsync.value ?? [];
    final List<dynamic> myRounds = campaigns.where((c) => c is Map && c['owner_id']?.toString() == userId).toList();
    final List<dynamic> allocations = allocsAsync.value ?? [];
    final List<dynamic> safes = safesAsync.value ?? [];
    final List<dynamic> companies = (companiesAsync.value?['companies'] as List?) ?? [];

    final double totalRaised = myRounds.fold(0.0, (sum, c) {
      final summary = c['allocation_summary'] as Map?;
      final settled = (summary?['settled_amount'] as num?)?.toDouble() ?? 0.0;
      final amtRaised = (c['amount_raised'] as num?)?.toDouble() ?? 0.0;
      return sum + (amtRaised > settled ? amtRaised : settled);
    });

    final double totalCommitted = allocations.fold(0.0, (sum, a) {
      return sum + ((a['amount'] as num?)?.toDouble() ?? 0.0);
    });

    final double totalSafeAmount = safes.fold(0.0, (sum, s) {
      return sum + ((s['purchase_amount'] as num?)?.toDouble() ?? 0.0);
    });

    final double totalCapital = vaultCash + totalRaised + totalCommitted + totalSafeAmount;

    final dataMap = <String, double>{
      if (vaultCash > 0) 'Vault Cash': vaultCash,
      if (totalRaised > 0) 'Raised Capital': totalRaised,
      if (totalCommitted > 0) 'Escrow Bids': totalCommitted,
      if (totalSafeAmount > 0) 'SAFE Notes': totalSafeAmount,
    };

    final colorList = <Color>[
      accentCol,
      emeraldCol,
      AppTheme.warnAmber,
      const Color(0xFF6366F1),
    ];

    return Scaffold(
      backgroundColor: bgCol,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        iconTheme: IconThemeData(color: titleCol),
        automaticallyImplyLeading: false,
        leadingWidth: MediaQuery.of(context).size.width < 800 ? 56 : 0,
        leading: MediaQuery.of(context).size.width < 800 ? const SizedBox.shrink() : null,
        titleSpacing: MediaQuery.of(context).size.width < 800 ? 4 : 20,
        centerTitle: false,
        title: Text(
          'Portfolio',
          style: GoogleFonts.outfit(color: titleCol, fontWeight: FontWeight.w700, fontSize: 21),
        ),
      ),
      body: GlowingBackground(
        child: RefreshIndicator(
          onRefresh: _refreshAll,
          color: accentCol,
          backgroundColor: cardCol,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
            padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 12.0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // ── Capital Overview ──
                _buildKpiCard(
                  context: context,
                  title: 'TOTAL PORTFOLIO CAPITAL',
                  value: _formatInr(totalCapital),
                  subtitle: 'Vault balance, fundraising escrow & SAFE commitments',
                  icon: Icons.account_balance_wallet_outlined,
                  iconColor: accentCol,
                ),
                const SizedBox(height: 12),

                Row(
                  children: [
                    Expanded(
                      child: _buildKpiCard(
                        context: context,
                        title: 'VAULT CASH',
                        value: _formatInr(vaultCash),
                        subtitle: '${transactions.length} ledger entries',
                        icon: Icons.account_balance_outlined,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _buildKpiCard(
                        context: context,
                        title: myRounds.isNotEmpty ? 'CAPITAL RAISED' : 'COMMITTED',
                        value: _formatInr(myRounds.isNotEmpty ? totalRaised : (totalCommitted + totalSafeAmount)),
                        subtitle: myRounds.isNotEmpty
                            ? '${myRounds.length} round(s)'
                            : '${allocations.length + safes.length} active position(s)',
                        icon: Icons.trending_up,
                        iconColor: emeraldCol,
                        valueColor: emeraldCol,
                      ),
                    ),
                  ],
                ),

                if (dataMap.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  GlassCard(
                    padding: 20,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Capital Breakdown',
                          style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.w700, color: titleCol),
                        ),
                        const SizedBox(height: 18),
                        pie.PieChart(
                          dataMap: dataMap,
                          animationDuration: const Duration(milliseconds: 450),
                          chartRadius: MediaQuery.of(context).size.width / 3.4,
                          colorList: colorList,
                          initialAngleInDegree: 0,
                          chartType: pie.ChartType.ring,
                          ringStrokeWidth: 14,
                          legendOptions: pie.LegendOptions(
                            showLegendsInRow: true,
                            legendPosition: pie.LegendPosition.bottom,
                            showLegends: true,
                            legendTextStyle: TextStyle(fontWeight: FontWeight.w600, color: bodyCol, fontSize: 11),
                          ),
                          chartValuesOptions: pie.ChartValuesOptions(
                            showChartValueBackground: false,
                            showChartValues: true,
                            showChartValuesInPercentage: true,
                            showChartValuesOutside: true,
                            decimalPlaces: 1,
                            chartValueStyle: TextStyle(color: titleCol, fontWeight: FontWeight.bold, fontSize: 10),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 22),

                // ── My Fundraising Rounds ──
                _buildSectionTitle(context, title: 'Fundraising Rounds', count: myRounds.length),
                if (myRounds.isEmpty)
                  _buildEmptyState(context, 'No active fundraising rounds yet.')
                else
                  ...myRounds.map((c) => _buildRoundCard(context, Map<String, dynamic>.from(c as Map))),
                const SizedBox(height: 22),

                // ── Escrow Commitments ──
                _buildSectionTitle(context, title: 'Escrow Commitments', count: allocations.length),
                if (allocations.isEmpty)
                  _buildEmptyState(context, 'No escrow commitments placed yet.')
                else
                  ...allocations.map((a) => _buildAllocationCard(context, Map<String, dynamic>.from(a as Map))),
                const SizedBox(height: 22),

                // ── SAFE Agreements ──
                _buildSectionTitle(context, title: 'SAFE Agreements', count: safes.length),
                if (safes.isEmpty)
                  _buildEmptyState(context, 'No SAFE agreements issued or signed.')
                else
                  ...safes.map((s) => _buildSafeCard(context, Map<String, dynamic>.from(s as Map))),
                const SizedBox(height: 22),

                // ── Registered Companies ──
                _buildSectionTitle(context, title: 'Registered Entities', count: companies.length),
                if (companies.isEmpty)
                  _buildEmptyState(context, 'No companies registered in My Company.')
                else
                  ...companies.map((c) => _buildCompanyCard(context, Map<String, dynamic>.from(c as Map))),

                if (transactions.isNotEmpty) ...[
                  const SizedBox(height: 22),
                  _buildSectionTitle(context, title: 'Recent Vault Ledger', count: transactions.length),
                  ...transactions.take(5).map((tx) => _buildTransactionCard(context, tx)),
                ],
                const SizedBox(height: 24),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSectionTitle(BuildContext context, {required String title, required int count}) {
    final titleCol = AppTheme.titleColor(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final mutedCol = AppTheme.mutedColor(context);

    return Padding(
      padding: const EdgeInsets.only(bottom: 10.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            title,
            style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.w700, color: titleCol),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
            decoration: BoxDecoration(
              color: surfaceCol,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: borderCol),
            ),
            child: Text(
              '$count',
              style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: mutedCol),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState(BuildContext context, String text) {
    return GlassCard(
      padding: 16,
      child: Center(
        child: Text(
          text,
          style: TextStyle(color: AppTheme.mutedColor(context), fontSize: 12),
          textAlign: TextAlign.center,
        ),
      ),
    );
  }

  Widget _buildKpiCard({
    required BuildContext context,
    required String title,
    required String value,
    required String subtitle,
    required IconData icon,
    Color? iconColor,
    Color? valueColor,
  }) {
    final mutedCol = AppTheme.mutedColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final titleCol = AppTheme.titleColor(context);

    return GlassCard(
      padding: 16,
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
                  style: GoogleFonts.jetBrainsMono(
                    color: mutedCol,
                    fontSize: 9.5,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.8,
                  ),
                ),
              ),
              Icon(icon, color: iconColor ?? mutedCol, size: 16),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: GoogleFonts.outfit(
              color: valueColor ?? titleCol,
              fontSize: 20,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            subtitle,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(color: bodyCol, fontSize: 11),
          ),
        ],
      ),
    );
  }

  Widget _buildRoundCard(BuildContext context, Map<String, dynamic> c) {
    final cardCol = AppTheme.card(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final accentCol = AppTheme.accent(context);
    final emeraldCol = AppTheme.isDark(context) ? AppTheme.emerald : AppTheme.emeraldLight;

    final double raised = (c['amount_raised'] as num?)?.toDouble() ?? 0.0;
    final double goal = (c['funding_goal'] as num?)?.toDouble() ?? 0.0;
    final double equity = (c['equity_offered'] as num?)?.toDouble() ?? 0.0;
    final int investors = ((c['allocation_summary'] as Map?)?['investor_count'] as num?)?.toInt() ?? 0;
    final String status = (c['status'] ?? 'active').toString().toUpperCase();
    final double pct = goal > 0 ? (raised / goal).clamp(0.0, 1.0) : 0.0;

    return GestureDetector(
      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => CampaignDetailView(campaign: c))),
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: cardCol,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: borderCol),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    c['title']?.toString() ?? 'Fundraising Round',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.outfit(fontWeight: FontWeight.w700, fontSize: 14, color: titleCol),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: status == 'ACTIVE' ? emeraldCol.withValues(alpha: 0.14) : AppTheme.accentSoft(context),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    status,
                    style: GoogleFonts.jetBrainsMono(
                      color: status == 'ACTIVE' ? emeraldCol : accentCol,
                      fontWeight: FontWeight.w700,
                      fontSize: 9,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              '${_formatInr(raised)} of ${_formatInr(goal)} · ${equity.toStringAsFixed(1)}% equity · $investors investor(s)',
              style: TextStyle(color: bodyCol, fontSize: 11.5),
            ),
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: pct,
                minHeight: 5,
                backgroundColor: borderCol,
                valueColor: AlwaysStoppedAnimation<Color>(accentCol),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildAllocationCard(BuildContext context, Map<String, dynamic> a) {
    final cardCol = AppTheme.card(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final accentCol = AppTheme.accent(context);
    final emeraldCol = AppTheme.isDark(context) ? AppTheme.emerald : AppTheme.emeraldLight;

    final double amount = (a['amount'] as num?)?.toDouble() ?? 0.0;
    final String status = (a['status'] ?? 'reserved').toString().toUpperCase();
    final bool settled = status == 'COMPLETED';

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cardCol,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: borderCol),
      ),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: (settled ? emeraldCol : accentCol).withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.verified_user_outlined, color: settled ? emeraldCol : accentCol, size: 17),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  a['campaign_title']?.toString() ?? 'Venture Round',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.outfit(fontWeight: FontWeight.w700, fontSize: 13.5, color: titleCol),
                ),
                Text(
                  'Escrow Allocation · ${a['payment_method']?.toString().toUpperCase() ?? 'WIRE'}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: bodyCol, fontSize: 11),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                _formatInr(amount),
                style: GoogleFonts.outfit(fontWeight: FontWeight.w800, fontSize: 14, color: titleCol),
              ),
              const SizedBox(height: 3),
              Text(
                status,
                style: GoogleFonts.jetBrainsMono(
                  color: settled ? emeraldCol : AppTheme.warnAmber,
                  fontWeight: FontWeight.w700,
                  fontSize: 9,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildSafeCard(BuildContext context, Map<String, dynamic> s) {
    final cardCol = AppTheme.card(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final accentCol = AppTheme.accent(context);
    final emeraldCol = AppTheme.isDark(context) ? AppTheme.emerald : AppTheme.emeraldLight;

    final double amount = (s['purchase_amount'] as num?)?.toDouble() ?? 0.0;
    final String currency = (s['currency'] ?? 'USD').toString();
    final String status = (s['status'] ?? 'draft').toString().toUpperCase();
    final bool executed = status == 'EXECUTED' || status == 'SIGNED';

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cardCol,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: borderCol),
      ),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: AppTheme.accentSoft(context),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.description_outlined, color: accentCol, size: 17),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s['company_name']?.toString() ?? 'SAFE Note',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.outfit(fontWeight: FontWeight.w700, fontSize: 13.5, color: titleCol),
                ),
                Text(
                  '${s['investor_name'] ?? 'Investor'} · ${(s['safe_type'] ?? 'valuation_cap').toString().replaceAll('_', ' ')}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: bodyCol, fontSize: 11),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                '$currency ${amount.toStringAsFixed(0)}',
                style: GoogleFonts.outfit(fontWeight: FontWeight.w800, fontSize: 13.5, color: titleCol),
              ),
              const SizedBox(height: 3),
              Text(
                status,
                style: GoogleFonts.jetBrainsMono(
                  color: executed ? emeraldCol : accentCol,
                  fontWeight: FontWeight.w700,
                  fontSize: 9,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildCompanyCard(BuildContext context, Map<String, dynamic> c) {
    final cardCol = AppTheme.card(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final accentCol = AppTheme.accent(context);

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cardCol,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: borderCol),
      ),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: AppTheme.accentSoft(context),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.business_outlined, color: accentCol, size: 17),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  c['company_name']?.toString() ?? 'Company',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.outfit(fontWeight: FontWeight.w700, fontSize: 13.5, color: titleCol),
                ),
                Text(
                  '${c['sector'] ?? 'Tech'} · ${c['stage'] ?? 'Seed'} · ${c['cin_or_ein'] ?? ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: bodyCol, fontSize: 11),
                ),
              ],
            ),
          ),
          if (c['is_default'] == true)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: AppTheme.accentSoft(context),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                'PRIMARY',
                style: GoogleFonts.jetBrainsMono(color: accentCol, fontWeight: FontWeight.w700, fontSize: 9),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildTransactionCard(BuildContext context, VaultTransaction tx) {
    final cardCol = AppTheme.card(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final emeraldCol = AppTheme.isDark(context) ? AppTheme.emerald : AppTheme.emeraldLight;
    final isCredit = tx.type.toLowerCase() == 'credit' || tx.type.toLowerCase() == 'recharge';

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: cardCol,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: borderCol),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${tx.type.toUpperCase()} · ${tx.method.toUpperCase()}',
                  style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700, color: titleCol),
                ),
                const SizedBox(height: 2),
                Text(
                  tx.receiptNumber.isNotEmpty ? tx.receiptNumber : tx.referenceId,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11, color: bodyCol),
                ),
              ],
            ),
          ),
          Text(
            '${isCredit ? '+' : '-'}${_formatInr(tx.amount)}',
            style: GoogleFonts.outfit(
              fontWeight: FontWeight.w700,
              fontSize: 14,
              color: isCredit ? emeraldCol : titleCol,
            ),
          ),
        ],
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/vault_provider.dart';
import '../../shared/glass_card.dart';
import 'recharge_view.dart';

class VaultView extends ConsumerStatefulWidget {
  const VaultView({Key? key}) : super(key: key);

  @override
  ConsumerState<VaultView> createState() => _VaultViewState();
}

class _VaultViewState extends ConsumerState<VaultView> {
  @override
  Widget build(BuildContext context) {
    final vaultStateAsync = ref.watch(vaultBalanceProvider);

    if (vaultStateAsync.isLoading) {
      return Scaffold(
        backgroundColor: AppTheme.darkBg,
        body: Center(child: CircularProgressIndicator(color: AppTheme.gold)),
      );
    }

    if (vaultStateAsync.hasError) {
      return Scaffold(
        backgroundColor: AppTheme.darkBg,
        body: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(vaultBalanceProvider);
            await ref.read(vaultBalanceProvider.future).catchError((_){});
          },
          color: AppTheme.textPrimary,
          backgroundColor: AppTheme.darkCard,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              SizedBox(
                height: MediaQuery.of(context).size.height * 0.8,
                child: Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        'Error loading vault: ${vaultStateAsync.error}',
                        style: const TextStyle(color: Colors.redAccent),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        'Pull down to retry',
                        style: TextStyle(color: AppTheme.textTertiary, fontSize: 11),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    }

    final vaultState = vaultStateAsync.value!;

    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        iconTheme: IconThemeData(color: AppTheme.textPrimary),
        automaticallyImplyLeading: false,
        leadingWidth: 64,
        leading: const SizedBox.shrink(),
        centerTitle: false,
        title: Text(
          'My Vault',
          style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontWeight: FontWeight.w900, fontSize: 24),
        ),
      ),
      body: GlowingBackground(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(vaultBalanceProvider);
            await ref.read(vaultBalanceProvider.future).catchError((_){});
          },
          color: AppTheme.textPrimary,
          backgroundColor: AppTheme.darkCard,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
            padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 12.0),
            child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // ── Available Balance Card ──
              GlassCard(
                padding: 24,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'AVAILABLE CASH BALANCE',
                      style: GoogleFonts.inter(
                        color: AppTheme.textSecondary,
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 1.2,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '₹${vaultState.cashBalance.toStringAsFixed(2)}',
                          style: GoogleFonts.outfit(
                            fontSize: 32,
                            fontWeight: FontWeight.w900,
                            color: AppTheme.textPrimary,
                          ),
                        ),
                        ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.techBlue,
                            foregroundColor: AppTheme.onLime,
                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          ),
                          onPressed: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(builder: (_) => const RechargeView()),
                            ).then((_) {
                              ref.invalidate(vaultBalanceProvider);
                            });
                          },
                          icon: const Icon(Icons.add, size: 16),
                          label: const Text('Top Up', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),

              // ── Transaction Ledger Section ──
              _buildSectionTitle(title: 'Transaction Ledger', count: vaultState.transactions.length),
              if (vaultState.transactions.isEmpty)
                _buildEmptyState('No recent transaction logs.')
              else
                ...vaultState.transactions.map((tx) => _buildTransactionCard(tx)),
              const SizedBox(height: 24),
            ],
          ),
        ),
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
            style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
            decoration: BoxDecoration(
              color: AppTheme.darkSurface,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Text(
              '$count',
              style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: AppTheme.textSecondary),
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
          style: TextStyle(color: AppTheme.textSecondary, fontSize: 11),
          textAlign: TextAlign.center,
        ),
      ),
    );
  }

  Widget _buildTransactionCard(VaultTransaction tx) {
    final bool isPositive = tx.amount >= 0;
    final String dateStr = tx.timestamp.split('T')[0];
    final String typeLabel = tx.type == "recharge" ? "Wallet Topup" : "Paid Huddle";
    final String methodLabel = tx.method.replaceAll("razorpay_", "").replaceAll("upi_", "").toUpperCase();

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
                CircleAvatar(
                  radius: 16,
                  backgroundColor: isPositive ? AppTheme.successGreen.withOpacity(0.15) : Colors.redAccent.withOpacity(0.15),
                  child: Icon(
                    isPositive ? Icons.arrow_upward : Icons.arrow_downward,
                    color: isPositive ? AppTheme.successGreen : Colors.redAccent,
                    size: 16,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        typeLabel,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 13, color: AppTheme.textPrimary),
                      ),
                      Text(
                        '${tx.receiptNumber} · $methodLabel',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: AppTheme.textSecondary, fontSize: 10),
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
                '${isPositive ? '+' : '-'}₹${tx.amount.abs().toStringAsFixed(2)}',
                style: GoogleFonts.outfit(
                  fontWeight: FontWeight.w900,
                  fontSize: 13,
                  color: isPositive ? AppTheme.successGreen : Colors.redAccent,
                ),
              ),
              Text(
                dateStr,
                style: TextStyle(color: AppTheme.textSecondary, fontSize: 10),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

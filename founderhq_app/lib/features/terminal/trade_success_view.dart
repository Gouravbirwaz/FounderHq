import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/glass_card.dart';

class TradeSuccessView extends StatelessWidget {
  final String ticker;
  final int shares;
  final double price;
  final String type;
  final double cash;
  final double realizedPnl;

  const TradeSuccessView({
    Key? key,
    required this.ticker,
    required this.shares,
    required this.price,
    required this.type,
    required this.cash,
    this.realizedPnl = 0.0,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final bool isBuy = type.toUpperCase() == 'BUY';
    final double totalCost = shares * price;
    final Color themeColor = isBuy ? AppTheme.successGreen : Colors.redAccent;

    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24.0),
            child: GlassCard(
              padding: 24,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Success check circle
                  Center(
                    child: Container(
                      width: 64,
                      height: 64,
                      decoration: BoxDecoration(
                        color: themeColor.withOpacity(0.1),
                        shape: BoxShape.circle,
                        border: Border.all(color: themeColor.withOpacity(0.3), width: 1.5),
                      ),
                      child: Icon(
                        Icons.check_circle_outline,
                        color: themeColor,
                        size: 36,
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),
                  
                  // Text Header
                  Center(
                    child: Text(
                      'Order Executed',
                      style: GoogleFonts.outfit(
                        color: Colors.white,
                        fontSize: 22,
                        fontWeight: FontWeight.w900,
                        letterSpacing: -0.5,
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Center(
                    child: Text(
                      '${type.toUpperCase()} ORDER FILLED',
                      style: GoogleFonts.inter(
                        color: themeColor,
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 1.0,
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  
                  // Context Explanation
                  Text(
                    'Your trade instruction has been matched and cleared in the FounderHQ private market ledger.',
                    style: GoogleFonts.inter(
                      color: const Color(0xFFA1A1AA),
                      fontSize: 11,
                      height: 1.4,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 24),

                  // Receipt Table
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white.withOpacity(0.02),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: Colors.white.withOpacity(0.04)),
                    ),
                    child: Column(
                      children: [
                        _buildReceiptRow(
                          label: 'Asset / Ticker:',
                          value: ticker,
                          fontFamily: 'monospace',
                          bold: true,
                        ),
                        const Divider(color: Colors.white10, height: 16),
                        _buildReceiptRow(
                          label: 'Quantity:',
                          value: '$shares Shares',
                        ),
                        const Divider(color: Colors.white10, height: 16),
                        _buildReceiptRow(
                          label: 'Execution Price:',
                          value: '₹${price.toStringAsFixed(2)}',
                          fontFamily: 'monospace',
                        ),
                        const Divider(color: Colors.white10, height: 16),
                        _buildReceiptRow(
                          label: isBuy ? 'Total Debited:' : 'Total Credited:',
                          value: '${isBuy ? "-" : "+"}₹${totalCost.toStringAsFixed(2)}',
                          valueColor: isBuy ? Colors.redAccent : AppTheme.successGreen,
                          bold: true,
                        ),
                        if (!isBuy && realizedPnl != 0.0) ...[
                          const Divider(color: Colors.white10, height: 16),
                          _buildReceiptRow(
                            label: 'Realized P&L:',
                            value: '₹${realizedPnl.toStringAsFixed(2)}',
                            valueColor: realizedPnl >= 0 ? AppTheme.successGreen : Colors.redAccent,
                            bold: true,
                          ),
                        ],
                        const Divider(color: Colors.white10, height: 16),
                        _buildReceiptRow(
                          label: 'Updated Cash:',
                          value: '₹${cash.toStringAsFixed(2)}',
                          valueColor: Colors.cyanAccent,
                          bold: true,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 28),

                  // Actions
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: Colors.black,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      padding: const EdgeInsets.symmetric(vertical: 16),
                    ),
                    onPressed: () {
                      Navigator.pop(context); // Go back to stock detail / terminal view
                    },
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Icon(Icons.bar_chart, size: 18),
                        const SizedBox(width: 8),
                        Text(
                          'BACK TO TERMINAL',
                          style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildReceiptRow({
    required String label,
    required String value,
    Color valueColor = Colors.white,
    bool bold = false,
    String? fontFamily,
  }) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label.toUpperCase(),
          style: GoogleFonts.inter(
            color: const Color(0xFFA1A1AA),
            fontSize: 9,
            fontWeight: FontWeight.bold,
          ),
        ),
        Text(
          value,
          style: fontFamily == 'monospace'
              ? GoogleFonts.robotoMono(
                  color: valueColor,
                  fontSize: 12,
                  fontWeight: bold ? FontWeight.bold : FontWeight.normal,
                )
              : GoogleFonts.inter(
                  color: valueColor,
                  fontSize: 12,
                  fontWeight: bold ? FontWeight.bold : FontWeight.normal,
                ),
        ),
      ],
    );
  }
}

import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/glass_card.dart';

class FundraisePaymentSuccessView extends StatelessWidget {
  final String companyName;
  final double amount;
  final String receiptNo;

  const FundraisePaymentSuccessView({
    Key? key,
    required this.companyName,
    required this.amount,
    required this.receiptNo,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.darkBg,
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
                  // Green success circle with check icon
                  Center(
                    child: Container(
                      width: 64,
                      height: 64,
                      decoration: BoxDecoration(
                        color: AppTheme.successGreen.withOpacity(0.1),
                        shape: BoxShape.circle,
                        border: Border.all(color: AppTheme.successGreen.withOpacity(0.3), width: 1.5),
                      ),
                      child: const Icon(
                        Icons.check_circle_outline,
                        color: AppTheme.successGreen,
                        size: 36,
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),
                  
                  // Text Header
                  Center(
                    child: Text(
                      'Payment Successful',
                      style: GoogleFonts.outfit(
                        color: AppTheme.textPrimary,
                        fontSize: 22,
                        fontWeight: FontWeight.w900,
                        letterSpacing: -0.5,
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Center(
                    child: Text(
                      'FUNDRAISING SLOT SECURED',
                      style: GoogleFonts.inter(
                        color: AppTheme.successGreen,
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 1.0,
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  
                  // Context Explanation
                  Text(
                    'Your ecosystem vault balance has been debited. The system has notified administrators to assign your pitching slot.',
                    style: GoogleFonts.inter(
                      color: AppTheme.textSecondary,
                      fontSize: 11,
                      height: 1.4,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 24),

                  // Receipt Breakdown Table
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: AppTheme.darkSurface,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: AppTheme.darkBorder),
                    ),
                    child: Column(
                      children: [
                        _buildReceiptRow(
                          label: 'Venture Name:',
                          value: companyName,
                          bold: true,
                        ),
                        Divider(color: AppTheme.darkBorder, height: 16),
                        _buildReceiptRow(
                          label: 'Payment Method:',
                          value: 'Ecosystem Vault',
                          valueColor: Colors.cyanAccent,
                          icon: Icons.account_balance_wallet_outlined,
                        ),
                        Divider(color: AppTheme.darkBorder, height: 16),
                        _buildReceiptRow(
                          label: 'Deducted Amount:',
                          value: '₹${amount.toStringAsFixed(0)}',
                          valueColor: AppTheme.successGreen,
                          bold: true,
                        ),
                        Divider(color: AppTheme.darkBorder, height: 16),
                        _buildReceiptRow(
                          label: 'Receipt Number:',
                          value: receiptNo,
                          fontFamily: 'monospace',
                          bold: true,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 28),

                  // Action Button back to dashboard
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.gold,
                      foregroundColor: AppTheme.onLime,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      padding: const EdgeInsets.symmetric(vertical: 16),
                    ),
                    onPressed: () {
                      Navigator.pop(context); // Go back and refresh dashboard
                    },
                    child: Text(
                      'BACK TO DASHBOARD',
                      style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 13),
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
    Color? valueColor,
    bool bold = false,
    IconData? icon,
    String? fontFamily,
  }) {
    final resolvedColor = valueColor ?? AppTheme.textPrimary;
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label.toUpperCase(),
          style: GoogleFonts.inter(
            color: AppTheme.textSecondary,
            fontSize: 9,
            fontWeight: FontWeight.bold,
          ),
        ),
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, color: resolvedColor, size: 12),
              const SizedBox(width: 4),
            ],
            Text(
              value,
              style: fontFamily == 'monospace'
                  ? GoogleFonts.robotoMono(
                      color: resolvedColor,
                      fontSize: 12,
                      fontWeight: bold ? FontWeight.bold : FontWeight.normal,
                    )
                  : GoogleFonts.inter(
                      color: resolvedColor,
                      fontSize: 12,
                      fontWeight: bold ? FontWeight.bold : FontWeight.normal,
                    ),
            ),
          ],
        ),
      ],
    );
  }
}

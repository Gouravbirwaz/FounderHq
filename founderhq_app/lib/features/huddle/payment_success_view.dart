import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/glass_card.dart';
import 'huddle_room_view.dart';

class PaymentSuccessView extends StatelessWidget {
  final String roomCode;
  final String partnerName;
  final int duration;
  final double cost;
  final String? huddleType; // 'voice' or 'video'

  const PaymentSuccessView({
    Key? key,
    required this.roomCode,
    required this.partnerName,
    required this.duration,
    required this.cost,
    this.huddleType,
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
                  // Green animated-like checkmark circle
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
                      'APPOINTMENT CONFIRMED',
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
                    'Your vault balance has been debited. The signaling session and room records have been provisioned in the startup registry.',
                    style: GoogleFonts.inter(
                      color: AppTheme.textSecondary,
                      fontSize: 11,
                      height: 1.4,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 24),

                  // Receipt Cards Table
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
                          label: 'Recipient / Mentor:',
                          value: partnerName,
                          bold: true,
                        ),
                        Divider(color: AppTheme.darkBorder, height: 16),
                        _buildReceiptRow(
                          label: 'Session Duration:',
                          value: '$duration Minutes',
                          valueColor: Colors.cyanAccent,
                          icon: Icons.timer_outlined,
                        ),
                        Divider(color: AppTheme.darkBorder, height: 16),
                        _buildReceiptRow(
                          label: 'Deducted Amount:',
                          value: '₹${cost.toStringAsFixed(0)}',
                          valueColor: AppTheme.successGreen,
                          bold: true,
                        ),
                        Divider(color: AppTheme.darkBorder, height: 16),
                        _buildReceiptRow(
                          label: 'Meeting Code:',
                          value: roomCode,
                          fontFamily: 'monospace',
                          bold: true,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 28),

                  // Actions
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.gold,
                      foregroundColor: AppTheme.onLime,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      padding: const EdgeInsets.symmetric(vertical: 16),
                    ),
                    onPressed: () {
                      Navigator.pushReplacement(
                        context,
                        MaterialPageRoute(
                          builder: (_) => HuddleRoomView(
                            roomId: roomCode,
                            roomType: huddleType,
                          ),
                        ),
                      );
                    },
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Icon(Icons.videocam, size: 18),
                        const SizedBox(width: 8),
                        Text(
                          'JOIN HUDDLE ROOM',
                          style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      side: BorderSide(color: AppTheme.darkBorder),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      padding: const EdgeInsets.symmetric(vertical: 16),
                    ),
                    onPressed: () {
                      Navigator.pop(context); // Go back to Huddles landing page
                    },
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.arrow_back, color: AppTheme.textSecondary, size: 16),
                        const SizedBox(width: 8),
                        Text(
                          'BACK TO HUDDLES',
                          style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 13, color: AppTheme.textSecondary),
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

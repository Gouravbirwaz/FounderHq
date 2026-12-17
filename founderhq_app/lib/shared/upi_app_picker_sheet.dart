import 'package:flutter/material.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:upi_india/upi_india.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/theme/app_theme.dart';

class UpiPaymentResult {
  final bool succeeded;
  final bool cancelled;
  final bool verifiedSdk;
  final String referenceId;
  final String? txnId;
  final String? approvalRefNo;
  final String? appName;
  final String? errorMessage;

  const UpiPaymentResult({
    required this.succeeded,
    this.cancelled = false,
    this.verifiedSdk = false,
    required this.referenceId,
    this.txnId,
    this.approvalRefNo,
    this.appName,
    this.errorMessage,
  });
}

/// Shared native UPI App Picker & Launcher for all phone payment flows
/// (GPay, PhonePe, Paytm, BHIM, CRED, Amazon Pay, Bank UPI apps, or system chooser).
class UpiAppLauncher {
  static String _bankNameFromCode(String code) {
    const bankMap = {
      'yesbank': 'Yes Bank',
      'okhdfcbank': 'HDFC Bank',
      'ibl': 'ICICI Bank',
      'utbi': 'Axis Bank',
      'airtelpaymentsbank': 'Airtel Payments Bank',
      'aubank': 'AU Bank',
      'barodampay': 'Bank of Baroda',
      'federal': 'Federal Bank',
      'googleplay': 'Google Pay',
      'oksbi': 'SBI',
      'okaxis': 'Axis Bank',
      'okicic': 'ICICI Bank',
    };
    return bankMap[code] ?? code.replaceAll(RegExp(r'[^a-zA-Z]'), '').toUpperCase();
  }

  static Future<UpiPaymentResult> pay(
    BuildContext context, {
    required double amount,
    required String referenceId,
    required String transactionNote,
    String? merchantVpa,
    String? merchantName,
  }) async {
    final receiverId = (merchantVpa != null && merchantVpa.trim().isNotEmpty)
        ? merchantVpa.trim()
        : dotenv.get('UPI_RECEIVER_ID', fallback: 'founderhq@yesbank');
    final receiverName = (merchantName != null && merchantName.trim().isNotEmpty)
        ? merchantName.trim()
        : dotenv.get('UPI_RECEIVER_NAME', fallback: 'FounderHQ');

    var displayName = receiverName;
    if (receiverId.contains('@') && !receiverName.contains('-')) {
      final code = receiverId.split('@')[1];
      displayName = '$receiverName - ${_bankNameFromCode(code)}';
    }

    final upiIndia = UpiIndia();
    List<UpiApp> apps = [];
    try {
      apps = await upiIndia.getAllUpiApps(mandatoryTransactionId: false);
    } catch (_) {
      apps = [];
    }

    if (!context.mounted) {
      return UpiPaymentResult(succeeded: false, cancelled: true, referenceId: referenceId);
    }

    if (apps.isEmpty) {
      final launched = await _launchSystemUpiIntent(
        receiverId: receiverId,
        displayName: displayName,
        amount: amount,
        referenceId: referenceId,
        transactionNote: transactionNote,
      );
      if (!launched) {
        return UpiPaymentResult(
          succeeded: false,
          referenceId: referenceId,
          errorMessage: 'No installed UPI app found on this device.',
        );
      }
      return UpiPaymentResult(
        succeeded: true,
        verifiedSdk: false,
        referenceId: referenceId,
        appName: 'System UPI App',
      );
    }

    // Sentinel null = cancelled, UpiApp = chosen SDK app, true = system intent fallback
    final choice = await showModalBottomSheet<Object?>(
      context: context,
      backgroundColor: AppTheme.card(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) {
        final titleCol = AppTheme.titleColor(ctx);
        final bodyCol = AppTheme.bodyColor(ctx);
        final surfaceCol = AppTheme.surface(ctx);
        final borderCol = AppTheme.border(ctx);

        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: borderCol,
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Pay with UPI App',
                        style: GoogleFonts.plusJakartaSans(
                          color: titleCol,
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: AppTheme.limeVolt,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '₹${amount.toStringAsFixed(0)}',
                        style: GoogleFonts.plusJakartaSans(
                          color: AppTheme.onLime,
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'Choose an installed UPI app on your phone',
                  style: GoogleFonts.plusJakartaSans(color: bodyCol, fontSize: 12.5),
                ),
                const SizedBox(height: 18),
                GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 4,
                    mainAxisSpacing: 14,
                    crossAxisSpacing: 12,
                    childAspectRatio: 0.85,
                  ),
                  itemCount: apps.length,
                  itemBuilder: (ctx, idx) {
                    final app = apps[idx];
                    return GestureDetector(
                      onTap: () => Navigator.pop(ctx, app),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                        decoration: BoxDecoration(
                          color: surfaceCol,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: borderCol),
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(12),
                              child: Image.memory(
                                app.icon,
                                width: 38,
                                height: 38,
                                errorBuilder: (_, _, _) =>
                                    Icon(Icons.account_balance_wallet_rounded, color: titleCol, size: 34),
                              ),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              app.name,
                              style: GoogleFonts.plusJakartaSans(
                                color: titleCol,
                                fontSize: 10.5,
                                fontWeight: FontWeight.w600,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
                const SizedBox(height: 14),
                OutlinedButton.icon(
                  onPressed: () => Navigator.pop(ctx, 'system_intent'),
                  icon: Icon(Icons.open_in_new_rounded, size: 16, color: titleCol),
                  label: Text(
                    'Open Default Phone UPI Chooser',
                    style: GoogleFonts.plusJakartaSans(
                      color: titleCol,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  style: OutlinedButton.styleFrom(
                    side: BorderSide(color: borderCol),
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );

    if (choice == null) {
      return UpiPaymentResult(succeeded: false, cancelled: true, referenceId: referenceId);
    }

    if (choice == 'system_intent') {
      final launched = await _launchSystemUpiIntent(
        receiverId: receiverId,
        displayName: displayName,
        amount: amount,
        referenceId: referenceId,
        transactionNote: transactionNote,
      );
      if (!launched) {
        return UpiPaymentResult(
          succeeded: false,
          referenceId: referenceId,
          errorMessage: 'Could not launch phone UPI chooser.',
        );
      }
      return UpiPaymentResult(
        succeeded: true,
        verifiedSdk: false,
        referenceId: referenceId,
        appName: 'System UPI App',
      );
    }

    final selectedApp = choice as UpiApp;
    try {
      final UpiResponse response = await upiIndia.startTransaction(
        app: selectedApp,
        receiverUpiId: receiverId,
        receiverName: receiverName,
        transactionRefId: referenceId,
        transactionNote: transactionNote,
        amount: amount,
      );

      final st = response.status;
      if (st == UpiPaymentStatus.SUCCESS || st == UpiPaymentStatus.SUBMITTED) {
        return UpiPaymentResult(
          succeeded: true,
          verifiedSdk: st == UpiPaymentStatus.SUCCESS,
          referenceId: response.transactionRefId ?? referenceId,
          txnId: response.transactionId,
          approvalRefNo: response.approvalRefNo,
          appName: selectedApp.name,
        );
      }
      if (st == UpiPaymentStatus.FAILURE) {
        return UpiPaymentResult(
          succeeded: false,
          cancelled: true,
          referenceId: referenceId,
          appName: selectedApp.name,
          errorMessage: 'UPI payment was cancelled or declined.',
        );
      }
      return UpiPaymentResult(
        succeeded: false,
        referenceId: referenceId,
        appName: selectedApp.name,
        errorMessage: 'UPI transaction status: ${st ?? 'failed'}',
      );
    } on UpiIndiaUserCancelledException {
      return UpiPaymentResult(
        succeeded: false,
        cancelled: true,
        referenceId: referenceId,
        appName: selectedApp.name,
        errorMessage: 'UPI payment cancelled.',
      );
    } on UpiIndiaNullResponseException {
      return UpiPaymentResult(
        succeeded: false,
        cancelled: true,
        referenceId: referenceId,
        appName: selectedApp.name,
        errorMessage: 'No confirmation received from ${selectedApp.name}.',
      );
    } catch (err) {
      // Fallback to generic upi:// deep link only if the specific app activity failed to launch
      final launched = await _launchSystemUpiIntent(
        receiverId: receiverId,
        displayName: displayName,
        amount: amount,
        referenceId: referenceId,
        transactionNote: transactionNote,
      );
      if (launched) {
        return UpiPaymentResult(
          succeeded: true,
          verifiedSdk: false,
          referenceId: referenceId,
          appName: selectedApp.name,
        );
      }
      return UpiPaymentResult(
        succeeded: false,
        referenceId: referenceId,
        errorMessage: 'UPI error: $err',
      );
    }
  }

  static Future<bool> _launchSystemUpiIntent({
    required String receiverId,
    required String displayName,
    required double amount,
    required String referenceId,
    required String transactionNote,
  }) async {
    final uri = Uri(
      scheme: 'upi',
      host: 'pay',
      queryParameters: {
        'pa': receiverId,
        'pn': displayName,
        'am': amount.toStringAsFixed(2),
        'tr': referenceId,
        'cu': 'INR',
        'tn': transactionNote,
      },
    );
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }
}

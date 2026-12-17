import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:dio/dio.dart';
import '../../core/theme/app_theme.dart';
import '../../core/api_client.dart';
import '../../shared/glass_card.dart';
import '../../shared/upi_app_picker_sheet.dart';

class RechargeView extends ConsumerStatefulWidget {
  const RechargeView({Key? key}) : super(key: key);

  @override
  ConsumerState<RechargeView> createState() => _RechargeViewState();
}

class _RechargeViewState extends ConsumerState<RechargeView> {
  final TextEditingController _amountController = TextEditingController(
    text: "1000",
  );
  String _currentStep = "idle"; // "idle" | "processing" | "success"
  double _rechargeAmount = 0.0;

  void _selectQuickAmount(String amt) {
    setState(() {
      _amountController.text = amt;
    });
  }

  Future<void> _executeRecharge() async {
    final amt = double.tryParse(_amountController.text);
    if (amt == null || amt <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text("Please enter a valid recharge amount")),
      );
      return;
    }

    setState(() {
      _rechargeAmount = amt;
      _currentStep = "processing";
    });

    final refId = 'upi_pay_${DateTime.now().millisecondsSinceEpoch}';
    final upiRes = await UpiAppLauncher.pay(
      context,
      amount: amt,
      referenceId: refId,
      transactionNote: 'Recharge FounderHQ Vault',
    );
    if (!mounted) return;

    if (!upiRes.succeeded) {
      setState(() => _currentStep = "idle");
      if (!upiRes.cancelled && (upiRes.errorMessage ?? '').isNotEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(upiRes.errorMessage!)),
        );
      }
      return;
    }

    final finalRef = (upiRes.txnId?.isNotEmpty == true) ? upiRes.txnId! : upiRes.referenceId;
    await _postRechargeToBackend(finalRef);
  }

  Future<void> _postRechargeToBackend(String refId) async {
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/vault/recharge',
        data: {
          'amount': _rechargeAmount,
          'method': 'upi',
          'reference_id': refId,
        },
      );

      setState(() {
        _currentStep = "success";
      });
    } catch (e) {
      setState(() {
        _currentStep = "idle";
      });
      String errorMsg = "Transaction failed";
      if (e is DioException) {
        errorMsg = e.response?.data?['detail'] ?? errorMsg;
      }
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(errorMsg)));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        iconTheme: IconThemeData(color: AppTheme.textPrimary),
        title: Text(
          'Vault Recharge',
          style: GoogleFonts.outfit(
            color: AppTheme.textPrimary,
            fontWeight: FontWeight.bold,
            fontSize: 20,
          ),
        ),
      ),
      body: GlowingBackground(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: SingleChildScrollView(
                  physics: const BouncingScrollPhysics(),
                  child: _buildCurrentStepWidget(),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildCurrentStepWidget() {
    switch (_currentStep) {
      case "processing":
        return _buildRedirectionLoader();
      case "success":
        return _buildSuccessScreen();
      case "idle":
      default:
        return _buildAmountEntry();
    }
  }

  Widget _buildAmountEntry() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 20),
        GlassCard(
          padding: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'ENTER RECHARGE AMOUNT',
                style: GoogleFonts.inter(
                  color: AppTheme.textSecondary,
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 1.2,
                ),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Text(
                    '₹',
                    style: GoogleFonts.outfit(
                      fontSize: 32,
                      fontWeight: FontWeight.w900,
                      color: AppTheme.textPrimary,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _amountController,
                      keyboardType: TextInputType.number,
                      style: GoogleFonts.outfit(
                        fontSize: 32,
                        fontWeight: FontWeight.w900,
                        color: AppTheme.textPrimary,
                      ),
                      decoration: InputDecoration(
                        border: InputBorder.none,
                        hintText: '0.00',
                        hintStyle: TextStyle(color: AppTheme.textTertiary),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // Quick amount selection
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: ["500", "1000", "5000", "10000"].map((amt) {
            return Expanded(
              child: GestureDetector(
                onTap: () => _selectQuickAmount(amt),
                child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: 4),
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  decoration: BoxDecoration(
                    color: AppTheme.darkSurface,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppTheme.darkBorder),
                  ),
                  child: Center(
                    child: Text(
                      '₹$amt',
                      style: GoogleFonts.outfit(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                  ),
                ),
              ),
            );
          }).toList(),
        ),
        const SizedBox(height: 32),

        ElevatedButton(
          style: ElevatedButton.styleFrom(
            backgroundColor: AppTheme.techBlue,
            foregroundColor: AppTheme.onLime,
            padding: const EdgeInsets.symmetric(vertical: 16),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
            ),
            elevation: 8,
          ),
          onPressed: _executeRecharge,
          child: Text(
            'PROCEED TO RECHARGE',
            style: GoogleFonts.outfit(
              fontSize: 13,
              fontWeight: FontWeight.bold,
              letterSpacing: 0.8,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildRedirectionLoader() {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const SizedBox(height: 80),
          const CircularProgressIndicator(color: AppTheme.techBlue),
          const SizedBox(height: 24),
          Text(
            "REDIRECTING TO UPI APP",
            style: GoogleFonts.outfit(
              fontSize: 14,
              fontWeight: FontWeight.w900,
              color: AppTheme.textPrimary,
              letterSpacing: 1.2,
            ),
          ),
          const SizedBox(height: 12),
          Padding(
            padding: EdgeInsets.symmetric(horizontal: 40.0),
            child: Text(
              "Launching system app chooser... Complete the payment in your preferred UPI app.",
              style: TextStyle(
                color: AppTheme.textSecondary,
                fontSize: 12,
                height: 1.5,
              ),
              textAlign: TextAlign.center,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSuccessScreen() {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const SizedBox(height: 40),
        Container(
          width: 80,
          height: 80,
          decoration: BoxDecoration(
            color: AppTheme.successGreen.withOpacity(0.15),
            shape: BoxShape.circle,
            border: Border.all(color: AppTheme.successGreen.withOpacity(0.3)),
          ),
          child: const Icon(
            Icons.check_circle_outline,
            color: AppTheme.successGreen,
            size: 40,
          ),
        ),
        const SizedBox(height: 24),
        Text(
          'Recharge Successful',
          style: GoogleFonts.outfit(
            fontSize: 20,
            fontWeight: FontWeight.bold,
            color: AppTheme.textPrimary,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          '₹${_rechargeAmount.toStringAsFixed(2)} has been added to your vault balance.',
          style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 48),
        ElevatedButton(
          style: ElevatedButton.styleFrom(
            backgroundColor: AppTheme.darkSurface,
            foregroundColor: Colors.white,
            padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: BorderSide(color: AppTheme.darkBorder),
            ),
          ),
          onPressed: () {
            Navigator.pop(context);
          },
          child: Text(
            'RETURN TO VAULT',
            style: GoogleFonts.outfit(
              fontSize: 12,
              fontWeight: FontWeight.bold,
              letterSpacing: 0.8,
            ),
          ),
        ),
      ],
    );
  }
}

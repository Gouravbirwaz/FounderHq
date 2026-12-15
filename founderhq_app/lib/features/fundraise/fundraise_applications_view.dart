import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:upi_india/upi_india.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:dio/dio.dart';
import '../../core/providers/fundraise_provider.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/campaign_provider.dart';
import 'fundraise_apply_view.dart';
import 'fundraise_admin_view.dart';
import 'fundraise_session_detail_view.dart';
import 'fundraise_live_session_view.dart';
import 'fundraise_payment_success_view.dart';

class FundraiseApplicationsView extends ConsumerStatefulWidget {
  const FundraiseApplicationsView({Key? key}) : super(key: key);

  @override
  ConsumerState<FundraiseApplicationsView> createState() => _FundraiseApplicationsViewState();
}

class _FundraiseApplicationsViewState extends ConsumerState<FundraiseApplicationsView> {
  Future<void> _refresh() async {
    ref.invalidate(fundraiseApplicationsProvider);
  }

  Color _getStatusColor(String status) {
    switch (status.toLowerCase()) {
      case 'pending_review':
        return Colors.orangeAccent;
      case 'kyb_in_progress':
        return Colors.amber;
      case 'pending_manual_review':
        return Colors.purpleAccent;
      case 'approved':
      case 'slot_payment_pending':
        return Colors.tealAccent;
      case 'slot_paid':
        return Colors.greenAccent;
      case 'scheduled':
        return Colors.purpleAccent;
      case 'active':
      case 'live':
        return Colors.redAccent;
      case 'completed':
        return Colors.green;
      case 'failed':
      case 'rejected':
        return Colors.redAccent;
      case 'info_requested':
        return Colors.cyan;
      default:
        return AppTheme.textSecondary;
    }
  }

  String _getStatusLabel(String status) {
    switch (status.toLowerCase()) {
      case 'pending_review':
        return 'PENDING REVIEW';
      case 'kyb_in_progress':
        return 'KYB IN PROGRESS';
      case 'pending_manual_review':
        return 'IN MANUAL REVIEW';
      case 'approved':
      case 'slot_payment_pending':
        return 'APPROVED - FEE PENDING';
      case 'slot_paid':
        return 'SLOT FEE PAID';
      case 'scheduled':
        return 'PITCH SCHEDULED';
      case 'active':
      case 'live':
        return 'LIVE NOW';
      case 'completed':
        return 'COMPLETED';
      case 'failed':
        return 'FAILED';
      case 'rejected':
        return 'REJECTED';
      case 'info_requested':
        return 'INFO REQUESTED';
      default:
        return status.toUpperCase().replaceAll('_', ' ');
    }
  }

  void _triggerKyb(String appId) async {
    final scaffoldMessenger = ScaffoldMessenger.of(context);
    final success = await ref.read(fundraiseActionProvider.notifier).triggerKYB(appId);
    if (success) {
      scaffoldMessenger.showSnackBar(
        SnackBar(
          backgroundColor: AppTheme.gold,
          content: Text('Automated KYB verification triggered!', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
        ),
      );
      _refresh();
    } else {
      scaffoldMessenger.showSnackBar(
        SnackBar(content: Text('Error triggering KYB: ${ref.read(fundraiseActionProvider).error ?? "Unknown error"}')),
      );
    }
  }

  bool _isLoading = false;

  String _getBankNameFromCode(String code) {
    final bankMap = {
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

  void _paySlotFeeWithUPI(String appId, String companyName, double amount) async {
    setState(() => _isLoading = true);
    
    final refId = 'upi_slot_${DateTime.now().millisecondsSinceEpoch}';
    final receiverId = dotenv.get('UPI_RECEIVER_ID', fallback: 'founderhq@yesbank');
    final receiverName = dotenv.get('UPI_RECEIVER_NAME', fallback: 'FounderHQ');

    // Extract bank name from UPI ID
    String bankName = 'Bank';
    if (receiverId.contains('@')) {
      final bankCode = receiverId.split('@')[1];
      bankName = _getBankNameFromCode(bankCode);
    }
    final displayName = '$receiverName - $bankName';

    try {
      final upiIndia = UpiIndia();
      final apps = await upiIndia.getAllUpiApps(mandatoryTransactionId: false);
      
      if (apps.isEmpty) {
        await _executeDirectUpiLinkFallback(appId, companyName, amount, refId, displayName);
        return;
      }

      if (!mounted) return;
      final selectedApp = await showModalBottomSheet<UpiApp>(
        context: context,
        backgroundColor: AppTheme.charcoal,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        builder: (context) {
          return Container(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'SELECT UPI PAYMENT APP',
                  style: GoogleFonts.inter(
                    color: AppTheme.textSecondary,
                    fontSize: 10,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.2,
                  ),
                ),
                const SizedBox(height: 16),
                GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 4,
                    mainAxisSpacing: 16,
                    crossAxisSpacing: 16,
                  ),
                  itemCount: apps.length,
                  itemBuilder: (context, idx) {
                    final app = apps[idx];
                    return GestureDetector(
                      onTap: () => Navigator.pop(context, app),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Image.memory(
                            app.icon,
                            width: 40,
                            height: 40,
                            errorBuilder: (c, e, s) => Icon(Icons.payment, color: AppTheme.textPrimary, size: 40),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            app.name,
                            style: TextStyle(color: AppTheme.textSecondary, fontSize: 10),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ],
            ),
          );
        },
      );

      if (selectedApp == null) {
        setState(() => _isLoading = false);
        return;
      }

      final UpiResponse response = await upiIndia.startTransaction(
        app: selectedApp,
        receiverUpiId: receiverId,
        receiverName: receiverName,
        transactionRefId: refId,
        transactionNote: 'Venture Slot Fee Payment',
        amount: amount,
      );

      if (response.status == UpiPaymentStatus.SUCCESS) {
        await _confirmPaymentOnBackend(appId, companyName, amount, refId);
      } else {
        throw Exception("UPI transaction status is ${response.status}");
      }
    } catch (e) {
      try {
        await _executeDirectUpiLinkFallback(appId, companyName, amount, refId, displayName);
      } catch (fallbackError) {
        String errorMsg = "UPI Transaction failed";
        if (fallbackError is DioException) {
          errorMsg = fallbackError.response?.data?['detail'] ?? errorMsg;
        } else {
          errorMsg = fallbackError.toString();
        }
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMsg)));
        }
      }
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  Future<void> _executeDirectUpiLinkFallback(
      String appId, String companyName, double amount, String refId, String displayName) async {
    final receiverId = dotenv.get('UPI_RECEIVER_ID', fallback: 'founderhq@yesbank');
    final upiUri = Uri.parse(
      "upi://pay?pa=$receiverId&pn=${Uri.encodeComponent(displayName)}&am=${amount.toStringAsFixed(2)}&tr=$refId&cu=INR&tn=Venture+Slot+Fee+Payment",
    );

    final launched = await launchUrl(
      upiUri,
      mode: LaunchMode.externalApplication,
    );
    if (!launched) {
      throw Exception("Could not launch UPI deep link fallback");
    }
    await _confirmPaymentOnBackend(appId, companyName, amount, refId);
  }

  Future<void> _confirmPaymentOnBackend(
      String appId, String companyName, double amount, String refId) async {
    final scaffoldMessenger = ScaffoldMessenger.of(context);
    final receiptNo = await ref.read(fundraiseActionProvider.notifier).paySlotFeeWithUPI(appId, refId);
    if (receiptNo != null) {
      scaffoldMessenger.showSnackBar(
        SnackBar(
          backgroundColor: AppTheme.gold,
          content: Text('Slot fee paid successfully via UPI!', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
        ),
      );
      if (mounted) {
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => FundraisePaymentSuccessView(
              companyName: companyName,
              amount: amount,
              receiptNo: receiptNo,
            ),
          ),
        ).then((_) => _refresh());
      }
    } else {
      if (mounted) {
        final error = ref.read(fundraiseActionProvider).error;
        scaffoldMessenger.showSnackBar(
          SnackBar(content: Text('Error confirming slot fee payment: ${error ?? "Unknown error"}')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final appsAsync = ref.watch(fundraiseApplicationsProvider);
    final campaignsAsync = ref.watch(campaignsListProvider);
    final authState = ref.watch(authProvider);
    final user = authState.user;
    final userId = user?['id']?.toString() ?? user?['_id']?.toString() ?? '';
    final isAdmin = user != null && (user['role']?.toString().toLowerCase() == 'admin' || user['role']?.toString().toLowerCase() == 'administrator');

    return appsAsync.when(
      loading: () => Scaffold(
        backgroundColor: AppTheme.darkBg,
        body: Center(child: CircularProgressIndicator(color: AppTheme.gold)),
      ),
      error: (err, stack) => Scaffold(
        backgroundColor: AppTheme.darkBg,
        body: RefreshIndicator(
          onRefresh: _refresh,
          color: Colors.cyanAccent,
          backgroundColor: AppTheme.darkCard,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(24),
            children: [
              SizedBox(
                height: MediaQuery.of(context).size.height * 0.8,
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.red.withOpacity(0.05),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: Colors.redAccent.withOpacity(0.2)),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text('Error loading applications: $err', style: const TextStyle(color: Colors.redAccent)),
                        const SizedBox(height: 12),
                        Text('Pull down to retry', style: TextStyle(color: AppTheme.textTertiary, fontSize: 11)),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      data: (applications) {
        if (applications.isEmpty) {
          return Scaffold(
            backgroundColor: AppTheme.darkBg,
            appBar: AppBar(
              backgroundColor: Colors.transparent,
              elevation: 0,
              automaticallyImplyLeading: false,
              title: Text(
                'Venture Fundraising',
                style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 24, color: AppTheme.textPrimary),
              ),
            ),
            body: RefreshIndicator(
              onRefresh: _refresh,
              color: Colors.cyanAccent,
              backgroundColor: AppTheme.darkCard,
              child: SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(32),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    SizedBox(height: MediaQuery.of(context).size.height * 0.1),
                    Container(
                      padding: const EdgeInsets.all(20),
                      decoration: BoxDecoration(
                        color: AppTheme.darkSurface,
                        shape: BoxShape.circle,
                        border: Border.all(color: AppTheme.darkBorder),
                      ),
                      child: Icon(Icons.monetization_on_outlined, size: 48, color: AppTheme.textTertiary),
                    ),
                    const SizedBox(height: 24),
                    Text(
                      'Raise Venture Capital',
                      style: GoogleFonts.inter(fontSize: 20, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Submit your venture application to pitch live to over 5,000+ verified angel investors on FounderHQ.',
                      textAlign: TextAlign.center,
                      style: GoogleFonts.inter(fontSize: 13, color: AppTheme.textSecondary, height: 1.5),
                    ),
                    const SizedBox(height: 32),
                    ElevatedButton.icon(
                      onPressed: () async {
                        final result = await Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => const FundraiseApplyView()),
                        );
                        if (result == true) {
                          _refresh();
                        }
                      },
                      icon: const Icon(Icons.rocket_launch, size: 16),
                      label: const Text('Apply to Pitch', style: TextStyle(fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
            ),
          );
        }

        final app = applications.first as Map<String, dynamic>;
        final status = app['status']?.toString() ?? 'pending_review';
        
        // If status is live, embed the FundraiseLiveSessionView directly
        final session = app['session'];
        final isLive = status.toLowerCase() == 'live' || (session != null && session['status']?.toString().toLowerCase() == 'live');
        
        if (isLive && session != null) {
          final sessionId = session['id'] ?? session['_id'];
          return FundraiseLiveSessionView(sessionId: sessionId);
        }

        // Render dashboard for the latest application
        final statusColor = _getStatusColor(status);
        final statusLabel = _getStatusLabel(status);
        final softCap = (app['funding_goal_soft_cap'] ?? 0.0).toDouble();
        final hardCap = (app['funding_goal_hard_cap'] ?? 0.0).toDouble();
        final duration = app['requested_duration_minutes'] ?? 60;
        final roundType = app['round_type']?.toString().toUpperCase() ?? 'EQUITY';

        return Scaffold(
          backgroundColor: AppTheme.darkBg,
          appBar: AppBar(
            backgroundColor: Colors.transparent,
            elevation: 0,
            automaticallyImplyLeading: false,
            title: Text(
              'Venture Dashboard',
              style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 24, color: AppTheme.textPrimary),
            ),
            actions: [
              if (isAdmin)
                Padding(
                  padding: const EdgeInsets.only(right: 16.0),
                  child: OutlinedButton.icon(
                    onPressed: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const FundraiseAdminView()),
                      );
                    },
                    icon: const Icon(Icons.admin_panel_settings, size: 16, color: Colors.redAccent),
                    label: const Text('Admin Panel', style: TextStyle(fontSize: 11, color: Colors.redAccent, fontWeight: FontWeight.bold)),
                    style: OutlinedButton.styleFrom(
                      side: const BorderSide(color: Colors.redAccent),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    ),
                  ),
                ),
            ],
          ),
          body: RefreshIndicator(
            onRefresh: _refresh,
            color: Colors.cyanAccent,
            backgroundColor: AppTheme.darkCard,
            child: ListView(
              padding: const EdgeInsets.all(24),
              physics: const AlwaysScrollableScrollPhysics(),
              children: [
                Container(
                  decoration: BoxDecoration(
                    color: AppTheme.darkCard,
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(color: AppTheme.darkBorder),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(24),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Card Header
                        Padding(
                          padding: const EdgeInsets.all(20),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      app['company_name'] ?? 'Untitled Venture',
                                      style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: statusColor.withOpacity(0.1),
                                      borderRadius: BorderRadius.circular(8),
                                      border: Border.all(color: statusColor.withOpacity(0.3), width: 1),
                                    ),
                                    child: Text(
                                      statusLabel,
                                      style: GoogleFonts.inter(color: statusColor, fontSize: 10, fontWeight: FontWeight.bold, letterSpacing: 0.5),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                app['sector']?.toString().toUpperCase() ?? 'OTHER',
                                style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.cyan),
                              ),
                              const SizedBox(height: 12),
                              Text(
                                app['company_description'] ?? '',
                                style: GoogleFonts.inter(fontSize: 13, color: AppTheme.textSecondary, height: 1.4),
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                              const SizedBox(height: 16),
                              Divider(color: AppTheme.darkBorder),
                              const SizedBox(height: 12),
                              
                              // Detail Rows
                              _buildCardDetail('Round Type', roundType),
                              _buildCardDetail('Soft Cap target', '₹${softCap.toStringAsFixed(0)}'),
                              _buildCardDetail('Hard Cap target', '₹${hardCap.toStringAsFixed(0)}'),
                              _buildCardDetail('Requested Pitch Duration', '$duration Mins'),
                              
                              if (app['rejection_reason'] != null) ...[
                                const SizedBox(height: 12),
                                Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: Colors.red.withOpacity(0.03),
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(color: Colors.redAccent.withOpacity(0.1)),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      const Text('Rejection Reason:', style: TextStyle(color: Colors.redAccent, fontSize: 11, fontWeight: FontWeight.bold)),
                                      const SizedBox(height: 4),
                                      Text(app['rejection_reason'], style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
                                    ],
                                  ),
                                ),
                              ],

                              if (app['info_request_message'] != null) ...[
                                const SizedBox(height: 12),
                                Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: Colors.cyan.withOpacity(0.03),
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(color: Colors.cyan.withOpacity(0.1)),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      const Text('Information Requested:', style: TextStyle(color: Colors.cyan, fontSize: 11, fontWeight: FontWeight.bold)),
                                      const SizedBox(height: 4),
                                      Text(app['info_request_message'], style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
                                    ],
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),

                        // Action Bar at bottom of card
                        if (status == 'pending_review' && app['kyb_status'] != 'passed') ...[
                          Container(
                            color: AppTheme.darkSurface,
                            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                            child: ElevatedButton.icon(
                              onPressed: () => _triggerKyb(app['id'] ?? app['_id']),
                              icon: const Icon(Icons.fingerprint, size: 16),
                              label: const Text('Complete KYB Business Verification', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: Colors.cyan,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(vertical: 12),
                              ),
                            ),
                          ),
                        ] else if (status == 'approved' || status == 'slot_payment_pending') ...[
                          Container(
                            color: AppTheme.darkSurface,
                            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Text('Slot Fee Due:', style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
                                    Text('₹${(app['slot_fee_amount'] ?? 10000.0).toStringAsFixed(0)}', style: const TextStyle(color: Colors.greenAccent, fontWeight: FontWeight.bold, fontSize: 13)),
                                  ],
                                ),
                                const SizedBox(height: 12),
                                ElevatedButton.icon(
                                  onPressed: _isLoading ? null : () => _paySlotFeeWithUPI(
                                    app['id'] ?? app['_id'],
                                    app['company_name'] ?? 'Venture',
                                    (app['slot_fee_amount'] ?? 10000.0).toDouble(),
                                  ),
                                  icon: _isLoading 
                                    ? SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(color: AppTheme.textPrimary, strokeWidth: 2),
                                      )
                                    : const Icon(Icons.payment, size: 16),
                                  label: Text(
                                    _isLoading ? 'Processing UPI Payment...' : 'Pay Slot Fee via UPI',
                                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                                  ),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: Colors.greenAccent,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(vertical: 12),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),

                // Active Campaign Listing or launch campaign card
                (() {
                  final List<dynamic> campaigns = campaignsAsync.value ?? [];
                  Map<String, dynamic>? myCampaign;
                  for (final c in campaigns) {
                    if (c is Map && c['owner_id']?.toString() == userId) {
                      myCampaign = Map<String, dynamic>.from(c);
                      break;
                    }
                  }

                  if (myCampaign != null) {
                    final double r = (myCampaign['amount_raised'] ?? 0.0).toDouble();
                    final double g = (myCampaign['funding_goal'] ?? 1.0).toDouble();
                    final double progressVal = (r / g).clamp(0.0, 1.0);

                    return Padding(
                      padding: const EdgeInsets.only(top: 24.0),
                      child: Container(
                        padding: const EdgeInsets.all(20),
                        decoration: BoxDecoration(
                          color: AppTheme.darkCard,
                          borderRadius: BorderRadius.circular(24),
                          border: Border.all(color: Colors.indigoAccent.withOpacity(0.3)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  'Active Fundraising Round',
                                  style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 16, color: AppTheme.textPrimary),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: Colors.green.withOpacity(0.1),
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(color: Colors.green.withOpacity(0.3)),
                                  ),
                                  child: const Text(
                                    'ACTIVE',
                                    style: TextStyle(color: Colors.greenAccent, fontSize: 9, fontWeight: FontWeight.bold),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 16),
                            _buildCardDetail('Round Title', myCampaign['title']?.toString() ?? 'Fundraising Round'),
                            _buildCardDetail('Funding Goal', '₹${g.toStringAsFixed(0)}'),
                            _buildCardDetail('Amount Raised', '₹${r.toStringAsFixed(0)}'),
                            _buildCardDetail('Equity Offered', '${myCampaign['equity_offered']}%'),
                            const SizedBox(height: 16),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(4),
                              child: LinearProgressIndicator(
                                value: progressVal,
                                backgroundColor: AppTheme.darkBorder,
                                color: Colors.greenAccent,
                                minHeight: 8,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  } else if (status.toLowerCase() == 'approved' || status.toLowerCase() == 'slot_paid' || status.toLowerCase() == 'scheduled') {
                    return Padding(
                      padding: const EdgeInsets.only(top: 24.0),
                      child: Container(
                        padding: const EdgeInsets.all(20),
                        decoration: BoxDecoration(
                          color: AppTheme.darkCard,
                          borderRadius: BorderRadius.circular(24),
                          border: Border.all(color: Colors.deepPurpleAccent.withOpacity(0.3)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                const Icon(Icons.rocket_launch, color: Colors.purpleAccent, size: 20),
                                const SizedBox(width: 8),
                                Text(
                                  'Launch Fundraising Round',
                                  style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 16, color: AppTheme.textPrimary),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'Your venture onboarding compliance check is verified! You can now launch your fundraising campaign round and deal room.',
                              style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.4),
                            ),
                            const SizedBox(height: 16),
                            SizedBox(
                              width: double.infinity,
                              child: ElevatedButton.icon(
                                onPressed: () => _showCreateCampaignForm(context, app),
                                icon: const Icon(Icons.add, size: 16),
                                label: const Text('Setup Campaign Round', style: TextStyle(fontWeight: FontWeight.bold)),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: Colors.purpleAccent,
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(vertical: 14),
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  }
                  return const SizedBox.shrink();
                })(),
              ],
            ),
          ),
        );
      },
    );
  }

  void _showCreateCampaignForm(BuildContext context, Map<String, dynamic> app) {
    final titleController = TextEditingController(text: 'Fundraising Round for ${app['company_name']}');
    final descController = TextEditingController(text: app['company_description'] ?? '');
    final goalController = TextEditingController(text: (app['funding_goal_hard_cap'] ?? 5000000.0).toString());
    final valuationController = TextEditingController(text: '50000000');
    final equityController = TextEditingController(text: '10');
    final minTicketController = TextEditingController(text: '100000');
    final maxTicketController = TextEditingController(text: '1000000');

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Container(
              height: MediaQuery.of(context).size.height * 0.85,
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.only(
                  topLeft: Radius.circular(28),
                  topRight: Radius.circular(28),
                ),
              ),
              child: ClipRRect(
                borderRadius: const BorderRadius.only(
                  topLeft: Radius.circular(28),
                  topRight: Radius.circular(28),
                ),
                child: Scaffold(
                  backgroundColor: Colors.transparent,
                  appBar: AppBar(
                    backgroundColor: Colors.transparent,
                    elevation: 0,
                    title: Text(
                      'Setup Raise Round',
                      style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 18),
                    ),
                    leading: IconButton(
                      icon: const Icon(Icons.close),
                      onPressed: () => Navigator.pop(context),
                    ),
                  ),
                  body: ListView(
                    padding: const EdgeInsets.all(24),
                    children: [
                      Text(
                        'Campaign Listings Details',
                        style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.bold, color: AppTheme.textTertiary),
                      ),
                      const SizedBox(height: 16),
                      _buildFormTextField(titleController, 'Campaign Title'),
                      const SizedBox(height: 12),
                      _buildFormTextField(descController, 'Campaign Description', maxLines: 3),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(child: _buildFormTextField(goalController, 'Raise Target (₹)', keyboardType: TextInputType.number)),
                          const SizedBox(width: 12),
                          Expanded(child: _buildFormTextField(valuationController, 'Valuation (₹)', keyboardType: TextInputType.number)),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(child: _buildFormTextField(equityController, 'Equity (%)', keyboardType: TextInputType.number)),
                          const SizedBox(width: 12),
                          Expanded(child: _buildFormTextField(minTicketController, 'Min Ticket (₹)', keyboardType: TextInputType.number)),
                        ],
                      ),
                      const SizedBox(height: 12),
                      _buildFormTextField(maxTicketController, 'Max Ticket (₹)', keyboardType: TextInputType.number),
                      const SizedBox(height: 24),
                      Text(
                        'Structured Use of Funds',
                        style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.bold, color: AppTheme.textTertiary),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Product: 40%, Hiring: 20%, GTM: 20%, Operations: 10%, Reserve: 10% (100% total)',
                        style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textTertiary),
                      ),
                      const SizedBox(height: 32),
                      ElevatedButton(
                        onPressed: () async {
                          final title = titleController.text.trim();
                          final desc = descController.text.trim();
                          final goal = double.tryParse(goalController.text) ?? 0.0;
                          final valuation = double.tryParse(valuationController.text) ?? 10000000.0;
                          final equity = double.tryParse(equityController.text) ?? 0.0;
                          final minTicket = double.tryParse(minTicketController.text) ?? 10000.0;
                          final maxTicket = double.tryParse(maxTicketController.text) ?? 100000.0;

                          if (title.isEmpty || desc.isEmpty || goal <= 0) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(content: Text('Please fill all mandatory fields.')),
                            );
                            return;
                          }

                          final tranches = [
                            {'label': 'Milestone 1: Initial Close & Statutory Filing', 'pct': 40},
                            {'label': 'Milestone 2: Product & Commercialization', 'pct': 35},
                            {'label': 'Milestone 3: Scale Target Audit', 'pct': 25},
                          ];

                          final useOfFunds = [
                            {'label': 'product', 'pct': 40},
                            {'label': 'hiring', 'pct': 20},
                            {'label': 'gtm', 'pct': 20},
                            {'label': 'operations', 'pct': 10},
                            {'label': 'reserve', 'pct': 10},
                          ];

                          final List<Map<String, dynamic>> docs = [];
                          final rawAddDocs = (app['additional_documents'] as List<dynamic>?) ?? [];
                          for (final d in rawAddDocs) {
                            if (d is Map && d['url'] != null && !d['url'].toString().contains('mock-storage')) {
                              docs.add({
                                'name': d['name'] ?? 'Compliance Document',
                                'file_url': d['url'],
                                'category': d['category'] ?? 'diligence',
                              });
                            }
                          }
                          final pitchUrl = app['pitch_deck_url']?.toString() ?? '';
                          if (pitchUrl.isNotEmpty && !pitchUrl.contains('mock-storage')) {
                            docs.add({'name': 'Pitch Deck', 'file_url': pitchUrl, 'category': 'diligence'});
                          }

                          if (docs.length < 3) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(content: Text('Please launch from Funding Terminal (+ Launch) to upload 3 S3 compliance documents.')),
                            );
                            return;
                          }

                          Navigator.pop(context); // Close bottom sheet
                          
                          final success = await ref.read(campaignActionProvider.notifier).createCampaign(
                            companyName: app['company_name']?.toString(),
                            title: title,
                            description: desc,
                            sector: app['sector']?.toString() ?? 'Technology',
                            valuation: valuation,
                            minInvestment: minTicket,
                            maxInvestment: maxTicket,
                            fundingGoal: goal,
                            minThresholdPct: 70.0,
                            equityOffered: equity,
                            deadlineDays: 30,
                            useOfFunds: useOfFunds,
                            tranches: tranches,
                            documents: docs,
                          );

                          if (success) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                backgroundColor: AppTheme.gold,
                                content: Text('Fundraising campaign round launched successfully!', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                              ),
                            );
                            _refresh();
                          } else {
                            final error = ref.read(campaignActionProvider).error;
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text('Failed to launch campaign: ${error ?? "Check limits"}')),
                            );
                          }
                        },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.purpleAccent,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        child: const Text('Launch Raising Round', style: TextStyle(fontWeight: FontWeight.bold)),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildFormTextField(TextEditingController controller, String label, {int maxLines = 1, TextInputType keyboardType = TextInputType.text}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.bold, color: AppTheme.textSecondary, letterSpacing: 0.5),
        ),
        const SizedBox(height: 6),
        TextField(
          controller: controller,
          maxLines: maxLines,
          keyboardType: keyboardType,
          style: TextStyle(color: AppTheme.textPrimary, fontSize: 13),
          decoration: InputDecoration(
            fillColor: AppTheme.darkSurface,
            filled: true,
            hintStyle: TextStyle(color: AppTheme.textTertiary, fontSize: 12),
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: AppTheme.darkBorder),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: const BorderSide(color: Colors.purpleAccent),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildCardDetail(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12)),
          Text(value, style: GoogleFonts.inter(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 12)),
        ],
      ),
    );
  }
}

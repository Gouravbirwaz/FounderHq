import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/api_client.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/razorpay_checkout_sheet.dart';
import '../../shared/upi_app_picker_sheet.dart';

class FeatureRow {
  final String label;
  final String starter;
  final String pro;
  final String scale;

  const FeatureRow({
    required this.label,
    required this.starter,
    required this.pro,
    required this.scale,
  });
}

const List<FeatureRow> _featureRows = [
  FeatureRow(label: 'Huddle Calls', starter: '3/mo · 30 min', pro: 'Unlimited · 60 min', scale: 'Unlimited · No cap'),
  FeatureRow(label: 'Deal Room Vault', starter: '100 MB', pro: '5 GB', scale: '50 GB'),
  FeatureRow(label: 'Cap Table Scenarios', starter: '1 scenario', pro: '5 scenarios', scale: 'Unlimited + export'),
  FeatureRow(label: 'Live Fundraise Access', starter: 'Browse & NDA', pro: 'Active Commitments', scale: 'Full Institutional'),
  FeatureRow(label: 'AI Pitch Griller & R&D', starter: 'Starter quota', pro: 'Standard quota', scale: 'Priority unlimited'),
  FeatureRow(label: 'Support SLA', starter: '—', pro: 'Priority email', scale: 'Dedicated partner'),
];

class PlanInfo {
  final String id;
  final String tier;
  final String name;
  final String subtitle;
  final double monthlyInr;
  final double annualInr;
  final bool isRecommended;

  const PlanInfo({
    required this.id,
    required this.tier,
    required this.name,
    required this.subtitle,
    required this.monthlyInr,
    required this.annualInr,
    this.isRecommended = false,
  });

  double priceForCycle(String cycle) => cycle == 'annual' ? annualInr : monthlyInr;

  String formattedPrice(String cycle) {
    final val = priceForCycle(cycle);
    if (val <= 0) return '₹0';
    final intVal = val.round();
    final raw = intVal.toString();
    if (raw.length > 3) {
      return '₹${raw.substring(0, raw.length - 3)},${raw.substring(raw.length - 3)}';
    }
    return '₹$raw';
  }

  String featureValue(FeatureRow row) {
    switch (id) {
      case 'free':
        return row.starter;
      case 'pro':
        return row.pro;
      case 'scale':
        return row.scale;
      default:
        return '—';
    }
  }
}

class BillingView extends ConsumerStatefulWidget {
  const BillingView({Key? key}) : super(key: key);

  @override
  ConsumerState<BillingView> createState() => _BillingViewState();
}

class _BillingViewState extends ConsumerState<BillingView> {
  String _activePlan = 'free';
  String _subStatus = 'inactive';
  String? _expiresAt;
  String _billingCycle = 'monthly';
  bool _loading = true;
  bool _cancelling = false;

  List<PlanInfo> _plans = const [
    PlanInfo(
      id: 'free',
      tier: 'TIER 01',
      name: 'Starter',
      subtitle: 'Early validation and ecosystem discovery.',
      monthlyInr: 0,
      annualInr: 0,
    ),
    PlanInfo(
      id: 'pro',
      tier: 'TIER 02 · RECOMMENDED',
      name: 'Founder Pro',
      subtitle: 'Active fundraising, Deal Rooms, and AI diligence.',
      monthlyInr: 999,
      annualInr: 9590,
      isRecommended: true,
    ),
    PlanInfo(
      id: 'scale',
      tier: 'TIER 03',
      name: 'Startup Scale',
      subtitle: 'Institutional syndicate workflows and priority AI.',
      monthlyInr: 4999,
      annualInr: 47990,
    ),
  ];

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    final client = ref.read(apiClientProvider);
    try {
      final results = await Future.wait([
        client.dio.get('/api/v1/billing/subscription'),
        client.dio.get('/api/v1/billing/plans'),
      ]);
      final subRes = results[0];
      final plansRes = results[1];

      if (subRes.statusCode == 200 && subRes.data is Map) {
        final d = subRes.data as Map;
        _activePlan = (d['plan'] ?? 'free').toString();
        _subStatus = (d['status'] ?? 'inactive').toString();
        _expiresAt = d['expires_at']?.toString();
      }

      if (plansRes.statusCode == 200 && plansRes.data is Map && plansRes.data['plans'] is Map) {
        final serverPlans = plansRes.data['plans'] as Map;
        _plans = _plans.map((p) {
          final sp = serverPlans[p.id];
          if (sp is Map) {
            final m = (sp['monthly_inr'] as num?)?.toDouble() ?? p.monthlyInr;
            final a = (sp['annual_inr'] as num?)?.toDouble() ?? p.annualInr;
            return PlanInfo(
              id: p.id,
              tier: p.tier,
              name: sp['name']?.toString() ?? p.name,
              subtitle: p.subtitle,
              monthlyInr: m,
              annualInr: a,
              isRecommended: p.isRecommended,
            );
          }
          return p;
        }).toList();
      }
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _cancelSubscription() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppTheme.darkCard,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: AppTheme.darkBorder),
        ),
        title: Text('Cancel Subscription?', style: GoogleFonts.inter(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 16)),
        content: Text(
          'Your paid subscription will stop auto-renewing. You can re-upgrade anytime.',
          style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 13),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text('KEEP PLAN', style: TextStyle(color: AppTheme.textSecondary))),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.roseRed, foregroundColor: Colors.white),
            child: const Text('CANCEL PLAN'),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    setState(() => _cancelling = true);
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/billing/cancel');
      ref.read(authProvider.notifier).refreshUser();
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Subscription cancelled.'), backgroundColor: AppTheme.gold),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to cancel: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _cancelling = false);
    }
  }

  void _openCheckout(PlanInfo plan) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => BillSlipView(
          plan: plan,
          billingCycle: _billingCycle,
          onPaymentComplete: () {
            ref.read(authProvider.notifier).refreshUser();
            _loadData();
          },
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bool isPaidActive = _activePlan != 'free' && (_subStatus == 'active' || _subStatus == 'pending_verification');

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      body: SafeArea(
        child: _loading
            ? Center(child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 2))
            : RefreshIndicator(
                color: AppTheme.gold,
                backgroundColor: AppTheme.darkCard,
                onRefresh: _loadData,
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 88),
                  children: [
                    // Header padded for drawer button on mobile
                    Padding(
                      padding: const EdgeInsets.only(left: 48, right: 4, bottom: 16),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              'Billing & Plans',
                              style: GoogleFonts.outfit(
                                color: AppTheme.textPrimary,
                                fontSize: 21,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: AppTheme.goldSoft,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: AppTheme.gold.withOpacity(0.35)),
                            ),
                            child: Text(
                              _activePlan.toUpperCase(),
                              style: GoogleFonts.jetBrainsMono(
                                color: AppTheme.gold,
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    // Active Subscription Card
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: AppTheme.darkCard,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(
                          color: _subStatus == 'active'
                              ? AppTheme.emerald.withOpacity(0.45)
                              : _subStatus == 'pending_verification'
                                  ? AppTheme.warnAmber.withOpacity(0.45)
                                  : AppTheme.darkBorder,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(
                                _subStatus == 'active'
                                    ? Icons.verified_outlined
                                    : _subStatus == 'pending_verification'
                                        ? Icons.hourglass_top_rounded
                                        : Icons.workspace_premium_outlined,
                                color: _subStatus == 'active'
                                    ? AppTheme.emerald
                                    : _subStatus == 'pending_verification'
                                        ? AppTheme.warnAmber
                                        : AppTheme.gold,
                                size: 18,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  _subStatus == 'active'
                                      ? 'Active ${_activePlan.toUpperCase()} Membership'
                                      : _subStatus == 'pending_verification'
                                          ? 'UPI UTR Verification Pending'
                                          : 'Free Starter Tier Active',
                                  style: GoogleFonts.inter(
                                    color: AppTheme.textPrimary,
                                    fontSize: 14,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                              if (isPaidActive && _subStatus == 'active')
                                TextButton(
                                  onPressed: _cancelling ? null : _cancelSubscription,
                                  style: TextButton.styleFrom(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                    minimumSize: Size.zero,
                                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                  ),
                                  child: Text(
                                    _cancelling ? '...' : 'CANCEL',
                                    style: GoogleFonts.jetBrainsMono(
                                      color: AppTheme.roseRed,
                                      fontSize: 10,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                          if ((_expiresAt ?? '').isNotEmpty) ...[
                            const SizedBox(height: 6),
                            Text(
                              'Valid until ${_expiresAt!.split('T').first}',
                              style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 11),
                            ),
                          ],
                          if (_subStatus == 'pending_verification') ...[
                            const SizedBox(height: 6),
                            Text(
                              'Your manual UTR reference is queued for reconciliation.',
                              style: GoogleFonts.inter(color: AppTheme.warnAmber, fontSize: 12),
                            ),
                          ],
                        ],
                      ),
                    ),

                    const SizedBox(height: 16),

                    // Monthly / Annual toggle (Screen 3 Pill Selector)
                    Container(
                      padding: const EdgeInsets.all(4),
                      decoration: BoxDecoration(
                        color: AppTheme.card(context),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: AppTheme.border(context)),
                      ),
                      child: Row(
                        children: [
                          _cycleButton('monthly', 'Monthly'),
                          _cycleButton('annual', 'Annual · Save 20%'),
                        ],
                      ),
                    ),

                    const SizedBox(height: 16),

                    // Plan Cards
                    ..._plans.map((plan) => _buildPlanCard(plan)),
                  ],
                ),
              ),
      ),
    );
  }

  Widget _cycleButton(String cycle, String label) {
    final selected = _billingCycle == cycle;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => _billingCycle = cycle),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 11),
          decoration: BoxDecoration(
            color: selected ? AppTheme.limeVolt : Colors.transparent,
            borderRadius: BorderRadius.circular(999),
          ),
          alignment: Alignment.center,
          child: Text(
            label,
            style: GoogleFonts.plusJakartaSans(
              color: selected ? AppTheme.onLime : AppTheme.bodyColor(context),
              fontSize: 12,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPlanCard(PlanInfo plan) {
    final isCurrent = _activePlan == plan.id && _subStatus == 'active';
    final isFree = plan.id == 'free';

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: plan.isRecommended
              ? AppTheme.gold.withOpacity(0.6)
              : isCurrent
                  ? AppTheme.emerald.withOpacity(0.5)
                  : AppTheme.darkBorder,
          width: plan.isRecommended ? 1.4 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                plan.tier,
                style: GoogleFonts.jetBrainsMono(
                  color: plan.isRecommended ? AppTheme.gold : AppTheme.textTertiary,
                  fontSize: 9.5,
                  letterSpacing: 1.4,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const Spacer(),
              if (isCurrent)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppTheme.emerald.withOpacity(0.15),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    'CURRENT',
                    style: GoogleFonts.jetBrainsMono(color: AppTheme.emerald, fontSize: 9, fontWeight: FontWeight.bold),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(plan.name, style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 19, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 3),
                    Text(plan.subtitle, style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12)),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    plan.formattedPrice(_billingCycle),
                    style: GoogleFonts.jetBrainsMono(
                      color: isFree ? AppTheme.textPrimary : AppTheme.gold,
                      fontSize: 22,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  if (!isFree)
                    Text(
                      _billingCycle == 'annual' ? '/ year' : '/ month',
                      style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 10),
                    ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 14),
          Container(height: 1, color: AppTheme.darkBorder),
          const SizedBox(height: 12),
          ..._featureRows.map((row) {
            final val = plan.featureValue(row);
            final disabled = val == '—';
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(
                children: [
                  Icon(
                    disabled ? Icons.remove : Icons.check_circle_outline,
                    size: 15,
                    color: disabled ? AppTheme.textTertiary : AppTheme.gold,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      row.label,
                      style: GoogleFonts.inter(
                        color: disabled ? AppTheme.textTertiary : AppTheme.textSecondary,
                        fontSize: 12,
                      ),
                    ),
                  ),
                  Text(
                    val,
                    style: GoogleFonts.jetBrainsMono(
                      color: disabled ? AppTheme.textTertiary : AppTheme.textPrimary,
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            );
          }),
          if (!isFree) ...[
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              height: 48,
              child: ElevatedButton(
                onPressed: isCurrent ? null : () => _openCheckout(plan),
                style: ElevatedButton.styleFrom(
                  backgroundColor: plan.isRecommended ? AppTheme.limeVolt : AppTheme.surface(context),
                  foregroundColor: plan.isRecommended ? AppTheme.onLime : AppTheme.titleColor(context),
                  disabledBackgroundColor: AppTheme.surface(context),
                  side: plan.isRecommended ? null : BorderSide(color: AppTheme.border(context)),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                  elevation: 0,
                ),
                child: Text(
                  isCurrent ? 'Active Plan' : 'Continue with ${plan.name}',
                  style: GoogleFonts.plusJakartaSans(fontSize: 13.5, fontWeight: FontWeight.w700),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// BillSlipView — Full Checkout: Razorpay Gateway + Tracked Smart UPI QR/UTR
// ═══════════════════════════════════════════════════════════════════════════
class BillSlipView extends ConsumerStatefulWidget {
  final PlanInfo plan;
  final String billingCycle;
  final VoidCallback onPaymentComplete;

  const BillSlipView({
    Key? key,
    required this.plan,
    this.billingCycle = 'monthly',
    required this.onPaymentComplete,
  }) : super(key: key);

  @override
  ConsumerState<BillSlipView> createState() => _BillSlipViewState();
}

class _BillSlipViewState extends ConsumerState<BillSlipView> {
  final TextEditingController _couponCtrl = TextEditingController();
  final TextEditingController _utrCtrl = TextEditingController();

  String _rail = 'razorpay'; // 'razorpay' | 'upi_qr'
  bool _isProcessing = false;
  bool _isSubmittingUtr = false;

  // Smart UPI QR session state
  String? _qrSessionId;
  String? _qrImageUrl;
  String? _merchantVpa;
  double? _payableInr;
  String? _qrMode;
  Timer? _pollTimer;
  bool _isPolling = false;

  @override
  void dispose() {
    _pollTimer?.cancel();
    _couponCtrl.dispose();
    _utrCtrl.dispose();
    super.dispose();
  }

  double get _baseAmount => widget.plan.priceForCycle(widget.billingCycle);

  Future<void> _payWithRazorpay() async {
    setState(() => _isProcessing = true);
    try {
      final client = ref.read(apiClientProvider);
      final coupon = _couponCtrl.text.trim();
      final res = await client.dio.post(
        '/api/v1/billing/create-subscription',
        data: {
          'plan': widget.plan.id,
          'billing_cycle': widget.billingCycle,
          if (coupon.isNotEmpty) 'coupon_code': coupon,
        },
      );

      final data = res.data as Map<String, dynamic>;
      final String sessionId = (data['subscription_id'] ?? '').toString();
      final String keyId = (data['key'] ?? '').toString();
      final int amountRaw = (data['amount'] as num?)?.toInt() ?? (_baseAmount.round() * 100);

      if (keyId.isEmpty || sessionId.isEmpty) {
        throw Exception('Razorpay gateway keys are not configured on server.');
      }

      if (!mounted) return;
      final user = ref.read(authProvider).user;
      final checkoutResult = await RazorpayCheckoutSheet.open(
        context,
        keyId: keyId,
        amountInPaise: amountRaw,
        orderId: sessionId.startsWith('order_') ? sessionId : null,
        subscriptionId: sessionId.startsWith('sub_') ? sessionId : null,
        title: 'FounderHQ',
        description: '${widget.plan.name} (${widget.billingCycle.toUpperCase()})',
        prefillName: user?['name']?.toString(),
        prefillEmail: user?['email']?.toString(),
      );

      if (checkoutResult == null) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Checkout cancelled before completion.')),
          );
        }
        return;
      }

      await client.dio.post(
        '/api/v1/billing/verify-subscription-payment',
        data: {
          'subscription_id': sessionId,
          'payment_id': checkoutResult.paymentId,
          'signature': checkoutResult.signature,
          'plan': widget.plan.id,
          'billing_cycle': widget.billingCycle,
        },
      );

      widget.onPaymentComplete();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Payment verified! ${widget.plan.name} is now active.'),
            backgroundColor: AppTheme.emerald,
          ),
        );
        Navigator.of(context).pop();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Razorpay checkout error: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  Future<void> _payWithPhoneUpiApp() async {
    setState(() => _isProcessing = true);
    _pollTimer?.cancel();
    try {
      final client = ref.read(apiClientProvider);
      final coupon = _couponCtrl.text.trim();
      final res = await client.dio.post(
        '/api/v1/billing/create-upi-qr',
        data: {
          'plan': widget.plan.id,
          'billing_cycle': widget.billingCycle,
          if (coupon.isNotEmpty) 'coupon_code': coupon,
        },
      );
      final data = res.data as Map<String, dynamic>;
      final sessionId = data['session_id']?.toString() ?? 'upi_bill_${DateTime.now().millisecondsSinceEpoch}';
      final vpa = data['merchant_upi_vpa']?.toString();
      final amtPaise = (data['amount'] as num?)?.toDouble();
      final amountInr = amtPaise != null ? amtPaise / 100.0 : _baseAmount;

      if (!mounted) return;
      final upiRes = await UpiAppLauncher.pay(
        context,
        amount: amountInr,
        referenceId: sessionId,
        transactionNote: 'FounderHQ ${widget.plan.name} (${widget.billingCycle})',
        merchantVpa: vpa,
        merchantName: 'FounderHQ',
      );

      if (!mounted) return;
      if (!upiRes.succeeded) {
        if (!upiRes.cancelled && (upiRes.errorMessage ?? '').isNotEmpty) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(upiRes.errorMessage!), backgroundColor: AppTheme.roseRed),
          );
        }
        return;
      }

      // Check instant Razorpay settlement first, else record UTR/txn reference
      try {
        final statusRes = await client.dio.get('/api/v1/billing/check-order-status/$sessionId');
        final statusMap = statusRes.data as Map<String, dynamic>;
        if (statusMap['is_paid'] == true) {
          widget.onPaymentComplete();
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text('UPI Payment Confirmed! ${widget.plan.name} activated.'),
                backgroundColor: AppTheme.emerald,
              ),
            );
            Navigator.of(context).pop();
          }
          return;
        }
      } catch (_) {}

      final refCode = (upiRes.txnId?.isNotEmpty == true) ? upiRes.txnId! : upiRes.referenceId;
      await client.dio.post(
        '/api/v1/billing/submit-upi-utr',
        data: {
          'plan': widget.plan.id,
          'session_id': sessionId,
          'utr_reference': refCode,
          'amount': amountInr,
          'billing_cycle': widget.billingCycle,
        },
      );
      widget.onPaymentComplete();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'UPI payment recorded ($refCode). Membership activates once reconciled.',
              style: const TextStyle(color: AppTheme.onLime, fontWeight: FontWeight.w600),
            ),
            backgroundColor: AppTheme.limeVolt,
          ),
        );
        Navigator.of(context).pop();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('UPI app payment failed: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  Future<void> _generateUpiQr() async {
    setState(() => _isProcessing = true);
    _pollTimer?.cancel();
    try {
      final client = ref.read(apiClientProvider);
      final coupon = _couponCtrl.text.trim();
      final res = await client.dio.post(
        '/api/v1/billing/create-upi-qr',
        data: {
          'plan': widget.plan.id,
          'billing_cycle': widget.billingCycle,
          if (coupon.isNotEmpty) 'coupon_code': coupon,
        },
      );
      final data = res.data as Map<String, dynamic>;
      setState(() {
        _qrSessionId = data['session_id']?.toString();
        _qrImageUrl = data['qr_image_url']?.toString();
        _merchantVpa = data['merchant_upi_vpa']?.toString();
        _qrMode = data['qr_mode']?.toString();
        final amtPaise = (data['amount'] as num?)?.toDouble();
        _payableInr = amtPaise != null ? amtPaise / 100.0 : _baseAmount;
      });
      _startPolling();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not generate UPI session: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  void _startPolling() {
    if ((_qrSessionId ?? '').isEmpty) return;
    _pollTimer?.cancel();
    setState(() => _isPolling = true);
    _pollTimer = Timer.periodic(const Duration(seconds: 4), (_) async {
      await _checkOrderStatus(silent: true);
    });
  }

  Future<void> _checkOrderStatus({bool silent = false}) async {
    if ((_qrSessionId ?? '').isEmpty) return;
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.get('/api/v1/billing/check-order-status/$_qrSessionId');
      final data = res.data as Map<String, dynamic>;
      if (data['is_paid'] == true) {
        _pollTimer?.cancel();
        widget.onPaymentComplete();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('UPI Payment Confirmed! ${widget.plan.name} activated.'),
              backgroundColor: AppTheme.emerald,
            ),
          );
          Navigator.of(context).pop();
        }
      } else if (!silent && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Payment not settled yet. Keep scanning or submit UTR below.')),
        );
      }
    } catch (_) {}
  }

  Future<void> _launchUpiIntent() async {
    final vpa = _merchantVpa ?? '';
    if (vpa.isEmpty) return;
    final amt = (_payableInr ?? _baseAmount).toStringAsFixed(2);
    final uri = Uri.parse(
      'upi://pay?pa=${Uri.encodeComponent(vpa)}&pn=FounderHQ&am=$amt&cu=INR&tr=${Uri.encodeComponent(_qrSessionId ?? '')}&tn=${Uri.encodeComponent('FounderHQ ${widget.plan.name}')}',
    );
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No UPI app found on device. Pay via QR or submit UTR below.')),
      );
    }
  }

  Future<void> _submitUtr() async {
    final utr = _utrCtrl.text.trim();
    if (utr.length < 6) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a valid 6+ character UPI UTR reference.'), backgroundColor: AppTheme.roseRed),
      );
      return;
    }
    setState(() => _isSubmittingUtr = true);
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/billing/submit-upi-utr',
        data: {
          'plan': widget.plan.id,
          'session_id': _qrSessionId,
          'utr_reference': utr,
          'amount': _payableInr ?? _baseAmount,
          'billing_cycle': widget.billingCycle,
        },
      );
      _pollTimer?.cancel();
      widget.onPaymentComplete();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('UTR recorded for verification. Plan activates once reconciled.'),
            backgroundColor: AppTheme.gold,
          ),
        );
        Navigator.of(context).pop();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('UTR submission failed: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _isSubmittingUtr = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    final now = DateTime.now();
    final renewDate = widget.billingCycle == 'annual'
        ? DateTime(now.year + 1, now.month, now.day)
        : DateTime(now.year, now.month + 1, now.day);
    final dateStr = '${renewDate.day.toString().padLeft(2, '0')} ${_monthName(renewDate.month)} ${renewDate.year}';

    final bgCol = AppTheme.bg(context);
    final cardCol = AppTheme.card(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);

    return Scaffold(
      backgroundColor: bgCol,
      appBar: AppBar(
        backgroundColor: bgCol,
        elevation: 0,
        automaticallyImplyLeading: false,
        leadingWidth: 62,
        leading: Center(
          child: GestureDetector(
            onTap: () => Navigator.of(context).pop(),
            child: Container(
              width: 40,
              height: 40,
              margin: const EdgeInsets.only(left: 12),
              decoration: BoxDecoration(
                color: surfaceCol,
                shape: BoxShape.circle,
                border: Border.all(color: borderCol),
              ),
              child: Icon(Icons.chevron_left_rounded, color: titleCol, size: 22),
            ),
          ),
        ),
        centerTitle: true,
        title: Text(
          'Payment method',
          style: GoogleFonts.plusJakartaSans(
            color: titleCol,
            fontSize: 17,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(18, 8, 18, 36),
        children: [
          // Invoice Summary Card
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: cardCol,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: borderCol),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Text(
                        plan.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GoogleFonts.plusJakartaSans(color: titleCol, fontSize: 22, fontWeight: FontWeight.w700),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Text(
                      plan.formattedPrice(widget.billingCycle),
                      style: GoogleFonts.plusJakartaSans(color: AppTheme.accent(context), fontSize: 22, fontWeight: FontWeight.w800),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  '${widget.billingCycle[0].toUpperCase()}${widget.billingCycle.substring(1)} · Renews $dateStr',
                  style: GoogleFonts.plusJakartaSans(color: bodyCol, fontSize: 12),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _couponCtrl,
                  style: GoogleFonts.plusJakartaSans(color: titleCol, fontSize: 13),
                  textCapitalization: TextCapitalization.characters,
                  decoration: InputDecoration(
                    labelText: 'Promo / Coupon Code (optional)',
                    labelStyle: GoogleFonts.plusJakartaSans(color: bodyCol, fontSize: 12.5),
                    filled: true,
                    fillColor: surfaceCol,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(16),
                      borderSide: BorderSide(color: borderCol),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(16),
                      borderSide: BorderSide(color: AppTheme.accent(context)),
                    ),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 22),

          Text(
            'Select Payment',
            style: GoogleFonts.plusJakartaSans(color: titleCol, fontSize: 15, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 12),

          // Screen 3 signature selectable payment method rows
          _paymentOptionCard(
            id: 'upi_app',
            icon: Icons.smartphone_rounded,
            label: 'UPI Apps on Phone',
          ),
          const SizedBox(height: 10),
          _paymentOptionCard(
            id: 'razorpay',
            icon: Icons.account_balance_wallet_rounded,
            label: 'Razorpay Gateway',
          ),
          const SizedBox(height: 10),
          _paymentOptionCard(
            id: 'upi_qr',
            icon: Icons.qr_code_2_rounded,
            label: 'Smart UPI QR / UTR',
          ),

          const SizedBox(height: 18),

          if (_rail == 'upi_app')
            SizedBox(
              width: double.infinity,
              height: 54,
              child: ElevatedButton(
                onPressed: _isProcessing ? null : _payWithPhoneUpiApp,
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.limeVolt,
                  foregroundColor: AppTheme.onLime,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                  elevation: 0,
                ),
                child: Text(
                  _isProcessing ? 'Opening UPI App...' : 'Pay via Phone UPI · ${plan.formattedPrice(widget.billingCycle)}',
                  style: GoogleFonts.plusJakartaSans(fontSize: 15, fontWeight: FontWeight.w700),
                ),
              ),
            )
          else if (_rail == 'razorpay')
            SizedBox(
              width: double.infinity,
              height: 54,
              child: ElevatedButton(
                onPressed: _isProcessing ? null : _payWithRazorpay,
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.limeVolt,
                  foregroundColor: AppTheme.onLime,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                  elevation: 0,
                ),
                child: Text(
                  _isProcessing ? 'Initializing...' : 'Continue · ${plan.formattedPrice(widget.billingCycle)}',
                  style: GoogleFonts.plusJakartaSans(fontSize: 15, fontWeight: FontWeight.w700),
                ),
              ),
            )
          else
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: cardCol,
                borderRadius: BorderRadius.circular(24),
                border: Border.all(color: borderCol),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Dynamic UPI QR & UTR',
                    style: GoogleFonts.plusJakartaSans(color: titleCol, fontSize: 15, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 14),
                  if (_qrSessionId == null)
                    SizedBox(
                      width: double.infinity,
                      height: 52,
                      child: ElevatedButton.icon(
                        onPressed: _isProcessing ? null : _generateUpiQr,
                        icon: const Icon(Icons.qr_code_2, size: 18),
                        label: Text(
                          _isProcessing ? 'Generating Session...' : 'Continue with UPI QR',
                          style: GoogleFonts.plusJakartaSans(fontSize: 14, fontWeight: FontWeight.w700),
                        ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.limeVolt,
                          foregroundColor: AppTheme.onLime,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                        ),
                      ),
                    )
                  else ...[
                    if ((_qrImageUrl ?? '').isNotEmpty)
                      Center(
                        child: Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Image.network(
                            _qrImageUrl!,
                            width: 190,
                            height: 190,
                            fit: BoxFit.contain,
                            errorBuilder: (_, __, ___) => const Padding(
                              padding: EdgeInsets.all(20),
                              child: Text('QR Preview Unavailable — Use UPI App or VPA below', style: TextStyle(color: Colors.black, fontSize: 12)),
                            ),
                          ),
                        ),
                      ),
                    const SizedBox(height: 12),
                    if ((_merchantVpa ?? '').isNotEmpty)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        decoration: BoxDecoration(
                          color: AppTheme.darkSurface,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('VPA · ${(_qrMode ?? 'tracked').toUpperCase()}', style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 9)),
                                  const SizedBox(height: 2),
                                  Text(_merchantVpa!, style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 12)),
                                ],
                              ),
                            ),
                            IconButton(
                              icon: Icon(Icons.copy, color: AppTheme.gold, size: 16),
                              onPressed: () {
                                Clipboard.setData(ClipboardData(text: _merchantVpa!));
                                ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('UPI VPA copied')));
                              },
                            ),
                          ],
                        ),
                      ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        if ((_merchantVpa ?? '').isNotEmpty)
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: _launchUpiIntent,
                              icon: Icon(Icons.open_in_new, size: 15, color: AppTheme.gold),
                              label: Text('OPEN UPI APP', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, color: AppTheme.gold, fontWeight: FontWeight.bold)),
                              style: OutlinedButton.styleFrom(
                                side: BorderSide(color: AppTheme.gold),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                              ),
                            ),
                          ),
                        if ((_merchantVpa ?? '').isNotEmpty) const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () => _checkOrderStatus(silent: false),
                            icon: const Icon(Icons.refresh, size: 15, color: AppTheme.emerald),
                            label: Text(_isPolling ? 'CHECKING...' : 'VERIFY STATUS', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, color: AppTheme.emerald, fontWeight: FontWeight.bold)),
                            style: OutlinedButton.styleFrom(
                              side: const BorderSide(color: AppTheme.emerald),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'ALREADY PAID VIA SCANNER? SUBMIT UTR',
                      style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 10, letterSpacing: 1),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _utrCtrl,
                      style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 13),
                      decoration: InputDecoration(
                        hintText: 'e.g. 432910938412',
                        hintStyle: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 12),
                        filled: true,
                        fillColor: AppTheme.darkSurface,
                        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: AppTheme.darkBorder)),
                        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: AppTheme.gold)),
                      ),
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      width: double.infinity,
                      height: 50,
                      child: ElevatedButton(
                        onPressed: _isSubmittingUtr ? null : _submitUtr,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.limeVolt,
                          foregroundColor: AppTheme.onLime,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                        ),
                        child: Text(
                          _isSubmittingUtr ? 'Submitting...' : 'Submit UTR for Reconciliation',
                          style: GoogleFonts.plusJakartaSans(fontSize: 13.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _paymentOptionCard({required String id, required IconData icon, required String label}) {
    final selected = _rail == id;
    return GestureDetector(
      onTap: () => setState(() => _rail = id),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 18),
        decoration: BoxDecoration(
          color: selected ? AppTheme.limeVolt : AppTheme.card(context),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: selected ? AppTheme.limeVolt : AppTheme.border(context),
          ),
        ),
        child: Row(
          children: [
            Icon(icon, size: 22, color: selected ? AppTheme.onLime : AppTheme.titleColor(context)),
            const SizedBox(width: 14),
            Expanded(
              child: Text(
                label,
                style: GoogleFonts.plusJakartaSans(
                  color: selected ? AppTheme.onLime : AppTheme.titleColor(context),
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            if (selected)
              Container(
                width: 22,
                height: 22,
                decoration: const BoxDecoration(
                  color: AppTheme.onLime,
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.check, color: AppTheme.limeVolt, size: 14),
              ),
          ],
        ),
      ),
    );
  }

  String _monthName(int m) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months[m - 1];
  }
}

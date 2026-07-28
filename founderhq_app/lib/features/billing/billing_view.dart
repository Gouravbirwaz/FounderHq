import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/api_client.dart';

// ─── Feature comparison row model ───────────────────────────────────────────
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
  FeatureRow(label: 'Huddle Calls',       starter: '3/mo \u2022 30 min cap',   pro: 'Unlimited \u2022 60 min cap', scale: 'Unlimited \u2022 No cap'),
  FeatureRow(label: 'Vault Storage',      starter: '100 MB',              pro: '5 GB',                    scale: '50 GB'),
  FeatureRow(label: 'Cap Table',          starter: '1 scenario',          pro: '5 scenarios',             scale: 'Unlimited + export'),
  FeatureRow(label: 'Live Fundraise',     starter: 'View only',           pro: '1 / month',               scale: 'Unlimited'),
  FeatureRow(label: 'Community Access',   starter: 'Read-only',           pro: 'Full \u2014 write & connect', scale: 'Full \u2014 write & connect'),
  FeatureRow(label: 'Support',            starter: '\u2014',              pro: 'Priority email',          scale: 'Dedicated CSM'),
  FeatureRow(label: 'Pitch Assist',       starter: '\u2014',              pro: '\u2014',                  scale: 'Included'),
];

// ─── Plan data model ────────────────────────────────────────────────────────
class PlanInfo {
  final String id;
  final String tier;
  final String name;
  final String subtitle;
  final String priceLabel;
  final double priceValue;
  final bool isRecommended;

  const PlanInfo({
    required this.id,
    required this.tier,
    required this.name,
    required this.subtitle,
    required this.priceLabel,
    required this.priceValue,
    this.isRecommended = false,
  });

  /// Return the feature value for this plan from a FeatureRow
  String featureValue(FeatureRow row) {
    switch (id) {
      case 'free':  return row.starter;
      case 'pro':   return row.pro;
      case 'scale': return row.scale;
      default:      return '\u2014';
    }
  }
}

const List<PlanInfo> _plans = [
  PlanInfo(
    id: 'free',
    tier: 'TIER 01',
    name: 'Starter',
    subtitle: 'Early validation and ecosystem discovery.',
    priceLabel: '\u20b90',
    priceValue: 0.0,
  ),
  PlanInfo(
    id: 'pro',
    tier: 'TIER 02 \u2014 RECOMMENDED',
    name: 'Founder Pro',
    subtitle: 'Active fundraising and relationship management.',
    priceLabel: '\u20b9999',
    priceValue: 999.0,
    isRecommended: true,
  ),
  PlanInfo(
    id: 'scale',
    tier: 'TIER 03',
    name: 'Startup Scale',
    subtitle: 'Institutional-grade tools for established startups.',
    priceLabel: '\u20b94,999',
    priceValue: 4999.0,
  ),
];


// ═══════════════════════════════════════════════════════════════════════════
// BillingView — Full-screen plans page
// ═══════════════════════════════════════════════════════════════════════════
class BillingView extends ConsumerStatefulWidget {
  const BillingView({Key? key}) : super(key: key);

  @override
  ConsumerState<BillingView> createState() => _BillingViewState();
}

class _BillingViewState extends ConsumerState<BillingView> {
  String _activePlan = 'free';
  String _subStatus = 'inactive';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadSubscriptionInfo();
  }

  Future<void> _loadSubscriptionInfo() async {
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.get('/api/v1/billing/subscription');
      if (res.statusCode == 200 && res.data != null) {
        setState(() {
          _activePlan = res.data['plan']?.toString() ?? 'free';
          _subStatus = res.data['status']?.toString() ?? 'inactive';
        });
      }
    } catch (_) {}
    setState(() => _loading = false);
  }

  void _openBillSlip(PlanInfo plan) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => BillSlipView(
          plan: plan,
          onPaymentComplete: () {
            ref.read(authProvider.notifier).refreshUser();
            _loadSubscriptionInfo();
          },
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: _loading
            ? const Center(child: CircularProgressIndicator(color: Color(0xFFD4AF37)))
            : CustomScrollView(
                slivers: [
                  // ── App Bar ──
                  SliverAppBar(
                    backgroundColor: Colors.black,
                    pinned: true,
                    elevation: 0,
                    iconTheme: const IconThemeData(color: Colors.white),
                    title: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'FOUNDERHQ \u00b7 BILLING',
                          style: GoogleFonts.jetBrainsMono(
                            color: const Color(0xFFD4AF37).withOpacity(0.6),
                            fontSize: 9,
                            letterSpacing: 2,
                          ),
                        ),
                        const SizedBox(height: 2),
                        const Text(
                          'Plans & Pricing',
                          style: TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 18,
                          ),
                        ),
                      ],
                    ),
                  ),

                  // ── Active Plan Banner ──
                  SliverToBoxAdapter(
                    child: Container(
                      margin: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                      padding: const EdgeInsets.all(20),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0C0C0E),
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: const Color(0xFFD4AF37).withOpacity(0.25)),
                      ),
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              border: Border.all(color: const Color(0xFFD4AF37).withOpacity(0.4)),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              'ACTIVE',
                              style: GoogleFonts.jetBrainsMono(
                                color: const Color(0xFFD4AF37),
                                fontSize: 9,
                                letterSpacing: 1.5,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Text(
                              _activePlan == 'free' ? 'Starter \u2014 Free Tier'
                                  : _activePlan == 'pro' ? 'Founder Pro'
                                  : 'Startup Scale',
                              style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                                fontSize: 16,
                              ),
                            ),
                          ),
                          if (_subStatus == 'active' && _activePlan != 'free')
                            const Icon(Icons.verified, color: Color(0xFFD4AF37), size: 20),
                        ],
                      ),
                    ),
                  ),

                  // ── Plan Cards ──
                  SliverList(
                    delegate: SliverChildBuilderDelegate(
                      (context, index) {
                        final plan = _plans[index];
                        final isCurrent = _activePlan == plan.id && (_subStatus == 'active' || plan.id == 'free');
                        return _PlanCard(
                          plan: plan,
                          isCurrent: isCurrent,
                          onSelect: plan.id == 'free' ? null : () => _openBillSlip(plan),
                        );
                      },
                      childCount: _plans.length,
                    ),
                  ),

                  // ── Payment Notice ──
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
                      child: Row(
                        children: [
                          const Icon(Icons.credit_card, color: Color(0xFF3A3530), size: 14),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Payments via UPI \u2014 Google Pay, PhonePe, Paytm & all UPI apps accepted.',
                              style: GoogleFonts.jetBrainsMono(
                                color: const Color(0xFF3A3530),
                                fontSize: 10,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                  // ── FAQ Section ──
                  SliverToBoxAdapter(
                    child: Container(
                      margin: const EdgeInsets.fromLTRB(20, 8, 20, 32),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(height: 1, color: const Color(0xFF1E1C18)),
                          const SizedBox(height: 20),
                          Text(
                            'COMMON QUESTIONS',
                            style: GoogleFonts.jetBrainsMono(
                              color: const Color(0xFFD4AF37).withOpacity(0.5),
                              fontSize: 9,
                              letterSpacing: 2,
                            ),
                          ),
                          const SizedBox(height: 16),
                          _faqItem('Can I change plans at any time?', 'Upgrades apply instantly. Downgrades and cancellations take effect at the end of the current billing period.'),
                          _faqItem('What payment methods are supported?', 'UPI apps on mobile (Google Pay, PhonePe, Paytm, BHIM). Razorpay on web (UPI, cards, net banking).'),
                          _faqItem('How does the Live Fundraise Pitch Room work?', 'A scheduled websocket-driven session where notified investors can place live commitments or bids in real time.'),
                          _faqItem('Is my data secure in the Vault?', 'Yes. The Vault uses secure object storage with explicit per-investor permission controls over every document.'),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
      ),
    );
  }

  Widget _faqItem(String question, String answer) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Container(
        padding: const EdgeInsets.only(left: 14),
        decoration: const BoxDecoration(
          border: Border(left: BorderSide(color: Color(0xFF1E1C18), width: 1)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(question, style: const TextStyle(color: Color(0xFFC5BDB0), fontSize: 13, fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            Text(answer, style: const TextStyle(color: Color(0xFF4A4540), fontSize: 12, height: 1.5)),
          ],
        ),
      ),
    );
  }
}


// ─── Plan Card Widget ───────────────────────────────────────────────────────
class _PlanCard extends StatelessWidget {
  final PlanInfo plan;
  final bool isCurrent;
  final VoidCallback? onSelect;

  const _PlanCard({required this.plan, required this.isCurrent, this.onSelect});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 0, 20, 16),
      decoration: BoxDecoration(
        color: const Color(0xFF0C0C0E),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: plan.isRecommended ? const Color(0xFFD4AF37) : const Color(0xFF1E1E22),
          width: plan.isRecommended ? 1.5 : 1,
        ),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: plan.id == 'free' ? null : onSelect,
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Tier label
                Text(
                  plan.tier,
                  style: GoogleFonts.jetBrainsMono(
                    color: plan.isRecommended ? const Color(0xFFD4AF37) : const Color(0xFF3A3530),
                    fontSize: 9,
                    letterSpacing: 1.5,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 14),

                // Name + Price row
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    Text(plan.name, style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.bold)),
                    RichText(
                      text: TextSpan(
                        children: [
                          TextSpan(text: plan.priceLabel, style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.bold)),
                          TextSpan(text: '/mo', style: GoogleFonts.jetBrainsMono(color: const Color(0xFF3A3530), fontSize: 11)),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(plan.subtitle, style: const TextStyle(color: Color(0xFF7A7067), fontSize: 12, height: 1.3)),

                const SizedBox(height: 18),
                Container(height: 1, color: const Color(0xFF1E1C18)),
                const SizedBox(height: 16),

                // Feature summary (3 key features)
                ...List.generate(3, (i) {
                  final row = _featureRows[i];
                  final val = plan.featureValue(row);
                  final isNone = val == '\u2014';
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Row(
                      children: [
                        Icon(
                          isNone ? Icons.remove : Icons.check,
                          color: isNone ? const Color(0xFF3A3530) : const Color(0xFFD4AF37),
                          size: 14,
                        ),
                        const SizedBox(width: 10),
                        Text(
                          '${row.label}: $val',
                          style: TextStyle(
                            color: isNone ? const Color(0xFF3A3530) : const Color(0xFF7A7067),
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  );
                }),

                const SizedBox(height: 16),

                // CTA Button
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: isCurrent
                      ? OutlinedButton(
                          onPressed: null,
                          style: OutlinedButton.styleFrom(
                            side: const BorderSide(color: Color(0xFF1E1C18)),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: Text(
                            plan.id == 'free' ? 'FREE TIER' : 'ACTIVE PLAN',
                            style: GoogleFonts.jetBrainsMono(
                              color: const Color(0xFF3A3530),
                              fontSize: 11,
                              fontWeight: FontWeight.bold,
                              letterSpacing: 1.5,
                            ),
                          ),
                        )
                      : plan.id == 'free'
                          ? const SizedBox.shrink()
                          : ElevatedButton(
                              onPressed: onSelect,
                              style: ElevatedButton.styleFrom(
                                backgroundColor: plan.isRecommended ? const Color(0xFFD4AF37) : const Color(0xFF1E1E22),
                                foregroundColor: plan.isRecommended ? Colors.black : const Color(0xFFD4AF37),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                elevation: 0,
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Text(
                                    'SELECT PLAN',
                                    style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold, letterSpacing: 1.5),
                                  ),
                                  const SizedBox(width: 6),
                                  const Icon(Icons.chevron_right, size: 16),
                                ],
                              ),
                            ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}


// ═══════════════════════════════════════════════════════════════════════════
// BillSlipView — Full-screen invoice / checkout confirmation
// ═══════════════════════════════════════════════════════════════════════════
class BillSlipView extends ConsumerStatefulWidget {
  final PlanInfo plan;
  final VoidCallback onPaymentComplete;

  const BillSlipView({Key? key, required this.plan, required this.onPaymentComplete}) : super(key: key);

  @override
  ConsumerState<BillSlipView> createState() => _BillSlipViewState();
}

class _BillSlipViewState extends ConsumerState<BillSlipView> {
  bool _isProcessing = false;

  Future<void> _launchUpiPayment() async {
    setState(() => _isProcessing = true);

    final receiverId = dotenv.get('UPI_RECEIVER_ID', fallback: 'founderhq@yesbank');
    final receiverName = dotenv.get('UPI_RECEIVER_NAME', fallback: 'FounderHQ');
    final refId = 'sub_upi_${DateTime.now().millisecondsSinceEpoch}';
    final amount = widget.plan.priceValue;

    final upiUri = Uri.parse(
      "upi://pay?pa=$receiverId&pn=${Uri.encodeComponent(receiverName)}&am=${amount.toStringAsFixed(2)}&tr=$refId&cu=INR&tn=${Uri.encodeComponent('FounderHQ ${widget.plan.name} Subscription')}",
    );

    try {
      final launched = await launchUrl(upiUri, mode: LaunchMode.externalApplication);
      if (!launched) {
        throw Exception("No UPI app found on this device");
      }

      // Activate subscription on the backend
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/billing/activate-upi-subscription',
        data: {
          'plan': widget.plan.id,
          'reference_id': refId,
          'amount': amount,
        },
      );

      widget.onPaymentComplete();

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Successfully upgraded to ${widget.plan.name}!', style: const TextStyle(fontWeight: FontWeight.bold)),
            backgroundColor: Colors.green,
          ),
        );
        Navigator.of(context).pop();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Payment failed: $e'), backgroundColor: Colors.redAccent),
        );
      }
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    final now = DateTime.now();
    final renewDate = DateTime(now.year, now.month + 1, now.day);
    final dateStr = '${renewDate.day.toString().padLeft(2, '0')} ${_monthName(renewDate.month)} ${renewDate.year}';

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        elevation: 0,
        iconTheme: const IconThemeData(color: Colors.white),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(
          'CHECKOUT',
          style: GoogleFonts.jetBrainsMono(
            color: const Color(0xFFD4AF37).withOpacity(0.7),
            fontSize: 11,
            letterSpacing: 2,
            fontWeight: FontWeight.bold,
          ),
        ),
        centerTitle: true,
      ),
      body: Column(
        children: [
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const SizedBox(height: 12),

                  // ── Invoice Header ──
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0C0C0E),
                      borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
                      border: Border.all(color: const Color(0xFF1E1E22)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              'BILLING INVOICE',
                              style: GoogleFonts.jetBrainsMono(
                                color: const Color(0xFFD4AF37),
                                fontSize: 10,
                                letterSpacing: 2,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            Text(
                              'FOUNDERHQ',
                              style: GoogleFonts.jetBrainsMono(
                                color: const Color(0xFF3A3530),
                                fontSize: 9,
                                letterSpacing: 1.5,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 20),

                        // Plan name and price
                        Text(
                          plan.name,
                          style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold),
                        ),
                        const SizedBox(height: 4),
                        Text(plan.subtitle, style: const TextStyle(color: Color(0xFF7A7067), fontSize: 13)),
                        const SizedBox(height: 20),

                        // Amount box
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                          decoration: BoxDecoration(
                            color: Colors.black.withOpacity(0.4),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFFD4AF37).withOpacity(0.2)),
                          ),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('TOTAL DUE TODAY', style: GoogleFonts.jetBrainsMono(color: const Color(0xFF7A7067), fontSize: 9, letterSpacing: 1.5)),
                                  const SizedBox(height: 4),
                                  Text('Renews $dateStr', style: TextStyle(color: const Color(0xFF3A3530), fontSize: 10)),
                                ],
                              ),
                              Text(
                                '${plan.priceLabel}/mo',
                                style: const TextStyle(color: Color(0xFFD4AF37), fontSize: 28, fontWeight: FontWeight.bold),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),

                  // ── Feature Comparison Table ──
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0A0A0C),
                      border: Border.all(color: const Color(0xFF1E1E22)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'WHAT\'S INCLUDED',
                          style: GoogleFonts.jetBrainsMono(
                            color: const Color(0xFFD4AF37).withOpacity(0.6),
                            fontSize: 9,
                            letterSpacing: 2,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 16),

                        // Feature rows
                        ..._featureRows.map((row) {
                          final val = plan.featureValue(row);
                          final isNone = val == '\u2014';
                          return Container(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            decoration: const BoxDecoration(
                              border: Border(bottom: BorderSide(color: Color(0xFF1A1A1C))),
                            ),
                            child: Row(
                              children: [
                                Container(
                                  width: 22,
                                  height: 22,
                                  decoration: BoxDecoration(
                                    color: isNone ? Colors.transparent : const Color(0xFFD4AF37).withOpacity(0.1),
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(color: isNone ? const Color(0xFF1E1E22) : const Color(0xFFD4AF37).withOpacity(0.3)),
                                  ),
                                  child: Icon(
                                    isNone ? Icons.close : Icons.check,
                                    color: isNone ? const Color(0xFF3A3530) : const Color(0xFFD4AF37),
                                    size: 12,
                                  ),
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        row.label,
                                        style: TextStyle(
                                          color: isNone ? const Color(0xFF3A3530) : Colors.white,
                                          fontSize: 13,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        val,
                                        style: TextStyle(
                                          color: isNone ? const Color(0xFF2A2A2C) : const Color(0xFF7A7067),
                                          fontSize: 11,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          );
                        }),
                      ],
                    ),
                  ),

                  // ── Billing Details Footer ──
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0C0C0E),
                      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(20)),
                      border: Border.all(color: const Color(0xFF1E1E22)),
                    ),
                    child: Column(
                      children: [
                        _invoiceRow('Plan', plan.name),
                        _invoiceRow('Billing Cycle', 'Monthly'),
                        _invoiceRow('Payment Method', 'UPI'),
                        _invoiceRow('Currency', 'INR (\u20b9)'),
                        const SizedBox(height: 12),
                        Container(height: 1, color: const Color(0xFFD4AF37).withOpacity(0.2)),
                        const SizedBox(height: 12),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('Total', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                            Text('${plan.priceLabel}', style: const TextStyle(color: Color(0xFFD4AF37), fontSize: 20, fontWeight: FontWeight.bold)),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 24),
                ],
              ),
            ),
          ),

          // ── Bottom Pay Button ──
          Container(
            padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
            decoration: const BoxDecoration(
              color: Color(0xFF0C0C0E),
              border: Border(top: BorderSide(color: Color(0xFF1E1E22))),
            ),
            child: SafeArea(
              top: false,
              child: SizedBox(
                width: double.infinity,
                height: 54,
                child: ElevatedButton(
                  onPressed: _isProcessing ? null : _launchUpiPayment,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFD4AF37),
                    foregroundColor: Colors.black,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    elevation: 0,
                    disabledBackgroundColor: const Color(0xFF3A3530),
                  ),
                  child: _isProcessing
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black))
                      : Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(Icons.payment, size: 18),
                            const SizedBox(width: 10),
                            Text(
                              'PAY ${plan.priceLabel} VIA UPI',
                              style: GoogleFonts.jetBrainsMono(fontSize: 13, fontWeight: FontWeight.bold, letterSpacing: 1),
                            ),
                          ],
                        ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _invoiceRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: Color(0xFF7A7067), fontSize: 12)),
          Text(value, style: const TextStyle(color: Color(0xFFC5BDB0), fontSize: 12, fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }

  String _monthName(int m) {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return months[m - 1];
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers/vendor_provider.dart';
import '../billing/billing_view.dart';
import 'vendor_theme.dart';

class VendorQuoteCompareView extends ConsumerStatefulWidget {
  final String requestId;
  const VendorQuoteCompareView({super.key, required this.requestId});

  @override
  ConsumerState<VendorQuoteCompareView> createState() => _VendorQuoteCompareViewState();
}

class _VendorQuoteCompareViewState extends ConsumerState<VendorQuoteCompareView> {
  bool _aiLoading = false;
  bool _upgradeRequired = false;
  Map<String, dynamic>? _aiSummaryOverride;

  Future<void> _runAiSummary() async {
    setState(() {
      _aiLoading = true;
      _upgradeRequired = false;
    });
    final res = await ref.read(vendorActionProvider.notifier).generateAiCompareSummary(widget.requestId);
    if (!mounted) return;
    setState(() => _aiLoading = false);
    if (res.isUpgradeRequired) {
      setState(() => _upgradeRequired = true);
      return;
    }
    if (res.ok && res.data != null) {
      setState(() => _aiSummaryOverride = res.data);
    } else {
      _snack(res.error ?? 'AI comparison failed', isError: true);
    }
  }

  Future<void> _confirmAccept(Map<String, dynamic> quote) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: VT.card,
        shape: VT.sheetShape,
        title: Text('Accept ${quote['vendor_name']}?', style: VT.serif(19)),
        content: Text(
          'Accepting this quote (${VT.formatMoney(quote['total_price'], (quote['currency'] ?? 'INR').toString())}) will reject competing quotes, notify every vendor, and unlock contact details.',
          style: TextStyle(color: VT.muted, fontSize: 13),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text('CANCEL', style: VT.mono(10.5, color: VT.muted)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text('ACCEPT & HIRE', style: VT.mono(10.5, color: VT.goldBright, weight: FontWeight.w700)),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    final res = await ref.read(vendorActionProvider.notifier).acceptQuote(
          quoteId: quote['id'].toString(),
          requestId: widget.requestId,
        );
    if (!mounted) return;
    if (res.ok) {
      _snack('Quote accepted! Vendor contact details are now unlocked.');
    } else {
      _snack(res.error ?? 'Could not accept quote', isError: true);
    }
  }

  Future<void> _openReviewDialog(Map<String, dynamic> quote) async {
    int rating = 5;
    final reviewCtrl = TextEditingController();
    bool submitting = false;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(20, 18, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('RATE HIRED VENDOR', style: VT.mono(10, color: VT.goldBright)),
              const SizedBox(height: 6),
              Text((quote['vendor_name'] ?? '').toString(), style: VT.serif(19)),
              const SizedBox(height: 12),
              Row(
                children: List.generate(5, (i) {
                  final star = i + 1;
                  return IconButton(
                    icon: Icon(
                      star <= rating ? Icons.star : Icons.star_border,
                      color: VT.goldBright,
                    ),
                    onPressed: () => setModalState(() => rating = star),
                  );
                }),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: reviewCtrl,
                maxLines: 3,
                style: TextStyle(color: VT.text, fontSize: 13),
                decoration: VT.inputDecoration('Review Comment'),
              ),
              const SizedBox(height: 14),
              VPrimaryButton(
                label: 'Submit Verified Review',
                loading: submitting,
                onPressed: () async {
                  setModalState(() => submitting = true);
                  final res = await ref.read(vendorActionProvider.notifier).submitReview(
                        quoteId: quote['id'].toString(),
                        requestId: widget.requestId,
                        rating: rating,
                        reviewText: reviewCtrl.text,
                      );
                  if (!mounted) return;
                  setModalState(() => submitting = false);
                  if (res.ok) {
                    if (ctx.mounted) Navigator.pop(ctx);
                    _snack('Review submitted.');
                  } else {
                    _snack(res.error ?? 'Failed to submit review', isError: true);
                  }
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _snack(String msg, {bool isError = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(backgroundColor: isError ? VT.danger : VT.surface, content: Text(msg)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cmpAsync = ref.watch(buyerRequestCompareProvider(widget.requestId));

    return Scaffold(
      backgroundColor: VT.bg,
      appBar: AppBar(
        backgroundColor: VT.bg,
        elevation: 0,
        title: Text('QUOTE COMPARISON', style: VT.mono(11, color: VT.goldBright)),
      ),
      body: cmpAsync.when(
        loading: () => Center(child: CircularProgressIndicator(color: VT.goldBright)),
        error: (e, _) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text('Error loading comparison: $e', style: const TextStyle(color: VT.danger)),
          ),
        ),
        data: (data) {
          final req = Map<String, dynamic>.from(data['request'] as Map);
          final quotes = (req['quotes'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
          final aiSummary = _aiSummaryOverride ?? (req['ai_comparison_cache'] as Map?)?.cast<String, dynamic>();

          return RefreshIndicator(
            color: VT.goldBright,
            backgroundColor: VT.card,
            onRefresh: () async => ref.invalidate(buyerRequestCompareProvider(widget.requestId)),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 36),
              children: [
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          VBadge((req['status'] ?? 'open').toString(), highlight: req['status'] == 'awarded'),
                          Text('${quotes.length} QUOTES', style: VT.mono(9.5, color: VT.goldBright)),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text((req['title'] ?? '').toString(), style: VT.serif(20)),
                      const SizedBox(height: 6),
                      Text((req['requirement_description'] ?? '').toString(), style: TextStyle(color: VT.muted, fontSize: 12.5)),
                    ],
                  ),
                ),
                const SizedBox(height: 12),

                if (quotes.isNotEmpty) ...[
                  VSecondaryButton(
                    label: _aiLoading ? 'Analyzing Quotes...' : 'Generate AI Risk & Gap Guidance (Pro)',
                    highlight: true,
                    onPressed: _aiLoading ? null : _runAiSummary,
                  ),
                  const SizedBox(height: 10),
                ],

                if (_upgradeRequired)
                  Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(color: VT.goldBg, borderRadius: VT.controlRadius, border: Border.all(color: VT.gold)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('PRO FEATURE — AI COMPARISON SUMMARY', style: VT.mono(10, color: VT.goldBright)),
                        const SizedBox(height: 4),
                        Text(
                          'Upgrade to Pro to unlock AI flagging for missing scope, hidden fees, and 100% upfront payment risks. Side-by-side comparison stays free.',
                          style: TextStyle(color: VT.muted, fontSize: 12),
                        ),
                        const SizedBox(height: 10),
                        VPrimaryButton(
                          label: 'Upgrade to Pro',
                          compact: true,
                          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const BillingView())),
                        ),
                      ],
                    ),
                  ),

                if (aiSummary != null)
                  Container(
                    margin: const EdgeInsets.only(bottom: 14),
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.gold)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        VBadge((aiSummary['label'] ?? 'AI Guidance — Advisory Only').toString(), highlight: true),
                        const SizedBox(height: 8),
                        if (aiSummary['overview'] != null)
                          Text(aiSummary['overview'].toString(), style: TextStyle(color: VT.text, fontSize: 13)),
                        _flagSection('MISSING SCOPE FLAGS', aiSummary['missing_scope_flags']),
                        _flagSection('HIDDEN / EXTRA COST FLAGS', aiSummary['hidden_cost_flags']),
                        _flagSection('PAYMENT RISK FLAGS', aiSummary['payment_risk_flags']),
                        _flagSection('RECOMMENDED CLARIFICATIONS', aiSummary['recommended_clarifications']),
                      ],
                    ),
                  ),

                if (quotes.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                    child: Column(
                      children: [
                        Text('Awaiting Vendor Quotes', style: VT.serif(18)),
                        const SizedBox(height: 6),
                        Text(
                          'No quotes submitted yet. Vendors receive 48h reminders automatically before the 7-day deadline.',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: VT.muted, fontSize: 12.5),
                        ),
                      ],
                    ),
                  )
                else
                  _buildStickyComparisonMatrix(quotes),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _flagSection(String title, dynamic items) {
    final list = (items as List? ?? []).map((e) {
      if (e is Map) {
        final vendor = (e['vendor_name'] ?? '').toString().trim();
        final issue = (e['issue'] ?? '').toString().trim();
        return vendor.isNotEmpty ? '$vendor: $issue' : issue;
      }
      return e.toString();
    }).toList();
    if (list.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: VT.mono(9, color: VT.goldBright)),
          const SizedBox(height: 4),
          ...list.map((t) => Padding(
                padding: const EdgeInsets.only(bottom: 2),
                child: Text('• $t', style: TextStyle(color: VT.muted, fontSize: 12)),
              )),
        ],
      ),
    );
  }

  Widget _buildStickyComparisonMatrix(List<Map<String, dynamic>> quotes) {
    const double labelWidth = 112;
    const double colWidth = 210;

    final rows = <_CompareRowSpec>[
      const _CompareRowSpec('VENDOR', 76),
      const _CompareRowSpec('TOTAL PRICE', 64),
      const _CompareRowSpec('TAX STATUS', 48),
      const _CompareRowSpec('DELIVERY SLA', 56),
      const _CompareRowSpec('PAYMENT TERMS', 68),
      const _CompareRowSpec('VENDOR RATING', 50),
      const _CompareRowSpec('INCLUSIONS', 88),
      const _CompareRowSpec('EXCLUSIONS', 80),
      const _CompareRowSpec('VALID UNTIL', 48),
      const _CompareRowSpec('ACTIONS', 132),
    ];

    return Container(
      decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Pinned first column
          SizedBox(
            width: labelWidth,
            child: Column(
              children: rows.map((r) {
                return Container(
                  height: r.height,
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(
                    color: VT.surface,
                    border: Border(
                      right: BorderSide(color: VT.border, width: 1),
                      bottom: BorderSide(color: VT.border, width: 1),
                    ),
                  ),
                  alignment: Alignment.centerLeft,
                  child: Text(r.label, style: VT.mono(9, color: VT.goldBright)),
                );
              }).toList(),
            ),
          ),
          // Horizontally scrollable quote columns
          Expanded(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: quotes.map((q) {
                  final lowest = q['is_lowest_price'] == true;
                  final fastest = q['is_fastest_delivery'] == true;
                  final status = (q['status'] ?? 'submitted').toString();
                  final inc = (q['inclusions'] as List? ?? []).join(', ');
                  final exc = (q['exclusions'] as List? ?? []).join(', ');
                  final hasReview = q['review'] != null;
                  final isMarketplaceVendor = q['vendor_id'] != null;

                  final cells = <Widget>[
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text((q['vendor_name'] ?? 'Vendor').toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: VT.serif(15)),
                        const SizedBox(height: 4),
                        VBadge(status, highlight: status == 'accepted' || status == 'shortlisted', danger: status == 'rejected'),
                      ],
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          VT.formatMoney(q['total_price'], (q['currency'] ?? 'INR').toString()),
                          style: VT.serif(17, color: lowest ? VT.goldBright : VT.text),
                        ),
                        if (lowest) Text('LOWEST PRICE', style: VT.mono(8.5, color: VT.goldBright)),
                      ],
                    ),
                    Text(
                      q['tax_included'] == true ? 'Tax Included' : 'Plus GST / Taxes',
                      style: TextStyle(color: VT.text, fontSize: 12),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text('${q['delivery_days']} Days', style: TextStyle(color: fastest ? VT.goldBright : VT.text, fontWeight: FontWeight.w600, fontSize: 13)),
                        if (fastest) Text('FASTEST', style: VT.mono(8.5, color: VT.goldBright)),
                      ],
                    ),
                    Text(
                      (q['payment_terms'] ?? '—').toString(),
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: VT.muted, fontSize: 12),
                    ),
                    Text(
                      q['is_external'] == true
                          ? 'External Invite'
                          : '${(q['vendor_rating'] as num?)?.toStringAsFixed(1) ?? '0.0'} ★ (${q['vendor_review_count'] ?? 0})',
                      style: TextStyle(color: VT.text, fontSize: 12),
                    ),
                    Text(inc.isEmpty ? '—' : inc, maxLines: 4, overflow: TextOverflow.ellipsis, style: TextStyle(color: VT.muted, fontSize: 11.5)),
                    Text(exc.isEmpty ? 'None listed' : exc, maxLines: 4, overflow: TextOverflow.ellipsis, style: TextStyle(color: VT.muted, fontSize: 11.5)),
                    Text((q['valid_until'] ?? '—').toString(), style: TextStyle(color: VT.text, fontSize: 12)),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        if (status == 'accepted') ...[
                          Text(
                            '${q['contact_email'] ?? ''}\n${q['contact_phone'] ?? ''}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: VT.mono(9, color: VT.goldBright),
                          ),
                          const SizedBox(height: 6),
                          if (isMarketplaceVendor && !hasReview)
                            VPrimaryButton(
                              label: 'Leave Review',
                              compact: true,
                              onPressed: () => _openReviewDialog(q),
                            )
                          else if (hasReview)
                            const VBadge('Reviewed ★', highlight: true),
                        ] else if (status == 'rejected')
                          const VBadge('Not Selected', danger: true)
                        else ...[
                          VPrimaryButton(
                            label: 'Accept & Hire',
                            compact: true,
                            onPressed: () => _confirmAccept(q),
                          ),
                          const SizedBox(height: 6),
                          VSecondaryButton(
                            label: status == 'shortlisted' ? 'Unshortlist' : 'Shortlist',
                            compact: true,
                            highlight: status == 'shortlisted',
                            onPressed: () => ref.read(vendorActionProvider.notifier).toggleQuoteShortlist(
                                  quoteId: q['id'].toString(),
                                  requestId: widget.requestId,
                                ),
                          ),
                        ],
                      ],
                    ),
                  ];

                  return SizedBox(
                    width: colWidth,
                    child: Column(
                      children: List.generate(rows.length, (i) {
                        return Container(
                          height: rows[i].height,
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                          decoration: BoxDecoration(
                            border: Border(
                              right: BorderSide(color: VT.border, width: 1),
                              bottom: BorderSide(color: VT.border, width: 1),
                            ),
                          ),
                          alignment: Alignment.centerLeft,
                          child: cells[i],
                        );
                      }),
                    ),
                  );
                }).toList(),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _CompareRowSpec {
  final String label;
  final double height;
  const _CompareRowSpec(this.label, this.height);
}

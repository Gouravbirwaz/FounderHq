import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers/vendor_provider.dart';
import 'vendor_register_view.dart';
import 'vendor_theme.dart';

class VendorDashboardView extends ConsumerStatefulWidget {
  const VendorDashboardView({super.key});

  @override
  ConsumerState<VendorDashboardView> createState() => _VendorDashboardViewState();
}

class _VendorDashboardViewState extends ConsumerState<VendorDashboardView> {
  String _tab = 'new'; // new | quoted | accepted | expired | reviews

  Future<void> _openIncomingTarget(Map<String, dynamic> item) async {
    final targetId = item['target_id']?.toString() ?? '';
    final res = await ref.read(vendorActionProvider.notifier).openIncomingRequestDetail(targetId);
    if (!mounted) return;
    if (!res.ok || res.data == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(backgroundColor: VT.danger, content: Text(res.error ?? 'Could not open request')),
      );
      return;
    }
    final detail = res.data!;
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (_) => _VendorQuoteResponseSheet(detail: detail),
    );
  }

  @override
  Widget build(BuildContext context) {
    final meAsync = ref.watch(myVendorProfileProvider);
    final reqsAsync = _tab == 'reviews' ? null : ref.watch(myVendorRequestsProvider(_tab));
    final reviewsAsync = _tab == 'reviews' ? ref.watch(myVendorReviewsProvider) : null;

    return Scaffold(
      backgroundColor: VT.bg,
      appBar: AppBar(
        backgroundColor: VT.bg,
        elevation: 0,
        title: Text('VENDOR DASHBOARD', style: VT.mono(11, color: VT.goldBright)),
        actions: [
          TextButton(
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const VendorRegisterView())),
            child: Text('EDIT PROFILE', style: VT.mono(10, color: VT.goldBright)),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          meAsync.when(
            loading: () => const SizedBox.shrink(),
            error: (e, _) => Text('Error: $e', style: const TextStyle(color: VT.danger)),
            data: (vendor) {
              final status = (vendor?['status'] ?? 'pending').toString();
              return Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: VT.card,
                  border: Border.all(color: status == 'verified' ? VT.gold : VT.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text((vendor?['business_name'] ?? 'Vendor').toString(), style: VT.serif(19)),
                        VBadge(
                          status == 'verified' ? 'Verified on FounderHQ' : status.replaceAll('_', ' '),
                          highlight: status == 'verified',
                          danger: status == 'rejected' || status == 'suspended',
                        ),
                      ],
                    ),
                    if (status == 'rejected' && vendor?['rejection_reason'] != null) ...[
                      const SizedBox(height: 6),
                      Text('Rejection reason: ${vendor!['rejection_reason']}', style: const TextStyle(color: VT.danger, fontSize: 12)),
                    ],
                  ],
                ),
              );
            },
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 36,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                _tabBtn('new', 'NEW'),
                _tabBtn('quoted', 'QUOTED'),
                _tabBtn('accepted', 'ACCEPTED'),
                _tabBtn('expired', 'EXPIRED'),
                _tabBtn('reviews', 'REVIEWS'),
              ],
            ),
          ),
          const SizedBox(height: 14),
          if (_tab == 'reviews')
            reviewsAsync!.when(
              loading: () => Center(child: CircularProgressIndicator(color: VT.goldBright)),
              error: (e, _) => Text('Error: $e', style: const TextStyle(color: VT.danger)),
              data: (data) {
                final reviews = (data['reviews'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
                if (reviews.isEmpty) {
                  return Text('No buyer reviews yet.', style: TextStyle(color: VT.dim));
                }
                return Column(
                  children: reviews.map((r) {
                    return Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text((r['buyer_name'] ?? '').toString(), style: VT.mono(10, color: VT.text)),
                              Text('${r['rating']} / 5 ★', style: VT.mono(10, color: VT.goldBright)),
                            ],
                          ),
                          if ((r['review_text'] ?? '').toString().isNotEmpty) ...[
                            const SizedBox(height: 6),
                            Text(r['review_text'].toString(), style: TextStyle(color: VT.muted, fontSize: 12.5)),
                          ],
                        ],
                      ),
                    );
                  }).toList(),
                );
              },
            )
          else
            reqsAsync!.when(
              loading: () => Center(child: CircularProgressIndicator(color: VT.goldBright)),
              error: (e, _) => Text('Error loading requests: $e', style: const TextStyle(color: VT.danger)),
              data: (data) {
                final list = (data['requests'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
                if (list.isEmpty) {
                  return Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                    child: Text('No quote requests in "$_tab" tab.', style: TextStyle(color: VT.muted)),
                  );
                }
                return Column(
                  children: list.map((item) {
                    return InkWell(
                      onTap: () => _openIncomingTarget(item),
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                VBadge((item['target_status'] ?? 'sent').toString(), highlight: item['target_status'] == 'quoted'),
                                Text((item['buyer_name'] ?? 'Buyer').toString(), style: VT.mono(9.5, color: VT.dim)),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text((item['title'] ?? '').toString(), style: VT.serif(17)),
                            const SizedBox(height: 4),
                            Text(
                              (item['requirement_description'] ?? '').toString(),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(color: VT.muted, fontSize: 12.5),
                            ),
                            const SizedBox(height: 10),
                            VPrimaryButton(
                              label: item['quote'] != null ? 'View Submitted Quote' : 'Respond / Submit Quote',
                              compact: true,
                              onPressed: () => _openIncomingTarget(item),
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                );
              },
            ),
        ],
      ),
    );
  }

  Widget _tabBtn(String key, String label) {
    final active = _tab == key;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: InkWell(
        onTap: () => setState(() => _tab = key),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: active ? VT.goldBg : VT.card,
            border: Border.all(color: active ? VT.gold : VT.border),
          ),
          child: Text(label, style: VT.mono(9.5, color: active ? VT.goldBright : VT.muted)),
        ),
      ),
    );
  }
}

class _VendorQuoteResponseSheet extends ConsumerStatefulWidget {
  final Map<String, dynamic> detail;
  const _VendorQuoteResponseSheet({required this.detail});

  @override
  ConsumerState<_VendorQuoteResponseSheet> createState() => _VendorQuoteResponseSheetState();
}

class _VendorQuoteResponseSheetState extends ConsumerState<_VendorQuoteResponseSheet> {
  final _itemTitleCtrl = TextEditingController(text: 'Core Engagement');
  final _totalPriceCtrl = TextEditingController();
  final _deliveryDaysCtrl = TextEditingController(text: '10');
  final _paymentTermsCtrl = TextEditingController(text: '50% upfront, 50% on delivery');
  final _inclusionsCtrl = TextEditingController();
  final _exclusionsCtrl = TextEditingController();
  final _validUntilCtrl = TextEditingController(text: '2027-01-31');
  final _notesCtrl = TextEditingController();
  final _declineCtrl = TextEditingController();
  bool _taxIncluded = false;
  bool _busy = false;
  File? _pdfFile;

  @override
  void dispose() {
    _itemTitleCtrl.dispose();
    _totalPriceCtrl.dispose();
    _deliveryDaysCtrl.dispose();
    _paymentTermsCtrl.dispose();
    _inclusionsCtrl.dispose();
    _exclusionsCtrl.dispose();
    _validUntilCtrl.dispose();
    _notesCtrl.dispose();
    _declineCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final existingQuote = widget.detail['quote'] as Map<String, dynamic>?;
    final targetStatus = (widget.detail['target_status'] ?? 'viewed').toString();
    final targetId = widget.detail['target_id']?.toString() ?? '';

    return Padding(
      padding: EdgeInsets.fromLTRB(20, 18, 20, MediaQuery.of(context).viewInsets.bottom + 24),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.88),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text((widget.detail['title'] ?? '').toString(), style: VT.serif(19)),
              const SizedBox(height: 6),
              Text((widget.detail['requirement_description'] ?? '').toString(), style: TextStyle(color: VT.muted, fontSize: 12.5)),
              const SizedBox(height: 14),
              if (existingQuote != null)
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: VT.surface, borderRadius: VT.controlRadius, border: Border.all(color: VT.gold)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('SUBMITTED QUOTE (${existingQuote['status']})', style: VT.mono(10, color: VT.goldBright)),
                      const SizedBox(height: 6),
                      Text(
                        '${VT.formatMoney(existingQuote['total_price'], (existingQuote['currency'] ?? 'INR').toString())} · ${existingQuote['delivery_days']} days',
                        style: VT.serif(18),
                      ),
                      const SizedBox(height: 4),
                      Text('Payment Terms: ${existingQuote['payment_terms']}', style: TextStyle(color: VT.muted, fontSize: 12.5)),
                    ],
                  ),
                )
              else if (targetStatus == 'declined' || targetStatus == 'expired')
                Text('Request status: $targetStatus', style: VT.mono(10.5, color: VT.danger))
              else ...[
                Text('SUBMIT FORMAL QUOTE', style: VT.mono(10, color: VT.goldBright)),
                const SizedBox(height: 10),
                TextField(controller: _itemTitleCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Primary Line Item *')),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(child: TextField(controller: _totalPriceCtrl, keyboardType: TextInputType.number, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Total Price (INR) *'))),
                    const SizedBox(width: 8),
                    Expanded(child: TextField(controller: _deliveryDaysCtrl, keyboardType: TextInputType.number, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Delivery Days *'))),
                  ],
                ),
                CheckboxListTile(
                  value: _taxIncluded,
                  contentPadding: EdgeInsets.zero,
                  activeColor: VT.goldBright,
                  checkColor: VT.bg,
                  title: Text('Tax / GST included in total price', style: TextStyle(color: VT.text, fontSize: 13)),
                  onChanged: (v) => setState(() => _taxIncluded = v ?? false),
                ),
                TextField(controller: _paymentTermsCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Payment Terms *')),
                const SizedBox(height: 10),
                TextField(controller: _inclusionsCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Inclusions (comma-separated)')),
                const SizedBox(height: 10),
                TextField(controller: _exclusionsCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Exclusions (comma-separated)')),
                const SizedBox(height: 10),
                TextField(controller: _validUntilCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Valid Until (YYYY-MM-DD)')),
                const SizedBox(height: 10),
                TextField(controller: _notesCtrl, maxLines: 2, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Notes')),
                const SizedBox(height: 10),
                VSecondaryButton(
                  label: _pdfFile == null ? 'Attach Optional Quote PDF' : 'PDF Attached ✓',
                  onPressed: () async {
                    final picked = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['pdf']);
                    if (picked != null && picked.files.single.path != null) {
                      setState(() => _pdfFile = File(picked.files.single.path!));
                    }
                  },
                ),
                const SizedBox(height: 12),
                VPrimaryButton(
                  label: 'Submit Quote',
                  loading: _busy,
                  onPressed: () async {
                    final price = double.tryParse(_totalPriceCtrl.text.trim());
                    final days = int.tryParse(_deliveryDaysCtrl.text.trim());
                    if (price == null || days == null) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(backgroundColor: VT.danger, content: Text('Enter numeric price and delivery days.')),
                      );
                      return;
                    }
                    setState(() => _busy = true);
                    final res = await ref.read(vendorActionProvider.notifier).submitQuote(
                          targetId: targetId,
                          lineItems: [{'title': _itemTitleCtrl.text.trim(), 'amount': price}],
                          totalPrice: price,
                          taxIncluded: _taxIncluded,
                          inclusions: _inclusionsCtrl.text.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList(),
                          exclusions: _exclusionsCtrl.text.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList(),
                          deliveryDays: days,
                          paymentTerms: _paymentTermsCtrl.text,
                          validUntil: _validUntilCtrl.text,
                          notes: _notesCtrl.text,
                          pdfFile: _pdfFile,
                        );
                    if (!mounted) return;
                    setState(() => _busy = false);
                    if (res.ok) {
                      Navigator.pop(context);
                    } else {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(backgroundColor: VT.danger, content: Text(res.error ?? 'Failed to submit quote')),
                      );
                    }
                  },
                ),
                const SizedBox(height: 14),
                TextField(controller: _declineCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Decline Reason (Optional)')),
                const SizedBox(height: 8),
                VSecondaryButton(
                  label: 'Decline Request',
                  danger: true,
                  onPressed: _busy
                      ? null
                      : () async {
                          setState(() => _busy = true);
                          await ref.read(vendorActionProvider.notifier).declineIncomingRequest(targetId, reason: _declineCtrl.text);
                          if (mounted) Navigator.pop(context);
                        },
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

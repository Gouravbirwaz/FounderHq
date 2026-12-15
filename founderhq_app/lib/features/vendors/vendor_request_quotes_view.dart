import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers/vendor_provider.dart';
import '../billing/billing_view.dart';
import 'vendor_quote_compare_view.dart';
import 'vendor_theme.dart';

class VendorRequestQuotesView extends ConsumerStatefulWidget {
  const VendorRequestQuotesView({super.key});

  @override
  ConsumerState<VendorRequestQuotesView> createState() => _VendorRequestQuotesViewState();
}

class _VendorRequestQuotesViewState extends ConsumerState<VendorRequestQuotesView> {
  final _titleCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _budgetMinCtrl = TextEditingController();
  final _budgetMaxCtrl = TextEditingController();
  final _deadlineCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  final _externalEmailCtrl = TextEditingController();
  final List<String> _externalEmails = [];
  bool _remoteOk = true;
  bool _aiLoading = false;
  bool _submitting = false;
  bool _upgradeRequired = false;
  Map<String, dynamic>? _structuredScope;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _descCtrl.dispose();
    _budgetMinCtrl.dispose();
    _budgetMaxCtrl.dispose();
    _deadlineCtrl.dispose();
    _locationCtrl.dispose();
    _externalEmailCtrl.dispose();
    super.dispose();
  }

  Future<void> _runAiScope() async {
    if (_descCtrl.text.trim().length < 10) {
      _snack('Enter at least 10 characters in requirement description first.', isError: true);
      return;
    }
    setState(() {
      _aiLoading = true;
      _upgradeRequired = false;
    });
    final res = await ref.read(vendorActionProvider.notifier).generateAiScope(
          title: _titleCtrl.text,
          requirementDescription: _descCtrl.text,
        );
    if (!mounted) return;
    setState(() => _aiLoading = false);
    if (res.isUpgradeRequired) {
      setState(() => _upgradeRequired = true);
      return;
    }
    if (res.ok && res.data != null) {
      setState(() => _structuredScope = res.data);
      _snack('Structured scope generated. Review items before sending.');
    } else {
      _snack(res.error ?? 'AI scope assist failed', isError: true);
    }
  }

  Future<void> _submitRequest(List<Map<String, dynamic>> shortlist) async {
    if (_titleCtrl.text.trim().length < 3 || _descCtrl.text.trim().length < 10) {
      _snack('Enter a clear title and requirement description.', isError: true);
      return;
    }
    if (shortlist.isEmpty && _externalEmails.isEmpty) {
      _snack('Shortlist at least one verified vendor or add an external email.', isError: true);
      return;
    }
    setState(() => _submitting = true);
    final res = await ref.read(vendorActionProvider.notifier).createQuoteRequest({
      'title': _titleCtrl.text.trim(),
      'requirement_description': _descCtrl.text.trim(),
      if (_structuredScope != null) 'structured_scope': _structuredScope,
      if (double.tryParse(_budgetMinCtrl.text.trim()) != null)
        'budget_min': double.parse(_budgetMinCtrl.text.trim()),
      if (double.tryParse(_budgetMaxCtrl.text.trim()) != null)
        'budget_max': double.parse(_budgetMaxCtrl.text.trim()),
      'currency': 'INR',
      if (_deadlineCtrl.text.trim().isNotEmpty) 'deadline_date': _deadlineCtrl.text.trim(),
      if (_locationCtrl.text.trim().isNotEmpty) 'location': _locationCtrl.text.trim(),
      'remote_ok': _remoteOk,
      'vendor_ids': shortlist.map((v) => v['id'].toString()).toList(),
      'external_emails': _externalEmails,
      'use_shortlist': false,
    });
    if (!mounted) return;
    setState(() => _submitting = false);
    if (res.ok && res.data != null) {
      final reqId = res.data!['id']?.toString() ?? '';
      _snack('Quote requests dispatched to all selected vendors.');
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(builder: (_) => VendorQuoteCompareView(requestId: reqId)),
      );
    } else {
      _snack(res.error ?? 'Failed to dispatch requests', isError: true);
    }
  }

  void _snack(String msg, {bool isError = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(backgroundColor: isError ? VT.danger : VT.surface, content: Text(msg)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final shortlist = ref.watch(vendorShortlistProvider).value ?? const <Map<String, dynamic>>[];

    return Scaffold(
      backgroundColor: VT.bg,
      appBar: AppBar(
        backgroundColor: VT.bg,
        elevation: 0,
        title: Text('REQUEST QUOTES', style: VT.mono(11, color: VT.goldBright)),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 36),
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('SHORTLISTED MARKETPLACE VENDORS (${shortlist.length}/5)', style: VT.mono(9.5, color: VT.goldBright)),
                const SizedBox(height: 8),
                if (shortlist.isEmpty)
                  Text('No verified vendors shortlisted yet.', style: TextStyle(color: VT.dim, fontSize: 12))
                else
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: shortlist
                        .map((v) => InkWell(
                              onTap: () => ref.read(vendorActionProvider.notifier).toggleShortlist(
                                    v['id'].toString(),
                                    currentlyShortlisted: true,
                                  ),
                              child: VBadge('${v['business_name']} ✕', highlight: true),
                            ))
                        .toList(),
                  ),
                const SizedBox(height: 14),
                Text('HYBRID HUB · ADD EXTERNAL VENDOR EMAILS (1-CLICK QUOTE LINK)', style: VT.mono(9.5, color: VT.muted)),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _externalEmailCtrl,
                        style: TextStyle(color: VT.text, fontSize: 13),
                        decoration: VT.inputDecoration('External Vendor Email', hint: 'agency@firm.com'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    VSecondaryButton(
                      label: 'Add',
                      highlight: true,
                      onPressed: () {
                        final email = _externalEmailCtrl.text.trim();
                        if (email.contains('@') && !_externalEmails.contains(email)) {
                          setState(() {
                            _externalEmails.add(email);
                            _externalEmailCtrl.clear();
                          });
                        }
                      },
                    ),
                  ],
                ),
                if (_externalEmails.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: _externalEmails
                        .map((e) => InkWell(
                              onTap: () => setState(() => _externalEmails.remove(e)),
                              child: VBadge('$e ✕'),
                            ))
                        .toList(),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('REQUIREMENT BRIEF', style: VT.mono(10, color: VT.goldBright)),
                const SizedBox(height: 12),
                TextField(
                  controller: _titleCtrl,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Request Title *', hint: 'FY26 Statutory Audit & Monthly GST Retainer'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _descCtrl,
                  maxLines: 4,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Requirement Description *'),
                ),
                const SizedBox(height: 10),
                VSecondaryButton(
                  label: _aiLoading ? 'Structuring Scope...' : 'AI Scope Assist (Pro Feature)',
                  highlight: true,
                  onPressed: _aiLoading ? null : _runAiScope,
                ),
                if (_upgradeRequired) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: VT.goldBg, borderRadius: VT.controlRadius, border: Border.all(color: VT.gold)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('PRO PLAN REQUIRED FOR AI SCOPE ASSIST', style: VT.mono(9.5, color: VT.goldBright)),
                        const SizedBox(height: 4),
                        Text(
                          'Normal multi-vendor search and manual quote requests remain free. Upgrade to Pro for instant structured AI scopes.',
                          style: TextStyle(color: VT.muted, fontSize: 12),
                        ),
                        const SizedBox(height: 8),
                        VPrimaryButton(
                          label: 'Upgrade to Pro',
                          compact: true,
                          onPressed: () => Navigator.push(
                            context,
                            MaterialPageRoute(builder: (_) => const BillingView()),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                if (_structuredScope != null) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: VT.surface, borderRadius: VT.controlRadius, border: Border.all(color: VT.gold)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('AI STRUCTURED DELIVERABLES', style: VT.mono(9.5, color: VT.goldBright)),
                        const SizedBox(height: 6),
                        ...((_structuredScope!['deliverables'] as List? ?? []).map(
                          (d) => Padding(
                            padding: const EdgeInsets.only(bottom: 3),
                            child: Text('• $d', style: TextStyle(color: VT.text, fontSize: 12)),
                          ),
                        )),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _budgetMinCtrl,
                        keyboardType: TextInputType.number,
                        style: TextStyle(color: VT.text, fontSize: 13),
                        decoration: VT.inputDecoration('Budget Min (INR)'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: _budgetMaxCtrl,
                        keyboardType: TextInputType.number,
                        style: TextStyle(color: VT.text, fontSize: 13),
                        decoration: VT.inputDecoration('Budget Max (INR)'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _deadlineCtrl,
                        style: TextStyle(color: VT.text, fontSize: 13),
                        decoration: VT.inputDecoration('Target Deadline', hint: 'YYYY-MM-DD'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: _locationCtrl,
                        style: TextStyle(color: VT.text, fontSize: 13),
                        decoration: VT.inputDecoration('City / Location'),
                      ),
                    ),
                  ],
                ),
                CheckboxListTile(
                  value: _remoteOk,
                  contentPadding: EdgeInsets.zero,
                  activeColor: VT.goldBright,
                  checkColor: VT.bg,
                  title: Text('Remote delivery acceptable', style: TextStyle(color: VT.text, fontSize: 13)),
                  onChanged: (v) => setState(() => _remoteOk = v ?? true),
                ),
                const SizedBox(height: 14),
                VPrimaryButton(
                  label: 'Send Quote Requests to All',
                  loading: _submitting,
                  onPressed: () => _submitRequest(shortlist),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

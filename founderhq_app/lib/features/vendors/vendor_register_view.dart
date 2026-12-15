import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers/document_vault_provider.dart';
import '../../core/providers/vendor_provider.dart';
import 'vendor_dashboard_view.dart';
import 'vendor_theme.dart';

class VendorRegisterView extends ConsumerStatefulWidget {
  const VendorRegisterView({super.key});

  @override
  ConsumerState<VendorRegisterView> createState() => _VendorRegisterViewState();
}

class _VendorRegisterViewState extends ConsumerState<VendorRegisterView> {
  int _step = 0; // 0..4
  bool _hydrated = false;
  bool _busy = false;

  // Step 1
  final _nameCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _stateCtrl = TextEditingController();
  final _teamSizeCtrl = TextEditingController(text: '2-10');
  final _yearsCtrl = TextEditingController(text: '2');
  final _websiteCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  bool _servesRemote = true;

  // Step 2
  final List<String> _selectedCategories = [];
  final List<Map<String, dynamic>> _services = [];

  // Step 4
  final List<Map<String, dynamic>> _portfolio = [];

  static const List<Map<String, String>> _kybSlots = [
    {'key': 'gst_certificate', 'label': 'GST Registration Certificate'},
    {'key': 'company_pan', 'label': 'Business / Company PAN'},
    {'key': 'cert_incorporation', 'label': 'Certificate of Incorporation'},
    {'key': 'bank_proof', 'label': 'Cancelled Cheque / Bank Proof'},
  ];

  @override
  void dispose() {
    _nameCtrl.dispose();
    _descCtrl.dispose();
    _cityCtrl.dispose();
    _stateCtrl.dispose();
    _teamSizeCtrl.dispose();
    _yearsCtrl.dispose();
    _websiteCtrl.dispose();
    _emailCtrl.dispose();
    _phoneCtrl.dispose();
    super.dispose();
  }

  void _hydrate(Map<String, dynamic>? vendor) {
    if (_hydrated || vendor == null) {
      _hydrated = true;
      return;
    }
    _hydrated = true;
    _nameCtrl.text = (vendor['business_name'] ?? '').toString();
    _descCtrl.text = (vendor['description'] ?? '').toString();
    _cityCtrl.text = (vendor['city'] ?? '').toString();
    _stateCtrl.text = (vendor['state'] ?? '').toString();
    _teamSizeCtrl.text = (vendor['team_size'] ?? '2-10').toString();
    _yearsCtrl.text = (vendor['years_in_business'] ?? 2).toString();
    _websiteCtrl.text = (vendor['website'] ?? '').toString();
    _emailCtrl.text = (vendor['contact_email'] ?? '').toString();
    _phoneCtrl.text = (vendor['contact_phone'] ?? '').toString();
    _servesRemote = vendor['serves_remote'] != false;
    _selectedCategories
      ..clear()
      ..addAll((vendor['categories'] as List? ?? []).map((e) => e.toString()));
    _services
      ..clear()
      ..addAll((vendor['services'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)));
    _portfolio
      ..clear()
      ..addAll((vendor['portfolio'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)));
  }

  Future<bool> _saveProgress() async {
    setState(() => _busy = true);
    final res = await ref.read(vendorActionProvider.notifier).saveDraft({
      'business_name': _nameCtrl.text.trim(),
      'description': _descCtrl.text.trim(),
      'city': _cityCtrl.text.trim(),
      'state': _stateCtrl.text.trim(),
      'serves_remote': _servesRemote,
      'team_size': _teamSizeCtrl.text.trim(),
      'years_in_business': int.tryParse(_yearsCtrl.text.trim()) ?? 0,
      'website': _websiteCtrl.text.trim(),
      'contact_email': _emailCtrl.text.trim(),
      'contact_phone': _phoneCtrl.text.trim(),
      'categories': _selectedCategories,
      'services': _services,
      'portfolio': _portfolio,
    });
    if (!mounted) return false;
    setState(() => _busy = false);
    if (!res.ok) {
      _snack(res.error ?? 'Could not save draft', isError: true);
      return false;
    }
    return true;
  }

  Future<void> _pickAndUploadLogo() async {
    final picked = await FilePicker.platform.pickFiles(type: FileType.image);
    if (picked == null || picked.files.single.path == null) return;
    setState(() => _busy = true);
    final res = await ref.read(vendorActionProvider.notifier).uploadLogo(File(picked.files.single.path!));
    if (!mounted) return;
    setState(() => _busy = false);
    _snack(res.ok ? 'Logo uploaded.' : (res.error ?? 'Logo upload failed'), isError: !res.ok);
  }

  Future<void> _uploadKyb(String docType) async {
    final picked = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg']);
    if (picked == null || picked.files.single.path == null) return;
    setState(() => _busy = true);
    final res = await ref.read(vendorActionProvider.notifier).uploadKybDoc(
          docType: docType,
          file: File(picked.files.single.path!),
        );
    if (!mounted) return;
    setState(() => _busy = false);
    _snack(res.ok ? 'KYB document encrypted in Vault.' : (res.error ?? 'Upload failed'), isError: !res.ok);
  }

  Future<void> _linkFromVault(String docType) async {
    final docs = ref.read(vaultDocumentsProvider(const VaultQueryParams())).value ?? const [];
    if (docs.isEmpty) {
      ref.invalidate(vaultDocumentsProvider(const VaultQueryParams()));
    }
    await showModalBottomSheet(
      context: context,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (ctx) {
        return Consumer(
          builder: (ctx, ref, _) {
            final vaultAsync = ref.watch(vaultDocumentsProvider(const VaultQueryParams()));
            return Padding(
              padding: const EdgeInsets.all(18),
              child: vaultAsync.when(
                loading: () => SizedBox(height: 140, child: Center(child: CircularProgressIndicator(color: VT.goldBright))),
                error: (e, _) => Text('Vault error: $e', style: const TextStyle(color: VT.danger)),
                data: (items) {
                  final filesOnly = items.where((d) => d['is_secret_note'] != true).toList();
                  if (filesOnly.isEmpty) {
                    return Text('No uploaded files in Secure Vault yet.', style: TextStyle(color: VT.muted));
                  }
                  return ListView.separated(
                    shrinkWrap: true,
                    itemCount: filesOnly.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (_, idx) {
                      final d = filesOnly[idx];
                      return InkWell(
                        onTap: () async {
                          Navigator.pop(ctx);
                          setState(() => _busy = true);
                          final res = await ref.read(vendorActionProvider.notifier).linkVaultDoc(
                                docType: docType,
                                vaultDocId: d['id'].toString(),
                              );
                          if (!mounted) return;
                          setState(() => _busy = false);
                          _snack(res.ok ? 'Linked from Secure Vault.' : (res.error ?? 'Link failed'), isError: !res.ok);
                        },
                        child: Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(color: VT.surface, borderRadius: VT.controlRadius, border: Border.all(color: VT.border)),
                          child: Row(
                            children: [
                              Expanded(child: Text((d['title'] ?? d['filename']).toString(), style: VT.serif(15))),
                              Text('LINK', style: VT.mono(10, color: VT.goldBright)),
                            ],
                          ),
                        ),
                      );
                    },
                  );
                },
              ),
            );
          },
        );
      },
    );
  }

  Future<void> _addServiceDialog() async {
    final titleCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final minCtrl = TextEditingController(text: '15000');
    final maxCtrl = TextEditingController(text: '40000');
    final daysMinCtrl = TextEditingController(text: '5');
    final daysMaxCtrl = TextEditingController(text: '10');

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(20, 18, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('ADD SERVICE OFFERING', style: VT.mono(10, color: VT.goldBright)),
              const SizedBox(height: 12),
              TextField(controller: titleCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Service Title *')),
              const SizedBox(height: 10),
              TextField(controller: descCtrl, maxLines: 2, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Scope Summary')),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(child: TextField(controller: minCtrl, keyboardType: TextInputType.number, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Price Min'))),
                  const SizedBox(width: 8),
                  Expanded(child: TextField(controller: maxCtrl, keyboardType: TextInputType.number, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Price Max'))),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(child: TextField(controller: daysMinCtrl, keyboardType: TextInputType.number, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Days Min'))),
                  const SizedBox(width: 8),
                  Expanded(child: TextField(controller: daysMaxCtrl, keyboardType: TextInputType.number, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Days Max'))),
                ],
              ),
              const SizedBox(height: 14),
              VPrimaryButton(
                label: 'Save Service',
                onPressed: () {
                  if (titleCtrl.text.trim().isEmpty) return;
                  setState(() {
                    _services.add({
                      'title': titleCtrl.text.trim(),
                      'description': descCtrl.text.trim(),
                      'price_min': double.tryParse(minCtrl.text.trim()) ?? 0.0,
                      'price_max': double.tryParse(maxCtrl.text.trim()) ?? 0.0,
                      'currency': 'INR',
                      'delivery_days_min': int.tryParse(daysMinCtrl.text.trim()) ?? 3,
                      'delivery_days_max': int.tryParse(daysMaxCtrl.text.trim()) ?? 7,
                      'unit': 'project',
                    });
                  });
                  Navigator.pop(ctx);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _addPortfolioDialog() async {
    final titleCtrl = TextEditingController();
    final clientCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final urlCtrl = TextEditingController();
    String? vaultDocId;
    String? filename;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(20, 18, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('ADD PORTFOLIO CASE STUDY', style: VT.mono(10, color: VT.goldBright)),
                const SizedBox(height: 12),
                TextField(controller: titleCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Project Title *')),
                const SizedBox(height: 10),
                TextField(controller: clientCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Client Name')),
                const SizedBox(height: 10),
                TextField(controller: descCtrl, maxLines: 2, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Outcome / Summary')),
                const SizedBox(height: 10),
                TextField(controller: urlCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('External Case Study URL')),
                const SizedBox(height: 10),
                VSecondaryButton(
                  label: filename != null ? 'Attached: $filename' : 'Attach Proof File (PDF / Image)',
                  onPressed: () async {
                    final picked = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg']);
                    if (picked == null || picked.files.single.path == null) return;
                    final res = await ref.read(vendorActionProvider.notifier).uploadPortfolioFile(File(picked.files.single.path!));
                    if (res.ok && res.data != null) {
                      setModalState(() {
                        vaultDocId = res.data!['vault_doc_id']?.toString();
                        filename = res.data!['filename']?.toString();
                      });
                    }
                  },
                ),
                const SizedBox(height: 14),
                VPrimaryButton(
                  label: 'Add Portfolio Item',
                  onPressed: () {
                    if (titleCtrl.text.trim().isEmpty) return;
                    setState(() {
                      _portfolio.add({
                        'title': titleCtrl.text.trim(),
                        'client_name': clientCtrl.text.trim(),
                        'description': descCtrl.text.trim(),
                        'link_url': urlCtrl.text.trim(),
                        if (vaultDocId != null) 'file_vault_doc_id': vaultDocId,
                        if (filename != null) 'file_name': filename,
                      });
                    });
                    Navigator.pop(ctx);
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _submitForReview() async {
    final saved = await _saveProgress();
    if (!saved) return;
    setState(() => _busy = true);
    final res = await ref.read(vendorActionProvider.notifier).submitForReview();
    if (!mounted) return;
    setState(() => _busy = false);
    if (res.ok) {
      _snack('Submitted! Your application is now under Admin KYB review.');
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(builder: (_) => const VendorDashboardView()),
      );
    } else {
      _snack(res.error ?? 'Check required fields & KYB docs before submitting.', isError: true);
    }
  }

  void _snack(String msg, {bool isError = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(backgroundColor: isError ? VT.danger : VT.surface, content: Text(msg)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final meAsync = ref.watch(myVendorProfileProvider);
    final categories = ref.watch(vendorCategoriesProvider).value ?? const <String>[];
    final vendor = meAsync.value;
    _hydrate(vendor);
    final kybDocs = Map<String, dynamic>.from((vendor?['kyb_docs'] as Map?) ?? {});
    const labels = ['1. Basics', '2. Services', '3. KYB Vault', '4. Portfolio', '5. Review'];

    return Scaffold(
      backgroundColor: VT.bg,
      appBar: AppBar(
        backgroundColor: VT.bg,
        elevation: 0,
        title: Text('VENDOR REGISTRATION', style: VT.mono(11, color: VT.goldBright)),
      ),
      body: meAsync.isLoading && !_hydrated
          ? Center(child: CircularProgressIndicator(color: VT.goldBright))
          : Column(
              children: [
                SizedBox(
                  height: 38,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    itemCount: labels.length,
                    separatorBuilder: (_, __) => const SizedBox(width: 6),
                    itemBuilder: (_, idx) {
                      final active = _step == idx;
                      return InkWell(
                        onTap: () => setState(() => _step = idx),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                          decoration: BoxDecoration(
                            color: active ? VT.goldBg : VT.card,
                            border: Border.all(color: active ? VT.gold : VT.border),
                          ),
                          child: Text(labels[idx].toUpperCase(), style: VT.mono(9.5, color: active ? VT.goldBright : VT.muted)),
                        ),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 10),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                    children: [
                      if (_step == 0) _buildStep1(),
                      if (_step == 1) _buildStep2(categories),
                      if (_step == 2) _buildStep3(kybDocs),
                      if (_step == 3) _buildStep4(),
                      if (_step == 4) _buildStep5(kybDocs),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
                  decoration: BoxDecoration(
                    color: VT.card,
                    border: Border(top: BorderSide(color: VT.border)),
                  ),
                  child: Row(
                    children: [
                      if (_step > 0) ...[
                        Expanded(
                          child: VSecondaryButton(
                            label: 'Back',
                            onPressed: _busy ? null : () => setState(() => _step -= 1),
                          ),
                        ),
                        const SizedBox(width: 10),
                      ],
                      Expanded(
                        child: _step < 4
                            ? VPrimaryButton(
                                label: 'Save & Continue',
                                loading: _busy,
                                onPressed: () async {
                                  final ok = await _saveProgress();
                                  if (ok && mounted) setState(() => _step += 1);
                                },
                              )
                            : VPrimaryButton(
                                label: 'Submit for Review',
                                loading: _busy,
                                onPressed: _submitForReview,
                              ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
    );
  }

  Widget _buildStep1() {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('BUSINESS BASICS', style: VT.mono(10, color: VT.goldBright)),
          const SizedBox(height: 12),
          TextField(controller: _nameCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Business Name *')),
          const SizedBox(height: 10),
          TextField(controller: _descCtrl, maxLines: 3, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Description *')),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(child: TextField(controller: _cityCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('City *'))),
              const SizedBox(width: 8),
              Expanded(child: TextField(controller: _stateCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('State *'))),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(child: TextField(controller: _teamSizeCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Team Size'))),
              const SizedBox(width: 8),
              Expanded(child: TextField(controller: _yearsCtrl, keyboardType: TextInputType.number, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Years Active'))),
            ],
          ),
          const SizedBox(height: 10),
          TextField(controller: _websiteCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Website')),
          const SizedBox(height: 10),
          TextField(controller: _emailCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Contact Email (Hidden until hired)')),
          const SizedBox(height: 10),
          TextField(controller: _phoneCtrl, style: TextStyle(color: VT.text), decoration: VT.inputDecoration('Contact Phone (Hidden until hired)')),
          CheckboxListTile(
            value: _servesRemote,
            contentPadding: EdgeInsets.zero,
            activeColor: VT.goldBright,
            checkColor: VT.bg,
            title: Text('Serves clients remotely', style: TextStyle(color: VT.text, fontSize: 13)),
            onChanged: (v) => setState(() => _servesRemote = v ?? true),
          ),
          VSecondaryButton(label: 'Upload Business Logo', onPressed: _busy ? null : _pickAndUploadLogo),
        ],
      ),
    );
  }

  Widget _buildStep2(List<String> categories) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('SERVICE CATEGORIES', style: VT.mono(10, color: VT.goldBright)),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: categories.map((cat) {
                  final sel = _selectedCategories.contains(cat);
                  return InkWell(
                    onTap: () => setState(() {
                      sel ? _selectedCategories.remove(cat) : _selectedCategories.add(cat);
                    }),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                      decoration: BoxDecoration(
                        color: sel ? VT.goldBg : VT.bg,
                        border: Border.all(color: sel ? VT.gold : VT.border),
                      ),
                      child: Text(cat.toUpperCase(), style: VT.mono(9.5, color: sel ? VT.goldBright : VT.muted)),
                    ),
                  );
                }).toList(),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        VSecondaryButton(label: '+ Add Service Package', highlight: true, onPressed: _addServiceDialog),
        const SizedBox(height: 10),
        ..._services.asMap().entries.map((entry) {
          final s = entry.value;
          return Container(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text((s['title'] ?? '').toString(), style: VT.serif(16)),
                      Text(
                        '${VT.formatMoney(s['price_min'])}–${VT.formatMoney(s['price_max'])} · ${s['delivery_days_min']}–${s['delivery_days_max']} days',
                        style: VT.mono(9.5, color: VT.goldBright),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.delete_outline, color: VT.danger, size: 18),
                  onPressed: () => setState(() => _services.removeAt(entry.key)),
                ),
              ],
            ),
          );
        }),
      ],
    );
  }

  Widget _buildStep3(Map<String, dynamic> kybDocs) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: _kybSlots.map((slot) {
        final key = slot['key']!;
        final meta = kybDocs[key] as Map?;
        final uploaded = meta != null && meta['vault_doc_id'] != null;
        return Container(
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: uploaded ? VT.gold : VT.border)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(child: Text(slot['label']!, style: VT.serif(16))),
                  VBadge(uploaded ? 'Encrypted ✓' : 'Missing', highlight: uploaded),
                ],
              ),
              if (uploaded) ...[
                const SizedBox(height: 4),
                Text((meta['original_filename'] ?? 'Stored in Secure Vault').toString(), style: VT.mono(9.5, color: VT.dim)),
              ],
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: VSecondaryButton(
                      label: uploaded ? 'Replace File' : 'Upload File',
                      compact: true,
                      onPressed: _busy ? null : () => _uploadKyb(key),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: VSecondaryButton(
                      label: 'Link from Vault',
                      compact: true,
                      highlight: true,
                      onPressed: _busy ? null : () => _linkFromVault(key),
                    ),
                  ),
                ],
              ),
            ],
          ),
        );
      }).toList(),
    );
  }

  Widget _buildStep4() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        VSecondaryButton(label: '+ Add Portfolio Item', highlight: true, onPressed: _addPortfolioDialog),
        const SizedBox(height: 10),
        if (_portfolio.isEmpty)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
            child: Text('Add case studies or client proofs (optional).', style: TextStyle(color: VT.dim)),
          )
        else
          ..._portfolio.asMap().entries.map((entry) {
            final p = entry.value;
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text((p['title'] ?? '').toString(), style: VT.serif(15.5)),
                        if ((p['client_name'] ?? '').toString().isNotEmpty)
                          Text('Client: ${p['client_name']}', style: VT.mono(9.5, color: VT.dim)),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.delete_outline, color: VT.danger, size: 18),
                    onPressed: () => setState(() => _portfolio.removeAt(entry.key)),
                  ),
                ],
              ),
            );
          }),
      ],
    );
  }

  Widget _buildStep5(Map<String, dynamic> kybDocs) {
    final kybCount = _kybSlots.where((s) => (kybDocs[s['key']] as Map?)?['vault_doc_id'] != null).length;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('REVIEW & SUBMIT FOR VERIFICATION', style: VT.mono(10, color: VT.goldBright)),
          const SizedBox(height: 10),
          Text(_nameCtrl.text.trim().isEmpty ? 'Unnamed Business' : _nameCtrl.text.trim(), style: VT.serif(20)),
          const SizedBox(height: 6),
          Text('${_cityCtrl.text}, ${_stateCtrl.text} · ${_servesRemote ? 'Remote OK' : 'On-site'}', style: VT.mono(9.5, color: VT.dim)),
          const SizedBox(height: 12),
          Text('Categories: ${_selectedCategories.length}', style: TextStyle(color: VT.text, fontSize: 13)),
          Text('Services listed: ${_services.length}', style: TextStyle(color: VT.text, fontSize: 13)),
          Text('KYB documents uploaded: $kybCount / 4', style: TextStyle(color: VT.text, fontSize: 13)),
          Text('Portfolio items: ${_portfolio.length}', style: TextStyle(color: VT.text, fontSize: 13)),
          const SizedBox(height: 12),
          Text(
            'Once submitted, FounderHQ Admins review your encrypted KYB documents before granting the Verified on FounderHQ badge.',
            style: TextStyle(color: VT.muted, fontSize: 12, height: 1.4),
          ),
        ],
      ),
    );
  }
}

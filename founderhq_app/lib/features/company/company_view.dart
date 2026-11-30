import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/company_provider.dart';

class _CT {
  static const Color bg = Color(0xFF000000);
  static const Color card = Color(0xFF0C0C0E);
  static const Color surface = Color(0xFF121216);
  static const Color border = Color(0xFF1E1E24);
  static const Color white = Color(0xFFFFFFFF);
  static const Color muted = Color(0xFFA1A1AA);
  static const Color dim = Color(0xFF71717A);
  static const Color up = Color(0xFF10B981);
  static const Color warn = Color(0xFFF59E0B);
  static const Color down = Color(0xFFEF4444);
}

class MyCompanyView extends ConsumerStatefulWidget {
  const MyCompanyView({Key? key}) : super(key: key);

  @override
  ConsumerState<MyCompanyView> createState() => _MyCompanyViewState();
}

class _MyCompanyViewState extends ConsumerState<MyCompanyView> {
  String? _selectedId;
  String? _uploadingSlot;

  static const List<Map<String, String>> _docSlots = [
    {'key': 'cert_incorporation', 'label': 'Certificate of Incorporation / MCA', 'category': 'legal'},
    {'key': 'company_pan', 'label': 'Company PAN / Corporate Tax ID', 'category': 'tax'},
    {'key': 'founder_pan', 'label': 'Primary Signatory PAN / Gov ID', 'category': 'legal'},
  ];

  void _openCompanyFormSheet({Map<String, dynamic>? existing}) {
    final user = ref.read(authProvider).user ?? {};
    final brandCtrl = TextEditingController(text: (existing?['company_name'] ?? '').toString());
    final legalCtrl = TextEditingController(text: (existing?['legal_entity_name'] ?? '').toString());
    final cinCtrl = TextEditingController(text: (existing?['cin_or_ein'] ?? '').toString());
    final panCtrl = TextEditingController(text: (existing?['company_pan'] ?? '').toString());
    final summaryCtrl = TextEditingController(text: (existing?['profile_summary'] ?? '').toString());
    final contactNameCtrl = TextEditingController(
      text: (existing?['primary_contact_name'] ?? user['name'] ?? '').toString(),
    );
    final contactRoleCtrl = TextEditingController(
      text: (existing?['primary_contact_role'] ?? 'Founder & CEO').toString(),
    );
    final contactEmailCtrl = TextEditingController(
      text: (existing?['primary_contact_email'] ?? user['email'] ?? '').toString(),
    );
    final contactPhoneCtrl = TextEditingController(
      text: (existing?['primary_contact_phone'] ?? user['phone_number'] ?? '').toString(),
    );
    String sector = (existing?['sector'] ?? 'Technology').toString();
    String stage = (existing?['stage'] ?? 'Seed').toString();
    String entityType = (existing?['entity_type'] ?? 'Private Limited').toString();
    bool setDefault = existing == null ? true : existing['is_default'] == true;
    bool saving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final inset = MediaQuery.of(ctx).viewInsets.bottom;
        return StatefulBuilder(
          builder: (ctx, setModalState) => Container(
            constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.9),
            padding: EdgeInsets.fromLTRB(20, 16, 20, 20 + inset),
            decoration: const BoxDecoration(
              color: _CT.card,
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              border: Border(top: BorderSide(color: _CT.border, width: 1.5)),
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 38,
                      height: 4,
                      decoration: BoxDecoration(color: _CT.border, borderRadius: BorderRadius.circular(2)),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    existing == null ? 'Register Primary Company' : 'Update Company Profile',
                    style: GoogleFonts.outfit(fontSize: 20, fontWeight: FontWeight.bold, color: _CT.white),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Canonical startup & signatory identity reused across Fundraise & Funding.',
                    style: GoogleFonts.inter(fontSize: 11.5, color: _CT.muted),
                  ),
                  const SizedBox(height: 16),
                  _sheetField('Brand / Display Name *', brandCtrl),
                  const SizedBox(height: 10),
                  _sheetField('Registered Legal Name *', legalCtrl),
                  const SizedBox(height: 10),
                  _sheetDropdown(
                    'Entity Structure',
                    entityType,
                    const ['Private Limited', 'LLP', 'OPC', 'Partnership', 'Delaware C-Corp', 'LLC'],
                    (v) => setModalState(() => entityType = v),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(child: _sheetField('CIN / LLPIN / EIN *', cinCtrl)),
                      const SizedBox(width: 10),
                      Expanded(child: _sheetField('Company PAN', panCtrl)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _sheetDropdown(
                          'Sector',
                          sector,
                          const ['Technology', 'Fintech', 'SaaS', 'AI / ML', 'Healthtech', 'DeepTech'],
                          (v) => setModalState(() => sector = v),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _sheetDropdown(
                          'Stage',
                          stage,
                          const ['Pre-Seed', 'Seed', 'Pre-Series A', 'Series A', 'Growth'],
                          (v) => setModalState(() => stage = v),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  _sheetField('Executive Summary', summaryCtrl, maxLines: 2),
                  const SizedBox(height: 14),
                  Text(
                    'PRIMARY CONTACT & SIGNATORY',
                    style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: _CT.muted, letterSpacing: 1),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(child: _sheetField('Full Name *', contactNameCtrl)),
                      const SizedBox(width: 10),
                      Expanded(child: _sheetField('Role *', contactRoleCtrl)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(child: _sheetField('Email *', contactEmailCtrl)),
                      const SizedBox(width: 10),
                      Expanded(child: _sheetField('Phone *', contactPhoneCtrl)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  CheckboxListTile(
                    value: setDefault,
                    contentPadding: EdgeInsets.zero,
                    activeColor: _CT.white,
                    checkColor: Colors.black,
                    onChanged: (v) => setModalState(() => setDefault = v ?? true),
                    title: Text(
                      'Set as active primary Company',
                      style: GoogleFonts.inter(fontSize: 12.5, color: _CT.white),
                    ),
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    height: 48,
                    child: ElevatedButton(
                      onPressed: saving
                          ? null
                          : () async {
                              if (brandCtrl.text.trim().isEmpty ||
                                  legalCtrl.text.trim().isEmpty ||
                                  cinCtrl.text.trim().length < 3 ||
                                  contactNameCtrl.text.trim().isEmpty ||
                                  contactEmailCtrl.text.trim().isEmpty ||
                                  contactPhoneCtrl.text.trim().isEmpty) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Complete all required company and signatory fields.')),
                                );
                                return;
                              }
                              setModalState(() => saving = true);
                              final saved = await ref.read(companyActionProvider.notifier).saveCompany(
                                    companyId: existing?['id']?.toString(),
                                    payload: {
                                      'company_name': brandCtrl.text.trim(),
                                      'legal_entity_name': legalCtrl.text.trim(),
                                      'entity_type': entityType,
                                      'cin_or_ein': cinCtrl.text.trim().toUpperCase(),
                                      if (panCtrl.text.trim().isNotEmpty) 'company_pan': panCtrl.text.trim().toUpperCase(),
                                      'sector': sector,
                                      'stage': stage,
                                      'country': 'India',
                                      if (summaryCtrl.text.trim().isNotEmpty) 'profile_summary': summaryCtrl.text.trim(),
                                      'primary_contact_name': contactNameCtrl.text.trim(),
                                      'primary_contact_email': contactEmailCtrl.text.trim(),
                                      'primary_contact_phone': contactPhoneCtrl.text.trim(),
                                      'primary_contact_role': contactRoleCtrl.text.trim(),
                                      'set_as_default': setDefault,
                                    },
                                  );
                              if (!mounted) return;
                              setModalState(() => saving = false);
                              if (saved != null) {
                                setState(() => _selectedId = saved['id']?.toString());
                                if (ctx.mounted) Navigator.pop(ctx);
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(
                                    content: Text('${saved['company_name']} saved to Company Registry.'),
                                    backgroundColor: _CT.up,
                                  ),
                                );
                              } else {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Failed to save company.'), backgroundColor: _CT.down),
                                );
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _CT.white,
                        foregroundColor: Colors.black,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      child: saving
                          ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.black, strokeWidth: 2))
                          : Text(
                              existing == null ? 'REGISTER COMPANY' : 'SAVE CHANGES',
                              style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold),
                            ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Future<void> _uploadAndLinkDoc(String companyId, Map<String, String> slot) async {
    final res = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg'],
    );
    if (res == null || res.files.single.path == null) return;
    setState(() => _uploadingSlot = slot['key']);
    final ok = await ref.read(companyActionProvider.notifier).uploadAndLinkVaultDocument(
          companyId: companyId,
          docType: slot['key']!,
          label: slot['label']!,
          category: slot['category']!,
          file: File(res.files.single.path!),
        );
    if (!mounted) return;
    setState(() => _uploadingSlot = null);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(ok ? 'Encrypted in Vault & linked to Company.' : 'Document upload/link failed.'),
        backgroundColor: ok ? _CT.up : _CT.down,
      ),
    );
  }

  Widget _sheetField(String label, TextEditingController ctrl, {int maxLines = 1}) {
    return TextField(
      controller: ctrl,
      maxLines: maxLines,
      style: GoogleFonts.inter(color: _CT.white, fontSize: 13),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: GoogleFonts.inter(color: _CT.muted, fontSize: 11.5),
        filled: true,
        fillColor: _CT.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: _CT.border)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: _CT.white)),
      ),
    );
  }

  Widget _sheetDropdown(String label, String current, List<String> items, ValueChanged<String> onChanged) {
    final safeVal = items.contains(current) ? current : items.first;
    return DropdownButtonFormField<String>(
      value: safeVal,
      dropdownColor: _CT.surface,
      style: GoogleFonts.inter(color: _CT.white, fontSize: 13),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: GoogleFonts.inter(color: _CT.muted, fontSize: 11.5),
        filled: true,
        fillColor: _CT.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: _CT.border)),
      ),
      items: items.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
      onChanged: (v) {
        if (v != null) onChanged(v);
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final companiesAsync = ref.watch(myCompaniesProvider);
    final isMobile = MediaQuery.of(context).size.width < 800;

    return Scaffold(
      backgroundColor: _CT.bg,
      appBar: AppBar(
        backgroundColor: _CT.bg,
        elevation: 0,
        automaticallyImplyLeading: false,
        leadingWidth: isMobile ? 56 : 0,
        leading: isMobile ? const SizedBox.shrink() : null,
        titleSpacing: isMobile ? 4 : 20,
        title: Text('My Company', style: GoogleFonts.outfit(color: _CT.white, fontSize: 21, fontWeight: FontWeight.w700)),
        actions: [
          IconButton(
            icon: const Icon(Icons.add_business_outlined, color: _CT.white, size: 20),
            tooltip: 'Register Company',
            onPressed: () => _openCompanyFormSheet(),
          ),
          IconButton(
            icon: const Icon(Icons.refresh, color: _CT.muted, size: 20),
            onPressed: () => ref.invalidate(myCompaniesProvider),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(myCompaniesProvider);
          await ref.read(myCompaniesProvider.future).catchError((_) => <String, dynamic>{});
        },
        color: _CT.white,
        backgroundColor: _CT.card,
        child: companiesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator(color: _CT.white)),
          error: (e, _) => ListView(
            padding: const EdgeInsets.all(24),
            children: [
              Text('Unable to load registered companies.\nPull down to retry.', style: GoogleFonts.inter(color: _CT.muted)),
            ],
          ),
          data: (data) {
            final List companies = (data['companies'] as List<dynamic>?) ?? [];
            if (companies.isEmpty) {
              return ListView(
                padding: const EdgeInsets.all(20),
                children: [
                  Container(
                    padding: const EdgeInsets.all(22),
                    decoration: BoxDecoration(
                      color: _CT.card,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: _CT.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(Icons.business_outlined, color: _CT.white, size: 30),
                        const SizedBox(height: 12),
                        Text('Register Your Primary Startup', style: GoogleFonts.outfit(fontSize: 20, fontWeight: FontWeight.bold, color: _CT.white)),
                        const SizedBox(height: 6),
                        Text(
                          'Register legal entity details, authorized signatory contact, and statutory compliance docs once. Funding & Live Pitch rounds pull directly from this record.',
                          style: GoogleFonts.inter(fontSize: 13, color: _CT.muted, height: 1.5),
                        ),
                        const SizedBox(height: 18),
                        SizedBox(
                          width: double.infinity,
                          height: 46,
                          child: ElevatedButton(
                            onPressed: () => _openCompanyFormSheet(),
                            style: ElevatedButton.styleFrom(backgroundColor: _CT.white, foregroundColor: Colors.black),
                            child: Text('REGISTER PRIMARY COMPANY', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              );
            }

            final Map<String, dynamic> active = companies.cast<Map<String, dynamic>>().firstWhere(
                  (c) => _selectedId != null ? c['id']?.toString() == _selectedId : c['is_default'] == true,
                  orElse: () => Map<String, dynamic>.from(companies.first as Map),
                );
            final String activeId = active['id'].toString();
            final docs = (active['compliance_docs'] as Map<String, dynamic>?) ?? {};
            final kyb = (active['kyb_status'] ?? 'unverified').toString();
            final kyc = (active['kyc_status'] ?? 'unverified').toString();

            return ListView(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 40),
              children: [
                if (companies.length > 1) ...[
                  SizedBox(
                    height: 36,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      children: companies.map((raw) {
                        final c = Map<String, dynamic>.from(raw as Map);
                        final selected = c['id'].toString() == activeId;
                        return GestureDetector(
                          onTap: () => setState(() => _selectedId = c['id'].toString()),
                          child: Container(
                            margin: const EdgeInsets.only(right: 8),
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                            decoration: BoxDecoration(
                              color: selected ? _CT.white : _CT.card,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: _CT.border),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                if (c['is_default'] == true) ...[
                                  Icon(Icons.star, size: 12, color: selected ? Colors.black : _CT.warn),
                                  const SizedBox(width: 4),
                                ],
                                Text(
                                  c['company_name']?.toString() ?? 'Company',
                                  style: GoogleFonts.inter(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: selected ? Colors.black : _CT.white,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                  const SizedBox(height: 14),
                ],
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: _CT.card,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: _CT.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          _pill('KYB: ${kyb.toUpperCase()}', kyb == 'verified' ? _CT.up : _CT.warn),
                          const SizedBox(width: 6),
                          _pill('KYC: ${kyc.toUpperCase()}', kyc == 'verified' ? _CT.up : _CT.warn),
                          const Spacer(),
                          IconButton(
                            onPressed: () => _openCompanyFormSheet(existing: active),
                            icon: const Icon(Icons.edit_outlined, size: 18, color: _CT.white),
                            tooltip: 'Edit Profile',
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(active['company_name']?.toString() ?? '', style: GoogleFonts.outfit(fontSize: 22, fontWeight: FontWeight.bold, color: _CT.white)),
                      Text(
                        '${active['legal_entity_name'] ?? ''} · ${active['entity_type'] ?? ''}',
                        style: GoogleFonts.inter(fontSize: 12.5, color: _CT.muted),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(child: _kv('CIN / EIN', active['cin_or_ein']?.toString() ?? '—')),
                          Expanded(child: _kv('SECTOR · STAGE', '${active['sector']} · ${active['stage']}')),
                        ],
                      ),
                      const SizedBox(height: 10),
                      _kv('PRIMARY CONTACT', '${active['primary_contact_name']} (${active['primary_contact_role']}) · ${active['primary_contact_email']}'),
                      if (active['is_default'] != true) ...[
                        const SizedBox(height: 14),
                        OutlinedButton(
                          onPressed: () => ref.read(companyActionProvider.notifier).setDefaultCompany(activeId),
                          style: OutlinedButton.styleFrom(side: const BorderSide(color: _CT.white)),
                          child: Text('SET ACTIVE PRIMARY', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _CT.white)),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'STATUTORY COMPLIANCE VAULT LINKS',
                  style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: _CT.muted, letterSpacing: 1),
                ),
                const SizedBox(height: 10),
                ..._docSlots.map((slot) {
                  final linked = docs[slot['key']] as Map<String, dynamic>?;
                  final isUploading = _uploadingSlot == slot['key'];
                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: _CT.card,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: linked != null ? _CT.up.withOpacity(0.4) : _CT.border),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          linked != null ? Icons.verified_outlined : Icons.upload_file_outlined,
                          color: linked != null ? _CT.up : _CT.muted,
                          size: 20,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(slot['label']!, style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w600, color: _CT.white)),
                              Text(
                                linked?['original_filename']?.toString() ?? 'Required · Encrypted via Secure Vault',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: GoogleFonts.jetBrainsMono(fontSize: 10, color: linked != null ? _CT.up : _CT.dim),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        ElevatedButton(
                          onPressed: isUploading ? null : () => _uploadAndLinkDoc(activeId, slot),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: _CT.surface,
                            foregroundColor: _CT.white,
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            side: const BorderSide(color: _CT.border),
                          ),
                          child: Text(
                            isUploading ? 'ENCRYPTING...' : (linked != null ? 'REPLACE' : 'UPLOAD'),
                            style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.bold),
                          ),
                        ),
                      ],
                    ),
                  );
                }),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _pill(String label, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withOpacity(0.12),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withOpacity(0.4)),
      ),
      child: Text(label, style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: color)),
    );
  }

  Widget _kv(String k, String v) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(k, style: GoogleFonts.jetBrainsMono(fontSize: 8.5, color: _CT.dim)),
        const SizedBox(height: 2),
        Text(v, style: GoogleFonts.inter(fontSize: 12.5, fontWeight: FontWeight.w600, color: _CT.white)),
      ],
    );
  }
}

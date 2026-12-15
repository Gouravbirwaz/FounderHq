import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers/document_vault_provider.dart';
import '../billing/billing_view.dart';
import '../vendors/vendor_theme.dart';
import 'vault_view.dart';

class DocumentVaultView extends ConsumerStatefulWidget {
  const DocumentVaultView({super.key});

  @override
  ConsumerState<DocumentVaultView> createState() => _DocumentVaultViewState();
}

class _DocumentVaultViewState extends ConsumerState<DocumentVaultView> {
  final _searchCtrl = TextEditingController();
  String _category = 'all';
  String _sortBy = 'date_desc';
  int _activeTab = 0; // 0 = Documents, 1 = Audit Logs

  static const List<String> _categories = [
    'all',
    'pitch_deck',
    'financials',
    'legal',
    'tax',
    'note',
    'vendor_kyb',
    'other',
  ];

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  VaultQueryParams get _queryParams => VaultQueryParams(
        category: _category,
        search: _searchCtrl.text.trim(),
        sortBy: _sortBy,
      );

  Future<void> _showUploadSheet() async {
    final picked = await FilePicker.platform.pickFiles(type: FileType.any);
    if (picked == null || picked.files.single.path == null) return;
    final file = File(picked.files.single.path!);
    final fileName = picked.files.single.name;

    if (!mounted) return;
    final titleCtrl = TextEditingController(text: fileName);
    final tagsCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    String selectedCat = 'pitch_deck';
    bool uploading = false;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('ENCRYPT & UPLOAD TO VAULT', style: VT.mono(10, color: VT.goldBright)),
                const SizedBox(height: 6),
                Text(fileName, style: VT.serif(18)),
                const SizedBox(height: 16),
                TextField(
                  controller: titleCtrl,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Document Title'),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: selectedCat,
                  dropdownColor: VT.card,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Category'),
                  items: _categories
                      .where((c) => c != 'all' && c != 'note')
                      .map((c) => DropdownMenuItem(value: c, child: Text(c.toUpperCase())))
                      .toList(),
                  onChanged: (v) => setModalState(() => selectedCat = v ?? 'pitch_deck'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: tagsCtrl,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Tags (comma-separated)', hint: 'series-a, kyb, gst'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: descCtrl,
                  maxLines: 2,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Description (Optional)'),
                ),
                const SizedBox(height: 18),
                VPrimaryButton(
                  label: 'Encrypt & Store File',
                  loading: uploading,
                  onPressed: () async {
                    setModalState(() => uploading = true);
                    final res = await ref.read(documentVaultActionProvider.notifier).uploadDocument(
                          file: file,
                          title: titleCtrl.text,
                          category: selectedCat,
                          tags: tagsCtrl.text,
                          description: descCtrl.text,
                        );
                    if (!mounted) return;
                    setModalState(() => uploading = false);
                    if (res.ok) {
                      if (ctx.mounted) Navigator.pop(ctx);
                      _snack('File encrypted with AES-256 and stored in Secure Vault.');
                    } else {
                      _snack(res.error ?? 'Upload failed', isError: true);
                    }
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _showSecretNoteSheet() async {
    final titleCtrl = TextEditingController();
    final contentCtrl = TextEditingController();
    final tagsCtrl = TextEditingController();
    bool saving = false;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('AES-256 ENCRYPTED NOTE', style: VT.mono(10, color: VT.goldBright)),
                const SizedBox(height: 6),
                Text('New Confidential Note', style: VT.serif(19)),
                const SizedBox(height: 16),
                TextField(
                  controller: titleCtrl,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Title *'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: contentCtrl,
                  maxLines: 5,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Confidential Content *', hint: 'Credentials, cap table memo, legal summary...'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: tagsCtrl,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Tags (comma-separated)'),
                ),
                const SizedBox(height: 18),
                VPrimaryButton(
                  label: 'Save Encrypted Note',
                  loading: saving,
                  onPressed: () async {
                    if (titleCtrl.text.trim().isEmpty || contentCtrl.text.trim().isEmpty) {
                      _snack('Title and confidential content are required.', isError: true);
                      return;
                    }
                    setModalState(() => saving = true);
                    final tags = tagsCtrl.text
                        .split(',')
                        .map((e) => e.trim())
                        .where((e) => e.isNotEmpty)
                        .toList();
                    final res = await ref.read(documentVaultActionProvider.notifier).createSecretNote(
                          title: titleCtrl.text,
                          content: contentCtrl.text,
                          tags: tags,
                        );
                    if (!mounted) return;
                    setModalState(() => saving = false);
                    if (res.ok) {
                      if (ctx.mounted) Navigator.pop(ctx);
                      _snack('Secret note encrypted and stored.');
                    } else {
                      _snack(res.error ?? 'Failed to save note', isError: true);
                    }
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openDocumentInspector(Map<String, dynamic> doc) async {
    final docId = doc['id']?.toString() ?? '';
    final isNote = doc['is_secret_note'] == true;
    final mime = (doc['mime_type'] ?? '').toString().toLowerCase();
    final isImage = mime.startsWith('image/');

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (ctx) => _VaultDocInspectorSheet(
        docId: docId,
        initialDoc: doc,
        isNote: isNote,
        isImage: isImage,
        onDelete: () async {
          final res = await ref.read(documentVaultActionProvider.notifier).deleteDocument(docId);
          if (!mounted) return;
          if (res.ok) {
            if (ctx.mounted) Navigator.pop(ctx);
            _snack('Document permanently wiped from Vault.');
          } else {
            _snack(res.error ?? 'Delete failed', isError: true);
          }
        },
        onOpenDocSend: () {
          Navigator.pop(ctx);
          _openDocSendSheet(docId, (doc['title'] ?? 'Document').toString());
        },
      ),
    );
  }

  Future<void> _openDocSendSheet(String docId, String docTitle) async {
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (_) => _DocSendSheet(docId: docId, docTitle: docTitle),
    );
  }

  void _snack(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor: isError ? VT.danger : VT.surface,
        content: Text(message, style: TextStyle(color: VT.text, fontSize: 12.5)),
      ),
    );
  }

  String _fmtBytes(int bytes) {
    if (bytes >= 1024 * 1024) return '${(bytes / (1024 * 1024)).toStringAsFixed(2)} MB';
    if (bytes >= 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
    return '$bytes B';
  }

  @override
  Widget build(BuildContext context) {
    final isMobile = MediaQuery.of(context).size.width < 800;
    final statsAsync = ref.watch(vaultStatsProvider);
    final docsAsync = ref.watch(vaultDocumentsProvider(_queryParams));
    final logsAsync = ref.watch(vaultAuditLogsProvider);

    return Scaffold(
      backgroundColor: VT.bg,
      body: SafeArea(
        child: RefreshIndicator(
          color: VT.goldBright,
          backgroundColor: VT.card,
          onRefresh: () async {
            ref.invalidate(vaultStatsProvider);
            ref.invalidate(vaultDocumentsProvider(_queryParams));
            ref.invalidate(vaultAuditLogsProvider);
          },
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Header
                      Row(
                        children: [
                          if (isMobile) const SizedBox(width: 48),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('AES-256 ZERO-KNOWLEDGE', style: VT.mono(9.5, color: VT.goldBright)),
                                const SizedBox(height: 2),
                                Text('Secure Document Vault', style: VT.serif(22)),
                              ],
                            ),
                          ),
                          VSecondaryButton(
                            label: 'Cash Wallet',
                            compact: true,
                            onPressed: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(builder: (_) => const VaultView()),
                              );
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),

                      // Storage Quota Card
                      statsAsync.when(
                        loading: () => Container(
                          height: 82,
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: VT.card,
                            border: Border.all(color: VT.border),
                          ),
                          child: Center(child: CircularProgressIndicator(strokeWidth: 2, color: VT.goldBright)),
                        ),
                        error: (e, _) => Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.danger)),
                          child: Text('Quota error: $e', style: const TextStyle(color: VT.danger, fontSize: 12)),
                        ),
                        data: (stats) {
                          final pct = ((stats['percent_used'] as num?) ?? 0).toDouble().clamp(0, 100);
                          final isPro = stats['is_pro'] == true;
                          return Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: VT.card,
                              border: Border.all(color: VT.border),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Text(
                                      '${stats['total_size_formatted'] ?? '0 B'} / ${stats['quota_limit_formatted'] ?? '50 MB'}',
                                      style: VT.mono(11, color: VT.text, weight: FontWeight.w700),
                                    ),
                                    Row(
                                      children: [
                                        VBadge(isPro ? 'PRO VAULT (5 GB)' : 'FREE TIER', highlight: isPro),
                                        if (!isPro) ...[
                                          const SizedBox(width: 8),
                                          GestureDetector(
                                            onTap: () => Navigator.push(
                                              context,
                                              MaterialPageRoute(builder: (_) => const BillingView()),
                                            ),
                                            child: Text('UPGRADE', style: VT.mono(10, color: VT.goldBright, weight: FontWeight.w700)),
                                          ),
                                        ],
                                      ],
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                LinearProgressIndicator(
                                  value: pct / 100.0,
                                  minHeight: 4,
                                  backgroundColor: VT.border,
                                  valueColor: AlwaysStoppedAnimation<Color>(VT.goldBright),
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  '${stats['files_count'] ?? 0} ENCRYPTED FILES  ·  ${stats['notes_count'] ?? 0} SECRET NOTES  ·  SHA-256 VERIFIED',
                                  style: VT.mono(9.5, color: VT.muted),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
                      const SizedBox(height: 12),

                      // Primary Action Row
                      Row(
                        children: [
                          Expanded(
                            child: VPrimaryButton(
                              label: '+ Upload File',
                              onPressed: _showUploadSheet,
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: VSecondaryButton(
                              label: '+ Secret Note',
                              highlight: true,
                              onPressed: _showSecretNoteSheet,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),

                      // Documents vs Audit Logs tabs
                      Row(
                        children: [
                          Expanded(
                            child: InkWell(
                              onTap: () => setState(() => _activeTab = 0),
                              child: Container(
                                padding: const EdgeInsets.symmetric(vertical: 10),
                                decoration: BoxDecoration(
                                  color: _activeTab == 0 ? VT.goldBg : VT.card,
                                  border: Border.all(color: _activeTab == 0 ? VT.gold : VT.border),
                                ),
                                alignment: Alignment.center,
                                child: Text(
                                  'DOCUMENTS',
                                  style: VT.mono(10.5, color: _activeTab == 0 ? VT.goldBright : VT.muted),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: InkWell(
                              onTap: () => setState(() => _activeTab = 1),
                              child: Container(
                                padding: const EdgeInsets.symmetric(vertical: 10),
                                decoration: BoxDecoration(
                                  color: _activeTab == 1 ? VT.goldBg : VT.card,
                                  border: Border.all(color: _activeTab == 1 ? VT.gold : VT.border),
                                ),
                                alignment: Alignment.center,
                                child: Text(
                                  'AUDIT TRAIL',
                                  style: VT.mono(10.5, color: _activeTab == 1 ? VT.goldBright : VT.muted),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),

                      if (_activeTab == 0) ...[
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _searchCtrl,
                                onChanged: (_) => setState(() {}),
                                style: TextStyle(color: VT.text, fontSize: 13),
                                decoration: VT.inputDecoration('Search Vault', hint: 'Title, tag, or filename'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
                              decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                              child: DropdownButtonHideUnderline(
                                child: DropdownButton<String>(
                                  value: _sortBy,
                                  dropdownColor: VT.card,
                                  style: VT.mono(10, color: VT.goldBright),
                                  items: const [
                                    DropdownMenuItem(value: 'date_desc', child: Text('NEWEST')),
                                    DropdownMenuItem(value: 'date_asc', child: Text('OLDEST')),
                                    DropdownMenuItem(value: 'size_desc', child: Text('LARGEST')),
                                    DropdownMenuItem(value: 'title_asc', child: Text('A-Z')),
                                  ],
                                  onChanged: (v) => setState(() => _sortBy = v ?? 'date_desc'),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        SizedBox(
                          height: 34,
                          child: ListView.separated(
                            scrollDirection: Axis.horizontal,
                            itemCount: _categories.length,
                            separatorBuilder: (_, __) => const SizedBox(width: 8),
                            itemBuilder: (_, idx) {
                              final cat = _categories[idx];
                              final selected = _category == cat;
                              return InkWell(
                                onTap: () => setState(() => _category = cat),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                                  decoration: BoxDecoration(
                                    color: selected ? VT.goldBg : VT.card,
                                    border: Border.all(color: selected ? VT.gold : VT.border),
                                  ),
                                  child: Text(
                                    cat.replaceAll('_', ' ').toUpperCase(),
                                    style: VT.mono(9.5, color: selected ? VT.goldBright : VT.muted),
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),

              if (_activeTab == 0)
                docsAsync.when(
                  loading: () => SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(child: CircularProgressIndicator(color: VT.goldBright)),
                  ),
                  error: (e, _) => SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text('Failed to load Vault documents: $e', style: const TextStyle(color: VT.danger)),
                      ),
                    ),
                  ),
                  data: (docs) {
                    if (docs.isEmpty) {
                      return SliverFillRemaining(
                        hasScrollBody: false,
                        child: Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.lock_outline, color: VT.gold, size: 32),
                                const SizedBox(height: 10),
                                Text('No Encrypted Items Yet', style: VT.serif(18)),
                                const SizedBox(height: 6),
                                Text(
                                  'Upload KYB certificates, pitch decks, or save confidential notes protected by AES-256.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(color: VT.muted, fontSize: 12.5),
                                ),
                              ],
                            ),
                          ),
                        ),
                      );
                    }
                    return SliverPadding(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
                      sliver: SliverList.separated(
                        itemCount: docs.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 10),
                        itemBuilder: (_, idx) {
                          final doc = docs[idx];
                          final isNote = doc['is_secret_note'] == true;
                          final sizeBytes = (doc['file_size'] as num?)?.toInt() ?? 0;
                          final tags = (doc['tags'] as List? ?? []).map((e) => e.toString()).toList();
                          final sha = (doc['sha256_hash'] ?? '').toString();
                          return InkWell(
                            onTap: () => _openDocumentInspector(doc),
                            child: Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: VT.card,
                                border: Border.all(color: VT.border),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Icon(
                                        isNote ? Icons.key_outlined : Icons.description_outlined,
                                        color: VT.goldBright,
                                        size: 18,
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: Text(
                                          (doc['title'] ?? doc['filename'] ?? 'Untitled').toString(),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: VT.serif(16),
                                        ),
                                      ),
                                      VBadge((doc['category'] ?? 'other').toString(), highlight: isNote),
                                    ],
                                  ),
                                  const SizedBox(height: 8),
                                  Text(
                                    '${doc['filename'] ?? ''}  ·  ${_fmtBytes(sizeBytes)}${sha.length >= 8 ? '  ·  SHA256 ${sha.substring(0, 8)}' : ''}',
                                    style: VT.mono(9.5, color: VT.dim),
                                  ),
                                  if (tags.isNotEmpty) ...[
                                    const SizedBox(height: 8),
                                    Wrap(
                                      spacing: 6,
                                      runSpacing: 6,
                                      children: tags.map((t) => VBadge(t)).toList(),
                                    ),
                                  ],
                                  const SizedBox(height: 10),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: VSecondaryButton(
                                          label: isNote ? 'Decrypt Note' : 'Inspect File',
                                          compact: true,
                                          onPressed: () => _openDocumentInspector(doc),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: VSecondaryButton(
                                          label: 'DocSend',
                                          compact: true,
                                          highlight: true,
                                          onPressed: () => _openDocSendSheet(
                                            doc['id']?.toString() ?? '',
                                            (doc['title'] ?? 'Document').toString(),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    );
                  },
                )
              else
                logsAsync.when(
                  loading: () => SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(child: CircularProgressIndicator(color: VT.goldBright)),
                  ),
                  error: (e, _) => SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(child: Text('Audit log error: $e', style: const TextStyle(color: VT.danger))),
                  ),
                  data: (logs) {
                    if (logs.isEmpty) {
                      return SliverFillRemaining(
                        hasScrollBody: false,
                        child: Center(
                          child: Text('No vault activity recorded yet.', style: VT.mono(11, color: VT.muted)),
                        ),
                      );
                    }
                    return SliverPadding(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                      sliver: SliverList.separated(
                        itemCount: logs.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (_, idx) {
                          final log = logs[idx];
                          return Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    VBadge((log['action'] ?? 'event').toString(), highlight: true),
                                    Text((log['timestamp'] ?? '').toString().split('T').first, style: VT.mono(9.5, color: VT.dim)),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Text((log['doc_title'] ?? 'Vault Item').toString(), style: VT.serif(14.5)),
                                if (log['details'] != null) ...[
                                  const SizedBox(height: 4),
                                  Text(log['details'].toString(), style: TextStyle(color: VT.muted, fontSize: 12)),
                                ],
                              ],
                            ),
                          );
                        },
                      ),
                    );
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _VaultDocInspectorSheet extends ConsumerStatefulWidget {
  final String docId;
  final Map<String, dynamic> initialDoc;
  final bool isNote;
  final bool isImage;
  final VoidCallback onDelete;
  final VoidCallback onOpenDocSend;

  const _VaultDocInspectorSheet({
    required this.docId,
    required this.initialDoc,
    required this.isNote,
    required this.isImage,
    required this.onDelete,
    required this.onOpenDocSend,
  });

  @override
  ConsumerState<_VaultDocInspectorSheet> createState() => _VaultDocInspectorSheetState();
}

class _VaultDocInspectorSheetState extends ConsumerState<_VaultDocInspectorSheet> {
  Uint8List? _bytes;
  String? _byteError;
  bool _loadingBytes = false;

  @override
  void initState() {
    super.initState();
    if (!widget.isNote) {
      _loadBytes();
    }
  }

  Future<void> _loadBytes() async {
    setState(() {
      _loadingBytes = true;
      _byteError = null;
    });
    final res = await ref.read(documentVaultActionProvider.notifier).fetchDocumentBytes(widget.docId, preview: true);
    if (!mounted) return;
    setState(() {
      _loadingBytes = false;
      if (res.ok) {
        _bytes = res.data;
      } else {
        _byteError = res.error;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final detailAsync = ref.watch(vaultDocDetailProvider(widget.docId));
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 26),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.85),
        child: SingleChildScrollView(
          child: detailAsync.when(
            loading: () => SizedBox(
              height: 160,
              child: Center(child: CircularProgressIndicator(color: VT.goldBright)),
            ),
            error: (e, _) => Text('Failed to decrypt metadata: $e', style: const TextStyle(color: VT.danger)),
            data: (doc) {
              final decryptedText = doc['decrypted_content']?.toString();
              final sha = (doc['sha256_hash'] ?? '').toString();
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(child: Text((doc['title'] ?? '').toString(), style: VT.serif(19))),
                      IconButton(
                        icon: Icon(Icons.close, color: VT.muted),
                        onPressed: () => Navigator.pop(context),
                      ),
                    ],
                  ),
                  Text('SHA-256: $sha', style: VT.mono(9, color: VT.dim)),
                  const SizedBox(height: 14),
                  if (widget.isNote && decryptedText != null) ...[
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(color: VT.surface, borderRadius: VT.controlRadius, border: Border.all(color: VT.border)),
                      child: SelectableText(
                        decryptedText,
                        style: TextStyle(color: VT.text, fontSize: 13.5, height: 1.45),
                      ),
                    ),
                    const SizedBox(height: 10),
                    VSecondaryButton(
                      label: 'Copy Decrypted Note',
                      highlight: true,
                      onPressed: () {
                        Clipboard.setData(ClipboardData(text: decryptedText));
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Copied to clipboard')),
                        );
                      },
                    ),
                  ] else if (_loadingBytes)
                    Padding(
                      padding: EdgeInsets.all(24),
                      child: Center(child: CircularProgressIndicator(color: VT.goldBright)),
                    )
                  else if (_byteError != null)
                    Text('Decryption failed: $_byteError', style: const TextStyle(color: VT.danger))
                  else if (_bytes != null && widget.isImage)
                    Container(
                      constraints: const BoxConstraints(maxHeight: 340),
                      decoration: BoxDecoration(border: Border.all(color: VT.border)),
                      child: Image.memory(_bytes!, fit: BoxFit.contain),
                    )
                  else if (_bytes != null)
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(color: VT.surface, borderRadius: VT.controlRadius, border: Border.all(color: VT.border)),
                      child: Text(
                        'Decrypted & checksum verified (${(_bytes!.length / 1024).toStringAsFixed(1)} KB, ${doc['mime_type']}). Zero plaintext is persisted on server disk.',
                        style: TextStyle(color: VT.muted, fontSize: 12.5, height: 1.4),
                      ),
                    ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: VSecondaryButton(
                          label: 'DocSend Track',
                          highlight: true,
                          onPressed: widget.onOpenDocSend,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: VSecondaryButton(
                          label: 'Delete Permanently',
                          danger: true,
                          onPressed: widget.onDelete,
                        ),
                      ),
                    ],
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _DocSendSheet extends ConsumerStatefulWidget {
  final String docId;
  final String docTitle;
  const _DocSendSheet({required this.docId, required this.docTitle});

  @override
  ConsumerState<_DocSendSheet> createState() => _DocSendSheetState();
}

class _DocSendSheetState extends ConsumerState<_DocSendSheet> {
  final _emailCtrl = TextEditingController();
  final _firmCtrl = TextEditingController();
  bool _sending = false;

  @override
  void dispose() {
    _emailCtrl.dispose();
    _firmCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final analyticsAsync = ref.watch(docSendAnalyticsProvider(widget.docId));
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 18, 20, MediaQuery.of(context).viewInsets.bottom + 24),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.85),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('DOCSEND VIEWER ANALYTICS', style: VT.mono(10, color: VT.goldBright)),
              const SizedBox(height: 4),
              Text(widget.docTitle, style: VT.serif(18)),
              const SizedBox(height: 14),
              analyticsAsync.when(
                loading: () => Center(child: CircularProgressIndicator(color: VT.goldBright)),
                error: (e, _) => Text('Error: $e', style: const TextStyle(color: VT.danger)),
                data: (data) {
                  final sessions = (data['sessions'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(child: _statBox('VIEWS', '${data['total_views'] ?? 0}')),
                          const SizedBox(width: 8),
                          Expanded(child: _statBox('INVESTORS', '${data['unique_investors'] ?? 0}')),
                          const SizedBox(width: 8),
                          Expanded(child: _statBox('COMPLETION', '${data['average_completion_percent'] ?? 0}%')),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Text('LOG WATERMARKED SHARE SESSION', style: VT.mono(9.5, color: VT.muted)),
                      const SizedBox(height: 8),
                      TextField(
                        controller: _emailCtrl,
                        style: TextStyle(color: VT.text, fontSize: 13),
                        decoration: VT.inputDecoration('Viewer Email *', hint: 'partner@vc.com'),
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        controller: _firmCtrl,
                        style: TextStyle(color: VT.text, fontSize: 13),
                        decoration: VT.inputDecoration('Firm / Syndicate'),
                      ),
                      const SizedBox(height: 10),
                      VPrimaryButton(
                        label: 'Create Watermarked Link Session',
                        loading: _sending,
                        onPressed: () async {
                          if (_emailCtrl.text.trim().isEmpty) return;
                          setState(() => _sending = true);
                          final res = await ref.read(documentVaultActionProvider.notifier).recordDocSendSession(
                                docId: widget.docId,
                                viewerEmail: _emailCtrl.text,
                                viewerFirm: _firmCtrl.text,
                              );
                          if (!mounted) return;
                          setState(() => _sending = false);
                          if (res.ok) {
                            _emailCtrl.clear();
                            _firmCtrl.clear();
                          }
                        },
                      ),
                      const SizedBox(height: 16),
                      Text('RECENT SESSIONS (${sessions.length})', style: VT.mono(9.5, color: VT.muted)),
                      const SizedBox(height: 8),
                      if (sessions.isEmpty)
                        Text('No external viewer sessions recorded yet.', style: TextStyle(color: VT.dim, fontSize: 12))
                      else
                        ...sessions.map((s) {
                          final revoked = s['access_revoked'] == true;
                          return Container(
                            margin: const EdgeInsets.only(bottom: 8),
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(color: VT.surface, borderRadius: VT.controlRadius, border: Border.all(color: VT.border)),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text((s['viewer_email'] ?? '').toString(), style: TextStyle(color: VT.text, fontSize: 12.5, fontWeight: FontWeight.w600)),
                                      Text(
                                        '${s['viewer_firm'] ?? ''} · ${s['completion_percent'] ?? 0}% read',
                                        style: VT.mono(9.5, color: VT.dim),
                                      ),
                                    ],
                                  ),
                                ),
                                VSecondaryButton(
                                  label: revoked ? 'Restore' : 'Revoke',
                                  compact: true,
                                  danger: !revoked,
                                  onPressed: () async {
                                    await ref.read(documentVaultActionProvider.notifier).toggleDocSendAccess(
                                          docId: widget.docId,
                                          sessionId: s['id']?.toString() ?? '',
                                        );
                                  },
                                ),
                              ],
                            ),
                          );
                        }),
                    ],
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _statBox(String label, String value) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(color: VT.surface, borderRadius: VT.controlRadius, border: Border.all(color: VT.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: VT.mono(9, color: VT.dim)),
          const SizedBox(height: 4),
          Text(value, style: VT.serif(16, color: VT.goldBright)),
        ],
      ),
    );
  }
}

import 'dart:io';
import 'dart:math' as math;
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/company_provider.dart';
import '../../core/providers/league_provider.dart';
import '../../core/theme/app_theme.dart';
import '../company/company_view.dart';

class _LT {
  static Color get bg => AppTheme.darkBg;
  static Color get card => AppTheme.darkCard;
  static Color get surface => AppTheme.darkSurface;
  static Color get border => AppTheme.darkBorder;
  static Color get gold => AppTheme.gold;
  static const up = Color(0xFF10B981);
  static const warn = Color(0xFFF59E0B);
  static const down = Color(0xFFEF4444);
  static Color get textMuted => AppTheme.textSecondary;
  static Color get textDim => AppTheme.textTertiary;
}

const Map<String, String> _docTypeLabels = {
  'incorporation_certificate': 'Incorporation Certificate',
  'funding_proof': 'Capital Proof',
  'revenue_statement': 'Revenue Statement',
  'traction_proof': 'Traction Proof',
  'signed_declaration': 'Signed Declaration',
};

const Map<String, String> _gateLabels = {
  'incorporated_company': 'Incorporated',
  'kyb_passed': 'KYB Verified',
  'founder_kyc_passed': 'Founder KYC',
  'declarations_accepted': 'Declarations',
  'profile_complete': 'Profile Complete',
};

class LeagueView extends ConsumerStatefulWidget {
  const LeagueView({super.key});

  @override
  ConsumerState<LeagueView> createState() => _LeagueViewState();
}

class _LeagueViewState extends ConsumerState<LeagueView> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  String _search = '';

  final _goalCtrl = TextEditingController(text: '1000');
  final _seekCtrl = TextEditingController();
  final _pledgeCtrl = TextEditingController();
  final _deliverablesCtrl = TextEditingController(text: 'Early Beta Access\nQuarterly Build Digest');
  bool _declAccepted = false;
  bool _hydratedEntry = false;
  String? _uploadingDocType;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    _goalCtrl.dispose();
    _seekCtrl.dispose();
    _pledgeCtrl.dispose();
    _deliverablesCtrl.dispose();
    super.dispose();
  }

  void _refreshAll() {
    ref.invalidate(leagueLeaderboardProvider);
    ref.invalidate(leagueWalletProvider);
    ref.invalidate(leagueMyEntriesProvider);
    ref.invalidate(myCompaniesProvider);
  }

  void _hydrateFromEntry(Map<String, dynamic> entry) {
    if (_hydratedEntry) return;
    _hydratedEntry = true;
    _goalCtrl.text = (entry['support_goal_credits'] ?? 1000).toString();
    _seekCtrl.text = (entry['support_seek_summary'] ?? '').toString();
    _pledgeCtrl.text = (entry['surety_pledge'] ?? '').toString();
    final delivs = entry['surety_deliverables'];
    if (delivs is List && delivs.isNotEmpty) {
      _deliverablesCtrl.text = delivs.map((d) => (d['title'] ?? '').toString()).where((s) => s.isNotEmpty).join('\n');
    }
    _declAccepted = entry['declarations_accepted'] == true;
  }

  Future<void> _pickAndAttachDoc(String entryId, String docType, String label) async {
    final res = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg'],
    );
    if (res == null || res.files.single.path == null) return;
    setState(() => _uploadingDocType = docType);
    final ok = await ref.read(leagueActionProvider.notifier).uploadAndAttachVaultDoc(
          entryId: entryId,
          docType: docType,
          label: label,
          file: File(res.files.single.path!),
        );
    if (!mounted) return;
    setState(() => _uploadingDocType = null);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          ok
              ? '$label uploaded to Secure Vault & linked to Arena.'
              : (ref.read(leagueActionProvider.notifier).lastError ?? 'Document upload failed.'),
        ),
        backgroundColor: ok ? _LT.up : _LT.down,
      ),
    );
  }

  Future<void> _saveMyEntry(Map<String, dynamic> company, bool submitNow) async {
    if (submitNow && !_declAccepted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Accept declarations before submitting for admin review.'), backgroundColor: _LT.down),
      );
      return;
    }
    final goal = (int.tryParse(_goalCtrl.text.trim()) ?? 1000).clamp(100, 100000);
    final deliverables = _deliverablesCtrl.text.split('\n').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
    final saved = await ref.read(leagueActionProvider.notifier).saveEntry(
          company: company,
          supportGoalCredits: goal,
          supportSeekSummary: _seekCtrl.text.trim(),
          suretyPledge: _pledgeCtrl.text.trim(),
          deliverables: deliverables,
          declarationsAccepted: _declAccepted,
          submit: submitNow,
        );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          saved != null
              ? (submitNow
                  ? 'Arena entry submitted! Upload all 5 docs below for admin approval.'
                  : 'Arena draft saved.')
              : (ref.read(leagueActionProvider.notifier).lastError ?? 'Save failed.'),
        ),
        backgroundColor: saved != null ? _LT.up : _LT.down,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    AppTheme.isDark(context);
    final leaderboardAsync = ref.watch(leagueLeaderboardProvider);
    final walletAsync = ref.watch(leagueWalletProvider);
    final myEntriesAsync = ref.watch(leagueMyEntriesProvider);
    final companiesAsync = ref.watch(myCompaniesProvider);

    final wallet = walletAsync.value;
    final int creditsBalance = (wallet?['balance'] as num?)?.toInt() ?? 0;

    return Scaffold(
      backgroundColor: _LT.bg,
      appBar: AppBar(
        backgroundColor: _LT.bg,
        elevation: 0,
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Support Arena', style: GoogleFonts.outfit(fontSize: 20, fontWeight: FontWeight.w900, color: AppTheme.textPrimary)),
            Text(
              'Verified startups seeking community backing',
              style: GoogleFonts.inter(fontSize: 11, color: _LT.textMuted),
            ),
          ],
        ),
        actions: [
          Container(
            margin: const EdgeInsets.only(right: 8, top: 10, bottom: 10),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: _LT.card,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: _LT.border),
            ),
            child: Row(
              children: [
                const Icon(Icons.bolt, color: _LT.up, size: 13),
                const SizedBox(width: 4),
                Text(
                  '$creditsBalance CR',
                  style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
                ),
              ],
            ),
          ),
          IconButton(
            icon: Icon(Icons.refresh, color: _LT.textMuted, size: 20),
            onPressed: _refreshAll,
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: _LT.gold,
          indicatorWeight: 2,
          labelColor: AppTheme.textPrimary,
          unselectedLabelColor: _LT.textDim,
          labelStyle: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold),
          tabs: const [
            Tab(text: 'ARENA MARKET'),
            Tab(text: 'MY ENTRY'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildMarketTab(leaderboardAsync, creditsBalance),
          _buildMyEntryTab(myEntriesAsync, companiesAsync),
        ],
      ),
    );
  }

  Widget _buildMarketTab(AsyncValue<List<dynamic>> leaderboardAsync, int walletBalance) {
    return RefreshIndicator(
      color: _LT.gold,
      backgroundColor: _LT.card,
      onRefresh: () async => _refreshAll(),
      child: ListView(
        padding: const EdgeInsets.all(16),
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            margin: const EdgeInsets.only(bottom: 12),
            decoration: BoxDecoration(
              color: _LT.card,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: _LT.border),
            ),
            child: Text(
              'Not an investment. Credits are free, have no money value and cannot be transferred or redeemed.',
              style: GoogleFonts.inter(fontSize: 10.5, color: _LT.textMuted),
            ),
          ),
          TextField(
            style: TextStyle(color: AppTheme.textPrimary, fontSize: 13),
            decoration: InputDecoration(
              hintText: 'Search startup or sector…',
              hintStyle: TextStyle(color: _LT.textDim, fontSize: 12),
              prefixIcon: Icon(Icons.search, color: _LT.textDim, size: 18),
              filled: true,
              fillColor: _LT.card,
              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: _LT.border)),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: _LT.border)),
            ),
            onChanged: (v) => setState(() => _search = v.trim().toLowerCase()),
          ),
          const SizedBox(height: 14),
          leaderboardAsync.when(
            loading: () => Padding(
              padding: EdgeInsets.all(36),
              child: Center(child: CircularProgressIndicator(color: _LT.gold)),
            ),
            error: (e, _) => Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                children: [
                  Text('Unable to load Support Arena', style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 6),
                  Text(e.toString(), style: TextStyle(color: _LT.textMuted, fontSize: 11), textAlign: TextAlign.center),
                ],
              ),
            ),
            data: (entries) {
              final filtered = entries.where((raw) {
                if (_search.isEmpty) return true;
                final m = Map<String, dynamic>.from(raw as Map);
                final name = (m['company_name'] ?? '').toString().toLowerCase();
                final sec = (m['sector'] ?? '').toString().toLowerCase();
                return name.contains(_search) || sec.contains(_search);
              }).toList();

              if (filtered.isEmpty) {
                return Container(
                  padding: const EdgeInsets.all(28),
                  decoration: BoxDecoration(
                    color: _LT.card,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: _LT.border),
                  ),
                  child: Column(
                    children: [
                      Icon(Icons.emoji_events_outlined, color: _LT.textDim, size: 32),
                      const SizedBox(height: 10),
                      Text(
                        'No approved Arena startups live yet.',
                        style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 14),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Founders can apply under MY ENTRY once My Company is registered.',
                        style: TextStyle(color: _LT.textMuted, fontSize: 11),
                        textAlign: TextAlign.center,
                      ),
                    ],
                  ),
                );
              }

              return Column(
                children: filtered.map((raw) {
                  final item = Map<String, dynamic>.from(raw as Map);
                  return _ArenaCard(
                    item: item,
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => _LeagueDetailView(
                            entryId: item['entry_id'].toString(),
                            walletBalance: walletBalance,
                          ),
                        ),
                      );
                    },
                  );
                }).toList(),
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _buildMyEntryTab(
    AsyncValue<List<dynamic>> myEntriesAsync,
    AsyncValue<Map<String, dynamic>> companiesAsync,
  ) {
    final companiesData = companiesAsync.value;
    final activeCompanyRaw = companiesData?['active_company'] ??
        ((companiesData?['companies'] is List && (companiesData!['companies'] as List).isNotEmpty)
            ? (companiesData['companies'] as List).first
            : null);

    if (companiesAsync.isLoading) {
      return Center(child: CircularProgressIndicator(color: _LT.gold));
    }

    if (activeCompanyRaw == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: _LT.card,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: _LT.border),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.business_outlined, color: _LT.warn, size: 36),
                const SizedBox(height: 12),
                Text('Register Your Company First', style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 17, fontWeight: FontWeight.bold)),
                const SizedBox(height: 6),
                Text(
                  'Startup Arena entries link directly to your verified legal entity in My Company.',
                  style: TextStyle(color: _LT.textMuted, fontSize: 12),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: _LT.gold, foregroundColor: Colors.white),
                  onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const MyCompanyView())),
                  child: Text('OPEN MY COMPANY', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final company = Map<String, dynamic>.from(activeCompanyRaw as Map);
    final entries = myEntriesAsync.value ?? const [];
    final Map<String, dynamic>? currentEntry =
        entries.isNotEmpty ? Map<String, dynamic>.from(entries.first as Map) : null;
    if (currentEntry != null) {
      _hydrateFromEntry(currentEntry);
    }

    final busy = ref.watch(leagueActionProvider).isLoading;
    final gates = (currentEntry?['eligibility_gates'] as Map?) ?? const {};
    final docs = (currentEntry?['documents'] as List?) ?? const [];
    final String status = (currentEntry?['status'] ?? 'not_submitted').toString();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: _LT.card,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: _LT.border),
          ),
          child: Row(
            children: [
              const Icon(Icons.verified_outlined, color: _LT.up, size: 18),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      company['company_name']?.toString() ?? 'Company',
                      style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14),
                    ),
                    Text(
                      '${company['sector'] ?? 'Tech'} · CIN: ${(company['cin_or_ein'] ?? '').toString().isEmpty ? 'Pending' : company['cin_or_ein']}',
                      style: GoogleFonts.jetBrainsMono(color: _LT.textMuted, fontSize: 10),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: (status == 'eligible' ? _LT.up : _LT.warn).withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  status.toUpperCase(),
                  style: GoogleFonts.jetBrainsMono(
                    fontSize: 9,
                    fontWeight: FontWeight.bold,
                    color: status == 'eligible' ? _LT.up : _LT.warn,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        TextField(
          controller: _goalCtrl,
          keyboardType: TextInputType.number,
          style: TextStyle(color: AppTheme.textPrimary),
          decoration: InputDecoration(
            labelText: 'Support Goal (Credits, 100 – 100,000)',
            labelStyle: TextStyle(color: _LT.textMuted, fontSize: 12),
          ),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _seekCtrl,
          maxLines: 2,
          style: TextStyle(color: AppTheme.textPrimary, fontSize: 13),
          decoration: InputDecoration(
            labelText: 'Why You Seek Community Support',
            labelStyle: TextStyle(color: _LT.textMuted, fontSize: 12),
          ),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _pledgeCtrl,
          maxLines: 2,
          style: TextStyle(color: AppTheme.textPrimary, fontSize: 13),
          decoration: InputDecoration(
            labelText: 'Surety & Community Benefit Pledge',
            labelStyle: TextStyle(color: _LT.textMuted, fontSize: 12),
          ),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _deliverablesCtrl,
          maxLines: 3,
          style: TextStyle(color: AppTheme.textPrimary, fontSize: 13),
          decoration: InputDecoration(
            labelText: 'Deliverables (one per line)',
            labelStyle: TextStyle(color: _LT.textMuted, fontSize: 12),
          ),
        ),
        const SizedBox(height: 6),
        CheckboxListTile(
          value: _declAccepted,
          activeColor: _LT.up,
          contentPadding: EdgeInsets.zero,
          title: Text(
            'I confirm Credits have zero monetary/equity value and all company disclosures are accurate.',
            style: TextStyle(color: _LT.textMuted, fontSize: 11),
          ),
          onChanged: (v) => setState(() => _declAccepted = v == true),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(foregroundColor: AppTheme.titleColor(context), side: BorderSide(color: _LT.border)),
                onPressed: busy ? null : () => _saveMyEntry(company, false),
                child: Text('SAVE DRAFT', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: _LT.gold, foregroundColor: Colors.white),
                onPressed: busy ? null : () => _saveMyEntry(company, true),
                child: Text('SUBMIT ARENA', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
              ),
            ),
          ],
        ),
        if (currentEntry != null) ...[
          const SizedBox(height: 20),
          Text('ELIGIBILITY GATES', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _LT.textDim, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: _gateLabels.entries.map((e) {
              final passed = gates[e.key] == true;
              return Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: (passed ? _LT.up : _LT.surface).withValues(alpha: passed ? 0.14 : 1.0),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: passed ? _LT.up.withValues(alpha: 0.4) : _LT.border),
                ),
                child: Text(
                  '${passed ? '✓' : '○'} ${e.value}',
                  style: GoogleFonts.jetBrainsMono(fontSize: 10, color: passed ? _LT.up : _LT.textMuted),
                ),
              );
            }).toList(),
          ),
          const SizedBox(height: 20),
          Text('STATUTORY VAULT DOCUMENTS (5 REQUIRED)', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _LT.textDim, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          ..._docTypeLabels.entries.map((slot) {
            Map<String, dynamic>? attached;
            for (final raw in docs) {
              final d = raw as Map;
              if (d['type'] == slot.key) {
                attached = Map<String, dynamic>.from(d);
                break;
              }
            }
            final docStatus = (attached?['status'] ?? 'missing').toString();
            final isUploading = _uploadingDocType == slot.key;

            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: _LT.card,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: _LT.border),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(slot.value, style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 13, fontWeight: FontWeight.w600)),
                        Text(
                          attached != null ? '${attached['original_filename']} · ${docStatus.toUpperCase()}' : 'Not attached yet',
                          style: GoogleFonts.jetBrainsMono(
                            fontSize: 10,
                            color: docStatus == 'verified' ? _LT.up : (docStatus == 'rejected' ? _LT.down : _LT.textMuted),
                          ),
                        ),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: isUploading ? null : () => _pickAndAttachDoc(currentEntry['id'].toString(), slot.key, slot.value),
                    child: Text(
                      isUploading ? 'UPLOADING…' : (attached == null ? 'ATTACH' : 'REPLACE'),
                      style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.bold, color: _LT.gold),
                    ),
                  ),
                ],
              ),
            );
          }),
        ],
      ],
    );
  }
}

class _ArenaCard extends StatelessWidget {
  final Map<String, dynamic> item;
  final VoidCallback onTap;

  const _ArenaCard({required this.item, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final int rank = (item['rank'] as num?)?.toInt() ?? 0;
    final String name = (item['company_name'] ?? 'Startup').toString();
    final String sector = (item['sector'] ?? 'Tech').toString();
    final double score = (item['league_score'] as num?)?.toDouble() ?? 0;
    final double delta = (item['momentum_delta_pct'] as num?)?.toDouble() ?? 0;
    final int backed = (item['total_credits_backed'] as num?)?.toInt() ?? 0;
    final int goal = math.max(1, (item['support_goal_credits'] as num?)?.toInt() ?? 1000);
    final double pct = (backed / goal).clamp(0.0, 1.0);
    final int backers = (item['backer_count'] as num?)?.toInt() ?? 0;
    final sparkRaw = (item['momentum_spark'] as List?) ?? const [];
    final spark = sparkRaw.map((e) => (e as num).toDouble()).toList();
    final String pledge = (item['surety_pledge'] ?? '').toString();

    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: _LT.card,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: _LT.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: _LT.surface, borderRadius: BorderRadius.circular(6)),
                  child: Text('#$rank', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name, style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: AppTheme.textPrimary), maxLines: 1, overflow: TextOverflow.ellipsis),
                      Text(sector, style: TextStyle(fontSize: 11, color: _LT.textMuted)),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      '${delta >= 0 ? '+' : ''}${delta.toStringAsFixed(1)}%',
                      style: GoogleFonts.jetBrainsMono(fontSize: 12, fontWeight: FontWeight.bold, color: delta >= 0 ? _LT.up : _LT.down),
                    ),
                    Text('Score ${score.toStringAsFixed(1)}', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _LT.textDim)),
                  ],
                ),
              ],
            ),
            if (pledge.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(pledge, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: _LT.textMuted)),
            ],
            const SizedBox(height: 10),
            if (spark.length >= 2)
              SizedBox(
                height: 28,
                width: double.infinity,
                child: CustomPaint(painter: _SparklinePainter(spark, delta >= 0 ? _LT.up : _LT.down)),
              ),
            const SizedBox(height: 10),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('$backed / $goal CR backed', style: GoogleFonts.jetBrainsMono(fontSize: 11, color: AppTheme.textPrimary)),
                Text('$backers backers', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _LT.textMuted)),
              ],
            ),
            const SizedBox(height: 6),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: pct,
                minHeight: 5,
                backgroundColor: _LT.surface,
                valueColor: const AlwaysStoppedAnimation<Color>(_LT.up),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _LeagueDetailView extends ConsumerStatefulWidget {
  final String entryId;
  final int walletBalance;

  const _LeagueDetailView({required this.entryId, required this.walletBalance});

  @override
  ConsumerState<_LeagueDetailView> createState() => _LeagueDetailViewState();
}

class _LeagueDetailViewState extends ConsumerState<_LeagueDetailView> {
  String _window = '7D';

  Future<void> _showBackDialog(Map<String, dynamic> profile) async {
    final ctrl = TextEditingController(text: '25');
    final int maxAllowed = (profile['max_credits_per_startup'] as num?)?.toInt() ?? 250;
    final int alreadyBacked = (profile['user_backed_credits'] as num?)?.toInt() ?? 0;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _LT.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) {
        bool busy = false;
        return StatefulBuilder(
          builder: (ctx, setModalState) => Padding(
            padding: EdgeInsets.only(left: 20, right: 20, top: 20, bottom: MediaQuery.of(ctx).viewInsets.bottom + 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Allocate Support Credits', style: GoogleFonts.outfit(fontSize: 17, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                const SizedBox(height: 4),
                Text(
                  '${profile['company_name']} · Wallet: ${widget.walletBalance} CR · Backed: $alreadyBacked / $maxAllowed CR cap',
                  style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _LT.textMuted),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: ctrl,
                  keyboardType: TextInputType.number,
                  style: GoogleFonts.jetBrainsMono(fontSize: 16, color: AppTheme.textPrimary, fontWeight: FontWeight.bold),
                  decoration: InputDecoration(labelText: 'Credits to Allocate', labelStyle: TextStyle(color: _LT.textMuted)),
                ),
                const SizedBox(height: 14),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: _LT.up, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 14)),
                  onPressed: busy
                      ? null
                      : () async {
                          final amt = int.tryParse(ctrl.text.trim()) ?? 0;
                          if (amt <= 0) return;
                          setModalState(() => busy = true);
                          final ok = await ref.read(leagueActionProvider.notifier).backStartup(entryId: widget.entryId, credits: amt);
                          if (!ctx.mounted) return;
                          setModalState(() => busy = false);
                          Navigator.pop(ctx);
                          if (!mounted) return;
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(ok ? 'Allocated $amt CR to ${profile['company_name']}!' : (ref.read(leagueActionProvider.notifier).lastError ?? 'Backing failed.')),
                              backgroundColor: ok ? _LT.up : _LT.down,
                            ),
                          );
                        },
                  child: Text(busy ? 'ALLOCATING…' : 'CONFIRM CREDIT BACKING', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final profileAsync = ref.watch(leagueProfileProvider('${widget.entryId}|$_window'));

    return Scaffold(
      backgroundColor: _LT.bg,
      appBar: AppBar(
        backgroundColor: _LT.bg,
        elevation: 0,
        title: Text('Arena Dossier', style: GoogleFonts.outfit(fontSize: 17, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
      ),
      body: profileAsync.when(
        loading: () => Center(child: CircularProgressIndicator(color: _LT.gold)),
        error: (e, _) => Center(child: Text(e.toString(), style: const TextStyle(color: _LT.down))),
        data: (profile) {
          final history = ((profile['momentum_history'] as List?) ?? const [])
              .map((p) => ((p as Map)['momentum'] as num?)?.toDouble() ?? 0.0)
              .toList();
          final double delta = (profile['momentum_delta_pct'] as num?)?.toDouble() ?? 0;
          final bool isOwn = profile['is_own_company'] == true;
          final bool interested = profile['user_interested'] == true;
          final deliverables = (profile['surety_deliverables'] as List?) ?? const [];

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(profile['company_name']?.toString() ?? '', style: GoogleFonts.outfit(fontSize: 22, fontWeight: FontWeight.w900, color: AppTheme.textPrimary)),
                        Text('${profile['sector'] ?? ''} · Founder: ${profile['founder_name'] ?? ''}', style: TextStyle(color: _LT.textMuted, fontSize: 12)),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: Icon(interested ? Icons.favorite : Icons.favorite_border, color: interested ? _LT.up : _LT.textMuted),
                    onPressed: () async {
                      await ref.read(leagueActionProvider.notifier).toggleInterest(widget.entryId);
                    },
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(color: _LT.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: _LT.border)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'Momentum ${profile['momentum_index'] ?? 0} (${delta >= 0 ? '+' : ''}${delta.toStringAsFixed(1)}%)',
                          style: GoogleFonts.jetBrainsMono(fontSize: 12, fontWeight: FontWeight.bold, color: delta >= 0 ? _LT.up : _LT.down),
                        ),
                        Row(
                          children: ['24H', '7D', '30D', 'SEASON'].map((w) {
                            final active = _window == w;
                            return GestureDetector(
                              onTap: () => setState(() => _window = w),
                              child: Container(
                                margin: const EdgeInsets.only(left: 4),
                                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                                decoration: BoxDecoration(
                                  color: active ? _LT.gold : _LT.surface,
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(w, style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.bold, color: active ? Colors.white : _LT.textMuted)),
                              ),
                            );
                          }).toList(),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      height: 110,
                      width: double.infinity,
                      child: history.length >= 2
                          ? CustomPaint(painter: _SparklinePainter(history, delta >= 0 ? _LT.up : _LT.down))
                          : Center(child: Text('Collecting momentum points…', style: TextStyle(color: _LT.textDim, fontSize: 11))),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(color: _LT.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: _LT.border)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('SUPPORT SEEK & SURETY PLEDGE', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.bold, color: _LT.textDim)),
                    const SizedBox(height: 6),
                    Text((profile['support_seek_summary'] ?? profile['profile_summary'] ?? '').toString(), style: TextStyle(color: AppTheme.textPrimary, fontSize: 13, height: 1.4)),
                    if ((profile['surety_pledge'] ?? '').toString().isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Text(profile['surety_pledge'].toString(), style: const TextStyle(color: _LT.up, fontSize: 12)),
                    ],
                    if (deliverables.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      ...deliverables.map((d) {
                        final title = (d as Map)['title']?.toString() ?? '';
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 4),
                          child: Text('• $title', style: TextStyle(color: _LT.textMuted, fontSize: 12)),
                        );
                      }),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 18),
              if (!isOwn)
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _LT.gold,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 15),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  onPressed: () => _showBackDialog(profile),
                  child: Text('ALLOCATE SUPPORT CREDITS', style: GoogleFonts.jetBrainsMono(fontSize: 12, fontWeight: FontWeight.bold)),
                ),
            ],
          );
        },
      ),
    );
  }
}

class _SparklinePainter extends CustomPainter {
  final List<double> values;
  final Color color;

  _SparklinePainter(this.values, this.color);

  @override
  void paint(Canvas canvas, Size size) {
    if (values.length < 2) return;
    final minVal = values.reduce(math.min);
    final maxVal = values.reduce(math.max);
    final span = (maxVal - minVal).abs() < 0.001 ? 1.0 : (maxVal - minVal);

    final paint = Paint()
      ..color = color
      ..strokeWidth = 2.0
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;

    final path = Path();
    for (int i = 0; i < values.length; i++) {
      final x = (i / (values.length - 1)) * size.width;
      final normY = (values[i] - minVal) / span;
      final y = size.height - (normY * (size.height - 6) + 3);
      if (i == 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant _SparklinePainter oldDelegate) =>
      oldDelegate.values != values || oldDelegate.color != color;
}

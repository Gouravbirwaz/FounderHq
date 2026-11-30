import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/campaign_provider.dart';
import '../../core/providers/company_provider.dart';
import '../../core/providers/fundraise_provider.dart';
import '../company/company_view.dart';
import '../fundraise/fundraise_live_session_view.dart';
import '../fundraise/fundraise_session_detail_view.dart';
import '../vault/campaign_detail_view.dart';

class _FT {
  static const Color bg = Color(0xFF000000);
  static const Color card = Color(0xFF0C0C0E);
  static const Color surface = Color(0xFF121216);
  static const Color border = Color(0xFF1E1E24);
  static const Color gold = Color(0xFFFFFFFF);
  static const Color goldSoft = Color(0x18FFFFFF);
  static const Color up = Color(0xFF10B981);
  static const Color warn = Color(0xFFA1A1AA);
  static const Color down = Color(0xFFEF4444);
  static const Color text = Color(0xFFFFFFFF);
  static const Color textMuted = Color(0xFFA1A1AA);
  static const Color textDim = Color(0xFF71717A);
}

String _formatInrCompact(dynamic raw) {
  final val = (raw is num) ? raw.toDouble() : double.tryParse(raw?.toString() ?? '') ?? 0.0;
  if (val >= 10000000) return '₹${(val / 10000000).toStringAsFixed(2)} Cr';
  if (val >= 100000) return '₹${(val / 100000).toStringAsFixed(2)} L';
  return '₹${val.toStringAsFixed(0)}';
}

class IdeationView extends ConsumerStatefulWidget {
  const IdeationView({Key? key}) : super(key: key);

  @override
  ConsumerState<IdeationView> createState() => _IdeationViewState();
}

class _IdeationViewState extends ConsumerState<IdeationView> {
  int _modeIndex = 0; // 0: Raise Rounds, 1: Live Pitches
  String _searchQuery = '';
  String _instrumentFilter = 'all';

  Future<void> _refreshAll() async {
    ref.invalidate(fundingStatsProvider);
    ref.invalidate(campaignsListProvider);
    ref.invalidate(fundraiseSessionsProvider);
    ref.invalidate(myCompaniesProvider);
  }

  void _openBookPitchSheet() {
    final companiesData = ref.read(myCompaniesProvider).maybeWhen(
          data: (d) => d,
          orElse: () => null,
        );
    final List companies = (companiesData?['companies'] as List<dynamic>?) ?? [];
    final Map<String, dynamic>? activeCo = companies.isEmpty
        ? null
        : Map<String, dynamic>.from(
            (companiesData?['active_company'] as Map?) ?? (companies.first as Map),
          );

    if (activeCo == null) {
      showModalBottomSheet(
        context: context,
        backgroundColor: Colors.transparent,
        builder: (ctx) => Container(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
          decoration: const BoxDecoration(
            color: _FT.card,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
            border: Border(top: BorderSide(color: _FT.border)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Primary Company Required', style: GoogleFonts.outfit(fontSize: 19, fontWeight: FontWeight.bold, color: _FT.text)),
              const SizedBox(height: 8),
              Text(
                'Register your canonical legal entity and primary signatory once in My Company before booking a Live Pitch Session.',
                style: GoogleFonts.inter(fontSize: 13, color: _FT.textMuted, height: 1.45),
              ),
              const SizedBox(height: 18),
              ElevatedButton(
                onPressed: () {
                  Navigator.pop(ctx);
                  Navigator.push(context, MaterialPageRoute(builder: (_) => const MyCompanyView()));
                },
                style: ElevatedButton.styleFrom(backgroundColor: _FT.gold, foregroundColor: Colors.black),
                child: Text('OPEN MY COMPANY REGISTRY', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
              ),
            ],
          ),
        ),
      );
      return;
    }

    final problemCtrl = TextEditingController();
    final solutionCtrl = TextEditingController();
    final marketCtrl = TextEditingController();
    final revCtrl = TextEditingController();
    final softCtrl = TextEditingController(text: '2500000');
    final hardCtrl = TextEditingController(text: '5000000');
    final capCtrl = TextEditingController(text: '40000000');
    final eqCtrl = TextEditingController(text: '10');
    String roundType = 'safe';
    int durationMins = 60;
    File? deckFile;
    bool submitting = false;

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
              color: _FT.card,
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              border: Border(top: BorderSide(color: _FT.border, width: 1.5)),
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Book Live Pitch Session', style: GoogleFonts.outfit(fontSize: 19, fontWeight: FontWeight.bold, color: _FT.text)),
                  const SizedBox(height: 4),
                  Text(
                    'Company: ${activeCo['company_name']} (${activeCo['cin_or_ein']})',
                    style: GoogleFonts.jetBrainsMono(fontSize: 10.5, color: _FT.up),
                  ),
                  const SizedBox(height: 14),
                  _modalField('Problem Statement *', problemCtrl, maxLines: 2),
                  const SizedBox(height: 10),
                  _modalField('Solution & Moat *', solutionCtrl, maxLines: 2),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(child: _modalField('Target Market *', marketCtrl)),
                      const SizedBox(width: 10),
                      Expanded(child: _modalField('Revenue Model *', revCtrl)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    value: roundType,
                    dropdownColor: _FT.surface,
                    style: GoogleFonts.inter(color: _FT.text, fontSize: 13),
                    decoration: InputDecoration(
                      labelText: 'Round Type',
                      labelStyle: GoogleFonts.inter(color: _FT.textMuted, fontSize: 11.5),
                      filled: true,
                      fillColor: _FT.surface,
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: _FT.border)),
                    ),
                    items: const [
                      DropdownMenuItem(value: 'safe', child: Text('SAFE')),
                      DropdownMenuItem(value: 'equity', child: Text('Priced Equity')),
                      DropdownMenuItem(value: 'revenue_share', child: Text('Revenue Share')),
                    ],
                    onChanged: (v) {
                      if (v != null) setModalState(() => roundType = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(child: _modalField('Soft Cap (₹) *', softCtrl, numeric: true)),
                      const SizedBox(width: 10),
                      Expanded(child: _modalField('Hard Cap (₹) *', hardCtrl, numeric: true)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (roundType == 'safe')
                    _modalField('Valuation Cap (₹)', capCtrl, numeric: true)
                  else
                    _modalField(roundType == 'equity' ? 'Equity Offered (%)' : 'Rev Share (%)', eqCtrl, numeric: true),
                  const SizedBox(height: 10),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Slot Duration: $durationMins mins', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, color: _FT.textMuted)),
                      Expanded(
                        child: Slider(
                          value: durationMins.toDouble(),
                          min: 30,
                          max: 240,
                          divisions: 7,
                          activeColor: _FT.gold,
                          onChanged: (v) => setModalState(() => durationMins = v.round()),
                        ),
                      ),
                    ],
                  ),
                  OutlinedButton.icon(
                    onPressed: () async {
                      final res = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['pdf', 'pptx', 'ppt']);
                      if (res != null && res.files.single.path != null) {
                        setModalState(() => deckFile = File(res.files.single.path!));
                      }
                    },
                    style: OutlinedButton.styleFrom(side: BorderSide(color: deckFile != null ? _FT.up : _FT.border)),
                    icon: Icon(deckFile != null ? Icons.check_circle : Icons.upload_file, color: deckFile != null ? _FT.up : _FT.gold, size: 16),
                    label: Text(
                      deckFile != null ? 'Deck: ${deckFile!.path.split(Platform.pathSeparator).last}' : 'Select Pitch Deck PDF (Secure Vault)',
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.inter(fontSize: 12, color: deckFile != null ? _FT.up : _FT.text),
                    ),
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    height: 46,
                    child: ElevatedButton(
                      onPressed: submitting
                          ? null
                          : () async {
                              if (problemCtrl.text.trim().isEmpty ||
                                  solutionCtrl.text.trim().isEmpty ||
                                  marketCtrl.text.trim().isEmpty ||
                                  revCtrl.text.trim().isEmpty ||
                                  deckFile == null) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Complete pitch thesis fields and select your Pitch Deck PDF.')),
                                );
                                return;
                              }
                              final soft = double.tryParse(softCtrl.text.trim()) ?? 0;
                              final hard = double.tryParse(hardCtrl.text.trim()) ?? 0;
                              if (soft <= 0 || hard < soft) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Ensure 0 < Soft Cap <= Hard Cap.')),
                                );
                                return;
                              }
                              setModalState(() => submitting = true);
                              final ok = await ref.read(fundraiseActionProvider.notifier).submitBookPitch(
                                    companyId: activeCo['id'].toString(),
                                    problemStatement: problemCtrl.text.trim(),
                                    solutionDescription: solutionCtrl.text.trim(),
                                    targetMarket: marketCtrl.text.trim(),
                                    revenueModel: revCtrl.text.trim(),
                                    pitchDeckFile: deckFile!,
                                    softCap: soft,
                                    hardCap: hard,
                                    roundType: roundType,
                                    safeValuationCap: roundType == 'safe' ? (double.tryParse(capCtrl.text.trim()) ?? 40000000) : null,
                                    equityOffered: roundType == 'equity' ? (double.tryParse(eqCtrl.text.trim()) ?? 10) : null,
                                    revenueSharePercentage: roundType == 'revenue_share' ? (double.tryParse(eqCtrl.text.trim()) ?? 5) : null,
                                    requestedDuration: durationMins,
                                  );
                              if (!mounted) return;
                              setModalState(() => submitting = false);
                              if (ctx.mounted) Navigator.pop(ctx);
                              if (ok) {
                                setState(() => _modeIndex = 1);
                                _refreshAll();
                              }
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text(ok ? 'Live Pitch Slot request submitted!' : 'Pitch booking failed (Pro/Scale plan required).'),
                                  backgroundColor: ok ? _FT.up : _FT.down,
                                ),
                              );
                            },
                      style: ElevatedButton.styleFrom(backgroundColor: _FT.gold, foregroundColor: Colors.black),
                      child: submitting
                          ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.black, strokeWidth: 2))
                          : Text('SUBMIT PITCH SLOT', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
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

  Widget _modalField(String label, TextEditingController ctrl, {int maxLines = 1, bool numeric = false}) {
    return TextField(
      controller: ctrl,
      maxLines: maxLines,
      keyboardType: numeric ? TextInputType.number : TextInputType.text,
      style: GoogleFonts.inter(color: _FT.text, fontSize: 13),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: GoogleFonts.inter(color: _FT.textMuted, fontSize: 11.5),
        filled: true,
        fillColor: _FT.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: _FT.border)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: _FT.gold)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isMobile = MediaQuery.of(context).size.width < 800;
    final role = (ref.watch(authProvider).user?['role'] ?? 'founder').toString().toLowerCase();
    final canBookPitch = role == 'founder' || role == 'admin';
    final statsAsync = ref.watch(fundingStatsProvider);
    final campaignsAsync = ref.watch(campaignsListProvider);
    final sessionsAsync = ref.watch(fundraiseSessionsProvider);

    return Scaffold(
      backgroundColor: _FT.bg,
      appBar: AppBar(
        backgroundColor: _FT.bg,
        elevation: 0,
        automaticallyImplyLeading: false,
        leadingWidth: isMobile ? 56 : 0,
        leading: isMobile ? const SizedBox.shrink() : null,
        titleSpacing: isMobile ? 4 : 20,
        title: Text(
          'Funding',
          style: GoogleFonts.outfit(
            color: _FT.text,
            fontSize: 21,
            fontWeight: FontWeight.w700,
          ),
        ),
        actions: [
          if (canBookPitch)
            IconButton(
              onPressed: _openBookPitchSheet,
              icon: const Icon(Icons.add_circle_outline, color: _FT.gold, size: 21),
              tooltip: 'Book Live Pitch Session',
            ),
          IconButton(
            onPressed: _refreshAll,
            icon: const Icon(Icons.refresh, color: _FT.textMuted, size: 20),
            tooltip: 'Refresh',
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _refreshAll,
        color: _FT.gold,
        backgroundColor: _FT.card,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
          slivers: [
            // KPI Strip (Horizontal scroll so it never crowds small screens)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 14),
                child: statsAsync.when(
                  data: (stats) => SizedBox(
                    height: 74,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      children: [
                        _KpiTile(
                          label: 'SETTLED CAPITAL',
                          value: _formatInrCompact(stats['capital_raised']),
                          valueColor: _FT.up,
                        ),
                        const SizedBox(width: 10),
                        _KpiTile(
                          label: 'HELD IN ESCROW',
                          value: _formatInrCompact(stats['escrow_balance']),
                          valueColor: _FT.gold,
                        ),
                        const SizedBox(width: 10),
                        _KpiTile(
                          label: 'ACTIVE ROUNDS',
                          value: '${stats['active_rounds_count'] ?? 0}',
                          valueColor: _FT.text,
                        ),
                        const SizedBox(width: 10),
                        _KpiTile(
                          label: 'INVESTORS',
                          value: '${stats['unique_investors'] ?? 0}',
                          valueColor: _FT.text,
                        ),
                      ],
                    ),
                  ),
                  loading: () => const SizedBox(height: 74),
                  error: (_, __) => const SizedBox.shrink(),
                ),
              ),
            ),

            // Mode Segmented Switcher
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Container(
                  padding: const EdgeInsets.all(4),
                  decoration: BoxDecoration(
                    color: _FT.card,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: _FT.border),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: _SegmentButton(
                          label: 'Raise Rounds',
                          selected: _modeIndex == 0,
                          onTap: () => setState(() => _modeIndex = 0),
                        ),
                      ),
                      Expanded(
                        child: _SegmentButton(
                          label: 'Live Pitches',
                          selected: _modeIndex == 1,
                          onTap: () => setState(() => _modeIndex = 1),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),

            // Compact Search & Instrument Chips
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 12),
                child: Column(
                  children: [
                    TextField(
                      onChanged: (v) => setState(() => _searchQuery = v.trim().toLowerCase()),
                      style: GoogleFonts.inter(color: _FT.text, fontSize: 13),
                      decoration: InputDecoration(
                        hintText: 'Search ventures, sectors, rounds...',
                        hintStyle: GoogleFonts.inter(color: _FT.textDim, fontSize: 13),
                        prefixIcon: const Icon(Icons.search, color: _FT.textDim, size: 18),
                        filled: true,
                        fillColor: _FT.card,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: const BorderSide(color: _FT.border),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: const BorderSide(color: _FT.gold),
                        ),
                      ),
                    ),
                    if (_modeIndex == 0) ...[
                      const SizedBox(height: 10),
                      SizedBox(
                        height: 32,
                        child: ListView(
                          scrollDirection: Axis.horizontal,
                          children: [
                            for (final entry in const [
                              ('all', 'ALL'),
                              ('safe', 'SAFE'),
                              ('equity', 'EQUITY'),
                              ('ccd', 'CCD'),
                              ('revenue_share', 'REV SHARE'),
                            ])
                              Padding(
                                padding: const EdgeInsets.only(right: 8),
                                child: ChoiceChip(
                                  label: Text(
                                    entry.$2,
                                    style: GoogleFonts.jetBrainsMono(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w600,
                                      color: _instrumentFilter == entry.$1 ? Colors.black : _FT.textMuted,
                                    ),
                                  ),
                                  selected: _instrumentFilter == entry.$1,
                                  selectedColor: _FT.gold,
                                  backgroundColor: _FT.card,
                                  side: const BorderSide(color: _FT.border),
                                  onSelected: (_) => setState(() => _instrumentFilter = entry.$1),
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

            // Feed List
            if (_modeIndex == 0)
              campaignsAsync.when(
                loading: () => const SliverFillRemaining(
                  child: Center(child: CircularProgressIndicator(color: _FT.gold)),
                ),
                error: (_, __) => SliverFillRemaining(
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        'Unable to load raise rounds.\nPull down to retry.',
                        textAlign: TextAlign.center,
                        style: GoogleFonts.inter(color: _FT.textMuted, fontSize: 13),
                      ),
                    ),
                  ),
                ),
                data: (list) {
                  final filtered = list.where((raw) {
                    final c = raw as Map<String, dynamic>;
                    final title = (c['title'] ?? '').toString().toLowerCase();
                    final company = (c['company_name'] ?? '').toString().toLowerCase();
                    final sector = (c['sector'] ?? '').toString().toLowerCase();
                    final inst = (c['instrument_type'] ?? 'safe').toString().toLowerCase();
                    final matchQuery = _searchQuery.isEmpty ||
                        title.contains(_searchQuery) ||
                        company.contains(_searchQuery) ||
                        sector.contains(_searchQuery);
                    final matchInst = _instrumentFilter == 'all' || inst == _instrumentFilter;
                    return matchQuery && matchInst;
                  }).toList();

                  if (filtered.isEmpty) {
                    return SliverFillRemaining(
                      hasScrollBody: false,
                      child: Center(
                        child: Padding(
                          padding: const EdgeInsets.all(32),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.account_balance_outlined, color: _FT.textDim, size: 32),
                              const SizedBox(height: 12),
                              Text(
                                'No active raise rounds',
                                style: GoogleFonts.outfit(color: _FT.text, fontSize: 16, fontWeight: FontWeight.w600),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  }

                  return SliverPadding(
                    padding: const EdgeInsets.fromLTRB(20, 4, 20, 32),
                    sliver: SliverList(
                      delegate: SliverChildBuilderDelegate(
                        (context, idx) {
                          final c = Map<String, dynamic>.from(filtered[idx] as Map);
                          return _RaiseRoundCard(
                            campaign: c,
                            onTap: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => CampaignDetailView(campaign: c),
                                ),
                              ).then((_) => _refreshAll());
                            },
                          );
                        },
                        childCount: filtered.length,
                      ),
                    ),
                  );
                },
              )
            else
              sessionsAsync.when(
                loading: () => const SliverFillRemaining(
                  child: Center(child: CircularProgressIndicator(color: _FT.gold)),
                ),
                error: (err, _) => SliverFillRemaining(
                  child: Center(
                    child: Text('Error loading pitches: $err', style: GoogleFonts.inter(color: _FT.textMuted)),
                  ),
                ),
                data: (sessions) {
                  final filtered = sessions.where((raw) {
                    final s = raw as Map<String, dynamic>;
                    final name = (s['company_name'] ?? '').toString().toLowerCase();
                    final sector = (s['sector'] ?? '').toString().toLowerCase();
                    return _searchQuery.isEmpty || name.contains(_searchQuery) || sector.contains(_searchQuery);
                  }).toList();

                  if (filtered.isEmpty) {
                    return SliverFillRemaining(
                      hasScrollBody: false,
                      child: Center(
                        child: Text(
                          'No scheduled or live pitches',
                          style: GoogleFonts.inter(color: _FT.textMuted, fontSize: 13),
                        ),
                      ),
                    );
                  }

                  return SliverPadding(
                    padding: const EdgeInsets.fromLTRB(20, 4, 20, 32),
                    sliver: SliverList(
                      delegate: SliverChildBuilderDelegate(
                        (context, idx) {
                          final s = Map<String, dynamic>.from(filtered[idx] as Map);
                          final sid = (s['id'] ?? s['_id']).toString();
                          final isLive = s['status'] == 'live';
                          return _PitchSessionCard(
                            session: s,
                            onTap: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => isLive
                                      ? FundraiseLiveSessionView(sessionId: sid)
                                      : FundraiseSessionDetailView(sessionId: sid),
                                ),
                              );
                            },
                          );
                        },
                        childCount: filtered.length,
                      ),
                    ),
                  );
                },
              ),
          ],
        ),
      ),
    );
  }
}

class _KpiTile extends StatelessWidget {
  final String label;
  final String value;
  final Color valueColor;

  const _KpiTile({required this.label, required this.value, required this.valueColor});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 136,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: _FT.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _FT.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: GoogleFonts.jetBrainsMono(
              fontSize: 8.5,
              color: _FT.textDim,
              letterSpacing: 0.8,
              fontWeight: FontWeight.w600,
            ),
          ),
          Text(
            value,
            style: GoogleFonts.jetBrainsMono(
              fontSize: 16,
              color: valueColor,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

class _SegmentButton extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _SegmentButton({required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(
          color: selected ? _FT.gold : Colors.transparent,
          borderRadius: BorderRadius.circular(9),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: GoogleFonts.jetBrainsMono(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            color: selected ? Colors.black : _FT.textMuted,
          ),
        ),
      ),
    );
  }
}

class _RaiseRoundCard extends StatelessWidget {
  final Map<String, dynamic> campaign;
  final VoidCallback onTap;

  const _RaiseRoundCard({required this.campaign, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final status = (campaign['status'] ?? 'pending_approval').toString().toLowerCase();
    final instrument = (campaign['instrument_type'] ?? 'safe').toString().toUpperCase();
    final sector = (campaign['sector'] ?? 'Technology').toString();
    final kyb = campaign['kyb_verified'] == true;

    final double raised = (campaign['amount_raised'] ?? 0).toDouble();
    final double goal = (campaign['funding_goal'] ?? 1).toDouble();
    final double pct = goal > 0 ? (raised / goal).clamp(0.0, 1.0) : 0.0;

    final allocSummary = campaign['allocation_summary'] as Map<String, dynamic>?;
    final int investorCount = (allocSummary?['investor_count'] ?? 0) as int;

    final Color statusColor = status == 'active' || status == 'completed'
        ? _FT.up
        : status == 'pending_approval'
            ? _FT.warn
            : status == 'frozen' || status == 'rejected' || status == 'rolled_back'
                ? _FT.down
                : _FT.gold;

    final int secRem = (campaign['seconds_remaining'] as num?)?.toInt() ?? 0;
    final String timeLabel = status == 'pending_approval'
        ? 'Pending Admin'
        : status == 'completed'
            ? 'Closed · Success'
            : status == 'rolled_back'
                ? 'Closed · Refunded'
                : (campaign['is_expired'] == true || secRem <= 0)
                    ? 'Window Closed'
                    : '${secRem ~/ 86400}d ${(secRem % 86400) ~/ 3600}h left';

    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: _FT.card,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: _FT.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                _TagPill(label: status.replaceAll('_', ' ').toUpperCase(), color: statusColor),
                const SizedBox(width: 6),
                _TagPill(label: instrument, color: _FT.gold, bg: _FT.goldSoft),
                if (kyb) ...[
                  const SizedBox(width: 6),
                  const _TagPill(label: 'KYB', color: _FT.up),
                ],
                const Spacer(),
                Flexible(
                  child: Text(
                    '$sector · $timeLabel',
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.jetBrainsMono(fontSize: 9, color: _FT.textDim),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              (campaign['company_name'] ?? campaign['owner_name'] ?? 'Venture').toString().toUpperCase(),
              style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _FT.gold, letterSpacing: 0.6),
            ),
            const SizedBox(height: 3),
            Text(
              campaign['title']?.toString() ?? 'Fundraising Round',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: GoogleFonts.outfit(fontSize: 17, fontWeight: FontWeight.w700, color: _FT.text),
            ),
            const SizedBox(height: 6),
            Text(
              campaign['description']?.toString() ?? '',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: GoogleFonts.inter(fontSize: 12, color: _FT.textMuted, height: 1.4),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(child: _MetricCell('VALUATION CAP', _formatInrCompact(campaign['valuation']))),
                const SizedBox(width: 8),
                Expanded(child: _MetricCell('TARGET RAISE', _formatInrCompact(campaign['funding_goal']), valueColor: _FT.gold)),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(child: _MetricCell('MIN TICKET', _formatInrCompact(campaign['min_investment']))),
                const SizedBox(width: 8),
                Expanded(child: _MetricCell('EQUITY', '${campaign['equity_offered'] ?? 0}%')),
              ],
            ),
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    'ESCROW ${_formatInrCompact(raised)} (${(pct * 100).toStringAsFixed(0)}%)',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: _FT.up, fontWeight: FontWeight.w600),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  '$investorCount investors',
                  style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: _FT.textDim),
                ),
              ],
            ),
            const SizedBox(height: 6),
            ClipRRect(
              borderRadius: BorderRadius.circular(3),
              child: LinearProgressIndicator(
                value: pct,
                minHeight: 5,
                color: _FT.up,
                backgroundColor: _FT.surface,
              ),
            ),
            const SizedBox(height: 14),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 10),
              decoration: BoxDecoration(
                color: _FT.surface,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: _FT.border),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.lock_outline, size: 13, color: _FT.gold),
                  const SizedBox(width: 6),
                  Text(
                    'INSPECT TERMS & DEAL ROOM',
                    style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: _FT.gold),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PitchSessionCard extends StatelessWidget {
  final Map<String, dynamic> session;
  final VoidCallback onTap;

  const _PitchSessionCard({required this.session, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final isLive = session['status'] == 'live';
    final double pledged = (session['total_pledged'] ?? 0).toDouble();
    final double hardCap = (session['funding_goal_hard_cap'] ?? 1).toDouble();
    final double pct = hardCap > 0 ? (pledged / hardCap).clamp(0.0, 1.0) : 0.0;

    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: _FT.card,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: isLive ? _FT.down.withOpacity(0.5) : _FT.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                _TagPill(
                  label: isLive ? 'LIVE NOW' : (session['status'] ?? 'scheduled').toString().toUpperCase(),
                  color: isLive ? _FT.down : _FT.gold,
                ),
                const Spacer(),
                Text(
                  (session['sector'] ?? '').toString().toUpperCase(),
                  style: GoogleFonts.jetBrainsMono(fontSize: 9, color: _FT.textDim),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              session['company_name']?.toString() ?? 'Venture Pitch',
              style: GoogleFonts.outfit(fontSize: 17, fontWeight: FontWeight.w700, color: _FT.text),
            ),
            const SizedBox(height: 6),
            Text(
              session['company_description']?.toString() ?? '',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: GoogleFonts.inter(fontSize: 12, color: _FT.textMuted, height: 1.4),
            ),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    'PLEDGED ${_formatInrCompact(pledged)}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _FT.up, fontWeight: FontWeight.w600),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  'CAP ${_formatInrCompact(hardCap)}',
                  style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _FT.textDim),
                ),
              ],
            ),
            const SizedBox(height: 6),
            ClipRRect(
              borderRadius: BorderRadius.circular(3),
              child: LinearProgressIndicator(
                value: pct,
                minHeight: 5,
                color: _FT.gold,
                backgroundColor: _FT.surface,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TagPill extends StatelessWidget {
  final String label;
  final Color color;
  final Color? bg;

  const _TagPill({required this.label, required this.color, this.bg});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: bg ?? color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withOpacity(0.35)),
      ),
      child: Text(
        label,
        style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: color),
      ),
    );
  }
}

class _MetricCell extends StatelessWidget {
  final String label;
  final String value;
  final Color? valueColor;

  const _MetricCell(this.label, this.value, {this.valueColor});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: _FT.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: _FT.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: GoogleFonts.jetBrainsMono(fontSize: 8, color: _FT.textDim)),
          const SizedBox(height: 2),
          Text(
            value,
            style: GoogleFonts.jetBrainsMono(
              fontSize: 12.5,
              fontWeight: FontWeight.w700,
              color: valueColor ?? _FT.text,
            ),
          ),
        ],
      ),
    );
  }
}

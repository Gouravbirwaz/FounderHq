import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/api_client.dart';
import '../../core/theme/app_theme.dart';

class RndStudioView extends ConsumerStatefulWidget {
  const RndStudioView({Key? key}) : super(key: key);

  @override
  ConsumerState<RndStudioView> createState() => _RndStudioViewState();
}

class _RndStudioViewState extends ConsumerState<RndStudioView> with SingleTickerProviderStateMixin {
  late TabController _tabCtrl;
  final _sectorCtrl = TextEditingController();
  final _titleCtrl = TextEditingController();
  final _audienceCtrl = TextEditingController();
  final _hypothesisCtrl = TextEditingController();

  List<dynamic> _templates = [];
  List<dynamic> _dossiers = [];
  Map<String, dynamic>? _activeDossier;
  bool _analyzing = false;
  bool _loadingDossiers = true;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
    _loadInitial();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _sectorCtrl.dispose();
    _titleCtrl.dispose();
    _audienceCtrl.dispose();
    _hypothesisCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadInitial() async {
    setState(() => _loadingDossiers = true);
    try {
      final client = ref.read(apiClientProvider);
      final results = await Future.wait([
        client.dio.get('/api/v1/rnd/templates'),
        client.dio.get('/api/v1/rnd/dossiers'),
      ]);
      if (mounted) {
        setState(() {
          _templates = results[0].data as List<dynamic>;
          _dossiers = results[1].data as List<dynamic>;
        });
      }
    } catch (_) {}
    if (mounted) setState(() => _loadingDossiers = false);
  }

  Future<void> _runAnalysis() async {
    if (_sectorCtrl.text.trim().isEmpty || _titleCtrl.text.trim().isEmpty || _hypothesisCtrl.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sector, title, and hypothesis are required.')),
      );
      return;
    }
    setState(() => _analyzing = true);
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/rnd/analyze', data: {
        'sector': _sectorCtrl.text.trim(),
        'title': _titleCtrl.text.trim(),
        'target_audience': _audienceCtrl.text.trim().isEmpty ? 'Early-stage enterprises' : _audienceCtrl.text.trim(),
        'hypothesis': _hypothesisCtrl.text.trim(),
        'incumbents': const ['Legacy Incumbents'],
      });
      if (mounted) {
        setState(() {
          _activeDossier = Map<String, dynamic>.from(resp.data as Map);
        });
        _loadInitial();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Analysis failed: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _analyzing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: AppTheme.darkBg,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('R&D INTELLIGENCE', style: GoogleFonts.jetBrainsMono(fontSize: 9, color: AppTheme.emerald, letterSpacing: 1.4)),
            Text('Research Studio', style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
          ],
        ),
        bottom: TabBar(
          controller: _tabCtrl,
          labelColor: AppTheme.gold,
          unselectedLabelColor: AppTheme.textTertiary,
          indicatorColor: AppTheme.gold,
          labelStyle: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700),
          tabs: const [
            Tab(text: 'ANALYZE THESIS'),
            Tab(text: 'SAVED DOSSIERS'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabCtrl,
        children: [
          _buildAnalyzeTab(),
          _buildDossiersTab(),
        ],
      ),
    );
  }

  Widget _buildAnalyzeTab() {
    if (_activeDossier != null) {
      return _DossierReportView(
        dossier: _activeDossier!,
        onBack: () => setState(() => _activeDossier = null),
      );
    }
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        if (_templates.isNotEmpty) ...[
          Text('SECTOR BLUEPRINTS', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.gold, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          SizedBox(
            height: 36,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: _templates.map((raw) {
                final t = raw as Map<String, dynamic>;
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ActionChip(
                    backgroundColor: AppTheme.darkCard,
                    side: const BorderSide(color: AppTheme.darkBorder),
                    label: Text(t['sector']?.toString() ?? 'Blueprint', style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textPrimary)),
                    onPressed: () => setState(() {
                      _sectorCtrl.text = t['sector']?.toString() ?? '';
                      _titleCtrl.text = t['title']?.toString() ?? '';
                      _audienceCtrl.text = t['target_audience']?.toString() ?? '';
                      _hypothesisCtrl.text = t['hypothesis']?.toString() ?? '';
                    }),
                  ),
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 16),
        ],
        _field(_sectorCtrl, 'Industry Sector'),
        const SizedBox(height: 10),
        _field(_titleCtrl, 'Venture / Thesis Title'),
        const SizedBox(height: 10),
        _field(_audienceCtrl, 'Target Buyer / ICP'),
        const SizedBox(height: 10),
        _field(_hypothesisCtrl, 'Problem & Innovation Hypothesis', maxLines: 4),
        const SizedBox(height: 18),
        SizedBox(
          height: 48,
          child: ElevatedButton(
            onPressed: _analyzing ? null : _runAnalysis,
            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.gold, foregroundColor: Colors.black),
            child: _analyzing
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.black, strokeWidth: 2))
                : Text('GENERATE R&D DOSSIER', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.w700)),
          ),
        ),
      ],
    );
  }

  Widget _buildDossiersTab() {
    if (_loadingDossiers) {
      return const Center(child: CircularProgressIndicator(color: AppTheme.gold));
    }
    if (_dossiers.isEmpty) {
      return Center(child: Text('No saved dossiers yet.', style: GoogleFonts.inter(color: AppTheme.textSecondary)));
    }
    return ListView.builder(
      padding: const EdgeInsets.all(20),
      itemCount: _dossiers.length,
      itemBuilder: (_, idx) {
        final d = Map<String, dynamic>.from(_dossiers[idx] as Map);
        return GestureDetector(
          onTap: () {
            setState(() => _activeDossier = d);
            _tabCtrl.animateTo(0);
          },
          child: Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text((d['sector'] ?? '').toString().toUpperCase(), style: GoogleFonts.jetBrainsMono(fontSize: 8.5, color: AppTheme.gold)),
                      const SizedBox(height: 3),
                      Text(d['title']?.toString() ?? 'Dossier', maxLines: 2, overflow: TextOverflow.ellipsis, style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(color: AppTheme.emerald.withOpacity(0.12), borderRadius: BorderRadius.circular(8)),
                  child: Text('${d['composite_score'] ?? 0}', style: GoogleFonts.jetBrainsMono(fontSize: 14, fontWeight: FontWeight.bold, color: AppTheme.emerald)),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _field(TextEditingController c, String label, {int maxLines = 1}) {
    return TextField(
      controller: c,
      maxLines: maxLines,
      style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
        filled: true,
        fillColor: AppTheme.darkCard,
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: AppTheme.darkBorder)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: AppTheme.gold)),
      ),
    );
  }
}

class _DossierReportView extends StatelessWidget {
  final Map<String, dynamic> dossier;
  final VoidCallback onBack;
  const _DossierReportView({required this.dossier, required this.onBack});

  @override
  Widget build(BuildContext context) {
    final gaps = (dossier['market_gaps'] as List<dynamic>?) ?? [];
    final preMortem = (dossier['pre_mortem'] as List<dynamic>?) ?? [];
    final wedge = (dossier['recommended_wedge'] as Map<String, dynamic>?) ?? {};

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: onBack,
            icon: const Icon(Icons.arrow_back, size: 15, color: AppTheme.gold),
            label: Text('NEW ANALYSIS', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.gold)),
          ),
        ),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(color: AppTheme.darkCard, borderRadius: BorderRadius.circular(16), border: Border.all(color: AppTheme.gold.withOpacity(0.4))),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('${dossier['composite_score'] ?? 0}/100 · ${dossier['attractiveness_tier'] ?? ''}', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.emerald)),
              const SizedBox(height: 6),
              Text(dossier['title']?.toString() ?? '', style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
              const SizedBox(height: 8),
              Text(dossier['executive_thesis']?.toString() ?? '', style: GoogleFonts.inter(fontSize: 12.5, color: AppTheme.textSecondary, height: 1.5)),
            ],
          ),
        ),
        const SizedBox(height: 14),
        if (wedge.isNotEmpty)
          _section('RECOMMENDED 10X WEDGE', wedge['description']?.toString() ?? ''),
        if (gaps.isNotEmpty) ...[
          const SizedBox(height: 12),
          _section('MARKET WHITE-SPACES', gaps.map((g) => '• ${(g as Map)['gap_title']}').join('\n')),
        ],
        if (preMortem.isNotEmpty) ...[
          const SizedBox(height: 12),
          _section('FAILURE PRE-MORTEM', preMortem.map((p) => '• ${(p as Map)['risk']}').join('\n')),
        ],
      ],
    );
  }

  Widget _section(String title, String body) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: AppTheme.darkCard, borderRadius: BorderRadius.circular(14), border: Border.all(color: AppTheme.darkBorder)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: AppTheme.gold)),
          const SizedBox(height: 8),
          Text(body, style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textPrimary, height: 1.5)),
        ],
      ),
    );
  }
}

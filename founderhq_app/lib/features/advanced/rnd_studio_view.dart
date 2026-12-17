import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/api_client.dart';
import '../../core/theme/app_theme.dart';

const Color _kCyan = Color(0xFF06B6D4);
const Color _kPurple = Color(0xFFA855F7);

const List<Map<String, String>> _kResearchPrompts = [
  {
    'label': 'AI Recruitment SaaS (India SMBs)',
    'prompt':
        'I want to launch an AI recruitment SaaS for small businesses in India. Analyze the market, identify competitors, understand pricing models, and suggest a practical market-entry strategy.',
  },
  {
    'label': 'Cross-Border B2B FX Escrow',
    'prompt':
        'Evaluate launching an instant multi-currency B2B escrow and FX settlement platform for Indian SaaS and manufacturing exporters. Estimate TAM/SAM/SOM, incumbent weaknesses, regulatory risks, and a 90-day GTM plan.',
  },
  {
    'label': 'Autonomous Clinical Claims Copilot',
    'prompt':
        'Assess a vertical AI SaaS that automates prior-authorization and claim denial appeals for mid-sized hospital networks. Cover buyer pain points, pricing benchmarks, and customer discovery interview questions.',
  },
];

const Map<String, String> _kAgentDisplayNames = {
  'research_agent': 'Research Collector',
  'market_intelligence_agent': 'Market Intelligence',
  'competitor_intelligence_agent': 'Competitor Intelligence',
  'case_study_agent': 'Case Study Analyst',
  'financial_analyst_agent': 'Financial Analyst',
  'customer_discovery_agent': 'Customer Discovery',
  'strategy_agent': 'Strategy Advisor',
  'validation_agent': 'Evidence Validator',
  'execution_planner_agent': 'Execution Planner',
};

const List<Map<String, String>> _kResultSections = [
  {'key': 'research_agent', 'label': 'Background Research & Facts'},
  {'key': 'market_intelligence_agent', 'label': 'Market Intelligence (TAM/SAM)'},
  {'key': 'competitor_intelligence_agent', 'label': 'Competitor Landscape'},
  {'key': 'case_study_agent', 'label': 'Startup Case Studies'},
  {'key': 'financial_analyst_agent', 'label': 'Financials & Unit Economics'},
  {'key': 'customer_discovery_agent', 'label': 'Customer Discovery'},
  {'key': 'strategy_agent', 'label': 'Strategic Recommendations'},
  {'key': 'validation_agent', 'label': 'Evidence & Claim Validation'},
  {'key': 'execution_planner_agent', 'label': 'Actionable Execution Plan'},
];

String _formatAgentName(String agentId) {
  if (_kAgentDisplayNames.containsKey(agentId)) return _kAgentDisplayNames[agentId]!;
  return agentId
      .replaceAll(RegExp(r'_agent$'), '')
      .split('_')
      .where((w) => w.isNotEmpty)
      .map((w) => w[0].toUpperCase() + w.substring(1))
      .join(' ');
}

IconData _agentIcon(String agentId) {
  if (agentId.contains('research')) return Icons.search_rounded;
  if (agentId.contains('market')) return Icons.trending_up_rounded;
  if (agentId.contains('competitor')) return Icons.shield_outlined;
  if (agentId.contains('financial')) return Icons.bar_chart_rounded;
  if (agentId.contains('case')) return Icons.menu_book_outlined;
  if (agentId.contains('customer')) return Icons.groups_outlined;
  if (agentId.contains('strategy')) return Icons.lightbulb_outline_rounded;
  if (agentId.contains('execution')) return Icons.map_outlined;
  if (agentId.contains('validation')) return Icons.verified_user_outlined;
  return Icons.bolt_rounded;
}

class _StatusMeta {
  final String label;
  final Color color;
  const _StatusMeta(this.label, this.color);
}

_StatusMeta _statusMeta(String status) {
  switch (status) {
    case 'planning':
      return _StatusMeta('PLANNING', AppTheme.gold);
    case 'running':
      return const _StatusMeta('RUNNING', _kCyan);
    case 'waiting_for_dependency':
      return _StatusMeta('WAITING', AppTheme.gold);
    case 'validating':
      return const _StatusMeta('VALIDATING', _kPurple);
    case 'retrying':
      return _StatusMeta('RETRYING', AppTheme.gold);
    case 'completed':
      return _StatusMeta('COMPLETED', AppTheme.emerald);
    case 'partial':
      return _StatusMeta('PARTIAL', AppTheme.warnAmber);
    case 'failed':
      return _StatusMeta('FAILED', AppTheme.roseRed);
    case 'cancelled':
      return _StatusMeta('CANCELLED', AppTheme.textTertiary);
    default:
      return _StatusMeta('PENDING', AppTheme.textSecondary);
  }
}

class RndStudioView extends ConsumerStatefulWidget {
  const RndStudioView({super.key});

  @override
  ConsumerState<RndStudioView> createState() => _RndStudioViewState();
}

class _RndStudioViewState extends ConsumerState<RndStudioView> with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;

  // Multi-Agent Research Lab controllers
  final _nlCtrl = TextEditingController();
  final _ctxIndustryCtrl = TextEditingController();
  final _ctxStageCtrl = TextEditingController();
  final _ctxGeoCtrl = TextEditingController(text: 'India');

  // Legacy Dossier controllers (preserved)
  final _sectorCtrl = TextEditingController();
  final _titleCtrl = TextEditingController();
  final _audienceCtrl = TextEditingController();
  final _hypothesisCtrl = TextEditingController();

  List<Map<String, dynamic>> _recentJobs = [];
  bool _loadingJobs = true;
  bool _submittingJob = false;
  String? _linkedCompanyName;
  String? _lastSubmittedJobId;

  List<dynamic> _templates = [];
  List<dynamic> _dossiers = [];
  Map<String, dynamic>? _activeDossier;
  bool _analyzingLegacy = false;
  bool _loadingDossiers = true;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this);
    _loadResearchData();
    _loadLegacyData();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _nlCtrl.dispose();
    _ctxIndustryCtrl.dispose();
    _ctxStageCtrl.dispose();
    _ctxGeoCtrl.dispose();
    _sectorCtrl.dispose();
    _titleCtrl.dispose();
    _audienceCtrl.dispose();
    _hypothesisCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadResearchData() async {
    setState(() => _loadingJobs = true);
    final client = ref.read(apiClientProvider);
    try {
      final histResp = await client.dio.get('/api/v1/rnd/research/history');
      final raw = histResp.data;
      final list = raw is List ? raw : (raw is Map && raw['jobs'] is List ? raw['jobs'] as List : <dynamic>[]);
      if (mounted) {
        setState(() {
          _recentJobs = list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
        });
      }
    } catch (_) {}

    try {
      final ctxResp = await client.dio.get('/api/v1/rnd/research/context');
      if (ctxResp.data is Map && mounted) {
        final ctx = Map<String, dynamic>.from(ctxResp.data as Map);
        final profile = ctx['startup_profile'] as Map?;
        if (profile != null) {
          setState(() {
            _linkedCompanyName = profile['company_name']?.toString();
            if (_ctxIndustryCtrl.text.trim().isEmpty && profile['industry'] != null) {
              _ctxIndustryCtrl.text = profile['industry'].toString();
            }
            if (profile['country'] != null && profile['country'].toString().trim().isNotEmpty) {
              _ctxGeoCtrl.text = profile['country'].toString();
            }
          });
        }
      }
    } catch (_) {}

    if (mounted) setState(() => _loadingJobs = false);
  }

  Future<void> _loadLegacyData() async {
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

  Future<void> _launchMultiAgentResearch() async {
    final req = _nlCtrl.text.trim();
    if (req.length < 5) {
      _showSnack('Describe your business problem or research objective.', isError: true);
      return;
    }
    setState(() => _submittingJob = true);
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/rnd/research/jobs', data: {
        'request': req,
        'startup_context': {
          if (_ctxIndustryCtrl.text.trim().isNotEmpty) 'industry': _ctxIndustryCtrl.text.trim(),
          if (_ctxStageCtrl.text.trim().isNotEmpty) 'stage': _ctxStageCtrl.text.trim(),
          if (_ctxGeoCtrl.text.trim().isNotEmpty) 'target_geography': _ctxGeoCtrl.text.trim(),
        },
      });
      final d = Map<String, dynamic>.from(resp.data as Map);
      final jobId = d['job_id']?.toString();
      if (jobId != null && mounted) {
        setState(() => _lastSubmittedJobId = jobId);
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => ResearchWorkspaceView(jobId: jobId)),
        );
        _loadResearchData();
      }
    } catch (e) {
      _showSnack('Submission failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _submittingJob = false);
    }
  }

  Future<void> _runLegacyAnalysis() async {
    if (_sectorCtrl.text.trim().isEmpty || _titleCtrl.text.trim().isEmpty || _hypothesisCtrl.text.trim().isEmpty) {
      _showSnack('Sector, title, and hypothesis are required.', isError: true);
      return;
    }
    setState(() => _analyzingLegacy = true);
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
        _loadLegacyData();
      }
    } catch (e) {
      _showSnack('Analysis failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _analyzingLegacy = false);
    }
  }

  void _showSnack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg, style: GoogleFonts.inter(fontSize: 12.5, color: Colors.white)),
        backgroundColor: isError ? AppTheme.roseRed : AppTheme.darkCard,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bgCol = AppTheme.bg(context);
    return Scaffold(
      backgroundColor: bgCol,
      appBar: AppBar(
        backgroundColor: bgCol,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(width: 3, height: 10, color: AppTheme.gold),
                const SizedBox(width: 6),
                Text(
                  'VENTURE R&D LAB · AUTONOMOUS AI',
                  style: GoogleFonts.jetBrainsMono(fontSize: 8.5, color: AppTheme.gold, letterSpacing: 1.3, fontWeight: FontWeight.w700),
                ),
              ],
            ),
            Text('Market Intelligence Studio', style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
          ],
        ),
        actions: [
          Container(
            margin: const EdgeInsets.only(right: 14, top: 14, bottom: 14),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: AppTheme.emerald.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.emerald.withValues(alpha: 0.3)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 6,
                  height: 6,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: AppTheme.emerald,
                    boxShadow: [BoxShadow(color: AppTheme.emerald, blurRadius: 6)],
                  ),
                ),
                const SizedBox(width: 5),
                Text('ONLINE', style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.emerald)),
              ],
            ),
          ),
        ],
        bottom: TabBar(
          controller: _tabCtrl,
          labelColor: _kCyan,
          unselectedLabelColor: AppTheme.textTertiary,
          indicatorColor: _kCyan,
          labelStyle: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700),
          tabs: [
            const Tab(text: 'RESEARCH LAB'),
            Tab(text: 'HISTORY (${_recentJobs.length})'),
            const Tab(text: 'DOSSIERS'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabCtrl,
        children: [
          _buildResearchLabTab(),
          _buildHistoryTab(),
          _buildLegacyDossiersTab(),
        ],
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB 1 — MULTI-AGENT RESEARCH LAB
  // ═══════════════════════════════════════════════════════════════════════════
  Widget _buildResearchLabTab() {
    return RefreshIndicator(
      onRefresh: _loadResearchData,
      color: _kCyan,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 36),
        children: [
          // Natural-Language Research Launcher Card
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.psychology_outlined, size: 16, color: _kCyan),
                        const SizedBox(width: 7),
                        Text(
                          'ASYNC RESEARCH BRIEF',
                          style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textPrimary, letterSpacing: 1.0),
                        ),
                      ],
                    ),
                    Text(
                      'SUPERVISOR + 9 AGENTS',
                      style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: _kCyan),
                    ),
                  ],
                ),
                Divider(color: AppTheme.darkBorder, height: 22),

                Text(
                  'SAMPLE FOUNDER BRIEFS',
                  style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.textTertiary, letterSpacing: 1.1),
                ),
                const SizedBox(height: 8),
                SizedBox(
                  height: 36,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: _kResearchPrompts.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (_, idx) {
                      final item = _kResearchPrompts[idx];
                      return GestureDetector(
                        onTap: () => setState(() => _nlCtrl.text = item['prompt']!),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                          decoration: BoxDecoration(
                            color: AppTheme.darkSurface,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: AppTheme.darkBorder),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.bolt_rounded, size: 13, color: AppTheme.gold),
                              const SizedBox(width: 4),
                              Text(item['label']!, style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textSecondary)),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),

                const SizedBox(height: 16),
                Text(
                  'DESCRIBE YOUR BUSINESS PROBLEM OR OBJECTIVE',
                  style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.textTertiary),
                ),
                const SizedBox(height: 7),
                TextField(
                  controller: _nlCtrl,
                  maxLines: 5,
                  style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13, height: 1.45),
                  decoration: InputDecoration(
                    hintText: 'e.g. I want to launch an AI recruitment SaaS for SMBs in India. Analyze competitors, pricing, and GTM...',
                    hintStyle: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12),
                    filled: true,
                    fillColor: AppTheme.darkSurface,
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: AppTheme.darkBorder)),
                    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: _kCyan)),
                  ),
                ),

                const SizedBox(height: 14),

                // Startup Context Overrides
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppTheme.darkSurface,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppTheme.darkBorder),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'STARTUP CONTEXT',
                            style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: AppTheme.gold),
                          ),
                          if (_linkedCompanyName != null)
                            Text(
                              'Linked: $_linkedCompanyName',
                              style: GoogleFonts.jetBrainsMono(fontSize: 9, color: AppTheme.emerald),
                            ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(child: _compactInput(_ctxIndustryCtrl, 'Industry')),
                          const SizedBox(width: 8),
                          Expanded(child: _compactInput(_ctxStageCtrl, 'Stage')),
                        ],
                      ),
                      const SizedBox(height: 8),
                      _compactInput(_ctxGeoCtrl, 'Target Geography'),
                    ],
                  ),
                ),

                const SizedBox(height: 16),
                SizedBox(
                  height: 48,
                  child: ElevatedButton.icon(
                    onPressed: _submittingJob ? null : _launchMultiAgentResearch,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _kCyan.withValues(alpha: 0.14),
                      foregroundColor: _kCyan,
                      elevation: 0,
                      side: BorderSide(color: _kCyan.withValues(alpha: 0.55)),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    icon: _submittingJob
                        ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(color: _kCyan, strokeWidth: 2))
                        : const Icon(Icons.auto_awesome_rounded, size: 17),
                    label: Text(
                      _submittingJob ? 'DISPATCHING RESEARCH JOB...' : 'LAUNCH MULTI-AGENT RESEARCH',
                      style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700, letterSpacing: 0.8),
                    ),
                  ),
                ),

                if (_lastSubmittedJobId != null) ...[
                  const SizedBox(height: 12),
                  GestureDetector(
                    onTap: () => Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => ResearchWorkspaceView(jobId: _lastSubmittedJobId!)),
                    ),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      decoration: BoxDecoration(
                        color: AppTheme.emerald.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppTheme.emerald.withValues(alpha: 0.35)),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'Job ${_lastSubmittedJobId!.substring(0, _lastSubmittedJobId!.length.clamp(0, 8))} queued!',
                            style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.emerald),
                          ),
                          Text(
                            'OPEN WORKSPACE →',
                            style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.emerald),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),

          const SizedBox(height: 18),

          // Live & Recent Research Jobs
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        Icon(Icons.sensors_rounded, size: 15, color: AppTheme.gold),
                        const SizedBox(width: 7),
                        Text(
                          'LIVE & RECENT JOBS',
                          style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textPrimary, letterSpacing: 1.0),
                        ),
                      ],
                    ),
                    GestureDetector(
                      onTap: _loadResearchData,
                      child: Row(
                        children: [
                          Icon(Icons.refresh_rounded, size: 13, color: AppTheme.textSecondary),
                          const SizedBox(width: 4),
                          Text('Refresh', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textSecondary)),
                        ],
                      ),
                    ),
                  ],
                ),
                Divider(color: AppTheme.darkBorder, height: 20),
                if (_loadingJobs)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 28),
                    child: Center(child: CircularProgressIndicator(color: _kCyan)),
                  )
                else if (_recentJobs.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 24),
                    child: Column(
                      children: [
                        Icon(Icons.psychology_outlined, size: 28, color: _kCyan.withValues(alpha: 0.45)),
                        const SizedBox(height: 8),
                        Text(
                          'No async research jobs yet. Submit a brief above to watch 9 specialized agents investigate in real time.',
                          textAlign: TextAlign.center,
                          style: GoogleFonts.jetBrainsMono(fontSize: 10.5, color: AppTheme.textSecondary, height: 1.5),
                        ),
                      ],
                    ),
                  )
                else
                  ..._recentJobs.take(6).map((job) => _jobSummaryTile(job)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _jobSummaryTile(Map<String, dynamic> job) {
    final jobId = job['job_id']?.toString() ?? '';
    final status = (job['status'] ?? 'pending').toString();
    final progress = ((job['overall_progress'] ?? 0) as num).toInt().clamp(0, 100);
    final meta = _statusMeta(status);
    final created = job['created_at']?.toString().split('T').first ?? '';

    return GestureDetector(
      onTap: () async {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => ResearchWorkspaceView(jobId: jobId)),
        );
        _loadResearchData();
      },
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(13),
        decoration: BoxDecoration(
          color: AppTheme.darkSurface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('● ${meta.label} ($progress%)', style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: meta.color)),
                Text(created, style: GoogleFonts.jetBrainsMono(fontSize: 9, color: AppTheme.textTertiary)),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              (job['interpreted_intent'] ?? job['original_request'] ?? 'Research Job').toString(),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: GoogleFonts.inter(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
            ),
            const SizedBox(height: 8),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: progress / 100.0,
                minHeight: 3,
                backgroundColor: AppTheme.darkBorder,
                color: meta.color,
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB 2 — FULL RESEARCH HISTORY
  // ═══════════════════════════════════════════════════════════════════════════
  Widget _buildHistoryTab() {
    if (_loadingJobs) {
      return const Center(child: CircularProgressIndicator(color: _kCyan));
    }
    if (_recentJobs.isEmpty) {
      return Center(
        child: Text('No research jobs recorded yet.', style: GoogleFonts.inter(color: AppTheme.textSecondary)),
      );
    }
    final active = _recentJobs.where((j) => ['pending', 'planning', 'running', 'validating', 'retrying'].contains(j['status'])).toList();
    final past = _recentJobs.where((j) => !active.contains(j)).toList();

    return RefreshIndicator(
      onRefresh: _loadResearchData,
      color: _kCyan,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 36),
        children: [
          if (active.isNotEmpty) ...[
            Text('ACTIVE JOBS (${active.length})', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: _kCyan, letterSpacing: 1.3)),
            const SizedBox(height: 10),
            ...active.map((j) => _jobSummaryTile(j)),
            const SizedBox(height: 14),
          ],
          Text('COMPLETED & ARCHIVED (${past.length})', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textTertiary, letterSpacing: 1.3)),
          const SizedBox(height: 10),
          ...past.map((j) => _jobSummaryTile(j)),
        ],
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB 3 — LEGACY DOSSIERS (PRESERVED)
  // ═══════════════════════════════════════════════════════════════════════════
  Widget _buildLegacyDossiersTab() {
    if (_activeDossier != null) {
      return _DossierReportView(
        dossier: _activeDossier!,
        onBack: () => setState(() => _activeDossier = null),
      );
    }
    return ListView(
      padding: const EdgeInsets.all(16),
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
                    side: BorderSide(color: AppTheme.darkBorder),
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
          const SizedBox(height: 14),
        ],
        _field(_sectorCtrl, 'Industry Sector'),
        const SizedBox(height: 10),
        _field(_titleCtrl, 'Venture / Thesis Title'),
        const SizedBox(height: 10),
        _field(_audienceCtrl, 'Target Buyer / ICP'),
        const SizedBox(height: 10),
        _field(_hypothesisCtrl, 'Problem & Innovation Hypothesis', maxLines: 4),
        const SizedBox(height: 14),
        SizedBox(
          height: 46,
          child: ElevatedButton(
            onPressed: _analyzingLegacy ? null : _runLegacyAnalysis,
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.limeVolt,
              foregroundColor: AppTheme.onLime,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
            ),
            child: _analyzingLegacy
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                : Text('GENERATE QUICK DOSSIER', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700)),
          ),
        ),
        const SizedBox(height: 22),
        Text('SAVED DOSSIERS (${_dossiers.length})', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textTertiary, fontWeight: FontWeight.w700)),
        const SizedBox(height: 10),
        if (_loadingDossiers)
          Center(child: CircularProgressIndicator(color: AppTheme.gold))
        else if (_dossiers.isEmpty)
          Text('No saved dossiers yet.', style: GoogleFonts.inter(color: AppTheme.textSecondary))
        else
          ..._dossiers.map((raw) {
            final d = Map<String, dynamic>.from(raw as Map);
            return GestureDetector(
              onTap: () => setState(() => _activeDossier = d),
              child: Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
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
                          Text(d['title']?.toString() ?? 'Dossier', maxLines: 2, overflow: TextOverflow.ellipsis, style: GoogleFonts.outfit(fontSize: 14.5, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(color: AppTheme.emerald.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(8)),
                      child: Text('${d['composite_score'] ?? 0}', style: GoogleFonts.jetBrainsMono(fontSize: 13.5, fontWeight: FontWeight.bold, color: AppTheme.emerald)),
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

  Widget _compactInput(TextEditingController c, String hint) {
    return TextField(
      controller: c,
      style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 12),
      decoration: InputDecoration(
        isDense: true,
        hintText: hint,
        hintStyle: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 11.5),
        filled: true,
        fillColor: AppTheme.darkCard,
        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: AppTheme.darkBorder)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: AppTheme.gold)),
      ),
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
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: AppTheme.darkBorder)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: AppTheme.gold)),
      ),
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// LIVE MULTI-AGENT RESEARCH WORKSPACE (mirrors /rnd/[jobId])
// ═════════════════════════════════════════════════════════════════════════════
class ResearchWorkspaceView extends ConsumerStatefulWidget {
  final String jobId;
  const ResearchWorkspaceView({super.key, required this.jobId});

  @override
  ConsumerState<ResearchWorkspaceView> createState() => _ResearchWorkspaceViewState();
}

class _ResearchWorkspaceViewState extends ConsumerState<ResearchWorkspaceView> {
  Map<String, dynamic>? _jobState;
  String? _loadError;
  bool _sseConnected = false;
  bool _cancelling = false;
  bool _retrying = false;
  bool _creatingTasks = false;
  bool _savingDossier = false;
  bool _exporting = false;

  StreamSubscription<String>? _sseSub;
  Timer? _pollTimer;
  final Set<String> _collapsedSections = {};

  @override
  void initState() {
    super.initState();
    _fetchSnapshot();
    _connectSse();
    _pollTimer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (!_sseConnected && !_isTerminal) {
        _fetchSnapshot();
      }
    });
  }

  @override
  void dispose() {
    _sseSub?.cancel();
    _pollTimer?.cancel();
    super.dispose();
  }

  bool get _isTerminal {
    final s = _jobState?['status']?.toString() ?? '';
    return ['completed', 'partial', 'failed', 'cancelled'].contains(s);
  }

  Future<void> _fetchSnapshot() async {
    try {
      final resp = await ref.read(apiClientProvider).dio.get('/api/v1/rnd/research/jobs/${widget.jobId}');
      if (resp.data is Map && mounted) {
        setState(() {
          _jobState = Map<String, dynamic>.from(resp.data as Map);
          _loadError = null;
        });
      }
    } on DioException catch (e) {
      if (mounted && _jobState == null) {
        setState(() => _loadError = e.response?.data?['detail']?.toString() ?? e.message ?? 'Failed to load workspace');
      }
    } catch (e) {
      if (mounted && _jobState == null) {
        setState(() => _loadError = e.toString());
      }
    }
  }

  Future<void> _connectSse() async {
    if (_isTerminal) return;
    await _sseSub?.cancel();
    try {
      final resp = await ref.read(apiClientProvider).dio.get<ResponseBody>(
        '/api/v1/rnd/research/jobs/${widget.jobId}/events',
        options: Options(
          responseType: ResponseType.stream,
          receiveTimeout: const Duration(minutes: 10),
        ),
      );
      if (!mounted) return;
      setState(() => _sseConnected = true);
      final lineStream = resp.data!.stream
          .cast<List<int>>()
          .transform(utf8.decoder)
          .transform(const LineSplitter());
      _sseSub = lineStream.listen(
        (line) {
          if (!line.startsWith('data:')) return;
          final raw = line.substring(5).trim();
          if (raw.isEmpty) return;
          try {
            final parsed = jsonDecode(raw);
            if (parsed is Map && mounted) {
              setState(() {
                _jobState = Map<String, dynamic>.from(parsed);
                _loadError = null;
                if (_isTerminal) {
                  _sseConnected = false;
                }
              });
            }
          } catch (_) {}
        },
        onError: (_) {
          if (mounted) setState(() => _sseConnected = false);
        },
        onDone: () {
          if (mounted) setState(() => _sseConnected = false);
        },
        cancelOnError: true,
      );
    } catch (_) {
      if (mounted) setState(() => _sseConnected = false);
    }
  }

  Future<void> _cancelJob() async {
    setState(() => _cancelling = true);
    try {
      await ref.read(apiClientProvider).dio.post('/api/v1/rnd/research/jobs/${widget.jobId}/cancel');
      _showSnack('Research job cancelled.');
      await _fetchSnapshot();
    } catch (e) {
      _showSnack('Cancel failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _cancelling = false);
    }
  }

  Future<void> _resumeJob() async {
    setState(() => _retrying = true);
    try {
      await ref.read(apiClientProvider).dio.post('/api/v1/rnd/research/jobs/${widget.jobId}/resume');
      _showSnack('Resuming job from checkpoint...');
      await _fetchSnapshot();
      _connectSse();
    } catch (e) {
      _showSnack('Resume failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _retrying = false);
    }
  }

  Future<void> _createTasks() async {
    setState(() => _creatingTasks = true);
    try {
      final resp = await ref.read(apiClientProvider).dio.post(
        '/api/v1/rnd/research/jobs/${widget.jobId}/create-tasks',
        data: {'approve_all': true},
      );
      final msg = resp.data?['message']?.toString() ?? 'Workspace tasks created.';
      _showSnack(msg);
      await _fetchSnapshot();
    } catch (e) {
      _showSnack('Task creation failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _creatingTasks = false);
    }
  }

  Future<void> _saveDossier() async {
    setState(() => _savingDossier = true);
    try {
      final resp = await ref.read(apiClientProvider).dio.post('/api/v1/rnd/research/jobs/${widget.jobId}/save-dossier');
      _showSnack(resp.data?['message']?.toString() ?? 'Saved to R&D Dossiers.');
      await _fetchSnapshot();
    } catch (e) {
      _showSnack('Save failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _savingDossier = false);
    }
  }

  Future<void> _exportMarkdown(String reportId) async {
    setState(() => _exporting = true);
    try {
      final resp = await ref.read(apiClientProvider).dio.get<String>(
        '/api/v1/rnd/research/reports/$reportId/export',
        options: Options(responseType: ResponseType.plain),
      );
      await Clipboard.setData(ClipboardData(text: resp.data ?? ''));
      _showSnack('Markdown dossier copied to clipboard.');
    } catch (e) {
      _showSnack('Export failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  void _showSnack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg, style: GoogleFonts.inter(fontSize: 12.5, color: Colors.white)),
        backgroundColor: isError ? AppTheme.roseRed : AppTheme.darkCard,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bgCol = AppTheme.bg(context);
    final job = _jobState;
    final selectedAgents = ((job?['selected_agents'] as List?) ?? []).map((e) => e.toString()).toList();
    final agentStatuses = (job?['agent_statuses'] as Map?) ?? {};
    final intermediate = (job?['intermediate_results'] as Map?) ?? {};
    final sources = (job?['source_references'] as List?) ?? [];
    final errors = (job?['errors'] as List?) ?? [];
    final plan = job?['research_plan'] as Map?;
    final phases = (plan?['execution_phases'] as List?) ?? [];
    final failedCount = selectedAgents.where((aid) => agentStatuses[aid]?['status'] == 'failed').length;
    final completedCount = intermediate.length;
    final rawStatus = (job?['status'] ?? 'pending').toString();
    final isPartialOutcome = job != null && (rawStatus == 'partial' || (rawStatus == 'completed' && failedCount > 0));
    final effectiveStatus = isPartialOutcome ? 'partial' : rawStatus;
    final statusMeta = _statusMeta(effectiveStatus);
    final displayProgress = isPartialOutcome && selectedAgents.isNotEmpty
        ? ((completedCount / selectedAgents.length) * 100).round().clamp(0, 95)
        : ((job?['overall_progress'] ?? 0) as num).toInt().clamp(0, 100);
    final canResume = job != null && (['failed', 'cancelled', 'partial'].contains(rawStatus) || isPartialOutcome);
    final isValidated = agentStatuses['validation_agent']?['status'] == 'completed';
    final reportId = job?['final_report_id']?.toString();

    return Scaffold(
      backgroundColor: bgCol,
      appBar: AppBar(
        backgroundColor: bgCol,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _sseConnected ? '● LIVE SSE STREAM' : (_isTerminal ? statusMeta.label : 'POLLING WORKSPACE'),
              style: GoogleFonts.jetBrainsMono(
                fontSize: 9,
                fontWeight: FontWeight.w700,
                color: _sseConnected ? AppTheme.emerald : AppTheme.textTertiary,
                letterSpacing: 1.2,
              ),
            ),
            Text(
              'Job ${widget.jobId.substring(0, widget.jobId.length.clamp(0, 8))}',
              style: GoogleFonts.outfit(fontSize: 17, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
            ),
          ],
        ),
        actions: [
          if (job != null && !_isTerminal)
            TextButton(
              onPressed: _cancelling ? null : _cancelJob,
              child: Text(_cancelling ? '...' : 'CANCEL', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.roseRed)),
            ),
          if (canResume)
            TextButton(
              onPressed: _retrying ? null : _resumeJob,
              child: Text(_retrying ? '...' : 'RESUME', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.gold)),
            ),
        ],
      ),
      body: _loadError != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text(_loadError!, style: GoogleFonts.jetBrainsMono(color: AppTheme.roseRed, fontSize: 12)),
              ),
            )
          : job == null
              ? const Center(child: CircularProgressIndicator(color: _kCyan))
              : RefreshIndicator(
                  onRefresh: _fetchSnapshot,
                  color: _kCyan,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 40),
                    children: [
                      // Header & Progress Card
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: AppTheme.darkCard,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                _statusPill(statusMeta),
                                if (job['current_stage'] != null)
                                  Text(
                                    (isPartialOutcome ? 'completed_partial' : job['current_stage'].toString())
                                        .replaceAll('_', ' ')
                                        .toUpperCase(),
                                    style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.gold),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            Text(
                              (job['interpreted_intent'] ?? job['original_request'] ?? '').toString(),
                              style: GoogleFonts.outfit(fontSize: 16.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary, height: 1.3),
                            ),
                            const SizedBox(height: 12),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text('Workflow Progress', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textTertiary)),
                                Text('$displayProgress%', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: statusMeta.color)),
                              ],
                            ),
                            const SizedBox(height: 6),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(4),
                              child: LinearProgressIndicator(
                                value: displayProgress / 100.0,
                                minHeight: 5,
                                backgroundColor: AppTheme.darkBorder,
                                color: statusMeta.color,
                              ),
                            ),
                          ],
                        ),
                      ),

                      // Final / Partial Report Banner + FounderHQ Actions
                      if ((rawStatus == 'completed' || rawStatus == 'partial') && reportId != null) ...[
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: (isPartialOutcome ? AppTheme.warnAmber : AppTheme.emerald).withValues(alpha: 0.08),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: (isPartialOutcome ? AppTheme.warnAmber : AppTheme.emerald).withValues(alpha: 0.35)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                isPartialOutcome
                                    ? 'PARTIAL REPORT — $completedCount/${selectedAgents.length} AGENTS SUCCEEDED'
                                    : 'RESEARCH COMPLETE — FINAL REPORT READY',
                                style: GoogleFonts.jetBrainsMono(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: isPartialOutcome ? AppTheme.warnAmber : AppTheme.emerald,
                                ),
                              ),
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: [
                                  ElevatedButton.icon(
                                    onPressed: () => Navigator.push(
                                      context,
                                      MaterialPageRoute(builder: (_) => ResearchReportView(reportId: reportId)),
                                    ),
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: AppTheme.emerald.withValues(alpha: 0.16),
                                      foregroundColor: AppTheme.emerald,
                                      elevation: 0,
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                                      side: BorderSide(color: AppTheme.emerald.withValues(alpha: 0.45)),
                                    ),
                                    icon: const Icon(Icons.description_outlined, size: 15),
                                    label: Text('VIEW REPORT', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700)),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed: _exporting ? null : () => _exportMarkdown(reportId),
                                    style: OutlinedButton.styleFrom(
                                      side: BorderSide(color: AppTheme.darkBorder),
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                                    ),
                                    icon: Icon(Icons.copy_rounded, size: 14, color: AppTheme.textSecondary),
                                    label: Text(
                                      _exporting ? 'COPYING...' : 'COPY MARKDOWN',
                                      style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textSecondary),
                                    ),
                                  ),
                                ],
                              ),
                              Divider(color: AppTheme.darkBorder, height: 22),
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: [
                                  ActionChip(
                                    backgroundColor: AppTheme.goldSoft,
                                    side: BorderSide(color: AppTheme.gold.withValues(alpha: 0.35)),
                                    avatar: Icon(Icons.check_box_outlined, size: 14, color: AppTheme.gold),
                                    label: Text(
                                      _creatingTasks ? 'Creating Tasks...' : 'Create Workspace Tasks',
                                      style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.gold, fontWeight: FontWeight.w700),
                                    ),
                                    onPressed: _creatingTasks ? null : _createTasks,
                                  ),
                                  ActionChip(
                                    backgroundColor: _kCyan.withValues(alpha: 0.1),
                                    side: BorderSide(color: _kCyan.withValues(alpha: 0.35)),
                                    avatar: const Icon(Icons.bookmark_add_outlined, size: 14, color: _kCyan),
                                    label: Text(
                                      job['saved_dossier_id'] != null
                                          ? 'Saved to Dossiers'
                                          : _savingDossier
                                              ? 'Saving...'
                                              : 'Save Dossier',
                                      style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: _kCyan, fontWeight: FontWeight.w700),
                                    ),
                                    onPressed: (_savingDossier || job['saved_dossier_id'] != null) ? null : _saveDossier,
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],

                      // Supervisor Execution Plan
                      if (plan != null) ...[
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: AppTheme.darkCard,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: AppTheme.darkBorder),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('SUPERVISOR EXECUTION PLAN', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: AppTheme.gold)),
                              if (plan['research_scope'] != null) ...[
                                const SizedBox(height: 6),
                                Text(plan['research_scope'].toString(), style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.45)),
                              ],
                              if (phases.isNotEmpty) ...[
                                const SizedBox(height: 10),
                                ...phases.asMap().entries.map((entry) {
                                  final list = (entry.value as List).map((a) => _formatAgentName(a.toString())).join(' + ');
                                  return Container(
                                    width: double.infinity,
                                    margin: const EdgeInsets.only(bottom: 5),
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                                    decoration: BoxDecoration(
                                      color: AppTheme.darkSurface,
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(color: AppTheme.darkBorder),
                                    ),
                                    child: Text(
                                      'P${entry.key + 1}: $list',
                                      style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textSecondary),
                                    ),
                                  );
                                }),
                              ],
                            ],
                          ),
                        ),
                      ],

                      // Selected Agents Grid
                      if (selectedAgents.isNotEmpty) ...[
                        const SizedBox(height: 14),
                        Text('SELECTED AGENTS (${selectedAgents.length})', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textTertiary)),
                        const SizedBox(height: 8),
                        ...selectedAgents.map((aid) {
                          final ag = (agentStatuses[aid] as Map?) ?? {};
                          final st = (ag['status'] ?? 'pending').toString();
                          final sm = _statusMeta(st);
                          return Container(
                            margin: const EdgeInsets.only(bottom: 8),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: st == 'running' ? _kCyan.withValues(alpha: 0.06) : AppTheme.darkCard,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: st == 'running' ? _kCyan.withValues(alpha: 0.35) : AppTheme.darkBorder),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Icon(_agentIcon(aid), size: 15, color: sm.color),
                                    const SizedBox(width: 7),
                                    Expanded(
                                      child: Text(_formatAgentName(aid), style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
                                    ),
                                    _statusPill(sm),
                                  ],
                                ),
                                if (ag['description'] != null) ...[
                                  const SizedBox(height: 5),
                                  Text(ag['description'].toString(), style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textSecondary)),
                                ],
                                if (ag['error'] != null) ...[
                                  const SizedBox(height: 4),
                                  Text(ag['error'].toString(), style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.roseRed)),
                                ],
                              ],
                            ),
                          );
                        }),
                      ],

                      // Errors & Warnings
                      if (errors.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: AppTheme.roseRed.withValues(alpha: 0.08),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: AppTheme.roseRed.withValues(alpha: 0.35)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('ERRORS & WARNINGS (${errors.length})', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: AppTheme.roseRed)),
                              const SizedBox(height: 8),
                              ...errors.map((err) {
                                final eMap = err is Map ? err : {'message': err.toString()};
                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 6),
                                  child: Text(
                                    '${eMap['agent_id'] != null ? '[${_formatAgentName(eMap['agent_id'].toString())}] ' : ''}${eMap['message'] ?? eMap['error'] ?? err}',
                                    style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textSecondary),
                                  ),
                                );
                              }),
                            ],
                          ),
                        ),
                      ],

                      // Progressive Research Intelligence
                      const SizedBox(height: 16),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('PROGRESSIVE INTELLIGENCE', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textTertiary)),
                          Text('$completedCount / ${selectedAgents.length} ready', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textTertiary)),
                        ],
                      ),
                      const SizedBox(height: 8),

                      if (intermediate.isEmpty)
                        Container(
                          padding: const EdgeInsets.all(28),
                          decoration: BoxDecoration(
                            color: AppTheme.darkCard,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: AppTheme.darkBorder),
                          ),
                          child: Column(
                            children: [
                              const CircularProgressIndicator(color: _kCyan),
                              const SizedBox(height: 12),
                              Text(
                                rawStatus == 'planning'
                                    ? 'Supervisor is building the multi-agent execution plan...'
                                    : 'Agents are executing in parallel — sections stream here as they complete.',
                                textAlign: TextAlign.center,
                                style: GoogleFonts.jetBrainsMono(fontSize: 10.5, color: AppTheme.textSecondary),
                              ),
                            ],
                          ),
                        )
                      else
                        ..._kResultSections.where((s) => intermediate[s['key']] != null).map((sec) {
                          final key = sec['key']!;
                          final data = intermediate[key];
                          final findings = data is Map ? (data['findings'] ?? data) : data;
                          final conf = data is Map ? data['confidence'] : null;
                          final isPartial = data is Map && data['status'] == 'partial';
                          final expanded = !_collapsedSections.contains(key);

                          return Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            decoration: BoxDecoration(
                              color: AppTheme.darkCard,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: AppTheme.darkBorder),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                InkWell(
                                  onTap: () => setState(() {
                                    if (expanded) {
                                      _collapsedSections.add(key);
                                    } else {
                                      _collapsedSections.remove(key);
                                    }
                                  }),
                                  child: Padding(
                                    padding: const EdgeInsets.all(13),
                                    child: Row(
                                      children: [
                                        Icon(_agentIcon(key), size: 15, color: _kCyan),
                                        const SizedBox(width: 8),
                                        Expanded(
                                          child: Text(
                                            sec['label']!.toUpperCase(),
                                            style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
                                          ),
                                        ),
                                        if (conf is num && conf > 0)
                                          Padding(
                                            padding: const EdgeInsets.only(right: 6),
                                            child: Text('${(conf * 100).round()}%', style: GoogleFonts.jetBrainsMono(fontSize: 9, color: AppTheme.textTertiary)),
                                          ),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(
                                            color: (isPartial
                                                    ? AppTheme.roseRed
                                                    : (key == 'validation_agent' || isValidated)
                                                        ? AppTheme.emerald
                                                        : AppTheme.gold)
                                                .withValues(alpha: 0.12),
                                            borderRadius: BorderRadius.circular(6),
                                          ),
                                          child: Text(
                                            isPartial
                                                ? 'PARTIAL'
                                                : (key == 'validation_agent' || isValidated)
                                                    ? 'VALIDATED'
                                                    : 'PRELIMINARY',
                                            style: GoogleFonts.jetBrainsMono(
                                              fontSize: 8,
                                              fontWeight: FontWeight.w700,
                                              color: isPartial
                                                  ? AppTheme.roseRed
                                                  : (key == 'validation_agent' || isValidated)
                                                      ? AppTheme.emerald
                                                      : AppTheme.gold,
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 6),
                                        Icon(expanded ? Icons.expand_less_rounded : Icons.expand_more_rounded, size: 16, color: AppTheme.textTertiary),
                                      ],
                                    ),
                                  ),
                                ),
                                if (expanded) ...[
                                  Divider(color: AppTheme.darkBorder, height: 1),
                                  Padding(
                                    padding: const EdgeInsets.all(13),
                                    child: _StructuredFindingsView(value: findings),
                                  ),
                                ],
                              ],
                            ),
                          );
                        }),

                      // Evidence & Sources
                      if (sources.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        Text('EVIDENCE & SOURCES (${sources.length})', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textTertiary)),
                        const SizedBox(height: 8),
                        ...sources.map((raw) {
                          final src = raw is Map ? raw : {'title': raw.toString()};
                          final url = src['url']?.toString();
                          return GestureDetector(
                            onTap: (url != null && url.isNotEmpty)
                                ? () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication)
                                : null,
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 7),
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                              decoration: BoxDecoration(
                                color: AppTheme.darkCard,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: AppTheme.darkBorder),
                              ),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          (src['title'] ?? src['url'] ?? 'Source').toString(),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textPrimary),
                                        ),
                                        Text(
                                          '${src['source_type'] ?? 'ai_analysis'} · ${src['verification_status'] ?? 'ai_estimate'}',
                                          style: GoogleFonts.jetBrainsMono(fontSize: 8.5, color: AppTheme.textTertiary),
                                        ),
                                      ],
                                    ),
                                  ),
                                  if (url != null && url.isNotEmpty) const Icon(Icons.open_in_new_rounded, size: 14, color: _kCyan),
                                ],
                              ),
                            ),
                          );
                        }),
                      ],
                    ],
                  ),
                ),
    );
  }

  Widget _statusPill(_StatusMeta meta) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: meta.color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: meta.color.withValues(alpha: 0.35)),
      ),
      child: Text(meta.label, style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: meta.color)),
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// RESEARCH REPORT VIEW (mirrors /rnd/reports/[reportId])
// ═════════════════════════════════════════════════════════════════════════════
class ResearchReportView extends ConsumerStatefulWidget {
  final String reportId;
  const ResearchReportView({super.key, required this.reportId});

  @override
  ConsumerState<ResearchReportView> createState() => _ResearchReportViewState();
}

class _ResearchReportViewState extends ConsumerState<ResearchReportView> {
  Map<String, dynamic>? _report;
  bool _loading = true;
  bool _exporting = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final resp = await ref.read(apiClientProvider).dio.get('/api/v1/rnd/research/reports/${widget.reportId}');
      if (mounted && resp.data is Map) {
        setState(() => _report = Map<String, dynamic>.from(resp.data as Map));
      }
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _copyMarkdown() async {
    setState(() => _exporting = true);
    try {
      final resp = await ref.read(apiClientProvider).dio.get<String>(
        '/api/v1/rnd/research/reports/${widget.reportId}/export',
        options: Options(responseType: ResponseType.plain),
      );
      await Clipboard.setData(ClipboardData(text: resp.data ?? ''));
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Markdown dossier copied to clipboard.')),
        );
      }
    } catch (_) {}
    if (mounted) setState(() => _exporting = false);
  }

  @override
  Widget build(BuildContext context) {
    final bgCol = AppTheme.bg(context);
    final sections = (_report?['sections'] as List?) ?? [];
    final conf = _report?['overall_confidence_score'];

    return Scaffold(
      backgroundColor: bgCol,
      appBar: AppBar(
        backgroundColor: bgCol,
        elevation: 0,
        title: Text('Intelligence Report', style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
        actions: [
          if (_report != null)
            TextButton.icon(
              onPressed: _exporting ? null : _copyMarkdown,
              icon: const Icon(Icons.copy_rounded, size: 15, color: _kCyan),
              label: Text('MD', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: _kCyan)),
            ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: _kCyan))
          : _report == null
              ? Center(child: Text('Report not found.', style: GoogleFonts.inter(color: AppTheme.textSecondary)))
              : ListView(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 40),
                  children: [
                    Container(
                      padding: const EdgeInsets.all(18),
                      decoration: BoxDecoration(
                        color: AppTheme.darkCard,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: AppTheme.darkBorder),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(color: AppTheme.emerald.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(6)),
                                child: Text('FINAL INTELLIGENCE REPORT', style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.emerald)),
                              ),
                              if (conf is num)
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                  decoration: BoxDecoration(color: AppTheme.goldSoft, borderRadius: BorderRadius.circular(6)),
                                  child: Text('CONFIDENCE: ${(conf * 100).round()}%', style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.gold)),
                                ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Text(_report!['title']?.toString() ?? '', style: GoogleFonts.outfit(fontSize: 19, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
                          const SizedBox(height: 12),
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppTheme.darkSurface,
                              borderRadius: BorderRadius.circular(10),
                              border: Border(left: BorderSide(color: AppTheme.gold, width: 3)),
                            ),
                            child: Text(_report!['executive_summary']?.toString() ?? '', style: GoogleFonts.inter(fontSize: 12.5, color: AppTheme.textSecondary, height: 1.55)),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    ...sections.map((raw) {
                      final sec = raw as Map;
                      final isVal = sec['is_validated'] == true;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 12),
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: AppTheme.darkCard,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    (sec['section_name'] ?? '').toString().toUpperCase(),
                                    style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: (isVal ? AppTheme.emerald : AppTheme.gold).withValues(alpha: 0.12),
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    isVal ? 'VALIDATED' : 'AI ESTIMATE',
                                    style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: isVal ? AppTheme.emerald : AppTheme.gold),
                                  ),
                                ),
                              ],
                            ),
                            Divider(color: AppTheme.darkBorder, height: 20),
                            _StructuredFindingsView(value: sec['content']),
                          ],
                        ),
                      );
                    }),
                  ],
                ),
    );
  }
}

class _StructuredFindingsView extends StatelessWidget {
  final dynamic value;
  const _StructuredFindingsView({required this.value});

  @override
  Widget build(BuildContext context) {
    if (value == null) {
      return Text('—', style: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12));
    }
    if (value is bool) {
      return Text(value ? 'Yes' : 'No', style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 12.5));
    }
    if (value is num || value is String) {
      return Text(value.toString(), style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12.5, height: 1.5));
    }
    if (value is List) {
      if (value.isEmpty) {
        return Text('None reported', style: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12));
      }
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: value.map((item) {
          final isObj = item is Map || item is List;
          return Container(
            margin: const EdgeInsets.only(bottom: 6),
            padding: EdgeInsets.symmetric(horizontal: 10, vertical: isObj ? 9 : 4),
            decoration: isObj
                ? BoxDecoration(
                    color: AppTheme.darkSurface,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppTheme.darkBorder),
                  )
                : BoxDecoration(
                    border: Border(left: BorderSide(color: _kCyan, width: 2)),
                  ),
            child: _StructuredFindingsView(value: item),
          );
        }).toList(),
      );
    }
    if (value is Map) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: value.entries.map((entry) {
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  entry.key.toString().replaceAll('_', ' ').toUpperCase(),
                  style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.gold, letterSpacing: 0.6),
                ),
                const SizedBox(height: 2),
                _StructuredFindingsView(value: entry.value),
              ],
            ),
          );
        }).toList(),
      );
    }
    return Text(value.toString(), style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12));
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
            icon: Icon(Icons.arrow_back, size: 15, color: AppTheme.gold),
            label: Text('BACK TO DOSSIERS', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.gold)),
          ),
        ),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(color: AppTheme.darkCard, borderRadius: BorderRadius.circular(16), border: Border.all(color: AppTheme.gold.withValues(alpha: 0.4))),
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
        if (wedge.isNotEmpty) _section('RECOMMENDED 10X WEDGE', wedge['description']?.toString() ?? ''),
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

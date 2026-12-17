import 'dart:async';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/campaign_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../services/deal_room_ws_service.dart';
import '../../shared/razorpay_checkout_sheet.dart';
import '../../shared/upi_app_picker_sheet.dart';

class _DT {
  static Color get bg => AppTheme.darkBg;
  static Color get card => AppTheme.darkCard;
  static Color get surface => AppTheme.darkSurface;
  static Color get border => AppTheme.darkBorder;
  static Color get gold => AppTheme.gold;
  static Color get up => AppTheme.emerald;
  static Color get warn => AppTheme.textSecondary;
  static Color get down => AppTheme.roseRed;
  static Color get text => AppTheme.textPrimary;
  static Color get textMuted => AppTheme.textSecondary;
  static Color get textDim => AppTheme.textTertiary;
}

String _fmtInr(dynamic raw) {
  final val = (raw is num) ? raw.toDouble() : double.tryParse(raw?.toString() ?? '') ?? 0.0;
  if (val >= 10000000) return '₹${(val / 10000000).toStringAsFixed(2)} Cr';
  if (val >= 100000) return '₹${(val / 100000).toStringAsFixed(2)} L';
  return '₹${val.toStringAsFixed(0)}';
}

class CampaignDetailView extends ConsumerStatefulWidget {
  final Map<String, dynamic> campaign;

  const CampaignDetailView({Key? key, required this.campaign}) : super(key: key);

  @override
  ConsumerState<CampaignDetailView> createState() => _CampaignDetailViewState();
}

class _CampaignDetailViewState extends ConsumerState<CampaignDetailView> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final _ndaNameCtrl = TextEditingController();
  final _questionCtrl = TextEditingController();
  bool _ndaChecked = false;
  bool _signingNda = false;
  DealRoomWsClient? _wsClient;
  bool _wsConnected = false;
  int _activeViewers = 1;
  int? _secondsLeft;
  Timer? _countdownTimer;

  String get _campaignId => (widget.campaign['id'] ?? widget.campaign['_id']).toString();

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    final rawSec = widget.campaign['seconds_remaining'];
    if (rawSec is num) {
      _secondsLeft = rawSec.toInt();
    }
    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if ((_secondsLeft ?? 0) > 0) {
        setState(() => _secondsLeft = (_secondsLeft ?? 1) - 1);
      }
    });
    _wsClient = DealRoomWsClient(
      campaignId: _campaignId,
      onPresence: (connected, viewers) {
        if (!mounted) return;
        setState(() {
          _wsConnected = connected;
          _activeViewers = viewers;
        });
      },
      onEvent: (evt) {
        if (!mounted) return;
        if (evt.event == 'presence_update') return;
        _refreshAll();
        ref.invalidate(campaignsListProvider);
        String? note;
        if (evt.event == 'allocation_reserved') {
          note = 'Live pool update: ${_fmtInr(evt.payload['amount'])} reserved.';
        } else if (evt.event == 'allocation_cancelled') {
          note = 'Allocation freed: ${_fmtInr(evt.payload['amount'])} returned to pool.';
        } else if (evt.event == 'allocation_settled') {
          note = 'Escrow settled: ${_fmtInr(evt.payload['amount'])} verified.';
        } else if (evt.event == 'campaign_status_changed') {
          note = 'Round status updated: ${(evt.payload['status'] ?? '').toString().replaceAll('_', ' ')}';
        } else if (evt.event == 'qa_asked') {
          note = 'New diligence question posted.';
        } else if (evt.event == 'qa_answered') {
          note = 'Founder answered a diligence question.';
        } else if (evt.event == 'document_shared') {
          note = 'New document shared to Data Room.';
        }
        if (note != null) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(note), duration: const Duration(seconds: 2)),
          );
        }
      },
    )..connect();
  }

  @override
  void dispose() {
    _wsClient?.dispose();
    _countdownTimer?.cancel();
    _tabController.dispose();
    _ndaNameCtrl.dispose();
    _questionCtrl.dispose();
    super.dispose();
  }

  void _refreshAll() {
    ref.invalidate(campaignDetailProvider(_campaignId));
    ref.invalidate(dealRoomProvider(_campaignId));
    ref.invalidate(dealRoomAiReportProvider(_campaignId));
    ref.invalidate(allocationsProvider(_campaignId));
  }

  void _showReserveSheet(Map<String, dynamic> camp) {
    final double minTicket = (camp['min_investment'] ?? 100000).toDouble();
    final double maxTicket = (camp['max_investment'] ?? 1000000).toDouble();
    final double valuation = (camp['valuation'] ?? 50000000).toDouble();
    final amountCtrl = TextEditingController(text: minTicket.toStringAsFixed(0));
    bool submitting = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final inset = MediaQuery.of(ctx).viewInsets.bottom;
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            final amt = double.tryParse(amountCtrl.text.trim()) ?? 0;
            final eqPct = valuation > 0 ? (amt / valuation) * 100 : 0.0;

            return Container(
              padding: EdgeInsets.fromLTRB(20, 16, 20, 20 + inset),
              decoration: BoxDecoration(
                color: _DT.card,
                borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                border: Border(top: BorderSide(color: _DT.border, width: 1.5)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 38,
                      height: 4,
                      decoration: BoxDecoration(color: _DT.border, borderRadius: BorderRadius.circular(2)),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text('Reserve Allocation', style: GoogleFonts.outfit(fontSize: 19, fontWeight: FontWeight.bold, color: _DT.text)),
                  const SizedBox(height: 4),
                  Text(
                    'Ticket range: ${_fmtInr(minTicket)} – ${_fmtInr(maxTicket)}',
                    style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _DT.textMuted),
                  ),
                  const SizedBox(height: 14),
                  Wrap(
                    spacing: 8,
                    children: [minTicket, ((minTicket + maxTicket) / 2), maxTicket].map((preset) {
                      return ActionChip(
                        backgroundColor: _DT.surface,
                        side: BorderSide(color: _DT.border),
                        label: Text(_fmtInr(preset), style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _DT.gold)),
                        onPressed: () => setModalState(() => amountCtrl.text = preset.toStringAsFixed(0)),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: amountCtrl,
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setModalState(() {}),
                    style: GoogleFonts.jetBrainsMono(color: _DT.text, fontSize: 15, fontWeight: FontWeight.bold),
                    decoration: InputDecoration(
                      prefixText: '₹ ',
                      prefixStyle: GoogleFonts.jetBrainsMono(color: _DT.gold, fontSize: 15),
                      labelText: 'Commitment Amount (INR)',
                      labelStyle: GoogleFonts.inter(color: _DT.textMuted, fontSize: 12),
                      filled: true,
                      fillColor: _DT.surface,
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: _DT.border)),
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: _DT.gold)),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Indicative Ownership', style: GoogleFonts.inter(fontSize: 11, color: _DT.textMuted)),
                      Text('${eqPct.toStringAsFixed(4)}%', style: GoogleFonts.jetBrainsMono(fontSize: 12, color: _DT.up, fontWeight: FontWeight.bold)),
                    ],
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    height: 48,
                    child: ElevatedButton(
                      onPressed: submitting
                          ? null
                          : () async {
                              if (amt < minTicket || amt > maxTicket) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(content: Text('Amount must be between ${_fmtInr(minTicket)} and ${_fmtInr(maxTicket)}')),
                                );
                                return;
                              }
                              setModalState(() => submitting = true);
                              final ok = await ref.read(campaignActionProvider.notifier).reserveAllocation(
                                    campaignId: _campaignId,
                                    amount: amt,
                                  );
                              if (ctx.mounted) {
                                setModalState(() => submitting = false);
                                Navigator.pop(ctx);
                              }
                              if (!mounted) return;
                              if (ok) {
                                _tabController.animateTo(2);
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(content: Text('Allocation reserved for 7 days. Submit wire proof in Allocations.'), backgroundColor: _DT.up),
                                );
                              } else {
                                final err = ref.read(campaignActionProvider).error;
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(content: Text('Reservation failed: $err'), backgroundColor: _DT.down),
                                );
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _DT.gold,
                        foregroundColor: AppTheme.onLime,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      child: submitting
                          ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: AppTheme.onLime, strokeWidth: 2))
                          : Text('CONFIRM RESERVATION', style: GoogleFonts.plusJakartaSans(fontSize: 12, fontWeight: FontWeight.w700)),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  void _showWireSheet(Map<String, dynamic> alloc) {
    final utrCtrl = TextEditingController();
    final notesCtrl = TextEditingController();
    String? proofUrl;
    bool uploading = false;
    bool submitting = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final inset = MediaQuery.of(ctx).viewInsets.bottom;
        return StatefulBuilder(
          builder: (ctx, setModalState) => Container(
            padding: EdgeInsets.fromLTRB(20, 16, 20, 20 + inset),
            decoration: BoxDecoration(
              color: _DT.card,
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              border: Border(top: BorderSide(color: _DT.border, width: 1.5)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Submit Wire / NEFT Proof', style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: _DT.text)),
                const SizedBox(height: 4),
                Text('Allocation: ${_fmtInr(alloc['amount'])}', style: GoogleFonts.jetBrainsMono(fontSize: 11, color: _DT.gold)),
                const SizedBox(height: 14),
                TextField(
                  controller: utrCtrl,
                  style: GoogleFonts.jetBrainsMono(color: _DT.text, fontSize: 13),
                  decoration: InputDecoration(
                    labelText: 'UTR / Bank Reference Number',
                    labelStyle: GoogleFonts.inter(color: _DT.textMuted, fontSize: 12),
                    filled: true,
                    fillColor: _DT.surface,
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: _DT.border)),
                    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: _DT.gold)),
                  ),
                ),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  onPressed: uploading
                      ? null
                      : () async {
                          final res = await FilePicker.platform.pickFiles(
                            type: FileType.custom,
                            allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg'],
                          );
                          if (res == null || res.files.single.path == null) return;
                          setModalState(() => uploading = true);
                          try {
                            final url = await ref.read(campaignActionProvider.notifier).uploadFileToS3(File(res.files.single.path!));
                            if (url != null) setModalState(() => proofUrl = url);
                          } finally {
                            setModalState(() => uploading = false);
                          }
                        },
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 12),
                    side: BorderSide(color: proofUrl != null ? _DT.up : _DT.border),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  icon: Icon(proofUrl != null ? Icons.check_circle : Icons.upload_file, size: 16, color: proofUrl != null ? _DT.up : _DT.gold),
                  label: Text(
                    uploading ? 'Uploading Receipt to S3...' : (proofUrl != null ? 'Receipt Uploaded' : 'Upload Bank Receipt (PDF/Image)'),
                    style: GoogleFonts.inter(fontSize: 12, color: proofUrl != null ? _DT.up : _DT.text),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: notesCtrl,
                  style: GoogleFonts.inter(color: _DT.text, fontSize: 12),
                  decoration: InputDecoration(
                    labelText: 'Remitter Bank / Notes (Optional)',
                    labelStyle: GoogleFonts.inter(color: _DT.textMuted, fontSize: 12),
                    filled: true,
                    fillColor: _DT.surface,
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: _DT.border)),
                  ),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  height: 46,
                  child: ElevatedButton(
                    onPressed: (submitting || uploading || proofUrl == null)
                        ? null
                        : () async {
                            if (utrCtrl.text.trim().length < 6) {
                              ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Enter a valid UTR reference.')));
                              return;
                            }
                            setModalState(() => submitting = true);
                            final ok = await ref.read(campaignActionProvider.notifier).submitWireSettlement(
                                  campaignId: _campaignId,
                                  allocationId: alloc['id'].toString(),
                                  utrReference: utrCtrl.text.trim(),
                                  transferredAmount: (alloc['amount'] ?? 0).toDouble(),
                                  paymentProofUrl: proofUrl!,
                                  notes: notesCtrl.text.trim(),
                                );
                            if (!mounted) return;
                            setModalState(() => submitting = false);
                            Navigator.pop(ctx);
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text(ok ? 'Wire proof submitted for escrow verification.' : 'Submission failed.'),
                                backgroundColor: ok ? _DT.up : _DT.down,
                              ),
                            );
                          },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _DT.gold,
                      foregroundColor: AppTheme.onLime,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                    child: Text('SUBMIT SETTLEMENT PROOF', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.bold)),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _openDocUrl(String url) async {
    final uri = Uri.tryParse(url);
    if (uri != null && await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } else if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Cannot open document link.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final authUser = ref.watch(authProvider).user ?? {};
    final String currentUserId = (authUser['id'] ?? authUser['user_id'] ?? '').toString();
    final bool isAdmin = (authUser['role'] ?? '').toString() == 'admin';

    final liveCamp = ref.watch(campaignDetailProvider(_campaignId)).maybeWhen(
          data: (d) => d,
          orElse: () => widget.campaign,
        );
    final bool isOwner = liveCamp['owner_id']?.toString() == currentUserId;
    final String status = (liveCamp['status'] ?? 'pending_approval').toString();
    final int secRem = _secondsLeft ?? (liveCamp['seconds_remaining'] as num?)?.toInt() ?? 0;
    final bool windowOpen = status == 'active' && secRem > 0 && liveCamp['is_expired'] != true;
    final bool isWatching = liveCamp['is_watching'] == true;
    final String countdownText = status == 'pending_approval'
        ? 'PENDING ADMIN'
        : status == 'completed'
            ? 'CLOSED · SUCCESS'
            : status == 'rolled_back'
                ? 'CLOSED · REFUNDED'
                : secRem <= 0
                    ? 'WINDOW EXPIRED'
                    : '${secRem ~/ 86400}D ${(secRem % 86400) ~/ 3600}H ${(secRem % 3600) ~/ 60}M';

    return Scaffold(
      backgroundColor: _DT.bg,
      body: NestedScrollView(
        headerSliverBuilder: (context, _) => [
          SliverAppBar(
            expandedHeight: 165,
            pinned: true,
            backgroundColor: _DT.bg,
            elevation: 0,
            leading: IconButton(
              icon: Icon(Icons.arrow_back, color: _DT.text),
              onPressed: () => Navigator.pop(context),
            ),
            actions: [
              IconButton(
                icon: Icon(
                  isWatching ? Icons.notifications_active : Icons.notifications_none,
                  color: isWatching ? _DT.up : _DT.textMuted,
                  size: 20,
                ),
                tooltip: isWatching ? 'Mute Round Alerts' : 'Watch Round Alerts',
                onPressed: () async {
                  await ref.read(campaignActionProvider.notifier).toggleWatch(
                        campaignId: _campaignId,
                        watchingNow: isWatching,
                      );
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(isWatching ? 'Round alerts muted.' : 'Following round updates.'),
                        duration: const Duration(seconds: 2),
                      ),
                    );
                  }
                },
              ),
              IconButton(
                icon: Icon(Icons.refresh, color: _DT.textMuted, size: 20),
                onPressed: _refreshAll,
              ),
            ],
            flexibleSpace: FlexibleSpaceBar(
              titlePadding: const EdgeInsets.fromLTRB(52, 0, 16, 14),
              title: Text(
                liveCamp['title']?.toString() ?? 'Raise Round',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: GoogleFonts.outfit(color: _DT.text, fontWeight: FontWeight.w700, fontSize: 15),
              ),
              background: Container(
                padding: const EdgeInsets.fromLTRB(20, 64, 20, 48),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [AppTheme.darkCard, AppTheme.darkSurface],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    Row(
                      children: [
                        _MiniBadge((liveCamp['instrument_type'] ?? 'safe').toString().toUpperCase(), _DT.gold),
                        const SizedBox(width: 6),
                        if (_wsConnected) ...[
                          _MiniBadge('LIVE WS · $_activeViewers', _DT.up),
                          const SizedBox(width: 6),
                        ],
                        const Spacer(),
                        _MiniBadge(
                          countdownText,
                          status == 'completed' || windowOpen ? _DT.up : (status == 'rolled_back' ? _DT.down : _DT.warn),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
          SliverPersistentHeader(
            pinned: true,
            delegate: _StickyTabDelegate(
              TabBar(
                controller: _tabController,
                isScrollable: true,
                tabAlignment: TabAlignment.start,
                labelColor: _DT.gold,
                unselectedLabelColor: _DT.textDim,
                indicatorColor: _DT.gold,
                labelStyle: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700),
                tabs: const [
                  Tab(text: 'TERMS'),
                  Tab(text: 'DEAL ROOM'),
                  Tab(text: 'ALLOCATIONS'),
                  Tab(text: 'Q&A'),
                ],
              ),
            ),
          ),
        ],
        body: TabBarView(
          controller: _tabController,
          children: [
            _buildTermsTab(liveCamp, isOwner),
            _buildDealRoomTab(isOwner),
            _buildAllocationsTab(liveCamp, currentUserId, isOwner, isAdmin),
            _buildQaTab(isOwner),
          ],
        ),
      ),
      bottomNavigationBar: (windowOpen && !isOwner)
          ? SafeArea(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                decoration: BoxDecoration(
                  color: _DT.card,
                  border: Border(top: BorderSide(color: _DT.border)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'MIN TICKET ${_fmtInr(liveCamp['min_investment'])}',
                            style: GoogleFonts.jetBrainsMono(fontSize: 9, color: _DT.textDim),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Valuation ${_fmtInr(liveCamp['valuation'])}',
                            style: GoogleFonts.outfit(fontSize: 14, fontWeight: FontWeight.bold, color: _DT.text),
                          ),
                        ],
                      ),
                    ),
                    ElevatedButton(
                      onPressed: () => _showReserveSheet(liveCamp),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _DT.gold,
                        foregroundColor: AppTheme.onLime,
                        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                      child: Text(
                        'RESERVE SLOT',
                        style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ],
                ),
              ),
            )
          : null,
    );
  }

  Widget _buildTermsTab(Map<String, dynamic> camp, bool isOwner) {
    final double raised = (camp['amount_raised'] ?? 0).toDouble();
    final double goal = (camp['funding_goal'] ?? 1).toDouble();
    final double pct = goal > 0 ? (raised / goal).clamp(0.0, 1.0) : 0.0;
    final financials = (camp['financials'] as Map<String, dynamic>?) ?? {};
    final useOfFunds = (camp['use_of_funds'] as List<dynamic>?) ?? [];
    final tranches = (camp['tranches'] as List<dynamic>?) ?? [];
    final String status = (camp['status'] ?? 'pending_approval').toString();
    final settlementSummary = camp['settlement_summary'] as Map<String, dynamic>?;
    final List nextSteps = (settlementSummary?['next_steps'] as List<dynamic>?) ?? [];

    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 90),
      children: [
        if (status == 'pending_approval' || status == 'completed' || status == 'rolled_back' || status == 'rejected' || status == 'frozen') ...[
          Container(
            margin: const EdgeInsets.only(bottom: 14),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: (status == 'completed' ? _DT.up : (status == 'pending_approval' ? _DT.warn : _DT.down)).withOpacity(0.1),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: (status == 'completed' ? _DT.up : (status == 'pending_approval' ? _DT.warn : _DT.down)).withOpacity(0.45),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  status == 'pending_approval'
                      ? 'PENDING ADMIN APPROVAL — CLOCK STARTS ON APPROVAL'
                      : status == 'completed'
                          ? 'SUCCESSFUL ROUND CLOSE · THRESHOLD MET'
                          : status == 'rolled_back'
                              ? 'UNSUCCESSFUL CLOSE · ESCROW ROLLBACK & REFUNDS'
                              : status == 'frozen'
                                  ? 'COMPLIANCE FREEZE ACTIVE'
                                  : 'ROUND DECLINED BY COMPLIANCE',
                  style: GoogleFonts.jetBrainsMono(
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                    color: status == 'completed' ? _DT.up : (status == 'pending_approval' ? _DT.warn : _DT.down),
                  ),
                ),
                if (nextSteps.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  ...nextSteps.map(
                    (step) => Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Text('• $step', style: GoogleFonts.inter(fontSize: 11.5, color: _DT.textMuted, height: 1.4)),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
        _SectionCard(
          title: 'INVESTMENT THESIS',
          child: Text(
            camp['description']?.toString() ?? 'No thesis provided.',
            style: GoogleFonts.inter(fontSize: 13, color: _DT.textMuted, height: 1.55),
          ),
        ),
        const SizedBox(height: 14),
        _SectionCard(
          title: 'CAPITAL & ESCROW TERMS',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(child: _kv('SETTLED', _fmtInr(raised), color: _DT.up)),
                  Expanded(child: _kv('TARGET GOAL', _fmtInr(goal), color: _DT.gold)),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(child: _kv('VALUATION CAP', _fmtInr(camp['valuation']))),
                  Expanded(child: _kv('EQUITY', '${camp['equity_offered'] ?? 0}%')),
                ],
              ),
              const SizedBox(height: 14),
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(value: pct, minHeight: 6, color: _DT.up, backgroundColor: _DT.surface),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        _SectionCard(
          title: 'REPORTED FINANCIALS',
          child: Row(
            children: [
              Expanded(child: _kv('MRR', _fmtInr(financials['mrr']))),
              Expanded(child: _kv('BURN / MO', _fmtInr(financials['burn_rate']))),
              Expanded(child: _kv('RUNWAY', '${financials['runway_months'] ?? 0} mo')),
            ],
          ),
        ),
        const SizedBox(height: 14),
        if (useOfFunds.isNotEmpty)
          _SectionCard(
            title: 'USE OF FUNDS',
            child: Column(
              children: useOfFunds.map((raw) {
                final u = raw as Map<String, dynamic>;
                final p = (u['pct'] ?? 0).toDouble() / 100.0;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Column(
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Text(
                              (u['label'] ?? '').toString().toUpperCase(),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _DT.text),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text('${u['pct']}%', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _DT.gold)),
                        ],
                      ),
                      const SizedBox(height: 4),
                      LinearProgressIndicator(value: p.clamp(0.0, 1.0), minHeight: 4, color: _DT.gold, backgroundColor: _DT.surface),
                    ],
                  ),
                );
              }).toList(),
            ),
          ),
        const SizedBox(height: 14),
        if (tranches.isNotEmpty)
          _SectionCard(
            title: 'ESCROW RELEASE TRANCHES',
            child: Column(
              children: List.generate(tranches.length, (i) {
                final t = tranches[i] as Map<String, dynamic>;
                final tStatus = (t['status'] ?? 'locked').toString();
                return Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: _DT.surface,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: _DT.border),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(t['label']?.toString() ?? 'Milestone', style: GoogleFonts.inter(fontSize: 12.5, fontWeight: FontWeight.w600, color: _DT.text)),
                            const SizedBox(height: 2),
                            Text(tStatus.toUpperCase(), style: GoogleFonts.jetBrainsMono(fontSize: 9, color: tStatus == 'released' ? _DT.up : _DT.textDim)),
                          ],
                        ),
                      ),
                      Text('${t['pct']}%', style: GoogleFonts.jetBrainsMono(fontSize: 13, fontWeight: FontWeight.bold, color: _DT.gold)),
                    ],
                  ),
                );
              }),
            ),
          ),
      ],
    );
  }

  Widget _buildDealRoomTab(bool isOwner) {
    final roomAsync = ref.watch(dealRoomProvider(_campaignId));
    return roomAsync.when(
      loading: () => Center(child: CircularProgressIndicator(color: _DT.gold)),
      error: (err, _) => Center(child: Text('Error loading Deal Room: $err', style: GoogleFonts.inter(color: _DT.textMuted))),
      data: (room) {
        final bool unlocked = room['has_signed_nda'] == true;
        if (!unlocked) {
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              _SectionCard(
                title: 'MUTUAL NDA REQUIRED',
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Sign the confidentiality agreement to access ${room['company_name']}\'s quantitative underwriting scorecard and S3 compliance vault.',
                      style: GoogleFonts.inter(fontSize: 12.5, color: _DT.textMuted, height: 1.5),
                    ),
                    const SizedBox(height: 14),
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      activeColor: _DT.gold,
                      checkColor: Colors.white,
                      value: _ndaChecked,
                      onChanged: (v) => setState(() => _ndaChecked = v ?? false),
                      title: Text('I accept the Mutual NDA & Non-Circumvention terms', style: GoogleFonts.inter(fontSize: 12, color: _DT.text)),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _ndaNameCtrl,
                      style: GoogleFonts.inter(color: _DT.text, fontSize: 13),
                      decoration: InputDecoration(
                        labelText: 'Full Legal Name (e-Signature)',
                        labelStyle: GoogleFonts.inter(color: _DT.textMuted, fontSize: 12),
                        filled: true,
                        fillColor: _DT.surface,
                        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: _DT.border)),
                        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: _DT.gold)),
                      ),
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      height: 46,
                      child: ElevatedButton(
                        onPressed: _signingNda
                            ? null
                            : () async {
                                if (!_ndaChecked || _ndaNameCtrl.text.trim().length < 2) {
                                  ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Accept NDA and enter your legal name.')));
                                  return;
                                }
                                setState(() => _signingNda = true);
                                await ref.read(campaignActionProvider.notifier).signNda(
                                      campaignId: _campaignId,
                                      fullName: _ndaNameCtrl.text.trim(),
                                    );
                                if (mounted) setState(() => _signingNda = false);
                              },
                        style: ElevatedButton.styleFrom(backgroundColor: _DT.gold, foregroundColor: AppTheme.onLime, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
                        child: Text(_signingNda ? 'SIGNING...' : 'SIGN NDA & UNLOCK', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          );
        }

        final aiAsync = ref.watch(dealRoomAiReportProvider(_campaignId));
        final docs = (room['documents'] as List<dynamic>?) ?? [];

        return ListView(
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 90),
          children: [
            aiAsync.when(
              loading: () => const SizedBox.shrink(),
              error: (_, __) => const SizedBox.shrink(),
              data: (ai) => _SectionCard(
                title: 'UNDERWRITING SCORECARD',
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text('${ai['quality_score'] ?? 0}', style: GoogleFonts.jetBrainsMono(fontSize: 32, fontWeight: FontWeight.w800, color: _DT.gold)),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            ai['investment_summary']?.toString() ?? '',
                            style: GoogleFonts.inter(fontSize: 12, color: _DT.textMuted, height: 1.45),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(child: _kv('FINANCIAL', '${ai['financial_health_score'] ?? 0}/100', color: _DT.up)),
                        Expanded(child: _kv('GOVERNANCE', '${ai['governance_score'] ?? ai['fraud_detection_score'] ?? 0}/100')),
                        Expanded(child: _kv('RISK INDEX', '${ai['investment_risk_score'] ?? 0}%', color: _DT.warn)),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            _SectionCard(
              title: 'S3 DATA ROOM DOCUMENTS (${docs.length})',
              child: Column(
                children: docs.map((raw) {
                  final d = raw as Map<String, dynamic>;
                  final url = (d['url'] ?? '').toString();
                  return Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: _DT.surface, borderRadius: BorderRadius.circular(10), border: Border.all(color: _DT.border)),
                    child: Row(
                      children: [
                        Icon(Icons.description_outlined, size: 18, color: _DT.gold),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(d['name']?.toString() ?? 'Document', style: GoogleFonts.inter(fontSize: 12.5, fontWeight: FontWeight.w600, color: _DT.text)),
                              Text((d['category'] ?? 'diligence').toString().toUpperCase(), style: GoogleFonts.jetBrainsMono(fontSize: 8.5, color: _DT.textDim)),
                            ],
                          ),
                        ),
                        if (url.isNotEmpty)
                          TextButton(
                            onPressed: () => _openDocUrl(url),
                            child: Text('OPEN', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.bold, color: _DT.gold)),
                          )
                        else
                          Text('LOCKED', style: GoogleFonts.jetBrainsMono(fontSize: 9, color: _DT.down)),
                      ],
                    ),
                  );
                }).toList(),
              ),
            ),
          ],
        );
      },
    );
  }

  Future<void> _payAllocationWithRazorpay(Map<String, dynamic> alloc) async {
    final allocId = alloc['id']?.toString() ?? '';
    if (allocId.isEmpty) return;

    final order = await ref.read(campaignActionProvider.notifier).createAllocationRazorpayOrder(
          campaignId: _campaignId,
          allocationId: allocId,
        );
    if (order == null || !mounted) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to initialize Razorpay order.'), backgroundColor: _DT.down),
        );
      }
      return;
    }

    final user = ref.read(authProvider).user;
    final result = await RazorpayCheckoutSheet.open(
      context,
      keyId: (order['key_id'] ?? '').toString(),
      amountInPaise: (order['amount'] as num?)?.toInt(),
      orderId: (order['order_id'] ?? '').toString(),
      title: (order['company_name'] ?? 'FounderHQ Deal Settlement').toString(),
      description: 'Syndicate Allocation Settlement',
      prefillName: user?['name']?.toString(),
      prefillEmail: user?['email']?.toString(),
    );

    if (result == null || !mounted) return;

    final ok = await ref.read(campaignActionProvider.notifier).verifyAllocationRazorpay(
          campaignId: _campaignId,
          allocationId: allocId,
          orderId: result.orderId ?? (order['order_id'] ?? '').toString(),
          paymentId: result.paymentId,
          signature: result.signature,
        );
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(ok ? 'Allocation settled via Razorpay!' : 'Signature verification failed.'),
          backgroundColor: ok ? _DT.up : _DT.down,
        ),
      );
    }
  }

  Future<void> _payAllocationWithUpiApp(Map<String, dynamic> alloc) async {
    final allocId = alloc['id']?.toString() ?? '';
    final amt = (alloc['amount'] as num?)?.toDouble() ?? 0.0;
    if (allocId.isEmpty || amt <= 0) return;

    final refId = 'upi_alloc_${DateTime.now().millisecondsSinceEpoch}';
    final upiRes = await UpiAppLauncher.pay(
      context,
      amount: amt,
      referenceId: refId,
      transactionNote: 'FounderHQ Allocation ${widget.campaign['title'] ?? ''}'.trim(),
    );
    if (!mounted) return;
    if (!upiRes.succeeded) {
      if (!upiRes.cancelled && (upiRes.errorMessage ?? '').isNotEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(upiRes.errorMessage!), backgroundColor: _DT.down),
        );
      }
      return;
    }

    final backendRes = await ref.read(campaignActionProvider.notifier).payAllocationWithUPI(
          campaignId: _campaignId,
          allocationId: allocId,
          referenceId: upiRes.referenceId,
          txnId: upiRes.txnId,
          appName: upiRes.appName,
          upiVerified: upiRes.verifiedSdk,
        );
    if (!mounted) return;
    if (backendRes != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text((backendRes['message'] ?? 'UPI payment submitted.').toString()),
          backgroundColor: _DT.up,
        ),
      );
    } else {
      final err = ref.read(campaignActionProvider).error;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('UPI confirmation failed: ${err ?? "Unknown error"}'), backgroundColor: _DT.down),
      );
    }
  }

  Widget _buildAllocationsTab(Map<String, dynamic> camp, String currentUserId, bool isOwner, bool isAdmin) {
    final allocAsync = ref.watch(allocationsProvider(_campaignId));
    return allocAsync.when(
      loading: () => Center(child: CircularProgressIndicator(color: _DT.gold)),
      error: (err, _) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text('Sign the NDA in Deal Room to view allocations.', style: GoogleFonts.inter(color: _DT.textMuted)),
        ),
      ),
      data: (data) {
        final List items = (data['allocations'] as List<dynamic>?) ?? [];
        return ListView(
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 90),
          children: [
            _SectionCard(
              title: 'POOL UTILIZATION',
              child: Row(
                children: [
                  Expanded(child: _kv('RESERVED', _fmtInr(data['total_reserved']), color: _DT.gold)),
                  Expanded(child: _kv('SETTLED', _fmtInr(data['total_settled']), color: _DT.up)),
                  Expanded(child: _kv('REMAINING', _fmtInr(data['remaining_allocation']))),
                ],
              ),
            ),
            const SizedBox(height: 14),
            if (items.isEmpty)
              Center(
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 32),
                  child: Text('No allocations reserved yet.', style: GoogleFonts.inter(color: _DT.textDim, fontSize: 12)),
                ),
              )
            else
              ...items.map((raw) {
                final a = raw as Map<String, dynamic>;
                final isSelf = a['investor_id']?.toString() == currentUserId;
                final st = (a['status'] ?? 'soft_commitment').toString();
                return Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: _DT.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: _DT.border)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(a['investor_name']?.toString() ?? 'Investor', style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.bold, color: _DT.text)),
                          ),
                          _MiniBadge(
                            st.replaceAll('_', ' ').toUpperCase(),
                            st == 'completed'
                                ? _DT.up
                                : (st == 'refund_pending' || st == 'refunded')
                                    ? _DT.down
                                    : st == 'funds_pending'
                                        ? _DT.warn
                                        : _DT.gold,
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        '${_fmtInr(a['amount'])} · ${a['implied_equity_pct'] ?? 0}% indicative',
                        style: GoogleFonts.jetBrainsMono(fontSize: 11, color: _DT.textMuted),
                      ),
                      if (a['refund_reference'] != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          'Refund Ref: ${a['refund_reference']}',
                          style: GoogleFonts.jetBrainsMono(fontSize: 10, color: _DT.down),
                        ),
                      ],
                      if (isSelf && st != 'completed' && st != 'cancelled' && st != 'refund_pending' && st != 'refunded') ...[
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: ElevatedButton(
                                onPressed: () => _payAllocationWithUpiApp(a),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: AppTheme.limeVolt,
                                  foregroundColor: AppTheme.onLime,
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                                ),
                                child: Text('UPI APP', style: GoogleFonts.plusJakartaSans(fontSize: 10.5, fontWeight: FontWeight.w700)),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: OutlinedButton(
                                onPressed: () => _payAllocationWithRazorpay(a),
                                style: OutlinedButton.styleFrom(
                                  side: BorderSide(color: _DT.gold),
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                                ),
                                child: Text('RAZORPAY', style: GoogleFonts.plusJakartaSans(fontSize: 10, color: _DT.gold, fontWeight: FontWeight.w700)),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: OutlinedButton(
                                onPressed: () => _showWireSheet(a),
                                style: OutlinedButton.styleFrom(
                                  side: BorderSide(color: _DT.border),
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                                ),
                                child: Text('WIRE', style: GoogleFonts.plusJakartaSans(fontSize: 10, color: _DT.textMuted, fontWeight: FontWeight.w700)),
                              ),
                            ),
                            if (st == 'soft_commitment') ...[
                              const SizedBox(width: 2),
                              IconButton(
                                icon: Icon(Icons.delete_outline, color: _DT.down, size: 18),
                                onPressed: () => ref.read(campaignActionProvider.notifier).cancelAllocation(
                                      campaignId: _campaignId,
                                      allocationId: a['id'].toString(),
                                    ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ],
                  ),
                );
              }),
          ],
        );
      },
    );
  }

  Widget _buildQaTab(bool isOwner) {
    final roomAsync = ref.watch(dealRoomProvider(_campaignId));
    return roomAsync.when(
      loading: () => Center(child: CircularProgressIndicator(color: _DT.gold)),
      error: (_, __) => Center(child: Text('Sign NDA to access Q&A.', style: GoogleFonts.inter(color: _DT.textMuted))),
      data: (room) {
        if (room['has_signed_nda'] != true) {
          return Center(child: Text('Sign the NDA in the Deal Room tab first.', style: GoogleFonts.inter(color: _DT.textMuted)));
        }
        final List questions = (room['questions'] as List<dynamic>?) ?? [];
        return Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.all(18),
                children: questions.isEmpty
                    ? [Center(child: Text('No diligence questions yet.', style: GoogleFonts.inter(color: _DT.textDim)))]
                    : questions.map((raw) {
                        final q = raw as Map<String, dynamic>;
                        return Container(
                          margin: const EdgeInsets.only(bottom: 12),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(color: _DT.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: _DT.border)),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(q['question']?.toString() ?? '', style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w600, color: _DT.text)),
                              const SizedBox(height: 8),
                              if (q['answer'] != null)
                                Container(
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(color: _DT.surface, borderRadius: BorderRadius.circular(8)),
                                  child: Text(q['answer'].toString(), style: GoogleFonts.inter(fontSize: 12, color: _DT.up)),
                                )
                              else
                                Text('Awaiting founder response', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: _DT.warn)),
                            ],
                          ),
                        );
                      }).toList(),
              ),
            ),
            if (!isOwner)
              SafeArea(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 6, 16, 12),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _questionCtrl,
                          style: GoogleFonts.inter(color: _DT.text, fontSize: 13),
                          decoration: InputDecoration(
                            hintText: 'Ask diligence question...',
                            hintStyle: GoogleFonts.inter(color: _DT.textDim, fontSize: 12),
                            filled: true,
                            fillColor: _DT.card,
                            contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: _DT.border)),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton(
                        onPressed: () async {
                          final txt = _questionCtrl.text.trim();
                          if (txt.isEmpty) return;
                          await ref.read(campaignActionProvider.notifier).askQuestion(campaignId: _campaignId, question: txt);
                          _questionCtrl.clear();
                        },
                        icon: Icon(Icons.send, color: _DT.gold),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _kv(String label, String val, {Color? color}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: GoogleFonts.jetBrainsMono(fontSize: 8.5, color: _DT.textDim)),
        const SizedBox(height: 3),
        Text(val, style: GoogleFonts.jetBrainsMono(fontSize: 13.5, fontWeight: FontWeight.w700, color: color ?? _DT.text)),
      ],
    );
  }
}

class _SectionCard extends StatelessWidget {
  final String title;
  final Widget child;
  const _SectionCard({required this.title, required this.child});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: _DT.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: _DT.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: _DT.gold, letterSpacing: 1.0)),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }
}

class _MiniBadge extends StatelessWidget {
  final String text;
  final Color color;
  const _MiniBadge(this.text, this.color);

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: color.withOpacity(0.12),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withOpacity(0.35)),
      ),
      child: Text(text, style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: color)),
    );
  }
}

class _StickyTabDelegate extends SliverPersistentHeaderDelegate {
  final TabBar tabBar;
  _StickyTabDelegate(this.tabBar);

  @override
  double get minExtent => tabBar.preferredSize.height;
  @override
  double get maxExtent => tabBar.preferredSize.height;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    return Container(color: _DT.bg, child: tabBar);
  }

  @override
  bool shouldRebuild(covariant _StickyTabDelegate oldDelegate) => false;
}

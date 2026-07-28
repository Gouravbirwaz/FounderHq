import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/campaign_provider.dart';
import '../../shared/glass_card.dart';

class CampaignDetailView extends ConsumerStatefulWidget {
  final Map<String, dynamic> campaign;

  const CampaignDetailView({Key? key, required this.campaign}) : super(key: key);

  @override
  ConsumerState<CampaignDetailView> createState() => _CampaignDetailViewState();
}

class _CampaignDetailViewState extends ConsumerState<CampaignDetailView> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final _amountController = TextEditingController();
  bool _isSubmitting = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    _amountController.dispose();
    super.dispose();
  }

  Color _getStatusColor(String status) {
    switch (status.toLowerCase()) {
      case 'active':
        return Colors.greenAccent;
      case 'completed':
        return Colors.blueAccent;
      case 'pending_approval':
        return Colors.amberAccent;
      case 'rolled_back':
        return Colors.redAccent;
      case 'frozen':
        return Colors.purpleAccent;
      default:
        return const Color(0xFFA1A1AA);
    }
  }

  void _showInvestModal(double userCashBalance) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) {
        final bottomInset = MediaQuery.of(context).viewInsets.bottom;
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Container(
              padding: EdgeInsets.fromLTRB(24, 24, 24, 24 + bottomInset),
              decoration: const BoxDecoration(
                color: Color(0xFF0C0C0E),
                borderRadius: BorderRadius.vertical(top: Radius.circular(32)),
                border: Border(top: BorderSide(color: Color(0xFF1E1E22), width: 1.5)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      height: 4,
                      width: 40,
                      decoration: BoxDecoration(
                        color: const Color(0xFF1E1E22),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),
                  Text(
                    'Commit Investment',
                    style: GoogleFonts.outfit(
                      fontSize: 20,
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Available Cash: ₹${userCashBalance.toStringAsFixed(2)}',
                    style: GoogleFonts.inter(fontSize: 12, color: const Color(0xFFA1A1AA)),
                  ),
                  const SizedBox(height: 20),
                  Container(
                    decoration: BoxDecoration(
                      color: const Color(0xFF121214),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: const Color(0xFF1E1E22)),
                    ),
                    child: TextField(
                      controller: _amountController,
                      keyboardType: TextInputType.number,
                      style: GoogleFonts.inter(color: Colors.white, fontSize: 14),
                      decoration: InputDecoration(
                        labelText: 'Investment Amount (INR)',
                        labelStyle: GoogleFonts.inter(color: const Color(0xFFA1A1AA), fontSize: 13),
                        floatingLabelStyle: GoogleFonts.inter(color: Colors.white, fontWeight: FontWeight.bold),
                        border: InputBorder.none,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                        prefixText: '₹ ',
                        prefixStyle: GoogleFonts.inter(color: Colors.white, fontSize: 14),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  Container(
                    height: 52,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(16),
                      color: Colors.white,
                    ),
                    child: ElevatedButton(
                      onPressed: _isSubmitting ? null : () async {
                        final val = double.tryParse(_amountController.text.trim()) ?? 0.0;
                        if (val <= 0) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Please enter a valid investment amount')),
                          );
                          return;
                        }
                        if (val > userCashBalance) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Insufficient cash balance in your brokerage account.')),
                          );
                          return;
                        }

                        setModalState(() {
                          _isSubmitting = true;
                        });

                        final success = await ref.read(campaignActionProvider.notifier).invest(
                          campaignId: widget.campaign['_id'] ?? widget.campaign['id'],
                          amount: val,
                        );

                        if (mounted) {
                          setState(() {
                            _isSubmitting = false;
                          });
                          Navigator.pop(context);
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              backgroundColor: success ? Colors.green : Colors.redAccent,
                              content: Text(
                                success
                                    ? 'Investment Committed Successfully! Confirmation email generated.'
                                    : 'Failed to commit investment.',
                              ),
                            ),
                          );
                          if (success) {
                            Navigator.pop(context); // Go back to refresh detail list
                          }
                        }
                      },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: Colors.black,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                      ),
                      child: _isSubmitting
                          ? const SizedBox(
                              height: 20,
                              width: 20,
                              child: CircularProgressIndicator(color: Colors.black, strokeWidth: 2),
                            )
                          : Text(
                              'Confirm Investment Bidding',
                              style: GoogleFonts.inter(fontWeight: FontWeight.bold, fontSize: 14),
                            ),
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

  @override
  Widget build(BuildContext context) {
    final userState = ref.watch(authProvider);
    final user = userState.user ?? {};
    final double userCashBalance = (user['cash_balance'] ?? 0.0).toDouble();

    final status = (widget.campaign['status'] ?? 'pending').toString();
    final double raised = (widget.campaign['amount_raised'] ?? 0.0).toDouble();
    final double goal = (widget.campaign['funding_goal'] ?? 10000000.0).toDouble();
    double progress = goal > 0 ? raised / goal : 0;
    if (progress > 1.0) progress = 1.0;

    final shareholders = widget.campaign['shareholders'] as List<dynamic>? ?? [];
    final investments = widget.campaign['investments'] as List<dynamic>? ?? [];
    final documents = widget.campaign['documents'] as List<dynamic>? ?? [];
    final useOfFunds = widget.campaign['use_of_funds'] as List<dynamic>? ?? [];
    final tranches = widget.campaign['tranches'] as List<dynamic>? ?? [];

    final tractionMetrics = widget.campaign['traction_metrics'] as Map<String, dynamic>? ?? {};
    final stripe = tractionMetrics['stripe'] as Map<String, dynamic>? ?? {};
    final aws = tractionMetrics['aws'] as Map<String, dynamic>? ?? {};

    return Scaffold(
      backgroundColor: Colors.black,
      body: NestedScrollView(
        headerSliverBuilder: (context, innerBoxIsScrolled) {
          return [
            SliverAppBar(
              expandedHeight: 240.0,
              floating: false,
              pinned: true,
              backgroundColor: Colors.black,
              elevation: 0,
              leading: IconButton(
                icon: const Icon(Icons.arrow_back, color: Colors.white),
                onPressed: () => Navigator.pop(context),
              ),
              flexibleSpace: FlexibleSpaceBar(
                title: Text(
                  widget.campaign['title'] ?? 'Campaign Detail',
                  style: GoogleFonts.outfit(
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                    fontSize: 16,
                  ),
                ),
                centerTitle: false,
                background: Stack(
                  fit: StackFit.expand,
                  children: [
                    Container(
                      decoration: const BoxDecoration(
                        gradient: LinearGradient(
                          colors: [Color(0xFF8B5CF6), Color(0xFF06B6D4)],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                      ),
                    ),
                    Container(
                      color: Colors.black.withOpacity(0.4),
                    ),
                    Positioned(
                      bottom: 48,
                      left: 20,
                      right: 20,
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            decoration: BoxDecoration(
                              color: _getStatusColor(status).withOpacity(0.25),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: _getStatusColor(status)),
                            ),
                            child: Text(
                              status.toUpperCase(),
                              style: GoogleFonts.inter(
                                color: _getStatusColor(status),
                                fontWeight: FontWeight.bold,
                                fontSize: 9,
                                letterSpacing: 1.0,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          if (widget.campaign['vetting_badge'] == true || status.toLowerCase() == 'active')
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: Colors.greenAccent.withOpacity(0.2),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: Colors.greenAccent),
                              ),
                              child: Text(
                                'MCA VERIFIED',
                                style: GoogleFonts.inter(
                                  color: Colors.greenAccent,
                                  fontWeight: FontWeight.bold,
                                  fontSize: 9,
                                  letterSpacing: 1.0,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            SliverPersistentHeader(
              pinned: true,
              delegate: _SliverAppBarDelegate(
                TabBar(
                  controller: _tabController,
                  isScrollable: true,
                  tabAlignment: TabAlignment.start,
                  labelColor: Colors.white,
                  unselectedLabelColor: const Color(0xFFA1A1AA),
                  indicatorColor: Colors.white,
                  indicatorSize: TabBarIndicatorSize.tab,
                  labelStyle: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.bold),
                  tabs: const [
                    Tab(text: 'OVERVIEW'),
                    Tab(text: 'TRACTION'),
                    Tab(text: 'TEAM'),
                    Tab(text: 'VAULT'),
                  ],
                ),
              ),
            ),
          ];
        },
        body: TabBarView(
          controller: _tabController,
          children: [
            // OVERVIEW TAB
            SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  GlassCard(
                    padding: 20,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Campaign Pitch',
                          style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                        const SizedBox(height: 10),
                        Text(
                          widget.campaign['description'] ?? 'No description provided.',
                          style: GoogleFonts.inter(color: const Color(0xFFA1A1AA), fontSize: 13, height: 1.5),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  
                  // Funding Stats Card
                  GlassCard(
                    padding: 20,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Financial Progress',
                          style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                        const SizedBox(height: 16),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            _buildStatCell('Raised Bids', '₹${raised.toStringAsFixed(0)}'),
                            _buildStatCell('Funding Goal', '₹${goal.toStringAsFixed(0)}'),
                            _buildStatCell('Equity', '${widget.campaign['equity_offered']}%'),
                          ],
                        ),
                        const SizedBox(height: 16),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(4),
                          child: LinearProgressIndicator(
                            value: progress,
                            minHeight: 8,
                            color: Colors.white,
                            backgroundColor: Colors.white.withOpacity(0.08),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              '${(progress * 100).toStringAsFixed(1)}% Completed',
                              style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.white),
                            ),
                            if (widget.campaign['deadline'] != null)
                              Text(
                                'Ends: ${DateTime.parse(widget.campaign['deadline']).toLocal().toString().split(' ')[0]}',
                                style: GoogleFonts.inter(fontSize: 10, color: const Color(0xFFA1A1AA)),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),

                  // Use of Funds Card
                  GlassCard(
                    padding: 20,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Capital Use Allocations',
                          style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                        const SizedBox(height: 16),
                        useOfFunds.isNotEmpty
                            ? Column(
                                children: useOfFunds.map((uf) {
                                  final ufMap = uf as Map<String, dynamic>;
                                  final pct = (ufMap['pct'] ?? 0.0).toDouble() / 100.0;
                                  return Padding(
                                    padding: const EdgeInsets.only(bottom: 12.0),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            Text(
                                              (ufMap['label'] ?? '').toString().toUpperCase(),
                                              style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.white),
                                            ),
                                            Text(
                                              '${ufMap['pct']}%',
                                              style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.bold, color: const Color(0xFFA1A1AA)),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 4),
                                        ClipRRect(
                                          borderRadius: BorderRadius.circular(3),
                                          child: LinearProgressIndicator(
                                            value: pct,
                                            minHeight: 6,
                                            color: Colors.white,
                                            backgroundColor: Colors.white.withOpacity(0.08),
                                          ),
                                        ),
                                      ],
                                    ),
                                  );
                                }).toList(),
                              )
                            : Text('No use of funds listed.', style: GoogleFonts.inter(color: const Color(0xFFA1A1AA), fontSize: 12)),
                      ],
                    ),
                  ),
                  const SizedBox(height: 80), // bottom spacing for CTA
                ],
              ),
            ),

            // TRACTION TAB
            SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // KPI Bento Row
                  Row(
                    children: [
                      Expanded(
                        child: GlassCard(
                          padding: 16,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'STRIPE MRR',
                                style: GoogleFonts.inter(fontSize: 8, fontWeight: FontWeight.bold, color: const Color(0xFFA1A1AA), letterSpacing: 0.5),
                              ),
                              const SizedBox(height: 10),
                              stripe['connected'] == true
                                  ? Text(
                                      '₹${(stripe['mrr'] ?? 0.0).toStringAsFixed(0)}',
                                      style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w900, color: Colors.white),
                                    )
                                  : Text(
                                      'Offline',
                                      style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w900, color: const Color(0xFF71717A)),
                                    ),
                              const SizedBox(height: 4),
                              Text(
                                stripe['connected'] == true ? 'Live data feed' : 'No link established',
                                style: GoogleFonts.inter(fontSize: 10, color: const Color(0xFF71717A)),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: GlassCard(
                          padding: 16,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'AWS NODES',
                                style: GoogleFonts.inter(fontSize: 8, fontWeight: FontWeight.bold, color: const Color(0xFFA1A1AA), letterSpacing: 0.5),
                              ),
                              const SizedBox(height: 10),
                              aws['connected'] == true
                                  ? Text(
                                      '${aws['instances'] ?? 0} Nodes',
                                      style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w900, color: Colors.white),
                                    )
                                  : Text(
                                      'Offline',
                                      style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w900, color: const Color(0xFF71717A)),
                                    ),
                              const SizedBox(height: 4),
                              Text(
                                aws['connected'] == true ? 'Instance checks OK' : 'No link established',
                                style: GoogleFonts.inter(fontSize: 10, color: const Color(0xFF71717A)),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  // Milestone Tranches list
                  GlassCard(
                    padding: 20,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Milestone Release Tranches',
                          style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                        const SizedBox(height: 16),
                        tranches.isNotEmpty
                            ? Column(
                                children: tranches.map((t) {
                                  final tMap = t as Map<String, dynamic>;
                                  final tStatus = (tMap['status'] ?? 'locked').toString();

                                  IconData statusIcon = Icons.lock_outline;
                                  Color statusColor = const Color(0xFF71717A);
                                  if (tStatus == 'released') {
                                    statusIcon = Icons.check_circle_outline;
                                    statusColor = Colors.greenAccent;
                                  } else if (tStatus == 'pending_review') {
                                    statusIcon = Icons.hourglass_empty;
                                    statusColor = Colors.amberAccent;
                                  }

                                  return Container(
                                    margin: const EdgeInsets.only(bottom: 12),
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF121214),
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(color: const Color(0xFF1E1E22)),
                                    ),
                                    child: Row(
                                      children: [
                                        Icon(statusIcon, color: statusColor, size: 20),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                tMap['label'] ?? 'Milestone Title',
                                                style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.bold, color: Colors.white),
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                'Status: ${tStatus.toUpperCase()}',
                                                style: GoogleFonts.inter(fontSize: 10, color: statusColor, fontWeight: FontWeight.bold),
                                              ),
                                            ],
                                          ),
                                        ),
                                        Text(
                                          '${tMap['pct']}%',
                                          style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.w900, color: Colors.white),
                                        ),
                                      ],
                                    ),
                                  );
                                }).toList(),
                              )
                            : Text('No milestone tranches configured.', style: GoogleFonts.inter(color: const Color(0xFFA1A1AA), fontSize: 12)),
                      ],
                    ),
                  ),
                  const SizedBox(height: 80),
                ],
              ),
            ),

            // TEAM TAB
            SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  GlassCard(
                    padding: 20,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Board & Shareholders',
                          style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                        const SizedBox(height: 16),
                        shareholders.isNotEmpty
                            ? Column(
                                children: shareholders.map((sh) {
                                  final shMap = sh as Map<String, dynamic>;
                                  final equityVal = (shMap['equity'] ?? 0.0).toDouble() / 100.0;
                                  return Container(
                                    margin: const EdgeInsets.only(bottom: 12),
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF121214),
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(color: const Color(0xFF1E1E22)),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.stretch,
                                      children: [
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  shMap['name'] ?? 'Stakeholder',
                                                  style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.bold, color: Colors.white),
                                                ),
                                                const SizedBox(height: 2),
                                                Text(
                                                  shMap['role'] ?? 'Member',
                                                  style: GoogleFonts.inter(fontSize: 10, color: const Color(0xFFA1A1AA)),
                                                ),
                                              ],
                                            ),
                                            Text(
                                              '${shMap['equity']}%',
                                              style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 8),
                                        ClipRRect(
                                          borderRadius: BorderRadius.circular(2),
                                          child: LinearProgressIndicator(
                                            value: equityVal,
                                            minHeight: 4,
                                            color: Colors.white,
                                            backgroundColor: Colors.white.withOpacity(0.04),
                                          ),
                                        ),
                                      ],
                                    ),
                                  );
                                }).toList(),
                              )
                            : Text('No shareholders listed.', style: GoogleFonts.inter(color: const Color(0xFFA1A1AA), fontSize: 12)),
                      ],
                    ),
                  ),
                  const SizedBox(height: 80),
                ],
              ),
            ),

            // VAULT DOCS TAB
            SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  GlassCard(
                    padding: 20,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Document Vault Registry',
                          style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                        const SizedBox(height: 16),
                        documents.isNotEmpty
                            ? Column(
                                children: documents.map((doc) {
                                  final docMap = doc as Map<String, dynamic>;
                                  final isLocked = docMap['locked'] == true;

                                  return Container(
                                    margin: const EdgeInsets.only(bottom: 10),
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF121214),
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(color: const Color(0xFF1E1E22)),
                                    ),
                                    child: Row(
                                      children: [
                                        Icon(
                                          isLocked ? Icons.lock_outline : Icons.file_present_outlined,
                                          color: isLocked ? const Color(0xFF71717A) : Colors.white,
                                          size: 20,
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                docMap['name'] ?? 'Compliance Doc',
                                                style: GoogleFonts.inter(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.bold,
                                                  color: isLocked ? const Color(0xFF71717A) : Colors.white,
                                                ),
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                isLocked ? 'Accredited Investors Only' : 'Vetted Public Doc',
                                                style: GoogleFonts.inter(fontSize: 9, color: const Color(0xFFA1A1AA)),
                                              ),
                                            ],
                                          ),
                                        ),
                                        isLocked
                                            ? Text(
                                                'LOCKED',
                                                style: GoogleFonts.inter(fontSize: 9, color: const Color(0xFF71717A), fontWeight: FontWeight.bold),
                                              )
                                            : TextButton(
                                                onPressed: () {
                                                  ScaffoldMessenger.of(context).showSnackBar(
                                                    SnackBar(content: Text('Downloading ${docMap['name']}...')),
                                                  );
                                                },
                                                style: TextButton.styleFrom(
                                                  padding: EdgeInsets.zero,
                                                  minimumSize: Size.zero,
                                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                                ),
                                                child: Text(
                                                  'DOWNLOAD',
                                                  style: GoogleFonts.inter(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.bold,
                                                    color: Colors.white,
                                                    decoration: TextDecoration.underline,
                                                  ),
                                                ),
                                              ),
                                      ],
                                    ),
                                  );
                                }).toList(),
                              )
                            : Text('No compliance documents uploaded.', style: GoogleFonts.inter(color: const Color(0xFFA1A1AA), fontSize: 12)),
                      ],
                    ),
                  ),
                  const SizedBox(height: 80),
                ],
              ),
            ),
          ],
        ),
      ),
      bottomSheet: status.toLowerCase() == 'active'
          ? Container(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              decoration: const BoxDecoration(
                color: Color(0xFF0C0C0E),
                border: Border(top: BorderSide(color: Color(0xFF1E1E22), width: 1.5)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'ACC BAL: ₹${userCashBalance.toStringAsFixed(0)}',
                          style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.bold, color: const Color(0xFFA1A1AA)),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Escrow Investment Bids',
                          style: GoogleFonts.outfit(fontSize: 13, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  SizedBox(
                    height: 48,
                    child: ElevatedButton(
                      onPressed: () => _showInvestModal(userCashBalance),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: Colors.black,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        padding: const EdgeInsets.symmetric(horizontal: 24),
                      ),
                      child: Text(
                        'Invest Capital',
                        style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
                ],
              ),
            )
          : null,
    );
  }

  Widget _buildStatCell(String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: GoogleFonts.inter(fontSize: 10, color: const Color(0xFFA1A1AA), fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 4),
        Text(
          value,
          style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
        ),
      ],
    );
  }
}

class _SliverAppBarDelegate extends SliverPersistentHeaderDelegate {
  final TabBar _tabBar;

  _SliverAppBarDelegate(this._tabBar);

  @override
  double get minExtent => _tabBar.preferredSize.height;
  @override
  double get maxExtent => _tabBar.preferredSize.height;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    return Container(
      color: Colors.black,
      child: _tabBar,
    );
  }

  @override
  bool shouldRebuild(_SliverAppBarDelegate oldDelegate) {
    return false;
  }
}

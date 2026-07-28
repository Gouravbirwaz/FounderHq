import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/fundraise_provider.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../services/fundraise_socket_service.dart';

class FundraiseLiveSessionView extends ConsumerStatefulWidget {
  final String sessionId;
  const FundraiseLiveSessionView({Key? key, required this.sessionId}) : super(key: key);

  @override
  ConsumerState<FundraiseLiveSessionView> createState() => _FundraiseLiveSessionViewState();
}

class _FundraiseLiveSessionViewState extends ConsumerState<FundraiseLiveSessionView> {
  late final FundraiseSocketService _socketService;
  final List<StreamSubscription> _subscriptions = [];
  
  // Local reactive states
  int _viewerCount = 1;
  double _totalPledged = 0.0;
  String _sessionStatus = 'live';
  List<Map<String, dynamic>> _pledgeFeed = [];
  
  // Form controllers
  final _pledgeController = TextEditingController();
  bool _isPledging = false;
  Map<String, dynamic>? _sessionData;

  @override
  void initState() {
    super.initState();
    _socketService = FundraiseSocketService();
    _initSocketAndData();
  }

  void _initSocketAndData() async {
    // 1. Fetch initial details
    try {
      final initialData = await ref.read(fundraiseSessionDetailProvider(widget.sessionId).future);
      setState(() {
        _sessionData = initialData;
        _totalPledged = (initialData['total_pledged'] ?? 0.0).toDouble();
        _sessionStatus = initialData['status']?.toString() ?? 'live';
      });
    } catch (e) {
      print("Error fetching initial session details: $e");
    }

    // 2. Connect WebSocket
    await _socketService.connect(widget.sessionId);

    // 3. Listen to streams
    _subscriptions.add(_socketService.investorCountStream.listen((count) {
      if (mounted) {
        setState(() => _viewerCount = count);
      }
    }));

    _subscriptions.add(_socketService.pledgeCreatedStream.listen((data) {
      if (mounted) {
        setState(() {
          _totalPledged = (data['total_pledged'] ?? _totalPledged).toDouble();
          _pledgeFeed.insert(0, {
            'type': 'pledge',
            'name': data['investor_name'] ?? 'Anonymous Investor',
            'amount': data['amount'],
            'time': DateTime.now(),
          });
        });
      }
    }));

    _subscriptions.add(_socketService.pledgeCancelledStream.listen((data) {
      if (mounted) {
        setState(() {
          _totalPledged = (data['total_pledged'] ?? _totalPledged).toDouble();
          _pledgeFeed.insert(0, {
            'type': 'cancel',
            'name': 'Pledge retracted',
            'amount': data['amount'],
            'time': DateTime.now(),
          });
        });
      }
    }));

    _subscriptions.add(_socketService.sessionStatusStream.listen((status) {
      if (mounted) {
        setState(() => _sessionStatus = status);
      }
    }));
  }

  @override
  void dispose() {
    for (var sub in _subscriptions) {
      sub.cancel();
    }
    _socketService.disconnect(widget.sessionId);
    _socketService.dispose();
    _pledgeController.dispose();
    super.dispose();
  }

  void _submitPledge(double amount) async {
    if (amount <= 0) return;
    setState(() => _isPledging = true);
    final response = await ref.read(fundraiseActionProvider.notifier).makePledge(widget.sessionId, amount);
    setState(() => _isPledging = false);
    
    if (response != null && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          backgroundColor: Colors.white,
          content: Text('Pledge pre-authorization hold successful! (Stripe Test)', style: TextStyle(color: Colors.black, fontWeight: FontWeight.bold)),
        ),
      );
      _pledgeController.clear();
    } else if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to make pledge: ${ref.read(fundraiseActionProvider).error ?? "Authentication required"}')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final user = authState.user;
    final userId = user?['id']?.toString();
    final isOwner = _sessionData != null && _sessionData!['venture_user_id']?.toString() == userId;
    
    final hardCap = _sessionData != null ? (_sessionData!['funding_goal_hard_cap'] ?? 1.0).toDouble() : 1.0;
    final softCap = _sessionData != null ? (_sessionData!['funding_goal_soft_cap'] ?? 1.0).toDouble() : 1.0;
    final progressPct = (hardCap > 0 ? _totalPledged / hardCap : 0.0).clamp(0.0, 1.0);

    return Scaffold(
      backgroundColor: AppTheme.charcoal,
      appBar: AppBar(
        backgroundColor: Colors.black,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(_sessionData?['company_name'] ?? 'Live Pitch', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
            Row(
              children: [
                Container(
                  width: 6,
                  height: 6,
                  decoration: BoxDecoration(
                    color: _sessionStatus == 'live' ? Colors.redAccent : Colors.grey,
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 6),
                Text(
                  _sessionStatus == 'live' ? 'LIVE SESSION' : 'ROUND CLOSED',
                  style: TextStyle(color: _sessionStatus == 'live' ? Colors.redAccent : Colors.grey, fontSize: 9, fontWeight: FontWeight.bold),
                ),
              ],
            ),
          ],
        ),
        actions: [
          Row(
            children: [
              const Icon(Icons.remove_red_eye_outlined, size: 16, color: Color(0xFFA1A1AA)),
              const SizedBox(width: 6),
              Text('$_viewerCount Watching', style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 12)),
              const SizedBox(width: 16),
            ],
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Mock Video presentation stream
          AspectRatio(
            aspectRatio: 16 / 9,
            child: Container(
              color: Colors.black,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  // Visualizer effect / looping lines
                  const Center(
                    child: Icon(Icons.slideshow, size: 64, color: Colors.white24),
                  ),
                  Positioned(
                    top: 12,
                    left: 12,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.black.withOpacity(0.6),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        _sessionData?['round_type']?.toString().toUpperCase() ?? 'EQUITY ROUND',
                        style: const TextStyle(color: Colors.cyanAccent, fontSize: 9, fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
                  Positioned(
                    bottom: 12,
                    right: 12,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.black.withOpacity(0.6),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: const Text(
                        'Pitch Deck Slide 1 of 8',
                        style: TextStyle(color: Colors.white70, fontSize: 10),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),

          // Progress bar & total raised panel
          Container(
            padding: const EdgeInsets.all(20),
            color: const Color(0xFF0C0C0E),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('₹${_totalPledged.toStringAsFixed(0)}', style: GoogleFonts.inter(fontSize: 22, fontWeight: FontWeight.bold, color: Colors.greenAccent)),
                    Text('Soft Cap Goal: ₹${softCap.toStringAsFixed(0)}', style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 11)),
                  ],
                ),
                const SizedBox(height: 12),
                LinearProgressIndicator(
                  value: progressPct,
                  minHeight: 6,
                  color: _totalPledged >= softCap ? Colors.greenAccent : Colors.cyanAccent,
                  backgroundColor: Colors.white10,
                ),
              ],
            ),
          ),

          // Pledges scrolling log feed
          Expanded(
            child: Container(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'LIVE ROUND STREAM',
                    style: TextStyle(color: Color(0xFFA1A1AA), fontWeight: FontWeight.bold, fontSize: 11, letterSpacing: 0.5),
                  ),
                  const SizedBox(height: 12),
                  Expanded(
                    child: _pledgeFeed.isEmpty
                        ? const Center(
                            child: Text(
                              'Waiting for pledges...\nAuthorizations happen live in real-time.',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: Colors.white24, fontSize: 12),
                            ),
                          )
                        : ListView.builder(
                            itemCount: _pledgeFeed.length,
                            itemBuilder: (context, index) {
                              final item = _pledgeFeed[index];
                              final isCancel = item['type'] == 'cancel';
                              return Container(
                                margin: const EdgeInsets.only(bottom: 10),
                                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                                decoration: BoxDecoration(
                                  color: isCancel 
                                      ? Colors.red.withOpacity(0.04) 
                                      : Colors.white.withOpacity(0.02),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(
                                    color: isCancel 
                                        ? Colors.redAccent.withOpacity(0.1) 
                                        : Colors.white.withOpacity(0.04),
                                  ),
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Row(
                                      children: [
                                        Icon(
                                          isCancel ? Icons.remove_circle_outline : Icons.check_circle_outline,
                                          color: isCancel ? Colors.redAccent : Colors.greenAccent,
                                          size: 16,
                                        ),
                                        const SizedBox(width: 8),
                                        Text(
                                          item['name'],
                                          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w500, fontSize: 13),
                                        ),
                                      ],
                                    ),
                                    Text(
                                      '${isCancel ? "-" : "+"} ₹${item['amount'].toStringAsFixed(0)}',
                                      style: TextStyle(
                                        color: isCancel ? Colors.redAccent : Colors.greenAccent,
                                        fontWeight: FontWeight.bold,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                  ),
                ],
              ),
            ),
          ),

          // Bottom Quick Pledge input area (only if round is live and user is not owner)
          if (_sessionStatus == 'live') ...[
            if (isOwner)
              Container(
                color: const Color(0xFF0C0C0E),
                padding: const EdgeInsets.all(24),
                child: const Center(
                  child: Text(
                    'You are presenting this live pitch. Investors are pledging in real time.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Colors.white54, fontStyle: FontStyle.italic, fontSize: 13),
                  ),
                ),
              )
            else
              Container(
                color: const Color(0xFF0C0C0E),
                padding: EdgeInsets.only(
                  left: 20, 
                  right: 20, 
                  bottom: MediaQuery.of(context).viewInsets.bottom + 24, 
                  top: 16
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Preset Quick Pledge buttons
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        _buildPresetButton(10000, '₹10K'),
                        _buildPresetButton(50000, '₹50K'),
                        _buildPresetButton(100000, '₹1L'),
                        _buildPresetButton(500000, '₹5L'),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _pledgeController,
                            keyboardType: TextInputType.number,
                            style: const TextStyle(color: Colors.white, fontSize: 14),
                            decoration: InputDecoration(
                              hintText: 'Enter custom pledge amount (₹)',
                              hintStyle: const TextStyle(color: Colors.white24, fontSize: 13),
                              filled: true,
                              fillColor: Colors.black,
                              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF1E1E22))),
                              focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Colors.cyan)),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        ElevatedButton(
                          onPressed: _isPledging 
                              ? null 
                              : () {
                                  final amount = double.tryParse(_pledgeController.text) ?? 0.0;
                                  if (amount > 0) {
                                    _submitPledge(amount);
                                  }
                                },
                          style: ElevatedButton.styleFrom(
                            backgroundColor: Colors.green,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: _isPledging 
                              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                              : const Text('PLEDGE', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
          ] else ...[
            Container(
              color: const Color(0xFF0C0C0E),
              padding: const EdgeInsets.all(24),
              child: const Center(
                child: Text(
                  'This fundraising session has concluded.',
                  style: TextStyle(color: Colors.white30, fontWeight: FontWeight.bold),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildPresetButton(double val, String label) {
    return GestureDetector(
      onTap: () => _pledgeController.text = val.toStringAsFixed(0),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        decoration: BoxDecoration(
          color: Colors.white.withOpacity(0.04),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: Colors.white.withOpacity(0.08)),
        ),
        child: Text(
          label,
          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 11),
        ),
      ),
    );
  }
}

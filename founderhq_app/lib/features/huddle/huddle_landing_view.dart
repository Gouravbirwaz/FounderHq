import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:dio/dio.dart';
import 'dart:async';
import 'package:url_launcher/url_launcher.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:upi_india/upi_india.dart';
import '../../core/theme/app_theme.dart';
import '../../core/huddle_client.dart';
import '../../core/api_client.dart';
import '../../core/providers/market_provider.dart';
import '../../core/providers/auth_provider.dart';
import 'huddle_room_view.dart';
import 'schedule_huddle_view.dart';
import 'payment_success_view.dart';
import '../../shared/custom_bottom_sheet.dart';
import '../../shared/glass_card.dart';

class HuddleLandingView extends ConsumerStatefulWidget {
  const HuddleLandingView({Key? key}) : super(key: key);

  @override
  ConsumerState<HuddleLandingView> createState() => _HuddleLandingViewState();
}

class _HuddleLandingViewState extends ConsumerState<HuddleLandingView> {
  bool _isLoading = false;
  List<dynamic> _bookings = [];
  List<dynamic> _notifications = [];
  Timer? _pollerTimer;
  double _vaultBalance = 0.0;

  @override
  void initState() {
    super.initState();
    _pollerTimer = Timer.periodic(const Duration(seconds: 12), (timer) {
      if (mounted) {
        _fetchBookingsSilently();
        _fetchNotifications();
      }
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _fetchBookings();
      _fetchNotifications();
      _fetchBalance();
    });
  }

  @override
  void dispose() {
    _pollerTimer?.cancel();
    super.dispose();
  }

  Future<void> _fetchBalance() async {
    // Vault balance retired
  }

  Future<void> _fetchBookings() async {
    setState(() => _isLoading = true);
    await _fetchBookingsSilently();
    setState(() => _isLoading = false);
  }

  Future<void> _fetchBookingsSilently() async {
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.get('/api/v1/huddle/bookings');
      if (mounted) {
        setState(() {
          _bookings = res.data as List<dynamic>;
        });
      }
    } catch (e) {
      print("Error fetching bookings: $e");
    }
  }

  Future<void> _fetchNotifications() async {
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.get('/api/v1/huddle/notifications');
      if (mounted) {
        setState(() {
          _notifications = res.data as List<dynamic>;
        });
      }
    } catch (e) {
      print("Error fetching notifications: $e");
    }
  }

  Future<void> _respondProposal(String bookingId, String responseStatus) async {
    setState(() => _isLoading = true);
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/huddle/$bookingId/respond',
        data: {'status': responseStatus},
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              responseStatus == 'accepted'
                  ? 'Invitation accepted! Room is ready to join.'
                  : 'Invitation declined.',
            ),
          ),
        );
      }
      await _fetchBookingsSilently();
    } catch (e) {
      String msg = 'Failed to process proposal response.';
      if (e is DioException && e.response?.data is Map) {
        msg = e.response?.data['detail']?.toString() ?? msg;
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _confirmLegacyHuddle(String bookingId, int durationMinutes) async {
    setState(() => _isLoading = true);
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/huddle/$bookingId/confirm',
        data: {'duration_minutes': durationMinutes > 0 ? durationMinutes : 30},
      );
      await _fetchBookingsSilently();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Huddle room confirmed! Tap Join Huddle Call.')),
        );
      }
    } catch (e) {
      String msg = 'Could not confirm huddle under plan.';
      if (e is DioException && e.response?.data is Map) {
        msg = e.response?.data['detail']?.toString() ?? msg;
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _payBooking(String bookingId, int durationMinutes, {String? huddleType}) async {
    setState(() => _isLoading = true);
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post('/api/v1/vault/huddle/$bookingId/pay', data: {
        'duration_minutes': durationMinutes,
      });
      
      final data = res.data;
      final String code = data['meeting_code'] ?? '';
      final String partner = data['recipient_name'] ?? 'Verified Founder';
      final int durationVal = data['duration_minutes'] ?? durationMinutes;
      final double costVal = (data['cost'] ?? (durationMinutes * 100.0)).toDouble();

      ref.invalidate(userHoldingsProvider);
      _fetchBalance();
      _fetchBookingsSilently();

      if (mounted) {
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(
            builder: (_) => PaymentSuccessView(
              roomCode: code,
              partnerName: partner,
              duration: durationVal,
              cost: costVal,
              huddleType: huddleType,
            ),
          ),
        );
      }
    } catch (e) {
      String errorMsg = "Payment declined by vault";
      if (e is DioException) {
        errorMsg = e.response?.data?['detail'] ?? errorMsg;
      }
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMsg)));
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  Future<void> _payBookingWithUPI(String bookingId, int durationMinutes, double cost, {String? huddleType}) async {
    setState(() => _isLoading = true);
    
    final refId = 'upi_huddle_${DateTime.now().millisecondsSinceEpoch}';
    final receiverId = dotenv.get('UPI_RECEIVER_ID', fallback: 'founderhq@yesbank');
    final receiverName = dotenv.get('UPI_RECEIVER_NAME', fallback: 'FounderHQ');

    // Extract bank name from UPI ID
    String bankName = 'Bank';
    if (receiverId.contains('@')) {
      final bankCode = receiverId.split('@')[1];
      bankName = _getBankNameFromCode(bankCode);
    }
    final displayName = '$receiverName - $bankName';

    try {
      final upiIndia = UpiIndia();
      final apps = await upiIndia.getAllUpiApps(mandatoryTransactionId: false);
      
      if (apps.isEmpty) {
        await _executeDirectUpiLinkFallback(bookingId, durationMinutes, cost, refId, displayName, huddleType: huddleType);
        return;
      }

      if (!mounted) return;
      final selectedApp = await showModalBottomSheet<UpiApp>(
        context: context,
        backgroundColor: AppTheme.charcoal,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        builder: (context) {
          return Container(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'SELECT UPI PAYMENT APP',
                  style: GoogleFonts.inter(
                    color: const Color(0xFFA1A1AA),
                    fontSize: 10,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.2,
                  ),
                ),
                const SizedBox(height: 16),
                GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 4,
                    mainAxisSpacing: 16,
                    crossAxisSpacing: 16,
                  ),
                  itemCount: apps.length,
                  itemBuilder: (context, idx) {
                    final app = apps[idx];
                    return GestureDetector(
                      onTap: () => Navigator.pop(context, app),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Image.memory(
                            app.icon,
                            width: 40,
                            height: 40,
                            errorBuilder: (c, e, s) => const Icon(Icons.payment, color: Colors.white, size: 40),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            app.name,
                            style: const TextStyle(color: Colors.white70, fontSize: 10),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ],
            ),
          );
        },
      );

      if (selectedApp == null) {
        setState(() => _isLoading = false);
        return;
      }

      final UpiResponse response = await upiIndia.startTransaction(
        app: selectedApp,
        receiverUpiId: receiverId,
        receiverName: receiverName,
        transactionRefId: refId,
        transactionNote: 'Huddle Booking Payment',
        amount: cost,
      );

      if (response.status == UpiPaymentStatus.SUCCESS) {
        await _confirmPaymentOnBackend(bookingId, durationMinutes, cost, refId, huddleType: huddleType);
      } else {
        throw Exception("UPI transaction status is ${response.status}");
      }
    } catch (e) {
      try {
        await _executeDirectUpiLinkFallback(bookingId, durationMinutes, cost, refId, displayName, huddleType: huddleType);
      } catch (fallbackError) {
        String errorMsg = "UPI Transaction failed";
        if (fallbackError is DioException) {
          errorMsg = fallbackError.response?.data?['detail'] ?? errorMsg;
        } else {
          errorMsg = fallbackError.toString();
        }
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMsg)));
        }
      }
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  Future<void> _executeDirectUpiLinkFallback(
      String bookingId, int durationMinutes, double cost, String refId, String displayName, {String? huddleType}) async {
    final receiverId = dotenv.get('UPI_RECEIVER_ID', fallback: 'founderhq@yesbank');
    final upiUri = Uri.parse(
      "upi://pay?pa=$receiverId&pn=${Uri.encodeComponent(displayName)}&am=${cost.toStringAsFixed(2)}&tr=$refId&cu=INR&tn=Huddle+Booking+Payment",
    );

    final launched = await launchUrl(
      upiUri,
      mode: LaunchMode.externalApplication,
    );
    if (!launched) {
      throw Exception("Could not launch UPI deep link fallback");
    }
    await _confirmPaymentOnBackend(bookingId, durationMinutes, cost, refId, huddleType: huddleType);
  }

  Future<void> _confirmPaymentOnBackend(
      String bookingId, int durationMinutes, double cost, String refId, {String? huddleType}) async {
    final client = ref.read(apiClientProvider);
    final res = await client.dio.post('/api/v1/huddle/$bookingId/pay', data: {
      'duration_minutes': durationMinutes,
      'method': 'upi',
      'reference_id': refId,
    });

    final data = res.data;
    final String code = data['meeting_code'] ?? '';
    final String partner = data['recipient_name'] ?? 'Verified Founder';
    final int durationVal = data['duration_minutes'] ?? durationMinutes;
    final double costVal = (data['cost'] ?? cost).toDouble();

    ref.invalidate(userHoldingsProvider);
    _fetchBalance();
    _fetchBookingsSilently();

    if (mounted) {
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(
          builder: (_) => PaymentSuccessView(
            roomCode: code,
            partnerName: partner,
            duration: durationVal,
            cost: costVal,
            huddleType: huddleType,
          ),
        ),
      );
    }
  }

  String _getBankNameFromCode(String code) {
    final bankMap = {
      'yesbank': 'Yes Bank',
      'okhdfcbank': 'HDFC Bank',
      'ibl': 'ICICI Bank',
      'utbi': 'Axis Bank',
      'airtelpaymentsbank': 'Airtel Payments Bank',
      'aubank': 'AU Bank',
      'barodampay': 'Bank of Baroda',
      'federal': 'Federal Bank',
      'googleplay': 'Google Pay',
      'oksbi': 'SBI',
      'okaxis': 'Axis Bank',
      'okicic': 'ICICI Bank',
    };
    return bankMap[code] ?? code.replaceAll(RegExp(r'[^a-zA-Z]'), '').toUpperCase();
  }

  Future<void> _dismissNotification(String notifId) async {
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/huddle/notifications/$notifId/read');
      _fetchNotifications();
    } catch (e) {
      print("Error dismissing notification: $e");
    }
  }

  void _showPaymentOptions(Map<String, dynamic> bk) {
    int duration = 30;
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (BuildContext context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            final double cost = duration * 100.0;
            final bool hasFunds = _vaultBalance >= cost;
            
            return Container(
              decoration: const BoxDecoration(
                color: AppTheme.charcoal,
                borderRadius: BorderRadius.vertical(top: Radius.circular(32)),
              ),
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'PAY HUDDLE CONSULTATION',
                      style: GoogleFonts.inter(
                        color: const Color(0xFFA1A1AA),
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 1.2,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Call with: ${bk['recipient_name']}',
                      style: GoogleFonts.outfit(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 16),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [15, 30, 45, 60].map((mins) {
                        final isSelected = duration == mins;
                        return Expanded(
                          child: GestureDetector(
                            onTap: () {
                              setModalState(() {
                                duration = mins;
                              });
                            },
                            child: Container(
                              margin: const EdgeInsets.symmetric(horizontal: 4),
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              decoration: BoxDecoration(
                                color: isSelected ? AppTheme.techBlue.withOpacity(0.15) : Colors.white.withOpacity(0.02),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: isSelected ? AppTheme.techBlue : Colors.white.withOpacity(0.06)),
                              ),
                              child: Center(
                                child: Text(
                                  '$mins Mins',
                                  style: GoogleFonts.outfit(
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    color: isSelected ? AppTheme.techBlue : Colors.white70,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 24),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('TOTAL PAYMENT', style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 9)),
                            const SizedBox(height: 4),
                            Text('₹${cost.toStringAsFixed(0)}', style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: Colors.white)),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 24),
                    ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.techBlue,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      onPressed: () {
                        Navigator.pop(context);
                        _payBookingWithUPI(bk['id'], duration, cost, huddleType: bk['type']);
                      },
                      child: Text('PAY ₹${cost.toStringAsFixed(0)} VIA UPI APP', style: GoogleFonts.outfit(fontSize: 12, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final user = authState.user;
    final userId = user?['id']?.toString() ?? user?['_id']?.toString() ?? '';

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        title: Text('Huddles Desk', style: GoogleFonts.outfit(fontWeight: FontWeight.w900, color: Colors.white, fontSize: 22)),
        automaticallyImplyLeading: false,
        centerTitle: false,
        backgroundColor: Colors.transparent,
        elevation: 0,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: Colors.white30),
            onPressed: () {
              _fetchBookings();
              _fetchNotifications();
              _fetchBalance();
            },
          ),
        ],
      ),
      body: Column(
        children: [
          if (_notifications.isNotEmpty)
            ..._notifications.where((notif) {
              final type = (notif['type'] ?? '').toString().toLowerCase();
              final title = (notif['title'] ?? '').toString().toLowerCase();
              final content = (notif['content'] ?? '').toString().toLowerCase();
              return type == 'huddle' ||
                  title.contains('huddle') ||
                  title.contains('call') ||
                  content.contains('huddle') ||
                  content.contains('call');
            }).map((notif) {
              return Container(
                margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(
                  color: Colors.amber.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.amber.withOpacity(0.3)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.alarm, color: Colors.amberAccent, size: 18),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(notif['title'] ?? 'Call Starting Soon', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold)),
                          const SizedBox(height: 2),
                          Text(notif['content'] ?? '', style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 10)),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close, color: Colors.white38, size: 16),
                      onPressed: () => _dismissNotification(notif['id']),
                    ),
                  ],
                ),
              );
            }).toList(),
          Expanded(
            child: _isLoading 
                ? const Center(child: CircularProgressIndicator(color: AppTheme.techBlue))
                : SingleChildScrollView(
                    physics: const BouncingScrollPhysics(),
                    padding: const EdgeInsets.all(16.0),
                    child: _buildScheduledTab(userId),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildScheduledTab(String userId) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ElevatedButton.icon(
          style: ElevatedButton.styleFrom(
            backgroundColor: Colors.white.withOpacity(0.04),
            foregroundColor: Colors.white,
            padding: const EdgeInsets.symmetric(vertical: 16),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(18),
              side: BorderSide(color: Colors.white.withOpacity(0.08)),
            ),
          ),
          icon: const Icon(Icons.calendar_month, color: AppTheme.techBlue, size: 18),
          label: Text('PROPOSE NEW CONSULTATION', style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 11)),
          onPressed: () {
            Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const ScheduleHuddleView()),
            ).then((value) {
              if (value == true) _fetchBookingsSilently();
            });
          },
        ),
        const SizedBox(height: 20),
        Text(
          'YOUR CONSULTATIONS',
          style: GoogleFonts.inter(
            color: const Color(0xFFA1A1AA),
            fontSize: 10,
            fontWeight: FontWeight.w900,
            letterSpacing: 1.2,
          ),
        ),
        const SizedBox(height: 12),
        if (_bookings.isEmpty)
          GlassCard(
            padding: 32,
            child: Column(
              children: [
                Icon(Icons.calendar_today, color: Colors.white.withOpacity(0.15), size: 36),
                const SizedBox(height: 16),
                const Text('No scheduled consultations found.', style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 12, fontWeight: FontWeight.bold)),
              ],
            ),
          )
        else
          ..._bookings.map((bk) {
            final displayPartner = bk['requester_id'] == userId ? bk['recipient_name'] : bk['requester_name'];
            final isOutgoing = bk['requester_id'] == userId;
            final status = bk['status'].toString().toLowerCase();
            final bool isReadyStatus = status == 'paid' || status == 'confirmed';
            final String? meetingCode = bk['meeting_code']?.toString();
            final bool canJoinRoom = (isReadyStatus || status == 'accepted') && meetingCode != null && meetingCode.isNotEmpty;
            final proposedRaw = (bk['proposed_time'] ?? '').toString();
            final dateParts = proposedRaw.split('T');
            final dateStr = dateParts.isNotEmpty ? dateParts[0] : proposedRaw;
            final timeStr = dateParts.length > 1 && dateParts[1].length >= 5 ? dateParts[1].substring(0, 5) : '00:00';

            return Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(24),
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
                          CircleAvatar(
                            radius: 14,
                            backgroundColor: Colors.white.withOpacity(0.08),
                            child: const Icon(Icons.person, color: Colors.white70, size: 14),
                          ),
                          const SizedBox(width: 10),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(displayPartner, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 13)),
                              Row(
                                children: [
                                  Text(isOutgoing ? 'Outgoing Call' : 'Incoming Call', style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 9)),
                                  const SizedBox(width: 6),
                                  Icon(bk['type'] == 'voice' ? Icons.mic : Icons.videocam, color: bk['type'] == 'voice' ? AppTheme.techBlue : AppTheme.accentPurple, size: 10),
                                  const SizedBox(width: 4),
                                  Text(bk['type'] == 'voice' ? 'Voice' : 'Video', style: TextStyle(color: bk['type'] == 'voice' ? AppTheme.techBlue : AppTheme.accentPurple, fontWeight: FontWeight.bold, fontSize: 8)),
                                ],
                              ),
                            ],
                          ),
                        ],
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: isReadyStatus ? AppTheme.successGreen.withOpacity(0.1) : (status == 'rejected' ? Colors.redAccent.withOpacity(0.1) : Colors.amber.withOpacity(0.1)),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: isReadyStatus ? AppTheme.successGreen.withOpacity(0.2) : (status == 'rejected' ? Colors.redAccent.withOpacity(0.2) : Colors.amber.withOpacity(0.2))),
                        ),
                        child: Text(status.toUpperCase(), style: TextStyle(color: isReadyStatus ? Colors.greenAccent : (status == 'rejected' ? Colors.redAccent : Colors.amberAccent), fontWeight: FontWeight.bold, fontSize: 8)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      const Icon(Icons.access_time, color: Colors.white30, size: 12),
                      const SizedBox(width: 6),
                      Text('$dateStr at $timeStr UTC', style: const TextStyle(color: Colors.white60, fontSize: 11)),
                      if (bk['duration_minutes'] > 0) ...[
                        const SizedBox(width: 12),
                        const Icon(Icons.hourglass_empty, color: Colors.white30, size: 12),
                        const SizedBox(width: 4),
                        Text('${bk['duration_minutes']} mins', style: const TextStyle(color: Colors.white60, fontSize: 11)),
                      ],
                    ],
                  ),
                  if (status == 'proposed' && !isOutgoing) ...[
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(
                          child: ElevatedButton(
                            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.successGreen, foregroundColor: Colors.black, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
                            child: const Text('Accept', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                            onPressed: () => _respondProposal(bk['id'], 'accepted'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: ElevatedButton(
                            style: ElevatedButton.styleFrom(backgroundColor: Colors.white.withOpacity(0.08), foregroundColor: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
                            child: const Text('Decline', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                            onPressed: () => _respondProposal(bk['id'], 'rejected'),
                          ),
                        ),
                      ],
                    ),
                  ],
                  if (status == 'accepted' && !canJoinRoom) ...[
                    const SizedBox(height: 16),
                    if (isOutgoing)
                      Row(
                        children: [
                          Expanded(
                            child: ElevatedButton(
                              style: ElevatedButton.styleFrom(backgroundColor: AppTheme.successGreen, foregroundColor: Colors.black, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
                              child: const Text('Activate Room', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                              onPressed: () => _confirmLegacyHuddle(bk['id'].toString(), (bk['duration_minutes'] as num?)?.toInt() ?? 30),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: ElevatedButton(
                              style: ElevatedButton.styleFrom(backgroundColor: AppTheme.techBlue, foregroundColor: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
                              child: const Text('Pay Booking Fee', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                              onPressed: () => _showPaymentOptions(bk),
                            ),
                          ),
                        ],
                      )
                    else
                      const Text(
                        'Accepted · Waiting for room activation.',
                        style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 11),
                      ),
                  ],
                  if (canJoinRoom) ...[
                    const SizedBox(height: 16),
                    ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(backgroundColor: Colors.white, foregroundColor: Colors.black, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
                      icon: Icon(bk['type'] == 'voice' ? Icons.mic : Icons.videocam, size: 14),
                      label: const Text('Join Huddle Call', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                      onPressed: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => HuddleRoomView(
                              roomId: meetingCode,
                              roomType: bk['type']?.toString(),
                            ),
                          ),
                        );
                      },
                    ),
                  ],
                ],
              ),
            );
          }),
      ],
    );
  }
}

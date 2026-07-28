import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter/services.dart';
import 'dart:async';
import 'package:google_fonts/google_fonts.dart';
import 'package:jitsi_meet_flutter_sdk/jitsi_meet_flutter_sdk.dart';
import '../../core/theme/app_theme.dart';
import '../../core/huddle_client.dart';
import '../../services/socket_service.dart';
import '../../core/providers/auth_provider.dart';

class HuddleRoomView extends ConsumerStatefulWidget {
  final String roomId;
  final String? roomType; // 'voice' or 'video'
  
  const HuddleRoomView({Key? key, required this.roomId, this.roomType}) : super(key: key);

  @override
  ConsumerState<HuddleRoomView> createState() => _HuddleRoomViewState();
}

class _HuddleRoomViewState extends ConsumerState<HuddleRoomView> with SingleTickerProviderStateMixin {
  bool _isInit = false;
  bool _isVideo = true;
  Timer? _countdownTimer;
  int _secondsLeft = 0;
  bool _timerStarted = false;
  int _totalDurationMinutes = 30;
  int _participantCount = 1;
  bool _isSocketConnected = false;
  late AnimationController _pulseController;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat(reverse: true);
    _connectAndInit();
  }

  void _startCountdown(String? startedAtStr, int durationMinutes) {
    if (startedAtStr == null) return;
    _countdownTimer?.cancel();

    if (mounted) {
      setState(() {
        _timerStarted = true;
      });
    }

    final startedAt = DateTime.parse(startedAtStr).toLocal();
    final endTime = startedAt.add(Duration(minutes: durationMinutes));

    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      final now = DateTime.now();
      final diff = endTime.difference(now);
      if (diff.isNegative) {
        _countdownTimer?.cancel();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('This huddle call has expired and ended.')),
          );
          Navigator.pop(context);
        }
      } else {
        if (mounted) {
          setState(() {
            _secondsLeft = diff.inSeconds;
          });
        }
      }
    });
  }

  String _formatTimeLeft() {
    if (!_timerStarted) return 'LIMIT: ${_totalDurationMinutes.toString().padLeft(2, '0')}:00 (Pending Peer)';
    if (_secondsLeft <= 0) return 'EXPIRED';
    final secs = _secondsLeft;
    final mins = secs ~/ 60;
    final remainingSecs = secs % 60;
    return 'REMAINING: ${mins.toString().padLeft(2, '0')}:${remainingSecs.toString().padLeft(2, '0')}';
  }

  Future<void> _connectAndInit() async {
    final socketService = ref.read(socketServiceProvider);
    const storage = FlutterSecureStorage();
    final token = await storage.read(key: 'jwt');

    if (token != null) {
      socketService.connect(token);
    }

    // Fetch room details to identify room type
    final huddleClient = ref.read(huddleClientProvider);
    Map<String, dynamic>? roomInfo;
    try {
      roomInfo = await huddleClient.getRoom(widget.roomId);
    } catch (e) {
      print("Error fetching room info: $e");
    }
    
    // STRICT SEPARATION: widget.roomType is the primary source of truth
    final isVideo = widget.roomType != null 
        ? widget.roomType == 'video' 
        : (roomInfo != null ? roomInfo['type'] == 'video' : true);
    
    final duration = roomInfo != null ? roomInfo['durationMinutes'] as int? ?? 30 : 30;
    if (roomInfo != null && roomInfo['startedAt'] != null) {
      _timerStarted = true;
    }
    if (mounted) {
      setState(() {
        _isVideo = isVideo;
        _totalDurationMinutes = duration;
      });
    }
    
    final socket = socketService.socket;
    _isSocketConnected = socket.connected;
    
    socket.on('connect', (_) {
      if (mounted) {
        setState(() => _isSocketConnected = true);
      }
      _joinSocketRoom(socket);
    });

    socket.on('disconnect', (_) {
      if (mounted) {
        setState(() => _isSocketConnected = false);
      }
    });

    socket.on('room-joined', (data) {
      if (mounted && data is Map) {
        setState(() {
          _participantCount = (data['participantCount'] ?? 1) as int;
        });
      }
    });

    socket.on('user-joined', (data) {
      if (mounted) {
        setState(() {
          _participantCount++;
        });
      }
    });

    socket.on('user-left', (data) {
      if (mounted) {
        setState(() {
          _participantCount = (_participantCount > 1) ? _participantCount - 1 : 1;
        });
      }
    });

    socket.on('room-timer-started', (data) {
      if (data is Map) {
        final startedAt = data['startedAt']?.toString();
        final duration = data['durationMinutes'] as int? ?? 30;
        _startCountdown(startedAt, duration);
      }
    });

    socket.on('room-timer-status', (data) {
      if (data is Map) {
        final startedAt = data['startedAt']?.toString();
        final duration = data['durationMinutes'] as int? ?? 30;
        _startCountdown(startedAt, duration);
      }
    });

    socket.on('room-ended', (data) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('This huddle call has expired and ended.')),
        );
        Navigator.pop(context);
      }
    });

    socket.on('room-error', (data) {
      if (mounted && data is Map) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(data['error']?.toString() ?? 'Error occurred')),
        );
        Navigator.pop(context);
      }
    });

    _joinSocketRoom(socket);

    if (mounted) setState(() => _isInit = true);
  }

  void _joinSocketRoom(dynamic socket) {
    final authUser = ref.read(authProvider).user;
    final String? userName = authUser?['name']?.toString();
    socket.emit('join-room', {
      'roomCode': widget.roomId,
      'userName': userName ?? 'Founder App',
    });
  }

  Future<void> _launchJitsiMeet() async {
    final roomName = 'founderhq-huddle-${widget.roomId}';
    final authUser = ref.read(authProvider).user;
    final String? userName = authUser?['name']?.toString();
    final String? userEmail = authUser?['email']?.toString();

    final options = JitsiMeetConferenceOptions(
      room: roomName,
      configOverrides: {
        "startWithAudioMuted": false,
        "startWithVideoMuted": !_isVideo,
        "prejoinPageEnabled": false,
        "welcomePageEnabled": false,
      },
      featureFlags: {
        FeatureFlags.preJoinPageEnabled: false,
        FeatureFlags.welcomePageEnabled: false,
        FeatureFlags.unsafeRoomWarningEnabled: false,
      },
      userInfo: JitsiMeetUserInfo(
        displayName: userName ?? 'Founder',
        email: userEmail ?? '',
      ),
    );

    final listener = JitsiMeetEventListener(
      conferenceJoined: (url) {
        debugPrint("Jitsi Meeting Joined: $url");
      },
      conferenceTerminated: (url, error) {
        debugPrint("Jitsi Meeting Terminated: $url, error: $error");
        if (mounted) {
          Navigator.pop(context);
        }
      },
      conferenceWillJoin: (url) {
        debugPrint("Jitsi Meeting Will Join: $url");
      },
    );

    try {
      final jitsiMeet = JitsiMeet();
      await jitsiMeet.join(options, listener);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error starting meeting: $e')),
        );
      }
    }
  }

  @override
  void dispose() {
    _pulseController.dispose();
    final socketService = ref.read(socketServiceProvider);
    final socket = socketService.socket;
    socket.off('connect');
    socket.off('disconnect');
    socket.off('room-joined');
    socket.off('user-joined');
    socket.off('user-left');
    socket.off('room-timer-started');
    socket.off('room-timer-status');
    socket.off('room-ended');
    socket.off('room-error');
    _countdownTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_isInit) {
      return const Scaffold(
        backgroundColor: Colors.black,
        body: Center(child: CircularProgressIndicator(color: AppTheme.techBlue)),
      );
    }

    final authUser = ref.read(authProvider).user;
    final String displayName = authUser?['name']?.toString() ?? 'You';

    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Stack(
          children: [
            // Cyber Grid / Background details
            Positioned.fill(
              child: Container(
                color: const Color(0xFF070709),
                child: Opacity(
                  opacity: 0.05,
                  child: GridPaper(
                    color: Colors.white,
                    interval: 60,
                    divisions: 1,
                    subdivisions: 1,
                  ),
                ),
              ),
            ),

            // Top Header Bar
            Positioned(
              top: 16,
              left: 16,
              right: 16,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  InkWell(
                    onTap: () => Navigator.pop(context),
                    child: Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: Colors.white.withOpacity(0.05),
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.white.withOpacity(0.05)),
                      ),
                      child: const Icon(Icons.close, color: Colors.white70, size: 20),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    decoration: BoxDecoration(
                      color: _timerStarted ? Colors.redAccent.withOpacity(0.12) : AppTheme.techBlue.withOpacity(0.12),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: _timerStarted ? Colors.redAccent.withOpacity(0.25) : AppTheme.techBlue.withOpacity(0.25),
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.timer_outlined,
                          size: 14,
                          color: _timerStarted ? Colors.redAccent : AppTheme.techBlue,
                        ),
                        const SizedBox(width: 6),
                        Text(
                          _timerStarted 
                              ? _formatTimeLeft() 
                              : 'LIMIT: ${_totalDurationMinutes.toString().padLeft(2, '0')}:00 (Pending Peer)',
                          style: GoogleFonts.outfit(
                            color: _timerStarted ? Colors.redAccent : AppTheme.techBlue,
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                  ),
                  _socketStatusBadge(),
                ],
              ),
            ),

            // Main UI Panel
            Positioned.fill(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 96, 24, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SizedBox(height: 24),
                    // Room Details Header
                    Center(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                        decoration: BoxDecoration(
                          color: const Color(0xFF131317),
                          borderRadius: BorderRadius.circular(24),
                          border: Border.all(color: const Color(0xFF1E1E24)),
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              _isVideo ? 'VIDEO HUDDLE ROOM' : 'VOICE HUDDLE ROOM',
                              style: GoogleFonts.outfit(
                                color: _isVideo ? AppTheme.techBlue : AppTheme.successGreen,
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                letterSpacing: 2.0,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  'ROOM: ${widget.roomId}',
                                  style: GoogleFonts.outfit(
                                    color: Colors.white,
                                    fontSize: 16,
                                    fontWeight: FontWeight.bold,
                                    letterSpacing: 1.1,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                InkWell(
                                  onTap: () {
                                    Clipboard.setData(ClipboardData(text: widget.roomId));
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      const SnackBar(content: Text('Room Code copied to clipboard')),
                                    );
                                  },
                                  child: const Icon(Icons.copy, color: Colors.white54, size: 14),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),

                    const Spacer(),

                    // Call Status & Description
                    Center(
                      child: Text(
                        'Secure External Encryption Enabled',
                        style: GoogleFonts.inter(
                          color: Colors.white38,
                          fontSize: 11,
                          fontWeight: FontWeight.w500,
                          letterSpacing: 0.5,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),

                    // Launch Call Center Button
                    Center(
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          // Pulse ripple effect
                          AnimatedBuilder(
                            animation: _pulseController,
                            builder: (context, child) {
                              return Container(
                                width: 140 + (_pulseController.value * 40),
                                height: 140 + (_pulseController.value * 40),
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: (_isVideo ? AppTheme.techBlue : AppTheme.successGreen)
                                      .withOpacity(0.1 * (1.0 - _pulseController.value)),
                                ),
                              );
                            },
                          ),
                          InkWell(
                            onTap: _launchJitsiMeet,
                            borderRadius: BorderRadius.circular(100),
                            child: Container(
                              width: 140,
                              height: 140,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                gradient: LinearGradient(
                                  colors: _isVideo
                                      ? [AppTheme.techBlue, const Color(0xFF0052D4)]
                                      : [AppTheme.successGreen, const Color(0xFF0575E6)],
                                  begin: Alignment.topLeft,
                                  end: Alignment.bottomRight,
                                ),
                                boxShadow: [
                                  BoxShadow(
                                    color: (_isVideo ? AppTheme.techBlue : AppTheme.successGreen).withOpacity(0.35),
                                    blurRadius: 30,
                                    offset: const Offset(0, 10),
                                  )
                                ],
                              ),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    _isVideo ? Icons.videocam : Icons.phone_in_talk,
                                    color: Colors.white,
                                    size: 44,
                                  ),
                                  const SizedBox(height: 8),
                                  Text(
                                    'LAUNCH CALL',
                                    style: GoogleFonts.outfit(
                                      color: Colors.white,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w900,
                                      letterSpacing: 1.0,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    const Spacer(),

                    // Participant Status Title
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Text(
                        'PARTICIPANTS',
                        style: GoogleFonts.outfit(
                          color: Colors.white38,
                          fontSize: 10,
                          fontWeight: FontWeight.bold,
                          letterSpacing: 1.5,
                        ),
                      ),
                    ),

                    // Participant list cards
                    Row(
                      children: [
                        Expanded(
                          child: _buildParticipantCard(
                            name: displayName,
                            role: 'You',
                            isActive: true,
                            avatarInit: displayName.isNotEmpty ? displayName[0].toUpperCase() : 'Y',
                          ),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          child: _participantCount > 1
                              ? _buildParticipantCard(
                                  name: 'Partner',
                                  role: 'Connected',
                                  isActive: true,
                                  avatarInit: 'P',
                                )
                              : _buildWaitingCard(),
                        ),
                      ],
                    ),
                    const SizedBox(height: 32),

                    // Disconnect / Back button
                    ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF1C1C1F),
                        foregroundColor: Colors.redAccent,
                        side: const BorderSide(color: Color(0xFF2C2C35)),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(20),
                        ),
                        padding: const EdgeInsets.symmetric(vertical: 16),
                      ),
                      onPressed: () => Navigator.pop(context),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          const Icon(Icons.call_end, size: 18, color: Colors.redAccent),
                          const SizedBox(width: 8),
                          Text(
                            'LEAVE ROOM',
                            style: GoogleFonts.outfit(
                              fontWeight: FontWeight.w900,
                              fontSize: 13,
                              letterSpacing: 1.0,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildParticipantCard({
    required String name,
    required String role,
    required bool isActive,
    required String avatarInit,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFF131317),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFF1E1E24)),
      ),
      child: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: _isVideo ? AppTheme.techBlue.withOpacity(0.15) : AppTheme.successGreen.withOpacity(0.15),
            ),
            child: Center(
              child: Text(
                avatarInit,
                style: GoogleFonts.outfit(
                  color: _isVideo ? AppTheme.techBlue : AppTheme.successGreen,
                  fontWeight: FontWeight.bold,
                  fontSize: 16,
                ),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.inter(
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                    fontSize: 13,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  role,
                  style: GoogleFonts.inter(
                    color: Colors.white38,
                    fontSize: 10,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildWaitingCard() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: const Color(0xFF1E1E24),
          style: BorderStyle.solid,
        ),
      ),
      child: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white10, style: BorderStyle.solid),
            ),
            child: const Center(
              child: SizedBox(
                width: 12,
                height: 12,
                child: CircularProgressIndicator(
                  strokeWidth: 1.5,
                  valueColor: AlwaysStoppedAnimation(Colors.white30),
                ),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'Waiting...',
                  style: GoogleFonts.inter(
                    color: Colors.white38,
                    fontWeight: FontWeight.w500,
                    fontSize: 13,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  'Pending peer',
                  style: GoogleFonts.inter(
                    color: Colors.white24,
                    fontSize: 10,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _socketStatusBadge() {
    final statusColor = _isSocketConnected ? AppTheme.successGreen : Colors.orangeAccent;
    final statusText = _isSocketConnected ? 'LIVE' : 'SYNCING';

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: statusColor.withOpacity(0.12),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: statusColor.withOpacity(0.25)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: statusColor, shape: BoxShape.circle),
          ),
          const SizedBox(width: 6),
          Text(
            statusText,
            style: GoogleFonts.outfit(
              color: statusColor,
              fontSize: 11,
              fontWeight: FontWeight.w900,
            ),
          ),
        ],
      ),
    );
  }
}

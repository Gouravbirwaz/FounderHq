import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:permission_handler/permission_handler.dart';
import '../../core/huddle_client.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../services/socket_service.dart';

class _RemotePeerState {
  final String socketId;
  String? userId;
  String userName;
  RTCPeerConnection? pc;
  RTCVideoRenderer? renderer;
  Future<RTCVideoRenderer>? rendererInitFuture;
  MediaStream? stream;
  bool isMicOn;
  bool isCamOn;
  bool hasRemoteDescription;

  _RemotePeerState({
    required this.socketId,
    this.userId,
    required this.userName,
    this.isCamOn = true,
  })  : pc = null,
        renderer = null,
        rendererInitFuture = null,
        stream = null,
        isMicOn = true,
        hasRemoteDescription = false;
}

class _RoomChatMessage {
  final String senderName;
  final String text;
  final DateTime timestamp;
  final bool isSelf;

  _RoomChatMessage({
    required this.senderName,
    required this.text,
    required this.timestamp,
    required this.isSelf,
  });
}

class HuddleRoomView extends ConsumerStatefulWidget {
  final String roomId;
  final String? roomType; // 'voice' or 'video'

  const HuddleRoomView({super.key, required this.roomId, this.roomType});

  @override
  ConsumerState<HuddleRoomView> createState() => _HuddleRoomViewState();
}

class _HuddleRoomViewState extends ConsumerState<HuddleRoomView> {
  static Map<String, dynamic> _buildRtcConfig() {
    final iceServers = <Map<String, dynamic>>[
      {'urls': 'stun:stun.l.google.com:19302'},
      {'urls': 'stun:stun1.l.google.com:19302'},
      {'urls': 'stun:stun2.l.google.com:19302'},
      {'urls': 'stun:stun3.l.google.com:19302'},
      {'urls': 'stun:stun4.l.google.com:19302'},
    ];
    final turnRaw = dotenv.maybeGet('TURN_URL')?.trim() ?? '';
    if (turnRaw.isNotEmpty) {
      final turnUrls = turnRaw
          .split(',')
          .map((u) => u.trim())
          .where((u) => u.isNotEmpty)
          .toList();
      if (turnUrls.isNotEmpty) {
        final turnServer = <String, dynamic>{
          'urls': turnUrls.length == 1 ? turnUrls.first : turnUrls,
        };
        final turnUser = dotenv.maybeGet('TURN_USERNAME')?.trim() ?? '';
        final turnPass = dotenv.maybeGet('TURN_CREDENTIAL')?.trim() ?? '';
        if (turnUser.isNotEmpty) turnServer['username'] = turnUser;
        if (turnPass.isNotEmpty) turnServer['credential'] = turnPass;
        iceServers.add(turnServer);
      }
    }
    return {
      'iceServers': iceServers,
      'sdpSemantics': 'unified-plan',
      'iceCandidatePoolSize': 10,
    };
  }

  bool _isInit = false;
  bool _disposed = false;
  bool _hasJoinedSocketRoom = false;
  bool _isVideo = true;
  bool _isMicOn = true;
  bool _isCamOn = true;
  bool _isSpeakerOn = true;
  bool _isSocketConnected = false;
  String? _mediaWarning;
  String? _errorBanner;

  Timer? _countdownTimer;
  int _secondsLeft = 0;
  bool _timerStarted = false;
  int _totalDurationMinutes = 30;

  final RTCVideoRenderer _localRenderer = RTCVideoRenderer();
  bool _localRendererReady = false;
  MediaStream? _localStream;

  final Map<String, _RemotePeerState> _peers = {};
  final Map<String, Future<_RemotePeerState>> _peerCreationFutures = {};
  final Map<String, List<RTCIceCandidate>> _pendingIce = {};
  final Map<String, DateTime> _lastIceRestart = {};
  final List<Function()> _socketDisposers = [];

  final List<_RoomChatMessage> _chatMessages = [];
  int _unreadChatCount = 0;
  bool _chatOpen = false;
  final TextEditingController _chatCtrl = TextEditingController();

  String get _normalizedRoomCode => widget.roomId.trim().toUpperCase();

  @override
  void initState() {
    super.initState();
    _connectAndInit();
  }

  Future<void> _connectAndInit() async {
    try {
      await _localRenderer.initialize();
      _localRendererReady = true;
    } catch (e) {
      debugPrint('Local renderer init error: $e');
    }

    const storage = FlutterSecureStorage();
    final token = await storage.read(key: 'jwt');

    // Fetch room metadata first so we know voice vs video and timer state
    final huddleClient = ref.read(huddleClientProvider);
    Map<String, dynamic>? roomInfo;
    try {
      roomInfo = await huddleClient.getRoom(_normalizedRoomCode);
      if (roomInfo['active'] == false) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('This huddle has already ended.')),
          );
          Navigator.pop(context);
        }
        return;
      }
    } catch (e) {
      debugPrint('Error fetching room info: $e');
      if (mounted) {
        setState(() {
          _errorBanner = 'Could not verify room status (${e.toString()}). Trying signaling...';
        });
      }
    }

    final isVideo = widget.roomType != null
        ? widget.roomType == 'video'
        : (roomInfo != null ? roomInfo['type'] == 'video' : true);
    final duration = roomInfo != null ? (roomInfo['durationMinutes'] as num?)?.toInt() ?? 30 : 30;

    if (mounted) {
      setState(() {
        _isVideo = isVideo;
        _isCamOn = isVideo;
        _isSpeakerOn = isVideo;
        _totalDurationMinutes = duration;
      });
    }

    if (roomInfo != null && roomInfo['startedAt'] != null) {
      _startCountdown(roomInfo['startedAt']?.toString(), duration);
    }

    // Acquire microphone/camera permissions and local WebRTC media stream
    await _acquireLocalMedia(isVideo);

    if (_disposed) return;

    // Connect Socket.IO signaling server (FounderHQ native WebRTC — no third-party login)
    final socketService = ref.read(socketServiceProvider);
    final socket = socketService.socket;
    _attachSocketListeners(socket);

    if (token != null && token.isNotEmpty) {
      socketService.connect(token);
    } else if (mounted) {
      setState(() => _errorBanner = 'Authentication token missing — please log in again.');
    }

    if (socket.connected) {
      _isSocketConnected = true;
      _joinSocketRoom(socket);
    }

    if (mounted) {
      setState(() => _isInit = true);
    }
  }

  Future<void> _acquireLocalMedia(bool wantVideo) async {
    try {
      await Permission.microphone.request();
      if (wantVideo) {
        await Permission.camera.request();
      }
    } catch (e) {
      debugPrint('Permission request error: $e');
    }

    try {
      final stream = await navigator.mediaDevices.getUserMedia({
        'audio': true,
        'video': wantVideo ? {'facingMode': 'user'} : false,
      });
      if (_disposed) {
        await _stopStream(stream);
        return;
      }
      _localStream = stream;
      if (_localRendererReady) {
        _localRenderer.srcObject = stream;
      }
      try {
        await Helper.setSpeakerphoneOn(wantVideo);
      } catch (_) {}
    } catch (e) {
      debugPrint('Primary getUserMedia failed: $e');
      if (wantVideo) {
        try {
          final audioOnly = await navigator.mediaDevices.getUserMedia({
            'audio': true,
            'video': false,
          });
          if (_disposed) {
            await _stopStream(audioOnly);
            return;
          }
          _localStream = audioOnly;
          if (mounted) {
            setState(() {
              _isCamOn = false;
              _mediaWarning = 'Camera unavailable — joined with audio only.';
            });
          }
          return;
        } catch (audioErr) {
          debugPrint('Audio fallback failed: $audioErr');
        }
      }
      if (mounted) {
        setState(() {
          _isMicOn = false;
          _isCamOn = false;
          _mediaWarning = 'Microphone/camera access denied — joined in listen-only mode.';
        });
      }
    }
  }

  void _attachSocketListeners(dynamic socket) {
    _detachSocketListeners(socket);

    _socketDisposers.addAll([
      socket.on('connect', (_) {
        if (_disposed) return;
        if (mounted) {
          setState(() {
            _isSocketConnected = true;
            if (_errorBanner != null &&
                (_errorBanner!.contains('Signaling') || _errorBanner!.contains('Could not verify'))) {
              _errorBanner = null;
            }
          });
        }
        _joinSocketRoom(socket);
      }),
      socket.on('connect_error', (err) {
        if (_disposed) return;
        debugPrint('Huddle socket connect_error: $err');
        if (mounted) {
          setState(() {
            _isSocketConnected = false;
            _errorBanner = 'Signaling connection failed ($err). Retrying...';
          });
        }
      }),
      socket.on('disconnect', (_) {
        if (_disposed) return;
        _hasJoinedSocketRoom = false;
        if (mounted) setState(() => _isSocketConnected = false);
      }),
      socket.on('room-joined', (data) async {
        if (_disposed || data is! Map) return;
        final participants = (data['participants'] as List?) ?? [];
        for (final p in participants) {
          if (p is! Map) continue;
          final peerSocketId = p['socketId']?.toString() ?? '';
          if (peerSocketId.isEmpty) continue;
          final peerName = p['userName']?.toString() ?? 'Partner';
          final peerUserId = p['userId']?.toString();

          final peer = await _getOrCreatePeer(
            socket,
            peerSocketId,
            peerName,
            remoteUserId: peerUserId,
          );
          final pc = peer.pc;
          if (pc != null) {
            try {
              final offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              socket.emit('offer', {
                'to': peerSocketId,
                'offer': {'sdp': offer.sdp, 'type': offer.type},
              });
            } catch (e) {
              debugPrint('Offer creation error: $e');
            }
          }
        }
        if (mounted) setState(() {});
      }),
      socket.on('user-joined', (data) async {
        if (_disposed || data is! Map) return;
        final peerSocketId = data['socketId']?.toString() ?? '';
        if (peerSocketId.isEmpty) return;
        final peerName = data['userName']?.toString() ?? 'Partner';
        final peerUserId = data['userId']?.toString();
        await _getOrCreatePeer(
          socket,
          peerSocketId,
          peerName,
          remoteUserId: peerUserId,
        );
        if (mounted) setState(() {});
      }),
      socket.on('offer', (data) async {
        if (_disposed || data is! Map) return;
        final from = data['from']?.toString() ?? '';
        final offerMap = data['offer'];
        if (from.isEmpty || offerMap is! Map) return;
        final peerName = data['userName']?.toString() ?? 'Partner';
        final peerUserId = data['userId']?.toString();

        final peer = await _getOrCreatePeer(
          socket,
          from,
          peerName,
          remoteUserId: peerUserId,
        );
        final pc = peer.pc;
        if (pc == null) return;

        try {
          await pc.setRemoteDescription(
            RTCSessionDescription(
              offerMap['sdp']?.toString(),
              offerMap['type']?.toString(),
            ),
          );
          peer.hasRemoteDescription = true;
          await _flushPendingIce(from, pc);

          final answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('answer', {
            'to': from,
            'answer': {'sdp': answer.sdp, 'type': answer.type},
          });
        } catch (e) {
          debugPrint('Error handling offer: $e');
        }
      }),
      socket.on('answer', (data) async {
        if (_disposed || data is! Map) return;
        final from = data['from']?.toString() ?? '';
        final answerMap = data['answer'];
        if (from.isEmpty || answerMap is! Map) return;

        final peer = _peers[from] ?? await _peerCreationFutures[from];
        final pc = peer?.pc;
        if (peer == null || pc == null) return;

        try {
          await pc.setRemoteDescription(
            RTCSessionDescription(
              answerMap['sdp']?.toString(),
              answerMap['type']?.toString(),
            ),
          );
          peer.hasRemoteDescription = true;
          await _flushPendingIce(from, pc);
        } catch (e) {
          debugPrint('Error handling answer: $e');
        }
      }),
      socket.on('ice-candidate', (data) async {
        if (_disposed || data is! Map) return;
        final from = data['from']?.toString() ?? '';
        final candMap = data['candidate'];
        if (from.isEmpty || candMap is! Map) return;

        final candidateStr = candMap['candidate']?.toString();
        if (candidateStr == null || candidateStr.isEmpty) return;
        final sdpMid = candMap['sdpMid']?.toString();
        final sdpMLineIndex = (candMap['sdpMLineIndex'] as num?)?.toInt();

        final candidate = RTCIceCandidate(candidateStr, sdpMid, sdpMLineIndex);
        final peer = _peers[from];
        if (peer != null && peer.pc != null && peer.hasRemoteDescription) {
          try {
            await peer.pc!.addCandidate(candidate);
          } catch (e) {
            debugPrint('addCandidate error: $e');
          }
        } else {
          _pendingIce.putIfAbsent(from, () => []).add(candidate);
        }
      }),
      socket.on('media-state-changed', (data) {
        if (_disposed || data is! Map) return;
        final sid = data['socketId']?.toString() ?? '';
        final peer = _peers[sid];
        if (peer != null && mounted) {
          setState(() {
            peer.isMicOn = data['isMicOn'] != false;
            peer.isCamOn = data['isCamOn'] != false;
          });
        }
      }),
      socket.on('user-left', (data) async {
        if (_disposed || data is! Map) return;
        final sid = data['socketId']?.toString() ?? '';
        if (sid.isNotEmpty) {
          await _removePeer(sid);
        }
      }),
      socket.on('room-chat-message', (data) {
        if (_disposed || data is! Map) return;
        final authUser = ref.read(authProvider).user;
        final myName = authUser?['name']?.toString() ?? 'Founder';
        final senderName = data['senderName']?.toString() ?? 'Participant';
        final text = data['text']?.toString() ?? '';
        if (text.isEmpty) return;

        final tsRaw = data['timestamp']?.toString();
        final ts = tsRaw != null ? (DateTime.tryParse(tsRaw)?.toLocal() ?? DateTime.now()) : DateTime.now();

        if (mounted) {
          setState(() {
            _chatMessages.add(
              _RoomChatMessage(
                senderName: senderName,
                text: text,
                timestamp: ts,
                isSelf: senderName == myName,
              ),
            );
            if (!_chatOpen) _unreadChatCount++;
          });
        }
      }),
      socket.on('room-timer-started', (data) {
        if (_disposed || data is! Map) return;
        final startedAt = data['startedAt']?.toString();
        final duration = (data['durationMinutes'] as num?)?.toInt() ?? _totalDurationMinutes;
        _startCountdown(startedAt, duration);
      }),
      socket.on('room-timer-status', (data) {
        if (_disposed || data is! Map) return;
        final startedAt = data['startedAt']?.toString();
        final duration = (data['durationMinutes'] as num?)?.toInt() ?? _totalDurationMinutes;
        _startCountdown(startedAt, duration);
      }),
      socket.on('room-ended', (_) {
        if (_disposed || !mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('This huddle call has expired and ended.')),
        );
        _leaveCall();
      }),
      socket.on('room-error', (data) {
        if (_disposed || !mounted) return;
        final err = (data is Map ? data['error']?.toString() : null) ?? 'Huddle room error.';
        setState(() => _errorBanner = err);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
      }),
    ]);
  }

  void _detachSocketListeners(dynamic socket) {
    for (final disposeListener in _socketDisposers) {
      try {
        disposeListener();
      } catch (_) {}
    }
    _socketDisposers.clear();
  }

  void _joinSocketRoom(dynamic socket) {
    if (_hasJoinedSocketRoom) return;
    _hasJoinedSocketRoom = true;
    final authUser = ref.read(authProvider).user;
    final userName = authUser?['name']?.toString() ?? 'Founder';
    socket.emit('join-room', {
      'roomCode': _normalizedRoomCode,
      'userName': userName,
    });
  }

  Future<RTCVideoRenderer> _ensurePeerRenderer(_RemotePeerState peer) async {
    if (peer.renderer != null) return peer.renderer!;
    if (peer.rendererInitFuture != null) return peer.rendererInitFuture!;

    final future = () async {
      final renderer = RTCVideoRenderer();
      await renderer.initialize();
      if (_disposed) {
        await renderer.dispose();
        return renderer;
      }
      peer.renderer = renderer;
      return renderer;
    }();
    peer.rendererInitFuture = future;
    return future;
  }

  Future<_RemotePeerState> _getOrCreatePeer(
    dynamic socket,
    String remoteSocketId,
    String remoteName, {
    String? remoteUserId,
  }) async {
    final existing = _peers[remoteSocketId];
    if (existing != null && existing.pc != null) {
      if (remoteName != 'Partner' && existing.userName == 'Partner') {
        existing.userName = remoteName;
      }
      if (remoteUserId != null && existing.userId == null) {
        existing.userId = remoteUserId;
      }
      return existing;
    }

    final inflight = _peerCreationFutures[remoteSocketId];
    if (inflight != null) {
      final resolved = await inflight;
      if (remoteName != 'Partner' && resolved.userName == 'Partner') {
        resolved.userName = remoteName;
      }
      return resolved;
    }

    final future = _createPeerInternal(
      socket,
      remoteSocketId,
      remoteName,
      remoteUserId: remoteUserId,
    );
    _peerCreationFutures[remoteSocketId] = future;
    try {
      return await future;
    } finally {
      _peerCreationFutures.remove(remoteSocketId);
    }
  }

  Future<_RemotePeerState> _createPeerInternal(
    dynamic socket,
    String remoteSocketId,
    String remoteName, {
    String? remoteUserId,
  }) async {
    final peer = _peers[remoteSocketId] ??
        _RemotePeerState(
          socketId: remoteSocketId,
          userId: remoteUserId,
          userName: remoteName,
          isCamOn: _isVideo,
        );
    _peers[remoteSocketId] = peer;

    final pc = await createPeerConnection(_buildRtcConfig());
    peer.pc = pc;

    var hasAudio = false;
    var hasVideo = false;
    if (_localStream != null) {
      for (final track in _localStream!.getTracks()) {
        if (track.kind == 'audio') hasAudio = true;
        if (track.kind == 'video') hasVideo = true;
        await pc.addTrack(track, _localStream!);
      }
    }
    if (!hasAudio) {
      try {
        await pc.addTransceiver(
          kind: RTCRtpMediaType.RTCRtpMediaTypeAudio,
          init: RTCRtpTransceiverInit(direction: TransceiverDirection.RecvOnly),
        );
      } catch (_) {}
    }
    if (!hasVideo && _isVideo) {
      try {
        await pc.addTransceiver(
          kind: RTCRtpMediaType.RTCRtpMediaTypeVideo,
          init: RTCRtpTransceiverInit(direction: TransceiverDirection.RecvOnly),
        );
      } catch (_) {}
    }

    pc.onIceCandidate = (RTCIceCandidate candidate) {
      if (_disposed || candidate.candidate == null) return;
      socket.emit('ice-candidate', {
        'to': remoteSocketId,
        'candidate': {
          'candidate': candidate.candidate,
          'sdpMid': candidate.sdpMid,
          'sdpMLineIndex': candidate.sdpMLineIndex,
        },
      });
    };

    pc.onTrack = (RTCTrackEvent event) async {
      if (_disposed) return;
      MediaStream? stream = event.streams.isNotEmpty ? event.streams.first : peer.stream;
      if (stream == null) {
        stream = await createLocalMediaStream('remote_$remoteSocketId');
      }
      if (event.streams.isEmpty) {
        await stream.addTrack(event.track);
      }

      peer.stream = stream;
      final renderer = await _ensurePeerRenderer(peer);
      if (!_disposed) {
        renderer.srcObject = stream;
        if (mounted) setState(() {});
      }
    };

    Future<void> triggerIceRestart(String reason) async {
      if (_disposed) return;
      if (mounted) {
        setState(() => _mediaWarning = reason);
      }
      final now = DateTime.now();
      final lastAttempt = _lastIceRestart[remoteSocketId];
      if (lastAttempt != null && now.difference(lastAttempt).inSeconds < 5) {
        return;
      }
      _lastIceRestart[remoteSocketId] = now;

      if (!socket.connected) return;
      try {
        await pc.restartIce();
        final offer = await pc.createOffer({'iceRestart': true});
        await pc.setLocalDescription(offer);
        socket.emit('offer', {
          'to': remoteSocketId,
          'offer': {
            'sdp': offer.sdp,
            'type': offer.type,
          },
        });
      } catch (e) {
        debugPrint('ICE restart renegotiation failed: $e');
      }
    }

    void clearIceWarning() {
      if (mounted &&
          _mediaWarning != null &&
          (_mediaWarning!.contains('ICE') || _mediaWarning!.contains('NAT/firewall'))) {
        setState(() => _mediaWarning = null);
      }
    }

    pc.onIceConnectionState = (RTCIceConnectionState state) {
      if (_disposed) return;
      if (state == RTCIceConnectionState.RTCIceConnectionStateFailed) {
        unawaited(triggerIceRestart('Peer network interrupted — retrying ICE...'));
      } else if (state == RTCIceConnectionState.RTCIceConnectionStateConnected ||
          state == RTCIceConnectionState.RTCIceConnectionStateCompleted) {
        clearIceWarning();
      }
    };

    pc.onConnectionState = (RTCPeerConnectionState state) {
      if (state == RTCPeerConnectionState.RTCPeerConnectionStateClosed) {
        _removePeer(remoteSocketId);
      } else if (state == RTCPeerConnectionState.RTCPeerConnectionStateFailed) {
        unawaited(triggerIceRestart('Peer WebRTC connection failed (NAT/firewall). Retrying...'));
      } else if (state == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
        clearIceWarning();
      }
    };

    return peer;
  }

  Future<void> _flushPendingIce(String remoteSocketId, RTCPeerConnection pc) async {
    final queued = _pendingIce.remove(remoteSocketId);
    if (queued == null || queued.isEmpty) return;
    for (final c in queued) {
      try {
        await pc.addCandidate(c);
      } catch (e) {
        debugPrint('Queued ICE candidate error: $e');
      }
    }
  }

  Future<void> _removePeer(String socketId) async {
    _pendingIce.remove(socketId);
    final peer = _peers.remove(socketId);
    if (peer != null) {
      try {
        await peer.pc?.close();
      } catch (_) {}
      try {
        peer.renderer?.srcObject = null;
        await peer.renderer?.dispose();
      } catch (_) {}
    }
    if (mounted) setState(() {});
  }

  void _startCountdown(String? startedAtStr, int durationMinutes) {
    if (startedAtStr == null || startedAtStr.isEmpty) return;
    _countdownTimer?.cancel();

    final parsed = DateTime.tryParse(startedAtStr);
    if (parsed == null) return;

    final endTime = parsed.toLocal().add(Duration(minutes: durationMinutes));
    if (mounted) {
      setState(() {
        _timerStarted = true;
        _secondsLeft = endTime.difference(DateTime.now()).inSeconds.clamp(0, durationMinutes * 60);
      });
    }

    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      final diff = endTime.difference(DateTime.now());
      if (diff.isNegative) {
        timer.cancel();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('This huddle call has expired and ended.')),
          );
          _leaveCall();
        }
      } else if (mounted) {
        setState(() => _secondsLeft = diff.inSeconds);
      }
    });
  }

  String _formatTimeLeft() {
    if (!_timerStarted) return '${_totalDurationMinutes.toString().padLeft(2, '0')}:00 · WAITING';
    if (_secondsLeft <= 0) return 'EXPIRED';
    final mins = _secondsLeft ~/ 60;
    final secs = _secondsLeft % 60;
    return '${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
  }

  void _toggleMic() {
    final next = !_isMicOn;
    final audioTracks = _localStream?.getAudioTracks() ?? [];
    for (final t in audioTracks) {
      t.enabled = next;
    }
    setState(() => _isMicOn = next);
    ref.read(socketServiceProvider).socket.emit('media-state-changed', {
      'roomCode': _normalizedRoomCode,
      'isMicOn': next,
      'isCamOn': _isCamOn,
    });
  }

  void _toggleCamera() {
    if (!_isVideo) return;
    final next = !_isCamOn;
    final videoTracks = _localStream?.getVideoTracks() ?? [];
    for (final t in videoTracks) {
      t.enabled = next;
    }
    setState(() => _isCamOn = next);
    ref.read(socketServiceProvider).socket.emit('media-state-changed', {
      'roomCode': _normalizedRoomCode,
      'isMicOn': _isMicOn,
      'isCamOn': next,
    });
  }

  Future<void> _switchCamera() async {
    if (!_isVideo) return;
    final videoTracks = _localStream?.getVideoTracks() ?? [];
    if (videoTracks.isEmpty) return;
    try {
      await Helper.switchCamera(videoTracks.first);
    } catch (e) {
      debugPrint('Switch camera error: $e');
    }
  }

  Future<void> _toggleSpeaker() async {
    final next = !_isSpeakerOn;
    try {
      await Helper.setSpeakerphoneOn(next);
      if (mounted) setState(() => _isSpeakerOn = next);
    } catch (e) {
      debugPrint('Speaker toggle error: $e');
    }
  }

  void _sendChatMessage() {
    final text = _chatCtrl.text.trim();
    if (text.isEmpty) return;
    final authUser = ref.read(authProvider).user;
    final senderName = authUser?['name']?.toString() ?? 'Founder';
    ref.read(socketServiceProvider).socket.emit('room-chat-message', {
      'roomCode': _normalizedRoomCode,
      'text': text,
      'senderName': senderName,
    });
    _chatCtrl.clear();
  }

  void _openChatSheet() {
    setState(() {
      _chatOpen = true;
      _unreadChatCount = 0;
    });
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.darkCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return Padding(
              padding: EdgeInsets.only(
                left: 16,
                right: 16,
                top: 16,
                bottom: MediaQuery.of(ctx).viewInsets.bottom + 16,
              ),
              child: SizedBox(
                height: 380,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'IN-CALL CHAT',
                          style: GoogleFonts.jetBrainsMono(
                            color: Colors.white70,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 1.2,
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close, color: Colors.white54, size: 18),
                          onPressed: () => Navigator.pop(ctx),
                        ),
                      ],
                    ),
                    Divider(color: AppTheme.darkBorder, height: 1),
                    const SizedBox(height: 10),
                    Expanded(
                      child: _chatMessages.isEmpty
                          ? Center(
                              child: Text(
                                'No messages yet. Say hello to start the thread.',
                                style: GoogleFonts.inter(color: Colors.white38, fontSize: 12),
                              ),
                            )
                          : ListView.builder(
                              itemCount: _chatMessages.length,
                              itemBuilder: (_, i) {
                                final m = _chatMessages[i];
                                return Align(
                                  alignment: m.isSelf ? Alignment.centerRight : Alignment.centerLeft,
                                  child: Container(
                                    margin: const EdgeInsets.only(bottom: 8),
                                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                    constraints: const BoxConstraints(maxWidth: 260),
                                    decoration: BoxDecoration(
                                      color: m.isSelf ? Colors.white : const Color(0xFF16161C),
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(color: AppTheme.darkBorder),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          m.senderName,
                                          style: GoogleFonts.jetBrainsMono(
                                            color: m.isSelf ? Colors.black54 : Colors.white54,
                                            fontSize: 9,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          m.text,
                                          style: GoogleFonts.inter(
                                            color: m.isSelf ? Colors.black : Colors.white,
                                            fontSize: 13,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _chatCtrl,
                            style: const TextStyle(color: Colors.white, fontSize: 13),
                            decoration: InputDecoration(
                              hintText: 'Message call participants...',
                              hintStyle: const TextStyle(color: Colors.white38, fontSize: 12),
                              filled: true,
                              fillColor: const Color(0xFF121216),
                              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(12),
                                borderSide: BorderSide(color: AppTheme.darkBorder),
                              ),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(12),
                                borderSide: BorderSide(color: AppTheme.darkBorder),
                              ),
                            ),
                            onSubmitted: (_) {
                              _sendChatMessage();
                              setSheetState(() {});
                            },
                          ),
                        ),
                        const SizedBox(width: 8),
                        IconButton(
                          style: IconButton.styleFrom(
                            backgroundColor: Colors.white,
                            foregroundColor: Colors.black,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          icon: const Icon(Icons.send, size: 18),
                          onPressed: () {
                            _sendChatMessage();
                            setSheetState(() {});
                          },
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    ).whenComplete(() {
      if (mounted) setState(() => _chatOpen = false);
    });
  }

  Future<void> _stopStream(MediaStream? stream) async {
    if (stream == null) return;
    for (final t in stream.getTracks()) {
      try {
        await t.stop();
      } catch (_) {}
    }
    try {
      await stream.dispose();
    } catch (_) {}
  }

  Future<void> _cleanupCall() async {
    _countdownTimer?.cancel();
    _countdownTimer = null;

    try {
      final socket = ref.read(socketServiceProvider).socket;
      if (_hasJoinedSocketRoom) {
        socket.emit('leave-room', {'roomCode': _normalizedRoomCode});
        _hasJoinedSocketRoom = false;
      }
      _detachSocketListeners(socket);
    } catch (_) {}

    for (final peer in _peers.values.toList()) {
      try {
        await peer.pc?.close();
      } catch (_) {}
      try {
        peer.renderer?.srcObject = null;
        await peer.renderer?.dispose();
      } catch (_) {}
    }
    _peers.clear();
    _pendingIce.clear();

    await _stopStream(_localStream);
    _localStream = null;

    if (_localRendererReady) {
      try {
        _localRenderer.srcObject = null;
        await _localRenderer.dispose();
      } catch (_) {}
      _localRendererReady = false;
    }
  }

  Future<void> _leaveCall() async {
    await _cleanupCall();
    if (mounted) {
      Navigator.pop(context);
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _chatCtrl.dispose();
    unawaited(_cleanupCall());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_isInit) {
      return const Scaffold(
        backgroundColor: Colors.black,
        body: Center(child: CircularProgressIndicator(color: Colors.white)),
      );
    }

    final authUser = ref.read(authProvider).user;
    final displayName = authUser?['name']?.toString() ?? 'You';
    final remoteList = _peers.values.toList();

    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Column(
          children: [
            // Top Bar
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: Row(
                children: [
                  InkWell(
                    onTap: _leaveCall,
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      width: 38,
                      height: 38,
                      decoration: BoxDecoration(
                        color: AppTheme.darkCard,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: AppTheme.darkBorder),
                      ),
                      child: const Icon(Icons.arrow_back, color: Colors.white70, size: 18),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: InkWell(
                      onTap: () {
                        Clipboard.setData(ClipboardData(text: widget.roomId));
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Room code copied to clipboard')),
                        );
                      },
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          color: AppTheme.darkCard,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              _isVideo ? Icons.videocam_outlined : Icons.mic_none,
                              color: Colors.white70,
                              size: 14,
                            ),
                            const SizedBox(width: 6),
                            Flexible(
                              child: Text(
                                widget.roomId,
                                overflow: TextOverflow.ellipsis,
                                style: GoogleFonts.jetBrainsMono(
                                  color: Colors.white,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            const SizedBox(width: 6),
                            const Icon(Icons.copy, color: Colors.white38, size: 12),
                          ],
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: AppTheme.darkCard,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppTheme.darkBorder),
                    ),
                    child: Text(
                      _formatTimeLeft(),
                      style: GoogleFonts.jetBrainsMono(
                        color: _timerStarted ? AppTheme.successGreen : Colors.white70,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  _socketStatusBadge(),
                ],
              ),
            ),

            if (_mediaWarning != null || _errorBanner != null)
              Container(
                margin: const EdgeInsets.fromLTRB(16, 4, 16, 4),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: const Color(0xFF18181B),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.amber.withOpacity(0.35)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.info_outline, color: Colors.amberAccent, size: 15),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _errorBanner ?? _mediaWarning ?? '',
                        style: GoogleFonts.inter(color: Colors.white70, fontSize: 11),
                      ),
                    ),
                  ],
                ),
              ),

            // Call Stage
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Stack(
                  children: [
                    if (remoteList.isEmpty)
                      _buildWaitingStage(displayName)
                    else if (remoteList.length == 1)
                      _buildPeerTile(remoteList.first)
                    else
                      GridView.builder(
                        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 2,
                          mainAxisSpacing: 12,
                          crossAxisSpacing: 12,
                          childAspectRatio: 0.78,
                        ),
                        itemCount: remoteList.length,
                        itemBuilder: (_, idx) => _buildPeerTile(remoteList[idx]),
                      ),

                    // Local PiP Preview (Video mode)
                    if (_isVideo && _localRendererReady)
                      Positioned(
                        right: 12,
                        bottom: 12,
                        child: Container(
                          width: 112,
                          height: 156,
                          decoration: BoxDecoration(
                            color: AppTheme.darkCard,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: Colors.white24, width: 1.5),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withOpacity(0.5),
                                blurRadius: 16,
                                offset: const Offset(0, 6),
                              ),
                            ],
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              if (_isCamOn && _localStream != null)
                                RTCVideoView(
                                  _localRenderer,
                                  mirror: true,
                                  objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
                                )
                              else
                                Center(
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      CircleAvatar(
                                        radius: 20,
                                        backgroundColor: Colors.white12,
                                        child: Text(
                                          displayName.isNotEmpty ? displayName[0].toUpperCase() : 'Y',
                                          style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold),
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        'CAM OFF',
                                        style: GoogleFonts.jetBrainsMono(color: Colors.white54, fontSize: 9),
                                      ),
                                    ],
                                  ),
                                ),
                              Positioned(
                                left: 8,
                                bottom: 8,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: Colors.black87,
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    'You',
                                    style: GoogleFonts.inter(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w600),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),

            // Bottom Control Bar
            Container(
              margin: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  _controlBtn(
                    icon: _isMicOn ? Icons.mic : Icons.mic_off,
                    label: _isMicOn ? 'Mute' : 'Unmute',
                    active: _isMicOn,
                    dangerWhenOff: true,
                    onTap: _toggleMic,
                  ),
                  if (_isVideo)
                    _controlBtn(
                      icon: _isCamOn ? Icons.videocam : Icons.videocam_off,
                      label: _isCamOn ? 'Video' : 'Cam Off',
                      active: _isCamOn,
                      dangerWhenOff: true,
                      onTap: _toggleCamera,
                    ),
                  if (_isVideo)
                    _controlBtn(
                      icon: Icons.cameraswitch_outlined,
                      label: 'Flip',
                      active: true,
                      onTap: _switchCamera,
                    ),
                  _controlBtn(
                    icon: _isSpeakerOn ? Icons.volume_up_outlined : Icons.hearing_outlined,
                    label: _isSpeakerOn ? 'Speaker' : 'Earpiece',
                    active: _isSpeakerOn,
                    onTap: _toggleSpeaker,
                  ),
                  _controlBtn(
                    icon: Icons.chat_bubble_outline,
                    label: 'Chat',
                    active: true,
                    badgeCount: _unreadChatCount,
                    onTap: _openChatSheet,
                  ),
                  InkWell(
                    onTap: _leaveCall,
                    borderRadius: BorderRadius.circular(14),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFEF4444),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: const Icon(Icons.call_end, color: Colors.white, size: 22),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildWaitingStage(String displayName) {
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            width: 84,
            height: 84,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: Colors.white.withOpacity(0.06),
              border: Border.all(color: Colors.white24),
            ),
            child: Center(
              child: Text(
                displayName.isNotEmpty ? displayName[0].toUpperCase() : 'F',
                style: GoogleFonts.outfit(
                  color: Colors.white,
                  fontSize: 28,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ),
          const SizedBox(height: 18),
          Text(
            _isVideo ? 'Video Huddle Ready' : 'Voice Huddle Ready',
            style: GoogleFonts.outfit(
              color: Colors.white,
              fontSize: 18,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Waiting for partner to join room ${widget.roomId}...',
            style: GoogleFonts.inter(color: Colors.white54, fontSize: 12),
          ),
          const SizedBox(height: 14),
          Text(
            'Web & mobile users connect directly · No external login',
            style: GoogleFonts.jetBrainsMono(color: Colors.white38, fontSize: 10),
          ),
        ],
      ),
    );
  }

  Widget _buildPeerTile(_RemotePeerState peer) {
    final showVideo = _isVideo && peer.isCamOn && peer.renderer != null && peer.stream != null;
    final initial = peer.userName.isNotEmpty ? peer.userName[0].toUpperCase() : 'P';

    return Container(
      width: double.infinity,
      height: double.infinity,
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (showVideo)
            RTCVideoView(
              peer.renderer!,
              objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
            )
          else
            Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Container(
                  width: 82,
                  height: 82,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: Colors.white.withOpacity(0.07),
                    border: Border.all(color: Colors.white24),
                  ),
                  child: Center(
                    child: Text(
                      initial,
                      style: GoogleFonts.outfit(
                        color: Colors.white,
                        fontSize: 28,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  peer.userName,
                  style: GoogleFonts.outfit(
                    color: Colors.white,
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  _isVideo ? 'CAMERA OFF' : 'VOICE CONNECTED',
                  style: GoogleFonts.jetBrainsMono(color: Colors.white54, fontSize: 10),
                ),
              ],
            ),

          // Hidden audio renderer keeps audio playing in voice-only or camera-off mode
          if (!showVideo && peer.renderer != null && peer.stream != null)
            SizedBox(
              width: 1,
              height: 1,
              child: RTCVideoView(peer.renderer!),
            ),

          Positioned(
            left: 12,
            bottom: 12,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: Colors.black.withOpacity(0.75),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    peer.userName,
                    style: GoogleFonts.inter(
                      color: Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Icon(
                    peer.isMicOn ? Icons.mic : Icons.mic_off,
                    size: 13,
                    color: peer.isMicOn ? AppTheme.successGreen : Colors.redAccent,
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _controlBtn({
    required IconData icon,
    required String label,
    required bool active,
    required VoidCallback onTap,
    bool dangerWhenOff = false,
    int badgeCount = 0,
  }) {
    final bgColor = !active && dangerWhenOff
        ? Colors.redAccent.withOpacity(0.16)
        : Colors.white.withOpacity(0.06);
    final fgColor = !active && dangerWhenOff
        ? Colors.redAccent
        : (active ? Colors.white : Colors.white54);

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Stack(
            clipBehavior: Clip.none,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: bgColor,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Icon(icon, color: fgColor, size: 20),
              ),
              if (badgeCount > 0)
                Positioned(
                  right: -4,
                  top: -4,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                    decoration: const BoxDecoration(
                      color: AppTheme.successGreen,
                      shape: BoxShape.circle,
                    ),
                    child: Text(
                      '$badgeCount',
                      style: const TextStyle(color: Colors.black, fontSize: 9, fontWeight: FontWeight.bold),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: GoogleFonts.inter(color: Colors.white60, fontSize: 10, fontWeight: FontWeight.w500),
          ),
        ],
      ),
    );
  }

  Widget _socketStatusBadge() {
    final statusColor = _isSocketConnected ? AppTheme.successGreen : Colors.orangeAccent;
    final statusText = _isSocketConnected ? 'LIVE' : 'SYNC';

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: statusColor.withOpacity(0.12),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: statusColor.withOpacity(0.28)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: statusColor, shape: BoxShape.circle),
          ),
          const SizedBox(width: 5),
          Text(
            statusText,
            style: GoogleFonts.jetBrainsMono(
              color: statusColor,
              fontSize: 10,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/api_client.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import 'griller_voice_service.dart';

class _JudgeMeta {
  final String id;
  final String name;
  final String title;
  final String firm;
  final String specialty;
  final List<String> focus;
  final String avatar;
  final String shortDesc;
  final String initials;
  final Color accent;

  const _JudgeMeta({
    required this.id,
    required this.name,
    required this.title,
    required this.firm,
    required this.specialty,
    required this.focus,
    required this.avatar,
    required this.shortDesc,
    required this.initials,
    required this.accent,
  });
}

const Map<String, _JudgeMeta> _kJudges = {
  'vikram': _JudgeMeta(
    id: 'vikram',
    name: 'Vikram Malhotra',
    title: 'Managing Director',
    firm: 'Apex Ventures',
    specialty: 'Business Metrics',
    focus: ['Unit Economics', 'CAC / LTV', 'Retention', 'Payback Period'],
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200',
    shortDesc: 'Scrutinises margins, cohort data, and capital efficiency above all else.',
    initials: 'VM',
    accent: Color(0xFF60A5FA),
  ),
  'garry': _JudgeMeta(
    id: 'garry',
    name: 'Garry Tan',
    title: 'President & Partner',
    firm: 'Initiative Capital',
    specialty: 'Product & PMF',
    focus: ['Shipping Velocity', 'Organic Growth', 'Technical Moat', 'NPS'],
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&q=80&w=200',
    shortDesc: 'Obsessed with product depth, viral loops, and builder momentum.',
    initials: 'GT',
    accent: Color(0xFF34D399),
  ),
  'aarav': _JudgeMeta(
    id: 'aarav',
    name: 'Aarav Sharma',
    title: 'Syndicate Lead',
    firm: 'Ganga Angels',
    specialty: 'Vision & TAM',
    focus: ['Founder Story', 'Market Size', 'Long-term Vision', 'Why Now'],
    avatar: 'https://images.unsplash.com/photo-1542909168-82c3e7fdca5c?auto=format&fit=crop&q=80&w=200',
    shortDesc: 'Searches for extraordinary conviction, massive addressable scale, and grit.',
    initials: 'AS',
    accent: Color(0xFFFB923C),
  ),
};

class _FeedMessage {
  final String id;
  final String speaker; // 'judge' | 'founder'
  final String? judgeId;
  final String text;
  final String timestamp;
  final bool isVoice;
  final int round;

  const _FeedMessage({
    required this.id,
    required this.speaker,
    this.judgeId,
    required this.text,
    required this.timestamp,
    this.isVoice = false,
    this.round = 1,
  });
}

class PitchGrillerView extends ConsumerStatefulWidget {
  const PitchGrillerView({super.key});

  @override
  ConsumerState<PitchGrillerView> createState() => _PitchGrillerViewState();
}

class _PitchGrillerViewState extends ConsumerState<PitchGrillerView> with SingleTickerProviderStateMixin {
  final _nameCtrl = TextEditingController();
  final _industryCtrl = TextEditingController(text: 'FinTech / SaaS');
  final _pitchCtrl = TextEditingController();
  final _replyCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();

  late final GrillerVoiceService _voice;
  late final AnimationController _waveCtrl;

  String _stage = 'setup'; // 'setup' | 'grilling' | 'verdict'
  String? _sessionId;
  String _activeSpeaker = 'vikram';
  int _roundNumber = 1;
  bool _loading = false;

  // Stage 2 boardroom state
  String _boardroomTab = 'stage'; // 'stage' | 'chat' | 'transcript'
  final Map<String, double> _judgeScores = {'vikram': 50, 'garry': 50, 'aarav': 50};
  final Map<String, String> _judgeStatus = {'vikram': 'active', 'garry': 'active', 'aarav': 'active'};
  final List<_FeedMessage> _feedMessages = [];

  // Stage 3 verdict & syndicate report state
  String _overallVerdict = '';
  List<Map<String, dynamic>> _judgesVerdictData = [];
  Map<String, dynamic>? _combinedTermSheet;
  List<Map<String, dynamic>> _evaluations = [];
  Map<String, dynamic>? _report;
  String _reportTab = 'timeline'; // 'timeline' | 'evidence' | 'strengths' | 'recommendations'

  // Voice I/O state
  bool _voiceEnabled = true;
  bool _autoSendVoice = true;
  bool _preferWhisper = false;
  bool _wasVoiceInput = false;
  String? _speakingJudge;
  String? _recordingTarget; // 'pitch' | 'answer'
  String? _transcribingTarget; // 'pitch' | 'answer'
  int _recordingSeconds = 0;
  Timer? _recordingTimer;
  String _baseTextBeforeRecord = '';
  String _liveTranscript = '';
  bool _suppressAutoSendOnStop = false;

  @override
  void initState() {
    super.initState();
    _waveCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1100),
    )..repeat(reverse: true);
    _voice = GrillerVoiceService(dio: ref.read(apiClientProvider).dio)
      ..onSpeakingJudgeChanged = (judgeId) {
        if (mounted) {
          setState(() => _speakingJudge = judgeId);
        }
      };
  }

  @override
  void dispose() {
    _recordingTimer?.cancel();
    _waveCtrl.dispose();
    _voice.dispose();
    _nameCtrl.dispose();
    _industryCtrl.dispose();
    _pitchCtrl.dispose();
    _replyCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  String _formatNowTime() {
    final now = DateTime.now();
    final hour12 = now.hour % 12 == 0 ? 12 : now.hour % 12;
    final min = now.minute.toString().padLeft(2, '0');
    final period = now.hour >= 12 ? 'PM' : 'AM';
    return '$hour12:$min $period';
  }

  void _showSnack(String msg, {Color? backgroundColor}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg, style: GoogleFonts.inter(fontSize: 12.5, color: Colors.white)),
        backgroundColor: backgroundColor ?? AppTheme.darkCard,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  void _prefillDemo() {
    _nameCtrl.text = 'EcoScale AI';
    _industryCtrl.text = 'CleanTech SaaS';
    _pitchCtrl.text =
        'Automated carbon footprint analysis and compliance auditing platform for mid-sized supply chain corporations using live telemetry integrations.';
    setState(() {});
    _showSnack('Demo startup pitch loaded.');
  }

  Future<void> _startSession() async {
    if (_recordingTarget == 'pitch') {
      await _stopVoiceCapture(cancelWhisperUpload: true, suppressAutoSend: true);
    }
    if (_nameCtrl.text.trim().isEmpty || _pitchCtrl.text.trim().length < 15) {
      _showSnack('Enter a company name and a brief executive summary.');
      return;
    }
    _voice.stopPlayback();
    setState(() => _loading = true);
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/griller/start', data: {
        'startup_name': _nameCtrl.text.trim(),
        'industry': _industryCtrl.text.trim(),
        'elevator_pitch': _pitchCtrl.text.trim(),
      });
      final d = Map<String, dynamic>.from(resp.data as Map);
      final speaker = (d['active_speaker'] ?? 'vikram').toString();
      final firstQuestion = (d['first_question'] ?? '').toString();
      final judges = (d['judges'] as List<dynamic>?) ?? [];

      setState(() {
        _sessionId = d['session_id']?.toString();
        _activeSpeaker = speaker;
        _roundNumber = 1;
        _stage = 'grilling';
        _boardroomTab = 'stage';
        _overallVerdict = '';
        _judgesVerdictData = [];
        _combinedTermSheet = null;
        _evaluations = [];
        _report = null;
        for (final raw in judges) {
          final j = raw as Map;
          final id = j['id']?.toString();
          if (id != null) {
            _judgeScores[id] = ((j['score'] ?? 50) as num).toDouble();
            _judgeStatus[id] = (j['status'] ?? 'active').toString();
          }
        }
        _feedMessages
          ..clear()
          ..add(_FeedMessage(
            id: 'init-${DateTime.now().millisecondsSinceEpoch}',
            speaker: 'judge',
            judgeId: speaker,
            text: firstQuestion,
            timestamp: _formatNowTime(),
            round: 1,
          ));
      });

      if (firstQuestion.isNotEmpty) {
        _voice.enqueueJudgeSpeech([JudgeSpeechItem(judgeId: speaker, text: firstQuestion)]);
      }
    } catch (e) {
      _showSnack('Could not start boardroom: $e', backgroundColor: AppTheme.roseRed);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _sendReply([String? overrideText, bool isVoice = false]) async {
    if (_recordingTarget == 'answer') {
      await _stopVoiceCapture(cancelWhisperUpload: true, suppressAutoSend: true);
    }
    final msg = (overrideText ?? _replyCtrl.text).trim();
    if (msg.isEmpty || _sessionId == null || _loading) return;

    final voiceFlag = isVoice || _wasVoiceInput;
    _wasVoiceInput = false;
    final msgId = 'f-${DateTime.now().millisecondsSinceEpoch}';

    _voice.stopPlayback();
    setState(() {
      _feedMessages.add(_FeedMessage(
        id: msgId,
        speaker: 'founder',
        text: msg,
        timestamp: _formatNowTime(),
        isVoice: voiceFlag,
        round: _roundNumber,
      ));
      _replyCtrl.clear();
      _loading = true;
    });
    _scrollToBottom();

    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/griller/$_sessionId/respond', data: {
        'message': msg,
      });
      final d = Map<String, dynamic>.from(resp.data as Map);
      final judgesRaw = (d['judges'] as List<dynamic>?) ?? [];
      final speechQueue = <JudgeSpeechItem>[];

      setState(() {
        for (final raw in judgesRaw) {
          final j = raw as Map;
          final id = j['id']?.toString();
          if (id != null) {
            _judgeScores[id] = ((j['score'] ?? 50) as num).toDouble();
            _judgeStatus[id] = (j['status'] ?? 'active').toString();
          }
        }

        if (d['is_completed'] == true) {
          _overallVerdict = (d['verdict'] ?? 'COMPLETED').toString();
          _judgesVerdictData = judgesRaw.map((e) => Map<String, dynamic>.from(e as Map)).toList();
          _combinedTermSheet = d['combined_term_sheet'] != null
              ? Map<String, dynamic>.from(d['combined_term_sheet'] as Map)
              : null;
          _evaluations = ((d['evaluations'] as List<dynamic>?) ?? [])
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
          _report = d['report'] != null ? Map<String, dynamic>.from(d['report'] as Map) : null;
          _reportTab = 'timeline';
          _stage = 'verdict';
        } else {
          final prevFeedback = d['previous_feedback']?.toString() ?? '';
          final prevSpeaker = (d['previous_speaker'] ?? _activeSpeaker).toString();
          final nextSpeaker = (d['active_speaker'] ?? 'vikram').toString();
          final nextQ = d['next_question']?.toString() ?? '';
          final nextRound = ((d['current_question_index'] ?? _roundNumber) as num).toInt() + 1;
          final ts = _formatNowTime();

          if (prevFeedback.isNotEmpty) {
            _feedMessages.add(_FeedMessage(
              id: 'fb-${DateTime.now().millisecondsSinceEpoch}-$prevSpeaker',
              speaker: 'judge',
              judgeId: prevSpeaker,
              text: prevFeedback,
              timestamp: ts,
              round: _roundNumber,
            ));
            speechQueue.add(JudgeSpeechItem(judgeId: prevSpeaker, text: prevFeedback));
          }
          if (nextQ.isNotEmpty) {
            _feedMessages.add(_FeedMessage(
              id: 'q-${DateTime.now().millisecondsSinceEpoch}-$nextSpeaker',
              speaker: 'judge',
              judgeId: nextSpeaker,
              text: nextQ,
              timestamp: ts,
              round: nextRound,
            ));
            speechQueue.add(JudgeSpeechItem(judgeId: nextSpeaker, text: nextQ));
          }
          _activeSpeaker = nextSpeaker;
          _roundNumber = nextRound.clamp(1, 5);
        }
      });
      _scrollToBottom();

      if (speechQueue.isNotEmpty) {
        _voice.enqueueJudgeSpeech(speechQueue);
      }
    } catch (e) {
      setState(() {
        _feedMessages.removeWhere((m) => m.id == msgId);
        if (_replyCtrl.text.trim().isEmpty) {
          _replyCtrl.text = msg;
        }
      });
      _showSnack('Reply failed: $e', backgroundColor: AppTheme.roseRed);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _replayLastQuestion() {
    for (var i = _feedMessages.length - 1; i >= 0; i--) {
      final m = _feedMessages[i];
      if (m.speaker == 'judge' && m.text.trim().isNotEmpty) {
        final judgeId = m.judgeId ?? _activeSpeaker;
        _voice.stopPlayback();
        _voice.enqueueJudgeSpeech([JudgeSpeechItem(judgeId: judgeId, text: m.text)], forcePlay: true);
        return;
      }
    }
    _showSnack('No judge question to replay yet.');
  }

  Future<void> _toggleVoiceCapture(String target) async {
    if (_recordingTarget == target) {
      await _stopVoiceCapture();
      return;
    }
    if (_recordingTarget != null || _transcribingTarget != null) return;

    final ctrl = target == 'pitch' ? _pitchCtrl : _replyCtrl;
    _baseTextBeforeRecord = ctrl.text.trim();
    _liveTranscript = '';
    _suppressAutoSendOnStop = false;

    final startResult = await _voice.startCapture(
      preferWhisper: _preferWhisper,
      onLiveTranscript: (partial) {
        if (!mounted || _recordingTarget != target) return;
        _liveTranscript = partial;
        final merged = _baseTextBeforeRecord.isEmpty
            ? partial
            : partial.isEmpty
                ? _baseTextBeforeRecord
                : '$_baseTextBeforeRecord $partial';
        ctrl.value = TextEditingValue(
          text: merged,
          selection: TextSelection.collapsed(offset: merged.length),
        );
        setState(() {});
      },
      onSttInterrupted: (reason) {
        if (!mounted || _recordingTarget != target) return;
        if (reason == 'done' && _liveTranscript.isNotEmpty) {
          unawaited(_stopVoiceCapture());
        } else if (reason != 'done') {
          unawaited(_stopVoiceCapture(suppressAutoSend: true));
          _showSnack('Live speech error ($reason). Switching to Whisper recommended.');
        }
      },
    );

    if (!startResult.started) {
      if (startResult.errorMessage != null) {
        _showSnack(startResult.errorMessage!, backgroundColor: AppTheme.roseRed);
      }
      return;
    }

    _recordingTimer?.cancel();
    setState(() {
      _recordingTarget = target;
      _recordingSeconds = 0;
    });
    _recordingTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && _recordingTarget == target) {
        setState(() => _recordingSeconds += 1);
      }
    });
  }

  Future<void> _stopVoiceCapture({
    bool cancelWhisperUpload = false,
    bool suppressAutoSend = false,
  }) async {
    final target = _recordingTarget;
    if (target == null) return;

    _recordingTimer?.cancel();
    _recordingTimer = null;
    if (suppressAutoSend) {
      _suppressAutoSendOnStop = true;
    }

    final usedWhisper = _voice.usingWhisperRecorder;
    setState(() {
      _recordingTarget = null;
      _recordingSeconds = 0;
      if (usedWhisper && !cancelWhisperUpload) {
        _transcribingTarget = target;
      }
    });

    final result = await _voice.stopCapture(
      target: target,
      cancelWhisperUpload: cancelWhisperUpload,
    );

    if (!mounted) return;
    setState(() => _transcribingTarget = null);

    if (_suppressAutoSendOnStop) {
      _suppressAutoSendOnStop = false;
      return;
    }

    final ctrl = target == 'pitch' ? _pitchCtrl : _replyCtrl;

    if (usedWhisper) {
      if (result.errorMessage != null) {
        _showSnack(result.errorMessage!, backgroundColor: AppTheme.roseRed);
        return;
      }
      final transcribed = (result.whisperText ?? '').trim();
      if (transcribed.isEmpty) return;
      final merged = _baseTextBeforeRecord.isEmpty ? transcribed : '$_baseTextBeforeRecord $transcribed';
      if (target == 'pitch') {
        ctrl.value = TextEditingValue(text: merged, selection: TextSelection.collapsed(offset: merged.length));
        _showSnack('Pitch transcribed via Whisper.');
      } else if (_autoSendVoice) {
        await _sendReply(merged, true);
      } else {
        _wasVoiceInput = true;
        ctrl.value = TextEditingValue(text: merged, selection: TextSelection.collapsed(offset: merged.length));
      }
      return;
    }

    final finalText = ctrl.text.trim();
    if (_liveTranscript.isEmpty && finalText == _baseTextBeforeRecord) {
      _showSnack('No speech captured. Try speaking closer to mic or switch to Whisper.');
      return;
    }
    if (target == 'pitch') {
      _showSnack('Pitch captured.');
    } else if (_autoSendVoice && finalText.isNotEmpty) {
      await _sendReply(finalText, true);
    } else {
      _wasVoiceInput = true;
    }
  }

  void _resetSession() {
    unawaited(_stopVoiceCapture(cancelWhisperUpload: true, suppressAutoSend: true));
    _voice.stopPlayback();
    setState(() {
      _stage = 'setup';
      _sessionId = null;
      _activeSpeaker = 'vikram';
      _roundNumber = 1;
      _judgeScores
        ..['vikram'] = 50
        ..['garry'] = 50
        ..['aarav'] = 50;
      _judgeStatus
        ..['vikram'] = 'active'
        ..['garry'] = 'active'
        ..['aarav'] = 'active';
      _feedMessages.clear();
      _overallVerdict = '';
      _judgesVerdictData = [];
      _combinedTermSheet = null;
      _evaluations = [];
      _report = null;
      _replyCtrl.clear();
    });
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _openDockOptionsSheet() {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.darkCard,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 36,
                      height: 4,
                      decoration: BoxDecoration(color: AppTheme.darkBorder, borderRadius: BorderRadius.circular(4)),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'BOARDROOM AUDIO & VOICE OPTIONS',
                    style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textTertiary, letterSpacing: 1.4),
                  ),
                  const SizedBox(height: 14),
                  _dockOptionTile(
                    icon: Icons.volume_up_rounded,
                    iconColor: AppTheme.gold,
                    title: 'Replay Current Question',
                    trailing: Text('PLAY', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.gold)),
                    onTap: () {
                      Navigator.pop(ctx);
                      _replayLastQuestion();
                    },
                  ),
                  const SizedBox(height: 10),
                  _dockOptionTile(
                    icon: Icons.bolt_rounded,
                    iconColor: _autoSendVoice ? AppTheme.emerald : AppTheme.textTertiary,
                    title: 'Auto-Send Voice',
                    trailing: Text(
                      _autoSendVoice ? 'ON' : 'OFF',
                      style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700, color: _autoSendVoice ? AppTheme.emerald : AppTheme.textTertiary),
                    ),
                    onTap: () {
                      setState(() => _autoSendVoice = !_autoSendVoice);
                      setSheetState(() {});
                    },
                  ),
                  const SizedBox(height: 10),
                  _dockOptionTile(
                    icon: _preferWhisper ? Icons.cloud_upload_outlined : Icons.mic_none_rounded,
                    iconColor: _preferWhisper ? AppTheme.emerald : AppTheme.gold,
                    title: 'Speech Recognition Engine',
                    trailing: Text(
                      _preferWhisper ? 'WHISPER' : 'LIVE',
                      style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700, color: _preferWhisper ? AppTheme.emerald : AppTheme.gold),
                    ),
                    onTap: _recordingTarget != null
                        ? null
                        : () {
                            setState(() => _preferWhisper = !_preferWhisper);
                            setSheetState(() {});
                          },
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _dockOptionTile({
    required IconData icon,
    required Color iconColor,
    required String title,
    required Widget trailing,
    required VoidCallback? onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        decoration: BoxDecoration(
          color: AppTheme.darkSurface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Row(
          children: [
            Icon(icon, size: 18, color: iconColor),
            const SizedBox(width: 12),
            Expanded(
              child: Text(title, style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
            ),
            trailing,
          ],
        ),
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
            Text(
              'INVESTMENT PANEL SIMULATOR',
              style: GoogleFonts.jetBrainsMono(fontSize: 9, color: AppTheme.gold, letterSpacing: 1.5, fontWeight: FontWeight.w700),
            ),
            Text(
              _stage == 'setup'
                  ? 'The Investment Panel'
                  : _stage == 'grilling'
                      ? (_nameCtrl.text.trim().isEmpty ? 'Venture Pitch' : _nameCtrl.text.trim())
                      : 'Panel Decision',
              style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: _voiceEnabled ? 'Mute panel voices' : 'Unmute panel voices',
            onPressed: () {
              final next = !_voiceEnabled;
              setState(() => _voiceEnabled = next);
              _voice.setVoiceEnabled(next);
            },
            icon: Icon(
              _voiceEnabled ? Icons.volume_up_rounded : Icons.volume_off_rounded,
              color: _voiceEnabled ? AppTheme.emerald : AppTheme.roseRed,
              size: 20,
            ),
          ),
          if (_stage != 'setup')
            TextButton(
              onPressed: _resetSession,
              child: Text('NEW', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.gold)),
            ),
        ],
      ),
      body: _stage == 'setup'
          ? _buildSetupStage()
          : _stage == 'grilling'
              ? _buildGrillingStage()
              : _buildVerdictStage(),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STAGE 1 — SETUP
  // ═══════════════════════════════════════════════════════════════════════════
  Widget _buildSetupStage() {
    final isRecordingPitch = _recordingTarget == 'pitch';
    final isTranscribingPitch = _transcribingTarget == 'pitch';

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 36),
      children: [
        // Hero Card
        Container(
          decoration: BoxDecoration(
            color: AppTheme.darkCard,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppTheme.darkBorder),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              Container(height: 3, color: AppTheme.gold),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 24, 20, 20),
                child: Column(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                      decoration: BoxDecoration(
                        color: AppTheme.goldSoft,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppTheme.gold.withValues(alpha: 0.35)),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.business_center_outlined, size: 12, color: AppTheme.gold),
                          const SizedBox(width: 6),
                          Text(
                            'MULTI-AGENT DUE DILIGENCE',
                            style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.gold, letterSpacing: 1.4),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      'The Investment Panel',
                      textAlign: TextAlign.center,
                      style: GoogleFonts.outfit(fontSize: 26, fontWeight: FontWeight.w800, color: AppTheme.textPrimary, letterSpacing: -0.5),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Three independent investors. Five rounds of scrutiny. Secure commitment from at least two to close the round.',
                      textAlign: TextAlign.center,
                      style: GoogleFonts.inter(fontSize: 12.5, color: AppTheme.textSecondary, height: 1.55),
                    ),
                    const SizedBox(height: 20),
                    Divider(color: AppTheme.darkBorder, height: 1),
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(child: _ruleMetric(Icons.groups_outlined, '3 Panelists', 'Independent views')),
                        Container(width: 1, height: 42, color: AppTheme.darkBorder),
                        Expanded(child: _ruleMetric(Icons.track_changes_outlined, '5 Rounds', 'Sequential Q&A')),
                        Container(width: 1, height: 42, color: AppTheme.darkBorder),
                        Expanded(child: _ruleMetric(Icons.trending_up_rounded, '2/3 Majority', 'Required to close')),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 22),
        Text(
          'PANEL COMPOSITION',
          style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textTertiary, letterSpacing: 1.6),
        ),
        const SizedBox(height: 10),

        // Panel Bios (Horizontal scroll cards)
        SizedBox(
          height: 206,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: _kJudges.length,
            separatorBuilder: (_, _) => const SizedBox(width: 12),
            itemBuilder: (_, idx) {
              final j = _kJudges.values.elementAt(idx);
              return Container(
                width: 260,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        _judgeAvatar(j, size: 42, ringColor: j.accent),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(j.name, style: GoogleFonts.outfit(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
                              Text(j.title.toUpperCase(), style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: j.accent, letterSpacing: 0.8)),
                              Text(j.firm, style: GoogleFonts.inter(fontSize: 10, color: AppTheme.textTertiary)),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: j.accent.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: j.accent.withValues(alpha: 0.25)),
                      ),
                      child: Text(
                        j.specialty.toUpperCase(),
                        style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: j.accent),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      j.shortDesc,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textSecondary, height: 1.4),
                    ),
                    const Spacer(),
                    Wrap(
                      spacing: 4,
                      runSpacing: 4,
                      children: j.focus.take(3).map((f) {
                        return Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(6),
                            border: Border.all(color: AppTheme.darkBorder),
                          ),
                          child: Text(f, style: GoogleFonts.inter(fontSize: 9, color: AppTheme.textTertiary)),
                        );
                      }).toList(),
                    ),
                  ],
                ),
              );
            },
          ),
        ),

        const SizedBox(height: 22),

        // Venture Submission Form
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
                  Text(
                    'VENTURE SUBMISSION',
                    style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textPrimary, letterSpacing: 1.3),
                  ),
                  GestureDetector(
                    onTap: _prefillDemo,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: AppTheme.goldSoft,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppTheme.gold.withValues(alpha: 0.35)),
                      ),
                      child: Text(
                        'LOAD EXAMPLE',
                        style: GoogleFonts.jetBrainsMono(fontSize: 9, color: AppTheme.gold, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              _input(_nameCtrl, 'Company Name', hint: 'e.g. EcoScale AI'),
              const SizedBox(height: 12),
              _input(_industryCtrl, 'Sector', hint: 'e.g. CleanTech SaaS'),
              const SizedBox(height: 14),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'EXECUTIVE SUMMARY',
                    style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textTertiary, fontWeight: FontWeight.w700, letterSpacing: 1.1),
                  ),
                  GestureDetector(
                    onTap: isTranscribingPitch ? null : () => _toggleVoiceCapture('pitch'),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: isRecordingPitch ? AppTheme.roseRed.withValues(alpha: 0.14) : AppTheme.goldSoft,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: isRecordingPitch ? AppTheme.roseRed : AppTheme.gold.withValues(alpha: 0.35)),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (isTranscribingPitch)
                            SizedBox(width: 11, height: 11, child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 1.8))
                          else
                            Icon(isRecordingPitch ? Icons.stop_rounded : Icons.mic_none_rounded, size: 13, color: isRecordingPitch ? AppTheme.roseRed : AppTheme.gold),
                          const SizedBox(width: 5),
                          Text(
                            isTranscribingPitch
                                ? 'TRANSCRIBING...'
                                : isRecordingPitch
                                    ? 'STOP (${_recordingSeconds}s)'
                                    : 'SPEAK PITCH',
                            style: GoogleFonts.jetBrainsMono(
                              fontSize: 9,
                              color: isRecordingPitch ? AppTheme.roseRed : AppTheme.gold,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              _input(_pitchCtrl, 'Pitch Summary', hint: 'Describe problem, traction, and ask...', maxLines: 4),
              const SizedBox(height: 18),
              SizedBox(
                height: 50,
                child: ElevatedButton.icon(
                  onPressed: _loading ? null : _startSession,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.limeVolt,
                    foregroundColor: AppTheme.onLime,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                  ),
                  icon: _loading
                      ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                      : const Icon(Icons.business_center_outlined, size: 16),
                  label: Text(
                    _loading ? 'INITIALISING SESSION...' : 'ENTER THE BOARDROOM',
                    style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1.1),
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _ruleMetric(IconData icon, String label, String sub) {
    return Column(
      children: [
        Icon(icon, size: 16, color: AppTheme.gold),
        const SizedBox(height: 5),
        Text(label, style: GoogleFonts.outfit(fontSize: 12, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
        Text(sub, style: GoogleFonts.inter(fontSize: 9.5, color: AppTheme.textTertiary)),
      ],
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STAGE 2 — VIRTUAL BOARDROOM STAGE + CHAT / TRANSCRIPT
  // ═══════════════════════════════════════════════════════════════════════════
  Widget _buildGrillingStage() {
    final activeJudge = _kJudges[_activeSpeaker] ?? _kJudges['vikram']!;
    final isRecordingAnswer = _recordingTarget == 'answer';
    final isTranscribingAnswer = _transcribingTarget == 'answer';

    return Column(
      children: [
        // Top Round & Turn Bar
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
          child: Row(
            children: [
              // 5-segment Round Indicator
              Expanded(
                child: Row(
                  children: [
                    ...List.generate(5, (i) {
                      final active = (i + 1) <= _roundNumber;
                      return Container(
                        width: 20,
                        height: 4,
                        margin: const EdgeInsets.only(right: 4),
                        decoration: BoxDecoration(
                          color: active ? AppTheme.gold : AppTheme.darkBorder,
                          borderRadius: BorderRadius.circular(4),
                        ),
                      );
                    }),
                    const SizedBox(width: 6),
                    Text(
                      'Round $_roundNumber/5',
                      style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textSecondary),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: _speakingJudge != null ? AppTheme.goldSoft : AppTheme.darkSurface,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: _speakingJudge != null ? AppTheme.gold.withValues(alpha: 0.4) : AppTheme.darkBorder),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 6,
                      height: 6,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: _speakingJudge != null
                            ? AppTheme.gold
                            : isRecordingAnswer
                                ? AppTheme.emerald
                                : AppTheme.textTertiary,
                      ),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      _speakingJudge != null
                          ? '${_kJudges[_speakingJudge]?.name.split(' ').first ?? 'Judge'} speaking'
                          : _loading
                              ? 'Panel deliberating...'
                              : '${activeJudge.name.split(' ').first}\'s turn',
                      style: GoogleFonts.inter(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        color: _speakingJudge != null ? AppTheme.gold : AppTheme.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),

        // Segmented Tabs: Boardroom Stage | Chat | Transcript
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Row(
              children: [
                _segmentedTab('stage', Icons.podcasts_rounded, 'Boardroom'),
                _segmentedTab('chat', Icons.chat_bubble_outline_rounded, 'Chat (${_feedMessages.length})'),
                _segmentedTab('transcript', Icons.description_outlined, 'Transcript'),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),

        // Body Content
        Expanded(
          child: _boardroomTab == 'stage'
              ? _buildVirtualCallStage()
              : _boardroomTab == 'chat'
                  ? _buildChatFeed()
                  : _buildTranscriptFeed(),
        ),

        // Persistent Bottom Message Composer Pill
        SafeArea(
          top: false,
          child: Container(
            padding: const EdgeInsets.fromLTRB(14, 8, 14, 10),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              border: Border(top: BorderSide(color: AppTheme.darkBorder)),
            ),
            child: Container(
              padding: const EdgeInsets.fromLTRB(8, 4, 6, 4),
              decoration: BoxDecoration(
                color: AppTheme.darkSurface,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: isRecordingAnswer ? AppTheme.roseRed : AppTheme.darkBorder),
              ),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: (_loading || isTranscribingAnswer) ? null : () => _toggleVoiceCapture('answer'),
                    child: Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: isRecordingAnswer ? AppTheme.roseRed.withValues(alpha: 0.16) : Colors.transparent,
                      ),
                      child: isTranscribingAnswer
                          ? Padding(
                              padding: const EdgeInsets.all(9),
                              child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 2),
                            )
                          : Icon(
                              isRecordingAnswer ? Icons.stop_rounded : Icons.mic_none_rounded,
                              size: 18,
                              color: isRecordingAnswer ? AppTheme.roseRed : AppTheme.textSecondary,
                            ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: TextField(
                      controller: _replyCtrl,
                      enabled: !_loading && !isTranscribingAnswer,
                      minLines: 1,
                      maxLines: 3,
                      style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13),
                      onSubmitted: (_) => _sendReply(),
                      decoration: InputDecoration(
                        isDense: true,
                        hintText: isRecordingAnswer
                            ? 'Listening (${_recordingSeconds}s)...'
                            : 'Reply to ${activeJudge.name.split(' ').first}...',
                        hintStyle: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12.5),
                        border: InputBorder.none,
                      ),
                    ),
                  ),
                  GestureDetector(
                    onTap: (_loading || isTranscribingAnswer) ? null : () => _sendReply(),
                    child: Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: AppTheme.gold,
                      ),
                      child: _loading
                          ? const Padding(
                              padding: EdgeInsets.all(9),
                              child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                            )
                          : const Icon(Icons.send_rounded, size: 16, color: Colors.white),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _segmentedTab(String id, IconData icon, String label) {
    final active = _boardroomTab == id;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => _boardroomTab = id),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(vertical: 8),
          decoration: BoxDecoration(
            color: active ? AppTheme.goldSoft : Colors.transparent,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: active ? AppTheme.gold.withValues(alpha: 0.35) : Colors.transparent),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 14, color: active ? AppTheme.gold : AppTheme.textTertiary),
              const SizedBox(width: 6),
              Text(
                label,
                style: GoogleFonts.inter(
                  fontSize: 11.5,
                  fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                  color: active ? AppTheme.textPrimary : AppTheme.textSecondary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildVirtualCallStage() {
    final user = ref.watch(authProvider).user;
    final userName = (user?['name'] ?? 'Founder').toString();
    final firstName = userName.split(' ').first;
    final avatarUrl = user?['avatar_url']?.toString();
    final isRecordingAnswer = _recordingTarget == 'answer';
    final isTranscribingAnswer = _transcribingTarget == 'answer';
    final latestJudgeMsg = _feedMessages.reversed.cast<_FeedMessage?>().firstWhere(
          (m) => m?.speaker == 'judge',
          orElse: () => null,
        );

    return Container(
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 10),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          // Ambient radial glow + bottom wave backdrop
          Positioned.fill(
            child: CustomPaint(
              painter: _BoardroomBackdropPainter(accent: AppTheme.gold),
            ),
          ),
          ListView(
            padding: const EdgeInsets.fromLTRB(14, 18, 14, 18),
            children: [
              // 3 Circular Judge Avatars Row
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: ['vikram', 'garry', 'aarav'].map((jId) {
                  final j = _kJudges[jId]!;
                  final score = _judgeScores[jId] ?? 50;
                  final status = _judgeStatus[jId] ?? 'active';
                  final isOut = status == 'dropped_out';
                  final isSpeaking = _speakingJudge == jId && !isOut;
                  final isActiveTurn = _activeSpeaker == jId && !isOut;

                  return Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: Opacity(
                        opacity: isOut ? 0.45 : 1.0,
                        child: Column(
                          children: [
                            Stack(
                              clipBehavior: Clip.none,
                              alignment: Alignment.bottomCenter,
                              children: [
                                Container(
                                  width: 68,
                                  height: 68,
                                  padding: const EdgeInsets.all(2.5),
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    gradient: (isSpeaking || isActiveTurn)
                                        ? LinearGradient(colors: [AppTheme.gold, const Color(0xFF60A5FA)])
                                        : null,
                                    color: (isSpeaking || isActiveTurn)
                                        ? null
                                        : (isOut ? AppTheme.roseRed : AppTheme.darkBorder),
                                    boxShadow: isSpeaking
                                        ? [BoxShadow(color: AppTheme.gold.withValues(alpha: 0.45), blurRadius: 18)]
                                        : null,
                                  ),
                                  child: Container(
                                    decoration: BoxDecoration(
                                      shape: BoxShape.circle,
                                      border: Border.all(color: AppTheme.darkCard, width: 2),
                                    ),
                                    child: ClipOval(
                                      child: Image.network(
                                        j.avatar,
                                        fit: BoxFit.cover,
                                        errorBuilder: (_, _, _) => Center(
                                          child: Text(j.initials, style: GoogleFonts.outfit(fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                                Positioned(
                                  bottom: -6,
                                  child: Container(
                                    width: 24,
                                    height: 24,
                                    decoration: BoxDecoration(
                                      shape: BoxShape.circle,
                                      color: isOut
                                          ? AppTheme.roseRed
                                          : (isSpeaking || isActiveTurn)
                                              ? AppTheme.gold
                                              : AppTheme.darkSurface,
                                      border: Border.all(color: AppTheme.darkCard, width: 2),
                                    ),
                                    child: Icon(
                                      isOut ? Icons.mic_off_rounded : Icons.graphic_eq_rounded,
                                      size: 12,
                                      color: (isOut || isSpeaking || isActiveTurn) ? Colors.white : AppTheme.textSecondary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            Container(
                              padding: const EdgeInsets.fromLTRB(8, 10, 8, 9),
                              decoration: BoxDecoration(
                                color: AppTheme.darkSurface.withValues(alpha: 0.88),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(
                                  color: isActiveTurn ? AppTheme.gold.withValues(alpha: 0.45) : AppTheme.darkBorder,
                                ),
                              ),
                              child: Column(
                                children: [
                                  Text(
                                    j.name.split(' ').first,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: GoogleFonts.outfit(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
                                  ),
                                  Text(
                                    j.specialty,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: GoogleFonts.inter(fontSize: 9.5, color: AppTheme.textSecondary),
                                  ),
                                  const SizedBox(height: 7),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: ClipRRect(
                                          borderRadius: BorderRadius.circular(4),
                                          child: LinearProgressIndicator(
                                            value: (score / 100).clamp(0.0, 1.0),
                                            minHeight: 4,
                                            backgroundColor: AppTheme.darkBorder,
                                            color: isOut ? AppTheme.roseRed : j.accent,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 5),
                                      Text(
                                        isOut ? 'PASS' : '${score.toStringAsFixed(0)}%',
                                        style: GoogleFonts.jetBrainsMono(
                                          fontSize: 9,
                                          fontWeight: FontWeight.w700,
                                          color: isOut
                                              ? AppTheme.roseRed
                                              : score >= 70
                                                  ? AppTheme.emerald
                                                  : score >= 40
                                                      ? AppTheme.warnAmber
                                                      : AppTheme.roseRed,
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                }).toList(),
              ),

              const SizedBox(height: 18),

              // Active Judge Question Preview Pill
              if (latestJudgeMsg != null)
                GestureDetector(
                  onTap: () => setState(() => _boardroomTab = 'chat'),
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 18),
                    padding: const EdgeInsets.all(13),
                    decoration: BoxDecoration(
                      color: AppTheme.darkSurface.withValues(alpha: 0.9),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppTheme.darkBorder),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              (_kJudges[latestJudgeMsg.judgeId]?.name ?? 'Panel').toUpperCase(),
                              style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.gold),
                            ),
                            Text(
                              'OPEN CHAT →',
                              style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: AppTheme.textTertiary),
                            ),
                          ],
                        ),
                        const SizedBox(height: 5),
                        Text(
                          latestJudgeMsg.text,
                          maxLines: 3,
                          overflow: TextOverflow.ellipsis,
                          style: GoogleFonts.inter(fontSize: 12.5, color: AppTheme.textPrimary, height: 1.45),
                        ),
                      ],
                    ),
                  ),
                ),

              // Founder Spotlight + Symmetrical Animated Waveforms
              AnimatedBuilder(
                animation: _waveCtrl,
                builder: (_, _) {
                  return Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Expanded(
                        child: _SymmetricalWaveBars(
                          heights: const [12, 20, 30, 22, 40, 28, 46, 34, 50],
                          phase: _waveCtrl.value,
                          isSpeaking: isRecordingAnswer,
                          isThinking: _loading || isTranscribingAnswer,
                          alignRight: true,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Container(
                        width: 92,
                        height: 92,
                        padding: const EdgeInsets.all(3),
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: LinearGradient(
                            colors: isRecordingAnswer
                                ? [AppTheme.emerald, AppTheme.gold]
                                : [AppTheme.gold, const Color(0xFF60A5FA)],
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: (isRecordingAnswer ? AppTheme.emerald : AppTheme.gold).withValues(alpha: 0.38),
                              blurRadius: 24,
                            ),
                          ],
                        ),
                        child: Container(
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: AppTheme.darkSurface,
                            border: Border.all(color: AppTheme.darkCard, width: 2.5),
                          ),
                          child: ClipOval(
                            child: (avatarUrl != null && avatarUrl.isNotEmpty)
                                ? Image.network(
                                    avatarUrl,
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, _, _) => _founderInitial(firstName),
                                  )
                                : _founderInitial(firstName),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _SymmetricalWaveBars(
                          heights: const [50, 34, 46, 28, 40, 22, 30, 20, 12],
                          phase: _waveCtrl.value,
                          isSpeaking: isRecordingAnswer,
                          isThinking: _loading || isTranscribingAnswer,
                          alignRight: false,
                        ),
                      ),
                    ],
                  );
                },
              ),

              const SizedBox(height: 10),
              Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  decoration: BoxDecoration(
                    color: AppTheme.darkSurface,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: isRecordingAnswer ? AppTheme.emerald : AppTheme.darkBorder),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 7,
                        height: 7,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: isRecordingAnswer
                              ? AppTheme.emerald
                              : (isTranscribingAnswer || _loading)
                                  ? AppTheme.warnAmber
                                  : _speakingJudge != null
                                      ? AppTheme.gold
                                      : AppTheme.emerald,
                        ),
                      ),
                      const SizedBox(width: 7),
                      Text(
                        isRecordingAnswer
                            ? 'Founder (Speaking... ${_recordingSeconds}s)'
                            : isTranscribingAnswer
                                ? 'Founder (Transcribing...)'
                                : _loading
                                    ? 'Panel Reviewing Answer...'
                                    : _speakingJudge != null
                                        ? '$firstName (Listening...)'
                                        : '$firstName (Your Turn)',
                        style: GoogleFonts.inter(fontSize: 11.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                      ),
                    ],
                  ),
                ),
              ),

              const SizedBox(height: 20),

              // Bottom Floating Control Dock
              Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
                  decoration: BoxDecoration(
                    color: AppTheme.darkSurface.withValues(alpha: 0.94),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: AppTheme.darkBorder),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      _dockCircleButton(
                        icon: isTranscribingAnswer
                            ? Icons.sync_rounded
                            : isRecordingAnswer
                                ? Icons.stop_rounded
                                : Icons.mic_rounded,
                        bg: isRecordingAnswer ? AppTheme.roseRed : AppTheme.darkCard,
                        borderColor: isRecordingAnswer ? AppTheme.roseRed : AppTheme.darkBorder,
                        fg: isRecordingAnswer ? Colors.white : AppTheme.textPrimary,
                        onTap: (_loading || isTranscribingAnswer) ? null : () => _toggleVoiceCapture('answer'),
                      ),
                      const SizedBox(width: 12),
                      GestureDetector(
                        onTap: _resetSession,
                        child: Container(
                          width: 56,
                          height: 42,
                          decoration: BoxDecoration(
                            color: AppTheme.roseRed,
                            borderRadius: BorderRadius.circular(999),
                            boxShadow: [BoxShadow(color: AppTheme.roseRed.withValues(alpha: 0.35), blurRadius: 12)],
                          ),
                          child: const Icon(Icons.call_end_rounded, color: Colors.white, size: 20),
                        ),
                      ),
                      const SizedBox(width: 12),
                      _dockCircleButton(
                        icon: _voiceEnabled ? Icons.volume_up_rounded : Icons.volume_off_rounded,
                        bg: _voiceEnabled ? AppTheme.darkCard : AppTheme.roseRed.withValues(alpha: 0.14),
                        borderColor: _voiceEnabled ? AppTheme.darkBorder : AppTheme.roseRed.withValues(alpha: 0.5),
                        fg: _voiceEnabled ? AppTheme.textPrimary : AppTheme.roseRed,
                        onTap: () {
                          final next = !_voiceEnabled;
                          setState(() => _voiceEnabled = next);
                          _voice.setVoiceEnabled(next);
                        },
                      ),
                      const SizedBox(width: 12),
                      _dockCircleButton(
                        icon: Icons.more_horiz_rounded,
                        bg: AppTheme.darkCard,
                        borderColor: AppTheme.darkBorder,
                        fg: AppTheme.textPrimary,
                        onTap: _openDockOptionsSheet,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _dockCircleButton({
    required IconData icon,
    required Color bg,
    required Color borderColor,
    required Color fg,
    required VoidCallback? onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 42,
        height: 42,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: bg,
          border: Border.all(color: borderColor),
        ),
        child: Icon(icon, color: fg, size: 19),
      ),
    );
  }

  Widget _founderInitial(String firstName) {
    return Center(
      child: Text(
        firstName.isEmpty ? 'F' : firstName[0].toUpperCase(),
        style: GoogleFonts.outfit(fontSize: 30, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
      ),
    );
  }

  Widget _buildChatFeed() {
    final firstName = (ref.watch(authProvider).user?['name'] ?? 'Founder').toString().split(' ').first;
    return ListView.builder(
      controller: _scrollCtrl,
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
      itemCount: _feedMessages.length + (_loading ? 1 : 0),
      itemBuilder: (_, idx) {
        if (_loading && idx == _feedMessages.length) {
          return Container(
            margin: const EdgeInsets.only(left: 32, bottom: 12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Row(
              children: [
                SizedBox(width: 13, height: 13, child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 2)),
                const SizedBox(width: 10),
                Text('Evaluating your answer...', style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary)),
              ],
            ),
          );
        }

        final msg = _feedMessages[idx];
        final isJudge = msg.speaker == 'judge';
        final jMeta = msg.judgeId != null ? _kJudges[msg.judgeId] : null;
        final speakerName = isJudge ? (jMeta?.name ?? 'Judge') : firstName;

        return Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 24,
                        height: 24,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: isJudge ? AppTheme.goldSoft : AppTheme.gold,
                          border: Border.all(color: isJudge ? AppTheme.gold.withValues(alpha: 0.4) : Colors.transparent),
                        ),
                        child: Icon(Icons.mic_none_rounded, size: 12, color: isJudge ? AppTheme.gold : Colors.white),
                      ),
                      const SizedBox(width: 8),
                      Text(speakerName, style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
                    ],
                  ),
                  Text(msg.timestamp, style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.textTertiary)),
                ],
              ),
              const SizedBox(height: 6),
              Container(
                margin: const EdgeInsets.only(left: 32),
                padding: const EdgeInsets.all(13),
                decoration: BoxDecoration(
                  color: isJudge ? AppTheme.darkCard : AppTheme.goldSoft,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: isJudge ? AppTheme.darkBorder : AppTheme.gold.withValues(alpha: 0.35)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (msg.isVoice) ...[
                      Row(
                        children: [
                          ...[8.0, 14.0, 10.0, 18.0, 12.0, 16.0, 10.0, 15.0, 11.0, 14.0].map(
                            (h) => Container(
                              width: 2.5,
                              height: h,
                              margin: const EdgeInsets.only(right: 2.5),
                              decoration: BoxDecoration(color: AppTheme.gold, borderRadius: BorderRadius.circular(4)),
                            ),
                          ),
                          const Spacer(),
                          Text('VOICE', style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: AppTheme.gold)),
                        ],
                      ),
                      Divider(color: AppTheme.darkBorder, height: 14),
                    ],
                    Text(msg.text, style: GoogleFonts.inter(fontSize: 12.5, color: AppTheme.textPrimary, height: 1.5)),
                    if (isJudge && msg.judgeId != null) ...[
                      const SizedBox(height: 8),
                      Align(
                        alignment: Alignment.centerRight,
                        child: GestureDetector(
                          onTap: () {
                            _voice.stopPlayback();
                            _voice.enqueueJudgeSpeech([JudgeSpeechItem(judgeId: msg.judgeId!, text: msg.text)], forcePlay: true);
                          },
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.play_arrow_rounded, size: 14, color: AppTheme.gold),
                              const SizedBox(width: 3),
                              Text('Listen', style: GoogleFonts.inter(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppTheme.gold)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildTranscriptFeed() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'SESSION VERBATIM (${_feedMessages.length} TURNS)',
              style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textTertiary, letterSpacing: 1.2),
            ),
            GestureDetector(
              onTap: () {
                final txt = _feedMessages
                    .map((m) => '[${m.timestamp}] ${m.speaker == 'judge' ? (_kJudges[m.judgeId]?.name ?? 'Judge') : 'Founder'}: ${m.text}')
                    .join('\n\n');
                Clipboard.setData(ClipboardData(text: txt));
                _showSnack('Full transcript copied to clipboard.');
              },
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.copy_rounded, size: 12, color: AppTheme.textSecondary),
                    const SizedBox(width: 5),
                    Text('Copy', style: GoogleFonts.inter(fontSize: 10.5, fontWeight: FontWeight.w600, color: AppTheme.textSecondary)),
                  ],
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        ..._feedMessages.map((msg) {
          final isJudge = msg.speaker == 'judge';
          final label = isJudge ? (_kJudges[msg.judgeId]?.name ?? 'Judge') : 'Founder';
          return Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(label.toUpperCase(), style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: isJudge ? AppTheme.gold : AppTheme.emerald)),
                    Text(msg.timestamp, style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textTertiary)),
                  ],
                ),
                const SizedBox(height: 5),
                Text(msg.text, style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.5)),
              ],
            ),
          );
        }),
      ],
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STAGE 3 — VERDICT & COMMITTEE SYNDICATE REPORT
  // ═══════════════════════════════════════════════════════════════════════════
  Widget _buildVerdictStage() {
    final accepted = _overallVerdict == 'ACCEPTED';
    final statusColor = accepted ? AppTheme.emerald : AppTheme.roseRed;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 40),
      children: [
        // Decision Banner
        Container(
          decoration: BoxDecoration(
            color: AppTheme.darkCard,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: statusColor.withValues(alpha: 0.4)),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              Container(height: 3, color: statusColor),
              Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  children: [
                    Icon(accepted ? Icons.emoji_events_rounded : Icons.cancel_outlined, color: statusColor, size: 40),
                    const SizedBox(height: 12),
                    Text(
                      'PANEL DECISION',
                      style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: statusColor, letterSpacing: 1.8),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      accepted ? 'Investment Confirmed' : 'No Investment',
                      style: GoogleFonts.outfit(fontSize: 26, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      accepted
                          ? 'A majority of the panel has committed capital. Term sheets are ready for review.'
                          : 'The panel did not reach the required majority. Review the individual assessments below.',
                      textAlign: TextAlign.center,
                      style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.55),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 22),
        Text(
          'INDIVIDUAL ASSESSMENTS',
          style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textTertiary, letterSpacing: 1.5),
        ),
        const SizedBox(height: 10),

        ..._judgesVerdictData.map((v) {
          final id = v['id']?.toString() ?? 'vikram';
          final j = _kJudges[id];
          final accent = j?.accent ?? AppTheme.gold;
          final jAccepted = v['verdict'] == 'ACCEPTED';
          final grades = (v['grades'] as Map?) ?? {};
          final term = v['term_sheet'] as Map?;

          return Container(
            margin: const EdgeInsets.only(bottom: 12),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: jAccepted ? AppTheme.emerald.withValues(alpha: 0.4) : AppTheme.darkBorder),
            ),
            clipBehavior: Clip.antiAlias,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(height: 3, color: jAccepted ? AppTheme.emerald : AppTheme.darkBorder),
                Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          if (j != null) _judgeAvatar(j, size: 36, ringColor: accent),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(v['name']?.toString() ?? j?.name ?? '', style: GoogleFonts.outfit(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
                                Text((j?.firm ?? '').toUpperCase(), style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: accent)),
                              ],
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                            decoration: BoxDecoration(
                              color: (jAccepted ? AppTheme.emerald : AppTheme.roseRed).withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: (jAccepted ? AppTheme.emerald : AppTheme.roseRed).withValues(alpha: 0.35)),
                            ),
                            child: Text(
                              jAccepted ? 'INVEST' : 'PASS',
                              style: GoogleFonts.jetBrainsMono(fontSize: 9, fontWeight: FontWeight.w700, color: jAccepted ? AppTheme.emerald : AppTheme.roseRed),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Text(
                        '"${v['verdict_reason'] ?? ''}"',
                        style: GoogleFonts.inter(fontSize: 12, fontStyle: FontStyle.italic, color: AppTheme.textSecondary, height: 1.5),
                      ),
                      if (grades.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        GridView.count(
                          crossAxisCount: 2,
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          mainAxisSpacing: 6,
                          crossAxisSpacing: 6,
                          childAspectRatio: 3.1,
                          children: grades.entries.map((e) {
                            return Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10),
                              decoration: BoxDecoration(
                                color: AppTheme.darkSurface,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: AppTheme.darkBorder),
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      e.key.toString().toUpperCase(),
                                      overflow: TextOverflow.ellipsis,
                                      style: GoogleFonts.inter(fontSize: 9, fontWeight: FontWeight.w600, color: AppTheme.textTertiary),
                                    ),
                                  ),
                                  Text(
                                    e.value.toString(),
                                    style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.w700, color: accent),
                                  ),
                                ],
                              ),
                            );
                          }).toList(),
                        ),
                      ],
                      if (jAccepted && term != null) ...[
                        const SizedBox(height: 12),
                        Divider(color: AppTheme.darkBorder, height: 1),
                        const SizedBox(height: 10),
                        Text('PROPOSED TERMS', style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: AppTheme.textTertiary)),
                        const SizedBox(height: 6),
                        _termRow('Capital', '₹${(((term['amount'] ?? 0) as num) / 10000000).toStringAsFixed(2)} Cr'),
                        _termRow('Valuation', '₹${(((term['post_money_val'] ?? 0) as num) / 10000000).toStringAsFixed(2)} Cr'),
                        _termRow('Dilution', '${term['equity_dilution'] ?? 0}%'),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          );
        }),

        // Syndicate Term Sheet
        if (accepted && _combinedTermSheet != null) ...[
          const SizedBox(height: 12),
          Container(
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppTheme.emerald.withValues(alpha: 0.4)),
            ),
            clipBehavior: Clip.antiAlias,
            child: Column(
              children: [
                Container(height: 3, color: AppTheme.emerald),
                Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.check_circle_outline_rounded, size: 15, color: AppTheme.emerald),
                          const SizedBox(width: 7),
                          Text('SYNDICATE TERM SHEET', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textPrimary, letterSpacing: 1.3)),
                        ],
                      ),
                      const SizedBox(height: 14),
                      GridView.count(
                        crossAxisCount: 2,
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        mainAxisSpacing: 8,
                        crossAxisSpacing: 8,
                        childAspectRatio: 2.1,
                        children: [
                          _termBox('TOTAL INVESTMENT', '₹${(((_combinedTermSheet!['amount'] ?? 0) as num) / 10000000).toStringAsFixed(2)} Cr', AppTheme.emerald),
                          _termBox('POST-MONEY VAL', '₹${(((_combinedTermSheet!['post_money_val'] ?? 0) as num) / 10000000).toStringAsFixed(2)} Cr', AppTheme.textPrimary),
                          _termBox('EQUITY DILUTION', '${_combinedTermSheet!['equity_dilution'] ?? 0}%', AppTheme.textPrimary),
                          _termBox('INSTRUMENT', '${_combinedTermSheet!['instrument'] ?? 'SAFE'}', AppTheme.textPrimary),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],

        // Committee Syndicate Report
        if (_report != null) ...[
          const SizedBox(height: 24),
          Text(
            'COMMITTEE SYNDICATE REPORT',
            style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.textTertiary, letterSpacing: 1.5),
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: (_report!['passed'] == true ? AppTheme.emerald : AppTheme.roseRed).withValues(alpha: 0.4),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        _report!['verdict_title']?.toString() ?? 'Executive Summary',
                        style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: (_report!['passed'] == true ? AppTheme.emerald : AppTheme.roseRed).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        _report!['passed'] == true ? 'APPROVED' : 'REJECTED',
                        style: GoogleFonts.jetBrainsMono(
                          fontSize: 9,
                          fontWeight: FontWeight.w700,
                          color: _report!['passed'] == true ? AppTheme.emerald : AppTheme.roseRed,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  _report!['executive_summary']?.toString() ?? '',
                  style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.55),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _reportTabChip('timeline', 'Timeline Scorecard'),
                _reportTabChip('evidence', 'Evidence & Citations'),
                _reportTabChip('strengths', 'Strengths & Gaps'),
                _reportTabChip('recommendations', 'Recommendations'),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _buildReportTabBody(),
        ],

        const SizedBox(height: 24),
        SizedBox(
          height: 46,
          child: OutlinedButton(
            onPressed: _resetSession,
            style: OutlinedButton.styleFrom(
              side: BorderSide(color: AppTheme.darkBorder),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            child: Text('NEW SUBMISSION', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppTheme.textSecondary)),
          ),
        ),
      ],
    );
  }

  Widget _reportTabChip(String id, String label) {
    final active = _reportTab == id;
    return GestureDetector(
      onTap: () => setState(() => _reportTab = id),
      child: Container(
        margin: const EdgeInsets.only(right: 8),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: active ? AppTheme.goldSoft : AppTheme.darkCard,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: active ? AppTheme.gold : AppTheme.darkBorder),
        ),
        child: Text(
          label,
          style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: active ? AppTheme.gold : AppTheme.textSecondary),
        ),
      ),
    );
  }

  Widget _buildReportTabBody() {
    if (_reportTab == 'timeline') {
      if (_evaluations.isEmpty) {
        return Text('No round evaluations available.', style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textTertiary));
      }
      return Column(
        children: _evaluations.map((ev) {
          final jId = ev['judge_id']?.toString() ?? 'vikram';
          final j = _kJudges[jId];
          final accent = j?.accent ?? AppTheme.gold;
          final score = ((ev['score'] ?? 0) as num).toInt();
          return Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('${j?.name ?? jId} · Round ${ev['round']}', style: GoogleFonts.outfit(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
                    Text(
                      '$score/100',
                      style: GoogleFonts.jetBrainsMono(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: score >= 70 ? AppTheme.emerald : score >= 40 ? AppTheme.warnAmber : AppTheme.roseRed,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text('"${ev['question'] ?? ''}"', style: GoogleFonts.inter(fontSize: 11.5, fontStyle: FontStyle.italic, color: AppTheme.textSecondary)),
                const SizedBox(height: 6),
                Text(ev['answer']?.toString() ?? '', style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textPrimary)),
                const SizedBox(height: 8),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppTheme.darkSurface,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: accent.withValues(alpha: 0.25)),
                  ),
                  child: Text(ev['evaluation']?.toString() ?? '', style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textSecondary, height: 1.45)),
                ),
              ],
            ),
          );
        }).toList(),
      );
    }

    if (_reportTab == 'evidence') {
      final pts = (_report?['evidence_points'] as List<dynamic>?) ?? [];
      return Column(
        children: pts.map((raw) {
          final pt = raw as Map;
          return Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: AppTheme.darkCard,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${pt['judge']} · ROUND ${pt['round']}', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, fontWeight: FontWeight.w700, color: AppTheme.gold)),
                const SizedBox(height: 6),
                Text(pt['statement']?.toString() ?? '', style: GoogleFonts.inter(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
                const SizedBox(height: 4),
                Text(pt['explanation']?.toString() ?? '', style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textSecondary, height: 1.5)),
              ],
            ),
          );
        }).toList(),
      );
    }

    if (_reportTab == 'strengths') {
      final strengths = (_report?['strengths'] as List<dynamic>?) ?? [];
      final weaknesses = (_report?['weaknesses'] as List<dynamic>?) ?? [];
      return Column(
        children: [
          _bulletCard('KEY STRENGTHS', strengths.map((e) => e.toString()).toList(), AppTheme.emerald),
          const SizedBox(height: 12),
          _bulletCard('CRITICAL GAPS', weaknesses.map((e) => e.toString()).toList(), AppTheme.roseRed),
        ],
      );
    }

    final recs = (_report?['recommendations'] as List<dynamic>?) ?? [];
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('SYNDICATE NEXT STEPS', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.gold)),
          const SizedBox(height: 12),
          ...recs.asMap().entries.map((entry) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 22,
                    height: 22,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: AppTheme.goldSoft,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: AppTheme.gold.withValues(alpha: 0.35)),
                    ),
                    child: Text('${entry.key + 1}', style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.gold)),
                  ),
                  const SizedBox(width: 10),
                  Expanded(child: Text(entry.value.toString(), style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textPrimary, height: 1.5))),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _bulletCard(String title, List<String> items, Color accent) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: accent.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: GoogleFonts.jetBrainsMono(fontSize: 10, fontWeight: FontWeight.w700, color: accent)),
          const SizedBox(height: 10),
          ...items.map((item) => Padding(
                padding: const EdgeInsets.only(bottom: 7),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('• ', style: TextStyle(color: accent, fontWeight: FontWeight.bold)),
                    Expanded(child: Text(item, style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.45))),
                  ],
                ),
              )),
        ],
      ),
    );
  }

  Widget _termRow(String label, String val) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textTertiary)),
          Text(val, style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.w700, color: AppTheme.emerald)),
        ],
      ),
    );
  }

  Widget _termBox(String label, String value, Color valueColor) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: AppTheme.darkSurface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(label, style: GoogleFonts.jetBrainsMono(fontSize: 8, fontWeight: FontWeight.w700, color: AppTheme.textTertiary)),
          const SizedBox(height: 4),
          Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: GoogleFonts.jetBrainsMono(fontSize: 14, fontWeight: FontWeight.w700, color: valueColor)),
        ],
      ),
    );
  }

  Widget _judgeAvatar(_JudgeMeta j, {required double size, required Color ringColor}) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: ringColor.withValues(alpha: 0.5)),
        color: AppTheme.darkSurface,
      ),
      clipBehavior: Clip.antiAlias,
      child: Image.network(
        j.avatar,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => Center(
          child: Text(j.initials, style: GoogleFonts.outfit(fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
        ),
      ),
    );
  }

  Widget _input(TextEditingController c, String label, {String? hint, int maxLines = 1}) {
    return TextField(
      controller: c,
      maxLines: maxLines,
      style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13),
      decoration: InputDecoration(
        labelText: label,
        hintText: hint,
        hintStyle: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12),
        labelStyle: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
        filled: true,
        fillColor: AppTheme.darkSurface,
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: AppTheme.darkBorder)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: AppTheme.gold)),
      ),
    );
  }
}

class _SymmetricalWaveBars extends StatelessWidget {
  final List<double> heights;
  final double phase;
  final bool isSpeaking;
  final bool isThinking;
  final bool alignRight;

  const _SymmetricalWaveBars({
    required this.heights,
    required this.phase,
    required this.isSpeaking,
    required this.isThinking,
    required this.alignRight,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 56,
      child: Row(
        mainAxisAlignment: alignRight ? MainAxisAlignment.end : MainAxisAlignment.start,
        children: List.generate(heights.length, (i) {
          final base = heights[i];
          final osc = 0.65 + 0.55 * math.sin((phase * 2 * math.pi) + i * 0.55);
          final h = isSpeaking
              ? (base * osc).clamp(8.0, 54.0)
              : isThinking
                  ? (base * 0.52 * (0.75 + 0.25 * math.sin(phase * 2 * math.pi + i * 0.4))).clamp(6.0, 32.0)
                  : (base * 0.24).clamp(6.0, 16.0);
          return AnimatedContainer(
            duration: const Duration(milliseconds: 140),
            width: 3,
            height: h,
            margin: const EdgeInsets.symmetric(horizontal: 1.5),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(4),
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: isSpeaking
                    ? [AppTheme.emerald, AppTheme.gold]
                    : [const Color(0xFF60A5FA), AppTheme.gold],
              ),
            ),
          );
        }),
      ),
    );
  }
}

class _BoardroomBackdropPainter extends CustomPainter {
  final Color accent;
  const _BoardroomBackdropPainter({required this.accent});

  @override
  void paint(Canvas canvas, Size size) {
    final topGlow = Paint()
      ..shader = RadialGradient(
        center: const Alignment(-0.6, -0.7),
        radius: 0.9,
        colors: [accent.withValues(alpha: 0.14), Colors.transparent],
      ).createShader(Rect.fromLTWH(0, 0, size.width, size.height));
    canvas.drawRect(Rect.fromLTWH(0, 0, size.width, size.height), topGlow);

    final bottomGlow = Paint()
      ..shader = RadialGradient(
        center: const Alignment(0.0, 0.8),
        radius: 0.8,
        colors: [accent.withValues(alpha: 0.16), Colors.transparent],
      ).createShader(Rect.fromLTWH(0, 0, size.width, size.height));
    canvas.drawRect(Rect.fromLTWH(0, 0, size.width, size.height), bottomGlow);

    final wavePath = Path()
      ..moveTo(0, size.height * 0.82)
      ..cubicTo(size.width * 0.25, size.height * 0.72, size.width * 0.45, size.height * 0.92, size.width * 0.65, size.height * 0.80)
      ..cubicTo(size.width * 0.82, size.height * 0.70, size.width * 0.92, size.height * 0.86, size.width, size.height * 0.78)
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();

    final wavePaint = Paint()
      ..shader = LinearGradient(
        colors: [accent.withValues(alpha: 0.04), const Color(0xFF60A5FA).withValues(alpha: 0.14), accent.withValues(alpha: 0.04)],
      ).createShader(Rect.fromLTWH(0, size.height * 0.7, size.width, size.height * 0.3));
    canvas.drawPath(wavePath, wavePaint);

    final strokePath = Path()
      ..moveTo(0, size.height * 0.86)
      ..cubicTo(size.width * 0.28, size.height * 0.76, size.width * 0.52, size.height * 0.94, size.width * 0.72, size.height * 0.82)
      ..cubicTo(size.width * 0.86, size.height * 0.75, size.width * 0.94, size.height * 0.88, size.width, size.height * 0.83);
    canvas.drawPath(
      strokePath,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.2
        ..color = accent.withValues(alpha: 0.35),
    );
  }

  @override
  bool shouldRepaint(covariant _BoardroomBackdropPainter oldDelegate) => oldDelegate.accent != accent;
}

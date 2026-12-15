import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/api_client.dart';
import '../../core/theme/app_theme.dart';
import 'griller_voice_service.dart';

class PitchGrillerView extends ConsumerStatefulWidget {
  const PitchGrillerView({super.key});

  @override
  ConsumerState<PitchGrillerView> createState() => _PitchGrillerViewState();
}

class _PitchGrillerViewState extends ConsumerState<PitchGrillerView> {
  final _nameCtrl = TextEditingController();
  final _industryCtrl = TextEditingController(text: 'FinTech / SaaS');
  final _pitchCtrl = TextEditingController();
  final _replyCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();

  late final GrillerVoiceService _voice;

  String? _sessionId;
  String _activeSpeaker = 'vikram';
  int _roundIndex = 0;
  bool _isCompleted = false;
  bool _loading = false;
  String? _overallVerdict;
  Map<String, dynamic>? _combinedTermSheet;
  List<dynamic> _judges = [];
  final List<Map<String, String>> _messages = [];

  // Voice I/O state
  bool _voiceEnabled = true;
  bool _autoSendVoice = true;
  bool _preferWhisper = false;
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
    _voice.dispose();
    _nameCtrl.dispose();
    _industryCtrl.dispose();
    _pitchCtrl.dispose();
    _replyCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  String _judgeDisplayName(String id) {
    switch (id) {
      case 'vikram':
        return 'Vikram Malhotra (Metrics)';
      case 'garry':
        return 'Garry Tan (Product)';
      case 'aarav':
        return 'Aarav Sharma (Vision)';
      default:
        return 'VC Panel';
    }
  }

  String _judgeShortName(String id) {
    switch (id) {
      case 'vikram':
        return 'Vikram';
      case 'garry':
        return 'Garry';
      case 'aarav':
        return 'Aarav';
      default:
        return 'Panel';
    }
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
    _showSnack('Demo startup pitch loaded.');
  }

  Future<void> _startSession() async {
    if (_recordingTarget == 'pitch') {
      await _stopVoiceCapture(cancelWhisperUpload: true, suppressAutoSend: true);
    }
    if (_nameCtrl.text.trim().isEmpty || _pitchCtrl.text.trim().length < 15) {
      _showSnack('Enter startup name and a brief elevator pitch.');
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
      final d = resp.data as Map<String, dynamic>;
      final speaker = (d['active_speaker'] ?? 'vikram').toString();
      final firstQuestion = (d['first_question'] ?? '').toString();

      setState(() {
        _sessionId = d['session_id']?.toString();
        _activeSpeaker = speaker;
        _judges = (d['judges'] as List<dynamic>?) ?? [];
        _roundIndex = 0;
        _isCompleted = false;
        _overallVerdict = null;
        _combinedTermSheet = null;
        _messages
          ..clear()
          ..add({
            'role': 'vc',
            'judge_id': speaker,
            'speaker': _judgeDisplayName(speaker),
            'text': firstQuestion,
          });
      });

      if (firstQuestion.isNotEmpty) {
        _voice.enqueueJudgeSpeech([
          JudgeSpeechItem(judgeId: speaker, text: firstQuestion),
        ]);
      }
    } catch (e) {
      _showSnack('Could not start boardroom: $e', backgroundColor: AppTheme.roseRed);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _sendReply([String? overrideText]) async {
    if (_recordingTarget == 'answer') {
      await _stopVoiceCapture(cancelWhisperUpload: true, suppressAutoSend: true);
    }
    final msg = (overrideText ?? _replyCtrl.text).trim();
    if (msg.isEmpty || _sessionId == null || _loading) return;

    _voice.stopPlayback();
    setState(() {
      _messages.add({'role': 'founder', 'speaker': 'You', 'text': msg});
      _replyCtrl.clear();
      _loading = true;
    });
    _scrollToBottom();

    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/griller/$_sessionId/respond', data: {
        'message': msg,
      });
      final d = resp.data as Map<String, dynamic>;
      final speechQueue = <JudgeSpeechItem>[];

      setState(() {
        _judges = (d['judges'] as List<dynamic>?) ?? _judges;
        final prevFeedback = d['previous_feedback']?.toString() ?? '';
        final prevSpeaker = (d['previous_speaker'] ?? _activeSpeaker).toString();
        if (prevFeedback.isNotEmpty) {
          _messages.add({
            'role': 'vc',
            'judge_id': prevSpeaker,
            'speaker': _judgeDisplayName(prevSpeaker),
            'text': prevFeedback,
          });
          speechQueue.add(JudgeSpeechItem(judgeId: prevSpeaker, text: prevFeedback));
        }

        if (d['is_completed'] == true) {
          _isCompleted = true;
          _overallVerdict = (d['verdict'] ?? 'COMPLETED').toString();
          _combinedTermSheet = d['combined_term_sheet'] as Map<String, dynamic>?;
        } else {
          _roundIndex = (d['current_question_index'] ?? _roundIndex + 1) as int;
          _activeSpeaker = (d['active_speaker'] ?? 'vikram').toString();
          final nextQ = d['next_question']?.toString() ?? '';
          if (nextQ.isNotEmpty) {
            _messages.add({
              'role': 'vc',
              'judge_id': _activeSpeaker,
              'speaker': _judgeDisplayName(_activeSpeaker),
              'text': nextQ,
            });
            speechQueue.add(JudgeSpeechItem(judgeId: _activeSpeaker, text: nextQ));
          }
        }
      });
      _scrollToBottom();

      if (speechQueue.isNotEmpty) {
        _voice.enqueueJudgeSpeech(speechQueue);
      }
    } catch (e) {
      // Restore draft if transmission failed
      setState(() {
        if (_messages.isNotEmpty &&
            _messages.last['role'] == 'founder' &&
            _messages.last['text'] == msg) {
          _messages.removeLast();
        }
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
    for (var i = _messages.length - 1; i >= 0; i--) {
      final m = _messages[i];
      if (m['role'] == 'vc' && (m['text'] ?? '').trim().isNotEmpty) {
        final judgeId = m['judge_id'] ?? _activeSpeaker;
        _voice.stopPlayback();
        _voice.enqueueJudgeSpeech(
          [JudgeSpeechItem(judgeId: judgeId, text: m['text']!)],
          forcePlay: true,
        );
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
          // Device STT failed cleanly -> keep UI unblocked and inform user they can retry or use Whisper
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
      final merged = _baseTextBeforeRecord.isEmpty
          ? transcribed
          : '$_baseTextBeforeRecord $transcribed';
      if (target == 'pitch') {
        ctrl.value = TextEditingValue(
          text: merged,
          selection: TextSelection.collapsed(offset: merged.length),
        );
        _showSnack('Pitch transcribed via Whisper.');
      } else if (_autoSendVoice) {
        await _sendReply(merged);
      } else {
        ctrl.value = TextEditingValue(
          text: merged,
          selection: TextSelection.collapsed(offset: merged.length),
        );
      }
      return;
    }

    // Live SpeechToText path
    final finalText = ctrl.text.trim();
    if (_liveTranscript.isEmpty && finalText == _baseTextBeforeRecord) {
      _showSnack('No speech captured. Try speaking closer to mic or switch to Whisper.');
      return;
    }
    if (target == 'pitch') {
      _showSnack('Pitch captured.');
    } else if (_autoSendVoice && finalText.isNotEmpty) {
      await _sendReply(finalText);
    }
  }

  void _resetSession() {
    unawaited(_stopVoiceCapture(cancelWhisperUpload: true, suppressAutoSend: true));
    _voice.stopPlayback();
    setState(() {
      _sessionId = null;
      _isCompleted = false;
      _overallVerdict = null;
      _combinedTermSheet = null;
      _messages.clear();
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
            Text(
              'VC PITCH GRILLER',
              style: GoogleFonts.jetBrainsMono(fontSize: 9, color: AppTheme.gold, letterSpacing: 1.4),
            ),
            Text(
              _sessionId == null ? 'Boardroom Setup' : 'Round ${_roundIndex + 1} / 5',
              style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: _voiceEnabled ? 'Mute Judges Voice' : 'Enable Judges Voice',
            onPressed: () {
              final next = !_voiceEnabled;
              setState(() => _voiceEnabled = next);
              _voice.setVoiceEnabled(next);
            },
            icon: Icon(
              _voiceEnabled ? Icons.volume_up_outlined : Icons.volume_off_outlined,
              color: _voiceEnabled ? AppTheme.emerald : AppTheme.textSecondary,
              size: 20,
            ),
          ),
          if (_sessionId != null)
            TextButton(
              onPressed: _resetSession,
              child: Text('RESET', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.gold)),
            ),
        ],
      ),
      body: _sessionId == null ? _buildSetupForm() : _buildBoardroomChat(),
    );
  }

  Widget _buildSetupForm() {
    final isRecordingPitch = _recordingTarget == 'pitch';
    final isTranscribingPitch = _transcribingTarget == 'pitch';

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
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
                  Expanded(
                    child: Text(
                      'Spar With 3 VC Partners',
                      style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                    ),
                  ),
                  GestureDetector(
                    onTap: _prefillDemo,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: AppTheme.darkSurface,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppTheme.darkBorder),
                      ),
                      child: Text(
                        'LOAD EXAMPLE',
                        style: GoogleFonts.jetBrainsMono(fontSize: 9, color: AppTheme.textSecondary, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                'Defend your unit economics, product moat, and market size across 5 voice-enabled rounds.',
                style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.45),
              ),
              const SizedBox(height: 18),
              _input(_nameCtrl, 'Startup Name'),
              const SizedBox(height: 12),
              _input(_industryCtrl, 'Sector / Industry'),
              const SizedBox(height: 14),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'ELEVATOR PITCH',
                    style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.textSecondary, fontWeight: FontWeight.w700),
                  ),
                  GestureDetector(
                    onTap: isTranscribingPitch ? null : () => _toggleVoiceCapture('pitch'),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: isRecordingPitch ? AppTheme.roseRed.withValues(alpha: 0.14) : AppTheme.darkSurface,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(
                          color: isRecordingPitch ? AppTheme.roseRed : AppTheme.darkBorder,
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (isTranscribingPitch)
                            SizedBox(
                              width: 11,
                              height: 11,
                              child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 1.8),
                            )
                          else
                            Icon(
                              isRecordingPitch ? Icons.stop_rounded : Icons.mic_none_rounded,
                              size: 13,
                              color: isRecordingPitch ? AppTheme.roseRed : AppTheme.emerald,
                            ),
                          const SizedBox(width: 5),
                          Text(
                            isTranscribingPitch
                                ? 'TRANSCRIBING...'
                                : isRecordingPitch
                                    ? 'STOP (${_recordingSeconds}s)'
                                    : 'SPEAK PITCH',
                            style: GoogleFonts.jetBrainsMono(
                              fontSize: 9.5,
                              color: isRecordingPitch ? AppTheme.roseRed : AppTheme.textPrimary,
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
              _input(_pitchCtrl, 'Elevator Pitch (problem, traction, ask)', maxLines: 4),
              const SizedBox(height: 18),
              SizedBox(
                height: 48,
                child: ElevatedButton(
                  onPressed: _loading ? null : _startSession,
                  style: ElevatedButton.styleFrom(backgroundColor: AppTheme.gold, foregroundColor: Colors.white),
                  child: _loading
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                      : Text('ENTER BOARDROOM', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.w700)),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildBoardroomChat() {
    final isRecordingAnswer = _recordingTarget == 'answer';
    final isTranscribingAnswer = _transcribingTarget == 'answer';

    return Column(
      children: [
        // Judge Interest Score Pills + Live Speaking Pill
        if (_judges.isNotEmpty)
          SizedBox(
            height: 46,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              children: [
                if (_speakingJudge != null)
                  GestureDetector(
                    onTap: _voice.stopPlayback,
                    child: Container(
                      margin: const EdgeInsets.only(right: 8),
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: AppTheme.emerald.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppTheme.emerald.withValues(alpha: 0.5)),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.graphic_eq_rounded, color: AppTheme.emerald, size: 13),
                          const SizedBox(width: 5),
                          Text(
                            '${_judgeShortName(_speakingJudge!).toUpperCase()} SPEAKING',
                            style: GoogleFonts.jetBrainsMono(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w700,
                              color: AppTheme.emerald,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ..._judges.map((raw) {
                  final j = raw as Map<String, dynamic>;
                  final score = (j['score'] ?? 50).toDouble();
                  final active = j['id'] == _activeSpeaker && !_isCompleted;
                  return Container(
                    margin: const EdgeInsets.only(right: 8),
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: active ? AppTheme.goldSoft : AppTheme.darkCard,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: active ? AppTheme.gold : AppTheme.darkBorder),
                    ),
                    child: Row(
                      children: [
                        Text(
                          (j['name'] ?? '').toString().split(' ').first,
                          style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          '${score.toStringAsFixed(0)}%',
                          style: GoogleFonts.jetBrainsMono(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            color: score >= 70 ? AppTheme.emerald : AppTheme.gold,
                          ),
                        ),
                      ],
                    ),
                  );
                }),
              ],
            ),
          ),

        // Chat Transcript
        Expanded(
          child: ListView.builder(
            controller: _scrollCtrl,
            padding: const EdgeInsets.all(16),
            itemCount: _messages.length + (_isCompleted ? 1 : 0),
            itemBuilder: (_, i) {
              if (_isCompleted && i == _messages.length) {
                return _buildVerdictCard();
              }
              final m = _messages[i];
              final isMe = m['role'] == 'founder';
              return Align(
                alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
                child: Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(14),
                  constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.82),
                  decoration: BoxDecoration(
                    color: isMe ? AppTheme.goldSoft : AppTheme.darkCard,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                      color: isMe ? AppTheme.gold.withValues(alpha: 0.4) : AppTheme.darkBorder,
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        (m['speaker'] ?? '').toUpperCase(),
                        style: GoogleFonts.jetBrainsMono(
                          fontSize: 8.5,
                          fontWeight: FontWeight.w700,
                          color: isMe ? AppTheme.gold : AppTheme.emerald,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Text(
                        m['text'] ?? '',
                        style: GoogleFonts.inter(fontSize: 13, color: AppTheme.textPrimary, height: 1.45),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),

        // Voice Toolbar + Reply Input Bar
        if (!_isCompleted)
          SafeArea(
            child: Container(
              padding: const EdgeInsets.fromLTRB(12, 8, 10, 10),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                border: Border(top: BorderSide(color: AppTheme.darkBorder)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        _voiceToolbarChip(
                          icon: Icons.volume_up_outlined,
                          label: 'REPLAY QUESTION',
                          active: _speakingJudge != null,
                          activeColor: AppTheme.emerald,
                          onTap: _replayLastQuestion,
                        ),
                        const SizedBox(width: 6),
                        _voiceToolbarChip(
                          icon: Icons.bolt_rounded,
                          label: _autoSendVoice ? 'AUTO-SEND: ON' : 'AUTO-SEND: OFF',
                          active: _autoSendVoice,
                          activeColor: AppTheme.gold,
                          onTap: () => setState(() => _autoSendVoice = !_autoSendVoice),
                        ),
                        const SizedBox(width: 6),
                        _voiceToolbarChip(
                          icon: _preferWhisper ? Icons.cloud_upload_outlined : Icons.mic_none_rounded,
                          label: _preferWhisper ? 'STT: WHISPER' : 'STT: LIVE',
                          active: _preferWhisper,
                          activeColor: AppTheme.emerald,
                          onTap: _recordingTarget != null
                              ? null
                              : () => setState(() => _preferWhisper = !_preferWhisper),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      GestureDetector(
                        onTap: (_loading || isTranscribingAnswer) ? null : () => _toggleVoiceCapture('answer'),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 10),
                          decoration: BoxDecoration(
                            color: isRecordingAnswer ? AppTheme.roseRed : AppTheme.darkSurface,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: isRecordingAnswer ? AppTheme.roseRed : AppTheme.darkBorder,
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              if (isTranscribingAnswer)
                                SizedBox(
                                  width: 14,
                                  height: 14,
                                  child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 2),
                                )
                              else
                                Icon(
                                  isRecordingAnswer ? Icons.stop_rounded : Icons.mic_rounded,
                                  size: 16,
                                  color: isRecordingAnswer ? Colors.white : AppTheme.emerald,
                                ),
                              if (isRecordingAnswer || isTranscribingAnswer) ...[
                                const SizedBox(width: 5),
                                Text(
                                  isTranscribingAnswer ? 'STT...' : '${_recordingSeconds}s',
                                  style: GoogleFonts.jetBrainsMono(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w700,
                                    color: AppTheme.textPrimary,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: _replyCtrl,
                          enabled: !_loading && !isTranscribingAnswer,
                          maxLines: 3,
                          minLines: 1,
                          style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13),
                          decoration: InputDecoration(
                            hintText: isRecordingAnswer
                                ? 'Listening (${_recordingSeconds}s)... tap Stop or Send'
                                : 'Speak or type to ${_judgeShortName(_activeSpeaker)}...',
                            hintStyle: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12.5),
                            border: InputBorder.none,
                          ),
                        ),
                      ),
                      IconButton(
                        onPressed: (_loading || isTranscribingAnswer) ? null : () => _sendReply(),
                        icon: _loading
                            ? SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 2))
                            : Icon(Icons.send, color: AppTheme.gold),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }

  Widget _voiceToolbarChip({
    required IconData icon,
    required String label,
    required bool active,
    required Color activeColor,
    required VoidCallback? onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
        decoration: BoxDecoration(
          color: active ? activeColor.withValues(alpha: 0.12) : AppTheme.darkSurface,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: active ? activeColor.withValues(alpha: 0.45) : AppTheme.darkBorder,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 12, color: active ? activeColor : AppTheme.textSecondary),
            const SizedBox(width: 5),
            Text(
              label,
              style: GoogleFonts.jetBrainsMono(
                fontSize: 9,
                fontWeight: FontWeight.w700,
                color: active ? activeColor : AppTheme.textSecondary,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildVerdictCard() {
    final accepted = _overallVerdict == 'ACCEPTED';
    return Container(
      margin: const EdgeInsets.only(top: 8, bottom: 20),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: accepted ? AppTheme.emerald : AppTheme.roseRed),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'FINAL VERDICT: ${_overallVerdict ?? "COMPLETED"}',
            style: GoogleFonts.jetBrainsMono(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: accepted ? AppTheme.emerald : AppTheme.roseRed,
            ),
          ),
          if (_combinedTermSheet != null) ...[
            const SizedBox(height: 10),
            Text(
              'Instrument: ${_combinedTermSheet!['instrument']} · Dilution: ${_combinedTermSheet!['equity_dilution']}%',
              style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
            ),
            const SizedBox(height: 4),
            Text(
              _combinedTermSheet!['conditions']?.toString() ?? '',
              style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textSecondary),
            ),
          ],
        ],
      ),
    );
  }

  Widget _input(TextEditingController c, String label, {int maxLines = 1}) {
    return TextField(
      controller: c,
      maxLines: maxLines,
      style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
        filled: true,
        fillColor: AppTheme.darkSurface,
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: AppTheme.darkBorder)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: AppTheme.gold)),
      ),
    );
  }
}

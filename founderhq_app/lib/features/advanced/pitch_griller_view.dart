import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/api_client.dart';
import '../../core/theme/app_theme.dart';

class PitchGrillerView extends ConsumerStatefulWidget {
  const PitchGrillerView({Key? key}) : super(key: key);

  @override
  ConsumerState<PitchGrillerView> createState() => _PitchGrillerViewState();
}

class _PitchGrillerViewState extends ConsumerState<PitchGrillerView> {
  final _nameCtrl = TextEditingController();
  final _industryCtrl = TextEditingController(text: 'FinTech / SaaS');
  final _pitchCtrl = TextEditingController();
  final _replyCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();

  String? _sessionId;
  String _activeSpeaker = 'vikram';
  int _roundIndex = 0;
  bool _isCompleted = false;
  bool _loading = false;
  String? _overallVerdict;
  Map<String, dynamic>? _combinedTermSheet;
  List<dynamic> _judges = [];
  final List<Map<String, String>> _messages = [];

  @override
  void dispose() {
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

  Future<void> _startSession() async {
    if (_nameCtrl.text.trim().isEmpty || _pitchCtrl.text.trim().length < 15) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter startup name and a brief elevator pitch.')),
      );
      return;
    }
    setState(() => _loading = true);
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/griller/start', data: {
        'startup_name': _nameCtrl.text.trim(),
        'industry': _industryCtrl.text.trim(),
        'elevator_pitch': _pitchCtrl.text.trim(),
      });
      final d = resp.data as Map<String, dynamic>;
      setState(() {
        _sessionId = d['session_id']?.toString();
        _activeSpeaker = (d['active_speaker'] ?? 'vikram').toString();
        _judges = (d['judges'] as List<dynamic>?) ?? [];
        _roundIndex = 0;
        _isCompleted = false;
        _overallVerdict = null;
        _combinedTermSheet = null;
        _messages
          ..clear()
          ..add({
            'role': 'vc',
            'speaker': _judgeDisplayName(_activeSpeaker),
            'text': (d['first_question'] ?? '').toString(),
          });
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not start boardroom: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _sendReply() async {
    final msg = _replyCtrl.text.trim();
    if (msg.isEmpty || _sessionId == null || _loading) return;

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
      setState(() {
        _judges = (d['judges'] as List<dynamic>?) ?? _judges;
        final prevFeedback = d['previous_feedback']?.toString();
        final prevSpeaker = (d['previous_speaker'] ?? _activeSpeaker).toString();
        if (prevFeedback != null && prevFeedback.isNotEmpty) {
          _messages.add({
            'role': 'vc',
            'speaker': _judgeDisplayName(prevSpeaker),
            'text': prevFeedback,
          });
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
              'speaker': _judgeDisplayName(_activeSpeaker),
              'text': nextQ,
            });
          }
        }
      });
      _scrollToBottom();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Reply failed: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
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
            Text('VC PITCH GRILLER', style: GoogleFonts.jetBrainsMono(fontSize: 9, color: AppTheme.gold, letterSpacing: 1.4)),
            Text(
              _sessionId == null ? 'Boardroom Setup' : 'Round ${_roundIndex + 1} / 5',
              style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.w700, color: AppTheme.textPrimary),
            ),
          ],
        ),
        actions: [
          if (_sessionId != null)
            TextButton(
              onPressed: () => setState(() {
                _sessionId = null;
                _messages.clear();
              }),
              child: Text('RESET', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: AppTheme.gold)),
            ),
        ],
      ),
      body: _sessionId == null ? _buildSetupForm() : _buildBoardroomChat(),
    );
  }

  Widget _buildSetupForm() {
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
              Text('Spar With 3 VC Partners', style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
              const SizedBox(height: 6),
              Text(
                'Defend your unit economics, product moat, and market size across 5 rapid-fire rounds.',
                style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textSecondary, height: 1.45),
              ),
              const SizedBox(height: 18),
              _input(_nameCtrl, 'Startup Name'),
              const SizedBox(height: 12),
              _input(_industryCtrl, 'Sector / Industry'),
              const SizedBox(height: 12),
              _input(_pitchCtrl, 'Elevator Pitch (problem, traction, ask)', maxLines: 4),
              const SizedBox(height: 18),
              SizedBox(
                height: 48,
                child: ElevatedButton(
                  onPressed: _loading ? null : _startSession,
                  style: ElevatedButton.styleFrom(backgroundColor: AppTheme.gold, foregroundColor: Colors.black),
                  child: _loading
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.black, strokeWidth: 2))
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
    return Column(
      children: [
        // Judge Interest Score Pills
        if (_judges.isNotEmpty)
          SizedBox(
            height: 46,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              children: _judges.map((raw) {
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
              }).toList(),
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
                    border: Border.all(color: isMe ? AppTheme.gold.withOpacity(0.4) : AppTheme.darkBorder),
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
                      Text(m['text'] ?? '', style: GoogleFonts.inter(fontSize: 13, color: AppTheme.textPrimary, height: 1.45)),
                    ],
                  ),
                ),
              );
            },
          ),
        ),

        // Reply Input Bar
        if (!_isCompleted)
          SafeArea(
            child: Container(
              padding: const EdgeInsets.fromLTRB(16, 8, 12, 12),
              decoration: const BoxDecoration(
                color: AppTheme.darkCard,
                border: Border(top: BorderSide(color: AppTheme.darkBorder)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _replyCtrl,
                      maxLines: 3,
                      minLines: 1,
                      style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13),
                      decoration: InputDecoration(
                        hintText: 'Defend your metrics & strategy...',
                        hintStyle: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12.5),
                        border: InputBorder.none,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: _loading ? null : _sendReply,
                    icon: _loading
                        ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 2))
                        : const Icon(Icons.send, color: AppTheme.gold),
                  ),
                ],
              ),
            ),
          ),
      ],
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
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: AppTheme.darkBorder)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: AppTheme.gold)),
      ),
    );
  }
}

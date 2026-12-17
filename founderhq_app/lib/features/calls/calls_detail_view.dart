import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:founderhq_app/core/api_client.dart';
import 'calls_view.dart'; // import CallLead definition
import '../../core/theme/app_theme.dart';

class CallDetailView extends ConsumerStatefulWidget {
  final CallLead lead;

  const CallDetailView({Key? key, required this.lead}) : super(key: key);

  @override
  ConsumerState<CallDetailView> createState() => _CallDetailViewState();
}

class _CallDetailViewState extends ConsumerState<CallDetailView> {
  bool _audioPlaying = false;
  int _audioTime = 0;
  int _audioDuration = 100;
  Timer? _audioTimer;

  final _notesController = TextEditingController();
  bool _savingNotes = false;

  @override
  void initState() {
    super.initState();
    _notesController.text = widget.lead.notes ?? "";
    if (widget.lead.transcript != null) {
      _audioDuration = widget.lead.transcript!.length * 15;
    }
  }

  @override
  void dispose() {
    _audioTimer?.cancel();
    _notesController.dispose();
    super.dispose();
  }

  void _togglePlayback() {
    if (widget.lead.transcript == null || widget.lead.transcript!.isEmpty) return;

    if (_audioPlaying) {
      _audioTimer?.cancel();
      setState(() {
        _audioPlaying = false;
      });
    } else {
      setState(() {
        _audioPlaying = true;
        _audioTime = 0;
      });
      _audioTimer = Timer.periodic(const Duration(milliseconds: 200), (timer) {
        setState(() {
          if (_audioTime >= _audioDuration) {
            _audioTimer?.cancel();
            _audioPlaying = false;
            _audioTime = 0;
          } else {
            _audioTime += 1;
          }
        });
      });
    }
  }

  Future<void> _saveNotes() async {
    setState(() {
      _savingNotes = true;
    });

    final notesText = _notesController.text.trim();
    widget.lead.notes = notesText; // Update memory ref

    try {
      final client = ref.read(apiClientProvider);
      // Clean mock prefixes if present in case of locally added leads
      String callId = widget.lead.id;
      if (callId.contains('-')) {
        final parts = callId.split('-');
        if (parts.length > 1) {
          callId = parts.last;
        }
      }
      await client.dio.put('/api/v1/prospects/leads/call-results/$callId/notes', data: {
        'notes': notesText
      });
      _showSnackBar("Notes saved successfully!");
    } catch (e) {
      debugPrint("Backend notes sync failed or bypassed: $e");
      _showSnackBar("Notes saved locally.");
    } finally {
      setState(() {
        _savingNotes = false;
      });
    }
  }

  void _showSnackBar(String msg) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg, style: GoogleFonts.outfit(fontSize: 12, fontWeight: FontWeight.w600)),
      backgroundColor: const Color(0xFF27272A),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final lead = widget.lead;

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: AppTheme.darkBg,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back, color: AppTheme.textPrimary),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(
          "Call Session Detail",
          style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.bold),
        ),
        actions: [
          Center(
            child: Padding(
              padding: const EdgeInsets.only(right: 16.0),
              child: Text(
                "ID: ${lead.id.split('-').last}",
                style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 10, fontWeight: FontWeight.bold),
              ),
            ),
          )
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Lead Profile Card
              _buildProfileCard(lead),
              const SizedBox(height: 16),

              // Notes Card
              _buildNotesCard(lead),
              const SizedBox(height: 16),

              // Audio Recording Player
              if (lead.transcript != null && lead.transcript!.isNotEmpty) ...[
                _buildAudioPlayerCard(),
                const SizedBox(height: 16),
              ],

              // Summary Section
              _buildSummaryCard(lead),
              const SizedBox(height: 16),

              // Transcript Section
              _buildTranscriptCard(lead),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildProfileCard(CallLead lead) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16.0),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            lead.name,
            style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 18, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 4),
          Text(
            lead.company,
            style: GoogleFonts.outfit(color: AppTheme.textSecondary, fontSize: 12, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),
          Divider(color: AppTheme.darkBorder, height: 1),
          const SizedBox(height: 12),
          _buildDetailRow("Phone", lead.phone),
          if (lead.email.isNotEmpty) ...[
            const SizedBox(height: 8),
            _buildDetailRow("Email", lead.email),
          ],
          const SizedBox(height: 8),
          _buildDetailRow("Status", lead.status.toUpperCase(), isStatus: true),
          if (lead.duration != null) ...[
            const SizedBox(height: 8),
            _buildDetailRow("Duration", lead.duration!),
          ],
          if (lead.sentiment != null) ...[
            const SizedBox(height: 8),
            _buildDetailRow("Sentiment", lead.sentiment!.toUpperCase(), isSentiment: true),
          ],
        ],
      ),
    );
  }

  Widget _buildNotesCard(CallLead lead) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16.0),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.note_alt_outlined, color: Colors.purpleAccent, size: 16),
              const SizedBox(width: 8),
              Text(
                "CALL ANNOTATIONS & NOTES",
                style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 10, fontWeight: FontWeight.bold),
              ),
            ],
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _notesController,
            maxLines: 4,
            style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 12),
            decoration: InputDecoration(
              hintText: "Add custom call notes, observations, or next actions here...",
              hintStyle: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 12),
              filled: true,
              fillColor: AppTheme.darkBg,
              enabledBorder: OutlineInputBorder(
                borderSide: BorderSide(color: AppTheme.darkBorder),
                borderRadius: BorderRadius.circular(12),
              ),
              focusedBorder: OutlineInputBorder(
                borderSide: BorderSide(color: AppTheme.textTertiary),
                borderRadius: BorderRadius.circular(12),
              ),
              contentPadding: const EdgeInsets.all(12),
            ),
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed: _saveNotes,
              icon: _savingNotes
                  ? const SizedBox(
                      width: 12,
                      height: 12,
                      child: CircularProgressIndicator(color: Colors.white, strokeWidth: 1.5),
                    )
                  : const Icon(Icons.save, size: 14),
              label: Text(
                _savingNotes ? "SAVING..." : "SAVE NOTES",
                style: GoogleFonts.outfit(fontSize: 11, fontWeight: FontWeight.bold),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.gold,
                foregroundColor: AppTheme.onLime,
                padding: const EdgeInsets.symmetric(vertical: 10),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDetailRow(String label, String value, {bool isStatus = false, bool isSentiment = false}) {
    Widget valueWidget = Text(
      value,
      style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 12, fontWeight: FontWeight.w600),
    );

    if (isStatus) {
      Color bg = AppTheme.darkBorder;
      Color fg = AppTheme.textSecondary;
      if (value == 'COMPLETED') {
        bg = const Color(0xFF10B981).withOpacity(0.15);
        fg = const Color(0xFF10B981);
      } else if (value == 'CALLING' || value == 'CONNECTED') {
        bg = AppTheme.darkSurface;
        fg = AppTheme.textPrimary;
      } else {
        bg = const Color(0xFFEF4444).withOpacity(0.15);
        fg = const Color(0xFFEF4444);
      }
      valueWidget = Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
        child: Text(
          value,
          style: GoogleFonts.outfit(color: fg, fontSize: 10, fontWeight: FontWeight.bold),
        ),
      );
    } else if (isSentiment) {
      Color bg = AppTheme.darkBorder;
      Color fg = AppTheme.textSecondary;
      if (value == 'POSITIVE') {
        bg = const Color(0xFF10B981).withOpacity(0.15);
        fg = const Color(0xFF10B981);
      } else if (value == 'NEGATIVE') {
        bg = const Color(0xFFEF4444).withOpacity(0.15);
        fg = const Color(0xFFEF4444);
      } else {
        bg = Colors.orange.withOpacity(0.15);
        fg = Colors.orange;
      }
      valueWidget = Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
        child: Text(
          value,
          style: GoogleFonts.outfit(color: fg, fontSize: 10, fontWeight: FontWeight.bold),
        ),
      );
    }

    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label.toUpperCase(),
          style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 10, fontWeight: FontWeight.bold),
        ),
        valueWidget,
      ],
    );
  }

  Widget _buildAudioPlayerCard() {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16.0),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              GestureDetector(
                onTap: _togglePlayback,
                child: Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: AppTheme.gold,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    _audioPlaying ? Icons.pause : Icons.play_arrow,
                    color: Colors.white,
                    size: 18,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    "AUDIO PLAYBACK",
                    style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 8, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    _audioPlaying ? "Streaming Recording..." : "Call Audio Recording",
                    style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 11, fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 16),
          // Waveform
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: List.generate(28, (index) {
              final isPassed = (index / 28) * _audioDuration <= _audioTime;
              double height = 12 + 10 * (index % 3 == 0 ? 0.8 : (index % 2 == 0 ? 0.5 : 0.2));
              if (index % 4 == 0) height += 8;

              return Expanded(
                child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: 1.5),
                  height: height,
                  decoration: BoxDecoration(
                    color: _audioPlaying && isPassed ? const Color(0xFF22D3EE) : AppTheme.darkBorder,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              );
            }),
          ),
        ],
      ),
    );
  }

  Widget _buildSummaryCard(CallLead lead) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16.0),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.auto_awesome, color: AppTheme.textSecondary, size: 16),
              const SizedBox(width: 8),
              Text(
                "AI CALL SUMMARY",
                style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 10, fontWeight: FontWeight.bold),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            lead.summary ?? "No conversation details or summary recorded for busy/unanswered calls.",
            style: GoogleFonts.outfit(color: AppTheme.textSecondary, fontSize: 12, height: 1.5, fontWeight: FontWeight.w500),
          ),
        ],
      ),
    );
  }

  Widget _buildTranscriptCard(CallLead lead) {
    final transcript = lead.transcript;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16.0),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.chat_bubble_outline, color: Color(0xFF22D3EE), size: 16),
              const SizedBox(width: 8),
              Text(
                "CONVERSATIONAL TRANSCRIPT",
                style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 10, fontWeight: FontWeight.bold),
              ),
            ],
          ),
          const SizedBox(height: 16),
          if (transcript != null && transcript.isNotEmpty)
            ListView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: transcript.length,
              itemBuilder: (context, index) {
                final message = transcript[index];
                final isAgent = message['speaker'] == 'agent';

                return Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  child: Column(
                    crossAxisAlignment: isAgent ? CrossAxisAlignment.start : CrossAxisAlignment.end,
                    children: [
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 4.0),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              isAgent ? "AI Agent" : lead.name,
                              style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 9, fontWeight: FontWeight.bold),
                            ),
                            const SizedBox(width: 6),
                            Text(
                              message['time'] ?? '',
                              style: GoogleFonts.outfit(color: AppTheme.darkBorder, fontSize: 9),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 4),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          color: isAgent ? AppTheme.darkSurface : AppTheme.gold,
                          borderRadius: BorderRadius.only(
                            topLeft: const Radius.circular(12),
                            topRight: const Radius.circular(12),
                            bottomLeft: isAgent ? Radius.zero : const Radius.circular(12),
                            bottomRight: isAgent ? const Radius.circular(12) : Radius.zero,
                          ),
                          border: isAgent ? Border.all(color: AppTheme.darkBorder) : null,
                        ),
                        child: Text(
                          message['text'] ?? '',
                          style: GoogleFonts.outfit(
                            color: isAgent ? AppTheme.textPrimary : Colors.white,
                            fontSize: 12,
                            height: 1.4,
                          ),
                        ),
                      ),
                    ],
                  ),
                );
              },
            )
          else
            Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 24.0),
                child: Column(
                  children: [
                    Icon(Icons.phone_missed, color: AppTheme.textTertiary, size: 24),
                    const SizedBox(height: 8),
                    Text(
                      "No dialogue transcript captured for this call attempt.",
                      style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 11),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

import 'dart:async';
import 'dart:collection';
import 'dart:io';
import 'dart:typed_data';
import 'package:audioplayers/audioplayers.dart';
import 'package:dio/dio.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:record/record.dart';
import 'package:speech_to_text/speech_to_text.dart';

class JudgeSpeechItem {
  final String judgeId;
  final String text;

  const JudgeSpeechItem({required this.judgeId, required this.text});
}

class _PreparedSpeechItem {
  final String judgeId;
  final String text;
  final Future<Uint8List?> bytesFuture;

  const _PreparedSpeechItem({
    required this.judgeId,
    required this.text,
    required this.bytesFuture,
  });
}

/// Handles Judge TTS playback (AI Gateway Piper WAV + FlutterTts fallback)
/// and Founder voice capture (live SpeechToText + Whisper audio fallback).
class GrillerVoiceService {
  GrillerVoiceService({required this.dio}) {
    _configureTts();
  }

  final Dio dio;
  final AudioPlayer _player = AudioPlayer();
  final FlutterTts _tts = FlutterTts();
  final SpeechToText _speech = SpeechToText();
  final AudioRecorder _recorder = AudioRecorder();

  final LinkedHashMap<String, Uint8List> _ttsCache = LinkedHashMap();
  final List<_PreparedSpeechItem> _queue = [];

  bool _disposed = false;
  bool _voiceEnabled = true;
  bool _draining = false;
  int _playbackGen = 0;
  CancelToken? _ttsCancelToken;

  bool _ttsInitialized = false;
  bool? _sttAvailable;
  bool _isRecording = false;
  bool _usingWhisperRecorder = false;
  String? _recordingFilePath;

  void Function(String? judgeId)? onSpeakingJudgeChanged;

  bool get isRecording => _isRecording;
  bool get usingWhisperRecorder => _usingWhisperRecorder;

  void setVoiceEnabled(bool enabled) {
    _voiceEnabled = enabled;
    if (!enabled) {
      stopPlayback();
    }
  }

  Future<void> _configureTts() async {
    if (_ttsInitialized || _disposed) return;
    _ttsInitialized = true;
    try {
      await _tts.setLanguage('en-US');
      await _tts.setVolume(1.0);
      await _tts.awaitSpeakCompletion(true);
    } catch (_) {
      // Device TTS engine may be unavailable; ignore gracefully.
    }
  }

  void stopPlayback() {
    _playbackGen += 1;
    _queue.clear();
    _draining = false;
    _ttsCancelToken?.cancel('Playback stopped');
    _ttsCancelToken = null;
    onSpeakingJudgeChanged?.call(null);
    unawaited(_player.stop().catchError((_) {}));
    unawaited(_tts.stop().catchError((_) {}));
  }

  /// Enqueue one or more judge utterances and prefetch audio concurrently.
  void enqueueJudgeSpeech(List<JudgeSpeechItem> items, {bool forcePlay = false}) {
    if (_disposed) return;
    if (!_voiceEnabled && !forcePlay) return;
    final valid = items.where((i) => i.text.trim().isNotEmpty).toList();
    if (valid.isEmpty) return;

    final gen = _playbackGen;
    if (_ttsCancelToken == null || _ttsCancelToken!.isCancelled) {
      _ttsCancelToken = CancelToken();
    }
    final cancelToken = _ttsCancelToken!;

    final prepared = valid
        .map(
          (item) => _PreparedSpeechItem(
            judgeId: item.judgeId,
            text: item.text.trim(),
            bytesFuture: _fetchJudgeWav(item.judgeId, item.text, gen, cancelToken),
          ),
        )
        .toList();

    _queue.addAll(prepared);
    unawaited(_drainQueue(gen, ignoreMuteFlag: forcePlay));
  }

  Future<Uint8List?> _fetchJudgeWav(
    String judgeId,
    String text,
    int gen,
    CancelToken cancelToken,
  ) async {
    final cleaned = text.trim();
    if (cleaned.isEmpty) return null;
    final capped = cleaned.length > 1800 ? cleaned.substring(0, 1800) : cleaned;
    final cacheKey = '$judgeId:$capped';
    final cached = _ttsCache[cacheKey];
    if (cached != null) return cached;

    try {
      final resp = await dio.post<List<int>>(
        '/api/v1/griller/audio/speak',
        data: {'text': capped, 'voice': judgeId},
        cancelToken: cancelToken,
        options: Options(
          responseType: ResponseType.bytes,
          sendTimeout: const Duration(milliseconds: 4500),
          receiveTimeout: const Duration(milliseconds: 4500),
        ),
      );
      if (_disposed || _playbackGen != gen) return null;
      final data = resp.data;
      if (data == null || data.length < 64) return null;

      final bytes = Uint8List.fromList(data);
      if (_ttsCache.length >= 30) {
        _ttsCache.remove(_ttsCache.keys.first);
      }
      _ttsCache[cacheKey] = bytes;
      return bytes;
    } catch (_) {
      return null;
    }
  }

  Future<void> _drainQueue(int gen, {bool ignoreMuteFlag = false}) async {
    if (_draining) return;
    _draining = true;
    try {
      while (_queue.isNotEmpty && !_disposed && _playbackGen == gen) {
        if (!_voiceEnabled && !ignoreMuteFlag) break;
        final next = _queue.removeAt(0);
        if (next.text.isEmpty) continue;

        onSpeakingJudgeChanged?.call(next.judgeId);
        final bytes = await next.bytesFuture;
        if (_disposed || _playbackGen != gen) break;
        if (!_voiceEnabled && !ignoreMuteFlag) break;

        var playedWav = false;
        if (bytes != null) {
          playedWav = await _playWavBytes(bytes, gen);
        }
        if (!playedWav && !_disposed && _playbackGen == gen && (_voiceEnabled || ignoreMuteFlag)) {
          await _speakWithDeviceTts(next.judgeId, next.text, gen);
        }
      }
    } finally {
      _draining = false;
      if (!_disposed && _playbackGen == gen) {
        onSpeakingJudgeChanged?.call(null);
      }
    }
  }

  Future<bool> _playWavBytes(Uint8List bytes, int gen) async {
    try {
      final done = Completer<void>();
      late final StreamSubscription<void> sub;
      sub = _player.onPlayerComplete.listen((_) {
        if (!done.isCompleted) done.complete();
      });

      await _player.play(BytesSource(bytes, mimeType: 'audio/wav'));

      // Safety bound prevents hanging if Android MediaPlayer drops completion
      await done.future.timeout(const Duration(seconds: 45), onTimeout: () {});
      await sub.cancel();
      return _playbackGen == gen;
    } catch (_) {
      return false;
    }
  }

  Future<void> _speakWithDeviceTts(String judgeId, String text, int gen) async {
    if (_disposed || _playbackGen != gen) return;
    await _configureTts();
    try {
      final double rate = judgeId == 'vikram'
          ? 0.52
          : judgeId == 'garry'
              ? 0.55
              : 0.49;
      final double pitch = judgeId == 'vikram'
          ? 0.90
          : judgeId == 'garry'
              ? 1.04
              : 0.96;

      await _tts.setSpeechRate(rate);
      await _tts.setPitch(pitch);

      final estimatedMs = (text.length * 85).clamp(4000, 30000);
      await _tts
          .speak(text)
          .timeout(Duration(milliseconds: estimatedMs), onTimeout: () => 0);
    } catch (_) {
      // Ignore if device has no TTS service installed.
    }
  }

  /// Starts founder voice capture.
  /// Returns `'live'` if using instant device STT, `'whisper'` if recording
  /// audio for server Whisper transcription, or `'denied'`/`'error'` message.
  Future<({bool started, bool isWhisperMode, String? errorMessage})> startCapture({
    required bool preferWhisper,
    required void Function(String partialTranscript) onLiveTranscript,
    required void Function(String reason) onSttInterrupted,
  }) async {
    if (_disposed || _isRecording) {
      return (started: false, isWhisperMode: false, errorMessage: null);
    }

    final micStatus = await Permission.microphone.request();
    if (!micStatus.isGranted) {
      return (
        started: false,
        isWhisperMode: false,
        errorMessage: 'Microphone permission is required to speak your pitch or answer.',
      );
    }

    stopPlayback();

    var useWhisper = preferWhisper;
    if (!useWhisper) {
      final sttReady = await _ensureSttInitialized(onSttInterrupted);
      if (!sttReady) {
        useWhisper = true;
      }
    }

    if (!useWhisper) {
      try {
        await _speech.listen(
          onResult: (result) {
            onLiveTranscript(result.recognizedWords.trim());
          },
          listenOptions: SpeechListenOptions(
            listenMode: ListenMode.dictation,
            partialResults: true,
            cancelOnError: false,
            autoPunctuation: true,
            listenFor: const Duration(seconds: 90),
            pauseFor: const Duration(seconds: 6),
          ),
        );
        _isRecording = true;
        _usingWhisperRecorder = false;
        return (started: true, isWhisperMode: false, errorMessage: null);
      } catch (_) {
        // Fall through cleanly to Whisper audio recorder
        useWhisper = true;
      }
    }

    try {
      final canRecord = await _recorder.hasPermission();
      if (!canRecord) {
        return (
          started: false,
          isWhisperMode: true,
          errorMessage: 'Microphone recording permission denied.',
        );
      }
      final tmpDir = await getTemporaryDirectory();
      final ts = DateTime.now().millisecondsSinceEpoch;
      final path = '${tmpDir.path}/griller_voice_$ts.m4a';
      await _recorder.start(
        const RecordConfig(
          encoder: AudioEncoder.aacLc,
          sampleRate: 16000,
          bitRate: 48000,
          numChannels: 1,
        ),
        path: path,
      );
      _recordingFilePath = path;
      _isRecording = true;
      _usingWhisperRecorder = true;
      return (started: true, isWhisperMode: true, errorMessage: null);
    } catch (e) {
      return (
        started: false,
        isWhisperMode: true,
        errorMessage: 'Could not start microphone recorder: $e',
      );
    }
  }

  Future<bool> _ensureSttInitialized(void Function(String reason) onSttInterrupted) async {
    if (_sttAvailable == true) return true;
    try {
      final available = await _speech.initialize(
        onError: (err) {
          if (_isRecording && !_usingWhisperRecorder) {
            onSttInterrupted(err.errorMsg);
          }
        },
        onStatus: (status) {
          if (status == 'done' && _isRecording && !_usingWhisperRecorder) {
            onSttInterrupted('done');
          }
        },
      );
      _sttAvailable = available;
      return available;
    } catch (_) {
      _sttAvailable = false;
      return false;
    }
  }

  /// Stops active capture. If Whisper recorder was active, uploads audio to
  /// `/api/v1/griller/audio/transcribe` and returns the transcribed text.
  Future<({String? whisperText, String? errorMessage})> stopCapture({
    required String target,
    bool cancelWhisperUpload = false,
  }) async {
    if (!_isRecording) {
      return (whisperText: null, errorMessage: null);
    }

    _isRecording = false;
    if (!_usingWhisperRecorder) {
      try {
        await _speech.stop();
      } catch (_) {}
      // Allow a brief tick for the final SpeechRecognition chunk
      await Future.delayed(const Duration(milliseconds: 140));
      return (whisperText: null, errorMessage: null);
    }

    _usingWhisperRecorder = false;
    String? recordedPath;
    try {
      recordedPath = await _recorder.stop();
    } catch (_) {}
    recordedPath ??= _recordingFilePath;
    _recordingFilePath = null;

    if (recordedPath == null) {
      return (whisperText: null, errorMessage: 'No audio recording was captured.');
    }

    final file = File(recordedPath);
    try {
      if (cancelWhisperUpload || !await file.exists()) {
        return (whisperText: null, errorMessage: null);
      }
      final length = await file.length();
      if (length < 400) {
        return (
          whisperText: null,
          errorMessage: 'Recording too short — hold or speak a bit longer.',
        );
      }

      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(
          file.path,
          filename: 'pitch_$target.m4a',
        ),
        'language': 'en',
      });

      final resp = await dio.post<Map<String, dynamic>>(
        '/api/v1/griller/audio/transcribe',
        data: formData,
        options: Options(
          receiveTimeout: const Duration(seconds: 35),
          sendTimeout: const Duration(seconds: 25),
        ),
      );

      final text = (resp.data?['text'] ?? '').toString().trim();
      if (text.isEmpty) {
        return (
          whisperText: null,
          errorMessage: 'No speech detected. Try speaking closer to the mic.',
        );
      }
      return (whisperText: text, errorMessage: null);
    } on DioException catch (e) {
      final detail = e.response?.data is Map
          ? (e.response?.data['detail'] ?? e.message)
          : e.message;
      return (
        whisperText: null,
        errorMessage: detail?.toString() ?? 'Could not transcribe audio.',
      );
    } catch (e) {
      return (whisperText: null, errorMessage: 'Transcription failed: $e');
    } finally {
      if (await file.exists()) {
        unawaited(file.delete().catchError((_) => file));
      }
    }
  }

  void dispose() {
    _disposed = true;
    stopPlayback();
    unawaited(_speech.cancel().catchError((_) {}));
    unawaited(_recorder.dispose().catchError((_) {}));
    unawaited(_player.dispose().catchError((_) {}));
  }
}

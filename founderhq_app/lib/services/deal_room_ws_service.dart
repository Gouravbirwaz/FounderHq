import 'dart:async';
import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

class DealRoomWsEvent {
  final String event;
  final int activeViewers;
  final Map<String, dynamic> payload;

  DealRoomWsEvent({
    required this.event,
    required this.activeViewers,
    required this.payload,
  });
}

class DealRoomWsClient {
  final String campaignId;
  final void Function(DealRoomWsEvent event) onEvent;
  final void Function(bool connected, int activeViewers)? onPresence;

  final FlutterSecureStorage _storage = const FlutterSecureStorage();
  WebSocketChannel? _channel;
  StreamSubscription? _sub;
  Timer? _pingTimer;
  Timer? _reconnectTimer;
  bool _disposed = false;
  int _attempt = 0;

  DealRoomWsClient({
    required this.campaignId,
    required this.onEvent,
    this.onPresence,
  });

  Uri _buildUri(String token) {
    const rawBase = String.fromEnvironment(
      'API_URL',
      defaultValue: 'https://unengaged-slatier-anibal.ngrok-free.dev',
    );
    final wsBase = rawBase
        .replaceFirst(RegExp(r'^https://'), 'wss://')
        .replaceFirst(RegExp(r'^http://'), 'ws://')
        .replaceAll(RegExp(r'/+$'), '');
    final encodedToken = Uri.encodeQueryComponent(token);
    return Uri.parse('$wsBase/ws/deal-room/$campaignId?token=$encodedToken');
  }

  Future<void> connect() async {
    if (_disposed) return;
    final token = await _storage.read(key: 'jwt');
    if (token == null || token.isEmpty || _disposed) return;

    try {
      final channel = WebSocketChannel.connect(_buildUri(token));
      _channel = channel;
      _attempt = 0;
      onPresence?.call(true, 1);

      _pingTimer?.cancel();
      _pingTimer = Timer.periodic(const Duration(seconds: 25), (_) {
        if (!_disposed && _channel != null) {
          try {
            _channel!.sink.add('ping');
          } catch (_) {}
        }
      });

      _sub?.cancel();
      _sub = channel.stream.listen(
        (raw) {
          if (_disposed) return;
          try {
            final data = jsonDecode(raw.toString()) as Map<String, dynamic>;
            final eventName = (data['event'] ?? '').toString();
            final viewers = (data['active_viewers'] as num?)?.toInt() ?? 1;
            onPresence?.call(true, viewers < 1 ? 1 : viewers);
            if (eventName.isNotEmpty && eventName != 'pong') {
              final payload = data['payload'] is Map
                  ? Map<String, dynamic>.from(data['payload'] as Map)
                  : <String, dynamic>{};
              onEvent(
                DealRoomWsEvent(
                  event: eventName,
                  activeViewers: viewers < 1 ? 1 : viewers,
                  payload: payload,
                ),
              );
            }
          } catch (_) {}
        },
        onDone: _scheduleReconnect,
        onError: (_) => _scheduleReconnect(),
      );
    } catch (_) {
      _scheduleReconnect();
    }
  }

  void _scheduleReconnect() {
    _pingTimer?.cancel();
    _sub?.cancel();
    _channel = null;
    if (_disposed) return;
    onPresence?.call(false, 1);
    _attempt += 1;
    final secs = (_attempt >= 4) ? 16 : (1 << _attempt);
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(Duration(seconds: secs), () {
      if (!_disposed) connect();
    });
  }

  void dispose() {
    _disposed = true;
    _pingTimer?.cancel();
    _reconnectTimer?.cancel();
    _sub?.cancel();
    _channel?.sink.close();
    _channel = null;
  }
}

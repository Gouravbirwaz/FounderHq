import 'package:socket_io_client/socket_io_client.dart' as IO;
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/huddle_client.dart';

class SocketService {
  late IO.Socket _socket;
  final String serverUrl;
  String? _lastToken;

  SocketService({String? serverUrl}) : serverUrl = serverUrl ?? getEffectiveHuddleUrl() {
    debugPrint('Huddle Socket Connecting to: ${this.serverUrl}');
    _initSocket();
  }

  void _initSocket() {
    _socket = IO.io(serverUrl, <String, dynamic>{
      'transports': ['websocket', 'polling'],
      'autoConnect': false,
      'extraHeaders': {
        'ngrok-skip-browser-warning': 'true',
      },
    });

    _socket.onConnect((_) {
      debugPrint('Socket Connected');
    });

    _socket.onConnectError((err) {
      debugPrint('Socket Connect Error: $err');
    });

    _socket.onError((err) {
      debugPrint('Socket Error: $err');
    });

    _socket.onDisconnect((reason) {
      debugPrint('Socket Disconnected: $reason');
    });

    // Market Alerts
    _socket.on('price_alert', (data) {
      debugPrint('Received price alert: $data');
    });

    // Huddle / Direct Messages
    _socket.on('receive-message', (data) {
      debugPrint('Received message: $data');
    });

    _socket.on('message-sent', (data) {
      debugPrint('Message sent confirmation: $data');
    });
  }

  void sendMessage(String receiverId, String text) {
    _socket.emit('send-message', {
      'receiverId': receiverId,
      'text': text,
    });
  }

  void connect(String token) {
    final tokenChanged = _lastToken != null && _lastToken != token;
    _lastToken = token;

    // socket_io_client v3 sends Socket.auth in the CONNECT packet, not io.options['auth']
    _socket.auth = {'token': token};
    _socket.io.options?['auth'] = {'token': token};
    _socket.io.options?['extraHeaders'] = {
      'ngrok-skip-browser-warning': 'true',
      if (token.isNotEmpty) 'Authorization': 'Bearer $token',
    };

    if (tokenChanged && _socket.connected) {
      _socket.disconnect();
    }
    if (!_socket.connected) {
      _socket.connect();
    }
  }

  void disconnect() {
    _socket.disconnect();
  }

  IO.Socket get socket => _socket;
}

final socketServiceProvider = Provider((ref) => SocketService());

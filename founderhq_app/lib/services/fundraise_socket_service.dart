import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:socket_io_client/socket_io_client.dart' as IO;

class FundraiseSocketService {
  IO.Socket? _socket;
  final _storage = const FlutterSecureStorage();
  
  // Stream Controllers for events
  final _investorCountController = StreamController<int>.broadcast();
  final _pledgeCreatedController = StreamController<Map<String, dynamic>>.broadcast();
  final _pledgeCancelledController = StreamController<Map<String, dynamic>>.broadcast();
  final _sessionStatusController = StreamController<String>.broadcast();
  final _connectionStateController = StreamController<bool>.broadcast();

  Stream<int> get investorCountStream => _investorCountController.stream;
  Stream<Map<String, dynamic>> get pledgeCreatedStream => _pledgeCreatedController.stream;
  Stream<Map<String, dynamic>> get pledgeCancelledStream => _pledgeCancelledController.stream;
  Stream<String> get sessionStatusStream => _sessionStatusController.stream;
  Stream<bool> get connectionStateStream => _connectionStateController.stream;

  bool get isConnected => _socket?.connected ?? false;

  Future<void> connect(String sessionId) async {
    if (_socket != null) {
      disconnect(sessionId);
    }

    final token = await _storage.read(key: 'jwt');
    if (token == null) {
      if (kDebugMode) print('FundraiseSocketService: JWT token is missing');
      return;
    }

    // Resolve URL dynamically (fallback to 10.0.2.2 for Android Emulator, or localhost)
    const baseUrl = String.fromEnvironment('API_URL', defaultValue: 'https://unengaged-slatier-anibal.ngrok-free.dev');
    final String wsUrl;
    if (baseUrl.contains('ngrok-free.dev')) {
      wsUrl = baseUrl.replaceFirst('https', 'wss') + '/fundraise-ws';
    } else {
      if (baseUrl.contains('8000')) {
        wsUrl = baseUrl.replaceAll('8000', '5002');
      } else {
        wsUrl = 'http://10.0.2.2:5002'; // fallback
      }
    }

    if (kDebugMode) print('FundraiseSocketService: Connecting to $wsUrl');

    _socket = IO.io(wsUrl, IO.OptionBuilder()
      .setTransports(['websocket'])
      .setAuth({'token': token})
      .disableAutoConnect()
      .build()
    );

    _socket!.onConnect((_) {
      if (kDebugMode) print('FundraiseSocketService: Connected successfully');
      _connectionStateController.add(true);
      _socket!.emit('join-session', {'sessionId': sessionId});
    });

    _socket!.onDisconnect((_) {
      if (kDebugMode) print('FundraiseSocketService: Disconnected');
      _connectionStateController.add(false);
    });

    _socket!.onConnectError((err) {
      if (kDebugMode) print('FundraiseSocketService: Connection Error: $err');
      _connectionStateController.add(false);
    });

    // Event listeners
    _socket!.on('room-state', (data) {
      if (data != null && data['investorCount'] != null) {
        _investorCountController.add(data['investorCount'] as int);
      }
    });

    _socket!.on('investor-count', (data) {
      if (data != null && data['count'] != null) {
        _investorCountController.add(data['count'] as int);
      }
    });

    _socket!.on('pledge-created', (data) {
      if (data != null) {
        _pledgeCreatedController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('pledge-cancelled', (data) {
      if (data != null) {
        _pledgeCancelledController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('session-status', (data) {
      if (data != null && data['status'] != null) {
        _sessionStatusController.add(data['status'].toString());
      }
    });

    _socket!.connect();
  }

  void disconnect(String sessionId) {
    if (_socket != null) {
      _socket!.emit('leave-session', {'sessionId': sessionId});
      _socket!.disconnect();
      _socket!.dispose();
      _socket = null;
    }
  }

  void dispose() {
    _investorCountController.close();
    _pledgeCreatedController.close();
    _pledgeCancelledController.close();
    _sessionStatusController.close();
    _connectionStateController.close();
  }
}

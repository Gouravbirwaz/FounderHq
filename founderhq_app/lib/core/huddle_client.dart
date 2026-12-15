import 'package:dio/dio.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

String getEffectiveHuddleUrl() {
  const explicitHuddle = String.fromEnvironment('HUDDLE_URL');
  if (explicitHuddle.isNotEmpty) {
    return explicitHuddle.replaceAll(RegExp(r'/+$'), '');
  }

  final envHuddle = dotenv.maybeGet('HUDDLE_URL')?.trim() ?? '';
  if (envHuddle.isNotEmpty) {
    return envHuddle.replaceAll(RegExp(r'/+$'), '');
  }

  const explicitSocket = String.fromEnvironment('SOCKET_URL');
  if (explicitSocket.isNotEmpty) {
    return explicitSocket.replaceAll(RegExp(r'/+$'), '');
  }

  final envSocket = dotenv.maybeGet('SOCKET_URL')?.trim() ?? '';
  if (envSocket.isNotEmpty) {
    return envSocket.replaceAll(RegExp(r'/+$'), '');
  }

  const apiUrl = String.fromEnvironment('API_URL');
  if (apiUrl.isNotEmpty) {
    if (apiUrl.contains(':8000')) {
      return apiUrl.replaceAll(':8000', ':5001').replaceAll(RegExp(r'/+$'), '');
    }
    return apiUrl.replaceAll(RegExp(r'/+$'), '');
  }

  final envApi = dotenv.maybeGet('API_URL')?.trim() ?? '';
  if (envApi.isNotEmpty) {
    if (envApi.contains(':8000')) {
      return envApi.replaceAll(':8000', ':5001').replaceAll(RegExp(r'/+$'), '');
    }
    return envApi.replaceAll(RegExp(r'/+$'), '');
  }

  return 'https://unengaged-slatier-anibal.ngrok-free.dev';
}

class HuddleClient {
  final Dio dio;
  final FlutterSecureStorage _storage;

  HuddleClient({Dio? client, FlutterSecureStorage? storage})
      : dio = client ?? Dio(),
        _storage = storage ?? const FlutterSecureStorage() {
    dio.options.baseUrl = getEffectiveHuddleUrl();
    print('Huddle REST BaseURL set to: ${dio.options.baseUrl}');
    dio.options.connectTimeout = const Duration(seconds: 15);
    dio.options.receiveTimeout = const Duration(seconds: 15);
    dio.options.headers['ngrok-skip-browser-warning'] = 'true';

    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await _storage.read(key: 'jwt');
          if (token != null) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          return handler.next(options);
        },
      ),
    );
  }

  Future<Map<String, dynamic>> createRoom(String type) async {
    final res = await dio.post('/rooms/create', data: {'type': type});
    return res.data;
  }

  Future<Map<String, dynamic>> getRoom(String code) async {
    final res = await dio.get('/rooms/${code.toUpperCase()}');
    return res.data;
  }
}

final huddleClientProvider = Provider((ref) => HuddleClient());

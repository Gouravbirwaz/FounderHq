import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:dio/dio.dart';
import '../api_client.dart';
import 'market_provider.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

class AuthState {
  final bool isAuthenticated;
  final bool isLoading;
  final String? error;
  final Map<String, dynamic>? user;
  final String? token;

  const AuthState({
    this.isAuthenticated = false,
    this.isLoading = true,
    this.error,
    this.user,
    this.token,
  });

  AuthState copyWith({
    bool? isAuthenticated,
    bool? isLoading,
    String? error,
    Map<String, dynamic>? user,
    String? token,
  }) {
    return AuthState(
      isAuthenticated: isAuthenticated ?? this.isAuthenticated,
      isLoading: isLoading ?? this.isLoading,
      error: error,
      user: user ?? this.user,
      token: token ?? this.token,
    );
  }
}

class AuthNotifier extends Notifier<AuthState> {
  final FlutterSecureStorage _storage = const FlutterSecureStorage();

  @override
  AuthState build() {
    _initAuth();
    return const AuthState();
  }

  Future<void> _initAuth() async {
    final token = await _storage.read(key: 'jwt');

    // Register FCM token refresh listener (check stored JWT, not just hydrated state)
    FirebaseMessaging.instance.onTokenRefresh.listen((fcmToken) async {
      try {
        final jwt = await _storage.read(key: 'jwt');
        if (jwt != null && jwt.isNotEmpty) {
          final client = ref.read(apiClientProvider);
          await client.dio.post('/api/v1/auth/fcm-token', data: {'fcm_token': fcmToken});
          print("FCM device token refreshed and synced successfully: $fcmToken");
        }
      } catch (fcmErr) {
        print("Failed to sync refreshed FCM token: $fcmErr");
      }
    });

    if (token != null && token.isNotEmpty) {
      await _validateToken(token);
    } else {
      state = state.copyWith(isAuthenticated: false, isLoading: false);
    }
  }

  Future<void> syncFcmToken() async {
    try {
      final jwt = await _storage.read(key: 'jwt');
      if (jwt == null || jwt.isEmpty) return;

      String? fcmToken = await FirebaseMessaging.instance.getToken();
      if (fcmToken == null || fcmToken.isEmpty) {
        await Future.delayed(const Duration(seconds: 2));
        fcmToken = await FirebaseMessaging.instance.getToken();
      }
      if (fcmToken != null && fcmToken.isNotEmpty) {
        final client = ref.read(apiClientProvider);
        await client.dio.post('/api/v1/auth/fcm-token', data: {'fcm_token': fcmToken});
        print("FCM device token synced successfully (${client.dio.options.baseUrl}): $fcmToken");
      } else {
        print("FCM getToken() returned null/empty.");
      }
    } catch (fcmErr) {
      print("Failed to sync FCM token: $fcmErr");
    }
  }

  Future<void> _validateToken(String token) async {
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.get('/api/v1/auth/me');
      state = state.copyWith(
        isAuthenticated: true,
        isLoading: false,
        user: res.data as Map<String, dynamic>,
        token: token,
      );

      // Fetch and update device FCM token
      await syncFcmToken();
    } catch (e) {
      // Token invalid or expired
      await logout();
    }
  }

  Future<Map<String, dynamic>?> login(String email, String password) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post('/api/v1/auth/login', data: {
        'email': email,
        'password': password,
      });
      state = state.copyWith(isLoading: false);
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      final detail = e.response?.data?['detail'] ?? 'Login failed';
      state = state.copyWith(isLoading: false, error: detail.toString());
      return null;
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
      return null;
    }
  }

  Future<Map<String, dynamic>?> register(
    String name,
    String email,
    String phoneNumber,
    String password,
    String role, {
    List<String> interests = const [],
    List<String> lookingFor = const [],
  }) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post('/api/v1/auth/register', data: {
        'name': name,
        'email': email,
        'phone_number': phoneNumber,
        'password': password,
        'role': role.toLowerCase(),
        'interests': interests,
        'looking_for': lookingFor,
      });
      state = state.copyWith(isLoading: false);
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      final detail = e.response?.data?['detail'] ?? 'Registration failed';
      state = state.copyWith(isLoading: false, error: detail.toString());
      return null;
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
      return null;
    }
  }

  Future<Map<String, dynamic>?> authenticateWithGoogle({
    String? idToken,
    String? email,
    String? name,
    String? role,
    String? phoneNumber,
    List<String> interests = const [],
    List<String> lookingFor = const [],
  }) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final client = ref.read(apiClientProvider);
      final data = <String, dynamic>{};
      if (idToken != null) data['id_token'] = idToken;
      if (email != null) data['email'] = email;
      if (name != null) data['name'] = name;
      if (role != null) data['role'] = role;
      if (phoneNumber != null) data['phone_number'] = phoneNumber;
      data['interests'] = interests;
      data['looking_for'] = lookingFor;

      final res = await client.dio.post('/api/v1/auth/google', data: data);
      state = state.copyWith(isLoading: false);
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      final detail = e.response?.data?['detail'] ?? 'Google authentication failed';
      state = state.copyWith(isLoading: false, error: detail.toString());
      return null;
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
      return null;
    }
  }

  Future<bool> verifyOtp(String sessionId, String otp) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post('/api/v1/auth/verify-otp', data: {
        'session_id': sessionId,
        'otp': otp,
      });
      
      final token = res.data['access_token'];
      await _storage.write(key: 'jwt', value: token);
      
      state = state.copyWith(isAuthenticated: true, isLoading: false, token: token);
      await _validateToken(token);
      return true;
    } on DioException catch (e) {
      final detail = e.response?.data?['detail'] ?? 'OTP verification failed';
      state = state.copyWith(isLoading: false, error: detail.toString());
      return false;
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
      return false;
    }
  }

  Future<bool> updateProfile(String name, String email, String phoneNumber) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.put('/api/v1/auth/me', data: {
        'name': name,
        'email': email,
        'phone_number': phoneNumber,
      });
      
      state = state.copyWith(isAuthenticated: true, isLoading: false, user: res.data as Map<String, dynamic>);
      return true;
    } on DioException catch (e) {
      final detail = e.response?.data?['detail'] ?? 'Update failed';
      state = state.copyWith(isLoading: false, error: detail.toString());
      return false;
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
      return false;
    }
  }

  Future<bool> uploadAvatar(String imagePath) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final client = ref.read(apiClientProvider);
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(imagePath),
      });

      await client.dio.post(
        '/api/v1/auth/avatar',
        data: formData,
      );
      
      // Refresh user to get new avatar_url
      await _initAuth();
      return true;
    } on DioException catch (e) {
      final detail = e.response?.data?['detail'] ?? 'Avatar upload failed';
      state = state.copyWith(isLoading: false, error: detail.toString());
      return false;
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
      return false;
    }
  }

  Future<void> refreshUser() async {
    final token = await _storage.read(key: 'jwt');
    if (token != null && token.isNotEmpty) {
      await _validateToken(token);
    }
  }

  Future<bool> subscribePro() async {
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post('/api/v1/auth/subscribe');
      if (res.statusCode == 200) {
        await refreshUser();
        return true;
      }
      return false;
    } catch (e) {
      print("Error subscribing to Pro: $e");
      return false;
    }
  }

  Future<bool> unsubscribePro() async {
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post('/api/v1/auth/unsubscribe');
      if (res.statusCode == 200) {
        await refreshUser();
        return true;
      }
      return false;
    } catch (e) {
      print("Error unsubscribing: $e");
      return false;
    }
  }

  Future<bool> topUpCredits(double amount) async {
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post(
        '/api/v1/auth/topup',
        data: {'amount': amount},
      );
      if (res.statusCode == 200) {
        await refreshUser();
        return true;
      }
      return false;
    } catch (e) {
      print("Error topping up credits: $e");
      return false;
    }
  }

  Future<void> logout() async {
    await _storage.delete(key: 'jwt');
    state = const AuthState(isAuthenticated: false, isLoading: false);
  }
}

final authProvider = NotifierProvider<AuthNotifier, AuthState>(() {
  return AuthNotifier();
});

final recommendedMatchesProvider = FutureProvider.autoDispose<List<dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/auth/matches');
  return response.data as List<dynamic>;
});

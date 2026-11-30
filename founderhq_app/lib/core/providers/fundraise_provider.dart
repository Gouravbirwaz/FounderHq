import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../api_client.dart';

// Fetch user's fundraise applications
final fundraiseApplicationsProvider = FutureProvider.autoDispose<List<dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/fundraise/my-applications');
  return response.data as List<dynamic>;
});

// Fetch active/live sessions for Ideation Hub
final fundraiseSessionsProvider = FutureProvider.autoDispose<List<dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/fundraise/sessions');
  return response.data as List<dynamic>;
});

// Fetch all sessions (admin control panel)
final adminAllSessionsProvider = FutureProvider.autoDispose<List<dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/fundraise/sessions/all');
  return response.data as List<dynamic>;
});

// Fetch admin applications queue
final adminApplicationsProvider = FutureProvider.autoDispose<List<dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/fundraise/admin/applications');
  return response.data as List<dynamic>;
});

// Fetch session details
final fundraiseSessionDetailProvider = FutureProvider.family.autoDispose<Map<String, dynamic>, String>((ref, sessionId) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/fundraise/sessions/$sessionId');
  return Map<String, dynamic>.from(response.data);
});

// Fetch pledges list for a session
final sessionPledgesProvider = FutureProvider.family.autoDispose<List<dynamic>, String>((ref, sessionId) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/fundraise/sessions/$sessionId/pledges');
  return response.data as List<dynamic>;
});

// Action Notifier for state mutations
class FundraiseActionNotifier extends Notifier<AsyncValue<void>> {
  @override
  AsyncValue<void> build() {
    return const AsyncValue.data(null);
  }

  Future<bool> submitBookPitch({
    required String companyId,
    required String problemStatement,
    required String solutionDescription,
    required String targetMarket,
    required String revenueModel,
    required File pitchDeckFile,
    required double softCap,
    required double hardCap,
    required String roundType,
    double? equityOffered,
    double? safeValuationCap,
    double? revenueSharePercentage,
    required int requestedDuration,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final fileName = pitchDeckFile.path.split(Platform.pathSeparator).last;
      final uploadForm = FormData.fromMap({
        'file': await MultipartFile.fromFile(pitchDeckFile.path, filename: fileName),
        'title': 'Pitch Deck - $fileName',
        'category': 'pitch_deck',
        'tags': 'vault-first,pitch_deck',
      });
      final uploadResp = await client.dio.post('/api/v1/vault/documents/upload', data: uploadForm);
      final vaultDocId = (uploadResp.data as Map)['id'].toString();

      await client.dio.post(
        '/api/v1/fundraise/apply',
        data: {
          'company_id': companyId,
          'problem_statement': problemStatement,
          'solution_description': solutionDescription,
          'target_market': targetMarket,
          'revenue_model': revenueModel,
          'pitch_deck_vault_doc_id': vaultDocId,
          'funding_goal_soft_cap': softCap,
          'funding_goal_hard_cap': hardCap,
          'round_type': roundType,
          if (equityOffered != null) 'equity_offered': equityOffered,
          if (safeValuationCap != null) 'safe_valuation_cap': safeValuationCap,
          if (revenueSharePercentage != null) 'revenue_share_percentage': revenueSharePercentage,
          'requested_duration_minutes': requestedDuration,
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(fundraiseApplicationsProvider);
      return true;
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return false;
    }
  }

  Future<bool> submitApplication({
    required String companyName,
    required String companyDescription,
    required String sector,
    String? websiteUrl,
    required List<Map<String, dynamic>> foundingTeam,
    required String pitchDeckUrl,
    String? financialsUrl,
    required double softCap,
    required double hardCap,
    required String roundType,
    double? equityOffered,
    double? safeValuationCap,
    double? revenueSharePercentage,
    required int requestedDuration,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final body = {
        'company_name': companyName,
        'company_description': companyDescription,
        'sector': sector,
        'website_url': websiteUrl,
        'founding_team': foundingTeam,
        'pitch_deck_url': pitchDeckUrl,
        'financials_url': financialsUrl,
        'funding_goal_soft_cap': softCap,
        'funding_goal_hard_cap': hardCap,
        'round_type': roundType,
        'equity_offered': equityOffered,
        'safe_valuation_cap': safeValuationCap,
        'revenue_share_percentage': revenueSharePercentage,
        'requested_duration_minutes': requestedDuration,
      };
      await client.dio.post('/api/v1/fundraise/apply', data: body);
      state = const AsyncValue.data(null);
      return true;
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return false;
    }
  }

  Future<bool> triggerKYB(String appId) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/fundraise/applications/$appId/kyb-trigger');
      state = const AsyncValue.data(null);
      return true;
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return false;
    }
  }

  Future<bool> simulatePayment(String appId) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/fundraise/applications/$appId/simulate-payment');
      state = const AsyncValue.data(null);
      return true;
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return false;
    }
  }

  Future<String?> paySlotFeeWithUPI(String appId, String referenceId) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final response = await client.dio.post(
        '/api/v1/fundraise/applications/$appId/pay-with-upi',
        data: {'reference_id': referenceId},
      );
      state = const AsyncValue.data(null);
      return response.data['receipt_number']?.toString();
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return null;
    }
  }

  Future<Map<String, dynamic>?> makePledge(String sessionId, double amount) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final response = await client.dio.post(
        '/api/v1/fundraise/sessions/$sessionId/pledge',
        data: {'amount': amount},
      );
      state = const AsyncValue.data(null);
      return Map<String, dynamic>.from(response.data);
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return null;
    }
  }

  Future<bool> toggleWatch(String sessionId, bool isWatching) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      if (isWatching) {
        await client.dio.delete('/api/v1/fundraise/sessions/$sessionId/watch');
      } else {
        await client.dio.post('/api/v1/fundraise/sessions/$sessionId/watch');
      }
      state = const AsyncValue.data(null);
      return true;
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return false;
    }
  }

  // Admin Actions
  Future<bool> reviewApplication(
    String appId, {
    required String action,
    String? note,
    String? rejectionReason,
    String? infoRequestMessage,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/fundraise/admin/applications/$appId/review',
        data: {
          'action': action,
          'note': note,
          'rejection_reason': rejectionReason,
          'info_request_message': infoRequestMessage,
        },
      );
      state = const AsyncValue.data(null);
      return true;
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return false;
    }
  }

  Future<bool> scheduleSession(String appId, String scheduledAt, int? durationMinutes) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/fundraise/admin/applications/$appId/schedule',
        data: {
          'scheduled_at': scheduledAt,
          'duration_minutes': durationMinutes,
        },
      );
      state = const AsyncValue.data(null);
      return true;
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return false;
    }
  }

  Future<bool> forceGoLive(String sessionId) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/fundraise/sessions/$sessionId/go-live');
      state = const AsyncValue.data(null);
      return true;
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return false;
    }
  }

  Future<bool> forceCloseSession(String sessionId) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/fundraise/sessions/$sessionId/close');
      state = const AsyncValue.data(null);
      return true;
    } catch (err, stack) {
      state = AsyncValue.error(err, stack);
      return false;
    }
  }
}

final fundraiseActionProvider = NotifierProvider<FundraiseActionNotifier, AsyncValue<void>>(() {
  return FundraiseActionNotifier();
});

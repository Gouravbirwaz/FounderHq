import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:dio/dio.dart';
import '../api_client.dart';
import 'market_provider.dart';

final fundingStatsProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/funding/stats');
  return response.data as Map<String, dynamic>;
});

final campaignsListProvider = FutureProvider<List<dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  try {
    final response = await client.dio.get('/api/v1/funding/campaigns');
    return response.data as List<dynamic>;
  } on DioException catch (e) {
    if (e.response?.statusCode == 403) {
      return [];
    }
    rethrow;
  }
});

class CampaignActionNotifier extends Notifier<AsyncValue<void>> {
  @override
  AsyncValue<void> build() {
    return const AsyncValue.data(null);
  }

  Future<bool> runVetting({
    required String companyName,
    required String regNumber,
    required String regCountry,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/vetting',
        data: {
          'company_name': companyName,
          'reg_number': regNumber,
          'reg_country': regCountry,
          'selfie_url': 'verified_biometric_selfie.png',
          'photo_id_url': 'verified_gov_passport.png',
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> checkAccredited({
    required double netWorth,
    required double annualIncome,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/accredited-check',
        data: {
          'net_worth': netWorth,
          'annual_income': annualIncome,
          'proof_file': 'income_proof.pdf',
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> createCampaign({
    required String title,
    required String description,
    required double fundingGoal,
    required double minThresholdPct,
    required double equityOffered,
    required int deadlineDays,
    required List<Map<String, dynamic>> useOfFunds,
    required List<Map<String, dynamic>> tranches,
    required List<Map<String, dynamic>> documents,
    List<Map<String, dynamic>>? shareholders,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final response = await client.dio.post(
        '/api/v1/funding/campaigns',
        data: {
          'title': title,
          'description': description,
          'funding_goal': fundingGoal,
          'min_threshold_percentage': minThresholdPct,
          'equity_offered': equityOffered,
          'deadline_days': deadlineDays,
          'use_of_funds': useOfFunds,
          'tranches': tranches,
          'documents': documents,
          'shareholders': shareholders ?? [],
        },
      );
      final campaignId = response.data['id'];
      
      // Auto-approve campaign for demo ease
      await client.dio.post('/api/v1/funding/campaigns/$campaignId/approve');
      
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> invest({required String campaignId, required double amount}) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/invest',
        data: {'amount': amount},
      );
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      ref.invalidate(userHoldingsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> connectIntegration({required String campaignId, required String provider}) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/connect-integration',
        data: {'provider': provider},
      );
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> addOfflineCommitment({
    required String campaignId,
    required double amount,
    required String description,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final response = await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/offline-commitment',
        data: {'amount': amount, 'description': description},
      );
      final List commitments = response.data['offline_commitments'] ?? [];
      final int newIndex = commitments.length - 1;
      
      // Auto-approve commitment for demo simulation
      await client.dio.post('/api/v1/funding/campaigns/$campaignId/offline-commitment/$newIndex/approve');
      
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> requestMilestoneRelease({
    required String campaignId,
    required int index,
    required String proofDetails,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/milestone/$index/request-release',
        data: {'proof_details': proofDetails},
      );
      // Auto-approve release for simulation ease
      await client.dio.post('/api/v1/funding/campaigns/$campaignId/milestone/$index/approve');
      
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      ref.invalidate(userHoldingsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> simulateExpiry({required String campaignId}) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/funding/campaigns/$campaignId/simulate-expiry');
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      ref.invalidate(userHoldingsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> flagCampaign({required String campaignId, required String reason, required String detail}) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/flag',
        data: {'reason': reason, 'detail': detail},
      );
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }
}

final campaignActionProvider = NotifierProvider<CampaignActionNotifier, AsyncValue<void>>(() {
  return CampaignActionNotifier();
});

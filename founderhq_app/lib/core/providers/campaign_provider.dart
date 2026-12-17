import 'dart:io';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:dio/dio.dart';
import '../api_client.dart';

final fundingStatsProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/funding/stats');
  return Map<String, dynamic>.from(response.data as Map);
});

final campaignsListProvider = FutureProvider<List<dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/funding/campaigns');
  return response.data as List<dynamic>;
});

final campaignDetailProvider = FutureProvider.family<Map<String, dynamic>, String>((ref, campaignId) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/funding/campaigns/$campaignId');
  return Map<String, dynamic>.from(response.data as Map);
});

final dealRoomProvider = FutureProvider.family<Map<String, dynamic>, String>((ref, campaignId) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/funding/campaigns/$campaignId/deal-room');
  return Map<String, dynamic>.from(response.data as Map);
});

final dealRoomAiReportProvider = FutureProvider.family<Map<String, dynamic>, String>((ref, campaignId) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/funding/campaigns/$campaignId/deal-room/ai-report');
  return Map<String, dynamic>.from(response.data as Map);
});

final allocationsProvider = FutureProvider.family<Map<String, dynamic>, String>((ref, campaignId) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/funding/campaigns/$campaignId/allocations');
  return Map<String, dynamic>.from(response.data as Map);
});

class CampaignActionNotifier extends Notifier<AsyncValue<void>> {
  @override
  AsyncValue<void> build() => const AsyncValue.data(null);

  Future<String?> uploadFileToS3(File file, {String contentType = 'application/pdf'}) async {
    final client = ref.read(apiClientProvider);
    final fileName = file.path.split(Platform.pathSeparator).last;
    final presignResp = await client.dio.post(
      '/api/v1/funding/upload-url',
      data: {
        'file_name': fileName,
        'content_type': contentType,
      },
    );
    final data = presignResp.data as Map<String, dynamic>;
    final String uploadUrl = data['url'];
    final Map<String, dynamic> fields = Map<String, dynamic>.from(data['fields']);

    final formData = FormData.fromMap({
      ...fields,
      'file': await MultipartFile.fromFile(file.path, filename: fileName),
    });

    final s3Dio = Dio();
    await s3Dio.post(uploadUrl, data: formData);
    return data['public_url']?.toString();
  }

  Future<bool> runVetting({
    required String companyName,
    required String regNumber,
    required String regCountry,
    required String selfieUrl,
    required String photoIdUrl,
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
          'selfie_url': selfieUrl,
          'photo_id_url': photoIdUrl,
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

  Future<bool> createCampaign({
    String? companyId,
    String? companyName,
    required String title,
    required String description,
    String sector = 'Technology',
    String stage = 'Seed',
    String instrumentType = 'safe',
    double valuation = 50000000.0,
    double minInvestment = 100000.0,
    double maxInvestment = 1000000.0,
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
      await client.dio.post(
        '/api/v1/funding/campaigns',
        data: {
          if (companyId != null) 'company_id': companyId,
          if (companyName != null) 'company_name': companyName,
          'title': title,
          'description': description,
          'sector': sector,
          'stage': stage,
          'instrument_type': instrumentType,
          'valuation': valuation,
          'min_investment': minInvestment,
          'max_investment': maxInvestment,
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
      state = const AsyncValue.data(null);
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> signNda({required String campaignId, required String fullName}) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/deal-room/sign-nda',
        data: {'confirm_full_name': fullName},
      );
      state = const AsyncValue.data(null);
      ref.invalidate(dealRoomProvider(campaignId));
      ref.invalidate(dealRoomAiReportProvider(campaignId));
      ref.invalidate(allocationsProvider(campaignId));
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> reserveAllocation({required String campaignId, required double amount}) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/allocation',
        data: {'amount': amount},
      );
      state = const AsyncValue.data(null);
      ref.invalidate(allocationsProvider(campaignId));
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> cancelAllocation({required String campaignId, required String allocationId}) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.delete('/api/v1/funding/campaigns/$campaignId/allocation/$allocationId');
      state = const AsyncValue.data(null);
      ref.invalidate(allocationsProvider(campaignId));
      ref.invalidate(campaignsListProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> submitWireSettlement({
    required String campaignId,
    required String allocationId,
    required String utrReference,
    required double transferredAmount,
    required String paymentProofUrl,
    String? notes,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/allocation/$allocationId/submit-wire',
        data: {
          'utr_reference': utrReference,
          'transferred_amount': transferredAmount,
          'payment_proof_url': paymentProofUrl,
          if (notes != null && notes.isNotEmpty) 'notes': notes,
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(allocationsProvider(campaignId));
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> askQuestion({required String campaignId, required String question}) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/deal-room/ask',
        data: {'question': question},
      );
      state = const AsyncValue.data(null);
      ref.invalidate(dealRoomProvider(campaignId));
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> answerQuestion({
    required String campaignId,
    required String qId,
    required String answer,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/deal-room/answer/$qId',
        data: {'answer': answer},
      );
      state = const AsyncValue.data(null);
      ref.invalidate(dealRoomProvider(campaignId));
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> shareDocument({
    required String campaignId,
    required String name,
    required String url,
    String category = 'diligence',
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/deal-room/document',
        data: {'name': name, 'url': url, 'category': category},
      );
      state = const AsyncValue.data(null);
      ref.invalidate(dealRoomProvider(campaignId));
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
    String? proofUrl,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/milestone/$index/request-release',
        data: {
          'proof_details': proofDetails,
          if (proofUrl != null && proofUrl.isNotEmpty) 'proof_url': proofUrl,
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(campaignDetailProvider(campaignId));
      ref.invalidate(campaignsListProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> flagCampaign({
    required String campaignId,
    required String reason,
    required String detail,
  }) async {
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

  Future<Map<String, dynamic>?> createAllocationRazorpayOrder({
    required String campaignId,
    required String allocationId,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/allocation/$allocationId/razorpay-order',
      );
      state = const AsyncValue.data(null);
      return Map<String, dynamic>.from(res.data as Map);
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return null;
    }
  }

  Future<bool> verifyAllocationRazorpay({
    required String campaignId,
    required String allocationId,
    required String orderId,
    required String paymentId,
    required String signature,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/allocation/$allocationId/verify-razorpay',
        data: {
          'razorpay_order_id': orderId,
          'razorpay_payment_id': paymentId,
          'razorpay_signature': signature,
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(allocationsProvider(campaignId));
      ref.invalidate(campaignDetailProvider(campaignId));
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<Map<String, dynamic>?> payAllocationWithUPI({
    required String campaignId,
    required String allocationId,
    required String referenceId,
    String? txnId,
    String? appName,
    bool upiVerified = false,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post(
        '/api/v1/funding/campaigns/$campaignId/allocation/$allocationId/pay-upi',
        data: {
          'reference_id': referenceId,
          if (txnId != null && txnId.isNotEmpty) 'txn_id': txnId,
          if (appName != null && appName.isNotEmpty) 'app_name': appName,
          'upi_verified': upiVerified,
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(allocationsProvider(campaignId));
      ref.invalidate(campaignDetailProvider(campaignId));
      ref.invalidate(campaignsListProvider);
      ref.invalidate(fundingStatsProvider);
      return Map<String, dynamic>.from(res.data as Map);
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return null;
    }
  }

  Future<bool> toggleWatch({required String campaignId, required bool watchingNow}) async {
    try {
      final client = ref.read(apiClientProvider);
      if (watchingNow) {
        await client.dio.delete('/api/v1/funding/campaigns/$campaignId/watch');
      } else {
        await client.dio.post('/api/v1/funding/campaigns/$campaignId/watch');
      }
      ref.invalidate(campaignDetailProvider(campaignId));
      ref.invalidate(campaignsListProvider);
      return true;
    } catch (_) {
      return false;
    }
  }
}

final campaignActionProvider = NotifierProvider<CampaignActionNotifier, AsyncValue<void>>(() {
  return CampaignActionNotifier();
});

final myAllocationsProvider = FutureProvider<List<dynamic>>((ref) async {
  try {
    final client = ref.watch(apiClientProvider);
    final response = await client.dio.get('/api/v1/funding/my-allocations');
    return (response.data as List?) ?? [];
  } catch (_) {
    return [];
  }
});

final mySafesProvider = FutureProvider<List<dynamic>>((ref) async {
  try {
    final client = ref.watch(apiClientProvider);
    final response = await client.dio.get('/api/v1/safe');
    return (response.data as List?) ?? [];
  } catch (_) {
    return [];
  }
});

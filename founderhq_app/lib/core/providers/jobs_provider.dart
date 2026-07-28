import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../api_client.dart';

final jobsListProvider = FutureProvider<List<dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/jobs/');
  return response.data as List<dynamic>;
});

class JobsActionNotifier extends Notifier<AsyncValue<void>> {
  @override
  AsyncValue<void> build() {
    return const AsyncValue.data(null);
  }

  Future<bool> createJob({
    required String title,
    required String company,
    required String description,
    required String skills,
    required double equityOffer,
    required double basePay,
    required String location,
    required String roleType,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/jobs/',
        data: {
          'title': title,
          'company': company,
          'description': description,
          'skills': skills.split(',').map((s) => s.trim()).toList(),
          'equity_offer': equityOffer,
          'base_pay': basePay,
          'location': location,
          'role_type': roleType,
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(jobsListProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<void> deleteJob(String jobId) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.delete('/api/v1/jobs/$jobId');
      state = const AsyncValue.data(null);
      ref.invalidate(jobsListProvider);
    } catch (e, st) {
      state = AsyncValue.error(e, st);
    }
  }
}

final jobsActionProvider = NotifierProvider<JobsActionNotifier, AsyncValue<void>>(() {
  return JobsActionNotifier();
});

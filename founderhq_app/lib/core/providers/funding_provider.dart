import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../api_client.dart';

/// Fetches live/cached capital markets telemetry from the real funding stats endpoint.
final fundingOverviewStatsProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/funding/stats');
  return Map<String, dynamic>.from(response.data as Map);
});

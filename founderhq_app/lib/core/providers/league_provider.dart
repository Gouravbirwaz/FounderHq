import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api_client.dart';

String _extractError(Object e, String fallback) {
  if (e is DioException && e.response?.data is Map) {
    final detail = e.response?.data['detail'];
    if (detail != null && detail.toString().trim().isNotEmpty) {
      return detail.toString();
    }
  }
  return fallback;
}

final leagueLeaderboardProvider = FutureProvider<List<dynamic>>((ref) async {
  final client = ref.read(apiClientProvider);
  final res = await client.dio.get('/api/v1/league/leaderboard');
  if (res.data is Map && res.data['entries'] is List) {
    return res.data['entries'] as List<dynamic>;
  }
  if (res.data is List) return res.data as List<dynamic>;
  return const [];
});

final leagueWalletProvider = FutureProvider<Map<String, dynamic>?>((ref) async {
  try {
    final client = ref.read(apiClientProvider);
    final res = await client.dio.get('/api/v1/league/wallet');
    if (res.data is Map) return Map<String, dynamic>.from(res.data as Map);
  } catch (_) {}
  return null;
});

final leagueMyEntriesProvider = FutureProvider<List<dynamic>>((ref) async {
  try {
    final client = ref.read(apiClientProvider);
    final res = await client.dio.get('/api/v1/league/my-entries');
    if (res.data is List) return res.data as List<dynamic>;
  } catch (_) {}
  return const [];
});

final leagueProfileProvider =
    FutureProvider.family<Map<String, dynamic>, String>((ref, key) async {
  final parts = key.split('|');
  final entryId = parts[0];
  final window = parts.length > 1 ? parts[1] : '7D';
  final client = ref.read(apiClientProvider);
  final res = await client.dio.get(
    '/api/v1/league/entries/$entryId/profile',
    queryParameters: {'window': window},
  );
  return Map<String, dynamic>.from(res.data as Map);
});

class LeagueActionNotifier extends Notifier<AsyncValue<void>> {
  @override
  AsyncValue<void> build() => const AsyncValue.data(null);

  String? lastError;

  Future<bool> backStartup({
    required String entryId,
    required int credits,
  }) async {
    state = const AsyncValue.loading();
    lastError = null;
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/league/backings',
        data: {
          'entry_id': entryId,
          'credits': credits,
          'idempotency_key': 'mob-$entryId-${DateTime.now().millisecondsSinceEpoch}',
        },
      );
      ref.invalidate(leagueLeaderboardProvider);
      ref.invalidate(leagueWalletProvider);
      ref.invalidate(leagueProfileProvider);
      state = const AsyncValue.data(null);
      return true;
    } catch (e, st) {
      lastError = _extractError(e, 'Could not allocate support credits.');
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> toggleInterest(String entryId) async {
    lastError = null;
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/league/entries/$entryId/interest');
      ref.invalidate(leagueLeaderboardProvider);
      ref.invalidate(leagueProfileProvider);
      return true;
    } catch (e) {
      lastError = _extractError(e, 'Unable to update interest.');
      return false;
    }
  }

  Future<Map<String, dynamic>?> saveEntry({
    required Map<String, dynamic> company,
    required int supportGoalCredits,
    required String supportSeekSummary,
    required String suretyPledge,
    required List<String> deliverables,
    required bool declarationsAccepted,
    required bool submit,
  }) async {
    state = const AsyncValue.loading();
    lastError = null;
    try {
      final client = ref.read(apiClientProvider);
      final cin = (company['cin_or_ein'] ?? '').toString().trim();
      final res = await client.dio.post(
        '/api/v1/league/entries',
        data: {
          'company_id': company['id'].toString(),
          'company_name': (company['company_name'] ?? '').toString(),
          'sector': (company['sector'] ?? 'Technology').toString(),
          'founder_name': (company['primary_contact_name'] ?? 'Founder').toString(),
          'profile_summary': (company['profile_summary'] ?? supportSeekSummary).toString(),
          'incorporated': cin.isNotEmpty,
          if (cin.isNotEmpty) 'incorporation_number': cin,
          'dpiit_recognized': company['dpiit_recognized'] == true,
          if ((company['dpiit_number'] ?? '').toString().isNotEmpty)
            'dpiit_number': company['dpiit_number'].toString(),
          'support_goal_credits': supportGoalCredits,
          'support_seek_summary': supportSeekSummary,
          'surety_pledge': suretyPledge,
          'surety_deliverables': deliverables
              .where((t) => t.trim().isNotEmpty)
              .map((t) => {'title': t.trim(), 'status': 'pledged'})
              .toList(),
          'declarations_accepted': declarationsAccepted,
          'submit': submit,
        },
      );
      ref.invalidate(leagueMyEntriesProvider);
      ref.invalidate(leagueLeaderboardProvider);
      state = const AsyncValue.data(null);
      return Map<String, dynamic>.from(res.data as Map);
    } catch (e, st) {
      lastError = _extractError(e, 'Could not save Startup Arena entry.');
      state = AsyncValue.error(e, st);
      return null;
    }
  }

  Future<bool> uploadAndAttachVaultDoc({
    required String entryId,
    required String docType,
    required String label,
    required File file,
  }) async {
    state = const AsyncValue.loading();
    lastError = null;
    try {
      final client = ref.read(apiClientProvider);
      final fileName = file.path.split(Platform.pathSeparator).last;
      final form = FormData.fromMap({
        'file': await MultipartFile.fromFile(file.path, filename: fileName),
        'title': 'Arena · $label ($fileName)',
        'category': 'compliance',
        'tags': 'vault-first,league,$docType',
      });
      final vaultRes = await client.dio.post('/api/v1/vault/documents/upload', data: form);
      final vaultDocId = vaultRes.data['id']?.toString();
      if (vaultDocId == null || vaultDocId.isEmpty) {
        throw Exception('Vault upload did not return a document ID');
      }
      await client.dio.post(
        '/api/v1/league/entries/$entryId/attach-vault-document',
        data: {
          'doc_type': docType,
          'vault_doc_id': vaultDocId,
        },
      );
      ref.invalidate(leagueMyEntriesProvider);
      state = const AsyncValue.data(null);
      return true;
    } catch (e, st) {
      lastError = _extractError(e, 'Document attachment failed.');
      state = AsyncValue.error(e, st);
      return false;
    }
  }
}

final leagueActionProvider =
    NotifierProvider<LeagueActionNotifier, AsyncValue<void>>(
  LeagueActionNotifier.new,
);

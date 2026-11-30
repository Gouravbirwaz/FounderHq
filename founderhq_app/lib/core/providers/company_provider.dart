import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../api_client.dart';

final myCompaniesProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/companies/me');
  return Map<String, dynamic>.from(response.data as Map);
});

class CompanyActionNotifier extends Notifier<AsyncValue<void>> {
  @override
  AsyncValue<void> build() => const AsyncValue.data(null);

  Future<Map<String, dynamic>?> saveCompany({
    String? companyId,
    required Map<String, dynamic> payload,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final resp = companyId == null
          ? await client.dio.post('/api/v1/companies', data: payload)
          : await client.dio.put('/api/v1/companies/$companyId', data: payload);
      state = const AsyncValue.data(null);
      ref.invalidate(myCompaniesProvider);
      return Map<String, dynamic>.from(resp.data as Map);
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return null;
    }
  }

  Future<bool> setDefaultCompany(String companyId) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/companies/$companyId/set-default');
      state = const AsyncValue.data(null);
      ref.invalidate(myCompaniesProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }

  Future<bool> uploadAndLinkVaultDocument({
    required String companyId,
    required String docType,
    required String label,
    required File file,
    String category = 'legal',
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final fileName = file.path.split(Platform.pathSeparator).last;
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(file.path, filename: fileName),
        'title': '$label - $fileName',
        'category': category,
        'tags': 'vault-first,$category',
      });
      final uploadResp = await client.dio.post('/api/v1/vault/documents/upload', data: formData);
      final vaultDoc = Map<String, dynamic>.from(uploadResp.data as Map);
      final String vaultDocId = vaultDoc['id'].toString();

      await client.dio.post(
        '/api/v1/companies/$companyId/link-vault-document',
        data: {
          'doc_type': docType,
          'vault_doc_id': vaultDocId,
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(myCompaniesProvider);
      return true;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return false;
    }
  }
}

final companyActionProvider = NotifierProvider<CompanyActionNotifier, AsyncValue<void>>(() {
  return CompanyActionNotifier();
});

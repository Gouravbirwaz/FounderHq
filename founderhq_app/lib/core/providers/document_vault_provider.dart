import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../api_client.dart';

@immutable
class VaultQueryParams {
  final String category;
  final String search;
  final String sortBy;

  const VaultQueryParams({
    this.category = 'all',
    this.search = '',
    this.sortBy = 'date_desc',
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VaultQueryParams &&
          runtimeType == other.runtimeType &&
          category == other.category &&
          search == other.search &&
          sortBy == other.sortBy;

  @override
  int get hashCode => Object.hash(category, search, sortBy);
}

final vaultStatsProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vault/stats');
  return Map<String, dynamic>.from(resp.data as Map);
});

final vaultDocumentsProvider =
    FutureProvider.family<List<Map<String, dynamic>>, VaultQueryParams>((ref, params) async {
  final client = ref.watch(apiClientProvider);
  final query = <String, dynamic>{
    'sort_by': params.sortBy,
  };
  if (params.category != 'all' && params.category.isNotEmpty) {
    query['category'] = params.category;
  }
  if (params.search.trim().isNotEmpty) {
    query['search'] = params.search.trim();
  }
  final resp = await client.dio.get('/api/v1/vault/documents', queryParameters: query);
  final list = resp.data as List? ?? [];
  return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
});

final vaultAuditLogsProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vault/audit-logs', queryParameters: {'limit': 50});
  final list = resp.data as List? ?? [];
  return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
});

final vaultDocDetailProvider =
    FutureProvider.family<Map<String, dynamic>, String>((ref, docId) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vault/documents/$docId');
  return Map<String, dynamic>.from(resp.data as Map);
});

final docSendAnalyticsProvider =
    FutureProvider.family<Map<String, dynamic>, String>((ref, docId) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vault/documents/$docId/docsend');
  return Map<String, dynamic>.from(resp.data as Map);
});

class DocumentVaultActionResult<T> {
  final T? data;
  final String? error;
  const DocumentVaultActionResult({this.data, this.error});
  bool get ok => error == null;
}

class DocumentVaultActionNotifier extends Notifier<AsyncValue<void>> {
  @override
  AsyncValue<void> build() => const AsyncValue.data(null);

  String _extractError(Object e) {
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map && data['detail'] != null) {
        return data['detail'].toString();
      }
      return e.message ?? 'Network request failed';
    }
    return e.toString();
  }

  Future<DocumentVaultActionResult<Map<String, dynamic>>> uploadDocument({
    required File file,
    String? title,
    String category = 'pitch_deck',
    String tags = '',
    String? description,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final fileName = file.path.split(Platform.pathSeparator).last;
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(file.path, filename: fileName),
        if (title != null && title.trim().isNotEmpty) 'title': title.trim(),
        'category': category.toLowerCase(),
        'tags': tags.trim(),
        if (description != null && description.trim().isNotEmpty) 'description': description.trim(),
      });
      final resp = await client.dio.post('/api/v1/vault/documents/upload', data: formData);
      state = const AsyncValue.data(null);
      ref.invalidate(vaultStatsProvider);
      ref.invalidate(vaultDocumentsProvider);
      ref.invalidate(vaultAuditLogsProvider);
      return DocumentVaultActionResult(data: Map<String, dynamic>.from(resp.data as Map));
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return DocumentVaultActionResult(error: _extractError(e));
    }
  }

  Future<DocumentVaultActionResult<Map<String, dynamic>>> createSecretNote({
    required String title,
    required String content,
    String category = 'note',
    List<String> tags = const [],
    String? description,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/vault/notes', data: {
        'title': title.trim(),
        'content': content,
        'category': category.toLowerCase(),
        'tags': tags,
        if (description != null && description.trim().isNotEmpty) 'description': description.trim(),
      });
      state = const AsyncValue.data(null);
      ref.invalidate(vaultStatsProvider);
      ref.invalidate(vaultDocumentsProvider);
      ref.invalidate(vaultAuditLogsProvider);
      return DocumentVaultActionResult(data: Map<String, dynamic>.from(resp.data as Map));
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return DocumentVaultActionResult(error: _extractError(e));
    }
  }

  Future<DocumentVaultActionResult<bool>> deleteDocument(String docId) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.delete('/api/v1/vault/documents/$docId');
      state = const AsyncValue.data(null);
      ref.invalidate(vaultStatsProvider);
      ref.invalidate(vaultDocumentsProvider);
      ref.invalidate(vaultAuditLogsProvider);
      return const DocumentVaultActionResult(data: true);
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return DocumentVaultActionResult(error: _extractError(e));
    }
  }

  Future<DocumentVaultActionResult<Uint8List>> fetchDocumentBytes(
    String docId, {
    bool preview = true,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      final suffix = preview ? 'preview' : 'download';
      final resp = await client.dio.get<List<int>>(
        '/api/v1/vault/documents/$docId/$suffix',
        options: Options(responseType: ResponseType.bytes),
      );
      ref.invalidate(vaultAuditLogsProvider);
      return DocumentVaultActionResult(data: Uint8List.fromList(resp.data ?? const []));
    } catch (e) {
      return DocumentVaultActionResult(error: _extractError(e));
    }
  }

  Future<DocumentVaultActionResult<Map<String, dynamic>>> recordDocSendSession({
    required String docId,
    required String viewerEmail,
    String viewerFirm = 'Angel / Syndicate',
    bool watermarkEnabled = true,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/vault/documents/$docId/docsend/session', data: {
        'viewer_email': viewerEmail.trim(),
        'viewer_firm': viewerFirm.trim().isEmpty ? 'Angel / Syndicate' : viewerFirm.trim(),
        'watermark_enabled': watermarkEnabled,
      });
      ref.invalidate(docSendAnalyticsProvider(docId));
      return DocumentVaultActionResult(data: Map<String, dynamic>.from(resp.data as Map));
    } catch (e) {
      return DocumentVaultActionResult(error: _extractError(e));
    }
  }

  Future<DocumentVaultActionResult<bool>> toggleDocSendAccess({
    required String docId,
    required String sessionId,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/vault/documents/$docId/docsend/sessions/$sessionId/revoke');
      ref.invalidate(docSendAnalyticsProvider(docId));
      return const DocumentVaultActionResult(data: true);
    } catch (e) {
      return DocumentVaultActionResult(error: _extractError(e));
    }
  }
}

final documentVaultActionProvider =
    NotifierProvider<DocumentVaultActionNotifier, AsyncValue<void>>(() {
  return DocumentVaultActionNotifier();
});

import 'dart:convert';
import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../api_client.dart';

@immutable
class VendorSearchParams {
  final String q;
  final String category;
  final String city;
  final bool remoteOnly;
  final double? minPrice;
  final double? maxPrice;
  final int? maxDeliveryDays;
  final double? minRating;
  final String sort;
  final int page;

  const VendorSearchParams({
    this.q = '',
    this.category = '',
    this.city = '',
    this.remoteOnly = false,
    this.minPrice,
    this.maxPrice,
    this.maxDeliveryDays,
    this.minRating,
    this.sort = 'rating',
    this.page = 1,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VendorSearchParams &&
          runtimeType == other.runtimeType &&
          q == other.q &&
          category == other.category &&
          city == other.city &&
          remoteOnly == other.remoteOnly &&
          minPrice == other.minPrice &&
          maxPrice == other.maxPrice &&
          maxDeliveryDays == other.maxDeliveryDays &&
          minRating == other.minRating &&
          sort == other.sort &&
          page == other.page;

  @override
  int get hashCode => Object.hash(
        q,
        category,
        city,
        remoteOnly,
        minPrice,
        maxPrice,
        maxDeliveryDays,
        minRating,
        sort,
        page,
      );
}

class VendorActionResult<T> {
  final T? data;
  final String? error;
  final int? statusCode;

  const VendorActionResult({this.data, this.error, this.statusCode});

  bool get ok => error == null;
  bool get isUpgradeRequired => statusCode == 403;
}

final vendorCategoriesProvider = FutureProvider<List<String>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vendors/categories');
  final map = Map<String, dynamic>.from(resp.data as Map);
  final list = map['categories'] as List? ?? [];
  return list.map((e) => e.toString()).toList();
});

final vendorSearchProvider =
    FutureProvider.family<Map<String, dynamic>, VendorSearchParams>((ref, p) async {
  final client = ref.watch(apiClientProvider);
  final query = <String, dynamic>{
    'sort': p.sort,
    'page': p.page,
    'page_size': 12,
    'remote_only': p.remoteOnly,
  };
  if (p.q.trim().isNotEmpty) query['q'] = p.q.trim();
  if (p.category.trim().isNotEmpty) query['category'] = p.category.trim();
  if (p.city.trim().isNotEmpty) query['city'] = p.city.trim();
  if (p.minPrice != null) query['min_price'] = p.minPrice;
  if (p.maxPrice != null) query['max_price'] = p.maxPrice;
  if (p.maxDeliveryDays != null) query['max_delivery_days'] = p.maxDeliveryDays;
  if (p.minRating != null) query['min_rating'] = p.minRating;

  final resp = await client.dio.get('/api/v1/vendors', queryParameters: query);
  return Map<String, dynamic>.from(resp.data as Map);
});

final vendorProfileDetailProvider =
    FutureProvider.family<Map<String, dynamic>, String>((ref, vendorId) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vendors/$vendorId');
  final map = Map<String, dynamic>.from(resp.data as Map);
  return Map<String, dynamic>.from(map['vendor'] as Map);
});

final vendorShortlistProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vendors/shortlist');
  final map = Map<String, dynamic>.from(resp.data as Map);
  final items = map['shortlist'] as List? ?? [];
  return items.map((e) => Map<String, dynamic>.from(e as Map)).toList();
});

final myVendorProfileProvider = FutureProvider<Map<String, dynamic>?>((ref) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vendors/me');
  final map = Map<String, dynamic>.from(resp.data as Map);
  if (map['vendor'] == null) return null;
  return Map<String, dynamic>.from(map['vendor'] as Map);
});

final myVendorRequestsProvider =
    FutureProvider.family<Map<String, dynamic>, String>((ref, tab) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vendors/me/requests', queryParameters: {'tab': tab});
  return Map<String, dynamic>.from(resp.data as Map);
});

final myVendorReviewsProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vendors/me/reviews');
  return Map<String, dynamic>.from(resp.data as Map);
});

final buyerRequestsProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vendors/requests');
  final map = Map<String, dynamic>.from(resp.data as Map);
  final list = map['requests'] as List? ?? [];
  return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
});

final buyerRequestCompareProvider =
    FutureProvider.family<Map<String, dynamic>, String>((ref, requestId) async {
  final client = ref.watch(apiClientProvider);
  final resp = await client.dio.get('/api/v1/vendors/requests/$requestId/compare');
  return Map<String, dynamic>.from(resp.data as Map);
});

class VendorActionNotifier extends Notifier<AsyncValue<void>> {
  @override
  AsyncValue<void> build() => const AsyncValue.data(null);

  (String, int?) _extractError(Object e) {
    if (e is DioException) {
      final code = e.response?.statusCode;
      final data = e.response?.data;
      if (data is Map && data['detail'] != null) {
        return (data['detail'].toString(), code);
      }
      return (e.message ?? 'Request failed', code);
    }
    return (e.toString(), null);
  }

  Future<VendorActionResult<bool>> toggleShortlist(
    String vendorId, {
    required bool currentlyShortlisted,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      if (currentlyShortlisted) {
        await client.dio.delete('/api/v1/vendors/shortlist/$vendorId');
      } else {
        await client.dio.post('/api/v1/vendors/shortlist/$vendorId');
      }
      ref.invalidate(vendorShortlistProvider);
      ref.invalidate(vendorSearchProvider);
      ref.invalidate(vendorProfileDetailProvider(vendorId));
      return VendorActionResult(data: !currentlyShortlisted);
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> generateAiScope({
    String? title,
    required String requirementDescription,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post(
        '/api/v1/vendors/requests/ai-scope',
        data: {
          if (title != null && title.trim().isNotEmpty) 'title': title.trim(),
          'requirement_description': requirementDescription.trim(),
        },
        options: Options(receiveTimeout: const Duration(seconds: 45)),
      );
      final map = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(map['scope'] as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> createQuoteRequest(
    Map<String, dynamic> payload,
  ) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/vendors/requests', data: payload);
      state = const AsyncValue.data(null);
      ref.invalidate(buyerRequestsProvider);
      ref.invalidate(vendorShortlistProvider);
      final map = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(map['request'] as Map));
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> generateAiCompareSummary(
    String requestId,
  ) async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post(
        '/api/v1/vendors/requests/$requestId/ai-summary',
        options: Options(receiveTimeout: const Duration(seconds: 45)),
      );
      final map = Map<String, dynamic>.from(resp.data as Map);
      ref.invalidate(buyerRequestCompareProvider(requestId));
      return VendorActionResult(data: Map<String, dynamic>.from(map['ai_summary'] as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> toggleQuoteShortlist({
    required String quoteId,
    required String requestId,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/vendors/quotes/$quoteId/shortlist');
      ref.invalidate(buyerRequestCompareProvider(requestId));
      final map = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(map['quote'] as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> acceptQuote({
    required String quoteId,
    required String requestId,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/vendors/quotes/$quoteId/accept');
      ref.invalidate(buyerRequestCompareProvider(requestId));
      ref.invalidate(buyerRequestsProvider);
      ref.invalidate(vendorSearchProvider);
      return VendorActionResult(data: Map<String, dynamic>.from(resp.data as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> submitReview({
    required String quoteId,
    required String requestId,
    required int rating,
    required String reviewText,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post(
        '/api/v1/vendors/quotes/$quoteId/review',
        data: {
          'rating': rating,
          'review_text': reviewText.trim(),
        },
      );
      ref.invalidate(buyerRequestCompareProvider(requestId));
      ref.invalidate(myVendorReviewsProvider);
      ref.invalidate(vendorSearchProvider);
      return VendorActionResult(data: Map<String, dynamic>.from(resp.data as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> saveDraft(
    Map<String, dynamic> payload,
  ) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.put('/api/v1/vendors/me/draft', data: payload);
      state = const AsyncValue.data(null);
      ref.invalidate(myVendorProfileProvider);
      final map = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(map['vendor'] as Map));
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> uploadLogo(File file) async {
    try {
      final client = ref.read(apiClientProvider);
      final fileName = file.path.split(Platform.pathSeparator).last;
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(file.path, filename: fileName),
      });
      final resp = await client.dio.post('/api/v1/vendors/me/logo', data: formData);
      ref.invalidate(myVendorProfileProvider);
      final map = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(map['vendor'] as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> uploadKybDoc({
    required String docType,
    required File file,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      final fileName = file.path.split(Platform.pathSeparator).last;
      final formData = FormData.fromMap({
        'doc_type': docType,
        'file': await MultipartFile.fromFile(file.path, filename: fileName),
      });
      final resp = await client.dio.post('/api/v1/vendors/me/kyb-document', data: formData);
      ref.invalidate(myVendorProfileProvider);
      final map = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(map['vendor'] as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> linkVaultDoc({
    required String docType,
    required String vaultDocId,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/vendors/me/link-vault-document', data: {
        'doc_type': docType,
        'vault_doc_id': vaultDocId,
      });
      ref.invalidate(myVendorProfileProvider);
      final map = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(map['vendor'] as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> uploadPortfolioFile(File file) async {
    try {
      final client = ref.read(apiClientProvider);
      final fileName = file.path.split(Platform.pathSeparator).last;
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(file.path, filename: fileName),
      });
      final resp = await client.dio.post('/api/v1/vendors/me/portfolio-file', data: formData);
      return VendorActionResult(data: Map<String, dynamic>.from(resp.data as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> submitForReview() async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post('/api/v1/vendors/me/submit');
      ref.invalidate(myVendorProfileProvider);
      final map = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(map['vendor'] as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> openIncomingRequestDetail(
    String targetId,
  ) async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.get('/api/v1/vendors/me/requests/$targetId');
      ref.invalidate(myVendorRequestsProvider);
      final map = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(map['request'] as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<bool>> declineIncomingRequest(
    String targetId, {
    String? reason,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post(
        '/api/v1/vendors/me/requests/$targetId/decline',
        data: {'reason': reason?.trim()},
      );
      ref.invalidate(myVendorRequestsProvider);
      return const VendorActionResult(data: true);
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Map<String, dynamic>>> submitQuote({
    required String targetId,
    required List<Map<String, dynamic>> lineItems,
    required double totalPrice,
    String currency = 'INR',
    required bool taxIncluded,
    required List<String> inclusions,
    required List<String> exclusions,
    required int deliveryDays,
    required String paymentTerms,
    required String validUntil,
    String? notes,
    File? pdfFile,
  }) async {
    try {
      final client = ref.read(apiClientProvider);
      final map = <String, dynamic>{
        'line_items': jsonEncode(lineItems),
        'total_price': totalPrice.toString(),
        'currency': currency,
        'tax_included': taxIncluded ? 'true' : 'false',
        'inclusions': jsonEncode(inclusions),
        'exclusions': jsonEncode(exclusions),
        'delivery_days': deliveryDays.toString(),
        'payment_terms': paymentTerms.trim(),
        'valid_until': validUntil.trim(),
        if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
      };
      if (pdfFile != null) {
        final pdfName = pdfFile.path.split(Platform.pathSeparator).last;
        map['pdf_file'] = await MultipartFile.fromFile(pdfFile.path, filename: pdfName);
      }
      final resp = await client.dio.post(
        '/api/v1/vendors/me/requests/$targetId/quote',
        data: FormData.fromMap(map),
      );
      ref.invalidate(myVendorRequestsProvider);
      final respMap = Map<String, dynamic>.from(resp.data as Map);
      return VendorActionResult(data: Map<String, dynamic>.from(respMap['quote'] as Map));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }

  Future<VendorActionResult<Uint8List>> fetchAuthenticatedBytes(String endpoint) async {
    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.get<List<int>>(
        endpoint,
        options: Options(responseType: ResponseType.bytes),
      );
      return VendorActionResult(data: Uint8List.fromList(resp.data ?? const []));
    } catch (e) {
      final (msg, code) = _extractError(e);
      return VendorActionResult(error: msg, statusCode: code);
    }
  }
}

final vendorActionProvider = NotifierProvider<VendorActionNotifier, AsyncValue<void>>(() {
  return VendorActionNotifier();
});

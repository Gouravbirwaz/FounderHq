import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../api_client.dart';
import 'market_provider.dart';

final communityPostsProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final api = ref.read(apiClientProvider);
  final response = await api.dio.get('/api/v1/community/');
  return List<Map<String, dynamic>>.from(response.data);
});

class CommunityNotifier extends Notifier<AsyncValue<void>> { 
  @override
  AsyncValue<void> build() {
    return const AsyncValue.data(null);
  }

  Future<bool> createPost(String content, {String? imagePath, String? videoPath}) async {
    final api = ref.read(apiClientProvider);
    state = const AsyncValue.loading();
    try {
      String? imageKey;
      String? imageName;
      String? videoKey;
      String? videoName;

      if (imagePath != null) {
        final fileName = imagePath.split('/').last;
        String contentType = 'image/jpeg';
        if (fileName.toLowerCase().endsWith('.png')) {
          contentType = 'image/png';
        } else if (fileName.toLowerCase().endsWith('.gif')) {
          contentType = 'image/gif';
        } else if (fileName.toLowerCase().endsWith('.webp')) {
          contentType = 'image/webp';
        }

        // Step 1: Request presigned POST from backend
        final uploadUrlRes = await api.dio.post(
          '/api/v1/community/upload-url',
          data: {
            'file_name': fileName,
            'content_type': contentType,
            'file_type': 'image',
          },
        );

        final String s3Url = uploadUrlRes.data['url'];
        final Map<String, dynamic> s3Fields = Map<String, dynamic>.from(uploadUrlRes.data['fields']);
        imageKey = uploadUrlRes.data['object_key'];
        imageName = fileName;

        // Step 2: Upload file directly to S3 as multipart/form-data
        final s3FormData = FormData();
        s3Fields.forEach((key, value) {
          s3FormData.fields.add(MapEntry(key, value.toString()));
        });
        s3FormData.files.add(MapEntry(
          'file',
          await MultipartFile.fromFile(imagePath, filename: fileName),
        ));

        // Use a clean Dio instance to not leak backend bearer tokens to S3
        final cleanDio = Dio();
        final s3Response = await cleanDio.post(s3Url, data: s3FormData);
        
        if (s3Response.statusCode != 204 && s3Response.statusCode != 200) {
          throw Exception('S3 upload rejected with status: ${s3Response.statusCode}');
        }
      }

      if (videoPath != null) {
        final fileName = videoPath.split('/').last;
        String contentType = 'video/mp4';
        if (fileName.toLowerCase().endsWith('.webm')) {
          contentType = 'video/webm';
        } else if (fileName.toLowerCase().endsWith('.mov')) {
          contentType = 'video/quicktime';
        }

        // Step 1: Request presigned POST from backend
        final uploadUrlRes = await api.dio.post(
          '/api/v1/community/upload-url',
          data: {
            'file_name': fileName,
            'content_type': contentType,
            'file_type': 'file',
          },
        );

        final String s3Url = uploadUrlRes.data['url'];
        final Map<String, dynamic> s3Fields = Map<String, dynamic>.from(uploadUrlRes.data['fields']);
        videoKey = uploadUrlRes.data['object_key'];
        videoName = fileName;

        // Step 2: Upload file directly to S3 as multipart/form-data
        final s3FormData = FormData();
        s3Fields.forEach((key, value) {
          s3FormData.fields.add(MapEntry(key, value.toString()));
        });
        s3FormData.files.add(MapEntry(
          'file',
          await MultipartFile.fromFile(videoPath, filename: fileName),
        ));

        // Use a clean Dio instance to not leak backend bearer tokens to S3
        final cleanDio = Dio();
        final s3Response = await cleanDio.post(s3Url, data: s3FormData);
        
        if (s3Response.statusCode != 204 && s3Response.statusCode != 200) {
          throw Exception('S3 upload rejected with status: ${s3Response.statusCode}');
        }
      }

      // Step 3: Create post with S3 object key reference
      final formData = FormData.fromMap({
        'content': content,
        'tags': '[]',
        if (imageKey != null) 'image_key': imageKey,
        if (imageName != null) 'image_name': imageName,
        if (videoKey != null) 'video_key': videoKey,
        if (videoName != null) 'video_name': videoName,
      });

      await api.dio.post(
        '/api/v1/community/',
        data: formData,
      );
      
      ref.invalidate(communityPostsProvider);
      state = const AsyncValue.data(null);
      return true;
    } catch (e, stack) {
      state = AsyncValue.error(e, stack);
      return false;
    }
  }

  Future<void> likePost(String postId) async {
    final api = ref.read(apiClientProvider);
    try {
      await api.dio.post('/api/v1/community/$postId/like');
      ref.invalidate(communityPostsProvider);
    } catch (e) {
      print('Like failing: $e');
    }
  }

  Future<bool> addComment(String postId, String content) async {
    final api = ref.read(apiClientProvider);
    try {
      await api.dio.post(
        '/api/v1/community/$postId/comments',
        data: {'content': content},
      );
      ref.invalidate(postCommentsProvider(postId));
      ref.invalidate(communityPostsProvider);
      return true;
    } catch (e) {
      print('Add comment failing: $e');
      return false;
    }
  }
}

final postCommentsProvider = FutureProvider.family<List<Map<String, dynamic>>, String>((ref, postId) async {
  final api = ref.read(apiClientProvider);
  final response = await api.dio.get('/api/v1/community/$postId/comments');
  return List<Map<String, dynamic>>.from(response.data);
});

final communityNotifierProvider = NotifierProvider<CommunityNotifier, AsyncValue<void>>(CommunityNotifier.new);

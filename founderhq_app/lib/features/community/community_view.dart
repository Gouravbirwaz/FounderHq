import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'dart:io' as io;
import 'package:image_picker/image_picker.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/community_provider.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/api_client.dart';
import '../../core/huddle_client.dart';
import '../../shared/glass_card.dart';
import 'direct_message_view.dart';

class CommunityView extends ConsumerWidget {
  const CommunityView({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final postsAsync = ref.watch(communityPostsProvider);

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        automaticallyImplyLeading: false,
        leadingWidth: 64,
        leading: const SizedBox.shrink(),
        centerTitle: false,
        title: Text(
          'Community Collective',
          style: GoogleFonts.outfit(
            fontWeight: FontWeight.w800,
            color: AppTheme.textPrimary,
            fontSize: 22,
          ),
        ),
        actions: [
          IconButton(
            icon: Icon(Icons.mail_outline, color: AppTheme.textPrimary),
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => const DirectMessageView()),
              );
            },
          ),
        ],
      ),
      body: GlowingBackground(
        child: RefreshIndicator(
          color: AppTheme.gold,
          onRefresh: () async => ref.invalidate(communityPostsProvider),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [


                // BENTO WIDGET 3: Broadcast Composer Card
                GlassCard(
                  padding: 20,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.campaign_outlined, color: AppTheme.textSecondary, size: 18),
                          const SizedBox(width: 8),
                          Text(
                            'Broadcast Breakthrough',
                            style: GoogleFonts.outfit(
                              fontSize: 15,
                              fontWeight: FontWeight.bold,
                              color: AppTheme.textPrimary,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      GestureDetector(
                        onTap: () => _showCreatePostSheet(context, ref),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
                          decoration: BoxDecoration(
                            color: AppTheme.darkCard,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: AppTheme.darkBorder),
                          ),
                          child: Text(
                            "What's on your mind, founder? Broadcast here...",
                            style: GoogleFonts.inter(
                              fontSize: 13,
                              color: AppTheme.textTertiary,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24),

                // SECTION TITLE: Broadcast Stream
                Text(
                  'BROADCAST STREAM',
                  style: GoogleFonts.inter(
                    fontSize: 10,
                    fontWeight: FontWeight.w900,
                    color: AppTheme.textTertiary,
                    letterSpacing: 1.5,
                  ),
                ),
                const SizedBox(height: 12),

                // BENTO FEED LIST
                postsAsync.when(
                  data: (posts) {
                    if (posts.isEmpty) {
                      return GlassCard(
                        padding: 32,
                        child: Center(
                          child: Text(
                            'No posts yet. Start the conversation!',
                            style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 13),
                          ),
                        ),
                      );
                    }
                    return ListView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemCount: posts.length,
                      itemBuilder: (context, index) {
                        final post = posts[index];
                        return _PostCard(post: post);
                      },
                    );
                  },
                  loading: () => Center(
                    child: Padding(
                      padding: EdgeInsets.symmetric(vertical: 32.0),
                      child: CircularProgressIndicator(color: AppTheme.gold),
                    ),
                  ),
                  error: (err, stack) => Center(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 32.0),
                      child: Text(
                        'Failed to load posts',
                        style: TextStyle(color: Colors.redAccent.withOpacity(0.8)),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      floatingActionButton: FloatingActionButton(
        heroTag: 'community_view_fab',
        backgroundColor: AppTheme.gold,
        foregroundColor: AppTheme.onLime,
        child: const Icon(Icons.add),
        onPressed: () => _showCreatePostSheet(context, ref),
      ),
    );
  }



  void _showCreatePostSheet(BuildContext context, WidgetRef ref) {
    final controller = TextEditingController();
    String? selectedImagePath;
    String? selectedVideoPath;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.darkCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            final notifierState = ref.watch(communityNotifierProvider);
            final isLoading = notifierState is AsyncLoading;

            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(context).viewInsets.bottom,
                left: 16,
                right: 16,
                top: 16,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Broadcast breakthrough',
                        style: TextStyle(color: AppTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.bold),
                      ),
                      if (isLoading)
                        SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(color: AppTheme.textPrimary, strokeWidth: 2),
                        ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: controller,
                    maxLines: 5,
                    enabled: !isLoading,
                    onChanged: (_) => setModalState(() {}),
                    style: TextStyle(color: AppTheme.textPrimary),
                    decoration: InputDecoration(
                      hintText: "What's on your mind, founder?",
                      hintStyle: TextStyle(color: AppTheme.textTertiary),
                      fillColor: AppTheme.darkBg,
                      filled: true,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide.none,
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (selectedImagePath != null) ...[
                    Stack(
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            height: 150,
                            width: double.infinity,
                            decoration: BoxDecoration(
                              border: Border.all(color: AppTheme.darkBorder),
                            ),
                            child: Image.file(
                              io.File(selectedImagePath!),
                              fit: BoxFit.cover,
                            ),
                          ),
                        ),
                        Positioned(
                          top: 8,
                          right: 8,
                          child: GestureDetector(
                            onTap: () {
                              setModalState(() {
                                selectedImagePath = null;
                              });
                            },
                            child: const CircleAvatar(
                              radius: 14,
                              backgroundColor: Colors.black54,
                              child: Icon(Icons.close, color: Colors.white, size: 16),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                  ],
                  if (selectedVideoPath != null) ...[
                    Stack(
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            height: 100,
                            width: double.infinity,
                            decoration: BoxDecoration(
                              color: AppTheme.darkCard,
                              border: Border.all(color: AppTheme.darkBorder),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                const Icon(Icons.play_circle_outline, color: Colors.cyanAccent, size: 32),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Text(
                                    selectedVideoPath!.split('/').last,
                                    style: const TextStyle(color: Colors.white, fontSize: 13),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        Positioned(
                          top: 8,
                          right: 8,
                          child: GestureDetector(
                            onTap: () {
                              setModalState(() {
                                selectedVideoPath = null;
                              });
                            },
                            child: const CircleAvatar(
                              radius: 14,
                              backgroundColor: Colors.black54,
                              child: Icon(Icons.close, color: Colors.white, size: 16),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                  ],
                  Row(
                    children: [
                      IconButton(
                        icon: Icon(
                          Icons.image,
                          color: selectedImagePath != null ? Colors.cyanAccent : AppTheme.textSecondary,
                        ),
                        onPressed: isLoading
                            ? null
                            : () async {
                                final picker = ImagePicker();
                                final image = await picker.pickImage(source: ImageSource.gallery);
                                if (image != null) {
                                  setModalState(() {
                                    selectedImagePath = image.path;
                                    selectedVideoPath = null;
                                  });
                                }
                              },
                      ),
                      IconButton(
                        icon: Icon(
                          Icons.videocam,
                          color: selectedVideoPath != null ? Colors.cyanAccent : AppTheme.textSecondary,
                        ),
                        onPressed: isLoading
                            ? null
                            : () async {
                                final picker = ImagePicker();
                                final video = await picker.pickVideo(source: ImageSource.gallery);
                                if (video != null) {
                                  setModalState(() {
                                    selectedVideoPath = video.path;
                                    selectedImagePath = null;
                                  });
                                }
                              },
                      ),
                      const Spacer(),
                      ElevatedButton(
                        onPressed: isLoading || (controller.text.trim().isEmpty && selectedImagePath == null && selectedVideoPath == null)
                            ? null
                            : () async {
                                final success = await ref
                                    .read(communityNotifierProvider.notifier)
                                    .createPost(
                                      controller.text.trim(),
                                      imagePath: selectedImagePath,
                                      videoPath: selectedVideoPath,
                                    );
                                if (success && context.mounted) {
                                  Navigator.pop(context);
                                }
                              },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.gold,
                          foregroundColor: AppTheme.onLime,
                          disabledBackgroundColor: AppTheme.textTertiary,
                          disabledForegroundColor: AppTheme.textTertiary,
                          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(20),
                          ),
                        ),
                        child: Text(isLoading ? 'Uploading...' : 'Broadcast'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                ],
              ),
            );
          },
        );
      },
    );
  }
}

class _PostCard extends ConsumerWidget {
  final Map<String, dynamic> post;
  const _PostCard({required this.post});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final hasLiked = post['has_liked'] ?? false;
    final likesCount = post['likes_count'] ?? 0;
    final authorName = post['author_name'] ?? 'Anonymous';
    final content = post['content'] ?? '';
    final role = post['author_role'] ?? 'Founder';

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      child: GlassCard(
        padding: 20,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                CircleAvatar(
                  radius: 18,
                  backgroundColor: AppTheme.darkSurface,
                  child: Text(
                    authorName[0],
                    style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        authorName,
                        style: GoogleFonts.inter(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 14,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: AppTheme.darkSurface,
                          borderRadius: BorderRadius.circular(4),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Text(
                          role.toUpperCase(),
                          style: GoogleFonts.inter(
                            color: AppTheme.textPrimary,
                            fontSize: 8,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 0.5,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                Text(
                  'Just now',
                  style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 11),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Text(
              content,
              style: GoogleFonts.inter(
                color: AppTheme.textPrimary,
                fontSize: 14,
                height: 1.4,
              ),
            ),
            
            // Image rendering support
            if (post['has_image'] == true && post['image_url'] != null) ...[
              const SizedBox(height: 14),
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  decoration: BoxDecoration(
                    border: Border.all(color: AppTheme.darkBorder),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Image.network(
                    post['image_url'].toString().startsWith('http') 
                        ? post['image_url'].toString() 
                        : '${ref.read(apiClientProvider).dio.options.baseUrl}${post['image_url']}',
                    fit: BoxFit.cover,
                    errorBuilder: (context, error, stackTrace) {
                      return Container(
                        height: 120,
                        color: AppTheme.darkCard,
                        child: Center(
                          child: Icon(Icons.broken_image_outlined, color: AppTheme.textTertiary),
                        ),
                      );
                    },
                  ),
                ),
              ),
            ],

            // Video rendering support
            if (post['has_video'] == true && post['video_url'] != null) ...[
              const SizedBox(height: 14),
              GestureDetector(
                onTap: () async {
                  final String url = post['video_url'].toString().startsWith('http') 
                      ? post['video_url'].toString() 
                      : '${ref.read(apiClientProvider).dio.options.baseUrl}${post['video_url']}';
                  final Uri uri = Uri.parse(url);
                  try {
                    await launchUrl(uri, mode: LaunchMode.externalApplication);
                  } catch (e) {
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text('Could not open video: $e')),
                      );
                    }
                  }
                },
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppTheme.darkCard,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: AppTheme.darkBorder),
                  ),
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.cyanAccent.withOpacity(0.1),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Icon(Icons.play_circle_outline, color: Colors.cyanAccent, size: 20),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              post['video_name'] ?? post['video_url'].toString().split('/').last,
                              style: GoogleFonts.inter(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                                fontSize: 12,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            const SizedBox(height: 2),
                            Text(
                              'Tap to play video stream',
                              style: GoogleFonts.inter(
                                color: AppTheme.textSecondary,
                                fontSize: 9,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      CircleAvatar(
                        radius: 16,
                        backgroundColor: AppTheme.darkSurface,
                        child: Icon(Icons.open_in_new, color: AppTheme.textPrimary, size: 16),
                      ),
                    ],
                  ),
                ),
              ),
            ],

            // File attachment rendering support
            if (post['has_file'] == true && post['file_url'] != null) ...[
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppTheme.darkSurface,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(Icons.insert_drive_file_outlined, color: AppTheme.textPrimary, size: 20),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            post['file_name'] ?? 'Attachment',
                            style: GoogleFonts.inter(
                              color: Colors.white,
                              fontWeight: FontWeight.bold,
                              fontSize: 12,
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Verified document source',
                            style: GoogleFonts.inter(
                              color: AppTheme.textSecondary,
                              fontSize: 9,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    CircleAvatar(
                      radius: 16,
                      backgroundColor: AppTheme.darkSurface,
                      child: Icon(Icons.download, color: AppTheme.textPrimary, size: 16),
                    ),
                  ],
                ),
              ),
            ],

            const SizedBox(height: 16),
            Row(
              children: [
                GestureDetector(
                  onTap: () => ref
                      .read(communityNotifierProvider.notifier)
                      .likePost(post['id'].toString()),
                  child: Row(
                    children: [
                      Icon(
                        hasLiked ? Icons.favorite : Icons.favorite_border,
                        color: hasLiked ? Colors.redAccent : AppTheme.textTertiary,
                        size: 20,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        likesCount.toString(),
                        style: GoogleFonts.inter(
                          color: AppTheme.textSecondary,
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 24),
                GestureDetector(
                  onTap: () => _showCommentsSheet(context, ref, post),
                  child: Row(
                    children: [
                      Icon(Icons.chat_bubble_outline, color: AppTheme.textTertiary, size: 20),
                      const SizedBox(width: 6),
                      Text(
                        post['comments_count']?.toString() ?? '0',
                        style: GoogleFonts.inter(
                          color: AppTheme.textSecondary,
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                ),
                const Spacer(),
                IconButton(
                  icon: Icon(Icons.mail_outline, color: AppTheme.textTertiary, size: 20),
                  onPressed: () async {
                    try {
                      final client = ref.read(huddleClientProvider);
                      final res = await client.dio.post('/messages/conversations', data: {
                        'participantId': post['author_id'].toString(),
                      });
                      final conv = res.data;
                      if (context.mounted) {
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => ChatView(
                              receiverName: authorName,
                              receiverId: post['author_id'].toString(),
                              conversationId: conv['_id'],
                            ),
                          ),
                        );
                      }
                    } catch (e) {
                      // Handle error
                    }
                  },
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  void _showCommentsSheet(BuildContext context, WidgetRef ref, Map<String, dynamic> post) {
    final commentController = TextEditingController();
    final postId = post['id'].toString();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.darkCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            final commentsAsync = ref.watch(postCommentsProvider(postId));

            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(context).viewInsets.bottom,
                left: 16,
                right: 16,
                top: 16,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Discussion (${post['comments_count'] ?? 0})',
                        style: GoogleFonts.outfit(
                          color: AppTheme.textPrimary,
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      IconButton(
                        icon: Icon(Icons.close, color: AppTheme.textSecondary),
                        onPressed: () => Navigator.pop(context),
                      ),
                    ],
                  ),
                  Divider(color: AppTheme.darkBorder),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxHeight: MediaQuery.of(context).size.height * 0.4,
                    ),
                    child: commentsAsync.when(
                      data: (comments) {
                        if (comments.isEmpty) {
                          return Center(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 32.0),
                              child: Text(
                                'No comments yet. Start the discussion!',
                                style: GoogleFonts.inter(
                                  color: AppTheme.textSecondary,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                          );
                        }
                        return ListView.builder(
                          shrinkWrap: true,
                          itemCount: comments.length,
                          itemBuilder: (context, index) {
                            final comment = comments[index];
                            final author = comment['author_name'] ?? 'Anonymous';
                            final content = comment['content'] ?? '';
                            final role = comment['author_role'] ?? 'Founder';
                            return Padding(
                              padding: const EdgeInsets.symmetric(vertical: 8.0),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  CircleAvatar(
                                    radius: 14,
                                    backgroundColor: AppTheme.darkSurface,
                                    child: Text(
                                      author[0].toUpperCase(),
                                      style: TextStyle(color: AppTheme.textPrimary, fontSize: 10, fontWeight: FontWeight.bold),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Text(
                                              author,
                                              style: GoogleFonts.inter(
                                                color: AppTheme.textPrimary,
                                                fontWeight: FontWeight.bold,
                                                fontSize: 12,
                                              ),
                                            ),
                                            const SizedBox(width: 6),
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                                              decoration: BoxDecoration(
                                                color: AppTheme.darkSurface,
                                                borderRadius: BorderRadius.circular(4),
                                              ),
                                              child: Text(
                                                role.toUpperCase(),
                                                style: GoogleFonts.inter(
                                                  color: AppTheme.textSecondary,
                                                  fontSize: 6,
                                                  fontWeight: FontWeight.w900,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          content,
                                          style: GoogleFonts.inter(
                                            color: AppTheme.textPrimary,
                                            fontSize: 12,
                                            height: 1.3,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            );
                          },
                        );
                      },
                      loading: () => Center(
                        child: Padding(
                          padding: EdgeInsets.symmetric(vertical: 24.0),
                          child: CircularProgressIndicator(color: AppTheme.gold),
                        ),
                      ),
                      error: (err, stack) => Center(
                        child: Text(
                          'Failed to load comments',
                          style: TextStyle(color: Colors.redAccent.withOpacity(0.8), fontSize: 12),
                        ),
                      ),
                    ),
                  ),
                  Divider(color: AppTheme.darkBorder),
                  Padding(
                    padding: const EdgeInsets.only(top: 8.0, bottom: 16.0),
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: commentController,
                            style: TextStyle(color: AppTheme.textPrimary, fontSize: 13),
                            decoration: InputDecoration(
                              hintText: 'Add a comment...',
                              hintStyle: TextStyle(color: AppTheme.textTertiary, fontSize: 13),
                              fillColor: AppTheme.darkBg,
                              filled: true,
                              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(20),
                                borderSide: BorderSide.none,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        CircleAvatar(
                          radius: 18,
                          backgroundColor: AppTheme.gold,
                          child: IconButton(
                            icon: const Icon(Icons.send, color: Colors.white, size: 16),
                            onPressed: () async {
                              final text = commentController.text.trim();
                              if (text.isEmpty) return;
                              commentController.clear();
                              final success = await ref
                                  .read(communityNotifierProvider.notifier)
                                  .addComment(postId, text);
                              if (success) {
                                ref.invalidate(communityPostsProvider);
                              }
                            },
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }
}

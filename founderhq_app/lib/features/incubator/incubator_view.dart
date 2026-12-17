import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';
import '../../core/api_client.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/poc_provider.dart';
import '../../core/theme/app_theme.dart';
import 'poc_webview_view.dart';

class IncubatorView extends ConsumerStatefulWidget {
  const IncubatorView({Key? key}) : super(key: key);

  @override
  ConsumerState<IncubatorView> createState() => _IncubatorViewState();
}

class _IncubatorViewState extends ConsumerState<IncubatorView> {
  final Set<String> _likedOverrides = {};
  final Set<String> _unlikedOverrides = {};
  late final PageController _pageController;
  int _currentPage = 0;

  // Create Reel / POC modal state
  final _formKey = GlobalKey<FormState>();
  String _newTitle = '';
  String _newDesc = '';
  String _newStage = 'idea';
  String _newSeeking = 'investment';
  String _newTags = '';
  String _newDemo = '';
  String _newGithub = '';
  String? _selectedDemoPath;

  @override
  void initState() {
    super.initState();
    _pageController = PageController();
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  bool _isLiked(Map<String, dynamic> poc, String currentUserId) {
    final id = (poc['id'] ?? '').toString();
    if (_likedOverrides.contains(id)) return true;
    if (_unlikedOverrides.contains(id)) return false;
    final upvotedBy = (poc['upvoted_by'] as List<dynamic>?) ?? [];
    return currentUserId.isNotEmpty && upvotedBy.map((e) => e.toString()).contains(currentUserId);
  }

  int _likeCount(Map<String, dynamic> poc, String currentUserId) {
    final base = (poc['upvotes'] as num?)?.toInt() ?? 0;
    final id = (poc['id'] ?? '').toString();
    final upvotedBy = (poc['upvoted_by'] as List<dynamic>?) ?? [];
    final initiallyLiked = currentUserId.isNotEmpty && upvotedBy.map((e) => e.toString()).contains(currentUserId);
    final nowLiked = _isLiked(poc, currentUserId);
    if (nowLiked == initiallyLiked) return base;
    return nowLiked ? base + 1 : (base - 1).clamp(0, 999999);
  }

  Future<void> _toggleLike(Map<String, dynamic> poc, String currentUserId, {bool onlyIfNotLiked = false}) async {
    final id = (poc['id'] ?? '').toString();
    if (id.isEmpty) return;
    final currentlyLiked = _isLiked(poc, currentUserId);
    if (onlyIfNotLiked && currentlyLiked) return;

    setState(() {
      if (currentlyLiked) {
        _likedOverrides.remove(id);
        _unlikedOverrides.add(id);
      } else {
        _unlikedOverrides.remove(id);
        _likedOverrides.add(id);
      }
    });

    try {
      await ref.read(pocActionProvider.notifier).upvotePoc(id);
      ref.invalidate(pocListProvider);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Unable to update like: $e')),
        );
      }
    }
  }

  void _showDealMemoSheet(Map<String, dynamic> poc) {
    final pocId = (poc['id'] ?? '').toString();
    final title = (poc['title'] ?? 'Venture Reel').toString();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.darkCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => FutureBuilder(
        future: ref.read(apiClientProvider).dio.get('/api/v1/pocs/$pocId/deal-memo'),
        builder: (context, snapshot) {
          final isLoading = snapshot.connectionState == ConnectionState.waiting;
          final memo = snapshot.hasData && snapshot.data?.data is Map
              ? Map<String, dynamic>.from(snapshot.data!.data as Map)
              : null;

          return DraggableScrollableSheet(
            initialChildSize: 0.65,
            minChildSize: 0.45,
            maxChildSize: 0.9,
            expand: false,
            builder: (_, scrollCtrl) => ListView(
              controller: scrollCtrl,
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
              children: [
                Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: AppTheme.darkBorder,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'DEAL MEMO',
                  style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 10, letterSpacing: 1.5, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 4),
                Text(title, style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 20, fontWeight: FontWeight.w800)),
                const SizedBox(height: 14),
                if (isLoading)
                  Padding(
                    padding: EdgeInsets.symmetric(vertical: 32),
                    child: Center(child: CircularProgressIndicator(color: AppTheme.textPrimary, strokeWidth: 2)),
                  )
                else if (memo == null)
                  Text(
                    (poc['description'] ?? 'No memo available.').toString(),
                    style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 13.5, height: 1.5),
                  )
                else ...[
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          color: AppTheme.darkSurface,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Text(
                          'SCORE ${memo['composite_score'] ?? 0}/100',
                          style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 12, fontWeight: FontWeight.bold),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          (memo['tier'] ?? '').toString(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: GoogleFonts.inter(color: AppTheme.emerald, fontSize: 12, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Text(
                    (memo['executive_thesis'] ?? '').toString(),
                    style: GoogleFonts.inter(color: Colors.white, fontSize: 13.5, height: 1.55),
                  ),
                  const SizedBox(height: 16),
                  if (memo['scorecard'] is Map)
                    ...(memo['scorecard'] as Map).entries.map((e) {
                      final m = e.value as Map;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppTheme.darkSurface,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    e.key.toString().replaceAll('_', ' ').toUpperCase(),
                                    style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 9.5, fontWeight: FontWeight.bold),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    (m['benchmark'] ?? '').toString(),
                                    style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
                                  ),
                                ],
                              ),
                            ),
                            Text(
                              '${m['score'] ?? '-'}',
                              style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 15, fontWeight: FontWeight.bold),
                            ),
                          ],
                        ),
                      );
                    }),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  void _showMoreOptionsSheet(Map<String, dynamic> poc, String currentUserId) {
    final demoUrl = (poc['demo_url'] ?? '').toString();
    final githubUrl = (poc['github_url'] ?? '').toString();
    final isOwner = currentUserId.isNotEmpty && poc['author_id']?.toString() == currentUserId;
    final pocId = (poc['id'] ?? '').toString();

    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.darkCard,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 36,
                height: 4,
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(color: AppTheme.darkBorder, borderRadius: BorderRadius.circular(2)),
              ),
              if (demoUrl.isNotEmpty)
                ListTile(
                  leading: Icon(Icons.play_circle_outline, color: AppTheme.textPrimary),
                  title: Text('Open Fullscreen Demo', style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 14)),
                  onTap: () {
                    Navigator.pop(ctx);
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => PocWebViewView(url: demoUrl, title: (poc['title'] ?? 'Demo').toString()),
                      ),
                    );
                  },
                ),
              if (githubUrl.isNotEmpty)
                ListTile(
                  leading: Icon(Icons.code, color: AppTheme.textPrimary),
                  title: Text('Open Repository', style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 14)),
                  onTap: () async {
                    Navigator.pop(ctx);
                    final uri = Uri.tryParse(githubUrl);
                    if (uri != null) await launchUrl(uri, mode: LaunchMode.externalApplication);
                  },
                ),
              ListTile(
                leading: Icon(Icons.description_outlined, color: AppTheme.textPrimary),
                title: Text('View Deal Memo', style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 14)),
                onTap: () {
                  Navigator.pop(ctx);
                  _showDealMemoSheet(poc);
                },
              ),
              if (isOwner)
                ListTile(
                  leading: const Icon(Icons.delete_outline, color: AppTheme.roseRed),
                  title: Text('Delete Reel', style: GoogleFonts.inter(color: AppTheme.roseRed, fontSize: 14)),
                  onTap: () async {
                    Navigator.pop(ctx);
                    try {
                      await ref.read(apiClientProvider).dio.delete('/api/v1/pocs/$pocId');
                      ref.invalidate(pocListProvider);
                    } catch (_) {}
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  void _showLaunchPocDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setStateDialog) {
            return AlertDialog(
              backgroundColor: AppTheme.darkCard,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(18),
                side: BorderSide(color: AppTheme.darkBorder),
              ),
              title: Row(
                children: [
                  Icon(Icons.video_call_outlined, color: AppTheme.textPrimary),
                  SizedBox(width: 8),
                  Text('Post Product Reel', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 17)),
                ],
              ),
              content: SingleChildScrollView(
                child: Form(
                  key: _formKey,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TextFormField(
                        style: TextStyle(color: AppTheme.textPrimary),
                        decoration: InputDecoration(
                          labelText: 'Title',
                          labelStyle: TextStyle(color: AppTheme.textSecondary),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
                        ),
                        validator: (val) => (val == null || val.trim().isEmpty) ? 'Title is required' : null,
                        onChanged: (val) => _newTitle = val,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        style: TextStyle(color: AppTheme.textPrimary),
                        decoration: InputDecoration(
                          labelText: 'Caption / Pitch',
                          labelStyle: TextStyle(color: AppTheme.textSecondary),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
                        ),
                        maxLines: 3,
                        validator: (val) => (val == null || val.trim().isEmpty) ? 'Caption is required' : null,
                        onChanged: (val) => _newDesc = val,
                      ),
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        value: _newStage,
                        dropdownColor: AppTheme.darkCard,
                        style: TextStyle(color: AppTheme.textPrimary),
                        decoration: InputDecoration(
                          labelText: 'Stage',
                          labelStyle: TextStyle(color: AppTheme.textSecondary),
                        ),
                        items: [
                          DropdownMenuItem(value: 'idea', child: Text('Idea Draft', style: TextStyle(color: AppTheme.textPrimary))),
                          DropdownMenuItem(value: 'prototype', child: Text('Working Prototype', style: TextStyle(color: AppTheme.textPrimary))),
                          DropdownMenuItem(value: 'mvp', child: Text('Live MVP', style: TextStyle(color: AppTheme.textPrimary))),
                          DropdownMenuItem(value: 'funded', child: Text('Seed Funded', style: TextStyle(color: AppTheme.textPrimary))),
                        ],
                        onChanged: (val) => setStateDialog(() => _newStage = val ?? 'idea'),
                      ),
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        value: _newSeeking,
                        dropdownColor: AppTheme.darkCard,
                        style: TextStyle(color: AppTheme.textPrimary),
                        decoration: InputDecoration(
                          labelText: 'Seeking',
                          labelStyle: TextStyle(color: AppTheme.textSecondary),
                        ),
                        items: [
                          DropdownMenuItem(value: 'investment', child: Text('Investment Pool', style: TextStyle(color: AppTheme.textPrimary))),
                          DropdownMenuItem(value: 'co-founder', child: Text('Technical Co-founder', style: TextStyle(color: AppTheme.textPrimary))),
                          DropdownMenuItem(value: 'mentorship', child: Text('Mentorship', style: TextStyle(color: AppTheme.textPrimary))),
                          DropdownMenuItem(value: 'partnerships', child: Text('B2B Partnerships', style: TextStyle(color: AppTheme.textPrimary))),
                        ],
                        onChanged: (val) => setStateDialog(() => _newSeeking = val ?? 'investment'),
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        style: TextStyle(color: AppTheme.textPrimary),
                        decoration: InputDecoration(
                          labelText: 'Tags (comma separated)',
                          hintText: 'AI, FinTech, B2B',
                          labelStyle: TextStyle(color: AppTheme.textSecondary),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
                        ),
                        onChanged: (val) => _newTags = val,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        style: TextStyle(color: AppTheme.textPrimary),
                        decoration: InputDecoration(
                          labelText: 'Demo / Video URL (Optional)',
                          labelStyle: TextStyle(color: AppTheme.textSecondary),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
                        ),
                        onChanged: (val) => _newDemo = val,
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              _selectedDemoPath == null
                                  ? 'Attach video or image'
                                  : _selectedDemoPath!.split('/').last,
                              style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          IconButton(
                            icon: Icon(Icons.image_outlined, color: AppTheme.textPrimary),
                            onPressed: () async {
                              final picker = ImagePicker();
                              final image = await picker.pickImage(source: ImageSource.gallery);
                              if (image != null) {
                                setStateDialog(() => _selectedDemoPath = image.path);
                              }
                            },
                          ),
                          IconButton(
                            icon: Icon(Icons.videocam_outlined, color: AppTheme.textPrimary),
                            onPressed: () async {
                              final picker = ImagePicker();
                              final video = await picker.pickVideo(source: ImageSource.gallery);
                              if (video != null) {
                                setStateDialog(() => _selectedDemoPath = video.path);
                              }
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      TextFormField(
                        style: TextStyle(color: AppTheme.textPrimary),
                        decoration: InputDecoration(
                          labelText: 'GitHub Repo URL (Optional)',
                          labelStyle: TextStyle(color: AppTheme.textSecondary),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
                        ),
                        onChanged: (val) => _newGithub = val,
                      ),
                    ],
                  ),
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () {
                    _selectedDemoPath = null;
                    Navigator.pop(context);
                  },
                  child: Text('Cancel', style: TextStyle(color: AppTheme.textSecondary)),
                ),
                ElevatedButton(
                  onPressed: () async {
                    if (_formKey.currentState?.validate() == true) {
                      final client = ref.read(apiClientProvider);
                      final tagList = _newTags.split(',').map((t) => t.trim()).where((t) => t.isNotEmpty).toList();

                      try {
                        String? uploadedUrl;
                        if (_selectedDemoPath != null) {
                          final fileName = _selectedDemoPath!.split('/').last;
                          String contentType = 'image/jpeg';
                          String fileType = 'image';
                          final lower = fileName.toLowerCase();
                          if (lower.endsWith('.png')) {
                            contentType = 'image/png';
                          } else if (lower.endsWith('.gif')) {
                            contentType = 'image/gif';
                          } else if (lower.endsWith('.webp')) {
                            contentType = 'image/webp';
                          } else if (lower.endsWith('.mp4')) {
                            contentType = 'video/mp4';
                            fileType = 'file';
                          } else if (lower.endsWith('.webm')) {
                            contentType = 'video/webm';
                            fileType = 'file';
                          } else if (lower.endsWith('.mov')) {
                            contentType = 'video/quicktime';
                            fileType = 'file';
                          }

                          final uploadUrlRes = await client.dio.post(
                            '/api/v1/community/upload-url',
                            data: {'file_name': fileName, 'content_type': contentType, 'file_type': fileType},
                          );
                          final String s3Url = uploadUrlRes.data['url'];
                          final Map<String, dynamic> s3Fields = Map<String, dynamic>.from(uploadUrlRes.data['fields']);
                          final String publicUrl = uploadUrlRes.data['public_url'];

                          final s3FormData = FormData();
                          s3Fields.forEach((key, value) => s3FormData.fields.add(MapEntry(key, value.toString())));
                          s3FormData.files.add(MapEntry('file', await MultipartFile.fromFile(_selectedDemoPath!, filename: fileName)));

                          final s3Response = await Dio().post(s3Url, data: s3FormData);
                          if (s3Response.statusCode != 204 && s3Response.statusCode != 200) {
                            throw Exception('Upload failed (${s3Response.statusCode})');
                          }
                          uploadedUrl = publicUrl;
                        }

                        await client.dio.post(
                          '/api/v1/pocs/',
                          data: {
                            'title': _newTitle,
                            'description': _newDesc,
                            'tags': tagList,
                            'stage': _newStage,
                            'seeking': _newSeeking,
                            'demo_url': uploadedUrl ?? (_newDemo.isNotEmpty ? _newDemo : null),
                            if (_newGithub.isNotEmpty) 'github_url': _newGithub,
                          },
                        );
                        ref.invalidate(pocListProvider);
                        _selectedDemoPath = null;
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(backgroundColor: AppTheme.gold, content: Text('Reel published!', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold))),
                          );
                          Navigator.pop(context);
                        }
                      } catch (e) {
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Publish failed: $e')));
                        }
                      }
                    }
                  },
                  style: ElevatedButton.styleFrom(backgroundColor: AppTheme.gold, foregroundColor: AppTheme.onLime),
                  child: const Text('Share', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ],
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final pocsAsync = ref.watch(pocListProvider);
    final user = ref.watch(authProvider).user;
    final currentUserId = (user?['id'] ?? user?['_id'] ?? '').toString();
    final isMobile = MediaQuery.of(context).size.width < 800;

    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        fit: StackFit.expand,
        children: [
          pocsAsync.when(
            loading: () => const Center(child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2)),
            error: (err, _) => Center(child: Text('Error: $err', style: const TextStyle(color: AppTheme.roseRed))),
            data: (pocs) {
              if (pocs.isEmpty) {
                return RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(pocListProvider);
                    await ref.read(pocListProvider.future).catchError((_) => <dynamic>[]);
                  },
                  color: Colors.white,
                  backgroundColor: AppTheme.darkCard,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: [
                      SizedBox(
                        height: MediaQuery.of(context).size.height * 0.8,
                        child: Center(
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.video_collection_outlined, color: Colors.white38, size: 42),
                              const SizedBox(height: 12),
                              Text('No reels published yet', style: GoogleFonts.outfit(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                );
              }

              return RefreshIndicator(
                onRefresh: () async {
                  ref.invalidate(pocListProvider);
                  await ref.read(pocListProvider.future).catchError((_) => <dynamic>[]);
                },
                color: Colors.white,
                backgroundColor: AppTheme.darkCard,
                child: PageView.builder(
                  controller: _pageController,
                  physics: const AlwaysScrollableScrollPhysics(),
                  scrollDirection: Axis.vertical,
                  itemCount: pocs.length,
                  onPageChanged: (page) => setState(() => _currentPage = page),
                  itemBuilder: (context, index) {
                    final poc = Map<String, dynamic>.from(pocs[index] as Map);
                    final isLiked = _isLiked(poc, currentUserId);
                    final likes = _likeCount(poc, currentUserId);

                    return _InstaReelSlide(
                      key: ValueKey('reel_${poc['id']}_$index'),
                      poc: poc,
                      isActive: _currentPage == index,
                      isLiked: isLiked,
                      likeCount: likes,
                      onDoubleTapLike: () => _toggleLike(poc, currentUserId, onlyIfNotLiked: true),
                      onLikeTap: () => _toggleLike(poc, currentUserId),
                      onMemoTap: () => _showDealMemoSheet(poc),
                      onShareTap: () {
                        final url = (poc['demo_url'] ?? 'https://founderhq.app/reels/${poc['id']}').toString();
                        Clipboard.setData(ClipboardData(text: url));
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Reel link copied to clipboard')),
                        );
                      },
                      onMoreTap: () => _showMoreOptionsSheet(poc, currentUserId),
                    );
                  },
                ),
              );
            },
          ),

          // Instagram-style Top Bar Overlay ("Reels" + Create Camera button)
          Positioned(
            top: MediaQuery.of(context).padding.top + 8,
            left: isMobile ? 64 : 20,
            right: 16,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Reels',
                  style: GoogleFonts.outfit(
                    color: Colors.white,
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    shadows: const [Shadow(color: Colors.black54, blurRadius: 8)],
                  ),
                ),
                IconButton(
                  onPressed: () => _showLaunchPocDialog(context),
                  icon: const Icon(Icons.photo_camera_outlined, color: Colors.white, size: 25),
                  tooltip: 'Create Reel',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _InstaReelSlide extends StatefulWidget {
  final Map<String, dynamic> poc;
  final bool isActive;
  final bool isLiked;
  final int likeCount;
  final VoidCallback onDoubleTapLike;
  final VoidCallback onLikeTap;
  final VoidCallback onMemoTap;
  final VoidCallback onShareTap;
  final VoidCallback onMoreTap;

  const _InstaReelSlide({
    Key? key,
    required this.poc,
    required this.isActive,
    required this.isLiked,
    required this.likeCount,
    required this.onDoubleTapLike,
    required this.onLikeTap,
    required this.onMemoTap,
    required this.onShareTap,
    required this.onMoreTap,
  }) : super(key: key);

  @override
  State<_InstaReelSlide> createState() => _InstaReelSlideState();
}

class _InstaReelSlideState extends State<_InstaReelSlide> with SingleTickerProviderStateMixin {
  bool _expandedCaption = false;
  bool _muted = false;
  bool _paused = false;
  bool _showHeartBurst = false;
  WebViewController? _videoController;

  bool get _isVideoUrl {
    final url = (widget.poc['demo_url'] ?? '').toString().toLowerCase();
    return url.contains('.mp4') || url.contains('.webm') || url.contains('.mov') || url.contains('.m4v');
  }

  bool get _isImageUrl {
    final url = (widget.poc['demo_url'] ?? '').toString().toLowerCase();
    return url.contains('.jpg') ||
        url.contains('.jpeg') ||
        url.contains('.png') ||
        url.contains('.webp') ||
        url.contains('.gif');
  }

  @override
  void initState() {
    super.initState();
    if (_isVideoUrl) {
      _initVideoPlayer();
    }
  }

  @override
  void didUpdateWidget(covariant _InstaReelSlide oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_videoController != null && oldWidget.isActive != widget.isActive) {
      _videoController!.runJavaScript(widget.isActive ? 'playVideo();' : 'pauseVideo();');
    }
  }

  void _initVideoPlayer() {
    final urlJson = jsonEncode((widget.poc['demo_url'] ?? '').toString());
    final html = '''
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <style>
    * { margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; background: #000; overflow: hidden; }
    video { width: 100%; height: 100%; object-fit: cover; }
  </style>
</head>
<body>
  <video id="vid" src=$urlJson autoplay loop muted playsinline preload="metadata"></video>
  <script>
    var v = document.getElementById('vid');
    function playVideo() { if (v) v.play().catch(function(){}); }
    function pauseVideo() { if (v) v.pause(); }
    function setMuted(m) { if (v) v.muted = m; }
  </script>
</body>
</html>
''';
    _videoController = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(Colors.black)
      ..loadHtmlString(html);
  }

  void _handleDoubleTap() {
    widget.onDoubleTapLike();
    setState(() => _showHeartBurst = true);
    Future.delayed(const Duration(milliseconds: 650), () {
      if (mounted) setState(() => _showHeartBurst = false);
    });
  }

  void _handleSingleTap() {
    if (_videoController != null) {
      setState(() => _muted = !_muted);
      _videoController!.runJavaScript('setMuted(${_muted ? 'true' : 'false'});');
    } else {
      setState(() => _paused = !_paused);
    }
  }

  @override
  Widget build(BuildContext context) {
    final poc = widget.poc;
    final title = (poc['title'] ?? 'Venture Reel').toString();
    final desc = (poc['description'] ?? '').toString();
    final author = (poc['author_name'] ?? 'founder').toString();
    final stage = (poc['stage'] ?? 'mvp').toString().toUpperCase();
    final seeking = (poc['seeking'] ?? 'investment').toString();
    final demoUrl = (poc['demo_url'] ?? '').toString();
    final tags = List<String>.from(poc['tags'] ?? []);

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onDoubleTap: _handleDoubleTap,
      onTap: _handleSingleTap,
      child: Container(
        color: Colors.black,
        child: Stack(
          fit: StackFit.expand,
          children: [
            // Full-bleed Media Layer
            if (_isVideoUrl && _videoController != null)
              IgnorePointer(
                child: WebViewWidget(controller: _videoController!),
              )
            else if (_isImageUrl && demoUrl.isNotEmpty)
              Image.network(
                demoUrl,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => _FallbackPitchBackdrop(title: title, demoUrl: demoUrl),
              )
            else
              _FallbackPitchBackdrop(title: title, demoUrl: demoUrl),

            // Top & Bottom Cinematic Scrims (Instagram Reels framing)
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              height: 120,
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Colors.black.withOpacity(0.65), Colors.transparent],
                    ),
                  ),
                ),
              ),
            ),
            Positioned(
              bottom: 0,
              left: 0,
              right: 0,
              height: 310,
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Colors.transparent,
                        Colors.black.withOpacity(0.65),
                        Colors.black.withOpacity(0.95),
                      ],
                    ),
                  ),
                ),
              ),
            ),

            // Center Mute / Heart Burst Feedback
            if (_showHeartBurst)
              const Center(
                child: Icon(Icons.favorite, color: Colors.white, size: 88),
              )
            else if (_isVideoUrl && _muted)
              Center(
                child: Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: Colors.black54, shape: BoxShape.circle),
                  child: const Icon(Icons.volume_off, color: Colors.white, size: 28),
                ),
              ),

            // Bottom Overlay Chrome (Instagram Reels bottom-left + bottom-right rail)
            Positioned(
              left: 16,
              right: 12,
              bottom: 12,
              child: SafeArea(
                top: false,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        // Bottom-Left: Creator + Title/Caption + Audio-style Metadata Pill
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Row(
                                children: [
                                  CircleAvatar(
                                    radius: 16,
                                    backgroundColor: Colors.white12,
                                    child: Text(
                                      author.isNotEmpty ? author[0].toUpperCase() : 'F',
                                      style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 13),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Flexible(
                                    child: Text(
                                      author,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: GoogleFonts.inter(
                                        color: Colors.white,
                                        fontSize: 14,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  GestureDetector(
                                    onTap: widget.onMemoTap,
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(7),
                                        border: Border.all(color: AppTheme.textSecondary, width: 1),
                                      ),
                                      child: Text(
                                        'Deal Memo',
                                        style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 11, fontWeight: FontWeight.w600),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              GestureDetector(
                                onTap: () => setState(() => _expandedCaption = !_expandedCaption),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      title,
                                      maxLines: _expandedCaption ? 3 : 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 14, fontWeight: FontWeight.w700),
                                    ),
                                    if (desc.isNotEmpty) ...[
                                      const SizedBox(height: 3),
                                      Text(
                                        desc,
                                        maxLines: _expandedCaption ? 6 : 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12.5, height: 1.35),
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                              if (tags.isNotEmpty) ...[
                                const SizedBox(height: 6),
                                Text(
                                  tags.take(4).map((t) => '#$t').join('  '),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12, fontWeight: FontWeight.w500),
                                ),
                              ],
                              const SizedBox(height: 10),
                              // Audio / Stage Ticker Pill
                              Row(
                                children: [
                                  Icon(Icons.graphic_eq, color: AppTheme.textPrimary, size: 14),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: Text(
                                      '$stage · Seeking $seeking',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 11.5),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),

                        const SizedBox(width: 12),

                        // Bottom-Right: Authentic Instagram Reels Vertical Action Stack
                        Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            _ReelActionButton(
                              icon: widget.isLiked ? Icons.favorite : Icons.favorite_border,
                              iconColor: widget.isLiked ? const Color(0xFFFF3040) : Colors.white,
                              label: '${widget.likeCount}',
                              onTap: widget.onLikeTap,
                            ),
                            const SizedBox(height: 18),
                            _ReelActionButton(
                              icon: Icons.mode_comment_outlined,
                              label: 'Memo',
                              onTap: widget.onMemoTap,
                            ),
                            const SizedBox(height: 18),
                            _ReelActionButton(
                              icon: Icons.send_outlined,
                              label: 'Share',
                              onTap: widget.onShareTap,
                            ),
                            const SizedBox(height: 16),
                            IconButton(
                              onPressed: widget.onMoreTap,
                              icon: Icon(Icons.more_horiz, color: AppTheme.textPrimary, size: 24),
                              padding: EdgeInsets.zero,
                              constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                            ),
                            if (demoUrl.isNotEmpty && !_isVideoUrl && !_isImageUrl) ...[
                              const SizedBox(height: 8),
                              GestureDetector(
                                onTap: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute(builder: (_) => PocWebViewView(url: demoUrl, title: title)),
                                  );
                                },
                                child: Container(
                                  width: 30,
                                  height: 30,
                                  decoration: BoxDecoration(
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(color: AppTheme.textPrimary, width: 1.5),
                                    color: AppTheme.darkSurface,
                                  ),
                                  child: Icon(Icons.open_in_new, color: AppTheme.textPrimary, size: 14),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    // Instagram-style hairline bottom playback indicator
                    ClipRRect(
                      borderRadius: BorderRadius.circular(1),
                      child: LinearProgressIndicator(
                        value: widget.isActive ? 1.0 : 0.0,
                        minHeight: 1.5,
                        color: AppTheme.textSecondary,
                        backgroundColor: AppTheme.darkBorder,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ReelActionButton extends StatelessWidget {
  final IconData icon;
  final Color iconColor;
  final String label;
  final VoidCallback onTap;

  const _ReelActionButton({
    required this.icon,
    this.iconColor = Colors.white,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, color: iconColor, size: 28),
          const SizedBox(height: 4),
          Text(
            label,
            style: GoogleFonts.inter(
              color: Colors.white,
              fontSize: 11.5,
              fontWeight: FontWeight.w600,
              shadows: const [Shadow(color: Colors.black54, blurRadius: 4)],
            ),
          ),
        ],
      ),
    );
  }
}

class _FallbackPitchBackdrop extends StatelessWidget {
  final String title;
  final String demoUrl;

  const _FallbackPitchBackdrop({required this.title, required this.demoUrl});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppTheme.darkCard, AppTheme.darkBg],
        ),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 28),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            width: 68,
            height: 68,
            decoration: BoxDecoration(
              color: AppTheme.darkSurface,
              shape: BoxShape.circle,
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: Icon(
              demoUrl.isNotEmpty ? Icons.play_arrow_rounded : Icons.layers_outlined,
              color: AppTheme.textPrimary,
              size: 34,
            ),
          ),
          const SizedBox(height: 16),
          Text(
            title,
            textAlign: TextAlign.center,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 22, fontWeight: FontWeight.w700),
          ),
          if (demoUrl.isNotEmpty) ...[
            const SizedBox(height: 14),
            ElevatedButton.icon(
              onPressed: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => PocWebViewView(url: demoUrl, title: title)),
                );
              },
              icon: const Icon(Icons.open_in_new, size: 15, color: Colors.white),
              label: Text('LAUNCH DEMO', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.bold, color: Colors.black)),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.gold,
                foregroundColor: AppTheme.onLime,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

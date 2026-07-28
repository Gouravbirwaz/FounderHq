import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_theme.dart';
import '../../core/providers/poc_provider.dart';
import '../../core/api_client.dart';
import 'package:dio/dio.dart';
import 'package:image_picker/image_picker.dart';
import 'poc_webview_view.dart';

class IncubatorView extends ConsumerStatefulWidget {
  const IncubatorView({Key? key}) : super(key: key);

  @override
  ConsumerState<IncubatorView> createState() => _IncubatorViewState();
}

class _IncubatorViewState extends ConsumerState<IncubatorView> {
  final Set<String> _starredIds = {};
  late PageController _pageController;
  int _currentPage = 0;

  // New POC Form States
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

  void _handleUpvote(String pocId, Map<String, dynamic> poc) async {
    setState(() {
      if (_starredIds.contains(pocId)) {
        _starredIds.remove(pocId);
      } else {
        _starredIds.add(pocId);
      }
    });

    try {
      await ref.read(pocActionProvider.notifier).upvotePoc(pocId);
      ref.invalidate(pocListProvider);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to submit support: $e')),
        );
      }
    }
  }

  void _showLaunchPocDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setStateDialog) {
            return AlertDialog(
              backgroundColor: const Color(0xFF0C0C0E),
              title: Row(
                children: const [
                  Icon(Icons.rocket_launch, color: Colors.white),
                  SizedBox(width: 8),
                  Text('Launch a New POC', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                ],
              ),
              content: SingleChildScrollView(
                child: Form(
                  key: _formKey,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TextFormField(
                        style: const TextStyle(color: Colors.white),
                        decoration: const InputDecoration(
                          labelText: 'POC Title',
                          labelStyle: TextStyle(color: Color(0xFFA1A1AA)),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: Color(0xFF1E1E22))),
                        ),
                        validator: (val) => (val == null || val.trim().isEmpty) ? 'Title is required' : null,
                        onChanged: (val) => _newTitle = val,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        style: const TextStyle(color: Colors.white),
                        decoration: const InputDecoration(
                          labelText: 'Elevator Description',
                          labelStyle: TextStyle(color: Color(0xFFA1A1AA)),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: Color(0xFF1E1E22))),
                        ),
                        maxLines: 3,
                        validator: (val) => (val == null || val.trim().isEmpty) ? 'Description is required' : null,
                        onChanged: (val) => _newDesc = val,
                      ),
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        value: _newStage,
                        dropdownColor: const Color(0xFF0C0C0E),
                        style: const TextStyle(color: Colors.white),
                        decoration: const InputDecoration(
                          labelText: 'Development Stage',
                          labelStyle: TextStyle(color: Color(0xFFA1A1AA)),
                        ),
                        items: const [
                          DropdownMenuItem(value: 'idea', child: Text('Idea Draft', style: TextStyle(color: Colors.white))),
                          DropdownMenuItem(value: 'prototype', child: Text('Working Prototype', style: TextStyle(color: Colors.white))),
                          DropdownMenuItem(value: 'mvp', child: Text('Live MVP', style: TextStyle(color: Colors.white))),
                          DropdownMenuItem(value: 'funded', child: Text('Seed Funded', style: TextStyle(color: Colors.white))),
                        ],
                        onChanged: (val) => setStateDialog(() => _newStage = val ?? 'idea'),
                      ),
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        value: _newSeeking,
                        dropdownColor: const Color(0xFF0C0C0E),
                        style: const TextStyle(color: Colors.white),
                        decoration: const InputDecoration(
                          labelText: 'Seeking from Ecosystem',
                          labelStyle: TextStyle(color: Color(0xFFA1A1AA)),
                        ),
                        items: const [
                          DropdownMenuItem(value: 'investment', child: Text('Investment Pool', style: TextStyle(color: Colors.white))),
                          DropdownMenuItem(value: 'co-founder', child: Text('Technical Co-founder', style: TextStyle(color: Colors.white))),
                          DropdownMenuItem(value: 'mentorship', child: Text('Mentorship', style: TextStyle(color: Colors.white))),
                          DropdownMenuItem(value: 'partnerships', child: Text('B2B Partnerships', style: TextStyle(color: Colors.white))),
                        ],
                        onChanged: (val) => setStateDialog(() => _newSeeking = val ?? 'investment'),
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        style: const TextStyle(color: Colors.white),
                        decoration: const InputDecoration(
                          labelText: 'Tags (comma separated)',
                          hintText: 'AI, FinTech, B2B',
                          labelStyle: TextStyle(color: Color(0xFFA1A1AA)),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: Color(0xFF1E1E22))),
                        ),
                        onChanged: (val) => _newTags = val,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        style: const TextStyle(color: Colors.white),
                        decoration: const InputDecoration(
                          labelText: 'Demo URL (Optional)',
                          labelStyle: TextStyle(color: Color(0xFFA1A1AA)),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: Color(0xFF1E1E22))),
                        ),
                        onChanged: (val) => _newDemo = val,
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              _selectedDemoPath == null
                                  ? 'No media selected'
                                  : 'Selected: ${_selectedDemoPath!.split('/').last}',
                              style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 12),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          IconButton(
                            icon: const Icon(Icons.image, color: Colors.white),
                            tooltip: 'Select Image',
                            onPressed: () async {
                              final picker = ImagePicker();
                              final image = await picker.pickImage(source: ImageSource.gallery);
                              if (image != null) {
                                setStateDialog(() {
                                  _selectedDemoPath = image.path;
                                });
                              }
                            },
                          ),
                          IconButton(
                            icon: const Icon(Icons.videocam, color: Colors.white),
                            tooltip: 'Select Video',
                            onPressed: () async {
                              final picker = ImagePicker();
                              final video = await picker.pickVideo(source: ImageSource.gallery);
                              if (video != null) {
                                setStateDialog(() {
                                  _selectedDemoPath = video.path;
                                });
                              }
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        style: const TextStyle(color: Colors.white),
                        decoration: const InputDecoration(
                          labelText: 'Github Repo URL (Optional)',
                          labelStyle: TextStyle(color: Color(0xFFA1A1AA)),
                          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: Color(0xFF1E1E22))),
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
                  child: const Text('Cancel', style: TextStyle(color: Color(0xFFA1A1AA))),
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
                          if (fileName.toLowerCase().endsWith('.png')) {
                            contentType = 'image/png';
                          } else if (fileName.toLowerCase().endsWith('.gif')) {
                            contentType = 'image/gif';
                          } else if (fileName.toLowerCase().endsWith('.webp')) {
                            contentType = 'image/webp';
                          } else if (fileName.toLowerCase().endsWith('.mp4')) {
                            contentType = 'video/mp4';
                            fileType = 'file';
                          } else if (fileName.toLowerCase().endsWith('.webm')) {
                            contentType = 'video/webm';
                            fileType = 'file';
                          } else if (fileName.toLowerCase().endsWith('.mov')) {
                            contentType = 'video/quicktime';
                            fileType = 'file';
                          }

                          // Request presigned URL
                          final uploadUrlRes = await client.dio.post(
                            '/api/v1/community/upload-url',
                            data: {
                              'file_name': fileName,
                              'content_type': contentType,
                              'file_type': fileType,
                            },
                          );

                          final String s3Url = uploadUrlRes.data['url'];
                          final Map<String, dynamic> s3Fields = Map<String, dynamic>.from(uploadUrlRes.data['fields']);
                          final String publicUrl = uploadUrlRes.data['public_url'];

                          // Upload to S3
                          final s3FormData = FormData();
                          s3Fields.forEach((key, value) {
                            s3FormData.fields.add(MapEntry(key, value.toString()));
                          });
                          s3FormData.files.add(MapEntry(
                            'file',
                            await MultipartFile.fromFile(_selectedDemoPath!, filename: fileName),
                          ));

                          final cleanDio = Dio();
                          final s3Response = await cleanDio.post(s3Url, data: s3FormData);
                          
                          if (s3Response.statusCode != 204 && s3Response.statusCode != 200) {
                            throw Exception('S3 upload rejected: ${s3Response.statusCode}');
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
                            const SnackBar(backgroundColor: Colors.white, content: Text('POC launched successfully in the Incubator!', style: TextStyle(color: Colors.black, fontWeight: FontWeight.bold))),
                          );
                          Navigator.pop(context);
                        }
                      } catch (e) {
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Launch failed: $e')),
                          );
                        }
                      }
                    }
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: Colors.black,
                  ),
                  child: const Text('Publish POC', style: TextStyle(fontWeight: FontWeight.bold)),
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

    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          // Vertical Feed
          pocsAsync.when(
            loading: () => const Center(child: CircularProgressIndicator(color: Colors.white)),
            error: (err, stack) => Center(child: Text('Error: $err', style: const TextStyle(color: Colors.red))),
            data: (pocs) {
              if (pocs.isEmpty) {
                return RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(pocListProvider);
                    await ref.read(pocListProvider.future).catchError((_){});
                  },
                  color: Colors.white,
                  backgroundColor: const Color(0xFF0C0C0E),
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: [
                      SizedBox(
                        height: MediaQuery.of(context).size.height * 0.8,
                        child: const Center(
                          child: Text('No Proofs-of-Concept listed yet.', style: TextStyle(color: Color(0xFFA1A1AA))),
                        ),
                      ),
                    ],
                  ),
                );
              }

              return RefreshIndicator(
                onRefresh: () async {
                  ref.invalidate(pocListProvider);
                  await ref.read(pocListProvider.future).catchError((_){});
                },
                color: Colors.white,
                backgroundColor: const Color(0xFF0C0C0E),
                child: PageView.builder(
                  controller: _pageController,
                  physics: const AlwaysScrollableScrollPhysics(),
                  scrollDirection: Axis.vertical,
                  itemCount: pocs.length,
                  onPageChanged: (page) => setState(() => _currentPage = page),
                itemBuilder: (context, index) {
                  final poc = pocs[index] as Map<String, dynamic>;
                  final pocId = poc['id'] as String;
                  final isStarred = _starredIds.contains(pocId);
                  final tagsList = List<String>.from(poc['tags'] ?? []);

                  return Container(
                    color: Colors.black,
                    child: Stack(
                      children: [
                        // Large Play indicator simulation
                        Center(
                          child: Opacity(
                            opacity: poc['demo_url'] != null ? 0.7 : 0.1,
                            child: IconButton(
                              icon: const Icon(
                                Icons.play_circle_outline,
                                size: 100,
                                color: Colors.white,
                              ),
                              onPressed: poc['demo_url'] == null
                                  ? null
                                  : () {
                                      final String url = poc['demo_url'].toString();
                                      final String title = poc['title']?.toString() ?? 'Demo';
                                      Navigator.push(
                                        context,
                                        MaterialPageRoute(
                                          builder: (_) => PocWebViewView(
                                            url: url,
                                            title: title,
                                          ),
                                        ),
                                      );
                                    },
                            ),
                          ),
                        ),

                        // Detail Overlay Info
                        Positioned(
                          bottom: 0,
                          left: 0,
                          right: 0,
                          child: Container(
                            padding: const EdgeInsets.all(24),
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                colors: [
                                  Colors.transparent,
                                  Colors.black.withOpacity(0.8),
                                  Colors.black,
                                ],
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                              ),
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Expanded(
                                  child: GestureDetector(
                                    behavior: HitTestBehavior.opaque,
                                    onTap: () {
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        const SnackBar(
                                          content: Text('View full details in the Funding Section → Raising Hub'),
                                          duration: Duration(seconds: 2),
                                        ),
                                      );
                                    },
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Row(
                                          children: [
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                              decoration: BoxDecoration(
                                                color: Colors.white.withOpacity(0.08),
                                                border: Border.all(color: Colors.white.withOpacity(0.12)),
                                                borderRadius: BorderRadius.circular(12),
                                              ),
                                              child: Text(
                                                'Seeking: ${poc['seeking'] ?? 'Funding'}',
                                                style: const TextStyle(
                                                  color: Colors.white,
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.bold,
                                                ),
                                              ),
                                            ),
                                            const SizedBox(width: 8),
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                              decoration: BoxDecoration(
                                                color: Colors.white.withOpacity(0.08),
                                                borderRadius: BorderRadius.circular(12),
                                              ),
                                              child: Text(
                                                (poc['stage'] ?? 'idea').toString().toUpperCase(),
                                                style: const TextStyle(
                                                  color: Colors.white,
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.bold,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 12),
                                        Text(
                                          poc['title'] ?? 'Untitled POC',
                                          style: const TextStyle(
                                            fontSize: 30,
                                            fontWeight: FontWeight.bold,
                                            color: Colors.white,
                                            letterSpacing: -0.5,
                                          ),
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          '@${poc['author_name'] ?? 'anonymous'}',
                                          style: const TextStyle(
                                            fontSize: 15,
                                            fontWeight: FontWeight.w600,
                                            color: Color(0xFFA1A1AA),
                                          ),
                                        ),
                                        const SizedBox(height: 10),
                                        Text(
                                          poc['description'] ?? '',
                                          style: const TextStyle(
                                            fontSize: 14,
                                            color: Color(0xFFA1A1AA),
                                          ),
                                          maxLines: 4,
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                        if (tagsList.isNotEmpty) ...[
                                          const SizedBox(height: 8),
                                          Wrap(
                                            spacing: 6,
                                            children: tagsList.map((tag) => Text(
                                              '#$tag',
                                              style: const TextStyle(color: Color(0xFFA1A1AA), fontSize: 13, fontWeight: FontWeight.bold),
                                            )).toList(),
                                          ),
                                        ],
                                        const SizedBox(height: 48), // Bottom navigation buffer
                                      ],
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 16),

                                // Actions (Star, Share)
                                Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    IconButton(
                                      onPressed: () => _handleUpvote(pocId, poc),
                                      icon: Icon(
                                        isStarred ? Icons.star : Icons.star_border,
                                        color: isStarred ? Colors.amber : Colors.white,
                                        size: 38,
                                      ),
                                    ),
                                    Text(
                                      '${(poc['upvotes'] as int? ?? 0) + (isStarred ? 1 : 0)}',
                                      style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.bold),
                                    ),
                                    const SizedBox(height: 24),
                                    IconButton(
                                      onPressed: () {
                                        ScaffoldMessenger.of(context).showSnackBar(
                                          const SnackBar(content: Text('POC share link copied to clipboard!')),
                                        );
                                      },
                                      icon: const Icon(Icons.share, color: Colors.white, size: 32),
                                    ),
                                    const Text('Share', style: TextStyle(color: Color(0xFFA1A1AA), fontSize: 13)),
                                    const SizedBox(height: 56), // Bottom nav buffer
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
              );
            },
          ),

          // Header Overlay Controls
          Positioned(
            top: MediaQuery.of(context).padding.top + 10,
            left: MediaQuery.of(context).size.width < 800 ? 72 : 24,
            right: 24,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 8,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  decoration: BoxDecoration(
                    color: Colors.black.withOpacity(0.6),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: Colors.white.withOpacity(0.08)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: const [
                      Icon(Icons.rocket_launch, color: Colors.white, size: 16),
                      SizedBox(width: 8),
                      Text(
                        'INCUBATOR FEED',
                        style: TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.bold, letterSpacing: 1),
                      ),
                    ],
                  ),
                ),
                ElevatedButton.icon(
                  onPressed: () => _showLaunchPocDialog(context),
                  icon: const Icon(Icons.add, size: 16, color: Colors.black),
                  label: const Text('Launch POC', style: TextStyle(color: Colors.black, fontWeight: FontWeight.bold, fontSize: 12)),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                  ),
                ),
              ],
            ),
          ),

          // Next/Prev Chevron Navigation overlay
          Positioned(
            right: 24,
            top: MediaQuery.of(context).size.height / 3,
            child: Column(
              children: [
                IconButton(
                  onPressed: () {
                    if (_currentPage > 0) {
                      _pageController.previousPage(duration: const Duration(milliseconds: 300), curve: Curves.easeIn);
                    }
                  },
                  icon: const Icon(Icons.keyboard_arrow_up, color: Colors.white70, size: 32),
                ),
                const SizedBox(height: 12),
                IconButton(
                  onPressed: () {
                    _pageController.nextPage(duration: const Duration(milliseconds: 300), curve: Curves.easeIn);
                  },
                  icon: const Icon(Icons.keyboard_arrow_down, color: Colors.white70, size: 32),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

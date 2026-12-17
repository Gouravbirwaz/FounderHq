import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/api_client.dart';
import '../../core/providers/market_provider.dart';
import '../../core/theme/app_theme.dart';
import '../advanced/rnd_studio_view.dart';
import '../ideation/ideation_view.dart';
import '../incubator/incubator_view.dart';
import 'news_detail_view.dart';

class NewsView extends ConsumerStatefulWidget {
  const NewsView({Key? key}) : super(key: key);

  @override
  ConsumerState<NewsView> createState() => _NewsViewState();
}

class _NewsViewState extends ConsumerState<NewsView> {
  String _selectedFilter = 'All';
  bool _refreshing = false;
  final Set<String> _sharedIds = {};
  String? _sharingId;

  static const List<String> _filters = [
    'All',
    'Priority',
    'Fundraise',
    'Policy',
    'FinTech',
    'AI & Tech',
    'Markets',
  ];

  Future<void> _syncFeeds() async {
    if (_refreshing) return;
    setState(() => _refreshing = true);
    try {
      await ref.read(apiClientProvider).dio.get('/api/v1/market/news?refresh=true');
      ref.invalidate(marketNewsProvider);
      ref.invalidate(dailyBriefProvider);
    } catch (_) {
    } finally {
      if (mounted) setState(() => _refreshing = false);
    }
  }

  Future<void> _discussInCommunity(Map<String, dynamic> item) async {
    final id = (item['id'] ?? '').toString();
    if (id.isEmpty || _sharingId == id || _sharedIds.contains(id)) return;
    setState(() => _sharingId = id);
    try {
      await ref.read(apiClientProvider).dio.post('/api/v1/market/news/$id/discuss');
      if (mounted) {
        setState(() => _sharedIds.add(id));
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Signal posted to Community feed.'),
            backgroundColor: AppTheme.darkCard,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to share: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _sharingId = null);
    }
  }

  List<dynamic> _applyFilter(List<dynamic> items) {
    if (_selectedFilter == 'All') return items;
    if (_selectedFilter == 'Priority') {
      return items.where((raw) => (raw as Map)['should_note'] == true).toList();
    }
    return items.where((raw) {
      final m = raw as Map;
      final cat = (m['signal_category'] ?? '').toString().toLowerCase();
      if (cat == _selectedFilter.toLowerCase()) return true;
      final text = '${m['title'] ?? ''} ${m['summary'] ?? ''}'.toLowerCase();
      return text.contains(_selectedFilter.toLowerCase());
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final newsAsync = ref.watch(marketNewsProvider);
    final briefAsync = ref.watch(dailyBriefProvider);
    final isMobile = MediaQuery.of(context).size.width < 800;

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: AppTheme.darkBg,
        elevation: 0,
        automaticallyImplyLeading: false,
        leadingWidth: isMobile ? 56 : 0,
        leading: isMobile ? const SizedBox.shrink() : null,
        titleSpacing: isMobile ? 4 : 20,
        title: Text(
          'Intel Brief',
          style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 21),
        ),
        actions: [
          IconButton(
            onPressed: _syncFeeds,
            icon: _refreshing
                ? SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: AppTheme.accent(context), strokeWidth: 2))
                : Icon(Icons.refresh, color: AppTheme.textSecondary, size: 20),
            tooltip: 'Sync Live Feeds',
          ),
        ],
      ),
      body: RefreshIndicator(
        color: AppTheme.gold,
        backgroundColor: AppTheme.darkCard,
        onRefresh: _syncFeeds,
        child: newsAsync.when(
          loading: () => Center(child: CircularProgressIndicator(color: AppTheme.accent(context), strokeWidth: 2)),
          error: (err, _) => ListView(
            children: [
              SizedBox(
                height: MediaQuery.of(context).size.height * 0.65,
                child: Center(
                  child: Text('Unable to load intel stream.\nPull down to retry.', textAlign: TextAlign.center, style: GoogleFonts.inter(color: AppTheme.textSecondary)),
                ),
              ),
            ],
          ),
          data: (rawList) {
            final filtered = _applyFilter(rawList);

            return CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
              slivers: [
                // 3-Card Daily Executive Brief Strip
                SliverToBoxAdapter(
                  child: briefAsync.when(
                    loading: () => const SizedBox.shrink(),
                    error: (_, __) => const SizedBox.shrink(),
                    data: (brief) {
                      final cards = (brief['cards'] as List<dynamic>?) ?? [];
                      if (cards.isEmpty) return const SizedBox.shrink();
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
                            child: Text(
                              'TODAY\'S 3-SIGNAL BRIEF',
                              style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 9.5, fontWeight: FontWeight.bold, letterSpacing: 1.2),
                            ),
                          ),
                          SizedBox(
                            height: 122,
                            child: ListView.separated(
                              padding: const EdgeInsets.symmetric(horizontal: 16),
                              scrollDirection: Axis.horizontal,
                              itemCount: cards.length,
                              separatorBuilder: (_, __) => const SizedBox(width: 10),
                              itemBuilder: (ctx, idx) {
                                final c = Map<String, dynamic>.from(cards[idx] as Map);
                                return GestureDetector(
                                  onTap: () {
                                    final aid = c['article_id']?.toString();
                                    final route = c['route']?.toString();
                                    if (aid != null && aid.isNotEmpty) {
                                      final matched = rawList.cast<Map<String, dynamic>?>().firstWhere(
                                            (a) => a?['id']?.toString() == aid,
                                            orElse: () => null,
                                          );
                                      if (matched != null) {
                                        Navigator.push(
                                          context,
                                          MaterialPageRoute(builder: (_) => NewsDetailView(newsItem: matched, heroTag: 'brief_$aid')),
                                        );
                                      }
                                    } else if (route != null && route.startsWith('/funding')) {
                                      Navigator.push(context, MaterialPageRoute(builder: (_) => const IdeationView()));
                                    } else if (route == '/incubator') {
                                      Navigator.push(context, MaterialPageRoute(builder: (_) => const IncubatorView()));
                                    }
                                  },
                                  child: Container(
                                    width: 268,
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      color: AppTheme.darkCard,
                                      borderRadius: BorderRadius.circular(14),
                                      border: Border.all(color: idx == 2 ? AppTheme.textTertiary : AppTheme.darkBorder),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            Text(
                                              (c['slot'] ?? '').toString(),
                                              style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 8.5, fontWeight: FontWeight.bold),
                                            ),
                                            Text(
                                              (c['tag'] ?? '').toString().toUpperCase(),
                                              style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 8.5),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 8),
                                        Text(
                                          (c['headline'] ?? '').toString(),
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis,
                                          style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w700, height: 1.3),
                                        ),
                                        const Spacer(),
                                        Text(
                                          (c['takeaway'] ?? '').toString(),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 10.5),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                          ),
                          const SizedBox(height: 14),
                        ],
                      );
                    },
                  ),
                ),

                // Category Filter Bar
                SliverToBoxAdapter(
                  child: SizedBox(
                    height: 36,
                    child: ListView.separated(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      scrollDirection: Axis.horizontal,
                      itemCount: _filters.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 8),
                      itemBuilder: (ctx, idx) {
                        final label = _filters[idx];
                        final selected = _selectedFilter == label;
                        return GestureDetector(
                          onTap: () => setState(() => _selectedFilter = label),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14),
                            decoration: BoxDecoration(
                              color: selected ? AppTheme.gold : AppTheme.darkCard,
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(color: selected ? AppTheme.gold : AppTheme.darkBorder),
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              label.toUpperCase(),
                              style: GoogleFonts.jetBrainsMono(
                                color: selected ? Colors.white : AppTheme.textSecondary,
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                ),

                const SliverToBoxAdapter(child: SizedBox(height: 14)),

                // Intelligence Signal Cards
                if (filtered.isEmpty)
                  SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(
                      child: Text('No signals match "$_selectedFilter".', style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 13)),
                    ),
                  )
                else
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 80),
                    sliver: SliverList(
                      delegate: SliverChildBuilderDelegate(
                        (context, index) {
                          final item = Map<String, dynamic>.from(filtered[index] as Map);
                          final id = (item['id'] ?? '').toString();
                          final source = (item['source'] ?? 'Intel').toString();
                          final category = (item['signal_category'] ?? 'Signal').toString();
                          final sentiment = (item['sentiment_label'] ?? 'neutral').toString().toLowerCase();
                          final isBull = sentiment == 'bullish' || sentiment == 'positive';
                          final isBear = sentiment == 'bearish' || sentiment == 'negative';
                          final sentimentCol = isBull ? AppTheme.emerald : isBear ? AppTheme.roseRed : AppTheme.textSecondary;
                          final isShared = _sharedIds.contains(id);
                          final isSharing = _sharingId == id;
                          final tags = (item['matched_tags'] as List<dynamic>?) ?? [];

                          return GestureDetector(
                            onTap: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => NewsDetailView(newsItem: item, heroTag: 'news_${id}_$index'),
                                ),
                              );
                            },
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 12),
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: AppTheme.darkCard,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                  color: item['should_note'] == true ? AppTheme.textTertiary : AppTheme.darkBorder,
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          '${source.toUpperCase()} · ${category.toUpperCase()}',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 9.5, fontWeight: FontWeight.bold),
                                        ),
                                      ),
                                      if (item['should_note'] == true) ...[
                                        Container(
                                          margin: const EdgeInsets.only(right: 6),
                                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(color: AppTheme.gold, borderRadius: BorderRadius.circular(4)),
                                          child: Text('FOR YOU', style: GoogleFonts.jetBrainsMono(color: Colors.white, fontSize: 8, fontWeight: FontWeight.bold)),
                                        ),
                                      ],
                                      Text(
                                        sentiment.toUpperCase(),
                                        style: GoogleFonts.jetBrainsMono(color: sentimentCol, fontSize: 9, fontWeight: FontWeight.bold),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  Text(
                                    (item['title'] ?? 'Headline').toString(),
                                    style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.w700, height: 1.25),
                                  ),
                                  if ((item['impact_reason'] ?? '').toString().isNotEmpty) ...[
                                    const SizedBox(height: 10),
                                    Container(
                                      width: double.infinity,
                                      padding: const EdgeInsets.all(10),
                                      decoration: BoxDecoration(
                                        color: AppTheme.darkSurface,
                                        borderRadius: BorderRadius.circular(10),
                                        border: Border.all(color: AppTheme.darkBorder),
                                      ),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            item['impact_reason'].toString(),
                                            style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 9.5, fontWeight: FontWeight.bold),
                                          ),
                                          if ((item['founder_takeaway'] ?? '').toString().isNotEmpty) ...[
                                            const SizedBox(height: 4),
                                            Text(
                                              item['founder_takeaway'].toString(),
                                              style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 11.5, height: 1.4),
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                  ],
                                  if (tags.isNotEmpty) ...[
                                    const SizedBox(height: 8),
                                    Wrap(
                                      spacing: 6,
                                      runSpacing: 4,
                                      children: tags
                                          .map((t) => Container(
                                                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                                decoration: BoxDecoration(
                                                  color: AppTheme.darkSurface,
                                                  borderRadius: BorderRadius.circular(6),
                                                ),
                                                child: Text(t.toString(), style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 9)),
                                              ))
                                          .toList(),
                                    ),
                                  ],
                                  const SizedBox(height: 12),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: OutlinedButton.icon(
                                          onPressed: isShared || isSharing ? null : () => _discussInCommunity(item),
                                          icon: Icon(isShared ? Icons.check : Icons.forum_outlined, size: 13, color: isShared ? AppTheme.emerald : AppTheme.textPrimary),
                                          label: Text(
                                            isShared ? 'POSTED' : (isSharing ? '...' : 'DISCUSS'),
                                            style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: isShared ? AppTheme.emerald : AppTheme.textPrimary, fontWeight: FontWeight.bold),
                                          ),
                                          style: OutlinedButton.styleFrom(
                                            padding: const EdgeInsets.symmetric(vertical: 8),
                                            side: BorderSide(color: AppTheme.darkBorder),
                                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: OutlinedButton.icon(
                                          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RndStudioView())),
                                          icon: Icon(Icons.psychology_outlined, size: 13, color: AppTheme.textPrimary),
                                          label: Text('R&D AUDIT', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: AppTheme.textPrimary, fontWeight: FontWeight.bold)),
                                          style: OutlinedButton.styleFrom(
                                            padding: const EdgeInsets.symmetric(vertical: 8),
                                            side: BorderSide(color: AppTheme.darkBorder),
                                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                        childCount: filtered.length,
                      ),
                    ),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/api_client.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/market_provider.dart';
import '../../core/theme/app_theme.dart';
import '../advanced/rnd_studio_view.dart';
import '../billing/billing_view.dart';
import '../prospects/prospects_view.dart';

class NewsDetailView extends ConsumerStatefulWidget {
  final Map<String, dynamic> newsItem;
  final String heroTag;

  const NewsDetailView({Key? key, required this.newsItem, required this.heroTag}) : super(key: key);

  @override
  ConsumerState<NewsDetailView> createState() => _NewsDetailViewState();
}

class _NewsDetailViewState extends ConsumerState<NewsDetailView> {
  bool _sharing = false;
  bool _shared = false;

  Future<void> _launchUrl(String? url) async {
    if (url == null || url.isEmpty) return;
    final uri = Uri.tryParse(url);
    if (uri != null) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  Future<void> _discussInCommunity(String id) async {
    if (id.isEmpty || _sharing || _shared) return;
    setState(() => _sharing = true);
    try {
      await ref.read(apiClientProvider).dio.post('/api/v1/market/news/$id/discuss');
      if (mounted) {
        setState(() => _shared = true);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Signal posted to Community Feed.'), backgroundColor: AppTheme.darkCard),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to share: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _sharing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final item = widget.newsItem;
    final title = (item['title'] ?? 'Headline').toString();
    final summary = (item['summary'] ?? '').toString();
    final source = (item['source'] ?? 'Intel').toString();
    final url = item['url']?.toString();
    final sentimentLabel = (item['sentiment_label'] ?? 'neutral').toString();
    final impactReason = (item['impact_reason'] ?? '').toString();
    final founderTakeaway = (item['founder_takeaway'] ?? '').toString();
    final signalCat = (item['signal_category'] ?? 'Signal').toString();
    final id = item['id']?.toString() ?? '';

    final detailAsync = id.isNotEmpty ? ref.watch(newsArticleDetailProvider(id)) : null;
    final authState = ref.watch(authProvider);
    final isPro = authState.user?['is_pro'] == true;

    Color badgeColor = AppTheme.textSecondary;
    if (sentimentLabel == 'bullish' || sentimentLabel == 'positive') badgeColor = AppTheme.emerald;
    if (sentimentLabel == 'bearish' || sentimentLabel == 'negative') badgeColor = AppTheme.roseRed;

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: AppTheme.darkBg,
        elevation: 0,
        iconTheme: IconThemeData(color: AppTheme.textPrimary),
        title: Text(
          source.toUpperCase(),
          style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 12, fontWeight: FontWeight.bold, letterSpacing: 1.4),
        ),
        actions: [
          if (url != null && url.isNotEmpty)
            IconButton(
              icon: Icon(Icons.open_in_new, color: AppTheme.textPrimary, size: 19),
              onPressed: () => _launchUrl(url),
              tooltip: 'Open Original Source',
            ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(18, 8, 18, 90),
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: badgeColor.withOpacity(0.14),
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(color: badgeColor.withOpacity(0.45)),
                ),
                child: Text(
                  sentimentLabel.toUpperCase(),
                  style: GoogleFonts.jetBrainsMono(color: badgeColor, fontSize: 10, fontWeight: FontWeight.bold),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Text(
                  signalCat.toUpperCase(),
                  style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 10, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Text(
            title,
            style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 24, fontWeight: FontWeight.w800, height: 1.2),
          ),
          if (summary.isNotEmpty) ...[
            const SizedBox(height: 14),
            Text(
              summary,
              style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 14, height: 1.6),
            ),
          ],

          // Personalized Impact & Instant Takeaway (visible to all users)
          if (impactReason.isNotEmpty || founderTakeaway.isNotEmpty) ...[
            const SizedBox(height: 18),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppTheme.textTertiary),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'WHY THIS MATTERS',
                    style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 10, fontWeight: FontWeight.bold, letterSpacing: 1.2),
                  ),
                  if (impactReason.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(impactReason, style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13.5, fontWeight: FontWeight.w700)),
                  ],
                  if (founderTakeaway.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(founderTakeaway, style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 13, height: 1.5)),
                  ],
                ],
              ),
            ),
          ],

          // Full Agentic Advisory (Pro Deep-Dive)
          if (id.isNotEmpty) ...[
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(Icons.auto_awesome, color: AppTheme.textPrimary, size: 16),
                      const SizedBox(width: 8),
                      Text(
                        'DEEP AI ADVISORY',
                        style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 10.5, fontWeight: FontWeight.bold, letterSpacing: 1.2),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (!isPro) ...[
                    Text(
                      'Upgrade to Founder Pro for multi-axis risk breakdowns and execution playbooks.',
                      style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12.5, height: 1.45),
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      height: 46,
                      child: ElevatedButton(
                        onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const BillingView())),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.gold,
                          foregroundColor: AppTheme.onLime,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                        child: Text('UPGRADE PLAN', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.bold)),
                      ),
                    ),
                  ] else if (detailAsync != null)
                    detailAsync.when(
                      data: (detail) => Text(
                        (detail['ai_note'] ?? 'No deep advisory available.').toString(),
                        style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13.5, height: 1.55),
                      ),
                      loading: () => Padding(
                        padding: EdgeInsets.symmetric(vertical: 12),
                        child: Center(child: CircularProgressIndicator(color: AppTheme.textPrimary, strokeWidth: 2)),
                      ),
                      error: (_, __) => Text(
                        founderTakeaway.isNotEmpty ? founderTakeaway : 'Deep advisory temporarily unavailable.',
                        style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 13, height: 1.5),
                      ),
                    ),
                ],
              ),
            ),
          ],

          const SizedBox(height: 16),

          // In-Platform Action Strip
          Row(
            children: [
              Expanded(
                child: SizedBox(
                  height: 46,
                  child: ElevatedButton.icon(
                    onPressed: (_sharing || _shared || id.isEmpty) ? null : () => _discussInCommunity(id),
                    icon: Icon(_shared ? Icons.check : Icons.forum_outlined, size: 15, color: Colors.white),
                    label: Text(
                      _shared ? 'POSTED' : (_sharing ? '...' : 'DISCUSS'),
                      style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.bold, color: Colors.white),
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.gold,
                      foregroundColor: AppTheme.onLime,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: SizedBox(
                  height: 46,
                  child: OutlinedButton.icon(
                    onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RndStudioView())),
                    icon: Icon(Icons.psychology_outlined, size: 15, color: AppTheme.textPrimary),
                    label: Text('R&D AUDIT', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                    style: OutlinedButton.styleFrom(
                      side: BorderSide(color: AppTheme.darkBorder),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: SizedBox(
                  height: 46,
                  child: OutlinedButton.icon(
                    onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ProspectsView())),
                    icon: Icon(Icons.track_changes_outlined, size: 15, color: AppTheme.textPrimary),
                    label: Text('FIND LEADS', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                    style: OutlinedButton.styleFrom(
                      side: BorderSide(color: AppTheme.darkBorder),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                  ),
                ),
              ),
              if (url != null && url.isNotEmpty) ...[
                const SizedBox(width: 8),
                Expanded(
                  child: SizedBox(
                    height: 46,
                    child: OutlinedButton.icon(
                      onPressed: () => _launchUrl(url),
                      icon: Icon(Icons.open_in_new, size: 15, color: AppTheme.textPrimary),
                      label: Text('SOURCE', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                      style: OutlinedButton.styleFrom(
                        side: BorderSide(color: AppTheme.darkBorder),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

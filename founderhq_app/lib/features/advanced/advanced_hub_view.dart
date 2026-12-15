import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import 'pitch_griller_view.dart';
import 'rnd_studio_view.dart';
import '../agent/agent_chat_view.dart';

class AdvancedHubView extends StatelessWidget {
  const AdvancedHubView({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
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
          'Advanced AI',
          style: GoogleFonts.outfit(
            color: AppTheme.textPrimary,
            fontSize: 21,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          _AgentCard(
            badge: 'AUTONOMOUS COPILOT',
            badgeColor: AppTheme.emerald,
            icon: Icons.smart_toy_outlined,
            title: 'FounderHQ Agent',
            subtitle: 'Chat with your cross-platform AI agent using @tags, tool calls, and instant actions.',
            highlights: const [],
            ctaLabel: 'OPEN AGENT CHAT',
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const AgentChatView()),
            ),
          ),
          const SizedBox(height: 16),
          _AgentCard(
            badge: '5-ROUND SPARRING',
            badgeColor: AppTheme.gold,
            icon: Icons.local_fire_department_outlined,
            title: 'VC Pitch Griller',
            subtitle: 'Adversarial Q&A with Vikram (Metrics), Garry (Product), and Aarav (Vision).',
            highlights: const [],
            ctaLabel: 'ENTER BOARDROOM',
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const PitchGrillerView()),
            ),
          ),
          const SizedBox(height: 16),
          _AgentCard(
            badge: 'RESEARCH INTELLIGENCE',
            badgeColor: AppTheme.textPrimary,
            icon: Icons.psychology_outlined,
            title: 'R&D Research Studio',
            subtitle: 'Audit market white-spaces, competitor moats, failure pre-mortems, and wedges.',
            highlights: const [],
            ctaLabel: 'OPEN RESEARCH STUDIO',
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const RndStudioView()),
            ),
          ),
        ],
      ),
    );
  }
}

class _AgentCard extends StatelessWidget {
  final String badge;
  final Color badgeColor;
  final IconData icon;
  final String title;
  final String subtitle;
  final List<String> highlights;
  final String ctaLabel;
  final VoidCallback onTap;

  const _AgentCard({
    required this.badge,
    required this.badgeColor,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.highlights,
    required this.ctaLabel,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: AppTheme.darkCard,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: badgeColor.withOpacity(0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(icon, color: badgeColor, size: 20),
                ),
                const Spacer(),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: badgeColor.withOpacity(0.12),
                    borderRadius: BorderRadius.circular(6),
                    border: Border.all(color: badgeColor.withOpacity(0.35)),
                  ),
                  child: Text(
                    badge,
                    style: GoogleFonts.jetBrainsMono(fontSize: 8.5, fontWeight: FontWeight.w700, color: badgeColor),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            Text(title, style: GoogleFonts.outfit(fontSize: 19, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
            const SizedBox(height: 6),
            Text(subtitle, style: GoogleFonts.inter(fontSize: 12.5, color: AppTheme.textSecondary, height: 1.45)),
            if (highlights.isNotEmpty) ...[
              const SizedBox(height: 14),
              ...highlights.map((h) => Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(
                      children: [
                        Icon(Icons.check, size: 13, color: badgeColor),
                        const SizedBox(width: 8),
                        Expanded(child: Text(h, style: GoogleFonts.inter(fontSize: 11.5, color: AppTheme.textPrimary))),
                      ],
                    ),
                  )),
            ],
            const SizedBox(height: 16),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 12),
              decoration: BoxDecoration(
                color: badgeColor,
                borderRadius: BorderRadius.circular(10),
              ),
              alignment: Alignment.center,
              child: Text(
                ctaLabel,
                style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w700, color: Colors.white),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

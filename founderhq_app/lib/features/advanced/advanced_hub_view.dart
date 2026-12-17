import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import 'pitch_griller_view.dart';
import 'rnd_studio_view.dart';
import '../agent/agent_chat_view.dart';

class AdvancedHubView extends StatelessWidget {
  const AdvancedHubView({super.key});

  @override
  Widget build(BuildContext context) {
    final isMobile = MediaQuery.of(context).size.width < 800;
    final bgCol = AppTheme.bg(context);
    final titleCol = AppTheme.titleColor(context);

    return Scaffold(
      backgroundColor: bgCol,
      appBar: AppBar(
        backgroundColor: bgCol,
        elevation: 0,
        automaticallyImplyLeading: false,
        leadingWidth: isMobile ? 64 : 0,
        leading: isMobile ? const SizedBox.shrink() : null,
        titleSpacing: isMobile ? 4 : 20,
        title: Text(
          'AI Studio',
          style: GoogleFonts.plusJakartaSans(
            color: titleCol,
            fontSize: 22,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          _AgentCard(
            badge: 'AUTONOMOUS COPILOT',
            highlighted: true,
            icon: Icons.smart_toy_rounded,
            title: 'FounderHQ Agent',
            subtitle: 'Chat with your cross-platform AI agent using @tags, tool calls, and instant actions.',
            ctaLabel: 'Open Agent Chat',
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const AgentChatView()),
            ),
          ),
          const SizedBox(height: 16),
          _AgentCard(
            badge: '5-ROUND SPARRING',
            highlighted: false,
            icon: Icons.local_fire_department_rounded,
            title: 'VC Pitch Griller',
            subtitle: 'Adversarial Q&A with Vikram (Metrics), Garry (Product), and Aarav (Vision).',
            ctaLabel: 'Enter Boardroom',
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const PitchGrillerView()),
            ),
          ),
          const SizedBox(height: 16),
          _AgentCard(
            badge: '9-AGENT INTELLIGENCE',
            highlighted: false,
            icon: Icons.psychology_rounded,
            title: 'R&D Research Studio',
            subtitle: 'Autonomous 9-agent market intelligence, live SSE workspace, and evidence-validated reports.',
            ctaLabel: 'Open Research Studio',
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
  final bool highlighted;
  final IconData icon;
  final String title;
  final String subtitle;
  final String ctaLabel;
  final VoidCallback onTap;

  const _AgentCard({
    required this.badge,
    required this.highlighted,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.ctaLabel,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final cardCol = AppTheme.card(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final lime = AppTheme.limeVolt;
    final onLime = AppTheme.onLime;

    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: cardCol,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(
            color: highlighted ? lime.withValues(alpha: 0.45) : borderCol,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: highlighted ? lime : surfaceCol,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    icon,
                    color: highlighted ? onLime : AppTheme.accent(context),
                    size: 21,
                  ),
                ),
                const Spacer(),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
                  decoration: BoxDecoration(
                    color: surfaceCol,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: borderCol),
                  ),
                  child: Text(
                    badge,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                      color: AppTheme.accent(context),
                      letterSpacing: 0.4,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Text(
              title,
              style: GoogleFonts.plusJakartaSans(
                fontSize: 20,
                fontWeight: FontWeight.w700,
                color: titleCol,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              subtitle,
              style: GoogleFonts.plusJakartaSans(
                fontSize: 13,
                color: bodyCol,
                height: 1.45,
              ),
            ),
            const SizedBox(height: 18),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 14),
              decoration: BoxDecoration(
                color: highlighted ? lime : surfaceCol,
                borderRadius: BorderRadius.circular(999),
                border: highlighted ? null : Border.all(color: borderCol),
              ),
              alignment: Alignment.center,
              child: Text(
                ctaLabel,
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w700,
                  color: highlighted ? onLime : titleCol,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

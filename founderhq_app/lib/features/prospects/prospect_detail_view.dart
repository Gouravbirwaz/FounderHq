import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/api_client.dart';
import '../../core/theme/app_theme.dart';

class ProspectDetailView extends ConsumerStatefulWidget {
  final Map<String, dynamic> prospect;
  final String? initialQuery;

  const ProspectDetailView({
    Key? key,
    required this.prospect,
    this.initialQuery,
  }) : super(key: key);

  @override
  ConsumerState<ProspectDetailView> createState() => _ProspectDetailViewState();
}

class _ProspectDetailViewState extends ConsumerState<ProspectDetailView> {
  late Map<String, dynamic> _data;
  bool _loadingDetail = false;
  bool _loadingInsight = false;
  String? _aiInsight;

  @override
  void initState() {
    super.initState();
    _data = Map<String, dynamic>.from(widget.prospect);
    _aiInsight = _data['ai_insight']?.toString();
    _fetchLiveDetail();
  }

  String get _prospectId => (_data['id'] ?? '').toString();

  Future<void> _fetchLiveDetail() async {
    if (_prospectId.isEmpty) return;
    setState(() => _loadingDetail = true);
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.get(
        '/api/v1/prospects/$_prospectId',
        queryParameters: {
          if ((widget.initialQuery ?? '').isNotEmpty) 'q': widget.initialQuery,
        },
      );
      if (res.statusCode == 200 && res.data is Map && mounted) {
        final live = Map<String, dynamic>.from(res.data as Map);
        setState(() {
          _data = {
            ..._data,
            ...live,
            if (live['ai_insight'] == null && _aiInsight != null) 'ai_insight': _aiInsight,
          };
        });
      }
    } catch (_) {
      // Keep list payload when prospect is ephemeral/discovered
    } finally {
      if (mounted) setState(() => _loadingDetail = false);
    }
  }

  Future<void> _generateAiInsight() async {
    if (_prospectId.isEmpty || _loadingInsight) return;
    setState(() => _loadingInsight = true);
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.get(
        '/api/v1/prospects/$_prospectId/ai-insight',
        queryParameters: {
          if ((widget.initialQuery ?? '').isNotEmpty) 'q': widget.initialQuery,
        },
      );
      if (res.statusCode == 200 && res.data is Map && mounted) {
        final txt = res.data['ai_insight']?.toString();
        if (txt != null && txt.isNotEmpty) {
          setState(() => _aiInsight = txt);
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Unable to generate AI insight: $e'), backgroundColor: AppTheme.roseRed),
        );
      }
    } finally {
      if (mounted) setState(() => _loadingInsight = false);
    }
  }

  Future<void> _openExternalUrl(String rawUrl) async {
    final trimmed = rawUrl.trim();
    if (trimmed.isEmpty) return;
    final normalized = trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('mailto:') || trimmed.startsWith('tel:')
        ? trimmed
        : 'https://$trimmed';
    final uri = Uri.tryParse(normalized);
    if (uri == null) return;
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not open $trimmed')),
      );
    }
  }

  Future<void> _sendEmail(String email, {String? recipientName}) async {
    final addr = email.trim();
    if (addr.isEmpty) return;
    final name = (_data['name'] ?? 'Team').toString();
    final subject = Uri.encodeComponent('FounderHQ · Exploring collaboration with $name');
    await _openExternalUrl('mailto:$addr?subject=$subject');
  }

  void _copyValue(String label, String value) {
    Clipboard.setData(ClipboardData(text: value));
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('$label copied to clipboard')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bool isPerson = (_data['entity_type'] ?? 'organization').toString() == 'people';
    final String name = (_data['name'] ?? 'Prospect').toString();
    final String industry = (_data['industry'] ?? 'General').toString();
    final String website = (_data['website'] ?? '').toString();
    final String description = (_data['description'] ?? '').toString();
    final String location = (_data['location'] ?? '—').toString();
    final String size = (_data['size'] ?? '—').toString();
    final String stage = (_data['funding_stage'] ?? '—').toString();
    final String fundingDetail = (_data['funding_detail'] ?? '').toString();
    final String contactEmail = (_data['contact_email'] ?? '').toString();
    final String phone = (_data['phone'] ?? '').toString();
    final int leadScore = (_data['lead_score'] as num?)?.toInt() ?? 0;
    final List<dynamic> needs = (_data['needs'] as List<dynamic>?) ?? [];
    final List<dynamic> decisionMakers = (_data['decision_makers'] as List<dynamic>?) ?? [];

    final Color scoreColor = leadScore >= 80
        ? AppTheme.emerald
        : leadScore >= 65
            ? AppTheme.textPrimary
            : AppTheme.roseRed;

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: AppTheme.darkBg,
        elevation: 0,
        iconTheme: IconThemeData(color: AppTheme.textPrimary),
        title: Text(
          name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 18, fontWeight: FontWeight.w700),
        ),
        actions: [
          if (website.isNotEmpty)
            IconButton(
              icon: Icon(Icons.open_in_new, size: 19, color: AppTheme.textPrimary),
              onPressed: () => _openExternalUrl(website),
              tooltip: 'Open Website',
            ),
        ],
      ),
      body: RefreshIndicator(
        color: AppTheme.gold,
        backgroundColor: AppTheme.darkCard,
        onRefresh: _fetchLiveDetail,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
          children: [
            // Hero Header Card
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: [
                                _TagChip(
                                  isPerson ? 'INDIVIDUAL' : 'ORGANIZATION',
                                  AppTheme.textPrimary,
                                  bg: AppTheme.goldSoft,
                                ),
                                _TagChip(industry.toUpperCase(), AppTheme.textSecondary),
                              ],
                            ),
                            const SizedBox(height: 10),
                            Text(
                              name,
                              style: GoogleFonts.outfit(
                                color: AppTheme.textPrimary,
                                fontSize: 22,
                                fontWeight: FontWeight.w800,
                                height: 1.15,
                              ),
                            ),
                            if (website.isNotEmpty) ...[
                              const SizedBox(height: 6),
                              GestureDetector(
                                onTap: () => _openExternalUrl(website),
                                child: Text(
                                  website,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: GoogleFonts.jetBrainsMono(
                                    color: AppTheme.textSecondary,
                                    fontSize: 11,
                                    decoration: TextDecoration.underline,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      Container(
                        width: 54,
                        height: 54,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: AppTheme.darkSurface,
                          border: Border.all(color: scoreColor, width: 2),
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(
                              '$leadScore%',
                              style: GoogleFonts.jetBrainsMono(
                                color: scoreColor,
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            Text(
                              'FIT',
                              style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 7.5),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Container(height: 1, color: AppTheme.darkBorder),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(child: _MetaItem('LOCATION', location)),
                      Expanded(child: _MetaItem('TEAM SIZE', size)),
                      Expanded(child: _MetaItem('STAGE', stage)),
                    ],
                  ),
                ],
              ),
            ),

            const SizedBox(height: 14),

            // Overview & Needs
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'OVERVIEW',
                    style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 10, letterSpacing: 1.2, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    description.isNotEmpty ? description : 'No detailed profile available.',
                    style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13.5, height: 1.55),
                  ),
                  if (fundingDetail.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: AppTheme.darkSurface,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppTheme.darkBorder),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.account_balance_outlined, size: 15, color: AppTheme.textSecondary),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              fundingDetail,
                              style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  if (needs.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    Text(
                      'SIGNALS & REQUIREMENTS',
                      style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 10, letterSpacing: 1.2, fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: needs
                          .map((n) => _TagChip(n.toString(), AppTheme.textPrimary, bg: AppTheme.darkSurface))
                          .toList(),
                    ),
                  ],
                ],
              ),
            ),

            const SizedBox(height: 14),

            // AI Strategic Fit & Outreach Brief
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Row(
                          children: [
                            Icon(Icons.auto_awesome, color: AppTheme.textPrimary, size: 15),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'AI FIT BRIEF',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 10.5, fontWeight: FontWeight.bold, letterSpacing: 1.1),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      TextButton(
                        onPressed: _loadingInsight ? null : _generateAiInsight,
                        style: TextButton.styleFrom(
                          backgroundColor: AppTheme.goldSoft,
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        child: Text(
                          _loadingInsight ? 'ANALYZING...' : ((_aiInsight ?? '').isEmpty ? 'GENERATE' : 'REFRESH'),
                          style: GoogleFonts.jetBrainsMono(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.bold),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (_loadingInsight)
                    Padding(
                      padding: EdgeInsets.symmetric(vertical: 12),
                      child: Center(child: CircularProgressIndicator(color: AppTheme.textPrimary, strokeWidth: 2)),
                    )
                  else
                    Text(
                      (_aiInsight ?? '').isNotEmpty
                          ? _aiInsight!
                          : 'Tap GENERATE to run an outreach and qualification brief for $name.',
                      style: GoogleFonts.inter(
                        color: (_aiInsight ?? '').isNotEmpty ? AppTheme.textPrimary : AppTheme.textSecondary,
                        fontSize: 13,
                        height: 1.5,
                      ),
                    ),
                ],
              ),
            ),

            const SizedBox(height: 14),

            // Direct Contact & Decision Makers
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'CONTACTS & DECISION MAKERS',
                        style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 10, letterSpacing: 1.1, fontWeight: FontWeight.bold),
                      ),
                      if (_loadingDetail)
                        SizedBox(
                          width: 12,
                          height: 12,
                          child: CircularProgressIndicator(color: AppTheme.textPrimary, strokeWidth: 1.5),
                        ),
                    ],
                  ),
                  if (contactEmail.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    _ContactRow(
                      icon: Icons.mail_outline,
                      label: 'Primary Email',
                      value: contactEmail,
                      onTap: () => _sendEmail(contactEmail),
                      onCopy: () => _copyValue('Email', contactEmail),
                    ),
                  ],
                  if (phone.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    _ContactRow(
                      icon: Icons.phone_outlined,
                      label: 'Phone',
                      value: phone,
                      onTap: () => _openExternalUrl('tel:$phone'),
                      onCopy: () => _copyValue('Phone', phone),
                    ),
                  ],
                  if (decisionMakers.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    ...decisionMakers.map((raw) {
                      final dm = Map<String, dynamic>.from(raw as Map);
                      final dmName = (dm['name'] ?? 'Contact').toString();
                      final dmRole = (dm['role'] ?? 'Executive').toString();
                      final dmEmail = (dm['email'] ?? '').toString();
                      final dmLinkedin = (dm['linkedin'] ?? '').toString();

                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppTheme.darkSurface,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: AppTheme.darkBorder),
                        ),
                        child: Row(
                          children: [
                            CircleAvatar(
                              radius: 16,
                              backgroundColor: AppTheme.goldSoft,
                              child: Text(
                                dmName.isNotEmpty ? dmName[0].toUpperCase() : '?',
                                style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    dmName,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 13, fontWeight: FontWeight.w700),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    dmRole,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 11),
                                  ),
                                  if (dmEmail.isNotEmpty) ...[
                                    const SizedBox(height: 2),
                                    Text(
                                      dmEmail,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 10),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            if (dmEmail.isNotEmpty)
                              IconButton(
                                icon: Icon(Icons.email_outlined, color: AppTheme.textPrimary, size: 18),
                                onPressed: () => _sendEmail(dmEmail, recipientName: dmName),
                                tooltip: 'Email $dmName',
                              ),
                            if (dmLinkedin.isNotEmpty)
                              IconButton(
                                icon: Icon(Icons.open_in_new, color: AppTheme.textSecondary, size: 17),
                                onPressed: () => _openExternalUrl(dmLinkedin),
                                tooltip: 'LinkedIn',
                              ),
                          ],
                        ),
                      );
                    }),
                  ],
                  if (contactEmail.isEmpty && phone.isEmpty && decisionMakers.isEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(
                        'No public contact endpoints listed.',
                        style: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 12),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: (website.isEmpty && contactEmail.isEmpty)
          ? null
          : Container(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        decoration: BoxDecoration(
          color: AppTheme.darkCard,
          border: Border(top: BorderSide(color: AppTheme.darkBorder)),
        ),
        child: SafeArea(
          top: false,
          child: Row(
            children: [
              if (website.isNotEmpty) ...[
                Expanded(
                  child: SizedBox(
                    height: 46,
                    child: OutlinedButton.icon(
                      onPressed: () => _openExternalUrl(website),
                      icon: Icon(Icons.language, size: 16, color: AppTheme.textPrimary),
                      label: Text('WEBSITE', style: GoogleFonts.jetBrainsMono(fontSize: 11, color: AppTheme.textPrimary, fontWeight: FontWeight.bold)),
                      style: OutlinedButton.styleFrom(
                        side: BorderSide(color: AppTheme.darkBorder),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                  ),
                ),
                if (contactEmail.isNotEmpty) const SizedBox(width: 10),
              ],
              if (contactEmail.isNotEmpty)
                Expanded(
                  flex: 2,
                  child: SizedBox(
                    height: 46,
                    child: ElevatedButton.icon(
                      onPressed: () => _sendEmail(contactEmail),
                      icon: const Icon(Icons.mail_outline, size: 16, color: Colors.white),
                      label: Text('CONTACT LEAD', style: GoogleFonts.jetBrainsMono(fontSize: 11, color: Colors.white, fontWeight: FontWeight.bold)),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.gold,
                        foregroundColor: AppTheme.onLime,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TagChip extends StatelessWidget {
  final String text;
  final Color color;
  final Color? bg;

  const _TagChip(this.text, this.color, {this.bg});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg ?? AppTheme.darkSurface,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Text(
        text,
        style: GoogleFonts.jetBrainsMono(color: color, fontSize: 9.5, fontWeight: FontWeight.w700),
      ),
    );
  }
}

class _MetaItem extends StatelessWidget {
  final String label;
  final String value;

  const _MetaItem(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 8.5, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 3),
        Text(
          value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w600),
        ),
      ],
    );
  }
}

class _ContactRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final VoidCallback onTap;
  final VoidCallback onCopy;

  const _ContactRow({
    required this.icon,
    required this.label,
    required this.value,
    required this.onTap,
    required this.onCopy,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: AppTheme.darkSurface,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: AppTheme.darkBorder),
        ),
        child: Row(
          children: [
            Icon(icon, size: 16, color: AppTheme.textSecondary),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 9)),
                  Text(
                    value,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.inter(color: AppTheme.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ),
            IconButton(
              icon: Icon(Icons.copy, size: 15, color: AppTheme.textSecondary),
              onPressed: onCopy,
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
            ),
          ],
        ),
      ),
    );
  }
}

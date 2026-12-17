import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/providers/agent_provider.dart';
import '../../core/theme/app_theme.dart';
import '../billing/billing_view.dart';
import '../company/company_view.dart';
import '../huddle/huddle_landing_view.dart';
import '../ideation/ideation_view.dart';
import '../prospects/prospects_view.dart';
import '../terminal/terminal_view.dart';
import '../vault/document_vault_view.dart';
import '../vendors/vendor_marketplace_view.dart';

class _StarterPlaybook {
  final String title;
  final String summary;
  final String prompt;
  final List<String> tags;

  const _StarterPlaybook({
    required this.title,
    required this.summary,
    required this.prompt,
    required this.tags,
  });
}

const List<_StarterPlaybook> _starterPlaybooks = [
  _StarterPlaybook(
    title: 'Discover leads & outreach',
    summary: 'Find matching B2B prospects and draft a personalized email campaign.',
    prompt: '@leads @email Discover 5 SaaS prospects in Bangalore, save the best matches, and draft a personalized cold email campaign.',
    tags: ['leads', 'email'],
  ),
  _StarterPlaybook(
    title: 'Find vendors & prepare RFQ',
    summary: 'Search verified partners and prepare a structured quote request.',
    prompt: '@vendors Search verified CA & Legal vendors in India and prepare a quote request for annual statutory audit & GST compliance.',
    tags: ['vendors'],
  ),
  _StarterPlaybook(
    title: 'Audit fundraising readiness',
    summary: 'Review company verification, vault documents, and investor gaps.',
    prompt: '@company @vault Check my company verification status, audit my Secure Vault documents, and give me a step-by-step fundraising readiness checklist.',
    tags: ['company', 'vault'],
  ),
  _StarterPlaybook(
    title: 'Market brief & weekly plan',
    summary: 'Summarize market signals and schedule three prioritized execution tasks.',
    prompt: '@market @schedule Pull today\'s market & startup brief and add 3 concrete execution tasks to my schedule for this week.',
    tags: ['market', 'schedule'],
  ),
];

class AgentChatView extends ConsumerStatefulWidget {
  const AgentChatView({Key? key}) : super(key: key);

  @override
  ConsumerState<AgentChatView> createState() => _AgentChatViewState();
}

class _AgentChatViewState extends ConsumerState<AgentChatView> {
  final TextEditingController _inputController = TextEditingController();
  final ScrollController _scrollController = ScrollController();
  final FocusNode _focusNode = FocusNode();

  String? _mentionQuery;
  bool _pickerOpen = false;

  @override
  void dispose() {
    _inputController.dispose();
    _scrollController.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _handleInputChanged(String val) {
    final match = RegExp(r'(?:^|\s)@([a-zA-Z0-9_-]*)$').firstMatch(val);
    setState(() {
      _mentionQuery = match?.group(1);
    });
  }

  void _selectTagFromPicker(String tag) {
    final msg = ref.read(agentProvider.notifier).toggleTag(tag);
    if (msg != null && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(msg), backgroundColor: AppTheme.darkCard),
      );
    }
    if (_mentionQuery != null) {
      final replaced = _inputController.text.replaceFirst(RegExp(r'@([a-zA-Z0-9_-]*)$'), '@$tag ');
      _inputController.value = TextEditingValue(
        text: replaced,
        selection: TextSelection.collapsed(offset: replaced.length),
      );
    }
    setState(() {
      _mentionQuery = null;
      _pickerOpen = false;
    });
    _focusNode.requestFocus();
  }

  Future<void> _send([String? overrideText, List<String>? overrideTags]) async {
    final text = (overrideText ?? _inputController.text).trim();
    if (text.isEmpty) return;
    if (overrideText == null) {
      _inputController.clear();
    }
    setState(() {
      _mentionQuery = null;
      _pickerOpen = false;
    });
    _scrollToBottom();
    await ref.read(agentProvider.notifier).sendMessage(text, overrideTags: overrideTags);
    _scrollToBottom();
  }

  void _openRoute(String route) {
    final r = route.toLowerCase();
    Widget? dest;
    if (r.contains('billing')) {
      dest = const BillingView();
    } else if (r.contains('vendor')) {
      dest = const VendorMarketplaceView();
    } else if (r.contains('vault')) {
      dest = const DocumentVaultView();
    } else if (r.contains('prospect')) {
      dest = const ProspectsView();
    } else if (r.contains('company')) {
      dest = const MyCompanyView();
    } else if (r.contains('market')) {
      dest = const TerminalView();
    } else if (r.contains('huddle')) {
      dest = const HuddleLandingView();
    } else if (r.contains('fund')) {
      dest = const IdeationView();
    }
    if (dest != null) {
      Navigator.push(context, MaterialPageRoute(builder: (_) => dest!));
    }
  }

  void _showSessionsSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.darkCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => Consumer(
        builder: (context, ref, _) {
          final state = ref.watch(agentProvider);
          return SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(18, 16, 18, 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'CONVERSATION HISTORY',
                        style: GoogleFonts.jetBrainsMono(
                          color: AppTheme.textSecondary,
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 1.2,
                        ),
                      ),
                      TextButton.icon(
                        onPressed: () {
                          ref.read(agentProvider.notifier).startNewSession();
                          Navigator.pop(ctx);
                        },
                        icon: Icon(Icons.add, size: 16, color: AppTheme.textPrimary),
                        label: Text(
                          'New Chat',
                          style: GoogleFonts.inter(color: AppTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                  Divider(color: AppTheme.darkBorder),
                  if (state.sessions.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 28),
                      child: Center(
                        child: Text(
                          'No saved sessions yet.',
                          style: GoogleFonts.inter(color: AppTheme.textTertiary, fontSize: 13),
                        ),
                      ),
                    )
                  else
                    Flexible(
                      child: ListView.separated(
                        shrinkWrap: true,
                        itemCount: state.sessions.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 6),
                        itemBuilder: (_, idx) {
                          final s = state.sessions[idx];
                          final active = s.sessionId == state.sessionId;
                          return GestureDetector(
                            onTap: () async {
                              Navigator.pop(ctx);
                              await ref.read(agentProvider.notifier).openSession(s.sessionId);
                              _scrollToBottom();
                            },
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                              decoration: BoxDecoration(
                                color: active ? AppTheme.goldSoft : AppTheme.darkSurface,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: active ? AppTheme.darkBorder : AppTheme.darkBorder,
                                ),
                              ),
                              child: Row(
                                children: [
                                  Icon(Icons.chat_bubble_outline, size: 15, color: AppTheme.textSecondary),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          s.title,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: GoogleFonts.inter(
                                            color: AppTheme.textPrimary,
                                            fontSize: 13,
                                            fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          '${s.messageCount} messages',
                                          style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 10),
                                        ),
                                      ],
                                    ),
                                  ),
                                  IconButton(
                                    icon: Icon(Icons.delete_outline, size: 16, color: AppTheme.textTertiary),
                                    onPressed: () => ref.read(agentProvider.notifier).deleteSession(s.sessionId),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<AgentState>(agentProvider, (prev, next) {
      final prevLastLen = (prev != null && prev.messages.isNotEmpty) ? prev.messages.last.content.length : 0;
      final nextLastLen = next.messages.isNotEmpty ? next.messages.last.content.length : 0;
      if ((prev?.messages.length ?? 0) != next.messages.length || prevLastLen != nextLastLen) {
        _scrollToBottom();
      }
    });
    final state = ref.watch(agentProvider);
    final isMobile = MediaQuery.of(context).size.width < 800;
    final canPop = Navigator.of(context).canPop();

    final showTagPicker = _pickerOpen || _mentionQuery != null;
    final query = (_mentionQuery ?? '').toLowerCase().trim();
    final filteredTags = query.isEmpty
        ? state.tagsCatalog
        : state.tagsCatalog
            .where((t) =>
                t.tag.toLowerCase().contains(query) ||
                t.title.toLowerCase().contains(query) ||
                t.description.toLowerCase().contains(query))
            .toList();

    final bgCol = AppTheme.bg(context);
    final surfaceCol = AppTheme.surface(context);
    final borderCol = AppTheme.border(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final mutedCol = AppTheme.mutedColor(context);

    return Scaffold(
      backgroundColor: bgCol,
      appBar: AppBar(
        backgroundColor: bgCol,
        elevation: 0,
        automaticallyImplyLeading: false,
        leadingWidth: (canPop || isMobile) ? 62 : 0,
        leading: canPop
            ? Center(
                child: GestureDetector(
                  onTap: () => Navigator.of(context).pop(),
                  child: Container(
                    width: 40,
                    height: 40,
                    margin: const EdgeInsets.only(left: 12),
                    decoration: BoxDecoration(
                      color: surfaceCol,
                      shape: BoxShape.circle,
                      border: Border.all(color: borderCol),
                    ),
                    child: Icon(Icons.chevron_left_rounded, color: titleCol, size: 22),
                  ),
                ),
              )
            : (isMobile ? const SizedBox.shrink() : null),
        titleSpacing: (canPop || isMobile) ? 8 : 20,
        title: Row(
          children: [
            Container(
              width: 34,
              height: 34,
              decoration: const BoxDecoration(
                color: AppTheme.limeVolt,
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.smart_toy_rounded, color: AppTheme.onLime, size: 17),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'FounderHQ Agent',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.plusJakartaSans(
                      color: titleCol,
                      fontSize: 16.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  Row(
                    children: [
                      Container(
                        width: 6,
                        height: 6,
                        decoration: const BoxDecoration(
                          color: AppTheme.emerald,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 5),
                      Text(
                        state.isPro
                            ? 'Online · ${state.callCredits.toStringAsFixed(0)} credits'
                            : 'Online · ${state.usage.turnsUsed}/${state.usage.turnsLimit ?? 15} turns',
                        style: GoogleFonts.plusJakartaSans(
                          color: mutedCol,
                          fontSize: 11,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          GestureDetector(
            onTap: () => _showSessionsSheet(context),
            child: Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: surfaceCol,
                shape: BoxShape.circle,
                border: Border.all(color: borderCol),
              ),
              child: Icon(Icons.history_rounded, color: bodyCol, size: 18),
            ),
          ),
          const SizedBox(width: 8),
          GestureDetector(
            onTap: () => ref.read(agentProvider.notifier).startNewSession(),
            child: Container(
              width: 38,
              height: 38,
              margin: const EdgeInsets.only(right: 12),
              decoration: BoxDecoration(
                color: surfaceCol,
                shape: BoxShape.circle,
                border: Border.all(color: borderCol),
              ),
              child: Icon(Icons.add_rounded, color: titleCol, size: 20),
            ),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Column(
          children: [
            Divider(color: borderCol, height: 1),

            // Message Thread / Starter State
            Expanded(
              child: state.catalogLoading && state.messages.isEmpty
                  ? Center(child: CircularProgressIndicator(color: AppTheme.gold))
                  : state.messages.isEmpty
                      ? _buildEmptyState(state)
                      : ListView.builder(
                          controller: _scrollController,
                          padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
                          itemCount: state.messages.length,
                          itemBuilder: (context, index) {
                            return _buildMessageBubble(state.messages[index], state.busyActionId);
                          },
                        ),
            ),

            // Inline @Tag Picker Panel
            if (showTagPicker && filteredTags.isNotEmpty)
              Container(
                constraints: const BoxConstraints(maxHeight: 210),
                margin: const EdgeInsets.fromLTRB(14, 0, 14, 8),
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 8, 8, 6),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'ATTACH @TAG CAPABILITY',
                            style: GoogleFonts.jetBrainsMono(
                              fontSize: 9.5,
                              color: AppTheme.textTertiary,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          GestureDetector(
                            onTap: () => setState(() {
                              _pickerOpen = false;
                              _mentionQuery = null;
                            }),
                            child: Icon(Icons.close, size: 15, color: AppTheme.textTertiary),
                          ),
                        ],
                      ),
                    ),
                    Divider(color: AppTheme.darkBorder, height: 1),
                    Flexible(
                      child: ListView.builder(
                        shrinkWrap: true,
                        itemCount: filteredTags.length,
                        itemBuilder: (ctx, i) {
                          final t = filteredTags[i];
                          final selected = state.selectedTags.contains(t.tag);
                          return InkWell(
                            onTap: () => _selectTagFromPicker(t.tag),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                              child: Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: selected ? AppTheme.goldSoft : AppTheme.darkSurface,
                                      borderRadius: BorderRadius.circular(8),
                                      border: Border.all(color: selected ? AppTheme.darkBorder : AppTheme.darkBorder),
                                    ),
                                    child: Text(
                                      '@${t.tag}',
                                      style: GoogleFonts.jetBrainsMono(
                                        color: Colors.white,
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Text(
                                      t.title.isNotEmpty ? t.title : t.description,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
                                    ),
                                  ),
                                  if (t.tier == 'pro')
                                    Text(
                                      'PRO',
                                      style: GoogleFonts.jetBrainsMono(
                                        color: AppTheme.emerald,
                                        fontSize: 9,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                  ],
                ),
              ),

            // Composer Area matching Screen 2 pill composer + Lime circular send button
            Container(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 14),
              decoration: BoxDecoration(
                color: AppTheme.bg(context),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (state.selectedTags.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: state.selectedTags.map((tag) {
                          return GestureDetector(
                            onTap: () => ref.read(agentProvider.notifier).toggleTag(tag),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
                              decoration: BoxDecoration(
                                color: AppTheme.card(context),
                                borderRadius: BorderRadius.circular(999),
                                border: Border.all(color: AppTheme.border(context)),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    '@$tag',
                                    style: GoogleFonts.plusJakartaSans(
                                      color: AppTheme.accent(context),
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(width: 5),
                                  Icon(Icons.close, size: 12, color: AppTheme.bodyColor(context)),
                                ],
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ),
                  Container(
                    padding: const EdgeInsets.fromLTRB(6, 5, 6, 5),
                    decoration: BoxDecoration(
                      color: AppTheme.card(context),
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: AppTheme.border(context)),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        GestureDetector(
                          onTap: () => setState(() => _pickerOpen = !_pickerOpen),
                          child: Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              color: _pickerOpen ? AppTheme.limeVolt : AppTheme.surface(context),
                              shape: BoxShape.circle,
                            ),
                            child: Icon(
                              Icons.add_rounded,
                              size: 20,
                              color: _pickerOpen ? AppTheme.onLime : AppTheme.titleColor(context),
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: _inputController,
                            focusNode: _focusNode,
                            onChanged: _handleInputChanged,
                            minLines: 1,
                            maxLines: 4,
                            style: GoogleFonts.plusJakartaSans(color: AppTheme.titleColor(context), fontSize: 13.5),
                            decoration: InputDecoration(
                              hintText: 'Type message here...',
                              hintStyle: GoogleFonts.plusJakartaSans(color: AppTheme.mutedColor(context), fontSize: 13.5),
                              border: InputBorder.none,
                              isDense: true,
                              contentPadding: const EdgeInsets.symmetric(vertical: 10),
                            ),
                            onSubmitted: (_) => _send(),
                          ),
                        ),
                        const SizedBox(width: 8),
                        GestureDetector(
                          onTap: state.sending ? null : () => _send(),
                          child: Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              color: state.sending ? AppTheme.surface(context) : AppTheme.limeVolt,
                              shape: BoxShape.circle,
                            ),
                            child: state.sending
                                ? Padding(
                                    padding: const EdgeInsets.all(11),
                                    child: CircularProgressIndicator(strokeWidth: 2, color: AppTheme.accent(context)),
                                  )
                                : const Icon(Icons.send_rounded, size: 17, color: AppTheme.onLime),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyState(AgentState state) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 28, 18, 24),
      children: [
        Center(
          child: Container(
            width: 54,
            height: 54,
            decoration: BoxDecoration(
              color: AppTheme.goldSoft,
              shape: BoxShape.circle,
              border: Border.all(color: AppTheme.darkBorder),
            ),
            child: const Icon(Icons.auto_awesome, color: Colors.white, size: 24),
          ),
        ),
        const SizedBox(height: 14),
        Text(
          'What can we execute today?',
          textAlign: TextAlign.center,
          style: GoogleFonts.outfit(
            color: AppTheme.textPrimary,
            fontSize: 21,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Type @leads, @vendors, @vault, @company, @market, or pick a playbook below.',
          textAlign: TextAlign.center,
          style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 13),
        ),
        const SizedBox(height: 22),
        ..._starterPlaybooks.map((pb) {
          return GestureDetector(
            onTap: () {
              final allowed = state.isPro ? pb.tags : pb.tags.take(1).toList();
              _send(pb.prompt, allowed);
            },
            child: Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(15),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: pb.tags
                              .map((t) => Container(
                                    margin: const EdgeInsets.only(right: 6, bottom: 6),
                                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: AppTheme.darkSurface,
                                      borderRadius: BorderRadius.circular(6),
                                      border: Border.all(color: AppTheme.darkBorder),
                                    ),
                                    child: Text(
                                      '@$t',
                                      style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 9.5, fontWeight: FontWeight.w600),
                                    ),
                                  ))
                              .toList(),
                        ),
                        Text(
                          pb.title,
                          style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 15, fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          pb.summary,
                          style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Icon(Icons.arrow_forward_ios, size: 13, color: AppTheme.textTertiary),
                ],
              ),
            ),
          );
        }),
      ],
    );
  }

  Widget _buildMessageBubble(AgentMessage msg, String? busyActionId) {
    final isUser = msg.role == 'user';
    return Align(
      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: 14),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.88),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: isUser ? AppTheme.darkSurface : AppTheme.darkCard,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: isUser ? AppTheme.darkBorder : AppTheme.darkBorder,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (msg.tags.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  children: msg.tags
                      .map((t) => Container(
                            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                            decoration: BoxDecoration(
                              color: AppTheme.goldSoft,
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              '@$t',
                              style: GoogleFonts.jetBrainsMono(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w700),
                            ),
                          ))
                      .toList(),
                ),
              ),

            if (msg.toolUses.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: msg.toolUses.map((tu) {
                    return Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: AppTheme.darkSurface,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppTheme.darkBorder),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            tu.succeeded ? Icons.check_circle_outline : Icons.error_outline,
                            size: 12,
                            color: tu.succeeded ? AppTheme.emerald : AppTheme.roseRed,
                          ),
                          const SizedBox(width: 5),
                          Text(
                            tu.name,
                            style: GoogleFonts.jetBrainsMono(color: AppTheme.textSecondary, fontSize: 10),
                          ),
                        ],
                      ),
                    );
                  }).toList(),
                ),
              ),

            if (msg.isStreaming && msg.statusText != null && msg.statusText!.isNotEmpty)
              Padding(
                padding: EdgeInsets.only(bottom: msg.content.isNotEmpty ? 8 : 0),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SizedBox(
                      width: 12,
                      height: 12,
                      child: CircularProgressIndicator(strokeWidth: 1.8, color: AppTheme.gold),
                    ),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(
                        msg.statusText!,
                        style: GoogleFonts.jetBrainsMono(
                          color: AppTheme.textSecondary,
                          fontSize: 11,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

            if (msg.content.isNotEmpty)
              SelectableText(
                msg.isStreaming ? '${msg.content} ▍' : msg.content,
                style: GoogleFonts.inter(
                  color: AppTheme.textPrimary,
                  fontSize: 13.5,
                  height: 1.5,
                ),
              ),

            // Pending Actions (Confirm / Cancel)
            ...msg.pendingActions.map((pa) => _buildActionCard(pa, busyActionId)),

            // Deep Links / Next Steps
            if (msg.nextSteps.isNotEmpty) ...[
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: msg.nextSteps.map((step) {
                  return GestureDetector(
                    onTap: () => _openRoute(step.route),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: AppTheme.darkSurface,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppTheme.darkBorder),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            step.label,
                            style: GoogleFonts.jetBrainsMono(color: AppTheme.textPrimary, fontSize: 10.5, fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(width: 5),
                          Icon(Icons.open_in_new, size: 11, color: AppTheme.textSecondary),
                        ],
                      ),
                    ),
                  );
                }).toList(),
              ),
            ],

            // Upgrade Prompt
            if (msg.upgradePrompt != null) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppTheme.darkSurface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      msg.upgradePrompt!.title,
                      style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      msg.upgradePrompt!.message,
                      style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12),
                    ),
                    const SizedBox(height: 10),
                    ElevatedButton(
                      onPressed: () => _openRoute(msg.upgradePrompt!.ctaRoute),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.limeVolt,
                        foregroundColor: AppTheme.onLime,
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                      ),
                      child: Text(
                        msg.upgradePrompt!.ctaLabel,
                        style: GoogleFonts.plusJakartaSans(fontSize: 12, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildActionCard(AgentPendingAction pa, String? busyActionId) {
    final isBusy = busyActionId == pa.actionId;
    final isPending = pa.status == 'pending';
    final isExecuted = pa.status == 'executed';

    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppTheme.darkSurface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: isExecuted ? AppTheme.emerald.withOpacity(0.45) : AppTheme.darkBorder,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  pa.title,
                  style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 13.5, fontWeight: FontWeight.w700),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: isExecuted
                      ? AppTheme.emerald.withOpacity(0.14)
                      : isPending
                          ? AppTheme.goldSoft
                          : AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  pa.status.toUpperCase(),
                  style: GoogleFonts.jetBrainsMono(
                    color: isExecuted ? AppTheme.emerald : AppTheme.textSecondary,
                    fontSize: 9.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          if (pa.summary.isNotEmpty) ...[
            const SizedBox(height: 5),
            Text(pa.summary, style: GoogleFonts.inter(color: AppTheme.textSecondary, fontSize: 12)),
          ],
          if (pa.estimatedCredits > 0) ...[
            const SizedBox(height: 6),
            Text(
              'Estimated cost: ${pa.estimatedCredits.toStringAsFixed(1)} credits',
              style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 10),
            ),
          ],
          if (isPending) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: ElevatedButton(
                    onPressed: isBusy
                        ? null
                        : () async {
                            final err = await ref.read(agentProvider.notifier).confirmAction(pa);
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text(err ?? '${pa.title} executed.'),
                                  backgroundColor: err != null ? AppTheme.roseRed : AppTheme.emerald,
                                ),
                              );
                            }
                          },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.limeVolt,
                      foregroundColor: AppTheme.onLime,
                      padding: const EdgeInsets.symmetric(vertical: 11),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                    ),
                    child: Text(
                      isBusy ? 'Running...' : 'Confirm & Run',
                      style: GoogleFonts.plusJakartaSans(fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                OutlinedButton(
                  onPressed: isBusy
                      ? null
                      : () async {
                          await ref.read(agentProvider.notifier).cancelAction(pa);
                        },
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppTheme.textSecondary,
                    side: BorderSide(color: AppTheme.darkBorder),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  child: Text('CANCEL', style: GoogleFonts.jetBrainsMono(fontSize: 10.5, fontWeight: FontWeight.w600)),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

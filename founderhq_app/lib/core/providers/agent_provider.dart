import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../api_client.dart';

class AgentTag {
  final String tag;
  final String label;
  final String title;
  final String description;
  final String tier;
  final String route;
  final List<String> samplePrompts;

  const AgentTag({
    required this.tag,
    required this.label,
    required this.title,
    required this.description,
    required this.tier,
    required this.route,
    required this.samplePrompts,
  });

  factory AgentTag.fromJson(Map<String, dynamic> json) {
    return AgentTag(
      tag: (json['tag'] ?? '').toString(),
      label: (json['label'] ?? json['tag'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      tier: (json['tier'] ?? 'free').toString(),
      route: (json['route'] ?? '').toString(),
      samplePrompts: (json['sample_prompts'] as List<dynamic>? ?? const [])
          .map((e) => e.toString())
          .toList(),
    );
  }
}

class AgentToolUse {
  final String name;
  final bool succeeded;
  final String? detail;

  const AgentToolUse({
    required this.name,
    required this.succeeded,
    this.detail,
  });

  factory AgentToolUse.fromJson(Map<String, dynamic> json) {
    return AgentToolUse(
      name: (json['name'] ?? '').toString(),
      succeeded: json['succeeded'] == true,
      detail: json['detail']?.toString(),
    );
  }
}

class AgentPendingAction {
  final String actionId;
  final String tag;
  final String toolName;
  final String title;
  final String summary;
  final String targetRoute;
  final double estimatedCredits;
  final Map<String, dynamic> payload;
  final String status; // pending | executed | cancelled | failed
  final Map<String, dynamic>? result;
  final String? error;

  const AgentPendingAction({
    required this.actionId,
    required this.tag,
    required this.toolName,
    required this.title,
    required this.summary,
    required this.targetRoute,
    required this.estimatedCredits,
    required this.payload,
    required this.status,
    this.result,
    this.error,
  });

  factory AgentPendingAction.fromJson(Map<String, dynamic> json) {
    return AgentPendingAction(
      actionId: (json['action_id'] ?? '').toString(),
      tag: (json['tag'] ?? '').toString(),
      toolName: (json['tool_name'] ?? '').toString(),
      title: (json['title'] ?? 'Pending Action').toString(),
      summary: (json['summary'] ?? '').toString(),
      targetRoute: (json['target_route'] ?? '').toString(),
      estimatedCredits: (json['estimated_credits'] as num?)?.toDouble() ?? 0.0,
      payload: Map<String, dynamic>.from(json['payload'] as Map? ?? const {}),
      status: (json['status'] ?? 'pending').toString(),
      result: json['result'] is Map ? Map<String, dynamic>.from(json['result'] as Map) : null,
      error: json['error']?.toString(),
    );
  }

  AgentPendingAction copyWith({
    String? status,
    Map<String, dynamic>? result,
    String? error,
  }) {
    return AgentPendingAction(
      actionId: actionId,
      tag: tag,
      toolName: toolName,
      title: title,
      summary: summary,
      targetRoute: targetRoute,
      estimatedCredits: estimatedCredits,
      payload: payload,
      status: status ?? this.status,
      result: result ?? this.result,
      error: error ?? this.error,
    );
  }
}

class AgentDeepLink {
  final String route;
  final String label;

  const AgentDeepLink({required this.route, required this.label});

  factory AgentDeepLink.fromJson(Map<String, dynamic> json) {
    return AgentDeepLink(
      route: (json['route'] ?? '').toString(),
      label: (json['label'] ?? 'Open').toString(),
    );
  }
}

class AgentUpgradePrompt {
  final String title;
  final String message;
  final String ctaRoute;
  final String ctaLabel;

  const AgentUpgradePrompt({
    required this.title,
    required this.message,
    required this.ctaRoute,
    required this.ctaLabel,
  });

  factory AgentUpgradePrompt.fromJson(Map<String, dynamic> json) {
    return AgentUpgradePrompt(
      title: (json['title'] ?? 'Upgrade to FounderHQ Pro').toString(),
      message: (json['message'] ?? '').toString(),
      ctaRoute: (json['cta_route'] ?? '/billing').toString(),
      ctaLabel: (json['cta_label'] ?? 'View Pro Plans').toString(),
    );
  }
}

class AgentMessage {
  final String id;
  final String role; // user | assistant
  final String content;
  final List<String> tags;
  final List<AgentToolUse> toolUses;
  final List<AgentPendingAction> pendingActions;
  final List<AgentDeepLink> nextSteps;
  final AgentUpgradePrompt? upgradePrompt;
  final bool isStreaming;
  final String? statusText;

  const AgentMessage({
    required this.id,
    required this.role,
    required this.content,
    this.tags = const [],
    this.toolUses = const [],
    this.pendingActions = const [],
    this.nextSteps = const [],
    this.upgradePrompt,
    this.isStreaming = false,
    this.statusText,
  });

  factory AgentMessage.fromJson(Map<String, dynamic> json) {
    return AgentMessage(
      id: (json['id'] ?? '${DateTime.now().microsecondsSinceEpoch}').toString(),
      role: (json['role'] ?? 'assistant').toString(),
      content: (json['content'] ?? '').toString(),
      tags: (json['tags'] as List<dynamic>? ?? const []).map((e) => e.toString()).toList(),
      toolUses: (json['tool_uses'] as List<dynamic>? ?? const [])
          .whereType<Map>()
          .map((e) => AgentToolUse.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      pendingActions: (json['pending_actions'] as List<dynamic>? ?? const [])
          .whereType<Map>()
          .map((e) => AgentPendingAction.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      nextSteps: (json['next_steps'] as List<dynamic>? ?? json['deep_links'] as List<dynamic>? ?? const [])
          .whereType<Map>()
          .map((e) => AgentDeepLink.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      upgradePrompt: json['upgrade_prompt'] is Map
          ? AgentUpgradePrompt.fromJson(Map<String, dynamic>.from(json['upgrade_prompt'] as Map))
          : null,
    );
  }

  AgentMessage copyWith({
    String? id,
    String? content,
    List<String>? tags,
    List<AgentToolUse>? toolUses,
    List<AgentPendingAction>? pendingActions,
    List<AgentDeepLink>? nextSteps,
    AgentUpgradePrompt? upgradePrompt,
    bool? isStreaming,
    String? statusText,
    bool clearStatusText = false,
  }) {
    return AgentMessage(
      id: id ?? this.id,
      role: role,
      content: content ?? this.content,
      tags: tags ?? this.tags,
      toolUses: toolUses ?? this.toolUses,
      pendingActions: pendingActions ?? this.pendingActions,
      nextSteps: nextSteps ?? this.nextSteps,
      upgradePrompt: upgradePrompt ?? this.upgradePrompt,
      isStreaming: isStreaming ?? this.isStreaming,
      statusText: clearStatusText ? null : (statusText ?? this.statusText),
    );
  }
}

class AgentSessionSummary {
  final String sessionId;
  final String title;
  final List<String> selectedTags;
  final int messageCount;
  final String? updatedAt;

  const AgentSessionSummary({
    required this.sessionId,
    required this.title,
    required this.selectedTags,
    required this.messageCount,
    this.updatedAt,
  });

  factory AgentSessionSummary.fromJson(Map<String, dynamic> json) {
    return AgentSessionSummary(
      sessionId: (json['session_id'] ?? '').toString(),
      title: (json['title'] ?? 'Untitled chat').toString(),
      selectedTags: (json['selected_tags'] as List<dynamic>? ?? const []).map((e) => e.toString()).toList(),
      messageCount: (json['message_count'] as num?)?.toInt() ?? 0,
      updatedAt: json['updated_at']?.toString(),
    );
  }
}

class AgentUsage {
  final int turnsUsed;
  final int? turnsLimit;
  final int toolExecutions;
  final double creditsSpent;

  const AgentUsage({
    this.turnsUsed = 0,
    this.turnsLimit = 15,
    this.toolExecutions = 0,
    this.creditsSpent = 0.0,
  });

  factory AgentUsage.fromJson(Map<String, dynamic> json) {
    return AgentUsage(
      turnsUsed: (json['turns_used'] as num?)?.toInt() ?? 0,
      turnsLimit: (json['turns_limit'] as num?)?.toInt(),
      toolExecutions: (json['tool_executions'] as num?)?.toInt() ?? 0,
      creditsSpent: (json['credits_spent'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class AgentState {
  final bool catalogLoading;
  final bool sending;
  final String? busyActionId;
  final String? error;
  final List<AgentTag> tagsCatalog;
  final bool isPro;
  final double callCredits;
  final AgentUsage usage;
  final List<AgentSessionSummary> sessions;
  final String? sessionId;
  final List<String> selectedTags;
  final List<AgentMessage> messages;

  const AgentState({
    this.catalogLoading = true,
    this.sending = false,
    this.busyActionId,
    this.error,
    this.tagsCatalog = const [],
    this.isPro = false,
    this.callCredits = 0.0,
    this.usage = const AgentUsage(),
    this.sessions = const [],
    this.sessionId,
    this.selectedTags = const [],
    this.messages = const [],
  });

  AgentState copyWith({
    bool? catalogLoading,
    bool? sending,
    String? busyActionId,
    bool clearBusyAction = false,
    String? error,
    bool clearError = false,
    List<AgentTag>? tagsCatalog,
    bool? isPro,
    double? callCredits,
    AgentUsage? usage,
    List<AgentSessionSummary>? sessions,
    String? sessionId,
    bool clearSessionId = false,
    List<String>? selectedTags,
    List<AgentMessage>? messages,
  }) {
    return AgentState(
      catalogLoading: catalogLoading ?? this.catalogLoading,
      sending: sending ?? this.sending,
      busyActionId: clearBusyAction ? null : (busyActionId ?? this.busyActionId),
      error: clearError ? null : (error ?? this.error),
      tagsCatalog: tagsCatalog ?? this.tagsCatalog,
      isPro: isPro ?? this.isPro,
      callCredits: callCredits ?? this.callCredits,
      usage: usage ?? this.usage,
      sessions: sessions ?? this.sessions,
      sessionId: clearSessionId ? null : (sessionId ?? this.sessionId),
      selectedTags: selectedTags ?? this.selectedTags,
      messages: messages ?? this.messages,
    );
  }
}

class AgentNotifier extends Notifier<AgentState> {
  @override
  AgentState build() {
    Future.microtask(loadBootstrap);
    return const AgentState();
  }

  Future<void> loadBootstrap() async {
    state = state.copyWith(catalogLoading: true, clearError: true);
    try {
      final client = ref.read(apiClientProvider);
      final results = await Future.wait([
        client.dio.get('/api/v1/agent/catalog'),
        client.dio.get('/api/v1/agent/sessions').catchError((_) => Response(
              requestOptions: RequestOptions(path: '/api/v1/agent/sessions'),
              data: {'sessions': []},
            )),
      ]);

      final cat = Map<String, dynamic>.from(results[0].data as Map? ?? const {});
      final sess = Map<String, dynamic>.from(results[1].data as Map? ?? const {});

      state = state.copyWith(
        catalogLoading: false,
        tagsCatalog: (cat['tags'] as List<dynamic>? ?? const [])
            .whereType<Map>()
            .map((e) => AgentTag.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
        isPro: cat['is_pro'] == true,
        callCredits: (cat['call_credits'] as num?)?.toDouble() ?? 0.0,
        usage: cat['usage'] is Map
            ? AgentUsage.fromJson(Map<String, dynamic>.from(cat['usage'] as Map))
            : const AgentUsage(),
        sessions: (sess['sessions'] as List<dynamic>? ?? const [])
            .whereType<Map>()
            .map((e) => AgentSessionSummary.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
      );
    } on DioException catch (e) {
      final detail = e.response?.data is Map ? (e.response?.data['detail'] ?? e.message) : e.message;
      state = state.copyWith(
        catalogLoading: false,
        error: detail?.toString() ?? 'Could not load FounderHQ Agent.',
      );
    } catch (e) {
      state = state.copyWith(catalogLoading: false, error: e.toString());
    }
  }

  void startNewSession() {
    state = state.copyWith(
      clearSessionId: true,
      messages: const [],
      selectedTags: const [],
      clearError: true,
    );
  }

  String? toggleTag(String tag) {
    final current = List<String>.from(state.selectedTags);
    if (current.contains(tag)) {
      current.remove(tag);
      state = state.copyWith(selectedTags: current);
      return null;
    }
    if (!state.isPro && current.isNotEmpty) {
      state = state.copyWith(selectedTags: [tag]);
      return 'Free plan supports 1 @tag per prompt. Upgrade to Pro to chain multiple features.';
    }
    current.add(tag);
    state = state.copyWith(selectedTags: current);
    return null;
  }

  Future<bool> openSession(String sessionId) async {
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.get('/api/v1/agent/sessions/$sessionId');
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      final sess = data['session'] as Map?;
      if (sess == null) return false;
      state = state.copyWith(
        sessionId: (sess['session_id'] ?? sessionId).toString(),
        selectedTags: (sess['selected_tags'] as List<dynamic>? ?? const []).map((e) => e.toString()).toList(),
        messages: (sess['messages'] as List<dynamic>? ?? const [])
            .whereType<Map>()
            .map((e) => AgentMessage.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
        clearError: true,
      );
      return true;
    } catch (e) {
      state = state.copyWith(error: 'Could not load conversation.');
      return false;
    }
  }

  Future<void> deleteSession(String sessionId) async {
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.delete('/api/v1/agent/sessions/$sessionId');
      final remaining = state.sessions.where((s) => s.sessionId != sessionId).toList();
      state = state.copyWith(sessions: remaining);
      if (state.sessionId == sessionId) {
        startNewSession();
      }
    } catch (_) {}
  }

  Future<void> sendMessage(String rawText, {List<String>? overrideTags}) async {
    final text = rawText.trim();
    if (text.isEmpty || state.sending) return;

    final inlineMatches = RegExp(r'@([a-zA-Z0-9_-]+)').allMatches(text);
    final inlineTags = inlineMatches.map((m) => m.group(1)!.toLowerCase()).toList();
    final validTagSet = state.tagsCatalog.map((t) => t.tag).toSet();
    final combinedTags = <String>{
      ...(overrideTags ?? state.selectedTags),
      ...inlineTags,
    }.where((t) => validTagSet.isEmpty || validTagSet.contains(t)).toList();

    final userMsg = AgentMessage(
      id: 'u-${DateTime.now().millisecondsSinceEpoch}',
      role: 'user',
      content: text,
      tags: combinedTags,
    );
    final streamId = 'a-${DateTime.now().millisecondsSinceEpoch + 1}';
    final placeholderAssistant = AgentMessage(
      id: streamId,
      role: 'assistant',
      content: '',
      tags: combinedTags,
      isStreaming: true,
      statusText: combinedTags.isNotEmpty ? 'Analyzing workspace tools...' : 'Thinking...',
    );

    final nextHistory = [...state.messages, userMsg];
    state = state.copyWith(
      messages: [...nextHistory, placeholderAssistant],
      sending: true,
      clearError: true,
    );

    void updateLiveAssistant(AgentMessage Function(AgentMessage m) updater) {
      state = state.copyWith(
        messages: state.messages.map((m) => m.id == streamId ? updater(m) : m).toList(),
      );
    }

    try {
      final client = ref.read(apiClientProvider);
      final resp = await client.dio.post<ResponseBody>(
        '/api/v1/agent/chat/stream',
        data: {
          'session_id': state.sessionId,
          'tags': combinedTags,
          'messages': nextHistory.map((m) => {'role': m.role, 'content': m.content}).toList(),
        },
        options: Options(
          responseType: ResponseType.stream,
          receiveTimeout: const Duration(minutes: 3),
          headers: const {'Accept': 'text/event-stream'},
        ),
      );

      final bodyStream = resp.data?.stream;
      if (bodyStream == null) {
        throw Exception('Empty agent stream response.');
      }

      var receivedDone = false;
      final lineStream = bodyStream
          .cast<List<int>>()
          .transform(utf8.decoder)
          .transform(const LineSplitter());

      await for (final rawLine in lineStream) {
        final line = rawLine.trim();
        if (line.isEmpty || !line.startsWith('data:')) continue;
        final payload = line.substring(5).trim();
        if (payload.isEmpty || payload == '[DONE]') continue;

        Map<String, dynamic> ev;
        try {
          final decoded = jsonDecode(payload);
          if (decoded is! Map) continue;
          ev = Map<String, dynamic>.from(decoded);
        } catch (_) {
          continue;
        }

        final type = (ev['type'] ?? '').toString();
        if (type == 'status') {
          updateLiveAssistant(
            (m) => m.copyWith(statusText: (ev['message'] ?? 'Working...').toString()),
          );
        } else if (type == 'tool_start') {
          final toolName = (ev['name'] ?? 'tool').toString();
          updateLiveAssistant(
            (m) => m.copyWith(statusText: m.statusText ?? 'Running $toolName...'),
          );
        } else if (type == 'tool_done') {
          final tu = AgentToolUse.fromJson(ev);
          updateLiveAssistant((m) => m.copyWith(toolUses: [...m.toolUses, tu]));
        } else if (type == 'token') {
          final delta = (ev['text'] ?? '').toString();
          if (delta.isEmpty) continue;
          updateLiveAssistant(
            (m) => m.copyWith(content: '${m.content}$delta', clearStatusText: true),
          );
        } else if (type == 'done') {
          receivedDone = true;
          final activeTags = (ev['active_tags'] as List<dynamic>?)
                  ?.map((e) => e.toString())
                  .toList() ??
              combinedTags;
          updateLiveAssistant(
            (m) => m.copyWith(
              content: (ev['reply'] ?? m.content).toString(),
              tags: activeTags,
              toolUses: (ev['tool_uses'] as List<dynamic>? ?? const [])
                  .whereType<Map>()
                  .map((e) => AgentToolUse.fromJson(Map<String, dynamic>.from(e)))
                  .toList(),
              pendingActions: (ev['pending_actions'] as List<dynamic>? ?? const [])
                  .whereType<Map>()
                  .map((e) => AgentPendingAction.fromJson(Map<String, dynamic>.from(e)))
                  .toList(),
              nextSteps: (ev['deep_links'] as List<dynamic>? ?? const [])
                  .whereType<Map>()
                  .map((e) => AgentDeepLink.fromJson(Map<String, dynamic>.from(e)))
                  .toList(),
              upgradePrompt: ev['upgrade_prompt'] is Map
                  ? AgentUpgradePrompt.fromJson(Map<String, dynamic>.from(ev['upgrade_prompt'] as Map))
                  : null,
              isStreaming: false,
              clearStatusText: true,
            ),
          );
          state = state.copyWith(
            sending: false,
            sessionId: ev['session_id']?.toString() ?? state.sessionId,
            selectedTags: activeTags,
            usage: ev['usage'] is Map
                ? AgentUsage.fromJson(Map<String, dynamic>.from(ev['usage'] as Map))
                : state.usage,
          );
        } else if (type == 'error') {
          throw Exception((ev['detail'] ?? 'Agent execution failed.').toString());
        }
      }

      if (!receivedDone) {
        updateLiveAssistant((m) => m.copyWith(isStreaming: false, clearStatusText: true));
        state = state.copyWith(sending: false);
      }

      // Refresh session list quietly
      client.dio.get('/api/v1/agent/sessions').then((sRes) {
        final sMap = Map<String, dynamic>.from(sRes.data as Map? ?? const {});
        state = state.copyWith(
          sessions: (sMap['sessions'] as List<dynamic>? ?? const [])
              .whereType<Map>()
              .map((e) => AgentSessionSummary.fromJson(Map<String, dynamic>.from(e)))
              .toList(),
        );
      }).catchError((_) {});
    } on DioException catch (e) {
      String msg = e.message ?? 'Agent execution failed.';
      final errData = e.response?.data;
      if (errData is Map) {
        msg = (errData['detail'] ?? msg).toString();
      } else if (errData is ResponseBody) {
        try {
          final raw = await utf8.decodeStream(errData.stream.cast<List<int>>());
          final decoded = jsonDecode(raw);
          if (decoded is Map && decoded['detail'] != null) {
            msg = decoded['detail'].toString();
          } else if (raw.trim().isNotEmpty) {
            msg = raw.trim();
          }
        } catch (_) {}
      }
      final lower = msg.toLowerCase();
      updateLiveAssistant(
        (m) => m.copyWith(
          id: 'err-${DateTime.now().millisecondsSinceEpoch}',
          content: m.content.isNotEmpty ? '${m.content}\n\n$msg' : msg,
          isStreaming: false,
          clearStatusText: true,
          upgradePrompt: (lower.contains('upgrade') || lower.contains('limit'))
              ? AgentUpgradePrompt(
                  title: 'Upgrade to FounderHQ Pro',
                  message: msg,
                  ctaRoute: '/billing',
                  ctaLabel: 'View Pro Plans',
                )
              : null,
        ),
      );
      state = state.copyWith(sending: false, error: msg);
    } catch (e) {
      final msg = e.toString().replaceFirst('Exception: ', '');
      updateLiveAssistant(
        (m) => m.copyWith(
          id: 'err-${DateTime.now().millisecondsSinceEpoch}',
          content: m.content.isNotEmpty ? '${m.content}\n\n$msg' : msg,
          isStreaming: false,
          clearStatusText: true,
        ),
      );
      state = state.copyWith(sending: false, error: msg);
    }
  }

  Future<String?> confirmAction(AgentPendingAction action) async {
    state = state.copyWith(busyActionId: action.actionId);
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post(
        '/api/v1/agent/actions/${action.actionId}/confirm',
        data: {},
        options: Options(receiveTimeout: const Duration(seconds: 120)),
      );
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      final updatedMap = data['action'] is Map ? Map<String, dynamic>.from(data['action'] as Map) : null;
      final updatedAction = updatedMap != null
          ? AgentPendingAction.fromJson(updatedMap).copyWith(status: 'executed')
          : action.copyWith(
              status: 'executed',
              result: data['result'] is Map ? Map<String, dynamic>.from(data['result'] as Map) : null,
            );

      final updatedMessages = state.messages.map((m) {
        return m.copyWith(
          pendingActions: m.pendingActions
              .map((pa) => pa.actionId == action.actionId ? updatedAction : pa)
              .toList(),
        );
      }).toList();

      state = state.copyWith(
        clearBusyAction: true,
        callCredits: (data['remaining_credits'] as num?)?.toDouble() ?? state.callCredits,
        messages: updatedMessages,
      );
      return null;
    } on DioException catch (e) {
      state = state.copyWith(clearBusyAction: true);
      final detail = e.response?.data is Map ? (e.response?.data['detail'] ?? e.message) : e.message;
      return detail?.toString() ?? 'Could not execute action.';
    } catch (e) {
      state = state.copyWith(clearBusyAction: true);
      return e.toString();
    }
  }

  Future<String?> cancelAction(AgentPendingAction action) async {
    state = state.copyWith(busyActionId: action.actionId);
    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/agent/actions/${action.actionId}/cancel');
      final updatedMessages = state.messages.map((m) {
        return m.copyWith(
          pendingActions: m.pendingActions
              .map((pa) => pa.actionId == action.actionId ? pa.copyWith(status: 'cancelled') : pa)
              .toList(),
        );
      }).toList();
      state = state.copyWith(clearBusyAction: true, messages: updatedMessages);
      return null;
    } catch (e) {
      state = state.copyWith(clearBusyAction: true);
      return 'Could not cancel action.';
    }
  }
}

final agentProvider = NotifierProvider<AgentNotifier, AgentState>(() {
  return AgentNotifier();
});

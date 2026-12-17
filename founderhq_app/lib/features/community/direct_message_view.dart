import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../../core/theme/app_theme.dart';
import '../../services/socket_service.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/huddle_client.dart';

final conversationsProvider = FutureProvider((ref) async {
  final client = ref.read(huddleClientProvider);
  final res = await client.dio.get('/messages/conversations');
  return res.data as List;
});

class DirectMessageView extends ConsumerWidget {
  const DirectMessageView({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final conversationsAsync = ref.watch(conversationsProvider);

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        leadingWidth: Navigator.canPop(context) ? 56 : 64,
        leading: Navigator.canPop(context)
            ? BackButton(color: AppTheme.textPrimary)
            : const SizedBox.shrink(),
        centerTitle: false,
        title: Text('Messages', style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
      ),
      body: conversationsAsync.when(
        data: (conversations) {
          if (conversations.isEmpty) {
            return Center(child: Text('No conversations yet.', style: TextStyle(color: AppTheme.textSecondary)));
          }
          return ListView.builder(
            itemCount: conversations.length,
            itemBuilder: (context, index) {
              final conv = conversations[index];
              final otherUser = conv['otherParticipant'] ?? {};
              final name = otherUser['name'] ?? 'Unknown';
              final lastMsg = conv['lastMessage']?['text'] ?? 'No messages yet';
              final time = conv['updatedAt'] != null 
                ? DateTime.parse(conv['updatedAt']).toLocal().toString().substring(11, 16) 
                : '';

              return ListTile(
                onTap: () {
                  Navigator.push(context, MaterialPageRoute(builder: (_) => ChatView(
                    receiverName: name, 
                    receiverId: otherUser['id'] ?? '',
                    conversationId: conv['_id'],
                  )));
                },
                leading: CircleAvatar(
                  backgroundColor: AppTheme.darkSurface,
                  child: Text(name.isNotEmpty ? name[0] : '?', style: TextStyle(color: AppTheme.textPrimary)),
                ),
                title: Text(name, style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold)),
                subtitle: Text(lastMsg, style: TextStyle(color: AppTheme.textSecondary), maxLines: 1, overflow: TextOverflow.ellipsis),
                trailing: Text(time, style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
              );
            },
          );
        },
        loading: () => Center(child: CircularProgressIndicator(color: AppTheme.gold)),
        error: (err, stack) => Center(child: Text('Error: $err', style: const TextStyle(color: Colors.redAccent))),
      ),
    );
  }
}

class ChatView extends ConsumerStatefulWidget {
  final String receiverName;
  final String receiverId;
  final String conversationId;
  const ChatView({Key? key, required this.receiverName, required this.receiverId, required this.conversationId}) : super(key: key);

  @override
  ConsumerState<ChatView> createState() => _ChatViewState();
}

class _ChatViewState extends ConsumerState<ChatView> {
  final TextEditingController _controller = TextEditingController();
  final List<Map<String, dynamic>> _messages = [];
  late SocketService _socketService;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _socketService = ref.read(socketServiceProvider);
    _initChat();
  }

  Future<void> _initChat() async {
    const storage = FlutterSecureStorage();
    final token = await storage.read(key: 'jwt');
    if (token != null) {
      _socketService.connect(token);
    }
    
    // Fetch History
    try {
      final client = ref.read(huddleClientProvider);
      final res = await client.dio.get('/messages/conversations/${widget.conversationId}/messages');
      if (mounted) {
        setState(() {
          _messages.addAll(List<Map<String, dynamic>>.from(res.data));
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _isLoading = false);
    }

    _socketService.socket.on('receive-message', (data) {
      if (mounted) {
        final newMsg = Map<String, dynamic>.from(data);
        if (newMsg['conversationId'] == widget.conversationId) {
          setState(() {
            _messages.add(newMsg);
          });
        }
      }
    });

    _socketService.socket.on('message-sent', (data) {
       // Confirmation handled if needed, usually just local update is enough
    });
  }

  void _sendMessage() {
    if (_controller.text.trim().isEmpty) return;
    
    final messageData = {
      'conversationId': widget.conversationId,
      'receiverId': widget.receiverId,
      'text': _controller.text.trim(),
    };

    _socketService.socket.emit('send-message', messageData);
    
    // Optimistic Update
    setState(() {
      _messages.add({
        'senderId': ref.read(authProvider).user?['id'],
        'receiverId': widget.receiverId,
        'text': _controller.text.trim(),
        'timestamp': DateTime.now().toIso8601String(),
      });
      _controller.clear();
    });
  }

  @override
  Widget build(BuildContext context) {
    final bgCol = AppTheme.bg(context);
    final cardCol = AppTheme.card(context);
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
        leadingWidth: 62,
        leading: Center(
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
        ),
        titleSpacing: 8,
        title: Row(
          children: [
            CircleAvatar(
              radius: 17,
              backgroundColor: AppTheme.limeVolt,
              child: Text(
                widget.receiverName.isNotEmpty ? widget.receiverName[0].toUpperCase() : '?',
                style: const TextStyle(color: AppTheme.onLime, fontWeight: FontWeight.w700, fontSize: 14),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    widget.receiverName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: titleCol, fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                  Row(
                    children: [
                      Container(
                        width: 6,
                        height: 6,
                        decoration: const BoxDecoration(color: AppTheme.emerald, shape: BoxShape.circle),
                      ),
                      const SizedBox(width: 5),
                      Text('Online', style: TextStyle(color: mutedCol, fontSize: 11)),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      body: _isLoading
          ? Center(child: CircularProgressIndicator(color: AppTheme.accent(context)))
          : Column(
              children: [
                Divider(color: borderCol, height: 1),
                Expanded(
                  child: ListView.builder(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                    reverse: true,
                    itemCount: _messages.length,
                    itemBuilder: (context, index) {
                      final msg = _messages[_messages.length - 1 - index];
                      final isMe = msg['senderId'] == ref.read(authProvider).user?['id'];

                      return Align(
                        alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
                        child: Container(
                          margin: const EdgeInsets.symmetric(vertical: 5),
                          constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                          decoration: BoxDecoration(
                            color: isMe ? AppTheme.limeVolt : cardCol,
                            borderRadius: BorderRadius.circular(20).copyWith(
                              bottomRight: isMe ? const Radius.circular(6) : const Radius.circular(20),
                              bottomLeft: isMe ? const Radius.circular(20) : const Radius.circular(6),
                            ),
                            border: isMe ? null : Border.all(color: borderCol, width: 1),
                          ),
                          child: Text(
                            msg['text'] ?? '',
                            style: TextStyle(
                              color: isMe ? AppTheme.onLime : titleCol,
                              fontSize: 13.5,
                              height: 1.4,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 8, 14, 20),
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(16, 5, 6, 5),
                    decoration: BoxDecoration(
                      color: cardCol,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: borderCol),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _controller,
                            maxLines: null,
                            style: TextStyle(color: titleCol, fontSize: 13.5),
                            decoration: InputDecoration(
                              hintText: 'Type message here...',
                              hintStyle: TextStyle(color: bodyCol, fontSize: 13.5),
                              border: InputBorder.none,
                              isDense: true,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        GestureDetector(
                          onTap: _sendMessage,
                          child: Container(
                            width: 40,
                            height: 40,
                            decoration: const BoxDecoration(
                              color: AppTheme.limeVolt,
                              shape: BoxShape.circle,
                            ),
                            child: const Icon(Icons.send_rounded, color: AppTheme.onLime, size: 17),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
    );
  }
}

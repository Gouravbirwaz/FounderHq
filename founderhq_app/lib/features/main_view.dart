import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/theme/app_theme.dart';
import '../core/providers/auth_provider.dart';
import '../core/providers/theme_provider.dart';
import 'home/home_view.dart';
import 'ideation/ideation_view.dart';
import 'incubator/incubator_view.dart';
import 'huddle/huddle_landing_view.dart';
import 'community/community_view.dart';
import 'terminal/terminal_view.dart';
import 'vault/portfolio_view.dart';
import 'billing/billing_view.dart';
import 'profile/profile_view.dart';
import 'prospects/prospects_view.dart';
import 'advanced/advanced_hub_view.dart';
import 'company/company_view.dart';
import 'league/league_view.dart';
import 'vendors/vendor_marketplace_view.dart';
import 'vault/document_vault_view.dart';
import 'agent/agent_chat_view.dart';

class MainView extends ConsumerStatefulWidget {
  const MainView({Key? key}) : super(key: key);

  @override
  ConsumerState<MainView> createState() => _MainViewState();
}

class _MainViewState extends ConsumerState<MainView> {
  int _selectedIndex = 0;
  final Set<int> _activatedTabs = {0};

  void _selectTab(int index) {
    setState(() {
      _selectedIndex = index;
      _activatedTabs.add(index);
    });
  }

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      ref.read(authProvider.notifier).syncFcmToken();
    });
  }

  // Built dynamically (non-const) so toggling ThemeMode rebuilds every active tab while preserving State
  List<Widget> _buildPages() => [
    HomeView(),              // 0: Home (Bottom Bar)
    IdeationView(),          // 1: Funding (Bottom Bar)
    IncubatorView(),         // 2: Reels (Bottom Bar)
    AdvancedHubView(),       // 3: AI Lab (Bottom Bar)
    TerminalView(),          // 4: Markets (Bottom Bar)
    ProspectsView(),         // 5: Prospects (Drawer)
    HuddleLandingView(),     // 6: Huddle (Drawer)
    CommunityView(),         // 7: Community (Drawer — includes Inbox)
    PortfolioView(),         // 8: Portfolio (Drawer)
    BillingView(),           // 9: Billing (Drawer)
    ProfileView(),           // 10: Profile (Drawer)
    MyCompanyView(),         // 11: My Company Registry (Drawer)
    LeagueView(),            // 12: Startup Support Arena (Drawer)
    VendorMarketplaceView(), // 13: Vendor Marketplace (Drawer)
    DocumentVaultView(),     // 14: Secure Document Vault (Drawer)
    AgentChatView(),         // 15: FounderHQ Agent (Drawer)
  ];

  // Mobile drawer only lists destinations not already pinned to the Bottom Bar
  static const List<int> _mobileDrawerIndices = [15, 13, 14, 11, 12, 5, 6, 7, 8, 9, 10];

  final List<Map<String, dynamic>> _menuItems = const [
    {'title': 'Home', 'icon': Icons.dashboard_outlined, 'activeIcon': Icons.dashboard},
    {'title': 'Funding', 'icon': Icons.account_balance_outlined, 'activeIcon': Icons.account_balance},
    {'title': 'Incubator', 'icon': Icons.video_collection_outlined, 'activeIcon': Icons.video_collection},
    {'title': 'Advanced AI', 'icon': Icons.auto_awesome_outlined, 'activeIcon': Icons.auto_awesome},
    {'title': 'Markets', 'icon': Icons.trending_up_outlined, 'activeIcon': Icons.trending_up},
    {'title': 'Prospects', 'icon': Icons.track_changes_outlined, 'activeIcon': Icons.track_changes},
    {'title': 'Huddle', 'icon': Icons.video_call_outlined, 'activeIcon': Icons.video_call},
    {'title': 'Community', 'icon': Icons.forum_outlined, 'activeIcon': Icons.forum},
    {'title': 'Portfolio', 'icon': Icons.pie_chart_outline, 'activeIcon': Icons.pie_chart},
    {'title': 'Billing', 'icon': Icons.credit_card_outlined, 'activeIcon': Icons.credit_card},
    {'title': 'Profile', 'icon': Icons.person_outline, 'activeIcon': Icons.person},
    {'title': 'My Company', 'icon': Icons.business_outlined, 'activeIcon': Icons.business},
    {'title': 'Support Arena', 'icon': Icons.emoji_events_outlined, 'activeIcon': Icons.emoji_events},
    {'title': 'Vendor Marketplace', 'icon': Icons.storefront_outlined, 'activeIcon': Icons.storefront},
    {'title': 'Secure Vault', 'icon': Icons.lock_outline, 'activeIcon': Icons.lock},
    {'title': 'FounderHQ Agent', 'icon': Icons.smart_toy_outlined, 'activeIcon': Icons.smart_toy},
  ];

  Widget _buildBottomBarItem(int pageIndex, IconData icon, IconData activeIcon, String label) {
    final isSelected = _selectedIndex == pageIndex;
    final isDark = AppTheme.isDark(context);
    final activeCol = isDark ? AppTheme.limeVolt : AppTheme.lightTextPrimary;
    final activePill = isDark ? AppTheme.limeVoltSoftDark : AppTheme.limeVolt;
    final mutedCol = AppTheme.mutedColor(context);
    return Expanded(
      child: GestureDetector(
        onTap: () => _selectTab(pageIndex),
        behavior: HitTestBehavior.opaque,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
              decoration: BoxDecoration(
                color: isSelected ? activePill : Colors.transparent,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Icon(
                isSelected ? activeIcon : icon,
                color: isSelected ? activeCol : mutedCol,
                size: 21,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: GoogleFonts.plusJakartaSans(
                fontSize: 10.5,
                fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                color: isSelected ? activeCol : mutedCol,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildThemeToggleButton({bool compact = false}) {
    final isDark = ref.watch(themeModeProvider) == ThemeMode.dark;
    final accent = AppTheme.accent(context);
    final borderCol = AppTheme.border(context);
    final surfaceCol = AppTheme.surface(context);
    final titleCol = AppTheme.titleColor(context);
    return Tooltip(
      message: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
      child: InkWell(
        onTap: () => ref.read(themeModeProvider.notifier).toggleTheme(),
        borderRadius: BorderRadius.circular(999),
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: compact ? 9 : 12, vertical: 8),
          decoration: BoxDecoration(
            color: surfaceCol,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: borderCol),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                isDark ? Icons.light_mode_rounded : Icons.dark_mode_rounded,
                color: accent,
                size: 16,
              ),
              if (!compact) ...[
                const SizedBox(width: 6),
                Text(
                  isDark ? 'Light' : 'Dark',
                  style: GoogleFonts.plusJakartaSans(
                    color: titleCol,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(themeModeProvider);
    final pages = _buildPages();
    final screenWidth = MediaQuery.of(context).size.width;
    final isWide = screenWidth >= 800;

    final authState = ref.watch(authProvider);
    final user = authState.user;
    final userName = (user?['name'] ?? 'Founder').toString();
    final userEmail = (user?['email'] ?? '').toString();
    final userRole = (user?['role'] ?? 'founder').toString().toUpperCase();

    final bgCol = AppTheme.bg(context);
    final cardCol = AppTheme.card(context);
    final borderCol = AppTheme.border(context);
    final accentCol = AppTheme.accent(context);
    final accentSoftCol = AppTheme.accentSoft(context);
    final titleCol = AppTheme.titleColor(context);
    final bodyCol = AppTheme.bodyColor(context);
    final mutedCol = AppTheme.mutedColor(context);

    return Scaffold(
      backgroundColor: bgCol,
      drawer: !isWide
          ? Drawer(
              backgroundColor: bgCol,
              child: SafeArea(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Header
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 18, 16, 14),
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(6),
                            decoration: BoxDecoration(
                              color: accentSoftCol,
                              shape: BoxShape.circle,
                              border: Border.all(color: accentCol.withValues(alpha: 0.4)),
                            ),
                            child: ClipOval(
                              child: Image.asset(
                                'assets/images/logo.png',
                                width: 24,
                                height: 24,
                                fit: BoxFit.cover,
                                errorBuilder: (_, __, ___) => Icon(Icons.shield_outlined, color: accentCol, size: 20),
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'FounderHQ',
                                  style: GoogleFonts.outfit(
                                    color: titleCol,
                                    fontSize: 18,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          _buildThemeToggleButton(compact: false),
                        ],
                      ),
                    ),
                    Divider(color: borderCol, height: 1),
                    const SizedBox(height: 8),

                    // Navigation list (non-stacked: only pages not in bottom bar)
                    Expanded(
                      child: ListView.builder(
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        itemCount: _mobileDrawerIndices.length,
                        itemBuilder: (context, idx) {
                          final index = _mobileDrawerIndices[idx];
                          final item = _menuItems[index];
                          final isSelected = _selectedIndex == index;

                          return GestureDetector(
                            onTap: () {
                              _selectTab(index);
                              Navigator.pop(context);
                            },
                            child: Container(
                              margin: const EdgeInsets.symmetric(vertical: 4),
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                              decoration: BoxDecoration(
                                color: isSelected ? AppTheme.limeVolt : cardCol,
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(
                                  color: isSelected ? AppTheme.limeVolt : borderCol,
                                ),
                              ),
                              child: Row(
                                children: [
                                  Icon(
                                    isSelected ? item['activeIcon'] : item['icon'],
                                    color: isSelected ? AppTheme.onLime : bodyCol,
                                    size: 19,
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Text(
                                      item['title'],
                                      style: GoogleFonts.plusJakartaSans(
                                        color: isSelected ? AppTheme.onLime : titleCol,
                                        fontSize: 13.5,
                                        fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                                      ),
                                    ),
                                  ),
                                  if (isSelected)
                                    Container(
                                      width: 20,
                                      height: 20,
                                      decoration: const BoxDecoration(
                                        color: AppTheme.onLime,
                                        shape: BoxShape.circle,
                                      ),
                                      child: const Icon(Icons.check, color: AppTheme.limeVolt, size: 13),
                                    ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),

                    Divider(color: borderCol, height: 1),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 17,
                            backgroundColor: accentSoftCol,
                            child: Text(
                              userName.isNotEmpty ? userName[0].toUpperCase() : 'F',
                              style: GoogleFonts.outfit(color: accentCol, fontWeight: FontWeight.bold, fontSize: 14),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  userName,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: GoogleFonts.inter(color: titleCol, fontSize: 13, fontWeight: FontWeight.w600),
                                ),
                                Text(
                                  '$userRole · $userEmail',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: GoogleFonts.jetBrainsMono(color: mutedCol, fontSize: 9.5),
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
            )
          : null,
      bottomNavigationBar: !isWide
          ? Container(
              decoration: BoxDecoration(
                color: cardCol,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
                border: Border(top: BorderSide(color: borderCol, width: 1)),
              ),
              child: SafeArea(
                top: false,
                child: SizedBox(
                  height: 66,
                  child: Row(
                    children: [
                      _buildBottomBarItem(0, Icons.home_outlined, Icons.home_rounded, 'Home'),
                      _buildBottomBarItem(1, Icons.account_balance_wallet_outlined, Icons.account_balance_wallet_rounded, 'Funding'),
                      _buildBottomBarItem(2, Icons.play_circle_outline_rounded, Icons.play_circle_rounded, 'Reels'),
                      _buildBottomBarItem(3, Icons.auto_awesome_outlined, Icons.auto_awesome_rounded, 'AI Lab'),
                      _buildBottomBarItem(4, Icons.trending_up_rounded, Icons.show_chart_rounded, 'Markets'),
                    ],
                  ),
                ),
              ),
            )
          : null,
      body: Row(
        children: [
          if (isWide)
            Container(
              width: 78,
              decoration: BoxDecoration(
                color: bgCol,
                border: Border(right: BorderSide(color: borderCol, width: 1)),
              ),
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(color: accentSoftCol, shape: BoxShape.circle),
                      child: Icon(Icons.shield_outlined, color: accentCol, size: 20),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Center(child: _buildThemeToggleButton(compact: true)),
                  const SizedBox(height: 12),
                  Expanded(
                    child: ListView.builder(
                      padding: const EdgeInsets.symmetric(horizontal: 10),
                      itemCount: _menuItems.length,
                      itemBuilder: (context, index) {
                        final item = _menuItems[index];
                        final isSelected = _selectedIndex == index;
                        return GestureDetector(
                          onTap: () => _selectTab(index),
                          child: Tooltip(
                            message: item['title'],
                            child: Container(
                              margin: const EdgeInsets.symmetric(vertical: 4),
                              padding: const EdgeInsets.symmetric(vertical: 11),
                              decoration: BoxDecoration(
                                color: isSelected ? accentSoftCol : Colors.transparent,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Center(
                                child: Icon(
                                  isSelected ? item['activeIcon'] : item['icon'],
                                  color: isSelected ? accentCol : bodyCol,
                                  size: 20,
                                ),
                              ),
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          Expanded(
            child: Stack(
              children: [
                Container(
                  color: bgCol,
                  alignment: Alignment.topCenter,
                  child: isWide
                      ? ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 920),
                          child: IndexedStack(
                            index: _selectedIndex,
                            children: List.generate(
                              pages.length,
                              (i) => _activatedTabs.contains(i) ? pages[i] : const SizedBox.shrink(),
                            ),
                          ),
                        )
                      : IndexedStack(
                          index: _selectedIndex,
                          children: List.generate(
                            pages.length,
                            (i) => _activatedTabs.contains(i) ? pages[i] : const SizedBox.shrink(),
                          ),
                        ),
                ),
                if (!isWide)
                  Positioned(
                    top: MediaQuery.of(context).padding.top + 9,
                    left: 16,
                    child: Builder(
                      builder: (context) => GestureDetector(
                        onTap: () => Scaffold.of(context).openDrawer(),
                        child: Container(
                          width: 42,
                          height: 42,
                          decoration: BoxDecoration(
                            color: AppTheme.surface(context),
                            shape: BoxShape.circle,
                            border: Border.all(color: borderCol, width: 1),
                          ),
                          child: Icon(
                            Icons.grid_view_rounded,
                            color: titleCol,
                            size: 19,
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

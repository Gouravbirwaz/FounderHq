import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/theme/app_theme.dart';
import '../core/providers/auth_provider.dart';
import 'home/home_view.dart';
import 'news/news_view.dart';
import 'terminal/terminal_view.dart';
import 'community/community_view.dart';
import 'community/direct_message_view.dart';
import 'profile/profile_view.dart';
import 'incubator/incubator_view.dart';
import 'vault/portfolio_view.dart';
import 'ideation/ideation_view.dart';
import 'huddle/huddle_landing_view.dart';
import 'prospects/prospects_view.dart';
import 'fundraise/fundraise_applications_view.dart';


import 'calls/calls_view.dart';
import 'billing/billing_view.dart';

class MainView extends ConsumerStatefulWidget {
  const MainView({Key? key}) : super(key: key);

  @override
  ConsumerState<MainView> createState() => _MainViewState();
}

class _MainViewState extends ConsumerState<MainView> {
  int _selectedIndex = 0;

  final List<Widget> _pages = [
    const HomeView(),
    const IdeationView(),             // Index 1: Funding Section
    const IncubatorView(),             // Index 2: Crowdfund
    const HuddleLandingView(),         // Index 3: Huddle
    const CommunityView(),             // Index 4: Messages
    const DirectMessageView(),         // Index 5: Inbox
    const TerminalView(),              // Index 6: Terminal
    const PortfolioView(),             // Index 7: My Portfolio
    const ProfileView(),               // Index 8: Profile
    const BillingView(),               // Index 9: Billing & Plans
    const ProspectsView(),             // Index 10: Prospects
    const CallsView(),                 // Index 11: AI Dialer
    const NewsView(),                  // Index 12: News Feed
  ];

  final List<Map<String, dynamic>> _menuItems = [
    {'title': 'Dashboard', 'icon': Icons.dashboard_outlined, 'activeIcon': Icons.dashboard},
    {'title': 'Funding Section', 'icon': Icons.rocket_launch_outlined, 'activeIcon': Icons.rocket_launch},
    {'title': 'Crowdfund', 'icon': Icons.video_collection_outlined, 'activeIcon': Icons.video_collection},
    {'title': 'Huddle', 'icon': Icons.video_call_outlined, 'activeIcon': Icons.video_call},
    {'title': 'Messages', 'icon': Icons.forum_outlined, 'activeIcon': Icons.forum},
    {'title': 'Inbox', 'icon': Icons.mail_outline, 'activeIcon': Icons.mail},
    {'title': 'Terminal', 'icon': Icons.trending_up_outlined, 'activeIcon': Icons.trending_up},
    {'title': 'My Portfolio', 'icon': Icons.pie_chart_outline, 'activeIcon': Icons.pie_chart},
    {'title': 'Profile', 'icon': Icons.person_outline, 'activeIcon': Icons.person},
    {'title': 'Billing & Plans', 'icon': Icons.account_balance_wallet_outlined, 'activeIcon': Icons.account_balance_wallet},
    {'title': 'Prospects', 'icon': Icons.track_changes_outlined, 'activeIcon': Icons.track_changes},
    {'title': 'AI Dialer', 'icon': Icons.phone_forwarded_outlined, 'activeIcon': Icons.phone_forwarded},
    {'title': 'News Feed', 'icon': Icons.newspaper_outlined, 'activeIcon': Icons.newspaper},
  ];

  Widget _buildBottomBarItem(int pageIndex, IconData icon, IconData activeIcon, String label) {
    final isSelected = _selectedIndex == pageIndex;
    return GestureDetector(
      onTap: () => setState(() => _selectedIndex = pageIndex),
      behavior: HitTestBehavior.opaque,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
            decoration: BoxDecoration(
              color: isSelected ? Colors.white : Colors.transparent,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              isSelected ? activeIcon : icon,
              color: isSelected ? Colors.black : const Color(0xFFA1A1AA),
              size: 20,
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final screenWidth = MediaQuery.of(context).size.width;
    final isWide = screenWidth >= 800;
    
    final authState = ref.watch(authProvider);
    final user = authState.user;
    final userName = user?['name'] ?? 'David Morva';
    final userEmail = user?['email'] ?? 'Administrator';

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: null,
      drawer: !isWide
          ? Drawer(
              backgroundColor: Colors.black,
              child: SafeArea(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Logo section
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 16.0),
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(6),
                            decoration: BoxDecoration(
                              color: Colors.white.withOpacity(0.1),
                              shape: BoxShape.circle,
                            ),
                            child: ClipOval(
                              child: Image.asset(
                                'assets/images/logo.png',
                                width: 24,
                                height: 24,
                                fit: BoxFit.cover,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          const Text(
                            'FounderHQ',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                              letterSpacing: -0.5,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    // Navigation list
                    Expanded(
                      child: ListView.builder(
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        itemCount: _menuItems.length,
                        itemBuilder: (context, index) {
                          final item = _menuItems[index];
                          final isSelected = _selectedIndex == index;

                          return GestureDetector(
                            onTap: () {
                              setState(() => _selectedIndex = index);
                              Navigator.pop(context); // Close the drawer
                            },
                            child: Container(
                              margin: const EdgeInsets.symmetric(vertical: 4),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 16,
                                vertical: 12,
                              ),
                              decoration: BoxDecoration(
                                color: isSelected ? Colors.white : Colors.transparent,
                                borderRadius: BorderRadius.circular(16),
                              ),
                              child: Row(
                                children: [
                                  Icon(
                                    isSelected ? item['activeIcon'] : item['icon'],
                                    color: isSelected ? Colors.black : const Color(0xFFA1A1AA),
                                    size: 20,
                                  ),
                                  const SizedBox(width: 14),
                                  Text(
                                    item['title'],
                                    style: TextStyle(
                                      color: isSelected ? Colors.black : const Color(0xFFA1A1AA),
                                      fontSize: 13,
                                      fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                    // Profile card at bottom
                    Divider(color: Colors.white.withOpacity(0.08)),
                    const SizedBox(height: 12),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 18,
                            backgroundColor: Colors.white.withOpacity(0.1),
                            child: Text(
                              userName[0].toUpperCase(),
                              style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                                fontSize: 14,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                  Text(
                                    userName,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 13,
                                      fontWeight: FontWeight.bold,
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    userEmail,
                                    style: const TextStyle(
                                      color: Color(0xFFA1A1AA),
                                      fontSize: 10,
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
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
              height: 82,
              decoration: BoxDecoration(
                color: Colors.black,
                border: Border(top: BorderSide(color: Colors.white.withOpacity(0.08), width: 1)),
              ),
              child: SafeArea(
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    _buildBottomBarItem(0, Icons.dashboard_outlined, Icons.dashboard, 'Dashboard'),
                    _buildBottomBarItem(12, Icons.newspaper_outlined, Icons.newspaper, 'News Feed'),
                    _buildBottomBarItem(6, Icons.trending_up_outlined, Icons.trending_up, 'Market'),
                    _buildBottomBarItem(7, Icons.pie_chart_outline, Icons.pie_chart, 'My Portfolio'),
                  ],
                ),
              ),
            )
          : null,
      body: Row(
        children: [
          // Sidebar - only show on desktop/widescreen layouts
          if (isWide)
            Container(
              width: 80,
              decoration: BoxDecoration(
                color: Colors.black,
                border: Border(
                  right: BorderSide(
                    color: Colors.white.withOpacity(0.08),
                    width: 1,
                  ),
                ),
              ),
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Logo section
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8.0),
                    child: Center(
                      child: Container(
                        padding: const EdgeInsets.all(6),
                        decoration: BoxDecoration(
                          color: Colors.white.withOpacity(0.1),
                          shape: BoxShape.circle,
                        ),
                        child: ClipOval(
                          child: Image.asset(
                            'assets/images/logo.png',
                            width: 24,
                            height: 24,
                            fit: BoxFit.cover,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),

                  Expanded(
                    child: ListView.builder(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      itemCount: _menuItems.length,
                      itemBuilder: (context, index) {
                        final item = _menuItems[index];
                        final isSelected = _selectedIndex == index;

                        return GestureDetector(
                          onTap: () => setState(() => _selectedIndex = index),
                          child: Container(
                            margin: const EdgeInsets.symmetric(vertical: 6),
                            padding: const EdgeInsets.symmetric(
                              vertical: 12,
                            ),
                            decoration: BoxDecoration(
                              color: isSelected ? Colors.white : Colors.transparent,
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Center(
                              child: Icon(
                                isSelected ? item['activeIcon'] : item['icon'],
                                color: isSelected ? Colors.black : const Color(0xFFA1A1AA),
                                size: 20,
                              ),
                            ),
                          ),
                        );
                      },
                    ),
                  ),

                  // Profile card at bottom
                  Divider(color: Colors.white.withOpacity(0.08)),
                  const SizedBox(height: 12),
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8.0),
                    child: Center(
                      child: CircleAvatar(
                        radius: 18,
                        backgroundColor: Colors.white.withOpacity(0.1),
                        child: Text(
                          userName[0].toUpperCase(),
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 14,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),

          // Main View Content
          Expanded(
            child: Stack(
              children: [
                Container(
                  color: Colors.black,
                  child: IndexedStack(
                    index: _selectedIndex,
                    children: _pages,
                  ),
                ),
                if (!isWide)
                  Positioned(
                    top: MediaQuery.of(context).padding.top + 10,
                    left: 16,
                    child: Builder(
                      builder: (context) => GestureDetector(
                        onTap: () => Scaffold.of(context).openDrawer(),
                        child: Container(
                          width: 42,
                          height: 42,
                          decoration: BoxDecoration(
                            color: Colors.black.withOpacity(0.55),
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: Colors.white.withOpacity(0.12),
                              width: 1,
                            ),
                          ),
                          child: const Icon(
                            Icons.menu,
                            color: Colors.white,
                            size: 20,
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

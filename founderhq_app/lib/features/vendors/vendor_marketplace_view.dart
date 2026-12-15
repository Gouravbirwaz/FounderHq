import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api_client.dart';
import '../../core/providers/vendor_provider.dart';
import 'vendor_dashboard_view.dart';
import 'vendor_profile_view.dart';
import 'vendor_quote_compare_view.dart';
import 'vendor_register_view.dart';
import 'vendor_request_quotes_view.dart';
import 'vendor_theme.dart';

class VendorMarketplaceView extends ConsumerStatefulWidget {
  const VendorMarketplaceView({super.key});

  @override
  ConsumerState<VendorMarketplaceView> createState() => _VendorMarketplaceViewState();
}

class _VendorMarketplaceViewState extends ConsumerState<VendorMarketplaceView> {
  final _searchCtrl = TextEditingController();
  int _section = 0; // 0 = Browse, 1 = My Requests, 2 = Vendor Portal
  String _category = '';
  String _city = '';
  bool _remoteOnly = false;
  double? _maxPrice;
  int? _maxDeliveryDays;
  double? _minRating;
  String _sort = 'rating';
  int _page = 1;

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  VendorSearchParams get _searchParams => VendorSearchParams(
        q: _searchCtrl.text.trim(),
        category: _category,
        city: _city,
        remoteOnly: _remoteOnly,
        maxPrice: _maxPrice,
        maxDeliveryDays: _maxDeliveryDays,
        minRating: _minRating,
        sort: _sort,
        page: _page,
      );

  Future<void> _openFilterSheet(List<String> categories) async {
    final cityCtrl = TextEditingController(text: _city);
    final maxPriceCtrl = TextEditingController(text: _maxPrice?.toStringAsFixed(0) ?? '');
    final maxDaysCtrl = TextEditingController(text: _maxDeliveryDays?.toString() ?? '');
    bool remote = _remoteOnly;
    double? rating = _minRating;
    String sort = _sort;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: VT.card,
      shape: VT.sheetShape,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(20, 18, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('FILTER & SORT MARKETPLACE', style: VT.mono(10, color: VT.goldBright)),
                const SizedBox(height: 6),
                Text('Refine Verified Vendors', style: VT.serif(19)),
                const SizedBox(height: 14),
                TextField(
                  controller: cityCtrl,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('City / State', hint: 'e.g. Bengaluru, Mumbai'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: maxPriceCtrl,
                        keyboardType: TextInputType.number,
                        style: TextStyle(color: VT.text, fontSize: 13),
                        decoration: VT.inputDecoration('Max Starting Price'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: maxDaysCtrl,
                        keyboardType: TextInputType.number,
                        style: TextStyle(color: VT.text, fontSize: 13),
                        decoration: VT.inputDecoration('Max Delivery Days'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                CheckboxListTile(
                  value: remote,
                  contentPadding: EdgeInsets.zero,
                  activeColor: VT.goldBright,
                  checkColor: VT.bg,
                  title: Text('Serves Remote Only', style: TextStyle(color: VT.text, fontSize: 13)),
                  onChanged: (v) => setModalState(() => remote = v ?? false),
                ),
                DropdownButtonFormField<double?>(
                  initialValue: rating,
                  dropdownColor: VT.card,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Minimum Rating'),
                  items: const [
                    DropdownMenuItem(value: null, child: Text('Any Rating')),
                    DropdownMenuItem(value: 3.5, child: Text('3.5+ Stars')),
                    DropdownMenuItem(value: 4.0, child: Text('4.0+ Stars')),
                    DropdownMenuItem(value: 4.5, child: Text('4.5+ Stars')),
                  ],
                  onChanged: (v) => setModalState(() => rating = v),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: sort,
                  dropdownColor: VT.card,
                  style: TextStyle(color: VT.text, fontSize: 13),
                  decoration: VT.inputDecoration('Sort By'),
                  items: const [
                    DropdownMenuItem(value: 'rating', child: Text('Highest Rating')),
                    DropdownMenuItem(value: 'price', child: Text('Lowest Starting Price')),
                    DropdownMenuItem(value: 'delivery', child: Text('Fastest Delivery')),
                  ],
                  onChanged: (v) => setModalState(() => sort = v ?? 'rating'),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: VSecondaryButton(
                        label: 'Reset',
                        onPressed: () {
                          setState(() {
                            _city = '';
                            _remoteOnly = false;
                            _maxPrice = null;
                            _maxDeliveryDays = null;
                            _minRating = null;
                            _sort = 'rating';
                            _page = 1;
                          });
                          Navigator.pop(ctx);
                        },
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: VPrimaryButton(
                        label: 'Apply Filters',
                        onPressed: () {
                          setState(() {
                            _city = cityCtrl.text.trim();
                            _remoteOnly = remote;
                            _maxPrice = double.tryParse(maxPriceCtrl.text.trim());
                            _maxDeliveryDays = int.tryParse(maxDaysCtrl.text.trim());
                            _minRating = rating;
                            _sort = sort;
                            _page = 1;
                          });
                          Navigator.pop(ctx);
                        },
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _toggleShortlist(String vendorId, bool currentlyShortlisted) async {
    final res = await ref.read(vendorActionProvider.notifier).toggleShortlist(
          vendorId,
          currentlyShortlisted: currentlyShortlisted,
        );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(backgroundColor: VT.danger, content: Text(res.error ?? 'Action failed')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final isMobile = MediaQuery.of(context).size.width < 800;
    final shortlistAsync = ref.watch(vendorShortlistProvider);
    final shortlistCount = shortlistAsync.value?.length ?? 0;

    return Scaffold(
      backgroundColor: VT.bg,
      body: SafeArea(
        child: Column(
          children: [
            // Header + Top Navigation Tabs
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      if (isMobile) const SizedBox(width: 48),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('HYBRID QUOTE HUB', style: VT.mono(9.5, color: VT.goldBright)),
                            const SizedBox(height: 2),
                            Text('Vendor Marketplace', style: VT.serif(22)),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      _topTab(0, 'BROWSE'),
                      const SizedBox(width: 6),
                      _topTab(1, 'MY REQUESTS'),
                      const SizedBox(width: 6),
                      _topTab(2, 'VENDOR PORTAL'),
                    ],
                  ),
                ],
              ),
            ),

            // Body
            Expanded(
              child: _section == 0
                  ? _buildBrowseTab()
                  : (_section == 1 ? _buildMyRequestsTab() : _buildVendorPortalTab()),
            ),

            // Persistent Bottom Shortlist Dock (Browse tab)
            if (_section == 0 && shortlistCount > 0)
              Container(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
                decoration: BoxDecoration(
                  color: VT.card,
                  border: Border(top: BorderSide(color: VT.gold, width: 1)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text('SHORTLIST READY ($shortlistCount/5)', style: VT.mono(10, color: VT.goldBright)),
                          Text(
                            'Send one brief to all selected vendors & external links',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: VT.muted, fontSize: 11.5),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    VPrimaryButton(
                      label: 'Request Quotes',
                      compact: true,
                      onPressed: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => const VendorRequestQuotesView()),
                        );
                      },
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _topTab(int idx, String label) {
    final active = _section == idx;
    return Expanded(
      child: InkWell(
        onTap: () => setState(() => _section = idx),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 9),
          decoration: BoxDecoration(
            color: active ? VT.goldBg : VT.card,
            border: Border.all(color: active ? VT.gold : VT.border),
          ),
          alignment: Alignment.center,
          child: Text(label, style: VT.mono(9.5, color: active ? VT.goldBright : VT.muted)),
        ),
      ),
    );
  }

  Widget _buildBrowseTab() {
    final categoriesAsync = ref.watch(vendorCategoriesProvider);
    final categories = categoriesAsync.value ?? const <String>[];
    final searchAsync = ref.watch(vendorSearchProvider(_searchParams));

    return RefreshIndicator(
      color: VT.goldBright,
      backgroundColor: VT.card,
      onRefresh: () async => ref.invalidate(vendorSearchProvider(_searchParams)),
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _searchCtrl,
                          onSubmitted: (_) => setState(() => _page = 1),
                          onChanged: (_) => setState(() => _page = 1),
                          style: TextStyle(color: VT.text, fontSize: 13),
                          decoration: VT.inputDecoration('Search Services or Vendors', hint: 'CA, GST audit, SOC2, agency...'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      VSecondaryButton(
                        label: 'Filter',
                        highlight: _city.isNotEmpty || _remoteOnly || _maxPrice != null || _maxDeliveryDays != null || _minRating != null,
                        onPressed: () => _openFilterSheet(categories),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    height: 34,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      children: [
                        _catChip('', 'ALL CATEGORIES'),
                        ...categories.map((c) => _catChip(c, c.toUpperCase())),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          searchAsync.when(
            loading: () => SliverFillRemaining(
              hasScrollBody: false,
              child: Center(child: CircularProgressIndicator(color: VT.goldBright)),
            ),
            error: (e, _) => SliverFillRemaining(
              hasScrollBody: false,
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text('Failed to load marketplace: $e', style: const TextStyle(color: VT.danger)),
                      const SizedBox(height: 12),
                      VSecondaryButton(
                        label: 'Retry',
                        onPressed: () => ref.invalidate(vendorSearchProvider(_searchParams)),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            data: (data) {
              final vendors = (data['vendors'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
              final totalPages = (data['total_pages'] as num?)?.toInt() ?? 1;
              if (vendors.isEmpty) {
                return SliverFillRemaining(
                  hasScrollBody: false,
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text('No Verified Vendors Match', style: VT.serif(19)),
                          const SizedBox(height: 6),
                          Text(
                            'Try clearing category or budget filters, or invite external agencies directly in Request Quotes.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: VT.muted, fontSize: 12.5),
                          ),
                          const SizedBox(height: 14),
                          VSecondaryButton(
                            label: 'Invite External Vendors',
                            highlight: true,
                            onPressed: () => Navigator.push(
                              context,
                              MaterialPageRoute(builder: (_) => const VendorRequestQuotesView()),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              }
              return SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                sliver: SliverList(
                  delegate: SliverChildListDelegate([
                    ...vendors.map((v) => _vendorCard(v)),
                    if (totalPages > 1)
                      Padding(
                        padding: const EdgeInsets.only(top: 10),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            VSecondaryButton(
                              label: 'Prev',
                              compact: true,
                              onPressed: _page > 1 ? () => setState(() => _page -= 1) : null,
                            ),
                            Text('PAGE $_page OF $totalPages', style: VT.mono(10, color: VT.muted)),
                            VSecondaryButton(
                              label: 'Next',
                              compact: true,
                              onPressed: _page < totalPages ? () => setState(() => _page += 1) : null,
                            ),
                          ],
                        ),
                      ),
                  ]),
                ),
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _catChip(String value, String label) {
    final selected = _category == value;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: InkWell(
        onTap: () => setState(() {
          _category = value;
          _page = 1;
        }),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
          decoration: BoxDecoration(
            color: selected ? VT.goldBg : VT.card,
            border: Border.all(color: selected ? VT.gold : VT.border),
          ),
          child: Text(label, style: VT.mono(9.5, color: selected ? VT.goldBright : VT.muted)),
        ),
      ),
    );
  }

  Widget _vendorCard(Map<String, dynamic> v) {
    final id = v['id']?.toString() ?? '';
    final shortlisted = v['shortlisted'] == true;
    final cats = (v['categories'] as List? ?? []).map((e) => e.toString()).take(3).toList();
    final rating = (v['avg_rating'] as num?)?.toDouble() ?? 0.0;
    final reviews = (v['review_count'] as num?)?.toInt() ?? 0;
    final minDays = v['min_delivery_days'];

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
      child: InkWell(
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => VendorProfileView(vendorId: id)),
          );
        },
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
                      if (v['verified_badge'] == true)
                        const Padding(
                          padding: EdgeInsets.only(bottom: 6),
                          child: VBadge('Verified on FounderHQ', highlight: true),
                        ),
                      Text((v['business_name'] ?? 'Vendor').toString(), style: VT.serif(18)),
                      const SizedBox(height: 3),
                      Text(
                        '${v['city'] ?? 'India'}, ${v['state'] ?? ''}  ·  ${v['serves_remote'] == true ? 'REMOTE OK' : 'ON-SITE'}',
                        style: VT.mono(9.5, color: VT.dim),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      rating > 0 ? '${rating.toStringAsFixed(1)} ★' : 'NEW',
                      style: VT.mono(11, color: VT.goldBright, weight: FontWeight.w700),
                    ),
                    Text('$reviews reviews', style: VT.mono(9, color: VT.dim)),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              (v['description'] ?? '').toString(),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(color: VT.muted, fontSize: 12.5, height: 1.4),
            ),
            if (cats.isNotEmpty) ...[
              const SizedBox(height: 10),
              Wrap(spacing: 6, runSpacing: 6, children: cats.map((c) => VBadge(c)).toList()),
            ],
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('FROM ${VT.formatMoney(v['min_price'])}', style: VT.mono(10.5, color: VT.text, weight: FontWeight.w700)),
                      if (minDays != null) Text('FASTEST SLA: $minDays DAYS', style: VT.mono(9, color: VT.dim)),
                    ],
                  ),
                ),
                VSecondaryButton(
                  label: shortlisted ? 'Shortlisted' : '+ Shortlist',
                  compact: true,
                  highlight: shortlisted,
                  onPressed: () => _toggleShortlist(id, shortlisted),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMyRequestsTab() {
    final reqsAsync = ref.watch(buyerRequestsProvider);
    final baseUrl = ref.read(apiClientProvider).dio.options.baseUrl;

    return RefreshIndicator(
      color: VT.goldBright,
      backgroundColor: VT.card,
      onRefresh: () async => ref.invalidate(buyerRequestsProvider),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
        children: [
          VPrimaryButton(
            label: '+ New Multi-Vendor Quote Request',
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const VendorRequestQuotesView()),
            ),
          ),
          const SizedBox(height: 14),
          reqsAsync.when(
            loading: () => Padding(
              padding: EdgeInsets.all(32),
              child: Center(child: CircularProgressIndicator(color: VT.goldBright)),
            ),
            error: (e, _) => Text('Failed to load requests: $e', style: const TextStyle(color: VT.danger)),
            data: (reqs) {
              if (reqs.isEmpty) {
                return Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                  child: Column(
                    children: [
                      Text('No Quote Requests Yet', style: VT.serif(18)),
                      const SizedBox(height: 6),
                      Text(
                        'Shortlist verified vendors or invite external agencies by email to compare quotes side-by-side.',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: VT.muted, fontSize: 12.5),
                      ),
                    ],
                  ),
                );
              }
              return Column(
                children: reqs.map((req) {
                  final targets = (req['targets'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
                  final quotes = (req['quotes'] as List? ?? []);
                  final status = (req['status'] ?? 'open').toString();
                  final extTargets = targets.where((t) => t['is_external'] == true && t['external_quote_path'] != null).toList();
                  return Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            VBadge(status, highlight: status == 'awarded', danger: status == 'expired'),
                            Text('${quotes.length} QUOTES RECEIVED', style: VT.mono(9.5, color: VT.goldBright)),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text((req['title'] ?? 'Quote Request').toString(), style: VT.serif(17)),
                        const SizedBox(height: 4),
                        Text(
                          'Targets: ${targets.length}  ·  Budget: ${VT.formatMoney(req['budget_min'] ?? 0, (req['currency'] ?? 'INR').toString())} - ${VT.formatMoney(req['budget_max'] ?? 0, (req['currency'] ?? 'INR').toString())}',
                          style: VT.mono(9.5, color: VT.dim),
                        ),
                        if (extTargets.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          ...extTargets.map((t) {
                            final path = t['external_quote_path'].toString();
                            final link = '$baseUrl$path';
                            return Container(
                              margin: const EdgeInsets.only(top: 6),
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(color: VT.surface, borderRadius: VT.controlRadius, border: Border.all(color: VT.border)),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      'EXTERNAL: ${t['external_email']} (${t['status']})',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: VT.mono(9.5, color: VT.muted),
                                    ),
                                  ),
                                  InkWell(
                                    onTap: () {
                                      Clipboard.setData(ClipboardData(text: link));
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        const SnackBar(content: Text('1-click external quote link copied')),
                                      );
                                    },
                                    child: Text('COPY LINK', style: VT.mono(9.5, color: VT.goldBright, weight: FontWeight.w700)),
                                  ),
                                ],
                              ),
                            );
                          }),
                        ],
                        const SizedBox(height: 12),
                        VPrimaryButton(
                          label: 'Compare Quotes (${quotes.length})',
                          compact: true,
                          onPressed: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => VendorQuoteCompareView(requestId: req['id']?.toString() ?? ''),
                              ),
                            );
                          },
                        ),
                      ],
                    ),
                  );
                }).toList(),
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _buildVendorPortalTab() {
    final meAsync = ref.watch(myVendorProfileProvider);
    return RefreshIndicator(
      color: VT.goldBright,
      backgroundColor: VT.card,
      onRefresh: () async => ref.invalidate(myVendorProfileProvider),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
        children: [
          meAsync.when(
            loading: () => Center(child: CircularProgressIndicator(color: VT.goldBright)),
            error: (e, _) => Text('Error loading vendor profile: $e', style: const TextStyle(color: VT.danger)),
            data: (vendor) {
              final status = (vendor?['status'] ?? 'none').toString();
              return Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('SERVICE PROVIDER WORKSPACE', style: VT.mono(9.5, color: VT.goldBright)),
                        VBadge(
                          status == 'none' ? 'UNREGISTERED' : status.replaceAll('_', ' '),
                          highlight: status == 'verified',
                          danger: status == 'rejected' || status == 'suspended',
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      vendor == null ? 'List Your Agency on FounderHQ' : (vendor['business_name'] ?? 'My Vendor Profile').toString(),
                      style: VT.serif(20),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      vendor == null
                          ? 'Register your services, upload KYB proof (or link directly from Secure Vault), get verified, and bid on live founder RFQs.'
                          : 'Manage incoming quote requests, submit formal proposals with optional PDFs, and track buyer reviews.',
                      style: TextStyle(color: VT.muted, fontSize: 12.5, height: 1.4),
                    ),
                    if (status == 'rejected' && vendor?['rejection_reason'] != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(color: const Color(0x18D65A5A), border: Border.all(color: VT.danger)),
                        child: Text(
                          'Rejection reason: ${vendor!['rejection_reason']}',
                          style: const TextStyle(color: VT.danger, fontSize: 12),
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    if (vendor != null && (status == 'verified' || status == 'under_review' || status == 'suspended')) ...[
                      VPrimaryButton(
                        label: 'Open Vendor Dashboard',
                        onPressed: () => Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => const VendorDashboardView()),
                        ),
                      ),
                      const SizedBox(height: 10),
                    ],
                    VSecondaryButton(
                      label: vendor == null ? 'Start 5-Step Registration' : 'Edit Registration & KYB',
                      highlight: vendor == null || status == 'pending' || status == 'rejected',
                      onPressed: () => Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const VendorRegisterView()),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ],
      ),
    );
  }
}

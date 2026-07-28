import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../core/api_client.dart';
import '../../shared/bento_card.dart';
import '../../shared/glass_card.dart';

class ProspectsView extends ConsumerStatefulWidget {
  const ProspectsView({Key? key}) : super(key: key);

  @override
  ConsumerState<ProspectsView> createState() => _ProspectsViewState();
}

class _ProspectsViewState extends ConsumerState<ProspectsView> {
  final TextEditingController _searchController = TextEditingController();
  bool _isLoading = false;
  String _error = "";
  List<dynamic> _results = [];
  Map<String, dynamic> _extracted = {
    'industries': [],
    'locations': [],
    'sizes': [],
    'funding': [],  
    'needs': [],
  };

  // Expand states for prospect cards
  final Set<String> _expandedIds = {};

  // Selected filters
  String _selectedEntityType = "all"; // all, people, organization
  String _selectedIndustry = "All";
  String _selectedLocation = "All";
  String _selectedSize = "All";
  String _selectedStage = "All";

  // Sorting
  String _sortBy = "score_desc"; // score_desc, size_desc, size_asc

  @override
  void initState() {
    super.initState();
    _handleSearch(initial: true);
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _handleSearch({bool initial = false, String? customEntityType}) async {
    setState(() {
      _isLoading = true;
      _error = "";
    });

    try {
      final client = ref.read(apiClientProvider);
      final q = initial ? "" : _searchController.text.trim();
      final entityTypeParam = customEntityType ?? _selectedEntityType;
      
      final res = await client.dio.get(
        '/api/v1/prospects/discover',
        queryParameters: {
          'q': q,
          'entity_type': entityTypeParam,
        },
      );
      
      final data = res.data;
      if (mounted) {
        setState(() {
          _results = data['results'] ?? [];
          _extracted = data['query_extracted'] ?? {
            'industries': [],
            'locations': [],
            'sizes': [],
            'funding': [],
            'needs': [],
          };
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = "Failed to fetch prospects. Ensure backend server is running.";
        });
      }
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  List<dynamic> _getFilteredAndSortedResults() {
    List<dynamic> filtered = _results.where((p) {
      if (_selectedEntityType != "all" && p['entity_type'] != _selectedEntityType) return false;
      if (_selectedIndustry != "All" && p['industry'] != _selectedIndustry) return false;
      if (_selectedLocation != "All" && !p['location'].toString().toLowerCase().contains(_selectedLocation.toLowerCase())) return false;
      if (_selectedSize != "All" && p['size'] != _selectedSize) return false;
      if (_selectedStage != "All" && p['funding_stage'].toString().toLowerCase() != _selectedStage.toLowerCase()) return false;
      return true;
    }).toList();

    filtered.sort((a, b) {
      if (_sortBy == "score_desc") {
        return (b['lead_score'] as num).compareTo(a['lead_score'] as num);
      }
      if (_sortBy == "size_desc") {
        final sizeA = _parseSize(a['size']);
        final sizeB = _parseSize(b['size']);
        return sizeB.compareTo(sizeA);
      }
      if (_sortBy == "size_asc") {
        final sizeA = _parseSize(a['size']);
        final sizeB = _parseSize(b['size']);
        return sizeA.compareTo(sizeB);
      }
      return 0;
    });

    return filtered;
  }

  int _parseSize(dynamic sizeStr) {
    if (sizeStr == null) return 0;
    final s = sizeStr.toString();
    if (s.contains('+')) {
      return int.tryParse(s.replaceAll('+', '')) ?? 0;
    }
    if (s.contains('-')) {
      final parts = s.split('-');
      if (parts.length == 2) {
        return int.tryParse(parts[1]) ?? (int.tryParse(parts[0]) ?? 0);
      }
    }
    return int.tryParse(s) ?? 0;
  }

  void _toggleExpand(String id) {
    setState(() {
      if (_expandedIds.contains(id)) {
        _expandedIds.remove(id);
      } else {
        _expandedIds.add(id);
      }
    });
  }

  void _showFiltersBottomSheet() {
    // Unique values
    final industries = ["All", ..._results.map((p) => p['industry'] as String).toSet().toList()];
    final locations = ["All", ..._results.map((p) => p['location'].toString().split(',')[0].trim()).toSet().toList()];
    final sizes = ["All", ..._results.map((p) => p['size'] as String).toSet().toList()];
    final stages = ["All", ..._results.map((p) => p['funding_stage'] as String).toSet().toList()];

    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.charcoal,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(32)),
      ),
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Container(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'ADVANCED FILTERS',
                    style: GoogleFonts.inter(
                      color: const Color(0xFFA1A1AA),
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 1.2,
                    ),
                  ),
                  const SizedBox(height: 20),
                  
                  // Industry
                  _buildDropdownFilter(
                    label: "Industry",
                    value: _selectedIndustry,
                    items: industries,
                    onChanged: (val) {
                      setModalState(() => _selectedIndustry = val!);
                      setState(() {});
                    },
                  ),
                  
                  // Location
                  _buildDropdownFilter(
                    label: "Location",
                    value: _selectedLocation,
                    items: locations,
                    onChanged: (val) {
                      setModalState(() => _selectedLocation = val!);
                      setState(() {});
                    },
                  ),
                  
                  // Size
                  _buildDropdownFilter(
                    label: "Team Size",
                    value: _selectedSize,
                    items: sizes,
                    onChanged: (val) {
                      setModalState(() => _selectedSize = val!);
                      setState(() {});
                    },
                  ),

                  // Funding Stage
                  _buildDropdownFilter(
                    label: "Funding Stage",
                    value: _selectedStage,
                    items: stages,
                    onChanged: (val) {
                      setModalState(() => _selectedStage = val!);
                      setState(() {});
                    },
                  ),

                  const SizedBox(height: 16),
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: Colors.black,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      padding: const EdgeInsets.symmetric(vertical: 14),
                    ),
                    onPressed: () {
                      setModalState(() {
                        _selectedIndustry = "All";
                        _selectedLocation = "All";
                        _selectedSize = "All";
                        _selectedStage = "All";
                      });
                      setState(() {});
                    },
                    child: Text(
                      'RESET FILTERS',
                      style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 12),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildDropdownFilter({
    required String label,
    required String value,
    required List<String> items,
    required ValueChanged<String?> onChanged,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label.toUpperCase(),
            style: GoogleFonts.inter(color: Colors.grey, fontSize: 9, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 4),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(
              color: Colors.white.withOpacity(0.02),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.white.withOpacity(0.06)),
            ),
            child: DropdownButtonHideUnderline(
              child: DropdownButton<String>(
                value: items.contains(value) ? value : items.first,
                dropdownColor: AppTheme.charcoal,
                isExpanded: true,
                onChanged: onChanged,
                style: GoogleFonts.inter(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w500),
                items: items.map((val) {
                  return DropdownMenuItem(
                    value: val,
                    child: Text(val),
                  );
                }).toList(),
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _exportCSV(List<dynamic> items) {
    if (items.isEmpty) return;
    
    // Emulate generating a CSV format
    final buffer = StringBuffer();
    buffer.writeln("Lead Name,Type,Industry,Location,Size,Funding Stage,Lead Score,AI Insight");
    for (var p in items) {
      buffer.writeln(
        '"${p['name']}","${p['entity_type']}","${p['industry']}","${p['location']}","${p['size']}","${p['funding_stage']}",${p['lead_score']}%,"${p['ai_insight']}"'
      );
    }
    
    showDialog(
      context: context,
      builder: (context) {
        return AlertDialog(
          backgroundColor: AppTheme.charcoal,
          title: Text(
            'CSV Export Complete',
            style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold),
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Successfully compiled ${items.length} prospects into CSV format.',
                style: GoogleFonts.inter(color: Colors.white70, fontSize: 13),
              ),
              const SizedBox(height: 12),
              Container(
                constraints: const BoxConstraints(maxHeight: 120),
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.black.withOpacity(0.4),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.white10),
                ),
                child: SingleChildScrollView(
                  child: Text(
                    buffer.toString(),
                    style: const TextStyle(color: Colors.white30, fontFamily: 'monospace', fontSize: 10),
                  ),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('DISMISS'),
            ),
          ],
        );
      },
    );
  }

  Color _getScoreColor(int score) {
    if (score >= 80) return AppTheme.successGreen;
    if (score >= 70) return AppTheme.techBlue;
    return Colors.redAccent;
  }

  Widget _buildEntityTypeChip(String type, String label) {
    final isSelected = _selectedEntityType == type;
    return GestureDetector(
      onTap: () {
        setState(() {
          _selectedEntityType = type;
        });
        _handleSearch(customEntityType: type);
      },
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: isSelected ? Colors.white : Colors.white.withOpacity(0.04),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: isSelected ? Colors.transparent : Colors.white.withOpacity(0.08)),
        ),
        child: Text(
          label,
          style: GoogleFonts.inter(
            color: isSelected ? Colors.black : Colors.white70,
            fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
            fontSize: 11,
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final filteredSorted = _getFilteredAndSortedResults();
    
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        title: Text(
          'Prospect Discovery',
          style: GoogleFonts.outfit(fontWeight: FontWeight.w900, color: Colors.white, fontSize: 22),
        ),
        automaticallyImplyLeading: false,
        backgroundColor: Colors.transparent,
        elevation: 0,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: Colors.white30),
            onPressed: () => _handleSearch(initial: false),
          ),
        ],
      ),
      body: Column(
        children: [
          // Plain English Prompt Search box
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: BentoCard(
              padding: 16,
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _searchController,
                          style: GoogleFonts.inter(color: Colors.white, fontSize: 13),
                          decoration: InputDecoration(
                            hintText: 'e.g. Find SaaS startups in Bangalore with 10-50 employees...',
                            hintStyle: TextStyle(color: Colors.white.withOpacity(0.35), fontSize: 12),
                            prefixIcon: const Icon(Icons.search, color: Colors.white38, size: 18),
                            filled: true,
                            fillColor: Colors.black.withOpacity(0.25),
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(12),
                              borderSide: BorderSide.none,
                            ),
                          ),
                          onSubmitted: (_) => _handleSearch(),
                        ),
                      ),
                      const SizedBox(width: 8),
                      GestureDetector(
                        onTap: () => _handleSearch(),
                        child: Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Icon(Icons.auto_awesome, color: Colors.black, size: 18),
                        ),
                      ),
                    ],
                  ),
                  
                  // Extraction parameters badges
                  if (_extracted['industries'].isNotEmpty ||
                      _extracted['locations'].isNotEmpty ||
                      _extracted['sizes'].isNotEmpty ||
                      _extracted['funding'].isNotEmpty ||
                      _extracted['needs'].isNotEmpty) ...[
                    const SizedBox(height: 12),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      physics: const BouncingScrollPhysics(),
                      child: Row(
                        children: [
                          ...(_extracted['industries'] as List).map((ind) => _buildBadge(ind, Colors.cyan)),
                          ...(_extracted['locations'] as List).map((loc) => _buildBadge(loc, Colors.purpleAccent)),
                          ...(_extracted['sizes'] as List).map((sz) => _buildBadge('$sz members', Colors.green)),
                          ...(_extracted['funding'] as List).map((f) => _buildBadge('$f Stage', Colors.orange)),
                          ...(_extracted['needs'] as List).map((n) => _buildBadge('Need: $n', Colors.pinkAccent)),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),

          // Entity type tabs
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 4),
            child: Row(
              children: [
                _buildEntityTypeChip('all', 'All Leads'),
                const SizedBox(width: 8),
                _buildEntityTypeChip('people', 'People'),
                const SizedBox(width: 8),
                _buildEntityTypeChip('organization', 'Organizations'),
              ],
            ),
          ),

          // Control/Sort Bar
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                InkWell(
                  onTap: _showFiltersBottomSheet,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.white.withOpacity(0.04),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: Colors.white.withOpacity(0.06)),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.filter_list, color: Color(0xFFA1A1AA), size: 14),
                        const SizedBox(width: 6),
                        Text(
                          'Filters',
                          style: GoogleFonts.inter(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.bold),
                        ),
                      ],
                    ),
                  ),
                ),
                
                // Sorting
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.04),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: DropdownButtonHideUnderline(
                    child: DropdownButton<String>(
                      value: _sortBy,
                      dropdownColor: AppTheme.charcoal,
                      style: GoogleFonts.inter(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.bold),
                      onChanged: (val) {
                        setState(() => _sortBy = val!);
                      },
                      items: const [
                        DropdownMenuItem(value: "score_desc", child: Text("Score (High-Low)")),
                        DropdownMenuItem(value: "size_desc", child: Text("Size (Large-Small)")),
                        DropdownMenuItem(value: "size_asc", child: Text("Size (Small-Large)")),
                      ],
                    ),
                  ),
                ),
                
                // CSV Export
                IconButton(
                  icon: const Icon(Icons.download, color: Colors.white70, size: 20),
                  onPressed: () => _exportCSV(filteredSorted),
                ),
              ],
            ),
          ),

          // Results list
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => _handleSearch(initial: false),
              color: AppTheme.techBlue,
              backgroundColor: AppTheme.charcoal,
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator(color: AppTheme.techBlue))
                  : _error.isNotEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                          children: [
                            SizedBox(
                              height: MediaQuery.of(context).size.height * 0.4,
                              child: Center(
                                child: Padding(
                                  padding: const EdgeInsets.all(24.0),
                                  child: Text(
                                    _error,
                                    style: const TextStyle(color: Colors.redAccent, fontSize: 13),
                                    textAlign: TextAlign.center,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        )
                      : filteredSorted.isEmpty
                          ? ListView(
                              physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                              children: [
                                SizedBox(
                                  height: MediaQuery.of(context).size.height * 0.4,
                                  child: Center(
                                    child: Column(
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        Icon(Icons.search_off, color: Colors.white.withOpacity(0.2), size: 48),
                                        const SizedBox(height: 12),
                                        Text(
                                          'No matching prospects found',
                                          style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          'Try a different prompt or clear filters.',
                                          style: GoogleFonts.inter(color: Colors.grey, fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            )
                          : ListView.builder(
                              physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                              padding: const EdgeInsets.all(16),
                              itemCount: filteredSorted.length,
                              itemBuilder: (context, index) {
                                final p = filteredSorted[index];
                                final isExpanded = _expandedIds.contains(p['id'].toString());
                                final leadScore = (p['lead_score'] ?? 0) as int;
                                final scoreColor = _getScoreColor(leadScore);
                                final isPeople = p['entity_type'] == "people";

                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 12),
                                  child: GlassCard(
                                    padding: 16,
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        // Header profile
                                        Row(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment: CrossAxisAlignment.start,
                                                children: [
                                                  Row(
                                                    children: [
                                                      Icon(
                                                        isPeople ? Icons.person : Icons.business, 
                                                        color: isPeople ? AppTheme.techBlue : AppTheme.accentPurple, 
                                                        size: 16
                                                      ),
                                                      const SizedBox(width: 6),
                                                      Expanded(
                                                        child: Text(
                                                          p['name'] ?? '',
                                                          style: GoogleFonts.outfit(
                                                            color: Colors.white,
                                                            fontWeight: FontWeight.bold,
                                                            fontSize: 16,
                                                          ),
                                                          maxLines: 1,
                                                          overflow: TextOverflow.ellipsis,
                                                        ),
                                                      ),
                                                      const SizedBox(width: 8),
                                                      Container(
                                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                                        decoration: BoxDecoration(
                                                          color: Colors.white.withOpacity(0.06),
                                                          borderRadius: BorderRadius.circular(4),
                                                        ),
                                                        child: Text(
                                                          p['industry'] ?? '',
                                                          style: const TextStyle(color: Colors.white70, fontSize: 8, fontWeight: FontWeight.bold),
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                  const SizedBox(height: 6),
                                                  Text(
                                                    p['description'] ?? '',
                                                    style: GoogleFonts.inter(color: Colors.white60, fontSize: 11),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            const SizedBox(width: 12),
                                            
                                            // Circular lead score representation
                                            Container(
                                              width: 44,
                                              height: 44,
                                              decoration: BoxDecoration(
                                                shape: BoxShape.circle,
                                                border: Border.all(color: scoreColor, width: 2),
                                                color: scoreColor.withOpacity(0.05),
                                              ),
                                              child: Center(
                                                child: Text(
                                                  '$leadScore%',
                                                  style: GoogleFonts.outfit(
                                                    color: Colors.white,
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.w900,
                                                  ),
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 12),
                                        
                                        // Metadata Row
                                        SingleChildScrollView(
                                          scrollDirection: Axis.horizontal,
                                          child: Row(
                                            children: [
                                              const Icon(Icons.location_on, color: Colors.cyan, size: 12),
                                              const SizedBox(width: 4),
                                              Text(p['location'] ?? '', style: const TextStyle(color: Colors.white30, fontSize: 10)),
                                              const SizedBox(width: 12),
                                              const Icon(Icons.people, color: Colors.green, size: 12),
                                              const SizedBox(width: 4),
                                              Text('${p['size']} members', style: const TextStyle(color: Colors.white30, fontSize: 10)),
                                              const SizedBox(width: 12),
                                              const Icon(Icons.monetization_on, color: Colors.orange, size: 12),
                                              const SizedBox(width: 4),
                                              Text(p['funding_stage'] ?? '', style: const TextStyle(color: Colors.white30, fontSize: 10)),
                                            ],
                                          ),
                                        ),
                                        
                                        // Needs tags
                                        if (p['needs'] != null) ...[
                                          const SizedBox(height: 8),
                                          Wrap(
                                            spacing: 6,
                                            runSpacing: 4,
                                            children: (p['needs'] as List).map((n) {
                                              return Container(
                                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                                decoration: BoxDecoration(
                                                  color: Colors.white.withOpacity(0.03),
                                                  borderRadius: BorderRadius.circular(20),
                                                  border: Border.all(color: Colors.white.withOpacity(0.06)),
                                                ),
                                                child: Text(
                                                  n,
                                                  style: const TextStyle(color: Colors.white30, fontSize: 8, fontWeight: FontWeight.bold),
                                                ),
                                              );
                                            }).toList(),
                                          ),
                                        ],
                                        
                                        // AI Insight
                                        const SizedBox(height: 12),
                                        Container(
                                          padding: const EdgeInsets.all(12),
                                          decoration: BoxDecoration(
                                            color: Colors.purple.withOpacity(0.04),
                                            borderRadius: BorderRadius.circular(12),
                                            border: Border.all(color: Colors.purple.withOpacity(0.1)),
                                          ),
                                          child: Row(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              const Icon(Icons.auto_awesome, color: Colors.purpleAccent, size: 14),
                                              const SizedBox(width: 8),
                                              Expanded(
                                                child: Text(
                                                  'AI Insight: ${p['ai_insight']}',
                                                  style: GoogleFonts.inter(color: Colors.white70, fontSize: 11, height: 1.4),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        
                                        // Collapsible contacts trigger
                                        const SizedBox(height: 10),
                                        InkWell(
                                          onTap: () => _toggleExpand(p['id'].toString()),
                                          child: Container(
                                            width: double.infinity,
                                            padding: const EdgeInsets.symmetric(vertical: 8),
                                            decoration: BoxDecoration(
                                              color: Colors.white.withOpacity(0.02),
                                              borderRadius: BorderRadius.circular(8),
                                            ),
                                            child: Row(
                                              mainAxisAlignment: MainAxisAlignment.center,
                                              children: [
                                                Text(
                                                  isExpanded ? 'Hide Decision Makers' : 'Reveal Decision Makers & Public Contacts',
                                                  style: GoogleFonts.inter(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.bold),
                                                ),
                                                const SizedBox(width: 4),
                                                Icon(
                                                  isExpanded ? Icons.keyboard_arrow_up : Icons.keyboard_arrow_down,
                                                  color: Colors.white70,
                                                  size: 14,
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                        
                                        // Expanded contacts
                                        if (isExpanded) ...[
                                          const SizedBox(height: 12),
                                          const Divider(color: Colors.white10),
                                          const SizedBox(height: 8),
                                          Row(
                                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                            children: [
                                              const Text('Public Email:', style: TextStyle(color: Colors.white38, fontSize: 10)),
                                              Text(
                                                p['contact_email'] ?? '',
                                                style: GoogleFonts.inter(color: AppTheme.techBlue, fontSize: 11, fontWeight: FontWeight.bold),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 12),
                                          Text(
                                            'DECISION MAKERS',
                                            style: GoogleFonts.inter(color: Colors.grey, fontSize: 8, fontWeight: FontWeight.bold, letterSpacing: 0.8),
                                          ),
                                          const SizedBox(height: 8),
                                          Column(
                                            children: (p['decision_makers'] as List).map((dm) {
                                              return Container(
                                                margin: const EdgeInsets.only(bottom: 6),
                                                padding: const EdgeInsets.all(10),
                                                decoration: BoxDecoration(
                                                  color: Colors.black.withOpacity(0.3),
                                                  borderRadius: BorderRadius.circular(10),
                                                  border: Border.all(color: Colors.white.withOpacity(0.04)),
                                                ),
                                                child: Row(
                                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                                  children: [
                                                    Column(
                                                      crossAxisAlignment: CrossAxisAlignment.start,
                                                      children: [
                                                        Text(dm['name'] ?? '', style: GoogleFonts.inter(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold)),
                                                        const SizedBox(height: 2),
                                                        Text(dm['role'] ?? '', style: GoogleFonts.inter(color: Colors.white38, fontSize: 9)),
                                                      ],
                                                    ),
                                                    Row(
                                                      children: [
                                                        IconButton(
                                                          icon: const Icon(Icons.email, color: Colors.white30, size: 16),
                                                          onPressed: () {}, // Simulated action
                                                        ),
                                                        IconButton(
                                                          icon: const Icon(Icons.link, color: Colors.white30, size: 16),
                                                          onPressed: () {}, // Simulated action
                                                        ),
                                                      ],
                                                    ),
                                                  ],
                                                ),
                                              );
                                            }).toList(),
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBadge(String label, Color color) {
    return Container(
      margin: const EdgeInsets.only(right: 6),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withOpacity(0.08),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withOpacity(0.2)),
      ),
      child: Text(
        label,
        style: TextStyle(color: color, fontSize: 10, fontWeight: FontWeight.bold),
      ),
    );
  }
}

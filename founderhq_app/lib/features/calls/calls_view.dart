import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:file_picker/file_picker.dart';
import 'package:dio/dio.dart';
import 'calls_detail_view.dart';
import 'package:founderhq_app/core/api_client.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';

class CallLead {
  final String id;
  final String name;
  final String phone;
  final String email;
  final String company;
  final String otherInfo;
  String status; // idle, calling, connected, completed, failed, busy, no-answer, voicemail
  String? duration;
  String? sentiment; // positive, neutral, negative, dnd
  String? summary;
  List<Map<String, String>>? transcript;
  String? notes;

  CallLead({
    required this.id,
    required this.name,
    required this.phone,
    required this.email,
    required this.company,
    required this.otherInfo,
    this.status = 'idle',
    this.duration,
    this.sentiment,
    this.summary,
    this.transcript,
    this.notes,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'phone': phone,
        'email': email,
        'company': company,
        'otherInfo': otherInfo,
        'status': status,
        'duration': duration,
        'sentiment': sentiment,
        'summary': summary,
        'transcript': transcript,
        'notes': notes,
      };
}

class CallsView extends ConsumerStatefulWidget {
  const CallsView({Key? key}) : super(key: key);

  @override
  ConsumerState<CallsView> createState() => _CallsViewState();
}

class _CallsViewState extends ConsumerState<CallsView> {
  // State variables
  final List<CallLead> _leads = [];
  final Set<String> _selectedLeadIds = {};
  bool _campaignActive = false;
  bool _showSettings = false;
  String _searchQuery = "";
  
  // Timer for outbound simulation
  Timer? _callingTimer;
  
  // Controllers
  final _searchController = TextEditingController();
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _phoneController = TextEditingController();
  final _companyController = TextEditingController();
  final _infoController = TextEditingController();
  final _webhookController = TextEditingController();
  final _campaignController = TextEditingController(text: "App Outbound Campaign");
  final _callerIdController = TextEditingController(text: "+1 (555) 902-8812");

  bool _isLoadingDb = false;

  Future<void> _fetchDbLeads() async {
    setState(() {
      _isLoadingDb = true;
    });
    try {
      final client = ref.read(apiClientProvider);
      final response = await client.dio.get('/api/v1/prospects/leads');
      final List<dynamic> data = response.data;
      setState(() {
        _leads.clear();
        _leads.addAll(data.map((item) => CallLead(
          id: item['id'].toString(),
          name: item['name'] ?? '',
          phone: item['phone'] ?? '',
          email: item['email'] ?? '',
          company: item['company'] ?? 'Unknown Company',
          otherInfo: item['details'] ?? '',
          status: 'idle',
        )));
        _selectedLeadIds.retainAll(_leads.map((l) => l.id));
      });
    } catch (e) {
      debugPrint("Failed to load leads from database: $e");
      _showSnackBar("Failed to load database leads.", isError: true);
    } finally {
      setState(() {
        _isLoadingDb = false;
      });
    }
  }

  @override
  void initState() {
    super.initState();
    _searchController.addListener(() {
      setState(() {
        _searchQuery = _searchController.text;
      });
    });
    Future.microtask(() => _fetchDbLeads());
  }

  @override
  void dispose() {
    _searchController.dispose();
    _nameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _companyController.dispose();
    _infoController.dispose();
    _webhookController.dispose();
    _campaignController.dispose();
    _callerIdController.dispose();
    _callingTimer?.cancel();
    super.dispose();
  }

  // Parse CSV File picker
  Future<void> _pickCSVFile() async {
    try {
      FilePickerResult? result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['csv'],
      );

      if (result != null) {
        String csvString = "";
        if (result.files.single.bytes != null) {
          csvString = utf8.decode(result.files.single.bytes!);
        } else if (result.files.single.path != null) {
          final file = File(result.files.single.path!);
          csvString = await file.readAsString();
        }

        if (csvString.isEmpty) {
          _showSnackBar("Uploaded CSV is empty.", isError: true);
          return;
        }

        List<String> lines = csvString.split(RegExp(r'\r?\n'));
        if (lines.isEmpty) return;

        List<String> headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replaceAll(RegExp(r'''^["']|["']$'''), '')).toList();
        int nameIdx = headers.indexOf('name');
        int phoneIdx = headers.indexOf('phone');
        int emailIdx = headers.indexOf('email');
        int companyIdx = headers.indexWhere((h) => h.contains('company') || h.contains('org'));
        int infoIdx = headers.indexWhere((h) => h.contains('info') || h.contains('other') || h.contains('note') || h.contains('detail'));

        if (nameIdx == -1 || phoneIdx == -1) {
          _showSnackBar("CSV must contain at least 'name' and 'phone' headers.", isError: true);
          return;
        }

        List<Map<String, dynamic>> uploadPayload = [];
        for (int i = 1; i < lines.length; i++) {
          String line = lines[i].trim();
          if (line.isEmpty) continue;

          List<String> cols = line.split(RegExp(r',(?=(?:(?:[^"]*"){2})*[^"]*$)')).map((c) => c.trim().replaceAll(RegExp(r'''^["']|["']$'''), '')).toList();
          
          if (cols.length > nameIdx && cols.length > phoneIdx) {
            String name = cols[nameIdx];
            String phone = cols[phoneIdx];
            if (name.isNotEmpty && phone.isNotEmpty) {
              String email = (emailIdx != -1 && cols.length > emailIdx) ? cols[emailIdx] : "";
              String company = (companyIdx != -1 && cols.length > companyIdx) ? cols[companyIdx] : "Unknown Company";
              String info = (infoIdx != -1 && cols.length > infoIdx) ? cols[infoIdx] : "";

              uploadPayload.add({
                'name': name,
                'phone': phone,
                'email': email,
                'company': company,
                'details': info,
              });
            }
          }
        }

        if (uploadPayload.isEmpty) {
          _showSnackBar("No valid leads with name and phone number found.", isError: true);
          return;
        }

        // Post bulk upload to database
        try {
          final client = ref.read(apiClientProvider);
          await client.dio.post('/api/v1/prospects/leads/bulk', data: {
            'leads': uploadPayload
          });
          _showSnackBar("Uploaded ${uploadPayload.length} leads successfully!");
          _fetchDbLeads(); // refresh from db
        } catch (e) {
          debugPrint("Failed bulk upload to database: $e");
          _showSnackBar("Upload failed: $e", isError: true);
        }
      }
    } catch (e) {
      _showSnackBar("Failed to parse file: $e", isError: true);
    }
  }

  void _showAddLeadBottomSheet() {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.darkCard,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) {
        return Container(
          decoration: BoxDecoration(
            color: AppTheme.darkCard,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            border: Border.all(color: AppTheme.darkBorder),
          ),
          padding: EdgeInsets.only(
            bottom: MediaQuery.of(context).viewInsets.bottom + 24,
            left: 24,
            right: 24,
            top: 24,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      "ADD SINGLE LEAD ENTRY",
                      style: GoogleFonts.outfit(
                        color: AppTheme.textPrimary,
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                        letterSpacing: 0.5,
                      ),
                    ),
                    IconButton(
                      icon: Icon(Icons.close, color: AppTheme.textSecondary, size: 20),
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                _buildTextField(_nameController, "Prospect Fullname *", "e.g. Rahul Sharma"),
                const SizedBox(height: 12),
                _buildTextField(_phoneController, "Phone Number * (with country code)", "e.g. +91 98765 43210"),
                const SizedBox(height: 12),
                _buildTextField(_emailController, "Email address", "e.g. rahul@domain.com"),
                const SizedBox(height: 12),
                _buildTextField(_companyController, "Company target", "e.g. PayGlide Tech"),
                const SizedBox(height: 12),
                _buildTextField(_infoController, "Other information / Notes", "e.g. Raising \$200k pre-seed.", maxLines: 2),
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: () async {
                      await _submitSingleLead();
                      if (mounted) {
                        Navigator.pop(context);
                      }
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.gold,
                      foregroundColor: AppTheme.onLime,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: Text("ADD LEAD", style: GoogleFonts.outfit(fontSize: 12, fontWeight: FontWeight.bold)),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  // Add Single Lead Form submit
  Future<void> _submitSingleLead() async {
    String name = _nameController.text.trim();
    String phone = _phoneController.text.trim();
    String email = _emailController.text.trim();
    String company = _companyController.text.trim();
    String info = _infoController.text.trim();

    if (name.isEmpty || phone.isEmpty) {
      _showSnackBar("Name and Phone Number are required fields.", isError: true);
      return;
    }

    final leadData = {
      'name': name,
      'phone': phone,
      'email': email,
      'company': company.isEmpty ? 'Unknown Company' : company,
      'details': info,
    };

    try {
      final client = ref.read(apiClientProvider);
      await client.dio.post('/api/v1/prospects/leads', data: leadData);
      _showSnackBar("Added $name to dial queue.");
      _nameController.clear();
      _phoneController.clear();
      _emailController.clear();
      _companyController.clear();
      _infoController.clear();
      _fetchDbLeads(); // refresh from db
    } catch (e) {
      debugPrint("Failed to add lead to database: $e");
      _showSnackBar("Failed to add lead: $e", isError: true);
    }
  }

  // Trigger external Webhook trigger via Dio
  Future<bool> _postWebhook(CallLead lead, {bool isTest = false}) async {
    final url = _webhookController.text.trim();
    if (url.isEmpty) return true; // mock only

    try {
      final dio = Dio();
      final response = await dio.post(
        url,
        data: {
          'event': isTest ? 'test_call' : 'campaign_call',
          'campaign': _campaignController.text,
          'caller_id': _callerIdController.text,
          'lead': {
            'name': lead.name,
            'phone': lead.phone,
            'email': lead.email,
            'company': lead.company,
            'other_info': lead.otherInfo
          }
        },
      );
      return response.statusCode == 200 || response.statusCode == 201;
    } catch (e) {
      debugPrint("Webhook post failed: $e");
      return false;
    }
  }

  // Launch campaign calling logic
  void _startCampaign() {
    final authState = ref.read(authProvider);
    final callCredits = authState.user?['call_credits'] ?? 0.0;
    if (callCredits <= 0) {
      _showSnackBar("Insufficient credits. Please top up your calling minutes on web.", isError: true);
      return;
    }

    final selectedLeads = _leads.where((l) => _selectedLeadIds.contains(l.id)).toList();
    if (selectedLeads.isEmpty) {
      _showSnackBar("Please select at least one lead to launch.", isError: true);
      return;
    }

    if (selectedLeads.every((l) => l.status == 'completed' || l.status == 'failed')) {
      setState(() {
        for (var l in selectedLeads) {
          l.status = 'idle';
        }
      });
    }

    setState(() {
      _campaignActive = true;
    });

    _showSnackBar("Campaign Started!");

    _callingTimer = Timer.periodic(const Duration(seconds: 4), (timer) {
      final currentSelected = _leads.where((l) => _selectedLeadIds.contains(l.id)).toList();
      final idleLeads = currentSelected.where((l) => l.status == 'idle').toList();
      final activeCalls = currentSelected.where((l) => l.status == 'calling' || l.status == 'connected').length;

      if (idleLeads.isEmpty && activeCalls == 0) {
        _stopCampaign();
        _showSnackBar("Outbound campaign complete!");
        return;
      }

      if (activeCalls < 3 && idleLeads.isNotEmpty) {
        final lead = idleLeads.first;
        _dialLead(lead);
      }
    });
  }

  void _stopCampaign() {
    _callingTimer?.cancel();
    setState(() {
      _campaignActive = false;
      for (var l in _leads) {
        if (l.status == 'calling' || l.status == 'connected') {
          l.status = 'idle';
        }
      }
    });
    _showSnackBar("Campaign Paused.");
  }

  void _dialLead(CallLead lead) {
    setState(() {
      lead.status = 'calling';
    });
    _postWebhook(lead);

    Timer(const Duration(seconds: 3), () {
      if (!_campaignActive) return;
      setState(() {
        lead.status = 'connected';
      });

      Timer(const Duration(seconds: 5), () {
        if (!_campaignActive) return;
        final rand = DateTime.now().millisecond % 4;
        
        setState(() {
          if (rand == 0) {
            lead.status = 'completed';
            lead.duration = '1:12';
            lead.sentiment = 'positive';
            lead.summary = 'Spoke with ${lead.name}. Highly interested, confirmed meeting details.';
            lead.transcript = [
              {'speaker': 'agent', 'text': 'Hi ${lead.name}, Alex from FounderHQ. Do you want to join our pitching mixer?', 'time': '0:03'},
              {'speaker': 'prospect', 'text': 'Yes, we are active fundraising. Email me details.', 'time': '0:09'},
            ];
          } else if (rand == 1) {
            lead.status = 'completed';
            lead.duration = '0:42';
            lead.sentiment = 'neutral';
            lead.summary = 'Connected but busy. Requested callback next week.';
            lead.transcript = [
              {'speaker': 'agent', 'text': 'Hello, Alex from FounderHQ.', 'time': '0:02'},
              {'speaker': 'prospect', 'text': 'I am in a meeting, call next Tuesday.', 'time': '0:06'},
            ];
          } else if (rand == 2) {
            lead.status = 'busy';
            lead.sentiment = 'dnd';
          } else {
            lead.status = 'voicemail';
            lead.sentiment = 'neutral';
          }
        });
      });
    });
  }

  void _showSnackBar(String msg, {bool isError = false}) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg, style: GoogleFonts.outfit(fontSize: 12, fontWeight: FontWeight.w600)),
      backgroundColor: isError ? const Color(0xFFEF4444) : const Color(0xFF27272A),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final callCredits = authState.user?['call_credits'] ?? 0.0;

    // Stats calculation
    final totalCalls = _leads.length;
    final completedCalls = _leads.where((l) => l.status == 'completed').length;
    final answeredLeads = _leads.where((l) => l.status != 'idle' && l.status != 'calling').length;
    final answerRate = answeredLeads > 0 ? ((completedCalls / answeredLeads) * 100).round() : 0;
    final positiveCalls = _leads.where((l) => l.sentiment == 'positive').length;
    final positiveRate = completedCalls > 0 ? ((positiveCalls / completedCalls) * 100).round() : 0;

    // Filter leads list based on search query
    final query = _searchQuery.toLowerCase();
    final filteredLeads = _leads.where((l) {
      return l.name.toLowerCase().contains(query) ||
          l.phone.toLowerCase().contains(query) ||
          l.email.toLowerCase().contains(query) ||
          l.company.toLowerCase().contains(query) ||
          l.otherInfo.toLowerCase().contains(query);
    }).toList();

    final displayedLeads = query.isEmpty
        ? filteredLeads.take(5).toList()
        : filteredLeads.take(50).toList();

    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _fetchDbLeads,
          color: AppTheme.gold,
          backgroundColor: AppTheme.darkCard,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16.0),
            child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Top Title & Controls
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text("AI Cold Dialer", style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 20, fontWeight: FontWeight.bold)),
                      Text(
                        "Outbound campaign center • ${callCredits.toStringAsFixed(1)}m credits left",
                        style: GoogleFonts.outfit(
                          color: callCredits > 0 ? AppTheme.textSecondary : const Color(0xFFEF4444),
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                  Row(
                    children: [
                      IconButton(
                        icon: Icon(
                          _showSettings ? Icons.settings : Icons.settings_outlined,
                          color: _showSettings ? AppTheme.textPrimary : AppTheme.textSecondary,
                        ),
                        onPressed: () {
                          setState(() {
                            _showSettings = !_showSettings;
                          });
                        },
                      ),
                      const SizedBox(width: 4),
                      _campaignActive
                          ? ElevatedButton.icon(
                              onPressed: _stopCampaign,
                              icon: const Icon(Icons.pause, size: 14),
                              label: Text("PAUSE", style: GoogleFonts.outfit(fontSize: 11, fontWeight: FontWeight.bold)),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFFEF4444),
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                            )
                          : ElevatedButton.icon(
                              onPressed: _startCampaign,
                              icon: const Icon(Icons.play_arrow, size: 14),
                              label: Text("LAUNCH", style: GoogleFonts.outfit(fontSize: 11, fontWeight: FontWeight.bold)),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: AppTheme.gold,
                                foregroundColor: AppTheme.onLime,
                                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                            ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 20),

              // Overview Stats Cards
              Row(
                children: [
                  Expanded(
                    child: _buildMiniStatCard("Selected", "${_selectedLeadIds.length} / $totalCalls", Colors.purpleAccent),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _buildMiniStatCard("Dials", completedCalls.toString(), Colors.cyanAccent),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _buildMiniStatCard("Answers", "$answerRate%", const Color(0xFF10B981)),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _buildMiniStatCard("Hot Lead", "$positiveRate%", Colors.amberAccent),
                  ),
                ],
              ),
              const SizedBox(height: 20),

              // Collapsible Webhook Settings Section
              if (_showSettings) ...[
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppTheme.darkCard,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: AppTheme.darkBorder),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text("OUTBOUND WEBHOOK SETTINGS", style: GoogleFonts.outfit(color: AppTheme.textSecondary, fontSize: 9, fontWeight: FontWeight.bold, letterSpacing: 1)),
                      const SizedBox(height: 12),
                      _buildTextField(_campaignController, "Campaign Label", "e.g. Outbound Batch A"),
                      const SizedBox(height: 10),
                      _buildTextField(_webhookController, "n8n Webhook URL", "https://n8n.primary.domain/webhook/..."),
                      const SizedBox(height: 10),
                      _buildTextField(_callerIdController, "Custom Caller ID Number", "+1 (555) 902-8812"),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
              ],

              // Lead Importers Block
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppTheme.darkCard,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: AppTheme.darkBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text("UPLOAD / LOAD LEADS LIST", style: GoogleFonts.outfit(color: AppTheme.textSecondary, fontSize: 10, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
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
                            "CSV Requirements:\nFile must contain columns for Name, Email, Phone number (with country code e.g. +91 99999 88888), and other information.",
                            style: GoogleFonts.outfit(color: Colors.amberAccent.withOpacity(0.8), fontSize: 10, height: 1.4, fontWeight: FontWeight.w500),
                          ),
                          const SizedBox(height: 12),
                          SizedBox(
                            width: double.infinity,
                            child: OutlinedButton.icon(
                              onPressed: _pickCSVFile,
                              icon: const Icon(Icons.upload_file, size: 16),
                              label: Text("CHOOSE CSV FILE", style: GoogleFonts.outfit(fontSize: 11, fontWeight: FontWeight.bold)),
                              style: OutlinedButton.styleFrom(
                                foregroundColor: Colors.white,
                                side: BorderSide(color: AppTheme.darkBorder),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                padding: const EdgeInsets.symmetric(vertical: 12),
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                          SizedBox(
                            width: double.infinity,
                            child: OutlinedButton.icon(
                              onPressed: _showAddLeadBottomSheet,
                              icon: const Icon(Icons.person_add_alt_1, size: 16),
                              label: Text("ADD SINGLE LEAD", style: GoogleFonts.outfit(fontSize: 11, fontWeight: FontWeight.bold)),
                              style: OutlinedButton.styleFrom(
                                foregroundColor: Colors.white,
                                side: BorderSide(color: AppTheme.darkBorder),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                padding: const EdgeInsets.symmetric(vertical: 12),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),

              // Search Lead Queue Section
              Text("LEADS OUTBOUND QUEUE", style: GoogleFonts.outfit(color: AppTheme.textSecondary, fontSize: 10, fontWeight: FontWeight.bold)),
              const SizedBox(height: 10),
              TextField(
                controller: _searchController,
                style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 12),
                decoration: InputDecoration(
                  hintText: "Search leads by name, phone, or company...",
                  hintStyle: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 12),
                  prefixIcon: Icon(Icons.search, color: AppTheme.textTertiary, size: 16),
                  suffixIcon: _searchQuery.isNotEmpty
                      ? IconButton(
                          icon: Icon(Icons.clear, color: AppTheme.textTertiary, size: 16),
                          onPressed: () {
                            _searchController.clear();
                          },
                        )
                      : null,
                  filled: true,
                  fillColor: AppTheme.darkCard,
                  enabledBorder: OutlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder), borderRadius: BorderRadius.circular(10)),
                  focusedBorder: OutlineInputBorder(borderSide: BorderSide(color: AppTheme.textPrimary), borderRadius: BorderRadius.circular(10)),
                  contentPadding: const EdgeInsets.all(12),
                ),
              ),
              const SizedBox(height: 12),

              // Selection Toggle and Visibility Status Row
              if (!_isLoadingDb && _leads.isNotEmpty) ...[
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      query.isEmpty
                          ? "SHOWING TOP 5 OF ${filteredLeads.length} LEADS"
                          : "SEARCH RESULTS (TOP 50 OF ${filteredLeads.length})",
                      style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 9, fontWeight: FontWeight.bold, letterSpacing: 0.5),
                    ),
                    GestureDetector(
                      onTap: () {
                        setState(() {
                          final displayedIds = displayedLeads.map((l) => l.id).toList();
                          final allSelected = displayedIds.every((id) => _selectedLeadIds.contains(id));
                          if (allSelected) {
                            _selectedLeadIds.removeAll(displayedIds);
                          } else {
                            _selectedLeadIds.addAll(displayedIds);
                          }
                        });
                      },
                      child: Text(
                        displayedLeads.isNotEmpty && displayedLeads.every((l) => _selectedLeadIds.contains(l.id))
                            ? "DESELECT ALL"
                            : "SELECT ALL",
                        style: GoogleFonts.outfit(
                          color: const Color(0xFFa855f7),
                          fontSize: 9,
                          fontWeight: FontWeight.bold,
                          letterSpacing: 0.5,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
              ],

              // Queue list
              _isLoadingDb
                  ? Center(
                      child: Padding(
                        padding: EdgeInsets.all(24.0),
                        child: CircularProgressIndicator(color: AppTheme.gold),
                      ),
                    )
                  : displayedLeads.isEmpty
                      ? Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(32),
                          decoration: BoxDecoration(
                            color: AppTheme.darkCard,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: AppTheme.darkBorder),
                          ),
                          child: Center(
                            child: Text(
                              _leads.isEmpty
                                  ? "Outbound queue is empty. Load CSV or enter a lead above."
                                  : "No leads match your search query.",
                              textAlign: TextAlign.center,
                              style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 11, height: 1.5),
                            ),
                          ),
                        )
                  : ListView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemCount: displayedLeads.length,
                      itemBuilder: (context, index) {
                        final lead = displayedLeads[index];
                        return GestureDetector(
                          onTap: () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (context) => CallDetailView(lead: lead),
                              ),
                            );
                          },
                          child: Container(
                            margin: const EdgeInsets.only(bottom: 8),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppTheme.darkCard,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: AppTheme.darkBorder),
                            ),
                            child: Row(
                              children: [
                                GestureDetector(
                                  behavior: HitTestBehavior.opaque,
                                  onTap: () {
                                    setState(() {
                                      if (_selectedLeadIds.contains(lead.id)) {
                                        _selectedLeadIds.remove(lead.id);
                                      } else {
                                        _selectedLeadIds.add(lead.id);
                                      }
                                    });
                                  },
                                  child: Padding(
                                    padding: const EdgeInsets.only(right: 12.0, top: 4.0, bottom: 4.0),
                                    child: Container(
                                      width: 20,
                                      height: 20,
                                      decoration: BoxDecoration(
                                        color: _selectedLeadIds.contains(lead.id)
                                            ? const Color(0xFFa855f7)
                                            : Colors.transparent,
                                        borderRadius: BorderRadius.circular(6),
                                        border: Border.all(
                                          color: _selectedLeadIds.contains(lead.id)
                                              ? const Color(0xFFa855f7)
                                              : AppTheme.textTertiary,
                                          width: 1.5,
                                        ),
                                      ),
                                      child: _selectedLeadIds.contains(lead.id)
                                          ? Icon(Icons.check, color: AppTheme.textPrimary, size: 13)
                                          : null,
                                    ),
                                  ),
                                ),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(lead.name, style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 13, fontWeight: FontWeight.bold)),
                                      const SizedBox(height: 2),
                                      Text('${lead.company} • ${lead.phone}', style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 10)),
                                    ],
                                  ),
                                ),
                                Row(
                                  children: [
                                    _buildStatusChip(lead.status),
                                    const SizedBox(width: 8),
                                    Icon(Icons.chevron_right, color: AppTheme.textSecondary),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
            ],
          ),
        ),
      ),
      ),
    );
  }

  Widget _buildMiniStatCard(String label, String value, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
      decoration: BoxDecoration(
        color: AppTheme.darkCard,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label.toUpperCase(), style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 8, fontWeight: FontWeight.bold)),
          const SizedBox(height: 6),
          Text(value, style: GoogleFonts.outfit(color: color, fontSize: 14, fontWeight: FontWeight.w900)),
        ],
      ),
    );
  }

  Widget _buildTextField(TextEditingController controller, String label, String placeholder, {int maxLines = 1}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 10, fontWeight: FontWeight.bold)),
        const SizedBox(height: 6),
        TextField(
          controller: controller,
          maxLines: maxLines,
          style: GoogleFonts.outfit(color: AppTheme.textPrimary, fontSize: 12),
          decoration: InputDecoration(
            hintText: placeholder,
            hintStyle: GoogleFonts.outfit(color: AppTheme.textTertiary, fontSize: 12),
            filled: true,
            fillColor: AppTheme.darkBg,
            enabledBorder: OutlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder), borderRadius: BorderRadius.circular(10)),
            focusedBorder: OutlineInputBorder(borderSide: BorderSide(color: AppTheme.textPrimary), borderRadius: BorderRadius.circular(10)),
            contentPadding: const EdgeInsets.all(12),
          ),
        ),
      ],
    );
  }

  Widget _buildStatusChip(String status) {
    Color bg = AppTheme.darkBorder;
    Color fg = AppTheme.textSecondary;
    
    switch (status) {
      case 'idle':
        bg = AppTheme.darkSurface;
        fg = AppTheme.textTertiary;
        break;
      case 'calling':
        bg = AppTheme.darkSurface;
        fg = AppTheme.textPrimary;
        break;
      case 'connected':
        bg = Colors.cyan.withOpacity(0.15);
        fg = Colors.cyan;
        break;
      case 'completed':
        bg = const Color(0xFF10B981).withOpacity(0.15);
        fg = const Color(0xFF10B981);
        break;
      case 'failed':
      case 'busy':
        bg = const Color(0xFFEF4444).withOpacity(0.15);
        fg = const Color(0xFFEF4444);
        break;
      case 'voicemail':
        bg = Colors.blue.withOpacity(0.15);
        fg = Colors.blue;
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(status.toUpperCase(), style: GoogleFonts.outfit(color: fg, fontSize: 8, fontWeight: FontWeight.bold)),
    );
  }
}

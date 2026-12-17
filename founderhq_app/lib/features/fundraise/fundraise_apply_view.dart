import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers/fundraise_provider.dart';
import '../../core/theme/app_theme.dart';

class FundraiseApplyView extends ConsumerStatefulWidget {
  const FundraiseApplyView({Key? key}) : super(key: key);

  @override
  ConsumerState<FundraiseApplyView> createState() => _FundraiseApplyViewState();
}

class _FundraiseApplyViewState extends ConsumerState<FundraiseApplyView> {
  int _currentStep = 0;
  bool _isSubmitting = false;

  // Step 1: Company details
  final _companyNameController = TextEditingController();
  final _descriptionController = TextEditingController();
  String _selectedSector = 'saas';
  final _websiteController = TextEditingController();

  final List<String> _sectors = [
    'fintech', 'healthtech', 'edtech', 'saas',
    'ecommerce', 'deeptech', 'climate', 'other'
  ];

  // Step 2: Founding Team
  final List<Map<String, String>> _foundingTeam = [
    {'name': '', 'role': '', 'linkedin_url': '', 'bio': ''}
  ];

  // Step 3: Documents
  String _pitchDeckUrl = '';
  String _financialsUrl = '';
  bool _uploadingPitchDeck = false;

  // Step 4: Funding Goals
  final _softCapController = TextEditingController();
  final _hardCapController = TextEditingController();
  String _selectedRoundType = 'equity';
  final _equityOfferedController = TextEditingController();
  final _valuationCapController = TextEditingController();
  final _revenueShareController = TextEditingController();
  double _requestedDurationMinutes = 60.0;

  double _calculateSlotFee(double durationMinutes) {
    final dur = durationMinutes.clamp(30.0, 1440.0);
    final tiers = [
      {'dur': 30.0, 'fee': 2500.0},
      {'dur': 60.0, 'fee': 5000.0},
      {'dur': 120.0, 'fee': 8000.0},
      {'dur': 240.0, 'fee': 12000.0},
      {'dur': 480.0, 'fee': 20000.0},
      {'dur': 1440.0, 'fee': 50000.0},
    ];

    for (int i = 0; i < tiers.length - 1; i++) {
      final low = tiers[i];
      final high = tiers[i + 1];
      if (dur >= low['dur']! && dur <= high['dur']!) {
        final ratio = (dur - low['dur']!) / (high['dur']! - low['dur']!);
        return low['fee']! + ratio * (high['fee']! - low['fee']!);
      }
    }
    return 50000.0;
  }

  void _simulateUpload(bool isPitchDeck) async {
    setState(() {
      if (isPitchDeck) _uploadingPitchDeck = true;
    });

    await Future.delayed(const Duration(seconds: 1));

    setState(() {
      final timestamp = DateTime.now().millisecondsSinceEpoch;
      if (isPitchDeck) {
        _pitchDeckUrl = 'https://supabase.founderhq.co/storage/v1/object/public/fundraise-documents/deck_$timestamp.pdf';
        _uploadingPitchDeck = false;
      } else {
        _financialsUrl = 'https://supabase.founderhq.co/storage/v1/object/public/fundraise-documents/financials_$timestamp.xlsx';
      }
    });

    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: AppTheme.gold,
          content: Text('File simulated and saved to Supabase Storage!', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
        ),
      );
    }
  }

  Future<void> _submitApplication() async {
    if (_companyNameController.text.trim().isEmpty || _descriptionController.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Company name and description are required')));
      return;
    }
    if (_pitchDeckUrl.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please upload a pitch deck PDF')));
      return;
    }
    if (_softCapController.text.isEmpty || _hardCapController.text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please enter soft and hard cap targets')));
      return;
    }

    setState(() => _isSubmitting = true);

    final team = _foundingTeam.where((t) => t['name']!.isNotEmpty && t['role']!.isNotEmpty).toList();

    final success = await ref.read(fundraiseActionProvider.notifier).submitApplication(
      companyName: _companyNameController.text,
      companyDescription: _descriptionController.text,
      sector: _selectedSector,
      websiteUrl: _websiteController.text.isNotEmpty ? _websiteController.text : null,
      foundingTeam: team.map((t) => Map<String, dynamic>.from(t)).toList(),
      pitchDeckUrl: _pitchDeckUrl,
      financialsUrl: _financialsUrl.isNotEmpty ? _financialsUrl : null,
      softCap: double.parse(_softCapController.text),
      hardCap: double.parse(_hardCapController.text),
      roundType: _selectedRoundType,
      equityOffered: _selectedRoundType == 'equity' ? double.tryParse(_equityOfferedController.text) : null,
      safeValuationCap: _selectedRoundType == 'safe' ? double.tryParse(_valuationCapController.text) : null,
      revenueSharePercentage: _selectedRoundType == 'revenue_share' ? double.tryParse(_revenueShareController.text) : null,
      requestedDuration: _requestedDurationMinutes.round(),
    );

    setState(() => _isSubmitting = false);

    if (success && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: AppTheme.gold,
          content: Text('Application submitted successfully!', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
        ),
      );
      Navigator.pop(context, true); // Pop and signal refresh
    } else if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Error: ${ref.read(fundraiseActionProvider).error ?? "Unknown error"}')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.darkBg,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back, color: AppTheme.textPrimary),
          onPressed: () => Navigator.pop(context),
        ),
        title: Text('New Application', style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Progress tracker
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: List.generate(5, (index) {
                final active = index == _currentStep;
                final done = index < _currentStep;
                return Container(
                  width: (MediaQuery.of(context).size.width - 80) / 5,
                  height: 4,
                  decoration: BoxDecoration(
                    color: active 
                        ? Colors.cyan 
                        : done 
                            ? Colors.green 
                            : AppTheme.darkBorder,
                    borderRadius: BorderRadius.circular(2),
                  ),
                );
              }),
            ),
            const SizedBox(height: 24),

            // Form container
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.circular(24),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: _buildStepContent(),
            ),
            const SizedBox(height: 24),

            // Navigation buttons
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                if (_currentStep > 0)
                  OutlinedButton(
                    onPressed: () => setState(() => _currentStep--),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: AppTheme.textSecondary,
                      side: BorderSide(color: AppTheme.darkBorder),
                      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                    ),
                    child: const Text('Back', style: TextStyle(fontWeight: FontWeight.bold)),
                  )
                else
                  const SizedBox.shrink(),

                ElevatedButton(
                  onPressed: _currentStep == 4 
                      ? (_isSubmitting ? null : _submitApplication)
                      : () {
                          // Simple step validations
                          if (_currentStep == 0 && (_companyNameController.text.isEmpty || _descriptionController.text.isEmpty)) {
                            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Name and description required')));
                            return;
                          }
                          if (_currentStep == 2 && _pitchDeckUrl.isEmpty) {
                            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please upload a pitch deck PDF')));
                            return;
                          }
                          if (_currentStep == 3 && (_softCapController.text.isEmpty || _hardCapController.text.isEmpty)) {
                            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Cap values required')));
                            return;
                          }
                          setState(() => _currentStep++);
                        },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.gold,
                    foregroundColor: AppTheme.onLime,
                    padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                  child: _isSubmitting 
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                      : Text(_currentStep == 4 ? 'Submit' : 'Continue', style: const TextStyle(fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStepContent() {
    switch (_currentStep) {
      case 0:
        return _buildCompanyDetailsStep();
      case 1:
        return _buildTeamStep();
      case 2:
        return _buildDocumentsStep();
      case 3:
        return _buildGoalsStep();
      case 4:
        return _buildReviewStep();
      default:
        return const SizedBox.shrink();
    }
  }

  Widget _buildCompanyDetailsStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Company Details', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 18)),
        const SizedBox(height: 16),
        TextField(
          controller: _companyNameController,
          style: TextStyle(color: AppTheme.textPrimary),
          decoration: InputDecoration(
            labelText: 'Company Name *',
            labelStyle: TextStyle(color: AppTheme.textSecondary),
            enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
            focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: Colors.cyan)),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _descriptionController,
          style: TextStyle(color: AppTheme.textPrimary),
          maxLines: 4,
          decoration: InputDecoration(
            labelText: 'Company Description *',
            labelStyle: TextStyle(color: AppTheme.textSecondary),
            enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
            focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: Colors.cyan)),
          ),
        ),
        const SizedBox(height: 16),
        DropdownButtonFormField<String>(
          value: _selectedSector,
          dropdownColor: AppTheme.darkCard,
          style: TextStyle(color: AppTheme.textPrimary),
          decoration: InputDecoration(
            labelText: 'Sector *',
            labelStyle: TextStyle(color: AppTheme.textSecondary),
            enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
          ),
          items: _sectors.map((s) => DropdownMenuItem(value: s, child: Text(s.toUpperCase()))).toList(),
          onChanged: (val) => setState(() => _selectedSector = val ?? 'saas'),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _websiteController,
          style: TextStyle(color: AppTheme.textPrimary),
          decoration: InputDecoration(
            labelText: 'Website URL',
            labelStyle: TextStyle(color: AppTheme.textSecondary),
            enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: AppTheme.darkBorder)),
            focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: Colors.cyan)),
          ),
        ),
      ],
    );
  }

  Widget _buildTeamStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Founding Team', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 18)),
            IconButton(
              icon: const Icon(Icons.add_circle_outline, color: Colors.cyan),
              onPressed: () {
                setState(() {
                  _foundingTeam.add({'name': '', 'role': '', 'linkedin_url': '', 'bio': ''});
                });
              },
            ),
          ],
        ),
        const SizedBox(height: 16),
        ListView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: _foundingTeam.length,
          itemBuilder: (context, idx) {
            return Container(
              margin: const EdgeInsets.only(bottom: 16),
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppTheme.darkSurface,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppTheme.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Founder #${idx + 1}', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 14)),
                      if (_foundingTeam.length > 1)
                        IconButton(
                          icon: const Icon(Icons.delete_outline, color: Colors.red),
                          onPressed: () => setState(() => _foundingTeam.removeAt(idx)),
                        ),
                    ],
                  ),
                  TextField(
                    style: TextStyle(color: AppTheme.textPrimary),
                    decoration: InputDecoration(labelText: 'Name *', labelStyle: TextStyle(color: AppTheme.textSecondary)),
                    onChanged: (val) => _foundingTeam[idx]['name'] = val,
                  ),
                  TextField(
                    style: TextStyle(color: AppTheme.textPrimary),
                    decoration: InputDecoration(labelText: 'Role * (e.g. CEO)', labelStyle: TextStyle(color: AppTheme.textSecondary)),
                    onChanged: (val) => _foundingTeam[idx]['role'] = val,
                  ),
                  TextField(
                    style: TextStyle(color: AppTheme.textPrimary),
                    decoration: InputDecoration(labelText: 'LinkedIn URL', labelStyle: TextStyle(color: AppTheme.textSecondary)),
                    onChanged: (val) => _foundingTeam[idx]['linkedin_url'] = val,
                  ),
                ],
              ),
            );
          },
        ),
      ],
    );
  }

  Widget _buildDocumentsStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Pitch & Financials', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 18)),
        const SizedBox(height: 24),
        
        // Pitch Deck
        Text('Pitch Deck PDF *', style: TextStyle(color: AppTheme.textSecondary, fontWeight: FontWeight.bold, fontSize: 12)),
        const SizedBox(height: 8),
        InkWell(
          onTap: () => _simulateUpload(true),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 16),
            decoration: BoxDecoration(
              color: AppTheme.darkSurface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppTheme.darkBorder, style: BorderStyle.solid),
            ),
            child: _uploadingPitchDeck 
                ? const Center(child: CircularProgressIndicator(color: Colors.cyan))
                : _pitchDeckUrl.isNotEmpty
                    ? Column(
                        children: [
                          const Icon(Icons.check_circle_outline, color: Colors.green, size: 36),
                          const SizedBox(height: 8),
                          Text('Pitch Deck Loaded Successfully!', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 13)),
                          const SizedBox(height: 4),
                          Text(_pitchDeckUrl.split('/').last, style: TextStyle(color: AppTheme.textSecondary, fontSize: 10), overflow: TextOverflow.ellipsis),
                        ],
                      )
                    : Column(
                        children: [
                          Icon(Icons.upload_file, color: AppTheme.textTertiary, size: 36),
                          SizedBox(height: 8),
                          Text('Simulate Pitch Deck Upload', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 12)),
                          SizedBox(height: 4),
                          Text('Simulates uploading directly to Supabase storage bucket', style: TextStyle(color: AppTheme.textSecondary, fontSize: 10)),
                        ],
                      ),
          ),
        ),
        const SizedBox(height: 24),

        // Financial Forecast
        Text('Financial Forecast Sheet (Optional)', style: TextStyle(color: AppTheme.textSecondary, fontWeight: FontWeight.bold, fontSize: 12)),
        const SizedBox(height: 8),
        InkWell(
          onTap: () => _simulateUpload(false),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 16),
            decoration: BoxDecoration(
              color: AppTheme.darkSurface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppTheme.darkBorder, style: BorderStyle.solid),
            ),
            child: _financialsUrl.isNotEmpty
                ? Column(
                    children: [
                      const Icon(Icons.check_circle_outline, color: Colors.green, size: 28),
                      const SizedBox(height: 6),
                      Text('Financials Sheet Loaded!', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 12)),
                    ],
                  )
                : Column(
                    children: [
                      Icon(Icons.table_view_outlined, color: AppTheme.textTertiary, size: 28),
                      SizedBox(height: 6),
                      Text('Simulate Financials Sheet Upload', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 11)),
                    ],
                  ),
          ),
        ),
      ],
    );
  }

  Widget _buildGoalsStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Funding Goals', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 18)),
        const SizedBox(height: 16),
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _softCapController,
                style: TextStyle(color: AppTheme.textPrimary),
                keyboardType: TextInputType.number,
                decoration: InputDecoration(labelText: 'Soft Cap Target (₹)', labelStyle: TextStyle(color: AppTheme.textSecondary)),
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: TextField(
                controller: _hardCapController,
                style: const TextStyle(color: Colors.white),
                keyboardType: TextInputType.number,
                decoration: InputDecoration(labelText: 'Hard Cap Target (₹)', labelStyle: TextStyle(color: AppTheme.textSecondary)),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        DropdownButtonFormField<String>(
          value: _selectedRoundType,
          dropdownColor: AppTheme.darkCard,
          style: TextStyle(color: AppTheme.textPrimary),
          decoration: InputDecoration(labelText: 'Round Type', labelStyle: TextStyle(color: AppTheme.textSecondary)),
          items: const [
            DropdownMenuItem(value: 'equity', child: Text('Equity Round')),
            DropdownMenuItem(value: 'safe', child: Text('SAFE Agreement')),
            DropdownMenuItem(value: 'revenue_share', child: Text('Revenue Share')),
          ],
          onChanged: (val) => setState(() => _selectedRoundType = val ?? 'equity'),
        ),
        const SizedBox(height: 16),
        
        // Round type specifics
        if (_selectedRoundType == 'equity')
          TextField(
            controller: _equityOfferedController,
            style: TextStyle(color: AppTheme.textPrimary),
            keyboardType: TextInputType.number,
            decoration: InputDecoration(labelText: 'Equity Offered (%)', labelStyle: TextStyle(color: AppTheme.textSecondary)),
          )
        else if (_selectedRoundType == 'safe')
          TextField(
            controller: _valuationCapController,
            style: TextStyle(color: AppTheme.textPrimary),
            keyboardType: TextInputType.number,
            decoration: InputDecoration(labelText: 'Valuation Cap (₹)', labelStyle: TextStyle(color: AppTheme.textSecondary)),
          )
        else if (_selectedRoundType == 'revenue_share')
          TextField(
            controller: _revenueShareController,
            style: TextStyle(color: AppTheme.textPrimary),
            keyboardType: TextInputType.number,
            decoration: InputDecoration(labelText: 'Revenue Share Percentage (%)', labelStyle: TextStyle(color: AppTheme.textSecondary)),
          ),
          
        const SizedBox(height: 24),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Pitch Duration', style: TextStyle(color: AppTheme.textSecondary, fontWeight: FontWeight.bold, fontSize: 12)),
            Text('${_requestedDurationMinutes.round()} Minutes', style: const TextStyle(color: Colors.cyan, fontWeight: FontWeight.bold, fontSize: 13)),
          ],
        ),
        Slider(
          value: _requestedDurationMinutes,
          min: 30,
          max: 1440,
          divisions: 47,
          activeColor: Colors.cyan,
          inactiveColor: AppTheme.darkBorder,
          onChanged: (val) => setState(() => _requestedDurationMinutes = val),
        ),
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: AppTheme.darkSurface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppTheme.darkBorder),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Estimated Slot Fee:', style: TextStyle(color: AppTheme.textSecondary, fontSize: 12, fontWeight: FontWeight.bold)),
              Text(
                '₹${_calculateSlotFee(_requestedDurationMinutes).toStringAsFixed(0)}',
                style: const TextStyle(color: Colors.green, fontSize: 15, fontWeight: FontWeight.bold),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildReviewStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Review Details', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 18)),
        const SizedBox(height: 16),
        _buildReviewRow('Venture Name', _companyNameController.text),
        _buildReviewRow('Sector', _selectedSector.toUpperCase()),
        _buildReviewRow('Round Type', _selectedRoundType.toUpperCase()),
        _buildReviewRow('Funding Target', '₹${double.tryParse(_hardCapController.text)?.toStringAsFixed(0) ?? "0"} Max'),
        _buildReviewRow('Pitch Duration', '${_requestedDurationMinutes.round()} mins'),
        _buildReviewRow('Slot Fee Due', '₹${_calculateSlotFee(_requestedDurationMinutes).toStringAsFixed(0)}'),
        const SizedBox(height: 16),
        Text(
          'By submitting, you authorize automated business verification checks (KYB) to run. If successful, your application is reviewed manually by the investment committee.',
          style: TextStyle(color: AppTheme.textSecondary, fontSize: 10, height: 1.4),
        ),
      ],
    );
  }

  Widget _buildReviewRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: TextStyle(color: AppTheme.textSecondary, fontSize: 12, fontWeight: FontWeight.bold)),
          Text(value, style: TextStyle(color: AppTheme.textPrimary, fontSize: 13, fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }
}

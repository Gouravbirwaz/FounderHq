import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

const Map<String, Color> roleAccentColors = {
  'founder': Color(0xFF3B82F6),  // Steel Cobalt
  'investor': Color(0xFF10B981), // Emerald
  'mentor': Color(0xFF6366F1),   // Indigo
  'vendor': Color(0xFFF59E0B),   // Amber
  'student': Color(0xFF94A3B8),  // Slate
};

String _buildCredentialSerial(Map<String, dynamic> user) {
  final created = user['created_at']?.toString() ?? '';
  final year = created.length >= 4 ? created.substring(2, 4) : '26';
  final rawId = (user['id'] ?? user['_id'] ?? 'FHQ1').toString().replaceAll('-', '').toUpperCase();
  final tail = rawId.length >= 4 ? rawId.substring(0, 4) : rawId.padRight(4, '0');
  return 'FHQ-$year-$tail';
}

class VisitingCardFront extends StatelessWidget {
  final Map<String, dynamic> user;
  final ImageProvider avatarImage;
  final String? companyName;

  const VisitingCardFront({
    super.key,
    required this.user,
    required this.avatarImage,
    this.companyName,
  });

  @override
  Widget build(BuildContext context) {
    final String name = (user['name'] ?? 'Founder').toString();
    final String role = (user['role'] ?? 'founder').toString().toLowerCase();
    final String company = (companyName != null && companyName!.trim().isNotEmpty)
        ? companyName!.trim()
        : (user['company']?.toString().trim().isNotEmpty == true ? user['company'].toString().trim() : 'FounderHQ Verified');
    final String serial = _buildCredentialSerial(user);
    final accentColor = roleAccentColors[role] ?? const Color(0xFF3B82F6);

    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: const Color(0xFF273043), width: 1.25),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFF0B0E14),
            Color(0xFF121826),
            Color(0xFF0A0D13),
          ],
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.35),
            blurRadius: 24,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: Stack(
          children: [
            // Subtle executive cobalt radial ambient highlight
            Positioned(
              right: -60,
              top: -60,
              child: Container(
                width: 220,
                height: 220,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      accentColor.withValues(alpha: 0.18),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),
            // Crisp top accent bar
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: Container(
                height: 3,
                color: accentColor,
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 24, 24, 22),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  // Top Row: Brand & Verified Role Badge
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 30,
                            height: 30,
                            decoration: BoxDecoration(
                              color: accentColor.withValues(alpha: 0.16),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: accentColor.withValues(alpha: 0.45)),
                            ),
                            child: Icon(Icons.shield_outlined, color: accentColor, size: 17),
                          ),
                          const SizedBox(width: 10),
                          Text(
                            'FounderHQ',
                            style: GoogleFonts.outfit(
                              color: const Color(0xFFF4F4F5),
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.2,
                            ),
                          ),
                        ],
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
                        decoration: BoxDecoration(
                          color: accentColor.withValues(alpha: 0.16),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: accentColor.withValues(alpha: 0.45)),
                        ),
                        child: Text(
                          role.toUpperCase(),
                          style: GoogleFonts.jetBrainsMono(
                            color: accentColor,
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 1.1,
                          ),
                        ),
                      ),
                    ],
                  ),

                  // Center Identity Row: Large Avatar + Name + Venture
                  Row(
                    children: [
                      Container(
                        width: 68,
                        height: 68,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(color: accentColor, width: 2),
                          image: DecorationImage(
                            image: avatarImage,
                            fit: BoxFit.cover,
                          ),
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: GoogleFonts.outfit(
                                color: const Color(0xFFF8FAFC),
                                fontSize: 22,
                                fontWeight: FontWeight.w700,
                                letterSpacing: -0.3,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              company,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: GoogleFonts.inter(
                                color: const Color(0xFF94A3B8),
                                fontSize: 13.5,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),

                  // Bottom Credential Row
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        serial,
                        style: GoogleFonts.jetBrainsMono(
                          color: const Color(0xFF64748B),
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          letterSpacing: 1.2,
                        ),
                      ),
                      Row(
                        children: [
                          Icon(Icons.touch_app_outlined, size: 13, color: const Color(0xFF64748B)),
                          const SizedBox(width: 5),
                          Text(
                            'FLIP FOR QR',
                            style: GoogleFonts.jetBrainsMono(
                              color: const Color(0xFF64748B),
                              fontSize: 9.5,
                              fontWeight: FontWeight.w600,
                              letterSpacing: 0.8,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class VisitingCardBack extends StatelessWidget {
  final Map<String, dynamic> user;
  final String? companyName;

  const VisitingCardBack({
    super.key,
    required this.user,
    this.companyName,
  });

  @override
  Widget build(BuildContext context) {
    final String name = (user['name'] ?? 'Founder').toString();
    final String email = (user['email'] ?? 'founder@founderhq.app').toString();
    final String phone = (user['phone_number']?.toString().trim().isNotEmpty == true)
        ? user['phone_number'].toString()
        : 'Not added';
    final String company = (companyName != null && companyName!.trim().isNotEmpty)
        ? companyName!.trim()
        : (user['company']?.toString().trim().isNotEmpty == true ? user['company'].toString().trim() : 'FounderHQ');
    final String role = (user['role'] ?? 'founder').toString().toLowerCase();
    final accentColor = roleAccentColors[role] ?? const Color(0xFF3B82F6);

    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: const Color(0xFF273043), width: 1.25),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFF0A0D13),
            Color(0xFF121826),
            Color(0xFF0B0E14),
          ],
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.35),
            blurRadius: 24,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: Stack(
          children: [
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: Container(height: 3, color: accentColor),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 24, 24, 22),
              child: Row(
                children: [
                  Expanded(
                    flex: 3,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'CONTACT',
                              style: GoogleFonts.jetBrainsMono(
                                color: accentColor,
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                letterSpacing: 1.4,
                              ),
                            ),
                            const SizedBox(height: 14),
                            _buildContactInfo(Icons.email_outlined, email),
                            const SizedBox(height: 10),
                            _buildContactInfo(Icons.phone_outlined, phone),
                            const SizedBox(height: 10),
                            _buildContactInfo(Icons.business_outlined, company),
                          ],
                        ),
                        Text(
                          'FOUNDERHQ CREDENTIAL',
                          style: GoogleFonts.jetBrainsMono(
                            color: const Color(0xFF64748B),
                            fontSize: 9.5,
                            fontWeight: FontWeight.w600,
                            letterSpacing: 1.2,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    width: 1,
                    color: const Color(0xFF273043),
                    margin: const EdgeInsets.symmetric(vertical: 6),
                  ),
                  const SizedBox(width: 18),
                  Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: _buildQRCode(name, role, company, email, phone, accentColor),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'VCARD QR',
                        style: GoogleFonts.jetBrainsMono(
                          color: const Color(0xFF64748B),
                          fontSize: 9,
                          fontWeight: FontWeight.w600,
                          letterSpacing: 1.1,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildQRCode(String name, String role, String company, String email, String phone, Color accentColor) {
    final String vCardString = 'BEGIN:VCARD\n'
        'VERSION:3.0\n'
        'FN:$name\n'
        'N:$name\n'
        'ORG:$company\n'
        'TITLE:${role.toUpperCase()}\n'
        'TEL;TYPE=CELL:$phone\n'
        'EMAIL:$email\n'
        'END:VCARD';

    final String qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${Uri.encodeComponent(vCardString)}';

    return Image.network(
      qrUrl,
      width: 88,
      height: 88,
      fit: BoxFit.contain,
      errorBuilder: (context, error, stackTrace) {
        return Icon(
          Icons.qr_code_2,
          size: 88,
          color: accentColor,
        );
      },
      loadingBuilder: (context, child, loadingProgress) {
        if (loadingProgress == null) return child;
        return SizedBox(
          width: 88,
          height: 88,
          child: Center(
            child: SizedBox(
              width: 22,
              height: 22,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                valueColor: AlwaysStoppedAnimation<Color>(accentColor),
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildContactInfo(IconData icon, String text) {
    return Row(
      children: [
        Icon(icon, size: 15, color: const Color(0xFF94A3B8)),
        const SizedBox(width: 9),
        Expanded(
          child: Text(
            text,
            style: GoogleFonts.inter(
              color: const Color(0xFFE2E8F0),
              fontSize: 12.5,
              fontWeight: FontWeight.w500,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }
}

import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

const Map<String, List<Color>> roleGradients = {
  'founder': [Color(0xFF6366F1), Color(0xFFA855F7), Color(0xFFEC4899)], // Indigo -> Purple -> Pink
  'investor': [Color(0xFF06B6D4), Color(0xFF0EA5E9), Color(0xFF3B82F6)], // Cyan -> Sky -> Blue
  'mentor': [Color(0xFF10B981), Color(0xFF059669), Color(0xFF047857)], // Emeralds
  'student': [Color(0xFF6B7280), Color(0xFF4B5563), Color(0xFF374151)], // Zinc/Greys
};

const Map<String, Color> roleAccentColors = {
  'founder': Color(0xFFEC4899),
  'investor': Color(0xFF0EA5E9),
  'mentor': Color(0xFF10B981),
  'student': Color(0xFF9CA3AF),
};

class VisitingCardFront extends StatelessWidget {
  final Map<String, dynamic> user;
  final ImageProvider avatarImage;

  const VisitingCardFront({Key? key, required this.user, required this.avatarImage}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final String name = user['name'] ?? 'Your Name';
    final String role = (user['role'] ?? 'founder').toString().toLowerCase();
    final String company = user['company'] ?? 'FounderHQ Member';
    final String serial = "FHQ-${user['created_at'] != null ? user['created_at'].toString().substring(2, 4) : '26'}-${(user['id'] ?? user['_id'] ?? 'user').toString().substring(0, 4).toUpperCase()}";

    final gradient = roleGradients[role] ?? roleGradients['founder']!;
    final accentColor = roleAccentColors[role] ?? roleAccentColors['founder']!;

    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withOpacity(0.12), width: 1.5),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFF0C0A1A),
            Color(0xFF15122B),
            Color(0xFF0B0918),
          ],
        ),
        boxShadow: [
          BoxShadow(
            color: accentColor.withOpacity(0.15),
            blurRadius: 20,
            spreadRadius: 2,
          )
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(20),
        child: Stack(
          children: [
            // Abstract futuristic background pattern (radial glow)
            Positioned(
              right: -50,
              top: -50,
              child: Container(
                width: 180,
                height: 180,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      accentColor.withOpacity(0.18),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),
            // Subtle watermark
            Positioned(
              left: 20,
              bottom: -10,
              child: Text(
                role.toUpperCase(),
                style: GoogleFonts.outfit(
                  fontSize: 54,
                  fontWeight: FontWeight.w900,
                  color: Colors.white.withOpacity(0.02),
                  letterSpacing: 2,
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(20.0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  // Top Row: Logo & Chip
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(6),
                            decoration: BoxDecoration(
                              color: Colors.white.withOpacity(0.08),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: Colors.white.withOpacity(0.1)),
                            ),
                            child: const Icon(
                              Icons.all_inclusive,
                              color: Colors.white,
                              size: 16,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            'FounderHQ',
                            style: GoogleFonts.outfit(
                              color: Colors.white,
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                              letterSpacing: 0.5,
                            ),
                          ),
                        ],
                      ),
                      // Smart Card Chip Representation
                      Container(
                        width: 32,
                        height: 24,
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(6),
                          gradient: const LinearGradient(
                            colors: [Color(0xFFE5A93B), Color(0xFFF2D184), Color(0xFFB8860B)],
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                          ),
                        ),
                        child: Stack(
                          children: [
                            Positioned(
                              left: 6,
                              top: 6,
                              child: Container(
                                width: 20,
                                height: 12,
                                decoration: BoxDecoration(
                                  border: Border.all(color: Colors.black26, width: 0.5),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),

                  // Middle Row: Avatar & Name
                  Row(
                    children: [
                      // Circular Profile Image with border
                      Container(
                        width: 56,
                        height: 56,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(color: accentColor, width: 2),
                          image: DecorationImage(
                            image: avatarImage,
                            fit: BoxFit.cover,
                          ),
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              name,
                              style: GoogleFonts.outfit(
                                color: Colors.white,
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            const SizedBox(height: 2),
                            Text(
                              company,
                              style: GoogleFonts.inter(
                                color: Colors.white.withOpacity(0.6),
                                fontSize: 12,
                                fontWeight: FontWeight.w400,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),

                  // Bottom Row: Serial No & Role Badge
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        serial,
                        style: GoogleFonts.spaceMono(
                          color: Colors.white.withOpacity(0.4),
                          fontSize: 10,
                          letterSpacing: 1.5,
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(colors: gradient),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Text(
                          role.toUpperCase(),
                          style: GoogleFonts.inter(
                            color: Colors.white,
                            fontSize: 9,
                            fontWeight: FontWeight.bold,
                            letterSpacing: 1.5,
                          ),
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
}

class VisitingCardBack extends StatelessWidget {
  final Map<String, dynamic> user;

  const VisitingCardBack({Key? key, required this.user}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final String name = user['name'] ?? 'Member';
    final String email = user['email'] ?? 'hello@founderhq.com';
    final String phone = user['phone_number'] ?? 'No phone provided';
    final String role = (user['role'] ?? 'founder').toString().toLowerCase();
    final accentColor = roleAccentColors[role] ?? roleAccentColors['founder']!;

    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withOpacity(0.12), width: 1.5),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFF0F0C24),
            Color(0xFF0B081A),
            Color(0xFF130F2D),
          ],
        ),
        boxShadow: [
          BoxShadow(
            color: accentColor.withOpacity(0.15),
            blurRadius: 20,
            spreadRadius: 2,
          )
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(20),
        child: Stack(
          children: [
            // Decorative shapes
            Positioned(
              left: -40,
              bottom: -40,
              child: Container(
                width: 120,
                height: 120,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: accentColor.withOpacity(0.08),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(20.0),
              child: Row(
                children: [
                  // Left Column: Contact details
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
                              'CONTACT DETAILS',
                              style: GoogleFonts.inter(
                                color: accentColor,
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                letterSpacing: 1.5,
                              ),
                            ),
                            const SizedBox(height: 12),
                            _buildContactInfo(Icons.email_outlined, email),
                            const SizedBox(height: 10),
                            _buildContactInfo(Icons.phone_outlined, phone),
                            const SizedBox(height: 10),
                            _buildContactInfo(Icons.location_on_outlined, 'Bengaluru, IN'),
                          ],
                        ),
                        Text(
                          'BUILD • FUND • SCALE',
                          style: GoogleFonts.outfit(
                            color: Colors.white.withOpacity(0.3),
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                            letterSpacing: 2,
                          ),
                        ),
                      ],
                    ),
                  ),

                  // Vertical divider
                  Container(
                    width: 1.5,
                    color: Colors.white.withOpacity(0.08),
                    margin: const EdgeInsets.symmetric(vertical: 10),
                  ),
                  const SizedBox(width: 16),

                  // Right Column: QR Code
                  Expanded(
                    flex: 2,
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: Colors.white.withOpacity(0.05),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: Colors.white.withOpacity(0.1)),
                          ),
                          child: _buildQRCode(name, role, email, phone, accentColor),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'SCAN CONTACT',
                          style: GoogleFonts.spaceMono(
                            color: Colors.white.withOpacity(0.4),
                            fontSize: 8,
                            letterSpacing: 1.2,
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

  Widget _buildQRCode(String name, String role, String email, String phone, Color accentColor) {
    final String vCardString = 'BEGIN:VCARD\n'
        'VERSION:3.0\n'
        'FN:$name\n'
        'N:$name\n'
        'ORG:FounderHQ\n'
        'TITLE:${role.toUpperCase()}\n'
        'TEL;TYPE=CELL:$phone\n'
        'EMAIL:$email\n'
        'END:VCARD';

    final String qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${Uri.encodeComponent(vCardString)}';

    return Image.network(
      qrUrl,
      width: 64,
      height: 64,
      fit: BoxFit.contain,
      errorBuilder: (context, error, stackTrace) {
        return Icon(
          Icons.qr_code_2,
          size: 64,
          color: accentColor,
        );
      },
      loadingBuilder: (context, child, loadingProgress) {
        if (loadingProgress == null) return child;
        return SizedBox(
          width: 64,
          height: 64,
          child: Center(
            child: SizedBox(
              width: 20,
              height: 20,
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
        Icon(icon, size: 14, color: Colors.white.withOpacity(0.5)),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: GoogleFonts.inter(
              color: Colors.white.withOpacity(0.85),
              fontSize: 11,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }
}

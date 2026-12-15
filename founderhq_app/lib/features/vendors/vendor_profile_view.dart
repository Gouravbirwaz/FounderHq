import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/providers/vendor_provider.dart';
import 'vendor_request_quotes_view.dart';
import 'vendor_theme.dart';

class VendorProfileView extends ConsumerWidget {
  final String vendorId;
  const VendorProfileView({super.key, required this.vendorId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final vendorAsync = ref.watch(vendorProfileDetailProvider(vendorId));

    return Scaffold(
      backgroundColor: VT.bg,
      appBar: AppBar(
        backgroundColor: VT.bg,
        elevation: 0,
        title: Text('VENDOR PROFILE', style: VT.mono(11, color: VT.goldBright)),
      ),
      body: vendorAsync.when(
        loading: () => Center(child: CircularProgressIndicator(color: VT.goldBright)),
        error: (e, _) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text('Could not load vendor profile: $e', style: const TextStyle(color: VT.danger)),
          ),
        ),
        data: (v) {
          final services = (v['services'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
          final portfolio = (v['portfolio'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
          final reviews = (v['reviews'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
          final cats = (v['categories'] as List? ?? []).map((e) => e.toString()).toList();
          final shortlisted = v['shortlisted'] == true;
          final revealed = v['contact_revealed'] == true;

          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 36),
            children: [
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (v['verified_badge'] == true)
                      const Padding(
                        padding: EdgeInsets.only(bottom: 8),
                        child: VBadge('Verified on FounderHQ', highlight: true),
                      ),
                    Text((v['business_name'] ?? '').toString(), style: VT.serif(24)),
                    const SizedBox(height: 6),
                    Text(
                      '${v['city'] ?? ''}, ${v['state'] ?? ''} · TEAM ${v['team_size'] ?? '—'} · ${v['years_in_business'] ?? 0} YRS · ${v['serves_remote'] == true ? 'REMOTE OK' : 'ON-SITE'}',
                      style: VT.mono(9.5, color: VT.dim),
                    ),
                    const SizedBox(height: 12),
                    Text((v['description'] ?? '').toString(), style: TextStyle(color: VT.text, fontSize: 13.5, height: 1.45)),
                    if (cats.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Wrap(spacing: 6, runSpacing: 6, children: cats.map((c) => VBadge(c)).toList()),
                    ],
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: VT.surface, borderRadius: VT.controlRadius, border: Border.all(color: revealed ? VT.gold : VT.border)),
                      child: revealed
                          ? Text(
                              'CONTACT UNLOCKED · ${v['contact_email'] ?? ''} · ${v['contact_phone'] ?? ''}',
                              style: VT.mono(10, color: VT.goldBright),
                            )
                          : Text(
                              'PHONE & EMAIL PROTECTED UNTIL YOU ACCEPT A QUOTE FROM THIS VENDOR',
                              style: VT.mono(9.5, color: VT.dim),
                            ),
                    ),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: VSecondaryButton(
                            label: shortlisted ? 'Remove Shortlist' : '+ Add to Shortlist',
                            highlight: shortlisted,
                            onPressed: () async {
                              final res = await ref.read(vendorActionProvider.notifier).toggleShortlist(
                                    vendorId,
                                    currentlyShortlisted: shortlisted,
                                  );
                              if (!context.mounted) return;
                              if (!res.ok) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(backgroundColor: VT.danger, content: Text(res.error ?? 'Failed')),
                                );
                              }
                            },
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: VPrimaryButton(
                            label: 'Request Quote',
                            onPressed: () => Navigator.push(
                              context,
                              MaterialPageRoute(builder: (_) => const VendorRequestQuotesView()),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Text('SERVICES & PRICING (${services.length})', style: VT.mono(10, color: VT.goldBright)),
              const SizedBox(height: 8),
              ...services.map((s) => Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(child: Text((s['title'] ?? '').toString(), style: VT.serif(16))),
                            Text(
                              '${VT.formatMoney(s['price_min'], (s['currency'] ?? 'INR').toString())} – ${VT.formatMoney(s['price_max'], (s['currency'] ?? 'INR').toString())}',
                              style: VT.mono(10.5, color: VT.goldBright, weight: FontWeight.w700),
                            ),
                          ],
                        ),
                        if ((s['description'] ?? '').toString().isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text(s['description'].toString(), style: TextStyle(color: VT.muted, fontSize: 12.5)),
                        ],
                        const SizedBox(height: 6),
                        Text(
                          'TYPICAL DELIVERY: ${s['delivery_days_min'] ?? '-'}–${s['delivery_days_max'] ?? '-'} DAYS / ${(s['unit'] ?? 'project').toString().toUpperCase()}',
                          style: VT.mono(9.5, color: VT.dim),
                        ),
                      ],
                    ),
                  )),
              const SizedBox(height: 12),
              Text('PORTFOLIO (${portfolio.length})', style: VT.mono(10, color: VT.goldBright)),
              const SizedBox(height: 8),
              if (portfolio.isEmpty)
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                  child: Text('No portfolio items listed.', style: TextStyle(color: VT.dim, fontSize: 12.5)),
                )
              else
                ...portfolio.map((p) => Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text((p['title'] ?? '').toString(), style: VT.serif(16)),
                          if ((p['client_name'] ?? '').toString().isNotEmpty)
                            Text('CLIENT: ${p['client_name']}', style: VT.mono(9.5, color: VT.dim)),
                          const SizedBox(height: 6),
                          Text((p['description'] ?? '').toString(), style: TextStyle(color: VT.muted, fontSize: 12.5)),
                          if ((p['link_url'] ?? '').toString().isNotEmpty) ...[
                            const SizedBox(height: 8),
                            VSecondaryButton(
                              label: 'Open Link',
                              compact: true,
                              onPressed: () {
                                final uri = Uri.tryParse(p['link_url'].toString());
                                if (uri != null) launchUrl(uri, mode: LaunchMode.externalApplication);
                              },
                            ),
                          ],
                        ],
                      ),
                    )),
              const SizedBox(height: 12),
              Text(
                'BUYER REVIEWS (${reviews.length} · ${(v['avg_rating'] as num?)?.toStringAsFixed(1) ?? '0.0'} ★)',
                style: VT.mono(10, color: VT.goldBright),
              ),
              const SizedBox(height: 8),
              if (reviews.isEmpty)
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                  child: Text('No verified buyer reviews yet.', style: TextStyle(color: VT.dim, fontSize: 12.5)),
                )
              else
                ...reviews.map((r) => Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(color: VT.card, borderRadius: VT.cardRadius, border: Border.all(color: VT.border)),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text((r['buyer_name'] ?? 'Verified Buyer').toString(), style: VT.mono(10, color: VT.text)),
                              Text('${r['rating']} / 5 ★', style: VT.mono(10, color: VT.goldBright)),
                            ],
                          ),
                          if ((r['review_text'] ?? '').toString().isNotEmpty) ...[
                            const SizedBox(height: 6),
                            Text(r['review_text'].toString(), style: TextStyle(color: VT.muted, fontSize: 12.5)),
                          ],
                        ],
                      ),
                    )),
            ],
          );
        },
      ),
    );
  }
}

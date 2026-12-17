import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';
import '../core/theme/app_theme.dart';

class RazorpayCheckoutResult {
  final String paymentId;
  final String? orderId;
  final String? subscriptionId;
  final String signature;

  const RazorpayCheckoutResult({
    required this.paymentId,
    this.orderId,
    this.subscriptionId,
    required this.signature,
  });
}

class RazorpayCheckoutSheet extends StatefulWidget {
  final String keyId;
  final int? amountInPaise;
  final String? orderId;
  final String? subscriptionId;
  final String title;
  final String description;
  final String? prefillName;
  final String? prefillEmail;

  const RazorpayCheckoutSheet({
    Key? key,
    required this.keyId,
    this.amountInPaise,
    this.orderId,
    this.subscriptionId,
    required this.title,
    required this.description,
    this.prefillName,
    this.prefillEmail,
  }) : super(key: key);

  static Future<RazorpayCheckoutResult?> open(
    BuildContext context, {
    required String keyId,
    int? amountInPaise,
    String? orderId,
    String? subscriptionId,
    required String title,
    required String description,
    String? prefillName,
    String? prefillEmail,
  }) {
    return showModalBottomSheet<RazorpayCheckoutResult>(
      context: context,
      isScrollControlled: true,
      isDismissible: false,
      enableDrag: false,
      backgroundColor: AppTheme.darkBg,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => RazorpayCheckoutSheet(
        keyId: keyId,
        amountInPaise: amountInPaise,
        orderId: orderId,
        subscriptionId: subscriptionId,
        title: title,
        description: description,
        prefillName: prefillName,
        prefillEmail: prefillEmail,
      ),
    );
  }

  @override
  State<RazorpayCheckoutSheet> createState() => _RazorpayCheckoutSheetState();
}

class _RazorpayCheckoutSheetState extends State<RazorpayCheckoutSheet> {
  late final WebViewController _controller;
  bool _isLoading = true;
  String? _errorMsg;
  bool _completed = false;

  @override
  void initState() {
    super.initState();
    _initWebView();
  }

  String _buildHtml() {
    final options = <String, dynamic>{
      'key': widget.keyId,
      'name': widget.title,
      'description': widget.description,
      'currency': 'INR',
      'theme': {'color': '#121216'},
      'prefill': {
        if ((widget.prefillName ?? '').isNotEmpty) 'name': widget.prefillName,
        if ((widget.prefillEmail ?? '').isNotEmpty) 'email': widget.prefillEmail,
      },
    };
    if (widget.amountInPaise != null && widget.amountInPaise! > 0) {
      options['amount'] = widget.amountInPaise;
    }
    if ((widget.orderId ?? '').isNotEmpty) {
      options['order_id'] = widget.orderId;
    }
    if ((widget.subscriptionId ?? '').isNotEmpty) {
      options['subscription_id'] = widget.subscriptionId;
    }

    final encodedOptions = jsonEncode(options);

    return '''
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    body {
      margin: 0;
      padding: 24px;
      background: #000000;
      color: #EAEAEA;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 80vh;
      text-align: center;
    }
    .spinner {
      width: 28px;
      height: 28px;
      border: 2px solid #1E1E24;
      border-top-color: #D5EC5C;
      border-radius: 50%;
      animation: spin 0.9s linear infinite;
      margin-bottom: 14px;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .sub { color: #8A8A94; font-size: 13px; margin-top: 6px; }
    .btn {
      margin-top: 18px;
      background: #D5EC5C;
      color: #0C0D0E;
      border: none;
      border-radius: 10px;
      padding: 12px 20px;
      font-weight: 700;
      font-size: 13px;
      display: none;
    }
  </style>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body>
  <div class="spinner" id="sp"></div>
  <div id="status">Connecting to Razorpay Secure Gateway...</div>
  <div class="sub">Complete payment via UPI, Card, or NetBanking inside this window.</div>
  <button class="btn" id="retryBtn" onclick="openCheckout()">OPEN RAZORPAY</button>
  <script>
    var baseOptions = $encodedOptions;
    function sendBridge(payload) {
      try {
        RazorpayBridge.postMessage(JSON.stringify(payload));
      } catch (e) {}
    }
    function openCheckout() {
      if (typeof Razorpay === 'undefined') {
        document.getElementById('sp').style.display = 'none';
        document.getElementById('status').innerText = 'Unable to load Razorpay Checkout SDK.';
        sendBridge({ status: 'failed', reason: 'Razorpay JS failed to load. Check internet connectivity.' });
        return;
      }
      var opts = Object.assign({}, baseOptions, {
        handler: function (response) {
          sendBridge({
            status: 'success',
            payment_id: response.razorpay_payment_id || '',
            order_id: response.razorpay_order_id || '',
            subscription_id: response.razorpay_subscription_id || '',
            signature: response.razorpay_signature || ''
          });
        },
        modal: {
          ondismiss: function () {
            sendBridge({ status: 'dismissed' });
          }
        }
      });
      var rzp = new Razorpay(opts);
      rzp.on('payment.failed', function (resp) {
        var msg = (resp && resp.error && resp.error.description) ? resp.error.description : 'Payment failed';
        sendBridge({ status: 'failed', reason: msg });
      });
      document.getElementById('retryBtn').style.display = 'inline-block';
      rzp.open();
    }
    window.addEventListener('load', function() {
      setTimeout(openCheckout, 250);
    });
  </script>
</body>
</html>
''';
  }

  static const List<String> _externalPaymentSchemes = [
    'upi',
    'tez',
    'gpay',
    'phonepe',
    'paytmmp',
    'paytm',
    'bhim',
    'credpay',
    'amazonpay',
    'whatsapp',
    'intent',
  ];

  Future<bool> _handleExternalUpiUrl(String rawUrl) async {
    final uri = Uri.tryParse(rawUrl);
    if (uri == null) return false;
    final scheme = uri.scheme.toLowerCase();
    if (!_externalPaymentSchemes.contains(scheme)) return false;

    if (scheme == 'intent') {
      // Convert Android intent://pay?...#Intent;scheme=upi;... to upi://pay?... when possible
      final hashIdx = rawUrl.indexOf('#Intent');
      final basePart = hashIdx > 0 ? rawUrl.substring(0, hashIdx) : rawUrl;
      final converted = basePart.replaceFirst(RegExp(r'^intent://', caseSensitive: false), 'upi://');
      final convertedUri = Uri.tryParse(converted);
      if (convertedUri != null && await launchUrl(convertedUri, mode: LaunchMode.externalApplication)) {
        return true;
      }
      final originalLaunched = await launchUrl(uri, mode: LaunchMode.externalApplication);
      return originalLaunched;
    }

    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }

  void _initWebView() {
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(AppTheme.darkBg)
      ..addJavaScriptChannel(
        'RazorpayBridge',
        onMessageReceived: (JavaScriptMessage msg) {
          if (_completed || !mounted) return;
          try {
            final data = jsonDecode(msg.message) as Map<String, dynamic>;
            final status = data['status']?.toString();
            if (status == 'success') {
              _completed = true;
              Navigator.of(context).pop(
                RazorpayCheckoutResult(
                  paymentId: (data['payment_id'] ?? '').toString(),
                  orderId: (data['order_id'] ?? '').toString().isEmpty
                      ? widget.orderId
                      : data['order_id'].toString(),
                  subscriptionId: (data['subscription_id'] ?? '').toString().isEmpty
                      ? widget.subscriptionId
                      : data['subscription_id'].toString(),
                  signature: (data['signature'] ?? '').toString(),
                ),
              );
            } else if (status == 'dismissed') {
              _completed = true;
              Navigator.of(context).pop(null);
            } else if (status == 'failed') {
              setState(() {
                _isLoading = false;
                _errorMsg = (data['reason'] ?? 'Payment failed').toString();
              });
            }
          } catch (_) {}
        },
      )
      ..setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (NavigationRequest req) async {
            final url = req.url;
            final lower = url.toLowerCase();
            if (!lower.startsWith('http://') &&
                !lower.startsWith('https://') &&
                !lower.startsWith('about:') &&
                !lower.startsWith('data:') &&
                !lower.startsWith('blob:')) {
              await _handleExternalUpiUrl(url);
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
          onPageFinished: (_) {
            if (mounted) setState(() => _isLoading = false);
          },
          onWebResourceError: (err) {
            if (mounted) {
              setState(() {
                _isLoading = false;
                _errorMsg = err.description;
              });
            }
          },
        ),
      )
      ..loadHtmlString(_buildHtml(), baseUrl: 'https://checkout.razorpay.com');
  }

  @override
  Widget build(BuildContext context) {
    final height = MediaQuery.of(context).size.height * 0.86;
    return SizedBox(
      height: height,
      child: SafeArea(
        top: false,
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.fromLTRB(18, 14, 12, 12),
              decoration: BoxDecoration(
                color: AppTheme.darkCard,
                borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
                border: Border(bottom: BorderSide(color: AppTheme.darkBorder)),
              ),
              child: Row(
                children: [
                  Icon(Icons.verified_user_outlined, color: AppTheme.gold, size: 18),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'RAZORPAY SECURE CHECKOUT',
                          style: GoogleFonts.jetBrainsMono(
                            color: AppTheme.gold,
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                            letterSpacing: 1.2,
                          ),
                        ),
                        Text(
                          widget.description,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: AppTheme.textSecondary, fontSize: 11),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: Icon(Icons.close, color: AppTheme.textSecondary, size: 20),
                    onPressed: () => Navigator.of(context).pop(null),
                  ),
                ],
              ),
            ),
            if (_errorMsg != null)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                color: AppTheme.roseRed.withOpacity(0.14),
                child: Text(
                  _errorMsg!,
                  style: const TextStyle(color: AppTheme.roseRed, fontSize: 12),
                ),
              ),
            Expanded(
              child: Stack(
                children: [
                  WebViewWidget(controller: _controller),
                  if (_isLoading)
                    Center(
                      child: CircularProgressIndicator(color: AppTheme.gold, strokeWidth: 2),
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

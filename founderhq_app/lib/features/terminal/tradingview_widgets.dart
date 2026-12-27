import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';

const Color tvUpColor = Color(0xFF089981);
const Color tvDownColor = Color(0xFFF23645);
const Color tvSmaColor = Color(0xFF3B82F6);
const Color tvEmaColor = Color(0xFFF59E0B);

String fmtMoney(num? value, {String prefix = r'$', int decimals = 2}) {
  if (value == null) return '—';
  final v = value.toDouble();
  final abs = v.abs();
  final sign = v < 0 ? '-' : '';
  if (abs >= 1e12) return '$sign$prefix${(abs / 1e12).toStringAsFixed(2)}T';
  if (abs >= 1e9) return '$sign$prefix${(abs / 1e9).toStringAsFixed(2)}B';
  if (abs >= 1e6) return '$sign$prefix${(abs / 1e6).toStringAsFixed(2)}M';
  if (abs >= 1e3 && prefix.isEmpty) return '$sign${(abs / 1e3).toStringAsFixed(1)}K';
  return '$sign$prefix${abs.toStringAsFixed(decimals)}';
}

String fmtSpot(double price, String? category) {
  if (category == 'forex' || price < 5) return price.toStringAsFixed(4);
  return price.toStringAsFixed(2);
}

class TradingViewCandleChart extends StatefulWidget {
  final List<Map<String, dynamic>> candles;
  final String chartStyle; // candles, area, line
  final bool showVolume;
  final bool showSma;
  final bool showEma;
  final bool showLevels;
  final Map<String, dynamic>? pivotLevels;
  final double livePrice;
  final String? category;
  final String dataSource;

  const TradingViewCandleChart({
    super.key,
    required this.candles,
    required this.chartStyle,
    required this.showVolume,
    required this.showSma,
    required this.showEma,
    required this.showLevels,
    required this.livePrice,
    this.pivotLevels,
    this.category,
    this.dataSource = 'synthesized_anchored',
  });

  @override
  State<TradingViewCandleChart> createState() => _TradingViewCandleChartState();
}

class _TradingViewCandleChartState extends State<TradingViewCandleChart> {
  int? _hoverIdx;

  @override
  Widget build(BuildContext context) {
    final bars = widget.candles;
    if (bars.isEmpty) {
      return SizedBox(
        height: 260,
        child: Center(
          child: Text(
            'Awaiting OHLCV series…',
            style: GoogleFonts.jetBrainsMono(color: AppTheme.textTertiary, fontSize: 12),
          ),
        ),
      );
    }

    final activeIdx = (_hoverIdx != null && _hoverIdx! >= 0 && _hoverIdx! < bars.length)
        ? _hoverIdx!
        : bars.length - 1;
    final activeBar = bars[activeIdx];
    final open = (activeBar['open'] as num? ?? 0).toDouble();
    final high = (activeBar['high'] as num? ?? 0).toDouble();
    final low = (activeBar['low'] as num? ?? 0).toDouble();
    final close = (activeBar['close'] as num? ?? 0).toDouble();
    final chgPct = open > 0 ? ((close - open) / open) * 100 : 0.0;
    final isUp = close >= open;
    final col = isUp ? tvUpColor : tvDownColor;
    final isLiveSource = widget.dataSource == 'finnhub';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Floating OHLC HUD + Source Badge
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          child: Wrap(
            spacing: 10,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text('O ${fmtSpot(open, widget.category)}',
                  style: GoogleFonts.jetBrainsMono(fontSize: 10, color: col, fontWeight: FontWeight.w600)),
              Text('H ${fmtSpot(high, widget.category)}',
                  style: GoogleFonts.jetBrainsMono(fontSize: 10, color: col, fontWeight: FontWeight.w600)),
              Text('L ${fmtSpot(low, widget.category)}',
                  style: GoogleFonts.jetBrainsMono(fontSize: 10, color: col, fontWeight: FontWeight.w600)),
              Text('C ${fmtSpot(close, widget.category)} (${isUp ? '+' : ''}${chgPct.toStringAsFixed(2)}%)',
                  style: GoogleFonts.jetBrainsMono(fontSize: 10, color: col, fontWeight: FontWeight.w700)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: (isLiveSource ? tvUpColor : AppTheme.warnAmber).withOpacity(0.16),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(
                    color: (isLiveSource ? tvUpColor : AppTheme.warnAmber).withOpacity(0.45),
                  ),
                ),
                child: Text(
                  isLiveSource ? 'LIVE CANDLES' : 'ANCHORED DATA',
                  style: GoogleFonts.jetBrainsMono(
                    fontSize: 8.5,
                    fontWeight: FontWeight.w700,
                    color: isLiveSource ? tvUpColor : AppTheme.warnAmber,
                  ),
                ),
              ),
            ],
          ),
        ),
        SizedBox(
          height: 256,
          child: LayoutBuilder(
            builder: (context, constraints) {
              return GestureDetector(
                onHorizontalDragStart: (d) => _updateHover(d.localPosition.dx, constraints.maxWidth, bars.length),
                onHorizontalDragUpdate: (d) => _updateHover(d.localPosition.dx, constraints.maxWidth, bars.length),
                onTapDown: (d) => _updateHover(d.localPosition.dx, constraints.maxWidth, bars.length),
                onHorizontalDragEnd: (_) => setState(() => _hoverIdx = null),
                onTapUp: (_) => setState(() => _hoverIdx = null),
                child: CustomPaint(
                  size: Size(constraints.maxWidth, 256),
                  painter: _TradingViewPainter(
                    bars: bars,
                    chartStyle: widget.chartStyle,
                    showVolume: widget.showVolume,
                    showSma: widget.showSma,
                    showEma: widget.showEma,
                    showLevels: widget.showLevels,
                    pivotLevels: widget.pivotLevels,
                    hoverIdx: _hoverIdx,
                    livePrice: widget.livePrice,
                    gridColor: AppTheme.darkBorder,
                    textColor: AppTheme.textTertiary,
                    bgColor: AppTheme.darkCard,
                    crosshairColor: AppTheme.textSecondary,
                    category: widget.category,
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  void _updateHover(double dx, double width, int len) {
    final plotW = math.max(100.0, width - 62.0);
    final idx = ((dx / plotW) * len).floor().clamp(0, len - 1);
    if (idx != _hoverIdx) setState(() => _hoverIdx = idx);
  }
}

class _TradingViewPainter extends CustomPainter {
  final List<Map<String, dynamic>> bars;
  final String chartStyle;
  final bool showVolume;
  final bool showSma;
  final bool showEma;
  final bool showLevels;
  final Map<String, dynamic>? pivotLevels;
  final int? hoverIdx;
  final double livePrice;
  final Color gridColor;
  final Color textColor;
  final Color bgColor;
  final Color crosshairColor;
  final String? category;

  _TradingViewPainter({
    required this.bars,
    required this.chartStyle,
    required this.showVolume,
    required this.showSma,
    required this.showEma,
    required this.showLevels,
    required this.pivotLevels,
    required this.hoverIdx,
    required this.livePrice,
    required this.gridColor,
    required this.textColor,
    required this.bgColor,
    required this.crosshairColor,
    this.category,
  });

  List<double?> _sma(List<double> vals, int period) {
    final out = <double?>[];
    for (var i = 0; i < vals.length; i++) {
      if (i < period - 1) {
        out.add(null);
        continue;
      }
      var sum = 0.0;
      for (var j = i - period + 1; j <= i; j++) {
        sum += vals[j];
      }
      out.add(sum / period);
    }
    return out;
  }

  List<double?> _ema(List<double> vals, int period) {
    final out = <double?>[];
    final k = 2.0 / (period + 1);
    double? ema;
    for (var i = 0; i < vals.length; i++) {
      if (i < period - 1) {
        out.add(null);
        continue;
      }
      if (ema == null) {
        var sum = 0.0;
        for (var j = i - period + 1; j <= i; j++) {
          sum += vals[j];
        }
        ema = sum / period;
      } else {
        ema = vals[i] * k + ema * (1 - k);
      }
      out.add(ema);
    }
    return out;
  }

  @override
  void paint(Canvas canvas, Size size) {
    const padRight = 62.0;
    const padTop = 10.0;
    const axisBottom = 22.0;
    final plotW = math.max(80.0, size.width - padRight);
    final volH = showVolume ? 40.0 : 0.0;
    final plotH = math.max(60.0, size.height - padTop - axisBottom - (showVolume ? 10.0 : 0.0));

    final closes = bars.map((b) => (b['close'] as num? ?? 0).toDouble()).toList();
    final highs = bars.map((b) => (b['high'] as num? ?? 0).toDouble()).toList();
    final lows = bars.map((b) => (b['low'] as num? ?? 0).toDouble()).toList();
    final vols = bars.map((b) => (b['volume'] as num? ?? 0).toDouble()).toList();

    final sma = showSma ? _sma(closes, math.min(20, math.max(5, closes.length ~/ 4))) : const <double?>[];
    final ema = showEma ? _ema(closes, math.min(40, math.max(8, closes.length ~/ 2))) : const <double?>[];

    var minP = lows.reduce(math.min);
    var maxP = highs.reduce(math.max);
    if (showLevels && pivotLevels != null) {
      final r1 = (pivotLevels!['r1'] as num?)?.toDouble();
      final s1 = (pivotLevels!['s1'] as num?)?.toDouble();
      if (r1 != null) maxP = math.max(maxP, r1);
      if (s1 != null) minP = math.min(minP, s1);
    }
    final pad = (maxP - minP) * 0.08;
    minP = math.max(0.0, minP - pad);
    maxP = maxP + pad;
    final rangeP = math.max(0.0001, maxP - minP);
    final maxV = math.max(1.0, vols.reduce(math.max));

    double valToY(double v) => padTop + (1.0 - (v - minP) / rangeP) * (plotH - volH * 0.45);
    final slotW = plotW / math.max(1, bars.length);
    double idxToX(int i) => (i + 0.5) * slotW;
    final candleW = (slotW * 0.65).clamp(2.2, 10.0);

    final gridPaint = Paint()
      ..color = gridColor.withOpacity(0.55)
      ..strokeWidth = 0.8;

    // Horizontal grid + right axis prices
    for (final f in const [0.12, 0.35, 0.58, 0.81]) {
      final y = padTop + (1.0 - f) * (plotH - volH * 0.45);
      final p = minP + f * rangeP;
      canvas.drawLine(Offset(0, y), Offset(plotW, y), gridPaint);
      _drawText(canvas, fmtSpot(p, category), Offset(plotW + 5, y - 6), textColor, 9);
    }

    // Axes lines
    canvas.drawLine(Offset(plotW, 0), Offset(plotW, size.height - axisBottom), gridPaint);
    canvas.drawLine(Offset(0, size.height - axisBottom), Offset(size.width, size.height - axisBottom), gridPaint);

    // Date ticks
    final step = math.max(1, bars.length ~/ 4);
    for (var i = 0; i < bars.length; i += step) {
      final raw = (bars[i]['date'] ?? '').toString();
      final label = raw.length >= 10 ? raw.substring(5, 10) : raw;
      _drawText(canvas, label, Offset((idxToX(i) - 16).clamp(0, plotW - 36), size.height - 16), textColor, 9);
    }

    // Optional AI pivot lines
    if (showLevels && pivotLevels != null) {
      for (final entry in [('R1', pivotLevels!['r1'], tvDownColor), ('P', pivotLevels!['pivot'], AppTheme.warnAmber), ('S1', pivotLevels!['s1'], tvUpColor)]) {
        final v = (entry.$2 as num?)?.toDouble();
        if (v == null) continue;
        final y = valToY(v);
        _drawDashedLine(canvas, Offset(0, y), Offset(plotW, y), entry.$3.withOpacity(0.7), 1.0);
        _drawText(canvas, '${entry.$1} ${fmtSpot(v, category)}', Offset(6, y - 12), entry.$3, 8.5, bold: true);
      }
    }

    // Volume histogram
    if (showVolume) {
      final volBaseY = size.height - axisBottom - 2;
      for (var i = 0; i < bars.length; i++) {
        final o = (bars[i]['open'] as num? ?? 0).toDouble();
        final c = closes[i];
        final h = math.max(2.0, (vols[i] / maxV) * volH);
        final paint = Paint()..color = (c >= o ? tvUpColor : tvDownColor).withOpacity(0.28);
        canvas.drawRect(Rect.fromLTWH(idxToX(i) - candleW / 2, volBaseY - h, candleW, h), paint);
      }
    }

    // Price series
    final lastUp = bars.isNotEmpty && closes.last >= (bars.last['open'] as num? ?? closes.last).toDouble();
    final mainCol = lastUp ? tvUpColor : tvDownColor;

    if (chartStyle == 'area' || chartStyle == 'line') {
      final path = Path();
      for (var i = 0; i < bars.length; i++) {
        final x = idxToX(i);
        final y = valToY(closes[i]);
        if (i == 0) {
          path.moveTo(x, y);
        } else {
          path.lineTo(x, y);
        }
      }
      if (chartStyle == 'area') {
        final fillPath = Path.from(path)
          ..lineTo(idxToX(bars.length - 1), size.height - axisBottom)
          ..lineTo(idxToX(0), size.height - axisBottom)
          ..close();
        final grad = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [mainCol.withOpacity(0.28), mainCol.withOpacity(0.01)],
        ).createShader(Rect.fromLTWH(0, padTop, plotW, size.height - axisBottom));
        canvas.drawPath(fillPath, Paint()..shader = grad);
      }
      canvas.drawPath(path, Paint()..color = mainCol..style = PaintingStyle.stroke..strokeWidth = 2.0);
    } else {
      for (var i = 0; i < bars.length; i++) {
        final o = (bars[i]['open'] as num? ?? 0).toDouble();
        final h = highs[i];
        final l = lows[i];
        final c = closes[i];
        final col = c >= o ? tvUpColor : tvDownColor;
        final cx = idxToX(i);
        final wickPaint = Paint()..color = col..strokeWidth = 1.1;
        canvas.drawLine(Offset(cx, valToY(h)), Offset(cx, valToY(l)), wickPaint);
        final top = math.min(valToY(o), valToY(c));
        final bodyH = math.max(1.5, (valToY(o) - valToY(c)).abs());
        canvas.drawRect(Rect.fromLTWH(cx - candleW / 2, top, candleW, bodyH), Paint()..color = col);
      }
    }

    // SMA & EMA overlays
    void drawCurve(List<double?> series, Color color) {
      final path = Path();
      var started = false;
      for (var i = 0; i < series.length; i++) {
        final v = series[i];
        if (v == null) continue;
        final pt = Offset(idxToX(i), valToY(v));
        if (!started) {
          path.moveTo(pt.dx, pt.dy);
          started = true;
        } else {
          path.lineTo(pt.dx, pt.dy);
        }
      }
      if (started) {
        canvas.drawPath(path, Paint()..color = color..style = PaintingStyle.stroke..strokeWidth = 1.35);
      }
    }

    if (showSma) drawCurve(sma, tvSmaColor);
    if (showEma) drawCurve(ema, tvEmaColor);

    // Live spot dashed line & right price pill
    final liveY = valToY(livePrice > 0 ? livePrice : closes.last).clamp(padTop, size.height - axisBottom - 10);
    _drawDashedLine(canvas, Offset(0, liveY), Offset(plotW, liveY), mainCol.withOpacity(0.75), 1.0);
    final pillRect = RRect.fromRectAndRadius(Rect.fromLTWH(plotW + 2, liveY - 9, padRight - 4, 18), const Radius.circular(3));
    canvas.drawRRect(pillRect, Paint()..color = mainCol);
    _drawText(canvas, fmtSpot(livePrice > 0 ? livePrice : closes.last, category), Offset(plotW + 6, liveY - 5.5), Colors.white, 9, bold: true);

    // Crosshair on hover
    if (hoverIdx != null && hoverIdx! >= 0 && hoverIdx! < bars.length) {
      final cx = idxToX(hoverIdx!);
      final cy = valToY(closes[hoverIdx!]);
      _drawDashedLine(canvas, Offset(cx, 0), Offset(cx, size.height - axisBottom), crosshairColor.withOpacity(0.7), 1.0);
      _drawDashedLine(canvas, Offset(0, cy), Offset(plotW, cy), crosshairColor.withOpacity(0.7), 1.0);
      canvas.drawCircle(Offset(cx, cy), 3.5, Paint()..color = AppTheme.limeVolt);
    }
  }

  void _drawDashedLine(Canvas canvas, Offset p1, Offset p2, Color color, double width) {
    final paint = Paint()..color = color..strokeWidth = width;
    final dx = p2.dx - p1.dx;
    final dy = p2.dy - p1.dy;
    final dist = math.sqrt(dx * dx + dy * dy);
    if (dist <= 0) return;
    const dash = 4.0;
    const gap = 3.0;
    var pos = 0.0;
    while (pos < dist) {
      final end = math.min(dist, pos + dash);
      canvas.drawLine(
        Offset(p1.dx + dx * (pos / dist), p1.dy + dy * (pos / dist)),
        Offset(p1.dx + dx * (end / dist), p1.dy + dy * (end / dist)),
        paint,
      );
      pos += dash + gap;
    }
  }

  void _drawText(Canvas canvas, String text, Offset offset, Color color, double size, {bool bold = false}) {
    final tp = TextPainter(
      text: TextSpan(
        text: text,
        style: TextStyle(color: color, fontSize: size, fontWeight: bold ? FontWeight.w700 : FontWeight.w500, fontFamily: 'monospace'),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, offset);
  }

  @override
  bool shouldRepaint(covariant _TradingViewPainter oldDelegate) => true;
}

class AiSpeedometerGauge extends StatelessWidget {
  final String title;
  final int buy;
  final int neutral;
  final int sell;
  final bool large;

  const AiSpeedometerGauge({
    super.key,
    required this.title,
    required this.buy,
    required this.neutral,
    required this.sell,
    this.large = false,
  });

  @override
  Widget build(BuildContext context) {
    final total = math.max(1, buy + neutral + sell);
    final score = (buy - sell) / total;
    final String label;
    final Color col;
    if (score >= 0.42) {
      label = 'Strong buy';
      col = tvUpColor;
    } else if (score >= 0.14) {
      label = 'Buy';
      col = const Color(0xFF22C55E);
    } else if (score <= -0.42) {
      label = 'Strong sell';
      col = tvDownColor;
    } else if (score <= -0.14) {
      label = 'Sell';
      col = const Color(0xFFF97316);
    } else {
      label = 'Neutral';
      col = const Color(0xFF94A3B8);
    }

    return Container(
      padding: EdgeInsets.symmetric(vertical: large ? 14 : 10, horizontal: 10),
      decoration: BoxDecoration(
        color: AppTheme.darkSurface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppTheme.darkBorder),
      ),
      child: Column(
        children: [
          Text(
            title,
            style: GoogleFonts.inter(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppTheme.textSecondary),
          ),
          const SizedBox(height: 6),
          SizedBox(
            width: large ? 170 : 120,
            height: large ? 96 : 68,
            child: CustomPaint(
              painter: _GaugePainter(score: score, needleColor: AppTheme.textPrimary),
            ),
          ),
          Text(
            label,
            style: GoogleFonts.outfit(fontSize: large ? 16 : 12, fontWeight: FontWeight.w800, color: col),
          ),
          const SizedBox(height: 6),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              _cnt('Sell', sell, tvDownColor),
              _cnt('Neutral', neutral, AppTheme.textSecondary),
              _cnt('Buy', buy, tvUpColor),
            ],
          ),
        ],
      ),
    );
  }

  Widget _cnt(String l, int v, Color c) => Column(
        children: [
          Text(l, style: TextStyle(fontSize: 9, color: AppTheme.textTertiary)),
          Text('$v', style: GoogleFonts.jetBrainsMono(fontSize: 11, fontWeight: FontWeight.w700, color: c)),
        ],
      );
}

class _GaugePainter extends CustomPainter {
  final double score;
  final Color needleColor;

  _GaugePainter({required this.score, required this.needleColor});

  @override
  void paint(Canvas canvas, Size size) {
    final cx = size.width / 2;
    final cy = size.height - 6;
    final r = math.min(size.width / 2 - 8, size.height - 14);
    const colors = [tvDownColor, Color(0xFFF97316), Color(0xFF64748B), Color(0xFF22C55E), tvUpColor];
    final rect = Rect.fromCircle(center: Offset(cx, cy), radius: r);
    const segAngle = math.pi / 5;
    for (var i = 0; i < 5; i++) {
      canvas.drawArc(
        rect,
        math.pi + i * segAngle + 0.04,
        segAngle - 0.08,
        false,
        Paint()
          ..color = colors[i]
          ..style = PaintingStyle.stroke
          ..strokeWidth = 9
          ..strokeCap = StrokeCap.butt,
      );
    }
    final angle = -math.pi / 2 + score * (math.pi * 0.44);
    final nx = cx + math.sin(angle) * (r - 12);
    final ny = cy - math.cos(angle) * (r - 12);
    canvas.drawLine(
      Offset(cx, cy),
      Offset(nx, ny),
      Paint()..color = needleColor..strokeWidth = 2.6..strokeCap = StrokeCap.round,
    );
    canvas.drawCircle(Offset(cx, cy), 4.5, Paint()..color = needleColor);
  }

  @override
  bool shouldRepaint(covariant _GaugePainter oldDelegate) => oldDelegate.score != score;
}

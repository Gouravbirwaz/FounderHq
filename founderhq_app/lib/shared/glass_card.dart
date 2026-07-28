import 'package:flutter/material.dart';

class GlassCard extends StatelessWidget {
  final Widget child;
  final double padding;
  final Color? backgroundColor;

  const GlassCard({
    Key? key,
    required this.child,
    this.padding = 32.0,
    this.backgroundColor,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final cardBg = backgroundColor ?? theme.cardTheme.color ?? theme.colorScheme.surface;
    final borderCol = theme.dividerColor;

    return Container(
      padding: EdgeInsets.all(padding),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(24.0),
        border: Border.all(
          color: borderCol,
          width: 1.0,
        ),
      ),
      child: child,
    );
  }
}

class GlowingBackground extends StatefulWidget {
  final Widget child;

  const GlowingBackground({Key? key, required this.child}) : super(key: key);

  @override
  State<GlowingBackground> createState() => _GlowingBackgroundState();
}

class _GlowingBackgroundState extends State<GlowingBackground> {
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      decoration: BoxDecoration(
        color: theme.scaffoldBackgroundColor,
      ),
      child: SafeArea(child: widget.child),
    );
  }
}

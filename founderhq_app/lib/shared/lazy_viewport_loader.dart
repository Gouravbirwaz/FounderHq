import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';

/// Defers building [builder] (and any Riverpod provider watches inside it)
/// until this widget scrolls near or into the visible viewport.
class LazyViewportLoader extends StatefulWidget {
  final WidgetBuilder builder;
  final double placeholderHeight;
  final double preloadMargin;

  const LazyViewportLoader({
    Key? key,
    required this.builder,
    this.placeholderHeight = 140,
    this.preloadMargin = 160,
  }) : super(key: key);

  @override
  State<LazyViewportLoader> createState() => _LazyViewportLoaderState();
}

class _LazyViewportLoaderState extends State<LazyViewportLoader> {
  bool _activated = false;
  ScrollPosition? _scrollPosition;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _attachScrollListener();
    WidgetsBinding.instance.addPostFrameCallback((_) => _checkVisibility());
  }

  void _attachScrollListener() {
    final nextPos = Scrollable.maybeOf(context)?.position;
    if (nextPos != _scrollPosition) {
      _scrollPosition?.removeListener(_checkVisibility);
      _scrollPosition = nextPos;
      _scrollPosition?.addListener(_checkVisibility);
    }
  }

  void _checkVisibility() {
    if (_activated || !mounted) return;
    final renderObj = context.findRenderObject();
    if (renderObj is! RenderBox || !renderObj.hasSize) return;

    final offset = renderObj.localToGlobal(Offset.zero);
    final screenHeight = MediaQuery.of(context).size.height;
    final top = offset.dy;
    final bottom = top + renderObj.size.height;

    if (bottom >= -widget.preloadMargin && top <= screenHeight + widget.preloadMargin) {
      setState(() => _activated = true);
      _scrollPosition?.removeListener(_checkVisibility);
    }
  }

  @override
  void dispose() {
    _scrollPosition?.removeListener(_checkVisibility);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_activated) {
      return widget.builder(context);
    }
    return Container(
      height: widget.placeholderHeight,
      decoration: BoxDecoration(
        color: AppTheme.card(context),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppTheme.border(context)),
      ),
      alignment: Alignment.center,
      child: SizedBox(
        width: 18,
        height: 18,
        child: CircularProgressIndicator(strokeWidth: 2, color: AppTheme.mutedColor(context)),
      ),
    );
  }
}

import 'dart:math';
import 'package:flutter/material.dart';

class FlippableCard extends StatelessWidget {
  final Widget front;
  final Widget back;
  final bool showBack;

  const FlippableCard({
    Key? key,
    required this.front,
    required this.back,
    required this.showBack,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0.0, end: showBack ? 180.0 : 0.0),
      duration: const Duration(milliseconds: 600),
      curve: Curves.easeInOutCubic,
      builder: (context, angle, child) {
        final isBack = angle >= 90.0;
        final transformAngle = angle * (pi / 180.0);
        return Transform(
          transform: Matrix4.identity()
            ..setEntry(3, 2, 0.0015) // Perspective effect
            ..rotateY(transformAngle),
          alignment: Alignment.center,
          child: isBack
              ? Transform(
                  transform: Matrix4.rotationY(pi),
                  alignment: Alignment.center,
                  child: back,
                )
              : front,
        );
      },
    );
  }
}

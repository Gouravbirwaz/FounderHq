import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive/hive.dart';
import '../models/schedule.dart';

class ScheduleNotifier extends Notifier<List<Schedule>> {
  Box get _box => Hive.box('schedules');

  @override
  List<Schedule> build() {
    return _loadSchedules();
  }

  List<Schedule> _loadSchedules() {
    final List<dynamic> raw = _box.get('list', defaultValue: <dynamic>[]);
    return raw.map((item) => Schedule.fromJson(Map<String, dynamic>.from(item))).toList();
  }

  void _saveSchedules(List<Schedule> list) {
    _box.put('list', list.map((e) => e.toJson()).toList());
  }

  Future<void> addSchedule(String title, String time) async {
    final newSchedule = Schedule(
      id: DateTime.now().millisecondsSinceEpoch.toString(),
      title: title,
      time: time,
      isCompleted: false,
    );
    final updated = [...state, newSchedule];
    state = updated;
    _saveSchedules(updated);
  }

  Future<void> toggleComplete(String id) async {
    final updated = [
      for (final s in state)
        if (s.id == id) s.copyWith(isCompleted: !s.isCompleted) else s
    ];
    state = updated;
    _saveSchedules(updated);
  }

  Future<void> removeSchedule(String id) async {
    final updated = state.where((s) => s.id != id).toList();
    state = updated;
    _saveSchedules(updated);
  }
}

final scheduleProvider = NotifierProvider<ScheduleNotifier, List<Schedule>>(ScheduleNotifier.new);

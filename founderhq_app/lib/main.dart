import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:permission_handler/permission_handler.dart';
import 'firebase_options.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/splash_view.dart';

final GlobalKey<ScaffoldMessengerState> scaffoldMessengerKey = GlobalKey<ScaffoldMessengerState>();
const MethodChannel _notifChannel = MethodChannel('com.founderhq/notifications');

@pragma('vm:entry-point')
Future<void> _firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
}

Future<void> _showNotificationBarBanner(RemoteMessage message) async {
  final title = message.notification?.title ?? message.data['title']?.toString() ?? 'FounderHQ';
  final body = message.notification?.body ?? message.data['body']?.toString() ?? '';
  if (title.isEmpty && body.isEmpty) return;
  try {
    await _notifChannel.invokeMethod('showNotification', {
      'title': title,
      'body': body,
    });
  } catch (_) {}
}

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
    statusBarBrightness: Brightness.dark,
    systemNavigationBarColor: Colors.black,
    systemNavigationBarIconBrightness: Brightness.light,
  ));

  try {
    await dotenv.load(fileName: ".env");
  } catch (e) {
    print("Failed to load .env file: $e");
  }

  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );
    FirebaseMessaging.onBackgroundMessage(_firebaseMessagingBackgroundHandler);

    await FirebaseMessaging.instance.requestPermission(
      alert: true,
      badge: true,
      sound: true,
    );
    await FirebaseMessaging.instance.setForegroundNotificationPresentationOptions(
      alert: true,
      badge: true,
      sound: true,
    );

    if (await Permission.notification.isDenied) {
      await Permission.notification.request();
    }
  } catch (e) {
    print("Firebase initialization failed: $e");
  }

  await Hive.initFlutter();
  await Hive.openBox('schedules');
  runApp(const ProviderScope(child: FounderHQApp()));
}

class FounderHQApp extends StatefulWidget {
  const FounderHQApp({Key? key}) : super(key: key);

  @override
  State<FounderHQApp> createState() => _FounderHQAppState();
}

class _FounderHQAppState extends State<FounderHQApp> {
  @override
  void initState() {
    super.initState();

    // Post every foreground FCM message straight to the system notification bar
    FirebaseMessaging.onMessage.listen((RemoteMessage message) {
      _showNotificationBarBanner(message);
    });
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'FounderHQ',
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: scaffoldMessengerKey,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: ThemeMode.dark,
      home: const SplashView(),
    );
  }
}

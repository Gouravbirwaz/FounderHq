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
import 'core/providers/theme_provider.dart';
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

    final settings = await FirebaseMessaging.instance.requestPermission(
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

    final initialToken = await FirebaseMessaging.instance.getToken();
    debugPrint("[FCM] Permission=${settings.authorizationStatus} TokenReady=${initialToken != null && initialToken.isNotEmpty}");
  } catch (e) {
    print("Firebase initialization failed: $e");
  }

  await Hive.initFlutter();
  await Hive.openBox('schedules');
  await Hive.openBox('settings');
  runApp(const ProviderScope(child: FounderHQApp()));
}

class FounderHQApp extends ConsumerStatefulWidget {
  const FounderHQApp({Key? key}) : super(key: key);

  @override
  ConsumerState<FounderHQApp> createState() => _FounderHQAppState();
}

class _FounderHQAppState extends ConsumerState<FounderHQApp> {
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
    final themeMode = ref.watch(themeModeProvider);
    final isLight = themeMode == ThemeMode.light;
    AppTheme.isDarkMode = !isLight;
    SystemChrome.setSystemUIOverlayStyle(SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: isLight ? Brightness.dark : Brightness.light,
      statusBarBrightness: isLight ? Brightness.light : Brightness.dark,
      systemNavigationBarColor: isLight ? AppTheme.lightCard : AppTheme.darkBg,
      systemNavigationBarIconBrightness: isLight ? Brightness.dark : Brightness.light,
    ));

    return MaterialApp(
      title: 'FounderHQ',
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: scaffoldMessengerKey,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: themeMode,
      themeAnimationDuration: Duration.zero,
      home: const SplashView(),
    );
  }
}

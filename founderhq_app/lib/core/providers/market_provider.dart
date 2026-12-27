import 'dart:convert';
import 'dart:math';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../api_client.dart';

final marketSnapshotProvider = FutureProvider((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/market/snapshot');
  return response.data;
});

final marketStocksProvider = FutureProvider((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/market/stocks');
  return response.data as List<dynamic>;
});

final marketNewsProvider = FutureProvider((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/market/news');
  return response.data as List<dynamic>;
});

final dailyBriefProvider = FutureProvider((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/market/daily-brief');
  return Map<String, dynamic>.from(response.data as Map);
});

final marketLiveSnapshotProvider = StreamProvider<Map<String, dynamic>>((ref) {
  final baseUrl = ref.watch(apiClientProvider).dio.options.baseUrl;
  final wsUrl = baseUrl.replaceAll('http', 'ws') + '/ws/market';
  
  final channel = WebSocketChannel.connect(Uri.parse(wsUrl));
  
  ref.onDispose(() => channel.sink.close());
  
  return channel.stream.map((event) {
    final decoded = jsonDecode(event);
    if (decoded['type'] == 'tick') {
      final dataMap = decoded['data'] as Map<String, dynamic>;
      final List<Map<String, dynamic>> stocks = [];
      dataMap.forEach((ticker, info) {
        stocks.add({
          'ticker': ticker,
          ...info as Map<String, dynamic>,
        });
      });
      return {'stocks': stocks};
    }
    return {'stocks': <Map<String, dynamic>>[]};
  });
});

class StockHistoryNotifier extends Notifier<Map<String, List<double>>> {
  @override
  Map<String, List<double>> build() {
    ref.listen<AsyncValue<Map<String, dynamic>>>(marketLiveSnapshotProvider, (prev, next) {
      if (next.hasValue) {
        final stocks = next.value?['stocks'] as List<dynamic>? ?? [];
        for (final s in stocks) {
          final ticker = s['ticker'] as String?;
          final price = s['price'] as num?;
          if (ticker != null && price != null) {
            addPrice(ticker, price.toDouble());
          }
        }
      }
    });
    return {};
  }

  void addPrice(String ticker, double price) {
    final currentList = state[ticker] ?? [];
    final newList = List<double>.from(currentList);
    
    if (newList.isEmpty) {
      final rand = Random();
      for (int i = 0; i < 9; i++) {
        final variance = 1.0 + (rand.nextDouble() * 0.04 - 0.02);
        newList.add(price * variance);
      }
    }
    newList.add(price);
    if (newList.length > 30) {
      newList.removeAt(0);
    }
    state = {
      ...state,
      ticker: newList,
    };
  }
}

final stockHistoryProvider = NotifierProvider<StockHistoryNotifier, Map<String, List<double>>>(StockHistoryNotifier.new);

// User holdings tracking
class Holding {
  final String ticker;
  final int shares;
  final double avgBuyPrice;

  Holding({
    required this.ticker,
    required this.shares,
    required this.avgBuyPrice,
  });
}

class PortfolioState {
  final Map<String, Holding> holdings;
  final double realizedPnL;
  final double cashBalance;

  PortfolioState({
    required this.holdings,
    required this.realizedPnL,
    this.cashBalance = 1000000.0,
  });
}

final userHoldingsProvider = FutureProvider<PortfolioState>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/market/portfolio');
  final data = response.data as Map<String, dynamic>;
  
  final holdingsMap = <String, Holding>{};
  final rawHoldings = data['holdings'] as Map<String, dynamic>? ?? {};
  rawHoldings.forEach((ticker, info) {
    if (info is Map) {
      holdingsMap[ticker] = Holding(
        ticker: ticker,
        shares: (info['shares'] as num? ?? 0).toInt(),
        avgBuyPrice: (info['avg_buy_price'] as num? ?? 0.0).toDouble(),
      );
    }
  });
  
  return PortfolioState(
    holdings: holdingsMap,
    realizedPnL: (data['realized_pnl'] as num? ?? 0.0).toDouble(),
    cashBalance: (data['cash_balance'] as num? ?? 1000000.0).toDouble(),
  );
});

class TradeActionNotifier extends Notifier<AsyncValue<void>> {
  @override
  AsyncValue<void> build() {
    return const AsyncValue.data(null);
  }

  Future<Map<String, dynamic>?> executeTrade({
    required String ticker,
    required int shares,
    required double price,
  }) async {
    state = const AsyncValue.loading();
    try {
      final client = ref.read(apiClientProvider);
      final res = await client.dio.post(
        '/api/v1/market/trade',
        data: {
          'ticker': ticker,
          'shares': shares,
          'price': price,
        },
      );
      state = const AsyncValue.data(null);
      ref.invalidate(userHoldingsProvider);
      return res.data as Map<String, dynamic>;
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      return null;
    }
  }
}

final tradeActionProvider = NotifierProvider<TradeActionNotifier, AsyncValue<void>>(TradeActionNotifier.new);

final stockAnalysisProvider = FutureProvider.family<Map<String, dynamic>, String>((ref, symbol) async {
  final client = ref.watch(apiClientProvider);
  final encoded = Uri.encodeComponent(symbol);
  final response = await client.dio.get('/api/v1/market/stocks/$encoded/analysis');
  return Map<String, dynamic>.from(response.data as Map);
});

final stockOverviewProvider = FutureProvider.family<Map<String, dynamic>, (String, String)>((ref, args) async {
  final (symbol, timeframe) = args;
  final client = ref.watch(apiClientProvider);
  final encoded = Uri.encodeComponent(symbol);
  final response = await client.dio.get(
    '/api/v1/market/stocks/$encoded/overview',
    queryParameters: {'timeframe': timeframe},
  );
  return Map<String, dynamic>.from(response.data as Map);
});

final stockHistoryCandlesProvider = FutureProvider.family<Map<String, dynamic>, (String, String)>((ref, args) async {
  final (symbol, timeframe) = args;
  final client = ref.watch(apiClientProvider);
  final encoded = Uri.encodeComponent(symbol);
  final response = await client.dio.get(
    '/api/v1/market/stocks/$encoded/history',
    queryParameters: {'timeframe': timeframe},
  );
  return Map<String, dynamic>.from(response.data as Map);
});

final marketAlertsProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/market/alerts');
  return List<Map<String, dynamic>>.from(
    (response.data as List).map((e) => Map<String, dynamic>.from(e as Map)),
  );
});

final newsArticleDetailProvider = FutureProvider.family<Map<String, dynamic>, String>((ref, id) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/market/news/$id');
  return response.data as Map<String, dynamic>;
});


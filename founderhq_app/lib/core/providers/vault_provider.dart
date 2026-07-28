import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../api_client.dart';

class VaultTransaction {
  final String id;
  final double amount;
  final String type;
  final String method;
  final String referenceId;
  final String status;
  final String timestamp;
  final String receiptNumber;

  VaultTransaction({
    required this.id,
    required this.amount,
    required this.type,
    required this.method,
    required this.referenceId,
    required this.status,
    required this.timestamp,
    required this.receiptNumber,
  });

  factory VaultTransaction.fromJson(Map<String, dynamic> json) {
    return VaultTransaction(
      id: json['id']?.toString() ?? '',
      amount: (json['amount'] as num? ?? 0.0).toDouble(),
      type: json['type']?.toString() ?? '',
      method: json['method']?.toString() ?? '',
      referenceId: json['reference_id']?.toString() ?? '',
      status: json['status']?.toString() ?? '',
      timestamp: json['timestamp']?.toString() ?? '',
      receiptNumber: json['receipt_number']?.toString() ?? '',
    );
  }
}

class VaultState {
  final double cashBalance;
  final List<VaultTransaction> transactions;

  VaultState({
    required this.cashBalance,
    required this.transactions,
  });
}

final vaultBalanceProvider = FutureProvider<VaultState>((ref) async {
  final client = ref.watch(apiClientProvider);
  final response = await client.dio.get('/api/v1/vault/balance');
  final data = response.data as Map<String, dynamic>;
  final List rawTxs = data['transactions'] as List? ?? [];
  final txs = rawTxs.map((item) => VaultTransaction.fromJson(Map<String, dynamic>.from(item))).toList();
  return VaultState(
    cashBalance: (data['cash_balance'] as num? ?? 0.0).toDouble(),
    transactions: txs,
  );
});

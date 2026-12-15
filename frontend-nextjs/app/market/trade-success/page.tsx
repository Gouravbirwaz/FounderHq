"use client";
import React, { Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { CheckCircle2, ArrowLeft, BarChart3, TrendingUp, DollarSign } from "lucide-react";

function TradeSuccessContent() {
    const searchParams = useSearchParams();
    const router = useRouter();

    const ticker = searchParams.get("ticker") || "AAPL";
    const shares = searchParams.get("shares") || "0";
    const price = searchParams.get("price") || "0.00";
    const type = (searchParams.get("type") || "BUY").toUpperCase();
    const cash = searchParams.get("cash") || "0";
    const realizedPnl = searchParams.get("realized_pnl") || "0";

    const isBuy = type === "BUY";
    const totalCost = parseFloat(shares) * parseFloat(price);

    return (
        <div className="max-w-md mx-auto py-16 px-4">
            <GlassCard className={`p-8 text-center border-t-4 shadow-lg hover:shadow-xl transition-all duration-300 ${isBuy ? 'border-t-emerald-500 shadow-emerald-500/5' : 'border-t-rose-500 shadow-rose-500/5'}`}>
                {/* Success Icon */}
                <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6 ${isBuy ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' : 'bg-rose-500/10 border border-rose-500/20 text-rose-400'}`}>
                    <CheckCircle2 size={36} className="animate-pulse" />
                </div>

                <h1 className="text-2xl font-black text-[var(--text-primary)] tracking-tight">Order Executed</h1>
                <p className={`text-xs font-black uppercase tracking-wider mt-1.5 ${isBuy ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {type} Order Filled
                </p>
                <p className="text-xs text-[var(--text-tertiary)] mt-3 leading-relaxed">
                    Your trade instruction has been matched and cleared in the FounderHQ private market ledger.
                </p>

                {/* Receipt Card Details */}
                <div className="mt-8 p-4 bg-[var(--surface-2)] border border-[var(--border-subtle)] rounded-xl text-left space-y-3.5 text-xs">
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Asset / Ticker:</span>
                        <span className="font-bold text-[var(--text-primary)] flex items-center gap-1.5 font-mono">
                            <span className={`w-1.5 h-1.5 rounded-full ${isBuy ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                            {ticker}
                        </span>
                    </div>
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Quantity:</span>
                        <span className="font-bold text-[var(--text-primary)]">{parseFloat(shares).toLocaleString()} Shares</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Execution Price:</span>
                        <span className="font-bold text-[var(--text-primary)] font-mono">₹{parseFloat(price).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">{isBuy ? "Total Debited:" : "Total Credited:"}</span>
                        <span className={`font-black font-mono text-sm ${isBuy ? 'text-rose-400' : 'text-emerald-400'}`}>
                            {isBuy ? "-" : "+"}₹{totalCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                    </div>
                    {!isBuy && parseFloat(realizedPnl) !== 0 && (
                        <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                            <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Realized P&L:</span>
                            <span className={`font-bold font-mono ${parseFloat(realizedPnl) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                ₹{parseFloat(realizedPnl).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </span>
                        </div>
                    )}
                    <div className="flex justify-between items-center">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Updated Cash:</span>
                        <span className="font-bold text-cyan-400 font-mono">₹{parseFloat(cash).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                    </div>
                </div>

                {/* Direct Action Buttons */}
                <div className="mt-8 flex flex-col gap-3">
                    <NeonButton variant="primary" onClick={() => router.push("/market")} size="md" className="w-full">
                        <BarChart3 size={16} />
                        Back to Trading Desk
                    </NeonButton>
                    <NeonButton variant="secondary" onClick={() => router.push("/vault")} size="md" className="w-full">
                        <DollarSign size={14} />
                        View Vault Ledger
                    </NeonButton>
                </div>
            </GlassCard>
        </div>
    );
}

export default function TradeSuccessPage() {
    return (
        <DashboardLayout>
            <Suspense fallback={
                <div className="flex items-center justify-center py-32">
                    <span className="w-8 h-8 border-2 border-[var(--border-default)] border-t-[var(--accent-primary)] rounded-full animate-spin" />
                </div>
            }>
                <TradeSuccessContent />
            </Suspense>
        </DashboardLayout>
    );
}

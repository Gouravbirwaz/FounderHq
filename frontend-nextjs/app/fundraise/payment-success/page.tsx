"use client";
import React, { Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { CheckCircle2, ArrowLeft, Landmark, CalendarDays } from "lucide-react";

function FundraisePaymentSuccessContent() {
    const searchParams = useSearchParams();
    const router = useRouter();

    const receipt = searchParams.get("receipt") || "";
    const amount = searchParams.get("amount") || "25000";
    const company = searchParams.get("company") || "Venture";

    return (
        <div className="max-w-md mx-auto py-16 px-4">
            <GlassCard className="p-8 text-center border-[var(--accent-emerald)]/20 shadow-lg shadow-emerald-500/5 hover:border-[var(--accent-emerald)]/30 transition-all duration-300">
                {/* Success Icon */}
                <div className="w-16 h-16 rounded-full bg-[var(--accent-emerald)]/10 border border-[var(--accent-emerald)]/20 flex items-center justify-center text-[var(--accent-emerald)] mx-auto mb-6">
                    <CheckCircle2 size={36} className="animate-pulse" />
                </div>

                <h1 className="text-2xl font-black text-[var(--text-primary)] tracking-tight">Slot Payment Successful</h1>
                <p className="text-xs text-[var(--accent-emerald)] font-black uppercase tracking-wider mt-1.5">Fundraising Slot Secured</p>
                <p className="text-xs text-[var(--text-tertiary)] mt-3 leading-relaxed">
                    Your ecosystem vault balance has been debited. The system has notified administrators to allocate a pitching slot for your venture.
                </p>

                {/* Receipt Card Details */}
                <div className="mt-8 p-4 bg-[var(--surface-2)] border border-[var(--border-subtle)] rounded-xl text-left space-y-3.5 text-xs">
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Venture Company:</span>
                        <span className="font-bold text-[var(--text-primary)]">{company}</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Payment Method:</span>
                        <span className="font-bold text-[var(--text-primary)] flex items-center gap-1">
                            <Landmark size={12} className="text-[var(--accent-cyan)]" />
                            Ecosystem Vault
                        </span>
                    </div>
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Deducted Amount:</span>
                        <span className="font-bold text-[var(--accent-cyan)]">₹{parseFloat(amount).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between items-center">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Receipt Number:</span>
                        <span className="font-mono font-bold text-[var(--text-primary)] select-all bg-[var(--surface-1)] px-2 py-0.5 rounded border border-[var(--border-subtle)]">{receipt}</span>
                    </div>
                </div>

                {/* Direct Action Buttons */}
                <div className="mt-8 flex flex-col gap-3">
                    <NeonButton variant="primary" onClick={() => router.push("/funding?view=pitches")} size="md" className="w-full">
                        <CalendarDays size={16} />
                        Go to Live Pitch Sessions
                    </NeonButton>
                    <NeonButton variant="secondary" onClick={() => router.push("/vault")} size="md" className="w-full">
                        <ArrowLeft size={14} />
                        View Vault Ledger
                    </NeonButton>
                </div>
            </GlassCard>
        </div>
    );
}

export default function FundraisePaymentSuccessPage() {
    return (
        <DashboardLayout>
            <Suspense fallback={
                <div className="flex items-center justify-center py-32">
                    <span className="w-8 h-8 border-2 border-[var(--border-default)] border-t-[var(--accent-primary)] rounded-full animate-spin" />
                </div>
            }>
                <FundraisePaymentSuccessContent />
            </Suspense>
        </DashboardLayout>
    );
}

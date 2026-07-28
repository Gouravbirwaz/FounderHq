"use client";
import React, { Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { CheckCircle2, Video, Calendar, Clock, ArrowLeft, Landmark } from "lucide-react";

function PaymentSuccessContent() {
    const searchParams = useSearchParams();
    const router = useRouter();

    const code = searchParams.get("code") || "";
    const partner = searchParams.get("partner") || "Verified Founder";
    const duration = searchParams.get("duration") || "30";
    const cost = searchParams.get("cost") || "3000";

    const joinRoom = () => {
        if (code) {
            router.push(`/huddle/${code}`);
        }
    };

    return (
        <div className="max-w-md mx-auto py-16 px-4">
            <GlassCard className="p-8 text-center border-[var(--accent-emerald)]/20 shadow-lg shadow-emerald-500/5 hover:border-[var(--accent-emerald)]/30 transition-all duration-300">
                {/* Success Icon */}
                <div className="w-16 h-16 rounded-full bg-[var(--accent-emerald)]/10 border border-[var(--accent-emerald)]/20 flex items-center justify-center text-[var(--accent-emerald)] mx-auto mb-6">
                    <CheckCircle2 size={36} className="animate-pulse" />
                </div>

                <h1 className="text-2xl font-black text-white tracking-tight">Payment Successful</h1>
                <p className="text-xs text-[var(--accent-emerald)] font-black uppercase tracking-wider mt-1.5">Appointment Confirmed</p>
                <p className="text-xs text-[var(--text-tertiary)] mt-3 leading-relaxed">
                    Your vault balance has been debited. The signaling session and room records have been provisioned in the startup registry.
                </p>

                {/* Receipt Card Details */}
                <div className="mt-8 p-4 bg-[var(--surface-2)] border border-[var(--border-subtle)] rounded-xl text-left space-y-3.5 text-xs">
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Recipient / Mentor:</span>
                        <span className="font-bold text-white">{partner}</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Session Duration:</span>
                        <span className="font-bold text-white flex items-center gap-1">
                            <Clock size={12} className="text-[var(--accent-cyan)]" />
                            {duration} Minutes
                        </span>
                    </div>
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2.5">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Deducted Amount:</span>
                        <span className="font-bold text-[var(--accent-cyan)]">₹{parseFloat(cost).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between items-center">
                        <span className="text-[var(--text-tertiary)] font-semibold uppercase tracking-wider text-[9px]">Meeting Code:</span>
                        <span className="font-mono font-bold text-white select-all bg-black/20 px-2 py-0.5 rounded border border-[var(--border-subtle)]">{code}</span>
                    </div>
                </div>

                {/* Direct Action Buttons */}
                <div className="mt-8 flex flex-col gap-3">
                    <NeonButton variant="primary" onClick={joinRoom} size="md" className="w-full">
                        <Video size={16} />
                        Join Huddle Room
                    </NeonButton>
                    <NeonButton variant="secondary" onClick={() => router.push("/huddle")} size="md" className="w-full">
                        <ArrowLeft size={14} />
                        Back to Huddles
                    </NeonButton>
                </div>
            </GlassCard>
        </div>
    );
}

export default function PaymentSuccessPage() {
    return (
        <DashboardLayout>
            <Suspense fallback={
                <div className="flex items-center justify-center py-32">
                    <span className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                </div>
            }>
                <PaymentSuccessContent />
            </Suspense>
        </DashboardLayout>
    );
}

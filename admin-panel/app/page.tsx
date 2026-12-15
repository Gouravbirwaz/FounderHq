"use client";
import React, { useEffect, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { apiFetch } from "@/lib/api";
import {
    Users, Landmark, ClipboardList, Award, ArrowUpRight,
    Clock, CheckCircle, Building2, RefreshCw, Send, Activity, ShieldCheck
} from "lucide-react";
import Link from "next/link";
import { toast } from "@/components/ui/Toast";
import { useAuth } from "@/hooks/useAuth";

const T = {
    gold: "#f5c563",
    goldDim: "#d4a84b",
    rose: "#f87171",
    cyan: "#7de8e8",
    emerald: "#4ade80",
    amber: "#fbbf24",
    surface: "#0f0f12",
    border: "rgba(255,255,255,0.07)",
    text: "#f0ede6",
    textSub: "#a09b90",
    textFaint: "#6e6a62",
};

export default function AdminOverviewPage() {
    const { user } = useAuth();
    const [overview, setOverview] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    const fetchData = async () => {
        setLoading(true);
        try {
            const data = await apiFetch("/admin/overview");
            setOverview(data);
        } catch (err: any) {
            toast("error", "Telemetry Error", err.message || "Failed to load platform overview.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (user && user.role === "admin") fetchData();
    }, [user]);

    const users = overview?.users || {};
    const funding = overview?.funding || {};
    const companies = overview?.companies || {};
    const pitches = overview?.fundraise_pitches || {};
    const arena = overview?.arena_league || {};
    const eco = overview?.ecosystem || {};
    const recentActivity: any[] = Array.isArray(overview?.recent_activity) ? overview.recent_activity : [];
    const pendingApps: any[] = Array.isArray(overview?.pending_applications_preview) ? overview.pending_applications_preview : [];
    const pendingRounds: any[] = Array.isArray(overview?.pending_rounds_preview) ? overview.pending_rounds_preview : [];

    const KPI_ITEMS = [
        {
            label: "Capital Escrow Pool",
            value: `₹${Number(funding.escrow_held || 0).toLocaleString("en-IN")}`,
            sub: `${funding.pending_approval || 0} pending · ${funding.active || 0} active · ${funding.pending_wire_verifications || 0} wires`,
            icon: <Landmark size={18} />,
            color: T.gold,
            link: "/funding",
        },
        {
            label: "Company KYB Registry",
            value: companies.total ?? 0,
            sub: `${companies.pending_kyb || 0} pending review · ${companies.verified_kyb || 0} verified`,
            icon: <Building2 size={18} />,
            color: T.emerald,
            link: "/funding",
        },
        {
            label: "Pitch Slots & Arena",
            value: arena.error
                ? `${pitches.pending_review || 0} Pending (!)`
                : `${(pitches.pending_review || 0) + (arena.pending_review || 0)} Pending`,
            sub: arena.error
                ? `⚠ ${arena.error} · ${pitches.live_sessions || 0} live Pitches`
                : `${arena.eligible_entries || 0} live Arena · ${pitches.live_sessions || 0} live Pitches`,
            icon: <Award size={18} />,
            color: arena.error ? T.amber : T.cyan,
            link: "/fundraise",
        },
        {
            label: "Registered Users",
            value: users.total ?? 0,
            sub: `${users.kyc_verified || 0} KYC · ${users.pro_subscribers || 0} Pro · ${users.fcm_registered || 0} FCM devices`,
            icon: <Users size={18} />,
            color: T.rose,
            link: "/users",
        },
    ];

    return (
        <AdminLayout>
            <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", flexDirection: "column", gap: 28 }}>

                {/* Header */}
                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 14 }}>
                    <div>
                        <div style={{ fontFamily: "monospace", fontSize: 10, color: T.goldDim, letterSpacing: "0.14em", textTransform: "uppercase", marginBottom: 6 }}>
                            FounderHQ · Control Centre
                        </div>
                        <h1 style={{ fontFamily: "Georgia, serif", fontSize: 28, fontWeight: 700, color: T.text, margin: 0 }}>
                            Platform Overview
                        </h1>
                        <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 6, letterSpacing: "0.04em" }}>
                            Live PostgreSQL, MongoDB &amp; Support Arena operational telemetry
                        </p>
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                        <Link href="/notifications" style={{ textDecoration: "none" }}>
                            <button
                                type="button"
                                style={{
                                    padding: "9px 14px", background: "rgba(245,197,99,0.1)", border: "1px solid rgba(245,197,99,0.3)",
                                    color: T.gold, fontFamily: "monospace", fontSize: 10, fontWeight: 700,
                                    textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
                                }}
                            >
                                <Send size={12} /> Dispatch Alert
                            </button>
                        </Link>
                        <button
                            type="button"
                            onClick={fetchData}
                            disabled={loading}
                            style={{
                                padding: "9px 14px", background: T.surface, border: `1px solid ${T.border}`,
                                color: T.textSub, fontFamily: "monospace", fontSize: 10, fontWeight: 700,
                                textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
                            }}
                        >
                            <RefreshCw size={12} /> {loading ? "Syncing..." : "Refresh"}
                        </button>
                    </div>
                </div>

                {/* Live KPIs */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 18 }}>
                    {KPI_ITEMS.map((item, i) => (
                        <Link href={item.link} key={i} style={{ textDecoration: "none" }}>
                            <GlassCard glow="none" style={{ cursor: "pointer", height: "100%" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
                                    <span style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub, letterSpacing: "0.06em" }}>
                                        {item.label}
                                    </span>
                                    <div style={{ color: item.color, background: "rgba(255,255,255,0.02)", padding: 7, borderRadius: 8 }}>
                                        {item.icon}
                                    </div>
                                </div>
                                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                                    <h3 style={{ fontFamily: "Georgia, serif", fontSize: 24, fontWeight: 700, color: "#ffffff", margin: 0 }}>
                                        {loading && !overview ? "—" : item.value}
                                    </h3>
                                    <span style={{ fontSize: 10, color: item.color, display: "flex", alignItems: "center", gap: 2, fontFamily: "monospace" }}>
                                        Open <ArrowUpRight size={12} />
                                    </span>
                                </div>
                                <div style={{ fontFamily: "monospace", fontSize: 10, color: T.textFaint, marginTop: 10 }}>
                                    {item.sub}
                                </div>
                            </GlassCard>
                        </Link>
                    ))}
                </div>

                {/* Ecosystem Modules Telemetry Strip */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
                    {[
                        { label: "Huddle Calls", value: eco.huddles ?? 0 },
                        { label: "Incubator POCs", value: eco.pocs ?? 0 },
                        { label: "Community Posts", value: eco.community_posts ?? 0 },
                        { label: "SAFE Instruments", value: eco.safe_agreements ?? 0 },
                        { label: "Vault Documents", value: eco.vault_documents ?? 0 },
                        { label: "Refund Queue", value: funding.pending_refunds ?? 0 },
                    ].map((m) => (
                        <div key={m.label} style={{ background: T.surface, border: `1px solid ${T.border}`, padding: "12px 14px" }}>
                            <div style={{ fontFamily: "monospace", fontSize: 9, color: T.textFaint, textTransform: "uppercase" }}>{m.label}</div>
                            <div style={{ fontFamily: "monospace", fontSize: 18, fontWeight: 700, color: T.text, marginTop: 4 }}>
                                {loading && !overview ? "—" : m.value}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Governance Queues + Live Activity Feed */}
                <div style={{ display: "grid", gridTemplateColumns: "1.35fr 1fr", gap: 24 }}>

                    {/* Left Column: Pending Governance Items */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                                <h2 style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: T.textSub, margin: 0, fontFamily: "monospace" }}>
                                    Capital Rounds Awaiting Approval ({funding.pending_approval || 0})
                                </h2>
                                <Link href="/funding" style={{ fontSize: 11, color: T.gold, fontFamily: "monospace", textDecoration: "underline" }}>
                                    Open Governance →
                                </Link>
                            </div>
                            {pendingRounds.length === 0 ? (
                                <GlassCard style={{ padding: "24px", textAlign: "center" }}>
                                    <CheckCircle size={24} color={T.emerald} style={{ margin: "0 auto 8px" }} />
                                    <p style={{ margin: 0, fontSize: 12, color: T.text }}>No capital rounds waiting approval.</p>
                                </GlassCard>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    {pendingRounds.map((c) => (
                                        <GlassCard key={c.id} style={{ padding: 14 }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                <div>
                                                    <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{c.company_name}</div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 3 }}>
                                                        {c.sector} · Goal ₹{Number(c.funding_goal || 0).toLocaleString("en-IN")}
                                                    </div>
                                                </div>
                                                <Link href="/funding" style={{ fontFamily: "monospace", fontSize: 10, color: T.gold, border: "1px solid rgba(245,197,99,0.3)", padding: "5px 10px", textDecoration: "none" }}>
                                                    Review
                                                </Link>
                                            </div>
                                        </GlassCard>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                                <h2 style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: T.textSub, margin: 0, fontFamily: "monospace" }}>
                                    Pitch Slots Awaiting Review ({pitches.pending_review || 0})
                                </h2>
                                <Link href="/fundraise" style={{ fontSize: 11, color: T.cyan, fontFamily: "monospace", textDecoration: "underline" }}>
                                    Open Pitch &amp; Arena →
                                </Link>
                            </div>
                            {pendingApps.length === 0 ? (
                                <GlassCard style={{ padding: "24px", textAlign: "center" }}>
                                    <CheckCircle size={24} color={T.emerald} style={{ margin: "0 auto 8px" }} />
                                    <p style={{ margin: 0, fontSize: 12, color: T.text }}>All pitch slot applications reviewed.</p>
                                </GlassCard>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    {pendingApps.map((a) => (
                                        <GlassCard key={a.id} style={{ padding: 14 }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                <div>
                                                    <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{a.company_name}</div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 3 }}>
                                                        {a.sector} · Hard Cap ₹{Number(a.funding_goal_hard_cap || 0).toLocaleString("en-IN")}
                                                    </div>
                                                </div>
                                                <Link href="/fundraise" style={{ fontFamily: "monospace", fontSize: 10, color: T.cyan, border: "1px solid rgba(125,232,232,0.3)", padding: "5px 10px", textDecoration: "none" }}>
                                                    Review
                                                </Link>
                                            </div>
                                        </GlassCard>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right Column: Live Audit Feed */}
                    <div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                            <h2 style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: T.textSub, margin: 0, fontFamily: "monospace" }}>
                                Live Audit Events
                            </h2>
                            <Link href="/reports" style={{ fontSize: 11, color: T.gold, fontFamily: "monospace", textDecoration: "underline" }}>
                                Full Ledger →
                            </Link>
                        </div>

                        <GlassCard style={{ padding: 18 }}>
                            {loading && !overview ? (
                                <div style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint, padding: 20, textAlign: "center" }}>
                                    Loading live audit events…
                                </div>
                            ) : recentActivity.length === 0 ? (
                                <div style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint, padding: 20, textAlign: "center" }}>
                                    No recorded operator or deal-room events yet.
                                </div>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                    {recentActivity.slice(0, 8).map((ev, idx) => (
                                        <div key={idx} style={{ display: "flex", gap: 10, alignItems: "flex-start", borderBottom: idx < 7 ? `1px solid ${T.border}` : "none", paddingBottom: idx < 7 ? 10 : 0 }}>
                                            {ev.type === "escrow" ? (
                                                <Landmark size={13} color={T.gold} style={{ marginTop: 2, flexShrink: 0 }} />
                                            ) : ev.type === "broadcast" ? (
                                                <Send size={13} color={T.cyan} style={{ marginTop: 2, flexShrink: 0 }} />
                                            ) : ev.type === "kyb" ? (
                                                <ShieldCheck size={13} color={T.emerald} style={{ marginTop: 2, flexShrink: 0 }} />
                                            ) : (
                                                <Activity size={13} color={T.amber} style={{ marginTop: 2, flexShrink: 0 }} />
                                            )}
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ fontSize: 12, fontWeight: 600, color: T.text, wordBreak: "break-word" }}>{ev.event}</div>
                                                <div style={{ fontFamily: "monospace", fontSize: 10, color: T.textFaint, marginTop: 2 }}>
                                                    {ev.target} · {ev.operator}
                                                </div>
                                                <div style={{ fontFamily: "monospace", fontSize: 9, color: T.textFaint, marginTop: 2 }}>
                                                    {new Date(ev.timestamp).toLocaleString("en-IN")}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </GlassCard>
                    </div>
                </div>
            </div>
        </AdminLayout>
    );
}

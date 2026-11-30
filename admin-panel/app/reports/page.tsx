"use client";
import React, { useEffect, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { Download, RefreshCw } from "lucide-react";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

const T = {
    gold: "#f5c563",
    goldDim: "#d4a84b",
    rose: "#f87171",
    emerald: "#4ade80",
    cyan: "#7de8e8",
    amber: "#fbbf24",
    surface: "#0f0f12",
    text: "#f0ede6",
    textSub: "#a09b90",
    textFaint: "#6e6a62",
    border: "rgba(255,255,255,0.06)",
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/server";

export default function ReportsPage() {
    const { user } = useAuth();
    const [logs, setLogs] = useState<any[]>([]);
    const [kindFilter, setKindFilter] = useState<string>("all");
    const [loading, setLoading] = useState(true);
    const [downloading, setDownloading] = useState<string | null>(null);

    const loadLogs = async (kind = kindFilter) => {
        setLoading(true);
        try {
            const data = await apiFetch(`/admin/audit-logs?kind=${encodeURIComponent(kind)}&limit=120`);
            setLogs(Array.isArray(data) ? data : []);
        } catch (err: any) {
            toast("error", "Audit Load Error", err.message || "Could not load audit trail.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (user && user.role === "admin") loadLogs(kindFilter);
    }, [user, kindFilter]);

    const handleExport = async (kind: string, filename: string, label: string) => {
        setDownloading(kind);
        try {
            const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
            const res = await fetch(`${API_BASE}/api/v1/admin/export/${kind}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            if (!res.ok) {
                throw new Error(`Export failed (${res.status})`);
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            toast("success", "CSV Downloaded", `${label} saved to your computer.`);
        } catch (err: any) {
            toast("error", "Export Error", err.message || "Could not generate export.");
        } finally {
            setDownloading(null);
        }
    };

    const EXPORTS = [
        { kind: "finance", filename: "founderhq-finance-escrow.csv", title: "Escrow & Allocations", desc: "Real reservations, UTR references, Razorpay IDs, settled & refunded rows" },
        { kind: "compliance", filename: "founderhq-compliance-audit.csv", title: "Compliance & Audit Trail", desc: "Chronological KYB, Deal Room, Pitch Slot & Broadcast operator records" },
        { kind: "users", filename: "founderhq-users.csv", title: "User Registry", desc: "Registered founders, investors, KYC/KYB flags, Pro & FCM device state" },
        { kind: "companies", filename: "founderhq-companies-kyb.csv", title: "Company KYB Registry", desc: "Registered legal entities, CIN/EIN, DPIIT recognition & signatory review status" },
        { kind: "broadcasts", filename: "founderhq-broadcast-ledger.csv", title: "Notification Ledger", desc: "Batch FCM push & notification-service email dispatch metrics" },
    ];

    return (
        <AdminLayout>
            <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", flexDirection: "column", gap: 32 }}>

                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
                    <div>
                        <div style={{ fontFamily: "monospace", fontSize: 10, color: T.goldDim, letterSpacing: "0.14em", textTransform: "uppercase", marginBottom: 6 }}>
                            FounderHQ · Ledger &amp; Exports
                        </div>
                        <h1 style={{ fontFamily: "Georgia, serif", fontSize: 28, fontWeight: 700, color: T.text, margin: 0 }}>
                            Reports &amp; Audit Log
                        </h1>
                        <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 8, letterSpacing: "0.06em" }}>
                            Live database exports · Deal Room, KYB, Pitch &amp; Broadcast audit trail
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => loadLogs(kindFilter)}
                        disabled={loading}
                        style={{
                            padding: "8px 14px", background: T.surface, border: `1px solid ${T.border}`,
                            color: T.textSub, fontFamily: "monospace", fontSize: 10, fontWeight: 700,
                            textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
                        }}
                    >
                        <RefreshCw size={12} /> Refresh
                    </button>
                </div>

                {/* Live CSV Exports */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
                    {EXPORTS.map((exp) => (
                        <GlassCard key={exp.kind} glow="none" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}>
                            <div>
                                <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: "#ffffff" }}>{exp.title}</h3>
                                <p style={{ fontSize: 11, color: T.textSub, margin: "6px 0 0", lineHeight: 1.5 }}>{exp.desc}</p>
                            </div>
                            <button
                                type="button"
                                disabled={downloading === exp.kind}
                                onClick={() => handleExport(exp.kind, exp.filename, exp.title)}
                                style={{
                                    width: "100%",
                                    background: "rgba(245, 197, 99, 0.1)",
                                    border: "1px solid rgba(245, 197, 99, 0.25)",
                                    color: T.gold,
                                    padding: "9px 10px",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    fontFamily: "monospace",
                                    textTransform: "uppercase",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: 8,
                                    cursor: downloading === exp.kind ? "wait" : "pointer",
                                }}
                            >
                                <Download size={13} /> {downloading === exp.kind ? "Exporting…" : "Download CSV"}
                            </button>
                        </GlassCard>
                    ))}
                </div>

                {/* Real Chronological Audit Log */}
                <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
                        <h2 style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: T.textSub, margin: 0, fontFamily: "monospace" }}>
                            Chronological Audit Trail ({logs.length})
                        </h2>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {[
                                { k: "all", label: "All" },
                                { k: "escrow", label: "Escrow & Rounds" },
                                { k: "kyb", label: "Company KYB" },
                                { k: "pitch", label: "Pitch Slots" },
                                { k: "broadcast", label: "Broadcasts" },
                            ].map((f) => (
                                <button
                                    key={f.k}
                                    type="button"
                                    onClick={() => setKindFilter(f.k)}
                                    style={{
                                        padding: "5px 10px",
                                        fontFamily: "monospace",
                                        fontSize: 10,
                                        fontWeight: 700,
                                        textTransform: "uppercase",
                                        cursor: "pointer",
                                        background: kindFilter === f.k ? "rgba(245,197,99,0.14)" : T.surface,
                                        border: `1px solid ${kindFilter === f.k ? T.gold : T.border}`,
                                        color: kindFilter === f.k ? T.gold : T.textSub,
                                    }}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <GlassCard style={{ padding: 0 }}>
                        <div style={{ overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                                <thead>
                                    <tr style={{ borderBottom: `1px solid ${T.border}`, background: "rgba(255,255,255,0.01)" }}>
                                        <th style={{ padding: "14px 18px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Timestamp</th>
                                        <th style={{ padding: "14px 18px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Event</th>
                                        <th style={{ padding: "14px 18px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Operator</th>
                                        <th style={{ padding: "14px 18px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Target</th>
                                        <th style={{ padding: "14px 18px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase", textAlign: "right" }}>Category</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loading ? (
                                        <tr>
                                            <td colSpan={5} style={{ padding: "36px", textAlign: "center", fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                                Querying real platform audit logs…
                                            </td>
                                        </tr>
                                    ) : logs.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} style={{ padding: "36px", textAlign: "center", fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                                No audit records found for this filter.
                                            </td>
                                        </tr>
                                    ) : (
                                        logs.map((log, i) => {
                                            const badgeColor =
                                                log.type === "escrow"
                                                    ? T.gold
                                                    : log.type === "kyb"
                                                    ? T.emerald
                                                    : log.type === "broadcast"
                                                    ? T.cyan
                                                    : T.amber;
                                            return (
                                                <tr key={i} style={{ borderBottom: i === logs.length - 1 ? "none" : `1px solid ${T.border}` }}>
                                                    <td style={{ padding: "14px 18px", fontFamily: "monospace", fontSize: 11, color: T.textSub, whiteSpace: "nowrap" }}>
                                                        {new Date(log.timestamp).toLocaleString("en-IN")}
                                                    </td>
                                                    <td style={{ padding: "14px 18px", fontWeight: 600, color: "#ffffff", fontSize: 13 }}>
                                                        {log.event}
                                                    </td>
                                                    <td style={{ padding: "14px 18px", fontSize: 12, color: T.text }}>
                                                        {log.operator}
                                                    </td>
                                                    <td style={{ padding: "14px 18px", fontFamily: "monospace", fontSize: 11, color: T.gold }}>
                                                        {log.target}
                                                    </td>
                                                    <td style={{ padding: "14px 18px", textAlign: "right" }}>
                                                        <span
                                                            style={{
                                                                fontSize: 9,
                                                                fontFamily: "monospace",
                                                                fontWeight: 700,
                                                                textTransform: "uppercase",
                                                                letterSpacing: "0.06em",
                                                                background: `${badgeColor}14`,
                                                                color: badgeColor,
                                                                border: `1px solid ${badgeColor}35`,
                                                                padding: "2px 7px",
                                                            }}
                                                        >
                                                            {log.type}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </GlassCard>
                </div>

            </div>
        </AdminLayout>
    );
}

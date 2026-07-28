"use client";
import React, { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { ClipboardList, Download, ArrowUpRight, CheckCircle2, AlertTriangle, AlertCircle } from "lucide-react";
import { toast } from "@/components/ui/Toast";

const T = {
    gold: "#f5c563",
    rose: "#f87171",
    emerald: "#4ade80",
    cyan: "#7de8e8",
    textSub: "#a09b90",
    border: "rgba(255,255,255,0.06)"
};

const AUDIT_LOGS = [
    { timestamp: "2026-06-27T12:44:20Z", event: "Admin Panel initialized", operator: "Gourav Admin", target: "admin-panel-microservice", type: "system" },
    { timestamp: "2026-06-27T11:15:02Z", event: "Application Approved", operator: "Gourav Admin", target: "OYO Rooms (Equity Round)", type: "compliance" },
    { timestamp: "2026-06-27T10:30:11Z", event: "Vetting Badge Toggled", operator: "Gourav Admin", target: "Radhika Gupta (Mentor)", type: "user_mgmt" },
    { timestamp: "2026-06-27T08:12:45Z", event: "Platform Settings Updated", operator: "Gourav Admin", target: "Razorpay Sandbox Client Config", type: "settings" },
    { timestamp: "2026-06-26T18:22:10Z", event: "Pledge Confirmed", operator: "Kunal Shah", target: "boAt Lifestyle (₹10,00,000)", type: "finance" },
    { timestamp: "2026-06-26T15:45:00Z", event: "KYB Check Passed", operator: "System", target: "boAt Lifestyle (Legal entity)", type: "compliance" }
];

export default function ReportsPage() {
    const [logs, setLogs] = useState(AUDIT_LOGS);

    const handleExport = (reportName: string) => {
        toast("success", "Export Started", `Generating CSV report for ${reportName}...`);
    };

    return (
        <AdminLayout>
            <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", flexDirection: "column", gap: 32 }}>
                
                {/* Page Header */}
                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 20 }}>
                    <h1 style={{ fontFamily: "Outfit, sans-serif", fontSize: 28, fontWeight: 800, color: "#f0ede6", margin: 0 }}>
                        Reports & Audit Log
                    </h1>
                    <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 8, letterSpacing: "0.06em" }}>
                        Operator audit logs · Finance ledger exports · Platform telemetry
                    </p>
                </div>

                {/* Report Generation Section */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20 }}>
                    <GlassCard glow="none">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                            <div>
                                <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#ffffff" }}>Finance & Pledges</h3>
                                <p style={{ fontSize: 11, color: T.textSub, margin: "4px 0 0" }}>Ledger of LPs pledges, transaction fees, and capture states</p>
                            </div>
                        </div>
                        <button
                            onClick={() => handleExport("Finance and Pledges Ledger")}
                            style={{
                                width: "100%",
                                background: "rgba(245, 197, 99, 0.1)",
                                border: "1px solid rgba(245, 197, 99, 0.25)",
                                color: T.gold,
                                padding: "10px",
                                borderRadius: "8px",
                                fontSize: 12,
                                fontWeight: 700,
                                fontFamily: "monospace",
                                textTransform: "uppercase",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 8,
                                cursor: "pointer",
                                marginTop: "auto"
                            }}
                        >
                            <Download size={14} /> Export CSV
                        </button>
                    </GlassCard>

                    <GlassCard glow="none">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                            <div>
                                <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#ffffff" }}>Compliance History</h3>
                                <p style={{ fontSize: 11, color: T.textSub, margin: "4px 0 0" }}>Audit log of venture reviews, KYB filings, and notes</p>
                            </div>
                        </div>
                        <button
                            onClick={() => handleExport("Venture Compliance Logs")}
                            style={{
                                width: "100%",
                                background: "rgba(245, 197, 99, 0.1)",
                                border: "1px solid rgba(245, 197, 99, 0.25)",
                                color: T.gold,
                                padding: "10px",
                                borderRadius: "8px",
                                fontSize: 12,
                                fontWeight: 700,
                                fontFamily: "monospace",
                                textTransform: "uppercase",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 8,
                                cursor: "pointer"
                            }}
                        >
                            <Download size={14} /> Export CSV
                        </button>
                    </GlassCard>

                    <GlassCard glow="none">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                            <div>
                                <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#ffffff" }}>User Registry</h3>
                                <p style={{ fontSize: 11, color: T.textSub, margin: "4px 0 0" }}>All registered accounts, accreditation checks, and logins</p>
                            </div>
                        </div>
                        <button
                            onClick={() => handleExport("Platform User Registry")}
                            style={{
                                width: "100%",
                                background: "rgba(245, 197, 99, 0.1)",
                                border: "1px solid rgba(245, 197, 99, 0.25)",
                                color: T.gold,
                                padding: "10px",
                                borderRadius: "8px",
                                fontSize: 12,
                                fontWeight: 700,
                                fontFamily: "monospace",
                                textTransform: "uppercase",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 8,
                                cursor: "pointer"
                            }}
                        >
                            <Download size={14} /> Export CSV
                        </button>
                    </GlassCard>
                </div>

                {/* Audit Logs Trail */}
                <div>
                    <h2 style={{ fontSize: 14, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: T.textSub, marginBottom: 16, fontFamily: "monospace" }}>
                        Active Operator Audit Trail
                    </h2>

                    <GlassCard style={{ padding: 0 }}>
                        <div style={{ overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                                <thead>
                                    <tr style={{ borderBottom: `1px solid ${T.border}`, background: "rgba(255,255,255,0.01)" }}>
                                        <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Timestamp</th>
                                        <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Event</th>
                                        <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Operator</th>
                                        <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Target</th>
                                        <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase", textAlign: "right" }}>Type</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {logs.map((log, i) => (
                                        <tr key={i} style={{ borderBottom: i === logs.length - 1 ? "none" : `1px solid ${T.border}` }}>
                                            <td style={{ padding: "16px 20px", fontFamily: "monospace", fontSize: 11, color: T.textSub }}>
                                                {new Date(log.timestamp).toLocaleString("en-IN")}
                                            </td>
                                            <td style={{ padding: "16px 20px", fontWeight: 600, color: "#ffffff", fontSize: 13 }}>
                                                {log.event}
                                            </td>
                                            <td style={{ padding: "16px 20px", fontSize: 13, color: "#f0ede6" }}>
                                                {log.operator}
                                            </td>
                                            <td style={{ padding: "16px 20px", fontFamily: "monospace", fontSize: 12, color: T.gold }}>
                                                {log.target}
                                            </td>
                                            <td style={{ padding: "16px 20px", textAlign: "right" }}>
                                                <span style={{
                                                    fontSize: 9,
                                                    fontFamily: "monospace",
                                                    fontWeight: 700,
                                                    textTransform: "uppercase",
                                                    letterSpacing: "0.06em",
                                                    background: log.type === "system" ? "rgba(125,232,232,0.08)" : log.type === "compliance" ? "rgba(74,222,128,0.08)" : "rgba(255,255,255,0.03)",
                                                    color: log.type === "system" ? T.cyan : log.type === "compliance" ? T.emerald : T.textSub,
                                                    border: `1px solid ${log.type === "system" ? "rgba(125,232,232,0.2)" : log.type === "compliance" ? "rgba(74,222,128,0.2)" : "rgba(255,255,255,0.06)"}`,
                                                    padding: "2px 6px"
                                                }}>
                                                    {log.type}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </GlassCard>
                </div>

            </div>
        </AdminLayout>
    );
}

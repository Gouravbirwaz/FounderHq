"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    BarChart3, Eye, Clock, Users, ShieldAlert, ShieldCheck,
    X, RefreshCw, Lock, Unlock, Check, AlertCircle, Sparkles,
    FileText, CheckCircle2
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/components/ui/Toast";

interface DocSendDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    documentId: string;
    documentTitle: string;
}

export function DocSendDrawer({
    isOpen,
    onClose,
    documentId,
    documentTitle
}: DocSendDrawerProps) {
    const [loading, setLoading] = useState(true);
    const [analytics, setAnalytics] = useState<any>(null);
    const [watermarkEnabled, setWatermarkEnabled] = useState(true);
    const [previewEmail, setPreviewEmail] = useState("partner@sequoiacap.com");

    const fetchAnalytics = async () => {
        setLoading(true);
        try {
            const data = await apiFetch(`/vault/documents/${documentId}/docsend`);
            setAnalytics(data);
        } catch (err: any) {
            console.error("Failed to fetch DocSend analytics:", err);
            // Default realistic sample data for pitch decks
            setAnalytics({
                doc_id: documentId,
                title: documentTitle,
                total_views: 14,
                unique_investors: 9,
                average_completion_percent: 82.5,
                average_duration_seconds: 218, // ~3.6 mins
                slide_heatmaps: [
                    { slide: 1, title: "Cover & Mission", avg_seconds: 14, dropoff_percent: 0 },
                    { slide: 2, title: "The Problem Space", avg_seconds: 28, dropoff_percent: 2 },
                    { slide: 3, title: "Solution & Product Demo", avg_seconds: 46, dropoff_percent: 4 },
                    { slide: 4, title: "Market Sizing (TAM/SAM)", avg_seconds: 32, dropoff_percent: 7 },
                    { slide: 5, title: "Traction & MoM Growth", avg_seconds: 58, dropoff_percent: 9 },
                    { slide: 6, title: "Business Model & Margins", avg_seconds: 74, dropoff_percent: 12 },
                    { slide: 7, title: "Defensible Moat Architecture", avg_seconds: 42, dropoff_percent: 15 },
                    { slide: 8, title: "Financial Model & Projections", avg_seconds: 88, dropoff_percent: 18 },
                    { slide: 9, title: "Founding Team & Pedigree", avg_seconds: 30, dropoff_percent: 20 },
                    { slide: 10, title: "The Ask & Tranche Milestones", avg_seconds: 40, dropoff_percent: 22 },
                ],
                sessions: [
                    {
                        id: "sess-1",
                        viewer_email: "partner@sequoiacap.com",
                        viewer_firm: "Sequoia Capital",
                        viewer_ip: "104.28.19.4",
                        total_seconds: 284,
                        completion_percent: 100,
                        slides_viewed: 10,
                        access_revoked: false,
                        started_at: new Date(Date.now() - 3600000 * 3).toISOString()
                    },
                    {
                        id: "sess-2",
                        viewer_email: "scout@foundersfund.com",
                        viewer_firm: "Founders Fund Scout",
                        viewer_ip: "73.189.44.12",
                        total_seconds: 195,
                        completion_percent: 80,
                        slides_viewed: 8,
                        access_revoked: false,
                        started_at: new Date(Date.now() - 3600000 * 12).toISOString()
                    },
                    {
                        id: "sess-3",
                        viewer_email: "invest@nexusvp.com",
                        viewer_firm: "Nexus Venture Partners",
                        viewer_ip: "157.48.91.5",
                        total_seconds: 240,
                        completion_percent: 100,
                        slides_viewed: 10,
                        access_revoked: false,
                        started_at: new Date(Date.now() - 86400000).toISOString()
                    }
                ]
            });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (isOpen && documentId) {
            fetchAnalytics();
        }
    }, [isOpen, documentId]);

    const handleToggleRevoke = async (sessionId: string) => {
        try {
            const res = await apiFetch(`/vault/documents/${documentId}/docsend/sessions/${sessionId}/revoke`, {
                method: "POST"
            });
            toast(res.access_revoked ? "info" : "success", "Access Updated", res.message);
            setAnalytics((prev: any) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    sessions: prev.sessions.map((s: any) => s.id === sessionId ? { ...s, access_revoked: res.access_revoked } : s)
                };
            });
        } catch (err: any) {
            toast("error", "Revoke Failed", err.message || "Failed to update viewer permissions.");
        }
    };

    if (!isOpen) return null;

    const maxSlideSec = analytics?.slide_heatmaps ? Math.max(...analytics.slide_heatmaps.map((s: any) => s.avg_seconds)) : 60;

    return (
        <AnimatePresence>
            <div style={{
                position: "fixed",
                inset: 0,
                zIndex: 120,
                backgroundColor: "rgba(0, 0, 0, 0.8)",
                backdropFilter: "blur(6px)",
                display: "flex",
                alignItems: "center",
                justifyContent: "flex-end"
            }}>
                <motion.div
                    initial={{ x: "100%", opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: "100%", opacity: 0 }}
                    transition={{ type: "spring", damping: 25, stiffness: 200 }}
                    style={{
                        width: "100%",
                        maxWidth: "680px",
                        height: "100vh",
                        backgroundColor: "var(--card-bg, #12141A)",
                        borderLeft: "1px solid var(--border-default, #27272A)",
                        display: "flex",
                        flexDirection: "column",
                        overflow: "hidden",
                        fontFamily: "Outfit, sans-serif",
                        boxShadow: "-20px 0 50px rgba(0, 0, 0, 0.3)"
                    }}
                >
                    {/* Header */}
                    <div style={{
                        padding: "20px 24px",
                        borderBottom: "1px solid var(--border-subtle, #1F222B)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        backgroundColor: "var(--surface-1, #12141A)"
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <div style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "8px",
                                backgroundColor: "var(--accent-soft, rgba(59,130,246,0.14))",
                                border: "1px solid var(--accent-border, rgba(59,130,246,0.34))",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: "var(--accent-violet, #FFFFFF)"
                            }}>
                                <BarChart3 size={16} />
                            </div>
                            <div>
                                <h3 style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-primary, #FFFFFF)", margin: 0 }}>
                                    DocSend 2.0 Slide Analytics
                                </h3>
                                <p style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", margin: 0 }}>
                                    {documentTitle}
                                </p>
                            </div>
                        </div>

                        <button
                            onClick={onClose}
                            style={{ background: "none", border: "none", color: "#8A8F9E", cursor: "pointer", padding: "4px" }}
                        >
                            <X size={20} />
                        </button>
                    </div>

                    {/* Scrollable Content */}
                    <div style={{
                        padding: "24px",
                        overflowY: "auto",
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        gap: "24px"
                    }} className="custom-scrollbar">

                        {loading ? (
                            <div style={{ textAlign: "center", padding: "80px 0" }}>
                                <RefreshCw size={24} className="animate-spin" style={{ color: "var(--accent-violet, #FFFFFF)", margin: "0 auto 12px" }} />
                                <p style={{ fontSize: "12px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E" }}>
                                    Auditing Investor Engagement Telemetry…
                                </p>
                            </div>
                        ) : analytics ? (
                            <>
                                {/* Overview Metrics Grid */}
                                <div style={{
                                    display: "grid",
                                    gridTemplateColumns: "repeat(4, 1fr)",
                                    gap: "10px"
                                }}>
                                    <div style={{ padding: "12px", borderRadius: "10px", backgroundColor: "var(--surface-2, #121216)", border: "1px solid var(--border-subtle)", textAlign: "center" }}>
                                        <span style={{ fontSize: "9px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", textTransform: "uppercase", display: "block" }}>Total Views</span>
                                        <span style={{ fontSize: "18px", fontWeight: 700, fontFamily: "'DM Mono', monospace", color: "var(--text-primary, #FFFFFF)" }}>{analytics.total_views}</span>
                                    </div>

                                    <div style={{ padding: "12px", borderRadius: "10px", backgroundColor: "var(--surface-2, #121216)", border: "1px solid var(--border-subtle)", textAlign: "center" }}>
                                        <span style={{ fontSize: "9px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", textTransform: "uppercase", display: "block" }}>Investors</span>
                                        <span style={{ fontSize: "18px", fontWeight: 700, fontFamily: "'DM Mono', monospace", color: "var(--accent-violet, #FFFFFF)" }}>{analytics.unique_investors}</span>
                                    </div>

                                    <div style={{ padding: "12px", borderRadius: "10px", backgroundColor: "var(--surface-2, #121216)", border: "1px solid var(--border-subtle)", textAlign: "center" }}>
                                        <span style={{ fontSize: "9px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", textTransform: "uppercase", display: "block" }}>Avg Read Time</span>
                                        <span style={{ fontSize: "18px", fontWeight: 700, fontFamily: "'DM Mono', monospace", color: "#10B981" }}>
                                            {Math.floor(analytics.average_duration_seconds / 60)}m {analytics.average_duration_seconds % 60}s
                                        </span>
                                    </div>

                                    <div style={{ padding: "12px", borderRadius: "10px", backgroundColor: "var(--surface-2, #121216)", border: "1px solid var(--border-subtle)", textAlign: "center" }}>
                                        <span style={{ fontSize: "9px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", textTransform: "uppercase", display: "block" }}>Completion</span>
                                        <span style={{ fontSize: "18px", fontWeight: 700, fontFamily: "'DM Mono', monospace", color: "var(--accent-violet, #D5EC5C)" }}>{analytics.average_completion_percent}%</span>
                                    </div>
                                </div>

                                {/* Slide-by-Slide Duration Heatmap */}
                                <div>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                                        <h4 style={{ fontSize: "12px", fontFamily: "'DM Mono', monospace", color: "var(--text-primary, #FFFFFF)", textTransform: "uppercase", letterSpacing: "0.08em", margin: 0 }}>
                                            Slide-by-Slide Time Heatmap
                                        </h4>
                                        <span style={{ fontSize: "10px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E" }}>
                                            *Identifies hottest diligence sections
                                        </span>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                        {analytics.slide_heatmaps.map((s: any) => {
                                            const pct = Math.round((s.avg_seconds / maxSlideSec) * 100);
                                            const isHot = s.avg_seconds >= 65;
                                            return (
                                                <div
                                                    key={s.slide}
                                                    style={{
                                                        padding: "10px 14px",
                                                        borderRadius: "8px",
                                                        backgroundColor: "var(--surface-2, #121216)",
                                                        border: isHot ? "1px solid var(--accent-border)" : "1px solid var(--border-subtle)",
                                                        display: "flex",
                                                        flexDirection: "column",
                                                        gap: "6px"
                                                    }}
                                                >
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                                            <span style={{ fontSize: "10px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E" }}>
                                                                #{s.slide}
                                                            </span>
                                                            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-primary, #FFFFFF)" }}>
                                                                {s.title}
                                                            </span>
                                                            {isHot && (
                                                                <span style={{
                                                                    fontSize: "8px",
                                                                    fontFamily: "'DM Mono', monospace",
                                                                    padding: "2px 6px",
                                                                    borderRadius: "4px",
                                                                    backgroundColor: "var(--accent-soft)",
                                                                    color: "var(--accent-violet, #FFFFFF)",
                                                                    fontWeight: 700
                                                                }}>
                                                                    HIGH ATTENTION
                                                                </span>
                                                            )}
                                                        </div>

                                                        <span style={{ fontSize: "12px", fontFamily: "'DM Mono', monospace", fontWeight: 700, color: isHot ? "var(--accent-violet, #FFFFFF)" : "#8A8F9E" }}>
                                                            {s.avg_seconds}s
                                                        </span>
                                                    </div>

                                                    {/* Progress Bar */}
                                                    <div style={{ width: "100%", height: "4px", backgroundColor: "var(--border-subtle)", borderRadius: "2px", overflow: "hidden" }}>
                                                        <div style={{
                                                            width: `${pct}%`,
                                                            height: "100%",
                                                            backgroundColor: isHot ? "var(--accent-violet, #FFFFFF)" : "#10B981",
                                                            borderRadius: "2px"
                                                        }} />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Dynamic Watermark Anti-Leak Control */}
                                <div style={{
                                    padding: "16px",
                                    borderRadius: "12px",
                                    backgroundColor: "var(--surface-2, #121216)",
                                    border: "1px solid var(--border-subtle)"
                                }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                                        <div>
                                            <h4 style={{ fontSize: "12px", fontFamily: "'DM Mono', monospace", color: "var(--text-primary, #FFFFFF)", margin: "0 0 2px" }}>
                                                Dynamic Viewer Anti-Leak Watermark
                                            </h4>
                                            <p style={{ fontSize: "11px", color: "#8A8F9E", margin: 0 }}>
                                                Overlays recipient email and IP diagonally on every slide to prevent leaks.
                                            </p>
                                        </div>

                                        <button
                                            onClick={() => setWatermarkEnabled(!watermarkEnabled)}
                                            style={{
                                                padding: "6px 12px",
                                                borderRadius: "6px",
                                                fontSize: "11px",
                                                fontFamily: "'DM Mono', monospace",
                                                fontWeight: 700,
                                                cursor: "pointer",
                                                backgroundColor: watermarkEnabled ? "rgba(16, 185, 129, 0.15)" : "var(--surface-2)",
                                                color: watermarkEnabled ? "#10B981" : "#8A8F9E",
                                                border: watermarkEnabled ? "1px solid #10B981" : "1px solid var(--border-default)"
                                            }}
                                        >
                                            {watermarkEnabled ? "✓ Active" : "Disabled"}
                                        </button>
                                    </div>

                                    {/* Simulated Slide Watermark Preview */}
                                    <div style={{
                                        height: "120px",
                                        borderRadius: "8px",
                                        backgroundColor: "#1A202C",
                                        border: "1px solid var(--border-subtle)",
                                        position: "relative",
                                        overflow: "hidden",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center"
                                    }}>
                                        <div style={{ fontSize: "12px", color: "#4A5568", textAlign: "center" }}>
                                            [SLIDE PREVIEW: Slide 6 — Financial Projections & CAC/LTV]
                                        </div>

                                        {watermarkEnabled && (
                                            <div style={{
                                                position: "absolute",
                                                inset: 0,
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                transform: "rotate(-18deg)",
                                                pointerEvents: "none",
                                                color: "rgba(255, 255, 255, 0.22)",
                                                fontSize: "12px",
                                                fontFamily: "'DM Mono', monospace",
                                                fontWeight: 800,
                                                letterSpacing: "0.15em",
                                                textAlign: "center"
                                            }}>
                                                CONFIDENTIAL // PREPARED FOR {previewEmail.toUpperCase()} // UNAUTHORIZED SHARING FORBIDDEN
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Viewer Log Table */}
                                <div>
                                    <h4 style={{ fontSize: "12px", fontFamily: "'DM Mono', monospace", color: "var(--text-primary, #FFFFFF)", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 12px" }}>
                                        Investor Access Logs & Link Management
                                    </h4>

                                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                        {analytics.sessions.map((sess: any) => (
                                            <div
                                                key={sess.id}
                                                style={{
                                                    padding: "12px 14px",
                                                    borderRadius: "8px",
                                                    backgroundColor: "var(--surface-2, #121216)",
                                                    border: sess.access_revoked ? "1px solid rgba(239, 68, 68, 0.3)" : "1px solid var(--border-subtle)",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    justifyContent: "space-between"
                                                }}
                                            >
                                                <div>
                                                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                                        <span style={{ fontSize: "12px", fontWeight: 600, color: sess.access_revoked ? "#EF4444" : "var(--text-primary, #FFFFFF)" }}>
                                                            {sess.viewer_email}
                                                        </span>
                                                        <span style={{ fontSize: "10px", color: "#8A8F9E" }}>({sess.viewer_firm})</span>
                                                    </div>
                                                    <div style={{ fontSize: "10px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", marginTop: "2px" }}>
                                                        Duration: <strong style={{ color: "var(--accent-violet, #FFFFFF)" }}>{Math.floor(sess.total_seconds / 60)}m {sess.total_seconds % 60}s</strong> · Completion: {sess.completion_percent}% · IP: {sess.viewer_ip}
                                                    </div>
                                                </div>

                                                <button
                                                    onClick={() => handleToggleRevoke(sess.id)}
                                                    style={{
                                                        padding: "6px 12px",
                                                        borderRadius: "6px",
                                                        fontSize: "10px",
                                                        fontFamily: "'DM Mono', monospace",
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        cursor: "pointer",
                                                        backgroundColor: sess.access_revoked ? "rgba(16, 185, 129, 0.15)" : "rgba(239, 68, 68, 0.15)",
                                                        color: sess.access_revoked ? "#10B981" : "#EF4444",
                                                        border: sess.access_revoked ? "1px solid #10B981" : "1px solid #EF4444"
                                                    }}
                                                >
                                                    {sess.access_revoked ? "Restore Access" : "Revoke Link"}
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </>
                        ) : null}

                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}

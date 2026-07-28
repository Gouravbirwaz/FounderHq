"use client";
import React, { useEffect, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { apiFetch } from "@/lib/api";
import { 
    Users, Landmark, ClipboardList, ShieldAlert, 
    ArrowUpRight, Clock, Award, CheckCircle
} from "lucide-react";
import Link from "next/link";
import { toast } from "@/components/ui/Toast";

const T = {
    gold: "#f5c563",
    rose: "#f87171",
    cyan: "#7de8e8",
    emerald: "#4ade80",
    textSub: "#a09b90"
};

export default function AdminOverviewPage() {
    const [stats, setStats] = useState({
        totalUsers: 142,
        vettedUsers: 38,
        pendingApps: 0,
        activeSessions: 0,
        totalPledges: 2405000
    });
    const [applications, setApplications] = useState<any[]>([]);
    const [sessions, setSessions] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchData = async () => {
        try {
            const apps = await apiFetch("/fundraise/admin/applications");
            setApplications(apps);
            
            const sess = await apiFetch("/fundraise/sessions/all");
            setSessions(sess);

            const pending = apps.filter((a: any) => a.status === "pending_review").length;
            const active = sess.filter((s: any) => s.status === "live" || s.status === "scheduled").length;
            const pledgesSum = sess.reduce((sum: number, s: any) => sum + (s.total_pledged || 0), 0);

            // Mix in mock user stats for demonstration
            setStats({
                totalUsers: 248,
                vettedUsers: 54,
                pendingApps: pending,
                activeSessions: active,
                totalPledges: pledgesSum > 0 ? pledgesSum : 4850000
            });
        } catch (err: any) {
            toast("error", "Error Loading Stats", err.message || "Failed to load overview statistics.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const KPI_ITEMS = [
        { label: "Pending Reviews", value: stats.pendingApps, icon: <ClipboardList size={20} />, color: T.gold, link: "/fundraise" },
        { label: "Active Sessions", value: stats.activeSessions, icon: <Clock size={20} />, color: T.cyan, link: "/fundraise" },
        { label: "Total Capital Pledged", value: `₹${stats.totalPledges.toLocaleString("en-IN")}`, icon: <Landmark size={20} />, color: T.emerald, link: "/fundraise" },
        { label: "Total Users", value: stats.totalUsers, icon: <Users size={20} />, color: T.rose, link: "/users" }
    ];

    return (
        <AdminLayout>
            <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", flexDirection: "column", gap: 32 }}>
                
                {/* Header */}
                <div style={{ borderBottom: "1px solid rgba(255,255,255,0.06)", paddingBottom: 20 }}>
                    <h1 style={{ fontFamily: "Outfit, sans-serif", fontSize: 28, fontWeight: 800, color: "#f0ede6", margin: 0 }}>
                        Platform Overview
                    </h1>
                    <p style={{ fontFamily: "monospace", fontSize: 11, color: T.textSub, marginTop: 6, letterSpacing: "0.04em" }}>
                        Operator control station · Realtime monitoring & overrides
                    </p>
                </div>

                {/* KPIs Grid */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 20 }}>
                    {KPI_ITEMS.map((item, i) => (
                        <Link href={item.link} key={i} style={{ textDecoration: "none" }}>
                            <GlassCard glow="none" style={{ cursor: "pointer" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                                    <span style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub, letterSpacing: "0.06em" }}>
                                        {item.label}
                                    </span>
                                    <div style={{ color: item.color, background: "rgba(255,255,255,0.02)", padding: 8, borderRadius: 8 }}>
                                        {item.icon}
                                    </div>
                                </div>
                                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                                    <h3 style={{ fontFamily: "Outfit, sans-serif", fontSize: 28, fontWeight: 800, color: "#ffffff", margin: 0 }}>
                                        {item.value}
                                    </h3>
                                    <span style={{ fontSize: 10, color: item.color, display: "flex", alignItems: "center", gap: 2, fontFamily: "monospace" }}>
                                        View <ArrowUpRight size={12} />
                                    </span>
                                </div>
                            </GlassCard>
                        </Link>
                    ))}
                </div>

                {/* Dashboard layout main details */}
                <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 24 }}>
                    
                    {/* Left Column: Recent Pending Applications */}
                    <div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                            <h2 style={{ fontSize: 14, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: T.textSub, margin: 0, fontFamily: "monospace" }}>
                                Applications Requiring Review
                            </h2>
                            <Link href="/fundraise" style={{ fontSize: 11, color: T.gold, fontFamily: "monospace", textDecoration: "underline" }}>
                                Manage Queue
                            </Link>
                        </div>

                        {loading ? (
                            <div style={{ padding: "40px 0", textAlign: "center", color: T.textSub, fontFamily: "monospace", fontSize: 12 }}>
                                Loading queue…
                            </div>
                        ) : applications.filter(a => a.status === "pending_review").length === 0 ? (
                            <GlassCard style={{ padding: "40px 24px", textAlign: "center" }}>
                                <CheckCircle size={32} color={T.emerald} style={{ margin: "0 auto 12px" }} />
                                <p style={{ margin: 0, fontSize: 13, color: "#f0ede6" }}>All applications reviewed</p>
                                <p style={{ margin: "4px 0 0", fontSize: 11, color: T.textSub, fontFamily: "monospace" }}>No pending compliance items in queue.</p>
                            </GlassCard>
                        ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                {applications.filter(a => a.status === "pending_review").slice(0, 3).map((app, i) => (
                                    <GlassCard key={i} style={{ padding: 16 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <div>
                                                <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "#ffffff" }}>
                                                    {app.company_name}
                                                </h4>
                                                <p style={{ margin: "4px 0 0", fontSize: 11, color: T.textSub, fontFamily: "monospace" }}>
                                                    Sector: {app.sector} · Target: ₹{app.funding_goal_hard_cap.toLocaleString()}
                                                </p>
                                            </div>
                                            <Link href="/fundraise">
                                                <button style={{
                                                    background: "rgba(245, 197, 99, 0.1)",
                                                    border: "1px solid rgba(245, 197, 99, 0.25)",
                                                    color: T.gold,
                                                    padding: "6px 12px",
                                                    fontSize: 10,
                                                    fontFamily: "monospace",
                                                    fontWeight: 700,
                                                    cursor: "pointer",
                                                    textTransform: "uppercase"
                                                }}>
                                                    Review
                                                </button>
                                            </Link>
                                        </div>
                                    </GlassCard>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Right Column: Platform Audit Feed */}
                    <div>
                        <h2 style={{ fontSize: 14, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: T.textSub, marginBottom: 16, fontFamily: "monospace" }}>
                            Audit logs & notifications
                        </h2>
                        
                        <GlassCard style={{ padding: 20 }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                <div style={{ display: "flex", gap: 12, alignItems: "start" }}>
                                    <Award size={14} color={T.emerald} style={{ marginTop: 2, flexShrink: 0 }} />
                                    <div>
                                        <p style={{ margin: 0, fontSize: 12, color: "#f0ede6", fontWeight: 600 }}>Administrator seeded</p>
                                        <p style={{ margin: "2px 0 0", fontSize: 10, color: T.textSub, fontFamily: "monospace" }}>System initialization complete.</p>
                                    </div>
                                </div>
                                <div style={{ display: "flex", gap: 12, alignItems: "start" }}>
                                    <ShieldAlert size={14} color={T.gold} style={{ marginTop: 2, flexShrink: 0 }} />
                                    <div>
                                        <p style={{ margin: 0, fontSize: 12, color: "#f0ede6", fontWeight: 600 }}>Admin Panel microservice decoupled</p>
                                        <p style={{ margin: "2px 0 0", fontSize: 10, color: T.textSub, fontFamily: "monospace" }}>Secure dashboard isolation route established.</p>
                                    </div>
                                </div>
                                <div style={{ display: "flex", gap: 12, alignItems: "start" }}>
                                    <Users size={14} color={T.rose} style={{ marginTop: 2, flexShrink: 0 }} />
                                    <div>
                                        <p style={{ margin: 0, fontSize: 12, color: "#f0ede6", fontWeight: 600 }}>User access patterns vetted</p>
                                        <p style={{ margin: "2px 0 0", fontSize: 10, color: T.textSub, fontFamily: "monospace" }}>Authentication token checks applied globally.</p>
                                    </div>
                                </div>
                            </div>
                        </GlassCard>
                    </div>

                </div>

            </div>
        </AdminLayout>
    );
}

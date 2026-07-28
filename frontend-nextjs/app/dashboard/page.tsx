"use client";
import React, { useState, useEffect } from "react";
import {
    Activity,
    CheckSquare,
    Square,
    Trash2,
    Newspaper,
    Coins,
    ArrowRight,
    TrendingUp,
    TrendingDown,
    Plus,
    Clock,
    Loader2,
    Users,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast, ToastProvider } from "@/components/ui/Toast";

// ─── Design Tokens (matches prospects/page.tsx) ──────────────────────────────
const T = {
    gold:       "#F5C563",
    goldMuted:  "#F5C56318",
    goldBorder: "#F5C56335",
    up:         "#5BAF85",
    upBg:       "rgba(91,175,133,0.08)",
    warn:       "#C4A03A",
    warnBg:     "rgba(196,160,58,0.08)",
    neutral:    "#6B7280",
    neutralBg:  "rgba(107,114,128,0.08)",
    text:       "var(--text-primary, #F0EDE6)",
    textMuted:  "var(--text-secondary, #8A8F9E)",
    textDim:    "var(--text-tertiary, #4D5265)",
    border:     "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:    "var(--surface-1, #10141F)",
    card:       "var(--card-bg, #0E1219)",
    mono:       "'DM Mono', monospace",
};

// ─── Types ────────────────────────────────────────────────────────────────────
interface ScheduleItem {
    id: string;
    title: string;
    time: string;
    is_completed: boolean;
}

interface MarketTickerData {
    price: number;
    change: number;
    change_pct: number;
    direction: "up" | "down";
    name?: string;
    category?: string;
}

// ─── Shared Primitives ────────────────────────────────────────────────────────
function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
    return (
        <div style={{
            backgroundColor: T.card,
            border: `1px solid ${T.border}`,
            ...style,
        }}>
            {children}
        </div>
    );
}

function CardHeader({ label, action }: { label: string; action?: React.ReactNode }) {
    return (
        <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 20px",
            borderBottom: `1px solid ${T.border}`,
        }}>
            <p style={{
                fontFamily: T.mono,
                fontSize: "10px",
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: T.textMuted,
                margin: 0,
            }}>
                {label}
            </p>
            {action}
        </div>
    );
}

function ViewAllBtn({ onClick }: { onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "11px",
                fontWeight: 600,
                color: T.gold,
                background: "none",
                border: "none",
                cursor: "pointer",
                fontFamily: T.mono,
                letterSpacing: "0.01em",
            }}
        >
            View all <ArrowRight size={11} />
        </button>
    );
}

function PctBadge({ pct }: { pct: number }) {
    const up = pct >= 0;
    const color = up ? T.up : "#C46A6A";
    const bg = up ? T.upBg : "rgba(196,106,106,0.08)";
    return (
        <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "2px",
            padding: "2px 7px",
            border: `1px solid ${color}28`,
            fontSize: "10px",
            fontWeight: 700,
            backgroundColor: bg,
            color: color,
            fontVariantNumeric: "tabular-nums",
            fontFamily: T.mono,
        }}>
            {up ? <TrendingUp size={9} /> : <TrendingDown size={9} />}
            {up ? "+" : ""}{Math.abs(pct).toFixed(2)}%
        </span>
    );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function Dashboard() {
    const { user }  = useAuth();
    const router    = useRouter();
    const [loading, setLoading] = useState(true);

    const [schedules,      setSchedules]      = useState<ScheduleItem[]>([]);
    const [sentiment,      setSentiment]      = useState<{ score: number; label: string; advice: string } | null>(null);
    const [marketSnapshot, setMarketSnapshot] = useState<Record<string, MarketTickerData>>({});
    const [news,           setNews]           = useState<any[]>([]);
    const [myCampaign,     setMyCampaign]     = useState<any>(null);
    const [myPoc,          setMyPoc]          = useState<any>(null);
    const [matches,        setMatches]        = useState<any[]>([]);

    const [newSchedTitle,      setNewSchedTitle]      = useState("");
    const [newSchedTime,       setNewSchedTime]       = useState("");
    const [submittingSchedule, setSubmittingSchedule] = useState(false);

    const [currentTime, setCurrentTime] = useState(new Date());
    useEffect(() => {
        const t = setInterval(() => setCurrentTime(new Date()), 60000);
        return () => clearInterval(t);
    }, []);

    const fetchData = async () => {
        try {
            try { const d = await apiFetch("/schedule/");         setSchedules(d); }               catch {}
            try { const d = await apiFetch("/market/sentiment");  setSentiment(d); }                catch {}
            try { const d = await apiFetch("/market/snapshot");   setMarketSnapshot(d); }           catch {}
            try { const d = await apiFetch("/market/news");       setNews(d.slice(0, 4)); }         catch {}
            try {
                const d = await apiFetch("/funding/campaigns");
                setMyCampaign(d.find((c: any) => c.owner_id === String(user?.id)) || null);
            } catch {}
            try {
                const d = await apiFetch("/pocs/");
                setMyPoc(d.find((p: any) => p.author_id === String(user?.id)) || null);
            } catch {}
            try {
                const d = await apiFetch("/auth/matches");
                setMatches(d || []);
            } catch {}
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
        const interval = setInterval(async () => {
            try { const d = await apiFetch("/market/snapshot"); setMarketSnapshot(d); } catch {}
        }, 5000);
        return () => clearInterval(interval);
    }, []);

    const handleAddSchedule = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newSchedTitle.trim() || !newSchedTime.trim()) return;
        setSubmittingSchedule(true);
        try {
            await apiFetch("/schedule/", {
                method: "POST",
                body: JSON.stringify({ title: newSchedTitle.trim(), time: newSchedTime.trim() }),
            });
            setNewSchedTitle("");
            setNewSchedTime("");
            toast("success", "Task scheduled", "Added to today's agenda.");
            fetchData();
        } catch (err: any) {
            toast("error", "Failed to add task", err.message || "Something went wrong.");
        } finally {
            setSubmittingSchedule(false);
        }
    };

    const handleToggleSchedule = async (id: string) => {
        try { await apiFetch(`/schedule/${id}/toggle`, { method: "PATCH" }); fetchData(); }
        catch (err: any) { toast("error", "Update failed", err.message); }
    };

    const handleDeleteSchedule = async (id: string) => {
        try { await apiFetch(`/schedule/${id}`, { method: "DELETE" }); fetchData(); }
        catch (err: any) { toast("error", "Delete failed", err.message); }
    };

    const storedUserObj = typeof window !== "undefined"
        ? JSON.parse(localStorage.getItem("auth_user") || "{}")
        : {};
    const nameToUse = storedUserObj?.name || user?.name || "Umanath";
    const firstName = nameToUse.split(" ")[0];

    const gold   = marketSnapshot["XAU"]              || { price: 2354.20, change: 12.5,  change_pct:  0.61, direction: "up"   as const };
    const silver = marketSnapshot["XAG"]              || { price:   29.85, change: -0.15, change_pct: -0.40, direction: "down" as const };

    const equities = ["AAPL", "MSFT", "NVDA", "TSLA"].map((ticker) => ({
        ticker,
        info: marketSnapshot[ticker] || {
            price:      ticker === "AAPL" ? 299.18 : ticker === "MSFT" ? 393.74 : ticker === "NVDA" ? 207.43 : 404.75,
            change_pct: ticker === "AAPL" ? 0.93   : ticker === "MSFT" ? -1.50  : ticker === "NVDA" ? -2.36  : -1.56,
            name:       ticker === "AAPL" ? "Apple" : ticker === "MSFT" ? "Microsoft" : ticker === "NVDA" ? "Nvidia" : "Tesla",
        },
    }));

    const dateStr = currentTime.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const timeStr = currentTime.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });

    const sentimentColor = sentiment
        ? sentiment.score >= 60 ? T.up : sentiment.score >= 40 ? T.warn : "#C46A6A"
        : T.textDim;

    if (loading) {
        return (
            <DashboardLayout>
                <div style={{
                    display: "flex", minHeight: "80vh",
                    alignItems: "center", justifyContent: "center",
                }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", color: T.textDim, fontSize: "13px" }}>
                        <Loader2 size={16} style={{ color: T.gold }} className="animate-spin" />
                        Loading workspace…
                    </div>
                </div>
            </DashboardLayout>
        );
    }

    const borderLine = `1px solid ${T.border}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            {/* DM Mono font */}
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>

            <div style={{
                maxWidth: 1400,
                margin: "0 auto",
                padding: "28px 24px 80px",
                color: T.text,
            }}>
                {/* ── Page Header ──────────────────────────────────────── */}
                <div style={{
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "space-between",
                    marginBottom: "28px",
                    paddingBottom: "20px",
                    borderBottom: borderLine,
                    flexWrap: "wrap",
                    gap: "12px",
                }}>
                    <div>
                        <p style={{
                            fontFamily: T.mono,
                            fontSize: "9px", fontWeight: 700,
                            letterSpacing: "0.18em", textTransform: "uppercase",
                            color: T.gold, marginBottom: "6px",
                        }}>
                            FounderHQ · Command Center
                        </p>
                        <h1 style={{
                            fontSize: "22px", fontWeight: 600,
                            letterSpacing: "-0.02em", color: T.text,
                            lineHeight: 1.1,
                            margin: 0,
                        }}>
                            Good {currentTime.getHours() < 12 ? "morning" : currentTime.getHours() < 17 ? "afternoon" : "evening"}, {firstName}.
                        </h1>
                    </div>
                    <div style={{ textAlign: "right" }}>
                        <p style={{ fontFamily: T.mono, fontSize: "13px", fontWeight: 500, color: T.text, marginBottom: "2px", margin: 0 }}>
                            {timeStr}
                        </p>
                        <p style={{ fontFamily: T.mono, fontSize: "9px", color: T.textDim, margin: 0 }}>
                            {dateStr}
                        </p>
                    </div>
                </div>

                {/* ── Main Grid ────────────────────────────────────────── */}
                <div style={{
                    display: "grid",
                    gridTemplateColumns: "2fr 1fr",
                    gap: "20px",
                    alignItems: "start",
                }}>

                    {/* ── LEFT COLUMN ──────────────────────────────────── */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>

                        {/* Commodities */}
                        <Card>
                            <CardHeader
                                label="Commodities"
                                action={<ViewAllBtn onClick={() => router.push("/market")} />}
                            />
                            <div style={{ padding: "0 20px" }}>
                                {[
                                    { label: "Gold Spot", sym: "XAU", data: gold },
                                    { label: "Silver Spot", sym: "XAG", data: silver },
                                ].map(({ label, sym, data }, i, arr) => (
                                    <div
                                        key={sym}
                                        style={{
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            padding: "16px 0",
                                            borderBottom: i < arr.length - 1 ? borderLine : "none",
                                            transition: "background-color 0.15s",
                                        }}
                                    >
                                        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                                            <div style={{
                                                width: "32px", height: "32px",
                                                backgroundColor: T.goldMuted,
                                                border: `1px solid ${T.goldBorder}`,
                                                display: "flex", alignItems: "center", justifyContent: "center",
                                                flexShrink: 0,
                                            }}>
                                                <Coins size={13} color={T.gold} />
                                            </div>
                                            <div>
                                                <p style={{ fontSize: "13px", fontWeight: 600, color: T.text, lineHeight: 1, margin: 0 }}>
                                                    {label}
                                                </p>
                                                <p style={{
                                                    fontSize: "9px", color: T.textDim,
                                                    fontFamily: T.mono, marginTop: "4px", margin: 0,
                                                }}>
                                                    {sym} · 1 troy oz · USD
                                                </p>
                                            </div>
                                        </div>
                                        <div style={{ textAlign: "right" }}>
                                            <p style={{
                                                fontSize: "14px", fontWeight: 500,
                                                color: T.text, fontFamily: T.mono,
                                                marginBottom: "4px", margin: 0,
                                            }}>
                                                ₹{data.price.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                            </p>
                                            <PctBadge pct={data.change_pct} />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>

                        {/* Equities */}
                        <Card>
                            <CardHeader
                                label="Equities"
                                action={<ViewAllBtn onClick={() => router.push("/market")} />}
                            />
                            <div style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                                gap: "1px",
                                backgroundColor: T.border,
                                overflow: "hidden",
                            }}>
                                {equities.map(({ ticker, info }) => (
                                    <button
                                        key={ticker}
                                        onClick={() => router.push("/market")}
                                        style={{
                                            display: "flex",
                                            flexDirection: "column",
                                            justifyContent: "space-between",
                                            padding: "16px",
                                            backgroundColor: T.card,
                                            border: "none",
                                            cursor: "pointer",
                                            textAlign: "left",
                                            fontFamily: "inherit",
                                            transition: "background-color 0.15s",
                                            minHeight: "90px",
                                        }}
                                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.goldMuted)}
                                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = T.card)}
                                    >
                                        <div>
                                            <p style={{
                                                fontSize: "12px", fontWeight: 600,
                                                color: T.text,
                                                fontFamily: T.mono,
                                                margin: 0,
                                            }}>
                                                {ticker}
                                            </p>
                                            <p style={{
                                                fontSize: "9px", color: T.textDim,
                                                marginTop: "2px", textTransform: "uppercase",
                                                letterSpacing: "0.06em", margin: 0,
                                            }}>
                                                {info.name}
                                            </p>
                                        </div>
                                        <div style={{ marginTop: 12 }}>
                                            <p style={{
                                                fontSize: "13px", fontWeight: 500,
                                                color: T.text, fontFamily: T.mono,
                                                marginBottom: "4px", margin: 0,
                                            }}>
                                                ₹{info.price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                            </p>
                                            <PctBadge pct={info.change_pct} />
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </Card>

                        {/* News */}
                        <Card>
                            <CardHeader
                                label="Market Dispatch"
                                action={<ViewAllBtn onClick={() => router.push("/news")} />}
                            />
                            <div style={{ padding: "12px 20px 20px" }}>
                                {news.length > 0 ? (
                                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                        {news.slice(0, 3).map((item, idx) => (
                                            <div
                                                key={item.id || idx}
                                                onClick={() => router.push("/news")}
                                                style={{
                                                    display: "flex",
                                                    gap: "14px",
                                                    alignItems: "center",
                                                    padding: "14px",
                                                    border: borderLine,
                                                    backgroundColor: T.card,
                                                    cursor: "pointer",
                                                    transition: "all 0.15s",
                                                }}
                                                onMouseEnter={e => { e.currentTarget.style.borderColor = T.gold; }}
                                                onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; }}
                                            >
                                                <div
                                                    style={{
                                                        width: "52px",
                                                        height: "52px",
                                                        backgroundImage: `url(${item.image_url || "https://images.unsplash.com/photo-1495020689067-958852a7765e?auto=format&fit=crop&q=80&w=800"})`,
                                                        backgroundSize: "cover",
                                                        backgroundPosition: "center",
                                                        flexShrink: 0,
                                                        border: borderLine,
                                                    }}
                                                />
                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "5px" }}>
                                                        <span style={{
                                                            fontFamily: T.mono,
                                                            fontSize: "9px", fontWeight: 700,
                                                            letterSpacing: "0.1em", textTransform: "uppercase",
                                                            color: T.gold,
                                                        }}>
                                                            {item.source || "Markets"}
                                                        </span>
                                                        {item.sentiment_label && (
                                                            <span style={{
                                                                fontFamily: T.mono,
                                                                fontSize: "9px", fontWeight: 500,
                                                                padding: "1px 6px",
                                                                border: borderLine,
                                                                backgroundColor: T.surface,
                                                                color: T.textMuted,
                                                                textTransform: "uppercase",
                                                            }}>
                                                                {item.sentiment_label}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p style={{
                                                        fontSize: "12px", fontWeight: 500,
                                                        color: T.textMuted, lineHeight: 1.45,
                                                        display: "-webkit-box",
                                                        WebkitLineClamp: 2,
                                                        WebkitBoxOrient: "vertical",
                                                        overflow: "hidden",
                                                        margin: 0,
                                                    }}>
                                                        {item.title}
                                                    </p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div style={{
                                        display: "flex", flexDirection: "column",
                                        alignItems: "center", justifyContent: "center",
                                        padding: "40px 0", gap: "8px",
                                        border: `1px dashed ${T.border}`,
                                    }}>
                                        <Newspaper size={16} style={{ color: T.textDim }} />
                                        <p style={{ fontSize: "12px", color: T.textDim, margin: 0 }}>No recent dispatches</p>
                                    </div>
                                )}
                            </div>
                        </Card>

                        {/* Projects */}
                        {(myCampaign || myPoc) && (
                            <Card>
                                <CardHeader label="Your Projects" />
                                <div style={{
                                    padding: "16px 20px 20px",
                                    display: "grid",
                                    gridTemplateColumns: myCampaign && myPoc ? "1fr 1fr" : "1fr",
                                    gap: "12px",
                                }}>
                                    {myCampaign && (
                                        <div style={{
                                            padding: "16px",
                                            border: borderLine,
                                            backgroundColor: T.card,
                                        }}>
                                            <div style={{
                                                display: "flex", alignItems: "center",
                                                justifyContent: "space-between", marginBottom: "12px",
                                            }}>
                                                <p style={{
                                                    fontFamily: T.mono,
                                                    fontSize: "9px", fontWeight: 700,
                                                    letterSpacing: "0.12em", textTransform: "uppercase", color: T.textDim,
                                                    margin: 0,
                                                }}>
                                                    Fundraise
                                                </p>
                                                <span style={{
                                                    fontFamily: T.mono,
                                                    fontSize: "9px", fontWeight: 500,
                                                    padding: "2px 8px",
                                                    backgroundColor: T.upBg, color: T.up,
                                                    border: `1px solid ${T.up}28`,
                                                    textTransform: "uppercase",
                                                }}>
                                                    {myCampaign.status}
                                                </span>
                                            </div>
                                            <p style={{
                                                fontSize: "13px", fontWeight: 600,
                                                color: T.text, marginBottom: "12px", lineHeight: 1.3,
                                                margin: 0,
                                            }}>
                                                {myCampaign.title}
                                            </p>
                                            <div style={{
                                                display: "flex", justifyContent: "space-between",
                                                fontSize: "11px", color: T.textDim,
                                                fontFamily: T.mono, marginBottom: "8px",
                                            }}>
                                                <span>₹{myCampaign.amount_raised.toLocaleString("en-IN")} raised</span>
                                                <span>₹{myCampaign.funding_goal.toLocaleString("en-IN")} goal</span>
                                            </div>
                                            <div style={{
                                                height: "3px", width: "100%",
                                                backgroundColor: T.border, overflow: "hidden",
                                            }}>
                                                <div style={{
                                                    height: "100%",
                                                    backgroundColor: T.gold,
                                                    width: `${Math.min(100, Math.round((myCampaign.amount_raised / myCampaign.funding_goal) * 100))}%`,
                                                    transition: "width 0.4s ease",
                                                }} />
                                            </div>
                                        </div>
                                    )}

                                    {myPoc && (
                                        <div style={{
                                            padding: "16px",
                                            border: borderLine,
                                            backgroundColor: T.card,
                                        }}>
                                            <div style={{
                                                display: "flex", alignItems: "center",
                                                justifyContent: "space-between", marginBottom: "12px",
                                            }}>
                                                <p style={{
                                                    fontFamily: T.mono,
                                                    fontSize: "9px", fontWeight: 700,
                                                    letterSpacing: "0.12em", textTransform: "uppercase", color: T.textDim,
                                                    margin: 0,
                                                }}>
                                                    Incubator
                                                </p>
                                                <span style={{
                                                    fontFamily: T.mono,
                                                    fontSize: "9px", fontWeight: 500,
                                                    padding: "2px 8px",
                                                    backgroundColor: T.surface, color: T.textMuted,
                                                    border: borderLine,
                                                    textTransform: "uppercase",
                                                }}>
                                                    {myPoc.stage}
                                                </span>
                                            </div>
                                            <p style={{
                                                fontSize: "13px", fontWeight: 600,
                                                color: T.text, marginBottom: "12px", lineHeight: 1.3,
                                                margin: 0,
                                            }}>
                                                {myPoc.title}
                                            </p>
                                            <div style={{
                                                display: "flex", justifyContent: "space-between",
                                                fontSize: "11px", color: T.textDim,
                                                marginBottom: "8px", fontFamily: T.mono,
                                            }}>
                                                <span>{myPoc.upvotes} upvotes</span>
                                                <span>Seeking {myPoc.seeking}</span>
                                            </div>
                                            <div style={{
                                                height: "3px", width: "100%",
                                                backgroundColor: T.border, overflow: "hidden",
                                            }}>
                                                <div style={{
                                                    height: "100%",
                                                    backgroundColor: T.textDim,
                                                    width: `${Math.min(100, myPoc.upvotes * 5)}%`,
                                                    transition: "width 0.4s ease",
                                                }} />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </Card>
                        )}

                        {/* Lead Matches */}
                        <Card>
                            <CardHeader label="Recommended Leads" />
                            <div style={{ padding: "16px 20px 20px", display: "flex", flexDirection: "column", gap: "12px" }}>
                                {matches && matches.length > 0 ? (
                                    matches.map((m: any) => (
                                        <div key={m.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px", border: borderLine, backgroundColor: T.card }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                                                <div style={{
                                                    width: "36px", height: "36px", borderRadius: "50%",
                                                    backgroundColor: m.role === 'founder' ? T.goldMuted : m.role === 'investor' ? T.upBg : T.warnBg,
                                                    display: "flex", alignItems: "center", justifyContent: "center",
                                                    fontFamily: T.mono, fontWeight: 700, fontSize: "12px", color: m.role === 'founder' ? T.gold : m.role === 'investor' ? T.up : T.warn
                                                }}>
                                                    {m.name.slice(0, 2).toUpperCase()}
                                                </div>
                                                <div>
                                                    <p style={{ fontSize: "13px", fontWeight: 600, color: T.text, margin: 0 }}>{m.name}</p>
                                                    <p style={{ fontSize: "9px", fontFamily: T.mono, textTransform: "uppercase", color: T.textMuted, margin: "2px 0 0" }}>{m.role}</p>
                                                    {m.common_interests.length > 0 && (
                                                        <p style={{ fontSize: "9px", color: T.textDim, margin: "4px 0 0" }}>
                                                            Matches: {m.common_interests.join(", ")}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => router.push(`/message?userId=${m.id}`)}
                                                style={{
                                                    backgroundColor: "transparent", border: borderLine,
                                                    color: T.text, fontSize: "10px", fontFamily: T.mono,
                                                    padding: "6px 12px", cursor: "pointer", transition: "all 0.15s"
                                                }}
                                                onMouseEnter={e => { e.currentTarget.style.borderColor = T.gold; e.currentTarget.style.color = T.gold; }}
                                                onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.text; }}
                                            >
                                                Connect
                                            </button>
                                        </div>
                                    ))
                                ) : (
                                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "30px 0", gap: "8px", border: `1px dashed ${T.border}` }}>
                                        <Users size={16} style={{ color: T.textDim }} />
                                        <p style={{ fontSize: "11px", color: T.textDim, margin: 0 }}>No matches found yet</p>
                                    </div>
                                )}
                            </div>
                        </Card>
                    </div>

                    {/* ── RIGHT COLUMN ─────────────────────────────────── */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>

                        {/* Market Sentiment */}
                        <Card>
                            <CardHeader label="Market Sentiment" />
                            <div style={{ padding: "20px" }}>
                                <div style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    marginBottom: "12px",
                                }}>
                                    <p style={{
                                        fontSize: "22px", fontWeight: 600,
                                        color: sentimentColor,
                                        margin: 0,
                                    }}>
                                        {sentiment?.label || "Neutral"}
                                    </p>
                                    <Activity size={16} color={sentimentColor} />
                                </div>

                                {/* Score bar */}
                                {sentiment && (
                                    <div style={{ marginBottom: "14px" }}>
                                        <div style={{
                                            height: "3px", width: "100%",
                                            backgroundColor: T.border,
                                            overflow: "hidden",
                                        }}>
                                            <div style={{
                                                height: "100%",
                                                backgroundColor: sentimentColor,
                                                width: `${sentiment.score}%`,
                                                transition: "width 0.6s ease",
                                            }} />
                                        </div>
                                        <div style={{
                                            display: "flex", justifyContent: "space-between",
                                            marginTop: "4px",
                                            fontFamily: T.mono,
                                            fontSize: "9px",
                                            color: T.textDim,
                                        }}>
                                            <span>Bearish</span>
                                            <span>Bullish</span>
                                        </div>
                                    </div>
                                )}

                                <p style={{
                                    fontSize: "12px", color: T.textMuted,
                                    lineHeight: 1.65,
                                    margin: 0,
                                }}>
                                    {sentiment?.advice || "Mixed signals — evaluate carefully before making moves."}
                                </p>
                            </div>
                        </Card>

                        {/* Today's Agenda */}
                        <Card>
                            <CardHeader label="Today's Agenda" />
                            <div style={{
                                maxHeight: "220px",
                                overflowY: "auto",
                                padding: "8px 12px",
                            }}>
                                {schedules.length > 0 ? (
                                    schedules.map((item) => (
                                        <div
                                            key={item.id}
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                gap: "10px",
                                                padding: "10px 8px",
                                                borderBottom: borderLine,
                                                transition: "background-color 0.15s",
                                            }}
                                        >
                                            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                                                <button
                                                    onClick={() => handleToggleSchedule(item.id)}
                                                    style={{
                                                        color: item.is_completed ? T.up : T.textDim,
                                                        background: "none", border: "none",
                                                        cursor: "pointer", flexShrink: 0,
                                                        padding: 0, lineHeight: 0,
                                                    }}
                                                >
                                                    {item.is_completed
                                                        ? <CheckSquare size={14} />
                                                        : <Square size={14} />}
                                                </button>
                                                <div style={{ minWidth: 0 }}>
                                                    <p style={{
                                                        fontSize: "12px",
                                                        fontWeight: item.is_completed ? 400 : 500,
                                                        color: item.is_completed ? T.textDim : T.text,
                                                        textDecoration: item.is_completed ? "line-through" : "none",
                                                        overflow: "hidden",
                                                        textOverflow: "ellipsis",
                                                        whiteSpace: "nowrap",
                                                        margin: 0,
                                                    }}>
                                                        {item.title}
                                                    </p>
                                                    <p style={{
                                                        fontFamily: T.mono,
                                                        fontSize: "9px", color: T.textDim,
                                                        marginTop: "2px", margin: 0,
                                                    }}>
                                                        {item.time}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => handleDeleteSchedule(item.id)}
                                                style={{
                                                    color: T.textDim, background: "none",
                                                    border: "none", cursor: "pointer",
                                                    padding: 0, lineHeight: 0, flexShrink: 0,
                                                    opacity: 0.6,
                                                }}
                                                onMouseEnter={e => (e.currentTarget.style.opacity = "1")}
                                                onMouseLeave={e => (e.currentTarget.style.opacity = "0.6")}
                                            >
                                                <Trash2 size={12} />
                                            </button>
                                        </div>
                                    ))
                                ) : (
                                    <div style={{
                                        display: "flex", flexDirection: "column",
                                        alignItems: "center", justifyContent: "center",
                                        padding: "32px 0", gap: "6px",
                                    }}>
                                        <p style={{ fontSize: "12px", color: T.up, fontWeight: 500, margin: 0 }}>
                                            ✓ All caught up
                                        </p>
                                        <p style={{ fontSize: "11px", color: T.textDim, margin: 0 }}>
                                            No tasks for today
                                        </p>
                                    </div>
                                )}
                            </div>

                            {/* Add task form */}
                            <div style={{
                                borderTop: borderLine,
                                padding: "14px 16px",
                            }}>
                                <form onSubmit={handleAddSchedule} style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                    <input
                                        type="text"
                                        placeholder="Add a task…"
                                        value={newSchedTitle}
                                        onChange={(e) => setNewSchedTitle(e.target.value)}
                                        required
                                        style={{
                                            width: "100%",
                                            padding: "8px 12px",
                                            fontSize: "12px",
                                            color: T.text,
                                            backgroundColor: "transparent",
                                            border: borderLine,
                                            outline: "none",
                                            fontFamily: "inherit",
                                            transition: "border-color 0.15s",
                                        }}
                                        onFocus={e  => (e.currentTarget.style.borderColor = T.gold)}
                                        onBlur={e   => (e.currentTarget.style.borderColor = T.border)}
                                    />
                                    <div style={{ display: "flex", gap: "8px" }}>
                                        <div style={{ position: "relative", flex: 1 }}>
                                            <Clock size={11} style={{
                                                position: "absolute", left: "10px",
                                                top: "50%", transform: "translateY(-50%)",
                                                color: T.textDim, pointerEvents: "none",
                                            }} />
                                            <input
                                                type="text"
                                                placeholder="2:00 PM"
                                                value={newSchedTime}
                                                onChange={(e) => setNewSchedTime(e.target.value)}
                                                required
                                                style={{
                                                    width: "100%",
                                                    padding: "8px 10px 8px 28px",
                                                    fontSize: "12px",
                                                    color: T.text,
                                                    backgroundColor: "transparent",
                                                    border: borderLine,
                                                    outline: "none",
                                                    fontFamily: T.mono,
                                                    transition: "border-color 0.15s",
                                                }}
                                                onFocus={e  => (e.currentTarget.style.borderColor = T.gold)}
                                                onBlur={e   => (e.currentTarget.style.borderColor = T.border)}
                                            />
                                        </div>
                                        <button
                                            type="submit"
                                            disabled={submittingSchedule}
                                            style={{
                                                display: "inline-flex",
                                                alignItems: "center",
                                                gap: "4px",
                                                padding: "8px 14px",
                                                fontSize: "12px",
                                                fontWeight: 700,
                                                color: "var(--surface-0)",
                                                backgroundColor: T.gold,
                                                border: "none",
                                                cursor: submittingSchedule ? "not-allowed" : "pointer",
                                                opacity: submittingSchedule ? 0.6 : 1,
                                                fontFamily: T.mono,
                                                flexShrink: 0,
                                                transition: "opacity 0.15s",
                                                textTransform: "uppercase",
                                            }}
                                        >
                                            <Plus size={12} />
                                            Add
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </Card>
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}
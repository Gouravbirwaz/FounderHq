"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { toast } from "@/components/ui/Toast";
import VaultDocumentPicker, { VaultDocSummary } from "@/components/vault/VaultDocumentPicker";
import {
    Activity,
    ArrowDownRight,
    ArrowUpRight,
    Award,
    BarChart3,
    Building2,
    CandlestickChart,
    CheckCircle2,
    Clock,
    FileText,
    Flame,
    Lock,
    Search,
    Shield,
    TrendingUp,
    Upload,
    Users,
    XCircle,
    Zap,
} from "lucide-react";

interface RegisteredCompanySummary {
    id: string;
    company_name: string;
    legal_entity_name: string;
    entity_type: string;
    cin_or_ein: string;
    dpiit_recognized: boolean;
    dpiit_number: string;
    sector: string;
    stage: string;
    profile_summary: string;
    primary_contact_name: string;
    primary_contact_email: string;
    kyb_status: string;
    kyc_status: string;
    is_default: boolean;
    compliance_docs: Record<string, any>;
}

// TODO: pending legal review
export const LEAGUE_LEGAL_NOTICE =
    "Not an investment. Credits are free, have no money value and cannot be transferred or redeemed.";

const L = {
    bg: "var(--surface-0, #0C0D0E)",
    surface: "var(--card-bg, #16181A)",
    surfaceAlt: "var(--surface-2, #1F2225)",
    border: "var(--border-default, #26292D)",
    borderMuted: "var(--border-subtle, #1E2024)",
    gold: "var(--accent-violet, #D5EC5C)",
    amber: "var(--text-secondary, #A0A5AC)",
    dimGold: "var(--accent-cta, #D5EC5C)",
    goldWash: "var(--accent-soft, rgba(213,236,92,0.14))",
    goldSoft: "var(--accent-soft, rgba(213,236,92,0.08))",
    text: "var(--text-primary, #F4F5F6)",
    textMuted: "var(--text-secondary, #A0A5AC)",
    textDim: "var(--text-tertiary, #6B7077)",
    serif: "'Plus Jakarta Sans', 'Outfit', sans-serif",
    mono: "'JetBrains Mono', 'DM Mono', monospace",
};

const DOC_TYPE_LABELS: Record<string, string> = {
    incorporation_certificate: "Incorporation Certificate",
    funding_proof: "Capital Proof",
    revenue_statement: "Revenue Statement",
    traction_proof: "Traction Proof",
    signed_declaration: "Signed Declaration",
};

const MILESTONE_LABELS: Record<string, string> = {
    live_product: "Live Product",
    "100_active_users": "100+ Active Users",
    first_paying_customer: "First Paying Customer",
    signed_pilot: "Signed Pilot",
};

type LeagueSubView = "leaderboard" | "profile" | "join" | "wallet" | "admin";
type ProfileBottomTab = "surety" | "ledger" | "tape";
type MomentumChartMode = "candles" | "curve" | "velocity";
type MomentumWindow = "24H" | "7D" | "30D" | "SEASON";

export interface LeagueConfigResponse {
    league_enabled: boolean;
    league_show_funding: boolean;
    required_document_types: string[];
    valid_milestones: string[];
    max_document_size_bytes: number;
    allowed_document_mime_types: string[];
    active_season: {
        id: string;
        starts_on: string;
        ends_on: string;
        credits_per_user: number;
    } | null;
    notice: string;
}

export interface MomentumPoint {
    label: string;
    credits_delta: number;
    credits_cumulative: number;
    interest_cumulative: number;
    momentum: number;
    goal_pct: number;
}

export interface LeaderboardEntry {
    rank: number;
    entry_id: string;
    season_id: string;
    company_id: string;
    company_name: string;
    sector: string;
    owner_user_id?: string | null;
    dpiit_recognized: boolean;
    league_score: number;
    backer_count: number;
    total_credits_backed?: number;
    support_goal_credits?: number;
    goal_completion_pct?: number;
    interest_count?: number;
    momentum_index?: number;
    momentum_delta_pct?: number;
    momentum_spark?: number[];
    surety_pledge?: string | null;
    created_at: string;
    factor_points?: Record<string, number> | null;
    lakh_raised?: number | null;
}

interface StartupProfileData {
    entry_id: string;
    season_id: string;
    company_id: string;
    company_name: string;
    sector: string;
    founder_name: string;
    profile_summary: string;
    status: string;
    dpiit_recognized: boolean;
    dpiit_number: string | null;
    league_score: number;
    backer_count: number;
    total_credits_backed: number;
    support_goal_credits: number;
    goal_completion_pct: number;
    support_seek_summary: string | null;
    surety_pledge: string | null;
    surety_deliverables: Array<{ title: string; target_date?: string; status?: string }>;
    interest_count: number;
    user_interested: boolean;
    momentum_index: number;
    momentum_delta_pct: number;
    momentum_history: MomentumPoint[];
    recent_support_feed: Array<{ credits: number; created_at: string }>;
    user_backed_credits: number;
    max_credits_per_startup: number;
    is_own_company: boolean;
    verified_document_types: string[];
    claims: Array<{
        key: string;
        label: string;
        verification_label: "Verified" | "Self-declared";
        value?: unknown;
    }>;
    factor_points?: Record<string, number> | null;
    notice: string;
}

interface WalletData {
    user_id: string;
    season_id: string;
    balance: number;
    credits_per_user: number;
    max_credits_per_startup: number;
    season_starts_on: string;
    season_ends_on: string;
    backings: Array<{
        id: string;
        entry_id: string;
        credits: number;
        idempotency_key: string;
        created_at: string;
    }>;
    notice: string;
}

interface StartupLeagueSectionProps {
    leagueConfig: LeagueConfigResponse | null;
    userRole?: string;
}

function formatAge(iso: string): string {
    const ms = Date.now() - new Date(iso).getTime();
    if (!Number.isFinite(ms) || ms < 60_000) return "just now";
    const mins = Math.floor(ms / 60_000);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
}

function MonogramBox({ name }: { name: string }) {
    const initials = (name || "ST")
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || "")
        .join("") || "ST";
    return (
        <div
            style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                border: `1px solid ${L.amber}`,
                background: L.goldWash,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: L.serif,
                fontSize: 14,
                fontWeight: 600,
                color: L.gold,
                flexShrink: 0,
            }}
        >
            {initials}
        </div>
    );
}

function NoticeBanner({ compact = false }: { compact?: boolean }) {
    return (
        <div
            role="note"
            style={{
                border: `1px solid ${L.amber}`,
                background: L.goldWash,
                padding: compact ? "9px 14px" : "12px 16px",
                borderRadius: 12,
                display: "flex",
                alignItems: "center",
                gap: 10,
            }}
        >
            <Shield size={14} color={L.gold} style={{ flexShrink: 0 }} />
            <p
                style={{
                    margin: 0,
                    fontFamily: L.mono,
                    fontSize: 10,
                    letterSpacing: "0.06em",
                    color: L.gold,
                    lineHeight: 1.5,
                }}
            >
                {LEAGUE_LEGAL_NOTICE}
            </p>
        </div>
    );
}

function VerificationPill({ label }: { label: "Verified" | "Self-declared" | string }) {
    const isVerified =
        label === "Verified" || label === "verified" || label === "eligible" || label === "delivered";
    return (
        <span
            style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 7px",
                borderRadius: 12,
                border: `1px solid ${isVerified ? L.gold : L.borderMuted}`,
                background: isVerified ? L.goldWash : "transparent",
                color: isVerified ? L.gold : L.textMuted,
                fontFamily: L.mono,
                fontSize: 8,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
            }}
        >
            {isVerified ? <CheckCircle2 size={9} /> : <FileText size={9} />}
            {label}
        </span>
    );
}

function MomentumDeltaTag({ deltaPct }: { deltaPct: number }) {
    const positive = deltaPct > 0;
    const flat = deltaPct === 0;
    return (
        <span
            style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 2,
                padding: "2px 6px",
                borderRadius: 12,
                border: `1px solid ${positive ? L.gold : L.borderMuted}`,
                background: positive ? L.goldWash : "transparent",
                color: positive ? L.gold : flat ? L.textDim : L.textMuted,
                fontFamily: L.mono,
                fontSize: 9,
                fontWeight: 600,
            }}
        >
            {positive ? <ArrowUpRight size={9} /> : flat ? null : <ArrowDownRight size={9} />}
            {deltaPct > 0 ? "+" : ""}
            {deltaPct.toFixed(1)}%
        </span>
    );
}

function SupportMomentumGraph({
    points,
    mode,
    height = 310,
}: {
    points: MomentumPoint[];
    mode: MomentumChartMode;
    height?: number;
}) {
    const wrapRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(640);
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);

    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return;
        setWidth(el.clientWidth || 640);
        const ro = new ResizeObserver(() => {
            if (el.clientWidth > 0) setWidth(el.clientWidth);
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [points.length]);

    const candleBars = useMemo(() => {
        return points.map((pt, idx) => {
            const prevMom = idx > 0 ? points[idx - 1].momentum : pt.momentum;
            const open = prevMom;
            const close = pt.momentum;
            const spread = Math.max(0.4, Math.abs(close - open) * 0.35 + (pt.credits_delta > 0 ? 0.6 : 0.2));
            const high = Math.max(open, close) + spread;
            const low = Math.max(10, Math.min(open, close) - spread * 0.65);
            return { ...pt, open, high, low, close };
        });
    }, [points]);

    if (!points || points.length < 2) {
        return (
            <div
                style={{
                    height,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: L.mono,
                    fontSize: 10,
                    color: L.textDim,
                    letterSpacing: "0.1em",
                }}
            >
                COLLECTING SUPPORT MOMENTUM TELEMETRY...
            </div>
        );
    }

    const padTop = 22;
    const padBottom = 56; // reserves space for bottom Credits Volume histogram + timestamps
    const padRight = 58;
    const plotW = Math.max(140, width - padRight);
    const plotH = height - padTop - padBottom;

    const allMoms = candleBars.flatMap((c) => [c.high, c.low]);
    const momMin = Math.min(...allMoms);
    const momMax = Math.max(...allMoms, momMin + 1);
    const momSpan = momMax - momMin || 1;

    const vals = mode === "velocity" ? points.map((p) => p.credits_delta) : allMoms;
    const min = mode === "velocity" ? 0 : momMin;
    const max = mode === "velocity" ? Math.max(...vals, 10) : momMax;
    const span = max - min || 1;
    const toY = (v: number) => padTop + (1 - (v - min) / span) * plotH;

    const maxVol = Math.max(...points.map((p) => p.credits_delta), 1);
    const volBaseY = height - 20;
    const volMaxH = 26;

    const activeIdx =
        hoverIdx !== null && hoverIdx >= 0 && hoverIdx < candleBars.length ? hoverIdx : candleBars.length - 1;
    const active = candleBars[activeIdx];
    const periodStart = candleBars[0].open;
    const periodDelta = periodStart > 0 ? ((active.close - periodStart) / periodStart) * 100 : 0;

    const polyPts = points
        .map((pt, idx) => {
            const x = ((idx + 0.5) / points.length) * plotW;
            const y = toY(pt.momentum);
            return `${x},${y}`;
        })
        .join(" ");

    const gridLines = [0.2, 0.5, 0.8].map((f) => ({
        y: padTop + (1 - f) * plotH,
        v: min + f * span,
    }));

    const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = Math.max(0, Math.min(plotW, e.clientX - rect.left));
        const idx = Math.floor((relX / Math.max(1, plotW)) * candleBars.length);
        setHoverIdx(Math.max(0, Math.min(candleBars.length - 1, idx)));
    };

    const hoverX = hoverIdx !== null ? ((hoverIdx + 0.5) / candleBars.length) * plotW : null;
    const hoverY =
        hoverIdx !== null
            ? toY(mode === "velocity" ? candleBars[hoverIdx].credits_delta : candleBars[hoverIdx].close)
            : null;

    return (
        <div ref={wrapRef} style={{ width: "100%", position: "relative", userSelect: "none" }}>
            {/* DEXTools-inspired OHLC & Telemetry HUD */}
            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 12,
                    paddingBottom: 10,
                    marginBottom: 8,
                    borderBottom: `1px solid ${L.borderMuted}`,
                    fontFamily: L.mono,
                    fontSize: 10,
                }}
            >
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", color: L.textMuted }}>
                    <span>
                        <strong style={{ color: L.gold }}>{active.label}</strong>
                    </span>
                    <span>
                        O <strong style={{ color: L.text }}>{active.open.toFixed(1)}</strong>
                    </span>
                    <span>
                        H <strong style={{ color: L.gold }}>{active.high.toFixed(1)}</strong>
                    </span>
                    <span>
                        L <strong style={{ color: L.textMuted }}>{active.low.toFixed(1)}</strong>
                    </span>
                    <span>
                        C <strong style={{ color: L.gold }}>{active.close.toFixed(1)}</strong>
                    </span>
                    <span>
                        VOL <strong style={{ color: L.amber }}>+{active.credits_delta} Cr</strong>
                    </span>
                </div>
                <div style={{ display: "flex", gap: 12, fontSize: 9, color: L.textDim }}>
                    <span>MAX {momMax.toFixed(1)}</span>
                    <span>MIN {momMin.toFixed(1)}</span>
                    <span style={{ color: periodDelta >= 0 ? L.gold : L.textMuted }}>
                        {periodDelta >= 0 ? "+" : ""}
                        {periodDelta.toFixed(2)}%
                    </span>
                </div>
            </div>

            <svg
                width={width}
                height={height}
                viewBox={`0 0 ${width} ${height}`}
                onMouseMove={handleMove}
                onMouseLeave={() => setHoverIdx(null)}
                style={{ display: "block", overflow: "visible", cursor: "crosshair" }}
            >
                <defs>
                    <linearGradient id="league-momentum-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={L.gold} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={L.gold} stopOpacity="0.01" />
                    </linearGradient>
                </defs>

                {/* Horizontal + Vertical Chart Grid */}
                {gridLines.map((g, i) => (
                    <g key={i}>
                        <line x1={0} y1={g.y} x2={plotW} y2={g.y} stroke={L.borderMuted} strokeDasharray="3,4" strokeWidth={0.7} />
                        <text x={width - 2} y={g.y + 3} textAnchor="end" fill={L.textDim} style={{ fontSize: 9, fontFamily: L.mono }}>
                            {mode === "velocity" ? `${Math.round(g.v)} Cr` : g.v.toFixed(1)}
                        </text>
                    </g>
                ))}

                {mode === "candles" &&
                    candleBars.map((c, idx) => {
                        const slotW = plotW / candleBars.length;
                        const cx = (idx + 0.5) * slotW;
                        const bw = Math.max(5, Math.min(16, slotW * 0.6));
                        const lift = c.close >= c.open;
                        const fillCol = lift ? L.gold : L.textDim;
                        const yHigh = toY(c.high);
                        const yLow = toY(c.low);
                        const yOpen = toY(c.open);
                        const yClose = toY(c.close);
                        const bodyTop = Math.min(yOpen, yClose);
                        const bodyH = Math.max(3, Math.abs(yClose - yOpen));
                        const hovered = activeIdx === idx;
                        return (
                            <g key={idx}>
                                <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={fillCol} strokeWidth={hovered ? 1.8 : 1.1} />
                                <rect
                                    x={cx - bw / 2}
                                    y={bodyTop}
                                    width={bw}
                                    height={bodyH}
                                    fill={lift ? fillCol : L.surfaceAlt}
                                    stroke={fillCol}
                                    strokeWidth={1}
                                    fillOpacity={hovered ? 1 : 0.9}
                                />
                            </g>
                        );
                    })}

                {mode === "curve" && (
                    <>
                        <polygon points={`0,${padTop + plotH} ${polyPts} ${plotW},${padTop + plotH}`} fill="url(#league-momentum-grad)" />
                        <polyline points={polyPts} fill="none" stroke={L.gold} strokeWidth={1.8} />
                        {(() => {
                            const last = polyPts.split(" ").pop() || "0,0";
                            const [lx, ly] = last.split(",").map(Number);
                            return <circle cx={lx} cy={ly} r={3.5} fill={L.gold} />;
                        })()}
                    </>
                )}

                {mode === "velocity" &&
                    points.map((pt, idx) => {
                        const slotW = plotW / points.length;
                        const bw = Math.max(6, slotW * 0.58);
                        const bx = idx * slotW + (slotW - bw) / 2;
                        const by = toY(pt.credits_delta);
                        const bh = Math.max(2, padTop + plotH - by);
                        return (
                            <rect
                                key={idx}
                                x={bx}
                                y={by}
                                width={bw}
                                height={bh}
                                fill={pt.credits_delta > 0 ? L.gold : L.borderMuted}
                                fillOpacity={hoverIdx === idx ? 1 : 0.8}
                            />
                        );
                    })}

                {/* Bottom Credit Volume Strip (on Candles & Curve) */}
                {mode !== "velocity" &&
                    points.map((pt, idx) => {
                        const slotW = plotW / points.length;
                        const bw = Math.max(4, slotW * 0.5);
                        const bx = idx * slotW + (slotW - bw) / 2;
                        const h = pt.credits_delta > 0 ? Math.max(3, (pt.credits_delta / maxVol) * volMaxH) : 2;
                        return (
                            <rect
                                key={idx}
                                x={bx}
                                y={volBaseY - h}
                                width={bw}
                                height={h}
                                fill={pt.credits_delta > 0 ? L.amber : L.borderMuted}
                                fillOpacity={0.7}
                            />
                        );
                    })}

                {/* Axis labels */}
                {[0, Math.floor(points.length / 2), points.length - 1].map((idx) => (
                    <text
                        key={idx}
                        x={((idx + 0.5) / points.length) * plotW}
                        y={height - 4}
                        textAnchor={idx === 0 ? "start" : idx === points.length - 1 ? "end" : "middle"}
                        fill={L.textDim}
                        style={{ fontSize: 9, fontFamily: L.mono }}
                    >
                        {points[idx].label}
                    </text>
                ))}

                {/* Crosshair + Right Axis Marker */}
                {hoverX !== null && hoverY !== null && (
                    <g pointerEvents="none">
                        <line x1={hoverX} y1={padTop - 8} x2={hoverX} y2={volBaseY} stroke={`color-mix(in srgb, ${L.gold} 40%, transparent)`} strokeDasharray="3,3" />
                        <line x1={0} y1={hoverY} x2={plotW} y2={hoverY} stroke={`color-mix(in srgb, ${L.gold} 40%, transparent)`} strokeDasharray="3,3" />
                        <circle cx={hoverX} cy={hoverY} r={3.5} fill={L.gold} />
                        <rect x={plotW + 4} y={hoverY - 9} width={padRight - 6} height={18} fill={L.gold} />
                        <text x={plotW + 8} y={hoverY + 3} fill={L.bg} style={{ fontSize: 9, fontWeight: 700, fontFamily: L.mono }}>
                            {mode === "velocity" ? `${active.credits_delta} Cr` : active.close.toFixed(1)}
                        </text>
                    </g>
                )}
            </svg>
        </div>
    );
}

export function StartupLeagueSection({ leagueConfig, userRole = "founder" }: StartupLeagueSectionProps) {
    const [subView, setSubView] = useState<LeagueSubView>("leaderboard");
    const [loading, setLoading] = useState<boolean>(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
    const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
    const [profile, setProfile] = useState<StartupProfileData | null>(null);
    const [profileWindow, setProfileWindow] = useState<MomentumWindow>("7D");
    const [chartMode, setChartMode] = useState<MomentumChartMode>("candles");
    const [profileBottomTab, setProfileBottomTab] = useState<ProfileBottomTab>("surety");
    const [wallet, setWallet] = useState<WalletData | null>(null);
    const [myEntries, setMyEntries] = useState<any[]>([]);
    const [adminEntries, setAdminEntries] = useState<any[]>([]);
    const [registeredCompanies, setRegisteredCompanies] = useState<RegisteredCompanySummary[]>([]);
    const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");
    const [loadingCompanies, setLoadingCompanies] = useState<boolean>(true);

    // 3-Column Board Controls (MEVX-style Quick Back & Filter)
    const [boardSearch, setBoardSearch] = useState<string>("");
    const [quickBackEnabled, setQuickBackEnabled] = useState<boolean>(true);
    const [quickBackCredits, setQuickBackCredits] = useState<number>(50);
    const [quickBackingId, setQuickBackingId] = useState<string | null>(null);

    const [backCredits, setBackCredits] = useState<string>("50");
    const [backingBusy, setBackingBusy] = useState<boolean>(false);
    const [interestBusy, setInterestBusy] = useState<boolean>(false);

    // Join form state
    const [companyIdInput, setCompanyIdInput] = useState<string>("");
    const [companyNameInput, setCompanyNameInput] = useState<string>("");
    const [sectorInput, setSectorInput] = useState<string>("SaaS / Enterprise");
    const [founderNameInput, setFounderNameInput] = useState<string>("");
    const [summaryInput, setSummaryInput] = useState<string>("");
    const [supportGoalInput, setSupportGoalInput] = useState<string>("1000");
    const [supportSeekInput, setSupportSeekInput] = useState<string>("");
    const [suretyPledgeInput, setSuretyPledgeInput] = useState<string>("");
    const [deliverablesInput, setDeliverablesInput] = useState<string>(
        "Early Beta Access\nQuarterly Execution Report\nFounder Product Feedback Session"
    );
    const [incNumberInput, setIncNumberInput] = useState<string>("");
    const [incorporatedFlag, setIncorporatedFlag] = useState<boolean>(true);
    const [dpiitFlag, setDpiitFlag] = useState<boolean>(false);
    const [dpiitNumInput, setDpiitNumInput] = useState<string>("");
    const [declAccepted, setDeclAccepted] = useState<boolean>(false);
    const [declaredMilestones, setDeclaredMilestones] = useState<string[]>([]);
    const [submittingEntry, setSubmittingEntry] = useState<boolean>(false);
    const [uploadingType, setUploadingType] = useState<string | null>(null);

    const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
    const [adminBusyId, setAdminBusyId] = useState<string | null>(null);

    const isAdmin = userRole.toLowerCase() === "admin";
    const requiredDocTypes = useMemo(
        () =>
            leagueConfig?.required_document_types || [
                "incorporation_certificate",
                "funding_proof",
                "revenue_statement",
                "traction_proof",
                "signed_declaration",
            ],
        [leagueConfig]
    );

    const loadLeaderboard = useCallback(async () => {
        setLoading(true);
        setErrorMsg(null);
        try {
            const res = await apiFetch("/league/leaderboard", { bypassCache: true });
            setEntries(Array.isArray(res?.entries) ? res.entries : []);
        } catch (err: any) {
            setErrorMsg(err?.message || "Unable to load Startup League leaderboard.");
            setEntries([]);
        } finally {
            setLoading(false);
        }
    }, []);

    const loadWallet = useCallback(async () => {
        setLoading(true);
        setErrorMsg(null);
        try {
            const res = await apiFetch("/league/wallet", { bypassCache: true });
            setWallet(res);
        } catch (err: any) {
            setErrorMsg(err?.message || "Unable to load Credits wallet.");
        } finally {
            setLoading(false);
        }
    }, []);

    const applyCompanyFields = useCallback((company: RegisteredCompanySummary) => {
        setCompanyIdInput(company.id || "");
        setCompanyNameInput(company.company_name || "");
        setSectorInput(company.sector || "SaaS / Enterprise");
        setFounderNameInput(company.primary_contact_name || "");
        setSummaryInput(company.profile_summary || "");
        setIncNumberInput(company.cin_or_ein || "");
        setIncorporatedFlag(Boolean(company.cin_or_ein));
        setDpiitFlag(Boolean(company.dpiit_recognized));
        setDpiitNumInput(company.dpiit_number || "");
    }, []);

    const loadRegisteredCompanies = useCallback(async (preferredCompanyId?: string) => {
        setLoadingCompanies(true);
        try {
            const res = await apiFetch("/companies/me", { bypassCache: true });
            const list: RegisteredCompanySummary[] = Array.isArray(res?.companies) ? res.companies : [];
            setRegisteredCompanies(list);
            const active =
                (preferredCompanyId && list.find((c) => c.id === preferredCompanyId)) ||
                list.find((c) => c.id === res?.active_company?.id) ||
                list.find((c) => c.is_default) ||
                list[0] ||
                null;
            if (active) {
                setSelectedCompanyId(active.id);
                applyCompanyFields(active);
            } else {
                setSelectedCompanyId("");
            }
        } catch {
            setRegisteredCompanies([]);
        } finally {
            setLoadingCompanies(false);
        }
    }, [applyCompanyFields]);

    const loadMyEntries = useCallback(async () => {
        try {
            const list = await apiFetch("/league/my-entries", { bypassCache: true });
            if (Array.isArray(list)) {
                setMyEntries(list);
                if (list[0]) {
                    const current = list[0];
                    setSupportGoalInput(String(current.support_goal_credits || 1000));
                    setSupportSeekInput(current.support_seek_summary || "");
                    setSuretyPledgeInput(current.surety_pledge || "");
                    if (Array.isArray(current.surety_deliverables) && current.surety_deliverables.length > 0) {
                        setDeliverablesInput(current.surety_deliverables.map((d: any) => d.title).join("\n"));
                    }
                    setDeclAccepted(Boolean(current.declarations_accepted));
                    setDeclaredMilestones(Array.isArray(current.milestones_declared) ? current.milestones_declared : []);
                    await loadRegisteredCompanies(current.company_id || undefined);
                    return;
                }
            }
        } catch {
            /* Ignore if signed out */
        }
        await loadRegisteredCompanies();
    }, [loadRegisteredCompanies]);

    const loadAdminQueue = useCallback(async () => {
        if (!isAdmin) return;
        setLoading(true);
        setErrorMsg(null);
        try {
            const list = await apiFetch("/admin/league/entries", { bypassCache: true });
            setAdminEntries(Array.isArray(list) ? list : []);
        } catch (err: any) {
            setErrorMsg(err?.message || "Failed to load admin review queue.");
        } finally {
            setLoading(false);
        }
    }, [isAdmin]);

    const openStartupProfile = useCallback(
        async (entryId: string, win: MomentumWindow = profileWindow) => {
            setSelectedEntryId(entryId);
            setSubView("profile");
            setLoading(true);
            setErrorMsg(null);
            try {
                const res = await apiFetch(`/league/entries/${entryId}/profile?window=${win}`, { bypassCache: true });
                setProfile(res);
            } catch (err: any) {
                setErrorMsg(err?.message || "Could not load startup profile.");
            } finally {
                setLoading(false);
            }
        },
        [profileWindow]
    );

    useEffect(() => {
        if (subView === "leaderboard") {
            loadLeaderboard();
            loadMyEntries();
            loadWallet().catch(() => {});
        } else if (subView === "wallet") {
            loadWallet();
        } else if (subView === "join") {
            loadMyEntries();
        } else if (subView === "admin") {
            loadAdminQueue();
        }
    }, [subView, loadLeaderboard, loadMyEntries, loadWallet, loadAdminQueue]);

    const handleQuickBackCard = async (entry: LeaderboardEntry, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!quickBackEnabled) {
            openStartupProfile(entry.entry_id);
            return;
        }
        setQuickBackingId(entry.entry_id);
        try {
            const idemKey = `qb-${entry.entry_id}-${Date.now()}`;
            await apiFetch("/league/backings", {
                method: "POST",
                body: JSON.stringify({
                    entry_id: entry.entry_id,
                    credits: quickBackCredits,
                    idempotency_key: idemKey,
                }),
            });
            toast("success", "Backed Startup", `Allocated ${quickBackCredits} Credits to ${entry.company_name}.`);
            await Promise.all([loadLeaderboard(), loadWallet()]);
        } catch (err: any) {
            toast("error", "Backing Blocked", err?.message || "Could not place quick backing.");
        } finally {
            setQuickBackingId(null);
        }
    };

    const handleBackStartup = async () => {
        if (!profile) return;
        const creditsNum = parseInt(backCredits, 10);
        if (isNaN(creditsNum) || creditsNum <= 0) {
            toast("error", "Invalid Credits", "Enter a positive whole number of Credits.");
            return;
        }
        setBackingBusy(true);
        try {
            const idemKey = `ui-${profile.entry_id}-${Date.now()}`;
            await apiFetch("/league/backings", {
                method: "POST",
                body: JSON.stringify({
                    entry_id: profile.entry_id,
                    credits: creditsNum,
                    idempotency_key: idemKey,
                }),
            });
            toast("success", "Backed Startup", `Allocated ${creditsNum} Credits to ${profile.company_name}.`);
            await Promise.all([
                openStartupProfile(profile.entry_id, profileWindow),
                loadWallet(),
                loadLeaderboard(),
            ]);
        } catch (err: any) {
            toast("error", "Backing Blocked", err?.message || "Could not place backing.");
        } finally {
            setBackingBusy(false);
        }
    };

    const handleToggleInterest = async () => {
        if (!profile) return;
        setInterestBusy(true);
        try {
            const res = await apiFetch(`/league/entries/${profile.entry_id}/interest`, {
                method: "POST",
            });
            toast(
                "info",
                res?.interested ? "Interest Recorded" : "Interest Removed",
                `${profile.company_name} momentum updated.`
            );
            await openStartupProfile(profile.entry_id, profileWindow);
        } catch (err: any) {
            toast("error", "Action Failed", err?.message || "Could not update interest.");
        } finally {
            setInterestBusy(false);
        }
    };

    const selectedCompany = useMemo(
        () => registeredCompanies.find((c) => c.id === selectedCompanyId) || registeredCompanies[0] || null,
        [registeredCompanies, selectedCompanyId]
    );

    const handleSaveEntry = async (submitNow: boolean) => {
        const activeCo = selectedCompany;
        if (!activeCo) {
            toast("error", "Primary Company Required", "Register your company in My Company before joining the League.");
            return;
        }
        if (submitNow && !declAccepted) {
            toast("error", "Declarations Required", "Accept the league declarations before submitting.");
            return;
        }
        setSubmittingEntry(true);
        try {
            const deliverablesPayload = deliverablesInput
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean)
                .map((title) => ({ title, status: "pledged" }));

            await apiFetch("/league/entries", {
                method: "POST",
                body: JSON.stringify({
                    company_id: activeCo.id,
                    company_name: activeCo.company_name,
                    sector: activeCo.sector || sectorInput.trim() || "Technology",
                    founder_name: activeCo.primary_contact_name || founderNameInput.trim(),
                    profile_summary: activeCo.profile_summary || summaryInput.trim(),
                    support_goal_credits: Math.max(100, parseInt(supportGoalInput, 10) || 1000),
                    support_seek_summary: supportSeekInput.trim() || null,
                    surety_pledge: suretyPledgeInput.trim() || null,
                    surety_deliverables: deliverablesPayload,
                    incorporated: Boolean(activeCo.cin_or_ein || incorporatedFlag),
                    incorporation_number: activeCo.cin_or_ein || incNumberInput.trim() || null,
                    declarations_accepted: declAccepted,
                    dpiit_recognized: Boolean(activeCo.dpiit_recognized),
                    dpiit_number: activeCo.dpiit_number || null,
                    milestones_declared: declaredMilestones,
                    submit: submitNow,
                }),
            });
            toast(
                "success",
                submitNow ? "Entry Submitted" : "Draft Saved",
                submitNow
                    ? "Upload all 5 documents and complete admin review to go live in Support Arena."
                    : "Draft saved in Startup League."
            );
            await loadMyEntries();
        } catch (err: any) {
            toast("error", "Save Failed", err?.message || "Could not update entry.");
        } finally {
            setSubmittingEntry(false);
        }
    };

    const handleAttachVaultDoc = async (entryId: string, docType: string, vdoc: VaultDocSummary) => {
        setUploadingType(docType);
        try {
            await apiFetch(`/league/entries/${entryId}/attach-vault-document`, {
                method: "POST",
                body: JSON.stringify({ doc_type: docType, vault_doc_id: vdoc.id }),
            });
            toast("success", "Attached from Secure Vault", `${DOC_TYPE_LABELS[docType] || docType} linked & encrypted.`);
            await loadMyEntries();
        } catch (err: any) {
            toast("error", "Vault Attachment Failed", err?.message || "Document attachment rejected.");
        } finally {
            setUploadingType(null);
        }
    };

    const handleReviewDoc = async (docId: string, decision: "verified" | "rejected", kybPass?: boolean, kycPass?: boolean) => {
        setAdminBusyId(docId);
        try {
            await apiFetch(`/admin/league/documents/${docId}/review`, {
                method: "POST",
                body: JSON.stringify({
                    status: decision,
                    rejection_reason: decision === "rejected" ? (rejectReasons[docId] || "Verification criteria unmet") : null,
                    kyb_passed: kybPass,
                    founder_kyc_passed: kycPass,
                }),
            });
            toast("success", "Review Logged", `Document marked ${decision}.`);
            await loadAdminQueue();
        } catch (err: any) {
            toast("error", "Review Error", err?.message || "Unable to submit review.");
        } finally {
            setAdminBusyId(null);
        }
    };

    const pendingMyEntries = useMemo(
        () => myEntries.filter((item) => item && item.status !== "eligible" && item.status !== "withdrawn"),
        [myEntries]
    );

    const filteredBoardEntries = useMemo(() => {
        const q = boardSearch.trim().toLowerCase();
        if (!q) return entries;
        return entries.filter(
            (e) =>
                (e.company_name || "").toLowerCase().includes(q) ||
                (e.sector || "").toLowerCase().includes(q)
        );
    }, [entries, boardSearch]);

    // MEVX-inspired 3 lifecycle lanes using Support Goal %
    const boardLanes = useMemo(() => {
        const newSeekers = filteredBoardEntries.filter((e) => (e.goal_completion_pct ?? 0) < 30);
        const gainingMomentum = filteredBoardEntries.filter(
            (e) => (e.goal_completion_pct ?? 0) >= 30 && (e.goal_completion_pct ?? 0) < 90
        );
        const goalReached = filteredBoardEntries.filter((e) => (e.goal_completion_pct ?? 0) >= 90);
        return [
            { title: "New Seekers", subtitle: "< 30% Support Goal", items: newSeekers },
            { title: "Gaining Momentum", subtitle: "30% – 89% Closing Goal", items: gainingMomentum },
            { title: "Goal Reached", subtitle: "90%+ Goal Backed", items: goalReached },
        ];
    }, [filteredBoardEntries]);

    const tabs: Array<{ id: LeagueSubView; label: string }> = [
        { id: "leaderboard", label: "Support Arena" },
        ...(selectedEntryId ? [{ id: "profile" as const, label: "Startup Terminal" }] : []),
        { id: "join", label: "Join the League" },
        { id: "wallet", label: "Credits" },
        ...(isAdmin ? [{ id: "admin" as const, label: "Admin Review" }] : []),
    ];

    return (
        <section
            aria-label="FounderHQ Startup League"
            style={{
                background: L.bg,
                border: `1px solid ${L.border}`,
                borderRadius: 12,
                padding: "22px",
                color: L.text,
            }}
        >
            <style>{`
                @media (max-width: 1120px) {
                    .fq-3col-lanes { grid-template-columns: 1fr !important; }
                    .fq-dex-grid { grid-template-columns: 1fr !important; }
                }
                @media (max-width: 960px) {
                    .fq-league-grid { grid-template-columns: 1fr !important; }
                }
            `}</style>

            {/* Masthead */}
            <div
                style={{
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 16,
                    borderBottom: `1px solid ${L.border}`,
                    paddingBottom: 16,
                    marginBottom: 18,
                }}
            >
                <div>
                    <p style={{ fontFamily: L.mono, fontSize: 9, letterSpacing: "0.18em", textTransform: "uppercase", color: L.amber, margin: "0 0 5px" }}>
                        FounderHQ Startup Support Discovery & Momentum Terminal
                    </p>
                    <h2 style={{ fontFamily: L.serif, fontSize: 24, fontWeight: 400, color: L.text, margin: 0 }}>
                        Startup League
                    </h2>
                </div>

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    {wallet && (
                        <div style={{ border: `1px solid ${L.border}`, borderRadius: 12, background: L.surface, padding: "7px 14px" }}>
                            <p style={{ fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.14em", margin: "0 0 2px" }}>
                                AVAILABLE CREDITS
                            </p>
                            <p style={{ fontFamily: L.mono, fontSize: 12, color: L.gold, fontWeight: 600, margin: 0 }}>
                                {wallet.balance} Free Credits
                            </p>
                        </div>
                    )}
                    {leagueConfig?.active_season && (
                        <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surface, padding: "7px 14px" }}>
                            <p style={{ fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.14em", margin: "0 0 2px" }}>
                                3-MONTH SEASON
                            </p>
                            <p style={{ fontFamily: L.mono, fontSize: 11, color: L.textMuted, margin: 0 }}>
                                {new Date(leagueConfig.active_season.starts_on).toLocaleDateString()} —{" "}
                                {new Date(leagueConfig.active_season.ends_on).toLocaleDateString()}
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {/* Sub-Navigation Tablist */}
            <div
                role="tablist"
                aria-label="Startup League Sections"
                style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    borderBottom: `1px solid ${L.borderMuted}`,
                    marginBottom: 18,
                }}
            >
                <div style={{ display: "flex", flexWrap: "wrap" }}>
                    {tabs.map((tab) => {
                        const active = subView === tab.id;
                        return (
                            <button
                                key={tab.id}
                                role="tab"
                                aria-selected={active}
                                onClick={() => setSubView(tab.id)}
                                style={{
                                    background: active ? L.goldWash : "transparent",
                                    border: "none",
                                    borderBottom: active ? `2px solid ${L.gold}` : "2px solid transparent",
                                    color: active ? L.gold : L.textMuted,
                                    fontFamily: L.mono,
                                    fontSize: 10,
                                    fontWeight: active ? 600 : 400,
                                    letterSpacing: "0.12em",
                                    textTransform: "uppercase",
                                    padding: "10px 16px",
                                    cursor: "pointer",
                                }}
                            >
                                {tab.label}
                            </button>
                        );
                    })}
                </div>

                {/* MEVX-style Search & Quick Back Presets Bar when on Support Arena */}
                {subView === "leaderboard" && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, paddingBottom: 8, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", border: `1px solid ${L.borderMuted}`, borderRadius: 8, background: L.surface, padding: "5px 10px" }}>
                            <Search size={11} color={L.textDim} style={{ marginRight: 6 }} />
                            <input
                                value={boardSearch}
                                onChange={(e) => setBoardSearch(e.target.value)}
                                placeholder="Filter startups..."
                                style={{ background: "transparent", border: "none", outline: "none", color: L.text, fontFamily: L.mono, fontSize: 10, width: 135 }}
                            />
                        </div>

                        <div style={{ display: "flex", alignItems: "center", border: `1px solid ${L.border}`, borderRadius: 12, background: L.surface }}>
                            <button
                                type="button"
                                onClick={() => setQuickBackEnabled((p) => !p)}
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 5,
                                    padding: "6px 10px",
                                    border: "none",
                                    background: quickBackEnabled ? L.goldWash : "transparent",
                                    color: quickBackEnabled ? L.gold : L.textDim,
                                    fontFamily: L.mono,
                                    fontSize: 9,
                                    letterSpacing: "0.08em",
                                    cursor: "pointer",
                                }}
                            >
                                <Zap size={10} />
                                Quick Back
                            </button>
                            {[25, 50, 100].map((cr) => (
                                <button
                                    key={cr}
                                    type="button"
                                    onClick={() => {
                                        setQuickBackEnabled(true);
                                        setQuickBackCredits(cr);
                                    }}
                                    style={{
                                        padding: "6px 9px",
                                        border: "none",
                                        borderLeft: `1px solid ${L.borderMuted}`,
                                        background: quickBackEnabled && quickBackCredits === cr ? L.gold : "transparent",
                                        color: quickBackEnabled && quickBackCredits === cr ? L.bg : L.textMuted,
                                        fontFamily: L.mono,
                                        fontSize: 9,
                                        fontWeight: 600,
                                        cursor: "pointer",
                                    }}
                                >
                                    {cr} Cr
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {errorMsg && (
                <div role="alert" style={{ border: `1px solid ${L.amber}`, borderRadius: 12, background: L.surface, padding: "12px 16px", marginBottom: 16, fontFamily: L.mono, fontSize: 11, color: L.gold }}>
                    {errorMsg}
                </div>
            )}

            {loading && (
                <div aria-live="polite" style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 14, background: L.surface, padding: "28px", textAlign: "center", fontFamily: L.mono, fontSize: 10, letterSpacing: "0.12em", color: L.textMuted }}>
                    LOADING STARTUP LEAGUE TELEMETRY...
                </div>
            )}

            {/* ── 1. MEVX-INSPIRED 3-COLUMN DISCOVERY BOARD ── */}
            {!loading && subView === "leaderboard" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <NoticeBanner compact />

                    {pendingMyEntries.length > 0 && (
                        <div style={{ border: `1px solid ${L.border}`, borderRadius: 12, background: L.surfaceAlt, padding: "14px 16px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
                                <div>
                                    <p style={{ fontFamily: L.mono, fontSize: 9, color: L.gold, letterSpacing: "0.14em", margin: "0 0 3px", textTransform: "uppercase" }}>
                                        Your Pending League Applications ({pendingMyEntries.length})
                                    </p>
                                    <p style={{ fontFamily: L.mono, fontSize: 10, color: L.textMuted, margin: 0 }}>
                                        Startups enter the 3 public Support Arena columns once all 5 encrypted documents and admin KYB/KYC gates pass.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSubView("join")}
                                    style={{ background: L.gold, color: L.bg, border: `1px solid ${L.gold}`, borderRadius: 12, padding: "6px 12px", fontFamily: L.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer" }}
                                >
                                    Upload Docs / Manage
                                </button>
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
                                {pendingMyEntries.map((item: any) => {
                                    const gatesObj = item.eligibility_gates || {};
                                    const passedGates = Object.values(gatesObj).filter(Boolean).length;
                                    const uploadedCount = new Set((item.documents || []).map((d: any) => d.type)).size;
                                    const verifiedDocs = new Set((item.documents || []).filter((d: any) => d.status === "verified").map((d: any) => d.type)).size;
                                    return (
                                        <div key={item.id} style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surface, padding: "10px 12px" }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                                <span style={{ fontFamily: L.serif, fontSize: 14, color: L.text }}>{item.company_name}</span>
                                                <VerificationPill label={item.status} />
                                            </div>
                                            <p style={{ fontFamily: L.mono, fontSize: 9, color: L.textMuted, margin: 0 }}>
                                                Gates {passedGates}/5 · Uploaded {uploadedCount}/{requiredDocTypes.length} · Verified {verifiedDocs}/{requiredDocTypes.length}
                                            </p>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* 3 Lifecycle Columns: New Seekers | Gaining Momentum | Goal Reached */}
                    <div className="fq-3col-lanes" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 14, alignItems: "start" }}>
                        {boardLanes.map((lane) => (
                            <div key={lane.title} style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surface }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", borderBottom: `1px solid ${L.border}`, background: L.surfaceAlt }}>
                                    <div>
                                        <h3 style={{ fontFamily: L.serif, fontSize: 15, color: L.text, margin: 0 }}>{lane.title}</h3>
                                        <p style={{ fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.1em", margin: "3px 0 0", textTransform: "uppercase" }}>
                                            {lane.subtitle}
                                        </p>
                                    </div>
                                    <span style={{ border: `1px solid ${L.border}`, borderRadius: 8, padding: "2px 8px", fontFamily: L.mono, fontSize: 10, color: L.gold }}>
                                        {lane.items.length}
                                    </span>
                                </div>

                                <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 10, minHeight: 280 }}>
                                    {lane.items.length === 0 ? (
                                        <div style={{ padding: "36px 14px", textAlign: "center", fontFamily: L.mono, fontSize: 10, color: L.textDim }}>
                                            No startups in {lane.title} yet.
                                        </div>
                                    ) : (
                                        lane.items.map((row) => {
                                            const isOwn = Boolean(wallet?.user_id && row.owner_user_id && wallet.user_id === row.owner_user_id);
                                            const pct = row.goal_completion_pct ?? 0;
                                            return (
                                                <div
                                                    key={row.entry_id}
                                                    tabIndex={0}
                                                    onClick={() => openStartupProfile(row.entry_id)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter" || e.key === " ") {
                                                            e.preventDefault();
                                                            openStartupProfile(row.entry_id);
                                                        }
                                                    }}
                                                    style={{
                                                        border: `1px solid ${L.borderMuted}`, borderRadius: 12,
                                                        background: L.surfaceAlt,
                                                        padding: "12px",
                                                        cursor: "pointer",
                                                        display: "flex",
                                                        flexDirection: "column",
                                                        gap: 10,
                                                    }}
                                                >
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                                                        <div style={{ display: "flex", gap: 10, minWidth: 0 }}>
                                                            <MonogramBox name={row.company_name} />
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                                                    <span style={{ fontFamily: L.mono, fontSize: 10, color: L.gold, fontWeight: 600 }}>#{row.rank}</span>
                                                                    <span style={{ fontFamily: L.serif, fontSize: 14, color: L.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                                                        {row.company_name}
                                                                    </span>
                                                                </div>
                                                                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                                                                    <VerificationPill label="Verified" />
                                                                    {row.dpiit_recognized && <VerificationPill label="DPIIT" />}
                                                                    <span style={{ fontFamily: L.mono, fontSize: 9, color: L.textDim, display: "inline-flex", alignItems: "center", gap: 3 }}>
                                                                        <Clock size={9} />
                                                                        {formatAge(row.created_at)}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {isOwn ? (
                                                            <span style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 8, padding: "5px 8px", fontFamily: L.mono, fontSize: 8, color: L.textDim, textTransform: "uppercase" }}>
                                                                Your Entry
                                                            </span>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                disabled={quickBackingId === row.entry_id}
                                                                onClick={(e) => handleQuickBackCard(row, e)}
                                                                style={{
                                                                    display: "inline-flex",
                                                                    alignItems: "center",
                                                                    gap: 4,
                                                                    background: quickBackEnabled ? L.gold : "transparent",
                                                                    border: `1px solid ${L.gold}`, borderRadius: 12,
                                                                    color: quickBackEnabled ? L.bg : L.gold,
                                                                    fontFamily: L.mono,
                                                                    fontSize: 9,
                                                                    fontWeight: 700,
                                                                    padding: "6px 10px",
                                                                    cursor: "pointer",
                                                                    whiteSpace: "nowrap",
                                                                    textTransform: "uppercase",
                                                                }}
                                                            >
                                                                <Zap size={10} />
                                                                {quickBackingId === row.entry_id
                                                                    ? "..."
                                                                    : quickBackEnabled
                                                                        ? `Back ${quickBackCredits}`
                                                                        : "Open"}
                                                            </button>
                                                        )}
                                                    </div>

                                                    {/* Support Goal Bar */}
                                                    <div>
                                                        <div style={{ width: "100%", height: 3, background: L.borderMuted }}>
                                                            <div style={{ width: `${Math.min(100, pct)}%`, height: "100%", background: L.gold }} />
                                                        </div>
                                                    </div>

                                                    {/* Dense MEVX-style bottom telemetry line */}
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, fontFamily: L.mono, fontSize: 9, color: L.textMuted }}>
                                                        <span>
                                                            IDX <strong style={{ color: L.gold }}>{(row.momentum_index ?? 100).toFixed(1)}</strong>{" "}
                                                            <MomentumDeltaTag deltaPct={row.momentum_delta_pct ?? 0} />
                                                        </span>
                                                        <span>
                                                            CR <strong style={{ color: L.text }}>{row.total_credits_backed ?? 0}/{row.support_goal_credits ?? 1000}</strong>
                                                        </span>
                                                        <span>
                                                            BK <strong style={{ color: L.text }}>{row.backer_count}</strong> · INT <strong style={{ color: L.text }}>{row.interest_count ?? 0}</strong>
                                                        </span>
                                                        <span>
                                                            SCORE <strong style={{ color: L.gold }}>{row.league_score.toFixed(1)}</strong>
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ── 2. DEXTOOLS-INSPIRED STARTUP SUPPORT & MOMENTUM TERMINAL ── */}
            {!loading && subView === "profile" && (
                <div>
                    {!profile ? (
                        <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 14, padding: 24, fontFamily: L.mono, fontSize: 11, color: L.textMuted }}>
                            Select any startup card in the Support Arena to open its telemetry terminal.
                        </div>
                    ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                            {/* Top Control Strip */}
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                                <button
                                    onClick={() => setSubView("leaderboard")}
                                    style={{ background: "transparent", border: `1px solid ${L.borderMuted}`, borderRadius: 12, color: L.textMuted, fontFamily: L.mono, fontSize: 9, letterSpacing: "0.1em", padding: "6px 12px", cursor: "pointer", textTransform: "uppercase" }}
                                >
                                    ← 3-Lane Support Arena
                                </button>
                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <button
                                        onClick={handleToggleInterest}
                                        disabled={interestBusy}
                                        style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 6,
                                            background: profile.user_interested ? L.gold : "transparent",
                                            border: `1px solid ${L.gold}`, borderRadius: 12,
                                            color: profile.user_interested ? L.bg : L.gold,
                                            fontFamily: L.mono,
                                            fontSize: 9,
                                            fontWeight: 700,
                                            letterSpacing: "0.1em",
                                            padding: "6px 12px",
                                            cursor: "pointer",
                                            textTransform: "uppercase",
                                        }}
                                    >
                                        <Flame size={11} />
                                        {profile.user_interested ? "Interested ✓" : "Express Interest"} ({profile.interest_count})
                                    </button>
                                </div>
                            </div>

                            {/* 3-Column DEXTools Layout: Left Metric Tiles | Center Chart+Ledger | Right Backing Ticket */}
                            <div className="fq-dex-grid" style={{ display: "grid", gridTemplateColumns: "285px minmax(0, 1fr) 305px", gap: 14, alignItems: "start" }}>

                                {/* LEFT RAIL: DEXTools Dense 2x5 Metric Tiles */}
                                <div style={{ border: `1px solid ${L.border}`, borderRadius: 12, background: L.surface, padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
                                    <div style={{ display: "flex", gap: 10, alignItems: "center", borderBottom: `1px solid ${L.borderMuted}`, paddingBottom: 12 }}>
                                        <MonogramBox name={profile.company_name} />
                                        <div style={{ minWidth: 0 }}>
                                            <h3 style={{ fontFamily: L.serif, fontSize: 17, margin: "0 0 3px", color: L.text }}>{profile.company_name}</h3>
                                            <p style={{ fontFamily: L.mono, fontSize: 9, color: L.textMuted, margin: 0 }}>{profile.sector}</p>
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                        <VerificationPill label="Verified" />
                                        <VerificationPill label={profile.dpiit_recognized ? "DPIIT Recognized" : "DPIIT Optional"} />
                                    </div>

                                    {/* 2-Column Telemetry Tile Grid */}
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                                        {[
                                            { label: "LEAGUE SCORE", val: `${profile.league_score.toFixed(1)} pts`, accent: true },
                                            { label: "MOMENTUM IDX", val: profile.momentum_index.toFixed(1), accent: true },
                                            { label: "CREDITS TAKEN", val: `${profile.total_credits_backed}`, accent: false },
                                            { label: "SUPPORT GOAL", val: `${profile.support_goal_credits} Cr`, accent: false },
                                            { label: "BACKERS", val: `${profile.backer_count}`, accent: false },
                                            { label: "INTERESTED", val: `${profile.interest_count}`, accent: false },
                                            { label: "MOMENTUM Δ", val: `${profile.momentum_delta_pct >= 0 ? "+" : ""}${profile.momentum_delta_pct.toFixed(1)}%`, accent: profile.momentum_delta_pct > 0 },
                                            { label: "YOUR CREDITS", val: `${profile.user_backed_credits} / ${profile.max_credits_per_startup}`, accent: false },
                                        ].map((tile, i) => (
                                            <div key={i} style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surfaceAlt, padding: "10px 8px", textAlign: "center" }}>
                                                <p style={{ fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.1em", margin: "0 0 4px" }}>{tile.label}</p>
                                                <p style={{ fontFamily: L.mono, fontSize: 13, fontWeight: 600, color: tile.accent ? L.gold : L.text, margin: 0 }}>
                                                    {tile.val}
                                                </p>
                                            </div>
                                        ))}
                                    </div>

                                    {/* % Support Goal Tile */}
                                    <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surfaceAlt, padding: "10px 12px" }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: L.mono, fontSize: 9, marginBottom: 6 }}>
                                            <span style={{ color: L.textDim }}>% SUPPORT SEEK REACHED</span>
                                            <span style={{ color: L.gold }}>{profile.goal_completion_pct.toFixed(1)}%</span>
                                        </div>
                                        <div style={{ width: "100%", height: 5, background: L.borderMuted }}>
                                            <div style={{ width: `${Math.min(100, profile.goal_completion_pct)}%`, height: "100%", background: L.gold }} />
                                        </div>
                                    </div>

                                    <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surfaceAlt, padding: "10px 12px" }}>
                                        <p style={{ fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.1em", margin: "0 0 4px" }}>FOUNDER & DOCS</p>
                                        <p style={{ fontFamily: L.mono, fontSize: 10, color: L.textMuted, margin: "0 0 4px" }}>{profile.founder_name || "Listed"}</p>
                                        <p style={{ fontFamily: L.mono, fontSize: 9, color: L.amber, margin: 0 }}>
                                            {profile.verified_document_types.length} / {requiredDocTypes.length} Encrypted Docs Verified
                                        </p>
                                    </div>
                                </div>

                                {/* CENTER PANEL: Candles/Curve Chart + Surety & Verification Tabs */}
                                <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
                                    <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surface }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, borderBottom: `1px solid ${L.borderMuted}`, padding: "0 14px" }}>
                                            <div style={{ display: "flex" }}>
                                                {(["24H", "7D", "30D", "SEASON"] as const).map((win) => {
                                                    const active = profileWindow === win;
                                                    return (
                                                        <button
                                                            key={win}
                                                            onClick={() => {
                                                                setProfileWindow(win);
                                                                openStartupProfile(profile.entry_id, win);
                                                            }}
                                                            style={{
                                                                padding: "10px 11px",
                                                                background: "transparent",
                                                                border: "none",
                                                                borderBottom: active ? `2px solid ${L.gold}` : "2px solid transparent",
                                                                color: active ? L.gold : L.textDim,
                                                                fontFamily: L.mono,
                                                                fontSize: 10,
                                                                fontWeight: active ? 600 : 400,
                                                                cursor: "pointer",
                                                            }}
                                                        >
                                                            {win}
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            <div style={{ display: "flex", border: `1px solid ${L.borderMuted}`, borderRadius: 12, margin: "6px 0" }}>
                                                <button
                                                    onClick={() => setChartMode("candles")}
                                                    style={{
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        gap: 4,
                                                        padding: "4px 9px",
                                                        border: "none",
                                                        background: chartMode === "candles" ? L.goldWash : "transparent",
                                                        color: chartMode === "candles" ? L.gold : L.textDim,
                                                        fontFamily: L.mono,
                                                        fontSize: 9,
                                                        cursor: "pointer",
                                                    }}
                                                >
                                                    <CandlestickChart size={11} />
                                                    CANDLES
                                                </button>
                                                <button
                                                    onClick={() => setChartMode("curve")}
                                                    style={{
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        gap: 4,
                                                        padding: "4px 9px",
                                                        border: "none",
                                                        borderLeft: `1px solid ${L.borderMuted}`,
                                                        background: chartMode === "curve" ? L.goldWash : "transparent",
                                                        color: chartMode === "curve" ? L.gold : L.textDim,
                                                        fontFamily: L.mono,
                                                        fontSize: 9,
                                                        cursor: "pointer",
                                                    }}
                                                >
                                                    <TrendingUp size={11} />
                                                    CURVE
                                                </button>
                                                <button
                                                    onClick={() => setChartMode("velocity")}
                                                    style={{
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        gap: 4,
                                                        padding: "4px 9px",
                                                        border: "none",
                                                        borderLeft: `1px solid ${L.borderMuted}`,
                                                        background: chartMode === "velocity" ? L.goldWash : "transparent",
                                                        color: chartMode === "velocity" ? L.gold : L.textDim,
                                                        fontFamily: L.mono,
                                                        fontSize: 9,
                                                        cursor: "pointer",
                                                    }}
                                                >
                                                    <BarChart3 size={11} />
                                                    CREDITS
                                                </button>
                                            </div>
                                        </div>

                                        <div style={{ padding: "14px 16px" }}>
                                            <SupportMomentumGraph points={profile.momentum_history} mode={chartMode} height={310} />
                                        </div>
                                    </div>

                                    {/* Bottom Tabs */}
                                    <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surface }}>
                                        <div style={{ display: "flex", borderBottom: `1px solid ${L.borderMuted}`, padding: "0 12px", overflowX: "auto" }}>
                                            {[
                                                { id: "surety" as const, label: "Surety & Support Seek" },
                                                { id: "ledger" as const, label: "Verification Ledger" },
                                                { id: "tape" as const, label: "Support Feed & Capacity" },
                                            ].map((tb) => {
                                                const active = profileBottomTab === tb.id;
                                                return (
                                                    <button
                                                        key={tb.id}
                                                        onClick={() => setProfileBottomTab(tb.id)}
                                                        style={{
                                                            padding: "10px 13px",
                                                            background: "transparent",
                                                            border: "none",
                                                            borderBottom: active ? `2px solid ${L.gold}` : "2px solid transparent",
                                                            color: active ? L.gold : L.textDim,
                                                            fontFamily: L.mono,
                                                            fontSize: 9,
                                                            fontWeight: active ? 600 : 400,
                                                            letterSpacing: "0.1em",
                                                            textTransform: "uppercase",
                                                            cursor: "pointer",
                                                            whiteSpace: "nowrap",
                                                        }}
                                                    >
                                                        {tb.label}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div style={{ padding: 16 }}>
                                            {profileBottomTab === "surety" && (
                                                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                                    <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surfaceAlt, padding: 12 }}>
                                                        <p style={{ fontFamily: L.mono, fontSize: 9, color: L.amber, letterSpacing: "0.12em", margin: "0 0 5px" }}>
                                                            SUPPORT SEEK STATEMENT
                                                        </p>
                                                        <p style={{ fontSize: 12, color: L.text, lineHeight: 1.55, margin: 0 }}>
                                                            {profile.support_seek_summary || profile.profile_summary}
                                                        </p>
                                                    </div>

                                                    <div style={{ border: `1px solid ${L.border}`, borderRadius: 12, background: L.goldSoft, padding: 12 }}>
                                                        <p style={{ fontFamily: L.mono, fontSize: 9, color: L.gold, letterSpacing: "0.12em", margin: "0 0 5px" }}>
                                                            NON-MONETARY MILESTONE SURETY
                                                        </p>
                                                        <p style={{ fontSize: 12, color: L.textMuted, lineHeight: 1.55, margin: 0 }}>
                                                            {profile.surety_pledge || "Non-monetary commitment focused strictly on verified shipping logs and early supporter beta access."}
                                                        </p>
                                                    </div>

                                                    {profile.surety_deliverables.length > 0 && (
                                                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                                            {profile.surety_deliverables.map((d, idx) => (
                                                                <div key={idx} style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surfaceAlt, padding: "8px 12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                                    <span style={{ fontFamily: L.mono, fontSize: 10, color: L.text }}>{d.title}</span>
                                                                    <VerificationPill label={d.status || "pledged"} />
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {profileBottomTab === "ledger" && (
                                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                                    {profile.claims.map((c) => (
                                                        <div key={c.key} style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surfaceAlt, padding: "10px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                                                            <div>
                                                                <p style={{ fontFamily: L.mono, fontSize: 10, color: L.text, margin: "0 0 3px" }}>{c.label}</p>
                                                                {Array.isArray(c.value) && c.value.length > 0 && (
                                                                    <p style={{ fontFamily: L.mono, fontSize: 9, color: L.textMuted, margin: 0 }}>
                                                                        {c.value.map((m) => MILESTONE_LABELS[String(m)] || String(m)).join(" · ")}
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <VerificationPill label={c.verification_label} />
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            {profileBottomTab === "tape" && (
                                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                                    <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12 }}>
                                                        <div style={{ padding: "8px 10px", borderBottom: `1px solid ${L.borderMuted}`, fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.1em" }}>
                                                            SUPPORT CAPACITY BANDS
                                                        </div>
                                                        {[0.25, 0.5, 0.75, 1.0].map((ratio, i) => {
                                                            const tierCredits = Math.round(profile.support_goal_credits * ratio);
                                                            const reached = profile.total_credits_backed >= tierCredits;
                                                            return (
                                                                <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "7px 10px", borderBottom: i < 3 ? `1px solid ${L.borderMuted}` : "none", fontFamily: L.mono, fontSize: 10 }}>
                                                                    <span style={{ color: L.textMuted }}>{Math.round(ratio * 100)}% Seek</span>
                                                                    <span style={{ color: reached ? L.gold : L.textDim }}>{tierCredits} Cr {reached ? "✓" : ""}</span>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>

                                                    <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12 }}>
                                                        <div style={{ padding: "8px 10px", borderBottom: `1px solid ${L.borderMuted}`, fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.1em" }}>
                                                            RECENT SUPPORT TAPE
                                                        </div>
                                                        {profile.recent_support_feed.length === 0 ? (
                                                            <div style={{ padding: 12, fontFamily: L.mono, fontSize: 10, color: L.textDim }}>
                                                                No Credit backings yet.
                                                            </div>
                                                        ) : (
                                                            profile.recent_support_feed.slice(0, 6).map((item, i) => (
                                                                <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "7px 10px", borderBottom: i < 5 ? `1px solid ${L.borderMuted}` : "none", fontFamily: L.mono, fontSize: 10 }}>
                                                                    <span style={{ color: L.gold }}>+{item.credits} Credits</span>
                                                                    <span style={{ color: L.textDim }}>{formatAge(item.created_at)}</span>
                                                                </div>
                                                            ))
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* RIGHT RAIL: Support Startup Ticket */}
                                <div style={{ border: `1px solid ${L.border}`, borderRadius: 12, background: L.surface, padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                        <span style={{ fontFamily: L.mono, fontSize: 9, letterSpacing: "0.14em", color: L.gold, textTransform: "uppercase" }}>
                                            Support Startup Ticket
                                        </span>
                                        <Activity size={13} color={L.amber} />
                                    </div>

                                    <NoticeBanner compact />

                                    <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surfaceAlt, padding: "10px 12px", fontFamily: L.mono, fontSize: 10, display: "flex", flexDirection: "column", gap: 5 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between" }}>
                                            <span style={{ color: L.textDim }}>YOUR WALLET</span>
                                            <span style={{ color: L.gold }}>{wallet ? `${wallet.balance} Credits` : "—"}</span>
                                        </div>
                                        <div style={{ display: "flex", justifyContent: "space-between" }}>
                                            <span style={{ color: L.textDim }}>BACKED HERE</span>
                                            <span style={{ color: L.text }}>{profile.user_backed_credits} / {profile.max_credits_per_startup}</span>
                                        </div>
                                    </div>

                                    {profile.is_own_company ? (
                                        <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, padding: 12, fontFamily: L.mono, fontSize: 10, color: L.textMuted }}>
                                            Founders cannot back their own company.
                                        </div>
                                    ) : (
                                        <>
                                            <label style={{ fontFamily: L.mono, fontSize: 9, color: L.textDim, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                                                Credits to Allocate (Final)
                                                <input
                                                    type="number"
                                                    min={1}
                                                    max={Math.max(1, profile.max_credits_per_startup - profile.user_backed_credits)}
                                                    value={backCredits}
                                                    onChange={(e) => setBackCredits(e.target.value)}
                                                    style={{ width: "100%", marginTop: 6, background: L.surfaceAlt, border: `1px solid ${L.border}`, color: L.text, fontFamily: L.mono, fontSize: 15, padding: "9px 12px", borderRadius: 12, outline: "none" }}
                                                />
                                            </label>

                                            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                                                {[25, 50, 100, 250].map((amt) => (
                                                    <button
                                                        key={amt}
                                                        type="button"
                                                        onClick={() => setBackCredits(String(Math.min(amt, Math.max(1, profile.max_credits_per_startup - profile.user_backed_credits))))}
                                                        style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: "transparent", color: L.gold, fontFamily: L.mono, fontSize: 9, padding: "6px 0", cursor: "pointer" }}
                                                    >
                                                        {amt}
                                                    </button>
                                                ))}
                                            </div>

                                            <button
                                                onClick={handleBackStartup}
                                                disabled={backingBusy || profile.user_backed_credits >= profile.max_credits_per_startup}
                                                style={{ width: "100%", background: L.gold, border: `1px solid ${L.gold}`, color: L.bg, fontFamily: L.mono, fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", padding: "11px 16px", borderRadius: 12, cursor: "pointer", textTransform: "uppercase", opacity: backingBusy ? 0.6 : 1 }}
                                            >
                                                {backingBusy ? "Processing..." : "Back"}
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* ── 3. JOIN THE LEAGUE + SUPPORT SEEK + ENCRYPTED UPLOAD ── */}
            {!loading && subView === "join" && (
                loadingCompanies ? (
                    <div style={{ border: `1px solid ${L.border}`, borderRadius: 14, background: L.surface, padding: 36, fontFamily: L.mono, fontSize: 11, color: L.textMuted }}>
                        Loading registered company profile...
                    </div>
                ) : !selectedCompany ? (
                    <div style={{ border: `1px solid ${L.border}`, borderRadius: 14, background: L.surface, padding: 32, display: "flex", flexDirection: "column", gap: 14, maxWidth: 680 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <Building2 size={20} color={L.gold} />
                            <h3 style={{ fontFamily: L.serif, fontSize: 22, margin: 0, color: L.text }}>
                                Register Your Primary Company First
                            </h3>
                        </div>
                        <NoticeBanner compact />
                        <p style={{ fontFamily: L.mono, fontSize: 11, color: L.textMuted, lineHeight: 1.65, margin: 0 }}>
                            Startup identity, legal incorporation details, primary founder contact, and core compliance records live in one canonical Registry. Register your company once in My Company, then publish your Support Seek here.
                        </p>
                        <div>
                            <Link
                                href="/company"
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 8,
                                    background: L.gold,
                                    color: L.bg,
                                    padding: "10px 18px",
                                    fontFamily: L.mono,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    letterSpacing: "0.12em",
                                    textTransform: "uppercase",
                                    textDecoration: "none",
                                    borderRadius: 12,
                                }}
                            >
                                <Building2 size={13} />
                                Open My Company Registry
                            </Link>
                        </div>
                    </div>
                ) : (
                <div className="fq-league-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 380px", gap: 20 }}>
                    <div style={{ border: `1px solid ${L.border}`, borderRadius: 14, background: L.surface, padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
                        <h3 style={{ fontFamily: L.serif, fontSize: 20, margin: 0, color: L.text }}>
                            Join the League & Publish Support Seek
                        </h3>
                        <NoticeBanner compact />

                        {/* Canonical Company Selector & Read-Only Identity */}
                        <div style={{ border: `1px solid ${L.border}`, borderRadius: 12, background: L.surfaceAlt, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <Building2 size={14} color={L.gold} />
                                    <span style={{ fontFamily: L.mono, fontSize: 9, color: L.gold, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                                        Registered Company Profile
                                    </span>
                                </div>
                                <Link href="/company" style={{ fontFamily: L.mono, fontSize: 9, color: L.gold, textDecoration: "underline", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                                    Edit in My Company
                                </Link>
                            </div>

                            {registeredCompanies.length > 1 && (
                                <select
                                    value={selectedCompany.id}
                                    onChange={(e) => {
                                        const chosen = registeredCompanies.find((c) => c.id === e.target.value);
                                        if (chosen) {
                                            setSelectedCompanyId(chosen.id);
                                            applyCompanyFields(chosen);
                                        }
                                    }}
                                    style={{ width: "100%", background: L.bg, border: `1px solid ${L.borderMuted}`, color: L.text, padding: "8px 10px", fontFamily: L.mono, fontSize: 11, borderRadius: 12 }}
                                >
                                    {registeredCompanies.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.company_name} ({c.cin_or_ein}) {c.is_default ? "— Active" : ""}
                                        </option>
                                    ))}
                                </select>
                            )}

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontFamily: L.mono, fontSize: 10 }}>
                                <div>
                                    <span style={{ color: L.textDim, fontSize: 8, display: "block" }}>STARTUP NAME</span>
                                    <span style={{ color: L.text, fontWeight: 700 }}>{selectedCompany.company_name}</span>
                                </div>
                                <div>
                                    <span style={{ color: L.textDim, fontSize: 8, display: "block" }}>CIN / REGISTRATION ID</span>
                                    <span style={{ color: L.text }}>{selectedCompany.cin_or_ein || "Not Provided"}</span>
                                </div>
                                <div>
                                    <span style={{ color: L.textDim, fontSize: 8, display: "block" }}>SECTOR & STAGE</span>
                                    <span style={{ color: L.textMuted }}>{selectedCompany.sector} · {selectedCompany.stage}</span>
                                </div>
                                <div>
                                    <span style={{ color: L.textDim, fontSize: 8, display: "block" }}>PRIMARY CONTACT</span>
                                    <span style={{ color: L.textMuted }}>{selectedCompany.primary_contact_name}</span>
                                </div>
                            </div>
                            <p style={{ fontFamily: L.mono, fontSize: 10, color: L.textMuted, margin: 0, lineHeight: 1.5 }}>
                                {selectedCompany.profile_summary}
                            </p>
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                                <VerificationPill label={`KYB: ${selectedCompany.kyb_status}`} />
                                <VerificationPill label={`KYC: ${selectedCompany.kyc_status}`} />
                                {selectedCompany.dpiit_recognized && (
                                    <span style={{ fontFamily: L.mono, fontSize: 9, color: L.gold, border: `1px solid ${L.border}`, borderRadius: 8, padding: "2px 7px" }}>
                                        DPIIT {selectedCompany.dpiit_number || "Recognized"}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div style={{ border: `1px solid ${L.border}`, borderRadius: 12, background: L.surfaceAlt, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                            <p style={{ fontFamily: L.mono, fontSize: 9, color: L.gold, letterSpacing: "0.12em", margin: 0 }}>
                                SUPPORT SEEK & NON-MONETARY MILESTONE SURETY
                            </p>
                            <div style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: 10 }}>
                                <label style={{ fontFamily: L.mono, fontSize: 9, color: L.textDim }}>
                                    SUPPORT GOAL (CREDITS)
                                    <input type="number" min={100} value={supportGoalInput} onChange={(e) => setSupportGoalInput(e.target.value)} style={{ width: "100%", marginTop: 4, background: L.bg, border: `1px solid ${L.borderMuted}`, borderRadius: 12, color: L.text, padding: "7px 9px", fontFamily: L.mono, fontSize: 12 }} />
                                </label>
                                <label style={{ fontFamily: L.mono, fontSize: 9, color: L.textDim }}>
                                    WHAT SUPPORT WE SEEK
                                    <input value={supportSeekInput} onChange={(e) => setSupportSeekInput(e.target.value)} placeholder="e.g. Seeking 250 beta testers and enterprise pilots" style={{ width: "100%", marginTop: 4, background: L.bg, border: `1px solid ${L.borderMuted}`, borderRadius: 12, color: L.text, padding: "7px 9px", fontFamily: L.mono, fontSize: 12 }} />
                                </label>
                            </div>
                            <label style={{ fontFamily: L.mono, fontSize: 9, color: L.textDim }}>
                                SURETY PLEDGE (NON-MONETARY MILESTONE COMMITMENT)
                                <input value={suretyPledgeInput} onChange={(e) => setSuretyPledgeInput(e.target.value)} placeholder="e.g. Monthly verified shipping logs + priority beta access for supporters" style={{ width: "100%", marginTop: 4, background: L.bg, border: `1px solid ${L.borderMuted}`, borderRadius: 12, color: L.text, padding: "7px 9px", fontFamily: L.mono, fontSize: 12 }} />
                            </label>
                            <label style={{ fontFamily: L.mono, fontSize: 9, color: L.textDim }}>
                                DELIVERABLES (ONE PER LINE)
                                <textarea rows={2} value={deliverablesInput} onChange={(e) => setDeliverablesInput(e.target.value)} style={{ width: "100%", marginTop: 4, background: L.bg, border: `1px solid ${L.borderMuted}`, borderRadius: 12, color: L.text, padding: "7px 9px", fontFamily: L.mono, fontSize: 11 }} />
                            </label>
                        </div>

                        <div>
                            <p style={{ fontFamily: L.mono, fontSize: 9, color: L.textDim, letterSpacing: "0.1em", margin: "0 0 8px" }}>
                                TRACTION MILESTONES (SELF-DECLARED UNTIL VERIFIED)
                            </p>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                {Object.entries(MILESTONE_LABELS).map(([key, label]) => {
                                    const checked = declaredMilestones.includes(key);
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() =>
                                                setDeclaredMilestones((prev) =>
                                                    prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
                                                )
                                            }
                                            style={{
                                                border: `1px solid ${checked ? L.gold : L.borderMuted}`,
                                                background: checked ? L.goldWash : "transparent",
                                                color: checked ? L.gold : L.textMuted,
                                                fontFamily: L.mono,
                                                fontSize: 9,
                                                padding: "6px 10px",
                                                borderRadius: 12,
                                                cursor: "pointer",
                                            }}
                                        >
                                            {label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 6 }}>
                            <label style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: L.mono, fontSize: 10, color: L.gold }}>
                                <input type="checkbox" checked={declAccepted} onChange={(e) => setDeclAccepted(e.target.checked)} />
                                I accept Startup League eligibility and non-monetary participation declarations
                            </label>
                        </div>

                        <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                            <button type="button" onClick={() => handleSaveEntry(false)} disabled={submittingEntry} style={{ background: "transparent", border: `1px solid ${L.border}`, color: L.gold, fontFamily: L.mono, fontSize: 10, letterSpacing: "0.12em", padding: "10px 16px", borderRadius: 12, cursor: "pointer", textTransform: "uppercase" }}>
                                Save Draft
                            </button>
                            <button type="button" onClick={() => handleSaveEntry(true)} disabled={submittingEntry} style={{ background: L.gold, border: `1px solid ${L.gold}`, color: L.bg, fontFamily: L.mono, fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", padding: "10px 18px", borderRadius: 12, cursor: "pointer", textTransform: "uppercase" }}>
                                {submittingEntry ? "Saving..." : "Join the League"}
                            </button>
                        </div>
                    </div>

                    {/* Encrypted Document Uploads Column */}
                    <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 14, background: L.surface, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <p style={{ fontFamily: L.mono, fontSize: 9, letterSpacing: "0.14em", color: L.gold, margin: 0, textTransform: "uppercase" }}>
                                Verification Vault
                            </p>
                            <Lock size={13} color={L.amber} />
                        </div>

                        {!myEntries[0] ? (
                            <p style={{ fontFamily: L.mono, fontSize: 10, color: L.textMuted, lineHeight: 1.5 }}>
                                Save or submit your startup entry first to unlock encrypted PDF/PNG/JPG document uploads.
                            </p>
                        ) : (
                            <>
                                <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, padding: "10px 12px", background: L.surfaceAlt }}>
                                    <p style={{ fontFamily: L.mono, fontSize: 9, color: L.textDim, margin: "0 0 4px" }}>CURRENT ENTRY STATUS</p>
                                    <VerificationPill label={myEntries[0].status} />
                                </div>
                                {requiredDocTypes.map((docType) => {
                                    const uploaded = (myEntries[0].documents || []).find((d: any) => d.type === docType);
                                    const companyCertMeta =
                                        docType === "incorporation_certificate"
                                            ? selectedCompany.compliance_docs?.cert_incorporation
                                            : null;
                                    const docLabel = DOC_TYPE_LABELS[docType] || docType;

                                    return (
                                        <div key={docType} style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, padding: "12px", background: L.surfaceAlt, display: "flex", flexDirection: "column", gap: 8 }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                <span style={{ fontFamily: L.mono, fontSize: 10, color: L.text }}>
                                                    {docLabel}
                                                </span>
                                                <VerificationPill label={uploaded ? uploaded.status : "Missing"} />
                                            </div>
                                            {uploaded?.rejection_reason && (
                                                <p style={{ fontFamily: L.mono, fontSize: 9, color: L.gold, margin: 0 }}>
                                                    Note: {uploaded.rejection_reason}
                                                </p>
                                            )}
                                            {companyCertMeta?.vault_doc_id && (!uploaded || uploaded.status === "rejected") && (
                                                <button
                                                    type="button"
                                                    disabled={uploadingType === docType}
                                                    onClick={() =>
                                                        handleAttachVaultDoc(myEntries[0].id, docType, {
                                                            id: companyCertMeta.vault_doc_id,
                                                            title: companyCertMeta.original_filename || "Certificate of Incorporation",
                                                            filename: companyCertMeta.original_filename || "Certificate of Incorporation",
                                                        })
                                                    }
                                                    style={{
                                                        background: L.goldWash,
                                                        border: `1px solid ${L.border}`, borderRadius: 12,
                                                        color: L.gold,
                                                        fontFamily: L.mono,
                                                        fontSize: 9,
                                                        padding: "6px 10px",
                                                        cursor: "pointer",
                                                        textAlign: "left",
                                                        textTransform: "uppercase",
                                                    }}
                                                >
                                                    {uploadingType === docType
                                                        ? "Linking from My Company..."
                                                        : `1-Click Attach Company Vault Cert (${companyCertMeta.original_filename || "COA"})`}
                                                </button>
                                            )}
                                            <VaultDocumentPicker
                                                label={`Attach ${docLabel}`}
                                                category="legal"
                                                disabled={uploadingType === docType}
                                                selectedFilename={uploaded ? `${docLabel} (${uploaded.status})` : null}
                                                onSelect={(vdoc) => handleAttachVaultDoc(myEntries[0].id, docType, vdoc)}
                                            />
                                        </div>
                                    );
                                })}
                            </>
                        )}
                    </div>
                </div>
                )
            )}

            {/* ── 4. CREDITS WALLET VIEW ── */}
            {!loading && subView === "wallet" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <NoticeBanner />
                    {!wallet ? (
                        <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 14, background: L.surface, padding: 28, textAlign: "center", fontFamily: L.mono, fontSize: 10, color: L.textMuted }}>
                            Sign in during an active Startup League season to access your 1,000 free Credits.
                        </div>
                    ) : (
                        <>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
                                <div style={{ border: `1px solid ${L.border}`, borderRadius: 12, background: L.surface, padding: 18 }}>
                                    <p style={{ fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.14em", margin: "0 0 6px" }}>AVAILABLE CREDITS</p>
                                    <p style={{ fontFamily: L.mono, fontSize: 28, color: L.gold, margin: 0, fontWeight: 600 }}>{wallet.balance}</p>
                                </div>
                                <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surface, padding: 18 }}>
                                    <p style={{ fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.14em", margin: "0 0 6px" }}>SEASON GRANT</p>
                                    <p style={{ fontFamily: L.mono, fontSize: 22, color: L.text, margin: 0 }}>{wallet.credits_per_user} Credits</p>
                                </div>
                                <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surface, padding: 18 }}>
                                    <p style={{ fontFamily: L.mono, fontSize: 8, color: L.textDim, letterSpacing: "0.14em", margin: "0 0 6px" }}>PER-STARTUP LIMIT</p>
                                    <p style={{ fontFamily: L.mono, fontSize: 22, color: L.text, margin: 0 }}>{wallet.max_credits_per_startup} Max</p>
                                </div>
                            </div>

                            <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surface, padding: 18 }}>
                                <p style={{ fontFamily: L.mono, fontSize: 9, letterSpacing: "0.14em", color: L.amber, margin: "0 0 12px", textTransform: "uppercase" }}>
                                    Final Backing History
                                </p>
                                {wallet.backings.length === 0 ? (
                                    <p style={{ fontFamily: L.mono, fontSize: 10, color: L.textMuted, margin: 0 }}>No startups backed yet this season.</p>
                                ) : (
                                    wallet.backings.map((b) => (
                                        <div key={b.id} style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: `1px solid ${L.borderMuted}`, fontFamily: L.mono, fontSize: 11 }}>
                                            <span style={{ color: L.textMuted }}>Entry {b.entry_id.slice(0, 8)}</span>
                                            <span style={{ color: L.gold }}>{b.credits} Credits</span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </>
                    )}
                </div>
            )}

            {/* ── 5. ADMIN REVIEW PANEL ── */}
            {!loading && subView === "admin" && isAdmin && (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {adminEntries.length === 0 ? (
                        <div style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 14, background: L.surface, padding: 28, fontFamily: L.mono, fontSize: 10, color: L.textMuted }}>
                            No Startup League submissions in queue.
                        </div>
                    ) : (
                        adminEntries.map((item) => (
                            <div key={item.id} style={{ border: `1px solid ${L.border}`, borderRadius: 14, background: L.surface, padding: 20 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                                    <div>
                                        <h4 style={{ fontFamily: L.serif, fontSize: 18, margin: 0, color: L.text }}>{item.company_name}</h4>
                                        <p style={{ fontFamily: L.mono, fontSize: 10, color: L.textMuted, margin: "3px 0 0" }}>
                                            {item.company_id} · Status: {item.status} · Score: {item.league_score}
                                        </p>
                                    </div>
                                    <VerificationPill label={item.status} />
                                </div>
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    {(item.documents || []).map((doc: any) => (
                                        <div key={doc.id} style={{ border: `1px solid ${L.borderMuted}`, borderRadius: 12, background: L.surfaceAlt, padding: "10px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                                            <div style={{ fontFamily: L.mono, fontSize: 10 }}>
                                                <span style={{ color: L.text }}>{DOC_TYPE_LABELS[doc.type] || doc.type}</span>{" "}
                                                <span style={{ color: L.textDim }}>({doc.status})</span>
                                            </div>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                <input placeholder="Rejection note" value={rejectReasons[doc.id] || ""} onChange={(e) => setRejectReasons((p) => ({ ...p, [doc.id]: e.target.value }))} style={{ background: L.bg, border: `1px solid ${L.borderMuted}`, color: L.text, fontFamily: L.mono, fontSize: 10, padding: "4px 8px", borderRadius: 12 }} />
                                                <button type="button" disabled={adminBusyId === doc.id} onClick={() => handleReviewDoc(doc.id, "verified", true, true)} style={{ background: L.gold, color: L.bg, border: "none", padding: "5px 10px", fontFamily: L.mono, fontSize: 9, fontWeight: 700, cursor: "pointer", textTransform: "uppercase" }}>
                                                    <Award size={10} style={{ display: "inline", marginRight: 4 }} />
                                                    Verify + Pass Gates
                                                </button>
                                                <button type="button" disabled={adminBusyId === doc.id} onClick={() => handleReviewDoc(doc.id, "rejected")} style={{ background: "transparent", border: `1px solid ${L.border}`, borderRadius: 8, color: L.gold, padding: "5px 10px", fontFamily: L.mono, fontSize: 9, cursor: "pointer", textTransform: "uppercase" }}>
                                                    <XCircle size={10} style={{ display: "inline", marginRight: 4 }} />
                                                    Reject
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            )}
        </section>
    );
}

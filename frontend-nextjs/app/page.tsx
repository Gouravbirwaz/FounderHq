"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
    Mic, Users, FileText, ArrowRight, ChevronRight, Zap,
    Check, Sparkles, Shield, Rocket, MessageSquare, Landmark,
    ArrowUpRight
} from "lucide-react";

// ─── Design Tokens ───────────────────────────────────────────────────────────
const BG       = "var(--surface-0, #000000)";
const BG_CARD  = "var(--card-bg, #0C0C0E)";
const BG_LIFT  = "var(--surface-2, #121216)";
const BORDER   = "var(--surface-3)";
const GOLD     = "var(--accent-violet, #FFFFFF)";
const GOLD_DIM = "var(--accent-soft)";
const WHITE    = "var(--text-primary, #FFFFFF)";
const MUTED    = "var(--text-tertiary, #71717A)";
const MUTED_LG = "var(--text-tertiary, #71717A)";

// ─── Data ─────────────────────────────────────────────────────────────────────
const STATS = [
    { value: "2,500+", label: "Active Founders" },
    { value: "₹150 Cr+", label: "Capital Pledged" },
    { value: "350+", label: "Verified Investors" },
    { value: "94%", label: "Pitch Connection Rate" },
];

const FEATURES = [
    {
        icon: Mic,
        label: "Pitch Infrastructure",
        title: "Real-Time Collaborative Huddles",
        body: "Launch WebRTC video and audio sessions instantly — for live investor pitches, mentor sessions, or co-founder consultations.",
        cta: "Launch a Huddle",
        href: "/register?plan=free",
    },
    {
        icon: Landmark,
        label: "Equity Management",
        title: "Cap Table & Funding Modeller",
        body: "Model dilution across multiple scenarios, manage shareholder distributions, and prepare structured funding round documentation.",
        cta: "Model a Round",
        href: "/register?plan=free",
    },
    {
        icon: FileText,
        label: "Document Security",
        title: "Secure Document Vault",
        body: "Permission-controlled storage for pitch decks, term sheets, and due diligence materials — shared only with the right people.",
        cta: "Open Vault",
        href: "/register?plan=free",
    },
    {
        icon: Users,
        label: "Network",
        title: "Founder & Investor Directory",
        body: "Discover verified early-stage founders and active angel investors, filtered by sector, cheque size, and funding stage.",
        cta: "Browse Directory",
        href: "/register?plan=free",
    },
    {
        icon: Zap,
        label: "Live Pitching",
        title: "Live Pitch Rooms",
        body: "A dedicated session layer with real-time investor presence tracking and live commitment signals during structured pitch events.",
        cta: "Create Session",
        href: "/register?plan=free",
    },
    {
        icon: MessageSquare,
        label: "Community",
        title: "Founder Feed",
        body: "Share company updates, request warm introductions, and exchange insights with a vetted network of technology founders.",
        cta: "View Community",
        href: "/register?plan=free",
    },
];

const PRICING = [
    {
        id: "free",
        name: "Starter",
        price: "₹0",
        period: "Free, always",
        description: "For founders exploring the platform and beginning their fundraising journey.",
        features: [
            "3 Huddle calls per month (30 min. each)",
            "100 MB Document Vault",
            "One Cap Table scenario",
            "View live fundraise sessions",
            "Read-only community access",
        ],
        cta: "Get Started Free",
        popular: false,
    },
    {
        id: "pro",
        name: "Founder Pro",
        price: "₹999",
        period: "per month",
        description: "For founders actively fundraising and managing investor relationships.",
        features: [
            "Unlimited Huddle calls (60 min. each)",
            "5 GB Document Vault",
            "Five Cap Table scenarios",
            "One live pitch room per month",
            "Full community access — post and connect",
            "Priority email support",
        ],
        cta: "Start Founder Pro",
        popular: true,
    },
    {
        id: "scale",
        name: "Startup Scale",
        price: "₹4,999",
        period: "per month",
        description: "For established startups running structured, ongoing fundraising operations.",
        features: [
            "Unlimited Huddle calls, no time limit",
            "50 GB Document Vault",
            "Unlimited Cap Table models with export",
            "Unlimited live pitch rooms",
            "Verified Founder badge and visibility priority",
            "Dedicated Customer Success Manager",
        ],
        cta: "Talk to Sales",
        popular: false,
    },
];

// ─── Global Reset Injection ───────────────────────────────────────────────────
function GlobalReset() {
    return (
        <style>{`
            *, *::before, *::after {
                box-sizing: border-box;
                margin: 0;
                padding: 0;
            }
            body {
                margin: 0;
                padding: 0;
            }
            a {
                text-decoration: none;
            }
        `}</style>
    );
}

// ─── Shared inner container ───────────────────────────────────────────────────
const INNER: React.CSSProperties = {
    margin: "0 auto",
    width: "100%",
    maxWidth: "1200px",
    padding: "0 40px",
};

function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <p style={{
            fontSize: "10px",
            fontWeight: 700,
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            color: GOLD,
            marginBottom: "12px",
        }}>
            {children}
        </p>
    );
}

function Rule() {
    return <div style={{ height: "1px", width: "100%", backgroundColor: BORDER }} />;
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function LandingPage() {
    const router = useRouter();

    React.useEffect(() => {
        if (typeof window !== "undefined") {
            const token = localStorage.getItem("auth_token");
            if (token) router.push("/dashboard");
        }
    }, [router]);

    return (
        <>
            <GlobalReset />
            <div style={{
                minHeight: "100vh",
                display: "flex",
                flexDirection: "column",
                fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                WebkitFontSmoothing: "antialiased",
                backgroundColor: BG,
                color: WHITE,
                overflowX: "hidden",
                width: "100%",
            }}>

                {/* ── Navigation ─────────────────────────────────────────── */}
                <header style={{
                    position: "sticky",
                    top: 0,
                    zIndex: 50,
                    width: "100%",
                    borderBottom: `1px solid ${BORDER}`,
                    backgroundColor: "rgba(8,8,10,0.90)",
                    backdropFilter: "blur(16px)",
                }}>
                    <div style={{
                        ...INNER,
                        display: "flex",
                        height: "60px",
                        alignItems: "center",
                        justifyContent: "space-between",
                    }}>
                        <Link href="/" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <div style={{
                                display: "flex",
                                height: "28px",
                                width: "28px",
                                alignItems: "center",
                                justifyContent: "center",
                                overflow: "hidden",
                                borderRadius: "6px",
                                border: `1px solid ${BORDER}`,
                                backgroundColor: BG_LIFT,
                                flexShrink: 0,
                            }}>
                                <img src="/logo.png" alt="FounderHQ" style={{ height: "100%", width: "100%", objectFit: "cover" }} />
                            </div>
                            <span style={{ fontSize: "13px", fontWeight: 800, letterSpacing: "-0.02em", color: WHITE }}>
                                FounderHQ
                            </span>
                        </Link>

                        <nav style={{ display: "flex", alignItems: "center", gap: "24px" }}>
                            <Link href="/login" style={{ fontSize: "13px", fontWeight: 500, color: MUTED }}>
                                Sign In
                            </Link>
                            <Link href="/register" style={{
                                borderRadius: "9999px",
                                backgroundColor: "var(--accent-cta, #D5EC5C)",
                                padding: "8px 18px",
                                fontSize: "12px",
                                fontWeight: 700,
                                color: "var(--accent-contrast, #0C0D0E)",
                                letterSpacing: "0.01em",
                            }}>
                                Apply Now
                            </Link>
                        </nav>
                    </div>
                </header>

                {/* ── Hero ───────────────────────────────────────────────── */}
                <section style={{ position: "relative", zIndex: 10, width: "100%" }}>
                    <div style={{ ...INNER, paddingTop: "96px", paddingBottom: "80px" }}>
                        <div style={{ marginBottom: "28px" }}>
                            <SectionLabel>The Startup Command Center · India</SectionLabel>
                            <Rule />
                        </div>

                        <h1 style={{
                            fontFamily: "'Plus Jakarta Sans', 'Outfit', sans-serif",
                            fontSize: "clamp(38px, 6vw, 72px)",
                            fontWeight: 800,
                            lineHeight: 1.04,
                            letterSpacing: "-0.03em",
                            color: WHITE,
                            maxWidth: "820px",
                            marginBottom: "28px",
                        }}>
                            Where early-stage founders{" "}
                            <span style={{ color: GOLD }}>find their edge.</span>
                        </h1>

                        <p style={{
                            fontSize: "15px",
                            lineHeight: 1.65,
                            color: MUTED,
                            maxWidth: "480px",
                            marginBottom: "36px",
                        }}>
                            Connect with strategic capital, present to active investors in structured live rooms,
                            and manage your equity — purpose-built for zero-to-one founders in India.
                        </p>

                        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
                            <Link href="/register" style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "8px",
                                borderRadius: "9999px",
                                backgroundColor: "var(--accent-cta, #D5EC5C)",
                                padding: "12px 24px",
                                fontSize: "13px",
                                fontWeight: 700,
                                color: "var(--accent-contrast, #0C0D0E)",
                                letterSpacing: "0.01em",
                            }}>
                                Get Started Free <ArrowRight style={{ height: "14px", width: "14px" }} />
                            </Link>
                            <Link href="/login" style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "8px",
                                borderRadius: "6px",
                                border: `1px solid ${BORDER}`,
                                backgroundColor: BG_LIFT,
                                padding: "12px 24px",
                                fontSize: "13px",
                                fontWeight: 600,
                                color: MUTED,
                            }}>
                                Open Workspace
                            </Link>
                        </div>
                    </div>
                </section>

                {/* ── Stats Band ─────────────────────────────────────────── */}
                <div style={{
                    position: "relative",
                    zIndex: 10,
                    width: "100%",
                    borderTop: `1px solid ${BORDER}`,
                    borderBottom: `1px solid ${BORDER}`,
                    backgroundColor: BG_CARD,
                }}>
                    <div style={{ ...INNER }}>
                        <div style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(4, 1fr)",
                        }}>
                            {STATS.map((stat, i) => (
                                <div key={i} style={{
                                    padding: "28px 32px",
                                    borderRight: i < STATS.length - 1 ? `1px solid ${BORDER}` : "none",
                                }}>
                                    <div style={{
                                        fontFamily: "Georgia, 'Times New Roman', serif",
                                        fontSize: "32px",
                                        fontWeight: 700,
                                        letterSpacing: "-0.03em",
                                        color: WHITE,
                                        lineHeight: 1,
                                        marginBottom: "6px",
                                    }}>
                                        {stat.value}
                                    </div>
                                    <div style={{
                                        fontSize: "10px",
                                        fontWeight: 600,
                                        letterSpacing: "0.12em",
                                        textTransform: "uppercase",
                                        color: MUTED,
                                    }}>
                                        {stat.label}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* ── Features ───────────────────────────────────────────── */}
                <section style={{ position: "relative", zIndex: 10, width: "100%" }}>
                    <div style={{ ...INNER, paddingTop: "80px", paddingBottom: "80px" }}>
                        <div style={{ marginBottom: "48px" }}>
                            <SectionLabel>Platform Capabilities</SectionLabel>
                            <h2 style={{
                                fontFamily: "Georgia, 'Times New Roman', serif",
                                fontSize: "clamp(24px, 3.5vw, 40px)",
                                fontWeight: 700,
                                letterSpacing: "-0.025em",
                                color: WHITE,
                                marginBottom: "10px",
                                lineHeight: 1.1,
                            }}>
                                Everything your startup needs to raise.
                            </h2>
                            <p style={{ fontSize: "14px", color: MUTED, maxWidth: "480px", lineHeight: 1.6 }}>
                                From your first investor conversation to a closed round — structured tools for every stage of the fundraising process.
                            </p>
                        </div>

                        <Rule />

                        <div style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(3, 1fr)",
                        }}>
                            {FEATURES.map((feature, i) => {
                                const Icon = feature.icon;
                                const col = i % 3;
                                const row = Math.floor(i / 3);
                                const totalRows = Math.ceil(FEATURES.length / 3);
                                const isLastCol = col === 2;
                                const isLastRow = row === totalRows - 1;
                                return (
                                    <div
                                        key={i}
                                        style={{
                                            padding: "32px 28px",
                                            borderRight: !isLastCol ? `1px solid ${BORDER}` : "none",
                                            borderBottom: !isLastRow ? `1px solid ${BORDER}` : "none",
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: "16px",
                                            transition: "background-color 0.2s",
                                            cursor: "default",
                                        }}
                                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = BG_CARD)}
                                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = "transparent")}
                                    >
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                            <span style={{
                                                fontSize: "9px",
                                                fontWeight: 700,
                                                letterSpacing: "0.14em",
                                                textTransform: "uppercase",
                                                color: MUTED,
                                            }}>
                                                {feature.label}
                                            </span>
                                            <div style={{
                                                display: "flex",
                                                height: "32px",
                                                width: "32px",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                borderRadius: "6px",
                                                border: `1px solid ${GOLD_DIM}`,
                                                backgroundColor: GOLD_DIM,
                                                color: GOLD,
                                                flexShrink: 0,
                                            }}>
                                                <Icon style={{ height: "14px", width: "14px" }} />
                                            </div>
                                        </div>

                                        <h3 style={{
                                            fontSize: "14px",
                                            fontWeight: 700,
                                            letterSpacing: "-0.01em",
                                            color: WHITE,
                                            lineHeight: 1.3,
                                        }}>
                                            {feature.title}
                                        </h3>

                                        <p style={{
                                            fontSize: "12px",
                                            lineHeight: 1.65,
                                            color: MUTED,
                                            flexGrow: 1,
                                        }}>
                                            {feature.body}
                                        </p>

                                        <Link href={feature.href} style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: "4px",
                                            fontSize: "11px",
                                            fontWeight: 700,
                                            color: GOLD,
                                            letterSpacing: "0.01em",
                                        }}>
                                            {feature.cta}
                                            <ChevronRight style={{ height: "12px", width: "12px" }} />
                                        </Link>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* ── Pricing ────────────────────────────────────────────── */}
                <div style={{
                    position: "relative",
                    zIndex: 10,
                    width: "100%",
                    borderTop: `1px solid ${BORDER}`,
                    backgroundColor: BG_CARD,
                }}>
                    <div style={{ ...INNER, paddingTop: "80px", paddingBottom: "80px" }}>
                        <div style={{ marginBottom: "48px" }}>
                            <SectionLabel>Plans & Pricing</SectionLabel>
                            <h2 style={{
                                fontFamily: "Georgia, 'Times New Roman', serif",
                                fontSize: "clamp(24px, 3.5vw, 40px)",
                                fontWeight: 700,
                                letterSpacing: "-0.025em",
                                color: WHITE,
                                marginBottom: "10px",
                                lineHeight: 1.1,
                            }}>
                                Straightforward pricing, no lock-ins.
                            </h2>
                            <p style={{ fontSize: "14px", color: MUTED, maxWidth: "420px", lineHeight: 1.6 }}>
                                Choose a plan that matches your fundraising stage. Upgrade or downgrade at any time.
                            </p>
                        </div>

                        <div style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(3, 1fr)",
                            gap: "20px",
                            alignItems: "stretch",
                        }}>
                            {PRICING.map((plan, i) => (
                                <div key={i} style={{
                                    position: "relative",
                                    display: "flex",
                                    flexDirection: "column",
                                    borderRadius: "10px",
                                    border: plan.popular ? `1.5px solid ${GOLD}` : `1px solid ${BORDER}`,
                                    backgroundColor: plan.popular ? "var(--surface-2)" : BG,
                                    padding: "32px",
                                }}>
                                    {plan.popular && (
                                        <div style={{
                                            position: "absolute",
                                            top: "-12px",
                                            left: "50%",
                                            transform: "translateX(-50%)",
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: "4px",
                                            borderRadius: "100px",
                                            backgroundColor: GOLD,
                                            padding: "4px 12px",
                                            fontSize: "9px",
                                            fontWeight: 800,
                                            letterSpacing: "0.12em",
                                            textTransform: "uppercase",
                                            color: "var(--accent-contrast, #FFFFFF)",
                                            whiteSpace: "nowrap",
                                        }}>
                                            <Sparkles style={{ height: "9px", width: "9px" }} /> Most Popular
                                        </div>
                                    )}

                                    <div style={{ marginBottom: "24px" }}>
                                        <h3 style={{
                                            fontSize: "15px",
                                            fontWeight: 700,
                                            color: WHITE,
                                            marginBottom: "6px",
                                        }}>
                                            {plan.name}
                                        </h3>
                                        <p style={{ fontSize: "11px", color: MUTED, lineHeight: 1.5, minHeight: "32px" }}>
                                            {plan.description}
                                        </p>
                                    </div>

                                    <div style={{
                                        paddingBottom: "24px",
                                        marginBottom: "24px",
                                        borderBottom: `1px solid ${BORDER}`,
                                    }}>
                                        <div style={{ display: "flex", alignItems: "baseline", gap: "6px" }}>
                                            <span style={{
                                                fontFamily: "Georgia, 'Times New Roman', serif",
                                                fontSize: "36px",
                                                fontWeight: 700,
                                                letterSpacing: "-0.03em",
                                                color: WHITE,
                                            }}>
                                                {plan.price}
                                            </span>
                                        </div>
                                        <span style={{ fontSize: "11px", color: MUTED }}>{plan.period}</span>
                                    </div>

                                    <ul style={{ listStyle: "none", flexGrow: 1, marginBottom: "28px" }}>
                                        {plan.features.map((f, idx) => (
                                            <li key={idx} style={{
                                                display: "flex",
                                                alignItems: "flex-start",
                                                gap: "10px",
                                                fontSize: "12px",
                                                color: "#c4c2be",
                                                lineHeight: 1.55,
                                                paddingBottom: "10px",
                                            }}>
                                                <Check style={{
                                                    height: "12px",
                                                    width: "12px",
                                                    flexShrink: 0,
                                                    marginTop: "2px",
                                                    color: GOLD,
                                                }} />
                                                {f}
                                            </li>
                                        ))}
                                    </ul>

                                    <Link href={`/register?plan=${plan.id}`} style={{
                                        display: "flex",
                                        width: "100%",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: "6px",
                                        borderRadius: "9999px",
                                        padding: "11px 16px",
                                        fontSize: "12px",
                                        fontWeight: 700,
                                        letterSpacing: "0.01em",
                                        marginTop: "auto",
                                        ...(plan.popular
                                            ? { backgroundColor: "var(--accent-cta, #D5EC5C)", color: "var(--accent-contrast, #0C0D0E)" }
                                            : { backgroundColor: BG_LIFT, color: WHITE, border: `1px solid ${BORDER}`, borderRadius: "9999px" }),
                                    }}>
                                        {plan.cta}
                                    </Link>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* ── Trust Bar ──────────────────────────────────────────── */}
                <section style={{
                    position: "relative",
                    zIndex: 10,
                    width: "100%",
                    borderTop: `1px solid ${BORDER}`,
                }}>
                    <div style={{ ...INNER, paddingTop: "64px", paddingBottom: "64px" }}>
                        <div style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: "32px",
                            justifyContent: "space-between",
                        }}>
                            <div>
                                <SectionLabel>Security & Compliance</SectionLabel>
                                <h3 style={{
                                    fontSize: "18px",
                                    fontWeight: 700,
                                    color: WHITE,
                                    letterSpacing: "-0.015em",
                                }}>
                                    Built for the Indian startup ecosystem.
                                </h3>
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
                                {[
                                    { icon: Shield, label: "KYB / KYC Verified" },
                                    { icon: FileText, label: "SEBI-Aware Guardrails" },
                                    { icon: Zap, label: "End-to-End Encrypted Vault" },
                                ].map(({ icon: Icon, label }, i) => (
                                    <div key={i} style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "8px",
                                        padding: "10px 16px",
                                        borderRadius: "6px",
                                        border: `1px solid ${BORDER}`,
                                        backgroundColor: BG_CARD,
                                    }}>
                                        <Icon style={{ height: "13px", width: "13px", color: GOLD, flexShrink: 0 }} />
                                        <span style={{ fontSize: "11px", fontWeight: 600, color: MUTED, letterSpacing: "0.02em" }}>
                                            {label}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── CTA Banner ─────────────────────────────────────────── */}
                <div style={{
                    position: "relative",
                    zIndex: 10,
                    width: "100%",
                    borderTop: `1px solid ${BORDER}`,
                    borderBottom: `1px solid ${BORDER}`,
                    backgroundColor: BG_CARD,
                }}>
                    <div style={{
                        ...INNER,
                        paddingTop: "72px",
                        paddingBottom: "72px",
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "32px",
                    }}>
                        <div style={{ maxWidth: "520px" }}>
                            <p style={{
                                fontSize: "10px",
                                fontWeight: 700,
                                letterSpacing: "0.14em",
                                textTransform: "uppercase",
                                color: GOLD,
                                marginBottom: "12px",
                            }}>
                                Ready to raise?
                            </p>
                            <h2 style={{
                                fontFamily: "Georgia, 'Times New Roman', serif",
                                fontSize: "clamp(22px, 3vw, 34px)",
                                fontWeight: 700,
                                letterSpacing: "-0.025em",
                                color: WHITE,
                                lineHeight: 1.15,
                            }}>
                                Join 2,500 founders already building on FounderHQ.
                            </h2>
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
                            <Link href="/register" style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "8px",
                                borderRadius: "9999px",
                                backgroundColor: "var(--accent-cta, #D5EC5C)",
                                padding: "13px 26px",
                                fontSize: "13px",
                                fontWeight: 700,
                                color: "var(--accent-contrast, #0C0D0E)",
                            }}>
                                Apply Now <ArrowUpRight style={{ height: "14px", width: "14px" }} />
                            </Link>
                            <Link href="/contact" style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "8px",
                                borderRadius: "6px",
                                border: `1px solid ${BORDER}`,
                                backgroundColor: "transparent",
                                padding: "13px 26px",
                                fontSize: "13px",
                                fontWeight: 600,
                                color: MUTED,
                            }}>
                                Talk to the team
                            </Link>
                        </div>
                    </div>
                </div>

                {/* ── Footer ─────────────────────────────────────────────── */}
                <footer style={{
                    position: "relative",
                    zIndex: 10,
                    marginTop: "auto",
                    width: "100%",
                    borderTop: `1px solid ${BORDER}`,
                    backgroundColor: BG,
                }}>
                    <div style={{
                        ...INNER,
                        paddingTop: "28px",
                        paddingBottom: "28px",
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "16px",
                    }}>
                        <span style={{ fontSize: "11px", color: MUTED_LG }}>
                            © 2026 FounderHQ Technologies Pvt. Ltd. All rights reserved.
                        </span>
                        <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
                            {[
                                { label: "Privacy Policy", href: "/privacy" },
                                { label: "Terms of Service", href: "/terms" },
                                { label: "Support", href: "/contact" },
                            ].map(({ label, href }) => (
                                <Link key={href} href={href} style={{ fontSize: "11px", color: MUTED_LG }}>
                                    {label}
                                </Link>
                            ))}
                        </div>
                    </div>
                </footer>
            </div>
        </>
    );
}
"use client";
import React, { useState, useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ShieldBadge } from "@/components/ui/ShieldBadge";
import { useAuth } from "@/hooks/useAuth";
import { toast, ToastProvider } from "@/components/ui/Toast";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
    LogOut, Edit3, User, Shield,
    Calendar, MapPin, Hash, Mail, Phone, Briefcase, FileText,
    CheckCircle2, Save, X, ExternalLink, Clock, Lock, Unlock
} from "lucide-react";
import { apiFetch } from "@/lib/api";

// ─── Design Tokens ─────────────────────────────────────────────────────────────
const T = {
    gold:         "var(--accent-violet, #D5EC5C)",
    goldDim:      "var(--accent-cta, #D5EC5C)",
    goldBg:       "var(--accent-soft, rgba(213,236,92,0.14))",
    goldBorder:   "var(--accent-border, rgba(213,236,92,0.34))",
    up:           "#4ADE80",
    upBg:         "rgba(74,222,128,0.10)",
    upBorder:     "rgba(74,222,128,0.30)",
    warn:         "#F59E0B",
    warnBg:       "rgba(245,158,11,0.10)",
    warnBorder:   "rgba(245,158,11,0.35)",
    danger:       "#F87171",
    dangerBg:     "rgba(248,113,113,0.08)",
    dangerBorder: "rgba(248,113,113,0.25)",
    bg:           "var(--surface-0, #0C0D0E)",
    surface:      "var(--card-bg, #16181A)",
    surface2:     "var(--surface-2, #1F2225)",
    surface3:     "var(--surface-3, #26292D)",
    border:       "var(--border-subtle, #1E2024)",
    borderMid:    "var(--border-default, #26292D)",
    borderStrong: "var(--border-hover, #383C42)",
    text:         "var(--text-primary, #F4F5F6)",
    textMuted:    "var(--text-secondary, #A0A5AC)",
    textDim:      "var(--text-tertiary, #6B7077)",
    mono:         "'JetBrains Mono', 'DM Mono', monospace",
    sans:         "'Plus Jakarta Sans', 'Outfit', 'Inter', sans-serif",
};

// ─── Shared label style ─────────────────────────────────────────────────────────
const LABEL_STYLE: React.CSSProperties = {
    fontFamily: T.mono,
    fontSize: 9,
    fontWeight: 700,
    letterSpacing: "0.18em",
    textTransform: "uppercase" as const,
    color: T.textMuted,
};

const DIVIDER = (
    <div style={{ height: 1, backgroundColor: T.border, width: "100%" }} />
);

// ─── Terminal Badge ─────────────────────────────────────────────────────────────
function TermBadge({
    children,
    color = T.gold,
    bg = T.goldBg,
    border = T.goldBorder,
}: {
    children: React.ReactNode;
    color?: string;
    bg?: string;
    border?: string;
}) {
    return (
        <span
            style={{
                fontFamily: T.mono,
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                color,
                backgroundColor: bg,
                border: `1px solid ${border}`,
                borderRadius: 2,
                padding: "3px 8px",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
            }}
        >
            <span
                style={{
                    width: 5,
                    height: 5,
                    borderRadius: "50%",
                    backgroundColor: color,
                    display: "inline-block",
                    flexShrink: 0,
                }}
            />
            {children}
        </span>
    );
}

// ─── Row Field ──────────────────────────────────────────────────────────────────
function FieldRow({
    label,
    value,
    icon: Icon,
    mono = false,
}: {
    label: string;
    value: string;
    icon?: React.ElementType;
    mono?: boolean;
}) {
    return (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                gap: 5,
                padding: "14px 0",
                borderBottom: `1px solid ${T.border}`,
            }}
        >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {Icon && <Icon size={11} color={T.textMuted} />}
                <span style={LABEL_STYLE}>{label}</span>
            </div>
            <span
                style={{
                    fontFamily: mono ? T.mono : T.sans,
                    fontSize: mono ? 12 : 14,
                    fontWeight: 500,
                    color: mono ? T.textMuted : T.text,
                    letterSpacing: mono ? "0.04em" : 0,
                }}
            >
                {value}
            </span>
        </div>
    );
}

// ─── Section Header ─────────────────────────────────────────────────────────────
function SectionHeader({ label }: { label: string }) {
    return (
        <div
            style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 0",
                marginBottom: 4,
            }}
        >
            <div style={{ flex: 1, height: 1, backgroundColor: T.border }} />
            <span
                style={{
                    ...LABEL_STYLE,
                    fontSize: 10,
                    letterSpacing: "0.22em",
                    color: T.textDim,
                }}
            >
                {label}
            </span>
            <div style={{ flex: 1, height: 1, backgroundColor: T.border }} />
        </div>
    );
}

// ─── Action Button ──────────────────────────────────────────────────────────────
function ActionButton({
    children,
    onClick,
    variant = "secondary",
    disabled = false,
    type = "button",
    fullWidth = false,
}: {
    children: React.ReactNode;
    onClick?: () => void;
    variant?: "primary" | "secondary" | "danger" | "success" | "ghost";
    disabled?: boolean;
    type?: "button" | "submit";
    fullWidth?: boolean;
}) {
    const styleMap: Record<string, React.CSSProperties> = {
        primary: {
            backgroundColor: T.gold,
            color: "var(--accent-contrast, #FFFFFF)",
            border: "none",
        },
        secondary: {
            backgroundColor: "transparent",
            color: T.text,
            border: `1px solid ${T.borderStrong}`, borderRadius: 12,
        },
        ghost: {
            backgroundColor: "transparent",
            color: T.textMuted,
            border: `1px solid ${T.border}`, borderRadius: 12,
        },
        success: {
            backgroundColor: T.up,
            color: "var(--accent-contrast, #FFFFFF)",
            border: "none",
        },
        danger: {
            backgroundColor: T.dangerBg,
            color: T.danger,
            border: `1px solid ${T.dangerBorder}`, borderRadius: 12,
        },
    };

    return (
        <button
            type={type}
            disabled={disabled}
            onClick={onClick}
            style={{
                ...styleMap[variant],
                fontFamily: T.mono,
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                padding: "8px 16px",
                borderRadius: 3,
                cursor: disabled ? "not-allowed" : "pointer",
                opacity: disabled ? 0.5 : 1,
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                whiteSpace: "nowrap",
                width: fullWidth ? "100%" : undefined,
                justifyContent: fullWidth ? "center" : undefined,
                transition: "opacity 0.15s",
            }}
        >
            {children}
        </button>
    );
}

// ─── Input Field ────────────────────────────────────────────────────────────────
function FormField({
    label,
    value,
    onChange,
    type = "text",
    textarea = false,
    mono = false,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    type?: string;
    textarea?: boolean;
    mono?: boolean;
}) {
    const baseInput: React.CSSProperties = {
        width: "100%",
        backgroundColor: T.surface2,
        border: `1px solid ${T.borderMid}`,
        borderRadius: 3,
        color: T.text,
        fontFamily: mono ? T.mono : T.sans,
        fontSize: 13,
        padding: "9px 12px",
        outline: "none",
        boxSizing: "border-box",
        resize: textarea ? "vertical" : undefined,
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={LABEL_STYLE}>{label}</label>
            {textarea ? (
                <textarea
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    rows={3}
                    style={baseInput}
                />
            ) : (
                <input
                    type={type}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    style={baseInput}
                />
            )}
        </div>
    );
}

// ─── Main Page ──────────────────────────────────────────────────────────────────
export default function ProfilePage() {
    const { user, logout, refreshUser } = useAuth();
    const router = useRouter();
    const [mounted, setMounted] = useState(false);

    const [isEditing, setIsEditing] = useState(false);
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [phone, setPhone] = useState("");
    const [company, setCompany] = useState("");
    const [bio, setBio] = useState("");
    const [updating, setUpdating] = useState(false);

    useEffect(() => { setMounted(true); }, []);

    useEffect(() => {
        if (user) {
            setName(user.name);
            setEmail(user.email || "");
            setPhone(user.phone_number || "");
            setCompany(user.company || "");
            setBio(user.bio || "");
        }
    }, [user, isEditing]);

    const handleLogout = () => {
        logout();
        toast("info", "Signed Out", "See you soon!");
        setTimeout(() => router.push("/login"), 800);
    };

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        setUpdating(true);
        try {
            await apiFetch("/auth/me", {
                method: "PUT",
                body: JSON.stringify({
                    name: name.trim(),
                    email: email.trim(),
                    phone_number: phone.trim(),
                    company: company.trim(),
                    bio: bio.trim(),
                }),
            });
            await refreshUser();
            setIsEditing(false);
            toast("success", "Profile Updated", "Changes saved.");
        } catch (err: any) {
            toast("error", "Update Failed", err.message || "An error occurred.");
        } finally {
            setUpdating(false);
        }
    };

    if (!mounted) return null;

    if (!user) {
        return (
            <DashboardLayout>
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        minHeight: "60vh",
                    }}
                >
                    <div
                        style={{
                            backgroundColor: T.surface,
                            border: `1px solid ${T.borderMid}`,
                            borderRadius: 4,
                            padding: "48px 40px",
                            textAlign: "center",
                            maxWidth: 400,
                        }}
                    >
                        <p style={{ ...LABEL_STYLE, marginBottom: 12 }}>Access Restricted</p>
                        <p style={{ color: T.textMuted, fontSize: 13, marginBottom: 24 }}>
                            Sign in to view your identity profile.
                        </p>
                        <ActionButton variant="primary" onClick={() => router.push("/login")}>
                            Sign In
                        </ActionButton>
                    </div>
                </div>
            </DashboardLayout>
        );
    }

    return (
        <DashboardLayout>
            <ToastProvider />

            {/* Dot grid bg */}
            <div
                className="pointer-events-none absolute inset-0 z-0"
                style={{
                    backgroundImage: `radial-gradient(circle, var(--border-subtle) 1px, transparent 1px)`,
                    backgroundSize: "28px 28px",
                }}
            />

            <div
                style={{
                    position: "relative",
                    zIndex: 10,
                    maxWidth: 880,
                    margin: "0 auto",
                    padding: "28px 24px 80px",
                    fontFamily: T.mono,
                }}
            >
                {/* ── Top breadcrumb bar ── */}
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 28,
                    }}
                >
                    <span style={{ ...LABEL_STYLE, fontSize: 10, color: T.textDim }}>
                        FOUNDERHQ&nbsp;&nbsp;//&nbsp;&nbsp;IDENTITY PROFILE
                    </span>
                    <span
                        style={{
                            ...LABEL_STYLE,
                            fontSize: 10,
                            color: T.textDim,
                            fontFamily: T.mono,
                        }}
                    >
                        {user.user_id ?? "USR-——"}
                    </span>
                </div>

                {/* ── Hero header ── */}
                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4 }}
                    style={{
                        backgroundColor: T.surface,
                        border: `1px solid ${T.borderMid}`,
                        borderRadius: 4,
                        padding: "24px 28px 20px",
                        marginBottom: 2,
                    }}
                >
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 20,
                            flexWrap: "wrap",
                        }}
                    >
                        {/* Avatar */}
                        <div
                            style={{
                                width: 72,
                                height: 72,
                                flexShrink: 0,
                                backgroundColor: T.goldBg,
                                border: `1px solid ${T.goldBorder}`,
                                borderRadius: 4,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontFamily: T.sans,
                                fontSize: 28,
                                fontWeight: 800,
                                color: T.gold,
                            }}
                        >
                            {user.name?.[0]?.toUpperCase()}
                        </div>

                        {/* Name + meta */}
                        <div style={{ flex: 1, minWidth: 180 }}>
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 10,
                                    flexWrap: "wrap",
                                    marginBottom: 8,
                                }}
                            >
                                <h1
                                    style={{
                                        fontFamily: T.sans,
                                        fontSize: 26,
                                        fontWeight: 800,
                                        color: T.text,
                                        margin: 0,
                                        letterSpacing: "-0.01em",
                                    }}
                                >
                                    {user.name}
                                </h1>
                                {user.vetting_badge && <ShieldBadge verified size={18} />}
                            </div>
                            <div
                                style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}
                            >
                                <TermBadge>{user.role}</TermBadge>
                                <span
                                    style={{
                                        ...LABEL_STYLE,
                                        fontSize: 10,
                                        color: T.textMuted,
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 5,
                                    }}
                                >
                                    <MapPin size={10} />
                                    Bengaluru, IN
                                </span>
                                <span
                                    style={{
                                        ...LABEL_STYLE,
                                        fontSize: 10,
                                        color: T.up,
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 5,
                                    }}
                                >
                                    <span
                                        style={{
                                            width: 6,
                                            height: 6,
                                            borderRadius: "50%",
                                            backgroundColor: T.up,
                                            display: "inline-block",
                                        }}
                                    />
                                    Active since Feb 2024
                                </span>
                            </div>
                        </div>

                        {/* Action buttons */}
                        <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                            <ActionButton
                                variant="secondary"
                                onClick={() => setIsEditing(!isEditing)}
                            >
                                {isEditing ? (
                                    <><X size={12} /> Cancel</>
                                ) : (
                                    <><Edit3 size={12} /> Edit</>
                                )}
                            </ActionButton>
                            <ActionButton variant="danger" onClick={handleLogout}>
                                <LogOut size={12} /> Logout
                            </ActionButton>
                        </div>
                    </div>
                </motion.div>

                {/* ── Edit Form ── */}
                <AnimatePresence>
                    {isEditing && (
                        <motion.div
                            key="edit-form"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.25 }}
                            style={{ overflow: "hidden", marginTop: 2, marginBottom: 2 }}
                        >
                            <form
                                onSubmit={handleSaveProfile}
                                style={{
                                    backgroundColor: T.surface,
                                    border: `1px solid ${T.borderMid}`,
                                    borderRadius: 4,
                                    padding: "24px 28px",
                                }}
                            >
                                <div style={{ marginBottom: 20 }}>
                                    <span style={{ ...LABEL_STYLE, fontSize: 10, color: T.textDim }}>
                                        EDIT PROFESSIONAL IDENTITY
                                    </span>
                                </div>
                                <div
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                                        gap: 16,
                                        marginBottom: 20,
                                    }}
                                >
                                    <FormField label="Full Name" value={name} onChange={setName} />
                                    <FormField label="Email Address" value={email} onChange={setEmail} type="email" />
                                    <FormField label="Phone Number" value={phone} onChange={setPhone} mono />
                                    <FormField label="Company / Startup" value={company} onChange={setCompany} />
                                    <div style={{ gridColumn: "1 / -1" }}>
                                        <FormField label="Bio" value={bio} onChange={setBio} textarea />
                                    </div>
                                </div>
                                {DIVIDER}
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "flex-end",
                                        gap: 8,
                                        paddingTop: 16,
                                    }}
                                >
                                    <ActionButton variant="ghost" onClick={() => setIsEditing(false)}>
                                        Cancel
                                    </ActionButton>
                                    <ActionButton type="submit" variant="success" disabled={updating}>
                                        <Save size={12} /> Save Changes
                                    </ActionButton>
                                </div>
                            </form>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* ── Core Identity ── */}
                <div style={{ marginTop: 24 }}>
                    <SectionHeader label="Core Identity" />
                    <div
                        style={{
                            backgroundColor: T.surface,
                            border: `1px solid ${T.borderMid}`,
                            borderRadius: 4,
                            padding: "0 24px",
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                        }}
                    >
                        <div style={{ padding: "0 8px 0 0" }}>
                            <FieldRow label="Full Name" value={user.name} icon={User} />
                            <FieldRow label="Account ID" value={user.user_id ?? "—"} icon={Hash} mono />
                        </div>
                        <div
                            style={{
                                borderLeft: `1px solid ${T.border}`,
                                paddingLeft: 24,
                            }}
                        >
                            <FieldRow label="Role" value={user.role} icon={User} />
                            <FieldRow label="Member Since" value="February 2024" icon={Calendar} />
                        </div>
                    </div>
                </div>

                {/* ── Professional Context ── */}
                <div style={{ marginTop: 24 }}>
                    <SectionHeader label="Professional Context" />
                    <div
                        style={{
                            backgroundColor: T.surface,
                            border: `1px solid ${T.borderMid}`,
                            borderRadius: 4,
                            padding: "0 24px",
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                        }}
                    >
                        <div style={{ paddingRight: 8 }}>
                            <FieldRow label="Email Address" value={user.email || "Not provided"} icon={Mail} />
                            <FieldRow label="Company / Startup" value={user.company || "Not provided"} icon={Briefcase} />
                        </div>
                        <div style={{ borderLeft: `1px solid ${T.border}`, paddingLeft: 24 }}>
                            <FieldRow
                                label="Phone Number"
                                value={user.phone_number || "Not provided"}
                                icon={Phone}
                                mono
                            />
                            <FieldRow label="Location" value="Bengaluru, Karnataka, IN" icon={MapPin} />
                        </div>
                        <div
                            style={{
                                gridColumn: "1 / -1",
                                borderTop: `1px solid ${T.border}`,
                                paddingTop: 14,
                                paddingBottom: 14,
                            }}
                        >
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                                <FileText size={11} color={T.textMuted} />
                                <span style={LABEL_STYLE}>Bio</span>
                            </div>
                            <p
                                style={{
                                    color: T.text,
                                    fontSize: 13,
                                    fontFamily: T.sans,
                                    margin: 0,
                                    lineHeight: 1.6,
                                }}
                            >
                                {user.bio || "No description set yet."}
                            </p>
                        </div>
                    </div>
                </div>

                {/* ── Security & Trust ── */}
                <div style={{ marginTop: 24 }}>
                    <SectionHeader label="Security & Trust" />
                    <div
                        style={{
                            backgroundColor: T.surface,
                            border: `1px solid ${T.borderMid}`,
                            borderRadius: 4,
                            padding: "24px",
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                            gap: 20,
                        }}
                    >
                        {/* Identity Status panel */}
                        <div
                            style={{
                                backgroundColor: T.surface2,
                                border: `1px solid ${user.vetting_badge ? T.upBorder : T.borderMid}`,
                                borderRadius: 3,
                                padding: "20px",
                            }}
                        >
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    marginBottom: 12,
                                }}
                            >
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <Shield size={14} color={user.vetting_badge ? T.up : T.textMuted} />
                                    <span style={{ ...LABEL_STYLE, color: T.text }}>Identity Status</span>
                                </div>
                                {user.vetting_badge ? (
                                    <TermBadge color={T.up} bg={T.upBg} border={T.upBorder}>
                                        Verified
                                    </TermBadge>
                                ) : (
                                    <TermBadge color={T.warn} bg={T.warnBg} border={T.warnBorder}>
                                        Pending
                                    </TermBadge>
                                )}
                            </div>
                            <p
                                style={{
                                    fontSize: 12,
                                    color: T.textMuted,
                                    lineHeight: 1.65,
                                    margin: "0 0 16px",
                                    fontFamily: T.sans,
                                }}
                            >
                                {user.vetting_badge
                                    ? "Your account has been verified through MCA records."
                                    : "Link official MCA business records to verify your founder identity and unlock document vault access."}
                            </p>
                            {!user.vetting_badge && (
                                <ActionButton
                                    variant="ghost"
                                    onClick={() => router.push("/investor/verify")}
                                >
                                    Begin Verification <ExternalLink size={11} />
                                </ActionButton>
                            )}
                        </div>

                        {/* Security Clearance panel */}
                        <div
                            style={{
                                backgroundColor: T.surface2,
                                border: `1px solid ${T.borderMid}`,
                                borderRadius: 3,
                                padding: "20px",
                            }}
                        >
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    marginBottom: 14,
                                }}
                            >
                                <span style={{ ...LABEL_STYLE, color: T.text }}>Security Clearance</span>
                                <span
                                    style={{
                                        fontFamily: T.mono,
                                        fontSize: 11,
                                        fontWeight: 700,
                                        color: T.gold,
                                        letterSpacing: "0.08em",
                                    }}
                                >
                                    LEVEL 2 / 5
                                </span>
                            </div>

                            {/* Progress bar */}
                            <div
                                style={{
                                    height: 3,
                                    backgroundColor: T.surface3,
                                    borderRadius: 2,
                                    overflow: "hidden",
                                    marginBottom: 16,
                                    border: `1px solid ${T.border}`,
                                }}
                            >
                                <motion.div
                                    initial={{ width: 0 }}
                                    animate={{ width: user.vetting_badge ? "100%" : "40%" }}
                                    transition={{ duration: 1, ease: "easeOut" }}
                                    style={{
                                        height: "100%",
                                        backgroundColor: user.vetting_badge ? T.up : T.gold,
                                        borderRadius: 2,
                                    }}
                                />
                            </div>

                            <p
                                style={{
                                    fontSize: 11,
                                    color: T.textMuted,
                                    lineHeight: 1.6,
                                    margin: "0 0 16px",
                                    fontFamily: T.sans,
                                }}
                            >
                                Clearance level gates access to investor data rooms, KYB workflows, and live pitch sessions.
                            </p>

                            {/* Access tiers */}
                            {[
                                { label: "Prospect Discovery", status: "unlocked", color: T.up },
                                { label: "Funding Vault", status: "verify req.", color: T.warn },
                                { label: "Investor Data Room", status: "locked", color: T.textDim },
                            ].map((tier) => (
                                <div
                                    key={tier.label}
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "center",
                                        padding: "7px 10px",
                                        borderLeft: `2px solid ${tier.color}`,
                                        backgroundColor: T.surface3,
                                        marginBottom: 4,
                                        borderRadius: "0 2px 2px 0",
                                    }}
                                >
                                    <span style={{ ...LABEL_STYLE, fontSize: 9, color: T.textMuted }}>
                                        {tier.label}
                                    </span>
                                    <span
                                        style={{
                                            fontFamily: T.mono,
                                            fontSize: 9,
                                            fontWeight: 700,
                                            letterSpacing: "0.12em",
                                            textTransform: "uppercase",
                                            color: tier.color,
                                        }}
                                    >
                                        {tier.status}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* ── Footer ── */}
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 12,
                        marginTop: 48,
                        paddingTop: 20,
                        borderTop: `1px solid ${T.border}`,
                    }}
                >
                    <div style={{ display: "flex", gap: 24 }}>
                        {[
                            { label: "Privacy", icon: Shield },
                            { label: "Notifications", icon: Clock },
                            { label: "API Access", icon: Hash },
                        ].map((item) => (
                            <a
                                key={item.label}
                                href="#"
                                style={{
                                    ...LABEL_STYLE,
                                    fontSize: 9,
                                    color: T.textDim,
                                    textDecoration: "none",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 5,
                                }}
                            >
                                <item.icon size={10} />
                                {item.label}
                            </a>
                        ))}
                    </div>
                    <span style={{ ...LABEL_STYLE, fontSize: 9, color: T.textDim }}>
                        SESSION ACTIVE · FOUNDERHQ V2.1
                    </span>
                </div>
            </div>
        </DashboardLayout>
    );
}
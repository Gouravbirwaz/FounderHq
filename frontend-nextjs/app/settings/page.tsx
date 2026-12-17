"use client";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { apiFetch } from '@/lib/api';
import {
    User as UserIcon, Shield, CreditCard, Key,
    Save, Loader2, Sparkles, LogOut
} from 'lucide-react';
import { toast, ToastProvider } from '@/components/ui/Toast';

// ─── Design Tokens ─────────────────────────────────────────────────────────────
const T = {
    gold:         "var(--accent-violet, #D5EC5C)",
    goldDim:      "var(--accent-soft, rgba(213,236,92,0.14))",
    goldHair:     "var(--accent-border, rgba(213,236,92,0.34))",
    goldMicro:    "var(--accent-soft, rgba(213,236,92,0.08))",
    up:           "#4ADE80",
    upBg:         "rgba(74, 222, 128,0.08)",
    upBorder:     "rgba(74, 222, 128,0.3)",
    red:          "#F87171",
    redBg:        "rgba(248,113,113,0.06)",
    redBorder:    "rgba(248,113,113,0.18)",
    text:         "var(--text-primary, #F4F5F6)",
    textSub:      "var(--text-secondary, #A0A5AC)",
    textDim:      "var(--text-tertiary, #6B7077)",
    border:       "var(--border-subtle, #1E2024)", borderRadius: 16,
    borderMid:    "var(--border-default, #26292D)",
    base:         "var(--surface-0, #0C0D0E)",
    surface:      "var(--card-bg, #16181A)",
    surfaceRaised: "var(--surface-2, #1F2225)",
    mono:         "'JetBrains Mono', 'DM Mono', monospace",
    serif:        "'Plus Jakarta Sans', 'Outfit', sans-serif",
    display:      "'Plus Jakarta Sans', Outfit, sans-serif",
};

// ─── Shared Input Style ─────────────────────────────────────────────────────────
const inputStyle: React.CSSProperties = {
    width: "100%",
    backgroundColor: T.surface,
    border: "none",
    borderBottom: `1px solid ${T.borderMid}`,
    color: T.text,
    fontFamily: T.mono,
    fontSize: "13px",
    padding: "10px 0",
    outline: "none",
    letterSpacing: "0.02em",
    borderRadius: 12,
    transition: "border-color 0.15s",
};

// ─── Field Component ────────────────────────────────────────────────────────────
function Field({
    label, children, span = false,
}: {
    label: string;
    children: React.ReactNode;
    span?: boolean;
}) {
    return (
        <div className={span ? "col-span-2" : ""} style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <span style={{
                fontFamily: T.mono,
                fontSize: "10px",
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: T.textDim,
            }}>
                {label}
            </span>
            {children}
        </div>
    );
}

// ─── Section Rule ────────────────────────────────────────────────────────────────
function SectionRule({ label }: { label: string }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: "14px", marginBottom: "28px" }}>
            <span style={{
                fontFamily: T.mono,
                fontSize: "9px",
                letterSpacing: "0.16em",
                color: T.gold,
                textTransform: "uppercase",
                whiteSpace: "nowrap",
            }}>
                {label}
            </span>
            <div style={{ flex: 1, height: "1px", backgroundColor: T.goldHair }} />
        </div>
    );
}

// ─── Primary Button ─────────────────────────────────────────────────────────────
function PrimaryButton({
    type = "button", disabled, onClick, children,
}: {
    type?: "submit" | "button";
    disabled?: boolean;
    onClick?: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type={type}
            disabled={disabled}
            onClick={onClick}
            style={{
                backgroundColor: T.gold,
                color: "var(--accent-contrast, #FFFFFF)",
                border: "none",
                borderRadius: 12,
                padding: "10px 22px",
                fontFamily: T.mono,
                fontSize: "11px",
                fontWeight: 700,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                cursor: disabled ? "not-allowed" : "pointer",
                opacity: disabled ? 0.5 : 1,
                transition: "opacity 0.15s",
            }}
        >
            {children}
        </button>
    );
}

// ─── Page ──────────────────────────────────────────────────────────────────────
const T_inputBorderHover = T.gold;
const borderMid = "var(--border-default)";

export default function SettingsPage() {
    const router = useRouter();
    const { user, logout } = useAuth();

    const [activeTab, setActiveTab] = useState<'profile' | 'security' | 'billing'>('profile');

    const [name, setName]       = useState('');
    const [phone, setPhone]     = useState('');
    const [bio, setBio]         = useState('');
    const [company, setCompany] = useState('');

    const [oldPassword, setOldPassword]         = useState('');
    const [newPassword, setNewPassword]         = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const [subStatus, setSubStatus] = useState({ plan: 'free', status: 'inactive', expires_at: null as null | string });
    const [loading, setLoading]     = useState(false);
    const [fetching, setFetching]   = useState(true);

    const loadSettingsData = async () => {
        setFetching(true);
        try {
            if (user) {
                setName(user.name || '');
                setPhone(user.phone_number || '');
                setBio(user.bio || '');
                setCompany(user.company || '');
            }
            const data = await apiFetch('/billing/subscription');
            setSubStatus(data);
        } catch (err: any) {
            toast("error", "Error Loading", err.message || "Failed to load settings.");
        } finally {
            setFetching(false);
        }
    };

    useEffect(() => {
        const token = localStorage.getItem('auth_token');
        if (!token) { router.push('/login'); return; }
        loadSettingsData();
    }, [user]);

    const handleUpdateProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            await apiFetch('/auth/me', {
                method: 'PUT',
                body: JSON.stringify({ name, phone_number: phone, bio, company }),
            });
            toast("success", "Profile Updated", "Your profile settings have been saved.");
        } catch (err: any) {
            toast("error", "Update Failed", err.message || "Could not update profile.");
        } finally {
            setLoading(false);
        }
    };

    const handleUpdatePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (newPassword !== confirmPassword) {
            toast("error", "Validation Error", "Passwords do not match.");
            return;
        }
        setLoading(true);
        try {
            await apiFetch('/auth/change-password', {
                method: 'POST',
                body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
            });
            toast("success", "Password Changed", "Security credentials updated.");
            setOldPassword(''); setNewPassword(''); setConfirmPassword('');
        } catch (err: any) {
            toast("error", "Failed", err.message || "Could not update credentials.");
        } finally {
            setLoading(false);
        }
    };

    const NAV = [
        { id: 'profile',  roman: 'I',   label: 'Edit Profile',       icon: <UserIcon  style={{ width: 13, height: 13 }} /> },
        { id: 'security', roman: 'II',  label: 'Password & Security', icon: <Shield    style={{ width: 13, height: 13 }} /> },
        { id: 'billing',  roman: 'III', label: 'Billing & Plan',      icon: <CreditCard style={{ width: 13, height: 13 }} /> },
    ] as const;

    return (
        <>
            <ToastProvider />
            <DashboardLayout>
                <div style={{
                    maxWidth: "960px",
                    margin: "0 auto",
                    padding: "40px 28px 80px",
                    color: T.text,
                }}>

                    {/* ── Page Header ── */}
                    <div style={{
                        borderBottom: `1px solid ${T.goldHair}`,
                        paddingBottom: "28px",
                        marginBottom: "40px",
                    }}>
                        <div style={{
                            fontFamily: T.mono,
                            fontSize: "9px",
                            letterSpacing: "0.2em",
                            color: T.gold,
                            textTransform: "uppercase",
                            marginBottom: "10px",
                        }}>
                            FounderHQ — Account Administration
                        </div>
                        <h1 style={{
                            fontFamily: T.serif,
                            fontSize: "28px",
                            fontWeight: 400,
                            letterSpacing: "-0.02em",
                            color: T.text,
                            margin: 0,
                            lineHeight: 1.15,
                        }}>
                            Account Settings
                        </h1>
                        <p style={{
                            fontFamily: T.mono,
                            fontSize: "11px",
                            color: T.textSub,
                            marginTop: "8px",
                            letterSpacing: "0.02em",
                        }}>
                            Profile configuration · Security credentials · Subscription status
                        </p>
                    </div>

                    {fetching ? (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "80px 0", gap: "16px" }}>
                            <Loader2 style={{ width: 28, height: 28, color: T.gold, animation: "spin 1s linear infinite" }} />
                            <span style={{ fontFamily: T.mono, fontSize: "10px", letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                Retrieving configuration…
                            </span>
                        </div>
                    ) : (
                        <div style={{ display: "flex", gap: "0", alignItems: "flex-start" }}>

                            {/* ── Vertical Nav Index ── */}
                            <nav style={{
                                width: "220px",
                                flexShrink: 0,
                                borderRight: `1px solid ${T.goldHair}`,
                                paddingRight: "32px",
                                marginRight: "48px",
                            }}>
                                <div style={{
                                    fontFamily: T.mono,
                                    fontSize: "9px",
                                    letterSpacing: "0.18em",
                                    color: T.textDim,
                                    textTransform: "uppercase",
                                    marginBottom: "20px",
                                }}>
                                    Configuration Index
                                </div>

                                {NAV.map((item, i) => {
                                    const active = activeTab === item.id;
                                    return (
                                        <React.Fragment key={item.id}>
                                            {i > 0 && (
                                                <div style={{ height: "1px", backgroundColor: T.border, margin: "4px 0" }} />
                                            )}
                                            <button
                                                onClick={() => setActiveTab(item.id)}
                                                style={{
                                                    width: "100%",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "12px",
                                                    padding: "12px 0",
                                                    background: "none",
                                                    border: "none",
                                                    borderRadius: 12,
                                                    cursor: "pointer",
                                                    textAlign: "left",
                                                    borderLeft: active ? `2px solid ${T.gold}` : "2px solid transparent",
                                                    paddingLeft: active ? "12px" : "0",
                                                    transition: "padding 0.15s, border-color 0.15s",
                                                }}
                                            >
                                                <span style={{
                                                    fontFamily: T.serif,
                                                    fontSize: "11px",
                                                    color: active ? T.gold : T.textDim,
                                                    fontStyle: "italic",
                                                    minWidth: "20px",
                                                    lineHeight: 1,
                                                    transition: "color 0.15s",
                                                }}>
                                                    {item.roman}
                                                </span>
                                                <span style={{
                                                    fontFamily: T.mono,
                                                    fontSize: "11px",
                                                    letterSpacing: "0.06em",
                                                    color: active ? T.text : T.textSub,
                                                    textTransform: "uppercase",
                                                    transition: "color 0.15s",
                                                }}>
                                                    {item.label}
                                                </span>
                                            </button>
                                        </React.Fragment>
                                    );
                                })}

                                {/* Logout block in nav */}
                                <div style={{ height: "1px", backgroundColor: T.border, margin: "24px 0 16px" }} />
                                <button
                                    onClick={() => { logout(); router.push('/login'); }}
                                    style={{
                                        width: "100%",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "10px",
                                        padding: "10px 0",
                                        background: "none",
                                        border: "none",
                                        borderRadius: 12,
                                        cursor: "pointer",
                                        textAlign: "left",
                                    }}
                                >
                                    <LogOut style={{ width: 12, height: 12, color: T.red }} />
                                    <span style={{
                                        fontFamily: T.mono,
                                        fontSize: "10px",
                                        letterSpacing: "0.1em",
                                        color: T.red,
                                        textTransform: "uppercase",
                                    }}>
                                        Sign Out
                                    </span>
                                </button>
                            </nav>

                            {/* ── Content Panels ── */}
                            <div style={{ flex: 1, minWidth: 0 }}>

                                {/* PROFILE */}
                                {activeTab === 'profile' && (
                                    <form onSubmit={handleUpdateProfile}>
                                        <SectionRule label="§ Profile Configuration" />

                                        <div style={{
                                            display: "grid",
                                            gridTemplateColumns: "1fr 1fr",
                                            gap: "28px 40px",
                                        }}>
                                            <Field label="Full Name">
                                                <input
                                                    type="text"
                                                    value={name}
                                                    onChange={e => setName(e.target.value)}
                                                    required
                                                    style={inputStyle}
                                                    onFocus={e => (e.target.style.borderBottomColor = T.gold)}
                                                    onBlur={e => (e.target.style.borderBottomColor = borderMid)}
                                                />
                                            </Field>
                                            <Field label="Phone Number">
                                                <input
                                                    type="text"
                                                    value={phone}
                                                    onChange={e => setPhone(e.target.value)}
                                                    style={inputStyle}
                                                    onFocus={e => (e.target.style.borderBottomColor = T.gold)}
                                                    onBlur={e => (e.target.style.borderBottomColor = borderMid)}
                                                />
                                            </Field>
                                            <Field label="Company Name" span>
                                                <input
                                                    type="text"
                                                    value={company}
                                                    onChange={e => setCompany(e.target.value)}
                                                    style={{ ...inputStyle, fontFamily: T.display, fontSize: "13px" }}
                                                    onFocus={e => (e.target.style.borderBottomColor = T.gold)}
                                                    onBlur={e => (e.target.style.borderBottomColor = borderMid)}
                                                />
                                            </Field>
                                            <Field label="Professional Bio" span>
                                                <textarea
                                                    value={bio}
                                                    onChange={e => setBio(e.target.value)}
                                                    rows={4}
                                                    style={{
                                                        ...inputStyle,
                                                        resize: "none",
                                                        borderBottom: "none",
                                                        border: `1px solid ${borderMid}`,
                                                        padding: "12px",
                                                        lineHeight: 1.6,
                                                        fontFamily: T.mono,
                                                    }}
                                                    onFocus={e => (e.target.style.borderColor = T.gold)}
                                                    onBlur={e => (e.target.style.borderColor = borderMid)}
                                                />
                                            </Field>
                                        </div>

                                        <div style={{
                                            display: "flex",
                                            justifyContent: "flex-end",
                                            marginTop: "36px",
                                            paddingTop: "24px",
                                            borderTop: `1px solid ${T.border}`,
                                        }}>
                                            <PrimaryButton type="submit" disabled={loading}>
                                                {loading
                                                    ? <Loader2 style={{ width: 12, height: 12, animation: "spin 1s linear infinite" }} />
                                                    : <Save style={{ width: 12, height: 12 }} />
                                                }
                                                Save Profile
                                            </PrimaryButton>
                                        </div>
                                    </form>
                                )}

                                {/* SECURITY */}
                                {activeTab === 'security' && (
                                    <form onSubmit={handleUpdatePassword}>
                                        <SectionRule label="§ Security Credentials" />

                                        {/* advisory note */}
                                        <div style={{
                                            backgroundColor: T.goldMicro,
                                            border: `1px solid ${T.goldHair}`, borderRadius: 12,
                                            padding: "12px 16px",
                                            marginBottom: "32px",
                                        }}>
                                            <p style={{
                                                fontFamily: T.mono,
                                                fontSize: "10px",
                                                letterSpacing: "0.04em",
                                                color: T.textSub,
                                                margin: 0,
                                                lineHeight: 1.7,
                                            }}>
                                                Password changes take effect immediately across all active sessions.
                                                Use a minimum of 8 characters with mixed case and symbols.
                                            </p>
                                        </div>

                                        <div style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
                                            <Field label="Current Password">
                                                <input
                                                    type="password"
                                                    value={oldPassword}
                                                    onChange={e => setOldPassword(e.target.value)}
                                                    required
                                                    style={inputStyle}
                                                    onFocus={e => (e.target.style.borderBottomColor = T.gold)}
                                                    onBlur={e => (e.target.style.borderBottomColor = borderMid)}
                                                />
                                            </Field>

                                            <div style={{
                                                display: "grid",
                                                gridTemplateColumns: "1fr 1fr",
                                                gap: "28px 40px",
                                            }}>
                                                <Field label="New Password">
                                                    <input
                                                        type="password"
                                                        value={newPassword}
                                                        onChange={e => setNewPassword(e.target.value)}
                                                        required
                                                        style={inputStyle}
                                                        onFocus={e => (e.target.style.borderBottomColor = T.gold)}
                                                        onBlur={e => (e.target.style.borderBottomColor = borderMid)}
                                                    />
                                                </Field>
                                                <Field label="Confirm New Password">
                                                    <input
                                                        type="password"
                                                        value={confirmPassword}
                                                        onChange={e => setConfirmPassword(e.target.value)}
                                                        required
                                                        style={inputStyle}
                                                        onFocus={e => (e.target.style.borderBottomColor = T.gold)}
                                                        onBlur={e => (e.target.style.borderBottomColor = borderMid)}
                                                    />
                                                </Field>
                                            </div>
                                        </div>

                                        <div style={{
                                            display: "flex",
                                            justifyContent: "flex-end",
                                            marginTop: "36px",
                                            paddingTop: "24px",
                                            borderTop: `1px solid ${T.border}`,
                                        }}>
                                            <PrimaryButton type="submit" disabled={loading}>
                                                {loading
                                                    ? <Loader2 style={{ width: 12, height: 12, animation: "spin 1s linear infinite" }} />
                                                    : <Key style={{ width: 12, height: 12 }} />
                                                }
                                                Update Credentials
                                            </PrimaryButton>
                                        </div>
                                    </form>
                                )}

                                {/* BILLING */}
                                {activeTab === 'billing' && (
                                    <div>
                                        <SectionRule label="§ Subscription & Billing" />

                                        {/* Status row */}
                                        <div style={{
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            padding: "16px 20px",
                                            border: `1px solid ${subStatus.status === 'active' ? T.upBorder : T.borderMid}`, borderRadius: 12,
                                            backgroundColor: subStatus.status === 'active' ? T.upBg : T.surface,
                                            marginBottom: "24px",
                                        }}>
                                            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                                <span style={{
                                                    fontFamily: T.mono,
                                                    fontSize: "9px",
                                                    letterSpacing: "0.16em",
                                                    textTransform: "uppercase",
                                                    color: T.textDim,
                                                }}>
                                                    Subscription Status
                                                </span>
                                                <span style={{
                                                    fontFamily: T.serif,
                                                    fontSize: "16px",
                                                    color: subStatus.status === 'active' ? T.up : T.textSub,
                                                    fontStyle: "italic",
                                                }}>
                                                    {subStatus.status === 'active' ? 'Active' : 'No active subscription'}
                                                </span>
                                            </div>
                                            <span style={{
                                                fontFamily: T.mono,
                                                fontSize: "10px",
                                                letterSpacing: "0.1em",
                                                textTransform: "uppercase",
                                                color: subStatus.status === 'active' ? T.up : T.textDim,
                                                border: `1px solid ${subStatus.status === 'active' ? T.upBorder : T.borderMid}`, borderRadius: 8,
                                                padding: "4px 10px",
                                            }}>
                                                {subStatus.status}
                                            </span>
                                        </div>

                                        {/* Detail rows */}
                                        <div style={{ borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
                                            <div style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center",
                                                padding: "14px 0",
                                                borderBottom: `1px solid ${T.border}`,
                                            }}>
                                                <span style={{
                                                    fontFamily: T.mono,
                                                    fontSize: "10px",
                                                    letterSpacing: "0.1em",
                                                    textTransform: "uppercase",
                                                    color: T.textDim,
                                                }}>
                                                    Current Tier
                                                </span>
                                                <span style={{
                                                    fontFamily: T.serif,
                                                    fontSize: "14px",
                                                    color: T.text,
                                                    fontWeight: 400,
                                                    textTransform: "capitalize",
                                                    fontStyle: "italic",
                                                }}>
                                                    {subStatus.plan}
                                                </span>
                                            </div>

                                            {subStatus.expires_at && (
                                                <div style={{
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                    padding: "14px 0",
                                                }}>
                                                    <span style={{
                                                        fontFamily: T.mono,
                                                        fontSize: "10px",
                                                        letterSpacing: "0.1em",
                                                        textTransform: "uppercase",
                                                        color: T.textDim,
                                                    }}>
                                                        Renewal / Expiry
                                                    </span>
                                                    <span style={{
                                                        fontFamily: T.mono,
                                                        fontSize: "13px",
                                                        color: T.gold,
                                                        letterSpacing: "0.05em",
                                                    }}>
                                                        {new Date(subStatus.expires_at).toLocaleDateString('en-IN', {
                                                            day: '2-digit', month: 'short', year: 'numeric',
                                                        })}
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        <div style={{
                                            display: "flex",
                                            justifyContent: "flex-end",
                                            marginTop: "32px",
                                        }}>
                                            <PrimaryButton onClick={() => router.push('/billing')}>
                                                <Sparkles style={{ width: 12, height: 12 }} />
                                                Manage Subscription
                                            </PrimaryButton>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </DashboardLayout>
        </>
    );
}
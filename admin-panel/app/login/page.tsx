"use client";
import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { apiFetch } from "@/lib/api";
import { GlassCard } from "@/components/ui/GlassCard";
import { Shield, Loader2, Key } from "lucide-react";
import { toast, ToastProvider } from "@/components/ui/Toast";

const AMBER = "#f5c563";
const AMBER_DIM = "rgba(245,197,99,0.08)";

export default function AdminLoginPage() {
    const router = useRouter();
    const { login } = useAuth();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [otpRequired, setOtpRequired] = useState(false);
    const [otp, setOtp] = useState("");
    const [sessionId, setSessionId] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        // If already logged in as admin, redirect to dashboard
        const token = localStorage.getItem("auth_token");
        const userStr = localStorage.getItem("auth_user");
        if (token && userStr) {
            try {
                const user = JSON.parse(userStr);
                if (user.role === "admin") {
                    router.push("/");
                }
            } catch (e) {
                // Ignore
            }
        }
    }, [router]);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const data = await apiFetch("/auth/login", {
                method: "POST",
                body: JSON.stringify({ email, password }),
            });
            if (data.otp_required) {
                setSessionId(data.session_id);
                setOtpRequired(true);
                toast("success", "Verification Code Sent", "Please check your registered email for a 6-digit OTP.");
            } else {
                if (data.role !== "admin") {
                    toast("error", "Access Denied", "Only platform administrators are permitted to enter this console.");
                    return;
                }
                login(data.access_token, {
                    user_id: data.user_id,
                    name: data.name,
                    role: data.role,
                    vetting_badge: data.vetting_badge,
                });
                toast("success", "Welcome Back", `Signed in as Administrator: ${data.name}`);
                router.push("/");
            }
        } catch (err: any) {
            toast("error", "Authentication Failed", err.message || "Invalid credentials.");
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const data = await apiFetch("/auth/verify-otp", {
                method: "POST",
                body: JSON.stringify({ session_id: sessionId, otp }),
            });
            if (data.role !== "admin") {
                toast("error", "Access Denied", "Only platform administrators are permitted to enter this console.");
                return;
            }
            login(data.access_token, {
                user_id: data.user_id,
                name: data.name,
                role: data.role,
                vetting_badge: data.vetting_badge,
            });
            toast("success", "Welcome Back", `Signed in as Administrator: ${data.name}`);
            router.push("/");
        } catch (err: any) {
            toast("error", "Verification Failed", err.message || "Invalid OTP code.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#08080a",
            padding: "24px",
            color: "#f0ede6",
            position: "relative",
            overflow: "hidden"
        }}>
            <ToastProvider />

            {/* Glowing background */}
            <div style={{
                position: "absolute",
                width: "50vw",
                height: "50vw",
                borderRadius: "50%",
                background: "radial-gradient(circle, rgba(245,197,99,0.06) 0%, transparent 70%)",
                filter: "blur(80px)",
                top: "-10%",
                right: "-10%",
                pointerEvents: "none"
            }} />
            <div style={{
                position: "absolute",
                width: "50vw",
                height: "50vw",
                borderRadius: "50%",
                background: "radial-gradient(circle, rgba(139,92,246,0.02) 0%, transparent 70%)",
                filter: "blur(80px)",
                bottom: "-10%",
                left: "-10%",
                pointerEvents: "none"
            }} />

            <div style={{ width: "100%", maxWidth: "420px", position: "relative", zIndex: 1 }}>
                <GlassCard glow="amber">
                    <div style={{ textAlign: "center", marginBottom: "32px" }}>
                        <div style={{
                            width: "48px",
                            height: "48px",
                            borderRadius: "12px",
                            background: "linear-gradient(135deg, #f5c563 0%, #8b6e2f 100%)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            margin: "0 auto 16px"
                        }}>
                            <Shield size={24} color="#08080a" />
                        </div>
                        <h1 style={{ fontFamily: "Outfit, sans-serif", fontSize: "24px", fontWeight: 800, letterSpacing: "-0.02em", color: "#ffffff", margin: 0 }}>
                            Admin Console
                        </h1>
                        <p style={{ fontFamily: "monospace", fontSize: "10px", color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.08em", marginTop: "4px" }}>
                            FounderHQ Control Centre
                        </p>
                    </div>

                    {!otpRequired ? (
                        <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                <label style={{ fontFamily: "monospace", fontSize: "10px", textTransform: "uppercase", color: "var(--text-secondary)", letterSpacing: "0.06em" }}>
                                    Operator Email
                                </label>
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="operator@founderhq.io"
                                    required
                                    style={{
                                        background: "#08080a",
                                        border: "1px solid rgba(255,255,255,0.06)",
                                        color: "#f0ede6",
                                        padding: "12px",
                                        fontSize: "13px",
                                        borderRadius: "8px",
                                        outline: "none"
                                    }}
                                />
                            </div>

                            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                <label style={{ fontFamily: "monospace", fontSize: "10px", textTransform: "uppercase", color: "var(--text-secondary)", letterSpacing: "0.06em" }}>
                                    Security Password
                                </label>
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="••••••••••"
                                    required
                                    style={{
                                        background: "#08080a",
                                        border: "1px solid rgba(255,255,255,0.06)",
                                        color: "#f0ede6",
                                        padding: "12px",
                                        fontSize: "13px",
                                        borderRadius: "8px",
                                        outline: "none"
                                    }}
                                />
                            </div>

                            {/* Credentials hint */}
                            <div style={{
                                display: "flex",
                                alignItems: "flex-start",
                                gap: "10px",
                                padding: "12px 14px",
                                backgroundColor: AMBER_DIM,
                                border: "1px solid rgba(245,197,99,0.18)"
                            }}>
                                <Shield size={13} color={AMBER} style={{ flexShrink: 0, marginTop: "2px" }} />
                                <p style={{ fontFamily: "monospace", fontSize: "9px", color: AMBER, lineHeight: 1.6, textTransform: "uppercase", margin: 0 }}>
                                    Operator: <strong>gouravbirwaz@gmail.com</strong> / <strong>Gourav@123</strong>
                                </p>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                style={{
                                    background: "linear-gradient(135deg, #f5c563 0%, #d4a84b 100%)",
                                    color: "#08080a",
                                    border: "none",
                                    borderRadius: "8px",
                                    padding: "12px",
                                    fontSize: "12px",
                                    fontWeight: 700,
                                    fontFamily: "monospace",
                                    textTransform: "uppercase",
                                    letterSpacing: "0.08em",
                                    cursor: loading ? "not-allowed" : "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: "8px",
                                    transition: "opacity 0.25s",
                                    opacity: loading ? 0.7 : 1
                                }}
                            >
                                {loading ? (
                                    <Loader2 size={14} className="animate-spin" />
                                ) : (
                                    "Access Console"
                                )}
                            </button>
                        </form>
                    ) : (
                        <form onSubmit={handleVerifyOtp} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                <label style={{ fontFamily: "monospace", fontSize: "10px", textTransform: "uppercase", color: "var(--text-secondary)", letterSpacing: "0.06em" }}>
                                    Verification Code (OTP)
                                </label>
                                <input
                                    type="text"
                                    value={otp}
                                    onChange={(e) => setOtp(e.target.value)}
                                    placeholder="000000"
                                    required
                                    maxLength={6}
                                    style={{
                                        background: "#08080a",
                                        border: "1px solid rgba(255,255,255,0.06)",
                                        color: "#f0ede6",
                                        padding: "12px",
                                        fontSize: "16px",
                                        textAlign: "center",
                                        letterSpacing: "8px",
                                        borderRadius: "8px",
                                        outline: "none"
                                    }}
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                style={{
                                    background: "linear-gradient(135deg, #f5c563 0%, #d4a84b 100%)",
                                    color: "#08080a",
                                    border: "none",
                                    borderRadius: "8px",
                                    padding: "12px",
                                    fontSize: "12px",
                                    fontWeight: 700,
                                    fontFamily: "monospace",
                                    textTransform: "uppercase",
                                    letterSpacing: "0.08em",
                                    cursor: loading ? "not-allowed" : "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: "8px",
                                    transition: "opacity 0.25s",
                                    opacity: loading ? 0.7 : 1
                                }}
                            >
                                {loading ? (
                                    <Loader2 size={14} className="animate-spin" />
                                ) : (
                                    "Confirm Verification"
                                )}
                            </button>
                        </form>
                    )}
                </GlassCard>
            </div>
        </div>
    );
}

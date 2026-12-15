"use client";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Mail, Lock, Check, User, Phone, UserCheck, ArrowRight, Shield } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useRouter } from "next/navigation";
import { toast, ToastProvider } from "@/components/ui/Toast";
import Link from "next/link";
import * as React from "react";
import { apiFetch } from "@/lib/api";

// ─── Design Tokens ────────────────────────────────────────────────────────────
const BG       = "var(--surface-0, #000000)";
const BG_CARD  = "var(--card-bg, #0C0C0E)";
const BG_LIFT  = "var(--surface-3, #1A1A20)";
const BORDER   = "var(--border-subtle, rgba(255,255,255,0.07))";
const BORDER_MED = "var(--border-default, rgba(255,255,255,0.11))";
const GOLD     = "var(--accent-violet, #FFFFFF)";
const GOLD_DIM = "var(--surface-3)";
const WHITE    = "var(--text-primary, #FFFFFF)";
const MUTED    = "var(--text-tertiary, #71717A)";
const MUTED_MED = "var(--text-secondary, #A1A1AA)";
const FOCUS_BORDER = "var(--accent-violet, #FFFFFF)";

const T = {
    mono: "'DM Mono', monospace",
};

// ─── Roles ────────────────────────────────────────────────────────────────────
const ROLES = [
    { id: "founder",   label: "Founder" },
    { id: "mentor",    label: "Mentor" },
    { id: "investor",  label: "Investor" },
    { id: "incubator", label: "Incubator" },
] as const;

const MOCK_GOOGLE_ACCOUNTS = [
    { name: "Priya Sharma",  email: "priya@founderhq.com" },
    { name: "Arjun Mehta",   email: "arjun@founderhq.com" },
    { name: "Neha Joshi",    email: "neha@founderhq.com" },
    { name: "Dev Innovator", email: "dev@founderhq.com", isNew: true },
];

// ─── Shared input style ───────────────────────────────────────────────────────
const inputBase: React.CSSProperties = {
    width: "100%",
    borderRadius: "12px",
    fontSize: "12px",
    color: WHITE,
    background: BG,
    border: `1px solid ${BORDER_MED}`,
    outline: "none",
    padding: "10px 12px 10px 36px",
    transition: "border-color 0.15s",
    fontFamily: T.mono,
};

function Field({
    label,
    icon: Icon,
    style,
    ...props
}: {
    label: string;
    icon: React.ElementType;
} & React.InputHTMLAttributes<HTMLInputElement> & { style?: React.CSSProperties }) {
    const [focused, setFocused] = useState(false);
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontFamily: T.mono, fontSize: "9px", fontWeight: 600, color: MUTED_MED, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                {label}
            </label>
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                <Icon
                    size={13}
                    style={{
                        position: "absolute",
                        left: "12px",
                        color: focused ? GOLD : MUTED,
                        pointerEvents: "none",
                        transition: "color 0.15s",
                        flexShrink: 0,
                    }}
                />
                <input
                    {...props}
                    style={{
                        ...inputBase,
                        borderColor: focused ? FOCUS_BORDER : BORDER_MED,
                        ...style,
                    }}
                    onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
                    onBlur={(e)  => { setFocused(false); props.onBlur?.(e); }}
                />
            </div>
        </div>
    );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function RegisterPage() {
    const { login } = useAuth();
    const [role,        setRole]        = useState("founder");
    const [name,        setName]        = useState("");
    const [email,       setEmail]       = useState("");
    const [phoneNumber, setPhoneNumber] = useState("");
    const [password,    setPassword]    = useState("");
    const [agreed,      setAgreed]      = useState(false);
    const [loading,     setLoading]     = useState(false);
    const router = useRouter();

    const [otpRequired, setOtpRequired] = useState(false);
    const [sessionId,   setSessionId]   = useState("");
    const [otp,         setOtp]         = useState("");
    const [otpLoading,  setOtpLoading]  = useState(false);

    const [actualGoogleToken,  setActualGoogleToken]  = useState("");
    const [showGoogleModal,    setShowGoogleModal]    = useState(false);
    const [selectedGoogleEmail,setSelectedGoogleEmail]= useState("");
    const [selectedGoogleName, setSelectedGoogleName] = useState("");
    const [googleRegNeeded,    setGoogleRegNeeded]    = useState(false);
    const [googlePhone,        setGooglePhone]        = useState("");
    const [googleRole,         setGoogleRole]         = useState("founder");
    const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
    const [selectedLookingFor, setSelectedLookingFor] = useState<string[]>([]);

    useEffect(() => {
        if (typeof window !== "undefined") {
            const params = new URLSearchParams(window.location.search);
            const plan = params.get("plan");
            if (plan) localStorage.setItem("selected_plan", plan);
        }

        let activeScript: HTMLScriptElement | null = null;
        const initGoogle = async () => {
            let clientId = "1089373221577-s3m7s2n9frlu8ih9ks49um8cvbbqt6n7.apps.googleusercontent.com";
            try {
                const cfg = await apiFetch("/auth/config");
                if (cfg?.google_client_id) clientId = cfg.google_client_id;
            } catch {}

            const script = document.createElement("script");
            script.src = "https://accounts.google.com/gsi/client";
            script.async = true;
            script.defer = true;
            script.onload = () => {
                const win = window as any;
                if (win.google) {
                    win.google.accounts.id.initialize({
                        client_id: clientId,
                        callback: (res: any) => handleActualGoogleSignUp(res.credential),
                    });
                    win.google.accounts.id.renderButton(
                        document.getElementById("google-signup-btn"),
                        { theme: "filled_black", size: "large", shape: "rectangular", width: 380 }
                    );
                }
            };
            document.body.appendChild(script);
            activeScript = script;
        };
        initGoogle();
        return () => { if (activeScript) { try { document.body.removeChild(activeScript); } catch {} } };
    }, []);

    const handleActualGoogleSignUp = async (idToken: string) => {
        setLoading(true);
        try {
            const data = await apiFetch("/auth/google", {
                method: "POST",
                body: JSON.stringify({ id_token: idToken }),
            });
            if (data.registration_needed) {
                setActualGoogleToken(idToken);
                setSelectedGoogleEmail(data.email);
                setSelectedGoogleName(data.name);
                setGoogleRegNeeded(true);
                setShowGoogleModal(true);
            } else if (data.otp_required) {
                setSessionId(data.session_id);
                setOtpRequired(true);
                setShowGoogleModal(false);
                toast("success", "Code sent", "Check your email for a verification code.");
            }
        } catch (err: any) {
            toast("error", "Google sign-up failed", err.message || "Something went wrong.");
        } finally {
            setLoading(false);
        }
    };

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!agreed) {
            toast("error", "Terms required", "Please agree to the terms to continue.");
            return;
        }
        setLoading(true);
        try {
            const data = await apiFetch("/auth/register", {
                method: "POST",
                body: JSON.stringify({
                    name,
                    email,
                    phone_number: phoneNumber,
                    password,
                    role,
                    interests: selectedInterests,
                    looking_for: selectedLookingFor
                }),
            });
            if (data.otp_required) {
                setSessionId(data.session_id);
                setOtpRequired(true);
                toast("success", "Code sent", `Check ${data.email} for your verification code.`);
            }
        } catch (err: any) {
            toast("error", "Registration failed", err.message || "Something went wrong.");
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        setOtpLoading(true);
        try {
            const data = await apiFetch("/auth/verify-otp", {
                method: "POST",
                body: JSON.stringify({ session_id: sessionId, otp }),
            });
            login(data.access_token, {
                user_id: data.user_id,
                name: data.name,
                role: data.role,
                vetting_badge: data.vetting_badge,
            });
            toast("success", "Account created", `Welcome to FounderHQ, ${data.name}!`);
            const selectedPlan = localStorage.getItem("selected_plan");
            if (selectedPlan && selectedPlan !== "free") {
                localStorage.removeItem("selected_plan");
                router.push(`/billing?plan=${selectedPlan}`);
            } else {
                router.push("/dashboard");
            }
        } catch (err: any) {
            toast("error", "Verification failed", err.message || "That code didn't work.");
        } finally {
            setOtpLoading(false);
        }
    };

    const selectGoogleAccount = async (account: (typeof MOCK_GOOGLE_ACCOUNTS)[0]) => {
        setSelectedGoogleEmail(account.email);
        setSelectedGoogleName(account.name);
        setLoading(true);
        try {
            const data = await apiFetch("/auth/google", {
                method: "POST",
                body: JSON.stringify({ email: account.email, name: account.name }),
            });
            if (data.registration_needed) {
                setGoogleRegNeeded(true);
            } else if (data.otp_required) {
                setSessionId(data.session_id);
                setOtpRequired(true);
                setShowGoogleModal(false);
                toast("success", "Code sent", `Check ${data.email} for a verification code.`);
            }
        } catch (err: any) {
            toast("error", "Google sign-up failed", err.message || "Something went wrong.");
        } finally {
            setLoading(false);
        }
    };

    const completeGoogleRegistration = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!googlePhone) {
            toast("error", "Phone required", "Please enter your phone number.");
            return;
        }
        setLoading(true);
        try {
            const data = await apiFetch("/auth/google", {
                method: "POST",
                body: JSON.stringify({
                    id_token: actualGoogleToken || undefined,
                    email: actualGoogleToken ? undefined : selectedGoogleEmail,
                    name:  actualGoogleToken ? undefined : selectedGoogleName,
                    role: googleRole,
                    phone_number: googlePhone,
                    interests: selectedInterests,
                    looking_for: selectedLookingFor
                }),
            });
            if (data.otp_required) {
                setSessionId(data.session_id);
                setOtpRequired(true);
                setGoogleRegNeeded(false);
                setShowGoogleModal(false);
                toast("success", "Almost there", "Enter the code to confirm your account.");
            }
        } catch (err: any) {
            toast("error", "Registration failed", err.message || "Something went wrong.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <style>{`
                *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
                body { margin: 0; }
                input::placeholder { color: ${MUTED}; opacity: 1; }
                input:-webkit-autofill {
                    -webkit-box-shadow: 0 0 0 100px ${BG} inset !important;
                    -webkit-text-fill-color: ${WHITE} !important;
                }
                @media (min-width: 900px) {
                    .left-panel { display: flex !important; }
                }
            `}</style>
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>

            <div style={{
                minHeight: "100vh",
                width: "100%",
                display: "flex",
                fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                WebkitFontSmoothing: "antialiased",
                backgroundColor: BG,
                color: WHITE,
            }}>
                <ToastProvider />

                {/* ── Left panel — brand ───────────────────────────────────── */}
                <div style={{
                    display: "none",
                    width: "420px",
                    flexShrink: 0,
                    flexDirection: "column",
                    justifyContent: "space-between",
                    padding: "48px",
                    borderRight: `1px solid ${BORDER}`,
                    backgroundColor: BG_CARD,
                }} className="left-panel">
                    <Link href="/" style={{ display: "flex", alignItems: "center", gap: "10px", textDecoration: "none" }}>
                        <div style={{
                            width: "28px", height: "28px",
                            border: `1px solid ${BORDER}`, borderRadius: 12, backgroundColor: BG_LIFT,
                            overflow: "hidden", flexShrink: 0,
                        }}>
                            <img src="/logo.png" alt="FounderHQ" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        </div>
                        <span style={{ fontSize: "13px", fontWeight: 800, letterSpacing: "-0.02em", color: WHITE }}>
                            FounderHQ
                        </span>
                    </Link>

                    <div>
                        <p style={{ fontFamily: T.mono, fontSize: "9px", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: GOLD, marginBottom: "16px" }}>
                            The Startup Command Center · India
                        </p>
                        <h2 style={{
                            fontFamily: "Georgia, 'Times New Roman', serif",
                            fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em",
                            lineHeight: 1.2, color: WHITE, marginBottom: "24px",
                        }}>
                            Everything you need to raise your first round.
                        </h2>
                        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                            {[
                                "Live investor pitch rooms with presence tracking",
                                "Cap table modeller with dilution scenarios",
                                "Secure document vault for term sheets & decks",
                                "Verified founder and investor directory",
                            ].map((item, i) => (
                                <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}>
                                    <div style={{
                                        width: "16px", height: "16px",
                                        backgroundColor: GOLD_DIM, border: `1px solid ${GOLD}`, borderRadius: 12,
                                        display: "flex", alignItems: "center", justifyContent: "center",
                                        flexShrink: 0, marginTop: "1px",
                                    }}>
                                        <Check size={9} color={GOLD} strokeWidth={3} />
                                    </div>
                                    <span style={{ fontFamily: T.mono, fontSize: "10px", color: MUTED_MED, textTransform: "uppercase" }}>{item}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <p style={{ fontFamily: T.mono, fontSize: "9px", color: MUTED }}>
                        © 2026 FounderHQ Technologies Pvt. Ltd.
                    </p>
                </div>

                {/* ── Right panel — form ───────────────────────────────────── */}
                <div style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "40px 24px",
                    overflowY: "auto",
                }}>
                    <div style={{ width: "100%", maxWidth: "440px" }}>
                        <AnimatePresence mode="wait">
                            {!otpRequired ? (
                                <motion.div
                                    key="register"
                                    initial={{ opacity: 0, y: 12 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -12 }}
                                    transition={{ duration: 0.22 }}
                                >
                                    {/* Header */}
                                    <div style={{ marginBottom: "32px" }}>
                                        {/* Mobile logo */}
                                        <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: "8px", textDecoration: "none", marginBottom: "28px" }}
                                            className="mobile-logo">
                                            <div style={{
                                                width: "24px", height: "24px",
                                                border: `1px solid ${BORDER}`, borderRadius: 12, backgroundColor: BG_LIFT, overflow: "hidden",
                                            }}>
                                                <img src="/logo.png" alt="FounderHQ" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                            </div>
                                            <span style={{ fontSize: "12px", fontWeight: 800, letterSpacing: "-0.02em", color: WHITE }}>
                                                FounderHQ
                                            </span>
                                        </Link>

                                        <h1 style={{
                                            fontSize: "22px", fontWeight: 600, letterSpacing: "-0.02em",
                                            color: WHITE, marginBottom: "6px",
                                        }}>
                                            Create Your Account
                                        </h1>
                                        <p style={{ fontSize: "12px", color: MUTED, lineHeight: 1.5, fontFamily: T.mono }}>
                                            JOIN 2,500+ FOUNDERS BUILDING ON FOUNDERHQ.
                                        </p>
                                    </div>

                                    <form onSubmit={handleRegister} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>

                                        {/* Role selector */}
                                        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                            <label style={{ fontFamily: T.mono, fontSize: "9px", fontWeight: 600, color: MUTED_MED, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                                                I am joining as a
                                            </label>
                                            <div style={{
                                                display: "grid",
                                                gridTemplateColumns: "repeat(4, 1fr)",
                                                gap: "6px",
                                                padding: "4px",
                                                backgroundColor: BG_CARD,
                                                border: `1px solid ${BORDER}`, borderRadius: 8,
                                            }}>
                                                {ROLES.map((r) => (
                                                    <button
                                                        key={r.id}
                                                        type="button"
                                                        onClick={() => setRole(r.id)}
                                                        style={{
                                                            padding: "7px 0",
                                                            fontSize: "10px",
                                                            fontFamily: T.mono,
                                                            fontWeight: 600,
                                                            border: "none",
                                                            cursor: "pointer",
                                                            transition: "all 0.15s",
                                                            backgroundColor: role === r.id ? GOLD : "transparent",
                                                            color: role === r.id ? "var(--accent-contrast, #FFFFFF)" : MUTED,
                                                        }}
                                                    >
                                                        {r.label.toUpperCase()}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {/* Name + Phone */}
                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                                            <Field
                                                label="Full Name"
                                                icon={User}
                                                type="text"
                                                value={name}
                                                onChange={(e) => setName(e.target.value)}
                                                placeholder="Your name"
                                                required
                                            />
                                            <Field
                                                label="Phone"
                                                icon={Phone}
                                                type="tel"
                                                value={phoneNumber}
                                                onChange={(e) => setPhoneNumber(e.target.value)}
                                                placeholder="+91 …"
                                                required
                                            />
                                        </div>

                                        {/* Email */}
                                        <Field
                                            label="Email Address"
                                            icon={Mail}
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            placeholder="you@company.com"
                                            required
                                        />

                                        {/* Password */}
                                        <Field
                                            label="Password"
                                            icon={Lock}
                                            type="password"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            placeholder="Min. 8 characters"
                                            required
                                        />

                                         {/* Sectors of Interest */}
                                         <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                             <label style={{ fontSize: "10px", fontWeight: 600, color: MUTED, letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: T.mono }}>
                                                 Sectors of Interest
                                             </label>
                                             <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                                                 {["AI/ML", "FinTech", "HealthTech", "B2B SaaS", "Web3/Crypto", "Cleantech", "EdTech"].map(sec => {
                                                     const isSel = selectedInterests.includes(sec);
                                                     return (
                                                         <button
                                                             key={sec}
                                                             type="button"
                                                             onClick={() => {
                                                                 if (isSel) setSelectedInterests(selectedInterests.filter(x => x !== sec));
                                                                 else setSelectedInterests([...selectedInterests, sec]);
                                                             }}
                                                             style={{
                                                                 padding: "5px 10px",
                                                                 fontSize: "10px",
                                                                 fontFamily: T.mono,
                                                                 backgroundColor: isSel ? GOLD : "transparent",
                                                                 color: isSel ? "#000" : MUTED,
                                                                 border: `1px solid ${isSel ? GOLD : BORDER_MED}`, borderRadius: 8,
                                                                 cursor: "pointer",
                                                                 transition: "all 0.15s"
                                                             }}
                                                         >
                                                             {sec}
                                                         </button>
                                                     );
                                                 })}
                                             </div>
                                         </div>

                                         {/* What are you looking for? */}
                                         <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "12px" }}>
                                             <label style={{ fontSize: "10px", fontWeight: 600, color: MUTED, letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: T.mono }}>
                                                 Looking For
                                             </label>
                                             <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                                                 {["Investment", "Co-founder", "Mentorship", "Partnerships", "Career Opportunities"].map(look => {
                                                     const isSel = selectedLookingFor.includes(look);
                                                     return (
                                                         <button
                                                             key={look}
                                                             type="button"
                                                             onClick={() => {
                                                                 if (isSel) setSelectedLookingFor(selectedLookingFor.filter(x => x !== look));
                                                                 else setSelectedLookingFor([...selectedLookingFor, look]);
                                                             }}
                                                             style={{
                                                                 padding: "5px 10px",
                                                                 fontSize: "10px",
                                                                 fontFamily: T.mono,
                                                                 backgroundColor: isSel ? GOLD : "transparent",
                                                                 color: isSel ? "#000" : MUTED,
                                                                 border: `1px solid ${isSel ? GOLD : BORDER_MED}`, borderRadius: 8,
                                                                 cursor: "pointer",
                                                                 transition: "all 0.15s"
                                                             }}
                                                         >
                                                             {look}
                                                         </button>
                                                     );
                                                 })}
                                             </div>
                                         </div>

                                         {/* Divider */}
                                         <div style={{ height: "1px", backgroundColor: BORDER }} />

                                        {/* Terms */}
                                        <button
                                            type="button"
                                            onClick={() => setAgreed(!agreed)}
                                            style={{
                                                display: "flex", alignItems: "flex-start", gap: "10px",
                                                background: "transparent", border: "none", cursor: "pointer",
                                                padding: 0, textAlign: "left",
                                            }}
                                        >
                                            <div style={{
                                                width: "16px", height: "16px",
                                                display: "flex", alignItems: "center", justifyContent: "center",
                                                flexShrink: 0, marginTop: "1px",
                                                transition: "all 0.15s",
                                                backgroundColor: agreed ? GOLD : "transparent",
                                                border: agreed ? `1px solid ${GOLD}` : `1px solid ${BORDER_MED}`, borderRadius: 12,
                                            }}>
                                                {agreed && <Check size={9} color="var(--accent-contrast, #FFFFFF)" strokeWidth={3} />}
                                            </div>
                                            <span style={{ fontSize: "12px", color: MUTED, lineHeight: 1.5, fontFamily: T.mono }}>
                                                I AGREE TO THE{" "}
                                                <Link href="/terms" style={{ color: GOLD, fontWeight: 600, textDecoration: "none" }}>
                                                    TERMS OF SERVICE
                                                </Link>
                                                {" "}AND{" "}
                                                <Link href="/privacy" style={{ color: GOLD, fontWeight: 600, textDecoration: "none" }}>
                                                    PRIVACY POLICY
                                                </Link>
                                            </span>
                                        </button>

                                        {/* Submit */}
                                        <button
                                            type="submit"
                                            disabled={loading}
                                            style={{
                                                width: "100%",
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                gap: "8px",
                                                backgroundColor: GOLD,
                                                border: `1px solid ${GOLD}`, borderRadius: 12,
                                                padding: "12px",
                                                fontSize: "11px",
                                                fontWeight: 700,
                                                color: "var(--accent-contrast, #FFFFFF)",
                                                cursor: loading ? "not-allowed" : "pointer",
                                                opacity: loading ? 0.6 : 1,
                                                transition: "all 0.15s",
                                                letterSpacing: "0.08em",
                                                textTransform: "uppercase",
                                                fontFamily: T.mono,
                                            }}
                                            onMouseEnter={e => { if (!loading) { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = GOLD; } }}
                                            onMouseLeave={e => { if (!loading) { e.currentTarget.style.background = GOLD; e.currentTarget.style.color = "var(--accent-contrast, #FFFFFF)"; } }}
                                        >
                                            {loading ? "Creating Account…" : (
                                                <>Create Account <ArrowRight size={12} /></>
                                            )}
                                        </button>
                                    </form>

                                    {/* Divider */}
                                    <div style={{
                                        display: "flex", alignItems: "center", gap: "12px",
                                        margin: "24px 0",
                                    }}>
                                        <div style={{ flex: 1, height: "1px", backgroundColor: BORDER }} />
                                        <span style={{ fontFamily: T.mono, fontSize: "9px", color: MUTED, textTransform: "uppercase" }}>or continue with</span>
                                        <div style={{ flex: 1, height: "1px", backgroundColor: BORDER }} />
                                    </div>

                                    {/* Google SSO */}
                                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
                                        <div id="google-signup-btn" style={{ width: "100%", display: "flex", justifyContent: "center" }} />
                                        <button
                                            type="button"
                                            onClick={() => setShowGoogleModal(true)}
                                            style={{
                                                fontSize: "9px", color: MUTED,
                                                background: "transparent", border: "none",
                                                cursor: "pointer", fontFamily: T.mono,
                                                textTransform: "uppercase",
                                                transition: "color 0.15s",
                                            }}
                                        >
                                            Demo / developer bypass
                                        </button>
                                    </div>

                                    {/* Sign in link */}
                                    <p style={{
                                        marginTop: "28px", paddingTop: "20px",
                                        borderTop: `1px solid ${BORDER}`,
                                        fontSize: "12px", color: MUTED, textAlign: "center",
                                        fontFamily: T.mono
                                    }}>
                                        ALREADY HAVE AN ACCOUNT?{" "}
                                        <Link href="/login" style={{ color: GOLD, fontWeight: 600, textDecoration: "none" }}>
                                            SIGN IN
                                        </Link>
                                    </p>
                                    <p style={{
                                        marginTop: "10px",
                                        fontSize: "11px", color: MUTED, textAlign: "center",
                                        fontFamily: T.mono
                                    }}>
                                        ARE YOU A SERVICE VENDOR?{" "}
                                        <Link href="/vendors/register" style={{ color: GOLD, fontWeight: 600, textDecoration: "none" }}>
                                            VENDOR REGISTRATION
                                        </Link>
                                    </p>
                                </motion.div>
                            ) : (
                                /* ── OTP View ───────────────────────────────── */
                                <motion.div
                                    key="otp"
                                    initial={{ opacity: 0, y: 12 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -12 }}
                                    transition={{ duration: 0.22 }}
                                >
                                    <div style={{
                                        display: "flex", flexDirection: "column",
                                        alignItems: "center", textAlign: "center", marginBottom: "36px",
                                    }}>
                                        <div style={{
                                            width: "48px", height: "48px",
                                            backgroundColor: GOLD_DIM,
                                            border: `1px solid ${GOLD}`, borderRadius: 12,
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            marginBottom: "16px",
                                        }}>
                                            <Shield size={20} color={GOLD} />
                                        </div>
                                        <h2 style={{ fontSize: "20px", fontWeight: 600, letterSpacing: "-0.02em", color: WHITE, marginBottom: "8px" }}>
                                            Check Your Email
                                        </h2>
                                        <p style={{ fontFamily: T.mono, fontSize: "11px", color: MUTED, lineHeight: 1.6, maxWidth: "320px" }}>
                                            WE SENT A 6-DIGIT CODE TO{" "}
                                            <span style={{ color: MUTED_MED, fontWeight: 600 }}>{email}</span>.
                                            ENTER IT BELOW TO ACTIVATE YOUR ACCOUNT.
                                        </p>
                                    </div>

                                    <form onSubmit={handleVerifyOtp} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            value={otp}
                                            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                            style={{
                                                width: "100%",
                                                borderRadius: "12px",
                                                textAlign: "center",
                                                fontSize: "28px",
                                                fontWeight: 700,
                                                letterSpacing: "0.5em",
                                                color: WHITE,
                                                background: BG_CARD,
                                                border: `1px solid ${BORDER_MED}`,
                                                outline: "none",
                                                padding: "18px 12px",
                                                fontFamily: T.mono,
                                            }}
                                            placeholder="——————"
                                            required
                                        />

                                        <button
                                            type="submit"
                                            disabled={otpLoading || otp.length < 6}
                                            style={{
                                                width: "100%",
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                gap: "8px",
                                                backgroundColor: GOLD,
                                                border: `1px solid ${GOLD}`, borderRadius: 12,
                                                padding: "12px",
                                                fontSize: "11px",
                                                fontWeight: 700,
                                                color: "var(--accent-contrast, #FFFFFF)",
                                                cursor: (otpLoading || otp.length < 6) ? "not-allowed" : "pointer",
                                                opacity: (otpLoading || otp.length < 6) ? 0.5 : 1,
                                                transition: "all 0.15s",
                                                fontFamily: T.mono,
                                                textTransform: "uppercase",
                                                letterSpacing: "0.08em"
                                            }}
                                            onMouseEnter={e => { if (otp.length >= 6) { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = GOLD; } }}
                                            onMouseLeave={e => { if (otp.length >= 6) { e.currentTarget.style.background = GOLD; e.currentTarget.style.color = "var(--accent-contrast, #FFFFFF)"; } }}
                                        >
                                            {otpLoading ? "Verifying…" : "Verify and activate"}
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setOtpRequired(false)}
                                            style={{
                                                fontSize: "11px", color: MUTED, textAlign: "center",
                                                background: "transparent", border: "none",
                                                cursor: "pointer", fontFamily: T.mono,
                                                textTransform: "uppercase", letterSpacing: "0.04em"
                                            }}
                                        >
                                            ← Back to registration
                                        </button>
                                    </form>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </div>
            </div>

            {/* ── Google Account Picker Modal ──────────────────────────────── */}
            <AnimatePresence>
                {showGoogleModal && (
                    <div style={{
                        position: "fixed", inset: 0, zIndex: 50,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        backgroundColor: "rgba(0,0,0,0.6)",
                        backdropFilter: "blur(4px)",
                        padding: "24px",
                    }}>
                        <motion.div
                            initial={{ opacity: 0, scale: 0.97 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.97 }}
                            transition={{ duration: 0.18 }}
                            style={{
                                width: "100%", maxWidth: "400px",
                                border: `1px solid ${BORDER_MED}`, borderRadius: 14,
                                backgroundColor: BG_CARD,
                                padding: "32px",
                            }}
                        >
                            {!googleRegNeeded ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                                    <div>
                                        <h4 style={{ fontSize: "14px", fontWeight: 600, color: WHITE, marginBottom: "4px" }}>
                                            Choose an Account
                                        </h4>
                                        <p style={{ fontFamily: T.mono, fontSize: "10px", color: MUTED, textTransform: "uppercase" }}>to register with FounderHQ</p>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                        {MOCK_GOOGLE_ACCOUNTS.map((account) => (
                                            <button
                                                key={account.email}
                                                type="button"
                                                onClick={() => selectGoogleAccount(account)}
                                                style={{
                                                    display: "flex", alignItems: "center",
                                                    justifyContent: "space-between",
                                                    padding: "12px 14px",
                                                    border: `1px solid ${BORDER}`, borderRadius: 12,
                                                    backgroundColor: BG,
                                                    cursor: "pointer",
                                                    textAlign: "left",
                                                    transition: "border-color 0.12s",
                                                    fontFamily: "inherit",
                                                }}
                                                onMouseEnter={e => e.currentTarget.style.borderColor = GOLD}
                                                onMouseLeave={e => e.currentTarget.style.borderColor = BORDER}
                                            >
                                                <div>
                                                    <p style={{ fontSize: "12px", fontWeight: 600, color: WHITE, marginBottom: "2px" }}>
                                                        {account.name}
                                                    </p>
                                                    <p style={{ fontFamily: T.mono, fontSize: "9px", color: MUTED }}>{account.email}</p>
                                                </div>
                                                {account.isNew && (
                                                    <span style={{
                                                        fontFamily: T.mono, fontSize: "8px", fontWeight: 700,
                                                        letterSpacing: "0.08em", textTransform: "uppercase",
                                                        color: GOLD, backgroundColor: GOLD_DIM,
                                                        padding: "2px 6px",
                                                        border: `1px solid ${GOLD}`, borderRadius: 8,
                                                        flexShrink: 0,
                                                    }}>
                                                        New
                                                    </span>
                                                )}
                                            </button>
                                        ))}
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setShowGoogleModal(false)}
                                        style={{
                                            fontSize: "11px", color: MUTED, textAlign: "center",
                                            background: "transparent", border: "none",
                                            cursor: "pointer", fontFamily: T.mono,
                                            textTransform: "uppercase"
                                        }}
                                    >
                                        Cancel
                                    </button>
                                </div>
                            ) : (
                                <form onSubmit={completeGoogleRegistration} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                                    <div style={{ textAlign: "center" }}>
                                        <div style={{
                                            width: "40px", height: "40px",
                                            backgroundColor: GOLD_DIM, border: `1px solid ${GOLD}`, borderRadius: 12,
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            margin: "0 auto 12px",
                                        }}>
                                            <UserCheck size={18} color={GOLD} />
                                        </div>
                                        <h4 style={{ fontSize: "14px", fontWeight: 600, color: WHITE, marginBottom: "4px" }}>
                                            Complete Profile
                                        </h4>
                                        <p style={{ fontFamily: T.mono, fontSize: "10px", color: MUTED, textTransform: "uppercase" }}>
                                            A FEW MORE DETAILS TO GET YOU SETUP.
                                        </p>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                        <label style={{ fontFamily: T.mono, fontSize: "9px", fontWeight: 600, color: MUTED_MED, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                                            Workspace Role
                                        </label>
                                        <div style={{
                                            display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "6px",
                                            padding: "4px", backgroundColor: BG,
                                            border: `1px solid ${BORDER}`, borderRadius: 8,
                                        }}>
                                            {ROLES.map((r) => (
                                                <button
                                                    key={r.id}
                                                    type="button"
                                                    onClick={() => setGoogleRole(r.id)}
                                                    style={{
                                                        padding: "7px 0",
                                                        fontSize: "10px", fontWeight: 600,
                                                        border: "none", cursor: "pointer",
                                                        transition: "all 0.15s",
                                                        textTransform: "uppercase",
                                                        backgroundColor: googleRole === r.id ? GOLD : "transparent",
                                                        color: googleRole === r.id ? "var(--accent-contrast, #FFFFFF)" : MUTED,
                                                        fontFamily: T.mono,
                                                    }}
                                                >
                                                    {r.label.toUpperCase()}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <Field
                                        label="Phone Number"
                                        icon={Phone}
                                        type="tel"
                                        value={googlePhone}
                                        onChange={(e) => setGooglePhone(e.target.value)}
                                        placeholder="+91 99999 99999"
                                        required
                                    />

                                    <div style={{ display: "flex", gap: "10px" }}>
                                        <button
                                            type="button"
                                            onClick={() => setGoogleRegNeeded(false)}
                                            style={{
                                                flex: 1,
                                                fontSize: "11px", fontWeight: 600, color: MUTED,
                                                border: `1px solid ${BORDER_MED}`, borderRadius: 12,
                                                backgroundColor: "transparent",
                                                padding: "11px", cursor: "pointer",
                                                fontFamily: T.mono,
                                                textTransform: "uppercase"
                                            }}
                                        >
                                            Back
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={loading}
                                            style={{
                                                flex: 1,
                                                fontSize: "11px", fontWeight: 700, color: "var(--accent-contrast, #FFFFFF)",
                                                backgroundColor: GOLD, border: `1px solid ${GOLD}`, borderRadius: 12,
                                                padding: "11px",
                                                cursor: loading ? "not-allowed" : "pointer",
                                                opacity: loading ? 0.6 : 1,
                                                transition: "all 0.15s",
                                                fontFamily: T.mono,
                                                textTransform: "uppercase"
                                            }}
                                            onMouseEnter={e => { if (!loading) { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = GOLD; } }}
                                            onMouseLeave={e => { if (!loading) { e.currentTarget.style.background = GOLD; e.currentTarget.style.color = "var(--accent-contrast, #FFFFFF)"; } }}
                                        >
                                            {loading ? "Saving…" : "Save"}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            <style>{`
                @media (min-width: 900px) {
                    .left-panel { display: flex !important; }
                    .mobile-logo { display: none !important; }
                }
                @media (max-width: 899px) {
                    .left-panel { display: none !important; }
                    .mobile-logo { display: inline-flex !important; }
                }
            `}</style>
        </>
    );
}
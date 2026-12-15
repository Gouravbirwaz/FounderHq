"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast } from "@/components/ui/Toast";
import { useAuth } from "@/hooks/useAuth";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import {
    KYB_SLOT_LABELS,
    VT,
    VENDOR_FONT,
    VENDOR_STATUS_META,
    VendorPortfolioItem,
    VendorProfileData,
    VendorServiceItem,
    inputStyle,
    monoLabelStyle,
    primaryBtnStyle,
    secondaryBtnStyle,
    serifHeadingStyle,
} from "@/components/vendors/vendorTheme";
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Briefcase,
    Check,
    Eye,
    FileUp,
    Link2,
    Lock,
    Mail,
    Phone,
    Plus,
    Shield,
    ShieldCheck,
    Trash2,
    User,
} from "lucide-react";

const STEPS = [
    { num: 1, label: "Business Basics" },
    { num: 2, label: "Categories & Services" },
    { num: 3, label: "KYB Documents" },
    { num: 4, label: "Portfolio" },
    { num: 5, label: "Review & Submit" },
];

const EMPTY_SERVICE = (): VendorServiceItem => ({
    id: crypto.randomUUID ? crypto.randomUUID() : `svc-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title: "",
    description: "",
    price_min: 10000,
    price_max: 25000,
    currency: "INR",
    delivery_days_min: 3,
    delivery_days_max: 7,
    unit: "project",
});

const EMPTY_PORTFOLIO = (): VendorPortfolioItem => ({
    id: crypto.randomUUID ? crypto.randomUUID() : `pf-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title: "",
    description: "",
    client_name: "",
    external_url: "",
});

export default function VendorRegisterPage() {
    const router = useRouter();
    const { user, loading: authLoading, login } = useAuth();
    const [hasToken, setHasToken] = useState(false);
    const [authChecked, setAuthChecked] = useState(false);

    // Standalone Vendor Account Signup state (when not logged in)
    const [regBusinessName, setRegBusinessName] = useState("");
    const [regContactName, setRegContactName] = useState("");
    const [regEmail, setRegEmail] = useState("");
    const [regPhone, setRegPhone] = useState("");
    const [regPassword, setRegPassword] = useState("");
    const [regAgreed, setRegAgreed] = useState(false);
    const [regLoading, setRegLoading] = useState(false);
    const [regOtpRequired, setRegOtpRequired] = useState(false);
    const [regSessionId, setRegSessionId] = useState("");
    const [regOtp, setRegOtp] = useState("");
    const [regOtpLoading, setRegOtpLoading] = useState(false);

    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
    const [uploadingLogo, setUploadingLogo] = useState(false);
    const [uploadingPortfolioIdx, setUploadingPortfolioIdx] = useState<number | null>(null);

    const [step, setStep] = useState(1);
    const [categoriesCatalog, setCategoriesCatalog] = useState<string[]>([]);
    const [vaultDocs, setVaultDocs] = useState<any[]>([]);
    const [vendor, setVendor] = useState<VendorProfileData | null>(null);
    const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);

    // Step 1 fields
    const [businessName, setBusinessName] = useState("");
    const [description, setDescription] = useState("");
    const [city, setCity] = useState("");
    const [stateName, setStateName] = useState("");
    const [servesRemote, setServesRemote] = useState(true);
    const [teamSize, setTeamSize] = useState("1-10");
    const [yearsInBusiness, setYearsInBusiness] = useState(1);
    const [website, setWebsite] = useState("");
    const [contactEmail, setContactEmail] = useState("");
    const [contactPhone, setContactPhone] = useState("");

    // Step 2 fields
    const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
    const [services, setServices] = useState<VendorServiceItem[]>([EMPTY_SERVICE()]);

    // Step 3 fields
    const [gstNumber, setGstNumber] = useState("");
    const [panNumber, setPanNumber] = useState("");
    const [cinNumber, setCinNumber] = useState("");

    // Step 4 fields
    const [portfolio, setPortfolio] = useState<VendorPortfolioItem[]>([]);

    const hydrateVendor = (v: VendorProfileData | null) => {
        setVendor(v);
        if (!v) return;
        setBusinessName(v.business_name || "");
        setDescription(v.description || "");
        setCity(v.city || "");
        setStateName(v.state || "");
        setServesRemote(Boolean(v.serves_remote));
        setTeamSize(v.team_size || "1-10");
        setYearsInBusiness(v.years_in_business ?? 1);
        setWebsite(v.website || "");
        setContactEmail(v.contact_email || "");
        setContactPhone(v.contact_phone || "");
        setSelectedCategories(v.categories || []);
        setServices(v.services && v.services.length > 0 ? v.services : [EMPTY_SERVICE()]);
        setGstNumber(v.gst_number || "");
        setPanNumber(v.pan_number || "");
        setCinNumber(v.cin_number || "");
        setPortfolio(v.portfolio || []);
        setStep(Math.min(5, Math.max(1, v.current_step || 1)));
    };

    const fetchInitial = async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const [catRes, meRes, vaultRes] = await Promise.all([
                apiFetch("/vendors/categories"),
                apiFetch("/vendors/me"),
                apiFetch("/vault/documents").catch(() => ({ documents: [] })),
            ]);
            setCategoriesCatalog(catRes?.categories || []);
            const vdocs = Array.isArray(vaultRes) ? vaultRes : (vaultRes?.documents || []);
            setVaultDocs(vdocs.filter((d: any) => !d.is_secret_note));
            hydrateVendor(meRes?.vendor || null);
            if (meRes?.vendor?.logo_vault_doc_id && meRes?.vendor?.id) {
                apiFetchBlob(`/vendors/${meRes.vendor.id}/logo`)
                    .then((res) => setLogoPreviewUrl(res.url))
                    .catch(() => {});
            }
        } catch (err: any) {
            setLoadError(err?.message || "Unable to load vendor onboarding.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (authLoading) return;
        const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
        const authed = Boolean(user || token);
        setHasToken(authed);
        setAuthChecked(true);
        if (authed) {
            void fetchInitial();
        } else {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authLoading, user]);

    const handleVendorAccountRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!regBusinessName.trim() || !regContactName.trim() || !regEmail.trim() || !regPhone.trim() || !regPassword) {
            toast("error", "Missing Details", "Fill in all required vendor account fields.");
            return;
        }
        if (!regAgreed) {
            toast("error", "Terms Required", "Please agree to the FounderHQ Vendor Terms to continue.");
            return;
        }
        setRegLoading(true);
        try {
            const data = await apiFetch("/auth/register", {
                method: "POST",
                body: JSON.stringify({
                    name: regContactName.trim(),
                    email: regEmail.trim(),
                    phone_number: regPhone.trim(),
                    password: regPassword,
                    role: "vendor",
                }),
            });
            if (data?.otp_required) {
                setRegSessionId(data.session_id);
                setRegOtpRequired(true);
                toast("success", "Verification Code Sent", `Check ${data.email} for your 6-digit OTP.`);
            }
        } catch (err: any) {
            toast("error", "Vendor Registration Failed", err?.message || "Could not create vendor account.");
        } finally {
            setRegLoading(false);
        }
    };

    const handleVendorOtpVerify = async (e: React.FormEvent) => {
        e.preventDefault();
        setRegOtpLoading(true);
        try {
            const data = await apiFetch("/auth/verify-otp", {
                method: "POST",
                body: JSON.stringify({ session_id: regSessionId, otp: regOtp }),
            });
            login(data.access_token, {
                user_id: data.user_id,
                name: data.name,
                role: data.role,
                vetting_badge: data.vetting_badge,
            });
            await apiFetch("/vendors/me/draft", {
                method: "POST",
                body: JSON.stringify({
                    business_name: regBusinessName.trim(),
                    contact_email: regEmail.trim(),
                    contact_phone: regPhone.trim(),
                    current_step: 1,
                }),
            }).catch(() => {});
            setHasToken(true);
            setRegOtpRequired(false);
            toast("success", "Vendor Account Activated", "Complete your KYB onboarding below to get verified.");
        } catch (err: any) {
            toast("error", "Verification Failed", err?.message || "Invalid OTP code.");
        } finally {
            setRegOtpLoading(false);
        }
    };

    const saveDraft = async (nextStep?: number): Promise<boolean> => {
        setSaving(true);
        try {
            const cleanedServices = services.filter((s) => s.title.trim().length > 0);
            const cleanedPortfolio = portfolio.filter((p) => p.title.trim().length > 0);
            const res = await apiFetch("/vendors/me/draft", {
                method: "POST",
                body: JSON.stringify({
                    business_name: businessName,
                    description,
                    city,
                    state: stateName,
                    serves_remote: servesRemote,
                    team_size: teamSize,
                    years_in_business: Number(yearsInBusiness) || 0,
                    website,
                    contact_email: contactEmail,
                    contact_phone: contactPhone,
                    categories: selectedCategories,
                    services: cleanedServices,
                    gst_number: gstNumber,
                    pan_number: panNumber,
                    cin_number: cinNumber,
                    portfolio: cleanedPortfolio,
                    current_step: nextStep ?? step,
                }),
            });
            setVendor(res.vendor);
            if (nextStep) setStep(nextStep);
            toast("success", "Progress Saved", "Your vendor draft has been updated.");
            return true;
        } catch (err: any) {
            toast("error", "Save Failed", err?.message || "Could not save progress.");
            return false;
        } finally {
            setSaving(false);
        }
    };

    const handleUploadLogo = async (file: File) => {
        setUploadingLogo(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await apiFetch("/vendors/me/logo", { method: "POST", body: fd });
            setVendor(res.vendor);
            if (res.vendor?.id) {
                const blob = await apiFetchBlob(`/vendors/${res.vendor.id}/logo`);
                setLogoPreviewUrl(blob.url);
            }
            toast("success", "Logo Uploaded", "Business logo encrypted and saved.");
        } catch (err: any) {
            toast("error", "Logo Upload Failed", err?.message || "Use PNG, JPEG, or WEBP under 5 MB.");
        } finally {
            setUploadingLogo(false);
        }
    };

    const handleUploadKyb = async (slot: string, file: File) => {
        setUploadingSlot(slot);
        try {
            const fd = new FormData();
            fd.append("doc_type", slot);
            fd.append("file", file);
            const res = await apiFetch("/vendors/me/kyb-document", { method: "POST", body: fd });
            setVendor(res.vendor);
            toast("success", "Document Uploaded", "Verification document encrypted in Vault.");
        } catch (err: any) {
            toast("error", "Upload Failed", err?.message || "Only PDF, PNG, or JPEG under 10 MB allowed.");
        } finally {
            setUploadingSlot(null);
        }
    };

    const handleLinkVaultDoc = async (slot: string, vaultDocId: string) => {
        if (!vaultDocId) return;
        setUploadingSlot(slot);
        try {
            const res = await apiFetch("/vendors/me/link-vault-document", {
                method: "POST",
                body: JSON.stringify({ doc_type: slot, vault_doc_id: vaultDocId }),
            });
            setVendor(res.vendor);
            toast("success", "Vault Document Linked", "Existing Secure Vault document attached.");
        } catch (err: any) {
            toast("error", "Link Failed", err?.message || "Could not link Vault document.");
        } finally {
            setUploadingSlot(null);
        }
    };

    const handlePreviewMyKyb = async (slot: string) => {
        try {
            const { url } = await apiFetchBlob(`/vendors/me/kyb-document/${slot}`);
            window.open(url, "_blank", "noopener,noreferrer");
        } catch (err: any) {
            toast("error", "Preview Failed", err?.message || "Unable to open document.");
        }
    };

    const handleUploadPortfolioFile = async (idx: number, file: File) => {
        setUploadingPortfolioIdx(idx);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await apiFetch("/vendors/me/portfolio-file", { method: "POST", body: fd });
            setPortfolio((prev) =>
                prev.map((item, i) =>
                    i === idx
                        ? {
                              ...item,
                              attachment_vault_doc_id: res.attachment_vault_doc_id,
                              attachment_filename: res.attachment_filename,
                              attachment_mime_type: res.attachment_mime_type,
                          }
                        : item
                )
            );
            toast("success", "Portfolio File Attached", res.attachment_filename);
        } catch (err: any) {
            toast("error", "Attachment Failed", err?.message || "Could not upload portfolio attachment.");
        } finally {
            setUploadingPortfolioIdx(null);
        }
    };

    const handleFinalSubmit = async () => {
        const saved = await saveDraft(5);
        if (!saved) return;
        setSubmitting(true);
        try {
            const res = await apiFetch("/vendors/me/submit", { method: "POST" });
            setVendor(res.vendor);
            toast("success", "Application Submitted", "Your vendor profile is now Under Review.");
            router.push("/vendors/dashboard");
        } catch (err: any) {
            toast("error", "Submission Blocked", err?.message || "Complete all required fields and KYB documents.");
        } finally {
            setSubmitting(false);
        }
    };

    const toggleCategory = (cat: string) => {
        setSelectedCategories((prev) =>
            prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
        );
    };

    const missingChecklist: string[] = [];
    if (!businessName.trim()) missingChecklist.push("Business name");
    if (!description.trim()) missingChecklist.push("Business description");
    if (!city.trim() || !stateName.trim()) missingChecklist.push("City & state");
    if (!contactEmail.trim() || !contactPhone.trim()) missingChecklist.push("Contact email & phone");
    if (selectedCategories.length === 0) missingChecklist.push("At least 1 category");
    if (services.filter((s) => s.title.trim()).length === 0) missingChecklist.push("At least 1 service");
    KYB_SLOT_LABELS.forEach((slot) => {
        if (!vendor?.kyb_docs?.[slot.key]) missingChecklist.push(slot.label);
    });

    const statusMeta = vendor ? (VENDOR_STATUS_META[vendor.status] || VENDOR_STATUS_META.pending) : null;

    if (authLoading || !authChecked) {
        return (
            <div style={{ background: VT.bg, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: VT.textDim, fontFamily: VENDOR_FONT.mono, fontSize: 11 }}>
                LOADING VENDOR PORTAL...
            </div>
        );
    }

    if (!hasToken) {
        return (
            <div style={{ background: VT.bg, minHeight: "100vh", color: VT.text, padding: "36px 24px 80px", fontFamily: VENDOR_FONT.sans }}>
                <div style={{ maxWidth: 960, margin: "0 auto" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, borderBottom: `1px solid ${VT.borderMid}`, paddingBottom: 18, marginBottom: 32 }}>
                        <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: 10, textDecoration: "none", color: VT.text }}>
                            <span style={{ fontFamily: VENDOR_FONT.serif, fontSize: 18 }}>FounderHQ</span>
                            <span style={{ ...monoLabelStyle, color: VT.goldHi, border: `1px solid ${VT.goldBorder}`, borderRadius: 8, padding: "2px 8px" }}>
                                Vendor Portal
                            </span>
                        </Link>
                        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                            <Link href="/login?mode=vendor" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 14px" }}>
                                Vendor Sign In
                            </Link>
                            <Link href="/register" style={{ ...monoLabelStyle, color: VT.textSec, textDecoration: "none" }}>
                                Member Sign Up
                            </Link>
                        </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 28, alignItems: "start" }}>
                        {/* Left Editorial Info */}
                        <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 28 }}>
                            <div style={{ ...monoLabelStyle, color: VT.goldHi, display: "inline-flex", alignItems: "center", gap: 6 }}>
                                <Briefcase size={12} /> Dedicated Service Partner Onboarding
                            </div>
                            <h1 style={{ ...serifHeadingStyle, fontSize: 30, margin: "12px 0 10px" }}>
                                Register as a Verified Vendor
                            </h1>
                            <p style={{ fontSize: 13, color: VT.textSec, lineHeight: 1.65, margin: "0 0 20px" }}>
                                This registration portal is exclusively for B2B service firms (CAs, legal counsel, engineering agencies, cloud, design, HR &amp; advisory). Vendor accounts are scoped solely to vendor-related pages.
                            </p>
                            <div style={{ display: "flex", flexDirection: "column", gap: 12, borderTop: `1px solid ${VT.border}`, paddingTop: 18 }}>
                                {[
                                    "Receive structured RFQs directly from Indian startups",
                                    "Submit itemized quotes & track buyer decisions in Vendor Dashboard",
                                    "Earn the Verified on FounderHQ badge via encrypted Vault KYB",
                                    "Separate isolated portal — vendor accounts only access vendor pages",
                                ].map((item) => (
                                    <div key={item} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                                        <span style={{ width: 18, height: 18, border: `1px solid ${VT.goldBorder}`, borderRadius: 12, background: VT.goldMuted, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>
                                            <Check size={10} color={VT.goldHi} />
                                        </span>
                                        <span style={{ fontSize: 12, color: VT.textSec, lineHeight: 1.5 }}>{item}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Right Registration / OTP Form */}
                        <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 28 }}>
                            {!regOtpRequired ? (
                                <form onSubmit={handleVendorAccountRegister} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                    <div style={{ borderBottom: `1px solid ${VT.border}`, paddingBottom: 12 }}>
                                        <div style={monoLabelStyle}>Step 01 · Vendor Account</div>
                                        <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "6px 0 0" }}>
                                            Create Vendor Credentials
                                        </h2>
                                    </div>

                                    <div>
                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>
                                            <Briefcase size={10} style={{ display: "inline", marginRight: 5 }} /> Business / Firm Name *
                                        </label>
                                        <input
                                            style={inputStyle}
                                            value={regBusinessName}
                                            onChange={(e) => setRegBusinessName(e.target.value)}
                                            placeholder="e.g. Apex Advisory LLP"
                                            required
                                        />
                                    </div>

                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>
                                                <User size={10} style={{ display: "inline", marginRight: 5 }} /> Contact Name *
                                            </label>
                                            <input
                                                style={inputStyle}
                                                value={regContactName}
                                                onChange={(e) => setRegContactName(e.target.value)}
                                                placeholder="Partner / Lead Name"
                                                required
                                            />
                                        </div>
                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>
                                                <Phone size={10} style={{ display: "inline", marginRight: 5 }} /> Business Phone *
                                            </label>
                                            <input
                                                type="tel"
                                                style={inputStyle}
                                                value={regPhone}
                                                onChange={(e) => setRegPhone(e.target.value)}
                                                placeholder="+91 98..."
                                                required
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>
                                            <Mail size={10} style={{ display: "inline", marginRight: 5 }} /> Business Email *
                                        </label>
                                        <input
                                            type="email"
                                            style={inputStyle}
                                            value={regEmail}
                                            onChange={(e) => setRegEmail(e.target.value)}
                                            placeholder="partners@firm.in"
                                            required
                                        />
                                    </div>

                                    <div>
                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>
                                            <Lock size={10} style={{ display: "inline", marginRight: 5 }} /> Password *
                                        </label>
                                        <input
                                            type="password"
                                            minLength={8}
                                            style={inputStyle}
                                            value={regPassword}
                                            onChange={(e) => setRegPassword(e.target.value)}
                                            placeholder="Min. 8 characters"
                                            required
                                        />
                                    </div>

                                    <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", fontSize: 12, color: VT.textSec }}>
                                        <input
                                            type="checkbox"
                                            checked={regAgreed}
                                            onChange={(e) => setRegAgreed(e.target.checked)}
                                            style={{ marginTop: 2 }}
                                        />
                                        <span>
                                            I agree to the FounderHQ Vendor Partner Terms and KYB verification policy.
                                        </span>
                                    </label>

                                    <button type="submit" disabled={regLoading} style={{ ...primaryBtnStyle, width: "100%", opacity: regLoading ? 0.65 : 1 }}>
                                        {regLoading ? "Creating Vendor Account..." : <>Continue to KYB Onboarding <ArrowRight size={13} /></>}
                                    </button>

                                    <div style={{ borderTop: `1px solid ${VT.border}`, paddingTop: 14, textAlign: "center", fontFamily: VENDOR_FONT.mono, fontSize: 11, color: VT.textDim }}>
                                        ALREADY REGISTERED AS VENDOR?{" "}
                                        <Link href="/login?mode=vendor" style={{ color: VT.goldHi, textDecoration: "none" }}>
                                            VENDOR LOGIN
                                        </Link>
                                    </div>
                                </form>
                            ) : (
                                <form onSubmit={handleVendorOtpVerify} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                                    <div style={{ textAlign: "center" }}>
                                        <div style={{ width: 44, height: 44, margin: "0 auto 12px", border: `1px solid ${VT.goldHi}`, borderRadius: 12, background: VT.goldMuted, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                            <Shield size={18} color={VT.goldHi} />
                                        </div>
                                        <div style={monoLabelStyle}>Email Verification</div>
                                        <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "6px 0" }}>Enter 6-Digit OTP</h2>
                                        <p style={{ fontSize: 12, color: VT.textSec, margin: 0 }}>
                                            Sent to <strong style={{ color: VT.text }}>{regEmail}</strong>
                                        </p>
                                    </div>

                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={regOtp}
                                        onChange={(e) => setRegOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                        placeholder="000000"
                                        maxLength={6}
                                        required
                                        style={{ ...inputStyle, textAlign: "center", fontSize: 24, letterSpacing: "0.45em", fontFamily: VENDOR_FONT.mono }}
                                    />

                                    <button type="submit" disabled={regOtpLoading || regOtp.length < 6} style={{ ...primaryBtnStyle, width: "100%" }}>
                                        {regOtpLoading ? "Verifying..." : "Verify & Start KYB Onboarding"}
                                    </button>

                                    <button type="button" onClick={() => setRegOtpRequired(false)} style={{ ...secondaryBtnStyle, width: "100%" }}>
                                        ← Back to Vendor Registration
                                    </button>
                                </form>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <DashboardLayout>
            <div style={{ background: VT.bg, minHeight: "100%", color: VT.text, padding: "28px 24px 96px" }}>
                <div style={{ maxWidth: 1020, margin: "0 auto" }}>
                    {/* Top Nav */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, borderBottom: `1px solid ${VT.borderMid}`, paddingBottom: 18, marginBottom: 24 }}>
                        <Link href="/vendors" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                            <ArrowLeft size={12} /> Marketplace
                        </Link>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            {statusMeta && (
                                <span style={{
                                    ...monoLabelStyle,
                                    padding: "5px 10px",
                                    border: `1px solid ${statusMeta.border}`, borderRadius: 8,
                                    color: statusMeta.text,
                                    background: statusMeta.bg,
                                }}>
                                    {statusMeta.label}
                                </span>
                            )}
                            {vendor && (
                                <Link href="/vendors/dashboard" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                                    Dashboard
                                </Link>
                            )}
                        </div>
                    </div>

                    {/* Title */}
                    <div style={{ marginBottom: 24 }}>
                        <div style={monoLabelStyle}>Vendor Onboarding · KYB Verified Directory</div>
                        <h1 style={{ ...serifHeadingStyle, fontSize: 30, margin: "8px 0 8px" }}>
                            Service Provider Registration
                        </h1>
                        <p style={{ fontSize: 13, color: VT.textSec, margin: 0 }}>
                            Progress saves automatically between steps. Verification documents are encrypted in Secure Vault and visible only to FounderHQ Admins.
                        </p>
                    </div>

                    {/* Rejection Reason Banner */}
                    {vendor?.status === "rejected" && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.goldBorderHi}`, borderRadius: 12, padding: 18, marginBottom: 24 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, ...monoLabelStyle, color: VT.goldHi }}>
                                <AlertTriangle size={13} /> Verification Returned — Revision Required
                            </div>
                            <p style={{ margin: "8px 0 0", fontSize: 13, color: VT.text, lineHeight: 1.6 }}>
                                {vendor.rejection_reason || "Please review your submitted details and verification documents, then resubmit."}
                            </p>
                        </div>
                    )}

                    {/* Loading / Error */}
                    {loading && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 14, padding: 32, ...monoLabelStyle }}>
                            Loading your saved draft...
                        </div>
                    )}
                    {!loading && loadError && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.goldBorder}`, borderRadius: 14, padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                            <span style={{ fontSize: 13, color: VT.textSec }}>{loadError}</span>
                            <button onClick={fetchInitial} style={secondaryBtnStyle}>Retry</button>
                        </div>
                    )}

                    {!loading && !loadError && (
                        <>
                            {/* Stepper */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", border: `1px solid ${VT.borderMid}`, borderRadius: 12, marginBottom: 24, background: VT.surface }}>
                                {STEPS.map((s, idx) => {
                                    const active = step === s.num;
                                    const passed = step > s.num;
                                    return (
                                        <button
                                            key={s.num}
                                            type="button"
                                            onClick={() => setStep(s.num)}
                                            style={{
                                                textAlign: "left",
                                                padding: "12px 14px",
                                                background: active ? VT.goldMuted : "transparent",
                                                border: "none",
                                                borderRight: idx < STEPS.length - 1 ? `1px solid ${VT.border}` : "none",
                                                borderBottom: active ? `2px solid ${VT.goldHi}` : "2px solid transparent",
                                                cursor: "pointer",
                                            }}
                                        >
                                            <div style={{ ...monoLabelStyle, fontSize: 9, color: active || passed ? VT.goldHi : VT.textDim }}>
                                                Step 0{s.num} {passed ? "· Saved" : ""}
                                            </div>
                                            <div style={{ fontFamily: VENDOR_FONT.serif, fontSize: 13, color: active ? VT.text : VT.textSec, marginTop: 4 }}>
                                                {s.label}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Step Panel */}
                            <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 28 }}>
                                {step === 1 && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                                        <div style={{ borderBottom: `1px solid ${VT.border}`, paddingBottom: 12 }}>
                                            <div style={monoLabelStyle}>Step 01</div>
                                            <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "6px 0 0" }}>Business Basics</h2>
                                        </div>

                                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>Business Name *</label>
                                                <input style={inputStyle} value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. LexCounsel LLP" />
                                            </div>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>Website</label>
                                                <input style={inputStyle} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://..." />
                                            </div>
                                        </div>

                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>Description *</label>
                                            <textarea rows={3} style={{ ...inputStyle, resize: "vertical" }} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe your firm, domain expertise, and startup clients served..." />
                                        </div>

                                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16 }}>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>City *</label>
                                                <input style={inputStyle} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Bengaluru" />
                                            </div>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>State *</label>
                                                <input style={inputStyle} value={stateName} onChange={(e) => setStateName(e.target.value)} placeholder="Karnataka" />
                                            </div>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>Team Size</label>
                                                <select style={inputStyle} value={teamSize} onChange={(e) => setTeamSize(e.target.value)}>
                                                    <option value="Solo">Solo Practitioner</option>
                                                    <option value="1-10">1 - 10</option>
                                                    <option value="11-50">11 - 50</option>
                                                    <option value="51-200">51 - 200</option>
                                                    <option value="200+">200+</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>Years in Business</label>
                                                <input type="number" min={0} max={150} style={inputStyle} value={yearsInBusiness} onChange={(e) => setYearsInBusiness(Number(e.target.value))} />
                                            </div>
                                        </div>

                                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>Business Contact Email *</label>
                                                <input type="email" style={inputStyle} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="partners@firm.in" />
                                            </div>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>Business Phone *</label>
                                                <input style={inputStyle} value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="+91 98..." />
                                            </div>
                                        </div>

                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16, borderTop: `1px solid ${VT.border}`, paddingTop: 16 }}>
                                            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontSize: 13, color: VT.text }}>
                                                <input type="checkbox" checked={servesRemote} onChange={(e) => setServesRemote(e.target.checked)} />
                                                Serves clients remotely across India / globally
                                            </label>

                                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                                {logoPreviewUrl && (
                                                    <img src={logoPreviewUrl} alt="Business logo" style={{ width: 40, height: 40, objectFit: "cover", border: `1px solid ${VT.borderMid}`, borderRadius: 12 }} />
                                                )}
                                                <label style={{ ...secondaryBtnStyle, cursor: "pointer" }}>
                                                    <FileUp size={13} />
                                                    {uploadingLogo ? "Uploading..." : (vendor?.logo_vault_doc_id ? "Replace Logo" : "Upload Logo")}
                                                    <input
                                                        type="file"
                                                        accept="image/png,image/jpeg,image/webp"
                                                        style={{ display: "none" }}
                                                        onChange={(e) => {
                                                            const f = e.target.files?.[0];
                                                            if (f) void handleUploadLogo(f);
                                                        }}
                                                    />
                                                </label>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {step === 2 && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                                        <div style={{ borderBottom: `1px solid ${VT.border}`, paddingBottom: 12 }}>
                                            <div style={monoLabelStyle}>Step 02</div>
                                            <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "6px 0 0" }}>Categories &amp; Services</h2>
                                        </div>

                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 10 }}>Select Service Categories *</label>
                                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                                {categoriesCatalog.map((cat) => {
                                                    const selected = selectedCategories.includes(cat);
                                                    return (
                                                        <button
                                                            key={cat}
                                                            type="button"
                                                            onClick={() => toggleCategory(cat)}
                                                            style={{
                                                                padding: "8px 12px",
                                                                border: `1px solid ${selected ? VT.goldHi : VT.borderMid}`, borderRadius: 12,
                                                                background: selected ? VT.goldMuted : VT.bg,
                                                                color: selected ? VT.goldHi : VT.textSec,
                                                                fontFamily: VENDOR_FONT.mono,
                                                                fontSize: 10,
                                                                letterSpacing: "0.08em",
                                                                textTransform: "uppercase",
                                                                cursor: "pointer",
                                                            }}
                                                        >
                                                            {selected ? "✓ " : ""}{cat}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                <span style={monoLabelStyle}>Service Offerings *</span>
                                                <button type="button" onClick={() => setServices((p) => [...p, EMPTY_SERVICE()])} style={secondaryBtnStyle}>
                                                    <Plus size={12} /> Add Service
                                                </button>
                                            </div>

                                            {services.map((svc, idx) => (
                                                <div key={svc.id} style={{ background: VT.bg, border: `1px solid ${VT.borderMid}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                        <span style={{ ...monoLabelStyle, color: VT.gold }}>Service 0{idx + 1}</span>
                                                        {services.length > 1 && (
                                                            <button type="button" onClick={() => setServices((p) => p.filter((_, i) => i !== idx))} style={{ background: "none", border: "none", color: VT.textDim, cursor: "pointer" }}>
                                                                <Trash2 size={14} />
                                                            </button>
                                                        )}
                                                    </div>
                                                    <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
                                                        <div>
                                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Title *</label>
                                                            <input style={inputStyle} value={svc.title} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} placeholder="e.g. Private Limited Incorporation + GST" />
                                                        </div>
                                                        <div>
                                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Billing Unit</label>
                                                            <input style={inputStyle} value={svc.unit} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, unit: e.target.value } : x))} placeholder="project / month" />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Scope Description</label>
                                                        <textarea rows={2} style={inputStyle} value={svc.description} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, description: e.target.value } : x))} placeholder="Deliverables included..." />
                                                    </div>
                                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12 }}>
                                                        <div>
                                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Min Price (INR)</label>
                                                            <input type="number" min={0} style={inputStyle} value={svc.price_min} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, price_min: Number(e.target.value) } : x))} />
                                                        </div>
                                                        <div>
                                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Max Price (INR)</label>
                                                            <input type="number" min={0} style={inputStyle} value={svc.price_max} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, price_max: Number(e.target.value) } : x))} />
                                                        </div>
                                                        <div>
                                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Min Days</label>
                                                            <input type="number" min={1} style={inputStyle} value={svc.delivery_days_min} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, delivery_days_min: Number(e.target.value) } : x))} />
                                                        </div>
                                                        <div>
                                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Max Days</label>
                                                            <input type="number" min={1} style={inputStyle} value={svc.delivery_days_max} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, delivery_days_max: Number(e.target.value) } : x))} />
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {step === 3 && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                                        <div style={{ borderBottom: `1px solid ${VT.border}`, paddingBottom: 12 }}>
                                            <div style={monoLabelStyle}>Step 03 · Encrypted Vault KYB</div>
                                            <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "6px 0 0" }}>Verification Documents</h2>
                                        </div>

                                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>GST Number</label>
                                                <input style={inputStyle} value={gstNumber} onChange={(e) => setGstNumber(e.target.value)} placeholder="29ABCDE1234F1Z5" />
                                            </div>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>PAN Number</label>
                                                <input style={inputStyle} value={panNumber} onChange={(e) => setPanNumber(e.target.value)} placeholder="ABCDE1234F" />
                                            </div>
                                            <div>
                                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>CIN / Registration No.</label>
                                                <input style={inputStyle} value={cinNumber} onChange={(e) => setCinNumber(e.target.value)} placeholder="Optional" />
                                            </div>
                                        </div>

                                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
                                            {KYB_SLOT_LABELS.map((slot) => {
                                                const uploaded = vendor?.kyb_docs?.[slot.key];
                                                const busy = uploadingSlot === slot.key;
                                                return (
                                                    <div key={slot.key} style={{ background: VT.bg, border: `1px solid ${uploaded ? VT.goldBorder : VT.borderMid}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                                                            <div>
                                                                <div style={{ fontFamily: VENDOR_FONT.serif, fontSize: 15, color: VT.text }}>{slot.label}</div>
                                                                <div style={{ ...monoLabelStyle, fontSize: 9, marginTop: 4 }}>{slot.hint}</div>
                                                            </div>
                                                            <span style={{
                                                                ...monoLabelStyle,
                                                                fontSize: 9,
                                                                padding: "3px 7px",
                                                                border: `1px solid ${uploaded ? VT.goldHi : VT.border}`, borderRadius: 8,
                                                                color: uploaded ? VT.goldHi : VT.textDim,
                                                            }}>
                                                                {uploaded ? "Uploaded" : "Required"}
                                                            </span>
                                                        </div>

                                                        {uploaded && (
                                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 12, padding: "8px 10px" }}>
                                                                <span style={{ fontSize: 12, color: VT.textSec, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                                    {uploaded.original_filename}
                                                                </span>
                                                                <button type="button" onClick={() => void handlePreviewMyKyb(slot.key)} style={{ background: "none", border: "none", color: VT.goldHi, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, ...monoLabelStyle, fontSize: 9 }}>
                                                                    <Eye size={12} /> View
                                                                </button>
                                                            </div>
                                                        )}

                                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                                            <label style={{ ...secondaryBtnStyle, padding: "7px 11px", fontSize: 10 }}>
                                                                <FileUp size={12} /> {busy ? "Uploading..." : (uploaded ? "Replace File" : "Upload File")}
                                                                <input
                                                                    type="file"
                                                                    accept="application/pdf,image/png,image/jpeg"
                                                                    style={{ display: "none" }}
                                                                    onChange={(e) => {
                                                                        const f = e.target.files?.[0];
                                                                        if (f) void handleUploadKyb(slot.key, f);
                                                                    }}
                                                                />
                                                            </label>
                                                            {vaultDocs.length > 0 && (
                                                                <select
                                                                    disabled={busy}
                                                                    defaultValue=""
                                                                    onChange={(e) => {
                                                                        if (e.target.value) void handleLinkVaultDoc(slot.key, e.target.value);
                                                                        e.target.value = "";
                                                                    }}
                                                                    style={{ ...inputStyle, width: "auto", flex: 1, padding: "7px 10px", fontSize: 11 }}
                                                                >
                                                                    <option value="">Link from Secure Vault...</option>
                                                                    {vaultDocs.map((vd: any) => (
                                                                        <option key={vd.id} value={vd.id}>{vd.title || vd.filename}</option>
                                                                    ))}
                                                                </select>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {step === 4 && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", borderBottom: `1px solid ${VT.border}`, paddingBottom: 12, flexWrap: "wrap", gap: 12 }}>
                                            <div>
                                                <div style={monoLabelStyle}>Step 04 · Optional Showcase</div>
                                                <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "6px 0 0" }}>Portfolio &amp; Past Work</h2>
                                            </div>
                                            <button type="button" onClick={() => setPortfolio((p) => [...p, EMPTY_PORTFOLIO()])} style={secondaryBtnStyle}>
                                                <Plus size={12} /> Add Work Sample
                                            </button>
                                        </div>

                                        {portfolio.length === 0 ? (
                                            <div style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 14, padding: 28, textAlign: "center" }}>
                                                <div style={monoLabelStyle}>No portfolio items added yet</div>
                                                <p style={{ fontSize: 13, color: VT.textSec, margin: "8px 0 16px" }}>
                                                    Adding case studies, client names, or deliverables improves buyer conversion once verified.
                                                </p>
                                                <button type="button" onClick={() => setPortfolio([EMPTY_PORTFOLIO()])} style={secondaryBtnStyle}>
                                                    <Plus size={12} /> Add First Item
                                                </button>
                                            </div>
                                        ) : (
                                            portfolio.map((item, idx) => (
                                                <div key={item.id} style={{ background: VT.bg, border: `1px solid ${VT.borderMid}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                        <span style={{ ...monoLabelStyle, color: VT.gold }}>Case Study 0{idx + 1}</span>
                                                        <button type="button" onClick={() => setPortfolio((p) => p.filter((_, i) => i !== idx))} style={{ background: "none", border: "none", color: VT.textDim, cursor: "pointer" }}>
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                                                        <div>
                                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Project Title *</label>
                                                            <input style={inputStyle} value={item.title} onChange={(e) => setPortfolio((p) => p.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} placeholder="Series A Legal Due Diligence" />
                                                        </div>
                                                        <div>
                                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Client Name</label>
                                                            <input style={inputStyle} value={item.client_name} onChange={(e) => setPortfolio((p) => p.map((x, i) => i === idx ? { ...x, client_name: e.target.value } : x))} placeholder="Acme Robotics Pvt Ltd" />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Outcome / Description</label>
                                                        <textarea rows={2} style={inputStyle} value={item.description} onChange={(e) => setPortfolio((p) => p.map((x, i) => i === idx ? { ...x, description: e.target.value } : x))} placeholder="What you delivered and measurable impact..." />
                                                    </div>
                                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, alignItems: "end" }}>
                                                        <div>
                                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>External Link (Optional)</label>
                                                            <input style={inputStyle} value={item.external_url || ""} onChange={(e) => setPortfolio((p) => p.map((x, i) => i === idx ? { ...x, external_url: e.target.value } : x))} placeholder="https://..." />
                                                        </div>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                                            <label style={{ ...secondaryBtnStyle, padding: "9px 12px" }}>
                                                                <Link2 size={12} />
                                                                {uploadingPortfolioIdx === idx ? "Uploading..." : (item.attachment_filename ? `Attached: ${item.attachment_filename}` : "Attach PDF / Image")}
                                                                <input
                                                                    type="file"
                                                                    accept="application/pdf,image/png,image/jpeg,image/webp"
                                                                    style={{ display: "none" }}
                                                                    onChange={(e) => {
                                                                        const f = e.target.files?.[0];
                                                                        if (f) void handleUploadPortfolioFile(idx, f);
                                                                    }}
                                                                />
                                                            </label>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                )}

                                {step === 5 && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                                        <div style={{ borderBottom: `1px solid ${VT.border}`, paddingBottom: 12 }}>
                                            <div style={monoLabelStyle}>Step 05 · Final Check</div>
                                            <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "6px 0 0" }}>Review &amp; Submit for Verification</h2>
                                        </div>

                                        {missingChecklist.length > 0 ? (
                                            <div style={{ background: VT.bg, border: `1px solid ${VT.goldBorder}`, borderRadius: 12, padding: 18 }}>
                                                <div style={{ ...monoLabelStyle, color: VT.goldHi, marginBottom: 8 }}>Required Before Submitting</div>
                                                <ul style={{ margin: 0, paddingLeft: 18, color: VT.textSec, fontSize: 13, lineHeight: 1.7 }}>
                                                    {missingChecklist.map((m) => <li key={m}>{m}</li>)}
                                                </ul>
                                            </div>
                                        ) : (
                                            <div style={{ background: VT.goldMuted, border: `1px solid ${VT.goldBorderHi}`, borderRadius: 12, padding: 16, display: "flex", alignItems: "center", gap: 10 }}>
                                                <ShieldCheck size={16} color={VT.goldHi} />
                                                <span style={{ fontSize: 13, color: VT.text }}>
                                                    All required business details, services, and KYB verification documents are ready for admin review.
                                                </span>
                                            </div>
                                        )}

                                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
                                            <div style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 16 }}>
                                                <div style={monoLabelStyle}>Business</div>
                                                <div style={{ fontFamily: VENDOR_FONT.serif, fontSize: 16, marginTop: 6 }}>{businessName || "—"}</div>
                                                <div style={{ fontSize: 12, color: VT.textSec, marginTop: 4 }}>
                                                    {city || "—"}, {stateName || "—"} · {servesRemote ? "Remote Enabled" : "On-site"}
                                                </div>
                                            </div>
                                            <div style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 16 }}>
                                                <div style={monoLabelStyle}>Categories &amp; Services</div>
                                                <div style={{ fontFamily: VENDOR_FONT.serif, fontSize: 16, marginTop: 6 }}>
                                                    {selectedCategories.length} categories · {services.filter((s) => s.title.trim()).length} services
                                                </div>
                                                <div style={{ fontSize: 12, color: VT.textSec, marginTop: 4 }}>
                                                    {selectedCategories.join(", ") || "None selected"}
                                                </div>
                                            </div>
                                            <div style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 16 }}>
                                                <div style={monoLabelStyle}>KYB Verification</div>
                                                <div style={{ fontFamily: VENDOR_FONT.serif, fontSize: 16, marginTop: 6 }}>
                                                    {Object.keys(vendor?.kyb_docs || {}).length} / 4 Documents
                                                </div>
                                                <div style={{ fontSize: 12, color: VT.textSec, marginTop: 4 }}>
                                                    {portfolio.filter((p) => p.title.trim()).length} portfolio items attached
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Footer Controls */}
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, borderTop: `1px solid ${VT.border}`, marginTop: 28, paddingTop: 20 }}>
                                    <div style={{ display: "flex", gap: 10 }}>
                                        {step > 1 && (
                                            <button type="button" disabled={saving} onClick={() => void saveDraft(step - 1)} style={secondaryBtnStyle}>
                                                <ArrowLeft size={13} /> Back
                                            </button>
                                        )}
                                        <button type="button" disabled={saving} onClick={() => void saveDraft()} style={secondaryBtnStyle}>
                                            {saving ? "Saving..." : "Save Draft"}
                                        </button>
                                    </div>

                                    {step < 5 ? (
                                        <button type="button" disabled={saving} onClick={() => void saveDraft(step + 1)} style={primaryBtnStyle}>
                                            Save &amp; Continue <ArrowRight size={13} />
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={submitting || saving || missingChecklist.length > 0 || vendor?.status === "verified" || vendor?.status === "under_review"}
                                            onClick={() => void handleFinalSubmit()}
                                            style={{
                                                ...primaryBtnStyle,
                                                opacity: submitting || missingChecklist.length > 0 || vendor?.status === "verified" || vendor?.status === "under_review" ? 0.45 : 1,
                                            }}
                                        >
                                            <Check size={13} />
                                            {vendor?.status === "under_review"
                                                ? "Under Review"
                                                : vendor?.status === "verified"
                                                ? "Verified on FounderHQ"
                                                : submitting
                                                ? "Submitting..."
                                                : vendor?.status === "rejected"
                                                ? "Resubmit for Review"
                                                : "Submit for Review"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import VaultDocumentPicker, { VaultDocSummary } from "@/components/vault/VaultDocumentPicker";
import { ToastProvider, toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { APP_THEME } from "@/lib/theme";
import {
    AlertCircle,
    ArrowUpRight,
    Building2,
    CheckCircle2,
    Clock,
    Coins,
    Edit3,
    FileCheck2,
    Globe,
    Landmark,
    Loader2,
    Mail,
    MapPin,
    Phone,
    Plus,
    Save,
    ShieldCheck,
    Star,
    Trophy,
    UserCheck,
} from "lucide-react";

const T = {
    gold:         APP_THEME.accent,
    goldDim:      APP_THEME.textMuted,
    goldMuted:    APP_THEME.accentSoft,
    goldBorder:   APP_THEME.accentBorder,
    up:           APP_THEME.up,
    upBg:         APP_THEME.upBg,
    upBorder:     APP_THEME.upBorder,
    warn:         APP_THEME.warn,
    warnBg:       APP_THEME.warnBg,
    warnBorder:   APP_THEME.warnBorder,
    down:         APP_THEME.down,
    downBg:       APP_THEME.downBg,
    downBorder:   APP_THEME.downBorder,
    text:         APP_THEME.text,
    textMuted:    APP_THEME.textMuted,
    textDim:      APP_THEME.textDim,
    border:       APP_THEME.border,
    borderStrong: APP_THEME.borderStrong,
    surface:      APP_THEME.surface,
    card:         APP_THEME.card,
    mono:         APP_THEME.mono,
    sans:         APP_THEME.sans,
};

interface CompanyDocMeta {
    doc_type: string;
    vault_doc_id?: string | null;
    original_filename?: string | null;
    mime_type?: string | null;
    size_bytes?: number | null;
    sha256_hash?: string | null;
    uploaded_at?: string | null;
}

export interface CompanyRecord {
    id: string;
    owner_user_id: string;
    is_default: boolean;
    company_name: string;
    legal_entity_name: string;
    entity_type: string;
    cin_or_ein: string;
    company_pan?: string | null;
    gst_number?: string | null;
    incorporation_date?: string | null;
    dpiit_recognized: boolean;
    dpiit_number?: string | null;
    sector: string;
    stage: string;
    country: string;
    state?: string | null;
    registered_address?: string | null;
    website_url?: string | null;
    linkedin_url?: string | null;
    product_demo_url?: string | null;
    profile_summary?: string | null;
    primary_contact_name: string;
    primary_contact_email: string;
    primary_contact_phone: string;
    primary_contact_role: string;
    primary_contact_linkedin?: string | null;
    compliance_docs: Record<string, CompanyDocMeta>;
    kyb_status: string;
    kyc_status: string;
    verification_notes?: string | null;
}

interface CompanyFormState {
    company_name: string;
    legal_entity_name: string;
    entity_type: string;
    cin_or_ein: string;
    company_pan: string;
    gst_number: string;
    incorporation_date: string;
    dpiit_recognized: boolean;
    dpiit_number: string;
    sector: string;
    stage: string;
    country: string;
    state: string;
    registered_address: string;
    website_url: string;
    linkedin_url: string;
    product_demo_url: string;
    profile_summary: string;
    primary_contact_name: string;
    primary_contact_email: string;
    primary_contact_phone: string;
    primary_contact_role: string;
    primary_contact_linkedin: string;
    set_as_default: boolean;
}

const ENTITY_TYPES = [
    "Private Limited",
    "LLP",
    "OPC",
    "Partnership",
    "Proprietorship",
    "Delaware C-Corp",
    "LLC",
];

const SECTORS = [
    "Technology",
    "Fintech",
    "SaaS",
    "AI / ML",
    "Healthtech",
    "Climate & Energy",
    "Edtech",
    "Commerce",
    "DeepTech",
];

const STAGES = ["Pre-Seed", "Seed", "Pre-Series A", "Series A", "Growth"];

const DOC_SLOTS: Array<{ key: string; label: string; category: string; hint: string; required?: boolean }> = [
    { key: "cert_incorporation", label: "Certificate of Incorporation / MCA", category: "legal", hint: "Mandatory statutory proof of startup formation", required: true },
    { key: "company_pan", label: "Company PAN / Corporate Tax ID", category: "tax", hint: "Official corporate tax registration document", required: true },
    { key: "founder_pan", label: "Primary Signatory PAN / Gov ID", category: "legal", hint: "Authorized founder government tax ID", required: true },
    { key: "company_address_proof", label: "Registered Office Proof", category: "legal", hint: "Utility bill, lease agreement, or NOC" },
    { key: "gst_certificate", label: "GST Registration Certificate", category: "tax", hint: "Optional if below threshold or overseas entity" },
    { key: "founder_aadhaar", label: "Signatory National ID / Passport", category: "legal", hint: "Aadhaar, passport, or government ID" },
    { key: "founder_selfie", label: "Signatory Verification Selfie", category: "legal", hint: "Live photo holding ID for KYC check" },
    { key: "board_resolution", label: "Board Resolution / Authority Letter", category: "legal", hint: "Resolution authorizing listings & capital rounds" },
];

type SectionTab = "overview" | "details" | "vault";

function emptyForm(user?: { name?: string; email?: string; phone?: string; phone_number?: string } | null): CompanyFormState {
    return {
        company_name: "",
        legal_entity_name: "",
        entity_type: "Private Limited",
        cin_or_ein: "",
        company_pan: "",
        gst_number: "",
        incorporation_date: "",
        dpiit_recognized: false,
        dpiit_number: "",
        sector: "Technology",
        stage: "Seed",
        country: "India",
        state: "",
        registered_address: "",
        website_url: "",
        linkedin_url: "",
        product_demo_url: "",
        profile_summary: "",
        primary_contact_name: user?.name || "",
        primary_contact_email: user?.email || "",
        primary_contact_phone: user?.phone_number || user?.phone || "",
        primary_contact_role: "Founder & CEO",
        primary_contact_linkedin: "",
        set_as_default: true,
    };
}

function toFormState(c: CompanyRecord): CompanyFormState {
    return {
        company_name: c.company_name || "",
        legal_entity_name: c.legal_entity_name || "",
        entity_type: c.entity_type || "Private Limited",
        cin_or_ein: c.cin_or_ein || "",
        company_pan: c.company_pan || "",
        gst_number: c.gst_number || "",
        incorporation_date: c.incorporation_date || "",
        dpiit_recognized: Boolean(c.dpiit_recognized),
        dpiit_number: c.dpiit_number || "",
        sector: c.sector || "Technology",
        stage: c.stage || "Seed",
        country: c.country || "India",
        state: c.state || "",
        registered_address: c.registered_address || "",
        website_url: c.website_url || "",
        linkedin_url: c.linkedin_url || "",
        product_demo_url: c.product_demo_url || "",
        profile_summary: c.profile_summary || "",
        primary_contact_name: c.primary_contact_name || "",
        primary_contact_email: c.primary_contact_email || "",
        primary_contact_phone: c.primary_contact_phone || "",
        primary_contact_role: c.primary_contact_role || "Founder & CEO",
        primary_contact_linkedin: c.primary_contact_linkedin || "",
        set_as_default: c.is_default,
    };
}

function StatusPill({ label, value }: { label: string; value: string }) {
    const v = (value || "unverified").toLowerCase();
    const palette =
        v === "verified"
            ? { color: T.up, bg: T.upBg, border: T.upBorder, borderRadius: 12, Icon: CheckCircle2 }
            : v === "pending"
            ? { color: T.warn, bg: T.warnBg, border: T.warnBorder, borderRadius: 12, Icon: Clock }
            : v === "rejected"
            ? { color: T.down, bg: T.downBg, border: T.downBorder, borderRadius: 12, Icon: AlertCircle }
            : { color: T.textDim, bg: T.surface, border: T.border, borderRadius: 12, Icon: AlertCircle };

    const { color, bg, border, Icon } = palette;
    return (
        <span
            style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "4px 10px",
                backgroundColor: bg,
                border: `1px solid ${border}`, borderRadius: 8,
                fontFamily: T.mono,
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color,
            }}
        >
            <Icon size={11} />
            {label}: {v}
        </span>
    );
}

function DossierField({ label, value, mono = false }: { label: string; value?: string | null; mono?: boolean }) {
    return (
        <div
            style={{
                padding: "12px 14px",
                backgroundColor: T.surface,
                border: `1px solid ${T.border}`, borderRadius: 12,
            }}
        >
            <div
                style={{
                    fontFamily: T.mono,
                    fontSize: 9,
                    fontWeight: 600,
                    letterSpacing: "0.12em",
                    textTransform: "uppercase",
                    color: T.textDim,
                    marginBottom: 4,
                }}
            >
                {label}
            </div>
            <div
                style={{
                    fontFamily: mono ? T.mono : T.sans,
                    fontSize: mono ? 12 : 13,
                    fontWeight: 500,
                    color: value ? T.text : T.textDim,
                    wordBreak: "break-word",
                }}
            >
                {value || "—"}
            </div>
        </div>
    );
}

export default function MyCompanyPage() {
    const { user } = useAuth();
    const [companies, setCompanies] = useState<CompanyRecord[]>([]);
    const [selectedId, setSelectedId] = useState<string | "new">("new");
    const [activeTab, setActiveTab] = useState<SectionTab>("overview");
    const [form, setForm] = useState<CompanyFormState>(() => emptyForm(user));
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [linkingSlot, setLinkingSlot] = useState<string | null>(null);

    const activeCompany = useMemo(
        () => (selectedId !== "new" ? companies.find((c) => c.id === selectedId) || null : null),
        [companies, selectedId]
    );

    const linkedDocCount = useMemo(() => {
        if (!activeCompany?.compliance_docs) return 0;
        return DOC_SLOTS.filter((slot) => Boolean(activeCompany.compliance_docs?.[slot.key]?.vault_doc_id)).length;
    }, [activeCompany]);

    const requiredLinkedCount = useMemo(() => {
        if (!activeCompany?.compliance_docs) return 0;
        return DOC_SLOTS.filter((slot) => slot.required && Boolean(activeCompany.compliance_docs?.[slot.key]?.vault_doc_id)).length;
    }, [activeCompany]);

    const loadCompanies = useCallback(async (preferredId?: string) => {
        setLoading(true);
        try {
            const res = await apiFetch("/companies/me", { bypassCache: true });
            const list: CompanyRecord[] = Array.isArray(res?.companies) ? res.companies : [];
            setCompanies(list);
            if (list.length > 0) {
                const target =
                    (preferredId && list.find((c) => c.id === preferredId)) ||
                    res?.active_company ||
                    list[0];
                setSelectedId(target.id);
                setForm(toFormState(target));
            } else {
                setSelectedId("new");
                setForm(emptyForm(user));
                setActiveTab("details");
            }
        } catch (err: any) {
            toast("error", "Sync Failed", err?.message || "Failed to load registered companies.");
        } finally {
            setLoading(false);
        }
    }, [user]);

    useEffect(() => {
        loadCompanies();
    }, [loadCompanies]);

    const handleSelectCompany = (id: string | "new") => {
        setSelectedId(id);
        if (id === "new") {
            setForm(emptyForm(user));
            setActiveTab("details");
        } else {
            const match = companies.find((c) => c.id === id);
            if (match) setForm(toFormState(match));
        }
    };

    const handleSubmitCompany = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const payload = {
                ...form,
                cin_or_ein: form.cin_or_ein.trim().toUpperCase(),
                company_pan: form.company_pan.trim().toUpperCase() || null,
                gst_number: form.gst_number.trim().toUpperCase() || null,
                incorporation_date: form.incorporation_date || null,
                dpiit_number: form.dpiit_recognized ? form.dpiit_number.trim() || null : null,
                state: form.state.trim() || null,
                registered_address: form.registered_address.trim() || null,
                website_url: form.website_url.trim() || null,
                linkedin_url: form.linkedin_url.trim() || null,
                product_demo_url: form.product_demo_url.trim() || null,
                profile_summary: form.profile_summary.trim() || null,
                primary_contact_linkedin: form.primary_contact_linkedin.trim() || null,
            };

            let saved: CompanyRecord;
            if (activeCompany) {
                saved = await apiFetch(`/companies/${activeCompany.id}`, {
                    method: "PUT",
                    body: JSON.stringify(payload),
                });
                toast("success", "Company Updated", `${saved.company_name} saved cleanly.`);
            } else {
                saved = await apiFetch("/companies", {
                    method: "POST",
                    body: JSON.stringify(payload),
                });
                toast("success", "Company Registered", `${saved.company_name} created. Next step: link statutory docs in Compliance Vault.`);
                setActiveTab("vault");
            }
            await loadCompanies(saved.id);
        } catch (err: any) {
            toast("error", "Save Failed", err?.message || "Failed to save Company details.");
        } finally {
            setSaving(false);
        }
    };

    const handleSetDefault = async (companyId: string) => {
        try {
            await apiFetch(`/companies/${companyId}/set-default`, { method: "POST" });
            toast("success", "Active Company Updated", "Primary entity updated across FounderHQ.");
            await loadCompanies(companyId);
        } catch (err: any) {
            toast("error", "Update Failed", err?.message || "Failed to set active company.");
        }
    };

    const handleLinkVaultDoc = async (docType: string, vdoc: VaultDocSummary) => {
        if (!activeCompany) {
            toast("error", "Register Entity First", "Save your company profile before linking Secure Vault files.");
            return;
        }
        setLinkingSlot(docType);
        try {
            const updated: CompanyRecord = await apiFetch(
                `/companies/${activeCompany.id}/link-vault-document`,
                {
                    method: "POST",
                    body: JSON.stringify({ doc_type: docType, vault_doc_id: vdoc.id }),
                }
            );
            setCompanies((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
            toast("success", "Document Linked", `${vdoc.filename} linked from Secure Vault.`);
        } catch (err: any) {
            toast("error", "Link Failed", err?.message || "Failed to link Secure Vault document.");
        } finally {
            setLinkingSlot(null);
        }
    };

    const updateField = <K extends keyof CompanyFormState>(key: K, value: CompanyFormState[K]) => {
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const fieldLabelStyle: React.CSSProperties = {
        display: "block",
        fontFamily: T.mono,
        fontSize: 9,
        fontWeight: 600,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color: T.textMuted,
        marginBottom: 6,
    };

    const fieldInputStyle: React.CSSProperties = {
        width: "100%",
        padding: "10px 12px",
        backgroundColor: T.surface,
        border: `1px solid ${T.borderStrong}`, borderRadius: 12,
        color: T.text,
        fontFamily: T.sans,
        fontSize: 13,
        outline: "none",
        boxSizing: "border-box",
    };

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@300;400;500;600;700;800&display=swap');
            `}</style>

            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", fontFamily: T.sans }}>
                {/* ── Header Banner (Matches /funding & /vault) ───────────────── */}
                <div
                    style={{
                        border: `1px solid ${T.borderStrong}`, borderRadius: 14,
                        backgroundColor: T.card,
                        padding: "28px 32px",
                        marginBottom: 20,
                        display: "flex",
                        flexDirection: "column",
                        gap: 22,
                    }}
                >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 20 }}>
                        <div style={{ maxWidth: 720 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                                <span
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                        padding: "3px 10px",
                                        backgroundColor: T.goldMuted,
                                        border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                        fontFamily: T.mono,
                                        fontSize: 9,
                                        fontWeight: 700,
                                        color: T.goldDim,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.12em",
                                    }}
                                >
                                    <Building2 size={11} /> Canonical Legal Entity · Source of Truth
                                </span>
                                {activeCompany && (
                                    <>
                                        <StatusPill label="KYB" value={activeCompany.kyb_status} />
                                        <StatusPill label="KYC" value={activeCompany.kyc_status} />
                                    </>
                                )}
                            </div>
                            <h1 style={{ fontSize: 28, fontWeight: 700, color: T.text, margin: "0 0 8px", letterSpacing: "-0.02em" }}>
                                {activeCompany ? activeCompany.company_name : "My Company Registry"}
                            </h1>
                            <p style={{ fontSize: 13, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                {activeCompany
                                    ? `${activeCompany.legal_entity_name} · ${activeCompany.entity_type} · ${activeCompany.sector} (${activeCompany.stage}). Registered once and reused across Startup League, Live Fundraise, and Funding Section.`
                                    : "Register your startup entity, primary signatory contact, and Secure Vault compliance documents once to unlock Startup League, Live Fundraise, and Funding Section."}
                            </p>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            {activeCompany && !activeCompany.is_default && (
                                <button
                                    type="button"
                                    onClick={() => handleSetDefault(activeCompany.id)}
                                    style={{
                                        padding: "10px 16px",
                                        backgroundColor: "transparent",
                                        border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                        color: T.goldDim,
                                        fontFamily: T.mono,
                                        fontSize: 10,
                                        fontWeight: 700,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.08em",
                                        cursor: "pointer",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                    }}
                                >
                                    <Star size={12} /> Set Active Primary
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => handleSelectCompany("new")}
                                style={{
                                    padding: "10px 18px",
                                    backgroundColor: T.gold,
                                    border: `1px solid ${T.gold}`, borderRadius: 12,
                                    color: "var(--accent-contrast, #FFFFFF)",
                                    fontFamily: T.mono,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    textTransform: "uppercase",
                                    letterSpacing: "0.08em",
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                }}
                            >
                                <Plus size={13} /> Register New Company
                            </button>
                            <Link href="/vault" style={{ textDecoration: "none" }}>
                                <button
                                    type="button"
                                    style={{
                                        padding: "10px 16px",
                                        backgroundColor: T.surface,
                                        border: `1px solid ${T.border}`, borderRadius: 12,
                                        color: T.textMuted,
                                        fontFamily: T.mono,
                                        fontSize: 10,
                                        fontWeight: 600,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.08em",
                                        cursor: "pointer",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                    }}
                                >
                                    <ShieldCheck size={13} /> Open Secure Vault
                                </button>
                            </Link>
                        </div>
                    </div>

                    {/* KPI Strip */}
                    <div className="grid grid-cols-2 md:grid-cols-5" style={{ gap: 12 }}>
                        {[
                            { label: "Registered Entities", value: String(companies.length), color: T.text },
                            { label: "Registration ID", value: activeCompany?.cin_or_ein || "Not Set", color: T.text },
                            { label: "Mandatory Docs", value: `${requiredLinkedCount} / 3`, color: requiredLinkedCount === 3 ? T.up : T.warn },
                            { label: "Total Vault Links", value: `${linkedDocCount} / 8`, color: T.goldDim },
                            { label: "Entity KYB State", value: (activeCompany?.kyb_status || "unverified").toUpperCase(), color: activeCompany?.kyb_status === "verified" ? T.up : T.textMuted },
                        ].map((kpi) => (
                            <div key={kpi.label} style={{ padding: "14px 16px", backgroundColor: T.surface, border: `1px solid ${T.border}`, borderRadius: 12 }}>
                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                                    {kpi.label}
                                </div>
                                <div style={{ fontFamily: T.mono, fontSize: 16, fontWeight: 700, color: kpi.color, marginTop: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {kpi.value}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* ── Entity Switcher Bar ───────────────────────────────────── */}
                {companies.length > 0 && (
                    <div
                        style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: 8,
                            padding: "12px 16px",
                            marginBottom: 20,
                            backgroundColor: T.card,
                            border: `1px solid ${T.border}`, borderRadius: 12,
                        }}
                    >
                        <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: T.textDim, marginRight: 6 }}>
                            Your Entities:
                        </span>
                        {companies.map((c) => {
                            const isSelected = selectedId === c.id;
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => handleSelectCompany(c.id)}
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 8,
                                        padding: "7px 12px",
                                        backgroundColor: isSelected ? T.goldMuted : T.surface,
                                        border: `1px solid ${isSelected ? T.gold : T.border}`, borderRadius: 12,
                                        color: isSelected ? T.text : T.textMuted,
                                        fontSize: 12,
                                        fontWeight: isSelected ? 600 : 500,
                                        cursor: "pointer",
                                    }}
                                >
                                    {c.is_default && <Star size={11} color="var(--accent-violet, #FFFFFF)" fill="var(--accent-violet, #FFFFFF)" />}
                                    <span>{c.company_name}</span>
                                    <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim }}>
                                        {c.cin_or_ein}
                                    </span>
                                </button>
                            );
                        })}
                        {selectedId === "new" && (
                            <span
                                style={{
                                    padding: "7px 12px",
                                    backgroundColor: T.goldMuted,
                                    border: `1px solid ${T.gold}`, borderRadius: 12,
                                    fontFamily: T.mono,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    color: T.goldDim,
                                    textTransform: "uppercase",
                                }}
                            >
                                + New Entity Draft
                            </span>
                        )}
                    </div>
                )}

                {/* ── Section Tabs ──────────────────────────────────────────── */}
                <div style={{ display: "flex", gap: 6, marginBottom: 20, flexWrap: "wrap" }}>
                    {[
                        ...(activeCompany ? [{ id: "overview" as SectionTab, label: "Overview & Launchpad", icon: Building2 }] : []),
                        { id: "details" as SectionTab, label: activeCompany ? "Legal & Contact Profile" : "Register Primary Company", icon: Edit3 },
                        ...(activeCompany ? [{ id: "vault" as SectionTab, label: `Compliance Vault (${linkedDocCount}/8)`, icon: FileCheck2 }] : []),
                    ].map((tab) => {
                        const isActive = activeTab === tab.id;
                        const Icon = tab.icon;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 7,
                                    padding: "10px 18px",
                                    backgroundColor: isActive ? T.card : "transparent",
                                    border: `1px solid ${isActive ? T.borderStrong : T.border}`, borderRadius: 12,
                                    borderBottom: isActive ? `2px solid ${T.gold}` : `1px solid ${T.border}`,
                                    color: isActive ? T.text : T.textMuted,
                                    fontFamily: T.mono,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    textTransform: "uppercase",
                                    letterSpacing: "0.08em",
                                    cursor: "pointer",
                                }}
                            >
                                <Icon size={13} />
                                {tab.label}
                            </button>
                        );
                    })}
                </div>

                {/* ── Content Area ──────────────────────────────────────────── */}
                {loading ? (
                    <div style={{ border: `1px solid ${T.border}`, borderRadius: 14, backgroundColor: T.card, padding: 48, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, color: T.textMuted, fontSize: 13 }}>
                        <Loader2 size={16} className="animate-spin" />
                        Loading your Company Registry...
                    </div>
                ) : activeTab === "overview" && activeCompany ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12" style={{ gap: 20 }}>
                        {/* Left: Structured Corporate & Contact Dossier */}
                        <div className="lg:col-span-8" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                            <div style={{ border: `1px solid ${T.borderStrong}`, borderRadius: 14, backgroundColor: T.card, padding: 24 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18, flexWrap: "wrap", gap: 10 }}>
                                    <div>
                                        <div style={{ fontFamily: T.mono, fontSize: 9, color: T.goldDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                            Corporate Record
                                        </div>
                                        <h2 style={{ fontSize: 18, fontWeight: 700, color: T.text, margin: "4px 0 0" }}>
                                            Legal Identity &amp; Operations
                                        </h2>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab("details")}
                                        style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 6,
                                            padding: "7px 14px",
                                            backgroundColor: T.surface,
                                            border: `1px solid ${T.borderStrong}`, borderRadius: 12,
                                            color: T.text,
                                            fontFamily: T.mono,
                                            fontSize: 10,
                                            fontWeight: 600,
                                            textTransform: "uppercase",
                                            cursor: "pointer",
                                        }}
                                    >
                                        <Edit3 size={12} /> Edit Profile
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3" style={{ gap: 10 }}>
                                    <DossierField label="Legal Entity Name" value={activeCompany.legal_entity_name} />
                                    <DossierField label="Entity Structure" value={activeCompany.entity_type} />
                                    <DossierField label="CIN / LLPIN / EIN" value={activeCompany.cin_or_ein} mono />
                                    <DossierField label="Company PAN" value={activeCompany.company_pan} mono />
                                    <DossierField label="GSTIN" value={activeCompany.gst_number} mono />
                                    <DossierField label="Incorporation Date" value={activeCompany.incorporation_date} mono />
                                    <DossierField label="Sector" value={activeCompany.sector} />
                                    <DossierField label="Stage" value={activeCompany.stage} />
                                    <DossierField label="Jurisdiction" value={[activeCompany.state, activeCompany.country].filter(Boolean).join(", ")} />
                                </div>

                                {activeCompany.dpiit_recognized && (
                                    <div style={{ marginTop: 12, padding: "10px 14px", backgroundColor: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12, fontFamily: T.mono, fontSize: 11, color: T.goldDim }}>
                                        DPIIT Startup India Recognized {activeCompany.dpiit_number ? `· ${activeCompany.dpiit_number}` : ""}
                                    </div>
                                )}

                                {activeCompany.profile_summary && (
                                    <div style={{ marginTop: 14, padding: 14, backgroundColor: T.surface, border: `1px solid ${T.border}`, borderRadius: 12 }}>
                                        <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 6 }}>
                                            Executive Summary
                                        </div>
                                        <p style={{ margin: 0, fontSize: 13, color: T.textMuted, lineHeight: 1.6 }}>
                                            {activeCompany.profile_summary}
                                        </p>
                                    </div>
                                )}

                                {(activeCompany.registered_address || activeCompany.website_url) && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2" style={{ gap: 10, marginTop: 10 }}>
                                        <div style={{ padding: "10px 14px", backgroundColor: T.surface, border: `1px solid ${T.border}`, borderRadius: 12, display: "flex", alignItems: "flex-start", gap: 8 }}>
                                            <MapPin size={14} style={{ color: T.textDim, marginTop: 2, flexShrink: 0 }} />
                                            <div>
                                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>Registered Office</div>
                                                <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>{activeCompany.registered_address || "Not provided"}</div>
                                            </div>
                                        </div>
                                        <div style={{ padding: "10px 14px", backgroundColor: T.surface, border: `1px solid ${T.border}`, borderRadius: 12, display: "flex", alignItems: "flex-start", gap: 8 }}>
                                            <Globe size={14} style={{ color: T.textDim, marginTop: 2, flexShrink: 0 }} />
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>Website &amp; Demo</div>
                                                <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2, wordBreak: "break-all" }}>
                                                    {activeCompany.website_url || "No website added"}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Primary Contact Card */}
                            <div style={{ border: `1px solid ${T.borderStrong}`, borderRadius: 14, backgroundColor: T.card, padding: 24 }}>
                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.goldDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                    Authorized Signatory
                                </div>
                                <h2 style={{ fontSize: 18, fontWeight: 700, color: T.text, margin: "4px 0 16px" }}>
                                    Primary Contact Point
                                </h2>
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4" style={{ gap: 10 }}>
                                    <DossierField label="Contact Name" value={activeCompany.primary_contact_name} />
                                    <DossierField label="Official Role" value={activeCompany.primary_contact_role} />
                                    <DossierField label="Email" value={activeCompany.primary_contact_email} mono />
                                    <DossierField label="Phone" value={activeCompany.primary_contact_phone} mono />
                                </div>
                            </div>
                        </div>

                        {/* Right: Verification Progress + Connected Workflows */}
                        <div className="lg:col-span-4" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                            <div style={{ border: `1px solid ${T.borderStrong}`, borderRadius: 14, backgroundColor: T.card, padding: 22 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                                    <div>
                                        <div style={{ fontFamily: T.mono, fontSize: 9, color: T.goldDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                            Statutory Readiness
                                        </div>
                                        <h3 style={{ fontSize: 16, fontWeight: 700, color: T.text, margin: "4px 0 0" }}>
                                            Mandatory Vault Docs ({requiredLinkedCount}/3)
                                        </h3>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab("vault")}
                                        style={{
                                            fontFamily: T.mono,
                                            fontSize: 10,
                                            color: T.goldDim,
                                            background: "transparent",
                                            border: "none",
                                            textDecoration: "underline",
                                            cursor: "pointer",
                                            textTransform: "uppercase",
                                        }}
                                    >
                                        Manage
                                    </button>
                                </div>

                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    {DOC_SLOTS.filter((s) => s.required).map((slot) => {
                                        const linked = activeCompany.compliance_docs?.[slot.key];
                                        return (
                                            <div
                                                key={slot.key}
                                                style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    justifyContent: "space-between",
                                                    gap: 10,
                                                    padding: "10px 12px",
                                                    backgroundColor: T.surface,
                                                    border: `1px solid ${linked?.vault_doc_id ? T.upBorder : T.border}`, borderRadius: 12,
                                                }}
                                            >
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{slot.label}</div>
                                                    <div style={{ fontFamily: T.mono, fontSize: 10, color: linked?.vault_doc_id ? T.up : T.textDim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                        {linked?.original_filename || "Missing in Vault Locker"}
                                                    </div>
                                                </div>
                                                {linked?.vault_doc_id ? (
                                                    <CheckCircle2 size={16} color={T.up} style={{ flexShrink: 0 }} />
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => setActiveTab("vault")}
                                                        style={{
                                                            padding: "4px 8px",
                                                            backgroundColor: T.goldMuted,
                                                            border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                                            color: T.goldDim,
                                                            fontFamily: T.mono,
                                                            fontSize: 9,
                                                            fontWeight: 700,
                                                            textTransform: "uppercase",
                                                            cursor: "pointer",
                                                            flexShrink: 0,
                                                        }}
                                                    >
                                                        Attach
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div style={{ border: `1px solid ${T.borderStrong}`, borderRadius: 14, backgroundColor: T.card, padding: 22 }}>
                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.goldDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                    Downstream Workflows
                                </div>
                                <h3 style={{ fontSize: 16, fontWeight: 700, color: T.text, margin: "4px 0 14px" }}>
                                    Use {activeCompany.company_name} Across FounderHQ
                                </h3>
                                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                    {[
                                        {
                                            href: "/market",
                                            title: "Startup League Arena",
                                            desc: "Publish non-monetary Support Seek & milestone surety",
                                            Icon: Trophy,
                                        },
                                        {
                                            href: "/funding?view=pitches",
                                            title: "Live Pitch Sessions & Booking",
                                            desc: "Book moderated live pitch slots & inspect investor pledges",
                                            Icon: Coins,
                                        },
                                        {
                                            href: "/funding",
                                            title: "Funding Section & Escrow",
                                            desc: "Launch equity, SAFE, or revenue-share capital rounds",
                                            Icon: Landmark,
                                        },
                                    ].map((item) => {
                                        const Icon = item.Icon;
                                        return (
                                            <Link key={item.href} href={item.href} style={{ textDecoration: "none" }}>
                                                <div
                                                    style={{
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent: "space-between",
                                                        gap: 12,
                                                        padding: "12px 14px",
                                                        backgroundColor: T.surface,
                                                        border: `1px solid ${T.border}`, borderRadius: 12,
                                                    }}
                                                >
                                                    <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                                                        <Icon size={16} style={{ color: T.goldDim, marginTop: 2, flexShrink: 0 }} />
                                                        <div>
                                                            <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{item.title}</div>
                                                            <div style={{ fontSize: 11, color: T.textMuted, marginTop: 2 }}>{item.desc}</div>
                                                        </div>
                                                    </div>
                                                    <ArrowUpRight size={15} style={{ color: T.goldDim, flexShrink: 0 }} />
                                                </div>
                                            </Link>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>
                ) : activeTab === "vault" && activeCompany ? (
                    <div style={{ border: `1px solid ${T.borderStrong}`, borderRadius: 14, backgroundColor: T.card, padding: 24 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 14, marginBottom: 20, paddingBottom: 16, borderBottom: `1px solid ${T.border}` }}>
                            <div>
                                <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, color: T.goldDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                    <ShieldCheck size={12} /> Vault-First Compliance Locker
                                </div>
                                <h2 style={{ fontSize: 20, fontWeight: 700, color: T.text, margin: "4px 0 4px" }}>
                                    Statutory &amp; Signatory Documents for {activeCompany.company_name}
                                </h2>
                                <p style={{ fontSize: 12, color: T.textMuted, margin: 0 }}>
                                    Files upload directly into your AES-encrypted Secure Vault and link to this Company record ({linkedDocCount}/8 linked).
                                </p>
                            </div>
                            <Link href="/vault" style={{ fontFamily: T.mono, fontSize: 10, color: T.goldDim, textDecoration: "underline", textTransform: "uppercase" }}>
                                Manage All Files in Secure Vault →
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2" style={{ gap: 14 }}>
                            {DOC_SLOTS.map((slot) => {
                                const meta = activeCompany.compliance_docs?.[slot.key];
                                return (
                                    <div key={slot.key}>
                                        {linkingSlot === slot.key && (
                                            <div style={{ marginBottom: 4, display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 10, color: T.goldDim }}>
                                                <Loader2 size={12} className="animate-spin" />
                                                Linking Secure Vault document...
                                            </div>
                                        )}
                                        <VaultDocumentPicker
                                            label={slot.label}
                                            category={slot.category}
                                            hint={slot.hint}
                                            required={slot.required}
                                            selectedDocId={meta?.vault_doc_id}
                                            selectedFilename={meta?.original_filename}
                                            onSelect={(doc) => handleLinkVaultDoc(slot.key, doc)}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ) : (
                    /* ── Legal & Primary Contact Registration / Edit Form ───── */
                    <form onSubmit={handleSubmitCompany} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <div style={{ border: `1px solid ${T.borderStrong}`, borderRadius: 14, backgroundColor: T.card, padding: 24 }}>
                            <div style={{ marginBottom: 18, paddingBottom: 12, borderBottom: `1px solid ${T.border}` }}>
                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.goldDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                    Step 1 · Incorporation Details
                                </div>
                                <h2 style={{ fontSize: 18, fontWeight: 700, color: T.text, margin: "4px 0 0" }}>
                                    Legal Entity Identity
                                </h2>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 16 }}>
                                <div>
                                    <label style={fieldLabelStyle}>Brand / Display Name *</label>
                                    <input required value={form.company_name} onChange={(e) => updateField("company_name", e.target.value)} placeholder="Acme Robotics" style={fieldInputStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Registered Legal Name *</label>
                                    <input required value={form.legal_entity_name} onChange={(e) => updateField("legal_entity_name", e.target.value)} placeholder="Acme Robotics Pvt. Ltd." style={fieldInputStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Entity Structure *</label>
                                    <select value={form.entity_type} onChange={(e) => updateField("entity_type", e.target.value)} style={fieldInputStyle}>
                                        {ENTITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                                    </select>
                                </div>

                                <div>
                                    <label style={fieldLabelStyle}>CIN / LLPIN / EIN *</label>
                                    <input required value={form.cin_or_ein} onChange={(e) => updateField("cin_or_ein", e.target.value)} placeholder="U72900KA2024PTC123456" style={{ ...fieldInputStyle, fontFamily: T.mono, textTransform: "uppercase" }} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Company PAN / Tax ID</label>
                                    <input value={form.company_pan} onChange={(e) => updateField("company_pan", e.target.value)} placeholder="AAACA1234B" style={{ ...fieldInputStyle, fontFamily: T.mono, textTransform: "uppercase" }} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>GSTIN (Optional)</label>
                                    <input value={form.gst_number} onChange={(e) => updateField("gst_number", e.target.value)} placeholder="29AAACA1234B1Z5" style={{ ...fieldInputStyle, fontFamily: T.mono, textTransform: "uppercase" }} />
                                </div>

                                <div>
                                    <label style={fieldLabelStyle}>Incorporation Date</label>
                                    <input type="date" value={form.incorporation_date} onChange={(e) => updateField("incorporation_date", e.target.value)} style={fieldInputStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Sector *</label>
                                    <select value={form.sector} onChange={(e) => updateField("sector", e.target.value)} style={fieldInputStyle}>
                                        {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Stage *</label>
                                    <select value={form.stage} onChange={(e) => updateField("stage", e.target.value)} style={fieldInputStyle}>
                                        {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                                    </select>
                                </div>

                                <div>
                                    <label style={fieldLabelStyle}>Country *</label>
                                    <input required value={form.country} onChange={(e) => updateField("country", e.target.value)} style={fieldInputStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>State / Jurisdiction</label>
                                    <input value={form.state} onChange={(e) => updateField("state", e.target.value)} placeholder="Karnataka" style={fieldInputStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>DPIIT Startup Recognition</label>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, height: 41, padding: "0 12px", backgroundColor: T.surface, border: `1px solid ${T.borderStrong}`, borderRadius: 12 }}>
                                        <input type="checkbox" checked={form.dpiit_recognized} onChange={(e) => updateField("dpiit_recognized", e.target.checked)} style={{ accentColor: T.goldDim }} />
                                        <span style={{ fontSize: 12, color: T.text }}>DPIIT Recognized</span>
                                    </div>
                                </div>
                            </div>

                            {form.dpiit_recognized && (
                                <div style={{ marginTop: 14 }}>
                                    <label style={fieldLabelStyle}>DIPP Certificate Number</label>
                                    <input value={form.dpiit_number} onChange={(e) => updateField("dpiit_number", e.target.value)} placeholder="DIPP..." style={{ ...fieldInputStyle, fontFamily: T.mono, maxWidth: 360 }} />
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 16, marginTop: 16 }}>
                                <div>
                                    <label style={fieldLabelStyle}>Website URL</label>
                                    <input value={form.website_url} onChange={(e) => updateField("website_url", e.target.value)} placeholder="https://company.com" style={fieldInputStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Company LinkedIn</label>
                                    <input value={form.linkedin_url} onChange={(e) => updateField("linkedin_url", e.target.value)} placeholder="https://linkedin.com/company/..." style={fieldInputStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Product Demo URL</label>
                                    <input value={form.product_demo_url} onChange={(e) => updateField("product_demo_url", e.target.value)} placeholder="https://demo.company.com" style={fieldInputStyle} />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 16, marginTop: 16 }}>
                                <div>
                                    <label style={fieldLabelStyle}>Registered Office Address</label>
                                    <textarea rows={3} value={form.registered_address} onChange={(e) => updateField("registered_address", e.target.value)} placeholder="Full registered office address per MCA / incorporation record" style={fieldInputStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Executive Summary</label>
                                    <textarea rows={3} value={form.profile_summary} onChange={(e) => updateField("profile_summary", e.target.value)} placeholder="Concise overview of product, customers, and operating traction" style={fieldInputStyle} />
                                </div>
                            </div>
                        </div>

                        {/* Section 2: Primary Contact */}
                        <div style={{ border: `1px solid ${T.borderStrong}`, borderRadius: 14, backgroundColor: T.card, padding: 24 }}>
                            <div style={{ marginBottom: 18, paddingBottom: 12, borderBottom: `1px solid ${T.border}` }}>
                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.goldDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                    Step 2 · Authorized Signatory
                                </div>
                                <h2 style={{ fontSize: 18, fontWeight: 700, color: T.text, margin: "4px 0 0" }}>
                                    Primary Contact Point
                                </h2>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 16 }}>
                                <div>
                                    <label style={fieldLabelStyle}>Full Name *</label>
                                    <div style={{ position: "relative" }}>
                                        <UserCheck size={14} style={{ position: "absolute", left: 11, top: 13, color: T.textDim }} />
                                        <input required value={form.primary_contact_name} onChange={(e) => updateField("primary_contact_name", e.target.value)} style={{ ...fieldInputStyle, paddingLeft: 32 }} />
                                    </div>
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Official Role *</label>
                                    <input required value={form.primary_contact_role} onChange={(e) => updateField("primary_contact_role", e.target.value)} style={fieldInputStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Contact Email *</label>
                                    <div style={{ position: "relative" }}>
                                        <Mail size={14} style={{ position: "absolute", left: 11, top: 13, color: T.textDim }} />
                                        <input required type="email" value={form.primary_contact_email} onChange={(e) => updateField("primary_contact_email", e.target.value)} style={{ ...fieldInputStyle, paddingLeft: 32 }} />
                                    </div>
                                </div>
                                <div>
                                    <label style={fieldLabelStyle}>Phone Number *</label>
                                    <div style={{ position: "relative" }}>
                                        <Phone size={14} style={{ position: "absolute", left: 11, top: 13, color: T.textDim }} />
                                        <input required value={form.primary_contact_phone} onChange={(e) => updateField("primary_contact_phone", e.target.value)} placeholder="+91 98..." style={{ ...fieldInputStyle, paddingLeft: 32 }} />
                                    </div>
                                </div>
                                <div className="md:col-span-2">
                                    <label style={fieldLabelStyle}>Signatory LinkedIn Profile</label>
                                    <input value={form.primary_contact_linkedin} onChange={(e) => updateField("primary_contact_linkedin", e.target.value)} placeholder="https://linkedin.com/in/..." style={fieldInputStyle} />
                                </div>
                            </div>

                            <div style={{ marginTop: 22, paddingTop: 18, borderTop: `1px solid ${T.border}`, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
                                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: T.textMuted, cursor: "pointer" }}>
                                    <input type="checkbox" checked={form.set_as_default} onChange={(e) => updateField("set_as_default", e.target.checked)} style={{ accentColor: T.goldDim }} />
                                    Set as active primary Company across FounderHQ
                                </label>
                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    {activeCompany && (
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab("overview")}
                                            style={{
                                                padding: "10px 18px",
                                                backgroundColor: "transparent",
                                                border: `1px solid ${T.borderStrong}`, borderRadius: 12,
                                                color: T.textMuted,
                                                fontFamily: T.mono,
                                                fontSize: 10,
                                                fontWeight: 600,
                                                textTransform: "uppercase",
                                                cursor: "pointer",
                                            }}
                                        >
                                            Cancel
                                        </button>
                                    )}
                                    <button
                                        type="submit"
                                        disabled={saving}
                                        style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 7,
                                            padding: "11px 22px",
                                            backgroundColor: T.gold,
                                            border: `1px solid ${T.gold}`, borderRadius: 12,
                                            color: "var(--accent-contrast, #FFFFFF)",
                                            fontFamily: T.mono,
                                            fontSize: 10,
                                            fontWeight: 700,
                                            letterSpacing: "0.08em",
                                            textTransform: "uppercase",
                                            cursor: saving ? "not-allowed" : "pointer",
                                            opacity: saving ? 0.6 : 1,
                                        }}
                                    >
                                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                        {activeCompany ? "Save Company Profile" : "Register Company"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </form>
                )}
            </div>
        </DashboardLayout>
    );
}

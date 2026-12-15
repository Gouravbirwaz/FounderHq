import React from "react";
import { APP_THEME } from "@/lib/theme";

export const VT = {
    bg:           APP_THEME.bg,
    surface:      APP_THEME.card,
    elevated:     APP_THEME.surface,
    gold:         APP_THEME.accent,
    goldHi:       APP_THEME.accent,
    goldMuted:    APP_THEME.accentSoft,
    goldBorder:   APP_THEME.accentBorder,
    goldBorderHi: APP_THEME.borderStrong,
    emerald:      APP_THEME.up,
    emeraldBg:    APP_THEME.upBg,
    emeraldBorder:APP_THEME.upBorder,
    text:         APP_THEME.text,
    textSec:      APP_THEME.textMuted,
    textDim:      APP_THEME.textDim,
    border:       APP_THEME.border,
    borderMid:    APP_THEME.borderStrong,
} as const;

export const VENDOR_FONT = {
    serif: "'Outfit', 'Inter', system-ui, sans-serif",
    mono:  "'JetBrains Mono', 'DM Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    sans:  "'Inter', system-ui, sans-serif",
} as const;

export const monoLabelStyle: React.CSSProperties = {
    fontFamily: VENDOR_FONT.mono,
    fontSize: 10,
    fontWeight: 600,
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    color: VT.textDim,
};

export const serifHeadingStyle: React.CSSProperties = {
    fontFamily: VENDOR_FONT.serif,
    fontWeight: 700,
    color: VT.text,
    letterSpacing: "-0.02em",
};

export const inputStyle: React.CSSProperties = {
    width: "100%",
    background: VT.elevated,
    border: `1px solid ${VT.border}`,
    borderRadius: 12,
    color: VT.text,
    padding: "10px 12px",
    fontSize: 13,
    fontFamily: VENDOR_FONT.sans,
    outline: "none",
    boxSizing: "border-box",
};

export const primaryBtnStyle: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    background: APP_THEME.accentCta,
    color: APP_THEME.accentContrast,
    border: `1px solid ${APP_THEME.accentCta}`,
    borderRadius: 12,
    padding: "10px 18px",
    fontFamily: VENDOR_FONT.mono,
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    cursor: "pointer",
};

export const secondaryBtnStyle: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    background: VT.surface,
    color: VT.text,
    border: `1px solid ${VT.border}`,
    borderRadius: 12,
    padding: "10px 16px",
    fontFamily: VENDOR_FONT.mono,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    cursor: "pointer",
};

export interface VendorServiceItem {
    id: string;
    title: string;
    description: string;
    price_min: number;
    price_max: number;
    currency: string;
    delivery_days_min: number;
    delivery_days_max: number;
    unit: string;
}

export interface VendorKybDocMeta {
    vault_doc_id: string;
    original_filename: string;
    mime_type: string;
    size_bytes: number;
    uploaded_at: string;
}

export interface VendorPortfolioItem {
    id: string;
    title: string;
    description: string;
    client_name: string;
    external_url?: string | null;
    attachment_vault_doc_id?: string | null;
    attachment_filename?: string | null;
    attachment_mime_type?: string | null;
}

export interface VendorProfileData {
    id: string;
    owner_user_id: string;
    company_id?: string | null;
    business_name: string;
    description: string;
    logo_url?: string | null;
    logo_vault_doc_id?: string | null;
    city: string;
    state: string;
    serves_remote: boolean;
    team_size: string;
    years_in_business: number;
    website?: string | null;
    contact_email: string;
    contact_phone: string;
    categories: string[];
    services: VendorServiceItem[];
    min_price?: number | null;
    max_price?: number | null;
    min_delivery_days?: number | null;
    gst_number?: string | null;
    pan_number?: string | null;
    cin_number?: string | null;
    kyb_docs: Record<string, VendorKybDocMeta>;
    portfolio: VendorPortfolioItem[];
    current_step: number;
    status: "pending" | "under_review" | "verified" | "rejected" | "suspended";
    verified_badge: boolean;
    rejection_reason?: string | null;
    admin_notes?: string | null;
    submitted_at?: string | null;
    reviewed_at?: string | null;
    avg_rating: number;
    review_count: number;
}

export const KYB_SLOT_LABELS: Array<{ key: string; label: string; hint: string }> = [
    { key: "gst_certificate", label: "GST Registration Certificate", hint: "PDF, PNG, or JPEG up to 10 MB" },
    { key: "company_pan", label: "PAN Card (Entity or Proprietor)", hint: "PDF, PNG, or JPEG up to 10 MB" },
    { key: "cert_incorporation", label: "Incorporation / Practice Certificate", hint: "COI, Partnership Deed, or ICAI/Bar Reg." },
    { key: "bank_proof", label: "Bank Proof", hint: "Cancelled cheque or bank statement header" },
];

export const VENDOR_STATUS_META: Record<
    string,
    { label: string; border: string; text: string; bg: string }
> = {
    pending: {
        label: "Pending Draft",
        border: VT.border,
        text: VT.textSec,
        bg: VT.surface,
    },
    under_review: {
        label: "Under Review",
        border: VT.goldBorder,
        text: VT.goldHi,
        bg: VT.goldMuted,
    },
    verified: {
        label: "Verified on FounderHQ",
        border: VT.emeraldBorder,
        text: VT.emerald,
        bg: VT.emeraldBg,
    },
    rejected: {
        label: "Rejected — Action Required",
        border: "rgba(239, 68, 68, 0.35)",
        text: "#EF4444",
        bg: "rgba(239, 68, 68, 0.12)",
    },
    suspended: {
        label: "Suspended",
        border: VT.border,
        text: VT.textDim,
        bg: VT.bg,
    },
};

export interface VendorReviewItem {
    id: string;
    quote_id: string;
    buyer_name: string;
    rating: number;
    review_text: string;
    created_at?: string | null;
}

export interface BuyerVendorProfile extends VendorProfileData {
    shortlisted?: boolean;
    contact_revealed?: boolean;
    reviews?: VendorReviewItem[];
}

export interface VendorQuoteItem {
    id: string;
    request_id: string;
    target_id: string;
    vendor_id?: string | null;
    vendor_name: string;
    verified_badge: boolean;
    vendor_rating: number;
    vendor_review_count: number;
    is_external: boolean;
    line_items: Array<{ title: string; amount: number; notes?: string }>;
    total_price: number;
    currency: string;
    tax_included: boolean;
    inclusions: string[];
    exclusions: string[];
    delivery_days: number;
    payment_terms: string;
    valid_until: string;
    notes?: string | null;
    has_pdf: boolean;
    pdf_filename?: string | null;
    status: "submitted" | "shortlisted" | "accepted" | "rejected";
    contact_revealed: boolean;
    contact_email?: string | null;
    contact_phone?: string | null;
    is_lowest_price?: boolean;
    is_fastest_delivery?: boolean;
    review?: VendorReviewItem | null;
    created_at?: string | null;
}

export interface QuoteRequestData {
    id: string;
    title: string;
    requirement_description: string;
    structured_scope?: {
        suggested_title?: string;
        items?: string[];
        deliverables?: string[];
        constraints?: string[];
    } | null;
    budget_min?: number | null;
    budget_max?: number | null;
    currency: string;
    deadline_date?: string | null;
    location?: string | null;
    remote_ok: boolean;
    status: "open" | "awarded" | "expired" | "closed";
    accepted_quote_id?: string | null;
    ai_comparison_cache?: AiComparisonSummary | null;
    expires_at?: string | null;
    created_at?: string | null;
    targets: Array<{
        id: string;
        vendor_id?: string | null;
        vendor_name: string;
        is_external: boolean;
        external_email?: string | null;
        external_quote_path?: string | null;
        status: string;
        decline_reason?: string | null;
        quote_id?: string | null;
    }>;
    quotes: VendorQuoteItem[];
}

export interface AiComparisonSummary {
    label: string;
    overview: string;
    missing_scope_flags: Array<{ vendor_name: string; issue: string }>;
    hidden_cost_flags: Array<{ vendor_name: string; issue: string }>;
    payment_risk_flags: Array<{ vendor_name: string; issue: string }>;
    recommended_clarifications: string[];
}

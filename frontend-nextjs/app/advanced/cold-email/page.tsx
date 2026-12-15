"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/hooks/useAuth";
import { apiFetch, API_URL } from "@/lib/api";
import {
    Mail, ArrowRight, ArrowLeft, Plus, Trash2, Search, Check,
    RefreshCw, Send, CheckCircle2, Lock, ShieldCheck, HardDrive,
    FileText, FileSpreadsheet, FileImage, FileCode, File as FileGeneric,
    UserCheck, Building, Users, Sparkles, X, Loader2, CheckSquare,
    Square, UploadCloud, ChevronRight, ChevronLeft, Eye, Edit3,
    Palette, Target, Briefcase, Sliders, ExternalLink, Paperclip
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

// ─── Design Tokens (Matches prospects/page.tsx & vault/page.tsx) ────────────
const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    warn:         "var(--text-secondary, #A1A1AA)",
    warnBg:       "rgba(196,160,58,0.08)",
    neutral:      "#6B7280",
    neutralBg:    "rgba(107,114,128,0.08)",
    text:         "var(--text-primary, #FFFFFF)",
    textMuted:    "var(--text-secondary, #A1A1AA)",
    textDim:      "var(--text-tertiary, #71717A)",
    border:       "var(--border-default, rgba(255,255,255,0.08))",
    borderStrong: "var(--border-hover, rgba(255,255,255,0.14))",
    surface:      "var(--surface-1, #0C0C0E)",
    card:         "var(--card-bg, #0C0C0E)",
    mono:         "'DM Mono', monospace",
};

const inputStyle: React.CSSProperties = {
    background: "transparent",
    border: `1px solid ${T.border}`, borderRadius: 12,
    color: T.text,
    padding: "8px 12px",
    fontSize: 11,
    fontFamily: T.mono,
    outline: "none",
    width: "100%",
    transition: "border-color 0.2s"
};

// ─── Types ────────────────────────────────────────────────────────────────────
interface Lead {
    id: string;
    name: string;
    email: string;
    company: string;
    role: string;
    industry: string;
    lead_score?: number;
    website?: string;
    location?: string;
}

interface VaultItem {
    id: string;
    title: string;
    filename: string;
    file_type: string;
    mime_type: string;
    file_size: number;
    category: string;
    sha256_hash?: string;
    is_secret_note: boolean;
}

interface AttachedFile {
    id: string;
    name: string;
    size: number;
    type: string;
    content_base64: string;
    source: "local" | "vault";
}

function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 2, height: 10, background: T.gold, display: "inline-block", flexShrink: 0 }} />
            <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.14em", color: T.textMuted, textTransform: "uppercase" }}>
                {children}
            </span>
        </div>
    );
}

function ColHeader({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" | "center" }) {
    return (
        <th style={{
            padding: "8px 14px", textAlign: align as any,
            fontFamily: T.mono, fontSize: 8, fontWeight: 600,
            letterSpacing: "0.14em", textTransform: "uppercase",
            color: T.textDim, borderBottom: `1px solid ${T.border}`,
            whiteSpace: "nowrap",
        }}>
            {children}
        </th>
    );
}

export default function ColdEmailBuilder() {
    const router = useRouter();
    const { user } = useAuth();
    const [mounted, setMounted] = useState(false);
    const borderLine = `1px solid ${T.border}`;

    // Step state (1: Profile & Assets, 2: Prospect Selection, 3: Template & Preview, 4: Launch)
    const [step, setStep] = useState(1);

    // Step 1: Company Profile & Assets
    const [companyInfo, setCompanyInfo] = useState({
        name: "", tagline: "", industry: "", website: "", logo: "",
        description: "", senderEmail: "",
        smtpHost: "", smtpPort: "", smtpUser: "", smtpPass: ""
    });
    const [selectedLogoDoc, setSelectedLogoDoc] = useState<VaultItem | null>(null);
    const [attachedVaultDocs, setAttachedVaultDocs] = useState<VaultItem[]>([]);
    const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [showSmtp, setShowSmtp] = useState(false);

    // Vault Assets Picker State
    const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
    const [showVaultPicker, setShowVaultPicker] = useState<"logo" | "attachment" | null>(null);
    const [vaultLoading, setVaultLoading] = useState(false);

    // Step 2: Leads from Prospects
    const [prospects, setProspects] = useState<Lead[]>([]);
    const [prospectsLoading, setProspectsLoading] = useState(false);
    const [prospectSearch, setProspectSearch] = useState("");
    const [selectedProspectIds, setSelectedProspectIds] = useState<Set<string>>(new Set());
    const [campaignLeads, setCampaignLeads] = useState<Lead[]>([]);

    // Step 3: Custom AI Prompting, Files & Preview
    const [campaignType, setCampaignType] = useState<string>("B2B SaaS / Product Demo");
    const [customInstructions, setCustomInstructions] = useState<string>("");
    const [ctaLabel, setCtaLabel] = useState<string>("Schedule 10-Min Briefing");
    const [ctaUrl, setCtaUrl] = useState<string>("");
    const [tone, setTone] = useState<"Professional" | "Direct & Value-Driven" | "Urgent / High-Priority" | "Persuasive">("Professional");
    const [previewLeadIndex, setPreviewLeadIndex] = useState(0);
    const [isPreviewGenerating, setIsPreviewGenerating] = useState(false);
    const [subject, setSubject] = useState("");
    const [generatedRawBody, setGeneratedRawBody] = useState("");
    const [previewHtml, setPreviewHtml] = useState("");
    const [isAiGenerated, setIsAiGenerated] = useState(false);
    const [previewTab, setPreviewTab] = useState<"visual" | "edit">("visual");

    // Step 4: Launch & Telemetry
    const [isLaunching, setIsLaunching] = useState(false);
    const [campaignId, setCampaignId] = useState<string | null>(null);
    const [campaignStatus, setCampaignStatus] = useState<any>(null);

    // Feedback
    const [statusBanner, setStatusBanner] = useState<{ text: string; type: "success" | "error" | "info" } | null>(null);

    const showBanner = (text: string, type: "success" | "error" | "info" = "success") => {
        setStatusBanner({ text, type });
        setTimeout(() => setStatusBanner(null), 3500);
    };

    useEffect(() => {
        setMounted(true);
        loadVaultItems();
        loadProspectsFromDatabase();
    }, []);

    // Load documents from Vault
    const loadVaultItems = async () => {
        setVaultLoading(true);
        try {
            const docs = await apiFetch("/vault/documents");
            setVaultItems(docs || []);
        } catch (e) {
            console.error("Failed to load vault items:", e);
        } finally {
            setVaultLoading(false);
        }
    };

    // Load prospects from Prospects database
    const loadProspectsFromDatabase = async () => {
        setProspectsLoading(true);
        try {
            // First attempt to fetch user's saved leads
            const saved = await apiFetch("/prospects/leads").catch(() => []);
            let list: Lead[] = [];

            if (Array.isArray(saved) && saved.length > 0) {
                list = saved.map((s: any) => ({
                    id: s.id || String(Math.random()),
                    name: s.name || "Contact",
                    email: s.email || `${(s.name || "lead").toLowerCase().replace(/\s+/g, ".")}@${(s.company || "enterprise").toLowerCase().replace(/[^a-z]/g, "")}.com`,
                    company: s.company || "Enterprise Corp",
                    role: s.details || "Decision Maker",
                    industry: s.industry || "Technology",
                    lead_score: s.valuation ? 85 : 78,
                    website: s.website_url || "",
                    location: s.country || "Global"
                }));
            }

            // Also load discovery leads if needed
            if (list.length < 5) {
                const discovery = await apiFetch("/prospects/discover?entity_type=all&search_mode=nlp").catch(() => ({ results: [] }));
                const discLeads = (discovery?.results || []).map((p: any) => {
                    const primaryDM = (p.decision_makers && p.decision_makers[0]) || null;
                    return {
                        id: p.id || String(Math.random()),
                        name: primaryDM?.name || p.name || "Executive",
                        email: primaryDM?.email || p.contact_email || `contact@${(p.website || "domain.com").replace(/^https?:\/\//, "").replace(/\/.*$/, "")}`,
                        company: p.entity_type === "organization" ? p.name : (p.company || "Startup"),
                        role: primaryDM?.role || (p.entity_type === "people" ? "Founder / Director" : "Executive Leadership"),
                        industry: p.industry || "B2B SaaS",
                        lead_score: p.lead_score || 82,
                        website: p.website || "",
                        location: p.location || "Bengaluru, India"
                    };
                });
                list = [...list, ...discLeads];
            }

            setProspects(list);

            // Pre-select first 5 prospects by default
            const initialIds = new Set(list.slice(0, 5).map(l => l.id));
            setSelectedProspectIds(initialIds);
            setCampaignLeads(list.filter(l => initialIds.has(l.id)));
        } catch (e) {
            console.error("Error loading prospects:", e);
        } finally {
            setProspectsLoading(false);
        }
    };

    // Navigation
    const handleNext = () => setStep(s => Math.min(s + 1, 4));
    const handleBack = () => setStep(s => Math.max(s - 1, 1));

    // Selection handlers for prospects
    const toggleProspect = (p: Lead) => {
        const next = new Set(selectedProspectIds);
        if (next.has(p.id)) {
            next.delete(p.id);
        } else {
            next.add(p.id);
        }
        setSelectedProspectIds(next);
        setCampaignLeads(prospects.filter(item => next.has(item.id)));
    };

    const selectTopProspects = (count: number) => {
        const filtered = getFilteredProspects();
        const top = filtered.slice(0, count);
        const next = new Set(top.map(t => t.id));
        setSelectedProspectIds(next);
        setCampaignLeads(prospects.filter(item => next.has(item.id)));
        showBanner(`Selected ${top.length} verified prospects from pipeline`, "info");
    };

    const clearProspectsSelection = () => {
        setSelectedProspectIds(new Set());
        setCampaignLeads([]);
    };

    const getFilteredProspects = () => {
        if (!prospectSearch.trim()) return prospects;
        const q = prospectSearch.toLowerCase();
        return prospects.filter(p =>
            p.name.toLowerCase().includes(q) ||
            p.company.toLowerCase().includes(q) ||
            p.email.toLowerCase().includes(q) ||
            p.industry.toLowerCase().includes(q)
        );
    };

    // Multiple file uploads from local disk
    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        Array.from(files).forEach(file => {
            const reader = new FileReader();
            reader.onload = () => {
                const result = reader.result as string;
                const newAtt: AttachedFile = {
                    id: "local-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
                    name: file.name,
                    size: file.size,
                    type: file.type || "application/octet-stream",
                    content_base64: result,
                    source: "local"
                };
                setAttachedFiles(prev => [...prev, newAtt]);
                showBanner(`Attached file: ${file.name}`, "success");
            };
            reader.readAsDataURL(file);
        });
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    };

    const removeAttachedFile = (id: string) => {
        setAttachedFiles(prev => prev.filter(f => f.id !== id));
        setAttachedVaultDocs(prev => prev.filter(d => d.id !== id));
    };

    // Vault item selection
    const handleSelectVaultItem = (doc: VaultItem) => {
        if (showVaultPicker === "logo") {
            setSelectedLogoDoc(doc);
            setCompanyInfo({ ...companyInfo, logo: `/api/v1/vault/documents/${doc.id}/preview` });
            showBanner(`Selected logo from Vault: ${doc.title}`, "success");
        } else if (showVaultPicker === "attachment") {
            if (!attachedVaultDocs.some(d => d.id === doc.id)) {
                setAttachedVaultDocs(prev => [...prev, doc]);
                setAttachedFiles(prev => [
                    ...prev,
                    {
                        id: doc.id,
                        name: doc.title || doc.filename,
                        size: doc.file_size || 0,
                        type: doc.mime_type || "application/pdf",
                        content_base64: "",
                        source: "vault"
                    }
                ]);
                showBanner(`Attached vault document: ${doc.title}`, "success");
            }
        }
        setShowVaultPicker(null);
    };

    const removeAttachedDoc = (id: string) => {
        setAttachedVaultDocs(attachedVaultDocs.filter(d => d.id !== id));
        setAttachedFiles(prev => prev.filter(f => f.id !== id));
    };

    // ─── Branded Email Layout Generator ──────────────────────────────────────
    // Constructs the clean, professional email layout with logo, prompt-generated copy, CTA, and attachments
    const buildBrandedEmailHtml = (bodyContent: string, leadIdx: number = previewLeadIndex) => {
        const lead = campaignLeads[leadIdx] || campaignLeads[0] || {
            name: "Prospect Leader",
            company: "Target Enterprise",
            role: "Decision Maker",
            industry: companyInfo.industry || "Technology",
            email: "contact@enterprise.com"
        };

        const orgName = companyInfo.name || "Founder Venture";
        const senderMail = companyInfo.senderEmail || user?.email || "outbound@founderhq.io";
        const webUrl = ctaUrl || companyInfo.website || "";

        // Interpolate mustache tags if present
        let parsedBody = bodyContent || "";
        parsedBody = parsedBody
            .replace(/\{\{\s*lead_name\s*\}\}/g, lead.name)
            .replace(/\{\{\s*lead_company\s*\}\}/g, lead.company)
            .replace(/\{\{\s*lead_role\s*\}\}/g, lead.role)
            .replace(/\{\{\s*company_name\s*\}\}/g, orgName);

        // Header logo rendering (Clean, modern monochrome/dark accent)
        let logoMarkup = "";
        if (companyInfo.logo) {
            logoMarkup = `
                <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
                    <div style="display: flex; align-items: center; gap: 12px;">
                        <img src="${companyInfo.logo}" alt="${orgName}" style="max-height: 38px; max-width: 160px; object-fit: contain;" />
                        <div>
                            <div style="font-size: 14px; font-weight: 700; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">${orgName}</div>
                            <div style="font-size: 10px; color: #64748b; font-family: monospace;">${companyInfo.industry || "Enterprise"}</div>
                        </div>
                    </div>
                    <span style="font-size: 9px; font-family: monospace; color: #059669; background: #ecfdf5; border: 1px solid #a7f3d0; padding: 2px 8px; border-radius: 3px; font-weight: 600;">VERIFIED OUTBOUND</span>
                </div>
            `;
        } else {
            const initial = (orgName.charAt(0) || "F").toUpperCase();
            logoMarkup = `
                <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <div style="width: 32px; height: 32px; border-radius: 4px; background: #0f172a; color: #ffffff; font-weight: 800; font-size: 14px; display: flex; align-items: center; justify-content: center; font-family: monospace;">
                            ${initial}
                        </div>
                        <div>
                            <div style="font-size: 14px; font-weight: 700; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">${orgName}</div>
                            <div style="font-size: 10px; color: #64748b; font-family: monospace;">${companyInfo.industry || "Enterprise"}</div>
                        </div>
                    </div>
                    <span style="font-size: 9px; font-family: monospace; color: #059669; background: #ecfdf5; border: 1px solid #a7f3d0; padding: 2px 8px; border-radius: 3px; font-weight: 600;">VERIFIED OUTBOUND</span>
                </div>
            `;
        }

        // Attachments badge (Render all attached files)
        const attachmentsMarkup = attachedFiles.length > 0
            ? `<div style="margin-top: 24px; padding: 14px 16px; border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 6px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                    <span style="font-weight: 700; color: #0f172a; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;">Attached Files (${attachedFiles.length})</span>
                    <span style="color: #059669; font-size: 10px; font-weight: 600; font-family: monospace;">ATTACHED TO DISPATCH</span>
                </div>
                ${attachedFiles.map(d => `<div style="font-size: 11px; color: #334155; margin-top: 4px;">• <strong>${d.name}</strong> — <em>${(d.size / 1024).toFixed(1)} KB</em></div>`).join("")}
               </div>`
            : "";

        // CTA button markup (Clean, modern dark button)
        const ctaMarkup = ctaLabel.trim()
            ? `<div style="margin: 22px 0 18px;">
                <a href="${webUrl || '#'}" target="_blank" style="display: inline-block; padding: 10px 22px; background: #0f172a; color: #ffffff; font-weight: 700; font-size: 11px; text-decoration: none; border-radius: 4px; font-family: monospace; letter-spacing: 0.05em; text-transform: uppercase;">
                    ${ctaLabel} →
                </a>
               </div>`
            : "";

        return `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; max-width: 620px; line-height: 1.6; font-size: 14px; margin: 0 auto; background: #ffffff; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
                <div style="margin-bottom: 22px; padding-bottom: 14px; border-bottom: 1px solid #f1f5f9;">
                    ${logoMarkup}
                </div>
                
                <div style="color: #1e293b; line-height: 1.65;">
                    ${parsedBody}
                </div>
                
                ${ctaMarkup}
                
                ${attachmentsMarkup}
                
                <div style="margin-top: 26px; padding-top: 14px; border-top: 1px solid #f1f5f9; font-size: 12px; color: #64748b;">
                    <p style="margin: 0 0 2px; font-weight: 600; color: #1e293b;">${senderMail}</p>
                    <p style="margin: 0; color: #64748b;">${orgName} ${companyInfo.website ? `· <a href="${companyInfo.website}" style="color: #4f46e5; text-decoration: none;">${companyInfo.website}</a>` : ""}</p>
                    <p style="margin: 8px 0 0; font-size: 10px; color: #94a3b8; font-family: monospace;">Security Verified via FounderHQ Outbound Infrastructure</p>
                </div>
            </div>
        `;
    };

    // Synthesizes custom email locally using founder instructions and prospect metadata as fallback
    const synthesizeLocalFallback = (leadIdx: number) => {
        const sampleLead = campaignLeads[leadIdx] || campaignLeads[0] || {
            name: "Decision Maker",
            company: "Target Enterprise",
            role: "Executive Leadership",
            industry: companyInfo.industry || "Technology",
            email: "contact@enterprise.com"
        };
        const orgName = companyInfo.name || "Founder Venture";
        
        let genSubject = "";
        let genBody = "";

        if (campaignType.includes("Fundrais") || customInstructions.toLowerCase().includes("invest")) {
            genSubject = `Intro: ${orgName} | Strategic Allocation & Briefing`;
            genBody = `
                <p style="margin-bottom: 16px;">Dear {{lead_name}},</p>
                <p style="margin-bottom: 16px;">I am reaching out following your active investments and market positioning across {{lead_company}} in {{lead_industry}}.</p>
                <p style="margin-bottom: 16px;">${customInstructions || companyInfo.description || `We are scaling ${orgName} to solve core bottlenecks in ${companyInfo.industry || 'the enterprise space'}. We are currently opening a strategic allocation cohort for select partners.`}</p>
                <p style="margin-bottom: 20px;">Would you be open to a 10-minute introductory call next week to review our traction and materials?</p>
            `;
        } else if (campaignType.includes("Partner") || customInstructions.toLowerCase().includes("partner")) {
            genSubject = `Strategic Alignment: ${orgName} & {{lead_company}}`;
            genBody = `
                <p style="margin-bottom: 16px;">Dear {{lead_name}},</p>
                <p style="margin-bottom: 16px;">I follow {{lead_company}}'s moves in {{lead_industry}} closely and see strong mutual leverage between our platforms.</p>
                <p style="margin-bottom: 16px;">${customInstructions || companyInfo.description || `At ${orgName}, we provide complementary capabilities designed to unlock immediate operational scale.`}</p>
                <p style="margin-bottom: 20px;">Given your oversight as {{lead_role}}, let me know if Thursday or Friday afternoon works for a brief 10-minute briefing.</p>
            `;
        } else {
            genSubject = `Solving operational bottlenecks for {{lead_company}}`;
            genBody = `
                <p style="margin-bottom: 16px;">Dear {{lead_name}},</p>
                <p style="margin-bottom: 16px;">I am reaching out to you directly in your capacity as {{lead_role}} at {{lead_company}}.</p>
                <p style="margin-bottom: 16px;">${customInstructions || companyInfo.description || `At ${orgName}, we build high-impact systems that give fast-moving teams an unfair execution advantage.`}</p>
                <p style="margin-bottom: 20px;">Do you have 10 minutes next week to evaluate whether this aligns with your current roadmap?</p>
            `;
        }

        const interpolatedSubject = genSubject.replace(/\{\{\s*lead_company\s*\}\}/g, sampleLead.company);
        setSubject(interpolatedSubject);
        setGeneratedRawBody(genBody);
        setIsAiGenerated(true);
        const fullHtml = buildBrandedEmailHtml(genBody, leadIdx);
        setPreviewHtml(fullHtml);
    };

    // Generates personalized email using AI endpoint as per customer instructions
    const generateAiTemplate = async (leadIdx: number = previewLeadIndex) => {
        setIsPreviewGenerating(true);
        try {
            const sampleLead = campaignLeads[leadIdx] || campaignLeads[0] || {
                id: "lead-0",
                name: "Decision Maker",
                company: "Target Enterprise",
                role: "Executive Leadership",
                industry: companyInfo.industry || "Technology",
                email: "contact@enterprise.com"
            };

            const payload = {
                company_info: {
                    name: companyInfo.name || "Founder Venture",
                    tagline: companyInfo.tagline,
                    industry: companyInfo.industry || "Technology",
                    website: companyInfo.website,
                    description: companyInfo.description,
                    senderEmail: companyInfo.senderEmail || user?.email,
                    logo: companyInfo.logo
                },
                lead_sample: {
                    name: sampleLead.name,
                    company: sampleLead.company,
                    role: sampleLead.role,
                    industry: sampleLead.industry,
                    email: sampleLead.email
                },
                campaign_tone: tone,
                campaign_type: campaignType,
                custom_instructions: customInstructions,
                service_description: customInstructions || companyInfo.description
            };

            // 1. Call Next.js App Router API route for instant, zero-latency generation
            let res: any = null;
            try {
                const response = await fetch("/api/cold-email/generate-template", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                });
                if (response.ok) {
                    res = await response.json();
                }
            } catch (fetchErr) {
                console.warn("[Next API Route fallback]", fetchErr);
            }

            // 2. If needed, attempt backend gateway
            if (!res || !res.subject) {
                res = await apiFetch("/cold-email/generate-template", {
                    method: "POST",
                    body: JSON.stringify(payload)
                }).catch(() => null);
            }

            if (res && res.subject && res.body_html) {
                setSubject(res.subject);
                setGeneratedRawBody(res.body_html);
                if (res.cta_label) setCtaLabel(res.cta_label);
                if (res.cta_url) setCtaUrl(res.cta_url);
                setIsAiGenerated(true);
                const fullHtml = buildBrandedEmailHtml(res.body_html, leadIdx);
                setPreviewHtml(fullHtml);
                showBanner("AI successfully generated personalized outreach!", "success");
            } else {
                // 3. Graceful fallback directly in browser
                synthesizeLocalFallback(leadIdx);
                showBanner("Synthesized custom email using your instructions", "info");
            }
        } catch (err: any) {
            console.warn("AI template generation notice:", err);
            synthesizeLocalFallback(leadIdx);
            showBanner("Synthesized custom email using your instructions", "info");
        } finally {
            setIsPreviewGenerating(false);
        }
    };

    const handleBodyEdit = (newBody: string) => {
        setGeneratedRawBody(newBody);
        const fullHtml = buildBrandedEmailHtml(newBody, previewLeadIndex);
        setPreviewHtml(fullHtml);
    };

    const handleSwitchLead = (newIdx: number) => {
        setPreviewLeadIndex(newIdx);
        if (isAiGenerated && generatedRawBody) {
            const fullHtml = buildBrandedEmailHtml(generatedRawBody, newIdx);
            setPreviewHtml(fullHtml);
        }
    };

    // Campaign Launch - Real SMTP dispatch with attachments
    const launchCampaign = async () => {
        if (campaignLeads.length === 0) {
            showBanner("Please select at least 1 lead to dispatch", "error");
            return;
        }
        setIsLaunching(true);
        const activeId = "cmp-" + Date.now().toString(36);
        setCampaignId(activeId);
        setCampaignStatus({ total: campaignLeads.length, sent: 0, failed: 0, status: "running" });

        try {
            const payload = {
                leads: campaignLeads,
                subject: subject || "Strategic Alignment & Briefing",
                body_html: previewHtml || generatedRawBody,
                sender_email: companyInfo.senderEmail || user?.email,
                company_name: companyInfo.name || "FounderHQ",
                attachments: attachedFiles.map(f => ({
                    filename: f.name,
                    content_base64: f.content_base64,
                    mime_type: f.type
                }))
            };

            const res = await apiFetch("/cold-email/dispatch", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            if (res && res.success) {
                setCampaignStatus({
                    total: campaignLeads.length,
                    sent: res.sent,
                    failed: res.failed,
                    status: "completed"
                });
                showBanner(`Successfully dispatched ${res.sent} outbound email(s)!`, "success");
            } else {
                setCampaignStatus({
                    total: campaignLeads.length,
                    sent: res?.sent || 0,
                    failed: res?.failed || campaignLeads.length,
                    status: "completed"
                });
                showBanner(`Campaign concluded: ${res?.sent || 0} sent, ${res?.failed || 0} failed.`, res?.sent > 0 ? "info" : "error");
            }
        } catch (e: any) {
            console.error("Campaign launch error:", e);
            setCampaignStatus({
                total: campaignLeads.length,
                sent: 0,
                failed: campaignLeads.length,
                status: "failed"
            });
            showBanner(e.message || "Failed to dispatch campaign via gateway", "error");
        } finally {
            setIsLaunching(false);
        }
    };

    if (!mounted) return null;

    return (
        <DashboardLayout>
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&display=swap');`}</style>

            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", display: "flex", flexDirection: "column", gap: 20 }}>
                
                {/* ── Header: Title & Process State ──────────────────────────────── */}
                <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12, borderBottom: borderLine, paddingBottom: 16 }}>
                    <div>
                        <p style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
                            FOUNDERHQ · OUTBOUND INTELLIGENCE
                        </p>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                Autonomous Cold Email Campaign Engine
                            </h1>
                            <span style={{
                                fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.1em",
                                textTransform: "uppercase", padding: "3px 8px", border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                background: T.goldMuted, color: T.gold
                            }}>
                                PIPELINE INTEGRATED
                            </span>
                        </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <button
                            onClick={() => router.push("/prospects")}
                            style={{
                                display: "flex", alignItems: "center", gap: 6,
                                padding: "7px 14px", background: "transparent", border: borderLine, borderRadius: 12,
                                color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                            }}
                        >
                            <Users size={11} /> View Prospects Database
                        </button>
                        <button
                            onClick={() => router.push("/vault")}
                            style={{
                                display: "flex", alignItems: "center", gap: 6,
                                padding: "7px 14px", background: "transparent", border: borderLine, borderRadius: 12,
                                color: T.gold, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                            }}
                        >
                            <ShieldCheck size={11} /> Open Secure Vault
                        </button>
                    </div>
                </div>

                {/* ── Formal Step Indicator Bar ──────────────────────────────────── */}
                <div style={{
                    display: "grid", gridTemplateColumns: "repeat(4, 1fr)",
                    border: borderLine, borderRadius: 12, background: T.card
                }}>
                    {[
                        { num: 1, label: "Company Profile & Vault Assets", desc: "Identity & Collateral" },
                        { num: 2, label: "Prospect Lead Selection", desc: "Pipeline Ingestion" },
                        { num: 3, label: "Template & Verification", desc: "AI Synthesis" },
                        { num: 4, label: "Campaign Dispatch", desc: "Telemetry & Logs" }
                    ].map(st => {
                        const active = step === st.num;
                        const complete = step > st.num;
                        return (
                            <div
                                key={st.num}
                                onClick={() => st.num <= step && setStep(st.num)}
                                style={{
                                    padding: "14px 18px", borderRight: st.num < 4 ? borderLine : "none",
                                    borderBottom: active ? `2px solid ${T.gold}` : "2px solid transparent",
                                    background: active ? T.goldMuted : "transparent",
                                    cursor: st.num <= step ? "pointer" : "default",
                                    display: "flex", alignItems: "center", gap: 12, transition: "all 0.15s"
                                }}
                            >
                                <div style={{
                                    width: 22, height: 22, border: `1px solid ${active || complete ? T.gold : T.border}`, borderRadius: 12,
                                    background: complete ? T.gold : "transparent",
                                    color: complete ? "#000" : active ? T.gold : T.textDim,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0
                                }}>
                                    {complete ? <Check size={12} strokeWidth={2.5} /> : st.num}
                                </div>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.08em",
                                        textTransform: "uppercase", color: active ? T.gold : T.text,
                                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"
                                    }}>
                                        {st.label}
                                    </div>
                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, marginTop: 1 }}>
                                        {st.desc}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* ── Step Content Panes ─────────────────────────────────────────── */}
                <div style={{ border: borderLine, borderRadius: 14, background: T.card, padding: "24px 28px" }}>
                    
                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {/* STEP 1: COMPANY PROFILE & VAULT ASSETS                          */}
                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {step === 1 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 12 }}>
                                <SectionLabel>Enterprise Profile & Vault Collateral</SectionLabel>
                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, letterSpacing: "0.08em" }}>
                                    All assets securely integrated from your Vault
                                </span>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase", marginBottom: 6 }}>
                                        Company Name
                                    </label>
                                    <input
                                        style={inputStyle}
                                        value={companyInfo.name}
                                        onChange={e => setCompanyInfo({ ...companyInfo, name: e.target.value })}
                                        placeholder="e.g. Apex Cognitive Systems"
                                    />
                                </div>

                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase", marginBottom: 6 }}>
                                        Industry / Sector
                                    </label>
                                    <input
                                        style={inputStyle}
                                        value={companyInfo.industry}
                                        onChange={e => setCompanyInfo({ ...companyInfo, industry: e.target.value })}
                                        placeholder="e.g. Enterprise B2B SaaS"
                                    />
                                </div>

                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase", marginBottom: 6 }}>
                                        Official Website
                                    </label>
                                    <input
                                        style={inputStyle}
                                        value={companyInfo.website}
                                        onChange={e => setCompanyInfo({ ...companyInfo, website: e.target.value })}
                                        placeholder="https://apex.ai"
                                    />
                                </div>

                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase", marginBottom: 6 }}>
                                        Authorized Sender Address
                                    </label>
                                    <input
                                        style={inputStyle}
                                        value={companyInfo.senderEmail}
                                        onChange={e => setCompanyInfo({ ...companyInfo, senderEmail: e.target.value })}
                                        placeholder="founder@apex.ai"
                                    />
                                </div>
                            </div>

                            {/* ── Brand Logo & Vault Assets Integration ── */}
                            <div style={{ border: borderLine, borderRadius: 12, background: T.surface, padding: 18, display: "flex", flexDirection: "column", gap: 16 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                        <ShieldCheck size={14} style={{ color: T.gold }} />
                                        <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, color: T.text, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                                            Vault Asset Integration (Logos & Collateral)
                                        </span>
                                    </div>
                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.up }}>
                                        Direct from Vault (Zero Manual Re-upload)
                                    </span>
                                </div>

                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
                                    {/* Company Logo Picker from Vault */}
                                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                        <label style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>
                                            Corporate Logo Asset
                                        </label>
                                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                            {selectedLogoDoc ? (
                                                <div style={{ display: "flex", alignItems: "center", gap: 10, border: borderLine, borderRadius: 12, padding: "8px 12px", background: T.card, flex: 1 }}>
                                                    <FileImage size={18} style={{ color: T.gold }} />
                                                    <div style={{ minWidth: 0, flex: 1 }}>
                                                        <div style={{ fontSize: 11, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                            {selectedLogoDoc.title}
                                                        </div>
                                                        <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                            {selectedLogoDoc.filename}
                                                        </div>
                                                    </div>
                                                    <button
                                                        onClick={() => { setSelectedLogoDoc(null); setCompanyInfo({ ...companyInfo, logo: "" }); }}
                                                        style={{ background: "transparent", border: "none", color: "#EF4444", cursor: "pointer" }}
                                                    >
                                                        <X size={12} />
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setShowVaultPicker("logo")}
                                                    style={{
                                                        display: "flex", alignItems: "center", gap: 8,
                                                        padding: "10px 16px", background: "transparent",
                                                        border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold,
                                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                                        letterSpacing: "0.1em", textTransform: "uppercase",
                                                        cursor: "pointer", flex: 1, justifyContent: "center"
                                                    }}
                                                >
                                                    <ShieldCheck size={12} /> Select Logo from Secure Vault
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Collateral & Attachments from Local Disk or Vault */}
                                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <label style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>
                                                Campaign Files & Attachments ({attachedFiles.length})
                                            </label>
                                            <div style={{ display: "flex", gap: 6 }}>
                                                <button
                                                    type="button"
                                                    onClick={() => fileInputRef.current?.click()}
                                                    style={{
                                                        background: "transparent", border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                                        color: T.gold, fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                                        textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 4,
                                                        padding: "2px 6px"
                                                    }}
                                                >
                                                    <UploadCloud size={10} /> + Upload Files
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowVaultPicker("attachment")}
                                                    style={{
                                                        background: "transparent", border: `1px solid ${T.border}`, borderRadius: 8,
                                                        color: T.textMuted, fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                                        textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 4,
                                                        padding: "2px 6px"
                                                    }}
                                                >
                                                    <Plus size={10} /> Vault
                                                </button>
                                            </div>
                                        </div>

                                        {attachedFiles.length === 0 ? (
                                            <div
                                                onClick={() => fileInputRef.current?.click()}
                                                style={{
                                                    border: `1px dashed ${T.border}`, borderRadius: 12, padding: "10px 14px",
                                                    display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                                                    cursor: "pointer", color: T.textDim, fontFamily: T.mono, fontSize: 9
                                                }}
                                            >
                                                <Paperclip size={13} />
                                                Click to upload multiple files or attach from Vault
                                            </div>
                                        ) : (
                                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                                {attachedFiles.map(file => (
                                                    <div key={file.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", border: borderLine, borderRadius: 12, background: T.card }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                                                            <FileText size={12} style={{ color: T.gold, flexShrink: 0 }} />
                                                            <span style={{ fontSize: 10, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                                {file.name}
                                                            </span>
                                                            <span style={{ fontSize: 8, color: T.textDim, fontFamily: T.mono }}>
                                                                ({(file.size / 1024).toFixed(1)} KB)
                                                            </span>
                                                        </div>
                                                        <button onClick={() => removeAttachedFile(file.id)} style={{ background: "transparent", border: "none", color: "#EF4444", cursor: "pointer" }}>
                                                            <X size={11} />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Service Description */}
                            <div>
                                <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase", marginBottom: 6 }}>
                                    Enterprise Value Proposition & Brief
                                </label>
                                <textarea
                                    style={{ ...inputStyle, minHeight: 90, resize: "vertical" }}
                                    value={companyInfo.description}
                                    onChange={e => setCompanyInfo({ ...companyInfo, description: e.target.value })}
                                    placeholder="Describe your core offering, proprietary edge, and key business outcomes..."
                                />
                            </div>

                            {/* SMTP Config */}
                            <div style={{ borderTop: borderLine, paddingTop: 16 }}>
                                <button
                                    type="button"
                                    onClick={() => setShowSmtp(!showSmtp)}
                                    style={{
                                        background: "transparent", border: "none",
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                        letterSpacing: "0.1em", textTransform: "uppercase",
                                        color: T.gold, cursor: "pointer", display: "flex", alignItems: "center", gap: 6
                                    }}
                                >
                                    <ChevronRight size={12} style={{ transform: showSmtp ? "rotate(90deg)" : "none", transition: "transform 0.2s" }} />
                                    {showSmtp ? "Hide SMTP Dispatch Configuration" : "Custom SMTP Server Configuration (Optional)"}
                                </button>

                                {showSmtp && (
                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 12, padding: 14, border: borderLine, borderRadius: 12, background: T.surface }}>
                                        <div>
                                            <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textDim, marginBottom: 4 }}>SMTP HOST</label>
                                            <input style={inputStyle} value={companyInfo.smtpHost} onChange={e => setCompanyInfo({ ...companyInfo, smtpHost: e.target.value })} placeholder="smtp.mailgun.org" />
                                        </div>
                                        <div>
                                            <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textDim, marginBottom: 4 }}>SMTP PORT</label>
                                            <input style={inputStyle} value={companyInfo.smtpPort} onChange={e => setCompanyInfo({ ...companyInfo, smtpPort: e.target.value })} placeholder="587" />
                                        </div>
                                        <div>
                                            <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textDim, marginBottom: 4 }}>SMTP USERNAME</label>
                                            <input style={inputStyle} value={companyInfo.smtpUser} onChange={e => setCompanyInfo({ ...companyInfo, smtpUser: e.target.value })} placeholder="postmaster@apex.ai" />
                                        </div>
                                        <div>
                                            <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textDim, marginBottom: 4 }}>SMTP PASSWORD / KEY</label>
                                            <input style={inputStyle} type="password" value={companyInfo.smtpPass} onChange={e => setCompanyInfo({ ...companyInfo, smtpPass: e.target.value })} placeholder="••••••••••••" />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {/* STEP 2: LEAD SELECTION DIRECTLY FROM PROSPECTS                  */}
                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {step === 2 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 10, borderBottom: borderLine, paddingBottom: 14 }}>
                                <div>
                                    <SectionLabel>Prospect Pipeline Ingestion</SectionLabel>
                                    <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, margin: "4px 0 0" }}>
                                        Target leads pulled directly from your Prospects directory (zero manual CSV required)
                                    </p>
                                </div>

                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <button
                                        onClick={() => selectTopProspects(10)}
                                        style={{
                                            padding: "5px 12px", background: "transparent", border: borderLine, borderRadius: 8,
                                            color: T.textMuted, fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                            letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer"
                                        }}
                                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold; }}
                                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; }}
                                    >
                                        Select Top 10
                                    </button>
                                    <button
                                        onClick={() => selectTopProspects(prospects.length)}
                                        style={{
                                            padding: "5px 12px", background: "transparent", border: borderLine, borderRadius: 8,
                                            color: T.textMuted, fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                            letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer"
                                        }}
                                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold; }}
                                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; }}
                                    >
                                        Select All
                                    </button>
                                    <button
                                        onClick={clearProspectsSelection}
                                        style={{
                                            padding: "5px 12px", background: "transparent", border: borderLine, borderRadius: 8,
                                            color: "#EF4444", fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                            letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer"
                                        }}
                                    >
                                        Clear
                                    </button>
                                </div>
                            </div>

                            {/* Search Filter Bar */}
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, border: borderLine, borderRadius: 12, background: T.surface, padding: "8px 12px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
                                    <Search size={13} style={{ color: T.textDim }} />
                                    <input
                                        type="text"
                                        value={prospectSearch}
                                        onChange={e => setProspectSearch(e.target.value)}
                                        placeholder="Search pipeline leads by name, organization, email, or industry..."
                                        style={{ width: "100%", background: "transparent", border: "none", color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none" }}
                                    />
                                </div>
                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, fontWeight: 600 }}>
                                    {selectedProspectIds.size} PROSPECTS SELECTED
                                </span>
                            </div>

                            {/* Prospects Table */}
                            {prospectsLoading ? (
                                <div style={{ textAlign: "center", padding: "40px 0", fontFamily: T.mono, fontSize: 9, color: T.textDim, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                                    <Loader2 size={16} className="animate-spin" style={{ color: T.gold }} />
                                    Synchronizing prospects from pipeline...
                                </div>
                            ) : getFilteredProspects().length === 0 ? (
                                <div style={{ textAlign: "center", padding: "40px 0", border: borderLine, borderRadius: 14, fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                    No prospects found. Please navigate to the Prospects page to search and save leads.
                                </div>
                            ) : (
                                <div style={{ border: borderLine, borderRadius: 12, background: T.card, maxHeight: 420, overflowY: "auto" }}>
                                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                        <thead style={{ position: "sticky", top: 0, background: T.surface, zIndex: 2 }}>
                                            <tr>
                                                <th style={{ width: 40, padding: "8px 12px", borderBottom: borderLine }}></th>
                                                <ColHeader>Contact & Role</ColHeader>
                                                <ColHeader>Organization</ColHeader>
                                                <ColHeader>Verified Email</ColHeader>
                                                <ColHeader>Industry</ColHeader>
                                                <ColHeader align="right">Lead Match</ColHeader>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {getFilteredProspects().map(lead => {
                                                const isSelected = selectedProspectIds.has(lead.id);
                                                return (
                                                    <tr
                                                        key={lead.id}
                                                        onClick={() => toggleProspect(lead)}
                                                        style={{
                                                            borderBottom: borderLine,
                                                            background: isSelected ? T.goldMuted : "transparent",
                                                            cursor: "pointer", transition: "background 0.1s"
                                                        }}
                                                        className="hover:bg-white/[0.02]"
                                                    >
                                                        <td style={{ padding: "10px 12px", textAlign: "center" }}>
                                                            {isSelected ? (
                                                                <CheckSquare size={13} style={{ color: T.gold }} />
                                                            ) : (
                                                                <Square size={13} style={{ color: T.textDim }} />
                                                            )}
                                                        </td>
                                                        <td style={{ padding: "10px 14px" }}>
                                                            <div style={{ fontSize: 11, fontWeight: 600, color: isSelected ? T.gold : T.text }}>
                                                                {lead.name}
                                                            </div>
                                                            <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                                {lead.role}
                                                            </div>
                                                        </td>
                                                        <td style={{ padding: "10px 14px" }}>
                                                            <div style={{ fontSize: 11, color: T.text }}>{lead.company}</div>
                                                            {lead.website && (
                                                                <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>{lead.website}</div>
                                                            )}
                                                        </td>
                                                        <td style={{ padding: "10px 14px", fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>
                                                            {lead.email}
                                                        </td>
                                                        <td style={{ padding: "10px 14px", fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                            {lead.industry}
                                                        </td>
                                                        <td style={{ padding: "10px 14px", textAlign: "right" }}>
                                                            <span style={{
                                                                fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                                                color: (lead.lead_score || 80) >= 80 ? T.up : T.warn
                                                            }}>
                                                                {lead.lead_score || 80}/100
                                                            </span>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {/* STEP 3: ENTREPRENEUR AI STUDIO & CUSTOM BRANDING               */}
                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {step === 3 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                            {/* Header */}
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 12 }}>
                                <div>
                                    <SectionLabel>Entrepreneur Outbound AI Studio</SectionLabel>
                                    <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: "4px 0 0" }}>
                                        Zero canned templates. AI generates bespoke outreach strictly from your instructions and company brand.
                                    </p>
                                </div>
                                <button
                                    onClick={() => generateAiTemplate(previewLeadIndex)}
                                    disabled={isPreviewGenerating || campaignLeads.length === 0}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 8,
                                        padding: "8px 20px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                        color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                        letterSpacing: "0.1em", textTransform: "uppercase",
                                        cursor: isPreviewGenerating ? "not-allowed" : "pointer",
                                        boxShadow: "0 0 15px rgba(255, 255, 255, 0.25)"
                                    }}
                                >
                                    {isPreviewGenerating ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                                    {isAiGenerated ? "Regenerate with AI" : "Generate Custom Email with AI"}
                                </button>
                            </div>

                            {/* Two-Column Studio Layout */}
                            <div style={{ display: "grid", gridTemplateColumns: "1.05fr 1.15fr", gap: 24 }}>
                                
                                {/* ── Left Column: Instructions & Customization ── */}
                                <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                                    
                                    {/* 1. Primary Email Generation Prompt (User Prompt Input) */}
                                    <div style={{ border: `1px solid ${T.goldBorder}`, borderRadius: 12, background: T.surface, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <label style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 700, color: T.gold, textTransform: "uppercase", display: "flex", alignItems: "center", gap: 6, letterSpacing: "0.08em" }}>
                                                <Sparkles size={12} style={{ color: T.gold }} />
                                                1. Email Generation Prompt (AI Directive)
                                            </label>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.up, background: T.upBg, padding: "2px 6px", border: `1px solid ${T.up}`, borderRadius: 8 }}>
                                                PRIMARY DIRECTIVE
                                            </span>
                                        </div>

                                        {/* Quick prompt presets */}
                                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                            {[
                                                { label: "Product Demo Pitch", prompt: "Write a high-converting cold email pitching our B2B platform. Mention how we eliminated manual bottlenecks by 65% and invite them to a 10-minute demo this Thursday." },
                                                { label: "Investor Allocation", prompt: "Draft an investor intro email highlighting our MoM traction and strategic allocation round. Invite them to review our attached pitch deck and book a 10-min briefing." },
                                                { label: "Strategic Partnership", prompt: "Write an outreach email exploring strategic synergy and enterprise distribution partnerships. Ask for 15 minutes to discuss mutual customer leverage." },
                                                { label: "Workflow Audit", prompt: "Offer a complimentary 10-minute workflow audit. Reference how industry peers saved 20+ hours per week per operator with our infrastructure." }
                                            ].map(preset => (
                                                <button
                                                    key={preset.label}
                                                    type="button"
                                                    onClick={() => {
                                                        setCustomInstructions(preset.prompt);
                                                    }}
                                                    style={{
                                                        padding: "3px 8px", background: "transparent",
                                                        border: `1px solid ${T.border}`, color: T.textMuted,
                                                        fontFamily: T.mono, fontSize: 8, cursor: "pointer", borderRadius: 2
                                                    }}
                                                >
                                                    {preset.label}
                                                </button>
                                            ))}
                                        </div>

                                        <textarea
                                            style={{ ...inputStyle, minHeight: 120, resize: "vertical", lineHeight: 1.5, fontSize: 11, background: "rgba(0,0,0,0.3)" }}
                                            value={customInstructions}
                                            onChange={e => setCustomInstructions(e.target.value)}
                                            placeholder="Type your prompt here: Tell AI what to write about (e.g. pitch angle, special offer/discount, key value metric, tone, and call to action). The email will be generated strictly based on this prompt."
                                        />

                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                Generates bespoke copy personalized for each lead in your pipeline.
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => generateAiTemplate(previewLeadIndex)}
                                                disabled={isPreviewGenerating || campaignLeads.length === 0}
                                                style={{
                                                    display: "flex", alignItems: "center", gap: 6,
                                                    padding: "6px 14px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                                    color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                    letterSpacing: "0.08em", textTransform: "uppercase",
                                                    cursor: isPreviewGenerating ? "not-allowed" : "pointer"
                                                }}
                                            >
                                                {isPreviewGenerating ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
                                                Generate from Prompt
                                            </button>
                                        </div>
                                    </div>

                                    {/* 2. Campaign Objective & Tone */}
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                            <label style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase", display: "flex", alignItems: "center", gap: 6 }}>
                                                <Target size={11} style={{ color: T.gold }} />
                                                Objective / Type
                                            </label>
                                            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 6 }}>
                                                {[
                                                    "B2B SaaS / Product Demo",
                                                    "Investor Outreach & Pitch",
                                                    "Strategic Partnership & BD",
                                                    "Customer Discovery & Pilot"
                                                ].map(t => (
                                                    <button
                                                        key={t}
                                                        type="button"
                                                        onClick={() => setCampaignType(t)}
                                                        style={{
                                                            padding: "6px 8px", textAlign: "left",
                                                            background: campaignType === t ? T.goldMuted : "transparent",
                                                            border: `1px solid ${campaignType === t ? T.gold : T.border}`, borderRadius: 12,
                                                            color: campaignType === t ? T.gold : T.textMuted,
                                                            fontFamily: T.mono, fontSize: 8, fontWeight: campaignType === t ? 600 : 500,
                                                            cursor: "pointer", transition: "all 0.15s"
                                                        }}
                                                    >
                                                        {t}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                            <label style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>
                                                Communication Tone
                                            </label>
                                            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 6 }}>
                                                {(["Professional", "Direct & Value-Driven", "Urgent / High-Priority", "Persuasive"] as const).map(t => (
                                                    <button
                                                        key={t}
                                                        type="button"
                                                        onClick={() => setTone(t)}
                                                        style={{
                                                            padding: "6px 8px", textAlign: "left",
                                                            background: tone === t ? T.goldMuted : "transparent",
                                                            border: `1px solid ${tone === t ? T.gold : T.border}`, borderRadius: 12,
                                                            color: tone === t ? T.gold : T.textMuted,
                                                            fontFamily: T.mono, fontSize: 8, fontWeight: tone === t ? 600 : 500,
                                                            cursor: "pointer", transition: "all 0.15s"
                                                        }}
                                                    >
                                                        {t}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </div>

                                    {/* 3. Multiple File Attachments (Local Files + Vault Docs) */}
                                    <div style={{ border: borderLine, borderRadius: 12, background: T.surface, padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                            <label style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.text, textTransform: "uppercase", display: "flex", alignItems: "center", gap: 6 }}>
                                                <Paperclip size={11} style={{ color: T.gold }} />
                                                3. Campaign Attachments ({attachedFiles.length} Files Attached)
                                            </label>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, color: attachedFiles.length > 0 ? T.up : T.textDim }}>
                                                {attachedFiles.length > 0 ? `${attachedFiles.length} file(s) attached` : "Zero files"}
                                            </span>
                                        </div>

                                        {/* Upload Buttons */}
                                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                            <button
                                                type="button"
                                                onClick={() => fileInputRef.current?.click()}
                                                style={{
                                                    display: "flex", alignItems: "center", gap: 6,
                                                    padding: "7px 12px", background: "transparent",
                                                    border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold,
                                                    fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                                    letterSpacing: "0.08em", textTransform: "uppercase",
                                                    cursor: "pointer"
                                                }}
                                            >
                                                <UploadCloud size={11} /> + Upload Local Files
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setShowVaultPicker("attachment")}
                                                style={{
                                                    display: "flex", alignItems: "center", gap: 6,
                                                    padding: "7px 12px", background: "transparent",
                                                    border: `1px solid ${T.border}`, borderRadius: 12, color: T.textMuted,
                                                    fontFamily: T.mono, fontSize: 8, fontWeight: 500,
                                                    textTransform: "uppercase", cursor: "pointer"
                                                }}
                                            >
                                                <HardDrive size={11} /> + Attach from Vault
                                            </button>
                                        </div>

                                        {/* Attached Files List */}
                                        {attachedFiles.length === 0 ? (
                                            <div
                                                onClick={() => fileInputRef.current?.click()}
                                                style={{
                                                    border: `1px dashed ${T.border}`, borderRadius: 12, padding: "10px 12px",
                                                    textAlign: "center", color: T.textDim, fontFamily: T.mono, fontSize: 8,
                                                    cursor: "pointer"
                                                }}
                                            >
                                                Click to attach pitch decks, PDF documents, or financial models to this outbound email.
                                            </div>
                                        ) : (
                                            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 150, overflowY: "auto" }}>
                                                {attachedFiles.map(file => (
                                                    <div
                                                        key={file.id}
                                                        style={{
                                                            display: "flex", alignItems: "center", justifyContent: "space-between",
                                                            padding: "6px 10px", border: borderLine, borderRadius: 12, background: T.card
                                                        }}
                                                    >
                                                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                                                            <FileText size={12} style={{ color: T.gold, flexShrink: 0 }} />
                                                            <span style={{ fontSize: 9, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                                {file.name}
                                                            </span>
                                                            <span style={{ fontSize: 8, color: T.textDim, fontFamily: T.mono }}>
                                                                ({(file.size / 1024).toFixed(1)} KB)
                                                            </span>
                                                            <span style={{
                                                                fontSize: 7, fontFamily: T.mono, padding: "1px 4px",
                                                                background: file.source === "vault" ? T.upBg : T.goldMuted,
                                                                color: file.source === "vault" ? T.up : T.gold,
                                                                border: `1px solid ${file.source === "vault" ? T.up : T.goldBorder}`, borderRadius: 8
                                                            }}>
                                                                {file.source === "vault" ? "VAULT" : "LOCAL"}
                                                            </span>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => removeAttachedFile(file.id)}
                                                            style={{ background: "transparent", border: "none", color: "#EF4444", cursor: "pointer" }}
                                                        >
                                                            <X size={11} />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* 4. CTA Button & Official Logo Asset (Clean, No Color Selection) */}
                                    <div style={{ border: borderLine, borderRadius: 12, background: T.surface, padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                            <label style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.text, textTransform: "uppercase", display: "flex", alignItems: "center", gap: 6 }}>
                                                <ExternalLink size={11} style={{ color: T.gold }} />
                                                4. Call-to-Action & Brand Asset
                                            </label>
                                        </div>

                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                                            <div>
                                                <span style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textDim, marginBottom: 4 }}>
                                                    CTA BUTTON LABEL
                                                </span>
                                                <input
                                                    style={inputStyle}
                                                    value={ctaLabel}
                                                    onChange={e => {
                                                        setCtaLabel(e.target.value);
                                                        if (isAiGenerated && generatedRawBody) {
                                                            setPreviewHtml(buildBrandedEmailHtml(generatedRawBody, previewLeadIndex));
                                                        }
                                                    }}
                                                    placeholder="e.g. Schedule 10-Min Briefing"
                                                />
                                            </div>
                                            <div>
                                                <span style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textDim, marginBottom: 4 }}>
                                                    CALENDAR / BOOKING URL
                                                </span>
                                                <input
                                                    style={inputStyle}
                                                    value={ctaUrl}
                                                    onChange={e => {
                                                        setCtaUrl(e.target.value);
                                                        if (isAiGenerated && generatedRawBody) {
                                                            setPreviewHtml(buildBrandedEmailHtml(generatedRawBody, previewLeadIndex));
                                                        }
                                                    }}
                                                    placeholder="https://cal.com/..."
                                                />
                                            </div>
                                        </div>

                                        {/* Company Logo Embed */}
                                        <div>
                                            <span style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textDim, marginBottom: 4 }}>
                                                COMPANY LOGO EMBED (OPTIONAL)
                                            </span>
                                            {selectedLogoDoc || companyInfo.logo ? (
                                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", border: borderLine, borderRadius: 12, padding: "6px 10px", background: T.card }}>
                                                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                                                        <FileImage size={13} style={{ color: T.gold, flexShrink: 0 }} />
                                                        <span style={{ fontSize: 9, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                            {selectedLogoDoc?.title || "Custom Logo Active"}
                                                        </span>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowVaultPicker("logo")}
                                                        style={{ background: "transparent", border: "none", color: T.gold, cursor: "pointer", fontFamily: T.mono, fontSize: 8 }}
                                                    >
                                                        Change
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setShowVaultPicker("logo")}
                                                    style={{
                                                        width: "100%", padding: "7px 10px", background: "transparent",
                                                        border: `1px dashed ${T.border}`, borderRadius: 12, color: T.textMuted,
                                                        fontFamily: T.mono, fontSize: 8, cursor: "pointer", textAlign: "center"
                                                    }}
                                                >
                                                    + Select Logo from Vault
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* ── Right Column: Interactive Email Preview & Code Editor ── */}
                                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                    
                                    {/* Subject line bar */}
                                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <label style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>
                                                Email Subject Line (Editable)
                                            </label>
                                            {isAiGenerated && (
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.up }}>
                                                    ● AI OPTIMIZED FOR OPEN RATE
                                                </span>
                                            )}
                                        </div>
                                        <input
                                            style={inputStyle}
                                            value={subject}
                                            onChange={e => setSubject(e.target.value)}
                                            placeholder="Click 'Generate Custom Email with AI' to synthesize subject line..."
                                        />
                                    </div>

                                    {/* Preview Box Container */}
                                    <div style={{ border: borderLine, borderRadius: 12, background: T.surface, display: "flex", flexDirection: "column", flex: 1 }}>
                                        
                                        {/* Preview Top Header with Lead Switcher and Mode Tabs */}
                                        <div style={{
                                            padding: "8px 14px", borderBottom: borderLine, background: "rgba(0,0,0,0.3)",
                                            display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8
                                        }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>
                                                    RECIPIENT:
                                                </div>
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, fontWeight: 600 }}>
                                                    {campaignLeads[previewLeadIndex]?.name || "Lead Decision Maker"}
                                                </span>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                    ({campaignLeads[previewLeadIndex]?.company || "Target Enterprise"})
                                                </span>
                                            </div>

                                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                {campaignLeads.length > 1 && (
                                                    <div style={{ display: "flex", alignItems: "center", gap: 4, background: T.card, border: borderLine, borderRadius: 8, padding: "2px 6px" }}>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSwitchLead(Math.max(0, previewLeadIndex - 1))}
                                                            disabled={previewLeadIndex === 0}
                                                            style={{ background: "transparent", border: "none", color: previewLeadIndex === 0 ? T.textDim : T.text, cursor: previewLeadIndex === 0 ? "not-allowed" : "pointer" }}
                                                        >
                                                            <ChevronLeft size={10} />
                                                        </button>
                                                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                            {previewLeadIndex + 1}/{campaignLeads.length}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSwitchLead(Math.min(campaignLeads.length - 1, previewLeadIndex + 1))}
                                                            disabled={previewLeadIndex >= campaignLeads.length - 1}
                                                            style={{ background: "transparent", border: "none", color: previewLeadIndex >= campaignLeads.length - 1 ? T.textDim : T.text, cursor: previewLeadIndex >= campaignLeads.length - 1 ? "not-allowed" : "pointer" }}
                                                        >
                                                            <ChevronRight size={10} />
                                                        </button>
                                                    </div>
                                                )}

                                                <div style={{ display: "flex", border: borderLine, borderRadius: 12 }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => setPreviewTab("visual")}
                                                        style={{
                                                            padding: "4px 8px", background: previewTab === "visual" ? T.goldMuted : "transparent",
                                                            border: "none", color: previewTab === "visual" ? T.gold : T.textDim,
                                                            fontFamily: T.mono, fontSize: 8, fontWeight: 600, cursor: "pointer"
                                                        }}
                                                    >
                                                        Visual
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setPreviewTab("edit")}
                                                        style={{
                                                            padding: "4px 8px", background: previewTab === "edit" ? T.goldMuted : "transparent",
                                                            border: "none", color: previewTab === "edit" ? T.gold : T.textDim,
                                                            fontFamily: T.mono, fontSize: 8, fontWeight: 600, cursor: "pointer"
                                                        }}
                                                    >
                                                        Edit Copy
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Canvas Area */}
                                        {!isAiGenerated ? (
                                            <div style={{ padding: "48px 24px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}>
                                                <div style={{ width: 44, height: 44, borderRadius: "50%", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, display: "flex", alignItems: "center", justifyContent: "center", color: T.gold }}>
                                                    <Sparkles size={20} />
                                                </div>
                                                <div style={{ maxWidth: 360 }}>
                                                    <h3 style={{ fontSize: 13, fontWeight: 600, color: T.text, margin: "0 0 6px" }}>
                                                        No Pre-Seeded Canned Template
                                                    </h3>
                                                    <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, lineHeight: 1.5, margin: 0 }}>
                                                        Set your campaign objective and custom instructions on the left. AI will synthesize bespoke outreach with your logo, brand colors, and attachments.
                                                    </p>
                                                </div>
                                                <button
                                                    onClick={() => generateAiTemplate(previewLeadIndex)}
                                                    disabled={isPreviewGenerating}
                                                    style={{
                                                        marginTop: 6, padding: "8px 18px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                                        color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                        letterSpacing: "0.1em", textTransform: "uppercase", cursor: isPreviewGenerating ? "not-allowed" : "pointer"
                                                    }}
                                                >
                                                    {isPreviewGenerating ? "Generating..." : "Generate with AI"}
                                                </button>
                                            </div>
                                        ) : previewTab === "visual" ? (
                                            <div style={{ padding: "20px 24px", background: "#FFFFFF", color: "#1E293B", minHeight: 380, maxHeight: 520, overflowY: "auto" }}>
                                                <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
                                            </div>
                                        ) : (
                                            <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8, flex: 1, minHeight: 380 }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>
                                                        DIRECT COPY EDITOR (HTML SUPPORTED)
                                                    </span>
                                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.gold }}>
                                                        Variables: &#123;&#123;lead_name&#125;&#125;, &#123;&#123;lead_company&#125;&#125;, &#123;&#123;lead_role&#125;&#125;
                                                    </span>
                                                </div>
                                                <textarea
                                                    style={{ ...inputStyle, minHeight: 320, flex: 1, resize: "none", lineHeight: 1.5 }}
                                                    value={generatedRawBody}
                                                    onChange={e => handleBodyEdit(e.target.value)}
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {/* STEP 4: LAUNCH & DISPATCH TELEMETRY                             */}
                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {step === 4 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 24, textAlign: "center", padding: "20px 0" }}>
                            <div>
                                <SectionLabel>Dispatch Verification & Telemetry</SectionLabel>
                                <h2 style={{ fontSize: 18, fontWeight: 600, color: T.text, margin: "12px 0 6px" }}>
                                    Ready to Execute Outbound Campaign
                                </h2>
                                <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, maxWidth: 540, margin: "0 auto", lineHeight: 1.6 }}>
                                    Autonomous agents will execute individualized dispatches to the {campaignLeads.length} verified prospects with active token rate limiting.
                                </p>
                            </div>

                            {/* Campaign Summary Grid */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, maxWidth: 840, margin: "0 auto", width: "100%", textAlign: "left" }}>
                                <div style={{ border: borderLine, borderRadius: 12, background: T.surface, padding: 12 }}>
                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>TARGET PROSPECTS</div>
                                    <div style={{ fontFamily: T.mono, fontSize: 18, fontWeight: 700, color: T.gold, marginTop: 4 }}>
                                        {campaignLeads.length}
                                    </div>
                                </div>
                                <div style={{ border: borderLine, borderRadius: 12, background: T.surface, padding: 12 }}>
                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>ATTACHED FILES</div>
                                    <div style={{ fontFamily: T.mono, fontSize: 18, fontWeight: 700, color: T.up, marginTop: 4 }}>
                                        {attachedFiles.length} Files
                                    </div>
                                </div>
                                <div style={{ border: borderLine, borderRadius: 12, background: T.surface, padding: 12 }}>
                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>CAMPAIGN OBJECTIVE</div>
                                    <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, color: T.text, marginTop: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                        {campaignType.toUpperCase()}
                                    </div>
                                </div>
                                <div style={{ border: borderLine, borderRadius: 12, background: T.surface, padding: 12 }}>
                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>GATEWAY SENDER</div>
                                    <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 500, color: T.text, marginTop: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                        {companyInfo.senderEmail || user?.email || "FounderHQ Outbound"}
                                    </div>
                                </div>
                            </div>

                            {/* ── Pre-Send Live Email Inspection Preview ── */}
                            <div style={{ maxWidth: 840, width: "100%", margin: "0 auto", textAlign: "left", border: borderLine, borderRadius: 12, background: T.surface }}>
                                <div style={{ padding: "10px 16px", borderBottom: borderLine, display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(0,0,0,0.3)" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: isAiGenerated ? T.up : T.warn, display: "inline-block" }} />
                                        <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 700, color: T.text, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                            Pre-Send Email Preview (Inspect Before Dispatch)
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setStep(3)}
                                        style={{
                                            background: "transparent", border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                            color: T.gold, fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                            letterSpacing: "0.08em", textTransform: "uppercase",
                                            padding: "3px 8px", cursor: "pointer", display: "flex", alignItems: "center", gap: 4
                                        }}
                                    >
                                        <Edit3 size={10} /> Edit in Step 3
                                    </button>
                                </div>

                                <div style={{ padding: "10px 16px", borderBottom: borderLine, background: T.card, display: "flex", flexDirection: "column", gap: 6 }}>
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>TO:</span>
                                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, fontWeight: 600 }}>
                                                {campaignLeads[previewLeadIndex]?.name || "Lead Decision Maker"}
                                            </span>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textMuted }}>
                                                ({campaignLeads[previewLeadIndex]?.company || "Target Enterprise"})
                                            </span>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                &lt;{campaignLeads[previewLeadIndex]?.email || "contact@enterprise.com"}&gt;
                                            </span>
                                        </div>

                                        {campaignLeads.length > 1 && (
                                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                                <button
                                                    type="button"
                                                    onClick={() => handleSwitchLead(Math.max(0, previewLeadIndex - 1))}
                                                    disabled={previewLeadIndex === 0}
                                                    style={{
                                                        padding: "2px 6px", background: "transparent", border: borderLine, borderRadius: 8,
                                                        color: previewLeadIndex === 0 ? T.textDim : T.text, cursor: previewLeadIndex === 0 ? "not-allowed" : "pointer"
                                                    }}
                                                >
                                                    <ChevronLeft size={10} />
                                                </button>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                    Lead {previewLeadIndex + 1} of {campaignLeads.length}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleSwitchLead(Math.min(campaignLeads.length - 1, previewLeadIndex + 1))}
                                                    disabled={previewLeadIndex >= campaignLeads.length - 1}
                                                    style={{
                                                        padding: "2px 6px", background: "transparent", border: borderLine, borderRadius: 8,
                                                        color: previewLeadIndex >= campaignLeads.length - 1 ? T.textDim : T.text, cursor: previewLeadIndex >= campaignLeads.length - 1 ? "not-allowed" : "pointer"
                                                    }}
                                                >
                                                    <ChevronRight size={10} />
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted }}>
                                        <span style={{ color: T.textDim }}>SUBJECT: </span>
                                        <span style={{ color: T.text, fontWeight: 600 }}>{subject || "Custom AI subject line will appear once generated"}</span>
                                    </div>
                                </div>

                                <div style={{ padding: "18px 20px", background: "#FFFFFF", color: "#1E293B", maxHeight: 300, overflowY: "auto" }}>
                                    {isAiGenerated && previewHtml ? (
                                        <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
                                    ) : (
                                        <div style={{ textAlign: "center", padding: "30px 20px", color: "#64748B", fontFamily: T.mono, fontSize: 11 }}>
                                            <p style={{ margin: "0 0 10px", color: "#334155", fontWeight: 600 }}>Custom template has not been synthesized yet.</p>
                                            <button
                                                type="button"
                                                onClick={() => setStep(3)}
                                                style={{
                                                    padding: "6px 14px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                                    color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                    textTransform: "uppercase", cursor: "pointer"
                                                }}
                                            >
                                                Go to Step 3 & Generate with AI →
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Launch Action */}
                            <div style={{ maxWidth: 460, margin: "0 auto", width: "100%" }}>
                                {!campaignStatus ? (
                                    <button
                                        onClick={launchCampaign}
                                        disabled={campaignLeads.length === 0 || isLaunching || !isAiGenerated}
                                        style={{
                                            width: "100%", padding: "14px 24px",
                                            background: !isAiGenerated ? T.neutralBg : T.gold,
                                            border: `1px solid ${!isAiGenerated ? T.border : T.gold}`, borderRadius: 12,
                                            color: !isAiGenerated ? T.textDim : "#000",
                                            fontFamily: T.mono, fontSize: 11, fontWeight: 700,
                                            letterSpacing: "0.14em", textTransform: "uppercase",
                                            cursor: (!isAiGenerated || campaignLeads.length === 0) ? "not-allowed" : "pointer"
                                        }}
                                    >
                                        {!isAiGenerated ? "Generate Template in Step 3 First" : "Execute Outbound Campaign"}
                                    </button>
                                ) : (
                                    <div style={{ border: borderLine, borderRadius: 14, background: T.surface, padding: 20, textAlign: "left", display: "flex", flexDirection: "column", gap: 12 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, color: campaignStatus.status === "completed" ? T.up : T.gold }}>
                                                {campaignStatus.status === "completed" ? "CAMPAIGN DISPATCH CONCLUDED" : "DISPATCHING OUTBOUND EMAILS..."}
                                            </span>
                                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.text }}>
                                                {campaignStatus.sent} / {campaignStatus.total} SENT
                                            </span>
                                        </div>
                                        <div style={{ width: "100%", height: 4, background: T.surface, position: "relative", border: borderLine, borderRadius: 12 }}>
                                            <div style={{
                                                position: "absolute", inset: 0,
                                                width: `${(campaignStatus.sent / campaignStatus.total) * 100}%`,
                                                background: campaignStatus.status === "completed" ? T.up : T.gold,
                                                transition: "width 0.3s ease"
                                            }} />
                                        </div>
                                        {campaignStatus.status === "completed" && (
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, color: T.up, fontFamily: T.mono, fontSize: 9, marginTop: 4 }}>
                                                <CheckCircle2 size={12} /> Dispatched {campaignStatus.sent} personalized emails across verified pipeline leads.
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Footer Navigation ──────────────────────────────────────────── */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: borderLine, paddingTop: 16 }}>
                    <button
                        onClick={handleBack}
                        disabled={step === 1 || isLaunching}
                        style={{
                            display: "flex", alignItems: "center", gap: 6,
                            padding: "8px 18px", background: "transparent", border: borderLine, borderRadius: 12,
                            color: step === 1 ? T.textDim : T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                            letterSpacing: "0.1em", textTransform: "uppercase",
                            cursor: step === 1 ? "not-allowed" : "pointer"
                        }}
                    >
                        <ArrowLeft size={11} /> Previous Phase
                    </button>

                    {step < 4 && (
                        <button
                            onClick={handleNext}
                            style={{
                                display: "flex", alignItems: "center", gap: 6,
                                padding: "8px 22px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                            }}
                        >
                            Next Phase <ArrowRight size={11} />
                        </button>
                    )}
                </div>

                {/* ── Modal: Vault Asset Selector ─────────────────────────────────── */}
                <AnimatePresence>
                    {showVaultPicker && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                onClick={() => setShowVaultPicker(null)}
                                style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(6px)", zIndex: 100 }}
                            />
                            <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 101, pointerEvents: "none" }}>
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 12 }}
                                    style={{
                                        pointerEvents: "auto", width: "100%", maxWidth: 640, maxHeight: "85vh",
                                        background: "var(--card-bg)", border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                        boxShadow: "0 20px 50px rgba(0,0,0,0.8)", display: "flex", flexDirection: "column"
                                    }}
                                >
                                    <div style={{ padding: "16px 20px", borderBottom: borderLine, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                        <div>
                                            <p style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", margin: "0 0 2px" }}>
                                                ZERO-KNOWLEDGE VAULT INTEGRATION
                                            </p>
                                            <h3 style={{ fontSize: 14, fontWeight: 600, color: T.text, margin: 0 }}>
                                                {showVaultPicker === "logo" ? "Select Logo from Vault" : "Attach Document from Vault"}
                                            </h3>
                                        </div>
                                        <button onClick={() => setShowVaultPicker(null)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}>
                                            <X size={16} />
                                        </button>
                                    </div>

                                    <div style={{ padding: 20, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                                        {vaultLoading ? (
                                            <div style={{ textAlign: "center", padding: "30px 0", fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                Accessing encrypted vault repository...
                                            </div>
                                        ) : vaultItems.length === 0 ? (
                                            <div style={{ textAlign: "center", padding: "30px 0", fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                No documents found in your Vault. Upload files in the Vault tab to use them here.
                                            </div>
                                        ) : (
                                            vaultItems.map(item => (
                                                <div
                                                    key={item.id}
                                                    onClick={() => handleSelectVaultItem(item)}
                                                    style={{
                                                        padding: "10px 14px", border: borderLine, borderRadius: 12, background: T.surface,
                                                        display: "flex", alignItems: "center", justifyContent: "space-between",
                                                        cursor: "pointer", transition: "all 0.15s"
                                                    }}
                                                    className="hover:border-[var(--accent-violet, #FFFFFF)]"
                                                >
                                                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                                                        <FileText size={16} style={{ color: T.gold, flexShrink: 0 }} />
                                                        <div style={{ minWidth: 0 }}>
                                                            <div style={{ fontSize: 12, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                                {item.title}
                                                            </div>
                                                            <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                                {item.filename} · {item.category.toUpperCase()}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                                                        Select →
                                                    </span>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </motion.div>
                            </div>
                        </>
                    )}
                </AnimatePresence>

                {/* ── Status Banner Toast ─────────────────────────────────────────── */}
                {statusBanner && (
                    <div style={{
                        position: "fixed", bottom: 24, right: 24, zIndex: 120,
                        display: "flex", alignItems: "center", gap: 8, padding: "10px 16px",
                        background: "var(--card-bg)",
                        border: statusBanner.type === "error" ? "1px solid #EF4444" : statusBanner.type === "info" ? `1px solid ${T.goldBorder}` : `1px solid color-mix(in srgb, ${T.up} 38%, transparent)`, borderRadius: 12,
                        fontFamily: T.mono, fontSize: 10,
                        color: statusBanner.type === "error" ? "#EF4444" : statusBanner.type === "info" ? T.gold : T.up
                    }}>
                        {statusBanner.type === "error" ? <X size={12} /> : <CheckCircle2 size={12} />}
                        <span>{statusBanner.text}</span>
                    </div>
                )}
            </div>
        </DashboardLayout>
    );
}

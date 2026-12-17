"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast } from "@/components/ui/Toast";
import { apiFetch, apiStreamSse } from "@/lib/api";
import { APP_THEME } from "@/lib/theme";
import {
    AtSign,
    ArrowUp,
    Check,
    CheckCircle2,
    Coins,
    Copy,
    Crown,
    ExternalLink,
    Eye,
    Loader2,
    Mail,
    MessageSquare,
    PanelLeft,
    Pencil,
    Plus,
    Sparkles,
    Trash2,
    Wrench,
    X,
    XCircle,
} from "lucide-react";

const T = {
    bg:         APP_THEME.bg,
    shell:      APP_THEME.card,
    sidebar:    APP_THEME.bg,
    card:       APP_THEME.card,
    cardHover:  APP_THEME.surface,
    gold:       APP_THEME.accent,
    cta:        APP_THEME.accentCta,
    contrast:   APP_THEME.accentContrast,
    goldSoft:   APP_THEME.accentSoft,
    goldBorder: APP_THEME.accentBorder,
    up:         APP_THEME.up,
    upBg:       APP_THEME.upBg,
    upBorder:   APP_THEME.upBorder,
    red:        APP_THEME.down,
    redBg:      APP_THEME.downBg,
    text:       APP_THEME.text,
    textSec:    APP_THEME.textMuted,
    textDim:    APP_THEME.textDim,
    border:     APP_THEME.border,
    borderMid:  APP_THEME.borderStrong,
    mono:       APP_THEME.mono,
};

interface TagItem {
    tag: string;
    label: string;
    title: string;
    description: string;
    tier: "free" | "pro";
    route: string;
    sample_prompts: string[];
}

interface ToolUseItem {
    name: string;
    succeeded: boolean;
    detail?: string | null;
}

interface PendingActionItem {
    action_id: string;
    tag: string;
    tool_name: string;
    title: string;
    summary: string;
    target_route: string;
    estimated_credits: number;
    payload: Record<string, any>;
    status: "pending" | "executed" | "cancelled" | "failed";
    result?: Record<string, any> | null;
    error?: string | null;
}

interface DeepLinkItem {
    route: string;
    label: string;
}

interface UpgradePrompt {
    title: string;
    message: string;
    cta_route: string;
    cta_label: string;
}

interface AgentMessage {
    id: string;
    role: "user" | "assistant";
    content: string;
    tags: string[];
    tool_uses?: ToolUseItem[];
    pending_actions?: PendingActionItem[];
    next_steps?: DeepLinkItem[];
    upgrade_prompt?: UpgradePrompt | null;
    streaming?: boolean;
    statusText?: string | null;
}

interface SessionSummary {
    session_id: string;
    title: string;
    selected_tags: string[];
    message_count: number;
    updated_at?: string | null;
}

const STARTER_PLAYBOOKS = [
    {
        title: "Discover leads & outreach",
        summary: "Find matching B2B prospects and draft a personalized email campaign.",
        prompt: "@leads @email Discover 5 SaaS prospects in Bangalore, save the best matches, and draft a personalized cold email campaign.",
        tags: ["leads", "email"],
    },
    {
        title: "Find vendors & prepare RFQ",
        summary: "Search verified partners and prepare a structured quote request.",
        prompt: "@vendors Search verified CA & Legal vendors in India and prepare a quote request for annual statutory audit & GST compliance.",
        tags: ["vendors"],
    },
    {
        title: "Audit fundraising readiness",
        summary: "Review company verification, vault documents, and investor gaps.",
        prompt: "@company @vault Check my company verification status, audit my Secure Vault documents, and give me a step-by-step fundraising readiness checklist.",
        tags: ["company", "vault"],
    },
    {
        title: "Market brief & weekly plan",
        summary: "Summarize market signals and schedule three prioritized execution tasks.",
        prompt: "@market @schedule Pull today's market & startup brief and add 3 concrete execution tasks to my schedule for this week.",
        tags: ["market", "schedule"],
    },
];

function renderInlineFormatting(text: string): React.ReactNode {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return (
                <strong key={idx} style={{ color: T.text, fontWeight: 600 }}>
                    {part.slice(2, -2)}
                </strong>
            );
        }
        if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
                <code
                    key={idx}
                    style={{
                        fontFamily: T.mono,
                        fontSize: "0.88em",
                        background: "var(--surface-3)",
                        border: `1px solid ${T.border}`,
                        borderRadius: 5,
                        padding: "1px 6px",
                        color: T.gold,
                    }}
                >
                    {part.slice(1, -1)}
                </code>
            );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
}

function htmlToReadableText(htmlStr: string): string {
    if (!htmlStr) return "";
    return htmlStr
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>/gi, "\n\n")
        .replace(/<\/div>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

function textToSimpleHtml(text: string): string {
    return text
        .split(/\n{2,}/)
        .map((para) => `<p>${para.replace(/\n/g, "<br/>")}</p>`)
        .join("");
}

function RichMessageContent({ content }: { content: string }) {
    const trimmedContent = (content || "").trim();
    if (
        (trimmedContent.startsWith("{") || trimmedContent.startsWith("```")) &&
        trimmedContent.includes('"name"') &&
        (trimmedContent.includes('"parameters"') || trimmedContent.includes('"arguments"'))
    ) {
        const subjectMatch = trimmedContent.match(/"?subject"?\s*:\s*"([^"]+)"/);
        const bodyMatch = trimmedContent.match(/"body_html"\s*:\s*"([\s\S]*?)"\s*,\s*"?subject/);
        const extractedSubject = subjectMatch?.[1];
        const extractedBody = bodyMatch?.[1] ? htmlToReadableText(bodyMatch[1].replace(/\\n/g, "\n")) : "";
        return (
            <div
                style={{
                    background: "var(--surface-2)",
                    border: `1px solid ${T.border}`,
                    borderRadius: 12,
                    padding: "12px 14px",
                    fontSize: 13,
                    color: T.textSec,
                    lineHeight: 1.6,
                }}
            >
                <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.gold, marginBottom: 6 }}>
                    RECOVERED DRAFT OUTPUT
                </div>
                {extractedSubject && (
                    <div style={{ color: T.text, fontWeight: 600, marginBottom: 6 }}>
                        Subject: {extractedSubject}
                    </div>
                )}
                {extractedBody ? (
                    <div style={{ whiteSpace: "pre-wrap", color: "#D6DCE6" }}>{extractedBody}</div>
                ) : (
                    <div>Raw tool payload suppressed. Send a new message to generate an interactive card.</div>
                )}
            </div>
        );
    }

    const lines = content.split("\n");
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, lineHeight: 1.65, color: "#D6DCE6" }}>
            {lines.map((line, i) => {
                const trimmed = line.trim();
                if (!trimmed) return <div key={i} style={{ height: 4 }} />;
                if (trimmed.startsWith("### ") || trimmed.startsWith("## ") || trimmed.startsWith("# ")) {
                    const heading = trimmed.replace(/^#+\s+/, "");
                    return (
                        <div
                            key={i}
                            style={{
                                fontSize: 13.5,
                                fontWeight: 600,
                                color: T.text,
                                marginTop: 8,
                                letterSpacing: "-0.01em",
                            }}
                        >
                            {heading}
                        </div>
                    );
                }
                if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
                    const markerMatch = trimmed.match(/^([-*]|\d+\.)\s+(.*)$/);
                    const marker = markerMatch ? markerMatch[1] : "•";
                    const body = markerMatch ? markerMatch[2] : trimmed;
                    const isBullet = marker === "-" || marker === "*";
                    return (
                        <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 9, paddingLeft: 2 }}>
                            <span
                                style={{
                                    fontFamily: isBullet ? "inherit" : T.mono,
                                    fontSize: isBullet ? 14 : 12,
                                    color: T.gold,
                                    flexShrink: 0,
                                    lineHeight: 1.5,
                                }}
                            >
                                {isBullet ? "•" : marker}
                            </span>
                            <span>{renderInlineFormatting(body)}</span>
                        </div>
                    );
                }
                return (
                    <p key={i} style={{ margin: 0 }}>
                        {renderInlineFormatting(line)}
                    </p>
                );
            })}
        </div>
    );
}

function formatPayloadPreview(payload: Record<string, any>): Array<{ key: string; value: string }> {
    return Object.entries(payload || {})
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .slice(0, 5)
        .map(([k, v]) => {
            const label = k.replace(/_/g, " ");
            const text = typeof v === "string" ? v : JSON.stringify(v);
            return { key: label, value: text.length > 72 ? `${text.slice(0, 72)}...` : text };
        });
}

function InteractiveActionCard({
    action,
    isBusy,
    isPro,
    onConfirm,
    onCancel,
}: {
    action: PendingActionItem;
    isBusy: boolean;
    isPro: boolean;
    onConfirm: (payloadOverride?: Record<string, any>) => void;
    onCancel: () => void;
}) {
    const isPending = action.status === "pending";
    const isExecuted = action.status === "executed";
    const isEmailCard =
        action.tool_name === "email_queue_dispatch" || action.tool_name === "email_draft_preview";
    const isPreviewOnlyEmail = action.tool_name === "email_draft_preview";

    const initialLeads = Array.isArray(action.payload?.leads) ? action.payload.leads : [];
    const firstLead = (initialLeads[0] as Record<string, any>) || {};

    const [editing, setEditing] = useState(false);
    const [recipientName, setRecipientName] = useState(String(firstLead.name || ""));
    const [recipientEmail, setRecipientEmail] = useState(String(firstLead.email || ""));
    const [recipientCompany, setRecipientCompany] = useState(String(firstLead.company || ""));
    const [emailSubject, setEmailSubject] = useState(String(action.payload?.subject || ""));
    const [emailBodyText, setEmailBodyText] = useState(
        htmlToReadableText(String(action.payload?.body_html || ""))
    );
    const [editableFields, setEditableFields] = useState<Record<string, any>>(() => ({
        ...(action.payload || {}),
    }));

    const previewRows = formatPayloadPreview(action.payload);

    const cardInputStyle: React.CSSProperties = {
        width: "100%",
        background: "var(--surface-2)",
        border: `1px solid ${T.borderMid}`,
        borderRadius: 8,
        padding: "7px 10px",
        fontSize: 12.5,
        color: T.text,
        outline: "none",
        boxSizing: "border-box",
    };

    const handleCopyEmail = async () => {
        const text = `Subject: ${emailSubject}\n\n${emailBodyText}`;
        try {
            await navigator.clipboard.writeText(text);
            toast("success", "Draft Copied", "Subject and email body copied to clipboard.");
        } catch {
            toast("error", "Copy Failed", "Could not access clipboard.");
        }
    };

    const handleApproveClick = () => {
        if (isEmailCard) {
            const trimmedEmail = recipientEmail.trim();
            const updatedLeads =
                initialLeads.length > 1
                    ? initialLeads.map((l: any, idx: number) =>
                          idx === 0
                              ? { ...l, name: recipientName.trim(), email: trimmedEmail, company: recipientCompany.trim() }
                              : l
                      )
                    : [
                          {
                              name: recipientName.trim() || "Recipient",
                              email: trimmedEmail,
                              company: recipientCompany.trim(),
                              role: firstLead.role || "Leadership",
                          },
                      ];
            const hasValidEmail = updatedLeads.some(
                (l: any) => typeof l?.email === "string" && l.email.includes("@")
            );
            if (!hasValidEmail) {
                toast("error", "Recipient Email Needed", "Enter a valid recipient email address in the draft card before sending.");
                setEditing(true);
                return;
            }
            onConfirm({
                ...(action.payload || {}),
                subject: emailSubject.trim() || "Strategic Introduction",
                body_html: textToSimpleHtml(emailBodyText),
                leads: updatedLeads,
            });
            return;
        }
        onConfirm(editing ? editableFields : undefined);
    };

    return (
        <div
            style={{
                background: T.card,
                border: `1px solid ${isExecuted ? T.upBorder : isPending ? T.goldBorder : T.border}`,
                borderRadius: 12,
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 12,
            }}
        >
            {/* Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span
                            style={{
                                fontFamily: T.mono,
                                fontSize: 10.5,
                                color: T.gold,
                                background: T.goldSoft,
                                padding: "2px 7px",
                                borderRadius: 9999,
                            }}
                        >
                            @{action.tag}
                        </span>
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>
                            {action.title}
                        </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: T.textSec, marginTop: 4 }}>
                        {isEmailCard ? `Subject: ${emailSubject || action.summary}` : action.summary}
                    </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                    {isPending && (
                        <button
                            type="button"
                            onClick={() => setEditing((v) => !v)}
                            style={{
                                height: 26,
                                padding: "0 9px",
                                borderRadius: 7,
                                background: editing ? T.goldSoft : "var(--surface-2)",
                                border: `1px solid ${editing ? T.goldBorder : T.border}`,
                                color: editing ? T.gold : T.textSec,
                                fontSize: 11.5,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                            }}
                        >
                            {editing ? <Eye size={11} /> : <Pencil size={11} />}
                            {editing ? "Preview" : "Edit"}
                        </button>
                    )}
                    <span
                        style={{
                            fontFamily: T.mono,
                            fontSize: 10.5,
                            padding: "3px 8px",
                            borderRadius: 9999,
                            background: isExecuted ? T.upBg : isPending ? T.goldSoft : T.redBg,
                            color: isExecuted ? T.up : isPending ? T.gold : T.red,
                            textTransform: "uppercase",
                        }}
                    >
                        {isPreviewOnlyEmail && isPending ? "DRAFT" : action.status}
                    </span>
                </div>
            </div>

            {/* Body: Rich Email Composer OR Generic Action Preview/Editor */}
            {isEmailCard ? (
                editing && isPending ? (
                    <div
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 10,
                            padding: 12,
                            borderRadius: 10,
                            background: "var(--surface-2)",
                            border: `1px solid ${T.border}`,
                        }}
                    >
                        <div
                            style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                                gap: 8,
                            }}
                        >
                            <div>
                                <div style={{ fontSize: 10.5, color: T.textDim, marginBottom: 4 }}>Recipient Name</div>
                                <input
                                    type="text"
                                    value={recipientName}
                                    onChange={(e) => setRecipientName(e.target.value)}
                                    placeholder="e.g. Gourav Birwaaz"
                                    style={cardInputStyle}
                                />
                            </div>
                            <div>
                                <div style={{ fontSize: 10.5, color: T.textDim, marginBottom: 4 }}>Recipient Email *</div>
                                <input
                                    type="email"
                                    value={recipientEmail}
                                    onChange={(e) => setRecipientEmail(e.target.value)}
                                    placeholder="name@company.com"
                                    style={{
                                        ...cardInputStyle,
                                        borderColor: !recipientEmail.includes("@") ? T.goldBorder : T.borderMid,
                                    }}
                                />
                            </div>
                            <div>
                                <div style={{ fontSize: 10.5, color: T.textDim, marginBottom: 4 }}>Company</div>
                                <input
                                    type="text"
                                    value={recipientCompany}
                                    onChange={(e) => setRecipientCompany(e.target.value)}
                                    placeholder="Company name"
                                    style={cardInputStyle}
                                />
                            </div>
                        </div>
                        <div>
                            <div style={{ fontSize: 10.5, color: T.textDim, marginBottom: 4 }}>Subject</div>
                            <input
                                type="text"
                                value={emailSubject}
                                onChange={(e) => setEmailSubject(e.target.value)}
                                style={cardInputStyle}
                            />
                        </div>
                        <div>
                            <div style={{ fontSize: 10.5, color: T.textDim, marginBottom: 4 }}>Message Body</div>
                            <textarea
                                rows={6}
                                value={emailBodyText}
                                onChange={(e) => setEmailBodyText(e.target.value)}
                                style={{ ...cardInputStyle, resize: "vertical", lineHeight: 1.55 }}
                            />
                        </div>
                    </div>
                ) : (
                    <div
                        style={{
                            padding: 12,
                            borderRadius: 10,
                            background: "var(--surface-2)",
                            border: `1px solid ${T.border}`,
                            display: "flex",
                            flexDirection: "column",
                            gap: 10,
                        }}
                    >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.textSec }}>
                                <Mail size={13} color={T.gold} />
                                <span>
                                    To: <strong style={{ color: T.text }}>{recipientName || "Recipient"}</strong>
                                    {recipientEmail ? ` <${recipientEmail}>` : ""}
                                    {initialLeads.length > 1 ? ` (+${initialLeads.length - 1} more)` : ""}
                                </span>
                            </div>
                            {isPending && !isPreviewOnlyEmail && !recipientEmail.includes("@") && (
                                <input
                                    type="email"
                                    value={recipientEmail}
                                    onChange={(e) => setRecipientEmail(e.target.value)}
                                    placeholder="Enter recipient email to send..."
                                    style={{
                                        ...cardInputStyle,
                                        width: "min(250px, 100%)",
                                        padding: "5px 9px",
                                        fontSize: 12,
                                        borderColor: T.goldBorder,
                                    }}
                                />
                            )}
                        </div>
                        <div style={{ height: 1, background: T.border }} />
                        <div
                            style={{
                                fontSize: 13,
                                color: "#D6DCE6",
                                lineHeight: 1.65,
                                whiteSpace: "pre-wrap",
                            }}
                        >
                            {emailBodyText || "No body preview available."}
                        </div>
                    </div>
                )
            ) : editing && isPending ? (
                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                        gap: 8,
                        padding: 10,
                        borderRadius: 8,
                        background: "var(--surface-2)",
                        border: `1px solid ${T.border}`,
                    }}
                >
                    {Object.entries(editableFields)
                        .filter(([, v]) => typeof v === "string" || typeof v === "number")
                        .map(([key, val]) => (
                            <div key={key}>
                                <div style={{ fontSize: 10.5, color: T.textDim, textTransform: "capitalize", marginBottom: 4 }}>
                                    {key.replace(/_/g, " ")}
                                </div>
                                <input
                                    type={typeof val === "number" ? "number" : "text"}
                                    value={String(val)}
                                    onChange={(e) =>
                                        setEditableFields((prev) => ({
                                            ...prev,
                                            [key]: typeof val === "number" ? Number(e.target.value) : e.target.value,
                                        }))
                                    }
                                    style={cardInputStyle}
                                />
                            </div>
                        ))}
                </div>
            ) : (
                previewRows.length > 0 && (
                    <div
                        style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                            gap: 6,
                            padding: 10,
                            borderRadius: 8,
                            background: "var(--surface-2)",
                            border: `1px solid ${T.border}`,
                        }}
                    >
                        {previewRows.map((row) => (
                            <div key={row.key} style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 10.5, color: T.textDim, textTransform: "capitalize" }}>
                                    {row.key}
                                </div>
                                <div
                                    style={{
                                        fontSize: 12,
                                        color: T.text,
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                    }}
                                >
                                    {row.value}
                                </div>
                            </div>
                        ))}
                    </div>
                )
            )}

            {/* Footer Controls */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {isEmailCard && (
                    <button
                        type="button"
                        onClick={() => void handleCopyEmail()}
                        style={{
                            height: 32,
                            padding: "0 12px",
                            borderRadius: 8,
                            background: "var(--surface-2)",
                            border: `1px solid ${T.border}`,
                            color: T.text,
                            fontSize: 12,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                        }}
                    >
                        <Copy size={12} /> Copy Draft
                    </button>
                )}

                {isPending && !isPreviewOnlyEmail && (
                    <>
                        <button
                            type="button"
                            disabled={isBusy}
                            onClick={handleApproveClick}
                            style={{
                                height: 34,
                                padding: "0 16px",
                                borderRadius: 9999,
                                background: T.cta,
                                color: T.contrast,
                                border: "none",
                                fontSize: 12.5,
                                fontWeight: 700,
                                cursor: isBusy ? "wait" : "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                            }}
                        >
                            {isBusy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                            {isEmailCard ? "Approve & Send" : "Approve & Execute"}
                            {action.estimated_credits > 0 ? ` (${action.estimated_credits} cr)` : ""}
                        </button>
                        <button
                            type="button"
                            disabled={isBusy}
                            onClick={onCancel}
                            style={{
                                height: 34,
                                padding: "0 14px",
                                borderRadius: 9999,
                                background: "transparent",
                                color: T.textSec,
                                border: `1px solid ${T.border}`,
                                fontSize: 12.5,
                                cursor: isBusy ? "wait" : "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                            }}
                        >
                            <XCircle size={13} /> Cancel
                        </button>
                    </>
                )}

                {isPending && isPreviewOnlyEmail && !isPro && (
                    <Link
                        href="/billing"
                        style={{
                            height: 34,
                            padding: "0 16px",
                            borderRadius: 9999,
                            background: T.cta,
                            color: T.contrast,
                            textDecoration: "none",
                            fontSize: 12,
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                        }}
                    >
                        <Crown size={12} /> Upgrade to Pro to Send
                    </Link>
                )}

                {isEmailCard && (
                    <Link
                        href={action.target_route || "/advanced/cold-email"}
                        style={{
                            marginLeft: "auto",
                            height: 30,
                            padding: "0 10px",
                            borderRadius: 7,
                            background: "var(--surface-2)",
                            border: `1px solid ${T.border}`,
                            color: T.textSec,
                            textDecoration: "none",
                            fontSize: 12,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                        }}
                    >
                        Cold Email Studio <ExternalLink size={11} />
                    </Link>
                )}

                {isExecuted && (
                    <>
                        <span
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                fontSize: 12,
                                color: T.up,
                                fontWeight: 500,
                            }}
                        >
                            <CheckCircle2 size={14} /> Saved in FounderHQ
                        </span>
                        {!isEmailCard && (
                            <Link
                                href={action.target_route || "/dashboard"}
                                style={{
                                    marginLeft: "auto",
                                    height: 28,
                                    padding: "0 10px",
                                    borderRadius: 7,
                                    background: "var(--surface-2)",
                                    border: `1px solid ${T.border}`,
                                    color: T.text,
                                    textDecoration: "none",
                                    fontSize: 12,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 5,
                                }}
                            >
                                Open <ExternalLink size={12} />
                            </Link>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}

export default function FounderAgentPage() {
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);

    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [catalogLoading, setCatalogLoading] = useState(true);
    const [tagsCatalog, setTagsCatalog] = useState<TagItem[]>([]);
    const [isPro, setIsPro] = useState(false);
    const [callCredits, setCallCredits] = useState(0);
    const [usage, setUsage] = useState<{
        turns_used: number;
        turns_limit: number | null;
        tool_executions: number;
        credits_spent: number;
    }>({
        turns_used: 0,
        turns_limit: 15,
        tool_executions: 0,
        credits_spent: 0,
    });

    const [sessions, setSessions] = useState<SessionSummary[]>([]);
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [selectedTags, setSelectedTags] = useState<string[]>([]);
    const [messages, setMessages] = useState<AgentMessage[]>([]);
    const [input, setInput] = useState("");
    const [composerFocused, setComposerFocused] = useState(false);
    const [sending, setSending] = useState(false);
    const [busyActionId, setBusyActionId] = useState<string | null>(null);

    // Inline @ autocomplete OR manual "@ Attach" picker popover
    const [mentionQuery, setMentionQuery] = useState<string | null>(null);
    const [pickerOpen, setPickerOpen] = useState(false);

    const loadBootstrap = async () => {
        setCatalogLoading(true);
        try {
            const [catRes, sessRes] = await Promise.all([
                apiFetch("/agent/catalog"),
                apiFetch("/agent/sessions").catch(() => ({ sessions: [] })),
            ]);
            setTagsCatalog(catRes?.tags || []);
            setIsPro(Boolean(catRes?.is_pro));
            setCallCredits(Number(catRes?.call_credits || 0));
            if (catRes?.usage) setUsage(catRes.usage);
            setSessions(sessRes?.sessions || []);
        } catch (err: any) {
            toast("error", "Agent Unavailable", err?.message || "Could not load FounderHQ Agent catalog.");
        } finally {
            setCatalogLoading(false);
        }
    };

    useEffect(() => {
        void loadBootstrap();
    }, []);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, sending]);

    useEffect(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
    }, [input]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
                setPickerOpen(false);
            }
        };
        if (pickerOpen) {
            document.addEventListener("mousedown", handleClickOutside);
        }
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [pickerOpen]);

    const showTagPopover = pickerOpen || mentionQuery !== null;

    const filteredPopoverTags = useMemo(() => {
        const q = (mentionQuery ?? "").toLowerCase().trim();
        if (!q) return tagsCatalog;
        return tagsCatalog.filter(
            (t) =>
                t.tag.toLowerCase().includes(q) ||
                t.title.toLowerCase().includes(q) ||
                t.description.toLowerCase().includes(q)
        );
    }, [mentionQuery, tagsCatalog]);

    const toggleTag = (tag: string) => {
        setSelectedTags((prev) => {
            if (prev.includes(tag)) return prev.filter((t) => t !== tag);
            if (!isPro && prev.length >= 1) {
                toast("info", "Free Plan: 1 Tag Limit", "Free plan supports 1 @tag per prompt. Upgrade to Pro to chain multiple features.");
                return [tag];
            }
            return [...prev, tag];
        });
    };

    const selectTagFromPopover = (tag: string) => {
        setSelectedTags((prev) => {
            if (prev.includes(tag)) return prev;
            if (!isPro && prev.length >= 1) {
                toast("info", "Free Plan: 1 Tag Limit", "Free plan supports 1 @tag per prompt. Upgrade to Pro to chain multiple features.");
                return [tag];
            }
            return [...prev, tag];
        });
        if (mentionQuery !== null) {
            setInput((prev) => prev.replace(/@([a-zA-Z0-9_-]*)$/, `@${tag} `));
        }
        setMentionQuery(null);
        setPickerOpen(false);
        textareaRef.current?.focus();
    };

    const handleInputChange = (val: string) => {
        setInput(val);
        const match = val.match(/(?:^|\s)@([a-zA-Z0-9_-]*)$/);
        if (match) {
            setMentionQuery(match[1]);
        } else {
            setMentionQuery(null);
        }
    };

    const startNewSession = () => {
        setSessionId(null);
        setMessages([]);
        setSelectedTags([]);
        setInput("");
        setMentionQuery(null);
        setPickerOpen(false);
        textareaRef.current?.focus();
    };

    const openSession = async (sid: string) => {
        try {
            const res = await apiFetch(`/agent/sessions/${sid}`);
            const sess = res?.session;
            if (!sess) return;
            setSessionId(sess.session_id);
            setSelectedTags(sess.selected_tags || []);
            setMessages(sess.messages || []);
            setPickerOpen(false);
        } catch (err: any) {
            toast("error", "Session Load Failed", err?.message || "Could not load conversation.");
        }
    };

    const deleteSession = async (sid: string, e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            await apiFetch(`/agent/sessions/${sid}`, { method: "DELETE" });
            setSessions((prev) => prev.filter((s) => s.session_id !== sid));
            if (sessionId === sid) startNewSession();
        } catch {
            // ignore delete failure
        }
    };

    const sendMessage = async (overrideText?: string, overrideTags?: string[]) => {
        const text = (overrideText ?? input).trim();
        if (!text || sending) return;

        const inlineTags = Array.from(text.matchAll(/@([a-zA-Z0-9_-]+)/g)).map((m) => m[1].toLowerCase());
        const validTagSet = new Set(tagsCatalog.map((t) => t.tag));
        const combinedTags = Array.from(
            new Set([...(overrideTags ?? selectedTags), ...inlineTags].filter((t) => validTagSet.has(t)))
        );

        const userMsg: AgentMessage = {
            id: `u-${Date.now()}`,
            role: "user",
            content: text,
            tags: combinedTags,
        };
        const streamId = `a-${Date.now() + 1}`;
        const placeholderAssistant: AgentMessage = {
            id: streamId,
            role: "assistant",
            content: "",
            tags: combinedTags,
            tool_uses: [],
            streaming: true,
            statusText: combinedTags.length > 0 ? "Analyzing workspace tools..." : "Thinking...",
        };

        const nextHistory = [...messages, userMsg];
        setMessages([...nextHistory, placeholderAssistant]);
        if (!overrideText) setInput("");
        setMentionQuery(null);
        setPickerOpen(false);
        setSending(true);

        const updateLiveAssistant = (updater: (msg: AgentMessage) => AgentMessage) => {
            setMessages((prev) => prev.map((m) => (m.id === streamId ? updater(m) : m)));
        };

        try {
            let receivedDone = false;
            await apiStreamSse(
                "/agent/chat/stream",
                {
                    method: "POST",
                    body: JSON.stringify({
                        session_id: sessionId,
                        tags: combinedTags,
                        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
                    }),
                },
                (ev) => {
                    if (!ev || typeof ev !== "object") return;
                    if (ev.type === "status") {
                        updateLiveAssistant((m) => ({
                            ...m,
                            statusText: String(ev.message || "Working..."),
                        }));
                    } else if (ev.type === "tool_start") {
                        updateLiveAssistant((m) => ({
                            ...m,
                            statusText: m.statusText || `Running ${ev.name || "tool"}...`,
                        }));
                    } else if (ev.type === "tool_done") {
                        const toolItem: ToolUseItem = {
                            name: String(ev.name || ""),
                            succeeded: ev.succeeded === true,
                            detail: ev.detail ?? null,
                        };
                        updateLiveAssistant((m) => ({
                            ...m,
                            tool_uses: [...(m.tool_uses || []), toolItem],
                        }));
                    } else if (ev.type === "token") {
                        const delta = String(ev.text || "");
                        if (!delta) return;
                        updateLiveAssistant((m) => ({
                            ...m,
                            content: `${m.content}${delta}`,
                            statusText: null,
                        }));
                    } else if (ev.type === "done") {
                        receivedDone = true;
                        if (ev.session_id) setSessionId(ev.session_id);
                        if (Array.isArray(ev.active_tags)) setSelectedTags(ev.active_tags);
                        if (ev.usage) {
                            setUsage((prev) => ({ ...prev, ...ev.usage }));
                        }
                        updateLiveAssistant((m) => ({
                            ...m,
                            content: ev.reply ?? m.content,
                            tags: ev.active_tags || combinedTags,
                            tool_uses: ev.tool_uses || m.tool_uses || [],
                            pending_actions: ev.pending_actions || [],
                            next_steps: ev.deep_links || [],
                            upgrade_prompt: ev.upgrade_prompt || null,
                            streaming: false,
                            statusText: null,
                        }));
                    } else if (ev.type === "error") {
                        throw new Error(String(ev.detail || "Agent execution failed."));
                    }
                }
            );

            if (!receivedDone) {
                updateLiveAssistant((m) => ({ ...m, streaming: false, statusText: null }));
            }
            apiFetch("/agent/sessions").then((s) => setSessions(s?.sessions || [])).catch(() => {});
        } catch (err: any) {
            const msg = String(err?.message || "Agent execution failed.");
            toast("error", "Agent Error", msg);
            updateLiveAssistant((m) => ({
                ...m,
                id: `err-${Date.now()}`,
                content: m.content ? `${m.content}\n\n${msg}` : msg,
                streaming: false,
                statusText: null,
                upgrade_prompt:
                    msg.toLowerCase().includes("upgrade") || msg.toLowerCase().includes("limit")
                        ? {
                              title: "Upgrade to FounderHQ Pro",
                              message: msg,
                              cta_route: "/billing",
                              cta_label: "View Pro Plans",
                          }
                        : null,
            }));
        } finally {
            setSending(false);
        }
    };

    const handleConfirmAction = async (action: PendingActionItem, payloadOverride?: Record<string, any>) => {
        setBusyActionId(action.action_id);
        try {
            const res = await apiFetch(`/agent/actions/${action.action_id}/confirm`, {
                method: "POST",
                body: JSON.stringify(payloadOverride ? { payload_override: payloadOverride } : {}),
            });
            const updated: PendingActionItem = res?.action || {
                ...action,
                status: "executed",
                payload: payloadOverride || action.payload,
                result: res?.result,
            };
            if (typeof res?.remaining_credits === "number") {
                setCallCredits(res.remaining_credits);
            }
            setMessages((prev) =>
                prev.map((m) => ({
                    ...m,
                    pending_actions: (m.pending_actions || []).map((pa) =>
                        pa.action_id === action.action_id
                            ? { ...pa, ...updated, payload: payloadOverride || updated.payload || pa.payload, status: "executed" }
                            : pa
                    ),
                }))
            );
            toast("success", "Action Executed", `${action.title} completed.`);
        } catch (err: any) {
            toast("error", "Execution Failed", err?.message || "Could not execute action.");
        } finally {
            setBusyActionId(null);
        }
    };

    const handleCancelAction = async (action: PendingActionItem) => {
        setBusyActionId(action.action_id);
        try {
            await apiFetch(`/agent/actions/${action.action_id}/cancel`, { method: "POST" });
            setMessages((prev) =>
                prev.map((m) => ({
                    ...m,
                    pending_actions: (m.pending_actions || []).map((pa) =>
                        pa.action_id === action.action_id ? { ...pa, status: "cancelled" } : pa
                    ),
                }))
            );
            toast("info", "Action Cancelled", `${action.title} was cancelled.`);
        } catch (err: any) {
            toast("error", "Cancel Failed", err?.message || "Could not cancel action.");
        } finally {
            setBusyActionId(null);
        }
    };

    const applyPlaybook = (pb: (typeof STARTER_PLAYBOOKS)[number]) => {
        const allowedTags = isPro ? pb.tags : pb.tags.slice(0, 1);
        setSelectedTags(allowedTags);
        void sendMessage(pb.prompt, allowedTags);
    };

    return (
        <DashboardLayout>
            <div
                style={{
                    height: "calc(100vh - 72px)",
                    minHeight: 580,
                    background: T.shell,
                    color: T.text,
                    border: `1px solid ${T.border}`,
                    borderRadius: 16,
                    overflow: "hidden",
                    display: "flex",
                    boxShadow: "0 20px 60px rgba(0, 0, 0, 0.35)",
                }}
            >
                {/* ── Slim History Rail (no tag card clutter) ───────────────────── */}
                {sidebarOpen && (
                    <aside
                        style={{
                            width: 256,
                            flexShrink: 0,
                            background: T.sidebar,
                            borderRight: `1px solid ${T.border}`,
                            display: "flex",
                            flexDirection: "column",
                            padding: 14,
                            gap: 14,
                        }}
                    >
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <button
                                type="button"
                                onClick={startNewSession}
                                style={{
                                    flex: 1,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: 7,
                                    height: 36,
                                    borderRadius: 10,
                                    background: T.goldSoft,
                                    border: `1px solid ${T.goldBorder}`,
                                    color: T.gold,
                                    fontSize: 13,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                }}
                            >
                                <Plus size={14} /> New chat
                            </button>
                            <button
                                type="button"
                                onClick={() => setSidebarOpen(false)}
                                title="Hide history sidebar"
                                style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: 10,
                                    background: "transparent",
                                    border: `1px solid ${T.border}`,
                                    color: T.textSec,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    cursor: "pointer",
                                }}
                            >
                                <PanelLeft size={15} />
                            </button>
                        </div>

                        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                            <div
                                style={{
                                    fontSize: 11,
                                    fontWeight: 600,
                                    color: T.textDim,
                                    padding: "4px 8px 6px",
                                    letterSpacing: "0.02em",
                                }}
                            >
                                Recent chats
                            </div>
                            {sessions.length === 0 ? (
                                <div style={{ fontSize: 12.5, color: T.textDim, padding: "8px 10px", lineHeight: 1.5 }}>
                                    Your conversations and executed plans will appear here.
                                </div>
                            ) : (
                                sessions.map((s) => {
                                    const active = sessionId === s.session_id;
                                    return (
                                        <div
                                            key={s.session_id}
                                            onClick={() => openSession(s.session_id)}
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                gap: 8,
                                                padding: "9px 10px",
                                                borderRadius: 9,
                                                cursor: "pointer",
                                                background: active ? "var(--border-subtle)" : "transparent",
                                                color: active ? T.text : T.textSec,
                                                transition: "background 0.15s ease",
                                            }}
                                        >
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                                                <MessageSquare
                                                    size={13}
                                                    style={{ color: active ? T.gold : T.textDim, flexShrink: 0 }}
                                                />
                                                <span
                                                    style={{
                                                        fontSize: 13,
                                                        whiteSpace: "nowrap",
                                                        overflow: "hidden",
                                                        textOverflow: "ellipsis",
                                                    }}
                                                >
                                                    {s.title}
                                                </span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={(e) => deleteSession(s.session_id, e)}
                                                title="Delete conversation"
                                                style={{
                                                    background: "transparent",
                                                    border: "none",
                                                    color: T.textDim,
                                                    cursor: "pointer",
                                                    padding: 2,
                                                    flexShrink: 0,
                                                    display: "inline-flex",
                                                }}
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Compact Plan & Credits Footer */}
                        <div
                            style={{
                                padding: "10px 12px",
                                borderRadius: 11,
                                background: "var(--surface-2)",
                                border: `1px solid ${T.border}`,
                                display: "flex",
                                flexDirection: "column",
                                gap: 8,
                            }}
                        >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
                                <span
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                        color: isPro ? T.gold : T.textSec,
                                        fontWeight: 600,
                                    }}
                                >
                                    <Crown size={13} /> {isPro ? "Pro Operator" : "Free Tier"}
                                </span>
                                <span
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 4,
                                        color: T.textSec,
                                        fontFamily: T.mono,
                                        fontSize: 11,
                                    }}
                                >
                                    <Coins size={12} style={{ color: T.gold }} /> {callCredits} cr
                                </span>
                            </div>
                            {!isPro && (
                                <Link
                                    href="/billing"
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        height: 32,
                                        borderRadius: 9999,
                                        background: T.cta,
                                        color: T.contrast,
                                        textDecoration: "none",
                                        fontSize: 12,
                                        fontWeight: 700,
                                    }}
                                >
                                    Upgrade to Pro
                                </Link>
                            )}
                        </div>
                    </aside>
                )}

                {/* ── Main Chat Workspace ───────────────────────────────────────── */}
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", background: T.bg }}>
                    {/* Clean Minimal Top Bar */}
                    <header
                        style={{
                            height: 54,
                            flexShrink: 0,
                            padding: "0 20px",
                            borderBottom: `1px solid ${T.border}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                            background: "rgba(13, 17, 24, 0.72)",
                            backdropFilter: "blur(8px)",
                        }}
                    >
                        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                            {!sidebarOpen && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setSidebarOpen(true)}
                                        title="Open chat history"
                                        style={{
                                            width: 32,
                                            height: 32,
                                            borderRadius: 8,
                                            background: "transparent",
                                            border: `1px solid ${T.border}`,
                                            color: T.textSec,
                                            display: "inline-flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            cursor: "pointer",
                                        }}
                                    >
                                        <PanelLeft size={15} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={startNewSession}
                                        title="New chat"
                                        style={{
                                            height: 32,
                                            padding: "0 10px",
                                            borderRadius: 8,
                                            background: T.goldSoft,
                                            border: `1px solid ${T.goldBorder}`,
                                            color: T.gold,
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 5,
                                            fontSize: 12,
                                            fontWeight: 600,
                                            cursor: "pointer",
                                        }}
                                    >
                                        <Plus size={13} /> New
                                    </button>
                                </>
                            )}
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <div
                                    style={{
                                        width: 26,
                                        height: 26,
                                        borderRadius: 8,
                                        background: T.goldSoft,
                                        border: `1px solid ${T.goldBorder}`,
                                        display: "inline-flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        color: T.gold,
                                    }}
                                >
                                    <Sparkles size={13} />
                                </div>
                                <span style={{ fontSize: 14, fontWeight: 600, color: T.text, letterSpacing: "-0.01em" }}>
                                    FounderHQ Agent
                                </span>
                            </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span
                                style={{
                                    padding: "4px 10px",
                                    borderRadius: 9999,
                                    background: "var(--surface-2)",
                                    border: `1px solid ${T.border}`,
                                    fontFamily: T.mono,
                                    fontSize: 11,
                                    color: T.textSec,
                                }}
                            >
                                {usage.turns_limit ? `${usage.turns_used}/${usage.turns_limit} runs` : `${usage.turns_used} runs`}
                            </span>
                            <span
                                style={{
                                    padding: "4px 10px",
                                    borderRadius: 9999,
                                    background: isPro ? T.goldSoft : "var(--surface-2)",
                                    border: `1px solid ${isPro ? T.goldBorder : T.border}`,
                                    fontFamily: T.mono,
                                    fontSize: 11,
                                    color: isPro ? T.gold : T.textSec,
                                }}
                            >
                                {isPro ? "PRO" : "FREE"} · {callCredits} cr
                            </span>
                        </div>
                    </header>

                    {/* Scrollable Conversation Thread */}
                    <div style={{ flex: 1, overflowY: "auto", padding: "28px 20px" }}>
                        <div style={{ maxWidth: 780, margin: "0 auto", width: "100%", display: "flex", flexDirection: "column", gap: 22 }}>
                            {messages.length === 0 ? (
                                <div style={{ paddingTop: 32, paddingBottom: 16 }}>
                                    <div style={{ textAlign: "center", maxWidth: 560, margin: "0 auto 30px" }}>
                                        <div
                                            style={{
                                                width: 44,
                                                height: 44,
                                                borderRadius: 12,
                                                background: T.goldSoft,
                                                border: `1px solid ${T.goldBorder}`,
                                                color: T.gold,
                                                display: "inline-flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                marginBottom: 14,
                                            }}
                                        >
                                            <Sparkles size={20} />
                                        </div>
                                        <h1
                                            style={{
                                                fontSize: 26,
                                                fontWeight: 600,
                                                letterSpacing: "-0.02em",
                                                margin: "0 0 10px",
                                                color: T.text,
                                            }}
                                        >
                                            What should we execute today?
                                        </h1>
                                        <p style={{ fontSize: 14, color: T.textSec, margin: 0, lineHeight: 1.6 }}>
                                            Type <span style={{ color: T.gold, fontFamily: T.mono }}>@</span> to connect live workspace tools
                                            like leads, email outreach, vendors, vault, or scheduling. I’ll plan and execute after your approval.
                                        </p>
                                    </div>

                                    <div
                                        style={{
                                            display: "grid",
                                            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
                                            gap: 12,
                                        }}
                                    >
                                        {STARTER_PLAYBOOKS.map((pb) => (
                                            <button
                                                key={pb.title}
                                                type="button"
                                                onClick={() => applyPlaybook(pb)}
                                                style={{
                                                    textAlign: "left",
                                                    background: T.card,
                                                    border: `1px solid ${T.border}`,
                                                    borderRadius: 12,
                                                    padding: "14px 16px",
                                                    cursor: "pointer",
                                                    display: "flex",
                                                    flexDirection: "column",
                                                    gap: 6,
                                                    transition: "border-color 0.15s ease, background 0.15s ease",
                                                }}
                                            >
                                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                                    <span style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>{pb.title}</span>
                                                    <div style={{ display: "flex", gap: 4 }}>
                                                        {pb.tags.map((tag) => (
                                                            <span
                                                                key={tag}
                                                                style={{
                                                                    fontFamily: T.mono,
                                                                    fontSize: 10.5,
                                                                    color: T.gold,
                                                                    background: T.goldSoft,
                                                                    padding: "2px 7px",
                                                                    borderRadius: 9999,
                                                                }}
                                                            >
                                                                @{tag}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                                <span style={{ fontSize: 12.5, color: T.textSec, lineHeight: 1.5 }}>{pb.summary}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                messages.map((msg) => {
                                    const isUser = msg.role === "user";
                                    if (isUser) {
                                        return (
                                            <div key={msg.id} style={{ display: "flex", justifyContent: "flex-end" }}>
                                                <div
                                                    style={{
                                                        maxWidth: "78%",
                                                        background: "#1B2230",
                                                        border: `1px solid ${T.borderMid}`,
                                                        borderRadius: "16px 16px 4px 16px",
                                                        padding: "12px 16px",
                                                        display: "flex",
                                                        flexDirection: "column",
                                                        gap: 8,
                                                    }}
                                                >
                                                    {msg.tags.length > 0 && (
                                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                                                            {msg.tags.map((tag) => (
                                                                <span
                                                                    key={tag}
                                                                    style={{
                                                                        fontFamily: T.mono,
                                                                        fontSize: 10.5,
                                                                        color: T.gold,
                                                                        background: T.goldSoft,
                                                                        padding: "2px 8px",
                                                                        borderRadius: 9999,
                                                                    }}
                                                                >
                                                                    @{tag}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                    <div style={{ fontSize: 14, lineHeight: 1.6, color: T.text }}>{msg.content}</div>
                                                </div>
                                            </div>
                                        );
                                    }

                                    return (
                                        <div key={msg.id} style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                                            <div
                                                style={{
                                                    width: 28,
                                                    height: 28,
                                                    borderRadius: 9,
                                                    background: T.goldSoft,
                                                    border: `1px solid ${T.goldBorder}`,
                                                    color: T.gold,
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    flexShrink: 0,
                                                    marginTop: 2,
                                                }}
                                            >
                                                <Sparkles size={14} />
                                            </div>

                                            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
                                                {/* Subtle inline tool usage summary */}
                                                {msg.tool_uses && msg.tool_uses.length > 0 && (
                                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                                        {msg.tool_uses.map((tu, idx) => (
                                                            <span
                                                                key={`${tu.name}-${idx}`}
                                                                style={{
                                                                    display: "inline-flex",
                                                                    alignItems: "center",
                                                                    gap: 5,
                                                                    fontFamily: T.mono,
                                                                    fontSize: 11,
                                                                    padding: "3px 9px",
                                                                    borderRadius: 9999,
                                                                    background: "var(--surface-2)",
                                                                    border: `1px solid ${T.border}`,
                                                                    color: tu.succeeded ? T.textSec : T.red,
                                                                }}
                                                            >
                                                                <Wrench size={10} style={{ color: tu.succeeded ? T.up : T.red }} />
                                                                {tu.name}
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}

                                                {/* Live status pill while dynamic tools or initial reasoning run */}
                                                {msg.streaming && msg.statusText && (
                                                    <div
                                                        style={{
                                                            display: "inline-flex",
                                                            alignItems: "center",
                                                            gap: 8,
                                                            alignSelf: "flex-start",
                                                            padding: "5px 11px",
                                                            borderRadius: 9999,
                                                            background: "var(--surface-2)",
                                                            border: `1px solid ${T.border}`,
                                                            fontSize: 12.5,
                                                            color: T.textSec,
                                                        }}
                                                    >
                                                        <Loader2 size={12} className="animate-spin" style={{ color: T.gold }} />
                                                        <span>{msg.statusText}</span>
                                                    </div>
                                                )}

                                                {msg.content && <RichMessageContent content={msg.content} />}

                                                {msg.streaming && (
                                                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: msg.content ? -4 : 0 }}>
                                                        <span
                                                            className="animate-pulse"
                                                            style={{
                                                                display: "inline-block",
                                                                width: 7,
                                                                height: 15,
                                                                borderRadius: 2,
                                                                background: T.gold,
                                                            }}
                                                        />
                                                    </div>
                                                )}

                                                {/* Confirmation & Interactive Action Cards */}
                                                {msg.pending_actions && msg.pending_actions.length > 0 && (
                                                    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 4 }}>
                                                        {msg.pending_actions.map((pa) => (
                                                            <InteractiveActionCard
                                                                key={pa.action_id}
                                                                action={pa}
                                                                isBusy={busyActionId === pa.action_id}
                                                                isPro={isPro}
                                                                onConfirm={(override) => handleConfirmAction(pa, override)}
                                                                onCancel={() => handleCancelAction(pa)}
                                                            />
                                                        ))}
                                                    </div>
                                                )}

                                                {/* Upgrade CTA */}
                                                {msg.upgrade_prompt && (
                                                    <div
                                                        style={{
                                                            borderRadius: 12,
                                                            padding: "12px 14px",
                                                            background: T.goldSoft,
                                                            border: `1px solid ${T.goldBorder}`,
                                                            display: "flex",
                                                            justifyContent: "space-between",
                                                            alignItems: "center",
                                                            gap: 12,
                                                            flexWrap: "wrap",
                                                        }}
                                                    >
                                                        <div>
                                                            <div style={{ fontSize: 13, fontWeight: 600, color: T.gold }}>
                                                                {msg.upgrade_prompt.title}
                                                            </div>
                                                            <div style={{ fontSize: 12.5, color: T.textSec, marginTop: 2 }}>
                                                                {msg.upgrade_prompt.message}
                                                            </div>
                                                        </div>
                                                        <Link
                                                            href={msg.upgrade_prompt.cta_route}
                                                            style={{
                                                                height: 34,
                                                                padding: "0 16px",
                                                                borderRadius: 9999,
                                                                background: T.cta,
                                                                color: T.contrast,
                                                                textDecoration: "none",
                                                                fontSize: 12.5,
                                                                fontWeight: 700,
                                                                display: "inline-flex",
                                                                alignItems: "center",
                                                            }}
                                                        >
                                                            {msg.upgrade_prompt.cta_label}
                                                        </Link>
                                                    </div>
                                                )}

                                                {/* Workspace Deep Links */}
                                                {msg.next_steps && msg.next_steps.length > 0 && (
                                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                                                        {msg.next_steps.map((dl) => (
                                                            <Link
                                                                key={dl.route}
                                                                href={dl.route}
                                                                style={{
                                                                    display: "inline-flex",
                                                                    alignItems: "center",
                                                                    gap: 5,
                                                                    height: 28,
                                                                    padding: "0 10px",
                                                                    borderRadius: 9999,
                                                                    background: "var(--surface-2)",
                                                                    border: `1px solid ${T.border}`,
                                                                    color: T.textSec,
                                                                    textDecoration: "none",
                                                                    fontSize: 12,
                                                                }}
                                                            >
                                                                {dl.label} <ExternalLink size={11} />
                                                            </Link>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}

                            <div ref={messagesEndRef} />
                        </div>
                    </div>

                    {/* ── Centered Composer Bar with On-Demand @ Feature Popover ─────── */}
                    <div style={{ padding: "8px 20px 18px", flexShrink: 0 }}>
                        <div style={{ maxWidth: 780, margin: "0 auto", position: "relative" }} ref={popoverRef}>
                            {/* Floating @ Feature Picker Popover */}
                            {showTagPopover && !catalogLoading && filteredPopoverTags.length > 0 && (
                                <div
                                    style={{
                                        position: "absolute",
                                        bottom: "calc(100% + 10px)",
                                        left: 0,
                                        width: "min(440px, 100%)",
                                        maxHeight: 300,
                                        overflowY: "auto",
                                        background: "#131823",
                                        border: `1px solid ${T.borderMid}`,
                                        borderRadius: 12,
                                        padding: 6,
                                        boxShadow: "0 18px 48px rgba(0, 0, 0, 0.55)",
                                        zIndex: 30,
                                    }}
                                >
                                    <div
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "center",
                                            padding: "6px 10px",
                                            fontSize: 11,
                                            color: T.textDim,
                                            fontWeight: 600,
                                        }}
                                    >
                                        <span>Attach FounderHQ feature (@)</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPickerOpen(false);
                                                setMentionQuery(null);
                                            }}
                                            style={{
                                                background: "transparent",
                                                border: "none",
                                                color: T.textDim,
                                                cursor: "pointer",
                                                display: "inline-flex",
                                            }}
                                        >
                                            <X size={13} />
                                        </button>
                                    </div>
                                    {filteredPopoverTags.map((item) => {
                                        const isSelected = selectedTags.includes(item.tag);
                                        return (
                                            <button
                                                key={item.tag}
                                                type="button"
                                                onClick={() => selectTagFromPopover(item.tag)}
                                                style={{
                                                    width: "100%",
                                                    textAlign: "left",
                                                    padding: "9px 10px",
                                                    borderRadius: 8,
                                                    background: isSelected ? T.goldSoft : "transparent",
                                                    border: "none",
                                                    cursor: "pointer",
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                    gap: 10,
                                                }}
                                            >
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                                                        <span style={{ fontFamily: T.mono, fontSize: 12, fontWeight: 600, color: T.gold }}>
                                                            @{item.tag}
                                                        </span>
                                                        <span style={{ fontSize: 12.5, color: T.text, fontWeight: 500 }}>
                                                            {item.title}
                                                        </span>
                                                    </div>
                                                    <div
                                                        style={{
                                                            fontSize: 11.5,
                                                            color: T.textSec,
                                                            whiteSpace: "nowrap",
                                                            overflow: "hidden",
                                                            textOverflow: "ellipsis",
                                                            marginTop: 2,
                                                        }}
                                                    >
                                                        {item.description}
                                                    </div>
                                                </div>
                                                <span
                                                    style={{
                                                        fontFamily: T.mono,
                                                        fontSize: 10,
                                                        padding: "2px 7px",
                                                        borderRadius: 9999,
                                                        color: item.tier === "pro" ? T.gold : T.textDim,
                                                        background: item.tier === "pro" ? T.goldSoft : "var(--surface-2)",
                                                        flexShrink: 0,
                                                    }}
                                                >
                                                    {item.tier.toUpperCase()}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            {/* Rounded Elevated Input Box */}
                            <div
                                style={{
                                    background: T.card,
                                    border: `1px solid ${composerFocused ? T.goldBorder : T.borderMid}`,
                                    borderRadius: 16,
                                    padding: "10px 12px 10px 14px",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 8,
                                    transition: "border-color 0.15s ease",
                                }}
                            >
                                {/* Attached Tags Row (only rendered when user attached tags) */}
                                {selectedTags.length > 0 && (
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                        {selectedTags.map((tag) => (
                                            <span
                                                key={tag}
                                                style={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    gap: 5,
                                                    padding: "3px 9px",
                                                    borderRadius: 9999,
                                                    background: T.goldSoft,
                                                    border: `1px solid ${T.goldBorder}`,
                                                    fontFamily: T.mono,
                                                    fontSize: 11.5,
                                                    color: T.gold,
                                                }}
                                            >
                                                @{tag}
                                                <button
                                                    type="button"
                                                    onClick={() => toggleTag(tag)}
                                                    style={{
                                                        background: "transparent",
                                                        border: "none",
                                                        color: T.gold,
                                                        cursor: "pointer",
                                                        padding: 0,
                                                        display: "inline-flex",
                                                    }}
                                                >
                                                    <X size={11} />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                )}

                                <textarea
                                    ref={textareaRef}
                                    rows={1}
                                    value={input}
                                    onFocus={() => setComposerFocused(true)}
                                    onBlur={() => setComposerFocused(false)}
                                    onChange={(e) => handleInputChange(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Escape" && showTagPopover) {
                                            e.preventDefault();
                                            setPickerOpen(false);
                                            setMentionQuery(null);
                                            return;
                                        }
                                        if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            void sendMessage();
                                        }
                                    }}
                                    placeholder="Message FounderHQ Agent... type @ to attach features like @leads or @email"
                                    style={{
                                        width: "100%",
                                        background: "transparent",
                                        border: "none",
                                        color: T.text,
                                        fontSize: 14,
                                        lineHeight: 1.55,
                                        outline: "none",
                                        resize: "none",
                                        minHeight: 24,
                                        maxHeight: 168,
                                    }}
                                />

                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                        <button
                                            type="button"
                                            onClick={() => setPickerOpen((v) => !v)}
                                            style={{
                                                height: 28,
                                                padding: "0 10px",
                                                borderRadius: 9999,
                                                background: showTagPopover ? T.goldSoft : "var(--surface-2)",
                                                border: `1px solid ${showTagPopover ? T.goldBorder : T.border}`,
                                                color: showTagPopover ? T.gold : T.textSec,
                                                fontSize: 12,
                                                fontWeight: 500,
                                                cursor: "pointer",
                                                display: "inline-flex",
                                                alignItems: "center",
                                                gap: 5,
                                            }}
                                        >
                                            <AtSign size={12} /> Attach feature
                                        </button>
                                        <span style={{ fontSize: 11.5, color: T.textDim }}>
                                            Enter to send · Shift+Enter for new line
                                        </span>
                                    </div>

                                    <button
                                        type="button"
                                        disabled={sending || !input.trim()}
                                        onClick={() => void sendMessage()}
                                        title="Send message"
                                        style={{
                                            width: 36,
                                            height: 36,
                                            borderRadius: 9999,
                                            background: sending || !input.trim() ? "var(--border-subtle)" : T.cta,
                                            border: "none",
                                            color: sending || !input.trim() ? T.textDim : T.contrast,
                                            cursor: sending || !input.trim() ? "not-allowed" : "pointer",
                                            display: "inline-flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            transition: "background 0.15s ease",
                                        }}
                                    >
                                        {sending ? <Loader2 size={15} className="animate-spin" /> : <ArrowUp size={16} />}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}

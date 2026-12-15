"use client";
import React, { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { apiFetch, apiDownloadFile } from "@/lib/api";
import {
  ArrowLeft, CheckCircle2, AlertTriangle, FileText, Download,
  Database, ExternalLink, ShieldCheck, Loader2, Printer, Layers
} from "lucide-react";
import { toast, ToastProvider } from "@/components/ui/Toast";

const T = {
  gold: "var(--accent-violet, #FFFFFF)",
  goldMuted: "var(--accent-soft, rgba(59,130,246,0.14))",
  goldBorder: "var(--accent-border, rgba(59,130,246,0.34))",
  up: "#10b981",
  upBg: "rgba(16, 185, 129, 0.08)",
  cyan: "#06b6d4",
  cyanBg: "rgba(6, 182, 212, 0.08)",
  danger: "#ef4444",
  dangerBg: "rgba(239, 68, 68, 0.08)",
  text: "var(--text-primary, #F8FAFC)",
  textMuted: "var(--text-secondary, #94A3B8)",
  textDim: "var(--text-tertiary, #64748B)",
  border: "var(--border-subtle, rgba(255,255,255,0.07))",
  card: "var(--card-bg, #0C0C0E)",
  surface: "var(--surface-1, #121622)",
  mono: "'DM Mono', monospace",
};

interface ResearchReport {
  report_id: string;
  job_id: string;
  title: string;
  executive_summary: string;
  sections: Array<{
    section_name: string;
    agent_id: string;
    content: any;
    sources: any[];
    is_validated: boolean;
    confidence?: number;
  }>;
  validation_summary?: any;
  sources: any[];
  overall_confidence_score?: number;
  created_at: string;
}

function renderStructuredValue(val: any, depth = 0): React.ReactNode {
  if (val === null || val === undefined) return <span style={{ color: T.textDim }}>—</span>;
  if (typeof val === "boolean") return <span>{val ? "Yes" : "No"}</span>;
  if (typeof val === "number" || typeof val === "string") {
    return <span style={{ color: T.textMuted, lineHeight: 1.55 }}>{String(val)}</span>;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return <span style={{ color: T.textDim }}>None</span>;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
        {val.map((item, idx) => (
          <div key={idx} style={{
            padding: typeof item === "object" ? "10px 12px" : "4px 10px",
            background: typeof item === "object" ? T.surface : "transparent",
            border: typeof item === "object" ? `1px solid ${T.border}` : "none",
            borderRadius: typeof item === "object" ? 12 : 0,
            borderLeft: typeof item !== "object" ? `2px solid ${T.cyan}` : undefined,
            fontSize: 12.5,
          }}>
            {renderStructuredValue(item, depth + 1)}
          </div>
        ))}
      </div>
    );
  }
  if (typeof val === "object") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {Object.entries(val).map(([k, v]) => (
          <div key={k} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{
              fontFamily: T.mono, fontSize: 9.5, color: T.gold,
              textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em"
            }}>
              {k.replace(/_/g, " ")}
            </span>
            <div style={{ fontSize: 12.5 }}>{renderStructuredValue(v, depth + 1)}</div>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

export default function ResearchReportPage() {
  const router = useRouter();
  const params = useParams<{ reportId: string }>();
  const reportId = params?.reportId;

  const [report, setReport] = useState<ResearchReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!reportId) return;
    (async () => {
      try {
        const data = await apiFetch(`/rnd/research/reports/${reportId}`);
        setReport(data);
      } catch (e: any) {
        toast("error", "Report Load Failed", e.message || "Could not fetch research report");
      } finally {
        setLoading(false);
      }
    })();
  }, [reportId]);

  const handleExportMarkdown = async () => {
    if (!reportId) return;
    setExporting(true);
    try {
      await apiDownloadFile(
        `/rnd/research/reports/${reportId}/export`,
        `founderhq-research-${reportId.slice(0, 8)}.md`
      );
      toast("success", "Exported", "Markdown research dossier downloaded.");
    } catch (e: any) {
      toast("error", "Export Failed", e.message);
    } finally {
      setExporting(false);
    }
  };

  const borderLine = `1px solid ${T.border}`;

  return (
    <DashboardLayout>
      <ToastProvider />
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600;700&display=swap');`}</style>

      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "28px 24px 80px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 22 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={() => router.push(report ? `/rnd/${report.job_id}` : "/rnd")}
              style={{
                background: "transparent", border: borderLine, borderRadius: 12, padding: "6px 12px",
                color: T.textMuted, cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
                fontFamily: T.mono, fontSize: 10
              }}
            >
              <ArrowLeft size={12} /> Back to Workspace
            </button>
            <button
              onClick={() => router.push("/rnd/history")}
              style={{
                background: "transparent", border: borderLine, borderRadius: 12, padding: "6px 12px",
                color: T.textMuted, cursor: "pointer", fontFamily: T.mono, fontSize: 10
              }}
            >
              Job History
            </button>
          </div>

          {report && (
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={handleExportMarkdown}
                disabled={exporting}
                style={{
                  padding: "7px 14px", background: T.upBg, border: "1px solid rgba(16,185,129,0.35)", borderRadius: 12,
                  color: T.up, fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                  cursor: exporting ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 6
                }}
              >
                <Download size={12} /> {exporting ? "Exporting..." : "Export Markdown"}
              </button>
              <button
                onClick={() => window.print()}
                style={{
                  padding: "7px 14px", background: "transparent", border: borderLine, borderRadius: 12,
                  color: T.textMuted, fontFamily: T.mono, fontSize: 10,
                  cursor: "pointer", display: "flex", alignItems: "center", gap: 6
                }}
              >
                <Printer size={12} /> Print / Save PDF
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: "80px 0", gap: 10, alignItems: "center" }}>
            <Loader2 size={22} className="animate-spin" style={{ color: T.cyan }} />
            <span style={{ fontFamily: T.mono, fontSize: 12, color: T.textMuted }}>Loading research report...</span>
          </div>
        ) : !report ? (
          <div style={{ background: T.card, border: borderLine, borderRadius: 14, padding: 48, textAlign: "center" }}>
            <AlertTriangle size={28} style={{ color: T.danger, margin: "0 auto 12px" }} />
            <p style={{ color: T.textMuted, fontFamily: T.mono, fontSize: 12 }}>Research report not found or access denied.</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Header Card */}
            <div style={{ background: T.card, border: borderLine, borderRadius: 14, padding: 24 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
                <span style={{
                  fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, padding: "2px 8px",
                  background: T.upBg, border: "1px solid rgba(16,185,129,0.3)", borderRadius: 8, color: T.up,
                  display: "inline-flex", alignItems: "center", gap: 5
                }}>
                  <CheckCircle2 size={11} /> FINAL INTELLIGENCE REPORT
                </span>
                {report.overall_confidence_score !== undefined && (
                  <span style={{
                    fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, padding: "2px 8px",
                    background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 8, color: T.gold
                  }}>
                    CONFIDENCE: {Math.round(report.overall_confidence_score * 100)}%
                  </span>
                )}
                <span style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textDim }}>
                  Generated {new Date(report.created_at).toLocaleString()}
                </span>
              </div>
              <h1 style={{ fontSize: 22, fontWeight: 700, color: T.text, margin: "0 0 12px" }}>
                {report.title}
              </h1>
              <div style={{
                padding: 14, background: T.surface, border: borderLine, borderRadius: 12,
                borderLeft: `3px solid ${T.gold}`, fontSize: 13.5, color: T.textMuted, lineHeight: 1.65
              }}>
                {report.executive_summary}
              </div>
              <p style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textDim, margin: "12px 0 0" }}>
                Evidence Notice: Estimates derived from AI analysis are separated from verified facts. Review the Evidence & Validation Summary below before high-stakes capital commitments.
              </p>
            </div>

            {/* Sections */}
            {report.sections?.map((sec, idx) => (
              <div key={idx} style={{ background: T.card, border: borderLine, borderRadius: 14, padding: 20 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 10, marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Layers size={14} style={{ color: T.cyan }} />
                    <h2 style={{ fontFamily: T.mono, fontSize: 11, fontWeight: 700, color: T.text, textTransform: "uppercase", margin: 0 }}>
                      {sec.section_name}
                    </h2>
                  </div>
                  <span style={{
                    fontFamily: T.mono, fontSize: 9, padding: "2px 7px",
                    background: sec.is_validated ? T.upBg : T.goldMuted,
                    border: `1px solid ${sec.is_validated ? "rgba(16,185,129,0.3)" : T.goldBorder}`, borderRadius: 8,
                    color: sec.is_validated ? T.up : T.gold
                  }}>
                    {sec.is_validated ? "VALIDATED" : "PRELIMINARY"}
                  </span>
                </div>
                {renderStructuredValue(sec.content)}
              </div>
            ))}

            {/* Sources Ledger */}
            {report.sources && report.sources.length > 0 && (
              <div style={{ background: T.card, border: borderLine, borderRadius: 14, padding: 20 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, borderBottom: borderLine, paddingBottom: 10, marginBottom: 14 }}>
                  <Database size={14} style={{ color: T.gold }} />
                  <h2 style={{ fontFamily: T.mono, fontSize: 11, fontWeight: 700, color: T.text, textTransform: "uppercase", margin: 0 }}>
                    Centralized Evidence & Source Ledger ({report.sources.length})
                  </h2>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {report.sources.map((src: any, i: number) => (
                    <div key={i} style={{
                      padding: "10px 12px", background: T.surface, border: borderLine, borderRadius: 12,
                      display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12
                    }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, color: T.text, fontWeight: 600 }}>
                          {src.title || src.url || `Source ${i + 1}`}
                        </div>
                        <div style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textDim, marginTop: 2 }}>
                          {src.publisher || "AI Intelligence"} · {src.source_type || "ai_analysis"} · status: {src.verification_status || "ai_estimate"}
                          {src.confidence !== undefined ? ` · confidence: ${Math.round(src.confidence * 100)}%` : ""}
                        </div>
                      </div>
                      {src.url && (
                        <a href={src.url} target="_blank" rel="noreferrer" style={{ color: T.cyan }}>
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

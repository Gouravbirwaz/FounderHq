"use client";
import React, { useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { apiFetch, apiDownloadFile } from "@/lib/api";
import { useResearchSSE } from "@/hooks/useResearchSSE";
import {
  ArrowLeft, CheckCircle2, Loader2,
  AlertTriangle, FileText, ExternalLink,
  Activity, Database, TrendingUp, Users, Lightbulb,
  Map, BarChart2, Shield, Wifi, WifiOff, Download,
  BookOpen, ChevronDown, ChevronRight, StopCircle,
  RotateCcw, CheckSquare, BookmarkPlus, Search, ShieldCheck
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast, ToastProvider } from "@/components/ui/Toast";

// ─── Design Tokens ────────────────────────────────────────────────────────────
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
  purple: "#a855f7",
  purpleBg: "rgba(168, 85, 247, 0.08)",
  text: "var(--text-primary, #F8FAFC)",
  textMuted: "var(--text-secondary, #94A3B8)",
  textDim: "var(--text-tertiary, #64748B)",
  border: "var(--border-subtle, rgba(255,255,255,0.07))",
  borderStrong: "var(--border-default, rgba(255,255,255,0.14))",
  card: "var(--card-bg, #0C0C0E)",
  surface: "var(--surface-1, #121622)",
  mono: "'DM Mono', monospace",
};

// ─── Agent Metadata (1:1 with agentic-service supervisor & executors) ────────
const AGENT_DISPLAY_NAMES: Record<string, string> = {
  research_agent: "Research Collector",
  market_intelligence_agent: "Market Intelligence",
  competitor_intelligence_agent: "Competitor Intelligence",
  case_study_agent: "Case Study Analyst",
  financial_analyst_agent: "Financial Analyst",
  customer_discovery_agent: "Customer Discovery",
  strategy_agent: "Strategy Advisor",
  validation_agent: "Evidence Validator",
  execution_planner_agent: "Execution Planner",
};

function formatAgentName(agentId: string): string {
  return AGENT_DISPLAY_NAMES[agentId] || agentId.replace(/_agent$/, "").replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

function agentIcon(agentId: string) {
  if (agentId.includes("research")) return <Search size={14} />;
  if (agentId.includes("market")) return <TrendingUp size={14} />;
  if (agentId.includes("competitor")) return <Shield size={14} />;
  if (agentId.includes("financial")) return <BarChart2 size={14} />;
  if (agentId.includes("case")) return <BookOpen size={14} />;
  if (agentId.includes("customer")) return <Users size={14} />;
  if (agentId.includes("strategy")) return <Lightbulb size={14} />;
  if (agentId.includes("execution")) return <Map size={14} />;
  if (agentId.includes("validation")) return <ShieldCheck size={14} />;
  return <Activity size={14} />;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; border: string }> = {
  pending:                { label: "Pending",               color: T.textMuted, bg: "rgba(148,163,184,0.08)", border: "rgba(148,163,184,0.2)" },
  planning:               { label: "Planning",              color: T.gold,      bg: T.goldMuted,              border: T.goldBorder },
  running:                { label: "Running",               color: T.cyan,      bg: T.cyanBg,                 border: "rgba(6,182,212,0.3)" },
  waiting_for_dependency: { label: "Waiting on Dependency", color: T.gold,      bg: T.goldMuted,              border: T.goldBorder },
  validating:             { label: "Validating",            color: T.purple,    bg: T.purpleBg,               border: "rgba(168,85,247,0.3)" },
  retrying:               { label: "Retrying",              color: T.gold,      bg: T.goldMuted,              border: T.goldBorder },
  completed:              { label: "Completed",             color: T.up,        bg: T.upBg,                   border: "rgba(16,185,129,0.3)" },
  partial:                { label: "Partial",               color: "#f59e0b",   bg: "rgba(245,158,11,0.08)",  border: "rgba(245,158,11,0.35)" },
  failed:                 { label: "Failed",                color: T.danger,    bg: T.dangerBg,               border: "rgba(239,68,68,0.3)" },
  cancelled:              { label: "Cancelled",             color: T.textDim,   bg: "rgba(100,116,139,0.08)", border: "rgba(100,116,139,0.2)" },
};

function StatusBadge({ status, size = "sm" }: { status: string; size?: "sm" | "md" }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
  const isRunning = ["running", "planning", "validating", "retrying"].includes(status);
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      padding: size === "md" ? "4px 10px" : "2px 7px",
      background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 12,
      fontFamily: T.mono, fontSize: size === "md" ? 10.5 : 9,
      fontWeight: 700, color: cfg.color, letterSpacing: "0.06em",
      textTransform: "uppercase"
    }}>
      <span style={{
        width: 6, height: 6, borderRadius: "50%", background: cfg.color,
        display: "inline-block",
        animation: isRunning ? "pulse-dot 1.4s ease-in-out infinite" : "none"
      }} />
      {cfg.label}
    </span>
  );
}

function ProgressBar({ progress, color = T.cyan }: { progress: number; color?: string }) {
  return (
    <div style={{ height: 4, background: "var(--border-subtle)", overflow: "hidden", borderRadius: 2 }}>
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        style={{ height: "100%", background: color, borderRadius: 2 }}
      />
    </div>
  );
}

const RESULT_SECTIONS = [
  { key: "research_agent",                label: "Background Research & Facts",    icon: <Search size={13} /> },
  { key: "market_intelligence_agent",     label: "Market Intelligence (TAM/SAM)",  icon: <TrendingUp size={13} /> },
  { key: "competitor_intelligence_agent", label: "Competitor Landscape",           icon: <Shield size={13} /> },
  { key: "case_study_agent",              label: "Startup Case Studies",           icon: <BookOpen size={13} /> },
  { key: "financial_analyst_agent",       label: "Financials & Unit Economics",    icon: <BarChart2 size={13} /> },
  { key: "customer_discovery_agent",      label: "Customer Discovery",             icon: <Users size={13} /> },
  { key: "strategy_agent",                label: "Strategic Recommendations",      icon: <Lightbulb size={13} /> },
  { key: "validation_agent",              label: "Evidence & Claim Validation",    icon: <ShieldCheck size={13} /> },
  { key: "execution_planner_agent",       label: "Actionable Execution Plan",      icon: <Map size={13} /> },
];

function renderFindingsNode(val: any): React.ReactNode {
  if (val === null || val === undefined) return <span style={{ color: T.textDim }}>—</span>;
  if (typeof val === "boolean") return <span>{val ? "Yes" : "No"}</span>;
  if (typeof val === "number" || typeof val === "string") {
    return <span style={{ color: T.textMuted, lineHeight: 1.55 }}>{String(val)}</span>;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return <span style={{ color: T.textDim }}>None reported</span>;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
        {val.map((item, idx) => (
          <div key={idx} style={{
            padding: typeof item === "object" ? "9px 11px" : "3px 10px",
            background: typeof item === "object" ? T.surface : "transparent",
            border: typeof item === "object" ? `1px solid ${T.border}` : "none",
            borderRadius: typeof item === "object" ? 12 : 0,
            borderLeft: typeof item !== "object" ? `2px solid ${T.cyan}` : undefined,
            fontSize: 12,
          }}>
            {renderFindingsNode(item)}
          </div>
        ))}
      </div>
    );
  }
  if (typeof val === "object") {
    return (
      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 8 }}>
        {Object.entries(val).map(([k, v]) => (
          <div key={k} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{
              fontFamily: T.mono, fontSize: 9, color: T.gold,
              textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em"
            }}>
              {k.replace(/_/g, " ")}
            </span>
            <div style={{ fontSize: 12.5 }}>{renderFindingsNode(v)}</div>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

function ResultBlock({
  sectionKey, label, icon, agentOutput, isValidated
}: {
  sectionKey: string; label: string; icon: React.ReactNode; agentOutput: any; isValidated: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const findings = agentOutput?.findings ?? agentOutput;
  const confidence = agentOutput?.confidence;
  const isValidationSection = sectionKey === "validation_agent";
  const isPartial = agentOutput?.status === "partial";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      style={{
        background: T.card,
        border: `1px solid ${T.border}`, borderRadius: 12,
        overflow: "hidden",
        marginBottom: 12
      }}
    >
      <div
        onClick={() => setExpanded(e => !e)}
        style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "12px 14px", cursor: "pointer",
          borderBottom: expanded ? `1px solid ${T.border}` : "none",
          gap: 10, flexWrap: "wrap"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <span style={{ color: T.cyan }}>{icon}</span>
          <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.text, textTransform: "uppercase", letterSpacing: "0.07em" }}>
            {label}
          </span>
          {typeof confidence === "number" && confidence > 0 && (
            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
              ({Math.round(confidence * 100)}% conf.)
            </span>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {isPartial ? (
            <span style={{
              fontFamily: T.mono, fontSize: 8.5, color: T.danger,
              background: T.dangerBg, border: "1px solid rgba(239,68,68,0.25)", borderRadius: 8,
              padding: "1px 6px"
            }}>PARTIAL OUTPUT</span>
          ) : isValidationSection || isValidated ? (
            <span style={{
              fontFamily: T.mono, fontSize: 8.5, color: T.up,
              background: T.upBg, border: "1px solid rgba(16,185,129,0.25)", borderRadius: 8,
              padding: "1px 6px"
            }}>VALIDATED</span>
          ) : (
            <span style={{
              fontFamily: T.mono, fontSize: 8.5, color: T.gold,
              background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 8,
              padding: "1px 6px"
            }}>PRELIMINARY — Awaiting Validation</span>
          )}
          {expanded ? <ChevronDown size={12} style={{ color: T.textDim }} /> : <ChevronRight size={12} style={{ color: T.textDim }} />}
        </div>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div style={{ padding: "14px", overflowX: "auto" }}>
              {renderFindingsNode(findings)}
              {agentOutput?.disclaimer && (
                <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, marginTop: 12, paddingTop: 8, borderTop: `1px solid ${T.border}`, marginBottom: 0 }}>
                  {agentOutput.disclaimer}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export default function ResearchWorkspacePage() {
  const router = useRouter();
  const params = useParams<{ jobId: string }>();
  const jobId = params?.jobId ?? null;
  const { jobState, connected, error: loadError, refresh } = useResearchSSE(jobId);

  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [creatingTasks, setCreatingTasks] = useState(false);
  const [savingDossier, setSavingDossier] = useState(false);
  const [exporting, setExporting] = useState(false);

  const borderLine = `1px solid ${T.border}`;
  const selectedAgents = jobState?.selected_agents || [];
  const failedAgentsCount = selectedAgents.filter(
    (aid) => jobState?.agent_statuses?.[aid]?.status === "failed"
  ).length;
  const completedAgentsCount = Object.keys(jobState?.intermediate_results || {}).length;
  const isPartialOutcome = Boolean(
    jobState &&
    (jobState.status === "partial" ||
      (jobState.status === "completed" && failedAgentsCount > 0))
  );
  const effectiveStatus = isPartialOutcome ? "partial" : (jobState?.status || "pending");
  const displayProgress =
    isPartialOutcome && selectedAgents.length > 0
      ? Math.min(95, Math.round((completedAgentsCount / selectedAgents.length) * 100))
      : (jobState?.overall_progress ?? 0);
  const canResume = Boolean(
    jobState &&
    (["failed", "cancelled", "partial"].includes(jobState.status) || isPartialOutcome)
  );
  const isTerminal = Boolean(
    jobState && ["completed", "partial", "failed", "cancelled"].includes(jobState.status)
  );
  const isValidated = Boolean(
    jobState?.agent_statuses?.["validation_agent"]?.status === "completed"
  );

  const handleCancel = async () => {
    if (!jobId || !confirm("Cancel this research job?")) return;
    setCancelling(true);
    try {
      await apiFetch(`/rnd/research/jobs/${jobId}/cancel`, { method: "POST" });
      toast("info", "Job Cancelled", "Research job has been cancelled.");
      await refresh();
    } catch (e: any) {
      toast("error", "Cancel Failed", e.message);
    } finally {
      setCancelling(false);
    }
  };

  const handleRetry = async () => {
    if (!jobId) return;
    setRetrying(true);
    try {
      await apiFetch(`/rnd/research/jobs/${jobId}/resume`, { method: "POST" });
      toast("success", "Resuming From Checkpoint", "Research job re-queued for remaining agents.");
      await refresh();
    } catch (e: any) {
      toast("error", "Resume Failed", e.message);
    } finally {
      setRetrying(false);
    }
  };

  const handleCreateTasks = async () => {
    if (!jobId) return;
    setCreatingTasks(true);
    try {
      const res = await apiFetch(`/rnd/research/jobs/${jobId}/create-tasks`, {
        method: "POST",
        body: JSON.stringify({ approve_all: true }),
      });
      toast("success", "Workspace Tasks Created", res.message || `Created ${res.created_count} tasks.`);
      await refresh();
    } catch (e: any) {
      toast("error", "Task Creation Failed", e.message);
    } finally {
      setCreatingTasks(false);
    }
  };

  const handleSaveDossier = async () => {
    if (!jobId) return;
    setSavingDossier(true);
    try {
      const res = await apiFetch(`/rnd/research/jobs/${jobId}/save-dossier`, { method: "POST" });
      toast("success", "Saved to R&D Dossiers", res.message || "Research dossier saved.");
      await refresh();
    } catch (e: any) {
      toast("error", "Save Failed", e.message);
    } finally {
      setSavingDossier(false);
    }
  };

  const handleExportReport = async () => {
    if (!jobState?.final_report_id) return;
    setExporting(true);
    try {
      await apiDownloadFile(
        `/rnd/research/reports/${jobState.final_report_id}/export`,
        `founderhq-research-${jobState.final_report_id.slice(0, 8)}.md`
      );
      toast("success", "Report Downloaded", "Markdown research report saved.");
    } catch (e: any) {
      toast("error", "Export Failed", e.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <DashboardLayout>
      <ToastProvider />
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600;700&display=swap');
        @keyframes pulse-dot {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.4; transform: scale(0.8); }
        }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>

      <div style={{ maxWidth: 1440, margin: "0 auto", padding: "24px 24px 80px" }}>

        {/* ── Header ── */}
        <div style={{ marginBottom: 24, borderBottom: borderLine, paddingBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
            <button
              onClick={() => router.push("/rnd")}
              style={{
                background: "transparent", border: borderLine, borderRadius: 8, padding: "5px 10px",
                color: T.textMuted, cursor: "pointer", display: "flex", alignItems: "center", gap: 5,
                fontFamily: T.mono, fontSize: 10
              }}
            >
              <ArrowLeft size={12} /> Back to R&amp;D Studio
            </button>
            <button
              onClick={() => router.push("/rnd/history")}
              style={{
                background: "transparent", border: borderLine, borderRadius: 8, padding: "5px 10px",
                color: T.textMuted, cursor: "pointer", fontFamily: T.mono, fontSize: 10
              }}
            >
              All Research Jobs
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
              {connected ? (
                <><Wifi size={12} style={{ color: T.up }} /><span style={{ fontFamily: T.mono, fontSize: 9, color: T.up }}>LIVE SSE STREAM</span></>
              ) : (
                <><WifiOff size={12} style={{ color: T.textDim }} /><span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>{isTerminal ? effectiveStatus.toUpperCase() : "FALLBACK POLLING"}</span></>
              )}
            </div>
          </div>

          {loadError ? (
            <div style={{ background: T.dangerBg, border: "1px solid rgba(239,68,68,0.3)", borderRadius: 12, padding: 18 }}>
              <p style={{ fontFamily: T.mono, fontSize: 12, color: T.danger, margin: 0 }}>{loadError}</p>
            </div>
          ) : jobState ? (
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
                  <StatusBadge status={effectiveStatus} size="md" />
                  <span style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textDim }}>
                    JOB: {jobState.job_id.slice(0, 8)} · {new Date(jobState.created_at).toLocaleString()}
                  </span>
                  {jobState.current_stage && (
                    <span style={{ fontFamily: T.mono, fontSize: 9.5, color: T.gold }}>
                      STAGE: {(isPartialOutcome ? "completed_partial" : jobState.current_stage).replace(/_/g, " ").toUpperCase()}
                    </span>
                  )}
                </div>
                <h1 style={{ fontSize: 21, fontWeight: 700, color: T.text, margin: "0 0 6px", maxWidth: 780 }}>
                  {jobState.interpreted_intent || jobState.original_request}
                </h1>
                {jobState.interpreted_intent && jobState.interpreted_intent !== jobState.original_request && (
                  <p style={{ fontFamily: T.mono, fontSize: 10.5, color: T.textDim, margin: 0 }}>
                    Prompt: &quot;{jobState.original_request}&quot;
                  </p>
                )}
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {!isTerminal && (
                    <button
                      onClick={handleCancel}
                      disabled={cancelling}
                      style={{
                        padding: "7px 14px", background: T.dangerBg,
                        border: "1px solid rgba(239,68,68,0.3)", borderRadius: 12, color: T.danger,
                        fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                        cursor: cancelling ? "not-allowed" : "pointer",
                        display: "flex", alignItems: "center", gap: 6
                      }}
                    >
                      <StopCircle size={12} />
                      {cancelling ? "Cancelling..." : "Cancel Job"}
                    </button>
                  )}
                  {canResume && (
                    <button
                      onClick={handleRetry}
                      disabled={retrying}
                      style={{
                        padding: "7px 14px", background: T.goldMuted,
                        border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold,
                        fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                        cursor: retrying ? "not-allowed" : "pointer",
                        display: "flex", alignItems: "center", gap: 6
                      }}
                    >
                      <RotateCcw size={12} />
                      {retrying ? "Resuming..." : "Resume From Checkpoint"}
                    </button>
                  )}
                </div>
                <div style={{ width: 240 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>Workflow Progress</span>
                    <span style={{ fontFamily: T.mono, fontSize: 9, color: effectiveStatus === "completed" ? T.up : effectiveStatus === "partial" ? "#f59e0b" : effectiveStatus === "failed" ? T.danger : T.cyan, fontWeight: 700 }}>
                      {displayProgress}%
                    </span>
                  </div>
                  <ProgressBar
                    progress={displayProgress}
                    color={effectiveStatus === "completed" ? T.up : effectiveStatus === "partial" ? "#f59e0b" : effectiveStatus === "failed" ? T.danger : T.cyan}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Loader2 size={18} style={{ color: T.cyan, animation: "spin 1s linear infinite" }} />
              <span style={{ fontFamily: T.mono, fontSize: 12, color: T.textMuted }}>Loading research workspace...</span>
            </div>
          )}
        </div>

        {/* ── Main Grid ── */}
        {jobState && (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(300px, 360px) 1fr", gap: 20, alignItems: "start" }}>

            {/* ── LEFT COLUMN: Plan, Agents, Sources ── */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Research Plan Panel */}
              <div style={{ background: T.card, border: borderLine, borderRadius: 12, padding: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12, borderBottom: borderLine, paddingBottom: 10 }}>
                  <FileText size={13} style={{ color: T.gold }} />
                  <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.text, textTransform: "uppercase", letterSpacing: "0.07em" }}>
                    Supervisor Execution Plan
                  </span>
                </div>

                {jobState.research_plan?.research_scope && (
                  <p style={{ fontSize: 11.5, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.5 }}>
                    {jobState.research_plan.research_scope}
                  </p>
                )}

                {jobState.research_plan?.execution_phases && jobState.research_plan.execution_phases.length > 0 && (
                  <div style={{ marginBottom: 12 }}>
                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", display: "block", marginBottom: 6 }}>
                      Execution Phases (Parallel &amp; Sequential)
                    </span>
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {jobState.research_plan.execution_phases.map((phase, pIdx) => (
                        <div key={pIdx} style={{
                          padding: "6px 8px", background: T.surface, border: borderLine, borderRadius: 12,
                          fontFamily: T.mono, fontSize: 9.5, color: T.textMuted
                        }}>
                          <span style={{ color: T.gold, fontWeight: 700 }}>P{pIdx + 1}:</span>{" "}
                          {phase.map(a => formatAgentName(a)).join(" + ")}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {jobState.selected_agents?.length === 0 && (
                  <p style={{ fontFamily: T.mono, fontSize: 10.5, color: T.textDim, margin: 0 }}>
                    Supervisor is analyzing intent and selecting specialized agents...
                  </p>
                )}
              </div>

              {/* Agent Status Grid */}
              {jobState.selected_agents?.length > 0 && (
                <div style={{ background: T.card, border: borderLine, borderRadius: 12, padding: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12, borderBottom: borderLine, paddingBottom: 10 }}>
                    <Activity size={13} style={{ color: T.cyan }} />
                    <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.text, textTransform: "uppercase", letterSpacing: "0.07em" }}>
                      Selected Agents ({jobState.selected_agents.length})
                    </span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {jobState.selected_agents.map(agentId => {
                      const agSt = jobState.agent_statuses?.[agentId] || { status: "pending" };
                      const status = agSt.status || "pending";
                      const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
                      const isRunning = status === "running";
                      return (
                        <div key={agentId} style={{
                          padding: "10px 12px",
                          background: isRunning ? "rgba(6,182,212,0.05)" : "var(--surface-1)",
                          border: isRunning ? "1px solid rgba(6,182,212,0.25)" : borderLine, borderRadius: 12,
                        }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span style={{ color: cfg.color }}>{agentIcon(agentId)}</span>
                              <span style={{ fontFamily: T.mono, fontSize: 10.5, fontWeight: 600, color: T.text }}>
                                {formatAgentName(agentId)}
                              </span>
                            </div>
                            <StatusBadge status={status} />
                          </div>
                          {agSt.description && (
                            <p style={{ fontSize: 11, color: T.textDim, margin: "4px 0 0", lineHeight: 1.4 }}>
                              {agSt.description}
                            </p>
                          )}
                          {agSt.error && (
                            <p style={{ fontSize: 10, color: T.danger, margin: "4px 0 0", fontFamily: T.mono }}>
                              {agSt.error}
                            </p>
                          )}
                          {(agSt.started_at || agSt.completed_at) && (
                            <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, display: "block", marginTop: 4 }}>
                              {agSt.completed_at
                                ? `Completed: ${new Date(agSt.completed_at).toLocaleTimeString()}`
                                : agSt.started_at
                                ? `Started: ${new Date(agSt.started_at).toLocaleTimeString()}`
                                : ""}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Sources Panel */}
              <div style={{ background: T.card, border: borderLine, borderRadius: 12, padding: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12, borderBottom: borderLine, paddingBottom: 10 }}>
                  <Database size={13} style={{ color: T.textMuted }} />
                  <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.text, textTransform: "uppercase", letterSpacing: "0.07em" }}>
                    Evidence &amp; Sources ({jobState.source_references?.length || 0})
                  </span>
                </div>
                {(!jobState.source_references || jobState.source_references.length === 0) ? (
                  <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, margin: 0 }}>
                    Evidence records will stream here as agents complete.
                  </p>
                ) : (
                  <div className="custom-scrollbar" style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 300, overflowY: "auto", paddingRight: 4 }}>
                    {jobState.source_references.map((src: any, idx: number) => (
                      <div key={idx} style={{
                        padding: "7px 10px", background: T.surface, border: borderLine, borderRadius: 12,
                        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8
                      }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 11, color: T.textMuted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {src.title || src.url || `Source ${idx + 1}`}
                          </div>
                          <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim }}>
                            {src.source_type || "ai_analysis"} · {src.verification_status || "ai_estimate"}
                          </span>
                        </div>
                        {src.url && (
                          <a href={src.url} target="_blank" rel="noreferrer" style={{ color: T.cyan, flexShrink: 0 }}>
                            <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* ── RIGHT COLUMN: Final Report, Actions, Errors, Progressive Results ── */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Final Report & FounderHQ Integrations Card */}
              <AnimatePresence>
                {(jobState.status === "completed" || jobState.status === "partial") && jobState.final_report_id && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={{
                      background: isPartialOutcome ? "rgba(245,158,11,0.06)" : "rgba(16,185,129,0.06)",
                      border: isPartialOutcome ? "1px solid rgba(245,158,11,0.35)" : "1px solid rgba(16,185,129,0.3)",
                      borderRadius: 14,
                      padding: 20,
                      display: "flex", flexDirection: "column", gap: 14
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        {isPartialOutcome ? (
                          <AlertTriangle size={20} style={{ color: "#f59e0b" }} />
                        ) : (
                          <CheckCircle2 size={20} style={{ color: T.up }} />
                        )}
                        <div>
                          <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: isPartialOutcome ? "#f59e0b" : T.up, textTransform: "uppercase", letterSpacing: "0.07em" }}>
                            {isPartialOutcome
                              ? `Partial Research Report — ${completedAgentsCount}/${selectedAgents.length} Agents Succeeded`
                              : "Research Complete — Final Report Ready"}
                          </div>
                          <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>
                            {isPartialOutcome
                              ? `${failedAgentsCount} agent${failedAgentsCount === 1 ? "" : "s"} timed out or failed. Review partial findings below or retry failed agents.`
                              : "Persisted intelligence dossier with evidence validation is ready."}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {isPartialOutcome && canResume && (
                          <button
                            onClick={handleRetry}
                            disabled={retrying}
                            style={{
                              padding: "8px 14px", background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.4)", borderRadius: 12,
                              color: "#f59e0b", fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                              cursor: retrying ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 6
                            }}
                          >
                            <RotateCcw size={13} /> {retrying ? "Retrying..." : "Retry Failed Agents"}
                          </button>
                        )}
                        <button
                          onClick={() => router.push(`/rnd/reports/${jobState.final_report_id}`)}
                          style={{
                            padding: "8px 14px", background: T.upBg, border: "1px solid rgba(16,185,129,0.4)", borderRadius: 12,
                            color: T.up, fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                            cursor: "pointer", display: "flex", alignItems: "center", gap: 6
                          }}
                        >
                          <FileText size={13} /> View Report
                        </button>
                        <button
                          onClick={handleExportReport}
                          disabled={exporting}
                          style={{
                            padding: "8px 14px", background: "var(--surface-2)", border: borderLine, borderRadius: 12,
                            color: T.textMuted, fontFamily: T.mono, fontSize: 10,
                            cursor: exporting ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 6
                          }}
                        >
                          <Download size={13} /> {exporting ? "Exporting..." : "Export Markdown"}
                        </button>
                      </div>
                    </div>

                    {/* FounderHQ Workspace Integration Actions */}
                    <div style={{
                      paddingTop: 12,
                      borderTop: isPartialOutcome ? "1px solid rgba(245,158,11,0.2)" : "1px solid rgba(16,185,129,0.18)",
                      display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap"
                    }}>
                      <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>
                        FounderHQ Actions:
                      </span>
                      <button
                        onClick={handleCreateTasks}
                        disabled={creatingTasks}
                        style={{
                          padding: "6px 12px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                          color: T.gold, fontFamily: T.mono, fontSize: 9.5, fontWeight: 700,
                          cursor: creatingTasks ? "not-allowed" : "pointer",
                          display: "flex", alignItems: "center", gap: 6
                        }}
                      >
                        <CheckSquare size={12} />
                        {creatingTasks ? "Creating Tasks..." : `Approve & Create Workspace Tasks${jobState.converted_task_ids?.length ? ` (${jobState.converted_task_ids.length} created)` : ""}`}
                      </button>
                      <button
                        onClick={handleSaveDossier}
                        disabled={savingDossier || Boolean(jobState.saved_dossier_id)}
                        style={{
                          padding: "6px 12px", background: T.cyanBg, border: "1px solid rgba(6,182,212,0.3)", borderRadius: 12,
                          color: T.cyan, fontFamily: T.mono, fontSize: 9.5, fontWeight: 700,
                          cursor: savingDossier || jobState.saved_dossier_id ? "default" : "pointer",
                          display: "flex", alignItems: "center", gap: 6
                        }}
                      >
                        <BookmarkPlus size={12} />
                        {jobState.saved_dossier_id ? "Saved to R&D Dossiers" : savingDossier ? "Saving..." : "Save to R&D Dossiers"}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Errors / Warnings Panel */}
              {jobState.errors && jobState.errors.length > 0 && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  style={{ background: T.dangerBg, border: "1px solid rgba(239,68,68,0.3)", borderRadius: 12, padding: 16 }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <AlertTriangle size={14} style={{ color: T.danger }} />
                      <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.danger, textTransform: "uppercase" }}>
                        Errors &amp; Warnings ({jobState.errors.length})
                      </span>
                    </div>
                    {canResume && (
                      <button
                        onClick={handleRetry}
                        disabled={retrying}
                        style={{
                          padding: "5px 12px", background: T.dangerBg,
                          border: "1px solid rgba(239,68,68,0.4)", borderRadius: 8, color: T.danger,
                          fontFamily: T.mono, fontSize: 9.5, fontWeight: 700,
                          cursor: retrying ? "not-allowed" : "pointer",
                          display: "flex", alignItems: "center", gap: 5
                        }}
                      >
                        <RotateCcw size={11} />
                        {retrying ? "Retrying..." : "Retry Failed Agents"}
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {jobState.errors.map((err: any, idx: number) => (
                      <div key={idx} style={{
                        padding: "9px 12px", background: "rgba(239,68,68,0.04)",
                        border: "1px solid rgba(239,68,68,0.15)", borderRadius: 12
                      }}>
                        {err.agent_id && (
                          <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.danger, fontWeight: 700, display: "block", marginBottom: 2 }}>
                            {formatAgentName(err.agent_id)}
                          </span>
                        )}
                        <p style={{ fontSize: 11.5, color: T.textMuted, margin: 0 }}>
                          {err.message || err.error || JSON.stringify(err)}
                        </p>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* Progressive Results Panel */}
              <div style={{ background: T.card, border: borderLine, borderRadius: 12, padding: 16 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, borderBottom: borderLine, paddingBottom: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <TrendingUp size={13} style={{ color: T.gold }} />
                    <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.text, textTransform: "uppercase", letterSpacing: "0.07em" }}>
                      Progressive Research Intelligence
                    </span>
                  </div>
                  <span style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textDim }}>
                    {Object.keys(jobState.intermediate_results || {}).length} / {jobState.selected_agents?.length || 0} sections ready
                  </span>
                </div>

                <AnimatePresence>
                  {RESULT_SECTIONS.map(section => {
                    const data = jobState.intermediate_results?.[section.key];
                    if (!data) return null;
                    return (
                      <ResultBlock
                        key={section.key}
                        sectionKey={section.key}
                        label={section.label}
                        icon={section.icon}
                        agentOutput={data}
                        isValidated={isValidated}
                      />
                    );
                  })}
                </AnimatePresence>

                {(!jobState.intermediate_results || Object.keys(jobState.intermediate_results).length === 0) && (
                  <div style={{
                    padding: "48px 24px", textAlign: "center",
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 12
                  }}>
                    <Loader2 size={28} style={{ color: T.cyan, opacity: 0.65, animation: "spin 1.2s linear infinite" }} />
                    <p style={{ fontFamily: T.mono, fontSize: 11, color: T.textDim, margin: 0 }}>
                      {jobState.status === "planning"
                        ? "Supervisor is analyzing your request and building an agent execution plan..."
                        : jobState.status === "pending"
                        ? "Research job queued on event bus — waiting for worker pickup..."
                        : "Agents are executing in parallel — each section streams here immediately upon completion."}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {!jobState && !loadError && (
          <div style={{
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
            padding: "80px 24px", gap: 16
          }}>
            <Loader2 size={32} style={{ color: T.cyan, animation: "spin 1s linear infinite" }} />
            <p style={{ fontFamily: T.mono, fontSize: 12, color: T.textMuted }}>
              Connecting to research workspace...
            </p>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

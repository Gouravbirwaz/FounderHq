"use client";
import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { apiFetch } from "@/lib/api";
import {
  History, RefreshCw, Activity, CheckCircle2, XCircle,
  Clock, Loader2, ArrowRight, FileSearch, TrendingUp
} from "lucide-react";
import { motion } from "framer-motion";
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

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; border: string }> = {
  pending:    { label: "Pending",    color: T.textMuted, bg: "rgba(148,163,184,0.08)", border: "rgba(148,163,184,0.2)" },
  planning:   { label: "Planning",   color: T.gold,      bg: T.goldMuted,              border: T.goldBorder },
  running:    { label: "Running",    color: T.cyan,      bg: T.cyanBg,                 border: "rgba(6,182,212,0.3)" },
  validating: { label: "Validating", color: T.purple,    bg: T.purpleBg,               border: "rgba(168,85,247,0.3)" },
  completed:  { label: "Completed",  color: T.up,        bg: T.upBg,                   border: "rgba(16,185,129,0.3)" },
  partial:    { label: "Partial",    color: "#f59e0b",   bg: "rgba(245,158,11,0.08)",  border: "rgba(245,158,11,0.3)" },
  failed:     { label: "Failed",     color: T.danger,    bg: T.dangerBg,               border: "rgba(239,68,68,0.3)" },
  cancelled:  { label: "Cancelled",  color: T.textDim,   bg: "rgba(100,116,139,0.08)", border: "rgba(100,116,139,0.2)" },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
  const isActive = ["running", "planning", "validating"].includes(status);
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      padding: "2px 8px",
      background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 8,
      fontFamily: T.mono, fontSize: 9, fontWeight: 700, color: cfg.color, letterSpacing: "0.06em",
      textTransform: "uppercase"
    }}>
      <span style={{
        width: 5, height: 5, borderRadius: "50%", background: cfg.color, display: "inline-block",
        animation: isActive ? "pulse-dot 1.4s ease-in-out infinite" : "none"
      }} />
      {cfg.label}
    </span>
  );
}

function ProgressBar({ progress }: { progress: number }) {
  const pct = Math.max(0, Math.min(100, progress));
  return (
    <div style={{ height: 3, background: "var(--border-subtle)", overflow: "hidden", borderRadius: 2 }}>
      <div style={{
        height: "100%", width: `${pct}%`,
        background: pct === 100 ? T.up : T.cyan,
        transition: "width 0.4s ease", borderRadius: 2
      }} />
    </div>
  );
}

interface ResearchJob {
  job_id: string;
  original_request: string;
  interpreted_intent?: string;
  status: string;
  overall_progress: number;
  selected_agents: string[];
  created_at: string;
  completed_at?: string;
  final_report_id?: string;
}

export default function ResearchHistoryPage() {
  const router = useRouter();
  const [jobs, setJobs] = useState<ResearchJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const borderLine = `1px solid ${T.border}`;

  const loadJobs = async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const data = await apiFetch("/rnd/research/history", { bypassCache: true });
      if (Array.isArray(data)) setJobs(data);
      else if (Array.isArray(data?.jobs)) setJobs(data.jobs);
    } catch (e: any) {
      toast("error", "Load Failed", e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const activeJobs = jobs.filter(j => ["pending", "planning", "running", "validating"].includes(j.status));
  const completedJobs = jobs.filter(j => ["completed", "partial", "failed", "cancelled"].includes(j.status));

  return (
    <DashboardLayout>
      <ToastProvider />
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600;700&display=swap');
        @keyframes pulse-dot {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.4; transform: scale(0.8); }
        }
      `}</style>

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "28px 24px 80px" }}>

        {/* Header */}
        <div style={{ borderBottom: borderLine, paddingBottom: 22, marginBottom: 28 }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 14 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <span style={{ width: 3, height: 12, background: T.gold, display: "inline-block" }} />
                <p style={{ fontFamily: T.mono, fontSize: 10, color: T.gold, letterSpacing: "0.14em", textTransform: "uppercase", margin: 0, fontWeight: 700 }}>
                  FOUNDERHQ // R&D LAB · RESEARCH HISTORY
                </p>
              </div>
              <h1 style={{ fontSize: 24, fontWeight: 700, color: T.text, margin: 0 }}>
                Research Job History
              </h1>
              <p style={{ fontFamily: T.mono, fontSize: 11, color: T.textMuted, margin: "6px 0 0" }}>
                All multi-agent research runs — click any job to open its live workspace.
              </p>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button
                onClick={() => router.push("/rnd")}
                style={{
                  padding: "8px 14px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                  color: T.gold, fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                  cursor: "pointer", display: "flex", alignItems: "center", gap: 7
                }}
              >
                <TrendingUp size={12} /> New Research
              </button>
              <button
                onClick={() => loadJobs(true)}
                disabled={refreshing}
                style={{
                  padding: "8px 14px", background: "transparent", border: borderLine, borderRadius: 12,
                  color: T.textMuted, fontFamily: T.mono, fontSize: 10,
                  cursor: refreshing ? "not-allowed" : "pointer",
                  display: "flex", alignItems: "center", gap: 7
                }}
              >
                <RefreshCw size={12} style={{ animation: refreshing ? "spin 1s linear infinite" : "none" }} />
                Refresh
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: "60px 0", gap: 10, alignItems: "center" }}>
            <Loader2 size={22} style={{ color: T.cyan, animation: "spin 1s linear infinite" }} />
            <span style={{ fontFamily: T.mono, fontSize: 12, color: T.textMuted }}>Loading research jobs...</span>
          </div>
        ) : jobs.length === 0 ? (
          <div style={{
            background: T.card, border: borderLine, borderRadius: 12, padding: "80px 24px",
            textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 14
          }}>
            <FileSearch size={36} style={{ color: T.gold, opacity: 0.5 }} />
            <h3 style={{ fontSize: 16, color: T.text, margin: 0, fontWeight: 600 }}>No Research Jobs Yet</h3>
            <p style={{ fontFamily: T.mono, fontSize: 11, color: T.textMuted, maxWidth: 400, margin: 0 }}>
              Start a natural language research request on the R&D Lab page to kick off your first multi-agent research run.
            </p>
            <button
              onClick={() => router.push("/rnd")}
              style={{
                marginTop: 8, padding: "10px 20px",
                background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                color: T.gold, fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                cursor: "pointer", display: "flex", alignItems: "center", gap: 8
              }}
            >
              <TrendingUp size={13} /> Go to R&D Lab
            </button>
          </div>
        ) : (
          <>
            {/* Active Jobs Section */}
            {activeJobs.length > 0 && (
              <div style={{ marginBottom: 28 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 14 }}>
                  <Activity size={13} style={{ color: T.cyan }} />
                  <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.cyan, textTransform: "uppercase", letterSpacing: "0.07em" }}>
                    Active Jobs ({activeJobs.length})
                  </span>
                  <span style={{
                    width: 7, height: 7, borderRadius: "50%", background: T.cyan,
                    display: "inline-block", animation: "pulse-dot 1.4s ease-in-out infinite"
                  }} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {activeJobs.map(job => (
                    <JobCard key={job.job_id} job={job} onClick={() => router.push(`/rnd/${job.job_id}`)} />
                  ))}
                </div>
              </div>
            )}

            {/* Completed Jobs Section */}
            {completedJobs.length > 0 && (
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 14 }}>
                  <History size={13} style={{ color: T.textMuted }} />
                  <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.07em" }}>
                    History ({completedJobs.length})
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {completedJobs.map(job => (
                    <JobCard key={job.job_id} job={job} onClick={() => router.push(`/rnd/${job.job_id}`)} compact />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

function JobCard({ job, onClick, compact = false }: { job: ResearchJob; onClick: () => void; compact?: boolean }) {
  const T_local = {
    gold: "var(--accent-violet, #FFFFFF)", goldMuted: "var(--accent-soft, rgba(59,130,246,0.14))", goldBorder: "var(--accent-border, rgba(59,130,246,0.34))",
    up: "#10b981", upBg: "rgba(16, 185, 129, 0.08)", cyan: "#06b6d4", cyanBg: "rgba(6, 182, 212, 0.08)",
    danger: "#ef4444", dangerBg: "rgba(239, 68, 68, 0.08)",
    text: "var(--text-primary, #F8FAFC)", textMuted: "var(--text-secondary, #94A3B8)",
    textDim: "var(--text-tertiary, #64748B)", border: "var(--border-subtle, rgba(255,255,255,0.07))",
    card: "var(--card-bg, #0C0C0E)", surface: "var(--surface-1, #121622)", mono: "'DM Mono', monospace",
  };
  const isActive = ["pending", "planning", "running", "validating"].includes(job.status);
  const borderLine = `1px solid ${T_local.border}`;

  return (
    <motion.div
      whileHover={{ scale: 1.003 }}
      onClick={onClick}
      style={{
        background: T_local.card,
        border: isActive ? "1px solid rgba(6,182,212,0.2)" : borderLine, borderRadius: 12,
        padding: compact ? "12px 16px" : "16px 20px",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: compact ? 4 : 8 }}>
          <StatusBadge status={job.status} />
          <span style={{ fontFamily: T_local.mono, fontSize: 9, color: T_local.textDim }}>
            {new Date(job.created_at).toLocaleString()}
          </span>
          {job.selected_agents?.length > 0 && (
            <span style={{ fontFamily: T_local.mono, fontSize: 9, color: T_local.textDim }}>
              · {job.selected_agents.length} agent{job.selected_agents.length !== 1 ? "s" : ""}
            </span>
          )}
        </div>

        <div style={{
          fontSize: compact ? 13 : 15, fontWeight: 600, color: T_local.text,
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
          marginBottom: 4
        }}>
          {job.interpreted_intent || job.original_request}
        </div>

        {!compact && job.interpreted_intent && job.interpreted_intent !== job.original_request && (
          <div style={{
            fontFamily: T_local.mono, fontSize: 10, color: T_local.textDim,
            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginBottom: 8
          }}>
            &quot;{job.original_request}&quot;
          </div>
        )}

        {/* Progress bar for active jobs */}
        {isActive && (
          <div style={{ marginTop: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
              <span style={{ fontFamily: T_local.mono, fontSize: 8.5, color: T_local.textDim }}>Progress</span>
              <span style={{ fontFamily: T_local.mono, fontSize: 8.5, color: T_local.cyan, fontWeight: 700 }}>
                {job.overall_progress}%
              </span>
            </div>
            <ProgressBar progress={job.overall_progress} />
          </div>
        )}

        {/* Completion time for finished jobs */}
        {job.completed_at && (
          <span style={{ fontFamily: T_local.mono, fontSize: 9, color: T_local.textDim }}>
            Completed: {new Date(job.completed_at).toLocaleString()}
          </span>
        )}
      </div>

      <ArrowRight size={16} style={{ color: T_local.textDim, flexShrink: 0 }} />
    </motion.div>
  );
}

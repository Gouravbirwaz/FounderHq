import { useState, useEffect, useRef, useCallback } from "react";
import { API_URL } from "@/lib/api";

export interface AgentStatusInfo {
  status: string; // pending | planning | running | waiting_for_dependency | completed | failed | retrying | cancelled | partial
  started_at?: string | null;
  completed_at?: string | null;
  progress?: number;
  confidence?: number;
  error?: string | null;
  description?: string;
}

export interface ResearchJobState {
  job_id: string;
  founder_id?: string;
  startup_id?: string | null;
  status: string; // pending | planning | running | validating | completed | failed | cancelled
  overall_progress: number;
  current_stage?: string;
  original_request: string;
  startup_context?: Record<string, any> | null;
  interpreted_intent?: string | null;
  research_plan?: {
    interpreted_intent?: string;
    selected_agents?: string[];
    task_dependencies?: Record<string, string[]>;
    agent_configs?: Record<string, { description?: string; priority?: number }>;
    execution_phases?: string[][];
    research_scope?: string;
  } | null;
  selected_agents: string[];
  task_dependencies?: Record<string, string[]>;
  agent_statuses: Record<string, AgentStatusInfo>;
  intermediate_results: Record<string, any>;
  source_references: any[];
  validation_results?: Record<string, any> | null;
  errors: any[];
  retry_count?: number;
  final_report_id?: string | null;
  saved_dossier_id?: string | null;
  converted_task_ids?: string[];
  token_usage?: Record<string, any>;
  created_at: string;
  updated_at?: string;
  completed_at?: string | null;
}

export function useResearchSSE(jobId: string | null) {
  const [jobState, setJobState] = useState<ResearchJobState | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttempts = useRef(0);
  const terminalRef = useRef(false);

  const fetchSnapshot = useCallback(async () => {
    if (!jobId) return;
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
      const resp = await fetch(`${API_URL}/rnd/research/jobs/${jobId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (resp.ok) {
        const data: ResearchJobState = await resp.json();
        setJobState(data);
        setError(null);
        if (["completed", "partial", "failed", "cancelled"].includes(data.status)) {
          terminalRef.current = true;
        } else {
          terminalRef.current = false;
        }
      } else if (resp.status === 404 || resp.status === 403) {
        const errBody = await resp.json().catch(() => ({ detail: resp.statusText }));
        setError(errBody.detail || "Unable to load research job");
      }
    } catch {
      // transient network failure handled by retry/polling
    }
  }, [jobId]);

  const connect = useCallback(() => {
    if (!jobId || terminalRef.current) return;
    const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
    const url = `${API_URL}/rnd/research/jobs/${jobId}/events${token ? `?token=${encodeURIComponent(token)}` : ""}`;

    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    const es = new EventSource(url);
    eventSourceRef.current = es;

    es.onopen = () => {
      setConnected(true);
      setError(null);
      reconnectAttempts.current = 0;
    };

    es.onmessage = (event) => {
      try {
        const data: ResearchJobState = JSON.parse(event.data);
        if ((data as any).error && !data.job_id) {
          setError((data as any).error);
          return;
        }
        setJobState(data);
        if (["completed", "partial", "failed", "cancelled"].includes(data.status)) {
          terminalRef.current = true;
          es.close();
          setConnected(false);
        }
      } catch {
        // ignore parse errors
      }
    };

    es.onerror = () => {
      setConnected(false);
      es.close();
      if (terminalRef.current) return;
      const delay = Math.min(1000 * Math.pow(2, reconnectAttempts.current), 30000);
      reconnectAttempts.current++;
      reconnectTimeoutRef.current = setTimeout(connect, delay);
    };
  }, [jobId]);

  useEffect(() => {
    terminalRef.current = false;
    fetchSnapshot();
    connect();
    return () => {
      eventSourceRef.current?.close();
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
    };
  }, [fetchSnapshot, connect]);

  // Fallback polling whenever SSE is disconnected and job is not terminal
  useEffect(() => {
    if (connected || !jobId || terminalRef.current) return;
    const interval = setInterval(() => {
      if (!terminalRef.current) {
        fetchSnapshot();
      }
    }, 4000);
    return () => clearInterval(interval);
  }, [connected, jobId, fetchSnapshot]);

  const refresh = useCallback(async () => {
    terminalRef.current = false;
    await fetchSnapshot();
    connect();
  }, [fetchSnapshot, connect]);

  return { jobState, connected, error, refresh };
}
